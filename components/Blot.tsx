'use client';
import { useEffect, useRef, useState } from 'react';
import { WEEKS } from '@/lib/blot';

const CHAIN_Y = 425;
const SIZE = 46;
const PITCH = 70;
const BLOCKS = 7;
const FRAME = 1000 / 40; // full speed while someone plays with it
const SPLASH = 32;

const clamp = (x: number) => Math.min(1, Math.max(0, x));
/** Progress through the part of a second between a and b, eased at both ends. */
const during = (p: number, a: number, b: number) => {
  const t = clamp((p - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const turnBy = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const range = (n: number) => Array.from({ length: n }, (_, i) => i);

/**
 * The blot, alive. Its arms sway, and once a second (Ink's block time) a drop runs down the
 * lowest arm, breaks off, squares up into a block and joins the chain.
 * Ink follows the pointer, a press splashes it, and dragging flings drops that find their way back.
 * Resting shape and colours follow lib/blot.ts, which draws the still version for the card.
 */
type Core = { small: string; big: string; under: string; color: string };
export default function Blot({ levels, color, label, core }: { levels: number[]; color: string; label?: string; core?: Core | null }) {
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
    const [finger] = all<SVGCircleElement>('.finger');
    const splashes = all<SVGCircleElement>('.splash');
    const still = matchMedia('(prefers-reduced-motion: reduce)');

    const shown = range(WEEKS).map(() => 0);
    const speed = range(WEEKS).map(() => 0);
    let sway = 0;

    // Play: a bead of ink trails the pointer, arms bend and stretch towards it.
    const bend = range(WEEKS).map(() => 0);
    const reach = range(WEEKS).map(() => 0);
    const pointer = { x: 0, y: 0, on: false, down: false };
    const bead = { x: 0, y: 0, r: 0 };
    type Drop = { x: number; y: number; vx: number; vy: number; r: number; age: number };
    let flying: Drop[] = [];
    let lastFling = 0;

    const place = (e: PointerEvent) => {
      const m = root.getScreenCTM();
      if (!m) return { x: 0, y: 0 };
      const { x, y } = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
      return { x: Math.max(-360, Math.min(360, x)), y: Math.max(-360, Math.min(380, y)) };
    };
    const throwDrop = (x: number, y: number, vx: number, vy: number) => {
      flying.push({ x, y, vx, vy, r: 13 + Math.random() * 11, age: 0 });
      if (flying.length > SPLASH) flying.shift();
    };
    const idle = () => pausedRef.current || still.matches;
    const onMove = (e: PointerEvent) => {
      const to = place(e);
      if (!pointer.on) Object.assign(bead, to);
      if (pointer.down && !idle() && e.timeStamp - lastFling > 45) {
        const dx = to.x - pointer.x;
        const dy = to.y - pointer.y;
        if (Math.hypot(dx, dy) > 6) {
          lastFling = e.timeStamp;
          throwDrop(to.x, to.y, dx * 14 + (Math.random() - 0.5) * 160, dy * 14 + (Math.random() - 0.5) * 160);
        }
      }
      Object.assign(pointer, to, { on: true });
    };
    const onDown = (e: PointerEvent) => {
      onMove(e);
      pointer.down = true;
      if (idle()) return;
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2 + Math.random() * 0.5;
        const v = 750 + Math.random() * 950;
        throwDrop(pointer.x, pointer.y, Math.sin(a) * v, -Math.cos(a) * v);
      }
      for (let i = 0; i < WEEKS; i++) if (shown[i] > 0.3) speed[i] += 35 + Math.random() * 70;
    };
    const onUp = (e: PointerEvent) => {
      pointer.down = false;
      if (e.pointerType !== 'mouse') pointer.on = false;
    };
    const onLeave = () => Object.assign(pointer, { on: false, down: false });
    root.addEventListener('pointermove', onMove);
    root.addEventListener('pointerdown', onDown);
    root.addEventListener('pointerup', onUp);
    root.addEventListener('pointerleave', onLeave);
    root.addEventListener('pointercancel', onLeave);

    const play = (dt: number) => {
      const follow = 1 - Math.exp(-dt * 14);
      bead.x += (pointer.x - bead.x) * follow;
      bead.y += (pointer.y - bead.y) * follow;
      const size = pointer.on && dt > 0 ? (pointer.down ? 40 : 28) : 0;
      bead.r = dt > 0 ? bead.r + (size - bead.r) * (1 - Math.exp(-dt * 9)) : 0;
      finger.setAttribute('cx', bead.x.toFixed(1));
      finger.setAttribute('cy', bead.y.toFixed(1));
      finger.setAttribute('r', bead.r.toFixed(1));

      const far = Math.hypot(bead.x, bead.y);
      const towards = Math.atan2(bead.x, -bead.y);
      const pull = (bead.r / 28) * clamp((far - 40) / 80);
      for (let i = 0; i < WEEKS; i++) {
        const off = turnBy(towards - (i / WEEKS) * Math.PI * 2);
        const near = Math.min(1.2, pull) * Math.exp(-((off / 0.42) ** 2));
        const len = 120 + Math.max(0, shown[i]) * 12;
        const ease = dt > 0 ? 1 - Math.exp(-dt * 8) : 1;
        bend[i] += (off * near * 0.5 * (180 / Math.PI) - bend[i]) * ease;
        reach[i] += (Math.max(0, Math.min(far, 330) - len) * Math.min(1, near) * 0.75 - reach[i]) * ease;
      }

      if (dt === 0) flying = [];
      flying = flying.filter((d) => {
        d.age += dt;
        // Out fast, then drawn home, and swallowed by the core.
        const home = 2 + d.age * 12;
        const drag = Math.exp(-dt * 1.9);
        d.vx = (d.vx - d.x * home * dt) * drag;
        d.vy = (d.vy - d.y * home * dt) * drag;
        d.x += d.vx * dt;
        d.y += d.vy * dt;
        if (Math.abs(d.x) > 360) { d.x = Math.sign(d.x) * 360; d.vx *= -0.5; }
        if (d.y > 385 || d.y < -360) { d.y = d.y > 0 ? 385 : -360; d.vy *= -0.5; }
        return !(d.age > 0.7 && Math.hypot(d.x, d.y) < 85) && d.age < 6;
      });
      splashes.forEach((el, k) => {
        const d = flying[k];
        el.style.display = d ? '' : 'none';
        if (!d) return;
        el.setAttribute('cx', d.x.toFixed(1));
        el.setAttribute('cy', d.y.toFixed(1));
        el.setAttribute('r', d.r.toFixed(1));
      });
    };

    const draw = (dt: number, clock: number) => {
      const second = Math.floor(clock);
      const p = clock - second;
      sway += dt;
      play(dt);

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
        const len = 120 + l * 12 + Math.sin(sway * 1.3 + i * 2.4) * move + reach[i];
        const angle = (i * 360) / WEEKS + Math.sin(sway * 0.8 + i * 1.7) * 1.4 + bend[i];
        const turn = `rotate(${angle.toFixed(2)})`;
        arms[i].setAttribute('d', `M0-90V-${len.toFixed(1)}`);
        arms[i].setAttribute('transform', turn);
        if (dot) {
          const float = 26 + (i % 3) * 9 + Math.sin(sway * 1.7 + i) * 5;
          dots[i].setAttribute('cy', (-(120 + l * 12) - reach[i] - float).toFixed(1));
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
      if (!pointer.on && !flying.length && now - last < FRAME - 2) return;
      const dt = Math.min(0.04, (now - last) / 1000);
      last = now;
      if (still.matches) draw(0, Math.floor(Date.now() / 1000));
      else if (!pausedRef.current) draw(dt, (clock = Date.now() / 1000));
      else if (target.current.some((l, i) => Math.abs(l - shown[i]) > 0.05)) draw(0, clock); // new wallet while paused
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      root.removeEventListener('pointermove', onMove);
      root.removeEventListener('pointerdown', onDown);
      root.removeEventListener('pointerup', onUp);
      root.removeEventListener('pointerleave', onLeave);
      root.removeEventListener('pointercancel', onLeave);
    };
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
            <circle className="finger" stroke="none" r="0" />
            {range(SPLASH).map((i) => <circle key={i} className="splash" stroke="none" style={{ display: 'none' }} />)}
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
        {core && (
          <g className="core-text" style={{ fill: core.color }}>
            <text y="-34" className="core-small">{core.small}</text>
            <text y="19" className="core-big" style={{ fontSize: core.big.length > 4 ? 44 : 56 }}>{core.big}</text>
            <text y="50" className="core-small">{core.under}</text>
          </g>
        )}
        <g className="caption" style={{ opacity: 0 }}>
          <text x="46" y={CHAIN_Y - 6}>Ink block</text>
          <text className="number" x="46" y={CHAIN_Y + 24} />
        </g>
      </svg>
      <div className="controls">
        <span>{paused ? '' : 'Touch the ink'}</span>
        <button className="pause" onClick={() => setPaused((x) => !x)}>{paused ? 'Play animation' : 'Pause animation'}</button>
      </div>
    </div>
  );
}
