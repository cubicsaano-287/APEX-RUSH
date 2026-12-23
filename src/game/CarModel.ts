import * as THREE from 'three'
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { CAR, PALETTE } from './config'
import { createRoundelTexture } from './textures'

function smooth(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const merged = mergeVertices(geo, 1e-4)
  merged.computeVertexNormals()
  return merged
}

/**
 * Procedural model of "the Kestrel 07": a compact lightweight roadster.
 * Local axes: +Z forward, +Y up, +X left. Origin is the physics body center.
 */
export class CarModel {
  readonly root = new THREE.Group()
  readonly tilt = new THREE.Group()
  private readonly hubs: THREE.Group[] = []
  private readonly spins: THREE.Group[] = []
  private readonly brakeLightMat: THREE.MeshStandardMaterial
  private readonly drlMat: THREE.MeshStandardMaterial

  private readonly paint: THREE.MeshPhysicalMaterial
  private readonly cream: THREE.MeshPhysicalMaterial
  private readonly carbon: THREE.MeshStandardMaterial
  private readonly matte: THREE.MeshStandardMaterial
  private readonly glass: THREE.MeshPhysicalMaterial
  private readonly chrome: THREE.MeshStandardMaterial
  private readonly bronze: THREE.MeshStandardMaterial
  private readonly tire: THREE.MeshStandardMaterial
  private readonly disc: THREE.MeshStandardMaterial
  private readonly caliper: THREE.MeshStandardMaterial
  private readonly darkSteel: THREE.MeshStandardMaterial

  constructor(anisotropy: number) {
    this.paint = new THREE.MeshPhysicalMaterial({
      color: PALETTE.paint,
      metalness: 0.72,
      roughness: 0.3,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      envMapIntensity: 1.35,
    })
    this.cream = new THREE.MeshPhysicalMaterial({
      color: PALETTE.cream,
      metalness: 0.25,
      roughness: 0.42,
      clearcoat: 0.7,
      clearcoatRoughness: 0.18,
      envMapIntensity: 1.0,
    })
    this.carbon = new THREE.MeshStandardMaterial({
      color: PALETTE.carbon,
      metalness: 0.25,
      roughness: 0.55,
      envMapIntensity: 0.45,
    })
    this.matte = new THREE.MeshStandardMaterial({
      color: 0x0b0d0f,
      roughness: 0.72,
      metalness: 0.2,
      envMapIntensity: 0.4,
    })
    this.glass = new THREE.MeshPhysicalMaterial({
      color: PALETTE.glass,
      metalness: 0.55,
      roughness: 0.045,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
      envMapIntensity: 2.5,
    })
    this.chrome = new THREE.MeshStandardMaterial({
      color: PALETTE.chrome,
      metalness: 1.0,
      roughness: 0.18,
      envMapIntensity: 1.5,
    })
    this.bronze = new THREE.MeshStandardMaterial({
      color: PALETTE.bronze,
      metalness: 0.95,
      roughness: 0.3,
      envMapIntensity: 1.35,
      side: THREE.DoubleSide,
    })
    this.tire = new THREE.MeshStandardMaterial({
      color: PALETTE.tire,
      roughness: 0.92,
      metalness: 0.0,
      envMapIntensity: 0.25,
    })
    this.disc = new THREE.MeshStandardMaterial({
      color: 0x9aa0a6,
      metalness: 0.9,
      roughness: 0.35,
      envMapIntensity: 1.1,
    })
    this.caliper = new THREE.MeshStandardMaterial({
      color: PALETTE.caliper,
      roughness: 0.42,
      metalness: 0.35,
      envMapIntensity: 0.8,
    })
    this.darkSteel = new THREE.MeshStandardMaterial({
      color: 0x2a2f35,
      metalness: 0.8,
      roughness: 0.38,
      envMapIntensity: 0.9,
    })
    this.brakeLightMat = new THREE.MeshStandardMaterial({
      color: 0x3a0302,
      emissive: 0xff0603,
      emissiveIntensity: 0.95,
      roughness: 0.3,
    })
    this.drlMat = new THREE.MeshStandardMaterial({
      color: 0xfff6e2,
      emissive: 0xffedc8,
      emissiveIntensity: 2.4,
      roughness: 0.15,
    })

    this.root.add(this.tilt)
    this.buildBody(anisotropy)
    this.buildDetails()
    this.buildWheels()
  }

  private add(
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    x = 0,
    y = 0,
    z = 0,
    rx = 0,
    ry = 0,
    rz = 0,
    parent: THREE.Object3D = this.tilt,
  ): THREE.Mesh {
    const mesh = new THREE.Mesh(geo, mat)
    mesh.position.set(x, y, z)
    mesh.rotation.set(rx, ry, rz)
    mesh.castShadow = true
    parent.add(mesh)
    return mesh
  }

  // ------------------------------------------------------------ main shell
  private buildBody(anisotropy: number): void {
    // Side silhouette extruded across the width (x = car Z, y = car Y).
    const shape = new THREE.Shape()
    shape.moveTo(1.78, -0.2)
    shape.lineTo(-1.62, -0.2)
    shape.quadraticCurveTo(-1.86, -0.2, -1.9, -0.06)
    shape.lineTo(-1.91, 0.05)
    shape.quadraticCurveTo(-1.89, 0.14, -1.74, 0.17)
    shape.lineTo(-1.0, 0.195)
    shape.quadraticCurveTo(-0.7, 0.205, -0.5, 0.18)
    shape.lineTo(0.4, 0.15)
    shape.quadraticCurveTo(0.8, 0.145, 1.0, 0.11)
    shape.lineTo(1.68, 0.035)
    shape.quadraticCurveTo(1.88, 0.0, 1.91, -0.08)
    shape.quadraticCurveTo(1.9, -0.17, 1.78, -0.2)

    const bodyGeo = new THREE.ExtrudeGeometry(shape, {
      depth: 1.3,
      bevelEnabled: true,
      bevelThickness: 0.16,
      bevelSize: 0.11,
      bevelSegments: 6,
      curveSegments: 18,
      steps: 1,
    })
    bodyGeo.translate(0, 0, -0.65)
    bodyGeo.rotateY(-Math.PI / 2)
    this.add(smooth(bodyGeo), this.paint)

    // Bubble canopy (dark glass) + painted targa roof cap
    const canopy = new THREE.SphereGeometry(1, 44, 26)
    canopy.scale(0.64, 0.4, 1.08)
    this.add(canopy, this.glass, 0, 0.16, -0.28)

    const roofCap = new THREE.SphereGeometry(1, 44, 16, 0, Math.PI * 2, 0, Math.PI * 0.33)
    roofCap.scale(0.648, 0.408, 1.086)
    this.add(roofCap, this.paint, 0, 0.16, -0.28)

    // Fender blisters, wheel wells and skirts
    const blisterMat = this.paint.clone()
    blisterMat.side = THREE.DoubleSide
    const blisterGeo = new THREE.CylinderGeometry(0.43, 0.43, 0.28, 30, 1, true, 0, Math.PI)
    blisterGeo.rotateZ(Math.PI / 2)
    const lipGeo = new THREE.TorusGeometry(0.43, 0.036, 10, 30, Math.PI)
    lipGeo.rotateY(Math.PI / 2)
    for (const w of CAR.wheels) {
      const side = Math.sign(w.x)
      this.add(blisterGeo, blisterMat, side * 0.76, -0.1, w.z)
      this.add(lipGeo, this.paint, side * 0.9, -0.1, w.z)
      const well = new THREE.CircleGeometry(0.412, 28)
      this.add(well, this.matte, side * 0.814, -0.1, w.z, 0, (side * Math.PI) / 2, 0)
    }
    for (const side of [-1, 1]) {
      this.add(new THREE.BoxGeometry(0.09, 0.07, 2.0), this.carbon, side * 0.77, -0.3, 0.02)
    }
    this.add(new THREE.BoxGeometry(1.68, 0.03, 0.44), this.carbon, 0, -0.315, 1.8)

    // Hood stripes
    for (const side of [-1, 1]) {
      const stripe = this.add(new THREE.BoxGeometry(0.15, 0.006, 0.72), this.cream, side * 0.105, 0.193, 1.28)
      stripe.rotation.x = 0.11
    }

    // Side roundels
    const roundelMat = new THREE.MeshStandardMaterial({
      map: createRoundelTexture(anisotropy, '07'),
      transparent: true,
      roughness: 0.55,
      metalness: 0.0,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
    for (const side of [-1, 1]) {
      const roundel = new THREE.Mesh(new THREE.CircleGeometry(0.18, 36), roundelMat)
      roundel.position.set(side * 0.812, -0.02, 0.06)
      roundel.rotation.y = (side * Math.PI) / 2
      this.tilt.add(roundel)
    }
  }

  // --------------------------------------------------------------- details
  private buildDetails(): void {
    // Front intakes
    this.add(new THREE.BoxGeometry(1.02, 0.085, 0.06), this.matte, 0, -0.125, 1.985)
    for (const side of [-1, 1]) {
      this.add(new THREE.BoxGeometry(0.22, 0.08, 0.06), this.matte, side * 0.6, -0.1, 1.95)
    }

    // Headlights + daytime running strips
    const lensGeo = new THREE.SphereGeometry(0.1, 20, 14)
    lensGeo.scale(1.55, 0.55, 0.5)
    for (const side of [-1, 1]) {
      this.add(lensGeo, this.drlMat, side * 0.47, 0.035, 1.95)
      this.add(new THREE.BoxGeometry(0.24, 0.018, 0.02), this.drlMat, side * 0.47, -0.04, 1.975)
    }

    // Rear light bar
    for (const side of [-1, 1]) {
      this.add(new THREE.BoxGeometry(0.5, 0.06, 0.04), this.brakeLightMat, side * 0.44, 0.065, -2.005)
    }
    this.add(new THREE.BoxGeometry(0.3, 0.022, 0.035), this.brakeLightMat, 0, 0.065, -2.005)

    // Diffuser and exhausts
    this.add(new THREE.BoxGeometry(1.46, 0.09, 0.36), this.carbon, 0, -0.24, -1.88)
    for (let i = 0; i < 5; i++) {
      this.add(new THREE.BoxGeometry(0.022, 0.13, 0.38), this.carbon, -0.5 + i * 0.25, -0.215, -1.89)
    }
    const pipeGeo = new THREE.CylinderGeometry(0.045, 0.045, 0.18, 16)
    pipeGeo.rotateX(Math.PI / 2)
    for (const side of [-1, 1]) {
      this.add(pipeGeo, this.chrome, side * 0.25, -0.175, -2.0)
    }

    // Rear wing
    for (const side of [-1, 1]) {
      this.add(new THREE.BoxGeometry(0.035, 0.18, 0.12), this.carbon, side * 0.42, 0.3, -1.58)
      this.add(new THREE.BoxGeometry(0.03, 0.2, 0.38), this.cream, side * 0.765, 0.385, -1.7)
    }
    const blade = this.add(new THREE.BoxGeometry(1.52, 0.035, 0.3), this.carbon, 0, 0.4, -1.7)
    blade.rotation.x = 0.12

    // Roll hoops behind the canopy
    const hoopGeo = new THREE.TorusGeometry(0.115, 0.028, 9, 20, Math.PI)
    for (const side of [-1, 1]) {
      this.add(hoopGeo, this.darkSteel, side * 0.27, 0.29, -1.16)
    }

    // Mirrors
    for (const side of [-1, 1]) {
      this.add(new THREE.BoxGeometry(0.12, 0.028, 0.035), this.carbon, side * 0.76, 0.225, 0.46)
      this.add(new THREE.BoxGeometry(0.17, 0.075, 0.11), this.carbon, side * 0.84, 0.255, 0.44)
      const mirror = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 0.055), this.glass)
      mirror.position.set(side * 0.84, 0.255, 0.383)
      mirror.rotation.y = Math.PI
      this.tilt.add(mirror)
    }
  }

  // ---------------------------------------------------------------- wheels
  private buildWheels(): void {
    for (const w of CAR.wheels) {
      const outward = Math.sign(w.x)
      const hub = new THREE.Group()
      hub.position.set(w.x, -0.106, w.z)
      this.root.add(hub)
      this.hubs.push(hub)

      const spin = new THREE.Group()
      hub.add(spin)
      this.spins.push(spin)
      const addWheelPart = (
        geo: THREE.BufferGeometry,
        mat: THREE.Material,
        x = 0,
        y = 0,
        z = 0,
        rx = 0,
        parent: THREE.Object3D = spin,
      ) => {
        const m = new THREE.Mesh(geo, mat)
        m.position.set(x, y, z)
        m.rotation.x = rx
        m.castShadow = true
        parent.add(m)
      }

      // Tire: open tread band and two rounded shoulders (keeps the rim visible)
      const tireGeo = new THREE.CylinderGeometry(0.3, 0.3, 0.215, 36, 1, true)
      tireGeo.rotateZ(Math.PI / 2)
      this.tire.side = THREE.DoubleSide
      addWheelPart(tireGeo, this.tire)
      const shoulderGeo = new THREE.TorusGeometry(0.283, 0.05, 10, 36)
      shoulderGeo.rotateY(Math.PI / 2)
      addWheelPart(shoulderGeo, this.tire, 0.095)
      addWheelPart(shoulderGeo, this.tire, -0.095)

      // Rim
      const barrelGeo = new THREE.CylinderGeometry(0.238, 0.238, 0.2, 32, 1, true)
      barrelGeo.rotateZ(Math.PI / 2)
      addWheelPart(barrelGeo, this.bronze)
      const lipGeo = new THREE.TorusGeometry(0.236, 0.02, 8, 36)
      lipGeo.rotateY(Math.PI / 2)
      addWheelPart(lipGeo, this.bronze, 0.104)
      addWheelPart(lipGeo, this.bronze, -0.104)

      // Five twin spokes
      const spokeGeo = new THREE.BoxGeometry(0.03, 0.215, 0.026)
      for (let k = 0; k < 5; k++) {
        const arm = new THREE.Group()
        arm.rotation.x = (k * Math.PI * 2) / 5
        spin.add(arm)
        for (const s of [-1, 1]) {
          const pair = new THREE.Group()
          pair.rotation.x = s * 0.16
          arm.add(pair)
          addWheelPart(spokeGeo, this.bronze, outward * 0.086, 0.118, 0, 0, pair)
        }
      }

      // Center cap, brake disc, caliper
      const capGeo = new THREE.CylinderGeometry(0.06, 0.06, 0.05, 18)
      capGeo.rotateZ(Math.PI / 2)
      addWheelPart(capGeo, this.darkSteel, outward * 0.1)
      const discGeo = new THREE.CylinderGeometry(0.185, 0.185, 0.026, 28)
      discGeo.rotateZ(Math.PI / 2)
      addWheelPart(discGeo, this.disc, 0)
      const hatGeo = new THREE.CylinderGeometry(0.075, 0.075, 0.045, 16)
      hatGeo.rotateZ(Math.PI / 2)
      addWheelPart(hatGeo, this.darkSteel, outward * 0.012)

      const caliperGeo = new THREE.BoxGeometry(0.08, 0.115, 0.17)
      addWheelPart(caliperGeo, this.caliper, outward * 0.02, 0.06, -0.15, 0.38, hub)
    }
  }

  /** Apply suspension travel, steering and spin reported by the physics controller. */
  updateWheels(steer: number, suspLengths: number[], rotations: number[]): void {
    for (let i = 0; i < CAR.wheels.length; i++) {
      const w = CAR.wheels[i]
      const hub = this.hubs[i]
      hub.position.set(w.x, CAR.wheelConnY - suspLengths[i], w.z)
      hub.rotation.y = w.front ? steer : 0
      this.spins[i].rotation.x = rotations[i]
    }
  }

  /** Visual body roll and pitch for weight transfer. */
  setTilt(roll: number, pitch: number): void {
    this.tilt.rotation.z = roll
    this.tilt.rotation.x = pitch
  }

  setBraking(active: boolean): void {
    const target = active ? 3.4 : 0.95
    this.brakeLightMat.emissiveIntensity += (target - this.brakeLightMat.emissiveIntensity) * 0.35
  }
}
