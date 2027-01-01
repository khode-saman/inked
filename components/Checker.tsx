'use client';
import { useCallback, useRef, useState } from 'react';
import type { WalletYear } from '@/lib/wallet';
import { TIERS, tierOf, topPercent, topTenths, weekLevels } from '@/lib/blot';
import { dayDate, readYear, shade, cell, COLS, MONTHS } from '@/lib/year';
import { SAMPLE } from '@/lib/site';
import { toToken } from '@/lib/share';
import Blot from './Blot';

const EMPTY = SAMPLE.map(() => 0);
const n = (x: number) => x.toLocaleString('en-US');
const times = (x: number, one: string) => `${n(x)} ${one}${x === 1 ? '' : 's'}`;
const day = (ms: number, year?: boolean) =>
  new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC', ...(year && { year: 'numeric' }) });

export default function Checker({ shared }: { shared?: string }) {
  const [input, setInput] = useState('');
  const [wallet, setWallet] = useState<WalletYear | null>(null);
  const [loading, setLoading] = useState(false);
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
      // The address never goes in the address bar, where it could be copied by accident.
      window.history.replaceState(null, '', '/');
    } catch (e) {
      if (id !== latest.current) return;
      setError(e instanceof TypeError || e instanceof SyntaxError ? 'Couldn’t reach the server. Check your connection and try again.' : (e as Error).message);
    } finally {
      if (id === latest.current) setLoading(false);
    }
  }, []);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const a = input.trim();
    if (!/^0x[0-9a-fA-F]{40}$/.test(a)) return setError('That isn’t a wallet address. It should start with 0x and have 42 characters.');
    look(a);
  };

  const tier = wallet?.rank && wallet.total ? tierOf(wallet.rank, wallet.total) : null;
  const visiting = !!shared && !wallet && !loading;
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
        {visiting && <img className="card" src={`/api/card?s=${shared}`} width={1200} height={630} alt="The shared wallet’s 2026 on Ink" />}
        {!visiting && <Blot
          levels={levels} color={tier?.glow ?? '#7C40FF'}
          core={wallet?.txs && !wallet.isContract && !loading ? coreOf(wallet) : null}
          label={wallet && !loading ? `Ink blot with one arm for each of ${times(wallet.activeWeeks, 'active week')}` : undefined}
        />}
      </div>
      <div className="words" aria-live="polite" aria-busy={loading}>
        {wallet ? <Result key={wallet.address} w={wallet} /> : (
          <>
            <h1>{shared ? 'That’s their year. How much ink did you spill?' : 'How much ink did you spill in 2026?'}</h1>
            <p className="lede">Enter a wallet to see where it stands among every wallet on Ink this year.</p>
          </>
        )}
        {form}
      </div>
      {wallet && wallet.txs > 0 && !wallet.isContract && <YearInInk key={wallet.address} w={wallet} color={tier?.glow ?? '#7C40FF'} />}
      <footer>
        Inked 2026 is an independent project. It isn’t run or endorsed by Ink or Kraken.
      </footer>
    </main>
  );
}

/** The rank sits in the middle of the ink. */
function coreOf(w: WalletYear) {
  if (!w.rank || !w.total) return { small: 'Your rank', big: 'Soon', under: 'still counting', color: '#FFFFFF' };
  const tier = tierOf(w.rank, w.total);
  const dark = tier.name === 'Tide' || tier.name === 'Shallows';
  return { small: 'Top', big: `${topPercent(w.rank, w.total)}%`, under: `#${n(w.rank)}`, color: dark ? '#FFFFFF' : '#120B1C' };
}

/** One series of amounts, hanging down like drips. The longest is lit and labelled; every drip has its number on hover. */
function Drips({ title, names, values, color }: { title: string; names: string[]; values: number[]; color: string }) {
  const max = Math.max(...values);
  const best = values.indexOf(max);
  return (
    <figure className="drips">
      <h3>{title}</h3>
      <div className="drip-row">
        {values.map((v, i) => (
          <div key={names[i]} className="drip" tabIndex={0} data-best={i === best || undefined} aria-label={`${names[i]}: ${times(v, 'transaction')}`}>
            <span className="drip-name" aria-hidden>{names[i].slice(0, 3)}</span>
            <i style={{ height: v ? `max(0.5rem, calc((100% - 3.75rem) * ${(v / max).toFixed(4)}))` : 0, background: i === best ? color : undefined }} />
            <span className="drip-value" aria-hidden>{n(v)}</span>
          </div>
        ))}
      </div>
    </figure>
  );
}

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

/** The whole year, day by day. */
function YearInInk({ w, color }: { w: WalletYear; color: string }) {
  const y = readYear(w.days, w.since);
  const since = w.since ? new Date(w.since * 1000) : null;
  return (
    <section className="year" aria-labelledby="year">
      <h2 id="year">{w.rank ? y.style.name : 'Day by day'}</h2>
      <p className="lede">{w.rank ? y.style.why : 'Every day of 2026. The bigger the drop, the busier the day.'}</p>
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
      <div className="detail">
        <Drips title={`Most ink in ${y.busiestMonth.name}`} names={MONTHS} values={y.months} color={color} />
        <Drips title={y.weekday.share >= 0.22 ? `${y.weekday.name}s are your day` : 'Any day of the week'} names={WEEKDAYS} values={y.weekdays} color={color} />
        {since && (
          <div className="story">
            <h3>On Ink since</h3>
            <p className="since" style={{ color }}>{since.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })}</p>
            <p>
              {times(w.lifetime, 'transaction')} in all{w.lifetime > w.txs ? `, ${n(w.lifetime - w.txs)} of them before 2026.` : ', every one of them in 2026.'}
            </p>
          </div>
        )}
      </div>
    </section>
  );
}

/** Hidden until asked for, so a screenshot doesn't give the wallet away. */
function Who({ address }: { address: string }) {
  const [open, setOpen] = useState(false);
  return (
    <p className="who">
      {open ? <span>{address}</span> : 'Address hidden'} <button onClick={() => setOpen((x) => !x)}>{open ? 'Hide' : 'Show'}</button>
    </p>
  );
}

function Result({ w }: { w: WalletYear }) {
  const tier = w.rank && w.total ? tierOf(w.rank, w.total) : null;
  if (w.isContract)
    return (
      <>
        <Who address={w.address} />
        <h1>That’s a contract</h1>
        <p className="lede">Only ordinary wallets are ranked. Smart accounts send through other wallets, so their activity can’t be counted the same way.</p>
      </>
    );
  if (!w.txs)
    return (
      <>
        <Who address={w.address} />
        <h1>Still dry</h1>
        <p className="lede">This wallet sent no transactions on Ink in 2026.</p>
      </>
    );
  const y = readYear(w.days, w.since);
  const facts: [string, string, string][] = [
    ['Transactions', n(w.txs), w.typical ? `Typical wallet: ${n(w.typical)}` : `${n(Math.round(y.perActiveDay * 10) / 10)} per active day`],
    ['Active days', n(y.activeDays), w.activeWeeksBeat ? `${w.activeWeeks} weeks, more than ${w.activeWeeksBeat}%` : `in ${w.activeWeeks} of 52 weeks`],
    ['Longest streak', times(y.streak, 'day'), y.streak > 1 ? 'in a row' : 'never two running'],
    ['Busiest day', day(dayDate(y.busiestDay.index).getTime()), times(y.busiestDay.txs, 'transaction')],
  ];
  return (
    <>
      <Who address={w.address} />
      <h1 className="tier" style={tier ? { color: tier.glow } : undefined} data-long={(tier?.name ?? y.style.name).length > 9 || undefined}>{tier?.name ?? y.style.name}</h1>
      <p className="lede">{tier ? <>Number <strong>{n(w.rank!)}</strong> of {n(w.total!)} wallets by transactions sent.</> : y.style.why}</p>
      <dl>
        {facts.map(([label, value, detail]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd><b>{value}</b><span>{detail}</span></dd>
          </div>
        ))}
      </dl>
      {tier && <Scale rank={w.rank!} total={w.total!} />}
      <div className="actions">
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
          return <i key={i} data-me={i === mine || undefined} style={{ background: TIERS.find((t) => top <= t.max)!.glow }} />;
        })}
        <b style={{ left: `${mine + 0.5}%`, translate: `${-mine}% 0` }}>This wallet</b>
      </div>
      <figcaption>Each stroke is 1% of wallets. The most active are on the right.</figcaption>
    </figure>
  );
}

function Share({ w, tier }: { w: WalletYear; tier?: string }) {
  const [copied, setCopied] = useState(false);
  const token = toToken(w);
  const url = () => `${window.location.origin}/s/${token}`;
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
      <a className="secondary" href={`/api/card?s=${token}&download`} download="inked-2026.png">Save image</a>
    </div>
  );
}
