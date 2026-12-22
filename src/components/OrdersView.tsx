import { useState } from 'react';
import { Download, Package, ShieldCheck } from 'lucide-react';
import type { CustomerProfile, Order } from '../../shared/types.ts';
import { downloadOrderChallan } from '../lib/challan.ts';
import {
  formatBDT,
  formatDateBn,
  formatOrderStatus,
  formatPaymentMethod,
} from '../lib/format.ts';

interface OrdersViewProps {
  user: CustomerProfile | null;
  orders: Order[];
  loading: boolean;
  storeBio?: string;
  onOpenAuth: () => void;
  onGoShop: () => void;
}

export function OrdersView({
  user,
  orders,
  loading,
  storeBio,
  onOpenAuth,
  onGoShop,
}: OrdersViewProps) {
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const handleDownload = async (order: Order) => {
    setDownloadingId(order.id);
    try {
      await downloadOrderChallan(order, storeBio);
    } finally {
      setDownloadingId(null);
    }
  };
  if (!user) {
    return (
      <section className="max-w-xl mx-auto py-16 text-center space-y-4">
        <ShieldCheck className="w-10 h-10 text-[var(--text-accent)] mx-auto" aria-hidden="true" />
        <h2 className="font-editorial text-3xl font-semibold text-[var(--text-primary)]">
          আপনার গোপনীয় অর্ডার তালিকা
        </h2>
        <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
          আপনার অর্ডারের সম্পূর্ণ গোপনীয়তা রক্ষার্থে Gmail OTP দিয়ে যাচাই করার পরেই অর্ডার ইতিহাস দেখা যাবে।
        </p>
        <button
          type="button"
          onClick={onOpenAuth}
          className="mt-2 py-2.5 px-6 rounded-lg bg-[#9F2A47] hover:bg-[#B83254] text-sm font-medium text-[#F5ECE8] transition-colors"
        >
          Gmail দিয়ে যাচাই করুন
        </button>
      </section>
    );
  }

  return (
    <section className="space-y-6">
      <div>
        <h2 className="font-editorial text-3xl font-semibold text-[var(--text-primary)]">আমার অর্ডারসমূহ</h2>
      </div>

      {loading ? (
        <div className="py-12 text-center text-sm text-[var(--text-secondary)]">অর্ডার লোড হচ্ছে...</div>
      ) : orders.length === 0 ? (
        <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-2xl p-10 text-center space-y-3">
          <Package className="w-9 h-9 text-[var(--text-muted)] mx-auto" aria-hidden="true" />
          <p className="text-base font-medium text-[var(--text-primary)]">এখনো কোনো অর্ডার নেই</p>
          <p className="text-sm text-[var(--text-secondary)]">
            আমাদের কিউরেটেড কালেকশন থেকে আপনার পছন্দের পণ্য নির্বাচন করুন।
          </p>
          <button
            type="button"
            onClick={onGoShop}
            className="mt-2 py-2.5 px-6 rounded-lg bg-[var(--bg-subtle)] hover:bg-[#9F2A47] hover:text-[#F5ECE8] text-sm font-medium text-[var(--text-primary)] transition-colors"
          >
            কালেকশন দেখুন
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {orders.map((order) => {
            const statusMeta = formatOrderStatus(order.status);
            return (
              <div
                key={order.id}
                className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-xl p-5 sm:p-6 space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-[var(--border-hairline)]">
                  <div>
                    <div className="flex items-center gap-2 text-xs text-[var(--text-muted)] mb-1">
                      <span className="font-mono text-[var(--text-primary)]">{order.referenceCode}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatDateBn(order.createdAt)}</span>
                      <span aria-hidden="true">·</span>
                      <span className={statusMeta.tone}>{statusMeta.label}</span>
                    </div>
                    <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
                      <span>{formatPaymentMethod(order.paymentMethod)}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">{order.paymentTrxId}</span>
                    </div>
                  </div>
                  <div className="text-right">
                    <span className="text-lg font-semibold text-[var(--text-accent)] tabular-nums block">
                      {formatBDT(order.total)}
                    </span>
                    <span className="text-[11px] text-[var(--text-muted)]">{order.plainPackagingLabel}</span>
                  </div>
                </div>

                <div className="space-y-2">
                  {order.items.map((item) => (
                    <div
                      key={`${order.id}-${item.productId}-${item.variantId}`}
                      className="flex items-center justify-between text-sm text-[var(--text-primary)]"
                    >
                      <span>
                        {item.title}{' '}
                        <span className="text-xs text-[var(--text-muted)]">
                          ({item.variantLabel} × {item.quantity})
                        </span>
                      </span>
                      <span className="tabular-nums text-[var(--text-secondary)]">{formatBDT(item.lineTotal)}</span>
                    </div>
                  ))}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[var(--border-hairline)]">
                  <span className={`text-xs font-medium ${statusMeta.tone}`}>
                    অবস্থা: {statusMeta.label}
                  </span>
                  <button
                    type="button"
                    disabled={downloadingId === order.id}
                    onClick={() => handleDownload(order)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#9F2A47] hover:bg-[#B83254] disabled:opacity-60 text-xs font-medium text-[#F5ECE8] transition-colors whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{downloadingId === order.id ? 'তৈরি হচ্ছে...' : 'চালান ডাউনলোড'}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
