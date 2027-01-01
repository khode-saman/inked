import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import Checker from '@/components/Checker';
import { fromToken } from '@/lib/share';

type Props = { params: Promise<{ token: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { token } = await params;
  if (!fromToken(token)) return {};
  const title = 'A year on Ink, 2026';
  return {
    title,
    robots: { index: false },
    openGraph: { title, images: [{ url: `/api/card?s=${token}`, width: 1200, height: 630 }] },
    twitter: { card: 'summary_large_image' },
  };
}

export default async function Page({ params }: Props) {
  const { token } = await params;
  if (!fromToken(token)) redirect('/');
  return <Checker shared={token} />;
}
