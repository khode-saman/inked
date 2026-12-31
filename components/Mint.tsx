'use client';
import { useState } from 'react';
import { BaseError, createPublicClient, createWalletClient, custom, formatEther, parseEventLogs, erc721Abi, type Address } from 'viem';
import { ink } from 'viem/chains';
import { NFT_ADDRESS, nftAbi, type Voucher } from '@/lib/nft';
import { short } from '@/lib/site';
import { useWallets, type Wallet } from './useWallets';

const reason = (e: unknown) => {
  if (e instanceof BaseError) {
    if (/reject|denied/i.test(e.message)) return 'You cancelled in your wallet. Nothing was minted.';
    if (/insufficient funds/i.test(e.message)) return 'This wallet needs a little ETH on Ink to pay the network fee.';
    if (/AlreadyMinted/.test(e.message)) return 'This wallet already has its blot.';
    if (/WrongPrice/.test(e.message)) return 'The price just changed. Try again.';
    return e.shortMessage;
  }
  return (e as { message?: string })?.message ?? 'Minting failed. Try again.';
};

export default function Mint({ address, final }: { address: Address; final: boolean }) {
  const wallets = useWallets();
  const [step, setStep] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [tokenId, setTokenId] = useState<bigint | null>(null);
  const [picking, setPicking] = useState(false);

  if (!NFT_ADDRESS) return null;
  const nft = NFT_ADDRESS;
  if (!final) return <p className="note">Minting opens when all of 2026 has been counted, in the first days of January.</p>;
  if (tokenId)
    return (
      <p className="note" role="status">
        Inked 2026 #{tokenId.toString()} is in your wallet.{' '}
        <a href={`${ink.blockExplorers.default.url}/token/${nft}/instance/${tokenId}`} target="_blank" rel="noreferrer">View on the explorer</a>
      </p>
    );

  async function mint(w: Wallet) {
    setPicking(false);
    setNote(null);
    try {
      setStep('Connecting…');
      const wallet = createWalletClient({ chain: ink, transport: custom(w.provider) });
      const reader = createPublicClient({ chain: ink, transport: custom(w.provider) });
      const accounts = await wallet.requestAddresses();
      if (accounts[0].toLowerCase() !== address.toLowerCase())
        throw new Error(`Only ${short(address)} can mint this blot. Switch to that account in your wallet, then try again.`);
      if ((await wallet.getChainId()) !== ink.id) {
        setStep('Switching to Ink…');
        try {
          await wallet.switchChain({ id: ink.id });
        } catch (e) {
          if (/reject|denied/i.test(String(e))) throw e;
          await wallet.addChain({ chain: ink });
          await wallet.switchChain({ id: ink.id });
        }
      }
      const owned = await reader.readContract({ address: nft, abi: nftAbi, functionName: 'tokenOf', args: [address] });
      if (owned > 0n) return setTokenId(owned);

      setStep('Preparing your blot…');
      const res = await fetch('/api/voucher', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ address }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error);
      const { stats, signature } = body as Voucher;
      const price = await reader.readContract({ address: nft, abi: nftAbi, functionName: 'price' });
      const { request } = await reader.simulateContract({
        account: accounts[0],
        address: nft,
        abi: nftAbi,
        functionName: 'mint',
        args: [{ ...stats, levels: BigInt(stats.levels), txs: BigInt(stats.txs) }, signature],
        value: price,
      });
      setStep(price > 0n ? `Confirm ${formatEther(price)} ETH in your wallet…` : 'Confirm in your wallet…');
      const hash = await wallet.writeContract(request);
      setStep('Minting…');
      const receipt = await reader.waitForTransactionReceipt({ hash });
      if (receipt.status !== 'success') throw new Error('The transaction failed on Ink. Nothing was minted.');
      const [log] = parseEventLogs({ abi: erc721Abi, eventName: 'Transfer', logs: receipt.logs });
      setTokenId(log.args.tokenId);
    } catch (e) {
      setNote(reason(e));
    } finally {
      setStep(null);
    }
  }

  const start = () => {
    if (!wallets.length) setNote('No wallet found in this browser. On a phone, open this page inside your wallet app.');
    else if (wallets.length === 1) mint(wallets[0]);
    else setPicking((p) => !p);
  };

  return (
    <div className="mint">
      <button className="primary" onClick={start} disabled={!!step} aria-expanded={wallets.length > 1 ? picking : undefined}>
        {step ?? 'Mint as an NFT'}
      </button>
      {picking && (
        <div className="picker" role="group" aria-label="Choose a wallet">
          {wallets.map((w) => (
            <button key={w.id} onClick={() => mint(w)}>{w.name}</button>
          ))}
        </div>
      )}
      {note && <p className="note" role="alert">{note}</p>}
    </div>
  );
}
