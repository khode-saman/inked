// Reads every 2026 transaction on Ink from the free SQD Portal, counts them per wallet, and saves
// how many wallets sent 1, 2, 3… of them. No key or account needed.
//
// It works a day at a time and keeps its progress in .count/, so a stopped run picks up where it left off.
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { gunzipSync, gzipSync } from 'node:zlib';

const PORTAL = process.env.PORTAL_URL ?? 'https://portal.sqd.dev/datasets/ink-mainnet';
const OUT = process.env.OUT_FILE ?? new URL('../data/network-2026.json', import.meta.url);
const DIR = process.env.STATE_DIR ?? '.count';
const STATE = `${DIR}/state.json.gz`;
const BUDGET = Number(process.env.MINUTES ?? 320) * 60_000;
const GAP = Number(process.env.GAP_MS ?? 550); // the public Portal allows 20 requests per 10 seconds
const WAIT = Number(process.env.WAIT_SCALE ?? 1);
const LANES = 3; // it is a shared, free service
const DAYS = 365;
const DAY = 86_400; // seconds, and blocks: Ink makes one a second
const START = Date.UTC(2026, 0, 1) / 1000;
const END = START + DAYS * DAY;
// The OP Stack account that writes to every block. Not a wallet.
const SYSTEM = '0xdeaddeaddeaddeaddeaddeaddeaddeaddead0001';

const began = Date.now();
const timeUp = () => Date.now() - began > BUDGET;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const stats = { requests: 0, bytes: 0, txs: 0 };

if (JSON.parse(await readFile(OUT, 'utf8')).final) {
  console.log('The full-year count is already saved.');
  process.exit(0);
}

// ------------------------------------------------------------------ portal

let slot = 0;
let busy = 0; // how many times in a row the Portal has said it is overloaded
/** Fetches, waiting as long as it takes when the Portal is busy. Null when time runs out first. */
async function portal(path, init) {
  for (let attempt = 0; ; ) {
    if (timeUp()) return null;
    const now = Date.now();
    slot = Math.max(slot + GAP, now);
    await sleep(slot - now);
    let problem;
    try {
      stats.requests++;
      const res = await fetch(PORTAL + path, { ...init, signal: AbortSignal.timeout(180_000) });
      if (res.ok || res.status === 404) {
        busy = 0;
        return res;
      }
      problem = `${res.status} ${(await res.text()).slice(0, 300)}`;
      if (res.status !== 429 && res.status !== 409 && res.status < 500) throw Object.assign(new Error(problem), { fatal: true });
      if (res.status === 429 || res.status === 503 || res.status === 529) {
        const wait = Math.max(Number(res.headers.get('retry-after')) || 0, Math.min(120, 2 ** Math.min(busy, 7)));
        if (++busy % 10 === 0) console.warn(`Portal busy (${res.status}), waiting ${wait}s`);
        slot = Math.max(slot, Date.now() + wait * 1000 * WAIT);
        continue;
      }
    } catch (e) {
      if (e.fatal) throw e;
      problem ??= String(e.cause ?? e);
    }
    if (++attempt >= 8) throw new Error(`Portal kept failing: ${problem}`);
    await sleep(Math.min(60_000, 1000 * 2 ** attempt));
  }
}

/** First block at or after a time, or null if there isn't one yet. */
async function blockAt(ts) {
  const res = await portal(`/timestamps/${ts}/block`);
  return !res || res.status === 404 ? null : (await res.json()).block_number;
}

/** Transactions per sender for blocks from..to, or null when the chain hasn't got that far (or time ran out). */
async function countRange(from, to) {
  const senders = new Map();
  let next = from;
  while (next <= to) {
    if (timeUp()) return null;
    const res = await portal('/finalized-stream', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept-Encoding': 'gzip' },
      body: JSON.stringify({
        type: 'evm', fromBlock: next, toBlock: to,
        fields: { block: { number: true }, transaction: { from: true } },
        transactions: [{}],
      }),
    });
    if (!res || res.status === 204) return null;
    if (res.status === 404) throw new Error(await res.text());
    const before = next;
    const line = (text) => {
      const block = JSON.parse(text);
      const n = block.header.number;
      if (n < next || n > to) throw new Error(`Unexpected block ${n} in ${next}-${to}`);
      for (const { from: who } of block.transactions ?? []) {
        senders.set(who, (senders.get(who) ?? 0) + 1);
        stats.txs++;
      }
      next = n + 1;
    };
    // Blocks count only once their whole line is in, so a cut connection resumes cleanly.
    const decoder = new TextDecoder();
    let rest = '';
    try {
      for await (const chunk of res.body) {
        stats.bytes += chunk.length;
        const lines = (rest + decoder.decode(chunk, { stream: true })).split('\n');
        rest = lines.pop();
        for (const l of lines) if (l) line(l);
      }
      if (rest) line(rest);
    } catch (e) {
      if (!['TypeError', 'TimeoutError', 'AbortError'].includes(e.name)) throw e;
      console.warn(`Connection cut at block ${next}: ${e.cause ?? e.message}`);
      await sleep(2000);
      continue;
    }
    if (next === before) throw new Error(`No progress at block ${next}`);
  }
  return senders;
}

// ------------------------------------------------------------------- state

// address -> [transactions, weeks 0-25 as bits, weeks 26-51 as bits]
const wallets = new Map();
const done = new Set();
let first;

async function load() {
  try {
    const s = JSON.parse(gunzipSync(await readFile(STATE)));
    first = s.first;
    for (const d of s.done) done.add(d);
  } catch (e) {
    if (e.code !== 'ENOENT') throw e;
    return;
  }
  const rows = gunzipSync(await readFile(`${DIR}/wallets.gz`)).toString('latin1').split('\n');
  for (const r of rows) {
    if (!r) continue;
    const [a, n, lo, hi] = r.split(' ');
    wallets.set(a, [Number(n), Number(lo), Number(hi)]);
  }
  console.log(`Resuming: ${done.size} days and ${wallets.size} wallets already counted.`);
}

async function save() {
  await mkdir(DIR, { recursive: true });
  const parts = [];
  for (const [a, w] of wallets) parts.push(`${a} ${w[0]} ${w[1]} ${w[2]}\n`);
  await writeFile(`${DIR}/wallets.tmp`, gzipSync(parts.join(''), { level: 3 }));
  await writeFile(`${DIR}/state.tmp`, gzipSync(JSON.stringify({ first, done: [...done] })));
  await rename(`${DIR}/wallets.tmp`, `${DIR}/wallets.gz`);
  await rename(`${DIR}/state.tmp`, STATE);
}

function add(day, senders) {
  const week = Math.min(51, Math.floor(day / 7));
  for (const [a, n] of senders) {
    let w = wallets.get(a);
    if (!w) wallets.set(a, (w = [0, 0, 0]));
    w[0] += n;
    if (week < 26) w[1] |= 1 << week;
    else w[2] |= 1 << (week - 26);
  }
  done.add(day);
}

// --------------------------------------------------------------------- run

await load();
if (first === undefined) {
  first = await blockAt(START);
  if (first === null) throw new Error('The Portal has no blocks from 2026 yet.');
}
// Days are cut by block number, which only works while Ink keeps to one block a second. Check it.
const lastDay = Math.min(DAYS, Math.floor((Date.now() / 1000 - START) / DAY));
const check = await blockAt(START + (lastDay - 1) * DAY);
if (check !== first + (lastDay - 1) * DAY) throw new Error(`Blocks are not one second apart: expected ${first + (lastDay - 1) * DAY}, got ${check}`);

const queue = Array.from({ length: lastDay }, (_, d) => d).filter((d) => !done.has(d));
console.log(`${queue.length} days to count, from block ${first}.`);
let stop = false;
let saved = Date.now();
await Promise.all(
  Array.from({ length: LANES }, async () => {
    while (queue.length && !stop) {
      const day = queue.shift();
      const from = first + day * DAY;
      const senders = await countRange(from, from + DAY - 1).catch((e) => {
        console.error(`Day ${day + 1} failed: ${e.message}`);
        process.exitCode = 1;
        return null;
      });
      if (!senders) {
        if (timeUp()) stop = true;
        continue;
      }
      add(day, senders);
      const min = (Date.now() - began) / 60_000;
      console.log(`${done.size}/${lastDay} days, ${wallets.size} wallets, ${stats.txs} txs, ${stats.requests} requests, ${(stats.bytes / 1e6).toFixed(0)} MB, ${min.toFixed(1)} min`);
      if (Date.now() - saved > 15 * 60_000) {
        saved = Date.now();
        await save();
      }
    }
  }),
);
await save();

// Publish only an unbroken stretch from 1 January, so nobody's count is compared with a year that has holes.
let through = 0;
while (done.has(through)) through++;
if (through < lastDay - 1 || through !== done.size) {
  console.log(`${done.size} of ${lastDay} days so far. The next run continues from here.`);
  process.exit();
}

const txs = new Map();
const weeks = new Map();
const bits = (x) => { let n = 0; for (; x; x &= x - 1) n++; return n; };
let count = 0;
for (const [a, w] of wallets) {
  if (a === SYSTEM) continue;
  count++;
  txs.set(w[0], (txs.get(w[0]) ?? 0) + 1);
  const k = bits(w[1]) + bits(w[2]);
  weeks.set(k, (weeks.get(k) ?? 0) + 1);
}
const sorted = (m) => [...m].sort((a, b) => a[0] - b[0]);
const final = through === DAYS;
await writeFile(OUT, JSON.stringify({ through: START + through * DAY - 1, final, txs: sorted(txs), weeks: sorted(weeks) }) + '\n');
console.log(`Saved: ${count} wallets through day ${through} of ${DAYS}${final ? ', the full year' : ''}.`);
