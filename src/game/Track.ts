import * as THREE from 'three'
import RAPIER from '@dimforge/rapier3d'
import type { TrackData } from './trackData'
import {
  adAtlasUv,
  createAdAtlas,
  createAsphaltMaps,
  createBarrierTexture,
  createBridgeTexture,
  createChainLinkTexture,
  createCheckerTexture,
  createCrowdTexture,
  createGantryTexture,
  createGravelTexture,
  createGrassTexture,
  createKerbTexture,
  createRubberTexture,
  createSignTexture,
} from './textures'
import { clamp, seededRandom } from './utils'
import { qualityProfile } from './quality'
import type { ArchitectureMaterials, EnvironmentConfig, SceneryContext } from './environments/types'
import { buildEnvironment } from './environments/EnvironmentBuilder'
import { createSandTexture, createUrbanGroundTexture } from './environments/textures'
import type { ClimateFrame } from './weather/types'

const WALL_THICKNESS = 0.56

type Profile = { off: number; y: number }

type StandSpec = {
  idx: number
  side: 1 | -1
  offset: number
  width: number
  rows: number
  detailed: boolean
  title: string
  subtitle: string
}

const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1)

function createArchitectureMaterials(env: EnvironmentConfig): ArchitectureMaterials {
  const m = env.materials
  return {
    wall: new THREE.MeshStandardMaterial({ color: m.wall, roughness: 0.82, metalness: 0.04, envMapIntensity: 0.35 }),
    dark: new THREE.MeshStandardMaterial({ color: m.dark, roughness: 0.55, metalness: 0.45, envMapIntensity: 0.6 }),
    teal: new THREE.MeshStandardMaterial({ color: m.accent, roughness: 0.5, metalness: 0.2, envMapIntensity: 0.6 }),
    concrete: new THREE.MeshStandardMaterial({ color: m.concrete, roughness: 0.92, metalness: 0, envMapIntensity: 0.2 }),
    bay: new THREE.MeshStandardMaterial({ color: m.bay, roughness: 0.7, metalness: 0.2 }),
    glass: new THREE.MeshPhysicalMaterial({ color: m.glass, metalness: 0.55, roughness: 0.07, clearcoat: 1, envMapIntensity: 2.2 }),
    glow: new THREE.MeshStandardMaterial({
      color: m.glow,
      emissive: m.glowEmissive,
      emissiveIntensity: m.glowIntensity,
      roughness: 0.4,
    }),
    steel: new THREE.MeshStandardMaterial({ color: m.steel, roughness: 0.45, metalness: 0.65, envMapIntensity: 0.8 }),
  }
}

function addBox(
  parent: THREE.Object3D,
  mat: THREE.Material,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  cast = true,
): THREE.Mesh {
  // Shared unit box keeps geometry memory low; size comes from mesh.scale.
  const mesh = new THREE.Mesh(UNIT_BOX, mat)
  mesh.position.set(x, y, z)
  mesh.scale.set(w, h, d)
  mesh.castShadow = cast
  mesh.receiveShadow = true
  parent.add(mesh)
  return mesh
}

function createSignMaterial(tex: THREE.Texture, emissiveIntensity: number): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    map: tex,
    roughness: 0.5,
    metalness: 0.1,
    emissive: 0xffffff,
    emissiveMap: tex,
    emissiveIntensity,
  })
}

/** Builds the circuit visuals and its static Rapier colliders. */
export class Track {
  readonly group = new THREE.Group()
  readonly startLightMaterial: THREE.MeshStandardMaterial
  readonly grandstandCenter: THREE.Vector3
  readonly pitCenter: THREE.Vector3
  readonly env: EnvironmentConfig
  private readonly data: TrackData
  /** Road half width, barrier line offset and wall height for this layout. */
  private readonly halfW: number
  private readonly barrierOff: number
  private readonly barrierHeight: number
  /** Sea drop starts beyond the far edge of the circuit land. */
  private seaStart = 0
  private readonly wallOffsetLeft: number[] = []
  private readonly wallOffsetRight: number[] = []
  /** Collider handles for barriers, scenery blockers and billboards (for audio). */
  private readonly barrierHandles = new Set<number>()
  private readonly noTreeZones: Array<{ x: number; z: number; r: number }> = []
  private terrainSamples: THREE.Vector3[] = []
  private terrainZones: Array<{ x: number; z: number; r: number }> = []
  private readonly mats: ArchitectureMaterials
  private readonly crowdMat: THREE.MeshStandardMaterial
  private readonly orangeMat: THREE.MeshStandardMaterial
  private envUpdate: (dt: number) => void = () => {}
  private envApplyClimate: (frame: ClimateFrame) => void = () => {}
  private roadMat!: THREE.MeshStandardMaterial
  private roadWetMat!: THREE.MeshStandardMaterial
  private roadWetFilm!: THREE.Mesh
  private lightMat!: THREE.MeshStandardMaterial
  private readonly floodLights: THREE.PointLight[] = []
  private readonly roadDryColor = new THREE.Color()
  private roadBaseRough = 1
  private roadBaseMetal = 0
  private roadBaseEnv = 0
  private lastWet = -1
  private lastLights = -1
  private lastQuality = ''

  constructor(
    data: TrackData,
    physicsWorld: RAPIER.World,
    scene: THREE.Scene,
    anisotropy: number,
    env: EnvironmentConfig,
  ) {
    this.data = data
    this.env = env
    this.halfW = data.halfWidth
    this.barrierOff = data.barrierOffset
    this.barrierHeight = data.barrierHeight
    const sea = env.terrain.sea
    if (sea) {
      const cx = (data.bounds.min.x + data.bounds.max.x) / 2
      const cz = (data.bounds.min.y + data.bounds.max.y) / 2
      const len = Math.hypot(sea.direction[0], sea.direction[1]) || 1
      let maxS = -Infinity
      for (const pt of data.points) {
        maxS = Math.max(maxS, ((pt.x - cx) * sea.direction[0] + (pt.z - cz) * sea.direction[1]) / len)
      }
      this.seaStart = Math.max(sea.start, maxS + 24)
    }
    this.mats = createArchitectureMaterials(env)
    this.orangeMat = new THREE.MeshStandardMaterial({
      color: env.materials.orange,
      roughness: 0.52,
      metalness: 0.18,
      envMapIntensity: 0.4,
    })
    for (let i = 0; i < data.count; i++) {
      this.wallOffsetLeft.push(this.computeWallOffset(i, 1))
      this.wallOffsetRight.push(this.computeWallOffset(i, -1))
    }
    this.startLightMaterial = new THREE.MeshStandardMaterial({
      color: 0x2a0503,
      emissive: 0xff2a14,
      emissiveIntensity: 2.4,
      roughness: 0.4,
    })
    const crowdTex = createCrowdTexture(anisotropy)
    crowdTex.repeat.set(1.8, 1)
    this.crowdMat = new THREE.MeshStandardMaterial({
      map: crowdTex,
      color: env.materials.crowdTint,
      roughness: 0.95,
      metalness: 0,
      envMapIntensity: 0.2,
    })
    this.grandstandCenter = data
      .point(0, this.barrierOff + 9.5, 0)
      .clone()
    this.pitCenter = data
      .point(4, -(this.barrierOff + 13.6), 0)
      .clone()
    this.buildGround(anisotropy)
    this.buildRoad(anisotropy)
    this.buildMarkings(anisotropy)
    this.buildKerbs(anisotropy)
    this.buildBarriers(anisotropy, physicsWorld)
    this.buildFence(anisotropy)
    this.buildGantry(anisotropy)
    this.buildGrandstand(anisotropy, physicsWorld)
    this.buildSatelliteStands(anisotropy)
    this.buildPitComplex(anisotropy, physicsWorld)
    this.buildRaceControl(anisotropy, physicsWorld)
    this.buildBoards(anisotropy, physicsWorld)
    this.buildBridge(anisotropy)
    this.buildTracksideProps(anisotropy)
    this.buildEnvironmentScenery(anisotropy)

    scene.add(this.group)
  }

  /** Per-frame animation for environment materials (water, neon, signs). */
  update(dt: number): void {
    this.envUpdate(dt)
  }

  /**
   * Apply time-of-day and weather lighting to the road, wet film, lamps and
   * floodlights. Values are quantised so the work only runs when they change.
   */
  applyClimate(frame: ClimateFrame): void {
    const wet = Math.round(frame.wetness * 200) / 200
    const lights = Math.round(frame.lights * 50) / 50
    if (wet !== this.lastWet) {
      this.lastWet = wet
      this.roadMat.roughness = this.roadBaseRough + (Math.min(this.roadBaseRough, 0.18) - this.roadBaseRough) * wet
      this.roadMat.metalness = this.roadBaseMetal + (Math.max(this.roadBaseMetal, 0.46) - this.roadBaseMetal) * wet
      this.roadMat.envMapIntensity = this.roadBaseEnv + wet * (1.45 + this.roadBaseEnv * 0.4)
      this.roadMat.color.copy(this.roadDryColor).multiplyScalar(1 - wet * 0.26)
      this.roadWetMat.opacity = wet * 0.32
      this.roadWetMat.roughness = 0.16 + (1 - wet) * 0.1
      this.roadWetFilm.visible = wet > 0.012
    }
    if (lights !== this.lastLights || frame.quality !== this.lastQuality) {
      this.lastLights = lights
      this.lastQuality = frame.quality
      const tm = this.env.materials
      this.lightMat.emissiveIntensity = tm.lampIntensity + lights * 6.0
      this.mats.glow.emissiveIntensity = tm.glowIntensity * (1 + lights * 0.9)
      const flood = qualityProfile(frame.quality).lightPools ? lights * 110 : 0
      for (const light of this.floodLights) light.intensity = flood
      // Scenery lights that must follow daylight (city windows and neon signs).
      this.envApplyClimate(frame)
    }
  }

  /** Build theme scenery and store its animation hook. */
  private buildEnvironmentScenery(anisotropy: number): void {
    const ctx: SceneryContext = {
      group: this.group,
      data: this.data,
      env: this.env,
      anisotropy,
      materials: this.mats,
      orangeMat: this.orangeMat,
      brightGlowMat: this.mats.glow,
      wallOffset: (i, side) => this.wallOffset(i, side),
      terrainHeight: (x, z) => this.terrainHeight(x, z),
      seaStart: this.seaStart,
      canPlace: (x, z, minTrackDistance, zoneMargin = 0) => this.canPlace(x, z, minTrackDistance, zoneMargin),
      addNoTreeZone: (x, z, r) => this.noTreeZones.push({ x, z, r }),
    }
    const handle = buildEnvironment(ctx)
    this.envUpdate = handle.update
    this.envApplyClimate = handle.applyClimate ?? (() => {})
  }

  /** True when a point is clear of the track corridor and all venue zones. */
  private canPlace(x: number, z: number, minTrackDistance: number, zoneMargin = 0): boolean {
    for (const zone of this.noTreeZones) {
      if (Math.hypot(x - zone.x, z - zone.z) < zone.r + zoneMargin) return false
    }
    return this.distanceToTrack(x, z) >= minTrackDistance
  }

  private distanceToTrack(x: number, z: number): number {
    const pts = this.data.points
    let min2 = Infinity
    for (let i = 0; i < pts.length; i += 2) {
      const dx = pts[i].x - x
      const dz = pts[i].z - z
      const d = dx * dx + dz * dz
      if (d < min2) min2 = d
    }
    return Math.sqrt(min2)
  }

  /** True when a collider belongs to a barrier, billboard or scenery blocker. */
  isBarrierCollider(handle: number): boolean {
    return this.barrierHandles.has(handle)
  }

  /** Outward offset of the barrier on a given side (+1 left, -1 right). */
  private computeWallOffset(i: number, side: 1 | -1): number {
    const k = this.data.curvature[i]
    let off: number = this.barrierOff
    if (side * k > 0.001) {
      const maxOff = 1 / Math.abs(k) - 1.35
      off = Math.min(off, Math.max(this.halfW + 0.7, maxOff))
    }
    return off
  }

  private wallOffset(i: number, side: 1 | -1): number {
    return side > 0 ? this.wallOffsetLeft[i] : this.wallOffsetRight[i]
  }

  /** Static blocker for a scenery volume, used by the camera obstacle check. */
  private addSceneryCollider(
    physicsWorld: RAPIER.World,
    group: THREE.Group,
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
  ): void {
    const p = group.localToWorld(new THREE.Vector3(x, y, z))
    const q = group.quaternion
    const collider = physicsWorld.createCollider(
      RAPIER.ColliderDesc.cuboid(w / 2, h / 2, d / 2)
        .setTranslation(p.x, p.y, p.z)
        .setRotation({ x: q.x, y: q.y, z: q.z, w: q.w })
        .setFriction(0.2),
    )
    this.barrierHandles.add(collider.handle)
  }

  private distAt(i: number): number {
    const n = this.data.count
    if (i < n) return this.data.distances[i]
    return this.data.totalLength + this.data.distances[((i % n) + n) % n]
  }

  /**
   * Build a ribbon following the centerline for one or more sample ranges.
   * `a` is always the left-hand edge, `b` the right-hand edge.
   */
  private ribbon(
    ranges: Array<[number, number]>,
    a: (i: number) => Profile,
    b: (i: number) => Profile,
    uA: number,
    uB: number,
    vScale: number,
  ): THREE.BufferGeometry {
    const n = this.data.count
    const pos: number[] = []
    const uv: number[] = []
    const idx: number[] = []
    const p = new THREE.Vector3()
    for (const [start, end] of ranges) {
      const base = pos.length / 3
      const dStart = this.distAt(start)
      let row = 0
      for (let i = start; i <= end; i++) {
        const k = ((i % n) + n) % n
        const pa = a(k)
        const pb = b(k)
        this.data.point(k, pa.off, pa.y, p)
        pos.push(p.x, p.y, p.z)
        this.data.point(k, pb.off, pb.y, p)
        pos.push(p.x, p.y, p.z)
        const v = (this.distAt(i) - dStart) / vScale
        uv.push(uA, v, uB, v)
        if (row > 0) {
          const r = base + (row - 1) * 2
          idx.push(r, r + 1, r + 2, r + 1, r + 3, r + 2)
        }
        row++
      }
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
    geo.setIndex(idx)
    geo.computeVertexNormals()
    return geo
  }

  /** Flat ribbon that always orders its edges left-to-right, so normals face up. */
  private flatRibbon(
    ranges: Array<[number, number]>,
    oA: (i: number) => number,
    oB: (i: number) => number,
    y: number,
    uA: number,
    uB: number,
    vScale: number,
  ): THREE.BufferGeometry {
    return this.ribbon(
      ranges,
      (i) => ({ off: Math.max(oA(i), oB(i)), y }),
      (i) => ({ off: Math.min(oA(i), oB(i)), y }),
      uA,
      uB,
      vScale,
    )
  }

  /**
   * Vertical ribbon (e.g. barrier faces, fence). UV u runs along the track so
   * sign textures read left-to-right; UV v runs up the wall.
   */
  private wallRibbon(
    ranges: Array<[number, number]>,
    offset: (i: number) => number,
    y0: number,
    y1: number,
    uScale: number,
    vTiles = 1,
    uOffset = 0,
    uDir: 1 | -1 = 1,
  ): THREE.BufferGeometry {
    const n = this.data.count
    const pos: number[] = []
    const uv: number[] = []
    const idx: number[] = []
    const p = new THREE.Vector3()
    for (const [start, end] of ranges) {
      const base = pos.length / 3
      const dStart = this.distAt(start)
      let row = 0
      for (let i = start; i <= end; i++) {
        const k = ((i % n) + n) % n
        const off = offset(k)
        this.data.point(k, off, y0, p)
        pos.push(p.x, p.y, p.z)
        this.data.point(k, off, y1, p)
        pos.push(p.x, p.y, p.z)
        const u = uOffset + (uDir * (this.distAt(i) - dStart)) / uScale
        uv.push(u, 0, u, vTiles)
        if (row > 0) {
          const r = base + (row - 1) * 2
          idx.push(r, r + 1, r + 2, r + 1, r + 3, r + 2)
        }
        row++
      }
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
    geo.setIndex(idx)
    geo.computeVertexNormals()
    return geo
  }

  /**
   * Extruded cross-section ribbon (used for raised kerbs). The profile is
   * given as absolute lateral offsets from the centerline, inner to outer.
   */
  private profileRibbon(
    ranges: Array<[number, number]>,
    side: 1 | -1,
    profile: (i: number) => Profile[],
    vScale: number,
  ): THREE.BufferGeometry {
    const n = this.data.count
    const pos: number[] = []
    const uv: number[] = []
    const idx: number[] = []
    const p = new THREE.Vector3()
    for (const [start, end] of ranges) {
      const base = pos.length / 3
      const dStart = this.distAt(start)
      const first = profile(((start % n) + n) % n)
      const kCols = first.length
      // Columns must run left-to-right for upward-facing triangles.
      const reverse = side > 0
      const minOff = Math.min(...first.map((q) => q.off))
      const maxOff = Math.max(...first.map((q) => q.off))
      const span = Math.max(maxOff - minOff, 0.001)
      let row = 0
      for (let i = start; i <= end; i++) {
        const k = ((i % n) + n) % n
        const raw = profile(k)
        const pts: Profile[] = []
        for (let c = 0; c < kCols; c++) {
          const q = raw[reverse ? kCols - 1 - c : c]
          pts.push({ off: side * q.off, y: q.y })
        }
        const v = (this.distAt(i) - dStart) / vScale
        for (let c = 0; c < kCols; c++) {
          const q = pts[c]
          this.data.point(k, q.off, q.y, p)
          pos.push(p.x, p.y, p.z)
          uv.push((Math.abs(q.off) - minOff) / span, v)
        }
        if (row > 0) {
          for (let c = 0; c < kCols - 1; c++) {
            const a = base + (row - 1) * kCols + c
            const b = a + 1
            const cc = base + row * kCols + c
            const d = cc + 1
            idx.push(a, b, cc, b, d, cc)
          }
        }
        row++
      }
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
    geo.setIndex(idx)
    geo.computeVertexNormals()
    return geo
  }

  /** Contiguous corner sample ranges, padded and merged like the kerbs. */
  private cornerRuns(pad = 5, mergeGap = 8): Array<[number, number]> {
    const n = this.data.count
    const corner = (i: number) => Math.abs(this.data.curvature[i]) > 1 / 46
    const rawRuns: Array<[number, number]> = []
    let start = -1
    for (let i = 0; i < n; i++) {
      if (corner(i) && start < 0) start = i
      if (!corner(i) && start >= 0) {
        rawRuns.push([start, i])
        start = -1
      }
    }
    if (start >= 0) rawRuns.push([start, n])
    const padded: Array<[number, number]> = []
    for (const [s, e] of rawRuns) {
      const ps = s - pad
      const pe = e + pad
      const last = padded[padded.length - 1]
      if (last && ps - last[1] < mergeGap) last[1] = pe
      else padded.push([ps, pe])
    }
    return padded
  }

  private frameBasis(i: number): { pos: THREE.Vector3; quat: THREE.Quaternion } {
    const t = this.data.tangents[i]
    const l = this.data.lefts[i]
    const pos = this.data.points[i].clone()
    const m = new THREE.Matrix4().makeBasis(l, new THREE.Vector3(0, 1, 0), t)
    const quat = new THREE.Quaternion().setFromRotationMatrix(m)
    return { pos, quat }
  }

  // ---------------------------------------------------------------- ground
  private buildGround(anisotropy: number): void {
    const data = this.data
    const cfg = this.env.terrain
    const cx = (data.bounds.min.x + data.bounds.max.x) / 2
    const cz = (data.bounds.min.y + data.bounds.max.y) / 2
    const size = 1700
    const geo = new THREE.PlaneGeometry(size, size, 96, 96)
    geo.rotateX(-Math.PI / 2)
    const pos = geo.attributes.position as THREE.BufferAttribute
    const colors = new Float32Array(pos.count * 3)

    // Coarse centerline samples for the distance field.
    const samples: THREE.Vector3[] = []
    for (let i = 0; i < data.count; i += 2) samples.push(data.points[i])
    const tmp = new THREE.Vector3()
    const flatZones: Array<{ x: number; z: number; r: number }> = [
      { x: this.grandstandCenter.x, z: this.grandstandCenter.z, r: 36 },
      { x: this.pitCenter.x, z: this.pitCenter.z, r: 42 },
    ]
    for (const [idx, side, off, r] of [
      [96, 1, this.barrierOff + 8, 16],
      [200, -1, this.barrierOff + 8.8, 24],
      [470, 1, this.barrierOff + 8.8, 26],
    ] as const) {
      const p = data.point(idx, side * off, 0, tmp)
      flatZones.push({ x: p.x, z: p.z, r })
    }

    // Theme-shaped ground; flat under the circuit and all buildings so no
    // terrain can poke through the road or structures.
    this.terrainSamples = samples
    this.terrainZones = flatZones
    const sea = cfg.sea
    const [loR, loG, loB] = cfg.lowColor
    const [hiR, hiG, hiB] = cfg.highColor
    for (let vi = 0; vi < pos.count; vi++) {
      const wx = pos.getX(vi) + cx
      const wz = pos.getZ(vi) + cz
      const h = this.terrainHeight(wx, wz)
      pos.setY(vi, h)
      const roll = 0.5 + 0.5 * Math.sin(wx * 0.012 + 1.7) * Math.cos(wz * 0.01 - 0.6)
      const ridge = 0.5 + 0.5 * Math.sin((wx + wz) * 0.021 + 0.4) * Math.sin(wx * 0.006 - wz * 0.007 + 2.1)
      const t = clamp(0.5 + 0.3 * (roll - 0.5) + 0.32 * (ridge - 0.5) + 0.1 * Math.sin(wx * 0.037 - wz * 0.031), 0, 1)
      const fleck = 0.93 + 0.07 * Math.sin(wx * 0.09 + wz * 0.07)
      let r = (loR + (hiR - loR) * t) * fleck
      let g = (loG + (hiG - loG) * t) * fleck
      let b = (loB + (hiB - loB) * t) * fleck
      // Pale sand band where the land meets a lagoon or sea.
      if (cfg.beachColor && sea) {
        const [br, bg, bb] = cfg.beachColor
        const beach = 1 - THREE.MathUtils.smoothstep(h, sea.level + 0.25, sea.level + 3.2)
        r += (br - r) * beach
        g += (bg - g) * beach
        b += (bb - b) * beach
      }
      colors[vi * 3] = r
      colors[vi * 3 + 1] = g
      colors[vi * 3 + 2] = b
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    geo.computeVertexNormals()

    const tex =
      cfg.texture === 'sand'
        ? createSandTexture(anisotropy)
        : cfg.texture === 'urban'
          ? createUrbanGroundTexture(anisotropy)
          : createGrassTexture(anisotropy)
    tex.repeat.set(cfg.repeat, cfg.repeat)
    const urban = cfg.surface === 'urban'
    const mesh = new THREE.Mesh(
      geo,
      new THREE.MeshStandardMaterial({
        map: tex,
        color: new THREE.Color(cfg.tint),
        vertexColors: true,
        roughness: urban ? 0.7 : 0.96,
        metalness: urban ? 0.3 : 0,
        envMapIntensity: urban ? 0.9 : 0.22,
      }),
    )
    mesh.position.set(cx, 0, cz)
    mesh.receiveShadow = true
    this.group.add(mesh)
  }

  /** Visual terrain height (meters) at a world position; flat near the track. */
  private terrainHeight(wx: number, wz: number): number {
    const cfg = this.env.terrain
    let min2 = Infinity
    for (const p of this.terrainSamples) {
      const dx = p.x - wx
      const dz = p.z - wz
      const d = dx * dx + dz * dz
      if (d < min2) min2 = d
    }
    let flat = 1
    for (const z of this.terrainZones) {
      flat = Math.min(flat, THREE.MathUtils.smoothstep(Math.hypot(wx - z.x, wz - z.z), z.r, z.r + 30))
    }
    const dist = Math.sqrt(min2)
    const rise = THREE.MathUtils.smoothstep(dist, cfg.riseStart, cfg.riseEnd) * flat
    const roll = 0.5 + 0.5 * Math.sin(wx * 0.012 + 1.7) * Math.cos(wz * 0.01 - 0.6)
    const ridge = 0.5 + 0.5 * Math.sin((wx + wz) * 0.021 + 0.4) * Math.sin(wx * 0.006 - wz * 0.007 + 2.1)
    let h = -0.022 + rise * (roll * cfg.rollAmp + ridge * cfg.ridgeAmp)
    if (cfg.steepAmp > 0) {
      const steep = THREE.MathUtils.smoothstep(dist, 95, 330) * flat
      h += steep * cfg.steepAmp * (0.55 + 0.45 * ridge) * (0.7 + 0.3 * roll)
    }
    const sea = cfg.sea
    if (sea) {
      const len = Math.hypot(sea.direction[0], sea.direction[1]) || 1
      const cx = (this.data.bounds.min.x + this.data.bounds.max.x) / 2
      const cz = (this.data.bounds.min.y + this.data.bounds.max.y) / 2
      const s = (wx - cx) * (sea.direction[0] / len) + (wz - cz) * (sea.direction[1] / len)
      // Flat venue pads (stands, pit, race control) stay dry above the sea.
      const drop = THREE.MathUtils.smoothstep(s, this.seaStart, this.seaStart + sea.drop) * flat
      h = h * (1 - drop) - sea.depth * drop
    }
    return h
  }

  // ---------------------------------------------------------------- road
  private buildRoad(anisotropy: number): void {
    const n = this.data.count
    const maps = createAsphaltMaps(anisotropy)
    const geo = this.ribbon(
      [[0, n]],
      () => ({ off: this.halfW, y: 0.012 }),
      () => ({ off: -this.halfW, y: 0.012 }),
      0,
      3,
      6,
    )
    const tm = this.env.materials
    const mat = new THREE.MeshStandardMaterial({
      map: maps.map,
      bumpMap: maps.bumpMap,
      bumpScale: 0.012,
      roughnessMap: maps.roughnessMap,
      roughness: tm.roadRoughness,
      metalness: this.env.id === 'neon' ? 0.2 : 0.04,
      envMapIntensity: tm.roadEnvMap,
      color: tm.roadColor,
    })
    const mesh = new THREE.Mesh(geo, mat)
    mesh.receiveShadow = true
    this.group.add(mesh)
    this.roadMat = mat
    this.roadDryColor.setHex(tm.roadColor)
    this.roadBaseRough = tm.roadRoughness
    this.roadBaseMetal = this.env.id === 'neon' ? 0.2 : 0.04
    this.roadBaseEnv = tm.roadEnvMap

    // Wet film: a thin glossy water layer over the tarmac. Its opacity follows
    // road wetness, so rain leaves a reflective sheen that dries slowly.
    const wetGeo = this.ribbon(
      [[0, n]],
      () => ({ off: this.halfW - 0.02, y: 0.0138 }),
      () => ({ off: -this.halfW + 0.02, y: 0.0138 }),
      0,
      2,
      2,
    )
    this.roadWetMat = new THREE.MeshStandardMaterial({
      color: 0x0b1622,
      roughness: 0.07,
      metalness: 0.5,
      envMapIntensity: 2.4,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    })
    this.roadWetFilm = new THREE.Mesh(wetGeo, this.roadWetMat)
    this.roadWetFilm.receiveShadow = true
    this.roadWetFilm.renderOrder = 2
    this.roadWetFilm.visible = false
    this.group.add(this.roadWetFilm)

    // A darker textured apron gives the tarmac a defined, worn edge.
    const apronMat = new THREE.MeshStandardMaterial({
      map: maps.map,
      color: tm.apronColor,
      roughness: 0.95,
      metalness: 0,
      envMapIntensity: 0.2,
    })
    for (const side of [1, -1] as const) {
      const inner = side * this.halfW
      const outer = side * (this.halfW + 0.58)
      const apron = this.ribbon(
        [[0, n]],
        () => ({ off: Math.max(inner, outer), y: side > 0 ? 0.004 : 0.011 }),
        () => ({ off: Math.min(inner, outer), y: side > 0 ? 0.011 : 0.004 }),
        0,
        0.16,
        9,
      )
      const m = new THREE.Mesh(apron, apronMat)
      m.receiveShadow = true
      this.group.add(m)
    }

    // Subtle rubbered-in racing line: follows the inside of each corner.
    let offsets = new Array<number>(n)
    for (let i = 0; i < n; i++) offsets[i] = clamp(this.data.curvature[i] * 150, -3.1, 3.1)
    for (let pass = 0; pass < 2; pass++) {
      const next = new Array<number>(n)
      for (let i = 0; i < n; i++) {
        let sum = 0
        let weight = 0
        for (let j = -6; j <= 6; j++) {
          const w = 7 - Math.abs(j)
          sum += offsets[((i + j) % n + n) % n] * w
          weight += w
        }
        next[i] = sum / weight
      }
      offsets = next
    }
    const rubberGeo = this.ribbon(
      [[0, n]],
      (i) => ({ off: offsets[i] + 1.5, y: 0.0132 }),
      (i) => ({ off: offsets[i] - 1.5, y: 0.0132 }),
      0,
      1,
      5.5,
    )
    const rubber = new THREE.Mesh(
      rubberGeo,
      new THREE.MeshBasicMaterial({
        map: createRubberTexture(anisotropy),
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }),
    )
    rubber.renderOrder = 1
    this.group.add(rubber)

    if (tm.roadWet) this.buildWetPatches()
    this.buildRunOff(anisotropy)
  }

  /** Glossy wet patches that catch neon light on the night city circuit. */
  private buildWetPatches(): void {
    const mat = new THREE.MeshStandardMaterial({
      color: 0x0a1026,
      roughness: 0.04,
      metalness: 0.68,
      envMapIntensity: 2.2,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    })
    const ranges: Array<[number, number]> = [
      [18, 42],
      [92, 112],
      [156, 176],
      [238, 262],
      [318, 342],
      [352, 372],
      [482, 506],
      [522, 542],
      [598, 622],
      [708, 736],
    ]
    ranges.forEach(([s, e], k) => {
      const side = k % 2 === 0 ? -1 : 1
      const cOff = side * (1.3 + (k % 3) * 0.95)
      const a = cOff + 1.3
      const b = cOff - 1.3
      const geo = this.flatRibbon([[s, e]], () => Math.max(a, b), () => Math.min(a, b), 0.0144, 0, 1, 4)
      const mesh = new THREE.Mesh(geo, mat)
      mesh.renderOrder = 2
      this.group.add(mesh)
    })
  }

  /** Gravel run-off areas on the outside of corners, filling to the barrier. */
  private buildRunOff(anisotropy: number): void {
    const n = this.data.count
    const runs = this.cornerRuns(4, 6)
    const tex = createGravelTexture(anisotropy)
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      color: this.env.materials.gravelColor,
      roughness: 1,
      metalness: 0,
      envMapIntensity: 0.12,
    })
    const mod = (i: number) => ((i % n) + n) % n
    for (const side of [1, -1] as const) {
      const ranges: Array<[number, number]> = []
      for (const [s, e] of runs) {
        let segStart = -1
        for (let i = s; i <= e; i++) {
          const outside = side * this.data.curvature[mod(i)] < -0.003
          if (outside && segStart < 0) segStart = i
          if (!outside && segStart >= 0) {
            if (i - segStart >= 4) ranges.push([segStart - 1, i])
            segStart = -1
          }
        }
        if (segStart >= 0 && e - segStart >= 4) ranges.push([segStart - 1, e + 1])
      }
      if (ranges.length === 0) continue
      const inner = side * (this.halfW + 0.5)
      const outer = (i: number) => side * (Math.max(this.halfW + 0.62, this.wallOffset(mod(i), side) - 0.28))
      const geo = this.ribbon(
        ranges,
        (i) => {
          const o = outer(i)
          return { off: Math.max(inner, o), y: inner > o ? 0.0075 : 0.0035 }
        },
        (i) => {
          const o = outer(i)
          return { off: Math.min(inner, o), y: inner > o ? 0.0035 : 0.0075 }
        },
        0,
        2.2,
        2.2,
      )
      const m = new THREE.Mesh(geo, mat)
      m.receiveShadow = true
      this.group.add(m)
    }
  }

  // ------------------------------------------------------------- markings
  private buildMarkings(anisotropy: number): void {
    const lineMat = new THREE.MeshStandardMaterial({
      color: this.env.materials.lineColor,
      roughness: 0.56,
      metalness: 0,
      envMapIntensity: 0.35,
    })
    const n = this.data.count
    // Continuous edge lines on both sides (flatRibbon keeps normals upward).
    for (const side of [1, -1] as const) {
      const geo = this.flatRibbon(
        [[0, n]],
        () => side * (this.halfW - 0.26),
        () => side * (this.halfW - 0.42),
        0.02,
        0,
        1,
        100,
      )
      const mesh = new THREE.Mesh(geo, lineMat)
      mesh.receiveShadow = true
      this.group.add(mesh)
    }

    // Warm pit-lane line along the right edge of the start straight.
    const pitGeo = this.flatRibbon(
      [[700, n + 24]],
      () => -(this.halfW - 0.62),
      () => -(this.halfW - 0.74),
      0.021,
      0,
      1,
      100,
    )
    const pitLine = new THREE.Mesh(
      pitGeo,
      new THREE.MeshStandardMaterial({ color: this.env.materials.orange, roughness: 0.58, metalness: 0, envMapIntensity: 0.3 }),
    )
    pitLine.receiveShadow = true
    this.group.add(pitLine)

    // Start / finish checker band
    const checker = createCheckerTexture(anisotropy)
    checker.repeat.set(1, 1)
    const startGeo = this.ribbon(
      [[n - 1, n + 1]],
      () => ({ off: this.halfW, y: 0.022 }),
      () => ({ off: -this.halfW, y: 0.022 }),
      0,
      4,
      0.95,
    )
    const startMesh = new THREE.Mesh(
      startGeo,
      new THREE.MeshStandardMaterial({
        map: checker,
        roughness: 0.58,
        metalness: 0,
        envMapIntensity: 0.4,
      }),
    )
    startMesh.receiveShadow = true
    this.group.add(startMesh)

    // Starting grid slots behind the line, instanced to keep draw calls low.
    const gridMat = new THREE.MeshStandardMaterial({
      color: this.env.materials.lineColor,
      roughness: 0.6,
      metalness: 0,
    })
    const unitBox = new THREE.BoxGeometry(1, 1, 1)
    // Six opponent slots plus the player slot.
    const fronts = new THREE.InstancedMesh(unitBox, gridMat, 7)
    const ticks = new THREE.InstancedMesh(unitBox, gridMat, 14)
    const dummy = new THREE.Object3D()
    let tickIndex = 0
    for (let k = 0; k < 7; k++) {
      const idx = n - 5 - k * 5
      const side = k % 2 === 0 ? 1 : -1
      const off = side * 2.35
      const yaw = this.data.yawAt(idx)
      const t = this.data.tangents[idx]
      const p = this.data.point(idx, off, 0, new THREE.Vector3())

      dummy.position.copy(p).setY(0.022)
      dummy.rotation.set(0, yaw, 0)
      dummy.scale.set(2.5, 0.006, 0.15)
      dummy.updateMatrix()
      fronts.setMatrixAt(k, dummy.matrix)

      for (const s of [-1, 1]) {
        const pp = this.data.point(idx, off + s * 1.18, 0, new THREE.Vector3())
        pp.addScaledVector(t, -0.48)
        dummy.position.copy(pp).setY(0.022)
        dummy.rotation.set(0, yaw, 0)
        dummy.scale.set(0.13, 0.006, 0.95)
        dummy.updateMatrix()
        ticks.setMatrixAt(tickIndex++, dummy.matrix)
      }
    }
    fronts.receiveShadow = true
    ticks.receiveShadow = true
    fronts.instanceMatrix.needsUpdate = true
    ticks.instanceMatrix.needsUpdate = true
    fronts.computeBoundingSphere()
    ticks.computeBoundingSphere()
    this.group.add(fronts, ticks)
  }

  // ----------------------------------------------------------------- kerbs
  private buildKerbs(anisotropy: number): void {
    const tex = createKerbTexture(anisotropy)
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      color: this.env.materials.kerbColor,
      roughness: 0.6,
      metalness: 0,
      envMapIntensity: 0.4,
    })
    const ranges = this.cornerRuns(5, 8)
    for (const side of [1, -1] as const) {
      const geo = this.profileRibbon(
        ranges,
        side,
        (i) => {
          const k = this.data.curvature[i]
          let outerMag = this.halfW + 1.05
          if (side * k > 0.001) outerMag = Math.min(outerMag, Math.max(this.halfW + 0.55, 1 / Math.abs(k) - 1.3))
          // Raised inner shoulder, flat painted top, then a bevel down to grass.
          return [
            { off: this.halfW - 0.03, y: 0.022 },
            { off: this.halfW + 0.15, y: 0.058 },
            { off: outerMag - 0.12, y: 0.083 },
            { off: outerMag + 0.02, y: 0.04 },
            { off: outerMag + 0.11, y: 0.006 },
          ]
        },
        1.55,
      )
      const mesh = new THREE.Mesh(geo, mat)
      mesh.receiveShadow = true
      this.group.add(mesh)
    }
  }

  // -------------------------------------------------------------- barriers
  private buildBarriers(anisotropy: number, physicsWorld: RAPIER.World): void {
    const n = this.data.count
    const panelTex = createBarrierTexture(anisotropy)
    const tm = this.env.materials
    const panelMat = new THREE.MeshStandardMaterial({
      map: panelTex,
      roughness: 0.56,
      metalness: 0.08,
      envMapIntensity: 0.55,
      side: THREE.DoubleSide,
      emissive: 0xffffff,
      emissiveMap: panelTex,
      emissiveIntensity: tm.barrierEmissive,
    })
    const H = this.barrierHeight
    if (this.data.concreteBarriers) {
      // Street circuit: plain concrete walls with no sponsor panels.
      panelMat.map = null
      panelMat.emissiveMap = null
      panelMat.emissiveIntensity = 0
      panelMat.color.setHex(tm.concrete)
      panelMat.roughness = 0.93
      panelMat.metalness = 0
    }
    const baseMat = new THREE.MeshStandardMaterial({
      color: tm.barrierBase,
      roughness: 0.92,
      metalness: 0,
      envMapIntensity: 0.2,
      side: THREE.DoubleSide,
    })
    const capMat = new THREE.MeshStandardMaterial({
      color: tm.barrierCap,
      roughness: 0.46,
      metalness: 0.3,
      envMapIntensity: 0.6,
    })
    const topMat = new THREE.MeshStandardMaterial({
      color: tm.barrierTop,
      roughness: 0.48,
      metalness: 0.55,
      envMapIntensity: 0.65,
    })
    if (this.env.id === 'neon') {
      const primary = new THREE.MeshStandardMaterial({ color: tm.neonPrimary, emissive: tm.neonPrimary, emissiveIntensity: 2.9, roughness: 0.35 })
      const secondary = new THREE.MeshStandardMaterial({ color: tm.neonSecondary, emissive: tm.neonSecondary, emissiveIntensity: 2.9, roughness: 0.35 })
      for (const side of [1, -1] as const) {
        const stripOff = (i: number) => side * (this.wallOffset(i, side) - 0.06)
        const mid = Math.floor(n / 2)
        this.group.add(new THREE.Mesh(this.wallRibbon([[0, mid]], stripOff, H - 0.074, H - 0.028, 12), primary))
        this.group.add(new THREE.Mesh(this.wallRibbon([[mid, n]], stripOff, H - 0.074, H - 0.028, 12), secondary))
      }
    }

    for (const side of [1, -1] as const) {
      const wall = (i: number) => side * this.wallOffset(i, side)

      // Concrete plinth.
      const plinth = new THREE.Mesh(this.wallRibbon([[0, n]], wall, 0.012, 0.3, 40), baseMat)
      plinth.receiveShadow = true
      this.group.add(plinth)

      // Sponsor panel band (brands repeat every 25.6 m / 8 panels).
      // Right-hand walls run the UV backwards so their sponsors read correctly.
      const panel = new THREE.Mesh(this.wallRibbon([[0, n]], wall, 0.3, H - 0.075, 25.6, 1, 0, side), panelMat)
      panel.castShadow = true
      panel.receiveShadow = true
      this.group.add(panel)

      // Teal cap step toward the track plus a dark steel top face.
      const capOff = (i: number) => side * (this.wallOffset(i, side) - 0.06)
      const cap = new THREE.Mesh(this.wallRibbon([[0, n]], capOff, H - 0.088, H + 0.01, 40, 1), capMat)
      this.group.add(cap)
      const top = new THREE.Mesh(
        this.flatRibbon(
          [[0, n]],
          (i) => side * (this.wallOffset(i, side) + 0.035),
          (i) => side * (this.wallOffset(i, side) - 0.065),
          this.barrierHeight + 0.014,
          0,
          1,
          40,
        ),
        topMat,
      )
      top.receiveShadow = true
      this.group.add(top)
    }

    // Support posts
    const step = 3
    const postsPerSide = Math.ceil(n / step)
    const postGeo = new THREE.BoxGeometry(0.11, H + 0.17, 0.11)
    const postMat = new THREE.MeshStandardMaterial({
      color: 0x262c33,
      roughness: 0.55,
      metalness: 0.6,
    })
    const posts = new THREE.InstancedMesh(postGeo, postMat, postsPerSide * 2)
    const dummy = new THREE.Object3D()
    let pi = 0
    for (const side of [1, -1] as const) {
      for (let i = 0; i < n; i += step) {
        const off = side * (this.wallOffset(i, side) + 0.13)
        this.data.point(i, off, (H + 0.15) / 2, dummy.position)
        dummy.rotation.set(0, this.data.yawAt(i), 0)
        dummy.updateMatrix()
        posts.setMatrixAt(pi++, dummy.matrix)
      }
    }
    posts.count = pi
    posts.castShadow = true
    posts.instanceMatrix.needsUpdate = true
    posts.computeBoundingSphere()
    this.group.add(posts)

    // Static colliders: ground + wall segments
    const fixed = physicsWorld.createRigidBody(RAPIER.RigidBodyDesc.fixed())
    physicsWorld.createCollider(
      RAPIER.ColliderDesc.cuboid(900, 1, 900).setTranslation(0, -1, 0).setFriction(1.0).setRestitution(0),
      fixed,
    )
    const p1 = new THREE.Vector3()
    const p2 = new THREE.Vector3()
    for (const side of [1, -1] as const) {
      for (let i = 0; i < n; i += 4) {
        const j = (i + 4) % n
        this.data.point(i, side * this.wallOffset(i, side), 0, p1)
        this.data.point(j, side * this.wallOffset(j, side), 0, p2)
        const dx = p2.x - p1.x
        const dz = p2.z - p1.z
        const len = Math.hypot(dx, dz)
        if (len < 0.01) continue
        const yaw = Math.atan2(dx, dz)
        const half = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw)
        const wall = physicsWorld.createCollider(
          RAPIER.ColliderDesc.cuboid(WALL_THICKNESS * 0.5, 1.05, len * 0.5 + 0.14)
            .setTranslation((p1.x + p2.x) * 0.5, 1.05, (p1.z + p2.z) * 0.5)
            .setRotation({ x: half.x, y: half.y, z: half.z, w: half.w })
            .setFriction(0.12)
            .setRestitution(0.2),
          fixed,
        )
        this.barrierHandles.add(wall.handle)
      }
    }
  }

  // ----------------------------------------------------------------- fence
  private buildFence(anisotropy: number): void {
    if (!this.data.fence) return
    const n = this.data.count
    const chainTex = createChainLinkTexture(anisotropy)
    const meshMat = new THREE.MeshStandardMaterial({
      map: chainTex,
      alphaTest: 0.34,
      side: THREE.DoubleSide,
      roughness: 0.55,
      metalness: 0.35,
      envMapIntensity: 0.5,
    })
    const steel = new THREE.MeshStandardMaterial({
      color: this.env.materials.fenceSteel,
      roughness: 0.5,
      metalness: 0.55,
      envMapIntensity: 0.6,
    })
    const neonMat =
      this.env.id === 'neon'
        ? new THREE.MeshStandardMaterial({
            color: this.env.materials.neonSecondary,
            emissive: this.env.materials.neonSecondary,
            emissiveIntensity: 2.6,
            roughness: 0.35,
          })
        : null
    for (const side of [1, -1] as const) {
      const off = (i: number) => side * (this.wallOffset(i, side) + 0.2)
      // Alpha-tested wire mesh; mipmaps fade it out naturally at distance.
      const fence = new THREE.Mesh(this.wallRibbon([[0, n]], off, 1.04, 3.95, 1.05, 3), meshMat)
      this.group.add(fence)
      const rail = new THREE.Mesh(this.wallRibbon([[0, n]], off, 3.86, 3.98, 40, 1), steel)
      this.group.add(rail)
      if (neonMat) this.group.add(new THREE.Mesh(this.wallRibbon([[0, n]], off, 3.995, 4.045, 12, 1), neonMat))
    }
    const step = 4
    const postsPerSide = Math.ceil(n / step)
    const posts = new THREE.InstancedMesh(new THREE.BoxGeometry(0.075, 4.0, 0.075), steel, postsPerSide * 2)
    const dummy = new THREE.Object3D()
    let pi = 0
    for (const side of [1, -1] as const) {
      for (let i = 0; i < n; i += step) {
        const off = side * (this.wallOffset(i, side) + 0.215)
        this.data.point(i, off, 2.0, dummy.position)
        dummy.rotation.set(0, this.data.yawAt(i), 0)
        dummy.updateMatrix()
        posts.setMatrixAt(pi++, dummy.matrix)
      }
    }
    posts.count = pi
    posts.instanceMatrix.needsUpdate = true
    posts.computeBoundingSphere()
    this.group.add(posts)
  }

  // ---------------------------------------------------------------- gantry
  private buildGantry(anisotropy: number): void {
    const frame = this.frameBasis(0)
    const gantry = new THREE.Group()
    gantry.position.copy(frame.pos)
    gantry.quaternion.copy(frame.quat)

    const steel = this.mats.steel
    const cream = new THREE.MeshStandardMaterial({
      color: this.env.materials.wall,
      roughness: 0.5,
      metalness: 0.2,
      envMapIntensity: 0.5,
    })
    const teal = this.mats.teal
    const orange = this.orangeMat
    const colX = this.halfW + 1.45
    for (const sx of [-1, 1]) {
      // Foot, teal sleeve with orange band, main column and cream cap.
      const foot = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.34, 1.12), steel)
      foot.position.set(sx * colX, 0.17, 0)
      foot.castShadow = true
      gantry.add(foot)
      const sleeve = new THREE.Mesh(new THREE.BoxGeometry(0.88, 1.0, 0.88), teal)
      sleeve.position.set(sx * colX, 0.82, 0)
      sleeve.castShadow = true
      gantry.add(sleeve)
      const band = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.09, 0.92), orange)
      band.position.set(sx * colX, 1.4, 0)
      gantry.add(band)
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.66, 4.45, 0.66), steel)
      col.position.set(sx * colX, 3.63, 0)
      col.castShadow = true
      gantry.add(col)
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.2, 0.84), cream)
      cap.position.set(sx * colX, 5.9, 0)
      gantry.add(cap)
    }

    const beamW = colX * 2 + 0.9
    const beam = new THREE.Mesh(new THREE.BoxGeometry(beamW, 1.3, 0.62), steel)
    beam.position.set(0, 5.45, 0)
    beam.castShadow = true
    gantry.add(beam)

    // Slim top rail and uprights above the main beam for a truss silhouette.
    const topRail = new THREE.Mesh(new THREE.BoxGeometry(beamW, 0.11, 0.3), cream)
    topRail.position.set(0, 6.24, 0)
    topRail.castShadow = true
    gantry.add(topRail)
    const uprightGeo = new THREE.BoxGeometry(0.07, 0.2, 0.07)
    const uprights = new THREE.InstancedMesh(uprightGeo, steel, 11)
    const dummy = new THREE.Object3D()
    for (let k = 0; k < 11; k++) {
      dummy.position.set(-beamW / 2 + 0.9 + (k * (beamW - 1.8)) / 10, 6.13, 0)
      dummy.rotation.set(0, 0, 0)
      dummy.updateMatrix()
      uprights.setMatrixAt(k, dummy.matrix)
    }
    uprights.instanceMatrix.needsUpdate = true
    uprights.computeBoundingSphere()
    gantry.add(uprights)

    const bannerTex = createGantryTexture(anisotropy)
    const bannerMat = new THREE.MeshStandardMaterial({
      map: bannerTex,
      roughness: 0.52,
      metalness: 0.1,
      emissive: 0xffffff,
      emissiveMap: bannerTex,
      emissiveIntensity: this.env.materials.signEmissive,
    })
    const bw = beamW - 0.35
    const front = new THREE.Mesh(new THREE.PlaneGeometry(bw, 1.16), bannerMat)
    front.position.set(0, 5.45, 0.325)
    gantry.add(front)
    const back = new THREE.Mesh(new THREE.PlaneGeometry(bw, 1.16), bannerMat)
    back.position.set(0, 5.45, -0.325)
    back.rotation.y = Math.PI
    gantry.add(back)

    // Warm LED underline on both sides of the beam.
    const tm = this.env.materials
    const ledMat = new THREE.MeshStandardMaterial({
      color: tm.ledColor,
      emissive: tm.ledEmissive,
      emissiveIntensity: tm.ledIntensity,
      roughness: 0.4,
    })
    for (const sz of [1, -1]) {
      const led = new THREE.Mesh(new THREE.BoxGeometry(beamW * 0.84, 0.05, 0.05), ledMat)
      led.position.set(0, 4.78, sz * 0.34)
      gantry.add(led)
    }

    // Start lights on a dark backing panel, facing the grid.
    const backing = new THREE.Mesh(
      new THREE.BoxGeometry(5.4, 0.66, 0.12),
      new THREE.MeshStandardMaterial({ color: 0x090c0f, roughness: 0.6, metalness: 0.4 }),
    )
    backing.position.set(0, 4.9, -0.36)
    gantry.add(backing)
    const housingMat = new THREE.MeshStandardMaterial({ color: 0x171c21, roughness: 0.5, metalness: 0.5 })
    const housingGeo = new THREE.BoxGeometry(0.38, 0.38, 0.16)
    const bulbGeo = new THREE.SphereGeometry(0.115, 16, 10)
    for (let k = 0; k < 5; k++) {
      const x = (k - 2) * 0.9
      const housing = new THREE.Mesh(housingGeo, housingMat)
      housing.position.set(x, 4.9, -0.44)
      gantry.add(housing)
      const bulb = new THREE.Mesh(bulbGeo, this.startLightMaterial)
      bulb.position.set(x, 4.9, -0.54)
      gantry.add(bulb)
    }
    this.group.add(gantry)
  }

  // ------------------------------------------------------------ grandstand
  private buildGrandstand(anisotropy: number, physicsWorld: RAPIER.World): void {
    this.buildStand(
      {
        idx: 0,
        side: 1,
        offset: this.barrierOff + 9.6,
        width: 34,
        rows: 7,
        detailed: true,
        title: 'APEX RUSH GRANDSTAND',
        subtitle: 'OFFICIAL SEATING  •  START / FINISH',
      },
      anisotropy,
      physicsWorld,
    )
  }

  private buildSatelliteStands(anisotropy: number): void {
    this.buildStand(
      {
        idx: 200,
        side: -1,
        offset: this.barrierOff + 8.8,
        width: 24,
        rows: 5,
        detailed: false,
        title: 'KESTREL TERRACE',
        subtitle: 'EAST LOOP  •  APEX RUSH',
      },
      anisotropy,
    )
    this.buildStand(
      {
        idx: 470,
        side: 1,
        offset: this.barrierOff + 8.8,
        width: 26,
        rows: 5,
        detailed: false,
        title: 'NORTHLINE STAND',
        subtitle: 'NORTH LOOP  •  APEX RUSH',
      },
      anisotropy,
    )
  }

  private standFrame(spec: { idx: number; side: 1 | -1; offset: number }): {
    pos: THREE.Vector3
    quat: THREE.Quaternion
    along: THREE.Vector3
    toward: THREE.Vector3
  } {
    const t = this.data.tangents[spec.idx]
    const l = this.data.lefts[spec.idx]
    const toward = l.clone().multiplyScalar(-spec.side)
    const along = spec.side > 0 ? t.clone() : t.clone().negate()
    const quat = new THREE.Quaternion().setFromRotationMatrix(
      new THREE.Matrix4().makeBasis(along, new THREE.Vector3(0, 1, 0), toward),
    )
    const pos = this.data.point(spec.idx, spec.side * spec.offset, 0, new THREE.Vector3())
    return { pos, quat, along, toward }
  }

  /** Shared grandstand builder. `detailed` adds a 3D crowd; far stands use a crowd texture. */
  private buildStand(spec: StandSpec, anisotropy: number, physicsWorld?: RAPIER.World): void {
    const group = new THREE.Group()
    const frame = this.standFrame(spec)
    group.position.copy(frame.pos)
    group.quaternion.copy(frame.quat)

    const W = spec.width
    const rows = spec.rows
    const depth = 1.06
    const mat = this.mats
    const add = (material: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number, cast = true) =>
      addBox(group, material, w, h, d, x, y, z, cast)

    // Stepped concrete terraces (instanced for one draw call).
    const tiers = new THREE.InstancedMesh(UNIT_BOX, mat.concrete, rows)
    const dummy = new THREE.Object3D()
    for (let k = 0; k < rows; k++) {
      const h = 0.54 * (k + 1)
      dummy.position.set(0, h / 2, -0.2 - k * depth)
      dummy.rotation.set(0, 0, 0)
      dummy.scale.set(W, h, depth + 0.02)
      dummy.updateMatrix()
      tiers.setMatrixAt(k, dummy.matrix)
    }
    tiers.castShadow = true
    tiers.receiveShadow = true
    tiers.instanceMatrix.needsUpdate = true
    tiers.computeBoundingSphere()
    group.add(tiers)

    // Front retaining wall with teal coping and an orange pinstripe.
    add(mat.concrete, W + 0.6, 0.68, 0.36, 0, 0.34, 0.62)
    add(mat.teal, W + 0.66, 0.12, 0.4, 0, 0.72, 0.62)
    add(this.orangeMat, W + 0.62, 0.05, 0.04, 0, 0.5, 0.815, false)

    const backEdge = -0.2 - (rows - 1) * depth - depth / 2

    // Back and side walls.
    add(mat.dark, W, 4.7, 0.32, 0, 2.35, backEdge - 0.2)
    for (const sx of [-1, 1]) {
      const zFront = 0.58
      const zBack = backEdge - 0.25
      add(mat.dark, 0.26, 4.7, zFront - zBack, sx * (W / 2 + 0.03), 2.35, (zFront + zBack) / 2)
    }

    // Cantilever roof, front fascia and roof columns.
    const roofFront = 1.32
    const roofBack = backEdge - 0.65
    const roofDepth = roofFront - roofBack
    const roof = add(mat.dark, W + 2.6, 0.22, roofDepth, 0, 6.1, (roofFront + roofBack) / 2)
    roof.rotation.x = -0.055
    for (const rx of [-W / 2 + 0.7, -W / 6, W / 6, W / 2 - 0.7]) {
      add(mat.steel, 0.26, 6.0, 0.26, rx, 3.0, backEdge + 0.3)
    }
    add(mat.dark, W + 2.6, 0.9, 0.22, 0, 5.95, 1.43)
    add(this.orangeMat, W + 2.62, 0.08, 0.24, 0, 5.52, 1.44, false)
    add(mat.glow, W * 0.8, 0.055, 0.06, 0, 5.49, 1.56, false)

    const signTex = createSignTexture(anisotropy, spec.title, spec.subtitle, {
      bg: '#121b23',
      bg2: '#080d12',
      fg: '#f4ecda',
      accent: '#ffb257',
      width: 1536,
      height: 160,
    })
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(7.2, 0.75),
      createSignMaterial(signTex, this.env.materials.signEmissive + 0.08),
    )
    sign.position.set(0, 5.98, 1.56)
    group.add(sign)

    // Crowd: 3D spectators on the main stand, textured crowd planes farther out.
    if (spec.detailed) {
      const rng = seededRandom(300 + spec.idx)
      const shirtHex = [0x0f5a50, 0xe9dfcc, 0xe2702a, 0xb23a2d, 0x253a55, 0x6c7b8c, 0xd8a342, 0x8b3b49, 0x1f8a7a, 0xcfc3aa]
      const skinHex = [0xe0b08a, 0xc08a62, 0x8f5f40, 0xf0c9a8, 0x74503a, 0xd19b73]
      const items: Array<{ x: number; z: number; topY: number; sw: number; sv: number; rot: number; ci: number; si: number }> = []
      const aisle = W * 0.24
      for (let k = 0; k < rows; k++) {
        const topY = 0.54 * (k + 1)
        const zRow = -0.2 - k * depth + 0.05
        for (let x = -W / 2 + 0.9; x <= W / 2 - 0.9; x += 0.82) {
          if (Math.abs(Math.abs(x) - aisle) < 0.66) continue
          if (rng() < 0.12) continue
          items.push({
            x: x + (rng() - 0.5) * 0.08,
            z: zRow,
            topY,
            sw: 0.86 + rng() * 0.28,
            sv: 0.9 + rng() * 0.16,
            rot: (rng() - 0.5) * 0.35,
            ci: Math.floor(rng() * shirtHex.length),
            si: Math.floor(rng() * skinHex.length),
          })
        }
      }
      const count = Math.max(1, items.length)
      const bodyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.86, metalness: 0 })
      const headMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82, metalness: 0 })
      const bodies = new THREE.InstancedMesh(UNIT_BOX, bodyMat, count)
      const heads = new THREE.InstancedMesh(new THREE.SphereGeometry(0.5, 7, 5), headMat, count)
      const color = new THREE.Color()
      items.forEach((it, i) => {
        dummy.position.set(it.x, it.topY + 0.28 * it.sv, it.z)
        dummy.rotation.set(0, it.rot, 0)
        dummy.scale.set(0.46 * it.sw, 0.56 * it.sv, 0.3)
        dummy.updateMatrix()
        bodies.setMatrixAt(i, dummy.matrix)
        bodies.setColorAt(i, color.setHex(shirtHex[it.ci]))
        dummy.position.set(it.x, it.topY + 0.56 * it.sv + 0.11, it.z + 0.02)
        dummy.scale.set(0.27, 0.29, 0.27)
        dummy.updateMatrix()
        heads.setMatrixAt(i, dummy.matrix)
        heads.setColorAt(i, color.setHex(skinHex[it.si]))
      })
      bodies.count = items.length
      heads.count = items.length
      bodies.instanceMatrix.needsUpdate = true
      heads.instanceMatrix.needsUpdate = true
      if (bodies.instanceColor) bodies.instanceColor.needsUpdate = true
      if (heads.instanceColor) heads.instanceColor.needsUpdate = true
      bodies.computeBoundingSphere()
      heads.computeBoundingSphere()
      group.add(bodies, heads)
    } else {
      const h = 0.54 * rows + 0.8
      const crowd = new THREE.Mesh(new THREE.PlaneGeometry(W - 0.8, h), this.crowdMat)
      crowd.position.set(0, 0.7 + h / 2, 0.42)
      group.add(crowd)
    }

    // Main stand gets a glass press box above the rear of the roof.
    if (spec.detailed) {
      const pz = backEdge + 1.15
      add(mat.dark, 10.6, 0.6, 3.0, 0, 6.2, pz)
      add(mat.wall, 9.8, 1.7, 2.7, 0, 7.25, pz)
      add(mat.glass, 9.86, 0.72, 2.76, 0, 7.42, pz, false)
      add(mat.dark, 10.8, 0.2, 3.2, 0, 8.2, pz)
      add(mat.teal, 0.22, 1.7, 2.74, 0, 7.25, pz, false)
      add(mat.wall, 10.84, 0.08, 3.24, 0, 8.34, pz, false)
    }

    this.noTreeZones.push({ x: frame.pos.x, z: frame.pos.z, r: Math.max(W / 2 + 10, 20) })
    // Preserve the original main grandstand blocker exactly.
    if (physicsWorld) this.addSceneryCollider(physicsWorld, group, 34, 6.4, 7.2, 0, 3.2, -3.2)
    this.group.add(group)
  }

  // ----------------------------------------------------------- pit complex
  private buildPitComplex(anisotropy: number, physicsWorld: RAPIER.World): void {
    const group = new THREE.Group()
    // Local frame: X along the track, Y up, Z pointing from the building to the track.
    const t = this.data.tangents[4]
    const l = this.data.lefts[4]
    const m = new THREE.Matrix4().makeBasis(t.clone().negate(), new THREE.Vector3(0, 1, 0), l.clone())
    group.quaternion.setFromRotationMatrix(m)
    group.position.copy(this.pitCenter)

    const mat = this.mats
    const add = (material: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number, cast = true) =>
      addBox(group, material, w, h, d, x, y, z, cast)

    // Paddock apron
    add(mat.concrete, 52, 0.1, 8.4, 0, 0.05, -1.6, false)
    // Ground floor: dark back wall with glowing garage bays
    add(mat.dark, 44, 3.1, 8.2, 0, 1.55, -6.0)
    for (let i = 0; i < 8; i++) {
      const x = -17.5 + i * 5.0
      add(mat.bay, 3.8, 2.65, 0.12, x, 1.45, -1.86, false)
      add(mat.glow, 2.9, 0.08, 0.12, x, 2.64, -1.78, false)
    }
    for (let i = 0; i < 9; i++) add(mat.wall, 0.6, 3.1, 0.5, -20 + i * 5.0, 1.55, -1.72)
    // Upper storey with a long glass band
    add(mat.wall, 45.2, 2.35, 9.4, 0, 4.3, -5.2)
    add(mat.teal, 45.3, 0.3, 0.14, 0, 3.42, -0.45, false)
    add(mat.glass, 41, 1.25, 0.16, 0, 4.5, -0.42, false)
    for (let i = 0; i <= 10; i++) add(mat.dark, 0.12, 1.25, 0.2, -20.5 + i * 4.1, 4.5, -0.36, false)
    add(mat.dark, 45.2, 0.5, 0.4, 0, 5.25, -0.42)
    for (const sx of [-1, 1]) add(mat.teal, 0.8, 5.4, 0.5, sx * 22.4, 2.7, -0.55)
    // Roof
    add(mat.dark, 47, 0.25, 10.2, 0, 5.6, -4.9)
    add(mat.teal, 47.1, 0.14, 0.24, 0, 5.78, 0.18, false)
    // Roofline sign
    const signTex = createSignTexture(anisotropy, 'APEX RUSH', 'GRAND PRIX CIRCUIT', {
      bg: '#122a2e',
      bg2: '#091214',
      fg: '#f4ecda',
      accent: '#ff9a3c',
    })
    add(mat.dark, 10.5, 2.9, 0.18, -9, 7.3, -0.56)
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(10, 2.5), createSignMaterial(signTex, this.env.materials.signEmissive + 0.1))
    sign.position.set(-9, 7.3, -0.46)
    group.add(sign)
    for (const sx of [-13.4, -4.6]) add(mat.dark, 0.22, 1.5, 0.22, sx, 6.5, -0.7)

    // Timing tower at one end of the pit building
    add(mat.dark, 6.4, 5.8, 6.6, 27, 2.9, -5.2)
    add(mat.glass, 3.2, 2.4, 0.12, 27, 1.45, -1.86, false)
    add(mat.teal, 6.6, 0.35, 6.8, 27, 5.65, -5.2, false)
    add(mat.wall, 5.4, 6.0, 5.6, 27, 8.8, -5.2)
    add(mat.glass, 5.44, 0.7, 5.64, 27, 10.4, -5.2, false)
    add(mat.teal, 0.6, 6.0, 0.16, 27, 8.8, -2.38, false)
    add(mat.wall, 7.5, 0.3, 7.5, 27, 11.9, -5.2)
    add(mat.glass, 7.2, 2.5, 7.2, 27, 13.2, -5.2)
    add(mat.dark, 7.9, 0.3, 7.9, 27, 14.6, -5.2)
    add(mat.teal, 7.96, 0.12, 7.96, 27, 14.8, -5.2, false)
    const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.1, 3.4, 8), mat.steel)
    ant.position.set(29.6, 16.6, -7.2)
    group.add(ant)
    const beacon = new THREE.Mesh(
      new THREE.SphereGeometry(0.17, 12, 8),
      new THREE.MeshStandardMaterial({ color: 0x300604, emissive: 0xff2a14, emissiveIntensity: 2.6, roughness: 0.4 }),
    )
    beacon.position.set(29.6, 18.4, -7.2)
    group.add(beacon)

    this.noTreeZones.push({ x: this.pitCenter.x, z: this.pitCenter.z, r: 36 })
    this.addSceneryCollider(physicsWorld, group, 48, 6, 10.4, 0, 3, -4.9)
    this.addSceneryCollider(physicsWorld, group, 8, 15, 8, 27, 7.5, -5.2)
    this.group.add(group)
  }

  // --------------------------------------------------------- race control
  private buildRaceControl(anisotropy: number, physicsWorld: RAPIER.World): void {
    const idx = 96
    const t = this.data.tangents[idx]
    const l = this.data.lefts[idx]
    const pos = this.data.point(idx, this.barrierOff + 8.0, 0, new THREE.Vector3())
    const group = new THREE.Group()
    // Local frame: X along the track, Z pointing at the track.
    const m = new THREE.Matrix4().makeBasis(t.clone(), new THREE.Vector3(0, 1, 0), l.clone().negate())
    group.quaternion.setFromRotationMatrix(m)
    group.position.copy(pos)

    const mat = this.mats
    const add = (material: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number, cast = true) =>
      addBox(group, material, w, h, d, x, y, z, cast)

    add(mat.wall, 7.4, 3.3, 5.2, 0, 1.65, 0)
    add(mat.dark, 1.2, 2.2, 0.12, -1.7, 1.1, 2.64, false)
    add(mat.glass, 2.2, 0.8, 0.14, 1.5, 1.9, 2.62, false)
    add(mat.wall, 6.2, 2.6, 4.2, 0, 4.6, 0)
    add(mat.glass, 6.26, 1.05, 4.26, 0, 4.75, 0, false)
    add(mat.teal, 7.6, 0.4, 5.5, 0, 6.1, 0)
    add(mat.dark, 7.9, 0.22, 5.8, 0, 6.4, 0)
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 2.2, 6), mat.dark)
    mast.position.set(2.6, 7.5, -1.6)
    group.add(mast)

    const signTex = createSignTexture(anisotropy, 'RACE CONTROL', 'APEX RUSH', {
      bg: '#0f1c20',
      bg2: '#091114',
      fg: '#f4ecda',
      accent: '#ff9a3c',
    })
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(4.0, 1.0), createSignMaterial(signTex, this.env.materials.signEmissive + 0.05))
    sign.position.set(0, 5.62, 2.17)
    group.add(sign)

    this.noTreeZones.push({ x: pos.x, z: pos.z, r: 13 })
    this.addSceneryCollider(physicsWorld, group, 8, 6.6, 5.8, 0, 3.3, 0)
    this.group.add(group)
  }

  // ------------------------------------------------------------ billboards
  private buildBoards(anisotropy: number, physicsWorld: RAPIER.World): void {
    const specs: Array<{ idx: number; side: 1 | -1; brand: number }> = [
      { idx: 14, side: -1, brand: 1 },
      { idx: 44, side: -1, brand: 5 },
      { idx: 86, side: -1, brand: 2 },
      { idx: 150, side: 1, brand: 4 },
      { idx: 250, side: -1, brand: 6 },
      { idx: 300, side: 1, brand: 3 },
      { idx: 360, side: -1, brand: 7 },
      { idx: 400, side: 1, brand: 1 },
      { idx: 520, side: -1, brand: 0 },
      { idx: 540, side: 1, brand: 0 },
      { idx: 620, side: 1, brand: 2 },
      { idx: 690, side: -1, brand: 1 },
      { idx: 730, side: 1, brand: 5 },
    ]
    const legacyKeys = new Set(['14:-1', '86:-1', '300:1', '540:1', '690:-1'])
    const up = new THREE.Vector3(0, 1, 0)
    const atlas = createAdAtlas(anisotropy)
    const faceMat = new THREE.MeshStandardMaterial({
      map: atlas,
      roughness: 0.52,
      metalness: 0.05,
      envMapIntensity: 0.55,
      emissive: 0xffffff,
      emissiveMap: atlas,
      emissiveIntensity: this.env.materials.boardEmissive,
    })
    const pos: number[] = []
    const uv: number[] = []
    const index: number[] = []
    const frames: Array<{ center: THREE.Vector3; quat: THREE.Quaternion; along: THREE.Vector3; toward: THREE.Vector3 }> = []
    for (const sp of specs) {
      const t = this.data.tangents[sp.idx]
      const l = this.data.lefts[sp.idx]
      const along = t.clone().multiplyScalar(sp.side)
      const toward = l.clone().multiplyScalar(-sp.side)
      const quat = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(along, up.clone(), toward))
      const center = this.data.point(sp.idx, sp.side * (this.barrierOff + 1.6), 0, new THREE.Vector3())
      frames.push({ center, quat, along, toward })
      const [u0, v0, u1, v1] = adAtlasUv(sp.brand)
      const w = 5.0
      const h = 1.25
      const faceCenter = center.clone().addScaledVector(up, 2.2).addScaledVector(toward, 0.055)
      const corners: Array<[number, number, number, number]> = [
        [-1, -1, u0, v0],
        [1, -1, u1, v0],
        [1, 1, u1, v1],
        [-1, 1, u0, v1],
      ]
      const base = pos.length / 3
      for (const [sx, sy, u, v] of corners) {
        const q = faceCenter.clone().addScaledVector(along, (sx * w) / 2).addScaledVector(up, (sy * h) / 2)
        pos.push(q.x, q.y, q.z)
        uv.push(u, v)
      }
      index.push(base, base + 1, base + 2, base, base + 2, base + 3)
    }
    const faceGeo = new THREE.BufferGeometry()
    faceGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    faceGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
    faceGeo.setIndex(index)
    faceGeo.computeVertexNormals()
    this.group.add(new THREE.Mesh(faceGeo, faceMat))

    // Shared frames and legs (instanced).
    const count = specs.length
    const backs = new THREE.InstancedMesh(UNIT_BOX, this.mats.dark, count)
    const legs = new THREE.InstancedMesh(UNIT_BOX, this.mats.steel, count * 2)
    const dummy = new THREE.Object3D()
    frames.forEach((f, i) => {
      dummy.position.copy(f.center).addScaledVector(f.toward, -0.04).setY(2.2)
      dummy.quaternion.copy(f.quat)
      dummy.scale.set(5.3, 1.45, 0.1)
      dummy.updateMatrix()
      backs.setMatrixAt(i, dummy.matrix)
      for (const sx of [-1.9, 1.9]) {
        dummy.position.copy(f.center).addScaledVector(f.along, sx).addScaledVector(f.toward, -0.06).setY(1.25)
        dummy.quaternion.copy(f.quat)
        dummy.scale.set(0.14, 2.5, 0.14)
        dummy.updateMatrix()
        legs.setMatrixAt(i * 2 + (sx > 0 ? 1 : 0), dummy.matrix)
      }
      // Keep the five original billboard blockers identical for physics/audio.
      const key = `${specs[i].idx}:${specs[i].side}`
      if (legacyKeys.has(key)) {
        const g = new THREE.Group()
        g.position.copy(f.center)
        g.quaternion.copy(f.quat)
        this.addSceneryCollider(physicsWorld, g, 5.4, 3, 0.24, 0, 1.5, -0.03)
      }
    })
    backs.castShadow = true
    backs.receiveShadow = true
    legs.castShadow = true
    for (const m of [backs, legs]) {
      m.instanceMatrix.needsUpdate = true
      m.computeBoundingSphere()
      this.group.add(m)
    }
  }

  // ---------------------------------------------------------------- bridge
  /** Kestrel bridge: a branded landmark over the north straight. */
  private buildBridge(anisotropy: number): void {
    const idx = 440
    const frame = this.frameBasis(idx)
    const group = new THREE.Group()
    group.position.copy(frame.pos)
    group.quaternion.copy(frame.quat)
    const steel = this.mats.steel
    const cream = new THREE.MeshStandardMaterial({ color: this.env.materials.wall, roughness: 0.5, metalness: 0.2 })
    const xL = this.wallOffset(idx, 1) + 1.05
    const xR = -(this.wallOffset(idx, -1) + 1.05)
    const beamW = xL - xR + 2.2
    const beamX = (xL + xR) / 2
    for (const cx of [xR, xL]) {
      const foot = new THREE.Mesh(UNIT_BOX, steel)
      foot.position.set(cx, 0.16, 0)
      foot.scale.set(1.08, 0.32, 1.08)
      foot.castShadow = true
      group.add(foot)
      const sleeve = new THREE.Mesh(UNIT_BOX, this.mats.teal)
      sleeve.position.set(cx, 0.82, 0)
      sleeve.scale.set(0.86, 1.02, 0.86)
      sleeve.castShadow = true
      group.add(sleeve)
      const band = new THREE.Mesh(UNIT_BOX, this.orangeMat)
      band.position.set(cx, 1.4, 0)
      band.scale.set(0.9, 0.09, 0.9)
      group.add(band)
      const col = new THREE.Mesh(UNIT_BOX, steel)
      col.position.set(cx, 3.62, 0)
      col.scale.set(0.64, 4.4, 0.64)
      col.castShadow = true
      group.add(col)
      const cap = new THREE.Mesh(UNIT_BOX, cream)
      cap.position.set(cx, 5.9, 0)
      cap.scale.set(0.82, 0.18, 0.82)
      group.add(cap)
    }
    const beam = new THREE.Mesh(UNIT_BOX, steel)
    beam.position.set(beamX, 5.52, 0)
    beam.scale.set(beamW, 1.22, 0.5)
    beam.castShadow = true
    group.add(beam)
    const rail = new THREE.Mesh(UNIT_BOX, cream)
    rail.position.set(beamX, 6.23, 0)
    rail.scale.set(beamW, 0.1, 0.24)
    group.add(rail)

    const bridgeTex = createBridgeTexture(anisotropy)
    const bannerMat = new THREE.MeshStandardMaterial({
      map: bridgeTex,
      roughness: 0.52,
      metalness: 0.08,
      emissive: 0xffffff,
      emissiveMap: bridgeTex,
      emissiveIntensity: this.env.materials.signEmissive,
    })
    const bw = beamW - 0.5
    const front = new THREE.Mesh(new THREE.PlaneGeometry(bw, 1.1), bannerMat)
    front.position.set(beamX, 5.52, 0.27)
    group.add(front)
    const back = new THREE.Mesh(new THREE.PlaneGeometry(bw, 1.1), bannerMat)
    back.position.set(beamX, 5.52, -0.27)
    back.rotation.y = Math.PI
    group.add(back)

    const tm = this.env.materials
    const ledMat = new THREE.MeshStandardMaterial({
      color: tm.ledColor,
      emissive: tm.ledEmissive,
      emissiveIntensity: tm.ledIntensity,
      roughness: 0.4,
    })
    for (const sz of [1, -1]) {
      const led = new THREE.Mesh(UNIT_BOX, ledMat)
      led.position.set(beamX, 4.87, sz * 0.28)
      led.scale.set(beamW * 0.78, 0.05, 0.05)
      group.add(led)
    }
    this.noTreeZones.push({ x: frame.pos.x, z: frame.pos.z, r: 11 })
    this.group.add(group)
  }

  // -------------------------------------------------------- trackside props
  private buildTracksideProps(anisotropy: number): void {
    void anisotropy
    const up = new THREE.Vector3(0, 1, 0)
    const dummy = new THREE.Object3D()
    const mat = this.mats

    // --- Floodlight towers
    const towers: Array<[number, 1 | -1]> = [
      [36, -1],
      [128, -1],
      [236, -1],
      [332, 1],
      [500, -1],
      [592, 1],
      [676, -1],
      [742, 1],
    ]
    const tn = towers.length
    const poles = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.14, 0.22, 12.5, 8), mat.steel, tn)
    const headMat = new THREE.MeshStandardMaterial({ color: 0x1b232b, roughness: 0.5, metalness: 0.5 })
    const heads = new THREE.InstancedMesh(UNIT_BOX, headMat, tn)
    const tm = this.env.materials
    const lampMat = new THREE.MeshStandardMaterial({
      color: tm.lampColor,
      emissive: tm.lampEmissive,
      emissiveIntensity: tm.lampIntensity,
      roughness: 0.4,
    })
    this.lightMat = lampMat
    const lamps = new THREE.InstancedMesh(UNIT_BOX, lampMat, tn)
    towers.forEach(([idx, side], i) => {
      const wall = this.wallOffset(idx, side)
      const base = this.data.point(idx, side * (wall + 4.4), 0, new THREE.Vector3())
      const yaw = this.data.yawAt(idx)
      dummy.position.set(base.x, 6.25, base.z)
      dummy.rotation.set(0, yaw, 0)
      dummy.scale.set(1, 1, 1)
      dummy.updateMatrix()
      poles.setMatrixAt(i, dummy.matrix)
      dummy.position.set(base.x, 12.35, base.z)
      dummy.scale.set(2.6, 0.55, 0.55)
      dummy.updateMatrix()
      heads.setMatrixAt(i, dummy.matrix)
      const lp = this.data.point(idx, side * (wall + 4.4 - 0.36), 12.25, new THREE.Vector3())
      dummy.position.copy(lp)
      dummy.scale.set(2.2, 0.3, 0.08)
      dummy.updateMatrix()
      lamps.setMatrixAt(i, dummy.matrix)
      // Real floodlight pool for night and dark rain. Kept at zero in the day
      // and on low effects quality; the emissive lamp head still glows.
      const flood = new THREE.PointLight(tm.lampColor, 0, 64, 1.45)
      flood.position.set(lp.x, 11.7, lp.z)
      this.group.add(flood)
      this.floodLights.push(flood)
      this.noTreeZones.push({ x: base.x, z: base.z, r: 6 })
    })
    poles.castShadow = true
    heads.castShadow = true
    for (const m of [poles, heads, lamps]) {
      m.instanceMatrix.needsUpdate = true
      m.computeBoundingSphere()
      this.group.add(m)
    }

    // --- Marshal huts with a flag pole
    const hutSpots: Array<[number, 1 | -1]> = [
      [132, -1],
      [268, 1],
      [500, 1],
      [612, -1],
    ]
    const hn = hutSpots.length
    const baseMesh = new THREE.InstancedMesh(UNIT_BOX, mat.concrete, hn)
    const cabinMesh = new THREE.InstancedMesh(UNIT_BOX, mat.teal, hn)
    const roofMesh = new THREE.InstancedMesh(UNIT_BOX, mat.wall, hn)
    const bandMesh = new THREE.InstancedMesh(UNIT_BOX, this.orangeMat, hn)
    const winMesh = new THREE.InstancedMesh(UNIT_BOX, mat.glass, hn)
    const flagSpots: Array<{ pos: THREE.Vector3; quat: THREE.Quaternion; baseY: number; topY: number; color: number }> = []
    const flagCols = this.env.materials.flags
    const put = (mesh: THREE.InstancedMesh, i: number, base: THREE.Vector3, quat: THREE.Quaternion, lx: number, ly: number, lz: number, sx: number, sy: number, sz: number) => {
      dummy.position.copy(base).addScaledVector(up, ly)
      dummy.position.x += new THREE.Vector3(lx, 0, lz).applyQuaternion(quat).x
      dummy.position.z += new THREE.Vector3(lx, 0, lz).applyQuaternion(quat).z
      dummy.quaternion.copy(quat)
      dummy.scale.set(sx, sy, sz)
      dummy.updateMatrix()
      mesh.setMatrixAt(i, dummy.matrix)
    }
    hutSpots.forEach(([idx, side], i) => {
      const t = this.data.tangents[idx]
      const l = this.data.lefts[idx]
      const toward = l.clone().multiplyScalar(-side)
      const along = side > 0 ? t.clone() : t.clone().negate()
      const quat = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(along, up.clone(), toward))
      const base = this.data.point(idx, side * (this.wallOffset(idx, side) + 3.4), 0, new THREE.Vector3())
      put(baseMesh, i, base, quat, 0, 0.16, 0, 2.2, 0.32, 2.2)
      put(cabinMesh, i, base, quat, 0, 1.2, 0, 1.85, 1.75, 1.85)
      put(bandMesh, i, base, quat, 0, 0.65, 0, 1.9, 0.12, 1.9)
      put(roofMesh, i, base, quat, 0, 2.18, 0, 2.5, 0.16, 2.5)
      put(winMesh, i, base, quat, 0, 1.6, 0.94, 1.55, 0.55, 0.06)
      const flagBase = base.clone().addScaledVector(toward, 0.7).addScaledVector(along, 1.15).addScaledVector(up, 2.26)
      flagSpots.push({ pos: flagBase, quat, baseY: 2.26, topY: 2.26 + 1.6, color: flagCols[(i + 2) % flagCols.length] })
      this.noTreeZones.push({ x: base.x, z: base.z, r: 6 })
    })
    baseMesh.castShadow = true
    cabinMesh.castShadow = true
    roofMesh.castShadow = true
    for (const m of [baseMesh, cabinMesh, roofMesh, bandMesh, winMesh]) {
      m.instanceMatrix.needsUpdate = true
      m.computeBoundingSphere()
      this.group.add(m)
    }

    // --- Roof flags on the three stands
    const standSpecs: Array<{ idx: number; side: 1 | -1; offset: number; width: number }> = [
      { idx: 0, side: 1, offset: this.barrierOff + 9.6, width: 34 },
      { idx: 200, side: -1, offset: this.barrierOff + 8.8, width: 24 },
      { idx: 470, side: 1, offset: this.barrierOff + 8.8, width: 26 },
    ]
    for (const spec of standSpecs) {
      const f = this.standFrame(spec)
      const count = spec.idx === 0 ? 9 : 5
      for (let j = 0; j < count; j++) {
        const x = -spec.width / 2 + 2 + (j * (spec.width - 4)) / (count - 1)
        const flagBase = f.pos.clone().addScaledVector(f.along, x).addScaledVector(up, 6.34).addScaledVector(f.toward, 1.42)
        flagSpots.push({ pos: flagBase, quat: f.quat.clone(), baseY: 0, topY: 2.0, color: flagCols[(j + (spec.idx === 0 ? 0 : 3)) % flagCols.length] })
      }
    }

    // Flag poles and pennants (one draw call each).
    const poleGeo = new THREE.CylinderGeometry(0.035, 0.035, 1, 5)
    const poleMesh = new THREE.InstancedMesh(poleGeo, mat.steel, flagSpots.length)
    const flagGeo = new THREE.BufferGeometry()
    flagGeo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0.27, 0, 1.0, 0, 0, 0, -0.27, 0], 3))
    flagGeo.setIndex([0, 1, 2])
    flagGeo.computeVertexNormals()
    const flagMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.78, metalness: 0, side: THREE.DoubleSide, envMapIntensity: 0.35 })
    const flagMesh = new THREE.InstancedMesh(flagGeo, flagMat, flagSpots.length)
    const color = new THREE.Color()
    flagSpots.forEach((fl, i) => {
      const h = fl.topY - fl.baseY
      dummy.position.copy(fl.pos).addScaledVector(up, h / 2)
      dummy.quaternion.copy(fl.quat)
      dummy.scale.set(1, h, 1)
      dummy.updateMatrix()
      poleMesh.setMatrixAt(i, dummy.matrix)
      dummy.position.copy(fl.pos).addScaledVector(up, h - 0.32).addScaledVector(up, 0)
      const along = new THREE.Vector3(1, 0, 0).applyQuaternion(fl.quat)
      dummy.position.addScaledVector(along, 0.1)
      dummy.quaternion.copy(fl.quat)
      dummy.scale.set(1.05, 1.05, 1.05)
      dummy.updateMatrix()
      flagMesh.setMatrixAt(i, dummy.matrix)
      flagMesh.setColorAt(i, color.setHex(fl.color))
    })
    poleMesh.instanceMatrix.needsUpdate = true
    flagMesh.instanceMatrix.needsUpdate = true
    if (flagMesh.instanceColor) flagMesh.instanceColor.needsUpdate = true
    poleMesh.computeBoundingSphere()
    flagMesh.computeBoundingSphere()
    this.group.add(poleMesh, flagMesh)

    // --- Tyre stacks behind the barriers on the outside of corners
    interface Stack { x: number; yaw: number; z: number }
    const stacks: Stack[] = []
    for (const [s, e] of this.cornerRuns(4, 6)) {
      let apex = s
      let best = 0
      for (let i = s; i <= e; i++) {
        const k = Math.abs(this.data.curvature[((i % this.data.count) + this.data.count) % this.data.count])
        if (k > best) {
          best = k
          apex = i
        }
      }
      const kApex = this.data.curvature[((apex % this.data.count) + this.data.count) % this.data.count]
      const outside: 1 | -1 = kApex > 0 ? -1 : 1
      for (const dIdx of [-2, 0, 2]) {
        const ii = ((apex + dIdx) % this.data.count + this.data.count) % this.data.count
        for (let col = 0; col < 2; col++) {
          const off = outside * (this.wallOffset(ii, outside) + 0.98 + col * 0.9)
          const p = this.data.point(ii, off, 0, new THREE.Vector3())
          stacks.push({ x: p.x, z: p.z, yaw: this.data.yawAt(ii) })
        }
      }
    }
    const tyreGeo = new THREE.TorusGeometry(0.34, 0.14, 6, 10)
    tyreGeo.rotateX(Math.PI / 2)
    const tyres = new THREE.InstancedMesh(
      tyreGeo,
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88, metalness: 0 }),
      Math.max(1, stacks.length * 3),
    )
    let ti = 0
    stacks.forEach((st, si) => {
      for (let h = 0; h < 3; h++) {
        dummy.position.set(st.x, 0.14 + h * 0.27, st.z)
        dummy.rotation.set(0, st.yaw, 0)
        dummy.scale.set(1, 1, 1)
        dummy.updateMatrix()
        tyres.setMatrixAt(ti, dummy.matrix)
        let hex = 0x1c1e21
        if (h === 2 && si % 6 === 0) hex = 0xb02d24
        else if (h === 2 && si % 9 === 0) hex = 0xe7e0d2
        tyres.setColorAt(ti, color.setHex(hex))
        ti++
      }
    })
    tyres.count = ti
    tyres.instanceMatrix.needsUpdate = true
    if (tyres.instanceColor) tyres.instanceColor.needsUpdate = true
    tyres.computeBoundingSphere()
    this.group.add(tyres)
  }

}
