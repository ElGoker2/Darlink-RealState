import { useState, type FormEvent } from 'react';
import { Building2, Lock, Mail, Search, X } from 'lucide-react';
import {
  sendPasswordResetEmail,
  signInAdmin,
} from '../services/dashboardService';
import { signUpUserAccount } from '../services/userPortalService';
import { usePreferences } from '../contexts/AppPreferencesContext';
import { getDict } from '../lib/i18n';
import { formatAppError } from '../lib/normalizers';

interface AuthGateModalProps {
  open: boolean;
  onClose: () => void;
  onAuthenticated: (mode: 'signin' | 'signup', chosenRole?: 'buyer' | 'seller') => void;
}

function formatAuthSubmitError(err: unknown, locale: 'ar' | 'en'): string {
  const raw = formatAppError(err, '').toLowerCase();

  if (
    raw.includes('invalid login credentials') ||
    raw.includes('invalid_credentials')
  ) {
    return locale === 'ar'
      ? 'البريد الإلكتروني أو كلمة المرور غير صحيحة، أو قد يكون الحساب غير مسجّل أو تم حذفه. تأكد من البيانات أو أنشئ حساباً جديداً.'
      : 'Incorrect email or password, or this account is not registered. Check your details or create a new account.';
  }

  if (raw.includes('email not confirmed')) {
    return locale === 'ar'
      ? 'يرجى تأكيد بريدك الإلكتروني عبر الرابط المرسل إليك أولاً قبل تسجيل الدخول.'
      : 'Please confirm your email address from your inbox before signing in.';
  }

  if (
    raw.includes('user already registered') ||
    raw.includes('already been registered')
  ) {
    return locale === 'ar'
      ? 'هذا البريد الإلكتروني مسجّل بالفعل. يمكنك التبديل إلى تسجيل الدخول.'
      : 'This email is already registered. Please switch to Sign In.';
  }

  if (raw.includes('rate limit') || raw.includes('too many requests')) {
    return locale === 'ar'
      ? 'تم إرسال طلبات كثيرة خلال وقت قصير. يرجى الانتظار قليلاً ثم المحاولة مرة أخرى.'
      : 'Too many requests. Please wait a moment before trying again.';
  }

  return formatAppError(
    err,
    locale === 'ar'
      ? 'تعذّر إتمام العملية. يرجى التحقق من البيانات والمحاولة مجدداً.'
      : 'Authentication failed. Please check your credentials.'
  );
}

export function AuthGateModal({
  open,
  onClose,
  onAuthenticated,
}: AuthGateModalProps) {
  const { locale } = usePreferences();
  const t = getDict(locale);

  const [mode, setMode] = useState<'signin' | 'signup' | 'forgot'>('signin');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<'buyer' | 'seller'>('buyer');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setLoading(true);
    try {
      if (mode === 'forgot') {
        await sendPasswordResetEmail(email);
        setInfo(t.auth.resetSentSuccess);
        return;
      }
      if (mode === 'signin') {
        await signInAdmin(email, password);
        onAuthenticated('signin');
        setEmail('');
        setPassword('');
        setFullName('');
        onClose();
      } else {
        const res = await signUpUserAccount({ email, password, fullName, role });
        if (!res.session) {
          setInfo(
            locale === 'ar'
              ? 'تم إنشاء الحساب بنجاح! يرجى فتح بريدك الإلكتروني وتأكيد الحساب عبر الرابط المرسل، ثم تسجيل الدخول.'
              : 'Account created! Please confirm your email address from your inbox, then sign in.'
          );
          setMode('signin');
          setPassword('');
          setFullName('');
          return;
        }
        onAuthenticated('signup', role);
        setEmail('');
        setPassword('');
        setFullName('');
        onClose();
      }
    } catch (err) {
      const msg = formatAuthSubmitError(err, locale);
      const raw = formatAppError(err, '').toLowerCase();
      if (
        !raw.includes('invalid login credentials') &&
        !raw.includes('invalid_credentials') &&
        !raw.includes('email not confirmed') &&
        !raw.includes('user already registered') &&
        !raw.includes('rate limit')
      ) {
        console.warn('[auth] submit warning:', err);
      }
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-md">
      <div className="glass-panel-strong max-h-[92vh] w-full max-w-lg overflow-y-auto p-6">
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-[var(--color-primary)] dark:text-[#93C5FD]">
              {mode === 'forgot' ? (
                <Mail className="h-4 w-4" />
              ) : (
                <Lock className="h-4 w-4" />
              )}
              <span className="text-xs font-semibold">{t.auth.badge}</span>
            </div>
            <h2 className="font-display text-lg font-bold text-[var(--color-text-primary)]">
              {mode === 'signin'
                ? t.auth.loginTitle
                : mode === 'signup'
                  ? t.auth.signupTitle
                  : t.auth.resetTitle}
            </h2>
            {mode === 'forgot' && (
              <p className="text-xs leading-relaxed text-[var(--color-text-secondary)]">
                {t.auth.resetDesc}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[#3A5780] hover:bg-[#EBF2FA] hover:text-[#0F2D5C] dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-white"
            aria-label={t.common.close}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          {mode === 'signup' && (
            <>
              <div className="space-y-1.5">
                <label
                  htmlFor="auth-name"
                  className="block text-xs font-semibold text-[#0F2D5C] dark:text-slate-300"
                >
                  {t.auth.fullName}
                </label>
                <input
                  id="auth-name"
                  type="text"
                  required
                  minLength={2}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="glass-input"
                />
              </div>

              {/* Single direct role selection during registration */}
              <div className="space-y-2">
                <p className="text-xs font-semibold text-[#0F2D5C] dark:text-slate-300">
                  {t.auth.accountType}
                </p>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => setRole('seller')}
                    className={`flex flex-col items-start rounded-xl border p-3.5 text-start transition-all ${
                      role === 'seller'
                        ? 'border-[var(--color-primary)] bg-[var(--color-surface-tint)] text-[var(--color-text-primary)] ring-2 ring-[#0F2D5C]/15'
                        : 'border-[var(--color-border-subtle)] bg-[var(--color-surface-card)] text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-tint)]/55'
                    }`}
                  >
                    <Building2 className="h-4 w-4 text-[var(--color-primary)] dark:text-[#93C5FD]" />
                    <span className="mt-2 text-xs font-bold">
                      {t.auth.sellerChoiceTitle}
                    </span>
                    <span className="mt-0.5 text-[11px] opacity-80">
                      {t.auth.sellerChoiceDesc}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setRole('buyer')}
                    className={`flex flex-col items-start rounded-xl border p-3.5 text-start transition-all ${
                      role === 'buyer'
                        ? 'border-[var(--color-secondary)] bg-[var(--color-surface-tint)] text-[var(--color-text-primary)] ring-2 ring-[#1D56A3]/18'
                        : 'border-[var(--color-border-subtle)] bg-[var(--color-surface-card)] text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-tint)]/55'
                    }`}
                  >
                    <Search className="h-4 w-4 text-[var(--color-secondary)]" />
                    <span className="mt-2 text-xs font-bold">
                      {t.auth.buyerChoiceTitle}
                    </span>
                    <span className="mt-0.5 text-[11px] opacity-80">
                      {t.auth.buyerChoiceDesc}
                    </span>
                  </button>
                </div>
              </div>
            </>
          )}

          <div className="space-y-1.5">
            <label
              htmlFor="auth-email"
              className="block text-xs font-semibold text-[#0F2D5C] dark:text-slate-300"
            >
              {t.auth.email}
            </label>
            <input
              id="auth-email"
              type="email"
              required
              dir="ltr"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@example.com"
              className="glass-input"
            />
          </div>

          {mode !== 'forgot' && (
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="auth-password"
                  className="block text-xs font-semibold text-[#0F2D5C] dark:text-slate-300"
                >
                  {t.auth.password}
                </label>
                {mode === 'signin' && (
                  <button
                    type="button"
                    onClick={() => {
                      setMode('forgot');
                      setError(null);
                      setInfo(null);
                    }}
                    className="text-[11px] font-semibold text-[var(--color-secondary)] hover:underline"
                  >
                    {t.auth.forgotPasswordLink}
                  </button>
                )}
              </div>
              <input
                id="auth-password"
                type="password"
                required
                minLength={6}
                dir="ltr"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="glass-input"
              />
            </div>
          )}

          {info && (
            <div className="rounded-xl border border-emerald-400/35 bg-emerald-500/12 px-3.5 py-2.5 text-xs text-emerald-800 dark:text-emerald-200">
              {info}
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-red-400/35 bg-red-500/12 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="glass-btn-primary w-full py-2.5 text-sm"
          >
            {loading
              ? mode === 'forgot'
                ? t.auth.resetSending
                : t.auth.verifying
              : mode === 'signin'
                ? t.auth.loginBtn
                : mode === 'signup'
                  ? t.auth.signupBtn
                  : t.auth.resetSendBtn}
          </button>

          {mode === 'forgot' ? (
            <button
              type="button"
              onClick={() => {
                setMode('signin');
                setError(null);
                setInfo(null);
              }}
              className="w-full text-center text-xs font-semibold text-[var(--color-secondary)] hover:underline"
            >
              {t.auth.backToLogin}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setMode(mode === 'signin' ? 'signup' : 'signin');
                setError(null);
                setInfo(null);
              }}
              className="w-full text-center text-xs font-semibold text-[var(--color-secondary)] hover:underline"
            >
              {mode === 'signin' ? t.auth.switchToSignup : t.auth.switchToLogin}
            </button>
          )}
        </form>
      </div>
    </div>
  );
}
