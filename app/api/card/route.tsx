import { ImageResponse } from 'next/og';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { blot, rankOf, tierOf, topPercent } from '@/lib/blot';
import { hasNetwork, network } from '@/lib/network';
import { fromToken } from '@/lib/share';
import { COLS, cell, dayDate } from '@/lib/year';
import { SAMPLE } from '@/lib/site';

const PAPER = '#F4F3F9';
const font = (f: string) => readFile(join(process.cwd(), 'assets', f));
const n = (x: number) => x.toLocaleString('en-US');
const uri = (svg: string) => `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
const HANDLES = '@inkonchain  @inkfndhq';

/** The year as rows of drops, one per day. */
const calendar = (shades: number[], ink: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${COLS * 24}" height="168" viewBox="0 0 ${COLS * 24} 168" fill="${ink}">${shades
    .map((s, i) => {
      const { col, row } = cell(i);
      return `<circle cx="${col * 24 + 12}" cy="${row * 24 + 12}" r="${s ? 5.5 + s * 1.5 : 3}"${s ? '' : ' opacity="0.35"'}/>`;
    })
    .join('')}</svg>`;

/** The picture for link previews and "Save image". */
export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  const y = fromToken(params.get('s') ?? '');
  const ranked = y && hasNetwork ? rankOf(y.txs, network.txs) : null;
  const tier = ranked && tierOf(ranked.rank, ranked.total);
  // The card is flooded with the tier's ink. Shallows is too pale for white text, so it takes dark.
  const flood = tier?.color ?? '#7132F5';
  const text = tier?.name === 'Shallows' ? '#160F1F' : PAPER;
  const levels = y?.levels ?? SAMPLE;
  const splash = uri(`<svg xmlns="http://www.w3.org/2000/svg" width="760" height="760" viewBox="-370 -370 740 740">${blot(levels, PAPER)}</svg>`);

  const [dela, medium, bold] = await Promise.all([font('Dela.ttf'), font('Jakarta-500.ttf'), font('Jakarta-700.ttf')]);
  const percent = tier ? `${topPercent(ranked!.rank, ranked!.total)}%` : null;

  const facts: [string, string][] = y
    ? [
        [n(y.txs), y.txs === 1 ? 'transaction' : 'transactions'],
        [n(y.activeDays), y.activeDays === 1 ? 'active day' : 'active days'],
        [n(y.streak), y.streak === 1 ? 'day streak' : 'days in a row'],
        [dayDate(y.busiestDay).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }), 'busiest day'],
      ]
    : [];
  const title = tier?.name ?? y?.style ?? 'Inked 2026';

  const res = new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', background: flood, color: text, fontFamily: 'Jakarta', position: 'relative' }}>
        <img src={splash} width={660} height={660} alt="" style={{ position: 'absolute', left: 595, top: -15 }} />
        <div style={{ position: 'absolute', left: 595, top: -15, width: 660, height: 660, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', color: text === PAPER ? flood : text }}>
          {percent ? (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
              <div style={{ fontSize: 32, fontWeight: 700, lineHeight: 1 }}>Top</div>
              <div style={{ fontFamily: 'Dela', fontSize: percent.length > 4 ? 48 : 58, lineHeight: 1.15 }}>{percent}</div>
              <div style={{ fontSize: 24, fontWeight: 700, lineHeight: 1 }}>on Ink</div>
            </div>
          ) : (
            <div style={{ fontFamily: 'Dela', fontSize: 56 }}>{y ? '2026' : ''}</div>
          )}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', width: 680, padding: '40px 0 0 60px' }}>
          {y ? (
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              <div style={{ fontFamily: 'Dela', fontSize: title.length > 12 ? 58 : title.length > 9 ? 72 : 104, lineHeight: 1.1, whiteSpace: 'nowrap' }}>{title}</div>
              <div style={{ fontSize: 28, fontWeight: 700, marginTop: tier ? 20 : 8 }}>{tier ? `${y.style}, 2026` : 'My 2026 on Ink'}</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', width: 540, marginTop: 20 }}>
                {facts.map(([value, label]) => (
                  <div key={label} style={{ display: 'flex', flexDirection: 'column', width: 270, marginBottom: 14 }}>
                    <div style={{ fontSize: 48, fontWeight: 700, lineHeight: 1.1, letterSpacing: -1 }}>{value}</div>
                    <div style={{ fontSize: 24 }}>{label}</div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', marginTop: 120 }}>
              <div style={{ fontFamily: 'Dela', fontSize: 92, lineHeight: 1.08, width: 500 }}>{title}</div>
              <div style={{ fontSize: 34, fontWeight: 700, marginTop: 24 }}>How much ink did you spill?</div>
            </div>
          )}
        </div>

        {y && <img src={uri(calendar(y.shades, text))} width={620} height={82} alt="" style={{ position: 'absolute', left: 57, top: 448 }} />}
        <div style={{ position: 'absolute', left: 60, bottom: 34, display: 'flex', gap: 28, fontSize: 23, fontWeight: 700 }}>
          <div>{HANDLES}</div>
        </div>
      </div>
    ),
    {
      width: 1200,
      height: 630,
      fonts: [
        { name: 'Dela', data: dela, weight: 400 },
        { name: 'Jakarta', data: medium, weight: 500 },
        { name: 'Jakarta', data: bold, weight: 700 },
      ],
    },
  );
  res.headers.set('Cache-Control', 'public, max-age=0, s-maxage=600, stale-while-revalidate=3600');
  if (params.has('download')) res.headers.set('Content-Disposition', 'attachment; filename="inked-2026.png"');
  return res;
}
