import { ImageResponse } from 'next/og';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { blot, tierOf, topPercent, weekLevels } from '@/lib/blot';
import { parseAddress, walletYear } from '@/lib/wallet';
import { SAMPLE, short } from '@/lib/site';

export const maxDuration = 60;

const font = (f: string) => readFile(join(process.cwd(), 'assets', f));
const n = (x: number) => x.toLocaleString('en-US');

/** The picture for link previews and "Save image". */
export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  const address = parseAddress(params.get('address') ?? '');
  let wallet = null;
  try {
    if (address) wallet = await walletYear(address);
  } catch (e) {
    console.error('card fell back to the generic picture', e);
  }

  const tier = wallet?.rank && wallet.total ? tierOf(wallet.rank, wallet.total) : null;
  const levels = wallet ? weekLevels(wallet.weeks) : SAMPLE;
  const color = tier?.color ?? '#7132F5';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="630" height="630" viewBox="-370 -370 740 740">${blot(levels, color)}</svg>`;
  const src = `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;

  const title = tier ? tier.name : wallet ? `${n(wallet.txs)} transactions` : 'Inked 2026';
  const line = tier
    ? `Top ${topPercent(wallet!.rank!, wallet!.total!)}% of Ink wallets in 2026`
    : wallet
      ? `sent on Ink in 2026`
      : 'Where does your wallet stand?';

  const [dela, medium, bold] = await Promise.all([font('Dela.ttf'), font('Jakarta-500.ttf'), font('Jakarta-700.ttf')]);
  const res = new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', background: '#F4F3F9', color: '#160F1F', fontFamily: 'Jakarta' }}>
        <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', width: 610, paddingLeft: 72 }}>
          <div style={{ fontFamily: 'Dela', fontSize: title.length > 12 ? 52 : title.length > 7 ? 84 : 112, lineHeight: 1.1 }}>{title}</div>
          <div style={{ fontSize: 34, fontWeight: 700, marginTop: 24, lineHeight: 1.3 }}>{line}</div>
          {tier && (
            <div style={{ fontSize: 27, marginTop: 14, lineHeight: 1.4 }}>
              {`${n(wallet!.txs)} transactions, ${wallet!.activeWeeks} of 52 weeks active`}
            </div>
          )}
          {address && <div style={{ fontSize: 25, marginTop: 40, color: '#5C479D' }}>{short(address)}</div>}
          <div style={{ fontSize: 25, marginTop: address ? 6 : 40, color: '#5C479D' }}>@inkonchain  @inkfndhq</div>
        </div>
        <img src={src} width={590} height={630} alt="" style={{ objectFit: 'contain' }} />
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
  // Don't keep a fallback picture around once the network answers again.
  res.headers.set('Cache-Control', address && !wallet ? 'no-store' : 'public, max-age=0, s-maxage=600, stale-while-revalidate=3600');
  if (params.has('download')) res.headers.set('Content-Disposition', 'attachment; filename="inked-2026.png"');
  return res;
}
