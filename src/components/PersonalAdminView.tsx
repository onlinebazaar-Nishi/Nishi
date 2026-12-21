import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Edit3,
  Lock,
  LogOut,
  Plus,
  Save,
  Shield,
  Trash2,
} from 'lucide-react';
import type {
  AdminStatus,
  Order,
  OrderStatus,
  Product,
  ProductCategory,
  StoreSettings,
} from '../../shared/types.ts';
import {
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
} from '../lib/api.ts';
import { formatBDT, formatDateBn, formatOrderStatus, formatPaymentMethod } from '../lib/format.ts';

interface PersonalAdminViewProps {
  mode: 'editing' | 'admin';
  products: Product[];
  settings: StoreSettings;
  onModeChange: (mode: 'editing' | 'admin') => void;
  onSettingsUpdated: (settings: StoreSettings) => void;
  onProductsChanged: (products: Product[]) => void;
  onToast: (msg: string) => void;
}

const ORDER_STATUS_OPTIONS: Array<{ value: OrderStatus; label: string }> = [
  { value: 'pending_verification', label: 'পেমেন্ট যাচাই চলছে' },
  { value: 'confirmed', label: 'নিশ্চিত হয়েছে' },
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
  onModeChange,
  onSettingsUpdated,
  onProductsChanged,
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

  // Store hero settings form
  const [heroTitle, setHeroTitle] = useState(settings.heroTitle);
  const [heroSubtitle, setHeroSubtitle] = useState(settings.heroSubtitle);
  const [heroCta, setHeroCta] = useState(settings.heroCta);
  const [savingSettings, setSavingSettings] = useState(false);

  // New / Edit product form
  const [editingId, setEditingId] = useState<string | null>(null);
  const [prodTitle, setProdTitle] = useState('');
  const [prodSubtitle, setProdSubtitle] = useState('');
  const [prodDesc, setProdDesc] = useState('');
  const [prodCategory, setProdCategory] = useState<ProductCategory>('condoms');
  const [prodPrice, setProdPrice] = useState('500');
  const [prodBadge, setProdBadge] = useState('');
  const [prodInStock, setProdInStock] = useState(true);
  const [savingProd, setSavingProd] = useState(false);

  useEffect(() => {
    setHeroTitle(settings.heroTitle);
    setHeroSubtitle(settings.heroSubtitle);
    setHeroCta(settings.heroCta);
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
  }, []);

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

  const handleSaveHero = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      const updated = await updateAdminSettings({ heroTitle, heroSubtitle, heroCta });
      onSettingsUpdated(updated);
      onToast('হোম ব্যানার টেক্সট আপডেট হয়েছে');
    } catch (err) {
      onToast((err as Error).message);
    } finally {
      setSavingSettings(false);
    }
  };

  const resetProductForm = () => {
    setEditingId(null);
    setProdTitle('');
    setProdSubtitle('');
    setProdDesc('');
    setProdCategory('condoms');
    setProdPrice('500');
    setProdBadge('');
    setProdInStock(true);
  };

  const startEditProduct = (product: Product) => {
    setEditingId(product.id);
    setProdTitle(product.title);
    setProdSubtitle(product.subtitle);
    setProdDesc(product.description);
    setProdCategory(product.category);
    setProdPrice(String(product.defaultPrice));
    setProdBadge(product.badge || '');
    setProdInStock(product.inStock);
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProd(true);
    try {
      const payload = {
        title: prodTitle,
        subtitle: prodSubtitle,
        description: prodDesc,
        category: prodCategory,
        price: Number(prodPrice),
        badge: prodBadge,
        inStock: prodInStock,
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
    setBusyOrderId(orderId);
    try {
      const updated = await updateAdminOrderStatus(orderId, newStatus);
      setOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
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
              <select
                value={prodCategory}
                onChange={(e) => setProdCategory(e.target.value as ProductCategory)}
                className="px-3.5 py-2.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)] outline-none focus:border-[var(--text-accent)]"
              >
                {CATEGORY_OPTIONS.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={prodBadge}
                onChange={(e) => setProdBadge(e.target.value)}
                placeholder="ট্যাগ (ঐচ্ছিক, যেমন: নতুন)"
                className="px-3.5 py-2.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)] outline-none focus:border-[var(--text-accent)]"
              />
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
                disabled={savingProd}
                className="inline-flex items-center gap-1.5 py-2.5 px-5 rounded-lg bg-[#9F2A47] hover:bg-[#B83254] text-xs font-medium text-[#F5ECE8] transition-colors"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{savingProd ? 'সেভ হচ্ছে...' : editingId ? 'আপডেট করুন' : 'পণ্য যোগ করুন'}</span>
              </button>
            </div>
          </form>

          {/* Existing Products List */}
          <div className="space-y-3">
            <h3 className="text-base font-semibold text-[var(--text-primary)]">
              বিদ্যমান পণ্য ({products.length})
            </h3>
            <div className="divide-y divide-[var(--border-hairline)] bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-xl overflow-hidden">
              {products.map((product) => (
                <div
                  key={product.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <img
                      src={product.image}
                      alt={product.title}
                      className="w-12 h-12 rounded-lg object-cover shrink-0 bg-[var(--bg-subtle)]"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[var(--text-primary)] truncate">
                        {product.title}
                      </p>
                      <p className="text-xs text-[var(--text-muted)] tabular-nums">
                        {product.categoryLabel} · {formatBDT(product.defaultPrice)}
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
            <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-xl p-5 col-span-2 sm:col-span-1">
              <p className="text-xs text-[var(--text-muted)] mb-1">মোট বিক্রয়</p>
              <p className="text-2xl font-semibold text-[var(--text-accent)] tabular-nums">
                {formatBDT(totalRevenue)}
              </p>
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
