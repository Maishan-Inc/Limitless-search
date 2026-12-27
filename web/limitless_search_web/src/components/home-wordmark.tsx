import { useId, type CSSProperties } from "react";
import { spectrum } from "./home-motion";
import { letterPaths, wordmarkRuns } from "./home-wordmark-paths";

export function HomeWordmark() {
  const id = useId();
  return <div className="home-finale" id="wordmark">
    <p className="home-wordmark" lang="en">
      <span className="sr-only">Limitless Search 2.0</span>
      {wordmarkRuns.map(({ width, glyphs }) => <svg key={width} aria-hidden="true" focusable="false" viewBox={`0 0 ${width} 94`}
        style={{ "--word-width": width } as CSSProperties}>
        <defs><linearGradient id={id + width} x2="100%" y2="85%">
          {spectrum.map((color, i) => <stop key={i} offset={i / (spectrum.length - 1)} stopColor={color} />)}
        </linearGradient></defs>
        {glyphs.map(([letter, x]) => <g key={x} transform={`translate(${x})`}>
          <path className="home-letter-guide" d={letterPaths[letter]} />
          <path className="home-letter-ink" d={letterPaths[letter]} pathLength="1" stroke={"url(#" + id + width + ")"} />
        </g>)}
      </svg>)}
    </p>
  </div>;
}
