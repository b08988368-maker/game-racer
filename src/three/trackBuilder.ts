import * as THREE from 'three';
import { EnvironmentId, GarageLightingMood, TrackId, TrackObstacleCollider } from '../types/game';
import {
  AsphaltVariant,
  createAsphaltNormalTexture,
  createAsphaltRoughnessTexture,
  createAsphaltTexture,
  createBarrierTexture,
  createBillboardTexture,
  createBrakingBoardTexture,
  createBuildingFacadeTexture,
  createCheckeredFinishLineTexture,
  createCornerChevronTexture,
  createCurbTexture,
  createGarageFloorTexture,
  createGridStallTexture,
  createGroundTerrainTexture,
  createHighwaySignTexture,
  createLaunchLineTexture,
  createLightGlowTexture,
  createRampChevronTexture,
  createRoadLightPoolTexture,
  createRoadShortcutArrowTexture,
  createShortcutAdvanceSignTexture,
  createShortcutSignTexture,
  createShortcutSurfaceTexture,
  createStartBannerTexture,
  createTunnelPortalTexture,
  createWetAsphaltRoughnessTexture,
} from './textures';
import { computeRampDeckHeight } from './gameplayUpgrades';

export interface TrackSample {
  point: THREE.Vector3;
  tangent: THREE.Vector3;
  right: THREE.Vector3;
  slopePitch: number;
  bankAngle: number;
  progress: number; // 0..1
  index: number;
}

export interface SpeedTrap {
  id: number;
  position: THREE.Vector3;
  tangent: THREE.Vector3;
  progress: number;
  targetKmh: number;
  cooldownTimer: number;
  flashMesh: THREE.Mesh;
}

export interface PursuitBreaker {
  id: number;
  position: THREE.Vector3;
  group: THREE.Group;
  triggered: boolean;
  collapseAnim: number;
  respawnTimer: number;
}

export interface CooldownZone {
  id: number;
  position: THREE.Vector3;
  radius: number;
}

export interface ServiceBay {
  id: number;
  position: THREE.Vector3;
  radius: number;
}

export interface TrackBoostPad {
  id: number;
  position: THREE.Vector3;
  tangent: THREE.Vector3;
  progress: number;
  trackIdx: number;
  cooldown: number;
  padMat: THREE.MeshBasicMaterial;
}

export type TrackPickupKind = 'bounty' | 'nitrous' | 'repair' | 'jammer';

export interface TrackPickup {
  id: number;
  kind: TrackPickupKind;
  position: THREE.Vector3;
  group: THREE.Group;
  collected: boolean;
  respawnTimer: number;
}

export interface TrackRamp {
  id: number;
  position: THREE.Vector3;
  tangent: THREE.Vector3;
  right: THREE.Vector3;
  lateralCenter: number;
  halfWidth: number;
  length: number;
  height: number;
  launchAngle: number;
  trackIdx: number;
}

export interface SmashableProp {
  id: number;
  homePos: THREE.Vector3;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  rotVel: THREE.Vector3;
  mesh: THREE.Mesh;
  hit: boolean;
  respawnTimer: number;
}

export interface TollboothGate {
  id: number;
  progress: number;
  position: THREE.Vector3;
  beaconMat: THREE.MeshStandardMaterial;
  group: THREE.Group;
}

export interface ShortcutGatePlank {
  mesh: THREE.Mesh;
  homePos: THREE.Vector3;
  vel: THREE.Vector3;
  rotVel: THREE.Vector3;
  smashed: boolean;
  respawnTimer: number;
}

export interface TrackShortcut {
  id: number;
  label: string;
  startIdx: number;
  endIdx: number;
  entryCutStartIdx: number;
  entryCutEndIdx: number;
  exitCutStartIdx: number;
  exitCutEndIdx: number;
  innerStartFrac: number;
  innerEndFrac: number;
  side: -1 | 1; // -1 = left exit, +1 = right exit
  halfWidth: number;
  points: THREE.Vector3[];
  tangents: THREE.Vector3[];
  slopePitches: number[];
  entryPos: THREE.Vector3;
  exitPos: THREE.Vector3;
  planks: ShortcutGatePlank[];
  minimapPoints: { x: number; z: number }[];
}

export interface BuiltTrack {
  id: TrackId;
  environment: Exclude<EnvironmentId, 'auto'>;
  group: THREE.Group;
  curve: THREE.CatmullRomCurve3;
  samples: TrackSample[];
  totalLength: number;
  roadHalfWidth: number;
  barrierHalfWidth: number;
  roadMat: THREE.MeshStandardMaterial;
  speedTraps: SpeedTrap[];
  pursuitBreakers: PursuitBreaker[];
  cooldownZones: CooldownZone[];
  serviceBays: ServiceBay[];
  boostPads: TrackBoostPad[];
  pickups: TrackPickup[];
  ramps: TrackRamp[];
  smashables: SmashableProp[];
  tollbooths: TollboothGate[];
  shortcuts: TrackShortcut[];
  obstacles: TrackObstacleCollider[];
  tunnelRanges: { startIdx: number; endIdx: number }[];
  minimapPath: { x: number; z: number }[];
  getClosestTrackInfo: (
    x: number,
    z: number,
    hintIndex?: number,
    currentY?: number,
  ) => {
    sample: TrackSample;
    lateralOffset: number;
    elevationY: number;
    slopePitch: number;
    bankAngle: number;
    distanceSq: number;
  };
  queryShortcut: (
    x: number,
    z: number,
    hintShortcutId?: number | null,
  ) => {
    shortcut: TrackShortcut;
    ptIndex: number;
    frac: number;
    lateral: number;
    elevationY: number;
    slopePitch: number;
    tangent: THREE.Vector3;
    distanceSq: number;
  } | null;
  crowdStats: {
    drawCalls: number;
    spectatorCount: number;
    cheeringCount: number;
  };
  setAtmosphereLighting: (darknessFactor: number, roadWetness: number, rainIntensity: number) => void;
  updateAnimations: (
    timeSec: number,
    countdownInt: number,
    introActive: boolean,
    playerX?: number,
    playerZ?: number,
  ) => void;
  dispose: () => void;
}

const SAMPLE_COUNT = 720;

export interface StartingGridSlotPose {
  slotIndex: number;
  position: THREE.Vector3;
  tangent: THREE.Vector3;
  right: THREE.Vector3;
  slopePitch: number;
  bankAngle: number;
  heading: number;
  progress: number;
  sampleIdx: number;
  lateralOffset: number;
  distanceBehindStartM: number;
}

function sampleTrackAtSignedOffset(
  samples: TrackSample[],
  totalLength: number,
  offsetFromStartM: number,
): {
  point: THREE.Vector3;
  tangent: THREE.Vector3;
  right: THREE.Vector3;
  slopePitch: number;
  bankAngle: number;
  sampleIdx: number;
  progress: number;
} {
  const n = samples.length;
  if (n === 0) {
    return {
      point: new THREE.Vector3(),
      tangent: new THREE.Vector3(0, 0, -1),
      right: new THREE.Vector3(1, 0, 0),
      slopePitch: 0,
      bankAngle: 0,
      sampleIdx: 0,
      progress: 0,
    };
  }
  let currIdx = 0;
  let remaining = Math.abs(offsetFromStartM);
  const forward = offsetFromStartM >= 0;

  for (let step = 0; step < n; step++) {
    const nextIdx = forward ? (currIdx + 1) % n : (currIdx - 1 + n) % n;
    const segLen = samples[currIdx].point.distanceTo(samples[nextIdx].point);
    if (remaining <= segLen || segLen <= 0.0001) {
      const alpha = segLen > 0.0001 ? THREE.MathUtils.clamp(remaining / segLen, 0, 1) : 0;
      const sA = samples[currIdx];
      const sB = samples[nextIdx];
      const point = new THREE.Vector3().lerpVectors(sA.point, sB.point, alpha);
      const tangent = new THREE.Vector3().lerpVectors(sA.tangent, sB.tangent, alpha).normalize();
      const right = new THREE.Vector3().lerpVectors(sA.right, sB.right, alpha).normalize();
      const slopePitch = THREE.MathUtils.lerp(sA.slopePitch, sB.slopePitch, alpha);
      const bankAngle = THREE.MathUtils.lerp(sA.bankAngle, sB.bankAngle, alpha);
      const lenSafe = Math.max(1, totalLength);
      const progress = forward
        ? THREE.MathUtils.clamp(offsetFromStartM / lenSafe, 0, 0.4999)
        : THREE.MathUtils.clamp(1 - Math.abs(offsetFromStartM) / lenSafe, 0.5, 0.9999);
      return {
        point,
        tangent,
        right,
        slopePitch,
        bankAngle,
        sampleIdx: alpha < 0.5 ? currIdx : nextIdx,
        progress,
      };
    }
    remaining -= segLen;
    currIdx = nextIdx;
  }

  const fallback = samples[0];
  return {
    point: fallback.point.clone(),
    tangent: fallback.tangent.clone(),
    right: fallback.right.clone(),
    slopePitch: fallback.slopePitch,
    bankAngle: fallback.bankAngle,
    sampleIdx: 0,
    progress: 0,
  };
}

export function getStartingGridSlotPose(
  track: { samples: TrackSample[]; totalLength: number; roadHalfWidth: number },
  slotIndex: number,
): StartingGridSlotPose {
  const safeSlot = Math.max(0, Math.floor(slotIndex));
  const distanceBehindStartM = 8.5 + safeSlot * 6.0;
  const laneSign = safeSlot % 2 === 0 ? -1 : 1;
  const laneGridX = Math.min(3.15, track.roadHalfWidth * 0.28);
  const lateralOffset = laneSign * laneGridX;

  const sampled = sampleTrackAtSignedOffset(track.samples, track.totalLength, -distanceBehindStartM);
  const position = sampled.point.clone().addScaledVector(sampled.right, lateralOffset);
  position.y += lateralOffset * Math.sin(sampled.bankAngle);
  const heading = Math.atan2(-sampled.tangent.x, -sampled.tangent.z);

  return {
    slotIndex: safeSlot,
    position,
    tangent: sampled.tangent,
    right: sampled.right,
    slopePitch: sampled.slopePitch,
    bankAngle: sampled.bankAngle,
    heading,
    progress: sampled.progress,
    sampleIdx: sampled.sampleIdx,
    lateralOffset,
    distanceBehindStartM,
  };
}

export function getTrackRoadHalfWidth(trackId: TrackId): number {
  switch (trackId) {
    // ONLY 2 wide high-speed circuits allowed; all 8 others are narrower technical circuits
    case 'hwy99_speedway':
      return 14.6;
    case 'gray_point_bay':
      return 14.0;
    case 'rockport_loop':
      return 10.8;
    case 'camden_coast':
      return 10.6;
    case 'rosewood_park':
      return 10.5;
    case 'silverton_pass':
      return 10.4;
    case 'heritage_forest':
      return 10.2;
    case 'rosewood_canyon':
      return 10.1;
    case 'blackridge_summit':
      return 9.9;
    case 'downtown_labyrinth':
      return 9.8;
  }
}

export interface ComputedShortcutCorridor {
  def: ShortcutDef;
  scHalfW: number;
  scSegs: number;
  startIdx: number;
  endIdx: number;
  entryCutStartIdx: number;
  entryCutEndIdx: number;
  exitCutStartIdx: number;
  exitCutEndIdx: number;
  entryPos: THREE.Vector3;
  exitPos: THREE.Vector3;
  scPts: THREE.Vector3[];
  scTangents: THREE.Vector3[];
  scRights: THREE.Vector3[];
  scSlopePitches: number[];
  innerStartJ: number;
  innerEndJ: number;
  innerStartFrac: number;
  innerEndFrac: number;
}

function trackIdxDist(a: number, b: number): number {
  const raw = Math.abs(a - b);
  return Math.min(raw, SAMPLE_COUNT - raw);
}

function computeShortcutCorridor(
  samples: TrackSample[],
  roadHalfWidth: number,
  barrierHalfWidth: number,
  def: ShortcutDef,
): ComputedShortcutCorridor {
  const up = new THREE.Vector3(0, 1, 0);
  const startIdx = Math.floor(SAMPLE_COUNT * def.startProg) % SAMPLE_COUNT;
  const endIdx = Math.floor(SAMPLE_COUNT * def.endProg) % SAMPLE_COUNT;

  const entryCutStartIdx = (startIdx - 4 + SAMPLE_COUNT) % SAMPLE_COUNT;
  let entryCutEndIdx = (startIdx + 5 + SAMPLE_COUNT) % SAMPLE_COUNT;
  let exitCutStartIdx = (endIdx - 5 + SAMPLE_COUNT) % SAMPLE_COUNT;
  const exitCutEndIdx = (endIdx + 4 + SAMPLE_COUNT) % SAMPLE_COUNT;

  const scStartFIdx = (entryCutStartIdx + 1) % SAMPLE_COUNT;
  const scEndFIdx = (exitCutEndIdx - 1 + SAMPLE_COUNT) % SAMPLE_COUNT;
  const sScStart = samples[scStartFIdx];
  const sScEnd = samples[scEndFIdx];

  const scHalfW = 6.2;
  const mouthLat = roadHalfWidth + scHalfW - 0.65;
  const entryCenterLat = def.side * mouthLat;
  const entryPos = sScStart.point.clone().addScaledVector(sScStart.right, entryCenterLat);
  entryPos.y += 0.036 + entryCenterLat * Math.sin(sScStart.bankAngle);

  const exitCenterLat = def.side * mouthLat;
  const exitPos = sScEnd.point.clone().addScaledVector(sScEnd.right, exitCenterLat);
  exitPos.y += 0.036 + exitCenterLat * Math.sin(sScEnd.bankAngle);

  // Main deck outer edge = barrierHalfWidth + 2.4, shortcut deck outer edge = scHalfW + 2.2
  // Require at least 2.6m of air gap between decks so concrete walls/decks/guardrails NEVER collide
  const minSafeDeckDist = barrierHalfWidth + scHalfW + 7.2;
  const baseBypassDist = barrierHalfWidth + scHalfW + 9.2;
  const fullSpan = (exitCutEndIdx - entryCutStartIdx + SAMPLE_COUNT) % SAMPLE_COUNT;
  const scSpan = (scEndFIdx - scStartFIdx + SAMPLE_COUNT) % SAMPLE_COUNT;
  const scSegs = 56;

  const sampleTrackAtFloat = (fIdx: number) => {
    const wrapped = ((fIdx % SAMPLE_COUNT) + SAMPLE_COUNT) % SAMPLE_COUNT;
    const i0 = Math.floor(wrapped) % SAMPLE_COUNT;
    const i1 = (i0 + 1) % SAMPLE_COUNT;
    const frac = wrapped - Math.floor(wrapped);
    const a = samples[i0];
    const b = samples[i1];
    const pt = new THREE.Vector3().lerpVectors(a.point, b.point, frac);
    const rgt = new THREE.Vector3().lerpVectors(a.right, b.right, frac).normalize();
    return { pt, rgt };
  };

  const smoothstep01 = (t: number) => {
    const c = THREE.MathUtils.clamp(t, 0, 1);
    return c * c * (3 - 2 * c);
  };

  // Seed initial points strictly along the def.side corridor of the main track
  const scPts: THREE.Vector3[] = [];
  const pairedBase: { pt: THREE.Vector3; rgt: THREE.Vector3 }[] = [];
  const archBulge = 12 + def.pullFactor * 52;

  for (let j = 0; j <= scSegs; j++) {
    const u = j / scSegs;
    const ref = sampleTrackAtFloat(scStartFIdx + u * scSpan);
    pairedBase.push(ref);

    if (j === 0) {
      scPts.push(entryPos.clone());
      continue;
    }
    if (j === scSegs) {
      scPts.push(exitPos.clone());
      continue;
    }

    let latMag: number;
    if (u < 0.16) {
      latMag = THREE.MathUtils.lerp(mouthLat, baseBypassDist, smoothstep01(u / 0.16));
    } else if (u > 0.84) {
      latMag = THREE.MathUtils.lerp(mouthLat, baseBypassDist, smoothstep01((1 - u) / 0.16));
    } else {
      const midPhase = (u - 0.16) / 0.68;
      latMag = baseBypassDist + archBulge * Math.sin(Math.PI * midPhase);
    }

    const pt = ref.pt.clone().addScaledVector(ref.rgt, def.side * latMag);
    if (j <= 6) {
      pt.y = THREE.MathUtils.lerp(entryPos.y, ref.pt.y, smoothstep01(j / 6));
    } else if (j >= scSegs - 6) {
      pt.y = THREE.MathUtils.lerp(exitPos.y, ref.pt.y, smoothstep01((scSegs - j) / 6));
    }
    scPts.push(pt);
  }

  // Smooth elevation Y over the interior so bridges/ramps never kink vertically
  for (let pass = 0; pass < 3; pass++) {
    for (let j = 2; j <= scSegs - 2; j++) {
      scPts[j].y = THREE.MathUtils.lerp(scPts[j].y, (scPts[j - 1].y + scPts[j + 1].y) * 0.5, 0.35);
    }
  }

  const enforcePointConstraints = (j: number) => {
    const pt = scPts[j];
    const ref = pairedBase[j];
    const minSameSideLat =
      j <= 6
        ? THREE.MathUtils.lerp(mouthLat, minSafeDeckDist, smoothstep01(j / 6))
        : j >= scSegs - 6
          ? THREE.MathUtils.lerp(mouthLat, minSafeDeckDist, smoothstep01((scSegs - j) / 6))
          : minSafeDeckDist;

    // 1. Guarantee point NEVER crosses onto -def.side or pinches its paired main road segment
    const curLat = (pt.x - ref.pt.x) * ref.rgt.x + (pt.z - ref.pt.z) * ref.rgt.z;
    if (curLat * def.side < minSameSideLat) {
      const delta = def.side * minSameSideLat - curLat;
      pt.x += ref.rgt.x * delta;
      pt.z += ref.rgt.z * delta;
    }

    // 2. Enforce global co-planar clearance AND bridge headroom against ALL non-mouth main track samples
    const checkAllSamples = j >= 6 && j <= scSegs - 6;
    const reqDist = checkAllSamples ? minSafeDeckDist : mouthLat + 0.5;
    for (let pass = 0; pass < 4; pass++) {
      let closestPt: THREE.Vector3 | null = null;
      let closestDistSq = reqDist * reqDist;
      for (let ti = 0; ti < SAMPLE_COUNT; ti++) {
        if (j <= 7 && trackIdxDist(ti, startIdx) <= 5) continue;
        if (j >= scSegs - 7 && trackIdxDist(ti, endIdx) <= 5) continue;
        const tp = samples[ti].point;
        const dySigned = tp.y - pt.y;
        const unsafeVert =
          dySigned >= 0 ? dySigned < 16.5 : -dySigned < 15.0;
        if (!unsafeVert) continue;
        const dx = pt.x - tp.x;
        const dz = pt.z - tp.z;
        const dSq = dx * dx + dz * dz;
        if (dSq < closestDistSq) {
          closestDistSq = dSq;
          closestPt = tp;
        }
      }
      if (!closestPt) break;
      const pushX = pt.x - closestPt.x;
      const pushZ = pt.z - closestPt.z;
      const pushLen = Math.hypot(pushX, pushZ);
      let dirX: number;
      let dirZ: number;
      if (pushLen < 0.05) {
        dirX = ref.rgt.x * def.side;
        dirZ = ref.rgt.z * def.side;
      } else {
        dirX = pushX / pushLen;
        dirZ = pushZ / pushLen;
      }
      pt.x = closestPt.x + dirX * reqDist;
      pt.z = closestPt.z + dirZ * reqDist;

      // Re-assert same-side invariant after radial push so we never cross centerline
      const postLat = (pt.x - ref.pt.x) * ref.rgt.x + (pt.z - ref.pt.z) * ref.rgt.z;
      if (postLat * def.side < minSameSideLat) {
        const delta = def.side * minSameSideLat - postLat;
        pt.x += ref.rgt.x * delta;
        pt.z += ref.rgt.z * delta;
      }
    }
  };

  for (let iter = 0; iter < 8; iter++) {
    for (let j = 2; j <= scSegs - 2; j++) {
      const ax = (scPts[j - 1].x + scPts[j + 1].x) * 0.5;
      const az = (scPts[j - 1].z + scPts[j + 1].z) * 0.5;
      scPts[j].x = THREE.MathUtils.lerp(scPts[j].x, ax, 0.36);
      scPts[j].z = THREE.MathUtils.lerp(scPts[j].z, az, 0.36);
    }
    for (let j = 1; j <= scSegs - 1; j++) {
      enforcePointConstraints(j);
    }
  }

  // Final smoothing + strict post-smooth constraint enforcement with ZERO unguarded relaxation
  for (let j = 2; j <= scSegs - 2; j++) {
    const ax = (scPts[j - 1].x + scPts[j + 1].x) * 0.5;
    const az = (scPts[j - 1].z + scPts[j + 1].z) * 0.5;
    scPts[j].x = THREE.MathUtils.lerp(scPts[j].x, ax, 0.22);
    scPts[j].z = THREE.MathUtils.lerp(scPts[j].z, az, 0.22);
  }
  for (let j = 1; j <= scSegs - 1; j++) {
    enforcePointConstraints(j);
  }

  const scTangents: THREE.Vector3[] = [];
  const scRights: THREE.Vector3[] = [];
  const scSlopePitches: number[] = [];

  for (let j = 0; j <= scSegs; j++) {
    const nextPt = scPts[Math.min(scSegs, j + 1)];
    const prevPt = scPts[Math.max(0, j - 1)];
    const dx = nextPt.x - prevPt.x;
    const dy = nextPt.y - prevPt.y;
    const dz = nextPt.z - prevPt.z;
    const horiz = Math.hypot(dx, dz) || 1;
    scSlopePitches.push(Math.atan2(dy, horiz));

    const tan = new THREE.Vector3(dx, 0, dz).normalize();
    scTangents.push(tan);
    scRights.push(new THREE.Vector3().crossVectors(tan, up).normalize());
  }

  // Inner wall & inner retaining deck only begin once the inner deck edge (scHalfW + 2.2) clears main deck edge (barrierHalfWidth + 2.4)
  const minCoplanarDistToMainSq = (p: THREE.Vector3) => {
    let bestSq = Infinity;
    for (let k = 0; k < SAMPLE_COUNT; k++) {
      const tp = samples[k].point;
      if (Math.abs(p.y - tp.y) >= 15.0) continue;
      const dx = p.x - tp.x;
      const dz = p.z - tp.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestSq) bestSq = dSq;
    }
    return bestSq;
  };
  const innerEdgeClearSq = (barrierHalfWidth + 4.8) * (barrierHalfWidth + 4.8);
  let innerStartJ = 7;
  for (let j = 6; j <= Math.floor(scSegs * 0.36); j++) {
    const innerEdgePt = scPts[j].clone().addScaledVector(scRights[j], -def.side * scHalfW);
    if (minCoplanarDistToMainSq(innerEdgePt) >= innerEdgeClearSq) {
      innerStartJ = j;
      break;
    }
  }
  let innerEndJ = scSegs - 7;
  for (let j = scSegs - 6; j >= Math.floor(scSegs * 0.64); j--) {
    const innerEdgePt = scPts[j].clone().addScaledVector(scRights[j], -def.side * scHalfW);
    if (minCoplanarDistToMainSq(innerEdgePt) >= innerEdgeClearSq) {
      innerEndJ = j;
      break;
    }
  }

  // Synchronize main-track barrier cutout bounds with innerStartJ / innerEndJ so the main barrier
  // remains completely open across the entire merge wedge and never slices across the gore throat.
  const targetEntrySpan = Math.max(9, Math.ceil((innerStartJ / scSegs) * scSpan) + 2);
  const targetExitSpan = Math.max(9, Math.ceil(((scSegs - innerEndJ) / scSegs) * scSpan) + 2);
  const maxEachSpan = Math.max(9, Math.floor((fullSpan - 4) * 0.5));
  const entryCutSpan = Math.min(targetEntrySpan, maxEachSpan);
  const exitCutSpan = Math.min(targetExitSpan, maxEachSpan);
  entryCutEndIdx = (entryCutStartIdx + entryCutSpan) % SAMPLE_COUNT;
  exitCutStartIdx = (exitCutEndIdx - exitCutSpan + SAMPLE_COUNT) % SAMPLE_COUNT;

  return {
    def,
    scHalfW,
    scSegs,
    startIdx,
    endIdx,
    entryCutStartIdx,
    entryCutEndIdx,
    exitCutStartIdx,
    exitCutEndIdx,
    entryPos,
    exitPos,
    scPts,
    scTangents,
    scRights,
    scSlopePitches,
    innerStartJ,
    innerEndJ,
    innerStartFrac: innerStartJ / scSegs,
    innerEndFrac: innerEndJ / scSegs,
  };
}

export function computeTrackSampledCorridors(trackId: TrackId): {
  roadHalfWidth: number;
  barrierHalfWidth: number;
  samples: TrackSample[];
  shortcuts: ComputedShortcutCorridor[];
} {
  const roadHalfWidth = getTrackRoadHalfWidth(trackId);
  const barrierHalfWidth = roadHalfWidth + 2.2;
  const controlPts = getControlPoints(trackId);
  const curve = new THREE.CatmullRomCurve3(controlPts, true, 'catmullrom', 0.48);
  const spacedPts = curve.getSpacedPoints(SAMPLE_COUNT);
  const up = new THREE.Vector3(0, 1, 0);

  const rawSamples: {
    point: THREE.Vector3;
    tangent: THREE.Vector3;
    right: THREE.Vector3;
    slopePitch: number;
    rawBank: number;
  }[] = [];

  for (let i = 0; i < SAMPLE_COUNT; i++) {
    const pt = spacedPts[i].clone();
    const prevPt = spacedPts[(i - 2 + SAMPLE_COUNT) % SAMPLE_COUNT];
    const nextPt = spacedPts[(i + 1) % SAMPLE_COUNT];
    const aheadPt = spacedPts[(i + 2) % SAMPLE_COUNT];

    const dir3D = new THREE.Vector3().subVectors(nextPt, pt);
    const horizLen = Math.hypot(dir3D.x, dir3D.z) || 1;
    const slopePitch = Math.atan2(dir3D.y, horizLen);
    const tangent = new THREE.Vector3(dir3D.x, 0, dir3D.z).normalize();
    const right = new THREE.Vector3().crossVectors(tangent, up).normalize();

    const tPrev = new THREE.Vector2(pt.x - prevPt.x, pt.z - prevPt.z).normalize();
    const tNext = new THREE.Vector2(aheadPt.x - pt.x, aheadPt.z - pt.z).normalize();
    const cross2d = tPrev.x * tNext.y - tPrev.y * tNext.x;
    const rawBank = THREE.MathUtils.clamp(-cross2d * 0.9, -0.055, 0.055);

    rawSamples.push({ point: pt, tangent, right, slopePitch, rawBank });
  }

  const samples: TrackSample[] = [];
  for (let i = 0; i < SAMPLE_COUNT; i++) {
    let bankSum = 0;
    for (let k = -4; k <= 4; k++) {
      bankSum += rawSamples[(i + k + SAMPLE_COUNT) % SAMPLE_COUNT].rawBank;
    }
    samples.push({
      point: rawSamples[i].point,
      tangent: rawSamples[i].tangent,
      right: rawSamples[i].right,
      slopePitch: rawSamples[i].slopePitch,
      bankAngle: bankSum / 9,
      progress: i / SAMPLE_COUNT,
      index: i,
    });
  }

  const defs = getShortcutDefs(trackId);
  const shortcuts = defs.map((def) => computeShortcutCorridor(samples, roadHalfWidth, barrierHalfWidth, def));
  return { roadHalfWidth, barrierHalfWidth, samples, shortcuts };
}

function scaleTrackXZ(pts: THREE.Vector3[], scale = 1.36): THREE.Vector3[] {
  return pts.map((p) => new THREE.Vector3(p.x * scale, p.y, p.z * scale));
}

export function getControlPoints(trackId: TrackId): THREE.Vector3[] {
  switch (trackId) {
    case 'rosewood_park':
      // Collegiate Village Switchbacks, Valley Plunge & Upper Y=24 Overpass over Lower Y=1 Straight
      return scaleTrackXZ([
        new THREE.Vector3(0, 0, 340),
        new THREE.Vector3(0, 1, -20),
        new THREE.Vector3(-40, 6, -280),
        new THREE.Vector3(-280, 22, -480),
        new THREE.Vector3(-680, 34, -460),
        new THREE.Vector3(-820, 14, -140),
        new THREE.Vector3(-480, 6, -180),
        new THREE.Vector3(-190, 22, -20),
        new THREE.Vector3(190, 24, -20),
        new THREE.Vector3(580, 28, -160),
        new THREE.Vector3(780, 8, 160),
        new THREE.Vector3(460, 2, 410),
        new THREE.Vector3(190, 18, 560),
        new THREE.Vector3(-90, 2, 500),
      ]);

    case 'hwy99_speedway':
      // FAST #1/2: High-Speed Tri-Oval + Braided Y=24 Interchange, Sweeping Chicane & Valley Dip
      return scaleTrackXZ([
        new THREE.Vector3(0, 0, 460),
        new THREE.Vector3(0, 2, -60),
        new THREE.Vector3(40, 2, -580),
        new THREE.Vector3(420, 22, -980),
        new THREE.Vector3(980, 30, -820),
        new THREE.Vector3(1180, 8, -320),
        new THREE.Vector3(740, 16, -80),
        new THREE.Vector3(220, 24, -60),
        new THREE.Vector3(-220, 24, -60),
        new THREE.Vector3(-840, 14, 180),
        new THREE.Vector3(-720, 26, 620),
        new THREE.Vector3(-220, 4, 820),
      ]);

    case 'camden_coast':
      // Peninsula Coastline: Clockwise Cliffside Hairpins, Sea Bay Viaduct & Coastal Village Ridge
      return scaleTrackXZ([
        new THREE.Vector3(0, 0, 340),
        new THREE.Vector3(0, 2, -20),
        new THREE.Vector3(-260, 12, -260),
        new THREE.Vector3(-720, 34, -560),
        new THREE.Vector3(-240, 24, -780),
        new THREE.Vector3(480, 22, -740),
        new THREE.Vector3(860, 6, -380),
        new THREE.Vector3(580, 6, 40),
        new THREE.Vector3(200, 22, -20),
        new THREE.Vector3(-200, 22, -20),
        new THREE.Vector3(-580, 12, 220),
        new THREE.Vector3(-340, 2, 540),
        new THREE.Vector3(-80, 0, 520),
      ]);

    case 'rosewood_canyon':
      // Desert Canyon Mesa: High Rim Switchbacks (Y=44), Deep Gorge Drop (Y=2) & Braided Mesa Arch (Y=22)
      return scaleTrackXZ([
        new THREE.Vector3(0, 0, 320),
        new THREE.Vector3(0, 2, -20),
        new THREE.Vector3(-180, 22, -360),
        new THREE.Vector3(-640, 44, -620),
        new THREE.Vector3(-920, 8, -280),
        new THREE.Vector3(-560, 2, 40),
        new THREE.Vector3(-240, 22, -20),
        new THREE.Vector3(240, 22, -20),
        new THREE.Vector3(680, 36, 120),
        new THREE.Vector3(860, 16, 420),
        new THREE.Vector3(420, 4, 580),
        new THREE.Vector3(110, 14, 660),
        new THREE.Vector3(-90, 2, 500),
      ]);

    case 'heritage_forest':
      // Timberland Serpentine Valley: Sweeping Switchbacks, Mountain Tunnel & Elevated Viaduct (Y=22 over Y=1)
      return scaleTrackXZ([
        new THREE.Vector3(0, 0, 320),
        new THREE.Vector3(0, 1, -20),
        new THREE.Vector3(220, 10, -340),
        new THREE.Vector3(640, 26, -540),
        new THREE.Vector3(440, 36, -840),
        new THREE.Vector3(-120, 18, -720),
        new THREE.Vector3(-680, 6, -420),
        new THREE.Vector3(-210, 22, -20),
        new THREE.Vector3(210, 22, -20),
        new THREE.Vector3(640, 14, 240),
        new THREE.Vector3(320, 2, 540),
        new THREE.Vector3(-140, 10, 660),
        new THREE.Vector3(-90, 2, 500),
      ]);

    case 'gray_point_bay':
      // FAST #2/2: Twin Causeway & Braided Bay Skyway (Y=24 over Y=3) with Fast Coastal Sweepers
      return scaleTrackXZ([
        new THREE.Vector3(0, 0, 380),
        new THREE.Vector3(0, 3, -40),
        new THREE.Vector3(0, 6, -520),
        new THREE.Vector3(360, 28, -940),
        new THREE.Vector3(960, 24, -820),
        new THREE.Vector3(1180, 8, -320),
        new THREE.Vector3(780, 18, -80),
        new THREE.Vector3(240, 24, -40),
        new THREE.Vector3(-240, 24, -40),
        new THREE.Vector3(-820, 12, 240),
        new THREE.Vector3(-620, 4, 720),
        new THREE.Vector3(-160, 6, 840),
      ]);

    case 'silverton_pass':
      // Industrial Valley & Foundry Terraces: Hairpin Zigzag, Slag Tunnels & Y=22 Steel Viaduct
      return scaleTrackXZ([
        new THREE.Vector3(0, 0, 340),
        new THREE.Vector3(0, 1, -20),
        new THREE.Vector3(-200, 16, -340),
        new THREE.Vector3(-620, 34, -560),
        new THREE.Vector3(-920, 22, -240),
        new THREE.Vector3(-640, 8, 80),
        new THREE.Vector3(-210, 22, -20),
        new THREE.Vector3(210, 22, -20),
        new THREE.Vector3(620, 28, 120),
        new THREE.Vector3(840, 10, 380),
        new THREE.Vector3(480, 2, 580),
        new THREE.Vector3(140, 14, 680),
        new THREE.Vector3(-90, 2, 500),
      ]);

    case 'downtown_labyrinth':
      // Technical City Grid: Sharp 90-Degree Chicanes, Deep Subway Dips (Y=-3) & Express Flyover (Y=21)
      return scaleTrackXZ([
        new THREE.Vector3(0, 0, 340),
        new THREE.Vector3(0, -2, -20),
        new THREE.Vector3(160, -3, -300),
        new THREE.Vector3(520, -2, -320),
        new THREE.Vector3(680, 22, -620),
        new THREE.Vector3(960, 18, -320),
        new THREE.Vector3(640, 14, -40),
        new THREE.Vector3(230, 21, -20),
        new THREE.Vector3(-230, 21, -20),
        new THREE.Vector3(-580, 10, 40),
        new THREE.Vector3(-680, 2, 340),
        new THREE.Vector3(-340, -3, 580),
        new THREE.Vector3(40, 4, 700),
        new THREE.Vector3(140, 2, 520),
      ]);

    case 'blackridge_summit':
      // Final Blacklist Alpine Summit: Extreme Climbs (Y=52), Switchbacks & Y=24 Viaduct Over Y=2 Pass
      return scaleTrackXZ([
        new THREE.Vector3(0, 0, 360),
        new THREE.Vector3(0, 2, -20),
        new THREE.Vector3(220, 28, -420),
        new THREE.Vector3(720, 52, -740),
        new THREE.Vector3(1080, 44, -360),
        new THREE.Vector3(720, 26, -80),
        new THREE.Vector3(220, 24, -20),
        new THREE.Vector3(-220, 24, -20),
        new THREE.Vector3(-660, 40, 160),
        new THREE.Vector3(-880, 18, 480),
        new THREE.Vector3(-460, 2, 700),
        new THREE.Vector3(-140, 16, 820),
        new THREE.Vector3(-80, 2, 540),
      ]);

    case 'rockport_loop':
    default:
      // Rockport Coastal Villa Ridge, Harbor Bridge & Braided Overpass (Y=22 Over Y=2 Lower Bay Straight)
      return scaleTrackXZ([
        new THREE.Vector3(0, 0, 340),
        new THREE.Vector3(0, 2, -20),
        new THREE.Vector3(240, 4, -360),
        new THREE.Vector3(640, 22, -560),
        new THREE.Vector3(880, 14, -220),
        new THREE.Vector3(560, 4, 80),
        new THREE.Vector3(190, 22, -20),
        new THREE.Vector3(-190, 22, -20),
        new THREE.Vector3(-620, 28, -200),
        new THREE.Vector3(-760, 6, 160),
        new THREE.Vector3(-440, 2, 460),
        new THREE.Vector3(-120, 4, 620),
      ]);
  }
}

const minimapCache = new Map<TrackId, { x: number; z: number }[]>();

export function getTrackMinimapPoints(trackId: TrackId): { x: number; z: number }[] {
  const cached = minimapCache.get(trackId);
  if (cached) return cached;
  const pts = getControlPoints(trackId);
  const curve = new THREE.CatmullRomCurve3(pts, true, 'catmullrom', 0.48);
  const spaced = curve.getSpacedPoints(120);
  const res = spaced.map((p) => ({ x: p.x, z: p.z }));
  minimapCache.set(trackId, res);
  return res;
}

interface ShortcutDef {
  label: string;
  startProg: number;
  endProg: number;
  side: -1 | 1;
  pullFactor: number;
}

// Placed strictly inside [0.02..0.22], [0.29..0.46], [0.54..0.71], [0.79..0.95]
// so NO shortcut ever bypasses any Tollbooth gate (0.25, 0.50, 0.75, 0.988).
function getShortcutDefs(trackId: TrackId): ShortcutDef[] {
  switch (trackId) {
    case 'hwy99_speedway':
      return [];
    case 'rockport_loop':
      return [{ label: 'HARBOR VILLA SHORTCUT', startProg: 0.80, endProg: 0.94, side: -1, pullFactor: 0.24 }];
    case 'rosewood_park':
      return [{ label: 'COLLEGE QUAD SHORTCUT', startProg: 0.55, endProg: 0.70, side: -1, pullFactor: 0.24 }];
    case 'camden_coast':
      return [{ label: 'CLIFFSIDE VILLA BYPASS', startProg: 0.31, endProg: 0.45, side: 1, pullFactor: 0.24 }];
    case 'rosewood_canyon':
      return [{ label: 'OLD MILL GORGE CUT', startProg: 0.55, endProg: 0.70, side: -1, pullFactor: 0.24 }];
    case 'heritage_forest':
      return [{ label: 'LOGGING TRAIL SHORTCUT', startProg: 0.55, endProg: 0.69, side: 1, pullFactor: 0.20 }];
    case 'gray_point_bay':
      return [{ label: 'HARBOR ALLEY BYPASS', startProg: 0.55, endProg: 0.69, side: -1, pullFactor: 0.22 }];
    case 'silverton_pass':
      return [{ label: 'SLAG PIT BYPASS', startProg: 0.56, endProg: 0.70, side: -1, pullFactor: 0.20 }];
    case 'downtown_labyrinth':
      return [{ label: 'SUBWAY ALLEY SHORTCUT', startProg: 0.29, endProg: 0.44, side: 1, pullFactor: 0.20 }];
    case 'blackridge_summit':
      return [{ label: 'QUARRY SPINE CUT', startProg: 0.55, endProg: 0.69, side: 1, pullFactor: 0.20 }];
  }
}

export function buildGarageShowroom(maxAnisotropy: number): {
  group: THREE.Group;
  dispose: () => void;
  setMood: (mood: GarageLightingMood) => void;
} {
  const group = new THREE.Group();
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const floorTex = track(createGarageFloorTexture(maxAnisotropy));
  const floorGeo = track(new THREE.PlaneGeometry(36, 36));
  floorGeo.rotateX(-Math.PI / 2);
  const floorMat = track(
    new THREE.MeshStandardMaterial({
      map: floorTex,
      roughness: 0.18,
      metalness: 0.44,
    }),
  );
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.receiveShadow = true;
  group.add(floor);

  const padGeo = track(new THREE.CylinderGeometry(4.45, 4.6, 0.03, 48));
  const padMat = track(new THREE.MeshStandardMaterial({ color: '#181E29', roughness: 0.26, metalness: 0.78 }));
  const pad = new THREE.Mesh(padGeo, padMat);
  pad.position.y = 0.015;
  pad.receiveShadow = true;
  group.add(pad);

  const ringGeo = track(new THREE.RingGeometry(4.58, 4.84, 64));
  ringGeo.rotateX(-Math.PI / 2);
  const ringMat = track(
    new THREE.MeshBasicMaterial({
      color: '#FACC15',
      transparent: true,
      opacity: 0.96,
    }),
  );
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.position.y = 0.032;
  group.add(ring);

  const cyanRingGeo = track(new THREE.RingGeometry(4.96, 5.08, 64));
  cyanRingGeo.rotateX(-Math.PI / 2);
  const cyanRingMat = track(
    new THREE.MeshBasicMaterial({
      color: '#22D3EE',
      transparent: true,
      opacity: 0.82,
    }),
  );
  const cyanRing = new THREE.Mesh(cyanRingGeo, cyanRingMat);
  cyanRing.position.y = 0.032;
  group.add(cyanRing);

  const innerRingGeo = track(new THREE.RingGeometry(3.25, 3.34, 64));
  innerRingGeo.rotateX(-Math.PI / 2);
  const innerRing = new THREE.Mesh(innerRingGeo, ringMat);
  innerRing.position.y = 0.032;
  group.add(innerRing);

  const steelMat = track(new THREE.MeshStandardMaterial({ color: '#272D3B', roughness: 0.34, metalness: 0.86 }));
  const darkMetalMat = track(new THREE.MeshStandardMaterial({ color: '#181D27', roughness: 0.45, metalness: 0.78 }));
  const chromeMat = track(new THREE.MeshStandardMaterial({ color: '#DCE3EC', roughness: 0.14, metalness: 0.95 }));
  const rollerMat = track(new THREE.MeshStandardMaterial({ color: '#64748B', roughness: 0.28, metalness: 0.86 }));
  const railGeo = track(new THREE.BoxGeometry(0.40, 0.018, 4.8));
  const rollerGeo = track(new THREE.CylinderGeometry(0.065, 0.065, 0.36, 12));
  rollerGeo.rotateZ(Math.PI / 2);

  [-0.92, 0.92].forEach((rx) => {
    const rail = new THREE.Mesh(railGeo, steelMat);
    rail.position.set(rx, 0.024, 0);
    group.add(rail);
    [-1.40, -1.25, 1.25, 1.40].forEach((rz) => {
      const roller = new THREE.Mesh(rollerGeo, rollerMat);
      roller.position.set(rx, -0.025, rz);
      group.add(roller);
    });
  });

  const wallMat = track(new THREE.MeshStandardMaterial({ color: '#11141B', roughness: 0.84, metalness: 0.16 }));
  const lightStripMat = track(
    new THREE.MeshStandardMaterial({
      color: '#FEF3C7',
      emissive: new THREE.Color('#F59E0B'),
      emissiveIntensity: 2.6,
    }),
  );

  const wallGeo = track(new THREE.BoxGeometry(36, 11.5, 0.8));
  const backWall = new THREE.Mesh(wallGeo, wallMat);
  backWall.position.set(0, 5.75, -16.5);
  const frontWall = new THREE.Mesh(wallGeo, wallMat);
  frontWall.position.set(0, 5.75, 16.5);
  const leftWall = new THREE.Mesh(wallGeo, wallMat);
  leftWall.rotation.y = Math.PI / 2;
  leftWall.position.set(-16.5, 5.75, 0);
  const rightWall = new THREE.Mesh(wallGeo, wallMat);
  rightWall.rotation.y = Math.PI / 2;
  rightWall.position.set(16.5, 5.75, 0);
  group.add(backWall, frontWall, leftWall, rightWall);

  const colGeo = track(new THREE.BoxGeometry(0.72, 11.5, 0.72));
  const beamGeo = track(new THREE.BoxGeometry(33, 0.58, 0.58));
  const stripGeo = track(new THREE.BoxGeometry(11.5, 0.14, 0.38));

  [-9, 0, 9].forEach((z) => {
    const cL = new THREE.Mesh(colGeo, steelMat);
    cL.position.set(-14.8, 5.75, z);
    const cR = new THREE.Mesh(colGeo, steelMat);
    cR.position.set(14.8, 5.75, z);
    const beam = new THREE.Mesh(beamGeo, steelMat);
    beam.position.set(0, 9.6, z);
    const strip = new THREE.Mesh(stripGeo, lightStripMat);
    strip.position.set(0, 9.25, z);
    group.add(cL, cR, beam, strip);
  });

  const signTex = track(createBillboardTexture(maxAnisotropy, 'SAFE HOUSE · TUNING BAY'));
  const signMat = track(
    new THREE.MeshStandardMaterial({
      map: signTex,
      roughness: 0.35,
      emissive: new THREE.Color('#F59E0B'),
      emissiveIntensity: 0.25,
    }),
  );
  const wallBanner = new THREE.Mesh(track(new THREE.PlaneGeometry(7.6, 3.3)), signMat);
  wallBanner.position.set(-1.0, 3.45, -16.0);
  group.add(wallBanner);

  // Wall perimeter LED cove strips & dyno tie-down anchors on turntable
  const cyanStripMat = track(
    new THREE.MeshStandardMaterial({
      color: '#BAE6FD',
      emissive: new THREE.Color('#06B6D4'),
      emissiveIntensity: 2.0,
    }),
  );
  const wallCoveGeo = track(new THREE.BoxGeometry(31.5, 0.14, 0.18));
  const backCove = new THREE.Mesh(wallCoveGeo, cyanStripMat);
  backCove.position.set(0, 0.25, -16.02);
  const leftCove = new THREE.Mesh(wallCoveGeo, cyanStripMat);
  leftCove.rotation.y = Math.PI / 2;
  leftCove.position.set(-16.02, 0.25, 0);
  const rightCove = new THREE.Mesh(wallCoveGeo, cyanStripMat);
  rightCove.rotation.y = Math.PI / 2;
  rightCove.position.set(16.02, 0.25, 0);
  group.add(backCove, leftCove, rightCove);

  const lugGeo = track(new THREE.BoxGeometry(0.18, 0.04, 0.32));
  for (let ai = 0; ai < 8; ai++) {
    const ang = (ai / 8) * Math.PI * 2;
    const lug = new THREE.Mesh(lugGeo, steelMat);
    lug.position.set(Math.cos(ang) * 4.3, 0.04, Math.sin(ang) * 4.3);
    lug.rotation.y = -ang;
    group.add(lug);
  }

  const coneGeo = track(new THREE.ConeGeometry(5.6, 9.4, 24, 1, true));
  const coneMat = track(
    new THREE.MeshBasicMaterial({
      color: '#FEF3C7',
      transparent: true,
      opacity: 0.045,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  const cone = new THREE.Mesh(coneGeo, coneMat);
  cone.position.set(0, 4.75, 0);
  group.add(cone);

  const cabMat = track(new THREE.MeshStandardMaterial({ color: '#B91C1C', roughness: 0.38, metalness: 0.55 }));
  const amberMat = track(new THREE.MeshStandardMaterial({ color: '#F59E0B', roughness: 0.34, metalness: 0.42 }));
  const cabGeo = track(new THREE.BoxGeometry(2.6, 1.5, 0.9));
  const cab = new THREE.Mesh(cabGeo, cabMat);
  cab.position.set(-8.5, 0.75, -13.8);
  const cab2 = new THREE.Mesh(cabGeo, steelMat);
  cab2.position.set(-5.4, 0.75, -13.8);

  // Pegboard + hanging wrench rack above tool cabinets
  const pegboard = new THREE.Mesh(track(new THREE.BoxGeometry(5.6, 1.85, 0.1)), darkMetalMat);
  pegboard.position.set(-6.95, 2.75, -15.88);
  group.add(pegboard);
  const toolBarGeo = track(new THREE.BoxGeometry(0.12, 0.72, 0.06));
  for (let ti = 0; ti < 10; ti++) {
    const tool = new THREE.Mesh(toolBarGeo, chromeMat);
    tool.position.set(-9.1 + ti * 0.48, 2.72 + (ti % 2) * 0.14, -15.79);
    group.add(tool);
  }

  // Nitrous cylinder refill rack & twin-post hydraulic bay lift along back wall
  const nosBottleMat = track(new THREE.MeshStandardMaterial({ color: '#0284C7', roughness: 0.22, metalness: 0.78 }));
  const nosBottleGeo = track(new THREE.CylinderGeometry(0.18, 0.18, 1.15, 12));
  const nosRackFrame = new THREE.Mesh(track(new THREE.BoxGeometry(1.75, 1.45, 0.55)), steelMat);
  nosRackFrame.position.set(-11.4, 0.72, -14.1);
  group.add(nosRackFrame);
  for (let nb = 0; nb < 3; nb++) {
    const bottle = new THREE.Mesh(nosBottleGeo, nosBottleMat);
    bottle.position.set(-11.9 + nb * 0.5, 0.78, -13.78);
    group.add(bottle);
  }

  const liftPostGeo = track(new THREE.BoxGeometry(0.42, 4.4, 0.42));
  const liftLeft = new THREE.Mesh(liftPostGeo, cabMat);
  liftLeft.position.set(9.8, 2.2, -11.8);
  const liftRight = new THREE.Mesh(liftPostGeo, cabMat);
  liftRight.position.set(13.0, 2.2, -11.8);
  const liftCross = new THREE.Mesh(track(new THREE.BoxGeometry(3.62, 0.32, 0.46)), steelMat);
  liftCross.position.set(11.4, 4.4, -11.8);
  // Hydraulic lift arms
  const liftArmGeo = track(new THREE.BoxGeometry(0.22, 0.14, 1.45));
  [-1, 1].forEach((side) => {
    const armF = new THREE.Mesh(liftArmGeo, steelMat);
    armF.position.set(11.4 + side * 1.15, 0.42, -11.15);
    armF.rotation.y = side * 0.28;
    group.add(armF);
  });
  group.add(liftLeft, liftRight, liftCross);

  const diagScreen = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.95, 0.68, 0.12)),
    track(new THREE.MeshStandardMaterial({ color: '#0F172A', emissive: new THREE.Color('#38BDF8'), emissiveIntensity: 1.4 })),
  );
  diagScreen.position.set(-4.2, 1.5, -10.8);
  diagScreen.rotation.y = 0.45;
  const diagStand = new THREE.Mesh(track(new THREE.BoxGeometry(0.75, 1.15, 0.6)), cabMat);
  diagStand.position.set(-4.2, 0.58, -10.8);
  group.add(cab, cab2, diagScreen, diagStand);

  const tireMat = track(new THREE.MeshStandardMaterial({ color: '#14161B', roughness: 0.88 }));
  const tireStackGeo = track(new THREE.TorusGeometry(0.36, 0.14, 10, 20));
  tireStackGeo.rotateX(Math.PI / 2);
  for (let i = 0; i < 4; i++) {
    const t = new THREE.Mesh(tireStackGeo, tireMat);
    t.position.set(7.6, 0.14 + i * 0.27, -13.4);
    group.add(t);
  }

  // 1. Corrugated Rolling Bay Shutter Door + Caution Threshold on Right Wall
  const shutterFrameLeft = new THREE.Mesh(track(new THREE.BoxGeometry(0.38, 4.8, 0.42)), steelMat);
  shutterFrameLeft.position.set(15.92, 2.4, -3.5);
  const shutterFrameRight = new THREE.Mesh(track(new THREE.BoxGeometry(0.38, 4.8, 0.42)), steelMat);
  shutterFrameRight.position.set(15.92, 2.4, 3.5);
  const shutterHeader = new THREE.Mesh(track(new THREE.BoxGeometry(0.46, 0.48, 7.45)), darkMetalMat);
  shutterHeader.position.set(15.90, 4.92, 0);
  const shutterLintelLight = new THREE.Mesh(track(new THREE.BoxGeometry(0.14, 0.14, 6.2)), lightStripMat);
  shutterLintelLight.position.set(15.72, 4.92, 0);
  group.add(shutterFrameLeft, shutterFrameRight, shutterHeader, shutterLintelLight);

  const slatGeo = track(new THREE.BoxGeometry(0.14, 0.42, 6.65));
  const slatMat = track(new THREE.MeshStandardMaterial({ color: '#1F2633', roughness: 0.48, metalness: 0.72 }));
  for (let si = 0; si < 9; si++) {
    const slat = new THREE.Mesh(slatGeo, slatMat);
    slat.position.set(15.96 + (si % 2) * 0.03, 0.34 + si * 0.48, 0);
    group.add(slat);
  }
  const threshBlockGeo = track(new THREE.BoxGeometry(0.62, 0.025, 0.65));
  for (let hi = 0; hi < 10; hi++) {
    const blk = new THREE.Mesh(threshBlockGeo, hi % 2 === 0 ? amberMat : darkMetalMat);
    blk.position.set(15.32, 0.014, -2.92 + hi * 0.65);
    group.add(blk);
  }

  // 2. Engine Hoist Crane + Suspended V8 Engine Block (Front-Left Safe-House Bay)
  const hoistGroup = new THREE.Group();
  hoistGroup.position.set(-10.4, 0, 6.4);
  hoistGroup.rotation.y = 0.62;
  const hoistLegGeo = track(new THREE.BoxGeometry(0.14, 0.14, 2.25));
  const hoistLegL = new THREE.Mesh(hoistLegGeo, cabMat);
  hoistLegL.position.set(-0.62, 0.12, 0.45);
  const hoistLegR = new THREE.Mesh(hoistLegGeo, cabMat);
  hoistLegR.position.set(0.62, 0.12, 0.45);
  const hoistCross = new THREE.Mesh(track(new THREE.BoxGeometry(1.38, 0.16, 0.18)), cabMat);
  hoistCross.position.set(0, 0.13, -0.58);
  const hoistPost = new THREE.Mesh(track(new THREE.BoxGeometry(0.16, 2.35, 0.16)), cabMat);
  hoistPost.position.set(0, 1.32, -0.58);
  const hoistBoom = new THREE.Mesh(track(new THREE.BoxGeometry(0.15, 0.15, 2.15)), cabMat);
  hoistBoom.position.set(0, 2.48, 0.35);
  hoistBoom.rotation.x = -0.18;
  const hoistRam = new THREE.Mesh(track(new THREE.CylinderGeometry(0.055, 0.055, 1.15, 10)), chromeMat);
  hoistRam.position.set(0, 1.78, -0.18);
  hoistRam.rotation.x = 0.56;
  const hoistChain = new THREE.Mesh(track(new THREE.CylinderGeometry(0.02, 0.02, 0.85, 8)), chromeMat);
  hoistChain.position.set(0, 2.18, 1.12);
  // Suspended Twin-Turbo V8 Block
  const v8Block = new THREE.Mesh(track(new THREE.BoxGeometry(0.62, 0.48, 0.82)), steelMat);
  v8Block.position.set(0, 1.52, 1.12);
  const valveCoverGeo = track(new THREE.BoxGeometry(0.22, 0.16, 0.78));
  const vcL = new THREE.Mesh(valveCoverGeo, cabMat);
  vcL.position.set(-0.24, 1.78, 1.12);
  vcL.rotation.z = 0.36;
  const vcR = new THREE.Mesh(valveCoverGeo, cabMat);
  vcR.position.set(0.24, 1.78, 1.12);
  vcR.rotation.z = -0.36;
  const v8Plenum = new THREE.Mesh(track(new THREE.BoxGeometry(0.32, 0.14, 0.72)), chromeMat);
  v8Plenum.position.set(0, 1.88, 1.12);
  hoistGroup.add(
    hoistLegL,
    hoistLegR,
    hoistCross,
    hoistPost,
    hoistBoom,
    hoistRam,
    hoistChain,
    v8Block,
    vcL,
    vcR,
    v8Plenum,
  );
  group.add(hoistGroup);

  // 3. 4-Wheel Forged Alloy Showcase Rack (Left Wall)
  const rimFrame = new THREE.Mesh(track(new THREE.BoxGeometry(0.18, 2.35, 6.2)), darkMetalMat);
  rimFrame.position.set(-15.96, 1.95, 0);
  const rimLedRail = new THREE.Mesh(track(new THREE.BoxGeometry(0.24, 0.1, 6.1)), cyanStripMat);
  rimLedRail.position.set(-15.88, 3.16, 0);
  group.add(rimFrame, rimLedRail);

  const rackTireGeo = track(new THREE.TorusGeometry(0.42, 0.13, 12, 24));
  rackTireGeo.rotateY(Math.PI / 2);
  const rackHubGeo = track(new THREE.CylinderGeometry(0.30, 0.30, 0.16, 16));
  rackHubGeo.rotateZ(Math.PI / 2);
  const rimFinishHexes = ['#E2E8F0', '#F59E0B', '#B45309', '#38BDF8'];
  for (let wi = 0; wi < 4; wi++) {
    const wz = -2.1 + wi * 1.4;
    const wTire = new THREE.Mesh(rackTireGeo, tireMat);
    wTire.position.set(-15.62, 1.95, wz);
    wTire.rotation.z = 0.18;
    const hubMat = track(new THREE.MeshStandardMaterial({ color: rimFinishHexes[wi], roughness: 0.2, metalness: 0.88 }));
    const wHub = new THREE.Mesh(rackHubGeo, hubMat);
    wHub.position.set(-15.62, 1.95, wz);
    wHub.rotation.z = 0.18;
    group.add(wTire, wHub);
  }

  // 4. Carbon Aero Wing & Titanium Exhaust Display Stand (Front-Right Bay)
  const aeroBench = new THREE.Mesh(track(new THREE.BoxGeometry(3.2, 0.88, 1.15)), darkMetalMat);
  aeroBench.position.set(10.2, 0.44, 6.8);
  aeroBench.rotation.y = -0.58;
  const aeroTop = new THREE.Mesh(track(new THREE.BoxGeometry(3.32, 0.08, 1.24)), steelMat);
  aeroTop.position.set(10.2, 0.91, 6.8);
  aeroTop.rotation.y = -0.58;
  const wingBlade = new THREE.Mesh(track(new THREE.BoxGeometry(2.15, 0.06, 0.36)), darkMetalMat);
  wingBlade.position.set(10.05, 1.48, 6.68);
  wingBlade.rotation.y = -0.58;
  wingBlade.rotation.x = 0.14;
  const wingStandL = new THREE.Mesh(track(new THREE.BoxGeometry(0.06, 0.55, 0.24)), steelMat);
  wingStandL.position.set(9.45, 1.18, 7.05);
  wingStandL.rotation.y = -0.58;
  const wingStandR = new THREE.Mesh(track(new THREE.BoxGeometry(0.06, 0.55, 0.24)), steelMat);
  wingStandR.position.set(10.65, 1.18, 6.32);
  wingStandR.rotation.y = -0.58;
  const mufflerMat = track(new THREE.MeshStandardMaterial({ color: '#60A5FA', roughness: 0.18, metalness: 0.92 }));
  const mufflerGeo = track(new THREE.CylinderGeometry(0.11, 0.11, 0.62, 14));
  mufflerGeo.rotateZ(Math.PI / 2);
  const muf1 = new THREE.Mesh(mufflerGeo, mufflerMat);
  muf1.position.set(10.9, 1.06, 6.45);
  muf1.rotation.y = -0.58;
  const muf2 = new THREE.Mesh(mufflerGeo, chromeMat);
  muf2.position.set(10.55, 1.06, 6.66);
  muf2.rotation.y = -0.58;
  group.add(aeroBench, aeroTop, wingBlade, wingStandL, wingStandR, muf1, muf2);

  // 5. Blacklist Wanted Board & Telemetry Screen (Back Wall Right)
  const wantedBoard = new THREE.Mesh(track(new THREE.BoxGeometry(3.8, 2.25, 0.12)), darkMetalMat);
  wantedBoard.position.set(5.4, 2.95, -15.96);
  const corkBoard = new THREE.Mesh(
    track(new THREE.BoxGeometry(3.52, 1.98, 0.08)),
    track(new THREE.MeshStandardMaterial({ color: '#292524', roughness: 0.9 })),
  );
  corkBoard.position.set(5.4, 2.95, -15.90);
  group.add(wantedBoard, corkBoard);
  const cardGeo = track(new THREE.BoxGeometry(0.56, 0.72, 0.04));
  const cardMat = track(new THREE.MeshStandardMaterial({ color: '#E2E8F0', roughness: 0.6 }));
  const pinMat = track(new THREE.MeshStandardMaterial({ color: '#EF4444', emissive: new THREE.Color('#DC2626'), emissiveIntensity: 0.6 }));
  for (let ci = 0; ci < 6; ci++) {
    const col = ci % 3;
    const row = Math.floor(ci / 3);
    const card = new THREE.Mesh(cardGeo, cardMat);
    card.position.set(4.35 + col * 1.02, 3.35 - row * 0.88, -15.84);
    card.rotation.z = (ci % 2 === 0 ? 1 : -1) * 0.05;
    const pin = new THREE.Mesh(track(new THREE.BoxGeometry(0.56, 0.14, 0.05)), pinMat);
    pin.position.set(4.35 + col * 1.02, 3.63 - row * 0.88, -15.83);
    group.add(card, pin);
  }

  // 6. Air Compressor, Race Fuel Drums & Rolling Floor Jack
  const compTank = new THREE.Mesh(track(new THREE.CylinderGeometry(0.32, 0.32, 1.25, 16)), cabMat);
  compTank.rotation.z = Math.PI / 2;
  compTank.position.set(5.2, 0.48, -14.2);
  const compMotor = new THREE.Mesh(track(new THREE.BoxGeometry(0.42, 0.34, 0.32)), darkMetalMat);
  compMotor.position.set(5.2, 0.94, -14.2);
  const drumGeo = track(new THREE.CylinderGeometry(0.34, 0.34, 1.05, 16));
  const drumCyan = new THREE.Mesh(drumGeo, nosBottleMat);
  drumCyan.position.set(-13.4, 0.53, -10.8);
  const drumAmber = new THREE.Mesh(drumGeo, amberMat);
  drumAmber.position.set(-13.4, 0.53, -9.9);
  const jackBody = new THREE.Mesh(track(new THREE.BoxGeometry(0.36, 0.12, 0.92)), cabMat);
  jackBody.position.set(5.35, 0.08, 2.75);
  jackBody.rotation.y = -0.65;
  const jackHandle = new THREE.Mesh(track(new THREE.CylinderGeometry(0.025, 0.025, 1.15, 8)), chromeMat);
  jackHandle.position.set(5.78, 0.45, 3.05);
  jackHandle.rotation.z = -0.52;
  jackHandle.rotation.y = -0.65;
  group.add(compTank, compMotor, drumCyan, drumAmber, jackBody, jackHandle);

  // 7. 4 Low-Angle Turntable Wheel Inspection Floodlights
  const floodLensMat = track(
    new THREE.MeshStandardMaterial({
      color: '#FEF3C7',
      emissive: new THREE.Color('#F59E0B'),
      emissiveIntensity: 2.4,
    }),
  );
  const floodCaseGeo = track(new THREE.BoxGeometry(0.48, 0.24, 0.22));
  const floodLensGeo = track(new THREE.PlaneGeometry(0.40, 0.16));
  for (let fi = 0; fi < 4; fi++) {
    const fAng = (fi / 4) * Math.PI * 2 + Math.PI * 0.25;
    const fx = Math.cos(fAng) * 5.65;
    const fz = Math.sin(fAng) * 5.65;
    const floodGroup = new THREE.Group();
    floodGroup.position.set(fx, 0.18, fz);
    floodGroup.lookAt(0, 0.55, 0);
    const housing = new THREE.Mesh(floodCaseGeo, darkMetalMat);
    const lens = new THREE.Mesh(floodLensGeo, floodLensMat);
    lens.position.z = 0.115;
    floodGroup.add(housing, lens);
    group.add(floodGroup);
  }

  const setMood = (mood: GarageLightingMood) => {
    if (mood === 'cyan') {
      lightStripMat.color.set('#E0F2FE');
      lightStripMat.emissive.set('#06B6D4');
      lightStripMat.emissiveIntensity = 2.6;
      cyanStripMat.color.set('#BAE6FD');
      cyanStripMat.emissive.set('#38BDF8');
      ringMat.color.set('#22D3EE');
      cyanRingMat.color.set('#F8FAFC');
      coneMat.color.set('#BAE6FD');
      coneMat.opacity = 0.055;
      signMat.emissive.set('#06B6D4');
      floodLensMat.emissive.set('#38BDF8');
    } else if (mood === 'crimson') {
      lightStripMat.color.set('#FFE4E6');
      lightStripMat.emissive.set('#EF4444');
      lightStripMat.emissiveIntensity = 2.7;
      cyanStripMat.color.set('#FECACA');
      cyanStripMat.emissive.set('#F97316');
      ringMat.color.set('#EF4444');
      cyanRingMat.color.set('#F59E0B');
      coneMat.color.set('#FCA5A5');
      coneMat.opacity = 0.055;
      signMat.emissive.set('#EF4444');
      floodLensMat.emissive.set('#F87171');
    } else if (mood === 'stealth') {
      lightStripMat.color.set('#CBD5E1');
      lightStripMat.emissive.set('#6366F1');
      lightStripMat.emissiveIntensity = 1.75;
      cyanStripMat.color.set('#818CF8');
      cyanStripMat.emissive.set('#4F46E5');
      ringMat.color.set('#818CF8');
      cyanRingMat.color.set('#22D3EE');
      coneMat.color.set('#C7D2FE');
      coneMat.opacity = 0.032;
      signMat.emissive.set('#6366F1');
      floodLensMat.emissive.set('#818CF8');
    } else {
      lightStripMat.color.set('#FEF3C7');
      lightStripMat.emissive.set('#F59E0B');
      lightStripMat.emissiveIntensity = 2.6;
      cyanStripMat.color.set('#BAE6FD');
      cyanStripMat.emissive.set('#06B6D4');
      ringMat.color.set('#FACC15');
      cyanRingMat.color.set('#22D3EE');
      coneMat.color.set('#FEF3C7');
      coneMat.opacity = 0.045;
      signMat.emissive.set('#F59E0B');
      floodLensMat.emissive.set('#F59E0B');
    }
  };

  return {
    group,
    dispose: () => disposables.forEach((d) => d.dispose()),
    setMood,
  };
}

export function buildTrack(
  trackId: TrackId,
  maxAnisotropy: number,
  environment: Exclude<EnvironmentId, 'auto'> = 'golden_dusk',
): BuiltTrack {
  const group = new THREE.Group();
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const roadHalfWidth = getTrackRoadHalfWidth(trackId);
  const barrierHalfWidth = roadHalfWidth + 2.2;

  const controlPts = getControlPoints(trackId);
  const curve = new THREE.CatmullRomCurve3(controlPts, true, 'catmullrom', 0.48);
  const totalLength = curve.getLength();

  const spacedPts = curve.getSpacedPoints(SAMPLE_COUNT);
  const rawSamples: {
    point: THREE.Vector3;
    tangent: THREE.Vector3;
    right: THREE.Vector3;
    slopePitch: number;
    rawBank: number;
  }[] = [];
  const up = new THREE.Vector3(0, 1, 0);

  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  let minTrackY = Infinity;

  for (let i = 0; i < SAMPLE_COUNT; i++) {
    const pt = spacedPts[i].clone();
    if (pt.x < minX) minX = pt.x;
    if (pt.x > maxX) maxX = pt.x;
    if (pt.z < minZ) minZ = pt.z;
    if (pt.z > maxZ) maxZ = pt.z;
    if (pt.y < minTrackY) minTrackY = pt.y;

    const prevPt = spacedPts[(i - 2 + SAMPLE_COUNT) % SAMPLE_COUNT];
    const nextPt = spacedPts[(i + 1) % SAMPLE_COUNT];
    const aheadPt = spacedPts[(i + 2) % SAMPLE_COUNT];

    const dir3D = new THREE.Vector3().subVectors(nextPt, pt);
    const horizLen = Math.hypot(dir3D.x, dir3D.z) || 1;
    const slopePitch = Math.atan2(dir3D.y, horizLen);
    const tangent = new THREE.Vector3(dir3D.x, 0, dir3D.z).normalize();
    const right = new THREE.Vector3().crossVectors(tangent, up).normalize();

    const tPrev = new THREE.Vector2(pt.x - prevPt.x, pt.z - prevPt.z).normalize();
    const tNext = new THREE.Vector2(aheadPt.x - pt.x, aheadPt.z - pt.z).normalize();
    const cross2d = tPrev.x * tNext.y - tPrev.y * tNext.x;
    const rawBank = THREE.MathUtils.clamp(-cross2d * 0.9, -0.055, 0.055);

    rawSamples.push({ point: pt, tangent, right, slopePitch, rawBank });
  }

  const terrainCenterX = (minX + maxX) * 0.5;
  const terrainCenterZ = (minZ + maxZ) * 0.5;
  const terrainSpanW = Math.max(7600, maxX - minX + 5200);
  const terrainSpanD = Math.max(7600, maxZ - minZ + 5200);

  let maxTrackRad = 0;
  for (let i = 0; i < SAMPLE_COUNT; i++) {
    const r = Math.hypot(rawSamples[i].point.x - terrainCenterX, rawSamples[i].point.z - terrainCenterZ);
    if (r > maxTrackRad) maxTrackRad = r;
  }

  const samples: TrackSample[] = [];
  for (let i = 0; i < SAMPLE_COUNT; i++) {
    let bankSum = 0;
    for (let k = -4; k <= 4; k++) {
      bankSum += rawSamples[(i + k + SAMPLE_COUNT) % SAMPLE_COUNT].rawBank;
    }
    samples.push({
      point: rawSamples[i].point,
      tangent: rawSamples[i].tangent,
      right: rawSamples[i].right,
      slopePitch: rawSamples[i].slopePitch,
      bankAngle: bankSum / 9,
      progress: i / SAMPLE_COUNT,
      index: i,
    });
  }

  const minimapPath: { x: number; z: number }[] = [];
  for (let i = 0; i < SAMPLE_COUNT; i += 6) {
    minimapPath.push({ x: samples[i].point.x, z: samples[i].point.z });
  }

  // --- Define Multi-Level High Ridge & Low Underpass Tunnels (Strictly Clear of Tollbooths & Shortcuts) ---
  const tunnelConfigs =
    trackId === 'rockport_loop'
      ? [
          { startIdx: Math.floor(SAMPLE_COUNT * 0.04), len: 24 },
          { startIdx: Math.floor(SAMPLE_COUNT * 0.36), len: 24 },
          { startIdx: Math.floor(SAMPLE_COUNT * 0.63), len: 26 },
        ]
      : trackId === 'camden_coast'
        ? [
            { startIdx: Math.floor(SAMPLE_COUNT * 0.11), len: 24 },
            { startIdx: Math.floor(SAMPLE_COUNT * 0.62), len: 26 },
            { startIdx: Math.floor(SAMPLE_COUNT * 0.83), len: 24 },
          ]
        : trackId === 'downtown_labyrinth'
          ? [
              { startIdx: Math.floor(SAMPLE_COUNT * 0.04), len: 24 },
              { startIdx: Math.floor(SAMPLE_COUNT * 0.62), len: 26 },
              { startIdx: Math.floor(SAMPLE_COUNT * 0.83), len: 26 },
            ]
          : trackId === 'hwy99_speedway' || trackId === 'gray_point_bay' || trackId === 'heritage_forest'
            ? [
                { startIdx: Math.floor(SAMPLE_COUNT * 0.11), len: 26 },
                { startIdx: Math.floor(SAMPLE_COUNT * 0.36), len: 26 },
                { startIdx: Math.floor(SAMPLE_COUNT * 0.83), len: 26 },
              ]
            : trackId === 'rosewood_park'
              ? [
                  { startIdx: Math.floor(SAMPLE_COUNT * 0.05), len: 24 },
                  { startIdx: Math.floor(SAMPLE_COUNT * 0.33), len: 24 },
                  { startIdx: Math.floor(SAMPLE_COUNT * 0.82), len: 24 },
                ]
              : [
                  { startIdx: Math.floor(SAMPLE_COUNT * 0.05), len: 25 },
                  { startIdx: Math.floor(SAMPLE_COUNT * 0.35), len: 26 },
                  { startIdx: Math.floor(SAMPLE_COUNT * 0.83), len: 26 },
                ];

  const isInsideAnyTunnel = (idx: number, margin = 3): boolean =>
    tunnelConfigs.some((tc) => {
      const d = (idx - tc.startIdx + SAMPLE_COUNT) % SAMPLE_COUNT;
      return d <= tc.len + margin || SAMPLE_COUNT - d <= margin;
    });

  // Track occupied feature indices so ramps, traps, breakers, signs, tollbooths never clip
  const occupiedFeatureIndices: number[] = [0]; // Start gantry at 0
  const reserveIdx = (idx: number) => {
    occupiedFeatureIndices.push(idx);
  };
  const obstacles: TrackObstacleCollider[] = [];
  const addObstacle = (
    x: number,
    y: number,
    z: number,
    radius: number,
    height: number,
    kind: TrackObstacleCollider['kind'],
    breakerId?: number,
  ) => {
    obstacles.push({ x, y, z, radius, height, kind, breakerId });
  };

  const shortcutDefs = getShortcutDefs(trackId);
  const shortcutPortalIndices: number[] = [];
  shortcutDefs.forEach((def) => {
    shortcutPortalIndices.push(Math.floor(SAMPLE_COUNT * def.startProg) % SAMPLE_COUNT);
    shortcutPortalIndices.push(Math.floor(SAMPLE_COUNT * def.endProg) % SAMPLE_COUNT);
  });

  const idxDist = (a: number, b: number): number => {
    const raw = Math.abs(a - b);
    return Math.min(raw, SAMPLE_COUNT - raw);
  };

  const resolveClearIdx = (targetProg: number, minGap = 9, avoidBridges = false): number => {
    const baseIdx = Math.floor(SAMPLE_COUNT * targetProg) % SAMPLE_COUNT;
    for (let step = 0; step < 160; step++) {
      const sign = step % 2 === 0 ? 1 : -1;
      const offset = Math.ceil(step / 2) * sign;
      const cand = (baseIdx + offset + SAMPLE_COUNT) % SAMPLE_COUNT;
      if (isInsideAnyTunnel(cand, 4)) continue;
      if (shortcutPortalIndices.some((pi) => idxDist(cand, pi) < 12)) continue;
      if (occupiedFeatureIndices.some((oi) => idxDist(cand, oi) < minGap)) continue;
      const cs = samples[cand];
      if (avoidBridges && cs.point.y > 4.2) continue;
      if (!isClearOfShortcuts(cs.point.x, cs.point.z, 7.0)) continue;
      let sideBlocked = false;
      for (const side of [-1, 1]) {
        const px = cs.point.x + cs.right.x * side * (barrierHalfWidth + 1.5);
        const pz = cs.point.z + cs.right.z * side * (barrierHalfWidth + 1.5);
        if (!isClearOfShortcuts(px, pz, 6.0)) {
          sideBlocked = true;
          break;
        }
        for (let oi = 0; oi < SAMPLE_COUNT; oi += 3) {
          if (idxDist(cand, oi) < 14) continue;
          const os = samples[oi];
          if (
            Math.abs(os.point.y - cs.point.y) < 18 &&
            Math.hypot(px - os.point.x, pz - os.point.z) < barrierHalfWidth + 4.8
          ) {
            sideBlocked = true;
            break;
          }
          if (
            os.point.y > cs.point.y + 0.5 &&
            os.point.y - cs.point.y < 16.5 &&
            Math.hypot(cs.point.x - os.point.x, cs.point.z - os.point.z) < barrierHalfWidth + 7.5
          ) {
            sideBlocked = true;
            break;
          }
        }
        if (sideBlocked) break;
      }
      if (sideBlocked) continue;
      return cand;
    }
    return baseIdx;
  };

  // Reserve Tollbooths & Speed Traps priorities first
  const tollProgs = [0.25, 0.5, 0.75, 0.955];
  const tollIndices = tollProgs.map((p) => {
    const idx = Math.floor(SAMPLE_COUNT * p) % SAMPLE_COUNT;
    reserveIdx(idx);
    return idx;
  });

  // --- Build Driveable Shortcut Corridors (Full Barriers + Caps + Retaining Skirts) ---
  const shortcuts: TrackShortcut[] = [];
  const leftBarrierCutout = new Uint8Array(SAMPLE_COUNT);
  const rightBarrierCutout = new Uint8Array(SAMPLE_COUNT);
  const dummy = new THREE.Object3D();

  const barrierTex = track(createBarrierTexture(maxAnisotropy));
  const concreteStructMat = track(
    new THREE.MeshStandardMaterial({ color: '#2B3544', roughness: 0.84, metalness: 0.14, side: THREE.DoubleSide }),
  );
  const steelMat = track(new THREE.MeshStandardMaterial({ color: '#1E293B', metalness: 0.78, roughness: 0.3 }));
  const shortcutSurfaceTex = track(createShortcutSurfaceTexture(maxAnisotropy));
  const shortcutRoadMat = track(
    new THREE.MeshStandardMaterial({
      map: shortcutSurfaceTex,
      roughness: environment === 'overcast_rain' ? 0.44 : 0.74,
      metalness: environment === 'overcast_rain' ? 0.22 : 0.14,
      side: THREE.DoubleSide,
    }),
  );
  const shortcutCurbMat = track(
    new THREE.MeshStandardMaterial({ map: barrierTex, roughness: 0.72, metalness: 0.2, side: THREE.DoubleSide }),
  );
  const gatePlankMat = track(
    new THREE.MeshStandardMaterial({
      color: '#F59E0B',
      emissive: new THREE.Color('#D97706'),
      emissiveIntensity: 0.8,
      roughness: 0.4,
    }),
  );
  const shortcutGlowMat = track(
    new THREE.MeshStandardMaterial({
      color: '#10B981',
      emissive: new THREE.Color('#10B981'),
      emissiveIntensity: 2.8,
    }),
  );
  const advGantryPosts: { x: number; z: number; r: number }[] = [];
  const precomputedCorridors = shortcutDefs.map((def) =>
    computeShortcutCorridor(samples, roadHalfWidth, barrierHalfWidth, def),
  );
  precomputedCorridors.forEach((corridor, scId) => {
    const {
      def,
      scHalfW,
      scSegs,
      startIdx,
      endIdx,
      entryCutStartIdx,
      entryCutEndIdx,
      exitCutStartIdx,
      exitCutEndIdx,
      entryPos,
      exitPos,
      scPts,
      scTangents,
      scRights,
      scSlopePitches,
      innerStartJ,
      innerEndJ,
      innerStartFrac,
      innerEndFrac,
    } = corridor;

    const entrySpan = (entryCutEndIdx - entryCutStartIdx + SAMPLE_COUNT) % SAMPLE_COUNT;
    for (let k = 0; k <= entrySpan; k++) {
      const idxA = (entryCutStartIdx + k) % SAMPLE_COUNT;
      if (def.side < 0) leftBarrierCutout[idxA] = 1;
      else rightBarrierCutout[idxA] = 1;
    }
    const exitSpan = (exitCutEndIdx - exitCutStartIdx + SAMPLE_COUNT) % SAMPLE_COUNT;
    for (let k = 0; k <= exitSpan; k++) {
      const idxB = (exitCutStartIdx + k) % SAMPLE_COUNT;
      if (def.side < 0) leftBarrierCutout[idxB] = 1;
      else rightBarrierCutout[idxB] = 1;
    }

    // 4 crisp transparent glowing road arrows on the approach lane pointing cleanly into the cutout mouth
    const roadArrowTex = track(createRoadShortcutArrowTexture(maxAnisotropy, def.side));
    const roadArrowGeo = track(new THREE.PlaneGeometry(4.4, 5.2));
    roadArrowGeo.rotateX(-Math.PI / 2);
    const roadArrowMat = track(
      new THREE.MeshBasicMaterial({
        map: roadArrowTex,
        transparent: true,
        opacity: 0.96,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }),
    );
    [12, 8, 4, 1].forEach((aheadSteps, aOrd) => {
      const aIdx = (entryCutStartIdx - aheadSteps + SAMPLE_COUNT) % SAMPLE_COUNT;
      const as = samples[aIdx];
      const lat = def.side * (roadHalfWidth - Math.max(0.8, 4.4 - aOrd * 1.15));
      const arrow = new THREE.Mesh(roadArrowGeo, roadArrowMat);
      arrow.position.set(
        as.point.x + as.right.x * lat,
        as.point.y + 0.088 + lat * Math.sin(as.bankAngle),
        as.point.z + as.right.z * lat,
      );
      const yaw = Math.atan2(-as.tangent.x, -as.tangent.z);
      arrow.rotation.set(as.slopePitch, yaw, as.bankAngle, 'YXZ');
      group.add(arrow);
    });

    // Main-road Advance Overhead Cantilever Sign ~100m upstream of the opening (level grounded upright gantry)
    let advIdx = (entryCutStartIdx - 10 + SAMPLE_COUNT) % SAMPLE_COUNT;
    for (let step = 0; step < 18; step++) {
      const cand = (advIdx - step + SAMPLE_COUNT) % SAMPLE_COUNT;
      if (isInsideAnyTunnel(cand, 2)) continue;
      const cs = samples[cand];
      const wx = cs.point.x + cs.right.x * def.side * (barrierHalfWidth + 0.85);
      const wz = cs.point.z + cs.right.z * def.side * (barrierHalfWidth + 0.85);
      let scBlocked = false;
      for (const cItem of precomputedCorridors) {
        const limSq = (cItem.scHalfW + 5.0) * (cItem.scHalfW + 5.0);
        for (let j = 0; j < cItem.scPts.length; j++) {
          const sp = cItem.scPts[j];
          const dx = wx - sp.x;
          const dz = wz - sp.z;
          if (dx * dx + dz * dz < limSq) {
            scBlocked = true;
            break;
          }
        }
        if (scBlocked) break;
      }
      if (scBlocked) continue;
      let postBlocked = false;
      for (let oi = 0; oi < SAMPLE_COUNT; oi += 3) {
        if (idxDist(cand, oi) < 12) continue;
        const os = samples[oi];
        if (
          Math.abs(os.point.y - cs.point.y) < 16 &&
          Math.hypot(wx - os.point.x, wz - os.point.z) < barrierHalfWidth + 4.0
        ) {
          postBlocked = true;
          break;
        }
        if (
          os.point.y > cs.point.y + 0.5 &&
          os.point.y - cs.point.y < 14.5 &&
          Math.hypot(cs.point.x - os.point.x, cs.point.z - os.point.z) < barrierHalfWidth + 5.5
        ) {
          postBlocked = true;
          break;
        }
      }
      if (!postBlocked) {
        advIdx = cand;
        break;
      }
    }
    reserveIdx(advIdx);
    const advS = samples[advIdx];
    const advGantry = new THREE.Group();
    advGantry.position.copy(advS.point);
    advGantry.rotation.y = Math.atan2(-advS.tangent.x, -advS.tangent.z);
    const postX = def.side * (barrierHalfWidth + 0.85);
    const advPostWX = advS.point.x + advS.right.x * postX;
    const advPostWZ = advS.point.z + advS.right.z * postX;
    advGantryPosts.push({
      x: advPostWX,
      z: advPostWZ,
      r: 3.5,
    });
    addObstacle(advPostWX, advS.point.y, advPostWZ, 0.85, 10.6, 'pillar');
    const advPost = new THREE.Mesh(track(new THREE.BoxGeometry(0.76, 10.6, 0.76)), steelMat);
    advPost.position.set(postX, 3.8, 0);
    const armLen = roadHalfWidth * 1.15;
    const advArm = new THREE.Mesh(track(new THREE.BoxGeometry(armLen, 0.56, 0.56)), steelMat);
    advArm.position.set(postX - def.side * (armLen * 0.5 - 0.25), 7.8, 0);
    const advSignTex = track(createShortcutAdvanceSignTexture(maxAnisotropy, def.label, def.side));
    const advSignMat = track(
      new THREE.MeshStandardMaterial({
        map: advSignTex,
        emissive: new THREE.Color('#10B981'),
        emissiveIntensity: 0.68,
        roughness: 0.32,
      }),
    );
    const advBoard = new THREE.Mesh(
      track(new THREE.BoxGeometry(12.2, 4.4, 0.36)),
      [steelMat, steelMat, steelMat, steelMat, advSignMat, advSignMat],
    );
    advBoard.position.set(def.side * (roadHalfWidth * 0.44), 7.2, 0);
    const beaconPodGeo = track(new THREE.BoxGeometry(0.75, 0.42, 0.5));
    const podA = new THREE.Mesh(beaconPodGeo, shortcutGlowMat);
    podA.position.set(def.side * (roadHalfWidth * 0.44) - 4.8, 9.6, 0);
    const podB = new THREE.Mesh(beaconPodGeo, shortcutGlowMat);
    podB.position.set(def.side * (roadHalfWidth * 0.44) + 4.8, 9.6, 0);
    advGantry.add(advPost, advArm, advBoard, podA, podB);
    group.add(advGantry);

    const scVerts: number[] = [];
    const scUvs: number[] = [];
    const scIndices: number[] = [];
    const scWallVerts: number[] = [];
    const scWallUvs: number[] = [];
    const scWallIndices: number[] = [];
    const scCapVerts: number[] = [];
    const scCapIndices: number[] = [];
    const scDeckVerts: number[] = [];
    const scDeckIndices: number[] = [];
    const scSoffitVerts: number[] = [];
    const scSoffitIndices: number[] = [];
    const scRailVerts: number[] = [];
    const scRailIndices: number[] = [];
    const scReflectorPts: { x: number; y: number; z: number; yaw: number }[] = [];
    const scPierPts: { x: number; y: number; z: number; yaw: number; colH: number }[] = [];

    // Seamless gore merge apron + retaining side-skirt sealing triangular wedges at shortcut entry & exit
    const scStartFIdx = (entryCutStartIdx + 1) % SAMPLE_COUNT;
    const scEndFIdx = (exitCutEndIdx - 1 + SAMPLE_COUNT) % SAMPLE_COUNT;
    const scSpan = (scEndFIdx - scStartFIdx + SAMPLE_COUNT) % SAMPLE_COUNT;
    const sampleMainGoreEdge = (fIdx: number) => {
      const wrapped = ((fIdx % SAMPLE_COUNT) + SAMPLE_COUNT) % SAMPLE_COUNT;
      const i0 = Math.floor(wrapped) % SAMPLE_COUNT;
      const i1 = (i0 + 1) % SAMPLE_COUNT;
      const frac = wrapped - Math.floor(wrapped);
      const a = samples[i0];
      const b = samples[i1];
      const pt = new THREE.Vector3().lerpVectors(a.point, b.point, frac);
      const rgt = new THREE.Vector3().lerpVectors(a.right, b.right, frac).normalize();
      const bank = THREE.MathUtils.lerp(a.bankAngle, b.bankAngle, frac);
      const lat = def.side * (roadHalfWidth - 0.12);
      return {
        x: pt.x + rgt.x * lat,
        y: pt.y + 0.036 + lat * Math.sin(bank),
        z: pt.z + rgt.z * lat,
      };
    };
    const goreApronVerts: number[] = [];
    const goreApronUvs: number[] = [];
    const goreApronIndices: number[] = [];
    const goreSkirtVerts: number[] = [];
    const goreSkirtIndices: number[] = [];

    const entryBank = samples[entryCutStartIdx].bankAngle;
    const exitBank = samples[exitCutEndIdx].bankAngle;
    for (let j = 0; j <= scSegs; j++) {
      const pt = scPts[j];
      const tan = scTangents[j];
      const rgt = scRights[j];

      const bankFade =
        j < 6
          ? entryBank * (1 - j / 6)
          : j > scSegs - 6
            ? exitBank * ((j - (scSegs - 6)) / 6)
            : 0;
      const scBankSlope = Math.sin(bankFade);

      const mouthApron = j <= 5 || j >= scSegs - 5 ? 0.55 : 0;
      const effHalfWL = scHalfW + (def.side > 0 ? mouthApron : 0);
      const effHalfWR = scHalfW + (def.side < 0 ? mouthApron : 0);
      const lx = pt.x - rgt.x * effHalfWL;
      const lz = pt.z - rgt.z * effHalfWL;
      const rx = pt.x + rgt.x * effHalfWR;
      const rz = pt.z + rgt.z * effHalfWR;
      const deckBlend = j <= 4 || j >= scSegs - 4 ? 0.022 : 0.042;
      const y = pt.y + deckBlend;
      const yL = y - effHalfWL * scBankSlope;
      const yR = y + effHalfWR * scBankSlope;
      const wallTopL = yL + 1.35;
      const wallTopR = yR + 1.35;
      const wallBotL = yL - 1.85;
      const wallBotR = yR - 1.85;

      scVerts.push(lx, yL, lz, rx, yR, rz);
      scUvs.push(0, j * 0.45, 1, j * 0.45);
      scWallVerts.push(lx, wallBotL, lz, lx, wallTopL, lz, rx, wallBotR, rz, rx, wallTopR, rz);
      scWallUvs.push(j * 0.65, 0, j * 0.65, 1, j * 0.65, 0, j * 0.65, 1);

      const capLOutX = pt.x - rgt.x * (scHalfW + 0.55);
      const capLOutZ = pt.z - rgt.z * (scHalfW + 0.55);
      const capROutX = pt.x + rgt.x * (scHalfW + 0.55);
      const capROutZ = pt.z + rgt.z * (scHalfW + 0.55);
      scCapVerts.push(
        capLOutX, wallTopL, capLOutZ,
        lx, wallTopL, lz,
        rx, wallTopR, rz,
        capROutX, wallTopR, capROutZ,
      );

      const deckOutL = scHalfW + 2.2;
      const deckOutR = scHalfW + 2.2;
      const dLX = pt.x - rgt.x * deckOutL;
      const dLZ = pt.z - rgt.z * deckOutL;
      const dRX = pt.x + rgt.x * deckOutR;
      const dRZ = pt.z + rgt.z * deckOutR;
      scDeckVerts.push(
        capLOutX, wallTopL, capLOutZ,
        dLX, wallBotL - 1.8, dLZ,
        capROutX, wallTopR, capROutZ,
        dRX, wallBotR - 1.8, dRZ,
      );
      scSoffitVerts.push(
        dLX, wallBotL - 1.8, dLZ,
        dRX, wallBotR - 1.8, dRZ,
      );

      // Top steel guardrail ribbon above concrete barrier for strong edge visibility
      const rLX = pt.x - rgt.x * (scHalfW + 0.14);
      const rLZ = pt.z - rgt.z * (scHalfW + 0.14);
      const rRX = pt.x + rgt.x * (scHalfW + 0.14);
      const rRZ = pt.z + rgt.z * (scHalfW + 0.14);
      scRailVerts.push(
        rLX, wallTopL + 0.12, rLZ,
        rLX, wallTopL + 0.48, rLZ,
        rRX, wallTopR + 0.12, rRZ,
        rRX, wallTopR + 0.48, rRZ,
      );

      if (j < scSegs) {
        const b = j * 2;
        scIndices.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
        if (pt.y > 0.55 || scPts[j + 1].y > 0.55) {
          scSoffitIndices.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
        }

        const buildLeftWall = def.side < 0 || (j >= innerStartJ && j < innerEndJ);
        const buildRightWall = def.side > 0 || (j >= innerStartJ && j < innerEndJ);
        const wb = j * 4;
        if (buildLeftWall) {
          scWallIndices.push(wb, wb + 1, wb + 4, wb + 1, wb + 5, wb + 4);
          scCapIndices.push(wb, wb + 1, wb + 4, wb + 1, wb + 5, wb + 4);
          scDeckIndices.push(wb, wb + 4, wb + 1, wb + 1, wb + 4, wb + 5);
          scRailIndices.push(wb, wb + 1, wb + 4, wb + 1, wb + 5, wb + 4);
        }
        if (buildRightWall) {
          scWallIndices.push(wb + 2, wb + 6, wb + 3, wb + 3, wb + 6, wb + 7);
          scCapIndices.push(wb + 2, wb + 3, wb + 6, wb + 3, wb + 7, wb + 6);
          scDeckIndices.push(wb + 2, wb + 3, wb + 6, wb + 3, wb + 7, wb + 6);
          scRailIndices.push(wb + 2, wb + 6, wb + 3, wb + 3, wb + 6, wb + 7);
        }
      }

      if (j >= 2 && j <= scSegs - 2 && j % 3 === 0) {
        const yaw = Math.atan2(-tan.x, -tan.z);
        if (def.side < 0 || (j >= innerStartJ && j <= innerEndJ)) {
          scReflectorPts.push({ x: capLOutX, y: wallTopL + 0.24, z: capLOutZ, yaw });
        }
        if (def.side > 0 || (j >= innerStartJ && j <= innerEndJ)) {
          scReflectorPts.push({ x: capROutX, y: wallTopR + 0.24, z: capROutZ, yaw });
        }
      }
      if (j >= 6 && j <= scSegs - 6 && j % 8 === 0 && pt.y > 2.2) {
        const yaw = Math.atan2(-tan.x, -tan.z);
        const colH = pt.y + 6.5;
        const pLX = pt.x - rgt.x * (scHalfW * 0.72);
        const pLZ = pt.z - rgt.z * (scHalfW * 0.72);
        const pRX = pt.x + rgt.x * (scHalfW * 0.72);
        const pRZ = pt.z + rgt.z * (scHalfW * 0.72);
        let clearMain = true;
        for (let ti = 0; ti < SAMPLE_COUNT; ti += 2) {
          const tp = samples[ti].point;
          if (Math.abs(pt.y - tp.y) < 38) {
            if (
              Math.hypot(pLX - tp.x, pLZ - tp.z) < barrierHalfWidth + 6.0 ||
              Math.hypot(pRX - tp.x, pRZ - tp.z) < barrierHalfWidth + 6.0
            ) {
              clearMain = false;
              break;
            }
          }
        }
        if (clearMain) {
          scPierPts.push({ x: pLX, y: pt.y - colH * 0.5 - 1.2, z: pLZ, yaw, colH });
          scPierPts.push({ x: pRX, y: pt.y - colH * 0.5 - 1.2, z: pRZ, yaw, colH });
        }
      }
    }

    const scGeo = track(new THREE.BufferGeometry());
    scGeo.setAttribute('position', new THREE.Float32BufferAttribute(scVerts, 3));
    scGeo.setAttribute('uv', new THREE.Float32BufferAttribute(scUvs, 2));
    scGeo.setIndex(scIndices);
    scGeo.computeVertexNormals();
    scGeo.computeBoundingSphere();
    const scMesh = new THREE.Mesh(scGeo, shortcutRoadMat);
    scMesh.receiveShadow = true;
    group.add(scMesh);

    const buildMouthFlareApron = (edgeIdx: number, scEndJ: number, reverseWinding: boolean) => {
      const es = samples[edgeIdx];
      const bankSlope = Math.sin(es.bankAngle);
      const innerLat = def.side * (roadHalfWidth - 0.12);
      const outerLat = def.side * barrierHalfWidth;
      const mainInX = es.point.x + es.right.x * innerLat;
      const mainInY = es.point.y + 0.036 + innerLat * bankSlope;
      const mainInZ = es.point.z + es.right.z * innerLat;
      const mainOutX = es.point.x + es.right.x * outerLat;
      const mainOutY = es.point.y + 0.048 + outerLat * bankSlope;
      const mainOutZ = es.point.z + es.right.z * outerLat;

      const scPt = scPts[scEndJ];
      const scRgt = scRights[scEndJ];
      const scBank = scEndJ === 0 ? entryBank : exitBank;
      const scBankSlope = Math.sin(scBank);
      const effHalfWL = scHalfW + (def.side > 0 ? 0.55 : 0);
      const effHalfWR = scHalfW + (def.side < 0 ? 0.55 : 0);
      const scInnerOff = -def.side * (def.side > 0 ? effHalfWL : effHalfWR);
      const scOuterOff = def.side * (def.side > 0 ? effHalfWR : effHalfWL);
      const scBaseY = scPt.y + 0.022;
      const scInX = scPt.x + scRgt.x * scInnerOff;
      const scInY = scBaseY + scInnerOff * scBankSlope;
      const scInZ = scPt.z + scRgt.z * scInnerOff;
      const scOutX = scPt.x + scRgt.x * scOuterOff;
      const scOutY = scBaseY + scOuterOff * scBankSlope;
      const scOutZ = scPt.z + scRgt.z * scOuterOff;

      const baseV = goreApronVerts.length / 3;
      goreApronVerts.push(
        mainInX, mainInY, mainInZ,
        mainOutX, mainOutY, mainOutZ,
        scInX, scInY, scInZ,
        scOutX, scOutY, scOutZ,
      );
      goreApronUvs.push(0, 0, 1, 0, 0, 1, 1, 1);
      if (!reverseWinding) {
        goreApronIndices.push(baseV, baseV + 1, baseV + 2, baseV + 1, baseV + 3, baseV + 2);
      } else {
        goreApronIndices.push(baseV, baseV + 2, baseV + 1, baseV + 1, baseV + 2, baseV + 3);
      }

      // Connect outer main barrier end directly to shortcut outer wall so there is zero shoulder gap
      const mainWallTopY = mainOutY + 1.35;
      const mainWallBotY = mainOutY - 1.85;
      const scWallTopY = scOutY + 1.35;
      const scWallBotY = scOutY - 1.85;
      const flareWallV = scWallVerts.length / 3;
      scWallVerts.push(
        mainOutX, mainWallBotY, mainOutZ,
        mainOutX, mainWallTopY, mainOutZ,
        scOutX, scWallBotY, scOutZ,
        scOutX, scWallTopY, scOutZ,
      );
      scWallUvs.push(0, 0, 0, 1, 1, 0, 1, 1);
      scWallIndices.push(flareWallV, flareWallV + 1, flareWallV + 2, flareWallV + 1, flareWallV + 3, flareWallV + 2);

      const mainCapOutX = es.point.x + es.right.x * def.side * (barrierHalfWidth + 0.55);
      const mainCapOutZ = es.point.z + es.right.z * def.side * (barrierHalfWidth + 0.55);
      const scCapOutX = scPt.x + scRgt.x * def.side * (scHalfW + 0.55);
      const scCapOutZ = scPt.z + scRgt.z * def.side * (scHalfW + 0.55);
      const flareCapV = scCapVerts.length / 3;
      scCapVerts.push(
        mainCapOutX, mainWallTopY, mainCapOutZ,
        mainOutX, mainWallTopY, mainOutZ,
        scCapOutX, scWallTopY, scCapOutZ,
        scOutX, scWallTopY, scOutZ,
      );
      scCapIndices.push(flareCapV, flareCapV + 1, flareCapV + 2, flareCapV + 1, flareCapV + 3, flareCapV + 2);
    };

    const buildGoreWedge = (jStart: number, jEnd: number) => {
      const baseV = goreApronVerts.length / 3;
      const baseSkirtV = goreSkirtVerts.length / 3;
      const count = jEnd - jStart;
      for (let j = jStart; j <= jEnd; j++) {
        const pt = scPts[j];
        const rgt = scRights[j];
        const bankFade =
          j < 6
            ? entryBank * (1 - j / 6)
            : j > scSegs - 6
              ? exitBank * ((j - (scSegs - 6)) / 6)
              : 0;
        const scBankSlope = Math.sin(bankFade);
        const mouthApron = j <= 5 || j >= scSegs - 5 ? 0.55 : 0;
        const innerOff = -def.side * (scHalfW + mouthApron);
        const sx = pt.x + rgt.x * innerOff;
        const sz = pt.z + rgt.z * innerOff;
        const deckBlend = j <= 4 || j >= scSegs - 4 ? 0.02 : 0.04;
        const sy = pt.y + deckBlend + innerOff * scBankSlope - 0.004;
        const mainEdge = sampleMainGoreEdge(scStartFIdx + (j / scSegs) * scSpan);
        goreApronVerts.push(mainEdge.x, mainEdge.y, mainEdge.z, sx, sy, sz);
        goreApronUvs.push(0, j * 0.45, 1, j * 0.45);
        goreSkirtVerts.push(
          mainEdge.x,
          mainEdge.y,
          mainEdge.z,
          mainEdge.x,
          mainEdge.y - 2.6,
          mainEdge.z,
          sx,
          sy,
          sz,
          sx,
          sy - 2.6,
          sz,
        );
      }
      for (let k = 0; k < count; k++) {
        const b = baseV + k * 2;
        goreApronIndices.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
        const sb = baseSkirtV + k * 4;
        goreSkirtIndices.push(sb, sb + 1, sb + 4, sb + 1, sb + 5, sb + 4);
        goreSkirtIndices.push(sb + 2, sb + 6, sb + 3, sb + 3, sb + 6, sb + 7);
      }
      // Seal exposed cross-section nose at innerStartJ / innerEndJ
      const endSkirt = baseSkirtV + count * 4;
      goreSkirtIndices.push(endSkirt, endSkirt + 2, endSkirt + 1, endSkirt + 1, endSkirt + 2, endSkirt + 3);
    };
    buildMouthFlareApron(entryCutStartIdx, 0, false);
    buildGoreWedge(0, innerStartJ);
    buildGoreWedge(innerEndJ, scSegs);
    buildMouthFlareApron(exitCutEndIdx, scSegs, true);
    if (goreApronIndices.length > 0) {
      const goreApronGeo = track(new THREE.BufferGeometry());
      goreApronGeo.setAttribute('position', new THREE.Float32BufferAttribute(goreApronVerts, 3));
      goreApronGeo.setAttribute('uv', new THREE.Float32BufferAttribute(goreApronUvs, 2));
      goreApronGeo.setIndex(goreApronIndices);
      goreApronGeo.computeVertexNormals();
      goreApronGeo.computeBoundingSphere();
      const goreApronMat = track(shortcutRoadMat.clone());
      goreApronMat.side = THREE.DoubleSide;
      const goreApronMesh = new THREE.Mesh(goreApronGeo, goreApronMat);
      goreApronMesh.receiveShadow = true;
      group.add(goreApronMesh);

      const goreSkirtGeo = track(new THREE.BufferGeometry());
      goreSkirtGeo.setAttribute('position', new THREE.Float32BufferAttribute(goreSkirtVerts, 3));
      goreSkirtGeo.setIndex(goreSkirtIndices);
      goreSkirtGeo.computeVertexNormals();
      goreSkirtGeo.computeBoundingSphere();
      const goreSkirtMat = track(concreteStructMat.clone());
      goreSkirtMat.side = THREE.DoubleSide;
      group.add(new THREE.Mesh(goreSkirtGeo, goreSkirtMat));
    }

    const scWallGeo = track(new THREE.BufferGeometry());
    scWallGeo.setAttribute('position', new THREE.Float32BufferAttribute(scWallVerts, 3));
    scWallGeo.setAttribute('uv', new THREE.Float32BufferAttribute(scWallUvs, 2));
    scWallGeo.setIndex(scWallIndices);
    scWallGeo.computeVertexNormals();
    scWallGeo.computeBoundingSphere();
    group.add(new THREE.Mesh(scWallGeo, shortcutCurbMat));

    const scCapGeo = track(new THREE.BufferGeometry());
    scCapGeo.setAttribute('position', new THREE.Float32BufferAttribute(scCapVerts, 3));
    scCapGeo.setIndex(scCapIndices);
    scCapGeo.computeVertexNormals();
    scCapGeo.computeBoundingSphere();
    group.add(new THREE.Mesh(scCapGeo, concreteStructMat));

    const scDeckGeo = track(new THREE.BufferGeometry());
    scDeckGeo.setAttribute('position', new THREE.Float32BufferAttribute(scDeckVerts, 3));
    scDeckGeo.setIndex(scDeckIndices);
    scDeckGeo.computeVertexNormals();
    scDeckGeo.computeBoundingSphere();
    group.add(new THREE.Mesh(scDeckGeo, concreteStructMat));

    if (scSoffitIndices.length > 0) {
      const scSoffitGeo = track(new THREE.BufferGeometry());
      scSoffitGeo.setAttribute('position', new THREE.Float32BufferAttribute(scSoffitVerts, 3));
      scSoffitGeo.setIndex(scSoffitIndices);
      scSoffitGeo.computeVertexNormals();
      scSoffitGeo.computeBoundingSphere();
      group.add(new THREE.Mesh(scSoffitGeo, concreteStructMat));
    }

    const scRailGeo = track(new THREE.BufferGeometry());
    scRailGeo.setAttribute('position', new THREE.Float32BufferAttribute(scRailVerts, 3));
    scRailGeo.setIndex(scRailIndices);
    scRailGeo.computeVertexNormals();
    scRailGeo.computeBoundingSphere();
    group.add(new THREE.Mesh(scRailGeo, steelMat));

    if (scReflectorPts.length > 0) {
      const scReflGeo = track(new THREE.BoxGeometry(0.24, 0.24, 0.42));
      const scReflInst = new THREE.InstancedMesh(scReflGeo, shortcutGlowMat, scReflectorPts.length);
      scReflectorPts.forEach((rp, idx) => {
        dummy.position.set(rp.x, rp.y, rp.z);
        dummy.rotation.set(0, rp.yaw, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        scReflInst.setMatrixAt(idx, dummy.matrix);
      });
      scReflInst.instanceMatrix.needsUpdate = true;
      scReflInst.computeBoundingSphere();
      group.add(scReflInst);
    }

    if (scPierPts.length > 0) {
      const scPierGeo = track(new THREE.BoxGeometry(2.4, 1, 2.4));
      const scPiers = new THREE.InstancedMesh(scPierGeo, concreteStructMat, scPierPts.length);
      scPierPts.forEach((pp, idx) => {
        addObstacle(pp.x, pp.y - pp.colH * 0.5, pp.z, 1.8, Math.max(2, pp.colH - 0.2), 'pillar');
        dummy.position.set(pp.x, pp.y, pp.z);
        dummy.rotation.set(0, pp.yaw, 0);
        dummy.scale.set(1, pp.colH, 1);
        dummy.updateMatrix();
        scPiers.setMatrixAt(idx, dummy.matrix);
      });
      scPiers.instanceMatrix.needsUpdate = true;
      scPiers.computeBoundingSphere();
      group.add(scPiers);
    }

    // Impact attenuator barrels + luminous emerald mouth pylons + gore-nose "SHORTCUT IN" sign right at the split!
    const attenGeo = track(new THREE.CylinderGeometry(0.55, 0.65, 1.35, 10));
    const attenMat = track(
      new THREE.MeshStandardMaterial({
        color: '#F59E0B',
        emissive: new THREE.Color('#D97706'),
        emissiveIntensity: 0.48,
        roughness: 0.45,
      }),
    );
    const attenCapMat = track(new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.6 }));
    const attenCapGeo = track(new THREE.CylinderGeometry(0.57, 0.57, 0.22, 10));
    const entryPylonGeo = track(new THREE.CylinderGeometry(0.28, 0.38, 4.8, 10));
    const entryDomeGeo = track(new THREE.SphereGeometry(0.54, 10, 8));
    const mouthSignTex = track(createShortcutSignTexture(maxAnisotropy, def.label, def.side));
    const mouthSignMat = track(
      new THREE.MeshStandardMaterial({
        map: mouthSignTex,
        emissive: new THREE.Color('#10B981'),
        emissiveIntensity: 0.72,
        roughness: 0.3,
      }),
    );

    const bulkheadGeo = track(new THREE.BoxGeometry(0.85, 3.15, 0.85));

    // Keep entryCutStartIdx (eOrd=0) & exitCutEndIdx (eOrd=3) open and unobstructed for smooth turn-in/out;
    // cap main barrier cut ends neatly, place impact drums & gore-split sign only at the center divider noses (eOrd=1,2),
    // and anchor outer entry beacon pylon cleanly outside the shortcut's outer wall edge.
    [entryCutStartIdx, entryCutEndIdx, exitCutStartIdx, exitCutEndIdx].forEach((edgeIdx, eOrd) => {
      const es = samples[edgeIdx];
      const capLat = def.side * (barrierHalfWidth + 0.35);
      const cy = es.point.y + capLat * Math.sin(es.bankAngle);
      const bCap = new THREE.Mesh(bulkheadGeo, concreteStructMat);
      bCap.position.set(es.point.x + es.right.x * capLat, cy - 0.22, es.point.z + es.right.z * capLat);
      bCap.rotation.y = Math.atan2(-es.tangent.x, -es.tangent.z);
      group.add(bCap);

      if (eOrd === 1 || eOrd === 2) {
        const lat = def.side * (barrierHalfWidth + 0.42);
        const ax = es.point.x + es.right.x * lat;
        const az = es.point.z + es.right.z * lat;
        const ay = es.point.y + lat * Math.sin(es.bankAngle);
        const drum = new THREE.Mesh(attenGeo, attenMat);
        drum.position.set(ax, ay + 0.67, az);
        const cap = new THREE.Mesh(attenCapGeo, attenCapMat);
        cap.position.set(ax, ay + 1.34, az);
        group.add(drum, cap);
      }

      if (eOrd === 0) {
        // Place entry beacon pylon strictly OUTSIDE the outer shortcut shoulder so nothing narrows the mouth
        const scEntryPt = scPts[0];
        const scEntryRgt = scRights[0];
        const px = scEntryPt.x + scEntryRgt.x * def.side * (scHalfW + 1.15);
        const pz = scEntryPt.z + scEntryRgt.z * def.side * (scHalfW + 1.15);
        const py = scEntryPt.y;
        const pylon = new THREE.Mesh(entryPylonGeo, steelMat);
        pylon.position.set(px, py + 2.4, pz);
        const dome = new THREE.Mesh(entryDomeGeo, shortcutGlowMat);
        dome.position.set(px, py + 4.95, pz);
        group.add(pylon, dome);
        addObstacle(px, py, pz, 0.55, 5.5, 'pylon');
      } else if (eOrd === 1) {
        const pyLat = def.side * (barrierHalfWidth + 0.75);
        const px = es.point.x + es.right.x * pyLat;
        const pz = es.point.z + es.right.z * pyLat;
        const py = es.point.y + pyLat * Math.sin(es.bankAngle);
        const tallPylon = new THREE.Mesh(track(new THREE.CylinderGeometry(0.28, 0.38, 6.8, 10)), steelMat);
        tallPylon.position.set(px, py + 3.4, pz);
        const dome = new THREE.Mesh(entryDomeGeo, shortcutGlowMat);
        dome.position.set(px, py + 6.95, pz);
        group.add(tallPylon, dome);
        addObstacle(px, py, pz, 0.75, 7.2, 'pylon');

        // Mounted cleanly overhead (bottom edge y + 4.425m) so vehicles & wings never clip the gore sign
        const goreSignG = new THREE.Group();
        goreSignG.position.set(px, py + 5.7, pz);
        goreSignG.rotation.y = Math.atan2(-es.tangent.x, -es.tangent.z) - def.side * 0.24;
        const goreBoard = new THREE.Mesh(
          track(new THREE.BoxGeometry(6.8, 2.55, 0.3)),
          [steelMat, steelMat, steelMat, steelMat, mouthSignMat, mouthSignMat],
        );
        goreSignG.add(goreBoard);
        group.add(goreSignG);
      }
    });

    // Mid-shortcut overhead steel light arch for clear industrial depth (skip/shift if under low main bridge)
    let midScIdx = Math.floor(scSegs * 0.5);
    let archClear = false;
    for (let aStep = 0; aStep < Math.floor(scSegs * 0.35); aStep++) {
      const sign = aStep % 2 === 0 ? 1 : -1;
      const cand = THREE.MathUtils.clamp(
        Math.floor(scSegs * 0.5) + Math.ceil(aStep / 2) * sign,
        innerStartJ + 2,
        innerEndJ - 2,
      );
      const cp = scPts[cand];
      let blocked = false;
      for (let ti = 0; ti < SAMPLE_COUNT; ti += 2) {
        const os = samples[ti].point;
        const dy = os.y - cp.y;
        if (dy > -2 && dy < 12.5 && Math.hypot(cp.x - os.x, cp.z - os.z) < barrierHalfWidth + scHalfW + 3.5) {
          blocked = true;
          break;
        }
      }
      if (!blocked) {
        midScIdx = cand;
        archClear = true;
        break;
      }
    }
    if (archClear) {
      const midScPt = scPts[midScIdx];
      const midScTan = scTangents[midScIdx];
      const scArch = new THREE.Group();
      scArch.position.copy(midScPt);
      scArch.rotation.y = Math.atan2(-midScTan.x, -midScTan.z);
      const archPillarGeo = track(new THREE.BoxGeometry(0.55, 5.6, 0.55));
      const apL = new THREE.Mesh(archPillarGeo, steelMat);
      apL.position.set(-scHalfW - 0.88, 2.8, 0);
      const apR = new THREE.Mesh(archPillarGeo, steelMat);
      apR.position.set(scHalfW + 0.88, 2.8, 0);
      const apTop = new THREE.Mesh(track(new THREE.BoxGeometry(scHalfW * 2 + 2.3, 0.5, 0.55)), steelMat);
      apTop.position.set(0, 5.5, 0);
      const apGlow = new THREE.Mesh(track(new THREE.BoxGeometry(scHalfW * 1.75, 0.22, 0.32)), shortcutGlowMat);
      apGlow.position.set(0, 5.18, 0);
      scArch.add(apL, apR, apTop, apGlow);
      group.add(scArch);
      const archRightX = -midScTan.z;
      const archRightZ = midScTan.x;
      addObstacle(midScPt.x - archRightX * (scHalfW + 0.88), midScPt.y, midScPt.z - archRightZ * (scHalfW + 0.88), 0.5, 5.6, 'pillar');
      addObstacle(midScPt.x + archRightX * (scHalfW + 0.88), midScPt.y, midScPt.z + archRightZ * (scHalfW + 0.88), 0.5, 5.6, 'pillar');
    }

    const planks: ShortcutGatePlank[] = [];
    const postGeo = track(new THREE.BoxGeometry(0.5, 5.6, 0.5));
    const beaconBarGeo = track(new THREE.BoxGeometry(scHalfW * 2 + 2.3, 0.48, 0.48));
    const plankGeo1 = track(new THREE.BoxGeometry(scHalfW * 1.78, 0.42, 0.26));
    const plankGeo2 = track(new THREE.BoxGeometry(scHalfW * 1.78, 0.36, 0.26));

    // Place portal gantries immediately at innerStartJ+1 & innerEndJ-1 (visible right from the main road!)
    const entryGateIdx = Math.min(scSegs - 10, innerStartJ + 1);
    const exitGateIdx = Math.max(entryGateIdx + 6, innerEndJ - 1);
    const scSignGeo = track(new THREE.BoxGeometry(10.6, 3.0, 0.34));

    [
      { pt: scPts[entryGateIdx], tan: scTangents[entryGateIdx], isEntry: true },
      { pt: scPts[exitGateIdx], tan: scTangents[exitGateIdx], isEntry: false },
    ].forEach((endSpec) => {
      const gateG = new THREE.Group();
      gateG.position.copy(endSpec.pt);
      gateG.rotation.y = Math.atan2(-endSpec.tan.x, -endSpec.tan.z);

      const post1 = new THREE.Mesh(postGeo, shortcutCurbMat);
      post1.position.set(-scHalfW - 0.88, 2.8, 0);
      const post2 = new THREE.Mesh(postGeo, shortcutCurbMat);
      post2.position.set(scHalfW + 0.88, 2.8, 0);
      const gRightX = -endSpec.tan.z;
      const gRightZ = endSpec.tan.x;
      addObstacle(endSpec.pt.x - gRightX * (scHalfW + 0.88), endSpec.pt.y, endSpec.pt.z - gRightZ * (scHalfW + 0.88), 0.5, 5.6, 'pillar');
      addObstacle(endSpec.pt.x + gRightX * (scHalfW + 0.88), endSpec.pt.y, endSpec.pt.z + gRightZ * (scHalfW + 0.88), 0.5, 5.6, 'pillar');

      const beaconBar = new THREE.Mesh(beaconBarGeo, shortcutGlowMat);
      beaconBar.position.set(0, 5.4, 0);

      const plank1 = new THREE.Mesh(plankGeo1, gatePlankMat);
      plank1.position.set(0, 0.72, 0);
      planks.push({
        mesh: plank1,
        homePos: plank1.position.clone(),
        vel: new THREE.Vector3(),
        rotVel: new THREE.Vector3(),
        smashed: false,
        respawnTimer: 0,
      });
      gateG.add(post1, post2, beaconBar, plank1);

      if (endSpec.isEntry) {
        const entrySign = new THREE.Mesh(scSignGeo, [steelMat, steelMat, steelMat, steelMat, mouthSignMat, mouthSignMat]);
        entrySign.position.set(0, 7.15, 0);
        gateG.add(entrySign);

        const plank2 = new THREE.Mesh(plankGeo2, gatePlankMat);
        plank2.position.set(0, 1.32, 0);
        planks.push({
          mesh: plank2,
          homePos: plank2.position.clone(),
          vel: new THREE.Vector3(),
          rotVel: new THREE.Vector3(),
          smashed: false,
          respawnTimer: 0,
        });
        gateG.add(plank2);
      }
      group.add(gateG);
    });

    const minimapPoints: { x: number; z: number }[] = [];
    for (let j = 0; j <= scSegs; j += 4) {
      minimapPoints.push({ x: scPts[j].x, z: scPts[j].z });
    }

    shortcuts.push({
      id: scId,
      label: def.label,
      startIdx,
      endIdx,
      entryCutStartIdx,
      entryCutEndIdx,
      exitCutStartIdx,
      exitCutEndIdx,
      innerStartFrac,
      innerEndFrac,
      side: def.side,
      halfWidth: scHalfW,
      points: scPts,
      tangents: scTangents,
      slopePitches: scSlopePitches,
      entryPos,
      exitPos,
      planks,
      minimapPoints,
    });
  });

  // Fast Spatial-Grid Exact Track + Shortcut Terrain Query (Eliminates any terrain triangle poking through road or shortcut)
  const TERRAIN_CELL = 64;
  const gridKey = (cx: number, cz: number) => cx * 8192 + cz;
  const mainSampleGrid = new Map<number, number[]>();
  for (let i = 0; i < SAMPLE_COUNT; i++) {
    const cx = Math.floor(samples[i].point.x / TERRAIN_CELL);
    const cz = Math.floor(samples[i].point.z / TERRAIN_CELL);
    const k = gridKey(cx, cz);
    const arr = mainSampleGrid.get(k);
    if (arr) arr.push(i);
    else mainSampleGrid.set(k, [i]);
  }
  const scSegGrid = new Map<number, { scIdx: number; j: number }[]>();
  for (let scIdx = 0; scIdx < shortcuts.length; scIdx++) {
    const pts = shortcuts[scIdx].points;
    for (let j = 0; j < pts.length - 1; j++) {
      const mx = (pts[j].x + pts[j + 1].x) * 0.5;
      const mz = (pts[j].z + pts[j + 1].z) * 0.5;
      const cx = Math.floor(mx / TERRAIN_CELL);
      const cz = Math.floor(mz / TERRAIN_CELL);
      const k = gridKey(cx, cz);
      const arr = scSegGrid.get(k);
      if (arr) arr.push({ scIdx, j });
      else scSegGrid.set(k, [{ scIdx, j }]);
    }
  }

  const hasHarborBay =
    trackId === 'rockport_loop' || trackId === 'camden_coast' || trackId === 'gray_point_bay';
  const isCanyonOrSummit = trackId === 'rosewood_canyon' || trackId === 'blackridge_summit';
  const isForestTrack = trackId === 'heritage_forest' || trackId === 'rosewood_park';

  const waterCenterX = terrainCenterX + 80;
  const waterCenterZ = minZ - 140;

  // --- Helpers: Strict Segment-Based Shortcut & Track Clearance + World Structure Occupancy ---
  const scBounds: { cx: number; cz: number; rSq: number }[] = [];
  for (let sc = 0; sc < shortcuts.length; sc++) {
    const pts = shortcuts[sc].points;
    let minSx = Infinity;
    let maxSx = -Infinity;
    let minSz = Infinity;
    let maxSz = -Infinity;
    for (let j = 0; j < pts.length; j++) {
      const p = pts[j];
      if (p.x < minSx) minSx = p.x;
      if (p.x > maxSx) maxSx = p.x;
      if (p.z < minSz) minSz = p.z;
      if (p.z > maxSz) maxSz = p.z;
    }
    const cx = (minSx + maxSx) * 0.5;
    const cz = (minSz + maxSz) * 0.5;
    const r = Math.hypot(maxSx - cx, maxSz - cz) + 48;
    scBounds.push({ cx, cz, rSq: r * r });
  }

  const isClearOfShortcuts = (x: number, z: number, extraMargin = 7): boolean => {
    for (let sc = 0; sc < shortcuts.length; sc++) {
      const bnd = scBounds[sc];
      const bdx = x - bnd.cx;
      const bdz = z - bnd.cz;
      if (bdx * bdx + bdz * bdz > bnd.rSq) continue;
      const sObj = shortcuts[sc];
      const limitSq = (sObj.halfWidth + extraMargin) * (sObj.halfWidth + extraMargin);
      const pts = sObj.points;
      for (let j = 0; j < pts.length - 1; j++) {
        const a = pts[j];
        const b = pts[j + 1];
        const abx = b.x - a.x;
        const abz = b.z - a.z;
        const lenSq = abx * abx + abz * abz || 1;
        const segT = THREE.MathUtils.clamp(((x - a.x) * abx + (z - a.z) * abz) / lenSq, 0, 1);
        const px = a.x + abx * segT;
        const pz = a.z + abz * segT;
        const dx = x - px;
        const dz = z - pz;
        if (dx * dx + dz * dz < limitSq) return false;
      }
    }
    return true;
  };

  const isClearOfTrack = (x: number, z: number, minDist: number): boolean => {
    const minSq = minDist * minDist;
    for (let i = 0; i < SAMPLE_COUNT; i++) {
      const dx = x - samples[i].point.x;
      const dz = z - samples[i].point.z;
      if (dx * dx + dz * dz < minSq) return false;
    }
    const extraScMargin = Math.max(10, minDist - barrierHalfWidth + 10);
    if (!isClearOfShortcuts(x, z, extraScMargin)) return false;
    return true;
  };

  const isNearShortcutPortal = (idx: number, minSampleDist = 11): boolean =>
    shortcutPortalIndices.some((pi) => idxDist(idx, pi) < minSampleDist);

  interface PlacedObstacle {
    x: number;
    z: number;
    r: number;
  }
  const placedStructures: PlacedObstacle[] = [...advGantryPosts];
  const isClearOfPlaced = (
    x: number,
    z: number,
    radius: number,
    padding = 2.5,
    ignoreOrigin?: { x: number; z: number },
  ): boolean => {
    for (let i = 0; i < placedStructures.length; i++) {
      const p = placedStructures[i];
      if (ignoreOrigin && Math.abs(p.x - ignoreOrigin.x) < 0.05 && Math.abs(p.z - ignoreOrigin.z) < 0.05) {
        continue;
      }
      const minD = p.r + radius + padding;
      const dx = x - p.x;
      const dz = z - p.z;
      if (dx * dx + dz * dz < minD * minD) return false;
    }
    return true;
  };
  const tryPlaceStructure = (
    x: number,
    z: number,
    structRadius: number,
    trackClearDist: number,
    padding = 2.5,
  ): boolean => {
    if (!isClearOfTrack(x, z, trackClearDist)) return false;
    if (!isClearOfPlaced(x, z, structRadius, padding)) return false;
    placedStructures.push({ x, z, r: structRadius });
    return true;
  };

  const sampleTerrainInfo = (wx: number, wz: number): { height: number; distToTrack: number } => {
    const cx = Math.floor(wx / TERRAIN_CELL);
    const cz = Math.floor(wz / TERRAIN_CELL);

    let minMainDistSq = Infinity;
    let nearestMainY = 0;
    let minScDistSq = Infinity;
    let nearestScY = 0;
    let minNearbyRoadY = Infinity;
    const ceilingRadiusSq = 68 * 68;

    for (let dxC = -2; dxC <= 2; dxC++) {
      for (let dzC = -2; dzC <= 2; dzC++) {
        const k = gridKey(cx + dxC, cz + dzC);
        const mArr = mainSampleGrid.get(k);
        if (mArr) {
          for (let n = 0; n < mArr.length; n++) {
            const idx = mArr[n];
            const pA = samples[idx].point;
            const pB = samples[(idx + 1) % SAMPLE_COUNT].point;
            const abx = pB.x - pA.x;
            const abz = pB.z - pA.z;
            const lenSq = abx * abx + abz * abz || 1;
            const segT = THREE.MathUtils.clamp(((wx - pA.x) * abx + (wz - pA.z) * abz) / lenSq, 0, 1);
            const px = pA.x + abx * segT;
            const pz = pA.z + abz * segT;
            const py = THREE.MathUtils.lerp(pA.y, pB.y, segT);
            const dSq = (wx - px) * (wx - px) + (wz - pz) * (wz - pz);
            if (dSq < minMainDistSq) {
              minMainDistSq = dSq;
              nearestMainY = py;
            }
            if (dSq < ceilingRadiusSq && py < minNearbyRoadY) {
              minNearbyRoadY = py;
            }
          }
        }
        const sArr = scSegGrid.get(k);
        if (sArr) {
          for (let n = 0; n < sArr.length; n++) {
            const { scIdx, j } = sArr[n];
            const pts = shortcuts[scIdx].points;
            const a = pts[j];
            const b = pts[j + 1];
            const abx = b.x - a.x;
            const abz = b.z - a.z;
            const lenSq = abx * abx + abz * abz || 1;
            const segT = THREE.MathUtils.clamp(((wx - a.x) * abx + (wz - a.z) * abz) / lenSq, 0, 1);
            const px = a.x + abx * segT;
            const pz = a.z + abz * segT;
            const py = THREE.MathUtils.lerp(a.y, b.y, segT);
            const dSq = (wx - px) * (wx - px) + (wz - pz) * (wz - pz);
            if (dSq < minScDistSq) {
              minScDistSq = dSq;
              nearestScY = py;
            }
            if (dSq < ceilingRadiusSq && py < minNearbyRoadY) {
              minNearbyRoadY = py;
            }
          }
        }
      }
    }

    const mainDist = minMainDistSq < Infinity ? Math.sqrt(minMainDistSq) : 400;
    const scDist = minScDistSq < Infinity ? Math.sqrt(minScDistSq) : 400;
    const mainEdge = mainDist - barrierHalfWidth;
    const scEdge = scDist - 10.5;
    const useSc = scEdge < mainEdge;
    const edgeClearance = useSc ? scEdge : mainEdge;
    const nearestRoadY = useSc ? nearestScY : nearestMainY;

    const isHarborWater = hasHarborBay && wz < minZ + 380 && wx > minX - 100 && wx < maxX + 180;
    const roadSupportY = isHarborWater ? -6.2 : nearestRoadY - 1.45;

    if (edgeClearance < 26) {
      const clampedY =
        minNearbyRoadY < Infinity && !isHarborWater ? Math.min(roadSupportY, minNearbyRoadY - 1.45) : roadSupportY;
      return { height: clampedY, distToTrack: mainDist };
    }

    const blend = THREE.MathUtils.smoothstep(edgeClearance, 26, 86);
    const ridgeScale =
      isCanyonOrSummit
        ? 1.75
        : trackId === 'silverton_pass'
          ? 1.25
          : trackId === 'camden_coast' || trackId === 'gray_point_bay'
            ? 1.08
            : 0.92;
    const rawHill =
      (Math.sin(wx * 0.0044) * Math.cos(wz * 0.0038) * 19 +
        Math.sin(wx * 0.011 + wz * 0.0072) * 8.5 +
        Math.cos(wx * 0.0022 + wz * 0.0026) * 14 +
        15) *
      ridgeScale;

    const radialDist = Math.hypot(wx - terrainCenterX, wz - terrainCenterZ);
    const outerRadiusLimit = Math.min(terrainSpanW, terrainSpanD) * 0.48;
    const edgeTaper = 1 - THREE.MathUtils.smoothstep(radialDist, maxTrackRad + 720, outerRadiusLimit);
    const targetHill = isHarborWater ? -6.2 : THREE.MathUtils.lerp(-2.5, Math.max(-0.35, rawHill), edgeTaper);
    let finalH = THREE.MathUtils.lerp(roadSupportY, targetHill, blend);
    if (!isHarborWater && minNearbyRoadY < Infinity && edgeClearance < 68) {
      finalH = Math.min(finalH, minNearbyRoadY - 1.45);
    }
    return {
      height: finalH,
      distToTrack: mainDist,
    };
  };

  // --- 1. Environment-Adapted Terrain + Dynamic Harbor Bay ---
  const groundTex = track(createGroundTerrainTexture(maxAnisotropy));
  const groundGeo = track(new THREE.PlaneGeometry(terrainSpanW, terrainSpanD, 248, 248));
  groundGeo.rotateX(-Math.PI / 2);

  const posAttr = groundGeo.attributes.position;
  const colors = new Float32Array(posAttr.count * 3);

  const envTint =
    environment === 'midnight_neon'
      ? { low: '#0D1B33', mid: '#172E52', high: '#274472', skirt: '#091224' }
      : environment === 'overcast_rain'
        ? { low: '#1E2D3D', mid: '#2F4659', high: '#486278', skirt: '#182430' }
        : environment === 'dawn_mist'
          ? { low: '#154738', mid: '#26735B', high: '#4EA382', skirt: '#123A2E' }
          : environment === 'crimson_foundry'
            ? { low: '#3B1821', mid: '#7C2D12', high: '#C2410C', skirt: '#2B1118' }
            : environment === 'canyon_sun'
              ? { low: '#9A3412', mid: '#EA580C', high: '#F59E0B', skirt: '#7C2D12' }
              : environment === 'mediterranean_day'
                ? { low: '#15803D', mid: '#22C55E', high: '#84CC16', skirt: '#166534' }
                : environment === 'noon_clear'
                  ? {
                      low: isCanyonOrSummit ? '#92400E' : '#15803D',
                      mid: isCanyonOrSummit ? '#D97706' : '#22C55E',
                      high: isCanyonOrSummit ? '#FBBF24' : '#84CC16',
                      skirt: isCanyonOrSummit ? '#78350F' : '#166534',
                    }
                  : {
                      low: isCanyonOrSummit ? '#7C2D12' : isForestTrack ? '#166534' : '#2D3A5E',
                      mid: isCanyonOrSummit ? '#C2410C' : isForestTrack ? '#22C55E' : '#6D4C6E',
                      high: isCanyonOrSummit ? '#F59E0B' : isForestTrack ? '#84CC16' : '#C26D4A',
                      skirt: isCanyonOrSummit ? '#5C220E' : '#242E4C',
                    };

  const lowColor = new THREE.Color(envTint.low);
  const midColor = new THREE.Color(envTint.mid);
  const highColor = new THREE.Color(envTint.high);
  const tempCol = new THREE.Color();

  for (let i = 0; i < posAttr.count; i++) {
    const wx = posAttr.getX(i) + terrainCenterX;
    const wz = posAttr.getZ(i) + terrainCenterZ;
    const tInfo = sampleTerrainInfo(wx, wz);
    posAttr.setY(i, tInfo.height);

    const hNorm = THREE.MathUtils.clamp((tInfo.height + 2) / 42, 0, 1);
    if (hNorm < 0.45) {
      tempCol.copy(lowColor).lerp(midColor, hNorm / 0.45);
    } else {
      tempCol.copy(midColor).lerp(highColor, (hNorm - 0.45) / 0.55);
    }
    colors[i * 3] = tempCol.r;
    colors[i * 3 + 1] = tempCol.g;
    colors[i * 3 + 2] = tempCol.b;
  }
  groundGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  groundGeo.computeVertexNormals();

  const groundMat = track(
    new THREE.MeshStandardMaterial({
      map: groundTex,
      vertexColors: true,
      roughness: 0.94,
      metalness: 0.03,
    }),
  );
  const groundMesh = new THREE.Mesh(groundGeo, groundMat);
  groundMesh.position.set(terrainCenterX, 0, terrainCenterZ);
  groundMesh.receiveShadow = true;
  group.add(groundMesh);

  const skirtGeo = track(new THREE.PlaneGeometry(22000, 22000));
  skirtGeo.rotateX(-Math.PI / 2);
  const skirtMat = track(new THREE.MeshStandardMaterial({ color: envTint.skirt, roughness: 0.96 }));
  const skirtMesh = new THREE.Mesh(skirtGeo, skirtMat);
  const minAllTrackY = shortcuts.reduce(
    (acc, sc) => Math.min(acc, sc.points.reduce((m, p) => Math.min(m, p.y), acc)),
    minTrackY,
  );
  skirtMesh.position.set(terrainCenterX, Math.min(-6.5, minAllTrackY - 4.0), terrainCenterZ);
  group.add(skirtMesh);

  if (hasHarborBay) {
    const waterGeo = track(new THREE.PlaneGeometry(7600, 3800));
    waterGeo.rotateX(-Math.PI / 2);
    const waterMat = track(
      new THREE.MeshStandardMaterial({
        color:
          environment === 'midnight_neon'
            ? '#083358'
            : environment === 'mediterranean_day'
              ? '#06B6D4'
              : environment === 'noon_clear'
                ? '#0EA5E9'
                : '#0284C7',
        roughness: 0.08,
        metalness: 0.85,
      }),
    );
    const water = new THREE.Mesh(waterGeo, waterMat);
    water.position.set(waterCenterX, -2.8, waterCenterZ - 350);
    group.add(water);
  }

  // --- 2. 4-Lane Banked Highway Ribbon + Curbs + Jersey Barriers ---
  const roadVerts: number[] = [];
  const roadUvs: number[] = [];
  const roadIndices: number[] = [];

  const curbVerts: number[] = [];
  const curbUvs: number[] = [];
  const curbIndices: number[] = [];

  const barrierVerts: number[] = [];
  const barrierNormals: number[] = [];
  const barrierUvs: number[] = [];
  const barrierIndices: number[] = [];

  const capVerts: number[] = [];
  const capIndices: number[] = [];

  const deckVerts: number[] = [];
  const deckIndices: number[] = [];

  const isWet = environment === 'overcast_rain' || environment === 'midnight_neon';
  const asphaltVariant: AsphaltVariant =
    trackId === 'hwy99_speedway'
      ? 'interstate'
      : trackId === 'rosewood_canyon' || trackId === 'blackridge_summit'
        ? 'canyon'
        : trackId === 'downtown_labyrinth'
          ? 'city_wet'
          : trackId === 'silverton_pass'
            ? 'industrial'
            : 'standard';
  const roadTex = track(createAsphaltTexture(maxAnisotropy, asphaltVariant));
  const roadNormalTex = track(createAsphaltNormalTexture(maxAnisotropy));
  const roadRoughTex = track(
    isWet ? createWetAsphaltRoughnessTexture(maxAnisotropy) : createAsphaltRoughnessTexture(maxAnisotropy),
  );
  const uvStep = totalLength / SAMPLE_COUNT / 14;
  const railVerts: number[] = [];
  const railIndices: number[] = [];

  for (let i = 0; i <= SAMPLE_COUNT; i++) {
    const sIdx = i % SAMPLE_COUNT;
    const s = samples[sIdx];
    const vCoord = i * uvStep;
    const bankSlope = Math.sin(s.bankAngle);

    const yRoadL = s.point.y + 0.04 - roadHalfWidth * bankSlope;
    const yRoadR = s.point.y + 0.04 + roadHalfWidth * bankSlope;
    const yCurbOutL = s.point.y + 0.048 - barrierHalfWidth * bankSlope;
    const yCurbOutR = s.point.y + 0.048 + barrierHalfWidth * bankSlope;

    const lx = s.point.x - s.right.x * roadHalfWidth;
    const lz = s.point.z - s.right.z * roadHalfWidth;
    const rx = s.point.x + s.right.x * roadHalfWidth;
    const rz = s.point.z + s.right.z * roadHalfWidth;

    roadVerts.push(lx, yRoadL, lz, rx, yRoadR, rz);
    roadUvs.push(0, vCoord, 1, vCoord);

    if (i < SAMPLE_COUNT) {
      const base = i * 2;
      roadIndices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
    }

    const clOutX = s.point.x - s.right.x * barrierHalfWidth;
    const clOutZ = s.point.z - s.right.z * barrierHalfWidth;
    const crOutX = s.point.x + s.right.x * barrierHalfWidth;
    const crOutZ = s.point.z + s.right.z * barrierHalfWidth;

    curbVerts.push(
      clOutX, yCurbOutL, clOutZ,
      lx, yRoadL + 0.008, lz,
      rx, yRoadR + 0.008, rz,
      crOutX, yCurbOutR, crOutZ,
    );
    curbUvs.push(0, vCoord * 2, 1, vCoord * 2, 0, vCoord * 2, 1, vCoord * 2);

    const nextIdx = (i + 1) % SAMPLE_COUNT;
    const skipLeftBarrier = leftBarrierCutout[sIdx] === 1 && leftBarrierCutout[nextIdx] === 1;
    const skipRightBarrier = rightBarrierCutout[sIdx] === 1 && rightBarrierCutout[nextIdx] === 1;

    if (i < SAMPLE_COUNT) {
      const cBase = i * 4;
      if (!skipLeftBarrier) {
        curbIndices.push(cBase, cBase + 1, cBase + 4, cBase + 1, cBase + 5, cBase + 4);
      }
      if (!skipRightBarrier) {
        curbIndices.push(cBase + 2, cBase + 3, cBase + 6, cBase + 3, cBase + 7, cBase + 6);
      }
    }

    const wallHL = yCurbOutL + 1.35;
    const wallHR = yCurbOutR + 1.35;
    const wallBotL = yCurbOutL - 1.8;
    const wallBotR = yCurbOutR - 1.8;

    barrierVerts.push(
      clOutX, wallBotL, clOutZ,
      clOutX, wallHL, clOutZ,
      crOutX, wallBotR, crOutZ,
      crOutX, wallHR, crOutZ,
    );
    barrierNormals.push(
      s.right.x, 0, s.right.z,
      s.right.x, 0, s.right.z,
      -s.right.x, 0, -s.right.z,
      -s.right.x, 0, -s.right.z,
    );
    barrierUvs.push(vCoord * 1.5, 0, vCoord * 1.5, 1, vCoord * 1.5, 0, vCoord * 1.5, 1);

    if (i < SAMPLE_COUNT) {
      const bBase = i * 4;
      if (!skipLeftBarrier) {
        barrierIndices.push(bBase, bBase + 1, bBase + 4, bBase + 1, bBase + 5, bBase + 4);
      }
      if (!skipRightBarrier) {
        barrierIndices.push(bBase + 2, bBase + 6, bBase + 3, bBase + 3, bBase + 6, bBase + 7);
      }
    }

    const capW = barrierHalfWidth + 0.65;
    const capLX = s.point.x - s.right.x * capW;
    const capLZ = s.point.z - s.right.z * capW;
    const capRX = s.point.x + s.right.x * capW;
    const capRZ = s.point.z + s.right.z * capW;

    capVerts.push(
      capLX, wallHL, capLZ,
      clOutX, wallHL, clOutZ,
      crOutX, wallHR, crOutZ,
      capRX, wallHR, capRZ,
    );
    if (i < SAMPLE_COUNT) {
      const kBase = i * 4;
      if (!skipLeftBarrier) {
        capIndices.push(kBase, kBase + 1, kBase + 4, kBase + 1, kBase + 5, kBase + 4);
      }
      if (!skipRightBarrier) {
        capIndices.push(kBase + 2, kBase + 3, kBase + 6, kBase + 3, kBase + 7, kBase + 6);
      }
    }

    const deckBotL = wallBotL - 2.15;
    const deckBotR = wallBotR - 2.15;
    const deckOuter = barrierHalfWidth + 2.4;
    const dLX = s.point.x - s.right.x * deckOuter;
    const dLZ = s.point.z - s.right.z * deckOuter;
    const dRX = s.point.x + s.right.x * deckOuter;
    const dRZ = s.point.z + s.right.z * deckOuter;

    deckVerts.push(
      capLX, wallHL, capLZ,
      dLX, deckBotL, dLZ,
      capRX, wallHR, capRZ,
      dRX, deckBotR, dRZ,
    );
    if (i < SAMPLE_COUNT) {
      const dBase = i * 4;
      if (!skipLeftBarrier) {
        deckIndices.push(dBase, dBase + 4, dBase + 1, dBase + 1, dBase + 4, dBase + 5);
      }
      if (!skipRightBarrier) {
        deckIndices.push(dBase + 2, dBase + 3, dBase + 6, dBase + 3, dBase + 7, dBase + 6);
      }
    }

    // Continuous heavy metallic W-Beam steel guardrail + elevated top parapet rail above concrete barrier
    const railInnerX_L = s.point.x - s.right.x * (barrierHalfWidth + 0.12);
    const railInnerZ_L = s.point.z - s.right.z * (barrierHalfWidth + 0.12);
    const railInnerX_R = s.point.x + s.right.x * (barrierHalfWidth + 0.12);
    const railInnerZ_R = s.point.z + s.right.z * (barrierHalfWidth + 0.12);
    const isBridgeSpan = s.point.y > 3.5 || samples[nextIdx].point.y > 3.5;
    const upperRailOffset = isBridgeSpan ? 0.92 : 0.44;
    railVerts.push(
      railInnerX_L, wallHL + 0.12, railInnerZ_L,
      railInnerX_L, wallHL + upperRailOffset, railInnerZ_L,
      railInnerX_R, wallHL + 0.12, railInnerZ_R,
      railInnerX_R, wallHL + upperRailOffset, railInnerZ_R,
    );
    if (i < SAMPLE_COUNT) {
      const inTun = isInsideAnyTunnel(sIdx, 0);
      const rBase = i * 4;
      if (!skipLeftBarrier && !inTun) {
        railIndices.push(rBase, rBase + 1, rBase + 4, rBase + 1, rBase + 5, rBase + 4);
      }
      if (!skipRightBarrier && !inTun) {
        railIndices.push(rBase + 2, rBase + 6, rBase + 3, rBase + 3, rBase + 6, rBase + 7);
      }
    }
  }

  const roadGeo = track(new THREE.BufferGeometry());
  roadGeo.setAttribute('position', new THREE.Float32BufferAttribute(roadVerts, 3));
  roadGeo.setAttribute('uv', new THREE.Float32BufferAttribute(roadUvs, 2));
  roadGeo.setIndex(roadIndices);
  roadGeo.computeVertexNormals();
  roadGeo.computeBoundingSphere();
  const roadMat = track(
    new THREE.MeshStandardMaterial({
      map: roadTex,
      normalMap: roadNormalTex,
      normalScale: new THREE.Vector2(isWet ? 0.24 : 0.32, isWet ? 0.24 : 0.32),
      roughnessMap: roadRoughTex,
      roughness: environment === 'overcast_rain' ? 0.34 : environment === 'midnight_neon' ? 0.38 : 0.64,
      metalness: environment === 'overcast_rain' ? 0.28 : environment === 'midnight_neon' ? 0.24 : 0.16,
      envMapIntensity: isWet ? 1.28 : 1.02,
    }),
  );
  const roadMesh = new THREE.Mesh(roadGeo, roadMat);
  roadMesh.receiveShadow = true;
  group.add(roadMesh);

  const curbTex = track(createCurbTexture(maxAnisotropy));
  const curbGeo = track(new THREE.BufferGeometry());
  curbGeo.setAttribute('position', new THREE.Float32BufferAttribute(curbVerts, 3));
  curbGeo.setAttribute('uv', new THREE.Float32BufferAttribute(curbUvs, 2));
  curbGeo.setIndex(curbIndices);
  curbGeo.computeVertexNormals();
  curbGeo.computeBoundingSphere();
  const curbMat = track(
    new THREE.MeshStandardMaterial({ map: curbTex, color: '#F8FAFC', roughness: 0.64, metalness: 0.14 }),
  );
  const curbMesh = new THREE.Mesh(curbGeo, curbMat);
  curbMesh.receiveShadow = true;
  group.add(curbMesh);

  const barrierGeo = track(new THREE.BufferGeometry());
  barrierGeo.setAttribute('position', new THREE.Float32BufferAttribute(barrierVerts, 3));
  barrierGeo.setAttribute('normal', new THREE.Float32BufferAttribute(barrierNormals, 3));
  barrierGeo.setAttribute('uv', new THREE.Float32BufferAttribute(barrierUvs, 2));
  barrierGeo.setIndex(barrierIndices);
  barrierGeo.computeBoundingSphere();
  const barrierMat = track(
    new THREE.MeshStandardMaterial({
      map: barrierTex,
      roughness: 0.68,
      metalness: 0.22,
      side: THREE.DoubleSide,
    }),
  );
  const barrierMesh = new THREE.Mesh(barrierGeo, barrierMat);
  barrierMesh.receiveShadow = true;
  group.add(barrierMesh);

  const capGeo = track(new THREE.BufferGeometry());
  capGeo.setAttribute('position', new THREE.Float32BufferAttribute(capVerts, 3));
  capGeo.setIndex(capIndices);
  capGeo.computeVertexNormals();
  capGeo.computeBoundingSphere();
  group.add(new THREE.Mesh(capGeo, concreteStructMat));

  const deckGeo = track(new THREE.BufferGeometry());
  deckGeo.setAttribute('position', new THREE.Float32BufferAttribute(deckVerts, 3));
  deckGeo.setIndex(deckIndices);
  deckGeo.computeVertexNormals();
  deckGeo.computeBoundingSphere();
  group.add(new THREE.Mesh(deckGeo, concreteStructMat));

  const railGeo = track(new THREE.BufferGeometry());
  railGeo.setAttribute('position', new THREE.Float32BufferAttribute(railVerts, 3));
  railGeo.setIndex(railIndices);
  railGeo.computeVertexNormals();
  railGeo.computeBoundingSphere();
  const railMat = track(
    new THREE.MeshStandardMaterial({ color: '#94A3B8', metalness: 0.85, roughness: 0.25, side: THREE.DoubleSide }),
  );
  group.add(new THREE.Mesh(railGeo, railMat));

  // Textured Outer Shoulder / Verge Embankment + Concrete Retaining Skirts sealing ground transitions
  const vergeVerts: number[] = [];
  const vergeUvs: number[] = [];
  const vergeIndices: number[] = [];
  const skirtVerts: number[] = [];
  const skirtIndices: number[] = [];
  for (let i = 0; i <= SAMPLE_COUNT; i++) {
    const sIdx = i % SAMPLE_COUNT;
    const s = samples[sIdx];
    const bankSlope = Math.sin(s.bankAngle);
    const vCoord = i * uvStep * 0.6;
    const innerEdge = barrierHalfWidth + 1.8;
    const outerEdge = barrierHalfWidth + 22.0;

    const inLX = s.point.x - s.right.x * innerEdge;
    const inLZ = s.point.z - s.right.z * innerEdge;
    const outLX = s.point.x - s.right.x * outerEdge;
    const outLZ = s.point.z - s.right.z * outerEdge;
    const inLY = s.point.y - 0.16 - barrierHalfWidth * bankSlope;
    const groundLY = sampleTerrainInfo(inLX, inLZ).height - 2.2;
    const outLY = Math.min(inLY - 0.55, sampleTerrainInfo(outLX, outLZ).height - 0.45);

    const inRX = s.point.x + s.right.x * innerEdge;
    const inRZ = s.point.z + s.right.z * innerEdge;
    const outRX = s.point.x + s.right.x * outerEdge;
    const outRZ = s.point.z + s.right.z * outerEdge;
    const inRY = s.point.y - 0.16 + barrierHalfWidth * bankSlope;
    const groundRY = sampleTerrainInfo(inRX, inRZ).height - 2.2;
    const outRY = Math.min(inRY - 0.55, sampleTerrainInfo(outRX, outRZ).height - 0.45);

    vergeVerts.push(inLX, inLY, inLZ, outLX, outLY, outLZ, inRX, inRY, inRZ, outRX, outRY, outRZ);
    vergeUvs.push(0, vCoord, 1, vCoord, 0, vCoord, 1, vCoord);
    skirtVerts.push(
      inLX, inLY, inLZ,
      inLX, Math.min(inLY - 1.2, groundLY), inLZ,
      inRX, inRY, inRZ,
      inRX, Math.min(inRY - 1.2, groundRY), inRZ,
    );

    if (i < SAMPLE_COUNT) {
      const nextIdx = (i + 1) % SAMPLE_COUNT;
      const skipL = leftBarrierCutout[sIdx] === 1 || leftBarrierCutout[nextIdx] === 1;
      const skipR = rightBarrierCutout[sIdx] === 1 || rightBarrierCutout[nextIdx] === 1;
      const isElevatedSpan = s.point.y > 4.2 || samples[nextIdx].point.y > 4.2;

      const sNext = samples[nextIdx];
      const bankNext = Math.sin(sNext.bankAngle);
      const inLXn = sNext.point.x - sNext.right.x * innerEdge;
      const inLZn = sNext.point.z - sNext.right.z * innerEdge;
      const outLXn = sNext.point.x - sNext.right.x * outerEdge;
      const outLZn = sNext.point.z - sNext.right.z * outerEdge;
      const inRXn = sNext.point.x + sNext.right.x * innerEdge;
      const inRZn = sNext.point.z + sNext.right.z * innerEdge;
      const outRXn = sNext.point.x + sNext.right.x * outerEdge;
      const outRZn = sNext.point.z + sNext.right.z * outerEdge;
      const outLYn = Math.min(
        sNext.point.y - 0.16 - barrierHalfWidth * bankNext - 0.55,
        sampleTerrainInfo(outLXn, outLZn).height - 0.45,
      );
      const outRYn = Math.min(
        sNext.point.y - 0.16 + barrierHalfWidth * bankNext - 0.55,
        sampleTerrainInfo(outRXn, outRZn).height - 0.45,
      );

      // Guard against inner-bend foldback where outer edge reverses behind previous ring
      const lOutFwd = (outLXn - outLX) * s.tangent.x + (outLZn - outLZ) * s.tangent.z;
      const rOutFwd = (outRXn - outRX) * s.tangent.x + (outRZn - outRZ) * s.tangent.z;

      const checkVergeSpan = (
        ax0: number,
        az0: number,
        ax1: number,
        az1: number,
        bx0: number,
        bz0: number,
        bx1: number,
        bz1: number,
      ): boolean => {
        const ts = [0.25, 0.55, 0.85, 1.0];
        for (let ti = 0; ti < ts.length; ti++) {
          const t = ts[ti];
          const pxA = THREE.MathUtils.lerp(ax0, ax1, t);
          const pzA = THREE.MathUtils.lerp(az0, az1, t);
          const pxB = THREE.MathUtils.lerp(bx0, bx1, t);
          const pzB = THREE.MathUtils.lerp(bz0, bz1, t);
          if (!isClearOfShortcuts(pxA, pzA, 11.0) || !isClearOfShortcuts(pxB, pzB, 11.0)) return false;
          for (let oi = 0; oi < SAMPLE_COUNT; oi += 2) {
            const dIdx = Math.min(Math.abs(oi - sIdx), SAMPLE_COUNT - Math.abs(oi - sIdx));
            if (dIdx < 3) continue;
            const os = samples[oi];
            if (Math.abs(os.point.y - s.point.y) < 16) {
              const clearRad = barrierHalfWidth + (dIdx < 16 ? 1.5 : 10.5);
              if (
                Math.hypot(pxA - os.point.x, pzA - os.point.z) < clearRad ||
                Math.hypot(pxB - os.point.x, pzB - os.point.z) < clearRad
              ) {
                return false;
              }
            }
          }
        }
        return true;
      };

      const vergeClearL =
        !skipL &&
        !isElevatedSpan &&
        lOutFwd > 0.2 &&
        Number.isFinite(outLYn) &&
        checkVergeSpan(inLX, inLZ, outLX, outLZ, inLXn, inLZn, outLXn, outLZn);
      const vergeClearR =
        !skipR &&
        !isElevatedSpan &&
        rOutFwd > 0.2 &&
        Number.isFinite(outRYn) &&
        checkVergeSpan(inRX, inRZ, outRX, outRZ, inRXn, inRZn, outRXn, outRZn);

      const inWaterL = hasHarborBay && outLZ < minZ + 380 && outLX > minX - 100 && outLX < maxX + 180;
      const inWaterR = hasHarborBay && outRZ < minZ + 380 && outRX > minX - 100 && outRX < maxX + 180;
      const vb = i * 4;
      if (vergeClearL && !inWaterL) {
        vergeIndices.push(vb, vb + 4, vb + 1, vb + 1, vb + 4, vb + 5);
      } else if (!skipL && !isElevatedSpan && !inWaterL) {
        skirtIndices.push(vb, vb + 4, vb + 1, vb + 1, vb + 4, vb + 5);
      }
      if (vergeClearR && !inWaterR) {
        vergeIndices.push(vb + 2, vb + 3, vb + 6, vb + 3, vb + 7, vb + 6);
      } else if (!skipR && !isElevatedSpan && !inWaterR) {
        skirtIndices.push(vb + 2, vb + 3, vb + 6, vb + 3, vb + 7, vb + 6);
      }
    }
  }
  if (vergeIndices.length > 0) {
    const vergeGeo = track(new THREE.BufferGeometry());
    vergeGeo.setAttribute('position', new THREE.Float32BufferAttribute(vergeVerts, 3));
    vergeGeo.setAttribute('uv', new THREE.Float32BufferAttribute(vergeUvs, 2));
    vergeGeo.setIndex(vergeIndices);
    vergeGeo.computeVertexNormals();
    vergeGeo.computeBoundingSphere();
    const vergeMat = track(
      new THREE.MeshStandardMaterial({
        map: groundTex,
        color: lowColor.clone().lerp(midColor, 0.45),
        roughness: 0.94,
        metalness: 0.04,
        side: THREE.DoubleSide,
      }),
    );
    const vergeMesh = new THREE.Mesh(vergeGeo, vergeMat);
    vergeMesh.receiveShadow = true;
    group.add(vergeMesh);
  }
  if (skirtIndices.length > 0) {
    const skirtGeo = track(new THREE.BufferGeometry());
    skirtGeo.setAttribute('position', new THREE.Float32BufferAttribute(skirtVerts, 3));
    skirtGeo.setIndex(skirtIndices);
    skirtGeo.computeVertexNormals();
    skirtGeo.computeBoundingSphere();
    group.add(new THREE.Mesh(skirtGeo, concreteStructMat));
  }

  // Reflective Highway Cat-Eye Studs (Amber Centerline + Crisp White/Cyan Lane-Edge Studs)
  const studCount = Math.floor(SAMPLE_COUNT / 4);
  const studGeo = track(new THREE.BoxGeometry(0.22, 0.06, 0.35));
  const studMat = track(
    new THREE.MeshStandardMaterial({
      color: '#FDE68A',
      emissive: new THREE.Color('#F59E0B'),
      emissiveIntensity: environment === 'midnight_neon' ? 3.2 : 2.0,
    }),
  );
  const edgeStudMat = track(
    new THREE.MeshStandardMaterial({
      color: '#E0F2FE',
      emissive: new THREE.Color(environment === 'midnight_neon' ? '#38BDF8' : '#E2E8F0'),
      emissiveIntensity: environment === 'midnight_neon' ? 2.8 : 1.4,
    }),
  );
  const studsInst = new THREE.InstancedMesh(studGeo, studMat, studCount * 2);
  const edgeStudsInst = new THREE.InstancedMesh(studGeo, edgeStudMat, studCount * 2);
  const edgeStudLat = roadHalfWidth * 0.88;
  for (let i = 0; i < studCount; i++) {
    const s = samples[(i * 4) % SAMPLE_COUNT];
    const yaw = Math.atan2(-s.tangent.x, -s.tangent.z);
    const bankSlope = Math.sin(s.bankAngle);
    [-0.35, 0.35].forEach((lat, sideIdx) => {
      dummy.position.set(
        s.point.x + s.right.x * lat,
        s.point.y + 0.06 + lat * bankSlope,
        s.point.z + s.right.z * lat,
      );
      dummy.rotation.set(s.slopePitch, yaw, s.bankAngle, 'YXZ');
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      studsInst.setMatrixAt(i * 2 + sideIdx, dummy.matrix);
    });
    [-edgeStudLat, edgeStudLat].forEach((lat, sideIdx) => {
      dummy.position.set(
        s.point.x + s.right.x * lat,
        s.point.y + 0.056 + lat * bankSlope,
        s.point.z + s.right.z * lat,
      );
      dummy.rotation.set(s.slopePitch, yaw, s.bankAngle, 'YXZ');
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      edgeStudsInst.setMatrixAt(i * 2 + sideIdx, dummy.matrix);
    });
  }
  studsInst.instanceMatrix.needsUpdate = true;
  studsInst.computeBoundingSphere();
  edgeStudsInst.instanceMatrix.needsUpdate = true;
  edgeStudsInst.computeBoundingSphere();
  group.add(studsInst, edgeStudsInst);

  // Outer Concrete Barrier Guardrail Posts & Reflective Border Markers (every 2 samples for dense trackside boundaries)
  const postItems: { x: number; y: number; z: number; yaw: number; elevated: boolean }[] = [];
  for (let i = 0; i < SAMPLE_COUNT; i += 2) {
    if (isInsideAnyTunnel(i, 1)) continue;
    const s = samples[i];
    const yaw = Math.atan2(-s.tangent.x, -s.tangent.z);
    const bankSlope = Math.sin(s.bankAngle);
    const elevated = s.point.y > 3.5;
    if (leftBarrierCutout[i] === 0 && !isNearShortcutPortal(i, 7)) {
      postItems.push({
        x: s.point.x - s.right.x * (barrierHalfWidth + 0.32),
        y: s.point.y + 1.35 - barrierHalfWidth * bankSlope,
        z: s.point.z - s.right.z * (barrierHalfWidth + 0.32),
        yaw,
        elevated,
      });
    }
    if (rightBarrierCutout[i] === 0 && !isNearShortcutPortal(i, 7)) {
      postItems.push({
        x: s.point.x + s.right.x * (barrierHalfWidth + 0.32),
        y: s.point.y + 1.35 + barrierHalfWidth * bankSlope,
        z: s.point.z + s.right.z * (barrierHalfWidth + 0.32),
        yaw,
        elevated,
      });
    }
  }
  if (postItems.length > 0) {
    const grPostGeo = track(new THREE.BoxGeometry(0.18, 0.92, 0.26));
    const grReflGeo = track(new THREE.BoxGeometry(0.24, 0.16, 0.3));
    const grPostMat = track(new THREE.MeshStandardMaterial({ color: '#475569', metalness: 0.72, roughness: 0.34 }));
    const grReflMat = track(
      new THREE.MeshStandardMaterial({
        color: '#FBBF24',
        emissive: new THREE.Color('#F59E0B'),
        emissiveIntensity: environment === 'midnight_neon' ? 3.4 : 2.1,
      }),
    );
    const grPosts = new THREE.InstancedMesh(grPostGeo, grPostMat, postItems.length);
    const grRefls = new THREE.InstancedMesh(grReflGeo, grReflMat, postItems.length);
    postItems.forEach((pi, idx) => {
      const hScale = pi.elevated ? 1.0 : 0.56;
      dummy.position.set(pi.x, pi.y + 0.44 * hScale, pi.z);
      dummy.rotation.set(0, pi.yaw, 0);
      dummy.scale.set(1, hScale, 1);
      dummy.updateMatrix();
      grPosts.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(pi.x, pi.y + (pi.elevated ? 0.92 : 0.48), pi.z);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      grRefls.setMatrixAt(idx, dummy.matrix);
    });
    grPosts.instanceMatrix.needsUpdate = true;
    grRefls.instanceMatrix.needsUpdate = true;
    grPosts.computeBoundingSphere();
    grRefls.computeBoundingSphere();
    group.add(grPosts, grRefls);
  }

  // (Spatial & Shortcut Clearance Helpers moved above sampleTerrainInfo)

  // Viaduct Support Columns, Footings, Box-Girder Bridge Soffit & Cross-Girder Caps
  const soffitVerts: number[] = [];
  const soffitIndices: number[] = [];
  for (let i = 0; i <= SAMPLE_COUNT; i++) {
    const s = samples[i % SAMPLE_COUNT];
    const bankSlope = Math.sin(s.bankAngle);
    const outW = barrierHalfWidth + 2.4;
    const boxW = roadHalfWidth * 0.72;
    const soffitY = s.point.y - 2.35;
    const sideDropY = s.point.y - 1.55;
    soffitVerts.push(
      s.point.x - s.right.x * outW, sideDropY - outW * bankSlope, s.point.z - s.right.z * outW,
      s.point.x - s.right.x * boxW, soffitY - boxW * bankSlope, s.point.z - s.right.z * boxW,
      s.point.x + s.right.x * boxW, soffitY + boxW * bankSlope, s.point.z + s.right.z * boxW,
      s.point.x + s.right.x * outW, sideDropY + outW * bankSlope, s.point.z + s.right.z * outW,
    );
    if (i < SAMPLE_COUNT) {
      const nextIdx = (i + 1) % SAMPLE_COUNT;
      if (s.point.y > 0.55 || samples[nextIdx].point.y > 0.55) {
        const sb = i * 4;
        soffitIndices.push(
          sb, sb + 1, sb + 4, sb + 1, sb + 5, sb + 4,
          sb + 1, sb + 2, sb + 5, sb + 2, sb + 6, sb + 5,
          sb + 2, sb + 3, sb + 6, sb + 3, sb + 7, sb + 6,
        );
      }
    }
  }
  if (soffitIndices.length > 0) {
    const soffitGeo = track(new THREE.BufferGeometry());
    soffitGeo.setAttribute('position', new THREE.Float32BufferAttribute(soffitVerts, 3));
    soffitGeo.setIndex(soffitIndices);
    soffitGeo.computeVertexNormals();
    soffitGeo.computeBoundingSphere();
    group.add(new THREE.Mesh(soffitGeo, concreteStructMat));
  }

  const pierGeo = track(new THREE.BoxGeometry(3.2, 1, 3.2));
  const pierFootingGeo = track(new THREE.BoxGeometry(4.8, 1.8, 4.8));
  const pierCapGeo = track(new THREE.BoxGeometry(roadHalfWidth * 1.9, 1.5, 3.0));
  const straddleSpanHalf = barrierHalfWidth + 13.5;
  const straddleCapGeo = track(new THREE.BoxGeometry(straddleSpanHalf * 2 + 3.6, 1.65, 3.4));
  const standardPierSamples: TrackSample[] = [];
  const straddlePierSamples: TrackSample[] = [];

  for (let idx = 0; idx < SAMPLE_COUNT; idx++) {
    if (idx % 14 !== 0) continue;
    const s = samples[idx];
    const inBayPierSpan = hasHarborBay && s.point.z < minZ + 380 && s.point.x > minX - 100 && s.point.x < maxX + 180;
    if (s.point.y <= (inBayPierSpan ? 0.6 : 2.8)) continue;
    if (!isClearOfShortcuts(s.point.x, s.point.z, roadHalfWidth + 6.5)) continue;

    let hasLowerUnderneath = false;
    for (let oi = 0; oi < SAMPLE_COUNT; oi += 2) {
      if (idxDist(idx, oi) < 16) continue;
      const os = samples[oi];
      if (
        os.point.y < s.point.y - 2.0 &&
        Math.hypot(s.point.x - os.point.x, s.point.z - os.point.z) < barrierHalfWidth * 2 + 8.5
      ) {
        hasLowerUnderneath = true;
        break;
      }
    }

    if (!hasLowerUnderneath) {
      const pLx = s.point.x - s.right.x * (roadHalfWidth * 0.92);
      const pLz = s.point.z - s.right.z * (roadHalfWidth * 0.92);
      const pRx = s.point.x + s.right.x * (roadHalfWidth * 0.92);
      const pRz = s.point.z + s.right.z * (roadHalfWidth * 0.92);
      let colsClear = isClearOfShortcuts(pLx, pLz, 6.5) && isClearOfShortcuts(pRx, pRz, 6.5);
      if (colsClear) {
        for (let oi = 0; oi < SAMPLE_COUNT; oi += 2) {
          if (idxDist(idx, oi) < 14) continue;
          const os = samples[oi];
          if (Math.abs(os.point.y - s.point.y) >= 38) continue;
          if (
            Math.hypot(pLx - os.point.x, pLz - os.point.z) < barrierHalfWidth + 4.5 ||
            Math.hypot(pRx - os.point.x, pRz - os.point.z) < barrierHalfWidth + 4.5
          ) {
            colsClear = false;
            break;
          }
        }
      }
      if (colsClear) standardPierSamples.push(s);
    } else {
      // Check if wide straddle portal legs clear ALL crossing/parallel roadways & shortcuts cleanly
      const lx = s.point.x - s.right.x * straddleSpanHalf;
      const lz = s.point.z - s.right.z * straddleSpanHalf;
      const rx = s.point.x + s.right.x * straddleSpanHalf;
      const rz = s.point.z + s.right.z * straddleSpanHalf;
      let legsClear = isClearOfShortcuts(lx, lz, 7.0) && isClearOfShortcuts(rx, rz, 7.0);
      if (legsClear) {
        for (let oi = 0; oi < SAMPLE_COUNT; oi += 2) {
          if (idxDist(idx, oi) < 14) continue;
          const os = samples[oi];
          if (Math.abs(os.point.y - s.point.y) >= 38) continue;
          if (
            Math.hypot(lx - os.point.x, lz - os.point.z) < barrierHalfWidth + 4.5 ||
            Math.hypot(rx - os.point.x, rz - os.point.z) < barrierHalfWidth + 4.5
          ) {
            legsClear = false;
            break;
          }
        }
      }
      if (legsClear) straddlePierSamples.push(s);
    }
  }

  if (standardPierSamples.length > 0) {
    const piers = new THREE.InstancedMesh(pierGeo, concreteStructMat, standardPierSamples.length * 2);
    const pierFootings = new THREE.InstancedMesh(pierFootingGeo, concreteStructMat, standardPierSamples.length * 2);
    const pierCaps = new THREE.InstancedMesh(pierCapGeo, steelMat, standardPierSamples.length);
    let pIdx = 0;
    let fIdx = 0;
    standardPierSamples.forEach((s, ci) => {
      const yaw = Math.atan2(-s.tangent.x, -s.tangent.z);
      [-roadHalfWidth * 0.92, roadHalfWidth * 0.92].forEach((lat) => {
        const colX = s.point.x + s.right.x * lat;
        const colZ = s.point.z + s.right.z * lat;
        const groundY = sampleTerrainInfo(colX, colZ).height;
        const colTop = s.point.y - Math.abs(roadHalfWidth * Math.sin(s.bankAngle)) - 1.55;
        const colBot = Math.min(groundY - 2.4, hasHarborBay ? -7.2 : -3.5);
        const colH = Math.max(4, colTop - colBot);
        addObstacle(colX, colBot, colZ, 1.85, colH, 'pillar');
        dummy.position.set(colX, colBot + colH * 0.5, colZ);
        dummy.rotation.set(0, yaw, 0);
        dummy.scale.set(1, colH, 1);
        dummy.updateMatrix();
        piers.setMatrixAt(pIdx++, dummy.matrix);

        dummy.position.set(colX, groundY + 0.1, colZ);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        pierFootings.setMatrixAt(fIdx++, dummy.matrix);
      });
      dummy.position.set(s.point.x, s.point.y - 1.5, s.point.z);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      pierCaps.setMatrixAt(ci, dummy.matrix);
    });
    piers.instanceMatrix.needsUpdate = true;
    piers.computeBoundingSphere();
    pierFootings.instanceMatrix.needsUpdate = true;
    pierFootings.computeBoundingSphere();
    pierCaps.instanceMatrix.needsUpdate = true;
    pierCaps.computeBoundingSphere();
    group.add(piers, pierFootings, pierCaps);
  }

  if (straddlePierSamples.length > 0) {
    const sPiers = new THREE.InstancedMesh(pierGeo, concreteStructMat, straddlePierSamples.length * 2);
    const sFootings = new THREE.InstancedMesh(pierFootingGeo, concreteStructMat, straddlePierSamples.length * 2);
    const sCaps = new THREE.InstancedMesh(straddleCapGeo, steelMat, straddlePierSamples.length);
    let spIdx = 0;
    let sfIdx = 0;
    straddlePierSamples.forEach((s, ci) => {
      const yaw = Math.atan2(-s.tangent.x, -s.tangent.z);
      [-straddleSpanHalf, straddleSpanHalf].forEach((lat) => {
        const colX = s.point.x + s.right.x * lat;
        const colZ = s.point.z + s.right.z * lat;
        const groundY = sampleTerrainInfo(colX, colZ).height;
        const colTop = s.point.y - Math.abs(roadHalfWidth * Math.sin(s.bankAngle)) - 1.55;
        const colBot = Math.min(groundY - 2.2, -3.5);
        const colH = Math.max(4, colTop - colBot);
        addObstacle(colX, colBot, colZ, 1.85, colH, 'pillar');
        dummy.position.set(colX, colBot + colH * 0.5, colZ);
        dummy.rotation.set(0, yaw, 0);
        dummy.scale.set(1, colH, 1);
        dummy.updateMatrix();
        sPiers.setMatrixAt(spIdx++, dummy.matrix);

        dummy.position.set(colX, groundY + 0.1, colZ);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        sFootings.setMatrixAt(sfIdx++, dummy.matrix);
      });
      dummy.position.set(s.point.x, s.point.y - 1.5, s.point.z);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      sCaps.setMatrixAt(ci, dummy.matrix);
    });
    sPiers.instanceMatrix.needsUpdate = true;
    sPiers.computeBoundingSphere();
    sFootings.instanceMatrix.needsUpdate = true;
    sFootings.computeBoundingSphere();
    sCaps.instanceMatrix.needsUpdate = true;
    sCaps.computeBoundingSphere();
    group.add(sPiers, sFootings, sCaps);
  }

  // --- 3. Extruded Highway Tunnel(s) ---
  const sodiumLightMat = track(
    new THREE.MeshStandardMaterial({
      color: '#FEF3C7',
      emissive: new THREE.Color(environment === 'midnight_neon' ? '#38BDF8' : '#F59E0B'),
      emissiveIntensity: environment === 'midnight_neon' ? 3.8 : 3.2,
    }),
  );
  const tunnelWallMat = track(
    new THREE.MeshStandardMaterial({
      color: '#1E2530',
      roughness: 0.78,
      metalness: 0.22,
      side: THREE.DoubleSide,
    }),
  );
  const tunnelCeilingMat = track(
    new THREE.MeshStandardMaterial({
      color: '#0F1520',
      roughness: 0.85,
      metalness: 0.18,
      side: THREE.DoubleSide,
    }),
  );
  const tunnelPortalTex = track(createTunnelPortalTexture(maxAnisotropy));
  const tunnelPortalMat = track(
    new THREE.MeshStandardMaterial({
      map: tunnelPortalTex,
      roughness: 0.52,
      metalness: 0.25,
    }),
  );
  const tunnelPoolTex = track(createRoadLightPoolTexture());
  const tunnelPoolMat = track(
    new THREE.MeshBasicMaterial({
      map: tunnelPoolTex,
      transparent: true,
      opacity: environment === 'noon_clear' ? 0.22 : 0.45,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );

  const tunSpan = barrierHalfWidth + 0.95;
  const tunHeight = 8.6;
  const ribRingGeo = track(new THREE.BoxGeometry(tunSpan * 1.18, 0.52, 0.72));
  const wallPanelGeo = track(new THREE.BoxGeometry(0.65, tunHeight * 0.62, 1.0));
  const stripBulbGeo = track(new THREE.BoxGeometry(2.6, 0.18, 0.95));
  const tunPoolGeo = track(new THREE.PlaneGeometry(11.5, 11.5));
  tunPoolGeo.rotateX(-Math.PI / 2);
  const jetFanGeo = track(new THREE.CylinderGeometry(0.55, 0.55, 2.2, 10));
  jetFanGeo.rotateX(Math.PI / 2);

  tunnelConfigs.forEach((tc) => {
    const tVerts: number[] = [];
    const hoodVerts: number[] = [];
    const tIndices: number[] = [];
    const bulbMats: { idx: number; x: number; y: number; z: number; pitch: number; yaw: number; bank: number }[] = [];
    const ribMats: { idx: number; x: number; y: number; z: number; pitch: number; yaw: number; bank: number }[] = [];
    const fanMats: { idx: number; x: number; y: number; z: number; pitch: number; yaw: number; bank: number }[] = [];

    for (let k = 0; k <= tc.len; k++) {
      const idx = (tc.startIdx + k) % SAMPLE_COUNT;
      const s = samples[idx];
      const yaw = Math.atan2(-s.tangent.x, -s.tangent.z);
      const bankSlope = Math.sin(s.bankAngle);
      const crownSpan = tunSpan * 0.56;
      const lx = s.point.x - s.right.x * tunSpan;
      const lz = s.point.z - s.right.z * tunSpan;
      const clx = s.point.x - s.right.x * crownSpan;
      const clz = s.point.z - s.right.z * crownSpan;
      const crx = s.point.x + s.right.x * crownSpan;
      const crz = s.point.z + s.right.z * crownSpan;
      const rx = s.point.x + s.right.x * tunSpan;
      const rz = s.point.z + s.right.z * tunSpan;

      const baseL = s.point.y - 1.4 - tunSpan * bankSlope;
      const baseR = s.point.y - 1.4 + tunSpan * bankSlope;
      const haunchY = s.point.y + tunHeight * 0.58;
      const roofY = s.point.y + tunHeight;

      // 6-point vaulted arch profile: bottomL, haunchL, crownL, crownR, haunchR, bottomR
      tVerts.push(
        lx, baseL, lz,
        lx, haunchY - tunSpan * bankSlope, lz,
        clx, roofY - crownSpan * bankSlope, clz,
        crx, roofY + crownSpan * bankSlope, crz,
        rx, haunchY + tunSpan * bankSlope, rz,
        rx, baseR, rz,
      );

      // Outer structural shell / rocky concrete hood
      const outerSpan = tunSpan + 1.1;
      const oCrown = crownSpan + 0.9;
      hoodVerts.push(
        s.point.x - s.right.x * outerSpan, baseL - 0.8, s.point.z - s.right.z * outerSpan,
        s.point.x - s.right.x * outerSpan, haunchY + 0.5 - tunSpan * bankSlope, s.point.z - s.right.z * outerSpan,
        s.point.x - s.right.x * oCrown, roofY + 0.95 - crownSpan * bankSlope, s.point.z - s.right.z * oCrown,
        s.point.x + s.right.x * oCrown, roofY + 0.95 + crownSpan * bankSlope, s.point.z + s.right.z * oCrown,
        s.point.x + s.right.x * outerSpan, haunchY + 0.5 + tunSpan * bankSlope, s.point.z + s.right.z * outerSpan,
        s.point.x + s.right.x * outerSpan, baseR - 0.8, s.point.z + s.right.z * outerSpan,
      );

      if (k < tc.len) {
        const b = k * 6;
        for (let seg = 0; seg < 5; seg++) {
          tIndices.push(b + seg, b + seg + 1, b + seg + 6, b + seg + 1, b + seg + 7, b + seg + 6);
        }
      }

      if (k > 0 && k < tc.len && k % 2 === 0) {
        bulbMats.push({
          idx,
          x: s.point.x,
          y: s.point.y + tunHeight - 0.25,
          z: s.point.z,
          pitch: s.slopePitch,
          yaw,
          bank: s.bankAngle,
        });
      }
      if (k >= 2 && k <= tc.len - 2 && k % 3 === 0) {
        ribMats.push({
          idx,
          x: s.point.x,
          y: s.point.y,
          z: s.point.z,
          pitch: s.slopePitch,
          yaw,
          bank: s.bankAngle,
        });
      }
      if (k > 2 && k < tc.len - 2 && k % 7 === 0) {
        fanMats.push({
          idx,
          x: s.point.x,
          y: s.point.y + tunHeight - 0.9,
          z: s.point.z,
          pitch: s.slopePitch,
          yaw,
          bank: s.bankAngle,
        });
      }
    }

    const tunGeo = track(new THREE.BufferGeometry());
    tunGeo.setAttribute('position', new THREE.Float32BufferAttribute(tVerts, 3));
    tunGeo.setIndex(tIndices);
    tunGeo.computeVertexNormals();
    tunGeo.computeBoundingSphere();
    group.add(new THREE.Mesh(tunGeo, tunnelWallMat));

    const hoodGeo = track(new THREE.BufferGeometry());
    hoodGeo.setAttribute('position', new THREE.Float32BufferAttribute(hoodVerts, 3));
    hoodGeo.setIndex(tIndices);
    hoodGeo.computeVertexNormals();
    hoodGeo.computeBoundingSphere();
    group.add(new THREE.Mesh(hoodGeo, tunnelCeilingMat));

    // Close front & rear portal arch ring gaps between inner vault (tVerts) and outer concrete hood (hoodVerts)
    const portalCapVerts: number[] = [];
    const portalCapIndices: number[] = [];
    [0, tc.len].forEach((ringK, endOrd) => {
      const rOff = ringK * 18;
      const baseV = endOrd * 12;
      for (let p = 0; p < 6; p++) {
        portalCapVerts.push(tVerts[rOff + p * 3], tVerts[rOff + p * 3 + 1], tVerts[rOff + p * 3 + 2]);
      }
      for (let p = 0; p < 6; p++) {
        portalCapVerts.push(hoodVerts[rOff + p * 3], hoodVerts[rOff + p * 3 + 1], hoodVerts[rOff + p * 3 + 2]);
      }
      for (let seg = 0; seg < 5; seg++) {
        const i0 = baseV + seg;
        const i1 = baseV + seg + 1;
        const o0 = baseV + 6 + seg;
        const o1 = baseV + 6 + seg + 1;
        if (endOrd === 0) {
          portalCapIndices.push(i0, o0, i1, i1, o0, o1);
        } else {
          portalCapIndices.push(i0, i1, o0, i1, o1, o0);
        }
      }
    });
    const portalCapGeo = track(new THREE.BufferGeometry());
    portalCapGeo.setAttribute('position', new THREE.Float32BufferAttribute(portalCapVerts, 3));
    portalCapGeo.setIndex(portalCapIndices);
    portalCapGeo.computeVertexNormals();
    portalCapGeo.computeBoundingSphere();
    group.add(new THREE.Mesh(portalCapGeo, tunnelPortalMat));

    if (bulbMats.length > 0) {
      const bulbsInst = new THREE.InstancedMesh(stripBulbGeo, sodiumLightMat, bulbMats.length);
      const poolsInst = new THREE.InstancedMesh(tunPoolGeo, tunnelPoolMat, bulbMats.length);
      const wallLedGeo = track(new THREE.BoxGeometry(0.1, 0.16, 3.6));
      const wallLedMat = track(
        new THREE.MeshBasicMaterial({
          color: environment === 'midnight_neon' ? '#38BDF8' : '#F59E0B',
          transparent: true,
          opacity: 0.85,
        }),
      );
      const wallLedsInst = new THREE.InstancedMesh(wallLedGeo, wallLedMat, bulbMats.length * 2);
      bulbMats.forEach((bm, bi) => {
        dummy.position.set(bm.x, bm.y, bm.z);
        dummy.rotation.set(bm.pitch, bm.yaw, bm.bank, 'YXZ');
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        bulbsInst.setMatrixAt(bi, dummy.matrix);

        dummy.position.set(bm.x, bm.y - (tunHeight - 0.34), bm.z);
        dummy.updateMatrix();
        poolsInst.setMatrixAt(bi, dummy.matrix);

        const s = samples[bm.idx];
        [-tunSpan + 0.14, tunSpan - 0.14].forEach((lat, sIdx) => {
          dummy.position.set(
            s.point.x + s.right.x * lat,
            s.point.y + 1.35 + lat * Math.sin(s.bankAngle),
            s.point.z + s.right.z * lat,
          );
          dummy.rotation.set(bm.pitch, bm.yaw, bm.bank, 'YXZ');
          dummy.updateMatrix();
          wallLedsInst.setMatrixAt(bi * 2 + sIdx, dummy.matrix);
        });
      });
      bulbsInst.instanceMatrix.needsUpdate = true;
      poolsInst.instanceMatrix.needsUpdate = true;
      wallLedsInst.instanceMatrix.needsUpdate = true;
      bulbsInst.computeBoundingSphere();
      poolsInst.computeBoundingSphere();
      wallLedsInst.computeBoundingSphere();
      group.add(bulbsInst, poolsInst, wallLedsInst);
    }

    if (ribMats.length > 0) {
      const ribsInst = new THREE.InstancedMesh(ribRingGeo, steelMat, ribMats.length);
      const sideRibsInst = new THREE.InstancedMesh(wallPanelGeo, concreteStructMat, ribMats.length * 2);
      ribMats.forEach((rm, ri) => {
        dummy.position.set(rm.x, rm.y + tunHeight - 0.1, rm.z);
        dummy.rotation.set(rm.pitch, rm.yaw, rm.bank, 'YXZ');
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        ribsInst.setMatrixAt(ri, dummy.matrix);

        const s = samples[rm.idx];
        [-tunSpan + 0.15, tunSpan - 0.15].forEach((lat, sideIdx) => {
          dummy.position.set(
            s.point.x + s.right.x * lat,
            s.point.y + tunHeight * 0.3,
            s.point.z + s.right.z * lat,
          );
          dummy.rotation.set(rm.pitch, rm.yaw, rm.bank, 'YXZ');
          dummy.updateMatrix();
          sideRibsInst.setMatrixAt(ri * 2 + sideIdx, dummy.matrix);
        });
      });
      ribsInst.instanceMatrix.needsUpdate = true;
      sideRibsInst.instanceMatrix.needsUpdate = true;
      ribsInst.computeBoundingSphere();
      sideRibsInst.computeBoundingSphere();
      group.add(ribsInst, sideRibsInst);
    }

    if (fanMats.length > 0) {
      const fansInst = new THREE.InstancedMesh(jetFanGeo, steelMat, fanMats.length * 2);
      fanMats.forEach((fm, fi) => {
        const s = samples[fm.idx];
        [-3.8, 3.8].forEach((lat, sIdx) => {
          dummy.position.set(fm.x + s.right.x * lat, fm.y, fm.z + s.right.z * lat);
          dummy.rotation.set(fm.pitch, fm.yaw, fm.bank, 'YXZ');
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          fansInst.setMatrixAt(fi * 2 + sIdx, dummy.matrix);
        });
      });
      fansInst.instanceMatrix.needsUpdate = true;
      fansInst.computeBoundingSphere();
      group.add(fansInst);
    }

    // Tunnel Entry & Exit Portals with Grounded Rock-Massif Cliff Framing & Illuminated Header
    const tunnelRockTex = track(createBuildingFacadeTexture(maxAnisotropy, 'rock'));
    const tunnelRockMat = track(
      new THREE.MeshStandardMaterial({
        map: tunnelRockTex,
        color: trackId === 'blackridge_summit' ? '#94A3B8' : '#D6C7B2',
        roughness: 0.92,
        metalness: 0.04,
      }),
    );
    const cliffBoulderGeo = track(new THREE.DodecahedronGeometry(6.8, 1));
    [tc.startIdx, (tc.startIdx + tc.len) % SAMPLE_COUNT].forEach((pIdx, endOrd) => {
      const ps = samples[pIdx];
      const pg = new THREE.Group();
      pg.position.copy(ps.point);
      pg.rotation.set(ps.slopePitch, Math.atan2(-ps.tangent.x, -ps.tangent.z), ps.bankAngle, 'YXZ');

      const portalSideGeo = track(new THREE.BoxGeometry(2.2, tunHeight + 3.2, 2.8));
      const portL = new THREE.Mesh(portalSideGeo, tunnelPortalMat);
      portL.position.set(-tunSpan - 0.45, (tunHeight + 1.2) * 0.5 - 1.2, 0);
      const portR = new THREE.Mesh(portalSideGeo, tunnelPortalMat);
      portR.position.set(tunSpan + 0.45, (tunHeight + 1.2) * 0.5 - 1.2, 0);
      const wingGeo = track(new THREE.BoxGeometry(3.2, 6.4, 3.8));
      const wingL = new THREE.Mesh(wingGeo, tunnelRockMat);
      wingL.position.set(-tunSpan - 2.6, 1.8, 0.2);
      wingL.rotation.z = 0.25;
      const wingR = new THREE.Mesh(wingGeo, tunnelRockMat);
      wingR.position.set(tunSpan + 2.6, 1.8, 0.2);
      wingR.rotation.z = -0.25;
      const portTop = new THREE.Mesh(
        track(new THREE.BoxGeometry(tunSpan * 2 + 3.8, 2.8, 3.2)),
        tunnelPortalMat,
      );
      portTop.position.set(0, tunHeight + 1.1, 0);
      const portBeacon = new THREE.Mesh(
        track(new THREE.BoxGeometry(tunSpan * 1.35, 0.34, 0.4)),
        sodiumLightMat,
      );
      portBeacon.position.set(0, tunHeight + 0.05, 1.62);

      pg.add(portL, portR, wingL, wingR, portTop, portBeacon);
      addObstacle(ps.point.x - ps.right.x * (tunSpan + 0.55), ps.point.y - 1.2, ps.point.z - ps.right.z * (tunSpan + 0.55), 1.2, tunHeight + 3.2, 'monument');
      addObstacle(ps.point.x + ps.right.x * (tunSpan + 0.55), ps.point.y - 1.2, ps.point.z + ps.right.z * (tunSpan + 0.55), 1.2, tunHeight + 3.2, 'monument');

      // Rugged rock massif boulders flanking tunnel portal mouths (strictly outside co-planar streets, shortcuts & underpasses)
      if (trackId !== 'downtown_labyrinth' && trackId !== 'silverton_pass') {
        const isRockClear = (latOff: number, rockRad: number): { wx: number; wz: number } | null => {
          const wx = ps.point.x + ps.right.x * latOff;
          const wz = ps.point.z + ps.right.z * latOff;
          for (let ti = 0; ti < SAMPLE_COUNT; ti++) {
            const tp = samples[ti].point;
            if (Math.abs(ps.point.y - tp.y) >= 16) continue;
            if (Math.hypot(wx - tp.x, wz - tp.z) < barrierHalfWidth + rockRad + 2.0) return null;
          }
          if (!isClearOfShortcuts(wx, wz, rockRad + 4.0)) return null;
          if (!isClearOfPlaced(wx, wz, rockRad, 3.0)) return null;
          return { wx, wz };
        };
        const leftRockPos = isRockClear(-tunSpan - 9.5, 9.5);
        if (leftRockPos) {
          placedStructures.push({ x: leftRockPos.wx, z: leftRockPos.wz, r: 9.5 });
          const rockL = new THREE.Mesh(cliffBoulderGeo, tunnelRockMat);
          rockL.position.set(-tunSpan - 9.5, 4.2, endOrd === 0 ? 1.5 : -1.5);
          rockL.scale.set(1.15, 1.35, 1.1);
          pg.add(rockL);
        }
        const rightRockPos = isRockClear(tunSpan + 9.5, 9.5);
        if (rightRockPos) {
          placedStructures.push({ x: rightRockPos.wx, z: rightRockPos.wz, r: 9.5 });
          const rockR = new THREE.Mesh(cliffBoulderGeo, tunnelRockMat);
          rockR.position.set(tunSpan + 9.5, 4.0, endOrd === 0 ? 1.5 : -1.5);
          rockR.scale.set(1.15, 1.25, 1.1);
          pg.add(rockR);
        }
        // Only place tall crownRock if NO upper bridge deck or shortcut crosses overhead within 24.5m height
        let crownClear = isClearOfShortcuts(ps.point.x, ps.point.z, 16);
        if (crownClear) {
          for (let ti = 0; ti < SAMPLE_COUNT; ti++) {
            if (idxDist(pIdx, ti) < 14) continue;
            const os = samples[ti].point;
            const dy = os.y - ps.point.y;
            if (dy > 0 && dy < 24.5 && Math.hypot(ps.point.x - os.x, ps.point.z - os.z) < barrierHalfWidth + 18) {
              crownClear = false;
              break;
            }
          }
        }
        if (crownClear) {
          const crownRock = new THREE.Mesh(cliffBoulderGeo, tunnelRockMat);
          crownRock.position.set(0, tunHeight + 5.6, endOrd === 0 ? -2.2 : 2.2);
          crownRock.scale.set(2.1, 0.85, 1.2);
          pg.add(crownRock);
        }
      }
      group.add(pg);
    });
  });

  const animCranes: { group: THREE.Group; baseRotY: number; phase: number }[] = [];

  // --- 4. Track-Specific Iconic Landmarks (High-Detail Multi-Part Monuments) ---
  if (hasHarborBay) {
    // Suspension Bridge Towers + Real 3D Steel Stay Cables + Sea Caissons (Verified clear of shortcut cutouts & other road decks)
    const towerSamples = [samples[Math.floor(SAMPLE_COUNT * 0.21)], samples[Math.floor(SAMPLE_COUNT * 0.29)]].filter(
      (ts) => {
        if (isNearShortcutPortal(ts.index, 6)) return false;
        const latX = barrierHalfWidth + 1.85;
        for (const side of [-1, 1]) {
          const lx = ts.point.x + ts.right.x * side * latX;
          const lz = ts.point.z + ts.right.z * side * latX;
          if (!isClearOfShortcuts(lx, lz, 7.0)) return false;
          for (let oi = 0; oi < SAMPLE_COUNT; oi += 2) {
            if (idxDist(ts.index, oi) < 16) continue;
            const os = samples[oi];
            if (Math.abs(os.point.y - ts.point.y) < 42 && Math.hypot(lx - os.point.x, lz - os.point.z) < barrierHalfWidth + 7.0) {
              return false;
            }
          }
        }
        return true;
      },
    );
    const towerLegGeo = track(new THREE.BoxGeometry(2.3, 54, 2.5));
    const towerCapGeo = track(new THREE.BoxGeometry(3.4, 1.8, 3.4));
    const caissonGeo = track(new THREE.BoxGeometry(6.8, 18, 7.6));
    const crossBarGeo = track(new THREE.BoxGeometry(barrierHalfWidth * 2 + 5.6, 2.1, 2.2));
    const braceLen = Math.hypot(barrierHalfWidth * 2 + 2.8, 12);
    const braceGeo = track(new THREE.BoxGeometry(braceLen, 0.95, 0.95));
    const braceAngle = Math.atan2(12, barrierHalfWidth * 2 + 2.8);
    const beaconGeo = track(new THREE.SphereGeometry(0.95, 10, 8));
    const beaconMat = track(
      new THREE.MeshStandardMaterial({ color: '#EF4444', emissive: new THREE.Color('#EF4444'), emissiveIntensity: 3.6 }),
    );
    const cableMat = track(new THREE.MeshStandardMaterial({ color: '#CBD5E1', metalness: 0.78, roughness: 0.28 }));
    const cableSegments: { a: THREE.Vector3; b: THREE.Vector3; radius: number }[] = [];

    const isCableClearOfRoads = (a: THREE.Vector3, b: THREE.Vector3): boolean => {
      const mainBlockSq = (barrierHalfWidth + 0.6) * (barrierHalfWidth + 0.6);
      const cablePt = new THREE.Vector3();
      for (let st = 1; st <= 14; st++) {
        const frac = 0.08 + (st / 15) * 0.87;
        cablePt.lerpVectors(a, b, frac);
        for (let i = 0; i < SAMPLE_COUNT; i++) {
          const sp = samples[i].point;
          if (cablePt.y < sp.y - 1.5 || cablePt.y > sp.y + 7.2) continue;
          const dx = cablePt.x - sp.x;
          const dz = cablePt.z - sp.z;
          if (dx * dx + dz * dz < mainBlockSq) return false;
        }
        for (let sc = 0; sc < shortcuts.length; sc++) {
          const scObj = shortcuts[sc];
          const scBlockSq = (scObj.halfWidth + 0.6) * (scObj.halfWidth + 0.6);
          for (let j = 0; j < scObj.points.length; j++) {
            const sp = scObj.points[j];
            if (cablePt.y < sp.y - 1.5 || cablePt.y > sp.y + 7.2) continue;
            const dx = cablePt.x - sp.x;
            const dz = cablePt.z - sp.z;
            if (dx * dx + dz * dz < scBlockSq) return false;
          }
        }
      }
      return true;
    };

    const pushCableIfClear = (a: THREE.Vector3, b: THREE.Vector3, radius: number) => {
      if (isCableClearOfRoads(a, b)) {
        cableSegments.push({ a, b, radius });
      }
    };

    towerSamples.forEach((s) => {
      reserveIdx(s.index);
      const tw = new THREE.Group();
      tw.position.set(s.point.x, s.point.y, s.point.z);
      tw.rotation.y = Math.atan2(-s.tangent.x, -s.tangent.z);
      const latX = barrierHalfWidth + 1.85;
      placedStructures.push({ x: s.point.x - s.right.x * latX, z: s.point.z - s.right.z * latX, r: 4.5 });
      placedStructures.push({ x: s.point.x + s.right.x * latX, z: s.point.z + s.right.z * latX, r: 4.5 });
      addObstacle(s.point.x - s.right.x * latX, s.point.y - 12, s.point.z - s.right.z * latX, 1.25, 56, 'monument');
      addObstacle(s.point.x + s.right.x * latX, s.point.y - 12, s.point.z + s.right.z * latX, 1.25, 56, 'monument');

      const lL = new THREE.Mesh(towerLegGeo, steelMat);
      lL.position.set(-latX, 13, 0);
      const lR = new THREE.Mesh(towerLegGeo, steelMat);
      lR.position.set(latX, 13, 0);
      const capL = new THREE.Mesh(towerCapGeo, concreteStructMat);
      capL.position.set(-latX, 40.2, 0);
      const capR = new THREE.Mesh(towerCapGeo, concreteStructMat);
      capR.position.set(latX, 40.2, 0);
      const caisL = new THREE.Mesh(caissonGeo, concreteStructMat);
      caisL.position.set(-latX, -s.point.y - 6.0, 0);
      const caisR = new THREE.Mesh(caissonGeo, concreteStructMat);
      caisR.position.set(latX, -s.point.y - 6.0, 0);

      const cb1 = new THREE.Mesh(crossBarGeo, steelMat);
      cb1.position.set(0, 17, 0);
      const cb2 = new THREE.Mesh(crossBarGeo, steelMat);
      cb2.position.set(0, 31, 0);
      const cbTop = new THREE.Mesh(crossBarGeo, steelMat);
      cbTop.position.set(0, 38.8, 0);
      const xBraceA = new THREE.Mesh(braceGeo, steelMat);
      xBraceA.position.set(0, 24, 0);
      xBraceA.rotation.z = braceAngle;
      const xBraceB = new THREE.Mesh(braceGeo, steelMat);
      xBraceB.position.set(0, 24, 0);
      xBraceB.rotation.z = -braceAngle;

      const bL = new THREE.Mesh(beaconGeo, beaconMat);
      bL.position.set(-latX, 41.8, 0);
      const bR = new THREE.Mesh(beaconGeo, beaconMat);
      bR.position.set(latX, 41.8, 0);
      tw.add(lL, lR, capL, capR, caisL, caisR, cb1, cb2, cbTop, xBraceA, xBraceB, bL, bR);
      group.add(tw);

      [-1, 1].forEach((side) => {
        const topPt = new THREE.Vector3(
          s.point.x + s.right.x * side * latX,
          s.point.y + 39,
          s.point.z + s.right.z * side * latX,
        );
        [-18, -13, -8, -4, 4, 8, 13, 18].forEach((dIdx) => {
          const dsIdx = (s.index + dIdx + SAMPLE_COUNT) % SAMPLE_COUNT;
          if ((side < 0 && leftBarrierCutout[dsIdx] === 1) || (side > 0 && rightBarrierCutout[dsIdx] === 1)) return;
          const ds = samples[dsIdx];
          const botPt = new THREE.Vector3(
            ds.point.x + ds.right.x * side * (barrierHalfWidth + 0.3),
            ds.point.y + 1.2,
            ds.point.z + ds.right.z * side * (barrierHalfWidth + 0.3),
          );
          pushCableIfClear(topPt, botPt, 0.14);
        });
      });
    });

    // Parabolic main suspension catenary linking tower pair if both towers exist
    if (towerSamples.length === 2) {
      const [tA, tB] = towerSamples;
      const span = ((tB.index - tA.index + SAMPLE_COUNT) % SAMPLE_COUNT);
      if (span > 10 && span < 120) {
        const latX = barrierHalfWidth + 1.85;
        [-1, 1].forEach((side) => {
          let prevPt: THREE.Vector3 | null = null;
          const steps = 16;
          for (let st = 0; st <= steps; st++) {
            const frac = st / steps;
            const sIdx = (tA.index + Math.round(span * frac)) % SAMPLE_COUNT;
            const cs = samples[sIdx];
            const sag = 4 * frac * (1 - frac) * 23;
            const p = new THREE.Vector3(
              cs.point.x + cs.right.x * side * latX,
              cs.point.y + 39 - sag,
              cs.point.z + cs.right.z * side * latX,
            );
            if (prevPt) {
              pushCableIfClear(prevPt, p, 0.34);
            }
            if (st > 1 && st < steps - 1 && st % 2 === 0) {
              const hangerBot = new THREE.Vector3(
                cs.point.x + cs.right.x * side * (barrierHalfWidth + 0.3),
                cs.point.y + 1.1,
                cs.point.z + cs.right.z * side * (barrierHalfWidth + 0.3),
              );
              pushCableIfClear(p, hangerBot, 0.1);
            }
            prevPt = p;
          }
        });
      }
    }

    if (cableSegments.length > 0) {
      const cylUnitGeo = track(new THREE.CylinderGeometry(1, 1, 1, 6));
      const cableInst = new THREE.InstancedMesh(cylUnitGeo, cableMat, cableSegments.length);
      const upVec = new THREE.Vector3(0, 1, 0);
      const segDir = new THREE.Vector3();
      const segMid = new THREE.Vector3();
      const segQuat = new THREE.Quaternion();
      cableSegments.forEach((seg, ci) => {
        segDir.subVectors(seg.b, seg.a);
        const len = Math.max(0.1, segDir.length());
        segMid.addVectors(seg.a, seg.b).multiplyScalar(0.5);
        segQuat.setFromUnitVectors(upVec, segDir.divideScalar(len));
        dummy.position.copy(segMid);
        dummy.quaternion.copy(segQuat);
        dummy.scale.set(seg.radius, len, seg.radius);
        dummy.updateMatrix();
        cableInst.setMatrixAt(ci, dummy.matrix);
      });
      cableInst.instanceMatrix.needsUpdate = true;
      cableInst.computeBoundingSphere();
      group.add(cableInst);
      dummy.quaternion.identity();
      dummy.scale.set(1, 1, 1);
    }

    // Port Gantry Cranes & Tapered Container Freighter Ship
    const craneMat = track(new THREE.MeshStandardMaterial({ color: '#D97706', metalness: 0.55, roughness: 0.42 }));
    const craneLegGeo = track(new THREE.BoxGeometry(1.7, 46, 1.7));
    const craneTieGeo = track(new THREE.BoxGeometry(15.6, 1.4, 1.4));
    const craneBoomGeo = track(new THREE.BoxGeometry(3.4, 2.4, 42));
    const craneCabGeo = track(new THREE.BoxGeometry(4.4, 3.2, 5.2));
    const craneCounterGeo = track(new THREE.BoxGeometry(5.6, 4.0, 6.2));
    const spreaderGeo = track(new THREE.BoxGeometry(4.2, 1.2, 9.6));
    const quayGeo = track(new THREE.BoxGeometry(22, 4.5, 22));
    [0, 1, 2].forEach((ci) => {
      const cx = waterCenterX - 240 + ci * 135;
      const cz = waterCenterZ + 110 - ci * 28;
      if (!tryPlaceStructure(cx, cz, 30, barrierHalfWidth + 36, 6)) return;
      const cg = new THREE.Group();
      cg.position.set(cx, -3, cz);
      cg.rotation.y = 0.25;
      const quay = new THREE.Mesh(quayGeo, concreteStructMat);
      quay.position.y = 0.6;
      [[-7, -5], [-7, 5], [7, -5], [7, 5]].forEach(([lx, lz]) => {
        const leg = new THREE.Mesh(craneLegGeo, craneMat);
        leg.position.set(lx, 23, lz);
        cg.add(leg);
      });
      const tieL = new THREE.Mesh(craneTieGeo, steelMat);
      tieL.position.set(0, 14, -5);
      const tieR = new THREE.Mesh(craneTieGeo, steelMat);
      tieR.position.set(0, 14, 5);
      const tieTop = new THREE.Mesh(craneTieGeo, craneMat);
      tieTop.position.set(0, 44, 0);
      const boom = new THREE.Mesh(craneBoomGeo, craneMat);
      boom.position.set(0, 41, -7);
      const cab = new THREE.Mesh(craneCabGeo, concreteStructMat);
      cab.position.set(0, 38.2, -13);
      const counter = new THREE.Mesh(craneCounterGeo, steelMat);
      counter.position.set(0, 42, 12);
      const spreader = new THREE.Mesh(spreaderGeo, craneMat);
      spreader.position.set(0, 26 + ci * 3, -18);
      const craneBeacon = new THREE.Mesh(beaconGeo, beaconMat);
      craneBeacon.position.set(0, 47, 0);
      cg.add(quay, tieL, tieR, tieTop, boom, cab, counter, spreader, craneBeacon);
      group.add(cg);
      animCranes.push({ group: cg, baseRotY: 0.25, phase: ci * 1.9 });
    });

    const sxShip = waterCenterX + 80;
    const szShip = waterCenterZ - 160;
    if (tryPlaceStructure(sxShip, szShip, 68, barrierHalfWidth + 68, 8)) {
      const hullMat = track(new THREE.MeshStandardMaterial({ color: '#1E293B', metalness: 0.5, roughness: 0.58 }));
      const redHullMat = track(new THREE.MeshStandardMaterial({ color: '#7F1D1D', roughness: 0.65 }));
      const whiteDeckMat = track(new THREE.MeshStandardMaterial({ color: '#E2E8F0', roughness: 0.55 }));
      const containerRedMat = track(new THREE.MeshStandardMaterial({ color: '#B91C1C', roughness: 0.68 }));
      const containerBlueMat = track(new THREE.MeshStandardMaterial({ color: '#1D4ED8', roughness: 0.68 }));
      const containerAmberMat = track(new THREE.MeshStandardMaterial({ color: '#D97706', roughness: 0.68 }));
      const ship = new THREE.Group();
      ship.position.set(sxShip, -2.5, szShip);
      ship.rotation.y = 0.18;

      const hull = new THREE.Mesh(track(new THREE.BoxGeometry(102, 10, 24)), hullMat);
      hull.position.set(-4, 5, 0);
      const lowerHull = new THREE.Mesh(track(new THREE.BoxGeometry(106, 4.5, 22)), redHullMat);
      lowerHull.position.set(-4, 1.2, 0);
      // Tapered prow / bow nose
      const bow = new THREE.Mesh(track(new THREE.ConeGeometry(13.5, 26, 4)), hullMat);
      bow.rotation.z = -Math.PI / 2;
      bow.rotation.x = Math.PI / 4;
      bow.scale.set(0.68, 1, 1.12);
      bow.position.set(57, 5.2, 0);

      const bridge1 = new THREE.Mesh(track(new THREE.BoxGeometry(15, 13, 21)), whiteDeckMat);
      bridge1.position.set(-43, 15, 0);
      const bridgeTop = new THREE.Mesh(track(new THREE.BoxGeometry(10, 6.5, 23)), whiteDeckMat);
      bridgeTop.position.set(-42, 23.5, 0);
      const bridgeWin = new THREE.Mesh(track(new THREE.BoxGeometry(10.3, 2.2, 23.2)), sodiumLightMat);
      bridgeWin.position.set(-42, 24.4, 0);
      const funnel = new THREE.Mesh(track(new THREE.CylinderGeometry(2.2, 2.9, 9.5, 12)), containerRedMat);
      funnel.position.set(-48, 22, 0);
      const radarMast = new THREE.Mesh(track(new THREE.CylinderGeometry(0.35, 0.65, 11, 8)), steelMat);
      radarMast.position.set(-42, 31.5, 0);

      const cStack1 = new THREE.Mesh(track(new THREE.BoxGeometry(64, 7.5, 18.5)), containerRedMat);
      cStack1.position.set(7, 13.5, 0);
      const cStack2 = new THREE.Mesh(track(new THREE.BoxGeometry(46, 5.5, 17)), containerBlueMat);
      cStack2.position.set(9, 19.5, 0);
      const cStack3 = new THREE.Mesh(track(new THREE.BoxGeometry(24, 4.5, 13)), containerAmberMat);
      cStack3.position.set(14, 24.2, -1.8);
      ship.add(hull, lowerHull, bow, bridge1, bridgeTop, bridgeWin, funnel, radarMast, cStack1, cStack2, cStack3);
      group.add(ship);
    }
  }

  const animTurbines: THREE.Group[] = [];
  let lighthouseBeacon: THREE.Group | null = null;
  let monorailTrain: { mesh: THREE.Group; span: number } | null = null;
  let foundryRingGlowMat: THREE.MeshStandardMaterial | null = null;
  const gantryPodMats: THREE.MeshStandardMaterial[] = [];

  // Camden Coast & Gray Point Bay: Coastal Lighthouse Promontory + Stacked Shipping Containers
  if (trackId === 'camden_coast' || trackId === 'gray_point_bay') {
    const lhMat = track(new THREE.MeshStandardMaterial({ color: '#E2E8F0', roughness: 0.56 }));
    const lhStripeMat = track(new THREE.MeshStandardMaterial({ color: '#DC2626', roughness: 0.52 }));
    const lhRockMat = track(new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.94 }));
    const lhX = maxX - 110;
    const lhZ = minZ + 380;
    if (tryPlaceStructure(lhX, lhZ, 22, barrierHalfWidth + 26, 5)) {
      const lhBaseY = sampleTerrainInfo(lhX, lhZ).height;
      const lhGroup = new THREE.Group();
      lhGroup.position.set(lhX, lhBaseY - 2.0, lhZ);

      // Rocky promontory boulder island + masonry plinth
      [
        [0, 0, 12, 5.5],
        [-7, 4, 7.5, 3.8],
        [7, -4, 8.0, 4.2],
      ].forEach(([rx, rz, rad, h]) => {
        const rock = new THREE.Mesh(track(new THREE.DodecahedronGeometry(rad, 1)), lhRockMat);
        rock.scale.set(1.1, h / rad, 1.0);
        rock.position.set(rx, h * 0.45, rz);
        lhGroup.add(rock);
      });
      const masonry = new THREE.Mesh(track(new THREE.CylinderGeometry(7.2, 8.4, 4.5, 16)), concreteStructMat);
      masonry.position.y = 4.2;

      const cottage = new THREE.Mesh(track(new THREE.BoxGeometry(9.6, 5.2, 7.8)), lhMat);
      cottage.position.set(7.2, 5.4, 0);
      const cotRoof = new THREE.Mesh(track(new THREE.ConeGeometry(7.2, 3.6, 4)), lhStripeMat);
      cotRoof.rotation.y = Math.PI / 4;
      cotRoof.position.set(7.2, 9.6, 0);

      const lhBody = new THREE.Mesh(track(new THREE.CylinderGeometry(3.2, 5.4, 42, 16)), lhMat);
      lhBody.position.y = 24;
      const lhBand1 = new THREE.Mesh(track(new THREE.CylinderGeometry(4.0, 4.5, 10, 16)), lhStripeMat);
      lhBand1.position.y = 22;
      const lhBand2 = new THREE.Mesh(track(new THREE.CylinderGeometry(3.4, 3.7, 7, 16)), lhStripeMat);
      lhBand2.position.y = 37;
      const gallery = new THREE.Mesh(track(new THREE.CylinderGeometry(4.7, 3.8, 1.4, 16)), steelMat);
      gallery.position.y = 44.8;
      const lhLantern = new THREE.Mesh(track(new THREE.CylinderGeometry(2.8, 2.8, 4.6, 12)), sodiumLightMat);
      lhLantern.position.y = 47.6;
      const lhCap = new THREE.Mesh(track(new THREE.ConeGeometry(3.8, 4.4, 14)), steelMat);
      lhCap.position.y = 52.0;

      const beaconGroup = new THREE.Group();
      beaconGroup.position.y = 47.6;
      const beamConeGeo = track(new THREE.ConeGeometry(15, 118, 12, 1, true));
      beamConeGeo.translate(0, -59, 0);
      beamConeGeo.rotateZ(Math.PI / 2);
      const beamConeMat = track(
        new THREE.MeshBasicMaterial({
          color: '#FEF3C7',
          transparent: true,
          opacity: environment === 'midnight_neon' ? 0.2 : 0.12,
          side: THREE.DoubleSide,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      );
      const beamA = new THREE.Mesh(beamConeGeo, beamConeMat);
      const beamB = new THREE.Mesh(beamConeGeo, beamConeMat);
      beamB.rotation.y = Math.PI;
      beaconGroup.add(beamA, beamB);
      lighthouseBeacon = beaconGroup;

      lhGroup.add(masonry, cottage, cotRoof, lhBody, lhBand1, lhBand2, gallery, lhLantern, lhCap, beaconGroup);
      group.add(lhGroup);
    }

    // Stacked Shipping Containers along docks (InstancedMesh)
    const contGeo = track(new THREE.BoxGeometry(12.2, 3.2, 4.2));
    const contMat = track(new THREE.MeshStandardMaterial({ color: '#FFFFFF', roughness: 0.68, metalness: 0.25 }));
    const contColors = [
      new THREE.Color('#DC2626'),
      new THREE.Color('#2563EB'),
      new THREE.Color('#D97706'),
      new THREE.Color('#059669'),
    ];
    const contItems: { x: number; y: number; z: number; yaw: number; color: THREE.Color }[] = [];
    for (let i = 0; i < 42; i++) {
      const sIdx = Math.floor(((i * 17) % SAMPLE_COUNT));
      if (isInsideAnyTunnel(sIdx, 2) || isNearShortcutPortal(sIdx, 6)) continue;
      const s = samples[sIdx];
      const side = i % 2 === 0 ? 1 : -1;
      const cx = s.point.x + s.right.x * side * (barrierHalfWidth + 22 + (i % 3) * 7);
      const cz = s.point.z + s.right.z * side * (barrierHalfWidth + 22 + (i % 3) * 7);
      if (hasHarborBay && cz < minZ + 380 && cx > minX - 80 && cx < maxX + 120) continue;
      const baseY = sampleTerrainInfo(cx, cz).height;
      if (baseY < -1.5) continue;
      if (tryPlaceStructure(cx, cz, 8.5, barrierHalfWidth + 18, 2.5)) {
        const stacks = 1 + (i % 3);
        for (let st = 0; st < stacks; st++) {
          contItems.push({
            x: cx,
            y: baseY + 1.6 + st * 3.25,
            z: cz,
            yaw: Math.atan2(-s.tangent.x, -s.tangent.z),
            color: contColors[(i + st) % contColors.length],
          });
        }
      }
    }
    if (contItems.length > 0) {
      const contInst = new THREE.InstancedMesh(contGeo, contMat, contItems.length);
      contItems.forEach((ci, idx) => {
        dummy.position.set(ci.x, ci.y, ci.z);
        dummy.rotation.set(0, ci.yaw, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        contInst.setMatrixAt(idx, dummy.matrix);
        contInst.setColorAt(idx, ci.color);
      });
      contInst.instanceMatrix.needsUpdate = true;
      if (contInst.instanceColor) contInst.instanceColor.needsUpdate = true;
      contInst.computeBoundingSphere();
      group.add(contInst);
    }
  }

  // Rockport Loop: Harbor Refinery Tank Farm, Pipe Manifold & Flare Tower
  if (trackId === 'rockport_loop') {
    const tankGeo = track(new THREE.CylinderGeometry(12, 12.2, 17, 20));
    const tankDomeGeo = track(new THREE.CylinderGeometry(8.8, 12, 2.2, 20));
    const tankMat = track(new THREE.MeshStandardMaterial({ color: '#CBD5E1', roughness: 0.42, metalness: 0.62 }));
    const stripeMat = track(new THREE.MeshStandardMaterial({ color: '#F59E0B', roughness: 0.45 }));
    const flareFlameMat = track(
      new THREE.MeshStandardMaterial({ color: '#FDBA74', emissive: new THREE.Color('#F97316'), emissiveIntensity: 4.5 }),
    );
    const tankPts: THREE.Vector3[] = [];
    [0.51, 0.56, 0.61].forEach((prog, idx) => {
      const s = samples[Math.floor(SAMPLE_COUNT * prog)];
      const tx = s.point.x - s.right.x * (barrierHalfWidth + 36 + idx * 8);
      const tz = s.point.z - s.right.z * (barrierHalfWidth + 36 + idx * 8);
      if (tryPlaceStructure(tx, tz, 17, barrierHalfWidth + 26, 4)) {
        const ty = sampleTerrainInfo(tx, tz).height - 1.5;
        const plinth = new THREE.Mesh(track(new THREE.CylinderGeometry(13.8, 14.5, 3.0, 20)), concreteStructMat);
        plinth.position.set(tx, ty + 1.5, tz);
        const m = new THREE.Mesh(tankGeo, tankMat);
        m.position.set(tx, ty + 10.5, tz);
        const dome = new THREE.Mesh(tankDomeGeo, tankMat);
        dome.position.set(tx, ty + 20.1, tz);
        const band = new THREE.Mesh(track(new THREE.CylinderGeometry(12.2, 12.2, 2.2, 20)), stripeMat);
        band.position.set(tx, ty + 14.5, tz);
        const stairRing = new THREE.Mesh(track(new THREE.TorusGeometry(12.6, 0.25, 6, 20)), steelMat);
        stairRing.rotation.x = Math.PI / 2;
        stairRing.position.set(tx, ty + 18.8, tz);
        group.add(plinth, m, dome, band, stairRing);
        tankPts.push(new THREE.Vector3(tx, ty + 15.5, tz));
      }
    });
    if (tankPts.length >= 2) {
      const pipeRef = tankPts[0];
      const fStackX = pipeRef.x - 24;
      const fStackZ = pipeRef.z - 18;
      if (tryPlaceStructure(fStackX, fStackZ, 8, barrierHalfWidth + 20, 4)) {
        const fy = sampleTerrainInfo(fStackX, fStackZ).height - 1.0;
        const flareMast = new THREE.Mesh(track(new THREE.CylinderGeometry(0.9, 1.9, 44, 10)), steelMat);
        flareMast.position.set(fStackX, fy + 22, fStackZ);
        const flameTip = new THREE.Mesh(track(new THREE.ConeGeometry(2.1, 6.2, 8)), flareFlameMat);
        flameTip.position.set(fStackX, fy + 46.5, fStackZ);
        group.add(flareMast, flameTip);
      }
    }
  }

  // Highway 99 Thunderbowl: Giant Interstate Wind Turbines + Steel Truss Overpass
  if (trackId === 'hwy99_speedway') {
    const baseGeo = track(new THREE.CylinderGeometry(3.2, 4.2, 4.0, 10));
    const pylonGeo = track(new THREE.CylinderGeometry(0.9, 2.1, 56, 12));
    const nacelleGeo = track(new THREE.BoxGeometry(2.6, 2.6, 6.4));
    const hubConeGeo = track(new THREE.ConeGeometry(1.3, 2.6, 12));
    hubConeGeo.rotateX(Math.PI / 2);
    const bladeGeo = track(new THREE.BoxGeometry(1.15, 25, 0.35));
    const windMat = track(new THREE.MeshStandardMaterial({ color: '#F1F5F9', roughness: 0.36, metalness: 0.25 }));
    const aviBeaconMat = track(
      new THREE.MeshStandardMaterial({ color: '#EF4444', emissive: new THREE.Color('#EF4444'), emissiveIntensity: 3.5 }),
    );
    for (let i = 0; i < 10; i++) {
      const s = samples[Math.floor(((i + 0.3) / 10) * SAMPLE_COUNT)];
      const side = i % 2 === 0 ? 1 : -1;
      const wx = s.point.x + s.right.x * side * (barrierHalfWidth + 46 + (i % 3) * 14);
      const wz = s.point.z + s.right.z * side * (barrierHalfWidth + 46 + (i % 3) * 14);
      if (!tryPlaceStructure(wx, wz, 22, barrierHalfWidth + 32, 8)) continue;
      const wy = sampleTerrainInfo(wx, wz).height - 1.5;
      const tg = new THREE.Group();
      tg.position.set(wx, wy, wz);
      tg.rotation.y = Math.atan2(-s.tangent.x, -s.tangent.z) + 0.5;
      const tPad = new THREE.Mesh(baseGeo, concreteStructMat);
      tPad.position.y = 2.0;
      const pylon = new THREE.Mesh(pylonGeo, windMat);
      pylon.position.y = 30;
      const nacelle = new THREE.Mesh(nacelleGeo, windMat);
      nacelle.position.set(0, 58, -0.5);
      const avi = new THREE.Mesh(track(new THREE.SphereGeometry(0.45, 8, 6)), aviBeaconMat);
      avi.position.set(0, 59.6, -2.5);
      tg.add(tPad, pylon, nacelle, avi);
      const rotorGroup = new THREE.Group();
      rotorGroup.position.set(0, 58, 2.9);
      rotorGroup.rotation.z = i * 0.4;
      const spinner = new THREE.Mesh(hubConeGeo, windMat);
      spinner.position.z = 1.1;
      rotorGroup.add(spinner);
      for (let b = 0; b < 3; b++) {
        const ang = (b * Math.PI * 2) / 3;
        const blade = new THREE.Mesh(bladeGeo, windMat);
        blade.position.set(Math.sin(ang) * 12.5, Math.cos(ang) * 12.5, 0);
        blade.rotation.z = -ang;
        rotorGroup.add(blade);
      }
      tg.add(rotorGroup);
      animTurbines.push(rotorGroup);
      group.add(tg);
    }

    // Steel Truss Interstate Bridge Overpass
    const ovIdx = resolveClearIdx(0.72, 10);
    reserveIdx(ovIdx);
    const ovS = samples[ovIdx];
    const ovLX = ovS.point.x - ovS.right.x * (barrierHalfWidth + 1.2);
    const ovLZ = ovS.point.z - ovS.right.z * (barrierHalfWidth + 1.2);
    const ovRX = ovS.point.x + ovS.right.x * (barrierHalfWidth + 1.2);
    const ovRZ = ovS.point.z + ovS.right.z * (barrierHalfWidth + 1.2);
    placedStructures.push({ x: ovLX, z: ovLZ, r: 3.0 });
    placedStructures.push({ x: ovRX, z: ovRZ, r: 3.0 });
    addObstacle(ovLX, ovS.point.y - 1.5, ovLZ, 1.05, 13, 'pillar');
    addObstacle(ovRX, ovS.point.y - 1.5, ovRZ, 1.05, 13, 'pillar');
    const ovG = new THREE.Group();
    ovG.position.copy(ovS.point);
    ovG.rotation.y = Math.atan2(-ovS.tangent.x, -ovS.tangent.z);
    const trussW = barrierHalfWidth * 2 + 4.4;
    const ovPostGeo = track(new THREE.BoxGeometry(1.4, 11.5, 1.4));
    const ovL = new THREE.Mesh(ovPostGeo, steelMat);
    ovL.position.set(-barrierHalfWidth - 1.2, 5.2, 0);
    const ovR = new THREE.Mesh(ovPostGeo, steelMat);
    ovR.position.set(barrierHalfWidth + 1.2, 5.2, 0);
    const topChord = new THREE.Mesh(track(new THREE.BoxGeometry(trussW, 0.75, 2.2)), steelMat);
    topChord.position.set(0, 10.6, 0);
    const botChord = new THREE.Mesh(track(new THREE.BoxGeometry(trussW, 0.75, 2.2)), steelMat);
    botChord.position.set(0, 7.6, 0);
    const ovLight = new THREE.Mesh(track(new THREE.BoxGeometry(trussW * 0.72, 0.25, 0.4)), sodiumLightMat);
    ovLight.position.set(0, 7.2, 0);
    ovG.add(ovL, ovR, topChord, botChord, ovLight);
    group.add(ovG);
  }

  // Rosewood Park: Collegiate Clocktower Halls & Multi-Bank Stadium Floodlights
  if (trackId === 'rosewood_park') {
    const brickMat = track(new THREE.MeshStandardMaterial({ color: '#7C2D12', roughness: 0.85 }));
    const roofSlateMat = track(new THREE.MeshStandardMaterial({ color: '#1E293B', roughness: 0.65 }));
    const winGlowMat = track(
      new THREE.MeshStandardMaterial({ color: '#FEF3C7', emissive: new THREE.Color('#F59E0B'), emissiveIntensity: 1.5 }),
    );
    const floodMat = track(
      new THREE.MeshStandardMaterial({ color: '#FEF9C3', emissive: new THREE.Color('#FDE047'), emissiveIntensity: 3.4 }),
    );
    [0.14, 0.36, 0.72, 0.86].forEach((prog, idx) => {
      const s = samples[Math.floor(SAMPLE_COUNT * prog)];
      const side = idx % 2 === 0 ? -1 : 1;
      const rx = s.point.x + s.right.x * side * (barrierHalfWidth + 36);
      const rz = s.point.z + s.right.z * side * (barrierHalfWidth + 36);
      if (!tryPlaceStructure(rx, rz, 20, barrierHalfWidth + 28, 4)) return;
      const ry = sampleTerrainInfo(rx, rz).height - 1.5;
      const yaw = Math.atan2(-s.tangent.x, -s.tangent.z);
      const quad = new THREE.Group();
      quad.position.set(rx, ry, rz);
      quad.rotation.y = yaw;
      const hall = new THREE.Mesh(track(new THREE.BoxGeometry(28, 15, 18)), brickMat);
      hall.position.y = 7.5;
      const gable = new THREE.Mesh(track(new THREE.CylinderGeometry(0, 16, 7.5, 4)), roofSlateMat);
      gable.rotation.y = Math.PI / 4;
      gable.scale.set(1.25, 1, 0.85);
      gable.position.y = 18.6;
      const winBand = new THREE.Mesh(track(new THREE.BoxGeometry(28.2, 2.6, 14)), winGlowMat);
      winBand.position.y = 9.5;
      quad.add(hall, gable, winBand);
      if (idx === 0 || idx === 2) {
        const bellTower = new THREE.Mesh(track(new THREE.BoxGeometry(7, 26, 7)), brickMat);
        bellTower.position.set(0, 19, 0);
        const spire = new THREE.Mesh(track(new THREE.ConeGeometry(5.2, 10.5, 4)), roofSlateMat);
        spire.rotation.y = Math.PI / 4;
        spire.position.set(0, 36.8, 0);
        const clockFace = new THREE.Mesh(track(new THREE.BoxGeometry(3.8, 3.8, 7.2)), winGlowMat);
        clockFace.position.set(0, 27.5, 0);
        quad.add(bellTower, spire, clockFace);
      }
      group.add(quad);

      const poleX = rx + s.right.x * side * 29;
      const poleZ = rz + s.right.z * side * 29;
      if (tryPlaceStructure(poleX, poleZ, 5, barrierHalfWidth + 16, 2)) {
        const pole = new THREE.Mesh(track(new THREE.CylinderGeometry(0.45, 0.72, 34, 8)), steelMat);
        pole.position.set(poleX, ry + 17, poleZ);
        const headBar = new THREE.Mesh(track(new THREE.BoxGeometry(8.6, 0.6, 1.2)), steelMat);
        headBar.position.set(poleX, ry + 33.8, poleZ);
        headBar.rotation.y = yaw;
        const panel = new THREE.Mesh(track(new THREE.BoxGeometry(7.8, 3.2, 0.85)), floodMat);
        panel.position.set(poleX, ry + 34.4, poleZ);
        panel.rotation.y = yaw;
        group.add(pole, headBar, panel);
      }
    });
  }

  // Silverton Pass: Hyperbolic Cooling Towers, Blast Furnaces & Overhead Truss Pipe Bridges
  if (trackId === 'silverton_pass') {
    const foundryMat = track(new THREE.MeshStandardMaterial({ color: '#3F3A36', roughness: 0.7, metalness: 0.42 }));
    const coolProfile = [
      new THREE.Vector2(15.5, 0),
      new THREE.Vector2(13.2, 10),
      new THREE.Vector2(10.8, 22),
      new THREE.Vector2(10.3, 33),
      new THREE.Vector2(11.8, 46),
      new THREE.Vector2(12.3, 47.5),
      new THREE.Vector2(11.1, 47.5),
      new THREE.Vector2(9.6, 33),
    ];
    const coolGeo = track(new THREE.LatheGeometry(coolProfile, 22));
    const chimneyGeo = track(new THREE.CylinderGeometry(1.7, 3.2, 66, 12));
    const ringGlowMat = track(
      new THREE.MeshStandardMaterial({ color: '#FB923C', emissive: new THREE.Color('#EA580C'), emissiveIntensity: 3.4 }),
    );
    foundryRingGlowMat = ringGlowMat;
    [0.14, 0.42, 0.72].forEach((prog, idx) => {
      const s = samples[Math.floor(SAMPLE_COUNT * prog)];
      const side = idx === 1 ? -1 : 1;
      const sx = s.point.x + s.right.x * side * 52;
      const sz = s.point.z + s.right.z * side * 52;
      if (!tryPlaceStructure(sx, sz, 20, barrierHalfWidth + 30, 4)) return;
      const baseH = sampleTerrainInfo(sx, sz).height - 1.5;
      const plinth = new THREE.Mesh(track(new THREE.CylinderGeometry(17, 18, 3.5, 22)), concreteStructMat);
      plinth.position.set(sx, baseH + 1.75, sz);
      const tower = new THREE.Mesh(coolGeo, foundryMat);
      tower.position.set(sx, baseH + 2.5, sz);
      const glowBand = new THREE.Mesh(track(new THREE.TorusGeometry(11.7, 0.5, 8, 24)), ringGlowMat);
      glowBand.rotation.x = Math.PI / 2;
      glowBand.position.set(sx, baseH + 49.5, sz);
      group.add(plinth, tower, glowBand);

      const stackX = sx + s.right.x * side * 30;
      const stackZ = sz + s.right.z * side * 30;
      if (tryPlaceStructure(stackX, stackZ, 6, barrierHalfWidth + 18, 3)) {
        const stack = new THREE.Mesh(chimneyGeo, steelMat);
        stack.position.set(stackX, baseH + 33, stackZ);
        const stackBand = new THREE.Mesh(track(new THREE.CylinderGeometry(2.0, 2.0, 2.8, 12)), ringGlowMat);
        stackBand.position.set(stackX, baseH + 60, stackZ);
        group.add(stack, stackBand);
      }
    });

    // Overhead Steel Pipe Bridges across highway (conflict-checked against tunnels & shortcut portals)
    [0.18, 0.62].forEach((prog) => {
      const pIdx = resolveClearIdx(prog, 8);
      reserveIdx(pIdx);
      const s = samples[pIdx];
      const spLX = s.point.x - s.right.x * (barrierHalfWidth + 1.25);
      const spLZ = s.point.z - s.right.z * (barrierHalfWidth + 1.25);
      const spRX = s.point.x + s.right.x * (barrierHalfWidth + 1.25);
      const spRZ = s.point.z + s.right.z * (barrierHalfWidth + 1.25);
      placedStructures.push({ x: spLX, z: spLZ, r: 3.0 });
      placedStructures.push({ x: spRX, z: spRZ, r: 3.0 });
      addObstacle(spLX, s.point.y - 1.5, spLZ, 1.0, 15, 'pillar');
      addObstacle(spRX, s.point.y - 1.5, spRZ, 1.0, 15, 'pillar');
      const pg = new THREE.Group();
      pg.position.copy(s.point);
      pg.rotation.y = Math.atan2(-s.tangent.x, -s.tangent.z);
      const postG = track(new THREE.BoxGeometry(1.5, 13.5, 1.5));
      const pL = new THREE.Mesh(postG, steelMat);
      pL.position.set(-barrierHalfWidth - 1.25, 6.2, 0);
      const pR = new THREE.Mesh(postG, steelMat);
      pR.position.set(barrierHalfWidth + 1.25, 6.2, 0);
      const spanW = barrierHalfWidth * 2 + 4.8;
      const pipeGeo = track(new THREE.CylinderGeometry(1.05, 1.05, spanW, 12));
      pipeGeo.rotateZ(Math.PI / 2);
      const pipe1 = new THREE.Mesh(pipeGeo, foundryMat);
      pipe1.position.set(0, 11.2, -1.25);
      const pipe2 = new THREE.Mesh(pipeGeo, foundryMat);
      pipe2.position.set(0, 11.2, 1.25);
      const catwalk = new THREE.Mesh(track(new THREE.BoxGeometry(spanW, 0.45, 3.6)), steelMat);
      catwalk.position.set(0, 9.8, 0);
      pg.add(pL, pR, catwalk, pipe1, pipe2);
      group.add(pg);
    });
  }

  // Downtown Labyrinth: Elevated Metro Monorail Overpasses, Streamlined Skyway Bullet Train & Neon Strips
  if (trackId === 'downtown_labyrinth') {
    const neonMat = track(
      new THREE.MeshStandardMaterial({ color: '#38BDF8', emissive: new THREE.Color('#0284C7'), emissiveIntensity: 3.2 }),
    );
    const trainBodyMat = track(new THREE.MeshStandardMaterial({ color: '#CBD5E1', roughness: 0.36, metalness: 0.68 }));
    const trainWinMat = track(
      new THREE.MeshStandardMaterial({ color: '#E0F2FE', emissive: new THREE.Color('#38BDF8'), emissiveIntensity: 3.5 }),
    );
    [0.19, 0.77].forEach((prog, idx) => {
      const mIdx = resolveClearIdx(prog, 12, true);
      const s = samples[mIdx];
      // Verify wide monorail deck (±(barrierHalfWidth + 32)) clears all shortcuts and non-local road loops
      let spanClear = true;
      for (let lat = -(barrierHalfWidth + 32); lat <= barrierHalfWidth + 32; lat += 8) {
        const wx = s.point.x + s.right.x * lat;
        const wz = s.point.z + s.right.z * lat;
        if (!isClearOfShortcuts(wx, wz, 8.0)) {
          spanClear = false;
          break;
        }
        if (Math.abs(lat) > barrierHalfWidth + 4) {
          for (let oi = 0; oi < SAMPLE_COUNT; oi += 3) {
            if (idxDist(mIdx, oi) < 14) continue;
            const os = samples[oi];
            if (Math.abs(os.point.y - s.point.y) < 18 && Math.hypot(wx - os.point.x, wz - os.point.z) < barrierHalfWidth + 6.0) {
              spanClear = false;
              break;
            }
          }
        }
        if (!spanClear) break;
      }
      if (!spanClear) return;
      reserveIdx(mIdx);
      for (const footLat of [-36, -18, 0, 18, 36]) {
        placedStructures.push({
          x: s.point.x + s.right.x * footLat,
          z: s.point.z + s.right.z * footLat,
          r: 12,
        });
      }
      addObstacle(s.point.x - s.right.x * (barrierHalfWidth + 1.5), s.point.y - 4, s.point.z - s.right.z * (barrierHalfWidth + 1.5), 1.35, 16, 'pillar');
      addObstacle(s.point.x + s.right.x * (barrierHalfWidth + 1.5), s.point.y - 4, s.point.z + s.right.z * (barrierHalfWidth + 1.5), 1.35, 16, 'pillar');
      const mg = new THREE.Group();
      mg.position.copy(s.point);
      mg.rotation.y = Math.atan2(-s.tangent.x, -s.tangent.z);
      const colG = track(new THREE.BoxGeometry(2.0, 16, 2.4));
      const cL = new THREE.Mesh(colG, concreteStructMat);
      cL.position.set(-barrierHalfWidth - 1.5, 4, 0);
      const cR = new THREE.Mesh(colG, concreteStructMat);
      cR.position.set(barrierHalfWidth + 1.5, 4, 0);
      const deck = new THREE.Mesh(track(new THREE.BoxGeometry(barrierHalfWidth * 2 + 64, 1.8, 5.4)), concreteStructMat);
      deck.position.set(0, 11.6, 0);
      const strip = new THREE.Mesh(track(new THREE.BoxGeometry(barrierHalfWidth * 2 + 60, 0.38, 5.6)), neonMat);
      strip.position.set(0, 10.9, 0);
      mg.add(cL, cR, deck, strip);

      if (idx === 0) {
        const trainGroup = new THREE.Group();
        trainGroup.position.set(0, 13.6, 0);
        const carGeo = track(new THREE.BoxGeometry(9.6, 2.25, 2.85));
        const roofGeo = track(new THREE.BoxGeometry(9.4, 0.45, 2.2));
        const winGeo = track(new THREE.BoxGeometry(8.2, 0.78, 2.98));
        const bogieGeo = track(new THREE.BoxGeometry(7.2, 0.55, 2.2));
        [-10.4, 0, 10.4].forEach((cx) => {
          const car = new THREE.Mesh(carGeo, trainBodyMat);
          car.position.x = cx;
          const roof = new THREE.Mesh(roofGeo, steelMat);
          roof.position.set(cx, 1.25, 0);
          const win = new THREE.Mesh(winGeo, trainWinMat);
          win.position.set(cx, 0.28, 0);
          const bogie = new THREE.Mesh(bogieGeo, steelMat);
          bogie.position.set(cx, -1.0, 0);
          trainGroup.add(car, roof, win, bogie);
        });
        const noseConeGeo = track(new THREE.ConeGeometry(1.5, 3.6, 6));
        noseConeGeo.rotateZ(-Math.PI / 2);
        const noseF = new THREE.Mesh(noseConeGeo, trainBodyMat);
        noseF.position.set(17.0, -0.1, 0);
        const noseR = new THREE.Mesh(noseConeGeo, trainBodyMat);
        noseR.rotation.y = Math.PI;
        noseR.position.set(-17.0, -0.1, 0);
        trainGroup.add(noseF, noseR);
        mg.add(trainGroup);
        monorailTrain = { mesh: trainGroup, span: barrierHalfWidth + 18 };
      }

      group.add(mg);
    });
  }

  // Heritage Forest: Covered Timber Warren-Truss Bridges (Clear of shortcut portals)
  if (trackId === 'heritage_forest') {
    const timberMat = track(new THREE.MeshStandardMaterial({ color: '#5C3A21', roughness: 0.86 }));
    const trussSlateMat = track(new THREE.MeshStandardMaterial({ color: '#27272A', roughness: 0.78 }));
    [0.20, 0.78].forEach((prog) => {
      const aIdx = resolveClearIdx(prog, 8);
      reserveIdx(aIdx);
      const s = samples[aIdx];
      const hLX = s.point.x - s.right.x * (barrierHalfWidth + 0.72);
      const hLZ = s.point.z - s.right.z * (barrierHalfWidth + 0.72);
      const hRX = s.point.x + s.right.x * (barrierHalfWidth + 0.72);
      const hRZ = s.point.z + s.right.z * (barrierHalfWidth + 0.72);
      placedStructures.push({ x: hLX, z: hLZ, r: 3.2 });
      placedStructures.push({ x: hRX, z: hRZ, r: 3.2 });
      addObstacle(hLX, s.point.y - 1.5, hLZ, 0.62, 13, 'monument');
      addObstacle(hRX, s.point.y - 1.5, hRZ, 0.62, 13, 'monument');
      const ag = new THREE.Group();
      ag.position.copy(s.point);
      ag.rotation.y = Math.atan2(-s.tangent.x, -s.tangent.z);
      const post = track(new THREE.BoxGeometry(1.2, 11.4, 1.4));
      const pL = new THREE.Mesh(post, timberMat);
      pL.position.set(-barrierHalfWidth - 0.72, 4.7, 0);
      const pR = new THREE.Mesh(post, timberMat);
      pR.position.set(barrierHalfWidth + 0.72, 4.7, 0);
      const beam = new THREE.Mesh(track(new THREE.BoxGeometry(barrierHalfWidth * 2 + 3.4, 1.5, 4.4)), timberMat);
      beam.position.set(0, 10.2, 0);
      const pitchL = new THREE.Mesh(track(new THREE.BoxGeometry(barrierHalfWidth + 2.4, 0.45, 5.2)), trussSlateMat);
      pitchL.position.set(-(barrierHalfWidth + 1.2) * 0.5, 11.8, 0);
      pitchL.rotation.z = 0.22;
      const pitchR = new THREE.Mesh(track(new THREE.BoxGeometry(barrierHalfWidth + 2.4, 0.45, 5.2)), trussSlateMat);
      pitchR.position.set((barrierHalfWidth + 1.2) * 0.5, 11.8, 0);
      pitchR.rotation.z = -0.22;
      ag.add(pL, pR, beam, pitchL, pitchR);
      group.add(ag);
    });
  }

  // Canyon & Blackridge Summit: Timber Trestles, Canyon Red-Rock Arch & Summit Observatory
  if (isCanyonOrSummit) {
    const timberMat = track(new THREE.MeshStandardMaterial({ color: '#5C3A21', roughness: 0.88, metalness: 0.08 }));
    [0.22, 0.67].forEach((prog) => {
      const aIdx = resolveClearIdx(prog, 8);
      reserveIdx(aIdx);
      const s = samples[aIdx];
      const cLX = s.point.x - s.right.x * (barrierHalfWidth + 0.72);
      const cLZ = s.point.z - s.right.z * (barrierHalfWidth + 0.72);
      const cRX = s.point.x + s.right.x * (barrierHalfWidth + 0.72);
      const cRZ = s.point.z + s.right.z * (barrierHalfWidth + 0.72);
      placedStructures.push({ x: cLX, z: cLZ, r: 3.2 });
      placedStructures.push({ x: cRX, z: cRZ, r: 3.2 });
      addObstacle(cLX, s.point.y - 1.5, cLZ, 0.62, 13, 'monument');
      addObstacle(cRX, s.point.y - 1.5, cRZ, 0.62, 13, 'monument');
      const archG = new THREE.Group();
      archG.position.copy(s.point);
      archG.rotation.y = Math.atan2(-s.tangent.x, -s.tangent.z);
      const sidePost = track(new THREE.BoxGeometry(1.15, 11.6, 1.2));
      const pL = new THREE.Mesh(sidePost, timberMat);
      pL.position.set(-barrierHalfWidth - 0.72, 4.8, 0);
      const pR = new THREE.Mesh(sidePost, timberMat);
      pR.position.set(barrierHalfWidth + 0.72, 4.8, 0);
      const topBeam = new THREE.Mesh(track(new THREE.BoxGeometry(barrierHalfWidth * 2 + 3.0, 1.4, 1.4)), timberMat);
      topBeam.position.set(0, 10.2, 0);
      const kneeGeo = track(new THREE.BoxGeometry(4.2, 0.65, 0.75));
      const kneeL = new THREE.Mesh(kneeGeo, timberMat);
      kneeL.position.set(-barrierHalfWidth + 0.9, 9.1, 0);
      kneeL.rotation.z = 0.72;
      const kneeR = new THREE.Mesh(kneeGeo, timberMat);
      kneeR.position.set(barrierHalfWidth - 0.9, 9.1, 0);
      kneeR.rotation.z = -0.72;
      archG.add(pL, pR, topBeam, kneeL, kneeR);
      group.add(archG);
    });

    if (trackId === 'rosewood_canyon') {
      const sandstoneMat = track(new THREE.MeshStandardMaterial({ color: '#9A4824', roughness: 0.94 }));
      const mesaS = samples[Math.floor(SAMPLE_COUNT * 0.62)];
      const mx = mesaS.point.x + mesaS.right.x * 54;
      const mz = mesaS.point.z + mesaS.right.z * 54;
      if (tryPlaceStructure(mx, mz, 24, barrierHalfWidth + 28, 5)) {
        const my = sampleTerrainInfo(mx, mz).height - 2.0;
        const archMesa = new THREE.Group();
        archMesa.position.set(mx, my, mz);
        archMesa.rotation.y = Math.atan2(-mesaS.tangent.x, -mesaS.tangent.z) + 0.35;
        const pillarGeo = track(new THREE.CylinderGeometry(5.5, 9.5, 32, 8));
        const p1 = new THREE.Mesh(pillarGeo, sandstoneMat);
        p1.position.set(-14, 16, 0);
        const p2 = new THREE.Mesh(pillarGeo, sandstoneMat);
        p2.position.set(14, 16, 0);
        const lintel = new THREE.Mesh(track(new THREE.DodecahedronGeometry(16, 1)), sandstoneMat);
        lintel.scale.set(1.5, 0.45, 0.62);
        lintel.position.set(0, 31, 0);
        archMesa.add(p1, p2, lintel);
        group.add(archMesa);
      }
    }

    if (trackId === 'blackridge_summit') {
      const obsS = samples[Math.floor(SAMPLE_COUNT * 0.28)];
      const ox = obsS.point.x - obsS.right.x * 58;
      const oz = obsS.point.z - obsS.right.z * 58;
      if (tryPlaceStructure(ox, oz, 24, barrierHalfWidth + 30, 5)) {
        const oy = sampleTerrainInfo(ox, oz).height - 2.0;
        const obsMat = track(new THREE.MeshStandardMaterial({ color: '#E2E8F0', roughness: 0.4, metalness: 0.38 }));
        const obsGroup = new THREE.Group();
        obsGroup.position.set(ox, oy, oz);
        obsGroup.rotation.y = Math.atan2(-obsS.tangent.x, -obsS.tangent.z);

        const terrace = new THREE.Mesh(track(new THREE.CylinderGeometry(20, 22, 4.5, 18)), concreteStructMat);
        terrace.position.y = 2.25;
        const base = new THREE.Mesh(track(new THREE.CylinderGeometry(16, 17.5, 16, 18)), obsMat);
        base.position.y = 12;
        const ringBand = new THREE.Mesh(track(new THREE.CylinderGeometry(16.6, 16.6, 1.8, 18)), steelMat);
        ringBand.position.y = 19.6;
        const dome = new THREE.Mesh(track(new THREE.SphereGeometry(15.5, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.5)), obsMat);
        dome.position.y = 20;
        const slit = new THREE.Mesh(track(new THREE.BoxGeometry(3.8, 12, 16)), steelMat);
        slit.position.set(0, 26, 6);
        const scope = new THREE.Mesh(track(new THREE.CylinderGeometry(1.5, 1.8, 18, 12)), steelMat);
        scope.rotation.x = Math.PI * 0.32;
        scope.position.set(0, 29, 10.5);
        obsGroup.add(terrace, base, ringBand, dome, slit, scope);
        group.add(obsGroup);

        const mastX = ox - obsS.right.x * 36;
        const mastZ = oz - obsS.right.z * 36;
        if (tryPlaceStructure(mastX, mastZ, 7, barrierHalfWidth + 16, 3)) {
          const mast = new THREE.Mesh(track(new THREE.CylinderGeometry(0.42, 1.15, 48, 8)), steelMat);
          mast.position.set(mastX, oy + 24, mastZ);
          const dish = new THREE.Mesh(track(new THREE.ConeGeometry(4.2, 2.2, 14)), obsMat);
          dish.rotation.x = Math.PI * 0.68;
          dish.position.set(mastX, oy + 38, mastZ + 1.4);
          group.add(mast, dish);
        }
      }
    }
  }

  // --- 5. Start / Finish Steel Gantry + Road-Conformal Finish Line & Starting Grid ---
  const buildRoadConformalQuad = (
    backOffsetM: number,
    frontOffsetM: number,
    latLeft: number,
    latRight: number,
    surfaceHeightOffset = 0.056,
  ): THREE.BufferGeometry => {
    const sBack = sampleTrackAtSignedOffset(samples, totalLength, backOffsetM);
    const sFront = sampleTrackAtSignedOffset(samples, totalLength, frontOffsetM);
    const bSin = Math.sin(sBack.bankAngle);
    const fSin = Math.sin(sFront.bankAngle);

    const blX = sBack.point.x + sBack.right.x * latLeft;
    const blY = sBack.point.y + surfaceHeightOffset + latLeft * bSin;
    const blZ = sBack.point.z + sBack.right.z * latLeft;

    const brX = sBack.point.x + sBack.right.x * latRight;
    const brY = sBack.point.y + surfaceHeightOffset + latRight * bSin;
    const brZ = sBack.point.z + sBack.right.z * latRight;

    const flX = sFront.point.x + sFront.right.x * latLeft;
    const flY = sFront.point.y + surfaceHeightOffset + latLeft * fSin;
    const flZ = sFront.point.z + sFront.right.z * latLeft;

    const frX = sFront.point.x + sFront.right.x * latRight;
    const frY = sFront.point.y + surfaceHeightOffset + latRight * fSin;
    const frZ = sFront.point.z + sFront.right.z * latRight;

    const geo = track(new THREE.BufferGeometry());
    geo.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(
        [blX, blY, blZ, brX, brY, brZ, flX, flY, flZ, frX, frY, frZ],
        3,
      ),
    );
    geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 1, 1], 2));
    geo.setIndex([0, 1, 2, 1, 3, 2]);
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    return geo;
  };

  const startSample = samples[0];
  const gantryGroup = new THREE.Group();
  gantryGroup.position.copy(startSample.point);
  gantryGroup.rotation.set(
    startSample.slopePitch,
    Math.atan2(-startSample.tangent.x, -startSample.tangent.z),
    startSample.bankAngle,
    'YXZ',
  );

  const pillarGeo = track(new THREE.BoxGeometry(1.1, 9.2, 1.1));
  const pLeft = new THREE.Mesh(pillarGeo, steelMat);
  pLeft.position.set(-barrierHalfWidth - 0.72, 4.6, 0);
  const pRight = new THREE.Mesh(pillarGeo, steelMat);
  pRight.position.set(barrierHalfWidth + 0.72, 4.6, 0);
  addObstacle(
    startSample.point.x - startSample.right.x * (barrierHalfWidth + 0.72),
    startSample.point.y,
    startSample.point.z - startSample.right.z * (barrierHalfWidth + 0.72),
    0.62,
    9.5,
    'pillar',
  );
  addObstacle(
    startSample.point.x + startSample.right.x * (barrierHalfWidth + 0.72),
    startSample.point.y,
    startSample.point.z + startSample.right.z * (barrierHalfWidth + 0.72),
    0.62,
    9.5,
    'pillar',
  );

  // Glowing cyan/gold pylon edge strips & tall checkered finish flag pylons
  const pillarLedMat = track(
    new THREE.MeshBasicMaterial({ color: '#22D3EE' }),
  );
  const pillarLedGeo = track(new THREE.BoxGeometry(0.18, 7.6, 1.18));
  const ledL = new THREE.Mesh(pillarLedGeo, pillarLedMat);
  ledL.position.set(-barrierHalfWidth - 0.14, 4.5, 0);
  const ledR = new THREE.Mesh(pillarLedGeo, pillarLedMat);
  ledR.position.set(barrierHalfWidth + 0.14, 4.5, 0);

  const finishLineTex = track(createCheckeredFinishLineTexture(maxAnisotropy));
  finishLineTex.repeat.set(Math.max(1, Math.round(roadHalfWidth / 6.5)), 1);
  const flagFinGeo = track(new THREE.BoxGeometry(0.28, 2.6, 1.8));
  const flagFinMat = track(
    new THREE.MeshStandardMaterial({
      map: finishLineTex,
      roughness: 0.35,
      emissive: new THREE.Color('#FACC15'),
      emissiveIntensity: 0.22,
    }),
  );
  const finL = new THREE.Mesh(flagFinGeo, flagFinMat);
  finL.position.set(-barrierHalfWidth - 0.72, 10.4, 0);
  const finR = new THREE.Mesh(flagFinGeo, flagFinMat);
  finR.position.set(barrierHalfWidth + 0.72, 10.4, 0);

  const trussGeo = track(new THREE.BoxGeometry(barrierHalfWidth * 2 + 3.0, 2.4, 1.2));
  const bannerTex = track(createStartBannerTexture(maxAnisotropy));
  const bannerMat = track(
    new THREE.MeshStandardMaterial({
      map: bannerTex,
      roughness: 0.32,
      emissive: new THREE.Color('#F59E0B'),
      emissiveIntensity: 0.32,
    }),
  );
  const truss = new THREE.Mesh(trussGeo, [steelMat, steelMat, steelMat, steelMat, bannerMat, bannerMat]);
  truss.position.set(0, 8.1, 0);

  // Full-width track-conformal Checkered Finish Line (flush to road slope & banking, zero gaps)
  const finishGeo = buildRoadConformalQuad(-1.95, 1.95, -roadHalfWidth, roadHalfWidth, 0.056);
  const finishMat = track(
    new THREE.MeshStandardMaterial({
      map: finishLineTex,
      roughness: 0.42,
      metalness: 0.12,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    }),
  );
  const finishStrip = new THREE.Mesh(finishGeo, finishMat);
  finishStrip.receiveShadow = true;
  group.add(finishStrip);

  // Track-conformal Beginning Launch Threshold ("START // LAUNCH GRID") right ahead of Pole P1
  const launchLineTex = track(createLaunchLineTexture(maxAnisotropy));
  const launchLineGeo = buildRoadConformalQuad(-5.5, -3.6, -roadHalfWidth * 0.96, roadHalfWidth * 0.96, 0.056);
  const launchLineMat = track(
    new THREE.MeshBasicMaterial({
      map: launchLineTex,
      transparent: true,
      opacity: 0.96,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
  );
  group.add(new THREE.Mesh(launchLineGeo, launchLineMat));

  // 4 Track-Conformal Starting Grid U-Box Stalls (P1..P4) aligned 1:1 with getStartingGridSlotPose
  const gridTrackRef = { samples, totalLength, roadHalfWidth };
  for (let gSlot = 0; gSlot < 4; gSlot++) {
    const slotPose = getStartingGridSlotPose(gridTrackRef, gSlot);
    const stallTex = track(createGridStallTexture(maxAnisotropy, `P${gSlot + 1}`, gSlot === 0));
    const centerOff = -slotPose.distanceBehindStartM;
    const stallGeo = buildRoadConformalQuad(
      centerOff - 2.6,
      centerOff + 2.6,
      slotPose.lateralOffset - 1.72,
      slotPose.lateralOffset + 1.72,
      0.055,
    );
    const stallMat = track(
      new THREE.MeshBasicMaterial({
        map: stallTex,
        transparent: true,
        opacity: 0.96,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }),
    );
    group.add(new THREE.Mesh(stallGeo, stallMat));
  }

  // 5-Pod Starting Signal Light Housing solidly mounted to overhead Gantry Truss via twin steel struts
  const lightBox = new THREE.Mesh(track(new THREE.BoxGeometry(7.6, 1.05, 0.72)), steelMat);
  lightBox.position.set(0, 6.2, 0.48);
  const lightStrutGeo = track(new THREE.BoxGeometry(0.32, 1.25, 0.45));
  const lightStrutL = new THREE.Mesh(lightStrutGeo, steelMat);
  lightStrutL.position.set(-2.35, 6.82, 0.35);
  const lightStrutR = new THREE.Mesh(lightStrutGeo, steelMat);
  lightStrutR.position.set(2.35, 6.82, 0.35);

  const podGeo = track(new THREE.CylinderGeometry(0.28, 0.28, 0.18, 12));
  podGeo.rotateX(Math.PI / 2);
  [-2.6, -1.3, 0, 1.3, 2.6].forEach((px) => {
    const podMat = track(
      new THREE.MeshStandardMaterial({
        color: '#450A0A',
        emissive: new THREE.Color('#EF4444'),
        emissiveIntensity: 0.3,
      }),
    );
    gantryPodMats.push(podMat);
    const pod = new THREE.Mesh(podGeo, podMat);
    pod.position.set(px, 6.2, 0.88);
    gantryGroup.add(pod);
  });

  gantryGroup.add(pLeft, pRight, ledL, ledR, finL, finR, truss, lightBox, lightStrutL, lightStrutR);
  group.add(gantryGroup);

  // --- 6. Overhead Interstate Highway Signs & Billboards (Conflict-Checked) ---
  const signSpecs = [
    { prog: 0.16, title: `ROUTE · ${trackId.replace('_', ' ').toUpperCase()}`, sub: 'RADAR & SHORTCUT SECTOR' },
    { prog: 0.43, title: 'ROCKPORT EXPRESSWAY', sub: 'PURSUIT INTERCEPT ZONE' },
    { prog: 0.88, title: 'FINISH SECTOR AHEAD', sub: 'MAINTAIN APEX SPEED' },
  ];
  const hwBeamGeo = track(new THREE.BoxGeometry(barrierHalfWidth * 2 + 2.8, 0.48, 0.48));
  const hwSignGeo = track(new THREE.BoxGeometry(10.8, 3.6, 0.32));

  signSpecs.forEach((sp) => {
    const sIdx = resolveClearIdx(sp.prog, 10);
    reserveIdx(sIdx);
    const s = samples[sIdx];
    const sg = new THREE.Group();
    sg.position.copy(s.point);
    sg.rotation.y = Math.atan2(-s.tangent.x, -s.tangent.z);

    const pL = new THREE.Mesh(pillarGeo, steelMat);
    pL.position.set(-barrierHalfWidth - 0.72, 4.5, 0);
    const pR = new THREE.Mesh(pillarGeo, steelMat);
    pR.position.set(barrierHalfWidth + 0.72, 4.5, 0);
    addObstacle(s.point.x - s.right.x * (barrierHalfWidth + 0.72), s.point.y, s.point.z - s.right.z * (barrierHalfWidth + 0.72), 0.62, 9.5, 'pillar');
    addObstacle(s.point.x + s.right.x * (barrierHalfWidth + 0.72), s.point.y, s.point.z + s.right.z * (barrierHalfWidth + 0.72), 0.62, 9.5, 'pillar');
    const beam = new THREE.Mesh(hwBeamGeo, steelMat);
    beam.position.set(0, 8.2, 0);

    const sTex = track(createHighwaySignTexture(sp.title, sp.sub, maxAnisotropy));
    const sMat = track(
      new THREE.MeshStandardMaterial({
        map: sTex,
        roughness: 0.4,
        emissive: new THREE.Color('#064E3B'),
        emissiveIntensity: 0.3,
      }),
    );
    const signBoard = new THREE.Mesh(hwSignGeo, [steelMat, steelMat, steelMat, steelMat, sMat, sMat]);
    signBoard.position.set(0, 7.5, 0);
    sg.add(pL, pR, beam, signBoard);
    group.add(sg);
  });

  const bbTex = track(createBillboardTexture(maxAnisotropy));
  const bbMat = track(
    new THREE.MeshStandardMaterial({
      map: bbTex,
      roughness: 0.4,
      emissive: new THREE.Color('#F59E0B'),
      emissiveIntensity: 0.2,
    }),
  );
  const bbGeo = track(new THREE.BoxGeometry(12.2, 5.4, 0.48));
  [0.19, 0.64, 0.84].forEach((prog, i) => {
    const sIdx = resolveClearIdx(prog, 8);
    const s = samples[sIdx];
    const side = i % 2 === 0 ? 1 : -1;
    const bbX = s.point.x + s.right.x * side * (barrierHalfWidth + 7.2);
    const bbZ = s.point.z + s.right.z * side * (barrierHalfWidth + 7.2);
    if (!tryPlaceStructure(bbX, bbZ, 8, barrierHalfWidth + 5.5, 2.0)) return;
    reserveIdx(sIdx);
    addObstacle(bbX, s.point.y, bbZ, 0.85, 9.0, 'pillar');
    const bb = new THREE.Group();
    bb.position.set(bbX, s.point.y, bbZ);
    bb.rotation.y = Math.atan2(-s.tangent.x, -s.tangent.z) + (side === 1 ? -0.35 : 0.35);
    const post = new THREE.Mesh(track(new THREE.CylinderGeometry(0.42, 0.52, 8.5, 10)), steelMat);
    post.position.y = 4.25;
    const sign = new THREE.Mesh(bbGeo, [steelMat, steelMat, steelMat, steelMat, bbMat, bbMat]);
    sign.position.y = 9.5;
    bb.add(post, sign);
    group.add(bb);
  });

  // --- 7. Speed Traps (Conflict-Checked Outside Tunnels & Tollbooths) ---
  const speedTraps: SpeedTrap[] = [];
  const trapProgs = [0.13, 0.52, 0.82];
  const trapTargets = [175, 215, 195];
  const trapPostGeo = track(new THREE.BoxGeometry(0.42, 5.8, 0.42));
  const trapBarGeo = track(new THREE.BoxGeometry(barrierHalfWidth * 2 + 1.4, 0.45, 0.45));

  trapProgs.forEach((prog, i) => {
    const idx = resolveClearIdx(prog, 10);
    reserveIdx(idx);
    const s = samples[idx];
    const trapG = new THREE.Group();
    trapG.position.copy(s.point);
    trapG.rotation.y = Math.atan2(-s.tangent.x, -s.tangent.z);

    const postL = new THREE.Mesh(trapPostGeo, steelMat);
    postL.position.set(-barrierHalfWidth - 0.65, 2.9, 0);
    const postR = new THREE.Mesh(trapPostGeo, steelMat);
    postR.position.set(barrierHalfWidth + 0.65, 2.9, 0);
    addObstacle(s.point.x - s.right.x * (barrierHalfWidth + 0.65), s.point.y, s.point.z - s.right.z * (barrierHalfWidth + 0.65), 0.45, 6.0, 'pillar');
    addObstacle(s.point.x + s.right.x * (barrierHalfWidth + 0.65), s.point.y, s.point.z + s.right.z * (barrierHalfWidth + 0.65), 0.45, 6.0, 'pillar');

    const flashMat = track(
      new THREE.MeshStandardMaterial({
        color: '#06B6D4',
        emissive: new THREE.Color('#06B6D4'),
        emissiveIntensity: 2.2,
      }),
    );
    const flashBar = new THREE.Mesh(trapBarGeo, flashMat);
    flashBar.position.set(0, 5.65, 0);

    // Dual Police Radar Camera Pods mounted on overhead crossbar
    const camBoxGeo = track(new THREE.BoxGeometry(0.85, 0.65, 1.15));
    const camL = new THREE.Mesh(camBoxGeo, steelMat);
    camL.position.set(-roadHalfWidth * 0.48, 5.15, 0.15);
    const camR = new THREE.Mesh(camBoxGeo, steelMat);
    camR.position.set(roadHalfWidth * 0.48, 5.15, 0.15);
    const lensGeo = track(new THREE.CylinderGeometry(0.2, 0.2, 0.12, 10));
    lensGeo.rotateX(Math.PI / 2);
    const lensL = new THREE.Mesh(lensGeo, flashMat);
    lensL.position.set(-roadHalfWidth * 0.48, 5.15, 0.75);
    const lensR = new THREE.Mesh(lensGeo, flashMat);
    lensR.position.set(roadHalfWidth * 0.48, 5.15, 0.75);

    trapG.add(postL, postR, flashBar, camL, camR, lensL, lensR);
    group.add(trapG);

    speedTraps.push({
      id: i,
      position: s.point.clone(),
      tangent: s.tangent.clone(),
      progress: s.progress,
      targetKmh: trapTargets[i],
      cooldownTimer: 0,
      flashMesh: flashBar,
    });
  });

  // --- 8. Tollbooth Checkpoint Arches ---
  const tollbooths: TollboothGate[] = [];
  const tollPostGeo = track(new THREE.BoxGeometry(0.7, 6.8, 1.4));
  const tollRoofGeo = track(new THREE.BoxGeometry(barrierHalfWidth * 2 + 2.6, 1.1, 2.1));
  const tollBeaconGeo = track(new THREE.BoxGeometry(roadHalfWidth * 1.85, 0.25, 0.45));

  tollProgs.forEach((prog, idx) => {
    const s = samples[tollIndices[idx]];
    const tg = new THREE.Group();
    tg.position.copy(s.point);
    tg.rotation.y = Math.atan2(-s.tangent.x, -s.tangent.z);

    const bMat = track(
      new THREE.MeshStandardMaterial({
        color: '#38BDF8',
        emissive: new THREE.Color('#0EA5E9'),
        emissiveIntensity: 2.2,
      }),
    );

    const pL = new THREE.Mesh(tollPostGeo, steelMat);
    pL.position.set(-barrierHalfWidth - 0.65, 3.4, 0);
    const pR = new THREE.Mesh(tollPostGeo, steelMat);
    pR.position.set(barrierHalfWidth + 0.65, 3.4, 0);
    const kioskGeo = track(new THREE.BoxGeometry(1.4, 3.4, 3.4));
    const boothL = new THREE.Mesh(kioskGeo, steelMat);
    boothL.position.set(-barrierHalfWidth - 1.65, 1.7, 0);
    const boothR = new THREE.Mesh(kioskGeo, steelMat);
    boothR.position.set(barrierHalfWidth + 1.65, 1.7, 0);
    addObstacle(s.point.x - s.right.x * (barrierHalfWidth + 0.65), s.point.y, s.point.z - s.right.z * (barrierHalfWidth + 0.65), 0.45, 7.0, 'kiosk');
    addObstacle(s.point.x + s.right.x * (barrierHalfWidth + 0.65), s.point.y, s.point.z + s.right.z * (barrierHalfWidth + 0.65), 0.45, 7.0, 'kiosk');
    addObstacle(s.point.x - s.right.x * (barrierHalfWidth + 1.65), s.point.y, s.point.z - s.right.z * (barrierHalfWidth + 1.65), 0.9, 4.0, 'kiosk');
    addObstacle(s.point.x + s.right.x * (barrierHalfWidth + 1.65), s.point.y, s.point.z + s.right.z * (barrierHalfWidth + 1.65), 0.9, 4.0, 'kiosk');
    const roof = new THREE.Mesh(tollRoofGeo, steelMat);
    roof.position.set(0, 6.9, 0);
    const beacon = new THREE.Mesh(tollBeaconGeo, bMat);
    beacon.position.set(0, 6.25, 0);

    tg.add(pL, pR, boothL, boothR, roof, beacon);
    group.add(tg);

    tollbooths.push({
      id: idx,
      progress: prog,
      position: s.point.clone(),
      beaconMat: bMat,
      group: tg,
    });
  });

  // --- 9. Big-Air Concave Mega-Ramps with Neon Pylons & Landing Target Pads ---
  const ramps: TrackRamp[] = [];
  const rampTex = track(createRampChevronTexture(maxAnisotropy));
  const rampMat = track(
    new THREE.MeshStandardMaterial({
      map: rampTex,
      roughness: 0.42,
      metalness: 0.35,
      emissive: new THREE.Color('#F59E0B'),
      emissiveIntensity: 0.32,
    }),
  );
  const rampNeonMat = track(
    new THREE.MeshStandardMaterial({
      color: '#38BDF8',
      emissive: new THREE.Color('#0EA5E9'),
      emissiveIntensity: 3.4,
      roughness: 0.2,
    }),
  );
  const rampAmberGlowMat = track(
    new THREE.MeshStandardMaterial({
      color: '#FDE047',
      emissive: new THREE.Color('#F59E0B'),
      emissiveIntensity: 3.2,
      roughness: 0.2,
    }),
  );

  const rampLatOffset = Math.min(4.4, Math.max(2.6, roadHalfWidth * 0.36));
  const rampSpecs = isCanyonOrSummit
    ? [
        { prog: 0.14, lat: rampLatOffset },
        { prog: 0.33, lat: -rampLatOffset },
        { prog: 0.54, lat: rampLatOffset },
        { prog: 0.74, lat: -rampLatOffset },
        { prog: 0.90, lat: rampLatOffset * 0.88 },
      ]
    : [
        { prog: 0.14, lat: rampLatOffset },
        { prog: 0.34, lat: -rampLatOffset },
        { prog: 0.58, lat: rampLatOffset },
        { prog: 0.80, lat: -rampLatOffset },
      ];

  const rampHalfW = Math.min(3.4, Math.max(2.6, roadHalfWidth * 0.28));
  const rampLen = 14.5;
  const rampHeight = 1.85;
  const rampShape = new THREE.Shape();
  rampShape.moveTo(0, 0);
  rampShape.lineTo(rampLen, 0);
  rampShape.lineTo(rampLen, rampHeight);
  for (let seg = 7; seg >= 0; seg--) {
    const along = (seg / 8) * rampLen;
    rampShape.lineTo(along, computeRampDeckHeight(along, rampLen, rampHeight));
  }
  rampShape.closePath();

  const rampBaseGeo = track(
    new THREE.ExtrudeGeometry(rampShape, {
      depth: rampHalfW * 2,
      bevelEnabled: true,
      bevelSize: 0.05,
      bevelThickness: 0.05,
      bevelSegments: 2,
    }),
  );
  rampBaseGeo.translate(0, 0, -rampHalfW);
  rampBaseGeo.rotateY(Math.PI / 2);

  const rampRailStripGeo = track(new THREE.BoxGeometry(0.2, 0.2, rampLen * 0.96));
  const rampSkirtGeo = track(new THREE.BoxGeometry(0.24, 0.34, rampLen + 0.2));
  const rampLipBeamGeo = track(new THREE.BoxGeometry(rampHalfW * 2 + 0.28, 0.18, 0.32));
  const landingPadGeo = track(new THREE.PlaneGeometry(rampHalfW * 2.0, 7.5));
  landingPadGeo.rotateX(-Math.PI / 2);
  const landingPadMat = track(
    new THREE.MeshBasicMaterial({
      map: rampTex,
      transparent: true,
      opacity: 0.68,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );

  rampSpecs.forEach((spec, idx) => {
    let sIdx = resolveClearIdx(spec.prog, 14, true);
    // Nudge ramp placement onto a straighter road span so jumps always land cleanly down the lane
    for (let step = 0; step <= 18; step++) {
      const sign = step % 2 === 0 ? 1 : -1;
      const cand = (sIdx + Math.ceil(step / 2) * sign + SAMPLE_COUNT) % SAMPLE_COUNT;
      if (isInsideAnyTunnel(cand, 4) || isNearShortcutPortal(cand, 10)) continue;
      const tanA = samples[cand].tangent;
      const tanB = samples[(cand + 5) % SAMPLE_COUNT].tangent;
      if (tanA.x * tanB.x + tanA.z * tanB.z >= 0.94) {
        sIdx = cand;
        break;
      }
    }
    reserveIdx(sIdx);
    const s = samples[sIdx];
    const bankSlope = Math.sin(s.bankAngle);
    const pos = s.point.clone().addScaledVector(s.right, spec.lat);
    pos.y += 0.05 + spec.lat * bankSlope;

    const yaw = Math.atan2(-s.tangent.x, -s.tangent.z);
    const rampGroup = new THREE.Group();
    rampGroup.position.copy(pos);
    rampGroup.rotation.set(s.slopePitch, yaw, s.bankAngle, 'YXZ');

    const rampMesh = new THREE.Mesh(rampBaseGeo, rampMat);
    rampMesh.castShadow = true;
    rampMesh.receiveShadow = true;
    rampGroup.add(rampMesh);

    const accentMat = idx % 2 === 0 ? rampNeonMat : rampAmberGlowMat;
    // Low flush armored side skirts + LED guide rails so adjacent lanes stay 100% open and obstacle-free
    [-rampHalfW + 0.12, rampHalfW - 0.12].forEach((rx) => {
      const strip = new THREE.Mesh(rampRailStripGeo, accentMat);
      strip.position.set(rx, rampHeight * 0.46 + 0.14, -rampLen * 0.5);
      strip.rotation.x = Math.atan2(rampHeight, rampLen);
      rampGroup.add(strip);
    });
    [-rampHalfW - 0.12, rampHalfW + 0.12].forEach((sx) => {
      const skirt = new THREE.Mesh(rampSkirtGeo, steelMat);
      skirt.position.set(sx, 0.17, -rampLen * 0.5);
      rampGroup.add(skirt);
    });
    const lipGlow = new THREE.Mesh(rampLipBeamGeo, accentMat);
    lipGlow.position.set(0, rampHeight - 0.04, -rampLen + 0.12);
    rampGroup.add(lipGlow);

    group.add(rampGroup);

    // Glowing Landing Zone Pad ~28-36m past launch lip
    const landIdx = (sIdx + 4) % SAMPLE_COUNT;
    const ls = samples[landIdx];
    const landPos = ls.point.clone().addScaledVector(ls.right, spec.lat);
    landPos.y += 0.07 + spec.lat * Math.sin(ls.bankAngle);
    const landPad = new THREE.Mesh(landingPadGeo, landingPadMat);
    landPad.position.copy(landPos);
    landPad.rotation.set(ls.slopePitch, Math.atan2(-ls.tangent.x, -ls.tangent.z), ls.bankAngle, 'YXZ');
    group.add(landPad);

    ramps.push({
      id: idx,
      position: pos,
      tangent: s.tangent.clone(),
      right: s.right.clone(),
      lateralCenter: spec.lat,
      halfWidth: rampHalfW,
      length: rampLen,
      height: rampHeight,
      launchAngle: Math.atan2(rampHeight, rampLen),
      trackIdx: sIdx,
    });
  });

  // --- 10. Smashable Water Barrels on Corners & Shoulders ---
  const smashables: SmashableProp[] = [];
  const barrelGeo = track(new THREE.CylinderGeometry(0.46, 0.54, 1.15, 10));
  barrelGeo.translate(0, 0.575, 0);
  const barrelMat = track(
    new THREE.MeshStandardMaterial({
      color: '#F97316',
      roughness: 0.42,
      metalness: 0.1,
      emissive: new THREE.Color('#EA580C'),
      emissiveIntensity: 0.25,
    }),
  );

  for (let i = 0; i < 16; i++) {
    const sIdx = Math.floor(((i + 0.4) / 16) * SAMPLE_COUNT) % SAMPLE_COUNT;
    if (isInsideAnyTunnel(sIdx)) continue;
    if (shortcutPortalIndices.some((pi) => idxDist(sIdx, pi) < 9)) continue;
    const s = samples[sIdx];
    const side = i % 2 === 0 ? 1 : -1;
    const lat = side * (roadHalfWidth + 0.35);
    const pos = s.point.clone().addScaledVector(s.right, lat);
    pos.y += 0.05 + lat * Math.sin(s.bankAngle);

    const mesh = new THREE.Mesh(barrelGeo, barrelMat);
    mesh.position.copy(pos);
    group.add(mesh);

    smashables.push({
      id: i,
      homePos: pos.clone(),
      pos: pos.clone(),
      vel: new THREE.Vector3(),
      rotVel: new THREE.Vector3(),
      mesh,
      hit: false,
      respawnTimer: 0,
    });
  }

  // --- 11. Pursuit Breakers (Conflict-Checked Outside Tunnels & Shortcuts & Viaduct Bridges) ---
  const pursuitBreakers: PursuitBreaker[] = [];
  const breakerSpecs = [
    { prog: 0.14, side: 1 },
    { prog: 0.30, side: -1 },
    { prog: 0.47, side: 1 },
    { prog: 0.64, side: -1 },
    { prog: 0.79, side: 1 },
    { prog: 0.92, side: -1 },
  ];

  const hazardMat = track(new THREE.MeshStandardMaterial({ color: '#F59E0B', roughness: 0.42, metalness: 0.35 }));
  const breakerNeonMat = track(
    new THREE.MeshBasicMaterial({ color: '#FACC15', transparent: true, opacity: 0.92 }),
  );
  const scaffoldMat = track(new THREE.MeshStandardMaterial({ color: '#94A3B8', metalness: 0.72, roughness: 0.32 }));
  const legGeo = track(new THREE.CylinderGeometry(0.22, 0.26, 5.4, 8));
  const tankGeo = track(new THREE.CylinderGeometry(2.2, 2.2, 2.8, 14));

  const hazardRingGeo = track(new THREE.RingGeometry(2.4, 3.35, 20));
  hazardRingGeo.rotateX(-Math.PI / 2);
  const hazardRingMat = track(
    new THREE.MeshBasicMaterial({ color: '#F59E0B', transparent: true, opacity: 0.82, depthWrite: false }),
  );

  breakerSpecs.forEach((spec, i) => {
    const idx = resolveClearIdx(spec.prog, 9, true);
    reserveIdx(idx);
    const s = samples[idx];
    const lat = spec.side * (roadHalfWidth + 1.15);
    const pos = s.point.clone().addScaledVector(s.right, lat);
    pos.y += lat * Math.sin(s.bankAngle);
    if (!isClearOfShortcuts(pos.x, pos.z, 7.5)) return;
    const bGroup = new THREE.Group();
    bGroup.position.copy(pos);
    bGroup.rotation.y = Math.atan2(-s.tangent.x, -s.tangent.z);

    const leg1 = new THREE.Mesh(legGeo, hazardMat);
    leg1.position.set(0, 2.7, -1.2);
    const leg2 = new THREE.Mesh(legGeo, hazardMat);
    leg2.position.set(0, 2.7, 1.2);
    const tank = new THREE.Mesh(tankGeo, scaffoldMat);
    tank.position.set(0, 6.2, 0);
    const ring = new THREE.Mesh(track(new THREE.TorusGeometry(2.25, 0.18, 8, 16)), hazardMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.set(0, 5.2, 0);
    const neonCollar = new THREE.Mesh(track(new THREE.TorusGeometry(2.38, 0.10, 6, 16)), breakerNeonMat);
    neonCollar.rotation.x = Math.PI / 2;
    neonCollar.position.set(0, 6.2, 0);
    const floorRing = new THREE.Mesh(hazardRingGeo, hazardRingMat);
    floorRing.position.set(0, 0.09, 0);
    const beaconTop = new THREE.Mesh(track(new THREE.BoxGeometry(1.25, 0.42, 1.25)), sodiumLightMat);
    beaconTop.position.set(0, 7.85, 0);

    bGroup.add(leg1, leg2, tank, ring, neonCollar, beaconTop, floorRing);
    group.add(bGroup);
    addObstacle(pos.x + s.tangent.x * 1.2, pos.y, pos.z + s.tangent.z * 1.2, 0.55, 6.2, 'pillar', i);
    addObstacle(pos.x - s.tangent.x * 1.2, pos.y, pos.z - s.tangent.z * 1.2, 0.55, 6.2, 'pillar', i);

    pursuitBreakers.push({
      id: i,
      position: pos,
      group: bGroup,
      triggered: false,
      collapseAnim: 0,
      respawnTimer: 0,
    });
  });

  // --- 12. Cooldown Zones / Safe House Paint-Swap Bays (4 per track with tall Neon Beacon Halos) ---
  const cooldownZones: CooldownZone[] = [];
  const cooldownSpecs = [
    { prog: 0.18, side: -1 },
    { prog: 0.42, side: 1 },
    { prog: 0.68, side: -1 },
    { prog: 0.88, side: 1 },
  ];
  const zoneMat = track(
    new THREE.MeshBasicMaterial({ color: '#10B981', transparent: true, opacity: 0.68, depthWrite: false }),
  );
  const zoneGeo = track(new THREE.RingGeometry(4.4, 6.6, 24));
  zoneGeo.rotateX(-Math.PI / 2);
  const zoneInnerGeo = track(new THREE.CircleGeometry(4.2, 24));
  zoneInnerGeo.rotateX(-Math.PI / 2);
  const zoneInnerMat = track(
    new THREE.MeshBasicMaterial({ color: '#34D399', transparent: true, opacity: 0.22, depthWrite: false }),
  );
  const safeBeaconGeo = track(new THREE.TorusGeometry(4.6, 0.16, 8, 24, Math.PI));
  const safeBeaconMat = track(
    new THREE.MeshBasicMaterial({ color: '#34D399', transparent: true, opacity: 0.84 }),
  );

  cooldownSpecs.forEach((spec, i) => {
    const idx = resolveClearIdx(spec.prog, 8);
    const s = samples[idx];
    const lat = spec.side * (roadHalfWidth - 1.9);
    const pos = s.point.clone().addScaledVector(s.right, lat);
    pos.y += lat * Math.sin(s.bankAngle);
    const marker = new THREE.Mesh(zoneGeo, zoneMat);
    marker.position.set(pos.x, pos.y + 0.09, pos.z);
    group.add(marker);
    const innerPad = new THREE.Mesh(zoneInnerGeo, zoneInnerMat);
    innerPad.position.set(pos.x, pos.y + 0.085, pos.z);
    group.add(innerPad);
    const haloArch = new THREE.Mesh(safeBeaconGeo, safeBeaconMat);
    haloArch.position.set(pos.x, pos.y + 0.12, pos.z);
    haloArch.rotation.y = Math.atan2(-s.tangent.x, -s.tangent.z);
    group.add(haloArch);
    cooldownZones.push({ id: i, position: pos, radius: 11.5 });
  });

  // --- 12b. Service Bays (Roadside Repair Pads — gradual mechanical & body repair) ---
  const serviceBays: ServiceBay[] = [];
  const serviceBaySpecs = [
    { prog: 0.23, side: 1 },
    { prog: 0.64, side: -1 },
  ];
  const servicePadMat = track(
    new THREE.MeshBasicMaterial({ color: '#06B6D4', transparent: true, opacity: 0.62, depthWrite: false }),
  );
  const servicePadGeo = track(new THREE.RingGeometry(4.0, 6.0, 24));
  servicePadGeo.rotateX(-Math.PI / 2);
  const serviceCrossGeo = track(new THREE.BoxGeometry(3.4, 0.08, 1.0));

  serviceBaySpecs.forEach((spec, i) => {
    const idx = resolveClearIdx(spec.prog, 8);
    const s = samples[idx];
    const lat = spec.side * (roadHalfWidth - 1.9);
    const pos = s.point.clone().addScaledVector(s.right, lat);
    pos.y += lat * Math.sin(s.bankAngle);
    const marker = new THREE.Mesh(servicePadGeo, servicePadMat);
    marker.position.set(pos.x, pos.y + 0.1, pos.z);
    group.add(marker);
    const crossA = new THREE.Mesh(serviceCrossGeo, servicePadMat);
    crossA.position.set(pos.x, pos.y + 0.11, pos.z);
    crossA.rotation.y = Math.atan2(-s.tangent.x, -s.tangent.z);
    group.add(crossA);
    const crossB = new THREE.Mesh(serviceCrossGeo, servicePadMat);
    crossB.position.set(pos.x, pos.y + 0.11, pos.z);
    crossB.rotation.y = crossA.rotation.y + Math.PI * 0.5;
    group.add(crossB);
    serviceBays.push({ id: i, position: pos, radius: 11.2 });
  });

  // --- 12c. Neon Turbo Boost Pads (Flush Pass-Through Speed Strips — zero obstacle blocking) ---
  const boostPads: TrackBoostPad[] = [];
  const boostPadSpecs = [
    { prog: 0.09, laneFrac: -0.34 },
    { prog: 0.22, laneFrac: 0.34 },
    { prog: 0.35, laneFrac: -0.32 },
    { prog: 0.48, laneFrac: 0.32 },
    { prog: 0.59, laneFrac: -0.34 },
    { prog: 0.72, laneFrac: 0.34 },
    { prog: 0.83, laneFrac: -0.30 },
    { prog: 0.94, laneFrac: 0.30 },
  ];
  const boostPadBaseGeo = track(new THREE.BoxGeometry(3.6, 0.055, 9.5));
  const boostChevGeo = track(new THREE.BoxGeometry(2.4, 0.065, 1.05));
  const boostChevMat = track(
    new THREE.MeshBasicMaterial({ color: '#FFFFFF', transparent: true, opacity: 0.92 }),
  );
  const boostColors = ['#06B6D4', '#D946EF'];
  boostPadSpecs.forEach((spec, i) => {
    let bIdx = resolveClearIdx(spec.prog, 6, false);
    if (ramps.some((r) => idxDist(bIdx, r.trackIdx) < 7)) {
      bIdx = (bIdx + 12) % SAMPLE_COUNT;
    }
    const s = samples[bIdx];
    const lat = spec.laneFrac * roadHalfWidth;
    const pos = s.point.clone().addScaledVector(s.right, lat);
    pos.y += 0.065 + lat * Math.sin(s.bankAngle);
    const padMat = track(
      new THREE.MeshBasicMaterial({
        color: boostColors[i % boostColors.length],
        transparent: true,
        opacity: 0.86,
      }),
    );
    const padGroup = new THREE.Group();
    padGroup.position.copy(pos);
    padGroup.rotation.set(s.slopePitch, Math.atan2(-s.tangent.x, -s.tangent.z), s.bankAngle, 'YXZ');
    const plate = new THREE.Mesh(boostPadBaseGeo, padMat);
    const chev1 = new THREE.Mesh(boostChevGeo, boostChevMat);
    chev1.position.set(0, 0.015, 2.4);
    const chev2 = new THREE.Mesh(boostChevGeo, boostChevMat);
    chev2.position.set(0, 0.015, 0);
    const chev3 = new THREE.Mesh(boostChevGeo, boostChevMat);
    chev3.position.set(0, 0.015, -2.4);
    padGroup.add(plate, chev1, chev2, chev3);
    group.add(padGroup);
    boostPads.push({
      id: i,
      position: pos,
      tangent: s.tangent.clone(),
      progress: s.progress,
      trackIdx: bIdx,
      cooldown: 0,
      padMat,
    });
  });

  // --- 12d. Colorful Rotating Arcade Pickups (Bounty, NOS, Repair, EMP Jammer Charge) ---
  const pickups: TrackPickup[] = [];
  const pickupRingGeo = track(new THREE.TorusGeometry(1.12, 0.11, 8, 18));
  const pickupCoreGeo = track(new THREE.OctahedronGeometry(0.54, 0));
  const pickupMatByKind: Record<TrackPickupKind, THREE.MeshBasicMaterial> = {
    bounty: track(new THREE.MeshBasicMaterial({ color: '#FACC15' })),
    nitrous: track(new THREE.MeshBasicMaterial({ color: '#06B6D4' })),
    repair: track(new THREE.MeshBasicMaterial({ color: '#10B981' })),
    jammer: track(new THREE.MeshBasicMaterial({ color: '#D946EF' })),
  };
  const pickupKinds: TrackPickupKind[] = ['bounty', 'nitrous', 'jammer', 'repair'];
  const pickupSpecs = [
    { prog: 0.06, laneFrac: 0.0 },
    { prog: 0.15, laneFrac: -0.45 },
    { prog: 0.24, laneFrac: 0.45 },
    { prog: 0.33, laneFrac: 0.0 },
    { prog: 0.44, laneFrac: -0.42 },
    { prog: 0.53, laneFrac: 0.42 },
    { prog: 0.61, laneFrac: 0.0 },
    { prog: 0.70, laneFrac: -0.45 },
    { prog: 0.78, laneFrac: 0.45 },
    { prog: 0.89, laneFrac: 0.0 },
  ];
  const spawnPickup = (kind: TrackPickupKind, wx: number, wy: number, wz: number) => {
    const pGroup = new THREE.Group();
    pGroup.position.set(wx, wy + 1.18, wz);
    const mat = pickupMatByKind[kind];
    const ringMesh = new THREE.Mesh(pickupRingGeo, mat);
    const coreMesh = new THREE.Mesh(pickupCoreGeo, mat);
    pGroup.add(ringMesh, coreMesh);
    group.add(pGroup);
    pickups.push({
      id: pickups.length,
      kind,
      position: new THREE.Vector3(wx, wy + 1.18, wz),
      group: pGroup,
      collected: false,
      respawnTimer: 0,
    });
  };
  pickupSpecs.forEach((spec, i) => {
    const pIdx = resolveClearIdx(spec.prog, 4, false);
    const s = samples[pIdx];
    const lat = spec.laneFrac * (roadHalfWidth * 0.78);
    const px = s.point.x + s.right.x * lat;
    const pz = s.point.z + s.right.z * lat;
    const py = s.point.y + lat * Math.sin(s.bankAngle);
    const kind = pickupKinds[i % pickupKinds.length];
    spawnPickup(kind, px, py, pz);
  });
  // Place bonus colorful pickups inside shortcuts as exciting risk/reward prizes
  shortcuts.slice(0, 4).forEach((sc, si) => {
    const midIdx = Math.floor(sc.points.length * 0.52);
    const midPt = sc.points[midIdx];
    if (midPt) {
      const kind: TrackPickupKind = si % 2 === 0 ? 'jammer' : 'nitrous';
      spawnPickup(kind, midPt.x, midPt.y, midPt.z);
    }
  });

  // --- 13. Cobra-Head Highway Streetlights, Neon Gantry Arches, Delineators & Corner Chevron Signs ---
  const lightPoleCount = 128;
  const poleGeo = track(new THREE.CylinderGeometry(0.12, 0.2, 8.4, 8));
  poleGeo.translate(0, 4.2, 0);
  const poleMat = track(new THREE.MeshStandardMaterial({ color: '#334155', metalness: 0.78, roughness: 0.3 }));
  const lampGeo = track(new THREE.BoxGeometry(2.3, 0.24, 0.62));
  const lampGlowScale = environment === 'noon_clear' ? 0.9 : environment === 'midnight_neon' ? 4.4 : 3.2;
  const lampMat = track(
    new THREE.MeshStandardMaterial({
      color: '#FEF3C7',
      emissive: new THREE.Color(environment === 'midnight_neon' ? '#38BDF8' : '#F59E0B'),
      emissiveIntensity: lampGlowScale,
    }),
  );

  // Additional Illuminated Neon Highway Light Arches along sweeping sectors
  const archSpanW = barrierHalfWidth * 2 + 1.8;
  const archLegGeo = track(new THREE.BoxGeometry(0.42, 7.6, 0.42));
  const archTopGeo = track(new THREE.BoxGeometry(archSpanW, 0.56, 0.56));
  const archNeonGeo = track(new THREE.BoxGeometry(archSpanW * 0.92, 0.22, 0.62));
  const archNeonMat = track(
    new THREE.MeshStandardMaterial({
      color: '#BAE6FD',
      emissive: new THREE.Color(environment === 'crimson_foundry' ? '#FB7185' : environment === 'canyon_sun' ? '#F59E0B' : '#38BDF8'),
      emissiveIntensity: environment === 'noon_clear' ? 1.4 : 3.6,
    }),
  );
  [0.08, 0.26, 0.41, 0.62, 0.85, 0.95].forEach((prog) => {
    const aIdx = resolveClearIdx(prog, 10, true);
    if (occupiedFeatureIndices.some((oi) => idxDist(aIdx, oi) < 6)) return;
    const as = samples[aIdx];
    const ag = new THREE.Group();
    ag.position.copy(as.point);
    ag.rotation.y = Math.atan2(-as.tangent.x, -as.tangent.z);
    const lLeg = new THREE.Mesh(archLegGeo, steelMat);
    lLeg.position.set(-barrierHalfWidth - 0.72, 3.8, 0);
    const rLeg = new THREE.Mesh(archLegGeo, steelMat);
    rLeg.position.set(barrierHalfWidth + 0.72, 3.8, 0);
    const topBar = new THREE.Mesh(archTopGeo, steelMat);
    topBar.position.set(0, 7.6, 0);
    const glowBar = new THREE.Mesh(archNeonGeo, archNeonMat);
    glowBar.position.set(0, 7.22, 0);
    ag.add(lLeg, rLeg, topBar, glowBar);
    group.add(ag);
    addObstacle(as.point.x - as.right.x * (barrierHalfWidth + 0.72), as.point.y, as.point.z - as.right.z * (barrierHalfWidth + 0.72), 0.45, 8.0, 'pillar');
    addObstacle(as.point.x + as.right.x * (barrierHalfWidth + 0.72), as.point.y, as.point.z + as.right.z * (barrierHalfWidth + 0.72), 0.45, 8.0, 'pillar');
  });

  // Reflective Roadside Safety Cones / Delineator Bollards along shoulders
  const coneGeo = track(new THREE.ConeGeometry(0.24, 0.78, 8));
  coneGeo.translate(0, 0.39, 0);
  const coneMat = track(
    new THREE.MeshStandardMaterial({
      color: '#F97316',
      emissive: new THREE.Color('#EA580C'),
      emissiveIntensity: environment === 'midnight_neon' ? 1.1 : 0.45,
      roughness: 0.45,
    }),
  );
  const coneSpots: { x: number; y: number; z: number }[] = [];
  for (let i = 10; i < SAMPLE_COUNT; i += 10) {
    if (isInsideAnyTunnel(i, 2) || isNearShortcutPortal(i, 6)) continue;
    const s = samples[i];
    const side = i % 20 === 0 ? 1 : -1;
    if ((side < 0 && leftBarrierCutout[i] === 1) || (side > 0 && rightBarrierCutout[i] === 1)) continue;
    const lat = side * (roadHalfWidth + 0.25);
    coneSpots.push({
      x: s.point.x + s.right.x * lat,
      y: s.point.y + 0.05 + lat * Math.sin(s.bankAngle),
      z: s.point.z + s.right.z * lat,
    });
  }
  if (coneSpots.length > 0) {
    const coneInst = new THREE.InstancedMesh(coneGeo, coneMat, coneSpots.length);
    coneSpots.forEach((cp, ci) => {
      dummy.position.set(cp.x, cp.y, cp.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      coneInst.setMatrixAt(ci, dummy.matrix);
    });
    coneInst.instanceMatrix.needsUpdate = true;
    coneInst.computeBoundingSphere();
    group.add(coneInst);
  }

  const glowTex = track(
    createLightGlowTexture(
      environment === 'midnight_neon' ? 'rgba(56, 189, 248, 0.78)' : 'rgba(245, 158, 11, 0.72)',
    ),
  );
  const haloGeo = track(new THREE.PlaneGeometry(5.8, 5.8));
  const haloMat = track(
    new THREE.MeshBasicMaterial({
      map: glowTex,
      transparent: true,
      opacity: environment === 'noon_clear' ? 0.16 : 0.54,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );

  const poolTex = track(createRoadLightPoolTexture());
  const poolGeo = track(new THREE.PlaneGeometry(15.5, 15.5));
  poolGeo.rotateX(-Math.PI / 2);
  const poolMat = track(
    new THREE.MeshBasicMaterial({
      map: poolTex,
      transparent: true,
      opacity: environment === 'noon_clear' ? 0.12 : environment === 'midnight_neon' ? 0.85 : 0.64,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );

  const isSidePropClear = (px: number, pz: number, srcIdx: number, srcY: number, scMargin: number): boolean => {
    if (!isClearOfShortcuts(px, pz, scMargin)) return false;
    if (!isClearOfPlaced(px, pz, 1.5, 1.5)) return false;
    for (let oi = 0; oi < SAMPLE_COUNT; oi += 3) {
      if (idxDist(srcIdx, oi) < 12) continue;
      const os = samples[oi];
      if (
        Math.abs(os.point.y - srcY) < 16 &&
        Math.hypot(px - os.point.x, pz - os.point.z) < barrierHalfWidth + 4.0
      ) {
        return false;
      }
    }
    return true;
  };

  const polePlacements: { idx: number; side: number; px: number; py: number; pz: number; s: TrackSample }[] = [];
  for (let i = 0; i < lightPoleCount; i++) {
    const idx = Math.floor((i / lightPoleCount) * SAMPLE_COUNT);
    if (isInsideAnyTunnel(idx, 2) || isNearShortcutPortal(idx, 8)) continue;
    if (occupiedFeatureIndices.some((oi) => idxDist(idx, oi) < 3)) continue;
    const s = samples[idx];
    const side = i % 2 === 0 ? 1 : -1;
    if ((side < 0 && leftBarrierCutout[idx] === 1) || (side > 0 && rightBarrierCutout[idx] === 1)) continue;
    const px = s.point.x + s.right.x * side * (barrierHalfWidth + 1.0);
    const pz = s.point.z + s.right.z * side * (barrierHalfWidth + 1.0);
    const py = s.point.y + side * barrierHalfWidth * Math.sin(s.bankAngle);
    if (!isSidePropClear(px, pz, idx, py, 5.5)) continue;
    polePlacements.push({ idx, side, px, py, pz, s });
  }

  // Roadside Emergency Callbox & Mile-Marker Pylons (InstancedMesh outside barrier)
  const callboxSpots: { x: number; y: number; z: number; yaw: number }[] = [];
  for (let i = 15; i < SAMPLE_COUNT; i += 22) {
    if (isInsideAnyTunnel(i, 2) || isNearShortcutPortal(i, 7)) continue;
    if (occupiedFeatureIndices.some((oi) => idxDist(i, oi) < 4)) continue;
    const s = samples[i];
    const side = i % 44 === 15 ? 1 : -1;
    if ((side < 0 && leftBarrierCutout[i] === 1) || (side > 0 && rightBarrierCutout[i] === 1)) continue;
    const cx = s.point.x + s.right.x * side * (barrierHalfWidth + 0.85);
    const cz = s.point.z + s.right.z * side * (barrierHalfWidth + 0.85);
    const cy = s.point.y + side * barrierHalfWidth * Math.sin(s.bankAngle);
    if (!isSidePropClear(cx, cz, i, cy, 5.2)) continue;
    callboxSpots.push({ x: cx, y: cy, z: cz, yaw: Math.atan2(-s.tangent.x, -s.tangent.z) });
  }
  if (callboxSpots.length > 0) {
    const cbPostGeo = track(new THREE.BoxGeometry(0.28, 1.55, 0.28));
    cbPostGeo.translate(0, 0.775, 0);
    const cbHeadGeo = track(new THREE.BoxGeometry(0.38, 0.42, 0.34));
    cbHeadGeo.translate(0, 1.5, 0);
    const cbBeaconGeo = track(new THREE.BoxGeometry(0.18, 0.14, 0.18));
    cbBeaconGeo.translate(0, 1.78, 0);
    const cbPostMat = track(new THREE.MeshStandardMaterial({ color: '#EA580C', roughness: 0.48, metalness: 0.3 }));
    const cbBeaconMat = track(new THREE.MeshBasicMaterial({ color: '#38BDF8' }));
    const cbPosts = new THREE.InstancedMesh(cbPostGeo, cbPostMat, callboxSpots.length);
    const cbHeads = new THREE.InstancedMesh(cbHeadGeo, steelMat, callboxSpots.length);
    const cbBeacons = new THREE.InstancedMesh(cbBeaconGeo, cbBeaconMat, callboxSpots.length);
    callboxSpots.forEach((cb, ci) => {
      dummy.position.set(cb.x, cb.y, cb.z);
      dummy.rotation.set(0, cb.yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      cbPosts.setMatrixAt(ci, dummy.matrix);
      cbHeads.setMatrixAt(ci, dummy.matrix);
      cbBeacons.setMatrixAt(ci, dummy.matrix);
    });
    [cbPosts, cbHeads, cbBeacons].forEach((m) => {
      m.instanceMatrix.needsUpdate = true;
      m.computeBoundingSphere();
      group.add(m);
    });
  }

  const polesInst = new THREE.InstancedMesh(poleGeo, poleMat, polePlacements.length);
  const lampsInst = new THREE.InstancedMesh(lampGeo, lampMat, polePlacements.length);
  const halosInst = new THREE.InstancedMesh(haloGeo, haloMat, polePlacements.length);
  const poolsInst = new THREE.InstancedMesh(poolGeo, poolMat, polePlacements.length);

  for (let i = 0; i < polePlacements.length; i++) {
    const { s, side, px, py, pz } = polePlacements[i];
    const rotY = Math.atan2(-s.tangent.x, -s.tangent.z) + (side === 1 ? Math.PI / 2 : -Math.PI / 2);

    dummy.position.set(px, py, pz);
    dummy.rotation.set(0, rotY, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    polesInst.setMatrixAt(i, dummy.matrix);

    const lx = px - s.right.x * side * 1.05;
    const lz = pz - s.right.z * side * 1.05;
    dummy.position.set(lx, py + 8.3, lz);
    dummy.updateMatrix();
    lampsInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(lx, py + 7.75, lz);
    dummy.rotation.set(0, Math.atan2(-s.tangent.x, -s.tangent.z), 0);
    dummy.updateMatrix();
    halosInst.setMatrixAt(i, dummy.matrix);

    const poolLat = side * (roadHalfWidth * 0.45);
    dummy.position.set(
      s.point.x + s.right.x * poolLat,
      s.point.y + 0.065 + poolLat * Math.sin(s.bankAngle),
      s.point.z + s.right.z * poolLat,
    );
    dummy.rotation.set(s.slopePitch, Math.atan2(-s.tangent.x, -s.tangent.z), s.bankAngle, 'YXZ');
    dummy.updateMatrix();
    poolsInst.setMatrixAt(i, dummy.matrix);
  }
  polesInst.instanceMatrix.needsUpdate = true;
  lampsInst.instanceMatrix.needsUpdate = true;
  halosInst.instanceMatrix.needsUpdate = true;
  poolsInst.instanceMatrix.needsUpdate = true;
  polesInst.computeBoundingSphere();
  lampsInst.computeBoundingSphere();
  halosInst.computeBoundingSphere();
  poolsInst.computeBoundingSphere();
  group.add(polesInst, lampsInst, halosInst, poolsInst);

  // Colorful Trackside Arcade Pennant Pylons (InstancedMesh outside barrier wall, zero lane intrusion)
  const festiveSpots: { x: number; y: number; z: number; yaw: number }[] = [];
  for (let i = 6; i < SAMPLE_COUNT; i += 9) {
    if (isInsideAnyTunnel(i, 2) || isNearShortcutPortal(i, 7)) continue;
    if (occupiedFeatureIndices.some((oi) => idxDist(i, oi) < 3)) continue;
    const s = samples[i];
    const side = i % 2 === 0 ? 1 : -1;
    if ((side < 0 && leftBarrierCutout[i] === 1) || (side > 0 && rightBarrierCutout[i] === 1)) continue;
    const px = s.point.x + s.right.x * side * (barrierHalfWidth + 0.72);
    const pz = s.point.z + s.right.z * side * (barrierHalfWidth + 0.72);
    const py = s.point.y + side * barrierHalfWidth * Math.sin(s.bankAngle);
    if (!isSidePropClear(px, pz, i, py, 5.2)) continue;
    festiveSpots.push({ x: px, y: py, z: pz, yaw: Math.atan2(-s.tangent.x, -s.tangent.z) });
  }
  if (festiveSpots.length > 0) {
    const pylonMastGeo = track(new THREE.BoxGeometry(0.16, 3.6, 0.16));
    pylonMastGeo.translate(0, 1.8, 0);
    const pylonBannerGeo = track(new THREE.BoxGeometry(0.14, 1.45, 0.88));
    pylonBannerGeo.translate(0, 3.05, 0);
    const pylonMastMat = track(new THREE.MeshStandardMaterial({ color: '#1E293B', metalness: 0.65, roughness: 0.35 }));
    const pylonBannerMat = track(new THREE.MeshBasicMaterial({ color: '#FFFFFF' }));
    const pylonMasts = new THREE.InstancedMesh(pylonMastGeo, pylonMastMat, festiveSpots.length);
    const pylonBanners = new THREE.InstancedMesh(pylonBannerGeo, pylonBannerMat, festiveSpots.length);
    const arcadePalette = [
      new THREE.Color('#FACC15'),
      new THREE.Color('#06B6D4'),
      new THREE.Color('#EC4899'),
      new THREE.Color('#10B981'),
      new THREE.Color('#A855F7'),
      new THREE.Color('#F97316'),
    ];
    festiveSpots.forEach((fp, fi) => {
      dummy.position.set(fp.x, fp.y, fp.z);
      dummy.rotation.set(0, fp.yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      pylonMasts.setMatrixAt(fi, dummy.matrix);
      pylonBanners.setMatrixAt(fi, dummy.matrix);
      pylonBanners.setColorAt(fi, arcadePalette[fi % arcadePalette.length]);
    });
    pylonMasts.instanceMatrix.needsUpdate = true;
    pylonBanners.instanceMatrix.needsUpdate = true;
    if (pylonBanners.instanceColor) pylonBanners.instanceColor.needsUpdate = true;
    pylonMasts.computeBoundingSphere();
    pylonBanners.computeBoundingSphere();
    group.add(pylonMasts, pylonBanners);
  }

  // High-contrast Directional Corner Chevron Boards (Left vs Right) + Pre-Turn Shoulder Markers
  const leftChevTex = track(createCornerChevronTexture(maxAnisotropy, 'left'));
  const rightChevTex = track(createCornerChevronTexture(maxAnisotropy, 'right'));
  const chevGeo = track(new THREE.BoxGeometry(3.8, 1.75, 0.24));
  const leftChevMat = track(
    new THREE.MeshStandardMaterial({
      map: leftChevTex,
      emissive: new THREE.Color('#F59E0B'),
      emissiveIntensity: 0.55,
      roughness: 0.35,
    }),
  );
  const rightChevMat = track(
    new THREE.MeshStandardMaterial({
      map: rightChevTex,
      emissive: new THREE.Color('#F59E0B'),
      emissiveIntensity: 0.55,
      roughness: 0.35,
    }),
  );

  const leftTurnChevs: { s: TrackSample; outerSide: number }[] = [];
  const rightTurnChevs: { s: TrackSample; outerSide: number }[] = [];
  for (let i = 0; i < SAMPLE_COUNT; i += 4) {
    if (isInsideAnyTunnel(i, 1) || isNearShortcutPortal(i, 5)) continue;
    if (occupiedFeatureIndices.some((oi) => idxDist(i, oi) < 3)) continue;
    const sPrev = samples[(i - 4 + SAMPLE_COUNT) % SAMPLE_COUNT];
    const sNext = samples[(i + 4) % SAMPLE_COUNT];
    const turnCross = sPrev.tangent.x * sNext.tangent.z - sPrev.tangent.z * sNext.tangent.x;
    if (Math.abs(turnCross) > 0.085) {
      const s = samples[i];
      const outerSide = turnCross > 0 ? -1 : 1;
      if ((outerSide < 0 && leftBarrierCutout[i] === 1) || (outerSide > 0 && rightBarrierCutout[i] === 1)) continue;
      const cx = s.point.x + s.right.x * outerSide * (barrierHalfWidth + 0.5);
      const cz = s.point.z + s.right.z * outerSide * (barrierHalfWidth + 0.5);
      if (!isSidePropClear(cx, cz, i, s.point.y, 5.5)) continue;
      if (turnCross > 0) {
        rightTurnChevs.push({ s, outerSide: -1 });
      } else {
        leftTurnChevs.push({ s, outerSide: 1 });
      }
    }
  }

  const mountChevronInst = (
    items: { s: TrackSample; outerSide: number }[],
    mat: THREE.MeshStandardMaterial,
    turnSign: number,
  ) => {
    if (items.length === 0) return;
    const inst = new THREE.InstancedMesh(chevGeo, mat, items.length);
    items.forEach(({ s, outerSide }, ci) => {
      const cx = s.point.x + s.right.x * outerSide * (barrierHalfWidth + 0.5);
      const cz = s.point.z + s.right.z * outerSide * (barrierHalfWidth + 0.5);
      const cy = s.point.y + outerSide * barrierHalfWidth * Math.sin(s.bankAngle) + 2.15;
      dummy.position.set(cx, cy, cz);
      // Angle face slightly toward oncoming traffic so sign reads head-on through the bend
      dummy.rotation.set(0, Math.atan2(-s.tangent.x, -s.tangent.z) - turnSign * 0.34, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      inst.setMatrixAt(ci, dummy.matrix);
    });
    inst.instanceMatrix.needsUpdate = true;
    inst.computeBoundingSphere();
    group.add(inst);
  };

  mountChevronInst(leftTurnChevs, leftChevMat, 1);
  mountChevronInst(rightTurnChevs, rightChevMat, -1);

  // Corner Apex Red/White Racing Tire Barrier Stacks (InstancedMesh)
  const apexTireSpots: { x: number; y: number; z: number; yaw: number; isRed: boolean }[] = [];
  leftTurnChevs.concat(rightTurnChevs).forEach((item, ti) => {
    if (ti % 2 !== 0) return;
    const s = item.s;
    const bankSlope = Math.sin(s.bankAngle);
    const lat = item.outerSide * (barrierHalfWidth - 0.3);
    const yaw = Math.atan2(-s.tangent.x, -s.tangent.z);
    for (let stack = 0; stack < 3; stack++) {
      apexTireSpots.push({
        x: s.point.x + s.right.x * lat,
        y: s.point.y + lat * bankSlope + 0.22 + stack * 0.36,
        z: s.point.z + s.right.z * lat,
        yaw,
        isRed: (ti + stack) % 2 === 0,
      });
    }
  });
  if (apexTireSpots.length > 0) {
    const tireGeo = track(new THREE.CylinderGeometry(0.46, 0.48, 0.34, 12));
    const tireMat = track(new THREE.MeshStandardMaterial({ color: '#FFFFFF', roughness: 0.82, metalness: 0.08 }));
    const tireInst = new THREE.InstancedMesh(tireGeo, tireMat, apexTireSpots.length);
    const tireRed = new THREE.Color('#DC2626');
    const tireWhite = new THREE.Color('#F1F5F9');
    apexTireSpots.forEach((tp, idx) => {
      dummy.position.set(tp.x, tp.y, tp.z);
      dummy.rotation.set(0, tp.yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      tireInst.setMatrixAt(idx, dummy.matrix);
      tireInst.setColorAt(idx, tp.isRed ? tireRed : tireWhite);
    });
    tireInst.instanceMatrix.needsUpdate = true;
    if (tireInst.instanceColor) tireInst.instanceColor.needsUpdate = true;
    tireInst.computeBoundingSphere();
    group.add(tireInst);
  }

  // Corner Braking Distance Marker Boards (150m / 100m / 50m) on outer verge approaching sharp bends
  const brakeSpots: { idx: number; outerSide: number; label: '150' | '100' | '50' }[] = [];
  for (let i = 16; i < SAMPLE_COUNT - 8; i += 6) {
    if (isInsideAnyTunnel(i, 2)) continue;
    const sPrev = samples[(i - 4 + SAMPLE_COUNT) % SAMPLE_COUNT];
    const sNext = samples[(i + 4) % SAMPLE_COUNT];
    const prevPrev = samples[(i - 10 + SAMPLE_COUNT) % SAMPLE_COUNT];
    const prevNext = samples[(i - 2 + SAMPLE_COUNT) % SAMPLE_COUNT];
    const turnCur = sPrev.tangent.x * sNext.tangent.z - sPrev.tangent.z * sNext.tangent.x;
    const turnBefore = prevPrev.tangent.x * prevNext.tangent.z - prevPrev.tangent.z * prevNext.tangent.x;
    // Detect entry of a heavy corner after a straight/mild bend
    if (Math.abs(turnCur) > 0.145 && Math.abs(turnBefore) < 0.085) {
      const outerSide = turnCur > 0 ? -1 : 1;
      const marks: { offset: number; label: '150' | '100' | '50' }[] = [
        { offset: 12, label: '150' },
        { offset: 8, label: '100' },
        { offset: 4, label: '50' },
      ];
      marks.forEach((m) => {
        const bIdx = (i - m.offset + SAMPLE_COUNT) % SAMPLE_COUNT;
        if (isInsideAnyTunnel(bIdx, 1) || isNearShortcutPortal(bIdx, 5)) return;
        if (occupiedFeatureIndices.some((oi) => idxDist(bIdx, oi) < 2)) return;
        if ((outerSide < 0 && leftBarrierCutout[bIdx] === 1) || (outerSide > 0 && rightBarrierCutout[bIdx] === 1)) return;
        const bs = samples[bIdx];
        const bx = bs.point.x + bs.right.x * outerSide * (barrierHalfWidth + 1.35);
        const bz = bs.point.z + bs.right.z * outerSide * (barrierHalfWidth + 1.35);
        if (!isSidePropClear(bx, bz, bIdx, bs.point.y, 5.5)) return;
        brakeSpots.push({ idx: bIdx, outerSide, label: m.label });
      });
      i += 18;
    }
  }
  if (brakeSpots.length > 0) {
    const bBoardGeo = track(new THREE.BoxGeometry(1.5, 1.5, 0.18));
    const bPostGeo = track(new THREE.BoxGeometry(0.16, 2.2, 0.16));
    (['150', '100', '50'] as const).forEach((distLbl) => {
      const sub = brakeSpots.filter((bs) => bs.label === distLbl);
      if (!sub.length) return;
      const bTex = track(createBrakingBoardTexture(maxAnisotropy, distLbl));
      const bMat = track(
        new THREE.MeshStandardMaterial({
          map: bTex,
          roughness: 0.35,
          emissive: new THREE.Color('#FFFFFF'),
          emissiveIntensity: environment === 'midnight_neon' ? 0.38 : 0.12,
        }),
      );
      const boards = new THREE.InstancedMesh(bBoardGeo, bMat, sub.length);
      const posts = new THREE.InstancedMesh(bPostGeo, poleMat, sub.length);
      sub.forEach((bs, bi) => {
        const s = samples[bs.idx];
        const bx = s.point.x + s.right.x * bs.outerSide * (barrierHalfWidth + 1.35);
        const bz = s.point.z + s.right.z * bs.outerSide * (barrierHalfWidth + 1.35);
        const by = s.point.y + bs.outerSide * barrierHalfWidth * Math.sin(s.bankAngle);
        const yaw = Math.atan2(-s.tangent.x, -s.tangent.z);
        dummy.position.set(bx, by + 2.25, bz);
        dummy.rotation.set(0, yaw, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        boards.setMatrixAt(bi, dummy.matrix);

        dummy.position.set(bx, by + 1.1, bz);
        dummy.updateMatrix();
        posts.setMatrixAt(bi, dummy.matrix);
      });
      boards.instanceMatrix.needsUpdate = true;
      posts.instanceMatrix.needsUpdate = true;
      boards.computeBoundingSphere();
      posts.computeBoundingSphere();
      group.add(boards, posts);
    });

    // Rubber Tire Braking Skid Patches on asphalt approaching sharp bends
    const skidPatchGeo = track(new THREE.PlaneGeometry(0.42, 6.5));
    skidPatchGeo.rotateX(-Math.PI / 2);
    const skidPatchMat = track(
      new THREE.MeshBasicMaterial({
        color: '#07090D',
        transparent: true,
        opacity: 0.48,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }),
    );
    const cornerApproachSpots = brakeSpots.filter((bs) => bs.label === '50');
    if (cornerApproachSpots.length > 0) {
      const skidPatches = new THREE.InstancedMesh(skidPatchGeo, skidPatchMat, cornerApproachSpots.length * 4);
      let spIdx = 0;
      cornerApproachSpots.forEach((bs) => {
        const s = samples[bs.idx];
        const yaw = Math.atan2(-s.tangent.x, -s.tangent.z);
        const bankSlope = Math.sin(s.bankAngle);
        [-3.4, -1.6, 1.6, 3.4].forEach((lat) => {
          dummy.position.set(
            s.point.x + s.right.x * lat,
            s.point.y + 0.068 + lat * bankSlope,
            s.point.z + s.right.z * lat,
          );
          dummy.rotation.set(s.slopePitch, yaw, s.bankAngle, 'YXZ');
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          skidPatches.setMatrixAt(spIdx++, dummy.matrix);
        });
      });
      skidPatches.instanceMatrix.needsUpdate = true;
      skidPatches.computeBoundingSphere();
      group.add(skidPatches);
    }
  }

  // Trackside Spectator Grandstands & Stadium Floodlight Gantries on main straightaways
  const gsSeatMat = track(new THREE.MeshStandardMaterial({ color: '#1E293B', roughness: 0.72, metalness: 0.25 }));
  const gsAccentMat = track(new THREE.MeshStandardMaterial({ color: '#F59E0B', roughness: 0.48 }));
  const gsRoofMat = track(new THREE.MeshStandardMaterial({ color: '#0F172A', roughness: 0.55, metalness: 0.5 }));
  const gsFloodMat = track(
    new THREE.MeshStandardMaterial({
      color: '#FEF9C3',
      emissive: new THREE.Color('#FDE047'),
      emissiveIntensity: environment === 'noon_clear' ? 0.8 : 3.4,
    }),
  );
  [0.025, 0.49].forEach((prog, gIdx) => {
    const gsIdx = resolveClearIdx(prog, 10);
    const s = samples[gsIdx];
    const side = gIdx === 0 ? -1 : 1;
    const gx = s.point.x + s.right.x * side * (barrierHalfWidth + 24);
    const gz = s.point.z + s.right.z * side * (barrierHalfWidth + 24);
    if (!tryPlaceStructure(gx, gz, 21, barrierHalfWidth + 22, 4)) return;
    reserveIdx(gsIdx);
    const gy = Math.max(s.point.y - 0.5, sampleTerrainInfo(gx, gz).height);
    const gsG = new THREE.Group();
    gsG.position.set(gx, gy, gz);
    // Orient grandstand long axis parallel to straight and tiers stepping up away from road
    gsG.rotation.y = Math.atan2(-s.tangent.x, -s.tangent.z) + (side === -1 ? Math.PI : 0);

    for (let tier = 0; tier < 4; tier++) {
      const stepDeck = new THREE.Mesh(track(new THREE.BoxGeometry(3.2, 1.5 + tier * 1.4, 34)), gsSeatMat);
      stepDeck.position.set(tier * 2.8, (1.5 + tier * 1.4) * 0.5, 0);
      const seatRow = new THREE.Mesh(track(new THREE.BoxGeometry(0.9, 0.42, 33.4)), gsAccentMat);
      seatRow.position.set(tier * 2.8 - 0.5, 1.5 + tier * 1.4 + 0.21, 0);
      gsG.add(stepDeck, seatRow);
    }
    const canopy = new THREE.Mesh(track(new THREE.BoxGeometry(12.5, 0.55, 35.5)), gsRoofMat);
    canopy.position.set(4.5, 9.6, 0);
    canopy.rotation.z = -0.14;
    const roofStrutGeo = track(new THREE.BoxGeometry(0.45, 4.2, 0.45));
    [-14, 0, 14].forEach((sz) => {
      const strut = new THREE.Mesh(roofStrutGeo, steelMat);
      strut.position.set(8.8, 7.6, sz);
      gsG.add(strut);
    });
    const floodBar = new THREE.Mesh(track(new THREE.BoxGeometry(0.55, 0.75, 28)), gsFloodMat);
    floodBar.position.set(-1.1, 8.7, 0);
    gsG.add(canopy, floodBar);
    group.add(gsG);
  });

  // --- 14A-bis. Instanced Roadside Crowds (Fixed 3 InstancedMesh Draw Calls, Proximity Idle -> Cheer) ---
  interface CrowdEntry {
    x: number;
    y: number;
    z: number;
    yaw: number;
    phase: number;
    scale: number;
    cheerMix: number;
    wasAnimated: boolean;
  }
  const crowdEntries: CrowdEntry[] = [];
  const crowdOccupied: { x: number; z: number }[] = [];
  const tryPushSpectator = (sx: number, sy: number, sz: number, yaw: number, seed: number) => {
    if (crowdEntries.length >= 128) return;
    if (!isClearOfTrack(sx, sz, barrierHalfWidth + 2.4)) return;
    if (!isClearOfShortcuts(sx, sz, 4.8)) return;
    for (let oi = 0; oi < crowdOccupied.length; oi++) {
      const o = crowdOccupied[oi];
      const dx = o.x - sx;
      const dz = o.z - sz;
      if (dx * dx + dz * dz < 1.15 * 1.15) return;
    }
    crowdOccupied.push({ x: sx, z: sz });
    crowdEntries.push({
      x: sx,
      y: sy,
      z: sz,
      yaw,
      phase: (seed * 1.37) % (Math.PI * 2),
      scale: 0.9 + ((seed * 17) % 24) / 100,
      cheerMix: 0,
      wasAnimated: false,
    });
  };

  const crowdClusterCount = 20;
  for (let cIdx = 0; cIdx < crowdClusterCount; cIdx++) {
    const idx = resolveClearIdx((cIdx + 0.35) / crowdClusterCount, 6);
    if (isInsideAnyTunnel(idx, 2) || isNearShortcutPortal(idx, 7)) continue;
    const s = samples[idx];
    const side = cIdx % 2 === 0 ? 1 : -1;
    if ((side < 0 && leftBarrierCutout[idx] === 1) || (side > 0 && rightBarrierCutout[idx] === 1)) continue;
    const lat = side * (barrierHalfWidth + 4.3);
    const cx = s.point.x + s.right.x * lat;
    const cz = s.point.z + s.right.z * lat;
    const baseY = Math.max(s.point.y - 0.15, sampleTerrainInfo(cx, cz).height);
    if (Math.abs(baseY - s.point.y) > 4.2) continue;
    if (!isSidePropClear(cx, cz, idx, s.point.y, 6.0)) continue;
    const yaw = Math.atan2(-s.right.x * side, -s.right.z * side);
    const perCluster = 5 + (cIdx % 3);
    for (let k = 0; k < perCluster; k++) {
      const alongOff = (k - (perCluster - 1) * 0.5) * 1.55;
      const depthOff = (k % 2) * 0.72 * side;
      const px = cx + s.tangent.x * alongOff + s.right.x * depthOff;
      const pz = cz + s.tangent.z * alongOff + s.right.z * depthOff;
      const py = Math.max(s.point.y - 0.15, sampleTerrainInfo(px, pz).height);
      tryPushSpectator(px, py, pz, yaw + ((k % 3) - 1) * 0.18, cIdx * 13 + k);
    }
  }

  let crowdTorsoInst: THREE.InstancedMesh | null = null;
  let crowdHeadInst: THREE.InstancedMesh | null = null;
  let crowdArmInst: THREE.InstancedMesh | null = null;
  const crowdDummy = new THREE.Object3D();
  const crowdStats = {
    drawCalls: 0,
    spectatorCount: crowdEntries.length,
    cheeringCount: 0,
  };

  if (crowdEntries.length > 0) {
    const crowdTorsoGeo = track(new THREE.BoxGeometry(0.46, 1.04, 0.28));
    crowdTorsoGeo.translate(0, 0.52, 0);
    const crowdHeadGeo = track(new THREE.BoxGeometry(0.28, 0.28, 0.28));
    crowdHeadGeo.translate(0, 1.22, 0);
    const crowdArmGeo = track(new THREE.BoxGeometry(0.92, 0.17, 0.17));

    const crowdTorsoMat = track(new THREE.MeshStandardMaterial({ color: '#FFFFFF', roughness: 0.78, metalness: 0.06 }));
    const crowdHeadMat = track(new THREE.MeshStandardMaterial({ color: '#E2C0A4', roughness: 0.8, metalness: 0.04 }));
    const crowdArmMat = track(
      new THREE.MeshStandardMaterial({
        color: '#FBBF24',
        emissive: new THREE.Color('#F59E0B'),
        emissiveIntensity: 0.25,
        roughness: 0.65,
      }),
    );

    crowdTorsoInst = new THREE.InstancedMesh(crowdTorsoGeo, crowdTorsoMat, crowdEntries.length);
    crowdHeadInst = new THREE.InstancedMesh(crowdHeadGeo, crowdHeadMat, crowdEntries.length);
    crowdArmInst = new THREE.InstancedMesh(crowdArmGeo, crowdArmMat, crowdEntries.length);

    const shirtPalette = [
      new THREE.Color('#F59E0B'),
      new THREE.Color('#38BDF8'),
      new THREE.Color('#EF4444'),
      new THREE.Color('#10B981'),
      new THREE.Color('#E2E8F0'),
      new THREE.Color('#FB7185'),
      new THREE.Color('#A855F7'),
    ];

    for (let i = 0; i < crowdEntries.length; i++) {
      const sp = crowdEntries[i];
      crowdDummy.position.set(sp.x, sp.y, sp.z);
      crowdDummy.rotation.set(0, sp.yaw, 0);
      crowdDummy.scale.setScalar(sp.scale);
      crowdDummy.updateMatrix();
      crowdTorsoInst.setMatrixAt(i, crowdDummy.matrix);
      crowdHeadInst.setMatrixAt(i, crowdDummy.matrix);
      crowdTorsoInst.setColorAt(i, shirtPalette[i % shirtPalette.length]);

      crowdDummy.position.set(sp.x, sp.y + 0.82 * sp.scale, sp.z);
      crowdDummy.rotation.set(0, sp.yaw, 0);
      crowdDummy.updateMatrix();
      crowdArmInst.setMatrixAt(i, crowdDummy.matrix);
    }

    crowdTorsoInst.instanceMatrix.needsUpdate = true;
    crowdHeadInst.instanceMatrix.needsUpdate = true;
    crowdArmInst.instanceMatrix.needsUpdate = true;
    if (crowdTorsoInst.instanceColor) crowdTorsoInst.instanceColor.needsUpdate = true;
    crowdTorsoInst.computeBoundingSphere();
    crowdHeadInst.computeBoundingSphere();
    crowdArmInst.computeBoundingSphere();
    group.add(crowdTorsoInst, crowdHeadInst, crowdArmInst);
    crowdStats.drawCalls = 3;
  }

  // --- 14B. Oceanfront Villas, Turquoise Pool Decks, Marina Piers & Moored Yachts + Countryside "3robyat" Rural Estates ---
  const villaTex = track(createBuildingFacadeTexture(maxAnisotropy, 'villa'));
  const villaWallMat = track(
    new THREE.MeshStandardMaterial({
      map: villaTex,
      color: '#FFFFFF',
      roughness: 0.72,
      metalness: 0.04,
    }),
  );
  const villaRoofMat = track(new THREE.MeshStandardMaterial({ color: '#B4532A', roughness: 0.78, metalness: 0.05 }));
  const stoneWallMat = track(new THREE.MeshStandardMaterial({ color: '#D6C8B0', roughness: 0.88, metalness: 0.03 }));
  const pergolaWoodMat = track(new THREE.MeshStandardMaterial({ color: '#6E4726', roughness: 0.82, metalness: 0.05 }));
  const poolWaterMat = track(
    new THREE.MeshStandardMaterial({
      color: '#06B6D4',
      emissive: new THREE.Color('#0891B2'),
      emissiveIntensity: environment === 'midnight_neon' ? 1.1 : 0.35,
      roughness: 0.12,
      metalness: 0.45,
    }),
  );

  interface VillaSpot {
    x: number;
    y: number;
    z: number;
    yaw: number;
    scale: number;
    hasPool: boolean;
  }
  const villaSpots: VillaSpot[] = [];

  for (let i = 4; i < SAMPLE_COUNT; i += 6) {
    if (isInsideAnyTunnel(i, 2) || isNearShortcutPortal(i, 5)) continue;
    const s = samples[i];
    const inRuralZone =
      isForestTrack ||
      trackId === 'hwy99_speedway' ||
      trackId === 'silverton_pass' ||
      trackId === 'camden_coast' ||
      trackId === 'gray_point_bay' ||
      trackId === 'rockport_loop' ||
      (s.progress >= 0.20 && s.progress <= 0.78);
    if (!inRuralZone && !(hasHarborBay && s.point.z < minZ + 620)) continue;

    const side = i % 2 === 0 ? 1 : -1;
    const vScale = 0.94 + (i % 3) * 0.16;
    const vRad = 16.5 * vScale;
    const distOut = barrierHalfWidth + 29 + ((i * 9) % 24);
    const vx = s.point.x + s.right.x * side * distOut;
    const vz = s.point.z + s.right.z * side * distOut;
    if (hasHarborBay && vz < minZ + 380 && vx > minX - 80 && vx < maxX + 120) continue;
    const vy = sampleTerrainInfo(vx, vz).height;
    if (vy < -1.8) continue;
    if (!tryPlaceStructure(vx, vz, vRad, barrierHalfWidth + vRad + 5.5, 4.5)) continue;

    const isCoastalVilla = hasHarborBay && vz < minZ + 680;
    villaSpots.push({
      x: vx,
      y: vy - 0.35,
      z: vz,
      yaw: Math.atan2(-s.tangent.x, -s.tangent.z) + (side > 0 ? Math.PI * 0.5 : -Math.PI * 0.5),
      scale: vScale,
      hasPool: isCoastalVilla || i % 2 === 0,
    });
  }

  if (villaSpots.length > 0) {
    const vMainGeo = track(new THREE.BoxGeometry(12.2, 6.0, 8.8));
    vMainGeo.translate(0, 3.0, 0);
    const vWingGeo = track(new THREE.BoxGeometry(6.8, 3.9, 6.6));
    vWingGeo.translate(5.0, 1.95, 2.8);
    const vPorticoGeo = track(new THREE.BoxGeometry(8.6, 3.2, 2.8));
    vPorticoGeo.translate(-1.2, 1.6, 5.2);
    const vPergolaGeo = track(new THREE.BoxGeometry(6.4, 0.28, 3.4));
    vPergolaGeo.translate(5.0, 4.95, 2.8);
    const vRoofGeo = track(new THREE.ConeGeometry(7.8, 3.0, 4));
    vRoofGeo.rotateY(Math.PI * 0.25);
    vRoofGeo.scale(1.18, 1, 0.9);
    vRoofGeo.translate(0, 7.5, 0);
    const vWingRoofGeo = track(new THREE.ConeGeometry(5.1, 2.1, 4));
    vWingRoofGeo.rotateY(Math.PI * 0.25);
    vWingRoofGeo.translate(5.0, 4.95, 2.8);
    const vCourtyardGeo = track(new THREE.BoxGeometry(20.4, 9.6, 16.8));
    vCourtyardGeo.translate(0.8, -3.35, 2.0);
    const vPoolDeckGeo = track(new THREE.BoxGeometry(7.2, 0.35, 4.8));
    vPoolDeckGeo.translate(-3.4, 0.2, 7.2);
    const vPoolGeo = track(new THREE.BoxGeometry(5.8, 0.38, 3.6));
    vPoolGeo.translate(-3.4, 0.26, 7.2);

    const vMains = new THREE.InstancedMesh(vMainGeo, villaWallMat, villaSpots.length);
    const vWings = new THREE.InstancedMesh(vWingGeo, villaWallMat, villaSpots.length);
    const vPorticos = new THREE.InstancedMesh(vPorticoGeo, villaWallMat, villaSpots.length);
    const vPergolas = new THREE.InstancedMesh(vPergolaGeo, pergolaWoodMat, villaSpots.length);
    const vRoofs = new THREE.InstancedMesh(vRoofGeo, villaRoofMat, villaSpots.length);
    const vWRoofs = new THREE.InstancedMesh(vWingRoofGeo, villaRoofMat, villaSpots.length);
    const vWalls = new THREE.InstancedMesh(vCourtyardGeo, stoneWallMat, villaSpots.length);
    const poolVillas = villaSpots.filter((v) => v.hasPool);
    const vPoolDecks = poolVillas.length > 0 ? new THREE.InstancedMesh(vPoolDeckGeo, stoneWallMat, poolVillas.length) : null;
    const vPools = poolVillas.length > 0 ? new THREE.InstancedMesh(vPoolGeo, poolWaterMat, poolVillas.length) : null;
    const villaStuccoPalette = [
      new THREE.Color('#FFFFFF'),
      new THREE.Color('#FEF3C7'),
      new THREE.Color('#FFE4D6'),
      new THREE.Color('#E0F2FE'),
      new THREE.Color('#DCFCE7'),
    ];
    const villaRoofPalette = [
      new THREE.Color('#D9532A'),
      new THREE.Color('#C2410C'),
      new THREE.Color('#0284C7'),
      new THREE.Color('#B45309'),
    ];
    let pIdx = 0;

    villaSpots.forEach((vs, idx) => {
      dummy.position.set(vs.x, vs.y, vs.z);
      dummy.rotation.set(0, vs.yaw, 0);
      dummy.scale.setScalar(vs.scale);
      dummy.updateMatrix();
      vMains.setMatrixAt(idx, dummy.matrix);
      vWings.setMatrixAt(idx, dummy.matrix);
      vPorticos.setMatrixAt(idx, dummy.matrix);
      vPergolas.setMatrixAt(idx, dummy.matrix);
      vRoofs.setMatrixAt(idx, dummy.matrix);
      vWRoofs.setMatrixAt(idx, dummy.matrix);
      vWalls.setMatrixAt(idx, dummy.matrix);
      const wallCol = villaStuccoPalette[idx % villaStuccoPalette.length];
      const roofCol = villaRoofPalette[idx % villaRoofPalette.length];
      vMains.setColorAt(idx, wallCol);
      vWings.setColorAt(idx, wallCol);
      vPorticos.setColorAt(idx, wallCol);
      vRoofs.setColorAt(idx, roofCol);
      vWRoofs.setColorAt(idx, roofCol);
      if (vPools && vPoolDecks && vs.hasPool) {
        vPoolDecks.setMatrixAt(pIdx, dummy.matrix);
        vPools.setMatrixAt(pIdx, dummy.matrix);
        pIdx++;
      }
    });
    [vMains, vWings, vPorticos, vRoofs, vWRoofs].forEach((m) => {
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    });
    [vMains, vWings, vPorticos, vPergolas, vRoofs, vWRoofs, vWalls].forEach((m) => {
      m.instanceMatrix.needsUpdate = true;
      m.computeBoundingSphere();
      group.add(m);
    });
    if (vPools && vPoolDecks) {
      vPoolDecks.instanceMatrix.needsUpdate = true;
      vPoolDecks.computeBoundingSphere();
      vPools.instanceMatrix.needsUpdate = true;
      vPools.computeBoundingSphere();
      group.add(vPoolDecks, vPools);
    }
  }

  // Countryside Windmills / Turbines on rural ridges ("3robyat" open countryside horizons)
  if (!isCanyonOrSummit && trackId !== 'downtown_labyrinth' && trackId !== 'hwy99_speedway') {
    const millSpots: { x: number; y: number; z: number; yaw: number; scale: number }[] = [];
    for (let m = 0; m < 10; m++) {
      const s = samples[Math.floor(((0.22 + m * 0.052) % 1) * SAMPLE_COUNT)];
      const side = m % 2 === 0 ? 1 : -1;
      const mx = s.point.x + s.right.x * side * (barrierHalfWidth + 68 + (m % 3) * 26);
      const mz = s.point.z + s.right.z * side * (barrierHalfWidth + 68 + (m % 3) * 26);
      if (hasHarborBay && mz < minZ + 380 && mx > minX - 80 && mx < maxX + 120) continue;
      if (!tryPlaceStructure(mx, mz, 14, barrierHalfWidth + 52, 6)) continue;
      const my = sampleTerrainInfo(mx, mz).height;
      if (my > 0) {
        millSpots.push({ x: mx, y: my - 0.5, z: mz, yaw: m * 0.7, scale: 1.0 + (m % 3) * 0.18 });
      }
    }
    if (millSpots.length > 0) {
      const mastGeo = track(new THREE.CylinderGeometry(0.45, 1.05, 24, 8));
      mastGeo.translate(0, 12, 0);
      const hubGeo = track(new THREE.BoxGeometry(1.6, 1.4, 3.0));
      hubGeo.translate(0, 24.2, 0);
      const bladeGeo = track(new THREE.BoxGeometry(0.65, 9.5, 0.18));
      bladeGeo.translate(0, 4.75, 0);
      const turbineMat = track(new THREE.MeshStandardMaterial({ color: '#E2E8F0', roughness: 0.42, metalness: 0.35 }));

      const masts = new THREE.InstancedMesh(mastGeo, turbineMat, millSpots.length);
      const hubs = new THREE.InstancedMesh(hubGeo, turbineMat, millSpots.length);
      const blades = new THREE.InstancedMesh(bladeGeo, turbineMat, millSpots.length * 3);

      millSpots.forEach((ms, idx) => {
        dummy.position.set(ms.x, ms.y, ms.z);
        dummy.rotation.set(0, ms.yaw, 0);
        dummy.scale.setScalar(ms.scale);
        dummy.updateMatrix();
        masts.setMatrixAt(idx, dummy.matrix);
        hubs.setMatrixAt(idx, dummy.matrix);
        for (let b = 0; b < 3; b++) {
          dummy.position.set(
            ms.x + Math.sin(ms.yaw) * 1.7 * ms.scale,
            ms.y + 24.2 * ms.scale,
            ms.z + Math.cos(ms.yaw) * 1.7 * ms.scale,
          );
          dummy.rotation.set(0, ms.yaw, (b / 3) * Math.PI * 2 + idx * 0.4, 'YXZ');
          dummy.scale.setScalar(ms.scale);
          dummy.updateMatrix();
          blades.setMatrixAt(idx * 3 + b, dummy.matrix);
        }
      });
      [masts, hubs, blades].forEach((m) => {
        m.instanceMatrix.needsUpdate = true;
        m.computeBoundingSphere();
        group.add(m);
      });
    }
  }

  // Trackside "3robyat" Fuel & Pit Service Stations + Limestone Village Plazas & Fountain Terraces
  const stationSpots: { x: number; y: number; z: number; yaw: number }[] = [];
  [0.18, 0.44, 0.68, 0.87].forEach((prog, si) => {
    const idx = Math.floor(SAMPLE_COUNT * prog);
    if (isInsideAnyTunnel(idx, 3) || isNearShortcutPortal(idx, 5)) return;
    const s = samples[idx];
    const side = si % 2 === 0 ? 1 : -1;
    const distOut = barrierHalfWidth + 24;
    const fx = s.point.x + s.right.x * side * distOut;
    const fz = s.point.z + s.right.z * side * distOut;
    if (hasHarborBay && fz < minZ + 380 && fx > minX - 80 && fx < maxX + 120) return;
    const fy = sampleTerrainInfo(fx, fz).height;
    if (fy < -1.5) return;
    if (!tryPlaceStructure(fx, fz, 15.5, barrierHalfWidth + 21, 3)) return;
    stationSpots.push({
      x: fx,
      y: fy - 0.25,
      z: fz,
      yaw: Math.atan2(-s.tangent.x, -s.tangent.z) + (side > 0 ? Math.PI * 0.5 : -Math.PI * 0.5),
    });
  });

  if (stationSpots.length > 0) {
    const apronGeo = track(new THREE.BoxGeometry(19.4, 8.8, 14.4));
    apronGeo.translate(0, -3.95, 0);
    const canopyGeo = track(new THREE.BoxGeometry(15, 0.85, 8.5));
    canopyGeo.translate(0, 5.2, 2.2);
    const stripGeo = track(new THREE.BoxGeometry(15.2, 0.34, 8.7));
    stripGeo.translate(0, 5.3, 2.2);
    const boothGeo = track(new THREE.BoxGeometry(11.5, 3.8, 4.6));
    boothGeo.translate(0, 2.0, -4.0);
    const pillarGeoS = track(new THREE.BoxGeometry(0.65, 4.9, 0.65));
    const totemGeo = track(new THREE.BoxGeometry(2.0, 8.4, 0.7));
    totemGeo.translate(8.4, 4.2, 5.2);

    const canopyStripMat = track(
      new THREE.MeshStandardMaterial({
        color: '#34D399',
        emissive: new THREE.Color(environment === 'midnight_neon' ? '#0EA5E9' : '#F59E0B'),
        emissiveIntensity: environment === 'noon_clear' ? 0.8 : 2.6,
        roughness: 0.25,
      }),
    );

    const aprons = new THREE.InstancedMesh(apronGeo, concreteStructMat, stationSpots.length);
    const canopies = new THREE.InstancedMesh(canopyGeo, steelMat, stationSpots.length);
    const strips = new THREE.InstancedMesh(stripGeo, canopyStripMat, stationSpots.length);
    const booths = new THREE.InstancedMesh(boothGeo, villaWallMat, stationSpots.length);
    const totems = new THREE.InstancedMesh(totemGeo, canopyStripMat, stationSpots.length);
    const pillarsS = new THREE.InstancedMesh(pillarGeoS, steelMat, stationSpots.length * 4);

    stationSpots.forEach((st, idx) => {
      dummy.position.set(st.x, st.y, st.z);
      dummy.rotation.set(0, st.yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      aprons.setMatrixAt(idx, dummy.matrix);
      canopies.setMatrixAt(idx, dummy.matrix);
      strips.setMatrixAt(idx, dummy.matrix);
      booths.setMatrixAt(idx, dummy.matrix);
      totems.setMatrixAt(idx, dummy.matrix);

      const cosY = Math.cos(st.yaw);
      const sinY = Math.sin(st.yaw);
      [[-5.5, 0.2], [5.5, 0.2], [-5.5, 4.2], [5.5, 4.2]].forEach(([px, pz], pi) => {
        const wx = st.x + px * cosY + pz * sinY;
        const wz = st.z - px * sinY + pz * cosY;
        addObstacle(wx, st.y, wz, 0.65, 5.4, 'pillar');
        dummy.position.set(wx, st.y + 2.6, wz);
        dummy.rotation.set(0, st.yaw, 0);
        dummy.updateMatrix();
        pillarsS.setMatrixAt(idx * 4 + pi, dummy.matrix);
      });
      // Register solid colliders for the service booth & totem sign
      [-3.2, 3.2].forEach((bx) => {
        const bwx = st.x + bx * cosY - 4.0 * sinY;
        const bwz = st.z - bx * sinY - 4.0 * cosY;
        addObstacle(bwx, st.y, bwz, 2.7, 4.5, 'monument');
      });
      addObstacle(st.x + 8.4 * cosY + 5.2 * sinY, st.y, st.z - 8.4 * sinY + 5.2 * cosY, 1.35, 8.6, 'monument');
    });
    [aprons, canopies, strips, booths, totems, pillarsS].forEach((m) => {
      m.instanceMatrix.needsUpdate = true;
      m.computeBoundingSphere();
      group.add(m);
    });
  }

  // Tall Mediterranean Cypress Trees flanking villa drives & coastal ridges (strictly clear of courtyard & walls)
  const cypressSpots: { x: number; y: number; z: number; scale: number }[] = [];
  villaSpots.forEach((vs, vi) => {
    const cx = vs.x + Math.cos(vs.yaw) * (18.5 * vs.scale);
    const cz = vs.z - Math.sin(vs.yaw) * (18.5 * vs.scale);
    if (tryPlaceStructure(cx, cz, 2.6, barrierHalfWidth + 14, 1.8)) {
      cypressSpots.push({ x: cx, y: vs.y, z: cz, scale: 0.9 + (vi % 3) * 0.22 });
    }
  });
  if (cypressSpots.length > 0) {
    const cTrunkGeo = track(new THREE.CylinderGeometry(0.24, 0.36, 2.2, 6));
    cTrunkGeo.translate(0, 1.1, 0);
    const cConeGeo = track(new THREE.ConeGeometry(1.45, 9.6, 8));
    cConeGeo.translate(0, 6.4, 0);
    const cTrunkMat = track(new THREE.MeshStandardMaterial({ color: '#4A3222', roughness: 0.94 }));
    const cLeafMat = track(new THREE.MeshStandardMaterial({ color: '#1B4D3E', roughness: 0.86 }));
    const cTrunks = new THREE.InstancedMesh(cTrunkGeo, cTrunkMat, cypressSpots.length);
    const cCones = new THREE.InstancedMesh(cConeGeo, cLeafMat, cypressSpots.length);
    cypressSpots.forEach((cs, idx) => {
      dummy.position.set(cs.x, cs.y, cs.z);
      dummy.rotation.set(0, idx * 0.6, 0);
      dummy.scale.setScalar(cs.scale);
      dummy.updateMatrix();
      cTrunks.setMatrixAt(idx, dummy.matrix);
      cCones.setMatrixAt(idx, dummy.matrix);
    });
    [cTrunks, cCones].forEach((m) => {
      m.instanceMatrix.needsUpdate = true;
      m.computeBoundingSphere();
      group.add(m);
    });
  }

  // Coastal Marina Timber Piers & Moored Luxury Yachts inside Harbor Bay
  if (hasHarborBay) {
    const waterY = -2.8;
    const marinaBaseZ = minZ + 320;
    const pierGeo = track(new THREE.BoxGeometry(4.5, 0.55, 42));
    const pierMat = track(new THREE.MeshStandardMaterial({ color: '#785A3C', roughness: 0.88 }));
    const yachtHullGeo = track(new THREE.BoxGeometry(4.2, 1.8, 13.5));
    yachtHullGeo.translate(0, 0.85, 0);
    const yachtCabinGeo = track(new THREE.BoxGeometry(3.2, 1.5, 7.2));
    yachtCabinGeo.translate(0, 2.35, -0.4);
    const yachtFlyGeo = track(new THREE.BoxGeometry(2.4, 0.95, 3.8));
    yachtFlyGeo.translate(0, 3.55, -0.8);
    const yachtGlassMat = track(new THREE.MeshStandardMaterial({ color: '#0F172A', roughness: 0.15, metalness: 0.65 }));
    const yachtWhiteMat = track(new THREE.MeshStandardMaterial({ color: '#F8FAFC', roughness: 0.3, metalness: 0.12 }));

    const validPiers: { px: number; pz: number; idx: number }[] = [];
    for (let p = 0; p < 5; p++) {
      const px = terrainCenterX - 240 + p * 125;
      const pz = marinaBaseZ - 38;
      if (tryPlaceStructure(px, pz, 26, barrierHalfWidth + 24, 4)) {
        validPiers.push({ px, pz, idx: p });
      }
    }

    if (validPiers.length > 0) {
      const piers = new THREE.InstancedMesh(pierGeo, pierMat, validPiers.length);
      const hulls = new THREE.InstancedMesh(yachtHullGeo, yachtWhiteMat, validPiers.length * 2);
      const cabins = new THREE.InstancedMesh(yachtCabinGeo, yachtGlassMat, validPiers.length * 2);
      const flys = new THREE.InstancedMesh(yachtFlyGeo, yachtWhiteMat, validPiers.length * 2);

      validPiers.forEach(({ px, pz, idx: p }, vpIdx) => {
        dummy.position.set(px, waterY + 0.75, pz);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        piers.setMatrixAt(vpIdx, dummy.matrix);

        for (let side = 0; side < 2; side++) {
          const yIdx = vpIdx * 2 + side;
          const yx = px + (side === 0 ? -5.8 : 5.8);
          const yz = pz - 6 - side * 10;
          dummy.position.set(yx, waterY - 0.15, yz);
          dummy.rotation.set(0, (side === 0 ? 0.04 : -0.04) + p * 0.02, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          hulls.setMatrixAt(yIdx, dummy.matrix);
          cabins.setMatrixAt(yIdx, dummy.matrix);
          flys.setMatrixAt(yIdx, dummy.matrix);
        }
      });
      [piers, hulls, cabins, flys].forEach((m) => {
        m.instanceMatrix.needsUpdate = true;
        m.computeBoundingSphere();
        group.add(m);
      });
    }
  }

  // Urban / Industrial Close-Track Architectural Storefronts & Awning Canopies (Zero clipping margin)
  if (!isCanyonOrSummit && !isForestTrack) {
    const shopSpots: { x: number; y: number; z: number; yaw: number; sx: number; sy: number; sz: number }[] = [];
    for (let i = 4; i < SAMPLE_COUNT; i += 6) {
      if (isInsideAnyTunnel(i, 2) || isNearShortcutPortal(i, 5)) continue;
      const s = samples[i];
      const side = i % 2 === 0 ? 1 : -1;
      const sxOut = barrierHalfWidth + 24.0 + ((i * 5) % 9);
      const px = s.point.x + s.right.x * side * sxOut;
      const pz = s.point.z + s.right.z * side * sxOut;
      if (hasHarborBay && pz < minZ + 380 && px > minX - 80 && px < maxX + 120) continue;
      const shSx = 10 + (i % 3) * 3;
      const shSz = 12 + (i % 4) * 3;
      const shRad = Math.hypot(shSx, shSz) * 0.58;
      const py = sampleTerrainInfo(px, pz).height;
      if (py < -2) continue;
      if (!tryPlaceStructure(px, pz, shRad, barrierHalfWidth + shRad + 7.5, 3.0)) continue;
      shopSpots.push({
        x: px,
        y: py - 0.5,
        z: pz,
        yaw: Math.atan2(-s.tangent.x, -s.tangent.z),
        sx: shSx,
        sy: 7.5 + (i % 4) * 2.5,
        sz: shSz,
      });
    }
    if (shopSpots.length > 0) {
      const shopBodyGeo = track(new THREE.BoxGeometry(1, 1, 1));
      shopBodyGeo.translate(0, 0.5, 0);
      const shopTex = track(createBuildingFacadeTexture(maxAnisotropy, 'concrete'));
      const shopBodyMat = track(
        new THREE.MeshStandardMaterial({
          map: shopTex,
          color: '#FFFFFF',
          roughness: 0.62,
          metalness: 0.16,
        }),
      );
      const shopSignGeo = track(new THREE.BoxGeometry(1.06, 0.1, 1.04));
      const shopSignMat = track(
        new THREE.MeshBasicMaterial({
          color: '#FFFFFF',
        }),
      );
      const shopBodyPalette = [
        new THREE.Color('#F1F5F9'),
        new THREE.Color('#FDE68A'),
        new THREE.Color('#BAE6FD'),
        new THREE.Color('#FECDD3'),
      ];
      const shopNeonPalette = [
        new THREE.Color('#22D3EE'),
        new THREE.Color('#F43F5E'),
        new THREE.Color('#FACC15'),
        new THREE.Color('#34D399'),
        new THREE.Color('#A855F7'),
        new THREE.Color('#FB923C'),
      ];
      const shopsInst = new THREE.InstancedMesh(shopBodyGeo, shopBodyMat, shopSpots.length);
      const signsInst = new THREE.InstancedMesh(shopSignGeo, shopSignMat, shopSpots.length);
      const hvacGeo = track(new THREE.BoxGeometry(0.32, 0.18, 0.32));
      const hvacInst = new THREE.InstancedMesh(hvacGeo, steelMat, shopSpots.length);
      shopSpots.forEach((sh, idx) => {
        dummy.position.set(sh.x, sh.y, sh.z);
        dummy.rotation.set(0, sh.yaw, 0);
        dummy.scale.set(sh.sx, sh.sy, sh.sz);
        dummy.updateMatrix();
        shopsInst.setMatrixAt(idx, dummy.matrix);
        shopsInst.setColorAt(idx, shopBodyPalette[idx % shopBodyPalette.length]);

        dummy.position.set(sh.x, sh.y + sh.sy * 0.42, sh.z);
        dummy.scale.set(sh.sx, sh.sy, sh.sz);
        dummy.updateMatrix();
        signsInst.setMatrixAt(idx, dummy.matrix);
        signsInst.setColorAt(idx, shopNeonPalette[idx % shopNeonPalette.length]);

        dummy.position.set(sh.x, sh.y + sh.sy + 0.08 * sh.sy, sh.z);
        dummy.scale.set(sh.sx, sh.sy, sh.sz);
        dummy.updateMatrix();
        hvacInst.setMatrixAt(idx, dummy.matrix);
      });
      shopsInst.instanceMatrix.needsUpdate = true;
      signsInst.instanceMatrix.needsUpdate = true;
      hvacInst.instanceMatrix.needsUpdate = true;
      if (shopsInst.instanceColor) shopsInst.instanceColor.needsUpdate = true;
      if (signsInst.instanceColor) signsInst.instanceColor.needsUpdate = true;
      shopsInst.computeBoundingSphere();
      signsInst.computeBoundingSphere();
      hvacInst.computeBoundingSphere();
      group.add(shopsInst, signsInst, hvacInst);
    }
  }

  // --- 15. Multi-Tiered City Skyscrapers & Canyon / Alpine Cliff Formations ---
  interface BldgPlacement {
    x: number;
    y: number;
    z: number;
    sx: number;
    sy: number;
    sz: number;
    rot: number;
    variant: number;
  }
  const bldgItems: BldgPlacement[] = [];

  if (isCanyonOrSummit || isForestTrack) {
    for (let i = 0; i < SAMPLE_COUNT; i += 7) {
      const s = samples[i];
      [-1, 1].forEach((side, sIdx) => {
        const bx = s.point.x + s.right.x * side * (barrierHalfWidth + 56 + ((i * 5) % 30));
        const bz = s.point.z + s.right.z * side * (barrierHalfWidth + 56 + ((i * 5) % 30));
        const bSx = 22 + ((i + sIdx) % 4) * 6;
        const bSz = 22 + ((i + sIdx) % 3) * 7;
        // rockTier1 (ConeGeometry r=1.05) scaled by 1.15 reaches horizontal radius 1.2075 * max(bSx, bSz)
        const bRad = Math.max(bSx, bSz) * 1.24;
        if (tryPlaceStructure(bx, bz, bRad, barrierHalfWidth + bRad + 12.0, 5.5)) {
          bldgItems.push({
            x: bx,
            y: sampleTerrainInfo(bx, bz).height - 2,
            z: bz,
            sx: bSx,
            sy: trackId === 'blackridge_summit' ? 34 + ((i * 3) % 54) : 26 + ((i * 3) % 44),
            sz: bSz,
            rot: Math.atan2(-s.tangent.x, -s.tangent.z) + sIdx * 0.4,
            variant: 0,
          });
        }
      });
    }
  } else {
    const bStep = trackId === 'downtown_labyrinth' ? 4 : 6;
    for (let i = 0; i < SAMPLE_COUNT; i += bStep) {
      const s = samples[i];
      const yaw = Math.atan2(-s.tangent.x, -s.tangent.z);
      const isDowntown =
        trackId === 'downtown_labyrinth' ||
        (trackId === 'silverton_pass' && (s.progress < 0.14 || s.progress > 0.86)) ||
        (s.progress < 0.08 || s.progress > 0.93);
      [-1, 1].forEach((side, sIdx) => {
        const distOut = barrierHalfWidth + 48 + ((i + sIdx * 11) % 30);
        const bx = s.point.x + s.right.x * side * distOut;
        const bz = s.point.z + s.right.z * side * distOut;
        if (hasHarborBay && bz < minZ + 380 && bx > minX - 80 && bx < maxX + 120) return;
        const bSx = 18 + ((i + sIdx * 3) % 4) * 4;
        const bSz = 18 + ((i + sIdx * 5) % 4) * 4;
        // podiumGeo is 1.12x so actual footprint radius reaches hypot(bSx, bSz) * 0.56
        const bRad = Math.hypot(bSx, bSz) * 0.60;
        if (tryPlaceStructure(bx, bz, bRad, barrierHalfWidth + bRad + 8.0, 4.5)) {
          bldgItems.push({
            x: bx,
            y: sampleTerrainInfo(bx, bz).height - 1.5,
            z: bz,
            sx: bSx,
            sy: isDowntown ? 52 + ((i * 7) % 72) : 22 + ((i * 5) % 28),
            sz: bSz,
            rot: yaw,
            variant: (i + sIdx) % 3,
          });
        }
      });
    }

    // Outer city district skyline blocks for lush background depth (well back on scenic villa tracks)
    const outerBase = trackId === 'downtown_labyrinth' ? barrierHalfWidth + 48 : barrierHalfWidth + 78;
    const outerCount = trackId === 'downtown_labyrinth' ? 148 : 92;
    for (let k = 0; k < outerCount; k++) {
      const ang = k * 2.39996;
      const rad = 240 + ((k * 89) % Math.max(600, maxTrackRad + 180));
      const bx = terrainCenterX + Math.cos(ang) * rad;
      const bz = terrainCenterZ + Math.sin(ang) * rad;
      if (hasHarborBay && bz < minZ + 440 && bx > minX - 100 && bx < maxX + 140) continue;
      const bSx = 22 + (k % 4) * 5;
      const bSz = 22 + ((k + 2) % 4) * 5;
      const bRad = Math.hypot(bSx, bSz) * 0.60;
      if (tryPlaceStructure(bx, bz, bRad, Math.max(outerBase, barrierHalfWidth + bRad + 8.0), 4.5)) {
        bldgItems.push({
          x: bx,
          y: sampleTerrainInfo(bx, bz).height - 1.5,
          z: bz,
          sx: bSx,
          sy: 32 + ((k * 11) % 64),
          sz: bSz,
          rot: (k % 8) * (Math.PI * 0.25),
          variant: k % 3,
        });
      }
    }
  }

  // Shortcut-corridor adjacent structures/rocks so shortcuts feel rich and grounded across all 10 tracks
  shortcuts.forEach((sc, scOrd) => {
    for (let j = Math.max(6, Math.floor(sc.points.length * 0.16)); j <= sc.points.length - 7; j += 7) {
      const sp = sc.points[j];
      const st = sc.tangents[j];
      const sRight = new THREE.Vector3().crossVectors(st, up).normalize();
      const distOut = sc.halfWidth + 24 + ((j * 7 + scOrd * 5) % 14);
      const bx = sp.x + sRight.x * sc.side * distOut;
      const bz = sp.z + sRight.z * sc.side * distOut;
      if (hasHarborBay && bz < minZ + 360 && bx > minX - 80 && bx < maxX + 120) continue;
      const bSx = isCanyonOrSummit || isForestTrack ? 18 + (j % 3) * 5 : 14 + (j % 3) * 4;
      const bSz = isCanyonOrSummit || isForestTrack ? 18 + (j % 4) * 5 : 14 + (j % 4) * 4;
      const bRad = isCanyonOrSummit || isForestTrack ? Math.max(bSx, bSz) * 1.24 : Math.hypot(bSx, bSz) * 0.6;
      if (tryPlaceStructure(bx, bz, bRad, barrierHalfWidth + bRad + 7.5, 4.5)) {
        bldgItems.push({
          x: bx,
          y: sampleTerrainInfo(bx, bz).height - (isCanyonOrSummit || isForestTrack ? 2.0 : 1.5),
          z: bz,
          sx: bSx,
          sy: isCanyonOrSummit || isForestTrack ? 22 + (j % 5) * 7 : 20 + ((j + scOrd) % 4) * 8,
          sz: bSz,
          rot: Math.atan2(-st.x, -st.z),
          variant: (j + scOrd) % 3,
        });
      }
    }
  });

  if (bldgItems.length > 0) {
    if (isCanyonOrSummit || isForestTrack) {
      const mtnRockTex = track(createBuildingFacadeTexture(maxAnisotropy, 'rock'));
      const rockTier1 = track(new THREE.ConeGeometry(1.05, 1.0, 6));
      rockTier1.translate(0, 0.5, 0);
      const rockTier2 = track(new THREE.DodecahedronGeometry(0.68, 1));
      const rockTier3 = track(new THREE.ConeGeometry(0.62, 0.52, 5));
      rockTier3.translate(0, 0.26, 0);
      const rockMat = track(
        new THREE.MeshStandardMaterial({
          map: mtnRockTex,
          color: isForestTrack ? '#64748B' : trackId === 'blackridge_summit' ? '#6B7A90' : '#9A633C',
          roughness: 0.94,
          metalness: 0.04,
        }),
      );
      const capRockMat = track(
        new THREE.MeshStandardMaterial({
          map: mtnRockTex,
          color: trackId === 'blackridge_summit' ? '#CBD5E1' : isForestTrack ? '#475569' : '#784E2F',
          roughness: 0.9,
          metalness: 0.04,
        }),
      );
      const rocks = new THREE.InstancedMesh(rockTier1, rockMat, bldgItems.length);
      const shoulders = new THREE.InstancedMesh(rockTier2, rockMat, bldgItems.length);
      const caps = new THREE.InstancedMesh(rockTier3, capRockMat, bldgItems.length);
      bldgItems.forEach((bp, i) => {
        const totalH = bp.sy + 16;
        dummy.position.set(bp.x, bp.y - 16, bp.z);
        dummy.rotation.set(0, bp.rot, 0);
        dummy.scale.set(bp.sx * 1.15, totalH, bp.sz * 1.15);
        dummy.updateMatrix();
        rocks.setMatrixAt(i, dummy.matrix);

        dummy.position.set(bp.x + Math.cos(bp.rot) * bp.sx * 0.28, bp.y - 4 + bp.sy * 0.24, bp.z + Math.sin(bp.rot) * bp.sz * 0.28);
        dummy.rotation.set(0.18, bp.rot + 0.9, 0.12);
        dummy.scale.set(bp.sx * 0.72, bp.sy * 0.42, bp.sz * 0.72);
        dummy.updateMatrix();
        shoulders.setMatrixAt(i, dummy.matrix);

        dummy.position.set(bp.x, bp.y + bp.sy * 0.56, bp.z);
        dummy.rotation.set(0, bp.rot + 0.55, 0);
        dummy.scale.set(bp.sx * 0.58, bp.sy * 0.46, bp.sz * 0.58);
        dummy.updateMatrix();
        caps.setMatrixAt(i, dummy.matrix);
      });
      rocks.instanceMatrix.needsUpdate = true;
      shoulders.instanceMatrix.needsUpdate = true;
      caps.instanceMatrix.needsUpdate = true;
      rocks.computeBoundingSphere();
      shoulders.computeBoundingSphere();
      caps.computeBoundingSphere();
      group.add(rocks, shoulders, caps);
    } else {
      const podiumGeo = track(new THREE.BoxGeometry(1.12, 1, 1.12));
      podiumGeo.translate(0, 0.5, 0);
      const shaftGeo = track(new THREE.BoxGeometry(1, 1, 1));
      shaftGeo.translate(0, 0.5, 0);
      const setbackGeo = track(new THREE.BoxGeometry(0.68, 1, 0.68));
      setbackGeo.translate(0, 0.5, 0);
      const roofCrownGeo = track(new THREE.BoxGeometry(0.72, 0.65, 0.72));
      const spireGeo = track(new THREE.CylinderGeometry(0.16, 0.34, 10, 6));
      spireGeo.translate(0, 5, 0);
      const beaconGeo = track(new THREE.SphereGeometry(0.42, 6, 6));

      const winGlow = environment === 'midnight_neon' ? 0.52 : environment === 'noon_clear' ? 0.04 : 0.24;
      const podiumMat = track(new THREE.MeshStandardMaterial({ color: '#1E293B', roughness: 0.72, metalness: 0.24 }));
      const crownMat = track(new THREE.MeshStandardMaterial({ color: '#334155', metalness: 0.58, roughness: 0.34 }));
      const roofNeonMat = track(
        new THREE.MeshBasicMaterial({
          color: '#FFFFFF',
        }),
      );
      const roofNeonPalette = [
        new THREE.Color('#22D3EE'),
        new THREE.Color('#F43F5E'),
        new THREE.Color('#FACC15'),
        new THREE.Color('#34D399'),
        new THREE.Color('#A855F7'),
        new THREE.Color('#FB923C'),
      ];
      const beaconRedMat = track(
        new THREE.MeshStandardMaterial({ color: '#EF4444', emissive: new THREE.Color('#EF4444'), emissiveIntensity: 3.0 }),
      );
      const glassTex = track(createBuildingFacadeTexture(maxAnisotropy, 'glass'));
      const concreteTex = track(createBuildingFacadeTexture(maxAnisotropy, 'concrete'));
      const indTex = track(createBuildingFacadeTexture(maxAnisotropy, 'industrial'));

      const glassMat = track(
        new THREE.MeshStandardMaterial({
          map: glassTex,
          color: '#FFFFFF',
          emissiveMap: glassTex,
          emissive: new THREE.Color('#FFFFFF'),
          emissiveIntensity: winGlow,
          roughness: 0.28,
          metalness: 0.44,
        }),
      );
      const concreteMat = track(
        new THREE.MeshStandardMaterial({
          map: concreteTex,
          color: '#FFFFFF',
          emissiveMap: concreteTex,
          emissive: new THREE.Color('#FFFFFF'),
          emissiveIntensity: winGlow * 0.72,
          roughness: 0.68,
          metalness: 0.14,
        }),
      );
      const indMat = track(
        new THREE.MeshStandardMaterial({
          map: indTex,
          color: '#FFFFFF',
          emissiveMap: indTex,
          emissive: new THREE.Color('#FFFFFF'),
          emissiveIntensity: winGlow * 0.72,
          roughness: 0.74,
          metalness: 0.2,
        }),
      );
      const mats = [glassMat, concreteMat, indMat];

      [0, 1, 2].forEach((vIdx) => {
        const subset = bldgItems.filter((b) => b.variant === vIdx);
        if (!subset.length) return;
        const podiums = new THREE.InstancedMesh(podiumGeo, podiumMat, subset.length);
        const shafts = new THREE.InstancedMesh(shaftGeo, mats[vIdx], subset.length);
        const setbacks = new THREE.InstancedMesh(setbackGeo, crownMat, subset.length);
        const neonCrowns = new THREE.InstancedMesh(roofCrownGeo, roofNeonMat, subset.length);
        const tallOnes = subset.filter((b) => b.sy > 56);
        const spires = tallOnes.length > 0 ? new THREE.InstancedMesh(spireGeo, crownMat, tallOnes.length) : null;
        const beacons = tallOnes.length > 0 ? new THREE.InstancedMesh(beaconGeo, beaconRedMat, tallOnes.length) : null;
        let spIdx = 0;

        subset.forEach((bp, idx) => {
          const podH = Math.max(6.5, bp.sy * 0.18);
          const shaftH = Math.max(10, bp.sy - podH);

          dummy.position.set(bp.x, bp.y - 16, bp.z);
          dummy.rotation.set(0, bp.rot, 0);
          dummy.scale.set(bp.sx, podH + 16, bp.sz);
          dummy.updateMatrix();
          podiums.setMatrixAt(idx, dummy.matrix);

          dummy.position.set(bp.x, bp.y + podH, bp.z);
          dummy.scale.set(bp.sx, shaftH, bp.sz);
          dummy.updateMatrix();
          shafts.setMatrixAt(idx, dummy.matrix);

          dummy.position.set(bp.x, bp.y + bp.sy, bp.z);
          dummy.scale.set(bp.sx, 6.2, bp.sz);
          dummy.updateMatrix();
          setbacks.setMatrixAt(idx, dummy.matrix);

          dummy.position.set(bp.x, bp.y + bp.sy + 5.7, bp.z);
          dummy.scale.set(bp.sx, 1, bp.sz);
          dummy.updateMatrix();
          neonCrowns.setMatrixAt(idx, dummy.matrix);
          neonCrowns.setColorAt(idx, roofNeonPalette[(idx + vIdx) % roofNeonPalette.length]);

          if (spires && beacons && bp.sy > 56) {
            dummy.position.set(bp.x, bp.y + bp.sy + 6.2, bp.z);
            dummy.scale.set(1, 1, 1);
            dummy.updateMatrix();
            spires.setMatrixAt(spIdx, dummy.matrix);

            dummy.position.set(bp.x, bp.y + bp.sy + 16.4, bp.z);
            dummy.updateMatrix();
            beacons.setMatrixAt(spIdx, dummy.matrix);
            spIdx++;
          }
        });

        [podiums, shafts, setbacks, neonCrowns].forEach((m) => {
          m.instanceMatrix.needsUpdate = true;
          m.computeBoundingSphere();
          group.add(m);
        });
        if (neonCrowns.instanceColor) neonCrowns.instanceColor.needsUpdate = true;
        if (spires && beacons) {
          spires.instanceMatrix.needsUpdate = true;
          spires.computeBoundingSphere();
          beacons.instanceMatrix.needsUpdate = true;
          beacons.computeBoundingSphere();
          group.add(spires, beacons);
        }
      });
    }
  }

  // --- 15B. Environment-Adapted Foliage, Shrubs & Boulders (Placed AFTER all structures to prevent clipping into roofs) ---
  interface TreeSpot {
    x: number;
    y: number;
    z: number;
    scale: number;
    tint: THREE.Color;
    kind: 'palm' | 'broadleaf';
  }
  const treePositions: TreeSpot[] = [];
  const foliagePalette =
    isForestTrack || environment === 'noon_clear' || environment === 'dawn_mist' || environment === 'mediterranean_day'
      ? [
          new THREE.Color('#16A34A'),
          new THREE.Color('#22C55E'),
          new THREE.Color('#65A30D'),
          new THREE.Color('#10B981'),
          new THREE.Color('#84CC16'),
        ]
      : environment === 'canyon_sun'
        ? [
            new THREE.Color('#F97316'),
            new THREE.Color('#F59E0B'),
            new THREE.Color('#84CC16'),
            new THREE.Color('#65A30D'),
            new THREE.Color('#EAB308'),
          ]
        : [
            new THREE.Color('#F59E0B'),
            new THREE.Color('#EA580C'),
            new THREE.Color('#22C55E'),
            new THREE.Color('#10B981'),
            new THREE.Color('#84CC16'),
            new THREE.Color('#FACC15'),
          ];

  const treeStep = isForestTrack ? 2 : 3;
  for (let i = 0; i < SAMPLE_COUNT; i += treeStep) {
    const s = samples[i];
    const side = i % 2 === 0 ? 1 : -1;
    const distOut = barrierHalfWidth + 13 + ((i * 7) % 16);
    const tx = s.point.x + s.right.x * side * distOut;
    const tz = s.point.z + s.right.z * side * distOut;
    if (hasHarborBay && tz < minZ + 380 && tx > minX - 80 && tx < maxX + 120) continue;
    const forestBoost = trackId === 'heritage_forest' ? 1.38 : isForestTrack ? 1.15 : 0.94;
    const tScale = forestBoost + ((i * 13) % 7) * 0.11;
    const ty = sampleTerrainInfo(tx, tz).height;
    if (ty > -3 && tryPlaceStructure(tx, tz, 4.2 * tScale, barrierHalfWidth + 11.5, 1.5)) {
      const nearCoast = hasHarborBay && tz < minZ + 560;
      treePositions.push({
        x: tx,
        y: ty - 0.3,
        z: tz,
        scale: tScale,
        tint: foliagePalette[i % foliagePalette.length],
        kind: nearCoast || ((trackId === 'rockport_loop' || trackId === 'camden_coast') && i % 3 === 0) ? 'palm' : 'broadleaf',
      });
    }
  }

  for (let t = 0; t < (isForestTrack ? 340 : 250); t++) {
    const ang = t * 2.39996;
    const rad = 130 + ((t * 73) % 1650);
    const tx = terrainCenterX + Math.cos(ang) * rad;
    const tz = terrainCenterZ + Math.sin(ang) * rad;
    if (hasHarborBay && tz < minZ + 380 && tx > minX - 80 && tx < maxX + 120) continue;
    const tScale = (trackId === 'heritage_forest' ? 1.32 : 1.0) + (t % 5) * 0.16;
    const ty = sampleTerrainInfo(tx, tz).height;
    if (ty > -3 && tryPlaceStructure(tx, tz, 4.2 * tScale, barrierHalfWidth + 26, 1.5)) {
      const nearCoast = hasHarborBay && tz < minZ + 560;
      treePositions.push({
        x: tx,
        y: ty - 0.4,
        z: tz,
        scale: tScale,
        tint: foliagePalette[t % foliagePalette.length],
        kind: nearCoast ? 'palm' : 'broadleaf',
      });
    }
  }

  const palmTrees = treePositions.filter((t) => t.kind === 'palm');
  const broadTrees = treePositions.filter((t) => t.kind === 'broadleaf');

  if (palmTrees.length > 0) {
    const palmLowerGeo = track(new THREE.CylinderGeometry(0.28, 0.44, 4.6, 7));
    palmLowerGeo.translate(0, 2.3, 0);
    const palmUpperGeo = track(new THREE.CylinderGeometry(0.20, 0.28, 4.2, 7));
    palmUpperGeo.translate(0, 2.1, 0);
    const palmTrunkMat = track(new THREE.MeshStandardMaterial({ color: '#6B4F35', roughness: 0.92 }));
    const palmFrondGeo = track(new THREE.BoxGeometry(0.95, 0.14, 3.6));
    palmFrondGeo.translate(0, 0, 1.8);
    const palmFrondMat = track(new THREE.MeshStandardMaterial({ color: '#2F855A', roughness: 0.72 }));

    const pLow = new THREE.InstancedMesh(palmLowerGeo, palmTrunkMat, palmTrees.length);
    const pUp = new THREE.InstancedMesh(palmUpperGeo, palmTrunkMat, palmTrees.length);
    const pFronds = new THREE.InstancedMesh(palmFrondGeo, palmFrondMat, palmTrees.length * 6);
    const frondTint = new THREE.Color('#38A169');

    palmTrees.forEach((tp, idx) => {
      const yaw = idx * 1.15;
      const lean = 0.08 + (idx % 3) * 0.03;
      dummy.position.set(tp.x, tp.y, tp.z);
      dummy.rotation.set(lean, yaw, 0, 'YXZ');
      dummy.scale.setScalar(tp.scale);
      dummy.updateMatrix();
      pLow.setMatrixAt(idx, dummy.matrix);

      const topX = tp.x + Math.sin(yaw) * Math.sin(lean) * 4.4 * tp.scale;
      const topZ = tp.z + Math.cos(yaw) * Math.sin(lean) * 4.4 * tp.scale;
      const topY = tp.y + Math.cos(lean) * 4.4 * tp.scale;
      dummy.position.set(topX, topY, topZ);
      dummy.rotation.set(lean * 1.4, yaw, 0, 'YXZ');
      dummy.scale.setScalar(tp.scale);
      dummy.updateMatrix();
      pUp.setMatrixAt(idx, dummy.matrix);

      const crownX = topX + Math.sin(yaw) * Math.sin(lean * 1.4) * 4.0 * tp.scale;
      const crownZ = topZ + Math.cos(yaw) * Math.sin(lean * 1.4) * 4.0 * tp.scale;
      const crownY = topY + Math.cos(lean * 1.4) * 4.0 * tp.scale;
      for (let f = 0; f < 6; f++) {
        const fYaw = yaw + (f / 6) * Math.PI * 2;
        dummy.position.set(crownX, crownY, crownZ);
        dummy.rotation.set(0.32 + (f % 2) * 0.14, fYaw, 0, 'YXZ');
        dummy.scale.set(tp.scale, tp.scale, tp.scale * (0.92 + (f % 3) * 0.1));
        dummy.updateMatrix();
        pFronds.setMatrixAt(idx * 6 + f, dummy.matrix);
        pFronds.setColorAt(idx * 6 + f, f % 2 === 0 ? frondTint : tp.tint);
      }
    });
    [pLow, pUp, pFronds].forEach((m) => {
      m.instanceMatrix.needsUpdate = true;
      m.computeBoundingSphere();
      group.add(m);
    });
    if (pFronds.instanceColor) pFronds.instanceColor.needsUpdate = true;
  }

  if (broadTrees.length > 0) {
    const trunkGeo = track(new THREE.CylinderGeometry(0.28, 0.48, 4.4, 7));
    trunkGeo.translate(0, 2.2, 0);
    const trunkMat = track(new THREE.MeshStandardMaterial({ color: '#4A3222', roughness: 0.94 }));
    const crownMainGeo = track(new THREE.DodecahedronGeometry(2.6, 1));
    crownMainGeo.translate(0, 5.8, 0);
    const crownSideGeo = track(new THREE.DodecahedronGeometry(1.85, 1));
    crownSideGeo.translate(1.25, 4.9, 0.7);
    const crownTopGeo = track(new THREE.DodecahedronGeometry(1.65, 1));
    crownTopGeo.translate(-0.85, 6.8, -0.6);
    const foliageMat = track(new THREE.MeshStandardMaterial({ color: '#FFFFFF', roughness: 0.84, metalness: 0.02 }));

    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, broadTrees.length);
    const leaves1 = new THREE.InstancedMesh(crownMainGeo, foliageMat, broadTrees.length);
    const leaves2 = new THREE.InstancedMesh(crownSideGeo, foliageMat, broadTrees.length);
    const leaves3 = new THREE.InstancedMesh(crownTopGeo, foliageMat, broadTrees.length);

    broadTrees.forEach((tp, idx) => {
      dummy.position.set(tp.x, tp.y, tp.z);
      dummy.rotation.set(0, idx * 0.85, 0);
      dummy.scale.set(tp.scale * (0.95 + (idx % 3) * 0.08), tp.scale, tp.scale * (0.95 + ((idx + 1) % 3) * 0.08));
      dummy.updateMatrix();
      trunks.setMatrixAt(idx, dummy.matrix);
      leaves1.setMatrixAt(idx, dummy.matrix);
      leaves2.setMatrixAt(idx, dummy.matrix);
      leaves3.setMatrixAt(idx, dummy.matrix);
      leaves1.setColorAt(idx, tp.tint);
      leaves2.setColorAt(idx, tp.tint);
      leaves3.setColorAt(idx, tp.tint);
    });
    [trunks, leaves1, leaves2, leaves3].forEach((m) => {
      m.instanceMatrix.needsUpdate = true;
      m.computeBoundingSphere();
      group.add(m);
    });
    if (leaves1.instanceColor) leaves1.instanceColor.needsUpdate = true;
    if (leaves2.instanceColor) leaves2.instanceColor.needsUpdate = true;
    if (leaves3.instanceColor) leaves3.instanceColor.needsUpdate = true;
  }

  // Trackside Bushes, Shrub Clusters & Rock Outcrops along road verges (Strictly clear of buildings & shortcuts)
  const bushSpots: { x: number; y: number; z: number; sx: number; sy: number; sz: number; tint: THREE.Color }[] = [];
  const rockSpots: { x: number; y: number; z: number; sx: number; sy: number; sz: number; rot: number }[] = [];
  for (let i = 2; i < SAMPLE_COUNT; i += 3) {
    if (isInsideAnyTunnel(i, 1) || isNearShortcutPortal(i, 3)) continue;
    const s = samples[i];
    const side = i % 2 === 0 ? 1 : -1;
    const distOut = barrierHalfWidth + 6.5 + ((i * 11) % 10);
    const bx = s.point.x + s.right.x * side * distOut;
    const bz = s.point.z + s.right.z * side * distOut;
    if (hasHarborBay && bz < minZ + 380 && bx > minX - 80 && bx < maxX + 120) continue;
    const by = Math.max(s.point.y - 0.8, sampleTerrainInfo(bx, bz).height);
    if (by < -2.2) continue;
    if (!tryPlaceStructure(bx, bz, 2.8, barrierHalfWidth + 5.6, 1.0)) continue;

    if (isCanyonOrSummit && i % 6 === 0) {
      rockSpots.push({
        x: bx,
        y: by + 0.4,
        z: bz,
        sx: 1.6 + (i % 4) * 0.7,
        sy: 1.0 + (i % 3) * 0.55,
        sz: 1.5 + ((i * 3) % 4) * 0.65,
        rot: i * 0.7,
      });
    } else {
      bushSpots.push({
        x: bx,
        y: by + 0.35,
        z: bz,
        sx: 1.2 + (i % 4) * 0.42,
        sy: 0.75 + (i % 3) * 0.3,
        sz: 1.2 + ((i + 2) % 4) * 0.4,
        tint: foliagePalette[(i + 1) % foliagePalette.length],
      });
    }
  }
  if (bushSpots.length > 0) {
    const bushGeo = track(new THREE.IcosahedronGeometry(1.15, 1));
    const bushMat = track(new THREE.MeshStandardMaterial({ color: '#FFFFFF', roughness: 0.88, metalness: 0.02 }));
    const bushInst = new THREE.InstancedMesh(bushGeo, bushMat, bushSpots.length);
    bushSpots.forEach((bs, idx) => {
      dummy.position.set(bs.x, bs.y, bs.z);
      dummy.rotation.set(0, idx * 0.55, 0);
      dummy.scale.set(bs.sx, bs.sy, bs.sz);
      dummy.updateMatrix();
      bushInst.setMatrixAt(idx, dummy.matrix);
      bushInst.setColorAt(idx, bs.tint);
    });
    bushInst.instanceMatrix.needsUpdate = true;
    if (bushInst.instanceColor) bushInst.instanceColor.needsUpdate = true;
    bushInst.computeBoundingSphere();
    group.add(bushInst);
  }
  if (rockSpots.length > 0) {
    const bldRockGeo = track(new THREE.DodecahedronGeometry(1.3, 0));
    const bldRockMat = track(
      new THREE.MeshStandardMaterial({
        color: trackId === 'blackridge_summit' ? '#64748B' : '#854D27',
        roughness: 0.95,
        metalness: 0.04,
      }),
    );
    const rockInst = new THREE.InstancedMesh(bldRockGeo, bldRockMat, rockSpots.length);
    rockSpots.forEach((rs, idx) => {
      dummy.position.set(rs.x, rs.y, rs.z);
      dummy.rotation.set(0.2 * idx, rs.rot, 0.1 * idx);
      dummy.scale.set(rs.sx, rs.sy, rs.sz);
      dummy.updateMatrix();
      rockInst.setMatrixAt(idx, dummy.matrix);
    });
    rockInst.instanceMatrix.needsUpdate = true;
    rockInst.computeBoundingSphere();
    group.add(rockInst);
  }

  // --- 16. Distant Horizon Skyline / Mountain Silhouette Ring (Strictly Outside Track Perimeter & Placed Structures) ---
  const horizonTargetCount = 56;
  const horizonSpots: { hx: number; hz: number; ang: number; i: number }[] = [];
  for (let i = 0; i < horizonTargetCount; i++) {
    const ang = (i / horizonTargetCount) * Math.PI * 2;
    const rad = maxTrackRad + 340 + (i % 4) * 105;
    const hx = terrainCenterX + Math.cos(ang) * rad;
    const hz = terrainCenterZ + Math.sin(ang) * rad;
    if (isClearOfTrack(hx, hz, barrierHalfWidth + 230) && isClearOfPlaced(hx, hz, 130, 12)) {
      horizonSpots.push({ hx, hz, ang, i });
    }
  }
  if (horizonSpots.length > 0) {
    if (isCanyonOrSummit || isForestTrack) {
      const peakGeo = track(new THREE.ConeGeometry(85, 1, 6));
      peakGeo.translate(0, 0.5, 0);
      const peakMat = track(
        new THREE.MeshStandardMaterial({
          color: trackId === 'blackridge_summit' ? '#334155' : isForestTrack ? '#1E3A2F' : '#4E3122',
          roughness: 0.96,
          metalness: 0.02,
        }),
      );
      const peaks = new THREE.InstancedMesh(peakGeo, peakMat, horizonSpots.length);
      horizonSpots.forEach((hs, idx) => {
        const hScale = 165 + ((hs.i * 29) % 140);
        const baseH = Math.min(-6, sampleTerrainInfo(hs.hx, hs.hz).height - 8);
        dummy.position.set(hs.hx, baseH, hs.hz);
        dummy.rotation.set(0, hs.ang + 0.4, 0);
        dummy.scale.set(1.25 + (hs.i % 3) * 0.35, hScale, 1.15 + (hs.i % 2) * 0.4);
        dummy.updateMatrix();
        peaks.setMatrixAt(idx, dummy.matrix);
      });
      peaks.instanceMatrix.needsUpdate = true;
      peaks.computeBoundingSphere();
      group.add(peaks);
    } else {
      const skyTowerGeo = track(new THREE.BoxGeometry(1, 1, 1));
      skyTowerGeo.translate(0, 0.5, 0);
      const skyGlassTex = track(createBuildingFacadeTexture(maxAnisotropy, 'glass'));
      const skyTowerMat = track(
        new THREE.MeshStandardMaterial({
          map: skyGlassTex,
          color: '#1E293B',
          emissiveMap: skyGlassTex,
          emissive: new THREE.Color(environment === 'midnight_neon' ? '#38BDF8' : '#F59E0B'),
          emissiveIntensity: environment === 'noon_clear' ? 0.08 : 0.42,
          roughness: 0.55,
          metalness: 0.35,
        }),
      );
      const skyTowers = new THREE.InstancedMesh(skyTowerGeo, skyTowerMat, horizonSpots.length);
      horizonSpots.forEach((hs, idx) => {
        const h = 130 + ((hs.i * 37) % 175);
        const w = 48 + (hs.i % 4) * 14;
        const baseH = Math.min(-6, sampleTerrainInfo(hs.hx, hs.hz).height - 4);
        dummy.position.set(hs.hx, baseH, hs.hz);
        dummy.rotation.set(0, hs.ang, 0);
        dummy.scale.set(w, h, w * 0.85);
        dummy.updateMatrix();
        skyTowers.setMatrixAt(idx, dummy.matrix);
      });
      skyTowers.instanceMatrix.needsUpdate = true;
      skyTowers.computeBoundingSphere();
      group.add(skyTowers);
    }
  }

  // --- 16B. High-Altitude Ambient Sky Life (Airships & Hot-Air Balloons, Zero Road Clutter) ---
  let maxTrackY = 0;
  for (let i = 0; i < samples.length; i++) {
    if (samples[i].point.y > maxTrackY) maxTrackY = samples[i].point.y;
  }
  const skyBaseY = Math.max(64, maxTrackY + 52);

  const animAirships: {
    group: THREE.Group;
    orbitRadius: number;
    baseAngle: number;
    speed: number;
    baseY: number;
  }[] = [];
  const blimpHullGeo = track(new THREE.SphereGeometry(1, 14, 10));
  blimpHullGeo.scale(7.5, 5.2, 22);
  const blimpFinGeo = track(new THREE.BoxGeometry(0.45, 7.2, 5.5));
  const blimpCabinGeo = track(new THREE.BoxGeometry(2.8, 2.2, 9.5));
  const blimpLedGeo = track(new THREE.BoxGeometry(15.2, 1.35, 16));
  const blimpHullMat = track(new THREE.MeshStandardMaterial({ color: '#1E293B', metalness: 0.45, roughness: 0.38 }));
  const blimpLedMat = track(
    new THREE.MeshStandardMaterial({
      color: '#F59E0B',
      emissive: new THREE.Color('#F59E0B'),
      emissiveIntensity: environment === 'noon_clear' ? 1.1 : 3.2,
    }),
  );

  for (let bIdx = 0; bIdx < 2; bIdx++) {
    const blimp = new THREE.Group();
    const hull = new THREE.Mesh(blimpHullGeo, blimpHullMat);
    const led = new THREE.Mesh(blimpLedGeo, blimpLedMat);
    led.position.set(0, -0.3, 0);
    const cabin = new THREE.Mesh(blimpCabinGeo, steelMat);
    cabin.position.set(0, -5.8, 1.5);
    const vFin = new THREE.Mesh(blimpFinGeo, steelMat);
    vFin.position.set(0, 3.2, 16.5);
    const hFin = new THREE.Mesh(blimpFinGeo, steelMat);
    hFin.rotation.z = Math.PI / 2;
    hFin.position.set(0, 0, 16.5);
    blimp.add(hull, led, cabin, vFin, hFin);
    const orbitRadius = Math.max(180, maxTrackRad * (0.68 + bIdx * 0.24));
    const baseAngle = bIdx * Math.PI + 0.5;
    const baseY = skyBaseY + bIdx * 24;
    blimp.position.set(
      terrainCenterX + Math.cos(baseAngle) * orbitRadius,
      baseY,
      terrainCenterZ + Math.sin(baseAngle) * orbitRadius,
    );
    group.add(blimp);
    animAirships.push({
      group: blimp,
      orbitRadius,
      baseAngle,
      speed: 0.038 + bIdx * 0.016,
      baseY,
    });
  }

  const animBalloons: { group: THREE.Group; baseX: number; baseY: number; baseZ: number; phase: number }[] = [];
  const balloonEnvGeo = track(new THREE.SphereGeometry(5.2, 10, 8));
  balloonEnvGeo.scale(1, 1.25, 1);
  const balloonBasketGeo = track(new THREE.BoxGeometry(2.1, 1.6, 2.1));
  const balloonPalette = ['#EF4444', '#06B6D4', '#F59E0B'];
  for (let k = 0; k < 3; k++) {
    const bMat = track(
      new THREE.MeshStandardMaterial({
        color: balloonPalette[k % balloonPalette.length],
        emissive: new THREE.Color(balloonPalette[k % balloonPalette.length]),
        emissiveIntensity: environment === 'midnight_neon' ? 0.85 : 0.22,
        roughness: 0.6,
      }),
    );
    const bGroup = new THREE.Group();
    const envMesh = new THREE.Mesh(balloonEnvGeo, bMat);
    const basket = new THREE.Mesh(balloonBasketGeo, concreteStructMat);
    basket.position.set(0, -8.2, 0);
    bGroup.add(envMesh, basket);
    const ang = (k / 3) * Math.PI * 2 + 0.85;
    const rad = maxTrackRad + 125 + k * 42;
    const bx = terrainCenterX + Math.cos(ang) * rad;
    const bz = terrainCenterZ + Math.sin(ang) * rad;
    const by = skyBaseY - 12 + k * 14;
    bGroup.position.set(bx, by, bz);
    group.add(bGroup);
    animBalloons.push({ group: bGroup, baseX: bx, baseY: by, baseZ: bz, phase: k * 2.1 });
  }

  const baseLampGlow = lampGlowScale;
  const baseArchGlow = archNeonMat.emissiveIntensity;
  const baseGsGlow = gsFloodMat.emissiveIntensity;

  const setAtmosphereLighting = (darknessFactor: number, roadWetness: number, rainIntensity: number) => {
    const nightOrRain = Math.max(
      0,
      Math.min(1, darknessFactor * 0.92 + Math.max(rainIntensity, roadWetness * 0.7) * 0.42),
    );
    lampMat.emissiveIntensity = THREE.MathUtils.lerp(Math.min(0.65, baseLampGlow), Math.max(4.4, baseLampGlow + 1.2), nightOrRain);
    haloMat.opacity = THREE.MathUtils.lerp(0.08, 0.72, nightOrRain);
    poolMat.opacity = THREE.MathUtils.lerp(0.07, 0.92, nightOrRain);
    archNeonMat.emissiveIntensity = THREE.MathUtils.lerp(Math.min(0.95, baseArchGlow), Math.max(4.2, baseArchGlow + 0.7), nightOrRain);
    gsFloodMat.emissiveIntensity = THREE.MathUtils.lerp(Math.min(0.65, baseGsGlow), Math.max(3.9, baseGsGlow + 0.6), nightOrRain);
    blimpLedMat.emissiveIntensity = THREE.MathUtils.lerp(0.9, 3.8, nightOrRain);
  };

  // --- Analytical Track Query (supports multi-level upper/lower bridge deck disambiguation via currentY) ---
  const getClosestTrackInfo = (x: number, z: number, hintIndex?: number, currentY?: number) => {
    let bestIdx = 0;
    let bestDistSq = Infinity;
    let bestScore = Infinity;

    if (hintIndex !== undefined && hintIndex >= 0 && hintIndex < SAMPLE_COUNT) {
      const windowRadius = 38;
      for (let offset = -windowRadius; offset <= windowRadius; offset++) {
        const idx = (hintIndex + offset + SAMPLE_COUNT) % SAMPLE_COUNT;
        const p = samples[idx].point;
        const dx = x - p.x;
        const dz = z - p.z;
        const dSq = dx * dx + dz * dz;
        const dy = currentY !== undefined ? currentY - p.y : 0;
        const score = dSq + dy * dy * 16;
        if (score < bestScore) {
          bestScore = score;
          bestDistSq = dSq;
          bestIdx = idx;
        }
      }
      if (bestDistSq > 95 * 95) {
        const hintPt = samples[hintIndex].point;
        const maxAnchorDistSq = 240 * 240;
        let localAnchorScore = bestScore;
        let localAnchorDistSq = bestDistSq;
        let localAnchorIdx = bestIdx;
        for (let i = 0; i < SAMPLE_COUNT; i++) {
          const p = samples[i].point;
          const adx = p.x - hintPt.x;
          const adz = p.z - hintPt.z;
          if (adx * adx + adz * adz > maxAnchorDistSq) continue;
          const dx = x - p.x;
          const dz = z - p.z;
          const dSq = dx * dx + dz * dz;
          const dy = currentY !== undefined ? currentY - p.y : 0;
          const score = dSq + dy * dy * 16;
          if (score < localAnchorScore) {
            localAnchorScore = score;
            localAnchorDistSq = dSq;
            localAnchorIdx = i;
          }
        }
        bestIdx = localAnchorIdx;
        bestDistSq = localAnchorDistSq;
      }
    } else {
      for (let i = 0; i < SAMPLE_COUNT; i++) {
        const p = samples[i].point;
        const dx = x - p.x;
        const dz = z - p.z;
        const dSq = dx * dx + dz * dz;
        const dy = currentY !== undefined ? currentY - p.y : 0;
        const score = dSq + dy * dy * 16;
        if (score < bestScore) {
          bestScore = score;
          bestDistSq = dSq;
          bestIdx = i;
        }
      }
    }

    const s = samples[bestIdx];
    const prevS = samples[(bestIdx - 1 + SAMPLE_COUNT) % SAMPLE_COUNT];
    const nextS = samples[(bestIdx + 1) % SAMPLE_COUNT];
    const relX = x - s.point.x;
    const relZ = z - s.point.z;
    const lateralOffset = relX * s.right.x + relZ * s.right.z;
    const along = relX * s.tangent.x + relZ * s.tangent.z;

    let centerElevY: number;
    let bankAngle: number;
    let slopePitch: number;
    if (along >= 0) {
      const segLen = Math.hypot(nextS.point.x - s.point.x, nextS.point.z - s.point.z) || 1;
      const tFrac = THREE.MathUtils.clamp(along / segLen, 0, 1);
      centerElevY = THREE.MathUtils.lerp(s.point.y, nextS.point.y, tFrac);
      bankAngle = THREE.MathUtils.lerp(s.bankAngle, nextS.bankAngle, tFrac);
      slopePitch = THREE.MathUtils.lerp(s.slopePitch, nextS.slopePitch, tFrac);
    } else {
      const segLen = Math.hypot(s.point.x - prevS.point.x, s.point.z - prevS.point.z) || 1;
      const tFrac = THREE.MathUtils.clamp(1 + along / segLen, 0, 1);
      centerElevY = THREE.MathUtils.lerp(prevS.point.y, s.point.y, tFrac);
      bankAngle = THREE.MathUtils.lerp(prevS.bankAngle, s.bankAngle, tFrac);
      slopePitch = THREE.MathUtils.lerp(prevS.slopePitch, s.slopePitch, tFrac);
    }
    const elevationY = centerElevY + lateralOffset * Math.sin(bankAngle);

    return {
      sample: s,
      lateralOffset,
      elevationY,
      slopePitch,
      bankAngle,
      distanceSq: bestDistSq,
    };
  };

  // --- Driveable Shortcut Corridor Query (Zero-Allocation Continuous Line-Segment Projection) ---
  const tempRight = new THREE.Vector3();
  const tempTan = new THREE.Vector3();
  const pooledHitTan = new THREE.Vector3();
  const pooledScHit: {
    shortcut: TrackShortcut;
    ptIndex: number;
    frac: number;
    lateral: number;
    elevationY: number;
    slopePitch: number;
    tangent: THREE.Vector3;
    distanceSq: number;
  } = {
    shortcut: null as unknown as TrackShortcut,
    ptIndex: 0,
    frac: 0,
    lateral: 0,
    elevationY: 0,
    slopePitch: 0,
    tangent: pooledHitTan,
    distanceSq: 0,
  };
  const queryShortcut = (x: number, z: number, hintShortcutId?: number | null) => {
    let found = false;
    let bestSq = 40 * 40;

    for (let sc = 0; sc < shortcuts.length; sc++) {
      const sObj = shortcuts[sc];
      if (hintShortcutId !== undefined && hintShortcutId !== null && sObj.id !== hintShortcutId) {
        continue;
      }
      const bnd = scBounds[sc];
      const bdx = x - bnd.cx;
      const bdz = z - bnd.cz;
      if (bdx * bdx + bdz * bdz > bnd.rSq) continue;

      const pts = sObj.points;
      const segCount = pts.length - 1;
      for (let j = 0; j < segCount; j++) {
        const a = pts[j];
        const b = pts[j + 1];
        const abx = b.x - a.x;
        const abz = b.z - a.z;
        const lenSq = abx * abx + abz * abz || 1;
        const segT = THREE.MathUtils.clamp(((x - a.x) * abx + (z - a.z) * abz) / lenSq, 0, 1);
        const px = a.x + abx * segT;
        const pz = a.z + abz * segT;
        const dx = x - px;
        const dz = z - pz;
        const dSq = dx * dx + dz * dz;
        if (dSq < bestSq) {
          bestSq = dSq;
          const tanA = sObj.tangents[j];
          const tanB = sObj.tangents[j + 1];
          tempTan.set(
            THREE.MathUtils.lerp(tanA.x, tanB.x, segT),
            0,
            THREE.MathUtils.lerp(tanA.z, tanB.z, segT),
          );
          if (tempTan.lengthSq() < 0.0001) tempTan.copy(tanA);
          else tempTan.normalize();
          tempRight.set(-tempTan.z, 0, tempTan.x);
          pooledHitTan.copy(tempTan);
          pooledScHit.shortcut = sObj;
          pooledScHit.ptIndex = segT >= 0.5 ? j + 1 : j;
          pooledScHit.frac = (j + segT) / segCount;
          pooledScHit.lateral = dx * tempRight.x + dz * tempRight.z;
          pooledScHit.elevationY = THREE.MathUtils.lerp(a.y, b.y, segT);
          pooledScHit.slopePitch = THREE.MathUtils.lerp(sObj.slopePitches[j], sObj.slopePitches[j + 1], segT);
          pooledScHit.distanceSq = dSq;
          found = true;
        }
      }
    }
    return found ? pooledScHit : null;
  };

  const updateAnimations = (
    timeSec: number,
    countdownInt: number,
    introActive: boolean,
    playerX?: number,
    playerZ?: number,
  ) => {
    for (let i = 0; i < animTurbines.length; i++) {
      animTurbines[i].rotation.z = timeSec * (0.95 + (i % 3) * 0.18) + i * 0.6;
    }
    for (let i = 0; i < animCranes.length; i++) {
      const ac = animCranes[i];
      ac.group.rotation.y = ac.baseRotY + Math.sin(timeSec * 0.14 + ac.phase) * 0.16;
    }
    for (let i = 0; i < animAirships.length; i++) {
      const as = animAirships[i];
      const ang = as.baseAngle + timeSec * as.speed;
      const nx = terrainCenterX + Math.cos(ang) * as.orbitRadius;
      const nz = terrainCenterZ + Math.sin(ang) * as.orbitRadius;
      as.group.position.set(nx, as.baseY + Math.sin(timeSec * 0.55 + i * 1.7) * 2.8, nz);
      as.group.rotation.y = -ang;
    }
    for (let i = 0; i < animBalloons.length; i++) {
      const ab = animBalloons[i];
      ab.group.position.set(
        ab.baseX + Math.sin(timeSec * 0.18 + ab.phase) * 14,
        ab.baseY + Math.sin(timeSec * 0.65 + ab.phase) * 4.2,
        ab.baseZ + Math.cos(timeSec * 0.15 + ab.phase) * 14,
      );
      ab.group.rotation.y = timeSec * 0.12 + ab.phase;
    }

    if (crowdTorsoInst && crowdHeadInst && crowdArmInst && crowdEntries.length > 0) {
      let anyUpdated = false;
      let cheeringCount = 0;
      const hasPlayer = playerX !== undefined && playerZ !== undefined;
      for (let i = 0; i < crowdEntries.length; i++) {
        const sp = crowdEntries[i];
        let inCheerRange = false;
        if (hasPlayer) {
          const dx = sp.x - playerX!;
          const dz = sp.z - playerZ!;
          inCheerRange = dx * dx + dz * dz < 72 * 72;
        }
        const targetMix = inCheerRange ? 1 : 0;
        sp.cheerMix += (targetMix - sp.cheerMix) * 0.18;
        if (sp.cheerMix > 0.25) cheeringCount++;

        const activeMotion = sp.cheerMix > 0.02 || inCheerRange;
        if (activeMotion || sp.wasAnimated) {
          anyUpdated = true;
          sp.wasAnimated = activeMotion;
          const jump = sp.cheerMix * Math.abs(Math.sin(timeSec * 8.4 + sp.phase)) * 0.42;
          const sway = Math.sin(timeSec * 2.1 + sp.phase) * 0.045;
          crowdDummy.position.set(sp.x, sp.y + jump, sp.z);
          crowdDummy.rotation.set(0, sp.yaw + sway, 0);
          crowdDummy.scale.setScalar(sp.scale);
          crowdDummy.updateMatrix();
          crowdTorsoInst.setMatrixAt(i, crowdDummy.matrix);
          crowdHeadInst.setMatrixAt(i, crowdDummy.matrix);

          crowdDummy.position.set(sp.x, sp.y + (0.82 + sp.cheerMix * 0.54) * sp.scale + jump * 1.15, sp.z);
          crowdDummy.rotation.set(0, sp.yaw + sway, sp.cheerMix * Math.sin(timeSec * 12.2 + sp.phase) * 0.44);
          crowdDummy.updateMatrix();
          crowdArmInst.setMatrixAt(i, crowdDummy.matrix);
        }
      }
      crowdStats.cheeringCount = cheeringCount;
      if (anyUpdated) {
        crowdTorsoInst.instanceMatrix.needsUpdate = true;
        crowdHeadInst.instanceMatrix.needsUpdate = true;
        crowdArmInst.instanceMatrix.needsUpdate = true;
      }
    }

    if (lighthouseBeacon) {
      lighthouseBeacon.rotation.y = timeSec * 0.85;
    }
    if (monorailTrain) {
      monorailTrain.mesh.position.x = Math.sin(timeSec * 0.45) * monorailTrain.span;
    }
    if (foundryRingGlowMat) {
      foundryRingGlowMat.emissiveIntensity = 2.8 + Math.sin(timeSec * 3.4) * 1.1;
    }
    for (let i = 0; i < gantryPodMats.length; i++) {
      const mat = gantryPodMats[i];
      if (introActive) {
        const wave = Math.sin(timeSec * 6.5 - i * 0.7) > 0.1;
        mat.color.set('#F59E0B');
        mat.emissive.set('#F59E0B');
        mat.emissiveIntensity = wave ? 3.2 : 0.35;
      } else if (countdownInt > 0) {
        const litCount = countdownInt >= 3 ? 2 : countdownInt === 2 ? 4 : 5;
        const lit = i < litCount;
        mat.color.set(lit ? '#EF4444' : '#450A0A');
        mat.emissive.set('#EF4444');
        mat.emissiveIntensity = lit ? 4.4 : 0.2;
      } else {
        mat.color.set('#10B981');
        mat.emissive.set('#10B981');
        mat.emissiveIntensity = 4.6;
      }
    }
    for (let i = 0; i < boostPads.length; i++) {
      boostPads[i].padMat.opacity = 0.72 + Math.sin(timeSec * 6.5 + i * 0.9) * 0.22;
    }
    for (let i = 0; i < pickups.length; i++) {
      const pk = pickups[i];
      pk.group.visible = !pk.collected;
      if (!pk.collected) {
        pk.group.rotation.y = timeSec * 2.6 + i * 0.7;
        pk.group.position.y = pk.position.y + Math.sin(timeSec * 3.4 + i) * 0.22;
      }
    }
  };

  return {
    id: trackId,
    environment,
    group,
    curve,
    samples,
    totalLength,
    roadHalfWidth,
    barrierHalfWidth,
    roadMat,
    speedTraps,
    pursuitBreakers,
    cooldownZones,
    serviceBays,
    boostPads,
    pickups,
    ramps,
    smashables,
    tollbooths,
    shortcuts,
    obstacles,
    tunnelRanges: tunnelConfigs.map((tc) => ({ startIdx: tc.startIdx, endIdx: tc.startIdx + tc.len })),
    minimapPath,
    crowdStats,
    getClosestTrackInfo,
    queryShortcut,
    setAtmosphereLighting,
    updateAnimations,
    dispose: () => disposables.forEach((d) => d.dispose()),
  };
}
