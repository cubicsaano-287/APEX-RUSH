import * as THREE from 'three'
import { clamp } from '../utils'
import type { CollisionKind, DamageZone, DamageZones } from './DamageState'

/**
 * Localised visual damage attached to the existing car model (CarModel.tilt).
 *
 * - Scuffs, dents and scratches are flat vertex-coloured marks placed on the
 *   real body surface at the contact point (found by a short ray-cast). One
 *   dark mesh carries the soft dent patch and dark scuff lines; one light mesh
 *   carries the bright metal scratches. No textures or shaders are needed.
 * - Player (race LOD) models also get real localised vertex deformation: body
 *   parts close to the impact are cloned once for this car (shared model
 *   geometry is never changed) and pushed inward around the contact point.
 * - Damaged bumpers, side skirts and rear wings add loose trim overlays.
 * - Closed-body cars get cracked-lens overlays on damaged headlights.
 *
 * Everything lives under CarModel.tilt, so it moves, rolls and is disposed
 * with the car. AI cars use the marks and loose trim only (no mesh cloning).
 */

export interface CarDamageHit {
  zoneWeights: DamageZones
  /** Impact severity, 0..1. */
  severity: number
  /** Contact point in car space. */
  localPoint: THREE.Vector3
  /** Unit push direction in car space (points into the car). */
  localDir: THREE.Vector3
  kind: CollisionKind
  primaryZone: DamageZone
}

export interface CarDamageVisualOptions {
  tilt: THREE.Group
  /** True for full-detail player cars only. */
  deform: boolean
  /** Headlight positions in car space (CarModel spec spots). */
  spots: ReadonlyArray<{ x: number; y: number; z: number }>
  /** Cracked-lens overlays are only used on closed-body cars with lamps. */
  lampCracks: boolean
  /** Loose bumper/skirt/wing pieces are only used on closed-body cars. */
  trim: boolean
  /** Current paint colour (hex), used for bent wing overlays. */
  getPaintColor: () => number
}

const TRIM_COLOR = 0x14161a
const MAX_DECALS = 16
const MAX_DEFORMED_PARTS = 10
const UP = new THREE.Vector3(0, 1, 0)
const Z_AXIS = new THREE.Vector3(0, 0, 1)

/** Accumulates flat vertex-coloured triangles (RGBA per vertex). */
class MarkBuilder {
  private readonly positions: number[] = []
  private readonly colors: number[] = []
  private readonly indices: number[] = []

  vertex(x: number, y: number, z: number, r: number, g: number, b: number, a: number): number {
    const i = this.positions.length / 3
    this.positions.push(x, y, z)
    this.colors.push(r, g, b, a)
    return i
  }

  quad(a: number, b: number, c: number, d: number): void {
    this.indices.push(a, b, c, a, c, d)
  }

  triangle(a: number, b: number, c: number): void {
    this.indices.push(a, b, c)
  }

  get empty(): boolean {
    return this.indices.length === 0
  }

  build(tilt: THREE.Group, material: THREE.Material): void {
    if (this.empty) return
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3))
    geo.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 4))
    geo.setIndex(this.indices)
    geo.computeBoundingSphere()
    const mesh = new THREE.Mesh(geo, material)
    mesh.renderOrder = 3
    mesh.userData.damageFx = true
    tilt.add(mesh)
  }
}

const TRIM_THRESHOLDS: Record<DamageZone, number> = {
  front: 0.42,
  rear: 0.42,
  left: 0.5,
  right: 0.5,
}
const WING_THRESHOLD = 0.6

export class CarDamageVisual {
  private readonly tilt: THREE.Group
  private readonly deform: boolean
  private readonly spots: ReadonlyArray<{ x: number; y: number; z: number }>
  private readonly lampCracks: boolean
  private readonly trim: boolean
  private readonly getPaintColor: () => number
  private readonly scuffMat: THREE.MeshBasicMaterial
  private readonly glintMat: THREE.MeshBasicMaterial
  private readonly trimMat: THREE.MeshStandardMaterial
  private paintTrimMat: THREE.MeshStandardMaterial | null = null
  /** Number of surface mark sets added (also the mark budget counter). */
  decalCount = 0
  private deformedParts = 0
  private readonly loose = new Set<string>()
  private readonly lampDone: boolean[] = []
  private readonly rand = this.makeRand(0x51f15e)
  private readonly seed = Math.random() * 100

  private readonly raycaster = new THREE.Raycaster()
  private readonly tmpInvM = new THREE.Matrix4()
  private readonly tmpWorldOut = new THREE.Vector3()
  private readonly tmpWorldGuess = new THREE.Vector3()
  private readonly tmpAlong = new THREE.Vector3()
  private readonly tmpExposed = new THREE.Vector3()
  private readonly tmpOut = new THREE.Vector3()
  private readonly tmpNormal = new THREE.Vector3()
  private readonly tmpAnchor = new THREE.Vector3()
  private readonly tmpT1 = new THREE.Vector3()
  private readonly tmpT2 = new THREE.Vector3()
  private readonly tmpRayFrom = new THREE.Vector3()
  private readonly tmpRayDir = new THREE.Vector3()
  private readonly tmpOffset = new THREE.Vector3()
  private readonly boxGeo = new THREE.BoxGeometry(1, 1, 1)

  constructor(options: CarDamageVisualOptions) {
    this.tilt = options.tilt
    this.deform = options.deform
    this.spots = options.spots
    this.lampCracks = options.lampCracks
    this.trim = options.trim
    this.getPaintColor = options.getPaintColor
    const markOpts: THREE.MeshBasicMaterialParameters = {
      color: 0xffffff,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
      side: THREE.DoubleSide,
    }
    this.scuffMat = new THREE.MeshBasicMaterial(markOpts)
    this.scuffMat.userData = { keepTextures: true, damageFx: true }
    this.glintMat = new THREE.MeshBasicMaterial(markOpts)
    this.glintMat.userData = { keepTextures: true, damageFx: true }
    this.trimMat = new THREE.MeshStandardMaterial({
      color: TRIM_COLOR,
      roughness: 0.74,
      metalness: 0.22,
    })
    this.trimMat.userData = { keepTextures: true, damageFx: true }
  }

  private makeRand(seed: number): () => number {
    let t = seed >>> 0
    return () => {
      t += 0x6d2b79f5
      let r = Math.imul(t ^ (t >>> 15), 1 | t)
      r ^= r + Math.imul(r ^ (r >>> 7), 61 | r)
      return ((r ^ (r >>> 14)) >>> 0) / 4294967296
    }
  }

  /** Apply one localised hit. `before`/`after` are visual zone damages. */
  addHit(hit: CarDamageHit, before: DamageZones, after: DamageZones): void {
    const sev = clamp(hit.severity, 0, 1)
    const outward = this.tmpOut.copy(hit.localDir).multiplyScalar(-1)
    if (outward.lengthSq() < 1e-6) outward.set(0, 0, -1)
    else outward.normalize()
    const zone = hit.primaryZone
    const weight = clamp(hit.zoneWeights[zone], 0, 1)

    // 1. Real localised deformation first, so marks follow the dented panel.
    if (this.deform && sev >= 0.1 && before[zone] < 0.9) {
      const radius = 0.38 + 0.34 * sev + 0.1 * weight
      let depth = Math.min(0.17, (0.045 + 0.16 * sev) * (0.35 + 0.65 * weight))
      depth *= 1 - before[zone] * 0.45
      this.deformBody(hit.localPoint, hit.localDir, radius, depth)
    }

    // 2. Find the real body surface near the contact point for scuffs/scratches.
    const surface = this.findSurface(hit.localPoint, outward)
    const anchor = this.tmpAnchor.copy(surface ? surface.point : hit.localPoint)
    const normal = this.tmpNormal.copy(surface ? surface.normal : outward)
    anchor.addScaledVector(normal, 0.014)
    if (this.decalCount < MAX_DECALS) {
      this.addSurfaceMarks(anchor, normal, sev, weight, hit)
      this.decalCount += 1
    }

    // 3. Damaged bumpers, skirts and rear wing pieces (closed-body cars).
    if (this.trim) {
      for (const z of ['front', 'rear', 'left', 'right'] as const) {
        if (before[z] < TRIM_THRESHOLDS[z] && after[z] >= TRIM_THRESHOLDS[z]) {
          this.addLoosePiece(z, after[z], hit.localPoint)
        }
      }
      if (before.rear < WING_THRESHOLD && after.rear >= WING_THRESHOLD) {
        this.addWingDamage(after.rear, hit.localPoint)
      }
    }
  }

  // -------------------------------------------------------------- marks
  /** Soft dark dent patch (triangle fan with alpha fading to the rim). */
  private addDentPatch(
    b: MarkBuilder,
    p: THREE.Vector3,
    n: THREE.Vector3,
    t1: THREE.Vector3,
    t2: THREE.Vector3,
    rx: number,
    ry: number,
    alpha: number,
  ): void {
    const seg = 12
    const lift = 0.014
    const ci = b.vertex(
      p.x + n.x * lift,
      p.y + n.y * lift,
      p.z + n.z * lift,
      0,
      0,
      0,
      alpha,
    )
    const ring: number[] = []
    for (let i = 0; i < seg; i++) {
      const a = (i / seg) * Math.PI * 2
      const rr = 1 + (this.rand() - 0.5) * 0.4
      const ox = Math.cos(a) * rx * rr
      const oy = Math.sin(a) * ry * rr
      ring.push(
        b.vertex(
          p.x + t1.x * ox + t2.x * oy + n.x * lift,
          p.y + t1.y * ox + t2.y * oy + n.y * lift,
          p.z + t1.z * ox + t2.z * oy + n.z * lift,
          0,
          0,
          0,
          0,
        ),
      )
    }
    for (let i = 0; i < seg; i++) b.triangle(ci, ring[i], ring[(i + 1) % seg])
  }

  /** Thin tapered scratch line on the surface (three cross-sections). */
  private addLine(
    b: MarkBuilder,
    center: THREE.Vector3,
    n: THREE.Vector3,
    t1: THREE.Vector3,
    t2: THREE.Vector3,
    angle: number,
    length: number,
    width: number,
    bend: number,
    r: number,
    g: number,
    bl: number,
    alpha: number,
  ): void {
    const cos = Math.cos(angle)
    const sin = Math.sin(angle)
    const dirX = t1.x * cos + t2.x * sin
    const dirY = t1.y * cos + t2.y * sin
    const dirZ = t1.z * cos + t2.z * sin
    const perX = -t1.x * sin + t2.x * cos
    const perY = -t1.y * sin + t2.y * cos
    const perZ = -t1.z * sin + t2.z * cos
    const lift = 0.016
    const rows: number[] = []
    for (let s = 0; s < 3; s++) {
      const t = s - 1 // -1, 0, 1 along the half length
      const along = t * length * 0.5
      const lateral = bend * length * (1 - t * t)
      const w = width * (s === 1 ? 1 : 0.25)
      const a = s === 1 ? alpha : alpha * 0.08
      const cx = center.x + dirX * along + perX * lateral + n.x * lift
      const cy = center.y + dirY * along + perY * lateral + n.y * lift
      const cz = center.z + dirZ * along + perZ * lateral + n.z * lift
      const l = b.vertex(cx - perX * w, cy - perY * w, cz - perZ * w, r, g, bl, a)
      const rt = b.vertex(cx + perX * w, cy + perY * w, cz + perZ * w, r, g, bl, a)
      rows.push(l, rt)
    }
    // rows: [l0, r0, l1, r1, l2, r2] for s = -1, 0, 1
    b.quad(rows[0], rows[1], rows[3], rows[2])
    b.quad(rows[2], rows[3], rows[5], rows[4])
  }

  private addSurfaceMarks(
    anchor: THREE.Vector3,
    normal: THREE.Vector3,
    sev: number,
    weight: number,
    hit: CarDamageHit,
  ): void {
    const t1 = this.tmpT1.crossVectors(normal, UP)
    if (t1.lengthSq() < 1e-4) t1.set(1, 0, 0)
    t1.normalize()
    const t2 = this.tmpT2.crossVectors(normal, t1).normalize()
    const scuff = new MarkBuilder()
    const glint = new MarkBuilder()

    // Dent / scuff patch, larger and darker for harder hits.
    const rx = (0.22 + 0.26 * sev) * (0.8 + 0.4 * weight)
    const ry = rx * (0.68 + 0.5 * this.rand())
    this.addDentPatch(scuff, anchor, normal, t1, t2, rx, ry, 0.46 + 0.34 * sev)
    if (sev > 0.28) {
      this.addDentPatch(
        scuff,
        anchor,
        normal,
        t1,
        t2,
        rx * 0.5,
        ry * 0.5,
        0.55 + 0.3 * sev,
      )
    }

    // Dark scuffs and bright metal scratches across the damaged patch.
    const darkCount = Math.round(4 + sev * 8 + weight * 2)
    for (let i = 0; i < darkCount; i++) {
      const a = i < darkCount * 0.6 ? (this.rand() - 0.5) * 0.8 : this.rand() * Math.PI * 2
      const ox = (this.rand() - 0.5) * rx * 1.5
      const oy = (this.rand() - 0.5) * ry * 1.5
      this.tmpOffset.copy(anchor).addScaledVector(t1, ox).addScaledVector(t2, oy)
      this.addLine(
        scuff,
        this.tmpOffset,
        normal,
        t1,
        t2,
        a,
        0.08 + this.rand() * (0.16 + 0.24 * sev),
        0.0036 + this.rand() * 0.005,
        (this.rand() - 0.5) * 0.3,
        0.015,
        0.018,
        0.022,
        0.5 + 0.35 * sev,
      )
    }
    const lightCount = Math.round(2 + sev * 5 + weight)
    for (let i = 0; i < lightCount; i++) {
      const a = i < lightCount * 0.65 ? (this.rand() - 0.5) * 0.7 : this.rand() * Math.PI * 2
      const ox = (this.rand() - 0.5) * rx * 1.4
      const oy = (this.rand() - 0.5) * ry * 1.4
      this.tmpOffset.copy(anchor).addScaledVector(t1, ox).addScaledVector(t2, oy)
      this.addLine(
        glint,
        this.tmpOffset,
        normal,
        t1,
        t2,
        a,
        0.07 + this.rand() * (0.14 + 0.2 * sev),
        0.0026 + this.rand() * 0.0034,
        (this.rand() - 0.5) * 0.3,
        0.86,
        0.88,
        0.9,
        0.5 + 0.4 * sev,
      )
    }

    // Longer scrape streaks along the body for side contacts.
    if (hit.zoneWeights.left + hit.zoneWeights.right > 0.3) {
      const along = hit.localPoint.z >= 0 ? -1 : 1
      for (let i = 0; i < 3; i++) {
        this.tmpOffset
          .copy(anchor)
          .addScaledVector(t1, along * (0.14 + this.rand() * 0.28))
          .addScaledVector(t2, (this.rand() - 0.5) * ry)
        this.addLine(
          glint,
          this.tmpOffset,
          normal,
          t1,
          t2,
          (this.rand() - 0.5) * 0.16,
          0.22 + this.rand() * 0.24,
          0.0022 + this.rand() * 0.0024,
          (this.rand() - 0.5) * 0.12,
          0.86,
          0.88,
          0.9,
          0.4 + 0.3 * sev,
        )
        this.addLine(
          scuff,
          this.tmpOffset,
          normal,
          t1,
          t2,
          (this.rand() - 0.5) * 0.16,
          0.2 + this.rand() * 0.22,
          0.003 + this.rand() * 0.003,
          (this.rand() - 0.5) * 0.12,
          0.015,
          0.018,
          0.022,
          0.4 + 0.3 * sev,
        )
      }
    }

    scuff.build(this.tilt, this.scuffMat)
    glint.build(this.tilt, this.glintMat)
  }

  // ------------------------------------------------------ headlights
  /** Add a cracked-lens overlay on damaged headlights (closed-body cars). */
  setHeadlightCracks(left: number, right: number): void {
    if (!this.lampCracks || this.spots.length === 0) return
    const damage = [clamp(left, 0, 1), clamp(right, 0, 1)]
    for (let i = 0; i < this.spots.length; i++) {
      if (this.lampDone[i]) continue
      const s = this.spots[i]
      const d = s.x >= 0 ? damage[0] : damage[1]
      if (d < 0.22) continue
      if (this.decalCount >= MAX_DECALS + 4) return
      const surface = this.findLampSurface(s.x, -0.25, 0.45)
      if (!surface) continue
      const anchor = surface.point.clone().addScaledVector(surface.normal, 0.016)
      const normal = surface.normal
      const t1 = this.tmpT1.crossVectors(normal, UP)
      if (t1.lengthSq() < 1e-4) t1.set(1, 0, 0)
      t1.normalize()
      const t2 = this.tmpT2.crossVectors(normal, t1).normalize()
      const dark = new MarkBuilder()
      const glint = new MarkBuilder()
      // Blacked-out lens and radial fractures.
      this.addDentPatch(dark, anchor, normal, t1, t2, 0.115, 0.072, 0.45 + 0.35 * d)
      const rays = 7 + Math.round(d * 3)
      for (let r = 0; r < rays; r++) {
        const a = (r / rays) * Math.PI * 2 + (this.rand() - 0.5) * 0.45
        const len = 0.06 + this.rand() * 0.07 + d * 0.05
        const ox = Math.cos(a) * len * 0.25
        const oy = Math.sin(a) * len * 0.18
        this.tmpOffset.copy(anchor).addScaledVector(t1, ox).addScaledVector(t2, oy)
        this.addLine(glint, this.tmpOffset, normal, t1, t2, a, len, 0.0028, 0, 0.84, 0.88, 0.92, 0.55 + 0.35 * d)
        this.tmpOffset.copy(anchor).addScaledVector(t1, ox + 0.004).addScaledVector(t2, oy - 0.003)
        this.addLine(dark, this.tmpOffset, normal, t1, t2, a, len * 0.95, 0.0032, 0, 0.02, 0.024, 0.03, 0.6 + 0.3 * d)
      }
      dark.build(this.tilt, this.scuffMat)
      glint.build(this.tilt, this.glintMat)
      this.lampDone[i] = true
      this.decalCount += 1
    }
  }

  /**
   * Find the front-most body surface around a lamp position. The model spec
   * lamp coordinates are approximate, so the lamp height is scanned across
   * the nose and the most forward panel wins.
   */
  private findLampSurface(
    x: number,
    yMin: number,
    yMax: number,
  ): { point: THREE.Vector3; normal: THREE.Vector3 } | null {
    let best: { point: THREE.Vector3; normal: THREE.Vector3 } | null = null
    for (let y = yMin; y <= yMax + 1e-6; y += 0.04) {
      const guess = this.tmpRayFrom.set(x, y, 2.7)
      const s = this.findSurface(guess, Z_AXIS, false)
      if (!s || s.point.z < 0.5) continue
      if (!best || s.point.z > best.point.z) {
        best = { point: s.point.clone(), normal: s.normal.clone() }
      }
    }
    return best
  }

  // -------------------------------------------------------- deformation
  private deformBody(
    point: THREE.Vector3,
    dir: THREE.Vector3,
    radius: number,
    depth: number,
  ): void {
    // Imported models keep their body meshes inside a nested group, so collect
    // every body mesh under tilt (overlay marks/trim are skipped below).
    const meshes: THREE.Mesh[] = []
    this.tilt.traverse((obj) => {
      const m = obj as THREE.Mesh
      if (m.isMesh && !m.userData.damageFx) meshes.push(m)
    })
    const r2 = radius * radius

    // Crumple noise basis: two vectors perpendicular to the push direction.
    const t1 = this.tmpT1.crossVectors(dir, UP)
    if (t1.lengthSq() < 1e-4) t1.set(1, 0, 0)
    t1.normalize()
    const t2 = this.tmpT2.crossVectors(dir, t1).normalize()
    const seed = this.seed

    for (let c = 0; c < meshes.length; c++) {
      if (this.deformedParts >= MAX_DEFORMED_PARTS) break
      const mesh = meshes[c]
      const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material
      if (!mat || mat.transparent) continue
      let geo = mesh.geometry as THREE.BufferGeometry
      if (!geo.boundingSphere) geo.computeBoundingSphere()
      const bs = geo.boundingSphere
      if (!bs) continue
      const reach = radius + bs.radius
      if (bs.center.distanceToSquared(point) > reach * reach) continue

      let posAttr = geo.getAttribute('position') as THREE.BufferAttribute | undefined
      if (!posAttr) continue
      let arr = posAttr.array as Float32Array
      let owned = mesh.userData.damageOwned === true || geo.userData.sharedGeometry !== true
      let touched = false

      for (let i = 0; i < posAttr.count; i++) {
        const i3 = i * 3
        const x = arr[i3]
        const y = arr[i3 + 1]
        const z = arr[i3 + 2]
        const dx = x - point.x
        const dy = y - point.y
        const dz = z - point.z
        const d2 = dx * dx + dy * dy + dz * dz
        if (d2 >= r2) continue

        if (!owned) {
          // Shared imported geometry: clone this part once, for this car only.
          geo = geo.clone()
          mesh.geometry = geo
          mesh.userData.sharedGeometry = false
          mesh.userData.damageOwned = true
          posAttr = geo.getAttribute('position') as THREE.BufferAttribute
          arr = posAttr.array as Float32Array
          owned = true
          this.deformedParts++
        }
        const q = 1 - d2 / r2
        const fall = q * q
        const off = depth * fall
        const n1 = Math.sin(x * 17.13 + y * 31.7 + z * 11.9 + seed) * 0.5
        const n2 = Math.sin(x * 9.31 - y * 23.3 + z * 19.7 + seed * 1.7) * 0.5
        arr[i3] = x + dir.x * off + (t1.x * n1 + t2.x * n2) * off * 0.5
        arr[i3 + 1] = y + dir.y * off + (t1.y * n1 + t2.y * n2) * off * 0.5
        arr[i3 + 2] = z + dir.z * off + (t1.z * n1 + t2.z * n2) * off * 0.5
        touched = true
      }

      if (touched) {
        posAttr.needsUpdate = true
        // Indexed parts keep their smooth normals after recomputing; parts
        // without an index keep authored normals and still show the dent shape.
        if (geo.index) geo.computeVertexNormals()
        geo.computeBoundingSphere()
        geo.computeBoundingBox()
      }
    }
  }

  // --------------------------------------------------------- loose trim
  private addBox(
    parent: THREE.Group,
    scaleX: number,
    scaleY: number,
    scaleZ: number,
    mat: THREE.Material,
    x: number,
    y: number,
    z: number,
    rx: number,
    ry: number,
    rz: number,
  ): THREE.Mesh {
    const mesh = new THREE.Mesh(this.boxGeo, mat)
    mesh.scale.set(scaleX, scaleY, scaleZ)
    mesh.position.set(x, y, z)
    mesh.rotation.set(rx, ry, rz)
    mesh.castShadow = true
    mesh.userData.damageFx = true
    parent.add(mesh)
    return mesh
  }

  private addLoosePiece(zone: DamageZone, damage: number, point: THREE.Vector3): void {
    if (this.loose.has(zone)) return
    this.loose.add(zone)
    const d = clamp(damage, 0, 1)
    const sx = point.x >= 0 ? 1 : -1
    if (zone === 'front') {
      // Drooping front bumper lip, hanging lower on the hit side.
      this.addBox(
        this.tilt,
        1.05 + 0.25 * d,
        0.055,
        0.09,
        this.trimMat,
        sx * (0.2 + 0.12 * d),
        -0.2 - 0.025 * d,
        1.92,
        0.22 + 0.32 * d,
        -sx * 0.1,
        sx * 0.16 * d,
      )
    } else if (zone === 'rear') {
      // Rear diffuser / bumper lower strip pulled away from the body.
      this.addBox(
        this.tilt,
        1.0 + 0.25 * d,
        0.06,
        0.085,
        this.trimMat,
        sx * (0.2 + 0.1 * d),
        -0.19 - 0.025 * d,
        -1.92,
        -(0.24 + 0.3 * d),
        sx * 0.1,
        sx * 0.17 * d,
      )
    } else {
      // Side skirt hanging below the sill on the damaged side.
      const dir = zone === 'left' ? 1 : -1
      this.addBox(
        this.tilt,
        0.065,
        0.05,
        1.05 + 0.3 * d,
        this.trimMat,
        dir * (0.88 + 0.03 * d),
        -0.215 - 0.02 * d,
        point.z * 0.4,
        0.04 * (this.rand() - 0.5),
        0,
        dir * (0.22 + 0.26 * d),
      )
    }
  }

  private addWingDamage(damage: number, point: THREE.Vector3): void {
    if (this.loose.has('wing')) return
    this.loose.add('wing')
    if (!this.paintTrimMat) {
      this.paintTrimMat = new THREE.MeshStandardMaterial({
        color: this.getPaintColor(),
        roughness: 0.4,
        metalness: 0.5,
      })
      this.paintTrimMat.userData = { keepTextures: true, damageFx: true }
    }
    const d = clamp(damage, 0, 1)
    const sx = point.x >= 0 ? 1 : -1
    // Bent wing blade and a hanging endplate on the damaged side.
    this.addBox(
      this.tilt,
      0.85,
      0.024,
      0.2,
      this.paintTrimMat,
      sx * 0.16,
      0.34,
      -1.8,
      0.26 - 0.42 * d,
      sx * 0.14 * d,
      sx * (0.2 + 0.28 * d),
    )
    this.addBox(
      this.tilt,
      0.035,
      0.13,
      0.26,
      this.trimMat,
      sx * (0.55 + 0.07 * d),
      0.28,
      -1.81,
      0.12 * (this.rand() - 0.5),
      sx * 0.22 * d,
      sx * (0.3 + 0.45 * d),
    )
  }

  // ------------------------------------------------------ surface probe
  /**
   * Ray-cast from outside the car toward a local hit guess to find the visible
   * body panel and its normal (both returned in car space). The ray starts in
   * world space at the model's current transform. When `scan` is true, nearby
   * points along the body tangent are tried as well and the most exposed panel
   * wins, so a contact in a wheel arch or panel gap still marks real bodywork.
   * Returns null when no solid panel is found.
   */
  private findSurface(
    guess: THREE.Vector3,
    outward: THREE.Vector3,
    scan = true,
  ): { point: THREE.Vector3; normal: THREE.Vector3 } | null {
    this.tilt.updateWorldMatrix(true, false)
    const m = this.tilt.matrixWorld
    const inv = this.tmpInvM.copy(m).invert()
    const wOut = this.tmpWorldOut.copy(outward).transformDirection(m).normalize()
    const wGuess = this.tmpWorldGuess.copy(guess).applyMatrix4(m)
    const along = this.tmpAlong.crossVectors(outward, UP)
    if (along.lengthSq() < 1e-4) along.set(1, 0, 0)
    along.normalize().transformDirection(m).normalize()
    const shifts = scan ? [0, -0.28, 0.28, -0.56, 0.56, -0.84, 0.84] : [0]
    let bestPoint: THREE.Vector3 | null = null
    let bestNormal: THREE.Vector3 | null = null
    let bestExposed = -Infinity
    for (const shift of shifts) {
      this.tmpRayFrom.copy(wGuess).addScaledVector(along, shift).addScaledVector(wOut, 0.8)
      this.tmpRayDir.copy(wOut).negate()
      this.raycaster.set(this.tmpRayFrom, this.tmpRayDir)
      this.raycaster.near = 0
      this.raycaster.far = 2.0
      const hits = this.raycaster.intersectObjects(this.tilt.children, true)
      for (const h of hits) {
        const mesh = h.object as THREE.Mesh
        if (!mesh.isMesh || mesh.userData.damageFx) continue
        const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material
        if (!mat || (mat as THREE.MeshStandardMaterial).transparent) continue
        if (!h.face) continue
        // Most exposed panel relative to the original guess (outermost skin).
        const exposed = this.tmpExposed.copy(h.point).sub(wGuess).dot(wOut)
        if (exposed <= bestExposed) continue
        const n = this.tmpOffset.copy(h.face.normal).transformDirection(mesh.matrixWorld)
        if (n.lengthSq() < 1e-6) continue
        n.normalize()
        if (n.dot(wOut) < 0) n.negate()
        n.multiplyScalar(0.88).addScaledVector(wOut, 0.12).normalize()
        bestExposed = exposed
        bestPoint = h.point.clone().applyMatrix4(inv)
        bestNormal = n.clone().transformDirection(inv).normalize()
      }
    }
    return bestPoint && bestNormal ? { point: bestPoint, normal: bestNormal } : null
  }
}
