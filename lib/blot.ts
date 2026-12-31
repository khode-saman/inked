// The drawing and ranking rules.
import type { Network } from './network';

export const WEEKS = 52;

/** 0-15 per week. The wallet's busiest week is always 15, so every wallet gets a full-sized blot; colour carries the rank. */
export const weekLevels = (weeks: number[]) => {
  const max = Math.max(1, ...weeks);
  return weeks.map((n) => (n <= 0 ? 0 : Math.max(1, Math.round(15 * Math.sqrt(n / max)))));
};

export const topTenths = (rank: number, total: number) => Math.floor((rank * 1000 + total - 1) / total);

export const topPercent = (rank: number, total: number) => {
  const t = topTenths(rank, total);
  return `${Math.floor(t / 10)}.${t % 10}`;
};

// color fills the share card; glow is the same tier on the dark page, brighter the higher it ranks.
export const TIERS = [
  { max: 10, name: 'Abyss', color: '#160F1F', glow: '#F4F3F9' },
  { max: 50, name: 'Midnight', color: '#3A1C8C', glow: '#C3AEFF' },
  { max: 200, name: 'Deep', color: '#5B2BD0', glow: '#9B70FF' },
  { max: 500, name: 'Tide', color: '#7132F5', glow: '#7C40FF' },
  { max: 1000, name: 'Shallows', color: '#9A78F8', glow: '#6A48C8' },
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
