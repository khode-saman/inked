import data from '../data/network-2026.json';

/** How many wallets had each value in 2026: [value, wallets][] */
export type Network = {
  through: number | null; // unix time of the last transaction counted
  final: boolean; // true once the whole year is in
  txs: [number, number][];
  weeks: [number, number][];
};

export const network = data as unknown as Network;
export const hasNetwork = network.txs.length > 0;
