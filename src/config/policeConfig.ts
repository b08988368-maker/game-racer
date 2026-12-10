export interface HeatPoliceSpec {
  heat: number;
  unitName: string;
  behaviorSummary: string;
  topSpeedKmh: number;
  accelMps2: number;
  maxSteerRate: number;
  massKg: number;
  rhinoTopSpeedKmh: number;
  rhinoMassKg: number;
  losRangeM: number;
  helicopterLocked: boolean;
  roadblockAllowed: boolean;
  pitAggression: number; // 0..1 rear-quarter PIT attempt frequency
  desiredUnitsMin: number;
  desiredUnitsMax: number;
}

export const HEAT_POLICE_SPECS: Record<number, HeatPoliceSpec> = {
  1: {
    heat: 1,
    unitName: 'RPD Patrol Cruiser',
    behaviorSummary: 'Patrol containment & trailing intercept',
    topSpeedKmh: 272,
    accelMps2: 14.2,
    maxSteerRate: 2.65,
    massKg: 1760,
    rhinoTopSpeedKmh: 238,
    rhinoMassKg: 3250,
    losRangeM: 115,
    helicopterLocked: false,
    roadblockAllowed: false,
    pitAggression: 0.0,
    desiredUnitsMin: 1,
    desiredUnitsMax: 2,
  },
  2: {
    heat: 2,
    unitName: 'RPD Pursuit Unit',
    behaviorSummary: 'Flanking intercept & twin cruiser roadblocks',
    topSpeedKmh: 288,
    accelMps2: 15.8,
    maxSteerRate: 2.78,
    massKg: 1800,
    rhinoTopSpeedKmh: 254,
    rhinoMassKg: 3350,
    losRangeM: 128,
    helicopterLocked: false,
    roadblockAllowed: true,
    pitAggression: 0.18,
    desiredUnitsMin: 2,
    desiredUnitsMax: 3,
  },
  3: {
    heat: 3,
    unitName: 'State Interceptor + Roadblock Barrage',
    behaviorSummary: 'Heavy Rhino rams, spike strips & active PIT strikes',
    topSpeedKmh: 312,
    accelMps2: 18.0,
    maxSteerRate: 2.95,
    massKg: 1780,
    rhinoTopSpeedKmh: 274,
    rhinoMassKg: 3480,
    losRangeM: 144,
    helicopterLocked: false,
    roadblockAllowed: true,
    pitAggression: 0.38,
    desiredUnitsMin: 3,
    desiredUnitsMax: 4,
  },
  4: {
    heat: 4,
    unitName: 'Federal Corvette + Twin Rhino Barrage',
    behaviorSummary: 'Chopper spotlight sweeps, twin Rhinos & tactical PIT',
    topSpeedKmh: 342,
    accelMps2: 20.4,
    maxSteerRate: 3.12,
    massKg: 1760,
    rhinoTopSpeedKmh: 292,
    rhinoMassKg: 3620,
    losRangeM: 158,
    helicopterLocked: true,
    roadblockAllowed: true,
    pitAggression: 0.58,
    desiredUnitsMin: 4,
    desiredUnitsMax: 5,
  },
  5: {
    heat: 5,
    unitName: 'Cross Condition-5 Full Barrage',
    behaviorSummary: 'Condition-5 pack encirclement, chopper sweeps & Rhino walls',
    topSpeedKmh: 376,
    accelMps2: 22.8,
    maxSteerRate: 3.28,
    massKg: 1820,
    rhinoTopSpeedKmh: 310,
    rhinoMassKg: 3780,
    losRangeM: 174,
    helicopterLocked: true,
    roadblockAllowed: true,
    pitAggression: 0.80,
    desiredUnitsMin: 5,
    desiredUnitsMax: 6,
  },
};

export const MAX_ACTIVE_POLICE_UNITS = 8;
export const POLICE_DESPAWN_DIST_M = 235;
export const POLICE_SPAWN_AHEAD_MIN_SAMPLES = 64;
export const POLICE_SPAWN_AHEAD_MAX_SAMPLES = 92;
export const POLICE_PURSUIT_BREAKER_RADIUS_M = 44;
export const POLICE_COOLDOWN_EVADE_BASE_RATE = 14;
export const POLICE_COOLDOWN_BAY_EVADE_RATE = 58;
export const POLICE_LOS_BREAK_GRACE_SEC = 1.8;

/** Chopper sweep cycle guarantees generous escape windows even at Heat 4-5 */
export const CHOPPER_SWEEP_PERIOD_SEC = 18.0;
export const CHOPPER_SWEEP_LOCK_WINDOW_SEC = 7.5;

/** EMP Jammer countermeasure gadget tuning */
export const EMP_JAMMER_RADIUS_M = 68;
export const EMP_JAMMER_STUN_SEC = 3.8;
export const EMP_JAMMER_CHOPPER_BLIND_SEC = 10.5;
export const EMP_JAMMER_LOS_CLOAK_SEC = 7.5;
export const EMP_JAMMER_EVADE_BOOST_PCT = 24;
export const EMP_JAMMER_PASSIVE_REGEN_PER_SEC = 7.5;

/** Front Ram Bar counter-tool boosts cop takedown momentum & absorbs nose damage */
export const RAM_BAR_TAKEDOWN_MULT = 0.65;
export const RAM_BAR_SPEED_RETENTION = 0.95;
export const RAM_BAR_FRONT_DAMAGE_ABSORB = 0.55;

/** Camera safety: keep forward escape line unobstructed even during takedown slow-mo */
export const TAKEDOWN_CAM_DURATION_SEC = 0.60;
export const TAKEDOWN_CAM_TIMESCALE = 0.58;
export const HEAVY_CRASH_DAMAGE_THRESHOLD_KMH = 198;

