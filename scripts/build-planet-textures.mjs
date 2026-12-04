// Downloads the planet textures of Solar System Scope (CC BY 4.0, https://www.solarsystemscope.com/textures/)
// and writes WebP copies to public/media/planets/ (PLAN.md §10.4). Run: npm run textures
// Sun, Jupiter and Saturn stay at 2k (they are the close-ups); the rest is 1k.
import { mkdirSync, writeFileSync } from 'node:fs';
import sharp from 'sharp';

const SRC = 'https://www.solarsystemscope.com/textures/download/';
const OUT = 'public/media/planets/';
const FILES = [
  ['2k_sun.jpg', 'sun', 2048],
  ['2k_mercury.jpg', 'mercury', 1024],
  ['2k_venus_atmosphere.jpg', 'venus', 1024],
  ['2k_earth_daymap.jpg', 'earth', 1024],
  ['2k_mars.jpg', 'mars', 1024],
  ['2k_jupiter.jpg', 'jupiter', 2048],
  ['2k_saturn.jpg', 'saturn', 2048],
  ['2k_saturn_ring_alpha.png', 'saturn-ring', 1024],
  ['2k_uranus.jpg', 'uranus', 1024],
  ['2k_neptune.jpg', 'neptune', 1024],
];

mkdirSync(OUT, { recursive: true });
for (const [file, name, width] of FILES) {
  const res = await fetch(SRC + file, { headers: { 'User-Agent': 'static-site-build/1.0' } });
  if (!res.ok) throw new Error(`${file}: HTTP ${res.status}`);
  const input = Buffer.from(await res.arrayBuffer());
  const out = await sharp(input).resize({ width, withoutEnlargement: true }).webp({ quality: 82, alphaQuality: 90 }).toBuffer();
  writeFileSync(`${OUT}${name}.webp`, out);
  const meta = await sharp(out).metadata();
  console.log(`${name}.webp ${meta.width}×${meta.height} ${(out.length / 1024).toFixed(0)} kB`);
}
