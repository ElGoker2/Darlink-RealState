import { useState, type FormEvent } from 'react';
import { Building2, Lock, Search, X } from 'lucide-react';
import { signInAdmin } from '../services/dashboardService';
import { signUpUserAccount } from '../services/userPortalService';
import { usePreferences } from '../contexts/AppPreferencesContext';
import { getDict } from '../lib/i18n';
import { formatAppError } from '../lib/normalizers';

interface AuthGateModalProps {
  open: boolean;
  onClose: () => void;
  onAuthenticated: (mode: 'signin' | 'signup', chosenRole?: 'buyer' | 'seller') => void;
}

export function AuthGateModal({
  open,
  onClose,
  onAuthenticated,
}: AuthGateModalProps) {
  const { locale } = usePreferences();
  const t = getDict(locale);

  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<'buyer' | 'seller'>('buyer');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      if (mode === 'signin') {
        await signInAdmin(email, password);
        onAuthenticated('signin');
      } else {
        await signUpUserAccount({ email, password, fullName, role });
        onAuthenticated('signup', role);
      }
      setEmail('');
      setPassword('');
      setFullName('');
      onClose();
    } catch (err) {
      console.error('[auth] submit failed:', err);
      setError(
        formatAppError(
          err,
          locale === 'ar'
            ? 'تعذّر إتمام العملية. يرجى التحقق من البيانات والمحاولة مجدداً.'
            : 'Authentication failed. Please check your credentials.'
        )
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-md">
      <div className="glass-panel-strong max-h-[92vh] w-full max-w-lg overflow-y-auto p-6">
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-teal-600 dark:text-teal-400">
              <Lock className="h-4 w-4" />
              <span className="text-xs font-semibold">{t.auth.badge}</span>
            </div>
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              {mode === 'signin' ? t.auth.loginTitle : t.auth.signupTitle}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200/50 hover:text-slate-800 dark:hover:bg-white/10 dark:hover:text-white"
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
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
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
                <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  {t.auth.accountType}
                </p>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => setRole('seller')}
                    className={`flex flex-col items-start rounded-xl border p-3.5 text-start transition-all ${
                      role === 'seller'
                        ? 'border-teal-500 bg-teal-500/15 text-slate-900 ring-2 ring-teal-500/20 dark:text-white'
                        : 'border-slate-200/80 bg-white/50 text-slate-700 hover:bg-white/80 dark:border-white/12 dark:bg-slate-800/40 dark:text-slate-300'
                    }`}
                  >
                    <Building2 className="h-4 w-4 text-teal-600 dark:text-teal-400" />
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
                        ? 'border-sky-500 bg-sky-500/15 text-slate-900 ring-2 ring-sky-500/20 dark:text-white'
                        : 'border-slate-200/80 bg-white/50 text-slate-700 hover:bg-white/80 dark:border-white/12 dark:bg-slate-800/40 dark:text-slate-300'
                    }`}
                  >
                    <Search className="h-4 w-4 text-sky-600 dark:text-sky-400" />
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
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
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

          <div className="space-y-1.5">
            <label
              htmlFor="auth-password"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              {t.auth.password}
            </label>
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
              ? t.auth.verifying
              : mode === 'signin'
                ? t.auth.loginBtn
                : t.auth.signupBtn}
          </button>

          <button
            type="button"
            onClick={() => {
              setMode(mode === 'signin' ? 'signup' : 'signin');
              setError(null);
            }}
            className="w-full text-center text-xs font-medium text-teal-700 hover:underline dark:text-teal-300"
          >
            {mode === 'signin' ? t.auth.switchToSignup : t.auth.switchToLogin}
          </button>
        </form>
      </div>
    </div>
  );
}
