import type {
  CategoryLabelMap,
  EditablePaymentMethod,
  OrderStatus,
  PaymentMethod,
  ProductCategory,
  StoreSettings,
} from '../../shared/types.ts';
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

export function resolveAssetImage(url: string | undefined, category?: string): string {
  if (url && ASSET_MAP[url]) return ASSET_MAP[url];
  if (url && (/^https?:\/\//i.test(url) || url.startsWith('/api/media/') || url.startsWith('idb:') || url.startsWith('blob:') || url.startsWith('data:image/'))) {
    return url;
  }
  if (category && Object.prototype.hasOwnProperty.call(CATEGORY_IMAGES, category)) {
    return CATEGORY_IMAGES[category as ProductCategory];
  }
  return heroVelvetImg;
}

export const CATEGORY_ORDER: Array<'all' | ProductCategory> = [
  'all',
  'condoms',
  'lubricants',
  'sensual',
  'couples',
  'care',
];

export const DEFAULT_CATEGORY_LABELS: CategoryLabelMap = {
  all: 'সব পণ্য',
  condoms: 'কন্ডোম',
  lubricants: 'লুব্রিকেন্ট',
  sensual: 'সেনসুয়াল ওয়েল',
  couples: 'কাপলস কিট',
  care: 'পার্সোনাল কেয়ার',
};

export const DEFAULT_PAYMENT_METHODS: EditablePaymentMethod[] = [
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

export const DEFAULT_STORE_BIO =
  'আপনার ব্যক্তিগত সুরক্ষা, সম্মান ও স্বাচ্ছন্দ্য নিশ্চিত করাই আমাদের একমাত্র অঙ্গীকার।';

export function normalizeStoreSettings(input?: Partial<StoreSettings> | null): Required<StoreSettings> {
  const labels: CategoryLabelMap = {
    all: input?.categoryLabels?.all?.trim() || DEFAULT_CATEGORY_LABELS.all,
    condoms: input?.categoryLabels?.condoms?.trim() || DEFAULT_CATEGORY_LABELS.condoms,
    lubricants: input?.categoryLabels?.lubricants?.trim() || DEFAULT_CATEGORY_LABELS.lubricants,
    sensual: input?.categoryLabels?.sensual?.trim() || DEFAULT_CATEGORY_LABELS.sensual,
    couples: input?.categoryLabels?.couples?.trim() || DEFAULT_CATEGORY_LABELS.couples,
    care: input?.categoryLabels?.care?.trim() || DEFAULT_CATEGORY_LABELS.care,
  };

  const incomingPayments = Array.isArray(input?.paymentMethods) ? input!.paymentMethods : [];
  const paymentMethods: EditablePaymentMethod[] = DEFAULT_PAYMENT_METHODS.map((def) => {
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
  });

  const dhakaFee =
    typeof input?.deliveryFees?.dhaka === 'number' && Number.isFinite(input.deliveryFees.dhaka)
      ? Math.max(0, Math.round(input.deliveryFees.dhaka))
      : 60;
  const outsideFee =
    typeof input?.deliveryFees?.outside_dhaka === 'number' &&
    Number.isFinite(input.deliveryFees.outside_dhaka)
      ? Math.max(0, Math.round(input.deliveryFees.outside_dhaka))
      : 120;
  const freeThreshold =
    typeof input?.freeDeliveryThreshold === 'number' &&
    Number.isFinite(input.freeDeliveryThreshold)
      ? Math.max(0, Math.round(input.freeDeliveryThreshold))
      : 2500;

  return {
    heroTitle: input?.heroTitle?.trim() || 'ঘনিষ্ঠ মুহূর্তের জন্য আভিজাত্য ও পূর্ণ গোপনীয়তা',
    heroSubtitle:
      input?.heroSubtitle?.trim() ||
      'প্রিমিয়াম কন্ডোম, লুব্রিকেন্ট ও সেনসুয়াল কালেকশন। যেকোনো পণ্যে ট্যাপ করলেই সরাসরি অর্ডার করতে পারবেন।',
    heroCta: input?.heroCta?.trim() || 'কালেকশন দেখুন',
    categoryLabels: labels,
    paymentMethods,
    deliveryFees: { dhaka: dhakaFee, outside_dhaka: outsideFee },
    freeDeliveryThreshold: freeThreshold,
    storeBio: typeof input?.storeBio === 'string' ? input.storeBio.trim() : DEFAULT_STORE_BIO,
  };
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
      return { label: 'পেন্ডিং', tone: 'text-[#F3C88B]' };
    case 'confirmed':
      return { label: 'কনফার্মড', tone: 'text-[#8FD4B6]' };
    case 'discreetly_shipped':
      return { label: 'গোপনীয় ডেলিভারিতে রয়েছে', tone: 'text-[#A7D5C4]' };
    case 'delivered':
      return { label: 'ডেলিভারি সম্পন্ন', tone: 'text-[#8FD4B6]' };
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
