import type { NextConfig } from 'next';

const config: NextConfig = {
  outputFileTracingIncludes: { '/api/card': ['./assets/*.ttf'] },
};
export default config;
