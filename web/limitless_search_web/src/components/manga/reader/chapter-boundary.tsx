"use client";

import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { usePathname } from "next/navigation";

/** Keep the mounted pages for a scroll turn, and reset them for links and browser history. */
export function useReaderSession() {
  const path = usePathname();
  const [session, setSession] = useState({ path, start: path, expected: "", key: 0 });
  if (session.path !== path) {
    setSession(path === session.expected
      ? { ...session, path, expected: "" }
      : { path, start: path, expected: "", key: session.key + 1 });
  }
  function replaceChapter(href: string) {
    const expected = new URL(href, window.location.href).pathname;
    setSession(previous => ({ ...previous, expected }));
    window.history.replaceState(null, "", href);
  }
  return { start: session.start, key: session.key, replaceChapter };
}

/** Preload one chapter ahead. Only promote it after a downward scroll crosses its first pixel. */
export function ChapterBoundary({ viewport, ready, onNear, onCross }: {
  viewport?: RefObject<HTMLDivElement | null>; ready: boolean; onNear: () => void; onCross: (offset: number) => void;
}) {
  const marker = useRef<HTMLDivElement>(null);
  const handlers = useRef({ ready, onNear, onCross });
  const check = useRef<() => void>(() => {});
  useLayoutEffect(() => { handlers.current = { ready, onNear, onCross }; check.current(); }, [ready, onNear, onCross]);
  useEffect(() => {
    const el = marker.current!, root = viewport?.current, target = root ?? window;
    const top = () => root ? root.scrollTop : window.scrollY;
    let previous = top(), waiting = false, promoted = false;
    const overshoot = () => (root?.getBoundingClientRect().top ?? 0) - el.getBoundingClientRect().bottom;
    const crossed = () => {
      if (!waiting || promoted || !handlers.current.ready || document.querySelector("dialog[open]")) return;
      const offset = overshoot();
      if (offset < -1) return;
      promoted = true;
      handlers.current.onCross(Math.max(0, offset));
    };
    const scroll = () => {
      const current = top();
      if (current !== previous) waiting = current > previous && overshoot() >= -1;
      previous = current;
      crossed();
    };
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) { observer.disconnect(); handlers.current.onNear(); }
    }, { root: root ?? null, rootMargin: "125% 0px" });
    observer.observe(el);
    check.current = crossed;
    target.addEventListener("scroll", scroll, { passive: true });
    return () => { check.current = () => {}; target.removeEventListener("scroll", scroll); observer.disconnect(); };
  }, [viewport]);
  return <div ref={marker} aria-hidden="true" className="reader-chapter-boundary" />;
}
