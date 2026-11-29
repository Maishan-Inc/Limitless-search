/** Same-tab writes and other tabs use one subscription, including existing reader progress. */
export const MANGA_LOCAL_EVENT = "limitless:manga:local-change";
type EventSurface = Pick<EventTarget, "addEventListener" | "removeEventListener" | "dispatchEvent">;

export function notifyMangaLocalChange(key: string): void {
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent(MANGA_LOCAL_EVENT, { detail: { key } }));
}

export function subscribeMangaLocalChanges(surface: EventSurface, keys: readonly string[], changed: () => void): () => void {
  const storage = (event: Event) => {
    const key = (event as StorageEvent).key;
    if (key === null || keys.includes(key)) changed();
  };
  const local = (event: Event) => {
    if (keys.includes((event as CustomEvent<{ key: string }>).detail?.key)) changed();
  };
  surface.addEventListener("storage", storage);
  surface.addEventListener(MANGA_LOCAL_EVENT, local);
  return () => {
    surface.removeEventListener("storage", storage);
    surface.removeEventListener(MANGA_LOCAL_EVENT, local);
  };
}

/** Serialize read/modify/write across cooperating tabs. The synchronous fallback rereads storage. */
export async function withMangaLocalLock<T>(work: () => T): Promise<T> {
  if (typeof navigator !== "undefined" && navigator.locks) return navigator.locks.request("limitless:manga:local-data:v1", work);
  return work();
}
