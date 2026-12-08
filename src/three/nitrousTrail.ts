import * as THREE from 'three';

export type TrailBoostMode = 1 | 2; // 1 = Nitrous plasma (cyan -> cobalt -> violet), 2 = Drift boost (gold -> amber -> crimson)

export const NITROUS_GLOW_CAPACITY = 260;
export const NITROUS_STREAK_CAPACITY = 140;
export const MAX_TRAIL_EMITTERS = 6;

const _q = new THREE.Quaternion();
const _dir = new THREE.Vector3();
const _zAxis = new THREE.Vector3(0, 0, 1);
const _pos = new THREE.Vector3();
const _scale = new THREE.Vector3();
const _mat = new THREE.Matrix4();
const _col = new THREE.Color();

export interface NitrousEmitParams {
  emitterCoords: Float32Array | number[];
  emitterCount: number;
  carVelX: number;
  carVelY: number;
  carVelZ: number;
  carFwdX: number;
  carFwdY: number;
  carFwdZ: number;
  carRightX: number;
  carRightZ: number;
  speedMs: number;
  dt: number;
  mode: TrailBoostMode;
  rateScale: number;
}

export interface NitrousTrailStepResult {
  glowDirty: boolean;
  streakDirty: boolean;
  hasActive: boolean;
}

/**
 * Zero-GC typed-array ring-buffer simulation for glowing Nitrous plasma plumes
 * and velocity-aligned aerodynamic trail streaks.
 * Supports sub-frame spatial interpolation across [prevEmitter -> curEmitter]
 * so trails stay continuous and gap-free at both 30 FPS and 60+ FPS.
 */
export class NitrousTrailCore {
  public readonly glowCapacity: number;
  public readonly streakCapacity: number;

  // Glow sprite attributes (mapped directly to BufferAttributes)
  public readonly glowPos: Float32Array;
  public readonly glowColor: Float32Array;
  public readonly glowAlpha: Float32Array;
  public readonly glowSize: Float32Array;

  // Glow physics state
  private readonly glowVel: Float32Array;
  private readonly glowAge: Float32Array;
  private readonly glowMaxAge: Float32Array;
  private readonly glowBaseSize: Float32Array;
  private readonly glowMode: Uint8Array;
  private glowCursor = 0;

  // Streak prism physics & instanced color state
  public readonly streakPos: Float32Array;
  public readonly streakVel: Float32Array;
  public readonly streakAge: Float32Array;
  public readonly streakMaxAge: Float32Array;
  public readonly streakWidth: Float32Array;
  public readonly streakLength: Float32Array;
  public readonly streakMode: Uint8Array;
  public readonly streakColor: Float32Array;
  public readonly streakSpawnDirty: Uint8Array;
  public readonly streakNeedClearMatrix: Uint8Array;
  private streakCursor = 0;

  public activeGlowCount = 0;
  public activeStreakCount = 0;

  // Emitter path continuity for gap-free 30 FPS / high-speed interpolation
  private readonly prevEmitterPos = new Float32Array(MAX_TRAIL_EMITTERS * 3);
  private prevEmitterCount = 0;
  private wasEmitting = false;
  private glowAccum = 0;
  private streakAccum = 0;
  private rngState = 0x51a7f39d;

  constructor(glowCapacity = NITROUS_GLOW_CAPACITY, streakCapacity = NITROUS_STREAK_CAPACITY) {
    this.glowCapacity = glowCapacity;
    this.streakCapacity = streakCapacity;

    this.glowPos = new Float32Array(glowCapacity * 3);
    this.glowColor = new Float32Array(glowCapacity * 3);
    this.glowAlpha = new Float32Array(glowCapacity);
    this.glowSize = new Float32Array(glowCapacity);
    this.glowVel = new Float32Array(glowCapacity * 3);
    this.glowAge = new Float32Array(glowCapacity);
    this.glowMaxAge = new Float32Array(glowCapacity);
    this.glowBaseSize = new Float32Array(glowCapacity);
    this.glowMode = new Uint8Array(glowCapacity);

    this.streakPos = new Float32Array(streakCapacity * 3);
    this.streakVel = new Float32Array(streakCapacity * 3);
    this.streakAge = new Float32Array(streakCapacity);
    this.streakMaxAge = new Float32Array(streakCapacity);
    this.streakWidth = new Float32Array(streakCapacity);
    this.streakLength = new Float32Array(streakCapacity);
    this.streakMode = new Uint8Array(streakCapacity);
    this.streakColor = new Float32Array(streakCapacity * 3);
    this.streakSpawnDirty = new Uint8Array(streakCapacity);
    this.streakNeedClearMatrix = new Uint8Array(streakCapacity);
  }

  private nextRand(): number {
    let x = this.rngState;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.rngState = x >>> 0;
    return (this.rngState & 0xfffffff) / 0x10000000;
  }

  public resetContinuity(): void {
    this.wasEmitting = false;
    this.prevEmitterCount = 0;
    this.glowAccum = 0;
    this.streakAccum = 0;
  }

  public clear(): void {
    this.glowMode.fill(0);
    this.glowAlpha.fill(0);
    this.glowSize.fill(0);
    this.streakMode.fill(0);
    this.streakSpawnDirty.fill(0);
    this.streakNeedClearMatrix.fill(0);
    this.activeGlowCount = 0;
    this.activeStreakCount = 0;
    this.glowCursor = 0;
    this.streakCursor = 0;
    this.resetContinuity();
  }

  private spawnGlowParticle(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    baseSize: number,
    maxAge: number,
    initialAge: number,
    mode: TrailBoostMode,
  ): void {
    const idx = this.glowCursor;
    this.glowCursor = (idx + 1) % this.glowCapacity;

    const i3 = idx * 3;
    this.glowPos[i3] = x + vx * initialAge;
    this.glowPos[i3 + 1] = y + vy * initialAge;
    this.glowPos[i3 + 2] = z + vz * initialAge;
    this.glowVel[i3] = vx;
    this.glowVel[i3 + 1] = vy;
    this.glowVel[i3 + 2] = vz;
    this.glowAge[idx] = initialAge;
    this.glowMaxAge[idx] = maxAge;
    this.glowBaseSize[idx] = baseSize;
    this.glowMode[idx] = mode;

    this.updateGlowSampleVisual(idx);
  }

  private spawnStreakParticle(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    width: number,
    length: number,
    maxAge: number,
    initialAge: number,
    mode: TrailBoostMode,
  ): void {
    const idx = this.streakCursor;
    this.streakCursor = (idx + 1) % this.streakCapacity;

    const i3 = idx * 3;
    this.streakPos[i3] = x + vx * initialAge;
    this.streakPos[i3 + 1] = y + vy * initialAge;
    this.streakPos[i3 + 2] = z + vz * initialAge;
    this.streakVel[i3] = vx;
    this.streakVel[i3 + 1] = vy;
    this.streakVel[i3 + 2] = vz;
    this.streakAge[idx] = initialAge;
    this.streakMaxAge[idx] = maxAge;
    this.streakWidth[idx] = width;
    this.streakLength[idx] = length;
    this.streakMode[idx] = mode;
    this.streakNeedClearMatrix[idx] = 0;

    if (mode === 1) {
      const hot = this.nextRand();
      if (hot < 0.3) {
        // Superheated white-cyan core streak
        this.streakColor[i3] = 0.85;
        this.streakColor[i3 + 1] = 0.96;
        this.streakColor[i3 + 2] = 1.0;
      } else if (hot < 0.78) {
        // Electric nitrous cyan
        this.streakColor[i3] = 0.14;
        this.streakColor[i3 + 1] = 0.84;
        this.streakColor[i3 + 2] = 1.0;
      } else {
        // Deep cobalt / violet highlight
        this.streakColor[i3] = 0.32;
        this.streakColor[i3 + 1] = 0.45;
        this.streakColor[i3 + 2] = 1.0;
      }
    } else {
      const hot = this.nextRand();
      if (hot < 0.35) {
        this.streakColor[i3] = 1.0;
        this.streakColor[i3 + 1] = 0.92;
        this.streakColor[i3 + 2] = 0.45;
      } else {
        this.streakColor[i3] = 1.0;
        this.streakColor[i3 + 1] = 0.48;
        this.streakColor[i3 + 2] = 0.08;
      }
    }
    this.streakSpawnDirty[idx] = 1;
  }

  private updateGlowSampleVisual(idx: number): void {
    const mode = this.glowMode[idx];
    const maxAge = this.glowMaxAge[idx];
    const t = maxAge > 0 ? Math.min(1, Math.max(0, this.glowAge[idx] / maxAge)) : 1;
    const i3 = idx * 3;

    // Swell slightly out of the pipe, then taper smoothly into a thin ion wake
    const sizeCurve = t < 0.16 ? 0.85 + (t / 0.16) * 0.38 : 1.23 - ((t - 0.16) / 0.84) * 0.96;
    this.glowSize[idx] = this.glowBaseSize[idx] * Math.max(0.14, sizeCurve);

    const fadeIn = t < 0.06 ? 0.65 + (t / 0.06) * 0.35 : 1.0;
    const fadeOut = Math.pow(1 - t, 1.25);
    this.glowAlpha[idx] = fadeIn * fadeOut;

    if (mode === 1) {
      // Pure Nitrous: White-Cyan -> Neon Cyan -> Electric Cobalt -> Violet Ion Tail
      if (t < 0.18) {
        const k = t / 0.18;
        this.glowColor[i3] = 0.94 - k * 0.72;
        this.glowColor[i3 + 1] = 0.98 - k * 0.08;
        this.glowColor[i3 + 2] = 1.0;
      } else if (t < 0.56) {
        const k = (t - 0.18) / 0.38;
        this.glowColor[i3] = 0.22 - k * 0.08;
        this.glowColor[i3 + 1] = 0.90 - k * 0.34;
        this.glowColor[i3 + 2] = 1.0;
      } else {
        const k = (t - 0.56) / 0.44;
        this.glowColor[i3] = 0.14 + k * 0.34;
        this.glowColor[i3 + 1] = 0.56 - k * 0.36;
        this.glowColor[i3 + 2] = 1.0 - k * 0.06;
      }
    } else {
      // Drift Boost Flare: White-Gold -> Vivid Amber -> Orange-Red
      if (t < 0.22) {
        const k = t / 0.22;
        this.glowColor[i3] = 1.0;
        this.glowColor[i3 + 1] = 0.96 - k * 0.22;
        this.glowColor[i3 + 2] = 0.75 - k * 0.58;
      } else {
        const k = (t - 0.22) / 0.78;
        this.glowColor[i3] = 1.0 - k * 0.12;
        this.glowColor[i3 + 1] = 0.74 - k * 0.54;
        this.glowColor[i3 + 2] = 0.17 - k * 0.11;
      }
    }
  }

  public emitCarTrail(params: NitrousEmitParams): void {
    const count = Math.min(MAX_TRAIL_EMITTERS, Math.max(0, params.emitterCount));
    if (count === 0) return;

    const dt = Math.min(0.05, Math.max(0.0005, params.dt));
    const scale = Math.max(0.35, Math.min(1.25, params.rateScale));
    const coords = params.emitterCoords;
    const isNos = params.mode === 1;
    const speedRatio = Math.min(1.25, Math.max(0, Math.abs(params.speedMs) / 72));

    // Snap continuity on fresh ignition + fire an energetic initial shockwave pulse
    if (!this.wasEmitting || this.prevEmitterCount !== count) {
      for (let e = 0; e < count; e++) {
        const e3 = e * 3;
        this.prevEmitterPos[e3] = coords[e3];
        this.prevEmitterPos[e3 + 1] = coords[e3 + 1];
        this.prevEmitterPos[e3 + 2] = coords[e3 + 2];
      }
      this.prevEmitterCount = count;
      this.wasEmitting = true;

      const burstGlow = Math.max(4, Math.round((isNos ? 10 : 6) * scale));
      for (let b = 0; b < burstGlow; b++) {
        const eIdx = b % count;
        const e3 = eIdx * 3;
        const spread = (this.nextRand() - 0.5) * 3.8;
        const lift = (this.nextRand() - 0.2) * 1.4;
        const jet = (isNos ? 18 : 12) + this.nextRand() * 10;
        this.spawnGlowParticle(
          coords[e3],
          coords[e3 + 1],
          coords[e3 + 2],
          params.carVelX * 0.14 - params.carFwdX * jet + params.carRightX * spread,
          params.carVelY * 0.14 - params.carFwdY * jet + lift,
          params.carVelZ * 0.14 - params.carFwdZ * jet + params.carRightZ * spread,
          (isNos ? 1.15 : 0.85) + this.nextRand() * 0.45,
          isNos ? 0.34 + this.nextRand() * 0.12 : 0.24 + this.nextRand() * 0.08,
          0,
          params.mode,
        );
      }

      const burstStreaks = Math.max(3, Math.round((isNos ? 7 : 4) * scale));
      for (let s = 0; s < burstStreaks; s++) {
        const eIdx = s % count;
        const e3 = eIdx * 3;
        const spread = (this.nextRand() - 0.5) * 4.4;
        const jet = (isNos ? 26 : 18) + this.nextRand() * 14;
        this.spawnStreakParticle(
          coords[e3],
          coords[e3 + 1],
          coords[e3 + 2],
          params.carVelX * 0.12 - params.carFwdX * jet + params.carRightX * spread,
          params.carVelY * 0.12 - params.carFwdY * jet + (this.nextRand() - 0.3) * 1.1,
          params.carVelZ * 0.12 - params.carFwdZ * jet + params.carRightZ * spread,
          isNos ? 1.0 : 0.8,
          (isNos ? 2.1 : 1.4) + speedRatio * 1.35,
          isNos ? 0.25 + this.nextRand() * 0.09 : 0.18 + this.nextRand() * 0.07,
          0,
          params.mode,
        );
      }
    }

    // Continuous sub-frame interpolated glow particles
    const glowRatePerSec = (isNos ? 195 : 110) * scale;
    this.glowAccum += dt * glowRatePerSec;
    const glowToSpawn = Math.min(20, Math.floor(this.glowAccum));
    this.glowAccum -= glowToSpawn;

    for (let s = 0; s < glowToSpawn; s++) {
      const frac = (s + 0.5) / glowToSpawn;
      const exhaustCount = count > 2 ? count - 2 : count;
      const eIdx = s % exhaustCount;
      const e3 = eIdx * 3;

      const sx = this.prevEmitterPos[e3] + (coords[e3] - this.prevEmitterPos[e3]) * frac;
      const sy = this.prevEmitterPos[e3 + 1] + (coords[e3 + 1] - this.prevEmitterPos[e3 + 1]) * frac;
      const sz = this.prevEmitterPos[e3 + 2] + (coords[e3 + 2] - this.prevEmitterPos[e3 + 2]) * frac;

      const jitterX = (this.nextRand() - 0.5) * 1.15;
      const jitterY = (this.nextRand() - 0.35) * 0.72;
      const jetSpeed = (isNos ? 16.5 : 11.0) + this.nextRand() * 8.5;
      const vx = params.carVelX * 0.09 - params.carFwdX * jetSpeed + params.carRightX * jitterX;
      const vy = params.carVelY * 0.09 - params.carFwdY * jetSpeed + jitterY;
      const vz = params.carVelZ * 0.09 - params.carFwdZ * jetSpeed + params.carRightZ * jitterX;

      const baseSize = (isNos ? 0.94 : 0.68) + this.nextRand() * 0.44;
      const maxAge = isNos ? 0.48 + this.nextRand() * 0.18 : 0.28 + this.nextRand() * 0.10;
      const preAge = (1 - frac) * dt * 0.85;

      this.spawnGlowParticle(sx, sy, sz, vx, vy, vz, baseSize, maxAge, preAge, params.mode);
    }

    // Continuous velocity-aligned plasma streak ribbons (exhausts + outer wingtip slipstreams)
    const streakRatePerSec = (isNos ? 120 : 58) * scale;
    this.streakAccum += dt * streakRatePerSec;
    const streaksToSpawn = Math.min(14, Math.floor(this.streakAccum));
    this.streakAccum -= streaksToSpawn;

    for (let s = 0; s < streaksToSpawn; s++) {
      const frac = (s + 0.5) / streaksToSpawn;
      const eIdx = s % count;
      const e3 = eIdx * 3;
      const isWingtip = count > 2 && eIdx >= count - 2;

      const sx = this.prevEmitterPos[e3] + (coords[e3] - this.prevEmitterPos[e3]) * frac;
      const sy = this.prevEmitterPos[e3 + 1] + (coords[e3 + 1] - this.prevEmitterPos[e3 + 1]) * frac;
      const sz = this.prevEmitterPos[e3 + 2] + (coords[e3 + 2] - this.prevEmitterPos[e3 + 2]) * frac;

      const jitterX = (this.nextRand() - 0.5) * (isWingtip ? 0.45 : 1.75);
      const jitterY = (this.nextRand() - 0.4) * (isWingtip ? 0.28 : 0.78);
      const jetSpeed = (isNos ? 26 : 16) + this.nextRand() * 12;
      const vx = params.carVelX * 0.08 - params.carFwdX * jetSpeed + params.carRightX * jitterX;
      const vy = params.carVelY * 0.08 - params.carFwdY * jetSpeed + jitterY;
      const vz = params.carVelZ * 0.08 - params.carFwdZ * jetSpeed + params.carRightZ * jitterX;

      const maxAge = isNos ? 0.34 + this.nextRand() * 0.12 : 0.22 + this.nextRand() * 0.08;
      const len = (isWingtip ? 2.25 : isNos ? 1.9 : 1.15) + speedRatio * 2.15 + this.nextRand() * 0.75;
      const width = isWingtip ? 0.55 + this.nextRand() * 0.2 : isNos ? 1.05 + this.nextRand() * 0.48 : 0.75 + this.nextRand() * 0.32;
      const preAge = (1 - frac) * dt * 0.85;

      this.spawnStreakParticle(sx, sy, sz, vx, vy, vz, width, len, maxAge, preAge, params.mode);
    }

    for (let e = 0; e < count; e++) {
      const e3 = e * 3;
      this.prevEmitterPos[e3] = coords[e3];
      this.prevEmitterPos[e3 + 1] = coords[e3 + 1];
      this.prevEmitterPos[e3 + 2] = coords[e3 + 2];
    }
  }

  public emitSecondaryBurst(
    x: number,
    y: number,
    z: number,
    fwdX: number,
    fwdY: number,
    fwdZ: number,
    speedMs: number,
    rateScale: number,
  ): void {
    const chance = 0.65 * Math.max(0.35, Math.min(1, rateScale));
    if (this.nextRand() > chance) return;
    const vx = fwdX * (speedMs * 0.15 - 16) + (this.nextRand() - 0.5) * 1.4;
    const vy = fwdY * (speedMs * 0.15 - 16) + 0.35 + this.nextRand() * 0.4;
    const vz = fwdZ * (speedMs * 0.15 - 16) + (this.nextRand() - 0.5) * 1.4;
    this.spawnGlowParticle(x, y, z, vx, vy, vz, 0.78, 0.24, 0, 1);
  }

  public step(dt: number): NitrousTrailStepResult {
    const clampedDt = Math.min(0.05, Math.max(0.0001, dt));
    const glowDrag = Math.exp(-3.4 * clampedDt);
    const streakDrag = Math.exp(-2.4 * clampedDt);

    let activeGlow = 0;
    let glowDirty = false;

    for (let i = 0; i < this.glowCapacity; i++) {
      if (this.glowMode[i] === 0) continue;
      glowDirty = true;
      const nextAge = this.glowAge[i] + clampedDt;
      if (nextAge >= this.glowMaxAge[i]) {
        this.glowMode[i] = 0;
        this.glowAlpha[i] = 0;
        this.glowSize[i] = 0;
        continue;
      }
      this.glowAge[i] = nextAge;
      const i3 = i * 3;
      this.glowPos[i3] += this.glowVel[i3] * clampedDt;
      this.glowPos[i3 + 1] += this.glowVel[i3 + 1] * clampedDt;
      this.glowPos[i3 + 2] += this.glowVel[i3 + 2] * clampedDt;

      this.glowVel[i3] *= glowDrag;
      this.glowVel[i3 + 1] = this.glowVel[i3 + 1] * glowDrag + 0.65 * clampedDt;
      this.glowVel[i3 + 2] *= glowDrag;

      this.updateGlowSampleVisual(i);
      activeGlow++;
    }

    let activeStreak = 0;
    let streakDirty = false;

    for (let i = 0; i < this.streakCapacity; i++) {
      const mode = this.streakMode[i];
      if (mode === 0) {
        if (this.streakNeedClearMatrix[i] === 1) {
          streakDirty = true;
        }
        continue;
      }
      streakDirty = true;
      const nextAge = this.streakAge[i] + clampedDt;
      if (nextAge >= this.streakMaxAge[i]) {
        this.streakMode[i] = 0;
        this.streakNeedClearMatrix[i] = 1;
        continue;
      }
      this.streakAge[i] = nextAge;
      const i3 = i * 3;
      this.streakPos[i3] += this.streakVel[i3] * clampedDt;
      this.streakPos[i3 + 1] += this.streakVel[i3 + 1] * clampedDt;
      this.streakPos[i3 + 2] += this.streakVel[i3 + 2] * clampedDt;

      this.streakVel[i3] *= streakDrag;
      this.streakVel[i3 + 1] *= streakDrag;
      this.streakVel[i3 + 2] *= streakDrag;
      activeStreak++;
    }

    this.activeGlowCount = activeGlow;
    this.activeStreakCount = activeStreak;

    return {
      glowDirty,
      streakDirty,
      hasActive: activeGlow > 0 || activeStreak > 0,
    };
  }
}

/**
 * Three.js WebGL renderer wrapper around NitrousTrailCore.
 * Renders all trail glow particles in 1 Points draw call and all velocity-aligned
 * plasma streaks in 1 InstancedMesh draw call (0 draw calls when idle).
 */
export class NitrousTrailRenderer {
  public readonly core: NitrousTrailCore;
  public readonly pointsMesh: THREE.Points;
  public readonly streakMesh: THREE.InstancedMesh;

  private readonly posAttr: THREE.BufferAttribute;
  private readonly colorAttr: THREE.BufferAttribute;
  private readonly alphaAttr: THREE.BufferAttribute;
  private readonly sizeAttr: THREE.BufferAttribute;
  private readonly shaderMat: THREE.ShaderMaterial;
  private readonly streakGeo: THREE.BufferGeometry;
  private readonly streakMat: THREE.MeshBasicMaterial;

  constructor(viewportHeight = 900, pixelRatio = 1) {
    this.core = new NitrousTrailCore();

    const pGeo = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(this.core.glowPos, 3);
    this.posAttr.setUsage(THREE.DynamicDrawUsage);
    this.colorAttr = new THREE.BufferAttribute(this.core.glowColor, 3);
    this.colorAttr.setUsage(THREE.DynamicDrawUsage);
    this.alphaAttr = new THREE.BufferAttribute(this.core.glowAlpha, 1);
    this.alphaAttr.setUsage(THREE.DynamicDrawUsage);
    this.sizeAttr = new THREE.BufferAttribute(this.core.glowSize, 1);
    this.sizeAttr.setUsage(THREE.DynamicDrawUsage);

    pGeo.setAttribute('position', this.posAttr);
    pGeo.setAttribute('aColor', this.colorAttr);
    pGeo.setAttribute('aAlpha', this.alphaAttr);
    pGeo.setAttribute('aSize', this.sizeAttr);

    this.shaderMat = new THREE.ShaderMaterial({
      uniforms: {
        uPointScale: { value: this.computePointScale(viewportHeight, pixelRatio) },
        uMaxPointSize: { value: 92.0 },
      },
      vertexShader: `
        attribute float aSize;
        attribute float aAlpha;
        attribute vec3 aColor;
        uniform float uPointScale;
        uniform float uMaxPointSize;
        varying float vAlpha;
        varying vec3 vColor;

        void main() {
          if (aAlpha <= 0.002 || aSize <= 0.002) {
            gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
            gl_PointSize = 0.0;
            vAlpha = 0.0;
            vColor = vec3(0.0);
            return;
          }
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          float dist = -mvPosition.z;
          if (dist <= 0.25) {
            gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
            gl_PointSize = 0.0;
            vAlpha = 0.0;
            vColor = vec3(0.0);
            return;
          }
          gl_Position = projectionMatrix * mvPosition;
          gl_PointSize = clamp(aSize * (uPointScale / dist), 1.5, uMaxPointSize);
          vAlpha = aAlpha;
          vColor = aColor;
        }
      `,
      fragmentShader: `
        varying float vAlpha;
        varying vec3 vColor;

        void main() {
          vec2 d = gl_PointCoord - vec2(0.5);
          float r2 = dot(d, d) * 4.0;
          if (r2 > 1.0) discard;
          float core = exp(-r2 * 5.2);
          float halo = pow(max(0.0, 1.0 - r2), 2.2);
          float intensity = clamp(core * 1.05 + halo * 0.62, 0.0, 1.0);
          vec3 col = mix(vColor, vec3(0.95, 0.99, 1.0), core * 0.55);
          float a = intensity * vAlpha * 0.85;
          gl_FragColor = vec4(col * a, a);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
      toneMapped: false,
    });

    this.pointsMesh = new THREE.Points(pGeo, this.shaderMat);
    this.pointsMesh.frustumCulled = false;
    this.pointsMesh.visible = false;

    // Tapered 5-sided plasma needle oriented along +Z
    this.streakGeo = new THREE.CylinderGeometry(0.014, 0.056, 1.0, 5, 1, false);
    this.streakGeo.rotateX(Math.PI / 2);
    this.streakMat = new THREE.MeshBasicMaterial({
      color: '#FFFFFF',
      transparent: true,
      opacity: 0.88,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });

    this.streakMesh = new THREE.InstancedMesh(this.streakGeo, this.streakMat, this.core.streakCapacity);
    this.streakMesh.frustumCulled = false;
    this.streakMesh.visible = false;

    _scale.set(0, 0, 0);
    _q.identity();
    _pos.set(0, 0, 0);
    _mat.compose(_pos, _q, _scale);
    _col.setRGB(0.2, 0.85, 1.0);
    for (let i = 0; i < this.core.streakCapacity; i++) {
      this.streakMesh.setMatrixAt(i, _mat);
      this.streakMesh.setColorAt(i, _col);
    }
    this.streakMesh.instanceMatrix.needsUpdate = true;
    if (this.streakMesh.instanceColor) {
      this.streakMesh.instanceColor.needsUpdate = true;
    }
  }

  private computePointScale(heightPx: number, pixelRatio: number): number {
    return Math.max(240, heightPx * Math.max(1, pixelRatio) * 0.66);
  }

  public setViewportScale(heightPx: number, pixelRatio: number): void {
    this.shaderMat.uniforms.uPointScale.value = this.computePointScale(heightPx, pixelRatio);
  }

  public clear(): void {
    this.core.clear();
    this.pointsMesh.visible = false;
    this.streakMesh.visible = false;
    _scale.set(0, 0, 0);
    _q.identity();
    _pos.set(0, 0, 0);
    _mat.compose(_pos, _q, _scale);
    for (let i = 0; i < this.core.streakCapacity; i++) {
      this.streakMesh.setMatrixAt(i, _mat);
    }
    this.streakMesh.instanceMatrix.needsUpdate = true;
  }

  public update(dt: number): void {
    const res = this.core.step(dt);

    if (res.glowDirty) {
      this.posAttr.needsUpdate = true;
      this.colorAttr.needsUpdate = true;
      this.alphaAttr.needsUpdate = true;
      this.sizeAttr.needsUpdate = true;
    }
    this.pointsMesh.visible = this.core.activeGlowCount > 0;

    if (res.streakDirty) {
      let colorDirty = false;
      for (let i = 0; i < this.core.streakCapacity; i++) {
        const mode = this.core.streakMode[i];
        const i3 = i * 3;
        if (mode === 0) {
          if (this.core.streakNeedClearMatrix[i] === 1) {
            this.core.streakNeedClearMatrix[i] = 0;
            _scale.set(0, 0, 0);
            _pos.set(0, 0, 0);
            _q.identity();
            _mat.compose(_pos, _q, _scale);
            this.streakMesh.setMatrixAt(i, _mat);
          }
          continue;
        }

        const t = Math.min(1, Math.max(0, this.core.streakAge[i] / this.core.streakMaxAge[i]));
        const life = 1 - t;
        const vx = this.core.streakVel[i3];
        const vy = this.core.streakVel[i3 + 1];
        const vz = this.core.streakVel[i3 + 2];
        const vLen = Math.hypot(vx, vy, vz);

        if (vLen > 0.001) {
          _dir.set(vx / vLen, vy / vLen, vz / vLen);
          _q.setFromUnitVectors(_zAxis, _dir);
        } else {
          _q.identity();
        }

        const wScale = this.core.streakWidth[i] * Math.max(0.15, life);
        const lScale = this.core.streakLength[i] * (0.35 + life * 0.85);
        _pos.set(this.core.streakPos[i3], this.core.streakPos[i3 + 1], this.core.streakPos[i3 + 2]);
        _scale.set(wScale, wScale, lScale);
        _mat.compose(_pos, _q, _scale);
        this.streakMesh.setMatrixAt(i, _mat);

        if (this.core.streakSpawnDirty[i] === 1) {
          this.core.streakSpawnDirty[i] = 0;
          _col.setRGB(
            this.core.streakColor[i3],
            this.core.streakColor[i3 + 1],
            this.core.streakColor[i3 + 2],
          );
          this.streakMesh.setColorAt(i, _col);
          colorDirty = true;
        }
      }
      this.streakMesh.instanceMatrix.needsUpdate = true;
      if (colorDirty && this.streakMesh.instanceColor) {
        this.streakMesh.instanceColor.needsUpdate = true;
      }
    }
    this.streakMesh.visible = this.core.activeStreakCount > 0;
  }

  public dispose(): void {
    this.pointsMesh.geometry.dispose();
    this.shaderMat.dispose();
    this.streakGeo.dispose();
    this.streakMat.dispose();
  }
}
