// Hero variant (PLAN.md §10.3): the kMC crystal of run e_es_dop0.6 grows 100 → 1000 deposited
// layers in a loop while it slowly turns. Pausing reveals manual controls (layers, grid, dopants).
// Loaded on demand by KmcHero.astro; the three.js core is shared with the figure (kmc-view.ts).
import { bindCrystalControls, createCrystalView, createRenderer, loadKmcData } from './kmc-view';

interface Strings {
  lang: string;
  layers: string;
  play: string;
  pause: string;
}

const RUN = 'e_es_dop0.6';
const STEP_MS = 1100; // per growth frame (100 layers)
const HOLD_MS = 3400; // on the finished film before the loop restarts
const SPIN = 0.1; // rad/s
const PANEL_DELAY_MS = 500;

export async function mountKmcHero(root: HTMLElement) {
  const canvas = root.querySelector<HTMLCanvasElement>('canvas')!;
  const controls = root.querySelector<HTMLElement>('[data-controls]')!;
  const panel = root.querySelector<HTMLElement>('[data-panel]')!;
  const playBtn = root.querySelector<HTMLButtonElement>('[data-act="play"]')!;
  const dopBtn = root.querySelector<HTMLButtonElement>('[data-act="dopants"]')!;
  const layersIn = root.querySelector<HTMLInputElement>('[data-layers]')!;
  const gridIn = root.querySelector<HTMLInputElement>('[data-grid]')!;
  const gridOut = root.querySelector<HTMLElement>('[data-grid-out]')!;
  const readout = root.querySelector<HTMLElement>('[data-readout]')!;
  const layersOut = root.querySelector<HTMLElement>('[data-layers-out]')!;
  const strings: Strings = JSON.parse(root.dataset.strings!);
  const nf = new Intl.NumberFormat(strings.lang);

  const renderer = createRenderer(canvas);
  if (!renderer) return; // no WebGL: the static snapshot stays
  const data = await loadKmcData(root.dataset.src!);
  const view = createCrystalView(renderer, data);
  const run = Math.max(0, data.runs.findIndex((r) => r.point === RUN));
  const frames = data.runs[run].f3;
  const last = frames.length - 1;
  const nx = view.shape[0];

  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const wide = matchMedia('(min-width: 56rem)');
  let playing = !reducedMotion;
  let frame = playing ? 0 : last;
  let grid = nx;
  let dopOnly = false;
  view.el = 0.46;
  view.fitV = 0.85;

  layersIn.max = String(last);
  gridIn.max = String(nx);
  gridIn.value = String(nx);

  function showFrame() {
    view.show(run, frame);
    const text = `${nf.format(frames[frame].layers)} ${strings.layers}`;
    readout.textContent = text;
    layersOut.textContent = nf.format(frames[frame].layers);
    layersIn.value = String(frame);
    layersIn.setAttribute('aria-valuetext', text);
  }
  function setGrid(n: number) {
    grid = n;
    gridOut.textContent = `${n} × ${n}`;
    gridIn.setAttribute('aria-valuetext', gridOut.textContent);
    view.setGrid(n);
  }

  // — Animation loop: runs only while playing, on screen and with the tab visible —
  let raf = 0;
  let lastT = 0;
  let acc = 0;
  let inView = true;
  function tick(now: number) {
    raf = requestAnimationFrame(tick);
    const dt = Math.min(now - lastT, 100);
    lastT = now;
    view.az += (dt / 1000) * SPIN;
    acc += dt;
    if (acc >= (frame === last ? HOLD_MS : STEP_MS)) {
      acc = 0;
      frame = frame === last ? 0 : frame + 1;
      showFrame();
    }
    view.draw();
  }
  function setRunning() {
    const on = playing && inView && !document.hidden;
    if (on && !raf) {
      lastT = performance.now();
      raf = requestAnimationFrame(tick);
    } else if (!on && raf) {
      cancelAnimationFrame(raf);
      raf = 0;
    }
  }

  // — Pause / play; the manual controls fade in a moment after pausing —
  let panelTimer = 0;
  function openPanel(open: boolean) {
    clearTimeout(panelTimer);
    panel.inert = !open;
    root.classList.toggle('is-paused', open);
  }
  function setPlaying(on: boolean) {
    playing = on;
    playBtn.setAttribute('aria-pressed', String(on));
    playBtn.setAttribute('aria-label', on ? strings.pause : strings.play);
    playBtn.title = on ? strings.pause : strings.play;
    if (on) {
      openPanel(false);
      acc = 0;
    } else {
      clearTimeout(panelTimer);
      panelTimer = window.setTimeout(() => openPanel(true), reducedMotion ? 0 : PANEL_DELAY_MS);
    }
    setRunning();
  }

  playBtn.addEventListener('click', () => setPlaying(!playing));
  layersIn.addEventListener('input', () => {
    frame = Number(layersIn.value);
    showFrame();
  });
  gridIn.addEventListener('input', () => setGrid(Number(gridIn.value)));
  dopBtn.addEventListener('click', () => {
    dopOnly = !dopOnly;
    dopBtn.setAttribute('aria-pressed', String(dopOnly));
    view.setDopOnly(dopOnly);
  });
  bindCrystalControls(canvas, root, view);

  function resize() {
    // Wide hero: the crystal sits right of the text; phones: centred below it.
    view.anchor = wide.matches ? 0.68 : 0.5;
    view.margin = wide.matches ? 1.25 : 1.02;
    const r = root.getBoundingClientRect();
    view.resize(r.width, r.height);
  }
  new ResizeObserver(resize).observe(root);
  wide.addEventListener('change', resize);
  new IntersectionObserver((entries) => {
    inView = entries[entries.length - 1].isIntersecting;
    setRunning();
  }).observe(root);
  document.addEventListener('visibilitychange', setRunning);

  setGrid(grid);
  showFrame();
  resize();
  controls.hidden = false;
  root.classList.add('is-live');
  setPlaying(playing);
}
