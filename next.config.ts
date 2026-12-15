import { withPayload } from '@payloadcms/next/withPayload';
import type { NextConfig } from 'next';

/**
 * A Node server (Docker, `output: 'standalone'`) running the site and Payload CMS together:
 * the admin at /admin, the API at /api, the pages render on demand and are cached (ISR).
 */
const nextConfig: NextConfig = {
  output: 'standalone',
  // the end-to-end tests build into their own folder (e2e/env.ts), next to the development one
  distDir: process.env.NEXT_DIST_DIR || '.next',
  // Redirects (old addresses → pages) are content: the Átirányítások collection in the admin.
  // One login for everyone: the admin's sends to the site's (/belepes: Google, login link, password),
  // back to where Payload was going (its `redirect`, an /admin path; /belepes checks it).
  redirects: async () => [
    {
      source: '/admin/login',
      has: [{ type: 'query', key: 'redirect', value: '(?<back>/admin.*)' }],
      destination: '/belepes?vissza=:back',
      permanent: false,
    },
    { source: '/admin/login', destination: '/belepes?vissza=/admin', permanent: false },
  ],
  images: {
    // Uploaded media, served by Payload (from local disk or S3)
    localPatterns: [{ pathname: '/api/media/file/**' }],
    // The homepage video facade shows YouTube's own thumbnail until the player is loaded.
    remotePatterns: [{ protocol: 'https', hostname: 'i.ytimg.com', pathname: '/vi/**' }],
  },
};

export default withPayload(nextConfig, { devBundleServerPackages: false });
