import { useState } from 'react';
import { Check, Copy, Database, FolderTree, Smartphone } from 'lucide-react';
import { usePreferences } from '../contexts/AppPreferencesContext';
import { getDict } from '../lib/i18n';
import {
  ADMIN_PROMOTE_SQL,
  FIX_GRANTS_SQL,
  FLUTTER_ENV_EXAMPLE,
  PROJECT_TREE,
  REACT_ENV_EXAMPLE,
  RUN_COMMANDS,
  SCHEMA_TABLES,
} from '../data/projectArtifacts';

function CopyBlock({ title, code }: { title: string; code: string }) {
  const { locale } = usePreferences();
  const t = getDict(locale);
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <div className="overflow-hidden rounded-xl border border-slate-800/80 bg-slate-950/90 backdrop-blur-md">
      <div className="flex items-center justify-between border-b border-white/10 bg-slate-900/80 px-4 py-2">
        <span className="font-mono text-xs text-slate-300">{title}</span>
        <button
          type="button"
          onClick={() => void handleCopy()}
          className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs text-slate-300 hover:bg-white/10 hover:text-white"
        >
          {copied ? (
            <>
              <Check className="h-3.5 w-3.5 text-[#60A5FA]" />
              <span>{t.common.copied}</span>
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" />
              <span>{t.common.copy}</span>
            </>
          )}
        </button>
      </div>
      <pre
        dir="ltr"
        className="overflow-x-auto p-4 font-mono text-xs leading-relaxed text-slate-100"
      >
        {code}
      </pre>
    </div>
  );
}

export function ProjectSetupView({ isConfigured }: { isConfigured: boolean }) {
  const { locale } = usePreferences();
  const t = getDict(locale);

  return (
    <div className="space-y-6">
      <div className="glass-panel p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-display text-lg font-bold text-[#0F2D5C] dark:text-white">
              {t.setup.title}
            </h2>
            <p className="max-w-2xl text-sm text-[#3A5780] dark:text-slate-300">
              {t.setup.subtitle}
            </p>
          </div>
          <span
            className={`status-pill ${
              isConfigured
                ? 'border-emerald-400/30 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                : 'border-amber-400/30 bg-amber-500/12 text-amber-700 dark:text-amber-300'
            }`}
          >
            {isConfigured ? t.setup.envConfigured : t.setup.envMissing}
          </span>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-2">
          <CopyBlock
            title="web_dashboard_react/.env.example"
            code={REACT_ENV_EXAMPLE}
          />
          <CopyBlock
            title="mobile_flutter/.env.example"
            code={FLUTTER_ENV_EXAMPLE}
          />
        </div>
      </div>

      <div className="glass-panel overflow-hidden">
        <div className="flex items-center gap-2 border-b border-[var(--color-border-subtle)] px-6 py-4">
          <Database className="h-4 w-4 text-[var(--color-primary)]" />
          <h3 className="font-display text-base font-semibold text-[var(--color-text-primary)]">
            {t.setup.schemaTitle}
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-[var(--color-border-subtle)] text-start text-sm">
            <thead className="bg-[var(--color-surface-tint)] text-xs font-semibold text-[var(--color-text-secondary)]">
              <tr>
                <th className="px-6 py-3 text-start">{t.setup.colTable}</th>
                <th className="px-6 py-3 text-start">{t.setup.colPurpose}</th>
                <th className="px-6 py-3 text-start">{t.setup.colRls}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-border-subtle)]">
              {SCHEMA_TABLES.map((row) => (
                <tr
                  key={row.name}
                  className="hover:bg-[var(--color-surface-tint)]/55"
                >
                  <td className="px-6 py-3.5 font-mono text-xs font-semibold text-[var(--color-primary)] dark:text-[#93C5FD]">
                    {row.name}
                  </td>
                  <td className="px-6 py-3.5 text-xs text-[var(--color-text-secondary)]">
                    {row.purpose}
                  </td>
                  <td className="px-6 py-3.5 text-xs text-[var(--color-text-primary)]">
                    {row.rls}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="space-y-4 border-t border-[var(--color-border-subtle)] p-6">
          <p className="text-xs font-medium text-[var(--color-text-secondary)]">
            {t.setup.sqlHint}
          </p>
          <CopyBlock
            title="supabase/004_fix_grants.sql (Fix 42501 permissions)"
            code={FIX_GRANTS_SQL}
          />
          <CopyBlock title="Promote first admin" code={ADMIN_PROMOTE_SQL} />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <div className="glass-panel space-y-4 p-6">
          <div className="flex items-center gap-2">
            <Smartphone className="h-4 w-4 text-[var(--color-secondary)]" />
            <h3 className="font-display text-base font-semibold text-[var(--color-text-primary)]">
              {t.setup.runTitle}
            </h3>
          </div>
          <CopyBlock
            title="React Admin Dashboard (RTL/LTR)"
            code={RUN_COMMANDS.react}
          />
          <CopyBlock
            title="Flutter Mobile App (RTL)"
            code={RUN_COMMANDS.flutter}
          />
        </div>

        <div className="glass-panel space-y-4 p-6">
          <div className="flex items-center gap-2">
            <FolderTree className="h-4 w-4 text-[var(--color-secondary)]" />
            <h3 className="font-display text-base font-semibold text-[var(--color-text-primary)]">
              {t.setup.treeTitle}
            </h3>
          </div>
          <CopyBlock title="Folder Structure" code={PROJECT_TREE} />
        </div>
      </div>
    </div>
  );
}
