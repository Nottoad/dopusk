import {
  createTranslator,
  type Locale,
  resolveLocale,
  type TranslationKey,
  type TranslationParams,
} from "@dopusk/i18n";
import { createContext, type ReactNode, useCallback, useContext, useEffect, useState } from "react";

interface I18nContextValue {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  toggleLocale: () => void;
  t: (key: TranslationKey, params?: TranslationParams) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

export interface I18nProviderProps {
  defaultLocale?: Locale;
  initialLocale?: Locale;
  children: ReactNode;
}

export function I18nProvider({ defaultLocale = "ru", initialLocale, children }: I18nProviderProps) {
  const [locale, setLocaleState] = useState<Locale>(() => {
    if (initialLocale) return initialLocale;
    const browserLocales =
      typeof navigator !== "undefined"
        ? navigator.languages?.length
          ? navigator.languages
          : [navigator.language]
        : [];
    return resolveLocale({ browserLocales, defaultLocale });
  });

  useEffect(() => {
    if (typeof document !== "undefined") {
      document.documentElement.lang = locale;
    }
  }, [locale]);

  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next);
  }, []);

  const toggleLocale = useCallback(() => {
    setLocaleState((prev) => (prev === "ru" ? "en" : "ru"));
  }, []);

  const t = useCallback(
    (key: TranslationKey, params?: TranslationParams) => createTranslator(locale)(key, params),
    [locale],
  );

  return (
    <I18nContext.Provider value={{ locale, setLocale, toggleLocale, t }}>
      {children}
    </I18nContext.Provider>
  );
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    throw new Error("useI18n must be used inside I18nProvider");
  }
  return ctx;
}
