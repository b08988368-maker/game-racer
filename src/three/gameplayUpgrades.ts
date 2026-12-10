import type { EaTraxEntry } from '../audio/musicEngine';
import type { CarSpec, EngineSoundProfile, RaceMode, TrackDifficulty } from '../types/game';
import { computeDriftCashBonus, type DriftStyleRank } from './driftScoring';

export interface RampLaunchInput {
  forwardSpeedMs: number;
  launchAngleRad: number;
  nosActive: boolean;
}

export interface PatrolTriggerInput {
  speedKmh: number;
  distSq: number;
  detectRadiusM: number;
  speedTriggerKmh: number;
  bumped: boolean;
  recklessTrigger?: boolean;
}

export interface TrafficSpawnSlot {
  trackIdx: number;
  laneOffset: number;
  isTruck: boolean;
  isOncoming: boolean;
  specIndex: number;
  paintHex: string;
  cruiseSpeedMs: number;
}

export const TRAFFIC_PAINT_PALETTE = [
  '#E2E8F0',
  '#94A3B8',
  '#334155',
  '#1E293B',
  '#1E3A8A',
  '#2563EB',
  '#065F46',
  '#991B1B',
  '#D97706',
  '#78350F',
  '#475569',
  '#F8FAFC',
] as const;

export const POLICE_PATROL_DETECT_RADIUS_M = 105;
export const POLICE_PATROL_SPEED_TRIGGER_KMH = 95;
export const POLICE_PATROL_EASY_SPEED_TRIGGER_KMH = 105;

/**
 * Concave stunt-ramp elevation profile so cars transition smoothly onto the kicker lip
 * and catch high upward trajectory off the tip.
 */
export function computeRampDeckHeight(alongM: number, lengthM: number, heightM: number): number {
  if (lengthM <= 0 || alongM <= 0) return 0;
  const t = Math.min(1, Math.max(0, alongM / lengthM));
  // Smooth concave parabola blending linear slope + quadratic kicker lip
  return (t * 0.42 + t * t * 0.58) * heightM;
}

/**
 * Computes controlled arcade vertical launch velocity when hitting a ramp lip.
 * Produces a snappy, weighty ~0.40s to 0.64s arc (~2.1m-3.25m peak height) that lands inside the road.
 */
export function computeRampLaunchVerticalVel({
  forwardSpeedMs,
  launchAngleRad,
  nosActive,
}: RampLaunchInput): number {
  const safeSpeed = Math.max(0, forwardSpeedMs);
  const slopeImpulse = safeSpeed * Math.sin(launchAngleRad) * 0.70;
  const lipKick = safeSpeed * 0.032 + (nosActive ? 1.1 : 0.45);
  return Math.min(9.85, Math.max(5.45, slopeImpulse + lipKick));
}

/**
 * Firm downward gravity scaling so cars track a planted, weighty parabolic trajectory onto the landing pad.
 */
export function computeAirGravityScale(forwardSpeedMs: number, nosActive: boolean): number {
  const speedRatio = Math.min(1, Math.max(0, forwardSpeedMs) / 90);
  const nosLift = nosActive ? 0.03 : 0;
  return Math.max(0.86, 0.95 - speedRatio * 0.06 - nosLift);
}

/**
 * Computes suspension bottom-out jounce impulse on touchdown from vertical velocity.
 */
export function computeLandingJounceVel(verticalVelMps: number): number {
  return Math.min(9.5, Math.max(2.2, Math.abs(verticalVelMps) * 0.68));
}

/**
 * Easy-to-trigger patrol pursuit detection:
 * triggers on nearby speeding (>= 95 km/h within 105m), ramming a cruiser,
 * or reckless street infractions (traffic crash, smashing props, speed traps).
 */
export function evaluatePatrolPursuitTrigger({
  speedKmh,
  distSq,
  detectRadiusM,
  speedTriggerKmh,
  bumped,
  recklessTrigger = false,
}: PatrolTriggerInput): boolean {
  if (bumped) return true;
  const maxDetectSq = detectRadiusM * detectRadiusM;
  if (recklessTrigger && distSq <= maxDetectSq * 2.25) return true;
  return speedKmh >= speedTriggerKmh && distSq <= maxDetectSq;
}

/**
 * Accelerated Heat 1 -> Heat 5 escalation curve so pursuits ramp up quickly into
 * Interceptors, Roadblocks, Rhinos, and Chopper chases.
 */
export function computeEscalatedHeatLevel(sessionBounty: number, maxHeatCap: number): number {
  const rawHeat =
    sessionBounty >= 30000
      ? 5
      : sessionBounty >= 16500
        ? 4
        : sessionBounty >= 7800
          ? 3
          : sessionBounty >= 2800
            ? 2
            : 1;
  return Math.max(1, Math.min(maxHeatCap, rawHeat));
}

/**
 * Generates evenly distributed multi-lane civilian traffic slots around the circuit,
 * keeping the immediate starting grid zone clear so launches never pile up.
 */
export function generateTrafficSpawnSlots(
  count: number,
  totalSamples: number,
  roadHalfWidth: number,
  oncomingFraction = 0,
): TrafficSpawnSlot[] {
  const slots: TrafficSpawnSlot[] = [];
  if (count <= 0 || totalSamples < 40) return slots;

  const usableStart = 12;
  const usableEnd = totalSamples - 16;
  const span = Math.max(1, usableEnd - usableStart);
  const maxLane = Math.max(4.4, roadHalfWidth - 1.9);
  const laneFracs = roadHalfWidth >= 12.5
    ? [-0.78, -0.46, -0.16, 0.16, 0.46, 0.78]
    : [-0.72, -0.24, 0.24, 0.72];

  // Deterministic sporty & daily-driver civilian spec indices (cars 0..6 excluding high-end exotics)
  const carSpecIndices = [0, 1, 2, 3, 4, 5];
  const clampedOncoming = Math.max(0, Math.min(0.6, oncomingFraction));

  for (let i = 0; i < count; i++) {
    const frac = (i + 0.35 + ((i % 3) - 1) * 0.12) / count;
    const rawIdx = Math.floor(usableStart + Math.min(0.995, Math.max(0.005, frac)) * span);
    const trackIdx = ((rawIdx % totalSamples) + totalSamples) % totalSamples;
    const laneStep = (i * 3 + Math.floor(i / 2)) % laneFracs.length;
    let laneOffset = Number((laneFracs[laneStep] * maxLane).toFixed(2));
    let isOncoming = false;
    if (clampedOncoming > 0) {
      isOncoming = ((i * 37 + 13) % 100) / 100 < clampedOncoming;
      const sideFracs = [0.24, 0.52, 0.80];
      const mag = sideFracs[(i + Math.floor(i / 2)) % sideFracs.length] * maxLane;
      laneOffset = Number(((isOncoming ? -1 : 1) * Math.max(2.0, mag)).toFixed(2));
    }
    const isTruck = i % 5 === 0;
    const specIndex = isTruck ? 1 : carSpecIndices[i % carSpecIndices.length];
    const paintHex = TRAFFIC_PAINT_PALETTE[(i * 5 + 3) % TRAFFIC_PAINT_PALETTE.length];
    const cruiseSpeedMs = isTruck
      ? 14 + (i % 3) * 1.4
      : 18 + (i % 5) * 1.9;

    slots.push({
      trackIdx,
      laneOffset,
      isTruck,
      isOncoming,
      specIndex,
      paintHex,
      cruiseSpeedMs,
    });
  }

  return slots;
}

/**
 * Verifies every soundtrack entry matches the Nightdrive / Hype Phonk energy profile.
 */
export function isNightdriveOrHypePhonkTrack(entry: EaTraxEntry): boolean {
  const combined = `${entry.title} ${entry.artist} ${entry.genre}`;
  const hasPhonkOrNightdrive = /(phonk|nightdrive|cowbell|drift|wave)/i.test(combined);
  const bannedGenre = /(synthwave|electro breakbeat|liquid drum|drum & bass|neffex)/i.test(combined);
  return hasPhonkOrNightdrive && !bannedGenre && entry.bpm >= 138;
}

export type LaunchGrade = 'perfect' | 'wheelspin' | 'standard';

export interface CountdownLaunchResult {
  grade: LaunchGrade;
  speedBoostMs: number;
  boostDurationSec: number;
  nosBonus: number;
  bountyBonus: number;
  wheelspinParticles: boolean;
  callout: string;
}

/**
 * Evaluates grid launch precision when countdown hits GO.
 * Holding RPM inside the 68%-88% sweet spot yields maximum traction + NOS boost;
 * pinning the rev limiter (> 88%) triggers dramatic wheelspin; below 68% rolls off cleanly.
 */
export function evaluateCountdownLaunch(
  rpm: number,
  throttleHeld: boolean,
  turboLevel: number,
): CountdownLaunchResult {
  const safeTurbo = Math.max(1, Math.min(5, turboLevel));
  if (!throttleHeld) {
    return {
      grade: 'standard',
      speedBoostMs: 0,
      boostDurationSec: 0,
      nosBonus: 0,
      bountyBonus: 0,
      wheelspinParticles: false,
      callout: 'GO!',
    };
  }
  if (rpm >= 0.68 && rpm <= 0.88) {
    return {
      grade: 'perfect',
      speedBoostMs: 17.5 + safeTurbo * 1.15,
      boostDurationSec: 0.95,
      nosBonus: 15,
      bountyBonus: 450,
      wheelspinParticles: false,
      callout: 'PERFECT LAUNCH! +15% NOS · +$450 BOUNTY',
    };
  }
  if (rpm > 0.88) {
    return {
      grade: 'wheelspin',
      speedBoostMs: 12.2 + safeTurbo * 0.85,
      boostDurationSec: 0.65,
      nosBonus: 5,
      bountyBonus: 150,
      wheelspinParticles: true,
      callout: 'WHEELSPIN LAUNCH! +$150 BOUNTY',
    };
  }
  return {
    grade: 'standard',
    speedBoostMs: 6.0 + safeTurbo * 0.45,
    boostDurationSec: 0.25,
    nosBonus: 0,
    bountyBonus: 0,
    wheelspinParticles: false,
    callout: 'CLEAN LAUNCH! GO!',
  };
}

export interface SlipstreamSlingshotState {
  charge: number; // 0..1
  boostTimer: number;
  cooldownTimer: number;
}

export function createSlipstreamSlingshotState(): SlipstreamSlingshotState {
  return { charge: 0, boostTimer: 0, cooldownTimer: 0 };
}

export interface SlipstreamSlingshotStep {
  triggered: boolean;
  nosBonus: number;
  bountyBonus: number;
  speedKickMs: number;
}

/**
 * Advances aerodynamic slipstream slingshot charge while drafting behind rivals or traffic.
 * Reaching 100% charge fires an automatic Slingshot overtake surge.
 */
export function stepSlipstreamSlingshot(
  state: SlipstreamSlingshotState,
  drafting: boolean,
  forwardSpeedMs: number,
  dt: number,
): SlipstreamSlingshotStep {
  const stepDt = Math.max(0, dt);
  if (state.boostTimer > 0) {
    state.boostTimer = Math.max(0, state.boostTimer - stepDt);
  }
  if (state.cooldownTimer > 0) {
    state.cooldownTimer = Math.max(0, state.cooldownTimer - stepDt);
  }

  if (drafting && forwardSpeedMs >= 26 && state.boostTimer <= 0 && state.cooldownTimer <= 0) {
    state.charge = Math.min(1, state.charge + stepDt * 0.88);
    if (state.charge >= 1) {
      state.charge = 0;
      state.boostTimer = 1.15;
      state.cooldownTimer = 2.5;
      return {
        triggered: true,
        nosBonus: 12,
        bountyBonus: 500,
        speedKickMs: 7.5,
      };
    }
  } else if (state.boostTimer <= 0) {
    state.charge = Math.max(0, state.charge - stepDt * 0.55);
  }

  return {
    triggered: false,
    nosBonus: 0,
    bountyBonus: 0,
    speedKickMs: 0,
  };
}

export type StyleComboEventType =
  | 'near_miss'
  | 'drift_exit'
  | 'mega_air'
  | 'smash'
  | 'shortcut'
  | 'roadblock'
  | 'takedown'
  | 'overtake'
  | 'jammer_escape'
  | 'boost_pad'
  | 'pickup_orb'
  | 'airborne_escape';

export interface StyleComboState {
  multiplier: number; // 1..5
  streak: number;
  points: number;
  timerSec: number;
  maxTimerSec: number;
}

export function createStyleComboState(): StyleComboState {
  return {
    multiplier: 1,
    streak: 0,
    points: 0,
    timerSec: 0,
    maxTimerSec: 5.5,
  };
}

export interface StyleComboStepResult {
  bountyAwarded: number;
  milestoneMult: number | null;
  expired: boolean;
}

const STYLE_EVENT_POINTS: Record<StyleComboEventType, { stylePts: number; baseBounty: number; streakWeight: number }> = {
  near_miss: { stylePts: 350, baseBounty: 350, streakWeight: 1 },
  drift_exit: { stylePts: 450, baseBounty: 300, streakWeight: 1 },
  mega_air: { stylePts: 700, baseBounty: 650, streakWeight: 2 },
  smash: { stylePts: 250, baseBounty: 300, streakWeight: 1 },
  shortcut: { stylePts: 800, baseBounty: 1500, streakWeight: 2 },
  roadblock: { stylePts: 900, baseBounty: 1500, streakWeight: 2 },
  takedown: { stylePts: 1200, baseBounty: 2500, streakWeight: 2 },
  overtake: { stylePts: 550, baseBounty: 350, streakWeight: 1 },
  jammer_escape: { stylePts: 850, baseBounty: 1200, streakWeight: 2 },
  boost_pad: { stylePts: 300, baseBounty: 250, streakWeight: 1 },
  pickup_orb: { stylePts: 450, baseBounty: 750, streakWeight: 1 },
  airborne_escape: { stylePts: 750, baseBounty: 950, streakWeight: 2 },
};

/**
 * Unified Street Style Combo state machine linking drifts, near-misses, stunts, shortcuts, and takedowns.
 */
export function stepStyleComboState(
  state: StyleComboState,
  event: StyleComboEventType | null,
  dt: number,
  customBaseBounty?: number,
): StyleComboStepResult {
  const stepDt = Math.max(0, dt);
  if (event) {
    const spec = STYLE_EVENT_POINTS[event];
    const prevMult = state.multiplier;
    state.streak += spec.streakWeight;
    state.multiplier = Math.min(5, 1 + Math.floor(state.streak / 2));
    state.points += spec.stylePts * state.multiplier;
    state.timerSec = state.maxTimerSec;
    const baseBounty = customBaseBounty ?? spec.baseBounty;
    return {
      bountyAwarded: Math.round(baseBounty * state.multiplier),
      milestoneMult: state.multiplier > prevMult ? state.multiplier : null,
      expired: false,
    };
  }

  if (state.timerSec > 0) {
    state.timerSec = Math.max(0, state.timerSec - stepDt);
    if (state.timerSec === 0) {
      state.multiplier = 1;
      state.streak = 0;
      state.points = 0;
      return { bountyAwarded: 0, milestoneMult: null, expired: true };
    }
  }

  return { bountyAwarded: 0, milestoneMult: null, expired: false };
}

export interface RedlineShiftZoneInfo {
  inRedline: boolean;
  shiftNow: boolean;
  ledCount: number; // 0..6
}

/**
 * Drives sequential 6-LED tachometer shift strip and redline shift cue.
 */
export function computeRedlineShiftZone(rpm: number, gear: number): RedlineShiftZoneInfo {
  const safeRpm = Number.isFinite(rpm) ? Math.max(0, Math.min(1, rpm)) : 0;
  const ledCount = Math.max(0, Math.min(6, Math.round(Math.max(0, (safeRpm - 0.58) / 0.36) * 6)));
  return {
    inRedline: safeRpm >= 0.85,
    shiftNow: safeRpm >= 0.88 && gear >= 1 && gear < 6,
    ledCount,
  };
}

export type ConcreteEngineSoundProfile = Exclude<EngineSoundProfile, 'auto'>;

export interface EngineSoundProfileMeta {
  id: ConcreteEngineSoundProfile;
  label: string;
  shortLabel: string;
  tagline: string;
  hasTurbo: boolean;
  isElectric: boolean;
}

export const ENGINE_SOUND_PROFILES: EngineSoundProfileMeta[] = [
  {
    id: 'i4_turbo',
    label: '2.0L Turbo Inline-4',
    shortLabel: 'I4 Turbo',
    tagline: 'Crisp spool & anti-lag rally flutter',
    hasTurbo: true,
    isElectric: false,
  },
  {
    id: 'v6_twin_turbo',
    label: '3.0L Twin-Turbo I6/V6',
    shortLabel: 'V6/I6 TT',
    tagline: 'Smooth twin-scroll boost & 2JZ howl',
    hasTurbo: true,
    isElectric: false,
  },
  {
    id: 'v8_muscle',
    label: '6.2L Cammed V8',
    shortLabel: 'V8 Muscle',
    tagline: 'Deep cross-plane chop & thunderous bark',
    hasTurbo: false,
    isElectric: false,
  },
  {
    id: 'v10_screamer',
    label: '5.2L V10 Screamer',
    shortLabel: 'V10 F1',
    tagline: 'Razor-sharp odd-fire supercar wail',
    hasTurbo: false,
    isElectric: false,
  },
  {
    id: 'v12_hyper',
    label: '6.5L V12 Hyper',
    shortLabel: 'V12 Hyper',
    tagline: 'Sky-high 9500 RPM Le Mans crescendo',
    hasTurbo: false,
    isElectric: false,
  },
  {
    id: 'rotary_brap',
    label: 'Twin-Rotor 13B Brap',
    shortLabel: 'Rotary 13B',
    tagline: 'Bridgeport idle chop & high-RPM buzz',
    hasTurbo: true,
    isElectric: false,
  },
  {
    id: 'flat6_gt',
    label: '4.0L Flat-6 GT3',
    shortLabel: 'Flat-6 GT',
    tagline: 'Metallic boxer bark & dry-sump rasp',
    hasTurbo: false,
    isElectric: false,
  },
  {
    id: 'electric_whine',
    label: 'Tri-Motor EV Hyper',
    shortLabel: 'EV Turbine',
    tagline: 'Silent exhaust with pure inverter sweep',
    hasTurbo: false,
    isElectric: true,
  },
];

export const CAR_AUTO_ENGINE_PROFILES: Record<string, ConcreteEngineSoundProfile> = {
  cobalt_gt: 'i4_turbo',
  golf_gti: 'i4_turbo',
  silvia_s15: 'i4_turbo',
  rx7_fd3s: 'rotary_brap',
  suprafd_mk4: 'v6_twin_turbo',
  m4_gts: 'v6_twin_turbo',
  apex_evo: 'i4_turbo',
  nissan_350z: 'v6_twin_turbo',
  skyline_r34: 'v6_twin_turbo',
  vipera_gts: 'v10_screamer',
  corvette_c6r: 'v8_muscle',
  gallardo_sv: 'v10_screamer',
  carrera_gtx: 'v12_hyper',
  boss_15_brz: 'flat6_gt',
  boss_14_wrx: 'i4_turbo',
  boss_13_370z: 'v6_twin_turbo',
  boss_12_rs4: 'v6_twin_turbo',
  boss_11_nsx: 'flat6_gt',
  boss_10_gti: 'i4_turbo',
  boss_9_taz: 'v6_twin_turbo',
  boss_8_vic: 'v6_twin_turbo',
  boss_7_izzy: 'rotary_brap',
  boss_6_jade: 'v8_muscle',
  boss_5_baron: 'flat6_gt',
  boss_4_earl: 'i4_turbo',
  boss_3_ming: 'v10_screamer',
  boss_2_bull: 'v8_muscle',
  m3_gtr: 'v8_muscle',
};

export function resolveCarEngineProfile(
  carId?: string,
  bodyStyle?: CarSpec['bodyStyle'],
  override?: EngineSoundProfile,
): ConcreteEngineSoundProfile {
  if (override && override !== 'auto') {
    return override;
  }
  if (carId && CAR_AUTO_ENGINE_PROFILES[carId]) {
    return CAR_AUTO_ENGINE_PROFILES[carId];
  }
  switch (bodyStyle) {
    case 'muscle':
      return 'v8_muscle';
    case 'gtr':
      return 'v6_twin_turbo';
    case 'exotic':
      return 'v10_screamer';
    case 'sedan':
    case 'coupe':
    default:
      return 'i4_turbo';
  }
}

/**
 * Checks whether circular sample index `idx` lies within `[cutStartIdx, cutEndIdx]`
 * (handles track wraparound around sample 0 cleanly).
 */
export function isSampleInsideBarrierCutout(
  idx: number,
  cutStartIdx: number,
  cutEndIdx: number,
  totalSamples: number,
): boolean {
  if (totalSamples <= 0) return false;
  const nIdx = ((idx % totalSamples) + totalSamples) % totalSamples;
  const nStart = ((cutStartIdx % totalSamples) + totalSamples) % totalSamples;
  const nEnd = ((cutEndIdx % totalSamples) + totalSamples) % totalSamples;
  if (nStart <= nEnd) {
    return nIdx >= nStart && nIdx <= nEnd;
  }
  return nIdx >= nStart || nIdx <= nEnd;
}

export interface MenuDynoState {
  speedKmh: number;
  peakSpeedKmh: number;
  topTargetKmh: number;
  accelStat: number;
  nitroStat: number;
  rpm: number;
  gear: number;
  elapsedPullSec: number;
  zeroTo100Sec: number | null;
  zeroTo200Sec: number | null;
  pullStarted: boolean;
}

export function createMenuDynoState(
  topTargetKmh: number,
  accelStat: number,
  nitroStat: number,
): MenuDynoState {
  return {
    speedKmh: 0,
    peakSpeedKmh: 0,
    topTargetKmh: Math.max(180, topTargetKmh),
    accelStat: Math.max(40, Math.min(100, accelStat)),
    nitroStat: Math.max(40, Math.min(100, nitroStat)),
    rpm: 0.2,
    gear: 1,
    elapsedPullSec: 0,
    zeroTo100Sec: null,
    zeroTo200Sec: null,
    pullStarted: false,
  };
}

const DYNO_GEAR_CAPS = [0, 0.23, 0.40, 0.57, 0.74, 0.90, 1.14];

export interface MenuDynoStepResult {
  upshifted: boolean;
  downshifted: boolean;
}

export function stepMenuDynoRun(
  state: MenuDynoState,
  dt: number,
  gasHeld: boolean,
  autoPull: boolean,
  nosHeld: boolean,
): MenuDynoStepResult {
  const safeDt = Math.max(0, Math.min(0.1, dt));
  const prevGear = state.gear;
  const accelerating = gasHeld || autoPull;
  const effectiveTopKmh = nosHeld ? state.topTargetKmh * 1.12 : state.topTargetKmh;

  if (accelerating) {
    if (!state.pullStarted) {
      state.pullStarted = true;
      state.elapsedPullSec = 0;
    }
    state.elapsedPullSec += safeDt;
    const speedFrac = Math.min(1, state.speedKmh / Math.max(1, effectiveTopKmh));
    // Strong launch punch tapering naturally into aero drag top-speed equilibrium
    const accelScale = (0.62 + (state.accelStat / 100) * 0.78) * (nosHeld ? 1.24 + (state.nitroStat / 100) * 0.14 : 1.0);
    const dragFactor = Math.max(0.035, 1.0 - Math.pow(speedFrac, 1.45));
    const gainRate = (effectiveTopKmh * 0.42) * accelScale * dragFactor;
    state.speedKmh = Math.min(effectiveTopKmh, state.speedKmh + gainRate * safeDt);
    if (effectiveTopKmh - state.speedKmh < 0.28) {
      state.speedKmh = effectiveTopKmh;
    }
  } else {
    // Engine braking + roller inertia coast-down
    const dragDecel = 14 + state.speedKmh * 0.19;
    state.speedKmh = Math.max(0, state.speedKmh - dragDecel * safeDt);
    if (state.speedKmh <= 0.1) {
      state.speedKmh = 0;
      state.pullStarted = false;
    }
  }

  if (state.speedKmh > state.peakSpeedKmh) {
    state.peakSpeedKmh = state.speedKmh;
  }
  if (state.zeroTo100Sec === null && state.speedKmh >= 100) {
    state.zeroTo100Sec = Number(state.elapsedPullSec.toFixed(2));
  }
  if (state.zeroTo200Sec === null && state.speedKmh >= 200) {
    state.zeroTo200Sec = Number(state.elapsedPullSec.toFixed(2));
  }

  // Compute realistic 6-speed gear & RPM from speed ratio against NA top target
  const naTop = Math.max(180, state.topTargetKmh);
  const ratio = state.speedKmh / naTop;
  let targetGear = 1;
  for (let g = 1; g <= 6; g++) {
    targetGear = g;
    if (ratio <= DYNO_GEAR_CAPS[g]) break;
  }
  state.gear = targetGear;

  const gearFloor = state.gear === 1 ? 0 : DYNO_GEAR_CAPS[state.gear - 1] * 0.82;
  const gearCeil = Math.max(gearFloor + 0.12, DYNO_GEAR_CAPS[state.gear]);
  const span = Math.max(0.05, gearCeil - gearFloor);
  const rawGearFrac = Math.max(0, Math.min(1, (ratio - gearFloor) / span));
  const idleRpm = accelerating ? 0.28 : 0.19;
  const targetRpm = Math.max(idleRpm, Math.min(0.985, 0.24 + rawGearFrac * 0.72 + (nosHeld ? 0.03 : 0)));
  state.rpm += (targetRpm - state.rpm) * Math.min(1, safeDt * 18);

  return {
    upshifted: state.gear > prevGear,
    downshifted: state.gear < prevGear,
  };
}

export interface RaceRewardInput {
  mode: RaceMode;
  difficulty: 'Easy' | 'Medium' | 'Hard' | 'Expert';
  won: boolean;
  busted: boolean;
  knockedOut: boolean;
  tollboothExpired: boolean;
  position: number;
  carTier: number;
  carPrice: number;
  sessionBounty: number;
  highestHeat: number;
  copsTakedowns: number;
  roadblocksBreached: number;
  tollboothCheckpoint: number;
  tollboothTimeLeftMs: number;
  driftBankedScore?: number;
  driftTargetScore?: number;
  driftRank?: DriftStyleRank;
  driftImpactsShredded?: number;
  rivalCashReward?: number;
  rivalBountyReward?: number;
  missionCompleted?: boolean;
  missionCashReward?: number;
  missionBountyReward?: number;
}

export interface RaceRewardBreakdown {
  cashEarned: number;
  bountyEarned: number;
  difficultyMult: number;
  prestigeMult: number;
  difficultyBonusCash: number;
  heatBonusCash: number;
  prestigeBonusCash: number;
  driftCleanBonusCash?: number;
}

const DIFFICULTY_REWARD_MULT: Record<RaceRewardInput['difficulty'], number> = {
  Easy: 1.0,
  Medium: 1.32,
  Hard: 1.68,
  Expert: 2.15,
};

/**
 * Unified progression economy calculator:
 * Scales Cash & Bounty dynamically by Mode, Difficulty, Car Tier/Prestige,
 * Police Heat Survived, Takedowns, and Roadblocks Breached.
 */
export function computeRaceRewards(input: RaceRewardInput): RaceRewardBreakdown {
  const diffMult = DIFFICULTY_REWARD_MULT[input.difficulty] ?? 1.0;
  const clampedTier = Math.max(1, Math.min(5, Math.round(input.carTier || 1)));
  const prestigeMult = 1 + (clampedTier - 1) * 0.16 + Math.min(0.24, Math.max(0, input.carPrice) / 950000);

  if (input.busted) {
    return {
      cashEarned: 0,
      bountyEarned: Math.round(input.sessionBounty * 0.25),
      difficultyMult: diffMult,
      prestigeMult,
      difficultyBonusCash: 0,
      heatBonusCash: 0,
      prestigeBonusCash: 0,
    };
  }

  let baseCash = 0;
  let driftCleanBonusCash = 0;
  if (input.knockedOut) {
    baseCash = input.position <= 3 ? 2800 : 1400;
  } else if (input.tollboothExpired) {
    baseCash = input.tollboothCheckpoint * 1100;
  } else if (input.mode === 'drift') {
    const driftCash = computeDriftCashBonus(
      input.driftBankedScore ?? 0,
      input.driftTargetScore ?? 10000,
      input.driftRank ?? 'Rookie',
      input.driftImpactsShredded ?? 0,
      input.won,
    );
    baseCash = driftCash.totalCash;
    driftCleanBonusCash = driftCash.cleanRunBonusCash;
  } else if (input.mode === 'tollbooth') {
    baseCash = 20000 + Math.round(input.tollboothTimeLeftMs * 0.22);
  } else if (input.mode === 'speedtrap') {
    baseCash = input.position === 1 ? 19000 : input.position === 2 ? 10500 : 5000;
  } else if (input.mode === 'pursuit' || input.mode === 'freeroam') {
    baseCash = Math.max(2500, Math.round(input.sessionBounty * 0.86));
  } else if (input.mode === 'blacklist' && input.rivalCashReward !== undefined) {
    baseCash = input.won ? input.rivalCashReward : 4500;
  } else if (input.mode === 'knockout') {
    baseCash = input.position === 1 ? 24000 : input.position === 2 ? 12500 : 5500;
  } else if (input.mode === 'sprint') {
    baseCash = input.position === 1 ? 14500 : input.position === 2 ? 8000 : input.position === 3 ? 4500 : 2200;
  } else {
    baseCash = input.position === 1 ? 18500 : input.position === 2 ? 10000 : input.position === 3 ? 5500 : 2800;
  }

  const missionCash = input.missionCompleted && input.missionCashReward ? input.missionCashReward : 0;
  const scaledRaceCash = Math.round((baseCash + missionCash) * diffMult * prestigeMult);
  const difficultyBonusCash = Math.max(0, Math.round((baseCash + missionCash) * (diffMult - 1)));
  const prestigeBonusCash = Math.max(0, Math.round((baseCash + missionCash) * diffMult * (prestigeMult - 1)));

  const heatCombatValid = !input.knockedOut;
  const heatFactor = Math.max(0, Math.min(5, input.highestHeat) - 1);
  const heatBonusCash = heatCombatValid
    ? Math.round(
        (heatFactor * 2200 +
          Math.max(0, input.copsTakedowns) * 1100 +
          Math.max(0, input.roadblocksBreached) * 1400) *
          (input.won ? 1.0 : 0.45),
      )
    : 0;

  const cashEarned = Math.round((scaledRaceCash + heatBonusCash) / 50) * 50;

  const winBountyBase =
    input.won && input.rivalBountyReward
      ? input.rivalBountyReward
      : input.won
        ? input.mode === 'knockout' || input.mode === 'tollbooth' || input.mode === 'speedtrap' || input.mode === 'drift'
          ? 4500
          : 3000
        : 900;
  const missionBounty = input.missionCompleted && input.missionBountyReward ? input.missionBountyReward : 0;
  const rawExtraBounty = Math.round((winBountyBase + missionBounty) * (0.85 + diffMult * 0.25));
  const bountyEarned = Math.round(input.sessionBounty + rawExtraBounty);

  return {
    cashEarned,
    bountyEarned,
    difficultyMult: diffMult,
    prestigeMult,
    difficultyBonusCash,
    heatBonusCash,
    prestigeBonusCash,
    driftCleanBonusCash,
  };
}

export interface RampColliderSpec {
  position: { x: number; z: number };
  tangent: { x: number; z: number };
  right: { x: number; z: number };
  length: number;
  halfWidth: number;
  height: number;
  launchAngle: number;
}

export interface RampInteractionInput {
  posX: number;
  posZ: number;
  airHeight: number;
  verticalVel: number;
  forwardSpeed: number;
  lateralSpeed: number;
  heading: number;
  vehicleHalfW: number;
  vehicleHalfL: number;
  nosActive: boolean;
  allowLipLaunch: boolean;
  ramps: readonly RampColliderSpec[];
}

export interface RampInteractionResult {
  posX: number;
  posZ: number;
  airHeight: number;
  verticalVel: number;
  forwardSpeed: number;
  lateralSpeed: number;
  activeRampFloorY: number;
  rampSlopePitch: number;
  lipLaunched: boolean;
  sideOrBackWallHit: boolean;
}

/**
 * Resolves solid jumper/ramp interactions for ALL vehicles (racers, civilian traffic, and police):
 * - Entering cleanly from the front mouth (or already riding atop the deck) climbs smoothly with deck slope & launch.
 * - Hitting the vertical rear cliff face or solid lateral side walls below deck level collides cleanly
 *   and deflects the vehicle outside instead of driving/teleporting through the 3D jumper prism.
 */
export function resolveVehicleRampInteraction(inp: RampInteractionInput): RampInteractionResult {
  let posX = inp.posX;
  let posZ = inp.posZ;
  let airHeight = inp.airHeight;
  let verticalVel = inp.verticalVel;
  let forwardSpeed = inp.forwardSpeed;
  let lateralSpeed = inp.lateralSpeed;
  let activeRampFloorY = 0;
  let rampSlopePitch = 0;
  let lipLaunched = false;
  let sideOrBackWallHit = false;

  const vFwdX = -Math.sin(inp.heading);
  const vFwdZ = -Math.cos(inp.heading);
  const vRgtX = Math.cos(inp.heading);
  const vRgtZ = -Math.sin(inp.heading);
  let vx = vFwdX * forwardSpeed + vRgtX * lateralSpeed;
  let vz = vFwdZ * forwardSpeed + vRgtZ * lateralSpeed;

  for (let i = 0; i < inp.ramps.length; i++) {
    const ramp = inp.ramps[i];
    const rx = posX - ramp.position.x;
    const rz = posZ - ramp.position.z;
    const along = rx * ramp.tangent.x + rz * ramp.tangent.z;
    const lat = rx * ramp.right.x + rz * ramp.right.z;

    const effHalfW = ramp.halfWidth + inp.vehicleHalfW * 0.55;
    const backMargin = inp.vehicleHalfL * 0.45;
    if (along < -0.45 || along > ramp.length + backMargin + 0.5 || Math.abs(lat) > effHalfW + 0.65) {
      continue;
    }

    const clampedAlong = Math.min(ramp.length, Math.max(0, along));
    const rampY = computeRampDeckHeight(clampedAlong, ramp.length, ramp.height);
    const headingAlign = vFwdX * ramp.tangent.x + vFwdZ * ramp.tangent.z;
    const movingForwardOntoMouth = along <= 2.35 && forwardSpeed >= 0 && headingAlign > 0.15;
    const alreadyAboveDeck = airHeight >= rampY - 0.52;
    const insideDeckLat = Math.abs(lat) <= ramp.halfWidth + 0.42;

    // 1. Solid side wall or rear vertical face collision if vehicle is below the ramp deck height
    if (!alreadyAboveDeck && !movingForwardOntoMouth && rampY > 0.42) {
      const distSide = effHalfW - Math.abs(lat);
      const distRear = ramp.length + backMargin - along;
      const inRearBand = along >= ramp.length * 0.65 && distRear >= 0;

      if (distSide >= 0 || inRearBand) {
        sideOrBackWallHit = true;
        if (inRearBand && (!insideDeckLat || distRear <= distSide + 0.45)) {
          // Push clear of vertical back face of the jumper
          const push = distRear + 0.12;
          posX += ramp.tangent.x * push;
          posZ += ramp.tangent.z * push;
          const vn = vx * ramp.tangent.x + vz * ramp.tangent.z;
          if (vn < 0) {
            vx -= ramp.tangent.x * vn * 1.25;
            vz -= ramp.tangent.z * vn * 1.25;
            vx *= 0.72;
            vz *= 0.72;
          }
        } else {
          // Push clear of solid ramp side wall
          const sideSign = lat >= 0 ? 1 : -1;
          const push = Math.max(0.08, effHalfW - Math.abs(lat) + 0.12);
          posX += ramp.right.x * sideSign * push;
          posZ += ramp.right.z * sideSign * push;
          const vn = vx * ramp.right.x + vz * ramp.right.z;
          if (vn * sideSign < 0) {
            vx -= ramp.right.x * vn * 1.2;
            vz -= ramp.right.z * vn * 1.2;
            vx *= 0.85;
            vz *= 0.85;
          }
        }
        forwardSpeed = vx * vFwdX + vz * vFwdZ;
        lateralSpeed = vx * vRgtX + vz * vRgtZ;
        continue;
      }
    }

    // 2. Clean front ramp climbing & launch
    if (along >= -0.35 && along <= ramp.length + 0.45 && insideDeckLat && airHeight <= rampY + 0.55) {
      activeRampFloorY = Math.max(activeRampFloorY, rampY);
      const nextAlong = Math.min(ramp.length, clampedAlong + 0.5);
      const nextRampY = computeRampDeckHeight(nextAlong, ramp.length, ramp.height);
      const dStep = Math.max(0.08, nextAlong - clampedAlong);
      const deckSlope = Math.min(0.45, Math.atan2(Math.max(0, nextRampY - rampY), dStep));
      rampSlopePitch = Math.max(rampSlopePitch, deckSlope);

      if (airHeight < rampY) {
        airHeight = rampY;
      }
      if (along < ramp.length - 1.0 && forwardSpeed > 12) {
        verticalVel = Math.max(verticalVel, Math.max(0, forwardSpeed) * Math.tan(deckSlope) * 0.55);
      } else if (along >= ramp.length - 1.0 && forwardSpeed > 14 && verticalVel <= 2.5) {
        airHeight = Math.max(airHeight, rampY);
        if (inp.allowLipLaunch) {
          const launchV = computeRampLaunchVerticalVel({
            forwardSpeedMs: forwardSpeed,
            launchAngleRad: ramp.launchAngle,
            nosActive: inp.nosActive,
          });
          verticalVel = Math.max(verticalVel, launchV);
          lipLaunched = true;
        } else {
          verticalVel = Math.max(verticalVel, Math.min(7.2, Math.max(3.5, forwardSpeed * Math.tan(ramp.launchAngle) * 0.52)));
          lipLaunched = true;
        }
      }
    }
  }

  return {
    posX,
    posZ,
    airHeight,
    verticalVel,
    forwardSpeed,
    lateralSpeed,
    activeRampFloorY,
    rampSlopePitch,
    lipLaunched,
    sideOrBackWallHit,
  };
}

export interface OvertakeTrackerState {
  lastPosition: number;
  cooldownSec: number;
  totalOvertakes: number;
}

export function createOvertakeTrackerState(startPosition = 4): OvertakeTrackerState {
  return {
    lastPosition: startPosition,
    cooldownSec: 0,
    totalOvertakes: 0,
  };
}

export interface OvertakeEventResult {
  triggered: boolean;
  passedCount: number;
  newPosition: number;
  nosBonus: number;
  baseBounty: number;
}

/**
 * Tracks position climbs during active racing after the opening launch scramble window,
 * firing overtake momentum bonuses with anti-oscillation cooldown protection.
 */
export function stepOvertakeTracker(
  state: OvertakeTrackerState,
  currentPosition: number,
  raceElapsedMs: number,
  forwardSpeedMs: number,
  dt: number,
): OvertakeEventResult {
  const safeDt = Math.max(0, dt);
  if (state.cooldownSec > 0) {
    state.cooldownSec = Math.max(0, state.cooldownSec - safeDt);
  }
  const safePos = Math.max(1, Math.round(currentPosition));

  // Ignore the initial grid launch scramble window (< 2.2s)
  if (raceElapsedMs < 2200) {
    state.lastPosition = safePos;
    return { triggered: false, passedCount: 0, newPosition: safePos, nosBonus: 0, baseBounty: 0 };
  }

  if (safePos < state.lastPosition) {
    const passed = state.lastPosition - safePos;
    state.lastPosition = safePos;
    if (state.cooldownSec <= 0 && forwardSpeedMs >= 16) {
      state.cooldownSec = 1.85;
      state.totalOvertakes += passed;
      return {
        triggered: true,
        passedCount: passed,
        newPosition: safePos,
        nosBonus: Math.min(18, 8 * passed),
        baseBounty: 350 * passed + (safePos === 1 ? 250 : 0),
      };
    }
    return { triggered: false, passedCount: 0, newPosition: safePos, nosBonus: 0, baseBounty: 0 };
  }

  if (safePos > state.lastPosition) {
    state.lastPosition = safePos;
  }

  return { triggered: false, passedCount: 0, newPosition: safePos, nosBonus: 0, baseBounty: 0 };
}

export interface SectorSplitState {
  nextSectorIdx: number; // 0, 1, 2
  sectorStartMs: number;
  bestSectorMs: [number, number, number];
  lastDeltaMs: number | null;
}

export function createSectorSplitState(): SectorSplitState {
  return {
    nextSectorIdx: 0,
    sectorStartMs: 0,
    bestSectorMs: [0, 0, 0],
    lastDeltaMs: null,
  };
}

export interface SectorSplitResult {
  completedSector: number | null; // 1 | 2 | 3
  sectorTimeMs: number;
  deltaMs: number | null;
  isPersonalBest: boolean;
}

/**
 * Evaluates 3-sector lap split checkpoints (33.3%, 66.6%, lap finish) for live pace feedback.
 */
export function stepSectorSplit(
  state: SectorSplitState,
  lapProgress: number,
  lapCompleted: boolean,
  raceElapsedMs: number,
): SectorSplitResult {
  const safeTime = Math.max(0, raceElapsedMs);
  let completedIdx: number | null = null;

  if (lapCompleted) {
    completedIdx = 2;
  } else if (state.nextSectorIdx === 0 && lapProgress >= 0.333) {
    completedIdx = 0;
  } else if (state.nextSectorIdx === 1 && lapProgress >= 0.666) {
    completedIdx = 1;
  }

  if (completedIdx === null) {
    return { completedSector: null, sectorTimeMs: 0, deltaMs: null, isPersonalBest: false };
  }

  const sectorTimeMs = Math.max(1, Math.round(safeTime - state.sectorStartMs));
  state.sectorStartMs = safeTime;
  state.nextSectorIdx = completedIdx === 2 ? 0 : completedIdx + 1;

  // Ignore implausibly short crossings (< 1.5s)
  if (sectorTimeMs < 1500) {
    return { completedSector: null, sectorTimeMs: 0, deltaMs: null, isPersonalBest: false };
  }

  const prevBest = state.bestSectorMs[completedIdx];
  if (prevBest === 0) {
    state.bestSectorMs[completedIdx] = sectorTimeMs;
    state.lastDeltaMs = 0;
    return { completedSector: completedIdx + 1, sectorTimeMs, deltaMs: null, isPersonalBest: true };
  }

  const deltaMs = sectorTimeMs - prevBest;
  const isPersonalBest = sectorTimeMs < prevBest;
  if (isPersonalBest) {
    state.bestSectorMs[completedIdx] = sectorTimeMs;
  }
  state.lastDeltaMs = deltaMs;
  return {
    completedSector: completedIdx + 1,
    sectorTimeMs,
    deltaMs,
    isPersonalBest,
  };
}

export interface RearThreatCandidate {
  kind: 'rival' | 'cop' | 'rhino';
  name: string;
  dx: number;
  dz: number;
  vx: number;
  vz: number;
}

export interface RearThreatResult {
  kind: 'rival' | 'cop' | 'rhino';
  name: string;
  distanceM: number;
  side: 'left' | 'center' | 'right';
  closing: boolean;
}

/**
 * Evaluates closest closing rival or police threat behind/flanking the player for HUD battle awareness.
 */
export function selectNearestRearThreat(
  playerFwdX: number,
  playerFwdZ: number,
  playerRightX: number,
  playerRightZ: number,
  playerVx: number,
  playerVz: number,
  candidates: readonly RearThreatCandidate[],
): RearThreatResult | null {
  let bestScore = Infinity;
  let best: RearThreatResult | null = null;

  for (let i = 0; i < candidates.length; i++) {
    const c = candidates[i];
    const fwd = c.dx * playerFwdX + c.dz * playerFwdZ;
    // Behind or alongside (-28m behind up to +2m alongside)
    if (fwd > 2.2 || fwd < -28) continue;
    const lat = c.dx * playerRightX + c.dz * playerRightZ;
    if (Math.abs(lat) > 9.5) continue;

    const dist = Math.hypot(c.dx, c.dz);
    const closingSpeed = (c.vx - playerVx) * playerFwdX + (c.vz - playerVz) * playerFwdZ;
    const closing = closingSpeed > 1.6 || dist < 13;
    if (!closing) continue;

    const priorityBias = c.kind === 'rhino' ? 0.65 : c.kind === 'cop' ? 0.8 : 0.92;
    const score = dist * priorityBias;
    if (score < bestScore) {
      bestScore = score;
      best = {
        kind: c.kind,
        name: c.name,
        distanceM: Math.max(1, Math.round(dist)),
        side: lat < -1.35 ? 'left' : lat > 1.35 ? 'right' : 'center',
        closing: closingSpeed > 1.6,
      };
    }
  }

  return best;
}

export function stepHitstopTimer(timerSec: number, rawDt: number): { frozen: boolean; nextTimerSec: number } {
  if (timerSec <= 0) return { frozen: false, nextTimerSec: 0 };
  const next = Math.max(0, timerSec - Math.max(0, rawDt));
  return { frozen: true, nextTimerSec: next };
}

export interface NosIgnitionSurgeResult {
  speedKickMs: number;
  shockwaveScale: number;
  redlineBonus: boolean;
}

/**
 * Grants an extra punchy surge & shockwave pulse when igniting Nitrous cleanly at high RPM.
 */
export function evaluateNosIgnitionSurge(
  rpm: number,
  gear: number,
  forwardSpeedMs: number,
): NosIgnitionSurgeResult {
  const safeRpm = Number.isFinite(rpm) ? Math.max(0, Math.min(1, rpm)) : 0;
  const redlineBonus = safeRpm >= 0.78 && gear >= 1;
  if (forwardSpeedMs < 8) {
    return { speedKickMs: 1.4, shockwaveScale: 0.9, redlineBonus: false };
  }
  return {
    speedKickMs: redlineBonus ? 3.8 : 2.1,
    shockwaveScale: redlineBonus ? 1.25 : 0.95,
    redlineBonus,
  };
}

export interface DifficultyChallengeRules {
  rewindsAllowed: number;
  passiveNosRegenScale: number;
  wallScrubLight: number;
  wallScrubMedium: number;
  wallScrubHeavy: number;
  wallGrindDragPerSec: number;
  wallImpactThresholdMps: number;
  playerDamageMult: number;
  damageDragMax: number;
  alignmentPullMax: number;
  totaledDamageThreshold: number | null;
  oncomingTrafficFraction: number;
  trafficDensityMult: number;
  bustRateMult: number;
  patrolDetectBonusM: number;
  copSpeedScale: number;
  copAccelScale: number;
  copUnitCapScale: number;
  roadblockIntervalMult: number;
  spikeDurationSec: number;
  bustThresholdKmh: number;
}

const CHALLENGE_RULES_BY_DIFFICULTY: Record<TrackDifficulty, DifficultyChallengeRules> = {
  Easy: {
    rewindsAllowed: 3,
    passiveNosRegenScale: 1.0,
    wallScrubLight: 0.985,
    wallScrubMedium: 0.86,
    wallScrubHeavy: 0.68,
    wallGrindDragPerSec: 0.12,
    wallImpactThresholdMps: 16.5,
    playerDamageMult: 0.50,
    damageDragMax: 0.10,
    alignmentPullMax: 0.0,
    totaledDamageThreshold: null,
    oncomingTrafficFraction: 0.0,
    trafficDensityMult: 0.80,
    bustRateMult: 0.48,
    patrolDetectBonusM: -22,
    copSpeedScale: 0.72,
    copAccelScale: 0.72,
    copUnitCapScale: 0.72,
    roadblockIntervalMult: 1.65,
    spikeDurationSec: 1.4,
    bustThresholdKmh: 12,
  },
  Medium: {
    rewindsAllowed: 3,
    passiveNosRegenScale: 0.92,
    wallScrubLight: 0.96,
    wallScrubMedium: 0.82,
    wallScrubHeavy: 0.62,
    wallGrindDragPerSec: 0.24,
    wallImpactThresholdMps: 14.5,
    playerDamageMult: 0.65,
    damageDragMax: 0.15,
    alignmentPullMax: 0.008,
    totaledDamageThreshold: null,
    oncomingTrafficFraction: 0.12,
    trafficDensityMult: 1.0,
    bustRateMult: 0.68,
    patrolDetectBonusM: -10,
    copSpeedScale: 0.82,
    copAccelScale: 0.82,
    copUnitCapScale: 0.84,
    roadblockIntervalMult: 1.32,
    spikeDurationSec: 1.7,
    bustThresholdKmh: 14,
  },
  Hard: {
    rewindsAllowed: 1,
    passiveNosRegenScale: 0.42,
    wallScrubLight: 0.915,
    wallScrubMedium: 0.76,
    wallScrubHeavy: 0.54,
    wallGrindDragPerSec: 0.42,
    wallImpactThresholdMps: 11.5,
    playerDamageMult: 1.05,
    damageDragMax: 0.25,
    alignmentPullMax: 0.032,
    totaledDamageThreshold: 1.05,
    oncomingTrafficFraction: 0.40,
    trafficDensityMult: 1.35,
    bustRateMult: 1.0,
    patrolDetectBonusM: 12,
    copSpeedScale: 0.92,
    copAccelScale: 0.94,
    copUnitCapScale: 1.0,
    roadblockIntervalMult: 1.0,
    spikeDurationSec: 2.2,
    bustThresholdKmh: 16,
  },
  Expert: {
    rewindsAllowed: 0,
    passiveNosRegenScale: 0.22,
    wallScrubLight: 0.88,
    wallScrubMedium: 0.70,
    wallScrubHeavy: 0.46,
    wallGrindDragPerSec: 0.56,
    wallImpactThresholdMps: 9.5,
    playerDamageMult: 1.28,
    damageDragMax: 0.30,
    alignmentPullMax: 0.048,
    totaledDamageThreshold: 0.98,
    oncomingTrafficFraction: 0.50,
    trafficDensityMult: 1.50,
    bustRateMult: 1.25,
    patrolDetectBonusM: 22,
    copSpeedScale: 0.98,
    copAccelScale: 1.0,
    copUnitCapScale: 1.0,
    roadblockIntervalMult: 0.92,
    spikeDurationSec: 2.6,
    bustThresholdKmh: 18,
  },
};

export function getDifficultyChallengeRules(difficulty: TrackDifficulty): DifficultyChallengeRules {
  return CHALLENGE_RULES_BY_DIFFICULTY[difficulty];
}

/**
 * Computes fair difficulty-scaled police chase top speed without harsh rubber-band over-capping,
 * so clean driving, NOS, boost pads, and shortcuts genuinely open an escape gap.
 */
export function computeEffectiveCopTargetSpeedKmh(params: {
  baseCopTopSpeedKmh: number;
  difficulty: TrackDifficulty;
  cornerAngleRad: number;
  roadWetness: number;
  hitStunActive: boolean;
  isHeadOn: boolean;
  targetDistM: number;
}): number {
  const rules = getDifficultyChallengeRules(params.difficulty);
  const cornerDrag = Math.min(0.24, Math.abs(params.cornerAngleRad) * 0.28);
  const wetDrag = Math.max(0, Math.min(1, params.roadWetness)) * 0.1;
  const cornerScale = Math.max(0.58, 1 - cornerDrag - wetDrag);
  // Gentle closing pace when trailing far back — capped at 1.0x so cops never outrun hyper-speed players unfairly
  const distFactor =
    !params.isHeadOn && params.targetDistM > 35
      ? Math.min(1.0, 0.94 + (params.targetDistM - 35) / 800)
      : 0.96;
  const stunScale = params.hitStunActive ? 0.46 : 1.0;
  return params.baseCopTopSpeedKmh * rules.copSpeedScale * cornerScale * distFactor * stunScale;
}

export interface EmpJammerTarget {
  distanceM: number;
  wrecked: boolean;
  isRoadblock: boolean;
}

export interface EmpJammerEvaluation {
  stunnedIndices: number[];
  stunDurationSec: number;
  chopperBlindSec: number;
  losCloakSec: number;
  evadeBoostPct: number;
  clearSpiked: boolean;
  clearBustProgress: boolean;
}

/**
 * Pure evaluation of an EMP Jammer escape pulse against surrounding police cruisers.
 */
export function evaluateEmpJammerPulse(
  targets: readonly EmpJammerTarget[],
  radiusM = 68,
  stunDurationSec = 3.8,
  chopperBlindSec = 10.5,
  losCloakSec = 7.5,
  evadeBoostPct = 24,
): EmpJammerEvaluation {
  const stunnedIndices: number[] = [];
  for (let i = 0; i < targets.length; i++) {
    const t = targets[i];
    if (!t.wrecked && !t.isRoadblock && t.distanceM <= radiusM) {
      stunnedIndices.push(i);
    }
  }
  return {
    stunnedIndices,
    stunDurationSec,
    chopperBlindSec,
    losCloakSec,
    evadeBoostPct,
    clearSpiked: true,
    clearBustProgress: true,
  };
}






