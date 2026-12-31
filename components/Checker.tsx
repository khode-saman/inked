'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { WalletYear } from '@/lib/wallet';
import { TIERS, tierOf, topPercent, topTenths, weekLevels } from '@/lib/blot';
import { dayDate, readYear, shade, cell, COLS, MONTHS } from '@/lib/year';
import { SAMPLE, short } from '@/lib/site';
import Blot from './Blot';
import Mint from './Mint';

const EMPTY = SAMPLE.map(() => 0);
const n = (x: number) => x.toLocaleString('en-US');
const times = (x: number, one: string) => `${n(x)} ${one}${x === 1 ? '' : 's'}`;
const day = (ms: number, year?: boolean) =>
  new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC', ...(year && { year: 'numeric' }) });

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
      {wallet && wallet.txs > 0 && !wallet.isContract && <YearInInk key={wallet.address} w={wallet} color={tier?.color ?? '#7132F5'} />}
      <footer>
        Inked 2026 is an independent project. It isn’t run or endorsed by Ink or Kraken.
      </footer>
    </main>
  );
}

/** The whole year, day by day, and what it adds up to. */
function YearInInk({ w, color }: { w: WalletYear; color: string }) {
  const y = readYear(w.days, w.since);
  const since = w.since ? new Date(w.since * 1000) : null;
  const facts: [string, string, string?][] = [
    [n(w.txs), 'Transactions', w.typical ? `A typical Ink wallet sent ${n(w.typical)}` : `About ${n(Math.round(y.perActiveDay * 10) / 10)} on each active day`],
    [n(y.activeDays), 'Active days', `In ${times(w.activeWeeks, 'week')}${w.activeWeeksBeat ? `, more than ${w.activeWeeksBeat}% of wallets` : ' of 52'}`],
    [times(y.streak, 'day'), 'Longest streak', y.streak > 1 ? 'Without missing one' : 'Never two days running'],
    [day(dayDate(y.busiestDay.index).getTime()), 'Busiest day', times(y.busiestDay.txs, 'transaction')],
    [y.busiestMonth.name, 'Busiest month', times(y.busiestMonth.txs, 'transaction')],
    [`${y.weekday.name}s`, 'Favourite weekday', `${Math.round(y.weekday.share * 100)}% of the year’s transactions`],
  ];
  if (since) facts.push([since.toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }), 'First time on Ink', since.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })]);
  facts.push([n(w.lifetime), 'All time on Ink', w.lifetime > w.txs ? `${n(w.lifetime - w.txs)} of them before 2026` : 'All of them in 2026']);

  return (
    <section className="year" aria-labelledby="year">
      <h2 id="year">{y.style.name}</h2>
      <p className="lede">{y.style.why}</p>
      <div className="calendar-wrap" tabIndex={0} role="img" aria-label={`Calendar of 2026 with ${times(y.activeDays, 'active day')}. Busiest: ${day(dayDate(y.busiestDay.index).getTime())}, ${times(y.busiestDay.txs, 'transaction')}.`}>
        <svg className="calendar" viewBox={`0 0 ${COLS * 20} 176`} style={{ color }}>
          {MONTHS.map((m, i) => (
            <text key={m} x={cell((Date.UTC(2026, i, 1) - Date.UTC(2026, 0, 1)) / 864e5).col * 20 + 2} y="13">{m.slice(0, 3)}</text>
          ))}
          {w.days.map((count, i) => {
            const { col, row } = cell(i);
            const s = shade(count, y.busiestDay.txs);
            return (
              <circle key={i} cx={col * 20 + 10} cy={row * 20 + 40} r={s ? 4.5 + s * 1.25 : 2.5} className={s ? 'wet-day' : 'dry-day'}>
                <title>{`${day(dayDate(i).getTime())}: ${count ? times(count, 'transaction') : 'nothing sent'}`}</title>
              </circle>
            );
          })}
        </svg>
      </div>
      <dl>
        {facts.map(([value, label, detail]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd><b>{value}</b>{detail && <span>{detail}</span>}</dd>
          </div>
        ))}
      </dl>
    </section>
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
      <figcaption>Each stroke is 1% of wallets. The most active are on the right.</figcaption>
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
