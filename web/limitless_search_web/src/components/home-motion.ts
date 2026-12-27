import { useSyncExternalStore } from "react";

// A wide touch-only device (including a phone in landscape) stays static.
const desktopMotion = "(min-width: 1024px) and (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)";

function subscribe(update: () => void) {
  const query = window.matchMedia(desktopMotion);
  query.addEventListener("change", update);
  return () => query.removeEventListener("change", update);
}

export const useHomeMotion = () => useSyncExternalStore(subscribe,
  () => window.matchMedia(desktopMotion).matches, () => false);

export const spectrum = ["#ff477f", "#ff8848", "#ffc940", "#43d68a", "#13c7ec", "#5776ff", "#a060ff", "#ff477f"];
