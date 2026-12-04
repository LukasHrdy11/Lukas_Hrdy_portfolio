// Simplified constant-current STM of the Si(111)-7×7 surface (PLAN.md §10.2) — an illustration,
// not output of the afm-stm demo. Pure functions, no DOM.
//
// Surface: the dimer–adatom–stacking-fault (DAS) model reduced to what an STM sees: 12 adatoms per
// unit cell (6 per triangular half: 3 corner + 3 centre adatoms), a deep corner hole at every cell
// corner, and a slightly higher apparent height of the faulted half.
// Lengths are in Si(111)-1×1 surface spacings (a = 3.84 Å) laterally and in Å vertically.
// Time is in line times: one forward scan line takes 1.

const SQ3 = Math.sqrt(3);
/** 7×7 cell vectors: A1 = (7, 0), A2 = (3.5, 7·√3/2). */
const A1: [number, number] = [7, 0];
const A2: [number, number] = [3.5, (7 * SQ3) / 2];

const ADATOM_SIGMA = 0.48; // width of an adatom's apparent bump
const ADATOM_HEIGHT = 1.0; // Å
const CORNER_BONUS = 0.12; // corner adatoms look slightly higher than centre adatoms
const FAULTED_BONUS = 0.25; // the faulted half looks slightly higher
const HOLE_SIGMA = 1.05;
const HOLE_DEPTH = 1.5; // Å
const CUTOFF = 3.2; // ignore contributions further away than this (in spacings)

/** Image window: VIEW × VIEW spacings (≈ 2.6 unit cells across), N × N pixels. */
export const VIEW = 18.5;
export const N = 144;
/** Controller substeps per pixel. */
const SUB = 6;
const TAU = 0.01; // z-piezo response time (line times); slow enough that a badly tuned loop rings visibly
const TWO_KAPPA = 2.2; // 2κ in 1/Å: ln I = −2κ · gap
const NOISE = 0.04;
const DELAY = 2; // substeps: the current reaches the controller this late
/** Gains as shown on the sliders → internal units. */
const P_SCALE = 1;
const I_SCALE = 10;
/** The tip stays inside this z range (Å), like a piezo at its limits. */
const Z_MIN = -4;
const Z_MAX = 4;

interface Feature { x: number; y: number; a: number; s2: number }

let features: Feature[] | null = null;

/** All adatoms and corner holes covering the window (plus a margin). */
function buildFeatures(): Feature[] {
  const list: Feature[] = [];
  // Shift so the window does not start on a corner hole.
  const ox = -1.3;
  const oy = -1.9;
  for (let n = -3; n <= 5; n++) {
    for (let m = -2; m <= 4; m++) {
      const cx = ox + n * A1[0] + m * A2[0];
      const cy = oy + n * A1[1] + m * A2[1];
      if (cx < -12 || cx > VIEW + 12 || cy < -12 || cy > VIEW + 12) continue;
      list.push({ x: cx, y: cy, a: -HOLE_DEPTH, s2: 2 * HOLE_SIGMA ** 2 });
      // Two halves of the rhombic cell: (0, A1, A2) faulted, (A1, A1 + A2, A2) unfaulted.
      const halves: [number, number][][] = [
        [[0, 0], A1, A2],
        [A1, [A1[0] + A2[0], A1[1] + A2[1]], A2],
      ];
      halves.forEach((tri, half) => {
        const gx = (tri[0][0] + tri[1][0] + tri[2][0]) / 3;
        const gy = (tri[0][1] + tri[1][1] + tri[2][1]) / 3;
        // Adatom triangle: the half scaled by 4/7 about its centroid (adatom spacing 2a).
        const v = tri.map(([x, y]) => [gx + (4 / 7) * (x - gx), gy + (4 / 7) * (y - gy)]);
        const bonus = half === 0 ? FAULTED_BONUS : 0;
        for (let k = 0; k < 3; k++) {
          const [x, y] = v[k];
          const [x2, y2] = v[(k + 1) % 3];
          list.push({ x: cx + x, y: cy + y, a: ADATOM_HEIGHT + CORNER_BONUS + bonus, s2: 2 * ADATOM_SIGMA ** 2 });
          list.push({ x: cx + (x + x2) / 2, y: cy + (y + y2) / 2, a: ADATOM_HEIGHT + bonus, s2: 2 * ADATOM_SIGMA ** 2 });
        }
      });
    }
  }
  return list;
}

/** Apparent height (constant-current contour) at (x, y), in Å. */
export function surface(x: number, y: number): number {
  features ??= buildFeatures();
  let z = 0;
  for (const f of features) {
    const dx = x - f.x;
    const dy = y - f.y;
    if (dx > CUTOFF || dx < -CUTOFF || dy > CUTOFF || dy < -CUTOFF) continue;
    z += f.a * Math.exp(-(dx * dx + dy * dy) / f.s2);
  }
  return z;
}

const W = N * SUB;
const topo = new Float32Array(N * W);
const done = new Uint8Array(N);
/** Ideal contour of row r (row 0 at the top), sampled at every substep; computed on first use. */
export function contourRow(r: number): Float32Array {
  const line = topo.subarray(r * W, (r + 1) * W);
  if (!done[r]) {
    const y = VIEW * (1 - (r + 0.5) / N);
    for (let q = 0; q < W; q++) line[q] = surface((VIEW * (q + 0.5)) / W, y);
    done[r] = 1;
  }
  return line;
}

let range: [number, number] | null = null;
/** Height range of the ideal image (colour scale limits), from a coarse grid. */
export function heightRange(): [number, number] {
  if (range) return range;
  let lo = Infinity;
  let hi = -Infinity;
  const n = 240;
  for (let a = 0; a < n; a++) {
    for (let b = 0; b < n; b++) {
      const v = surface((VIEW * (a + 0.5)) / n, (VIEW * (b + 0.5)) / n);
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
  }
  range = [lo, hi];
  return range;
}

/** Tip and controller state; persists from line to line, like a real raster scan. */
export interface Tip { z: number; integral: number; seed: number; lag: Float32Array; k: number }

export function newTip(): Tip {
  const z = contourRow(0)[0];
  return { z, integral: z, seed: 7, lag: new Float32Array(DELAY + 1), k: 0 };
}

function noise(tip: Tip) {
  // xorshift → roughly uniform in [−1, 1]
  let s = tip.seed;
  s ^= s << 13;
  s ^= s >>> 17;
  s ^= s << 5;
  tip.seed = s;
  return ((s >>> 0) / 4294967296) * 2 - 1;
}

/** ln(I / I_set) for the tip at height z over a contour height h. */
export const logCurrent = (z: number, h: number) => -TWO_KAPPA * (z - h);

/**
 * Scan row r forward with gains (p, i), starting at sample q0 and ending before q1 (substep indices);
 * writes the tip height of every substep into `trace` (length N · SUB).
 */
export function scan(tip: Tip, r: number, q0: number, q1: number, p: number, i: number, trace: Float32Array) {
  const w = W;
  const t = contourRow(r);
  const dt = 1 / w;
  const kp = p * P_SCALE;
  const ki = i * I_SCALE;
  for (let q = q0; q < q1; q++) {
    const h = t[q];
    // The current reaches the controller DELAY substeps late (preamplifier + sampling).
    tip.lag[tip.k] = Math.max(-3, Math.min(3, logCurrent(tip.z, h) + NOISE * noise(tip)));
    tip.k = (tip.k + 1) % tip.lag.length;
    const e = tip.lag[tip.k];
    // The controller acts on the logarithm of the current, as a real STM log amplifier does;
    // its output is the z-piezo set point (P + I), the piezo follows with a time constant TAU.
    tip.integral += ki * e * dt;
    tip.integral = Math.max(Z_MIN, Math.min(Z_MAX, tip.integral));
    const target = tip.integral + kp * e;
    tip.z += ((target - tip.z) * dt) / TAU;
    tip.z = Math.max(Z_MIN, Math.min(Z_MAX, tip.z));
    trace[q] = tip.z;
  }
}

/** Pixel value of row r from the per-substep trace (mean over the pixel). */
export function pixelRow(trace: Float32Array, out: Float32Array) {
  for (let c = 0; c < N; c++) {
    let s = 0;
    for (let k = 0; k < SUB; k++) s += trace[c * SUB + k];
    out[c] = s / SUB;
  }
}

export const SUBSTEPS = SUB;

/** STM colour map (dark → copper → gold → pale), t in [0, 1] → [r, g, b]. */
export function stmColor(t: number): [number, number, number] {
  t = Math.max(0, Math.min(1, t)) ** 1.6; // darker substrate, adatoms stand out
  const stops: [number, number, number, number][] = [
    [0, 8, 6, 12],
    [0.3, 92, 40, 14],
    [0.6, 196, 120, 34],
    [0.82, 240, 190, 84],
    [1, 255, 244, 205],
  ];
  for (let k = 1; k < stops.length; k++) {
    if (t <= stops[k][0]) {
      const [t0, r0, g0, b0] = stops[k - 1];
      const [t1, r1, g1, b1] = stops[k];
      const u = (t - t0) / (t1 - t0);
      return [r0 + u * (r1 - r0), g0 + u * (g1 - g0), b0 + u * (b1 - b0)];
    }
  }
  return [255, 244, 205];
}
