// Renders the project preview images (public/media/thumbs/<slug>.webp, 800 × 500) from the site's own
// visualizations (PLAN.md §10.2). Local tool, not part of CI: the images are committed.
// Needs Google Chrome and a running dev server:  npm run dev  →  npm run thumbs
// (other address: THUMBS_URL=http://… ; only some: npm run thumbs -- afm-stm deuteron)
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';
import { sleep, withPage } from './lib/chrome.mjs';

const BASE = (process.env.THUMBS_URL ?? 'http://localhost:4321').replace(/\/$/, '');
const OUT = 'public/media/thumbs';
const [TW, TH] = [800, 500];

const HIDE = 'astro-dev-toolbar, .header { display: none !important; }';

/** slug → page, element to capture, extra CSS, readiness check. */
const TARGETS = {
  'kmc-sapphire': {
    path: '/projects/kmc-sapphire/',
    element: '.kmc__stage',
    css: '.kmc__count, .kmc__legend, .kmc__hint { display: none !important; }',
    trim: true, // the crystal, without the empty stage around it
    fit: 'contain',
    ready: `!!document.querySelector('.kmc.is-live')`,
    settle: 2500,
  },
  'afm-stm': {
    path: '/projects/afm-stm/',
    element: '.stm__stage', // the image and the scan-line profile
    viewport: [1280, 1000],
    fit: 'contain',
    ready: `!!document.querySelector('.stm.is-live')`,
    settle: 500,
  },
  deuteron: {
    path: '/projects/deuteron/',
    element: '.deut__plot',
    css: '.deut__readout { visibility: hidden !important; }',
    ready: `!!document.querySelector('.deut.is-live')`,
    settle: 500,
    fit: 'contain', // keep the axes
    pad: 12,
    viewport: [500, 900], // a narrow chart keeps the axis labels legible after downscaling
  },
  ephemerides: {
    path: '/projects/ephemerides/', // the subpage's own live scene (the hero may show the kMC crystal instead)
    element: '.project__solar',
    css: '.solar__controls, .solar__hint, .solar__comet { display: none !important; }',
    ready: `!!document.querySelector('.solar.is-live')`,
    settle: 4000,
    viewport: [1280, 1000],
    focusBrightest: 0.7, // window around the Sun, as a share of the scene width
  },
};

const only = process.argv.slice(2);
mkdirSync(OUT, { recursive: true });

for (const [slug, target] of Object.entries(TARGETS)) {
  if (only.length && !only.includes(slug)) continue;
  const [width, height] = target.viewport ?? [720, 1000];
  // Reduced motion: every visualization shows its finished static frame.
  await withPage({ width, height, scale: target.scale ?? 2, reducedMotion: true }, async (page) => {
    await page.goto(BASE + target.path);
    await page.addStyle(HIDE + (target.css ?? ''));
    await page.eval(`document.querySelector(${JSON.stringify(target.element)}).scrollIntoView({ block: 'center', behavior: 'instant' })`);
    await page.waitFor(target.ready, 15000);
    await sleep(target.settle);
    const box = await page.eval(`(() => {
      const r = document.querySelector(${JSON.stringify(target.element)}).getBoundingClientRect();
      const pad = ${target.pad ?? 0}; // room for labels drawn outside the element (chart axes)
      return { x: Math.max(0, r.left + scrollX - pad), y: r.top + scrollY - pad, width: r.width + 2 * pad, height: r.height + 2 * pad };
    })()`);
    let img = sharp(await page.screenshot(box));
    const { data, info: raw } = await img.clone().raw().toBuffer({ resolveWithObject: true });
    const px = (x, y) => (y * raw.width + x) * raw.channels;
    if (target.focusBrightest) {
      // Centre a 16:10 window on the brightest spot (the Sun).
      let best = -1;
      let bx = 0;
      let by = 0;
      for (let y = 0; y < raw.height; y += 2) {
        for (let x = 0; x < raw.width; x += 2) {
          const o = px(x, y);
          const v = data[o] + data[o + 1] + data[o + 2];
          if (v > best) [best, bx, by] = [v, x, y];
        }
      }
      const w = Math.round(raw.width * target.focusBrightest);
      const h = Math.round((w * TH) / TW);
      const left = Math.max(0, Math.min(raw.width - w, bx - w / 2));
      const top = Math.max(0, Math.min(raw.height - h, by - h / 2));
      img = sharp(await img.extract({ left: Math.round(left), top: Math.round(top), width: w, height: h }).toBuffer());
    }
    // Padding colour for `contain`: the figure's background behind the element.
    const bg = await page.eval(`(() => {
      for (let e = document.querySelector(${JSON.stringify(target.element)}); e; e = e.parentElement) {
        const c = getComputedStyle(e).backgroundColor;
        if (c && c !== 'rgba(0, 0, 0, 0)' && c !== 'transparent') return c.match(/\\d+/g).slice(0, 3).map(Number);
      }
      return [0, 0, 0];
    })()`);
    const background = { r: bg[0], g: bg[1], b: bg[2] };
    const file = `${OUT}/${slug}.webp`;
    if (target.trim) img = sharp(await img.trim({ threshold: 12 }).extend({ top: 40, bottom: 40, left: 60, right: 60, background }).toBuffer());
    const info = await img
      .resize(TW, TH, { fit: target.fit ?? 'cover', position: 'centre', background })
      .webp({ quality: 78, effort: 6 })
      .toFile(file);
    console.log(`wrote ${file} (${(info.size / 1024).toFixed(0)} KB)`);
  });
}
