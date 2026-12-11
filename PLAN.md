# PLAN — Lukáš Hrdý portfolio (build brief for Claude Fable 5.2)

> You (Fable) build this site **from scratch** following this plan. Everything you need
> (decisions, facts, content, data, assets) is already prepared. Do **not** research,
> re-derive facts, or open the private project folders. Your job: architecture, design,
> visualizations, code quality. Work **one phase per session**, then stop for review.

## ▶ Status (update at the end of every approved phase)

| Phase | State | Notes |
|---|---|---|
| 1 Foundation + design system + all pages (1a ⏸, 1b) | ✅ done 2026-11-14 | Subpages show static drawings (`VizGlyph.astro`) where phase 3 puts the visualizations; hero is a static SVG (`HeroScene.astro`, keep as WebGL fallback); CV links appear once `public/cv/*.pdf` exist; three/d3 not installed yet |
| 2 Hero: live 3D Solar System | ✅ done 2026-11-14 | `SolarSystem.astro` + `src/scripts/solar-system.ts` (lazy three.js), math in `src/lib/ephemeris.ts`, acceptance checks `npm run check:ephemeris`. Wheel zoom only after a click on the scene (or Ctrl); touch drag rotates horizontally only; clock clamped to 1800–2050; comet shown ±6 yr around perihelion |
| 3 Project visualizations (3a kMC ⏸, 3b rest) | ✅ done 2026-11-14 | `KmcCrystal` (three.js), `DeuteronChart`, `StmTip`, `LightCurve` (+ `src/scripts/*`, shared `chart.ts`; d3 submodules `d3-array d3-scale d3-shape` only). Ephemerides subpage keeps its static `VizGlyph` (hero is its visualization). YouTube lite embeds live in `Outreach.astro` |
| 4 CV generator (YAML → 2 PDFs) + CI | ✅ done 2026-11-15 | `scripts/build-cv.mjs` + `cv/template.tex` → `public/cv/*.pdf` (gitignored, built in CI after a TeX Live install). 10 pt instead of the reference 11 pt so EN fits 2 pages; the build fails if a PDF exceeds 2 pages. Project `cv: false` drops only its summary in the CV. CV link in the header via `src/lib/cv.ts` |
| 5 Polish, a11y, SEO, final review | ✅ done 2026-11-15 | OG/Twitter meta, `public/og.jpg` (re-render with `npm run og`: headless Chrome on the dev server), favicon, `sitemap.xml` + `robots.txt` endpoints, hreflang + x-default, Person JSON-LD, font preload, `typoFor`/`bindUnits` in `src/lib/typo.ts`. Audited at 360/768/1280 px (overflow, contrast, names, CLS, reduced motion) |
| 6 Redesign: content + multi-page structure (§10.1) | ✅ done 2026-12-04 | New pages `/projects/`, `/experience/`, `/outreach/`, `/skills/` (+ `/cs/`) render existing section components with `<Section page>` (h1). Shared `ProjectCard.astro` (home grid + `/projects/` rows). `/projects/` = featured then other projects, both in YAML order. Header nav marks the current page (`aria-current`). Videos: YAML `venue`, `date`, `crop` (logo crop), `framed` (screenshot-style thumbnail: maxres image, border pushed out, corner vignette hides the baked-in duration). Language stays moved to `/experience/`. `og.jpg` re-rendered |
| 7 Redesign: project previews + STM Si(111)-7×7 (§10.2) | ✅ done 2026-12-04 | `npm run thumbs` (`scripts/build-thumbs.mjs`, shared `scripts/lib/chrome.mjs` with `npm run og`) → `public/media/thumbs/<slug>.webp` 800×500, shown by `Thumb.astro` on cards (+ mono caption `thumb.<viz>`) and as no-JS fallbacks; `VizGlyph` removed. STM: `StmScan.astro` + `src/scripts/stm-scan.ts`, model in `src/lib/stm.ts` (DAS 7×7, PI loop with piezo lag + 2-substep delay; default P 0.6 / I 15). Ephemerides subpage embeds the live `SolarSystem` (`centred`); its thumb is rendered from that subpage, not the hero |
| 8 Redesign: hero alternates with the kMC crystal (§10.3) | ✅ done 2026-12-04 | `Hero.astro` draws `data-hero="solar"|"kmc"` 50/50 in an inline script before first paint (`?hero=solar|kmc` forces one; `npm run og` uses `?hero=solar`). `KmcHero.astro` + `src/scripts/kmc-hero.ts`; three.js core shared with the project figure in `src/scripts/kmc-view.ts`. Thumb is the no-WebGL/no-JS fallback |
| 9 Redesign: auto brightest comet + realistic Solar System (§10.4) | ✅ done 2026-12-04 | `npm run comet` (`scripts/fetch-comet.ts`: SBDB query ±400 d, q < 6 au → top 8 by M1/K1 estimate → Horizons T-mag/RA/Dec/Cnst) writes `public/data/comet.json`; CI runs it daily (cron 04:17 UTC, `continue-on-error`). `ephemeris.ts` handles elliptic/parabolic/hyperbolic comets (+ checks). Label built at build time in `SolarSystem.astro`, constellations in `src/lib/constellations.ts`. Textures `npm run textures` → `public/media/planets/*.webp` (Solar System Scope, CC BY 4.0, credit in footer); custom planet/Sun/ring shaders; near-black sky, coloured stars + Milky Way band. Click/tap or keys 0–8 fly to a body, Esc / „Celkový pohled“ back. GitHub disables scheduled workflows after ~60 days without repo activity |

Feedback log (Lukáš's review comments that change the plan go here):
- 2026-11-14: the deuteron internship was at the Institute of Physics (Fyzikální ústav AV ČR), not the Nuclear Physics Institute — fixed in `content/profile.yaml`.
- 2026-11-14 (phase 2 review): from now on every phase must be self-checked in the browser with Claude in Chrome before the ⏸ message (protocol step 3); the earlier "no screenshots" rule is dropped.
- 2026-12-11: web only — "Research and internships" list removed (it duplicated Projects); page `/experience/` renamed to `/education/` (education + language stays). `experience` in YAML now feeds the CV only. Variable-stars atlas and clinical AI projects hidden from web (`web: false`), kept in CV. Supervisor line on every project card. Two talks removed. "Zvaž vědu!" Prague (06/2025) added with recording link; Brno dated 09/2024. These override the `/experience/` and project-list notes in §10.
- 2026-12-11 (later): from Lukáš's research description PDF (`popis_výsledků.pdf`, private, not published): new SST-1M plot and web-only `summary_web` (single telescope reaching stereo-mode resolution — Lukáš's statement); H–Kr plot on the deuteron page; deuteron internship is at the Nuclear Physics Institute (ÚJF AV ČR) — Lukáš confirmed the PDF, **supersedes the 2026-11-14 note below** (re-confirmed). In the SST-1M plot the collaboration curve is their **mono** reconstruction, not stereo.
- 2026-11-15: IWAA workshops moved from Experience to Awards, the TU Chemnitz practical course to language stays, CCD photometry to Skills (web and CV, single YAML source).
- 2026-12-04 (redesign grilling session): the site becomes multi-page and gets the phases 6–9 below. **§10 overrides §6 (page map, hero, YouTube) and §9 wherever they conflict.**
- 2026-12-04 (phase 6 review): `/projects/` is NOT sorted chronologically — featured projects first, then the other projects in their YAML order. The video „Novinky v astronomii a fyzice za rok 2025“ (`0Ul1NaCgEdI`, Hvězdárna Zlín, 23. 2. 2026) stays (4 videos, newest first).
- 2026-12-04 (phase 7 review): afm-stm summary no longer mentions sliders („běžící přímo v prohlížeči“ / “running directly in the browser”); the ephemerides subpage got the live Solar System, its body says „níže“ / “below” instead of “at the top of this site”.
- 2026-12-04 (phase 9 review): the scene felt washed out → near-black background, more/colourful stars, Milky Way band, stronger solar corona. EN label keeps „RA“ / „Dec.“; the comet is simply whatever JPL gives on the build day.
- 2026-11-14: Lukáš asked whether a live interactive simulation is possible; a small in-browser kMC (clearly labelled as a simplified model) was offered as an optional addition to phase 3 — not decided, ask before building.

---

## 0. Working protocol (read every session)

1. **Start of session:** read `CLAUDE.md`, then this file's Status + the section of the current phase. Do not read other phases' sections in detail.
2. **Dev server:** start `npm run dev -- --host` in the **background** (after phase 1 exists) and tell Lukáš the URL (`http://localhost:4321/…`). He reviews visually in his own browser while you work.
3. **End of phase:** `npm run build` must pass with zero errors. **Before ending a phase (or a ⏸ sub-phase checkpoint) you must check everything yourself with Claude in Chrome** (`mcp__claude-in-chrome__*`, new tab on the dev server): look at every page/feature the phase touched in EN and CS, at desktop and phone width, try the interactions, and read the console for errors. Fix what you find; report what you checked and anything you could not check. Then write ≤10 lines of what changed + exact URLs to look at, and end your message with:
   **`⏸ FÁZE N HOTOVÁ — zkontroluj prosím v prohlížeči a napiš OK nebo připomínky.`**
   Then STOP and wait.
4. **After Lukáš's OK:** commit (conventional message), `git push`, update the Status table above (+ feedback log if the plan changed), commit that too. Then tell him: „Napiš `/clear` a pak: *Pokračuj fází N+1 podle PLAN.md*“.
5. **Subagents:** allowed for mechanical work (installs, build-error hunting, CV LaTeX, repetitive edits). **Always pass `model: "opus"` explicitly on every Agent call. Never use `subagent_type: "fork"`** (forks run on Fable and burn its limit). Give subagents precise file paths and acceptance criteria.
6. **Token economy:** never Read whole `public/data/*.json` (they are large) — the schemas are below; peek with `head -c 400` or `node -e` if needed. Read `reference/kmc-viewer-reference.js` only in phase 3. Don't re-read files you just wrote.
7. If the usage limit is close, finish the current sub-step so `main` builds, commit, push, update Status. A half-finished phase must still leave a working site.

## 1. Decisions already made (do not re-litigate)

- **Audience:** primarily science (research groups, supervisors, internships abroad), also industry and the public. Tone: a scientist's calling card — concise, factual, no hype, no buzzwords.
- **Languages:** English default at `/`, Czech at `/cs/` (same page structure). Language switch in the header keeps the current page. All strings come from `content/profile.yaml` (`cs`/`en` keys) or a small UI dictionary `src/i18n/ui.ts`.
- **Style:** dark only, space theme, *elegant and uncluttered* (Lukáš: „nechci to mít přeplácané“). One real interactive centerpiece (hero) + one visualization per featured project. Restraint everywhere else.
- **Structure:** one main page with everything briefly; each featured project opens a **short subpage** `/projects/<slug>/` (2–3 paragraphs, key results, one visualization, links). Other projects are compact cards without subpages.
- **Privacy:** only e-mail (obfuscated against bots, e.g. assembled in JS / `mailto` built at runtime) + links. **No** phone, address, birth date anywhere. Nothing from the medical projects beyond the generic text in YAML.
- **No analytics, no cookies, no third-party trackers.** No “built with Claude/AI” credit.
- **Hosting:** GitHub Pages via GitHub Actions now (`https://lukashrdy11.github.io/Lukas_Hrdy_portfolio/`), custom domain `lukashrdy.cz` later. ⇒ **base path must be configurable** (see §3).
- **Cost:** 0 Kč besides the domain. Static site only.

## 2. Pinned stack (Node on this machine is v20.20.1)

| Package | Version | Note |
|---|---|---|
| `astro` | **5.18.2** | Astro 6/7 need Node ≥22 — do NOT upgrade |
| `three` | 0.187.0 | hero + kMC crystal |
| `d3` (or submodules `d3-scale d3-shape d3-axis d3-selection`) | 7.9.2 | charts |
| `js-yaml` | latest 4.x | read `content/profile.yaml` (or Astro's built-in YAML import) |
| fonts | `@fontsource/*` (self-hosted) | no Google Fonts requests at runtime |

No UI framework is required; use Astro components + vanilla TS islands (`<script>` modules, loaded on visibility). Keep JS small; three.js only on pages that use it.

## 3. Base path / deployment (blocking — get this right in phase 1)

- `astro.config.mjs`: `site: process.env.SITE_URL ?? 'https://lukashrdy11.github.io'`, `base: process.env.BASE_PATH ?? '/'`, `trailingSlash: 'always'`.
- **Every** internal URL (links, `/data/*.json` fetches, `/media/*`, YAML paths that start with `/`) must go through a helper `withBase(path)` using `import.meta.env.BASE_URL`. Test by building with `BASE_PATH=/Lukas_Hrdy_portfolio/ npm run build && npx astro preview` once.
- `.github/workflows/deploy.yml`: on push to `main` → setup Node 20 → `npm ci` → build CV PDFs (phase 4) → `astro build` with `SITE_URL: ${{ vars.SITE_URL || 'https://lukashrdy11.github.io' }}` and `BASE_PATH: ${{ vars.BASE_PATH || '/Lukas_Hrdy_portfolio/' }}` → `actions/upload-pages-artifact` → `actions/deploy-pages`. (When the domain goes live Lukáš sets repo variables `SITE_URL=https://lukashrdy.cz`, `BASE_PATH=/` — see `docs/NAVOD.md`. With Actions deploys no CNAME file is needed.)
- **The site lives in the repo root next to ~6 GB of private folders.** Therefore: `tsconfig.json` → `"include": ["src", ".astro/types.d.ts"]` (never `**/*` — `Premke_rakathon/` contains foreign TS); `astro.config.mjs` → `vite.server.watch.ignored` = every private folder (`Premke_rakathon`, `Osteo_agent`, `Starchip`, `SST1M`, `OV-2024-`, `Efemeridy`, `světelné křivky`, `reference`) + `hocs_lattice.html`, `CV.tex`. Search with the Grep/Glob tools (they respect `.gitignore`); never run bare `grep -r` / `find` from the repo root.
- Remote: `origin = https://github.com/LukasHrdy11/Lukas_Hrdy_portfolio.git` (checked 2026‑11‑14: public, **empty** — first push is a normal `git push -u origin main`), branch `main`. Pages source must be "GitHub Actions" (Lukáš does it, or `gh api` if `gh` is authenticated).

## 4. Inputs you can rely on

| Path | What |
|---|---|
| `content/profile.yaml` | ALL text content, CZ+EN (person, about, interests, featured_projects, other_projects, experience, education, awards, outreach, skills, languages). Lines with `TODO(Lukáš)` = unresolved: render gracefully (see §7). Lukáš edits this file by hand later → keep its shape; you may add fields, document them in the header comment. |
| `public/media/lukas-hrdy.jpg` | portrait 847×900, EXIF stripped. Generate responsive/AVIF variants via `astro:assets` (move a copy to `src/assets/` if needed). |
| `public/media/sst1m-angular-resolution.png` | SST-1M result plot (light matplotlib background — frame it as a "figure", don't invert colors). |
| `public/media/soc-vypocet-poloh-nebeskych-teles.pdf` | SOČ thesis (1.7 MB, checked: no private data). |
| `public/data/orbits.json` | JPL Table 1 Keplerian elements + rates (8 bodies) and comet C/2017 K2 elements; includes the method text. |
| `public/data/kmc-t10-crystal.json` (695 kB) | kMC 3D crystal frames (schema §6.2). Lazy-load only on the kMC page. |
| `public/data/deuteron.json` | u(r), w(r), V_c, V_T on r = 0.1…13.9 fm (schema §6.3). |
| `public/data/light-curves.json` | two light curves from the astro camp (schema §6.5). |
| `reference/kmc-viewer-reference.js` | (local only, gitignored — code from the private kMC repo; never commit it or copy it verbatim into `public/`) original 3D crystal viewer JS from Lukáš's simulation docs (decode(), projection, clusters, helpers). Port/adapt, don't copy blindly. |
| `reference/cv-style-reference.tex` | look of Lukáš's current CV (compiles with pdflatex; private data removed). |

## 5. Design brief

- **Mood:** deep-space dark, quiet and precise — like an observatory control room at night, not a sci-fi game. Near-black blue background (not pure #000), one cool accent (e.g. ice-blue / cyan) + one warm minor accent (e.g. amber, for the Sun/comet/highlights). Subtle, slow starfield or noise; no parallax circus.
- **Typography:** one distinctive display face for headings (something with scientific/editorial character), a highly legible text face, a mono for numbers/data. Self-hosted. Generous line-height, max ~70ch text width.
- **Tokens:** colors, spacing, radii, shadows, motion durations as CSS custom properties in one file. Contrast ≥ WCAG AA for all text.
- **Motion:** purposeful only (reveal on scroll ≤ 300 ms, hover states). `prefers-reduced-motion: reduce` → no autoplay animation anywhere; visualizations render a static frame with a manual play button.
- **Layout:** mobile-first; 16 px side gutter on phones; no horizontal scroll at 360 px; hero works on phones (lighter scene).
- **Avoid:** generic “developer portfolio template” look, glassmorphism overload, gradients on every card, emoji, skill-percentage bars, logo walls.

## 6. Page map & components

**Main page `/` (and `/cs/`)** — sections in this order:
1. **Hero** — name, headline, tagline (from YAML) over/next to the live 3D Solar System (§6.1). Small caption: what is computed and from what source. CTA links: Projects, CV (PDF), GitHub.
2. **About** — photo, `about`, `interests` (as quiet chips).
3. **Featured projects** — 4 cards in YAML order (kMC, deuteron, AFM/STM, ephemerides): title, org, period, 1-line summary, tags, small preview (static thumbnail/icon of its viz is fine) → link to subpage.
4. **Other projects** — compact cards: SST-1M (with its figure, click to enlarge), variable-stars atlas, AI assistant, clinical software (+ Rakathon 2026).
5. **Experience timeline** — `experience` + `education` (compact, readable, links to project subpages where `project:` is set).
6. **Awards** — compact list.
7. **Outreach** — YouTube (2 lite embeds §6.6), astro camp item + light-curve chart (§6.5), other outreach items.
8. **Skills & languages** — plain, compact.
9. **Contact / footer** — obfuscated e-mail, links, CV download (EN + CZ PDFs), language switch.

**Project subpage `/projects/<slug>/`** — title, org · supervisor · period, award badge if any, `body` paragraphs, `results` list, the visualization, `caveat` (if any) as a clearly styled note, `links` (primary as a button), back link. Same template for all four.

### 6.1 Hero — live 3D Solar System (phase 2)
- Three.js scene: Sun (emissive + glow), 8 planets (EM_Bary labelled Earth) with orbit lines, comet **C/2017 K2** on its hyperbolic orbit (short tail pointing away from the Sun), positions computed **live in JS** from `orbits.json` following its `method` field (Kepler solver; hyperbolic solver for the comet: `M = e·sinh H − H`).
- Distances: compressed radial scale (e.g. r^0.5 or log) so inner planets are visible; planet sizes stylised. State it in the caption.
- Controls: drag to orbit camera, wheel/pinch zoom (clamped), time play/pause, speed (e.g. 1 day/s … 1 year/s), date readout (UTC, ISO), "now" button, hover/tap label with name + heliocentric distance in au. Keyboard accessible controls (buttons, not only gestures).
- Caption (EN/CS): “Planet positions computed in your browser from JPL Keplerian elements (Standish & Williams 1992); comet C/2017 K2 uses the orbital elements from my SOČ project.” + link to the ephemerides subpage.
- Performance: init only when visible (`IntersectionObserver`), pause when off-screen/tab hidden, cap DPR at 2, < 200 draw calls, works on mid-range phones. Reduced motion → static frame at "now", no autoplay. WebGL unavailable → static SVG/PNG fallback with the same caption.
- Done when: (a) sanity: Earth ≈ 1 au, Jupiter ≈ 5 au, Earth's heliocentric longitude at 2026‑03‑20 ≈ 180°; (b) **comet reproduces Lukáš's own SOČ output** in `orbits.json → comet.validation` (Sun and Earth distances within ~0.01 au on 2022‑07‑12…14) and r(T_perihelion) = q = 1.798 au — read `comet.numerics_warning` (near-parabolic, e−1 = 4.6e‑4); (c) 60 fps on desktop, no console errors.

### 6.2 kMC 3D crystal (phase 3) — the essence of the kMC project
Lukáš wants: “the 3D crystal you can browse layer by layer, with dopants, and that it is a simulation result.”
- Data `kmc-t10-crystal.json`:
  `{definitions, source, caveats[], git_commit, runs:[{point, label, case, seed, x, f3_shape:[48,48,30], f3:[{layers, z_lo, occ, dop}×10]}×3], "cells_f0.03": {point:{excess, excess_sd, excess_verdict, cluster_ln_ratio}}}`
  `occ`/`dop` = base64 of numpy `packbits` (MSB first) over C-order (i, j, k) of a 48×48×30 crop of the top 30 levels; `z_lo` = absolute level of k=0. Lattice: sheared hexagonal, site (i,j,k) → x = i + j/2, y = j·√3/2, z = k (see `decode()` in the reference; only sites with `((i − j + k) mod 3) ≠ 0` are allowed in the corundum cation sublattice).
  Runs: `neutral` (dopant behaves like Al), `e_es_dop0.6` (strong dopant Ehrlich–Schwoebel barrier → dopants cluster, pair excess 0.43), `e_s_dop2.1` (higher dopant diffusion barrier → slightly fewer dopant pairs than random, excess −0.04). Full runs: 300×300 grid, 1000 layers, 1200 K, 100 Hz, 0.2 layer/pulse, dopant share of the deposited cation flux f = 0.03 (DOPANT_CATION_FRACTION — not the film composition).
- Build (Three.js `InstancedMesh` recommended, or port the reference Canvas2D projection): Al atoms neutral/cool tone colored by height, dopants in a vivid distinct color (colour-blind safe), optional "dopants only" mode. Controls: case selector (3 chips), growth slider (100 → 1000 deposited layers, play button), layer-range slicer (show levels z0…z1 to look inside), drag rotate, zoom.
- Caption: “Result of my kinetic Monte Carlo simulation: top 30 atomic levels of a 48 × 48 column cut from a 300 × 300, 1000-layer run.” + the YAML `caveat`.
- Done when: all 3 runs × 10 frames load and render < 1 s per switch, slicing works, mobile usable.

### 6.3 Deuteron wave function (phase 3)
- Data `deuteron.json`: `{source, binding_energy_MeV:-2.23, binding_energy_exp_MeV:-2.224575, derived_from_wavefunction_unverified:{…}, columns:["r_fm","u","w","V_c_MeV","V_T_MeV"], points:[[…]×139]}` (u, w normalized: ∫(u²+w²)dr = 1).
- D3 chart: u(r) (s-wave) and w(r) (d-wave) vs r [fm], hover crosshair readout; toggle/second small panel with V_c(r) and V_T(r) (clip the y-range, they diverge at r→0). Annotate E_B = −2.23 MeV vs experiment −2.2246 MeV.
- Lukáš approved the derived values (P_D, rms radius, Q) — they are in the YAML `results`; you may annotate them in the chart too (ignore the "unverified" key name).

### 6.4 STM tip animation (phase 3)
- Small canvas/SVG illustration (clearly labelled “simplified illustration — full simulation in the demo”): a tip scans over an atomic corrugated surface; a PI controller keeps the tunnelling current I ∝ exp(−2κ·gap) constant; draw surface, tip, and the recorded height trace. Two sliders (P, I gain) so the visitor can see overshoot / sluggish tracking. Big primary button → live demo (`https://lukashrdy11.github.io/afm-stm-demo/`).

### 6.5 Astro-camp light curve (phase 3, small)
- Data `light-curves.json`: `{drak:{star:"FU Dra", label, header[], columns:["JD_geocentric","mag_V-C","err"], points:[[jd,mag,err]…453]}, labut:{star:"V2556 Cyg", columns:[…"JD" heliocentric…], points:[…292]}, note}`.
- Small D3 scatter with error bars, **inverted magnitude axis**, x = time in CEST (UTC+2) for that night. Default FU Dra; tiny toggle for V2556 Cyg. Caption from YAML.

### 6.6 YouTube lite embeds
- Thumbnail (`https://i.ytimg.com/vi/<id>/hqdefault.jpg`) + play button; iframe from `youtube-nocookie.com` only after click. Videos: „Černé díry“ (`TY1Vo4Q_p3Y`) and „Novinky v astronomii a fyzice za rok 2025“ (`0Ul1NaCgEdI`, a long lecture). If an id is ever missing → card linking to the channel (no broken embed).

## 7. Content rules

- Text comes from YAML; you may polish wording in YAML (both languages) but **never invent facts, numbers, dates, affiliations or results**. Keep the kMC caveat visible.
- `TODO(Lukáš)` items: don't render placeholders like "TODO". Skip/fallback gracefully and list them in your end-of-phase message.
- Czech typography: non-breaking spaces after one-letter prepositions (v, k, s, z, o, u, a, i) in rendered CS text (a small helper is fine).
- Dates/periods as written in YAML.

## 8. Phases (each ends with ⏸ review)

### Phase 1 — Foundation, design system, all pages with real content
**1a (⏸ mid-phase checkpoint):** project init, §3, tokens, fonts, header/footer, hero placeholder + the About section fully styled → stop with `⏸ FÁZE 1a HOTOVÁ …` so Lukáš approves the visual direction before you build the rest. **1b:** everything else below.
- Init Astro 5.18.2 project in the repo root (keep existing `.gitignore` allowlist; if you add root files, add `!/<file>` to it). Scripts: `dev`, `build`, `preview`, `cv` (phase 4).
- §3 base-path + `withBase` helper + deploy workflow (CV step stubbed).
- Design tokens + fonts + layout + header (nav, language switch) + footer.
- All main-page sections (§6) rendered from YAML in both languages; 4 project subpages from one template; 404 page.
- Hero area: static placeholder (gradient/stars) where the 3D scene will go.
- Push the first deploy; verify the Pages URL works with the base path (if Pages isn't enabled yet, tell Lukáš the exact step from `docs/NAVOD.md`).

### Phase 2 — Hero 3D Solar System (§6.1)

### Phase 3 — Project visualizations (§6.2 kMC first, then §6.3, §6.4, §6.5, §6.6)
**3a:** kMC crystal → `⏸ FÁZE 3a HOTOVÁ …` checkpoint. **3b:** the rest.
Feature thumbnails on the main-page cards may be static images rendered from these visualizations.

### Phase 4 — CV generator + CI (good candidate to delegate to one Opus subagent)
- `scripts/build-cv.mjs` (Node): reads `content/profile.yaml` → fills `cv/template.tex` (based on `reference/cv-style-reference.tex` look: tgpagella + eulervm, blue rule headings) for `cs` and `en` → `latexmk -pdf` → copies `public/cv/lukas-hrdy-cv-cs.pdf` and `…-en.pdf`. Respect `cv: false` / `web: false`. Escape LaTeX special chars. Include links (web, GitHub, YouTube) and e-mail; **no** phone/address/birth date/signature line. CS uses `babel` czech, EN uses english.
- Template: keep the reference look but **drop `eulervm`, `todonotes`, `epsfig`, `epstopdf`** (no math/figures in a CV; `eulervm` alone would pull the huge `texlive-fonts-extra`). Then CI needs exactly (verified with `kpsewhich`+`dpkg -S` on this machine): `sudo apt-get install -y --no-install-recommends texlive-latex-base texlive-latex-recommended texlive-latex-extra tex-gyre texlive-lang-czechslovak texlive-lang-english latexmk` (cache if easy). Run `npm run cv` before `astro build`. Local: `npm run cv` works (pdflatex/latexmk are installed here, TeX Live 2023).
- The built PDFs are build artifacts (not committed; `public/cv/` should be gitignored).
- Done when: both PDFs fit on max 2 pages, look like the reference style, and are linked from the site header/footer.

### Phase 5 — Polish & final review
- Copy-edit both languages (concise!), meta tags, Open Graph image (static, e.g. a render of the hero), favicon, `sitemap`, `robots.txt`, `<html lang>`, hreflang between `/` and `/cs/`.
- Accessibility: keyboard nav, focus states, alt texts, contrast, reduced motion. Responsive check at 360/768/1280 px (one automated Playwright pass in a subagent is OK if available; otherwise ask Lukáš).
- Performance: Lighthouse-style sanity (lazy three.js, image sizes, no layout shift).
- Final ≤15-line summary + list of remaining `TODO(Lukáš)` items.

## 9. Out of scope

Blog, CMS, contact form, analytics, comments, publishing the private projects' code, JPL-comparison chart for the ephemerides, visualizations for Starchip / variable-star atlas.

## 10. Redesign 2026-12 (phases 6–9) — decided with Lukáš on 2026-12-04

Everything here was decided with Lukáš; do not re-litigate. One phase per session, each ends with `⏸ FÁZE N HOTOVÁ …` (§0). Texts quoted in Czech/English below are final wording — put them into `content/profile.yaml` / `src/i18n/ui.ts` exactly (apply the CS typography helper).

### 10.1 Phase 6 — content + multi-page structure

**Information architecture**
- **Main page `/` and `/cs/`**, in this order: Hero → About → Projects (only the 4 featured) → Awards → Contact.
- **New standalone pages** (EN + `/cs/…`, same layout/header/footer, add to `sitemap.xml`):
  - `/projects/` — **all** projects (featured + the former "other" ones: SST-1M, variable-stars atlas, StarChip, clinical AI), **chronologically newest first, no featured/other split**. Featured ones link to their existing subpage `/projects/<slug>/`; the others have no subpage (text + optional enlargeable image, e.g. SST-1M figure, keep the zoom dialog). Keep the `project-<slug>` anchors working for experience links.
  - `/education/` — education + language stays (was `/experience/` with a research timeline until 2026-12-11).
  - `/outreach/` — the 3 videos + activities list + astro-camp light curve.
  - `/skills/` — skills + languages.
- The "Other projects" block disappears from the main page (it lives only on `/projects/`). Experience, Outreach, Skills sections disappear from the main page.
- **Header nav** contains only what is *not* on the main page, left to right: **Projects · Education · Outreach · Skills** (CS: Projekty · Vzdělání · Popularizace · Dovednosti) + EN/CS switch. Projects appears both on the main page and in the nav — intended. The **CV link is removed from the header** (it is in the hero). The name on the left links home. Language switch must map each new page to its counterpart.

**Content changes (YAML single source → affects web and CV)**
- Featured project order: **kMC → afm-stm → deuteron → ephemerides** (reorder `featured_projects` in YAML; CV order changes too — approved).
- kMC summary: CS „Simulace růstu tenkých vrstev safíru (α-Al₂O₃) pulzní laserovou depozicí na úrovni jednotlivých atomů, včetně dopantů.“ / EN “Atom-by-atom simulation of sapphire (α-Al₂O₃) thin-film growth by pulsed laser deposition, including dopants.” (web + CV).
- `person.tagline`: CS **„Fyziku rád dělám a bavím se o ní.“** / EN **“I like doing Physics and talking about it.”** (capital P is Lukáš's explicit choice — keep it).
- `about`: replace the last sentence („K vědě patří i její sdílení: …“ / “Sharing science matters to me too: …”) with
  CS: „Jsem přesvědčen, že věda, aby mohla růst, musí být předávána nezaujatě a maximálně objektivně, ale také s nadšením a radostí, proto pravidelně přednáším na hvězdárnách o tom, co mě baví nejvíce.“
  EN: “I believe that for science to grow, it has to be passed on impartially and as objectively as possible, but also with enthusiasm and joy, which is why I regularly give talks at observatories about what I enjoy most.”
  (Lukáš chose "na hvězdárnách" without naming which — don't name Prague/Zlín. Do **not** add a Ďáblice item to outreach.)
- **Research interests chips removed from the web only** (About section). CV unchanged — keep `interests` in YAML if the CV uses it.

**Hero**
- Buttons: **Projects** (→ `/projects/` page, CS „Projekty“) · **CV** (CS „Životopis“, PDF in page language) · **YouTube channel** (CS „YouTube kanál“, link `youtube` from YAML) — GitHub button removed from the hero.
- Keep the hero caption (bottom left) — Lukáš likes it. Remove the **+/− zoom buttons** of the Solar System (wheel/pinch zoom stays). The caption's comet sentence will change in phase 9; in phase 6 leave it.

**Contact (footer / contact section)**
- Add above the e-mail: CS „V případě zájmu o popularizační přednášku mě neváhejte kontaktovat.“ / EN “If you'd like me to give a popular-science talk, feel free to get in touch.”
- Keep: obfuscated e-mail, GitHub, YouTube. **Remove the CV PDF links from the footer/contact.**

**Videos** (`outreach.videos`, order newest first; titles fetched from YouTube oEmbed on 2026-12-04):
1. „Problémy současné kosmologie“ — `mHBBkEn1YzM` (Hvězdárna Zlín, 16. 11. 2026) — replaces „Novinky v astronomii a fyzice za rok 2025“ (`0Ul1NaCgEdI`, remove).
2. „Na vlnách časoprostoru“ — `yqYEw3zkAfA` (Hvězdárna Ďáblice, 15. 4. 2026) — new.
3. „Černé díry“ — `TY1Vo4Q_p3Y` (Hvězdárna Zlín, 3. 3. 2025).
- One or more YouTube thumbnails show a **Gemini logo in the bottom-right corner** — hide it by a CSS crop (slight `scale` + `object-position: left top`, `overflow: hidden` on the frame). Check in Chrome which thumbnails have it and that the crop does not make the thumbnail look worse (play button stays centred). If a crop can't hide it cleanly, tell Lukáš.

Done when: all pages EN + CS render, nav/lang switch correct on every page, sitemap lists new pages, CV still ≤ 2 pages, `npm run build` + `BASE_PATH=/Lukas_Hrdy_portfolio/ npm run build` pass, Chrome check desktop + 360 px.

### 10.2 Phase 7 — project previews + STM visualization

- Lukáš finds the current previews (`VizGlyph` drawings) too simple/generic. Don't overthink the card layout — the point is **richer images**: replace the glyphs with **real snapshots of the site's own visualizations** (kMC crystal render, deuteron u/w chart, STM image from the new viz below, Solar System orbits + comet), rendered by a script with headless Chrome against the dev server (same approach as `npm run og`; e.g. `npm run thumbs` → `public/media/thumbs/*.webp`, committed). Reasonable size (≤ ~80 KB each), `width`/`height` set, lazy.
- Card styling: keep it calm and editorial (thin rules, mono metadata, figure-like image with a short caption), consistent between the main page and `/projects/`.
- Other projects: SST-1M uses its existing figure. **Variable-stars atlas, StarChip, clinical AI stay text-only** — there is no data/image for them (note: `light-curves.json` is astro-camp data, not the atlas — do not use it for the atlas). Don't invent images.
- **New STM visualization (replaces the "childish" tip animation in `StmTip.astro` / `stm-tip.ts`):** a constant-current STM image of **Si(111)-7×7** builds up line by line (raster scan) using a simplified **DAS model** (12 adatoms per unit cell, corner holes, faulted vs. unfaulted half slightly different apparent height), realistic STM colour map (dark → gold). Beside it: height profile of the current scan line with the tip. Keep the P and I sliders so a badly tuned controller visibly smears/overshoots in the image. Label: CS „Zjednodušený model povrchu Si(111)-7×7 (DAS) – ilustrace; plná simulace v demu.“ / EN “Simplified Si(111)-7×7 surface (DAS model) — illustration; full simulation in the demo.” It is an **illustration**, not output of Lukáš's demo (YAML doesn't say the demo simulates Si 7×7). Keep the primary demo button. Reduced motion → static finished image.

### 10.3 Phase 8 — hero alternates with the kMC crystal

- On every page load the hero shows **randomly (50/50, not persisted)** either the Solar System or the **kMC crystal growth**. Load only the chosen scene's code/data (both lazy).
- Crystal hero: run `e_es_dop0.6` (clustering dopants), slow auto-rotation, growth animated 100 → 1000 deposited layers, then loop. Caption bottom-left in the same style as the Solar System caption, linking to the kMC subpage (keep the kMC caveat short/visible).
- Unobtrusive **pause/play** button. When paused, after ~1 s these controls fade in (fade out again on play):
  - **Layers** slider 100 → 1000 (manual growth),
  - **Grid size** slider: visible crop **48×48 (max, the data's crop) down to ~16×16** — Lukáš wanted 60×60 but the data is 48×48; he chose to keep 48 as the max,
  - **Dopants** toggle (dopants only).
- Reuse the existing kMC code (`src/scripts/kmc-crystal.ts`, `src/lib/kmc.ts`) rather than duplicating it.
- Mobile: same behaviour (scene below text). Reduced motion → static frame, no autoplay. WebGL unavailable → static fallback.

### 10.4 Phase 9 — automatic brightest comet + realistic Solar System

**Comet (replaces C/2017 K2)**
- Static site → done at build time. Deploy workflow gets a **daily `schedule` cron** (keep push + manual triggers). A build step script (e.g. `scripts/fetch-comet.mjs`, run before `astro build`) queries **JPL SBDB Query API** for comets near perihelion / candidate bright comets, then **JPL Horizons API** for each candidate's ephemeris for today: total magnitude (T-mag), RA/Dec (J2000) and constellation. Pick the brightest; write `public/data/comet.json` (orbital elements + label data + date). If JPL fails, **don't fail the build**: keep the last committed `comet.json`. Elliptic and hyperbolic orbits must both work in `ephemeris.ts` (add the elliptic/parabolic-safe branch; add checks to `npm run check:ephemeris`).
- Label **top-right of the scene**: name · constellation (in page language) · magnitude as a plain number + unit (e.g. „8,4 mag“, no "pred."/"předp.") · **„Rec.“** and **„Dec.“** (not α/δ) · date of the computation. It shows build-date values; scrubbing sim time moves the comet but doesn't change the label.
- Update the hero caption text about the comet (no longer the SOČ comet). Removing K2 is approved.

**Realistic look (first draft, Lukáš will iterate)**
- Darker, less washed-out scene; planets like through a telescope, especially **Jupiter, Saturn and the Sun**. Use textures from **Solar System Scope (CC BY 4.0)** — add attribution (caption or footer), WebP, ~2k for Sun/Jupiter/Saturn, smaller for others, lazy-loaded after the scene starts. Saturn with textured rings, Sun with granulation/limb darkening and restrained glow, day/night lighting from the Sun, thinner/fainter orbit lines, subtler starfield. Stylised sizes (slightly larger) and √r distances stay.
- **Click/tap a planet → smooth camera fly-to** to see the detail; Esc / a "back" button returns to the overview.
- Look up real telescope images/references online for inspiration and **visually compare the result in Chrome** after each iteration.
- Keep performance targets of §6.1.
