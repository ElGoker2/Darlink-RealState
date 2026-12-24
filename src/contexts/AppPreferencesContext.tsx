import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

export type Locale = 'ar' | 'en';
export type ThemeMode = 'dark' | 'light';

interface AppPreferencesContextValue {
  locale: Locale;
  isRtl: boolean;
  setLocale: (locale: Locale) => void;
  toggleLocale: () => void;
  theme: ThemeMode;
  isDark: boolean;
  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => void;
}

const LOCALE_STORAGE_KEY = 'arkan_locale';
const THEME_STORAGE_KEY = 'arkan_theme';

const AppPreferencesContext = createContext<AppPreferencesContextValue | null>(
  null
);

function readInitialLocale(): Locale {
  try {
    const saved = window.localStorage.getItem(LOCALE_STORAGE_KEY);
    return saved === 'en' ? 'en' : 'ar';
  } catch {
    return 'ar';
  }
}

function readInitialTheme(): ThemeMode {
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'light' || saved === 'dark') return saved;
    return 'dark';
  } catch {
    return 'dark';
  }
}

export function AppPreferencesProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(readInitialLocale);
  const [theme, setThemeState] = useState<ThemeMode>(readInitialTheme);

  useEffect(() => {
    const root = document.documentElement;
    root.lang = locale;
    root.dir = locale === 'ar' ? 'rtl' : 'ltr';
    root.setAttribute('data-locale', locale);

    const seoTitle =
      locale === 'ar'
        ? 'Darlink – عقارات موثقة للبيع والإيجار في مصر | Real Estate'
        : 'Darlink Real Estate – Verified Homes & Rentals in Egypt';
    const seoDescription =
      locale === 'ar'
        ? 'اكتشف شقق وفيلات موثقة للبيع والإيجار في برج العرب والإسكندرية والقاهرة مع Darlink عبر وساطة إدارية آمنة ومباشرة.'
        : 'Discover verified apartments, villas, and rentals in Cairo, Alexandria & Borg El Arab on Darlink via secure Admin mediation.';

    document.title = seoTitle;

    const setMeta = (selector: string, attr: 'name' | 'property', key: string, content: string) => {
      let el = document.head.querySelector<HTMLMetaElement>(selector);
      if (!el) {
        el = document.createElement('meta');
        el.setAttribute(attr, key);
        document.head.appendChild(el);
      }
      el.content = content;
    };

    setMeta('meta[name="description"]', 'name', 'description', seoDescription);
    setMeta('meta[property="og:title"]', 'property', 'og:title', seoTitle);
    setMeta('meta[property="og:description"]', 'property', 'og:description', seoDescription);
    setMeta('meta[name="twitter:title"]', 'name', 'twitter:title', seoTitle);
    setMeta('meta[name="twitter:description"]', 'name', 'twitter:description', seoDescription);

    if (typeof window !== 'undefined') {
      const canonicalUrl = `${window.location.origin}${window.location.pathname}`;
      setMeta('meta[property="og:url"]', 'property', 'og:url', canonicalUrl);
      let canonical = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
      if (!canonical) {
        canonical = document.createElement('link');
        canonical.rel = 'canonical';
        document.head.appendChild(canonical);
      }
      canonical.href = canonicalUrl;
    }

    try {
      window.localStorage.setItem(LOCALE_STORAGE_KEY, locale);
    } catch {
      // Ignore storage errors inside restricted iframes
    }
  }, [locale]);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', theme === 'dark');
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage errors inside restricted iframes
    }
  }, [theme]);

  const setLocale = (next: Locale) => setLocaleState(next);
  const toggleLocale = () =>
    setLocaleState((curr) => (curr === 'ar' ? 'en' : 'ar'));

  const setTheme = (next: ThemeMode) => setThemeState(next);
  const toggleTheme = () =>
    setThemeState((curr) => (curr === 'dark' ? 'light' : 'dark'));

  return (
    <AppPreferencesContext.Provider
      value={{
        locale,
        isRtl: locale === 'ar',
        setLocale,
        toggleLocale,
        theme,
        isDark: theme === 'dark',
        setTheme,
        toggleTheme,
      }}
    >
      {children}
    </AppPreferencesContext.Provider>
  );
}

export function usePreferences(): AppPreferencesContextValue {
  const ctx = useContext(AppPreferencesContext);
  if (!ctx) {
    throw new Error('usePreferences must be used within AppPreferencesProvider');
  }
  return ctx;
}
