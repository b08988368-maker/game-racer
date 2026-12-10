export type HandlingMode = 'arcade' | 'balanced' | 'sim_lite';

export type SurfaceType = 'asphalt' | 'wet_asphalt' | 'gravel' | 'grass' | 'dirt' | 'mud' | 'sand';

export interface AssistSettings {
  abs: boolean;
  racingLine: boolean;
}

export interface UnifiedDrivingIntent {
  steer: number;
  throttle: number;
  brake: number;
}

/**
 * Single shared input-intent curve for keyboard, gamepad, and touch controls.
 * Applies smooth symmetric steering shaping and progressive pedal response with zero hidden assists.
 */
export function mapUnifiedDrivingIntent(
  rawSteer: number,
  rawThrottle: number,
  rawBrake: number,
): UnifiedDrivingIntent {
  const s = Math.max(-1, Math.min(1, Number.isFinite(rawSteer) ? rawSteer : 0));
  const sAbs = Math.abs(s);
  const shapedSteer = Math.sign(s) * (sAbs * 0.62 + sAbs * sAbs * 0.38);

  const t = Math.max(0, Math.min(1, Number.isFinite(rawThrottle) ? rawThrottle : 0));
  const shapedThrottle = t <= 0 ? 0 : Math.min(1, t * 0.72 + t * t * 0.28);

  const b = Math.max(0, Math.min(1, Number.isFinite(rawBrake) ? rawBrake : 0));
  const shapedBrake = b <= 0 ? 0 : Math.min(1, b * 0.78 + b * b * 0.22);

  return {
    steer: shapedSteer,
    throttle: shapedThrottle,
    brake: shapedBrake,
  };
}

/**
 * Calibrates braking effectiveness between manual threshold braking, ABS modulation, and panic lockup.
 * Threshold braking (0.68..0.88 pedal without ABS lock) delivers peak tire deceleration (1.06x).
 * Panic lockup (>0.90 pedal with ABS OFF) skids wheels, reducing stopping power to ~0.77x and hurting turn-in.
 * ABS prevents wheel lockup cleanly (~0.97x) while keeping threshold modulation rewarding.
 */
export function computeBrakeFrictionFactor(
  effectiveBrake: number,
  absEnabled: boolean,
  absPulsePhase: number,
): { frictionMult: number; locked: boolean; absActive: boolean } {
  const b = Math.max(0, Math.min(1, effectiveBrake));
  if (b <= 0.01) {
    return { frictionMult: 1.0, locked: false, absActive: false };
  }
  if (absEnabled) {
    const absActive = b > 0.76;
    const pulse = absActive ? 0.96 + Math.sin(absPulsePhase) * 0.03 : 1.0;
    return { frictionMult: pulse, locked: false, absActive };
  }
  if (b > 0.90) {
    const lockOsc = 0.77 + Math.sin(absPulsePhase * 0.65) * 0.03;
    return { frictionMult: lockOsc, locked: true, absActive: false };
  }
  if (b >= 0.68) {
    // Sweet-spot threshold braking peaks right before tire lockup
    const t = 1 - Math.abs(b - 0.80) / 0.14;
    return { frictionMult: 1.01 + Math.max(0, t) * 0.07, locked: false, absActive: false };
  }
  return { frictionMult: 0.98, locked: false, absActive: false };
}

export interface PhysicsTuningParams {
  tireGripMultiplier: number;
  pacejkaStiffness: number;
  pacejkaShape: number;
  suspensionStiffness: number;
  suspensionDamping: number;
  aeroDownforce: number;
  aeroDrag: number;
  weightTransfer: number;
  driftSlipEase: number;
  steerSpeedSensitivity: number;
}

export interface SurfacePhysicsSpec {
  id: SurfaceType;
  label: string;
  gripMultiplier: number;
  rollingResistance: number;
  lateralDamping: number;
  bumpAmplitude: number;
  particleColor: string;
}

export interface TuningSliderDef {
  key: keyof PhysicsTuningParams;
  label: string;
  min: number;
  max: number;
  step: number;
  unit: string;
  explanation: string;
}

/** Fixed simulation step: 120 Hz for anti-tunneling collision & stiff suspension stability */
export const FIXED_PHYSICS_DT = 1 / 120;

/** Clamp incoming frame delta so tab switches or hitches never explode physics */
export const MAX_FRAME_DELTA_SEC = 0.036;

/** Hard cap on physics substeps per render frame to prevent CPU spiral-of-death */
export const MAX_PHYSICS_SUBSTEPS = 4;

/** Continuous collision substep displacement threshold (meters) */
export const CONTINUOUS_STEP_DISTANCE_M = 0.45;

/** Heavy downward gravity acceleration (m/s^2) keeping high-speed chassis planted on crests */
export const AIR_GRAVITY_MPS2 = 56.0;

/** Standard gravitational acceleration for normal tire load calculations */
export const STANDARD_GRAVITY_MPS2 = 9.81;

/** 6-speed gearbox speed upper thresholds (km/h) & per-gear torque punch multipliers */
export const GEAR_THRESHOLDS_KMH = [0, 58, 112, 168, 224, 284, 405] as const;
export const GEAR_TORQUE_MULTIPLIERS = [1.0, 1.38, 1.22, 1.08, 0.96, 0.87, 0.80] as const;

export function computeGearboxDriveState(
  forwardSpeedMs: number,
  throttle: boolean,
): { gear: number; rpm: number; torqueMult: number } {
  const speedKmh = Math.abs(forwardSpeedMs) * 3.6;
  if (forwardSpeedMs < -0.5) {
    return {
      gear: -1,
      rpm: Math.min(0.95, Math.max(0.2, (speedKmh / 72) * 0.72 + 0.22)),
      torqueMult: 0.88,
    };
  }
  if (speedKmh < 2.5) {
    return { gear: 0, rpm: throttle ? 0.56 : 0.16, torqueMult: 1.28 };
  }
  let gear = 1;
  for (let g = 1; g <= 6; g++) {
    if (speedKmh <= GEAR_THRESHOLDS_KMH[g] || g === 6) {
      gear = g;
      break;
    }
  }
  const low = GEAR_THRESHOLDS_KMH[gear - 1];
  const high = GEAR_THRESHOLDS_KMH[gear];
  const ratio = Math.min(1, Math.max(0, (speedKmh - low) / Math.max(1, high - low)));
  // Power band peaks around 45%..85% of each gear before shifting
  const powerBand = 0.88 + 0.22 * Math.sin(ratio * Math.PI * 0.92);
  return {
    gear,
    rpm: Math.min(0.97, Math.max(0.24, 0.32 + ratio * 0.65)),
    torqueMult: GEAR_TORQUE_MULTIPLIERS[gear] * powerBand,
  };
}

export const SURFACE_MODIFIERS: Record<SurfaceType, SurfacePhysicsSpec> = {
  asphalt: {
    id: 'asphalt',
    label: 'DRY ASPHALT',
    gripMultiplier: 1.0,
    rollingResistance: 0.44,
    lateralDamping: 1.0,
    bumpAmplitude: 0.0,
    particleColor: '#CBD5E1',
  },
  wet_asphalt: {
    id: 'wet_asphalt',
    label: 'WET ASPHALT',
    gripMultiplier: 0.84,
    rollingResistance: 0.54,
    lateralDamping: 0.87,
    bumpAmplitude: 0.008,
    particleColor: '#BAE6FD',
  },
  gravel: {
    id: 'gravel',
    label: 'GRAVEL SHOULDER',
    gripMultiplier: 0.68,
    rollingResistance: 0.98,
    lateralDamping: 0.76,
    bumpAmplitude: 0.045,
    particleColor: '#94A3B8',
  },
  grass: {
    id: 'grass',
    label: 'TURF VERGE',
    gripMultiplier: 0.58,
    rollingResistance: 1.24,
    lateralDamping: 0.69,
    bumpAmplitude: 0.036,
    particleColor: '#86EFAC',
  },
  dirt: {
    id: 'dirt',
    label: 'CANYON DIRT',
    gripMultiplier: 0.60,
    rollingResistance: 1.15,
    lateralDamping: 0.70,
    bumpAmplitude: 0.058,
    particleColor: '#D97706',
  },
  mud: {
    id: 'mud',
    label: 'DEEP MUD',
    gripMultiplier: 0.46,
    rollingResistance: 1.66,
    lateralDamping: 0.58,
    bumpAmplitude: 0.052,
    particleColor: '#78350F',
  },
  sand: {
    id: 'sand',
    label: 'COASTAL SAND',
    gripMultiplier: 0.49,
    rollingResistance: 1.54,
    lateralDamping: 0.62,
    bumpAmplitude: 0.04,
    particleColor: '#FDE68A',
  },
};

export const HANDLING_PRESETS: Record<
  HandlingMode,
  {
    label: string;
    tagline: string;
    tuning: PhysicsTuningParams;
    defaultAssists: AssistSettings;
  }
> = {
  arcade: {
    label: 'Arcade',
    tagline: 'Grippy mechanical bite with forgiving rear slip and crisp weight transfer.',
    tuning: {
      tireGripMultiplier: 1.10,
      pacejkaStiffness: 10.4,
      pacejkaShape: 1.26,
      suspensionStiffness: 46,
      suspensionDamping: 7.9,
      aeroDownforce: 1.14,
      aeroDrag: 0.94,
      weightTransfer: 1.12,
      driftSlipEase: 1.22,
      steerSpeedSensitivity: 0.50,
    },
    defaultAssists: {
      abs: true,
      racingLine: true,
    },
  },
  balanced: {
    label: 'Balanced',
    tagline: 'Grippy street physics with real mass, weight shift, and readable tyre slip.',
    tuning: {
      tireGripMultiplier: 1.00,
      pacejkaStiffness: 9.7,
      pacejkaShape: 1.34,
      suspensionStiffness: 44,
      suspensionDamping: 7.5,
      aeroDownforce: 1.05,
      aeroDrag: 0.96,
      weightTransfer: 1.28,
      driftSlipEase: 1.12,
      steerSpeedSensitivity: 0.53,
    },
    defaultAssists: {
      abs: true,
      racingLine: false,
    },
  },
  sim_lite: {
    label: 'Sim-Lite',
    tagline: 'Sharp front bite, manual threshold braking, and zero training wheels.',
    tuning: {
      tireGripMultiplier: 0.90,
      pacejkaStiffness: 8.6,
      pacejkaShape: 1.46,
      suspensionStiffness: 41,
      suspensionDamping: 7.3,
      aeroDownforce: 0.92,
      aeroDrag: 1.02,
      weightTransfer: 1.34,
      driftSlipEase: 0.94,
      steerSpeedSensitivity: 0.56,
    },
    defaultAssists: {
      abs: false,
      racingLine: false,
    },
  },
};

export const TUNING_SLIDER_DEFS: TuningSliderDef[] = [
  {
    key: 'tireGripMultiplier',
    label: 'Peak Tire Grip (D)',
    min: 0.65,
    max: 1.5,
    step: 0.02,
    unit: 'x',
    explanation: 'Scales maximum Pacejka tire friction before the car begins to slide.',
  },
  {
    key: 'pacejkaStiffness',
    label: 'Corner Bite (B)',
    min: 5.0,
    max: 14.0,
    step: 0.2,
    unit: '',
    explanation: 'Controls how sharply lateral grip builds at small steering angles.',
  },
  {
    key: 'pacejkaShape',
    label: 'Slip Breakaway (C)',
    min: 1.05,
    max: 1.85,
    step: 0.02,
    unit: '',
    explanation: 'Higher values make tire grip drop off more abruptly past peak slip.',
  },
  {
    key: 'suspensionStiffness',
    label: 'Spring Stiffness',
    min: 22,
    max: 68,
    step: 1,
    unit: 'kN/m',
    explanation: 'Stiffer springs reduce body roll and keep camber flat over curbs.',
  },
  {
    key: 'suspensionDamping',
    label: 'Damper Control',
    min: 3.5,
    max: 12.0,
    step: 0.2,
    unit: '',
    explanation: 'Absorbs suspension bounce after landing jumps or hitting shoulders.',
  },
  {
    key: 'weightTransfer',
    label: 'Weight Transfer',
    min: 0.3,
    max: 1.6,
    step: 0.05,
    unit: 'x',
    explanation: 'Shifts vertical tire load under braking, launch, and hard cornering.',
  },
  {
    key: 'aeroDownforce',
    label: 'Aero Downforce',
    min: 0.3,
    max: 1.8,
    step: 0.05,
    unit: 'x',
    explanation: 'Presses tires harder into the asphalt as speed rises above 140 km/h.',
  },
  {
    key: 'aeroDrag',
    label: 'Aero Drag',
    min: 0.7,
    max: 1.35,
    step: 0.02,
    unit: 'x',
    explanation: 'Air resistance opposing top speed at 250+ km/h.',
  },
  {
    key: 'driftSlipEase',
    label: 'Drift Angle Bias',
    min: 0.55,
    max: 1.55,
    step: 0.05,
    unit: 'x',
    explanation: 'Makes sustaining rear power-slides easier or tighter during handbrake turns.',
  },
  {
    key: 'steerSpeedSensitivity',
    label: 'Speed Steer Damp',
    min: 0.25,
    max: 0.8,
    step: 0.02,
    unit: '',
    explanation: 'Reduces front wheel angle at highway speed to prevent twitchy steering.',
  },
];

export const ASSIST_LABELS: {
  key: keyof AssistSettings;
  label: string;
  explanation: string;
}[] = [
  {
    key: 'racingLine',
    label: 'Racing Line Guide',
    explanation: 'Projects optimal apex path and corner braking markers on track.',
  },
  {
    key: 'abs',
    label: 'ABS (Anti-Lock Brakes)',
    explanation: 'Prevents wheel lockup on panic braking; threshold braking off-ABS still stops shorter.',
  },
];
