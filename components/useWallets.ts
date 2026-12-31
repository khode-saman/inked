'use client';
import { useEffect, useState } from 'react';
import type { EIP1193Provider } from 'viem';

export type Wallet = { id: string; name: string; provider: EIP1193Provider };

/** Browser wallets that announce themselves (EIP-6963), or window.ethereum where none does. */
export function useWallets() {
  const [wallets, setWallets] = useState<Wallet[]>([]);
  useEffect(() => {
    const add = (w: Wallet) => setWallets((all) => (all.some((x) => x.id === w.id) ? all : [...all.filter((x) => x.id !== 'injected'), w]));
    const onAnnounce = (e: Event) => {
      const { info, provider } = (e as CustomEvent).detail;
      add({ id: info.rdns, name: info.name, provider });
    };
    window.addEventListener('eip6963:announceProvider', onAnnounce);
    window.dispatchEvent(new Event('eip6963:requestProvider'));
    const timer = setTimeout(() => {
      const provider = (window as unknown as { ethereum?: EIP1193Provider }).ethereum;
      if (provider) setWallets((all) => (all.length ? all : [{ id: 'injected', name: 'Browser wallet', provider }]));
    }, 300);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('eip6963:announceProvider', onAnnounce);
    };
  }, []);
  return wallets;
}
