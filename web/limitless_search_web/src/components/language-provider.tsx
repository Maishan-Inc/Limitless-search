"use client";

import { createContext, Suspense, useContext, useState, type ReactNode } from "react";
import { useStore } from "zustand";
import { createStore, type StoreApi } from "zustand/vanilla";
import { LanguageInitializer } from "@/components/language-initializer";
import { getTranslations, languageToLocale, LANGUAGE_STORAGE_KEY, type Language } from "@/lib/i18n";

type LanguageState = {
  language: Language;
  t: ReturnType<typeof getTranslations>;
  setLanguage: (language: Language) => void;
};

const LanguageContext = createContext<StoreApi<LanguageState> | null>(null);

const persistLanguage = (language: Language) => {
  try {
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
  } catch {
    // Cookie persistence also works when local storage is unavailable.
  }
  document.cookie = `${LANGUAGE_STORAGE_KEY}=${encodeURIComponent(language)}; Path=/; Max-Age=31536000; SameSite=Lax${window.location.protocol === "https:" ? "; Secure" : ""}`;
  document.documentElement.lang = languageToLocale(language);
  const url = new URL(window.location.href);
  if (url.searchParams.has("lang") && url.searchParams.get("lang") !== language) {
    url.searchParams.set("lang", language);
    window.history.replaceState(window.history.state, "", url);
  }
};

export function LanguageProvider({ initialLanguage, children }: { initialLanguage: Language; children: ReactNode }) {
  // Every server render and browser tree owns its store; requests never share language state.
  const [store] = useState(() => createStore<LanguageState>((set) => ({
    language: initialLanguage,
    t: getTranslations(initialLanguage),
    setLanguage: (language) => {
      if (typeof window !== "undefined") persistLanguage(language);
      set({ language, t: getTranslations(language) });
    },
  })));

  return (
    <LanguageContext.Provider value={store}>
      <Suspense fallback={null}><LanguageInitializer /></Suspense>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguageStore() {
  const store = useContext(LanguageContext);
  if (!store) throw new Error("LanguageProvider is required");
  return store;
}

export function useLanguage(): LanguageState;
export function useLanguage<T>(selector: (state: LanguageState) => T): T;
export function useLanguage<T>(selector?: (state: LanguageState) => T) {
  const store = useLanguageStore();
  return useStore(store, selector || ((state) => state as T));
}
