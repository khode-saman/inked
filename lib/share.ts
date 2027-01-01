// What a shared link carries: the picture's numbers and nothing that names the wallet.
// The rank isn't in it; the server works that out from the transaction count.
import { WEEKS, weekLevels } from './blot';
import { DAYS, STYLES, readYear, shade } from './year';

export type Shared = {
  txs: number;
  activeDays: number;
  activeWeeks: number;
  streak: number;
  busiestDay: number;
  style: string;
  levels: number[]; // 0-15 per week
  shades: number[]; // 0-4 per day
};

const HEAD = 11;
const LEVELS = WEEKS / 2;
const SHADES = Math.ceil((DAYS * 3) / 8);
const SIZE = HEAD + LEVELS + SHADES;

export function toToken(w: { days: number[]; weeks: number[]; activeWeeks: number; since: number | null }) {
  const y = readYear(w.days, w.since);
  const b = new Uint8Array(SIZE);
  const v = new DataView(b.buffer);
  b[0] = 1; // format version
  v.setUint32(1, Math.min(y.txs, 0xffffffff));
  v.setUint16(5, (y.activeDays << 6) | w.activeWeeks);
  v.setUint16(7, y.streak);
  v.setUint16(9, (y.busiestDay.index << 4) | STYLES.indexOf(y.style.name));
  weekLevels(w.weeks).forEach((l, i) => (b[HEAD + (i >> 1)] |= l << (i % 2 ? 4 : 0)));
  w.days.forEach((n, i) => {
    const s = shade(n, y.busiestDay.txs);
    for (let k = 0; k < 3; k++) if ((s >> k) & 1) b[HEAD + LEVELS + ((i * 3 + k) >> 3)] |= 1 << ((i * 3 + k) & 7);
  });
  return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function fromToken(token: string): Shared | null {
  if (!/^[\w-]{1,400}$/.test(token)) return null;
  let b: Uint8Array;
  try {
    b = Uint8Array.from(atob(token.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
  if (b.length !== SIZE || b[0] !== 1) return null;
  const v = new DataView(b.buffer);
  const counts = v.getUint16(5);
  const day = v.getUint16(9);
  const s: Shared = {
    txs: v.getUint32(1),
    activeDays: counts >> 6,
    activeWeeks: counts & 63,
    streak: v.getUint16(7),
    busiestDay: day >> 4,
    style: STYLES[day & 15],
    levels: Array.from({ length: WEEKS }, (_, i) => (b[HEAD + (i >> 1)] >> (i % 2 ? 4 : 0)) & 15),
    shades: Array.from({ length: DAYS }, (_, i) =>
      [0, 1, 2].reduce((a, k) => a | (((b[HEAD + LEVELS + ((i * 3 + k) >> 3)] >> ((i * 3 + k) & 7)) & 1) << k), 0),
    ),
  };
  const sane = s.txs > 0 && s.style && s.busiestDay < DAYS && s.activeDays <= DAYS && s.streak <= s.activeDays && s.shades.every((x) => x <= 4);
  return sane ? s : null;
}
