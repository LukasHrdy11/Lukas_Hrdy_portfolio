// Interactive 3D crystal from the kMC simulation (PLAN.md §6.2): the project figure.
// Loaded on demand by KmcCrystal.astro; the three.js core is shared with the hero (kmc-view.ts).
import { bindCrystalControls, createCrystalView, createRenderer, EL_MAX, loadKmcData } from './kmc-view';

interface Strings {
  lang: string;
  layers: string;
  levels: string;
  atoms: string;
  dopants: string;
  cases: Record<string, string>;
}

const PRESETS: Record<string, { az: number; el: number }> = {
  oblique: { az: 0.42, el: 0.5 },
  top: { az: 0, el: EL_MAX },
  side: { az: 0, el: 0 },
};
const PLAY_STEP_MS = 800;

export async function mountKmcCrystal(root: HTMLElement) {
  const canvas = root.querySelector<HTMLCanvasElement>('canvas')!;
  const stage = root.querySelector<HTMLElement>('[data-stage]')!;
  const controls = root.querySelector<HTMLElement>('[data-controls]')!;
  const strings: Strings = JSON.parse(root.dataset.strings!);
  const nf = new Intl.NumberFormat(strings.lang);

  const renderer = createRenderer(canvas);
  if (!renderer) return; // no WebGL: the static snapshot stays
  const data = await loadKmcData(root.dataset.src!);
  const view = createCrystalView(renderer, data);
  const nz = view.shape[2];

  // — State —
  let run = 0;
  let frame = data.runs[0].f3.length - 1;
  let z0 = 0;
  let z1 = nz - 1;
  let dopOnly = false;

  const $ = <T extends HTMLElement>(sel: string) => controls.querySelector<T>(sel)!;
  const caseBtns = [...controls.querySelectorAll<HTMLButtonElement>('[data-case]')];
  const playBtn = $<HTMLButtonElement>('[data-act="play"]');
  const growth = $<HTMLInputElement>('[data-growth]');
  const growthOut = $('[data-growth-out]');
  const lo = $<HTMLInputElement>('[data-z0]');
  const hi = $<HTMLInputElement>('[data-z1]');
  const sliceOut = $('[data-slice-out]');
  const sliceFill = $('[data-slice-fill]');
  const dopBtn = $<HTMLButtonElement>('[data-act="dopants"]');
  const viewBtns = [...controls.querySelectorAll<HTMLButtonElement>('[data-view]')];
  const note = root.querySelector<HTMLElement>('[data-note]')!;
  const count = root.querySelector<HTMLElement>('[data-count]')!;

  growth.max = String(data.runs[0].f3.length - 1);
  growth.value = String(frame);
  for (const input of [lo, hi]) input.max = String(nz - 1);
  hi.value = String(z1);

  function updateReadout() {
    const f = data.runs[run].f3[frame];
    const current = view.current!;
    growthOut.textContent = `${nf.format(f.layers)} ${strings.layers}`;
    growth.setAttribute('aria-valuetext', growthOut.textContent);
    sliceOut.textContent = `${strings.levels} ${f.z_lo + z0}–${f.z_lo + z1}`;
    sliceFill.style.setProperty('--from', `${(z0 / (nz - 1)) * 100}%`);
    sliceFill.style.setProperty('--to', `${(z1 / (nz - 1)) * 100}%`);
    let atoms = 0;
    let dopants = 0;
    for (let a = 0; a < current.count; a++) {
      const k = current.level[a];
      if (k < z0 || k > z1) continue;
      atoms++;
      dopants += current.kind[a];
    }
    count.textContent = `${nf.format(atoms)} ${strings.atoms} · ${nf.format(dopants)} ${strings.dopants}`;
  }

  function showFrame() {
    view.show(run, frame);
    updateReadout();
  }

  function setCase(n: number) {
    run = n;
    caseBtns.forEach((b, q) => b.setAttribute('aria-pressed', String(q === n)));
    const point = data.runs[n].point;
    const excess = data['cells_f0.03'][point].excess;
    const fixed = new Intl.NumberFormat(strings.lang, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const signed = Math.abs(excess) < 0.005 ? '≈ 0' : `${excess < 0 ? '−' : '+'}${fixed.format(Math.abs(excess))}`;
    note.textContent = strings.cases[point].replace('{excess}', signed);
    showFrame();
  }

  function setSlice(changed: HTMLInputElement) {
    let a = Number(lo.value);
    let b = Number(hi.value);
    if (a > b) {
      if (changed === lo) b = a;
      else a = b;
    }
    lo.value = String((z0 = a));
    hi.value = String((z1 = b));
    view.setSlice(z0, z1);
    updateReadout();
  }

  // — Playback of the growth frames —
  let timer = 0;
  function setPlaying(on: boolean) {
    clearInterval(timer);
    timer = 0;
    playBtn.setAttribute('aria-pressed', String(on));
    playBtn.setAttribute('aria-label', on ? playBtn.dataset.pause! : playBtn.dataset.play!);
    if (!on) return;
    const last = Number(growth.max);
    if (frame >= last) {
      frame = 0;
      growth.value = '0';
      showFrame();
    }
    timer = window.setInterval(() => {
      frame = Math.min(frame + 1, last);
      growth.value = String(frame);
      showFrame();
      if (frame >= last) setPlaying(false);
    }, PLAY_STEP_MS);
  }

  function markView(name: string | null) {
    viewBtns.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.view === name)));
  }

  // — Controls —
  caseBtns.forEach((b, n) => b.addEventListener('click', () => setCase(n)));
  playBtn.addEventListener('click', () => setPlaying(!timer));
  growth.addEventListener('input', () => {
    setPlaying(false);
    frame = Number(growth.value);
    showFrame();
  });
  lo.addEventListener('input', () => setSlice(lo));
  hi.addEventListener('input', () => setSlice(hi));
  dopBtn.addEventListener('click', () => {
    dopOnly = !dopOnly;
    dopBtn.setAttribute('aria-pressed', String(dopOnly));
    view.setDopOnly(dopOnly);
  });
  viewBtns.forEach((b) =>
    b.addEventListener('click', () => {
      ({ az: view.az, el: view.el } = PRESETS[b.dataset.view!]);
      view.zoom = 1;
      view.panX = view.panY = 0;
      markView(b.dataset.view!);
      view.invalidate();
    }),
  );
  $('[data-act="zoom-in"]').addEventListener('click', () => view.zoomBy(1.3));
  $('[data-act="zoom-out"]').addEventListener('click', () => view.zoomBy(1 / 1.3));
  bindCrystalControls(canvas, root, view, () => markView(null));

  const resize = () => {
    const r = stage.getBoundingClientRect();
    view.resize(r.width, r.height);
  };
  new ResizeObserver(resize).observe(stage);

  markView('oblique');
  setCase(0);
  resize();
  controls.hidden = false;
  root.classList.add('is-live');
}
