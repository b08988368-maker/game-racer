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
    topSpeedKmh: 274,
    accelMps2: 16.8,
    maxSteerRate: 2.85,
    massKg: 1880,
    rhinoTopSpeedKmh: 252,
    rhinoMassKg: 3400,
    losRangeM: 145,
    helicopterLocked: false,
    roadblockAllowed: false,
    pitAggression: 0.0,
    desiredUnitsMin: 3,
    desiredUnitsMax: 4,
  },
  2: {
    heat: 2,
    unitName: 'RPD Pursuit Unit',
    behaviorSummary: 'Flanking intercept & twin cruiser roadblocks',
    topSpeedKmh: 298,
    accelMps2: 18.6,
    maxSteerRate: 2.98,
    massKg: 1920,
    rhinoTopSpeedKmh: 268,
    rhinoMassKg: 3480,
    losRangeM: 158,
    helicopterLocked: false,
    roadblockAllowed: true,
    pitAggression: 0.35,
    desiredUnitsMin: 4,
    desiredUnitsMax: 5,
  },
  3: {
    heat: 3,
    unitName: 'State Interceptor + Roadblock Barrage',
    behaviorSummary: 'Heavy Rhino rams, spike strips & active PIT strikes',
    topSpeedKmh: 332,
    accelMps2: 21.4,
    maxSteerRate: 3.16,
    massKg: 1860,
    rhinoTopSpeedKmh: 292,
    rhinoMassKg: 3650,
    losRangeM: 175,
    helicopterLocked: false,
    roadblockAllowed: true,
    pitAggression: 0.62,
    desiredUnitsMin: 5,
    desiredUnitsMax: 7,
  },
  4: {
    heat: 4,
    unitName: 'Federal Corvette + Twin Rhino Barrage',
    behaviorSummary: 'Chopper spotlight tracking, twin Rhinos & aggressive PIT',
    topSpeedKmh: 358,
    accelMps2: 23.6,
    maxSteerRate: 3.32,
    massKg: 1820,
    rhinoTopSpeedKmh: 308,
    rhinoMassKg: 3780,
    losRangeM: 188,
    helicopterLocked: true,
    roadblockAllowed: true,
    pitAggression: 0.82,
    desiredUnitsMin: 6,
    desiredUnitsMax: 8,
  },
  5: {
    heat: 5,
    unitName: 'Cross Condition-5 Full Barrage',
    behaviorSummary: 'Condition-5 pack encirclement, chopper sweeps & Rhino walls',
    topSpeedKmh: 386,
    accelMps2: 26.0,
    maxSteerRate: 3.48,
    massKg: 1880,
    rhinoTopSpeedKmh: 326,
    rhinoMassKg: 3960,
    losRangeM: 204,
    helicopterLocked: true,
    roadblockAllowed: true,
    pitAggression: 1.0,
    desiredUnitsMin: 7,
    desiredUnitsMax: 8,
  },
};

export const MAX_ACTIVE_POLICE_UNITS = 8;
export const POLICE_DESPAWN_DIST_M = 310;
export const POLICE_SPAWN_AHEAD_MIN_SAMPLES = 52;
export const POLICE_SPAWN_AHEAD_MAX_SAMPLES = 74;
export const POLICE_PURSUIT_BREAKER_RADIUS_M = 36;
export const POLICE_COOLDOWN_EVADE_BASE_RATE = 12.5;
export const POLICE_COOLDOWN_BAY_EVADE_RATE = 38;
export const POLICE_LOS_BREAK_GRACE_SEC = 2.0;

/** Chopper sweep cycle guarantees fair escape windows even at Heat 4-5 */
export const CHOPPER_SWEEP_PERIOD_SEC = 18.0;
export const CHOPPER_SWEEP_LOCK_WINDOW_SEC = 11.5;

/** Front Ram Bar counter-tool boosts cop takedown momentum & absorbs nose damage */
export const RAM_BAR_TAKEDOWN_MULT = 0.72;
export const RAM_BAR_SPEED_RETENTION = 0.93;
export const RAM_BAR_FRONT_DAMAGE_ABSORB = 0.45;

/** Camera safety: keep forward escape line unobstructed even during takedown slow-mo */
export const TAKEDOWN_CAM_DURATION_SEC = 0.65;
export const TAKEDOWN_CAM_TIMESCALE = 0.56;
export const HEAVY_CRASH_DAMAGE_THRESHOLD_KMH = 198;
