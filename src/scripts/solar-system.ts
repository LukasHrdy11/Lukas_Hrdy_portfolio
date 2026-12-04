// Live 3D Solar System for the hero and the ephemerides page (PLAN.md §6.1, §10.4).
// Loaded on demand by SolarSystem.astro; all positions come from src/lib/ephemeris.ts.
// Planet textures: Solar System Scope (CC BY 4.0), fetched after the first frame.
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  DoubleSide,
  Line,
  LineBasicMaterial,
  LineLoop,
  Mesh,
  NormalBlending,
  PerspectiveCamera,
  Points,
  RingGeometry,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  Texture,
  TextureLoader,
  Vector3,
  WebGLRenderer,
} from 'three';
import {
  cometPeriodDays,
  cometPosition,
  jdFromMs,
  norm,
  planetPeriodDays,
  planetPosition,
  type Comet,
  type OrbitData,
  type Vec3,
} from '../lib/ephemeris';

interface Strings {
  lang: string;
  play: string;
  pause: string;
  back: string;
  names: Record<string, string>;
}

// Colours mirror src/styles/tokens.css.
const C_STAR = 0xe7ecf5;
const C_ICE = 0x8fd3ff;
const C_AMBER = 0xf2b25c;
const C_SUN = 0xf7c987;

const DEG = Math.PI / 180;

/**
 * Stylised bodies: radius in scene units (not to scale), fallback colour until the texture
 * arrives, axial tilt to the ecliptic (deg), decorative spin (rad/s of real time, only while
 * the clock runs) and limb darkening for the gas giants.
 */
const BODIES: Record<string, { radius: number; color: number; tex: string; tilt: number; spin: number; limb: number }> = {
  Mercury: { radius: 0.04, color: 0x8c8782, tex: 'mercury', tilt: 0.03, spin: 0.003, limb: 0 },
  Venus: { radius: 0.06, color: 0xd9c39a, tex: 'venus', tilt: 177.4, spin: -0.002, limb: 0.25 },
  EM_Bary: { radius: 0.065, color: 0x4f7fb5, tex: 'earth', tilt: 23.44, spin: 0.16, limb: 0 },
  Mars: { radius: 0.05, color: 0xb86a48, tex: 'mars', tilt: 25.19, spin: 0.15, limb: 0 },
  Jupiter: { radius: 0.16, color: 0xc9ab86, tex: 'jupiter', tilt: 3.13, spin: 0.38, limb: 0.35 },
  Saturn: { radius: 0.13, color: 0xd4bf94, tex: 'saturn', tilt: 26.73, spin: 0.35, limb: 0.3 },
  Uranus: { radius: 0.095, color: 0x9fd0d6, tex: 'uranus', tilt: 97.77, spin: -0.22, limb: 0.3 },
  Neptune: { radius: 0.093, color: 0x5a78c8, tex: 'neptune', tilt: 28.32, spin: 0.23, limb: 0.3 },
};
const SUN_RADIUS = 0.17;
const SUN_TILT = 7.25;
const SUN_SPIN = 0.01;
// Saturn's rings in planet radii (C ring to the outer edge of the A ring, as in the texture).
const RING_INNER = 1.24;
const RING_OUTER = 2.27;

const DAY_MS = 86_400_000;
const YEAR_DAYS = 365.25;
// The JPL Table 1 elements are valid for 1800–2050 AD.
const T_MIN = Date.UTC(1800, 0, 1);
const T_MAX = Date.UTC(2050, 11, 31);
// Open or long orbits: comet and path are shown within ±6 years of perihelion.
const COMET_SPAN_DAYS = 6 * YEAR_DAYS;

const FOV = 38;
const FIT_RADIUS = 5.75; // just outside Neptune's compressed orbit (√30.07 ≈ 5.48)
const MIN_DIST = 1.6;
const MAX_ZOOM = 1.5;
const MIN_BODY_PX = 2.4;
// Close-up of one body: camera distance in body radii, zoom range around it, flight time.
const FOCUS_RADII = 7;
const FOCUS_ZOOM_MIN = 0.45;
const FOCUS_ZOOM_MAX = 5;
const FLY_S = 1.4;

/** Ecliptic au → scene units: radial distance compressed as √r, ecliptic north = +Y. */
function toScene(p: Vec3, out: Vector3): Vector3 {
  const r = norm(p);
  const k = r > 0 ? Math.sqrt(r) / r : 0;
  return out.set(p[0] * k, p[2] * k, -p[1] * k);
}

/** Deterministic PRNG (mulberry32) so the sky looks the same on every visit. */
function prng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let x = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

/** Round soft points with per-vertex size (CSS px) and alpha. */
function pointsMaterial(color: number, additive: boolean) {
  return new ShaderMaterial({
    uniforms: {
      uColor: { value: new Color(color) },
      uPx: { value: 1 },
      uOpacity: { value: 1 },
    },
    vertexShader: /* glsl */ `
      attribute float aSize;
      attribute float aAlpha;
      uniform float uPx;
      varying float vAlpha;
      void main() {
        vAlpha = aAlpha;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = aSize * uPx;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying float vAlpha;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        gl_FragColor = vec4(uColor, smoothstep(0.5, 0.12, d) * vAlpha * uOpacity);
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
    blending: additive ? AdditiveBlending : NormalBlending,
  });
}

const SPHERE_VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorld;
  varying vec3 vNormal;
  void main() {
    vUv = uv;
    vec4 w = modelMatrix * vec4(position, 1.0);
    vWorld = w.xyz;
    vNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * w;
  }`;

/**
 * Planet lit by the Sun at the origin: Lambert day side, an almost black night side,
 * optional limb darkening, and (Saturn) the shadow of the rings on the globe.
 */
function planetMaterial(color: number, limb: number) {
  return new ShaderMaterial({
    uniforms: {
      uMap: { value: null as Texture | null },
      uHasMap: { value: 0 },
      uColor: { value: new Color(color) },
      uLimb: { value: limb },
      uRing: { value: 0 },
      uRingMap: { value: null as Texture | null },
      uCenter: { value: new Vector3() },
      uAxis: { value: new Vector3(0, 1, 0) },
      uRadius: { value: 1 },
    },
    vertexShader: SPHERE_VERT,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      uniform float uHasMap;
      uniform vec3 uColor;
      uniform float uLimb;
      uniform float uRing;
      uniform sampler2D uRingMap;
      uniform vec3 uCenter;
      uniform vec3 uAxis;
      uniform float uRadius;
      varying vec2 vUv;
      varying vec3 vWorld;
      varying vec3 vNormal;
      void main() {
        vec3 n = normalize(vNormal);
        vec3 l = normalize(-vWorld);
        vec3 v = normalize(cameraPosition - vWorld);
        vec3 base = uHasMap > 0.5 ? texture2D(uMap, vUv).rgb : uColor;
        // Slightly soft terminator (atmospheres, finite solar disc).
        float day = clamp((dot(n, l) + 0.05) / 1.05, 0.0, 1.0);
        day *= day * (3.0 - 2.0 * day) * 0.35 + 0.65 * day;
        if (uRing > 0.5 && day > 0.0) {
          // Ray towards the Sun crosses the ring plane: dim by the ring's opacity there.
          float dn = dot(l, uAxis);
          if (abs(dn) > 1e-4) {
            float t = dot(uCenter - vWorld, uAxis) / dn;
            if (t > 0.0) {
              float rr = length(vWorld + l * t - uCenter) / uRadius;
              float u = (rr - ${RING_INNER.toFixed(2)}) / ${(RING_OUTER - RING_INNER).toFixed(2)};
              if (u > 0.0 && u < 1.0) day *= 1.0 - 0.85 * texture2D(uRingMap, vec2(u, 0.5)).a;
            }
          }
        }
        float limb = mix(1.0, 0.55 + 0.45 * sqrt(max(dot(n, v), 0.0)), uLimb);
        gl_FragColor = vec4(base * limb * (0.003 + 1.08 * day), 1.0);
        #include <colorspace_fragment>
      }`,
  });
}

/** The Sun: granulation from the texture's brightness, limb darkening I(μ) = 1 − u·(1 − μ). */
function sunMaterial() {
  return new ShaderMaterial({
    uniforms: {
      uMap: { value: null as Texture | null },
      uHasMap: { value: 0 },
      uColor: { value: new Color(C_SUN) },
    },
    vertexShader: SPHERE_VERT,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      uniform float uHasMap;
      uniform vec3 uColor;
      varying vec2 vUv;
      varying vec3 vWorld;
      varying vec3 vNormal;
      void main() {
        float mu = max(dot(normalize(vNormal), normalize(cameraPosition - vWorld)), 0.0);
        // White-light look: the texture only modulates brightness (granulation), the limb
        // darkens more in blue than in red, so the edge turns orange.
        float grain = 1.0;
        if (uHasMap > 0.5) {
          float lum = dot(texture2D(uMap, vUv).rgb, vec3(0.3, 0.59, 0.11));
          grain = 0.82 + 0.55 * lum;
        }
        vec3 tint = uHasMap > 0.5 ? vec3(1.0, 0.86, 0.62) : uColor;
        vec3 limb = 1.0 - vec3(0.5, 0.62, 0.8) * (1.0 - mu);
        gl_FragColor = vec4(min(tint * grain * limb, vec3(1.0)), 1.0);
        #include <colorspace_fragment>
      }`,
  });
}

/** Saturn's rings: texture colour and opacity, dark where the globe shadows them. */
function ringMaterial() {
  return new ShaderMaterial({
    uniforms: {
      uMap: { value: null as Texture | null },
      uHasMap: { value: 0 },
      uCenter: { value: new Vector3() },
      uRadius: { value: 1 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWorld;
      void main() {
        vUv = uv;
        vec4 w = modelMatrix * vec4(position, 1.0);
        vWorld = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      uniform float uHasMap;
      uniform vec3 uCenter;
      uniform float uRadius;
      varying vec2 vUv;
      varying vec3 vWorld;
      void main() {
        vec4 c = uHasMap > 0.5 ? texture2D(uMap, vec2(vUv.x, 0.5)) : vec4(0.78, 0.7, 0.55, 0.45);
        vec3 l = normalize(-vWorld);
        vec3 oc = uCenter - vWorld;
        float tca = dot(oc, l);
        float d = sqrt(max(dot(oc, oc) - tca * tca, 0.0));
        float shadow = tca > 0.0 ? 1.0 - smoothstep(uRadius * 0.96, uRadius * 1.02, d) : 0.0;
        gl_FragColor = vec4(c.rgb * mix(0.95, 0.06, shadow), c.a * 0.92);
        #include <colorspace_fragment>
      }`,
    transparent: true,
    side: DoubleSide,
    depthWrite: false,
  });
}

/** Stars: round points with their own colour, size (CSS px) and alpha; a crisp core and soft rim. */
function starMaterial() {
  return new ShaderMaterial({
    uniforms: { uPx: { value: 1 } },
    vertexShader: /* glsl */ `
      attribute float aSize;
      attribute float aAlpha;
      attribute vec3 aColor;
      uniform float uPx;
      varying float vAlpha;
      varying vec3 vColor;
      void main() {
        vAlpha = aAlpha;
        vColor = aColor;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = aSize * uPx;
      }`,
    fragmentShader: /* glsl */ `
      varying float vAlpha;
      varying vec3 vColor;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        gl_FragColor = vec4(vColor, smoothstep(0.5, 0.18, d) * vAlpha);
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  });
}

function glowTexture(stops: [number, string][]) {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [at, color] of stops) g.addColorStop(at, color);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return new CanvasTexture(canvas);
}

interface Body {
  key: string;
  radius: number;
  pos: Vector3;
  au: number | null; // heliocentric distance; null for the Sun
  visible: boolean;
  label: HTMLElement;
  dist: HTMLElement | null;
  shown: string;
  mesh?: Mesh;
  orbit?: LineLoop;
}

export async function mountSolarSystem(root: HTMLElement): Promise<void> {
  const canvas = root.querySelector<HTMLCanvasElement>('canvas')!;
  const labelLayer = root.querySelector<HTMLElement>('[data-labels]')!;
  const controls = root.querySelector<HTMLElement>('[data-controls]')!;
  const playBtn = controls.querySelector<HTMLButtonElement>('[data-act="play"]')!;
  const labelsBtn = controls.querySelector<HTMLButtonElement>('[data-act="labels"]')!;
  const backBtn = controls.querySelector<HTMLButtonElement>('[data-act="back"]')!;
  const speedSel = controls.querySelector<HTMLSelectElement>('[data-speed]')!;
  const dateOut = controls.querySelector<HTMLElement>('[data-date]')!;
  const strings = JSON.parse(root.dataset.strings!) as Strings;
  const comet = JSON.parse(root.dataset.comet!) as Comet;
  const texBase = root.dataset.textures!;

  let renderer: WebGLRenderer;
  try {
    renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
  } catch {
    return; // no WebGL → the static SVG stays
  }
  const res = await fetch(root.dataset.orbits!);
  if (!res.ok) return;
  const data = (await res.json()) as OrbitData;

  const small = matchMedia('(max-width: 40rem)').matches;
  const wide = matchMedia('(min-width: 56rem)');
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fmt = new Intl.NumberFormat(strings.lang, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  const scene = new Scene();
  const camera = new PerspectiveCamera(FOV, 1, 0.01, 400);

  // — Stars: field stars of different colour temperatures plus a faint Milky Way band —
  const rand = prng(1798);
  const gauss = () => Math.sqrt(-2 * Math.log(rand() + 1e-9)) * Math.cos(2 * Math.PI * rand());
  const fieldCount = small ? 900 : 1700;
  const bandCount = small ? 2200 : 4800;
  const starCount = fieldCount + bandCount;
  const starPos = new Float32Array(starCount * 3);
  const starSize = new Float32Array(starCount);
  const starAlpha = new Float32Array(starCount);
  const starCol = new Float32Array(starCount * 3);
  // Blue-white to orange, weighted towards white.
  const temps = [0xaecbff, 0xd6e2ff, 0xf4f6ff, 0xfff4e4, 0xffe2b8, 0xffc98f].map((c) => new Color(c));
  // The galactic plane: a great circle steeply tilted to the ecliptic, laid so that its brighter
  // part (around gA) sits behind the Sun in the default view.
  const gA = new Vector3(0.42, -0.48, -0.77).normalize();
  const gN = new Vector3().crossVectors(gA, new Vector3(1, 0.35, 0)).normalize();
  const gB = new Vector3().crossVectors(gN, gA);
  const v = new Vector3();
  for (let i = 0; i < starCount; i++) {
    const m = rand();
    if (i < fieldCount) {
      const u = rand() * 2 - 1;
      const phi = rand() * Math.PI * 2;
      const s = Math.sqrt(1 - u * u);
      v.set(s * Math.cos(phi), u, s * Math.sin(phi));
      starSize[i] = 1.4 + m ** 4 * 3.2;
      starAlpha[i] = 0.3 + m ** 2 * 0.7;
    } else {
      // Gaussian across the band, brighter and wider towards one side (the galactic centre).
      const phi = rand() * Math.PI * 2;
      const core = (0.5 + 0.5 * Math.cos(phi)) ** 2;
      const lat = gauss() * (0.05 + 0.09 * core);
      v.copy(gA).multiplyScalar(Math.cos(phi)).addScaledVector(gB, Math.sin(phi)).addScaledVector(gN, lat).normalize();
      starSize[i] = 1.2 + m ** 3 * 1.6;
      starAlpha[i] = (0.1 + 0.32 * m) * (0.35 + 0.9 * core);
    }
    v.multiplyScalar(120).toArray(starPos, i * 3);
    const c = temps[Math.min(temps.length - 1, Math.floor(Math.abs(gauss()) * 1.6 + (rand() < 0.5 ? 0 : 2)))];
    c.toArray(starCol, i * 3);
  }
  const starGeo = new BufferGeometry();
  starGeo.setAttribute('position', new BufferAttribute(starPos, 3));
  starGeo.setAttribute('aSize', new BufferAttribute(starSize, 1));
  starGeo.setAttribute('aAlpha', new BufferAttribute(starAlpha, 1));
  starGeo.setAttribute('aColor', new BufferAttribute(starCol, 3));
  const starMat = starMaterial();
  scene.add(new Points(starGeo, starMat));

  // — Sun —
  const sphere = new SphereGeometry(1, small ? 40 : 64, small ? 28 : 44);
  const sunMat = sunMaterial();
  const sun = new Mesh(sphere, sunMat);
  sun.scale.setScalar(SUN_RADIUS);
  sun.rotation.order = 'ZYX';
  sun.rotation.z = SUN_TILT * DEG;
  scene.add(sun);
  // Inner corona and a wide, faint halo (additive): the only light source should read as one.
  const glowMat = new SpriteMaterial({
    map: glowTexture([
      [0, 'rgba(255, 236, 200, 0.95)'],
      [0.12, 'rgba(255, 214, 150, 0.6)'],
      [0.3, 'rgba(250, 180, 90, 0.16)'],
      [0.6, 'rgba(242, 160, 70, 0.03)'],
      [1, 'rgba(242, 160, 70, 0)'],
    ]),
    blending: AdditiveBlending,
    depthWrite: false,
    transparent: true,
  });
  const glow = new Sprite(glowMat);
  glow.scale.setScalar(1.25);
  scene.add(glow);
  const haloMat = new SpriteMaterial({
    map: glowTexture([
      [0, 'rgba(255, 200, 130, 0.22)'],
      [0.25, 'rgba(242, 170, 90, 0.07)'],
      [0.6, 'rgba(200, 140, 90, 0.015)'],
      [1, 'rgba(200, 140, 90, 0)'],
    ]),
    blending: AdditiveBlending,
    depthWrite: false,
    transparent: true,
  });
  const halo = new Sprite(haloMat);
  halo.scale.setScalar(5);
  scene.add(halo);

  // — Labels —
  function makeLabel(name: string, withDistance: boolean) {
    const el = document.createElement('div');
    el.className = 'solar__label';
    el.hidden = true;
    const n = document.createElement('span');
    n.textContent = name;
    el.append(n);
    let dist: HTMLElement | null = null;
    if (withDistance) {
      dist = document.createElement('span');
      dist.className = 'solar__label-dist';
      el.append(dist);
    }
    labelLayer.append(el);
    return { label: el, dist };
  }

  const bodies: Body[] = [];
  const sunBody: Body = {
    key: 'Sun', radius: SUN_RADIUS, pos: sun.position, au: null, visible: true, shown: '', mesh: sun,
    ...makeLabel(strings.names.Sun, false),
  };
  bodies.push(sunBody);

  // — Planets and their orbits —
  const jdNow = jdFromMs(Date.now());
  const tmp = new Vector3();
  const planetMeshes: Mesh[] = [];
  const planetMats: ShaderMaterial[] = [];
  let saturn: Mesh | null = null;
  let ringMat: ShaderMaterial | null = null;
  for (const planet of data.planets) {
    const style = BODIES[planet.name];
    const mat = planetMaterial(style.color, style.limb);
    const mesh = new Mesh(sphere, mat);
    mesh.scale.setScalar(style.radius);
    mesh.rotation.order = 'ZYX';
    mesh.rotation.z = style.tilt * DEG;
    mesh.rotation.y = rand() * Math.PI * 2;
    scene.add(mesh);
    planetMeshes.push(mesh);
    planetMats.push(mat);

    if (planet.name === 'Saturn') {
      const geo = new RingGeometry(RING_INNER, RING_OUTER, 128, 1);
      // Radial texture coordinate: the ring texture is a strip from the inner to the outer edge.
      const pos = geo.attributes.position;
      const uv = geo.attributes.uv;
      for (let i = 0; i < pos.count; i++) {
        uv.setXY(i, (Math.hypot(pos.getX(i), pos.getY(i)) - RING_INNER) / (RING_OUTER - RING_INNER), 0.5);
      }
      ringMat = ringMaterial();
      const ring = new Mesh(geo, ringMat);
      ring.rotation.x = -Math.PI / 2; // into the equatorial plane (spin axis = local +Y)
      ring.renderOrder = 1;
      mesh.add(ring);
      mat.uniforms.uRing.value = 1;
      saturn = mesh;
    }

    // One full revolution sampled in time (uniform in mean anomaly).
    const N = 240;
    const period = planetPeriodDays(planet);
    const pts = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      toScene(planetPosition(planet, jdNow + (period * i) / N), tmp).toArray(pts, i * 3);
    }
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(pts, 3));
    const orbit = new LineLoop(geo, new LineBasicMaterial({ color: C_ICE, transparent: true, opacity: 0.13 }));
    scene.add(orbit);

    bodies.push({
      key: planet.name, radius: style.radius, pos: mesh.position, au: 0, visible: true, shown: '', mesh, orbit,
      ...makeLabel(strings.names[planet.name], true),
    });
  }

  // — Comet of the day (public/data/comet.json): path, head and a short tail away from the Sun —
  const cometPeriod = cometPeriodDays(comet);
  // A short-period comet gets its whole closed orbit and is always shown.
  const cometPeriodic = cometPeriod < 2 * COMET_SPAN_DAYS;
  {
    const N = cometPeriodic ? 360 : 260;
    const pts = new Float32Array(N * 3);
    const cols = new Float32Array(N * 3);
    const amber = new Color(C_AMBER);
    for (let i = 0; i < N; i++) {
      const s = (i / (N - 1)) * 2 - 1;
      // denser sampling near perihelion, where the path curves
      const span = cometPeriodic ? cometPeriod / 2 : COMET_SPAN_DAYS;
      const dt = span * Math.sign(s) * Math.abs(s) ** 1.7;
      toScene(cometPosition(comet, comet.perihelion_JD + dt), tmp).toArray(pts, i * 3);
      const fade = cometPeriodic ? 0.32 : 0.42 * (1 - Math.abs(s) ** 3);
      cols.set([amber.r * fade, amber.g * fade, amber.b * fade], i * 3);
    }
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(pts, 3));
    geo.setAttribute('color', new BufferAttribute(cols, 3));
    scene.add(new Line(geo, new LineBasicMaterial({ vertexColors: true, blending: AdditiveBlending, transparent: true, depthWrite: false })));
  }
  const TAIL = 22;
  const cometPts = new Float32Array(TAIL * 3);
  const cometSize = new Float32Array(TAIL);
  const cometAlpha = new Float32Array(TAIL);
  for (let i = 0; i < TAIL; i++) {
    const f = i / (TAIL - 1);
    cometSize[i] = i === 0 ? 8 : 7 - 5 * f;
    cometAlpha[i] = i === 0 ? 1 : 0.6 * (1 - f) ** 1.4;
  }
  const cometGeo = new BufferGeometry();
  const cometPosAttr = new BufferAttribute(cometPts, 3);
  cometGeo.setAttribute('position', cometPosAttr);
  cometGeo.setAttribute('aSize', new BufferAttribute(cometSize, 1));
  cometGeo.setAttribute('aAlpha', new BufferAttribute(cometAlpha, 1));
  const cometMat = pointsMaterial(C_AMBER, true);
  const cometPoints = new Points(cometGeo, cometMat);
  cometPoints.frustumCulled = false;
  scene.add(cometPoints);
  const cometBody: Body = {
    key: 'comet', radius: 0.03, pos: new Vector3(), au: 0, visible: true, shown: '',
    ...makeLabel(strings.names.comet, true),
  };
  bodies.push(cometBody);

  // — State —
  let simMs = Date.now();
  let playing = !reducedMotion;
  let daysPerSecond = Number(speedSel.value);
  let labelsOn = false;
  let hovered: Body | null = null;
  let pinned: Body | null = null;
  let dirty = true;

  let width = 1;
  let height = 1;
  let baseDist = 15;
  let zoom = 1;
  let zoomT = 1;
  let az = -0.5;
  let azT = az;
  let el = 0.5;
  let elT = el;
  const EL_MAX = 1.5;

  // Camera target: the Sun (overview) or a body being followed (close-up).
  let focus: Body | null = null;
  let focusZoom = 1;
  let focusZoomT = 1;
  let fly = 1; // 0 → 1 during a flight
  let flyFromFocus = false;
  const flyFrom = new Vector3();
  let flyFromDist = 1;
  const camTarget = new Vector3();
  let camDist = 1;

  const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
  const zoomBy = (factor: number) => {
    if (focus) focusZoomT = clamp(focusZoomT * factor, FOCUS_ZOOM_MIN, FOCUS_ZOOM_MAX);
    else zoomT = clamp(zoomT * factor, MIN_DIST / baseDist, MAX_ZOOM);
  };
  // Saturn needs room for its rings; portrait screens need more distance to fit the width.
  const focusDist = (b: Body) =>
    b.radius * (b === bodies[6] ? FOCUS_RADII * 1.5 : FOCUS_RADII) * Math.max(1, 1 / camera.aspect) ** 0.8;
  const goalDist = () => (focus ? focusDist(focus) * focusZoom : baseDist * zoom);

  function updateBodies() {
    const jd = jdFromMs(simMs);
    data.planets.forEach((planet, i) => {
      const p = planetPosition(planet, jd);
      toScene(p, planetMeshes[i].position);
      bodies[i + 1].au = norm(p);
    });

    const dtPeri = Math.abs(jd - comet.perihelion_JD);
    cometBody.visible = cometPeriodic || dtPeri < COMET_SPAN_DAYS;
    cometPoints.visible = cometBody.visible;
    if (cometBody.visible) {
      const p = cometPosition(comet, jd);
      const r = norm(p);
      cometBody.au = r;
      toScene(p, cometBody.pos);
      // Tail: straight away from the Sun, longer when closer to it (stylised).
      const len = clamp(1.5 / r, 0.12, 0.7);
      tmp.copy(cometBody.pos).normalize();
      for (let i = 0; i < TAIL; i++) {
        const f = (i / (TAIL - 1)) * len;
        cometPts[i * 3] = cometBody.pos.x + tmp.x * f;
        cometPts[i * 3 + 1] = cometBody.pos.y + tmp.y * f;
        cometPts[i * 3 + 2] = cometBody.pos.z + tmp.z * f;
      }
      cometPosAttr.needsUpdate = true;
      cometMat.uniforms.uOpacity.value = cometPeriodic ? 1 : clamp((COMET_SPAN_DAYS - dtPeri) / (0.5 * YEAR_DAYS), 0, 1);
    }
    dateOut.textContent = `${new Date(simMs).toISOString().slice(0, 10)} UTC`;
  }

  function updateCamera() {
    const goal = focus ? focus.pos : sun.position;
    if (fly < 1) {
      // Ease from where the camera was to the (moving) goal: no jitter while the clock runs.
      const s = fly * fly * (3 - 2 * fly);
      camTarget.lerpVectors(flyFrom, goal, s);
      camDist = Math.exp(Math.log(flyFromDist) + (Math.log(goalDist()) - Math.log(flyFromDist)) * s);
    } else {
      camTarget.copy(goal);
      camDist = goalDist();
    }
    const d = camDist;
    camera.position.set(
      camTarget.x + d * Math.cos(el) * Math.sin(az),
      camTarget.y + d * Math.sin(el),
      camTarget.z + d * Math.cos(el) * Math.cos(az),
    );
    camera.lookAt(camTarget);
    camera.updateMatrixWorld();
    // The glow would wash out a close-up of the Sun.
    glowMat.opacity = clamp((camera.position.length() - 0.6) / 2.5, 0.15, 1);
    haloMat.opacity = glowMat.opacity;
  }

  /** Project to CSS pixels; z > 1 means behind the camera / outside the frustum depth. */
  const ndc = new Vector3();
  const pxPerUnitAt1 = () => height / (2 * Math.tan((FOV * Math.PI) / 360));
  function project(pos: Vector3) {
    ndc.copy(pos).project(camera);
    return { x: (ndc.x * 0.5 + 0.5) * width, y: (-ndc.y * 0.5 + 0.5) * height, z: ndc.z };
  }
  const bodyPx = (b: Body) => ((b.mesh ? b.mesh.scale.x : b.radius) * pxPerUnitAt1()) / camera.position.distanceTo(b.pos);

  function updateOverlay() {
    // In a close-up the other planets shrink towards points: their stylised sizes would
    // otherwise crowd the view, since distances are compressed much more than sizes.
    const k = fly * fly * (3 - 2 * fly);
    const from = flyFromFocus ? 0.15 : 1;
    const others = from + ((focus ? 0.15 : 1) - from) * k;
    bodies.forEach((b, i) => {
      // Keep small planets from vanishing when zoomed out.
      if (i > 0 && b.mesh) {
        const r = b === focus ? b.radius : b.radius * others;
        const px = (r * pxPerUnitAt1()) / camera.position.distanceTo(b.pos);
        b.mesh.scale.setScalar(r * Math.max(1, MIN_BODY_PX / px));
      }
      if (b.orbit) (b.orbit.material as LineBasicMaterial).opacity = b === hovered || b === pinned || b === focus ? 0.45 : 0.13;

      const show = b.visible && (b === hovered || b === pinned || b === focus || (labelsOn && b.au !== null));
      if (!show) {
        b.label.hidden = true;
        return;
      }
      const s = project(b.pos);
      if (s.z > 1 || s.x < 0 || s.x > width || s.y < 0 || s.y > height) {
        b.label.hidden = true;
        return;
      }
      b.label.hidden = false;
      // Beside the disc when it is large on screen (close-up).
      const off = Math.max(0, bodyPx(b) * 0.85 - 6);
      b.label.style.transform = `translate(${(s.x + off).toFixed(1)}px, ${(s.y - off * 0.5).toFixed(1)}px)`;
      if (b.dist && b.au !== null) {
        const text = `${fmt.format(b.au)} au`;
        if (text !== b.shown) b.dist.textContent = b.shown = text;
      }
    });
    if (saturn && ringMat) {
      const m = planetMats[5].uniforms;
      m.uCenter.value.copy(saturn.position);
      m.uAxis.value.set(0, 1, 0).applyQuaternion(saturn.quaternion);
      m.uRadius.value = saturn.scale.x;
      ringMat.uniforms.uCenter.value.copy(saturn.position);
      ringMat.uniforms.uRadius.value = saturn.scale.x;
    }
  }

  function pick(x: number, y: number, reach: number): Body | null {
    let best: Body | null = null;
    let bestD = Infinity;
    for (const b of bodies) {
      if (!b.visible) continue;
      const s = project(b.pos);
      if (s.z > 1) continue;
      const d = Math.hypot(s.x - x, s.y - y) - Math.max(reach, bodyPx(b));
      if (d < 0 && d < bestD) {
        bestD = d;
        best = b;
      }
    }
    return best;
  }

  function resize() {
    const rect = root.getBoundingClientRect();
    width = Math.max(1, Math.round(rect.width));
    height = Math.max(1, Math.round(rect.height));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(dpr);
    renderer.setSize(width, height, false);
    starMat.uniforms.uPx.value = dpr;
    cometMat.uniforms.uPx.value = dpr;

    camera.aspect = width / height;
    // Wide layout: the text sits on the left, so the Sun moves to ~2/3 of the width.
    // Embedded as a figure (data-centred, e.g. the ephemerides page): keep the Sun in the middle.
    const shift = wide.matches && !('centred' in root.dataset) ? 0.16 : 0;
    if (shift) camera.setViewOffset(width, height, -shift * width, 0, width, height);
    else camera.clearViewOffset();
    camera.updateProjectionMatrix();

    const t = Math.tan((FOV * Math.PI) / 360);
    const halfWidthShare = 1 - 2 * shift;
    const fitH = FIT_RADIUS / (t * camera.aspect * halfWidthShare);
    const fitV = (FIT_RADIUS * Math.sin(elT) + 0.5) / t;
    baseDist = Math.max(fitH, fitV) * 1.06;
    zoomBy(1);
    dirty = true;
  }

  // — Close-up of one body —
  function startFlight() {
    flyFromFocus = focus !== null;
    flyFrom.copy(camTarget);
    flyFromDist = camDist;
    fly = reducedMotion ? 1 : 0;
    dirty = true;
  }
  function focusOn(b: Body | null) {
    if (b === focus) return;
    startFlight();
    focus = b;
    pinned = null;
    focusZoom = focusZoomT = 1;
    if (b && b !== sunBody) {
      // Look from the sunward side, a little off it, so the terminator shows.
      const sunward = Math.atan2(-b.pos.x, -b.pos.z) + 0.75;
      azT = az + Math.atan2(Math.sin(sunward - az), Math.cos(sunward - az));
      elT = 0.22;
    } else if (!b) {
      elT = clamp(elT, 0.3, 0.8);
    }
    if (reducedMotion) {
      // Cut, don't swing: no eased rotation or zoom either.
      az = azT;
      el = elT;
      zoom = zoomT;
      focusZoom = focusZoomT;
    }
    backBtn.hidden = !b;
    root.classList.toggle('is-focused', !!b);
  }
  backBtn.addEventListener('click', () => {
    focusOn(null);
    canvas.focus({ preventScroll: true });
  });

  // — Textures, after the first frame —
  function loadTextures() {
    const loader = new TextureLoader();
    const anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    const load = (name: string, apply: (t: Texture) => void) =>
      loader.load(`${texBase}${name}.webp`, (t) => {
        t.colorSpace = SRGBColorSpace;
        t.anisotropy = anisotropy;
        apply(t);
        dirty = true;
      });
    load('sun', (t) => {
      sunMat.uniforms.uMap.value = t;
      sunMat.uniforms.uHasMap.value = 1;
    });
    data.planets.forEach((planet, i) => {
      load(BODIES[planet.name].tex, (t) => {
        planetMats[i].uniforms.uMap.value = t;
        planetMats[i].uniforms.uHasMap.value = 1;
      });
    });
    if (ringMat) {
      const rm = ringMat;
      load('saturn-ring', (t) => {
        rm.uniforms.uMap.value = t;
        rm.uniforms.uHasMap.value = 1;
        planetMats[5].uniforms.uRingMap.value = t;
      });
    }
  }

  // — Controls —
  function setPlaying(on: boolean) {
    playing = on;
    playBtn.setAttribute('aria-pressed', String(on));
    playBtn.setAttribute('aria-label', on ? strings.pause : strings.play);
    playBtn.title = on ? strings.pause : strings.play;
  }
  playBtn.addEventListener('click', () => {
    // Restart from the valid range's edge if the clock stopped there.
    if (!playing && simMs >= T_MAX) simMs = Date.now();
    setPlaying(!playing);
  });
  speedSel.addEventListener('change', () => {
    daysPerSecond = Number(speedSel.value);
  });
  controls.querySelector('[data-act="now"]')!.addEventListener('click', () => {
    simMs = Date.now();
    updateBodies();
    dirty = true;
  });
  labelsBtn.addEventListener('click', () => {
    labelsOn = !labelsOn;
    labelsBtn.setAttribute('aria-pressed', String(labelsOn));
    dirty = true;
  });

  // Pointer: mouse drags both axes; touch rotates horizontally (vertical swipes scroll
  // the page, see touch-action in the component) and pinches to zoom. A click or tap on
  // the Sun or a planet flies to it; on the comet it pins its label.
  const pointers = new Map<number, { x: number; y: number }>();
  let pinchDist = 0;
  let travel = 0;
  const local = (e: PointerEvent | WheelEvent) => {
    const r = canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  canvas.addEventListener('pointerdown', (e) => {
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    canvas.setPointerCapture(e.pointerId);
    travel = 0;
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      pinchDist = Math.hypot(a.x - b.x, a.y - b.y);
    }
    if (e.pointerType === 'mouse') canvas.focus({ preventScroll: true });
    root.classList.add('is-dragging');
  });
  canvas.addEventListener('pointermove', (e) => {
    const prev = pointers.get(e.pointerId);
    if (!prev) {
      if (e.pointerType === 'mouse') {
        const p = local(e);
        const hit = pick(p.x, p.y, 18);
        if (hit !== hovered) {
          hovered = hit;
          root.classList.toggle('is-pointing', !!hit && hit !== focus && hit !== cometBody);
          dirty = true;
        }
      }
      return;
    }
    const dx = e.clientX - prev.x;
    const dy = e.clientY - prev.y;
    prev.x = e.clientX;
    prev.y = e.clientY;
    travel += Math.abs(dx) + Math.abs(dy);
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinchDist > 0 && d > 0) zoomBy(pinchDist / d);
      pinchDist = d;
    } else {
      azT -= dx * 0.006;
      if (e.pointerType === 'mouse') elT = clamp(elT + dy * 0.005, -EL_MAX, EL_MAX);
    }
  });
  const release = (e: PointerEvent) => {
    if (!pointers.delete(e.pointerId)) return;
    pinchDist = 0;
    if (pointers.size === 0) root.classList.remove('is-dragging');
    if (e.type === 'pointerup' && travel < 6) {
      const p = local(e);
      const hit = pick(p.x, p.y, e.pointerType === 'mouse' ? 18 : 28);
      if (hit && hit !== cometBody) focusOn(hit);
      else pinned = hit === pinned ? null : hit;
      dirty = true;
    }
  };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);
  canvas.addEventListener('pointerleave', (e) => {
    if (e.pointerType !== 'mouse') return;
    if (hovered) {
      hovered = null;
      root.classList.remove('is-pointing');
      dirty = true;
    }
    // Give the wheel back to the page once the mouse leaves the scene.
    if (pointers.size === 0 && document.activeElement === canvas) canvas.blur();
  });
  // The wheel zooms only after a click on the scene (or with Ctrl / trackpad pinch),
  // so scrolling the page past the hero is never hijacked.
  canvas.addEventListener(
    'wheel',
    (e) => {
      if (!e.ctrlKey && document.activeElement !== canvas) return;
      e.preventDefault();
      zoomBy(Math.exp(clamp(e.deltaY, -120, 120) * 0.0022));
    },
    { passive: false },
  );
  // Keyboard: arrows rotate, +/− zoom, space plays, 0 flies to the Sun, 1–8 to the planets,
  // Escape returns to the overview.
  root.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && focus) {
      backBtn.click();
      e.preventDefault();
    }
  });
  canvas.addEventListener('keydown', (e) => {
    const k = e.key;
    if (k === 'ArrowLeft') azT -= 0.14;
    else if (k === 'ArrowRight') azT += 0.14;
    else if (k === 'ArrowUp') elT = clamp(elT + 0.1, -EL_MAX, EL_MAX);
    else if (k === 'ArrowDown') elT = clamp(elT - 0.1, -EL_MAX, EL_MAX);
    else if (k === '+' || k === '=') zoomBy(0.8);
    else if (k === '-' || k === '_') zoomBy(1.25);
    else if (k === ' ') playBtn.click();
    else if (/^[0-8]$/.test(k)) focusOn(bodies[Number(k)]);
    else return;
    e.preventDefault();
  });

  // — Loop: runs only while the scene is on screen and the tab is visible —
  let raf = 0;
  let last = 0;
  let inView = true;
  function frame(now: number) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min((now - last) / 1000, 0.1);
    last = now;

    if (playing) {
      simMs += dt * daysPerSecond * DAY_MS;
      if (simMs >= T_MAX || simMs <= T_MIN) {
        simMs = clamp(simMs, T_MIN, T_MAX);
        setPlaying(false);
      }
      updateBodies();
      // Decorative rotation of the bodies (real time, not to scale).
      sun.rotation.y += dt * SUN_SPIN;
      data.planets.forEach((planet, i) => {
        planetMeshes[i].rotation.y += dt * BODIES[planet.name].spin;
      });
      dirty = true;
    }

    if (fly < 1) {
      fly = Math.min(1, fly + dt / FLY_S);
      dirty = true;
    }

    const ease = 1 - Math.exp(-dt * 9);
    if (Math.abs(azT - az) + Math.abs(elT - el) + Math.abs(zoomT - zoom) + Math.abs(focusZoomT - focusZoom) > 1e-4) {
      const e = fly < 1 ? 1 - Math.exp(-dt * 4) : ease;
      az += (azT - az) * e;
      el += (elT - el) * e;
      zoom += (zoomT - zoom) * ease;
      focusZoom += (focusZoomT - focusZoom) * ease;
      dirty = true;
    }

    if (!dirty) return;
    dirty = false;
    updateCamera();
    updateOverlay();
    renderer.render(scene, camera);
  }
  function setRunning() {
    const run = inView && !document.hidden;
    if (run && !raf) {
      last = performance.now();
      dirty = true;
      raf = requestAnimationFrame(frame);
    } else if (!run && raf) {
      cancelAnimationFrame(raf);
      raf = 0;
    }
  }
  new IntersectionObserver((entries) => {
    inView = entries[entries.length - 1].isIntersecting;
    setRunning();
  }).observe(root);
  document.addEventListener('visibilitychange', setRunning);
  new ResizeObserver(resize).observe(root);
  wide.addEventListener('change', resize);

  setPlaying(playing);
  resize();
  zoom = zoomT;
  camDist = baseDist * zoom;
  updateBodies();
  updateCamera();
  updateOverlay();
  renderer.render(scene, camera);
  controls.hidden = false;
  root.classList.add('is-live');
  setRunning();
  setTimeout(loadTextures, 0);
}
