# GT livery and orientation report (A-tier GT, S-tier GT)

Date: 2026-12-25
Status: complete (no commit, no push)

## 1. What was wrong before

| Item | Before |
|---|---|
| `a-tier-gt.glb` (AURELIA RS) | Plain single-colour STL conversion: one `paint` body, one grey `tire` material for the whole wheel (tyre + rim together), no livery, no number, no sponsors, no glass or carbon parts. |
| `s-tier-gt.glb` (SOVEREIGN S) | Same plain conversion, and the car **faced backwards**: the nose was at -Z and the rear wing at +Z, so the chase camera and the garage showed the tail as the "front". |
| Wheels | Tyre and rim shared one material, so the garage wheel style did nothing. |

Both files were replaced. The source STL geometry is unchanged in shape; only its
orientation, material split and livery overlay changed.

## 2. Orientation correction (S-tier GT, and A-tier GT too)

The STL files use X = length with the **nose at -X**, Y = lateral, Z = up. The old
conversion mapped `+X` (rear) onto `+Z` (forward), so both cars pointed backwards.
The new converter (`scripts/buildGtModels.ts`) maps `(x_stl, y_stl, z_stl)` to car
space `(y, z, -x)`: nose -> `+Z`, rear wing -> `-Z`, up -> `+Y`. The STL triangles
were also wound clockwise (negative signed volume); the converter reverses the winding
so face normals point outwards (correct lighting and correct livery projection).

Checks made on the rebuilt S-tier GT (and A-tier GT):

- Garage front view shows the nose/splitter, not the wing (see `*-01-front.jpg`, `*-02-front34.jpg`).
- Race chase camera shows the diffuser and rear wing (`*-07-race-chase.jpg`).
- `wheel_0..3` sit at the physics corners: FL (-3.35, 1.28, +5.35), FR (+3.35, 1.28, +5.35),
  RL (-3.35, 1.28, -5.35), RR (+3.35, 1.28, -5.35) in model space; the game warps them onto
  the unchanged physics layout (`CAR.wheels`), so steering, spin, suspension and the chassis
  stay aligned. Wider rear tyres are at the rear.
- The tiny front canard/lamp parts of the A-tier STL stay attached to the body.

Physics, IDs, saves, prices, upgrades, stats and the garage camera were not touched.
`src/game/vehicle/ImportedCar.ts` only changed the model configs (`agt`, `sgt`):
added `rim` to the rim materials and listed the livery materials in `aiSkipMaterials`.

## 3. Livery changes

Both liveries are original APEX RUSH artwork (brands are fictional; no third-party logos,
images or fonts). Artwork source: `scripts/gt-livery/art.html` + baked PNGs in
`scripts/gt-livery/aurelia/` and `scripts/gt-livery/sovereign/`.

How it works: the body keeps one `paint` material (follows the garage paint). A thin
"livery" overlay repeats the body triangles lifted 3 mm along the normal and is mapped with
five box-projected views (left, right, top, front, rear) onto transparent PNGs. Opaque art
becomes vinyl; transparent areas show the paint. Rims follow the garage wheel style, tyres
are dark rubber. Because the overlay is a separate material, the garage paint and wheel
changes still work and the livery stays intact.

### A-tier GT — AURELIA RS (#08), "AURELIA CORSE"

- Pearl body with a rising crimson sweep from the nose along the lower flank into the rear
  haunch, cream pinstripe + crimson echo line above it.
- Crimson door roundel with cream ring and cream "08"; roof roundel "08".
- Twin crimson hood stripes tapering to the nose, echoed on the carbon engine cover.
- Carbon front splitter, side sill, rear diffuser, engine-cover panel and rear wing;
  carbon wing endplate with crimson/cream slash and "08".
- Glass: dark tinted side windows and windscreen with soft reflections.
- Sponsors/decals: "AURELIA" + "CORSE" on the rear quarter, "NOVA OIL", "VELOCE",
  "APEX RUSH", "RUSH"; nose crest and "AURELIA CORSE" on the nose; small
  "AURELIA CORSE" on the rear bumper; red strip tail light and cream splitter lip.
- Front, sides, roof, rear and wing use the same palette and the same brand pair.

### S-tier GT — SOVEREIGN S (#01), "SOVEREIGN RACING"

- Midnight (garage paint) body with a wide liquid-gold blade sweeping from the nose over
  the rear haunch, gold pinstripe above it, gold sill/lip/diffuser lines.
- Black-and-gold door roundel "01"; black roof panel with large gold "01"; gold roof
  edge pinstripes; twin gold hood spears and carbon nose band with a gold edge.
- Carbon engine deck with a gold spine and louvres; carbon rear wing with a gold trailing
  edge, gold endplate slashes and "01"; large gold "SOVEREIGN" across the wing top.
- Gold crown crest on the nose, gold front-fender gills, gold mirror caps, gold window
  frames; dark tinted glass.
- Sponsors/decals: "SOVEREIGN / RACING · LONDON" on the rear quarter (gold with a gold
  rule and cream sub-line), "AURUM", "APEX RUSH", "VANTAGE", "MIDNIGHT"; glow-red tail
  light bar with round tail lamps; "SOVEREIGN / RACING" on the rear deck.
- It reads as the flagship next to the A-tier: black roof, more gold, bigger wing, more
  layered aero, full-width tail light, more depth and contrast.

### Comparison with B-tier GT (TALON GT)

`review/gt-compare/` holds side-by-side garage shots of the three GTs. The B-tier model
is a low-poly stylised car with flat white number plates and single-colour wheels; it is
unchanged. The A- and S-tier cars now share the same conventions as the B-tier
(paint follows the garage paint, wheels follow the wheel style, racing number on the
doors, sponsor marks), while their body detail stays at the higher STL level. In the
bright showroom the B-tier paint still looks pale; the A/S livery colours were tuned
(deeper art + higher metalness on the vinyl material) so they stay readable in the
garage as well as on track.

## 4. Files changed

| File | Change |
|---|---|
| `public/models/cars/a-tier-gt.glb` | Rebuilt: nose +Z, 1.62 MB (was 0.66 MB), 36,248 tris, materials `paint`, `tire`, `rim`, `livery_left/right/top/front/rear`. |
| `public/models/cars/s-tier-gt.glb` | Rebuilt: nose +Z (was backwards), 1.78 MB (was 0.73 MB), 39,040 tris, same material set. |
| `src/game/vehicle/ImportedCar.ts` | `agt`/`sgt` configs: `rimMaterials: ['rim']`, livery materials in `aiSkipMaterials`. |
| `scripts/buildGtModels.ts` | New: STL -> GLB converter (orientation, winding fix, crease-aware normals, wheel split, tyre/rim split, livery overlay, embedded PNG textures). |
| `scripts/gt-livery/art.html`, `scripts/gt-livery/aurelia/*.png`, `scripts/gt-livery/sovereign/*.png` | New: original livery artwork generator and its PNG output (baked into the GLBs). |
| `public/models/formula/CREDITS.txt` | Updated the A-tier and S-tier GT entries (new conversion, livery origin, orientation fix). |
| `review/gallery-aurelia-rs/`, `review/gallery-sovereign-s/` | New after screenshots (`01-front` … `11-tt-select`) and `before/` folder with the old state. |
| `review/gt-compare/` | New: A/B/S GT comparison shots. |
| `docs/GT-LIVERY-REPORT.md` | This report. |

No changes to physics, vehicle definitions, prices, saves, or other vehicles.

## 5. Testing

| Check | Result |
|---|---|
| `npm run typecheck` | pass |
| `bun src/dev/selfcheck.ts` | pass (656 checks) |
| `npm run build` | pass; `dist/models/cars/` has the new `a-tier-gt.glb` (1.66 MB) and `s-tier-gt.glb` (1.82 MB) |
| Garage, both cars (5 turntable angles, clip shots) | pass, 0 console errors |
| Customise (CRIMSON paint + FORGED rims, then reset) | pass: body repaints, livery stays, rims recolour; 0 errors |
| Time Trial selection screen | shows "AURELIA RS · 3 LAPS" and "SOVEREIGN S · 3 LAPS" |
| Time Trial race (day/clear): chase, speed (throttle), steer, far chase, hood camera | pass, 0 console errors; car drives forward with nose leading, chase camera sees the rear |
| Night / clear and day / rain chase shots | pass, 0 errors |
| Headless Chrome (SwiftShader) render | livery, glass, gold/crimson, rims and lights visible in all shots |

Not tested: AI-opponent race with these two models (the AI model skips the livery overlay
materials by design; not driven through a full AI race) and real-GPU frame rate (headless
SwiftShader only). Physics values were not changed. The dev-only "Unauthorized"
badge in full-page screenshots comes from the Season 1 online panel on the Vite dev
server (no API there); it is unrelated to the models.

## 6. Screenshots (before -> after)

Before (plain, S-tier backwards): `review/gallery-aurelia-rs/before/` and
`review/gallery-sovereign-s/before/` (`before-front34.jpg`, `before-front.jpg`,
`before-side.jpg`, `before-custom.jpg`).

After: `review/gallery-aurelia-rs/aurelia-rs-01-front.jpg` … `11-tt-select.jpg` and
`review/gallery-sovereign-s/sovereign-s-01-front.jpg` … `11-tt-select.jpg`:

| # | Shot |
|---|---|
| 01 | Front (garage) |
| 02 | Front three-quarter |
| 03 | Side |
| 04 | Rear three-quarter |
| 05 | Rear |
| 06 | Customised paint wheel (CRIMSON + FORGED) |
| 07 | Race chase |
| 08 | Race hood camera |
| 09 | Night race chase |
| 10 | Rain race chase |
| 11 | Time Trial selection screen |

Comparison: `review/gt-compare/`.

## 7. Remaining problems / notes

- Wing-top lettering reads correctly from the rear (chase camera); from a low front
  three-quarter view it looks upside down, as on a real wing.
- The box-projected livery can break where bodywork creases sharply (for example a fin on
  the S-tier rear quarter crosses part of the "SOVEREIGN" flank word; a small paint wedge
  shows inside the gold band at the door crease). It reads as bodywork over the vinyl.
- Livery lights (tail-light bars, round lamps) are painted in the vinyl and do not glow
  or brighten on braking; the brake-light hook is not wired to them.
- The A-tier STL and S-tier STL contain no colour data, so glass and carbon are painted
  artwork on the same body, not separate materials.
- Showroom lighting is very bright; livery colours were tuned for it (deeper art + higher
  metalness). On track they look slightly deeper than pure sRGB.
- Livery GLBs are ~1.0 MB heavier per car (textures); each livery overlay adds ~17-18k
  triangles on top of the body (AI models skip them).
- Prompt 1 models 1 and 2 (Endurance B-tier, Starter GT D-tier) are still not integrated:
  their ZIP archives were never supplied.
