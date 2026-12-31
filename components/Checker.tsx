'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { WalletYear } from '@/lib/wallet';
import { TIERS, tierOf, topPercent, topTenths, weekLevels } from '@/lib/blot';
import { SAMPLE, short } from '@/lib/site';
import Blot from './Blot';
import Mint from './Mint';

const EMPTY = SAMPLE.map(() => 0);
const n = (x: number) => x.toLocaleString('en-US');
const times = (x: number, one: string) => `${n(x)} ${one}${x === 1 ? '' : 's'}`;
const day = (ms: number, year?: boolean) =>
  new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC', ...(year && { year: 'numeric' }) });
const weekStart = (i: number) => day(Date.UTC(2026, 0, 1 + i * 7));

export default function Checker({ initial }: { initial?: string }) {
  const [input, setInput] = useState('');
  const [wallet, setWallet] = useState<WalletYear | null>(null);
  const [loading, setLoading] = useState(!!initial);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef(0);

  const look = useCallback(async (address: string) => {
    const id = ++latest.current;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/wallet?address=${encodeURIComponent(address)}`);
      const body = await res.json();
      if (id !== latest.current) return;
      if (!res.ok) throw new Error(body.error);
      setWallet(body);
      setInput('');
      window.history.replaceState(null, '', `/w/${body.address}`);
    } catch (e) {
      if (id !== latest.current) return;
      setError(e instanceof TypeError || e instanceof SyntaxError ? 'Couldn’t reach the server. Check your connection and try again.' : (e as Error).message);
    } finally {
      if (id === latest.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (initial) look(initial);
  }, [initial, look]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const a = input.trim();
    if (!/^0x[0-9a-fA-F]{40}$/.test(a)) return setError('That isn’t a wallet address. It should start with 0x and have 42 characters.');
    look(a);
  };

  const tier = wallet?.rank && wallet.total ? tierOf(wallet.rank, wallet.total) : null;
  const levels = loading ? EMPTY : wallet ? weekLevels(wallet.weeks) : SAMPLE;

  const form = (
    <form onSubmit={submit} noValidate>
      <label htmlFor="address">{wallet ? 'Check another wallet' : 'Wallet address'}</label>
      <div className="field">
        <input
          id="address" value={input} onChange={(e) => setInput(e.target.value)} placeholder="0x…"
          autoComplete="off" autoCapitalize="off" spellCheck={false} dir="ltr"
          aria-invalid={!!error} aria-describedby={error ? 'error' : undefined}
        />
        <button className={wallet ? 'secondary' : 'primary'} disabled={loading}>{loading ? 'Reading…' : 'Show my year'}</button>
      </div>
      {error && <p id="error" className="error" role="alert">{error}</p>}
    </form>
  );

  return (
    <main data-state={wallet ? 'result' : 'start'}>
      <div className="ink">
        <Blot levels={levels} color={tier?.color ?? '#7132F5'} label={wallet && !loading ? `Ink blot with one arm for each of ${times(wallet.activeWeeks, 'active week')}` : undefined} />
      </div>
      <div className="words" aria-live="polite" aria-busy={loading}>
        {wallet ? <Result w={wallet} /> : (
          <>
            <h1>How much ink did you spill in 2026?</h1>
            <p className="lede">Enter a wallet to see where it stands among every wallet on Ink this year.</p>
          </>
        )}
        {form}
      </div>
      <footer>
        Inked 2026 is an independent project. It isn’t run or endorsed by Ink or Kraken.
      </footer>
    </main>
  );
}

function Result({ w }: { w: WalletYear }) {
  const tier = w.rank && w.total ? tierOf(w.rank, w.total) : null;
  if (w.isContract)
    return (
      <>
        <p className="who">{short(w.address)}</p>
        <h1>That’s a contract</h1>
        <p className="lede">Only ordinary wallets are ranked. Smart accounts send through other wallets, so their activity can’t be counted the same way.</p>
      </>
    );
  if (!w.txs)
    return (
      <>
        <p className="who">{short(w.address)}</p>
        <h1>Still dry</h1>
        <p className="lede">This wallet sent no transactions on Ink in 2026.</p>
      </>
    );
  return (
    <>
      <p className="who">{short(w.address)}</p>
      {tier ? (
        <>
          <h1 className="tier" style={{ color: tier.color }}>{tier.name}</h1>
          <p className="lede"><strong>Top {topPercent(w.rank!, w.total!)}%</strong>, number {n(w.rank!)} of {n(w.total!)} wallets by transactions sent.</p>
          <Scale rank={w.rank!} total={w.total!} />
        </>
      ) : (
        <>
          <h1>{times(w.txs, 'transaction')}</h1>
          <p className="lede">Your rank appears here once every wallet on Ink has been counted.</p>
        </>
      )}
      <dl>
        {tier && <div><dt>Sent</dt><dd>{times(w.txs, 'transaction')}</dd></div>}
        <div>
          <dt>Active</dt>
          <dd>{w.activeWeeks} of 52 weeks{w.activeWeeksBeat ? `, more than ${w.activeWeeksBeat}% of wallets` : ''}</dd>
        </div>
        <div><dt>Longest run</dt><dd>{w.streak === 1 ? '1 week' : `${w.streak} weeks in a row`}</dd></div>
        {w.busiest && <div><dt>Busiest week</dt><dd>From {weekStart(w.busiest.week)}, {times(w.busiest.txs, 'transaction')}</dd></div>}
      </dl>
      <div className="actions">
        {tier && <Mint key={w.address} address={w.address} final={w.final} />}
        <Share w={w} tier={tier?.name} />
      </div>
      {tier && w.through && !w.final && <p className="note">Compared with all wallets up to {day(w.through * 1000, true)}. The final ranking comes after 31 December.</p>}
    </>
  );
}

/** 100 strokes, each 1% of wallets, the most active on the right. */
function Scale({ rank, total }: { rank: number; total: number }) {
  const mine = 100 - Math.ceil(topTenths(rank, total) / 10);
  return (
    <figure className="scale">
      <div aria-hidden>
        {Array.from({ length: 100 }, (_, i) => {
          const top = (100 - i) * 10;
          return <i key={i} data-me={i === mine || undefined} style={{ background: TIERS.find((t) => top <= t.max)!.color }} />;
        })}
        <b style={{ left: `${mine + 0.5}%`, translate: `${-mine}% 0` }}>This wallet</b>
      </div>
      <figcaption>Each stroke is 1% of wallets. The most active are on the right. In the blot, each arm is an active week and the longest is the busiest.</figcaption>
    </figure>
  );
}

function Share({ w, tier }: { w: WalletYear; tier?: string }) {
  const [copied, setCopied] = useState(false);
  const url = () => `${window.location.origin}/w/${w.address}`;
  const text = tier
    ? `${tier}. My wallet is in the top ${topPercent(w.rank!, w.total!)}% on @inkonchain in 2026. Where’s yours? @inkfndhq`
    : `I sent ${times(w.txs, 'transaction')} on @inkonchain in 2026. How about you? @inkfndhq`;
  const post = () => window.open(`https://x.com/intent/post?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url())}`, '_blank', 'noopener');
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url());
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt('Copy this link', url());
    }
  };
  return (
    <div className="share">
      <button className="secondary" onClick={post}>Post on X</button>
      <button className="secondary" onClick={copy}>{copied ? 'Copied' : 'Copy link'}</button>
      <a className="secondary" href={`/api/card?address=${w.address}&download`} download="inked-2026.png">Save image</a>
    </div>
  );
}
