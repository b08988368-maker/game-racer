import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { HEADLIGHT_TINT_OPTIONS, RIM_OPTIONS } from '../data/gameData';
import {
  BodyKitStyle,
  CarSpec,
  ExhaustStyle,
  GarageCarConfig,
  HeadlightTintStyle,
  HoodStyle,
  LiveryStyle,
  PaintFinish,
  RimDesign,
  RimStyle,
  SpoilerStyle,
  WindowTintStyle,
} from '../types/game';
import {
  createCarPaintLiveryTexture,
  createHeadlightPoolTexture,
  createLightGlowTexture,
  createPoliceLiveryTexture,
} from './textures';

export interface UpgradeVisualLevels {
  engineLevel: number;
  turboLevel: number;
  nitrousLevel: number;
  tiresLevel: number;
}

export interface CarUpgradeVisualStage {
  engineLvl: number;
  turboLvl: number;
  nosLvl: number;
  tiresLvl: number;
  avgLevel: number;
  isMaxed: boolean;
  hasHighPower: boolean;
  hasTwinNos: boolean;
  hasProAero: boolean;
  hasFullApexPack: boolean;
}

export function resolveCarUpgradeVisualStage(levels?: UpgradeVisualLevels): CarUpgradeVisualStage {
  if (!levels) {
    return {
      engineLvl: 1,
      turboLvl: 1,
      nosLvl: 1,
      tiresLvl: 1,
      avgLevel: 1,
      isMaxed: false,
      hasHighPower: false,
      hasTwinNos: false,
      hasProAero: false,
      hasFullApexPack: false,
    };
  }
  const clamp = (v: number) => Math.max(1, Math.min(5, Math.round(v)));
  const engineLvl = clamp(levels.engineLevel);
  const turboLvl = clamp(levels.turboLevel);
  const nosLvl = clamp(levels.nitrousLevel);
  const tiresLvl = clamp(levels.tiresLevel);
  const avgLevel = (engineLvl + turboLvl + nosLvl + tiresLvl) * 0.25;
  const isMaxed = engineLvl >= 5 && turboLvl >= 5 && nosLvl >= 5 && tiresLvl >= 5;
  return {
    engineLvl,
    turboLvl,
    nosLvl,
    tiresLvl,
    avgLevel,
    isMaxed,
    hasHighPower: engineLvl >= 4 || turboLvl >= 4,
    hasTwinNos: nosLvl >= 4,
    hasProAero: tiresLvl >= 4 || avgLevel >= 4.0,
    hasFullApexPack: isMaxed || avgLevel >= 4.5,
  };
}

export interface CarVisualHandles {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  hoodGroup?: THREE.Group;
  frontBumperGroup?: THREE.Group;
  rearBumperGroup?: THREE.Group;
  spoilerGroup?: THREE.Group;
  ramBarGroup?: THREE.Group;
  paintHex: string;
  bodyMaterials: THREE.Material[];
  rimMaterials: THREE.MeshStandardMaterial[];
  headlightMat: THREE.MeshStandardMaterial;
  headlightBeamMat?: THREE.MeshBasicMaterial | null;
  brakeLightMat: THREE.MeshStandardMaterial;
  reverseLightMat: THREE.MeshStandardMaterial;
  rotorGlowMats: THREE.MeshStandardMaterial[];
  brakeGlows: THREE.Mesh[];
  nosFlames: THREE.Mesh[];
  nosCores: THREE.Mesh[];
  nosHalos: THREE.Mesh[];
  backfireFlames: THREE.Mesh[];
  wheelFrontLeft: THREE.Group;
  wheelFrontRight: THREE.Group;
  wheelHubs: [THREE.Group, THREE.Group, THREE.Group, THREE.Group];
  wheelCamberPivots: [THREE.Group, THREE.Group, THREE.Group, THREE.Group];
  wheelBaseRadius: number;
  baseCamberRad?: number;
  wheelSpinners: THREE.Group[];
  underglowMat?: THREE.MeshBasicMaterial | null;
  lightbarRed?: THREE.MeshStandardMaterial;
  lightbarBlue?: THREE.MeshStandardMaterial;
  lightbarHaloRed?: THREE.Mesh;
  lightbarHaloBlue?: THREE.Mesh;
  isMaxStage?: boolean;
  upgradeStageAvg?: number;
  dispose: () => void;
}

let cachedHeadlightPoolTex: THREE.Texture | null = null;
const cachedLightGlowTextures = new Map<string, THREE.Texture>();

function getSharedHeadlightPoolTexture(): THREE.Texture {
  if (!cachedHeadlightPoolTex) {
    cachedHeadlightPoolTex = createHeadlightPoolTexture();
  }
  return cachedHeadlightPoolTex;
}

function getSharedLightGlowTexture(rgba: string): THREE.Texture {
  let tex = cachedLightGlowTextures.get(rgba);
  if (!tex) {
    tex = createLightGlowTexture(rgba);
    cachedLightGlowTextures.set(rgba, tex);
  }
  return tex;
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return `rgba(56, 189, 248, ${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${Number.isFinite(r) ? r : 56}, ${Number.isFinite(g) ? g : 189}, ${Number.isFinite(b) ? b : 248}, ${alpha})`;
}

interface BuildCarOptions {
  spec: CarSpec;
  paintHex: string;
  livery: LiveryStyle;
  rimStyle: RimStyle;
  shadowTexture: THREE.Texture;
  maxAnisotropy: number;
  isSoftwareGl: boolean;
  isPlayer?: boolean;
  isPolice?: boolean;
  isRhino?: boolean;
  isTraffic?: boolean;
  isTrafficTruck?: boolean;
  showRamBar?: boolean;
  upgradeLevels?: UpgradeVisualLevels;
  customConfig?: Partial<GarageCarConfig>;
}

interface GeoPart {
  geo: THREE.BufferGeometry;
  pos?: [number, number, number];
  rot?: [number, number, number];
}

const _m4 = new THREE.Matrix4();
const _p3 = new THREE.Vector3();
const _e3 = new THREE.Euler();
const _q4 = new THREE.Quaternion();
const _s3 = new THREE.Vector3(1, 1, 1);

function bakeAndMerge(parts: GeoPart[]): THREE.BufferGeometry {
  const normalized: THREE.BufferGeometry[] = [];
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    const src = part.geo;
    const g = src.index ? src.toNonIndexed() : src;
    if (g !== src) src.dispose();
    if (part.rot || part.pos) {
      _p3.set(part.pos ? part.pos[0] : 0, part.pos ? part.pos[1] : 0, part.pos ? part.pos[2] : 0);
      _e3.set(part.rot ? part.rot[0] : 0, part.rot ? part.rot[1] : 0, part.rot ? part.rot[2] : 0, 'XYZ');
      _q4.setFromEuler(_e3);
      _m4.compose(_p3, _q4, _s3);
      g.applyMatrix4(_m4);
    }
    normalized.push(g);
  }
  const merged = mergeGeometries(normalized, false);
  for (let i = 0; i < normalized.length; i++) {
    normalized[i].dispose();
  }
  return merged ?? new THREE.BoxGeometry(0.1, 0.1, 0.1);
}

/**
 * Generates a crisp, 45-degree chamfered automotive cube block centered at (0,0,0)
 * whose exact outer bounds equal (w, h, d).
 */
function makeChamferCube(
  w: number,
  h: number,
  d: number,
  bevel = 0.036,
  lowDetail = false,
): THREE.BufferGeometry {
  if (lowDetail || bevel <= 0.005 || Math.min(w, h, d) <= bevel * 2.4) {
    return new THREE.BoxGeometry(w, h, d);
  }
  const b = Math.min(bevel, w * 0.28, h * 0.28, d * 0.28);
  const iw = Math.max(0.01, w - 2 * b);
  const ih = Math.max(0.01, h - 2 * b);
  const id = Math.max(0.01, d - 2 * b);

  const shape = new THREE.Shape();
  shape.moveTo(-iw * 0.5, -ih * 0.5);
  shape.lineTo(iw * 0.5, -ih * 0.5);
  shape.lineTo(iw * 0.5, ih * 0.5);
  shape.lineTo(-iw * 0.5, ih * 0.5);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: id,
    bevelEnabled: true,
    bevelThickness: b,
    bevelSize: b,
    bevelSegments: 1,
    curveSegments: 1,
  });
  geo.translate(0, 0, -id * 0.5);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Extrudes a 2D (z, y) side-profile car silhouette cleanly across width (x) with beveled edges.
 * Points must trace counter-clockwise around the profile where negative z is front (-hl) and positive z is rear (+hl).
 */
function makeSculptedSideExtrusion(
  pointsZY: readonly [number, number][],
  extrudeWidth: number,
  bevel = 0.048,
  lowDetail = false,
): THREE.BufferGeometry {
  const b = lowDetail ? 0 : Math.min(bevel, extrudeWidth * 0.14);
  const innerW = Math.max(0.12, extrudeWidth - b * 2);
  const shape = new THREE.Shape();
  for (let i = 0; i < pointsZY.length; i++) {
    const sx = -pointsZY[i][0];
    const sy = pointsZY[i][1];
    if (i === 0) shape.moveTo(sx, sy);
    else shape.lineTo(sx, sy);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: innerW,
    bevelEnabled: !lowDetail && b > 0.004,
    bevelThickness: b,
    bevelSize: b,
    bevelSegments: lowDetail ? 0 : 2,
    curveSegments: 1,
  });
  geo.translate(0, 0, -innerW * 0.5);
  geo.rotateY(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Projects clean top-down automotive UVs onto merged cubic paint geometry so racing
 * stripes, Most Wanted razor flanks, and police door graphics map accurately.
 */
function applyPlanarCarUVs(geo: THREE.BufferGeometry, width: number, length: number) {
  const pos = geo.attributes.position;
  const uvs = new Float32Array(pos.count * 2);
  const invW = 1 / Math.max(0.1, width * 1.06);
  const invL = 1 / Math.max(0.1, length * 1.04);

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const u = THREE.MathUtils.clamp(0.5 + x * invW, 0.01, 0.99);
    const v = THREE.MathUtils.clamp(0.5 + z * invL, 0.01, 0.99);
    uvs[i * 2] = u;
    uvs[i * 2 + 1] = v;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
}

/**
 * Chunky deep-dish multi-spoke forged wheel assembly with ventilated brake rotor & caliper.
 */
function buildWheelGroup(
  radius: number,
  width: number,
  rimMat: THREE.MeshStandardMaterial,
  tireMat: THREE.MeshStandardMaterial,
  rotorMat: THREE.MeshStandardMaterial,
  caliperMat: THREE.MeshStandardMaterial,
  isLeft: boolean,
  lowPoly: boolean,
  isOffroad: boolean,
  track: <T extends { dispose: () => void }>(item: T) => T,
  hasProStageWheel = false,
  rimDesign: RimDesign = 'y_split',
): { pivot: THREE.Group; spinner: THREE.Group } {
  const pivot = new THREE.Group();
  const spinner = new THREE.Group();
  pivot.add(spinner);

  let tireGeo: THREE.BufferGeometry;
  if (lowPoly) {
    tireGeo = track(new THREE.CylinderGeometry(radius, radius, width, 12));
    tireGeo.rotateZ(Math.PI / 2);
  } else {
    const hw = width * 0.5;
    const innerR = radius * (isOffroad ? 0.58 : 0.68);
    const pts = [
      new THREE.Vector2(innerR, -hw * 0.88),
      new THREE.Vector2(radius * 0.92, -hw),
      new THREE.Vector2(radius, -hw * 0.72),
      new THREE.Vector2(radius, hw * 0.72),
      new THREE.Vector2(radius * 0.92, hw),
      new THREE.Vector2(innerR, hw * 0.88),
    ];
    tireGeo = track(new THREE.LatheGeometry(pts, 20));
    tireGeo.rotateZ(Math.PI / 2);
  }
  const tire = new THREE.Mesh(tireGeo, tireMat);
  tire.castShadow = !lowPoly;
  spinner.add(tire);

  const xSign = isLeft ? -1 : 1;
  const rimParts: GeoPart[] = [];
  const rimR = radius * (isOffroad ? 0.59 : 0.69);
  const dishDepth = rimDesign === 'deep_dish' && !lowPoly ? 0.14 : 0;

  // Outer barrel drum + stepped polished lip ring + inner recessed flange
  const barrelGeo = new THREE.CylinderGeometry(rimR, rimR, width * 0.94, lowPoly ? 12 : 20, 1, true);
  barrelGeo.rotateZ(Math.PI / 2);
  rimParts.push({ geo: barrelGeo });

  const lipGeo = new THREE.TorusGeometry(rimR * 0.975, rimDesign === 'deep_dish' ? 0.028 : 0.022, 6, lowPoly ? 12 : 22);
  lipGeo.rotateY(Math.PI / 2);
  rimParts.push({ geo: lipGeo, pos: [xSign * (width * 0.47), 0, 0] });

  if (!lowPoly) {
    const innerStepGeo = new THREE.TorusGeometry(rimR * 0.87, 0.015, 6, 20);
    innerStepGeo.rotateY(Math.PI / 2);
    rimParts.push({ geo: innerStepGeo, pos: [xSign * (width * (0.36 - dishDepth)), 0, 0] });
  }

  // Billet center-lock hub + recessed lug collar
  const capGeo = new THREE.CylinderGeometry(rimR * 0.24, rimR * 0.28, width * 0.68, lowPoly ? 8 : 12);
  capGeo.rotateZ(Math.PI / 2);
  rimParts.push({ geo: capGeo, pos: [xSign * (width * (0.11 - dishDepth * 0.5)), 0, 0] });

  if (!lowPoly) {
    const lockRing = new THREE.TorusGeometry(rimR * 0.15, 0.014, 6, 12);
    lockRing.rotateY(Math.PI / 2);
    rimParts.push({ geo: lockRing, pos: [xSign * (width * (0.44 - dishDepth)), 0, 0] });
  }

  if (!lowPoly && !isOffroad && rimDesign === 'turbofan') {
    // Solid aero turbofan cooling disc + radial fin vanes
    const discGeo = new THREE.CylinderGeometry(rimR * 0.91, rimR * 0.91, 0.026, 20);
    discGeo.rotateZ(Math.PI / 2);
    rimParts.push({ geo: discGeo, pos: [xSign * (width * 0.39), 0, 0] });
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI * 2) / 12;
      rimParts.push({
        geo: new THREE.BoxGeometry(0.024, rimR * 0.34, 0.026),
        pos: [xSign * (width * 0.415), Math.cos(a) * rimR * 0.64, Math.sin(a) * rimR * 0.64],
        rot: [-a - 0.35, 0, 0],
      });
    }
  } else {
    // Sculpted spokes per rimDesign
    const spokeCount = isOffroad ? 6 : rimDesign === 'deep_dish' ? 6 : 5;
    for (let i = 0; i < spokeCount; i++) {
      const baseAngle = (i * Math.PI * 2) / spokeCount;
      if (lowPoly || isOffroad || rimDesign === 'five_spoke') {
        const midR = rimR * 0.54;
        rimParts.push({
          geo: new THREE.BoxGeometry(0.036, rimR * 0.88, isOffroad ? 0.065 : 0.052),
          pos: [
            xSign * (width * (0.39 - dishDepth)),
            Math.cos(baseAngle) * midR,
            Math.sin(baseAngle) * midR,
          ],
          rot: [-baseAngle, 0, xSign * -0.14],
        });
      } else if (rimDesign === 'deep_dish') {
        const midR = rimR * 0.52;
        rimParts.push({
          geo: new THREE.BoxGeometry(0.034, rimR * 0.86, 0.036),
          pos: [
            xSign * (width * 0.24),
            Math.cos(baseAngle) * midR,
            Math.sin(baseAngle) * midR,
          ],
          rot: [-baseAngle, 0, xSign * -0.20],
        });
      } else {
        // y_split concave forged mesh
        const stemR = rimR * 0.31;
        rimParts.push({
          geo: new THREE.BoxGeometry(0.034, rimR * 0.30, 0.046),
          pos: [
            xSign * (width * 0.34),
            Math.cos(baseAngle) * stemR,
            Math.sin(baseAngle) * stemR,
          ],
          rot: [-baseAngle, 0, xSign * -0.22],
        });
        [-0.17, 0.17].forEach((offsetAngle) => {
          const a = baseAngle + offsetAngle;
          const midR = rimR * 0.64;
          rimParts.push({
            geo: new THREE.BoxGeometry(0.026, rimR * 0.62, 0.028),
            pos: [
              xSign * (width * 0.40),
              Math.cos(a) * midR,
              Math.sin(a) * midR,
            ],
            rot: [-a, 0, xSign * -0.15],
          });
        });
      }
    }
  }

  const mergedRimGeo = track(bakeAndMerge(rimParts));
  const rim = new THREE.Mesh(mergedRimGeo, rimMat);
  spinner.add(rim);

  if (!lowPoly && hasProStageWheel) {
    // Stage-5 anodized center-lock wheel nut + outer aero cooling lip accent
    const nutGeo = track(new THREE.CylinderGeometry(rimR * 0.14, rimR * 0.14, 0.04, 6));
    nutGeo.rotateZ(Math.PI / 2);
    const nut = new THREE.Mesh(nutGeo, caliperMat);
    nut.position.set(xSign * (width * 0.45), 0, 0);
    spinner.add(nut);
  }

  if (!lowPoly) {
    // Ventilated disc + center alloy hat + cooling ring detail
    const rotorGeo = track(new THREE.CylinderGeometry(rimR * 0.84, rimR * 0.84, 0.036, 18));
    rotorGeo.rotateZ(Math.PI / 2);
    const rotor = new THREE.Mesh(rotorGeo, rotorMat);
    rotor.position.set(xSign * (width * 0.14), 0, 0);
    spinner.add(rotor);

    const hatGeo = track(new THREE.CylinderGeometry(rimR * 0.42, rimR * 0.46, 0.055, 12));
    hatGeo.rotateZ(Math.PI / 2);
    const rotorHat = new THREE.Mesh(hatGeo, tireMat);
    rotorHat.position.set(xSign * (width * 0.145), 0, 0);
    spinner.add(rotorHat);

    // Multi-piston radial Brembo caliper + outer bridge rib
    const caliperGroup = new THREE.Group();
    const caliperBody = new THREE.Mesh(
      track(new THREE.BoxGeometry(width * 0.34, rimR * 0.56, rimR * 0.38)),
      caliperMat,
    );
    const caliperRib = new THREE.Mesh(
      track(new THREE.BoxGeometry(width * 0.38, rimR * 0.24, rimR * 0.18)),
      caliperMat,
    );
    caliperRib.position.set(xSign * 0.015, 0, 0);
    caliperGroup.add(caliperBody, caliperRib);
    caliperGroup.position.set(xSign * (width * 0.21), 0.04, -rimR * 0.44);
    pivot.add(caliperGroup);
  }

  return { pivot, spinner };
}

type GrilleVariant =
  | 'standard'
  | 'twin_kidney'
  | 'crosshair_viper'
  | 'pony_slats'
  | 'gti_red_bar'
  | 'wide_fmic'
  | 'beak_v8'
  | 'wedge_split'
  | 'spindle_evo';

type HeadlightVariant =
  | 'dual_projector'
  | 'sleepy_slit'
  | 'angel_halo'
  | 'quad_rally'
  | 'viper_fang'
  | 'stacked_blade'
  | 'y_exotic'
  | 'oval_porsche';

type TaillightVariant =
  | 'blade_bar'
  | 'quad_afterburner'
  | 'tri_bar_pony'
  | 'viper_full_strip'
  | 'rx7_oval_bar'
  | 'y_exotic_tail'
  | 'hatch_c_lamp'
  | 'dtm_l_hook';

type SilhouetteVariant =
  | 'standard'
  | 'hot_hatch'
  | 'fastback_coupe'
  | 'dtm_box_flare'
  | 'rally_sedan'
  | 'viper_roadster'
  | 'wedge_exotic'
  | 'speedster_targa'
  | 'c6r_gt1';

interface CarDesignProfile {
  silhouette: SilhouetteVariant;
  grille: GrilleVariant;
  headlights: HeadlightVariant;
  taillights: TaillightVariant;
  noseLenScale: number;
  noseHeightScale: number;
  noseRake: number;
  tailLenScale: number;
  tailHScale: number;
  cabWScale: number;
  cabStartBias: number;
  cabEndBias: number;
  hoopWing?: boolean;
  doubleBubbleRoof?: boolean;
  targaRollHoops?: boolean;
  dtmBoxFenders?: boolean;
  rearWindowLouvers?: boolean;
  sideIntakePods?: boolean;
  sideExitPipes?: boolean;
  hoodNacaScoops?: boolean;
}

const CAR_DESIGN_PROFILES: Record<string, CarDesignProfile> = {
  cobalt_gt: {
    silhouette: 'standard',
    grille: 'standard',
    headlights: 'dual_projector',
    taillights: 'blade_bar',
    noseLenScale: 0.96,
    noseHeightScale: 1.0,
    noseRake: -0.04,
    tailLenScale: 0.92,
    tailHScale: 1.0,
    cabWScale: 1.0,
    cabStartBias: -0.28,
    cabEndBias: 0.56,
  },
  golf_gti: {
    silhouette: 'hot_hatch',
    grille: 'gti_red_bar',
    headlights: 'stacked_blade',
    taillights: 'hatch_c_lamp',
    noseLenScale: 0.88,
    noseHeightScale: 1.04,
    noseRake: -0.05,
    tailLenScale: 0.62,
    tailHScale: 1.06,
    cabWScale: 1.04,
    cabStartBias: -0.34,
    cabEndBias: 0.86,
  },
  boss_10_gti: {
    silhouette: 'hot_hatch',
    grille: 'gti_red_bar',
    headlights: 'stacked_blade',
    taillights: 'hatch_c_lamp',
    noseLenScale: 0.88,
    noseHeightScale: 1.04,
    noseRake: -0.05,
    tailLenScale: 0.62,
    tailHScale: 1.06,
    cabWScale: 1.04,
    cabStartBias: -0.34,
    cabEndBias: 0.86,
    dtmBoxFenders: true,
  },
  silvia_s15: {
    silhouette: 'fastback_coupe',
    grille: 'wide_fmic',
    headlights: 'stacked_blade',
    taillights: 'blade_bar',
    noseLenScale: 1.06,
    noseHeightScale: 0.88,
    noseRake: -0.07,
    tailLenScale: 0.98,
    tailHScale: 0.98,
    cabWScale: 0.97,
    cabStartBias: -0.22,
    cabEndBias: 0.58,
  },
  rx7_fd3s: {
    silhouette: 'fastback_coupe',
    grille: 'wide_fmic',
    headlights: 'sleepy_slit',
    taillights: 'rx7_oval_bar',
    noseLenScale: 1.08,
    noseHeightScale: 0.80,
    noseRake: -0.09,
    tailLenScale: 0.86,
    tailHScale: 0.95,
    cabWScale: 0.94,
    cabStartBias: -0.24,
    cabEndBias: 0.66,
    doubleBubbleRoof: true,
  },
  boss_7_izzy: {
    silhouette: 'fastback_coupe',
    grille: 'spindle_evo',
    headlights: 'sleepy_slit',
    taillights: 'rx7_oval_bar',
    noseLenScale: 1.04,
    noseHeightScale: 0.88,
    noseRake: -0.07,
    tailLenScale: 0.92,
    tailHScale: 1.0,
    cabWScale: 0.98,
    cabStartBias: -0.26,
    cabEndBias: 0.62,
    dtmBoxFenders: true,
  },
  suprafd_mk4: {
    silhouette: 'fastback_coupe',
    grille: 'wide_fmic',
    headlights: 'dual_projector',
    taillights: 'rx7_oval_bar',
    noseLenScale: 1.14,
    noseHeightScale: 0.90,
    noseRake: -0.06,
    tailLenScale: 0.94,
    tailHScale: 1.02,
    cabWScale: 0.96,
    cabStartBias: -0.18,
    cabEndBias: 0.64,
    hoopWing: true,
    hoodNacaScoops: true,
  },
  boss_8_vic: {
    silhouette: 'fastback_coupe',
    grille: 'wide_fmic',
    headlights: 'dual_projector',
    taillights: 'rx7_oval_bar',
    noseLenScale: 1.14,
    noseHeightScale: 0.90,
    noseRake: -0.06,
    tailLenScale: 0.94,
    tailHScale: 1.02,
    cabWScale: 0.96,
    cabStartBias: -0.18,
    cabEndBias: 0.64,
    hoopWing: true,
    hoodNacaScoops: true,
  },
  m4_gts: {
    silhouette: 'dtm_box_flare',
    grille: 'twin_kidney',
    headlights: 'angel_halo',
    taillights: 'dtm_l_hook',
    noseLenScale: 1.08,
    noseHeightScale: 0.94,
    noseRake: -0.05,
    tailLenScale: 0.98,
    tailHScale: 1.01,
    cabWScale: 1.0,
    cabStartBias: -0.24,
    cabEndBias: 0.56,
    dtmBoxFenders: true,
    hoodNacaScoops: true,
  },
  m3_gtr: {
    silhouette: 'dtm_box_flare',
    grille: 'twin_kidney',
    headlights: 'angel_halo',
    taillights: 'dtm_l_hook',
    noseLenScale: 1.08,
    noseHeightScale: 0.95,
    noseRake: -0.05,
    tailLenScale: 0.98,
    tailHScale: 1.03,
    cabWScale: 1.0,
    cabStartBias: -0.24,
    cabEndBias: 0.58,
    dtmBoxFenders: true,
    hoodNacaScoops: true,
  },
  apex_evo: {
    silhouette: 'rally_sedan',
    grille: 'spindle_evo',
    headlights: 'quad_rally',
    taillights: 'dtm_l_hook',
    noseLenScale: 0.98,
    noseHeightScale: 1.0,
    noseRake: -0.03,
    tailLenScale: 0.94,
    tailHScale: 1.04,
    cabWScale: 1.03,
    cabStartBias: -0.32,
    cabEndBias: 0.64,
    hoodNacaScoops: true,
  },
  boss_14_wrx: {
    silhouette: 'rally_sedan',
    grille: 'spindle_evo',
    headlights: 'quad_rally',
    taillights: 'blade_bar',
    noseLenScale: 0.98,
    noseHeightScale: 1.0,
    noseRake: -0.03,
    tailLenScale: 0.94,
    tailHScale: 1.04,
    cabWScale: 1.03,
    cabStartBias: -0.32,
    cabEndBias: 0.64,
    hoodNacaScoops: true,
  },
  boss_12_rs4: {
    silhouette: 'rally_sedan',
    grille: 'spindle_evo',
    headlights: 'stacked_blade',
    taillights: 'dtm_l_hook',
    noseLenScale: 1.02,
    noseHeightScale: 0.98,
    noseRake: -0.04,
    tailLenScale: 0.96,
    tailHScale: 1.02,
    cabWScale: 1.03,
    cabStartBias: -0.30,
    cabEndBias: 0.65,
    dtmBoxFenders: true,
  },
  boss_9_taz: {
    silhouette: 'rally_sedan',
    grille: 'standard',
    headlights: 'dual_projector',
    taillights: 'rx7_oval_bar',
    noseLenScale: 1.0,
    noseHeightScale: 0.98,
    noseRake: -0.04,
    tailLenScale: 0.94,
    tailHScale: 1.02,
    cabWScale: 1.02,
    cabStartBias: -0.30,
    cabEndBias: 0.63,
  },
  boss_4_earl: {
    silhouette: 'rally_sedan',
    grille: 'spindle_evo',
    headlights: 'quad_rally',
    taillights: 'dtm_l_hook',
    noseLenScale: 1.0,
    noseHeightScale: 0.98,
    noseRake: -0.04,
    tailLenScale: 0.94,
    tailHScale: 1.04,
    cabWScale: 1.03,
    cabStartBias: -0.32,
    cabEndBias: 0.64,
    dtmBoxFenders: true,
    hoodNacaScoops: true,
  },
  nissan_350z: {
    silhouette: 'fastback_coupe',
    grille: 'wide_fmic',
    headlights: 'stacked_blade',
    taillights: 'tri_bar_pony',
    noseLenScale: 1.10,
    noseHeightScale: 0.90,
    noseRake: -0.06,
    tailLenScale: 0.80,
    tailHScale: 1.0,
    cabWScale: 0.96,
    cabStartBias: -0.18,
    cabEndBias: 0.72,
  },
  boss_13_370z: {
    silhouette: 'fastback_coupe',
    grille: 'wide_fmic',
    headlights: 'stacked_blade',
    taillights: 'tri_bar_pony',
    noseLenScale: 1.10,
    noseHeightScale: 0.88,
    noseRake: -0.07,
    tailLenScale: 0.78,
    tailHScale: 1.0,
    cabWScale: 0.96,
    cabStartBias: -0.18,
    cabEndBias: 0.72,
    dtmBoxFenders: true,
  },
  boss_15_brz: {
    silhouette: 'fastback_coupe',
    grille: 'wide_fmic',
    headlights: 'stacked_blade',
    taillights: 'dtm_l_hook',
    noseLenScale: 1.04,
    noseHeightScale: 0.88,
    noseRake: -0.06,
    tailLenScale: 0.88,
    tailHScale: 0.98,
    cabWScale: 0.96,
    cabStartBias: -0.24,
    cabEndBias: 0.60,
    dtmBoxFenders: true,
  },
  skyline_r34: {
    silhouette: 'dtm_box_flare',
    grille: 'wide_fmic',
    headlights: 'stacked_blade',
    taillights: 'quad_afterburner',
    noseLenScale: 1.06,
    noseHeightScale: 0.96,
    noseRake: -0.03,
    tailLenScale: 1.02,
    tailHScale: 1.03,
    cabWScale: 1.01,
    cabStartBias: -0.28,
    cabEndBias: 0.56,
    dtmBoxFenders: true,
    hoodNacaScoops: true,
  },
  vipera_gts: {
    silhouette: 'viper_roadster',
    grille: 'crosshair_viper',
    headlights: 'viper_fang',
    taillights: 'viper_full_strip',
    noseLenScale: 1.24,
    noseHeightScale: 0.86,
    noseRake: -0.06,
    tailLenScale: 0.86,
    tailHScale: 1.02,
    cabWScale: 0.93,
    cabStartBias: 0.04,
    cabEndBias: 0.62,
    doubleBubbleRoof: true,
    sideExitPipes: true,
    hoodNacaScoops: true,
  },
  boss_6_jade: {
    silhouette: 'viper_roadster',
    grille: 'pony_slats',
    headlights: 'angel_halo',
    taillights: 'tri_bar_pony',
    noseLenScale: 1.14,
    noseHeightScale: 1.02,
    noseRake: -0.02,
    tailLenScale: 0.96,
    tailHScale: 1.05,
    cabWScale: 0.98,
    cabStartBias: -0.10,
    cabEndBias: 0.56,
    rearWindowLouvers: true,
  },
  corvette_c6r: {
    silhouette: 'c6r_gt1',
    grille: 'beak_v8',
    headlights: 'stacked_blade',
    taillights: 'quad_afterburner',
    noseLenScale: 1.18,
    noseHeightScale: 0.78,
    noseRake: -0.09,
    tailLenScale: 0.88,
    tailHScale: 1.02,
    cabWScale: 0.95,
    cabStartBias: -0.08,
    cabEndBias: 0.64,
    dtmBoxFenders: true,
    hoodNacaScoops: true,
  },
  boss_2_bull: {
    silhouette: 'c6r_gt1',
    grille: 'beak_v8',
    headlights: 'stacked_blade',
    taillights: 'quad_afterburner',
    noseLenScale: 1.18,
    noseHeightScale: 0.78,
    noseRake: -0.09,
    tailLenScale: 0.88,
    tailHScale: 1.02,
    cabWScale: 0.95,
    cabStartBias: -0.08,
    cabEndBias: 0.64,
    dtmBoxFenders: true,
    hoodNacaScoops: true,
  },
  gallardo_sv: {
    silhouette: 'wedge_exotic',
    grille: 'wedge_split',
    headlights: 'y_exotic',
    taillights: 'y_exotic_tail',
    noseLenScale: 0.98,
    noseHeightScale: 0.70,
    noseRake: -0.12,
    tailLenScale: 1.14,
    tailHScale: 1.05,
    cabWScale: 0.94,
    cabStartBias: -0.46,
    cabEndBias: 0.28,
    sideIntakePods: true,
  },
  boss_3_ming: {
    silhouette: 'wedge_exotic',
    grille: 'wedge_split',
    headlights: 'y_exotic',
    taillights: 'y_exotic_tail',
    noseLenScale: 0.98,
    noseHeightScale: 0.70,
    noseRake: -0.12,
    tailLenScale: 1.14,
    tailHScale: 1.05,
    cabWScale: 0.94,
    cabStartBias: -0.46,
    cabEndBias: 0.28,
    sideIntakePods: true,
  },
  boss_11_nsx: {
    silhouette: 'wedge_exotic',
    grille: 'wide_fmic',
    headlights: 'sleepy_slit',
    taillights: 'rx7_oval_bar',
    noseLenScale: 1.0,
    noseHeightScale: 0.74,
    noseRake: -0.10,
    tailLenScale: 1.12,
    tailHScale: 1.02,
    cabWScale: 0.94,
    cabStartBias: -0.44,
    cabEndBias: 0.30,
    sideIntakePods: true,
  },
  carrera_gtx: {
    silhouette: 'speedster_targa',
    grille: 'beak_v8',
    headlights: 'oval_porsche',
    taillights: 'viper_full_strip',
    noseLenScale: 1.02,
    noseHeightScale: 0.74,
    noseRake: -0.10,
    tailLenScale: 1.12,
    tailHScale: 1.04,
    cabWScale: 0.93,
    cabStartBias: -0.38,
    cabEndBias: 0.24,
    targaRollHoops: true,
    sideIntakePods: true,
  },
  boss_5_baron: {
    silhouette: 'speedster_targa',
    grille: 'beak_v8',
    headlights: 'oval_porsche',
    taillights: 'blade_bar',
    noseLenScale: 1.02,
    noseHeightScale: 0.78,
    noseRake: -0.09,
    tailLenScale: 1.04,
    tailHScale: 1.02,
    cabWScale: 0.95,
    cabStartBias: -0.34,
    cabEndBias: 0.34,
    sideIntakePods: true,
  },
};

function resolveCarDesignProfile(spec: CarSpec, isPolice?: boolean): CarDesignProfile {
  if (!isPolice && CAR_DESIGN_PROFILES[spec.id]) {
    return CAR_DESIGN_PROFILES[spec.id];
  }
  switch (spec.bodyStyle) {
    case 'exotic':
      return {
        silhouette: 'wedge_exotic',
        grille: 'wedge_split',
        headlights: 'y_exotic',
        taillights: 'y_exotic_tail',
        noseLenScale: 0.98,
        noseHeightScale: 0.72,
        noseRake: -0.11,
        tailLenScale: 1.12,
        tailHScale: 1.04,
        cabWScale: 0.94,
        cabStartBias: -0.44,
        cabEndBias: 0.32,
        sideIntakePods: true,
      };
    case 'muscle':
      return {
        silhouette: 'viper_roadster',
        grille: 'pony_slats',
        headlights: 'dual_projector',
        taillights: 'tri_bar_pony',
        noseLenScale: 1.16,
        noseHeightScale: 0.96,
        noseRake: -0.03,
        tailLenScale: 0.94,
        tailHScale: 1.04,
        cabWScale: 0.96,
        cabStartBias: -0.08,
        cabEndBias: 0.56,
        rearWindowLouvers: !isPolice,
      };
    case 'gtr':
      return {
        silhouette: 'dtm_box_flare',
        grille: 'wide_fmic',
        headlights: 'stacked_blade',
        taillights: 'quad_afterburner',
        noseLenScale: 1.06,
        noseHeightScale: 0.95,
        noseRake: -0.04,
        tailLenScale: 1.0,
        tailHScale: 1.02,
        cabWScale: 1.0,
        cabStartBias: -0.26,
        cabEndBias: 0.56,
        dtmBoxFenders: !isPolice,
      };
    case 'sedan':
      return {
        silhouette: 'rally_sedan',
        grille: 'standard',
        headlights: isPolice ? 'dual_projector' : 'quad_rally',
        taillights: 'blade_bar',
        noseLenScale: 1.0,
        noseHeightScale: 0.98,
        noseRake: -0.03,
        tailLenScale: 0.95,
        tailHScale: 1.02,
        cabWScale: 1.02,
        cabStartBias: -0.30,
        cabEndBias: 0.62,
      };
    case 'coupe':
    default:
      return {
        silhouette: 'fastback_coupe',
        grille: 'wide_fmic',
        headlights: 'stacked_blade',
        taillights: 'blade_bar',
        noseLenScale: 1.04,
        noseHeightScale: 0.90,
        noseRake: -0.05,
        tailLenScale: 0.94,
        tailHScale: 1.0,
        cabWScale: 0.97,
        cabStartBias: -0.24,
        cabEndBias: 0.58,
      };
  }
}

export function buildCarMesh(opts: BuildCarOptions): CarVisualHandles {
  const {
    spec,
    paintHex,
    livery,
    rimStyle,
    shadowTexture,
    maxAnisotropy,
    isSoftwareGl,
    isPlayer,
    isPolice,
    isRhino,
    isTraffic,
    isTrafficTruck,
    upgradeLevels,
    customConfig: custom,
  } = opts;
  const isNpcTraffic = Boolean(isTraffic || isTrafficTruck);
  const lowDetail = Boolean(isNpcTraffic || isSoftwareGl);
  const upgradeStage = resolveCarUpgradeVisualStage(upgradeLevels);
  const isBossCar = Boolean(spec.bossOnly || spec.aeroKit === 'boss_gt');
  const style = spec.bodyStyle;
  const { width, height, length, wheelRadius: rawWheelRadius } = spec.dimensions;

  const secondaryHex = custom?.secondaryHex ?? '#F8FAFC';
  const paintFinish: PaintFinish = custom?.paintFinish ?? (isBossCar ? 'pearl' : 'metallic');
  const bodyKit: BodyKitStyle =
    custom?.bodyKit ?? (isBossCar ? 'gt_race' : spec.aeroKit === 'widebody' ? 'widebody' : 'stock');
  const spoilerStyle: SpoilerStyle = custom?.spoilerStyle ?? 'auto';
  const hoodStyle: HoodStyle = custom?.hoodStyle ?? (isBossCar ? 'carbon' : 'stock');
  const exhaustStyle: ExhaustStyle =
    custom?.exhaustStyle ??
    (style === 'gtr' || style === 'exotic' || isBossCar || upgradeStage.hasHighPower ? 'quad' : 'dual');
  const rimDesign: RimDesign =
    custom?.rimDesign ?? (style === 'exotic' || style === 'gtr' ? 'y_split' : 'five_spoke');
  const caliperHex =
    isPolice || isRhino
      ? '#F59E0B'
      : custom?.caliperHex ?? (isBossCar || upgradeStage.hasProAero ? '#FBBF24' : '#EF4444');
  const windowTint: WindowTintStyle = custom?.windowTint ?? 'dark';
  const headlightTint: HeadlightTintStyle = custom?.headlightTint ?? 'xenon';
  const underglowHex =
    custom?.underglowHex && custom.underglowHex !== 'none'
      ? custom.underglowHex
      : custom?.underglowHex === 'none'
        ? null
        : upgradeStage.hasFullApexPack || upgradeStage.nosLvl >= 5
          ? upgradeStage.isMaxed
            ? '#F59E0B'
            : '#38BDF8'
          : null;
  const stanceHeight = Math.max(-1, Math.min(1, custom?.stanceHeight ?? 0));
  const baseCamberRad = THREE.MathUtils.degToRad(Math.max(0, Math.min(6, custom?.camberDeg ?? 0)));

  const isWide = Boolean(
    isBossCar ||
      bodyKit === 'widebody' ||
      bodyKit === 'gt_race' ||
      spec.aeroKit === 'widebody' ||
      upgradeStage.hasProAero,
  );
  const isGtKit = Boolean(isBossCar || bodyKit === 'gt_race');
  const isStreetKit = Boolean(bodyKit === 'street' || isWide);
  const wheelRadius = isRhino ? rawWheelRadius : rawWheelRadius * 0.84;

  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  // Grounding Contact Shadow Plane
  const shadowGeo = track(new THREE.PlaneGeometry(width * 1.62, length * 1.34));
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = track(
    new THREE.MeshBasicMaterial({
      map: shadowTexture,
      transparent: true,
      depthWrite: false,
      opacity: 0.86,
    }),
  );
  const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
  contactShadow.position.y = 0.006;
  root.add(contactShadow);

  // Neon / Custom Underglow Ground Aura
  let underglowMat: THREE.MeshBasicMaterial | null = null;
  if (!isNpcTraffic && !isPolice && !isRhino && underglowHex) {
    const underTex = getSharedLightGlowTexture(hexToRgba(underglowHex, 0.82));
    const underGeo = track(new THREE.PlaneGeometry(width * 2.05, length * 1.42));
    underGeo.rotateX(-Math.PI / 2);
    underglowMat = track(
      new THREE.MeshBasicMaterial({
        map: underTex,
        transparent: true,
        opacity: 0.62,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    const underMesh = new THREE.Mesh(underGeo, underglowMat);
    underMesh.position.y = 0.012;
    root.add(underMesh);
  }

  const headTintColor =
    custom?.headlightHex ??
    HEADLIGHT_TINT_OPTIONS.find((h) => h.id === headlightTint)?.colorHex ??
    '#FFFBEB';

  let headlightBeamMat: THREE.MeshBasicMaterial | null = null;
  if (isPlayer) {
    const beamTex = getSharedHeadlightPoolTexture();
    const beamGeo = track(new THREE.PlaneGeometry(width * 3.8, 19));
    beamGeo.rotateX(-Math.PI / 2);
    headlightBeamMat = track(
      new THREE.MeshBasicMaterial({
        map: beamTex,
        color: new THREE.Color(headTintColor),
        transparent: true,
        opacity: 0.74,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    const beamMesh = new THREE.Mesh(beamGeo, headlightBeamMat);
    beamMesh.position.set(0, 0.014, -length * 0.5 - 8.6);
    root.add(beamMesh);
  }

  // Materials
  const needsLiveryTex = Boolean(isPolice || isRhino || livery !== 'clean');
  const liveryTex = needsLiveryTex
    ? track(
        isPolice || isRhino
          ? createPoliceLiveryTexture(maxAnisotropy, Boolean(isRhino))
          : createCarPaintLiveryTexture(paintHex, livery, maxAnisotropy, secondaryHex),
      )
    : null;

  const paintParams =
    paintFinish === 'matte'
      ? { metalness: 0.08, roughness: 0.66, clearcoat: 0.06, clearcoatRoughness: 0.45, envMapIntensity: 0.72, iridescence: 0 }
      : paintFinish === 'chrome'
        ? { metalness: 0.96, roughness: 0.06, clearcoat: 1.0, clearcoatRoughness: 0.02, envMapIntensity: 2.15, iridescence: 0 }
        : paintFinish === 'pearl'
          ? { metalness: 0.34, roughness: 0.14, clearcoat: 1.0, clearcoatRoughness: 0.025, envMapIntensity: 1.62, iridescence: 0.78 }
          : paintFinish === 'gloss'
            ? { metalness: 0.12, roughness: 0.10, clearcoat: 1.0, clearcoatRoughness: 0.02, envMapIntensity: 1.52, iridescence: 0 }
            : { metalness: 0.32, roughness: 0.18, clearcoat: 0.98, clearcoatRoughness: 0.032, envMapIntensity: 1.48, iridescence: 0 };

  const paintMat = track(
    lowDetail
      ? new THREE.MeshStandardMaterial({
          color: new THREE.Color(paintHex),
          metalness: 0.16,
          roughness: 0.26,
        })
      : new THREE.MeshPhysicalMaterial({
          color: liveryTex ? 0xffffff : new THREE.Color(isPolice || isRhino ? '#0F172A' : paintHex),
          map: liveryTex,
          metalness: isPolice || isRhino ? 0.24 : paintParams.metalness,
          roughness: isPolice || isRhino ? 0.19 : paintParams.roughness,
          clearcoat: isPolice || isRhino ? 0.98 : paintParams.clearcoat,
          clearcoatRoughness: isPolice || isRhino ? 0.032 : paintParams.clearcoatRoughness,
          iridescence: isPolice || isRhino ? 0 : paintParams.iridescence,
          envMapIntensity: isPolice || isRhino ? 1.35 : paintParams.envMapIntensity,
        }),
  );

  const solidPaintMat = track(
    lowDetail
      ? paintMat
      : new THREE.MeshPhysicalMaterial({
          color: new THREE.Color(
            isPolice || isRhino ? '#0F172A' : livery === 'most_wanted' ? '#DCE2EC' : paintHex,
          ),
          metalness: isPolice || isRhino ? 0.24 : paintParams.metalness,
          roughness: isPolice || isRhino ? 0.19 : paintParams.roughness,
          clearcoat: isPolice || isRhino ? 0.98 : paintParams.clearcoat,
          clearcoatRoughness: isPolice || isRhino ? 0.032 : paintParams.clearcoatRoughness,
          iridescence: isPolice || isRhino ? 0 : paintParams.iridescence,
          envMapIntensity: isPolice || isRhino ? 1.35 : paintParams.envMapIntensity,
        }),
  );

  const carbonMat = track(
    new THREE.MeshStandardMaterial({
      color: '#12151E',
      metalness: 0.42,
      roughness: 0.36,
      envMapIntensity: 1.18,
    }),
  );

  const glassStyle =
    windowTint === 'light'
      ? { color: '#1E293B', metalness: 0.30, roughness: 0.04, env: 1.55, irid: 0 }
      : windowTint === 'limo'
        ? { color: '#020408', metalness: 0.48, roughness: 0.02, env: 2.05, irid: 0 }
        : windowTint === 'amber_mirror'
          ? { color: '#291D0B', metalness: 0.72, roughness: 0.02, env: 2.15, irid: 0.85 }
          : { color: '#050810', metalness: 0.42, roughness: 0.025, env: 1.92, irid: 0 };

  const glassColor = custom?.windowTintHex ?? glassStyle.color;

  const glassMat = track(
    lowDetail
      ? new THREE.MeshStandardMaterial({
          color: glassColor,
          metalness: 0.55,
          roughness: 0.08,
        })
      : new THREE.MeshPhysicalMaterial({
          color: glassColor,
          metalness: glassStyle.metalness,
          roughness: glassStyle.roughness,
          clearcoat: 1.0,
          clearcoatRoughness: 0.015,
          iridescence: glassStyle.irid,
          envMapIntensity: glassStyle.env,
        }),
  );

  const rimColor = custom?.rimHex ?? (RIM_OPTIONS.find((r) => r.id === rimStyle)?.colorHex ?? '#CBD5E1');
  const rimMat = track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(rimColor),
      metalness: !custom?.rimHex && (rimStyle === 'black' || rimStyle === 'white') ? 0.35 : 0.94,
      roughness: !custom?.rimHex && rimStyle === 'black' ? 0.32 : !custom?.rimHex && rimStyle === 'white' ? 0.24 : 0.12,
      envMapIntensity: 1.6,
    }),
  );

  const frontRotorMat = track(
    new THREE.MeshStandardMaterial({
      color: '#94A3B8',
      metalness: 0.88,
      roughness: 0.28,
      emissive: new THREE.Color('#FF4500'),
      emissiveIntensity: 0,
    }),
  );
  const rearRotorMat = track(
    new THREE.MeshStandardMaterial({
      color: '#94A3B8',
      metalness: 0.88,
      roughness: 0.28,
      emissive: new THREE.Color('#FF4500'),
      emissiveIntensity: 0,
    }),
  );
  const tireMat = track(new THREE.MeshStandardMaterial({ color: '#14161B', metalness: 0.04, roughness: 0.88 }));
  const caliperMat = track(
    new THREE.MeshStandardMaterial({
      color: caliperHex,
      metalness: 0.72,
      roughness: 0.18,
    }),
  );
  const titaniumMat = track(
    new THREE.MeshStandardMaterial({
      color: '#38BDF8',
      emissive: new THREE.Color('#0284C7'),
      emissiveIntensity: exhaustStyle === 'titanium' || upgradeStage.isMaxed ? 0.62 : 0.28,
      metalness: 0.90,
      roughness: 0.16,
    }),
  );
  const nosBottleMat = track(
    new THREE.MeshStandardMaterial({
      color: '#06B6D4',
      emissive: new THREE.Color('#0EA5E9'),
      emissiveIntensity: upgradeStage.nosLvl >= 5 ? 0.85 : 0.35,
      metalness: 0.75,
      roughness: 0.16,
    }),
  );
  const headlightMat = track(
    new THREE.MeshStandardMaterial({
      color: headTintColor,
      emissive: new THREE.Color(headTintColor),
      emissiveIntensity: 4.0,
    }),
  );
  const brakeLightMat = track(
    new THREE.MeshStandardMaterial({ color: '#991B1B', emissive: new THREE.Color('#EF4444'), emissiveIntensity: 1.65 }),
  );
  const reverseLightMat = track(
    new THREE.MeshStandardMaterial({ color: '#E2E8F0', emissive: new THREE.Color('#F8FAFC'), emissiveIntensity: 0.15 }),
  );
  const chromeMat = track(new THREE.MeshStandardMaterial({ color: '#E2E8F0', metalness: 0.96, roughness: 0.12, envMapIntensity: 1.55 }));

  const stanceDrop =
    (upgradeStage.hasProAero ? (upgradeStage.isMaxed ? 0.018 : 0.01) : 0) +
    (stanceHeight === -1 ? 0.028 : stanceHeight === 1 ? -0.026 : 0);
  const clearance = Math.max(0.036, wheelRadius * (isRhino ? 0.62 : 0.27) - stanceDrop);
  const hl = length * 0.5;
  const frontAxleZ = -length * 0.305;
  const rearAxleZ = length * 0.305;

  const paintParts: GeoPart[] = [];
  const solidPaintParts: GeoPart[] = [];
  const carbonParts: GeoPart[] = [];
  const glassParts: GeoPart[] = [];
  const headlightParts: GeoPart[] = [];
  const taillightParts: GeoPart[] = [];
  const reverseParts: GeoPart[] = [];
  const chromeParts: GeoPart[] = [];
  const accentParts: GeoPart[] = [];

  let hoodGroup: THREE.Group | undefined;
  let frontBumperGroup: THREE.Group | undefined;
  let rearBumperGroup: THREE.Group | undefined;
  let spoilerGroup: THREE.Group | undefined;
  let ramBarGroup: THREE.Group | undefined;

  let roofY = clearance + height;

  if (isTrafficTruck) {
    // Detailed Cubic Box Delivery Truck
    const cabGeo = track(new THREE.BoxGeometry(width, height * 0.92, length * 0.33));
    const cab = new THREE.Mesh(cabGeo, solidPaintMat);
    cab.position.set(0, clearance + height * 0.46, -hl + length * 0.18);
    bodyGroup.add(cab);

    const cargoMat = track(new THREE.MeshStandardMaterial({ color: '#DCE2EC', roughness: 0.62, metalness: 0.15 }));
    const cargoGeo = track(new THREE.BoxGeometry(width + 0.18, height * 1.38, length * 0.65));
    const cargo = new THREE.Mesh(cargoGeo, cargoMat);
    cargo.position.set(0, clearance + height * 0.72, hl - length * 0.34);
    bodyGroup.add(cargo);

    carbonParts.push(
      { geo: new THREE.BoxGeometry(width * 0.78, height * 0.32, 0.1), pos: [0, clearance + 0.28, -hl + 0.01] },
      { geo: new THREE.BoxGeometry(width * 1.04, 0.1, length * 0.12), pos: [0, clearance + 0.08, hl - 0.04] },
      { geo: new THREE.BoxGeometry(0.16, 0.22, 0.68), pos: [-width * 0.48, clearance + 0.14, 0] },
      { geo: new THREE.BoxGeometry(0.16, 0.22, 0.68), pos: [width * 0.48, clearance + 0.14, 0] },
    );

    glassParts.push({
      geo: new THREE.BoxGeometry(width * 0.88, height * 0.36, 0.12),
      pos: [0, clearance + height * 0.7, -hl + 0.03],
    });
    headlightParts.push(
      { geo: new THREE.BoxGeometry(0.28, 0.11, 0.08), pos: [-width * 0.34, clearance + 0.24, -hl - 0.01] },
      { geo: new THREE.BoxGeometry(0.28, 0.11, 0.08), pos: [width * 0.34, clearance + 0.24, -hl - 0.01] },
    );
    taillightParts.push(
      { geo: new THREE.BoxGeometry(0.28, 0.12, 0.08), pos: [-width * 0.34, clearance + 0.32, hl + 0.01] },
      { geo: new THREE.BoxGeometry(0.28, 0.12, 0.08), pos: [width * 0.34, clearance + 0.32, hl + 0.01] },
    );
  } else if (isRhino) {
    // --- HEAVY ARMORED SWAT RHINO CUBE ENFORCER ---
    const lowerH = height * 0.56;
    const upperH = height * 0.46;
    const lowerY = clearance + lowerH * 0.5;
    const upperY = clearance + lowerH + upperH * 0.5 - 0.04;
    roofY = clearance + lowerH + upperH;

    paintParts.push(
      { geo: makeChamferCube(width * 0.96, lowerH, length * 0.94, 0.05, lowDetail), pos: [0, lowerY, 0] },
      { geo: makeChamferCube(width * 0.88, upperH, length * 0.72, 0.045, lowDetail), pos: [0, upperY, hl * 0.16] },
      // Raised armor hood plate
      { geo: makeChamferCube(width * 0.82, 0.14, length * 0.30, 0.03, lowDetail), pos: [0, clearance + lowerH + 0.04, -hl * 0.64] },
    );

    // Chunky square offroad fender armor blocks
    const flareX = width * 0.48;
    [frontAxleZ, rearAxleZ].forEach((az) => {
      [-flareX, flareX].forEach((ax) => {
        carbonParts.push(
          { geo: new THREE.BoxGeometry(0.14, 0.14, wheelRadius * 2.2), pos: [ax, clearance + wheelRadius * 1.25, az] },
          { geo: new THREE.BoxGeometry(0.14, wheelRadius * 0.85, 0.16), pos: [ax, clearance + wheelRadius * 0.82, az - wheelRadius * 1.02] },
          { geo: new THREE.BoxGeometry(0.14, wheelRadius * 0.85, 0.16), pos: [ax, clearance + wheelRadius * 0.82, az + wheelRadius * 1.02] },
        );
      });
    });

    // Armored windshield & tactical side slit windows
    glassParts.push(
      { geo: new THREE.BoxGeometry(width * 0.78, upperH * 0.58, 0.10), pos: [0, upperY + 0.03, -hl * 0.21], rot: [-0.24, 0, 0] },
      { geo: new THREE.BoxGeometry(width * 0.90, upperH * 0.42, length * 0.58), pos: [0, upperY + 0.04, hl * 0.19] },
    );
    // Window armor louver bars + roof rack + rear spare tire block
    carbonParts.push(
      { geo: new THREE.BoxGeometry(width * 0.86, 0.08, length * 0.54), pos: [0, roofY + 0.02, hl * 0.18] },
      { geo: new THREE.BoxGeometry(width * 0.92, 0.28, 0.18), pos: [0, clearance + 0.16, -hl - 0.02] },
      { geo: new THREE.BoxGeometry(0.68, 0.68, 0.24), pos: [0, clearance + lowerH * 0.75, hl + 0.04] },
      { geo: new THREE.BoxGeometry(width * 0.96, 0.22, 0.16), pos: [0, clearance + 0.14, hl + 0.01] },
    );
    chromeParts.push(
      { geo: new THREE.BoxGeometry(width * 0.76, 0.16, 0.08), pos: [0, clearance + lowerH * 0.54, -hl + 0.03] },
    );
    headlightParts.push(
      { geo: new THREE.BoxGeometry(0.30, 0.14, 0.08), pos: [-width * 0.32, clearance + lowerH * 0.56, -hl + 0.01] },
      { geo: new THREE.BoxGeometry(0.30, 0.14, 0.08), pos: [width * 0.32, clearance + lowerH * 0.56, -hl + 0.01] },
    );
    taillightParts.push(
      { geo: new THREE.BoxGeometry(0.24, 0.26, 0.08), pos: [-width * 0.38, clearance + lowerH * 0.62, hl - 0.01] },
      { geo: new THREE.BoxGeometry(0.24, 0.26, 0.08), pos: [width * 0.38, clearance + lowerH * 0.62, hl - 0.01] },
    );
    reverseParts.push(
      { geo: new THREE.BoxGeometry(0.14, 0.08, 0.08), pos: [-width * 0.38, clearance + lowerH * 0.42, hl - 0.01] },
      { geo: new THREE.BoxGeometry(0.14, 0.08, 0.08), pos: [width * 0.38, clearance + lowerH * 0.42, hl - 0.01] },
    );
  } else {
    // --- DETAILED CUBIC AUTOMOTIVE ARCHITECTURE (CAR-SPECIFIC SILHOUETTES & PROPORTIONS) ---
    const dp = resolveCarDesignProfile(spec, isPolice);
    const bodyWidthScale = isGtKit ? 1.05 : isWide ? 1.03 : bodyKit === 'street' ? 0.99 : 0.97;
    const bw = width * bodyWidthScale;
    const isExotic = (dp.silhouette === 'wedge_exotic' || dp.silhouette === 'speedster_targa' || style === 'exotic') && !isPolice;
    const isMuscle = (dp.silhouette === 'viper_roadster' || dp.silhouette === 'c6r_gt1' || style === 'muscle') && !isPolice;
    const isGtr = (dp.silhouette === 'dtm_box_flare' || style === 'gtr') && !isPolice;
    const isSedan = dp.silhouette === 'rally_sedan' || style === 'sedan' || isPolice;
    const isHatch = dp.silhouette === 'hot_hatch' && !isPolice;

    const lowerH = height * (isExotic ? 0.45 : isMuscle ? 0.50 : 0.54);
    const beltY = clearance + lowerH;
    const cabH = height * (isExotic ? 0.41 : isMuscle ? 0.42 : 0.46);
    roofY = beltY + cabH;

    // 1. Core Stepped Cubic Chassis Tub (Per-Model Nose/Mid/Tail Proportions & Rake)
    const noseLen = length * 0.34 * dp.noseLenScale;
    const tailLen = length * 0.27 * dp.tailLenScale;
    const midLen = Math.max(0.8, length - noseLen - tailLen + 0.14);
    const noseCenterZ = -hl + noseLen * 0.5;
    const tailCenterZ = hl - tailLen * 0.5;
    const midCenterZ = (noseCenterZ + noseLen * 0.5 + (tailCenterZ - tailLen * 0.5)) * 0.5;

    const noseH = lowerH * dp.noseHeightScale;
    const tailH = lowerH * dp.tailHScale;

    // Lower rocker sill core
    paintParts.push(
      // Central door/cockpit block (with clean waist step)
      { geo: makeChamferCube(bw * 0.95, lowerH, midLen, 0.042, isNpcTraffic), pos: [0, clearance + lowerH * 0.5, midCenterZ] },
      // Front hood/nose block
      {
        geo: makeChamferCube(bw * (isExotic ? 0.90 : dp.silhouette === 'c6r_gt1' ? 0.91 : 0.95), noseH, noseLen, 0.04, isNpcTraffic),
        pos: [0, clearance + noseH * 0.5, noseCenterZ],
        rot: [dp.noseRake, 0, 0],
      },
      // Rear quarter / trunk deck block
      {
        geo: makeChamferCube(bw * (dp.silhouette === 'viper_roadster' ? 1.01 : 0.97), tailH, tailLen, 0.04, isNpcTraffic),
        pos: [0, clearance + tailH * 0.5, tailCenterZ],
      },
    );

    // Subtle model-specific haunch / hip sculpts on muscular/fastback cars
    if (!isNpcTraffic && (dp.silhouette === 'viper_roadster' || dp.silhouette === 'fastback_coupe' || dp.dtmBoxFenders)) {
      paintParts.push({
        geo: makeChamferCube(bw * 1.02, lowerH * 0.36, tailLen * 0.72, 0.03, false),
        pos: [0, clearance + lowerH * 0.72, rearAxleZ + 0.08],
      });
    }

    const cabW = bw * 0.82 * dp.cabWScale;
    const cabStartZ = hl * dp.cabStartBias;
    const cabEndZ = hl * dp.cabEndBias;
    const cabLen = Math.max(1.05, cabEndZ - cabStartZ);
    const cabCenterZ = (cabStartZ + cabEndZ) * 0.5;

    // Side door sculpting, crisp shut-line seam strips, aero side-skirt blades, winglets, fuel cap, and fender gill vents
    if (!isNpcTraffic) {
      paintParts.push(
        { geo: makeChamferCube(bw * 0.99, lowerH * 0.42, midLen * 0.86, 0.028, false), pos: [0, clearance + lowerH * 0.68, midCenterZ] },
        { geo: makeChamferCube(bw * 1.005, 0.05, midLen * 0.88, 0.012, false), pos: [0, beltY - 0.025, midCenterZ] },
      );
      const frontDoorSeamZ = Math.max(frontAxleZ + wheelRadius * 1.32, midCenterZ - midLen * 0.36);
      const rearDoorSeamZ = Math.min(rearAxleZ - wheelRadius * 1.32, midCenterZ + midLen * 0.36);
      [-bw * 0.495, bw * 0.495].forEach((sx) => {
        const sideSign = sx < 0 ? -1 : 1;
        // Vertical front & rear door shut-line recesses
        carbonParts.push(
          { geo: new THREE.BoxGeometry(0.014, lowerH * 0.50, 0.02), pos: [sx, clearance + lowerH * 0.44, frontDoorSeamZ] },
          { geo: new THREE.BoxGeometry(0.014, lowerH * 0.48, 0.02), pos: [sx, clearance + lowerH * 0.44, rearDoorSeamZ] },
          // Lower aero rocker crease line + extended carbon side-skirt blade
          { geo: new THREE.BoxGeometry(0.018, 0.022, midLen * 0.76), pos: [sx, clearance + 0.15, midCenterZ] },
          { geo: makeChamferCube(isStreetKit ? 0.095 : 0.07, 0.036, midLen * 0.92, 0.008, false), pos: [sideSign * (bw * (isGtKit ? 0.53 : 0.515)), clearance + 0.035, midCenterZ] },
          // Upright rear side-skirt aero winglet ahead of rear arch
          { geo: makeChamferCube(0.045, isGtKit ? 0.18 : 0.14, 0.16, 0.008, false), pos: [sideSign * (bw * (isGtKit ? 0.545 : 0.53)), clearance + 0.10, rearAxleZ - wheelRadius * 1.18] },
          // Fender heat-extractor louver slot behind front arch
          { geo: new THREE.BoxGeometry(0.028, lowerH * 0.24, 0.11), pos: [sx, clearance + lowerH * 0.38, frontAxleZ + wheelRadius * 1.20] },
          // Flush aero door handles
          { geo: makeChamferCube(0.042, 0.034, 0.16, 0.008, false), pos: [sx, beltY - 0.11, cabCenterZ + 0.08] },
        );
      });
      // Machined aluminum fuel filler cap on right rear flank
      const capGeo = new THREE.CylinderGeometry(0.068, 0.068, 0.025, 12);
      capGeo.rotateZ(Math.PI / 2);
      chromeParts.push({ geo: capGeo, pos: [bw * 0.488, beltY - 0.08, rearAxleZ - wheelRadius * 1.18] });
    }

    // 2. Boxy Stepped Fender Flares & Recessed Wheel Arch Liners (strictly tucked below archTopY & tire top)
    const linerR = wheelRadius * 0.94;
    const frontLinerY = wheelRadius * 0.96;
    const rearLinerY = wheelRadius * 0.96;
    const linerW = 0.26;
    [-bw * 0.35, bw * 0.35].forEach((lx) => {
      const wellFrontGeo = new THREE.CylinderGeometry(linerR, linerR, linerW, 12);
      wellFrontGeo.rotateZ(Math.PI / 2);
      carbonParts.push({ geo: wellFrontGeo, pos: [lx, frontLinerY, frontAxleZ] });

      const wellRearGeo = new THREE.CylinderGeometry(linerR, linerR, linerW, 12);
      wellRearGeo.rotateZ(Math.PI / 2);
      carbonParts.push({ geo: wellRearGeo, pos: [lx, rearLinerY, rearAxleZ] });
    });

    const flareOut =
      (dp.dtmBoxFenders ? 0.035 : 0) +
      (isGtKit ? 0.13 : isWide ? 0.095 : bodyKit === 'street' ? 0.065 : 0.048);
    const flareX = bw * 0.5 + flareOut * 0.35;
    const archTopY = wheelRadius * 2.24;
    const archW = wheelRadius * 2.42;
    const cheekBottomY = clearance + 0.02;
    const cheekH = Math.max(0.24, archTopY - cheekBottomY);
    const cheekCenterY = (cheekBottomY + archTopY) * 0.5;

    [frontAxleZ, rearAxleZ].forEach((az) => {
      [-flareX, flareX].forEach((ax) => {
        paintParts.push(
          { geo: makeChamferCube(0.14 + flareOut, 0.105, archW, 0.022, isNpcTraffic), pos: [ax, archTopY, az] },
          { geo: makeChamferCube(0.12 + flareOut, cheekH, 0.21, 0.02, isNpcTraffic), pos: [ax, cheekCenterY, az - archW * 0.45] },
          { geo: makeChamferCube(0.12 + flareOut, cheekH, 0.21, 0.02, isNpcTraffic), pos: [ax, cheekCenterY, az + archW * 0.45] },
        );
        if (dp.dtmBoxFenders && !isNpcTraffic) {
          carbonParts.push({
            geo: new THREE.BoxGeometry(0.05, cheekH * 0.72, 0.09),
            pos: [ax * 1.01, cheekCenterY, az + archW * 0.48],
          });
        }
      });
    });

    // Rally Mudflaps for Sedan
    if (isSedan && !isPolice && !isNpcTraffic) {
      [-bw * 0.44, bw * 0.44].forEach((mx) => {
        accentParts.push(
          { geo: new THREE.BoxGeometry(0.20, 0.18, 0.03), pos: [mx, clearance + 0.02, frontAxleZ + wheelRadius * 1.05] },
          { geo: new THREE.BoxGeometry(0.20, 0.18, 0.03), pos: [mx, clearance + 0.02, rearAxleZ + wheelRadius * 1.05] },
        );
      });
    }

    // 3. Distinct Cubic Greenhouse Cabins (Model-Specific Roofs, Double-Bubbles, Targa Nacelles & Buttresses)
    glassParts.push(
      {
        geo: makeChamferCube(cabW * 0.96, cabH * 0.92, cabLen, 0.03, isNpcTraffic),
        pos: [0, beltY + cabH * 0.42, cabCenterZ],
      },
      {
        geo: makeChamferCube(cabW * 0.93, cabH * 0.88, 0.42, 0.02, isNpcTraffic),
        pos: [0, beltY + cabH * 0.40, cabStartZ - 0.12],
        rot: [isExotic ? -0.62 : -0.52, 0, 0],
      },
    );

    if (!isHatch && !dp.targaRollHoops) {
      glassParts.push({
        geo: makeChamferCube(cabW * 0.92, cabH * 0.82, isExotic ? 0.58 : 0.48, 0.02, isNpcTraffic),
        pos: [0, beltY + cabH * 0.36, cabEndZ + 0.16],
        rot: [isExotic ? 0.76 : 0.54, 0, 0],
      });
    }

    // Roof cap: Double-bubble sculptural domes, Targa twin-nacelle speedster humps, or crisp flat roof
    if (dp.doubleBubbleRoof && !isNpcTraffic) {
      const roofMatTarget = isExotic || isBossCar ? carbonParts : solidPaintParts;
      roofMatTarget.push(
        { geo: makeChamferCube(cabW * 0.43, 0.11, cabLen * 0.92, 0.028, false), pos: [-cabW * 0.24, roofY - 0.025, cabCenterZ] },
        { geo: makeChamferCube(cabW * 0.43, 0.11, cabLen * 0.92, 0.028, false), pos: [cabW * 0.24, roofY - 0.025, cabCenterZ] },
        { geo: makeChamferCube(cabW * 0.88, 0.07, cabLen * 0.90, 0.02, false), pos: [0, roofY - 0.045, cabCenterZ] },
      );
    } else {
      const roofPlate = makeChamferCube(cabW * 0.94, 0.09, cabLen * 0.92, 0.025, isNpcTraffic);
      if (!isNpcTraffic && (isExotic || isBossCar)) {
        carbonParts.push({ geo: roofPlate, pos: [0, roofY - 0.03, cabCenterZ] });
      } else {
        solidPaintParts.push({ geo: roofPlate, pos: [0, roofY - 0.03, cabCenterZ] });
      }
    }

    if (dp.targaRollHoops && !isNpcTraffic) {
      [-cabW * 0.28, cabW * 0.28].forEach((hx) => {
        solidPaintParts.push({
          geo: makeChamferCube(0.24, 0.16, 0.86, 0.03, false),
          pos: [hx, beltY + cabH * 0.48, cabEndZ + 0.38],
          rot: [0.22, 0, 0],
        });
        chromeParts.push({
          geo: new THREE.TorusGeometry(0.11, 0.024, 6, 10, Math.PI),
          pos: [hx, beltY + cabH * 0.62, cabEndZ - 0.04],
        });
      });
    }

    if (!isNpcTraffic) {
      const pX = cabW * 0.46;
      [-pX, pX].forEach((px) => {
        carbonParts.push({
          geo: new THREE.BoxGeometry(0.062, cabH * 0.94, 0.075),
          pos: [px, beltY + cabH * 0.40, cabStartZ - 0.12],
          rot: [isExotic ? -0.62 : -0.52, 0, 0],
        });
        carbonParts.push(
          { geo: new THREE.BoxGeometry(0.024, 0.03, cabLen * 0.90), pos: [px * 1.03, beltY + 0.02, cabCenterZ] },
          { geo: new THREE.BoxGeometry(0.024, 0.026, cabLen * 0.86), pos: [px * 1.01, roofY - 0.045, cabCenterZ] },
        );
        carbonParts.push({
          geo: new THREE.BoxGeometry(0.055, cabH * 0.94, 0.10),
          pos: [px * 1.02, beltY + cabH * 0.44, cabCenterZ + 0.05],
        });
        solidPaintParts.push({
          geo: makeChamferCube(0.09, cabH * 0.96, isHatch ? 0.24 : 0.32, 0.02, false),
          pos: [px * 0.98, beltY + cabH * 0.42, cabEndZ + (isHatch ? -0.05 : 0.14)],
          rot: [isHatch ? 0.18 : 0.54, 0, 0],
        });
      });

      // Roof scoop for Exotic / Boss GT, or Rally vortex fin row + roof air vent for Sedan
      if (isExotic || isBossCar) {
        carbonParts.push({
          geo: makeChamferCube(0.42, 0.11, 0.58, 0.02, false),
          pos: [0, roofY + 0.04, cabCenterZ - 0.08],
        });
      } else if (isSedan && !isPolice) {
        carbonParts.push({
          geo: makeChamferCube(0.28, 0.075, 0.32, 0.015, false),
          pos: [0, roofY + 0.03, cabCenterZ - 0.18],
        });
        [-0.45, -0.22, 0, 0.22, 0.45].forEach((vx) => {
          carbonParts.push({
            geo: new THREE.BoxGeometry(0.04, 0.06, 0.12),
            pos: [vx, roofY + 0.02, cabEndZ - 0.14],
          });
        });
      }

      // Sculpted Aero Wing Mirrors on Dual-Tone Stalks
      [-1, 1].forEach((s) => {
        carbonParts.push({
          geo: new THREE.BoxGeometry(0.11, 0.036, 0.055),
          pos: [s * bw * 0.44, beltY + 0.03, cabStartZ + 0.06],
          rot: [0, 0, s * 0.25],
        });
        solidPaintParts.push({
          geo: makeChamferCube(0.16, 0.08, 0.12, 0.02, false),
          pos: [s * bw * 0.505, beltY + 0.065, cabStartZ + 0.05],
          rot: [0, s * -0.14, 0],
        });
      });

      // Twin windshield wiper blades & roof shark-fin antenna
      carbonParts.push(
        { geo: new THREE.BoxGeometry(cabW * 0.34, 0.022, 0.025), pos: [-cabW * 0.18, beltY + 0.02, cabStartZ - 0.22], rot: [0, 0.12, 0] },
        { geo: new THREE.BoxGeometry(cabW * 0.34, 0.022, 0.025), pos: [cabW * 0.16, beltY + 0.02, cabStartZ - 0.22], rot: [0, 0.12, 0] },
        { geo: makeChamferCube(0.035, 0.075, 0.16, 0.008, false), pos: [0, roofY + 0.025, cabEndZ - 0.16], rot: [-0.22, 0, 0] },
      );

      // Visible Interior Cockpit Silhouette (Dashboard binnacle, Steering Wheel, Twin Bucket Seats + Rollcage)
      carbonParts.push(
        { geo: new THREE.BoxGeometry(cabW * 0.78, 0.14, 0.26), pos: [0, beltY + 0.06, cabStartZ + 0.06] },
        { geo: makeChamferCube(0.28, 0.34, 0.12, 0.02, false), pos: [-cabW * 0.22, beltY + cabH * 0.32, cabCenterZ + 0.14], rot: [0.14, 0, 0] },
        { geo: makeChamferCube(0.28, 0.34, 0.12, 0.02, false), pos: [cabW * 0.22, beltY + cabH * 0.32, cabCenterZ + 0.14], rot: [0.14, 0, 0] },
      );
      const wheelRing = new THREE.TorusGeometry(0.115, 0.018, 6, 12);
      carbonParts.push({ geo: wheelRing, pos: [-cabW * 0.22, beltY + cabH * 0.28, cabStartZ + 0.20], rot: [0.35, 0, 0] });

      if (isGtr || isBossCar || upgradeStage.hasFullApexPack) {
        accentParts.push(
          { geo: new THREE.BoxGeometry(cabW * 0.72, 0.045, 0.045), pos: [0, beltY + cabH * 0.64, cabEndZ - 0.08] },
          { geo: new THREE.BoxGeometry(0.04, cabH * 0.72, 0.04), pos: [-cabW * 0.28, beltY + cabH * 0.36, cabEndZ - 0.08], rot: [0.3, 0, 0.35] },
          { geo: new THREE.BoxGeometry(0.04, cabH * 0.72, 0.04), pos: [cabW * 0.28, beltY + cabH * 0.36, cabEndZ - 0.08], rot: [0.3, 0, -0.35] },
        );
      }

      // Stage 4/5 Nitrous Oxide Hardware: Twin Anodized-Cyan NOS Cylinders + Front-Fender Purge Nozzles
      if (upgradeStage.hasTwinNos && !isPolice) {
        const bottleGeo = track(new THREE.CylinderGeometry(0.068, 0.068, 0.36, 10));
        bottleGeo.rotateX(Math.PI * 0.38);
        const capGeo = track(new THREE.CylinderGeometry(0.032, 0.055, 0.07, 8));
        capGeo.rotateX(Math.PI * 0.38);
        [-cabW * 0.18, cabW * 0.18].forEach((bx) => {
          const bottle = new THREE.Mesh(bottleGeo, nosBottleMat);
          bottle.position.set(bx, beltY + cabH * 0.22, cabEndZ - 0.10);
          const cap = new THREE.Mesh(capGeo, chromeMat);
          cap.position.set(bx, beltY + cabH * 0.31, cabEndZ - 0.21);
          bodyGroup.add(bottle, cap);
        });
        if (upgradeStage.nosLvl >= 5) {
          const purgeGeo = track(new THREE.CylinderGeometry(0.018, 0.022, 0.08, 8));
          [-bw * 0.40, bw * 0.40].forEach((px) => {
            const nozzle = new THREE.Mesh(purgeGeo, nosBottleMat);
            nozzle.position.set(px, beltY + 0.035, cabStartZ - 0.20);
            nozzle.rotation.z = px < 0 ? 0.35 : -0.35;
            nozzle.rotation.x = -0.25;
            bodyGroup.add(nozzle);
          });
        }
      }
    }

    // 4. Style-Specific Hood, Intakes, Intercooler & Engine Details (Hinged detachable hoodGroup on non-police hero/rivals)
    const hoodY = clearance + noseH;
    if (!isNpcTraffic && !isPolice) {
      const hGroup = new THREE.Group();
      hoodGroup = hGroup;
      const hoodPivotZ = -hl * 0.24;
      hGroup.position.set(0, hoodY, hoodPivotZ);
      bodyGroup.add(hGroup);

      const hoodLidW = bw * (isExotic ? 0.84 : 0.88);
      const hoodLidLen = Math.max(0.55, noseLen * 0.86);
      const hoodLidCenterRelZ = -hl * 0.54 - hoodPivotZ;
      const hoodLidMat = hoodStyle === 'carbon' || isBossCar || isExotic ? carbonMat : solidPaintMat;
      const hoodLidMesh = new THREE.Mesh(
        track(makeChamferCube(hoodLidW, 0.045, hoodLidLen, 0.014, false)),
        hoodLidMat,
      );
      hoodLidMesh.position.set(0, 0.015, hoodLidCenterRelZ);
      hoodLidMesh.castShadow = true;
      hoodGroup.add(hoodLidMesh);

      if (isMuscle) {
        if (!dp.sideExitPipes) {
          const blower = new THREE.Mesh(
            track(makeChamferCube(bw * 0.34, 0.15, length * 0.24, 0.025, false)),
            carbonMat,
          );
          blower.position.set(0, 0.07, -hl * 0.44 - hoodPivotZ);
          hoodGroup.add(blower);

          const pipeGeo = track(new THREE.CylinderGeometry(0.06, 0.06, 0.12, 8));
          pipeGeo.rotateX(Math.PI / 2);
          [-0.11, 0.11].forEach((px) => {
            const pipe = new THREE.Mesh(pipeGeo, chromeMat);
            pipe.position.set(px, 0.12, -hl * 0.56 - hoodPivotZ);
            hGroup.add(pipe);
          });
        }
        if (dp.rearWindowLouvers) {
          for (let lv = 0; lv < 4; lv++) {
            carbonParts.push({
              geo: new THREE.BoxGeometry(cabW * 0.80, 0.03, 0.11),
              pos: [0, beltY + cabH * (0.72 - lv * 0.16), cabEndZ + 0.05 + lv * 0.13],
              rot: [0.22, 0, 0],
            });
          }
        }
      }
      if (isExotic || dp.sideIntakePods) {
        [-bw * 0.49, bw * 0.49].forEach((sx) => {
          carbonParts.push(
            { geo: makeChamferCube(0.16, lowerH * 0.54, 0.72, 0.02, false), pos: [sx, clearance + lowerH * 0.48, 0.22] },
            { geo: new THREE.BoxGeometry(0.18, 0.03, 0.58), pos: [sx * 1.02, clearance + lowerH * 0.48, 0.22] },
          );
        });
        chromeParts.push(
          { geo: new THREE.BoxGeometry(0.22, 0.08, 0.62), pos: [-0.22, clearance + tailH + 0.01, hl * 0.56] },
          { geo: new THREE.BoxGeometry(0.22, 0.08, 0.62), pos: [0.22, clearance + tailH + 0.01, hl * 0.56] },
        );
        [-0.08, 0.16, 0.40].forEach((lz) => {
          carbonParts.push({
            geo: new THREE.BoxGeometry(cabW * 0.78, 0.03, 0.10),
            pos: [0, clearance + tailH + 0.05, hl * 0.46 + lz * 0.55],
            rot: [-0.18, 0, 0],
          });
        });
      } else if (isSedan || hoodStyle === 'vented') {
        const scoop = new THREE.Mesh(
          track(makeChamferCube(bw * 0.34, 0.10, 0.48, 0.02, false)),
          hoodLidMat,
        );
        scoop.position.set(0, 0.048, -hl * 0.50 - hoodPivotZ);
        const vent = new THREE.Mesh(track(new THREE.BoxGeometry(bw * 0.26, 0.065, 0.06)), carbonMat);
        vent.position.set(0, 0.048, -hl * 0.72 - hoodPivotZ);
        hoodGroup.add(scoop, vent);
        const extractorGeo = track(new THREE.BoxGeometry(0.24, 0.035, 0.44));
        [-bw * 0.24, bw * 0.24].forEach((ex) => {
          const ext = new THREE.Mesh(extractorGeo, carbonMat);
          ext.position.set(ex, 0.035, -hl * 0.52 - hoodPivotZ);
          hGroup.add(ext);
        });
      } else if (dp.hoodNacaScoops) {
        const nacaGeo = track(makeChamferCube(0.22, 0.055, 0.52, 0.012, false));
        [-bw * 0.21, bw * 0.21].forEach((ex) => {
          const ext = new THREE.Mesh(nacaGeo, carbonMat);
          ext.position.set(ex, 0.038, -hl * 0.50 - hoodPivotZ);
          hGroup.add(ext);
        });
      } else {
        const extractorGeo = track(new THREE.BoxGeometry(0.26, 0.04, 0.46));
        [-bw * 0.18, bw * 0.18].forEach((ex) => {
          const ext = new THREE.Mesh(extractorGeo, carbonMat);
          ext.position.set(ex, 0.032, -hl * 0.52 - hoodPivotZ);
          hGroup.add(ext);
        });
      }
      // Sculpted center power-bulge spine & twin hood aero creases
      const spineMesh = new THREE.Mesh(
        track(makeChamferCube(bw * 0.18, 0.032, hoodLidLen * 0.78, 0.01, false)),
        hoodStyle === 'carbon' || isBossCar || isExotic || upgradeStage.hasHighPower ? carbonMat : solidPaintMat,
      );
      spineMesh.position.set(0, 0.038, hoodLidCenterRelZ);
      hGroup.add(spineMesh);

      // Exposed Twin-Turbo Velocity Stacks & Carbon Heat Extractors (Stage 4+ or Twin-Intake Hood)
      if (upgradeStage.hasHighPower || hoodStyle === 'twin_intake') {
        const intakeRingGeo = track(new THREE.CylinderGeometry(0.072, 0.054, 0.095, 10));
        const stackBaseGeo = track(makeChamferCube(bw * 0.32, 0.06, hoodLidLen * 0.36, 0.01, false));
        const plenum = new THREE.Mesh(stackBaseGeo, caliperMat);
        plenum.position.set(0, 0.068, hoodLidCenterRelZ + 0.04);
        hGroup.add(plenum);
        [-bw * 0.14, bw * 0.14].forEach((tx) => {
          const stack = new THREE.Mesh(intakeRingGeo, titaniumMat);
          stack.position.set(tx, 0.098, hoodLidCenterRelZ - 0.08);
          stack.rotation.x = -0.18;
          hGroup.add(stack);
        });
      }
    }

    // 5. Front Chin Splitter, Recessed FMIC Intercooler, Side Skirts & Multi-Fin Rear Diffuser
    const splitterExtend =
      isGtKit || upgradeStage.isMaxed ? 0.46 : isWide || upgradeStage.hasProAero ? 0.38 : bodyKit === 'street' ? 0.34 : 0.28;
    carbonParts.push(
      { geo: makeChamferCube(bw * (isGtKit || upgradeStage.isMaxed ? 1.06 : 1.00), 0.08, midLen * 1.02, 0.015, lowDetail), pos: [0, clearance + 0.03, midCenterZ] },
    );

    if (!isNpcTraffic && !isPolice) {
      frontBumperGroup = new THREE.Group();
      const fbPivotZ = -hl + 0.14;
      frontBumperGroup.position.set(0, clearance + 0.12, fbPivotZ);
      frontBumperGroup.userData.baseZ = fbPivotZ;
      bodyGroup.add(frontBumperGroup);

      const frontLip = new THREE.Mesh(
        track(makeChamferCube(bw * (isGtKit || upgradeStage.isMaxed ? 1.08 : 0.99), 0.06, splitterExtend, 0.015, false)),
        carbonMat,
      );
      frontLip.position.set(0, -0.10, -hl - 0.01 - fbPivotZ);

      const frontGrill = new THREE.Mesh(
        track(new THREE.BoxGeometry(bw * (dp.grille === 'wide_fmic' ? 0.64 : 0.56), lowerH * 0.36, 0.10)),
        carbonMat,
      );
      frontGrill.position.set(0, lowerH * 0.28 - 0.12, -hl + 0.02 - fbPivotZ);

      const grillBezel = new THREE.Mesh(
        track(new THREE.BoxGeometry(bw * 0.61, 0.026, 0.06)),
        dp.grille === 'gti_red_bar'
          ? brakeLightMat
          : isGtKit || upgradeStage.isMaxed
            ? caliperMat
            : chromeMat,
      );
      grillBezel.position.set(0, lowerH * 0.45 - 0.12, -hl - 0.01 - fbPivotZ);

      const intercooler = new THREE.Mesh(
        track(new THREE.BoxGeometry(bw * 0.48, lowerH * 0.25, 0.08)),
        chromeMat,
      );
      intercooler.position.set(0, lowerH * 0.26 - 0.12, -hl + 0.005 - fbPivotZ);

      if (dp.grille === 'twin_kidney') {
        const kidGeo = track(makeChamferCube(bw * 0.20, lowerH * 0.28, 0.07, 0.015, false));
        const trimGeo = track(makeChamferCube(bw * 0.22, lowerH * 0.30, 0.05, 0.015, false));
        [-bw * 0.135, bw * 0.135].forEach((kx) => {
          const trim = new THREE.Mesh(trimGeo, isGtKit ? caliperMat : chromeMat);
          trim.position.set(kx, lowerH * 0.46 - 0.12, -hl - 0.005 - fbPivotZ);
          const kid = new THREE.Mesh(kidGeo, carbonMat);
          kid.position.set(kx, lowerH * 0.46 - 0.12, -hl - 0.016 - fbPivotZ);
          frontBumperGroup!.add(trim, kid);
        });
      } else if (dp.grille === 'crosshair_viper') {
        const vBar = new THREE.Mesh(track(new THREE.BoxGeometry(0.055, lowerH * 0.34, 0.07)), solidPaintMat);
        vBar.position.set(0, lowerH * 0.30 - 0.12, -hl - 0.018 - fbPivotZ);
        const hBar = new THREE.Mesh(track(new THREE.BoxGeometry(bw * 0.54, 0.048, 0.07)), solidPaintMat);
        hBar.position.set(0, lowerH * 0.30 - 0.12, -hl - 0.018 - fbPivotZ);
        frontBumperGroup.add(vBar, hBar);
      } else if (dp.grille === 'pony_slats') {
        const fogLampGeo = track(new THREE.CylinderGeometry(0.052, 0.052, 0.05, 10));
        fogLampGeo.rotateX(Math.PI / 2);
        [-bw * 0.14, bw * 0.14].forEach((fx) => {
          const fogL = new THREE.Mesh(fogLampGeo, headlightMat);
          fogL.position.set(fx, lowerH * 0.36 - 0.12, -hl - 0.012 - fbPivotZ);
          frontBumperGroup!.add(fogL);
        });
      } else if (dp.grille === 'beak_v8') {
        const centerBeak = new THREE.Mesh(
          track(makeChamferCube(bw * 0.24, lowerH * 0.18, 0.24, 0.02, false)),
          solidPaintMat,
        );
        centerBeak.position.set(0, lowerH * 0.34 - 0.12, -hl - 0.04 - fbPivotZ);
        frontBumperGroup.add(centerBeak);
      } else if (dp.grille === 'wedge_split') {
        const splitPillar = new THREE.Mesh(
          track(makeChamferCube(0.11, lowerH * 0.36, 0.14, 0.015, false)),
          solidPaintMat,
        );
        splitPillar.position.set(0, lowerH * 0.28 - 0.12, -hl - 0.02 - fbPivotZ);
        frontBumperGroup.add(splitPillar);
      } else if (dp.grille === 'spindle_evo') {
        const trapCenter = new THREE.Mesh(
          track(makeChamferCube(bw * 0.44, lowerH * 0.44, 0.11, 0.02, false)),
          carbonMat,
        );
        trapCenter.position.set(0, lowerH * 0.36 - 0.12, -hl - 0.012 - fbPivotZ);
        frontBumperGroup.add(trapCenter);
      }

      if (upgradeStage.hasHighPower || isStreetKit) {
        const pipeElbowGeo = track(new THREE.CylinderGeometry(0.028, 0.028, 0.16, 8));
        pipeElbowGeo.rotateZ(Math.PI * 0.35);
        [-bw * 0.26, bw * 0.26].forEach((px) => {
          const pipe = new THREE.Mesh(pipeElbowGeo, titaniumMat);
          pipe.position.set(px, lowerH * 0.26 - 0.12, -hl - 0.012 - fbPivotZ);
          pipe.rotation.z = px < 0 ? 0.9 : -0.9;
          frontBumperGroup!.add(pipe);
        });
      }

      // Machined steel chin-splitter tie-rods flanking intercooler
      const tieRodGeo = track(new THREE.CylinderGeometry(0.012, 0.012, 0.17, 6));
      [-bw * 0.21, bw * 0.21].forEach((tx) => {
        const rod = new THREE.Mesh(tieRodGeo, chromeMat);
        rod.position.set(tx, -0.025, -hl - 0.06 - fbPivotZ);
        rod.rotation.x = 0.28;
        frontBumperGroup!.add(rod);
      });

      // Grille horizontal honeycomb louvres + twin side brake cooling ducts + fog pods
      const barGeo = track(new THREE.BoxGeometry(bw * 0.56, 0.016, 0.03));
      [-0.045, 0, 0.045].forEach((by) => {
        const bar = new THREE.Mesh(barGeo, carbonMat);
        bar.position.set(0, lowerH * 0.27 - 0.12 + by, -hl - 0.03 - fbPivotZ);
        frontBumperGroup!.add(bar);
      });
      const sideDuctGeo = track(new THREE.BoxGeometry(bw * 0.16, lowerH * 0.24, 0.09));
      const fogPodGeo = track(new THREE.BoxGeometry(0.09, 0.04, 0.06));
      [-bw * 0.37, bw * 0.37].forEach((dx) => {
        const duct = new THREE.Mesh(sideDuctGeo, carbonMat);
        duct.position.set(dx, lowerH * 0.25 - 0.12, -hl + 0.01 - fbPivotZ);
        const fog = new THREE.Mesh(fogPodGeo, headlightMat);
        fog.position.set(dx, lowerH * 0.25 - 0.12, -hl - 0.02 - fbPivotZ);
        frontBumperGroup!.add(duct, fog);
      });

      const towHook = new THREE.Mesh(track(new THREE.BoxGeometry(0.08, 0.03, 0.12)), caliperMat);
      towHook.position.set(bw * 0.24, -0.04, -hl - 0.10 - fbPivotZ);

      frontBumperGroup.add(frontLip, frontGrill, grillBezel, intercooler, towHook);

      if (isStreetKit || upgradeStage.hasProAero) {
        const canardGeo = track(new THREE.BoxGeometry(0.16, 0.03, 0.26));
        [-bw * 0.51, bw * 0.51].forEach((cx) => {
          const s = cx < 0 ? -1 : 1;
          const canard = new THREE.Mesh(canardGeo, carbonMat);
          canard.position.set(cx, 0.05, -hl + 0.22 - fbPivotZ);
          canard.rotation.set(0.14, s * 0.22, s * -0.10);
          frontBumperGroup!.add(canard);

          if (isGtKit || upgradeStage.hasFullApexPack) {
            const upperCanard = new THREE.Mesh(canardGeo, carbonMat);
            upperCanard.scale.set(0.85, 0.9, 0.85);
            upperCanard.position.set(cx, 0.15, -hl + 0.26 - fbPivotZ);
            upperCanard.rotation.set(0.18, s * 0.26, s * -0.12);
            frontBumperGroup!.add(upperCanard);
          }
        });
      }

      if (opts.isPlayer && !lowDetail) {
        ramBarGroup = new THREE.Group();
        const ramGeo = track(
          bakeAndMerge([
            { geo: new THREE.BoxGeometry(bw * 0.68, 0.065, 0.08), pos: [0, 0.18, -hl - 0.15 - fbPivotZ] },
            { geo: new THREE.BoxGeometry(bw * 0.72, 0.065, 0.09), pos: [0, 0.02, -hl - 0.16 - fbPivotZ] },
            { geo: new THREE.BoxGeometry(0.065, 0.34, 0.14), pos: [-bw * 0.22, 0.08, -hl - 0.11 - fbPivotZ] },
            { geo: new THREE.BoxGeometry(0.065, 0.34, 0.14), pos: [bw * 0.22, 0.08, -hl - 0.11 - fbPivotZ] },
          ]),
        );
        const ramMesh = new THREE.Mesh(ramGeo, carbonMat);
        ramBarGroup.add(ramMesh);
        ramBarGroup.visible = Boolean(opts.showRamBar);
        frontBumperGroup.add(ramBarGroup);
      }

      // Hinged Detachable Rear Bumper & Diffuser Assembly + Central F1 Rain Light
      rearBumperGroup = new THREE.Group();
      const rbPivotZ = hl - 0.12;
      rearBumperGroup.position.set(0, clearance + 0.12, rbPivotZ);
      bodyGroup.add(rearBumperGroup);

      const rearValance = new THREE.Mesh(
        track(makeChamferCube(bw * 0.92, 0.18, 0.24, 0.02, false)),
        carbonMat,
      );
      rearValance.position.set(0, -0.04, hl - 0.03 - rbPivotZ);
      rearBumperGroup.add(rearValance);

      const finGeo = track(new THREE.BoxGeometry(0.038, 0.18, 0.28));
      [-0.36, -0.13, 0.13, 0.36].forEach((dx) => {
        const fin = new THREE.Mesh(finGeo, carbonMat);
        fin.position.set(dx, -0.03, hl + 0.01 - rbPivotZ);
        rearBumperGroup!.add(fin);
      });
      if (upgradeStage.hasFullApexPack) {
        const spatGeo = track(makeChamferCube(0.12, 0.06, 0.34, 0.01, false));
        [-bw * 0.49, bw * 0.49].forEach((sx) => {
          const spat = new THREE.Mesh(spatGeo, carbonMat);
          spat.position.set(sx, -0.06, hl - 0.05 - rbPivotZ);
          rearBumperGroup!.add(spat);
        });
      }
      const rainLight = new THREE.Mesh(track(new THREE.BoxGeometry(0.11, 0.055, 0.04)), brakeLightMat);
      rainLight.position.set(0, -0.04, hl + 0.09 - rbPivotZ);
      rearBumperGroup.add(rainLight);
    } else {
      carbonParts.push(
        { geo: makeChamferCube(bw * (isBossCar ? 1.06 : 0.99), 0.06, splitterExtend, 0.015, lowDetail), pos: [0, clearance + 0.02, -hl - 0.01] },
        { geo: makeChamferCube(bw * 0.92, 0.18, 0.24, 0.02, lowDetail), pos: [0, clearance + 0.08, hl - 0.03] },
        { geo: new THREE.BoxGeometry(bw * 0.56, lowerH * 0.34, 0.10), pos: [0, clearance + lowerH * 0.28, -hl + 0.02] },
      );
    }

    // 6. Recessed Projector Headlight Housings + Sharp LED DRLs & Signature Multi-Element Taillights
    const headY = clearance + noseH * 0.58;
    const tailLampY = clearance + tailH * 0.68;

    carbonParts.push(
      { geo: new THREE.BoxGeometry(0.42, 0.14, 0.09), pos: [-bw * 0.32, headY, -hl + 0.02] },
      { geo: new THREE.BoxGeometry(0.42, 0.14, 0.09), pos: [bw * 0.32, headY, -hl + 0.02] },
      { geo: new THREE.BoxGeometry(bw * 0.88, 0.16, 0.08), pos: [0, tailLampY, hl - 0.01] },
    );

    if (!isNpcTraffic) {
      [-bw * 0.32, bw * 0.32].forEach((hx) => {
        const s = hx < 0 ? -1 : 1;
        if (dp.headlights === 'angel_halo') {
          headlightParts.push(
            { geo: new THREE.TorusGeometry(0.056, 0.012, 6, 14), pos: [hx - s * 0.07, headY + 0.005, -hl - 0.014] },
            { geo: new THREE.TorusGeometry(0.052, 0.012, 6, 14), pos: [hx + s * 0.07, headY + 0.005, -hl - 0.014] },
            { geo: new THREE.BoxGeometry(0.30, 0.018, 0.05), pos: [hx, headY + 0.062, -hl - 0.012] },
          );
        } else if (dp.headlights === 'sleepy_slit') {
          headlightParts.push(
            { geo: new THREE.BoxGeometry(0.32, 0.036, 0.08), pos: [hx, headY + 0.042, -hl + 0.01] },
            { geo: new THREE.BoxGeometry(0.28, 0.02, 0.06), pos: [hx, headY - 0.032, -hl - 0.014] },
          );
        } else if (dp.headlights === 'y_exotic') {
          headlightParts.push(
            { geo: new THREE.BoxGeometry(0.30, 0.026, 0.06), pos: [hx, headY + 0.01, -hl - 0.012], rot: [0, 0, s * 0.35] },
            { geo: new THREE.BoxGeometry(0.18, 0.022, 0.06), pos: [hx + s * 0.08, headY - 0.03, -hl - 0.012], rot: [0, 0, s * -0.45] },
          );
        } else if (dp.headlights === 'oval_porsche') {
          const ovalGeo = new THREE.CylinderGeometry(0.075, 0.075, 0.06, 12);
          ovalGeo.rotateX(Math.PI / 2);
          headlightParts.push(
            { geo: ovalGeo, pos: [hx, headY + 0.03, -hl - 0.008] },
            { geo: new THREE.BoxGeometry(0.24, 0.02, 0.055), pos: [hx, headY - 0.04, -hl - 0.014] },
          );
        } else if (dp.headlights === 'stacked_blade' || dp.headlights === 'viper_fang') {
          headlightParts.push(
            { geo: new THREE.BoxGeometry(0.34, 0.038, 0.07), pos: [hx, headY + 0.012, -hl - 0.012], rot: [0, 0, s * 0.16] },
            { geo: new THREE.BoxGeometry(0.22, 0.026, 0.065), pos: [hx + s * 0.05, headY - 0.035, -hl - 0.014], rot: [0, 0, s * -0.14] },
          );
        } else {
          const projGeo = new THREE.CylinderGeometry(0.034, 0.038, 0.05, 10);
          projGeo.rotateX(Math.PI / 2);
          headlightParts.push(
            { geo: projGeo, pos: [hx - s * 0.075, headY + 0.01, -hl - 0.012] },
            { geo: projGeo.clone(), pos: [hx + s * 0.075, headY + 0.01, -hl - 0.012] },
            { geo: new THREE.BoxGeometry(0.36, 0.022, 0.06), pos: [hx, headY - 0.044, -hl - 0.015] },
            { geo: new THREE.BoxGeometry(0.28, 0.014, 0.055), pos: [hx - s * 0.03, headY + 0.05, -hl - 0.014] },
          );
          chromeParts.push(
            { geo: new THREE.TorusGeometry(0.042, 0.008, 6, 10), pos: [hx - s * 0.075, headY + 0.01, -hl - 0.01] },
            { geo: new THREE.TorusGeometry(0.042, 0.008, 6, 10), pos: [hx + s * 0.075, headY + 0.01, -hl - 0.01] },
          );
        }
        accentParts.push(
          { geo: new THREE.BoxGeometry(0.045, 0.055, 0.055), pos: [hx + s * 0.165, headY + 0.005, -hl - 0.005] },
        );
      });
    } else {
      headlightParts.push(
        { geo: new THREE.BoxGeometry(0.32, 0.08, 0.08), pos: [-bw * 0.32, headY, -hl - 0.01] },
        { geo: new THREE.BoxGeometry(0.32, 0.08, 0.08), pos: [bw * 0.32, headY, -hl - 0.01] },
      );
    }

    // Extra Quad Rally Fog Lamps
    if ((dp.headlights === 'quad_rally' || (isSedan && !isPolice)) && !isNpcTraffic) {
      headlightParts.push(
        { geo: new THREE.BoxGeometry(0.14, 0.10, 0.08), pos: [-bw * 0.18, clearance + 0.20, -hl - 0.02] },
        { geo: new THREE.BoxGeometry(0.14, 0.10, 0.08), pos: [bw * 0.18, clearance + 0.20, -hl - 0.02] },
      );
    }

    if (!isNpcTraffic && dp.taillights === 'quad_afterburner') {
      [-bw * 0.36, -bw * 0.22, bw * 0.22, bw * 0.36].forEach((tx) => {
        taillightParts.push({ geo: new THREE.TorusGeometry(0.052, 0.017, 6, 14), pos: [tx, tailLampY, hl + 0.016] });
      });
    } else if (!isNpcTraffic && dp.taillights === 'tri_bar_pony') {
      [-1, 1].forEach((s) => {
        [0.24, 0.32, 0.40].forEach((latFrac) => {
          taillightParts.push({
            geo: new THREE.BoxGeometry(0.052, 0.125, 0.065),
            pos: [s * bw * latFrac, tailLampY, hl + 0.012],
          });
        });
      });
    } else if (!isNpcTraffic && dp.taillights === 'rx7_oval_bar') {
      [-bw * 0.35, -bw * 0.22, bw * 0.22, bw * 0.35].forEach((tx) => {
        taillightParts.push({ geo: new THREE.BoxGeometry(0.11, 0.075, 0.068), pos: [tx, tailLampY + 0.008, hl + 0.012] });
      });
      taillightParts.push({ geo: new THREE.BoxGeometry(bw * 0.86, 0.022, 0.06), pos: [0, tailLampY - 0.04, hl + 0.012] });
    } else if (!isNpcTraffic && dp.taillights === 'y_exotic_tail') {
      [-1, 1].forEach((s) => {
        taillightParts.push(
          { geo: new THREE.BoxGeometry(0.28, 0.028, 0.065), pos: [s * bw * 0.32, tailLampY + 0.01, hl + 0.014], rot: [0, 0, s * -0.22] },
          { geo: new THREE.BoxGeometry(0.16, 0.026, 0.065), pos: [s * bw * 0.25, tailLampY - 0.028, hl + 0.014], rot: [0, 0, s * 0.32] },
        );
      });
    } else if (!isNpcTraffic && dp.taillights === 'hatch_c_lamp') {
      [-1, 1].forEach((s) => {
        taillightParts.push(
          { geo: new THREE.BoxGeometry(0.26, 0.036, 0.065), pos: [s * bw * 0.33, tailLampY + 0.038, hl + 0.012] },
          { geo: new THREE.BoxGeometry(0.26, 0.036, 0.065), pos: [s * bw * 0.33, tailLampY - 0.036, hl + 0.012] },
          { geo: new THREE.BoxGeometry(0.055, 0.11, 0.065), pos: [s * bw * 0.42, tailLampY, hl + 0.012] },
        );
      });
    } else if (!isNpcTraffic && dp.taillights === 'dtm_l_hook') {
      [-1, 1].forEach((s) => {
        taillightParts.push(
          { geo: new THREE.BoxGeometry(0.36, 0.036, 0.065), pos: [s * bw * 0.30, tailLampY - 0.02, hl + 0.012] },
          { geo: new THREE.BoxGeometry(0.14, 0.075, 0.065), pos: [s * bw * 0.39, tailLampY + 0.02, hl + 0.012] },
        );
      });
    } else if (!isNpcTraffic && dp.taillights === 'viper_full_strip') {
      taillightParts.push(
        { geo: new THREE.BoxGeometry(bw * 0.88, 0.038, 0.068), pos: [0, tailLampY + 0.008, hl + 0.014] },
        { geo: new THREE.BoxGeometry(bw * 0.72, 0.024, 0.062), pos: [0, clearance + tailH + 0.015, hl - 0.18] },
      );
    } else {
      taillightParts.push(
        { geo: new THREE.BoxGeometry(0.38, 0.058, 0.07), pos: [-bw * 0.30, tailLampY + 0.018, hl + 0.01] },
        { geo: new THREE.BoxGeometry(0.38, 0.058, 0.07), pos: [bw * 0.30, tailLampY + 0.018, hl + 0.01] },
      );
      if (!isNpcTraffic) {
        taillightParts.push(
          { geo: new THREE.BoxGeometry(bw * 0.84, 0.02, 0.06), pos: [0, tailLampY - 0.042, hl + 0.012] },
          { geo: new THREE.BoxGeometry(bw * 0.26, 0.022, 0.05), pos: [0, clearance + tailH + 0.015, hl - 0.18] },
        );
      }
    }

    reverseParts.push(
      { geo: new THREE.BoxGeometry(0.13, 0.055, 0.06), pos: [-bw * 0.14, tailLampY - 0.01, hl + 0.01] },
      { geo: new THREE.BoxGeometry(0.13, 0.055, 0.06), pos: [bw * 0.14, tailLampY - 0.01, hl + 0.01] },
    );

    if (!isNpcTraffic) {
      const plateMat = track(
        new THREE.MeshStandardMaterial({
          color: isBossCar ? '#F59E0B' : '#E2E8F0',
          emissive: new THREE.Color(isBossCar ? '#78350F' : '#1E293B'),
          emissiveIntensity: 0.5,
          roughness: 0.3,
        }),
      );
      const plate = new THREE.Mesh(track(new THREE.BoxGeometry(0.36, 0.11, 0.03)), plateMat);
      if (rearBumperGroup) {
        plate.position.set(0, clearance + tailH * 0.34 - (clearance + 0.12), hl + 0.01 - (hl - 0.12));
        rearBumperGroup.add(plate);
      } else {
        plate.position.set(0, clearance + tailH * 0.34, hl + 0.01);
        bodyGroup.add(plate);
      }
    }

    // 7. Custom / Class Spoilers & Wings inside Hinged Detachable spoilerGroup
    if (!isPolice && !isNpcTraffic && spoilerStyle !== 'none') {
      const deckY = clearance + tailH;
      const wingPivotZ = isHatch ? cabEndZ + 0.08 : hl - 0.16;
      const wingPivotY = isHatch ? roofY : deckY;
      spoilerGroup = new THREE.Group();
      spoilerGroup.position.set(0, wingPivotY, wingPivotZ);
      bodyGroup.add(spoilerGroup);

      const resolvedWing =
        spoilerStyle === 'auto'
          ? isBossCar || upgradeStage.hasProAero
            ? 'gt_wing'
            : dp.hoopWing
              ? 'hoop_wing'
              : isMuscle
                ? 'ducktail'
                : isHatch
                  ? 'hatch_roof'
                  : 'sport'
          : spoilerStyle;

      if (resolvedWing === 'hoop_wing') {
        const hoopH = 0.26;
        const archTop = new THREE.Mesh(
          track(makeChamferCube(bw * 0.94, 0.052, 0.26, 0.015, false)),
          solidPaintMat,
        );
        archTop.position.set(0, hoopH, 0.02);
        const legGeo = track(makeChamferCube(0.075, hoopH + 0.04, 0.26, 0.014, false));
        [-1, 1].forEach((s) => {
          const leg = new THREE.Mesh(legGeo, solidPaintMat);
          leg.position.set(s * bw * 0.44, hoopH * 0.5, 0.02);
          leg.rotation.z = s * 0.14;
          spoilerGroup!.add(leg);
        });
        spoilerGroup.add(archTop);
      } else if (resolvedWing === 'chassis_mount') {
        const wingH = 0.44;
        const mainWing = new THREE.Mesh(
          track(makeChamferCube(bw * 1.12, 0.048, 0.36, 0.01, false)),
          carbonMat,
        );
        mainWing.position.set(0, wingH, 0.06);
        mainWing.rotation.x = 0.14;
        const swanStrutGeo = track(new THREE.BoxGeometry(0.036, wingH + 0.28, 0.16));
        const endplateGeo = track(makeChamferCube(0.042, 0.28, 0.44, 0.01, false));
        const accentGeo = track(new THREE.BoxGeometry(bw * 1.06, 0.025, 0.045));
        [-1, 1].forEach((s) => {
          const st = new THREE.Mesh(swanStrutGeo, titaniumMat);
          st.position.set(s * bw * 0.22, wingH * 0.5 - 0.10, 0.08);
          st.rotation.x = -0.18;
          const ep = new THREE.Mesh(endplateGeo, solidPaintMat);
          ep.position.set(s * bw * 0.56, wingH + 0.01, 0.06);
          spoilerGroup!.add(st, ep);
        });
        const gurney = new THREE.Mesh(accentGeo, caliperMat);
        gurney.position.set(0, wingH + 0.035, 0.23);
        spoilerGroup.add(mainWing, gurney);
      } else if (resolvedWing === 'gt_wing') {
        const wingH = upgradeStage.hasFullApexPack ? 0.35 : 0.32;
        const mainWing = new THREE.Mesh(
          track(makeChamferCube(bw * 1.05, 0.045, 0.32, 0.01, false)),
          carbonMat,
        );
        mainWing.position.set(0, wingH, -0.01);
        mainWing.rotation.x = 0.10;
        const upperFlap = new THREE.Mesh(
          track(makeChamferCube(bw * 0.98, 0.035, 0.18, 0.01, false)),
          carbonMat,
        );
        upperFlap.position.set(0, wingH + 0.08, 0.04);
        upperFlap.rotation.x = 0.16;
        const strutGeo = track(new THREE.BoxGeometry(0.04, wingH + 0.06, 0.18));
        const endplateGeo = track(makeChamferCube(0.042, 0.25, 0.42, 0.01, false));
        const trimGeo =
          upgradeStage.isMaxed || isGtKit
            ? track(new THREE.BoxGeometry(0.048, 0.038, 0.38))
            : null;
        [-1, 1].forEach((s) => {
          const st = new THREE.Mesh(strutGeo, carbonMat);
          st.position.set(s * bw * 0.24, wingH * 0.5, -0.04);
          const ep = new THREE.Mesh(endplateGeo, solidPaintMat);
          ep.position.set(s * bw * 0.525, wingH + 0.025, 0);
          spoilerGroup!.add(st, ep);
          if (trimGeo) {
            const goldTrim = new THREE.Mesh(trimGeo, caliperMat);
            goldTrim.position.set(s * bw * 0.528, wingH + 0.125, 0);
            spoilerGroup!.add(goldTrim);
          }
        });
        if (upgradeStage.isMaxed || isGtKit) {
          const gurneyLip = new THREE.Mesh(
            track(new THREE.BoxGeometry(bw * 0.98, 0.025, 0.045)),
            caliperMat,
          );
          gurneyLip.position.set(0, wingH + 0.108, 0.12);
          spoilerGroup.add(gurneyLip);
        }
        spoilerGroup.add(mainWing, upperFlap);
      } else if (resolvedWing === 'lip') {
        const lipWing = new THREE.Mesh(
          track(makeChamferCube(bw * 0.92, 0.055, 0.14, 0.014, false)),
          carbonMat,
        );
        lipWing.position.set(0, 0.03, 0.05);
        lipWing.rotation.x = -0.18;
        spoilerGroup.add(lipWing);
      } else if (resolvedWing === 'ducktail') {
        const duck = new THREE.Mesh(
          track(makeChamferCube(bw * 0.90, 0.13, 0.21, 0.02, false)),
          solidPaintMat,
        );
        duck.position.set(0, 0.055, 0.03);
        duck.rotation.x = -0.38;
        spoilerGroup.add(duck);
      } else if (resolvedWing === 'hatch_roof') {
        const roofWing = new THREE.Mesh(
          track(makeChamferCube(cabW * 0.98, 0.07, 0.28, 0.015, false)),
          solidPaintMat,
        );
        roofWing.position.set(0, 0.04, 0);
        roofWing.rotation.x = 0.12;
        const sideGeo = track(new THREE.BoxGeometry(0.04, 0.12, 0.26));
        [-1, 1].forEach((s) => {
          const st = new THREE.Mesh(sideGeo, solidPaintMat);
          st.position.set(s * cabW * 0.48, 0.02, 0);
          spoilerGroup!.add(st);
        });
        spoilerGroup.add(roofWing);
      } else {
        const wingH = isGtr || isSedan ? 0.28 : 0.22;
        const blade = new THREE.Mesh(
          track(makeChamferCube(bw * 0.94, 0.045, 0.28, 0.01, false)),
          carbonMat,
        );
        blade.position.set(0, wingH, 0);
        blade.rotation.x = 0.09;
        const strutGeo = track(new THREE.BoxGeometry(0.042, wingH, 0.15));
        const endGeo = track(new THREE.BoxGeometry(0.04, 0.18, 0.34));
        [-1, 1].forEach((s) => {
          const st = new THREE.Mesh(strutGeo, carbonMat);
          st.position.set(s * bw * 0.24, wingH * 0.5, -0.02);
          const ep = new THREE.Mesh(endGeo, solidPaintMat);
          ep.position.set(s * bw * 0.47, wingH, 0);
          spoilerGroup!.add(st, ep);
        });
        spoilerGroup.add(blade);
      }
    }
  }

  // 8. Twin / Quad Polished Chrome or Burnt-Titanium Exhaust Cannons with Dark Soot Bore
  const useQuadExhaust = !isTraffic && !isTrafficTruck && (exhaustStyle === 'quad' || exhaustStyle === 'titanium');
  const exhaustOffsets = useQuadExhaust ? [-0.56, -0.44, 0.44, 0.56] : [-0.38, 0.38];
  const exCenterZ = lowDetail ? hl - 0.05 : hl + 0.03;
  const exLen = lowDetail ? 0.15 : 0.18;
  exhaustOffsets.forEach((ex) => {
    const exGeo = new THREE.CylinderGeometry(0.046, 0.046, exLen, lowDetail ? 8 : 10);
    exGeo.rotateX(Math.PI / 2);
    chromeParts.push({ geo: exGeo, pos: [ex, clearance + 0.09, exCenterZ] });
    if (!isTraffic && !isTrafficTruck && (exhaustStyle === 'titanium' || upgradeStage.hasHighPower)) {
      const tipCollarGeo = track(new THREE.CylinderGeometry(0.052, 0.052, 0.05, 10));
      tipCollarGeo.rotateX(Math.PI / 2);
      const tipCollar = new THREE.Mesh(tipCollarGeo, titaniumMat);
      tipCollar.position.set(ex, clearance + 0.09, hl + 0.105);
      bodyGroup.add(tipCollar);
    }
    if (!lowDetail) {
      const boreGeo = new THREE.CylinderGeometry(0.034, 0.034, 0.025, 8);
      boreGeo.rotateX(Math.PI / 2);
      carbonParts.push({ geo: boreGeo, pos: [ex, clearance + 0.09, hl + 0.12] });
    }
  });
  if ((style === 'muscle' || spec.id === 'vipera_gts') && !lowDetail && !isPolice && !isRhino) {
    [-width * 0.50, width * 0.50].forEach((sx) => {
      const sideEx = new THREE.CylinderGeometry(0.045, 0.045, 0.45, 8);
      sideEx.rotateX(Math.PI / 2);
      chromeParts.push({ geo: sideEx, pos: [sx, clearance + 0.07, 0.32] });
    });
  }

  // Police Bullbar & Detailed Lightbar
  let lightbarRed: THREE.MeshStandardMaterial | undefined;
  let lightbarBlue: THREE.MeshStandardMaterial | undefined;
  let lightbarHaloRed: THREE.Mesh | undefined;
  let lightbarHaloBlue: THREE.Mesh | undefined;
  if (isPolice || isRhino) {
    carbonParts.push(
      {
        geo: new THREE.BoxGeometry(width * (isRhino ? 0.86 : 0.72), isRhino ? 0.34 : 0.22, 0.15),
        pos: [0, clearance + (isRhino ? 0.30 : 0.20), -hl - 0.04],
      },
      { geo: new THREE.BoxGeometry(0.07, 0.34, 0.16), pos: [-width * 0.20, clearance + 0.24, -hl - 0.04] },
      { geo: new THREE.BoxGeometry(0.07, 0.34, 0.16), pos: [width * 0.20, clearance + 0.24, -hl - 0.04] },
      { geo: new THREE.BoxGeometry(width * 0.60, 0.07, 0.22), pos: [0, roofY + 0.045, 0.05] },
    );
    if (!isRhino) {
      // Wraparound headlight brush-bars + dual A-pillar search spotlights + dual trunk radio antennas
      carbonParts.push(
        { geo: new THREE.BoxGeometry(width * 0.88, 0.035, 0.06), pos: [0, clearance + 0.34, -hl - 0.05] },
        { geo: new THREE.BoxGeometry(0.04, 0.18, 0.08), pos: [-width * 0.42, clearance + 0.26, -hl - 0.03] },
        { geo: new THREE.BoxGeometry(0.04, 0.18, 0.08), pos: [width * 0.42, clearance + 0.26, -hl - 0.03] },
        { geo: new THREE.CylinderGeometry(0.01, 0.014, 0.52, 6), pos: [-width * 0.34, clearance + height * 0.58 + 0.24, hl - 0.24] },
        { geo: new THREE.CylinderGeometry(0.01, 0.014, 0.52, 6), pos: [width * 0.34, clearance + height * 0.58 + 0.24, hl - 0.24] },
      );
      headlightParts.push(
        { geo: new THREE.SphereGeometry(0.058, 8, 6), pos: [-width * 0.43, clearance + height * 0.58, -hl * 0.32] },
        { geo: new THREE.SphereGeometry(0.058, 8, 6), pos: [width * 0.43, clearance + height * 0.58, -hl * 0.32] },
      );
    }

    lightbarRed = track(
      new THREE.MeshStandardMaterial({
        color: '#EF4444',
        emissive: new THREE.Color('#EF4444'),
        emissiveIntensity: 4.2,
      }),
    );
    lightbarBlue = track(
      new THREE.MeshStandardMaterial({
        color: '#3B82F6',
        emissive: new THREE.Color('#3B82F6'),
        emissiveIntensity: 4.2,
      }),
    );

    const podGeo = track(new THREE.BoxGeometry(width * 0.25, 0.09, 0.19));
    const podL = new THREE.Mesh(podGeo, lightbarRed);
    podL.position.set(-width * 0.16, roofY + 0.095, 0.05);
    const podR = new THREE.Mesh(podGeo, lightbarBlue);
    podR.position.set(width * 0.16, roofY + 0.095, 0.05);
    const centerLed = new THREE.Mesh(track(new THREE.BoxGeometry(width * 0.09, 0.075, 0.18)), headlightMat);
    centerLed.position.set(0, roofY + 0.095, 0.05);
    bodyGroup.add(podL, podR, centerLed);

    const haloGeo = track(new THREE.PlaneGeometry(1.75, 1.35));
    const redGlowTex = getSharedLightGlowTexture('rgba(239, 68, 68, 0.92)');
    const blueGlowTex = getSharedLightGlowTexture('rgba(59, 130, 246, 0.92)');
    const redHaloMat = track(
      new THREE.MeshBasicMaterial({
        map: redGlowTex,
        transparent: true,
        opacity: 0.78,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    const blueHaloMat = track(
      new THREE.MeshBasicMaterial({
        map: blueGlowTex,
        transparent: true,
        opacity: 0.78,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    lightbarHaloRed = new THREE.Mesh(haloGeo, redHaloMat);
    lightbarHaloRed.position.set(-width * 0.18, roofY + 0.16, 0.05);
    lightbarHaloBlue = new THREE.Mesh(haloGeo, blueHaloMat);
    lightbarHaloBlue.position.set(width * 0.18, roofY + 0.16, 0.05);
    bodyGroup.add(lightbarHaloRed, lightbarHaloBlue);
  }

  // Merge all static material groups for ultra-fast GPU rendering
  if (paintParts.length > 0) {
    const mergedPaint = track(bakeAndMerge(paintParts));
    applyPlanarCarUVs(mergedPaint, width, length);
    const bodyMesh = new THREE.Mesh(mergedPaint, paintMat);
    bodyMesh.castShadow = !lowDetail;
    bodyMesh.receiveShadow = true;
    bodyGroup.add(bodyMesh);
  }
  if (solidPaintParts.length > 0) {
    const m = new THREE.Mesh(track(bakeAndMerge(solidPaintParts)), solidPaintMat);
    m.castShadow = !lowDetail;
    bodyGroup.add(m);
  }
  if (carbonParts.length > 0) {
    const m = new THREE.Mesh(track(bakeAndMerge(carbonParts)), carbonMat);
    m.castShadow = !lowDetail;
    bodyGroup.add(m);
  }
  if (glassParts.length > 0) {
    bodyGroup.add(new THREE.Mesh(track(bakeAndMerge(glassParts)), glassMat));
  }
  if (headlightParts.length > 0) {
    bodyGroup.add(new THREE.Mesh(track(bakeAndMerge(headlightParts)), headlightMat));
  }
  if (taillightParts.length > 0) {
    bodyGroup.add(new THREE.Mesh(track(bakeAndMerge(taillightParts)), brakeLightMat));
  }
  if (reverseParts.length > 0) {
    bodyGroup.add(new THREE.Mesh(track(bakeAndMerge(reverseParts)), reverseLightMat));
  }
  if (chromeParts.length > 0) {
    bodyGroup.add(new THREE.Mesh(track(bakeAndMerge(chromeParts)), chromeMat));
  }
  if (accentParts.length > 0) {
    bodyGroup.add(new THREE.Mesh(track(bakeAndMerge(accentParts)), caliperMat));
  }

  // Dynamic Multi-Layered NOS Plasma Flames, Cores, Exhaust Halos & Backfire Cones
  const nosFlames: THREE.Mesh[] = [];
  const nosCores: THREE.Mesh[] = [];
  const nosHalos: THREE.Mesh[] = [];
  const backfireFlames: THREE.Mesh[] = [];
  const brakeGlows: THREE.Mesh[] = [];
  if (!isTraffic && !isTrafficTruck) {
    const flameGeo = track(new THREE.ConeGeometry(0.145, 1.85, 10));
    flameGeo.rotateX(Math.PI / 2);
    flameGeo.translate(0, 0, 0.86);
    const flameMat = track(
      new THREE.MeshBasicMaterial({
        color: '#0EA5E9',
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );

    const coreGeo = track(new THREE.ConeGeometry(0.075, 1.15, 8));
    coreGeo.rotateX(Math.PI / 2);
    coreGeo.translate(0, 0, 0.54);
    const coreMat = track(
      new THREE.MeshBasicMaterial({
        color: '#E0F2FE',
        transparent: true,
        opacity: 0.98,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );

    const nosHaloTex = getSharedLightGlowTexture('rgba(56, 189, 248, 0.92)');
    const nosHaloGeo = track(new THREE.PlaneGeometry(1.15, 0.9));
    const nosHaloMat = track(
      new THREE.MeshBasicMaterial({
        map: nosHaloTex,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );

    const backfireGeo = track(new THREE.ConeGeometry(0.085, 0.72, 7));
    backfireGeo.rotateX(Math.PI / 2);
    backfireGeo.translate(0, 0, 0.34);
    const backfireMat = track(
      new THREE.MeshBasicMaterial({
        color: '#FB923C',
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );

    const flameScaleBoost = upgradeStage.hasTwinNos ? 1.18 : 1.0;
    const flameOffsets = useQuadExhaust ? [-0.56, -0.44, 0.44, 0.56] : [-0.38, 0.38];
    flameOffsets.forEach((ex) => {
      const flame = new THREE.Mesh(flameGeo, flameMat);
      flame.position.set(ex, clearance + 0.09, hl + 0.125);
      flame.scale.setScalar(flameScaleBoost);
      flame.visible = false;
      const core = new THREE.Mesh(coreGeo, coreMat);
      core.position.set(ex, clearance + 0.09, hl + 0.125);
      core.scale.setScalar(flameScaleBoost);
      core.visible = false;
      const halo = new THREE.Mesh(nosHaloGeo, nosHaloMat);
      halo.position.set(ex, clearance + 0.12, hl + 0.19);
      halo.visible = false;
      bodyGroup.add(flame, core, halo);
      nosFlames.push(flame);
      nosCores.push(core);
      nosHalos.push(halo);

      const bf = new THREE.Mesh(backfireGeo, backfireMat);
      bf.position.set(ex, clearance + 0.09, hl + 0.13);
      bf.visible = false;
      bodyGroup.add(bf);
      backfireFlames.push(bf);
    });

    const glowTex = getSharedLightGlowTexture('rgba(239, 68, 68, 0.85)');
    const glowGeo = track(new THREE.PlaneGeometry(0.92, 0.6));
    const glowMat = track(
      new THREE.MeshBasicMaterial({
        map: glowTex,
        transparent: true,
        opacity: 0.25,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    const bgY = clearance + height * 0.42;
    [-width * 0.3, width * 0.3].forEach((bx) => {
      const bg = new THREE.Mesh(glowGeo, glowMat);
      bg.position.set(bx, bgY, hl + 0.08);
      bodyGroup.add(bg);
      brakeGlows.push(bg);
    });
  }

  // Four Independent Wheel Hubs (Suspension Travel -> Steer Yaw -> Camber Pivot -> Wheel Spinner)
  const wheelWidth = isRhino ? 0.34 : isGtKit || upgradeStage.hasFullApexPack ? 0.31 : isWide ? 0.29 : 0.27;
  const trackHalfX =
    width * (isGtKit ? 0.49 : isWide || upgradeStage.hasProAero ? 0.48 : 0.45);
  const wheelFrontLeft = new THREE.Group();
  const wheelFrontRight = new THREE.Group();
  const wheelSpinners: THREE.Group[] = [];
  const wheelHubList: THREE.Group[] = [];
  const wheelCamberList: THREE.Group[] = [];

  const wheelDefs = [
    { x: -trackHalfX, z: frontAxleZ, isFront: true, isLeft: true },
    { x: trackHalfX, z: frontAxleZ, isFront: true, isLeft: false },
    { x: -trackHalfX, z: rearAxleZ, isFront: false, isLeft: true },
    { x: trackHalfX, z: rearAxleZ, isFront: false, isLeft: false },
  ];

  wheelDefs.forEach((wd) => {
    const built = buildWheelGroup(
      wheelRadius,
      wheelWidth,
      rimMat,
      tireMat,
      wd.isFront ? frontRotorMat : rearRotorMat,
      caliperMat,
      wd.isLeft,
      lowDetail,
      Boolean(isRhino),
      track,
      upgradeStage.tiresLvl >= 5,
      rimDesign,
    );
    const hub = new THREE.Group();
    const camberEdgeDrop = Math.sin(baseCamberRad) * (wheelWidth * 0.42);
    hub.position.set(wd.x, wheelRadius - camberEdgeDrop - 0.004, wd.z);
    built.pivot.position.set(0, 0, 0);
    // Negative camber tilts tire tops INWARD toward chassis: left (-X) rotates negative Z, right (+X) rotates positive Z
    built.pivot.rotation.z = wd.isLeft ? -baseCamberRad : baseCamberRad;
    if (wd.isFront && wd.isLeft) {
      wheelFrontLeft.add(built.pivot);
      hub.add(wheelFrontLeft);
    } else if (wd.isFront && !wd.isLeft) {
      wheelFrontRight.add(built.pivot);
      hub.add(wheelFrontRight);
    } else {
      hub.add(built.pivot);
    }
    root.add(hub);
    wheelHubList.push(hub);
    wheelCamberList.push(built.pivot);
    wheelSpinners.push(built.spinner);
  });

  const wheelHubs = wheelHubList as [THREE.Group, THREE.Group, THREE.Group, THREE.Group];
  const wheelCamberPivots = wheelCamberList as [THREE.Group, THREE.Group, THREE.Group, THREE.Group];

  return {
    root,
    bodyGroup,
    hoodGroup,
    frontBumperGroup,
    rearBumperGroup,
    spoilerGroup,
    ramBarGroup,
    paintHex,
    bodyMaterials: [paintMat, solidPaintMat],
    rimMaterials: [rimMat],
    headlightMat,
    headlightBeamMat,
    brakeLightMat,
    reverseLightMat,
    rotorGlowMats: lowDetail ? [] : [frontRotorMat, rearRotorMat],
    brakeGlows,
    nosFlames,
    nosCores,
    nosHalos,
    backfireFlames,
    wheelFrontLeft,
    wheelFrontRight,
    wheelHubs,
    wheelCamberPivots,
    wheelBaseRadius: wheelRadius,
    baseCamberRad,
    wheelSpinners,
    underglowMat,
    lightbarRed,
    lightbarBlue,
    lightbarHaloRed,
    lightbarHaloBlue,
    isMaxStage: upgradeStage.isMaxed,
    upgradeStageAvg: upgradeStage.avgLevel,
    dispose: () => disposables.forEach((d) => d.dispose()),
  };
}

/**
 * Zero-allocation visual chassis deformation & detachable part visibility updater.
 */
export function applyCarVisualDamage(
  visual: CarVisualHandles,
  frontDmg: number,
  rearDmg: number,
  sideDmg: number,
  detachedHood: boolean,
  detachedFrontBumper: boolean,
  detachedRearBumper: boolean,
  detachedSpoiler: boolean,
  wrecked = false,
): void {
  if (visual.bodyMaterials.length > 0) {
    const mat = visual.bodyMaterials[0] as THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial;
    if (mat && mat.color) {
      mat.color.set(wrecked ? '#22262E' : visual.paintHex);
    }
  }
  // Preserve crisp chassis silhouette under moderate race contact; only subtle compression after heavy wrecks (>60%)
  const totalDmg = frontDmg * 0.45 + rearDmg * 0.3 + sideDmg * 0.25;
  if (totalDmg > 0.62) {
    const heavy = (totalDmg - 0.62) / 0.38;
    const zComp = 1 - Math.min(0.028, heavy * 0.025);
    const xComp = 1 - Math.min(0.02, heavy * 0.018);
    visual.bodyGroup.scale.set(xComp, 1, zComp);
  } else {
    visual.bodyGroup.scale.set(1, 1, 1);
  }

  const fVis = Math.max(0, frontDmg - 0.18);
  const rVis = Math.max(0, rearDmg - 0.18);
  const sVis = Math.max(0, sideDmg - 0.24);

  if (visual.hoodGroup) {
    visual.hoodGroup.visible = !detachedHood;
    if (!detachedHood) {
      visual.hoodGroup.rotation.x = Math.min(0.11, fVis * 0.12);
      visual.hoodGroup.rotation.z = sVis * 0.015;
    }
  }
  if (visual.frontBumperGroup) {
    visual.frontBumperGroup.visible = !detachedFrontBumper;
    if (!detachedFrontBumper) {
      visual.frontBumperGroup.rotation.x = -Math.min(0.10, fVis * 0.11);
      visual.frontBumperGroup.rotation.z = sVis * 0.032;
      const baseZ = (visual.frontBumperGroup.userData.baseZ as number | undefined) ?? 0;
      visual.frontBumperGroup.position.z = baseZ + fVis * 0.04;
    }
  }
  if (visual.rearBumperGroup) {
    visual.rearBumperGroup.visible = !detachedRearBumper;
    if (!detachedRearBumper) {
      visual.rearBumperGroup.rotation.x = Math.min(0.10, rVis * 0.11);
      visual.rearBumperGroup.rotation.z = -sVis * 0.03;
    }
  }
  if (visual.spoilerGroup) {
    visual.spoilerGroup.visible = !detachedSpoiler;
    if (!detachedSpoiler) {
      visual.spoilerGroup.rotation.z = sVis * 0.045 + rVis * 0.025;
      visual.spoilerGroup.rotation.x = -Math.min(0.07, rVis * 0.07);
    }
  }
}
