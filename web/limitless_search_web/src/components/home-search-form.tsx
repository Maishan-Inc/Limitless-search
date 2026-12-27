"use client";
import { Select } from "@/components/ui/select";

import type { FormEventHandler, ReactNode } from "react";
import { ArrowRight, LoaderCircle, Search } from "lucide-react";
import { useLanguage } from "@/lib/i18n";
import type { HomeSearchType } from "@/lib/home-search";
import { siteCopy } from "@/lib/site-i18n";
import { novelCopy } from "@/lib/novels/copy";
import { mangaCopy } from "@/lib/manga-i18n";
import { BorderBeam } from "border-beam";
import { useTheme } from "next-themes";

function SearchBeam() {
  const { resolvedTheme } = useTheme();
  return <BorderBeam className="home-search-beam" size="md" colorVariant="colorful" strength={0.7}
    theme={resolvedTheme === "dark" ? "dark" : "light"} duration={5} borderRadius={18} aria-hidden="true"
    css={'[data-beam="{id}"] { --home-angle: var(--beam-angle-{id}); }'}>
    <span className="home-beam-glow" /><span className="home-beam-surface" />
  </BorderBeam>;
}

export function HomeSearchForm({ type, changeType, keyword, change, submit, loading = false, disabled = false, submitDisabled = disabled, invalid = false, descriptionId, inputId = "home-keyword", ready = true, beam = false, children }: {
  type: HomeSearchType; changeType: (type: HomeSearchType) => void; keyword: string; change: (value: string) => void; submit: FormEventHandler<HTMLFormElement>;
  loading?: boolean; disabled?: boolean; submitDisabled?: boolean; invalid?: boolean; descriptionId?: string;
  inputId?: string; ready?: boolean; beam?: boolean; children?: ReactNode;
}) {
  const { language, t } = useLanguage();
  const copy = siteCopy[language];
  const placeholder = type === "manga" ? mangaCopy[language].placeholder : type === "novel" ? novelCopy[language].placeholder : t.search.placeholder;
  return <form onSubmit={submit} className={`home-search-form${type === "manga" ? " manga-search-form" : ""}`} id="search-anchor-inline" aria-busy={loading || disabled} data-search-ready={ready} data-search-type={type}>
    <div className="home-search-line">
      {beam && <SearchBeam />}
      <label className="home-search-type">
        <span className="sr-only">{copy.type}</span>
        <Select aria-label={copy.type} value={type} onValueChange={value => changeType(value as HomeSearchType)}>
          <option value="cloud">{copy.cloud}</option>
          <option value="manga">{copy.manga}</option>
          <option value="novel">{novelCopy[language].name}</option>
        </Select>
      </label>
      <div className="home-search-field">
        <Search size={20} aria-hidden="true" />
        <input id={inputId} className="home-search-input" type="search" value={keyword} onChange={event => change(event.target.value)} placeholder={placeholder} aria-label={type === "manga" ? mangaCopy[language].keyword : placeholder} aria-invalid={invalid} aria-describedby={descriptionId} disabled={disabled} autoComplete="off" />
      </div>
      <button className="home-search-submit" type="submit" aria-label={t.search.cta} aria-busy={loading} disabled={submitDisabled || loading}>
        {loading ? <LoaderCircle size={18} className="animate-spin" aria-hidden="true" /> : <><span>{t.search.cta}</span><ArrowRight size={16} aria-hidden="true" /></>}
      </button>
    </div>
    {children}
  </form>;
}
