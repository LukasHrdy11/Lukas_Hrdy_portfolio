// Shared three.js core of the kMC crystal views (PLAN.md §6.2, §10.3): the project figure
// (kmc-crystal.ts) and the hero animation (kmc-hero.ts). Atoms are drawn as shaded point sprites
// with a per-fragment sphere depth, so ~43 000 atoms cost a single draw call.
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DynamicDrawUsage,
  LineBasicMaterial,
  LineSegments,
  OrthographicCamera,
  Points,
  Scene,
  ShaderMaterial,
  WebGLRenderer,
} from 'three';
import { cropExtent, decodeFrame, type DecodedFrame, type KmcData } from '../lib/kmc';

const ATOM_RADIUS = 0.54;
const DOPANT_SCALE = 1.12;
const SQ3 = Math.sqrt(3);
export const MAX_ZOOM = 5;
export const EL_MIN = -0.15;
export const EL_MAX = Math.PI / 2 - 0.001;

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

function atomMaterial(ex: number, ez: number) {
  return new ShaderMaterial({
    uniforms: {
      uSize: { value: 8 },
      uDepth: { value: 0 },
      uZ0: { value: 0 },
      uZ1: { value: 99 },
      // visible columns: lattice indices i, j within [uC0, uC1]
      uC0: { value: 0 },
      uC1: { value: 999 },
      uHalf: { value: [ex / 2, ez / 2] },
      uDopOnly: { value: 0 },
      // Al: deep blue-grey → pale ice by height; dopant: amber (blue/orange stays distinct for colour-blind viewers)
      uLow: { value: new Color(0x25405f) },
      uMid: { value: new Color(0x5f9fc9) },
      uHigh: { value: new Color(0xe3f1fb) },
      uDop: { value: new Color(0xffa62e) },
    },
    vertexShader: /* glsl */ `
      attribute float aLevel;
      attribute float aKind;
      attribute float aShade;
      uniform float uSize, uZ0, uZ1, uC0, uC1, uDopOnly;
      uniform vec2 uHalf;
      uniform vec3 uLow, uMid, uHigh, uDop;
      varying vec3 vColor;
      void main() {
        // invert the lattice → scene mapping of src/lib/kmc.ts: x = i + j/2 − ex/2, z = ez/2 − j·√3/2
        float j = (uHalf.y - position.z) * ${(2 / SQ3).toFixed(8)};
        float i = position.x + uHalf.x - 0.5 * j;
        bool outside = i < uC0 - 0.5 || i > uC1 + 0.5 || j < uC0 - 0.5 || j > uC1 + 0.5;
        bool hidden = outside || aLevel < uZ0 - 0.5 || aLevel > uZ1 + 0.5 || (uDopOnly > 0.5 && aKind < 0.5);
        gl_Position = hidden ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        vec3 al = aShade < 0.5 ? mix(uLow, uMid, aShade * 2.0) : mix(uMid, uHigh, aShade * 2.0 - 1.0);
        vColor = aKind > 0.5 ? uDop * (0.62 + 0.38 * aShade) : al;
        gl_PointSize = uSize * (aKind > 0.5 ? ${DOPANT_SCALE.toFixed(2)} : 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uDepth;
      varying vec3 vColor;
      void main() {
        vec2 p = gl_PointCoord * 2.0 - 1.0;
        float r2 = dot(p, p);
        if (r2 > 1.0) discard;
        float nz = sqrt(1.0 - r2);
        vec3 n = vec3(p.x, -p.y, nz);
        float diffuse = max(dot(n, normalize(vec3(-0.45, 0.6, 0.66))), 0.0);
        vec3 c = vColor * (0.34 + 0.78 * diffuse);
        c *= mix(0.5, 1.0, smoothstep(0.0, 0.5, nz));
        gl_FragColor = vec4(c, 1.0 - smoothstep(0.9, 1.0, r2));
        gl_FragDepth = gl_FragCoord.z - nz * uDepth;
      }`,
    alphaToCoverage: true,
  });
}

/** The 12 edges of the sheared box around an n × n column crop centred in the data crop. */
function boxGeometry(n: number, ey: number) {
  const ex = (n - 1) * 1.5;
  const ez = ((n - 1) * SQ3) / 2;
  const shear = (n - 1) / 2;
  const corner = (u: number, v: number, w: number) => [
    u * (ex - shear) + w * shear - ex / 2,
    v * ey - ey / 2,
    ez / 2 - w * ez,
  ];
  const edges: number[] = [];
  for (const [a, b] of [[0, 1], [1, 3], [3, 2], [2, 0]]) {
    for (const v of [0, 1]) edges.push(...corner(a & 1, v, a >> 1), ...corner(b & 1, v, b >> 1));
    edges.push(...corner(a & 1, 0, a >> 1), ...corner(a & 1, 1, a >> 1));
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(edges), 3));
  return g;
}

/** null when WebGL is unavailable (the static fallback then stays). */
export function createRenderer(canvas: HTMLCanvasElement): WebGLRenderer | null {
  try {
    return new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
  } catch {
    return null;
  }
}

export async function loadKmcData(url: string): Promise<KmcData> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`kMC data: HTTP ${r.status}`);
  return r.json();
}

export type CrystalView = ReturnType<typeof createCrystalView>;

export function createCrystalView(renderer: WebGLRenderer, data: KmcData) {
  const shape = data.runs[0].f3_shape;
  const [nx, ny, nz] = shape;
  const [ex, ey, ez] = cropExtent(shape);
  const fullRadius = 0.5 * Math.hypot(ex, ey, ez) + ATOM_RADIUS;
  const gl = renderer.getContext();
  const maxPoint = (gl.getParameter(gl.ALIASED_POINT_SIZE_RANGE) as Float32Array)[1];

  const scene = new Scene();
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, fullRadius * 4);
  const capacity = nx * ny * nz;
  const geometry = new BufferGeometry();
  const attrs = {
    position: new BufferAttribute(new Float32Array(capacity * 3), 3),
    aLevel: new BufferAttribute(new Float32Array(capacity), 1),
    aKind: new BufferAttribute(new Float32Array(capacity), 1),
    aShade: new BufferAttribute(new Float32Array(capacity), 1),
  };
  for (const [name, attr] of Object.entries(attrs)) {
    attr.setUsage(DynamicDrawUsage);
    geometry.setAttribute(name, attr);
  }
  const material = atomMaterial(ex, ez);
  const points = new Points(geometry, material);
  points.frustumCulled = false;
  scene.add(points);
  const box = new LineSegments(
    boxGeometry(nx, ey),
    new LineBasicMaterial({ color: 0x33415c, transparent: true, opacity: 0.9 }),
  );
  scene.add(box);

  const cache = new Map<string, DecodedFrame>();
  let width = 1;
  let height = 1;
  let radius = fullRadius;
  let queued = false;

  const view = {
    shape,
    data,
    /** camera: azimuth, elevation, zoom, pan (scene units) */
    az: 0.42,
    el: 0.5,
    zoom: 1,
    panX: 0,
    panY: 0,
    /** horizontal screen position of the crystal centre (0…1) */
    anchor: 0.5,
    /** > 1 leaves more room around the crystal */
    margin: 1,
    /** minimum half-height of the view in crystal radii */
    fitV: 0.7,
    pxPerUnit: 1,
    current: null as DecodedFrame | null,

    frame(run: number, f: number): DecodedFrame {
      const key = `${run}:${f}`;
      let dec = cache.get(key);
      if (!dec) {
        dec = decodeFrame(data.runs[run].f3[f], shape);
        cache.set(key, dec);
      }
      return dec;
    },
    show(run: number, f: number) {
      const dec = view.frame(run, f);
      view.current = dec;
      attrs.position.array.set(dec.position);
      attrs.aLevel.array.set(dec.level);
      attrs.aKind.array.set(dec.kind);
      attrs.aShade.array.set(dec.shade);
      for (const attr of Object.values(attrs)) attr.needsUpdate = true;
      geometry.setDrawRange(0, dec.count);
      view.invalidate();
      return dec;
    },
    setSlice(z0: number, z1: number) {
      material.uniforms.uZ0.value = z0;
      material.uniforms.uZ1.value = z1;
      view.invalidate();
    },
    setDopOnly(on: boolean) {
      material.uniforms.uDopOnly.value = on ? 1 : 0;
      view.invalidate();
    },
    /** Show only the central n × n columns (n even keeps the crop centred). */
    setGrid(n: number) {
      const c0 = (nx - n) / 2;
      material.uniforms.uC0.value = c0;
      material.uniforms.uC1.value = c0 + n - 1;
      box.geometry.dispose();
      box.geometry = boxGeometry(n, ey);
      const exn = (n - 1) * 1.5;
      const ezn = ((n - 1) * SQ3) / 2;
      radius = 0.5 * Math.hypot(exn, ey, ezn) + ATOM_RADIUS;
      view.invalidate();
    },
    zoomBy(factor: number) {
      view.zoom = clamp(view.zoom * factor, 1, MAX_ZOOM);
      if (view.zoom === 1) view.panX = view.panY = 0;
      view.invalidate();
    },
    draw() {
      queued = false;
      const d = fullRadius * 2;
      const { az, el } = view;
      camera.position.set(d * Math.cos(el) * Math.sin(az), d * Math.sin(el), d * Math.cos(el) * Math.cos(az));
      camera.lookAt(0, 0, 0);
      // Fit the crystal into the width available around its anchor.
      const fitW = width * 2 * Math.min(view.anchor, 1 - view.anchor);
      const r = radius * view.margin;
      const halfH = Math.max(view.fitV * r, (0.98 * r * height) / fitW) / view.zoom;
      const unit = (2 * halfH) / height; // scene units per CSS pixel
      // Keep the crystal within reach when panning.
      const reach = Math.max(0, radius - Math.min(fitW * unit, 2 * halfH) * 0.25);
      view.panX = clamp(view.panX, -reach, reach);
      view.panY = clamp(view.panY, -reach, reach);
      camera.left = view.panX - view.anchor * width * unit;
      camera.right = view.panX + (1 - view.anchor) * width * unit;
      camera.top = view.panY + halfH;
      camera.bottom = view.panY - halfH;
      camera.updateProjectionMatrix();
      view.pxPerUnit = 1 / unit;
      material.uniforms.uSize.value = Math.min(2 * ATOM_RADIUS * view.pxPerUnit * renderer.getPixelRatio(), maxPoint / DOPANT_SCALE);
      material.uniforms.uDepth.value = ATOM_RADIUS / (camera.far - camera.near);
      renderer.render(scene, camera);
    },
    invalidate() {
      if (queued) return;
      queued = true;
      requestAnimationFrame(view.draw);
    },
    resize(w: number, h: number) {
      if (w < 1 || h < 1) return;
      width = w;
      height = h;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(w, h, false);
      view.draw();
    },
  };
  return view;
}

/**
 * Pointer, wheel and keyboard handling shared by both views. Mouse drags both axes (Shift pans);
 * touch rotates horizontally (vertical swipes scroll the page, see touch-action in the components);
 * two fingers pinch-zoom and pan. The wheel zooms only after a click on the scene (or with Ctrl /
 * trackpad pinch), so scrolling the page past the figure is never hijacked.
 */
export function bindCrystalControls(
  canvas: HTMLCanvasElement,
  root: HTMLElement,
  view: CrystalView,
  onRotate: () => void = () => {},
) {
  const pointers = new Map<number, { x: number; y: number }>();
  let pinchDist = 0;
  canvas.addEventListener('pointerdown', (e) => {
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    canvas.setPointerCapture(e.pointerId);
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      pinchDist = Math.hypot(a.x - b.x, a.y - b.y);
    }
    if (e.pointerType === 'mouse') canvas.focus({ preventScroll: true });
    root.classList.add('is-dragging');
  });
  canvas.addEventListener('pointermove', (e) => {
    const prev = pointers.get(e.pointerId);
    if (!prev) return;
    const dx = e.clientX - prev.x;
    const dy = e.clientY - prev.y;
    prev.x = e.clientX;
    prev.y = e.clientY;
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinchDist > 0 && d > 0) view.zoom = clamp((view.zoom * d) / pinchDist, 1, MAX_ZOOM);
      pinchDist = d;
      view.panX -= dx / 2 / view.pxPerUnit;
      view.panY += dy / 2 / view.pxPerUnit;
    } else if (e.shiftKey) {
      view.panX -= dx / view.pxPerUnit;
      view.panY += dy / view.pxPerUnit;
    } else {
      view.az -= dx * 0.006;
      if (e.pointerType === 'mouse') view.el = clamp(view.el + dy * 0.005, EL_MIN, EL_MAX);
      onRotate();
    }
    view.invalidate();
  });
  const release = (e: PointerEvent) => {
    if (!pointers.delete(e.pointerId)) return;
    pinchDist = 0;
    if (pointers.size === 0) root.classList.remove('is-dragging');
  };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);
  canvas.addEventListener('pointerleave', (e) => {
    // Give the wheel back to the page once the mouse leaves the scene.
    if (e.pointerType === 'mouse' && pointers.size === 0 && document.activeElement === canvas) canvas.blur();
  });
  canvas.addEventListener(
    'wheel',
    (e) => {
      if (!e.ctrlKey && document.activeElement !== canvas) return;
      e.preventDefault();
      view.zoomBy(Math.exp(-clamp(e.deltaY, -120, 120) * 0.0022));
    },
    { passive: false },
  );
  canvas.addEventListener('keydown', (e) => {
    const k = e.key;
    if (k === 'ArrowLeft') view.az -= 0.14;
    else if (k === 'ArrowRight') view.az += 0.14;
    else if (k === 'ArrowUp') view.el = clamp(view.el + 0.1, EL_MIN, EL_MAX);
    else if (k === 'ArrowDown') view.el = clamp(view.el - 0.1, EL_MIN, EL_MAX);
    else if (k === '+' || k === '=') return void (view.zoomBy(1.25), e.preventDefault());
    else if (k === '-' || k === '_') return void (view.zoomBy(0.8), e.preventDefault());
    else return;
    e.preventDefault();
    onRotate();
    view.invalidate();
  });
  canvas.addEventListener('webglcontextrestored', () => view.invalidate());
}
