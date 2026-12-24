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
    <div className="mx-auto max-w-4xl space-y-8 py-4 sm:py-8">
      <div className="rounded-3xl border border-[#DCE7F5]/45 bg-[linear-gradient(130deg,#0A192F_0%,#0F2D5C_54%,#1D56A3_100%)] px-6 py-9 text-center shadow-[0_16px_40px_rgba(10,25,47,0.18)] sm:px-10 sm:py-11">
        <span className="arch-glass-badge">
          {t.roleSelect.badge}
        </span>
        <h2 className="mt-4 font-display text-2xl font-bold text-white sm:text-4xl">
          {t.roleSelect.title}
        </h2>
        <p className="mx-auto mt-3 max-w-2xl text-sm leading-relaxed text-[#EBF2FA]/85">
          {t.roleSelect.subtitle}
        </p>
      </div>

      <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-2">
        {/* Card 1: Seller / Lister */}
        <button
          type="button"
          disabled={busyRole !== null}
          onClick={() => void handleChoose('seller')}
          className={`glass-panel group flex h-full flex-col justify-between p-7 text-start hover:-translate-y-1 hover:border-[var(--color-primary)]/50 hover:shadow-[0_18px_40px_rgba(15,45,92,0.14)] ${
            currentRole === 'seller' ? 'border-[var(--color-primary)] ring-2 ring-[#0F2D5C]/18' : ''
          }`}
        >
          <div>
            <div className="nav-pill-active flex h-14 w-14 items-center justify-center rounded-2xl">
              <Building2 className="h-7 w-7" />
            </div>

            <h3 className="mt-6 font-display text-xl font-bold text-[var(--color-text-primary)]">
              {t.roleSelect.sellerTitle}
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-[var(--color-text-secondary)]">
              {t.roleSelect.sellerDesc}
            </p>

            <ul className="mt-6 space-y-2.5 text-xs text-[var(--color-text-secondary)]">
              {[
                t.roleSelect.sellerPoint1,
                t.roleSelect.sellerPoint2,
                t.roleSelect.sellerPoint3,
              ].map((point) => (
                <li key={point} className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--color-primary)] dark:text-[#93C5FD]" />
                  <span>{point}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="mt-8 inline-flex items-center gap-2 text-sm font-semibold text-[var(--color-primary)] transition-transform group-hover:translate-x-1 dark:text-[#93C5FD]">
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
          className={`glass-panel group flex h-full flex-col justify-between p-7 text-start hover:-translate-y-1 hover:border-[var(--color-secondary)]/55 hover:shadow-[0_18px_40px_rgba(29,86,163,0.16)] ${
            currentRole === 'buyer' ? 'border-[var(--color-secondary)] ring-2 ring-[#1D56A3]/18' : ''
          }`}
        >
          <div>
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--color-secondary)] text-white shadow-[0_8px_22px_rgba(29,86,163,0.28)]">
              <Search className="h-7 w-7" />
            </div>

            <h3 className="mt-6 font-display text-xl font-bold text-[var(--color-text-primary)]">
              {t.roleSelect.buyerTitle}
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-[var(--color-text-secondary)]">
              {t.roleSelect.buyerDesc}
            </p>

            <ul className="mt-6 space-y-2.5 text-xs text-[var(--color-text-secondary)]">
              {[
                t.roleSelect.buyerPoint1,
                t.roleSelect.buyerPoint2,
                t.roleSelect.buyerPoint3,
              ].map((point) => (
                <li key={point} className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--color-secondary)]" />
                  <span>{point}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="mt-8 inline-flex items-center gap-2 text-sm font-semibold text-[var(--color-secondary)] transition-transform group-hover:translate-x-1">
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
