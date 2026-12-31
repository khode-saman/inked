// The drawing and ranking rules. contracts/Inked2026.sol repeats them exactly
// (scripts/test.mjs compares the two), so the page shows the picture that gets minted.
import type { Network } from './network';

export const WEEKS = 52;

export type Stats = {
  levels: bigint;
  calendar: readonly bigint[];
  txs: number;
  since: number;
  activeDays: number;
  streak: number;
  activeWeeks: number;
  rank: number;
  total: number;
};

/** 365 day shades (0-4), 3 bits each, 85 to a word. */
export const packDays = (shades: number[]) =>
  Array.from({ length: 5 }, (_, w) =>
    shades.slice(w * 85, w * 85 + 85).reduce((acc, v, i) => acc | (BigInt(v) << BigInt(i * 3)), BigInt(0)),
  );

/** 0-15 per week. The wallet's busiest week is always 15, so every wallet gets a full-sized blot; colour carries the rank. */
export const weekLevels = (weeks: number[]) => {
  const max = Math.max(1, ...weeks);
  return weeks.map((n) => (n <= 0 ? 0 : Math.max(1, Math.round(15 * Math.sqrt(n / max)))));
};

export const packLevels = (weeks: number[]) =>
  weekLevels(weeks).reduce((acc, l, i) => acc | (BigInt(l) << BigInt(i * 4)), BigInt(0));

export const topTenths = (rank: number, total: number) => Math.floor((rank * 1000 + total - 1) / total);

export const topPercent = (rank: number, total: number) => {
  const t = topTenths(rank, total);
  return `${Math.floor(t / 10)}.${t % 10}`;
};

export const TIERS = [
  { max: 10, name: 'Abyss', color: '#160F1F' },
  { max: 50, name: 'Midnight', color: '#3A1C8C' },
  { max: 200, name: 'Deep', color: '#5B2BD0' },
  { max: 500, name: 'Tide', color: '#7132F5' },
  { max: 1000, name: 'Shallows', color: '#9A78F8' },
] as const;

export const tierOf = (rank: number, total: number) => {
  const t = topTenths(rank, total);
  return TIERS.find((x) => t <= x.max) ?? TIERS[4];
};

/** Rank 1 = most transactions. Wallets with the same count share a rank. */
export function rankOf(value: number, hist: Network['txs']) {
  let above = 0;
  let total = 0;
  for (const [v, wallets] of hist) {
    total += wallets;
    if (v > value) above += wallets;
  }
  return { rank: Math.min(above + 1, total), total };
}

const rotation = (i: number) => {
  const m = Math.floor((i * 360000) / WEEKS);
  return `${Math.floor(m / 1000)}.${String(m % 1000).padStart(3, '0')}`;
};

export const unpackLevels = (levels: bigint) =>
  Array.from({ length: WEEKS }, (_, i) => Number((levels >> BigInt(i * 4)) & BigInt(15)));

/** Drawn around 0,0; reaches about 345 units out. Fractional levels are fine while animating. */
export function blot(levels: number[], color: string, filterId = 'g') {
  let arms = '';
  let drops = '';
  for (let i = 0; i < WEEKS; i++) {
    const l = levels[i];
    if (l <= 0) continue;
    const len = 120 + l * 12;
    const rot = rotation(i);
    arms += `<path d="M0-90V-${len}" transform="rotate(${rot})"/>`;
    if (l > 6) drops += `<circle cy="-${len + 26 + (i % 3) * 9}" r="${Math.floor(l / 2)}" transform="rotate(${rot})"/>`;
  }
  return `<filter id="${filterId}" x="-400" y="-400" width="800" height="800" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB"><feGaussianBlur stdDeviation="9"/><feColorMatrix values="1 0 0 0 0 0 1 0 0 0 0 0 1 0 0 0 0 0 22 -9"/></filter><g fill="${color}" stroke="${color}" stroke-width="19" stroke-linecap="round"><g filter="url(#${filterId})"><circle r="104"/>${arms}</g><g stroke="none">${drops}</g></g>`;
}

/** The NFT, exactly as the contract draws it. */
export function image(s: Stats) {
  const tier = tierOf(s.rank, s.total);
  const pale = topTenths(s.rank, s.total) > 500;
  const text = pale ? '#160F1F' : '#F4F3F9';
  const paths = ['', '', '', '', ''];
  for (let i = 0; i < 365; i++) {
    const shade = Number((s.calendar[Math.floor(i / 85)] >> BigInt((i % 85) * 3)) & BigInt(7));
    const at = i + 3;
    paths[Math.min(4, shade)] += `M${110 + Math.floor(at / 7) * 15} ${830 + (at % 7) * 15}h0`;
  }
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1000"><rect width="1000" height="1000" fill="${tier.color}"/><g transform="translate(500 335) scale(.88)">${blot(unpackLevels(s.levels), '#F4F3F9')}</g><g font-family="Plus Jakarta Sans,Arial,sans-serif" text-anchor="middle" font-weight="700">` +
    `<g fill="${pale ? text : tier.color}"><text x="500" y="303" font-size="30">Top</text><text x="500" y="357" font-size="54" font-weight="800">${topPercent(s.rank, s.total)}%</text><text x="500" y="391" font-size="24">on Ink</text></g>` +
    `<g fill="${text}"><text x="500" y="738" font-size="84" font-weight="800">${tier.name}</text><text x="500" y="790" font-size="30">${s.txs.toLocaleString('en-US')} transaction${s.txs === 1 ? '' : 's'}, ${s.activeDays} active day${s.activeDays === 1 ? '' : 's'}</text><text x="500" y="974" font-size="24">Inked 2026</text></g></g>` +
    `<g stroke="${text}" stroke-linecap="round" fill="none"><path opacity=".35" stroke-width="4" d="${paths[0]}"/>${[8, 10, 12, 14].map((w, i) => `<path stroke-width="${w}" d="${paths[i + 1]}"/>`).join('')}</g></svg>`
  );
}
