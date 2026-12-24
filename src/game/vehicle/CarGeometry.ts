import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

/** Helpers for building procedural car bodywork and trim. */

export type Key = readonly [number, number]

/** Smoothly interpolate a 1D value curve through (position, value) keys. */
export function curveValue(keys: readonly Key[], x: number): number {
  const n = keys.length
  if (x <= keys[0][0]) return keys[0][1]
  if (x >= keys[n - 1][0]) return keys[n - 1][1]
  let i = 0
  while (i < n - 2 && x > keys[i + 1][0]) i++
  const p0 = keys[Math.max(0, i - 1)][1]
  const p1 = keys[i][1]
  const p2 = keys[i + 1][1]
  const p3 = keys[Math.min(n - 1, i + 2)][1]
  const span = keys[i + 1][0] - keys[i][0]
  const t = span > 1e-6 ? (x - keys[i][0]) / span : 0
  const t2 = t * t
  const t3 = t2 * t
  return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
}

export interface LoftSection {
  z: number
  /** Ring points from one lower edge, over the top, to the other lower edge. */
  ring: Array<[number, number]>
}

/**
 * Skin a series of cross-sections into a smooth open-bottom surface.
 * Rings must all have the same point count. Optional front/rear caps close
 * the first and last rings with a triangle fan.
 */
export function loftSurface(
  sections: LoftSection[],
  opts: { capFront?: boolean; capRear?: boolean } = {},
): THREE.BufferGeometry {
  const rows = sections.length
  const cols = sections[0].ring.length
  const pos: number[] = []
  const uv: number[] = []
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < cols; j++) {
      const p = sections[i].ring[j]
      pos.push(p[0], p[1], sections[i].z)
      uv.push(j / (cols - 1), i / (rows - 1))
    }
  }
  const idx: number[] = []
  for (let i = 0; i < rows - 1; i++) {
    for (let j = 0; j < cols - 1; j++) {
      const a = i * cols + j
      const b = a + 1
      const c = (i + 1) * cols + j
      const d = c + 1
      idx.push(a, b, c, b, d, c)
    }
  }
  const addCap = (row: number, front: boolean): void => {
    const start = row * cols
    let cx = 0
    let cy = 0
    for (let j = 0; j < cols; j++) {
      cx += pos[(start + j) * 3]
      cy += pos[(start + j) * 3 + 1]
    }
    const ci = pos.length / 3
    const z = sections[row].z
    pos.push(cx / cols, cy / cols, z)
    uv.push(0.5, 0.5)
    for (let j = 0; j < cols - 1; j++) {
      const a = start + j
      const b = a + 1
      if (front) idx.push(ci, a, b)
      else idx.push(ci, b, a)
    }
  }
  if (opts.capFront) addCap(rows - 1, true)
  if (opts.capRear) addCap(0, false)

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  geo.setIndex(idx)
  geo.computeVertexNormals()
  return geo
}

function shapeFromPoints(points: Array<[number, number]>, reverseIfNeeded = true): THREE.Shape {
  let area = 0
  for (let i = 0; i < points.length; i++) {
    const a = points[i]
    const b = points[(i + 1) % points.length]
    area += a[0] * b[1] - b[0] * a[1]
  }
  const pts = reverseIfNeeded && area < 0 ? points.slice().reverse() : points
  const shape = new THREE.Shape()
  pts.forEach((p, i) => (i === 0 ? shape.moveTo(p[0], p[1]) : shape.lineTo(p[0], p[1])))
  shape.closePath()
  return shape
}

/**
 * Extrude a top-view outline (x, z) to a centred slab of the given height.
 * Returns geometry in car coordinates (X width, Y height, Z length).
 */
export function extrudePlan(pointsXZ: Array<[number, number]>, height: number, bevel = 0.01): THREE.BufferGeometry {
  // Shape x maps to X, shape y maps to -Z (rotation about X keeps winding).
  const shape = shapeFromPoints(pointsXZ.map(([x, z]) => [x, -z]))
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.002, height - bevel * 2),
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 8,
  })
  geo.translate(0, 0, -(height - bevel * 2) / 2)
  // (x, y, z) -> (x, z, -y): top-view slab, extruded along Y.
  geo.applyMatrix4(new THREE.Matrix4().set(1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1))
  return geo
}

/**
 * Extrude a side-view outline (z, y) to a centred slab of the given width.
 * Useful for buttresses, wings and other profiles across the car.
 */
export function extrudeSide(pointsZY: Array<[number, number]>, width: number, bevel = 0.01): THREE.BufferGeometry {
  // Shape x maps to -Z, shape y maps to Y; depth maps to X.
  const shape = shapeFromPoints(pointsZY.map(([z, y]) => [-z, y]))
  const depth = Math.max(0.002, width - bevel * 2)
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 8,
  })
  geo.translate(0, 0, -depth / 2)
  geo.rotateY(Math.PI / 2)
  return geo
}

/** Rounded rectangle Shape (centred at 0,0). */
export function roundedRectShape(w: number, h: number, r: number): THREE.Shape {
  const s = new THREE.Shape()
  const x = -w / 2
  const y = -h / 2
  const rad = Math.min(r, w / 2, h / 2)
  s.moveTo(x + rad, y)
  s.lineTo(x + w - rad, y)
  s.quadraticCurveTo(x + w, y, x + w, y + rad)
  s.lineTo(x + w, y + h - rad)
  s.quadraticCurveTo(x + w, y + h, x + w - rad, y + h)
  s.lineTo(x + rad, y + h)
  s.quadraticCurveTo(x, y + h, x, y + h - rad)
  s.lineTo(x, y + rad)
  s.quadraticCurveTo(x, y, x + rad, y)
  return s
}

/** Rounded plate in the XY plane, centred on Z. Faces +/-Z. */
export function roundedPlate(w: number, h: number, depth: number, radius: number, bevel = 0.006): THREE.BufferGeometry {
  const shape = roundedRectShape(w, h, radius)
  const d = Math.max(0.002, depth - bevel * 2)
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: d,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 10,
  })
  geo.translate(0, 0, -d / 2)
  return geo
}

/** Merge several geometries (each already transformed into its final place). */
export function mergeAll(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const clean = geos.map((g) => {
    const out = g.index ? g.toNonIndexed() : g
    // Keep only the attributes shared by every part.
    for (const name of Object.keys(out.attributes)) {
      if (name !== 'position' && name !== 'normal' && name !== 'uv') out.deleteAttribute(name)
    }
    if (!out.getAttribute('normal')) out.computeVertexNormals()
    if (!out.getAttribute('uv')) {
      out.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((out.getAttribute('position').count) * 2), 2))
    }
    return out
  })
  const merged = mergeGeometries(clean, false)
  if (!merged) throw new Error('Could not merge car parts')
  return merged
}

/** Helper to place/transform a geometry in one call. */
export function placed(
  geo: THREE.BufferGeometry,
  p: [number, number, number] = [0, 0, 0],
  r: [number, number, number] = [0, 0, 0],
  s: [number, number, number] = [1, 1, 1],
): THREE.BufferGeometry {
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(p[0], p[1], p[2]),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(r[0], r[1], r[2])),
    new THREE.Vector3(s[0], s[1], s[2]),
  )
  return geo.applyMatrix4(m)
}
