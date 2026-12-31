import { head } from '@/lib/wallet';

/** The newest Ink block. Ink makes one a second, so the page counts on from here by itself. */
export async function GET() {
  try {
    return Response.json(await head(), { headers: { 'Cache-Control': 'public, s-maxage=5' } });
  } catch (e) {
    console.error('latest block failed', e);
    return Response.json({ error: 'unavailable' }, { status: 502 });
  }
}
