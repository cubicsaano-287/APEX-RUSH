import * as THREE from 'three'
import { PALETTE } from '../config'
import { createCarbonTexture } from '../textures'

export interface CarMaterialSet {
  paint: THREE.MeshPhysicalMaterial
  /** Fixed secondary livery colour (accent stripes, wing endplates). */
  accent: THREE.MeshPhysicalMaterial
  /** Fixed third livery colour (contrast panels). */
  accentAlt: THREE.MeshPhysicalMaterial
  cream: THREE.MeshPhysicalMaterial
  carbon: THREE.MeshStandardMaterial
  matte: THREE.MeshStandardMaterial
  rubber: THREE.MeshStandardMaterial
  glass: THREE.MeshPhysicalMaterial
  lens: THREE.MeshPhysicalMaterial
  chrome: THREE.MeshStandardMaterial
  bronze: THREE.MeshStandardMaterial
  rimDark: THREE.MeshStandardMaterial
  machined: THREE.MeshStandardMaterial
  steel: THREE.MeshStandardMaterial
  disc: THREE.MeshStandardMaterial
  caliper: THREE.MeshPhysicalMaterial
  tire: THREE.MeshStandardMaterial
  drl: THREE.MeshStandardMaterial
  /** Warm emitter behind the clear lens; driven by the day/night cycle. */
  headGlow: THREE.MeshStandardMaterial
  headlight: THREE.MeshPhysicalMaterial
  tail: THREE.MeshStandardMaterial
  amber: THREE.MeshStandardMaterial
}

/** Shared material set for the car builder. Future cars can reuse or extend it. */
export function createCarMaterials(
  anisotropy: number,
  paintColor: number = PALETTE.paint,
  accentColor: number = PALETTE.cream,
  accentAltColor: number = PALETTE.carbon,
): CarMaterialSet {
  const carbonMap = createCarbonTexture(anisotropy)
  return {
    paint: new THREE.MeshPhysicalMaterial({
      color: paintColor,
      metalness: 0.72,
      roughness: 0.24,
      clearcoat: 1.0,
      clearcoatRoughness: 0.035,
      envMapIntensity: 1.55,
    }),
    accent: new THREE.MeshPhysicalMaterial({
      color: accentColor,
      metalness: 0.42,
      roughness: 0.28,
      clearcoat: 0.9,
      clearcoatRoughness: 0.09,
      envMapIntensity: 1.25,
    }),
    accentAlt: new THREE.MeshPhysicalMaterial({
      color: accentAltColor,
      metalness: 0.5,
      roughness: 0.32,
      clearcoat: 0.7,
      clearcoatRoughness: 0.14,
      envMapIntensity: 1.1,
    }),
    cream: new THREE.MeshPhysicalMaterial({
      color: PALETTE.cream,
      metalness: 0.32,
      roughness: 0.3,
      clearcoat: 0.85,
      clearcoatRoughness: 0.12,
      envMapIntensity: 1.2,
    }),
    carbon: new THREE.MeshStandardMaterial({
      color: 0x7c838a,
      map: carbonMap,
      metalness: 0.05,
      roughness: 0.86,
      envMapIntensity: 0.12,
    }),
    matte: new THREE.MeshStandardMaterial({
      color: 0x07090b,
      roughness: 0.82,
      metalness: 0.18,
      envMapIntensity: 0.35,
    }),
    rubber: new THREE.MeshStandardMaterial({
      color: 0x0e0f11,
      roughness: 0.92,
      metalness: 0.0,
      envMapIntensity: 0.22,
    }),
    glass: new THREE.MeshPhysicalMaterial({
      color: 0x081216,
      metalness: 0.62,
      roughness: 0.035,
      clearcoat: 1.0,
      clearcoatRoughness: 0.02,
      envMapIntensity: 2.9,
    }),
    lens: new THREE.MeshPhysicalMaterial({
      color: 0xbfe0ec,
      metalness: 0.12,
      roughness: 0.03,
      clearcoat: 1.0,
      clearcoatRoughness: 0.02,
      envMapIntensity: 2.2,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
    }),
    chrome: new THREE.MeshStandardMaterial({
      color: 0xcbd2d8,
      metalness: 1.0,
      roughness: 0.14,
      envMapIntensity: 1.7,
    }),
    bronze: new THREE.MeshStandardMaterial({
      color: 0xc39460,
      metalness: 0.96,
      roughness: 0.27,
      envMapIntensity: 1.5,
    }),
    rimDark: new THREE.MeshStandardMaterial({
      color: 0x4d3e2d,
      metalness: 0.9,
      roughness: 0.4,
      envMapIntensity: 1.05,
      side: THREE.DoubleSide,
    }),
    machined: new THREE.MeshStandardMaterial({
      color: 0xe4cfad,
      metalness: 1.0,
      roughness: 0.19,
      envMapIntensity: 1.6,
    }),
    steel: new THREE.MeshStandardMaterial({
      color: 0xa4abb1,
      metalness: 0.95,
      roughness: 0.32,
      envMapIntensity: 1.25,
    }),
    disc: new THREE.MeshStandardMaterial({
      color: 0x8e959c,
      metalness: 0.92,
      roughness: 0.38,
      envMapIntensity: 1.05,
    }),
    caliper: new THREE.MeshPhysicalMaterial({
      color: 0xd83f28,
      metalness: 0.35,
      roughness: 0.36,
      clearcoat: 0.85,
      clearcoatRoughness: 0.14,
      envMapIntensity: 1.0,
    }),
    tire: new THREE.MeshStandardMaterial({
      color: 0x0e0f11,
      roughness: 0.88,
      metalness: 0.05,
      envMapIntensity: 0.35,
    }),
    drl: new THREE.MeshStandardMaterial({
      color: 0xf2fbff,
      emissive: 0xcfefff,
      emissiveIntensity: 2.8,
      roughness: 0.18,
      metalness: 0.1,
    }),
    headGlow: new THREE.MeshStandardMaterial({
      color: 0x1a2024,
      emissive: 0xfff0d0,
      emissiveIntensity: 0.3,
      roughness: 0.25,
      metalness: 0.1,
      toneMapped: false,
    }),
    headlight: new THREE.MeshPhysicalMaterial({
      color: 0x0b1418,
      metalness: 0.7,
      roughness: 0.06,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
      envMapIntensity: 1.9,
    }),
    tail: new THREE.MeshStandardMaterial({
      color: 0x3a0202,
      emissive: 0xff0503,
      emissiveIntensity: 0.7,
      roughness: 0.24,
      metalness: 0.15,
      toneMapped: false,
    }),
    amber: new THREE.MeshStandardMaterial({
      color: 0x3a1f00,
      emissive: 0xff7a10,
      emissiveIntensity: 0.7,
      roughness: 0.3,
      toneMapped: false,
    }),
  }
}
