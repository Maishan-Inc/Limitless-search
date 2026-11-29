const settingsKey = "limitless:novels:reader-settings:v1";
const progressKey = (book: string) => "limitless:novels:progress:v1:" + book;

export const textSizes = [16, 18, 20, 22, 24, 28] as const;
export const backgrounds = ["theme", "paper", "dark"] as const;
export interface TextSettings {
  size: typeof textSizes[number];
  background: typeof backgrounds[number];
}
export const defaultTextSettings: TextSettings = { size: 20, background: "theme" };

export function readTextSettings(): TextSettings {
  try {
    const value = JSON.parse(localStorage.getItem(settingsKey) ?? "null");
    if (textSizes.includes(value?.size) && backgrounds.includes(value?.background)) return value;
  } catch {}
  return defaultTextSettings;
}

export function saveTextSettings(value: TextSettings) {
  try { localStorage.setItem(settingsKey, JSON.stringify(value)); } catch {}
}

export function readNovelProgress(book: string): { chapter: string; fraction: number } | undefined {
  try {
    const value = JSON.parse(localStorage.getItem(progressKey(book)) ?? "null");
    if (typeof value?.chapter === "string" && Number.isFinite(value.fraction) && value.fraction >= 0 && value.fraction <= 1) return value;
  } catch {}
}

export function saveNovelProgress(book: string, chapter: string, fraction: number) {
  try { localStorage.setItem(progressKey(book), JSON.stringify({ chapter, fraction })); } catch {}
}
