import { createPublicClient, http } from 'viem';
import { ink } from 'viem/chains';
export const maxDuration = 60;
const X = 'https://explorer.inkonchain.com';
const get = async (p: string) => {
  const t = Date.now();
  try {
    const r = await fetch(X + p, { signal: AbortSignal.timeout(25000) });
    const s = await r.text();
    return { p, status: r.status, ms: Date.now() - t, len: s.length, s };
  } catch (e) { return { p, err: String(e), ms: Date.now() - t, s: '' }; }
};
export async function GET() {
  const c = createPublicClient({ chain: ink, transport: http() });
  const senders: { a: string; n: number }[] = [];
  const head = await c.getBlockNumber();
  for (let i = 0; i < 12; i++) {
    const b = await c.getBlock({ blockNumber: head - BigInt(i * 5), includeTransactions: true });
    for (const t of b.transactions) if ((t.nonce ?? 0) > 60 && (t.nonce ?? 0) < 3000) senders.push({ a: t.from, n: t.nonce! });
  }
  const pick = [...new Map(senders.map((s) => [s.a, s])).values()].slice(0, 4);
  const out: unknown[] = [];
  for (const { a, n } of pick.slice(0, 3)) {
    const l = await get(`/api?module=account&action=txlist&address=${a}&startblock=33727189&sort=asc&page=1&offset=10000&filterby=from`);
    let sum: unknown = l.s.slice(0, 300);
    try { const r = JSON.parse(l.s).result; sum = { n: r.length, first: r[0], other: r.filter((t: { from: string }) => t.from.toLowerCase() !== a.toLowerCase()).length, min: r[0]?.nonce, max: r.at(-1)?.nonce, last: r.at(-1)?.timeStamp }; } catch {}
    const k = await get(`/api/v2/addresses/${a}/counters`);
    const v = await get(`/api/v2/addresses/${a}/transactions?filter=from`);
    let one: unknown = v.s.slice(0, 300);
    try { const { items, next_page_params } = JSON.parse(v.s); const i = items[0]; one = { keys: Object.keys(i), fee: i.fee, to: i.to, method: i.method, l1: i.l1_fee, types: i.transaction_types, next: next_page_params, n: items.length }; } catch {}
    out.push({ a, n, l: { ...l, s: 0 }, sum, k: k.s.slice(0, 300), v: { ...v, s: 0 }, one });
  }
  return Response.json(out);
}
