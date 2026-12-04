// Renders the Open Graph image (public/og.jpg, 1200 × 630) from the live hero.
// Local tool, not part of CI: the image is committed. Needs Google Chrome and a running
// dev server:  npm run dev  →  npm run og   (other address: OG_URL=http://… npm run og)
import sharp from 'sharp';
import { sleep, withPage } from './lib/chrome.mjs';

const URL = process.env.OG_URL ?? 'http://localhost:4321/?hero=solar';
const OUT = 'public/og.jpg';
const [W, H] = [1200, 630];

// Only the name, the role and the sky: no header, buttons, caption or simulation controls.
const CSS = `
  .header, .hero__actions, .hero__caption, .solar__controls, .solar__comet, astro-dev-toolbar { display: none !important; }
  .hero { min-height: ${H}px !important; }
  .hero__content { padding-block: 11rem 0 !important; }
`;

await withPage({ width: W, height: H }, async (page) => {
  await page.goto(URL);
  await page.addStyle(CSS);
  // Wait until the 3D scene has replaced the static drawing, then let it fade in and settle.
  await page.waitFor(`!!document.querySelector('.solar.is-live')`).catch(() => {});
  await sleep(1500);
  await sharp(await page.screenshot()).jpeg({ quality: 88, mozjpeg: true }).toFile(OUT);
  console.log(`wrote ${OUT}`);
});
