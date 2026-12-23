import * as THREE from 'three'
import RAPIER from '@dimforge/rapier3d'
import { TRACK_HALF_WIDTH } from './trackData'
import type { TrackData } from './trackData'
import {
  createAsphaltTexture,
  createBarrierTexture,
  createCheckerTexture,
  createCrowdTexture,
  createGantryTexture,
  createGrassTexture,
  createKerbTexture,
  createSignTexture,
} from './textures'
import { seededRandom } from './utils'

const HALF_W = TRACK_HALF_WIDTH
const BARRIER_OFFSET = HALF_W + 2.7
const BARRIER_HEIGHT = 1.05
const WALL_THICKNESS = 0.56

type Profile = { off: number; y: number }

function createArchitectureMaterials() {
  return {
    wall: new THREE.MeshStandardMaterial({ color: 0xdcd6ca, roughness: 0.82, metalness: 0.04, envMapIntensity: 0.35 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x232a32, roughness: 0.55, metalness: 0.45, envMapIntensity: 0.6 }),
    teal: new THREE.MeshStandardMaterial({ color: 0x0f5a50, roughness: 0.5, metalness: 0.2, envMapIntensity: 0.6 }),
    concrete: new THREE.MeshStandardMaterial({ color: 0x8b877f, roughness: 0.92, metalness: 0, envMapIntensity: 0.2 }),
    bay: new THREE.MeshStandardMaterial({ color: 0x0a0e12, roughness: 0.7, metalness: 0.2 }),
    glass: new THREE.MeshPhysicalMaterial({ color: 0x0b1518, metalness: 0.55, roughness: 0.07, clearcoat: 1, envMapIntensity: 2.2 }),
    glow: new THREE.MeshStandardMaterial({ color: 0xfff0d2, emissive: 0xffdfa8, emissiveIntensity: 2.0, roughness: 0.4 }),
    steel: new THREE.MeshStandardMaterial({ color: 0x1c232b, roughness: 0.45, metalness: 0.65, envMapIntensity: 0.8 }),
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
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat)
  mesh.position.set(x, y, z)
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
  private readonly data: TrackData
  private readonly wallOffsetLeft: number[] = []
  private readonly wallOffsetRight: number[] = []
  private readonly noTreeZones: Array<{ x: number; z: number; r: number }> = []
  private readonly mats = createArchitectureMaterials()

  constructor(data: TrackData, physicsWorld: RAPIER.World, scene: THREE.Scene, anisotropy: number) {
    this.data = data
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
    this.grandstandCenter = data
      .point(0, BARRIER_OFFSET + 9.5, 0)
      .clone()
    this.pitCenter = data
      .point(4, -(BARRIER_OFFSET + 13.6), 0)
      .clone()
    this.buildGround(anisotropy)
    this.buildRoad(anisotropy)
    this.buildMarkings(anisotropy)
    this.buildKerbs(anisotropy)
    this.buildBarriers(anisotropy, physicsWorld)
    this.buildGantry(anisotropy)
    this.buildGrandstand(anisotropy, physicsWorld)
    this.buildPitComplex(anisotropy, physicsWorld)
    this.buildRaceControl(anisotropy, physicsWorld)
    this.buildBoards(anisotropy, physicsWorld)
    this.buildTrees()
    this.buildHills()

    scene.add(this.group)
  }

  /** Outward offset of the barrier on a given side (+1 left, -1 right). */
  private computeWallOffset(i: number, side: 1 | -1): number {
    const k = this.data.curvature[i]
    let off: number = BARRIER_OFFSET
    if (side * k > 0.001) {
      const maxOff = 1 / Math.abs(k) - 1.35
      off = Math.min(off, Math.max(HALF_W + 0.7, maxOff))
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
    physicsWorld.createCollider(
      RAPIER.ColliderDesc.cuboid(w / 2, h / 2, d / 2)
        .setTranslation(p.x, p.y, p.z)
        .setRotation({ x: q.x, y: q.y, z: q.z, w: q.w })
        .setFriction(0.2),
    )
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
    const tex = createGrassTexture(anisotropy)
    tex.repeat.set(170, 170)
    const geo = new THREE.PlaneGeometry(1700, 1700)
    geo.rotateX(-Math.PI / 2)
    const mesh = new THREE.Mesh(
      geo,
      new THREE.MeshStandardMaterial({
        map: tex,
        roughness: 0.96,
        metalness: 0,
        envMapIntensity: 0.25,
      }),
    )
    mesh.position.set(15, -0.015, 15)
    mesh.receiveShadow = true
    this.group.add(mesh)
  }

  // ---------------------------------------------------------------- road
  private buildRoad(anisotropy: number): void {
    const asphalt = createAsphaltTexture(anisotropy)
    const geo = this.ribbon(
      [[0, this.data.count]],
      () => ({ off: HALF_W, y: 0.012 }),
      () => ({ off: -HALF_W, y: 0.012 }),
      0,
      3,
      6,
    )
    const mat = new THREE.MeshStandardMaterial({
      map: asphalt,
      roughness: 0.84,
      metalness: 0.05,
      envMapIntensity: 0.45,
    })
    const mesh = new THREE.Mesh(geo, mat)
    mesh.receiveShadow = true
    this.group.add(mesh)

    // A slightly darker outer apron gives the tarmac a defined edge.
    const apronMat = new THREE.MeshStandardMaterial({
      color: 0x2c2f33,
      roughness: 0.95,
      metalness: 0,
      envMapIntensity: 0.2,
    })
    for (const side of [1, -1] as const) {
      const apron = this.ribbon(
        [[0, this.data.count]],
        () => ({ off: side * (HALF_W + 0.55), y: 0.004 }),
        () => ({ off: side * HALF_W, y: 0.011 }),
        0,
        1,
        10,
      )
      // Keep winding consistent for both sides.
      if (side < 0) apron.setIndex([...apron.getIndex()!.array].reverse())
      apron.computeVertexNormals()
      const m = new THREE.Mesh(apron, apronMat)
      m.receiveShadow = true
      this.group.add(m)
    }
  }

  // ------------------------------------------------------------- markings
  private buildMarkings(anisotropy: number): void {
    const lineMat = new THREE.MeshStandardMaterial({
      color: 0xe8e2d4,
      roughness: 0.62,
      metalness: 0,
      envMapIntensity: 0.35,
    })
    const n = this.data.count
    for (const side of [1, -1] as const) {
      const geo = this.ribbon(
        [[0, n]],
        () => ({ off: side * (HALF_W - 0.26), y: 0.02 }),
        () => ({ off: side * (HALF_W - 0.42), y: 0.02 }),
        0,
        1,
        100,
      )
      const mesh = new THREE.Mesh(geo, lineMat)
      mesh.receiveShadow = true
      this.group.add(mesh)
    }

    // Start / finish checker band
    const checker = createCheckerTexture(anisotropy)
    checker.repeat.set(1, 1)
    const startGeo = this.ribbon(
      [[n - 1, n + 1]],
      () => ({ off: HALF_W, y: 0.022 }),
      () => ({ off: -HALF_W, y: 0.022 }),
      0,
      4,
      0.95,
    )
    const startMesh = new THREE.Mesh(
      startGeo,
      new THREE.MeshStandardMaterial({
        map: checker,
        roughness: 0.6,
        metalness: 0,
        envMapIntensity: 0.4,
      }),
    )
    startMesh.receiveShadow = true
    this.group.add(startMesh)

    // Starting grid slots behind the line
    const gridMat = new THREE.MeshStandardMaterial({
      color: 0xe8e2d4,
      roughness: 0.65,
      metalness: 0,
    })
    for (let k = 0; k < 6; k++) {
      const idx = n - 5 - k * 5
      const side = k % 2 === 0 ? 1 : -1
      const off = side * 2.35
      const yaw = this.data.yawAt(idx)
      const t = this.data.tangents[idx]
      const p = this.data.point(idx, off, 0, new THREE.Vector3())

      const front = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.006, 0.15), gridMat)
      front.position.copy(p).setY(0.022)
      front.rotation.y = yaw
      front.receiveShadow = true
      this.group.add(front)

      for (const s of [-1, 1]) {
        const tick = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.006, 0.95), gridMat)
        const pp = this.data.point(idx, off + s * 1.18, 0, new THREE.Vector3())
        pp.addScaledVector(t, -0.48)
        tick.position.copy(pp).setY(0.022)
        tick.rotation.y = yaw
        tick.receiveShadow = true
        this.group.add(tick)
      }
    }
  }

  // ----------------------------------------------------------------- kerbs
  private buildKerbs(anisotropy: number): void {
    const n = this.data.count
    const tex = createKerbTexture(anisotropy)
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.55,
      metalness: 0,
      envMapIntensity: 0.4,
    })
    const corner = (i: number) => Math.abs(this.data.curvature[i]) > 1 / 46
    // Find contiguous corner runs with padding, merged when close together.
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
      const ps = s - 5
      const pe = e + 5
      const last = padded[padded.length - 1]
      if (last && ps - last[1] < 8) last[1] = pe
      else padded.push([ps, pe])
    }

    for (const side of [1, -1] as const) {
      const ranges = padded.map(([s, e]) => [s, e] as [number, number])
      const geo = this.ribbon(
        ranges,
        () => ({ off: side * (HALF_W - 0.03), y: 0.022 }),
        (i) => {
          const k = this.data.curvature[i]
          let off = HALF_W + 1.05
          if (side * k > 0.001) off = Math.min(off, Math.max(HALF_W + 0.2, 1 / Math.abs(k) - 1.3))
          return { off: side * off, y: 0.075 }
        },
        0,
        1,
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
    const tex = createBarrierTexture(anisotropy)
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.52,
      metalness: 0.2,
      envMapIntensity: 0.6,
      side: THREE.DoubleSide,
    })

    for (const side of [1, -1] as const) {
      const geo = this.ribbon(
        [[0, n]],
        (i) => ({ off: side * this.wallOffset(i, side), y: 0.012 }),
        (i) => ({ off: side * this.wallOffset(i, side), y: BARRIER_HEIGHT }),
        0,
        1,
        40,
      )
      const mesh = new THREE.Mesh(geo, mat)
      mesh.castShadow = true
      mesh.receiveShadow = true
      this.group.add(mesh)
    }

    // Support posts
    const step = 3
    const postsPerSide = Math.ceil(n / step)
    const postGeo = new THREE.BoxGeometry(0.11, 1.22, 0.11)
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
        this.data.point(i, off, 0.6, dummy.position)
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
        physicsWorld.createCollider(
          RAPIER.ColliderDesc.cuboid(WALL_THICKNESS * 0.5, 1.05, len * 0.5 + 0.14)
            .setTranslation((p1.x + p2.x) * 0.5, 1.05, (p1.z + p2.z) * 0.5)
            .setRotation({ x: half.x, y: half.y, z: half.z, w: half.w })
            .setFriction(0.12)
            .setRestitution(0.2),
          fixed,
        )
      }
    }
  }

  // ---------------------------------------------------------------- gantry
  private buildGantry(anisotropy: number): void {
    const frame = this.frameBasis(0)
    const gantry = new THREE.Group()
    gantry.position.copy(frame.pos)
    gantry.quaternion.copy(frame.quat)

    const steel = new THREE.MeshStandardMaterial({
      color: 0x1c232b,
      roughness: 0.45,
      metalness: 0.65,
      envMapIntensity: 0.8,
    })
    const cream = new THREE.MeshStandardMaterial({
      color: 0xe9dcc2,
      roughness: 0.5,
      metalness: 0.2,
    })
    const colX = HALF_W + 1.45
    for (const sx of [-1, 1]) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.72, 5.6, 0.72), steel)
      col.position.set(sx * colX, 2.8, 0)
      col.castShadow = true
      gantry.add(col)
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.22, 0.86), cream)
      cap.position.set(sx * colX, 5.65, 0)
      gantry.add(cap)
      const foot = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.35, 1.05), steel)
      foot.position.set(sx * colX, 0.175, 0)
      gantry.add(foot)
    }

    const beamW = colX * 2 + 0.9
    const beam = new THREE.Mesh(new THREE.BoxGeometry(beamW, 1.3, 0.62), steel)
    beam.position.set(0, 5.45, 0)
    beam.castShadow = true
    gantry.add(beam)

    const bannerTex = createGantryTexture(anisotropy)
    const bannerMat = new THREE.MeshStandardMaterial({
      map: bannerTex,
      roughness: 0.55,
      metalness: 0.1,
      emissive: 0xffffff,
      emissiveMap: bannerTex,
      emissiveIntensity: 0.22,
    })
    const bw = beamW - 0.35
    const front = new THREE.Mesh(new THREE.PlaneGeometry(bw, 1.16), bannerMat)
    front.position.set(0, 5.45, 0.325)
    gantry.add(front)
    const back = new THREE.Mesh(new THREE.PlaneGeometry(bw, 1.16), bannerMat)
    back.position.set(0, 5.45, -0.325)
    back.rotation.y = Math.PI
    gantry.add(back)

    // Start lights (facing cars that approach the line)
    const housingMat = new THREE.MeshStandardMaterial({ color: 0x0e1114, roughness: 0.6, metalness: 0.4 })
    for (let k = 0; k < 5; k++) {
      const x = (k - 2) * 0.9
      const housing = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.36, 0.14), housingMat)
      housing.position.set(x, 4.9, -0.38)
      gantry.add(housing)
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.115, 16, 10), this.startLightMaterial)
      bulb.position.set(x, 4.9, -0.47)
      gantry.add(bulb)
    }
    this.group.add(gantry)
  }

  // ------------------------------------------------------------ grandstand
  private buildGrandstand(anisotropy: number, physicsWorld: RAPIER.World): void {
    const stand = new THREE.Group()
    // Local frame: X along the straight, Z pointing toward the track.
    const t = this.data.tangents[0]
    const l = this.data.lefts[0]
    const toward = l.clone().negate()
    const m = new THREE.Matrix4().makeBasis(t, new THREE.Vector3(0, 1, 0), toward)
    stand.quaternion.setFromRotationMatrix(m)
    stand.position.copy(this.data.point(0, BARRIER_OFFSET + 9.6, 0))

    const steel = new THREE.MeshStandardMaterial({
      color: 0x232a33,
      roughness: 0.55,
      metalness: 0.45,
    })
    const concrete = new THREE.MeshStandardMaterial({
      color: 0x6f6c65,
      roughness: 0.92,
      metalness: 0,
      envMapIntensity: 0.25,
    })
    const crowdTex = createCrowdTexture(anisotropy)
    crowdTex.repeat.set(1.5, 1)
    const crowdMat = new THREE.MeshStandardMaterial({
      map: crowdTex,
      roughness: 0.95,
      metalness: 0,
      envMapIntensity: 0.2,
    })
    const W = 34
    for (let k = 0; k < 6; k++) {
      const h = 0.58 * (k + 1)
      const tier = new THREE.Mesh(new THREE.BoxGeometry(W, h, 1.1), concrete)
      tier.position.set(0, h / 2, -0.6 - k * 1.05)
      tier.castShadow = true
      tier.receiveShadow = true
      stand.add(tier)
    }
    const crowd = new THREE.Mesh(new THREE.PlaneGeometry(W - 0.5, 4.1), crowdMat)
    crowd.position.set(0, 2.3, 0.0)
    stand.add(crowd)
    const crowdBack = new THREE.Mesh(new THREE.PlaneGeometry(W - 0.5, 4.1), crowdMat)
    crowdBack.position.set(0, 2.3, -6.45)
    crowdBack.rotation.y = Math.PI
    stand.add(crowdBack)

    const backWall = new THREE.Mesh(new THREE.BoxGeometry(W, 4.7, 0.35), steel)
    backWall.position.set(0, 2.35, -6.65)
    stand.add(backWall)
    for (const sx of [-1, 1]) {
      const sideWall = new THREE.Mesh(new THREE.BoxGeometry(0.3, 4.7, 6.2), steel)
      sideWall.position.set(sx * (W / 2), 2.35, -3.5)
      stand.add(sideWall)
    }
    const roof = new THREE.Mesh(new THREE.BoxGeometry(W + 2.4, 0.24, 8.8), steel)
    roof.position.set(0, 6.45, -2.7)
    roof.rotation.x = -0.06
    roof.castShadow = true
    stand.add(roof)
    const fascia = new THREE.Mesh(new THREE.BoxGeometry(W + 2.4, 0.42, 0.18), steel)
    fascia.position.set(0, 6.2, 1.5)
    stand.add(fascia)
    const stripe = new THREE.Mesh(
      new THREE.BoxGeometry(W + 2.2, 0.1, 0.06),
      new THREE.MeshStandardMaterial({ color: 0xe9dcc2, roughness: 0.5 }),
    )
    stripe.position.set(0, 6.2, 1.6)
    stand.add(stripe)

    const postGeo = new THREE.CylinderGeometry(0.14, 0.14, 6.4, 10)
    for (const sx of [-1, 1]) {
      for (const z of [0.9, -5.6]) {
        const post = new THREE.Mesh(postGeo, steel)
        post.position.set(sx * (W / 2 + 0.6), 3.2, z)
        post.castShadow = true
        stand.add(post)
      }
    }
    const strip = new THREE.Mesh(
      new THREE.BoxGeometry(W - 5, 0.07, 0.2),
      new THREE.MeshStandardMaterial({
        color: 0xfff1d6,
        emissive: 0xffe2b0,
        emissiveIntensity: 2.0,
        roughness: 0.4,
      }),
    )
    strip.position.set(0, 6.1, 0.7)
    stand.add(strip)
    this.addSceneryCollider(physicsWorld, stand, 34, 6.4, 7.2, 0, 3.2, -3.2)
    this.group.add(stand)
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
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(10, 2.5), createSignMaterial(signTex, 0.4))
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
    const pos = this.data.point(idx, BARRIER_OFFSET + 8.0, 0, new THREE.Vector3())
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
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(4.0, 1.0), createSignMaterial(signTex, 0.35))
    sign.position.set(0, 5.62, 2.17)
    group.add(sign)

    this.noTreeZones.push({ x: pos.x, z: pos.z, r: 13 })
    this.addSceneryCollider(physicsWorld, group, 8, 6.6, 5.8, 0, 3.3, 0)
    this.group.add(group)
  }

  // ------------------------------------------------------------ billboards
  private buildBoards(anisotropy: number, physicsWorld: RAPIER.World): void {
    const specs = [
      { idx: 14, side: -1 as const, title: 'KESTREL TYRES', sub: 'GRIP FOR EVERY CORNER', bg: '#141c24', fg: '#f2e9d6', accent: '#e9c98d' },
      { idx: 86, side: -1 as const, title: 'VANTA', sub: 'HIGH PERFORMANCE LUBRICANTS', bg: '#0f4a44', fg: '#f2e9d8', accent: '#ffb257' },
      { idx: 300, side: 1 as const, title: 'NORTHLINE', sub: 'PRECISION ENGINEERING', bg: '#ece6d9', fg: '#152024', accent: '#c4271d' },
      { idx: 540, side: 1 as const, title: 'APEX RUSH', sub: 'FEEL THE LIMIT', bg: '#141a21', fg: '#f4ecda', accent: '#ff9a3c' },
      { idx: 690, side: -1 as const, title: 'KESTREL TYRES', sub: 'GRIP FOR EVERY CORNER', bg: '#141c24', fg: '#f2e9d6', accent: '#e9c98d' },
    ]
    const up = new THREE.Vector3(0, 1, 0)
    for (const sp of specs) {
      const t = this.data.tangents[sp.idx]
      const l = this.data.lefts[sp.idx]
      const group = new THREE.Group()
      const along = t.clone().multiplyScalar(sp.side)
      const toward = l.clone().multiplyScalar(-sp.side)
      const m = new THREE.Matrix4().makeBasis(along, up.clone(), toward)
      group.quaternion.setFromRotationMatrix(m)
      group.position.copy(this.data.point(sp.idx, sp.side * (BARRIER_OFFSET + 1.6), 0, new THREE.Vector3()))

      addBox(group, this.mats.dark, 5.3, 1.45, 0.12, 0, 2.2, -0.06)
      const tex = createSignTexture(anisotropy, sp.title, sp.sub, {
        bg: sp.bg,
        bg2: sp.bg,
        fg: sp.fg,
        accent: sp.accent,
      })
      const face = new THREE.Mesh(new THREE.PlaneGeometry(5.0, 1.25), createSignMaterial(tex, 0.22))
      face.position.set(0, 2.2, 0.012)
      group.add(face)
      for (const sx of [-1.9, 1.9]) addBox(group, this.mats.dark, 0.14, 2.5, 0.14, sx, 1.25, -0.08)
      this.addSceneryCollider(physicsWorld, group, 5.4, 3, 0.24, 0, 1.5, -0.03)
      this.group.add(group)
    }
  }

  // ----------------------------------------------------------------- trees
  private buildTrees(): void {
    const data = this.data
    const rng = seededRandom(97)
    const n = data.count
    const minX = data.bounds.min.x - 110
    const maxX = data.bounds.max.x + 110
    const minZ = data.bounds.min.y - 110
    const maxZ = data.bounds.max.y + 110
    const stand = this.grandstandCenter
    const clearTrack = BARRIER_OFFSET + 8
    const trees: Array<{ x: number; z: number; scale: number; conifer: boolean; rot: number }> = []
    let attempts = 0
    while (trees.length < 240 && attempts < 9000) {
      attempts++
      const x = minX + rng() * (maxX - minX)
      const z = minZ + rng() * (maxZ - minZ)
      if (Math.hypot(x - stand.x, z - stand.z) < 30) continue
      let blocked = false
      for (const zone of this.noTreeZones) {
        if (Math.hypot(x - zone.x, z - zone.z) < zone.r) {
          blocked = true
          break
        }
      }
      if (blocked) continue
      let minD = Infinity
      for (let i = 0; i < n; i += 2) {
        const p = data.points[i]
        const dx = p.x - x
        const dz = p.z - z
        const d = dx * dx + dz * dz
        if (d < minD) minD = d
      }
      if (minD < clearTrack * clearTrack) continue
      // Keep the immediate start area readable
      if (Math.hypot(x - data.points[0].x, z - data.points[0].z) < 38) continue
      trees.push({ x, z, scale: 0.8 + rng() * 0.8, conifer: rng() < 0.62, rot: rng() * Math.PI * 2 })
    }

    const conifers = trees.filter((t) => t.conifer)
    const broadleaf = trees.filter((t) => !t.conifer)

    // Trunks
    const trunkGeo = new THREE.CylinderGeometry(0.2, 0.34, 2.8, 6)
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4a3628, roughness: 0.95 })
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, trees.length)
    trunks.castShadow = true
    trunks.receiveShadow = true

    // Conifer foliage
    const coneGeo = new THREE.ConeGeometry(1.55, 5.4, 8)
    coneGeo.translate(0, 2.7, 0)
    const coneMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.95,
      flatShading: true,
      envMapIntensity: 0.2,
    })
    const cones = new THREE.InstancedMesh(coneGeo, coneMat, Math.max(1, conifers.length))
    cones.castShadow = true
    cones.receiveShadow = true

    // Broadleaf foliage
    const blobGeo = new THREE.IcosahedronGeometry(2.1, 1)
    const blobMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.95,
      flatShading: true,
      envMapIntensity: 0.2,
    })
    const blobs = new THREE.InstancedMesh(blobGeo, blobMat, Math.max(1, broadleaf.length))
    blobs.castShadow = true
    blobs.receiveShadow = true

    const dummy = new THREE.Object3D()
    const color = new THREE.Color()
    let ci = 0
    let bi = 0
    trees.forEach((tree, ti) => {
      const s = tree.scale
      dummy.position.set(tree.x, 1.4 * s, tree.z)
      dummy.rotation.set(0, tree.rot, 0)
      dummy.scale.set(s, s, s)
      dummy.updateMatrix()
      trunks.setMatrixAt(ti, dummy.matrix)

      if (tree.conifer) {
        dummy.position.set(tree.x, 1.6 * s, tree.z)
        dummy.rotation.set(0, tree.rot, 0)
        dummy.scale.set(s, s, s)
        dummy.updateMatrix()
        cones.setMatrixAt(ci, dummy.matrix)
        color.setHSL(0.33 + rng() * 0.05, 0.32 + rng() * 0.12, 0.15 + rng() * 0.08)
        cones.setColorAt(ci, color)
        ci++
      } else {
        dummy.position.set(tree.x, 3.4 * s, tree.z)
        dummy.rotation.set(0, tree.rot, 0)
        dummy.scale.set(s * (0.9 + rng() * 0.3), s * (0.85 + rng() * 0.25), s * (0.9 + rng() * 0.3))
        dummy.updateMatrix()
        blobs.setMatrixAt(bi, dummy.matrix)
        const warm = rng()
        if (warm < 0.35) color.setHSL(0.08 + rng() * 0.04, 0.5, 0.32 + rng() * 0.08)
        else color.setHSL(0.2 + rng() * 0.08, 0.36 + rng() * 0.12, 0.24 + rng() * 0.1)
        blobs.setColorAt(bi, color)
        bi++
      }
    })
    trunks.instanceMatrix.needsUpdate = true
    cones.instanceMatrix.needsUpdate = true
    blobs.instanceMatrix.needsUpdate = true
    if (cones.instanceColor) cones.instanceColor.needsUpdate = true
    if (blobs.instanceColor) blobs.instanceColor.needsUpdate = true
    trunks.computeBoundingSphere()
    cones.computeBoundingSphere()
    blobs.computeBoundingSphere()
    cones.count = ci
    blobs.count = bi
    this.group.add(trunks, cones, blobs)
  }

  // ----------------------------------------------------------------- hills
  private buildHills(): void {
    const rng = seededRandom(131)
    const cx = (this.data.bounds.min.x + this.data.bounds.max.x) / 2
    const cz = (this.data.bounds.min.y + this.data.bounds.max.y) / 2
    const matA = new THREE.MeshStandardMaterial({ color: 0x354b5a, roughness: 1, metalness: 0, envMapIntensity: 0.15 })
    const matB = new THREE.MeshStandardMaterial({ color: 0x465d6b, roughness: 1, metalness: 0, envMapIntensity: 0.15 })
    for (let k = 0; k < 14; k++) {
      const angle = (k / 14) * Math.PI * 2 + (rng() - 0.5) * 0.25
      const radius = 640 + rng() * 230
      const height = 65 + rng() * 85
      const base = 170 + rng() * 150
      const geo = new THREE.ConeGeometry(base, height, 7, 1)
      const mesh = new THREE.Mesh(geo, rng() > 0.5 ? matA : matB)
      mesh.position.set(cx + Math.sin(angle) * radius, height / 2 - 8, cz + Math.cos(angle) * radius)
      mesh.rotation.y = rng() * Math.PI
      this.group.add(mesh)
    }
  }
}
