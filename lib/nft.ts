import { isAddress, type Address } from 'viem';

const raw = process.env.NEXT_PUBLIC_NFT_ADDRESS ?? '';
export const NFT_ADDRESS: Address | null = isAddress(raw) ? raw : null;

const stats = {
  name: 's',
  type: 'tuple',
  components: [
    { name: 'levels', type: 'uint256' },
    { name: 'txs', type: 'uint64' },
    { name: 'activeWeeks', type: 'uint8' },
    { name: 'rank', type: 'uint32' },
    { name: 'total', type: 'uint32' },
  ],
} as const;

export const nftAbi = [
  { type: 'function', name: 'mint', stateMutability: 'payable', inputs: [stats, { name: 'signature', type: 'bytes' }], outputs: [{ type: 'uint256' }] },
  { type: 'function', name: 'price', stateMutability: 'view', inputs: [], outputs: [{ type: 'uint256' }] },
  { type: 'function', name: 'tokenOf', stateMutability: 'view', inputs: [{ type: 'address' }], outputs: [{ type: 'uint256' }] },
  { type: 'error', name: 'AlreadyMinted', inputs: [] },
  { type: 'error', name: 'WrongPrice', inputs: [] },
  { type: 'error', name: 'BadSignature', inputs: [] },
  { type: 'error', name: 'BadStats', inputs: [] },
] as const;

export const blotTypes = {
  Blot: [
    { name: 'wallet', type: 'address' },
    { name: 'levels', type: 'uint256' },
    { name: 'txs', type: 'uint64' },
    { name: 'activeWeeks', type: 'uint8' },
    { name: 'rank', type: 'uint32' },
    { name: 'total', type: 'uint32' },
  ],
} as const;

export const blotDomain = (verifyingContract: Address) =>
  ({ name: 'Inked 2026', version: '1', chainId: 57073, verifyingContract }) as const;

/** What a browser sends back to mint(). Numbers that don't fit JSON travel as strings. */
export type Voucher = {
  stats: { levels: string; txs: number; activeWeeks: number; rank: number; total: number };
  signature: `0x${string}`;
};
