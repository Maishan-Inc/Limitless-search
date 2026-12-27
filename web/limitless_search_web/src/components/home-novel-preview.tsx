"use client";

import { useState } from "react";
import { ArrowLeft, ArrowRight, ArrowUpRight, BookOpen } from "lucide-react";
import { useLanguage } from "@/lib/i18n";
import { novelCopy } from "@/lib/novels/copy";
import { siteCopy } from "@/lib/site-i18n";

const webNovel = "https://ncode.syosetu.com/n6316bn/";
const excerpts = [
  "何ということもない普通の人生。",
  "暗い。真っ暗で何も見えない。",
  "現在、俺がスライムに転生して90日が経過した。",
] as const;

export function HomeNovelPreview() {
  const { language } = useLanguage();
  const copy = novelCopy[language];
  const demo = siteCopy[language].novelDemo;
  const [{ from, to, active }, setSelection] = useState({ from: 0, to: 1, active: 0 });

  const selectRange = (first: number, last: number) => {
    setSelection({ from: first, to: last, active: Math.max(first, Math.min(active, last)) });
  };

  return <section className="home-novel-demo" aria-labelledby="home-novel-demo-title" data-home-route-card>
    <div className="home-novel-demo-controls">
      <h3 id="home-novel-demo-title">{demo.title}</h3>
      <fieldset>
        <legend>{copy.range}</legend>
        <div className="home-novel-range">
          <label>{copy.from}
            <select value={from} onChange={event => {
              const first = Number(event.target.value);
              selectRange(first, Math.max(first, to));
            }}>
              {demo.chapters.map((title, i) => <option key={title} value={i}>{title}</option>)}
            </select>
          </label>
          <label>{copy.to}
            <select value={to} onChange={event => selectRange(from, Number(event.target.value))}>
              {demo.chapters.slice(from).map((title, i) => <option key={title} value={from + i}>{title}</option>)}
            </select>
          </label>
        </div>
      </fieldset>
    </div>

    <div className="home-novel-demo-stage">
      <div className="home-novel-demo-page">
        <div className="home-novel-demo-book">
          <BookOpen size={18} aria-hidden="true" />
          <span>{demo.book}</span>
        </div>
        <div className="home-novel-demo-excerpt" aria-live="polite" aria-atomic="true">
          <h4>{demo.chapters[active]}</h4>
          <blockquote lang="ja">{excerpts[active]}</blockquote>
        </div>
        <div className="home-novel-demo-actions">
          <button type="button" aria-label={copy.previous} disabled={active === from} onClick={() => setSelection({ from, to, active: active - 1 })}>
            <ArrowLeft size={17} aria-hidden="true" />
          </button>
          <a href={`${webNovel}${active + 1}/`} target="_blank" rel="noopener noreferrer">{demo.source}<ArrowUpRight size={14} aria-hidden="true" /></a>
          <button type="button" aria-label={copy.next} disabled={active === to} onClick={() => setSelection({ from, to, active: active + 1 })}>
            <ArrowRight size={17} aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  </section>;
}
