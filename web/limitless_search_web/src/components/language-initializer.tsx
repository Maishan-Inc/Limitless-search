"use client";

import { useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { useLanguageStore } from "@/components/language-provider";
import {
  LANGUAGE_STORAGE_KEY,
  normalizeLanguage,
  resolveLanguagePreference,
} from "@/lib/i18n";

export function LanguageInitializer() {
  const store = useLanguageStore();
  const searchParams = useSearchParams();
  const explicitLanguage = searchParams.get("lang");
  useEffect(() => {
    let savedLanguage: string | null = null;
    try {
      savedLanguage = window.localStorage.getItem(LANGUAGE_STORAGE_KEY);
    } catch {
      // The request-scoped store already includes the preference cookie.
    }
    const resolvedLanguage = resolveLanguagePreference(explicitLanguage, savedLanguage, store.getState().language);
    store.getState().setLanguage(resolvedLanguage);
  }, [explicitLanguage, store]);

  useEffect(() => {
    const synchronize = (event: StorageEvent) => {
      if (event.key === LANGUAGE_STORAGE_KEY && event.newValue) {
        store.getState().setLanguage(normalizeLanguage(event.newValue));
      }
    };
    window.addEventListener("storage", synchronize);
    return () => window.removeEventListener("storage", synchronize);
  }, [store]);

  return null;
}
