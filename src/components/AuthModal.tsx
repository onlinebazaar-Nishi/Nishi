import { useEffect, useState } from 'react';
import { signInWithPopup } from 'firebase/auth';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Mail,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { CustomerProfile } from '../../shared/types.ts';
import { loginWithGoogleIdToken, requestGmailOtp, verifyGmailOtp } from '../lib/api.ts';
import { auth, googleProvider, syncGoogleUserProfile } from '../lib/firebase.ts';

interface AuthModalProps {
  smtpConfigured: boolean;
  onClose: () => void;
  onVerified: (user: CustomerProfile) => void;
}

function GoogleGlyph() {
  return (
    <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.3 0 6.08-1.09 8.1-2.96l-3.88-3.05c-1.1.74-2.51 1.18-4.22 1.18-3.24 0-6-2.19-6.98-5.14H1.01v3.14C3.05 21.21 7.24 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.02 14.03a7.17 7.17 0 0 1 0-4.06V6.83H1.01a11.98 11.98 0 0 0 0 10.34l4.01-3.14Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.83c1.8 0 3.41.62 4.68 1.83l3.51-3.51C18.07 1.19 15.3 0 12 0 7.24 0 3.05 2.79 1.01 6.83l4.01 3.14C6 7.02 8.76 4.83 12 4.83Z"
      />
    </svg>
  );
}

export function AuthModal({ smtpConfigured, onClose, onVerified }: AuthModalProps) {
  const [step, setStep] = useState<'main' | 'otp'>('main');
  const [showOtpForm, setShowOtpForm] = useState(false);

  const [googleBusy, setGoogleBusy] = useState(false);
  const [email, setEmail] = useState('');
  const [dob, setDob] = useState('1998-01-01');
  const [ageConfirmed, setAgeConfirmed] = useState(false);
  const [otp, setOtp] = useState('');
  const [maskedEmail, setMaskedEmail] = useState('');
  const [cooldown, setCooldown] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [smtpNotice, setSmtpNotice] = useState(false);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  const handleGoogleSignIn = async () => {
    setError(null);
    setSmtpNotice(false);
    setGoogleBusy(true);
    try {
      // Must be called directly from the user click so browsers show the Gmail chooser
      const credential = await signInWithPopup(auth, googleProvider);
      const idToken = await credential.user.getIdToken();
      let profile: CustomerProfile;
      try {
        const result = await loginWithGoogleIdToken(idToken);
        profile = result.user;
      } catch (apiErr) {
        if ((apiErr as { code?: string }).code !== 'STATIC_HOST') throw apiErr;
        const email = credential.user.email || '';
        const [localPart, domain = 'gmail.com'] = email.split('@');
        const masked =
          localPart.length <= 2
            ? `${localPart[0] || '*'}*@${domain}`
            : `${localPart.slice(0, 2)}${'*'.repeat(Math.min(6, localPart.length - 2))}@${domain}`;
        profile = {
          email,
          maskedEmail: masked,
          displayAlias: credential.user.displayName?.trim() || localPart || 'User',
          photoURL: credential.user.photoURL || undefined,
          authProvider: 'google',
          ageVerified: true,
          dobVerifiedAt: new Date().toISOString(),
          defaultHideNameOnPayment: true,
        };
      }
      await syncGoogleUserProfile(credential.user);
      onVerified(profile);
    } catch (err) {
      const fbErr = err as Error & { code?: string };
      if (fbErr.code === 'auth/popup-closed-by-user' || fbErr.code === 'auth/cancelled-popup-request') {
        // User dismissed the Gmail chooser cleanly
        setError(null);
      } else if (fbErr.code === 'auth/popup-blocked') {
        setError('ব্রাউজার পপআপ ব্লক করেছে। পপআপ অনুমতি দিয়ে আবার Google বাটনে ট্যাপ করুন।');
      } else {
        setError(fbErr.message || 'Google দিয়ে সাইন-ইন সম্পন্ন করা যায়নি। আবার চেষ্টা করুন।');
      }
    } finally {
      setGoogleBusy(false);
    }
  };

  const handleRequestOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSmtpNotice(false);

    const trimmed = email.trim().toLowerCase();
    if (!/^[a-z0-9._%+-]+@gmail\.com$/.test(trimmed)) {
      setError('গোপনীয়তার জন্য শুধুমাত্র একটি বৈধ @gmail.com ঠিকানা ব্যবহার করুন।');
      return;
    }

    if (!ageConfirmed) {
      setError('অনুগ্রহ করে নিশ্চিত করুন যে আপনার বয়স ১৮ বছর বা তার বেশি।');
      return;
    }

    setLoading(true);
    try {
      const res = await requestGmailOtp({ email: trimmed, dob, ageConfirmed });
      setMaskedEmail(res.maskedEmail);
      setCooldown(res.cooldownSeconds);
      setStep('otp');
    } catch (err) {
      const typed = err as Error & { code?: string };
      if (typed.code === 'SMTP_NOT_CONFIGURED' || typed.code === 'SMTP_AUTH_FAILED') {
        setSmtpNotice(true);
      }
      setError(typed.message);
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanOtp = otp.replace(/\D/g, '').slice(0, 6);
    if (cleanOtp.length !== 6) {
      setError('আপনার Gmail ইনবক্সে আসা ৬-অঙ্কের OTP কোডটি লিখুন।');
      return;
    }

    setLoading(true);
    try {
      const result = await verifyGmailOtp({
        email: email.trim().toLowerCase(),
        otp: cleanOtp,
      });
      onVerified(result.user);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const handleResend = async () => {
    if (cooldown > 0 || loading) return;
    setError(null);
    setLoading(true);
    try {
      const res = await requestGmailOtp({
        email: email.trim().toLowerCase(),
        dob,
        ageConfirmed: true,
      });
      setCooldown(res.cooldownSeconds);
      setOtp('');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-md bg-[#171115] border border-[#F4E4E0]/12 rounded-2xl p-6 sm:p-8 shadow-2xl max-h-[92vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 right-4 p-2 rounded-lg text-[#B8A5A8] hover:text-[#F5ECE8] hover:bg-[#251B21]"
          aria-label="বন্ধ করুন"
        >
          <X className="w-5 h-5" />
        </button>

        {step === 'main' ? (
          <div className="space-y-5">
            <div>
              <div className="flex items-center gap-2 text-xs text-[#D8B898] mb-2">
                <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>সাইন আপ / লগইন · ১৮+ গোপনীয় অ্যাকাউন্ট</span>
              </div>
              <h2
                id="auth-modal-title"
                className="font-editorial text-2xl sm:text-3xl font-semibold text-[#F5ECE8]"
              >
                আপনার Gmail দিয়ে প্রবেশ করুন
              </h2>
              <p className="text-xs text-[#B8A5A8] leading-relaxed mt-2">
                নিচের বাটনে ট্যাপ করলেই আপনার ফোনে থাকা সব Gmail অ্যাকাউন্ট দেখা যাবে। যেকোনো একটি নির্বাচন করলেই সেই Gmail-এর নামসহ অটো অ্যাকাউন্ট তৈরি হয়ে যাবে।
              </p>
            </div>

            {error && !showOtpForm && (
              <div className="p-3 rounded-lg bg-[#3A1722] border border-[#9F2A47]/50 text-xs text-[#F4CFD9] leading-relaxed">
                {error}
              </div>
            )}

            {/* Primary One-Tap Google / Gmail Account Chooser */}
            <button
              type="button"
              onClick={handleGoogleSignIn}
              disabled={googleBusy}
              className="w-full py-3.5 px-5 rounded-xl bg-[#F5ECE8] hover:bg-white disabled:opacity-70 text-[#171115] font-semibold text-sm flex items-center justify-center gap-3 transition-colors shadow-md"
            >
              <GoogleGlyph />
              <span>
                {googleBusy ? 'Gmail অ্যাকাউন্ট যাচাই হচ্ছে...' : 'ফোনের Gmail দিয়ে সাইন আপ / লগইন'}
              </span>
            </button>

            {/* Optional Secondary OTP Accordion */}
            <div className="pt-3 border-t border-[#F4E4E0]/10">
              <button
                type="button"
                onClick={() => {
                  setShowOtpForm((prev) => !prev);
                  setError(null);
                  setSmtpNotice(false);
                }}
                className="w-full flex items-center justify-between text-xs text-[#B8A5A8] hover:text-[#F5ECE8] py-1 transition-colors"
              >
                <span>অথবা Gmail OTP কোড দিয়ে যাচাই করুন</span>
                {showOtpForm ? (
                  <ChevronUp className="w-4 h-4 shrink-0" />
                ) : (
                  <ChevronDown className="w-4 h-4 shrink-0" />
                )}
              </button>

              {showOtpForm && (
                <form onSubmit={handleRequestOtp} className="space-y-4 pt-4">
                  {!smtpConfigured && (
                    <div className="p-3 rounded-xl bg-[#2A1C19] border border-[#D8B898]/25 text-xs text-[#EED9C4] leading-relaxed flex gap-2.5">
                      <AlertCircle className="w-4 h-4 text-[#D8B898] shrink-0 mt-0.5" aria-hidden="true" />
                      <p>
                        OTP পাঠাতে Secrets-এ <span className="font-mono">SMTP_USER</span> ও <span className="font-mono">SMTP_PASS</span> (App Password) যুক্ত থাকতে হবে।
                      </p>
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <label htmlFor="auth-gmail" className="block text-xs font-medium text-[#E4D7D3]">
                      আপনার Gmail ঠিকানা
                    </label>
                    <div className="relative">
                      <Mail
                        className="w-4 h-4 text-[#927E82] absolute left-3.5 top-1/2 -translate-y-1/2"
                        aria-hidden="true"
                      />
                      <input
                        id="auth-gmail"
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="example@gmail.com"
                        autoComplete="email"
                        className="w-full pl-10 pr-4 py-2.5 rounded-lg bg-[#0E0A0D] border border-[#F4E4E0]/12 text-sm text-[#F5ECE8] placeholder:text-[#6F5C61] focus:border-[#D8B898] outline-none"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="auth-dob" className="block text-xs font-medium text-[#E4D7D3]">
                      জন্ম তারিখ (১৮+ বয়স যাচাই)
                    </label>
                    <input
                      id="auth-dob"
                      type="date"
                      required
                      value={dob}
                      onChange={(e) => setDob(e.target.value)}
                      max={new Date(Date.now() - 18 * 365.25 * 24 * 60 * 60 * 1000)
                        .toISOString()
                        .slice(0, 10)}
                      className="w-full px-3.5 py-2.5 rounded-lg bg-[#0E0A0D] border border-[#F4E4E0]/12 text-sm text-[#F5ECE8] focus:border-[#D8B898] outline-none tabular-nums"
                    />
                  </div>

                  <label className="flex items-start gap-2.5 cursor-pointer text-xs text-[#B8A5A8] leading-relaxed">
                    <input
                      type="checkbox"
                      checked={ageConfirmed}
                      onChange={(e) => setAgeConfirmed(e.target.checked)}
                      className="mt-0.5 accent-[#9F2A47] w-4 h-4 shrink-0"
                    />
                    <span>
                      আমি নিশ্চিত করছি যে আমার বয়স ১৮ বছর বা তার বেশি।
                    </span>
                  </label>

                  {error && (
                    <div className="p-3 rounded-lg bg-[#3A1722] border border-[#9F2A47]/50 text-xs text-[#F4CFD9] leading-relaxed">
                      {error}
                      {smtpNotice && (
                        <p className="mt-1.5 text-[#E8C8D2]">
                          ওপরের Google বাটনে ট্যাপ করলে কোনো OTP ছাড়াই সরাসরি সাইন আপ করতে পারবেন।
                        </p>
                      )}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-2.5 px-5 rounded-lg bg-[#9F2A47] hover:bg-[#B83254] disabled:opacity-60 text-sm font-medium text-[#F5ECE8] transition-colors"
                  >
                    {loading ? 'Gmail-এ OTP পাঠানো হচ্ছে...' : 'OTP কোড পাঠান'}
                  </button>
                </form>
              )}
            </div>
          </div>
        ) : (
          <form onSubmit={handleVerifyOtp} className="space-y-5">
            <button
              type="button"
              onClick={() => {
                setStep('main');
                setError(null);
              }}
              className="inline-flex items-center gap-1.5 text-xs text-[#B8A5A8] hover:text-[#F5ECE8]"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>ফিরে যান</span>
            </button>

            <div>
              <div className="flex items-center gap-2 text-xs text-[#D8B898] mb-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>OTP পাঠানো হয়েছে</span>
              </div>
              <h2
                id="auth-modal-title"
                className="font-editorial text-2xl font-semibold text-[#F5ECE8]"
              >
                ৬-অঙ্কের কোড যাচাই করুন
              </h2>
              <p className="text-xs text-[#B8A5A8] leading-relaxed mt-2">
                আপনার Gmail ইনবক্স (<span className="text-[#F5ECE8]">{maskedEmail}</span>) চেক করুন। স্প্যাম ফোল্ডারও দেখতে পারেন।
              </p>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="auth-otp" className="block text-xs font-medium text-[#E4D7D3]">
                যাচাইকরণ কোড (OTP)
              </label>
              <input
                id="auth-otp"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                required
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="••••••"
                className="w-full px-4 py-3 rounded-lg bg-[#0E0A0D] border border-[#F4E4E0]/16 text-center text-2xl tracking-[0.4em] font-semibold text-[#F5ECE8] tabular-nums focus:border-[#D8B898] outline-none"
              />
            </div>

            {error && (
              <div className="p-3 rounded-lg bg-[#3A1722] border border-[#9F2A47]/50 text-xs text-[#F4CFD9]">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading || otp.length !== 6}
              className="w-full py-3 px-5 rounded-lg bg-[#9F2A47] hover:bg-[#B83254] disabled:opacity-60 text-sm font-medium text-[#F5ECE8] transition-colors"
            >
              {loading ? 'যাচাই করা হচ্ছে...' : 'কোড যাচাই করে প্রবেশ করুন'}
            </button>

            <div className="text-center">
              <button
                type="button"
                onClick={handleResend}
                disabled={cooldown > 0 || loading}
                className="text-xs text-[#D8B898] hover:text-[#F5ECE8] disabled:text-[#927E82] transition-colors tabular-nums"
              >
                {cooldown > 0 ? `নতুন কোড পাঠাতে পারবেন ${cooldown} সেকেন্ড পর` : 'আবার OTP কোড পাঠান'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
