import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Edit3,
  Image as ImageIcon,
  Lock,
  LogOut,
  Plus,
  RefreshCw,
  Save,
  Shield,
  Trash2,
  Upload,
  Video,
  X,
} from 'lucide-react';
import type {
  AdminStatus,
  CategoryLabelMap,
  CustomerProfile,
  EditablePaymentMethod,
  Order,
  OrderStatus,
  Product,
  ProductCategory,
  StoreSettings,
} from '../../shared/types.ts';
import {
  changeAdminPassword,
  createAdminProduct,
  deleteAdminOrder,
  deleteAdminProduct,
  fetchAdminOrders,
  fetchAdminStatus,
  loginAdminPasscode,
  logoutAdmin,
  setupAdminPasscode,
  updateAdminOrderStatus,
  updateAdminProduct,
  updateAdminSettings,
  uploadAdminMedia,
} from '../lib/api.ts';
import {
  isCurrentUserStoreOwner,
  seedProductsToCloud,
  subscribeAllOrdersFromCloud,
} from '../lib/firestoreStore.ts';
import {
  CATEGORY_ORDER,
  formatBDT,
  formatDateBn,
  formatOrderStatus,
  formatPaymentMethod,
  normalizeStoreSettings,
} from '../lib/format.ts';
import {
  formatFileSize,
  MAX_MEDIA_SIZE_BYTES,
  useResolvedMedia,
} from '../lib/mediaStore.ts';

function ProductThumb({ src, alt }: { src: string; alt: string }) {
  const resolved = useResolvedMedia(src);
  return resolved ? (
    <img
      src={resolved}
      alt={alt}
      className="w-12 h-12 rounded-lg object-cover shrink-0 bg-[var(--bg-subtle)]"
    />
  ) : (
    <div className="w-12 h-12 rounded-lg shrink-0 bg-[var(--bg-subtle)]" />
  );
}

interface PersonalAdminViewProps {
  mode: 'editing' | 'admin';
  products: Product[];
  settings: StoreSettings;
  user?: CustomerProfile | null;
  onOpenAuth?: () => void;
  onModeChange: (mode: 'editing' | 'admin') => void;
  onSettingsUpdated: (settings: StoreSettings) => void;
  onProductsChanged: (products: Product[]) => void;
  onOrdersSynced?: (orderId: string, status: OrderStatus | 'DELETED') => void;
  onToast: (msg: string) => void;
}

const ORDER_STATUS_OPTIONS: Array<{ value: OrderStatus; label: string }> = [
  { value: 'pending_verification', label: 'পেন্ডিং' },
  { value: 'confirmed', label: 'কনফার্মড' },
  { value: 'discreetly_shipped', label: 'গোপনীয় ডেলিভারিতে রয়েছে' },
  { value: 'delivered', label: 'ডেলিভারি সম্পন্ন' },
  { value: 'cancelled', label: 'বাতিল করা হয়েছে' },
];

const CATEGORY_OPTIONS: Array<{ id: ProductCategory; label: string }> = [
  { id: 'condoms', label: 'কন্ডোম' },
  { id: 'lubricants', label: 'লুব্রিকেন্ট' },
  { id: 'sensual', label: 'সেনসুয়াল ওয়েল' },
  { id: 'couples', label: 'কাপলস কিট' },
  { id: 'care', label: 'পার্সোনাল কেয়ার' },
];

export function PersonalAdminView({
  mode,
  products,
  settings,
  user,
  onOpenAuth,
  onModeChange,
  onSettingsUpdated,
  onProductsChanged,
  onOrdersSynced,
  onToast,
}: PersonalAdminViewProps) {
  const [status, setStatus] = useState<AdminStatus | null>(null);
  const [passcode, setPasscode] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  const [orders, setOrders] = useState<Order[]>([]);
  const [loadingOrders, setLoadingOrders] = useState(false);
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);
  const [confirmDeleteOrderId, setConfirmDeleteOrderId] = useState<string | null>(null);

  const normalized = normalizeStoreSettings(settings);

  // Store hero settings form
  const [heroTitle, setHeroTitle] = useState(normalized.heroTitle);
  const [heroSubtitle, setHeroSubtitle] = useState(normalized.heroSubtitle);
  const [heroCta, setHeroCta] = useState(normalized.heroCta);
  const [categoryLabels, setCategoryLabels] = useState<CategoryLabelMap>(normalized.categoryLabels);
  const [paymentMethods, setPaymentMethods] = useState<EditablePaymentMethod[]>(
    normalized.paymentMethods
  );
  const [dhakaFee, setDhakaFee] = useState(String(normalized.deliveryFees.dhaka));
  const [outsideFee, setOutsideFee] = useState(String(normalized.deliveryFees.outside_dhaka));
  const [freeThreshold, setFreeThreshold] = useState(String(normalized.freeDeliveryThreshold));
  const [storeBio, setStoreBio] = useState(normalized.storeBio);
  const [savingSettings, setSavingSettings] = useState(false);

  // New / Edit product form
  const [editingId, setEditingId] = useState<string | null>(null);
  const [prodTitle, setProdTitle] = useState('');
  const [prodSubtitle, setProdSubtitle] = useState('');
  const [prodDesc, setProdDesc] = useState('');
  const [prodCategory, setProdCategory] = useState<string>('');
  const [prodPrice, setProdPrice] = useState('500');
  const [prodBadge, setProdBadge] = useState('');
  const [prodInStock, setProdInStock] = useState(true);
  const [prodImage, setProdImage] = useState('');
  const [prodVideo, setProdVideo] = useState('');
  const [uploadingImage, setUploadingImage] = useState(false);
  const [uploadingVideo, setUploadingVideo] = useState(false);
  const [videoProgress, setVideoProgress] = useState(0);
  const [videoInfo, setVideoInfo] = useState('');
  const [savingProd, setSavingProd] = useState(false);
  const [syncingCloud, setSyncingCloud] = useState(false);

  // Change password form (Editing section)
  const [currentPass, setCurrentPass] = useState('');
  const [newPass, setNewPass] = useState('');
  const [confirmPass, setConfirmPass] = useState('');
  const [changingPass, setChangingPass] = useState(false);

  const previewImageUrl = useResolvedMedia(prodImage);
  const previewVideoUrl = useResolvedMedia(prodVideo);

  useEffect(() => {
    const next = normalizeStoreSettings(settings);
    setHeroTitle(next.heroTitle);
    setHeroSubtitle(next.heroSubtitle);
    setHeroCta(next.heroCta);
    setCategoryLabels(next.categoryLabels);
    setPaymentMethods(next.paymentMethods);
    setDhakaFee(String(next.deliveryFees.dhaka));
    setOutsideFee(String(next.deliveryFees.outside_dhaka));
    setFreeThreshold(String(next.freeDeliveryThreshold));
    setStoreBio(next.storeBio);
  }, [settings]);

  const loadStatusAndData = async () => {
    try {
      const s = await fetchAdminStatus();
      setStatus(s);
      if (s.authenticated) {
        setLoadingOrders(true);
        const list = await fetchAdminOrders();
        setOrders(list);
      }
    } catch {
      // Ignore initial check errors
    } finally {
      setLoadingOrders(false);
    }
  };

  useEffect(() => {
    void loadStatusAndData();
  }, [user?.email]);

  useEffect(() => {
    if (!status?.authenticated || mode !== 'admin' || !isCurrentUserStoreOwner()) {
      return;
    }
    const unsub = subscribeAllOrdersFromCloud((cloudOrders) => {
      setOrders((prev) => {
        const byId = new Map<string, Order>();
        for (const o of prev) byId.set(o.id, o);
        for (const o of cloudOrders) byId.set(o.id, o);
        return Array.from(byId.values()).sort(
          (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        );
      });
    });
    return () => unsub();
  }, [status?.authenticated, mode, user?.email]);

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPass.trim().length < 6) {
      onToast('নতুন পাসওয়ার্ড অন্তত ৬ অক্ষরের হতে হবে');
      return;
    }
    if (newPass.trim() !== confirmPass.trim()) {
      onToast('নতুন পাসওয়ার্ড ও কনফার্ম পাসওয়ার্ড মিলছে না');
      return;
    }
    setChangingPass(true);
    try {
      await changeAdminPassword(currentPass.trim(), newPass.trim());
      setCurrentPass('');
      setNewPass('');
      setConfirmPass('');
      onToast('অ্যাডমিন ও এডিটিং পাসওয়ার্ড সফলভাবে পরিবর্তন হয়েছে');
    } catch (err) {
      onToast((err as Error).message);
    } finally {
      setChangingPass(false);
    }
  };

  const handleSyncCatalogToCloud = async () => {
    if (!isCurrentUserStoreOwner()) {
      onToast('ক্লাউডে সিঙ্ক করতে স্টোর ওনার জিমেইল দিয়ে লগইন করুন');
      onOpenAuth?.();
      return;
    }
    setSyncingCloud(true);
    try {
      await seedProductsToCloud(products);
      onToast('সব পণ্য ক্লাউডে সিঙ্ক হয়েছে—এখন যেকোনো ফোনে দেখা যাবে');
    } catch (err) {
      onToast((err as Error).message);
    } finally {
      setSyncingCloud(false);
    }
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthBusy(true);
    try {
      if (status && !status.envConfigured && !status.claimed) {
        await setupAdminPasscode(passcode);
        onToast('অ্যাডমিন পাসওয়ার্ড সেট করা হয়েছে');
      } else {
        await loginAdminPasscode(passcode);
        onToast('অ্যাডমিন প্যানেলে প্রবেশ সফল হয়েছে');
      }
      setPasscode('');
      await loadStatusAndData();
    } catch (err) {
      setAuthError((err as Error).message);
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLogout = async () => {
    await logoutAdmin();
    setOrders([]);
    setStatus((prev) => (prev ? { ...prev, authenticated: false } : prev));
    onToast('অ্যাডমিন লগআউট সম্পন্ন');
  };

  const saveFullSettings = async (successMsg: string) => {
    if (!paymentMethods.some((m) => m.enabled)) {
      onToast('অন্তত একটি পেমেন্ট অপশন চালু রাখতে হবে');
      return;
    }
    setSavingSettings(true);
    try {
      const updated = await updateAdminSettings({
        heroTitle,
        heroSubtitle,
        heroCta,
        categoryLabels,
        paymentMethods,
        deliveryFees: {
          dhaka: Math.max(0, Math.round(Number(dhakaFee) || 0)),
          outside_dhaka: Math.max(0, Math.round(Number(outsideFee) || 0)),
        },
        freeDeliveryThreshold: Math.max(0, Math.round(Number(freeThreshold) || 0)),
        storeBio,
      });
      onSettingsUpdated(updated);
      onToast(successMsg);
    } catch (err) {
      onToast((err as Error).message);
    } finally {
      setSavingSettings(false);
    }
  };

  const handleSaveHero = async (e: React.FormEvent) => {
    e.preventDefault();
    await saveFullSettings('হোম ব্যানার টেক্সট আপডেট হয়েছে');
  };

  const handleSaveCategories = async (e: React.FormEvent) => {
    e.preventDefault();
    await saveFullSettings('ক্যাটাগরির নাম আপডেট হয়েছে');
  };

  const handleSavePayments = async (e: React.FormEvent) => {
    e.preventDefault();
    await saveFullSettings('পেমেন্ট অপশন আপডেট হয়েছে');
  };

  const handleSaveDelivery = async (e: React.FormEvent) => {
    e.preventDefault();
    await saveFullSettings('ডেলিভারি চার্জ আপডেট হয়েছে');
  };

  const updatePaymentField = (
    id: EditablePaymentMethod['id'],
    patch: Partial<EditablePaymentMethod>
  ) => {
    setPaymentMethods((prev) => prev.map((m) => (m.id === id ? { ...m, ...patch } : m)));
  };

  const resetProductForm = () => {
    setEditingId(null);
    setProdTitle('');
    setProdSubtitle('');
    setProdDesc('');
    setProdCategory('');
    setProdPrice('500');
    setProdBadge('');
    setProdInStock(true);
    setProdImage('');
    setProdVideo('');
    setVideoProgress(0);
    setVideoInfo('');
  };

  const startEditProduct = (product: Product) => {
    setEditingId(product.id);
    setProdTitle(product.title);
    setProdSubtitle(product.subtitle);
    setProdDesc(product.description);
    setProdCategory(product.categoryLabel || product.category);
    setProdPrice(String(product.defaultPrice));
    setProdBadge(product.badge || '');
    setProdInStock(product.inStock);
    setProdImage(product.image || '');
    setProdVideo(product.video || '');
    setVideoProgress(0);
    setVideoInfo(product.video ? 'ভিডিও সংযুক্ত আছে' : '');
  };

  const handleImagePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      onToast('অনুগ্রহ করে গ্যালারি থেকে একটি ছবি নির্বাচন করুন');
      return;
    }
    setUploadingImage(true);
    try {
      const uploaded = await uploadAdminMedia(file);
      setProdImage(uploaded.url);
      onToast('ছবি যুক্ত হয়েছে');
    } catch (err) {
      onToast((err as Error).message);
    } finally {
      setUploadingImage(false);
    }
  };

  const handleVideoPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('video/')) {
      onToast('অনুগ্রহ করে গ্যালারি থেকে একটি ভিডিও নির্বাচন করুন');
      return;
    }
    if (file.size > MAX_MEDIA_SIZE_BYTES) {
      onToast('ভিডিওর সাইজ সর্বোচ্চ ১০০ MB হতে পারবে');
      return;
    }
    setUploadingVideo(true);
    setVideoProgress(0);
    setVideoInfo(`${file.name} (${formatFileSize(file.size)})`);
    try {
      const uploaded = await uploadAdminMedia(file, (pct) => setVideoProgress(pct));
      setProdVideo(uploaded.url);
      onToast('ভিডিও সফলভাবে যুক্ত হয়েছে');
    } catch (err) {
      setVideoInfo('');
      setVideoProgress(0);
      onToast((err as Error).message);
    } finally {
      setUploadingVideo(false);
    }
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (uploadingImage || uploadingVideo) {
      onToast('ছবি/ভিডিও আপলোড শেষ হওয়া পর্যন্ত অপেক্ষা করুন');
      return;
    }
    const catText = prodCategory.trim();
    if (!catText) {
      onToast('ক্যাটাগরির নাম লিখুন');
      return;
    }
    setSavingProd(true);
    try {
      const payload = {
        title: prodTitle,
        subtitle: prodSubtitle,
        description: prodDesc,
        category: catText,
        categoryLabel: catText,
        price: Number(prodPrice),
        badge: prodBadge,
        inStock: prodInStock,
        ...(prodImage ? { image: prodImage } : {}),
        video: prodVideo || '',
      };
      if (editingId) {
        const updated = await updateAdminProduct(editingId, payload);
        onProductsChanged(products.map((p) => (p.id === updated.id ? updated : p)));
        onToast('পণ্য আপডেট হয়েছে');
      } else {
        const created = await createAdminProduct(payload);
        onProductsChanged([created, ...products]);
        onToast('নতুন পণ্য যুক্ত হয়েছে');
      }
      resetProductForm();
    } catch (err) {
      onToast((err as Error).message);
    } finally {
      setSavingProd(false);
    }
  };

  const handleDeleteProduct = async (productId: string) => {
    try {
      await deleteAdminProduct(productId);
      onProductsChanged(products.filter((p) => p.id !== productId));
      if (editingId === productId) resetProductForm();
      onToast('পণ্য মুছে ফেলা হয়েছে');
    } catch (err) {
      onToast((err as Error).message);
    }
  };

  const handleOrderStatus = async (orderId: string, newStatus: OrderStatus) => {
    const existingOrder = orders.find((o) => o.id === orderId);
    setBusyOrderId(orderId);
    try {
      const updated = await updateAdminOrderStatus(orderId, newStatus, existingOrder);
      setOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
      onOrdersSynced?.(updated.id, updated.status);
      onToast(newStatus === 'confirmed' ? 'অর্ডার কনফার্ম করা হয়েছে' : 'অর্ডারের অবস্থা আপডেট হয়েছে');
    } catch (err) {
      onToast((err as Error).message);
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleDeleteOrder = async (orderId: string) => {
    setBusyOrderId(orderId);
    try {
      await deleteAdminOrder(orderId);
      setOrders((prev) => prev.filter((o) => o.id !== orderId));
      onOrdersSynced?.(orderId, 'DELETED');
      setConfirmDeleteOrderId(null);
      onToast('অর্ডার ডিলিট করা হয়েছে');
    } catch (err) {
      onToast((err as Error).message);
    } finally {
      setBusyOrderId(null);
    }
  };

  if (!status || !status.authenticated) {
    const isFirstRunSetup = Boolean(status && !status.envConfigured && !status.claimed);
    return (
      <section className="max-w-md mx-auto py-12">
        <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-2xl p-7 space-y-5">
          <div className="flex items-center gap-2 text-xs text-[var(--text-accent)]">
            <Lock className="w-4 h-4" aria-hidden="true" />
            <span>পার্সোনাল · সুরক্ষিত প্রবেশ</span>
          </div>
          <h2 className="font-editorial text-2xl font-semibold text-[var(--text-primary)]">
            {isFirstRunSetup ? 'অ্যাডমিন পাসওয়ার্ড সেট করুন' : 'অ্যাডমিন লগইন'}
          </h2>
          <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
            {isFirstRunSetup
              ? 'প্রথমবার সেটআপের জন্য অন্তত ৬ অক্ষরের একটি গোপন পাসওয়ার্ড তৈরি করুন। এটি আপনার স্টোর এডিটিং ও অর্ডার প্যানেল সুরক্ষিত রাখবে।'
              : 'এডিটিং এবং অ্যাডমিন অর্ডার ম্যানেজমেন্টে প্রবেশ করতে আপনার অ্যাডমিন পাসওয়ার্ড দিন।'}
          </p>

          <form onSubmit={handleAuthSubmit} className="space-y-4">
            <input
              type="password"
              required
              minLength={isFirstRunSetup ? 6 : 1}
              value={passcode}
              onChange={(e) => setPasscode(e.target.value)}
              placeholder={isFirstRunSetup ? 'নতুন পাসওয়ার্ড (কমপক্ষে ৬ অক্ষর)' : 'অ্যাডমিন পাসওয়ার্ড'}
              className="w-full px-3.5 py-2.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)] outline-none focus:border-[var(--text-accent)]"
            />

            {authError && (
              <div className="p-3 rounded-lg bg-[#3A1722] border border-[#9F2A47]/50 text-xs text-[#F4CFD9]">
                {authError}
              </div>
            )}

            <button
              type="submit"
              disabled={authBusy}
              className="w-full py-2.5 px-5 rounded-lg bg-[#9F2A47] hover:bg-[#B83254] disabled:opacity-60 text-sm font-medium text-[#F5ECE8] transition-colors"
            >
              {authBusy
                ? 'যাচাই হচ্ছে...'
                : isFirstRunSetup
                  ? 'পাসওয়ার্ড সেট করে প্রবেশ করুন'
                  : 'প্রবেশ করুন'}
            </button>
          </form>

          {!isCurrentUserStoreOwner() && onOpenAuth && (
            <div className="pt-4 border-t border-[var(--border-hairline)] space-y-2.5">
              <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
                যেকোনো ফোন থেকে লাইভ এডিট ও ক্লাউডে সেভ করতে আপনার স্টোর ওনার জিমেইল দিয়ে লগইন করুন।
              </p>
              <button
                type="button"
                onClick={onOpenAuth}
                className="w-full py-2 px-4 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-strong)] text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors"
              >
                জিমেইল দিয়ে লগইন করুন
              </button>
            </div>
          )}
        </div>
      </section>
    );
  }

  const totalRevenue = orders
    .filter((o) => o.status !== 'cancelled')
    .reduce((sum, o) => sum + o.total, 0);

  return (
    <section className="space-y-7">
      {/* Header + Sub-tabs */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-[var(--border-hairline)]">
        <div>
          <p className="text-xs text-[var(--text-accent)] mb-1">পার্সোনাল</p>
          <h2 className="font-editorial text-3xl font-semibold text-[var(--text-primary)]">
            {mode === 'editing' ? 'স্টোর ও পণ্য এডিটিং' : 'অ্যাডমিন অর্ডার প্যানেল'}
          </h2>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onModeChange('editing')}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
              mode === 'editing'
                ? 'bg-[#9F2A47] text-[#F5ECE8]'
                : 'bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>এডিটিং</span>
          </button>
          <button
            type="button"
            onClick={() => onModeChange('admin')}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
              mode === 'admin'
                ? 'bg-[#9F2A47] text-[#F5ECE8]'
                : 'bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Shield className="w-3.5 h-3.5" aria-hidden="true" />
            <span>অ্যাডমিন</span>
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="p-2 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            aria-label="অ্যাডমিন লগআউট"
            title="অ্যাডমিন লগআউট"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>

      {mode === 'editing' ? (
        <div className="space-y-8">
          {/* Hero Banner Text Editor */}
          <form
            onSubmit={handleSaveHero}
            className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-xl p-6 space-y-4"
          >
            <h3 className="text-base font-semibold text-[var(--text-primary)]">
              হোম ব্যানার টেক্সট এডিট
            </h3>
            <div className="space-y-3">
              <div>
                <label className="block text-xs text-[var(--text-secondary)] mb-1">মূল শিরোনাম</label>
                <input
                  type="text"
                  required
                  value={heroTitle}
                  onChange={(e) => setHeroTitle(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)] outline-none focus:border-[var(--text-accent)]"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--text-secondary)] mb-1">বিবরণ</label>
                <textarea
                  required
                  rows={2}
                  value={heroSubtitle}
                  onChange={(e) => setHeroSubtitle(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)] outline-none focus:border-[var(--text-accent)] resize-none"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--text-secondary)] mb-1">বাটনের নাম</label>
                <input
                  type="text"
                  required
                  value={heroCta}
                  onChange={(e) => setHeroCta(e.target.value)}
                  className="w-full max-w-xs px-3.5 py-2.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)] outline-none focus:border-[var(--text-accent)]"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={savingSettings}
              className="inline-flex items-center gap-1.5 py-2.5 px-5 rounded-lg bg-[#9F2A47] hover:bg-[#B83254] text-xs font-medium text-[#F5ECE8] transition-colors"
            >
              <Save className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{savingSettings ? 'সেভ হচ্ছে...' : 'পরিবর্তন সেভ করুন'}</span>
            </button>
          </form>

          {/* Category Names Editor */}
          <form
            onSubmit={handleSaveCategories}
            className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-xl p-6 space-y-4"
          >
            <h3 className="text-base font-semibold text-[var(--text-primary)]">
              ক্যাটাগরির নাম এডিট
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {CATEGORY_ORDER.map((catId, idx) => (
                <div key={catId}>
                  <label className="block text-xs text-[var(--text-secondary)] mb-1">
                    {idx + 1}. {catId === 'all' ? 'সব পণ্য' : CATEGORY_OPTIONS.find((c) => c.id === catId)?.label}
                  </label>
                  <input
                    type="text"
                    required
                    value={categoryLabels[catId]}
                    onChange={(e) =>
                      setCategoryLabels((prev) => ({ ...prev, [catId]: e.target.value }))
                    }
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)] outline-none focus:border-[var(--text-accent)]"
                  />
                </div>
              ))}
            </div>
            <button
              type="submit"
              disabled={savingSettings}
              className="inline-flex items-center gap-1.5 py-2.5 px-5 rounded-lg bg-[#9F2A47] hover:bg-[#B83254] text-xs font-medium text-[#F5ECE8] transition-colors"
            >
              <Save className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{savingSettings ? 'সেভ হচ্ছে...' : 'ক্যাটাগরির নাম সেভ করুন'}</span>
            </button>
          </form>

          {/* Payment Options Editor */}
          <form
            onSubmit={handleSavePayments}
            className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-xl p-6 space-y-4"
          >
            <h3 className="text-base font-semibold text-[var(--text-primary)]">
              পেমেন্ট অপশন এডিট
            </h3>
            <div>
              <label className="block text-xs text-[var(--text-secondary)] mb-1">
                পেমেন্ট অপশন ও স্টোরের বায়ো
              </label>
              <textarea
                rows={2}
                value={storeBio}
                onChange={(e) => setStoreBio(e.target.value)}
                placeholder="যেমন: আপনার ব্যক্তিগত সুরক্ষা, সম্মান ও স্বাচ্ছন্দ্য নিশ্চিত করাই আমাদের একমাত্র অঙ্গীকার।"
                className="w-full px-3.5 py-2.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)] outline-none focus:border-[var(--text-accent)] resize-none"
              />
            </div>
            <div className="space-y-4">
              {paymentMethods.map((method) => (
                <div
                  key={method.id}
                  className="p-4 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] space-y-3"
                >
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-sm font-semibold text-[var(--text-primary)]">
                      {method.label} ({method.english})
                    </span>
                    <label className="inline-flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={method.enabled}
                        onChange={(e) => updatePaymentField(method.id, { enabled: e.target.checked })}
                        className="accent-[#9F2A47] w-4 h-4"
                      />
                      <span>{method.enabled ? 'চালু' : 'বন্ধ'}</span>
                    </label>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                        নাম (বাংলা)
                      </label>
                      <input
                        type="text"
                        required
                        value={method.label}
                        onChange={(e) => updatePaymentField(method.id, { label: e.target.value })}
                        className="w-full px-3 py-2 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)] outline-none focus:border-[var(--text-accent)]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                        ইংরেজি নাম
                      </label>
                      <input
                        type="text"
                        required
                        value={method.english}
                        onChange={(e) => updatePaymentField(method.id, { english: e.target.value })}
                        className="w-full px-3 py-2 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)] outline-none focus:border-[var(--text-accent)]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                        পেমেন্ট নম্বর (Send Money)
                      </label>
                      <input
                        type="tel"
                        value={method.number}
                        onChange={(e) => updatePaymentField(method.id, { number: e.target.value })}
                        placeholder="01XXXXXXXXX"
                        className="w-full px-3 py-2 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)] font-mono outline-none focus:border-[var(--text-accent)]"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                      নির্দেশনা
                    </label>
                    <input
                      type="text"
                      value={method.instruction}
                      onChange={(e) => updatePaymentField(method.id, { instruction: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] outline-none focus:border-[var(--text-accent)]"
                    />
                  </div>
                </div>
              ))}
            </div>
            <button
              type="submit"
              disabled={savingSettings}
              className="inline-flex items-center gap-1.5 py-2.5 px-5 rounded-lg bg-[#9F2A47] hover:bg-[#B83254] text-xs font-medium text-[#F5ECE8] transition-colors"
            >
              <Save className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{savingSettings ? 'সেভ হচ্ছে...' : 'পেমেন্ট অপশন সেভ করুন'}</span>
            </button>
          </form>

          {/* Delivery Charge Editor */}
          <form
            onSubmit={handleSaveDelivery}
            className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-xl p-6 space-y-4"
          >
            <h3 className="text-base font-semibold text-[var(--text-primary)]">
              ডেলিভারি চার্জ এডিট
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs text-[var(--text-secondary)] mb-1">
                  ঢাকার ভেতরে (৳)
                </label>
                <input
                  type="number"
                  min={0}
                  value={dhakaFee}
                  onChange={(e) => setDhakaFee(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)] tabular-nums outline-none focus:border-[var(--text-accent)]"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--text-secondary)] mb-1">
                  ঢাকার বাইরে (৳)
                </label>
                <input
                  type="number"
                  min={0}
                  value={outsideFee}
                  onChange={(e) => setOutsideFee(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)] tabular-nums outline-none focus:border-[var(--text-accent)]"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--text-secondary)] mb-1">
                  ফ্রি ডেলিভারি সীমা (৳)
                </label>
                <input
                  type="number"
                  min={0}
                  value={freeThreshold}
                  onChange={(e) => setFreeThreshold(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)] tabular-nums outline-none focus:border-[var(--text-accent)]"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={savingSettings}
              className="inline-flex items-center gap-1.5 py-2.5 px-5 rounded-lg bg-[#9F2A47] hover:bg-[#B83254] text-xs font-medium text-[#F5ECE8] transition-colors"
            >
              <Save className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{savingSettings ? 'সেভ হচ্ছে...' : 'ডেলিভারি চার্জ সেভ করুন'}</span>
            </button>
          </form>

          {/* Add / Edit Product Form */}
          <form
            onSubmit={handleSaveProduct}
            className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-[var(--text-primary)]">
                {editingId ? 'পণ্য এডিট করুন' : 'নতুন পণ্য যোগ করুন'}
              </h3>
              {editingId && (
                <button
                  type="button"
                  onClick={resetProductForm}
                  className="text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                >
                  বাতিল করুন
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <input
                type="text"
                required
                value={prodTitle}
                onChange={(e) => setProdTitle(e.target.value)}
                placeholder="পণ্যের নাম"
                className="px-3.5 py-2.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)] outline-none focus:border-[var(--text-accent)]"
              />
              <input
                type="number"
                required
                min={1}
                value={prodPrice}
                onChange={(e) => setProdPrice(e.target.value)}
                placeholder="মূল্য (৳)"
                className="px-3.5 py-2.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)] tabular-nums outline-none focus:border-[var(--text-accent)]"
              />
              <div>
                <input
                  type="text"
                  required
                  list="nishi-category-list"
                  value={prodCategory}
                  onChange={(e) => setProdCategory(e.target.value)}
                  placeholder="ক্যাটাগরি লিখুন (যেমন: কন্ডোম)"
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)] outline-none focus:border-[var(--text-accent)]"
                />
                <datalist id="nishi-category-list">
                  {CATEGORY_OPTIONS.map((c) => (
                    <option key={c.id} value={categoryLabels[c.id]} />
                  ))}
                </datalist>
              </div>
              <input
                type="text"
                value={prodBadge}
                onChange={(e) => setProdBadge(e.target.value)}
                placeholder="ট্যাগ (ঐচ্ছিক, যেমন: নতুন)"
                className="px-3.5 py-2.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)] outline-none focus:border-[var(--text-accent)]"
              />
            </div>

            {/* Gallery Photo & Video Upload (up to 100 MB video) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="p-4 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-primary)]">
                    <ImageIcon className="w-4 h-4 text-[var(--text-accent)]" aria-hidden="true" />
                    <span>পণ্যের ছবি (গ্যালারি থেকে)</span>
                  </span>
                  {prodImage && (
                    <button
                      type="button"
                      onClick={() => setProdImage('')}
                      className="text-xs text-[var(--text-muted)] hover:text-[#B83254] inline-flex items-center gap-1"
                    >
                      <X className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>সরান</span>
                    </button>
                  )}
                </div>

                <label className="flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] text-xs font-medium text-[var(--text-primary)] cursor-pointer transition-colors">
                  <Upload className="w-3.5 h-3.5 text-[var(--text-accent)]" aria-hidden="true" />
                  <span>{uploadingImage ? 'ছবি আপলোড হচ্ছে...' : 'গ্যালারি থেকে ছবি নির্বাচন'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleImagePick}
                    disabled={uploadingImage}
                    className="hidden"
                  />
                </label>

                {previewImageUrl && (
                  <img
                    src={previewImageUrl}
                    alt="নির্বাচিত ছবি"
                    className="w-full h-36 rounded-lg object-cover border border-[var(--border-hairline)]"
                  />
                )}
              </div>

              <div className="p-4 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-primary)]">
                    <Video className="w-4 h-4 text-[var(--text-accent)]" aria-hidden="true" />
                    <span>পণ্যের ভিডিও (সর্বোচ্চ ১০০ MB)</span>
                  </span>
                  {prodVideo && (
                    <button
                      type="button"
                      onClick={() => {
                        setProdVideo('');
                        setVideoInfo('');
                        setVideoProgress(0);
                      }}
                      className="text-xs text-[var(--text-muted)] hover:text-[#B83254] inline-flex items-center gap-1"
                    >
                      <X className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>সরান</span>
                    </button>
                  )}
                </div>

                <label className="flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] text-xs font-medium text-[var(--text-primary)] cursor-pointer transition-colors">
                  <Upload className="w-3.5 h-3.5 text-[var(--text-accent)]" aria-hidden="true" />
                  <span>
                    {uploadingVideo
                      ? `আপলোড হচ্ছে... ${videoProgress}%`
                      : 'গ্যালারি থেকে ভিডিও নির্বাচন'}
                  </span>
                  <input
                    type="file"
                    accept="video/*"
                    onChange={handleVideoPick}
                    disabled={uploadingVideo}
                    className="hidden"
                  />
                </label>

                {uploadingVideo && (
                  <div className="space-y-1">
                    <div className="w-full h-2 rounded-full bg-[var(--bg-subtle)] overflow-hidden">
                      <div
                        className="h-full bg-[#9F2A47] transition-all duration-200"
                        style={{ width: `${videoProgress}%` }}
                      />
                    </div>
                    {videoInfo && (
                      <p className="text-[11px] text-[var(--text-muted)] truncate">{videoInfo}</p>
                    )}
                  </div>
                )}

                {!uploadingVideo && previewVideoUrl && (
                  <div className="space-y-1.5">
                    <video
                      src={previewVideoUrl}
                      controls
                      playsInline
                      preload="metadata"
                      className="w-full h-36 rounded-lg bg-black object-contain border border-[var(--border-hairline)]"
                    />
                    {videoInfo && (
                      <p className="text-[11px] text-[var(--text-muted)] truncate">{videoInfo}</p>
                    )}
                  </div>
                )}
              </div>
            </div>

            <input
              type="text"
              value={prodSubtitle}
              onChange={(e) => setProdSubtitle(e.target.value)}
              placeholder="সংক্ষিপ্ত পরিচিতি"
              className="w-full px-3.5 py-2.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)] outline-none focus:border-[var(--text-accent)]"
            />

            <textarea
              rows={2}
              value={prodDesc}
              onChange={(e) => setProdDesc(e.target.value)}
              placeholder="বিস্তারিত বিবরণ"
              className="w-full px-3.5 py-2.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)] outline-none focus:border-[var(--text-accent)] resize-none"
            />

            <label className="inline-flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
              <input
                type="checkbox"
                checked={prodInStock}
                onChange={(e) => setProdInStock(e.target.checked)}
                className="accent-[#9F2A47] w-4 h-4"
              />
              <span>স্টকে উপলব্ধ</span>
            </label>

            <div>
              <button
                type="submit"
                disabled={savingProd || uploadingImage || uploadingVideo}
                className="inline-flex items-center gap-1.5 py-2.5 px-5 rounded-lg bg-[#9F2A47] hover:bg-[#B83254] disabled:opacity-60 text-xs font-medium text-[#F5ECE8] transition-colors"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{savingProd ? 'সেভ হচ্ছে...' : editingId ? 'আপডেট করুন' : 'পণ্য যোগ করুন'}</span>
              </button>
            </div>
          </form>

          {/* Existing Products List */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base font-semibold text-[var(--text-primary)]">
                বিদ্যমান পণ্য ({products.length})
              </h3>
              {isCurrentUserStoreOwner() && (
                <button
                  type="button"
                  onClick={handleSyncCatalogToCloud}
                  disabled={syncingCloud}
                  className="inline-flex items-center gap-1.5 py-1.5 px-3 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-strong)] text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors disabled:opacity-60"
                >
                  <Save className="w-3.5 h-3.5 text-[var(--text-accent)]" aria-hidden="true" />
                  <span>{syncingCloud ? 'সিঙ্ক হচ্ছে...' : 'সব ফোনে সিঙ্ক করুন'}</span>
                </button>
              )}
            </div>
            <div className="divide-y divide-[var(--border-hairline)] bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-xl overflow-hidden">
              {products.map((product) => (
                <div
                  key={product.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <ProductThumb src={product.image} alt={product.title} />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[var(--text-primary)] truncate inline-flex items-center gap-1.5">
                        <span className="truncate">{product.title}</span>
                        {product.video && (
                          <Video className="w-3.5 h-3.5 text-[var(--text-accent)] shrink-0" aria-label="ভিডিও যুক্ত" />
                        )}
                      </p>
                      <p className="text-xs text-[var(--text-muted)] tabular-nums">
                        {product.categoryLabel || categoryLabels[product.category as ProductCategory] || product.category}{' '}
                        · {formatBDT(product.defaultPrice)}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => startEditProduct(product)}
                      className="p-2 rounded-lg bg-[var(--bg-subtle)] text-[var(--text-primary)] hover:text-[var(--text-accent)]"
                      aria-label="এডিট করুন"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteProduct(product.id)}
                      className="p-2 rounded-lg bg-[var(--bg-subtle)] text-[#B83254] hover:opacity-80"
                      aria-label="মুছে ফেলুন"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Change Admin & Editing Password Card */}
          <form
            onSubmit={handleChangePassword}
            className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-xl p-6 space-y-4"
          >
            <div className="flex items-center gap-2">
              <Lock className="w-4 h-4 text-[var(--text-accent)]" aria-hidden="true" />
              <h3 className="text-base font-semibold text-[var(--text-primary)]">
                অ্যাডমিন ও এডিটিং পাসওয়ার্ড পরিবর্তন
              </h3>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <input
                type="password"
                required
                value={currentPass}
                onChange={(e) => setCurrentPass(e.target.value)}
                placeholder="বর্তমান পাসওয়ার্ড"
                className="px-3.5 py-2.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)] outline-none focus:border-[var(--text-accent)]"
              />
              <input
                type="password"
                required
                minLength={6}
                value={newPass}
                onChange={(e) => setNewPass(e.target.value)}
                placeholder="নতুন পাসওয়ার্ড (কমপক্ষে ৬ অক্ষর)"
                className="px-3.5 py-2.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)] outline-none focus:border-[var(--text-accent)]"
              />
              <input
                type="password"
                required
                minLength={6}
                value={confirmPass}
                onChange={(e) => setConfirmPass(e.target.value)}
                placeholder="নতুন পাসওয়ার্ড পুনরায় দিন"
                className="px-3.5 py-2.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)] outline-none focus:border-[var(--text-accent)]"
              />
            </div>
            <button
              type="submit"
              disabled={changingPass}
              className="inline-flex items-center gap-1.5 py-2.5 px-5 rounded-lg bg-[#9F2A47] hover:bg-[#B83254] disabled:opacity-60 text-xs font-medium text-[#F5ECE8] transition-colors"
            >
              <Save className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{changingPass ? 'পরিবর্তন হচ্ছে...' : 'পাসওয়ার্ড পরিবর্তন করুন'}</span>
            </button>
          </form>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Summary KPI Row */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
            <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-xl p-5">
              <p className="text-xs text-[var(--text-muted)] mb-1">মোট অর্ডার</p>
              <p className="text-2xl font-semibold text-[var(--text-primary)] tabular-nums">
                {orders.length}
              </p>
            </div>
            <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-xl p-5">
              <p className="text-xs text-[var(--text-muted)] mb-1">অপেক্ষমাণ যাচাই</p>
              <p className="text-2xl font-semibold text-[var(--text-accent)] tabular-nums">
                {orders.filter((o) => o.status === 'pending_verification').length}
              </p>
            </div>
            <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-xl p-5 col-span-2 sm:col-span-1 flex items-center justify-between gap-2">
              <div>
                <p className="text-xs text-[var(--text-muted)] mb-1">মোট বিক্রয়</p>
                <p className="text-2xl font-semibold text-[var(--text-accent)] tabular-nums">
                  {formatBDT(totalRevenue)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void loadStatusAndData()}
                disabled={loadingOrders}
                className="p-2 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-60 transition-colors"
                aria-label="অর্ডার রিফ্রেশ করুন"
                title="রিফ্রেশ করুন"
              >
                <RefreshCw className={`w-4 h-4 ${loadingOrders ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          {loadingOrders ? (
            <div className="py-10 text-center text-sm text-[var(--text-secondary)]">লোড হচ্ছে...</div>
          ) : orders.length === 0 ? (
            <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-xl p-10 text-center text-sm text-[var(--text-secondary)]">
              এখনো কোনো গ্রাহক অর্ডার আসেনি।
            </div>
          ) : (
            <div className="space-y-4">
              {orders.map((order) => {
                const statusMeta = formatOrderStatus(order.status);
                return (
                  <div
                    key={order.id}
                    className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-xl p-5 space-y-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2 text-xs text-[var(--text-muted)] mb-1">
                          <span className="font-mono text-[var(--text-primary)]">{order.referenceCode}</span>
                          <span aria-hidden="true">·</span>
                          <span>{formatDateBn(order.createdAt)}</span>
                          <span aria-hidden="true">·</span>
                          <span className={statusMeta.tone}>{statusMeta.label}</span>
                        </div>
                        <p className="text-xs text-[var(--text-secondary)]">
                          {formatPaymentMethod(order.paymentMethod)} · নম্বর: {order.paymentSenderNumber} · TrxID:{' '}
                          <span className="font-mono">{order.paymentTrxId}</span>
                        </p>
                        <p className="text-xs text-[var(--text-muted)] mt-1">
                          প্রাপক: {order.recipientDisplay} · ফোন: {order.phone} · ঠিকানা: {order.address}
                        </p>
                      </div>

                      <div className="flex flex-col items-end gap-2">
                        <span className="text-lg font-semibold text-[var(--text-accent)] tabular-nums">
                          {formatBDT(order.total)}
                        </span>
                        <div className="flex flex-wrap items-center justify-end gap-2">
                          <select
                            value={order.status}
                            disabled={busyOrderId === order.id}
                            onChange={(e) => handleOrderStatus(order.id, e.target.value as OrderStatus)}
                            className="px-2.5 py-1.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] outline-none focus:border-[var(--text-accent)] disabled:opacity-60"
                          >
                            {ORDER_STATUS_OPTIONS.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </select>

                          {order.status !== 'confirmed' ? (
                            <button
                              type="button"
                              disabled={busyOrderId === order.id}
                              onClick={() => handleOrderStatus(order.id, 'confirmed')}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1C3A2F] border border-[#5EA88A]/45 text-xs font-medium text-[#8FD4B6] hover:bg-[#244A3C] disabled:opacity-60 transition-colors whitespace-nowrap"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>কনফার্ম করুন</span>
                            </button>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#1C2D26] border border-[#5EA88A]/30 text-xs text-[#8FD4B6] whitespace-nowrap">
                              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>কনফার্মড</span>
                            </span>
                          )}

                          {confirmDeleteOrderId === order.id ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={busyOrderId === order.id}
                                onClick={() => handleDeleteOrder(order.id)}
                                className="px-2.5 py-1.5 rounded-lg bg-[#9F2A47] hover:bg-[#B83254] text-xs font-medium text-[#F5ECE8] disabled:opacity-60 transition-colors whitespace-nowrap"
                              >
                                হ্যাঁ, ডিলিট
                              </button>
                              <button
                                type="button"
                                disabled={busyOrderId === order.id}
                                onClick={() => setConfirmDeleteOrderId(null)}
                                className="px-2.5 py-1.5 rounded-lg bg-[var(--bg-subtle)] text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors whitespace-nowrap"
                              >
                                না
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              disabled={busyOrderId === order.id}
                              onClick={() => setConfirmDeleteOrderId(order.id)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#3A1722] border border-[#9F2A47]/45 text-xs font-medium text-[#F4CFD9] hover:bg-[#4D1E2D] disabled:opacity-60 transition-colors whitespace-nowrap"
                            >
                              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>ডিলিট করুন</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
