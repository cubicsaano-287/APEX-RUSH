import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { CAR } from '../config'
import { getWheelOption } from '../vehicles/definitions'
import type { CarLod } from './bodies/types'
import type { WheelStyleId } from '../vehicles/types'

/**
 * Imported GLB models (see public/models/formula/CREDITS.txt). Each GLB is
 * prepared once at startup, then every car instance reuses the prepared
 * geometry. Only the recolourable materials (paint, rim, tail light) are
 * cloned per car. Geometry is warped to the fixed Rapier wheel layout
 * (CAR.wheels) at preparation time, so the physics chassis is never changed.
 *
 * Two kinds of source models are supported:
 * - Named materials (for example "paint", "rim"): the material colour drives
 *   paint and wheel style.
 * - One palette-texture material (Poly Molly models): every part samples a
 *   512-pixel swatch strip. Paint and rim swatches are recoloured into a
 *   small canvas texture per paint colour / wheel style.
 */

/** Model folder relative to the app base (works at the site root and in a subfolder build). */
const MODEL_BASE = `${import.meta.env.BASE_URL}models/`

export type ImportedModelId = 'f2' | 'f3' | 'send' | 'agt' | 'sgt' | 'sow' | 'k07' | 'tr' | 'tgt' | 'kge' | 'vgt'

/** Garage vehicle id -> imported model. */
export const VEHICLE_IMPORTED_MODEL: Readonly<Record<string, ImportedModelId>> = {
  'apex-gp': 'sow',
  'apex-fw': 'f2',
  'vortex-fw': 'f3',
  'talon-gt': 'tgt',
  'sovereign-24': 'send',
  'aurelia-rs': 'agt',
  'sovereign-s': 'sgt',
  'kestrel-07': 'k07',
  'kestrel-enduro': 'kge',
  'vesper-gt': 'vgt',
  'talon-r': 'tr',
}

interface PaletteConfig {
  /** Material that uses the palette (base colour) texture. */
  material: string
  /** Palette x ranges [first, last] (inclusive, 0..511) that follow the garage paint. */
  paintRanges: readonly (readonly [number, number])[]
  /** Palette x ranges that follow the garage wheel style. */
  rimRanges: readonly (readonly [number, number])[]
}

interface ImportedModelConfig {
  id: ImportedModelId
  url: string
  /** Root nodes of the four wheels (one per corner). */
  wheelNodes: readonly string[]
  /** Body livery materials that follow the player paint. */
  paintMaterials: readonly string[]
  /** Rim materials that follow the garage wheel style. */
  rimMaterials: readonly string[]
  /** Rear light materials driven by braking. */
  tailMaterials: readonly string[]
  /** Materials and nodes skipped in the merged AI (opponent) model. */
  aiSkipMaterials: readonly string[]
  aiSkipNodes: readonly string[]
  /** Z scale of the overhangs (ahead of the front axle, behind the rear axle). */
  overhangScale?: number
  /** Swatch-strip texture model instead of named paint/rim materials. */
  palette?: PaletteConfig
}

const MODELS: readonly ImportedModelConfig[] = [
  {
    // S-tier open-wheel flagship (apex-gp). Low-poly family restyle of the
    // supplied "Formula 2 Car High Poly" OBJ, built by scripts/buildOpenWheelModels.ts
    // (see public/models/formula/CREDITS.txt).
    id: 'sow',
    url: MODEL_BASE + 'formula/apex-gp.glb',
    wheelNodes: ['wheel_0', 'wheel_1', 'wheel_2', 'wheel_3'],
    paintMaterials: ['Body'],
    rimMaterials: ['Rims'],
    tailMaterials: ['Brakelamp', 'Brakelamp_Glass'],
    aiSkipMaterials: [
      'Seat',
      'Mirror',
      'Exhaust',
      'Caliper',
      'Caliper_2',
      'Caliper_3',
      'Brakelamp_Glass',
    ],
    aiSkipNodes: [],
  },
  {
    id: 'f2',
    url: MODEL_BASE + 'formula/f2.glb',
    wheelNodes: ['wheel_0', 'wheel_1', 'wheel_2', 'wheel_3'],
    paintMaterials: ['pm_palette'],
    rimMaterials: ['pm_palette'],
    tailMaterials: [],
    aiSkipMaterials: [],
    aiSkipNodes: [],
    palette: {
      material: 'pm_palette',
      paintRanges: [
        [16, 31],
        [32, 47],
        [64, 79],
        [80, 95],
        [112, 127],
      ],
      rimRanges: [
        [336, 351],
        [352, 511],
      ],
    },
  },
  {
    // C-tier open-wheel (vortex-fw). Low-poly family restyle of f3.glb, built
    // by scripts/buildOpenWheelModels.ts (see public/models/formula/CREDITS.txt).
    id: 'f3',
    url: MODEL_BASE + 'formula/vortex-fw.glb',
    wheelNodes: ['Wheel_FL', 'Wheel_FR', 'Wheel_RL', 'Wheel_RR'],
    paintMaterials: ['Paint_Red'],
    rimMaterials: ['Rim_Black'],
    tailMaterials: ['Lamp_Red'],
    aiSkipMaterials: ['Seat', 'Rubber', 'Screen', 'Decal'],
    aiSkipNodes: ['Steering_Wheel'],
    // The F3 model has very long overhangs for its wheelbase. Shorten them
    // so the junior car reads as the smallest of the three open-wheelers.
    overhangScale: 0.72,
  },
  {
    // B-tier GT (talon-gt). Derived from the supplied B-tier-gt.glb with its
    // own Talon palette, glossier paint and "44" door roundels
    // (see scripts/buildDerivedModels.ts).
    id: 'tgt',
    url: MODEL_BASE + 'cars/talon-gt.glb',
    wheelNodes: ['wheel_0', 'wheel_1', 'wheel_2', 'wheel_3'],
    paintMaterials: ['pm_palette'],
    rimMaterials: ['pm_palette'],
    tailMaterials: [],
    aiSkipMaterials: [],
    aiSkipNodes: [],
    palette: {
      material: 'pm_palette',
      paintRanges: [
        [80, 95],
        [128, 143],
        [144, 159],
        [208, 223],
      ],
      rimRanges: [
        [16, 31],
        [48, 63],
      ],
    },
  },
  {
    // S-tier endurance prototype (sovereign-24)
    id: 'send',
    url: MODEL_BASE + 'cars/s-tier-endurance.glb',
    wheelNodes: ['wheel_0', 'wheel_1', 'wheel_2', 'wheel_3'],
    paintMaterials: ['pm_palette'],
    rimMaterials: ['pm_palette'],
    tailMaterials: [],
    aiSkipMaterials: [],
    aiSkipNodes: [],
    palette: {
      material: 'pm_palette',
      paintRanges: [
        [80, 95],
        [96, 111],
        [128, 143],
        [144, 159],
        [192, 207],
        [208, 223],
        [224, 239],
      ],
      rimRanges: [[32, 47]],
    },
  },
  {
    // D-tier starter GT (kestrel-07). Derived from the supplied B-tier-gt.glb
    // with its own Kestrel palette, glossier paint and "07" door roundels
    // (see scripts/buildDerivedModels.ts).
    id: 'k07',
    url: MODEL_BASE + 'cars/kestrel-07.glb',
    wheelNodes: ['wheel_0', 'wheel_1', 'wheel_2', 'wheel_3'],
    paintMaterials: ['pm_palette'],
    rimMaterials: ['pm_palette'],
    tailMaterials: [],
    aiSkipMaterials: [],
    aiSkipNodes: [],
    palette: {
      material: 'pm_palette',
      paintRanges: [
        [80, 95],
        [128, 143],
        [144, 159],
        [208, 223],
      ],
      rimRanges: [
        [16, 31],
        [48, 63],
      ],
    },
  },
  {
    // C-tier sprint GT (vesper-gt). Built from the Kestrel 07 base model
    // (B-tier-gt.glb) with its own Vesper palette, reshaped aero, lamps and
    // fenders, a shark fin, a rear light bar and "21" door roundels
    // (see scripts/buildDerivedModels.ts).
    id: 'vgt',
    url: MODEL_BASE + 'cars/vesper-gt.glb',
    wheelNodes: ['wheel_0', 'wheel_1', 'wheel_2', 'wheel_3'],
    paintMaterials: ['pm_palette'],
    rimMaterials: ['pm_palette'],
    tailMaterials: [],
    aiSkipMaterials: [],
    aiSkipNodes: [],
    palette: {
      material: 'pm_palette',
      paintRanges: [
        [80, 95],
        [128, 143],
        [144, 159],
        [208, 223],
      ],
      rimRanges: [
        [16, 31],
        [48, 63],
      ],
    },
  },
  {
    // D-tier endurance (kestrel-enduro). Derived from the supplied
    // S-tier-endurance.glb with its own Kestrel palette, glossier paint and
    // "12" wing endplates (see scripts/buildDerivedModels.ts).
    id: 'kge',
    url: MODEL_BASE + 'cars/kestrel-enduro.glb',
    wheelNodes: ['wheel_0', 'wheel_1', 'wheel_2', 'wheel_3'],
    paintMaterials: ['pm_palette'],
    rimMaterials: ['pm_palette'],
    tailMaterials: [],
    aiSkipMaterials: [],
    aiSkipNodes: [],
    palette: {
      material: 'pm_palette',
      paintRanges: [
        [80, 95],
        [96, 111],
        [128, 143],
        [144, 159],
        [192, 207],
        [208, 223],
        [224, 239],
      ],
      rimRanges: [
        [16, 31],
        [32, 47],
      ],
    },
  },
  {
    // B-tier endurance prototype (talon-r). Derived from the supplied
    // S-tier-endurance.glb with its own Talon palette, carbon wing, cream
    // endplates with "62" and glossier paint (see scripts/buildDerivedModels.ts).
    id: 'tr',
    url: MODEL_BASE + 'cars/talon-r.glb',
    wheelNodes: ['wheel_0', 'wheel_1', 'wheel_2', 'wheel_3'],
    paintMaterials: ['pm_palette'],
    rimMaterials: ['pm_palette'],
    tailMaterials: [],
    aiSkipMaterials: [],
    aiSkipNodes: [],
    palette: {
      material: 'pm_palette',
      paintRanges: [
        [80, 95],
        [96, 111],
        [128, 143],
        [144, 159],
        [192, 207],
        [208, 223],
        [224, 239],
      ],
      rimRanges: [
        [16, 31],
        [32, 47],
      ],
    },
  },
  {
    // A-tier GT (aurelia-rs), rebuilt from A-tier-gt.stl with a livery overlay and wheels.
    id: 'agt',
    url: MODEL_BASE + 'cars/a-tier-gt.glb',
    wheelNodes: ['wheel_0', 'wheel_1', 'wheel_2', 'wheel_3'],
    paintMaterials: ['paint'],
    rimMaterials: ['rim'],
    tailMaterials: [],
    aiSkipMaterials: ['livery_left', 'livery_right', 'livery_top', 'livery_front', 'livery_rear'],
    aiSkipNodes: [],
  },
  {
    // S-tier GT (sovereign-s), rebuilt from S-tier-gt.stl (nose now faces +Z) with a livery overlay.
    id: 'sgt',
    url: MODEL_BASE + 'cars/s-tier-gt.glb',
    wheelNodes: ['wheel_0', 'wheel_1', 'wheel_2', 'wheel_3'],
    paintMaterials: ['paint'],
    rimMaterials: ['rim'],
    tailMaterials: [],
    aiSkipMaterials: ['livery_left', 'livery_right', 'livery_top', 'livery_front', 'livery_rear'],
    aiSkipNodes: [],
  },
]

export interface ImportedPart {
  geometry: THREE.BufferGeometry
  materialName: string
}

interface PaletteData {
  width: number
  height: number
  pixels: Uint8ClampedArray
}

interface AiPart {
  geometry: THREE.BufferGeometry
  /** Constant colour, or null when `colors` holds per-vertex colours. */
  color: THREE.Color | null
  colors: Float32Array | null
}

export interface ImportedTemplate {
  config: ImportedModelConfig
  /** Shared full-detail materials by name. Never recoloured in place. */
  materials: Map<string, THREE.Material>
  paintNames: Set<string>
  rimNames: Set<string>
  tailNames: Set<string>
  /** Materials that each car clones: paint, rim and tail-light materials. */
  clonedNames: Set<string>
  /** Palette pixels of the source texture (swatch models only). */
  palette: PaletteData | null
  /** Recoloured palette textures, shared by all cars of this model. */
  paintTextures: Map<number, THREE.CanvasTexture>
  wheelTextures: Map<string, THREE.CanvasTexture>
  staticParts: ImportedPart[]
  /** Index matches CAR.wheels (0..3). */
  wheelParts: ImportedPart[][]
  aiPaintGeometry: THREE.BufferGeometry | null
  aiBodyGeometry: THREE.BufferGeometry | null
  aiWheelGeometries: (THREE.BufferGeometry | null)[]
  aiBodyMaterial: THREE.MeshStandardMaterial
}

export interface ImportedInstance {
  template: ImportedTemplate
  tilt: THREE.Group
  hubs: THREE.Group[]
  spins: THREE.Group[]
  paint: number
  wheelStyle: WheelStyleId
  paintMaterials: THREE.Material[]
  rimMaterials: THREE.MeshStandardMaterial[]
  tailMaterials: THREE.MeshStandardMaterial[]
  /** Palette models: cloned material for the static parts (paint texture). */
  staticMaterial: THREE.MeshStandardMaterial | null
  /** Palette models: cloned material for the wheels (rim texture). */
  wheelMaterial: THREE.MeshStandardMaterial | null
  ownedMaterials: THREE.Material[]
}

interface Warp {
  sx: number
  sy: number
  groundModelY: number
  groundY: number
  zFrontModel: number
  zRearModel: number
  zFrontPhysics: number
  zRearPhysics: number
  sOver: number
  sMid: number
}

const templates = new Map<ImportedModelId, ImportedTemplate>()
const modelLoads = new Map<ImportedModelId, Promise<void>>()
const MODEL_BY_ID = new Map<ImportedModelId, ImportedModelConfig>(MODELS.map((config) => [config.id, config]))
let preloadPromise: Promise<void> | null = null
/** Background load order after the menu is shown: small cars first, the
 *  7.5 MB flagship last. Any model not listed here is loaded at the end. */
const BACKGROUND_ORDER: readonly ImportedModelId[] = ['k07', 'vgt', 'tr', 'tgt', 'kge', 'f2', 'send', 'f3', 'agt', 'sgt', 'sow']

/** Load and prepare one imported model. Never rejects. One download per id. */
export function loadImportedModel(id: ImportedModelId): Promise<void> {
  if (templates.has(id)) return Promise.resolve()
  const existing = modelLoads.get(id)
  if (existing) return existing
  const config = MODEL_BY_ID.get(id)
  if (!config) return Promise.resolve()
  const loader = new GLTFLoader()
  const load = loader
    .loadAsync(config.url)
    .then((gltf) => {
      templates.set(config.id, prepareTemplate(config, gltf.scene))
    })
    .catch((err) => {
      console.warn(`[models] Could not load ${config.id} (${config.url}); using the generated body.`, err)
    })
  modelLoads.set(id, load)
  return load
}

/** True when the imported model of a garage vehicle is ready (or it has none). */
export function isImportedModelReady(vehicleId: string): boolean {
  const id = VEHICLE_IMPORTED_MODEL[vehicleId]
  return !id || templates.has(id)
}

/** Load the imported model of one garage vehicle (showroom and garage). */
export function ensureImportedModelForVehicle(vehicleId: string): Promise<void> {
  const id = VEHICLE_IMPORTED_MODEL[vehicleId]
  return id ? loadImportedModel(id) : Promise.resolve()
}

/** Load and prepare every imported model. Used before a race starts. Never rejects. */
export function preloadImportedModels(): Promise<void> {
  if (!preloadPromise) {
    preloadPromise = Promise.all(MODELS.map((config) => loadImportedModel(config.id))).then(() => undefined)
  }
  return preloadPromise
}

let backgroundPaused = false
let releaseBackground: (() => void) | null = null

function waitForBackground(): Promise<void> {
  if (!backgroundPaused) return Promise.resolve()
  return new Promise((resolve) => {
    releaseBackground = resolve
  })
}

/** Hold the background car-model queue while a race starts (its own models go first). */
export function pauseBackgroundModelLoading(): void {
  backgroundPaused = true
}

/** Let the background queue continue (for example after a failed race launch). */
export function resumeBackgroundModelLoading(): void {
  backgroundPaused = false
  const release = releaseBackground
  releaseBackground = null
  release?.()
}

/** Load the remaining car models in the background after the menu is usable. */
export function preloadRemainingImportedModels(): Promise<void> {
  const order: ImportedModelId[] = [...BACKGROUND_ORDER, ...MODELS.map((config) => config.id)]
  const seen = new Set<ImportedModelId>()
  let chain: Promise<void> = Promise.resolve()
  for (const id of order) {
    if (seen.has(id)) continue
    seen.add(id)
    if (templates.has(id)) continue
    chain = chain.then(async () => {
      await waitForBackground()
      await loadImportedModel(id)
    })
  }
  return chain
}

/** Prepared imported model for a garage vehicle, or null to use the generated body. */
export function getImportedTemplate(vehicleId: string): ImportedTemplate | null {
  const id = VEHICLE_IMPORTED_MODEL[vehicleId]
  return id ? templates.get(id) ?? null : null
}

// ------------------------------------------------------------------ prepare

function prepareTemplate(config: ImportedModelConfig, scene: THREE.Group): ImportedTemplate {
  scene.updateMatrixWorld(true)

  // Locate the four wheels and measure axle centres and tyre radius.
  const wheelNodes: THREE.Object3D[] = config.wheelNodes.map((name) => {
    const node = scene.getObjectByName(name)
    if (!node) throw new Error(`Wheel node "${name}" not found in ${config.id}`)
    return node
  })
  const info = wheelNodes.map((node) => {
    const centre = new THREE.Vector3().setFromMatrixPosition(node.matrixWorld)
    const box = new THREE.Box3()
    const meshBox = new THREE.Box3()
    node.traverse((o) => {
      const mesh = o as THREE.Mesh
      if (!mesh.isMesh) return
      if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox()
      meshBox.copy(mesh.geometry.boundingBox!).applyMatrix4(mesh.matrixWorld)
      box.union(meshBox)
    })
    return { node, centre, radius: (box.max.y - box.min.y) / 2 }
  })

  const front = info.filter((w) => w.centre.z > 0)
  const rear = info.filter((w) => w.centre.z <= 0)
  const zFrontModel = Math.max(...front.map((w) => w.centre.z))
  const zRearModel = Math.min(...rear.map((w) => w.centre.z))
  const axleY = info.reduce((sum, w) => sum + w.centre.y, 0) / info.length
  const radiusModel = info.reduce((sum, w) => sum + w.radius, 0) / info.length
  const trackHalf = info.reduce((sum, w) => sum + Math.abs(w.centre.x), 0) / info.length
  const sWheel = CAR.wheelRadius / Math.max(0.01, radiusModel)

  const zFrontPhysics = CAR.wheels[0].z
  const zRearPhysics = CAR.wheels[2].z
  const warp: Warp = {
    sx: Math.abs(CAR.wheels[0].x) / Math.max(0.01, trackHalf),
    sy: sWheel,
    groundModelY: axleY - radiusModel,
    groundY: CAR.wheelConnY - CAR.suspensionRest - CAR.wheelRadius,
    zFrontModel,
    zRearModel,
    zFrontPhysics,
    zRearPhysics,
    sOver: config.overhangScale ?? sWheel,
    sMid: (zFrontPhysics - zRearPhysics) / Math.max(0.01, zFrontModel - zRearModel),
  }

  // Assign each wheel node to a physics corner by its side and axle.
  const wheelByIndex: (THREE.Object3D | null)[] = [null, null, null, null]
  const wheelCentre: (THREE.Vector3 | null)[] = [null, null, null, null]
  info.forEach((w) => {
    const index = (w.centre.z > 0 ? 0 : 2) + (w.centre.x < 0 ? 0 : 1)
    wheelByIndex[index] = w.node
    wheelCentre[index] = w.centre
  })
  const inWheel = (obj: THREE.Object3D): boolean => {
    let p: THREE.Object3D | null = obj
    while (p && p !== scene) {
      if (wheelByIndex.includes(p)) return true
      p = p.parent
    }
    return false
  }

  const materials = new Map<string, THREE.Material>()
  const anisotropy = 4
  const registerMaterial = (mesh: THREE.Mesh): THREE.Material => {
    const src = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as THREE.Material
    const name = src.name
    let mat = materials.get(name)
    if (!mat) {
      src.userData = { ...src.userData, sharedMaterial: true }
      for (const key of ['map', 'normalMap', 'aoMap', 'emissiveMap', 'roughnessMap', 'metalnessMap'] as const) {
        const tex = (src as THREE.MeshStandardMaterial)[key] as THREE.Texture | null | undefined
        if (tex) {
          tex.anisotropy = anisotropy
          tex.needsUpdate = true
        }
      }
      materials.set(name, src)
      mat = src
    }
    return mat
  }

  const staticParts: ImportedPart[] = []
  const wheelParts: ImportedPart[][] = [[], [], [], []]

  const addMesh = (mesh: THREE.Mesh, list: ImportedPart[], matrix: THREE.Matrix4, useWarp: boolean) => {
    const mat = registerMaterial(mesh)
    const geometry = buildGeometry(mesh.geometry, matrix, useWarp ? warp : null)
    list.push({ geometry, materialName: mat.name })
  }

  // Wheel geometry: axle-centred, scaled to the physics wheel radius, spin axis = +X.
  // Each mesh keeps its own transform relative to its axle centre (the right
  // wheels are rotated 180 degrees in some source files).
  const scaleMatrix = new THREE.Matrix4().makeScale(sWheel, sWheel, sWheel)
  const wheelMeshMatrix = (i: number, mesh: THREE.Mesh): THREE.Matrix4 => {
    const c = wheelCentre[i]!
    return new THREE.Matrix4()
      .makeTranslation(-c.x, -c.y, -c.z)
      .multiply(mesh.matrixWorld)
      .premultiply(scaleMatrix)
  }
  for (let i = 0; i < 4; i++) {
    const node = wheelByIndex[i]
    if (!node) throw new Error(`Missing wheel ${i} in ${config.id}`)
    node.traverse((o) => {
      const mesh = o as THREE.Mesh
      if (mesh.isMesh) addMesh(mesh, wheelParts[i], wheelMeshMatrix(i, mesh), false)
    })
  }

  // Palette texture model: read the swatch strip once.
  let palette: PaletteData | null = null
  if (config.palette) {
    const paletteMat = materials.get(config.palette.material) as THREE.MeshStandardMaterial | undefined
    const map = paletteMat?.map
    if (!map) throw new Error(`Palette texture "${config.palette.material}" not found in ${config.id}`)
    palette = readPaletteImage(map)
    if (!palette) throw new Error(`Could not read the palette texture of ${config.id}`)
  }
  const isPalette = config.palette && palette ? config.palette : null

  // Static geometry: everything outside the wheels (body, wings, cockpit).
  // Skipped AI nodes are left out of the merged opponent geometry only.
  const aiSkipNodes = new Set<THREE.Object3D>()
  for (const name of config.aiSkipNodes) {
    const node = scene.getObjectByName(name)
    if (node) node.traverse((o) => aiSkipNodes.add(o))
  }
  const aiSkipMaterials = new Set(config.aiSkipMaterials)
  const paintNames = new Set(config.paintMaterials)
  const skippedForAi = (mesh: THREE.Mesh, mat: THREE.Material) =>
    aiSkipNodes.has(mesh) || aiSkipMaterials.has(mat.name)

  const aiPaintParts: AiPart[] = []
  const aiBodyParts: AiPart[] = []
  const aiWheelParts: AiPart[][] = [[], [], [], []]

  scene.traverse((o) => {
    const mesh = o as THREE.Mesh
    if (!mesh.isMesh || inWheel(mesh)) return
    const mat = registerMaterial(mesh)
    addMesh(mesh, staticParts, mesh.matrixWorld, true)
    if (skippedForAi(mesh, mat)) return
    const geometry = buildGeometry(mesh.geometry, mesh.matrixWorld, warp)
    if (isPalette && mat.name === isPalette.material) {
      // Split the palette mesh into paint faces and fixed-colour faces.
      const split = splitPaletteGeometry(geometry, palette!, isPalette.paintRanges)
      geometry.dispose()
      if (split.paint) aiPaintParts.push({ geometry: split.paint, color: null, colors: null })
      if (split.body) aiBodyParts.push({ geometry: split.body, color: null, colors: split.bodyColors })
      return
    }
    const color = (mat as THREE.MeshStandardMaterial).color
    if (paintNames.has(mat.name)) aiPaintParts.push({ geometry, color, colors: null })
    else aiBodyParts.push({ geometry, color, colors: null })
  })

  for (let i = 0; i < 4; i++) {
    const node = wheelByIndex[i]
    if (!node) continue
    node.traverse((o) => {
      const mesh = o as THREE.Mesh
      if (!mesh.isMesh) return
      const mat = materials.get(((Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as THREE.Material).name)!
      if (aiSkipMaterials.has(mat.name)) return
      const geometry = buildGeometry(mesh.geometry, wheelMeshMatrix(i, mesh), null)
      if (isPalette && mat.name === isPalette.material) {
        // Wheel swatches keep their palette colour; rim swatches follow the
        // wheel style only in the full-detail model.
        aiWheelParts[i].push({ geometry, color: null, colors: paletteVertexColors(geometry, palette!) })
      } else {
        aiWheelParts[i].push({ geometry, color: (mat as THREE.MeshStandardMaterial).color, colors: null })
      }
    })
  }

  const aiPaintGeometry = mergeParts(aiPaintParts, false)
  const aiBodyGeometry = mergeParts(aiBodyParts, true)
  const aiWheelGeometries = aiWheelParts.map((parts) => mergeParts(parts, true))
  // Colour-copy geometries are merged into the AI geometry; free the temporary buffers.
  for (const p of [...aiPaintParts, ...aiBodyParts, ...aiWheelParts.flat()]) p.geometry.dispose()

  // Source geometries from the loader are no longer used (their textures stay alive).
  scene.traverse((o) => {
    const mesh = o as THREE.Mesh
    if (mesh.isMesh) mesh.geometry.dispose()
  })

  const aiBodyMaterial = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.5,
    metalness: 0.35,
    envMapIntensity: 0.7,
  })
  aiBodyMaterial.userData = { sharedMaterial: true }

  return {
    config,
    materials,
    paintNames,
    rimNames: new Set(config.rimMaterials),
    tailNames: new Set(config.tailMaterials),
    clonedNames: new Set([...config.paintMaterials, ...config.rimMaterials, ...config.tailMaterials]),
    palette,
    paintTextures: new Map(),
    wheelTextures: new Map(),
    staticParts,
    wheelParts,
    aiPaintGeometry,
    aiBodyGeometry,
    aiWheelGeometries,
    aiBodyMaterial,
  }
}

function warpZ(warp: Warp, z: number): number {
  if (z >= warp.zFrontModel) return warp.zFrontPhysics + (z - warp.zFrontModel) * warp.sOver
  if (z <= warp.zRearModel) return warp.zRearPhysics + (z - warp.zRearModel) * warp.sOver
  return warp.zRearPhysics + (z - warp.zRearModel) * warp.sMid
}

function warpZScale(warp: Warp, z: number): number {
  return z >= warp.zFrontModel || z <= warp.zRearModel ? warp.sOver : warp.sMid
}

/**
 * Copy a loaded geometry with a node matrix baked in and, when `warp` is set,
 * remapped onto the physics chassis footprint:
 * - x: scaled so the model track meets the physics track (CAR.wheels x)
 * - y: ground line of the model meets the physics ground line
 * - z: the wheelbase meets the physics wheelbase; overhangs keep their shape
 * Normals are re-derived for the remap so lighting stays correct.
 */
function buildGeometry(src: THREE.BufferGeometry, matrix: THREE.Matrix4, warp: Warp | null): THREE.BufferGeometry {
  const pos = src.getAttribute('position') as THREE.BufferAttribute
  const nrm = src.getAttribute('normal') as THREE.BufferAttribute | undefined
  const uv = src.getAttribute('uv') as THREE.BufferAttribute | undefined
  const count = pos.count
  const positions = new Float32Array(count * 3)
  const normals = new Float32Array(count * 3)

  const m3 = new THREE.Matrix3().getNormalMatrix(matrix)
  const v = new THREE.Vector3()
  const n = new THREE.Vector3()
  const ne = m3.elements

  for (let i = 0; i < count; i++) {
    const x0 = pos.getX(i)
    const y0 = pos.getY(i)
    const z0 = pos.getZ(i)
    v.set(x0, y0, z0).applyMatrix4(matrix)
    let x = v.x
    let y = v.y
    let z = v.z
    let zScale = 1
    if (warp) {
      zScale = warpZScale(warp, z)
      x *= warp.sx
      y = (y - warp.groundModelY) * warp.sy + warp.groundY
      z = warpZ(warp, z)
    }
    positions[i * 3] = x
    positions[i * 3 + 1] = y
    positions[i * 3 + 2] = z

    if (nrm) {
      n.set(nrm.getX(i), nrm.getY(i), nrm.getZ(i))
      const nx = ne[0] * n.x + ne[3] * n.y + ne[6] * n.z
      const ny = ne[1] * n.x + ne[4] * n.y + ne[7] * n.z
      const nz = ne[2] * n.x + ne[5] * n.y + ne[8] * n.z
      if (warp) {
        n.set(nx / warp.sx, ny / warp.sy, nz / zScale)
      } else {
        n.set(nx, ny, nz)
      }
      if (n.lengthSq() > 1e-12) n.normalize()
      else n.set(0, 1, 0)
      normals[i * 3] = n.x
      normals[i * 3 + 1] = n.y
      normals[i * 3 + 2] = n.z
    }
  }

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  if (nrm) geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3))
  if (uv) {
    // Copy UVs by value: source attributes can be interleaved.
    const uvs = new Float32Array(count * 2)
    for (let i = 0; i < count; i++) {
      uvs[i * 2] = uv.getX(i)
      uvs[i * 2 + 1] = uv.getY(i)
    }
    geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
  }
  if (src.index) {
    geometry.setIndex(src.index.clone())
  }
  geometry.userData = { sharedGeometry: true }
  geometry.computeBoundingSphere()
  geometry.computeBoundingBox()
  return geometry
}

/** Merge geometries into one buffer with a constant or per-vertex colour. */
function mergeParts(parts: AiPart[], withColor: boolean): THREE.BufferGeometry | null {
  if (parts.length === 0) return null
  let vertexCount = 0
  let indexCount = 0
  for (const part of parts) {
    const g = part.geometry
    vertexCount += g.getAttribute('position').count
    indexCount += g.index ? g.index.count : g.getAttribute('position').count
  }
  const positions = new Float32Array(vertexCount * 3)
  const normals = new Float32Array(vertexCount * 3)
  const colors = withColor ? new Float32Array(vertexCount * 3) : null
  const indices = vertexCount > 65535 ? new Uint32Array(indexCount) : new Uint16Array(indexCount)
  let vOffset = 0
  let iOffset = 0
  for (const part of parts) {
    const g = part.geometry
    const p = g.getAttribute('position') as THREE.BufferAttribute
    const n = g.getAttribute('normal') as THREE.BufferAttribute | undefined
    const c = p.count
    positions.set(p.array as Float32Array, vOffset * 3)
    if (n) {
      normals.set(n.array as Float32Array, vOffset * 3)
    } else {
      for (let i = 0; i < c; i++) normals[(vOffset + i) * 3 + 1] = 1
    }
    if (colors) {
      if (part.colors) {
        colors.set(part.colors, vOffset * 3)
      } else if (part.color) {
        const col = part.color
        for (let i = 0; i < c; i++) {
          colors[(vOffset + i) * 3] = col.r
          colors[(vOffset + i) * 3 + 1] = col.g
          colors[(vOffset + i) * 3 + 2] = col.b
        }
      }
    }
    if (g.index) {
      const idx = g.index
      for (let i = 0; i < idx.count; i++) indices[iOffset + i] = idx.getX(i) + vOffset
      iOffset += idx.count
    } else {
      for (let i = 0; i < c; i++) indices[iOffset + i] = vOffset + i
      iOffset += c
    }
    vOffset += c
  }
  const merged = new THREE.BufferGeometry()
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3))
  if (colors) merged.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  merged.setIndex(new THREE.BufferAttribute(indices, 1))
  merged.userData = { sharedGeometry: true }
  merged.computeBoundingSphere()
  merged.computeBoundingBox()
  return merged
}

// ----------------------------------------------------------------- palette

function readPaletteImage(map: THREE.Texture): PaletteData | null {
  const img = map.image as (CanvasImageSource & { width?: number; height?: number }) | undefined
  if (!img || !img.width || !img.height) return null
  const width = img.width
  const height = img.height
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) return null
  ctx.drawImage(img, 0, 0, width, height)
  const data = ctx.getImageData(0, 0, width, height)
  return { width, height, pixels: data.data }
}

/** Swatch colour (sRGB bytes) at a texture U coordinate (top row). */
function swatchAt(palette: PaletteData, u: number): [number, number, number] {
  const x = Math.min(palette.width - 1, Math.max(0, Math.floor(u * palette.width)))
  const o = x * 4
  return [palette.pixels[o], palette.pixels[o + 1], palette.pixels[o + 2]]
}

const inRanges = (x: number, ranges: readonly (readonly [number, number])[]): boolean => {
  for (const [a, b] of ranges) if (x >= a && x <= b) return true
  return false
}

/** Palette strips may be larger than the 512-pixel swatch layout (for example 8x). */
function swatchX(palette: PaletteData, texelX: number): number {
  return texelX / (palette.width / 512)
}

/** Per-vertex linear colours sampled from the palette strip. */
function paletteVertexColors(geometry: THREE.BufferGeometry, palette: PaletteData): Float32Array {
  const pos = geometry.getAttribute('position') as THREE.BufferAttribute
  const uv = geometry.getAttribute('uv') as THREE.BufferAttribute | undefined
  const colors = new Float32Array(pos.count * 3)
  const color = new THREE.Color()
  for (let i = 0; i < pos.count; i++) {
    let c: [number, number, number] = [0.1, 0.1, 0.11]
    if (uv) c = swatchAt(palette, uv.getX(i))
    color.setRGB(c[0] / 255, c[1] / 255, c[2] / 255, THREE.SRGBColorSpace)
    colors[i * 3] = color.r
    colors[i * 3 + 1] = color.g
    colors[i * 3 + 2] = color.b
  }
  return colors
}

/**
 * Split a palette-mapped geometry into faces that use paint swatches and faces
 * that keep their palette colour (stored as per-vertex colours).
 */
function splitPaletteGeometry(
  geometry: THREE.BufferGeometry,
  palette: PaletteData,
  paintRanges: readonly (readonly [number, number])[],
): { paint: THREE.BufferGeometry | null; body: THREE.BufferGeometry | null; bodyColors: Float32Array | null } {
  const pos = geometry.getAttribute('position') as THREE.BufferAttribute
  const nrm = geometry.getAttribute('normal') as THREE.BufferAttribute | undefined
  const uv = geometry.getAttribute('uv') as THREE.BufferAttribute | undefined
  const index = geometry.index
  const triCount = index ? index.count / 3 : pos.count / 3

  const paintPos: number[] = []
  const paintNrm: number[] = []
  const bodyPos: number[] = []
  const bodyNrm: number[] = []
  const bodyCol: number[] = []
  const color = new THREE.Color()
  const corner = [0, 0, 0]

  for (let t = 0; t < triCount; t++) {
    for (let k = 0; k < 3; k++) corner[k] = index ? index.getX(t * 3 + k) : t * 3 + k
    // A face belongs to the paint when any corner samples a paint swatch.
    let isPaint = false
    if (uv) {
      for (let k = 0; k < 3 && !isPaint; k++) {
        const x = Math.min(palette.width - 1, Math.max(0, Math.floor(uv.getX(corner[k]) * palette.width)))
        if (inRanges(swatchX(palette, x), paintRanges)) isPaint = true
      }
    }
    if (isPaint) {
      for (let k = 0; k < 3; k++) {
        const ci = corner[k]
        paintPos.push(pos.getX(ci), pos.getY(ci), pos.getZ(ci))
        if (nrm) paintNrm.push(nrm.getX(ci), nrm.getY(ci), nrm.getZ(ci))
      }
    } else {
      for (let k = 0; k < 3; k++) {
        const ci = corner[k]
        bodyPos.push(pos.getX(ci), pos.getY(ci), pos.getZ(ci))
        if (nrm) bodyNrm.push(nrm.getX(ci), nrm.getY(ci), nrm.getZ(ci))
        const c = uv ? swatchAt(palette, uv.getX(ci)) : ([26, 26, 28] as [number, number, number])
        color.setRGB(c[0] / 255, c[1] / 255, c[2] / 255, THREE.SRGBColorSpace)
        bodyCol.push(color.r, color.g, color.b)
      }
    }
  }

  const make = (p: number[], n: number[]): THREE.BufferGeometry | null => {
    if (p.length === 0) return null
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(p), 3))
    if (n.length === p.length) g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n), 3))
    g.computeBoundingSphere()
    g.computeBoundingBox()
    return g
  }
  return {
    paint: make(paintPos, paintNrm),
    body: make(bodyPos, bodyNrm),
    bodyColors: bodyCol.length > 0 ? new Float32Array(bodyCol) : null,
  }
}

/**
 * Build a recoloured copy of the model palette strip:
 * - paint swatch ranges take the garage paint colour, with the relative
 *   brightness of the source swatch kept
 * - rim swatch ranges take the wheel style colour
 */
function buildPaletteTexture(
  template: ImportedTemplate,
  paintHex: number | null,
  wheelStyle: WheelStyleId | null,
): THREE.CanvasTexture | null {
  const palette = template.palette
  const cfg = template.config.palette
  const srcMat = cfg ? (template.materials.get(cfg.material) as THREE.MeshStandardMaterial | undefined) : undefined
  const srcMap = srcMat?.map
  if (!palette || !cfg || !srcMap) return null
  const { width: w, height: h } = palette
  const k = w / 512 // texels per swatch index (palette strips can be larger than 512 px)
  const out = new Uint8ClampedArray(palette.pixels)

  if (paintHex !== null && cfg.paintRanges.length > 0) {
    const pr = (paintHex >> 16) & 255
    const pg = (paintHex >> 8) & 255
    const pb = paintHex & 255
    // Brightness of each swatch relative to the brightest paint swatch.
    const baseV = cfg.paintRanges.map(([a]) => {
      const [r, g, b] = swatchAt(palette, (a + 0.5) / 512)
      return Math.max(r, g, b) / 255
    })
    const vRef = Math.max(0.01, ...baseV)
    cfg.paintRanges.forEach(([a, b], ri) => {
      const f = baseV[ri] / vRef
      const r = Math.round(pr * f)
      const g = Math.round(pg * f)
      const bl = Math.round(pb * f)
      for (let x = Math.max(0, a * k); x <= Math.min(w - 1, (b + 1) * k - 1); x++) {
        for (let y = 0; y < h; y++) {
          const o = (y * w + x) * 4
          out[o] = r
          out[o + 1] = g
          out[o + 2] = bl
          out[o + 3] = 255
        }
      }
    })
  }

  if (wheelStyle !== null && cfg.rimRanges.length > 0) {
    const hex = getWheelOption(wheelStyle).color
    const rr = (hex >> 16) & 255
    const rg = (hex >> 8) & 255
    const rb = hex & 255
    for (const [a, b] of cfg.rimRanges) {
      for (let x = Math.max(0, a * k); x <= Math.min(w - 1, (b + 1) * k - 1); x++) {
        for (let y = 0; y < h; y++) {
          const o = (y * w + x) * 4
          out[o] = rr
          out[o + 1] = rg
          out[o + 2] = rb
          out[o + 3] = 255
        }
      }
    }
  }

  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  ctx.putImageData(new ImageData(out, w, h), 0, 0)
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = srcMap.colorSpace
  tex.flipY = srcMap.flipY
  tex.wrapS = srcMap.wrapS
  tex.wrapT = srcMap.wrapT
  tex.magFilter = srcMap.magFilter
  tex.minFilter = srcMap.minFilter
  tex.anisotropy = srcMap.anisotropy
  tex.generateMipmaps = srcMap.generateMipmaps
  tex.needsUpdate = true
  return tex
}

// ----------------------------------------------------------------- instance

export function createImportedInstance(
  template: ImportedTemplate,
  lod: CarLod,
  paint: number,
  wheelStyle: WheelStyleId,
): ImportedInstance {
  const tilt = new THREE.Group()
  const hubs: THREE.Group[] = []
  const spins: THREE.Group[] = []
  const owned: THREE.Material[] = []
  const paintMaterials: THREE.Material[] = []
  const rimMaterials: THREE.MeshStandardMaterial[] = []
  const tailMaterials: THREE.MeshStandardMaterial[] = []
  const cache = new Map<string, THREE.Material>()
  const paletteName = template.palette ? template.config.palette?.material : undefined
  let staticMaterial: THREE.MeshStandardMaterial | null = null
  let wheelMaterial: THREE.MeshStandardMaterial | null = null

  const resolve = (name: string, forWheel: boolean): THREE.Material => {
    const key = forWheel ? `${name}\u0000wheel` : name
    const hit = cache.get(key)
    if (hit) return hit
    let mat: THREE.Material
    if (paletteName && name === paletteName) {
      // Palette model: one clone for the body (paint texture) and one for the
      // wheels (rim texture). Both textures are owned by the template cache.
      const base = template.materials.get(name) as THREE.MeshStandardMaterial
      const clone = base.clone()
      clone.userData = { keepTextures: true }
      owned.push(clone)
      if (forWheel) {
        wheelMaterial = clone
        rimMaterials.push(clone)
      } else {
        staticMaterial = clone
        paintMaterials.push(clone)
      }
      mat = clone
    } else if (template.clonedNames.has(name)) {
      const base = template.materials.get(name)
      if (!base) throw new Error(`Material "${name}" missing from ${template.config.id}`)
      mat = base.clone()
      // Per-car clone: textures stay shared with the template, so dispose()
      // must not free them.
      mat.userData = { keepTextures: true }
      owned.push(mat)
      if (template.paintNames.has(name)) paintMaterials.push(mat)
      if (template.rimNames.has(name)) rimMaterials.push(mat as THREE.MeshStandardMaterial)
      if (template.tailNames.has(name)) tailMaterials.push(mat as THREE.MeshStandardMaterial)
    } else {
      mat = template.materials.get(name)!
    }
    cache.set(key, mat)
    return mat
  }

  const addMesh = (parent: THREE.Object3D, geometry: THREE.BufferGeometry, material: THREE.Material | THREE.Material[]) => {
    const mesh = new THREE.Mesh(geometry, material)
    mesh.castShadow = true
    mesh.receiveShadow = lod !== 'ai'
    parent.add(mesh)
    return mesh
  }

  if (lod === 'ai') {
    // Merged opponent model: two body meshes plus one mesh per wheel.
    const aiPaint = new THREE.MeshStandardMaterial({
      color: paint,
      metalness: 0.45,
      roughness: 0.36,
      envMapIntensity: 0.8,
    })
    aiPaint.userData = { keepTextures: true }
    owned.push(aiPaint)
    paintMaterials.push(aiPaint)
    if (template.aiPaintGeometry) addMesh(tilt, template.aiPaintGeometry, aiPaint)
    if (template.aiBodyGeometry) addMesh(tilt, template.aiBodyGeometry, template.aiBodyMaterial)
    for (let i = 0; i < CAR.wheels.length; i++) {
      const hub = new THREE.Group()
      const spin = new THREE.Group()
      hub.add(spin)
      hubs.push(hub)
      spins.push(spin)
      const geo = template.aiWheelGeometries[i]
      if (geo) addMesh(spin, geo, template.aiBodyMaterial)
    }
  } else {
    for (const part of template.staticParts) addMesh(tilt, part.geometry, resolve(part.materialName, false))
    for (let i = 0; i < CAR.wheels.length; i++) {
      const hub = new THREE.Group()
      const spin = new THREE.Group()
      hub.add(spin)
      hubs.push(hub)
      spins.push(spin)
      for (const part of template.wheelParts[i]) addMesh(spin, part.geometry, resolve(part.materialName, true))
    }
  }

  const instance: ImportedInstance = {
    template,
    tilt,
    hubs,
    spins,
    paint,
    wheelStyle,
    paintMaterials,
    rimMaterials,
    tailMaterials,
    staticMaterial,
    wheelMaterial,
    ownedMaterials: owned,
  }
  applyImportedWheelStyle(instance, wheelStyle)
  return instance
}

/** Apply the palette paint/rim textures on an instance (palette models only). */
function refreshPalette(instance: ImportedInstance): void {
  const t = instance.template
  if (!t.palette) return
  if (instance.staticMaterial) {
    let tex = t.paintTextures.get(instance.paint)
    if (!tex) {
      const made = buildPaletteTexture(t, instance.paint, null)
      if (made) t.paintTextures.set(instance.paint, made)
      tex = made ?? undefined
    }
    if (tex && instance.staticMaterial.map !== tex) {
      instance.staticMaterial.map = tex
      instance.staticMaterial.needsUpdate = true
    }
  }
  if (instance.wheelMaterial) {
    let tex = t.wheelTextures.get(instance.wheelStyle)
    if (!tex) {
      const made = buildPaletteTexture(t, null, instance.wheelStyle)
      if (made) t.wheelTextures.set(instance.wheelStyle, made)
      tex = made ?? undefined
    }
    if (tex && instance.wheelMaterial.map !== tex) {
      instance.wheelMaterial.map = tex
      instance.wheelMaterial.needsUpdate = true
    }
  }
}

export function applyImportedPaint(instance: ImportedInstance, paintColor: number): void {
  instance.paint = paintColor
  for (const mat of instance.paintMaterials) {
    // Palette body material is driven by its texture, not by material.color.
    if (mat === instance.staticMaterial) continue
    ;(mat as THREE.MeshStandardMaterial).color.setHex(paintColor)
  }
  if (instance.staticMaterial) refreshPalette(instance)
}

export function applyImportedWheelStyle(instance: ImportedInstance, style: WheelStyleId): void {
  instance.wheelStyle = style
  const option = getWheelOption(style)
  for (const mat of instance.rimMaterials) {
    // Palette wheel material is driven by its texture.
    if (mat === instance.wheelMaterial) continue
    mat.color.setHex(option.color)
    mat.metalness = option.metalness
    mat.roughness = option.roughness
  }
  if (instance.wheelMaterial) refreshPalette(instance)
}
