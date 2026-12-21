import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Heart,
  Home,
  Menu,
  Search,
  ShoppingBag,
  User,
  UserCheck,
} from 'lucide-react';
import type {
  AppConfig,
  CustomerProfile,
  Order,
  Product,
  ProductCategory,
  ProductVariant,
  StoreSettings,
} from '../shared/types.ts';
import { AgeGateModal } from './components/AgeGateModal.tsx';
import { AuthModal } from './components/AuthModal.tsx';
import { CheckoutModal, type DirectOrderItem } from './components/CheckoutModal.tsx';
import { OrdersView } from './components/OrdersView.tsx';
import { PersonalAdminView } from './components/PersonalAdminView.tsx';
import { ProductCard } from './components/ProductCard.tsx';
import { ProductDetailModal } from './components/ProductDetailModal.tsx';
import { Sidebar, type ActiveView } from './components/Sidebar.tsx';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import {
  fetchAppConfig,
  fetchOrders,
  fetchProducts,
  fetchStoreSettings,
  loginWithGoogleIdToken,
  logoutAccount,
} from './lib/api.ts';
import { auth, clearSyncedUid, syncGoogleUserProfile } from './lib/firebase.ts';
import {
  CATEGORY_ORDER,
  HERO_IMAGE,
  normalizeStoreSettings,
} from './lib/format.ts';
import { UI_COPY, type AppLang } from './lib/i18n.ts';

const AGE_GATE_KEY = 'nishi_age_gate_ok_v1';
const WISHLIST_KEY = 'nishi_wishlist_v1';
const LANG_KEY = 'nishi_lang_v1';

const DEFAULT_CONFIG: AppConfig = {
  smtpConfigured: false,
  merchantNumbers: { bkash: '', nagad: '', rocket: '' },
  freeDeliveryThreshold: 2500,
  deliveryFees: { dhaka: 60, outside_dhaka: 120 },
};

export default function App() {
  const [ageVerifiedGate, setAgeVerifiedGate] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(AGE_GATE_KEY) === 'true';
    } catch {
      return false;
    }
  });

  const [lang, setLang] = useState<AppLang>(() => {
    try {
      return window.localStorage.getItem(LANG_KEY) === 'en' ? 'en' : 'bn';
    } catch {
      return 'bn';
    }
  });

  const copy = UI_COPY[lang];

  const [products, setProducts] = useState<Product[]>([]);
  const [config, setConfig] = useState<AppConfig>(DEFAULT_CONFIG);
  const [storeSettings, setStoreSettings] = useState<StoreSettings>(() =>
    normalizeStoreSettings(null)
  );

  const [activeView, setActiveView] = useState<ActiveView>('home');
  const [selectedCategory, setSelectedCategory] = useState<'all' | ProductCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<'featured' | 'price_asc' | 'price_desc'>('featured');

  const [wishlist, setWishlist] = useState<string[]>(() => {
    try {
      const saved = window.localStorage.getItem(WISHLIST_KEY);
      return saved ? (JSON.parse(saved) as string[]) : [];
    } catch {
      return [];
    }
  });

  const [user, setUser] = useState<CustomerProfile | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [loadingOrders, setLoadingOrders] = useState(false);

  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [isAuthOpen, setIsAuthOpen] = useState(false);
  const [checkoutItem, setCheckoutItem] = useState<DirectOrderItem | null>(null);
  const [pendingOrderItem, setPendingOrderItem] = useState<DirectOrderItem | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 2600);
  };

  useEffect(() => {
    document.documentElement.classList.add('dark');
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
    try {
      window.localStorage.setItem(LANG_KEY, lang);
    } catch {
      // Ignore storage errors
    }
  }, [lang]);

  useEffect(() => {
    let active = true;
    Promise.all([fetchAppConfig(), fetchProducts(), fetchStoreSettings()])
      .then(([cfg, prods, settings]) => {
        if (!active) return;
        setConfig(cfg);
        setProducts(prods);
        if (settings) setStoreSettings(settings);
      })
      .catch(() => {
        if (active) showToast(UI_COPY[lang].loadingProducts);
      });
    return () => {
      active = false;
    };
  }, [lang]);

  useEffect(() => {
    try {
      window.localStorage.setItem(WISHLIST_KEY, JSON.stringify(wishlist));
    } catch {
      // Ignore storage errors
    }
  }, [wishlist]);

  useEffect(() => {
    if (!user) {
      setOrders([]);
      return;
    }
    setLoadingOrders(true);
    fetchOrders()
      .then((list) => setOrders(list))
      .catch(() => {
        showToast('অর্ডার ইতিহাস লোড করা যায়নি।');
      })
      .finally(() => setLoadingOrders(false));
  }, [user]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser || !fbUser.emailVerified) return;
      try {
        const idToken = await fbUser.getIdToken();
        await syncGoogleUserProfile(fbUser);
        let profile: CustomerProfile;
        try {
          const res = await loginWithGoogleIdToken(idToken);
          profile = res.user;
        } catch (apiErr) {
          if ((apiErr as { code?: string }).code !== 'STATIC_HOST') throw apiErr;
          const email = fbUser.email || '';
          const [localPart, domain = 'gmail.com'] = email.split('@');
          const masked =
            localPart.length <= 2
              ? `${localPart[0] || '*'}*@${domain}`
              : `${localPart.slice(0, 2)}${'*'.repeat(Math.min(6, localPart.length - 2))}@${domain}`;
          profile = {
            email,
            maskedEmail: masked,
            displayAlias: fbUser.displayName?.trim() || localPart || 'User',
            photoURL: fbUser.photoURL || undefined,
            authProvider: 'google',
            ageVerified: true,
            dobVerifiedAt: new Date().toISOString(),
            defaultHideNameOnPayment: true,
          };
        }
        setUser((curr) =>
          curr?.email === profile.email && curr?.displayAlias === profile.displayAlias
            ? curr
            : profile
        );
      } catch {
        // Ignore silent re-sync failure; user can sign in again interactively
      }
    });
    return () => unsubscribe();
  }, []);

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { all: products.length };
    for (const p of products) {
      counts[p.category] = (counts[p.category] || 0) + 1;
    }
    return counts;
  }, [products]);

  const filteredProducts = useMemo(() => {
    let list = products;
    if (activeView === 'wishlist') {
      list = list.filter((p) => wishlist.includes(p.id));
    } else if (activeView === 'shop' && selectedCategory !== 'all') {
      list = list.filter((p) => p.category === selectedCategory);
    }

    const q = searchQuery.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (p) =>
          p.title.toLowerCase().includes(q) ||
          p.subtitle.toLowerCase().includes(q) ||
          p.categoryLabel.toLowerCase().includes(q) ||
          p.description.toLowerCase().includes(q)
      );
    }

    const sorted = [...list];
    if (sortBy === 'price_asc') {
      sorted.sort((a, b) => a.defaultPrice - b.defaultPrice);
    } else if (sortBy === 'price_desc') {
      sorted.sort((a, b) => b.defaultPrice - a.defaultPrice);
    }
    return sorted;
  }, [products, activeView, selectedCategory, searchQuery, sortBy, wishlist]);

  const handleConfirmAgeGate = () => {
    setAgeVerifiedGate(true);
    try {
      window.localStorage.setItem(AGE_GATE_KEY, 'true');
    } catch {
      // Ignore storage errors
    }
  };

  const startDirectOrder = (product: Product, variant: ProductVariant, quantity: number) => {
    const orderPayload: DirectOrderItem = { product, variant, quantity };
    if (!user) {
      setPendingOrderItem(orderPayload);
      setIsAuthOpen(true);
      return;
    }
    setCheckoutItem(orderPayload);
  };

  const handleCardOrderNow = (product: Product) => {
    startDirectOrder(product, product.variants[0], 1);
  };

  const handleToggleWishlist = (productId: string) => {
    setWishlist((prev) => {
      const exists = prev.includes(productId);
      showToast(exists ? 'পছন্দ তালিকা থেকে সরানো হয়েছে' : 'পছন্দ তালিকায় যোগ করা হয়েছে');
      return exists ? prev.filter((id) => id !== productId) : [...prev, productId];
    });
  };

  const handleVerifiedUser = (verifiedUser: CustomerProfile) => {
    setUser(verifiedUser);
    setIsAuthOpen(false);
    showToast(
      verifiedUser.authProvider === 'google'
        ? `স্বাগতম, ${verifiedUser.displayAlias}! অ্যাকাউন্ট তৈরি হয়েছে`
        : 'Gmail OTP যাচাই সফল হয়েছে'
    );
    if (pendingOrderItem) {
      setCheckoutItem(pendingOrderItem);
      setPendingOrderItem(null);
    }
  };

  const handleLogout = async () => {
    clearSyncedUid();
    await Promise.allSettled([logoutAccount(), signOut(auth)]);
    setUser(null);
    setOrders([]);
    setCheckoutItem(null);
    showToast('নিরাপদে লগআউট সম্পন্ন হয়েছে');
  };

  const handleOrderCreated = (order: Order) => {
    setOrders((prev) => [order, ...prev]);
    showToast(`অর্ডার ${order.referenceCode} গ্রহণ করা হয়েছে`);
  };

  const normalizedSettings = normalizeStoreSettings(storeSettings);
  const categoryLabels = normalizedSettings.categoryLabels;
  const getCategoryLabel = (cat: 'all' | ProductCategory) =>
    lang === 'bn' ? categoryLabels[cat] : copy.categories[cat];
  const currentCategoryLabel = getCategoryLabel(selectedCategory);
  const footerPaymentLabels = normalizedSettings.paymentMethods
    .filter((m) => m.enabled)
    .map((m) => (lang === 'bn' ? m.label : m.english));

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] transition-colors duration-200">
      {!ageVerifiedGate && <AgeGateModal onConfirm={handleConfirmAgeGate} />}

      {/* Left Sidebar Navigation + Categories + Personal + Language */}
      <Sidebar
        activeView={activeView}
        selectedCategory={selectedCategory}
        categoryCounts={categoryCounts}
        categoryLabels={categoryLabels}
        wishlistCount={wishlist.length}
        ordersCount={orders.length}
        user={user}
        lang={lang}
        isOpenMobile={isMobileSidebarOpen}
        onCloseMobile={() => setIsMobileSidebarOpen(false)}
        onNavigate={(view) => {
          setActiveView(view);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onSelectCategory={(cat) => setSelectedCategory(cat)}
        onChangeLang={setLang}
        onLogout={handleLogout}
      />

      {/* Main Content Area — Home is completely stationary with zero scrolling */}
      <div
        className={`lg:pl-68 flex flex-col ${
          activeView === 'home' ? 'h-dvh overflow-hidden' : 'min-h-screen'
        }`}
      >
        <div className="relative flex-1 flex flex-col min-h-0">
          {/* Full-bleed Home wallpaper from very top to very bottom */}
          {activeView === 'home' && (
            <>
              <img
                src={HERO_IMAGE}
                alt={copy.brandName}
                referrerPolicy="no-referrer"
                className="absolute inset-0 w-full h-full object-cover object-center pointer-events-none"
              />
              <div
                className="absolute inset-0 bg-gradient-to-r from-[#0E0A0D]/90 via-[#0E0A0D]/68 to-[#0E0A0D]/22 pointer-events-none"
                aria-hidden="true"
              />
              <div
                className="absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-[#0E0A0D]/60 to-transparent pointer-events-none"
                aria-hidden="true"
              />
            </>
          )}

          {/* Clean Minimal Single-Row Header */}
          <header
            className={`z-20 h-16 shrink-0 px-4 sm:px-8 flex items-center justify-between gap-4 ${
              activeView === 'home'
                ? 'relative bg-transparent'
                : 'sticky top-0 bg-[var(--bg-header)] backdrop-blur-md border-b border-[var(--border-hairline)]'
            }`}
          >
            <div className="flex items-center gap-3 flex-1 max-w-md">
              <button
                type="button"
                onClick={() => setIsMobileSidebarOpen(true)}
                className={`lg:hidden p-2 rounded-lg shrink-0 ${
                  activeView === 'home'
                    ? 'text-[#F5ECE8] hover:bg-white/10'
                    : 'text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
                }`}
                aria-label={copy.openMenuAria}
              >
                <Menu className="w-5 h-5" />
              </button>

              {/* Search bar hidden ONLY on Home view; visible everywhere else */}
              {activeView !== 'home' && (
                <div className="relative w-full">
                  <Search
                    className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={copy.searchPlaceholder}
                    aria-label={copy.searchAria}
                    className="w-full pl-10 pr-4 py-2 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--text-accent)] outline-none"
                  />
                </div>
              )}
            </div>

            {/* Plain text-only PROFILE action (shows Google photo + real name once signed in) */}
            <div className="flex items-center gap-3 shrink-0">
              {user ? (
                <button
                  type="button"
                  onClick={() => setActiveView('orders')}
                  className={`inline-flex items-center gap-2 text-xs font-semibold tracking-wider transition-colors whitespace-nowrap shrink-0 ${
                    activeView === 'home'
                      ? 'text-[#F5ECE8] hover:text-[var(--text-accent)]'
                      : 'text-[var(--text-primary)] hover:text-[var(--text-accent)]'
                  }`}
                >
                  {user.photoURL ? (
                    <img
                      src={user.photoURL}
                      alt={user.displayAlias}
                      referrerPolicy="no-referrer"
                      className="w-6 h-6 rounded-full object-cover border border-[var(--text-accent)]/40 shrink-0"
                    />
                  ) : (
                    <UserCheck className="w-4 h-4 text-[var(--text-accent)]" aria-hidden="true" />
                  )}
                  <span>{user.displayAlias}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setIsAuthOpen(true)}
                  className={`text-xs font-semibold tracking-[0.14em] transition-colors whitespace-nowrap shrink-0 ${
                    activeView === 'home'
                      ? 'text-[#F5ECE8] hover:text-[var(--text-accent)]'
                      : 'text-[var(--text-primary)] hover:text-[var(--text-accent)]'
                  }`}
                >
                  {copy.accountText}
                </button>
              )}
            </div>
          </header>

          {/* Main Views */}
          <main
            className={`relative z-10 flex-1 w-full ${
              activeView === 'home'
                ? 'min-h-0 flex flex-col justify-start gap-6 sm:gap-7 overflow-y-auto px-7 sm:px-12 pt-5 sm:pt-7 pb-8'
                : 'max-w-6xl mx-auto px-4 sm:px-8 lg:px-10 pt-4 sm:pt-5 pb-6'
            }`}
          >
            {activeView === 'home' && (
              <>
                <section className="shrink-0 max-w-2xl space-y-4">
                  <h1 className="font-editorial text-4xl sm:text-5xl font-semibold text-[#F5ECE8] leading-[1.15]">
                    {lang === 'bn' ? storeSettings.heroTitle || copy.heroTitle : copy.heroTitle}
                  </h1>
                  <p className="text-sm sm:text-base text-[#E4D7D3] leading-relaxed max-w-xl">
                    {lang === 'bn'
                      ? storeSettings.heroSubtitle || copy.heroSubtitle
                      : copy.heroSubtitle}
                  </p>
                  <div className="pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedCategory('all');
                        setActiveView('shop');
                      }}
                      className="inline-flex items-center gap-2 py-3 px-6 rounded-lg bg-[#9F2A47] hover:bg-[#B83254] text-sm font-medium text-[#F5ECE8] transition-colors whitespace-nowrap"
                    >
                      <span>{lang === 'bn' ? storeSettings.heroCta || copy.heroCta : copy.heroCta}</span>
                      <ArrowRight className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                </section>

                {products[0] && (
                  <section className="shrink-0 space-y-3">
                    <h2 className="font-editorial text-3xl sm:text-4xl font-semibold text-[#F5ECE8] leading-tight">
                      {copy.featuredTitle}
                    </h2>
                    <button
                      type="button"
                      onClick={() => setSelectedProduct(products[0])}
                      aria-label={products[0].title}
                      className="group block w-full max-w-2xl aspect-[4/3] rounded-2xl overflow-hidden border border-[#F5ECE8]/18 bg-[#160F14]/60 shadow-2xl transition-transform duration-300 hover:scale-[1.01] text-left"
                    >
                      <img
                        src={products[0].image}
                        alt={products[0].title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover object-center transition-transform duration-500 group-hover:scale-[1.03]"
                      />
                    </button>
                  </section>
                )}

                <section className="shrink-0 max-w-2xl pt-2 pb-6 space-y-2 border-t border-[#F5ECE8]/12">
                  <h3 className="font-editorial text-2xl sm:text-3xl font-semibold text-[#F5ECE8] leading-snug">
                    {copy.homeMissionTitle}
                  </h3>
                  <p className="text-sm sm:text-base text-[#E4D7D3] leading-relaxed">
                    {copy.homeMissionBody}
                  </p>
                </section>
              </>
            )}

          {(activeView === 'shop' || activeView === 'wishlist') && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  {activeView === 'wishlist' && (
                    <p className="text-xs text-[var(--text-accent)] mb-1">{copy.wishlistEyebrow}</p>
                  )}
                  <h2 className="font-editorial text-3xl sm:text-4xl font-semibold text-[var(--text-primary)]">
                    {activeView === 'wishlist' ? copy.wishlistTitle : currentCategoryLabel}
                  </h2>
                </div>

                <div className="flex items-center gap-3">
                  <label
                    htmlFor="sort-select"
                    className="text-xs text-[var(--text-muted)] whitespace-nowrap"
                  >
                    {copy.sortLabel}
                  </label>
                  <select
                    id="sort-select"
                    value={sortBy}
                    onChange={(e) =>
                      setSortBy(e.target.value as 'featured' | 'price_asc' | 'price_desc')
                    }
                    className="px-3 py-2 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] outline-none focus:border-[var(--text-accent)]"
                  >
                    <option value="featured">{copy.sortFeatured}</option>
                    <option value="price_asc">{copy.sortPriceAsc}</option>
                    <option value="price_desc">{copy.sortPriceDesc}</option>
                  </select>
                </div>
              </div>

              {activeView === 'shop' && (
                <div className="flex flex-nowrap items-center gap-2 overflow-x-auto pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                  {CATEGORY_ORDER.map((catId) => {
                    const active = selectedCategory === catId;
                    return (
                      <button
                        key={catId}
                        type="button"
                        onClick={() => setSelectedCategory(catId)}
                        className={`px-4 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                          active
                            ? 'bg-[#9F2A47] text-[#F5ECE8]'
                            : 'bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
                        }`}
                      >
                        {getCategoryLabel(catId)}
                      </button>
                    );
                  })}
                </div>
              )}

              {filteredProducts.length === 0 ? (
                <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-2xl p-12 text-center space-y-2">
                  <p className="text-base font-medium text-[var(--text-primary)]">{copy.emptyTitle}</p>
                  <p className="text-sm text-[var(--text-secondary)]">
                    {activeView === 'wishlist' ? copy.emptyWishlist : copy.emptySearch}
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                  {filteredProducts.map((product) => (
                    <ProductCard
                      key={product.id}
                      product={product}
                      categoryLabel={getCategoryLabel(product.category)}
                      isWishlisted={wishlist.includes(product.id)}
                      lang={lang}
                      onSelect={setSelectedProduct}
                      onOrderNow={handleCardOrderNow}
                      onToggleWishlist={handleToggleWishlist}
                    />
                  ))}
                </div>
              )}
            </div>
          )}

          {activeView === 'orders' && (
            <OrdersView
              user={user}
              orders={orders}
              loading={loadingOrders}
              onOpenAuth={() => setIsAuthOpen(true)}
              onGoShop={() => {
                setSelectedCategory('all');
                setActiveView('shop');
              }}
            />
          )}
          {(activeView === 'personal_edit' || activeView === 'personal_admin') && (
            <PersonalAdminView
              mode={activeView === 'personal_admin' ? 'admin' : 'editing'}
              products={products}
              settings={storeSettings}
              onModeChange={(nextMode) =>
                setActiveView(nextMode === 'admin' ? 'personal_admin' : 'personal_edit')
              }
              onSettingsUpdated={setStoreSettings}
              onProductsChanged={setProducts}
              onToast={showToast}
            />
          )}
        </main>

          {/* Quiet Minimal Footer (non-Home views only) */}
          {activeView !== 'home' && footerPaymentLabels.length > 0 && (
            <footer className="mt-4 px-4 sm:px-8 lg:px-10 pt-5 pb-22 border-t border-[var(--border-hairline)] text-xs text-[var(--text-secondary)]">
              <div className="max-w-6xl mx-auto flex items-center justify-end gap-3">
                {footerPaymentLabels.map((label, idx) => (
                  <span key={`${label}-${idx}`} className="inline-flex items-center gap-3">
                    {idx > 0 && <span aria-hidden="true">·</span>}
                    <span>{label}</span>
                  </span>
                ))}
              </div>
            </footer>
          )}
        </div>
      </div>

      {/* Fixed Bottom Navigation Bar (inner views only; HOME opens inner Shop home) */}
      {activeView !== 'home' && (
        <nav
          aria-label="Bottom navigation"
          className="fixed bottom-0 left-0 right-0 lg:left-68 z-30 h-16 bg-[var(--bg-header)] backdrop-blur-md border-t border-[var(--border-hairline)] text-[var(--text-secondary)] grid grid-cols-4 items-center"
        >
          <button
            type="button"
            onClick={() => {
              setSelectedCategory('all');
              setActiveView('shop');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className={`flex flex-col items-center justify-center gap-1 h-full text-[11px] font-medium tracking-wider transition-colors ${
              activeView === 'shop'
                ? 'text-[var(--text-accent)]'
                : 'hover:text-[var(--text-primary)]'
            }`}
          >
            <Home className="w-5 h-5" aria-hidden="true" />
            <span>HOME</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveView('orders');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className={`relative flex flex-col items-center justify-center gap-1 h-full text-[11px] font-medium tracking-wider transition-colors ${
              activeView === 'orders'
                ? 'text-[var(--text-accent)]'
                : 'hover:text-[var(--text-primary)]'
            }`}
          >
            <span className="relative">
              <ShoppingBag className="w-5 h-5" aria-hidden="true" />
              {user && orders.length > 0 && (
                <span className="absolute -top-1.5 -right-2 min-w-[16px] h-4 px-1 rounded-full bg-[#9F2A47] text-[10px] leading-4 text-[#F5ECE8] font-semibold tabular-nums text-center">
                  {orders.length}
                </span>
              )}
            </span>
            <span>CART</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveView('wishlist');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className={`relative flex flex-col items-center justify-center gap-1 h-full text-[11px] font-medium tracking-wider transition-colors ${
              activeView === 'wishlist'
                ? 'text-[var(--text-accent)]'
                : 'hover:text-[var(--text-primary)]'
            }`}
          >
            <span className="relative">
              <Heart className="w-5 h-5" aria-hidden="true" />
              {wishlist.length > 0 && (
                <span className="absolute -top-1.5 -right-2 min-w-[16px] h-4 px-1 rounded-full bg-[#9F2A47] text-[10px] leading-4 text-[#F5ECE8] font-semibold tabular-nums text-center">
                  {wishlist.length}
                </span>
              )}
            </span>
            <span>FAVORITE</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (user) {
                setActiveView('orders');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              } else {
                setIsAuthOpen(true);
              }
            }}
            className={`flex flex-col items-center justify-center gap-1 h-full text-[11px] font-medium tracking-wider transition-colors ${
              isAuthOpen
                ? 'text-[var(--text-accent)]'
                : 'hover:text-[var(--text-primary)]'
            }`}
          >
            <User className="w-5 h-5" aria-hidden="true" />
            <span>ACCOUNT</span>
          </button>
        </nav>
      )}

      {/* Overlays & Modals */}
      {selectedProduct && (
        <ProductDetailModal
          product={selectedProduct}
          categoryLabel={getCategoryLabel(selectedProduct.category)}
          isWishlisted={wishlist.includes(selectedProduct.id)}
          onClose={() => setSelectedProduct(null)}
          onOrderNow={startDirectOrder}
          onToggleWishlist={handleToggleWishlist}
        />
      )}

      {isAuthOpen && (
        <AuthModal
          smtpConfigured={config.smtpConfigured}
          onClose={() => {
            setIsAuthOpen(false);
            setPendingOrderItem(null);
          }}
          onVerified={handleVerifiedUser}
        />
      )}

      {checkoutItem && user && (
        <CheckoutModal
          item={checkoutItem}
          user={user}
          config={config}
          settings={normalizedSettings}
          onClose={() => setCheckoutItem(null)}
          onOrderCreated={handleOrderCreated}
        />
      )}

      {/* Subtle Toast Feedback */}
      {toast && (
        <div
          className="fixed bottom-20 right-6 z-50 px-4 py-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--text-accent)]/30 text-sm text-[var(--text-primary)] shadow-xl"
          role="status"
          aria-live="polite"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
