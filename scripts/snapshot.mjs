// Counts every wallet that sent a transaction on Ink in 2026 and saves how many wallets
// sent 1, 2, 3… transactions. Runs in GitHub Actions; needs DUNE_API_KEY.
import { readFile, writeFile } from 'node:fs/promises';

const FILE = new URL('../data/network-2026.json', import.meta.url);
const API = process.env.DUNE_API_URL ?? 'https://api.dune.com/api/v1';
const KEY = process.env.DUNE_API_KEY;
const YEAR_END = Date.UTC(2027, 0, 1) / 1000;

// 0xdead…0001 is the OP Stack system account that writes to every block, not a wallet.
const SQL = `
WITH year AS (
  SELECT "from" AS wallet, block_time, block_date
  FROM ink.transactions
  WHERE block_date >= DATE '2026-01-01' AND block_date < DATE '2027-01-01'
    AND "from" <> 0xdeaddeaddeaddeaddeaddeaddeaddeaddead0001
), wallets AS (
  SELECT wallet, COUNT(*) AS txs,
    COUNT(DISTINCT LEAST(51, date_diff('day', DATE '2026-01-01', block_date) / 7)) AS weeks
  FROM year GROUP BY wallet
)
SELECT 'txs' AS kind, txs AS value, COUNT(*) AS wallets FROM wallets GROUP BY txs
UNION ALL
SELECT 'weeks', weeks, COUNT(*) FROM wallets GROUP BY weeks
UNION ALL
SELECT 'through', CAST(to_unixtime(MAX(block_time)) AS BIGINT), 0 FROM year`;

async function dune(path, init) {
  const res = await fetch(API + path, {
    ...init,
    headers: { 'X-Dune-Api-Key': KEY, 'Content-Type': 'application/json' },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Dune ${res.status}: ${JSON.stringify(body)}`);
  return body;
}

if (JSON.parse(await readFile(FILE, 'utf8')).final) {
  console.log('The full-year count is already saved.');
  process.exit(0);
}
if (!KEY) throw new Error('DUNE_API_KEY is missing. Add it under Settings > Secrets and variables > Actions.');

const { execution_id: id } = await dune('/sql/execute', {
  method: 'POST',
  body: JSON.stringify({ sql: SQL, performance: 'medium' }),
});
const deadline = Date.now() + 30 * 60_000;
for (;;) {
  const s = await dune(`/execution/${id}/status`);
  if (s.state === 'QUERY_STATE_COMPLETED') break;
  if (/FAILED|CANCEL|EXPIRED|PARTIAL/.test(s.state)) throw new Error(`Query ended as ${s.state}: ${JSON.stringify(s.error ?? s)}`);
  if (Date.now() > deadline) throw new Error('Query took longer than 30 minutes.');
  await new Promise((r) => setTimeout(r, Number(process.env.POLL_MS ?? 5000)));
}

const rows = [];
for (let offset = 0; offset != null; ) {
  const page = await dune(`/execution/${id}/results?limit=10000&offset=${offset}`);
  rows.push(...page.result.rows);
  offset = page.next_offset;
}
const pick = (kind) =>
  rows.filter((r) => r.kind === kind).map((r) => [Number(r.value), Number(r.wallets)]).sort((a, b) => a[0] - b[0]);
const through = pick('through')[0]?.[0];
const txs = pick('txs');
if (!through || !txs.length) throw new Error('Dune returned no rows, so the saved count was left alone.');

// Ink writes a block every second; allow a quiet couple of minutes before midnight.
const final = Date.now() / 1000 > YEAR_END && through >= YEAR_END - 300;
await writeFile(FILE, JSON.stringify({ through, final, txs, weeks: pick('weeks') }) + '\n');
console.log(`${txs.reduce((a, [, n]) => a + n, 0)} wallets, through ${new Date(through * 1000).toISOString()}, final: ${final}`);
