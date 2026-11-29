/** Shared by the existing language store and formatters without importing React. */
export type Language = "zh" | "zh-TW" | "en" | "ja" | "ru" | "fr";
export const LANGUAGE_CODES = ["zh", "zh-TW", "en", "ja", "ru", "fr"] as const satisfies readonly Language[];
export const isLanguage = (value: unknown): value is Language => typeof value === "string" && (LANGUAGE_CODES as readonly string[]).includes(value);
export const languageToLocale = (language: Language) => language === "zh" ? "zh-CN" : language;
