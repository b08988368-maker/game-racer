import type { TrackDifficulty } from '../types/game';

export type DriftStyleRank = 'Rookie' | 'Hustler' | 'Runner' | 'Ace' | 'Legend';

export const DRIFT_STYLE_RANKS: readonly {
  rank: DriftStyleRank;
  minScore: number;
  cashBonus: number;
}[] = [
  { rank: 'Rookie', minScore: 0, cashBonus: 0 },
  { rank: 'Hustler', minScore: 2500, cashBonus: 900 },
  { rank: 'Runner', minScore: 6000, cashBonus: 2100 },
  { rank: 'Ace', minScore: 11500, cashBonus: 3800 },
  { rank: 'Legend', minScore: 18500, cashBonus: 6500 },
] as const;

export interface DriftChainState {
  bankedScore: number;
  atRiskScore: number;
  atRiskFloat: number;
  multiplier: number;
  chainTimeSec: number;
  transitionGraceSec: number;
  maxTransitionGraceSec: number;
  cleanBankedChains: number;
  impactsShredded: number;
  peakChainScore: number;
  rank: DriftStyleRank;
  timeLeftMs: number;
  totalDurationMs: number;
  targetScore: number;
  wasDriftingPrev: boolean;
}

export interface DriftStepInput {
  isDrifting: boolean;
  forwardSpeedMs: number;
  lateralSpeedMs: number;
  dt: number;
  countdownActive?: boolean;
}

export interface DriftStepResult {
  bankedThisTick: number;
  shreddedThisTick: number;
  newRank: DriftStyleRank | null;
  timeExpired: boolean;
}

export function resolveDriftStyleRank(bankedScore: number, targetScore = 0): DriftStyleRank {
  const safeScore = Math.max(0, bankedScore);
  // Early-tier courses (e.g. 7k target) also allow reaching higher ranks cleanly when crushing the target
  const targetRatioBonus =
    targetScore > 0 && safeScore >= targetScore
      ? Math.round(((safeScore / targetScore) - 1) * 8000)
      : 0;
  const effective = safeScore + targetRatioBonus;

  let resolved: DriftStyleRank = 'Rookie';
  for (let i = 0; i < DRIFT_STYLE_RANKS.length; i++) {
    if (effective >= DRIFT_STYLE_RANKS[i].minScore) {
      resolved = DRIFT_STYLE_RANKS[i].rank;
    }
  }
  return resolved;
}

export function getDriftMissionTargetScore(tierRank: number, difficulty: TrackDifficulty): number {
  const clampedRank = Math.max(1, Math.min(15, tierRank));
  // Rank 15 => 7,000, scaling smoothly to Rank 2/1 => 24,000
  const t = Math.max(0, Math.min(1, (15 - clampedRank) / 13));
  const raw = 7000 + Math.pow(t, 1.05) * 17000;
  const diffBias = difficulty === 'Expert' ? 500 : difficulty === 'Hard' ? 250 : 0;
  const rounded = Math.round((raw + diffBias) / 500) * 500;
  return Math.max(7000, Math.min(24000, rounded));
}

export function getQuickDriftTargetScore(difficulty: TrackDifficulty): number {
  switch (difficulty) {
    case 'Easy':
      return 8000;
    case 'Medium':
      return 13000;
    case 'Hard':
      return 18500;
    case 'Expert':
      return 24000;
  }
}

export function getDriftTimeLimitMs(targetScore: number): number {
  const safeTarget = Math.max(7000, Math.min(24000, targetScore));
  const sec = Math.round(92 + ((safeTarget - 7000) / 17000) * 40);
  return sec * 1000;
}

export function createDriftChainState(
  targetScore = 10000,
  totalDurationMs = getDriftTimeLimitMs(targetScore),
): DriftChainState {
  const safeDur = Math.max(10000, totalDurationMs);
  return {
    bankedScore: 0,
    atRiskScore: 0,
    atRiskFloat: 0,
    multiplier: 1,
    chainTimeSec: 0,
    transitionGraceSec: 0,
    maxTransitionGraceSec: 1.25,
    cleanBankedChains: 0,
    impactsShredded: 0,
    peakChainScore: 0,
    rank: 'Rookie',
    timeLeftMs: safeDur,
    totalDurationMs: safeDur,
    targetScore: Math.max(1000, targetScore),
    wasDriftingPrev: false,
  };
}

/**
 * Advances the active Drift Chain:
 * - While sliding cleanly, builds open `atRiskScore` & climbs multiplier (1.0x -> 5.0x).
 * - Pausing briefly (< 1.25s) lets switchback transitions link into the same combo.
 * - Finishing a clean transition window banks `atRiskScore` safely into `bankedScore`.
 */
export function stepDriftChain(state: DriftChainState, input: DriftStepInput): DriftStepResult {
  const dt = Math.max(0, input.dt);
  if (input.countdownActive || dt <= 0) {
    return { bankedThisTick: 0, shreddedThisTick: 0, newRank: null, timeExpired: false };
  }

  state.timeLeftMs = Math.max(0, state.timeLeftMs - dt * 1000);
  let bankedThisTick = 0;
  let newRank: DriftStyleRank | null = null;

  const sliding = input.isDrifting && Math.abs(input.forwardSpeedMs) >= 12;

  if (sliding) {
    if (!state.wasDriftingPrev && state.atRiskFloat > 0 && state.transitionGraceSec > 0) {
      // Clean switchback transition rewards tighter combo climb
      state.multiplier = Math.min(5, Number((state.multiplier + 0.25).toFixed(2)));
    }
    state.chainTimeSec += dt;
    const durationBoost = Math.floor(state.chainTimeSec / 1.35) * 0.5;
    state.multiplier = Math.min(5, Math.max(state.multiplier, 1 + durationBoost));

    const slipFactor = Math.min(1.75, Math.max(0.35, Math.abs(input.lateralSpeedMs) / 7.2));
    const speedFactor = Math.min(1.6, Math.max(0.45, Math.abs(input.forwardSpeedMs) / 26));
    const baseRatePtsPerSec = 980 * (0.4 + 0.6 * slipFactor) * (0.5 + 0.5 * speedFactor);

    state.atRiskFloat += baseRatePtsPerSec * state.multiplier * dt;
    state.atRiskScore = Math.round(state.atRiskFloat);
    state.transitionGraceSec = state.maxTransitionGraceSec;
  } else if (state.atRiskFloat > 0) {
    state.transitionGraceSec = Math.max(0, state.transitionGraceSec - dt);
    if (state.transitionGraceSec <= 0) {
      const bankedAmt = Math.round(state.atRiskFloat);
      if (bankedAmt > 0) {
        state.bankedScore += bankedAmt;
        state.cleanBankedChains += 1;
        if (bankedAmt > state.peakChainScore) {
          state.peakChainScore = bankedAmt;
        }
        bankedThisTick = bankedAmt;
        const nextRank = resolveDriftStyleRank(state.bankedScore, state.targetScore);
        if (nextRank !== state.rank) {
          state.rank = nextRank;
          newRank = nextRank;
        }
      }
      state.atRiskFloat = 0;
      state.atRiskScore = 0;
      state.multiplier = 1;
      state.chainTimeSec = 0;
    }
  }

  state.wasDriftingPrev = sliding;

  // Clean buzzer banking if timer hits zero while holding an un-crashed open chain
  const timeExpired = state.timeLeftMs <= 0;
  if (timeExpired && state.atRiskFloat > 0) {
    const bankedAmt = Math.round(state.atRiskFloat);
    if (bankedAmt > 0) {
      state.bankedScore += bankedAmt;
      state.cleanBankedChains += 1;
      if (bankedAmt > state.peakChainScore) {
        state.peakChainScore = bankedAmt;
      }
      bankedThisTick += bankedAmt;
      const nextRank = resolveDriftStyleRank(state.bankedScore, state.targetScore);
      if (nextRank !== state.rank) {
        state.rank = nextRank;
        newRank = nextRank;
      }
    }
    state.atRiskFloat = 0;
    state.atRiskScore = 0;
    state.multiplier = 1;
    state.chainTimeSec = 0;
    state.transitionGraceSec = 0;
  }

  return {
    bankedThisTick,
    shreddedThisTick: 0,
    newRank,
    timeExpired,
  };
}

/**
 * Heavy wall or traffic impacts shred the open unbanked `atRiskScore` immediately,
 * while leaving already-banked `bankedScore` 100% intact.
 */
export function shredDriftChain(state: DriftChainState): { lostPoints: number } {
  const lost = Math.round(state.atRiskFloat);
  state.atRiskFloat = 0;
  state.atRiskScore = 0;
  state.multiplier = 1;
  state.chainTimeSec = 0;
  state.transitionGraceSec = 0;
  if (lost > 0) {
    state.impactsShredded += 1;
  }
  return { lostPoints: lost };
}

export interface DriftCashBreakdown {
  baseScoreCash: number;
  rankBonusCash: number;
  cleanRunBonusCash: number;
  totalCash: number;
}

export function computeDriftCashBonus(
  bankedScore: number,
  targetScore: number,
  rank: DriftStyleRank,
  impactsShredded: number,
  won: boolean,
): DriftCashBreakdown {
  const safeBanked = Math.max(0, bankedScore);
  const safeTarget = Math.max(1000, targetScore);
  const baseScoreCash = Math.round(safeBanked * (won ? 0.88 : 0.36));
  const rankMeta = DRIFT_STYLE_RANKS.find((r) => r.rank === rank);
  const rankBonusCash = won
    ? (rankMeta?.cashBonus ?? 0)
    : Math.round((rankMeta?.cashBonus ?? 0) * 0.35);

  let cleanRunBonusCash = 0;
  if (won && safeBanked >= safeTarget) {
    if (impactsShredded === 0) {
      cleanRunBonusCash = 4200;
    } else if (impactsShredded === 1) {
      cleanRunBonusCash = 2100;
    } else if (impactsShredded === 2) {
      cleanRunBonusCash = 800;
    }
  }

  return {
    baseScoreCash,
    rankBonusCash,
    cleanRunBonusCash,
    totalCash: baseScoreCash + rankBonusCash + cleanRunBonusCash,
  };
}
