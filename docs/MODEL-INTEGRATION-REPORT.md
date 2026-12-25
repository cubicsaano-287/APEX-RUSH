# APEX RUSH — Vehicle Model Integration Report (25 December 2026)

Status: **Part 1 of 3 completed** — the S-tier Open Wheel model (APEX GP) is integrated, tested and documented.
The B-tier Endurance and D-tier Starter GT archives were **not supplied** in the workspace, so those two models are not integrated.
Nothing is committed or pushed.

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
