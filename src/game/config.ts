/** Shared tuning values for APEX RUSH. */

export const FIXED_DT = 1 / 60

export const CAR = {
  mass: 980,
  /** Moment of inertia about the vertical axis (kg m^2). */
  yawInertia: 1350,
  chassisHalf: { x: 0.84, y: 0.22, z: 1.85 },
  wheelRadius: 0.33,
  suspensionRest: 0.22,
  wheelConnY: 0.06,
  /** Wheel positions in chassis space. Index 0..3 = FL, FR, RL, RR. */
  wheels: [
    { x: -0.78, z: 1.22, front: true },
    { x: 0.78, z: 1.22, front: true },
    { x: -0.78, z: -1.18, front: false },
    { x: 0.78, z: -1.18, front: false },
  ],
  spawnHeight: 0.62,
  maxEngineForce: 3200,
  maxSpeed: 56,
  /**
   * Linear damping of the car body (1/s). Together with the power fade this
   * sets the real terminal speed slightly below maxSpeed * topSpeedMul.
   * Shared with the garage stat sheet (vehicles/stats.ts).
   */
  linearDamping: 0.015,
  reverseForce: 1600,
  maxReverseSpeed: 14,
  brakeForce: 85,
  /** Rear brake value while the handbrake is held. */
  handbrakeBrake: 3,
  /** Base tyre friction passed to the Rapier wheel controller. */
  frontFrictionSlip: 2.35,
  rearFrictionSlip: 2.24,
  /** Lateral grip damping per axle at small slip (1/s). */
  frontGrip: 0.8,
  rearGrip: 0.76,
  /** Peak lateral force per axle (g), before cornering and load losses. */
  gripPeakForceFront: 0.52,
  gripPeakForceRear: 0.5,
  /** Slip at peak grip (tan of slip angle), falloff distance and minimum grip fraction. */
  gripPeakSlip: 0.15,
  gripFalloffSlip: 0.36,
  gripFalloff: 0.45,
  /** Rear grip during handbrake use, and how fast rear grip returns (1/s). */
  handbrakeGripScale: 0.62,
  gripRecoverRate: 4.5,
  /** High-speed front grip loss and throttle-induced rear grip loss (fractions). */
  frontSpeedGripLoss: 0.07,
  powerOversteer: 0.36,
  /** How much of the throttle oversteer fades at high speed (0..1). */
  powerHighSpeedFade: 0.78,
  /** Axle load shift under braking/acceleration, and cornering load grip loss. */
  loadTransfer: 0.08,
  lateralLoadLoss: 0.08,
  /** Target yaw rate at full steering (rad/s), at low and high speed. */
  yawRateLow: 0.82,
  yawRateHigh: 0.44,
  yawRateGain: 15.0,
  /** Extra yaw rate allowed while drifting, and how fast that allowance fades (1/s). */
  driftYawBoost: 0.32,
  driftHoldDecay: 1.25,
  /** Yaw rate ceiling (rad/s) at low and high speed. */
  maxYawRateLow: 0.9,
  maxYawRateHigh: 0.52,
  /** Target body slip (rad) at full steering: normal, plus handbrake and throttle hold. */
  slipNormal: 0.05,
  slipDrift: 0.25,
  slipThrottle: 0.08,
  /** Yaw rate response to slip error (rad/s per rad). */
  slipGain: 4.0,
  /** Hard spin limiter above this slip angle (rad). */
  driftLimitSlip: 0.5,
  driftLimitGain: 16,
  maxSteer: 0.55,
  steerSpeedFactor: 0.07,
  steerRate: 9.5,
  steerReturnRate: 14,
  suspension: {
    stiffness: 42,
    compression: 2.4,
    relaxation: 3.0,
    maxForce: 30000,
    maxTravel: 0.2,
  },
} as const

export const PALETTE = {
  paint: 0x156b51,
  paintDark: 0x0a382c,
  cream: 0xf1e7d3,
  carbon: 0x111417,
  bronze: 0xc59a63,
  caliper: 0xd8342a,
  glass: 0x0a1317,
  tire: 0x121316,
  chrome: 0xb9bec4,
  fog: 0xe4ae87,
  skyTop: 0x173566,
  skyHorizon: 0xf4ae7d,
  sun: 0xffd3a3,
} as const

/** Direction from the scene toward the sun (normalized). */
export const SUN_DIRECTION = { x: -0.62, y: 0.36, z: 0.5 }

export interface CameraMode {
  name: string
  /** Rigid bumper/hood view instead of a chase view. */
  hood: boolean
  /** Base distance behind the car (chase modes). */
  distance: number
  /** Extra distance at top speed. */
  extraDistance: number
  /** Base height above the car origin (chase modes). */
  height: number
  /** Extra height at top speed. */
  extraHeight: number
  /** Look-ahead distance at low speed. */
  lookAhead: number
  /** Extra look-ahead distance at top speed. */
  extraLookAhead: number
  fov: number
  maxFov: number
  /** Sideways shift toward the steering direction. */
  lateral: number
}

/** Camera presets. The camera action cycles through them. */
export const CAMERA_MODES: CameraMode[] = [
  {
    name: 'CHASE',
    hood: false,
    distance: 6.1,
    extraDistance: 1.5,
    height: 2.25,
    extraHeight: 0.35,
    lookAhead: 2.4,
    extraLookAhead: 2.8,
    fov: 58,
    maxFov: 70,
    lateral: 0.3,
  },
  {
    name: 'FAR CHASE',
    hood: false,
    distance: 9.0,
    extraDistance: 1.8,
    height: 3.2,
    extraHeight: 0.5,
    lookAhead: 3.0,
    extraLookAhead: 3.0,
    fov: 56,
    maxFov: 68,
    lateral: 0.3,
  },
  {
    name: 'HOOD',
    hood: true,
    distance: 0.78,
    extraDistance: 0,
    height: 0.44,
    extraHeight: 0,
    lookAhead: 18,
    extraLookAhead: 0,
    fov: 68,
    maxFov: 79,
    lateral: 0,
  },
]

/** Nitro boost tuning. Energy is measured in points from 0 to capacity. */
export const NITRO = {
  /** Maximum stored energy. */
  capacity: 100,
  /** Energy used per second while boosting (about 4.2 s from full). */
  drainRate: 24,
  /** Energy restored per second while inactive (about 11 s from empty). */
  regenRate: 9,
  /** Short wait before energy starts to regenerate after a boost. */
  regenDelay: 0.8,
  /** Minimum energy needed to start a new boost. */
  minStart: 14,
  /** Smoothing rates for boost power build-up and fade-out (1/s). */
  attackRate: 9,
  releaseRate: 5.5,
  /** Extra engine force at full boost (fraction of base engine force). */
  engineBoost: 0.65,
  /** Extra top speed allowed at full boost (m/s). */
  speedBonus: 10,
  /** Extra camera FOV at full boost (degrees). */
  fovBoost: 5,
  /** AI wait after a boost before it may boost again (seconds). */
  aiCooldownMin: 7,
  /** Extra AI cooldown scaled by (1 - nitroSkill) (seconds). */
  aiCooldownRange: 9,
} as const

/** HUD starting values (RaceField fills the real live values). */
export const RACE = {
  position: 1,
  fieldSize: 1,
} as const

