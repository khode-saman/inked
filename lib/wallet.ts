import { createPublicClient, fallback, http, isAddress, getAddress, type Address } from 'viem';
import { ink } from 'viem/chains';
import { WEEKS, packLevels, rankOf } from './blot';
import { hasNetwork, network } from './network';

const YEAR_START = Date.UTC(2026, 0, 1) / 1000;
const YEAR_END = Date.UTC(2027, 0, 1) / 1000;
const WEEK = 7 * 86400;
// 52 weeks starting 1 January; the last one takes the leftover 31 December.
const EDGES = Array.from({ length: WEEKS + 1 }, (_, i) => (i === WEEKS ? YEAR_END : YEAR_START + i * WEEK));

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

async function edgeBlocks(latest: Head) {
  const past = EDGES.filter((t) => t <= latest.ts);
  const first = await lastBlockBefore(past[0], latest);
  const last = await lastBlockBefore(past[past.length - 1], latest);
  const steady = last - first === past[past.length - 1] - past[0];
  const blocks: number[] = [];
  for (const t of past) blocks.push(steady ? first + (t - past[0]) : await lastBlockBefore(t, latest));
  // Before the year closes, the current week ends at the newest block.
  if (past.length < EDGES.length) blocks.push(latest.number);
  return blocks;
}

export type WalletYear = {
  address: Address;
  weeks: number[]; // transactions sent per week
  txs: number;
  activeWeeks: number;
  streak: number;
  busiest: { week: number; txs: number } | null;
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
  const blocks = await edgeBlocks(latest);
  const [code, ...nonces] = await Promise.all([
    client.getCode({ address }),
    ...blocks.map((b) => client.getTransactionCount({ address, blockNumber: BigInt(b) })),
  ]);

  const weeks = Array.from({ length: WEEKS }, (_, i) => Math.max(0, (nonces[i + 1] ?? 0) - (nonces[i] ?? 0)));
  const txs = weeks.reduce((a, b) => a + b, 0);
  const activeWeeks = weeks.filter(Boolean).length;
  let streak = 0;
  let run = 0;
  for (const n of weeks) {
    run = n ? run + 1 : 0;
    streak = Math.max(streak, run);
  }
  const top = Math.max(...weeks);
  // 0xef0100… marks an ordinary account with an EIP-7702 delegation.
  const isContract = !!code && code !== '0x' && !code.startsWith('0xef0100');
  const ranked = hasNetwork && txs > 0 && !isContract ? rankOf(txs, network.txs) : null;
  const counted = network.weeks.reduce((a, [, n]) => a + n, 0);
  const fewer = network.weeks.reduce((a, [v, n]) => a + (v < activeWeeks ? n : 0), 0);

  return {
    address,
    weeks,
    txs,
    activeWeeks,
    streak,
    busiest: top ? { week: weeks.indexOf(top), txs: top } : null,
    isContract,
    rank: ranked?.rank ?? null,
    total: ranked?.total ?? null,
    activeWeeksBeat: ranked && counted ? Math.min(99, Math.floor((fewer * 100) / counted)) : null,
    through: network.through,
    final: network.final,
  };
}

export const statsFor = (w: WalletYear) => ({
  levels: packLevels(w.weeks),
  txs: w.txs,
  activeWeeks: w.activeWeeks,
  rank: w.rank!,
  total: w.total!,
});
