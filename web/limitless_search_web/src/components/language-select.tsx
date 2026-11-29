"use client";
import { Select } from "@/components/ui/select";

import { Globe2 } from "lucide-react";
import { languages, useLanguage, type Language } from "@/lib/i18n";
import { getAdminCopy } from "@/lib/admin-i18n";

export function LanguageSelect({
  label,
  compact = false,
  variant = "default",
}: {
  label?: string;
  compact?: boolean;
  variant?: "default" | "header";
}) {
  const { language, setLanguage } = useLanguage();
  const translatedLabel = label || getAdminCopy(language).language;
  return (
    <label className={variant === "header" ? "site-header-language" : "language-picker relative inline-flex min-w-0 items-center"}>
      <Globe2
        aria-hidden="true"
        className={variant === "header" ? "site-header-language-icon" : "pointer-events-none absolute left-3 h-4 w-4"}
      />
      <span className="sr-only">{translatedLabel}</span>
      <Select
        aria-label={translatedLabel}
        value={language}
        onValueChange={value => setLanguage(value as Language)}
        className={variant === "header" ? "site-header-language-select" : `min-w-0 cursor-pointer rounded-lg bg-transparent py-2.5 pl-9 pr-7 text-xs font-medium outline-none sm:text-sm ${compact ? "w-[116px]" : "w-[140px]"}`}
      >
        {languages.map((item) => (
          <option key={item.code} value={item.code}>
            {item.name}
          </option>
        ))}
      </Select>
    </label>
  );
}
