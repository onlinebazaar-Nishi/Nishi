import 'dotenv/config';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import nodemailer from 'nodemailer';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth as getFirebaseAdminAuth } from 'firebase-admin/auth';
import type {
  AppConfig,
  CustomerProfile,
  DeliveryZone,
  Order,
  OrderItem,
  OrderStatus,
  PaymentMethod,
  Product,
  ProductCategory,
  StoreSettings,
} from './shared/types.ts';

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';
const ROOT_DIR = path.resolve(process.cwd());
const DATA_DIR = path.resolve(ROOT_DIR, 'data');
const UPLOADS_DIR = path.resolve(DATA_DIR, 'uploads');
const STORE_FILE = path.resolve(DATA_DIR, 'store.json');

const MAX_UPLOAD_BYTES = 100 * 1024 * 1024; // 100 MB
const ALLOWED_UPLOAD_TYPES: Record<string, { ext: string; mediaType: 'image' | 'video' }> = {
  'image/jpeg': { ext: '.jpg', mediaType: 'image' },
  'image/jpg': { ext: '.jpg', mediaType: 'image' },
  'image/png': { ext: '.png', mediaType: 'image' },
  'image/webp': { ext: '.webp', mediaType: 'image' },
  'image/gif': { ext: '.gif', mediaType: 'image' },
  'video/mp4': { ext: '.mp4', mediaType: 'video' },
  'video/webm': { ext: '.webm', mediaType: 'video' },
  'video/quicktime': { ext: '.mov', mediaType: 'video' },
  'video/x-matroska': { ext: '.mkv', mediaType: 'video' },
  'video/3gpp': { ext: '.3gp', mediaType: 'video' },
  'video/ogg': { ext: '.ogv', mediaType: 'video' },
};
const EXT_TO_MIME: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.mkv': 'video/x-matroska',
  '.3gp': 'video/3gpp',
  '.ogv': 'video/ogg',
};

function ensureUploadsDir(): void {
  if (!fs.existsSync(UPLOADS_DIR)) {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  }
}

function sanitizeMediaUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^\/api\/media\/[a-zA-Z0-9._-]+$/.test(trimmed)) return trimmed;
  if (/^idb:[a-zA-Z0-9_-]+$/.test(trimmed)) return trimmed;
  if (/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(trimmed) && trimmed.length <= 450000) {
    return trimmed;
  }
  if (/^https?:\/\//i.test(trimmed) && trimmed.length <= 600) return trimmed;
  return '';
}

function resolveCategoryInfo(rawCategory: unknown, rawLabel?: unknown): {
  category: string;
  categoryLabel: string;
  defaultImage: string;
} {
  const input = sanitizeText(rawCategory, 60);
  const customLabel = sanitizeText(rawLabel, 60);
  const lower = input.toLowerCase();
  const knownKeys = Object.keys(CATEGORY_LABELS) as ProductCategory[];

  if (knownKeys.includes(lower as ProductCategory)) {
    const key = lower as ProductCategory;
    return {
      category: key,
      categoryLabel: customLabel || store.settings.categoryLabels?.[key] || CATEGORY_LABELS[key],
      defaultImage: CATEGORY_DEFAULT_IMAGES[key],
    };
  }

  for (const key of knownKeys) {
    const configured = store.settings.categoryLabels?.[key]?.trim().toLowerCase();
    if (configured && configured === lower) {
      return {
        category: key,
        categoryLabel: customLabel || input,
        defaultImage: CATEGORY_DEFAULT_IMAGES[key],
      };
    }
  }

  const label = customLabel || input || 'অন্যান্য';
  return {
    category: label,
    categoryLabel: label,
    defaultImage: CATEGORY_DEFAULT_IMAGES.care,
  };
}

// Session signing secret (read from env with CSPRNG in-memory fallback)
const SESSION_SECRET = process.env.SESSION_SECRET?.trim() || crypto.randomBytes(32).toString('hex');
const OTP_HMAC_SECRET = process.env.OTP_SECRET?.trim() || crypto.randomBytes(32).toString('hex');

const FREE_DELIVERY_THRESHOLD = 2500;
const DELIVERY_FEES: Record<DeliveryZone, number> = {
  dhaka: 60,
  outside_dhaka: 120,
};

const OTP_TTL_MS = 5 * 60 * 1000; // 5 minutes
const OTP_COOLDOWN_MS = 60 * 1000; // 60 seconds
const OTP_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const OTP_MAX_REQUESTS_PER_WINDOW = 5;
const OTP_MAX_VERIFY_ATTEMPTS = 5;
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

// Curated 18+ Intimate Wellness Catalog (URL path strings only — no binary imports in server.ts)
const CATALOG: Product[] = [
  {
    id: 'prod-silk-shield',
    slug: 'velvet-ultra-thin-condom',
    title: 'ভেলভেট আল্ট্রা-থিন কন্ডোম',
    subtitle: '0.02mm জাপানি ল্যাটেক্স · প্রাকৃতিক অনুভূতি',
    category: 'condoms',
    categoryLabel: 'কন্ডোম',
    description:
      'অত্যন্ত পাতলা ও কোমল 0.02mm প্রাকৃতিক ল্যাটেক্স দিয়ে তৈরি, যা সর্বোচ্চ সুরক্ষার পাশাপাশি স্বাভাবিক স্পর্শের অনুভূতি বজায় রাখে। ডার্মাটোলজিক্যালি পরীক্ষিত এবং গন্ধহীন।',
    highlights: [
      '0.02mm আল্ট্রা-থিন প্রাকৃতিক ল্যাটেক্স',
      'হাইপোঅ্যালার্জেনিক ও প্যারাবেন মুক্ত',
      'ইলেকট্রনিকালি লিক-টেস্টেড সুরক্ষা',
      'সম্পূর্ণ সিল্ড ম্যাট ব্ল্যাক প্যাক',
    ],
    safetyNote: 'শুধুমাত্র ওয়াটার-বেসড অথবা সিলিকন-বেসড লুব্রিকেন্টের সাথে ব্যবহার করুন।',
    image: '/src/assets/images/cat_condoms_minimal_1797836256851.jpg',
    badge: 'জনপ্রিয়',
    inStock: true,
    defaultPrice: 480,
    materialNote: 'প্রাকৃতিক রাবার ল্যাটেক্স',
    variants: [
      { id: 'v-10', label: '১০ পিস প্যাক', price: 480 },
      { id: 'v-24', label: '২৪ পিস বক্স', price: 990 },
    ],
  },
  {
    id: 'prod-midnight-dotted',
    slug: 'midnight-ribbed-dotted',
    title: 'মিডনাইট রিবড ও ডটেড',
    subtitle: 'মাইক্রো-টেক্সচারড · বাড়তি আরাম ও সুরক্ষা',
    category: 'condoms',
    categoryLabel: 'কন্ডোম',
    description:
      'সূক্ষ্ম রিবড ও ডটেড ডিজাইনে তৈরি প্রিমিয়াম কন্ডোম যা দম্পতিদের ঘনিষ্ঠ মুহূর্তে বাড়তি স্নিগ্ধতা ও নিরাপদ সুরক্ষা নিশ্চিত করে। অতিরিক্ত সিল্কি লুব্রিকেশন যুক্ত।',
    highlights: [
      'সূক্ষ্ম রিবড ও ডটেড সারফেস',
      'লং-লাস্টিং কোমল সিল্কি কোটিং',
      'কোনো তীব্র রাসায়নিক গন্ধ নেই',
      'গোপনীয় ডাবল-বক্স ডেলিভারি',
    ],
    safetyNote: 'ঠান্ডা ও শুষ্ক স্থানে সূর্যালোক থেকে দূরে সংরক্ষণ করুন।',
    image: '/src/assets/images/cat_condoms_minimal_1797836256851.jpg',
    inStock: true,
    defaultPrice: 550,
    materialNote: 'মেডিকেল-গ্রেড ল্যাটেক্স',
    variants: [
      { id: 'v-10', label: '১০ পিস প্যাক', price: 550 },
      { id: 'v-20', label: '২০ পিস বক্স', price: 1020 },
    ],
  },
  {
    id: 'prod-pure-aqua-lube',
    slug: 'pure-aqua-water-lubricant',
    title: 'পিওর অ্যাকোয়া ওয়াটার লুব্রিকেন্ট',
    subtitle: 'pH ব্যালেন্সড · অ্যালোভেরা এক্সট্রাক্ট',
    category: 'lubricants',
    categoryLabel: 'লুব্রিকেন্ট',
    description:
      'ত্বকের স্বাভাবিক pH ব্যালেন্সের সাথে সামঞ্জস্যপূর্ণ ১০০% ওয়াটার-বেসড লুব্রিকেন্ট। চিটচিটে ভাব ছাড়াই দীর্ঘস্থায়ী মসৃণতা দেয় এবং সহজেই পানি দিয়ে ধুয়ে ফেলা যায়।',
    highlights: [
      '১০০% ওয়াটার-বেসড ও নন-স্টিকি ফর্মুলা',
      'অ্যালোভেরা ও ভিটামিন ই সমৃদ্ধ',
      'ল্যাটেক্স ও সিলিকন পণ্যের সাথে সম্পূর্ণ নিরাপদ',
      'অ্যান্টি-লিক ফ্রস্টেড অ্যাম্বার গ্লাস পাম্প',
    ],
    safetyNote: 'গ্লিসারিন ও প্যারাবেন মুক্ত; সংবেদনশীল ত্বকের জন্য উপযোগী।',
    image: '/src/assets/images/cat_lubricants_amber_1797836256969.jpg',
    badge: 'বেস্টসেলার',
    inStock: true,
    defaultPrice: 890,
    materialNote: 'অর্গানিক ওয়াটার-বেসড',
    variants: [
      { id: 'v-60', label: '৬০ মি.লি. পাম্প', price: 890 },
      { id: 'v-120', label: '১২০ মি.লি. পাম্প', price: 1490 },
    ],
  },
  {
    id: 'prod-velvet-silicone',
    slug: 'velvet-touch-silicone-lube',
    title: 'ভেলভেট টাচ সিলিকন লুব্রিকেন্ট',
    subtitle: 'আল্ট্রা-সিল্কি · দীর্ঘস্থায়ী ওয়াটারপ্রুফ',
    category: 'lubricants',
    categoryLabel: 'লুব্রিকেন্ট',
    description:
      'মাত্র কয়েক ফোঁটায় দীর্ঘসময় ধরে রেশমি কোমলতা দেয়। এটি শুকিয়ে যায় না এবং শাওয়ার বা বাথটাবে ব্যবহারের জন্য সম্পূর্ণ ওয়াটারপ্রুফ।',
    highlights: [
      'আল্ট্রা-সিল্কি মেডিকেল গ্রেড সিলিকন',
      'পানিতেও দীর্ঘস্থায়ী কার্যকারিতা',
      'কোনো কৃত্রিম রং বা সুগন্ধি নেই',
      'প্রিমিয়াম ড্রিপ-ফ্রি ড্রপার বোতল',
    ],
    safetyNote: 'ল্যাটেক্স কন্ডোমের সাথে নিরাপদ; সিলিকন এক্সেসরিজের সাথে ব্যবহারের পূর্বে পরীক্ষা করুন।',
    image: '/src/assets/images/cat_lubricants_amber_1797836256969.jpg',
    inStock: true,
    defaultPrice: 1150,
    materialNote: 'মেডিকেল-গ্রেড সিলিকন',
    variants: [
      { id: 'v-50', label: '৫০ মি.লি. বোতল', price: 1150 },
      { id: 'v-100', label: '১০০ মি.লি. বোতল', price: 1950 },
    ],
  },
  {
    id: 'prod-rose-massage-oil',
    slug: 'damask-rose-sensual-oil',
    title: 'ডামাস্ক রোজ সেনসুয়াল ম্যাসাজ অয়েল',
    subtitle: 'উষ্ণ স্পর্শ · ন্যাচারাল বোটানিক্যাল ব্লেন্ড',
    category: 'sensual',
    categoryLabel: 'সেনসুয়াল ওয়েল',
    description:
      'সুইট আমন্ড, জোজোবা ও ডামাস্ক গোলাপের নির্যাসে তৈরি বিলাসবহুল সেনসুয়াল ম্যাসাজ অয়েল। ত্বকের ওপর সহজে মিশে গিয়ে প্রশান্তিময় উষ্ণতা ও স্নিগ্ধ সুবাস ছড়ায়।',
    highlights: [
      'খাঁটি জোজোবা ও আমন্ড অয়েল বেস',
      'মৃদু গোলাপ ও স্যান্ডালউড অ্যারোমা',
      'ত্বককে নরম ও আর্দ্র রাখে',
      'মোমবাতির আলোয় রোমান্টিক পরিবেশের জন্য আদর্শ',
    ],
    safetyNote: 'বাহ্যিক ম্যাসাজের জন্য; তেল-ভিত্তিক হওয়ায় ল্যাটেক্স কন্ডোমের সাথে সরাসরি ব্যবহার করবেন না।',
    image: '/src/assets/images/cat_sensual_candle_1797836257235.jpg',
    badge: 'নতুন',
    inStock: true,
    defaultPrice: 1290,
    materialNote: '১০০% বোটানিক্যাল অয়েল',
    variants: [
      { id: 'v-100', label: '১০০ মি.লি. ড্রপার', price: 1290 },
      { id: 'v-200', label: '২০০ মি.লি. বোতল', price: 2150 },
    ],
  },
  {
    id: 'prod-warm-candle',
    slug: 'amber-oud-massage-candle',
    title: 'অ্যাম্বার উদ সেনসুয়াল ম্যাসাজ ক্যান্ডেল',
    subtitle: 'গলে যাওয়া উষ্ণ অয়েল · লো-টেম্পারেচার সয়া ওয়াক্স',
    category: 'sensual',
    categoryLabel: 'সেনসুয়াল ওয়েল',
    description:
      'প্রাকৃতিক সয়া ওয়াক্স, শিয়া বাটার ও অ্যাম্বার উদ এসেন্স দিয়ে তৈরি এই ক্যান্ডেল জ্বালালে ঘরময় মৃদু রোমান্টিক আলো ছড়ায় এবং এর গলে যাওয়া উষ্ণ তেল সরাসরি ত্বকে ম্যাসাজ করা যায়।',
    highlights: [
      'কম তাপমাত্রার নিরাপদ সয়া ওয়াক্স',
      'শিয়া বাটার ও কোকোয়া বাটার সমৃদ্ধ',
      'ম্যাট ব্ল্যাক সিরামিক জার',
      'প্রায় ৪০ ঘণ্টা পর্যন্ত জ্বলে',
    ],
    safetyNote: 'ত্বকে ব্যবহারের আগে অল্প পরিমাণ হাতের পিঠে দিয়ে তাপমাত্রা যাচাই করে নিন।',
    image: '/src/assets/images/cat_sensual_candle_1797836257235.jpg',
    inStock: true,
    defaultPrice: 1450,
    materialNote: 'অর্গানিক সয়া ও শিয়া বাটার',
    variants: [
      { id: 'v-160', label: '১৬০ গ্রাম জার', price: 1450 },
      { id: 'v-duo', label: 'ডুও রোমান্টিক সেট', price: 2690 },
    ],
  },
  {
    id: 'prod-noir-couples-box',
    slug: 'noir-private-couples-set',
    title: 'নয়ার প্রাইভেট কাপলস কিট',
    subtitle: 'সম্পূর্ণ রোমান্টিক সন্ধ্যা · ৪টি প্রিমিয়াম আইটেম',
    category: 'couples',
    categoryLabel: 'কাপলস কিট',
    description:
      'বিশেষ রাতকে আরও স্মরণীয় করতে সাজানো কিউরেটেড গিফট বক্স। ভেতরে রয়েছে আল্ট্রা-থিন কন্ডোম (১০ পিস), ওয়াটার লুব্রিকেন্ট (৬০ মি.লি.), রোজ ম্যাসাজ অয়েল ও সিল্ক আই মাস্ক।',
    highlights: [
      'ভেলভেট আল্ট্রা-থিন কন্ডোম (১০ পিস)',
      'পিওর অ্যাকোয়া ওয়াটার লুব্রিকেন্ট (৬০ মি.লি.)',
      'ডামাস্ক রোজ সেনসুয়াল অয়েল (৫০ মি.লি.)',
      'বার্গান্ডি সাটিন আই মাস্ক ও আনব্র্যান্ডেড বক্স',
    ],
    safetyNote: 'বাইরের ডেলিভারি বক্সে কোনো নাম, লোগো বা ভেতরের পণ্যের তালিকা থাকবে না।',
    image: '/src/assets/images/cat_couples_giftbox_1797836258577.jpg',
    badge: 'লিমিটেড',
    inStock: true,
    defaultPrice: 2850,
    materialNote: 'কিউরেটেড লাক্সারি গিফট বক্স',
    variants: [
      { id: 'v-classic', label: 'ক্লাসিক ৪-পিস সেট', price: 2850 },
      { id: 'v-reserve', label: 'রিজার্ভ ৬-পিস সেট', price: 3950 },
    ],
  },
  {
    id: 'prod-honeymoon-edition',
    slug: 'velvet-honeymoon-edition',
    title: 'ভেলভেট হানিমুন কালেকশন',
    subtitle: 'নবদম্পতিদের জন্য · শান্ত ও গোপনীয় উপহার',
    category: 'couples',
    categoryLabel: 'কাপলস কিট',
    description:
      'নবদম্পতি কিংবা অ্যানিভার্সারির জন্য পরিশীলিত ও নিরাপদ একটি প্যাকেজ। কোনো ঝকঝকে লোগো ছাড়াই একদম এলিগ্যান্ট ম্যাট ব্ল্যাক বক্সে প্যাক করা হয়।',
    highlights: [
      'অ্যাম্বার উদ ম্যাসাজ ক্যান্ডেল',
      'ভেলভেট সিলিকন ও ওয়াটার লুব্রিকেন্ট জুটি',
      'মিডনাইট আল্ট্রা-থিন কন্ডোম প্যাক',
      'পার্সোনালাইজড গোপনীয় গিফট নোট সুবিধা',
    ],
    safetyNote: 'সকল উপাদান ত্বকের জন্য নিরাপদ ও ডার্মাটোলজিক্যালি পরীক্ষিত।',
    image: '/src/assets/images/cat_couples_giftbox_1797836258577.jpg',
    inStock: true,
    defaultPrice: 3490,
    materialNote: 'ম্যাট রিজিড বক্স ও সাটিন রিবন',
    variants: [
      { id: 'v-std', label: 'স্ট্যান্ডার্ড বক্স', price: 3490 },
      { id: 'v-deluxe', label: 'ডিলাক্স ক্যান্ডেলসহ', price: 4290 },
    ],
  },
  {
    id: 'prod-intimate-mist',
    slug: 'botanical-intimate-fresh-mist',
    title: 'বোটানিক্যাল ইনটিমেট ফ্রেশ মিস্ট',
    subtitle: 'pH ৪.৫ · অ্যালকোহল মুক্ত সুরক্ষা',
    category: 'care',
    categoryLabel: 'পার্সোনাল কেয়ার',
    description:
      'সংবেদনশীল ত্বকের জন্য বিশেষভাবে তৈরি অ্যালকোহল-মুক্ত ও মৃদু ক্যামোমাইল নির্যাসযুক্ত রিফ্রেশিং মিস্ট। সারাদিন সতেজতা ও আরাম ধরে রাখতে সাহায্য করে।',
    highlights: [
      'সম্পূর্ণ অ্যালকোহল ও সালফেট মুক্ত',
      'ক্যামোমাইল ও ল্যাকটিক অ্যাসিড ব্যালেন্সড',
      'ট্রাভেল-ফ্রেন্ডলি ডার্ক গ্লাস স্প্রে',
      'প্রতিদিনের ব্যবহারের জন্য নিরাপদ',
    ],
    safetyNote: 'কেবল বাহ্যিক ব্যবহারের জন্য। কোনো অস্বস্তি হলে ব্যবহার বন্ধ করুন।',
    image: '/src/assets/images/cat_intimate_care_1797836257013.jpg',
    inStock: true,
    defaultPrice: 780,
    materialNote: 'অ্যালকোহল-ফ্রি বোটানিক্যাল মিস্ট',
    variants: [
      { id: 'v-50', label: '৫০ মি.লি. স্প্রে', price: 780 },
      { id: 'v-100', label: '১০০ মি.লি. স্প্রে', price: 1320 },
    ],
  },
  {
    id: 'prod-soothing-balm',
    slug: 'midnight-soothing-recovery-balm',
    title: 'মিডনাইট সুদিং কেয়ার বাম',
    subtitle: 'ক্যালেন্ডুলা ও স্কোয়ালেন · কোমল পরিচর্যা',
    category: 'care',
    categoryLabel: 'পার্সোনাল কেয়ার',
    description:
      'ঘনিষ্ঠ মুহূর্তের পর ত্বকের কোমলতা ও আর্দ্রতা ফিরিয়ে আনতে ক্যালেন্ডুলা এবং প্ল্যান্ট স্কোয়ালেন সমৃদ্ধ সুদিং বাম। দ্রুত শোষিত হয় এবং কোনো দাগ ফেলে না।',
    highlights: [
      'প্ল্যান্ট-বেসড স্কোয়ালেন ও ক্যালেন্ডুলা',
      'কোনো কৃত্রিম সুগন্ধি নেই',
      'ম্যাট স্টোন-ফিনিশ জার',
      'ডার্মাটোলজিস্ট টেস্টেড',
    ],
    safetyNote: 'বাহ্যিক ত্বকের আর্দ্রতার জন্য তৈরি।',
    image: '/src/assets/images/cat_intimate_care_1797836257013.jpg',
    inStock: true,
    defaultPrice: 950,
    materialNote: 'ভেগান বোটানিক্যাল বাম',
    variants: [
      { id: 'v-40', label: '৪০ গ্রাম জার', price: 950 },
      { id: 'v-80', label: '৮০ গ্রাম জার', price: 1620 },
    ],
  },
];

// In-memory stores for short-lived OTP hashes and session revocation
interface OtpRecord {
  email: string;
  otpHash: string;
  expiresAt: number;
  attempts: number;
  dob: string;
  requestedAt: number;
  passwordCredential?: AdminCredential;
}

interface RateLimitRecord {
  timestamps: number[];
  lastSentAt: number;
}

interface AdminCredential {
  salt: string;
  hash: string;
}

interface PersistedStore {
  users: Record<string, CustomerProfile>;
  userCredentials: Record<string, AdminCredential>;
  orders: Order[];
  products: Product[];
  settings: StoreSettings;
  adminCredential: AdminCredential | null;
}

const DEFAULT_CATEGORY_LABELS = {
  all: 'সব পণ্য',
  condoms: 'কন্ডোম',
  lubricants: 'লুব্রিকেন্ট',
  sensual: 'সেনসুয়াল ওয়েল',
  couples: 'কাপলস কিট',
  care: 'পার্সোনাল কেয়ার',
};

const DEFAULT_PAYMENT_METHODS: NonNullable<StoreSettings['paymentMethods']> = [
  {
    id: 'bkash',
    label: 'বিকাশ',
    english: 'bKash',
    number: '',
    instruction: 'bKash অ্যাপ থেকে Send Money নির্বাচন করে নিচের নম্বরে পেমেন্ট সম্পন্ন করুন।',
    enabled: true,
  },
  {
    id: 'nagad',
    label: 'নগদ',
    english: 'Nagad',
    number: '',
    instruction: 'Nagad অ্যাপ থেকে Send Money করুন এবং প্রাপ্ত Transaction ID নিচে দিন।',
    enabled: true,
  },
  {
    id: 'rocket',
    label: 'রকেট',
    english: 'Rocket',
    number: '',
    instruction: 'Rocket অ্যাপ থেকে Send Money করে আপনার TrxID ও প্রেরক নম্বর যুক্ত করুন।',
    enabled: true,
  },
];

const DEFAULT_SETTINGS: StoreSettings = {
  heroTitle: 'ঘনিষ্ঠ মুহূর্তের জন্য আভিজাত্য ও পূর্ণ গোপনীয়তা',
  heroSubtitle:
    'প্রিমিয়াম কন্ডোম, লুব্রিকেন্ট ও সেনসুয়াল কালেকশন। যেকোনো পণ্যে ট্যাপ করলেই সরাসরি অর্ডার করতে পারবেন।',
  heroCta: 'কালেকশন দেখুন',
  categoryLabels: { ...DEFAULT_CATEGORY_LABELS },
  paymentMethods: DEFAULT_PAYMENT_METHODS.map((m) => ({ ...m })),
  deliveryFees: { ...DELIVERY_FEES },
  freeDeliveryThreshold: FREE_DELIVERY_THRESHOLD,
  storeBio: 'আপনার ব্যক্তিগত সুরক্ষা, সম্মান ও স্বাচ্ছন্দ্য নিশ্চিত করাই আমাদের একমাত্র অঙ্গীকার।',
};

function mergeStoreSettings(input?: Partial<StoreSettings> | null): StoreSettings {
  const incomingLabels = input?.categoryLabels;
  const incomingPayments = Array.isArray(input?.paymentMethods) ? input!.paymentMethods : [];
  return {
    heroTitle: input?.heroTitle?.trim() || DEFAULT_SETTINGS.heroTitle,
    heroSubtitle: input?.heroSubtitle?.trim() || DEFAULT_SETTINGS.heroSubtitle,
    heroCta: input?.heroCta?.trim() || DEFAULT_SETTINGS.heroCta,
    categoryLabels: {
      all: incomingLabels?.all?.trim() || DEFAULT_CATEGORY_LABELS.all,
      condoms: incomingLabels?.condoms?.trim() || DEFAULT_CATEGORY_LABELS.condoms,
      lubricants: incomingLabels?.lubricants?.trim() || DEFAULT_CATEGORY_LABELS.lubricants,
      sensual: incomingLabels?.sensual?.trim() || DEFAULT_CATEGORY_LABELS.sensual,
      couples: incomingLabels?.couples?.trim() || DEFAULT_CATEGORY_LABELS.couples,
      care: incomingLabels?.care?.trim() || DEFAULT_CATEGORY_LABELS.care,
    },
    paymentMethods: DEFAULT_PAYMENT_METHODS.map((def) => {
      const found = incomingPayments.find((p) => p?.id === def.id);
      if (!found) return { ...def };
      return {
        id: def.id,
        label: found.label?.trim() || def.label,
        english: found.english?.trim() || def.english,
        number: typeof found.number === 'string' ? found.number.trim() : '',
        instruction: found.instruction?.trim() || def.instruction,
        enabled: found.enabled !== false,
      };
    }),
    deliveryFees: {
      dhaka:
        typeof input?.deliveryFees?.dhaka === 'number' && Number.isFinite(input.deliveryFees.dhaka)
          ? Math.max(0, Math.round(input.deliveryFees.dhaka))
          : DELIVERY_FEES.dhaka,
      outside_dhaka:
        typeof input?.deliveryFees?.outside_dhaka === 'number' &&
        Number.isFinite(input.deliveryFees.outside_dhaka)
          ? Math.max(0, Math.round(input.deliveryFees.outside_dhaka))
          : DELIVERY_FEES.outside_dhaka,
    },
    freeDeliveryThreshold:
      typeof input?.freeDeliveryThreshold === 'number' &&
      Number.isFinite(input.freeDeliveryThreshold)
        ? Math.max(0, Math.round(input.freeDeliveryThreshold))
        : FREE_DELIVERY_THRESHOLD,
    storeBio:
      typeof input?.storeBio === 'string' ? input.storeBio.trim() : DEFAULT_SETTINGS.storeBio,
  };
}

const CATEGORY_LABELS: Record<ProductCategory, string> = {
  condoms: 'কন্ডোম',
  lubricants: 'লুব্রিকেন্ট',
  sensual: 'সেনসুয়াল ওয়েল',
  couples: 'কাপলস কিট',
  care: 'পার্সোনাল কেয়ার',
};

const CATEGORY_DEFAULT_IMAGES: Record<ProductCategory, string> = {
  condoms: '/src/assets/images/cat_condoms_minimal_1797836256851.jpg',
  lubricants: '/src/assets/images/cat_lubricants_amber_1797836256969.jpg',
  sensual: '/src/assets/images/cat_sensual_candle_1797836257235.jpg',
  couples: '/src/assets/images/cat_couples_giftbox_1797836258577.jpg',
  care: '/src/assets/images/cat_intimate_care_1797836257013.jpg',
};

const otpStore = new Map<string, OtpRecord>();
const otpRateLimits = new Map<string, RateLimitRecord>();
const revokedTokenIds = new Set<string>();

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
  }
}

function loadStore(): PersistedStore {
  try {
    ensureDataDir();
    if (!fs.existsSync(STORE_FILE)) {
      return {
        users: {},
        userCredentials: {},
        orders: [],
        products: [...CATALOG],
        settings: { ...DEFAULT_SETTINGS },
        adminCredential: null,
      };
    }
    const raw = fs.readFileSync(STORE_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<PersistedStore>;
    return {
      users: parsed.users && typeof parsed.users === 'object' ? parsed.users : {},
      userCredentials:
        parsed.userCredentials && typeof parsed.userCredentials === 'object'
          ? parsed.userCredentials
          : {},
      orders: Array.isArray(parsed.orders) ? parsed.orders : [],
      products:
        Array.isArray(parsed.products) && parsed.products.length > 0
          ? parsed.products
          : [...CATALOG],
      settings: mergeStoreSettings(parsed.settings),
      adminCredential: parsed.adminCredential?.hash && parsed.adminCredential?.salt
        ? parsed.adminCredential
        : null,
    };
  } catch {
    return {
      users: {},
      userCredentials: {},
      orders: [],
      products: [...CATALOG],
      settings: { ...DEFAULT_SETTINGS },
      adminCredential: null,
    };
  }
}

function saveStore(store: PersistedStore): void {
  ensureDataDir();
  const resolved = path.resolve(STORE_FILE);
  if (!resolved.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Invalid store path');
  }
  const tmpFile = path.resolve(DATA_DIR, `store.${crypto.randomBytes(6).toString('hex')}.tmp`);
  fs.writeFileSync(tmpFile, JSON.stringify(store, null, 2), { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tmpFile, resolved);
}

const store: PersistedStore = loadStore();

// Admin passcode & token helpers (scrypt salted hash, env var overrides fallback)
function hashPasscode(passcode: string, salt?: string): AdminCredential {
  const usedSalt = salt || crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(passcode, usedSalt, 64).toString('hex');
  return { salt: usedSalt, hash };
}

function verifyAdminPasscode(passcode: string): boolean {
  const envPass = process.env.ADMIN_PASSCODE?.trim();
  if (envPass) {
    const a = Buffer.from(passcode);
    const b = Buffer.from(envPass);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }
  if (!store.adminCredential) return false;
  const derived = crypto.scryptSync(passcode, store.adminCredential.salt, 64);
  const stored = Buffer.from(store.adminCredential.hash, 'hex');
  return derived.length === stored.length && crypto.timingSafeEqual(derived, stored);
}

function signAdminToken(): string {
  const jti = crypto.randomBytes(12).toString('hex');
  const payload = { sub: 'admin', role: 'admin', jti, exp: Date.now() + 24 * 60 * 60 * 1000 };
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyAdminToken(token: string): { jti: string } | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, providedSig] = parts;
  if (!encoded || !providedSig) return null;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  const a = Buffer.from(providedSig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as {
      role?: string;
      jti?: string;
      exp?: number;
    };
    if (payload.role !== 'admin' || !payload.jti || !payload.exp) return null;
    if (Date.now() > payload.exp) return null;
    if (revokedTokenIds.has(payload.jti)) return null;
    return { jti: payload.jti };
  } catch {
    return null;
  }
}

function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'অ্যাডমিন লগইন প্রয়োজন।' });
    return;
  }
  const token = header.slice('Bearer '.length).trim();
  const verified = verifyAdminToken(token);
  if (!verified) {
    res.status(401).json({ error: 'অ্যাডমিন সেশনের মেয়াদ শেষ হয়েছে।' });
    return;
  }
  req.tokenJti = verified.jti;
  next();
}

// Helper functions
function normalizeGmail(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const trimmed = input.trim().toLowerCase();
  if (trimmed.length < 11 || trimmed.length > 100) return null;
  if (!/^[a-z0-9._%+-]+@gmail\.com$/.test(trimmed)) return null;
  return trimmed;
}

function maskEmail(email: string): string {
  const [local, domain] = email.split('@');
  if (!local || !domain) return '***@gmail.com';
  if (local.length <= 2) return `${local[0] ?? '*'}***@${domain}`;
  return `${local.slice(0, 2)}${'*'.repeat(Math.min(5, Math.max(2, local.length - 3)))}${local.slice(-1)}@${domain}`;
}

function calculateAge(dobString: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dobString)) return null;
  const dob = new Date(`${dobString}T00:00:00Z`);
  if (Number.isNaN(dob.getTime())) return null;
  const now = new Date();
  let age = now.getUTCFullYear() - dob.getUTCFullYear();
  const monthDiff = now.getUTCMonth() - dob.getUTCMonth();
  if (monthDiff < 0 || (monthDiff === 0 && now.getUTCDate() < dob.getUTCDate())) {
    age -= 1;
  }
  if (age < 0 || age > 120) return null;
  return age;
}

function hashOtp(email: string, otp: string): string {
  return crypto.createHmac('sha256', OTP_HMAC_SECRET).update(`${email}:${otp}`).digest('hex');
}

function generateAlias(prefix = 'অতিথি'): string {
  const num = crypto.randomInt(100, 999);
  return `${prefix}-${num}`;
}

function generateRefCode(): string {
  const digits = crypto.randomInt(1000, 9999);
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const c1 = chars[crypto.randomInt(0, chars.length)];
  const c2 = chars[crypto.randomInt(0, chars.length)];
  return `NSH-${c1}${c2}${digits}`;
}

function signSessionToken(email: string): string {
  const jti = crypto.randomBytes(12).toString('hex');
  const payload = {
    sub: email,
    jti,
    exp: Date.now() + SESSION_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifySessionToken(token: string): { email: string; jti: string } | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, providedSig] = parts;
  if (!encoded || !providedSig) return null;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  const a = Buffer.from(providedSig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as {
      sub?: string;
      jti?: string;
      exp?: number;
    };
    if (!payload.sub || !payload.jti || !payload.exp) return null;
    if (Date.now() > payload.exp) return null;
    if (revokedTokenIds.has(payload.jti)) return null;
    return { email: payload.sub, jti: payload.jti };
  } catch {
    return null;
  }
}

function sanitizeText(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, maxLen);
}

// SMTP Transport Helper
function cleanEnv(raw: string | undefined, keyName?: string): string {
  if (!raw) return '';
  let val = raw.trim();
  if (keyName && val.toUpperCase().startsWith(`${keyName.toUpperCase()}=`)) {
    val = val.slice(keyName.length + 1).trim();
  }
  return val.replace(/^['"`]+|['"`]+$/g, '').trim();
}

function getSmtpCreds() {
  const host = cleanEnv(process.env.SMTP_HOST, 'SMTP_HOST') || 'smtp.gmail.com';
  const port = Number(cleanEnv(process.env.SMTP_PORT, 'SMTP_PORT') || 465);
  const user = cleanEnv(process.env.SMTP_USER, 'SMTP_USER').toLowerCase();
  // Google App Passwords are strictly 16 letters (often displayed with spaces)
  const pass = cleanEnv(process.env.SMTP_PASS, 'SMTP_PASS').replace(/[\s-]+/g, '');
  const rawFrom = cleanEnv(process.env.SMTP_FROM, 'SMTP_FROM');
  const from =
    rawFrom && !rawFrom.includes('example.com') ? rawFrom : `Nishi Care <${user}>`;
  return { host, port, user, pass, from };
}

let lastFailedSmtpFingerprint: string | null = null;

function getSmtpFingerprint(): string {
  const { host, port, user, pass } = getSmtpCreds();
  return `${host}:${port}:${user}:${pass.length}:${crypto.createHash('sha256').update(pass).digest('hex').slice(0, 8)}`;
}

function isSmtpConfigured(): boolean {
  const { host, user, pass } = getSmtpCreds();
  if (!user || !pass) return false;
  if (host.toLowerCase() === 'smtp.gmail.com') {
    if (!user.includes('@') || !/^[a-zA-Z0-9]{16}$/.test(pass)) {
      return false;
    }
  }
  return true;
}

function createMailer() {
  const { host, port, user, pass } = getSmtpCreds();
  if (host.toLowerCase() === 'smtp.gmail.com') {
    return nodemailer.createTransport({
      service: 'gmail',
      auth: { user, pass },
    });
  }
  return nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    requireTLS: port === 587,
    auth: { user, pass },
  });
}

async function sendOtpEmail(toEmail: string, otpCode: string): Promise<void> {
  const transporter = createMailer();
  const { from } = getSmtpCreds();
  await transporter.sendMail({
    from,
    to: toEmail,
    subject: `Nishi - 18+ যাচাইকরণ কোড: ${otpCode}`,
    text: `আপনার Nishi - 18+ অ্যাকাউন্ট যাচাইকরণের জন্য ওয়ান-টাইম কোড (OTP) হলো: ${otpCode}\n\nএই কোডটি ৫ মিনিটের মধ্যে মেয়াদোত্তীর্ণ হবে। আপনার গোপনীয়তা আমাদের সর্বোচ্চ অগ্রাধিকার — এই কোড কারও সাথে শেয়ার করবেন না।`,
    html: `
      <div style="background:#0E0A0D;color:#F5ECE8;padding:36px 24px;font-family:'Segoe UI',Arial,sans-serif;">
        <div style="max-width:480px;margin:0 auto;background:#171115;border:1px solid #2E2128;border-radius:12px;padding:32px;">
          <p style="margin:0 0 8px;font-size:22px;font-weight:600;color:#D8B898;letter-spacing:0.04em;">Nishi - 18+</p>
          <h1 style="margin:0 0 12px;font-size:20px;font-weight:600;color:#F5ECE8;">আপনার Gmail যাচাইকরণ কোড</h1>
          <p style="margin:0 0 24px;font-size:14px;line-height:1.6;color:#B8A5A8;">
            ১৮+ বয়স যাচাই এবং আপনার অ্যাকাউন্টে প্রবেশের জন্য নিচের ৪-অঙ্কের কোডটি ব্যবহার করুন।
          </p>
          <div style="background:#0E0A0D;border:1px solid #9F2A47;border-radius:8px;padding:18px;text-align:center;margin-bottom:24px;">
            <span style="font-size:32px;letter-spacing:0.35em;font-weight:700;color:#F5ECE8;">${otpCode}</span>
          </div>
          <p style="margin:0;font-size:12px;line-height:1.6;color:#927E82;">
            কোডটির মেয়াদ ৫ মিনিট। আপনি এই অনুরোধ না করে থাকলে ইমেইলটি উপেক্ষা করুন। এই ইমেইলে কোনো পণ্যের নাম বা ব্যক্তিগত তথ্য সংরক্ষণ করা হয় না।
          </p>
        </div>
      </div>
    `,
  });
}

async function sendDiscreetOrderEmail(toEmail: string, order: Order): Promise<void> {
  if (!isSmtpConfigured()) return;
  const fingerprint = getSmtpFingerprint();
  if (lastFailedSmtpFingerprint === fingerprint) return;

  try {
    const transporter = createMailer();
    const { from } = getSmtpCreds();
    // Completely discreet — NEVER include sensitive product names in email subject or body!
    await transporter.sendMail({
      from,
      to: toEmail,
      subject: `অর্ডার নিশ্চিত হয়েছে · ${order.referenceCode}`,
      text: `আপনার গোপনীয় অর্ডার (${order.referenceCode}) সফলভাবে গ্রহণ করা হয়েছে।\nমোট পরিমাণ: ৳${order.total}\nপ্যাকেজিং: ১০০% আনব্র্যান্ডেড প্লেন বক্স।`,
      html: `
        <div style="background:#0E0A0D;color:#F5ECE8;padding:32px 24px;font-family:'Segoe UI',Arial,sans-serif;">
          <div style="max-width:480px;margin:0 auto;background:#171115;border:1px solid #2E2128;border-radius:12px;padding:28px;">
            <p style="margin:0 0 8px;font-size:18px;font-weight:600;color:#D8B898;">Nishi - 18+</p>
            <h2 style="margin:0 0 12px;font-size:18px;color:#F5ECE8;">আপনার পার্সেল অনুরোধ গৃহীত হয়েছে</h2>
            <p style="margin:0 0 18px;font-size:14px;color:#B8A5A8;line-height:1.6;">
              আপনার গোপনীয়তা রক্ষার্থে এই ইমেইলে কোনো পণ্যের বিবরণ রাখা হয়নি।
            </p>
            <div style="background:#0E0A0D;border-radius:8px;padding:16px;font-size:13px;line-height:1.8;color:#E4D7D3;">
              <div><strong>রেফারেন্স কোড:</strong> ${order.referenceCode}</div>
              <div><strong>মোট পরিমাণ:</strong> ৳${order.total}</div>
              <div><strong>প্যাকেজিং:</strong> সাধারণ সিল্ড বক্স (কোনো লোগো নেই)</div>
            </div>
          </div>
        </div>
      `,
    });
    lastFailedSmtpFingerprint = null;
  } catch (err) {
    const smtpErr = err as { code?: string; responseCode?: number; message?: string };
    if (smtpErr.code === 'EAUTH' || smtpErr.responseCode === 535) {
      lastFailedSmtpFingerprint = fingerprint;
      console.warn(
        'Discreet order email skipped: Gmail SMTP authentication failed (535). Update SMTP_PASS with a valid 16-character Google App Password.'
      );
      return;
    }
    console.warn('Discreet order email skipped:', smtpErr.code || smtpErr.message || 'SMTP_ERROR');
  }
}

// Auth middleware
interface AuthedRequest extends Request {
  userEmail?: string;
  tokenJti?: string;
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'অনুগ্রহ করে প্রথমে আপনার Gmail দিয়ে OTP যাচাই করুন।' });
    return;
  }
  const token = header.slice('Bearer '.length).trim();
  const verified = verifySessionToken(token);
  if (!verified) {
    res.status(401).json({ error: 'সেশনের মেয়াদ শেষ হয়েছে। অনুগ্রহ করে পুনরায় লগইন করুন।' });
    return;
  }
  req.userEmail = verified.email;
  req.tokenJti = verified.jti;
  next();
}

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' }));

// Security headers
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  next();
});

// API Routes
app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

app.get('/api/config', (_req, res) => {
  const getSavedNumber = (id: PaymentMethod) =>
    store.settings.paymentMethods?.find((m) => m.id === id)?.number?.trim() || '';
  const config: AppConfig = {
    smtpConfigured: isSmtpConfigured(),
    merchantNumbers: {
      bkash: getSavedNumber('bkash') || process.env.BKASH_NUMBER?.trim() || '',
      nagad: getSavedNumber('nagad') || process.env.NAGAD_NUMBER?.trim() || '',
      rocket: getSavedNumber('rocket') || process.env.ROCKET_NUMBER?.trim() || '',
    },
    freeDeliveryThreshold: store.settings.freeDeliveryThreshold ?? FREE_DELIVERY_THRESHOLD,
    deliveryFees: store.settings.deliveryFees ?? DELIVERY_FEES,
  };
  res.json(config);
});

app.get('/api/settings', (_req, res) => {
  res.json({ settings: store.settings });
});

app.get('/api/products', (_req, res) => {
  res.json({ products: store.products });
});

// Admin Auth & Management Routes
app.get('/api/admin/status', (req, res) => {
  const header = req.headers.authorization;
  const token = header?.startsWith('Bearer ') ? header.slice('Bearer '.length).trim() : '';
  const authenticated = Boolean(token && verifyAdminToken(token));
  res.json({
    envConfigured: Boolean(process.env.ADMIN_PASSCODE?.trim()),
    claimed: Boolean(store.adminCredential),
    authenticated,
  });
});

app.post('/api/admin/setup', (req, res) => {
  if (process.env.ADMIN_PASSCODE?.trim()) {
    res.status(409).json({ error: 'সার্ভার Secrets-এ আগে থেকেই অ্যাডমিন পাসকোড সেট করা আছে।' });
    return;
  }
  if (store.adminCredential) {
    res.status(409).json({ error: 'অ্যাডমিন পাসওয়ার্ড ইতিমধ্যে সেট করা হয়ে গেছে।' });
    return;
  }
  const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
  if (passcode.length < 6 || passcode.length > 64) {
    res.status(400).json({ error: 'অন্তত ৬ অক্ষরের একটি শক্তিশালী পাসওয়ার্ড দিন।' });
    return;
  }
  store.adminCredential = hashPasscode(passcode);
  saveStore(store);
  res.status(201).json({ token: signAdminToken() });
});

app.post('/api/admin/login', (req, res) => {
  const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
  if (!passcode || !verifyAdminPasscode(passcode)) {
    res.status(401).json({ error: 'ভুল অ্যাডমিন পাসওয়ার্ড।' });
    return;
  }
  res.json({ token: signAdminToken() });
});

app.post('/api/admin/change-password', requireAdmin, (req, res) => {
  const currentPassword =
    typeof req.body?.currentPassword === 'string' ? req.body.currentPassword.trim() : '';
  const newPassword =
    typeof req.body?.newPassword === 'string' ? req.body.newPassword.trim() : '';

  if (!currentPassword || !verifyAdminPasscode(currentPassword)) {
    res.status(401).json({ error: 'বর্তমান পাসওয়ার্ডটি সঠিক নয়।' });
    return;
  }
  if (newPassword.length < 6 || newPassword.length > 64) {
    res.status(400).json({ error: 'নতুন পাসওয়ার্ড অন্তত ৬ অক্ষরের হতে হবে।' });
    return;
  }

  store.adminCredential = hashPasscode(newPassword);
  saveStore(store);
  res.json({ ok: true, token: signAdminToken() });
});

app.post('/api/admin/logout', requireAdmin, (req: AuthedRequest, res) => {
  if (req.tokenJti) {
    revokedTokenIds.add(req.tokenJti);
  }
  res.json({ ok: true });
});

app.get('/api/admin/orders', requireAdmin, (_req, res) => {
  const sorted = [...store.orders].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
  res.json({ orders: sorted });
});

app.patch('/api/admin/orders/:id/status', requireAdmin, (req, res) => {
  const orderId = sanitizeText(req.params.id, 64);
  const statusRaw = sanitizeText(req.body?.status, 30);
  const allowedStatuses: OrderStatus[] = [
    'pending_verification',
    'confirmed',
    'discreetly_shipped',
    'delivered',
    'cancelled',
  ];
  if (!allowedStatuses.includes(statusRaw as OrderStatus)) {
    res.status(400).json({ error: 'অবৈধ অর্ডার স্ট্যাটাস।' });
    return;
  }
  const order = store.orders.find((o) => o.id === orderId);
  if (!order) {
    res.status(404).json({ error: 'অর্ডারটি পাওয়া যায়নি।' });
    return;
  }
  order.status = statusRaw as OrderStatus;
  saveStore(store);
  res.json({ order });
});

app.delete('/api/admin/orders/:id', requireAdmin, (req, res) => {
  const orderId = sanitizeText(req.params.id, 64);
  const idx = store.orders.findIndex((o) => o.id === orderId);
  if (idx === -1) {
    res.status(404).json({ error: 'অর্ডারটি পাওয়া যায়নি।' });
    return;
  }
  store.orders.splice(idx, 1);
  saveStore(store);
  res.json({ deleted: true, id: orderId });
});

app.patch('/api/admin/settings', requireAdmin, (req, res) => {
  const heroTitle = sanitizeText(req.body?.heroTitle, 120);
  const heroSubtitle = sanitizeText(req.body?.heroSubtitle, 320);
  const heroCta = sanitizeText(req.body?.heroCta, 40);
  if (heroTitle.length < 2 || heroSubtitle.length < 5 || heroCta.length < 2) {
    res.status(400).json({ error: 'শিরোনাম, বিবরণ ও বাটন টেক্সট সঠিকভাবে পূরণ করুন।' });
    return;
  }

  const current = mergeStoreSettings(store.settings);
  const rawLabels = req.body?.categoryLabels;
  const nextLabels = {
    all: sanitizeText(rawLabels?.all, 40) || current.categoryLabels!.all,
    condoms: sanitizeText(rawLabels?.condoms, 40) || current.categoryLabels!.condoms,
    lubricants: sanitizeText(rawLabels?.lubricants, 40) || current.categoryLabels!.lubricants,
    sensual: sanitizeText(rawLabels?.sensual, 40) || current.categoryLabels!.sensual,
    couples: sanitizeText(rawLabels?.couples, 40) || current.categoryLabels!.couples,
    care: sanitizeText(rawLabels?.care, 40) || current.categoryLabels!.care,
  };

  const rawPayments = Array.isArray(req.body?.paymentMethods) ? req.body.paymentMethods : null;
  const nextPayments = current.paymentMethods!.map((def) => {
    const found = rawPayments?.find((p: { id?: string }) => p?.id === def.id);
    if (!found) return { ...def };
    return {
      id: def.id,
      label: sanitizeText(found.label, 30) || def.label,
      english: sanitizeText(found.english, 30) || def.english,
      number: sanitizeText(found.number, 25),
      instruction: sanitizeText(found.instruction, 220) || def.instruction,
      enabled: found.enabled !== false,
    };
  });

  if (!nextPayments.some((m) => m.enabled)) {
    res.status(400).json({ error: 'অন্তত একটি পেমেন্ট অপশন চালু রাখতে হবে।' });
    return;
  }

  const rawDhaka = req.body?.deliveryFees?.dhaka;
  const rawOutside = req.body?.deliveryFees?.outside_dhaka;
  const rawFree = req.body?.freeDeliveryThreshold;

  const dhakaFee =
    rawDhaka !== undefined && Number.isFinite(Number(rawDhaka))
      ? Math.min(5000, Math.max(0, Math.round(Number(rawDhaka))))
      : current.deliveryFees!.dhaka;
  const outsideFee =
    rawOutside !== undefined && Number.isFinite(Number(rawOutside))
      ? Math.min(5000, Math.max(0, Math.round(Number(rawOutside))))
      : current.deliveryFees!.outside_dhaka;
  const freeThreshold =
    rawFree !== undefined && Number.isFinite(Number(rawFree))
      ? Math.min(100000, Math.max(0, Math.round(Number(rawFree))))
      : current.freeDeliveryThreshold!;

  const storeBio =
    typeof req.body?.storeBio === 'string'
      ? sanitizeText(req.body.storeBio, 320)
      : current.storeBio || '';

  store.settings = {
    heroTitle,
    heroSubtitle,
    heroCta,
    categoryLabels: nextLabels,
    paymentMethods: nextPayments,
    deliveryFees: { dhaka: dhakaFee, outside_dhaka: outsideFee },
    freeDeliveryThreshold: freeThreshold,
    storeBio,
  };
  saveStore(store);
  res.json({ settings: store.settings });
});

app.post('/api/admin/upload', requireAdmin, (req, res) => {
  ensureUploadsDir();
  const rawContentType = String(req.headers['content-type'] || '')
    .split(';')[0]
    .trim()
    .toLowerCase();
  const typeMeta = ALLOWED_UPLOAD_TYPES[rawContentType];
  if (!typeMeta) {
    res.status(400).json({ error: 'শুধুমাত্র ছবি (JPG/PNG/WebP) বা ভিডিও (MP4/WebM/MOV) আপলোড করুন।' });
    return;
  }

  const contentLength = Number(req.headers['content-length'] || 0);
  if (contentLength > MAX_UPLOAD_BYTES) {
    res.status(413).json({ error: 'ফাইলের সাইজ সর্বোচ্চ ১০০ MB হতে পারবে।' });
    return;
  }

  const filename = `${typeMeta.mediaType}-${Date.now()}-${crypto.randomBytes(6).toString('hex')}${typeMeta.ext}`;
  const targetPath = path.resolve(UPLOADS_DIR, filename);
  const writeStream = fs.createWriteStream(targetPath);

  let received = 0;
  let aborted = false;

  const cleanup = () => {
    try {
      if (fs.existsSync(targetPath)) fs.unlinkSync(targetPath);
    } catch {
      // Ignore cleanup error
    }
  };

  req.on('data', (chunk: Buffer) => {
    if (aborted) return;
    received += chunk.length;
    if (received > MAX_UPLOAD_BYTES) {
      aborted = true;
      writeStream.destroy();
      cleanup();
      res.status(413).json({ error: 'ফাইলের সাইজ সর্বোচ্চ ১০০ MB হতে পারবে।' });
      req.destroy();
      return;
    }
    if (!writeStream.write(chunk)) {
      req.pause();
      writeStream.once('drain', () => req.resume());
    }
  });

  req.on('end', () => {
    if (aborted) return;
    if (received === 0) {
      writeStream.destroy();
      cleanup();
      res.status(400).json({ error: 'খালি ফাইল আপলোড করা যাবে না।' });
      return;
    }
    writeStream.end(() => {
      res.status(201).json({
        url: `/api/media/${filename}`,
        mediaType: typeMeta.mediaType,
        mimeType: rawContentType,
        size: received,
      });
    });
  });

  req.on('error', () => {
    if (aborted) return;
    aborted = true;
    writeStream.destroy();
    cleanup();
    res.status(500).json({ error: 'ফাইল আপলোডে সমস্যা হয়েছে।' });
  });

  writeStream.on('error', () => {
    if (aborted) return;
    aborted = true;
    cleanup();
    res.status(500).json({ error: 'ফাইল সংরক্ষণে সমস্যা হয়েছে।' });
  });
});

app.get('/api/media/:filename', (req, res) => {
  const filename = String(req.params.filename || '');
  if (!/^[a-zA-Z0-9._-]+$/.test(filename)) {
    res.status(400).json({ error: 'অবৈধ ফাইল নাম।' });
    return;
  }
  const filePath = path.resolve(UPLOADS_DIR, filename);
  if (!filePath.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(filePath)) {
    res.status(404).json({ error: 'ফাইলটি পাওয়া যায়নি।' });
    return;
  }

  const stat = fs.statSync(filePath);
  const ext = path.extname(filename).toLowerCase();
  const contentType = EXT_TO_MIME[ext] || 'application/octet-stream';
  const total = stat.size;
  const range = req.headers.range;

  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Cache-Control', 'public, max-age=86400');

  if (range) {
    const match = /bytes=(\d+)-(\d*)/.exec(range);
    if (!match) {
      res.status(416).end();
      return;
    }
    const start = Number(match[1]);
    const end = match[2] ? Math.min(Number(match[2]), total - 1) : total - 1;
    if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= total) {
      res.status(416).setHeader('Content-Range', `bytes */${total}`).end();
      return;
    }
    res.status(206);
    res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
    res.setHeader('Content-Length', String(end - start + 1));
    res.setHeader('Content-Type', contentType);
    fs.createReadStream(filePath, { start, end }).pipe(res);
    return;
  }

  res.setHeader('Content-Length', String(total));
  res.setHeader('Content-Type', contentType);
  fs.createReadStream(filePath).pipe(res);
});

app.post('/api/admin/products', requireAdmin, (req, res) => {
  const title = sanitizeText(req.body?.title, 80);
  const subtitle = sanitizeText(req.body?.subtitle, 120);
  const description = sanitizeText(req.body?.description, 500);
  const badge = sanitizeText(req.body?.badge, 24);
  const price = Math.round(Number(req.body?.price));
  const inStock = req.body?.inStock !== false;
  const imageUrl = sanitizeMediaUrl(req.body?.image);
  const videoUrl = sanitizeMediaUrl(req.body?.video);

  const catRaw = sanitizeText(req.body?.category, 60);
  if (catRaw.length < 1) {
    res.status(400).json({ error: 'ক্যাটাগরির নাম লিখুন।' });
    return;
  }
  const catInfo = resolveCategoryInfo(catRaw, req.body?.categoryLabel);

  if (title.length < 2 || !Number.isFinite(price) || price < 1 || price > 500000) {
    res.status(400).json({ error: 'পণ্যের নাম ও সঠিক মূল্য দিন।' });
    return;
  }

  const newProduct: Product = {
    id: `prod-${crypto.randomBytes(5).toString('hex')}`,
    slug: `item-${Date.now()}`,
    title,
    subtitle: subtitle || catInfo.categoryLabel,
    category: catInfo.category,
    categoryLabel: catInfo.categoryLabel,
    description: description || subtitle || title,
    highlights: ['১০০% আনব্র্যান্ডেড গোপনীয় ডেলিভারি', 'গুণগত মান যাচাইকৃত'],
    safetyNote: 'ঠান্ডা ও শুষ্ক স্থানে সংরক্ষণ করুন।',
    image: imageUrl || catInfo.defaultImage,
    video: videoUrl || undefined,
    badge: badge || undefined,
    inStock,
    defaultPrice: price,
    materialNote: catInfo.categoryLabel,
    variants: [{ id: 'v-default', label: 'স্ট্যান্ডার্ড প্যাক', price }],
  };

  store.products.unshift(newProduct);
  saveStore(store);
  res.status(201).json({ product: newProduct });
});

app.patch('/api/admin/products/:id', requireAdmin, (req, res) => {
  const productId = sanitizeText(req.params.id, 64);
  const product = store.products.find((p) => p.id === productId);
  if (!product) {
    res.status(404).json({ error: 'পণ্যটি পাওয়া যায়নি।' });
    return;
  }
  if (typeof req.body?.title === 'string') {
    const title = sanitizeText(req.body.title, 80);
    if (title.length >= 2) product.title = title;
  }
  if (typeof req.body?.subtitle === 'string') {
    product.subtitle = sanitizeText(req.body.subtitle, 120);
  }
  if (typeof req.body?.description === 'string') {
    product.description = sanitizeText(req.body.description, 500);
  }
  if (typeof req.body?.badge === 'string') {
    const badge = sanitizeText(req.body.badge, 24);
    product.badge = badge || undefined;
  }
  if (typeof req.body?.category === 'string' && sanitizeText(req.body.category, 60).length > 0) {
    const catInfo = resolveCategoryInfo(req.body.category, req.body?.categoryLabel);
    product.category = catInfo.category;
    product.categoryLabel = catInfo.categoryLabel;
    product.materialNote = catInfo.categoryLabel;
  }
  if (typeof req.body?.image === 'string') {
    const safeImg = sanitizeMediaUrl(req.body.image);
    if (safeImg) product.image = safeImg;
  }
  if (req.body?.video === '' || req.body?.video === null) {
    product.video = undefined;
  } else if (typeof req.body?.video === 'string') {
    const safeVid = sanitizeMediaUrl(req.body.video);
    if (safeVid) product.video = safeVid;
  }
  if (typeof req.body?.inStock === 'boolean') {
    product.inStock = req.body.inStock;
  }
  if (req.body?.price !== undefined) {
    const price = Math.round(Number(req.body.price));
    if (Number.isFinite(price) && price >= 1 && price <= 500000) {
      product.defaultPrice = price;
      if (product.variants.length > 0) {
        product.variants[0] = { ...product.variants[0], price };
      }
    }
  }
  saveStore(store);
  res.json({ product });
});

app.delete('/api/admin/products/:id', requireAdmin, (req, res) => {
  const productId = sanitizeText(req.params.id, 64);
  const idx = store.products.findIndex((p) => p.id === productId);
  if (idx === -1) {
    res.status(404).json({ error: 'পণ্যটি পাওয়া যায়নি।' });
    return;
  }
  store.products.splice(idx, 1);
  saveStore(store);
  res.json({ ok: true });
});

app.post('/api/auth/request-otp', async (req, res) => {
  try {
    const email = normalizeGmail(req.body?.email);
    const dob = sanitizeText(req.body?.dob, 10) || '1998-01-01';
    const ageConfirmed = req.body?.ageConfirmed !== false;
    const password = typeof req.body?.password === 'string' ? req.body.password.trim() : '';

    if (!email) {
      res.status(400).json({ error: 'সঠিক একটি @gmail.com ঠিকানা দিন।' });
      return;
    }

    if (password && (password.length < 6 || password.length > 64)) {
      res.status(400).json({ error: 'পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।' });
      return;
    }

    if (!ageConfirmed) {
      res.status(400).json({ error: '১৮+ বয়স নিশ্চিত করুন।' });
      return;
    }

    const age = calculateAge(dob);
    if (age === null || age < 18) {
      res.status(403).json({
        error: 'এই ওয়েবসাইটটি শুধুমাত্র ১৮ বছর বা তার বেশি বয়সীদের জন্য।',
      });
      return;
    }

    const now = Date.now();
    const rate = otpRateLimits.get(email) || { timestamps: [], lastSentAt: 0 };
    rate.timestamps = rate.timestamps.filter((ts) => now - ts < OTP_WINDOW_MS);

    if (now - rate.lastSentAt < OTP_COOLDOWN_MS) {
      const waitSec = Math.ceil((OTP_COOLDOWN_MS - (now - rate.lastSentAt)) / 1000);
      res.status(429).json({
        error: `অনুগ্রহ করে ${waitSec} সেকেন্ড পর আবার কোড পাঠান।`,
      });
      return;
    }

    if (rate.timestamps.length >= OTP_MAX_REQUESTS_PER_WINDOW) {
      res.status(429).json({
        error: 'অনেকবার অনুরোধ করা হয়েছে। কিছুক্ষণ পর আবার চেষ্টা করুন।',
      });
      return;
    }

    if (!isSmtpConfigured()) {
      res.status(503).json({
        code: 'SMTP_NOT_CONFIGURED',
        error: 'এই মুহূর্তে ইমেইলে কোড পাঠানো যাচ্ছে না। নিচের Google বাটনে ট্যাপ করে সরাসরি প্রবেশ করুন।',
      });
      return;
    }

    const otpCode = String(crypto.randomInt(1000, 10000));
    const otpHash = hashOtp(email, otpCode);
    const existingPending = otpStore.get(email);
    const passwordCredential = password
      ? hashPasscode(password)
      : existingPending?.passwordCredential;

    await sendOtpEmail(email, otpCode);

    otpStore.set(email, {
      email,
      otpHash,
      expiresAt: now + OTP_TTL_MS,
      attempts: 0,
      dob,
      requestedAt: now,
      passwordCredential,
    });

    rate.timestamps.push(now);
    rate.lastSentAt = now;
    otpRateLimits.set(email, rate);

    res.json({
      sent: true,
      maskedEmail: maskEmail(email),
      expiresInSeconds: Math.floor(OTP_TTL_MS / 1000),
      cooldownSeconds: Math.floor(OTP_COOLDOWN_MS / 1000),
    });
  } catch (err) {
    const smtpErr = err as Error & { code?: string; responseCode?: number };
    const isAuthError =
      smtpErr.code === 'EAUTH' ||
      smtpErr.responseCode === 535 ||
      /535|Invalid login|Username and Password not accepted/i.test(smtpErr.message || '');

    if (isAuthError) {
      lastFailedSmtpFingerprint = getSmtpFingerprint();
      console.warn('OTP email auth rejected by SMTP provider.');
      res.status(502).json({
        code: 'SMTP_AUTH_FAILED',
        error: 'এই মুহূর্তে ইমেইলে কোড পাঠানো যাচ্ছে না। নিচের Google বাটনে ট্যাপ করে সরাসরি প্রবেশ করুন।',
      });
      return;
    }

    console.warn('OTP email delivery failed:', smtpErr.code || 'SMTP_ERROR');
    res.status(500).json({
      code: 'SMTP_FAILED',
      error: 'এই মুহূর্তে ইমেইলে কোড পাঠানো যাচ্ছে না। নিচের Google বাটনে ট্যাপ করে সরাসরি প্রবেশ করুন।',
    });
  }
});

app.post('/api/auth/verify-otp', (req, res) => {
  const email = normalizeGmail(req.body?.email);
  const otp = sanitizeText(req.body?.otp, 6).replace(/\D/g, '');

  if (!email || !/^\d{4}$/.test(otp)) {
    res.status(400).json({ error: 'সঠিক ৪-অঙ্কের কোডটি লিখুন।' });
    return;
  }

  const record = otpStore.get(email);
  if (!record) {
    res.status(400).json({ error: 'কোনো সক্রিয় কোড পাওয়া যায়নি। নতুন কোড নিন।' });
    return;
  }

  if (Date.now() > record.expiresAt) {
    otpStore.delete(email);
    res.status(400).json({ error: 'কোডের মেয়াদ শেষ হয়ে গেছে। নতুন কোড নিন।' });
    return;
  }

  if (record.attempts >= OTP_MAX_VERIFY_ATTEMPTS) {
    otpStore.delete(email);
    res.status(429).json({ error: 'অনেকবার ভুল কোড দেওয়া হয়েছে। নতুন কোড নিন।' });
    return;
  }

  const expectedHash = record.otpHash;
  const providedHash = hashOtp(email, otp);
  const a = Buffer.from(expectedHash, 'hex');
  const b = Buffer.from(providedHash, 'hex');

  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    record.attempts += 1;
    otpStore.set(email, record);
    const remaining = Math.max(0, OTP_MAX_VERIFY_ATTEMPTS - record.attempts);
    res.status(401).json({
      error: `কোডটি সঠিক নয়। আর ${remaining} বার চেষ্টা করতে পারবেন।`,
    });
    return;
  }

  // Verified — remove OTP immediately so it cannot be reused
  const pendingCred = record.passwordCredential;
  otpStore.delete(email);

  let profile = store.users[email];
  if (!profile) {
    const localPart = email.split('@')[0] || 'User';
    profile = {
      email,
      maskedEmail: maskEmail(email),
      displayAlias: localPart,
      authProvider: 'otp',
      ageVerified: true,
      dobVerifiedAt: new Date().toISOString(),
      defaultHideNameOnPayment: true,
    };
    store.users[email] = profile;
  }
  if (pendingCred) {
    store.userCredentials[email] = pendingCred;
  }
  saveStore(store);

  const token = signSessionToken(email);
  res.json({ token, user: profile });
});

app.post('/api/auth/login-password', (req, res) => {
  const email = normalizeGmail(req.body?.email);
  const password = typeof req.body?.password === 'string' ? req.body.password.trim() : '';

  if (!email || !password) {
    res.status(400).json({ error: 'আপনার Gmail ও পাসওয়ার্ড লিখুন।' });
    return;
  }

  const cred = store.userCredentials[email];
  const profile = store.users[email];
  if (!cred || !profile) {
    res.status(401).json({
      error: 'এই Gmail দিয়ে কোনো অ্যাকাউন্ট পাওয়া যায়নি। নতুন একাউন্ট ট্যাবে গিয়ে সাইন আপ করুন।',
    });
    return;
  }

  const derived = crypto.scryptSync(password, cred.salt, 64);
  const stored = Buffer.from(cred.hash, 'hex');
  if (derived.length !== stored.length || !crypto.timingSafeEqual(derived, stored)) {
    res.status(401).json({ error: 'পাসওয়ার্ডটি সঠিক নয়। আবার চেষ্টা করুন।' });
    return;
  }

  const token = signSessionToken(email);
  res.json({ token, user: profile });
});

function getFirebaseProjectId(): string {
  try {
    const cfgPath = path.resolve(ROOT_DIR, 'firebase-applet-config.json');
    const raw = fs.readFileSync(cfgPath, 'utf8');
    const parsed = JSON.parse(raw) as { projectId?: string };
    return typeof parsed.projectId === 'string' ? parsed.projectId.trim() : '';
  } catch {
    return '';
  }
}

function getAdminAuth() {
  const projectId = getFirebaseProjectId();
  if (!projectId) {
    throw new Error('Firebase projectId is not configured.');
  }
  const firebaseApp = getApps().length ? getApp() : initializeApp({ projectId });
  return getFirebaseAdminAuth(firebaseApp);
}

app.post('/api/auth/google', async (req, res) => {
  const idToken = typeof req.body?.idToken === 'string' ? req.body.idToken.trim() : '';
  if (!idToken || idToken.length > 8192) {
    res.status(400).json({ error: 'বৈধ Google যাচাইকরণ টোকেন পাওয়া যায়নি।' });
    return;
  }

  try {
    const decoded = await getAdminAuth().verifyIdToken(idToken);
    const rawEmail = typeof decoded.email === 'string' ? decoded.email.trim().toLowerCase() : '';
    if (!rawEmail || !decoded.email_verified) {
      res.status(401).json({ error: 'এই Gmail অ্যাকাউন্টটি যাচাইকৃত নয়।' });
      return;
    }

    const googleName = sanitizeText(
      typeof decoded.name === 'string' && decoded.name.trim()
        ? decoded.name
        : rawEmail.split('@')[0],
      48
    );
    const pictureUrl =
      typeof decoded.picture === 'string' && /^https:\/\//i.test(decoded.picture)
        ? decoded.picture.slice(0, 500)
        : undefined;

    const existingProfile = store.users[rawEmail];
    const profile: CustomerProfile = existingProfile
      ? {
          ...existingProfile,
          displayAlias: googleName || existingProfile.displayAlias,
          photoURL: pictureUrl || existingProfile.photoURL,
          authProvider: 'google',
          ageVerified: true,
        }
      : {
          email: rawEmail,
          maskedEmail: maskEmail(rawEmail),
          displayAlias: googleName || rawEmail.split('@')[0],
          photoURL: pictureUrl,
          authProvider: 'google',
          ageVerified: true,
          dobVerifiedAt: new Date().toISOString(),
          defaultHideNameOnPayment: true,
        };

    store.users[rawEmail] = profile;
    saveStore(store);

    const token = signSessionToken(rawEmail);
    res.json({ token, user: profile });
  } catch (err) {
    console.warn('Google ID token verification failed:', (err as Error)?.message || 'INVALID_TOKEN');
    res.status(401).json({ error: 'Google সাইন-ইন যাচাই করা যায়নি। আবার চেষ্টা করুন।' });
  }
});

app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
  const email = req.userEmail!;
  const profile = store.users[email];
  if (!profile) {
    res.status(404).json({ error: 'অ্যাকাউন্ট পাওয়া যায়নি।' });
    return;
  }
  res.json({ user: profile });
});

app.patch('/api/auth/profile', requireAuth, (req: AuthedRequest, res) => {
  const email = req.userEmail!;
  const profile = store.users[email];
  if (!profile) {
    res.status(404).json({ error: 'অ্যাকাউন্ট পাওয়া যায়নি।' });
    return;
  }
  const newAlias = sanitizeText(req.body?.displayAlias, 32);
  if (newAlias.length >= 2) {
    profile.displayAlias = newAlias;
  }
  if (typeof req.body?.defaultHideNameOnPayment === 'boolean') {
    profile.defaultHideNameOnPayment = req.body.defaultHideNameOnPayment;
  }
  store.users[email] = profile;
  saveStore(store);
  res.json({ user: profile });
});

app.post('/api/auth/logout', requireAuth, (req: AuthedRequest, res) => {
  if (req.tokenJti) {
    revokedTokenIds.add(req.tokenJti);
  }
  res.json({ ok: true });
});

app.get('/api/orders', requireAuth, (req: AuthedRequest, res) => {
  const email = req.userEmail!;
  const userOrders = store.orders
    .filter((order) => order.ownerEmail === email)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  res.json({ orders: userOrders });
});

app.post('/api/orders', requireAuth, async (req: AuthedRequest, res) => {
  const email = req.userEmail!;
  const profile = store.users[email];
  if (!profile || !profile.ageVerified) {
    res.status(403).json({ error: 'অর্ডার করার আগে ১৮+ বয়স ও Gmail OTP যাচাই আবশ্যক।' });
    return;
  }

  const rawItems = req.body?.items;
  if (!Array.isArray(rawItems) || rawItems.length === 0 || rawItems.length > 20) {
    res.status(400).json({ error: 'ব্যাগে অন্তত একটি পণ্য যোগ করুন।' });
    return;
  }

  // Server-side authoritative pricing — never trust client prices
  const orderItems: OrderItem[] = [];
  let subtotal = 0;

  for (const raw of rawItems) {
    const productId = sanitizeText(raw?.productId, 60);
    const variantId = sanitizeText(raw?.variantId, 60);
    const quantity = Number(raw?.quantity);

    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 10) {
      res.status(400).json({ error: 'পণ্যের পরিমাণ সঠিক নয় (১ থেকে ১০ এর মধ্যে)।' });
      return;
    }

    const product = store.products.find((p) => p.id === productId);
    if (!product || !product.inStock) {
      res.status(400).json({ error: 'নির্বাচিত পণ্যটি বর্তমানে পাওয়া যাচ্ছে না।' });
      return;
    }

    const variant = product.variants.find((v) => v.id === variantId) || product.variants[0];
    const lineTotal = variant.price * quantity;
    subtotal += lineTotal;

    orderItems.push({
      productId: product.id,
      variantId: variant.id,
      title: product.title,
      variantLabel: variant.label,
      quantity,
      unitPrice: variant.price,
      lineTotal,
    });
  }

  const deliveryZone: DeliveryZone = req.body?.deliveryZone === 'outside_dhaka' ? 'outside_dhaka' : 'dhaka';
  const activeFees = store.settings.deliveryFees ?? DELIVERY_FEES;
  const activeFreeThreshold = store.settings.freeDeliveryThreshold ?? FREE_DELIVERY_THRESHOLD;
  const deliveryFee = subtotal >= activeFreeThreshold ? 0 : activeFees[deliveryZone];
  const total = subtotal + deliveryFee;

  const phone = sanitizeText(req.body?.phone, 14).replace(/[\s-]/g, '');
  if (!/^01[3-9]\d{8}$/.test(phone)) {
    res.status(400).json({ error: 'সঠিক ১১-অঙ্কের বাংলাদেশি মোবাইল নম্বর দিন (যেমন: 017XXXXXXXX)।' });
    return;
  }

  const address = sanitizeText(req.body?.address, 260);
  if (address.length < 10) {
    res.status(400).json({ error: 'সম্পূর্ণ ডেলিভারি ঠিকানা লিখুন।' });
    return;
  }

  const paymentMethodRaw = sanitizeText(req.body?.paymentMethod, 12);
  if (paymentMethodRaw !== 'bkash' && paymentMethodRaw !== 'nagad' && paymentMethodRaw !== 'rocket') {
    res.status(400).json({ error: 'পেমেন্ট মাধ্যম হিসেবে বিকাশ, নগদ অথবা রকেট নির্বাচন করুন।' });
    return;
  }
  const paymentMethod: PaymentMethod = paymentMethodRaw;

  const paymentSenderNumber = sanitizeText(req.body?.paymentSenderNumber, 14).replace(/[\s-]/g, '');
  if (!/^01[3-9]\d{8}$/.test(paymentSenderNumber)) {
    res.status(400).json({ error: 'যে নম্বর থেকে পেমেন্ট পাঠিয়েছেন সেই সঠিক মোবাইল নম্বরটি লিখুন।' });
    return;
  }

  const paymentTrxId = sanitizeText(req.body?.paymentTrxId, 24).toUpperCase();
  if (!/^[A-Z0-9]{6,20}$/.test(paymentTrxId)) {
    res.status(400).json({ error: 'সঠিক Transaction ID (TrxID) লিখুন।' });
    return;
  }

  const hideNameOnPayment = Boolean(req.body?.hideNameOnPayment);
  const recipientNameHidden = Boolean(req.body?.recipientNameHidden);
  const providedName = sanitizeText(req.body?.recipientName, 60);
  const recipientDisplay = recipientNameHidden
    ? profile.displayAlias
    : providedName.length >= 2
      ? providedName
      : profile.displayAlias;

  const referenceCode = generateRefCode();
  const paymentBillingAlias = hideNameOnPayment
    ? `প্রাইভেট কোড · ${referenceCode}`
    : `${recipientDisplay} · ${referenceCode}`;

  const deliveryCodeWord = sanitizeText(req.body?.deliveryCodeWord, 40);
  const courierNote = sanitizeText(req.body?.courierNote, 180);

  const newOrder: Order = {
    id: crypto.randomUUID(),
    referenceCode,
    ownerEmail: email,
    items: orderItems,
    subtotal,
    deliveryFee,
    total,
    deliveryZone,
    recipientDisplay,
    recipientNameHidden,
    phone,
    address,
    deliveryCodeWord: deliveryCodeWord || 'পার্সেল কোড নেই',
    courierNote,
    plainPackagingLabel: 'আনব্র্যান্ডেড প্লেন বক্স · প্রেরক: Nishi Care Desk',
    paymentMethod,
    hideNameOnPayment,
    paymentBillingAlias,
    paymentSenderNumber,
    paymentTrxId,
    status: 'pending_verification',
    createdAt: new Date().toISOString(),
  };

  store.orders.push(newOrder);
  saveStore(store);

  void sendDiscreetOrderEmail(email, newOrder);

  res.status(201).json({ order: newOrder });
});

app.post('/api/orders/:id/cancel', requireAuth, (req: AuthedRequest, res) => {
  const email = req.userEmail!;
  const orderId = sanitizeText(req.params.id, 64);
  const order = store.orders.find((o) => o.id === orderId && o.ownerEmail === email);

  if (!order) {
    res.status(404).json({ error: 'অর্ডারটি পাওয়া যায়নি।' });
    return;
  }

  if (order.status !== 'pending_verification') {
    res.status(400).json({ error: 'এই অর্ডারটি আর বাতিল করা সম্ভব নয়।' });
    return;
  }

  order.status = 'cancelled';
  saveStore(store);
  res.json({ order });
});

async function startServer(): Promise<void> {
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(ROOT_DIR, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Nishi server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Server boot error:', err);
  process.exit(1);
});
