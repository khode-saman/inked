import type { NextConfig } from 'next';

const config: NextConfig = {
  // Early links had the wallet address in them. They now lead home without showing it.
  redirects: async () => [{ source: '/w/:address*', destination: '/', permanent: true }],
  outputFileTracingIncludes: { '/api/card': ['./assets/*.ttf'] },
};
export default config;
