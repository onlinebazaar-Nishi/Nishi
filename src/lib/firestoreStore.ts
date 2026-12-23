import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Timestamp,
  type Unsubscribe,
} from 'firebase/firestore';
import type {
  Order,
  OrderStatus,
  Product,
  StoreSettings,
} from '../../shared/types.ts';
import { auth, db, handleFirestoreError, OperationType } from './firebase.ts';
import { normalizeStoreSettings, resolveAssetImage } from './format.ts';

export const STORE_OWNER_EMAIL = 'whatsapp.numbers.backup.2.0@gmail.com';

const CACHE_PRODUCTS_KEY = 'nishi_cache_products_v2';
const CACHE_SETTINGS_KEY = 'nishi_cache_settings_v2';

export function readCachedProducts(): Product[] | null {
  try {
    const raw = window.localStorage.getItem(CACHE_PRODUCTS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed) || parsed.length === 0) return null;
    return (parsed as Product[]).map((p) => ({
      ...p,
      image: resolveAssetImage(p.image, p.category),
    }));
  } catch {
    return null;
  }
}

export function writeCachedProducts(products: Product[]): void {
  try {
    // Only cache safe, reasonably sized entries (skip huge strings)
    window.localStorage.setItem(CACHE_PRODUCTS_KEY, JSON.stringify(products.slice(0, 100)));
  } catch {
    // Ignore quota errors
  }
}

export function readCachedSettings(): StoreSettings | null {
  try {
    const raw = window.localStorage.getItem(CACHE_SETTINGS_KEY);
    if (!raw) return null;
    return normalizeStoreSettings(JSON.parse(raw) as Partial<StoreSettings>);
  } catch {
    return null;
  }
}

export function writeCachedSettings(settings: StoreSettings): void {
  try {
    window.localStorage.setItem(CACHE_SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage errors
  }
}

export function isCurrentUserStoreOwner(): boolean {
  const user = auth.currentUser;
  return Boolean(
    user &&
      user.emailVerified &&
      user.email?.toLowerCase() === STORE_OWNER_EMAIL.toLowerCase()
  );
}

function toSafeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 120);
  return cleaned || `id-${Date.now()}`;
}

function tsToIso(value: unknown): string {
  if (typeof value === 'string') return value;
  if (value && typeof (value as Timestamp).toDate === 'function') {
    return (value as Timestamp).toDate().toISOString();
  }
  return new Date().toISOString();
}

function sanitizeImageForFirestore(image: string | undefined, category: string): string {
  const resolved = resolveAssetImage(image, category);
  if (resolved.startsWith('data:image/') && resolved.length > 440000) {
    throw new Error('ছবির সাইজ বেশি বড়। অনুগ্রহ করে ছোট বা কম রেজোলিউশনের ছবি দিন।');
  }
  if (resolved.startsWith('idb:')) {
    return resolveAssetImage(undefined, category);
  }
  return resolved.slice(0, 449000);
}

function mapDocToProduct(docId: string, data: Record<string, unknown>): Product {
  const category = String(data.category || 'care');
  const categoryLabel = String(data.categoryLabel || category);
  const defaultPrice = Number(data.defaultPrice || 1);
  const rawVariants = Array.isArray(data.variants) ? (data.variants as Product['variants']) : [];
  const variants =
    rawVariants.length > 0
      ? rawVariants
      : [{ id: 'v-default', label: 'স্ট্যান্ডার্ড প্যাক', price: defaultPrice }];

  return {
    id: String(data.id || docId),
    slug: String(data.slug || docId),
    title: String(data.title || 'পণ্য'),
    subtitle: String(data.subtitle || ''),
    category,
    categoryLabel,
    description: String(data.description || ''),
    highlights: Array.isArray(data.highlights) ? (data.highlights as string[]) : [],
    safetyNote: String(data.safetyNote || 'ঠান্ডা ও শুষ্ক স্থানে সংরক্ষণ করুন।'),
    image: resolveAssetImage(typeof data.image === 'string' ? data.image : undefined, category),
    video: typeof data.video === 'string' && data.video.trim() ? data.video : undefined,
    badge: typeof data.badge === 'string' && data.badge.trim() ? data.badge : undefined,
    inStock: data.inStock !== false,
    defaultPrice,
    materialNote: String(data.materialNote || categoryLabel),
    variants,
  };
}

function buildProductWriteFields(product: Product): Record<string, unknown> {
  const id = toSafeId(product.id);
  const payload: Record<string, unknown> = {
    id,
    slug: String(product.slug || id).slice(0, 128),
    title: String(product.title || 'পণ্য').trim().slice(0, 120),
    subtitle: String(product.subtitle || '').trim().slice(0, 200),
    category: String(product.category || 'অন্যান্য').trim().slice(0, 80),
    categoryLabel: String(product.categoryLabel || product.category || 'অন্যান্য')
      .trim()
      .slice(0, 80),
    description: String(product.description || '').trim().slice(0, 1000),
    image: sanitizeImageForFirestore(product.image, String(product.category)),
    inStock: product.inStock !== false,
    defaultPrice: Math.max(1, Math.min(500000, Math.round(Number(product.defaultPrice || 1)))),
    materialNote: String(product.materialNote || product.categoryLabel || '')
      .trim()
      .slice(0, 80),
    safetyNote: String(product.safetyNote || 'ঠান্ডা ও শুষ্ক স্থানে সংরক্ষণ করুন।')
      .trim()
      .slice(0, 300),
    highlights: (Array.isArray(product.highlights) ? product.highlights : [])
      .slice(0, 10)
      .map((h) => String(h).slice(0, 160)),
    variants: (Array.isArray(product.variants) && product.variants.length > 0
      ? product.variants
      : [{ id: 'v-default', label: 'স্ট্যান্ডার্ড প্যাক', price: product.defaultPrice }]
    ).slice(0, 10),
  };

  if (product.badge && product.badge.trim()) {
    payload.badge = product.badge.trim().slice(0, 40);
  }
  if (product.video && !product.video.startsWith('idb:') && product.video.length <= 1000) {
    payload.video = product.video.trim();
  }
  return payload;
}

export function subscribeStoreProducts(
  onData: (products: Product[]) => void,
  onEmpty?: () => void
): Unsubscribe {
  const path = 'products';
  const q = query(collection(db, path), orderBy('updatedAt', 'desc'), limit(100));
  return onSnapshot(
    q,
    (snapshot) => {
      if (snapshot.empty) {
        onEmpty?.();
        return;
      }
      const list = snapshot.docs.map((d) => mapDocToProduct(d.id, d.data() as Record<string, unknown>));
      writeCachedProducts(list);
      onData(list);
    },
    (error) => {
      console.warn('Products live sync unavailable:', error.message);
    }
  );
}

export function subscribeStoreSettings(onData: (settings: StoreSettings) => void): Unsubscribe {
  const ref = doc(db, 'settings', 'store');
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) return;
      const data = snap.data() as Record<string, unknown>;
      const normalized = normalizeStoreSettings({
        heroTitle: typeof data.heroTitle === 'string' ? data.heroTitle : undefined,
        heroSubtitle: typeof data.heroSubtitle === 'string' ? data.heroSubtitle : undefined,
        heroCta: typeof data.heroCta === 'string' ? data.heroCta : undefined,
        categoryLabels: data.categoryLabels as StoreSettings['categoryLabels'],
        paymentMethods: data.paymentMethods as StoreSettings['paymentMethods'],
        deliveryFees: data.deliveryFees as StoreSettings['deliveryFees'],
        freeDeliveryThreshold:
          typeof data.freeDeliveryThreshold === 'number' ? data.freeDeliveryThreshold : undefined,
        storeBio: typeof data.storeBio === 'string' ? data.storeBio : undefined,
      });
      writeCachedSettings(normalized);
      onData(normalized);
    },
    (error) => {
      console.warn('Settings live sync unavailable:', error.message);
    }
  );
}

export async function saveProductToCloud(product: Product, isNew: boolean): Promise<Product> {
  const id = toSafeId(product.id);
  const path = `products/${id}`;
  const ref = doc(db, 'products', id);
  const fields = buildProductWriteFields({ ...product, id });

  try {
    if (isNew) {
      await setDoc(ref, {
        ...fields,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        await setDoc(ref, {
          ...fields,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        const updateFields = { ...fields };
        delete updateFields.id;
        await updateDoc(ref, {
          ...updateFields,
          updatedAt: serverTimestamp(),
        });
      }
    }
    return mapDocToProduct(id, fields);
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function deleteProductFromCloud(productId: string): Promise<void> {
  const id = toSafeId(productId);
  const path = `products/${id}`;
  try {
    await deleteDoc(doc(db, 'products', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function seedProductsToCloud(products: Product[]): Promise<void> {
  const batch = writeBatch(db);
  for (const product of products.slice(0, 20)) {
    const id = toSafeId(product.id);
    const ref = doc(db, 'products', id);
    const fields = buildProductWriteFields({ ...product, id });
    batch.set(ref, {
      ...fields,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'products');
  }
}

export async function saveSettingsToCloud(settings: StoreSettings): Promise<StoreSettings> {
  const normalized = normalizeStoreSettings(settings);
  const path = 'settings/store';
  const ref = doc(db, 'settings', 'store');
  const payload = {
    heroTitle: normalized.heroTitle.slice(0, 200),
    heroSubtitle: normalized.heroSubtitle.slice(0, 500),
    heroCta: normalized.heroCta.slice(0, 80),
    categoryLabels: normalized.categoryLabels,
    paymentMethods: normalized.paymentMethods.slice(0, 5),
    deliveryFees: normalized.deliveryFees,
    freeDeliveryThreshold: normalized.freeDeliveryThreshold,
    storeBio: (normalized.storeBio || '').slice(0, 500),
    updatedAt: serverTimestamp(),
  };

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, payload);
    } else {
      await updateDoc(ref, payload);
    }
    writeCachedSettings(normalized);
    return normalized;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// ----- Cloud Admin / Editing Passcode (salted SHA-256 hash stored strictly owner-only) -----

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function sha256Hex(value: string): Promise<string> {
  const encoded = new TextEncoder().encode(value);
  const buf = await window.crypto.subtle.digest('SHA-256', encoded);
  return bytesToHex(new Uint8Array(buf));
}

function makeSaltHex(): string {
  const arr = new Uint8Array(16);
  window.crypto.getRandomValues(arr);
  return bytesToHex(arr);
}

export async function hasCloudAdminPasscode(): Promise<boolean> {
  if (!isCurrentUserStoreOwner()) return false;
  try {
    const snap = await getDoc(doc(db, 'config', 'admin'));
    return snap.exists() && Boolean(snap.data()?.hash && snap.data()?.salt);
  } catch {
    return false;
  }
}

export async function setCloudAdminPasscode(newPasscode: string): Promise<void> {
  const clean = newPasscode.trim();
  if (clean.length < 6 || clean.length > 64) {
    throw new Error('অন্তত ৬ অক্ষরের একটি শক্তিশালী পাসওয়ার্ড দিন।');
  }
  const salt = makeSaltHex();
  const hash = await sha256Hex(`${salt}:${clean}`);
  const ref = doc(db, 'config', 'admin');
  const path = 'config/admin';
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, { hash, salt, updatedAt: serverTimestamp() });
    } else {
      await updateDoc(ref, { hash, salt, updatedAt: serverTimestamp() });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function verifyCloudAdminPasscode(passcode: string): Promise<boolean> {
  if (!isCurrentUserStoreOwner()) return false;
  try {
    const snap = await getDoc(doc(db, 'config', 'admin'));
    if (!snap.exists()) return false;
    const { hash, salt } = snap.data() as { hash?: string; salt?: string };
    if (!hash || !salt) return false;
    const computed = await sha256Hex(`${salt}:${passcode.trim()}`);
    return computed === hash;
  } catch {
    return false;
  }
}

// ----- Cross-device Cloud Orders -----

export async function createOrderInCloud(order: Order): Promise<Order> {
  const uid = auth.currentUser?.uid;
  if (!uid) return order;
  const id = toSafeId(order.id);
  const path = `orders/${id}`;
  try {
    await setDoc(doc(db, 'orders', id), {
      id,
      referenceCode: order.referenceCode.slice(0, 40),
      ownerUid: uid,
      ownerEmail: (order.ownerEmail || auth.currentUser?.email || 'customer').slice(0, 160),
      items: order.items.slice(0, 30),
      subtotal: Math.max(0, Number(order.subtotal)),
      deliveryFee: Math.max(0, Number(order.deliveryFee)),
      total: Math.max(0, Number(order.total)),
      deliveryZone: order.deliveryZone,
      recipientDisplay: order.recipientDisplay.slice(0, 120),
      recipientNameHidden: Boolean(order.recipientNameHidden),
      phone: order.phone.slice(0, 30),
      address: order.address.slice(0, 300),
      deliveryCodeWord: (order.deliveryCodeWord || '').slice(0, 80),
      courierNote: (order.courierNote || '').slice(0, 300),
      plainPackagingLabel: (order.plainPackagingLabel || '').slice(0, 120),
      paymentMethod: order.paymentMethod,
      hideNameOnPayment: Boolean(order.hideNameOnPayment),
      paymentBillingAlias: (order.paymentBillingAlias || '').slice(0, 120),
      paymentSenderNumber: order.paymentSenderNumber.slice(0, 30),
      paymentTrxId: order.paymentTrxId.slice(0, 64),
      status: 'pending_verification',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { ...order, id };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

function mapDocToOrder(docId: string, data: Record<string, unknown>): Order {
  return {
    id: String(data.id || docId),
    referenceCode: String(data.referenceCode || ''),
    ownerEmail: String(data.ownerEmail || ''),
    items: Array.isArray(data.items) ? (data.items as Order['items']) : [],
    subtotal: Number(data.subtotal || 0),
    deliveryFee: Number(data.deliveryFee || 0),
    total: Number(data.total || 0),
    deliveryZone: (data.deliveryZone as Order['deliveryZone']) || 'dhaka',
    recipientDisplay: String(data.recipientDisplay || ''),
    recipientNameHidden: Boolean(data.recipientNameHidden),
    phone: String(data.phone || ''),
    address: String(data.address || ''),
    deliveryCodeWord: String(data.deliveryCodeWord || ''),
    courierNote: String(data.courierNote || ''),
    plainPackagingLabel: String(data.plainPackagingLabel || ''),
    paymentMethod: (data.paymentMethod as Order['paymentMethod']) || 'bkash',
    hideNameOnPayment: Boolean(data.hideNameOnPayment),
    paymentBillingAlias: String(data.paymentBillingAlias || ''),
    paymentSenderNumber: String(data.paymentSenderNumber || ''),
    paymentTrxId: String(data.paymentTrxId || ''),
    status: (data.status as OrderStatus) || 'pending_verification',
    createdAt: tsToIso(data.createdAt),
  };
}

export async function fetchAllOrdersFromCloud(): Promise<Order[]> {
  if (!isCurrentUserStoreOwner()) return [];
  const path = 'orders';
  try {
    const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapDocToOrder(d.id, d.data() as Record<string, unknown>));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export function subscribeAllOrdersFromCloud(
  onData: (orders: Order[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  if (!isCurrentUserStoreOwner()) {
    return () => {};
  }
  const path = 'orders';
  const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(100));
  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs.map((d) =>
        mapDocToOrder(d.id, d.data() as Record<string, unknown>)
      );
      onData(list);
    },
    (error) => {
      console.warn('Orders live sync unavailable:', error.message);
      onError?.(error);
    }
  );
}

export async function fetchMyOrdersFromCloud(): Promise<Order[]> {
  const uid = auth.currentUser?.uid;
  if (!uid) return [];
  const path = 'orders';
  try {
    const q = query(
      collection(db, path),
      where('ownerUid', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapDocToOrder(d.id, d.data() as Record<string, unknown>));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function updateOrderStatusInCloud(orderId: string, status: OrderStatus): Promise<void> {
  const id = toSafeId(orderId);
  const path = `orders/${id}`;
  try {
    await updateDoc(doc(db, 'orders', id), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteOrderFromCloud(orderId: string): Promise<void> {
  const id = toSafeId(orderId);
  const path = `orders/${id}`;
  try {
    await deleteDoc(doc(db, 'orders', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
