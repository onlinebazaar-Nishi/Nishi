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
import { auth } from './firebase.ts';
import {
  createOrderInCloud,
  deleteOrderFromCloud,
  deleteProductFromCloud,
  fetchAllOrdersFromCloud,
  fetchMyOrdersFromCloud,
  hasCloudAdminPasscode,
  isCurrentUserStoreOwner,
  readCachedProducts,
  readCachedSettings,
  saveProductToCloud,
  saveSettingsToCloud,
  setCloudAdminPasscode,
  updateOrderStatusInCloud,
  verifyCloudAdminPasscode,
  writeCachedProducts,
  writeCachedSettings,
} from './firestoreStore.ts';
import { normalizeStoreSettings, resolveAssetImage } from './format.ts';
import {
  compressImageToDataUrl,
  MAX_MEDIA_SIZE_BYTES,
  saveLocalMedia,
} from './mediaStore.ts';

// Session tokens are held strictly in JS memory (never localStorage/sessionStorage)
let sessionToken: string | null = null;
let adminToken: string | null = null;
let staticModeDetected =
  typeof window !== 'undefined' &&
  /(?:^|\.)github\.io$/i.test(window.location.hostname);
let staticAdminAuthed = false;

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

function makeStaticHostError(status = 0): Error & { code?: string; status?: number } {
  const error = new Error('স্ট্যাটিক হোস্টিং মোড সক্রিয়।') as Error & {
    code?: string;
    status?: number;
  };
  error.code = 'STATIC_HOST';
  error.status = status;
  return error;
}

async function apiFetch<T>(url: string, options: RequestInit = {}, useAdminToken = false): Promise<T> {
  if (staticModeDetected) {
    throw makeStaticHostError(0);
  }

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
    throw makeStaticHostError(0);
  }

  const contentType = res.headers.get('content-type') || '';
  if (
    !contentType.includes('application/json') &&
    (res.status === 404 || res.status === 405 || res.status === 501)
  ) {
    staticModeDetected = true;
    throw makeStaticHostError(res.status);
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
    const normalized = normalizeStoreSettings(data.settings);
    writeCachedSettings(normalized);
    return normalized;
  } catch (err) {
    if ((err as { code?: string }).code === 'STATIC_HOST') {
      return readCachedSettings() || readStaticSettings();
    }
    throw err;
  }
}

export async function fetchProducts(): Promise<Product[]> {
  try {
    const data = await apiFetch<{ products: Product[] }>('/api/products');
    const resolved = data.products.map((p) => ({
      ...p,
      image: resolveAssetImage(p.image, p.category),
    }));
    writeCachedProducts(resolved);
    return resolved;
  } catch (err) {
    if ((err as { code?: string }).code === 'STATIC_HOST') {
      return (readCachedProducts() || readStaticProducts()).map((p) => ({
        ...p,
        image: resolveAssetImage(p.image, p.category),
      }));
    }
    throw err;
  }
}

export async function requestGmailOtp(params: {
  email: string;
  password?: string;
  dob?: string;
  ageConfirmed?: boolean;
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

export async function loginWithGmailPassword(params: {
  email: string;
  password: string;
}): Promise<{ token: string; user: CustomerProfile }> {
  const result = await apiFetch<{ token: string; user: CustomerProfile }>(
    '/api/auth/login-password',
    {
      method: 'POST',
      body: JSON.stringify(params),
    }
  );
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
      try {
        const cloud = await fetchMyOrdersFromCloud();
        if (cloud.length > 0) return cloud;
      } catch {
        // Fallback to local orders below
      }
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
    if (auth.currentUser?.uid) {
      void createOrderInCloud(data.order).catch(() => {});
    }
    return data.order;
  } catch (err) {
    if ((err as { code?: string }).code === 'STATIC_HOST') {
      const catalog = readCachedProducts() || readStaticProducts();
      const items = input.items
        .map((line) => {
          const product =
            catalog.find((p) => p.id === line.productId) ||
            FALLBACK_CATALOG.find((p) => p.id === line.productId);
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

      const settings = readCachedSettings() || readStaticSettings();
      const subtotal = items.reduce((s, i) => s + i.lineTotal, 0);
      const deliveryFee =
        subtotal >= (settings.freeDeliveryThreshold ?? DEFAULT_PUBLIC_CONFIG.freeDeliveryThreshold)
          ? 0
          : (settings.deliveryFees?.[input.deliveryZone] ??
            DEFAULT_PUBLIC_CONFIG.deliveryFees[input.deliveryZone]);
      const ref = makeStaticRefCode();
      const order: Order = {
        id: `ord-${Date.now()}`,
        referenceCode: ref,
        ownerEmail: auth.currentUser?.email || 'customer',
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
      const nextStatic = [order, ...readStaticOrders()];
      writeStaticOrders(nextStatic);
      if (auth.currentUser?.uid) {
        await createOrderInCloud(order).catch(() => {});
      }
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

// Admin API (uses server Bearer token on Express; verified store-owner Google Auth + Firestore salted hash on static hosting)
export async function fetchAdminStatus(): Promise<AdminStatus> {
  try {
    return await apiFetch<AdminStatus>('/api/admin/status', {}, true);
  } catch (err) {
    if ((err as { code?: string }).code === 'STATIC_HOST') {
      if (!isCurrentUserStoreOwner()) {
        return { envConfigured: false, claimed: true, authenticated: false };
      }
      const claimed = await hasCloudAdminPasscode();
      return {
        envConfigured: false,
        claimed,
        authenticated: staticAdminAuthed,
      };
    }
    throw err;
  }
}

export async function setupAdminPasscode(passcode: string): Promise<{ token: string }> {
  try {
    const res = await apiFetch<{ token: string }>('/api/admin/setup', {
      method: 'POST',
      body: JSON.stringify({ passcode }),
    });
    setAdminToken(res.token);
    if (isCurrentUserStoreOwner()) {
      void setCloudAdminPasscode(passcode).catch(() => {});
    }
    return res;
  } catch (err) {
    if ((err as { code?: string }).code === 'STATIC_HOST') {
      if (!isCurrentUserStoreOwner()) {
        throw new Error('প্রথমে আপনার স্টোর ওনার জিমেইল অ্যাকাউন্ট দিয়ে লগইন করুন।');
      }
      await setCloudAdminPasscode(passcode);
      staticAdminAuthed = true;
      return { token: 'cloud-owner-session' };
    }
    throw err;
  }
}

export async function loginAdminPasscode(passcode: string): Promise<{ token: string }> {
  try {
    const res = await apiFetch<{ token: string }>('/api/admin/login', {
      method: 'POST',
      body: JSON.stringify({ passcode }),
    });
    setAdminToken(res.token);
    if (isCurrentUserStoreOwner()) {
      void setCloudAdminPasscode(passcode).catch(() => {});
    }
    return res;
  } catch (err) {
    if ((err as { code?: string }).code === 'STATIC_HOST') {
      if (!isCurrentUserStoreOwner()) {
        throw new Error('প্রথমে আপনার স্টোর ওনার জিমেইল অ্যাকাউন্ট দিয়ে লগইন করুন।');
      }
      const ok = await verifyCloudAdminPasscode(passcode);
      if (!ok) {
        throw new Error('ভুল অ্যাডমিন পাসওয়ার্ড।');
      }
      staticAdminAuthed = true;
      return { token: 'cloud-owner-session' };
    }
    throw err;
  }
}

export async function changeAdminPassword(
  currentPassword: string,
  newPassword: string
): Promise<void> {
  const cleanNew = newPassword.trim();
  if (cleanNew.length < 6 || cleanNew.length > 64) {
    throw new Error('নতুন পাসওয়ার্ড অন্তত ৬ অক্ষরের হতে হবে।');
  }
  try {
    const res = await apiFetch<{ ok: boolean; token: string }>(
      '/api/admin/change-password',
      {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword: cleanNew }),
      },
      true
    );
    if (res.token) setAdminToken(res.token);
    if (isCurrentUserStoreOwner()) {
      await setCloudAdminPasscode(cleanNew);
    }
  } catch (err) {
    if ((err as { code?: string }).code === 'STATIC_HOST') {
      if (!isCurrentUserStoreOwner()) {
        throw new Error('পাসওয়ার্ড পরিবর্তন করতে স্টোর ওনার জিমেইল দিয়ে লগইন করুন।');
      }
      const hasExisting = await hasCloudAdminPasscode();
      if (hasExisting) {
        const ok = await verifyCloudAdminPasscode(currentPassword);
        if (!ok) throw new Error('বর্তমান পাসওয়ার্ডটি সঠিক নয়।');
      }
      await setCloudAdminPasscode(cleanNew);
      return;
    }
    throw err;
  }
}

export async function logoutAdmin(): Promise<void> {
  staticAdminAuthed = false;
  try {
    if (!staticModeDetected) {
      await apiFetch('/api/admin/logout', { method: 'POST' }, true);
    }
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
      const localOrders = readStaticOrders();
      try {
        const cloud = await fetchAllOrdersFromCloud();
        const byId = new Map<string, Order>();
        for (const order of localOrders) byId.set(order.id, order);
        for (const order of cloud) byId.set(order.id, order);
        return Array.from(byId.values()).sort(
          (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        );
      } catch {
        return localOrders;
      }
    }
    throw err;
  }
}

export async function updateAdminOrderStatus(
  orderId: string,
  status: OrderStatus,
  currentOrder?: Order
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
    if (isCurrentUserStoreOwner()) {
      void updateOrderStatusInCloud(orderId, status).catch(() => {});
    }
    return data.order;
  } catch (err) {
    if ((err as { code?: string }).code === 'STATIC_HOST') {
      if (isCurrentUserStoreOwner()) {
        await updateOrderStatusInCloud(orderId, status);
      }
      const orders = readStaticOrders();
      const target = orders.find((o) => o.id === orderId);
      if (target) {
        target.status = status;
        writeStaticOrders(orders);
        return { ...target };
      }
      if (currentOrder) {
        return { ...currentOrder, status };
      }
      throw new Error('অর্ডারটি খুঁজে পাওয়া যায়নি।');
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
    if (isCurrentUserStoreOwner()) {
      void deleteOrderFromCloud(orderId).catch(() => {});
    }
  } catch (err) {
    if ((err as { code?: string }).code === 'STATIC_HOST') {
      if (isCurrentUserStoreOwner()) {
        await deleteOrderFromCloud(orderId).catch(() => {});
      }
      const orders = readStaticOrders();
      writeStaticOrders(orders.filter((o) => o.id !== orderId));
      return;
    }
    throw err;
  }
}

export async function updateAdminSettings(settings: StoreSettings): Promise<StoreSettings> {
  const normalized = normalizeStoreSettings(settings);
  writeCachedSettings(normalized);
  writeStaticSettings(normalized);
  try {
    const data = await apiFetch<{ settings: StoreSettings }>(
      '/api/admin/settings',
      {
        method: 'PATCH',
        body: JSON.stringify(normalized),
      },
      true
    );
    const saved = normalizeStoreSettings(data.settings);
    if (isCurrentUserStoreOwner()) {
      void saveSettingsToCloud(saved).catch(() => {});
    }
    return saved;
  } catch (err) {
    if ((err as { code?: string }).code === 'STATIC_HOST') {
      if (isCurrentUserStoreOwner()) {
        return saveSettingsToCloud(normalized);
      }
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

  // Always compress images into compact data URLs so they sync instantaneously across ALL phones via Firestore
  if (mediaType === 'image') {
    onProgress?.(35);
    const dataUrl = await compressImageToDataUrl(file);
    onProgress?.(100);
    return { url: dataUrl, mediaType: 'image' };
  }

  const contentType = file.type || 'video/mp4';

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
      if (
        !respType.includes('application/json') &&
        (xhr.status === 404 || xhr.status === 405 || xhr.status === 501)
      ) {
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
    const created = data.product;
    // If client supplied a compressed cross-device data URL photo, preserve it in local + cloud
    const merged: Product = {
      ...created,
      image: input.image && input.image.startsWith('data:image/') ? input.image : created.image,
      video: input.video || created.video,
    };
    const nextCache = [merged, ...(readCachedProducts() || readStaticProducts())];
    writeCachedProducts(nextCache);
    if (isCurrentUserStoreOwner()) {
      void saveProductToCloud(merged, true).catch(() => {});
    }
    return merged;
  } catch (err) {
    if ((err as { code?: string }).code === 'STATIC_HOST') {
      const catText = (input.categoryLabel || input.category || 'অন্যান্য').trim();
      const created: Product = {
        id: `prod-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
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
      const saved = isCurrentUserStoreOwner() ? await saveProductToCloud(created, true) : created;
      const nextList = [saved, ...(readCachedProducts() || readStaticProducts())];
      writeStaticProducts(nextList);
      writeCachedProducts(nextList);
      return saved;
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
    const updated: Product = {
      ...data.product,
      image: input.image && input.image.startsWith('data:image/') ? input.image : data.product.image,
      video: input.video === '' ? undefined : input.video ?? data.product.video,
    };
    const nextCache = (readCachedProducts() || readStaticProducts()).map((p) =>
      p.id === updated.id ? updated : p
    );
    writeCachedProducts(nextCache);
    if (isCurrentUserStoreOwner()) {
      void saveProductToCloud(updated, false).catch(() => {});
    }
    return updated;
  } catch (err) {
    if ((err as { code?: string }).code === 'STATIC_HOST') {
      const list = readCachedProducts() || readStaticProducts();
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
      const saved = isCurrentUserStoreOwner() ? await saveProductToCloud(updated, false) : updated;
      list[idx] = saved;
      writeStaticProducts(list);
      writeCachedProducts(list);
      return saved;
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
    const nextCache = (readCachedProducts() || readStaticProducts()).filter((p) => p.id !== productId);
    writeCachedProducts(nextCache);
    if (isCurrentUserStoreOwner()) {
      void deleteProductFromCloud(productId).catch(() => {});
    }
  } catch (err) {
    if ((err as { code?: string }).code === 'STATIC_HOST') {
      if (isCurrentUserStoreOwner()) {
        await deleteProductFromCloud(productId);
      }
      const nextList = (readCachedProducts() || readStaticProducts()).filter((p) => p.id !== productId);
      writeStaticProducts(nextList);
      writeCachedProducts(nextList);
      return;
    }
    throw err;
  }
}
