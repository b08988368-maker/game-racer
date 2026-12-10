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
    behaviorSummary: 'Aggressive containment & flanking pursuit',
    topSpeedKmh: 298,
    accelMps2: 17.0,
    maxSteerRate: 2.92,
    massKg: 1860,
    rhinoTopSpeedKmh: 264,
    rhinoMassKg: 3500,
    losRangeM: 138,
    helicopterLocked: false,
    roadblockAllowed: false,
    pitAggression: 0.22,
    desiredUnitsMin: 2,
    desiredUnitsMax: 3,
  },
  2: {
    heat: 2,
    unitName: 'RPD Pursuit Unit',
    behaviorSummary: 'Coordinated flanking, roadblocks & early Rhinos',
    topSpeedKmh: 320,
    accelMps2: 19.4,
    maxSteerRate: 3.08,
    massKg: 1900,
    rhinoTopSpeedKmh: 288,
    rhinoMassKg: 3720,
    losRangeM: 154,
    helicopterLocked: false,
    roadblockAllowed: true,
    pitAggression: 0.40,
    desiredUnitsMin: 3,
    desiredUnitsMax: 4,
  },
  3: {
    heat: 3,
    unitName: 'State Interceptor + Heavy Rhino Pack',
    behaviorSummary: 'Heavy Rhino rams, spike strips & aggressive PIT strikes',
    topSpeedKmh: 348,
    accelMps2: 22.0,
    maxSteerRate: 3.25,
    massKg: 1880,
    rhinoTopSpeedKmh: 308,
    rhinoMassKg: 3900,
    losRangeM: 170,
    helicopterLocked: false,
    roadblockAllowed: true,
    pitAggression: 0.60,
    desiredUnitsMin: 4,
    desiredUnitsMax: 6,
  },
  4: {
    heat: 4,
    unitName: 'Federal Corvette + Twin Rhino Barrage',
    behaviorSummary: 'Chopper spotlight lock sweeps, twin Rhinos & rolling box PIT',
    topSpeedKmh: 382,
    accelMps2: 24.4,
    maxSteerRate: 3.44,
    massKg: 1880,
    rhinoTopSpeedKmh: 328,
    rhinoMassKg: 4050,
    losRangeM: 188,
    helicopterLocked: true,
    roadblockAllowed: true,
    pitAggression: 0.78,
    desiredUnitsMin: 5,
    desiredUnitsMax: 7,
  },
  5: {
    heat: 5,
    unitName: 'Cross Condition-5 Full Barrage',
    behaviorSummary: 'Condition-5 full encirclement, relentless Rhinos & tighter chopper lock',
    topSpeedKmh: 420,
    accelMps2: 27.0,
    maxSteerRate: 3.62,
    massKg: 1960,
    rhinoTopSpeedKmh: 348,
    rhinoMassKg: 4280,
    losRangeM: 204,
    helicopterLocked: true,
    roadblockAllowed: true,
    pitAggression: 0.94,
    desiredUnitsMin: 6,
    desiredUnitsMax: 8,
  },
};

export const MAX_ACTIVE_POLICE_UNITS = 8;
export const POLICE_DESPAWN_DIST_M = 285;
export const POLICE_SPAWN_AHEAD_MIN_SAMPLES = 54;
export const POLICE_SPAWN_AHEAD_MAX_SAMPLES = 84;
export const POLICE_PURSUIT_BREAKER_RADIUS_M = 40;
export const POLICE_COOLDOWN_EVADE_BASE_RATE = 8.4;
export const POLICE_COOLDOWN_BAY_EVADE_RATE = 44;
export const POLICE_LOS_BREAK_GRACE_SEC = 2.45;

/** Chopper sweep cycle tightens lock windows at Heat 4-5 while still keeping brief dark gaps */
export const CHOPPER_SWEEP_PERIOD_SEC = 15.0;
export const CHOPPER_SWEEP_LOCK_WINDOW_SEC = 9.0;

/** EMP Jammer countermeasure gadget tuning */
export const EMP_JAMMER_RADIUS_M = 62;
export const EMP_JAMMER_STUN_SEC = 2.8;
export const EMP_JAMMER_CHOPPER_BLIND_SEC = 7.5;
export const EMP_JAMMER_LOS_CLOAK_SEC = 5.0;
export const EMP_JAMMER_EVADE_BOOST_PCT = 16;
export const EMP_JAMMER_PASSIVE_REGEN_PER_SEC = 5.0;

/** Front Ram Bar counter-tool boosts cop takedown momentum & absorbs nose damage */
export const RAM_BAR_TAKEDOWN_MULT = 0.65;
export const RAM_BAR_SPEED_RETENTION = 0.95;
export const RAM_BAR_FRONT_DAMAGE_ABSORB = 0.55;

/** Camera safety: keep forward escape line unobstructed even during takedown slow-mo */
export const TAKEDOWN_CAM_DURATION_SEC = 0.60;
export const TAKEDOWN_CAM_TIMESCALE = 0.58;
export const HEAVY_CRASH_DAMAGE_THRESHOLD_KMH = 198;

