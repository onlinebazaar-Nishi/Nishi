import { useState } from 'react';
import {
  CheckCircle2,
  Copy,
  EyeOff,
  Lock,
  Minus,
  PackageCheck,
  Plus,
  ShieldCheck,
  X,
} from 'lucide-react';
import type {
  AppConfig,
  CustomerProfile,
  DeliveryZone,
  Order,
  PaymentMethod,
  Product,
  ProductVariant,
} from '../../shared/types.ts';
import { createOrder } from '../lib/api.ts';
import { formatBDT, formatPaymentMethod } from '../lib/format.ts';

export interface DirectOrderItem {
  product: Product;
  variant: ProductVariant;
  quantity: number;
}

interface CheckoutModalProps {
  item: DirectOrderItem;
  user: CustomerProfile;
  config: AppConfig;
  onClose: () => void;
  onOrderCreated: (order: Order) => void;
}

const PAYMENT_OPTIONS: Array<{
  id: PaymentMethod;
  label: string;
  english: string;
  accent: string;
  instruction: string;
}> = [
  {
    id: 'bkash',
    label: 'বিকাশ',
    english: 'bKash',
    accent: '#E2136E',
    instruction: 'bKash অ্যাপ থেকে Send Money নির্বাচন করে নিচের নম্বরে পেমেন্ট সম্পন্ন করুন।',
  },
  {
    id: 'nagad',
    label: 'নগদ',
    english: 'Nagad',
    accent: '#F6921E',
    instruction: 'Nagad অ্যাপ থেকে Send Money করুন এবং প্রাপ্ত Transaction ID নিচে দিন।',
  },
  {
    id: 'rocket',
    label: 'রকেট',
    english: 'Rocket',
    accent: '#8C3494',
    instruction: 'Rocket অ্যাপ থেকে Send Money করে আপনার TrxID ও প্রেরক নম্বর যুক্ত করুন।',
  },
];

export function CheckoutModal({
  item,
  user,
  config,
  onClose,
  onOrderCreated,
}: CheckoutModalProps) {
  const [selectedVariant, setSelectedVariant] = useState<ProductVariant>(item.variant);
  const [quantity, setQuantity] = useState<number>(item.quantity);
  const [deliveryZone, setDeliveryZone] = useState<DeliveryZone>('dhaka');
  const [recipientName, setRecipientName] = useState(user.displayAlias);
  const [recipientNameHidden, setRecipientNameHidden] = useState(true);
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [deliveryCodeWord, setDeliveryCodeWord] = useState('');
  const [courierNote, setCourierNote] = useState('কল করে বাইরে এসে রিসিভ করবো, বক্স খুলবেন না');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('bkash');
  const [hideNameOnPayment, setHideNameOnPayment] = useState(user.defaultHideNameOnPayment);
  const [paymentSenderNumber, setPaymentSenderNumber] = useState('');
  const [paymentTrxId, setPaymentTrxId] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [confirmedOrder, setConfirmedOrder] = useState<Order | null>(null);

  const subtotal = selectedVariant.price * quantity;
  const deliveryFee =
    subtotal >= config.freeDeliveryThreshold ? 0 : config.deliveryFees[deliveryZone];
  const total = subtotal + deliveryFee;

  const merchantNumber = config.merchantNumbers[paymentMethod];
  const previewRef = hideNameOnPayment
    ? 'প্রাইভেট কোড · NSH-XXXX'
    : `${recipientName || user.displayAlias} · NSH-XXXX`;

  const copyValue = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1600);
    } catch {
      // Clipboard API unavailable
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const order = await createOrder({
        items: [
          {
            productId: item.product.id,
            variantId: selectedVariant.id,
            quantity,
          },
        ],
        deliveryZone,
        recipientName,
        recipientNameHidden,
        phone,
        address,
        deliveryCodeWord,
        courierNote,
        paymentMethod,
        hideNameOnPayment,
        paymentSenderNumber,
        paymentTrxId,
      });
      setConfirmedOrder(order);
      onOrderCreated(order);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="checkout-title"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-3xl bg-[#171115] border border-[#F4E4E0]/12 rounded-2xl p-6 sm:p-8 shadow-2xl my-auto max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          className="absolute top-5 right-5 p-2 rounded-lg text-[#B8A5A8] hover:text-[#F5ECE8] hover:bg-[#251B21]"
          aria-label="বন্ধ করুন"
        >
          <X className="w-5 h-5" />
        </button>

        {confirmedOrder ? (
          <div className="py-6 text-center space-y-5">
            <div className="w-14 h-14 mx-auto rounded-full bg-[#1C2D26] border border-[#5EA88A]/35 flex items-center justify-center">
              <CheckCircle2 className="w-7 h-7 text-[#8FD4B6]" aria-hidden="true" />
            </div>
            <div>
              <p className="text-xs text-[#D8B898] mb-1">অর্ডার গ্রহণ করা হয়েছে</p>
              <h2 className="font-editorial text-3xl font-semibold text-[#F5ECE8]">
                ধন্যবাদ · {confirmedOrder.referenceCode}
              </h2>
              <p className="text-sm text-[#B8A5A8] max-w-md mx-auto mt-2">
                আপনার পেমেন্ট ট্রানজেকশন যাচাই শেষেই ১০০% আনব্র্যান্ডেড প্লেন বক্সে গোপনীয় ডেলিভারি পাঠানো হবে।
              </p>
            </div>

            <div className="max-w-md mx-auto text-left bg-[#120C10] border border-[#F4E4E0]/10 rounded-xl p-5 space-y-2.5 text-sm">
              <div className="flex justify-between">
                <span className="text-[#927E82]">রেফারেন্স কোড</span>
                <span className="text-[#F5ECE8] font-medium tabular-nums">
                  {confirmedOrder.referenceCode}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#927E82]">পেমেন্ট মাধ্যম</span>
                <span className="text-[#F5ECE8]">
                  {formatPaymentMethod(confirmedOrder.paymentMethod)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#927E82]">বিলিং পরিচয় (গোপন)</span>
                <span className="text-[#D8B898]">{confirmedOrder.paymentBillingAlias}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#927E82]">TrxID</span>
                <span className="text-[#F5ECE8] font-mono text-xs">
                  {confirmedOrder.paymentTrxId}
                </span>
              </div>
              <div className="flex justify-between pt-2.5 border-t border-[#F4E4E0]/8 font-semibold">
                <span className="text-[#F5ECE8]">মোট পরিমাণ</span>
                <span className="text-[#D8B898] tabular-nums">{formatBDT(confirmedOrder.total)}</span>
              </div>
            </div>

            <p className="text-xs text-[#927E82]">
              ডেলিভারি বক্সের বাইরে কোনো পণ্যের নাম বা দোকানের লোগো থাকবে না।
            </p>

            <button
              type="button"
              onClick={onClose}
              className="py-2.5 px-8 rounded-lg bg-[#9F2A47] hover:bg-[#B83254] text-sm font-medium text-[#F5ECE8] transition-colors"
            >
              সম্পন্ন করুন
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-6">
            <div>
              <div className="flex items-center gap-2 text-xs text-[#D8B898] mb-1.5">
                <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>যাচাইকৃত অ্যাকাউন্ট · {user.maskedEmail}</span>
              </div>
              <h2
                id="checkout-title"
                className="font-editorial text-2xl sm:text-3xl font-semibold text-[#F5ECE8]"
              >
                সরাসরি গোপনীয় অর্ডার
              </h2>
            </div>

            {/* Selected Product Instant Summary + Variant & Quantity Controls */}
            <div className="flex flex-col sm:flex-row gap-4 p-4 rounded-xl bg-[#120C10] border border-[#F4E4E0]/10">
              <img
                src={item.product.image}
                alt={item.product.title}
                referrerPolicy="no-referrer"
                className="w-full sm:w-24 h-28 sm:h-24 rounded-lg object-cover bg-[#1F171C] shrink-0"
              />
              <div className="flex-1 min-w-0 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-base font-semibold text-[#F5ECE8]">{item.product.title}</h3>
                    <p className="text-xs text-[#927E82]">{item.product.categoryLabel}</p>
                  </div>
                  <span className="text-base font-semibold text-[#D8B898] tabular-nums shrink-0">
                    {formatBDT(subtotal)}
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap gap-1.5">
                    {item.product.variants.map((variant) => {
                      const active = selectedVariant.id === variant.id;
                      return (
                        <button
                          key={variant.id}
                          type="button"
                          onClick={() => setSelectedVariant(variant)}
                          className={`px-3 py-1.5 rounded-md text-xs border transition-colors whitespace-nowrap ${
                            active
                              ? 'bg-[#9F2A47]/25 border-[#B83254] text-[#F5ECE8]'
                              : 'bg-[#171115] border-[#F4E4E0]/10 text-[#B8A5A8] hover:text-[#F5ECE8]'
                          }`}
                        >
                          {variant.label} · {formatBDT(variant.price)}
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex items-center border border-[#F4E4E0]/12 rounded-lg bg-[#171115]">
                    <button
                      type="button"
                      onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                      className="p-1.5 text-[#B8A5A8] hover:text-[#F5ECE8]"
                      aria-label="পরিমাণ কমান"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <span className="w-7 text-center text-xs tabular-nums text-[#F5ECE8] font-medium">
                      {quantity}
                    </span>
                    <button
                      type="button"
                      onClick={() => setQuantity((q) => Math.min(10, q + 1))}
                      className="p-1.5 text-[#B8A5A8] hover:text-[#F5ECE8]"
                      aria-label="পরিমাণ বাড়ান"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Section 1: Discreet Home Delivery */}
            <div className="space-y-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#F5ECE8] pb-2 border-b border-[#F4E4E0]/8">
                <PackageCheck className="w-4 h-4 text-[#D8B898]" aria-hidden="true" />
                <span>১. গোপনীয় হোম ডেলিভারি তথ্য</span>
              </div>

              <label className="flex items-center justify-between gap-4 p-3.5 rounded-xl bg-[#120C10] border border-[#F4E4E0]/10 cursor-pointer">
                <div>
                  <span className="text-sm font-medium text-[#F5ECE8] block">
                    পার্সেলে আসল নামের পরিবর্তে কোড/অ্যালিয়াস ব্যবহার করুন
                  </span>
                  <span className="text-xs text-[#927E82]">
                    কুরিয়ারের লেবেলে আপনার নামের বদলে "{user.displayAlias}" লেখা থাকবে
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={recipientNameHidden}
                  onChange={(e) => setRecipientNameHidden(e.target.checked)}
                  className="accent-[#9F2A47] w-4 h-4 shrink-0"
                />
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {!recipientNameHidden && (
                  <div className="space-y-1.5">
                    <label htmlFor="chk-name" className="block text-xs text-[#B8A5A8]">
                      প্রাপকের নাম
                    </label>
                    <input
                      id="chk-name"
                      type="text"
                      required={!recipientNameHidden}
                      value={recipientName}
                      onChange={(e) => setRecipientName(e.target.value)}
                      placeholder="আপনার নাম"
                      className="w-full px-3.5 py-2.5 rounded-lg bg-[#0E0A0D] border border-[#F4E4E0]/12 text-sm text-[#F5ECE8] outline-none focus:border-[#D8B898]"
                    />
                  </div>
                )}

                <div className={`space-y-1.5 ${recipientNameHidden ? 'sm:col-span-2' : ''}`}>
                  <label htmlFor="chk-phone" className="block text-xs text-[#B8A5A8]">
                    মোবাইল নম্বর (শুধু ডেলিভারি কল দেওয়ার জন্য)
                  </label>
                  <input
                    id="chk-phone"
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="017XXXXXXXX"
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#0E0A0D] border border-[#F4E4E0]/12 text-sm text-[#F5ECE8] tabular-nums outline-none focus:border-[#D8B898]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setDeliveryZone('dhaka')}
                  className={`py-2.5 px-4 rounded-lg border text-xs font-medium transition-colors ${
                    deliveryZone === 'dhaka'
                      ? 'bg-[#9F2A47]/20 border-[#B83254] text-[#F5ECE8]'
                      : 'bg-[#120C10] border-[#F4E4E0]/10 text-[#B8A5A8]'
                  }`}
                >
                  ঢাকার ভেতরে (
                  {subtotal >= config.freeDeliveryThreshold
                    ? 'ফ্রি'
                    : formatBDT(config.deliveryFees.dhaka)}
                  )
                </button>
                <button
                  type="button"
                  onClick={() => setDeliveryZone('outside_dhaka')}
                  className={`py-2.5 px-4 rounded-lg border text-xs font-medium transition-colors ${
                    deliveryZone === 'outside_dhaka'
                      ? 'bg-[#9F2A47]/20 border-[#B83254] text-[#F5ECE8]'
                      : 'bg-[#120C10] border-[#F4E4E0]/10 text-[#B8A5A8]'
                  }`}
                >
                  ঢাকার বাইরে (
                  {subtotal >= config.freeDeliveryThreshold
                    ? 'ফ্রি'
                    : formatBDT(config.deliveryFees.outside_dhaka)}
                  )
                </button>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="chk-address" className="block text-xs text-[#B8A5A8]">
                  পূর্ণাঙ্গ ডেলিভারি ঠিকানা
                </label>
                <textarea
                  id="chk-address"
                  required
                  rows={2}
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="বাসা/ফ্ল্যাট নং, রোড, এলাকা, থানা, জেলা"
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#0E0A0D] border border-[#F4E4E0]/12 text-sm text-[#F5ECE8] outline-none focus:border-[#D8B898] resize-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label htmlFor="chk-code" className="block text-xs text-[#B8A5A8]">
                    ডেলিভারি সিক্রেট কোডওয়ার্ড (ঐচ্ছিক)
                  </label>
                  <input
                    id="chk-code"
                    type="text"
                    value={deliveryCodeWord}
                    onChange={(e) => setDeliveryCodeWord(e.target.value)}
                    placeholder="যেমন: রাতের বাতাস"
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#0E0A0D] border border-[#F4E4E0]/12 text-sm text-[#F5ECE8] outline-none focus:border-[#D8B898]"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="chk-note" className="block text-xs text-[#B8A5A8]">
                    কুরিয়ারের জন্য নির্দেশনা
                  </label>
                  <input
                    id="chk-note"
                    type="text"
                    value={courierNote}
                    onChange={(e) => setCourierNote(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#0E0A0D] border border-[#F4E4E0]/12 text-sm text-[#F5ECE8] outline-none focus:border-[#D8B898]"
                  />
                </div>
              </div>
            </div>

            {/* Section 2: Payment Gateway (bKash / Nagad / Rocket) + Hide Name */}
            <div className="space-y-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#F5ECE8] pb-2 border-b border-[#F4E4E0]/8">
                <Lock className="w-4 h-4 text-[#D8B898]" aria-hidden="true" />
                <span>২. পেমেন্ট নির্বাচন (বিকাশ, নগদ ও রকেট)</span>
              </div>

              <label className="flex items-center justify-between gap-4 p-4 rounded-xl bg-[#1E1319] border border-[#9F2A47]/40 cursor-pointer">
                <div className="flex items-start gap-3">
                  <EyeOff className="w-4 h-4 text-[#D8B898] shrink-0 mt-0.5" aria-hidden="true" />
                  <div>
                    <span className="text-sm font-medium text-[#F5ECE8] block">
                      পেমেন্ট গেটওয়েতে আমার নাম হাইড রাখুন
                    </span>
                    <span className="text-xs text-[#B8A5A8] block mt-0.5">
                      বিলিং ও রসিদে আপনার নামের বদলে দেখাবে:{' '}
                      <span className="text-[#D8B898]">{previewRef}</span>
                    </span>
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={hideNameOnPayment}
                  onChange={(e) => setHideNameOnPayment(e.target.checked)}
                  className="accent-[#9F2A47] w-4 h-4 shrink-0"
                />
              </label>

              <div className="grid grid-cols-3 gap-3">
                {PAYMENT_OPTIONS.map((opt) => {
                  const active = paymentMethod === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setPaymentMethod(opt.id)}
                      className={`py-3 px-3 rounded-xl border text-center transition-colors ${
                        active
                          ? 'bg-[#241920] border-[#D8B898]/70 text-[#F5ECE8]'
                          : 'bg-[#120C10] border-[#F4E4E0]/10 text-[#B8A5A8] hover:text-[#F5ECE8]'
                      }`}
                    >
                      <span
                        className="block w-8 h-0.5 mx-auto mb-2 rounded-full"
                        style={{ backgroundColor: opt.accent }}
                        aria-hidden="true"
                      />
                      <span className="text-sm font-semibold">{opt.label}</span>
                      <span className="block text-[11px] text-[#927E82] mt-0.5">{opt.english}</span>
                    </button>
                  );
                })}
              </div>

              <div className="p-4 rounded-xl bg-[#120C10] border border-[#F4E4E0]/10 space-y-2.5 text-xs text-[#E4D7D3]">
                <p className="text-[#B8A5A8]">
                  {PAYMENT_OPTIONS.find((p) => p.id === paymentMethod)?.instruction}
                </p>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div>
                    <span className="text-[#927E82]">
                      স্টোর {formatPaymentMethod(paymentMethod)} নম্বর:{' '}
                    </span>
                    {merchantNumber ? (
                      <span className="font-mono text-sm text-[#D8B898] font-semibold">
                        {merchantNumber}
                      </span>
                    ) : (
                      <span className="text-[#D8B898]">
                        স্টোর ওনার Secrets-এ নম্বর সেট করবেন
                      </span>
                    )}
                  </div>
                  {merchantNumber && (
                    <button
                      type="button"
                      onClick={() => copyValue('num', merchantNumber)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#1F171C] text-[#E4D7D3] hover:text-[#F5ECE8]"
                    >
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{copiedKey === 'num' ? 'কপি হয়েছে' : 'কপি'}</span>
                    </button>
                  )}
                </div>
                <div>
                  <span className="text-[#927E82]">প্রদেয় পরিমাণ: </span>
                  <span className="text-sm font-semibold text-[#F5ECE8] tabular-nums">
                    {formatBDT(total)}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label htmlFor="chk-sender" className="block text-xs text-[#B8A5A8]">
                    যে নম্বর থেকে টাকা পাঠিয়েছেন
                  </label>
                  <input
                    id="chk-sender"
                    type="tel"
                    required
                    value={paymentSenderNumber}
                    onChange={(e) => setPaymentSenderNumber(e.target.value)}
                    placeholder="01XXXXXXXXX"
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#0E0A0D] border border-[#F4E4E0]/12 text-sm text-[#F5ECE8] tabular-nums outline-none focus:border-[#D8B898]"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="chk-trx" className="block text-xs text-[#B8A5A8]">
                    Transaction ID (TrxID)
                  </label>
                  <input
                    id="chk-trx"
                    type="text"
                    required
                    value={paymentTrxId}
                    onChange={(e) => setPaymentTrxId(e.target.value.toUpperCase())}
                    placeholder="যেমন: BH84K92LP1"
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#0E0A0D] border border-[#F4E4E0]/12 text-sm text-[#F5ECE8] font-mono outline-none focus:border-[#D8B898]"
                  />
                </div>
              </div>
            </div>

            {/* Order Summary Bar */}
            <div className="p-4 rounded-xl bg-[#120C10] border border-[#F4E4E0]/8 space-y-2 text-sm">
              <div className="flex justify-between text-[#B8A5A8]">
                <span>পণ্য মূল্য ({quantity} টি)</span>
                <span className="tabular-nums">{formatBDT(subtotal)}</span>
              </div>
              <div className="flex justify-between text-[#B8A5A8]">
                <span>গোপনীয় ডেলিভারি চার্জ</span>
                <span className="tabular-nums">
                  {deliveryFee === 0 ? 'ফ্রি' : formatBDT(deliveryFee)}
                </span>
              </div>
              <div className="flex justify-between pt-2 border-t border-[#F4E4E0]/8 text-base font-semibold text-[#F5ECE8]">
                <span>সর্বমোট</span>
                <span className="text-[#D8B898] tabular-nums">{formatBDT(total)}</span>
              </div>
            </div>

            {error && (
              <div className="p-3 rounded-lg bg-[#3A1722] border border-[#9F2A47]/50 text-xs text-[#F4CFD9]">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3.5 px-6 rounded-lg bg-[#9F2A47] hover:bg-[#B83254] disabled:opacity-60 text-sm font-medium text-[#F5ECE8] transition-colors"
            >
              {submitting
                ? 'অর্ডার নিশ্চিত হচ্ছে...'
                : `গোপনীয় অর্ডার নিশ্চিত করুন · ${formatBDT(total)}`}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
