export type ProductCategory =
  | 'condoms'
  | 'lubricants'
  | 'sensual'
  | 'couples'
  | 'care';

export interface ProductVariant {
  id: string;
  label: string;
  price: number;
}

export interface Product {
  id: string;
  slug: string;
  title: string;
  subtitle: string;
  category: ProductCategory | (string & {});
  categoryLabel: string;
  description: string;
  highlights: string[];
  safetyNote: string;
  image: string;
  video?: string;
  badge?: string;
  inStock: boolean;
  variants: ProductVariant[];
  defaultPrice: number;
  materialNote: string;
}

export type PaymentMethod = 'bkash' | 'nagad' | 'rocket';

export type DeliveryZone = 'dhaka' | 'outside_dhaka';

export type OrderStatus = 'pending_verification' | 'confirmed' | 'discreetly_shipped' | 'delivered' | 'cancelled';

export interface OrderItem {
  productId: string;
  variantId: string;
  title: string;
  variantLabel: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
}

export interface Order {
  id: string;
  referenceCode: string;
  ownerEmail: string;
  items: OrderItem[];
  subtotal: number;
  deliveryFee: number;
  total: number;
  deliveryZone: DeliveryZone;
  recipientDisplay: string;
  recipientNameHidden: boolean;
  phone: string;
  address: string;
  deliveryCodeWord: string;
  courierNote: string;
  plainPackagingLabel: string;
  paymentMethod: PaymentMethod;
  hideNameOnPayment: boolean;
  paymentBillingAlias: string;
  paymentSenderNumber: string;
  paymentTrxId: string;
  status: OrderStatus;
  createdAt: string;
}

export interface CustomerProfile {
  email: string;
  maskedEmail: string;
  displayAlias: string;
  photoURL?: string;
  authProvider?: 'google' | 'otp';
  ageVerified: boolean;
  dobVerifiedAt: string;
  defaultHideNameOnPayment: boolean;
}

export interface AppConfig {
  smtpConfigured: boolean;
  merchantNumbers: {
    bkash: string;
    nagad: string;
    rocket: string;
  };
  freeDeliveryThreshold: number;
  deliveryFees: {
    dhaka: number;
    outside_dhaka: number;
  };
}

export interface EditablePaymentMethod {
  id: PaymentMethod;
  label: string;
  english: string;
  number: string;
  instruction: string;
  enabled: boolean;
}

export type CategoryLabelMap = Record<'all' | ProductCategory, string>;

export interface StoreSettings {
  heroTitle: string;
  heroSubtitle: string;
  heroCta: string;
  categoryLabels?: CategoryLabelMap;
  paymentMethods?: EditablePaymentMethod[];
  deliveryFees?: {
    dhaka: number;
    outside_dhaka: number;
  };
  freeDeliveryThreshold?: number;
  storeBio?: string;
}

export interface AdminStatus {
  envConfigured: boolean;
  claimed: boolean;
  authenticated: boolean;
}
