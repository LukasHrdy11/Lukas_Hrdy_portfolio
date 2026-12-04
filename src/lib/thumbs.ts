// Project preview images: snapshots of the site's own visualizations, rendered by `npm run thumbs`
// (scripts/build-thumbs.mjs) into public/media/thumbs/<slug>.webp — PLAN.md §10.2.
import { withBase } from './paths';

export const THUMB_W = 800;
export const THUMB_H = 500;
const SLUGS = new Set(['kmc-sapphire', 'afm-stm', 'deuteron', 'ephemerides']);

/** URL of a project's preview image, or undefined if it has none. */
export function thumbSrc(slug: string): string | undefined {
  return SLUGS.has(slug) ? withBase(`/media/thumbs/${slug}.webp`) : undefined;
}
