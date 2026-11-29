export async function register() {
  // The positive runtime branch is eliminated from the Edge compilation.
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const state = globalThis as typeof globalThis & { mangaLogCleanupTimer?: ReturnType<typeof setInterval> };
    if (state.mangaLogCleanupTimer) return;
    const { pruneMangaSearchLogs } = await import("./lib/manga-search-logs");
    const cleanup = () => { void pruneMangaSearchLogs().catch(error => console.error("Manga log expiry cleanup failed", error instanceof Error ? error.name : "unknown")); };
    cleanup();
    const timer = setInterval(cleanup, 60_000);
    state.mangaLogCleanupTimer = timer;
    timer.unref();
  }
}
