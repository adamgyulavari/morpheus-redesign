import type { Metadata } from 'next';

import type { ImageRef } from './types';

/**
 * The <head> metadata of a page: title, description, canonical URL and Open Graph (sharing).
 * Next.js replaces (not merges) a parent's `openGraph`, so every route builds the full set here.
 * Relative URLs are made absolute with `metadataBase` (the root layout, NEXT_PUBLIC_SERVER_URL).
 */
export function pageMetadata({
  title,
  description,
  image,
  path,
  siteName,
  type = 'website',
  noindex = false,
  shareUrl,
}: {
  title: string;
  description?: string;
  image?: ImageRef;
  path: string;
  siteName: string;
  type?: 'website' | 'article';
  /** Rejtve a keresők elől: its links are still followed. */
  noindex?: boolean;
  /** Where a shared link leads (og:url), when not the canonical path: a production page on one date. */
  shareUrl?: string;
}): Metadata {
  return {
    title,
    description,
    ...(noindex && { robots: { index: false, follow: true } }),
    alternates: { canonical: path },
    openGraph: {
      type,
      locale: 'hu_HU',
      siteName,
      url: shareUrl ?? path,
      title,
      description,
      images: image ? [{ url: image.src, width: image.width, height: image.height, alt: image.alt }] : undefined,
    },
  };
}

/** NOINDEX=true (staging): no page is indexed (robots.txt still lets crawlers read that), so a copy never competes with the site. */
export const indexable = () => process.env.NOINDEX !== 'true';

/** Same as the previous (WordPress) site: allow large image previews in search results. */
export const robots = (): Metadata['robots'] =>
  indexable() ? { index: true, follow: true, 'max-image-preview': 'large' } : { index: false, follow: false };
