import { useState } from 'react';
import { Check, Heart, Image as ImageIcon, Minus, PackageCheck, Plus, ShieldCheck, Video, X } from 'lucide-react';
import type { Product, ProductVariant } from '../../shared/types.ts';
import { formatBDT } from '../lib/format.ts';
import { useResolvedMedia } from '../lib/mediaStore.ts';

interface ProductDetailModalProps {
  product: Product;
  categoryLabel?: string;
  isWishlisted: boolean;
  onClose: () => void;
  onOrderNow: (product: Product, variant: ProductVariant, quantity: number) => void;
  onToggleWishlist: (productId: string) => void;
}

export function ProductDetailModal({
  product,
  categoryLabel,
  isWishlisted,
  onClose,
  onOrderNow,
  onToggleWishlist,
}: ProductDetailModalProps) {
  const [selectedVariant, setSelectedVariant] = useState<ProductVariant>(product.variants[0]);
  const [quantity, setQuantity] = useState(1);
  const [imgFailed, setImgFailed] = useState(false);
  const [mediaTab, setMediaTab] = useState<'image' | 'video'>('image');
  const resolvedImage = useResolvedMedia(product.image);
  const resolvedVideo = useResolvedMedia(product.video);
  const hasVideo = Boolean(product.video);

  const handleOrder = () => {
    onOrderNow(product, selectedVariant, quantity);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4 sm:p-6 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pdp-title"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-4xl bg-[#171115] border border-[#F4E4E0]/12 rounded-2xl overflow-hidden shadow-2xl grid grid-cols-1 md:grid-cols-2 my-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 right-4 z-20 p-2 rounded-full bg-[#0E0A0D]/80 text-[#E4D7D3] hover:text-[#F5ECE8] hover:bg-[#261B22] transition-colors"
          aria-label="বন্ধ করুন"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Image / Video Column */}
        <div className="relative bg-[#1F171C] flex flex-col min-h-[280px] md:min-h-[460px]">
          <div className="flex-1 flex items-center justify-center overflow-hidden bg-black/40">
            {mediaTab === 'video' && hasVideo && resolvedVideo ? (
              <video
                src={resolvedVideo}
                controls
                playsInline
                preload="metadata"
                className="w-full h-full max-h-[480px] object-contain bg-black"
              />
            ) : !imgFailed && resolvedImage ? (
              <img
                src={resolvedImage}
                alt={product.title}
                referrerPolicy="no-referrer"
                onError={() => setImgFailed(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full bg-gradient-to-br from-[#2B1A22] to-[#120C10] flex items-center justify-center p-8 text-center">
                <span className="font-editorial text-2xl text-[#D8B898]">{product.title}</span>
              </div>
            )}
          </div>

          {hasVideo && (
            <div className="flex items-center justify-center gap-2 p-3 bg-[#120C10]/90 border-t border-[#F4E4E0]/10">
              <button
                type="button"
                onClick={() => setMediaTab('image')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  mediaTab === 'image'
                    ? 'bg-[#9F2A47] text-[#F5ECE8]'
                    : 'bg-[#1F171C] text-[#B8A5A8] hover:text-[#F5ECE8]'
                }`}
              >
                <ImageIcon className="w-3.5 h-3.5" aria-hidden="true" />
                <span>ছবি</span>
              </button>
              <button
                type="button"
                onClick={() => setMediaTab('video')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  mediaTab === 'video'
                    ? 'bg-[#9F2A47] text-[#F5ECE8]'
                    : 'bg-[#1F171C] text-[#B8A5A8] hover:text-[#F5ECE8]'
                }`}
              >
                <Video className="w-3.5 h-3.5" aria-hidden="true" />
                <span>ভিডিও</span>
              </button>
            </div>
          )}
        </div>

        {/* Contiguous Purchase Module */}
        <div className="p-6 sm:p-8 flex flex-col max-h-[82vh] overflow-y-auto">
          <div className="flex items-center gap-2 text-xs text-[#927E82] mb-2">
            <span>{categoryLabel || product.categoryLabel}</span>
            <span aria-hidden="true">·</span>
            <span>{product.materialNote}</span>
          </div>

          <h2 id="pdp-title" className="font-editorial text-2xl sm:text-3xl font-semibold text-[#F5ECE8] mb-2">
            {product.title}
          </h2>
          <p className="text-sm text-[#B8A5A8] mb-4">{product.subtitle}</p>

          <div className="text-2xl font-semibold text-[#D8B898] tabular-nums mb-5">
            {formatBDT(selectedVariant.price)}
          </div>

          <p className="text-sm leading-relaxed text-[#E4D7D3] mb-5">
            {product.description}
          </p>

          {/* Variant selector */}
          <div className="mb-5">
            <p className="text-xs font-medium text-[#B8A5A8] mb-2.5">সাইজ / প্যাক নির্বাচন করুন</p>
            <div className="flex flex-wrap gap-2">
              {product.variants.map((variant) => {
                const active = selectedVariant.id === variant.id;
                return (
                  <button
                    key={variant.id}
                    type="button"
                    onClick={() => setSelectedVariant(variant)}
                    className={`px-4 py-2 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[#9F2A47]/25 border-[#B83254] text-[#F5ECE8]'
                        : 'bg-[#120C10] border-[#F4E4E0]/10 text-[#B8A5A8] hover:text-[#F5ECE8] hover:border-[#F4E4E0]/25'
                    }`}
                  >
                    {variant.label} · {formatBDT(variant.price)}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Quantity & Primary CTA */}
          <div className="flex items-center gap-3 mb-6">
            <div className="flex items-center border border-[#F4E4E0]/12 rounded-lg bg-[#120C10]">
              <button
                type="button"
                onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                className="p-2.5 text-[#B8A5A8] hover:text-[#F5ECE8]"
                aria-label="পরিমাণ কমান"
              >
                <Minus className="w-4 h-4" />
              </button>
              <span className="w-9 text-center text-sm tabular-nums text-[#F5ECE8] font-medium">
                {quantity}
              </span>
              <button
                type="button"
                onClick={() => setQuantity((q) => Math.min(10, q + 1))}
                className="p-2.5 text-[#B8A5A8] hover:text-[#F5ECE8]"
                aria-label="পরিমাণ বাড়ান"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={handleOrder}
              className="flex-1 py-2.5 px-5 rounded-lg bg-[#9F2A47] hover:bg-[#B83254] text-sm font-medium text-[#F5ECE8] transition-colors whitespace-nowrap"
            >
              এখনই অর্ডার করুন · {formatBDT(selectedVariant.price * quantity)}
            </button>

            <button
              type="button"
              onClick={() => onToggleWishlist(product.id)}
              className={`p-2.5 rounded-lg border border-[#F4E4E0]/12 bg-[#120C10] transition-colors ${
                isWishlisted ? 'text-[#D15374]' : 'text-[#B8A5A8] hover:text-[#F5ECE8]'
              }`}
              aria-label="পছন্দ তালিকায় রাখুন"
            >
              <Heart className="w-5 h-5" fill={isWishlisted ? 'currentColor' : 'none'} />
            </button>
          </div>

          {/* Highlights */}
          <div className="pt-5 border-t border-[#F4E4E0]/8 space-y-2 mb-5">
            {product.highlights.map((item) => (
              <div key={item} className="flex items-start gap-2.5 text-xs text-[#E4D7D3]">
                <Check className="w-3.5 h-3.5 text-[#D8B898] shrink-0 mt-0.5" aria-hidden="true" />
                <span>{item}</span>
              </div>
            ))}
          </div>

          {/* Discreet & Safety Notice */}
          <div className="space-y-2 text-xs text-[#B8A5A8] bg-[#120C10] rounded-xl p-4 border border-[#F4E4E0]/8">
            <div className="flex items-start gap-2">
              <PackageCheck className="w-4 h-4 text-[#D8B898] shrink-0 mt-0.5" aria-hidden="true" />
              <span>বাইরের প্যাকেটে কোনো লোগো বা পণ্যের নাম লেখা থাকবে না।</span>
            </div>
            <div className="flex items-start gap-2">
              <ShieldCheck className="w-4 h-4 text-[#D8B898] shrink-0 mt-0.5" aria-hidden="true" />
              <span>{product.safetyNote}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
