import { languageToLocale, type Language } from "../locale";
export const mangaNumber = (value: number, language: Language, options?: Intl.NumberFormatOptions) => new Intl.NumberFormat(languageToLocale(language), options).format(value);
export const mangaPlural = (value: number, language: Language) => new Intl.PluralRules(languageToLocale(language)).select(value);
/** UI dates follow the browser's time zone. Evidence dates use Asia/Shanghai separately. */
export function mangaDate(value: string | number, language: Language, options: Intl.DateTimeFormatOptions = { dateStyle: "medium", timeStyle: "short" }): string | null {
  const date = typeof value === "number" ? value : Date.parse(value);
  if (!Number.isFinite(date)) return null;
  try { return new Intl.DateTimeFormat(languageToLocale(language), options).format(date); } catch { return null; }
}
/** Accept only an unambiguous source timestamp, never a retrieval/cache time. */
export function sourceUpdatedTime(value: string | undefined): number | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(value)) return null;
  const time = Date.parse(value);
  const [year, month, day] = value.slice(0, 10).split("-").map(Number);
  const [hour, minute, second] = value.slice(11, 19).split(":").map(Number);
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return Number.isFinite(time) && year >= 1000 && month >= 1 && month <= 12 && day >= 1 && day <= days && hour < 24 && minute < 60 && second < 60 ? time : null;
}
