import { useState } from 'react';
import type { Product } from '../../shared/types.ts';
import { formatBDT } from '../lib/format.ts';
import type { AppLang } from '../lib/i18n.ts';
import { useResolvedMedia } from '../lib/mediaStore.ts';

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
  onSelect,
}: ProductCardProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const resolvedImage = useResolvedMedia(product.image);

  return (
    <article className="group flex flex-col rounded-lg sm:rounded-xl overflow-hidden bg-[var(--bg-surface)] border border-[var(--border-hairline)] hover:border-[var(--border-strong)] transition-colors duration-200">
      <button
        type="button"
        onClick={() => onSelect(product)}
        aria-label={product.title}
        className="flex flex-col w-full text-center"
      >
        <div className="relative w-full aspect-square overflow-hidden bg-[var(--bg-subtle)]">
          {!imgFailed && resolvedImage ? (
            <img
              src={resolvedImage}
              alt={product.title}
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="w-full h-full object-cover object-center transition-transform duration-300 group-hover:scale-[1.04]"
            />
          ) : (
            <div className="w-full h-full bg-gradient-to-br from-[#281820] to-[#140D11] flex items-center justify-center p-2 text-center">
              <span className="text-[10px] sm:text-xs text-[#D8B898] line-clamp-2">
                {product.title}
              </span>
            </div>
          )}
        </div>

        <div className="py-2.5 sm:py-3 px-1">
          <span className="text-xs sm:text-sm font-semibold text-[var(--text-accent)] tabular-nums">
            {formatBDT(product.defaultPrice)}
          </span>
        </div>
      </button>
    </article>
  );
}
