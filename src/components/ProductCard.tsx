import { ArrowRight, Heart } from 'lucide-react';
import type { Product } from '../../shared/types.ts';
import { formatBDT } from '../lib/format.ts';
import { UI_COPY, type AppLang } from '../lib/i18n.ts';
import { useState } from 'react';

interface ProductCardProps {
  product: Product;
  categoryLabel?: string;
  isWishlisted: boolean;
  lang: AppLang;
  featuredWide?: boolean;
  onSelect: (product: Product) => void;
  onOrderNow: (product: Product) => void;
  onToggleWishlist: (productId: string) => void;
}

export function ProductCard({
  product,
  categoryLabel,
  isWishlisted,
  lang,
  featuredWide = false,
  onSelect,
  onOrderNow,
  onToggleWishlist,
}: ProductCardProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const copy = UI_COPY[lang];

  return (
    <article
      className={`group rounded-xl overflow-hidden transition-colors duration-200 ${
        featuredWide
          ? 'grid grid-cols-1 md:grid-cols-[260px_1fr] items-stretch bg-[#160F14]/88 backdrop-blur-md border border-[#F5ECE8]/15 hover:border-[#F5ECE8]/28 max-w-4xl'
          : 'flex flex-col h-full bg-[var(--bg-surface)] border border-[var(--border-hairline)] hover:border-[var(--border-strong)] hover:-translate-y-0.5'
      }`}
    >
      {/* Image Area */}
      <div
        className={`relative w-full overflow-hidden bg-[var(--bg-subtle)] ${
          featuredWide ? 'h-52 md:h-auto md:min-h-[225px]' : 'aspect-[4/3]'
        }`}
      >
        <button
          type="button"
          onClick={() => onSelect(product)}
          className="block w-full h-full text-left"
          aria-label={product.title}
        >
          {!imgFailed ? (
            <img
              src={product.image}
              alt={product.title}
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className={`w-full h-full object-cover ${
                featuredWide ? '' : 'transition-transform duration-500 group-hover:scale-[1.03]'
              }`}
            />
          ) : (
            <div className="w-full h-full bg-gradient-to-br from-[#281820] to-[#140D11] flex items-center justify-center p-6 text-center">
              <span className="font-editorial text-xl text-[#D8B898]">{product.title}</span>
            </div>
          )}
        </button>

        {/* Quiet Wishlist Toggle */}
        <button
          type="button"
          onClick={() => onToggleWishlist(product.id)}
          className={`absolute top-3 right-3 p-2 rounded-full bg-black/55 backdrop-blur-sm transition-colors ${
            isWishlisted ? 'text-[#F06B8F]' : 'text-[#F5ECE8] hover:text-white'
          }`}
          aria-label={isWishlisted ? 'পছন্দ তালিকা থেকে সরান' : 'পছন্দ তালিকায় যোগ করুন'}
        >
          <Heart className="w-4 h-4" fill={isWishlisted ? 'currentColor' : 'none'} />
        </button>
      </div>

      {/* Unboxed Clean Metadata */}
      <div className={`flex flex-col flex-1 ${featuredWide ? 'p-6 sm:p-7 justify-center' : 'p-5'}`}>
        <div className="flex items-center gap-2 text-xs text-[var(--text-muted)] mb-1.5">
          <span>{categoryLabel || copy.categories[product.category]}</span>
          {product.badge && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-[var(--text-accent)]">{product.badge}</span>
            </>
          )}
        </div>

        <button type="button" onClick={() => onSelect(product)} className="text-left mb-1.5">
          <h3
            className={`font-semibold text-[var(--text-primary)] group-hover:text-[var(--text-accent)] transition-colors ${
              featuredWide ? 'text-xl sm:text-2xl' : 'text-base line-clamp-1'
            }`}
          >
            {product.title}
          </h3>
        </button>

        <p
          className={`text-[var(--text-secondary)] leading-relaxed ${
            featuredWide ? 'text-sm line-clamp-2 mb-5 max-w-xl' : 'text-xs line-clamp-2 mb-5 flex-1'
          }`}
        >
          {featuredWide ? product.description : product.subtitle}
        </p>

        <div
          className={`flex items-center justify-between pt-4 border-t border-[var(--border-hairline)] ${
            featuredWide ? '' : 'mt-auto'
          }`}
        >
          <div>
            <span
              className={`font-semibold text-[var(--text-accent)] tabular-nums ${
                featuredWide ? 'text-2xl' : 'text-base'
              }`}
            >
              {formatBDT(product.defaultPrice)}
            </span>
            <span className="text-[11px] text-[var(--text-muted)] ml-1.5">{copy.startsFrom}</span>
          </div>

          <button
            type="button"
            onClick={() => onOrderNow(product)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#9F2A47] hover:bg-[#B83254] text-xs font-medium text-[#F5ECE8] transition-colors duration-200 whitespace-nowrap shrink-0"
          >
            <span>{copy.orderNow}</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </article>
  );
}
