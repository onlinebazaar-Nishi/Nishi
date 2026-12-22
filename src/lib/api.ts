import type {
  AdminStatus,
  AppConfig,
  CustomerProfile,
  DeliveryZone,
  Order,
  OrderStatus,
  PaymentMethod,
  Product,
  StoreSettings,
} from '../../shared/types.ts';
import { FALLBACK_CATALOG } from './catalogFallback.ts';
import { normalizeStoreSettings, resolveAssetImage } from './format.ts';
import { MAX_MEDIA_SIZE_BYTES, saveLocalMedia } from './mediaStore.ts';

// Session tokens are held strictly in JS memory (never localStorage/sessionStorage)
let sessionToken: string | null = null;
let adminToken: string | null = null;
let staticModeDetected = false;

const STATIC_ORDERS_KEY = 'nishi_static_orders_v1';
const STATIC_SETTINGS_KEY = 'nishi_static_settings_v1';
const STATIC_PRODUCTS_KEY = 'nishi_static_products_v1';

const DEFAULT_PUBLIC_SETTINGS: StoreSettings = normalizeStoreSettings(null);

function readStaticProducts(): Product[] {
  try {
    const raw = window.localStorage.getItem(STATIC_PRODUCTS_KEY);
    if (!raw) return FALLBACK_CATALOG;
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) && parsed.length > 0 ? (parsed as Product[]) : FALLBACK_CATALOG;
  } catch {
    return FALLBACK_CATALOG;
  }
}

function writeStaticProducts(products: Product[]): void {
  try {
    window.localStorage.setItem(STATIC_PRODUCTS_KEY, JSON.stringify(products));
  } catch {
    // Ignore storage errors
  }
}

function readStaticSettings(): StoreSettings {
  try {
    const raw = window.localStorage.getItem(STATIC_SETTINGS_KEY);
    if (!raw) return DEFAULT_PUBLIC_SETTINGS;
    return normalizeStoreSettings(JSON.parse(raw) as Partial<StoreSettings>);
  } catch {
    return DEFAULT_PUBLIC_SETTINGS;
  }
}

function writeStaticSettings(settings: StoreSettings): void {
  try {
    window.localStorage.setItem(STATIC_SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage errors
  }
}

const DEFAULT_PUBLIC_CONFIG: AppConfig = {
  smtpConfigured: false,
  merchantNumbers: { bkash: '', nagad: '', rocket: '' },
  freeDeliveryThreshold: 2500,
  deliveryFees: { dhaka: 60, outside_dhaka: 120 },
};

function readStaticOrders(): Order[] {
  try {
    const raw = window.localStorage.getItem(STATIC_ORDERS_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(parsed) ? (parsed as Order[]) : [];
  } catch {
    return [];
  }
}

function writeStaticOrders(orders: Order[]): void {
  try {
    window.localStorage.setItem(STATIC_ORDERS_KEY, JSON.stringify(orders));
  } catch {
    // Ignore storage errors
  }
}

function makeStaticRefCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 6; i++) {
    suffix += chars[Math.floor(Math.random() * chars.length)];
  }
  return `NSH-${suffix}`;
}

export function isStaticHostMode(): boolean {
  return staticModeDetected;
}

export function setAuthToken(token: string | null): void {
  sessionToken = token;
}

export function getAuthToken(): string | null {
  return sessionToken;
}

export function setAdminToken(token: string | null): void {
  adminToken = token;
}

async function apiFetch<T>(url: string, options: RequestInit = {}, useAdminToken = false): Promise<T> {
  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  const activeToken = useAdminToken ? adminToken : sessionToken;
  if (activeToken) {
    headers.set('Authorization', `Bearer ${activeToken}`);
  }

  let res: Response;
  try {
    res = await fetch(url, { ...options, headers });
  } catch {
    staticModeDetected = true;
    const error = new Error('সার্ভারে সংযোগ পাওয়া যায়নি।') as Error & {
      code?: string;
      status?: number;
    };
    error.code = 'STATIC_HOST';
    error.status = 0;
    throw error;
  }

  const contentType = res.headers.get('content-type') || '';
  if (res.status === 404 && !contentType.includes('application/json')) {
    staticModeDetected = true;
    const error = new Error('স্ট্যাটিক হোস্টিং মোড সক্রিয়।') as Error & {
      code?: string;
      status?: number;
    };
    error.code = 'STATIC_HOST';
    error.status = 404;
    throw error;
  }

  let payload: unknown = null;
  try {
    payload = await res.json();
  } catch {
    payload = null;
  }

  if (!res.ok) {
    const errObj = payload as { error?: string; code?: string } | null;
    const error = new Error(errObj?.error || 'সার্ভারে সাময়িক সমস্যা হয়েছে।') as Error & {
      code?: string;
      status?: number;
    };
    error.code = errObj?.code;
    error.status = res.status;
    throw error;
  }

  if (payload === null && !contentType.includes('application/json')) {
    staticModeDetected = true;
    const error = new Error('স্ট্যাটিক হোস্টিং মোড সক্রিয়।') as Error & {
      code?: string;
      status?: number;
    };
    error.code = 'STATIC_HOST';
    error.status = res.status;
    throw error;
  }

  return payload as T;
}

export async function fetchAppConfig(): Promise<AppConfig> {
  try {
    return await apiFetch<AppConfig>('/api/config');
  } catch (err) {
    if ((err as { code?: string }).code === 'STATIC_HOST') {
      return DEFAULT_PUBLIC_CONFIG;
    }
    throw err;
  }
}

export async function fetchStoreSettings(): Promise<StoreSettings> {
  try {
    const data = await apiFetch<{ settings: StoreSettings }>('/api/settings');
    return normalizeStoreSettings(data.settings);
  } catch (err) {
    if ((err as { code?: string }).code === 'STATIC_HOST') {
      return readStaticSettings();
    }
    throw err;
  }
}

export async function fetchProducts(): Promise<Product[]> {
  try {
    const data = await apiFetch<{ products: Product[] }>('/api/products');
    return data.products.map((p) => ({ ...p, image: resolveAssetImage(p.image, p.category) }));
  } catch (err) {
    if ((err as { code?: string }).code === 'STATIC_HOST') {
      return readStaticProducts().map((p) => ({
        ...p,
        image: resolveAssetImage(p.image, p.category),
      }));
    }
    throw err;
  }
}

export async function requestGmailOtp(params: {
  email: string;
  dob: string;
  ageConfirmed: boolean;
}): Promise<{
  sent: boolean;
  maskedEmail: string;
  expiresInSeconds: number;
  cooldownSeconds: number;
}> {
  return apiFetch('/api/auth/request-otp', {
    method: 'POST',
    body: JSON.stringify(params),
  });
}

export async function verifyGmailOtp(params: {
  email: string;
  otp: string;
}): Promise<{ token: string; user: CustomerProfile }> {
  const result = await apiFetch<{ token: string; user: CustomerProfile }>('/api/auth/verify-otp', {
    method: 'POST',
    body: JSON.stringify(params),
  });
  setAuthToken(result.token);
  return result;
}

export async function loginWithGoogleIdToken(
  idToken: string
): Promise<{ token: string; user: CustomerProfile }> {
  const result = await apiFetch<{ token: string; user: CustomerProfile }>('/api/auth/google', {
    method: 'POST',
    body: JSON.stringify({ idToken }),
  });
  setAuthToken(result.token);
  return result;
}

export async function fetchMe(): Promise<CustomerProfile> {
  const data = await apiFetch<{ user: CustomerProfile }>('/api/auth/me');
  return data.user;
}

export async function updateProfile(params: {
  displayAlias?: string;
  defaultHideNameOnPayment?: boolean;
}): Promise<CustomerProfile> {
  const data = await apiFetch<{ user: CustomerProfile }>('/api/auth/profile', {
    method: 'PATCH',
    body: JSON.stringify(params),
  });
  return data.user;
}

export async function logoutAccount(): Promise<void> {
  try {
    if (!staticModeDetected) {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    }
  } finally {
    setAuthToken(null);
  }
}

export async function fetchOrders(): Promise<Order[]> {
  try {
    const data = await apiFetch<{ orders: Order[] }>('/api/orders');
    return data.orders;
  } catch (err) {
    if ((err as { code?: string }).code === 'STATIC_HOST') {
      return readStaticOrders();
    }
    throw err;
  }
}

export interface CreateOrderInput {
  items: Array<{ productId: string; variantId: string; quantity: number }>;
  deliveryZone: DeliveryZone;
  recipientName: string;
  recipientNameHidden: boolean;
  phone: string;
  address: string;
  deliveryCodeWord: string;
  courierNote: string;
  paymentMethod: PaymentMethod;
  hideNameOnPayment: boolean;
  paymentSenderNumber: string;
  paymentTrxId: string;
}

export async function createOrder(input: CreateOrderInput): Promise<Order> {
  try {
    const data = await apiFetch<{ order: Order }>('/api/orders', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    return data.order;
  } catch (err) {
    if ((err as { code?: string }).code === 'STATIC_HOST') {
      const items = input.items
        .map((line) => {
          const product = FALLBACK_CATALOG.find((p) => p.id === line.productId);
          if (!product) return null;
          const variant = product.variants.find((v) => v.id === line.variantId) || product.variants[0];
          const unitPrice = variant.price;
          return {
            productId: product.id,
            variantId: variant.id,
            title: product.title,
            variantLabel: variant.label,
            quantity: line.quantity,
            unitPrice,
            lineTotal: unitPrice * line.quantity,
          };
        })
        .filter((x): x is NonNullable<typeof x> => Boolean(x));

      const subtotal = items.reduce((s, i) => s + i.lineTotal, 0);
      const deliveryFee =
        subtotal >= DEFAULT_PUBLIC_CONFIG.freeDeliveryThreshold
          ? 0
          : DEFAULT_PUBLIC_CONFIG.deliveryFees[input.deliveryZone];
      const ref = makeStaticRefCode();
      const order: Order = {
        id: `ord-${Date.now()}`,
        referenceCode: ref,
        ownerEmail: 'local-preview',
        items,
        subtotal,
        deliveryFee,
        total: subtotal + deliveryFee,
        deliveryZone: input.deliveryZone,
        recipientDisplay: input.recipientNameHidden ? input.deliveryCodeWord : input.recipientName,
        recipientNameHidden: input.recipientNameHidden,
        phone: input.phone,
        address: input.address,
        deliveryCodeWord: input.deliveryCodeWord,
        courierNote: input.courierNote,
        plainPackagingLabel: 'ব্যক্তিগত পার্সেল (কোনো ব্র্যান্ড নাম নেই)',
        paymentMethod: input.paymentMethod,
        hideNameOnPayment: input.hideNameOnPayment,
        paymentBillingAlias: input.hideNameOnPayment ? `REF-${ref}` : input.recipientName,
        paymentSenderNumber: input.paymentSenderNumber,
        paymentTrxId: input.paymentTrxId,
        status: 'pending_verification',
        createdAt: new Date().toISOString(),
      };
      writeStaticOrders([order, ...readStaticOrders()]);
      return order;
    }
    throw err;
  }
}

export async function cancelOrder(orderId: string): Promise<Order> {
  try {
    const data = await apiFetch<{ order: Order }>(`/api/orders/${encodeURIComponent(orderId)}/cancel`, {
      method: 'POST',
    });
    return data.order;
  } catch (err) {
    if ((err as { code?: string }).code === 'STATIC_HOST') {
      const orders = readStaticOrders();
      const target = orders.find((o) => o.id === orderId);
      if (!target) throw new Error('অর্ডারটি পাওয়া যায়নি।');
      target.status = 'cancelled';
      writeStaticOrders(orders);
      return target;
    }
    throw err;
  }
}

// Admin API (strictly uses in-memory admin Bearer token)
export async function fetchAdminStatus(): Promise<AdminStatus> {
  return apiFetch<AdminStatus>('/api/admin/status', {}, true);
}

export async function setupAdminPasscode(passcode: string): Promise<{ token: string }> {
  const res = await apiFetch<{ token: string }>('/api/admin/setup', {
    method: 'POST',
    body: JSON.stringify({ passcode }),
  });
  setAdminToken(res.token);
  return res;
}

export async function loginAdminPasscode(passcode: string): Promise<{ token: string }> {
  const res = await apiFetch<{ token: string }>('/api/admin/login', {
    method: 'POST',
    body: JSON.stringify({ passcode }),
  });
  setAdminToken(res.token);
  return res;
}

export async function logoutAdmin(): Promise<void> {
  try {
    await apiFetch('/api/admin/logout', { method: 'POST' }, true);
  } finally {
    setAdminToken(null);
  }
}

export async function fetchAdminOrders(): Promise<Order[]> {
  try {
    const data = await apiFetch<{ orders: Order[] }>('/api/admin/orders', {}, true);
    return data.orders;
  } catch (err) {
    if ((err as { code?: string }).code === 'STATIC_HOST') {
      return readStaticOrders();
    }
    throw err;
  }
}

export async function updateAdminOrderStatus(
  orderId: string,
  status: OrderStatus
): Promise<Order> {
  try {
    const data = await apiFetch<{ order: Order }>(
      `/api/admin/orders/${encodeURIComponent(orderId)}/status`,
      {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      },
      true
    );
    return data.order;
  } catch (err) {
    if ((err as { code?: string }).code === 'STATIC_HOST') {
      const orders = readStaticOrders();
      const target = orders.find((o) => o.id === orderId);
      if (!target) throw new Error('অর্ডারটি পাওয়া যায়নি।');
      target.status = status;
      writeStaticOrders(orders);
      return target;
    }
    throw err;
  }
}

export async function deleteAdminOrder(orderId: string): Promise<void> {
  try {
    await apiFetch(
      `/api/admin/orders/${encodeURIComponent(orderId)}`,
      { method: 'DELETE' },
      true
    );
  } catch (err) {
    if ((err as { code?: string }).code === 'STATIC_HOST') {
      const orders = readStaticOrders();
      const next = orders.filter((o) => o.id !== orderId);
      if (next.length === orders.length) throw new Error('অর্ডারটি পাওয়া যায়নি।');
      writeStaticOrders(next);
      return;
    }
    throw err;
  }
}

export async function updateAdminSettings(settings: StoreSettings): Promise<StoreSettings> {
  try {
    const data = await apiFetch<{ settings: StoreSettings }>(
      '/api/admin/settings',
      {
        method: 'PATCH',
        body: JSON.stringify(settings),
      },
      true
    );
    return normalizeStoreSettings(data.settings);
  } catch (err) {
    if ((err as { code?: string }).code === 'STATIC_HOST') {
      const normalized = normalizeStoreSettings(settings);
      writeStaticSettings(normalized);
      return normalized;
    }
    throw err;
  }
}

export interface AdminProductInput {
  title: string;
  subtitle: string;
  category: string;
  categoryLabel?: string;
  description: string;
  price: number;
  inStock: boolean;
  badge?: string;
  image?: string;
  video?: string;
}

export async function uploadAdminMedia(
  file: File,
  onProgress?: (percent: number) => void
): Promise<{ url: string; mediaType: 'image' | 'video' }> {
  if (file.size > MAX_MEDIA_SIZE_BYTES) {
    throw new Error('ফাইলের সাইজ সর্বোচ্চ ১০০ MB হতে পারবে।');
  }
  const mediaType: 'image' | 'video' = file.type.startsWith('video/') ? 'video' : 'image';
  const contentType = file.type || (mediaType === 'video' ? 'video/mp4' : 'image/jpeg');

  if (staticModeDetected) {
    onProgress?.(40);
    const localUrl = await saveLocalMedia(file);
    onProgress?.(100);
    return { url: localUrl, mediaType };
  }

  return new Promise<{ url: string; mediaType: 'image' | 'video' }>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/admin/upload', true);
    xhr.setRequestHeader('Content-Type', contentType);
    if (adminToken) {
      xhr.setRequestHeader('Authorization', `Bearer ${adminToken}`);
    }

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress) {
        onProgress(Math.min(99, Math.round((event.loaded / event.total) * 100)));
      }
    };

    xhr.onload = async () => {
      const respType = xhr.getResponseHeader('content-type') || '';
      if (xhr.status === 404 && !respType.includes('application/json')) {
        staticModeDetected = true;
        try {
          const localUrl = await saveLocalMedia(file);
          onProgress?.(100);
          resolve({ url: localUrl, mediaType });
        } catch (err) {
          reject(err);
        }
        return;
      }

      let body: { url?: string; mediaType?: 'image' | 'video'; error?: string } = {};
      try {
        body = JSON.parse(xhr.responseText || '{}');
      } catch {
        body = {};
      }

      if (xhr.status >= 200 && xhr.status < 300 && body.url) {
        onProgress?.(100);
        resolve({ url: body.url, mediaType: body.mediaType || mediaType });
      } else {
        reject(new Error(body.error || 'ফাইল আপলোডে সমস্যা হয়েছে।'));
      }
    };

    xhr.onerror = async () => {
      staticModeDetected = true;
      try {
        const localUrl = await saveLocalMedia(file);
        onProgress?.(100);
        resolve({ url: localUrl, mediaType });
      } catch (err) {
        reject(err);
      }
    };

    xhr.send(file);
  });
}

export async function createAdminProduct(input: AdminProductInput): Promise<Product> {
  try {
    const data = await apiFetch<{ product: Product }>(
      '/api/admin/products',
      {
        method: 'POST',
        body: JSON.stringify(input),
      },
      true
    );
    return data.product;
  } catch (err) {
    if ((err as { code?: string }).code === 'STATIC_HOST') {
      const catText = (input.categoryLabel || input.category || 'অন্যান্য').trim();
      const created: Product = {
        id: `prod-${Date.now()}`,
        slug: `item-${Date.now()}`,
        title: input.title.trim(),
        subtitle: input.subtitle.trim() || catText,
        category: input.category.trim() || catText,
        categoryLabel: catText,
        description: input.description.trim() || input.subtitle.trim() || input.title.trim(),
        highlights: ['১০০% আনব্র্যান্ডেড গোপনীয় ডেলিভারি', 'গুণগত মান যাচাইকৃত'],
        safetyNote: 'ঠান্ডা ও শুষ্ক স্থানে সংরক্ষণ করুন।',
        image: resolveAssetImage(input.image, input.category),
        video: input.video || undefined,
        badge: input.badge?.trim() || undefined,
        inStock: input.inStock !== false,
        defaultPrice: Math.round(input.price),
        materialNote: catText,
        variants: [{ id: 'v-default', label: 'স্ট্যান্ডার্ড প্যাক', price: Math.round(input.price) }],
      };
      writeStaticProducts([created, ...readStaticProducts()]);
      return created;
    }
    throw err;
  }
}

export async function updateAdminProduct(
  productId: string,
  input: Partial<AdminProductInput>
): Promise<Product> {
  try {
    const data = await apiFetch<{ product: Product }>(
      `/api/admin/products/${encodeURIComponent(productId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(input),
      },
      true
    );
    return data.product;
  } catch (err) {
    if ((err as { code?: string }).code === 'STATIC_HOST') {
      const list = readStaticProducts();
      const idx = list.findIndex((p) => p.id === productId);
      if (idx === -1) throw new Error('পণ্যটি পাওয়া যায়নি।');
      const current = list[idx];
      const catText = (input.categoryLabel || input.category || current.categoryLabel).trim();
      const nextPrice =
        typeof input.price === 'number' && Number.isFinite(input.price)
          ? Math.round(input.price)
          : current.defaultPrice;
      const updated: Product = {
        ...current,
        title: input.title?.trim() || current.title,
        subtitle: input.subtitle !== undefined ? input.subtitle.trim() : current.subtitle,
        description: input.description !== undefined ? input.description.trim() : current.description,
        category: input.category !== undefined ? input.category.trim() : current.category,
        categoryLabel: catText,
        materialNote: catText,
        image: input.image ? resolveAssetImage(input.image, input.category) : current.image,
        video: input.video === '' ? undefined : input.video ?? current.video,
        badge: input.badge !== undefined ? input.badge.trim() || undefined : current.badge,
        inStock: input.inStock !== undefined ? input.inStock : current.inStock,
        defaultPrice: nextPrice,
        variants:
          current.variants.length > 0
            ? [{ ...current.variants[0], price: nextPrice }, ...current.variants.slice(1)]
            : [{ id: 'v-default', label: 'স্ট্যান্ডার্ড প্যাক', price: nextPrice }],
      };
      list[idx] = updated;
      writeStaticProducts(list);
      return updated;
    }
    throw err;
  }
}

export async function deleteAdminProduct(productId: string): Promise<void> {
  try {
    await apiFetch(
      `/api/admin/products/${encodeURIComponent(productId)}`,
      { method: 'DELETE' },
      true
    );
  } catch (err) {
    if ((err as { code?: string }).code === 'STATIC_HOST') {
      writeStaticProducts(readStaticProducts().filter((p) => p.id !== productId));
      return;
    }
    throw err;
  }
}
