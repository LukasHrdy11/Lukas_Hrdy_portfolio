// Acceptance checks for src/lib/ephemeris.ts (PLAN.md §6.1 "Done when").
// Run: npm run check:ephemeris
import { readFileSync } from 'node:fs';
import {
  cometPosition,
  solveBarker,
  solveCometKepler,
  jdFromMs,
  norm,
  planetPosition,
  solveHyperbolicKepler,
  type Comet,
  type OrbitData,
  type Vec3,
} from '../src/lib/ephemeris';

const data = JSON.parse(readFileSync('public/data/orbits.json', 'utf8')) as OrbitData & {
  comet: { validation: { rows: (string | number)[][] } };
};
const planet = (name: string) => data.planets.find((p) => p.name === name)!;

let failed = 0;
function check(label: string, value: number, expected: number, tol: number) {
  const ok = Math.abs(value - expected) <= tol;
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}: ${value.toFixed(5)} (expected ${expected} ± ${tol})`);
}

// (a) Sanity: distances and the Earth's longitude at the March equinox.
const equinox = jdFromMs(Date.UTC(2026, 2, 20, 14, 46));
const earth = planetPosition(planet('EM_Bary'), equinox);
check('Earth distance [au]', norm(earth), 1.0, 0.02);
check('Jupiter distance [au]', norm(planetPosition(planet('Jupiter'), equinox)), 5.2, 0.3);
const lon = ((Math.atan2(earth[1], earth[0]) * 180) / Math.PI + 360) % 360;
// At the equinox the longitude is 180° in the equinox of date; the elements are
// referred to J2000, so general precession (50.29″/yr × 26.2 yr) is subtracted.
const precession = (50.29 / 3600) * ((equinox - 2451545) / 365.25);
check('Earth heliocentric longitude at 2026-03-20 [deg, J2000]', lon, 180 - precession, 0.05);

// (b) Comet C/2017 K2 against the output of the SOČ program.
const { comet } = data;
check('comet r(T_perihelion) [au]', norm(cometPosition(comet, comet.perihelion_JD)), comet.q_au, 1e-9);
for (const row of comet.validation.rows) {
  const [date, jd, , , , , rSun, delta, earthSun] = row as [string, ...number[]];
  const c = cometPosition(comet, jd);
  const e = planetPosition(planet('EM_Bary'), jd);
  const d: Vec3 = [c[0] - e[0], c[1] - e[1], c[2] - e[2]];
  check(`${date} comet–Sun [au]`, norm(c), rSun, 0.01);
  check(`${date} comet–Earth [au]`, norm(d), delta, 0.01);
  check(`${date} Earth–Sun [au]`, norm(e), earthSun, 0.01);
}

// Solver: the residual of M = e·sinh H − H stays tiny across the whole range used.
let worst = 0;
for (let M = -3e-4; M <= 3e-4; M += 1e-6) {
  const H = solveHyperbolicKepler(M, comet.e);
  worst = Math.max(worst, Math.abs(comet.e * Math.sinh(H) - H - M));
}
check('hyperbolic solver worst residual', worst, 0, 1e-15);

// Continuity through perihelion (no jump between consecutive hours).
let maxStep = 0;
let prev = cometPosition(comet, comet.perihelion_JD - 2);
for (let h = 1; h <= 96; h++) {
  const cur = cometPosition(comet, comet.perihelion_JD - 2 + h / 24);
  maxStep = Math.max(maxStep, Math.hypot(cur[0] - prev[0], cur[1] - prev[1], cur[2] - prev[2]));
  prev = cur;
}
check('comet max hourly step near perihelion [au]', maxStep, 0.00075, 0.0001);


// (c) Comet orbits of any eccentricity (PLAN.md §10.4): elliptic, parabolic, hyperbolic.
const GAUSS_K = 0.01720209895;
const J2000 = 2451545.0;
const D2R = Math.PI / 180;
const dist = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

// The elliptic branch reproduces every planet at J2000 from its perihelion elements.
let worstPlanet = 0;
for (const p of data.planets) {
  const el = p.elements;
  const n = GAUSS_K / el.a_au ** 1.5; // rad/day
  const M0 = ((((el.L_deg - el.varpi_deg) % 360) + 540) % 360) - 180;
  const asComet: Comet = {
    name: p.name,
    perihelion_JD: J2000 - (M0 * D2R) / n,
    q_au: el.a_au * (1 - el.e),
    e: el.e,
    i_deg: el.I_deg,
    omega_deg: el.varpi_deg - el.Omega_deg,
    Omega_deg: el.Omega_deg,
  };
  const still = { ...p, rates_per_century: { a_au: 0, e: 0, I_deg: 0, L_deg: 0, varpi_deg: 0, Omega_deg: 0 } };
  worstPlanet = Math.max(worstPlanet, dist(cometPosition(asComet, J2000), planetPosition(still, J2000)));
}
check('elliptic branch vs planets at J2000, worst [au]', worstPlanet, 0, 1e-9);

const base: Comet = { name: 'test', perihelion_JD: 2461000.5, q_au: 1.2, e: 0, i_deg: 40, omega_deg: 120, Omega_deg: 250 };
for (const e of [0.2, 0.9, 0.999, 1, 1.001, 3]) {
  const c = { ...base, e };
  check(`r(T_perihelion) = q, e = ${e} [au]`, norm(cometPosition(c, c.perihelion_JD)), c.q_au, 1e-12);
}

// Solver residuals: near M = 0 for e → 1, over a whole turn, and after several turns.
let worstE = 0;
for (const e of [0.5, 0.97, 0.999, 0.999999]) {
  for (let M = -7; M <= 7; M += 0.0137) {
    for (const m of [M, M * 1e-4]) {
      const E = solveCometKepler(m, e);
      worstE = Math.max(worstE, Math.abs(E - e * Math.sin(E) - m) / Math.max(1, Math.abs(m)));
    }
  }
}
check('elliptic solver worst relative residual', worstE, 0, 1e-13);
let worstB = 0;
for (let W = -1e4; W <= 1e4; W += 7.3) {
  for (const w of [W, W * 1e-6]) {
    const D = solveBarker(w);
    worstB = Math.max(worstB, Math.abs(D + (D * D * D) / 3 - w) / Math.max(1, Math.abs(w)));
  }
}
check('parabolic solver worst relative residual', worstB, 0, 1e-12);

// Continuity across e = 1: nearly parabolic ellipse, parabola and hyperbola agree.
let worstGap = 0;
for (let d = -100; d <= 100; d += 0.5) {
  const jd = base.perihelion_JD + d;
  const pPar = cometPosition({ ...base, e: 1 }, jd);
  worstGap = Math.max(
    worstGap,
    dist(cometPosition({ ...base, e: 1 - 1e-6 }, jd), pPar),
    dist(cometPosition({ ...base, e: 1 + 1e-6 }, jd), pPar),
  );
}
check('e = 1 ± 1e-6 vs parabola over ±100 d, worst [au]', worstGap, 0, 1e-4);


// (d) Comet of the day (scripts/fetch-comet.ts): the two-body orbit drawn in the scene
// agrees with JPL Horizons' distances on the build date.
const cotd = JSON.parse(readFileSync('public/data/comet.json', 'utf8')) as Comet & {
  jd: number;
  r_au: number;
  delta_au: number;
};
const cPos = cometPosition(cotd, cotd.jd);
check(`${cotd.name} comet–Sun vs Horizons [au]`, norm(cPos), cotd.r_au, 0.02);
check(`${cotd.name} comet–Earth vs Horizons [au]`, dist(cPos, planetPosition(planet('EM_Bary'), cotd.jd)), cotd.delta_au, 0.02);

if (failed) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log('\nall ephemeris checks passed');
