import { ShieldCheck } from 'lucide-react';
import { BrandMark } from './BrandMark.tsx';

interface AgeGateModalProps {
  onConfirm: () => void;
}

export function AgeGateModal({ onConfirm }: AgeGateModalProps) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#080507]/95 backdrop-blur-md p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="age-gate-title"
    >
      <div className="w-full max-w-md bg-[#171115] border border-[#F4E4E0]/12 rounded-2xl p-8 text-center shadow-2xl">
        <div className="flex justify-center mb-5">
          <BrandMark className="w-20 h-20 shadow-xl" />
        </div>

        <p className="text-xs tracking-[0.18em] text-[#D8B898] mb-2">১৮+ প্রাইভেট স্পেস</p>
        <h1
          id="age-gate-title"
          className="font-editorial text-3xl font-semibold text-[#F5ECE8] mb-3"
        >
          NISHI বুটিকে স্বাগতম
        </h1>
        <p className="text-sm leading-relaxed text-[#B8A5A8] mb-6">
          এই ওয়েবসাইটটি শুধুমাত্র ১৮ বছর বা তার বেশি বয়সী প্রাপ্তবয়স্কদের জন্য। আমাদের প্রতিটি ডেলিভারি ও পেমেন্ট সম্পূর্ণ গোপনীয় রাখা হয়।
        </p>

        <div className="flex items-center justify-center gap-2 text-xs text-[#B8A5A8] mb-7">
          <ShieldCheck className="w-4 h-4 text-[#D8B898] shrink-0" aria-hidden="true" />
          <span>অর্ডার করার সময় Gmail OTP দিয়ে বয়স যাচাই সম্পন্ন করতে হবে</span>
        </div>

        <div className="flex flex-col gap-3">
          <button
            type="button"
            onClick={onConfirm}
            className="w-full py-3 px-6 rounded-lg bg-[#9F2A47] hover:bg-[#B83254] text-[#F5ECE8] font-medium text-sm transition-colors duration-200 whitespace-nowrap"
          >
            হ্যাঁ, আমার বয়স ১৮ বা তার বেশি
          </button>
          <a
            href="https://www.google.com"
            rel="noreferrer noopener"
            className="w-full py-2.5 px-6 rounded-lg text-[#B8A5A8] hover:text-[#F5ECE8] hover:bg-[#23191F] text-sm transition-colors duration-200"
          >
            আমার বয়স ১৮ এর কম (প্রস্থান করুন)
          </a>
        </div>
      </div>
    </div>
  );
}
