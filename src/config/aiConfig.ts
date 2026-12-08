import type { TrackDifficulty } from '../types/game';

export type RubberBandingMode = 'off' | 'light' | 'classic';
export type AiPersonality = 'aggressive' | 'cautious' | 'consistent';

export interface AiSettings {
  pace: number; // Global user pace modifier (default 1.0)
  aggression: number; // 0.0 .. 1.0 overtaking & defensive blocking aggression
  mistakeRate: number; // 0.0 .. 1.0 global mistake scaler
  rubberBanding: RubberBandingMode;
  adaptiveIntensity: boolean;
}

export interface SkillRange {
  min: number;
  max: number;
  initial: number;
}

export interface PaceRange {
  min: number;
  max: number;
}

/**
 * Centralized AI tuning constants — adjust values here to tune AI competitiveness.
 */
export const AI_TUNING_CONFIG = {
  /** Distance (m) at which rubber banding reaches full strength (keeps packs tight, never multi-km). */
  MAX_GAP_METERS: 150,

  /** Catch-up speed boost strength when AI is behind the player (gap > 0). */
  RUBBER_STRENGTH: {
    Easy: 0.16,
    Medium: 0.18,
    Hard: 0.34,
    Expert: 0.42,
  } as Record<TrackDifficulty, number>,

  /** Multiplier on RUBBER_STRENGTH when AI is ahead of the player (gap < 0) so slowdown is gentler. */
  RUBBER_AHEAD_SCALE: 0.10,

  /** Exponential smoothing rate (1/s) for rubber-band multiplier changes (prevents sudden speed jumps). */
  RUBBER_LERP_RATE: 6.2,

  /** Hard cap: AI base top speed never exceeds player's car top speed by more than +5% (within 3-5%). */
  MAX_TOP_SPEED_OVER_PLAYER_RATIO: 1.05,

  /** Per-difficulty adaptive skill bounds (0..1) so Easy never morphs into Hard. */
  SKILL_RANGES: {
    Easy: { min: 0.15, max: 0.42, initial: 0.36 },
    Medium: { min: 0.44, max: 0.74, initial: 0.68 },
    Hard: { min: 0.78, max: 0.96, initial: 0.93 },
    Expert: { min: 0.88, max: 1.00, initial: 0.99 },
  } as Record<TrackDifficulty, SkillRange>,

  /** Target pace fraction relative to ideal lap pace mapped across each difficulty's skill range. */
  PACE_RANGES: {
    Easy: { min: 0.92, max: 0.95 },
    Medium: { min: 0.97, max: 1.00 },
    Hard: { min: 1.015, max: 1.045 },
    Expert: { min: 1.05, max: 1.11 },
  } as Record<TrackDifficulty, PaceRange>,

  /** Per-lap random pace jitter (±1.5%) so AI never runs identical laps. */
  LAP_RANDOMNESS_PCT: 0.015,

  /** Skill-scaled corner mistake frequencies & effects (late braking, line drift, slow exit). */
  MISTAKE_RATES: {
    /** Probability multiplier scaling from high skill -> low skill. */
    minFreqAtMaxSkill: 0.01,
    maxFreqAtZeroSkill: 0.10,
    cooldownMinSec: 16.0,
    cooldownMaxSec: 26.0,
    durationMinSec: 0.16,
    durationMaxSec: 0.30,
    slowExitThrottle: 0.97,
    lineDriftOffsetM: 0.75,
  },

  /** Between-race adaptive skill adjustment & persistence. */
  ADAPTIVE_DIFFICULTY: {
    targetMarginSec: 0.5,
    skillStepPerSec: 0.025,
    storageKey: 'blacklist_rockport_ai_adaptive_v1',
  },

  /** Race flow pacing: aggressive grid launch + final-lap pressure. */
  RACE_FLOW: {
    startBoostDurationSec: 12.0,
    startBoostProgressEnd: 0.25,
    startPaceBonus: 0.11,
    finalLapPaceBonus: 0.085,
    finalLapMistakeScale: 0.08,
  },
};

export interface DifficultyAiProfile {
  label: string;
  cornerConfidence: number;
  brakingPrecision: number;
  nosUsageBias: number;
  upgradeOffset: number;
}

export const DIFFICULTY_AI_PROFILES: Record<TrackDifficulty, DifficultyAiProfile> = {
  Easy: {
    label: 'Street Pack',
    cornerConfidence: 1.04,
    brakingPrecision: 1.09,
    nosUsageBias: 1.75,
    upgradeOffset: 1,
  },
  Medium: {
    label: 'Rockport Hunter',
    cornerConfidence: 1.16,
    brakingPrecision: 1.24,
    nosUsageBias: 2.55,
    upgradeOffset: 2,
  },
  Hard: {
    label: 'Blacklist Contender',
    cornerConfidence: 1.36,
    brakingPrecision: 1.44,
    nosUsageBias: 4.10,
    upgradeOffset: 4,
  },
  Expert: {
    label: 'Most Wanted Ace',
    cornerConfidence: 1.48,
    brakingPrecision: 1.56,
    nosUsageBias: 5.00,
    upgradeOffset: 5,
  },
};

export const DEFAULT_AI_SETTINGS: AiSettings = {
  pace: 1.0,
  aggression: 0.78,
  mistakeRate: 1.0,
  rubberBanding: 'light',
  adaptiveIntensity: true,
};

export const RUBBER_BANDING_LABELS: Record<RubberBandingMode, { label: string; desc: string }> = {
  off: {
    label: 'Off',
    desc: 'Pure skill pace — AI drives strictly from skill and upgrades without catch-up.',
  },
  light: {
    label: 'Competitive (Default)',
    desc: 'Keeps rivals within ~150m with smooth rubber banding and hard speed caps.',
  },
  classic: {
    label: 'Classic MW',
    desc: 'Stronger Most Wanted catch-up for intense pack battles.',
  },
};

export interface AiPersonalityTrait {
  label: string;
  shortTag: string;
  brakeBias: number; // >1 brakes later
  cornerAttack: number;
  paceOffset: number; // subtle pace modifier
  mistakeMult: number; // mistake frequency multiplier
  lapVarianceMult: number; // per-lap randomness scale
  blockTendency: number;
  shortcutAffinity: number;
}

export const AI_PERSONALITY_TRAITS: Record<AiPersonality, AiPersonalityTrait> = {
  aggressive: {
    label: 'Aggressive',
    shortTag: 'AGG',
    brakeBias: 1.05,
    cornerAttack: 1.04,
    paceOffset: 0.008,
    mistakeMult: 1.45,
    lapVarianceMult: 1.15,
    blockTendency: 0.85,
    shortcutAffinity: 0.90,
  },
  cautious: {
    label: 'Cautious',
    shortTag: 'CAU',
    brakeBias: 0.94,
    cornerAttack: 0.97,
    paceOffset: -0.006,
    mistakeMult: 0.55,
    lapVarianceMult: 0.85,
    blockTendency: 0.35,
    shortcutAffinity: 0.45,
  },
  consistent: {
    label: 'Consistent',
    shortTag: 'CON',
    brakeBias: 1.0,
    cornerAttack: 1.01,
    paceOffset: 0.002,
    mistakeMult: 0.70,
    lapVarianceMult: 0.35,
    blockTendency: 0.55,
    shortcutAffinity: 0.65,
  },
};

export interface AdaptiveAiRecord {
  skills: Record<TrackDifficulty, number>;
  lastWinMarginSec: number | null;
  lastDifficulty: TrackDifficulty;
  lastLapTimesMs: number[];
  lastMistakeCount: number;
  racesRecorded: number;
}

export function getDefaultAdaptiveAiState(): AdaptiveAiRecord {
  return {
    skills: {
      Easy: AI_TUNING_CONFIG.SKILL_RANGES.Easy.initial,
      Medium: AI_TUNING_CONFIG.SKILL_RANGES.Medium.initial,
      Hard: AI_TUNING_CONFIG.SKILL_RANGES.Hard.initial,
      Expert: AI_TUNING_CONFIG.SKILL_RANGES.Expert.initial,
    },
    lastWinMarginSec: null,
    lastDifficulty: 'Medium',
    lastLapTimesMs: [],
    lastMistakeCount: 0,
    racesRecorded: 0,
  };
}

export function clampSkillForDifficulty(difficulty: TrackDifficulty, skill: number): number {
  const range = AI_TUNING_CONFIG.SKILL_RANGES[difficulty];
  return Math.max(range.min, Math.min(range.max, skill));
}

/** Maps an AI driver's skill [0..1] into the difficulty's target pace fraction (e.g. 0.92-0.95 Easy). */
export function computeTargetPaceFromSkill(difficulty: TrackDifficulty, skill: number): number {
  const sRange = AI_TUNING_CONFIG.SKILL_RANGES[difficulty];
  const pRange = AI_TUNING_CONFIG.PACE_RANGES[difficulty];
  const span = Math.max(0.001, sRange.max - sRange.min);
  const t = Math.max(0, Math.min(1, (skill - sRange.min) / span));
  return pRange.min + t * (pRange.max - pRange.min);
}

/**
 * Exact bounded rubber-banding speed multiplier from gap to player:
 * gap = player_distance - ai_distance (positive = player is ahead)
 * boost = clamp(gap / MAX_GAP, -1, 1)
 * ai_speed_multiplier = 1.0 + boost * strength (weaker when AI is ahead)
 */
export function computeRubberBandTargetMultiplier(
  gapMeters: number,
  difficulty: TrackDifficulty,
  mode: RubberBandingMode,
): number {
  if (mode === 'off') return 1.0;
  const maxGap = AI_TUNING_CONFIG.MAX_GAP_METERS;
  const boost = Math.max(-1, Math.min(1, gapMeters / maxGap));
  const modeScale = mode === 'classic' ? 1.25 : 1.0;
  const baseStrength = AI_TUNING_CONFIG.RUBBER_STRENGTH[difficulty] * modeScale;
  const aheadScale =
    difficulty === 'Expert' || difficulty === 'Hard'
      ? 0.0
      : difficulty === 'Easy'
        ? 0.20
        : 0.06;
  const strength = boost < 0 ? baseStrength * aheadScale : baseStrength;
  return 1.0 + boost * strength;
}

/** Pure adaptive skill update after a race: error = actual_margin - 3.0; skill += error * 0.02 */
export function computeUpdatedAdaptiveSkill(
  currentSkill: number,
  difficulty: TrackDifficulty,
  actualWinMarginSec: number,
): number {
  const { targetMarginSec, skillStepPerSec } = AI_TUNING_CONFIG.ADAPTIVE_DIFFICULTY;
  const error = actualWinMarginSec - targetMarginSec;
  return clampSkillForDifficulty(difficulty, currentSkill + error * skillStepPerSec);
}

export function loadAdaptiveAiState(): AdaptiveAiRecord {
  const fallback = getDefaultAdaptiveAiState();
  if (typeof window === 'undefined' || !window.localStorage) return fallback;
  try {
    const raw = window.localStorage.getItem(AI_TUNING_CONFIG.ADAPTIVE_DIFFICULTY.storageKey);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<AdaptiveAiRecord>;
    return {
      skills: {
        Easy: clampSkillForDifficulty('Easy', Number(parsed.skills?.Easy ?? fallback.skills.Easy)),
        Medium: clampSkillForDifficulty('Medium', Number(parsed.skills?.Medium ?? fallback.skills.Medium)),
        Hard: clampSkillForDifficulty('Hard', Number(parsed.skills?.Hard ?? fallback.skills.Hard)),
        Expert: clampSkillForDifficulty('Expert', Number(parsed.skills?.Expert ?? fallback.skills.Expert)),
      },
      lastWinMarginSec:
        typeof parsed.lastWinMarginSec === 'number' && Number.isFinite(parsed.lastWinMarginSec)
          ? parsed.lastWinMarginSec
          : null,
      lastDifficulty:
        parsed.lastDifficulty === 'Easy' ||
        parsed.lastDifficulty === 'Medium' ||
        parsed.lastDifficulty === 'Hard' ||
        parsed.lastDifficulty === 'Expert'
          ? parsed.lastDifficulty
          : 'Medium',
      lastLapTimesMs: Array.isArray(parsed.lastLapTimesMs) ? parsed.lastLapTimesMs.slice(0, 12) : [],
      lastMistakeCount: typeof parsed.lastMistakeCount === 'number' ? parsed.lastMistakeCount : 0,
      racesRecorded: typeof parsed.racesRecorded === 'number' ? parsed.racesRecorded : 0,
    };
  } catch {
    return fallback;
  }
}

export function saveAdaptiveAiState(state: AdaptiveAiRecord): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(AI_TUNING_CONFIG.ADAPTIVE_DIFFICULTY.storageKey, JSON.stringify(state));
  } catch {
    // ignore quota errors
  }
}

export function recordRaceAndAdjustAdaptiveSkill(
  difficulty: TrackDifficulty,
  actualWinMarginSec: number,
  aiLapTimesMs: number[],
  aiMistakeCount: number,
): AdaptiveAiRecord {
  const prev = loadAdaptiveAiState();
  const nextSkill = computeUpdatedAdaptiveSkill(prev.skills[difficulty], difficulty, actualWinMarginSec);
  const nextState: AdaptiveAiRecord = {
    skills: {
      ...prev.skills,
      [difficulty]: Math.round(nextSkill * 10000) / 10000,
    },
    lastWinMarginSec: Math.round(actualWinMarginSec * 100) / 100,
    lastDifficulty: difficulty,
    lastLapTimesMs: aiLapTimesMs.map((t) => Math.round(t)),
    lastMistakeCount: aiMistakeCount,
    racesRecorded: prev.racesRecorded + 1,
  };
  saveAdaptiveAiState(nextState);
  return nextState;
}

/** 5-second rewind ring buffer @ 60Hz */
export const REWIND_BUFFER_SECONDS = 5;
export const REWIND_SAMPLE_HZ = 60;
export const REWIND_BUFFER_CAPACITY = REWIND_BUFFER_SECONDS * REWIND_SAMPLE_HZ;
export const REWIND_RACE_MAX_USES = 3;

/** Ghost recording frequency (Hz) */
export const GHOST_RECORD_HZ = 15;

export interface DynamicAiScalingInput {
  difficulty: TrackDifficulty;
  /** Overall race completion [0..1] across current event */
  raceProgress: number;
  /** Rolling live player performance [0..1] (speed, NOS/drafting, clean corners minus crashes) */
  playerPerfScore: number;
  /** (playerProgress - aiProgress) * trackLengthMeters; positive = player is ahead */
  gapMeters: number;
  rubberBanding: RubberBandingMode;
  adaptiveIntensity: boolean;
  isBoss?: boolean;
}

export interface DynamicAiScalingOutput {
  /** Combined player-pace + race-progress intensity [0..1] */
  effectiveChallenge: number;
  /** Multiplier on AI base target speed */
  speedScale: number;
  /** Multiplier on AI corner grip budget, braking precision, and apex commitment */
  cornerAggressionScale: number;
  /** Multiplier on positive catch-up rubber banding when AI trails */
  catchUpIntensity: number;
  /** Additive pace surge when trailing a strong player in mid/late race */
  catchUpPaceBonus: number;
  /** Multiplier on NOS deployment frequency & exit urgency */
  nosAggressionScale: number;
  /** Multiplier on corner mistake probability (drops cleanly under late/intense duels) */
  mistakeScale: number;
  /** Composite scalar (~0.95..1.18) for telemetry/debug display */
  compositeFactor: number;
}

export const DYNAMIC_SCALING_PROFILES: Record<
  TrackDifficulty,
  {
    perfWeight: number;
    progressWeight: number;
    speedMin: number;
    speedMax: number;
    cornerMin: number;
    cornerMax: number;
    catchUpMin: number;
    catchUpMax: number;
    paceBonusMax: number;
    nosMin: number;
    nosMax: number;
  }
> = {
  Easy: {
    perfWeight: 0.58,
    progressWeight: 0.42,
    speedMin: 0.96,
    speedMax: 1.035,
    cornerMin: 0.96,
    cornerMax: 1.06,
    catchUpMin: 0.85,
    catchUpMax: 1.28,
    paceBonusMax: 0.04,
    nosMin: 0.90,
    nosMax: 1.25,
  },
  Medium: {
    perfWeight: 0.62,
    progressWeight: 0.38,
    speedMin: 0.98,
    speedMax: 1.055,
    cornerMin: 0.98,
    cornerMax: 1.09,
    catchUpMin: 0.92,
    catchUpMax: 1.40,
    paceBonusMax: 0.065,
    nosMin: 0.95,
    nosMax: 1.35,
  },
  Hard: {
    perfWeight: 0.65,
    progressWeight: 0.35,
    speedMin: 1.01,
    speedMax: 1.095,
    cornerMin: 1.04,
    cornerMax: 1.18,
    catchUpMin: 1.04,
    catchUpMax: 1.62,
    paceBonusMax: 0.105,
    nosMin: 1.08,
    nosMax: 1.55,
  },
  Expert: {
    perfWeight: 0.68,
    progressWeight: 0.32,
    speedMin: 1.025,
    speedMax: 1.12,
    cornerMin: 1.07,
    cornerMax: 1.24,
    catchUpMin: 1.10,
    catchUpMax: 1.75,
    paceBonusMax: 0.125,
    nosMin: 1.15,
    nosMax: 1.68,
  },
};

export function createDynamicAiScalingOutput(): DynamicAiScalingOutput {
  return {
    effectiveChallenge: 0.5,
    speedScale: 1.0,
    cornerAggressionScale: 1.0,
    catchUpIntensity: 1.0,
    catchUpPaceBonus: 0,
    nosAggressionScale: 1.0,
    mistakeScale: 1.0,
    compositeFactor: 1.0,
  };
}

export function computeRaceProgressNormalized(
  playerTotalProgress: number,
  aiTotalProgress: number,
  totalLaps: number,
): number {
  const laps = Math.max(1, totalLaps);
  const lead = Math.max(0, playerTotalProgress, aiTotalProgress);
  return Math.max(0, Math.min(1, lead / laps));
}

/**
 * Pure, zero-GC real-time dynamic AI scaling curve.
 * Adjusts AI speed, cornering aggressiveness, catch-up intensity, and NOS urgency
 * from the player's rolling driving performance and normalized race progress.
 */
export function computeDynamicAiScaling(
  input: DynamicAiScalingInput,
  out: DynamicAiScalingOutput = createDynamicAiScalingOutput(),
): DynamicAiScalingOutput {
  if (!input.adaptiveIntensity) {
    out.effectiveChallenge = 0.5;
    out.speedScale = 1.0;
    out.cornerAggressionScale = 1.0;
    out.catchUpIntensity = 1.0;
    out.catchUpPaceBonus = 0;
    out.nosAggressionScale = 1.0;
    out.mistakeScale = 1.0;
    out.compositeFactor = 1.0;
    return out;
  }

  const cfg = DYNAMIC_SCALING_PROFILES[input.difficulty];
  const perf = Math.max(0, Math.min(1, input.playerPerfScore));
  const prog = Math.max(0, Math.min(1, input.raceProgress));
  // Smooth S-curve over race progress so opening battle heats up mid-race and peaks on the final stretch
  const progCurve = prog * prog * (3 - 2 * prog);
  const bossBias = input.isBoss ? 0.06 : 0;
  const challenge = Math.max(
    0,
    Math.min(1, perf * cfg.perfWeight + progCurve * cfg.progressWeight + bossBias),
  );

  const speedScale = cfg.speedMin + challenge * (cfg.speedMax - cfg.speedMin);
  const cornerAggressionScale = cfg.cornerMin + challenge * (cfg.cornerMax - cfg.cornerMin);
  const nosAggressionScale = cfg.nosMin + challenge * (cfg.nosMax - cfg.nosMin);

  let catchUpIntensity = 1.0;
  let catchUpPaceBonus = 0;
  if (input.rubberBanding !== 'off') {
    const modeBoost = input.rubberBanding === 'classic' ? 1.12 : 1.0;
    catchUpIntensity = (cfg.catchUpMin + challenge * (cfg.catchUpMax - cfg.catchUpMin)) * modeBoost;
    if (input.gapMeters > 10) {
      const gapT = Math.max(0, Math.min(1, (input.gapMeters - 10) / 140));
      catchUpPaceBonus = gapT * cfg.paceBonusMax * (0.45 + 0.55 * challenge) * modeBoost;
    }
  }

  // Fewer unforced AI errors as the player pushes hard or race nears the checkered flag
  const mistakeScale = Math.max(0.32, Math.min(1.12, 1.10 - challenge * 0.72));

  out.effectiveChallenge = challenge;
  out.speedScale = speedScale;
  out.cornerAggressionScale = cornerAggressionScale;
  out.catchUpIntensity = catchUpIntensity;
  out.catchUpPaceBonus = catchUpPaceBonus;
  out.nosAggressionScale = nosAggressionScale;
  out.mistakeScale = mistakeScale;
  out.compositeFactor =
    speedScale * 0.45 +
    cornerAggressionScale * 0.35 +
    (input.rubberBanding === 'off' ? 1.0 : catchUpIntensity) * 0.2;
  return out;
}

export interface PlayerPerformanceStepResult {
  score: number;
  crashPenalty: number;
}

/**
 * Pure rolling player performance tracker [0..1].
 * Rewards high pace ratio, NOS/drafting execution, and clean corners;
 * eases down smoothly on wall scrapes, crashes, or spiked stalls.
 */
export function stepPlayerPerformanceScore(
  prevScore: number,
  prevCrashPenalty: number,
  forwardSpeedMs: number,
  playerTopSpeedMs: number,
  isBoostingOrDrafting: boolean,
  isOffTrackOrSpiked: boolean,
  wallScrapeIntensity: number,
  dt: number,
): PlayerPerformanceStepResult {
  const safeTop = Math.max(24, playerTopSpeedMs);
  const speedRatio = Math.max(0, Math.min(1.18, Math.abs(forwardSpeedMs) / safeTop));
  const nextPenalty = Math.max(
    0,
    Math.min(
      1,
      prevCrashPenalty * Math.exp(-0.55 * dt) +
        (wallScrapeIntensity > 0.25 ? wallScrapeIntensity * 0.28 * dt : 0) +
        (isOffTrackOrSpiked ? 0.35 * dt : 0),
    ),
  );

  const rawTarget = Math.max(
    0.05,
    Math.min(
      1,
      speedRatio * 0.76 +
        (isBoostingOrDrafting ? 0.14 : 0) +
        (speedRatio > 0.78 && nextPenalty < 0.15 ? 0.12 : 0) -
        nextPenalty * 0.55,
    ),
  );
  const rate = rawTarget >= prevScore ? 0.75 : 1.15;
  const alpha = 1 - Math.exp(-rate * Math.max(0, dt));
  const nextScore = Math.max(0, Math.min(1, prevScore + (rawTarget - prevScore) * alpha));
  return { score: nextScore, crashPenalty: nextPenalty };
}

