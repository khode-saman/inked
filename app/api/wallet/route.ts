import { parseAddress, walletYear } from '@/lib/wallet';

export const maxDuration = 60;

export async function GET(req: Request) {
  const address = parseAddress(new URL(req.url).searchParams.get('address') ?? '');
  if (!address) return Response.json({ error: 'That isn’t a wallet address. It should start with 0x and have 42 characters.' }, { status: 400 });
  try {
    return Response.json(await walletYear(address), {
      headers: { 'Cache-Control': 'public, s-maxage=600, stale-while-revalidate=3600' },
    });
  } catch (e) {
    console.error('wallet lookup failed', e);
    return Response.json({ error: 'Ink’s network didn’t answer. Wait a few seconds and try again.' }, { status: 502 });
  }
}
