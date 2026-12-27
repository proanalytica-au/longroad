import { fileURLToPath } from 'node:url';
import type { NextConfig } from 'next';

const config: NextConfig = {
  output: 'standalone',
  outputFileTracingRoot: fileURLToPath(new URL('../../', import.meta.url)),
  poweredByHeader: false,
  // Both load files of their own at run time, so they stay ordinary node_modules.
  serverExternalPackages: ['pdfkit', '@jsquash/webp'],
  outputFileTracingIncludes: { '/**': ['../../node_modules/@jsquash/webp/codec/dec/webp_dec.wasm'] },
  experimental: { serverActions: { bodySizeLimit: '10mb' } },
  async headers() {
    return [
      {
        // Dashboard and report pages must not be framed. Ad endpoints set their own policy.
        source: '/((?!api/ad).*)',
        headers: [
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'same-origin' },
        ],
      },
    ];
  },
};

export default config;
