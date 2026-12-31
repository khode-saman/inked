const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL;
export const SITE = process.env.NEXT_PUBLIC_SITE_URL || (vercel ? `https://${vercel}` : 'http://localhost:3000');
/** Shape shown before anyone looks up a wallet. Purely decorative. */
export const SAMPLE = [9, 4, 12, 6, 0, 8, 14, 5, 10, 3, 7, 13, 6, 0, 9, 5, 11, 4, 15, 7, 2, 10, 6, 12, 0, 5, 8, 14, 6, 9, 3, 11, 7, 0, 13, 5, 8, 4, 12, 9, 2, 6, 15, 7, 10, 0, 5, 11, 8, 13, 4, 7];
export const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
