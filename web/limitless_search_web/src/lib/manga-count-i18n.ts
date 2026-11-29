import type { Language } from "./locale";
import { mangaNumber, mangaPlural } from "./manga/format";
type CountKey = "results" | "chapters" | "selected" | "retryIn";
type Forms = Partial<Record<Intl.LDMLPluralRule, string>> & { other: string };
const rows: Record<Language, Record<CountKey, Forms>> = {
  zh: { results: { other: "{n} 部作品" }, chapters: { other: "{n} 章" }, selected: { other: "已选 {n} 章" }, retryIn: { other: "{n} 秒后可重试" } },
  "zh-TW": { results: { other: "{n} 部作品" }, chapters: { other: "{n} 章" }, selected: { other: "已選 {n} 章" }, retryIn: { other: "{n} 秒後可重試" } },
  en: { results: { one: "{n} title", other: "{n} titles" }, chapters: { one: "{n} chapter", other: "{n} chapters" }, selected: { one: "{n} chapter selected", other: "{n} chapters selected" }, retryIn: { one: "Retry in {n} second", other: "Retry in {n} seconds" } },
  ja: { results: { other: "{n} 作品" }, chapters: { other: "{n} 章" }, selected: { other: "{n} 章を選択" }, retryIn: { other: "{n} 秒後に再試行" } },
  ru: { results: { one: "{n} произведение", few: "{n} произведения", many: "{n} произведений", other: "{n} произведения" }, chapters: { one: "{n} глава", few: "{n} главы", many: "{n} глав", other: "{n} главы" }, selected: { one: "Выбрана {n} глава", few: "Выбраны {n} главы", many: "Выбрано {n} глав", other: "Выбрано {n} главы" }, retryIn: { one: "Повтор через {n} секунду", few: "Повтор через {n} секунды", many: "Повтор через {n} секунд", other: "Повтор через {n} секунды" } },
  fr: { results: { one: "{n} titre", other: "{n} titres" }, chapters: { one: "{n} chapitre", other: "{n} chapitres" }, selected: { one: "{n} chapitre sélectionné", other: "{n} chapitres sélectionnés" }, retryIn: { one: "Réessayer dans {n} seconde", other: "Réessayer dans {n} secondes" } },
};
export function mangaCountText(key: CountKey, count: number, language: Language): string {
  const forms = rows[language][key];
  return (forms[mangaPlural(count, language)] ?? forms.other).replaceAll("{n}", mangaNumber(count, language));
}
export function mangaShowingText(shown: number, total: number, language: Language): string {
  if (language === "ru") return `Главы: ${mangaNumber(shown, language)} / ${mangaNumber(total, language)}`;
  const counts = mangaCountText("chapters", total, language);
  return ({ zh: "已显示 {shown} / {total}", "zh-TW": "已顯示 {shown} / {total}", en: "Showing {shown} / {total}", ja: "{total}中 {shown} 章を表示", fr: mangaPlural(total, language) === "one" ? "{shown} / {total} affiché" : "{shown} / {total} affichés" })[language].replaceAll("{shown}", mangaNumber(shown, language)).replaceAll("{total}", counts);
}
