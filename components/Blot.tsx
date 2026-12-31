'use client';
import { useEffect, useRef } from 'react';
import { blot } from '@/lib/blot';

const DURATION = 900;
const ease = (t: number) => 1 - Math.pow(1 - t, 4);

/** Ink that spreads from whatever it was showing to the new shape. */
export default function Blot({ levels, color, label }: { levels: number[]; color: string; label?: string }) {
  const ref = useRef<SVGSVGElement>(null);
  const shown = useRef<number[]>(levels.map(() => 0));
  const key = levels.join();

  useEffect(() => {
    const el = ref.current!;
    const from = shown.current;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let frame = 0;
    let start = 0;
    const draw = (now: number) => {
      start ||= now;
      const t = still ? 1 : Math.min(1, (now - start) / DURATION);
      shown.current = levels.map((to, i) => from[i] + (to - from[i]) * ease(t));
      el.innerHTML = blot(shown.current, color, 'ink');
      if (t < 1) frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, color]);

  return <svg ref={ref} className="blot" viewBox="-370 -370 740 740" {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })} />;
}
