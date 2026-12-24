import { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  Search,
} from 'lucide-react';
import { usePreferences } from '../../contexts/AppPreferencesContext';
import { getDict } from '../../lib/i18n';

interface RoleSelectionViewProps {
  currentRole?: string | null;
  onSelectRole: (role: 'seller' | 'buyer') => Promise<void>;
}

export function RoleSelectionView({
  currentRole,
  onSelectRole,
}: RoleSelectionViewProps) {
  const { locale, isRtl } = usePreferences();
  const t = getDict(locale);
  const [busyRole, setBusyRole] = useState<'seller' | 'buyer' | null>(null);
  const ArrowIcon = isRtl ? ArrowLeft : ArrowRight;

  const handleChoose = async (role: 'seller' | 'buyer') => {
    setBusyRole(role);
    try {
      await onSelectRole(role);
    } finally {
      setBusyRole(null);
    }
  };

  return (
    <div className="mx-auto max-w-4xl py-6 sm:py-10">
      <div className="text-center">
        <span className="status-pill border-teal-400/30 bg-teal-500/12 text-teal-700 dark:text-teal-300">
          {t.roleSelect.badge}
        </span>
        <h2 className="mt-4 font-display text-2xl font-bold text-slate-900 dark:text-white sm:text-4xl">
          {t.roleSelect.title}
        </h2>
        <p className="mx-auto mt-3 max-w-2xl text-sm leading-relaxed text-slate-600 dark:text-slate-300">
          {t.roleSelect.subtitle}
        </p>
      </div>

      <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-2">
        {/* Card 1: Seller / Lister */}
        <button
          type="button"
          disabled={busyRole !== null}
          onClick={() => void handleChoose('seller')}
          className={`glass-panel group flex h-full flex-col justify-between p-7 text-start hover:-translate-y-1 hover:border-teal-400/50 hover:shadow-[0_18px_48px_rgba(13,148,136,0.18)] ${
            currentRole === 'seller' ? 'border-teal-500/50 ring-2 ring-teal-500/20' : ''
          }`}
        >
          <div>
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-teal-500 to-emerald-600 text-white shadow-[0_8px_24px_rgba(13,148,136,0.32)]">
              <Building2 className="h-7 w-7" />
            </div>

            <h3 className="mt-6 font-display text-xl font-bold text-slate-900 dark:text-white">
              {t.roleSelect.sellerTitle}
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              {t.roleSelect.sellerDesc}
            </p>

            <ul className="mt-6 space-y-2.5 text-xs text-slate-700 dark:text-slate-200">
              {[
                t.roleSelect.sellerPoint1,
                t.roleSelect.sellerPoint2,
                t.roleSelect.sellerPoint3,
              ].map((point) => (
                <li key={point} className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-teal-600 dark:text-teal-400" />
                  <span>{point}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="mt-8 inline-flex items-center gap-2 text-sm font-semibold text-teal-700 transition-transform group-hover:translate-x-1 dark:text-teal-300">
            <span>
              {busyRole === 'seller' ? t.common.loading : t.roleSelect.sellerCta}
            </span>
            <ArrowIcon className="h-4 w-4" />
          </div>
        </button>

        {/* Card 2: Buyer / Browser */}
        <button
          type="button"
          disabled={busyRole !== null}
          onClick={() => void handleChoose('buyer')}
          className={`glass-panel group flex h-full flex-col justify-between p-7 text-start hover:-translate-y-1 hover:border-sky-400/50 hover:shadow-[0_18px_48px_rgba(14,165,233,0.18)] ${
            currentRole === 'buyer' ? 'border-sky-500/50 ring-2 ring-sky-500/20' : ''
          }`}
        >
          <div>
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-sky-500 to-indigo-600 text-white shadow-[0_8px_24px_rgba(14,165,233,0.3)]">
              <Search className="h-7 w-7" />
            </div>

            <h3 className="mt-6 font-display text-xl font-bold text-slate-900 dark:text-white">
              {t.roleSelect.buyerTitle}
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              {t.roleSelect.buyerDesc}
            </p>

            <ul className="mt-6 space-y-2.5 text-xs text-slate-700 dark:text-slate-200">
              {[
                t.roleSelect.buyerPoint1,
                t.roleSelect.buyerPoint2,
                t.roleSelect.buyerPoint3,
              ].map((point) => (
                <li key={point} className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" />
                  <span>{point}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="mt-8 inline-flex items-center gap-2 text-sm font-semibold text-sky-700 transition-transform group-hover:translate-x-1 dark:text-sky-300">
            <span>
              {busyRole === 'buyer' ? t.common.loading : t.roleSelect.buyerCta}
            </span>
            <ArrowIcon className="h-4 w-4" />
          </div>
        </button>
      </div>
    </div>
  );
}
