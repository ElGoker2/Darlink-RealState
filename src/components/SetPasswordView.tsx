import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Mail,
  Moon,
  Sun,
} from 'lucide-react';
import type { User } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import {
  sendPasswordResetEmail,
  updateAccountPassword,
} from '../services/dashboardService';
import { usePreferences } from '../contexts/AppPreferencesContext';
import { getDict } from '../lib/i18n';
import { formatAppError } from '../lib/normalizers';
import { DarlinkBrand } from './DarlinkBrand';

interface SetPasswordViewProps {
  onComplete: (user: User | null) => void;
  onGoHome: () => void;
}

type RecoveryStatus = 'checking' | 'ready' | 'invalid' | 'success';

export function SetPasswordView({
  onComplete,
  onGoHome,
}: SetPasswordViewProps) {
  const { locale, isRtl, theme, toggleLocale, toggleTheme } = usePreferences();
  const t = getDict(locale);
  const BackArrow = isRtl ? ArrowRight : ArrowLeft;

  const [status, setStatus] = useState<RecoveryStatus>('checking');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [linkErrorDetail, setLinkErrorDetail] = useState<string | null>(null);

  const [resendEmail, setResendEmail] = useState('');
  const [resending, setResending] = useState(false);
  const [resendSent, setResendSent] = useState(false);

  const exchangedRef = useRef(false);
  const resolvedRef = useRef(false);

  useEffect(() => {
    if (!supabase) {
      setStatus('invalid');
      return;
    }
    const client = supabase;

    let cancelled = false;

    const markReady = (cleanUrl = true) => {
      if (cancelled) return;
      resolvedRef.current = true;
      setStatus('ready');
      setLinkErrorDetail(null);
      if (cleanUrl && typeof window !== 'undefined') {
        const hasSensitiveParams =
          Boolean(window.location.hash) ||
          window.location.search.includes('code=') ||
          window.location.search.includes('token_hash=');
        if (hasSensitiveParams) {
          window.history.replaceState({}, document.title, '/set-password');
        }
      }
    };

    const markInvalid = (detail?: string) => {
      if (cancelled || resolvedRef.current) return;
      setLinkErrorDetail(detail ?? null);
      setStatus('invalid');
    };

    const { data: listener } = client.auth.onAuthStateChange(
      (event, session) => {
        if (event === 'PASSWORD_RECOVERY' || (session?.user && event === 'SIGNED_IN')) {
          markReady(true);
        }
      }
    );

    const resolveRecoverySession = async () => {
      if (typeof window === 'undefined') return;

      const hashRaw = window.location.hash.startsWith('#')
        ? window.location.hash.slice(1)
        : window.location.hash;
      const hashParams = new URLSearchParams(hashRaw);
      const searchParams = new URLSearchParams(window.location.search);

      const urlError =
        hashParams.get('error_description') ||
        searchParams.get('error_description') ||
        hashParams.get('error') ||
        searchParams.get('error');

      if (urlError) {
        markInvalid(decodeURIComponent(urlError.replace(/\+/g, ' ')));
        return;
      }

      // 1. Check if Supabase already detected and stored the recovery session
      const existing = await client.auth.getSession();
      if (existing.data.session?.user) {
        markReady(true);
        return;
      }

      // 2. Handle explicit hash tokens (#access_token=...&refresh_token=...&type=recovery)
      const accessToken = hashParams.get('access_token');
      const refreshToken = hashParams.get('refresh_token');
      if (accessToken && refreshToken) {
        const { error: setErr } = await client.auth.setSession({
          access_token: accessToken,
          refresh_token: refreshToken,
        });
        if (setErr) {
          markInvalid(formatAppError(setErr, ''));
          return;
        }
        markReady(true);
        return;
      }

      // 3. Handle PKCE code exchange (?code=...)
      const code = searchParams.get('code');
      if (code && !exchangedRef.current) {
        exchangedRef.current = true;
        const { data: exchanged, error: exErr } =
          await client.auth.exchangeCodeForSession(code);
        if (exErr) {
          const fallbackSession = await client.auth.getSession();
          if (fallbackSession.data.session?.user) {
            markReady(true);
            return;
          }
          markInvalid(formatAppError(exErr, ''));
          return;
        }
        if (exchanged.session?.user) {
          markReady(true);
          return;
        }
      }

      // 4. Handle OTP token_hash (?token_hash=...&type=recovery)
      const tokenHash = searchParams.get('token_hash');
      const otpType = searchParams.get('type');
      if (tokenHash && !exchangedRef.current) {
        exchangedRef.current = true;
        const { data: verified, error: verErr } = await client.auth.verifyOtp({
          token_hash: tokenHash,
          type: otpType === 'invite' ? 'invite' : 'recovery',
        });
        if (verErr) {
          const fallbackSession = await client.auth.getSession();
          if (fallbackSession.data.session?.user) {
            markReady(true);
            return;
          }
          markInvalid(formatAppError(verErr, ''));
          return;
        }
        if (verified.session?.user) {
          markReady(true);
          return;
        }
      }

      // Wait briefly in case onAuthStateChange delivers PASSWORD_RECOVERY asynchronously
      window.setTimeout(async () => {
        if (cancelled || resolvedRef.current) return;
        const retry = await client.auth.getSession();
        if (retry.data.session?.user) {
          markReady(true);
        } else {
          markInvalid();
        }
      }, 650);
    };

    void resolveRecoverySession();

    return () => {
      cancelled = true;
      listener.subscription.unsubscribe();
    };
  }, []);

  const handleSubmitPassword = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (newPassword.length < 6) {
      setError(t.auth.setPasswordTooShort);
      return;
    }
    if (newPassword !== confirmPassword) {
      setError(t.auth.setPasswordMismatch);
      return;
    }

    setSaving(true);
    try {
      await updateAccountPassword(newPassword);
      setStatus('success');
      const sessionUser =
        (await supabase?.auth.getSession())?.data.session?.user ?? null;
      window.setTimeout(() => {
        onComplete(sessionUser);
      }, 1100);
    } catch (err) {
      setError(
        formatAppError(
          err,
          locale === 'ar'
            ? 'تعذّر تحديث كلمة المرور. يرجى المحاولة مرة أخرى.'
            : 'Failed to update password. Please try again.'
        )
      );
    } finally {
      setSaving(false);
    }
  };

  const handleResendLink = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setResendSent(false);
    setResending(true);
    try {
      await sendPasswordResetEmail(resendEmail);
      setResendSent(true);
    } catch (err) {
      setError(
        formatAppError(
          err,
          locale === 'ar'
            ? 'تعذّر إرسال رابط تعيين كلمة المرور.'
            : 'Failed to send password reset link.'
        )
      );
    } finally {
      setResending(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col">
      {/* Minimal top bar matching theme & language controls */}
      <header className="border-b border-[var(--color-border-subtle)] bg-[var(--color-surface-card)]/85 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-4 sm:px-6">
          <button
            type="button"
            onClick={onGoHome}
            className="flex items-center gap-2 focus:outline-none"
          >
            <DarlinkBrand size="md" />
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleLocale}
              className="glass-btn-secondary px-3 py-1.5 text-xs font-semibold"
            >
              {locale === 'ar' ? 'EN' : 'عربي'}
            </button>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={
                theme === 'dark' ? t.common.lightMode : t.common.darkMode
              }
              className="glass-btn-secondary p-2"
            >
              {theme === 'dark' ? (
                <Sun className="h-4 w-4 text-amber-400" />
              ) : (
                <Moon className="h-4 w-4 text-[var(--color-primary)]" />
              )}
            </button>
          </div>
        </div>
      </header>

      <main className="flex flex-1 items-center justify-center p-4 sm:p-6">
        <div className="glass-panel-strong w-full max-w-md space-y-6 p-6 sm:p-8">
          <div className="space-y-2 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--color-surface-tint)] text-[var(--color-primary)] dark:text-[#93C5FD]">
              {status === 'success' ? (
                <CheckCircle2 className="h-6 w-6 text-emerald-600 dark:text-emerald-400" />
              ) : status === 'invalid' ? (
                <AlertTriangle className="h-6 w-6 text-amber-600 dark:text-amber-400" />
              ) : (
                <KeyRound className="h-6 w-6" />
              )}
            </div>
            <h1 className="font-display text-xl font-bold text-[var(--color-text-primary)]">
              {t.auth.setPasswordTitle}
            </h1>
            {status === 'ready' && (
              <p className="text-xs leading-relaxed text-[var(--color-text-secondary)]">
                {t.auth.setPasswordSubtitle}
              </p>
            )}
          </div>

          {status === 'checking' && (
            <div className="flex flex-col items-center gap-3 py-6 text-center">
              <Loader2 className="h-6 w-6 animate-spin text-[var(--color-secondary)]" />
              <p className="text-sm text-[var(--color-text-secondary)]">
                {t.auth.setPasswordChecking}
              </p>
            </div>
          )}

          {status === 'success' && (
            <div className="rounded-xl border border-emerald-400/35 bg-emerald-500/12 px-4 py-3 text-center text-sm font-medium text-emerald-800 dark:text-emerald-200">
              {t.auth.setPasswordSuccess}
            </div>
          )}

          {status === 'ready' && (
            <form onSubmit={handleSubmitPassword} className="space-y-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="new-password"
                  className="block text-xs font-semibold text-[#0F2D5C] dark:text-slate-300"
                >
                  {t.auth.newPasswordLabel}
                </label>
                <div className="relative">
                  <input
                    id="new-password"
                    type={showNew ? 'text' : 'password'}
                    required
                    minLength={6}
                    dir="ltr"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="••••••••"
                    className="glass-input pe-10"
                    autoComplete="new-password"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNew((v) => !v)}
                    className="absolute inset-y-0 end-0 flex items-center px-3 text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]"
                    aria-label={showNew ? 'Hide password' : 'Show password'}
                  >
                    {showNew ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="confirm-password"
                  className="block text-xs font-semibold text-[#0F2D5C] dark:text-slate-300"
                >
                  {t.auth.confirmPasswordLabel}
                </label>
                <div className="relative">
                  <input
                    id="confirm-password"
                    type={showConfirm ? 'text' : 'password'}
                    required
                    minLength={6}
                    dir="ltr"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="••••••••"
                    className="glass-input pe-10"
                    autoComplete="new-password"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirm((v) => !v)}
                    className="absolute inset-y-0 end-0 flex items-center px-3 text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]"
                    aria-label={showConfirm ? 'Hide password' : 'Show password'}
                  >
                    {showConfirm ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>

              {error && (
                <div className="rounded-xl border border-red-400/35 bg-red-500/12 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={saving}
                className="glass-btn-primary w-full py-2.5 text-sm font-semibold"
              >
                <KeyRound className="h-4 w-4" />
                <span>
                  {saving ? t.auth.setPasswordSaving : t.auth.setPasswordBtn}
                </span>
              </button>
            </form>
          )}

          {status === 'invalid' && (
            <div className="space-y-4">
              <div className="rounded-xl border border-amber-400/35 bg-amber-500/12 px-4 py-3 text-xs leading-relaxed text-amber-800 dark:text-amber-200">
                <p>{t.auth.setPasswordInvalidLink}</p>
                {linkErrorDetail && (
                  <p className="mt-1.5 font-mono text-[11px] opacity-80" dir="ltr">
                    {linkErrorDetail}
                  </p>
                )}
              </div>

              <form onSubmit={handleResendLink} className="space-y-3">
                <div className="space-y-1.5">
                  <label
                    htmlFor="resend-reset-email"
                    className="block text-xs font-semibold text-[#0F2D5C] dark:text-slate-300"
                  >
                    {t.auth.email}
                  </label>
                  <input
                    id="resend-reset-email"
                    type="email"
                    required
                    dir="ltr"
                    value={resendEmail}
                    onChange={(e) => setResendEmail(e.target.value)}
                    placeholder="name@example.com"
                    className="glass-input"
                  />
                </div>

                {resendSent && (
                  <div className="rounded-xl border border-emerald-400/35 bg-emerald-500/12 px-3.5 py-2.5 text-xs text-emerald-800 dark:text-emerald-200">
                    {t.auth.resetSentSuccess}
                  </div>
                )}

                {error && (
                  <div className="rounded-xl border border-red-400/35 bg-red-500/12 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300">
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={resending}
                  className="glass-btn-primary w-full py-2.5 text-sm font-semibold"
                >
                  <Mail className="h-4 w-4" />
                  <span>
                    {resending
                      ? t.auth.resetSending
                      : t.auth.requestNewResetLink}
                  </span>
                </button>
              </form>
            </div>
          )}

          <div className="border-t border-[var(--color-border-subtle)] pt-4 text-center">
            <button
              type="button"
              onClick={onGoHome}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--color-secondary)] hover:underline"
            >
              <BackArrow className="h-3.5 w-3.5" />
              <span>{t.auth.returnToHome}</span>
            </button>
          </div>
        </div>
      </main>
    </div>
  );
}
