// Picks today's brightest comet and writes public/data/comet.json (PLAN.md §10.4).
// Run: npm run comet (CI runs it daily before the build).
//
// 1. JPL SBDB Query API: comets with perihelion within ±400 days and q < 6 au, with their
//    perihelion elements and total-magnitude parameters M1, K1.
// 2. A local two-body estimate m = M1 + 5 log Δ + K1 log r ranks them; the best few are
//    asked from JPL Horizons for today's predicted total magnitude (T-mag), RA/Dec (J2000)
//    and constellation. The brightest one with a consistent orbit wins.
//
// Never fails the build: on any problem it keeps the committed comet.json and exits 0.
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { cometPosition, jdFromMs, norm, planetPosition, type Comet, type OrbitData, type Vec3 } from '../src/lib/ephemeris';

const OUT = 'public/data/comet.json';
const SBDB = 'https://ssd-api.jpl.nasa.gov/sbdb_query.api';
const HORIZONS = 'https://ssd.jpl.nasa.gov/api/horizons.api';
const HEADERS = { 'User-Agent': 'static-site-build/1.0 (comet of the day)' };
const WINDOW_DAYS = 400;
const MAX_Q_AU = 6;
const CANDIDATES = 8;
const MAX_ORBIT_GAP_AU = 0.05;

export interface CometOfTheDay extends Comet {
  designation: string;
  epoch_JD: number;
  /** UTC date of the ephemeris (00:00 UT) and its Julian date. */
  date: string;
  jd: number;
  mag: number;
  ra_deg: number;
  dec_deg: number;
  /** IAU three-letter constellation abbreviation. */
  constellation: string;
  /** Horizons' heliocentric and geocentric distances, kept for npm run check:ephemeris. */
  r_au: number;
  delta_au: number;
  source: string;
}

async function get(url: string, params: Record<string, string>, timeoutMs: number): Promise<string> {
  const u = `${url}?${new URLSearchParams(params)}`;
  let lastErr: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(u, { headers: HEADERS, signal: AbortSignal.timeout(timeoutMs) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.text();
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr;
}

const finite = (...xs: number[]) => xs.every(Number.isFinite);
const dist = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** Today's row of a Horizons observer table (CSV, angles in degrees). */
async function horizons(designation: string, date: string) {
  const next = new Date(Date.parse(date) + 86_400_000).toISOString().slice(0, 10);
  const text = await get(
    HORIZONS,
    {
      format: 'json',
      COMMAND: `'DES=${designation};NOFRAG;CAP'`,
      EPHEM_TYPE: 'OBSERVER',
      CENTER: "'500@399'",
      START_TIME: `'${date}'`,
      STOP_TIME: `'${next}'`,
      STEP_SIZE: "'1d'",
      QUANTITIES: "'1,9,19,20,29'",
      CSV_FORMAT: 'YES',
      ANG_FORMAT: 'DEG',
      OBJ_DATA: 'NO',
    },
    60_000,
  );
  const result: string = JSON.parse(text).result ?? '';
  const soe = result.indexOf('$$SOE');
  if (soe < 0) throw new Error('no ephemeris (ambiguous designation?)');
  const header = result
    .slice(0, soe)
    .split('\n')
    .reverse()
    .find((l) => l.includes('Cnst'));
  if (!header) throw new Error('no table header');
  const cols = header.split(',').map((c) => c.trim());
  const row = result.slice(soe + 5).trim().split('\n')[0].split(',').map((c) => c.trim());
  // Exact names first ('r' must not match 'rdot'), then prefixes ('R.A._(ICRF)').
  const at = (name: string) => {
    const i = cols.indexOf(name);
    return row[i >= 0 ? i : cols.findIndex((c) => c.startsWith(name))];
  };
  return {
    ra: Number(at('R.A.')),
    dec: Number(at('DEC')),
    mag: Number(at('T-mag')),
    r: Number(at('r')),
    delta: Number(at('delta')),
    constellation: at('Cnst') ?? '',
  };
}

async function main() {
  const orbits = JSON.parse(readFileSync('public/data/orbits.json', 'utf8')) as OrbitData;
  const earth = orbits.planets.find((p) => p.name === 'EM_Bary')!;
  const date = new Date().toISOString().slice(0, 10);
  const jd = jdFromMs(Date.parse(date));
  const earthPos = planetPosition(earth, jd);

  const fields = ['full_name', 'pdes', 'e', 'q', 'tp', 'i', 'om', 'w', 'M1', 'K1', 'epoch'];
  const sbdb = JSON.parse(
    await get(
      SBDB,
      {
        fields: fields.join(','),
        'sb-kind': 'c',
        'full-prec': 'true',
        'sb-cdata': JSON.stringify({
          AND: [`q|LT|${MAX_Q_AU}`, `tp|RG|${(jd - WINDOW_DAYS).toFixed(1)}|${(jd + WINDOW_DAYS).toFixed(1)}`],
        }),
      },
      150_000,
    ),
  ) as { data?: (string | null)[][] };

  const ranked = (sbdb.data ?? [])
    .map((row) => {
      const v = Object.fromEntries(fields.map((f, i) => [f, row[i]])) as Record<string, string | null>;
      const num = (k: string) => (v[k] == null ? NaN : Number(v[k]));
      const comet: Comet = {
        name: (v.full_name ?? '').trim(),
        perihelion_JD: num('tp'),
        q_au: num('q'),
        e: num('e'),
        i_deg: num('i'),
        omega_deg: num('w'),
        Omega_deg: num('om'),
      };
      const M1 = num('M1');
      const K1 = num('K1');
      if (!comet.name || !v.pdes || !finite(comet.perihelion_JD, comet.q_au, comet.e, comet.i_deg, comet.omega_deg, comet.Omega_deg, M1, K1)) {
        return null;
      }
      const p = cometPosition(comet, jd);
      const estimate = M1 + 5 * Math.log10(dist(p, earthPos)) + K1 * Math.log10(norm(p));
      return { comet, designation: v.pdes, epoch: num('epoch'), estimate, p };
    })
    .filter((c): c is NonNullable<typeof c> => c !== null && Number.isFinite(c.estimate))
    .sort((a, b) => a.estimate - b.estimate)
    .slice(0, CANDIDATES);
  if (!ranked.length) throw new Error('SBDB returned no usable comets');

  let best: CometOfTheDay | null = null;
  for (const c of ranked) {
    try {
      const h = await horizons(c.designation, date);
      if (!finite(h.ra, h.dec, h.mag, h.r, h.delta) || !/^[A-Z][A-Za-z]{2}$/.test(h.constellation)) {
        console.warn(`comet: ${c.comet.name}: incomplete Horizons row, skipped`);
        continue;
      }
      // The two-body orbit drawn in the scene must match Horizons today.
      const gap = Math.max(Math.abs(norm(c.p) - h.r), Math.abs(dist(c.p, earthPos) - h.delta));
      if (gap > MAX_ORBIT_GAP_AU) {
        console.warn(`comet: ${c.comet.name}: two-body orbit off by ${gap.toFixed(3)} au, skipped`);
        continue;
      }
      console.log(`comet: ${c.comet.name.padEnd(32)} T-mag ${h.mag.toFixed(1).padStart(5)} (estimate ${c.estimate.toFixed(1)})`);
      if (!best || h.mag < best.mag) {
        best = {
          ...c.comet,
          designation: c.designation,
          epoch_JD: c.epoch,
          date,
          jd,
          mag: h.mag,
          ra_deg: h.ra,
          dec_deg: h.dec,
          constellation: h.constellation,
          r_au: h.r,
          delta_au: h.delta,
          source: 'JPL SBDB Query API (perihelion elements) + JPL Horizons (T-mag, RA/Dec J2000, constellation)',
        };
      }
    } catch (err) {
      console.warn(`comet: ${c.comet.name}: Horizons failed (${(err as Error).message}), skipped`);
    }
  }
  if (!best) throw new Error('no candidate passed');

  const tmp = `${OUT}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(best, null, 2)}\n`);
  renameSync(tmp, OUT);
  console.log(`comet: wrote ${OUT}: ${best.name}, ${best.mag} mag in ${best.constellation} on ${date}`);
}

main().catch((err) => {
  console.warn(`comet: keeping the committed ${OUT} (${(err as Error).message})`);
});
