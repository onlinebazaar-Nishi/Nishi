import type { OrderStatus, PaymentMethod, ProductCategory } from '../../shared/types.ts';
import heroVelvetImg from '../assets/images/hero_velvet_sanctuary_1797836255212.jpg';
import condomsImg from '../assets/images/cat_condoms_minimal_1797836256851.jpg';
import lubricantsImg from '../assets/images/cat_lubricants_amber_1797836256969.jpg';
import sensualImg from '../assets/images/cat_sensual_candle_1797836257235.jpg';
import couplesImg from '../assets/images/cat_couples_giftbox_1797836258577.jpg';
import careImg from '../assets/images/cat_intimate_care_1797836257013.jpg';

export const HERO_IMAGE = heroVelvetImg;

export const CATEGORY_IMAGES: Record<ProductCategory, string> = {
  condoms: condomsImg,
  lubricants: lubricantsImg,
  sensual: sensualImg,
  couples: couplesImg,
  care: careImg,
};

const ASSET_MAP: Record<string, string> = {
  '/src/assets/images/hero_velvet_sanctuary_1797836255212.jpg': heroVelvetImg,
  '/src/assets/images/cat_condoms_minimal_1797836256851.jpg': condomsImg,
  '/src/assets/images/cat_lubricants_amber_1797836256969.jpg': lubricantsImg,
  '/src/assets/images/cat_sensual_candle_1797836257235.jpg': sensualImg,
  '/src/assets/images/cat_couples_giftbox_1797836258577.jpg': couplesImg,
  '/src/assets/images/cat_intimate_care_1797836257013.jpg': careImg,
};

export function resolveAssetImage(url: string | undefined, category?: ProductCategory): string {
  if (url && ASSET_MAP[url]) return ASSET_MAP[url];
  if (url && /^https?:\/\//i.test(url)) return url;
  if (category && CATEGORY_IMAGES[category]) return CATEGORY_IMAGES[category];
  return heroVelvetImg;
}

export const CATEGORY_META: Array<{
  id: 'all' | ProductCategory;
  label: string;
  englishSub: string;
  image?: string;
}> = [
  { id: 'all', label: 'সব পণ্য', englishSub: 'All Collection' },
  {
    id: 'condoms',
    label: 'কন্ডোম',
    englishSub: 'Protection',
    image: condomsImg,
  },
  {
    id: 'lubricants',
    label: 'লুব্রিকেন্ট',
    englishSub: 'Lubricants',
    image: lubricantsImg,
  },
  {
    id: 'sensual',
    label: 'সেনসুয়াল ওয়েল',
    englishSub: 'Oils & Candles',
    image: sensualImg,
  },
  {
    id: 'couples',
    label: 'কাপলস কিট',
    englishSub: 'Couples Sets',
    image: couplesImg,
  },
  {
    id: 'care',
    label: 'পার্সোনাল কেয়ার',
    englishSub: 'Intimate Care',
    image: careImg,
  },
];

export function formatBDT(amount: number): string {
  return `৳${new Intl.NumberFormat('en-US').format(Math.round(amount))}`;
}

export function formatOrderStatus(status: OrderStatus): { label: string; tone: string } {
  switch (status) {
    case 'pending_verification':
      return { label: 'পেমেন্ট যাচাই চলছে', tone: 'text-[#8C5B19] dark:text-[#D8B898]' };
    case 'confirmed':
      return { label: 'নিশ্চিত হয়েছে', tone: 'text-[#8C213C] dark:text-[#E8C8D2]' };
    case 'discreetly_shipped':
      return { label: 'গোপনীয় ডেলিভারিতে রয়েছে', tone: 'text-[#1F6A52] dark:text-[#A7D5C4]' };
    case 'delivered':
      return { label: 'ডেলিভারি সম্পন্ন', tone: 'text-[#1F6A52] dark:text-[#A7D5C4]' };
    case 'cancelled':
      return { label: 'বাতিল করা হয়েছে', tone: 'text-[var(--text-muted)]' };
  }
}

export function formatPaymentMethod(method: PaymentMethod): string {
  switch (method) {
    case 'bkash':
      return 'বিকাশ (bKash)';
    case 'nagad':
      return 'নগদ (Nagad)';
    case 'rocket':
      return 'রকেট (Rocket)';
  }
}

export function formatDateBn(iso: string): string {
  try {
    return new Intl.DateTimeFormat('bn-BD', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }).format(new Date(iso));
  } catch {
    return iso.slice(0, 10);
  }
}
