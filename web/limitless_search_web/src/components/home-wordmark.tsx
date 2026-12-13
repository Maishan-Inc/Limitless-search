"use client";

import { useEffect, useId, useRef, type CSSProperties } from "react";
import { animate, stagger, svg } from "animejs";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { LoginCoverWall } from "./member/login-cover-wall";
import { letterPaths, wordmarkRuns } from "./home-wordmark-paths";

export function HomeWordmark() {
  const stageRef = useRef<HTMLDivElement>(null);
  const letteringRef = useRef<HTMLParagraphElement>(null);
  const id = useId();

  useEffect(() => {
    const stage = stageRef.current, lettering = letteringRef.current;
    if (!stage || !lettering) return;

    const visibility = new IntersectionObserver(([entry]) => {
      stage.toggleAttribute("data-covers-active", entry.isIntersecting);
    }, { rootMargin: "100px 0px" });
    visibility.observe(stage);

    gsap.registerPlugin(ScrollTrigger);
    const media = gsap.matchMedia();
    media.add("(prefers-reduced-motion: no-preference)", () => {
      const paths = Array.from(lettering.querySelectorAll<SVGPathElement>(".home-ink-letter"));
      const drawing = animate(svg.createDrawable(paths), {
        draw: ["0 0", "0 1"],
        fillOpacity: { from: 0, to: 1, delay: 410, duration: 260 },
        duration: 650,
        delay: stagger(25),
        ease: "inOutQuad",
        autoplay: false,
      });
      const playhead = { progress: 0 };
      gsap.to(playhead, {
        progress: 1,
        ease: "none",
        onUpdate: () => { drawing.seek(playhead.progress * drawing.duration); },
        scrollTrigger: { trigger: lettering, start: "top bottom", end: "clamp(top 25%)", scrub: 0.7 },
      });

      return () => {
        drawing.revert();
        for (const path of paths) {
          for (const name of ["draw", "pathLength", "stroke-dasharray", "stroke-dashoffset"]) path.removeAttribute(name);
          path.style.removeProperty("stroke-linecap");
        }
      };
    });

    return () => {
      visibility.disconnect();
      media.revert();
    };
  }, []);

  return <div className="home-ink-wall" id="wordmark" ref={stageRef}>
    <LoginCoverWall placement="wordmark" />
    <p className="home-wordmark" lang="en" ref={letteringRef}>
      <span className="sr-only">Limitless Search 2.0</span>
      {wordmarkRuns.map(({ width, glyphs }, row) => <svg key={width} aria-hidden="true" focusable="false" viewBox={`0 0 ${width} 94`}
        style={{ "--word-width": width } as CSSProperties}>
        <defs>{Array.from(new Set(glyphs.map(([letter]) => letter))).map(letter =>
          <path key={letter} id={`${id}-${row}-${letter}`} d={letterPaths[letter]} />)}</defs>
        {glyphs.map(([letter, x]) => {
          const shape = `#${id}-${row}-${letter}`;
          return <g key={x} transform={`translate(${x})`}>
            <use className="home-letter-edge" href={shape} />
            <use className="home-pencil-letter" href={shape} />
            <path className="home-ink-letter" d={letterPaths[letter]} />
          </g>;
        })}
      </svg>)}
    </p>
  </div>;
}
