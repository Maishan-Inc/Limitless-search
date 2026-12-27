"use client";

import { useId, useLayoutEffect, useRef } from "react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { spectrum } from "./home-motion";

// Keep geometry in document pixels. Checkpoints map different perimeter lengths
// to the scroll space available for each card, including expanded details.
function measureRoute(main: HTMLElement, path: SVGPathElement, fromSearch: boolean) {
  const origin = main.getBoundingClientRect();
  const box = (element: Element) => {
    const rect = element.getBoundingClientRect();
    return {
      left: rect.left - origin.left, right: rect.right - origin.left,
      top: rect.top - origin.top, bottom: rect.bottom - origin.top,
      middle: rect.top + rect.height / 2 - origin.top,
      radius: parseFloat(getComputedStyle(element).borderTopLeftRadius),
    };
  };
  const cards = Array.from(main.querySelectorAll("[data-home-route-card]"), box);
  const feedback = box(main.querySelector('[data-home-route-loop="feedback"]')!);
  const about = box(main.querySelector("[data-home-route-bypass]")!);
  const support = box(main.querySelector('[data-home-route-loop="support"]')!);
  const word = box(main.querySelector(".home-wordmark svg")!);
  const search = main.querySelector(".home-hero-search .home-search-line");
  const center = origin.width / 2;
  const start = fromSearch && search ? box(search).bottom : cards[0].top - 28;
  let d = `M ${center} ${start}`;
  const offset = origin.top + window.scrollY;
  const focus = (window.innerHeight + offset) / 2;
  const startScroll = fromSearch ? 0 : Math.max(0, offset + start - focus);
  const points = [{ y: startScroll, distance: 0 }];
  function checkpoint(y: number) {
    path.setAttribute("d", d);
    points.push({ y: Math.max(points[points.length - 1].y + 1, offset + y - focus), distance: path.getTotalLength() });
  }

  // Trace top, outside edge and bottom. Only the gap between boxes bends.
  let x = center;
  cards.forEach(({ left, right, top, bottom, radius: r }, index) => {
    const sign = index % 2 ? -1 : 1;
    const side = sign === 1 ? left : right;
    const inner = sign === 1 ? right - r : left + r;
    const tangent = side + sign * r;
    const sweep = sign === 1 ? 0 : 1;
    const previous = cards[index - 1];
    if (previous) {
      const half = (x + inner) / 2;
      d += ` C ${half} ${previous.bottom} ${half} ${top} ${inner} ${top}`;
    } else {
      d += ` V ${top - r} q 0 ${r} ${-r} ${r} H ${inner}`;
    }
    checkpoint(top);
    d += ` H ${tangent} A ${r} ${r} 0 0 ${sweep} ${side} ${top + r}
      V ${bottom - r} A ${r} ${r} 0 0 ${sweep} ${tangent} ${bottom} H ${inner}`;
    checkpoint(bottom);
    x = inner;
  });

  // Mirror the lap for the sponsor. The connecting line stays outside About.
  function lap(panel: typeof feedback, sign: 1 | -1, previousY: number) {
    const { top, bottom, radius: r } = panel;
    const near = sign === 1 ? panel.left : panel.right;
    const far = sign === 1 ? panel.right : panel.left;
    const dx = sign * r, sweep = sign === 1 ? 0 : 1;
    const bridge = (previousY + top) / 2;
    // Turn in the gap so even a wide crossing never cuts into the panel.
    const turn = Math.min(r, (top - previousY) / 2);
    const step = sign * turn;
    d += ` V ${bridge - turn} q 0 ${turn} ${-step} ${turn}
      H ${near + step} q ${-step} 0 ${-step} ${turn} V ${top + r}`;
    // Give tall panels enough scroll distance for the lap on laptop screens.
    const height = bottom - top;
    const halfWindow = Math.min(height * .4, Math.max(112, (window.innerHeight - height - 96) / 2));
    checkpoint(panel.middle - halfWindow);
    d += ` V ${bottom - r} a ${r} ${r} 0 0 ${sweep} ${dx} ${r}
      H ${far - dx} a ${r} ${r} 0 0 ${sweep} ${dx} ${-r}
      V ${top + r} a ${r} ${r} 0 0 ${sweep} ${-dx} ${-r}
      H ${near + dx} a ${r} ${r} 0 0 ${sweep} ${-dx} ${r}`;
    checkpoint(panel.middle + halfWindow);
    d += ` V ${bottom - r}`;
    x = near;
    checkpoint(bottom);
  }
  lap(feedback, 1, cards[cards.length - 1].bottom);
  x = about.left - 20;
  d += ` C ${feedback.left} ${feedback.bottom + 32} ${x} ${about.top - 32} ${x} ${about.top} V ${about.bottom}`;
  checkpoint(about.bottom);
  lap(support, -1, about.bottom);
  const bridge = (support.bottom + word.middle) / 2;
  d += ` V ${support.bottom} C ${x} ${bridge} ${word.left - 32} ${bridge} ${word.left} ${word.middle}`;
  path.setAttribute("d", d);
  const last = points[points.length - 1].y;
  const finish = Math.min(offset + word.middle - window.innerHeight * .34, ScrollTrigger.maxScroll(window));
  // Reserve room for the lettering even on tall displays where the footer
  // is already visible as the beam leaves the sponsor.
  const remaining = Math.max(240, finish - last);
  const writing = Math.min(370, remaining * .66);
  points.push({ y: last + remaining - writing, distance: path.getTotalLength() });
  return { points, finish, writing };
}

// Draw only a small section of the invisible guide. A local gradient keeps the
// full spectrum on the beam on vertical edges and around the corners too.
function paintBeam(guide: SVGPathElement, beam: SVGPolylineElement, gradient: SVGLinearGradientElement, distance: number) {
  if (distance <= 0) {
    beam.removeAttribute("points");
    return;
  }
  const tail = Math.max(0, distance - 104);
  const points = [];
  for (let i = 0; i <= 16; i++) {
    points.push(guide.getPointAtLength(tail + (distance - tail) * i / 16));
  }
  const first = points[0], last = points[16];
  gradient.setAttribute("x1", String(first.x));
  gradient.setAttribute("y1", String(first.y));
  gradient.setAttribute("x2", String(last.x));
  gradient.setAttribute("y2", String(last.y));
  beam.setAttribute("points", points.map(point => `${point.x},${point.y}`).join(" "));
}

export function HomeLightTrail({ fromSearch }: { fromSearch: boolean }) {
  const id = useId();
  const svgRef = useRef<SVGSVGElement>(null);
  useLayoutEffect(() => {
    const svg = svgRef.current!, main = svg.parentElement!;
    const guide = svg.querySelector("path")!, beam = svg.querySelector("polyline")!;
    const gradient = svg.querySelector("linearGradient")!;
    const ink = Array.from(main.querySelectorAll<SVGPathElement>(".home-letter-ink"));
    gsap.registerPlugin(ScrollTrigger);
    const pen = { distance: 0 };
    const animation = gsap.timeline({ paused: true, defaults: { ease: "none" },
      onUpdate: () => paintBeam(guide, beam, gradient, pen.distance) });
    function layout() {
      const { points, finish, writing } = measureRoute(main, guide, fromSearch);
      animation.pause(0).clear();
      pen.distance = 0;
      for (let i = 1; i < points.length; i++) {
        const { y, distance } = points[i];
        animation.to(pen, { distance, duration: y - points[i - 1].y });
      }
      const start = animation.duration();
      const scale = writing / (116 + 15 * (ink.length - 1));
      animation.fromTo(svg, { opacity: 1 }, { opacity: 0, duration: 54 * scale }, start);
      animation.fromTo(ink, { strokeDashoffset: 1 }, { strokeDashoffset: 0, duration: 62 * scale, stagger: 15 * scale }, start);
      animation.fromTo(ink, { fillOpacity: 0 }, { fillOpacity: 1, duration: 46 * scale, stagger: 15 * scale }, start + 38 * scale);
      animation.fromTo(ink, { strokeOpacity: 1 }, { strokeOpacity: 0, duration: 44 * scale, stagger: 15 * scale }, start + 72 * scale);
      return { start: points[0].y, finish };
    }
    let range = layout();
    const trigger = ScrollTrigger.create({
      trigger: main, animation, scrub: .3,
      start: () => range.start, end: () => range.finish,
      onRefreshInit: () => { range = layout(); },
    });
    let frame = 0;
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => trigger.refresh());
    });
    observer.observe(main);
    for (const node of main.querySelectorAll("[data-home-route-card], .home-search-line, .home-wordmark, [data-home-route-loop]")) observer.observe(node);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      trigger.kill();
      animation.kill();
      gsap.set(ink, { clearProps: "fillOpacity,strokeDashoffset,strokeOpacity" });
    };
  }, [fromSearch]);

  return <svg ref={svgRef} className="home-trail" aria-hidden="true" focusable="false" fill="none">
    <defs>
      <path />
      <linearGradient id={id} gradientUnits="userSpaceOnUse">
        {spectrum.map((color, i) => <stop key={i} offset={i / (spectrum.length - 1)} stopColor={color}
          stopOpacity={Math.min(1, i / 3)} />)}
      </linearGradient>
      <polyline id={id + "-beam"} stroke={`url(#${id})`} strokeLinecap="round" strokeLinejoin="round" />
    </defs>
    <use className="home-trail-glow" href={`#${id}-beam`} strokeWidth="13" />
    <use href={`#${id}-beam`} strokeWidth="3.5" />
  </svg>;
}
