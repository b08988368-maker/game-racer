import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { EA_TRAX_PLAYLIST } from '../audio/musicEngine';
import {
  clampAudioValue,
  MAX_CONCURRENT_SFX_VOICES,
  SFX_COOLDOWN_MS,
  shouldTriggerCooldown,
  stepMusicLookaheadWindow,
} from '../audio/audioSafety';
import {
  AI_PERSONALITY_TRAITS,
  AI_TUNING_CONFIG,
  clampSkillForDifficulty,
  computeDynamicAiScaling,
  computeRaceProgressNormalized,
  computeRubberBandTargetMultiplier,
  computeTargetPaceFromSkill,
  computeUpdatedAdaptiveSkill,
  DEFAULT_AI_SETTINGS,
  DIFFICULTY_AI_PROFILES,
  stepPlayerPerformanceScore,
} from '../config/aiConfig';
import {
  AIR_GRAVITY_MPS2,
  computeBrakeFrictionFactor,
  FIXED_PHYSICS_DT,
  HANDLING_PRESETS,
  mapUnifiedDrivingIntent,
  MAX_FRAME_DELTA_SEC,
  MAX_PHYSICS_SUBSTEPS,
  SURFACE_MODIFIERS,
  SurfaceType,
} from '../config/physicsConfig';
import {
  CHOPPER_SWEEP_LOCK_WINDOW_SEC,
  CHOPPER_SWEEP_PERIOD_SEC,
  HEAT_POLICE_SPECS,
  MAX_ACTIVE_POLICE_UNITS,
  POLICE_COOLDOWN_EVADE_BASE_RATE,
  POLICE_LOS_BREAK_GRACE_SEC,
  RAM_BAR_SPEED_RETENTION,
  RAM_BAR_TAKEDOWN_MULT,
} from '../config/policeConfig';
import {
  CAMERA_MODE_ORDER,
  CAMERA_MODE_SPECS,
  FPS_MODE_SPECS,
  getDefaultDriverSettings,
  getNextCameraMode,
  GRAPHICS_QUALITY_PRESETS,
  normalizeCameraMode,
  normalizeFpsMode,
} from '../config/settingsConfig';
import {
  createFramePacerState,
  getAdaptivePerfThresholdMs,
  getPhysicsFrameBudget,
  resetFramePacer,
  stepFramePacer,
} from './framePacing';
import { NitrousTrailCore } from './nitrousTrail';
import {
  evaluateWeatherAndTime,
  formatClockAndPhase,
  getInitialTimePhaseForEnv,
  WeatherSnapshot,
} from '../config/weatherConfig';
import type { GarageCarConfig } from '../types/game';
import {
  BLACKLIST_RIVALS,
  CARS,
  computeEffectiveStats,
  getDefaultCarConfig,
  getDefaultCareerProfile,
  getMissionsForTier,
  getPartUpgradeCost,
  isTierBossUnlocked,
  MAX_UPGRADE_LEVEL,
  NFS_MISSIONS,
  normalizeCarConfig,
  resolveMissionRaceMode,
  TOTAL_BLACKLIST_RANKS,
  TRACKS,
} from '../data/gameData';
import {
  AiRacerView,
  AiTrafficObstacle,
  buildFairAiConfig,
  computeAiCornerSafeSpeedMs,
  createAiBrainState,
  stepAiRacerPhysics,
} from './aiDriver';
import {
  buildTrack,
  BuiltTrack,
  computeTrackSampledCorridors,
  getControlPoints,
  getTrackRoadHalfWidth,
} from './trackBuilder';
import { buildCarMesh, resolveCarUpgradeVisualStage } from './carBuilder';
import {
  applyImpactToDamageState,
  computeDamagePhysicsModifiers,
  computeDamageSummaryPercent,
  createVehicleDamageState,
  getPrimaryDamageWarning,
  repairDamageGradually,
  stepDamageThermalAndEffects,
} from './damageModel';
import {
  computeDriftCashBonus,
  createDriftChainState,
  getDriftMissionTargetScore,
  resolveDriftStyleRank,
  shredDriftChain,
  stepDriftChain,
} from './driftScoring';
import { buildGhostCarMesh } from './ghostAndRewind';
import { computeOutroDirective } from './outroDirector';
import {
  createVehicleDynamicsState,
  projectSurfaceAnglesToHeading,
  stepVehiclePhysics,
  VehicleStepInput,
  VehicleStepOutput,
} from './vehiclePhysics';
import {
  computeAirGravityScale,
  computeEffectiveCopTargetSpeedKmh,
  computeEscalatedHeatLevel,
  computeLandingJounceVel,
  computeRaceRewards,
  computeRampDeckHeight,
  computeRampLaunchVerticalVel,
  computeRedlineShiftZone,
  createMenuDynoState,
  createOvertakeTrackerState,
  createSectorSplitState,
  createSlipstreamSlingshotState,
  createStyleComboState,
  ENGINE_SOUND_PROFILES,
  evaluateCountdownLaunch,
  evaluateEmpJammerPulse,
  evaluateNosIgnitionSurge,
  evaluatePatrolPursuitTrigger,
  generateTrafficSpawnSlots,
  getDifficultyChallengeRules,
  isNightdriveOrHypePhonkTrack,
  isSampleInsideBarrierCutout,
  POLICE_PATROL_DETECT_RADIUS_M,
  POLICE_PATROL_SPEED_TRIGGER_KMH,
  resolveCarEngineProfile,
  resolveVehicleRampInteraction,
  selectNearestRearThreat,
  stepHitstopTimer,
  stepMenuDynoRun,
  stepOvertakeTracker,
  stepSectorSplit,
  stepSlipstreamSlingshot,
  stepStyleComboState,
} from './gameplayUpgrades';

function makeBaseStepInput(overrides: Partial<VehicleStepInput> = {}): VehicleStepInput {
  const preset = HANDLING_PRESETS.balanced;
  return {
    dt: FIXED_PHYSICS_DT,
    rawDt: FIXED_PHYSICS_DT,
    forwardSpeed: 40,
    lateralSpeed: 0,
    steerAngle: 0,
    rawSteerInput: 0,
    throttleInput: true,
    brakeInput: false,
    handbrakeInput: false,
    throttleAxis: 1,
    brakeAxis: 0,
    nosActive: false,
    driftBoostActive: false,
    drafting: false,
    airborne: false,
    spikedTimer: 0,
    isSpeedbreaker: false,
    baseMaxMs: 75,
    maxForwardMs: 75,
    accelStat: 72,
    handlingStat: 70,
    bodyStyle: 'coupe',
    upcomingTurnSeverity: 0,
    lateralOffset: 0,
    roadHalfWidth: 14,
    inShortcut: false,
    shortcutLateral: 0,
    shortcutHalfWidth: 7,
    environment: 'noon_clear',
    trackId: 'rockport_loop',
    roadWetness: 0,
    slopePitch: 0,
    bankAngle: 0,
    landingVelMps: 0,
    damageDragFactor: 0,
    alignmentPull: 0,
    wheelRadiusM: 0.35,
    tuning: preset.tuning,
    assists: preset.defaultAssists,
    ...overrides,
  };
}

function makeOutput(): VehicleStepOutput {
  return {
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
  };
}

test('Straight-line zero-steer stability produces zero lateral drift or yaw pull', () => {
  const dyn = createVehicleDynamicsState();
  const inp = makeBaseStepInput({ forwardSpeed: 55, lateralSpeed: 0, steerAngle: 0, rawSteerInput: 0 });
  const out = makeOutput();

  for (let i = 0; i < 120; i++) {
    stepVehiclePhysics(dyn, inp, out);
    inp.forwardSpeed = out.forwardSpeed;
    inp.lateralSpeed = out.lateralSpeed;
  }

  assert.equal(out.yawRate, 0, 'yawRate should stay strictly 0 with zero steer input');
  assert.equal(out.lateralSpeed, 0, 'lateralSpeed should stay strictly 0 on flat straight road');
  assert.ok(out.forwardSpeed > 55, 'car should accelerate cleanly down the straight');
});

test('Slope pitch gravity accelerates downhill and resists uphill', () => {
  const dynFlat = createVehicleDynamicsState();
  const dynDown = createVehicleDynamicsState();
  const dynUp = createVehicleDynamicsState();

  const outFlat = makeOutput();
  const outDown = makeOutput();
  const outUp = makeOutput();

  const inFlat = makeBaseStepInput({ forwardSpeed: 30, throttleInput: false, slopePitch: 0 });
  const inDown = makeBaseStepInput({ forwardSpeed: 30, throttleInput: false, slopePitch: -0.18 });
  const inUp = makeBaseStepInput({ forwardSpeed: 30, throttleInput: false, slopePitch: 0.18 });

  for (let i = 0; i < 60; i++) {
    stepVehiclePhysics(dynFlat, inFlat, outFlat);
    inFlat.forwardSpeed = outFlat.forwardSpeed;

    stepVehiclePhysics(dynDown, inDown, outDown);
    inDown.forwardSpeed = outDown.forwardSpeed;

    stepVehiclePhysics(dynUp, inUp, outUp);
    inUp.forwardSpeed = outUp.forwardSpeed;
  }

  assert.ok(outDown.forwardSpeed > outFlat.forwardSpeed, 'downhill coasting must preserve/gain speed vs flat');
  assert.ok(outFlat.forwardSpeed > outUp.forwardSpeed, 'uphill coasting must lose more speed than flat');
});

test('Banked road angle creates inward lateral support & Stage 5 upgrades beat Stage 1', () => {
  const dynBank = createVehicleDynamicsState();
  const outBank = makeOutput();
  const inBank = makeBaseStepInput({ forwardSpeed: 45, throttleInput: true, bankAngle: 0.16 });
  stepVehiclePhysics(dynBank, inBank, outBank);
  assert.ok(outBank.lateralSpeed < 0, 'positive bankAngle (+right higher) should pull car toward -right');

  assert.equal(MAX_UPGRADE_LEVEL, 5, 'Max upgrade stage must be 5');
  const cobalt = CARS[0];
  const stage1 = getDefaultCarConfig(cobalt.id);
  const stage5 = {
    ...stage1,
    engineLevel: MAX_UPGRADE_LEVEL,
    turboLevel: MAX_UPGRADE_LEVEL,
    nitrousLevel: MAX_UPGRADE_LEVEL,
    tiresLevel: MAX_UPGRADE_LEVEL,
  };
  const s1Stats = computeEffectiveStats(cobalt, stage1);
  const s5Stats = computeEffectiveStats(cobalt, stage5);

  assert.ok(s5Stats.topSpeedKmh >= s1Stats.topSpeedKmh + 80, 'Stage 5 car should gain substantial top speed');
  assert.ok(s5Stats.accel > s1Stats.accel, 'Stage 5 car should gain strong acceleration');
});

test('buildFairAiConfig scales competitively with player Stage 1-5 upgrades while keeping rubber-banding bounded', () => {
  const cobalt = CARS[0];
  const stage5Player = {
    ...getDefaultCarConfig(cobalt.id),
    engineLevel: MAX_UPGRADE_LEVEL,
    turboLevel: MAX_UPGRADE_LEVEL,
    nitrousLevel: MAX_UPGRADE_LEVEL,
    tiresLevel: MAX_UPGRADE_LEVEL,
  };
  const stage1Player = getDefaultCarConfig(cobalt.id);

  const aiVsStage5 = buildFairAiConfig(cobalt, stage5Player, 'Medium', 1, false, 0);
  const aiVsStage1 = buildFairAiConfig(cobalt, stage1Player, 'Medium', 1, false, 0);

  assert.ok(
    aiVsStage5.engineLevel > aiVsStage1.engineLevel,
    `AI vs Stage 5 (${aiVsStage5.engineLevel}) must scale competitively higher than vs Stage 1 (${aiVsStage1.engineLevel})`,
  );
  assert.ok(aiVsStage5.engineLevel <= MAX_UPGRADE_LEVEL, 'AI engine level must remain clamped within MAX_UPGRADE_LEVEL');
  assert.ok(aiVsStage1.tiresLevel >= 1 && aiVsStage1.tiresLevel <= 2, 'Medium AI vs Stage 1 matches Stage 1-2 tire grip fairly');
  assert.ok(
    AI_TUNING_CONFIG.MAX_GAP_METERS >= 100 && AI_TUNING_CONFIG.MAX_GAP_METERS <= 200,
    `MAX_GAP_METERS must stay between 100 and 200m (got ${AI_TUNING_CONFIG.MAX_GAP_METERS})`,
  );
  assert.ok(
    AI_TUNING_CONFIG.MAX_TOP_SPEED_OVER_PLAYER_RATIO >= 1.03 &&
      AI_TUNING_CONFIG.MAX_TOP_SPEED_OVER_PLAYER_RATIO <= 1.05,
    'Hard top-speed cap must stay within 3-5% over player car top speed',
  );
  assert.ok(
    DIFFICULTY_AI_PROFILES.Easy.cornerConfidence < DIFFICULTY_AI_PROFILES.Medium.cornerConfidence &&
      DIFFICULTY_AI_PROFILES.Medium.cornerConfidence < DIFFICULTY_AI_PROFILES.Hard.cornerConfidence,
  );
});

test('15-rank Blacklist progression, 28 cars, 80 missions, and endurance maxDamagePercent gates work accurately', () => {
  assert.equal(TOTAL_BLACKLIST_RANKS, 15);
  assert.equal(BLACKLIST_RIVALS.length, 15);
  assert.equal(CARS.length, 28);
  assert.equal(CARS.filter((c) => c.bossOnly).length, 15);
  assert.equal(CARS.filter((c) => !c.bossOnly).length, 13);
  assert.equal(NFS_MISSIONS.length, 80);

  const tier8 = getMissionsForTier(8);
  const tier1 = getMissionsForTier(1);
  assert.equal(tier8.length, 6);
  assert.equal(tier1.length, 6);

  const cleanStorm = tier8.find((m) => m.id === 'm_8_6');
  const finalGauntlet = tier1.find((m) => m.id === 'm_1_6');
  assert.equal(cleanStorm?.maxDamagePercent, 30);
  assert.equal(finalGauntlet?.maxDamagePercent, 20);

  const rival15 = BLACKLIST_RIVALS.find((r) => r.rank === 15)!;
  const profile = getDefaultCareerProfile();
  const initialGate = isTierBossUnlocked(rival15, profile);
  assert.equal(initialGate.unlocked, false);
  assert.equal(initialGate.rankReached, true);
  assert.equal(initialGate.missionsTotal, 5);

  const clearedProfile = {
    ...profile,
    totalBounty: rival15.requiredBounty,
    copsTakedowns: rival15.requiredTakedowns,
    completedMissionIds: getMissionsForTier(15).map((m) => m.id),
  };
  const clearedGate = isTierBossUnlocked(rival15, clearedProfile);
  assert.equal(clearedGate.unlocked, true);

  const rival10 = BLACKLIST_RIVALS.find((r) => r.rank === 10)!;
  const rank10Blocked = isTierBossUnlocked(rival10, {
    ...profile,
    totalBounty: rival10.requiredBounty,
    copsTakedowns: rival10.requiredTakedowns,
    completedMissionIds: getMissionsForTier(10).map((m) => m.id),
  });
  assert.equal(rank10Blocked.rankReached, false);
  assert.equal(rank10Blocked.unlocked, false);
});

test('AI corner speed stays fast through moderate sweepers without lane-change double-braking', () => {
  const gripBudget = 21.8 * 1.14 * 1.09 * 1.05; // ~28.4 m/s^2
  const sweeperSpeedMs = computeAiCornerSafeSpeedMs(140, 999, gripBudget, 0.18, 1.0);
  assert.ok(sweeperSpeedMs > 60, `Expected sweeper speed > 60 m/s (216 km/h), got ${sweeperSpeedMs.toFixed(1)}`);

  const laneChangeSpeedMs = computeAiCornerSafeSpeedMs(140, 999, gripBudget, 0.28, 1.0);
  assert.equal(laneChangeSpeedMs, sweeperSpeedMs, 'Moderate lane-change steering must not trigger double-braking');

  const tightHairpinMs = computeAiCornerSafeSpeedMs(28, 999, gripBudget, 0.52, 1.0);
  assert.ok(tightHairpinMs < 30 && tightHairpinMs > 20, `Tight hairpin speed should stay realistic (${tightHairpinMs.toFixed(1)} m/s)`);
});

test('Counter-steering actively hooks up and damps lateral slide faster than drifting passively', () => {
  const dynPassive = createVehicleDynamicsState();
  const dynCounter = createVehicleDynamicsState();
  const outPassive = makeOutput();
  const outCounter = makeOutput();

  const inPassive = makeBaseStepInput({ forwardSpeed: 48, lateralSpeed: 8.5, rawSteerInput: 0.4, steerAngle: 0.16 });
  const inCounter = makeBaseStepInput({ forwardSpeed: 48, lateralSpeed: 8.5, rawSteerInput: -0.6, steerAngle: -0.22 });

  for (let i = 0; i < 12; i++) {
    stepVehiclePhysics(dynPassive, inPassive, outPassive);
    inPassive.forwardSpeed = outPassive.forwardSpeed;
    inPassive.lateralSpeed = outPassive.lateralSpeed;

    stepVehiclePhysics(dynCounter, inCounter, outCounter);
    inCounter.forwardSpeed = outCounter.forwardSpeed;
    inCounter.lateralSpeed = outCounter.lateralSpeed;
  }

  assert.ok(
    Math.abs(outCounter.lateralSpeed) < Math.abs(outPassive.lateralSpeed),
    'Counter-steering must recover lateral slip noticeably faster than steering into the slide',
  );
});

test('Grounded gravity and high-speed front understeer saturation enforce realistic cornering', () => {
  assert.ok(AIR_GRAVITY_MPS2 >= 50, `Expected high grounded gravity >= 50 m/s^2, got ${AIR_GRAVITY_MPS2}`);

  const dynFast = createVehicleDynamicsState();
  const dynTrail = createVehicleDynamicsState();
  const outFast = makeOutput();
  const outTrail = makeOutput();

  const inFast = makeBaseStepInput({
    forwardSpeed: 74,
    throttleInput: true,
    brakeInput: false,
    rawSteerInput: 1.0,
    steerAngle: 0.42,
  });
  const inTrail = makeBaseStepInput({
    forwardSpeed: 38,
    throttleInput: false,
    brakeInput: true,
    rawSteerInput: 0.85,
    steerAngle: 0.36,
  });

  for (let i = 0; i < 20; i++) {
    stepVehiclePhysics(dynFast, inFast, outFast);
    inFast.forwardSpeed = outFast.forwardSpeed;
    inFast.lateralSpeed = outFast.lateralSpeed;

    stepVehiclePhysics(dynTrail, inTrail, outTrail);
    inTrail.forwardSpeed = outTrail.forwardSpeed;
    inTrail.lateralSpeed = outTrail.lateralSpeed;
  }

  assert.ok(
    Math.abs(outTrail.yawRate) > Math.abs(outFast.yawRate) * 1.15,
    `Trail-braked corner entry (${outTrail.yawRate.toFixed(2)}) must bite harder than overloaded 265 km/h full-lock understeer (${outFast.yawRate.toFixed(2)})`,
  );
});

test('Only 2 tracks are wide high-speed circuits and all 10 tracks have clean upper/lower decks without bay submergence', () => {
  const wideTracks = TRACKS.filter((t) => getTrackRoadHalfWidth(t.id) >= 13.0);
  assert.equal(wideTracks.length, 2, 'Exactly 2 tracks must remain wide fast circuits');
  assert.deepEqual(
    wideTracks.map((t) => t.id).sort(),
    ['gray_point_bay', 'hwy99_speedway'],
  );

  for (const trk of TRACKS) {
    const pts = getControlPoints(trk.id);
    const curve = new THREE.CatmullRomCurve3(pts, true, 'catmullrom', 0.48);
    const spaced = curve.getSpacedPoints(720);

    let minY = Infinity;
    let maxY = -Infinity;
    let minZ = Infinity;
    let minX = Infinity;
    let maxX = -Infinity;

    for (const p of spaced) {
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
      if (p.z < minZ) minZ = p.z;
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
    }

    assert.ok(maxY - minY >= 19, `${trk.id} must have >= 19m elevation swing (got ${(maxY - minY).toFixed(1)}m)`);

    // Check any multi-level crossing has >= 15m vertical clearance
    let maxDeckSeparation = 0;
    for (let i = 0; i < 720; i++) {
      const a = spaced[i];
      for (let j = i + 40; j < 720 - 40; j++) {
        const b = spaced[j];
        const horizDist = Math.hypot(a.x - b.x, a.z - b.z);
        if (horizDist < 12) {
          const dy = Math.abs(a.y - b.y);
          assert.ok(
            dy >= 15,
            `${trk.id} has an unsafe co-planar crossing (horiz=${horizDist.toFixed(1)}m, dy=${dy.toFixed(1)}m at samples ${i}/${j})`,
          );
          if (dy > maxDeckSeparation) maxDeckSeparation = dy;
        }
      }
    }
    assert.ok(
      maxDeckSeparation >= 15,
      `${trk.id} must feature an overlapping upper/lower bridge deck (got ${maxDeckSeparation.toFixed(1)}m)`,
    );

    // Harbor bay tracks must stay cleanly above ocean level (-2.8m) in bay water region
    const hasHarborBay = trk.id === 'rockport_loop' || trk.id === 'camden_coast' || trk.id === 'gray_point_bay';
    if (hasHarborBay) {
      for (const p of spaced) {
        if (p.z < minZ + 380 && p.x > minX - 100 && p.x < maxX + 180) {
          assert.ok(
            p.y >= 1.5,
            `${trk.id} bay road sample at z=${p.z.toFixed(1)} dipped too close to water (y=${p.y.toFixed(2)})`,
          );
        }
      }
    }
  }
});

test('Soundtrack and track music labels contain zero NEFFEX tracks', () => {
  assert.ok(EA_TRAX_PLAYLIST.length >= 10, 'Expected full non-NEFFEX racing soundtrack');
  for (const song of EA_TRAX_PLAYLIST) {
    assert.ok(!/neffex/i.test(song.title), `Unexpected NEFFEX title: ${song.title}`);
    assert.ok(!/neffex/i.test(song.artist), `Unexpected NEFFEX artist: ${song.artist}`);
    assert.ok(!/^nf_/i.test(song.id), `Unexpected NEFFEX track id: ${song.id}`);
  }
  for (const trk of TRACKS) {
    assert.ok(
      !/neffex/i.test(trk.musicTrackName),
      `Track ${trk.id} still references NEFFEX (${trk.musicTrackName})`,
    );
  }
});

test('All 10 tracks keep shortcut roadways cleanly separated from main lanes without merging', () => {
  let totalShortcuts = 0;
  for (const trk of TRACKS) {
    const corridor = computeTrackSampledCorridors(trk.id);
    if (trk.id !== 'hwy99_speedway') {
      assert.ok(corridor.shortcuts.length >= 1, `${trk.id} must define at least 1 shortcut`);
    }
    totalShortcuts += corridor.shortcuts.length;

    for (const sc of corridor.shortcuts) {
      const sEntry = corridor.samples[sc.entryCutStartIdx];
      const sExit = corridor.samples[sc.exitCutEndIdx];

      const entryLat = sc.entryPos.clone().sub(sEntry.point).dot(sEntry.right) * sc.def.side;
      const exitLat = sc.exitPos.clone().sub(sExit.point).dot(sExit.right) * sc.def.side;
      assert.ok(
        entryLat - sc.scHalfW >= corridor.roadHalfWidth - 1.0,
        `${trk.id} (${sc.def.label}) entry mouth overlaps main lane (inner edge at ${(entryLat - sc.scHalfW).toFixed(2)} vs roadHalfWidth ${corridor.roadHalfWidth})`,
      );
      assert.ok(
        exitLat - sc.scHalfW >= corridor.roadHalfWidth - 1.0,
        `${trk.id} (${sc.def.label}) exit mouth overlaps main lane (inner edge at ${(exitLat - sc.scHalfW).toFixed(2)} vs roadHalfWidth ${corridor.roadHalfWidth})`,
      );

      // Interior shortcut points (j = 7..scSegs-7) must stay well clear of co-planar main track barriers
      const minAllowedDist = corridor.barrierHalfWidth + sc.scHalfW + 1.5;
      for (let j = 7; j <= sc.scSegs - 7; j++) {
        const pt = sc.scPts[j];
        let minHorizDist = Infinity;
        for (const tp of corridor.samples) {
          if (Math.abs(pt.y - tp.point.y) >= 13.5) continue;
          const d = Math.hypot(pt.x - tp.point.x, pt.z - tp.point.z);
          if (d < minHorizDist) minHorizDist = d;
        }
        assert.ok(
          minHorizDist >= minAllowedDist,
          `${trk.id} (${sc.def.label}) sample j=${j} merged toward main lane (dist=${minHorizDist.toFixed(2)}m < ${minAllowedDist.toFixed(2)}m)`,
        );
      }
    }
  }
  assert.ok(totalShortcuts >= 9, `Expected >= 9 total shortcuts across tracks, got ${totalShortcuts}`);
});

test('Easy mode AI stays closely competitive and surges to close trailing gaps without fading', () => {
  const trkId = 'rockport_loop';
  const corridor = computeTrackSampledCorridors(trkId);
  const samples = corridor.samples;
  let totalLength = 0;
  for (let i = 0; i < samples.length; i++) {
    const next = samples[(i + 1) % samples.length];
    totalLength += samples[i].point.distanceTo(next.point);
  }

  const fakeTrack = {
    id: trkId,
    samples,
    totalLength,
    roadHalfWidth: corridor.roadHalfWidth,
    barrierHalfWidth: corridor.barrierHalfWidth,
    shortcuts: [],
    queryShortcut: () => null,
    getClosestTrackInfo: (x: number, z: number, hintIdx?: number, hintY?: number) => {
      const idx = hintIdx ?? 0;
      const s = samples[idx % samples.length];
      const dx = x - s.point.x;
      const dz = z - s.point.z;
      const lat = dx * s.right.x + dz * s.right.z;
      const elevY =
        hintY !== undefined && Math.abs(hintY - s.point.y) < 12
          ? s.point.y + lat * Math.sin(s.bankAngle)
          : s.point.y + lat * Math.sin(s.bankAngle);
      return {
        sample: s,
        lateralOffset: lat,
        elevationY: elevY,
        slopePitch: s.slopePitch,
        bankAngle: s.bankAngle,
        forwardAngle: Math.atan2(-s.tangent.x, -s.tangent.z),
      };
    },
  } as unknown as BuiltTrack;

  const spec = CARS[12]; // upper-tier street machine
  const playerStage5 = {
    ...getDefaultCarConfig(spec.id),
    engineLevel: MAX_UPGRADE_LEVEL,
    turboLevel: MAX_UPGRADE_LEVEL,
    nitrousLevel: MAX_UPGRADE_LEVEL,
    tiresLevel: MAX_UPGRADE_LEVEL,
  };
  const preset = HANDLING_PRESETS.balanced;
  const brain = createAiBrainState(
    0,
    spec,
    playerStage5,
    'Easy',
    0,
    false,
    0,
    preset.tuning,
    preset.defaultAssists,
    'noon_clear',
    trkId,
  );
  assert.ok(brain.simConfig.engineLevel >= 4, `Easy AI vs Stage 5 must stay Stage 4+, got ${brain.simConfig.engineLevel}`);

  const s0 = samples[0];
  const aiRacer: AiRacerView = {
    id: 'ai_0',
    name: 'Test Rival',
    isPlayer: false,
    spec,
    pos: s0.point.clone(),
    heading: Math.atan2(-s0.tangent.x, -s0.tangent.z),
    forwardSpeed: 42,
    lateralSpeed: 0,
    steerAngle: 0,
    pitch: 0,
    roll: 0,
    airHeight: 0,
    trackIdx: 0,
    totalProgress: 0.25,
    laneTarget: 0,
    aiSkill: 1.0,
    activeShortcutId: null,
    copSlowdownTimer: 0,
    finished: false,
    knockedOut: false,
    busted: false,
  };
  const playerAhead: AiRacerView = {
    ...aiRacer,
    id: 'player',
    isPlayer: true,
    totalProgress: 0.33, // ~400m ahead
  };

  for (let step = 0; step < 60; step++) {
    stepAiRacerPhysics(
      aiRacer,
      brain,
      fakeTrack,
      playerAhead,
      [playerAhead, aiRacer],
      [],
      [],
      'Easy',
      DEFAULT_AI_SETTINGS,
      preset.tuning,
      preset.defaultAssists,
      'noon_clear',
      FIXED_PHYSICS_DT,
      FIXED_PHYSICS_DT,
      0,
      [],
      playerStage5,
    );
  }

  assert.ok(
    brain.rubberMult > 1.03 && brain.rubberMult <= 1 + AI_TUNING_CONFIG.RUBBER_STRENGTH.Easy + 0.005,
    `Expected smooth Easy rubber-band catchup between 1.03 and ${(1 + AI_TUNING_CONFIG.RUBBER_STRENGTH.Easy).toFixed(2)}, got ${brain.rubberMult.toFixed(3)}`,
  );
  assert.ok(brain.targetSpeedMs > 55, `Expected Easy AI to maintain fast pursuit target speed, got ${brain.targetSpeedMs.toFixed(1)} m/s`);
  const playerMaxMs = computeEffectiveStats(spec, playerStage5).topSpeedKmh / 3.6;
  assert.ok(
    brain.stepIn.maxForwardMs <= playerMaxMs * AI_TUNING_CONFIG.MAX_TOP_SPEED_OVER_PLAYER_RATIO + 0.01,
    `AI maxForwardMs (${brain.stepIn.maxForwardMs.toFixed(2)}) must obey hard cap <= ${(playerMaxMs * AI_TUNING_CONFIG.MAX_TOP_SPEED_OVER_PLAYER_RATIO).toFixed(2)}`,
  );
});

function makeCorridorTestTrack(trkId: (typeof TRACKS)[number]['id']) {
  const corridor = computeTrackSampledCorridors(trkId);
  const samples = corridor.samples;
  let totalLength = 0;
  for (let i = 0; i < samples.length; i++) {
    totalLength += samples[i].point.distanceTo(samples[(i + 1) % samples.length].point);
  }
  const trackShortcuts = corridor.shortcuts.map((sc, idx) => ({
    id: idx,
    label: sc.def.label,
    startIdx: sc.startIdx,
    endIdx: sc.endIdx,
    entryCutStartIdx: sc.entryCutStartIdx,
    entryCutEndIdx: sc.entryCutEndIdx,
    exitCutStartIdx: sc.exitCutStartIdx,
    exitCutEndIdx: sc.exitCutEndIdx,
    innerStartFrac: sc.innerStartFrac,
    innerEndFrac: sc.innerEndFrac,
    side: sc.def.side,
    halfWidth: sc.scHalfW,
    points: sc.scPts,
    tangents: sc.scTangents,
    slopePitches: sc.scSlopePitches,
    entryPos: sc.entryPos,
    exitPos: sc.exitPos,
    planks: [],
    minimapPoints: [],
  }));
  const fakeTrack = {
    id: trkId,
    samples,
    totalLength,
    roadHalfWidth: corridor.roadHalfWidth,
    barrierHalfWidth: corridor.barrierHalfWidth,
    shortcuts: trackShortcuts,
    queryShortcut: () => null,
    getClosestTrackInfo: (x: number, z: number, hintIdx?: number) => {
      const idx = ((hintIdx ?? 0) % samples.length + samples.length) % samples.length;
      const s = samples[idx];
      const dx = x - s.point.x;
      const dz = z - s.point.z;
      const lat = dx * s.right.x + dz * s.right.z;
      const elevY = s.point.y + lat * Math.sin(s.bankAngle);
      return {
        sample: s,
        lateralOffset: lat,
        elevationY: elevY,
        slopePitch: s.slopePitch,
        bankAngle: s.bankAngle,
        distanceSq: dx * dx + dz * dz,
      };
    },
  } as unknown as BuiltTrack;
  return { corridor, fakeTrack };
}

test('All shortcuts and main tracks maintain strict same-side alignment, deck-to-deck clearance, and bridge headroom across all 10 circuits', () => {
  const SAMPLE_COUNT = 720;
  for (const trk of TRACKS) {
    const corridor = computeTrackSampledCorridors(trk.id);
    const n = corridor.samples.length;
    const bhw = corridor.barrierHalfWidth;

    // 1. Main track never overlaps itself co-planarly
    for (let i = 0; i < n; i++) {
      const a = corridor.samples[i].point;
      for (let j = i + 18; j < n; j++) {
        if (n - (j - i) < 18) continue;
        const b = corridor.samples[j].point;
        const dy = Math.abs(a.y - b.y);
        if (dy < 14.5) {
          const d = Math.hypot(a.x - b.x, a.z - b.z);
          assert.ok(
            d >= bhw * 2 + 5.2,
            `${trk.id} main road co-planar pinch between idx ${i} and ${j}: d=${d.toFixed(2)}m`,
          );
        }
      }
    }

    // 2. Shortcut invariants
    for (const sc of corridor.shortcuts) {
      assert.ok(sc.scHalfW >= 6.0, `${trk.id} (${sc.def.label}) scHalfW too narrow: ${sc.scHalfW}`);
      const entryCutSpan = (sc.entryCutEndIdx - sc.entryCutStartIdx + n) % n;
      const exitCutSpan = (sc.exitCutEndIdx - sc.exitCutStartIdx + n) % n;
      assert.ok(entryCutSpan >= 9, `${trk.id} (${sc.def.label}) entry cutout too narrow: ${entryCutSpan}`);
      assert.ok(exitCutSpan >= 9, `${trk.id} (${sc.def.label}) exit cutout too narrow: ${exitCutSpan}`);
      assert.ok(
        sc.innerStartFrac > 0.04 && sc.innerStartFrac < sc.innerEndFrac && sc.innerEndFrac < 0.96,
        `${trk.id} (${sc.def.label}) invalid inner wall frac ${sc.innerStartFrac.toFixed(2)}..${sc.innerEndFrac.toFixed(2)}`,
      );

      // Full deck-to-deck outer edge requirement: main deck outer (bhw + 2.4) + shortcut deck outer (scHalfW + 2.2) + 1.5m gap
      const minDeckClearDist = bhw + sc.scHalfW + 6.1;
      const fullSpan = (sc.exitCutEndIdx - sc.entryCutStartIdx + SAMPLE_COUNT) % SAMPLE_COUNT;

      for (let j = 1; j < sc.scSegs; j++) {
        const p = sc.scPts[j];
        // Paired track sample check: shortcut must stay strictly on sc.def.side of its paired main span
        const fIdx = (sc.entryCutStartIdx + (j / sc.scSegs) * fullSpan) % SAMPLE_COUNT;
        const i0 = Math.floor(fIdx) % SAMPLE_COUNT;
        const i1 = (i0 + 1) % SAMPLE_COUNT;
        const frac = fIdx - Math.floor(fIdx);
        const refPt = new THREE.Vector3().lerpVectors(corridor.samples[i0].point, corridor.samples[i1].point, frac);
        const refRight = new THREE.Vector3()
          .lerpVectors(corridor.samples[i0].right, corridor.samples[i1].right, frac)
          .normalize();
        const pairedLat = (p.x - refPt.x) * refRight.x + (p.z - refPt.z) * refRight.z;
        assert.ok(
          pairedLat * sc.def.side > corridor.roadHalfWidth,
          `${trk.id} (${sc.def.label}) j=${j} crossed toward wrong side: pairedLat=${pairedLat.toFixed(2)} (side=${sc.def.side})`,
        );

        if (j >= 7 && j <= sc.scSegs - 7) {
          for (let ti = 0; ti < n; ti++) {
            const tp = corridor.samples[ti].point;
            const d = Math.hypot(p.x - tp.x, p.z - tp.z);
            const dyAbs = Math.abs(p.y - tp.y);
            if (dyAbs < 15.0) {
              assert.ok(
                d >= minDeckClearDist,
                `${trk.id} (${sc.def.label}) j=${j} deck overlap with main idx=${ti}: d=${d.toFixed(2)} < req=${minDeckClearDist.toFixed(2)} (dy=${dyAbs.toFixed(2)})`,
              );
            }
            const dyOverhead = tp.y - p.y;
            if (dyOverhead > 2.0 && dyOverhead < 15.0) {
              assert.ok(
                d >= bhw + sc.scHalfW + 3.0,
                `${trk.id} (${sc.def.label}) j=${j} low overpass clearance idx=${ti}: dy=${dyOverhead.toFixed(2)}, d=${d.toFixed(2)}`,
              );
            }
          }
        }
      }
    }
  }
});

test('Easy AI stages inside asphalt before shortcut mouths, dodges curved-road traffic, and avoids false braking', () => {
  const trkId = 'rockport_loop';
  const { corridor, fakeTrack } = makeCorridorTestTrack(trkId);
  const samples = corridor.samples;
  const n = samples.length;
  const sc = fakeTrack.shortcuts[0];
  assert.ok(sc, 'Expected rockport_loop to have at least one shortcut');

  const spec = CARS[12];
  const playerStage5 = {
    ...getDefaultCarConfig(spec.id),
    engineLevel: MAX_UPGRADE_LEVEL,
    turboLevel: MAX_UPGRADE_LEVEL,
    nitrousLevel: MAX_UPGRADE_LEVEL,
    tiresLevel: MAX_UPGRADE_LEVEL,
  };
  const preset = HANDLING_PRESETS.balanced;
  // Index 0 gives 'aggressive' personality with high shortcutAffinity
  const brain = createAiBrainState(
    0,
    spec,
    playerStage5,
    'Easy',
    0,
    false,
    0,
    preset.tuning,
    preset.defaultAssists,
    'noon_clear',
    trkId,
  );

  const upstreamIdx = (sc.entryCutStartIdx - 12 + n) % n;
  const sUp = samples[upstreamIdx];
  const aiUpstream: AiRacerView = {
    id: 'ai_0',
    name: 'Test Rival',
    isPlayer: false,
    spec,
    pos: sUp.point.clone(),
    heading: Math.atan2(-sUp.tangent.x, -sUp.tangent.z),
    forwardSpeed: 48,
    lateralSpeed: 0,
    steerAngle: 0,
    pitch: 0,
    roll: 0,
    airHeight: 0,
    trackIdx: upstreamIdx,
    totalProgress: 0.2,
    laneTarget: 0,
    aiSkill: 1.0,
    activeShortcutId: null,
    copSlowdownTimer: 0,
    finished: false,
    knockedOut: false,
    busted: false,
  };
  const playerRef: AiRacerView = { ...aiUpstream, id: 'player', isPlayer: true, totalProgress: 0.21 };

  stepAiRacerPhysics(
    aiUpstream,
    brain,
    fakeTrack,
    playerRef,
    [playerRef, aiUpstream],
    [],
    [],
    'Easy',
    DEFAULT_AI_SETTINGS,
    preset.tuning,
    preset.defaultAssists,
    'noon_clear',
    FIXED_PHYSICS_DT,
    FIXED_PHYSICS_DT,
    0,
    [],
    playerStage5,
  );

  assert.ok(
    Math.abs(aiUpstream.laneTarget) <= fakeTrack.roadHalfWidth - 1.0,
    `Upstream AI must stay on asphalt inside roadHalfWidth (${fakeTrack.roadHalfWidth}), got laneTarget=${aiUpstream.laneTarget.toFixed(2)}`,
  );

  // Inside cutout span, AI commits cleanly into the mouth
  const cutMidIdx = (sc.entryCutStartIdx + 2) % n;
  const sCut = samples[cutMidIdx];
  aiUpstream.trackIdx = cutMidIdx;
  aiUpstream.pos.copy(sCut.point);
  aiUpstream.heading = Math.atan2(-sCut.tangent.x, -sCut.tangent.z);
  stepAiRacerPhysics(
    aiUpstream,
    brain,
    fakeTrack,
    playerRef,
    [playerRef, aiUpstream],
    [],
    [],
    'Easy',
    DEFAULT_AI_SETTINGS,
    preset.tuning,
    preset.defaultAssists,
    'noon_clear',
    FIXED_PHYSICS_DT,
    FIXED_PHYSICS_DT,
    0,
    [],
    playerStage5,
  );
  assert.equal(brain.actionTag, 'SHORTCUT');
  assert.ok(
    aiUpstream.laneTarget * sc.side > fakeTrack.roadHalfWidth,
    `AI inside cutout should commit into shortcut side (${sc.side}), got laneTarget=${aiUpstream.laneTarget.toFixed(2)}`,
  );

  // Curved-road obstacle avoidance: place traffic directly along track centerline 20m ahead
  const straightIdx = 420;
  const sStraight = samples[straightIdx];
  const sTraffic = samples[(straightIdx + 3) % n];
  const aiDodge: AiRacerView = {
    ...aiUpstream,
    trackIdx: straightIdx,
    pos: sStraight.point.clone(),
    heading: Math.atan2(-sStraight.tangent.x, -sStraight.tangent.z),
    forwardSpeed: 42,
    laneTarget: 0,
  };
  brain.reverseRecoveryTimer = 0;
  brain.stuckTimer = 0;
  stepAiRacerPhysics(
    aiDodge,
    brain,
    fakeTrack,
    playerRef,
    [playerRef, aiDodge],
    [{ pos: sTraffic.point.clone(), laneOffset: 0, isTruck: true }],
    [],
    'Easy',
    DEFAULT_AI_SETTINGS,
    preset.tuning,
    preset.defaultAssists,
    'noon_clear',
    FIXED_PHYSICS_DT,
    FIXED_PHYSICS_DT,
    0,
    [],
    playerStage5,
  );
  assert.ok(
    Math.abs(aiDodge.laneTarget) >= 2.2,
    `AI must dodge traffic placed directly ahead on track centerline, got laneTarget=${aiDodge.laneTarget.toFixed(2)}`,
  );
  assert.equal(brain.stepIn.handbrakeInput, false, 'Easy AI must not handbrake-spin in moderate traffic dodging');
});

test('AI wall-pin reverse recovery steers nose toward road center cleanly in forward and reverse gear', () => {
  const { corridor, fakeTrack } = makeCorridorTestTrack('rockport_loop');
  const s0 = corridor.samples[0];
  const spec = CARS[12];
  const playerCfg = getDefaultCarConfig(spec.id);
  const preset = HANDLING_PRESETS.balanced;
  const brain = createAiBrainState(
    0,
    spec,
    playerCfg,
    'Easy',
    0,
    false,
    0,
    preset.tuning,
    preset.defaultAssists,
    'noon_clear',
    'rockport_loop',
  );

  // Pinned near right wall (+9.0m), reversing at -5 m/s -> rawSteerInput should be negative (-wallSide)
  brain.reverseRecoveryTimer = 0.5;
  const rightPinnedPos = s0.point.clone().addScaledVector(s0.right, 9.0);
  const aiRev: AiRacerView = {
    id: 'ai_rev',
    name: 'Rev Rival',
    isPlayer: false,
    spec,
    pos: rightPinnedPos,
    heading: Math.atan2(-s0.tangent.x, -s0.tangent.z),
    forwardSpeed: -5.0,
    lateralSpeed: 0,
    steerAngle: 0,
    pitch: 0,
    roll: 0,
    airHeight: 0,
    trackIdx: 0,
    totalProgress: 0.1,
    laneTarget: 0,
    aiSkill: 1.0,
    activeShortcutId: null,
    copSlowdownTimer: 0,
    finished: false,
    knockedOut: false,
    busted: false,
  };
  const playerRef: AiRacerView = { ...aiRev, id: 'player', isPlayer: true };
  stepAiRacerPhysics(
    aiRev,
    brain,
    fakeTrack,
    playerRef,
    [playerRef, aiRev],
    [],
    [],
    'Easy',
    DEFAULT_AI_SETTINGS,
    preset.tuning,
    preset.defaultAssists,
    'noon_clear',
    FIXED_PHYSICS_DT,
    FIXED_PHYSICS_DT,
    0,
    [],
    playerCfg,
  );
  assert.equal(brain.actionTag, 'RECOVER');
  assert.equal(brain.stepIn.rawSteerInput, -1, 'Right-wall reverse recovery must steer -1 while reversing');

  // Same right-wall pin while still rolling forward (+1.2 m/s) -> steers +1 so reversing tail swings away or brakes toward center cleanly
  brain.reverseRecoveryTimer = 0.5;
  aiRev.forwardSpeed = 1.2;
  stepAiRacerPhysics(
    aiRev,
    brain,
    fakeTrack,
    playerRef,
    [playerRef, aiRev],
    [],
    [],
    'Easy',
    DEFAULT_AI_SETTINGS,
    preset.tuning,
    preset.defaultAssists,
    'noon_clear',
    FIXED_PHYSICS_DT,
    FIXED_PHYSICS_DT,
    0,
    [],
    playerCfg,
  );
  assert.equal(brain.stepIn.rawSteerInput, 1, 'Right-wall recovery while creeping forward must mirror steering sign');
});

test('Skill-based target pace, bounded rubber banding, personalities, and post-race adaptive clamping work accurately', () => {
  // 1. Target pace ranges per difficulty
  assert.ok(Math.abs(computeTargetPaceFromSkill('Easy', AI_TUNING_CONFIG.SKILL_RANGES.Easy.min) - 0.92) < 0.005);
  assert.ok(Math.abs(computeTargetPaceFromSkill('Easy', AI_TUNING_CONFIG.SKILL_RANGES.Easy.max) - 0.95) < 0.005);
  assert.ok(Math.abs(computeTargetPaceFromSkill('Medium', AI_TUNING_CONFIG.SKILL_RANGES.Medium.min) - 0.97) < 0.005);
  assert.ok(Math.abs(computeTargetPaceFromSkill('Medium', AI_TUNING_CONFIG.SKILL_RANGES.Medium.max) - 1.00) < 0.005);
  assert.ok(Math.abs(computeTargetPaceFromSkill('Hard', AI_TUNING_CONFIG.SKILL_RANGES.Hard.min) - 1.015) < 0.005);
  assert.ok(Math.abs(computeTargetPaceFromSkill('Hard', AI_TUNING_CONFIG.SKILL_RANGES.Hard.max) - 1.045) < 0.005);
  assert.ok(Math.abs(computeTargetPaceFromSkill('Expert', AI_TUNING_CONFIG.SKILL_RANGES.Expert.min) - 1.05) < 0.005);
  assert.ok(Math.abs(computeTargetPaceFromSkill('Expert', AI_TUNING_CONFIG.SKILL_RANGES.Expert.max) - 1.11) < 0.005);

  // 2. Bounded rubber banding: asymmetric slowdown when AI is ahead vs catching up
  const catchup = computeRubberBandTargetMultiplier(150, 'Medium', 'light');
  const slowAhead = computeRubberBandTargetMultiplier(-150, 'Medium', 'light');
  const expectedCatchup = 1.0 + AI_TUNING_CONFIG.RUBBER_STRENGTH.Medium;
  assert.ok(
    Math.abs(catchup - expectedCatchup) < 0.001 && catchup >= 1.10,
    `Expected Medium +150m catchup = ${expectedCatchup.toFixed(2)}, got ${catchup}`,
  );
  assert.ok(slowAhead < 1.0 && 1.0 - slowAhead < catchup - 1.0, 'AI ahead slowdown must be gentler than behind catchup');
  assert.equal(computeRubberBandTargetMultiplier(300, 'Medium', 'off'), 1.0);

  // 3. Adaptive skill update formula & difficulty isolation (Easy never becomes Hard)
  let easySkill = AI_TUNING_CONFIG.SKILL_RANGES.Easy.initial;
  for (let r = 0; r < 10; r++) {
    easySkill = computeUpdatedAdaptiveSkill(easySkill, 'Easy', 25.0);
  }
  assert.equal(easySkill, AI_TUNING_CONFIG.SKILL_RANGES.Easy.max);
  assert.ok(easySkill <= AI_TUNING_CONFIG.SKILL_RANGES.Medium.min, 'Easy max skill must never exceed Medium min skill');

  const reducedSkill = computeUpdatedAdaptiveSkill(0.55, 'Medium', -7.0); // lost by 7s => error = -10 => -0.20 clamped to Medium min
  assert.equal(reducedSkill, clampSkillForDifficulty('Medium', 0.55 - 10 * 0.02));

  // 4. Three distinct personalities with distinct mistake multipliers
  assert.ok(AI_PERSONALITY_TRAITS.aggressive.mistakeMult > AI_PERSONALITY_TRAITS.consistent.mistakeMult);
  assert.ok(AI_PERSONALITY_TRAITS.consistent.lapVarianceMult < AI_PERSONALITY_TRAITS.cautious.lapVarianceMult);
});

test('AI opponents race each other, roll per-lap randomness, and stay clear of walls', () => {
  const { corridor, fakeTrack } = makeCorridorTestTrack('rockport_loop');
  const samples = corridor.samples;
  const spec = CARS[12];
  const playerCfg = getDefaultCarConfig(spec.id);
  const preset = HANDLING_PRESETS.balanced;

  const brain0 = createAiBrainState(0, spec, playerCfg, 'Medium', 0, false, 0, preset.tuning, preset.defaultAssists, 'noon_clear', 'rockport_loop');
  const brain1 = createAiBrainState(1, spec, playerCfg, 'Medium', 0, false, 0, preset.tuning, preset.defaultAssists, 'noon_clear', 'rockport_loop');
  const brain2 = createAiBrainState(2, spec, playerCfg, 'Medium', 0, false, 0, preset.tuning, preset.defaultAssists, 'noon_clear', 'rockport_loop');

  assert.equal(brain0.personality, 'aggressive');
  assert.equal(brain1.personality, 'cautious');
  assert.equal(brain2.personality, 'consistent');

  const sStart = samples[400];
  const aiBack: AiRacerView = {
    id: 'ai_0',
    name: 'AI Back',
    isPlayer: false,
    spec,
    pos: sStart.point.clone(),
    heading: Math.atan2(-sStart.tangent.x, -sStart.tangent.z),
    forwardSpeed: 46,
    lateralSpeed: 0,
    steerAngle: 0,
    pitch: 0,
    roll: 0,
    airHeight: 0,
    trackIdx: 400,
    totalProgress: 0.50,
    laneTarget: 0,
    aiSkill: brain0.skill,
    activeShortcutId: null,
    copSlowdownTimer: 0,
    finished: false,
    knockedOut: false,
    busted: false,
  };
  const sAhead = samples[402];
  const aiFront: AiRacerView = {
    ...aiBack,
    id: 'ai_1',
    name: 'AI Front',
    pos: sAhead.point.clone(),
    trackIdx: 402,
    totalProgress: 0.50 + 12 / fakeTrack.totalLength, // 12m ahead of aiBack
    forwardSpeed: 40,
  };
  const playerFarBehind: AiRacerView = {
    ...aiBack,
    id: 'player',
    isPlayer: true,
    totalProgress: 0.1,
  };

  stepAiRacerPhysics(
    aiBack,
    brain0,
    fakeTrack,
    playerFarBehind,
    [playerFarBehind, aiBack, aiFront],
    [],
    [],
    'Medium',
    DEFAULT_AI_SETTINGS,
    preset.tuning,
    preset.defaultAssists,
    'noon_clear',
    FIXED_PHYSICS_DT,
    FIXED_PHYSICS_DT,
    0,
    [],
    playerCfg,
    { totalLaps: 2, aiLap: 1, raceElapsedSec: 30 },
  );
  assert.ok(
    brain0.actionTag === 'PASS' || brain0.actionTag === 'DRAFT',
    `AI must actively draft/pass other AI rivals even when player is far away, got ${brain0.actionTag}`,
  );
  const lap1Rand = brain0.lapRandomMult;
  stepAiRacerPhysics(
    aiBack,
    brain0,
    fakeTrack,
    playerFarBehind,
    [playerFarBehind, aiBack, aiFront],
    [],
    [],
    'Medium',
    DEFAULT_AI_SETTINGS,
    preset.tuning,
    preset.defaultAssists,
    'noon_clear',
    FIXED_PHYSICS_DT,
    FIXED_PHYSICS_DT,
    0,
    [],
    playerCfg,
    { totalLaps: 2, aiLap: 2, raceElapsedSec: 95 },
  );
  assert.equal(brain0.currentLap, 2);
  assert.notEqual(brain0.lapRandomMult, lap1Rand, 'Per-lap randomness should re-roll on new lap');
});

test('Stage 5 max upgrade visuals add quad exhaust/NOS hardware, exposed velocity stacks, twin NOS bottles, and GT wing', () => {
  const s1 = resolveCarUpgradeVisualStage({
    engineLevel: 1,
    turboLevel: 1,
    nitrousLevel: 1,
    tiresLevel: 1,
  });
  assert.equal(s1.isMaxed, false);
  assert.equal(s1.hasHighPower, false);
  assert.equal(s1.hasTwinNos, false);
  assert.equal(s1.hasProAero, false);

  const s5 = resolveCarUpgradeVisualStage({
    engineLevel: MAX_UPGRADE_LEVEL,
    turboLevel: MAX_UPGRADE_LEVEL,
    nitrousLevel: MAX_UPGRADE_LEVEL,
    tiresLevel: MAX_UPGRADE_LEVEL,
  });
  assert.equal(s5.isMaxed, true);
  assert.equal(s5.hasHighPower, true);
  assert.equal(s5.hasTwinNos, true);
  assert.equal(s5.hasProAero, true);
  assert.equal(s5.hasFullApexPack, true);

  // Stub minimal 2D canvas context so Three.js CanvasTexture helpers inside buildCarMesh run in Node
  const prevDoc = (globalThis as { document?: unknown }).document;
  const fakeCtx = {
    createRadialGradient: () => ({ addColorStop: () => {} }),
    createLinearGradient: () => ({ addColorStop: () => {} }),
    fillRect: () => {},
    clearRect: () => {},
    beginPath: () => {},
    arc: () => {},
    fill: () => {},
    stroke: () => {},
    moveTo: () => {},
    lineTo: () => {},
    closePath: () => {},
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
  };
  (globalThis as { document?: unknown }).document = {
    createElement: () => ({
      width: 128,
      height: 128,
      getContext: () => fakeCtx,
    }),
  };

  try {
    const spec = CARS.find((c) => c.bodyStyle === 'coupe') ?? CARS[0];
    const dummyShadow = new THREE.Texture();

    const stockCar = buildCarMesh({
      spec,
      paintHex: '#E11D48',
      livery: 'clean',
      rimStyle: 'chrome',
      shadowTexture: dummyShadow,
      maxAnisotropy: 1,
      isSoftwareGl: true,
      upgradeLevels: { engineLevel: 1, turboLevel: 1, nitrousLevel: 1, tiresLevel: 1 },
    });

    const maxCar = buildCarMesh({
      spec,
      paintHex: '#E11D48',
      livery: 'clean',
      rimStyle: 'chrome',
      shadowTexture: dummyShadow,
      maxAnisotropy: 1,
      isSoftwareGl: true,
      upgradeLevels: {
        engineLevel: MAX_UPGRADE_LEVEL,
        turboLevel: MAX_UPGRADE_LEVEL,
        nitrousLevel: MAX_UPGRADE_LEVEL,
        tiresLevel: MAX_UPGRADE_LEVEL,
      },
    });

    assert.equal(stockCar.isMaxStage, false);
    assert.equal(maxCar.isMaxStage, true);
    assert.equal(stockCar.nosFlames.length, 2, 'Stock coupe should have twin exhaust flames');
    assert.equal(maxCar.nosFlames.length, 4, 'Maxed Stage-5 coupe should have quad titanium exhaust flames');
    assert.ok(
      maxCar.root.children.length > stockCar.root.children.length,
      'Maxed car root should include Stage-5 Apex chassis underglow plane',
    );
    assert.ok(
      (maxCar.hoodGroup?.children.length ?? 0) > (stockCar.hoodGroup?.children.length ?? 0),
      'Maxed car hood should include exposed twin-turbo velocity stacks & plenum',
    );
    assert.ok(
      (maxCar.spoilerGroup?.children.length ?? 0) > (stockCar.spoilerGroup?.children.length ?? 0),
      'Maxed car spoiler should upgrade to dual-plane carbon GT wing with gold trim & Gurney lip',
    );
    assert.ok(
      maxCar.bodyGroup.children.length > stockCar.bodyGroup.children.length,
      'Maxed car bodyGroup should mount twin NOS cylinders, purge nozzles, and titanium exhaust collars',
    );

    stockCar.dispose();
    maxCar.dispose();
    dummyShadow.dispose();
  } finally {
    if (prevDoc === undefined) {
      delete (globalThis as { document?: unknown }).document;
    } else {
      (globalThis as { document?: unknown }).document = prevDoc;
    }
  }
});

test('Multi-beat outro director produces smooth non-NaN camera & showcase progressions for win, busted, and loss', () => {
  const win1 = computeOutroDirective('win', 0.25);
  const win2 = computeOutroDirective('win', 1.8);
  const win3 = computeOutroDirective('win', 3.4);
  assert.equal(win1.beat, 1);
  assert.equal(win2.beat, 2);
  assert.equal(win3.beat, 3);
  assert.equal(win1.nosBurst, true);
  assert.ok(win2.fireworkIntensity > win1.fireworkIntensity, 'Beat 2 should ramp up celebratory fireworks');
  assert.ok(win3.orbitAngleOffset > win2.orbitAngleOffset && win2.orbitAngleOffset > win1.orbitAngleOffset);

  const busted1 = computeOutroDirective('busted', 0.3);
  const busted2 = computeOutroDirective('busted', 2.0);
  assert.equal(busted1.beat, 1);
  assert.equal(busted2.beat, 2);
  assert.equal(busted1.nosBurst, false);
  assert.ok(busted1.camHeight > busted2.camHeight, 'Busted Beat 1 drops down from chopper altitude into Beat 2');
  assert.ok(Math.abs(busted2.camRoll) > 0.01, 'Busted maintains tense Dutch angle');

  const loss1 = computeOutroDirective('loss', 0.4);
  const loss2 = computeOutroDirective('loss', 2.2);
  assert.equal(loss1.beat, 1);
  assert.equal(loss2.beat, 2);
  assert.equal(loss1.nosBurst, false);
  for (const frame of [win1, win2, win3, busted1, busted2, loss1, loss2]) {
    assert.ok(Number.isFinite(frame.camDist) && frame.camDist > 2);
    assert.ok(Number.isFinite(frame.camHeight) && frame.camHeight > 0.5);
    assert.ok(Number.isFinite(frame.camFov) && frame.camFov >= 40 && frame.camFov <= 80);
    assert.ok(frame.slowScale > 0 && frame.slowScale <= 1);
  }
});

test('Audio safety clamps non-finite values, throttles substep SFX bursts, and caps music catch-up scheduling', () => {
  assert.equal(clampAudioValue(NaN, 0.5, 0, 1), 0.5);
  assert.equal(clampAudioValue(Infinity, 0.5, 0, 1), 0.5);
  assert.equal(clampAudioValue(-Infinity, 0.5, 0, 1), 0.5);
  assert.equal(clampAudioValue(-3, 0.5, 0, 1), 0);
  assert.equal(clampAudioValue(4.2, 0.5, 0, 1), 1);
  assert.equal(clampAudioValue(0.37, 0.5, 0, 1), 0.37);

  assert.equal(shouldTriggerCooldown(1000, 1008, SFX_COOLDOWN_MS.impact), false);
  assert.equal(shouldTriggerCooldown(1000, 1000 + SFX_COOLDOWN_MS.impact, SFX_COOLDOWN_MS.impact), true);
  assert.ok(MAX_CONCURRENT_SFX_VOICES <= 16);

  const stalled = stepMusicLookaheadWindow(10.0, 12.5, 0.25, 3);
  assert.equal(stalled.maxSteps, 3, 'Lag recovery must cap scheduled synth steps per tick');
  assert.ok(stalled.startTime >= 12.5, 'Stalled lookahead clock must fast-forward rather than re-bursting stale beats');

  assert.ok(MAX_PHYSICS_SUBSTEPS <= 4, 'Physics substeps per frame must be bounded to avoid spiral of death');
  assert.ok(MAX_FRAME_DELTA_SEC <= 0.04, 'Frame delta cap must remain tight for responsive pacing');
  assert.equal(getDefaultDriverSettings().graphicsQuality, 'medium');
  assert.equal(GRAPHICS_QUALITY_PRESETS.medium.bloomEnabled, false);
  assert.ok(GRAPHICS_QUALITY_PRESETS.medium.pixelRatioCap <= 1.25);
});

test('Soundtrack and track music labels strictly match Nightdrive & Hype Phonk energy', () => {
  assert.ok(EA_TRAX_PLAYLIST.length >= 10, 'Expected full Phonk/Nightdrive soundtrack');
  for (const song of EA_TRAX_PLAYLIST) {
    assert.ok(
      isNightdriveOrHypePhonkTrack(song),
      `Track "${song.title}" (${song.genre}, ${song.bpm} BPM) does not match Nightdrive / Hype Phonk profile`,
    );
  }
  const titles = new Set(EA_TRAX_PLAYLIST.map((s) => s.title));
  for (const trk of TRACKS) {
    assert.ok(
      titles.has(trk.musicTrackName),
      `Track ${trk.id} musicTrackName "${trk.musicTrackName}" must exist in Nightdrive/Phonk EA_TRAX_PLAYLIST`,
    );
  }
});

test('Big-air ramp profile, vertical launch impulse, aero lift, and landing jounce keep jump height bounded inside track', () => {
  const h0 = computeRampDeckHeight(0, 14.5, 1.85);
  const hMid = computeRampDeckHeight(7.25, 14.5, 1.85);
  const hLip = computeRampDeckHeight(14.5, 14.5, 1.85);
  assert.equal(h0, 0);
  assert.ok(hMid > 0 && hMid < 0.925, `Concave ramp midpoint (${hMid.toFixed(2)}m) should sit below linear 0.925m slope`);
  assert.ok(Math.abs(hLip - 1.85) < 0.001, 'Ramp lip must reach full 1.85m height');

  const slowLaunch = computeRampLaunchVerticalVel({ forwardSpeedMs: 25, launchAngleRad: 0.127, nosActive: false });
  const fastNosLaunch = computeRampLaunchVerticalVel({ forwardSpeedMs: 85, launchAngleRad: 0.127, nosActive: true });
  assert.ok(slowLaunch >= 5.4 && slowLaunch <= 7.0, `Expected controlled low-speed launch impulse, got ${slowLaunch}`);
  assert.ok(fastNosLaunch > slowLaunch && fastNosLaunch <= 11.6, `Top-speed launch must stay capped <= 11.6 m/s (got ${fastNosLaunch})`);

  const scaleLow = computeAirGravityScale(20, false);
  const scaleHighNos = computeAirGravityScale(85, true);
  assert.ok(scaleHighNos < scaleLow && scaleHighNos >= 0.82 && scaleLow <= 0.96);

  // Verify peak height above 1.85m ramp lip never exceeds ~3.5m total height (stays cleanly inside map!)
  const effG = AIR_GRAVITY_MPS2 * scaleHighNos;
  const maxPeakHeight = 1.85 + (fastNosLaunch * fastNosLaunch) / (2 * effG);
  assert.ok(maxPeakHeight <= 4.0, `Expected controlled peak jump height <= 4.0m, got ${maxPeakHeight.toFixed(2)}m`);

  const jounce = computeLandingJounceVel(-10);
  assert.ok(jounce > 6 && jounce <= 9.5);
});

test('Easy police patrol triggers and accelerated Heat 1-5 escalation work accurately', () => {
  assert.equal(
    evaluatePatrolPursuitTrigger({
      speedKmh: 98,
      distSq: 80 * 80,
      detectRadiusM: POLICE_PATROL_DETECT_RADIUS_M,
      speedTriggerKmh: POLICE_PATROL_SPEED_TRIGGER_KMH,
      bumped: false,
    }),
    true,
    '98 km/h within 80m must trigger patrol pursuit immediately',
  );
  assert.equal(
    evaluatePatrolPursuitTrigger({
      speedKmh: 60,
      distSq: 150 * 150,
      detectRadiusM: POLICE_PATROL_DETECT_RADIUS_M,
      speedTriggerKmh: POLICE_PATROL_SPEED_TRIGGER_KMH,
      bumped: false,
      recklessTrigger: true,
    }),
    true,
    'Reckless infraction within extended patrol awareness radius must trigger pursuit',
  );
  assert.equal(
    evaluatePatrolPursuitTrigger({
      speedKmh: 65,
      distSq: 50 * 50,
      detectRadiusM: POLICE_PATROL_DETECT_RADIUS_M,
      speedTriggerKmh: POLICE_PATROL_SPEED_TRIGGER_KMH,
      bumped: false,
    }),
    false,
  );

  assert.equal(computeEscalatedHeatLevel(1200, 5), 1);
  assert.equal(computeEscalatedHeatLevel(3000, 5), 2);
  assert.equal(computeEscalatedHeatLevel(8000, 5), 3);
  assert.equal(computeEscalatedHeatLevel(17000, 5), 4);
  assert.equal(computeEscalatedHeatLevel(32000, 5), 5);
  assert.equal(computeEscalatedHeatLevel(32000, 3), 3);
});

test('Dense civilian traffic generator populates multi-lane fleet while keeping starting grid clear', () => {
  const slots = generateTrafficSpawnSlots(46, 720, 11.5);
  assert.equal(slots.length, 46);
  const distinctLanes = new Set(slots.map((s) => s.laneOffset));
  const distinctPaints = new Set(slots.map((s) => s.paintHex));
  assert.ok(distinctLanes.size >= 4, `Expected >= 4 lanes populated, got ${distinctLanes.size}`);
  assert.ok(distinctPaints.size >= 6, `Expected >= 6 distinct civilian colors, got ${distinctPaints.size}`);
  for (const slot of slots) {
    assert.ok(slot.trackIdx >= 12 && slot.trackIdx < 704, `Traffic slot ${slot.trackIdx} encroached on starting grid`);
    assert.ok(slot.cruiseSpeedMs >= 14 && slot.cruiseSpeedMs <= 27);
  }
});

test('Countdown launch grading distinguishes perfect sweet spot, wheelspin over-rev, and idle start', () => {
  const perfect = evaluateCountdownLaunch(0.78, true, 3);
  assert.equal(perfect.grade, 'perfect');
  assert.equal(perfect.nosBonus, 15);
  assert.equal(perfect.bountyBonus, 450);
  assert.equal(perfect.wheelspinParticles, false);
  assert.ok(perfect.speedBoostMs > 20);

  const wheelspin = evaluateCountdownLaunch(0.95, true, 3);
  assert.equal(wheelspin.grade, 'wheelspin');
  assert.equal(wheelspin.wheelspinParticles, true);
  assert.ok(wheelspin.speedBoostMs < perfect.speedBoostMs);

  const standard = evaluateCountdownLaunch(0.52, true, 3);
  assert.equal(standard.grade, 'standard');
  assert.equal(standard.nosBonus, 0);

  const noGas = evaluateCountdownLaunch(0.78, false, 3);
  assert.equal(noGas.speedBoostMs, 0);
});

test('Slipstream slingshot charges while drafting at speed and triggers overtake surge at 100%', () => {
  const state = createSlipstreamSlingshotState();
  let triggeredCount = 0;
  let lastTriggerNos = 0;

  // Should not charge when too slow
  const slowStep = stepSlipstreamSlingshot(state, true, 18, 0.5);
  assert.equal(slowStep.triggered, false);
  assert.equal(state.charge, 0);

  // Charge while drafting at 38 m/s across 1.2s (> 1/0.88s)
  for (let i = 0; i < 24; i++) {
    const res = stepSlipstreamSlingshot(state, true, 38, 0.05);
    if (res.triggered) {
      triggeredCount += 1;
      lastTriggerNos = res.nosBonus;
    }
  }
  assert.equal(triggeredCount, 1);
  assert.equal(lastTriggerNos, 12);
  assert.ok(state.boostTimer > 0 && state.cooldownTimer > 0);
});

test('Style combo chains multipliers up to x5 and expires after timer decay', () => {
  const combo = createStyleComboState();
  const s1 = stepStyleComboState(combo, 'near_miss', 0);
  assert.equal(combo.multiplier, 1);
  assert.equal(s1.bountyAwarded, 350);

  const s2 = stepStyleComboState(combo, 'drift_exit', 0);
  assert.equal(combo.multiplier, 2);
  assert.equal(s2.milestoneMult, 2);
  assert.equal(s2.bountyAwarded, 600);

  stepStyleComboState(combo, 'mega_air', 0);
  assert.equal(combo.multiplier, 3);

  stepStyleComboState(combo, 'takedown', 0);
  stepStyleComboState(combo, 'shortcut', 0);
  stepStyleComboState(combo, 'roadblock', 0);
  assert.equal(combo.multiplier, 5);

  const midTick = stepStyleComboState(combo, null, 2.0);
  assert.equal(midTick.expired, false);
  assert.equal(combo.multiplier, 5);

  const expireTick = stepStyleComboState(combo, null, 4.0);
  assert.equal(expireTick.expired, true);
  assert.equal(combo.multiplier, 1);
  assert.equal(combo.points, 0);
});

test('Redline shift strip lights sequentially and cues SHIFT! at high RPM below 6th gear', () => {
  const low = computeRedlineShiftZone(0.5, 2);
  assert.equal(low.ledCount, 0);
  assert.equal(low.shiftNow, false);

  const peak3 = computeRedlineShiftZone(0.92, 3);
  assert.equal(peak3.ledCount, 6);
  assert.equal(peak3.inRedline, true);
  assert.equal(peak3.shiftNow, true);

  const topGear = computeRedlineShiftZone(0.94, 6);
  assert.equal(topGear.ledCount, 6);
  assert.equal(topGear.shiftNow, false, 'Top 6th gear should not ask player to shift higher');
});

test('All 28 cars resolve to 8 distinct engine sound profiles and obey explicit user sound swaps', () => {
  assert.equal(ENGINE_SOUND_PROFILES.length, 8);
  const validIds = new Set(ENGINE_SOUND_PROFILES.map((p) => p.id));

  for (const car of CARS) {
    const resolved = resolveCarEngineProfile(car.id, car.bodyStyle, 'auto');
    assert.ok(validIds.has(resolved), `Invalid auto profile for car ${car.id}: ${resolved}`);
  }

  assert.equal(resolveCarEngineProfile('rx7_fd3s', 'coupe', 'auto'), 'rotary_brap');
  assert.equal(resolveCarEngineProfile('m3_gtr', 'gtr', 'auto'), 'v8_muscle');
  assert.equal(resolveCarEngineProfile('carrera_gtx', 'exotic', 'auto'), 'v12_hyper');
  assert.equal(resolveCarEngineProfile('cobalt_gt', 'coupe', 'electric_whine'), 'electric_whine');
  assert.equal(resolveCarEngineProfile('cobalt_gt', 'coupe', 'v10_screamer'), 'v10_screamer');
});

test('Safe House menu dyno bench climbs gears 1-6, records 0-100/0-200 sprints, hits NOS +12% peak, and coasts down', () => {
  const dyno = createMenuDynoState(260, 82, 75);
  assert.equal(dyno.speedKmh, 0);
  assert.equal(dyno.gear, 1);

  let upshifts = 0;
  for (let i = 0; i < 360; i++) {
    const res = stepMenuDynoRun(dyno, 1 / 60, false, true, false);
    if (res.upshifted) upshifts += 1;
  }

  assert.ok(upshifts >= 4, `Expected at least 4 gear upshifts, got ${upshifts}`);
  assert.equal(dyno.gear, 6);
  assert.ok(dyno.speedKmh >= 245, `Expected near top target speed, got ${dyno.speedKmh}`);
  assert.ok(dyno.zeroTo100Sec !== null && dyno.zeroTo100Sec > 0 && dyno.zeroTo100Sec < 5);
  assert.ok(dyno.zeroTo200Sec !== null && dyno.zeroTo200Sec > dyno.zeroTo100Sec!);

  // Engaging NOS pushes past NA top target up toward +12% (~291 km/h)
  for (let i = 0; i < 180; i++) {
    stepMenuDynoRun(dyno, 1 / 60, false, true, true);
  }
  assert.ok(dyno.peakSpeedKmh > 275, `Expected NOS peak > 275 km/h, got ${dyno.peakSpeedKmh}`);

  // Releasing throttle should smoothly coast down
  const beforeCoast = dyno.speedKmh;
  for (let i = 0; i < 60; i++) {
    stepMenuDynoRun(dyno, 1 / 60, false, false, false);
  }
  assert.ok(dyno.speedKmh < beforeCoast);
});

test('Barrier cutout containment handles circular wraparound and all 10 tracks keep shortcut mouths open', () => {
  assert.equal(isSampleInsideBarrierCutout(5, 715, 8, 720), true);
  assert.equal(isSampleInsideBarrierCutout(717, 715, 8, 720), true);
  assert.equal(isSampleInsideBarrierCutout(15, 715, 8, 720), false);
  assert.equal(isSampleInsideBarrierCutout(42, 35, 50, 720), true);
  assert.equal(isSampleInsideBarrierCutout(51, 35, 50, 720), false);

  for (const track of TRACKS) {
    const corridor = computeTrackSampledCorridors(track.id);
    const total = corridor.samples.length;
    if (track.id === 'hwy99_speedway') {
      assert.equal(corridor.shortcuts.length, 0);
      continue;
    }
    assert.ok(corridor.shortcuts.length >= 1, `Track ${track.id} missing shortcuts`);
    for (const sc of corridor.shortcuts) {
      const entrySpan = (sc.entryCutEndIdx - sc.entryCutStartIdx + total) % total;
      const exitSpan = (sc.exitCutEndIdx - sc.exitCutStartIdx + total) % total;
      assert.ok(entrySpan >= 9, `Track ${track.id} shortcut ${sc.def.label} entry cutout too narrow: ${entrySpan}`);
      assert.ok(exitSpan >= 9, `Track ${track.id} shortcut ${sc.def.label} exit cutout too narrow: ${exitSpan}`);
      assert.ok(
        isSampleInsideBarrierCutout(sc.entryCutStartIdx, sc.entryCutStartIdx, sc.entryCutEndIdx, total),
      );
      assert.ok(
        isSampleInsideBarrierCutout(sc.exitCutEndIdx, sc.exitCutStartIdx, sc.exitCutEndIdx, total),
      );
    }
  }
});

test('Full car customization config preserves legacy progress, builds custom aero/stance meshes, and applies Nightdrive-only synth playlist', () => {
  // Legacy config missing all new customization fields must keep all upgrade levels & legacy paint/livery/rims intact
  const legacyHydrated = normalizeCarConfig(
    {
      ownerId: 'legacy_driver',
      carId: 'skyline_r34',
      engineLevel: 4,
      turboLevel: 5,
      nitrousLevel: 3,
      tiresLevel: 4,
      paintHex: '#1D4ED8',
      livery: 'most_wanted',
      rimStyle: 'gold',
    },
    'skyline_r34',
    'legacy_driver',
  );
  assert.equal(legacyHydrated.engineLevel, 4);
  assert.equal(legacyHydrated.turboLevel, 5);
  assert.equal(legacyHydrated.nitrousLevel, 3);
  assert.equal(legacyHydrated.tiresLevel, 4);
  assert.equal(legacyHydrated.paintHex, '#1D4ED8');
  assert.equal(legacyHydrated.livery, 'most_wanted');
  assert.equal(legacyHydrated.rimStyle, 'gold');
  assert.equal(legacyHydrated.bodyKit, 'widebody');
  assert.equal(legacyHydrated.spoilerStyle, 'auto');
  assert.equal(legacyHydrated.stanceHeight, 0);
  assert.equal(legacyHydrated.camberDeg, 0);

  // Full custom build with extreme options should build cleanly and clamp camber/stance
  const customCfg = normalizeCarConfig(
    {
      paintHex: '#7C3AED',
      secondaryHex: '#06B6D4',
      paintFinish: 'chrome',
      livery: 'cyber_hex',
      bodyKit: 'gt_race',
      spoilerStyle: 'chassis_mount',
      hoodStyle: 'twin_intake',
      exhaustStyle: 'titanium',
      rimStyle: 'gunmetal',
      rimDesign: 'deep_dish',
      caliperHex: '#F59E0B',
      windowTint: 'limo',
      headlightTint: 'crimson',
      underglowHex: '#06B6D4',
      stanceHeight: -1,
      camberDeg: 6,
    },
    'rx7_fd3s',
    'tester',
  );
  const rx7Spec = CARS.find((c) => c.id === 'rx7_fd3s')!;
  const fakeCtx = {
    createLinearGradient: () => ({ addColorStop: () => {} }),
    createRadialGradient: () => ({ addColorStop: () => {} }),
    fillRect: () => {},
    strokeRect: () => {},
    clearRect: () => {},
    beginPath: () => {},
    arc: () => {},
    fill: () => {},
    stroke: () => {},
    moveTo: () => {},
    lineTo: () => {},
    closePath: () => {},
    save: () => {},
    restore: () => {},
    translate: () => {},
    rotate: () => {},
    fillText: () => {},
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    font: '12px sans-serif',
    textAlign: 'center',
  };
  const prevDoc = (globalThis as { document?: unknown }).document;
  (globalThis as { document?: unknown }).document = {
    createElement: () => ({ width: 256, height: 256, getContext: () => fakeCtx }),
  };
  try {
    const built = buildCarMesh({
      spec: rx7Spec,
      paintHex: customCfg.paintHex,
      livery: customCfg.livery,
      rimStyle: customCfg.rimStyle,
      shadowTexture: new THREE.Texture(),
      maxAnisotropy: 1,
      isSoftwareGl: false,
      upgradeLevels: { engineLevel: 3, turboLevel: 3, nitrousLevel: 3, tiresLevel: 3 },
      customConfig: customCfg,
    });
    assert.ok(built.root.children.length > 0);
    assert.equal(built.wheelHubs.length, 4);
    assert.ok((built.baseCamberRad ?? 0) > 0.09, 'Expected -6 deg negative camber angle applied to wheel hubs');
    assert.ok(built.underglowMat !== null && built.underglowMat !== undefined, 'Expected neon underglow material active');
  } finally {
    (globalThis as { document?: unknown }).document = prevDoc;
  }

  // Verify playlist supports both built-in studio synth and copyright-free CC-BY MP3 streams with offline synth fallback
  assert.ok(EA_TRAX_PLAYLIST.length >= 12);
  for (const song of EA_TRAX_PLAYLIST) {
    assert.ok(
      song.kind === 'synth' || (song.kind === 'stream' && Boolean(song.url)),
      `Track "${song.title}" must be studio synth or verified CC-BY stream`,
    );
    assert.ok(
      Array.isArray(song.bassPattern) && song.bassPattern.length >= 8 && Array.isArray(song.leadPattern) && song.leadPattern.length >= 8,
      `Track "${song.title}" must provide offline synth fallback patterns`,
    );
    assert.ok(isNightdriveOrHypePhonkTrack(song));
  }
});

test('Anti-two-wheel suspension clamps body roll/pitch and track monument colliders populate cleanly', () => {
  const dynamics = createVehicleDynamicsState();
  const base = makeBaseStepInput({ rawSteerInput: 1, steerAngle: 0.35, forwardSpeed: 65, lateralSpeed: 18 });
  const out = makeOutput();
  for (let i = 0; i < 60; i++) {
    stepVehiclePhysics(dynamics, base, out);
    assert.ok(Math.abs(out.targetRoll) <= 0.046, `Roll ${out.targetRoll} exceeded anti-two-wheel clamp`);
    assert.ok(Math.abs(out.targetPitch) <= 0.045, `Pitch ${out.targetPitch} exceeded clamp`);
  }

  // Verify tracks with highway/forest/city monuments expose physical colliders for player, AI, traffic & cops
  const baseFakeCtx: Record<string, unknown> = {
    createLinearGradient: () => ({ addColorStop: () => {} }),
    createRadialGradient: () => ({ addColorStop: () => {} }),
    measureText: (txt: string) => ({ width: (txt?.length ?? 4) * 8 }),
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    font: '12px sans-serif',
    textAlign: 'center',
  };
  const fakeCtx = new Proxy(baseFakeCtx, {
    get(target, prop) {
      if (prop in target) return target[prop as string];
      return () => {};
    },
  });
  const prevDoc = (globalThis as { document?: unknown }).document;
  (globalThis as { document?: unknown }).document = {
    createElement: () => ({ width: 256, height: 256, getContext: () => fakeCtx }),
  };
  try {
    for (const trackId of ['rockport_loop', 'hwy99_speedway', 'downtown_labyrinth'] as const) {
      const builtTrack = buildTrack(trackId, 1, 'golden_dusk');
      assert.ok(
        builtTrack.obstacles.length > 10,
        `Expected populated monument/pillar colliders on ${trackId}, got ${builtTrack.obstacles.length}`,
      );
      for (const obs of builtTrack.obstacles) {
        assert.ok(Number.isFinite(obs.x) && Number.isFinite(obs.z));
        assert.ok(obs.radius > 0.2 && obs.height > 0.5);
      }
    }
  } finally {
    if (prevDoc === undefined) {
      delete (globalThis as { document?: unknown }).document;
    } else {
      (globalThis as { document?: unknown }).document = prevDoc;
    }
  }
});

test('Surface angle projection aligns banked & sloped orientation across all car headings (no inverted two-wheel lift)', () => {
  // Heading 0 in Three.js points along -Z: (trackTangentX=0, trackTangentZ=-1, trkRight=+X)
  const aligned = projectSurfaceAnglesToHeading(0.06, 0.14, 0, -1, 0);
  assert.ok(Math.abs(aligned.pitch - 0.06) < 1e-6);
  assert.ok(Math.abs(aligned.roll - 0.14) < 1e-6);

  // Car turned 180 deg backwards relative to road tangent: both pitch and roll invert cleanly
  const reversed = projectSurfaceAnglesToHeading(0.06, 0.14, 0, -1, Math.PI);
  assert.ok(Math.abs(reversed.pitch + 0.06) < 1e-6);
  assert.ok(Math.abs(reversed.roll + 0.14) < 1e-6);

  // Car facing perpendicular (-X at heading=+PI/2): bank becomes -pitch, slope becomes -roll
  const perp = projectSurfaceAnglesToHeading(0.05, 0.12, 0, -1, Math.PI * 0.5);
  assert.ok(Math.abs(perp.pitch + 0.12) < 1e-6);
  assert.ok(Math.abs(perp.roll - 0.05) < 1e-6);
});

test('Optional custom RGB color overrides validate cleanly and omit when cleared', () => {
  const custom = normalizeCarConfig(
    {
      paintHex: '#10B981',
      rimHex: '#FF007F',
      windowTintHex: '#0F172A',
      headlightHex: '#38BDF8',
    },
    'cobalt_gt',
    'tester',
  );
  assert.equal(custom.paintHex, '#10B981');
  assert.equal(custom.rimHex, '#FF007F');
  assert.equal(custom.windowTintHex, '#0F172A');
  assert.equal(custom.headlightHex, '#38BDF8');

  const cleared = normalizeCarConfig(
    {
      ...custom,
      rimHex: undefined,
      windowTintHex: undefined,
      headlightHex: 'invalid',
    },
    'cobalt_gt',
    'tester',
  );
  assert.equal(cleared.paintHex, '#10B981');
  assert.equal(cleared.rimHex, undefined);
  assert.equal(cleared.windowTintHex, undefined);
  assert.equal(cleared.headlightHex, undefined);
});

test('Ramp deck elevation ascends smoothly to peak height and launches cleanly at ramp lip', () => {
  let prevH = -1;
  const rampLen = 14.5;
  const maxHeight = 2.45;
  for (let i = 0; i <= 10; i++) {
    const dist = (i / 10) * rampLen;
    const h = computeRampDeckHeight(dist, rampLen, maxHeight);
    assert.ok(h >= prevH - 1e-9, `Ramp height must rise monotonically at dist=${dist}`);
    assert.ok(h <= maxHeight + 1e-6, `Ramp height ${h} must not exceed single-deck peak ${maxHeight}`);
    prevH = h;
  }
  assert.ok(Math.abs(computeRampDeckHeight(rampLen, rampLen, maxHeight) - maxHeight) < 1e-6);

  const launchVy = computeRampLaunchVerticalVel({
    forwardSpeedMs: 65,
    launchAngleRad: 0.15,
    nosActive: false,
  });
  assert.ok(launchVy > 8 && launchVy < 13, `Expected controlled launch velocity, got ${launchVy}`);
});

test('Suspension heave, pitch, and roll remain tightly bounded without step spikes across driving & curb contact', () => {
  const dyn = createVehicleDynamicsState();
  const inp = makeBaseStepInput({
    forwardSpeed: 54,
    rawSteerInput: 0.35,
    steerAngle: 0.14,
    lateralOffset: 13.7, // right on gravel/curb edge
    roadHalfWidth: 14,
  });
  const out: VehicleStepOutput = {
    forwardSpeed: 54,
    lateralSpeed: 0,
    yawRate: 0,
    heaveOffset: 0,
    targetPitch: 0,
    targetRoll: 0,
    wheelspinIntensity: 0,
    surface: 'asphalt',
    absActive: false,
    tcsActive: false,
  };

  let prevPitch = 0;
  let prevRoll = 0;
  let prevHeave = 0;
  for (let i = 0; i < 60; i++) {
    stepVehiclePhysics(dyn, inp, out);
    inp.forwardSpeed = out.forwardSpeed;
    inp.lateralSpeed = out.lateralSpeed;
    assert.ok(Math.abs(out.targetPitch) <= 0.022 + 1e-6);
    assert.ok(Math.abs(out.targetRoll) <= 0.018 + 1e-6);
    assert.ok(out.heaveOffset >= 0 && out.heaveOffset <= 0.028 + 1e-6);
    if (i > 0) {
      assert.ok(Math.abs(out.targetPitch - prevPitch) < 0.008, 'Pitch step delta must remain smooth');
      assert.ok(Math.abs(out.targetRoll - prevRoll) < 0.008, 'Roll step delta must remain smooth');
      assert.ok(Math.abs(out.heaveOffset - prevHeave) < 0.004, 'Heave step delta must remain smooth');
    }
    prevPitch = out.targetPitch;
    prevRoll = out.targetRoll;
    prevHeave = out.heaveOffset;
  }
});

test('Hard and Expert AI stay aggressively competitive without rubber-band brake-checking ahead', () => {
  assert.ok(DIFFICULTY_AI_PROFILES.Hard.cornerConfidence >= 1.15);
  assert.ok(DIFFICULTY_AI_PROFILES.Expert.cornerConfidence >= 1.22);
  assert.ok(
    computeTargetPaceFromSkill('Expert', AI_TUNING_CONFIG.SKILL_RANGES.Expert.max) >= 1.04,
    'Expert max pace should challenge top drivers',
  );

  // When Hard/Expert AI leads the player by 150m, it should barely slow down compared to Easy/Medium
  const medAhead = computeRubberBandTargetMultiplier(-150, 'Medium', 'light');
  const hardAhead = computeRubberBandTargetMultiplier(-150, 'Hard', 'light');
  const expertAhead = computeRubberBandTargetMultiplier(-150, 'Expert', 'light');
  assert.ok(hardAhead > medAhead, `Hard ahead multiplier (${hardAhead}) should exceed Medium (${medAhead})`);
  assert.ok(expertAhead >= hardAhead && expertAhead === 1.0, `Expert ahead multiplier (${expertAhead}) should stay at full pace (1.0)`);

  // Pure Nightdrive soundtrack check + track label sync + smooth outro check
  const songTitles = new Set(EA_TRAX_PLAYLIST.map((s) => s.title));
  for (const song of EA_TRAX_PLAYLIST) {
    assert.ok(!/cowbell/i.test(song.genre) && !/cowbell/i.test(song.title), `Unexpected cowbell track: ${song.title} (${song.genre})`);
    assert.ok(isNightdriveOrHypePhonkTrack(song));
  }
  for (const trk of TRACKS) {
    assert.ok(songTitles.has(trk.musicTrackName), `Track ${trk.id} song "${trk.musicTrackName}" missing from EA_TRAX_PLAYLIST`);
  }

  for (const outcome of ['win', 'busted', 'loss'] as const) {
    for (const t of [0.0, 0.03, 0.5, 1.4, 3.2]) {
      const dir = computeOutroDirective(outcome, t);
      assert.equal(dir.cameraCutSnap, false, `Outro ${outcome} t=${t} must smoothly glide without harsh cut snaps`);
      assert.ok(dir.camDist >= 4.0 && dir.camDist <= 8.0, `Outro camDist ${dir.camDist} out of clean track bounds`);
    }
  }
});

test('All AI difficulty tiers hold full throttle cleanly, carry aggressive cornering & NOS pace, and Heat 1-5 police specs keep pressure', () => {
  const { corridor } = makeCorridorTestTrack('rockport_loop');
  const samples = corridor.samples;
  const n = samples.length;
  let lapLenM = 0;
  for (let i = 0; i < n; i++) {
    lapLenM += samples[i].point.distanceTo(samples[(i + 1) % n].point);
  }
  const simTrack = {
    id: 'rockport_loop',
    samples,
    totalLength: lapLenM,
    roadHalfWidth: corridor.roadHalfWidth,
    barrierHalfWidth: corridor.barrierHalfWidth,
    shortcuts: [],
    obstacles: [],
    pursuitBreakers: [],
    queryShortcut: () => null,
    getClosestTrackInfo: (x: number, z: number, hintIdx?: number) => {
      const base = ((hintIdx ?? 0) % n + n) % n;
      let bestI = base;
      let bestD = Infinity;
      for (let off = -12; off <= 28; off++) {
        const idx = (base + off + n) % n;
        const dx = x - samples[idx].point.x;
        const dz = z - samples[idx].point.z;
        const d = dx * dx + dz * dz;
        if (d < bestD) {
          bestD = d;
          bestI = idx;
        }
      }
      const s = samples[bestI];
      const dx = x - s.point.x;
      const dz = z - s.point.z;
      const lat = dx * s.right.x + dz * s.right.z;
      return {
        sample: s,
        lateralOffset: lat,
        elevationY: s.point.y + lat * Math.sin(s.bankAngle),
        slopePitch: s.slopePitch,
        bankAngle: s.bankAngle,
        distanceSq: bestD,
      };
    },
  } as unknown as BuiltTrack;
  const spec = CARS[2]; // early-mid coupe
  const playerCfg: GarageCarConfig = {
    ...getDefaultCarConfig(spec.id),
    engineLevel: 2,
    turboLevel: 2,
    nitrousLevel: 2,
    tiresLevel: 2,
  };
  const preset = HANDLING_PRESETS.balanced;
  const playerNaTopKmh = computeEffectiveStats(spec, playerCfg).topSpeedKmh;

  // Run 25 seconds of fixed-dt simulation per difficulty from a moving launch on rockport_loop
  const results: Record<'Easy' | 'Medium' | 'Hard' | 'Expert', { distM: number; peakKmh: number; maxThrottle: number }> = {
    Easy: { distM: 0, peakKmh: 0, maxThrottle: 0 },
    Medium: { distM: 0, peakKmh: 0, maxThrottle: 0 },
    Hard: { distM: 0, peakKmh: 0, maxThrottle: 0 },
    Expert: { distM: 0, peakKmh: 0, maxThrottle: 0 },
  };

  for (const diff of ['Easy', 'Medium', 'Hard', 'Expert'] as const) {
    const brain = createAiBrainState(
      0,
      spec,
      playerCfg,
      diff,
      1,
      false,
      0,
      preset.tuning,
      preset.defaultAssists,
      'noon_clear',
      'rockport_loop',
    );
    const s0 = samples[10];
    const ai: AiRacerView = {
      id: `ai_${diff}`,
      name: `AI ${diff}`,
      isPlayer: false,
      spec,
      pos: s0.point.clone(),
      heading: Math.atan2(-s0.tangent.x, -s0.tangent.z),
      forwardSpeed: 18,
      lateralSpeed: 0,
      steerAngle: 0,
      pitch: 0,
      roll: 0,
      airHeight: 0,
      trackIdx: 10,
      totalProgress: 10 / n,
      laneTarget: 0,
      aiSkill: brain.skill,
      activeShortcutId: null,
      copSlowdownTimer: 0,
      finished: false,
      knockedOut: false,
      busted: false,
    };
    const sPl = samples[14];
    const playerRef: AiRacerView = {
      ...ai,
      id: 'player',
      isPlayer: true,
      pos: sPl.point.clone(),
      trackIdx: 14,
      totalProgress: ai.totalProgress + 0.005,
    };

    let distTravelled = 0;
    let peakMs = 0;
    let maxThrottle = 0;
    const totalSteps = 1500; // 25s @ 60Hz
    const stepDt = 1 / 60;
    for (let step = 0; step < totalSteps; step++) {
      const pAheadIdx = (ai.trackIdx + 3) % n;
      playerRef.trackIdx = pAheadIdx;
      playerRef.pos.copy(samples[pAheadIdx].point);
      playerRef.totalProgress = ai.totalProgress + 0.005;
      stepAiRacerPhysics(
        ai,
        brain,
        simTrack,
        playerRef,
        [playerRef, ai],
        [],
        [],
        diff,
        { ...DEFAULT_AI_SETTINGS, mistakeRate: 0 },
        preset.tuning,
        preset.defaultAssists,
        'noon_clear',
        stepDt,
        stepDt,
        0,
        [],
        playerCfg,
        { totalLaps: 2, aiLap: 1, raceElapsedSec: step * stepDt },
      );
      if (brain.stepIn.throttleInput && brain.stepIn.throttleAxis > maxThrottle) {
        maxThrottle = brain.stepIn.throttleAxis;
      }
      const fwdX = -Math.sin(ai.heading);
      const fwdZ = -Math.cos(ai.heading);
      const rgtX = Math.cos(ai.heading);
      const rgtZ = -Math.sin(ai.heading);
      const dx = (fwdX * ai.forwardSpeed + rgtX * ai.lateralSpeed) * stepDt;
      const dz = (fwdZ * ai.forwardSpeed + rgtZ * ai.lateralSpeed) * stepDt;
      ai.pos.x += dx;
      ai.pos.z += dz;
      distTravelled += Math.hypot(dx, dz);
      const info = simTrack.getClosestTrackInfo(ai.pos.x, ai.pos.z, ai.trackIdx, ai.pos.y);
      ai.trackIdx = info.sample.index;
      ai.pos.y = info.elevationY;
      ai.totalProgress = info.sample.index / n;
      if (ai.forwardSpeed > peakMs) peakMs = ai.forwardSpeed;
    }
    results[diff] = { distM: distTravelled, peakKmh: peakMs * 3.6, maxThrottle };
  }

  for (const diff of ['Easy', 'Medium', 'Hard', 'Expert'] as const) {
    assert.ok(
      results[diff].maxThrottle >= 0.99,
      `${diff} AI must hold full 1.0 throttle instead of stalling early (got ${results[diff].maxThrottle})`,
    );
  }
  assert.ok(
    results.Hard.distM > results.Easy.distM,
    `Hard AI distance (${results.Hard.distM.toFixed(1)}m) must exceed Easy (${results.Easy.distM.toFixed(1)}m)`,
  );
  assert.ok(
    results.Expert.distM >= results.Hard.distM - 15,
    `Expert AI distance (${results.Expert.distM.toFixed(1)}m) must stay at or above Hard (${results.Hard.distM.toFixed(1)}m)`,
  );
  assert.ok(
    results.Hard.peakKmh > playerNaTopKmh * 0.98,
    `Hard AI peak speed (${results.Hard.peakKmh.toFixed(1)} km/h) should push past player NA top speed (${playerNaTopKmh} km/h)`,
  );
  assert.ok(
    HEAT_POLICE_SPECS[1].topSpeedKmh >= 270 && HEAT_POLICE_SPECS[5].topSpeedKmh >= 375,
    'Heat 1-5 police cruisers must be fast enough to pressure upgraded street builds',
  );
  assert.ok(POLICE_LOS_BREAK_GRACE_SEC >= 1.8 && POLICE_COOLDOWN_EVADE_BASE_RATE <= 14);
});

test('AI racers cleanly navigate shortcuts, dodge moving traffic and obstacles, and scale pace across difficulty tiers', () => {
  const prevDoc = (globalThis as { document?: unknown }).document;
  const noop = () => {};
  const fakeCtx = new Proxy(
    {
      fillStyle: '#000',
      createLinearGradient: () => ({ addColorStop: noop }),
      createRadialGradient: () => ({ addColorStop: noop }),
      createPattern: () => null,
      getImageData: (_x: number, _y: number, w: number, h: number) => ({
        data: new Uint8ClampedArray(w * h * 4),
        width: w,
        height: h,
      }),
      measureText: (t: string) => ({ width: t.length * 7 }),
    },
    { get(t: Record<string, unknown>, p: string) { return p in t ? t[p] : noop; } },
  );
  (globalThis as { document?: unknown }).document = {
    createElement: () => ({ width: 512, height: 512, style: {}, getContext: () => fakeCtx, toDataURL: () => '' }),
  };

  try {
    const spec = CARS[2];
    const playerCfg = getDefaultCarConfig(spec.id);
    const { tuning, defaultAssists: assists } = HANDLING_PRESETS.balanced;

    for (const tid of ['downtown_labyrinth', 'rosewood_park'] as const) {
      const track = buildTrack(tid, 1, 'noon_clear');
      const n = track.samples.length;
      const distByDiff: Record<'Easy' | 'Hard', number> = { Easy: 0, Hard: 0 };

      for (const diff of ['Easy', 'Hard'] as const) {
        const startS = track.samples[0];
        const startH = Math.atan2(-startS.tangent.x, -startS.tangent.z);
        const ai: AiRacerView = {
          id: `ai_${tid}_${diff}`,
          name: `Rival ${diff}`,
          isPlayer: false,
          spec,
          pos: startS.point.clone().addScaledVector(startS.right, 2.2),
          heading: startH,
          forwardSpeed: 0,
          lateralSpeed: 0,
          steerAngle: 0,
          pitch: 0,
          roll: 0,
          airHeight: 0,
          trackIdx: 0,
          totalProgress: 0,
          laneTarget: 2.2,
          aiSkill: 0.5,
          activeShortcutId: null,
          copSlowdownTimer: 0,
          finished: false,
          knockedOut: false,
          busted: false,
        };
        const ghostPlayer: AiRacerView = {
          ...ai,
          id: 'player',
          isPlayer: true,
          pos: new THREE.Vector3(99999, 0, 99999),
        };
        const brain = createAiBrainState(0, spec, playerCfg, diff, 1, false, 2.2, tuning, assists, 'noon_clear', tid);
        const traffic: (AiTrafficObstacle & { speed: number; heading: number })[] = [];
        for (let ti = 0; ti < 18; ti++) {
          const idx = Math.floor(((ti + 1) * n) / 19) % n;
          const s = track.samples[idx];
          const lat = ((ti % 3) - 1) * Math.min(4.2, track.roadHalfWidth * 0.48);
          traffic.push({
            pos: s.point.clone().addScaledVector(s.right, lat),
            laneOffset: lat,
            isTruck: ti % 4 === 0,
            trackIdx: idx,
            speed: 19 + (ti % 4) * 3,
            heading: Math.atan2(-s.tangent.x, -s.tangent.z),
          });
        }

        const dt = 1 / 120;
        const totalSteps = 80 * 120; // covers full shortcut entry + bend + exit on both tracks
        let obsHits = 0;
        let trafHits = 0;
        let scFrames = 0;
        let dist = 0;
        let lap = 1;

        for (let step = 0; step < totalSteps; step++) {
          const tSec = step * dt;
          for (let ti = 0; ti < traffic.length; ti++) {
            const tr = traffic[ti];
            tr.pos.x += -Math.sin(tr.heading) * tr.speed * dt;
            tr.pos.z += -Math.cos(tr.heading) * tr.speed * dt;
            const tInfo = track.getClosestTrackInfo(tr.pos.x, tr.pos.z, tr.trackIdx, tr.pos.y);
            tr.trackIdx = tInfo.sample.index;
            tr.pos.copy(tInfo.sample.point).addScaledVector(tInfo.sample.right, tr.laneOffset);
            tr.pos.y = tInfo.elevationY;
            tr.heading = Math.atan2(-tInfo.sample.tangent.x, -tInfo.sample.tangent.z);
          }

          ghostPlayer.totalProgress = ai.totalProgress;
          stepAiRacerPhysics(
            ai,
            brain,
            track,
            ghostPlayer,
            [ai],
            traffic,
            [],
            diff,
            { ...DEFAULT_AI_SETTINGS, rubberBanding: 'off', mistakeRate: 0 },
            tuning,
            assists,
            'noon_clear',
            dt,
            dt,
            0,
            [],
            playerCfg,
            { totalLaps: 2, aiLap: lap, raceElapsedSec: tSec },
          );

          const fwdX = -Math.sin(ai.heading);
          const fwdZ = -Math.cos(ai.heading);
          const rgtX = Math.cos(ai.heading);
          const rgtZ = -Math.sin(ai.heading);
          const dx = (fwdX * ai.forwardSpeed + rgtX * ai.lateralSpeed) * dt;
          const dz = (fwdZ * ai.forwardSpeed + rgtZ * ai.lateralSpeed) * dt;
          ai.pos.x += dx;
          ai.pos.z += dz;
          dist += Math.hypot(dx, dz);

          const info = track.getClosestTrackInfo(ai.pos.x, ai.pos.z, ai.trackIdx, ai.pos.y);
          const prevProg = track.samples[ai.trackIdx].progress;
          if (ai.activeShortcutId === null) {
            if (prevProg > 0.85 && info.sample.progress < 0.15) lap++;
            ai.trackIdx = info.sample.index;
            ai.totalProgress = lap - 1 + info.sample.progress;
          }

          const scHit =
            ai.activeShortcutId !== null
              ? track.queryShortcut(ai.pos.x, ai.pos.z, ai.activeShortcutId)
              : track.queryShortcut(ai.pos.x, ai.pos.z);
          const canContinue =
            ai.activeShortcutId !== null &&
            scHit &&
            scHit.shortcut.id === ai.activeShortcutId &&
            scHit.distanceSq < (scHit.shortcut.halfWidth + 4.8) ** 2;
          const canEnter =
            ai.activeShortcutId === null &&
            scHit &&
            scHit.frac >= 0.001 &&
            scHit.frac <= scHit.shortcut.innerStartFrac + 0.14 &&
            info.lateralOffset * scHit.shortcut.side > track.roadHalfWidth - 3.6 &&
            Math.abs(scHit.lateral) <= scHit.shortcut.halfWidth + 3.2;

          if ((canContinue || canEnter) && scHit) {
            const sc = scHit.shortcut;
            ai.activeShortcutId = sc.id;
            ai.pos.y = scHit.elevationY;
            const spanIdx = sc.endIdx >= sc.startIdx ? sc.endIdx - sc.startIdx : sc.endIdx + n - sc.startIdx;
            ai.trackIdx = (sc.startIdx + Math.round(spanIdx * scHit.frac)) % n;
            const startProg = track.samples[sc.startIdx].progress;
            const endProg = track.samples[sc.endIdx].progress;
            const spanProg = endProg >= startProg ? endProg - startProg : endProg + 1 - startProg;
            ai.totalProgress = lap - 1 + ((startProg + spanProg * scHit.frac) % 1);
            if (
              Math.abs(info.lateralOffset) <= track.barrierHalfWidth - 1.15 &&
              scHit.frac > sc.innerEndFrac &&
              (scHit.frac >= 0.985 || info.lateralOffset * sc.side < track.roadHalfWidth - 0.7)
            ) {
              ai.activeShortcutId = null;
              ai.trackIdx = track.getClosestTrackInfo(ai.pos.x, ai.pos.z, sc.endIdx, ai.pos.y).sample.index;
            }
            scFrames++;
          } else {
            if (ai.activeShortcutId !== null) {
              ai.activeShortcutId = null;
              ai.trackIdx = track.getClosestTrackInfo(ai.pos.x, ai.pos.z, ai.trackIdx, ai.pos.y).sample.index;
            }
            ai.pos.y = info.elevationY;
          }

          for (let oi = 0; oi < track.obstacles.length; oi++) {
            const obs = track.obstacles[oi];
            if (obs.breakerId !== undefined && track.pursuitBreakers[obs.breakerId]?.triggered) continue;
            if (ai.pos.y < obs.y - 1.2 || ai.pos.y > obs.y + obs.height) continue;
            if (Math.hypot(ai.pos.x - obs.x, ai.pos.z - obs.z) < obs.radius + 1.05) {
              obsHits++;
            }
          }
          for (let ti = 0; ti < traffic.length; ti++) {
            const tr = traffic[ti];
            const minD = (tr.isTruck ? 1.55 : 1.25) + 1.05;
            if (Math.hypot(ai.pos.x - tr.pos.x, ai.pos.z - tr.pos.z) < minD) {
              trafHits++;
            }
          }
        }

        // Finish clearing shortcut if AI entered near the 80s boundary
        let extraExitSteps = 0;
        while (ai.activeShortcutId !== null && extraExitSteps < 20 * 120) {
          const tSec = (totalSteps + extraExitSteps) * dt;
          extraExitSteps++;
          ghostPlayer.totalProgress = ai.totalProgress;
          stepAiRacerPhysics(
            ai,
            brain,
            track,
            ghostPlayer,
            [ai],
            traffic,
            [],
            diff,
            { ...DEFAULT_AI_SETTINGS, rubberBanding: 'off', mistakeRate: 0 },
            tuning,
            assists,
            'noon_clear',
            dt,
            dt,
            0,
            [],
            playerCfg,
            { totalLaps: 2, aiLap: lap, raceElapsedSec: tSec },
          );
          const fwdX = -Math.sin(ai.heading);
          const fwdZ = -Math.cos(ai.heading);
          const rgtX = Math.cos(ai.heading);
          const rgtZ = -Math.sin(ai.heading);
          ai.pos.x += (fwdX * ai.forwardSpeed + rgtX * ai.lateralSpeed) * dt;
          ai.pos.z += (fwdZ * ai.forwardSpeed + rgtZ * ai.lateralSpeed) * dt;
          const info = track.getClosestTrackInfo(ai.pos.x, ai.pos.z, ai.trackIdx, ai.pos.y);
          const scHit = track.queryShortcut(ai.pos.x, ai.pos.z, ai.activeShortcutId);
          if (
            !scHit ||
            scHit.distanceSq >= (scHit.shortcut.halfWidth + 4.8) ** 2 ||
            (Math.abs(info.lateralOffset) <= track.barrierHalfWidth - 1.15 &&
              scHit.frac > scHit.shortcut.innerEndFrac &&
              (scHit.frac >= 0.985 || info.lateralOffset * scHit.shortcut.side < track.roadHalfWidth - 0.7))
          ) {
            ai.activeShortcutId = null;
            ai.trackIdx = track.getClosestTrackInfo(ai.pos.x, ai.pos.z, info.sample.index, ai.pos.y).sample.index;
          } else {
            ai.pos.y = scHit.elevationY;
          }
        }

        distByDiff[diff] = dist;
        assert.equal(obsHits, 0, `${tid} ${diff} AI hit track obstacles (${obsHits} frames)`);
        assert.equal(trafHits, 0, `${tid} ${diff} AI collided with traffic (${trafHits} frames)`);
        assert.ok(scFrames > 200, `${tid} ${diff} AI failed to take shortcut cleanly (${scFrames} frames)`);
        assert.equal(ai.activeShortcutId, null, `${tid} ${diff} AI stayed stuck inside shortcut`);
      }

      assert.ok(
        distByDiff.Hard > distByDiff.Easy + 120,
        `${tid} Hard AI (${Math.round(distByDiff.Hard)}m) must outrun Easy (${Math.round(distByDiff.Easy)}m)`,
      );
      assert.ok(
        (distByDiff.Hard / 80) * 3.6 >= 220,
        `${tid} Hard AI average speed (${Math.round((distByDiff.Hard / 80) * 3.6)} km/h) must stay fast`,
      );
    }
  } finally {
    if (prevDoc === undefined) {
      delete (globalThis as { document?: unknown }).document;
    } else {
      (globalThis as { document?: unknown }).document = prevDoc;
    }
  }
});

test('41. 30 FPS and 60 FPS frame pacer maintains steady cadence, 120Hz physics budget, and clean adaptive thresholds', () => {
  // Settings defaults & normalization
  assert.equal(getDefaultDriverSettings().fpsMode, 60);
  assert.equal(normalizeFpsMode(30), 30);
  assert.equal(normalizeFpsMode(60), 60);
  assert.equal(normalizeFpsMode(144), 60);
  assert.equal(normalizeFpsMode(undefined), 60);
  assert.equal(FPS_MODE_SPECS[30].id, 30);
  assert.equal(FPS_MODE_SPECS[60].id, 60);

  // Physics budget preserves Test #20 at 60 FPS while expanding cleanly for 30 FPS (33.3ms frames)
  const budget60 = getPhysicsFrameBudget(60);
  assert.ok(budget60.maxSubsteps <= 4 && budget60.maxFrameDeltaSec <= 0.04);
  const budget30 = getPhysicsFrameBudget(30);
  assert.equal(budget30.maxSubsteps, 5);
  assert.ok(budget30.maxFrameDeltaSec >= 0.04);
  assert.ok(getAdaptivePerfThresholdMs(30) > 35, '30 FPS target (33.3ms) must not trigger adaptive quality downgrade');
  assert.ok(getAdaptivePerfThresholdMs(60) > 18 && getAdaptivePerfThresholdMs(60) < 22);

  // Simulate 5 seconds across 60Hz, jittery 60Hz, 120Hz, and 144Hz rAF loops
  const simulate = (fpsMode: 30 | 60, intervalsMs: number[]) => {
    const pacer = createFramePacerState();
    resetFramePacer(pacer, 1000);
    let now = 1000;
    let rendered = 0;
    const renderDeltas: number[] = [];
    for (let i = 0; i < intervalsMs.length; i++) {
      now += intervalsMs[i];
      const res = stepFramePacer(pacer, now, fpsMode, budget30.maxFrameDeltaSec);
      if (res.shouldRender) {
        rendered++;
        renderDeltas.push(res.rawDeltaSec);
      }
    }
    return { rendered, totalSec: (now - 1000) / 1000, renderDeltas };
  };

  // Jittery 60Hz display (~15.2..18.0ms rAF callbacks for ~5s)
  const jitter60Hz: number[] = [];
  for (let i = 0; i < 300; i++) {
    const jitter = i % 3 === 0 ? -1.4 : i % 3 === 1 ? 0.9 : 0.5;
    jitter60Hz.push(16.6667 + jitter);
  }
  const sim30On60 = simulate(30, jitter60Hz);
  const fps30On60 = sim30On60.rendered / sim30On60.totalSec;
  assert.ok(fps30On60 >= 29 && fps30On60 <= 31, `30 FPS on jittery 60Hz should hold ~30 FPS, got ${fps30On60.toFixed(2)}`);

  const sim60On60 = simulate(60, jitter60Hz);
  const fps60On60 = sim60On60.rendered / sim60On60.totalSec;
  assert.ok(fps60On60 >= 58 && fps60On60 <= 61.5, `60 FPS on jittery 60Hz should hold ~60 FPS without half-rate drops, got ${fps60On60.toFixed(2)}`);

  // 120Hz display (8.333ms rAF callbacks for 5s)
  const steady120Hz = Array.from({ length: 600 }, () => 1000 / 120);
  const sim30On120 = simulate(30, steady120Hz);
  const fps30On120 = sim30On120.rendered / sim30On120.totalSec;
  assert.ok(fps30On120 >= 29.5 && fps30On120 <= 30.5, `30 FPS on 120Hz should lock cleanly, got ${fps30On120.toFixed(2)}`);

  const sim60On120 = simulate(60, steady120Hz);
  const fps60On120 = sim60On120.rendered / sim60On120.totalSec;
  assert.ok(fps60On120 >= 59 && fps60On120 <= 61, `60 FPS on 120Hz should lock cleanly, got ${fps60On120.toFixed(2)}`);

  // 144Hz display (6.944ms rAF callbacks for ~5s)
  const steady144Hz = Array.from({ length: 720 }, () => 1000 / 144);
  const sim30On144 = simulate(30, steady144Hz);
  const fps30On144 = sim30On144.rendered / sim30On144.totalSec;
  assert.ok(fps30On144 >= 29 && fps30On144 <= 31.5, `30 FPS on 144Hz should lock cleanly, got ${fps30On144.toFixed(2)}`);

  const sim60On144 = simulate(60, steady144Hz);
  const fps60On144 = sim60On144.rendered / sim60On144.totalSec;
  assert.ok(fps60On144 >= 57 && fps60On144 <= 62, `60 FPS on 144Hz should lock cleanly, got ${fps60On144.toFixed(2)}`);
});

test('42. Nitrous trail ring buffer interpolates smoothly at 30/60 FPS, decays cleanly, and resets without leaks', () => {
  const core = new NitrousTrailCore(120, 80);

  // Frame 1 at 30 FPS (dt = 33.3ms), car moving along -Z at 70 m/s (~252 km/h)
  const emitters = new Float32Array([-0.38, 0.3, 2.2, 0.38, 0.3, 2.2]);
  core.emitCarTrail({
    emitterCoords: emitters,
    emitterCount: 2,
    carVelX: 0,
    carVelY: 0,
    carVelZ: -70,
    carFwdX: 0,
    carFwdY: 0,
    carFwdZ: -1,
    carRightX: 1,
    carRightZ: 0,
    speedMs: 70,
    dt: 1 / 30,
    mode: 1,
    rateScale: 1.0,
  });
  let stepRes = core.step(1 / 30);
  assert.ok(stepRes.hasActive, 'Ignition should immediately spawn active glow & streak trail particles');
  assert.ok(core.activeGlowCount >= 10 && core.activeStreakCount >= 6);

  // Advance car by 2.33m (one 30 FPS step at 70 m/s) and verify continuous interpolation between prev & cur
  emitters[2] -= 2.3333;
  emitters[5] -= 2.3333;
  const prevGlow = core.activeGlowCount;
  core.emitCarTrail({
    emitterCoords: emitters,
    emitterCount: 2,
    carVelX: 0,
    carVelY: 0,
    carVelZ: -70,
    carFwdX: 0,
    carFwdY: 0,
    carFwdZ: -1,
    carRightX: 1,
    carRightZ: 0,
    speedMs: 70,
    dt: 1 / 30,
    mode: 1,
    rateScale: 1.0,
  });
  stepRes = core.step(1 / 30);
  assert.ok(core.activeGlowCount > prevGlow, 'Continuous 30 FPS emission should add interpolated trail particles');

  // Verify all active glow positions, sizes, alphas, and colors are finite and bounded behind car
  for (let i = 0; i < core.glowCapacity; i++) {
    if (core.glowAlpha[i] <= 0) continue;
    assert.ok(Number.isFinite(core.glowPos[i * 3]) && Number.isFinite(core.glowPos[i * 3 + 2]));
    assert.ok(core.glowSize[i] > 0 && core.glowSize[i] < 3.0);
    assert.ok(core.glowColor[i * 3 + 2] >= core.glowColor[i * 3], 'NOS plasma should remain blue/cyan dominant');
  }

  // Verify sustained emission wraps ring buffer cleanly without exceeding capacity
  for (let f = 0; f < 45; f++) {
    emitters[2] -= 1.15;
    emitters[5] -= 1.15;
    core.emitCarTrail({
      emitterCoords: emitters,
      emitterCount: 2,
      carVelX: 0,
      carVelY: 0,
      carVelZ: -70,
      carFwdX: 0,
      carFwdY: 0,
      carFwdZ: -1,
      carRightX: 1,
      carRightZ: 0,
      speedMs: 70,
      dt: 1 / 60,
      mode: 1,
      rateScale: 0.8,
    });
    core.step(1 / 60);
  }
  assert.ok(core.activeGlowCount <= 120 && core.activeStreakCount <= 80);

  // Stop emitting and step 0.8s: all particles must cleanly expire to zero
  core.resetContinuity();
  for (let f = 0; f < 25; f++) {
    core.step(0.04);
  }
  assert.equal(core.activeGlowCount, 0, 'All glow trail particles should expire cleanly');
  assert.equal(core.activeStreakCount, 0, 'All streak trail particles should expire cleanly');

  // Clear resets immediately
  core.emitSecondaryBurst(0, 0.3, 0, 0, 0, -1, 60, 1.0);
  core.clear();
  assert.equal(core.activeGlowCount, 0);
  assert.equal(core.activeStreakCount, 0);
});

test('Test #43: Upgrade prices & race rewards scale by Car Tier, Price, Difficulty, Heat Level, and Roadblocks Breached', () => {
  const starter = CARS.find((c) => c.id === 'cobalt_gt')!;
  const midTier = CARS.find((c) => c.id === 'skyline_r34')!;
  const hyperTier = CARS.find((c) => c.id === 'carrera_gtx')!;

  const c1Start = getPartUpgradeCost(starter, 1);
  const c1Mid = getPartUpgradeCost(midTier, 1);
  const c1Hyper = getPartUpgradeCost(hyperTier, 1);
  assert.ok(c1Mid > c1Start, `Expected Tier 3 upgrade (${c1Mid}) > Tier 1 (${c1Start})`);
  assert.ok(c1Hyper > c1Mid, `Expected Tier 5 hypercar upgrade (${c1Hyper}) > Tier 3 (${c1Mid})`);
  assert.ok(getPartUpgradeCost(hyperTier, 4) > c1Hyper, 'Higher stage levels must cost strictly more');

  const easyStarterReward = computeRaceRewards({
    mode: 'circuit',
    difficulty: 'Easy',
    won: true,
    busted: false,
    knockedOut: false,
    tollboothExpired: false,
    position: 1,
    carTier: 1,
    carPrice: 0,
    sessionBounty: 1000,
    highestHeat: 1,
    copsTakedowns: 0,
    roadblocksBreached: 0,
    tollboothCheckpoint: 0,
    tollboothTimeLeftMs: 0,
  });

  const expertHyperHeatReward = computeRaceRewards({
    mode: 'circuit',
    difficulty: 'Expert',
    won: true,
    busted: false,
    knockedOut: false,
    tollboothExpired: false,
    position: 1,
    carTier: 5,
    carPrice: hyperTier.price,
    sessionBounty: 18000,
    highestHeat: 5,
    copsTakedowns: 4,
    roadblocksBreached: 3,
    tollboothCheckpoint: 0,
    tollboothTimeLeftMs: 0,
  });

  assert.ok(expertHyperHeatReward.difficultyBonusCash > 0);
  assert.ok(expertHyperHeatReward.prestigeBonusCash > 0);
  assert.ok(expertHyperHeatReward.heatBonusCash > 0);
  assert.ok(
    expertHyperHeatReward.cashEarned > easyStarterReward.cashEarned * 2.5,
    'Expert + Tier 5 + Heat 5 reward should massively exceed Easy Tier 1 starter reward',
  );
  assert.ok(expertHyperHeatReward.bountyEarned > easyStarterReward.bountyEarned);
});

test('Test #44: Hard and Expert AI opponents sustain aggressive corner-exit pace without stalling', () => {
  assert.ok(AI_TUNING_CONFIG.RUBBER_AHEAD_SCALE <= 0.12, 'AI ahead slowdown scale must stay gentle');
  for (const diff of ['Hard', 'Expert'] as const) {
    const profile = DIFFICULTY_AI_PROFILES[diff];
    assert.ok(profile.cornerConfidence >= 1.15, `${diff} cornerConfidence too low`);
  }

  const noop = () => {};
  const fakeCtx = new Proxy(
    {
      fillStyle: '#000',
      strokeStyle: '#000',
      lineWidth: 1,
      font: '12px sans-serif',
      textAlign: 'center',
      createLinearGradient: () => ({ addColorStop: noop }),
      createRadialGradient: () => ({ addColorStop: noop }),
      createPattern: () => null,
      getImageData: (_x: number, _y: number, w: number, h: number) => ({
        data: new Uint8ClampedArray(w * h * 4),
        width: w,
        height: h,
      }),
      measureText: (t: string) => ({ width: t.length * 7 }),
    },
    { get(t: Record<string, unknown>, p: string) { return p in t ? t[p] : noop; } },
  );
  const prevDoc = (globalThis as { document?: unknown }).document;
  (globalThis as { document?: unknown }).document = {
    createElement: () => ({ width: 256, height: 256, style: {}, getContext: () => fakeCtx, toDataURL: () => '' }),
  };

  try {
    const track = buildTrack('rockport_loop', 1, 'noon_clear');
    const rivalSpec = CARS.find((c) => c.id === 'm4_gts')!;
    const playerCfg = getDefaultCarConfig(rivalSpec.id);
    const { tuning, defaultAssists: assists } = HANDLING_PRESETS.balanced;
    const startS = track.samples[0];
    const ai: AiRacerView = {
      id: 'ai_expert_probe',
      name: 'Expert Probe',
      isPlayer: false,
      spec: rivalSpec,
      pos: startS.point.clone(),
      heading: Math.atan2(-startS.tangent.x, -startS.tangent.z),
      forwardSpeed: 0,
      lateralSpeed: 0,
      steerAngle: 0,
      pitch: 0,
      roll: 0,
      airHeight: 0,
      trackIdx: 0,
      totalProgress: 0,
      laneTarget: 0,
      aiSkill: 0.96,
      activeShortcutId: null,
      copSlowdownTimer: 0,
      finished: false,
      knockedOut: false,
      busted: false,
    };
    const ghostPlayer: AiRacerView = {
      ...ai,
      id: 'player',
      isPlayer: true,
      pos: new THREE.Vector3(99999, 0, 99999),
    };
    const brain = createAiBrainState(0, rivalSpec, playerCfg, 'Expert', 1, false, 0, tuning, assists, 'noon_clear', 'rockport_loop');
    const dt = 1 / 120;
    let maxSpeedMs = 0;
    for (let i = 0; i < 420; i++) {
      stepAiRacerPhysics(
        ai,
        brain,
        track,
        ghostPlayer,
        [ai],
        [],
        [],
        'Expert',
        { ...DEFAULT_AI_SETTINGS, rubberBanding: 'off', mistakeRate: 0 },
        tuning,
        assists,
        'noon_clear',
        dt,
        dt,
        0,
        [],
        playerCfg,
        { totalLaps: 2, aiLap: 1, raceElapsedSec: i * dt },
      );
      ai.pos.x += (-Math.sin(ai.heading) * ai.forwardSpeed + Math.cos(ai.heading) * ai.lateralSpeed) * dt;
      ai.pos.z += (-Math.cos(ai.heading) * ai.forwardSpeed - Math.sin(ai.heading) * ai.lateralSpeed) * dt;
      const info = track.getClosestTrackInfo(ai.pos.x, ai.pos.z, ai.trackIdx, ai.pos.y);
      ai.trackIdx = info.sample.index;
      ai.totalProgress = info.sample.progress;
      maxSpeedMs = Math.max(maxSpeedMs, ai.forwardSpeed);
    }
    assert.ok(maxSpeedMs > 48, `Expert AI top pace after 3.5s was too slow (${(maxSpeedMs * 3.6).toFixed(1)} km/h)`);
    assert.equal(brain.mistakeCount, 0, 'Expert AI must not execute artificial slowdown mistakes');
    track.dispose();
  } finally {
    (globalThis as { document?: unknown }).document = prevDoc;
  }
});

test('Test #45: resolveVehicleRampInteraction climbs front mouth cleanly and deflects lateral & rear hits', () => {
  const ramps = [
    {
      position: { x: 0, z: 0 },
      tangent: { x: 0, z: -1 },
      right: { x: 1, z: 0 },
      length: 12,
      halfWidth: 3.0,
      height: 3.2,
      launchAngle: 0.28,
    },
  ];

  // 1. Clean sequential front entry along -Z from mouth (along = 1.8 -> 5.5 -> 11.4 lip)
  const frontMouth = resolveVehicleRampInteraction({
    posX: 0,
    posZ: -1.8,
    airHeight: 0,
    verticalVel: 0,
    forwardSpeed: 45,
    lateralSpeed: 0,
    heading: 0,
    vehicleHalfW: 1.0,
    vehicleHalfL: 2.2,
    nosActive: false,
    allowLipLaunch: true,
    ramps,
  });
  assert.equal(frontMouth.sideOrBackWallHit, false);
  assert.ok(frontMouth.airHeight > 0.1, 'Front mouth entry should climb onto ramp');
  assert.ok(frontMouth.rampSlopePitch > 0, 'Front entry should pitch vehicle up the ramp');

  const frontLip = resolveVehicleRampInteraction({
    posX: 0,
    posZ: -11.4,
    airHeight: 3.0,
    verticalVel: 2.0,
    forwardSpeed: 55,
    lateralSpeed: 0,
    heading: 0,
    vehicleHalfW: 1.0,
    vehicleHalfL: 2.2,
    nosActive: true,
    allowLipLaunch: true,
    ramps,
  });
  assert.equal(frontLip.sideOrBackWallHit, false);
  assert.equal(frontLip.lipLaunched, true, 'Reaching ramp lip at speed should launch cleanly');
  assert.ok(frontLip.verticalVel > 8, 'Lip launch should impart strong upward velocity');

  // 2. Side penetration attempt into the tall middle section (z = -8 => along = 8, lat = 2.8)
  const sideHit = resolveVehicleRampInteraction({
    posX: 2.8,
    posZ: -8,
    airHeight: 0,
    verticalVel: 0,
    forwardSpeed: 30,
    lateralSpeed: -10,
    heading: Math.PI * 0.5, // driving sideways (-X) toward ramp side wall
    vehicleHalfW: 1.0,
    vehicleHalfL: 2.2,
    nosActive: false,
    allowLipLaunch: false,
    ramps,
  });
  assert.equal(sideHit.sideOrBackWallHit, true, 'Hitting ramp side below deck must register solid side collision');
  assert.ok(sideHit.posX > 3.2, `Side collision must push vehicle outside wall (got x=${sideHit.posX.toFixed(2)})`);

  // 3. Rear vertical cliff penetration attempt (driving +Z toward rear lip along = 12.4)
  const rearHit = resolveVehicleRampInteraction({
    posX: 0,
    posZ: -12.4,
    airHeight: 0,
    verticalVel: 0,
    forwardSpeed: 35,
    lateralSpeed: 0,
    heading: Math.PI, // driving +Z into the back cliff
    vehicleHalfW: 1.0,
    vehicleHalfL: 2.2,
    nosActive: false,
    allowLipLaunch: false,
    ramps,
  });
  assert.equal(rearHit.sideOrBackWallHit, true, 'Hitting rear cliff face of ramp must collide solidly');
  assert.ok(rearHit.posZ <= -12.9, `Rear hit must push vehicle behind vertical face (got z=${rearHit.posZ.toFixed(2)})`);
});

test('Test #46: buildCarMesh creates genuinely distinct 3D geometry silhouettes across showroom car models', () => {
  const prevDoc = (globalThis as { document?: unknown }).document;
  const fakeCtx = {
    createRadialGradient: () => ({ addColorStop: () => {} }),
    createLinearGradient: () => ({ addColorStop: () => {} }),
    fillRect: () => {},
    clearRect: () => {},
    fillText: () => {},
    measureText: () => ({ width: 20 }),
    beginPath: () => {},
    arc: () => {},
    fill: () => {},
    stroke: () => {},
    moveTo: () => {},
    lineTo: () => {},
    closePath: () => {},
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    font: '12px sans-serif',
    textAlign: 'center',
  };
  (globalThis as { document?: unknown }).document = {
    createElement: () => ({ width: 128, height: 128, getContext: () => fakeCtx }),
  };

  try {
    const shadowTex = new THREE.Texture();
    const ids = ['golf_gti', 'suprafd_mk4', 'vipera_gts', 'm4_gts', 'carrera_gtx'];
    const signatures = new Set<string>();

    for (const id of ids) {
      const spec = CARS.find((c) => c.id === id)!;
      assert.ok(spec, `Missing car spec for ${id}`);
      const built = buildCarMesh({
        spec,
        paintHex: spec.defaultPaint,
        livery: 'clean',
        rimStyle: 'chrome',
        shadowTexture: shadowTex,
        maxAnisotropy: 1,
        isSoftwareGl: false,
        upgradeLevels: { engineLevel: 1, turboLevel: 1, nitrousLevel: 1, tiresLevel: 1 },
      });

      let totalVerts = 0;
      const box = new THREE.Box3();
      built.bodyGroup.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          totalVerts += m.geometry.attributes.position?.count ?? 0;
          m.geometry.computeBoundingBox();
          if (m.geometry.boundingBox) box.union(m.geometry.boundingBox);
        }
      });
      const size = new THREE.Vector3();
      box.getSize(size);
      const sig = `${Math.round(totalVerts)}_${size.x.toFixed(2)}_${size.y.toFixed(2)}_${size.z.toFixed(2)}`;
      signatures.add(sig);
      built.dispose();
    }

    assert.equal(signatures.size, ids.length, 'Every distinct car model must produce unique 3D mesh signature');
  } finally {
    (globalThis as { document?: unknown }).document = prevDoc;
  }
});

test('Test #47: Camera chase distances pull back cleanly and POV presets clear car cabin bounds', () => {
  // Default chase_far is pulled well back (> 7.8m) and chase_wide goes even wider
  assert.ok(CAMERA_MODE_SPECS.chase_far.baseDist >= 7.8, 'Default chase_far must sit comfortably behind car');
  assert.ok(
    CAMERA_MODE_SPECS.chase_wide.baseDist > CAMERA_MODE_SPECS.chase_far.baseDist &&
      CAMERA_MODE_SPECS.chase_far.baseDist > CAMERA_MODE_SPECS.chase_close.baseDist,
    'Chase camera presets must preserve Wide > Standard > Close distance hierarchy',
  );

  // First-person Bonnet & Bumper modes stay clear of opaque cabin/windshield geometry (zero cockpit view)
  assert.equal((CAMERA_MODE_ORDER as string[]).includes('pov'), false, 'Cockpit/POV camera must not exist');
  assert.equal(CAMERA_MODE_SPECS.hood.isFirstPerson, true);
  assert.ok(CAMERA_MODE_SPECS.hood.mountAhead >= 1.25, 'Bonnet cam must sit ahead of windshield slope');
  assert.ok(CAMERA_MODE_SPECS.bumper.mountAhead >= 2.35, 'Bumper cam must sit clear of front nose');

  // Cycling visits all 5 chase/bonnet/bumper cameras cleanly and migrates legacy 'pov' -> 'hood'
  const visited = new Set<string>();
  let cursor = getDefaultDriverSettings(false).cameraMode;
  assert.equal(cursor, 'chase_far');
  for (let i = 0; i < CAMERA_MODE_ORDER.length; i++) {
    visited.add(cursor);
    cursor = getNextCameraMode(cursor);
  }
  assert.equal(visited.size, CAMERA_MODE_ORDER.length);
  assert.equal(cursor, 'chase_far');
  assert.equal(normalizeCameraMode('pov'), 'hood');
  assert.equal(normalizeCameraMode('chase_wide'), 'chase_wide');
  assert.equal(normalizeCameraMode('invalid_mode'), 'chase_far');
});

test('Test #48: Dynamic AI scaling adapts speed, cornering aggression, and catch-up intensity to player performance & race progress', () => {
  // 1. High-performing player near final stretch escalates AI speed, corner aggression, catch-up, and NOS urgency
  const earlyStruggle = computeDynamicAiScaling({
    difficulty: 'Medium',
    raceProgress: 0.08,
    playerPerfScore: 0.22,
    gapMeters: 90,
    rubberBanding: 'light',
    adaptiveIntensity: true,
  });
  const lateDominance = computeDynamicAiScaling({
    difficulty: 'Medium',
    raceProgress: 0.88,
    playerPerfScore: 0.94,
    gapMeters: 90,
    rubberBanding: 'light',
    adaptiveIntensity: true,
  });
  assert.ok(lateDominance.speedScale > earlyStruggle.speedScale, 'High player performance & late progress must raise AI speedScale');
  assert.ok(lateDominance.cornerAggressionScale > earlyStruggle.cornerAggressionScale, 'Cornering aggression must ramp up under pressure');
  assert.ok(lateDominance.catchUpIntensity > earlyStruggle.catchUpIntensity, 'Catch-up intensity must scale up when trailing a fast player');
  assert.ok(lateDominance.catchUpPaceBonus > earlyStruggle.catchUpPaceBonus, 'Trailing pace bonus must strengthen late in competitive races');
  assert.ok(lateDominance.nosAggressionScale > earlyStruggle.nosAggressionScale, 'NOS urgency must rise when battling strong players');
  assert.ok(lateDominance.mistakeScale < earlyStruggle.mistakeScale, 'Unforced AI mistake frequency must drop in final stretch duels');

  // 2. Difficulty hierarchy holds at matched inputs & Boss bias raises tension
  const easyLate = computeDynamicAiScaling({
    difficulty: 'Easy',
    raceProgress: 0.85,
    playerPerfScore: 0.85,
    gapMeters: 60,
    rubberBanding: 'light',
    adaptiveIntensity: true,
  });
  const expertLate = computeDynamicAiScaling({
    difficulty: 'Expert',
    raceProgress: 0.85,
    playerPerfScore: 0.85,
    gapMeters: 60,
    rubberBanding: 'light',
    adaptiveIntensity: true,
  });
  assert.ok(expertLate.speedScale > easyLate.speedScale && expertLate.cornerAggressionScale > easyLate.cornerAggressionScale);

  // 3. Honors rubberBanding === 'off' and adaptiveIntensity === false strictly
  const noCatchUp = computeDynamicAiScaling({
    difficulty: 'Hard',
    raceProgress: 0.9,
    playerPerfScore: 0.95,
    gapMeters: 120,
    rubberBanding: 'off',
    adaptiveIntensity: true,
  });
  assert.equal(noCatchUp.catchUpIntensity, 1.0);
  assert.equal(noCatchUp.catchUpPaceBonus, 0);

  const staticAi = computeDynamicAiScaling({
    difficulty: 'Hard',
    raceProgress: 0.9,
    playerPerfScore: 0.95,
    gapMeters: 120,
    rubberBanding: 'light',
    adaptiveIntensity: false,
  });
  assert.equal(staticAi.speedScale, 1.0);
  assert.equal(staticAi.cornerAggressionScale, 1.0);
  assert.equal(staticAi.catchUpIntensity, 1.0);

  // 4. Rolling player performance tracker rises on fast/clean boosting and drops cleanly on scrapes/crashes
  let perf = 0.5;
  let penalty = 0;
  for (let i = 0; i < 60; i++) {
    const res = stepPlayerPerformanceScore(perf, penalty, 72, 75, true, false, 0, 0.05);
    perf = res.score;
    penalty = res.crashPenalty;
  }
  assert.ok(perf > 0.78, `Sustained fast clean driving should push perf score > 0.78 (got ${perf.toFixed(2)})`);

  let crashedPerf = perf;
  let crashedPenalty = 0.65;
  for (let i = 0; i < 40; i++) {
    const res = stepPlayerPerformanceScore(crashedPerf, crashedPenalty, 14, 75, false, true, 0.8, 0.05);
    crashedPerf = res.score;
    crashedPenalty = res.crashPenalty;
  }
  assert.ok(crashedPerf < perf - 0.35, `Crashes and off-track stalls must pull perf score down sharply (got ${crashedPerf.toFixed(2)})`);
  assert.equal(computeRaceProgressNormalized(1.5, 1.2, 3), 0.5);
});

test('Test #49: Responsive high-speed turn-in, counter-steer snap, and 60 FPS heavy-jitter pacing', () => {
  // High-speed turn-in remains responsive without excessive numbness while preserving realistic lateral grip
  const dynTurn = createVehicleDynamicsState();
  const outTurn = makeOutput();
  const inTurn = makeBaseStepInput({
    forwardSpeed: 62, // ~223 km/h
    throttleInput: true,
    rawSteerInput: 0.75,
    steerAngle: 0.34,
  });
  for (let i = 0; i < 12; i++) {
    stepVehiclePhysics(dynTurn, inTurn, outTurn);
    inTurn.forwardSpeed = outTurn.forwardSpeed;
    inTurn.lateralSpeed = outTurn.lateralSpeed;
  }
  assert.ok(Math.abs(outTurn.yawRate) > 0.42, `Expected crisp high-speed turn-in yaw > 0.42 rad/s at 223 km/h, got ${outTurn.yawRate.toFixed(3)}`);

  // Severe 60Hz compositor jitter (13.9ms..19.2ms alternating rAF ticks) holds ~60 FPS cleanly without dropping to 30 FPS
  const pacer = createFramePacerState();
  resetFramePacer(pacer, 1000);
  let now = 1000;
  let rendered = 0;
  for (let i = 0; i < 240; i++) {
    const jitter = i % 2 === 0 ? -2.7 : 2.7; // 13.97ms then 19.37ms (~16.67ms mean)
    now += 16.6667 + jitter;
    const step = stepFramePacer(pacer, now, 60, 0.04);
    if (step.shouldRender) rendered++;
  }
  const effectiveFps = rendered / ((now - 1000) / 1000);
  assert.ok(effectiveFps >= 57.5 && effectiveFps <= 61.5, `60 FPS mode must stay smooth under heavy 60Hz jitter (got ${effectiveFps.toFixed(2)} FPS)`);
});

test('Test #50: Overtake momentum tracker and 3-sector lap split timer award passes and compute PB deltas accurately', () => {
  const ovState = createOvertakeTrackerState(4);
  // 1. Launch scramble (< 2.2s) ignores position shuffle
  const early = stepOvertakeTracker(ovState, 2, 1200, 34, 0.1);
  assert.equal(early.triggered, false);
  assert.equal(ovState.totalOvertakes, 0);

  // 2. Clean overtake from P2 -> P1 after scramble awards +8% NOS + P1 bonus bounty & enters cooldown
  const passToP1 = stepOvertakeTracker(ovState, 1, 5200, 46, 0.1);
  assert.equal(passToP1.triggered, true);
  assert.equal(passToP1.passedCount, 1);
  assert.equal(passToP1.newPosition, 1);
  assert.equal(passToP1.nosBonus, 8);
  assert.equal(passToP1.baseBounty, 600);
  assert.equal(ovState.totalOvertakes, 1);

  // 3. Quick oscillation within 1.85s cooldown must not farm points
  stepOvertakeTracker(ovState, 2, 5400, 44, 0.1);
  const blocked = stepOvertakeTracker(ovState, 1, 5600, 45, 0.1);
  assert.equal(blocked.triggered, false);

  // 4. 3-sector lap split timing records lap 1 baseline then negative PB / positive slower splits on lap 2
  const sec = createSectorSplitState();
  const s1L1 = stepSectorSplit(sec, 0.34, false, 10000);
  assert.equal(s1L1.completedSector, 1);
  assert.equal(s1L1.isPersonalBest, true);

  const s2L1 = stepSectorSplit(sec, 0.67, false, 22000); // 12.0s S2
  assert.equal(s2L1.completedSector, 2);

  const s3L1 = stepSectorSplit(sec, 0.01, true, 35000); // 13.0s S3
  assert.equal(s3L1.completedSector, 3);

  // Lap 2 S1 faster by 1.2s -> -1200ms PB
  const s1L2 = stepSectorSplit(sec, 0.34, false, 43800); // 8.8s vs 10.0s
  assert.equal(s1L2.completedSector, 1);
  assert.equal(s1L2.isPersonalBest, true);
  assert.equal(s1L2.deltaMs, -1200);

  // Lap 2 S2 slower by 0.8s -> +800ms
  const s2L2 = stepSectorSplit(sec, 0.67, false, 56600); // 12.8s vs 12.0s
  assert.equal(s2L2.completedSector, 2);
  assert.equal(s2L2.isPersonalBest, false);
  assert.equal(s2L2.deltaMs, 800);
});

test('Test #51: Rear-view threat radar, micro-hitstop freeze, and NOS redline ignition surge behave deterministically', () => {
  // Forward along -Z, Right along +X
  const threat = selectNearestRearThreat(0, -1, 1, 0, 0, -45, [
    { kind: 'rival', name: 'RAZOR', dx: -2.6, dz: 14, vx: 0, vz: -52 }, // left behind closing fast
    { kind: 'cop', name: 'RPD UNIT', dx: 2.2, dz: 12, vx: 0, vz: -53 }, // right behind closer + cop bias
    { kind: 'rival', name: 'AHEAD CAR', dx: 0, dz: -15, vx: 0, vz: -48 }, // ahead -> ignored
    { kind: 'cop', name: 'FAR COP', dx: 0, dz: 40, vx: 0, vz: -60 }, // >28m behind -> ignored
  ]);
  assert.ok(threat !== null);
  assert.equal(threat.kind, 'cop');
  assert.equal(threat.side, 'right');
  assert.equal(threat.closing, true);
  assert.ok(threat.distanceM >= 11 && threat.distanceM <= 13);

  // Hitstop timer freezes physics for 45ms then resumes
  const h1 = stepHitstopTimer(0.045, 0.016);
  assert.equal(h1.frozen, true);
  assert.ok(Math.abs(h1.nextTimerSec - 0.029) < 0.0001);
  const h2 = stepHitstopTimer(h1.nextTimerSec, 0.04);
  assert.equal(h2.frozen, true);
  assert.equal(h2.nextTimerSec, 0);
  const h3 = stepHitstopTimer(h2.nextTimerSec, 0.016);
  assert.equal(h3.frozen, false);

  // NOS ignition surge grants stronger kick & shockwave at redline RPM >= 0.78
  const midSurge = evaluateNosIgnitionSurge(0.55, 3, 45);
  const redlineSurge = evaluateNosIgnitionSurge(0.84, 4, 45);
  assert.equal(midSurge.redlineBonus, false);
  assert.equal(redlineSurge.redlineBonus, true);
  assert.ok(redlineSurge.speedKickMs > midSurge.speedKickMs);
  assert.ok(redlineSurge.shockwaveScale > midSurge.shockwaveScale);
});

test('Test #52: Hard & Expert rules strictly penalize wall-riding/damage, cut free rewinds/NOS, spawn oncoming lanes, and eliminate AI mercy slowdowns', () => {
  const easyRules = getDifficultyChallengeRules('Easy');
  const hardRules = getDifficultyChallengeRules('Hard');
  const expertRules = getDifficultyChallengeRules('Expert');

  assert.equal(easyRules.rewindsAllowed, 3);
  assert.equal(hardRules.rewindsAllowed, 1);
  assert.equal(expertRules.rewindsAllowed, 0);

  assert.ok(hardRules.passiveNosRegenScale <= 0.5 && expertRules.passiveNosRegenScale < hardRules.passiveNosRegenScale);
  assert.ok(hardRules.wallScrubLight < easyRules.wallScrubLight);
  assert.ok(hardRules.wallGrindDragPerSec > easyRules.wallGrindDragPerSec);
  assert.ok(expertRules.playerDamageMult > hardRules.playerDamageMult && hardRules.playerDamageMult > easyRules.playerDamageMult);
  assert.ok(expertRules.damageDragMax > hardRules.damageDragMax && hardRules.damageDragMax > easyRules.damageDragMax);
  assert.ok(expertRules.alignmentPullMax > hardRules.alignmentPullMax && hardRules.alignmentPullMax > 0);
  assert.equal(easyRules.totaledDamageThreshold, null);
  assert.ok(hardRules.totaledDamageThreshold !== null && expertRules.totaledDamageThreshold !== null);
  assert.ok(expertRules.totaledDamageThreshold! <= hardRules.totaledDamageThreshold!);
  assert.ok(expertRules.bustRateMult > hardRules.bustRateMult && hardRules.bustRateMult > easyRules.bustRateMult);

  // Oncoming traffic spawns strictly on negative (left) lane offsets when oncomingFraction > 0
  const trafficSlots = generateTrafficSpawnSlots(40, 1200, 14, hardRules.oncomingTrafficFraction);
  const oncomingSlots = trafficSlots.filter((s) => s.isOncoming);
  const sameDirSlots = trafficSlots.filter((s) => !s.isOncoming);
  assert.ok(oncomingSlots.length >= 10 && oncomingSlots.length <= 24, `Expected oncoming mix, got ${oncomingSlots.length}`);
  assert.ok(sameDirSlots.length > 0);
  for (const opp of oncomingSlots) {
    assert.ok(opp.laneOffset < 0, `Oncoming car must be in left lane (<0), got ${opp.laneOffset}`);
  }
  for (const same of sameDirSlots) {
    assert.ok(same.laneOffset > 0, `Same-direction car when oncoming is active must stay right (>0), got ${same.laneOffset}`);
  }

  // Hard & Expert AI never slow down when ahead of the player
  assert.equal(computeRubberBandTargetMultiplier(-180, 'Hard', 'light'), 1.0);
  assert.equal(computeRubberBandTargetMultiplier(-180, 'Expert', 'classic'), 1.0);
  assert.ok(computeRubberBandTargetMultiplier(160, 'Hard', 'light') >= 1.32);
  assert.ok(computeRubberBandTargetMultiplier(160, 'Expert', 'light') >= 1.40);

  // Hard & Expert dynamic scaling exceeds Easy
  const hardScale = computeDynamicAiScaling({
    difficulty: 'Hard',
    raceProgress: 0.7,
    playerPerfScore: 0.85,
    gapMeters: 80,
    rubberBanding: 'light',
    adaptiveIntensity: true,
    isBoss: false,
  });
  const easyScale = computeDynamicAiScaling({
    difficulty: 'Easy',
    raceProgress: 0.7,
    playerPerfScore: 0.85,
    gapMeters: 80,
    rubberBanding: 'light',
    adaptiveIntensity: true,
    isBoss: false,
  });
  assert.ok(hardScale.speedScale > easyScale.speedScale);
  assert.ok(hardScale.cornerAggressionScale > easyScale.cornerAggressionScale);

  // Default driver settings persist difficultyMode cleanly
  const defSettings = getDefaultDriverSettings(false);
  assert.equal(defSettings.difficultyMode, 'auto');
});

test('Test #53 (Phase 1): Minimal assists, 7-surface penalties, unified input curve, threshold > panic braking, and Heat 1-5 pursuit fairness', () => {
  // 1. Minimal assists only: Racing Line + ABS across all presets
  for (const preset of Object.values(HANDLING_PRESETS)) {
    const keys = Object.keys(preset.defaultAssists).sort();
    assert.deepEqual(keys, ['abs', 'racingLine']);
  }

  // 2. All 7 surfaces exist and leaving dry asphalt costs grip & adds rolling drag
  const surfaces: SurfaceType[] = ['asphalt', 'wet_asphalt', 'gravel', 'grass', 'dirt', 'mud', 'sand'];
  const dry = SURFACE_MODIFIERS.asphalt;
  for (const s of surfaces) {
    const spec = SURFACE_MODIFIERS[s];
    assert.ok(spec, `Missing surface ${s}`);
    if (s !== 'asphalt') {
      assert.ok(spec.gripMultiplier < dry.gripMultiplier, `${s} must have lower grip than asphalt`);
      assert.ok(spec.rollingResistance > dry.rollingResistance, `${s} must cost more rolling drag than asphalt`);
    }
  }

  // 3. Single shared input-intent curve is symmetric, bounded, and smooth
  const fullLeft = mapUnifiedDrivingIntent(1, 1, 0);
  const fullRight = mapUnifiedDrivingIntent(-1, 1, 0);
  const halfSteer = mapUnifiedDrivingIntent(0.5, 0.5, 0.5);
  assert.equal(fullLeft.steer, 1);
  assert.equal(fullRight.steer, -1);
  assert.ok(Math.abs(halfSteer.steer) < 0.5 && halfSteer.steer > 0.35);
  assert.ok(halfSteer.throttle > 0.4 && halfSteer.brake > 0.4);

  // 4. Threshold braking stops shorter than panic lockup braking without ABS
  const thFactor = computeBrakeFrictionFactor(0.80, false, 0);
  const panicFactor = computeBrakeFrictionFactor(1.0, false, 0);
  const absFactor = computeBrakeFrictionFactor(1.0, true, 0);
  assert.equal(thFactor.locked, false);
  assert.equal(panicFactor.locked, true);
  assert.equal(absFactor.locked, false);
  assert.ok(thFactor.frictionMult > panicFactor.frictionMult);

  const simulateStoppingDistance = (brakeAxis: number, absEnabled: boolean): number => {
    const dyn = createVehicleDynamicsState();
    let speed = 55; // ~198 km/h
    let dist = 0;
    const out: VehicleStepOutput = {
      forwardSpeed: speed,
      lateralSpeed: 0,
      yawRate: 0,
      heaveOffset: 0,
      targetPitch: 0,
      targetRoll: 0,
      wheelspinIntensity: 0,
      surface: 'asphalt',
      absActive: false,
      tcsActive: false,
    };
    for (let i = 0; i < 600 && speed > 0.5; i++) {
      const inp = makeBaseStepInput({
        forwardSpeed: speed,
        throttleInput: false,
        brakeInput: true,
        throttleAxis: 0,
        brakeAxis,
        assists: { abs: absEnabled, racingLine: false },
      });
      stepVehiclePhysics(dyn, inp, out);
      speed = out.forwardSpeed;
      dist += Math.max(0, speed) * FIXED_PHYSICS_DT;
    }
    return dist;
  };
  const thresholdDist = simulateStoppingDistance(0.80, false);
  const panicDist = simulateStoppingDistance(1.0, false);
  const absDist = simulateStoppingDistance(1.0, true);
  assert.ok(
    thresholdDist < panicDist - 5.0,
    `Threshold braking (${thresholdDist.toFixed(1)}m) must stop faster than panic lockup (${panicDist.toFixed(1)}m)`,
  );
  assert.ok(
    absDist < panicDist - 2.0,
    `ABS (${absDist.toFixed(1)}m) must outperform locked panic braking (${panicDist.toFixed(1)}m)`,
  );

  // 5. Heat 1-5 escalation, Ram Bar advantage, chopper sweep escape window, 8-cop cap, and zero cash bust fine
  assert.equal(MAX_ACTIVE_POLICE_UNITS, 8);
  for (let h = 1; h <= 5; h++) {
    const spec = HEAT_POLICE_SPECS[h];
    assert.ok(spec.desiredUnitsMax <= MAX_ACTIVE_POLICE_UNITS);
    if (h > 1) {
      assert.ok(spec.topSpeedKmh > HEAT_POLICE_SPECS[h - 1].topSpeedKmh);
      assert.ok(spec.pitAggression > HEAT_POLICE_SPECS[h - 1].pitAggression);
    }
  }
  assert.ok(RAM_BAR_TAKEDOWN_MULT < 1 && RAM_BAR_SPEED_RETENTION > 0.88);
  assert.ok(CHOPPER_SWEEP_LOCK_WINDOW_SEC < CHOPPER_SWEEP_PERIOD_SEC, 'Heat 4-5 chopper must leave periodic escape sweep gap');

  // Every track offers >= 2 escape tools (cooldown zones + pursuit breakers)
  const prevDoc53 = (globalThis as { document?: unknown }).document;
  const noop53 = () => {};
  const fakeCtx53 = new Proxy(
    {
      fillStyle: '#000',
      createLinearGradient: () => ({ addColorStop: noop53 }),
      createRadialGradient: () => ({ addColorStop: noop53 }),
      createPattern: () => null,
      getImageData: (_x: number, _y: number, w: number, h: number) => ({
        data: new Uint8ClampedArray(w * h * 4),
        width: w,
        height: h,
      }),
      measureText: (t: string) => ({ width: t.length * 7 }),
    },
    { get(t: Record<string, unknown>, p: string) { return p in t ? t[p] : noop53; } },
  );
  (globalThis as { document?: unknown }).document = {
    createElement: () => ({ width: 512, height: 512, style: {}, getContext: () => fakeCtx53, toDataURL: () => '' }),
  };
  try {
    for (const tr of TRACKS) {
      const built = buildTrack(tr.id, 1, 'golden_dusk');
      const escapeTools = built.cooldownZones.length + built.pursuitBreakers.length;
      assert.ok(built.cooldownZones.length >= 2 && escapeTools >= 4, `Track ${tr.id} must have >=2 cooldown zones & breakers`);
      built.dispose();
    }
  } finally {
    (globalThis as { document?: unknown }).document = prevDoc53;
  }

  // Busted = hard fail with zero cash fine deducted
  const bustedReward = computeRaceRewards({
    mode: 'pursuit',
    difficulty: 'Hard',
    won: false,
    busted: true,
    knockedOut: false,
    tollboothExpired: false,
    position: 1,
    carTier: 2,
    carPrice: 45000,
    sessionBounty: 12000,
    highestHeat: 4,
    copsTakedowns: 3,
    roadblocksBreached: 1,
    tollboothCheckpoint: 0,
    tollboothTimeLeftMs: 0,
  });
  assert.equal(bustedReward.cashEarned, 0);
});

test('Test #54 (Phase 2): Destruction 2.0 6-system physics impact, radiator boilover, gradual service-bay repair & HUD warnings', () => {
  const { tuning } = HANDLING_PRESETS.balanced;
  const runBrakeStopDist = (brakeMult: number) => {
    const dyn = createVehicleDynamicsState();
    let v = 50;
    let dist = 0;
    const out: VehicleStepOutput = {
      forwardSpeed: v,
      lateralSpeed: 0,
      yawRate: 0,
      heaveOffset: 0,
      targetPitch: 0,
      targetRoll: 0,
      wheelspinIntensity: 0,
      surface: 'asphalt',
      absActive: false,
      tcsActive: false,
    };
    const inp: VehicleStepInput = {
      dt: 1 / 60,
      rawDt: 1 / 60,
      forwardSpeed: v,
      lateralSpeed: 0,
      steerAngle: 0,
      rawSteerInput: 0,
      throttleInput: false,
      brakeInput: true,
      handbrakeInput: false,
      throttleAxis: 0,
      brakeAxis: 0.82,
      nosActive: false,
      driftBoostActive: false,
      drafting: false,
      airborne: false,
      spikedTimer: 0,
      isSpeedbreaker: false,
      baseMaxMs: 80,
      maxForwardMs: 85,
      accelStat: 75,
      handlingStat: 75,
      bodyStyle: 'coupe',
      upcomingTurnSeverity: 0,
      lateralOffset: 0,
      roadHalfWidth: 11,
      inShortcut: false,
      shortcutLateral: 0,
      shortcutHalfWidth: 5,
      environment: 'noon_clear',
      trackId: 'rockport_loop',
      brakeEfficiencyMult: brakeMult,
      tuning,
      assists: { abs: true, racingLine: false },
    };
    for (let s = 0; s < 300 && v > 0.5; s++) {
      inp.forwardSpeed = v;
      stepVehiclePhysics(dyn, inp, out);
      v = out.forwardSpeed;
      dist += Math.max(0, v) / 60;
    }
    return dist;
  };

  // 1. Engine, Steering, Brakes, Radiator, Tyres, Body all produce distinct measurable consequences
  const cleanState = createVehicleDamageState();
  const cleanMods = computeDamagePhysicsModifiers(cleanState, 1.0, 45);
  assert.equal(cleanMods.summaryPercent, 0);
  assert.equal(cleanMods.accelMult, 1);
  assert.equal(cleanMods.brakeMult, 1);
  assert.equal(cleanMods.tyreWobbleRad, 0);
  assert.equal(cleanMods.aeroDragMult, 1);

  const engDmg = createVehicleDamageState();
  engDmg.engine = 0.75;
  const engMods = computeDamagePhysicsModifiers(engDmg, 1.0, 45);
  assert.ok(engMods.accelMult < 0.76 && engMods.topSpeedMult < 0.88, 'Damaged engine must cut accel & top speed');

  const steerDmg = createVehicleDamageState();
  steerDmg.steering = 0.75;
  steerDmg.pullSign = -1;
  const steerMods = computeDamagePhysicsModifiers(steerDmg, 1.0, 45);
  assert.ok(steerMods.alignmentPullRad < -0.04 && steerMods.steerAuthorityMult < 0.80, 'Steering damage must pull & reduce authority');

  const brakeDmg = createVehicleDamageState();
  brakeDmg.brakes = 0.80;
  const brakeMods = computeDamagePhysicsModifiers(brakeDmg, 1.0, 45);
  assert.ok(brakeMods.brakeMult < 0.68, 'Damaged brakes must cut brakeMult');
  assert.ok(runBrakeStopDist(brakeMods.brakeMult) > runBrakeStopDist(1.0) + 12, 'Damaged brakes must measurably lengthen stopping distance');

  const tyreDmg = createVehicleDamageState();
  tyreDmg.tyres = 0.85;
  const tyreModsA = computeDamagePhysicsModifiers(tyreDmg, 0.05, 50);
  const tyreModsB = computeDamagePhysicsModifiers(tyreDmg, 0.21, 50);
  assert.ok(tyreModsA.lateralGripMult < 0.75, 'Shredded tyres must cut lateral grip');
  assert.ok(Math.abs(tyreModsA.tyreWobbleRad - tyreModsB.tyreWobbleRad) > 0.02, 'Shredded tyres must inject speed wobble');

  const bodyDmg = createVehicleDamageState();
  bodyDmg.body = 0.80;
  const bodyMods = computeDamagePhysicsModifiers(bodyDmg, 1.0, 50);
  assert.ok(bodyMods.aeroDragMult > 1.35, 'Body damage must raise aero drag');

  // 2. Radiator damage causes coolant boilover under sustained throttle + NOS & drops power
  const radDmg = createVehicleDamageState();
  applyImpactToDamageState(radDmg, 0.1, 0.85, 0.7, false);
  assert.ok(radDmg.radiator > 0.5 && radDmg.engine > 0.4, 'Front collision must damage radiator & engine');
  for (let i = 0; i < 60 * 10; i++) {
    stepDamageThermalAndEffects(radDmg, {
      dt: 1 / 60,
      throttleAxis: 1,
      nosActive: true,
      brakeAxis: 0,
      speedMps: 55,
      inServiceBay: false,
    });
  }
  const radMods = computeDamagePhysicsModifiers(radDmg, 10, 55);
  assert.ok(radMods.overheatActive && radDmg.coolantTemp >= 0.82, 'Damaged radiator must overheat under NOS load');
  const radWarn = getPrimaryDamageWarning(radDmg);
  assert.ok(radWarn && /radiator|hot|boil/i.test(radWarn.headline), 'HUD warning must explain failing radiator/overheat in plain language');

  // 3. Gradual service bay repair (NOT instant mid-race fix)
  const beforePct = computeDamageSummaryPercent(radDmg);
  const oneTick = repairDamageGradually(radDmg, 1 / 60, 'service_bay');
  assert.ok(oneTick.repairedAny && !oneTick.fullyRepaired, 'Single frame in service bay must not instantly fix car');
  for (let i = 0; i < 60 * 6; i++) {
    repairDamageGradually(radDmg, 1 / 60, 'service_bay');
  }
  const afterPct = computeDamageSummaryPercent(radDmg);
  assert.ok(afterPct < beforePct && afterPct === 0 && radDmg.coolantTemp < 0.4, 'Sustained service bay stay must fully restore & cool car');

  // 4. Every track provides >= 2 drivable service bays cleanly
  const prevDoc54 = (globalThis as { document?: unknown }).document;
  const noop54 = () => {};
  const fakeCtx54 = new Proxy(
    {
      fillStyle: '#000',
      createLinearGradient: () => ({ addColorStop: noop54 }),
      createRadialGradient: () => ({ addColorStop: noop54 }),
      createPattern: () => null,
      getImageData: (_x: number, _y: number, w: number, h: number) => ({
        data: new Uint8ClampedArray(w * h * 4),
        width: w,
        height: h,
      }),
      measureText: (t: string) => ({ width: t.length * 7 }),
    },
    { get(t: Record<string, unknown>, p: string) { return p in t ? t[p] : noop54; } },
  );
  (globalThis as { document?: unknown }).document = {
    createElement: () => ({ width: 512, height: 512, style: {}, getContext: () => fakeCtx54, toDataURL: () => '' }),
  };
  try {
    for (const tr of TRACKS) {
      const built = buildTrack(tr.id, 1, 'noon_clear');
      assert.ok(built.serviceBays.length >= 2, `Track ${tr.id} must have >=2 service bays`);
      built.dispose();
    }
  } finally {
    (globalThis as { document?: unknown }).document = prevDoc54;
  }
});

test('Test #55 (Phase 3): Every buyable car has a unique 3D silhouette, upgrade trade-offs are measurable & painter propagates to replay', () => {
  const prevDoc = (globalThis as { document?: unknown }).document;
  const fakeCtx = {
    createRadialGradient: () => ({ addColorStop: () => {} }),
    createLinearGradient: () => ({ addColorStop: () => {} }),
    fillRect: () => {},
    clearRect: () => {},
    fillText: () => {},
    measureText: () => ({ width: 20 }),
    beginPath: () => {},
    arc: () => {},
    fill: () => {},
    stroke: () => {},
    moveTo: () => {},
    lineTo: () => {},
    closePath: () => {},
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    font: '12px sans-serif',
    textAlign: 'center',
  };
  (globalThis as { document?: unknown }).document = {
    createElement: () => ({ width: 128, height: 128, getContext: () => fakeCtx }),
  };

  try {
    const shadowTex = new THREE.Texture();
    const buyableCars = CARS.filter((c) => !c.bossOnly);
    assert.ok(buyableCars.length >= 13, 'Dealership must feature 13+ buyable street cars');

    // 1. Every single buyable car builds a distinct 3D mesh signature (no duplicate/recolor silhouettes)
    const signatures = new Set<string>();
    for (const spec of buyableCars) {
      const built = buildCarMesh({
        spec,
        paintHex: spec.defaultPaint,
        livery: 'clean',
        rimStyle: 'chrome',
        shadowTexture: shadowTex,
        maxAnisotropy: 1,
        isSoftwareGl: false,
        upgradeLevels: { engineLevel: 1, turboLevel: 1, nitrousLevel: 1, tiresLevel: 1 },
      });
      let totalVerts = 0;
      const box = new THREE.Box3();
      built.bodyGroup.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          totalVerts += m.geometry.attributes.position?.count ?? 0;
          m.geometry.computeBoundingBox();
          if (m.geometry.boundingBox) box.union(m.geometry.boundingBox);
        }
      });
      const size = new THREE.Vector3();
      box.getSize(size);
      const sig = `${Math.round(totalVerts)}_${size.x.toFixed(2)}_${size.y.toFixed(2)}_${size.z.toFixed(2)}`;
      assert.ok(!signatures.has(sig), `Duplicate 3D silhouette detected for buyable car ${spec.id} (${sig})`);
      signatures.add(sig);
      built.dispose();
    }
    assert.equal(signatures.size, buyableCars.length);

    // 2. Every upgrade stage brings measurable trade-offs (power vs weight vs grip vs cooling)
    const s15 = buyableCars.find((c) => c.id === 'silvia_s15')!;
    const stockCfg = getDefaultCarConfig(s15.id);
    const stockStats = computeEffectiveStats(s15, stockCfg);

    const powerBuild = computeEffectiveStats(s15, { ...stockCfg, engineLevel: 5, turboLevel: 5 });
    assert.ok(powerBuild.topSpeedKmh > stockStats.topSpeedKmh + 60, 'Engine/Turbo must add significant top speed');
    assert.ok(powerBuild.weightKg > stockStats.weightKg + 100, 'Engine/Turbo upgrades must add real mass (weight trade-off)');
    assert.ok(powerBuild.coolingRating < stockStats.coolingRating - 20, 'Heavy power upgrades must tax cooling rating');

    const gripBuild = computeEffectiveStats(s15, { ...stockCfg, tiresLevel: 5 });
    assert.ok(gripBuild.gripRating > stockStats.gripRating + 20, 'Tires upgrade must measurably raise grip');
    assert.ok(gripBuild.topSpeedKmh < stockStats.topSpeedKmh, 'High-downforce tires must introduce slight aero top-speed drag trade-off');
    assert.ok(gripBuild.aeroDragTradeoff > 1.1, 'Tires aero stage must increase aeroDragTradeoff');

    const coolerBuild = computeEffectiveStats(s15, { ...stockCfg, engineLevel: 5, turboLevel: 5, nitrousLevel: 5 });
    assert.ok(coolerBuild.coolingRating > powerBuild.coolingRating + 15, 'Nitrous + Cooler kit must restore cooling headroom');

    // 3. Garage painter & aero modifications reflect cleanly on both race cars and ghost replay cars
    const customPaintCfg = normalizeCarConfig(
      {
        carId: s15.id,
        paintHex: '#A855F7',
        paintFinish: 'matte',
        livery: 'drift_camo',
        bodyKit: 'gt_race',
        spoilerStyle: 'chassis_mount',
        rimDesign: 'turbofan',
        underglowHex: '#22D3EE',
        stanceHeight: -1,
        camberDeg: 4,
      },
      s15.id,
    );
    const ghostCustom = buildGhostCarMesh(s15, shadowTex, 1, false, customPaintCfg);
    const ghostStock = buildGhostCarMesh(s15, shadowTex, 1, false, stockCfg);
    let customVerts = 0;
    let stockVerts = 0;
    ghostCustom.bodyGroup.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) customVerts += (o as THREE.Mesh).geometry.attributes.position?.count ?? 0;
    });
    ghostStock.bodyGroup.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) stockVerts += (o as THREE.Mesh).geometry.attributes.position?.count ?? 0;
    });
    assert.equal(ghostCustom.paintHex, '#A855F7');
    assert.notEqual(customVerts, stockVerts, 'Custom bodykit/wing painter changes must visibly modify ghost replay geometry');
    ghostCustom.dispose();
    ghostStock.dispose();
  } finally {
    (globalThis as { document?: unknown }).document = prevDoc;
  }
});

test('56. Phase 4 Drift career 2.0: clean banking vs impact shred, ranks, mission routing 7k->24k, clean vs messy payouts', () => {
  // 1. Chain banking & safe banked score under impact shredding
  const chain = createDriftChainState(14000, 110000);
  assert.equal(chain.rank, 'Rookie');
  assert.equal(chain.bankedScore, 0);

  // Slide cleanly for 3.2 seconds -> builds open atRiskScore & multiplier > 1
  for (let i = 0; i < 32; i++) {
    stepDriftChain(chain, {
      isDrifting: true,
      forwardSpeedMs: 36,
      lateralSpeedMs: 9.5,
      dt: 0.1,
    });
  }
  assert.ok(chain.atRiskScore > 3000, `Expected substantial open at-risk drift chain, got ${chain.atRiskScore}`);
  assert.ok(chain.multiplier >= 2.0, `Expected multiplier climb >= 2.0, got ${chain.multiplier}`);
  assert.equal(chain.bankedScore, 0, 'Unbanked open points must remain at risk until clean exit');

  // Straighten out cleanly past transition grace -> banks safely into bankedScore
  let bankedEvent = 0;
  for (let i = 0; i < 16; i++) {
    const res = stepDriftChain(chain, {
      isDrifting: false,
      forwardSpeedMs: 38,
      lateralSpeedMs: 0.5,
      dt: 0.1,
    });
    bankedEvent += res.bankedThisTick;
  }
  assert.ok(bankedEvent > 3000);
  const safeBankedAfterFirstChain = chain.bankedScore;
  assert.equal(safeBankedAfterFirstChain, bankedEvent);
  assert.equal(chain.atRiskScore, 0);
  assert.equal(chain.cleanBankedChains, 1);

  // Start second drift chain, then crash -> atRiskScore is shredded while safeBankedAfterFirstChain stays intact
  for (let i = 0; i < 20; i++) {
    stepDriftChain(chain, {
      isDrifting: true,
      forwardSpeedMs: 34,
      lateralSpeedMs: 8.8,
      dt: 0.1,
    });
  }
  const beforeImpactRisk = chain.atRiskScore;
  assert.ok(beforeImpactRisk > 1500);
  const shred = shredDriftChain(chain);
  assert.ok(shred.lostPoints >= beforeImpactRisk - 1);
  assert.equal(chain.atRiskScore, 0, 'Impact must shred open at-risk chain to 0');
  assert.equal(chain.multiplier, 1, 'Impact must reset combo multiplier to 1');
  assert.equal(chain.impactsShredded, 1);
  assert.equal(chain.bankedScore, safeBankedAfterFirstChain, 'Already-banked score must remain 100% safe on impact');

  // 2. Style rank ladder progression Rookie -> Hustler -> Runner -> Ace -> Legend
  assert.equal(resolveDriftStyleRank(500), 'Rookie');
  assert.equal(resolveDriftStyleRank(3000), 'Hustler');
  assert.equal(resolveDriftStyleRank(7000), 'Runner');
  assert.equal(resolveDriftStyleRank(12500), 'Ace');
  assert.equal(resolveDriftStyleRank(19500), 'Legend');

  // 3. Target scaler early (7k) -> endgame (24k) + all drift missions route to 'drift' mode
  assert.equal(getDriftMissionTargetScore(15, 'Easy'), 7000);
  assert.equal(getDriftMissionTargetScore(2, 'Easy'), 24000);
  const driftMissions = NFS_MISSIONS.filter((m) => m.type === 'drift_showdown');
  assert.ok(driftMissions.length >= 8, `Expected >= 8 drift_showdown missions, got ${driftMissions.length}`);
  const earlyTarget = Math.min(...driftMissions.map((m) => m.targetDriftScore ?? Infinity));
  const lateTarget = Math.max(...driftMissions.map((m) => m.targetDriftScore ?? 0));
  assert.equal(earlyTarget, 7000);
  assert.equal(lateTarget, 24000);
  for (const m of driftMissions) {
    assert.equal(resolveMissionRaceMode(m.type), 'drift', `${m.id} must launch dedicated drift mode`);
    assert.ok((m.targetDriftScore ?? 0) >= 7000 && (m.targetDriftScore ?? 0) <= 24000);
    assert.ok((m.driftTimeLimitSec ?? 0) >= 90);
  }

  // 4. Clean vs messy run produce clearly different payouts
  const cleanBreakdown = computeDriftCashBonus(18500, 14000, 'Legend', 0, true);
  const messyBreakdown = computeDriftCashBonus(9200, 14000, 'Runner', 4, false);
  assert.ok(cleanBreakdown.cleanRunBonusCash > 0);
  assert.equal(messyBreakdown.cleanRunBonusCash, 0);
  assert.ok(
    cleanBreakdown.totalCash > messyBreakdown.totalCash * 2.5,
    `Clean drift run (${cleanBreakdown.totalCash}) should pay massively more than messy failed run (${messyBreakdown.totalCash})`,
  );

  const rewardClean = computeRaceRewards({
    mode: 'drift',
    difficulty: 'Medium',
    won: true,
    busted: false,
    knockedOut: false,
    tollboothExpired: false,
    position: 1,
    carTier: 2,
    carPrice: 55000,
    sessionBounty: 1500,
    highestHeat: 1,
    copsTakedowns: 0,
    roadblocksBreached: 0,
    tollboothCheckpoint: 0,
    tollboothTimeLeftMs: 0,
    driftBankedScore: 18500,
    driftTargetScore: 14000,
    driftRank: 'Legend',
    driftImpactsShredded: 0,
  });
  const rewardMessy = computeRaceRewards({
    mode: 'drift',
    difficulty: 'Medium',
    won: false,
    busted: false,
    knockedOut: false,
    tollboothExpired: false,
    position: 1,
    carTier: 2,
    carPrice: 55000,
    sessionBounty: 200,
    highestHeat: 1,
    copsTakedowns: 0,
    roadblocksBreached: 0,
    tollboothCheckpoint: 0,
    tollboothTimeLeftMs: 0,
    driftBankedScore: 9200,
    driftTargetScore: 14000,
    driftRank: 'Runner',
    driftImpactsShredded: 4,
  });
  assert.ok(rewardClean.cashEarned > rewardMessy.cashEarned * 2.5);
  assert.ok((rewardClean.driftCleanBonusCash ?? 0) > 0);
  assert.equal(rewardMessy.driftCleanBonusCash ?? 0, 0);
});

test('57. Phase 5 Living world 2.0: 6-phase clock, weather cycle, night/rain lighting & fixed-draw-call cheering crowds', () => {
  // 1. All 6 day/night phase labels map cleanly across the cycle & env presets
  const seenPhases = new Set<string>();
  for (let i = 0; i < 24; i++) {
    const info = formatClockAndPhase(i / 24);
    assert.match(info.clockLabel, /^\d{2}:\d{2}$/);
    seenPhases.add(info.phaseLabel);
  }
  for (const expected of ['Dawn', 'Morning', 'Midday', 'Afternoon', 'Dusk', 'Night']) {
    assert.ok(seenPhases.has(expected), `Missing day/night phase ${expected}`);
  }
  assert.equal(formatClockAndPhase(getInitialTimePhaseForEnv('dawn_mist')).phaseLabel, 'Dawn');
  assert.equal(formatClockAndPhase(getInitialTimePhaseForEnv('mediterranean_day')).phaseLabel, 'Morning');
  assert.equal(formatClockAndPhase(getInitialTimePhaseForEnv('noon_clear')).phaseLabel, 'Midday');
  assert.equal(formatClockAndPhase(getInitialTimePhaseForEnv('canyon_sun')).phaseLabel, 'Afternoon');
  assert.equal(formatClockAndPhase(getInitialTimePhaseForEnv('golden_dusk')).phaseLabel, 'Dusk');
  assert.equal(formatClockAndPhase(getInitialTimePhaseForEnv('midnight_neon')).phaseLabel, 'Night');

  // 2. Dynamic weather cycle shifts smoothly across clear -> fog -> rain -> clear and changes wetness/fog
  const wSnap: WeatherSnapshot = {
    activeWeather: 'clear',
    rainIntensity: 0,
    fogMultiplier: 1,
    roadWetness: 0,
    timeOfDayPhase: 0,
    sunIntensityScale: 1,
    ambientBrightness: 1,
    darknessFactor: 0,
  };
  const seenWeathers = new Set<string>();
  let maxRainFog = 1;
  let maxWetness = 0;
  for (let sec = 0; sec <= 105; sec += 5) {
    evaluateWeatherAndTime('auto', 'noon_clear', sec, true, wSnap.roadWetness, 1.0, wSnap);
    seenWeathers.add(wSnap.activeWeather);
    if (wSnap.fogMultiplier > maxRainFog) maxRainFog = wSnap.fogMultiplier;
    if (wSnap.roadWetness > maxWetness) maxWetness = wSnap.roadWetness;
  }
  assert.ok(seenWeathers.has('clear') && seenWeathers.has('fog') && seenWeathers.has('rain'));
  assert.ok(maxRainFog > 1.8 && maxWetness > 0.5);

  // 3. Instanced crowd draws with fixed low draw call count & transitions idle -> cheer -> idle around player
  const prevDoc = (globalThis as { document?: unknown }).document;
  const noop = () => {};
  const fakeCtx = new Proxy(
    {
      fillStyle: '#000',
      createLinearGradient: () => ({ addColorStop: noop }),
      createRadialGradient: () => ({ addColorStop: noop }),
      createPattern: () => null,
      getImageData: (_x: number, _y: number, w: number, h: number) => ({
        data: new Uint8ClampedArray(w * h * 4),
        width: w,
        height: h,
      }),
      measureText: (t: string) => ({ width: t.length * 7 }),
    },
    { get(t: Record<string, unknown>, p: string) { return p in t ? t[p] : noop; } },
  );
  (globalThis as { document?: unknown }).document = {
    createElement: () => ({ width: 512, height: 512, style: {}, getContext: () => fakeCtx, toDataURL: () => '' }),
  };

  try {
    const trk = buildTrack('rockport_loop', 1, 'golden_dusk');
    assert.ok(trk.crowdStats.drawCalls >= 1 && trk.crowdStats.drawCalls <= 4, `Crowd drawCalls must stay low/fixed (got ${trk.crowdStats.drawCalls})`);
    assert.ok(trk.crowdStats.spectatorCount >= 30, `Expected >= 30 roadside spectators, got ${trk.crowdStats.spectatorCount}`);

    // Far away -> 0 cheering
    trk.updateAnimations(1.0, 0, false, 99999, 99999);
    assert.equal(trk.crowdStats.cheeringCount, 0);

    // Sweep player along track samples -> crowd enters cheer state near roadside stands/clusters
    let peakCheering = 0;
    for (let si = 0; si < trk.samples.length; si += 12) {
      const pt = trk.samples[si].point;
      for (let f = 0; f < 10; f++) {
        trk.updateAnimations(2.0 + f * 0.05, 0, false, pt.x, pt.z);
        if (trk.crowdStats.cheeringCount > peakCheering) peakCheering = trk.crowdStats.cheeringCount;
      }
    }
    assert.ok(peakCheering > 0, `Crowd must transition to cheering when player passes (peak ${peakCheering})`);

    // Move far away -> crowd settles back to idle
    for (let f = 0; f < 25; f++) {
      trk.updateAnimations(5.0 + f * 0.1, 0, false, 99999, 99999);
    }
    assert.equal(trk.crowdStats.cheeringCount, 0);

    // Night + rain scales lamp glow intensity smoothly
    let brightLampIntensity = 0;
    let nightLampIntensity = 0;
    trk.setAtmosphereLighting(0, 0, 0);
    trk.group.traverse((obj) => {
      const inst = obj as THREE.InstancedMesh;
      if (inst.isInstancedMesh && inst.material && !Array.isArray(inst.material)) {
        const std = inst.material as THREE.MeshStandardMaterial;
        if (std.emissiveIntensity !== undefined && std.color?.getHexString() === 'fef3c7') {
          brightLampIntensity = std.emissiveIntensity;
        }
      }
    });
    trk.setAtmosphereLighting(1, 0.9, 0.9);
    trk.group.traverse((obj) => {
      const inst = obj as THREE.InstancedMesh;
      if (inst.isInstancedMesh && inst.material && !Array.isArray(inst.material)) {
        const std = inst.material as THREE.MeshStandardMaterial;
        if (std.emissiveIntensity !== undefined && std.color?.getHexString() === 'fef3c7') {
          nightLampIntensity = std.emissiveIntensity;
        }
      }
    });
    assert.ok(
      nightLampIntensity > brightLampIntensity * 3,
      `Night/rain lamp intensity (${nightLampIntensity}) must scale well above midday (${brightLampIntensity})`,
    );

    trk.dispose();
  } finally {
    (globalThis as { document?: unknown }).document = prevDoc;
  }
});

test('58. All 10 tracks and 9 shortcuts have clear mouths, driveable lanes free of colliders/obstacles, and safe terrain skirt', () => {
  const prevDoc = (globalThis as { document?: unknown }).document;
  const noop = () => {};
  const fakeCtx = new Proxy(
    {
      fillStyle: '#000',
      createLinearGradient: () => ({ addColorStop: noop }),
      createRadialGradient: () => ({ addColorStop: noop }),
      createPattern: () => null,
      getImageData: (_x: number, _y: number, w: number, h: number) => ({
        data: new Uint8ClampedArray(w * h * 4),
        width: w,
        height: h,
      }),
      measureText: (t: string) => ({ width: t.length * 7 }),
    },
    { get(t: Record<string, unknown>, p: string) { return p in t ? t[p] : noop; } },
  );
  (globalThis as { document?: unknown }).document = {
    createElement: () => ({ width: 512, height: 512, style: {}, getContext: () => fakeCtx, toDataURL: () => '' }),
  };

  try {
    let totalShortcutsVerified = 0;
    for (const meta of TRACKS) {
      const trk = buildTrack(meta.id, 1, 'noon_clear');
      const n = trk.samples.length;

      // 1. No solid colliders intrude onto driveable main asphalt lane (except pursuit breakers)
      for (let oi = 0; oi < trk.obstacles.length; oi++) {
        const obs = trk.obstacles[oi];
        if (obs.breakerId !== undefined) continue;
        const info = trk.getClosestTrackInfo(obs.x, obs.z);
        const vertClear = obs.y >= info.elevationY - 1.2 && obs.y <= info.elevationY + 2.8;
        const innerDist = Math.abs(info.lateralOffset) - obs.radius;
        if (vertClear && Math.abs(info.elevationY - obs.y) < 3.5) {
          assert.ok(
            innerDist >= trk.roadHalfWidth - 0.9,
            `${meta.id} obstacle #${oi} at lateral=${info.lateralOffset.toFixed(2)} r=${obs.radius.toFixed(2)} blocks main road (halfW=${trk.roadHalfWidth})`,
          );
        }
      }

      // 2. Every shortcut connects back to main track cleanly and has zero deck colliders or blocked mouths
      totalShortcutsVerified += trk.shortcuts.length;
      for (const sc of trk.shortcuts) {
        const pStart = sc.points[0];
        const pEnd = sc.points[sc.points.length - 1];
        const startInfo = trk.getClosestTrackInfo(pStart.x, pStart.z, sc.startIdx, pStart.y);
        const endInfo = trk.getClosestTrackInfo(pEnd.x, pEnd.z, sc.endIdx, pEnd.y);
        assert.ok(
          Math.abs(startInfo.lateralOffset) - sc.halfWidth <= trk.roadHalfWidth &&
            Math.abs(pStart.y - startInfo.elevationY) <= 0.6,
          `${meta.id} shortcut "${sc.label}" entry disconnects from main road (lat=${startInfo.lateralOffset.toFixed(2)}, dy=${(pStart.y - startInfo.elevationY).toFixed(2)})`,
        );
        assert.ok(
          Math.abs(endInfo.lateralOffset) - sc.halfWidth <= trk.roadHalfWidth &&
            Math.abs(pEnd.y - endInfo.elevationY) <= 0.6,
          `${meta.id} shortcut "${sc.label}" exit disconnects from main road (lat=${endInfo.lateralOffset.toFixed(2)}, dy=${(pEnd.y - endInfo.elevationY).toFixed(2)})`,
        );

        for (let oi = 0; oi < trk.obstacles.length; oi++) {
          const obs = trk.obstacles[oi];
          if (obs.breakerId !== undefined) continue;
          const scHit = trk.queryShortcut(obs.x, obs.z, sc.id);
          if (!scHit || scHit.frac < sc.innerStartFrac || scHit.frac > sc.innerEndFrac) continue;
          if (obs.y + obs.height < scHit.elevationY + 0.1 || obs.y > scHit.elevationY + 2.6) continue;
          const innerDist = Math.abs(scHit.lateral) - obs.radius;
          assert.ok(
            innerDist >= sc.halfWidth - 0.85,
            `${meta.id} shortcut "${sc.label}" obstacle #${oi} blocks deck (lat=${scHit.lateral.toFixed(2)}, halfW=${sc.halfWidth})`,
          );
        }
      }

      // 3. Terrain skirt never slices above lowest sample/subway floor (e.g. downtown_labyrinth y=-3)
      const minTrackY = Math.min(...trk.samples.map((s) => s.point.y));
      let skirtY = -Infinity;
      trk.group.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.isMesh && mesh.geometry && (mesh.geometry as THREE.PlaneGeometry).type === 'PlaneGeometry') {
          const params = (mesh.geometry as THREE.PlaneGeometry).parameters;
          if (params && params.width >= 20000) {
            skirtY = Math.max(skirtY, mesh.position.y);
          }
        }
      });
      assert.ok(
        skirtY <= minTrackY - 1.5,
        `${meta.id} terrain skirt y=${skirtY.toFixed(2)} intrudes near minTrackY=${minTrackY.toFixed(2)}`,
      );
      assert.ok(n >= 400);
      trk.dispose();
    }
    assert.equal(totalShortcutsVerified, 9, 'All 9 shortcuts across 10 tracks must be built and verified');
  } finally {
    (globalThis as { document?: unknown }).document = prevDoc;
  }
});

test('59. Easy and Medium AI remain fair vs Stage 1 starter builds and preserve monotonic difficulty scaling', () => {
  const starter = CARS[0]; // Cobalt SS Turbo (Stage 1)
  const stage1Cfg = getDefaultCarConfig(starter.id);
  const easyCfg = buildFairAiConfig(BLACKLIST_RIVALS[0] ? CARS.find((c) => c.id === BLACKLIST_RIVALS[0].carId)! : starter, stage1Cfg, 'Easy', 0, false, 1);
  const medCfg = buildFairAiConfig(BLACKLIST_RIVALS[1] ? CARS.find((c) => c.id === BLACKLIST_RIVALS[1].carId)! : starter, stage1Cfg, 'Medium', 1, false, 1);
  const hardCfg = buildFairAiConfig(BLACKLIST_RIVALS[4] ? CARS.find((c) => c.id === BLACKLIST_RIVALS[4].carId)! : starter, stage1Cfg, 'Hard', 2, false, 1);

  assert.equal(easyCfg.engineLevel, 1, `Easy AI vs Stage 1 must stay Stage 1 (got ${easyCfg.engineLevel})`);
  assert.equal(easyCfg.tiresLevel, 1, `Easy AI vs Stage 1 must stay Stage 1 tires (got ${easyCfg.tiresLevel})`);
  assert.ok(medCfg.engineLevel <= 2, `Medium AI vs Stage 1 must not jump above Stage 2 (got ${medCfg.engineLevel})`);
  assert.ok(hardCfg.engineLevel >= medCfg.engineLevel, 'Hard upgrade tier must equal or exceed Medium');

  const preset = HANDLING_PRESETS.balanced;
  const { corridor, fakeTrack } = makeCorridorTestTrack('rockport_loop');
  const samples = corridor.samples;
  const s0 = samples[0];
  const playerStats = computeEffectiveStats(starter, stage1Cfg);
  const playerMaxMs = playerStats.topSpeedKmh / 3.6;

  const statsByDiff: Record<'Easy' | 'Medium' | 'Hard', { baseMaxMs: number; accelStat: number; handlingStat: number }> = {
    Easy: { baseMaxMs: 0, accelStat: 0, handlingStat: 0 },
    Medium: { baseMaxMs: 0, accelStat: 0, handlingStat: 0 },
    Hard: { baseMaxMs: 0, accelStat: 0, handlingStat: 0 },
  };

  for (const diff of ['Easy', 'Medium', 'Hard'] as const) {
    const rival = BLACKLIST_RIVALS[diff === 'Easy' ? 0 : diff === 'Medium' ? 1 : 4];
    const aiSpec = CARS.find((c) => c.id === rival.carId)!;
    const brain = createAiBrainState(0, aiSpec, stage1Cfg, diff, diff === 'Easy' ? 0 : diff === 'Medium' ? 1 : 2, false, 2.2, preset.tuning, preset.defaultAssists, 'noon_clear', 'rockport_loop');
    const aiView: AiRacerView = {
      id: `ai_${diff}`,
      name: rival.alias,
      isPlayer: false,
      spec: aiSpec,
      pos: s0.point.clone(),
      heading: Math.atan2(-s0.tangent.x, -s0.tangent.z),
      forwardSpeed: 42,
      lateralSpeed: 0,
      steerAngle: 0,
      pitch: 0,
      roll: 0,
      airHeight: 0,
      trackIdx: 0,
      totalProgress: 0.1,
      laneTarget: 0,
      aiSkill: brain.skill,
      activeShortcutId: null,
      copSlowdownTimer: 0,
      finished: false,
      knockedOut: false,
      busted: false,
    };
    const plView: AiRacerView = { ...aiView, id: 'player', isPlayer: true, spec: starter, totalProgress: 0.1 };
    stepAiRacerPhysics(
      aiView,
      brain,
      fakeTrack,
      plView,
      [plView, aiView],
      [],
      [],
      diff,
      DEFAULT_AI_SETTINGS,
      preset.tuning,
      preset.defaultAssists,
      'noon_clear',
      FIXED_PHYSICS_DT,
      FIXED_PHYSICS_DT,
      0,
      [],
      stage1Cfg,
      { totalLaps: 2, aiLap: 1, raceElapsedSec: 4 },
    );
    statsByDiff[diff] = {
      baseMaxMs: brain.stepIn.baseMaxMs,
      accelStat: brain.stepIn.accelStat,
      handlingStat: brain.stepIn.handlingStat,
    };
  }

  assert.ok(
    statsByDiff.Easy.baseMaxMs <= playerMaxMs * 0.91,
    `Easy AI top speed (${statsByDiff.Easy.baseMaxMs.toFixed(1)} m/s) must stay well below Stage 1 player (${playerMaxMs.toFixed(1)} m/s)`,
  );
  assert.ok(
    statsByDiff.Easy.accelStat < playerStats.accel,
    `Easy AI accel (${statsByDiff.Easy.accelStat.toFixed(1)}) must stay below Stage 1 player accel (${playerStats.accel})`,
  );
  assert.ok(
    statsByDiff.Medium.baseMaxMs <= playerMaxMs * 0.97,
    `Medium AI top speed (${statsByDiff.Medium.baseMaxMs.toFixed(1)} m/s) must not exceed fair parity vs player (${playerMaxMs.toFixed(1)} m/s)`,
  );
  assert.ok(
    statsByDiff.Medium.accelStat < 88,
    `Medium AI accel (${statsByDiff.Medium.accelStat.toFixed(1)}) must not pin to superhuman 100/100 against Stage 1`,
  );
  assert.ok(
    statsByDiff.Easy.baseMaxMs < statsByDiff.Medium.baseMaxMs &&
      statsByDiff.Medium.baseMaxMs < statsByDiff.Hard.baseMaxMs,
    'AI pace must increase strictly monotonically Easy < Medium < Hard',
  );
});

test('60. Police pursuit scaling stays fair on Easy/Medium and EMP Jammer disables nearby interceptors', () => {
  const easyCop = computeEffectiveCopTargetSpeedKmh({
    baseCopTopSpeedKmh: HEAT_POLICE_SPECS[3].topSpeedKmh,
    difficulty: 'Easy',
    cornerAngleRad: 0,
    roadWetness: 0,
    hitStunActive: false,
    isHeadOn: false,
    targetDistM: 95,
  });
  const medCop = computeEffectiveCopTargetSpeedKmh({
    baseCopTopSpeedKmh: HEAT_POLICE_SPECS[3].topSpeedKmh,
    difficulty: 'Medium',
    cornerAngleRad: 0,
    roadWetness: 0,
    hitStunActive: false,
    isHeadOn: false,
    targetDistM: 95,
  });
  const hardCop = computeEffectiveCopTargetSpeedKmh({
    baseCopTopSpeedKmh: HEAT_POLICE_SPECS[3].topSpeedKmh,
    difficulty: 'Hard',
    cornerAngleRad: 0,
    roadWetness: 0,
    hitStunActive: false,
    isHeadOn: false,
    targetDistM: 95,
  });
  const stunnedCop = computeEffectiveCopTargetSpeedKmh({
    baseCopTopSpeedKmh: HEAT_POLICE_SPECS[3].topSpeedKmh,
    difficulty: 'Hard',
    cornerAngleRad: 0,
    roadWetness: 0,
    hitStunActive: true,
    isHeadOn: false,
    targetDistM: 95,
  });

  assert.ok(easyCop < medCop && medCop < hardCop, 'Cop pace must scale strictly Easy < Medium < Hard');
  assert.ok(easyCop <= HEAT_POLICE_SPECS[3].topSpeedKmh * 0.86, `Easy cop pace (${easyCop.toFixed(1)}) must not rubberband above fair cap`);
  assert.ok(stunnedCop < hardCop * 0.65, `EMP/hit-stunned cop speed (${stunnedCop.toFixed(1)}) must drop sharply`);

  const empRes = evaluateEmpJammerPulse(
    [
      { distanceM: 22, wrecked: false, isRoadblock: false },
      { distanceM: 64, wrecked: false, isRoadblock: false },
      { distanceM: 92, wrecked: false, isRoadblock: false },
    ],
    68,
    3.8,
    10.5,
    7.5,
    24,
  );
  assert.deepEqual(empRes.stunnedIndices, [0, 1]);
  assert.equal(empRes.evadeBoostPct, 24);
  assert.equal(empRes.chopperBlindSec, 10.5);
  assert.equal(empRes.clearSpiked, true);

  const settings = getDefaultDriverSettings();
  assert.ok(settings.controlBindings.jammer.primary === 'KeyF');
});

test('61. All 10 tracks include expanded safe houses, pursuit breakers, turbo boost pads, and colorful pickups', () => {
  const prevDoc = (globalThis as { document?: unknown }).document;
  const noop = () => {};
  const fakeCtx = new Proxy(
    {
      fillStyle: '#000',
      createLinearGradient: () => ({ addColorStop: noop }),
      createRadialGradient: () => ({ addColorStop: noop }),
      createPattern: () => null,
      getImageData: (_x: number, _y: number, w: number, h: number) => ({
        data: new Uint8ClampedArray(w * h * 4),
        width: w,
        height: h,
      }),
      measureText: (t: string) => ({ width: t.length * 7 }),
    },
    { get(t: Record<string, unknown>, p: string) { return p in t ? t[p] : noop; } },
  );
  (globalThis as { document?: unknown }).document = {
    createElement: () => ({ width: 512, height: 512, style: {}, getContext: () => fakeCtx, toDataURL: () => '' }),
  };

  try {
    for (const meta of TRACKS) {
      const trk = buildTrack(meta.id, 1, 'golden_dusk');
      assert.ok(trk.cooldownZones.length >= 4, `${meta.id} should have >= 4 safe house cooldown zones`);
      assert.ok(trk.pursuitBreakers.length >= 6, `${meta.id} should have >= 6 pursuit breakers`);
      assert.ok(trk.boostPads.length >= 6, `${meta.id} should have >= 6 turbo boost pads`);
      assert.ok(trk.pickups.length >= 10, `${meta.id} should have >= 10 pickup orbs`);
      const kinds = new Set(trk.pickups.map((pk) => pk.kind));
      assert.ok(
        kinds.has('bounty') && kinds.has('nitrous') && kinds.has('repair') && kinds.has('jammer'),
        `${meta.id} pickups should include bounty, nitrous, repair, and jammer orbs`,
      );
      trk.dispose();
    }
  } finally {
    (globalThis as { document?: unknown }).document = prevDoc;
  }
});








