import { useState, type FormEvent } from 'react';
import { CheckCircle2, LifeBuoy, Send, X } from 'lucide-react';
import type { Profile, PropertyRecord } from '../../types/database';
import { usePreferences } from '../../contexts/AppPreferencesContext';
import { getDict } from '../../lib/i18n';
import { formatAppError } from '../../lib/normalizers';
import { createSupportTicket } from '../../services/userPortalService';

interface SupportTicketModalProps {
  open: boolean;
  property: PropertyRecord | null;
  profile: Profile | null;
  isConfigured: boolean;
  onClose: () => void;
  onRequireAuth: () => void;
  onError: (msg: string) => void;
}

export function SupportTicketModal({
  open,
  property,
  profile,
  isConfigured,
  onClose,
  onRequireAuth,
  onError,
}: SupportTicketModalProps) {
  const { locale } = usePreferences();
  const t = getDict(locale);

  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  if (!open) return null;

  const handleClose = () => {
    setSubject('');
    setMessage('');
    setSubmitted(false);
    onClose();
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!profile) {
      onRequireAuth();
      return;
    }
    if (subject.trim().length < 3 || message.trim().length < 10) {
      onError(t.support.validationShort);
      return;
    }

    setSubmitting(true);
    try {
      await createSupportTicket({
        userId: profile.id,
        propertyId: property?.id ?? null,
        subject,
        message,
      });
      setSubmitted(true);
    } catch (err) {
      console.error('[support] create ticket failed:', err);
      onError(formatAppError(err, 'Failed to submit support ticket.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-md">
      <div className="glass-panel-strong w-full max-w-lg p-6">
        <div className="flex items-start justify-between gap-4 border-b border-slate-200/60 pb-4 dark:border-white/10">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-indigo-600 dark:text-indigo-400">
              <LifeBuoy className="h-4 w-4" />
              <span className="text-xs font-semibold">
                {t.buyer.contactSupportBtn}
              </span>
            </div>
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              {t.support.modalTitle}
            </h2>
            <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              {t.support.modalSubtitle}
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200/50 hover:text-slate-800 dark:hover:bg-white/10 dark:hover:text-white"
            aria-label={t.common.close}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {submitted ? (
          <div className="py-8 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <h3 className="mt-4 font-display text-base font-bold text-slate-900 dark:text-white">
              {t.support.successTitle}
            </h3>
            <p className="mx-auto mt-2 max-w-sm text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              {t.support.successDesc}
            </p>
            <button
              type="button"
              onClick={handleClose}
              className="glass-btn-primary mt-6 px-6 py-2.5"
            >
              {t.common.close}
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            {property && (
              <div className="glass-subtle px-4 py-3 text-xs">
                <p className="text-slate-500 dark:text-slate-400">
                  {t.support.propertyRefLabel}
                </p>
                <p className="mt-0.5 font-semibold text-slate-900 dark:text-white">
                  {property.title} · {property.city}
                </p>
              </div>
            )}

            <div className="space-y-1.5">
              <label
                htmlFor="support-subject"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                {t.support.subjectLabel}
              </label>
              <input
                id="support-subject"
                type="text"
                required
                minLength={3}
                maxLength={160}
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder={t.support.subjectPlaceholder}
                className="glass-input"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="support-message"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                {t.support.messageLabel}
              </label>
              <textarea
                id="support-message"
                required
                minLength={10}
                maxLength={3000}
                rows={4}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder={t.support.messagePlaceholder}
                className="glass-input"
              />
            </div>

            {!profile && isConfigured && (
              <p className="text-xs text-amber-700 dark:text-amber-300">
                {t.support.signInHint}
              </p>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={handleClose}
                className="glass-btn-secondary"
              >
                {t.common.cancel}
              </button>
              <button
                type="submit"
                disabled={submitting || !isConfigured}
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-l from-indigo-600 to-sky-600 px-5 py-2.5 text-xs font-semibold text-white shadow-[0_6px_20px_rgba(79,70,229,0.28)] transition-all hover:from-indigo-500 hover:to-sky-500 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" />
                <span>
                  {submitting ? t.support.submitting : t.support.submitBtn}
                </span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
