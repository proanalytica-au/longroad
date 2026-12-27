import { createLongroadProxy } from '@longroad/next/proxy';

export const dynamic = 'force-dynamic';

export const { GET, POST } = createLongroadProxy({
  server: process.env.LONGROAD_URL ?? 'http://localhost:4400',
  secret: process.env.LONGROAD_PROXY_SECRET,
});
