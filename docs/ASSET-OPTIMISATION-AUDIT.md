# APEX RUSH — Asset Size and Optimisation Audit

Date: 27 December 2026
Type: **diagnostic audit only.** No asset, model, texture, audio, code,
loading system or build output was changed, compressed, moved or deleted.
The only repository change is this report. The working tree already had the
uncommitted CrazyGames remediation changes from 26 December 2026; this audit
measured the tree as found.

All sizes are file bytes (1 MB = 1,000,000 bytes). MiB is noted where the
difference matters. Measurements: `stat`, `du`, `git count-objects`,
`git ls-files`, a GLB header/buffer parser, and `gzip -9` for transport
estimates. Raw scripts and outputs are in
`C:/Users/cubicsaano7832/AppData/Local/Temp/apex-models/` (not in the
repository).

---

## 1. Executive summary

**The ~608 MB is the whole working folder, not the game.** The production
game that CrazyGames would host is **22.97 MB (36 files)**.

| Measure | Size | Notes |
| --- | --- | --- |
| Whole project folder (file bytes) | **628.66 MB** (599.5 MiB) | Includes `node_modules`, `.git`, docs, screenshots, old builds, source archives |
| Whole project folder on disk (`du`) | 651.02 MB | 4 KiB cluster rounding for many small files |
| **CrazyGames production build (`dist-cg/`)** | **22.97 MB (36 files)** | The package to upload |
| Public-site build (`dist/`) | 22.97 MB (36 files) | Same asset sizes; separate build for the live site |
| Game assets actually included | 22.97 MB | 11 vehicle GLBs 18.11 MB, Rapier WASM 3.08 MB, JS 1.60 MB, CSS 0.15 MB, HTML/SVG/credits 0.03 MB |
| Development-only and non-shipped files | 605.68 MB (96.3 % of folder) | `node_modules` 348.03 MB, `.git` 91.74 MB, docs/review/screenshots/old builds/archives 147.76 MB, `public/` model sources 18.14 MB |

Where the 608 MB comes from:

| Source of size | Size | In production build? |
| --- | --- | --- |
| `node_modules` (build tools, TypeScript, Wrangler/workerd, Vite, Three.js, Rapier) | 348.03 MB | No (bundled code only: 677 KB Three.js + 294 KB Rapier JS + 3.08 MB WASM) |
| `.git` history (1,013 loose objects, no pack) | 91.74 MB | No |
| Docs, review renders, screenshot copies, old build copies, uploaded source archives, local Worker state | 147.76 MB | No |
| `public/` (source of the 11 models + 2 SVG icons) | 18.14 MB | Copied into the build (models 18.11 MB) |
| `src`, `scripts`, `server`, config | 2.43 MB | Compiled into JS/CSS/WASM |
| `dist/` (public-site build) | 22.97 MB | Not uploaded to CrazyGames |
| `dist-cg/` (CrazyGames build) | 22.97 MB | **Yes — this is the game** |

Key findings:

1. **The production build already meets every CrazyGames size limit**
   (250 MB with SDK, 50 MB without SDK, 50 MB initial download, 1,500 files).
   It is 22.97 MB and 36 files. Measured download to race start is 1.99 MB.
2. **No textures, audio, music, track meshes or scenery files are shipped.**
   All track/environment geometry and textures are made at run time by code
   (`src/game/Track.ts`, `src/game/environments/`, `src/game/textures.ts`),
   and all audio is synthesised with Web Audio (`src/game/audio/`). There are
   **0** image, audio or music asset files in `dist-cg/`; the only images are
   small PNGs embedded inside the 11 vehicle GLBs (0.54 MB total).
3. **Vehicle models are 78.8 % of the package** (18.11 MB of 22.97 MB).
   Four files — `apex-gp.glb` (7.73 MB), `s-tier-gt.glb` (2.74 MB),
   `a-tier-gt.glb` (2.61 MB), `vortex-fw.glb` (2.56 MB) — are 68.1 % of the
   package. `apex-gp.glb` alone is 33.6 %.
4. The large models are large because of **uncompressed float32 geometry with
   many unshared vertices**, not because of textures. `apex-gp.glb` has
   96,249 triangles but 288,747 vertices (3 vertices per triangle, no
   sharing); `vortex-fw.glb` has 27,564 triangles and 82,692 vertices.
5. The mobile-homepage size rule (≤ 20 MB) is met with SDK-style measurement
   (1.99 MB to gameplay) but **not without the SDK** (22.97 MB total). A
   Balanced model optimisation (quantisation + meshopt on the GLBs) can bring
   the **whole package below 20 MB without the SDK** (estimated 9.0–10.6 MB)
   with no visible change if verified on screenshots.
6. **Recommended immediate action for CrazyGames: none in the game files.**
   Upload only `dist-cg/`; never upload the repository folder, `node_modules`,
   `dist/`, docs, screenshots, `review/`, `.cloud-attachments/`,
   `freebuff-sites-build/` or `source-models/`. Optional housekeeping outside
   the package can remove ~74 MB of duplicates and stale dev files from the
   folder without touching the game.

---

## 2. Complete project size audit

### 2.1 Repository (working folder) breakdown

| Area | Bytes | MB | Share of folder | Shipped to CrazyGames? | What it is |
| --- | ---: | ---: | ---: | --- | --- |
| `node_modules/` | 348,031,255 | 348.03 | 55.4 % | No | Installed dev/build dependencies and their native binaries |
| `.git/` | 91,743,207 | 91.74 | 14.6 % | No | Git history, 1,013 loose objects, no pack file |
| `freebuff-sites-build/` | 26,157,225 | 26.16 | 4.2 % | No | Stale copy of an older `dist/` (26.0 MB assets, includes the removed `s-open-wheel.glb`) plus Worker bundle |
| `review/` | 25,152,875 | 25.15 | 4.0 % | No | 231 JPG car-review renders (docs only) |
| `screenshots/` | 23,726,614 | 23.73 | 3.8 % | No | 15 documentation PNG screenshots, 1920×1080 |
| `docs/` | 23,254,454 | 23.25 | 3.7 % | No | Reports (`docs/screenshots/` is 22.89 MB of a second screenshot set; Markdown only ≈ 0.37 MB) |
| `dist/` | 22,973,669 | 22.97 | 3.7 % | No (public site build) | Build output for the live site; same assets as the game |
| `dist-cg/` | 22,973,527 | 22.97 | 3.7 % | **Yes** | **CrazyGames build: the production game package** |
| `public/` | 18,135,331 | 18.14 | 2.9 % | Copied into build | 11 used GLB models (18.11 MB), `CREDITS.txt`, `favicon.svg`, `icons.svg` |
| `.cloud-attachments/` | 17,528,596 | 17.53 | 2.8 % | No | 3 uploaded source ZIP archives (16.7 MB) + 4 WebP/4 JPG/3 TXT attachments |
| `.wrangler/` | 3,515,172 | 3.52 | 0.6 % | No | Local Worker dev state (SQLite WAL 3.0 MB, temp files) |
| `source-models/` | 3,022,248 | 3.02 | 0.5 % | No | 2 unused source GLBs (`s-open-wheel.glb` 2.13 MB, `f3.glb` 0.89 MB) |
| `src/` | 1,689,159 | 1.69 | 0.3 % | Compiled | TypeScript and CSS source |
| `scripts/` | 591,912 | 0.59 | 0.1 % | No | Model build scripts and livery source PNGs |
| `server/` | 29,083 | 0.03 | <0.1 % | No | Cloudflare Worker source (online API, not in CrazyGames build) |
| Root files (`package-lock.json`, `README.md`, `index.html`, configs) | ≈ 131,000 | 0.13 | <0.1 % | `index.html` only | `package-lock.json` 119,519 B; others < 8 KB |
| **Total** | **628,656,717** | **628.66** | **100 %** | | On disk by `du`: 651,023,360 B |

Git information: 433 tracked files, 95,590,443 B (95.59 MB) in the tracked
tree. Tracked-largest groups: `review/` 231 files, 25.15 MB; `screenshots/`
15 files, 23.73 MB; `docs/` 34 files, 23.11 MB; `public/` 14 files, 18.14 MB;
`source-models/` 2 files, 3.02 MB; `src/` 107 files, 1.69 MB; `scripts/` 19
files, 0.59 MB. `dist/`, `dist-cg/`, `freebuff-sites-build/`, `node_modules/`,
`.wrangler/` and `.cloud-attachments/` are build outputs or ignored files, not
tracked.

Why the folder shows about 608 MB: the total varies with build outputs and
Git objects. File bytes today are 628.66 MB (599.5 MiB); Windows Explorer
shows "Size" in MiB-like units, and "Size on disk" differs again because of
cluster rounding. None of these numbers is the production game size.

### 2.2 Production build (`dist-cg/`) — what is actually shipped

| Category | Files | Bytes | MB | Share of package | Gzip (transport) |
| --- | ---: | ---: | ---: | ---: | ---: |
| Vehicle models (11 GLB) | 11 | 18,112,036 | 18.11 | 78.84 % | Not compressed by the live server; gzip −9 estimate 5.82 MB |
| Rapier physics WASM | 1 | 3,082,103 | 3.08 | 13.42 % | 1,168,731 B |
| JavaScript chunks | 19 | 1,602,853 | 1.60 | 6.98 % | 416,343 B |
| CSS | 1 | 150,972 | 0.15 | 0.66 % | 26,553 B |
| Models credits (`CREDITS.txt`) | 1 | 8,742 | 0.01 | 0.04 % | — |
| HTML, favicon, icons | 3 | 16,821 | 0.02 | 0.07 % | — |
| **Total** | **36** | **22,973,527** | **22.97** | **100 %** | |

Gzip total for code (JS + CSS + WASM) = 1,611,627 B; the measured download to
race start on a new save was 1,994,622 B (0.68 MB to menu). CrazyGames size
limits count the uploaded files, not the transport-compressed size.

`dist/` (public-site build) has the same categories and totals (22,973,669 B,
36 files; 142 B difference from the HTML/JS hash text). It is not the
CrazyGames upload.

### 2.3 Development-only, unused and duplicate size

| Item | Size | Notes |
| --- | ---: | --- |
| `node_modules/` | 348.03 MB | Build/dev only; can be reinstalled with `npm ci`. Largest: `@cloudflare/workerd-windows-64/bin/workerd.exe` 97.03 MB; `@rolldown` native `.node` 27.58 MB; `@typescript/.../tsc.exe` 27.17 MB; `sharp`/`libvips` 18.61 MB; `wrangler` CLI 14.80 MB; `esbuild.exe` 11.67 MB; `lightningcss` 9.48 MB; `miniflare` 24.79 MB; `@typescript` declarations 31.10 MB; runtime libs `three` 19.23 MB and `@dimforge` (Rapier) 20.04 MB |
| `.git/` | 91.74 MB | History; no pack file yet (`git gc` not run by this audit) |
| `freebuff-sites-build/` | 26.16 MB | Obsolete duplicate of an older build, including `s-open-wheel.glb` (2.13 MB) that is no longer used |
| `review/` | 25.15 MB | 231 JPG review renders; not referenced by the game |
| `screenshots/` + `docs/screenshots/` | 23.73 + 22.89 = 46.62 MB | Two sets of the same 15 screenshots (same names, different encodings); one set is enough |
| `.cloud-attachments/` | 17.53 MB | Source archives: `Formula 2 Car High Poly` (blend/blend1/fbx/obj/stl, 10.81 MB zip), `formula car models` (f1/f2/f3 GLB, 2.72 MB zip), `car models` (A-tier STL, B-tier GLB, f2, S-tier endurance, S-tier GT STL, 3.24 MB zip) |
| `dist/` | 22.97 MB | Build output for the live site, not the CrazyGames upload |
| `.wrangler/` | 3.52 MB | Local Worker state (WAL SQLite 3.0 MB) |
| `source-models/` | 3.02 MB | Unused source GLBs (already outside the package) |
| **Total not in the CrazyGames package** | **605.68 MB** | 96.3 % of the folder |

**Unused assets:**

- Inside the package: `icons.svg` (5,031 B) is copied from `public/` but is
  not referenced by `index.html` or `src/` (only a compliance report mentions
  it). `CREDITS.txt` is an attribution file, not loaded by the game. Every
  one of the 11 GLBs and all 19 JS chunks are used.
- In the repository, not in the package: `source-models/` (3.02 MB), the
  stale `freebuff-sites-build/` copy (26.16 MB, includes an unused 2.13 MB
  source model), `review/` renders, the second screenshot set, and the
  uploaded source archives.

**Duplicate assets:**

- The 11 models exist 4 times in the folder: `public/models/` (source),
  `dist/models/` (public build), `dist-cg/models/` (CrazyGames build) and
  `freebuff-sites-build/assets/models/` (stale build copy). Only one copy is
  uploaded.
- Both `screenshots/` and `docs/screenshots/` hold the same 15 images:
  46.62 MB for 23.73 MB of unique content (saving 22.89 MB in the repo if
  one set is kept).
- Livery PNG sources in `scripts/gt-livery/` (about 0.26 MB) are the same
  images embedded in `a-tier-gt.glb` and `s-tier-gt.glb` (build sources, not
  shipped separately).
- Inside the package: no duplicate GLBs; no two cars share a livery texture;
  no identical embedded image files across cars.
- `node_modules/` contains two copies of the Rapier WASM plus the dev cache
  (`node_modules/.vite/`), all dev-only.

---

## 3. Asset breakdown

| Asset category | Files in package | Bytes in package | Where |
| --- | ---: | ---: | --- |
| Vehicle models (GLB, geometry + animation + embedded PNG textures + JSON) | 11 | 18,112,036 | `models/cars/*.glb` (8), `models/formula/*.glb` (3) |
| — of which embedded vehicle textures (PNG inside GLB) | (26 images) | 535,982 | Livery, palette, decal images |
| — of which geometry, animation and metadata | — | 17,576,054 | Float32 vertex data, indices, 19/17/13 wheel animations on the small cars |
| Vehicle texture files (separate) | 0 | 0 | None |
| Track geometry | 0 files | 0 | Built at run time in code (`src/game/Track.ts`, 77.8 KB) |
| Track textures | 0 files | 0 | Canvas textures drawn at run time (`src/game/textures.ts`, 26.8 KB; barriers 4096×128, gantry 2048×160, crowd 1024×512, kerbs, grass, checker, carbon, roundels) |
| Environmental assets, scenery, trees, vegetation | 0 files | 0 | Built at run time in code (`src/game/environments/`, 96.3 KB; 5 circuits: Coastal Highway, Neon City, Desert Run, Mountain Pass, Tropical Circuit) |
| Audio | 0 files | 0 | Synthesised with Web Audio (`src/game/audio/`, 124.4 KB code) |
| Music | 0 files | 0 | None present (no music feature) |
| UI assets | 3 + CSS | 16,821 + 150,972 | `favicon.svg` 9,522 B (used), `icons.svg` 5,031 B (unused), `index.html` 2,257 B; UI drawing in CSS and JS |
| Shaders and materials | 0 files | 0 | Three.js shaders and a few small custom shader sections inside JS (`NitroEffects.ts`, `RainSystem.ts`, `World.ts`); car materials are in GLB JSON |
| JavaScript (game code + bundled Three.js, Rapier JS, menus) | 19 | 1,602,853 | `assets/*.js` (677 KB Three.js, 294 KB Rapier, 198 KB Game, 182 KB garage, rest) |
| WebAssembly (Rapier physics) | 1 | 3,082,103 | `assets/rapier_wasm3d_bg-*.wasm` |
| Other (credits, HTML, icons) | 5 | 25,563 | Package root and `models/formula/` |

### 3.1 Production build inventory (all 36 files)

| File in `dist-cg/` | Bytes | Used | Where / when |
| --- | ---: | --- | --- |
| `models/formula/apex-gp.glb` | 7,730,448 | Yes | Car APEX GP (S, open wheel); loaded on demand / background |
| `assets/rapier_wasm3d_bg-C6GCbKVJ.wasm` | 3,082,103 | Yes | Physics engine, loaded at race start |
| `models/cars/s-tier-gt.glb` | 2,742,540 | Yes | Car SOVEREIGN S (S, GT) |
| `models/cars/a-tier-gt.glb` | 2,610,032 | Yes | Car AURELIA RS (A, GT) |
| `models/formula/vortex-fw.glb` | 2,557,808 | Yes | Car VORTEX FW (C, open wheel) |
| `models/cars/vesper-gt.glb` | 366,764 | Yes | Car VESPER GT (C, GT) |
| `models/cars/kestrel-07.glb` | 363,016 | Yes | Starter car KESTREL 07 (D, GT); loaded before the menu |
| `models/cars/talon-gt.glb` | 363,008 | Yes | Car TALON GT (B, GT) |
| `assets/three-CTCzfSuo.js` | 359,695 | Yes | Three.js core, preloaded by menu |
| `models/cars/talon-r.glb` | 355,948 | Yes | Car TALON R (B, endurance) |
| `models/cars/kestrel-enduro.glb` | 355,948 | Yes | Car KESTREL ENDURO (D, endurance) |
| `models/cars/s-tier-endurance.glb` | 336,336 | Yes | Car SOVEREIGN 24 (S, endurance) |
| `models/formula/f2.glb` | 330,188 | Yes | Car APEX FW (A, open wheel) |
| `assets/three-DSCzet4A.js` | 264,941 | Yes | Three.js chunk, preloaded by menu |
| `assets/Game-BMFwl7ad.js` | 198,135 | Yes | Race code, loaded on race start |
| `assets/rapier-DYU3S0Yc.js` | 191,688 | Yes | Rapier JS wrapper, loaded at race start |
| `assets/garage-D5w4coPG.js` | 181,673 | Yes | Garage, catalogue, upgrades; preloaded by menu |
| `assets/index-BGJEAx2a.css` | 150,972 | Yes | All UI styles |
| `assets/rapier-DraVlZ-_.js` | 100,998 | Yes | Rapier chunk, loaded at race start |
| `assets/index-XOGb1iFU.js` | 71,332 | Yes | Entry, menu shell |
| `assets/save-BZalL25P.js` | 71,120 | Yes | Save/menu logic, preloaded |
| `assets/three-DuaxVChV.js` | 52,756 | Yes | Three.js chunk, preloaded |
| `assets/TimeTrialOnline-BZizTZlr.js` | 25,041 | Yes | Online client, preloaded (offline in CrazyGames mode) |
| `assets/CareerScreen-BZIEO6BR.js` | 22,712 | Yes | Career screen, on first open |
| `assets/ResultsOverlay-AuSe0wpO.js` | 18,351 | Yes | Race results, on first finish |
| `assets/TimeTrialScreen-BcwJIUq4.js` | 16,970 | Yes | Time Trial setup, on first open |
| `assets/records-_2ZQ6SWN.js` | 12,158 | Yes | Records/ghosts |
| `assets/online-D98BHpNz.js` | 9,598 | Yes | Online helpers, preloaded |
| `assets/requirements-CT6dpQP-.js` | 4,541 | Yes | Unlock requirement helpers, preloaded |
| `models/formula/CREDITS.txt` | 8,742 | No (credit) | Model attribution text; required for the CC BY 4.0 credit |
| `favicon.svg` | 9,522 | Yes | Page icon |
| `icons.svg` | 5,031 | **No** | Not referenced in HTML or code |
| `index.html` | 2,257 | Yes | Entry HTML |
| `assets/rapier-DuHAYraG.js` | 824 | Yes | Rapier chunk |
| `assets/rolldown-runtime-P3Pd_6ND.js` | 220 | Yes | Bundler runtime helper |
| `assets/records-czHTxXE5.js` | 100 | Yes | Tiny shared chunk |

### 3.2 The 50 largest individual files in the project

Excludes files inside `.git/` (object store; 1,013 objects, 91.74 MB) and
directory entries. "Used?" answers: is it in the CrazyGames package?

| # | File | Type | Bytes | Used? | Where used | Possible optimisation |
| ---: | --- | --- | ---: | --- | --- | --- |
| 1 | `node_modules/@cloudflare/workerd-windows-64/bin/workerd.exe` | EXE | 97,029,632 | No | Local Worker runtime (dev) | Not shipped; reinstall deps on demand |
| 2 | `node_modules/@rolldown/binding-win32-x64-msvc/rolldown-binding.win32-x64-msvc.node` | Native addon | 27,576,320 | No | Vite/Rolldown build | Not shipped |
| 3 | `node_modules/@typescript/typescript-win32-x64/lib/tsc.exe` | EXE | 27,173,688 | No | TypeScript compiler | Not shipped |
| 4 | `node_modules/@img/sharp-win32-x64/lib/libvips-42.dll` | DLL | 18,614,784 | No | Image helper dependency (dev) | Not shipped |
| 5 | `node_modules/wrangler/wrangler-dist/cli.js` | JS | 14,797,421 | No | Worker deploy CLI (dev) | Not shipped |
| 6 | `node_modules/@esbuild/win32-x64/esbuild.exe` | EXE | 11,670,528 | No | Build tool | Not shipped |
| 7 | `.cloud-attachments/0134…af82369.zip` | ZIP | 10,808,386 | No | Source archive for `apex-gp` (blend/obj/fbx/stl) | Keep outside repo; not shipped |
| 8 | `node_modules/lightningcss-win32-x64-msvc/lightningcss.win32-x64-msvc.node` | Native addon | 9,484,800 | No | CSS minifier (build) | Not shipped |
| 9 | `node_modules/miniflare/dist/src/index.js.map` | Source map | 8,636,555 | No | Local Worker runtime (dev) | Not shipped |
| 10 | `public/models/formula/apex-gp.glb` | GLB model | 7,730,448 | Yes (via build) | APEX GP car | Quantise + meshopt: est. 1.5–2.2 MB preserved visually |
| 11 | `freebuff-sites-build/assets/models/formula/apex-gp.glb` | GLB (old build) | 7,730,448 | No | Stale build copy | Remove stale build directory (housekeeping) |
| 12 | `dist/models/formula/apex-gp.glb` | GLB (public build) | 7,730,448 | No (public site) | Live site build | Same model optimisation as #10 |
| 13 | `dist-cg/models/formula/apex-gp.glb` | GLB | 7,730,448 | **Yes** | CrazyGames package | Same as #10 |
| 14 | `node_modules/miniflare/dist/src/index.js` | JS | 5,235,886 | No | Local Worker runtime | Not shipped |
| 15 | `node_modules/workerd/worker.mjs` | JS | 4,924,095 | No | Worker runtime | Not shipped |
| 16 | `node_modules/@dimforge/rapier3d-compat/dist/rapier.cjs` | JS | 4,343,409 | No | Rapier package (compat build, unused by app) | Not shipped |
| 17 | `node_modules/@dimforge/rapier3d-compat/dist/rapier.mjs` | JS | 4,340,292 | No | Rapier package (compat build) | Not shipped |
| 18 | `.cloud-attachments/f206…d075.zip` | ZIP | 3,237,474 | No | Source archive for A-tier / B-tier / S-tier models | Keep outside repo |
| 19 | `node_modules/.vite/deps/three.module-DtCOItd2.js.map` | Source map | 3,118,660 | No | Dev pre-bundle cache | Not shipped |
| 20 | `node_modules/@dimforge/rapier3d/rapier_wasm3d_bg.wasm` | WASM | 3,082,103 | No (source) | Rapier WASM source | Shipped copy is #23/#24 |
| 21 | `node_modules/@dimforge/rapier3d-compat/dist/rapier_wasm3d_bg.wasm` | WASM | 3,082,103 | No | Duplicate in compat package | Not shipped |
| 22 | `freebuff-sites-build/assets/assets/rapier_wasm3d_bg-C6GCbKVJ.wasm` | WASM (old build) | 3,082,103 | No | Stale build copy | Remove stale build directory |
| 23 | `dist/assets/rapier_wasm3d_bg-C6GCbKVJ.wasm` | WASM | 3,082,103 | No (public site) | Live site build | No change recommended (physics engine; gzip 1.17 MB) |
| 24 | `dist-cg/assets/rapier_wasm3d_bg-C6GCbKVJ.wasm` | WASM | 3,082,103 | **Yes** | Physics engine at race start | Keep; gzip/Brotli on the CDN is transport only; no safe package-level shrink without changing physics library |
| 25 | `.wrangler/state/v3/observability/miniflare-wobs-trace-store/a590…7602.sqlite-wal` | SQLite WAL | 2,995,272 | No | Local Worker dev state | Not shipped; local dev state |
| 26 | `public/models/cars/s-tier-gt.glb` | GLB model | 2,742,540 | Yes (via build) | SOVEREIGN S car | Quantise + meshopt: est. 0.7–0.9 MB |
| 27 | `freebuff-sites-build/assets/models/cars/s-tier-gt.glb` | GLB (old build) | 2,742,540 | No | Stale build copy | Remove stale build directory |
| 28 | `dist/models/cars/s-tier-gt.glb` | GLB (public build) | 2,742,540 | No (public site) | Live site build | Same as #26 |
| 29 | `dist-cg/models/cars/s-tier-gt.glb` | GLB | 2,742,540 | **Yes** | CrazyGames package | Same as #26 |
| 30 | `.cloud-attachments/b647…bab3.zip` | ZIP | 2,720,920 | No | Source archive (f1/f2/f3 GLBs) | Keep outside repo |
| 31 | `public/models/cars/a-tier-gt.glb` | GLB model | 2,610,032 | Yes (via build) | AURELIA RS car | Quantise + meshopt: est. 0.65–0.85 MB |
| 32 | `freebuff-sites-build/assets/models/cars/a-tier-gt.glb` | GLB (old build) | 2,610,032 | No | Stale build copy | Remove stale build directory |
| 33 | `dist/models/cars/a-tier-gt.glb` | GLB (public build) | 2,610,032 | No (public site) | Live site build | Same as #31 |
| 34 | `dist-cg/models/cars/a-tier-gt.glb` | GLB | 2,610,032 | **Yes** | CrazyGames package | Same as #31 |
| 35 | `public/models/formula/vortex-fw.glb` | GLB model | 2,557,808 | Yes (via build) | VORTEX FW car | Quantise + meshopt: est. 0.55–0.75 MB |
| 36 | `freebuff-sites-build/assets/models/formula/vortex-fw.glb` | GLB (old build) | 2,557,808 | No | Stale build copy | Remove stale build directory |
| 37 | `dist/models/formula/vortex-fw.glb` | GLB (public build) | 2,557,808 | No (public site) | Live site build | Same as #35 |
| 38 | `dist-cg/models/formula/vortex-fw.glb` | GLB | 2,557,808 | **Yes** | CrazyGames package | Same as #35 |
| 39 | `screenshots/mountain-pass.png` | PNG screenshot | 2,476,799 | No | Docs screenshot set A | Deduplicate screenshot sets; not shipped |
| 40 | `docs/screenshots/ai-racing.png` | PNG screenshot | 2,408,782 | No | Docs screenshot set B | Deduplicate screenshot sets; not shipped |
| 41 | `node_modules/@typescript/typescript-win32-x64/lib/lib.dom.d.ts` | TS types | 2,399,570 | No | TypeScript DOM types (dev) | Not shipped |
| 42 | `docs/screenshots/mountain-pass.png` | PNG screenshot | 2,306,477 | No | Docs screenshot set B | Same as #39; not shipped |
| 43 | `screenshots/ai-racing.png` | PNG screenshot | 2,201,320 | No | Docs screenshot set A | Same as #40; not shipped |
| 44 | `source-models/formula/s-open-wheel.glb` | GLB source | 2,132,060 | No | Source of `apex-gp.glb` | Already out of the package; keep in archive, not in repo |
| 45 | `freebuff-sites-build/assets/models/formula/s-open-wheel.glb` | GLB (old build) | 2,132,060 | No | Unused model in stale build copy | Remove stale build directory |
| 46 | `docs/screenshots/tropical-circuit.png` | PNG screenshot | 2,125,519 | No | Docs screenshot set B | Not shipped; deduplicate |
| 47 | `docs/screenshots/desert-run.png` | PNG screenshot | 2,116,422 | No | Docs screenshot set B | Not shipped; deduplicate |
| 48 | `screenshots/desert-run.png` | PNG screenshot | 2,069,134 | No | Docs screenshot set A | Not shipped; deduplicate |
| 49 | `screenshots/time-trial.png` | PNG screenshot | 2,000,485 | No | Docs screenshot set A | Not shipped; deduplicate |
| 50 | `node_modules/.vite/deps/three.module-DtCOItd2.js` | JS (dev cache) | 1,948,662 | No | Dev pre-bundle cache | Not shipped |

Next files just below the cut: `docs/screenshots/tropical-circuit.png`
1,939,999 B; `node_modules/three/build/three.core.js` 1,500,994 B;
`node_modules/vite/dist/node/chunks/node.js` 1,445,964 B. Every other
production file is below 1.33 MB (the seven small car models at 0.33–0.37 MB
and the JS chunks).

---

## 4. Vehicle model audit

All 11 models are valid GLB 2.0 files with the JSON and BIN chunks. They
contain no Draco or meshopt compression today, and all geometry uses float32
attributes with uint32 or uint16 indices. Nothing here recommends replacing
a model: the shape, parts, materials and liveries can stay exactly as they
are.

### 4.1 Model-by-model data

| Car (vehicle id) | File | Size | Nodes / meshes / primitives | Triangles | Vertices | Vertices per triangle | Materials | Textures (PNG) | Extensions |
| --- | --- | ---: | --- | ---: | ---: | ---: | ---: | --- | --- |
| APEX GP (`apex-gp`) | `models/formula/apex-gp.glb` | 7,730,448 | 6 / 5 / 22 | 96,249 | 288,747 | 3.00 | 16 | 1 (512×512, 13 KB) | — |
| SOVEREIGN S (`sovereign-s`) | `models/cars/s-tier-gt.glb` | 2,742,540 | 6 / 5 / 14 | 39,040 | 74,688 | 1.91 | 8 | 5 (2048×512 ×2, 2048×960, 1024×520 ×2; 215 KB) | KHR_materials_clearcoat |
| AURELIA RS (`aurelia-rs`) | `models/cars/a-tier-gt.glb` | 2,610,032 | 6 / 5 / 14 | 36,248 | 71,126 | 1.96 | 8 | 5 (same sizes; 210 KB) | KHR_materials_clearcoat |
| VORTEX FW (`vortex-fw`) | `models/formula/vortex-fw.glb` | 2,557,808 | 7 / 5 / 28 | 27,564 | 82,692 | 3.00 | 19 | 1 (1024×512, 21 KB) | — |
| VESPER GT (`vesper-gt`) | `models/cars/vesper-gt.glb` | 366,764 | 22 / 13 / 17 | 3,518 | 8,383 | 2.38 | 2 | 2 (4096×128, 15 KB) | — |
| KESTREL 07 (`kestrel-07`) | `models/cars/kestrel-07.glb` | 363,016 | 22 / 13 / 15 | 3,496 | 8,317 | 2.38 | 2 | 2 (4096×128, 15 KB) | — |
| TALON GT (`talon-gt`) | `models/cars/talon-gt.glb` | 363,008 | 22 / 13 / 15 | 3,496 | 8,317 | 2.38 | 2 | 2 (4096×128, 15 KB) | — |
| TALON R (`talon-r`) | `models/cars/talon-r.glb` | 355,948 | 22 / 11 / 11 | 3,488 | 8,228 | 2.36 | 1 | 2 (4096×128, 15 KB) | — |
| KESTREL ENDURO (`kestrel-enduro`) | `models/cars/kestrel-enduro.glb` | 355,948 | 22 / 11 / 11 | 3,488 | 8,228 | 2.36 | 1 | 2 (4096×128, 15 KB) | — |
| SOVEREIGN 24 (`sovereign-24`) | `models/cars/s-tier-endurance.glb` | 336,336 | 22 / 11 / 11 | 3,488 | 8,228 | 2.36 | 1 | 2 (512×16, 0.5 KB) | — |
| APEX FW (`apex-fw`) | `models/formula/f2.glb` | 330,188 | 22 / 13 / 13 | 3,368 | 8,285 | 2.46 | 1 | 2 (512×16, 0.5 KB) | — |
| **Total** | 11 files | **18,112,036** | | **221,963** | **648,645** | | **60** | **26 PNG, 536 KB** | |

Source models (not in the package): `source-models/formula/s-open-wheel.glb`
2,132,060 B (96,243 triangles, 64,127 vertices, 0 textures) and `f3.glb`
890,188 B (27,564 triangles, 21,586 vertices, 7 JPEG/PNG textures 96 KB).
They show the history of the two largest open-wheel models below.

### 4.2 Geometry bytes by attribute (where the size really is)

| File | POSITION (f32) | NORMAL (f32) | TEXCOORD_0 (f32) | INDICES | Images (PNG) | File total |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `apex-gp.glb` | 3,384 KB | 3,384 KB | 0 KB | 752 KB (u16 + u32) | 13 KB | 7,730 KB |
| `s-tier-gt.glb` | 875 KB | 875 KB | 247 KB | 458 KB (u32) | 215 KB | 2,743 KB |
| `a-tier-gt.glb` | 834 KB | 834 KB | 240 KB | 425 KB (u32) | 210 KB | 2,610 KB |
| `vortex-fw.glb` | 969 KB | 969 KB | 355 KB | 162 KB (u16) | 21 KB | 2,558 KB |
| 7 small cars (each) | 97 KB | 97 KB | 65 KB | 20 KB (u16) | 0.5–15.5 KB | 330–367 KB |

Observations:

- **`apex-gp.glb` (7.73 MB):** 96,249 triangles, 288,747 vertices = exactly
  3 vertices per triangle, so no vertex is shared between triangles. 7.52 MB
  (97 %) is raw float32 geometry; the texture is only 13 KB. Positions and
  normals alone are 6.77 MB. This is the flat-shaded conversion from
  `s-open-wheel.glb` (which had 64,127 shared vertices and 96,243 triangles
  in 2.12 MB). The model is not too detailed for its class; the storage
  format is the cost.
- **`vortex-fw.glb` (2.56 MB):** also 3.00 vertices per triangle (82,692 for
  27,564 triangles), while its source `f3.glb` has 21,586 vertices for the
  same triangles. The conversion to per-face normals inflated geometry about
  2.9× (0.85 MB → 2.45 MB). The 19 materials split the model into 28
  primitives, each with its own copy of vertex data where parts meet.
- **`s-tier-gt.glb` and `a-tier-gt.glb` (2.74 / 2.61 MB):** about 1.9
  vertices per triangle (fine for flat-shaded cars), but they use
  **uint32 indices** (425–458 KB) and float32 attributes. Their five livery
  textures total only 210–215 KB.
- **7 small cars (2.47 MB together):** about 3,490 triangles each, 0.33–0.37
  MB each, with 13–19 wheel animation channels and one or two 4096×128
  palette PNGs (7–8 KB each, flat colour strips that compress very well).
  They are efficient and load fast (69–72 KB gzipped each).
- **Duplicate geometry:** none across files (each car has its own mesh).
  The duplication is inside the two open-wheel files (unshared vertices, and
  repeated vertex data across 28 primitives in `vortex-fw.glb`). Wheel meshes
  in `vortex-fw.glb` are re-used by two nodes (instancing is already used
  there for 2 meshes); the other models use one mesh per node.
- **Materials:** 60 material definitions in total. 19–28 primitives in the
  open-wheel cars partly come from per-part materials (carbon, steel,
  titanium, calipers, lamps). Merging materials is not recommended because
  it would change the look.
- **Animations:** the 8 GT/endurance cars and `f2.glb` store small wheel-spin
  animation clips (13–19 clips per file); `apex-gp.glb`, `vortex-fw.glb`,
  `s-tier-gt.glb` and `a-tier-gt.glb` have none.

### 4.3 Geometry compression opportunities

1. **Attribute quantisation (`KHR_mesh_quantization`).** Store positions as
   int16 (normalised against mesh bounds), normals as int8 or int16
   normalised, and UVs as int16/uint16. Three.js GLTFLoader supports this
   extension natively, so no decoder download is needed. Bytes per vertex:
   position 12 → 6, normal 12 → 4 (int8) or 6 (int16), UV 8 → 4.
2. **Index width.** Use uint16 where a primitive has fewer than 65,536
   vertices. `apex-gp.glb` already uses uint16 for some primitives; splitting
   large primitives at 65,535 vertices allows uint16 throughout (752 KB →
   about 0.58 MB, −22 %).
3. **`EXT_meshopt_compression`.** Apply after quantisation. This is a
   lossy-for-float, small-error codec designed for GPU buffers (vertex and
   index streams). Three.js supports it through `MeshoptDecoder` (a small
   decoder module shipped with Three.js examples, about 20–30 KB after
   gzip). Typical results on quantised car meshes are 45–60 % of the
   quantised raw size. Draco is the alternative, but its decoder is larger;
   meshopt is the better fit here.
4. **Do not** weld vertices in `apex-gp.glb` or `vortex-fw.glb`: their
   per-face normals produce the intended faceted look. Welding would smooth
   the shading and change the cars' identity.
5. **Do not** re-export or simplify the small cars. They are already small
   and gzip to about 70 KB each.
6. Livery textures are already small PNGs (17–73 KB). Converting them to
   WebP/KTX2 would save at most about 0.15–0.25 MB across all four big cars
   and adds a decoder; not worth it before geometry.

Rough per-model estimates (to be confirmed by a trial export and screenshot
comparison, not guaranteed):

| Model | Current | After quantisation (est.) | After quantisation + meshopt (est.) |
| --- | ---: | ---: | ---: |
| `apex-gp.glb` | 7.73 MB | 2.9–3.5 MB | 1.5–2.2 MB |
| `s-tier-gt.glb` | 2.74 MB | 1.1–1.4 MB | 0.70–0.90 MB |
| `a-tier-gt.glb` | 2.61 MB | 1.0–1.3 MB | 0.65–0.85 MB |
| `vortex-fw.glb` | 2.56 MB | 1.0–1.2 MB | 0.55–0.75 MB |
| 7 small cars (2.47 MB total) | 0.33–0.37 MB each | 0.17–0.22 MB each (1.2–1.5 MB) | 0.10–0.14 MB each (0.7–1.0 MB) |
| **Models total** | **18.11 MB** | **7.2–8.7 MB** | **4.1–5.7 MB** |

Visual trade-off: 16-bit positions give sub-millimetre rounding on a car-sized
bounding box (invisible); int8 normals can show slight banding on glossy
clearcoat highlights, so int16 normals are the safer choice (adds up to
~0.5 MB on `apex-gp.glb`). Meshopt only rounds the same quantised values, so
its error equals the quantisation error. Required test: before/after
screenshots in the garage and in race at chase, far-chase and hood cameras,
including clearcoat and reflections, using the existing `review/` renders as
the reference.

---

## 5. Texture audit

There are **no standalone texture files** in the package. All textures are
either embedded PNGs inside the GLBs or generated at run time on canvas.

### 5.1 Embedded vehicle textures (26 PNGs, 535,982 B = 2.3 % of the package)

| Where | Texture | Resolution | Size | Comment |
| --- | --- | --- | ---: | --- |
| `a-tier-gt.glb` | Livery left / right / top / front / rear | 2048×512, 2048×512, 2048×960, 1024×520, 1024×520 | 51.6 / 51.2 / 69.1 / 20.0 / 17.9 KB | Already PNG-compressed; 210 KB total |
| `s-tier-gt.glb` | Same five livery maps | Same sizes | 52.0 / 52.9 / 73.2 / 19.9 / 17.3 KB | 215 KB total |
| `vortex-fw.glb` | Decal / number texture | 1024×512 | 21.5 KB | One image |
| `apex-gp.glb` | Decal / number texture | 512×512 | 13.0 KB | One image |
| `kestrel-07`, `kestrel-enduro`, `talon-gt`, `talon-r`, `vesper-gt` | `palette`, `palette_orm` | 4096×128 each | 7.5–7.9 KB each (two per car) | Long thin palette strips (flat colours); tiny compressed size |
| `s-tier-endurance.glb`, `f2.glb` | `palette`, `palette_orm` | 512×16 each | 0.2–0.4 KB | Nearly empty colour tables |

Assessment:

- **Oversized textures:** the 4096×128 palette strips are "wide" but hold
  flat colour ramps and cost only 15 KB per car. Reducing them to 512×16
  (as the S-tier endurance and F2 cars already use) would save about 60 KB
  total across five cars and risks visible colour change. Not a priority.
- **Unnecessary resolution:** none of the embedded textures is heavy. A
  2048×960 livery at 73 KB is efficient. Changing it to lossy WebP/KTX2
  would save an estimated 30–50 % of 0.43 MB ≈ 0.15–0.20 MB in total.
- **Duplicate textures:** none across cars. The five livery images per GT
  car each cover a different part of the car. The PNG source files in
  `scripts/gt-livery/aurelia` and `scripts/gt-livery/sovereign` duplicate
  the same images in the repo (about 0.26 MB), not in the package.
- **Loaded but never displayed:** the GLB loader loads all embedded images
  of a model when the model loads. Since liveries are applied through the
  material system, all 26 images are used by their materials. No unused
  texture was found.
- **Format efficiency:** PNG is fine at these sizes. KTX2 (GPU-compressed)
  would reduce VRAM, not package size (it is often larger at these
  resolutions) and adds a decoder; not recommended.

### 5.2 Run-time generated textures (0 bytes in package, memory/CPU cost only)

`src/game/textures.ts` and `src/game/environments/` draw canvas textures at
load time: barrier atlas 4096×128, gantry 2048×160, crowd 1024×512, carbon
512×512, plus grass, kerb, checker and roundel textures (512–1024 px).
`Track.ts` builds circuit meshes from code. These cost JS bytes (26.8 KB +
77.8 KB + 96.3 KB source, minified inside the 1.6 MB JS total) and runtime
memory, but **0 bytes of downloadable art**. No optimisation can reduce
package size here; a memory review would be a separate performance task.

**Texture savings estimate (Balanced):** ≤ 0.25 MB from format changes, not
worth doing alone. **Aggressive:** 0.2–0.4 MB if liveries are moved to WebP
and palette strips are shrunk.

---

## 6. Track and environment audit

The game has five environments/circuits: Coastal Highway, Neon City, Desert
Run, Mountain Pass and Tropical Circuit (list in
`src/game/environments/configs.ts`; builders in `EnvironmentBuilder.ts`,
`components.ts`, `tunnels.ts`, `textures.ts`, 96.3 KB of source together).
All are built procedurally at run time from code and shared building blocks
(`components.ts`, `textures.ts`). Weather (clear/rain, `RainSystem.ts`) and
time of day are shader/lighting settings.

Findings:

- **No track, scenery or vegetation files to compress or remove.** 0 asset
  bytes; every environment is inside the 1.6 MB JavaScript.
- **Shared resources are already used:** scenery pieces, canvas textures and
  materials come from shared builders in `components.ts` and `textures.ts`;
  textures are created once per name and reused (carbon, grass, kerb,
  checker, barrier, crowd, gantry, roundel). There are no per-track asset
  downloads to split.
- **Track-specific loading is not applicable:** there is nothing track-sized
  to load or unload (no per-circuit mesh or texture files). Splitting the
  scene-generation code per environment would save no download bytes and
  would complicate the loading system. Keep the current architecture.
- **Performance note (not size):** repeated scenery is already built from
  shared geometry/materials; merged and instanced meshes are used by the
  environment builders. No change recommended by this size audit.
- **Possible future (not recommended now):** nothing in this area reduces
  the 22.97 MB package. The only track-related size is JS code, where the
  environment builders are a small part of the 1.6 MB JS total.

---

## 7. Audio audit

- **Audio files in the package: 0.** No `.mp3`, `.ogg`, `.wav`, `.m4a`,
  `.flac` or `.aac` files exist anywhere in the repository or `dist-cg/`.
- **All sound is synthesised at run time** with Web Audio:
  `src/game/audio/` (124.4 KB of TypeScript source: engine, tyre/drive,
  ambience, UI cues, `AudioManager`). The engine sound is generated by
  oscillators/noise inside `EngineAudio.ts`; the player settings control
  mute and volume. This code is part of the 1.6 MB JS bundle.
- **Music: none.** There is no music feature and no music file.
- `src/audio-demo.ts` (21.1 KB) is a development test bench and is not in
  the production chunks.
- **Uncompressed/oversized/duplicate/unused audio:** none exist. There is
  nothing to compress, and nothing that risks engine-sound quality.
- **Suitable formats if audio files are ever added:** OGG Vorbis or Opus for
  music/ambience and short MP3/OGG for effects, with the existing Web Audio
  synthesis kept for engine and tyre sounds because it reacts to RPM and
  throttle in real time. No action now.

**Audio savings estimate: 0 MB** in every scenario. Engine sound quality is
untouched because no audio asset is changed.

---

## 8. Progressive loading audit

Current design (after the 26 December remediation):

| Stage | What downloads | Size (measured or from files) |
| --- | --- | --- |
| HTML and boot | `index.html`, CSS 26.6 KB gz, entry JS 20.1 KB gz, modulepreloaded menu chunks: Three.js 3 chunks 169 KB gz, `garage` 53.8 KB gz, `save` 23.8 KB gz, `online` 3.8 KB gz, `TimeTrialOnline` 7.3 KB gz, `requirements` 1.7 KB gz; favicon/icons | About 0.32 MB compressed code |
| Before the main menu | The selected car model only (`kestrel-07.glb`, 363 KB, raw) | **0.68 MB total, 678,123 B** (measured, CDN-like gzip) |
| 1.5 s after menu, background | The other 10 models in order: 6 small cars (~0.36 MB each), then `vortex-fw` 2.56 MB, `s-tier-gt` 2.74 MB, `a-tier-gt` 2.61 MB, `apex-gp` 7.73 MB | 17.75 MB in background (not blocking) |
| At race launch (click → racing) | `Game` chunk 63 KB gz, Rapier JS chunks 52 KB gz, Rapier WASM 1.17 MB gz, `records`/`ResultsOverlay` small; only the models the race needs (player car, AI rival cars from the same class/tier cycle, Time Trial car and rival ghost car). Background model queue pauses at the click and resumes on error; race start measured 1.99 MB on a new save | **1.99 MB total (1,994,622 B)** at race start; 1.48 s menu-only time at 10 Mbps, 3.54 s race start |
| During gameplay | No model loading until the player opens the garage or switches to a car whose model is not yet ready; then that single GLB loads on demand and shows the preview loading notice | One GLB per new car |
| Career / Time Trial screens | Small chunks on first open: `CareerScreen` 6.2 KB gz, `TimeTrialScreen` 5.6 KB gz, results 6.0 KB gz | < 20 KB |

Answers to the audit questions:

- **Are all vehicle models unnecessarily included in the initial download?**
  No. Only the selected car (Kestrel 07, 0.36 MB) is awaited before the menu,
  and only cars used by the race are awaited before racing. The other 10
  models are fetched in the background after 1.5 s and pause during a race
  launch. The package still *contains* all 11 models (a zip upload cannot
  exclude them), so they count toward total package size, but not toward the
  initial download.
- **Can track-specific assets be loaded when needed?** There are no
  track-specific asset files; the tracks are code, and the code is already
  in small chunks. Nothing would be gained.
- **Is the architecture worth changing?** No. The current split (menu core
  0.68 MB, race start 1.99 MB) is the right shape and already measured inside
  the loading targets. Keep it. If the GLB optimisation in section 9 is done,
  each model's weight and the total package fall automatically, with no
  change to the loading design. One small improvement is possible later, not
  required: start the first big car later in the background order, so a
  slow connection does not spend bandwidth on `apex-gp.glb` while a new
  player is still in the first laps. This is a code-order change only, not
  needed now.

---

## 9. CrazyGames size comparison

Measured against the limits listed in the task and the 26 December
CrazyGames compliance audit (`docs/CRAZYGAMES-BASIC-LAUNCH-COMPLIANCE-REPORT.md`,
sections 2 and 6).

| Limit | Value | APEX RUSH `dist-cg/` | Result | Note |
| --- | ---: | ---: | --- | --- |
| Maximum total size with SDK | 250 MB | 22.97 MB | **PASS** | 9 % of the limit |
| Maximum total size without SDK | 50 MB | 22.97 MB | **PASS** | 46 % of the limit |
| Maximum initial download with SDK | 50 MB | 1.99 MB measured to race start | **PASS** | 4 % of the limit |
| Mobile homepage eligibility: initial download | 20 MB | 1.99 MB measured (with SDK events) / 22.97 MB total (without SDK) | **PASS with SDK measurement; NOT MET without SDK** | See explanation below |
| Maximum file count | 1,500 | 36 files | **PASS** | 2.4 % of the limit |

**What the SDK changes in the size assessment:**

- Without the CrazyGames SDK, CrazyGames has no `loadingStart`/`gameplayStart`
  signal from the game. The audit's reading of the portal documentation is
  that the **whole package size** is then treated as the initial download
  (26.0 MB in the audit, 22.97 MB now). Against 50 MB that still passes;
  against the 20 MB mobile-homepage line it does not.
- With the SDK, the initial download is measured from the first load to the
  first `gameplayStart` call. APEX RUSH reaches gameplay with 1.99 MB, so the
  50 MB limit and the 20 MB mobile-homepage line are both met.
- The SDK does **not** change the total-size limits: the uploaded package is
  still 22.97 MB (250 MB limit with SDK, 50 MB limit without).
- The SDK is optional for Basic Launch and is not integrated today. The
  22.97 MB package is therefore compliant for Basic Launch **without any
  further reduction**. To reach the optional 20 MB mobile-homepage
  eligibility without SDK work, reduce the package below 20 MB with the
  Balanced model optimisation (estimate 9.0–10.6 MB).

Confirm the current wording on
https://docs.crazygames.com/requirements/technical/ and
https://docs.crazygames.com/resources/basic-launch-metrics/ before
submission; the portal rules can change.

---

## 10. Savings estimate and scenarios

All numbers are **estimates**, not guaranteed results. Package estimates
start from 22.97 MB (`dist-cg/`). Model estimates are derived from the actual
attribute byte counts in section 4 and typical meshopt results; a trial
export and before/after screenshots are required to confirm them.

### A. Safe optimisation — no visible change; compression/removal of unused assets only

| Item | Change | Package saving |
| --- | --- | ---: |
| `icons.svg` | Remove from `public/` (not referenced) | 0.005 MB |
| Unused source GLBs | Already removed from `public/` on 26 Dec | 0 (2.9 MB already out) |
| Transport gzip/Brotli | Configure the host/CDN to gzip GLB and WASM (the live server currently sends GLB raw) | 0 package MB; about 13 MB less transfer at race/first load |
| Repository housekeeping (not package) | Remove stale `freebuff-sites-build/` 26.16 MB; keep one screenshot set 22.89 MB; move `.cloud-attachments/` zips out of the repo 17.53 MB; remove `.wrangler/` state 3.52 MB; archive `source-models/` 3.02 MB | 0 package MB; **−73.1 MB repo** (estimate); `git gc` could also pack `.git` (not measured, not run) |
| **Scenario A total** | | **Game: 22.97 → ≈ 22.96 MB (saving ≈ 0.005 MB). Repo: −73 MB of non-shipped files.** |

Trade-offs: none to the game. The honest conclusion is that safe
"compression and removal" cannot shrink the game meaningfully: there are no
unused large assets in the package and no audio/texture files to compress.
The 18 MB of models needs format-level work (scenario B) to move.

### B. Balanced optimisation — recommended if below 20 MB is wanted

| Item | Change | Estimated models / package |
| --- | --- | --- |
| Model quantisation (`KHR_mesh_quantization`) | int16 positions, int16 normals, int16 UVs, uint16 indices where possible; applied by new export passes in the existing model build scripts | Models ≈ 7.2–8.7 MB; **package ≈ 12.1–13.6 MB** |
| Model quantisation + meshopt (`EXT_meshopt_compression`) | Same plus meshopt buffer compression; ship the small Three.js `MeshoptDecoder` (~20–30 KB gz) | Models ≈ 4.1–5.7 MB; **package ≈ 9.0–10.6 MB** |
| Texture conversion (optional) | Liveries PNG → WebP; shrink 4096×128 palette strips only if colours stay identical | −0.1 to −0.3 MB |
| `icons.svg` | Remove | −0.005 MB |
| Loading architecture | Keep as is; needs no change | — |

- **Current package:** 22.97 MB.
- **Expected package after Balanced:** **≈ 9.0–10.6 MB** with meshopt
  (≈ 12.1–13.6 MB with quantisation only).
- **Estimated saving:** **≈ 12.4–14.0 MB (54–61 %)** with meshopt;
  ≈ 9.4–10.9 MB (41–47 %) with quantisation only.
- **Result:** below 20 MB total without the SDK → mobile-homepage size
  eligibility is met by size; initial download falls to ≈ 1.5–1.7 MB (Kestrel
  model 0.36 → ≈ 0.15 MB; WASM unchanged).
- **Trade-offs:** 16-bit positions are sub-millimetre on these models
  (invisible). Normals: int8 risks slight banding on glossy clearcoat
  highlights — prefer int16 normals (costs up to ~0.5 MB more on
  `apex-gp.glb`). Meshopt adds a decoder payload and a few milliseconds of
  decode time per model at load. All model geometry, silhouettes, materials
  and liveries stay the same. Required verification: side-by-side screenshots
  in garage (all 11 cars), chase/far-chase/hood cameras, day and night/rain,
  and a run of the existing model-loading and browser checks. The model
  build scripts (`scripts/buildGtModels.ts`, `scripts/buildOpenWheelModels.ts`,
  `scripts/convertFormula2Car.ts`) must produce the compressed output so a
  rebuild does not undo the saving.

### C. Aggressive optimisation — maximum reduction while keeping the look

| Item | Change | Estimated package |
| --- | --- | --- |
| All of Balanced, with int8 octahedral normals and stronger meshopt settings | Re-encode the four big models at lower vertex precision; keep per-face shading | Models ≈ 3.2–4.2 MB |
| Small cars | Quantise + meshopt (already included above) | included |
| Livery textures | WebP/JPEG-quality 90 where no alpha is needed; drop nothing | −0.2 to −0.4 MB |
| AI rivals | Optional lower-detail rival model copies (not recommended: changes what players see) | not counted |
| Scenery LODs | Not applicable: scenery has no texture/model files to swap (procedural code) | 0 |
| WASM 3.08 MB | No safe reduction; changing the physics library is out of scope and risky | 0 |
| JS 1.60 MB | Already minified and split; small possible gains only from removing dev-only deep-link code (not recommended) | 0–0.1 MB |
| **Scenario C total** | | **≈ 8.3–9.2 MB (saving ≈ 13.8–14.7 MB, 60–64 %)** |

- **Expected package after Aggressive:** **≈ 8.3–9.2 MB**; floor is about
  8 MB because WASM (3.08 MB) + JS (1.60 MB) + CSS (0.15 MB) + HTML/SVG
  (0.03 MB) = 4.86 MB stay.
- **Trade-offs:** int8 normals can visibly change specular highlights on
  clearcoat paint; strength of compression affects decode time (still small);
  more testing needed (lighting, reflections, rain/night). Textures and
  liveries must keep clean edges and readable numbers. This scenario is not
  needed for any CrazyGames Basic Launch limit; it is only for the smallest
  possible package and fastest first load.

### 10.1 Scenario summary

| Scenario | Current package | Expected package | Estimated saving | Main trade-off |
| --- | ---: | ---: | ---: | --- |
| A. Safe | 22.97 MB | ≈ 22.96 MB | ≈ 0.005 MB (game); ≈ 73 MB in the repo folder by removing non-shipped duplicates | None to the game; no meaningful package reduction |
| B. Balanced | 22.97 MB | ≈ 9.0–10.6 MB (meshopt) / 12.1–13.6 MB (quantisation only) | ≈ 12.4–14.0 MB (meshopt) | int16 quantisation rounding; small decoder; needs visual verification |
| C. Aggressive | 22.97 MB | ≈ 8.3–9.2 MB | ≈ 13.8–14.7 MB | int8 normals may change gloss/highlights; more testing |

All three keep the current loading architecture, all 11 vehicles, all 5
circuits, all environments and the synthesised audio. No model replacement is
recommended.

---

## 11. Main causes of excessive size

1. **Measured confusion, not excess game size.** 605.68 MB of the 628.66 MB
   folder is not in the game: `node_modules` 348.03 MB, `.git` 91.74 MB,
   docs/review/screenshots/old build/source archives 147.76 MB, `public/`
   model sources 18.14 MB. The old `freebuff-sites-build/` copy alone is
   26.16 MB and still contains a removed 2.13 MB model.
2. **Vehicle models are 78.84 % of the real package (18.11 MB of 22.97 MB).**
3. **Four GLB files are 68.1 % of the package:** `apex-gp.glb` 7.73 MB (33.6 %
   alone), `s-tier-gt.glb` 2.74 MB, `a-tier-gt.glb` 2.61 MB, `vortex-fw.glb`
   2.56 MB. All 7 other cars together are 2.47 MB.
4. **Root cause inside the big GLBs is uncompressed float32 geometry with
   unshared vertices**, not textures (all 26 embedded PNGs together are only
   0.54 MB) and not polygon count alone. `apex-gp.glb` and `vortex-fw.glb`
   carry 3 vertices per triangle (288,747 and 82,692 vertices); `s-tier-gt`
   and `a-tier-gt` use float32 and uint32 indices. Total geometry is
   17.58 MB of the 18.11 MB model bytes.
5. **Rapier WASM is 3.08 MB (13.4 %)** — reasonable for a physics engine,
   compresses to 1.17 MB in transport, and has no safe package-level
   reduction.
6. **JavaScript + CSS is only 1.75 MB raw (0.44 MB gzip)** including
   Three.js, Rapier JS, menus, all tracks, environments, effects and audio
   synthesis. It is not a size problem.
7. **No texture, audio, music or environment asset files exist to trim.**
   Textures, tracks, scenery and audio are created by code at run time; that
   is why the package is "only" 23 MB instead of hundreds of megabytes.

---

## 12. Recommended optimisation order

1. **Do nothing to the game before the CrazyGames submission.** `dist-cg/`
   (22.97 MB, 36 files) already passes every CrazyGames size limit that
   applies to Basic Launch. Upload only that folder/zip. Do not treat the
   608 MB repository as the upload.
2. **If the optional ≤ 20 MB total (mobile-homepage eligibility without SDK)
   is wanted:** do the **Balanced** model optimisation, in this order:
   a. `apex-gp.glb` first (largest single win: 7.73 → est. 1.5–2.2 MB).
   b. `s-tier-gt.glb`, `a-tier-gt.glb`, `vortex-fw.glb` (est. 0.55–0.9 MB
      each).
   c. The seven small cars last (est. 2.47 → 0.7–1.0 MB total).
   d. Change the existing build scripts (`buildOpenWheelModels.ts`,
      `buildGtModels.ts`, `convertFormula2Car.ts`) so the compressed models
      are reproducible; add the Three.js `MeshoptDecoder` for `EXT_meshopt_compression`.
   e. Verify with before/after screenshots in the garage and all cameras, and
      re-run the loading and browser checks. Compare against the `review/`
      renders. Measure the final package, menu bytes and race-start bytes.
3. **Housekeeping outside the package (safe, no game effect), if desired:**
   regenerate or remove `freebuff-sites-build/`; keep one screenshot set
   (save 22.89 MB); move `.cloud-attachments/` source ZIPs and
   `source-models/` to an archive outside the repo (save 20.55 MB); let
   `.wrangler/` state be recreated on demand; remove unused `icons.svg`;
   optionally run `git gc` to pack loose Git objects (measure before/after).
   These reduce the working folder by roughly 70+ MB and stop the "608 MB"
   confusion, but change no game bytes.
4. **Optional later:** texture conversion (≤ 0.3 MB), host-level gzip/Brotli
   for GLB, early background-order tweak for big cars. Not needed for
   compliance.
5. **Do not:** replace or re-export vehicle models by hand, weld the
   flat-shaded open-wheel vertices, change engine/audio synthesis, delete
   tracks or environments, replace Rapier, or remove the existing progressive
   loading.

---

## 13. CrazyGames compliance assessment (size only)

| Requirement | Limit | Current | Status |
| --- | ---: | ---: | --- |
| Total size, SDK integrated | 250 MB | 22.97 MB | **PASS** |
| Total size, no SDK | 50 MB | 22.97 MB | **PASS** |
| Initial download, SDK integrated | 50 MB | 1.99 MB (lab measurement to racing) | **PASS** |
| Initial download, mobile homepage eligibility | 20 MB | 1.99 MB with SDK measurement; 22.97 MB total without SDK | **PASS with SDK measurement; NOT MET without SDK** (optional eligibility, not a Basic Launch blocker) |
| File count | 1,500 | 36 | **PASS** |

Size is **not a blocker** for the CrazyGames Basic Launch submission of
`dist-cg/`. After the Balanced optimisation the package would also meet the
20 MB total line without the SDK (estimated 9.0–10.6 MB). The remaining
non-size blockers from the compliance remediation report still apply: covers
and preview videos, model licence confirmation, and manual Preview-tool and
real-device checks.

No files were modified, deleted, compressed or replaced by this audit. Only
this report was added.
