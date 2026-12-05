"use client";

import { useEffect, useId, useRef, type CSSProperties } from "react";
import { motion, useMotionValue, useSpring, type MotionStyle } from "framer-motion";
import { LoginCoverWall } from "./member/login-cover-wall";
import { letterPaths, wordmarkRuns } from "./home-wordmark-paths";

export function HomeWordmark() {
  const stageRef = useRef<HTMLDivElement>(null);
  const letteringRef = useRef<HTMLParagraphElement>(null);
  const scrollProgress = useMotionValue(0);
  const inkProgress = useSpring(scrollProgress, { stiffness: 16, damping: 8 });
  const id = useId();

  useEffect(() => {
    const stage = stageRef.current, lettering = letteringRef.current;
    if (!stage || !lettering) return;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let nearby = false, frame = 0;

    const draw = () => {
      frame = 0;
      let progress = 1;
      if (!reducedMotion.matches) {
        const height = document.documentElement.clientHeight;
        const entered = height - lettering.getBoundingClientRect().top;
        const remaining = document.documentElement.scrollHeight - height - window.scrollY;
        // Even a short footer leaves enough scroll distance to finish the lettering.
        const travel = Math.max(1, Math.min(height * .8, entered + remaining));
        progress = Math.min(1, Math.max(0, entered / travel));
      }
      scrollProgress.set(progress);
      if (reducedMotion.matches) inkProgress.jump(1);
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(draw); };
    const scroll = () => { if (nearby && !reducedMotion.matches) schedule(); };
    const visibility = new IntersectionObserver(([entry]) => {
      nearby = entry.isIntersecting;
      stage.toggleAttribute("data-covers-active", nearby);
      schedule();
    }, { rootMargin: "100px 0px" });
    const layout = new ResizeObserver(scroll);
    visibility.observe(stage);
    layout.observe(document.body);
    window.addEventListener("scroll", scroll, { passive: true });
    window.addEventListener("resize", schedule);
    reducedMotion.addEventListener("change", schedule);
    draw();
    return () => {
      cancelAnimationFrame(frame);
      visibility.disconnect();
      layout.disconnect();
      window.removeEventListener("scroll", scroll);
      window.removeEventListener("resize", schedule);
      reducedMotion.removeEventListener("change", schedule);
    };
  }, [scrollProgress, inkProgress]);

  return <motion.div className="home-ink-wall" id="wordmark" ref={stageRef}
    style={{ "--ink-progress": inkProgress } as MotionStyle}>
    <LoginCoverWall placement="wordmark" />
    <p className="home-wordmark" lang="en" ref={letteringRef}>
      <span className="sr-only">Limitless Search 2.0</span>
      {wordmarkRuns.map(({ width, glyphs }, row) => <svg key={width} aria-hidden="true" focusable="false" viewBox={`0 0 ${width} 94`}
        style={{ "--word-width": width } as CSSProperties}>
        <defs>{Array.from(new Set(glyphs.map(([letter]) => letter))).map(letter =>
          <path key={letter} id={`${id}-${row}-${letter}`} d={letterPaths[letter]} pathLength="1" />)}</defs>
        {glyphs.map(([letter, x]) => {
          const shape = `#${id}-${row}-${letter}`;
          return <g key={x} transform={`translate(${x})`}>
            <use className="home-letter-edge" href={shape} />
            <use className="home-pencil-letter" href={shape} />
            <use className="home-ink-letter" href={shape} />
          </g>;
        })}
      </svg>)}
    </p>
  </motion.div>;
}
