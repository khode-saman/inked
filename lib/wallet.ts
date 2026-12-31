import { createPublicClient, fallback, http, isAddress, getAddress, type Address } from 'viem';
import { ink } from 'viem/chains';
import { WEEKS, packDays, packLevels, rankOf } from './blot';
import { hasNetwork, network } from './network';
import { DAYS, median, readYear, shade } from './year';

const YEAR_START = Date.UTC(2026, 0, 1) / 1000;
const YEAR_END = Date.UTC(2027, 0, 1) / 1000;
const DAY = 86400;
// 52 weeks starting 1 January; the last one takes the leftover 31 December.
const weekOf = (day: number) => Math.min(WEEKS - 1, Math.floor(day / 7));
const weekStart = (week: number) => (week === WEEKS ? DAYS : week * 7);

const urls = process.env.INK_RPC_URL ? [process.env.INK_RPC_URL] : [];
const client = createPublicClient({
  chain: ink,
  transport: fallback(
    [...urls, ...ink.rpcUrls.default.http].map((u) =>
      http(u, { batch: { batchSize: 20 }, retryCount: 2, timeout: 12_000 }),
    ),
  ),
});

type Head = { number: number; ts: number };
export const head = async (n?: number): Promise<Head> => {
  const b = await client.getBlock(n === undefined ? {} : { blockNumber: BigInt(n) });
  return { number: Number(b.number), ts: Number(b.timestamp) };
};

const known = new Map<number, number>();

/** Last block with a timestamp before t. Ink makes one block a second, so the first guess normally lands. */
async function lastBlockBefore(t: number, latest: Head) {
  const hit = known.get(t);
  if (hit !== undefined) return hit;
  let lo = 0;
  let hi = latest.number;
  if (latest.ts < t) return latest.number;
  let guess = latest.number - (latest.ts - t) - 1;
  for (let step = 0; hi - lo > 1; step++) {
    if (step > 3 || guess <= lo || guess >= hi) guess = Math.floor((lo + hi) / 2);
    const [a, b] = await Promise.all([head(guess), head(guess + 1)]);
    if (a.ts < t && b.ts >= t) {
      known.set(t, guess);
      return guess;
    }
    if (a.ts >= t) hi = guess;
    else lo = guess + 1;
    guess += t - a.ts - 1;
  }
  known.set(t, lo);
  return lo;
}

/** Gives the last block before each day of 2026 began. Days still to come get the newest block. */
async function calendar(latest: Head) {
  const at = (day: number) => YEAR_START + day * DAY;
  const today = Math.min(DAYS, Math.floor((latest.ts - YEAR_START) / DAY));
  const first = await lastBlockBefore(YEAR_START, latest);
  const steady = (await lastBlockBefore(at(today), latest)) - first === today * DAY;
  return async (day: number) => {
    if (at(day) > latest.ts) return latest.number;
    return steady ? first + day * DAY : lastBlockBefore(at(day), latest);
  };
}

/** The day an account first sent something, for accounts older than 2026. Narrows 20 ways at a time. */
async function firstSeen(address: Address, before: number) {
  let lo = 0;
  let hi = before; // sent nothing by lo, something by hi
  while (hi - lo > 1) {
    const step = (hi - lo) / 20;
    const marks = Array.from({ length: 19 }, (_, i) => Math.floor(lo + step * (i + 1)));
    const counts = await Promise.all(marks.map((b) => sent(address, b)));
    const i = counts.findIndex((n) => n > 0);
    if (i === -1) lo = marks[18];
    else {
      hi = marks[i];
      if (i > 0) lo = marks[i - 1];
    }
  }
  return (await head(hi)).ts;
}

const sent = (address: Address, block: number) => client.getTransactionCount({ address, blockNumber: BigInt(block) });

export type WalletYear = {
  address: Address;
  weeks: number[]; // transactions sent per week
  days: number[]; // and per day
  txs: number;
  lifetime: number; // ever sent on Ink
  since: number | null; // unix time of its first transaction on Ink
  typical: number | null; // the median wallet's count for 2026
  activeWeeks: number;
  isContract: boolean;
  rank: number | null;
  total: number | null;
  activeWeeksBeat: number | null; // % of wallets active in fewer weeks
  through: number | null;
  final: boolean;
};

export const parseAddress = (raw: string): Address | null =>
  isAddress(raw.trim(), { strict: false }) ? getAddress(raw.trim()) : null;

/** An account's nonce counts every transaction it has sent, so the change over a week is that week's activity. */
export async function walletYear(address: Address): Promise<WalletYear> {
  const latest = await head();
  const blockOf = await calendar(latest);
  const edges = Array.from({ length: WEEKS + 1 }, (_, w) => weekStart(w));
  const [code, ...counts] = await Promise.all([
    client.getCode({ address }),
    ...edges.map(async (day) => sent(address, await blockOf(day))),
  ]);
  const weeks = Array.from({ length: WEEKS }, (_, i) => Math.max(0, counts[i + 1] - counts[i]));

  // Look inside the weeks that had anything in them.
  const at = new Map(edges.map((day, i) => [day, counts[i]]));
  const inside = Array.from({ length: DAYS }, (_, d) => d).filter((d) => !at.has(d) && weeks[weekOf(d)] > 0);
  const found = await Promise.all(inside.map(async (d) => sent(address, await blockOf(d))));
  inside.forEach((d, i) => at.set(d, found[i]));
  const days = Array.from({ length: DAYS }, (_, d) => (weeks[weekOf(d)] ? Math.max(0, at.get(d + 1)! - at.get(d)!) : 0));
  const firstDay = days.findIndex((n) => n > 0);
  const since = counts[0] > 0 ? await firstSeen(address, await blockOf(0)) : firstDay >= 0 ? YEAR_START + firstDay * DAY : null;

  const txs = weeks.reduce((a, b) => a + b, 0);
  const activeWeeks = weeks.filter(Boolean).length;
  // 0xef0100… marks an ordinary account with an EIP-7702 delegation.
  const isContract = !!code && code !== '0x' && !code.startsWith('0xef0100');
  const ranked = hasNetwork && txs > 0 && !isContract ? rankOf(txs, network.txs) : null;
  const counted = network.weeks.reduce((a, [, n]) => a + n, 0);
  const fewer = network.weeks.reduce((a, [v, n]) => a + (v < activeWeeks ? n : 0), 0);

  return {
    address,
    weeks,
    days,
    txs,
    lifetime: counts[WEEKS],
    since,
    typical: hasNetwork ? median(network.txs) : null,
    activeWeeks,
    isContract,
    rank: ranked?.rank ?? null,
    total: ranked?.total ?? null,
    activeWeeksBeat: ranked && counted ? Math.min(99, Math.floor((fewer * 100) / counted)) : null,
    through: network.through,
    final: network.final,
  };
}

/** What gets signed and minted. */
export function statsFor(w: WalletYear) {
  const y = readYear(w.days, w.since);
  return {
    levels: packLevels(w.weeks),
    calendar: packDays(w.days.map((n) => shade(n, y.busiestDay.txs))),
    txs: w.txs,
    since: w.since!,
    activeDays: y.activeDays,
    streak: y.streak,
    activeWeeks: w.activeWeeks,
    rank: w.rank!,
    total: w.total!,
  };
}
