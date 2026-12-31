import { privateKeyToAccount } from 'viem/accounts';
import { parseAddress, statsFor, walletYear } from '@/lib/wallet';
import { NFT_ADDRESS, blotDomain, blotTypes, forChain, type Voucher } from '@/lib/nft';
import { network } from '@/lib/network';

export const maxDuration = 60;

const fail = (error: string, status: number) => Response.json({ error }, { status });

/** Re-reads the wallet on the server and signs what it finds. Nothing from the browser but the address is trusted. */
export async function POST(req: Request) {
  const key = process.env.SIGNER_PRIVATE_KEY as `0x${string}` | undefined;
  if (!NFT_ADDRESS || !key || !network.final) return fail('Minting isn’t open yet.', 503);
  const body = await req.json().catch(() => null);
  const address = parseAddress(String(body?.address ?? ''));
  if (!address) return fail('That isn’t a wallet address.', 400);

  try {
    const wallet = await walletYear(address);
    if (wallet.rank === null) return fail('This wallet sent no transactions on Ink in 2026, so there’s nothing to mint.', 409);
    const stats = statsFor(wallet);
    const signature = await privateKeyToAccount(key.startsWith('0x') ? key : `0x${key}`).signTypedData({
      domain: blotDomain(NFT_ADDRESS),
      types: blotTypes,
      primaryType: 'Blot',
      message: { wallet: address, ...forChain(stats) },
    });
    return Response.json({ stats: { ...stats, levels: String(stats.levels), calendar: stats.calendar.map(String) }, signature } satisfies Voucher);
  } catch (e) {
    console.error('voucher failed', e);
    return fail('Couldn’t prepare your NFT. Wait a few seconds and try again.', 502);
  }
}
