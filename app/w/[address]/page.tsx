import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import Checker from '@/components/Checker';
import { parseAddress } from '@/lib/wallet';
import { short } from '@/lib/site';

type Props = { params: Promise<{ address: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const address = parseAddress((await params).address);
  if (!address) return {};
  const title = `${short(address)} on Ink in 2026`;
  return {
    title,
    openGraph: { title, images: [{ url: `/api/card?address=${address}`, width: 1200, height: 630 }] },
    twitter: { card: 'summary_large_image' },
  };
}

export default async function Page({ params }: Props) {
  const address = parseAddress((await params).address);
  if (!address) notFound();
  return <Checker initial={address} />;
}
