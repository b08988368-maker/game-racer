export type DamageSystemKey = 'engine' | 'steering' | 'brakes' | 'radiator' | 'tyres' | 'body';

export interface VehicleDamageState {
  engine: number; // 0..1
  steering: number; // 0..1
  brakes: number; // 0..1
  radiator: number; // 0..1
  tyres: number; // 0..1
  body: number; // 0..1
  coolantTemp: number; // 0..1.35 (0.85+ = overheating)
  pullSign: -1 | 1;
  frontDamage: number;
  rearDamage: number;
  sideDamage: number;
  detachedHood: boolean;
  detachedFrontBumper: boolean;
  detachedRearBumper: boolean;
  detachedSpoiler: boolean;
}

export interface DamagePhysicsModifiers {
  accelMult: number;
  topSpeedMult: number;
  brakeMult: number;
  steerAuthorityMult: number;
  alignmentPullRad: number;
  tyreWobbleRad: number;
  lateralGripMult: number;
  aeroDragMult: number;
  overheatActive: boolean;
  worstSystem: DamageSystemKey | null;
  summaryPercent: number;
}

export interface DamageWarningInfo {
  system: DamageSystemKey | 'overheat';
  headline: string;
  severity: number; // 0..1
}

export function createVehicleDamageState(): VehicleDamageState {
  return {
    engine: 0,
    steering: 0,
    brakes: 0,
    radiator: 0,
    tyres: 0,
    body: 0,
    coolantTemp: 0.12,
    pullSign: 1,
    frontDamage: 0,
    rearDamage: 0,
    sideDamage: 0,
    detachedHood: false,
    detachedFrontBumper: false,
    detachedRearBumper: false,
    detachedSpoiler: false,
  };
}

export function resetVehicleDamageState(state: VehicleDamageState): void {
  state.engine = 0;
  state.steering = 0;
  state.brakes = 0;
  state.radiator = 0;
  state.tyres = 0;
  state.body = 0;
  state.coolantTemp = 0.12;
  state.pullSign = 1;
  state.frontDamage = 0;
  state.rearDamage = 0;
  state.sideDamage = 0;
  state.detachedHood = false;
  state.detachedFrontBumper = false;
  state.detachedRearBumper = false;
  state.detachedSpoiler = false;
}

export function copyVehicleDamageState(dst: VehicleDamageState, src: VehicleDamageState): void {
  dst.engine = src.engine;
  dst.steering = src.steering;
  dst.brakes = src.brakes;
  dst.radiator = src.radiator;
  dst.tyres = src.tyres;
  dst.body = src.body;
  dst.coolantTemp = src.coolantTemp;
  dst.pullSign = src.pullSign;
  dst.frontDamage = src.frontDamage;
  dst.rearDamage = src.rearDamage;
  dst.sideDamage = src.sideDamage;
  dst.detachedHood = src.detachedHood;
  dst.detachedFrontBumper = src.detachedFrontBumper;
  dst.detachedRearBumper = src.detachedRearBumper;
  dst.detachedSpoiler = src.detachedSpoiler;
}

/**
 * Distributes a collision impact across the 6 vehicle subsystems based on hit direction.
 */
export function applyImpactToDamageState(
  state: VehicleDamageState,
  localHitX: number,
  localHitZ: number,
  severity: number,
  hasRamBar = false,
): void {
  if (severity <= 0) return;
  const sev = Math.min(1, Math.max(0, severity));
  if (Math.abs(localHitX) > 0.10) {
    state.pullSign = localHitX >= 0 ? 1 : -1;
  }

  if (localHitZ > 0.32) {
    // Frontal impact: radiator, engine, front body, and steering rack
    const frontMitigation = hasRamBar ? 0.65 : 1.0;
    const fSev = sev * frontMitigation;
    state.frontDamage = Math.min(1, state.frontDamage + fSev);
    state.radiator = Math.min(1, state.radiator + fSev * 1.12);
    state.engine = Math.min(1, state.engine + fSev * 0.92);
    state.steering = Math.min(1, state.steering + fSev * 0.48);
    state.body = Math.min(1, state.body + fSev * 0.85);
    state.tyres = Math.min(1, state.tyres + fSev * 0.28);
  } else if (localHitZ < -0.32) {
    // Rear impact: body, brakes, rear tyres
    state.rearDamage = Math.min(1, state.rearDamage + sev);
    state.body = Math.min(1, state.body + sev * 0.85);
    state.brakes = Math.min(1, state.brakes + sev * 0.72);
    state.tyres = Math.min(1, state.tyres + sev * 0.46);
    state.engine = Math.min(1, state.engine + sev * 0.20);
  } else {
    // Side impact: steering geometry, tyres, brakes, and body panels
    state.sideDamage = Math.min(1, state.sideDamage + sev * 0.88);
    state.steering = Math.min(1, state.steering + sev * 0.94);
    state.tyres = Math.min(1, state.tyres + sev * 0.86);
    state.brakes = Math.min(1, state.brakes + sev * 0.62);
    state.body = Math.min(1, state.body + sev * 0.78);
  }
}

export function applyTyreSpikeOrLandingDamage(state: VehicleDamageState, tyreSev: number, brakeSev = 0): void {
  state.tyres = Math.min(1, state.tyres + Math.max(0, tyreSev));
  if (brakeSev > 0) {
    state.brakes = Math.min(1, state.brakes + brakeSev);
  }
}

/**
 * Updates radiator coolant thermal state under sustained throttle/NOS vs airflow & cooling.
 */
export function stepDamageThermalAndEffects(
  state: VehicleDamageState,
  opts: {
    dt: number;
    throttleAxis: number;
    nosActive: boolean;
    brakeAxis: number;
    speedMps: number;
    inServiceBay: boolean;
    inCooldownZone?: boolean;
    coolingStageMult?: number; // e.g., 1.0..1.25 from upgrades
  },
): void {
  const { dt } = opts;
  if (dt <= 0) return;

  const coolingStage = Math.max(0.75, opts.coolingStageMult ?? 1.0);
  // Damaged radiator dramatically cuts passive airflow rejection and heats up under boost/throttle
  const radiatorHealth = Math.max(0.15, 1 - state.radiator * 0.82);
  const heatInput =
    (opts.throttleAxis * 0.042 + (opts.nosActive ? 0.145 : 0) + state.engine * 0.025) *
    (1 + state.radiator * 1.45);
  const airCooling =
    (0.032 + Math.min(1, Math.abs(opts.speedMps) / 55) * 0.072) * radiatorHealth * coolingStage;

  // Ambient idle baseline scales upward if radiator is busted
  const targetFloor = 0.15 + state.radiator * 0.42;
  let nextTemp = state.coolantTemp + (heatInput - airCooling) * dt;

  if (opts.inServiceBay || opts.inCooldownZone) {
    const bayCoolRate = opts.inServiceBay ? 0.55 : 0.25;
    nextTemp -= bayCoolRate * dt;
  }

  if (nextTemp < targetFloor && opts.throttleAxis < 0.1 && !opts.inServiceBay) {
    nextTemp = Math.min(targetFloor, nextTemp + 0.05 * dt);
  }
  state.coolantTemp = Math.min(1.3, Math.max(0.08, nextTemp));

  // Sustained boilover slowly wears the engine if player refuses to lift or repair
  if (state.coolantTemp > 0.96 && !opts.inServiceBay) {
    state.engine = Math.min(1, state.engine + 0.012 * (state.coolantTemp - 0.90) * dt);
  }
}

/**
 * Gradual repair in Service Bays (fast full restore) or Cooldown Zones (field roadside patch).
 * Never triggers instant mid-race fixes.
 */
export function repairDamageGradually(
  state: VehicleDamageState,
  dt: number,
  mode: 'service_bay' | 'cooldown_zone',
): { repairedAny: boolean; fullyRepaired: boolean } {
  if (dt <= 0) {
    return { repairedAny: false, fullyRepaired: computeDamageSummaryPercent(state) === 0 };
  }
  const rate = mode === 'service_bay' ? 0.24 : 0.095;
  const ceiling = mode === 'service_bay' ? 0 : 0.15; // Cooldown patches stabilize critical failures; Service Bays restore to 0%
  const step = rate * dt;
  let repairedAny = false;

  const heal = (val: number, floor: number): number => {
    if (val > floor) {
      repairedAny = true;
      return Math.max(floor, val - step);
    }
    return val;
  };

  state.engine = heal(state.engine, ceiling);
  state.steering = heal(state.steering, ceiling);
  state.brakes = heal(state.brakes, ceiling);
  state.radiator = heal(state.radiator, ceiling);
  state.tyres = heal(state.tyres, ceiling);
  state.body = heal(state.body, ceiling);
  state.frontDamage = heal(state.frontDamage, ceiling);
  state.rearDamage = heal(state.rearDamage, ceiling);
  state.sideDamage = heal(state.sideDamage, ceiling);

  if (state.coolantTemp > 0.28) {
    state.coolantTemp = Math.max(0.28, state.coolantTemp - step * 2.1);
    repairedAny = true;
  }

  if (mode === 'service_bay') {
    if (state.frontDamage < 0.22) {
      state.detachedFrontBumper = false;
      state.detachedHood = false;
    }
    if (state.rearDamage < 0.22) {
      state.detachedRearBumper = false;
      state.detachedSpoiler = false;
    }
  }

  const remaining = computeDamageSummaryPercent(state);
  return { repairedAny, fullyRepaired: remaining <= Math.round(ceiling * 100) };
}

export function computeDamageSummaryPercent(state: VehicleDamageState): number {
  const weighted =
    state.engine * 0.22 +
    state.radiator * 0.14 +
    state.steering * 0.16 +
    state.brakes * 0.16 +
    state.tyres * 0.16 +
    state.body * 0.16;
  const rawStructural = Math.max(
    weighted,
    state.frontDamage * 0.42 + state.rearDamage * 0.28 + state.sideDamage * 0.30,
  );
  return Math.round(Math.min(100, rawStructural * 100));
}

export function computeDamagePhysicsModifiers(
  state: VehicleDamageState,
  timeSec = 0,
  speedMps = 0,
): DamagePhysicsModifiers {
  const overheatExcess = Math.max(0, state.coolantTemp - 0.82);
  const overheatActive = overheatExcess > 0;
  const overheatDerate = Math.min(0.28, overheatExcess * 0.65);

  // 1. Engine damage (+ overheat derate) -> power & top-speed loss
  const misfirePulse =
    state.engine >= 0.58 ? 0.92 + 0.08 * Math.sin(timeSec * 19.0) : 1.0;
  const accelMult = Math.max(0.45, (1 - state.engine * 0.36 - overheatDerate) * misfirePulse);
  const topSpeedMult = Math.max(0.66, 1 - state.engine * 0.20 - overheatDerate * 0.45);

  // 2. Steering damage -> alignment pull + steering authority loss
  const steerAuthorityMult = Math.max(0.62, 1 - state.steering * 0.32);
  const alignmentPullRad =
    state.steering > 0.12 ? state.pullSign * (state.steering - 0.12) * 0.095 : 0;

  // 3. Brakes damage -> longer stopping distances & brake fade
  const brakeMult = Math.max(0.46, 1 - state.brakes * 0.46);

  // 4. Tyres damage -> lateral grip loss + speed-scaled shredded-tyre wobble
  const lateralGripMult = Math.max(0.56, 1 - state.tyres * 0.36);
  const speedWobbleNorm = Math.min(1, Math.abs(speedMps) / 28);
  const tyreWobbleRad =
    state.tyres > 0.22
      ? Math.sin(timeSec * (11.5 + state.tyres * 8.0)) * (state.tyres - 0.22) * 0.085 * speedWobbleNorm
      : 0;

  // 5. Body damage -> aerodynamic drag penalty
  const aeroDragMult = 1 + state.body * 0.52;

  const warning = getPrimaryDamageWarning(state);
  const worstSystem: DamageSystemKey | null =
    warning === null
      ? null
      : warning.system === 'overheat'
        ? 'radiator'
        : warning.system;

  return {
    accelMult,
    topSpeedMult,
    brakeMult,
    steerAuthorityMult,
    alignmentPullRad,
    tyreWobbleRad,
    lateralGripMult,
    aeroDragMult,
    overheatActive,
    worstSystem,
    summaryPercent: computeDamageSummaryPercent(state),
  };
}

export function getActiveDamageWarnings(state: VehicleDamageState): DamageWarningInfo[] {
  const warnings: DamageWarningInfo[] = [];

  if (state.coolantTemp >= 0.82) {
    warnings.push({
      system: 'overheat',
      headline:
        state.coolantTemp >= 1.0
          ? 'Radiator boiling over — ease off throttle'
          : 'Engine running hot — radiator damage',
      severity: Math.min(1, 0.55 + (state.coolantTemp - 0.82) * 1.4),
    });
  } else if (state.radiator >= 0.28) {
    warnings.push({
      system: 'radiator',
      headline: 'Radiator leaking — watch coolant temp',
      severity: state.radiator,
    });
  }

  if (state.tyres >= 0.28) {
    warnings.push({
      system: 'tyres',
      headline:
        state.tyres >= 0.62
          ? 'Tyres shredded — heavy wobble & low grip'
          : 'Tyres worn — reduced cornering grip',
      severity: state.tyres,
    });
  }

  if (state.brakes >= 0.28) {
    warnings.push({
      system: 'brakes',
      headline:
        state.brakes >= 0.62
          ? 'Brakes fading badly — longer stops'
          : 'Brakes damaged — reduced stopping power',
      severity: state.brakes,
    });
  }

  if (state.steering >= 0.28) {
    warnings.push({
      system: 'steering',
      headline:
        state.steering >= 0.60
          ? 'Steering bent — pulling hard off line'
          : 'Steering misaligned — slight drift pull',
      severity: state.steering,
    });
  }

  if (state.engine >= 0.28) {
    warnings.push({
      system: 'engine',
      headline:
        state.engine >= 0.62
          ? 'Engine misfiring — severe power loss'
          : 'Engine damaged — losing acceleration',
      severity: state.engine,
    });
  }

  if (state.body >= 0.35) {
    warnings.push({
      system: 'body',
      headline: 'Body crushed — high aero drag',
      severity: state.body * 0.9,
    });
  }

  warnings.sort((a, b) => b.severity - a.severity);
  return warnings;
}

export function getPrimaryDamageWarning(state: VehicleDamageState): DamageWarningInfo | null {
  const list = getActiveDamageWarnings(state);
  return list.length > 0 ? list[0] : null;
}
