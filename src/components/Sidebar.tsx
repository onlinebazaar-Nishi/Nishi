import {
  Edit3,
  Globe,
  Home,
  LogOut,
  Shield,
  UserCheck,
  X,
} from 'lucide-react';
import type { CategoryLabelMap, CustomerProfile, ProductCategory } from '../../shared/types.ts';
import { UI_COPY, type AppLang } from '../lib/i18n.ts';
import { BrandMark } from './BrandMark.tsx';

export type ActiveView =
  | 'home'
  | 'shop'
  | 'orders'
  | 'wishlist'
  | 'personal_edit'
  | 'personal_admin';

interface SidebarProps {
  activeView: ActiveView;
  selectedCategory: 'all' | ProductCategory;
  categoryCounts: Record<string, number>;
  categoryLabels?: CategoryLabelMap;
  wishlistCount: number;
  ordersCount: number;
  user: CustomerProfile | null;
  lang: AppLang;
  isOpenMobile: boolean;
  onCloseMobile: () => void;
  onNavigate: (view: ActiveView) => void;
  onSelectCategory: (cat: ProductCategory) => void;
  onChangeLang: (lang: AppLang) => void;
  onLogout: () => void;
}

export function Sidebar({
  activeView,
  user,
  lang,
  isOpenMobile,
  onCloseMobile,
  onNavigate,
  onChangeLang,
  onLogout,
}: SidebarProps) {
  const copy = UI_COPY[lang];

  const navItems: Array<{
    id: ActiveView;
    label: string;
    icon: typeof Home;
  }> = [
    { id: 'home', label: 'HOME', icon: Home },
    { id: 'personal_edit', label: 'EDITING', icon: Edit3 },
    { id: 'personal_admin', label: 'ADMIN', icon: Shield },
  ];

  const handleNav = (view: ActiveView) => {
    onNavigate(view);
    onCloseMobile();
  };

  const content = (
    <aside
      className="flex flex-col h-full w-68 bg-[var(--bg-sidebar)] border-r border-[var(--border-hairline)] text-[var(--text-primary)] transition-colors duration-200"
      aria-label={copy.menuHeading}
    >
      {/* Brand header */}
      <div className="flex items-center justify-between px-6 py-6 border-b border-[var(--border-hairline)]">
        <button
          type="button"
          onClick={() => handleNav('home')}
          className="flex items-center gap-3 text-left group"
        >
          <BrandMark className="w-11 h-11 shrink-0 shadow-md" />
          <div className="min-w-0">
            <span className="font-editorial text-2xl font-semibold tracking-wide text-[var(--text-primary)] block leading-none">
              {copy.brandName}
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden p-2 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
          aria-label={copy.closeMenuAria}
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Scrollable Navigation */}
      <div className="flex-1 overflow-y-auto px-4 py-8">
        <nav className="space-y-3">
          <p className="px-3 mb-3 text-[11px] font-medium text-[var(--text-muted)] tracking-wider">
            {copy.menuHeading}
          </p>
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNav(item.id)}
                className={`w-full flex items-center justify-between px-3 py-3.5 rounded-lg text-sm tracking-wide transition-colors duration-150 ${
                  isActive
                    ? 'bg-[#9F2A47]/20 text-[var(--text-primary)] font-semibold'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]/60'
                }`}
              >
                <span className="flex items-center gap-3 whitespace-nowrap">
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      isActive ? 'text-[var(--text-accent)]' : 'text-[var(--text-muted)]'
                    }`}
                    aria-hidden="true"
                  />
                  <span>{item.label}</span>
                </span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Bottom Menu Controls: Language (+ signed-in user) */}
      <div className="p-4 border-t border-[var(--border-hairline)] space-y-3 bg-[var(--bg-sidebar)]">
        {/* Language Toggle */}
        <div className="flex items-center justify-between gap-2 px-1">
          <span className="inline-flex items-center gap-2 text-xs text-[var(--text-secondary)]">
            <Globe className="w-3.5 h-3.5 text-[var(--text-muted)]" aria-hidden="true" />
            <span>{copy.languageLabel}</span>
          </span>
          <div className="flex items-center p-0.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-hairline)]">
            <button
              type="button"
              onClick={() => onChangeLang('bn')}
              className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                lang === 'bn'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              বাংলা
            </button>
            <button
              type="button"
              onClick={() => onChangeLang('en')}
              className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                lang === 'en'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              EN
            </button>
          </div>
        </div>

        {user && (
          <div className="flex items-center justify-between px-3 py-2.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)] mt-2">
            <div className="flex items-center gap-2.5 min-w-0 pr-2">
              {user.photoURL ? (
                <img
                  src={user.photoURL}
                  alt={user.displayAlias}
                  referrerPolicy="no-referrer"
                  className="w-7 h-7 rounded-full object-cover shrink-0 border border-[var(--border-hairline)]"
                />
              ) : (
                <UserCheck className="w-4 h-4 text-[var(--text-accent)] shrink-0" aria-hidden="true" />
              )}
              <div className="min-w-0">
                <p className="text-xs font-medium text-[var(--text-primary)] truncate">
                  {user.displayAlias}
                </p>
                <p className="text-[11px] text-[var(--text-muted)] truncate mt-0.5">
                  {user.maskedEmail}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onLogout}
              className="p-1.5 rounded-md text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] shrink-0"
              aria-label={copy.logoutAria}
              title={copy.logoutAria}
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    </aside>
  );

  return (
    <>
      <div className="hidden lg:block fixed inset-y-0 left-0 z-30 w-68">{content}</div>

      {isOpenMobile && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-sm"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full shadow-2xl">{content}</div>
        </div>
      )}
    </>
  );
}
