import * as THREE from 'three';
import {
  AI_PERSONALITY_TRAITS,
  AI_TUNING_CONFIG,
  AiPersonality,
  AiSettings,
  clampSkillForDifficulty,
  computeDynamicAiScaling,
  computeRaceProgressNormalized,
  computeRubberBandTargetMultiplier,
  computeTargetPaceFromSkill,
  createDynamicAiScalingOutput,
  DIFFICULTY_AI_PROFILES,
  DynamicAiScalingInput,
  DynamicAiScalingOutput,
  loadAdaptiveAiState,
} from '../config/aiConfig';
import { AssistSettings, PhysicsTuningParams } from '../config/physicsConfig';
import { computeEffectiveStats, MAX_UPGRADE_LEVEL } from '../data/gameData';
import { CarSpec, EnvironmentId, GarageCarConfig, TrackDifficulty, TrackId } from '../types/game';
import { BuiltTrack } from './trackBuilder';
import {
  createVehicleDynamicsState,
  stepVehiclePhysics,
  VehicleDynamicsState,
  VehicleStepInput,
  VehicleStepOutput,
} from './vehiclePhysics';

export interface AiRacerView {
  id: string;
  name: string;
  isPlayer: boolean;
  spec: CarSpec;
  pos: THREE.Vector3;
  heading: number;
  forwardSpeed: number;
  lateralSpeed: number;
  steerAngle: number;
  pitch: number;
  roll: number;
  airHeight: number;
  trackIdx: number;
  totalProgress: number;
  laneTarget: number;
  aiSkill: number;
  activeShortcutId: number | null;
  slopePitch?: number;
  bankRoll?: number;
  lastLandingVelMps?: number;
  copSlowdownTimer: number;
  finished: boolean;
  knockedOut: boolean;
  busted: boolean;
}

export interface AiDebugPoint {
  x: number;
  y: number;
  z: number;
}

export interface AiRaceContext {
  totalLaps?: number;
  aiLap?: number;
  raceElapsedSec?: number;
  raceProgress?: number;
  playerPerfScore?: number;
  isBoss?: boolean;
}

export type AiMistakeKind = 'none' | 'late_brake' | 'line_drift' | 'slow_exit';

export interface AiBrainState {
  personality: AiPersonality;
  skill: number; // 0..1 adaptive driver skill within difficulty bounds
  simConfig: GarageCarConfig;
  dyn: VehicleDynamicsState;
  stepIn: VehicleStepInput;
  stepOut: VehicleStepOutput;
  nitrous: number;
  nosBurstTimer: number;
  actionTag: string;
  targetSpeedMs: number;
  smoothedLane: number;
  rubberMult: number;
  adaptiveMult: number; // alias of smoothed rubberMult for telemetry compatibility
  dynamicScaling: DynamicAiScalingOutput;
  currentLap: number;
  lapRandomMult: number;
  mistakeCount: number;
  mistakeKind: AiMistakeKind;
  mistakeExitThrottle: number;
  mistakeTimer: number;
  mistakeSteerBias: number;
  mistakeCooldown: number;
  stuckTimer: number;
  reverseRecoveryTimer: number;
  heaveOffset: number;
  wheelspinIntensity: number;
  braking: boolean;
  nosActive: boolean;
  isDrifting: boolean;
  driftHoldSec: number;
  driftBoostTimer: number;
  debugPoints: [
    AiDebugPoint,
    AiDebugPoint,
    AiDebugPoint,
    AiDebugPoint,
    AiDebugPoint,
    AiDebugPoint,
  ];
}

export function buildFairAiConfig(
  spec: CarSpec,
  playerConfig: GarageCarConfig,
  difficulty: TrackDifficulty,
  aiTierBoost: number,
  isBoss: boolean,
  slotOffset: number,
): GarageCarConfig {
  const playerAvg =
    (playerConfig.engineLevel +
      playerConfig.turboLevel +
      playerConfig.nitrousLevel +
      playerConfig.tiresLevel) *
    0.25;
  const profileOffset = DIFFICULTY_AI_PROFILES[difficulty].upgradeOffset;
  let tierBase: number;
  let tireBoost: number;
  if (difficulty === 'Easy') {
    tierBase =
      playerAvg -
      0.35 +
      aiTierBoost * 0.15 +
      (isBoss ? 0.35 : 0) +
      slotOffset * 0.15;
    const clamped = Math.max(1, Math.min(MAX_UPGRADE_LEVEL, Math.round(tierBase)));
    tireBoost = clamped;
    return {
      ownerId: 'ai',
      carId: spec.id,
      engineLevel: clamped,
      turboLevel: clamped,
      nitrousLevel: clamped,
      tiresLevel: tireBoost,
      paintHex: spec.defaultPaint,
      livery: spec.defaultLivery,
      rimStyle: 'chrome',
    };
  }
  if (difficulty === 'Medium') {
    tierBase =
      playerAvg -
      0.15 +
      aiTierBoost * 0.18 +
      (isBoss ? 0.30 : 0) +
      slotOffset * 0.15;
    const clamped = Math.max(1, Math.min(MAX_UPGRADE_LEVEL, Math.round(tierBase)));
    tireBoost = Math.max(1, Math.min(MAX_UPGRADE_LEVEL, Math.round(tierBase + 0.15)));
    return {
      ownerId: 'ai',
      carId: spec.id,
      engineLevel: clamped,
      turboLevel: clamped,
      nitrousLevel: clamped,
      tiresLevel: tireBoost,
      paintHex: spec.defaultPaint,
      livery: spec.defaultLivery,
      rimStyle: 'chrome',
    };
  }
  const diffOffset =
    (difficulty === 'Hard' ? 1.2 : 1.7) +
    profileOffset * 0.25;
  tierBase =
    Math.max(2.0, playerAvg * 1.02 + 0.35) +
    aiTierBoost * 0.45 +
    (isBoss ? 0.85 : 0) +
    diffOffset +
    slotOffset * 0.25;
  const clamped = Math.max(1, Math.min(MAX_UPGRADE_LEVEL, Math.round(tierBase)));
  tireBoost = Math.max(1, Math.min(MAX_UPGRADE_LEVEL, Math.round(tierBase + 0.9)));
  return {
    ownerId: 'ai',
    carId: spec.id,
    engineLevel: clamped,
    turboLevel: clamped,
    nitrousLevel: clamped,
    tiresLevel: tireBoost,
    paintHex: spec.defaultPaint,
    livery: spec.defaultLivery,
    rimStyle: 'chrome',
  };
}

export function createAiBrainState(
  index: number,
  spec: CarSpec,
  playerConfig: GarageCarConfig,
  difficulty: TrackDifficulty,
  aiTierBoost: number,
  isBoss: boolean,
  initialLane: number,
  tuning: PhysicsTuningParams,
  assists: AssistSettings,
  environment: Exclude<EnvironmentId, 'auto'>,
  trackId: TrackId,
  initialSkill?: number,
): AiBrainState {
  const personalities: AiPersonality[] = ['aggressive', 'cautious', 'consistent'];
  const personality: AiPersonality = isBoss ? 'aggressive' : personalities[index % personalities.length];
  const simConfig = buildFairAiConfig(spec, playerConfig, difficulty, aiTierBoost, isBoss, index === 0 ? 1 : 0);

  const adaptiveRecord = loadAdaptiveAiState();
  const slotSkillJitter = isBoss ? 0.02 : index === 0 ? 0.02 : index === 1 ? 0 : -0.02;
  const baseSkill = initialSkill ?? adaptiveRecord.skills[difficulty] + slotSkillJitter;
  const skill = clampSkillForDifficulty(difficulty, baseSkill);

  return {
    personality,
    skill,
    simConfig,
    dyn: createVehicleDynamicsState(),
    stepIn: {
      dt: 1 / 120,
      rawDt: 1 / 120,
      forwardSpeed: 0,
      lateralSpeed: 0,
      steerAngle: 0,
      rawSteerInput: 0,
      throttleInput: true,
      brakeInput: false,
      handbrakeInput: false,
      throttleAxis: 1,
      brakeAxis: 1,
      nosActive: false,
      driftBoostActive: false,
      drafting: false,
      airborne: false,
      spikedTimer: 0,
      isSpeedbreaker: false,
      baseMaxMs: 65,
      maxForwardMs: 75,
      accelStat: 65,
      handlingStat: 65,
      bodyStyle: spec.bodyStyle,
      upcomingTurnSeverity: 0,
      lateralOffset: initialLane,
      roadHalfWidth: 14,
      inShortcut: false,
      shortcutLateral: 0,
      shortcutHalfWidth: 7,
      environment,
      trackId,
      wheelRadiusM: spec.dimensions.wheelRadius,
      tuning,
      assists,
    },
    stepOut: {
      forwardSpeed: 0,
      lateralSpeed: 0,
      yawRate: 0,
      heaveOffset: 0,
      targetPitch: 0,
      targetRoll: 0,
      wheelspinIntensity: 0,
      surface: 'asphalt',
      absActive: false,
      tcsActive: false,
    },
    nitrous: 100,
    nosBurstTimer: 0,
    actionTag: 'GRID',
    targetSpeedMs: 0,
    smoothedLane: initialLane,
    rubberMult: 1.0,
    adaptiveMult: 1.0,
    dynamicScaling: createDynamicAiScalingOutput(),
    currentLap: 0,
    lapRandomMult: 1.0,
    mistakeCount: 0,
    mistakeKind: 'none',
    mistakeExitThrottle: 1.0,
    mistakeTimer: 0,
    mistakeSteerBias: 0,
    mistakeCooldown: 5.5 + index * 2.2,
    stuckTimer: 0,
    reverseRecoveryTimer: 0,
    heaveOffset: 0,
    wheelspinIntensity: 0,
    braking: false,
    nosActive: false,
    isDrifting: false,
    driftHoldSec: 0,
    driftBoostTimer: 0,
    debugPoints: [
      { x: 0, y: 0, z: 0 },
      { x: 0, y: 0, z: 0 },
      { x: 0, y: 0, z: 0 },
      { x: 0, y: 0, z: 0 },
      { x: 0, y: 0, z: 0 },
      { x: 0, y: 0, z: 0 },
    ],
  };
}

export function resetAiBrainState(
  brain: AiBrainState,
  initialLane: number,
  initialSkill?: number,
  difficulty?: TrackDifficulty,
): void {
  brain.dyn = createVehicleDynamicsState();
  brain.nitrous = 100;
  brain.nosBurstTimer = 0;
  brain.actionTag = 'GRID';
  brain.targetSpeedMs = 0;
  brain.smoothedLane = initialLane;
  brain.rubberMult = 1.0;
  brain.adaptiveMult = 1.0;
  brain.dynamicScaling.effectiveChallenge = 0.5;
  brain.dynamicScaling.speedScale = 1.0;
  brain.dynamicScaling.cornerAggressionScale = 1.0;
  brain.dynamicScaling.catchUpIntensity = 1.0;
  brain.dynamicScaling.catchUpPaceBonus = 0;
  brain.dynamicScaling.nosAggressionScale = 1.0;
  brain.dynamicScaling.mistakeScale = 1.0;
  brain.dynamicScaling.compositeFactor = 1.0;
  brain.currentLap = 0;
  brain.lapRandomMult = 1.0;
  brain.mistakeCount = 0;
  brain.mistakeKind = 'none';
  brain.mistakeExitThrottle = 1.0;
  brain.mistakeTimer = 0;
  brain.mistakeSteerBias = 0;
  brain.mistakeCooldown = 5.5;
  brain.stuckTimer = 0;
  brain.reverseRecoveryTimer = 0;
  brain.heaveOffset = 0;
  brain.wheelspinIntensity = 0;
  brain.braking = false;
  brain.nosActive = false;
  brain.isDrifting = false;
  brain.driftHoldSec = 0;
  brain.driftBoostTimer = 0;
  if (initialSkill !== undefined && difficulty) {
    brain.skill = clampSkillForDifficulty(difficulty, initialSkill);
  }
}

export interface AiCopObstacle {
  pos: THREE.Vector3;
  wrecked: boolean;
  isRoadblock: boolean;
  trackIdx?: number;
}

export interface AiTrafficObstacle {
  pos: THREE.Vector3;
  laneOffset: number;
  isTruck: boolean;
  isOncoming?: boolean;
  trackIdx?: number;
}

export interface AiSpikeObstacle {
  pos: THREE.Vector3;
  hit: boolean;
}

const CANDIDATE_LANE_FRACS = [-0.84, -0.56, -0.28, 0, 0.28, 0.56, 0.84];
const MAX_AI_THREATS = 64;
const _threatLat = new Float64Array(MAX_AI_THREATS);
const _threatClearRad = new Float64Array(MAX_AI_THREATS);
const _threatCostScale = new Float64Array(MAX_AI_THREATS);
const _dynScaleIn: DynamicAiScalingInput = {
  difficulty: 'Medium',
  raceProgress: 0,
  playerPerfScore: 0.55,
  gapMeters: 0,
  rubberBanding: 'light',
  adaptiveIntensity: true,
  isBoss: false,
};

function circumcircleCurvatureXZ(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  cx: number,
  cz: number,
): number {
  const ab = Math.hypot(bx - ax, bz - az);
  const bc = Math.hypot(cx - bx, cz - bz);
  const ca = Math.hypot(ax - cx, az - cz);
  const denom = ab * bc * ca;
  if (denom < 0.001) return 0;
  const cross = (bx - ax) * (cz - az) - (bz - az) * (cx - ax);
  return (2 * Math.abs(cross)) / denom;
}

export function computeAiCornerSafeSpeedMs(
  minRadiusM: number,
  horizonBrakeCapMs: number,
  gripBudget: number,
  angleDiffRad: number,
  brakeBias: number,
): number {
  const immediateCornerMs = minRadiusM < 450 ? Math.sqrt(gripBudget * minRadiusM) : 999;
  const physicsCornerCapMs = Math.min(immediateCornerMs, horizonBrakeCapMs);
  const absAngle = Math.abs(angleDiffRad);
  const steeringTrim = absAngle > 0.36 ? 1 - Math.min(0.16, (absAngle - 0.36) * 0.24) : 1.0;
  return physicsCornerCapMs * brakeBias * steeringTrim;
}

export function stepAiRacerPhysics(
  ai: AiRacerView,
  brain: AiBrainState,
  track: BuiltTrack,
  player: AiRacerView,
  allRacers: AiRacerView[],
  traffic: AiTrafficObstacle[],
  cops: AiCopObstacle[],
  difficulty: TrackDifficulty,
  aiSettings: AiSettings,
  tuning: PhysicsTuningParams,
  assists: AssistSettings,
  environment: Exclude<EnvironmentId, 'auto'>,
  dt: number,
  rawFixedDt: number,
  roadWetness = 0,
  spikeStrips: AiSpikeObstacle[] = [],
  playerConfig?: GarageCarConfig,
  raceContext?: AiRaceContext,
): void {
  const samples = track.samples;
  const nSamples = samples.length;
  const profile = DIFFICULTY_AI_PROFILES[difficulty];
  const traits = AI_PERSONALITY_TRAITS[brain.personality];
  const stats = computeEffectiveStats(ai.spec, brain.simConfig);

  const info = track.getClosestTrackInfo(ai.pos.x, ai.pos.z, ai.trackIdx, ai.pos.y);

  // If busted by RPD, smoothly brake/coast to a stop along the shoulder
  if (ai.busted) {
    brain.actionTag = 'BUSTED';
    brain.braking = Math.abs(ai.forwardSpeed) > 1.2;
    brain.nosActive = false;
    brain.isDrifting = false;
    brain.targetSpeedMs = 0;

    const sIn = brain.stepIn;
    sIn.dt = dt;
    sIn.rawDt = rawFixedDt;
    sIn.forwardSpeed = ai.forwardSpeed;
    sIn.lateralSpeed = ai.lateralSpeed;
    sIn.steerAngle = THREE.MathUtils.damp(ai.steerAngle, 0, 8, rawFixedDt);
    ai.steerAngle = sIn.steerAngle;
    sIn.rawSteerInput = 0;
    sIn.throttleInput = false;
    sIn.brakeInput = ai.forwardSpeed > 0.6;
    sIn.handbrakeInput = Math.abs(ai.forwardSpeed) > 3;
    sIn.throttleAxis = 0;
    sIn.brakeAxis = 0.88;
    sIn.nosActive = false;
    sIn.driftBoostActive = false;
    sIn.drafting = false;
    sIn.airborne = ai.airHeight > 0.12;
    sIn.spikedTimer = 0;
    sIn.isSpeedbreaker = false;
    sIn.baseMaxMs = 20;
    sIn.maxForwardMs = 20;
    sIn.accelStat = stats.accel;
    sIn.handlingStat = stats.handling;
    sIn.bodyStyle = ai.spec.bodyStyle;
    sIn.upcomingTurnSeverity = 0;
    sIn.lateralOffset = info.lateralOffset;
    sIn.roadHalfWidth = track.roadHalfWidth;
    sIn.inShortcut = false;
    sIn.shortcutLateral = 0;
    sIn.shortcutHalfWidth = 7;
    sIn.environment = environment;
    sIn.trackId = track.id;
    sIn.roadWetness = roadWetness;
    sIn.wheelRadiusM = ai.spec.dimensions.wheelRadius;
    sIn.tuning = tuning;
    sIn.assists = assists;

    stepVehiclePhysics(brain.dyn, sIn, brain.stepOut);
    ai.forwardSpeed = brain.stepOut.forwardSpeed;
    ai.lateralSpeed = brain.stepOut.lateralSpeed;
    ai.heading += brain.stepOut.yawRate * dt;
    brain.heaveOffset = brain.stepOut.heaveOffset;
    brain.wheelspinIntensity = 0;
    ai.pitch = THREE.MathUtils.damp(ai.pitch, brain.stepOut.targetPitch, 11, rawFixedDt);
    ai.roll = THREE.MathUtils.damp(ai.roll, brain.stepOut.targetRoll, 11, rawFixedDt);
    return;
  }

  const scHit =
    ai.activeShortcutId !== null ? track.queryShortcut(ai.pos.x, ai.pos.z, ai.activeShortcutId) : null;
  const inShortcut = Boolean(scHit && ai.activeShortcutId !== null && scHit.shortcut.id === ai.activeShortcutId);

  const aiFwdX = -Math.sin(ai.heading);
  const aiFwdZ = -Math.cos(ai.heading);
  const aiRightX = Math.cos(ai.heading);
  const aiRightZ = -Math.sin(ai.heading);

  const absSpeed = Math.abs(ai.forwardSpeed);
  const segLen = track.totalLength / nSamples;

  const totalLaps = Math.max(1, raceContext?.totalLaps ?? 2);
  const aiLap = Math.max(1, raceContext?.aiLap ?? Math.floor(ai.totalProgress) + 1);
  const raceElapsedSec = raceContext?.raceElapsedSec ?? 20;
  const isFinalLap = totalLaps > 1 ? aiLap >= totalLaps : ai.totalProgress >= 0.72;

  // Per-lap pace randomness (±1-2% scaled by driver personality) so AI never runs identical laps
  if (aiLap !== brain.currentLap) {
    brain.currentLap = aiLap;
    const jitterSpan = AI_TUNING_CONFIG.LAP_RANDOMNESS_PCT * traits.lapVarianceMult;
    brain.lapRandomMult = 1 + (Math.random() * 2 - 1) * jitterSpan;
  }

  // 1. Multi-Horizon Circumcircle Curvature & Outside-Apex-Outside Line Planner
  let targetX = 0;
  let targetZ = 0;
  let curvatureNear = 0;
  let curvatureMid = 0;
  let minFutureRadius = 999;
  let aimingShortcut = false;

  const gapMeters = (player.totalProgress - ai.totalProgress) * track.totalLength;
  const raceProgressNorm =
    raceContext?.raceProgress ??
    computeRaceProgressNormalized(player.totalProgress, ai.totalProgress, totalLaps);
  _dynScaleIn.difficulty = difficulty;
  _dynScaleIn.raceProgress = raceProgressNorm;
  _dynScaleIn.playerPerfScore = raceContext?.playerPerfScore ?? 0.55;
  _dynScaleIn.gapMeters = gapMeters;
  _dynScaleIn.rubberBanding = aiSettings.rubberBanding;
  _dynScaleIn.adaptiveIntensity = aiSettings.adaptiveIntensity;
  _dynScaleIn.isBoss = raceContext?.isBoss ?? ai.id === 'rival_boss';
  const dynScale = computeDynamicAiScaling(_dynScaleIn, brain.dynamicScaling);

  const baseDryMu = environment === 'overcast_rain' ? 0.96 : 1.13;
  const surfMu = THREE.MathUtils.lerp(baseDryMu, 0.90, THREE.MathUtils.clamp(roadWetness, 0, 1));
  const bankGripBonus = 1 + Math.min(0.24, Math.abs(info.bankAngle) * 1.05);
  const confScale = 1 + (profile.cornerConfidence - 1) * 0.90;
  const baseCornerGrip = difficulty === 'Easy' ? 15.8 : difficulty === 'Medium' ? 17.8 : 21.2;
  const gripBudget =
    baseCornerGrip *
    surfMu *
    bankGripBonus *
    tuning.tireGripMultiplier *
    confScale *
    traits.cornerAttack *
    dynScale.cornerAggressionScale;
  const maxBrakeDecel =
    38.5 *
    surfMu *
    profile.brakingPrecision *
    (1 + (dynScale.cornerAggressionScale - 1) * 0.85);

  let horizonBrakeCapMs = 999;

  if (inShortcut && scHit) {
    const pts = scHit.shortcut.points;
    let minScRadius = 999;
    const scSegLen = pts.length > 1 ? pts[0].distanceTo(pts[1]) || 16 : 16;
    const scScanCount = Math.min(pts.length - 2, scHit.ptIndex + Math.max(8, Math.ceil(170 / scSegLen)));
    for (let j = scHit.ptIndex; j < scScanCount; j++) {
      const pA = pts[Math.max(0, j - 1)];
      const pB = pts[j];
      const pC = pts[Math.min(pts.length - 1, j + 1)];
      const kSc = circumcircleCurvatureXZ(pA.x, pA.z, pB.x, pB.z, pC.x, pC.z);
      const rSc = kSc > 0.002 ? Math.max(12, 1 / kSc) : 999;
      if (j <= scHit.ptIndex + 4 && rSc < minScRadius) minScRadius = rSc;
      if (rSc < 340) {
        const scSafeV = Math.sqrt(gripBudget * 0.84 * rSc);
        const distSc = Math.max(0, (j - scHit.ptIndex - 0.5) * scSegLen);
        const brkV = Math.sqrt(scSafeV * scSafeV + 2 * maxBrakeDecel * distSc);
        if (brkV < horizonBrakeCapMs) horizonBrakeCapMs = brkV;
      }
    }
    if (minScRadius < minFutureRadius) minFutureRadius = minScRadius;
    curvatureNear = Math.max(curvatureNear, minScRadius < 260 ? (1 / minScRadius) * 5.6 : 0);

    // Distance-calibrated shortcut lookahead (18m..32m regardless of coarse ~19m spline spacing)
    const wallMarginFrac = Math.abs(scHit.lateral) / Math.max(1, scHit.shortcut.halfWidth);
    const lookMeters =
      wallMarginFrac > 0.55
        ? 18
        : minScRadius < 95
          ? 20
          : minScRadius < 240
            ? 25
            : 32;
    const scFloatIdx = Math.min(pts.length - 1, scHit.ptIndex + lookMeters / scSegLen);
    const idxA = Math.min(pts.length - 1, Math.floor(scFloatIdx));
    const idxB = Math.min(pts.length - 1, idxA + 1);
    const idxFrac = scFloatIdx - idxA;
    const lookX = pts[idxA].x + (pts[idxB].x - pts[idxA].x) * idxFrac;
    const lookZ = pts[idxA].z + (pts[idxB].z - pts[idxA].z) * idxFrac;

    const basePt = pts[scHit.ptIndex];
    const nextPt = pts[Math.min(pts.length - 1, scHit.ptIndex + 1)];
    const scDx = nextPt.x - basePt.x || lookX - basePt.x;
    const scDz = nextPt.z - basePt.z || lookZ - basePt.z;
    const scLen = Math.hypot(scDx, scDz) || 1;
    const scTanX = scDx / scLen;
    const scTanZ = scDz / scLen;
    const scRightX = -scTanZ;
    const scRightZ = scTanX;

    let scDodgeLat = 0;
    const scObstacles = track.obstacles ?? [];
    for (let i = 0; i < scObstacles.length; i++) {
      const obs = scObstacles[i];
      if (obs.breakerId !== undefined && track.pursuitBreakers[obs.breakerId]?.triggered) continue;
      if (ai.pos.y < obs.y - 1.2 || ai.pos.y > obs.y + obs.height) continue;
      const dx = obs.x - ai.pos.x;
      const dz = obs.z - ai.pos.z;
      const fwdD = dx * scTanX + dz * scTanZ;
      const latD = dx * scRightX + dz * scRightZ;
      if (fwdD > 0.5 && fwdD < 44 && Math.abs(latD) < obs.radius + 2.8) {
        const push = (obs.radius + 3.0 - Math.abs(latD)) * (latD >= 0 ? -1 : 1);
        scDodgeLat += push * (1 - fwdD / 46);
      }
    }
    for (let i = 0; i < traffic.length; i++) {
      const tr = traffic[i];
      const dx = tr.pos.x - ai.pos.x;
      const dz = tr.pos.z - ai.pos.z;
      const fwdD = dx * scTanX + dz * scTanZ;
      const latD = dx * scRightX + dz * scRightZ;
      if (fwdD > 0.5 && fwdD < 36 && Math.abs(latD) < 3.4) {
        scDodgeLat += (3.6 - Math.abs(latD)) * (latD >= 0 ? -1 : 1) * (1 - fwdD / 38);
      }
    }
    for (let i = 0; i < cops.length; i++) {
      const cp = cops[i];
      if (cp.wrecked) continue;
      const dx = cp.pos.x - ai.pos.x;
      const dz = cp.pos.z - ai.pos.z;
      const fwdD = dx * scTanX + dz * scTanZ;
      const latD = dx * scRightX + dz * scRightZ;
      if (fwdD > 0.5 && fwdD < 36 && Math.abs(latD) < 3.6) {
        scDodgeLat += (3.8 - Math.abs(latD)) * (latD >= 0 ? -1 : 1) * (1 - fwdD / 38);
      }
    }
    // Strong centering pull whenever drifting near shortcut walls
    if (Math.abs(scHit.lateral) > scHit.shortcut.halfWidth * 0.48) {
      scDodgeLat -= Math.sign(scHit.lateral) * Math.min(2.6, (Math.abs(scHit.lateral) - scHit.shortcut.halfWidth * 0.45) * 1.15);
    }
    const maxScOffset = Math.max(0.5, scHit.shortcut.halfWidth - 1.75);
    const clampedScOffset = THREE.MathUtils.clamp(scDodgeLat, -maxScOffset, maxScOffset);
    targetX = lookX + scRightX * clampedScOffset;
    targetZ = lookZ + scRightZ * clampedScOffset;
    brain.actionTag = 'SHORTCUT';

    brain.debugPoints[0].x = ai.pos.x;
    brain.debugPoints[0].y = ai.pos.y + 0.55;
    brain.debugPoints[0].z = ai.pos.z;
    for (let k = 1; k <= 5; k++) {
      const idx = Math.min(pts.length - 1, scHit.ptIndex + k * 2);
      brain.debugPoints[k].x = pts[idx].x + scRightX * clampedScOffset * (k / 5);
      brain.debugPoints[k].y = pts[idx].y + 0.55;
      brain.debugPoints[k].z = pts[idx].z + scRightZ * clampedScOffset * (k / 5);
    }
  } else {
    // Check shortcut entry opportunity cleanly: stage inside main asphalt before cutout opens,
    // commit ONLY within the clean entry zone when moving at race speed and not blocked past mouth end.
    let shortcutApproach: { sc: BuiltTrack['shortcuts'][number]; inCutout: boolean } | null = null;
    if (
      track.shortcuts.length > 0 &&
      brain.reverseRecoveryTimer <= 0 &&
      traits.shortcutAffinity * (0.65 + brain.skill * 0.5) > 0.32
    ) {
      for (let i = 0; i < track.shortcuts.length; i++) {
        const sc = track.shortcuts[i];
        const cutSpan = (sc.entryCutEndIdx - sc.entryCutStartIdx + nSamples) % nSamples;
        const sinceCutStart = (ai.trackIdx - sc.entryCutStartIdx + nSamples) % nSamples;
        const ahead = (sc.entryCutStartIdx - ai.trackIdx + nSamples) % nSamples;
        const safeCutLimit = Math.max(2, cutSpan - 2);
        const alignedSide = sinceCutStart <= 2 || info.lateralOffset * sc.side > -0.5;
        if (sinceCutStart <= safeCutLimit && ai.forwardSpeed > 15 && alignedSide) {
          shortcutApproach = { sc, inCutout: true };
          aimingShortcut = true;
          brain.actionTag = 'SHORTCUT';
          break;
        } else if (ahead > 0 && ahead <= 28) {
          shortcutApproach = { sc, inCutout: false };
          brain.actionTag = 'SHORTCUT';
          break;
        }
      }
    }

    const sNow = samples[ai.trackIdx];
    const sNear = samples[(ai.trackIdx + 5) % nSamples];
    const sMid = samples[(ai.trackIdx + 12) % nSamples];
    const sFar = samples[(ai.trackIdx + 22) % nSamples];

    // Dense rear-apex + immediate + near + mid + far curvature scan (includes -2..-1 so AI finishes rotating around hairpins before flooring throttle)
    const scanWindows = [-2, -1, 0, 1, 2, 4, 6, 9, 13, 18, 24, 32, 42];
    for (let w = 0; w < scanWindows.length; w++) {
      const offset = scanWindows[w];
      const pA = samples[(ai.trackIdx + offset - 5 + nSamples) % nSamples].point;
      const pB = samples[(ai.trackIdx + offset + nSamples) % nSamples].point;
      const pC = samples[(ai.trackIdx + offset + 5) % nSamples].point;
      const kCurv = circumcircleCurvatureXZ(pA.x, pA.z, pB.x, pB.z, pC.x, pC.z);

      const tA = samples[(ai.trackIdx + offset - 3 + nSamples) % nSamples].point;
      const tC = samples[(ai.trackIdx + offset + 3) % nSamples].point;
      const kTight = circumcircleCurvatureXZ(tA.x, tA.z, pB.x, pB.z, tC.x, tC.z);
      const effCurv = Math.max(kCurv, kTight * 0.88);

      const rCurve = effCurv > 0.0014 ? Math.max(12, 1 / effCurv) : 999;
      if (offset >= -1 && offset <= 8) curvatureNear = Math.max(curvatureNear, effCurv * 5.2);
      if (offset >= 0 && offset <= 18) curvatureMid = Math.max(curvatureMid, effCurv * 5.2);
      if (rCurve < minFutureRadius && offset <= 14) minFutureRadius = rCurve;

      if (offset >= 0 && rCurve < 340) {
        const cornerSafeV = Math.sqrt(gripBudget * rCurve);
        const distToApex = Math.max(0, (offset - 1) * segLen);
        const brakeEntryV = Math.sqrt(cornerSafeV * cornerSafeV + 2 * maxBrakeDecel * distToApex);
        if (brakeEntryV < horizonBrakeCapMs) {
          horizonBrakeCapMs = brakeEntryV;
        }
      }
    }

    if (shortcutApproach && shortcutApproach.inCutout) {
      const sc = shortcutApproach.sc;
      ai.laneTarget = sc.side * (track.roadHalfWidth + 1.8);
      brain.smoothedLane = THREE.MathUtils.damp(brain.smoothedLane, ai.laneTarget, 12.5, rawFixedDt);
      const mouthHit = track.queryShortcut(ai.pos.x, ai.pos.z, sc.id);
      const entryPtIdx = Math.min(
        sc.points.length - 1,
        Math.max(2, (mouthHit ? mouthHit.ptIndex : Math.floor(sc.points.length * 0.06)) + 2),
      );
      targetX = sc.points[entryPtIdx].x;
      targetZ = sc.points[entryPtIdx].z;

      brain.debugPoints[0].x = ai.pos.x;
      brain.debugPoints[0].y = ai.pos.y + 0.55;
      brain.debugPoints[0].z = ai.pos.z;
      for (let k = 1; k <= 5; k++) {
        const ptIdx = Math.min(sc.points.length - 1, k * 2);
        brain.debugPoints[k].x = sc.points[ptIdx].x;
        brain.debugPoints[k].y = sc.points[ptIdx].y + 0.55;
        brain.debugPoints[k].z = sc.points[ptIdx].z;
      }
    } else {
      const usableHalf = Math.max(3.6, track.roadHalfWidth - 2.35);
      const dirRightNear = sNear.tangent.x * sNow.right.x + sNear.tangent.z * sNow.right.z;
      const dirRightMid = sMid.tangent.x * sNow.right.x + sMid.tangent.z * sNow.right.z;
      const dirRightFar = sFar.tangent.x * sMid.right.x + sFar.tangent.z * sMid.right.z;

      let idealLane = 0;
      if (shortcutApproach && !shortcutApproach.inCutout) {
        // Stage inside main asphalt without scraping barriers before the cutout opens
        idealLane = shortcutApproach.sc.side * Math.max(2.5, track.roadHalfWidth - 1.65);
        brain.actionTag = 'SHORTCUT';
      } else if (Math.abs(dirRightNear) > 0.07 || Math.abs(dirRightMid) > 0.10) {
        // Slice inside apex cleanly while keeping comfortable barrier clearance
        const apexDir = Math.abs(dirRightNear) >= Math.abs(dirRightMid) ? dirRightNear : dirRightMid;
        idealLane = THREE.MathUtils.clamp(apexDir * usableHalf * 2.55, -usableHalf * 0.68, usableHalf * 0.68);
        brain.actionTag = 'APEX';
      } else if (Math.abs(dirRightFar) > 0.085) {
        // Outside setup before corner entry
        idealLane = THREE.MathUtils.clamp(-dirRightFar * usableHalf * 2.0, -usableHalf * 0.65, usableHalf * 0.65);
        brain.actionTag = 'SETUP';
      } else {
        idealLane = 0;
        brain.actionTag = 'CRUISE';
      }

      // Apply line-drift mistake offset if triggered on this corner
      if (brain.mistakeTimer > 0 && brain.mistakeKind === 'line_drift') {
        idealLane = THREE.MathUtils.clamp(
          idealLane + brain.mistakeSteerBias * 10,
          -usableHalf * 0.78,
          usableHalf * 0.78,
        );
      }

      // 2. AI Races Every Rival (Player + Other AI Opponents): Slipstream, Overtake & Defend
      if (!shortcutApproach && allRacers.length > 1) {
        let closestAhead: AiRacerView | null = null;
        let closestAheadDist = Infinity;
        let closestBehind: AiRacerView | null = null;
        let closestBehindDist = Infinity;

        for (let i = 0; i < allRacers.length; i++) {
          const other = allRacers[i];
          if (other.id === ai.id || other.finished || other.knockedOut || other.busted) continue;
          const distM = (other.totalProgress - ai.totalProgress) * track.totalLength;
          if (distM > 3.2 && distM < 46 && distM < closestAheadDist) {
            closestAheadDist = distM;
            closestAhead = other;
          } else if (distM < -2.2 && distM > -18 && -distM < closestBehindDist) {
            closestBehindDist = -distM;
            closestBehind = other;
          }
        }

        if (closestAhead) {
          const oInfo = track.getClosestTrackInfo(
            closestAhead.pos.x,
            closestAhead.pos.z,
            closestAhead.trackIdx,
            closestAhead.pos.y,
          );
          const relClosing = ai.forwardSpeed - closestAhead.forwardSpeed;
          if (closestAheadDist > 16 && relClosing < 8.5 && Math.abs(dirRightNear) < 0.11) {
            idealLane = THREE.MathUtils.clamp(oInfo.lateralOffset, -usableHalf * 0.70, usableHalf * 0.70);
            brain.actionTag = 'DRAFT';
          } else if (closestAheadDist <= 16 || relClosing >= 8.5) {
            const leftRoom = usableHalf + oInfo.lateralOffset;
            const rightRoom = usableHalf - oInfo.lateralOffset;
            const passSide = rightRoom >= leftRoom ? 1 : -1;
            idealLane = THREE.MathUtils.clamp(
              oInfo.lateralOffset + passSide * 4.0,
              -usableHalf * 0.85,
              usableHalf * 0.85,
            );
            brain.actionTag = 'PASS';
          }
        } else if (
          closestBehind &&
          aiSettings.aggression > 0.25 &&
          Math.abs(dirRightNear) < 0.09
        ) {
          const blockStrength = traits.blockTendency * aiSettings.aggression;
          if (blockStrength > 0.35) {
            const bInfo = track.getClosestTrackInfo(
              closestBehind.pos.x,
              closestBehind.pos.z,
              closestBehind.trackIdx,
              closestBehind.pos.y,
            );
            idealLane = THREE.MathUtils.lerp(
              idealLane,
              THREE.MathUtils.clamp(bInfo.lateralOffset, -usableHalf * 0.65, usableHalf * 0.65),
              blockStrength * 0.68,
            );
            brain.actionTag = 'DEFEND';
          }
        }
      }

      // 3. Track-Frame Multi-Candidate Simultaneous Lane Scoring (Zero-GC, curvature & spline-aware)
      const horizonDist = Math.max(34, absSpeed * 1.35);
      let threatCount = 0;
      let hasHardThreat = false;
      let urgentDodge = false;

      const pushThreatWorld = (wx: number, wz: number, fwdD: number, clearRad: number, weight: number) => {
        if (threatCount >= MAX_AI_THREATS) return;
        const obsIdx = (ai.trackIdx + Math.max(0, Math.round(fwdD / segLen))) % nSamples;
        const os = samples[obsIdx];
        const obsLat = (wx - os.point.x) * os.right.x + (wz - os.point.z) * os.right.z;
        _threatLat[threatCount] = obsLat;
        _threatClearRad[threatCount] = clearRad;
        _threatCostScale[threatCount] = weight / Math.max(4, fwdD);
        threatCount++;
      };

      const pushThreatSpline = (obsLat: number, fwdD: number, clearRad: number, weight: number) => {
        if (threatCount >= MAX_AI_THREATS) return;
        _threatLat[threatCount] = obsLat;
        _threatClearRad[threatCount] = clearRad;
        _threatCostScale[threatCount] = weight / Math.max(4, fwdD);
        threatCount++;
      };

      for (let i = 0; i < traffic.length; i++) {
        const tr = traffic[i];
        const dx = tr.pos.x - ai.pos.x;
        const dz = tr.pos.z - ai.pos.z;
        const chordFwd = dx * aiFwdX + dz * aiFwdZ;
        const splineFwd =
          tr.trackIdx !== undefined
            ? ((tr.trackIdx - ai.trackIdx + nSamples) % nSamples) * segLen
            : chordFwd;
        const trRange = tr.isOncoming ? horizonDist * 1.45 : horizonDist;
        const trWeight = (tr.isTruck ? 1450 : 1150) * (tr.isOncoming ? 1.85 : 1.0);
        const trClear = (tr.isTruck ? 4.8 : 4.2) + (tr.isOncoming ? 0.6 : 0);
        const dodgeDist = tr.isOncoming ? 68 : 46;
        if (tr.trackIdx !== undefined && splineFwd > 0.5 && splineFwd < trRange) {
          pushThreatSpline(tr.laneOffset, splineFwd, trClear, trWeight);
          hasHardThreat = true;
          if (splineFwd < dodgeDist && Math.abs(tr.laneOffset - info.lateralOffset) < trClear + 0.4) urgentDodge = true;
        } else if (chordFwd > 0.5 && chordFwd < trRange && Math.abs(dx * aiRightX + dz * aiRightZ) < track.roadHalfWidth) {
          pushThreatWorld(tr.pos.x, tr.pos.z, chordFwd, trClear, trWeight);
          hasHardThreat = true;
          if (chordFwd < dodgeDist && Math.abs(dx * aiRightX + dz * aiRightZ) < trClear + 0.4) urgentDodge = true;
        }
      }
      for (let i = 0; i < cops.length; i++) {
        const cp = cops[i];
        if (cp.wrecked) continue;
        const dx = cp.pos.x - ai.pos.x;
        const dz = cp.pos.z - ai.pos.z;
        const chordFwd = dx * aiFwdX + dz * aiFwdZ;
        const maxRange = cp.isRoadblock ? 72 : 42;
        const splineFwd =
          cp.trackIdx !== undefined
            ? ((cp.trackIdx - ai.trackIdx + nSamples) % nSamples) * segLen
            : chordFwd;
        if (cp.trackIdx !== undefined && splineFwd > 0.5 && splineFwd < maxRange && dx * dx + dz * dz < 84 * 84) {
          const cOs = samples[cp.trackIdx % nSamples];
          const cLat = (cp.pos.x - cOs.point.x) * cOs.right.x + (cp.pos.z - cOs.point.z) * cOs.right.z;
          if (Math.abs(cLat) < track.barrierHalfWidth) {
            pushThreatSpline(cLat, splineFwd, cp.isRoadblock ? 4.6 : 3.8, 280);
            hasHardThreat = true;
            if (splineFwd < 36 && Math.abs(cLat - info.lateralOffset) < 4.0) urgentDodge = true;
            continue;
          }
        }
        if (chordFwd > 0.5 && chordFwd < maxRange && Math.abs(dx * aiRightX + dz * aiRightZ) < track.roadHalfWidth) {
          pushThreatWorld(cp.pos.x, cp.pos.z, chordFwd, cp.isRoadblock ? 4.6 : 3.8, 280);
          hasHardThreat = true;
        }
      }
      for (let i = 0; i < spikeStrips.length; i++) {
        const sp = spikeStrips[i];
        if (sp.hit) continue;
        const dx = sp.pos.x - ai.pos.x;
        const dz = sp.pos.z - ai.pos.z;
        const fwdD = dx * aiFwdX + dz * aiFwdZ;
        if (fwdD > 0.5 && fwdD < 52 && Math.abs(dx * aiRightX + dz * aiRightZ) < track.roadHalfWidth) {
          pushThreatWorld(sp.pos.x, sp.pos.z, fwdD, 4.0, 320);
          hasHardThreat = true;
        }
      }
      for (let i = 0; i < allRacers.length; i++) {
        const other = allRacers[i];
        if (other.id === ai.id || other.knockedOut || other.finished) continue;
        const dx = other.pos.x - ai.pos.x;
        const dz = other.pos.z - ai.pos.z;
        const fwdD = dx * aiFwdX + dz * aiFwdZ;
        if (fwdD > -1 && fwdD < 15 && Math.abs(dx * aiRightX + dz * aiRightZ) < 6.5) {
          pushThreatWorld(other.pos.x, other.pos.z, Math.max(1, fwdD), 2.8, 105);
        }
      }
      const trackObstacles = track.obstacles ?? [];
      for (let i = 0; i < trackObstacles.length; i++) {
        const obs = trackObstacles[i];
        if (obs.breakerId !== undefined && track.pursuitBreakers[obs.breakerId]?.triggered) continue;
        if (ai.pos.y < obs.y - 1.2 || ai.pos.y > obs.y + obs.height) continue;
        const dx = obs.x - ai.pos.x;
        const dz = obs.z - ai.pos.z;
        const fwdD = dx * aiFwdX + dz * aiFwdZ;
        if (fwdD > 0.5 && fwdD < horizonDist && Math.abs(dx * aiRightX + dz * aiRightZ) < track.barrierHalfWidth + 6.0) {
          pushThreatWorld(obs.x, obs.z, fwdD, obs.radius + 2.2, 380);
          hasHardThreat = true;
          if (fwdD < 42 && Math.abs(dx * aiRightX + dz * aiRightZ) < obs.radius + 2.8) urgentDodge = true;
        }
      }

      if (threatCount > 0) {
        const dodgeHalf = Math.max(3.6, track.roadHalfWidth - 1.65);
        let bestLane = THREE.MathUtils.clamp(idealLane, -dodgeHalf, dodgeHalf);
        let bestCost = Infinity;
        for (let ci = 0; ci < CANDIDATE_LANE_FRACS.length; ci++) {
          const candLane = CANDIDATE_LANE_FRACS[ci] * dodgeHalf;
          const laneShift = candLane - info.lateralOffset;
          let cost = Math.abs(candLane - idealLane) * 0.32 + Math.abs(laneShift) * 0.10;

          for (let ti = 0; ti < threatCount; ti++) {
            const clearRad = _threatClearRad[ti];
            const distFromObs = Math.abs(_threatLat[ti] - candLane);
            if (distFromObs < clearRad) {
              cost += ((clearRad - distFromObs) / clearRad) * _threatCostScale[ti];
            }
          }

          if (cost < bestCost) {
            bestCost = cost;
            bestLane = candLane;
          }
        }
        if (Math.abs(bestLane - idealLane) > 1.0 && (hasHardThreat || (brain.actionTag !== 'PASS' && brain.actionTag !== 'DRAFT'))) {
          brain.actionTag = 'DODGE';
        }
        idealLane = bestLane;
      }

      // Wall-Escape Guard: never hug/pin into outer barriers outside an open shortcut cutout
      if (Math.abs(info.lateralOffset) > track.roadHalfWidth - 1.05) {
        const wallSign = Math.sign(info.lateralOffset);
        idealLane = THREE.MathUtils.clamp(-wallSign * usableHalf * 0.42, -usableHalf * 0.65, usableHalf * 0.65);
        if (brain.mistakeSteerBias * wallSign > 0) {
          brain.mistakeSteerBias = 0;
        }
      }

      ai.laneTarget = idealLane;

      const laneDampRate = urgentDodge
        ? 24.0
        : shortcutApproach || brain.actionTag === 'DODGE' || brain.actionTag === 'PASS'
          ? 12.5
          : 7.8 + aiSettings.aggression * 2.4;
      brain.smoothedLane = THREE.MathUtils.damp(
        brain.smoothedLane,
        ai.laneTarget,
        laneDampRate,
        rawFixedDt,
      );

      // Dynamic tight-horizon lookahead: hug curve tangents closely in turns & snap directly to clear gap during urgent dodges
      const isTightSwitchback = minFutureRadius < 95 || curvatureNear > 0.085;
      const lookOffsetSamples = urgentDodge
        ? 2
        : isTightSwitchback
          ? THREE.MathUtils.clamp(Math.round(2 + absSpeed * 0.032), 2, 5)
          : THREE.MathUtils.clamp(Math.round(3 + absSpeed * 0.052), 3, 6);
      const targetSample = samples[(ai.trackIdx + lookOffsetSamples) % nSamples];
      targetX = targetSample.point.x + targetSample.right.x * brain.smoothedLane;
      targetZ = targetSample.point.z + targetSample.right.z * brain.smoothedLane;

      brain.debugPoints[0].x = ai.pos.x;
      brain.debugPoints[0].y = ai.pos.y + 0.55;
      brain.debugPoints[0].z = ai.pos.z;
      for (let k = 1; k <= 5; k++) {
        const stepIdx = (ai.trackIdx + Math.round((k / 5) * lookOffsetSamples * 1.6)) % nSamples;
        const ds = samples[stepIdx];
        const laneFrac = k / 5;
        const dLane = THREE.MathUtils.lerp(info.lateralOffset, brain.smoothedLane, laneFrac);
        brain.debugPoints[k].x = ds.point.x + ds.right.x * dLane;
        brain.debugPoints[k].y = ds.point.y + 0.55;
        brain.debugPoints[k].z = ds.point.z + ds.right.z * dLane;
      }
    }
  }

  // 4. Skill-Based Pace + Dynamic Player/Progress Scaling + Smooth Bounded Rubber Banding
  const baseRubber = computeRubberBandTargetMultiplier(gapMeters, difficulty, aiSettings.rubberBanding);
  const targetRubber =
    aiSettings.rubberBanding !== 'off' && baseRubber > 1.0
      ? 1.0 + (baseRubber - 1.0) * dynScale.catchUpIntensity
      : baseRubber;
  brain.rubberMult = THREE.MathUtils.damp(
    brain.rubberMult,
    targetRubber,
    AI_TUNING_CONFIG.RUBBER_LERP_RATE,
    rawFixedDt,
  );
  brain.adaptiveMult = brain.rubberMult;

  const baseTargetPace = computeTargetPaceFromSkill(difficulty, brain.skill);
  const flowScale = difficulty === 'Easy' ? 0.0 : difficulty === 'Medium' ? 0.32 : 1.0;
  const startFlowBonus =
    raceElapsedSec < AI_TUNING_CONFIG.RACE_FLOW.startBoostDurationSec &&
    ai.totalProgress < AI_TUNING_CONFIG.RACE_FLOW.startBoostProgressEnd
      ? AI_TUNING_CONFIG.RACE_FLOW.startPaceBonus * flowScale
      : 0;
  const finalLapBonus = isFinalLap ? AI_TUNING_CONFIG.RACE_FLOW.finalLapPaceBonus * flowScale : 0;

  const playerStats = computeEffectiveStats(player.spec, playerConfig ?? brain.simConfig);
  const playerTopSpeedMs = playerStats.topSpeedKmh / 3.6;
  const diffTopCapRatio =
    difficulty === 'Easy'
      ? 0.90
      : difficulty === 'Medium'
        ? 0.96
        : AI_TUNING_CONFIG.MAX_TOP_SPEED_OVER_PLAYER_RATIO;
  const hardTopCapMs = playerTopSpeedMs * diffTopCapRatio;

  // Dynamic chassis parity floor: prevents rivals from being helpless if player uses a faster shop/boss chassis
  const parityFloor =
    difficulty === 'Easy' ? 0.86 : difficulty === 'Medium' ? 0.94 : difficulty === 'Hard' ? 1.04 : 1.05;
  const effectiveAiTopMs = Math.max(stats.topSpeedKmh / 3.6, playerTopSpeedMs * parityFloor);

  // Far-gap straightaway pursuit surge scaled by live catch-up intensity
  const farHuntBonus =
    aiSettings.rubberBanding !== 'off' && gapMeters > 35 && curvatureNear < 0.16
      ? THREE.MathUtils.clamp(
          (gapMeters - 35) / 280,
          0,
          difficulty === 'Easy' ? 0.02 : difficulty === 'Medium' ? 0.045 : 0.14,
        ) * dynScale.catchUpIntensity
      : 0;

  const rawPaceMult =
    (baseTargetPace +
      traits.paceOffset +
      startFlowBonus +
      finalLapBonus +
      farHuntBonus +
      dynScale.catchUpPaceBonus) *
    dynScale.speedScale *
    brain.lapRandomMult *
    aiSettings.pace *
    brain.rubberMult *
    (ai.copSlowdownTimer > 0 ? 0.90 : 1.0);
  const rawTargetBaseMs = effectiveAiTopMs * rawPaceMult;
  const baseMaxMs = Math.min(rawTargetBaseMs, hardTopCapMs);

  // 5. Kinematic Corner Speed Budget + Drafting + Deterministic Tactical Exit NOS + Drift-Exit Boost
  let drafting = false;
  if (absSpeed > 24) {
    for (let i = 0; i < allRacers.length && !drafting; i++) {
      const other = allRacers[i];
      if (other.id === ai.id || other.knockedOut || other.busted) continue;
      const dx = other.pos.x - ai.pos.x;
      const dz = other.pos.z - ai.pos.z;
      const f = dx * aiFwdX + dz * aiFwdZ;
      if (f > 5 && f < 44 && Math.abs(dx * aiRightX + dz * aiRightZ) < 3.6) {
        drafting = true;
      }
    }
  }

  const dx = targetX - ai.pos.x;
  const dz = targetZ - ai.pos.z;
  const desiredHeading = Math.atan2(-dx, -dz);
  let angleDiff = desiredHeading - ai.heading;
  while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
  while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;

  if (brain.nosBurstTimer > 0) {
    brain.nosBurstTimer = Math.max(0, brain.nosBurstTimer - rawFixedDt);
  }
  if (brain.driftBoostTimer > 0) {
    brain.driftBoostTimer = Math.max(0, brain.driftBoostTimer - rawFixedDt);
  }

  const isHighDifficulty = difficulty === 'Hard' || difficulty === 'Expert';
  const straightEnough = isHighDifficulty
    ? curvatureNear < 0.29 && curvatureMid < 0.33 && Math.abs(angleDiff) < 0.40
    : curvatureNear < 0.23 && curvatureMid < 0.26 && Math.abs(angleDiff) < 0.34;
  const baseNosThreshold = isHighDifficulty ? 5 : difficulty === 'Medium' ? 22 : 42;
  const minNosThreshold = Math.max(4, Math.round(baseNosThreshold / Math.max(0.85, dynScale.nosAggressionScale)));
  if (brain.nosBurstTimer <= 0 && brain.nitrous > minNosThreshold && straightEnough && absSpeed > 12) {
    const exitSurgeReady = brain.driftBoostTimer > 0.15;
    const launchBoostWindow = raceElapsedSec > 0.25 && raceElapsedSec < 6.5 && isHighDifficulty;
    const overtakePush =
      drafting ||
      brain.actionTag === 'PASS' ||
      gapMeters > (isHighDifficulty ? -160 : difficulty === 'Medium' ? 8 : 32) ||
      isFinalLap ||
      (isHighDifficulty && dynScale.effectiveChallenge > 0.65);
    const instantTrigger =
      (isHighDifficulty && exitSurgeReady) ||
      launchBoostWindow ||
      (isHighDifficulty && overtakePush && brain.nitrous > 14);
    if (
      instantTrigger ||
      (overtakePush &&
        Math.random() <
          profile.nosUsageBias *
            dynScale.nosAggressionScale *
            (1.2 + aiSettings.aggression * 0.8) *
            rawFixedDt *
            (isHighDifficulty ? 6.5 : difficulty === 'Medium' ? 3.2 : 1.6))
    ) {
      brain.nosBurstTimer =
        (isHighDifficulty ? 2.85 : difficulty === 'Medium' ? 1.55 : 1.15) + Math.random() * 0.65;
    }
  }
  const nosActive = brain.nosBurstTimer > 0 && brain.nitrous > 2;
  if (nosActive) {
    brain.nitrous = Math.max(0, brain.nitrous - rawFixedDt * (isHighDifficulty ? 9.5 : 16.0));
    if (
      brain.actionTag !== 'PASS' &&
      brain.actionTag !== 'DRAFT' &&
      brain.actionTag !== 'SHORTCUT' &&
      brain.actionTag !== 'DODGE'
    ) {
      brain.actionTag = 'NOS';
    }
  } else {
    brain.nitrous = Math.min(
      100,
      brain.nitrous +
        rawFixedDt *
          ((isHighDifficulty ? 16.5 : difficulty === 'Medium' ? 6.8 : 4.2) +
            (drafting ? (isHighDifficulty ? 13.5 : difficulty === 'Medium' ? 9.5 : 6.0) : 0)),
    );
  }

  // Skill-driven corner mistakes: eliminated on Expert/Hard so top difficulties maintain ruthless pressure
  const mistakeCfg = AI_TUNING_CONFIG.MISTAKE_RATES;
  const skillMistakeProb = THREE.MathUtils.lerp(
    mistakeCfg.maxFreqAtZeroSkill,
    mistakeCfg.minFreqAtMaxSkill,
    THREE.MathUtils.clamp(brain.skill, 0, 1),
  );
  const diffMistakeScale =
    difficulty === 'Expert' || difficulty === 'Hard' ? 0.0 : difficulty === 'Medium' ? 1.15 : 2.4;
  const effectiveMistakeProb = THREE.MathUtils.clamp(
    skillMistakeProb *
      traits.mistakeMult *
      aiSettings.mistakeRate *
      diffMistakeScale *
      dynScale.mistakeScale *
      (isFinalLap && isHighDifficulty ? AI_TUNING_CONFIG.RACE_FLOW.finalLapMistakeScale : 1.0),
    0,
    0.95,
  );

  if (brain.mistakeTimer > 0) {
    brain.mistakeTimer = Math.max(0, brain.mistakeTimer - rawFixedDt);
    if (brain.mistakeTimer <= 0) {
      brain.mistakeKind = 'none';
      brain.mistakeExitThrottle = 1.0;
      brain.mistakeSteerBias = 0;
    } else if (brain.actionTag !== 'SHORTCUT') {
      brain.actionTag = 'SLIP';
    }
  } else {
    brain.mistakeKind = 'none';
    brain.mistakeExitThrottle = 1.0;
    brain.mistakeCooldown = Math.max(0, brain.mistakeCooldown - rawFixedDt);
    if (
      brain.mistakeCooldown <= 0 &&
      effectiveMistakeProb > 0.005 &&
      (curvatureNear > 0.16 || curvatureMid > 0.20) &&
      absSpeed > 36
    ) {
      const cooldownScale = difficulty === 'Easy' ? 0.65 : difficulty === 'Medium' ? 0.85 : 1.0;
      const durationScale = difficulty === 'Easy' ? 1.8 : difficulty === 'Medium' ? 1.35 : 1.0;
      brain.mistakeCooldown =
        (mistakeCfg.cooldownMinSec +
          Math.random() * (mistakeCfg.cooldownMaxSec - mistakeCfg.cooldownMinSec)) *
        cooldownScale;
      if (Math.random() < effectiveMistakeProb) {
        brain.mistakeCount++;
        brain.mistakeTimer =
          (mistakeCfg.durationMinSec +
            Math.random() * (mistakeCfg.durationMaxSec - mistakeCfg.durationMinSec)) *
          durationScale;
        const kindRoll = Math.random();
        const dirSign = Math.random() > 0.5 ? 1 : -1;
        if (kindRoll < 0.36) {
          brain.mistakeKind = 'late_brake';
          brain.mistakeSteerBias = dirSign * 0.10;
        } else if (kindRoll < 0.72) {
          brain.mistakeKind = 'line_drift';
          brain.mistakeSteerBias = dirSign * (mistakeCfg.lineDriftOffsetM / 14);
        } else {
          brain.mistakeKind = 'slow_exit';
          brain.mistakeExitThrottle =
            difficulty === 'Easy' ? 0.84 : difficulty === 'Medium' ? 0.90 : mistakeCfg.slowExitThrottle;
          brain.mistakeSteerBias = 0;
        }
        if (brain.actionTag !== 'SHORTCUT') {
          brain.actionTag = 'SLIP';
        }
      }
    }
  }

  // 6. Stuck / Wall-Pin Recovery
  if (brain.reverseRecoveryTimer > 0) {
    brain.reverseRecoveryTimer = Math.max(0, brain.reverseRecoveryTimer - rawFixedDt);
  } else if (absSpeed < 3.6 && ai.airHeight <= 0.1) {
    brain.stuckTimer += rawFixedDt;
    if (brain.stuckTimer > 0.95) {
      brain.reverseRecoveryTimer = 0.55;
      brain.stuckTimer = 0;
    }
  } else {
    brain.stuckTimer = Math.max(0, brain.stuckTimer - rawFixedDt * 2);
  }

  const steerMistake =
    brain.mistakeTimer > 0 && brain.mistakeKind === 'late_brake' ? brain.mistakeSteerBias : 0;
  let steerGain = THREE.MathUtils.clamp(angleDiff * 3.35 + steerMistake, -1, 1);
  ai.steerAngle = THREE.MathUtils.damp(ai.steerAngle, steerGain * 0.50, 26, rawFixedDt);

  const lateBrakeBias =
    brain.mistakeTimer > 0 && brain.mistakeKind === 'late_brake' ? 1.12 : 1.0;
  const safeCornerMs = computeAiCornerSafeSpeedMs(
    minFutureRadius,
    horizonBrakeCapMs,
    gripBudget,
    angleDiff,
    traits.brakeBias * lateBrakeBias * (1 + (dynScale.cornerAggressionScale - 1) * 0.45),
  );
  const shortcutEntryCapMs = aimingShortcut ? 54 : 999;

  const nosTopCapMs =
    difficulty === 'Easy'
      ? Math.max(hardTopCapMs, playerTopSpeedMs * 0.96)
      : playerTopSpeedMs *
        (difficulty === 'Expert' ? 1.30 : difficulty === 'Hard' ? 1.24 : 1.04);
  const driftBoostActive = brain.driftBoostTimer > 0;
  const nosHeadroomMs = Math.min(
    nosActive
      ? baseMaxMs * (isHighDifficulty ? 1.24 : 1.15)
      : driftBoostActive
        ? baseMaxMs * 1.12
        : baseMaxMs,
    nosActive || driftBoostActive ? nosTopCapMs : hardTopCapMs,
  );
  const targetSpeedMs = Math.min(nosHeadroomMs, safeCornerMs, shortcutEntryCapMs);
  brain.targetSpeedMs = targetSpeedMs;

  const speedErr = targetSpeedMs - ai.forwardSpeed;
  let throttleInput = true;
  let brakeInput = false;
  let throttleAxis = 1.0;
  let brakeAxis = 0.0;

  const needTurnRotationBrake = Math.abs(angleDiff) > 0.72 && absSpeed > 28;
  // Trail-brake ONLY near/above the corner speed limit so corner exits hammer full throttle immediately
  const wantTrailBrake =
    !aimingShortcut &&
    curvatureNear > 0.16 &&
    Math.abs(angleDiff) > 0.24 &&
    absSpeed > 26 &&
    speedErr < 0.8;
  if (brain.reverseRecoveryTimer > 0) {
    throttleInput = false;
    brakeInput = true;
    brakeAxis = 0.95;
    const wallSide =
      inShortcut && scHit
        ? Math.abs(scHit.lateral) > scHit.shortcut.halfWidth * 0.42
          ? Math.sign(scHit.lateral)
          : 0
        : Math.abs(info.lateralOffset) > track.roadHalfWidth * 0.55
          ? Math.sign(info.lateralOffset)
          : 0;
    steerGain =
      wallSide !== 0
        ? ai.forwardSpeed < -0.2
          ? -wallSide
          : wallSide
        : -Math.sign(angleDiff || 1);
    ai.steerAngle = steerGain * 0.50;
    brain.actionTag = 'RECOVER';
  } else if (speedErr < -3.0 || (needTurnRotationBrake && speedErr < 1.2)) {
    throttleInput = false;
    brakeInput = true;
    brakeAxis = THREE.MathUtils.clamp(
      Math.max((-speedErr - 2.0) / 9.0, needTurnRotationBrake ? 0.70 : 0.46),
      0.40,
      1.0,
    );
    if (brain.actionTag !== 'SHORTCUT') {
      brain.actionTag = 'BRAKE';
    }
  } else if (wantTrailBrake) {
    throttleInput = false;
    brakeInput = true;
    brakeAxis = THREE.MathUtils.clamp(0.24 + curvatureNear * 0.34, 0.22, 0.44);
  } else if (speedErr < -1.0) {
    throttleInput = false;
    brakeInput = false;
  } else {
    throttleInput = true;
    const baseThrottle = THREE.MathUtils.clamp(speedErr / 1.0 + 1.06, 0.94, 1.0);
    throttleAxis = baseThrottle * (brain.mistakeTimer > 0 ? brain.mistakeExitThrottle : 1.0);
  }
  const handbrakeInput =
    difficulty !== 'Easy' &&
    !inShortcut &&
    brain.reverseRecoveryTimer <= 0 &&
    Math.abs(angleDiff) > 0.54 &&
    absSpeed > 28 &&
    curvatureNear > 0.22;

  brain.braking = brakeInput || handbrakeInput;
  brain.nosActive = nosActive;

  // Allow AI NOS, drift-exit & drafting surges to battle hard against human NOS without artificial ceiling starvation
  const maxForwardMs = Math.min(
    nosActive
      ? baseMaxMs * (isHighDifficulty ? 1.24 : 1.15)
      : driftBoostActive
        ? baseMaxMs * 1.12
        : drafting
          ? baseMaxMs * 1.08
          : baseMaxMs,
    nosActive || driftBoostActive ? nosTopCapMs : hardTopCapMs,
  );

  const effectiveAccelStat =
    difficulty === 'Easy'
      ? Math.min(100, Math.min(stats.accel, playerStats.accel * 0.92) * 0.90 * aiSettings.pace)
      : difficulty === 'Medium'
        ? Math.min(100, Math.min(stats.accel, playerStats.accel * 1.02) * 0.97 * aiSettings.pace)
        : Math.min(
            100,
            Math.max(stats.accel, playerStats.accel * (difficulty === 'Hard' ? 1.08 : 1.12)) *
              (1.0 + baseTargetPace * 0.16) *
              aiSettings.pace,
          );
  const effectiveHandlingStat =
    difficulty === 'Easy'
      ? Math.min(
          100,
          Math.min(stats.handling, playerStats.handling * 0.96) *
            profile.cornerConfidence *
            (1 + (dynScale.cornerAggressionScale - 1) * 0.25),
        )
      : difficulty === 'Medium'
        ? Math.min(
            100,
            Math.min(stats.handling, playerStats.handling * 1.03) *
              profile.cornerConfidence *
              (1 + (dynScale.cornerAggressionScale - 1) * 0.30),
          )
        : Math.min(
            100,
            Math.max(stats.handling, playerStats.handling) *
              profile.cornerConfidence *
              (1 + (dynScale.cornerAggressionScale - 1) * 0.35),
          );

  const sIn = brain.stepIn;
  sIn.dt = dt;
  sIn.rawDt = rawFixedDt;
  sIn.forwardSpeed = ai.forwardSpeed;
  sIn.lateralSpeed = ai.lateralSpeed;
  sIn.steerAngle = ai.steerAngle;
  sIn.rawSteerInput = steerGain;
  sIn.throttleInput = throttleInput;
  sIn.brakeInput = brakeInput;
  sIn.handbrakeInput = handbrakeInput;
  sIn.throttleAxis = throttleAxis;
  sIn.brakeAxis = brakeAxis;
  sIn.nosActive = nosActive;
  sIn.driftBoostActive = driftBoostActive;
  sIn.drafting = drafting;
  sIn.airborne = ai.airHeight > 0.12;
  sIn.spikedTimer = ai.copSlowdownTimer > 0 ? 1 : 0;
  sIn.isSpeedbreaker = false;
  sIn.baseMaxMs = baseMaxMs;
  sIn.maxForwardMs = maxForwardMs;
  sIn.accelStat = effectiveAccelStat;
  sIn.handlingStat = effectiveHandlingStat;
  sIn.bodyStyle = ai.spec.bodyStyle;
  sIn.upcomingTurnSeverity = THREE.MathUtils.clamp(curvatureNear * 2.4, 0, 1);
  sIn.lateralOffset = info.lateralOffset;
  sIn.roadHalfWidth = track.roadHalfWidth;
  sIn.inShortcut = inShortcut;
  sIn.shortcutLateral = scHit ? scHit.lateral : 0;
  sIn.shortcutHalfWidth = scHit ? scHit.shortcut.halfWidth : 7;
  sIn.environment = environment;
  sIn.trackId = track.id;
  sIn.roadWetness = roadWetness;
  sIn.slopePitch = ai.slopePitch ?? info.slopePitch;
  sIn.bankAngle = ai.bankRoll ?? info.bankAngle;
  sIn.landingVelMps = ai.lastLandingVelMps ?? 0;
  ai.lastLandingVelMps = 0;
  sIn.wheelRadiusM = ai.spec.dimensions.wheelRadius;
  sIn.tuning = tuning;
  sIn.assists = assists;

  stepVehiclePhysics(brain.dyn, sIn, brain.stepOut);

  const sOut = brain.stepOut;
  ai.forwardSpeed = sOut.forwardSpeed;
  ai.lateralSpeed = sOut.lateralSpeed;
  ai.heading += sOut.yawRate * dt;
  brain.heaveOffset = sOut.heaveOffset;
  brain.wheelspinIntensity = sOut.wheelspinIntensity;

  const wasDrifting = brain.isDrifting;
  const aiDriftSlip = ai.airHeight > 0.12 ? 0 : Math.min(1, Math.abs(ai.lateralSpeed) / 7.8);
  brain.isDrifting = ai.airHeight <= 0.12 && aiDriftSlip > 0.15 && Math.abs(ai.forwardSpeed) > 15;
  if (brain.isDrifting) {
    brain.driftHoldSec += rawFixedDt;
    brain.nitrous = Math.min(100, brain.nitrous + rawFixedDt * 15 * aiDriftSlip);
  } else {
    if (wasDrifting && brain.driftHoldSec >= 0.25 && ai.forwardSpeed > 15 && throttleInput) {
      brain.driftBoostTimer = 1.15;
      ai.forwardSpeed = Math.min(maxForwardMs, ai.forwardSpeed + (isHighDifficulty ? 5.6 : 4.2));
    }
    brain.driftHoldSec = 0;
  }

  ai.pitch = THREE.MathUtils.damp(ai.pitch, sOut.targetPitch, 11, rawFixedDt);
  ai.roll = THREE.MathUtils.damp(ai.roll, sOut.targetRoll, 11, rawFixedDt);
}
