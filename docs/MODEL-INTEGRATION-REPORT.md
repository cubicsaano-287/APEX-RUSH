# APEX RUSH — Vehicle Model Integration Report (25 December 2026)

Status: Part 1 documented below (S-tier Open Wheel, APEX GP). **See the addendum at the end**:
Kestrel 07 (D-tier Starter GT) and Talon R (B-tier Endurance) now use the supplied
`B-tier-gt.glb` and `S-tier-endurance.glb` (confirmed by the project owner).
The two archives named in the first prompt were **not supplied**. Nothing is committed or pushed.

---

## 1. Supplied archives and what was used

| Prompt model | Archive named in the prompt | Present? | Result |
|---|---|---|---|
| MODEL 3 — S-tier Open Wheel | `formula 2 car.zip` | Yes (attached as `0134ce1d…82369.zip`, 10.8 MB) | Integrated as APEX GP (`s-open-wheel.glb`) |
| MODEL 1 — B-tier Endurance | `orange white open cockpit track car design 1 3d print model.zip` | **No** | Not started — archive missing |
| MODEL 2 — D-tier Starter GT | `dark gray wide body touring race coupe design 1 3d print mod.zip` | **No** | Not started — archive missing |

Searched the workspace (including `.cloud-attachments`) for the two missing archives / matching file names: no match.
The only other archives present are the older ones already used in earlier work (`formula car models.zip`, `car models.zip`); they were not reused for these two models.

### Formula 2 archive contents (6 files)
| File | Size | Decision |
|---|---|---|
| `Formula 2 Car High Poly.obj` | 6.8 MB | **Used** — complete geometry, material groups, split wheel objects |
| `Formula 2 Car High Poly.mtl` | 2.6 KB | **Used** — 14 material names/colours |
| `Formula 2 Car High Poly.fbx` | 2.8 MB | Excluded — duplicate of the OBJ |
| `Formula 2 Car High Poly.stl` | 4.8 MB | Excluded — geometry only, no materials |
| `Formula 2 Car High Poly.blend` | 7.8 MB | Excluded — Blender source |
| `Formula 2 Car High Poly.blend1` | 7.8 MB | Excluded — Blender backup |

No texture files exist in the archive. The model uses material colours only.

### Format choice
The archive had no GLB. The OBJ was chosen as the best source: plain float geometry with
normals, separate wheel objects and named materials. It was converted to one GLB with the
game's existing material conventions. A repeatable converter is kept in
`scripts/convertFormula2Car.ts`.

## 2. Final asset locations

| Asset | Path | Size | Tris |
|---|---|---|---|
| APEX GP model (new) | `public/models/formula/s-open-wheel.glb` | 2.13 MB | 96,243 |
| Converter (tooling, not shipped) | `scripts/convertFormula2Car.ts` | — | — |
| Source & licence notes | `public/models/formula/CREDITS.txt` | — | — |

Removed: `public/models/formula/f1.glb` (the previous APEX GP model; 1.38 MB). It is no
longer referenced and was deleted from the build. The archive itself stays in
`.cloud-attachments/` outside `public/`.

Other open-wheel models are untouched: `f2.glb` (APEX FW), `f3.glb` (VORTEX FW).

## 3. Integration

- `src/game/vehicle/ImportedCar.ts`: new imported model id `sow` → `/models/formula/s-open-wheel.glb`;
  `'apex-gp': 'sow'` replaces `'apex-gp': 'f1'`. The old `f1` config, id and file are removed.
  - Wheels: `wheel_0`..`wheel_3` (FL, FR, RL, RR), split from the two axle objects by connected
    component and placed by the physics corner (front z > 0, left x < 0).
  - Paint: `Body` follows the garage paint. Rims: `Rims` follows the garage wheel style.
    Brake light: `Brakelamp`, `Brakelamp_Glass` (driven by braking).
  - AI merged geometry skips small detail materials: Seat, Mirror, Exhaust, Caliper,
    Caliper_2, Caliper_3, Brakelamp_Glass.
  - No changes to `models.ts`, physics, vehicle definitions, prices, IDs, upgrades or save data.

### Conversion steps
1. Parse OBJ vertices, normals, faces and `usemtl` groups; fan-triangulate n-gon faces.
2. Remap Blender axes to game axes: `glb = (-z, y, x)` (rotation only, so winding is kept):
   front of the car is +Z, up is +Y, width is X.
3. Split the two wheel objects into four wheels by connected component.
4. Bake wheel geometry around each wheel centre; body stays in car coordinates. The game
   then warp-maps track width, wheelbase, ground line and overhang scale onto the unchanged
   Rapier wheel layout (`CAR.wheels`), exactly as for the other imported cars.
5. Map the 14 MTL materials to PBR: paint, carbon front wing, dark aero/suspension, matte
   seat, metal exhaust, chrome mirror, red/yellow calipers, rubber tyres, rim material,
   red emissive brake light. Values were tuned so the paint and dark parts match the existing
   cars under the showroom lighting (the old MTL colours are flat grey placeholders).

### Model geometry result
- Wheel centres (GLB): front ±1.392 / 0.587 / +2.473, rear ±1.392 / 0.587 / −3.099; wheel radius 0.598.
- After the game's warp: car length ≈ 4.43 m, width ≈ 1.90 m, height ≈ 1.10 m; wheel radius
  0.33 m = the physics radius; ground line = the physics ground line.
- Front wing, nose, halo, cockpit, roll hoop, shark fin, sidepods, radiator inlets, exposed
  suspension arms, rear wing and diffuser are all present; the halo/roll hoop is the highest
  point and the rear wing sits low behind the gearbox as authored by the model.
- No visual difference was needed to the existing steering/spin code: the wheel nodes run
  through the same hub (steer) and spin groups as every imported model.

## 4. Testing results

All checks were done on the Vite dev server with a seeded save that owns all vehicles and
selects APEX GP. Headless Chrome with SwiftShader; console errors were collected.

| Check | Result |
|---|---|
| `npm run typecheck` | Pass |
| `bun src/dev/selfcheck.ts` | 656 checks pass |
| `npm run build` | Pass; `dist/models/formula/` contains `s-open-wheel.glb` and no `f1.glb` |
| APEX GP loads in the garage (imported template) | Pass — model visible, no fallback to generated body |
| Garage: orientation front/rear correct; scale vs tyres correct; ground clearance correct | Pass — screenshots 01–05 |
| Garage: paint customisation (CRIMSON) recolours body only | Pass — screenshot 06 |
| Garage: wheel style change (FORGED CARBON) recolours rims | Pass — screenshot 06 |
| Time Trial vehicle selection shows APEX GP as selected and launches it | Pass — screenshot 15, start title "APEX GP · 3 LAPS" |
| Race: model loads in the race scene; chase camera behind the car | Pass — screenshots 07, 10 |
| Race: acceleration, steering, braking, brake light, wheels follow the car | Pass — screenshots 08, 09, 16, 17 |
| Race: far chase and hood (cockpit/bumper) cameras | Pass — screenshots 10, 11 |
| Night lighting (headlights and tail light) | Pass — screenshots 12, 13 |
| Rain lighting / materials | Pass — screenshot 14 |
| Console errors during all runs | 0 |

Upgrade screen: not separately photographed; the showroom model is the same CarShowroom
instance on all garage tabs, so the car remains visible there (the tab only swaps the side
panel). AI races: not driven; the merged AI geometry for this model is built at preload
without errors (the preload log and console stay clean), but no AI race with this car was
watched. Physics values are unchanged (no physics files edited).

### Testing caveat
The test save owns all vehicles so the car can be selected on a fresh profile. On the dev
server without the online API, the Season 1 online panel shows a dev-only "Unauthorized"
badge in the bottom-left corner of the full-page screenshots; it is unrelated to the model.

## 5. Screenshots

Before (previous APEX GP model, from git HEAD): `review/gallery-apex-gp/apex-gp-07-race-chase.jpg`
and the other old files in that folder were replaced. Copies of the before files are in
`/tmp/apex-models/before/` (temporary).

After (in `review/gallery-apex-gp/`):
- `apex-gp-01-garage-side.jpg` — garage, side
- `apex-gp-02-garage-front34.jpg` — garage, front three-quarter
- `apex-gp-03-garage-rear34.jpg` — garage, rear three-quarter (shark fin, rear wing)
- `apex-gp-04-garage-rear.jpg` — garage, rear
- `apex-gp-05-garage-front34-left.jpg` — garage, front three-quarter (left)
- `apex-gp-06-custom-crimson.jpg` — customised: CRIMSON paint + FORGED CARBON rims
- `apex-gp-07-race-chase.jpg` — Time Trial start, chase camera
- `apex-gp-08-race-speed.jpg` — accelerating
- `apex-gp-09-race-steer.jpg` — steering under power
- `apex-gp-10-race-far-chase.jpg` — far chase camera
- `apex-gp-11-race-hood.jpg` — hood camera (nose and front suspension visible)
- `apex-gp-12-race-night-chase.jpg`, `apex-gp-13-race-night-hood.jpg` — night
- `apex-gp-14-race-rain-chase.jpg` — rain
- `apex-gp-15-tt-setup.jpg` — Time Trial vehicle selection with APEX GP selected
- `apex-gp-16-steer-closeup.jpg` — close crop: front wheels turned while steering
- `apex-gp-17-brake-light-closeup.jpg` — close crop: brake light lit under braking

## 6. Performance impact

| Metric | Previous APEX GP (`f1.glb`) | New APEX GP (`s-open-wheel.glb`) |
|---|---|---|
| GLB size | 1.38 MB | 2.13 MB (+0.75 MB) |
| Triangles | 46,816 | 96,243 (+49,427) |
| Materials | 24 | 14 |
| Local load + prepare in dev | — | 52–69 ms for the GLB; all 7 models load in parallel at menu boot |

- 23,360 of the 96,243 triangles are the four wheels (5,840 each); the body is 72,883.
- AI (merged) geometry drops the interior, mirrors, exhaust, calipers and brake-lens parts
  (about 6,600 triangles), giving roughly 89,700 triangles per opponent.
- Draw calls are unchanged: one merged mesh per material for the body, two per wheel.
- No physics loop changes, so racing behaviour is unchanged.
- A trustworthy FPS comparison was not possible: the headless test browser renders in
  software at about 1 FPS, so the numbers say nothing about a real GPU. The extra geometry
  is about the double of the old car; owners on weak integrated GPUs should watch open-wheel
  races with a full grid. If needed, the converter can be extended to decimate the model.

## 7. Remaining problems / next steps

1. **B-tier Endurance (TALON R) and D-tier Starter GT (KESTREL 07) are not integrated.**
   Both still use their existing generated bodies (unchanged). Send the two archives named in
   the prompt and the same work can be done: convert to GLB, map to `talon-r` and `kestrel-07`
   in `ImportedCar.ts`, test and capture screenshots. No changes were made to them.
2. **Licence**: the Formula 2 archive carries no author or licence metadata. The project owner
   must confirm the licence before commercial distribution. Recorded in `CREDITS.txt`.
3. **No textures exist** for this model, so materials are flat-colour PBR (no livery decals,
   no number roundel). Imported models in this game do not get roundels; adding a racing
   number would need a livery pass and is outside this task.
4. The model's rear wing sits lower than on the old APEX GP car (that is how the model is
   authored); wing position was not altered.
5. The model's wheel geometry is included as supplied (high-poly); no decimation was applied.
6. Nothing is committed or pushed.

---

# Addendum (25 December 2026): Kestrel 07 and Talon R now use the supplied models

The project owner confirmed the two remaining vehicles to change:

| Vehicle | Tier / class | Source archive member | Output |
|---|---|---|---|
| KESTREL 07 (`kestrel-07`) | D — Starter GT | `car models/B-tier-gt.glb` (from `car models.zip`) | `public/models/cars/kestrel-07.glb` |
| TALON R (`talon-r`) | B — Endurance | `car models/S-tier-endurance.glb` (from `car models.zip`) | `public/models/cars/talon-r.glb` |

The two archives named in the first prompt (`orange white open cockpit track car...zip`,
`dark gray wide body touring race coupe...zip`) are still not on this computer. The models
above are the ones chosen for these two vehicles.

## What was built

`scripts/buildDerivedModels.ts` reads the supplied GLBs and writes one derived GLB per
vehicle. Geometry, node names (`wheel_0..3`, `steer_0/1`, body parts) and UV layout are
the supplied ones; nothing is moved, added or removed in the geometry.

- **Colour strip** (palette texture, 4096x128, 8x the supplied 512x16): own scheme per car.
  - Kestrel 07: garage paint body (default green), cream stripes and door plates, carbon
    aero, bronze accents, dark tinted glass.
  - Talon R: garage paint body (default crimson), carbon rear wing and floor, cream rear
    wing endplates, gold front lip / mirrors / sill plates, gold wing pylons, dark red tail
    light bar.
- **ORM strip** (roughness/metalness): gloss metallic paint, satin carbon, metallic rims,
  smooth glass. This removes the chalky look of the raw supply in the bright showroom.
- **Racing numbers**: the two supplied GLBs have blank number plates. The script draws
  "07" (Kestrel) and "62" (Talon R) into an unused part of the strip and remaps the door
  plate UVs (Kestrel) / rear wing endplate outer-face UVs (Talon R) onto that block. The
  left-side mapping is mirrored so the digits read correctly from outside on both sides.

## Integration (`src/game/vehicle/ImportedCar.ts`)

- New imported model ids `k07` and `tr`; `'kestrel-07': 'k07'`, `'talon-r': 'tr'` in
  `VEHICLE_IMPORTED_MODEL`. Both are palette-texture models, so the existing palette path
  is used with these settings:
  - Kestrel 07: paint swatches 80-95, 128-159, 208-223; rim swatches 16-31, 48-63.
  - Talon R: paint swatches 80-111, 128-159, 192-239; rim swatches 16-47.
  - Default paint and wheels come from the vehicle definitions (unchanged).
- Palette code now scales swatch ranges by `textureWidth / 512`, so palette strips larger
  than the original 512 pixels (the new 4096-pixel strips) recolour the whole swatch. The
  existing 512-pixel models are unchanged (factor 1).
- No change to physics, vehicle IDs, prices, upgrades, stats, saves or other vehicles.
  Talon GT (`b-tier-gt.glb`) and Sovereign 24 (`s-tier-endurance.glb`) still use their
  supplied files untouched.

## Checks

| Check | Result |
|---|---|
| `npm run typecheck` | pass |
| `bun src/dev/selfcheck.ts` | pass (656 checks) |
| `npm run build` | pass; `dist/models/cars/` has `kestrel-07.glb` (363 KB) and `talon-r.glb` (362 KB) |
| Garage (both cars, 5 angles, 0 console errors) | pass — paint, numbers, glass, rims and lamps render |
| Customise (CRIMSON paint + FORGED rims) | pass — body repaints, numbers stay, rims recolour |
| Time Trial selection | shows "KESTREL 07 · 3 LAPS" and "TALON R · 3 LAPS" |
| Race day: chase, speed, steer, far chase, hood camera | pass, 0 console errors |
| Night and rain chase shots | pass, 0 console errors |
| Wheels / steering / spin | same wheel nodes and hub/spin rig as the other imported models |

Not tested: AI-opponent race with these two models (the merged AI geometry is built at
preload without errors), real-GPU frame rate (headless SwiftShader only), upgrade screen
photographed separately (same showroom instance as the garage tabs).

## Screenshots

Before (generated bodies): `review/gallery-kestrel-07/before/` and
`review/gallery-talon-r/before/`.
After: `review/gallery-kestrel-07/kestrel-07-01-front34.jpg` … `14-tt-select.jpg` and
`review/gallery-talon-r/talon-r-01-front34.jpg` … `14-tt-select.jpg` (front34-left, front,
front34-right, rear, rear34, custom paint+wheels, race chase, speed, steer, far chase, hood,
night chase, rain chase, Time Trial selection).

## Notes / remaining points

- Both cars are the blocky "Poly Molly" geometry of the supply; only palette, paint finish
  and numbers differ from the raw files.
- Kestrel 07 and Talon GT share the same supplied shape (paint, wheels and number differ).
  Talon R and Sovereign 24 share the same supplied shape in the same way.
- The supplied GLB files have no author or licence metadata; confirm before commercial use.
- Nothing is committed or pushed.

---

# Addendum 2 (25 December 2026): Kestrel Enduro and Talon GT now use derived supplied models

Approved by the project owner: use `car models.zip` already in the workspace.

| Vehicle | Tier / class | Source archive member | Output |
|---|---|---|---|
| KESTREL ENDURO (`kestrel-enduro`) | D — Endurance | `car models/S-tier-endurance.glb` | `public/models/cars/kestrel-enduro.glb` |
| TALON GT (`talon-gt`) | B — GT | `car models/B-tier-gt.glb` | `public/models/cars/talon-gt.glb` |

`scripts/buildDerivedModels.ts` now builds four derived GLBs: `kestrel-07.glb`,
`kestrel-enduro.glb`, `talon-gt.glb`, `talon-r.glb`. Geometry, nodes and UVs are
the supplied ones.

- **Kestrel Enduro**: Kestrel palette (garage paint body, default midnight blue;
  carbon wing and floor; cream wing endplates and front lip; bronze lip, mirrors and
  pylons; dark canopy; dark red tail bar), glossier paint and rims, "12" (green digits
  on cream) on both wing endplate outer faces.
- **Talon GT**: Talon palette (garage paint body, default orange; silver-white stripes;
  carbon aero; gold accents; dark glass), glossier paint, metallic rims, "44" (black
  digits on white) on both door number plates.

## Integration (`src/game/vehicle/ImportedCar.ts`)

- Model ids: `kge` -> `/models/cars/kestrel-enduro.glb` (palette ranges: paint 80-111,
  128-159, 192-239; rim 16-47) and `tgt` -> `/models/cars/talon-gt.glb` (paint 80-95,
  128-159, 208-223; rim 16-31, 48-63).
- `'kestrel-enduro': 'kge'`, `'talon-gt': 'tgt'` in `VEHICLE_IMPORTED_MODEL`.
- The old `bgt` entry and `public/models/cars/b-tier-gt.glb` are removed: no vehicle
  uses them now.
- Sovereign 24 still uses the supplied `s-tier-endurance.glb` untouched.
- No change to physics, vehicle IDs, prices, upgrades, stats, saves.

## Checks

| Check | Result |
|---|---|
| `npm run typecheck` | pass |
| `bun src/dev/selfcheck.ts` | pass (656 checks) |
| `npm run build` | pass; `dist/models/cars/` has `kestrel-enduro.glb` (362 KB) and `talon-gt.glb` (363 KB) |
| Garage (both cars, 5 angles), customise, Time Trial selection, race, night, rain | see the screenshot note below |
| "12" on the Kestrel Enduro wing endplates | reads right on the left AND right endplate (see fix note) |
| "44" on the Talon GT door plates | same remap as Kestrel 07 ("07" reads right on both sides) |

## Fix found while checking the endplates

The remap code read the vertex X position with the wrong index, so the
left/right filter did nothing: every endplate remap changed the UVs of BOTH
endplates, and the last remap (right side, mirrored U) won. Result: the right
endplate read right, the left endplate read mirrored. This also affected
`talon-r.glb` from the first addendum. Now fixed (X is read per vertex, and the
remap also checks the vertex |x| so each plate face is handled alone: outer
faces at |x| = 0.985, inner faces at |x| = 0.973 with their own UV window).
Inner faces are remapped too, with the opposite U flip, so the plate shows the
number from both sides. A second script bug (each remap wrote a full UV copy of
the mesh, so the last remap of a mesh replaced the earlier ones) was fixed at
the same time. All four derived GLBs were rebuilt.

## Screenshots

`review/gallery-kestrel-enduro/` and `review/gallery-talon-gt/`: `before/` (old generated
body for Kestrel Enduro; the raw `b-tier-gt.glb` look for Talon GT) and the new gallery
(`01-front34` ... `14-tt-select`).

After the fix, both wing endplates read "12" (Kestrel Enduro) and "62" (Talon R)
correctly from outside and from the inside face, and the "44" door plates of
Talon GT were checked separately. The Talon R gallery was re-shot with the fixed
file (`review/gallery-talon-r/`, old build in `before/`).

---

# Addendum 3 (26 December 2026): Vesper GT restyled on the Kestrel 07 base model

Approved by the project owner: "use the kestrel 07 base design with changes to the
livery etc. as we need a different body shape" (aero parts and lights, race number,
colours and stripes).

| Vehicle | Tier / class | Source archive member | Output |
|---|---|---|---|
| VESPER GT (`vesper-gt`) | C — GT | `car models/B-tier-gt.glb` (same base as Kestrel 07) | `public/models/cars/vesper-gt.glb` |

`scripts/buildDerivedModels.ts` now builds five derived GLBs and has two new optional
scheme fields: `morphs` (move existing vertices, then rebuild their normals) and `parts`
(new faces appended to an existing mesh, palette swatch UVs). Only Vesper GT uses them;
the other four GLBs are byte-identical to before.

- **Livery**: garage-paint body (default cobalt), pearl-white stripes (roof, bonnet,
  engine cover), copper accents (mirrors, wing endplates, trim), carbon aero, ice-white
  headlamp lenses, glossier paint, metallic rims, dark glass; "21" (blue digits on white)
  on both door number plates.
- **Body shape changes** (from the Kestrel 07 base):
  - rear wing: blade 7% wider, 0.085 m higher, 25% longer chord; endplates taller,
    longer and moved outward; struts 19% taller and leaning back;
  - front splitter: 6% wider, 0.07 m longer, 0.012 m lower;
  - front canards: larger dive planes, wider and further forward;
  - diffuser fins: 25% longer and deeper;
  - headlamps: 25% lower, 10% wider (slimmer lamps);
  - rear haunches 7% and front fenders 4.5% wider (wide-body flare, pivot at x = 0.6);
  - new shark fin on the engine cover (paint colour) and a full-width rear light bar
    (tail lamp red) between the two rear lamps.

## Integration

- Model id `vgt` -> `/models/cars/vesper-gt.glb`; `'vesper-gt': 'vgt'` in
  `VEHICLE_IMPORTED_MODEL`. Palette ranges: paint 80-95, 128-143, 144-159, 208-223;
  rim 16-31, 48-63 (same as Kestrel 07).
- `src/game/vehicle/models.ts`: Vesper GT exhaust tips and headlight spot positions now
  match this model (same values as Kestrel 07). Those positions drive the nitro flames
  and the night headlight beams only.
- The generated Vesper GT body (`src/game/vehicle/bodies/vesperGt.ts`) stays as the
  fallback if the GLB does not load (same as the other imported cars).
- No change to physics, vehicle IDs, prices, upgrades, stats, saves; no redesign.

## Checks

| Check | Result |
|---|---|
| `npm run typecheck` | pass |
| `bun src/dev/selfcheck.ts` | pass (656 checks) |
| `npm run build` | pass; `dist/models/cars/` has `vesper-gt.glb` (367 KB) |
| Garage (5 angles, 0 console errors) | pass — cobalt paint, white stripes, "21" plates, copper endplates, high wing, shark fin, rear light bar, wide fenders |
| Customise (CRIMSON paint + FORGED wheels) | pass — body and fin repaint, numbers stay |
| Time Trial selection | shows "VESPER GT · 3 LAPS" |
| Race day: chase, speed, steer, far chase, hood | pass, 0 console errors |
| Night and rain chase shots | pass, 0 console errors |
| "21" door plates | reads right on the left AND right side (same remap as Kestrel 07 "07") |

Not tested: AI-opponent race with the Vesper GT model (the merged AI geometry is built at
preload without errors), real-GPU frame rate (headless SwiftShader only).

## Screenshots

`review/gallery-vesper-gt/before/`: the old generated Vesper GT body (6 shots).
After: `review/gallery-vesper-gt/vesper-gt-01-front34.jpg` ... `14-tt-select.jpg`
(front34, front, front34-right, rear, rear34, custom paint+wheels, race chase, speed,
steer, far chase, hood, night chase, rain chase, Time Trial selection).

---

# Addendum 4 — Low-poly family restyle (open-wheel + GT), shapes unchanged

Request: the S-tier and C-tier open-wheel cars (`apex-gp`, `vortex-fw`) and the S-tier
and A-tier GT cars (`sovereign-s`, `aurelia-rs`) should follow the low-poly family
style of the other cars (Poly Molly palette family: flat faceted shading, garage-paint
body + one accent colour, carbon/dark parts, gloss finish, rounded-square cream number
plates). **The shapes must NOT change — only the decal / design.**

## What changed

| Car | Game file | Source (kept) | Shape |
|---|---|---|---|
| APEX GP (S open wheel) | `public/models/formula/apex-gp.glb` | `s-open-wheel.glb` | same vertices, nodes, wheels, triangles |
| VORTEX FW (C open wheel) | `public/models/formula/vortex-fw.glb` | `f3.glb` | same vertices, nodes, wheels, triangles |
| SOVEREIGN S (S GT) | `public/models/cars/s-tier-gt.glb` | `S-tier-gt.stl` | same vertices, nodes, wheels, triangles |
| AURELIA RS (A GT) | `public/models/cars/a-tier-gt.glb` | `A-tier-gt.stl` | same vertices, nodes, wheels, triangles |

No vertex position, node, wheel position, triangle or material name used by the game
changed. Only normals, material colours/styles, textures and new number-plate quads
(open-wheelers) were added.

## Open-wheelers — `scripts/buildOpenWheelModels.ts`

Reads the two source GLBs and writes the restyled copies. The sources stay untouched.

- **Flat normals**: every primitive is re-emitted with one normal per triangle (faceted
  low-poly look). Vertex positions are copied 1:1.
- **APEX GP** (`apex-gp.glb`, 7.5 MB, 85,588 tris + 6 plate tris): `Body` = garage paint
  (gloss, metal 0.6 / rough 0.28); `Front_Wing` and the rear wing faces (split out of
  `Body` by region, material `Accent`) = cream `#ece5d6`; `Dark`/`Dark_2`/`Seat`/`Caliper_2`
  = flat carbon; gold calipers; exhaust steel; `Tyres` flat rubber; `Rims` follow the
  garage wheel style. New `Decal` plates: "11" on the nose top (tilted with the nose
  slope) and on both rear wing endplate outer faces.
- **VORTEX FW** (`vortex-fw.glb`, 2.5 MB, 27,556 tris): `Paint_Red` = garage paint
  (gloss); `Paint_White` front wing = cream `#ece5d6`; `Paint_Black` = gloss carbon;
  `Carbon`, `Seat`, `Tyre` textures removed and replaced by flat carbon / dark / rubber
  colours; `Rim_Black` follows the garage wheel style; gold calipers and tyre marks;
  `Decal` = new "27" plate texture for the rear wing endplate quads (the cell the old
  "numbers" sheet used); `Lamp_Red` glows when braking.
- **Artwork**: `scripts/openwheel-livery/art.html` draws the plates (same plate shape and
  bold italic digits as the other cars); the rendered PNGs are
  `scripts/openwheel-livery/apex-gp-decal.png` and `vortex-fw-decal.png`.
- `src/game/vehicle/ImportedCar.ts`: `sow` -> `/models/formula/apex-gp.glb`,
  `f3` -> `/models/formula/vortex-fw.glb` (all other config fields unchanged).

## GT cars — `scripts/gt-livery/` + `scripts/buildGtModels.ts`

- `flatNormals()` replaces `smoothNormals()` in `buildGtModels.ts`: one face normal per
  triangle instead of the 42-degree smoothed normals. The STL -> GLB vertex positions,
  wheel nodes, palettes and material setup are untouched.
- New livery artwork in the family style (garage paint + one accent colour, carbon
  blades, gloss finish, no text/logos/gradients): `scripts/gt-livery/aurelia/*.png`
  (white body, crimson blade/stripes, cream trim, "08" plates) and
  `scripts/gt-livery/sovereign/*.png` (midnight body, gold blade, cream trim, "01"
  plates). Rebuilt: `a-tier-gt.glb` (2.6 MB), `s-tier-gt.glb` (2.7 MB).

## Checks

| Check | Result |
|---|---|
| `npm run typecheck` | pass |
| `bun src/dev/selfcheck.ts` | pass (656 checks) |
| `npm run build` | pass; `dist/models/formula/` has `apex-gp.glb` and `vortex-fw.glb`, `dist/models/cars/` has both GTs |
| Shape check (triangle set of output vs source, open-wheelers) | APEX GP: 0 missing, 7,129 extra = rear wing tris moved to `Accent`; VORTEX FW: 27,556 / 27,556 identical; nodes identical |
| Headless garage / customise / race / night / rain shots | 0 console errors (see galleries) |

Not changed: physics, vehicle IDs, prices, upgrades, stats, saves, AI configs.
Screenshots: `review/gallery-{apex-gp,vortex-fw,sovereign-s,aurelia-rs}/` (old shots in `before/`).
