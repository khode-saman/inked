'use client';
import { useEffect, useRef, useState } from 'react';
import { WEEKS } from '@/lib/blot';

const CHAIN_Y = 425;
const SIZE = 46;
const PITCH = 70;
const BLOCKS = 7;
const FRAME = 1000 / 40;

const clamp = (x: number) => Math.min(1, Math.max(0, x));
/** Progress through the part of a second between a and b, eased at both ends. */
const during = (p: number, a: number, b: number) => {
  const t = clamp((p - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const range = (n: number) => Array.from({ length: n }, (_, i) => i);

/**
 * The blot, alive. Its arms sway, and once a second (Ink's block time) a drop runs down the
 * lowest arm, breaks off, squares up into a block and joins the chain.
 * Resting shape and colours follow lib/blot.ts, which draws the still version for the NFT.
 */
export default function Blot({ levels, color, label }: { levels: number[]; color: string; label?: string }) {
  const svg = useRef<SVGSVGElement>(null);
  const target = useRef(levels);
  target.current = levels;
  const [paused, setPaused] = useState(false);
  const pausedRef = useRef(false);
  pausedRef.current = paused;
  // Block number minus unix seconds: constant while blocks come once a second.
  const offset = useRef<number | null>(null);

  useEffect(() => {
    fetch('/api/block')
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then(({ number, ts }: { number: number; ts: number }) => {
        const now = Math.floor(Date.now() / 1000);
        // Trust the block's own time unless this device's clock is clearly off.
        const age = Math.abs(now - ts) < 30 ? now - ts : 0;
        offset.current = number + age - now;
      })
      .catch(() => {}); // The chain still runs, just without a number.
  }, []);

  useEffect(() => {
    const root = svg.current!;
    const all = <T extends Element>(q: string) => Array.from(root.querySelectorAll<T>(q));
    const arms = all<SVGPathElement>('.arm');
    const dots = all<SVGCircleElement>('.dot');
    const blocks = all<SVGGElement>('.block');
    const links = all<SVGRectElement>('.link');
    const [core] = all<SVGCircleElement>('.core');
    const drops = all<SVGRectElement>('.drop');
    const [caption] = all<SVGGElement>('.caption');
    const [number] = all<SVGTextElement>('.number');
    const still = matchMedia('(prefers-reduced-motion: reduce)');

    const shown = range(WEEKS).map(() => 0);
    const speed = range(WEEKS).map(() => 0);
    let sway = 0;

    const draw = (dt: number, clock: number) => {
      const second = Math.floor(clock);
      const p = clock - second;
      sway += dt;

      for (let i = 0; i < WEEKS; i++) {
        // A loose spring, so new ink splashes past its mark and settles.
        const to = target.current[i];
        if (dt === 0) {
          shown[i] = to;
          speed[i] = 0;
        } else {
          speed[i] += ((to - shown[i]) * 90 - speed[i] * 11) * dt;
          shown[i] += speed[i] * dt;
        }
        const l = Math.max(0, shown[i]);
        const visible = l > 0.15;
        arms[i].style.display = visible ? '' : 'none';
        const dot = l > 6;
        dots[i].style.display = dot ? '' : 'none';
        if (!visible) continue;
        const move = Math.min(l, 6) * 1.5;
        const len = 120 + l * 12 + Math.sin(sway * 1.3 + i * 2.4) * move;
        const angle = (i * 360) / WEEKS + Math.sin(sway * 0.8 + i * 1.7) * 1.4;
        const turn = `rotate(${angle.toFixed(2)})`;
        arms[i].setAttribute('d', `M0-90V-${len.toFixed(1)}`);
        arms[i].setAttribute('transform', turn);
        if (dot) {
          const float = 26 + (i % 3) * 9 + Math.sin(sway * 1.7 + i) * 5;
          dots[i].setAttribute('cy', (-(120 + l * 12) - float).toFixed(1));
          dots[i].setAttribute('r', (l / 2).toFixed(1));
          dots[i].setAttribute('transform', turn);
        }
      }

      // The core tightens as it lets the drop go.
      core.setAttribute('r', (104 + 5 * Math.sin(p * Math.PI * 2)).toFixed(1));

      const fall = clamp(p / 0.82);
      const y = 70 + (CHAIN_Y - 70) * fall * fall;
      const square = during(p, 0.6, 0.85);
      const w = 36 + (SIZE - 36) * square;
      const stretch = 1 + 0.35 * Math.sin(fall * Math.PI) * (1 - square);
      const h = w * stretch;
      const rx = w / 2 + (9 - w / 2) * square;
      for (const d of drops) {
        d.setAttribute('x', (-w / 2).toFixed(1));
        d.setAttribute('y', (y - h / 2).toFixed(1));
        d.setAttribute('width', w.toFixed(1));
        d.setAttribute('height', h.toFixed(1));
        d.setAttribute('rx', rx.toFixed(1));
      }

      const shift = during(p, 0.35, 0.75);
      const joined = during(p, 0.82, 1);
      blocks.forEach((b, i) => {
        const x = -(i + shift) * PITCH;
        b.setAttribute('transform', `translate(${x.toFixed(1)} ${CHAIN_Y})`);
        b.style.opacity = clamp((x + 375) / 150).toFixed(2);
        links[i].setAttribute('width', ((PITCH - SIZE + 4) * (i ? 1 : joined)).toFixed(1));
      });

      if (offset.current !== null) {
        const text = (second + offset.current).toLocaleString('en-US');
        if (number.textContent !== text) number.textContent = text;
        caption.style.opacity = '1';
      }
    };

    let frame = 0;
    let last = 0;
    let clock = Date.now() / 1000;
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      if (now - last < FRAME - 2) return;
      const dt = Math.min(0.04, (now - last) / 1000);
      last = now;
      if (still.matches) draw(0, Math.floor(Date.now() / 1000));
      else if (!pausedRef.current) draw(dt, (clock = Date.now() / 1000));
      else if (target.current.some((l, i) => Math.abs(l - shown[i]) > 0.05)) draw(0, clock); // new wallet while paused
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);

  return (
    <div className="living">
      <svg ref={svg} className="blot" viewBox="-370 -370 740 840" {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}>
        <filter id="ink" x="-400" y="-400" width="800" height="900" filterUnits="userSpaceOnUse" colorInterpolationFilters="sRGB">
          <feGaussianBlur stdDeviation="9" />
          <feColorMatrix values="1 0 0 0 0 0 1 0 0 0 0 0 1 0 0 0 0 0 22 -9" />
        </filter>
        <g className="wet" style={{ fill: color, stroke: color }}>
          <g filter="url(#ink)" strokeWidth="19" strokeLinecap="round">
            <circle className="core" r="104" />
            {range(WEEKS).map((i) => <path key={i} className="arm" style={{ display: 'none' }} />)}
            <rect className="drop" stroke="none" />
          </g>
          <g stroke="none">
            {range(WEEKS).map((i) => <circle key={i} className="dot" style={{ display: 'none' }} />)}
            {range(BLOCKS).map((i) => (
              <g key={i} className="block" style={{ opacity: 0 }}>
                <rect x={-SIZE / 2} y={-SIZE / 2} width={SIZE} height={SIZE} rx="9" />
                <rect className="link" x={SIZE / 2 - 2} y="-5" height="10" />
              </g>
            ))}
            <rect className="drop" />
          </g>
        </g>
        <g className="caption" style={{ opacity: 0 }}>
          <text x="46" y={CHAIN_Y - 6}>Ink block</text>
          <text className="number" x="46" y={CHAIN_Y + 24} />
        </g>
      </svg>
      <button className="pause" onClick={() => setPaused((x) => !x)}>{paused ? 'Play animation' : 'Pause animation'}</button>
    </div>
  );
}
