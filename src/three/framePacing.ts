import { MAX_FRAME_DELTA_SEC, MAX_PHYSICS_SUBSTEPS } from '../config/physicsConfig';
import { FpsMode } from '../config/settingsConfig';

export interface FramePacerState {
  initialized: boolean;
  lastRenderedMs: number;
  nextFrameDueMs: number;
}

export function createFramePacerState(): FramePacerState {
  return {
    initialized: false,
    lastRenderedMs: 0,
    nextFrameDueMs: 0,
  };
}

export function resetFramePacer(state: FramePacerState, nowMs: number): void {
  state.initialized = true;
  state.lastRenderedMs = nowMs;
  state.nextFrameDueMs = nowMs;
}

/**
 * Phase-locked frame pacing for 30 FPS and 60 FPS modes.
 * Uses a vsync jitter slack window so minor browser rAF arrival variance
 * never causes accidental half-rate drops (e.g. 60 -> 30 or 30 -> 20 judder),
 * while cleanly locking cadence on 60Hz, 90Hz, 120Hz, and 144Hz displays.
 */
export function stepFramePacer(
  state: FramePacerState,
  nowMs: number,
  fpsMode: FpsMode,
  maxDeltaSec: number,
): { shouldRender: boolean; rawDeltaSec: number } {
  const targetPeriodMs = 1000 / fpsMode;
  if (!state.initialized) {
    state.initialized = true;
    state.lastRenderedMs = nowMs;
    state.nextFrameDueMs = nowMs + targetPeriodMs;
    return {
      shouldRender: true,
      rawDeltaSec: Math.min(maxDeltaSec, 1 / fpsMode),
    };
  }

  // Slack prevents a slightly early rAF tick (e.g. 13.8ms on jittery 60Hz or 30.8ms at 30 FPS)
  // from skipping a vsync slot and creating uneven 30/20 or 60/30 pacing.
  const jitterSlackMs = fpsMode === 30 ? 4.2 : 3.2;
  if (nowMs < state.nextFrameDueMs - jitterSlackMs) {
    return { shouldRender: false, rawDeltaSec: 0 };
  }

  const rawDeltaSec = Math.min(maxDeltaSec, Math.max(0.001, (nowMs - state.lastRenderedMs) / 1000));
  state.lastRenderedMs = nowMs;
  state.nextFrameDueMs += targetPeriodMs;

  // Re-anchor cleanly after tab pauses, hitches, or mode switches without burst catch-up
  if (nowMs - state.nextFrameDueMs > targetPeriodMs * 1.25) {
    state.nextFrameDueMs = nowMs + targetPeriodMs;
  }

  return { shouldRender: true, rawDeltaSec };
}

/**
 * Returns physics accumulator limits matched to the active FPS mode.
 * Keeps 60 FPS tight (<= 4 substeps) while allowing 5 substeps (up to 42ms)
 * at 30 FPS so 33.3ms + minor OS jitter never causes slow-motion drift.
 */
export function getPhysicsFrameBudget(fpsMode: FpsMode): {
  maxFrameDeltaSec: number;
  maxSubsteps: number;
} {
  if (fpsMode === 30) {
    return {
      maxFrameDeltaSec: 0.042,
      maxSubsteps: 5,
    };
  }
  return {
    maxFrameDeltaSec: MAX_FRAME_DELTA_SEC,
    maxSubsteps: MAX_PHYSICS_SUBSTEPS,
  };
}

/**
 * Adaptive quality downgrade threshold scaled to the target FPS budget.
 * Prevents 30 FPS mode (~33.3ms frames) from tripping the 60 FPS (~19ms) budget.
 */
export function getAdaptivePerfThresholdMs(fpsMode: FpsMode): number {
  return fpsMode === 30 ? 37.5 : 19.2;
}
