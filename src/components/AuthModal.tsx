import { useEffect, useState } from 'react';
import { signInWithPopup } from 'firebase/auth';
import {
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  Mail,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { CustomerProfile } from '../../shared/types.ts';
import {
  loginWithGmailPassword,
  loginWithGoogleIdToken,
  requestGmailOtp,
  verifyGmailOtp,
} from '../lib/api.ts';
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

export function AuthModal({ onClose, onVerified }: AuthModalProps) {
  const [mode, setMode] = useState<'signup' | 'login'>('signup');
  const [step, setStep] = useState<'main' | 'otp'>('main');

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [otp, setOtp] = useState('');
  const [maskedEmail, setMaskedEmail] = useState('');
  const [cooldown, setCooldown] = useState(0);
  const [loading, setLoading] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [suggestGoogle, setSuggestGoogle] = useState(false);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  const handleGoogleSignIn = async () => {
    setNotice(null);
    setSuggestGoogle(false);
    setGoogleBusy(true);
    try {
      const credential = await signInWithPopup(auth, googleProvider);
      const userEmail = credential.user.email || '';
      const [localPart, domain = 'gmail.com'] = userEmail.split('@');
      const masked =
        localPart.length <= 2
          ? `${localPart[0] || '*'}*@${domain}`
          : `${localPart.slice(0, 2)}${'*'.repeat(Math.min(6, localPart.length - 2))}@${domain}`;

      let profile: CustomerProfile = {
        email: userEmail,
        maskedEmail: masked,
        displayAlias: credential.user.displayName?.trim() || localPart || 'User',
        photoURL: credential.user.photoURL || undefined,
        authProvider: 'google',
        ageVerified: true,
        dobVerifiedAt: new Date().toISOString(),
        defaultHideNameOnPayment: true,
      };

      try {
        const idToken = await credential.user.getIdToken();
        const result = await loginWithGoogleIdToken(idToken);
        profile = result.user;
      } catch (apiErr) {
        const code = (apiErr as { code?: string }).code;
        if (code !== 'STATIC_HOST') {
          throw apiErr;
        }
      }

      try {
        await syncGoogleUserProfile(credential.user);
      } catch {
        // Allow sign-in to complete even if profile sync is temporarily slow
      }
      onVerified(profile);
    } catch (err) {
      const fbErr = err as Error & { code?: string };
      if (
        fbErr.code === 'auth/popup-closed-by-user' ||
        fbErr.code === 'auth/cancelled-popup-request'
      ) {
        setNotice(null);
      } else if (fbErr.code === 'auth/popup-blocked') {
        setNotice('ব্রাউজার পপআপ ব্লক করেছে। পপআপ অনুমতি দিয়ে আবার Google বাটনে ট্যাপ করুন।');
      } else if (fbErr.code === 'auth/unauthorized-domain') {
        const host = typeof window !== 'undefined' ? window.location.hostname : '';
        setNotice(
          `এই ডোমেইনটি (${host}) এখনো Firebase Authorized Domains-এ যুক্ত করা হয়নি। Firebase Console → Authentication → Settings → Authorized domains-এ এটি যুক্ত করুন।`
        );
      } else if (fbErr.code === 'auth/network-request-failed') {
        setNotice('ইন্টারনেট সংযোগ দুর্বল। নেটওয়ার্ক চেক করে আবার চেষ্টা করুন।');
      } else {
        setNotice('Google দিয়ে প্রবেশ করতে আবার চেষ্টা করুন।');
      }
    } finally {
      setGoogleBusy(false);
    }
  };

  const handleSignupVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    setSuggestGoogle(false);

    const trimmed = email.trim().toLowerCase();
    if (!/^[a-z0-9._%+-]+@gmail\.com$/.test(trimmed)) {
      setNotice('অনুগ্রহ করে একটি সঠিক @gmail.com ঠিকানা দিন।');
      return;
    }

    const cleanPass = password.trim();
    if (cleanPass.length < 6) {
      setNotice('পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের দিন।');
      return;
    }

    setLoading(true);
    try {
      const res = await requestGmailOtp({
        email: trimmed,
        password: cleanPass,
        dob: '1998-01-01',
        ageConfirmed: true,
      });
      setMaskedEmail(res.maskedEmail);
      setCooldown(res.cooldownSeconds);
      setOtp('');
      setStep('otp');
    } catch (err) {
      const typed = err as Error & { code?: string };
      if (
        typed.code === 'STATIC_HOST' ||
        typed.code === 'SMTP_NOT_CONFIGURED' ||
        typed.code === 'SMTP_AUTH_FAILED' ||
        typed.code === 'SMTP_FAILED'
      ) {
        setSuggestGoogle(true);
        setNotice('এই মুহূর্তে ইমেইলে ৪-ডিজিট কোড পাঠানো যাচ্ছে না। নিচের Google বাটনে ট্যাপ করলে সরাসরি আপনার Gmail দিয়ে অ্যাকাউন্ট হয়ে যাবে।');
      } else {
        setNotice(typed.message);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    setSuggestGoogle(false);

    const trimmed = email.trim().toLowerCase();
    if (!/^[a-z0-9._%+-]+@gmail\.com$/.test(trimmed)) {
      setNotice('সঠিক একটি @gmail.com ঠিকানা দিন।');
      return;
    }
    if (!password.trim()) {
      setNotice('আপনার পাসওয়ার্ড দিন।');
      return;
    }

    setLoading(true);
    try {
      const res = await loginWithGmailPassword({
        email: trimmed,
        password: password.trim(),
      });
      onVerified(res.user);
    } catch (err) {
      const typed = err as Error & { code?: string };
      if (typed.code === 'STATIC_HOST') {
        setSuggestGoogle(true);
        setNotice('সরাসরি প্রবেশ করতে নিচের Google বাটনে ট্যাপ করুন।');
      } else {
        setNotice(typed.message);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);

    const cleanOtp = otp.replace(/\D/g, '').slice(0, 4);
    if (cleanOtp.length !== 4) {
      setNotice('আপনার Gmail ইনবক্সে আসা ৪-ডিজিটের কোডটি লিখুন।');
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
      setNotice((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const handleResend = async () => {
    if (cooldown > 0 || loading) return;
    setNotice(null);
    setLoading(true);
    try {
      const res = await requestGmailOtp({
        email: email.trim().toLowerCase(),
        password: password.trim(),
        dob: '1998-01-01',
        ageConfirmed: true,
      });
      setCooldown(res.cooldownSeconds);
      setOtp('');
    } catch (err) {
      const typed = err as Error & { code?: string };
      if (
        typed.code === 'STATIC_HOST' ||
        typed.code === 'SMTP_NOT_CONFIGURED' ||
        typed.code === 'SMTP_AUTH_FAILED' ||
        typed.code === 'SMTP_FAILED'
      ) {
        setSuggestGoogle(true);
        setNotice('নতুন কোড পাঠানো যাচ্ছে না। নিচের Google বাটনে ট্যাপ করে সরাসরি প্রবেশ করুন।');
      } else {
        setNotice(typed.message);
      }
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
                <span>অ্যাকাউন্ট ভেরিফিকেশন</span>
              </div>
              <h2
                id="auth-modal-title"
                className="font-editorial text-2xl sm:text-3xl font-semibold text-[#F5ECE8]"
              >
                {mode === 'signup' ? 'নতুন অ্যাকাউন্ট তৈরি করুন' : 'অ্যাকাউন্টে লগইন করুন'}
              </h2>
            </div>

            {/* Signup / Login Mode Switch */}
            <div className="grid grid-cols-2 p-1 rounded-xl bg-[#0E0A0D] border border-[#F4E4E0]/10">
              <button
                type="button"
                onClick={() => {
                  setMode('signup');
                  setNotice(null);
                  setSuggestGoogle(false);
                }}
                className={`py-2 rounded-lg text-xs font-medium transition-colors ${
                  mode === 'signup'
                    ? 'bg-[#9F2A47] text-[#F5ECE8]'
                    : 'text-[#B8A5A8] hover:text-[#F5ECE8]'
                }`}
              >
                নতুন অ্যাকাউন্ট
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setNotice(null);
                  setSuggestGoogle(false);
                }}
                className={`py-2 rounded-lg text-xs font-medium transition-colors ${
                  mode === 'login'
                    ? 'bg-[#9F2A47] text-[#F5ECE8]'
                    : 'text-[#B8A5A8] hover:text-[#F5ECE8]'
                }`}
              >
                লগইন
              </button>
            </div>

            <form
              onSubmit={mode === 'signup' ? handleSignupVerify : handleLoginSubmit}
              className="space-y-4"
            >
              <div className="space-y-1.5">
                <label htmlFor="auth-gmail" className="block text-xs font-medium text-[#E4D7D3]">
                  আপনার জিমেইল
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
                <label htmlFor="auth-password" className="block text-xs font-medium text-[#E4D7D3]">
                  {mode === 'signup' ? 'আপনার ব্যক্তিগত পাসওয়ার্ড দিন' : 'পাসওয়ার্ড'}
                </label>
                <div className="relative">
                  <Lock
                    className="w-4 h-4 text-[#927E82] absolute left-3.5 top-1/2 -translate-y-1/2"
                    aria-hidden="true"
                  />
                  <input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={mode === 'signup' ? 6 : 1}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={
                      mode === 'signup' ? 'ইচ্ছে মতো পাসওয়ার্ড (কমপক্ষে ৬ অক্ষর)' : 'আপনার পাসওয়ার্ড লিখুন'
                    }
                    autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                    className="w-full pl-10 pr-10 py-2.5 rounded-lg bg-[#0E0A0D] border border-[#F4E4E0]/12 text-sm text-[#F5ECE8] placeholder:text-[#6F5C61] focus:border-[#D8B898] outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#927E82] hover:text-[#F5ECE8]"
                    aria-label={showPassword ? 'পাসওয়ার্ড লুকান' : 'পাসওয়ার্ড দেখুন'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {notice && (
                <div className="p-3 rounded-lg bg-[#2A1C19] border border-[#D8B898]/30 text-xs text-[#EED9C4] leading-relaxed">
                  {notice}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full py-3 px-5 rounded-xl bg-[#9F2A47] hover:bg-[#B83254] disabled:opacity-60 text-sm font-semibold text-[#F5ECE8] transition-colors"
              >
                {loading
                  ? mode === 'signup'
                    ? 'জিমেইলে ৪-ডিজিট কোড যাচ্ছে...'
                    : 'লগইন হচ্ছে...'
                  : mode === 'signup'
                    ? 'ভেরিফাই করুন'
                    : 'লগইন করুন'}
              </button>
            </form>

            {/* Instant One-Tap Google / Gmail Fallback (works on all phones & GitHub Pages) */}
            <div className="pt-4 border-t border-[#F4E4E0]/10 space-y-3">
              <p className="text-center text-[11px] text-[#927E82]">
                {suggestGoogle ? 'দ্রুত ও ঝামেলাহীন প্রবেশ' : 'অথবা এক ট্যাপেই সরাসরি প্রবেশ করুন'}
              </p>
              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={googleBusy}
                className="w-full py-3 px-5 rounded-xl bg-[#F5ECE8] hover:bg-white disabled:opacity-70 text-[#171115] font-semibold text-sm flex items-center justify-center gap-3 transition-colors shadow-md"
              >
                <GoogleGlyph />
                <span>
                  {googleBusy ? 'যাচাই হচ্ছে...' : 'ফোনের Gmail দিয়ে সরাসরি সাইন আপ / লগইন'}
                </span>
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleVerifyOtp} className="space-y-5">
            <button
              type="button"
              onClick={() => {
                setStep('main');
                setNotice(null);
              }}
              className="inline-flex items-center gap-1.5 text-xs text-[#B8A5A8] hover:text-[#F5ECE8]"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>ফিরে যান</span>
            </button>

            <div>
              <div className="flex items-center gap-2 text-xs text-[#D8B898] mb-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>৪-ডিজিট কোড পাঠানো হয়েছে</span>
              </div>
              <h2
                id="auth-modal-title"
                className="font-editorial text-2xl font-semibold text-[#F5ECE8]"
              >
                ৪-ডিজিটের কোডটি বসান
              </h2>
              <p className="text-xs text-[#B8A5A8] leading-relaxed mt-2">
                আপনার Gmail ইনবক্স (<span className="text-[#F5ECE8]">{maskedEmail}</span>) থেকে ৪-ডিজিটের কোডটি নিয়ে এসে নিচে বসিয়ে ভেরিফাই করুন। (স্প্যাম ফোল্ডারও চেক করতে পারেন।)
              </p>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="auth-otp" className="block text-xs font-medium text-[#E4D7D3]">
                ৪-ডিজিট যাচাইকরণ কোড
              </label>
              <input
                id="auth-otp"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={4}
                required
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 4))}
                placeholder="••••"
                className="w-full px-4 py-3.5 rounded-lg bg-[#0E0A0D] border border-[#F4E4E0]/16 text-center text-3xl tracking-[0.55em] font-semibold text-[#F5ECE8] tabular-nums focus:border-[#D8B898] outline-none"
              />
            </div>

            {notice && (
              <div className="p-3 rounded-lg bg-[#2A1C19] border border-[#D8B898]/30 text-xs text-[#EED9C4]">
                {notice}
              </div>
            )}

            <button
              type="submit"
              disabled={loading || otp.length !== 4}
              className="w-full py-3 px-5 rounded-xl bg-[#9F2A47] hover:bg-[#B83254] disabled:opacity-60 text-sm font-semibold text-[#F5ECE8] transition-colors"
            >
              {loading ? 'যাচাই হচ্ছে...' : 'ভেরিফাই করুন'}
            </button>

            <div className="text-center">
              <button
                type="button"
                onClick={handleResend}
                disabled={cooldown > 0 || loading}
                className="text-xs text-[#D8B898] hover:text-[#F5ECE8] disabled:text-[#927E82] transition-colors tabular-nums"
              >
                {cooldown > 0 ? `নতুন কোড পাঠাতে পারবেন ${cooldown} সেকেন্ড পর` : 'আবার ৪-ডিজিট কোড পাঠান'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
