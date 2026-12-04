// Constant-current STM image of Si(111)-7×7 building up line by line (PLAN.md §10.2).
// The model lives in src/lib/stm.ts; this file only animates and draws it.
import { N, SUBSTEPS, contourRow, heightRange, logCurrent, newTip, pixelRow, scan, stmColor, type Tip } from '../lib/stm';

const LINE_TIME = 0.085; // seconds per scan line → one image in ≈ 12 s
const END_PAUSE = 1.6; // seconds between two images
const W = N * SUBSTEPS;

const C_ICE = '#8fd3ff';
const C_AMBER = '#f2b25c';
const C_DIM = '#9aa7bf';
const C_DEEP = '#0c1322';

export function mountStmScan(root: HTMLElement) {
  const imageCanvas = root.querySelector<HTMLCanvasElement>('[data-image]')!;
  const profileCanvas = root.querySelector<HTMLCanvasElement>('[data-profile]')!;
  const ic = imageCanvas.getContext('2d');
  const pc = profileCanvas.getContext('2d');
  if (!ic || !pc) return;
  const pIn = root.querySelector<HTMLInputElement>('[data-gain="p"]')!;
  const iIn = root.querySelector<HTMLInputElement>('[data-gain="i"]')!;
  const pOut = root.querySelector<HTMLElement>('[data-out="p"]')!;
  const iOut = root.querySelector<HTMLElement>('[data-out="i"]')!;
  const playBtn = root.querySelector<HTMLButtonElement>('[data-act="play"]')!;
  const currentOut = root.querySelector<HTMLElement>('[data-current]')!;
  const lang = root.dataset.lang!;
  const nf1 = new Intl.NumberFormat(lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const nf2 = new Intl.NumberFormat(lang, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const [hLo, hHi] = heightRange();
  // Colour scale: the ideal image spans the scale with a little headroom, so a ringing tip clips.
  const cLo = hLo - 0.15;
  const cHi = hHi + 0.15;

  // The N × N image lives in an offscreen canvas, scaled up (smoothed) for display.
  const img = document.createElement('canvas');
  img.width = img.height = N;
  const imgCtx = img.getContext('2d')!;
  const pixels = imgCtx.createImageData(N, N);
  for (let k = 3; k < pixels.data.length; k += 4) pixels.data[k] = 255; // opaque black until scanned

  // — Scan state —
  let tip: Tip = newTip();
  let row = 0;
  let q = 0; // substep within the row
  let pause = 0;
  let lastE = 0;
  const trace = new Float32Array(W);
  const rowValues = new Float32Array(N);
  let playing = !reducedMotion;

  const gains = () => [Number(pIn.value), Number(iIn.value)] as const;

  function writePixels(r: number, upTo: number) {
    pixelRow(trace, rowValues);
    const full = Math.floor(upTo / SUBSTEPS);
    for (let c = 0; c < full; c++) {
      const [R, G, B] = stmColor((rowValues[c] - cLo) / (cHi - cLo));
      const o = (r * N + c) * 4;
      pixels.data[o] = R;
      pixels.data[o + 1] = G;
      pixels.data[o + 2] = B;
    }
  }

  /** Advance the scan by dt seconds. */
  function step(dt: number) {
    const [p, i] = gains();
    let s = dt;
    while (s > 0) {
      if (row >= N) {
        pause += s;
        if (pause > END_PAUSE) {
          row = 0;
          q = 0;
          pause = 0;
        }
        return;
      }
      const todo = Math.min(W - q, Math.ceil((s / LINE_TIME) * W));
      scan(tip, row, q, q + todo, p, i, trace);
      q += todo;
      s -= (todo / W) * LINE_TIME;
      writePixels(row, q);
      if (q >= W) {
        row++;
        q = 0;
      }
    }
  }

  /** Scan a whole image at once (static frame, or new gains while paused). */
  function scanAll() {
    const [p, i] = gains();
    tip = newTip();
    for (let r = 0; r < N; r++) {
      scan(tip, r, 0, W, p, i, trace);
      writePixels(r, W);
    }
    row = N;
    q = 0;
    pause = 0;
  }

  // — Drawing —
  let size = 1; // image side (CSS px)
  let pw = 1;
  let ph = 1;
  const dpr = () => Math.min(window.devicePixelRatio || 1, 2);

  function resize() {
    // Floor and 1 px slack: a rounded-up width would make the flex row wrap.
    const avail = Math.floor(imageCanvas.parentElement!.getBoundingClientRect().width) - 1;
    const wide = avail >= 560;
    size = wide ? Math.floor((avail - 24) * 0.56) : avail;
    pw = wide ? avail - 24 - size : avail;
    ph = wide ? size : Math.round(size * 0.42);
    const d = dpr();
    for (const [cv, w, h] of [[imageCanvas, size, size], [profileCanvas, pw, ph]] as const) {
      cv.width = Math.round(w * d);
      cv.height = Math.round(h * d);
      cv.style.width = `${w}px`;
      cv.style.height = `${h}px`;
    }
  }

  function drawImage() {
    imgCtx.putImageData(pixels, 0, 0);
    const d = dpr();
    const s = size * d;
    ic!.imageSmoothingEnabled = true;
    ic!.imageSmoothingQuality = 'high';
    ic!.drawImage(img, 0, 0, s, s);
    if (row < N) {
      // Current scan line and the tip's position on it.
      const y = ((row + 0.5) / N) * s;
      ic!.strokeStyle = 'rgba(143, 211, 255, 0.45)';
      ic!.lineWidth = d;
      ic!.beginPath();
      ic!.moveTo(0, y);
      ic!.lineTo(s, y);
      ic!.stroke();
      ic!.fillStyle = C_ICE;
      ic!.beginPath();
      ic!.arc((q / W) * s, y, 2.5 * d, 0, 2 * Math.PI);
      ic!.fill();
    }
  }

  function drawProfile() {
    const c = pc!;
    const d = dpr();
    c.setTransform(d, 0, 0, d, 0, 0);
    c.clearRect(0, 0, pw, ph);
    const line = contourRow(Math.min(row, N - 1));
    const upTo = row < N ? q : W;
    // z range: the contour in the lower part, room for the tip above it.
    const top = hHi + 1.6;
    const bottom = hLo - 0.4;
    const px = (k: number) => ((k + 0.5) / W) * pw;
    const py = (z: number) => ((top - z) / (top - bottom)) * ph;

    // Ideal constant-current contour of this line (dashed) with a faint fill.
    c.beginPath();
    for (let k = 0; k < W; k += 2) {
      const v = line[k];
      k ? c.lineTo(px(k), py(v)) : c.moveTo(px(k), py(v));
    }
    c.lineTo(pw, ph);
    c.lineTo(0, ph);
    c.closePath();
    c.fillStyle = 'rgba(95, 159, 201, 0.10)';
    c.fill();
    c.setLineDash([4, 4]);
    c.strokeStyle = C_DIM;
    c.lineWidth = 1;
    c.beginPath();
    for (let k = 0; k < W; k += 2) {
      const v = line[k];
      k ? c.lineTo(px(k), py(v)) : c.moveTo(px(k), py(v));
    }
    c.stroke();
    c.setLineDash([]);

    // Recorded tip height so far.
    if (upTo > 1) {
      c.strokeStyle = C_AMBER;
      c.lineWidth = 2;
      c.lineJoin = 'round';
      c.beginPath();
      for (let k = 0; k < upTo; k++) (k ? c.lineTo(px(k), py(trace[k])) : c.moveTo(px(k), py(trace[k])));
      c.stroke();
    }

    // Tip: a cone ending in an apex atom, a fixed gap above the recorded height.
    const k = Math.max(0, upTo - 1);
    const rr = Math.max(3, pw / 90);
    const tx = Math.min(px(k), pw - rr * 3.5); // keep the whole tip inside the panel
    const ty = py(trace[k] + 0.55);
    c.fillStyle = C_DEEP;
    c.strokeStyle = C_ICE;
    c.lineWidth = 1.5;
    c.beginPath();
    const base = ty - rr * 11;
    c.moveTo(tx - rr * 3, base);
    c.lineTo(tx - rr * 0.8, ty - rr * 1.2);
    c.lineTo(tx + rr * 0.8, ty - rr * 1.2);
    c.lineTo(tx + rr * 3, base);
    c.closePath();
    c.fill();
    c.stroke();
    c.beginPath();
    c.arc(tx, ty - rr, rr, 0, 2 * Math.PI);
    c.fill();
    c.stroke();

    lastE = logCurrent(trace[k], line[k]);
    currentOut.textContent = nf2.format(Math.exp(lastE));
  }

  function draw() {
    drawImage();
    drawProfile();
  }

  // — Loop: runs only while playing, on screen and in a visible tab —
  let raf = 0;
  let last = 0;
  let inView = true;
  function frame(now: number) {
    raf = requestAnimationFrame(frame);
    step(Math.min((now - last) / 1000, 0.05));
    last = now;
    draw();
  }
  function setRunning() {
    const run = playing && inView && !document.hidden;
    if (run && !raf) {
      last = performance.now();
      raf = requestAnimationFrame(frame);
    } else if (!run && raf) {
      cancelAnimationFrame(raf);
      raf = 0;
    }
  }

  function showGains() {
    pOut.textContent = nf2.format(Number(pIn.value));
    iOut.textContent = nf1.format(Number(iIn.value));
  }
  for (const input of [pIn, iIn]) {
    input.addEventListener('input', () => {
      showGains();
      // Playing: the new gains apply from the current line on, as on a real microscope.
      if (!playing) {
        scanAll();
        draw();
      }
    });
  }
  function showPlay() {
    playBtn.setAttribute('aria-pressed', String(playing));
    playBtn.setAttribute('aria-label', playing ? playBtn.dataset.pause! : playBtn.dataset.play!);
  }
  playBtn.addEventListener('click', () => {
    playing = !playing;
    showPlay();
    setRunning();
  });
  showPlay();

  new ResizeObserver(() => {
    resize();
    draw();
  }).observe(imageCanvas.parentElement!);
  new IntersectionObserver((entries) => {
    inView = entries[entries.length - 1].isIntersecting;
    setRunning();
  }).observe(root);
  document.addEventListener('visibilitychange', setRunning);

  if (!playing) scanAll();
  showGains();
  resize();
  draw();
  root.classList.add('is-live');
  setRunning();
}
