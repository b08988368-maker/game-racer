import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { musicEngine } from '../audio/musicEngine';
import { soundEngine } from '../audio/soundEngine';
import {
  AdaptiveAiRecord,
  AiSettings,
  clampSkillForDifficulty,
  computeRaceProgressNormalized,
  DEFAULT_AI_SETTINGS,
  loadAdaptiveAiState,
  recordRaceAndAdjustAdaptiveSkill,
  REWIND_RACE_MAX_USES,
  REWIND_SAMPLE_HZ,
  stepPlayerPerformanceScore,
} from '../config/aiConfig';
import {
  AIR_GRAVITY_MPS2,
  computeGearboxDriveState,
  CONTINUOUS_STEP_DISTANCE_M,
  FIXED_PHYSICS_DT,
  HANDLING_PRESETS,
  mapUnifiedDrivingIntent,
  MAX_FRAME_DELTA_SEC,
  MAX_PHYSICS_SUBSTEPS,
  SURFACE_MODIFIERS,
} from '../config/physicsConfig';
import {
  CHOPPER_SWEEP_LOCK_WINDOW_SEC,
  CHOPPER_SWEEP_PERIOD_SEC,
  EMP_JAMMER_CHOPPER_BLIND_SEC,
  EMP_JAMMER_EVADE_BOOST_PCT,
  EMP_JAMMER_LOS_CLOAK_SEC,
  EMP_JAMMER_PASSIVE_REGEN_PER_SEC,
  EMP_JAMMER_RADIUS_M,
  EMP_JAMMER_STUN_SEC,
  HEAT_POLICE_SPECS,
  HEAVY_CRASH_DAMAGE_THRESHOLD_KMH,
  MAX_ACTIVE_POLICE_UNITS,
  POLICE_COOLDOWN_BAY_EVADE_RATE,
  POLICE_COOLDOWN_EVADE_BASE_RATE,
  POLICE_DESPAWN_DIST_M,
  POLICE_LOS_BREAK_GRACE_SEC,
  POLICE_PURSUIT_BREAKER_RADIUS_M,
  POLICE_SPAWN_AHEAD_MAX_SAMPLES,
  POLICE_SPAWN_AHEAD_MIN_SAMPLES,
  RAM_BAR_FRONT_DAMAGE_ABSORB,
  RAM_BAR_SPEED_RETENTION,
  RAM_BAR_TAKEDOWN_MULT,
  TAKEDOWN_CAM_DURATION_SEC,
  TAKEDOWN_CAM_TIMESCALE,
} from '../config/policeConfig';
import {
  CAMERA_MODE_SPECS,
  FpsMode,
  getDefaultControlBindings,
  getNextCameraMode,
  GRAPHICS_QUALITY_PRESETS,
  normalizeCameraMode,
} from '../config/settingsConfig';
import {
  createFramePacerState,
  FramePacerState,
  getAdaptivePerfThresholdMs,
  getPhysicsFrameBudget,
  resetFramePacer,
  stepFramePacer,
} from './framePacing';
import {
  ActiveWeatherState,
  evaluateWeatherAndTime,
  formatClockAndPhase,
  getInitialTimePhaseForEnv,
  WeatherMode,
  WeatherSnapshot,
} from '../config/weatherConfig';
import { BLACKLIST_RIVALS, CARS, computeEffectiveStats, getDefaultCarConfig, TRACKS } from '../data/gameData';
import {
  AiDebugEntry,
  AssistSettings,
  BlacklistRival,
  CameraMode,
  CarSpec,
  CinematicPhase,
  ControlBindings,
  DevTelemetryData,
  DifficultyOverride,
  EnvironmentId,
  GarageCameraPreset,
  GarageCarConfig,
  GarageDynoTelemetry,
  GarageLightingMood,
  GraphicsQuality,
  HandlingMode,
  MinimapBlip,
  MissionChecklistItem,
  MissionDefinition,
  OpponentHudEntry,
  OpponentHudStatus,
  PhysicsTuningParams,
  PursuitState,
  RaceMode,
  RaceResult,
  RaceTelemetry,
  TrackDifficulty,
  TrackId,
} from '../types/game';
import {
  AiBrainState,
  AiRaceContext,
  createAiBrainState,
  resetAiBrainState,
  stepAiRacerPhysics,
} from './aiDriver';
import { applyCarVisualDamage, buildCarMesh, CarVisualHandles } from './carBuilder';
import {
  applyImpactToDamageState,
  applyTyreSpikeOrLandingDamage,
  computeDamagePhysicsModifiers,
  computeDamageSummaryPercent,
  copyVehicleDamageState,
  createVehicleDamageState,
  getPrimaryDamageWarning,
  repairDamageGradually,
  resetVehicleDamageState,
  stepDamageThermalAndEffects,
  VehicleDamageState,
} from './damageModel';
import {
  createDriftChainState,
  DriftChainState,
  getDriftTimeLimitMs,
  getQuickDriftTargetScore,
  resolveDriftStyleRank,
  shredDriftChain,
  stepDriftChain,
} from './driftScoring';
import { MAX_TRAIL_EMITTERS, NitrousTrailRenderer, TrailBoostMode } from './nitrousTrail';
import { computeOutroDirective } from './outroDirector';
import {
  buildGhostCarMesh,
  exportGhostShareCode,
  GhostPlaybackCursor,
  GhostRunData,
  GhostSessionRecorder,
  loadBestGhost,
  RewindRingBuffer,
  saveBestGhostIfFaster,
} from './ghostAndRewind';
import { createContactShadowTexture } from './textures';
import { buildGarageShowroom, buildTrack, BuiltTrack, getStartingGridSlotPose } from './trackBuilder';
import {
  computeAirGravityScale,
  computeEffectiveCopTargetSpeedKmh,
  computeEscalatedHeatLevel,
  computeRaceRewards,
  computeRedlineShiftZone,
  createMenuDynoState,
  createOvertakeTrackerState,
  createSectorSplitState,
  createSlipstreamSlingshotState,
  createStyleComboState,
  evaluateCountdownLaunch,
  evaluateEmpJammerPulse,
  evaluateNosIgnitionSurge,
  evaluatePatrolPursuitTrigger,
  generateTrafficSpawnSlots,
  getDifficultyChallengeRules,
  isSampleInsideBarrierCutout,
  MenuDynoState,
  OvertakeTrackerState,
  POLICE_PATROL_DETECT_RADIUS_M,
  POLICE_PATROL_EASY_SPEED_TRIGGER_KMH,
  POLICE_PATROL_SPEED_TRIGGER_KMH,
  RearThreatCandidate,
  resolveCarEngineProfile,
  resolveVehicleRampInteraction,
  SectorSplitState,
  selectNearestRearThreat,
  SlipstreamSlingshotState,
  stepHitstopTimer,
  stepMenuDynoRun,
  stepOvertakeTracker,
  stepSectorSplit,
  stepSlipstreamSlingshot,
  stepStyleComboState,
  StyleComboEventType,
  StyleComboState,
} from './gameplayUpgrades';
import {
  createVehicleDynamicsState,
  stepVehiclePhysics,
  syncWheelTelemetry,
  VehicleDynamicsState,
  VehicleStepInput,
  VehicleStepOutput,
} from './vehiclePhysics';

interface RacerEntity {
  id: string;
  name: string;
  isPlayer: boolean;
  spec: CarSpec;
  visual: CarVisualHandles;
  spawnSlot: number;
  spawnIdx: number;
  spawnLane: number;
  brain?: AiBrainState;
  pos: THREE.Vector3;
  prevPos: THREE.Vector3;
  heading: number;
  prevHeading: number;
  slopePitch: number;
  prevSlopePitch: number;
  bankRoll: number;
  prevBankRoll: number;
  slopeTangentX: number;
  slopeTangentZ: number;
  forwardSpeed: number;
  lateralSpeed: number;
  steerAngle: number;
  pitch: number;
  prevPitch: number;
  roll: number;
  prevRoll: number;
  airHeight: number;
  prevAirHeight: number;
  verticalVel: number;
  lastLandingVelMps: number;
  airTimeTotal: number;
  shuntCooldown: number;
  copSlowdownTimer: number;
  activeShortcutId: number | null;
  reachedShortcutCore: boolean;
  shortcutPassCooldown: number;
  trackIdx: number;
  progress: number;
  lap: number;
  totalProgress: number;
  laneTarget: number;
  aiSkill: number;
  finished: boolean;
  knockedOut: boolean;
  busted: boolean;
  bustProgress: number;
  finishTimeMs: number;
  currentLapStartMs: number;
  lapTimesMs: number[];
  speedTrapTotalKmh: number;
  speedTrapHits: number;
  trapCooldowns: number[];
  frontDamage: number;
  rearDamage: number;
  sideDamage: number;
  alignmentSign: number;
  detachedHood: boolean;
  detachedFrontBumper: boolean;
  detachedRearBumper: boolean;
  detachedSpoiler: boolean;
  damageState: VehicleDamageState;
}

interface CopEntity {
  id: number;
  targetId: string;
  visual: CarVisualHandles;
  pos: THREE.Vector3;
  prevPos: THREE.Vector3;
  vx: number;
  vz: number;
  heading: number;
  prevHeading: number;
  speed: number;
  massKg: number;
  hitStunTimer: number;
  trackIdx: number;
  wrecked: boolean;
  wreckTimer: number;
  isRoadblock: boolean;
  roadblockBreached?: boolean;
  isRhino: boolean;
  isHeadOn?: boolean;
  patrolling?: boolean;
  aiHitCooldown?: number;
  flashPhase: number;
  slopePitch: number;
  prevSlopePitch: number;
  bankAngle: number;
  prevBankAngle: number;
  slopeTangentX: number;
  slopeTangentZ: number;
  airHeight: number;
  verticalVel: number;
}

interface SpikeStripEntity {
  pos: THREE.Vector3;
  mesh: THREE.Mesh;
  hit: boolean;
  trackIdx: number;
}

interface RoadblockFlareEntity {
  pos: THREE.Vector3;
  mesh: THREE.Mesh;
  trackIdx: number;
}

interface TrafficEntity {
  id: number;
  visual: CarVisualHandles;
  pos: THREE.Vector3;
  prevPos: THREE.Vector3;
  heading: number;
  prevHeading: number;
  speed: number;
  cruiseSpeed: number;
  trackIdx: number;
  laneOffset: number;
  isTruck: boolean;
  isOncoming: boolean;
  knockLatVel: number;
  nearMissCooldown: number;
  hitCooldown: number;
  slopePitch: number;
  prevSlopePitch: number;
  bankAngle: number;
  prevBankAngle: number;
  slopeTangentX: number;
  slopeTangentZ: number;
  airHeight: number;
  verticalVel: number;
}

interface Particle {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  age: number;
  maxAge: number;
  size: number;
  color: THREE.Color;
}

interface SpeedStreak {
  active: boolean;
  pos: THREE.Vector3;
  heading: number;
  age: number;
  maxAge: number;
}

export interface RaceStartParams {
  mode: RaceMode;
  trackId: TrackId;
  environment?: EnvironmentId;
  patrolsEnabled?: boolean;
  difficultyOverride?: DifficultyOverride;
  playerSpec: CarSpec;
  playerConfig: GarageCarConfig;
  rival?: BlacklistRival;
  mission?: MissionDefinition;
}

export interface RacingEngineCallbacks {
  onTelemetry: (t: RaceTelemetry) => void;
  onRaceComplete: (result: RaceResult) => void;
  onToggleTuning?: () => void;
  onToggleTelemetry?: () => void;
  onToggleAiDebug?: () => void;
  onToggleGhost?: (enabled: boolean) => void;
  onGhostSaved?: (isNewRecord: boolean, data: GhostRunData | null) => void;
  onPauseRequest?: () => void;
  onAutoPause?: () => void;
  onGamepadChange?: (connected: boolean, id: string | null) => void;
  onGarageDyno?: (telemetry: GarageDynoTelemetry) => void;
  onCameraModeChange?: (mode: CameraMode) => void;
}

const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _interpPos = new THREE.Vector3();
const _dummy = new THREE.Object3D();
const _color = new THREE.Color();
const _fogHaze = new THREE.Color('#AEC0CC');
const ROAD_SURFACE_OFFSET = 0.041;
const _projPose = { pitch: 0, roll: 0 };

function setAlignedObjectRotation(
  obj: THREE.Object3D,
  slopePitch: number,
  bankAngle: number,
  tanX: number,
  tanZ: number,
  heading: number,
) {
  const fwdX = -Math.sin(heading);
  const fwdZ = -Math.cos(heading);
  const rgtX = Math.cos(heading);
  const rgtZ = -Math.sin(heading);
  const trkRightX = -tanZ;
  const trkRightZ = tanX;
  _projPose.pitch = slopePitch * (fwdX * tanX + fwdZ * tanZ) + bankAngle * (fwdX * trkRightX + fwdZ * trkRightZ);
  _projPose.roll = slopePitch * (rgtX * tanX + rgtZ * tanZ) + bankAngle * (rgtX * trkRightX + rgtZ * trkRightZ);
  obj.rotation.set(_projPose.pitch, heading, _projPose.roll, 'YXZ');
}

function lerpAngle(a: number, b: number, t: number): number {
  let diff = b - a;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

function matchesKeyBinding(code: string, primary?: string, secondary?: string): boolean {
  return (Boolean(primary) && code === primary) || (Boolean(secondary) && code === secondary);
}

export class RacingEngine {
  private container: HTMLElement;
  private callbacks: RacingEngineCallbacks;
  private renderer: THREE.WebGLRenderer;
  private composer: EffectComposer | null = null;
  private composerRt: THREE.WebGLRenderTarget | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private bloomEnabled = GRAPHICS_QUALITY_PRESETS.medium.bloomEnabled;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private raceEnvMaps: Record<Exclude<EnvironmentId, 'auto'>, THREE.Texture>;
  private garageEnvMap: THREE.Texture;
  private hemiLight: THREE.HemisphereLight;
  private sunLight: THREE.DirectionalLight;
  private rimLight: THREE.DirectionalLight;
  private garageMainLight: THREE.PointLight;
  private garageRimLight: THREE.PointLight;
  private isSoftwareGl: boolean;
  private maxAnisotropy: number;
  private shadowTexture: THREE.Texture;

  private track: BuiltTrack | null = null;
  private garageShowroom: {
    group: THREE.Group;
    dispose: () => void;
    setMood: (mood: GarageLightingMood) => void;
  } | null = null;
  private garageCar: CarVisualHandles | null = null;
  private skyCanvas: HTMLCanvasElement | null = null;
  private skyCtx: CanvasRenderingContext2D | null = null;
  private skyTex: THREE.CanvasTexture | null = null;
  private skyDomeMesh: THREE.Mesh | null = null;
  private heliGroup: THREE.Group | null = null;
  private heliMainRotor: THREE.Object3D | null = null;
  private heliTailRotor: THREE.Object3D | null = null;
  private heliBeam: THREE.Mesh | null = null;
  private spikeGeo: THREE.BoxGeometry;
  private spikeMat: THREE.MeshStandardMaterial;
  private rainMesh: THREE.InstancedMesh;
  private rainCount = 220;
  private rainDrops: { x: number; y: number; z: number; speed: number }[] = [];

  private mode: 'garage' | 'race' = 'garage';
  private paused = false;
  private disposed = false;

  private framePacer: FramePacerState = createFramePacerState();
  private fpsMode: FpsMode = 60;
  private frameId = 0;
  private garageOrbitAngle = 0.78;
  private garageCamAngle = 0.78;
  private garageDragActive = false;
  private garageLastPointerX = 0;
  private garageCameraPreset: GarageCameraPreset = 'orbit';
  private garageCamDist = 7.35;
  private garageCamHeight = 2.22;
  private garageCamLookY = 0.78;
  private currentGarageSpec: CarSpec | null = null;
  private currentGarageConfig: GarageCarConfig | null = null;
  private garageDynoActive = false;
  private garageDynoGasHeld = false;
  private garageDynoAutoPull = false;
  private garageDynoNosHeld = false;
  private garageDynoState: MenuDynoState | null = null;
  private garageDynoLastEmitMs = 0;
  private garageDynoBackfireTimer = 0;
  private garageDynoWheelAngle = 0;
  private garageLightingMood: GarageLightingMood = 'amber';
  private garageAutoSpin = true;
  private garageHeadlightsOn = true;

  private raceParams: RaceStartParams | null = null;
  private racers: RacerEntity[] = [];
  private cops: CopEntity[] = [];
  private spikeStrips: SpikeStripEntity[] = [];
  private roadblockFlares: RoadblockFlareEntity[] = [];
  private traffic: TrafficEntity[] = [];
  private player: RacerEntity | null = null;
  private cameraMode: CameraMode = 'chase_far';
  private aeLookEnabled = false;
  private lookLeft = false;
  private lookRight = false;
  private lookBack = false;
  private lookYawOffset = 0;
  private camHeading = 0;
  private camPos = new THREE.Vector3(0, 4, 10);
  private camLook = new THREE.Vector3(0, 1, 0);
  private camShake = 0;
  private camDriftSwing = 0;
  private camApexShift = 0;
  private camRollTilt = 0;
  private camDistSmooth = CAMERA_MODE_SPECS.chase_far.baseDist;
  private camHeightSmooth = CAMERA_MODE_SPECS.chase_far.baseHeight;

  private introTimer = 0;
  private introDuration = 2.7;
  private countdownTimer = 3.2;
  private lastCountdownInt = 4;
  private outroActive = false;
  private outroTimer = 0;
  private outroOutcome: 'win' | 'busted' | 'loss' | null = null;
  private raceElapsedMs = 0;
  private currentLapStartMs = 0;
  private bestLapMs = 0;
  private nitrous = 100;
  private speedbreaker = 100;
  private isSpeedbreaker = false;
  private isDrifting = false;
  private driftHoldSec = 0;
  private driftTimeTotalSec = 0;
  private driftChain: DriftChainState = createDriftChainState();
  private airTimeTotalSec = 0;
  private smashablesHit = 0;
  private driftBoostTimer = 0;
  private upshiftKickTimer = 0;
  private isSlipstreaming = false;
  private slingshotState: SlipstreamSlingshotState = createSlipstreamSlingshotState();
  private styleComboState: StyleComboState = createStyleComboState();
  private spikedTimer = 0;
  private playerOnCurb = false;
  private playerNearBarrier = false;
  private currentWallScrape = 0;
  private speedTrapFlashTimer = 0;
  private gridRevRpm = 0.22;
  private steerInputSmooth = 0;
  private lastPlayerGear = 0;
  private backfireTimer = -0.5;
  private tollboothTimeLeftMs = 0;
  private tollboothCheckpoint = 0;
  private tollboothTotal = 8;
  private pursuitState: PursuitState = 'none';
  private heatLevel = 1;
  private evadeProgress = 0;
  private bustProgress = 0;
  private sessionBounty = 0;
  private copsTakedowns = 0;
  private roadblocksBreachedCount = 0;
  private nearMissCount = 0;
  private nearMissCombo = 0;
  private nearMissComboTimer = 0;
  private speedTrapBestKmh = 0;
  private shortcutsTaken = 0;
  private activeEnvironment: Exclude<EnvironmentId, 'auto'> = 'golden_dusk';
  private activeMusicTrackName = 'Metalmania';
  private patrolsEnabled = true;
  private recklessInfractionTimer = 0;
  private highestHeat = 1;
  private nextRoadblockCooldown = 12;
  private copSpawnTimer = 3.2;
  private jammerCharge = 100;
  private jammerCloakTimer = 0;
  private chopperJammedTimer = 0;
  private boostPadTimer = 0;
  private pickupsCollected = 0;
  private baySwapCooldowns: number[] = [];
  private shortcutEscapeCooldown = 0;
  private flareGeo: THREE.CylinderGeometry | null = null;
  private flareMat: THREE.MeshStandardMaterial | null = null;
  private radioDispatch: string | null = null;
  private radioExpiresAt = 0;
  private calloutId = 0;
  private callout: { text: string; tone: 'amber' | 'cyan' | 'red' | 'emerald'; expiresAt: number; id: number } | null = null;
  private lastTelemetryEmit = 0;
  private cachedTrackMeta: (typeof TRACKS)[number] | null = null;

  // U1 Physics, Handling, Tuning, Graphics, Gamepad & Zero-GC Telemetry
  private handlingMode: HandlingMode = 'balanced';
  private assists: AssistSettings = { ...HANDLING_PRESETS.balanced.defaultAssists };
  private tuning: PhysicsTuningParams = { ...HANDLING_PRESETS.balanced.tuning };
  private graphicsQuality: GraphicsQuality = 'medium';
  private lastStreakNosColor: boolean | null = null;
  private controlBindings: ControlBindings = getDefaultControlBindings(false);
  private physicsAccumulator = 0;
  private lastPhysicsMs = 0;
  private lastFrameMs = 16.6;
  private lastSubsteps = 0;
  private vehicleDynamics: VehicleDynamicsState = createVehicleDynamicsState();
  private vehicleStepIn: VehicleStepInput = {
    dt: FIXED_PHYSICS_DT,
    rawDt: FIXED_PHYSICS_DT,
    forwardSpeed: 0,
    lateralSpeed: 0,
    steerAngle: 0,
    rawSteerInput: 0,
    throttleInput: false,
    brakeInput: false,
    handbrakeInput: false,
    throttleAxis: 1,
    brakeAxis: 1,
    nosActive: false,
    driftBoostActive: false,
    drafting: false,
    airborne: false,
    spikedTimer: 0,
    isSpeedbreaker: false,
    baseMaxMs: 65,
    maxForwardMs: 75,
    accelStat: 60,
    handlingStat: 60,
    bodyStyle: 'coupe',
    upcomingTurnSeverity: 0,
    lateralOffset: 0,
    roadHalfWidth: 11,
    inShortcut: false,
    shortcutLateral: 0,
    shortcutHalfWidth: 7,
    environment: 'golden_dusk',
    trackId: 'rockport_loop',
    tuning: this.tuning,
    assists: this.assists,
  };
  private vehicleStepOut: VehicleStepOutput = {
    forwardSpeed: 0,
    lateralSpeed: 0,
    yawRate: 0,
    heaveOffset: 0,
    targetPitch: 0,
    targetRoll: 0,
    wheelspinIntensity: 0,
    surface: 'asphalt',
    absActive: false,
    tcsActive: false,
  };
  private devTelemetryData: DevTelemetryData = {
    fps: 60,
    frameMs: 16.6,
    physicsMs: 0.4,
    drawCalls: 0,
    activeEntities: 0,
    substeps: 1,
    surface: 'asphalt',
    handlingMode: 'balanced',
    wheels: [
      { id: 'FL', slipRatio: 0, slipAngleDeg: 0, loadN: 3500, compression: 0.42, surface: 'asphalt' },
      { id: 'FR', slipRatio: 0, slipAngleDeg: 0, loadN: 3500, compression: 0.42, surface: 'asphalt' },
      { id: 'RL', slipRatio: 0, slipAngleDeg: 0, loadN: 3500, compression: 0.42, surface: 'asphalt' },
      { id: 'RR', slipRatio: 0, slipAngleDeg: 0, loadN: 3500, compression: 0.42, surface: 'asphalt' },
    ],
  };
  private playerHeaveOffset = 0;
  private playerPrevHeaveOffset = 0;
  private playerHeaveSmooth = 0;
  private playerHubDrops: [number, number, number, number] = [0, 0, 0, 0];
  private playerLatLeanSmooth = 0;
  private playerWheelspinIntensity = 0;
  private activeRainCount = 220;

  private gamepadConnected = false;
  private gamepadSteer = 0;
  private touchSteerAxis = 0;
  private gamepadThrottleAxis = 0;
  private gamepadBrakeAxis = 0;
  private gamepadThrottleDown = false;
  private gamepadBrakeDown = false;
  private gamepadHandbrakeDown = false;
  private gamepadNitrousDown = false;
  private gamepadBreakerDown = false;
  private gamepadPrevStart = false;
  private gamepadPrevCam = false;
  private gamepadPrevReset = false;
  private gamepadPrevJammer = false;

  // 60 FPS adaptive tuner & zero-GC scratch
  private currentPixelRatio = 1;
  private perfFrameAccumMs = 0;
  private perfFrameSamples = 0;
  private currentFps = 60;
  private fpsFrameCount = 0;
  private fpsAccumSec = 0;
  private sortedRacersScratch: RacerEntity[] = [];
  private prevActiveRainCount = 220;
  private minimapShortcutsCached: { x: number; z: number }[][] = [];
  private blipsScratch: MinimapBlip[] = [];
  private opponentsScratch: OpponentHudEntry[] = [];

  // U2 Adaptive AI, Dynamic Scaling, AI Debug, 5s Rewind & Ghost System
  private difficultyMode: DifficultyOverride = 'auto';
  private aiSettings: AiSettings = { ...DEFAULT_AI_SETTINGS };
  private adaptiveAiState: AdaptiveAiRecord = loadAdaptiveAiState();
  private playerPerfScore = 0.55;
  private playerCrashPenalty = 0;
  private aiRaceContextScratch: AiRaceContext = {
    totalLaps: 3,
    aiLap: 1,
    raceElapsedSec: 0,
    raceProgress: 0,
    playerPerfScore: 0.55,
    isBoss: false,
  };
  private cachedObjectiveKey = '';
  private cachedObjectiveBadge = 'CIRCUIT RACE';
  private cachedObjectiveHeadline = '';
  private cachedObjectiveSteps: string[] = [];
  private cachedObjectiveFailRule: string | null = null;
  private aiDebugVisible = false;
  private aiDebugLines: THREE.Line[] = [];
  private racingLineMesh: THREE.Mesh | null = null;
  private chopperSweepClock = 0;
  private aiDebugEntriesScratch: AiDebugEntry[] = [];
  private rewindBuffer = new RewindRingBuffer();
  private rewindsLeft = REWIND_RACE_MAX_USES;
  private rewindImmunityTimer = 0;
  private showGhost = true;
  private skipCountdownOnRestart = false;
  private ghostRecorder = new GhostSessionRecorder();
  private ghostPlayback = new GhostPlaybackCursor();
  private ghostCarMesh: CarVisualHandles | null = null;
  private ghostPosScratch = new THREE.Vector3();
  private ghostRotScratch = new THREE.Euler(0, 0, 0, 'YXZ');
  private bestGhostForCurrentTrack: GhostRunData | null = null;
  private ghostSavedThisRun = false;

  // U3 Dynamic Weather, Day/Night, Police LOS, Visual Damage Debris & Takedown Camera
  private weatherMode: WeatherMode = 'auto';
  private dynamicDayNight = true;
  private policeEnabledSetting = true;
  private weatherSnap: WeatherSnapshot = {
    activeWeather: 'clear',
    rainIntensity: 0,
    fogMultiplier: 1,
    roadWetness: 0,
    timeOfDayPhase: 0.62,
    sunIntensityScale: 1,
    ambientBrightness: 1,
    darknessFactor: 0.5,
  };
  private lastNotifiedWeather: ActiveWeatherState = 'clear';
  private initialAmbientBrightness = 1;
  private baseBgColor = new THREE.Color('#2B2118');
  private baseFogColor = new THREE.Color('#2B2118');
  private baseHemiSky = new THREE.Color('#94BCEB');
  private baseHemiGround = new THREE.Color('#3E2B1E');
  private baseSunColor = new THREE.Color('#FFE0A6');
  private baseHemiInt = 0.96;
  private baseSunInt = 2.75;
  private baseExposure = 1.16;
  private baseFogDensity = 0.00044;
  private baseRoadRoughness = 0.78;
  private baseRoadMetalness = 0.14;
  private policeLosActive = false;
  private inCooldownZone = false;
  private inServiceBay = false;
  private serviceBayAnnounced = false;
  private losBrokenTimer = 0;
  private takedownCamTimer = 0;
  private takedownCamDuration = TAKEDOWN_CAM_DURATION_SEC;
  private takedownCamTarget = new THREE.Vector3();
  private takedownCamAngle = 0.72;
  private takedownCamMode: 'takedown' | 'crash' = 'takedown';
  private debrisPool: {
    active: boolean;
    pos: THREE.Vector3;
    vel: THREE.Vector3;
    rot: THREE.Euler;
    rotVel: THREE.Vector3;
    scale: THREE.Vector3;
    age: number;
    maxAge: number;
    color: THREE.Color;
  }[] = [];
  private debrisMesh: THREE.InstancedMesh;
  private debrisCount = 36;

  public input = {
    throttle: false,
    brake: false,
    left: false,
    right: false,
    handbrake: false,
    nitrous: false,
    speedbreaker: false,
  };

  // Particle Pool
  private particles: Particle[] = [];
  private particleMesh: THREE.InstancedMesh;
  private particleCount = 280;

  // Skidmark Pool
  private skidMesh: THREE.InstancedMesh;
  private skidCount = 260;
  private skidCursor = 0;
  private skidAccum = 0;

  // 3D Speed Streak Pool
  private speedStreaks: SpeedStreak[] = [];
  private speedStreakMesh: THREE.InstancedMesh;
  private speedStreakCount = 56;
  private streakSpawnAccum = 0;

  // Dedicated Zero-GC Nitrous Plasma & Streak Trail System
  private nitrousTrail: NitrousTrailRenderer;
  private readonly nosEmitterScratch = new Float32Array(MAX_TRAIL_EMITTERS * 3);
  private readonly nosVecScratch = new THREE.Vector3();

  // Next-Level Visceral Impact Hitstop, Shockwave Pool, NOS Surge, Overtakes, Sector Splits & Rear Threat Radar
  private hitstopTimer = 0;
  private wasNosActive = false;
  private lastOvertakeTickMs = 0;
  private overtakeTracker: OvertakeTrackerState = createOvertakeTrackerState(4);
  private sectorSplits: SectorSplitState = createSectorSplitState();
  private rearThreatBacking: RearThreatCandidate[] = Array.from({ length: 16 }, () => ({
    kind: 'rival',
    name: '',
    dx: 0,
    dz: 0,
    vx: 0,
    vz: 0,
  }));
  private rearThreatScratch: RearThreatCandidate[] = [];
  private shockwaveGeo!: THREE.RingGeometry;
  private shockwavePool: {
    active: boolean;
    mesh: THREE.Mesh;
    mat: THREE.MeshBasicMaterial;
    age: number;
    maxAge: number;
    maxScale: number;
  }[] = [];

  constructor(container: HTMLElement, callbacks: RacingEngineCallbacks) {
    this.container = container;
    this.callbacks = callbacks;

    this.isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas').getContext('webgl2');
        if (!probe) return true;
        const ext = probe.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
        const gpu = String(probe.getParameter(param));
        probe.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    const initW = container.clientWidth || window.innerWidth;
    const initH = container.clientHeight || window.innerHeight;

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: this.isSoftwareGl,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.currentPixelRatio = this.isSoftwareGl
      ? 0.65
      : Math.min(window.devicePixelRatio, GRAPHICS_QUALITY_PRESETS.medium.pixelRatioCap);
    this.renderer.setPixelRatio(this.currentPixelRatio);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && GRAPHICS_QUALITY_PRESETS.medium.shadowsEnabled;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.setSize(initW, initH);

    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.touchAction = 'none';
    container.appendChild(this.renderer.domElement);

    this.maxAnisotropy = this.renderer.capabilities.getMaxAnisotropy();

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#111827');
    this.scene.fog = new THREE.FogExp2('#1E293B', 0.00024);

    this.camera = new THREE.PerspectiveCamera(48, initW / initH, 0.3, this.isSoftwareGl ? 1850 : 6800);

    // Per-Biome PMREM Environment Maps (high-contrast horizon/sun/sky reflections for vivid clearcoat paint)
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.raceEnvMaps = {
      golden_dusk: this.createBiomeEnvMap(pmrem, '#1E1B4B', '#F97316', '#FEF08A', '#1E1B4B', 'rgba(255,252,224,1)'),
      midnight_neon: this.createBiomeEnvMap(pmrem, '#04091E', '#4F46E5', '#22D3EE', '#080E1E', 'rgba(165,243,252,1)'),
      overcast_rain: this.createBiomeEnvMap(pmrem, '#1E3A5F', '#0284C7', '#E0F2FE', '#0F172A', 'rgba(241,245,249,0.96)'),
      noon_clear: this.createBiomeEnvMap(pmrem, '#0369A1', '#0EA5E9', '#E0F2FE', '#1E3A5F', 'rgba(255,253,235,1)'),
      dawn_mist: this.createBiomeEnvMap(pmrem, '#0F3D3E', '#10B981', '#FDE047', '#0F2422', 'rgba(254,243,199,1)'),
      crimson_foundry: this.createBiomeEnvMap(pmrem, '#2E0A18', '#E11D48', '#FDBA74', '#180B10', 'rgba(254,215,170,1)'),
      canyon_sun: this.createBiomeEnvMap(pmrem, '#1D4ED8', '#F97316', '#FEF08A', '#9A3412', 'rgba(255,250,224,1)'),
      mediterranean_day: this.createBiomeEnvMap(pmrem, '#0284C7', '#06B6D4', '#FEF08A', '#1E3A5F', 'rgba(255,253,232,1)'),
    };
    this.garageEnvMap = this.createGarageEnvMap(pmrem);
    pmrem.dispose();

    this.spikeGeo = new THREE.BoxGeometry(8.2, 0.14, 0.56);
    this.spikeMat = new THREE.MeshStandardMaterial({
      color: '#FACC15',
      emissive: '#D97706',
      emissiveIntensity: 1.1,
      roughness: 0.3,
      metalness: 0.85,
    });
    this.flareGeo = new THREE.CylinderGeometry(0.14, 0.22, 0.42, 8);
    this.flareMat = new THREE.MeshStandardMaterial({
      color: '#F97316',
      emissive: '#EF4444',
      emissiveIntensity: 4.5,
      roughness: 0.25,
    });

    this.scene.environment = this.garageEnvMap;
    this.scene.environmentIntensity = 1.05;

    this.buildSkyDome();

    this.hemiLight = new THREE.HemisphereLight('#94BCEB', '#3E2B1E', 0.88);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight('#FFE0A6', 2.45);
    this.sunLight.position.set(65, 58, -45);
    this.sunLight.castShadow = !this.isSoftwareGl && GRAPHICS_QUALITY_PRESETS.medium.shadowsEnabled;
    this.sunLight.shadow.mapSize.width = 1024;
    this.sunLight.shadow.mapSize.height = 1024;
    this.sunLight.shadow.camera.near = 5;
    this.sunLight.shadow.camera.far = 200;
    const d = 42;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.02;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.rimLight = new THREE.DirectionalLight('#7DD3FC', 0.65);
    this.rimLight.position.set(-40, 25, -60);
    this.scene.add(this.rimLight);

    // Falling rain streak instanced pool (enabled during overcast_rain environment)
    const rainGeo = new THREE.BoxGeometry(0.025, 1.35, 0.025);
    const rainMat = new THREE.MeshBasicMaterial({
      color: '#BAE6FD',
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
    });
    this.rainMesh = new THREE.InstancedMesh(rainGeo, rainMat, this.rainCount);
    this.rainMesh.frustumCulled = false;
    this.rainMesh.visible = false;
    for (let i = 0; i < this.rainCount; i++) {
      this.rainDrops.push({
        x: (Math.random() - 0.5) * 76,
        y: Math.random() * 24,
        z: (Math.random() - 0.5) * 76,
        speed: 32 + Math.random() * 14,
      });
    }
    this.scene.add(this.rainMesh);

    this.garageMainLight = new THREE.PointLight('#F8FAFC', 110, 38, 1.5);
    this.garageMainLight.position.set(1.5, 6.8, 3.2);
    this.scene.add(this.garageMainLight);

    this.garageRimLight = new THREE.PointLight('#93C5FD', 48, 30, 1.5);
    this.garageRimLight.position.set(-5.2, 2.8, -4.5);
    this.scene.add(this.garageRimLight);

    this.shadowTexture = createContactShadowTexture();

    // 3D RPD Police Helicopter + Spotlight Cone (Heat 4+)
    const heliGroup = new THREE.Group();
    const hDarkMat = new THREE.MeshStandardMaterial({ color: '#0F172A', roughness: 0.42, metalness: 0.65 });
    const hWhiteMat = new THREE.MeshStandardMaterial({ color: '#F8FAFC', roughness: 0.35, metalness: 0.35 });
    const hGlassMat = new THREE.MeshStandardMaterial({ color: '#38BDF8', roughness: 0.12, metalness: 0.9 });
    const hFuse = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.45, 5.4), hDarkMat);
    const hDoors = new THREE.Mesh(new THREE.BoxGeometry(2.18, 0.9, 2.2), hWhiteMat);
    const hGlass = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.95, 1.6), hGlassMat);
    hGlass.position.set(0, 0.18, 2.35);
    const hBoom = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.48, 4.8), hDarkMat);
    hBoom.position.set(0, 0.25, -4.6);
    const hSkidGeo = new THREE.BoxGeometry(0.14, 0.14, 4.4);
    const skidL = new THREE.Mesh(hSkidGeo, hWhiteMat);
    skidL.position.set(-1.15, -1.05, 0.3);
    const skidR = new THREE.Mesh(hSkidGeo, hWhiteMat);
    skidR.position.set(1.15, -1.05, 0.3);

    const mainRotorGroup = new THREE.Group();
    mainRotorGroup.position.set(0, 0.95, 0);
    const bladeA = new THREE.Mesh(new THREE.BoxGeometry(11.5, 0.08, 0.42), hWhiteMat);
    const bladeB = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.08, 11.5), hWhiteMat);
    mainRotorGroup.add(bladeA, bladeB);

    const tailRotorGroup = new THREE.Group();
    tailRotorGroup.position.set(0.35, 0.35, -6.8);
    const tBladeA = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.2, 0.22), hWhiteMat);
    const tBladeB = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.22, 2.2), hWhiteMat);
    tailRotorGroup.add(tBladeA, tBladeB);

    const beamGeo = new THREE.ConeGeometry(8.8, 46, 20, 1, true);
    beamGeo.translate(0, -23, 0);
    const beamMat = new THREE.MeshBasicMaterial({
      color: '#FEF9C3',
      transparent: true,
      opacity: 0.15,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.heliBeam = new THREE.Mesh(beamGeo, beamMat);
    this.heliBeam.position.set(0, -0.8, 1.5);

    heliGroup.add(hFuse, hDoors, hGlass, hBoom, skidL, skidR, mainRotorGroup, tailRotorGroup, this.heliBeam);
    heliGroup.position.set(0, 44, 0);
    heliGroup.visible = false;
    this.heliGroup = heliGroup;
    this.heliMainRotor = mainRotorGroup;
    this.heliTailRotor = tailRotorGroup;
    this.scene.add(heliGroup);

    // Particle Pool
    const pGeo = new THREE.IcosahedronGeometry(0.32, 0);
    const pMat = new THREE.MeshBasicMaterial({
      color: '#FFFFFF',
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    this.particleMesh = new THREE.InstancedMesh(pGeo, pMat, this.particleCount);
    this.particleMesh.frustumCulled = false;
    for (let i = 0; i < this.particleCount; i++) {
      this.particles.push({
        active: false,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        age: 0,
        maxAge: 1,
        size: 1,
        color: new THREE.Color('#FFFFFF'),
      });
      _dummy.scale.set(0, 0, 0);
      _dummy.updateMatrix();
      this.particleMesh.setMatrixAt(i, _dummy.matrix);
      this.particleMesh.setColorAt(i, _color.set('#FFFFFF'));
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;
    this.scene.add(this.particleMesh);

    // Skidmark Pool
    const skidGeo = new THREE.PlaneGeometry(0.36, 1.35);
    skidGeo.rotateX(-Math.PI / 2);
    const skidMat = new THREE.MeshBasicMaterial({
      color: '#090A0D',
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.skidMesh = new THREE.InstancedMesh(skidGeo, skidMat, this.skidCount);
    this.skidMesh.frustumCulled = false;
    for (let i = 0; i < this.skidCount; i++) {
      _dummy.scale.set(0, 0, 0);
      _dummy.updateMatrix();
      this.skidMesh.setMatrixAt(i, _dummy.matrix);
    }
    this.skidMesh.instanceMatrix.needsUpdate = true;
    this.scene.add(this.skidMesh);

    // 3D Peripheral Speed Streaks
    const streakGeo = new THREE.BoxGeometry(0.036, 0.036, 3.4);
    const streakMat = new THREE.MeshBasicMaterial({
      color: '#FFFFFF',
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.speedStreakMesh = new THREE.InstancedMesh(streakGeo, streakMat, this.speedStreakCount);
    this.speedStreakMesh.frustumCulled = false;
    for (let i = 0; i < this.speedStreakCount; i++) {
      this.speedStreaks.push({
        active: false,
        pos: new THREE.Vector3(),
        heading: 0,
        age: 0,
        maxAge: 0.25,
      });
      _dummy.scale.set(0, 0, 0);
      _dummy.updateMatrix();
      this.speedStreakMesh.setMatrixAt(i, _dummy.matrix);
      this.speedStreakMesh.setColorAt(i, _color.set('#FEF3C7'));
    }
    this.speedStreakMesh.instanceMatrix.needsUpdate = true;
    if (this.speedStreakMesh.instanceColor) this.speedStreakMesh.instanceColor.needsUpdate = true;
    this.scene.add(this.speedStreakMesh);

    this.nitrousTrail = new NitrousTrailRenderer(initH, this.currentPixelRatio);
    this.scene.add(this.nitrousTrail.pointsMesh);
    this.scene.add(this.nitrousTrail.streakMesh);

    // Pre-allocated Detachable Car Part & Wreck Debris Pool (zero GC)
    const debGeo = new THREE.BoxGeometry(1, 1, 1);
    const debMat = new THREE.MeshStandardMaterial({
      color: '#FFFFFF',
      roughness: 0.42,
      metalness: 0.65,
    });
    this.debrisMesh = new THREE.InstancedMesh(debGeo, debMat, this.debrisCount);
    this.debrisMesh.frustumCulled = false;
    for (let i = 0; i < this.debrisCount; i++) {
      this.debrisPool.push({
        active: false,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        rot: new THREE.Euler(),
        rotVel: new THREE.Vector3(),
        scale: new THREE.Vector3(1, 1, 1),
        age: 0,
        maxAge: 2.5,
        color: new THREE.Color('#E2E8F0'),
      });
      _dummy.scale.set(0, 0, 0);
      _dummy.updateMatrix();
      this.debrisMesh.setMatrixAt(i, _dummy.matrix);
      this.debrisMesh.setColorAt(i, _color.set('#E2E8F0'));
    }
    this.debrisMesh.instanceMatrix.needsUpdate = true;
    if (this.debrisMesh.instanceColor) this.debrisMesh.instanceColor.needsUpdate = true;
    this.scene.add(this.debrisMesh);

    // Pre-allocated Additive 3D Shockwave Ring Pool (zero GC)
    this.shockwaveGeo = new THREE.RingGeometry(0.62, 1.0, 28);
    this.shockwaveGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < 6; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: '#38BDF8',
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const mesh = new THREE.Mesh(this.shockwaveGeo, mat);
      mesh.visible = false;
      mesh.frustumCulled = false;
      this.scene.add(mesh);
      this.shockwavePool.push({ active: false, mesh, mat, age: 0, maxAge: 0.42, maxScale: 6.5 });
    }

    // 3D Safe House Garage Bay
    this.garageShowroom = buildGarageShowroom(this.maxAnisotropy);
    this.scene.add(this.garageShowroom.group);

    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleWindowBlur);
    window.addEventListener('gamepadconnected', this.handleGamepadConnected);
    window.addEventListener('gamepaddisconnected', this.handleGamepadDisconnected);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
    this.renderer.domElement.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost);

    if (!this.isSoftwareGl) {
      this.composerRt = new THREE.WebGLRenderTarget(initW, initH, {
        type: THREE.HalfFloatType,
      });
      this.composer = new EffectComposer(this.renderer, this.composerRt);
      this.composer.setPixelRatio(this.currentPixelRatio);
      this.composer.setSize(initW, initH);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      const bloomW = Math.max(1, Math.floor(initW * 0.5));
      const bloomH = Math.max(1, Math.floor(initH * 0.5));
      this.bloomPass = new UnrealBloomPass(new THREE.Vector2(bloomW, bloomH), 0.28, 0.34, 0.84);
      this.composer.addPass(this.bloomPass);
      this.composer.addPass(new OutputPass());
      this.renderer.compile(this.scene, this.camera);
    }

    resetFramePacer(this.framePacer, performance.now());
    this.tick();
  }

  private createBiomeEnvMap(
    pmrem: THREE.PMREMGenerator,
    topHex: string,
    midHex: string,
    horizonHex: string,
    groundHex: string,
    sunCoreRgba: string,
  ): THREE.Texture {
    const envScene = new THREE.Scene();
    const domeGeo = new THREE.SphereGeometry(50, 24, 16);
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;
    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0.0, topHex);
    grad.addColorStop(0.30, midHex);
    grad.addColorStop(0.49, horizonHex);
    grad.addColorStop(0.54, groundHex);
    grad.addColorStop(1.0, groundHex);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 256);

    // Crisp specular horizon shimmer & dual studio-grade reflection highlights for clearcoat paint curves
    ctx.fillStyle = 'rgba(255, 255, 255, 0.44)';
    ctx.fillRect(0, 117, 512, 12);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.fillRect(0, 84, 512, 7);

    const sGrad = ctx.createRadialGradient(360, 122, 4, 360, 122, 74);
    sGrad.addColorStop(0, sunCoreRgba);
    sGrad.addColorStop(0.32, 'rgba(255, 255, 255, 0.60)');
    sGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = sGrad;
    ctx.fillRect(280, 40, 168, 168);

    const rimGrad = ctx.createRadialGradient(110, 102, 2, 110, 102, 60);
    rimGrad.addColorStop(0, 'rgba(125, 211, 252, 0.82)');
    rimGrad.addColorStop(1, 'rgba(186, 230, 253, 0)');
    ctx.fillStyle = rimGrad;
    ctx.fillRect(42, 40, 136, 136);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const domeMat = new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide });
    const dome = new THREE.Mesh(domeGeo, domeMat);
    envScene.add(dome);
    const rt = pmrem.fromScene(envScene, 0.028);
    domeGeo.dispose();
    domeMat.dispose();
    tex.dispose();
    return rt.texture;
  }

  private createGarageEnvMap(pmrem: THREE.PMREMGenerator): THREE.Texture {
    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color('#0B111B');
    const stripGeo = new THREE.BoxGeometry(15, 0.35, 1.6);
    const warmMat = new THREE.MeshBasicMaterial({ color: '#FDE047' });
    const coolMat = new THREE.MeshBasicMaterial({ color: '#7DD3FC' });
    const crispMat = new THREE.MeshBasicMaterial({ color: '#FFFFFF' });
    [-6, -2, 2, 6].forEach((z, idx) => {
      const m = new THREE.Mesh(stripGeo, idx === 1 || idx === 2 ? crispMat : idx === 0 ? warmMat : coolMat);
      m.position.set(0, 7.6, z);
      envScene.add(m);
    });
    const sideStripGeo = new THREE.BoxGeometry(0.38, 2.1, 17);
    const sideL = new THREE.Mesh(sideStripGeo, warmMat);
    sideL.position.set(-11.5, 3.0, 0);
    const sideR = new THREE.Mesh(sideStripGeo, coolMat);
    sideR.position.set(11.5, 3.0, 0);
    const ringGeo = new THREE.BoxGeometry(17, 0.5, 0.5);
    const frontBar = new THREE.Mesh(ringGeo, crispMat);
    frontBar.position.set(0, 4.2, 11.5);
    const rearBar = new THREE.Mesh(ringGeo, coolMat);
    rearBar.position.set(0, 4.2, -11.5);
    const lowBounceL = new THREE.Mesh(sideStripGeo, coolMat);
    lowBounceL.position.set(-10.5, 0.6, 0);
    const lowBounceR = new THREE.Mesh(sideStripGeo, warmMat);
    lowBounceR.position.set(10.5, 0.6, 0);
    envScene.add(sideL, sideR, frontBar, rearBar, lowBounceL, lowBounceR);

    const rt = pmrem.fromScene(envScene, 0.03);
    stripGeo.dispose();
    sideStripGeo.dispose();
    ringGeo.dispose();
    warmMat.dispose();
    coolMat.dispose();
    crispMat.dispose();
    return rt.texture;
  }

  private buildSkyDome() {
    this.skyCanvas = document.createElement('canvas');
    this.skyCanvas.width = 1024;
    this.skyCanvas.height = 512;
    this.skyCtx = this.skyCanvas.getContext('2d');

    this.skyTex = new THREE.CanvasTexture(this.skyCanvas);
    this.skyTex.colorSpace = THREE.SRGBColorSpace;
    const skyGeo = new THREE.SphereGeometry(3800, 32, 20);
    const skyMat = new THREE.MeshBasicMaterial({ map: this.skyTex, side: THREE.BackSide, fog: false });
    this.skyDomeMesh = new THREE.Mesh(skyGeo, skyMat);
    this.skyDomeMesh.rotation.y = -0.68;
    this.scene.add(this.skyDomeMesh);
    this.redrawSkyDome('golden_dusk');
  }

  private redrawSkyDome(env: Exclude<EnvironmentId, 'auto'>) {
    if (!this.skyCtx || !this.skyTex) return;
    const ctx = this.skyCtx;
    const grad = ctx.createLinearGradient(0, 0, 0, 512);

    if (env === 'midnight_neon') {
      grad.addColorStop(0.0, '#05081A');
      grad.addColorStop(0.28, '#171C42');
      grad.addColorStop(0.45, '#3B1E6D');
      grad.addColorStop(0.51, '#06B6D4');
      grad.addColorStop(0.60, '#0F172A');
      grad.addColorStop(1.0, '#060A16');
    } else if (env === 'overcast_rain') {
      grad.addColorStop(0.0, '#162238');
      grad.addColorStop(0.30, '#2B4263');
      grad.addColorStop(0.48, '#537396');
      grad.addColorStop(0.54, '#334E68');
      grad.addColorStop(1.0, '#121D2E');
    } else if (env === 'noon_clear') {
      grad.addColorStop(0.0, '#0369A1');
      grad.addColorStop(0.28, '#0EA5E9');
      grad.addColorStop(0.47, '#7DD3FC');
      grad.addColorStop(0.51, '#E0F2FE');
      grad.addColorStop(0.58, '#1E4E79');
      grad.addColorStop(1.0, '#0F2942');
    } else if (env === 'dawn_mist') {
      grad.addColorStop(0.0, '#0F2E3D');
      grad.addColorStop(0.28, '#0D9488');
      grad.addColorStop(0.46, '#6EE7B7');
      grad.addColorStop(0.51, '#FDE047');
      grad.addColorStop(0.58, '#134E4A');
      grad.addColorStop(1.0, '#0B2422');
    } else if (env === 'crimson_foundry') {
      grad.addColorStop(0.0, '#1E0B18');
      grad.addColorStop(0.28, '#6B1839');
      grad.addColorStop(0.46, '#EA580C');
      grad.addColorStop(0.51, '#FB7185');
      grad.addColorStop(0.58, '#4C1D24');
      grad.addColorStop(1.0, '#180B10');
    } else if (env === 'canyon_sun') {
      grad.addColorStop(0.0, '#1D4ED8');
      grad.addColorStop(0.24, '#38BDF8');
      grad.addColorStop(0.43, '#F97316');
      grad.addColorStop(0.50, '#FDE047');
      grad.addColorStop(0.57, '#C2410C');
      grad.addColorStop(0.76, '#7C2D12');
      grad.addColorStop(1.0, '#431407');
    } else if (env === 'mediterranean_day') {
      grad.addColorStop(0.0, '#0284C7');
      grad.addColorStop(0.26, '#22D3EE');
      grad.addColorStop(0.46, '#A5F3FC');
      grad.addColorStop(0.51, '#FEF08A');
      grad.addColorStop(0.57, '#0369A1');
      grad.addColorStop(1.0, '#0C4A6E');
    } else {
      grad.addColorStop(0.0, '#0F172A');
      grad.addColorStop(0.24, '#312E81');
      grad.addColorStop(0.42, '#C2410C');
      grad.addColorStop(0.495, '#FACC15');
      grad.addColorStop(0.54, '#7E22CE');
      grad.addColorStop(0.74, '#311B47');
      grad.addColorStop(1.0, '#181029');
    }

    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 1024, 512);

    if (env === 'midnight_neon') {
      ctx.fillStyle = 'rgba(226, 232, 240, 0.8)';
      for (let i = 0; i < 90; i++) {
        const sx = (i * 197 + 43) % 1024;
        const sy = (i * 89 + 17) % 210;
        const sr = (i % 3 === 0 ? 1.5 : 0.9);
        ctx.fillRect(sx, sy, sr, sr);
      }
      const moonGlow = ctx.createRadialGradient(720, 148, 6, 720, 148, 120);
      moonGlow.addColorStop(0, 'rgba(224, 242, 254, 0.95)');
      moonGlow.addColorStop(0.25, 'rgba(125, 211, 252, 0.35)');
      moonGlow.addColorStop(1, 'rgba(56, 189, 248, 0)');
      ctx.fillStyle = moonGlow;
      ctx.fillRect(580, 28, 280, 260);
    } else if (env !== 'overcast_rain') {
      const sunX = 720;
      const sunY = env === 'noon_clear' || env === 'mediterranean_day' ? 140 : env === 'canyon_sun' ? 172 : 236;
      const sunGlow = ctx.createRadialGradient(sunX, sunY, 8, sunX, sunY, 210);
      sunGlow.addColorStop(0.0, 'rgba(255, 252, 236, 0.98)');
      sunGlow.addColorStop(
        0.16,
        env === 'crimson_foundry'
          ? 'rgba(251, 146, 60, 0.72)'
          : env === 'mediterranean_day'
            ? 'rgba(254, 240, 138, 0.65)'
            : 'rgba(253, 210, 118, 0.76)',
      );
      sunGlow.addColorStop(0.45, 'rgba(234, 138, 48, 0.25)');
      sunGlow.addColorStop(1.0, 'rgba(234, 138, 48, 0.0)');
      ctx.fillStyle = sunGlow;
      ctx.fillRect(sunX - 220, sunY - 220, 440, 440);
    }

    for (let i = 0; i < (env === 'overcast_rain' ? 68 : 40); i++) {
      const cx = ((i * 157) % 980) + 22;
      const cy = 96 + ((i * 53) % 136);
      const cw = 70 + (i % 5) * 38;
      const ch = 7 + (i % 4) * 4;
      const cGrad = ctx.createLinearGradient(cx, cy - ch, cx, cy + ch);
      if (env === 'overcast_rain') {
        cGrad.addColorStop(0, 'rgba(15, 23, 42, 0.52)');
        cGrad.addColorStop(1, 'rgba(100, 116, 139, 0.34)');
      } else if (env === 'noon_clear' || env === 'mediterranean_day') {
        cGrad.addColorStop(0, 'rgba(255, 255, 255, 0.65)');
        cGrad.addColorStop(1, 'rgba(224, 242, 254, 0.28)');
      } else if (env === 'canyon_sun') {
        cGrad.addColorStop(0, 'rgba(254, 243, 199, 0.45)');
        cGrad.addColorStop(1, 'rgba(245, 158, 11, 0.25)');
      } else {
        cGrad.addColorStop(0, 'rgba(42, 34, 38, 0.34)');
        cGrad.addColorStop(1, 'rgba(249, 173, 92, 0.26)');
      }
      ctx.fillStyle = cGrad;
      ctx.beginPath();
      ctx.ellipse(cx, cy, cw, ch, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle =
      env === 'noon_clear'
        ? '#24303C'
        : env === 'mediterranean_day'
          ? '#1E3A5F'
          : env === 'canyon_sun'
            ? '#4A1D0D'
            : env === 'midnight_neon'
              ? '#070B14'
              : '#1B1613';
    ctx.beginPath();
    ctx.moveTo(0, 260);
    for (let x = 0; x <= 1024; x += 16) {
      const ridge = Math.sin(x * 0.015) * 6 + Math.cos(x * 0.041) * 4;
      const cityCluster = x > 140 && x < 340 && x % 32 === 0 ? 12 + ((x * 7) % 14) : 0;
      ctx.lineTo(x, 255 - Math.max(0, ridge) - cityCluster);
    }
    ctx.lineTo(1024, 268);
    ctx.lineTo(0, 268);
    ctx.closePath();
    ctx.fill();

    this.skyTex.needsUpdate = true;
  }

  private applyRaceEnvironment(env: Exclude<EnvironmentId, 'auto'>) {
    this.activeEnvironment = env;
    this.scene.environment = this.raceEnvMaps[env];
    this.redrawSkyDome(env);
    if (this.skyDomeMesh) this.skyDomeMesh.visible = true;

    const presets: Record<
      Exclude<EnvironmentId, 'auto'>,
      {
        bg: string;
        fog: string;
        fogDensity: number;
        hemiSky: string;
        hemiGround: string;
        hemiInt: number;
        sunColor: string;
        sunInt: number;
        rimColor: string;
        rimInt: number;
        envInt: number;
        exposure: number;
      }
    > = {
      golden_dusk: {
        bg: '#231542',
        fog: '#4C244E',
        fogDensity: 0.00032,
        hemiSky: '#C7D2FE',
        hemiGround: '#581C87',
        hemiInt: 1.18,
        sunColor: '#FEF08A',
        sunInt: 3.35,
        rimColor: '#38BDF8',
        rimInt: 1.25,
        envInt: 1.42,
        exposure: 1.18,
      },
      midnight_neon: {
        bg: '#060D26',
        fog: '#142459',
        fogDensity: 0.00036,
        hemiSky: '#60A5FA',
        hemiGround: '#1E1B4B',
        hemiInt: 1.08,
        sunColor: '#E0F2FE',
        sunInt: 2.35,
        rimColor: '#06B6D4',
        rimInt: 1.65,
        envInt: 1.48,
        exposure: 1.20,
      },
      overcast_rain: {
        bg: '#162C46',
        fog: '#26466D',
        fogDensity: 0.00040,
        hemiSky: '#E0F2FE',
        hemiGround: '#0F172A',
        hemiInt: 1.18,
        sunColor: '#F8FAFC',
        sunInt: 2.45,
        rimColor: '#38BDF8',
        rimInt: 1.32,
        envInt: 1.45,
        exposure: 1.16,
      },
      noon_clear: {
        bg: '#0284C7',
        fog: '#38BDF8',
        fogDensity: 0.00028,
        hemiSky: '#E0F2FE',
        hemiGround: '#15803D',
        hemiInt: 1.22,
        sunColor: '#FFFBEB',
        sunInt: 3.35,
        rimColor: '#7DD3FC',
        rimInt: 1.05,
        envInt: 1.36,
        exposure: 1.14,
      },
      dawn_mist: {
        bg: '#0E3B3E',
        fog: '#146B66',
        fogDensity: 0.00036,
        hemiSky: '#6EE7B7',
        hemiGround: '#134E4A',
        hemiInt: 1.18,
        sunColor: '#FDE047',
        sunInt: 2.88,
        rimColor: '#2DD4BF',
        rimInt: 1.22,
        envInt: 1.38,
        exposure: 1.16,
      },
      crimson_foundry: {
        bg: '#3B0A22',
        fog: '#6B1438',
        fogDensity: 0.00036,
        hemiSky: '#FDA4AF',
        hemiGround: '#3B0718',
        hemiInt: 1.12,
        sunColor: '#FDBA74',
        sunInt: 3.05,
        rimColor: '#FB7185',
        rimInt: 1.38,
        envInt: 1.40,
        exposure: 1.18,
      },
      canyon_sun: {
        bg: '#EA580C',
        fog: '#F59E0B',
        fogDensity: 0.00029,
        hemiSky: '#FEF08A',
        hemiGround: '#9A3412',
        hemiInt: 1.20,
        sunColor: '#FFFBEB',
        sunInt: 3.32,
        rimColor: '#FB923C',
        rimInt: 1.12,
        envInt: 1.38,
        exposure: 1.14,
      },
      mediterranean_day: {
        bg: '#0284C7',
        fog: '#22D3EE',
        fogDensity: 0.00027,
        hemiSky: '#E0F2FE',
        hemiGround: '#15803D',
        hemiInt: 1.24,
        sunColor: '#FFFFFF',
        sunInt: 3.35,
        rimColor: '#38BDF8',
        rimInt: 1.08,
        envInt: 1.40,
        exposure: 1.13,
      },
    };

    const p = presets[env];
    this.baseBgColor.set(p.bg);
    this.baseFogColor.set(p.fog);
    this.baseFogDensity = p.fogDensity;
    this.baseHemiSky.set(p.hemiSky);
    this.baseHemiGround.set(p.hemiGround);
    this.baseHemiInt = p.hemiInt;
    this.baseSunColor.set(p.sunColor);
    this.baseSunInt = p.sunInt;
    this.baseExposure = p.exposure;
    this.scene.background = new THREE.Color(p.bg);
    this.scene.fog = new THREE.FogExp2(p.fog, p.fogDensity);
    this.hemiLight.color.set(p.hemiSky);
    this.hemiLight.groundColor.set(p.hemiGround);
    this.hemiLight.intensity = p.hemiInt;
    this.sunLight.color.set(p.sunColor);
    this.sunLight.intensity = p.sunInt;
    this.rimLight.color.set(p.rimColor);
    this.rimLight.intensity = p.rimInt;
    this.scene.environmentIntensity = p.envInt;
    this.renderer.toneMappingExposure = p.exposure;
    this.rainMesh.visible = env === 'overcast_rain' && this.weatherMode !== 'clear';
  }

  private emitGarageDyno(force = false) {
    if (!this.callbacks.onGarageDyno) return;
    const now = performance.now();
    if (!force && now - this.garageDynoLastEmitMs < 75) return;
    this.garageDynoLastEmitMs = now;
    const engineProfile = resolveCarEngineProfile(
      this.currentGarageSpec?.id,
      this.currentGarageSpec?.bodyStyle,
      this.currentGarageConfig?.engineSound,
    );
    const s = this.garageDynoState;
    const zInfo = computeRedlineShiftZone(s?.rpm ?? 0.2, s?.gear ?? 1);
    this.callbacks.onGarageDyno({
      active: this.garageDynoActive,
      gasHeld: this.garageDynoGasHeld,
      autoPull: this.garageDynoAutoPull,
      nosActive: this.garageDynoNosHeld && (this.garageDynoGasHeld || this.garageDynoAutoPull),
      speedKmh: s ? Number(s.speedKmh.toFixed(1)) : 0,
      peakSpeedKmh: s ? Number(s.peakSpeedKmh.toFixed(1)) : 0,
      topTargetKmh: s ? Math.round(s.topTargetKmh) : 240,
      rpm: s ? s.rpm : 0.2,
      gear: s ? s.gear : 1,
      redlineLedCount: zInfo.ledCount,
      zeroTo100Sec: s?.zeroTo100Sec ?? null,
      zeroTo200Sec: s?.zeroTo200Sec ?? null,
      elapsedPullSec: s ? Number(s.elapsedPullSec.toFixed(2)) : 0,
      engineProfile,
    });
  }

  public setGarageDynoMode(
    active: boolean,
    opts?: { gasHeld?: boolean; autoPull?: boolean; nosHeld?: boolean },
  ) {
    this.garageDynoActive = active;
    if (!active) {
      this.garageDynoGasHeld = false;
      this.garageDynoAutoPull = false;
      this.garageDynoNosHeld = false;
      this.garageDynoBackfireTimer = 0;
      soundEngine.stopRaceLoops();
      if (this.garageCar) {
        this.garageCar.bodyGroup.rotation.x = 0;
        this.garageCar.nosFlames.forEach((f) => {
          f.visible = false;
        });
        this.garageCar.nosCores.forEach((f) => {
          f.visible = false;
        });
        this.garageCar.nosHalos.forEach((f) => {
          f.visible = false;
        });
        this.garageCar.backfireFlames.forEach((f) => {
          f.visible = false;
        });
      }
      this.emitGarageDyno(true);
      return;
    }

    if (opts?.gasHeld !== undefined) this.garageDynoGasHeld = opts.gasHeld;
    if (opts?.autoPull !== undefined) this.garageDynoAutoPull = opts.autoPull;
    if (opts?.nosHeld !== undefined) this.garageDynoNosHeld = opts.nosHeld;

    soundEngine.init();
    if (this.currentGarageSpec) {
      soundEngine.setCarStyle(
        resolveCarEngineProfile(
          this.currentGarageSpec.id,
          this.currentGarageSpec.bodyStyle,
          this.currentGarageConfig?.engineSound,
        ),
      );
      if (!this.garageDynoState) {
        const stats = computeEffectiveStats(
          this.currentGarageSpec,
          this.currentGarageConfig ?? getDefaultCarConfig(this.currentGarageSpec.id),
        );
        this.garageDynoState = createMenuDynoState(stats.topSpeedKmh, stats.accel, stats.nitrous);
      }
    }
    this.emitGarageDyno(true);
  }

  public triggerGarageDynoAction(action: 'reset' | 'rev') {
    if (action === 'reset') {
      this.garageDynoAutoPull = false;
      this.garageDynoGasHeld = false;
      this.garageDynoNosHeld = false;
      this.garageDynoBackfireTimer = 0;
      if (this.currentGarageSpec) {
        const stats = computeEffectiveStats(
          this.currentGarageSpec,
          this.currentGarageConfig ?? getDefaultCarConfig(this.currentGarageSpec.id),
        );
        this.garageDynoState = createMenuDynoState(stats.topSpeedKmh, stats.accel, stats.nitrous);
      } else {
        this.garageDynoState = null;
      }
      if (this.garageCar) {
        this.garageCar.bodyGroup.rotation.x = 0;
      }
      this.emitGarageDyno(true);
      return;
    }

    const profile = resolveCarEngineProfile(
      this.currentGarageSpec?.id,
      this.currentGarageSpec?.bodyStyle,
      this.currentGarageConfig?.engineSound,
    );
    soundEngine.triggerGarageRev(profile);
    this.garageDynoBackfireTimer = 0.25;
  }

  public showGarageCar(spec: CarSpec, config: GarageCarConfig) {
    const wasInGarage = this.mode === 'garage';
    const sameCar = wasInGarage && this.currentGarageSpec?.id === spec.id;
    this.currentGarageSpec = spec;
    this.currentGarageConfig = config;
    const stats = computeEffectiveStats(spec, config);
    if (sameCar && this.garageDynoActive && this.garageDynoState) {
      this.garageDynoState.topTargetKmh = Math.max(180, stats.topSpeedKmh);
      this.garageDynoState.accelStat = stats.accel;
      this.garageDynoState.nitroStat = stats.nitrous;
    } else {
      this.garageDynoState = createMenuDynoState(stats.topSpeedKmh, stats.accel, stats.nitrous);
    }

    this.clearRaceEntities();
    this.clearSpeedStreaks();
    this.nitrousTrail.clear();
    this.mode = 'garage';
    this.paused = false;
    this.introTimer = 0;
    this.outroActive = false;
    this.outroOutcome = null;
    soundEngine.setCarStyle(resolveCarEngineProfile(spec.id, spec.bodyStyle, config.engineSound));
    if (!this.garageDynoActive) {
      soundEngine.stopRaceLoops();
    }
    if (this.heliGroup) this.heliGroup.visible = false;
    this.rainMesh.visible = false;
    if (this.skyDomeMesh) this.skyDomeMesh.visible = false;

    this.scene.background = new THREE.Color('#0E1320');
    this.scene.fog = new THREE.FogExp2('#0E1320', 0.013);
    this.scene.environment = this.garageEnvMap;
    this.scene.environmentIntensity = 1.28;
    this.hemiLight.color.set('#BAE6FD');
    this.hemiLight.groundColor.set('#1E293B');
    this.hemiLight.intensity = 1.08;
    this.sunLight.color.set('#FFFFFF');
    this.sunLight.intensity = 2.35;
    this.renderer.toneMappingExposure = 1.14;

    if (this.track) {
      this.scene.remove(this.track.group);
      this.track.dispose();
      this.track = null;
    }

    if (this.garageShowroom) {
      this.garageShowroom.group.visible = true;
      this.garageShowroom.setMood(this.garageLightingMood);
    }
    this.garageMainLight.visible = true;
    this.garageRimLight.visible = true;

    if (this.garageCar) {
      this.scene.remove(this.garageCar.root);
      this.garageCar.dispose();
      this.garageCar = null;
    }

    this.garageCar = buildCarMesh({
      spec,
      paintHex: config.paintHex,
      livery: config.livery,
      rimStyle: config.rimStyle,
      shadowTexture: this.shadowTexture,
      maxAnisotropy: this.maxAnisotropy,
      isSoftwareGl: this.isSoftwareGl,
      upgradeLevels: config,
      customConfig: config,
      isPlayer: true,
    });
    this.garageCar.root.position.set(0, 0.030, 0);
    this.scene.add(this.garageCar.root);
    this.applyGarageShowcaseVisuals();

    this.sunLight.position.set(12, 16, 12);
    this.sunLight.target.position.set(0, 0.7, 0);
    if (!wasInGarage) {
      this.camera.fov = 44;
      this.camera.updateProjectionMatrix();
      this.garageCamDist = 7.6;
      this.garageCamHeight = 2.25;
      this.garageCamLookY = 0.78;
      this.garageCamAngle = this.garageOrbitAngle;
      const snapX = Math.sin(this.garageCamAngle) * this.garageCamDist;
      const snapZ = Math.cos(this.garageCamAngle) * this.garageCamDist;
      this.camera.position.set(snapX, this.garageCamHeight, snapZ);
      this.camera.lookAt(0, this.garageCamLookY, 0);
    }
    this.updateGarage(0.016);
    if (!this.isSoftwareGl && this.composer && this.bloomEnabled) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
    this.emitGarageDyno(true);
  }

  public startRace(params: RaceStartParams) {
    this.garageDynoActive = false;
    this.garageDynoGasHeld = false;
    this.garageDynoAutoPull = false;
    this.garageDynoNosHeld = false;
    this.clearRaceEntities();
    this.resetInput();
    if (this.garageCar) {
      this.scene.remove(this.garageCar.root);
      this.garageCar.dispose();
      this.garageCar = null;
    }
    if (this.garageShowroom) {
      this.garageShowroom.group.visible = false;
    }
    this.garageMainLight.visible = false;
    this.garageRimLight.visible = false;
    if (this.track) {
      this.scene.remove(this.track.group);
      this.track.dispose();
      this.track = null;
    }

    const trackMeta = TRACKS.find((t) => t.id === params.trackId);
    const resolvedEnv: Exclude<EnvironmentId, 'auto'> =
      params.environment && params.environment !== 'auto'
        ? params.environment
        : params.mission
          ? params.mission.environment
          : params.mode === 'blacklist' && params.rival
            ? params.rival.environment
            : (trackMeta?.defaultEnv ?? 'golden_dusk');
    this.applyRaceEnvironment(resolvedEnv);

    const isPursuitMission = params.mission?.type === 'pursuit_milestone';
    this.patrolsEnabled =
      params.mode === 'drift'
        ? false
        : params.mode === 'pursuit' || isPursuitMission
          ? true
          : this.policeEnabledSetting &&
            (params.mode === 'freeroam' ? true : (params.patrolsEnabled ?? true));
    this.shortcutsTaken = 0;

    for (let i = 0; i < this.skidCount; i++) {
      _dummy.scale.set(0, 0, 0);
      _dummy.updateMatrix();
      this.skidMesh.setMatrixAt(i, _dummy.matrix);
    }
    this.skidMesh.instanceMatrix.needsUpdate = true;
    this.clearDebris();

    this.raceParams = params;
    this.mode = 'race';
    this.paused = false;
    this.outroActive = false;
    this.outroTimer = 0;
    this.outroOutcome = null;
    this.track = buildTrack(params.trackId, this.maxAnisotropy, resolvedEnv);
    this.scene.add(this.track.group);
    this.minimapShortcutsCached = this.track.shortcuts.map((sc) => sc.minimapPoints);
    this.prevActiveRainCount = this.rainCount;
    this.baseRoadRoughness = this.track.roadMat.roughness;
    this.baseRoadMetalness = this.track.roadMat.metalness;
    this.weatherSnap.roadWetness =
      this.weatherMode === 'rain' ? 0.85 : this.weatherMode === 'clear' ? 0 : resolvedEnv === 'overcast_rain' ? 0.72 : 0;
    this.weatherSnap.timeOfDayPhase = getInitialTimePhaseForEnv(resolvedEnv);
    evaluateWeatherAndTime(
      this.weatherMode,
      this.activeEnvironment,
      0,
      this.dynamicDayNight,
      this.weatherSnap.roadWetness,
      0.016,
      this.weatherSnap,
    );
    this.lastNotifiedWeather = this.weatherSnap.activeWeather;
    this.initialAmbientBrightness = this.weatherSnap.ambientBrightness;
    this.takedownCamTimer = 0;
    this.chopperSweepClock = 0;
    this.policeLosActive = false;
    this.inCooldownZone = false;
    this.losBrokenTimer = 0;
    this.rebuildRacingLineMesh();

    this.introDuration = 3.0;
    this.introTimer = params.mode === 'freeroam' ? 0 : this.introDuration;
    this.countdownTimer = params.mode === 'freeroam' ? 0 : 3.2;
    this.lastCountdownInt = 4;
    this.raceElapsedMs = 0;
    this.currentLapStartMs = 0;
    this.bestLapMs = 0;
    this.nitrous = 65;
    this.speedbreaker = 100;
    this.isSpeedbreaker = false;
    this.isDrifting = false;
    this.driftHoldSec = 0;
    this.driftTimeTotalSec = 0;
    this.airTimeTotalSec = 0;
    this.smashablesHit = 0;
    this.driftBoostTimer = 0;
    this.upshiftKickTimer = 0;
    this.isSlipstreaming = false;
    this.slingshotState = createSlipstreamSlingshotState();
    this.styleComboState = createStyleComboState();
    this.spikedTimer = 0;
    this.inServiceBay = false;
    this.serviceBayAnnounced = false;
    this.playerOnCurb = false;
    this.playerNearBarrier = false;
    this.currentWallScrape = 0;
    this.speedTrapFlashTimer = 0;
    this.gridRevRpm = 0.22;
    this.steerInputSmooth = 0;
    this.lastPlayerGear = 0;
    this.backfireTimer = -0.5;
    const initDiff = this.getRaceDifficulty();
    const driftTargetInit = params.mission?.targetDriftScore ?? getQuickDriftTargetScore(initDiff);
    const driftDurInitMs = params.mission?.driftTimeLimitSec
      ? params.mission.driftTimeLimitSec * 1000
      : getDriftTimeLimitMs(driftTargetInit);
    this.driftChain = createDriftChainState(driftTargetInit, driftDurInitMs);
    this.tollboothTimeLeftMs =
      params.mode === 'tollbooth'
        ? initDiff === 'Expert'
          ? 22500
          : initDiff === 'Hard'
            ? 24000
            : 26000
        : 0;
    this.tollboothCheckpoint = 0;
    this.tollboothTotal = 8;
    this.sessionBounty = 0;
    this.copsTakedowns = 0;
    this.roadblocksBreachedCount = 0;
    this.nearMissCount = 0;
    this.nearMissCombo = 0;
    this.nearMissComboTimer = 0;
    this.speedTrapBestKmh = 0;
    this.recklessInfractionTimer = 0;
    this.evadeProgress = 0;
    this.bustProgress = 0;
    this.nextRoadblockCooldown = 11;
    this.copSpawnTimer = 2.8;
    this.jammerCharge = 100;
    this.jammerCloakTimer = 0;
    this.chopperJammedTimer = 0;
    this.boostPadTimer = 0;
    this.pickupsCollected = 0;
    this.shortcutEscapeCooldown = 0;
    this.baySwapCooldowns = this.track.cooldownZones.map(() => 0);
    this.radioDispatch = null;
    this.perfFrameAccumMs = 0;
    this.perfFrameSamples = 0;
    this.physicsAccumulator = 0;
    this.lastPhysicsMs = 0;
    this.lastSubsteps = 0;
    this.vehicleDynamics = createVehicleDynamicsState();
    this.playerHeaveOffset = 0;
    this.playerPrevHeaveOffset = 0;
    this.playerHeaveSmooth = 0;
    this.playerHubDrops = [0, 0, 0, 0];
    this.playerLatLeanSmooth = 0;
    this.camDriftSwing = 0;
    this.camApexShift = 0;
    this.camRollTilt = 0;
    const camSpecInit = CAMERA_MODE_SPECS[this.cameraMode];
    this.camDistSmooth = camSpecInit.isFirstPerson ? CAMERA_MODE_SPECS.chase_far.baseDist : camSpecInit.baseDist;
    this.camHeightSmooth = camSpecInit.isFirstPerson ? CAMERA_MODE_SPECS.chase_far.baseHeight : camSpecInit.baseHeight;
    this.playerWheelspinIntensity = 0;
    this.playerPerfScore = 0.55;
    this.playerCrashPenalty = 0;
    this.cachedObjectiveKey = '';
    this.hitstopTimer = 0;
    this.wasNosActive = false;
    this.lastOvertakeTickMs = 0;
    this.sectorSplits = createSectorSplitState();
    this.resetShockwaves();
    resetFramePacer(this.framePacer, performance.now());

    this.activeMusicTrackName = musicEngine.getTrackTitle(params.trackId);
    soundEngine.setCarStyle(
      resolveCarEngineProfile(params.playerSpec.id, params.playerSpec.bodyStyle, params.playerConfig.engineSound),
    );
    musicEngine.startTrack(params.trackId);
    this.activeMusicTrackName = musicEngine.getCurrentTrackLabel();

    this.updateTollboothBeacons();

    if (params.mode === 'pursuit') {
      this.pursuitState = 'pursuit';
      this.heatLevel = Math.max(1, params.mission?.minHeat ? Math.min(2, params.mission.minHeat) : 1);
      this.highestHeat = this.heatLevel;
      this.pushCallout(
        params.mission
          ? `${params.mission.title.toUpperCase()} — HIT MILESTONES & EVADE`
          : `HEAT LEVEL ${this.heatLevel} — OUTRUN ROCKPORT PD`,
        'red',
      );
      this.pushRadio('Dispatch: All units, suspect sighted! Box them in and authorize spike strips.');
    } else if (params.mode === 'freeroam') {
      this.pursuitState = 'none';
      this.heatLevel = 1;
      this.highestHeat = 1;
      this.pushCallout('FREE ROAM — HIT RAMPS, SPEED TRAPS OR PROVOKE PD', 'amber');
    } else if (params.mode === 'tollbooth') {
      this.pursuitState = 'none';
      this.heatLevel = 1;
      this.highestHeat = 1;
      this.pushCallout('TOLLBOOTH TRIAL — CLEAR ALL 8 GATES ON TIGHT SPLITS', 'cyan');
    } else if (params.mode === 'speedtrap') {
      this.pursuitState = 'none';
      this.heatLevel = 1;
      this.highestHeat = 1;
      const targetTxt = params.mission?.targetSpeedtrapKmh
        ? `BEAT PACK & HIT ${params.mission.targetSpeedtrapKmh} KM/H TOTAL`
        : 'HIGHEST CUMULATIVE RADAR SPEED WINS';
      this.pushCallout(`SPEEDTRAP SHOWDOWN — ${targetTxt}`, 'cyan');
    } else if (params.mode === 'drift') {
      this.pursuitState = 'none';
      this.heatLevel = 1;
      this.highestHeat = 1;
      this.pushCallout(
        `DRIFT SHOWDOWN — BANK ${this.driftChain.targetScore.toLocaleString()} PTS CLEANLY`,
        'amber',
      );
    } else {
      this.pursuitState = 'none';
      this.heatLevel = 1;
      this.highestHeat = 1;
      if (params.mode === 'blacklist' && params.rival) {
        this.pushCallout(`BLACKLIST #${params.rival.rank} DUEL VS ${params.rival.alias}`, 'amber');
        this.pushRadio(`${params.rival.alias}: "${params.rival.quote}"`);
      } else if (params.mode === 'sprint') {
        this.pushCallout(
          params.mission ? `${params.mission.title.toUpperCase()} — 1-LAP SPRINT` : 'ROCKPORT 1-LAP SPRINT — BEAT THE PACK',
          'amber',
        );
      } else if (params.mode === 'knockout') {
        this.pushCallout('LAP KNOCKOUT — LAST PLACE ELIMINATED EACH LAP', 'red');
      } else {
        this.pushCallout(
          params.mission ? `${params.mission.title.toUpperCase()} — TAKE P1` : 'ROCKPORT CIRCUIT — BEAT THE PACK',
          'amber',
        );
      }
    }

    const totalLaps = this.getTotalLaps();
    const raceDiff = this.getRaceDifficulty();
    this.adaptiveAiState = loadAdaptiveAiState();
    const isPackRace =
      params.mode === 'circuit' ||
      params.mode === 'sprint' ||
      params.mode === 'knockout' ||
      params.mode === 'speedtrap';
    // AI spawns slightly ahead off the line so the player has to catch up rather than breaking away
    const playerBackRow = raceDiff === 'Hard' || raceDiff === 'Expert';
    const isDuel = params.mode === 'blacklist' && Boolean(params.rival);
    const playerSlot = isPackRace ? (playerBackRow ? 3 : 2) : isDuel ? 1 : 0;
    const playerGrid = getStartingGridSlotPose(this.track, playerSlot);
    const startHeading = playerGrid.heading;
    this.camHeading = startHeading;

    const playerVisual = buildCarMesh({
      spec: params.playerSpec,
      paintHex: params.playerConfig.paintHex,
      livery: params.playerConfig.livery,
      rimStyle: params.playerConfig.rimStyle,
      shadowTexture: this.shadowTexture,
      maxAnisotropy: this.maxAnisotropy,
      isSoftwareGl: this.isSoftwareGl,
      isPlayer: true,
      showRamBar: this.patrolsEnabled,
      upgradeLevels: params.playerConfig,
      customConfig: params.playerConfig,
    });
    const laneGridX = Math.min(3.15, this.track.roadHalfWidth * 0.28);
    const playerStartPos = playerGrid.position.clone();
    playerStartPos.y += ROAD_SURFACE_OFFSET;
    playerVisual.root.position.copy(playerStartPos);
    setAlignedObjectRotation(
      playerVisual.root,
      playerGrid.slopePitch,
      playerGrid.bankAngle,
      playerGrid.tangent.x,
      playerGrid.tangent.z,
      startHeading,
    );
    this.scene.add(playerVisual.root);

    this.player = {
      id: 'player',
      name: 'YOU',
      isPlayer: true,
      spec: params.playerSpec,
      visual: playerVisual,
      spawnSlot: playerSlot,
      spawnIdx: playerGrid.sampleIdx,
      spawnLane: playerGrid.lateralOffset,
      pos: playerStartPos,
      prevPos: playerStartPos.clone(),
      heading: startHeading,
      prevHeading: startHeading,
      slopePitch: playerGrid.slopePitch,
      prevSlopePitch: playerGrid.slopePitch,
      bankRoll: playerGrid.bankAngle,
      prevBankRoll: playerGrid.bankAngle,
      slopeTangentX: playerGrid.tangent.x,
      slopeTangentZ: playerGrid.tangent.z,
      forwardSpeed: 0,
      lateralSpeed: 0,
      steerAngle: 0,
      pitch: 0,
      prevPitch: 0,
      roll: 0,
      prevRoll: 0,
      airHeight: 0,
      prevAirHeight: 0,
      verticalVel: 0,
      lastLandingVelMps: 0,
      airTimeTotal: 0,
      shuntCooldown: 0,
      copSlowdownTimer: 0,
      activeShortcutId: null,
      reachedShortcutCore: false,
      shortcutPassCooldown: 0,
      trackIdx: playerGrid.sampleIdx,
      progress: playerGrid.progress,
      lap: 0,
      totalProgress: playerGrid.progress - 1,
      laneTarget: playerGrid.lateralOffset,
      aiSkill: 1,
      finished: false,
      knockedOut: false,
      busted: false,
      bustProgress: 0,
      finishTimeMs: 0,
      currentLapStartMs: 0,
      lapTimesMs: [],
      speedTrapTotalKmh: 0,
      speedTrapHits: 0,
      trapCooldowns: this.track.speedTraps.map(() => 0),
      frontDamage: 0,
      rearDamage: 0,
      sideDamage: 0,
      alignmentSign: 0,
      detachedHood: false,
      detachedFrontBumper: false,
      detachedRearBumper: false,
      detachedSpoiler: false,
      damageState: createVehicleDamageState(),
    };
    this.racers.push(this.player);

    if (params.mode === 'blacklist' && params.rival) {
      const rivalSpec = CARS.find((c) => c.id === params.rival!.carId) ?? CARS[1];
      const bossSlot = 0;
      const bossGrid = getStartingGridSlotPose(this.track, bossSlot);
      const bossInitialSkill = clampSkillForDifficulty(
        raceDiff,
        this.adaptiveAiState.skills[raceDiff] + 0.02,
      );
      const bossBrain = createAiBrainState(
        0,
        rivalSpec,
        params.playerConfig,
        raceDiff,
        params.mission?.aiTierBoost ??
          (raceDiff === 'Easy' ? 0 : raceDiff === 'Medium' ? 1 : 2),
        true,
        bossGrid.lateralOffset,
        this.tuning,
        this.assists,
        this.activeEnvironment,
        params.trackId,
        bossInitialSkill,
      );
      const rivalVisual = buildCarMesh({
        spec: rivalSpec,
        paintHex: params.rival.paintHex,
        livery: params.rival.livery,
        rimStyle: 'black',
        shadowTexture: this.shadowTexture,
        maxAnisotropy: this.maxAnisotropy,
        isSoftwareGl: this.isSoftwareGl,
        upgradeLevels: bossBrain.simConfig,
      });
      const bossHeading = bossGrid.heading;
      const rPos = bossGrid.position.clone();
      rPos.y += ROAD_SURFACE_OFFSET;
      rivalVisual.root.position.copy(rPos);
      setAlignedObjectRotation(
        rivalVisual.root,
        bossGrid.slopePitch,
        bossGrid.bankAngle,
        bossGrid.tangent.x,
        bossGrid.tangent.z,
        bossHeading,
      );
      this.scene.add(rivalVisual.root);

      this.racers.push({
        id: 'rival_boss',
        name: params.rival.alias,
        isPlayer: false,
        spec: rivalSpec,
        visual: rivalVisual,
        spawnSlot: bossSlot,
        spawnIdx: bossGrid.sampleIdx,
        spawnLane: bossGrid.lateralOffset,
        brain: bossBrain,
        pos: rPos,
        prevPos: rPos.clone(),
        heading: bossHeading,
        prevHeading: bossHeading,
        slopePitch: bossGrid.slopePitch,
        prevSlopePitch: bossGrid.slopePitch,
        bankRoll: bossGrid.bankAngle,
        prevBankRoll: bossGrid.bankAngle,
        slopeTangentX: bossGrid.tangent.x,
        slopeTangentZ: bossGrid.tangent.z,
        forwardSpeed: 0,
        lateralSpeed: 0,
        steerAngle: 0,
        pitch: 0,
        prevPitch: 0,
        roll: 0,
        prevRoll: 0,
        airHeight: 0,
        prevAirHeight: 0,
        verticalVel: 0,
        lastLandingVelMps: 0,
        airTimeTotal: 0,
        shuntCooldown: 0,
        copSlowdownTimer: 0,
        activeShortcutId: null,
        reachedShortcutCore: false,
        shortcutPassCooldown: 0,
        trackIdx: bossGrid.sampleIdx,
        progress: bossGrid.progress,
        lap: 0,
        totalProgress: bossGrid.progress - 1,
        laneTarget: bossGrid.lateralOffset,
        aiSkill: bossBrain.skill,
        finished: false,
        knockedOut: false,
        busted: false,
        bustProgress: 0,
        finishTimeMs: 0,
        currentLapStartMs: 0,
        lapTimesMs: [],
        speedTrapTotalKmh: 0,
        speedTrapHits: 0,
        trapCooldowns: this.track.speedTraps.map(() => 0),
        frontDamage: 0,
        rearDamage: 0,
        sideDamage: 0,
        alignmentSign: 0,
        detachedHood: false,
        detachedFrontBumper: false,
        detachedRearBumper: false,
        detachedSpoiler: false,
        damageState: createVehicleDamageState(),
      });
    } else if (
      params.mode === 'circuit' ||
      params.mode === 'sprint' ||
      params.mode === 'knockout' ||
      params.mode === 'speedtrap'
    ) {
      const defaultBoost = raceDiff === 'Easy' ? 0 : raceDiff === 'Medium' ? 1 : raceDiff === 'Hard' ? 2 : 3;
      const aiTierBoost = params.mission?.aiTierBoost ?? defaultBoost;
      const playerTierFloor = Math.max(
        0,
        (params.playerSpec.tier - 1) * 3 - (raceDiff === 'Easy' ? 2 : raceDiff === 'Medium' ? 1 : 0),
      );
      const poolSpread = raceDiff === 'Easy' ? 0 : raceDiff === 'Medium' ? 1 : aiTierBoost * 2;
      const startPoolIdx = Math.min(12, Math.max(poolSpread, playerTierFloor));
      const aiPool = BLACKLIST_RIVALS.slice(startPoolIdx, startPoolIdx + 3);
      const aiSlots = playerBackRow ? [0, 1, 2] : [0, 1, 3];
      aiPool.forEach((r, i) => {
        const slotIdx = aiSlots[i] ?? i;
        const slotGrid = getStartingGridSlotPose(this.track!, slotIdx);
        const aiSpec = CARS.find((c) => c.id === r.carId) ?? CARS[0];
        const slotSkillJitter = i === 0 ? 0.02 : i === 1 ? 0 : -0.02;
        const aiInitialSkill = clampSkillForDifficulty(
          raceDiff,
          this.adaptiveAiState.skills[raceDiff] + slotSkillJitter,
        );
        const aiBrain = createAiBrainState(
          i,
          aiSpec,
          params.playerConfig,
          raceDiff,
          aiTierBoost,
          false,
          slotGrid.lateralOffset,
          this.tuning,
          this.assists,
          this.activeEnvironment,
          params.trackId,
          aiInitialSkill,
        );
        const aiVisual = buildCarMesh({
          spec: aiSpec,
          paintHex: r.paintHex,
          livery: r.livery,
          rimStyle: 'chrome',
          shadowTexture: this.shadowTexture,
          maxAnisotropy: this.maxAnisotropy,
          isSoftwareGl: this.isSoftwareGl,
          upgradeLevels: aiBrain.simConfig,
        });
        const aPos = slotGrid.position.clone();
        aPos.y += ROAD_SURFACE_OFFSET;
        const aHead = slotGrid.heading;
        aiVisual.root.position.copy(aPos);
        setAlignedObjectRotation(
          aiVisual.root,
          slotGrid.slopePitch,
          slotGrid.bankAngle,
          slotGrid.tangent.x,
          slotGrid.tangent.z,
          aHead,
        );
        this.scene.add(aiVisual.root);

        this.racers.push({
          id: `ai_${i}`,
          name: r.alias,
          isPlayer: false,
          spec: aiSpec,
          visual: aiVisual,
          spawnSlot: slotIdx,
          spawnIdx: slotGrid.sampleIdx,
          spawnLane: slotGrid.lateralOffset,
          brain: aiBrain,
          pos: aPos,
          prevPos: aPos.clone(),
          heading: aHead,
          prevHeading: aHead,
          slopePitch: slotGrid.slopePitch,
          prevSlopePitch: slotGrid.slopePitch,
          bankRoll: slotGrid.bankAngle,
          prevBankRoll: slotGrid.bankAngle,
          slopeTangentX: slotGrid.tangent.x,
          slopeTangentZ: slotGrid.tangent.z,
          forwardSpeed: 0,
          lateralSpeed: 0,
          steerAngle: 0,
          pitch: 0,
          prevPitch: 0,
          roll: 0,
          prevRoll: 0,
          airHeight: 0,
          prevAirHeight: 0,
          verticalVel: 0,
          lastLandingVelMps: 0,
          airTimeTotal: 0,
          shuntCooldown: 0,
          copSlowdownTimer: 0,
          activeShortcutId: null,
          reachedShortcutCore: false,
          shortcutPassCooldown: 0,
          trackIdx: slotGrid.sampleIdx,
          progress: slotGrid.progress,
          lap: 0,
          totalProgress: slotGrid.progress - 1,
          laneTarget: slotGrid.lateralOffset,
          aiSkill: aiBrain.skill,
          finished: false,
          knockedOut: false,
          busted: false,
          bustProgress: 0,
          finishTimeMs: 0,
          currentLapStartMs: 0,
          lapTimesMs: [],
          speedTrapTotalKmh: 0,
          speedTrapHits: 0,
          trapCooldowns: this.track!.speedTraps.map(() => 0),
          frontDamage: 0,
          rearDamage: 0,
          sideDamage: 0,
          alignmentSign: 0,
          detachedHood: false,
          detachedFrontBumper: false,
          detachedRearBumper: false,
          detachedSpoiler: false,
          damageState: createVehicleDamageState(),
        });
      });
    }

    // Initialize AI Debug 3D lines (pre-allocated 6-point Line per AI racer)
    this.rebuildAiDebugLines();
    this.overtakeTracker = createOvertakeTrackerState(this.racers.length);

    // Initialize Rewind & Ghost System for this track + mode
    const raceRules = getDifficultyChallengeRules(raceDiff);
    this.rewindBuffer.clear();
    this.rewindsLeft = raceRules.rewindsAllowed;
    this.rewindImmunityTimer = 0;
    this.ghostRecorder.reset();
    this.ghostSavedThisRun = false;
    this.bestGhostForCurrentTrack = loadBestGhost(params.trackId, params.mode);
    this.ghostPlayback.load(this.bestGhostForCurrentTrack);
    if (this.bestGhostForCurrentTrack) {
      const ghostSpec =
        CARS.find((c) => c.id === this.bestGhostForCurrentTrack!.carId) ?? params.playerSpec;
      this.ghostCarMesh = buildGhostCarMesh(
        ghostSpec,
        this.shadowTexture,
        this.maxAnisotropy,
        this.isSoftwareGl,
        this.bestGhostForCurrentTrack.customConfig ??
          (ghostSpec.id === params.playerSpec.id ? params.playerConfig : undefined),
      );
      this.ghostCarMesh.root.visible = false;
      this.scene.add(this.ghostCarMesh.root);
    }

    const baseTrafficCount =
      params.mode === 'freeroam'
        ? 46
        : params.mode === 'pursuit'
          ? 38
          : params.mode === 'drift'
            ? 12
            : raceDiff === 'Easy'
              ? 26
              : 34;
    const trafficCount = Math.round(
      baseTrafficCount * (params.mode === 'drift' ? 1.0 : raceRules.trafficDensityMult),
    );
    const trafficOncoming = params.mode === 'drift' ? 0 : raceRules.oncomingTrafficFraction;
    this.spawnCivilianTraffic(trafficCount, trafficOncoming);

    if (params.mode === 'pursuit') {
      this.spawnPoliceCruiser(this.track.samples.length - 14, -laneGridX, false, false);
      this.spawnPoliceCruiser(52, laneGridX, false, false);
      if (this.heatLevel >= 2) {
        this.spawnPoliceCruiser(this.track.samples.length + 75, 0, false, false);
      }
    } else if (this.patrolsEnabled && params.mode !== 'tollbooth' && params.mode !== 'drift') {
      const patrolOffsets = [6, 48, 115, 210, 330, 470];
      const nSamples = this.track.samples.length;
      for (let i = 0; i < patrolOffsets.length; i++) {
        const sIdx = Math.round((patrolOffsets[i] / 720) * nSamples) % nSamples;
        const laneSign = i % 2 === 0 ? 1 : -1;
        this.spawnPoliceCruiser(sIdx, laneGridX * laneSign * (0.9 + (i % 3) * 0.25), false, false, false, true);
      }
    }

    this.camPos.copy(playerStartPos).addScaledVector(playerGrid.tangent, -5.8).add(new THREE.Vector3(0, 2.25, 0));
    this.camLook.copy(playerStartPos).addScaledVector(playerGrid.tangent, 22).add(new THREE.Vector3(0, 1.05, 0));
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
    this.camera.fov = 65;
    this.camera.updateProjectionMatrix();

    // Pre-compile track, cars, traffic, and police shaders before first frame to avoid mid-race stutter
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }
    resetFramePacer(this.framePacer, performance.now());

    this.emitTelemetry(totalLaps, true);
  }

  private updateTollboothBeacons() {
    if (!this.track) return;
    const isToll = this.raceParams?.mode === 'tollbooth';
    const nextIdx = this.tollboothCheckpoint % 4;
    this.track.tollbooths.forEach((gate, i) => {
      if (!isToll) {
        gate.beaconMat.color.set('#38BDF8');
        gate.beaconMat.emissive.set('#0EA5E9');
        gate.beaconMat.emissiveIntensity = 1.4;
      } else if (i === nextIdx) {
        gate.beaconMat.color.set('#FDE047');
        gate.beaconMat.emissive.set('#F59E0B');
        gate.beaconMat.emissiveIntensity = 4.6;
      } else {
        gate.beaconMat.color.set('#1E293B');
        gate.beaconMat.emissive.set('#0F172A');
        gate.beaconMat.emissiveIntensity = 0.4;
      }
    });
  }

  private spawnCivilianTraffic(count: number, oncomingFraction = 0) {
    if (!this.track) return;
    const totalSamples = this.track.samples.length;
    const slots = generateTrafficSpawnSlots(count, totalSamples, this.track.roadHalfWidth, oncomingFraction);

    for (let i = 0; i < slots.length; i++) {
      const slot = slots[i];
      const s = this.track.samples[slot.trackIdx];
      const spec = CARS[slot.specIndex] ?? CARS[0];
      const visual = buildCarMesh({
        spec,
        paintHex: slot.paintHex,
        livery: 'clean',
        rimStyle: i % 3 === 0 ? 'black' : 'chrome',
        shadowTexture: this.shadowTexture,
        maxAnisotropy: this.maxAnisotropy,
        isSoftwareGl: this.isSoftwareGl,
        isTraffic: true,
        isTrafficTruck: slot.isTruck,
      });

      const pos = s.point.clone().addScaledVector(s.right, slot.laneOffset);
      pos.y += ROAD_SURFACE_OFFSET + slot.laneOffset * Math.sin(s.bankAngle);
      const heading = slot.isOncoming
        ? Math.atan2(s.tangent.x, s.tangent.z)
        : Math.atan2(-s.tangent.x, -s.tangent.z);
      visual.root.position.copy(pos);
      setAlignedObjectRotation(visual.root, s.slopePitch, s.bankAngle, s.tangent.x, s.tangent.z, heading);
      this.scene.add(visual.root);

      this.traffic.push({
        id: i,
        visual,
        pos,
        prevPos: pos.clone(),
        heading,
        prevHeading: heading,
        speed: slot.cruiseSpeedMs,
        cruiseSpeed: slot.cruiseSpeedMs,
        trackIdx: slot.trackIdx,
        laneOffset: slot.laneOffset,
        isTruck: slot.isTruck,
        isOncoming: slot.isOncoming,
        knockLatVel: 0,
        nearMissCooldown: 0,
        hitCooldown: 0,
        slopePitch: s.slopePitch,
        prevSlopePitch: s.slopePitch,
        bankAngle: s.bankAngle,
        prevBankAngle: s.bankAngle,
        slopeTangentX: s.tangent.x,
        slopeTangentZ: s.tangent.z,
        airHeight: 0,
        verticalVel: 0,
      });
    }
  }

  private spawnPoliceCruiser(
    trackIdx: number,
    laneOffset: number,
    isRoadblock: boolean,
    isRhino: boolean,
    isHeadOn = false,
    patrolling = false,
  ) {
    if (!this.track) return;
    const copSpec = isRhino
      ? { ...CARS[2], dimensions: { width: 2.25, height: 1.72, length: 4.9, wheelRadius: 0.44 } }
      : CARS[1];

    const visual = buildCarMesh({
      spec: copSpec,
      paintHex: '#0F172A',
      livery: 'clean',
      rimStyle: 'black',
      shadowTexture: this.shadowTexture,
      maxAnisotropy: this.maxAnisotropy,
      isSoftwareGl: this.isSoftwareGl,
      isPolice: !isRhino,
      isRhino,
    });
    const idx = ((trackIdx % this.track.samples.length) + this.track.samples.length) % this.track.samples.length;
    const s = this.track.samples[idx];
    const maxLat = Math.max(4.5, this.track.roadHalfWidth - 1.4);
    const clampedLat = THREE.MathUtils.clamp(laneOffset, -maxLat, maxLat);
    const pos = s.point.clone().addScaledVector(s.right, clampedLat);
    pos.y += ROAD_SURFACE_OFFSET + clampedLat * Math.sin(s.bankAngle);
    const heading =
      Math.atan2(-s.tangent.x, -s.tangent.z) + (isRoadblock ? Math.PI / 2 : isHeadOn ? Math.PI : 0);

    visual.root.position.copy(pos);
    setAlignedObjectRotation(visual.root, s.slopePitch, s.bankAngle, s.tangent.x, s.tangent.z, heading);
    this.scene.add(visual.root);

    const heatSpec = HEAT_POLICE_SPECS[Math.max(1, Math.min(5, this.heatLevel))] ?? HEAT_POLICE_SPECS[1];
    const initSpeed = isRoadblock ? 0 : patrolling ? 23 : isHeadOn ? 50 : 38;
    const initVx = -Math.sin(heading) * initSpeed;
    const initVz = -Math.cos(heading) * initSpeed;

    this.cops.push({
      id: Math.floor(Math.random() * 100000),
      targetId: 'player',
      visual,
      pos,
      prevPos: pos.clone(),
      vx: initVx,
      vz: initVz,
      heading,
      prevHeading: heading,
      speed: initSpeed,
      massKg: isRhino ? heatSpec.rhinoMassKg : heatSpec.massKg,
      hitStunTimer: 0,
      trackIdx: idx,
      wrecked: false,
      wreckTimer: 0,
      isRoadblock,
      isRhino,
      isHeadOn,
      patrolling,
      aiHitCooldown: 0,
      flashPhase: Math.random() * 6,
      slopePitch: s.slopePitch,
      prevSlopePitch: s.slopePitch,
      bankAngle: s.bankAngle,
      prevBankAngle: s.bankAngle,
      slopeTangentX: s.tangent.x,
      slopeTangentZ: s.tangent.z,
      airHeight: 0,
      verticalVel: 0,
    });
  }

  private spawnSpikeStrip(trackIdx: number, lateralOffset = 0) {
    if (!this.track) return;
    const idx = ((trackIdx % this.track.samples.length) + this.track.samples.length) % this.track.samples.length;
    const s = this.track.samples[idx];
    const mesh = new THREE.Mesh(this.spikeGeo, this.spikeMat);
    const pos = s.point.clone().addScaledVector(s.right, lateralOffset);
    pos.y += ROAD_SURFACE_OFFSET + 0.06 + lateralOffset * Math.sin(s.bankAngle);
    mesh.position.copy(pos);
    mesh.rotation.y = Math.atan2(-s.tangent.x, -s.tangent.z);
    this.scene.add(mesh);
    this.spikeStrips.push({ pos, mesh, hit: false, trackIdx: idx });
  }

  private spawnRoadblockFlare(trackIdx: number, lateralOffset: number) {
    if (!this.track || !this.flareGeo || !this.flareMat) return;
    const idx = ((trackIdx % this.track.samples.length) + this.track.samples.length) % this.track.samples.length;
    const s = this.track.samples[idx];
    const mesh = new THREE.Mesh(this.flareGeo, this.flareMat);
    const pos = s.point.clone().addScaledVector(s.right, lateralOffset);
    pos.y += ROAD_SURFACE_OFFSET + 0.2 + lateralOffset * Math.sin(s.bankAngle);
    mesh.position.copy(pos);
    this.scene.add(mesh);
    this.roadblockFlares.push({ pos, mesh, trackIdx: idx });
  }

  private rebuildAiDebugLines() {
    for (let i = 0; i < this.aiDebugLines.length; i++) {
      const line = this.aiDebugLines[i];
      this.scene.remove(line);
      line.geometry.dispose();
      (line.material as THREE.Material).dispose();
    }
    this.aiDebugLines = [];

    if (this.racingLineMesh) {
      this.scene.remove(this.racingLineMesh);
      this.racingLineMesh.geometry.dispose();
      (this.racingLineMesh.material as THREE.Material).dispose();
      this.racingLineMesh = null;
    }

    const palette = ['#F59E0B', '#22D3EE', '#F43F5E', '#A855F7'];
    let colorIdx = 0;
    for (let i = 0; i < this.racers.length; i++) {
      const r = this.racers[i];
      if (r.isPlayer || !r.brain) continue;
      const geo = new THREE.BufferGeometry();
      const positions = new Float32Array(6 * 3);
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      const mat = new THREE.LineBasicMaterial({
        color: palette[colorIdx % palette.length],
        transparent: true,
        opacity: 0.92,
      });
      colorIdx++;
      const line = new THREE.Line(geo, mat);
      line.frustumCulled = false;
      line.visible = this.aiDebugVisible;
      this.scene.add(line);
      this.aiDebugLines.push(line);
    }
  }

  private rebuildRacingLineMesh() {
    if (this.racingLineMesh) {
      this.scene.remove(this.racingLineMesh);
      this.racingLineMesh.geometry.dispose();
      (this.racingLineMesh.material as THREE.Material).dispose();
      this.racingLineMesh = null;
    }
    if (!this.track || this.track.samples.length < 16) return;

    const samples = this.track.samples;
    const n = samples.length;
    const halfRibbonW = 0.62;
    const positions = new Float32Array(n * 2 * 3);
    const colors = new Float32Array(n * 2 * 3);
    const indices: number[] = [];

    for (let i = 0; i < n; i++) {
      const s = samples[i];
      const next = samples[(i + 8) % n];
      const dot = THREE.MathUtils.clamp(s.tangent.x * next.tangent.x + s.tangent.z * next.tangent.z, -1, 1);
      const turnSeverity = THREE.MathUtils.clamp((1 - dot) * 2.1, 0, 1);

      // Straight = cyan-emerald (#22D3EE), Medium corner = amber (#F59E0B), Heavy braking zone = red (#EF4444)
      let rC = 0.13;
      let gC = 0.83;
      let bC = 0.93;
      if (turnSeverity > 0.55) {
        rC = 0.94;
        gC = 0.24;
        bC = 0.24;
      } else if (turnSeverity > 0.22) {
        const t = (turnSeverity - 0.22) / 0.33;
        rC = THREE.MathUtils.lerp(0.13, 0.96, t);
        gC = THREE.MathUtils.lerp(0.83, 0.62, t);
        bC = THREE.MathUtils.lerp(0.93, 0.04, t);
      }

      const y = s.point.y + ROAD_SURFACE_OFFSET + 0.045;
      const lx = s.point.x - s.right.x * halfRibbonW;
      const lz = s.point.z - s.right.z * halfRibbonW;
      const rx = s.point.x + s.right.x * halfRibbonW;
      const rz = s.point.z + s.right.z * halfRibbonW;

      const v0 = i * 2;
      const v1 = i * 2 + 1;
      positions[v0 * 3] = lx;
      positions[v0 * 3 + 1] = y - halfRibbonW * Math.sin(s.bankAngle);
      positions[v0 * 3 + 2] = lz;
      positions[v1 * 3] = rx;
      positions[v1 * 3 + 1] = y + halfRibbonW * Math.sin(s.bankAngle);
      positions[v1 * 3 + 2] = rz;

      colors[v0 * 3] = rC;
      colors[v0 * 3 + 1] = gC;
      colors[v0 * 3 + 2] = bC;
      colors[v1 * 3] = rC;
      colors[v1 * 3 + 1] = gC;
      colors[v1 * 3 + 2] = bC;

      const ni = (i + 1) % n;
      const n0 = ni * 2;
      const n1 = ni * 2 + 1;
      indices.push(v0, n0, v1, v1, n0, n1);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();

    const mat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    this.racingLineMesh = new THREE.Mesh(geo, mat);
    this.racingLineMesh.visible = this.assists.racingLine;
    this.racingLineMesh.renderOrder = 2;
    this.scene.add(this.racingLineMesh);
  }

  private clearRaceEntities() {
    this.racers.forEach((r) => {
      this.scene.remove(r.visual.root);
      r.visual.dispose();
    });
    this.racers = [];
    this.player = null;

    if (this.ghostCarMesh) {
      this.scene.remove(this.ghostCarMesh.root);
      this.ghostCarMesh.dispose();
      this.ghostCarMesh = null;
    }

    for (let i = 0; i < this.aiDebugLines.length; i++) {
      const line = this.aiDebugLines[i];
      this.scene.remove(line);
      line.geometry.dispose();
      (line.material as THREE.Material).dispose();
    }
    this.aiDebugLines = [];

    this.cops.forEach((c) => {
      this.scene.remove(c.visual.root);
      c.visual.dispose();
    });
    this.cops = [];

    this.spikeStrips.forEach((sp) => {
      this.scene.remove(sp.mesh);
    });
    this.spikeStrips = [];

    this.roadblockFlares.forEach((fl) => {
      this.scene.remove(fl.mesh);
    });
    this.roadblockFlares = [];

    this.traffic.forEach((t) => {
      this.scene.remove(t.visual.root);
      t.visual.dispose();
    });
    this.traffic = [];
    this.clearSpeedStreaks();
    this.clearDebris();
    this.takedownCamTimer = 0;
    soundEngine.stopRaceLoops();
  }

  private clearSpeedStreaks() {
    for (let i = 0; i < this.speedStreakCount; i++) {
      this.speedStreaks[i].active = false;
      _dummy.scale.set(0, 0, 0);
      _dummy.updateMatrix();
      this.speedStreakMesh.setMatrixAt(i, _dummy.matrix);
    }
    this.speedStreakMesh.instanceMatrix.needsUpdate = true;
    this.nitrousTrail?.clear();
  }

  private clearDebris() {
    for (let i = 0; i < this.debrisCount; i++) {
      this.debrisPool[i].active = false;
      _dummy.scale.set(0, 0, 0);
      _dummy.updateMatrix();
      this.debrisMesh.setMatrixAt(i, _dummy.matrix);
    }
    this.debrisMesh.instanceMatrix.needsUpdate = true;
  }

  public setWeatherMode(mode: WeatherMode) {
    this.weatherMode = mode;
  }

  public setDynamicDayNight(enabled: boolean) {
    this.dynamicDayNight = enabled;
  }

  public setPoliceEnabled(enabled: boolean) {
    this.policeEnabledSetting = enabled;
    if (this.mode !== 'race' || !this.raceParams) return;
    const isPursuitRequired =
      this.raceParams.mode === 'pursuit' || this.raceParams.mission?.type === 'pursuit_milestone';
    if (isPursuitRequired) return;

    this.patrolsEnabled = enabled && (this.raceParams.mode === 'freeroam' ? true : (this.raceParams.patrolsEnabled ?? true));
    if (this.player?.visual.ramBarGroup) {
      this.player.visual.ramBarGroup.visible = this.patrolsEnabled;
    }
    if (!this.patrolsEnabled) {
      this.cops.forEach((c) => {
        this.scene.remove(c.visual.root);
        c.visual.dispose();
      });
      this.cops = [];
      this.spikeStrips.forEach((sp) => this.scene.remove(sp.mesh));
      this.spikeStrips = [];
      this.roadblockFlares.forEach((fl) => this.scene.remove(fl.mesh));
      this.roadblockFlares = [];
      this.pursuitState = 'none';
      this.evadeProgress = 0;
      this.bustProgress = 0;
      this.policeLosActive = false;
      if (this.heliGroup) this.heliGroup.visible = false;
      musicEngine.setPursuitIntensity(false, 1);
    }
  }

  public setPaused(paused: boolean) {
    this.paused = paused;
    musicEngine.setPaused(paused);
    if (paused) {
      this.resetInput();
      soundEngine.stopRaceLoops();
    } else {
      this.physicsAccumulator = 0;
      resetFramePacer(this.framePacer, performance.now());
    }
  }

  public setHandlingMode(mode: HandlingMode) {
    this.handlingMode = mode;
  }

  public setAssists(assists: AssistSettings) {
    this.assists = { ...assists };
    this.vehicleStepIn.assists = this.assists;
    if (this.racingLineMesh) {
      this.racingLineMesh.visible = this.assists.racingLine;
    }
  }

  public setPhysicsTuning(tuning: PhysicsTuningParams) {
    this.tuning = { ...tuning };
    this.vehicleStepIn.tuning = this.tuning;
  }

  public setAiSettings(settings: AiSettings) {
    this.aiSettings = { ...settings };
  }

  public setDifficultyMode(mode: DifficultyOverride) {
    this.difficultyMode = mode;
  }

  public setShowGhost(enabled: boolean) {
    this.showGhost = enabled;
    if (this.ghostCarMesh && !enabled) {
      this.ghostCarMesh.root.visible = false;
    }
  }

  public setSkipCountdownOnRestart(skip: boolean) {
    this.skipCountdownOnRestart = skip;
  }

  public setAiDebugVisible(visible: boolean) {
    this.aiDebugVisible = visible;
    for (let i = 0; i < this.aiDebugLines.length; i++) {
      this.aiDebugLines[i].visible = visible;
    }
  }

  public getBestGhostForTrack(): GhostRunData | null {
    return this.bestGhostForCurrentTrack;
  }

  public exportBestGhostJson(): string | null {
    return this.bestGhostForCurrentTrack ? exportGhostShareCode(this.bestGhostForCurrentTrack) : null;
  }

  public setControlBindings(bindings: ControlBindings) {
    this.controlBindings = bindings;
    this.resetInput();
  }

  public setTouchSteerAxis(axis: number) {
    this.touchSteerAxis = THREE.MathUtils.clamp(Number.isFinite(axis) ? axis : 0, -1, 1);
  }

  public setGraphicsQuality(quality: GraphicsQuality) {
    this.graphicsQuality = quality;
    const preset = GRAPHICS_QUALITY_PRESETS[quality];
    if (this.isSoftwareGl) {
      this.currentPixelRatio = 0.65;
      this.renderer.setPixelRatio(0.65);
      this.renderer.shadowMap.enabled = false;
      this.sunLight.castShadow = false;
      this.bloomEnabled = false;
      this.activeRainCount = Math.round(this.rainCount * 0.45);
      return;
    }

    this.currentPixelRatio = Math.min(window.devicePixelRatio || 1, preset.pixelRatioCap);
    this.renderer.setPixelRatio(this.currentPixelRatio);
    this.composer?.setPixelRatio(this.currentPixelRatio);
    this.renderer.shadowMap.enabled = preset.shadowsEnabled;
    this.sunLight.castShadow = preset.shadowsEnabled;
    this.bloomEnabled = preset.bloomEnabled;
    this.activeRainCount = Math.max(40, Math.round(this.rainCount * preset.rainDensityScale));
    this.perfFrameAccumMs = 0;
    this.perfFrameSamples = 0;
    this.handleResize();
  }

  public getGraphicsQuality(): GraphicsQuality {
    return this.graphicsQuality;
  }

  public setFpsMode(mode: FpsMode) {
    if (this.fpsMode === mode) return;
    this.fpsMode = mode;
    this.perfFrameAccumMs = 0;
    this.perfFrameSamples = 0;
    this.fpsFrameCount = 0;
    this.fpsAccumSec = 0;
    resetFramePacer(this.framePacer, performance.now());
    if (this.mode === 'race') {
      this.emitTelemetry(this.getTotalLaps(), true);
    }
  }

  public getFpsMode(): FpsMode {
    return this.fpsMode;
  }

  public setGarageCameraPreset(preset: GarageCameraPreset) {
    this.garageCameraPreset = preset;
    if (preset === 'front') this.garageOrbitAngle = Math.PI + 0.34;
    else if (preset === 'side') this.garageOrbitAngle = Math.PI * 0.5;
    else if (preset === 'rear') this.garageOrbitAngle = 0.34;
  }

  public setGarageLightingMood(mood: GarageLightingMood) {
    this.garageLightingMood = mood;
    this.applyGarageShowcaseVisuals();
  }

  public setGarageShowcaseState(opts: { autoSpin?: boolean; headlightsOn?: boolean }) {
    if (opts.autoSpin !== undefined) this.garageAutoSpin = opts.autoSpin;
    if (opts.headlightsOn !== undefined) this.garageHeadlightsOn = opts.headlightsOn;
    this.applyGarageShowcaseVisuals();
  }

  private applyGarageShowcaseVisuals() {
    if (this.mode !== 'garage') return;
    const mood = this.garageLightingMood;
    this.garageShowroom?.setMood(mood);
    if (mood === 'cyan') {
      this.garageMainLight.color.set('#E0F2FE');
      this.garageMainLight.intensity = 148;
      this.garageRimLight.color.set('#06B6D4');
      this.garageRimLight.intensity = 88;
      this.hemiLight.color.set('#BAE6FD');
      this.hemiLight.intensity = 1.12;
      this.scene.background = new THREE.Color('#09131F');
      this.scene.fog = new THREE.FogExp2('#09131F', 0.013);
    } else if (mood === 'crimson') {
      this.garageMainLight.color.set('#FFE4E6');
      this.garageMainLight.intensity = 146;
      this.garageRimLight.color.set('#EF4444');
      this.garageRimLight.intensity = 90;
      this.hemiLight.color.set('#FECACA');
      this.hemiLight.intensity = 1.05;
      this.scene.background = new THREE.Color('#190C11');
      this.scene.fog = new THREE.FogExp2('#190C11', 0.013);
    } else if (mood === 'stealth') {
      this.garageMainLight.color.set('#CBD5E1');
      this.garageMainLight.intensity = 104;
      this.garageRimLight.color.set('#6366F1');
      this.garageRimLight.intensity = 64;
      this.hemiLight.color.set('#94A3B8');
      this.hemiLight.intensity = 0.78;
      this.scene.background = new THREE.Color('#07090F');
      this.scene.fog = new THREE.FogExp2('#07090F', 0.016);
    } else {
      this.garageMainLight.color.set('#FFFBEB');
      this.garageMainLight.intensity = 144;
      this.garageRimLight.color.set('#22D3EE');
      this.garageRimLight.intensity = 76;
      this.hemiLight.color.set('#BAE6FD');
      this.hemiLight.intensity = 1.08;
      this.scene.background = new THREE.Color('#0E1320');
      this.scene.fog = new THREE.FogExp2('#0E1320', 0.013);
    }
    if (this.garageCar) {
      this.garageCar.headlightMat.emissiveIntensity = this.garageHeadlightsOn ? 2.8 : 0.15;
      if (this.garageCar.headlightBeamMat) {
        this.garageCar.headlightBeamMat.opacity = this.garageHeadlightsOn ? 0.68 : 0;
      }
      if (this.garageCar.brakeLightMat) {
        this.garageCar.brakeLightMat.emissiveIntensity = this.garageHeadlightsOn ? 1.8 : 0.25;
      }
    }
  }

  public skipIntro() {
    if (this.mode === 'race' && this.introTimer > 0 && !this.outroActive) {
      this.introTimer = 0;
      for (let i = 0; i < this.racers.length; i++) {
        this.racers[i].visual.bodyGroup.rotation.set(0, 0, 0);
      }
      if (this.player) {
        const p = this.player;
        p.visual.backfireFlames.forEach((f) => {
          f.visible = false;
        });
        const fwdX = -Math.sin(p.heading);
        const fwdZ = -Math.cos(p.heading);
        this.camPos.set(p.pos.x - fwdX * 6.35, p.pos.y + 2.55, p.pos.z - fwdZ * 6.35);
        this.camLook.set(p.pos.x + fwdX * 22, p.pos.y + 1.18, p.pos.z + fwdZ * 22);
      }
      soundEngine.triggerCountdownTick(false);
    }
  }

  public finishFreeroamEarly() {
    if (this.mode === 'race' && this.raceParams?.mode === 'freeroam' && !this.outroActive) {
      this.completeRace(false);
    }
  }

  public setCameraMode(mode: CameraMode, announce = false) {
    const next = normalizeCameraMode(mode);
    if (this.cameraMode === next && !announce) return;
    this.cameraMode = next;
    const spec = CAMERA_MODE_SPECS[next];
    if (!spec.isFirstPerson) {
      this.camDistSmooth = spec.baseDist;
      this.camHeightSmooth = spec.baseHeight;
    }
    if (announce) {
      this.pushCallout(`CAMERA: ${spec.label.toUpperCase()}`, 'cyan');
    }
  }

  public cycleCameraMode() {
    const next = getNextCameraMode(this.cameraMode);
    this.setCameraMode(next, true);
    this.callbacks.onCameraModeChange?.(next);
  }

  public setAeLookEnabled(enabled: boolean) {
    this.aeLookEnabled = enabled;
    this.input.left = false;
    this.input.right = false;
    this.lookLeft = false;
    this.lookRight = false;
    this.lookBack = false;
    this.lookYawOffset = 0;
  }

  public getAeLookEnabled(): boolean {
    return this.aeLookEnabled;
  }

  public skipMusicTrack(): string {
    const label = musicEngine.nextTrack();
    this.activeMusicTrackName = label;
    this.pushCallout(`MUSIC: ${label.toUpperCase()}`, 'cyan');
    return label;
  }

  public selectMusicTrack(index: number): string {
    const label = musicEngine.selectTrack(index);
    this.activeMusicTrackName = label;
    return label;
  }

  public resetPlayerToTrack() {
    if (!this.track || !this.player || this.mode !== 'race' || this.countdownTimer > 0) return;
    const p = this.player;
    const info = this.track.getClosestTrackInfo(p.pos.x, p.pos.z, p.trackIdx, p.pos.y);
    p.activeShortcutId = null;
    p.reachedShortcutCore = false;
    p.trackIdx = info.sample.index;
    p.pos.copy(info.sample.point);
    p.pos.y = info.sample.point.y + ROAD_SURFACE_OFFSET;
    p.prevPos.copy(p.pos);
    p.heading = Math.atan2(-info.sample.tangent.x, -info.sample.tangent.z);
    p.prevHeading = p.heading;
    p.lateralSpeed = 0;
    p.forwardSpeed = Math.min(Math.max(0, p.forwardSpeed), 18);
    p.airHeight = 0;
    p.prevAirHeight = 0;
    p.verticalVel = 0;
    this.physicsAccumulator = 0;
    this.camHeading = p.heading;
    const camSpecReset = CAMERA_MODE_SPECS[this.cameraMode];
    this.camDistSmooth = camSpecReset.isFirstPerson ? CAMERA_MODE_SPECS.chase_far.baseDist : camSpecReset.baseDist;
    this.camHeightSmooth = camSpecReset.isFirstPerson ? CAMERA_MODE_SPECS.chase_far.baseHeight : camSpecReset.baseHeight;
    p.visual.root.position.copy(p.pos);
    this.pushCallout('CAR RESET TO ROAD', 'amber');
  }

  public triggerEmpJammer(): boolean {
    if (
      this.mode !== 'race' ||
      this.paused ||
      this.outroActive ||
      this.introTimer > 0 ||
      this.countdownTimer > 0 ||
      !this.player ||
      !this.track ||
      this.jammerCharge < 100
    ) {
      return false;
    }

    const p = this.player;
    this.jammerCharge = 0;
    this.jammerCloakTimer = EMP_JAMMER_LOS_CLOAK_SEC;
    this.chopperJammedTimer = EMP_JAMMER_CHOPPER_BLIND_SEC;
    this.spikedTimer = 0;
    this.bustProgress = 0;

    this.spawnShockwave(p.pos.x, p.pos.y + 0.12, p.pos.z, '#06B6D4', 11.5, 0.52);
    this.spawnShockwave(p.pos.x, p.pos.y + 0.16, p.pos.z, '#D946EF', 8.2, 0.42);
    const empColors = ['#06B6D4', '#D946EF', '#FACC15', '#38BDF8'];
    for (let k = 0; k < 18; k++) {
      const ang = (k / 18) * Math.PI * 2;
      _v2.set(Math.cos(ang) * (7 + Math.random() * 6), 2.5 + Math.random() * 4.5, Math.sin(ang) * (7 + Math.random() * 6));
      this.spawnParticle(p.pos, _v2, empColors[k % empColors.length], 0.72, 0.52);
    }

    const empTargets = this.cops.map((c) => ({
      distanceM: c.pos.distanceTo(p.pos),
      wrecked: c.wrecked,
      isRoadblock: c.isRoadblock,
    }));
    const pulseResult = evaluateEmpJammerPulse(
      empTargets,
      EMP_JAMMER_RADIUS_M,
      EMP_JAMMER_STUN_SEC,
      EMP_JAMMER_CHOPPER_BLIND_SEC,
      EMP_JAMMER_LOS_CLOAK_SEC,
      EMP_JAMMER_EVADE_BOOST_PCT,
    );

    const stunnedCount = pulseResult.stunnedIndices.length;
    for (let si = 0; si < stunnedCount; si++) {
      const c = this.cops[pulseResult.stunnedIndices[si]];
      if (!c) continue;
      c.hitStunTimer = Math.max(c.hitStunTimer, pulseResult.stunDurationSec);
      c.vx *= 0.45;
      c.vz *= 0.45;
      c.speed = Math.hypot(c.vx, c.vz);
      for (let s = 0; s < 5; s++) {
        _v2.set((Math.random() - 0.5) * 8, 2.5 + Math.random() * 3.5, (Math.random() - 0.5) * 8);
        this.spawnParticle(c.pos, _v2, '#06B6D4', 0.65, 0.45);
      }
    }

    soundEngine.triggerJammerPulse();
    if (this.pursuitState === 'pursuit' || this.pursuitState === 'cooldown') {
      this.evadeProgress = Math.min(100, this.evadeProgress + pulseResult.evadeBoostPct);
      this.losBrokenTimer = Math.max(this.losBrokenTimer, POLICE_LOS_BREAK_GRACE_SEC);
      this.pursuitState = 'cooldown';
      const comboOut = this.recordStyleEvent('jammer_escape');
      this.pushCallout(
        `EMP PULSE! ${stunnedCount} UNITS STUNNED · CHOPPER BLIND · +$${comboOut.bountyAwarded.toLocaleString()}`,
        'cyan',
      );
      this.pushRadio('Dispatch: Massive EM burst scrambled police radar and chopper telemetry!');
    } else {
      this.pushCallout(
        `EMP CLOAK ACTIVE! RADAR SCRAMBLED FOR ${Math.round(EMP_JAMMER_LOS_CLOAK_SEC)}S`,
        'cyan',
      );
    }
    return true;
  }

  /**
   * 5-second zero-GC Rewind: steps back ~2.75s along captured 60Hz snapshots.
   * Unlimited in Free Roam; 3 uses per standard Race/Event.
   */
  public triggerRewind(): boolean {
    if (
      this.mode !== 'race' ||
      this.paused ||
      this.outroActive ||
      this.introTimer > 0 ||
      this.countdownTimer > 0 ||
      !this.player ||
      !this.track
    ) {
      return false;
    }
    const isUnlimited = this.raceParams?.mode === 'freeroam';
    if (!isUnlimited && this.rewindsLeft <= 0) {
      this.pushCallout('NO REWINDS REMAINING', 'red');
      return false;
    }

    const stepsBack = Math.round(REWIND_SAMPLE_HZ * 2.75);
    const frame = this.rewindBuffer.popRewindFrame(stepsBack);
    if (!frame) {
      this.pushCallout('REWIND BUFFER TOO SHORT', 'amber');
      return false;
    }

    if (!isUnlimited) {
      this.rewindsLeft = Math.max(0, this.rewindsLeft - 1);
    }

    this.raceElapsedMs = frame.raceElapsedMs;
    this.currentLapStartMs = frame.currentLapStartMs;
    this.tollboothTimeLeftMs = frame.tollboothTimeLeftMs;
    if (frame.tollboothCheckpoint !== this.tollboothCheckpoint) {
      this.tollboothCheckpoint = frame.tollboothCheckpoint;
      this.updateTollboothBeacons();
    }
    if (this.raceParams?.mode === 'drift') {
      this.driftChain.timeLeftMs = frame.driftTimeLeftMs;
      this.driftChain.bankedScore = frame.driftBankedScore;
      this.driftChain.atRiskFloat = frame.driftAtRiskFloat;
      this.driftChain.atRiskScore = Math.round(frame.driftAtRiskFloat);
      this.driftChain.multiplier = frame.driftMultiplier;
      this.driftChain.impactsShredded = frame.driftImpactsShredded;
      this.driftChain.cleanBankedChains = frame.driftCleanBankedChains;
      this.driftChain.rank = resolveDriftStyleRank(frame.driftBankedScore, this.driftChain.targetScore);
    }
    this.nitrous = frame.nitrous;
    this.speedbreaker = frame.speedbreaker;
    this.sessionBounty = frame.sessionBounty;

    for (let i = 0; i < this.racers.length && i < frame.racers.length; i++) {
      const r = this.racers[i];
      const snap = frame.racers[i];
      if (!snap.active) continue;
      r.pos.set(snap.x, snap.y, snap.z);
      r.prevPos.copy(r.pos);
      r.heading = snap.heading;
      r.prevHeading = snap.heading;
      r.slopePitch = snap.slopePitch;
      r.prevSlopePitch = snap.slopePitch;
      r.bankRoll = snap.bankRoll;
      r.prevBankRoll = snap.bankRoll;
      r.forwardSpeed = snap.forwardSpeed;
      r.lateralSpeed = snap.lateralSpeed;
      r.steerAngle = snap.steerAngle;
      r.pitch = snap.pitch;
      r.prevPitch = snap.pitch;
      r.roll = snap.roll;
      r.prevRoll = snap.roll;
      r.airHeight = snap.airHeight;
      r.prevAirHeight = snap.airHeight;
      r.verticalVel = snap.verticalVel;
      r.airTimeTotal = snap.airTimeTotal;
      r.trackIdx = snap.trackIdx;
      r.progress = snap.progress;
      r.lap = snap.lap;
      r.totalProgress = snap.totalProgress;
      r.activeShortcutId = snap.activeShortcutId;
      r.reachedShortcutCore = snap.reachedShortcutCore;
      r.speedTrapTotalKmh = snap.speedTrapTotalKmh;
      r.speedTrapHits = snap.speedTrapHits;
      r.finished = snap.finished;
      r.knockedOut = snap.knockedOut;
      r.busted = snap.busted;
      r.bustProgress = snap.busted ? 100 : 0;
      r.frontDamage = snap.frontDamage;
      r.rearDamage = snap.rearDamage;
      r.sideDamage = snap.sideDamage;
      r.detachedHood = snap.detachedHood;
      r.detachedFrontBumper = snap.detachedFrontBumper;
      r.detachedRearBumper = snap.detachedRearBumper;
      r.detachedSpoiler = snap.detachedSpoiler;
      r.damageState.engine = snap.dmgEngine ?? 0;
      r.damageState.steering = snap.dmgSteering ?? 0;
      r.damageState.brakes = snap.dmgBrakes ?? 0;
      r.damageState.radiator = snap.dmgRadiator ?? 0;
      r.damageState.tyres = snap.dmgTyres ?? 0;
      r.damageState.body = snap.dmgBody ?? 0;
      r.damageState.coolantTemp = snap.coolantTemp ?? 0.12;
      r.damageState.pullSign = snap.pullSign ?? 1;
      r.damageState.frontDamage = snap.frontDamage;
      r.damageState.rearDamage = snap.rearDamage;
      r.damageState.sideDamage = snap.sideDamage;
      r.damageState.detachedHood = snap.detachedHood;
      r.damageState.detachedFrontBumper = snap.detachedFrontBumper;
      r.damageState.detachedRearBumper = snap.detachedRearBumper;
      r.damageState.detachedSpoiler = snap.detachedSpoiler;
      applyCarVisualDamage(
        r.visual,
        r.frontDamage,
        r.rearDamage,
        r.sideDamage,
        r.detachedHood,
        r.detachedFrontBumper,
        r.detachedRearBumper,
        r.detachedSpoiler,
        r.knockedOut,
      );
      r.visual.root.visible = !snap.knockedOut;
      r.visual.root.position.copy(r.pos);
      setAlignedObjectRotation(r.visual.root, r.slopePitch, r.bankRoll, r.slopeTangentX, r.slopeTangentZ, r.heading);

      if (r.isPlayer) {
        this.vehicleDynamics.prevForwardSpeed = snap.forwardSpeed;
        this.vehicleDynamics.prevLateralSpeed = snap.lateralSpeed;
        this.vehicleDynamics.yawRate = 0;
      } else if (r.brain) {
        r.brain.dyn.prevForwardSpeed = snap.forwardSpeed;
        r.brain.dyn.prevLateralSpeed = snap.lateralSpeed;
        r.brain.dyn.yawRate = 0;
      }
    }

    // Trim any future ghost samples recorded past rewound timestamp
    const rewoundSec = this.raceElapsedMs / 1000;
    while (
      this.ghostRecorder.frames.length > 0 &&
      this.ghostRecorder.frames[this.ghostRecorder.frames.length - 1].t > rewoundSec
    ) {
      this.ghostRecorder.frames.pop();
    }
    this.ghostPlayback.reset();
    this.takedownCamTimer = 0;
    this.rewindImmunityTimer = 0.65;
    this.physicsAccumulator = 0;
    this.camShake = 0.14;
    this.nitrousTrail.clear();
    soundEngine.triggerBeep(false);
    this.pushCallout(
      isUnlimited ? 'REWIND -2.8S · UNLIMITED' : `REWIND -2.8S · ${this.rewindsLeft} LEFT`,
      'cyan',
    );
    this.emitTelemetry(this.getTotalLaps(), true);
    return true;
  }

  /**
   * Instant in-place event restart (< 0.1s) — reuses built 3D track & car meshes with zero scene reload.
   */
  public instantRestartRace(skipCountdown?: boolean) {
    if (!this.raceParams || !this.track || !this.player) {
      if (this.raceParams) this.startRace(this.raceParams);
      return;
    }

    const params = this.raceParams;
    const totalLaps = this.getTotalLaps();
    const skipCd = skipCountdown ?? this.skipCountdownOnRestart;

    this.resetInput();
    this.paused = false;
    this.outroActive = false;
    this.outroTimer = 0;
    this.outroOutcome = null;
    this.introTimer = 0;
    this.countdownTimer = params.mode === 'freeroam' || skipCd ? 0 : 1.5;
    this.lastCountdownInt = params.mode === 'freeroam' || skipCd ? 0 : 2;
    this.raceElapsedMs = 0;
    this.currentLapStartMs = 0;
    this.bestLapMs = 0;
    this.nitrous = 65;
    this.speedbreaker = 100;
    this.isSpeedbreaker = false;
    this.isDrifting = false;
    this.driftHoldSec = 0;
    this.driftTimeTotalSec = 0;
    this.airTimeTotalSec = 0;
    this.smashablesHit = 0;
    this.driftBoostTimer = 0;
    this.upshiftKickTimer = 0;
    this.isSlipstreaming = false;
    this.slingshotState = createSlipstreamSlingshotState();
    this.styleComboState = createStyleComboState();
    this.spikedTimer = 0;
    this.playerOnCurb = false;
    this.playerNearBarrier = false;
    this.currentWallScrape = 0;
    this.speedTrapFlashTimer = 0;
    this.gridRevRpm = 0.22;
    this.steerInputSmooth = 0;
    this.lastPlayerGear = 0;
    this.backfireTimer = -0.5;
    const restartDiff = this.getRaceDifficulty();
    const driftTargetReset = params.mission?.targetDriftScore ?? getQuickDriftTargetScore(restartDiff);
    const driftDurResetMs = params.mission?.driftTimeLimitSec
      ? params.mission.driftTimeLimitSec * 1000
      : getDriftTimeLimitMs(driftTargetReset);
    this.driftChain = createDriftChainState(driftTargetReset, driftDurResetMs);
    this.tollboothTimeLeftMs =
      params.mode === 'tollbooth'
        ? restartDiff === 'Expert'
          ? 22500
          : restartDiff === 'Hard'
            ? 24000
            : 26000
        : 0;
    this.tollboothCheckpoint = 0;
    this.sessionBounty = 0;
    this.copsTakedowns = 0;
    this.roadblocksBreachedCount = 0;
    this.nearMissCount = 0;
    this.nearMissCombo = 0;
    this.nearMissComboTimer = 0;
    this.speedTrapBestKmh = 0;
    this.shortcutsTaken = 0;
    this.evadeProgress = 0;
    this.bustProgress = 0;
    this.nextRoadblockCooldown = 11;
    this.copSpawnTimer = 2.8;
    this.jammerCharge = 100;
    this.jammerCloakTimer = 0;
    this.chopperJammedTimer = 0;
    this.boostPadTimer = 0;
    this.pickupsCollected = 0;
    this.shortcutEscapeCooldown = 0;
    this.baySwapCooldowns = this.track.cooldownZones.map(() => 0);
    for (let i = 0; i < this.track.pickups.length; i++) {
      const pk = this.track.pickups[i];
      pk.collected = false;
      pk.respawnTimer = 0;
      pk.group.visible = true;
    }
    for (let i = 0; i < this.track.boostPads.length; i++) {
      this.track.boostPads[i].cooldown = 0;
    }
    this.radioDispatch = null;
    this.physicsAccumulator = 0;
    this.vehicleDynamics = createVehicleDynamicsState();
    this.playerHeaveOffset = 0;
    this.playerPrevHeaveOffset = 0;
    this.playerHeaveSmooth = 0;
    this.playerHubDrops = [0, 0, 0, 0];
    this.playerLatLeanSmooth = 0;
    this.camDriftSwing = 0;
    this.camApexShift = 0;
    this.camRollTilt = 0;
    this.playerWheelspinIntensity = 0;
    this.hitstopTimer = 0;
    this.wasNosActive = false;
    this.lastOvertakeTickMs = 0;
    this.overtakeTracker = createOvertakeTrackerState(this.racers.length);
    this.sectorSplits = createSectorSplitState();
    this.resetShockwaves();
    const restartRules = getDifficultyChallengeRules(restartDiff);
    this.rewindBuffer.clear();
    this.rewindsLeft = restartRules.rewindsAllowed;
    this.rewindImmunityTimer = 0;
    this.ghostRecorder.reset();
    this.ghostSavedThisRun = false;
    this.bestGhostForCurrentTrack = loadBestGhost(params.trackId, params.mode);
    this.ghostPlayback.load(this.bestGhostForCurrentTrack);
    if (!this.ghostCarMesh && this.bestGhostForCurrentTrack) {
      const ghostSpec =
        CARS.find((c) => c.id === this.bestGhostForCurrentTrack!.carId) ?? params.playerSpec;
      this.ghostCarMesh = buildGhostCarMesh(
        ghostSpec,
        this.shadowTexture,
        this.maxAnisotropy,
        this.isSoftwareGl,
      );
      this.ghostCarMesh.root.visible = false;
      this.scene.add(this.ghostCarMesh.root);
    }

    // Clear skidmarks
    for (let i = 0; i < this.skidCount; i++) {
      _dummy.scale.set(0, 0, 0);
      _dummy.updateMatrix();
      this.skidMesh.setMatrixAt(i, _dummy.matrix);
    }
    this.skidMesh.instanceMatrix.needsUpdate = true;
    this.clearSpeedStreaks();
    this.clearDebris();
    this.takedownCamTimer = 0;
    this.policeLosActive = false;
    this.inCooldownZone = false;
    this.losBrokenTimer = 0;
    this.weatherSnap.roadWetness =
      this.weatherMode === 'rain' ? 0.85 : this.weatherMode === 'clear' ? 0 : this.activeEnvironment === 'overcast_rain' ? 0.72 : 0;
    evaluateWeatherAndTime(
      this.weatherMode,
      this.activeEnvironment,
      0,
      this.dynamicDayNight,
      this.weatherSnap.roadWetness,
      0.016,
      this.weatherSnap,
    );
    this.lastNotifiedWeather = this.weatherSnap.activeWeather;
    this.initialAmbientBrightness = this.weatherSnap.ambientBrightness;

    // Reset all racers in-place to their starting grid slots
    const samples = this.track.samples;
    for (let i = 0; i < this.racers.length; i++) {
      const r = this.racers[i];
      const slotGrid = getStartingGridSlotPose(this.track, r.spawnSlot);
      const startHead = slotGrid.heading;
      r.spawnIdx = slotGrid.sampleIdx;
      r.spawnLane = slotGrid.lateralOffset;
      r.pos.copy(slotGrid.position);
      r.pos.y += ROAD_SURFACE_OFFSET;
      r.prevPos.copy(r.pos);
      r.heading = startHead;
      r.prevHeading = startHead;
      r.slopePitch = slotGrid.slopePitch;
      r.prevSlopePitch = slotGrid.slopePitch;
      r.bankRoll = slotGrid.bankAngle;
      r.prevBankRoll = slotGrid.bankAngle;
      r.slopeTangentX = slotGrid.tangent.x;
      r.slopeTangentZ = slotGrid.tangent.z;
      r.forwardSpeed = 0;
      r.lateralSpeed = 0;
      r.steerAngle = 0;
      r.pitch = 0;
      r.prevPitch = 0;
      r.roll = 0;
      r.prevRoll = 0;
      r.airHeight = 0;
      r.prevAirHeight = 0;
      r.verticalVel = 0;
      r.airTimeTotal = 0;
      r.shuntCooldown = 0;
      r.copSlowdownTimer = 0;
      r.activeShortcutId = null;
      r.reachedShortcutCore = false;
      r.shortcutPassCooldown = 0;
      r.trackIdx = slotGrid.sampleIdx;
      r.progress = slotGrid.progress;
      r.lap = 0;
      r.totalProgress = slotGrid.progress - 1;
      r.laneTarget = slotGrid.lateralOffset;
      r.finished = false;
      r.knockedOut = false;
      r.busted = false;
      r.bustProgress = 0;
      r.finishTimeMs = 0;
      r.currentLapStartMs = 0;
      r.lapTimesMs = [];
      r.speedTrapTotalKmh = 0;
      r.speedTrapHits = 0;
      r.frontDamage = 0;
      r.rearDamage = 0;
      r.sideDamage = 0;
      r.alignmentSign = 0;
      r.detachedHood = false;
      r.detachedFrontBumper = false;
      r.detachedRearBumper = false;
      r.detachedSpoiler = false;
      resetVehicleDamageState(r.damageState);
      applyCarVisualDamage(r.visual, 0, 0, 0, false, false, false, false, false);
      for (let t = 0; t < r.trapCooldowns.length; t++) r.trapCooldowns[t] = 0;
      r.visual.root.visible = true;
      r.visual.root.position.copy(r.pos);
      setAlignedObjectRotation(
        r.visual.root,
        slotGrid.slopePitch,
        slotGrid.bankAngle,
        slotGrid.tangent.x,
        slotGrid.tangent.z,
        startHead,
      );
      r.visual.bodyGroup.position.y = 0;
      r.visual.bodyGroup.rotation.set(0, 0, 0);
      if (r.brain) {
        this.adaptiveAiState = loadAdaptiveAiState();
        const raceDiff = this.getRaceDifficulty();
        const slotJitter =
          r.id === 'rival_boss' || r.id === 'ai_0' ? 0.02 : r.id === 'ai_1' ? 0 : -0.02;
        resetAiBrainState(r.brain, r.spawnLane, this.adaptiveAiState.skills[raceDiff] + slotJitter, raceDiff);
        r.aiSkill = r.brain.skill;
      }
    }

    // Reposition existing traffic cleanly (no mesh disposal/rebuild)
    const totalSamples = samples.length;
    const tCount = Math.max(1, this.traffic.length);
    const sameLanes = [2.6, 6.8, 3.4, 7.6];
    const oppLanes = [-6.8, -2.8];
    for (let i = 0; i < this.traffic.length; i++) {
      const tr = this.traffic[i];
      const idx = Math.floor(((i + 0.5) / tCount) * totalSamples * 0.92 + 26) % totalSamples;
      const s = samples[idx];
      tr.laneOffset = tr.isOncoming ? oppLanes[i % oppLanes.length] : sameLanes[i % sameLanes.length];
      tr.pos.copy(s.point).addScaledVector(s.right, tr.laneOffset);
      tr.pos.y += ROAD_SURFACE_OFFSET + tr.laneOffset * Math.sin(s.bankAngle);
      tr.heading = tr.isOncoming
        ? Math.atan2(s.tangent.x, s.tangent.z)
        : Math.atan2(-s.tangent.x, -s.tangent.z);
      tr.speed = tr.isTruck ? 15 : 20;
      tr.trackIdx = idx;
      tr.knockLatVel = 0;
      tr.nearMissCooldown = 0;
      tr.hitCooldown = 0;
      tr.slopePitch = s.slopePitch;
      tr.bankAngle = s.bankAngle;
      tr.slopeTangentX = s.tangent.x;
      tr.slopeTangentZ = s.tangent.z;
      tr.airHeight = 0;
      tr.verticalVel = 0;
      tr.visual.root.position.copy(tr.pos);
      setAlignedObjectRotation(tr.visual.root, s.slopePitch, s.bankAngle, s.tangent.x, s.tangent.z, tr.heading);
    }

    // Reset police units cleanly
    this.cops.forEach((c) => {
      this.scene.remove(c.visual.root);
      c.visual.dispose();
    });
    this.cops = [];
    this.spikeStrips.forEach((sp) => this.scene.remove(sp.mesh));
    this.spikeStrips = [];
    this.roadblockFlares.forEach((fl) => this.scene.remove(fl.mesh));
    this.roadblockFlares = [];

    const laneGridX = Math.min(3.1, this.track.roadHalfWidth * 0.28);
    if (params.mode === 'pursuit') {
      this.pursuitState = 'pursuit';
      this.heatLevel = Math.max(1, params.mission?.minHeat ? Math.min(2, params.mission.minHeat) : 1);
      this.highestHeat = this.heatLevel;
      this.spawnPoliceCruiser(samples.length - 14, -laneGridX, false, false);
      this.spawnPoliceCruiser(52, laneGridX, false, false);
    } else {
      this.pursuitState = 'none';
      this.heatLevel = 1;
      this.highestHeat = 1;
      if (this.patrolsEnabled && params.mode !== 'tollbooth') {
        this.spawnPoliceCruiser(32, laneGridX * 1.1, false, false, false, true);
        this.spawnPoliceCruiser(88, -laneGridX * 1.1, false, false, false, true);
        this.spawnPoliceCruiser(148, laneGridX * 0.85, false, false, false, true);
      }
    }

    this.updateTollboothBeacons();
    musicEngine.startTrack(params.trackId);

    const p = this.player;
    const pFwdX = -Math.sin(p.heading);
    const pFwdZ = -Math.cos(p.heading);
    this.camHeading = p.heading;
    const camSpecRestart = CAMERA_MODE_SPECS[this.cameraMode];
    this.camDistSmooth = camSpecRestart.isFirstPerson ? CAMERA_MODE_SPECS.chase_far.baseDist : camSpecRestart.baseDist;
    this.camHeightSmooth = camSpecRestart.isFirstPerson ? CAMERA_MODE_SPECS.chase_far.baseHeight : camSpecRestart.baseHeight;
    this.camPos.set(
      p.pos.x - pFwdX * this.camDistSmooth,
      p.pos.y + this.camHeightSmooth,
      p.pos.z - pFwdZ * this.camDistSmooth,
    );
    this.camLook.set(p.pos.x + pFwdX * camSpecRestart.lookAhead, p.pos.y + camSpecRestart.lookY, p.pos.z + pFwdZ * camSpecRestart.lookAhead);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
    resetFramePacer(this.framePacer, performance.now());

    this.pushCallout(skipCd ? 'INSTANT RESTART — GO!' : 'INSTANT RESTART', 'emerald');
    this.emitTelemetry(totalLaps, true);
  }

  private pushCallout(text: string, tone: 'amber' | 'cyan' | 'red' | 'emerald') {
    this.calloutId++;
    this.callout = { text, tone, expiresAt: performance.now() + 2600, id: this.calloutId };
  }

  private recordStyleEvent(
    event: StyleComboEventType,
    customBaseBounty?: number,
  ): { bountyAwarded: number; mult: number; milestoneMult: number | null } {
    const res = stepStyleComboState(this.styleComboState, event, 0, customBaseBounty);
    this.sessionBounty += res.bountyAwarded;
    if (res.milestoneMult && res.milestoneMult >= 2) {
      soundEngine.triggerComboMilestone(res.milestoneMult);
    }
    return {
      bountyAwarded: res.bountyAwarded,
      mult: this.styleComboState.multiplier,
      milestoneMult: res.milestoneMult,
    };
  }

  private pushRadio(text: string) {
    this.radioDispatch = text;
    this.radioExpiresAt = performance.now() + 4800;
    soundEngine.triggerRadioSquelch();
  }

  private spawnParticle(pos: THREE.Vector3, vel: THREE.Vector3, colorHex: string, size: number, maxAge: number) {
    for (let i = 0; i < this.particleCount; i++) {
      const p = this.particles[i];
      if (!p.active) {
        p.active = true;
        p.pos.copy(pos);
        p.vel.copy(vel);
        p.age = 0;
        p.maxAge = maxAge;
        p.size = size;
        p.color.set(colorHex);
        this.particleMesh.setColorAt(i, p.color);
        if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;
        return;
      }
    }
  }

  private emitCarNitrousTrail(
    visual: CarVisualHandles,
    spec: CarSpec,
    heading: number,
    slopePitch: number,
    forwardSpeed: number,
    lateralSpeed: number,
    dt: number,
    mode: TrailBoostMode,
  ) {
    visual.root.updateMatrixWorld();
    let emitterCount = 0;
    const nozzleMax = Math.min(4, visual.nosFlames.length);
    for (let k = 0; k < nozzleMax; k++) {
      this.nosVecScratch.set(0, 0, 0.36);
      visual.nosFlames[k].localToWorld(this.nosVecScratch);
      const e3 = emitterCount * 3;
      this.nosEmitterScratch[e3] = this.nosVecScratch.x;
      this.nosEmitterScratch[e3 + 1] = this.nosVecScratch.y;
      this.nosEmitterScratch[e3 + 2] = this.nosVecScratch.z;
      emitterCount++;
    }

    // Add outer rear diffuser / fender wingtip slipstream emitters at high speed during active NOS
    if (mode === 1 && Math.abs(forwardSpeed) > 18 && emitterCount + 2 <= MAX_TRAIL_EMITTERS) {
      const wingHalfW = spec.dimensions.width * 0.46;
      const wingY = spec.dimensions.wheelRadius * 0.27 + 0.34;
      const wingZ = spec.dimensions.length * 0.48;
      for (let side = -1; side <= 1; side += 2) {
        this.nosVecScratch.set(wingHalfW * side, wingY, wingZ);
        visual.bodyGroup.localToWorld(this.nosVecScratch);
        const e3 = emitterCount * 3;
        this.nosEmitterScratch[e3] = this.nosVecScratch.x;
        this.nosEmitterScratch[e3 + 1] = this.nosVecScratch.y;
        this.nosEmitterScratch[e3 + 2] = this.nosVecScratch.z;
        emitterCount++;
      }
    }

    if (emitterCount === 0) return;

    const cosSlope = Math.cos(slopePitch);
    const fwdX = -Math.sin(heading) * cosSlope;
    const fwdY = Math.sin(slopePitch);
    const fwdZ = -Math.cos(heading) * cosSlope;
    const rightX = Math.cos(heading);
    const rightZ = -Math.sin(heading);
    const rateScale = this.isSoftwareGl
      ? 0.55
      : GRAPHICS_QUALITY_PRESETS[this.graphicsQuality].particleRateScale;

    this.nitrousTrail.core.emitCarTrail({
      emitterCoords: this.nosEmitterScratch,
      emitterCount,
      carVelX: fwdX * forwardSpeed + rightX * lateralSpeed,
      carVelY: fwdY * forwardSpeed,
      carVelZ: fwdZ * forwardSpeed + rightZ * lateralSpeed,
      carFwdX: fwdX,
      carFwdY: fwdY,
      carFwdZ: fwdZ,
      carRightX: rightX,
      carRightZ: rightZ,
      speedMs: forwardSpeed,
      dt,
      mode,
      rateScale,
    });
  }

  private placeSkidmark(x: number, y: number, z: number, heading: number) {
    _dummy.position.set(x, y + 0.015, z);
    _dummy.rotation.set(0, heading, 0);
    _dummy.scale.set(1, 1, 1);
    _dummy.updateMatrix();
    this.skidMesh.setMatrixAt(this.skidCursor, _dummy.matrix);
    this.skidMesh.instanceMatrix.needsUpdate = true;
    this.skidCursor = (this.skidCursor + 1) % this.skidCount;
  }

  private isPlayerInTunnel(): boolean {
    if (!this.track || !this.player) return false;
    const ranges = this.track.tunnelRanges;
    for (let i = 0; i < ranges.length; i++) {
      if (this.player.trackIdx >= ranges[i].startIdx && this.player.trackIdx <= ranges[i].endIdx) {
        return true;
      }
    }
    return false;
  }

  private spawnDebris(
    pos: THREE.Vector3,
    vel: THREE.Vector3,
    sx: number,
    sy: number,
    sz: number,
    colorHex: string,
  ) {
    for (let i = 0; i < this.debrisCount; i++) {
      const d = this.debrisPool[i];
      if (!d.active) {
        d.active = true;
        d.pos.copy(pos);
        d.vel.copy(vel);
        d.rot.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);
        d.rotVel.set((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14);
        d.scale.set(sx, sy, sz);
        d.age = 0;
        d.maxAge = 4.2;
        d.color.set(colorHex);
        this.debrisMesh.setColorAt(i, d.color);
        if (this.debrisMesh.instanceColor) this.debrisMesh.instanceColor.needsUpdate = true;
        return;
      }
    }
  }

  private updateDebris(dt: number) {
    let dirty = false;
    for (let i = 0; i < this.debrisCount; i++) {
      const d = this.debrisPool[i];
      if (!d.active) continue;
      dirty = true;
      d.age += dt;
      if (d.age >= d.maxAge) {
        d.active = false;
        _dummy.scale.set(0, 0, 0);
        _dummy.updateMatrix();
        this.debrisMesh.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      d.vel.y -= 19 * dt;
      d.pos.addScaledVector(d.vel, dt);
      const floorY = this.player ? this.player.pos.y + 0.08 : 0.1;
      if (d.pos.y < floorY && d.vel.y < 0) {
        d.pos.y = floorY;
        d.vel.y *= -0.38;
        d.vel.x *= 0.72;
        d.vel.z *= 0.72;
        d.rotVel.multiplyScalar(0.65);
      }
      d.rot.x += d.rotVel.x * dt;
      d.rot.y += d.rotVel.y * dt;
      d.rot.z += d.rotVel.z * dt;
      const fade = d.age > d.maxAge - 0.5 ? Math.max(0.01, (d.maxAge - d.age) / 0.5) : 1;
      _dummy.position.copy(d.pos);
      _dummy.rotation.copy(d.rot);
      _dummy.scale.set(d.scale.x * fade, d.scale.y * fade, d.scale.z * fade);
      _dummy.updateMatrix();
      this.debrisMesh.setMatrixAt(i, _dummy.matrix);
    }
    if (dirty) {
      this.debrisMesh.instanceMatrix.needsUpdate = true;
    }
  }

  private resetShockwaves() {
    for (let i = 0; i < this.shockwavePool.length; i++) {
      const sw = this.shockwavePool[i];
      sw.active = false;
      sw.mesh.visible = false;
    }
  }

  private spawnShockwave(
    x: number,
    y: number,
    z: number,
    colorHex: string,
    maxRadius: number,
    durationSec = 0.42,
  ) {
    let slot = this.shockwavePool[0];
    for (let i = 0; i < this.shockwavePool.length; i++) {
      if (!this.shockwavePool[i].active) {
        slot = this.shockwavePool[i];
        break;
      }
      if (this.shockwavePool[i].age > slot.age) {
        slot = this.shockwavePool[i];
      }
    }
    if (!slot) return;
    slot.active = true;
    slot.age = 0;
    slot.maxAge = durationSec;
    slot.maxScale = maxRadius;
    slot.mat.color.set(colorHex);
    slot.mat.opacity = 0.88;
    slot.mesh.position.set(x, y + 0.22, z);
    slot.mesh.scale.setScalar(0.8);
    slot.mesh.visible = true;
  }

  private updateShockwaves(dt: number) {
    for (let i = 0; i < this.shockwavePool.length; i++) {
      const sw = this.shockwavePool[i];
      if (!sw.active) continue;
      sw.age += dt;
      if (sw.age >= sw.maxAge) {
        sw.active = false;
        sw.mesh.visible = false;
        continue;
      }
      const t = sw.age / sw.maxAge;
      const ease = 1 - Math.pow(1 - t, 3);
      sw.mesh.scale.setScalar(0.8 + (sw.maxScale - 0.8) * ease);
      sw.mat.opacity = 0.88 * Math.pow(1 - t, 1.6);
    }
  }

  private triggerDramaticCam(targetPos: THREE.Vector3, mode: 'takedown' | 'crash') {
    if (this.outroActive || this.introTimer > 0) return;
    if (this.takedownCamTimer > 0.35 && mode === 'crash') return;
    this.takedownCamTimer = this.takedownCamDuration;
    this.takedownCamTarget.copy(targetPos);
    this.takedownCamMode = mode;
    this.takedownCamAngle = (Math.random() > 0.5 ? 1 : -1) * (0.68 + Math.random() * 0.25);
  }

  private applyImpactDamage(
    r: RacerEntity,
    localHitX: number,
    localHitZ: number,
    impactSpeedMps: number,
    triggerCrashCam: boolean,
  ) {
    const raceRules = getDifficultyChallengeRules(this.getRaceDifficulty());
    if (r.isPlayer && this.raceParams?.mode === 'drift' && impactSpeedMps > 8.5) {
      this.handlePlayerDriftImpact(impactSpeedMps);
    }
    const threshold = r.isPlayer ? raceRules.wallImpactThresholdMps : 16.5;
    if (impactSpeedMps < threshold) return;
    const rawSev = THREE.MathUtils.clamp((impactSpeedMps - threshold) / 46, 0.04, 0.36);
    const sev = r.isPlayer ? rawSev * raceRules.playerDamageMult : rawSev * 0.85;
    if (r.isPlayer) {
      this.playerCrashPenalty = Math.min(1, this.playerCrashPenalty + rawSev * 1.35);
      if (Math.abs(localHitX) > 0.12) {
        r.alignmentSign = localHitX >= 0 ? 1 : -1;
      }
    }
    const fwdX = -Math.sin(r.heading);
    const fwdZ = -Math.cos(r.heading);

    const hasRamBar = Boolean(r.isPlayer && this.patrolsEnabled && r.visual.ramBarGroup?.visible);
    applyImpactToDamageState(r.damageState, localHitX, localHitZ, sev, hasRamBar);

    if (localHitZ > 0.32) {
      r.frontDamage = r.damageState.frontDamage;
    } else if (localHitZ < -0.32) {
      r.rearDamage = r.damageState.rearDamage;
    } else {
      r.sideDamage = r.damageState.sideDamage;
    }

    const carCol = r.visual.paintHex || '#E2E8F0';
    if (!r.detachedFrontBumper && r.frontDamage >= 0.52) {
      r.detachedFrontBumper = true;
      r.damageState.detachedFrontBumper = true;
      _v1.set(r.pos.x + fwdX * 1.9, r.pos.y + 0.45, r.pos.z + fwdZ * 1.9);
      _v2.set((Math.random() - 0.5) * 9, 4.5 + Math.random() * 3.5, (Math.random() - 0.5) * 9);
      this.spawnDebris(_v1, _v2, 1.55, 0.24, 0.35, '#111827');
    }
    if (!r.detachedHood && r.frontDamage >= 0.80) {
      r.detachedHood = true;
      r.damageState.detachedHood = true;
      _v1.set(r.pos.x + fwdX * 1.1, r.pos.y + 0.85, r.pos.z + fwdZ * 1.1);
      _v2.set((Math.random() - 0.5) * 8, 6.2 + Math.random() * 4.0, (Math.random() - 0.5) * 8);
      this.spawnDebris(_v1, _v2, 1.35, 0.08, 1.15, carCol);
    }
    if (!r.detachedRearBumper && r.rearDamage >= 0.54) {
      r.detachedRearBumper = true;
      r.damageState.detachedRearBumper = true;
      _v1.set(r.pos.x - fwdX * 1.9, r.pos.y + 0.45, r.pos.z - fwdZ * 1.9);
      _v2.set((Math.random() - 0.5) * 9, 4.2 + Math.random() * 3.2, (Math.random() - 0.5) * 9);
      this.spawnDebris(_v1, _v2, 1.5, 0.24, 0.32, '#111827');
    }
    if (!r.detachedSpoiler && r.rearDamage + r.sideDamage * 0.5 >= 0.76) {
      r.detachedSpoiler = true;
      r.damageState.detachedSpoiler = true;
      _v1.set(r.pos.x - fwdX * 1.65, r.pos.y + 1.05, r.pos.z - fwdZ * 1.65);
      _v2.set((Math.random() - 0.5) * 10, 6.5 + Math.random() * 3.5, (Math.random() - 0.5) * 10);
      this.spawnDebris(_v1, _v2, 1.65, 0.08, 0.34, '#111827');
    }

    const totalDmgRatio = computeDamageSummaryPercent(r.damageState) / 100;
    const isTotaled =
      r.isPlayer &&
      raceRules.totaledDamageThreshold !== null &&
      !r.knockedOut &&
      !this.outroActive &&
      this.raceParams &&
      this.raceParams.mode !== 'freeroam' &&
      totalDmgRatio >= raceRules.totaledDamageThreshold;

    applyCarVisualDamage(
      r.visual,
      r.frontDamage,
      r.rearDamage,
      r.sideDamage,
      r.detachedHood,
      r.detachedFrontBumper,
      r.detachedRearBumper,
      r.detachedSpoiler,
      Boolean(isTotaled),
    );

    if (isTotaled) {
      r.knockedOut = true;
      this.pushCallout('CAR TOTALED! RACE OVER', 'red');
      soundEngine.triggerImpact(1.0);
      this.completeRace(false, true);
      return;
    }

    if (
      triggerCrashCam &&
      r.isPlayer &&
      localHitZ > 0.32 &&
      impactSpeedMps * 3.6 >= HEAVY_CRASH_DAMAGE_THRESHOLD_KMH &&
      this.takedownCamTimer <= 0
    ) {
      this.triggerDramaticCam(r.pos, 'crash');
    }
  }

  private updateWeatherAndAtmosphere(dt: number) {
    evaluateWeatherAndTime(
      this.weatherMode,
      this.activeEnvironment,
      this.raceElapsedMs * 0.001,
      this.dynamicDayNight,
      this.weatherSnap.roadWetness,
      dt,
      this.weatherSnap,
    );

    if (
      this.countdownTimer <= 0 &&
      this.raceElapsedMs > 1200 &&
      this.weatherSnap.activeWeather !== this.lastNotifiedWeather
    ) {
      this.lastNotifiedWeather = this.weatherSnap.activeWeather;
      if (this.weatherSnap.activeWeather === 'fog') {
        this.pushCallout('WEATHER ALERT: FOG ROLLING IN — REDUCED VISIBILITY', 'amber');
      } else if (this.weatherSnap.activeWeather === 'rain') {
        this.pushCallout('WEATHER ALERT: RAIN SQUALL — SLICK TARMAC & LOWER GRIP', 'cyan');
      } else {
        this.pushCallout('WEATHER ALERT: SKIES CLEARING — ROAD GRIP RECOVERING', 'emerald');
      }
    }

    const rainInt = this.weatherSnap.rainIntensity;
    this.rainMesh.visible = rainInt > 0.08;
    const gfxPreset = GRAPHICS_QUALITY_PRESETS[this.graphicsQuality];
    this.activeRainCount = Math.max(
      0,
      Math.round(this.rainCount * gfxPreset.rainDensityScale * (rainInt > 0.08 ? rainInt : 0)),
    );

    const wet = this.weatherSnap.roadWetness;
    const darkness = this.weatherSnap.darknessFactor;
    if (this.track) {
      this.track.roadMat.roughness = THREE.MathUtils.lerp(this.baseRoadRoughness, 0.34, wet);
      this.track.roadMat.metalness = THREE.MathUtils.lerp(this.baseRoadMetalness, 0.30, wet);
      this.track.roadMat.envMapIntensity = THREE.MathUtils.lerp(1.04, 1.38, wet);
      this.track.setAtmosphereLighting(darkness, wet, rainInt);
    }

    const lightFactor = Math.min(1, darkness * 0.92 + Math.max(rainInt, wet * 0.65) * 0.45);
    const headEmissive = THREE.MathUtils.lerp(1.5, 6.8, lightFactor);
    const idleTailEmissive = THREE.MathUtils.lerp(0.85, 2.35, lightFactor);
    const playerBeamOpacity = THREE.MathUtils.lerp(0.14, 0.96, lightFactor);

    for (let i = 0; i < this.racers.length; i++) {
      const rv = this.racers[i].visual;
      rv.headlightMat.emissiveIntensity = headEmissive;
      if (rv.headlightBeamMat) {
        rv.headlightBeamMat.opacity = playerBeamOpacity;
      }
    }
    for (let i = 0; i < this.traffic.length; i++) {
      const tv = this.traffic[i].visual;
      tv.headlightMat.emissiveIntensity = headEmissive;
      tv.brakeLightMat.emissiveIntensity = idleTailEmissive;
    }
    for (let i = 0; i < this.cops.length; i++) {
      const cv = this.cops[i].visual;
      cv.headlightMat.emissiveIntensity = headEmissive;
      cv.brakeLightMat.emissiveIntensity = idleTailEmissive;
    }

    if (this.skyDomeMesh) {
      const skyMat = this.skyDomeMesh.material as THREE.MeshBasicMaterial;
      const ratio = THREE.MathUtils.clamp(
        this.weatherSnap.ambientBrightness / Math.max(0.35, this.initialAmbientBrightness),
        0.42,
        1.42,
      );
      skyMat.color.setScalar(ratio);
    }

    const fog = this.scene.fog as THREE.FogExp2 | null;
    if (fog) {
      fog.density = this.baseFogDensity * this.weatherSnap.fogMultiplier;
      _color.copy(this.baseFogColor);
      if (this.weatherSnap.activeWeather === 'fog') {
        _color.lerp(_fogHaze, 0.35);
      }
      _color.multiplyScalar(0.55 + this.weatherSnap.ambientBrightness * 0.48);
      fog.color.copy(_color);
      if (this.scene.background instanceof THREE.Color) {
        this.scene.background.copy(_color);
      }
    }

    this.sunLight.intensity = this.baseSunInt * this.weatherSnap.sunIntensityScale * (rainInt > 0.25 ? 0.72 : 1.0);
    this.hemiLight.intensity = this.baseHemiInt * this.weatherSnap.ambientBrightness;
    this.renderer.toneMappingExposure = this.baseExposure * (0.90 + this.weatherSnap.ambientBrightness * 0.14);
  }

  private tick = () => {
    if (this.disposed) return;

    const nowMs = performance.now();
    const physBudget = getPhysicsFrameBudget(this.fpsMode);
    let rawDelta: number;

    if (this.isSoftwareGl) {
      if (!this.framePacer.initialized) {
        resetFramePacer(this.framePacer, nowMs);
        rawDelta = 1 / this.fpsMode;
      } else {
        rawDelta = Math.min(physBudget.maxFrameDeltaSec, Math.max(0.001, (nowMs - this.framePacer.lastRenderedMs) / 1000));
        this.framePacer.lastRenderedMs = nowMs;
      }
    } else {
      const paced = stepFramePacer(this.framePacer, nowMs, this.fpsMode, physBudget.maxFrameDeltaSec);
      if (!paced.shouldRender) {
        this.frameId = requestAnimationFrame(this.tick);
        return;
      }
      rawDelta = paced.rawDeltaSec;
    }

    this.lastFrameMs = rawDelta * 1000;
    this.fpsFrameCount++;
    this.fpsAccumSec += rawDelta;
    if (this.fpsAccumSec >= 0.5) {
      this.currentFps = Math.max(1, Math.round(this.fpsFrameCount / this.fpsAccumSec));
      this.fpsFrameCount = 0;
      this.fpsAccumSec = 0;
    }

    this.pollGamepad();

    const perfThresholdMs = getAdaptivePerfThresholdMs(this.fpsMode);
    if (!this.isSoftwareGl && this.mode === 'race' && !this.paused && rawDelta > 0) {
      this.perfFrameAccumMs += rawDelta * 1000;
      this.perfFrameSamples++;
      if (this.perfFrameSamples >= 24) {
        const avgMs = this.perfFrameAccumMs / this.perfFrameSamples;
        this.perfFrameAccumMs = 0;
        this.perfFrameSamples = 0;
        if (avgMs > perfThresholdMs) {
          if (this.bloomEnabled) {
            this.bloomEnabled = false;
          } else if (this.currentPixelRatio > 1.0) {
            this.currentPixelRatio = Math.max(1.0, Number((this.currentPixelRatio - 0.25).toFixed(2)));
            this.renderer.setPixelRatio(this.currentPixelRatio);
            this.composer?.setPixelRatio(this.currentPixelRatio);
          } else if (this.renderer.shadowMap.enabled) {
            this.renderer.shadowMap.enabled = false;
            this.sunLight.castShadow = false;
          }
        }
      }
    }

    if (this.mode === 'garage') {
      this.updateGarage(rawDelta);
    } else if (this.mode === 'race' && !this.paused && this.player && this.track) {
      this.updateRace(rawDelta);
    }

    if (this.renderer.shadowMap.enabled) {
      this.renderer.shadowMap.needsUpdate = true;
    }
    if (this.composer && this.bloomEnabled && !this.isSoftwareGl) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 140);
      }
    };
    this.frameId = window.setTimeout(poll, 16);
  }

  private updateGarage(dt: number) {
    let targetDist = 7.6;
    let targetHeight = 2.25;
    let targetLookY = 0.78;

    if (this.garageCameraPreset === 'orbit') {
      if (!this.garageDragActive && this.garageAutoSpin) {
        this.garageOrbitAngle += dt * 0.28;
      }
    } else if (this.garageCameraPreset === 'front') {
      targetDist = 5.95;
      targetHeight = 1.56;
      targetLookY = 0.68;
    } else if (this.garageCameraPreset === 'side') {
      targetDist = 6.55;
      targetHeight = 1.66;
      targetLookY = 0.70;
    } else if (this.garageCameraPreset === 'rear') {
      targetDist = 5.95;
      targetHeight = 1.72;
      targetLookY = 0.72;
    }

    this.garageCamDist = THREE.MathUtils.damp(this.garageCamDist, targetDist, 6.5, dt);
    this.garageCamHeight = THREE.MathUtils.damp(this.garageCamHeight, targetHeight, 6.5, dt);
    this.garageCamLookY = THREE.MathUtils.damp(this.garageCamLookY, targetLookY, 6.5, dt);

    if (this.garageCameraPreset === 'orbit') {
      this.garageCamAngle = this.garageOrbitAngle;
    } else {
      let angleDiff = this.garageOrbitAngle - this.garageCamAngle;
      while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
      while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;
      this.garageCamAngle += angleDiff * (1 - Math.exp(-7.5 * dt));
    }

    const targetX = Math.sin(this.garageCamAngle) * this.garageCamDist;
    const targetZ = Math.cos(this.garageCamAngle) * this.garageCamDist;
    this.camera.position.set(targetX, this.garageCamHeight, targetZ);
    this.camera.lookAt(0, this.garageCamLookY, 0);

    if (this.garageCar) {
      if (this.garageDynoActive && this.garageDynoState) {
        const dyno = this.garageDynoState;
        const stepRes = stepMenuDynoRun(
          dyno,
          dt,
          this.garageDynoGasHeld,
          this.garageDynoAutoPull,
          this.garageDynoNosHeld,
        );
        if (stepRes.upshifted) {
          this.garageDynoBackfireTimer = 0.16;
          soundEngine.triggerGearShift();
        }
        if (this.garageDynoBackfireTimer > 0) {
          this.garageDynoBackfireTimer = Math.max(0, this.garageDynoBackfireTimer - dt);
        }

        const speedMps = dyno.speedKmh / 3.6;
        const wheelRad = Math.max(0.28, this.garageCar.wheelBaseRadius);
        this.garageDynoWheelAngle -= (speedMps * dt) / wheelRad;
        for (let i = 0; i < this.garageCar.wheelSpinners.length; i++) {
          this.garageCar.wheelSpinners[i].rotation.x = this.garageDynoWheelAngle;
        }

        const accelerating = this.garageDynoGasHeld || this.garageDynoAutoPull;
        const nosOn = accelerating && this.garageDynoNosHeld;
        const targetPitch = accelerating ? (nosOn ? -0.026 : -0.014) : dyno.speedKmh > 12 ? 0.01 : 0;
        this.garageCar.bodyGroup.rotation.x = THREE.MathUtils.damp(
          this.garageCar.bodyGroup.rotation.x,
          targetPitch,
          10,
          dt,
        );

        const flick = 0.85 + Math.sin(performance.now() * 0.048) * 0.3;
        this.garageCar.nosFlames.forEach((f) => {
          f.visible = nosOn;
          if (nosOn) f.scale.set(0.92, 0.92, 1.35 * flick);
        });
        this.garageCar.nosCores.forEach((f) => {
          f.visible = nosOn;
          if (nosOn) f.scale.set(0.9, 0.9, 1.25 * flick);
        });
        this.garageCar.nosHalos.forEach((f) => {
          f.visible = nosOn;
        });
        const bfOn = this.garageDynoBackfireTimer > 0 && !nosOn;
        this.garageCar.backfireFlames.forEach((f) => {
          f.visible = bfOn;
          if (bfOn) f.scale.setScalar(0.95 + Math.random() * 0.45);
        });

        soundEngine.update({
          active: true,
          rpm: dyno.rpm,
          throttle: accelerating,
          gear: dyno.gear,
          speedKmh: dyno.speedKmh,
          nosActive: nosOn,
          driftSlip: 0,
          copProximity: 0,
          wheelspin: accelerating && dyno.speedKmh < 55 ? 0.42 : 0,
          timeScale: 1,
        });
        if (nosOn && this.currentGarageSpec) {
          this.emitCarNitrousTrail(
            this.garageCar,
            this.currentGarageSpec,
            this.garageCar.root.rotation.y,
            0,
            Math.max(36, dyno.speedKmh / 3.6),
            0,
            dt,
            1,
          );
        } else {
          this.nitrousTrail.core.resetContinuity();
        }
        this.emitGarageDyno(stepRes.upshifted || stepRes.downshifted);
      } else {
        this.nitrousTrail.core.resetContinuity();
        this.garageCar.bodyGroup.rotation.x = THREE.MathUtils.damp(this.garageCar.bodyGroup.rotation.x, 0, 8, dt);
        this.garageCar.nosFlames.forEach((f) => {
          f.visible = false;
        });
        this.garageCar.nosCores.forEach((f) => {
          f.visible = false;
        });
        this.garageCar.nosHalos.forEach((f) => {
          f.visible = false;
        });
        this.garageCar.backfireFlames.forEach((f) => {
          f.visible = false;
        });
      }
      this.nitrousTrail.update(dt);
    }
  }

  private updateRace(rawDt: number) {
    if (!this.player || !this.track || !this.raceParams) return;

    const nowSec = performance.now() * 0.001;
    const countdownActiveInt = this.introTimer <= 0 && this.countdownTimer > 0 ? Math.ceil(this.countdownTimer) : 0;
    this.track.updateAnimations(nowSec, countdownActiveInt, this.introTimer > 0, this.player.pos.x, this.player.pos.z);
    this.updateWeatherAndAtmosphere(rawDt);

    // 1. Multi-Beat Cinematic Ending Sequence (3-Beat Victory Blast+Power-Slide+Pyrotechnics / Chopper-Drop Busted / Rival Flyby)
    if (this.outroActive) {
      this.outroTimer += rawDt;
      const outcome = this.outroOutcome ?? 'loss';
      const dir = computeOutroDirective(outcome, this.outroTimer);
      const slowDt = rawDt * dir.slowScale;
      const p = this.player;

      const fwdX = -Math.sin(p.heading);
      const fwdZ = -Math.cos(p.heading);
      const rightX = Math.cos(p.heading);
      const rightZ = -Math.sin(p.heading);

      if (outcome === 'win') {
        // Clean hero highway rollout aligned with the road (no wall-banging spinouts)
        const targetWinSpd = dir.beat === 1 ? 38 : dir.beat === 2 ? 26 : 16;
        p.forwardSpeed = THREE.MathUtils.damp(Math.abs(p.forwardSpeed), targetWinSpd, 2.2, rawDt);
        p.lateralSpeed = 0;

        const curInfo = this.track.getClosestTrackInfo(p.pos.x, p.pos.z, p.trackIdx, p.pos.y);
        const roadYaw = Math.atan2(-curInfo.sample.tangent.x, -curInfo.sample.tangent.z);
        let hDiff = roadYaw - p.heading;
        while (hDiff > Math.PI) hDiff -= Math.PI * 2;
        while (hDiff < -Math.PI) hDiff += Math.PI * 2;
        p.heading += hDiff * Math.min(1, rawDt * 6.5);

        const winFwdX = -Math.sin(p.heading);
        const winFwdZ = -Math.cos(p.heading);
        p.pos.x += winFwdX * p.forwardSpeed * slowDt;
        p.pos.z += winFwdZ * p.forwardSpeed * slowDt;

        const pInfo = this.track.getClosestTrackInfo(p.pos.x, p.pos.z, p.trackIdx, p.pos.y);
        p.trackIdx = pInfo.sample.index;
        // Gently center the car onto the clean middle lane so it never scrapes barriers
        const centerPull = THREE.MathUtils.damp(pInfo.lateralOffset, 0, 3.2, rawDt) - pInfo.lateralOffset;
        p.pos.x += pInfo.sample.right.x * centerPull;
        p.pos.z += pInfo.sample.right.z * centerPull;
        const maxWinLat = Math.max(2.0, this.track.roadHalfWidth - 3.0);
        const clampedLat = THREE.MathUtils.clamp(pInfo.lateralOffset + centerPull, -maxWinLat, maxWinLat);
        const latCorr = clampedLat - (pInfo.lateralOffset + centerPull);
        p.pos.x += pInfo.sample.right.x * latCorr;
        p.pos.z += pInfo.sample.right.z * latCorr;

        p.pos.y = pInfo.elevationY + ROAD_SURFACE_OFFSET;
        p.airHeight = 0;
        p.verticalVel = 0;
        p.visual.root.position.copy(p.pos);
        setAlignedObjectRotation(
          p.visual.root,
          pInfo.slopePitch,
          pInfo.bankAngle,
          pInfo.sample.tangent.x,
          pInfo.sample.tangent.z,
          p.heading,
        );
        p.visual.bodyGroup.rotation.x = THREE.MathUtils.damp(p.visual.bodyGroup.rotation.x, 0, 8, rawDt);
        p.visual.bodyGroup.rotation.y = THREE.MathUtils.damp(p.visual.bodyGroup.rotation.y, 0, 10, rawDt);
        p.visual.bodyGroup.rotation.z = THREE.MathUtils.damp(p.visual.bodyGroup.rotation.z, 0, 10, rawDt);
        p.visual.wheelFrontLeft.rotation.y = THREE.MathUtils.damp(p.visual.wheelFrontLeft.rotation.y, 0, 10, rawDt);
        p.visual.wheelFrontRight.rotation.y = THREE.MathUtils.damp(p.visual.wheelFrontRight.rotation.y, 0, 10, rawDt);

        const spin = (p.forwardSpeed * slowDt) / 0.36;
        for (let k = 0; k < p.visual.wheelSpinners.length; k++) {
          p.visual.wheelSpinners[k].rotation.x -= spin;
        }
        for (let k = 0; k < p.visual.nosFlames.length; k++) {
          const f = p.visual.nosFlames[k];
          f.visible = dir.nosBurst;
          if (dir.nosBurst) f.scale.set(1.1 + Math.random() * 0.2, 1.1 + Math.random() * 0.2, 0.95 + Math.random() * 0.75);
        }
        for (let k = 0; k < p.visual.nosCores.length; k++) {
          const c = p.visual.nosCores[k];
          c.visible = dir.nosBurst;
          if (dir.nosBurst) c.scale.set(1.0, 1.0, 0.85 + Math.random() * 0.55);
        }
        for (let k = 0; k < p.visual.nosHalos.length; k++) {
          const h = p.visual.nosHalos[k];
          h.visible = dir.nosBurst;
          if (dir.nosBurst) h.scale.setScalar(1.0 + Math.random() * 0.35);
        }
        for (let k = 0; k < p.visual.backfireFlames.length; k++) {
          const bf = p.visual.backfireFlames[k];
          bf.visible = dir.backfirePulse;
          if (dir.backfirePulse) bf.scale.set(1.05, 1.05, 0.85 + Math.random() * 0.6);
        }

        // Celebratory Gold & Plasma-Cyan Pyrotechnic Spark Fountains flanking the car
        if (dir.fireworkIntensity > 0 && Math.random() < dir.fireworkIntensity * 0.88) {
          for (const pySide of [-4.2, 4.2]) {
            const ang = Math.random() * Math.PI * 2;
            const sparkHex =
              Math.random() < 0.46 ? '#F59E0B' : Math.random() < 0.75 ? '#38BDF8' : '#FEF08A';
            _v1.set(
              p.pos.x + pInfo.sample.right.x * pySide + (Math.random() - 0.5) * 1.2,
              p.pos.y + 0.35,
              p.pos.z + pInfo.sample.right.z * pySide + (Math.random() - 0.5) * 1.2,
            );
            _v2.set(
              Math.cos(ang) * (2.5 + Math.random() * 3.5),
              7.5 + Math.random() * 6.5,
              Math.sin(ang) * (2.5 + Math.random() * 3.5),
            );
            this.spawnParticle(_v1, _v2, sparkHex, 0.85, 0.9);
          }
        }
      } else if (outcome === 'loss') {
        // Smooth straight-ahead deceleration inside road lane (zero sideways crab-drift)
        const targetLossSpd = dir.beat === 1 ? 22 : 8;
        p.forwardSpeed = THREE.MathUtils.damp(Math.abs(p.forwardSpeed), targetLossSpd, 2.2, rawDt);
        p.lateralSpeed = 0;

        const curInfo = this.track.getClosestTrackInfo(p.pos.x, p.pos.z, p.trackIdx, p.pos.y);
        const roadYaw = Math.atan2(-curInfo.sample.tangent.x, -curInfo.sample.tangent.z);
        let hDiff = roadYaw - p.heading;
        while (hDiff > Math.PI) hDiff -= Math.PI * 2;
        while (hDiff < -Math.PI) hDiff += Math.PI * 2;
        p.heading += hDiff * Math.min(1, rawDt * 7.5);

        const lossFwdX = -Math.sin(p.heading);
        const lossFwdZ = -Math.cos(p.heading);
        p.pos.x += lossFwdX * p.forwardSpeed * slowDt;
        p.pos.z += lossFwdZ * p.forwardSpeed * slowDt;

        const pInfo = this.track.getClosestTrackInfo(p.pos.x, p.pos.z, p.trackIdx, p.pos.y);
        p.trackIdx = pInfo.sample.index;
        const maxLossLat = Math.max(2.0, this.track.roadHalfWidth - 2.6);
        if (Math.abs(pInfo.lateralOffset) > maxLossLat) {
          const ex = Math.abs(pInfo.lateralOffset) - maxLossLat;
          const sgn = Math.sign(pInfo.lateralOffset);
          p.pos.x -= pInfo.sample.right.x * sgn * ex;
          p.pos.z -= pInfo.sample.right.z * sgn * ex;
        }
        p.pos.y = pInfo.elevationY + ROAD_SURFACE_OFFSET;
        p.airHeight = 0;
        p.verticalVel = 0;
        p.visual.root.position.copy(p.pos);
        setAlignedObjectRotation(
          p.visual.root,
          pInfo.slopePitch,
          pInfo.bankAngle,
          pInfo.sample.tangent.x,
          pInfo.sample.tangent.z,
          p.heading,
        );
        p.visual.bodyGroup.rotation.x = THREE.MathUtils.damp(p.visual.bodyGroup.rotation.x, 0.02, 8, rawDt);
        p.visual.bodyGroup.rotation.y = THREE.MathUtils.damp(p.visual.bodyGroup.rotation.y, 0, 12, rawDt);
        p.visual.bodyGroup.rotation.z = THREE.MathUtils.damp(p.visual.bodyGroup.rotation.z, 0, 12, rawDt);
        p.visual.wheelFrontLeft.rotation.y = THREE.MathUtils.damp(p.visual.wheelFrontLeft.rotation.y, 0, 10, rawDt);
        p.visual.wheelFrontRight.rotation.y = THREE.MathUtils.damp(p.visual.wheelFrontRight.rotation.y, 0, 10, rawDt);

        const spin = (p.forwardSpeed * slowDt) / 0.36;
        for (let k = 0; k < p.visual.wheelSpinners.length; k++) {
          p.visual.wheelSpinners[k].rotation.x -= spin;
        }
        for (let k = 0; k < p.visual.nosFlames.length; k++) p.visual.nosFlames[k].visible = false;
        for (let k = 0; k < p.visual.nosCores.length; k++) p.visual.nosCores[k].visible = false;
        for (let k = 0; k < p.visual.nosHalos.length; k++) p.visual.nosHalos[k].visible = false;
        p.visual.brakeLightMat.emissiveIntensity = 4.2;
      } else {
        // Busted: surviving RPD interceptors aggressively box inward around the immobilized suspect
        for (let k = 0; k < p.visual.nosFlames.length; k++) p.visual.nosFlames[k].visible = false;
        for (let k = 0; k < p.visual.nosCores.length; k++) p.visual.nosCores[k].visible = false;
        for (let k = 0; k < p.visual.nosHalos.length; k++) p.visual.nosHalos[k].visible = false;
        p.visual.bodyGroup.rotation.y = THREE.MathUtils.damp(p.visual.bodyGroup.rotation.y, 0, 10, rawDt);
        p.visual.bodyGroup.rotation.z = THREE.MathUtils.damp(p.visual.bodyGroup.rotation.z, 0, 10, rawDt);
        p.visual.wheelFrontLeft.rotation.y = THREE.MathUtils.damp(p.visual.wheelFrontLeft.rotation.y, dir.counterSteerAngle, 6, rawDt);
        p.visual.wheelFrontRight.rotation.y = THREE.MathUtils.damp(p.visual.wheelFrontRight.rotation.y, dir.counterSteerAngle, 6, rawDt);
        p.visual.brakeLightMat.emissiveIntensity = Math.sin(this.outroTimer * 14) > 0 ? 4.8 : 0.8;

        for (let ci = 0; ci < this.cops.length; ci++) {
          const cop = this.cops[ci];
          if (cop.wrecked) continue;
          const dx = p.pos.x - cop.pos.x;
          const dz = p.pos.z - cop.pos.z;
          const dist = Math.hypot(dx, dz);
          if (dist > 4.6 && dist < 85) {
            const nx = dx / dist;
            const nz = dz / dist;
            cop.pos.x += nx * Math.min(dist - 4.6, 18 * rawDt);
            cop.pos.z += nz * Math.min(dist - 4.6, 18 * rawDt);
            cop.heading = Math.atan2(-nx, -nz);
          }
          const cInfo = this.track.getClosestTrackInfo(cop.pos.x, cop.pos.z, cop.trackIdx, cop.pos.y);
          cop.trackIdx = cInfo.sample.index;
          const maxCopLat = this.track.barrierHalfWidth - 1.4;
          if (Math.abs(cInfo.lateralOffset) > maxCopLat) {
            const cSign = Math.sign(cInfo.lateralOffset);
            const cEx = Math.abs(cInfo.lateralOffset) - maxCopLat;
            cop.pos.x -= cInfo.sample.right.x * cSign * cEx;
            cop.pos.z -= cInfo.sample.right.z * cSign * cEx;
          }
          cop.pos.y = cInfo.elevationY + ROAD_SURFACE_OFFSET;
          cop.visual.root.position.copy(cop.pos);
          setAlignedObjectRotation(
            cop.visual.root,
            cInfo.slopePitch,
            cInfo.bankAngle,
            cInfo.sample.tangent.x,
            cInfo.sample.tangent.z,
            cop.heading,
          );
        }
        // Radiator / pinned tire steam plume rising from busted hood
        if (Math.random() < dir.smokeIntensity * 0.72) {
          _v1.set(p.pos.x + fwdX * 1.15 + (Math.random() - 0.5) * 0.8, p.pos.y + 0.75, p.pos.z + fwdZ * 1.15 + (Math.random() - 0.5) * 0.8);
          _v2.set((Math.random() - 0.5) * 1.2, 2.2 + Math.random() * 1.6, (Math.random() - 0.5) * 1.2);
          this.spawnParticle(_v1, _v2, '#CBD5E1', 0.95, 0.78);
        }
      }

      // Brake rotor thermal glow during outro slide / braking
      for (let k = 0; k < p.visual.rotorGlowMats.length; k++) {
        p.visual.rotorGlowMats[k].emissiveIntensity = THREE.MathUtils.damp(
          p.visual.rotorGlowMats[k].emissiveIntensity,
          dir.rotorGlow * 2.6,
          6,
          rawDt,
        );
      }

      for (let i = 0; i < this.racers.length; i++) {
        const r = this.racers[i];
        if (!r.isPlayer && !r.knockedOut) this.updateAiRacer(r, slowDt);
      }
      for (let ci = 0; ci < this.cops.length; ci++) {
        const cop = this.cops[ci];
        cop.flashPhase += rawDt * (outcome === 'busted' ? 24 : 12);
        const alt = Math.sin(cop.flashPhase) > 0;
        if (cop.visual.lightbarRed && cop.visual.lightbarBlue) {
          cop.visual.lightbarRed.emissiveIntensity = alt ? 6.2 : 0.18;
          cop.visual.lightbarBlue.emissiveIntensity = alt ? 0.18 : 6.2;
        }
        if (cop.visual.lightbarHaloRed && cop.visual.lightbarHaloBlue) {
          cop.visual.lightbarHaloRed.visible = !cop.wrecked && alt;
          cop.visual.lightbarHaloBlue.visible = !cop.wrecked && !alt;
        }
      }

      const orbitAngle = p.heading + dir.orbitAngleOffset;
      let camX = p.pos.x + Math.sin(orbitAngle) * dir.camDist;
      let camZ = p.pos.z + Math.cos(orbitAngle) * dir.camDist;
      const camTrackInfo = this.track.getClosestTrackInfo(camX, camZ, p.trackIdx, p.pos.y);
      const maxOutroCamLat = Math.max(2.4, this.track.barrierHalfWidth - 1.35);
      if (Math.abs(camTrackInfo.lateralOffset) > maxOutroCamLat) {
        const latSign = Math.sign(camTrackInfo.lateralOffset);
        const pull = Math.abs(camTrackInfo.lateralOffset) - maxOutroCamLat;
        camX -= camTrackInfo.sample.right.x * latSign * pull;
        camZ -= camTrackInfo.sample.right.z * latSign * pull;
      }
      const groundSafeY = Math.max(p.pos.y, camTrackInfo.elevationY) + 1.15;
      const camY = Math.max(p.pos.y + dir.camHeight, groundSafeY);
      const lookFwdX = -Math.sin(p.heading);
      const lookFwdZ = -Math.cos(p.heading);
      _v2.set(
        p.pos.x + lookFwdX * dir.lookAheadBias,
        p.pos.y + dir.lookYOffset,
        p.pos.z + lookFwdZ * dir.lookAheadBias,
      );
      if (dir.cameraCutSnap) {
        this.camPos.set(camX, camY, camZ);
        this.camLook.copy(_v2);
        this.camera.position.copy(this.camPos);
      } else {
        this.camPos.x = THREE.MathUtils.damp(this.camPos.x, camX, 6.2, rawDt);
        this.camPos.y = THREE.MathUtils.damp(this.camPos.y, camY, 6.2, rawDt);
        this.camPos.z = THREE.MathUtils.damp(this.camPos.z, camZ, 6.2, rawDt);
        this.camLook.x = THREE.MathUtils.damp(this.camLook.x, _v2.x, 8.5, rawDt);
        this.camLook.y = THREE.MathUtils.damp(this.camLook.y, _v2.y, 8.5, rawDt);
        this.camLook.z = THREE.MathUtils.damp(this.camLook.z, _v2.z, 8.5, rawDt);
        this.camera.position.copy(this.camPos);
      }
      this.camera.lookAt(this.camLook);
      this.camRollTilt = THREE.MathUtils.damp(this.camRollTilt, dir.camRoll, 6.0, rawDt);
      if (Math.abs(this.camRollTilt) > 0.0005) {
        this.camera.rotation.z += this.camRollTilt;
      }
      if (Math.abs(this.camera.fov - dir.camFov) > 0.15) {
        this.camera.fov = THREE.MathUtils.damp(this.camera.fov, dir.camFov, 7, rawDt);
        this.camera.updateProjectionMatrix();
      }
      this.sunLight.position.set(p.pos.x + 65, p.pos.y + 58, p.pos.z - 45);
      this.sunLight.target.position.copy(p.pos);
      if (this.skyDomeMesh) this.skyDomeMesh.position.set(p.pos.x, p.pos.y * 0.2, p.pos.z);
      if (dir.nosBurst) {
        this.emitCarNitrousTrail(p.visual, p.spec, p.heading, p.slopePitch, p.forwardSpeed, p.lateralSpeed, rawDt, 1);
      } else {
        this.nitrousTrail.core.resetContinuity();
      }
      this.updateSpeedStreaks(rawDt, dir.nosBurst);
      this.updateParticles(rawDt);
      this.nitrousTrail.update(rawDt);
      this.updateDebris(rawDt);
      this.updateRain(rawDt);
      this.emitTelemetry(this.getTotalLaps(), false);
      return;
    }

    // 2. Intense 2-Cut Starting-Grid Cinematic (Cut 1: Low Rival Nose Sweep -> Cut 2: Exhaust Backfire + Tire Smoke Rev)
    if (this.introTimer > 0) {
      this.introTimer = Math.max(0, this.introTimer - rawDt);
      const t = THREE.MathUtils.clamp(1 - this.introTimer / this.introDuration, 0, 1);
      const p = this.player;
      const rival = this.racers.find((r) => !r.isPlayer) ?? p;

      // Aggressive engine torque tremble on every racer idling/revving on the grid
      for (let i = 0; i < this.racers.length; i++) {
        const rc = this.racers[i];
        const phase = nowSec * 42 + i * 1.9;
        rc.visual.bodyGroup.rotation.z = Math.sin(phase) * 0.011;
        rc.visual.bodyGroup.rotation.x = -0.014 + Math.sin(nowSec * 19 + i) * 0.008;
      }

      if (t < 0.50) {
        // Cut 1: Low dramatic rival face-off pass sweeping across rival headlights toward player nose
        const sub = t / 0.50;
        const ease1 = sub * sub * (3 - 2 * sub);
        const rFwdX = -Math.sin(rival.heading);
        const rFwdZ = -Math.cos(rival.heading);
        const rRightX = Math.cos(rival.heading);
        const rRightZ = -Math.sin(rival.heading);

        const latSweep = THREE.MathUtils.lerp(-2.8, 3.1, ease1);
        const aheadDist = THREE.MathUtils.lerp(4.8, 3.4, ease1);
        const cx = rival.pos.x + rFwdX * aheadDist + rRightX * latSweep;
        const cz = rival.pos.z + rFwdZ * aheadDist + rRightZ * latSweep;
        const cy = rival.pos.y + THREE.MathUtils.lerp(0.92, 1.24, ease1);

        this.camera.position.set(cx, cy, cz);
        this.camera.lookAt(
          THREE.MathUtils.lerp(rival.pos.x, p.pos.x, ease1 * 0.32),
          rival.pos.y + 0.72,
          THREE.MathUtils.lerp(rival.pos.z, p.pos.z, ease1 * 0.32),
        );
        if (Math.abs(this.camera.fov - 46) > 0.1) {
          this.camera.fov = 46;
          this.camera.updateProjectionMatrix();
        }
        for (let k = 0; k < p.visual.backfireFlames.length; k++) {
          p.visual.backfireFlames[k].visible = false;
        }
      } else {
        // Cut 2: Tight low rear-bumper launch cam behind player with exhaust backfires & tire warmup smoke
        const sub = (t - 0.50) / 0.50;
        const ease2 = sub * sub * (3 - 2 * sub);
        const pFwdX = -Math.sin(p.heading);
        const pFwdZ = -Math.cos(p.heading);
        const pRightX = Math.cos(p.heading);
        const pRightZ = -Math.sin(p.heading);

        const dist = THREE.MathUtils.lerp(3.85, 6.25, ease2);
        const height = THREE.MathUtils.lerp(0.96, 2.38, ease2);
        const latShift = THREE.MathUtils.lerp(-1.15, 0, ease2);
        const cx = p.pos.x - pFwdX * dist + pRightX * latShift;
        const cz = p.pos.z - pFwdZ * dist + pRightZ * latShift;

        this.camera.position.set(cx, p.pos.y + height, cz);
        this.camera.lookAt(
          p.pos.x + pFwdX * THREE.MathUtils.lerp(2.2, 22, ease2),
          p.pos.y + THREE.MathUtils.lerp(0.68, 1.12, ease2),
          p.pos.z + pFwdZ * THREE.MathUtils.lerp(2.2, 22, ease2),
        );
        const targetFov = THREE.MathUtils.lerp(50, 64, ease2);
        if (Math.abs(this.camera.fov - targetFov) > 0.1) {
          this.camera.fov = targetFov;
          this.camera.updateProjectionMatrix();
        }

        const firePulse = Math.sin(sub * Math.PI * 5.2) > 0.45;
        for (let k = 0; k < p.visual.backfireFlames.length; k++) {
          const f = p.visual.backfireFlames[k];
          f.visible = firePulse;
          if (firePulse) f.scale.set(1.05, 1.05, 0.85 + Math.random() * 0.8);
        }
        if (firePulse && Math.random() < 0.65) {
          _v1.set(p.pos.x - pFwdX * 2.15 + pRightX * (Math.random() > 0.5 ? 0.36 : -0.36), p.pos.y + 0.36, p.pos.z - pFwdZ * 2.15);
          _v2.set(-pFwdX * 8 + (Math.random() - 0.5) * 2.5, 0.6 + Math.random() * 0.9, -pFwdZ * 8 + (Math.random() - 0.5) * 2.5);
          this.spawnParticle(_v1, _v2, '#F97316', 0.48, 0.22);
        }
        if (Math.random() < 0.55) {
          const rearSide = Math.random() > 0.5 ? 0.85 : -0.85;
          _v1.set(p.pos.x - pFwdX * 1.45 + pRightX * rearSide, p.pos.y + 0.18, p.pos.z - pFwdZ * 1.45 + pRightZ * rearSide);
          _v2.set(-pFwdX * 2.4 + (Math.random() - 0.5) * 1.6, 1.1 + Math.random() * 0.8, -pFwdZ * 2.4 + (Math.random() - 0.5) * 1.6);
          this.spawnParticle(_v1, _v2, '#CBD5E1', 0.72, 0.45);
        }
      }
      this.camPos.copy(this.camera.position);

      const autoBlip = t >= 0.48 ? 0.52 + Math.abs(Math.sin(t * 14)) * 0.38 : 0.30;
      const targetRev = this.input.throttle || this.gamepadThrottleDown ? 0.94 : autoBlip;
      this.gridRevRpm = THREE.MathUtils.damp(this.gridRevRpm, targetRev, 8.5, rawDt);
      soundEngine.update({
        active: true,
        rpm: this.gridRevRpm,
        throttle: this.input.throttle || t >= 0.50,
        gear: 0,
        speedKmh: 0,
        nosActive: false,
        driftSlip: 0,
        copProximity: 0,
        onCurb: false,
        airborne: false,
        inTunnel: false,
        timeScale: 1.0,
      });

      this.sunLight.position.set(p.pos.x + 65, p.pos.y + 58, p.pos.z - 45);
      this.sunLight.target.position.copy(p.pos);
      if (this.skyDomeMesh) this.skyDomeMesh.position.set(p.pos.x, p.pos.y * 0.2, p.pos.z);
      this.updateParticles(rawDt);
      this.nitrousTrail.update(rawDt);
      this.updateRain(rawDt);
      this.emitTelemetry(this.getTotalLaps(), false);
      return;
    }

    if (this.countdownTimer > 0) {
      this.countdownTimer -= rawDt;
      const cInt = Math.ceil(this.countdownTimer);
      if (cInt < this.lastCountdownInt && cInt >= 1 && cInt <= 3) {
        this.lastCountdownInt = cInt;
        soundEngine.triggerCountdownTick(false);
      }
      const launchThrottle = this.input.throttle || this.gamepadThrottleDown;
      const revTarget = launchThrottle ? 0.915 + Math.sin(nowSec * 22) * 0.032 : 0.24;
      this.gridRevRpm = THREE.MathUtils.damp(
        this.gridRevRpm,
        revTarget,
        launchThrottle ? 4.8 : 5.5,
        rawDt,
      );
      for (let i = 0; i < this.racers.length; i++) {
        const rc = this.racers[i];
        const amp = rc.isPlayer ? (launchThrottle ? 0.0045 : 0.0018) : 0.003;
        rc.visual.bodyGroup.rotation.z = Math.sin(nowSec * 16 + i * 1.7) * amp;
        rc.visual.bodyGroup.rotation.x = launchThrottle && rc.isPlayer ? -0.015 : -0.005;
      }
      if (launchThrottle && Math.random() < 0.45) {
        const p = this.player;
        const pFwdX = -Math.sin(p.heading);
        const pFwdZ = -Math.cos(p.heading);
        const pRightX = Math.cos(p.heading);
        const pRightZ = -Math.sin(p.heading);
        const rearSide = Math.random() > 0.5 ? 0.85 : -0.85;
        _v1.set(p.pos.x - pFwdX * 1.45 + pRightX * rearSide, p.pos.y + 0.18, p.pos.z - pFwdZ * 1.45 + pRightZ * rearSide);
        _v2.set(-pFwdX * 2.5 + (Math.random() - 0.5) * 1.5, 1.0 + Math.random() * 0.9, -pFwdZ * 2.5 + (Math.random() - 0.5) * 1.5);
        this.spawnParticle(_v1, _v2, '#E2E8F0', 0.65, 0.38);
      }
      soundEngine.update({
        active: true,
        rpm: this.gridRevRpm,
        throttle: launchThrottle,
        gear: 0,
        speedKmh: 0,
        nosActive: false,
        driftSlip: 0,
        copProximity: 0,
        onCurb: false,
        airborne: false,
        inTunnel: false,
        timeScale: 1.0,
      });
      if (this.countdownTimer <= 0) {
        for (let i = 0; i < this.racers.length; i++) {
          this.racers[i].visual.bodyGroup.rotation.set(0, 0, 0);
        }
        this.player.visual.backfireFlames.forEach((f) => (f.visible = false));
        soundEngine.triggerCountdownTick(true);
        const cfg = this.raceParams?.playerConfig;
        const launch = evaluateCountdownLaunch(
          this.gridRevRpm,
          launchThrottle,
          cfg ? cfg.turboLevel : 1,
        );
        // Competitive AI grid launch off GO so rivals fight side-by-side into Turn 1
        const launchDiff = this.getRaceDifficulty();
        const aiBaseLaunchMs =
          launchDiff === 'Expert'
            ? 22.0
            : launchDiff === 'Hard'
              ? 19.5
              : launchDiff === 'Medium'
                ? 13.0
                : 9.5;
        for (let i = 0; i < this.racers.length; i++) {
          const rc = this.racers[i];
          if (rc.isPlayer || !rc.brain) continue;
          const bossBonus =
            this.raceParams?.mode === 'blacklist'
              ? launchDiff === 'Easy'
                ? 0.5
                : launchDiff === 'Medium'
                  ? 1.2
                  : 2.5
              : 0;
          const jitter = Math.max(-1.2, 1.2 - i * 0.65);
          rc.forwardSpeed = Math.max(rc.forwardSpeed, aiBaseLaunchMs + bossBonus + jitter);
          if (launchDiff === 'Hard' || launchDiff === 'Expert') {
            rc.brain.nosBurstTimer = 1.15;
          }
        }
        if (launch.speedBoostMs > 0) {
          this.player.forwardSpeed = launch.speedBoostMs;
          this.driftBoostTimer = Math.max(this.driftBoostTimer, launch.boostDurationSec);
          this.nitrous = Math.min(100, this.nitrous + launch.nosBonus);
          this.sessionBounty += launch.bountyBonus;
          const p = this.player;
          const fwdX = -Math.sin(p.heading);
          const fwdZ = -Math.cos(p.heading);
          const puffCount = launch.wheelspinParticles ? 12 : 8;
          for (let s = 0; s < puffCount; s++) {
            _v1.set(
              p.pos.x - fwdX * 1.65 + (Math.random() - 0.5) * 1.4,
              p.pos.y + 0.25,
              p.pos.z - fwdZ * 1.65 + (Math.random() - 0.5) * 1.4,
            );
            _v2.set(-fwdX * (4 + Math.random() * 4), 1.4 + Math.random() * 1.8, -fwdZ * (4 + Math.random() * 4));
            this.spawnParticle(
              _v1,
              _v2,
              launch.grade === 'perfect' ? '#38BDF8' : '#E2E8F0',
              0.85,
              0.45,
            );
          }
          if (launch.grade === 'perfect') {
            soundEngine.triggerPerfectLaunch();
          }
          this.pushCallout(launch.callout, launch.grade === 'wheelspin' ? 'amber' : 'emerald');
        } else {
          this.pushCallout(launch.callout, 'emerald');
        }
      }
      this.updateCamera(rawDt);
      this.updateParticles(rawDt);
      this.emitTelemetry(this.getTotalLaps(), false);
      return;
    }

    if (this.takedownCamTimer > 0) {
      this.takedownCamTimer = Math.max(0, this.takedownCamTimer - rawDt);
    }

    const throttleDown = this.input.throttle || this.gamepadThrottleDown;
    const wantsBreaker =
      (this.input.speedbreaker || this.gamepadBreakerDown) &&
      this.speedbreaker > 4 &&
      this.player.forwardSpeed > 10;
    if (wantsBreaker !== this.isSpeedbreaker) {
      soundEngine.triggerSpeedbreaker(wantsBreaker);
    }
    this.isSpeedbreaker = wantsBreaker;
    const timeScale = this.isSpeedbreaker
      ? 0.42
      : this.takedownCamTimer > 0
        ? TAKEDOWN_CAM_TIMESCALE
        : 1.0;

    if (this.isSpeedbreaker) {
      this.speedbreaker = Math.max(0, this.speedbreaker - rawDt * 14);
    } else {
      this.speedbreaker = Math.min(100, this.speedbreaker + rawDt * 11);
    }

    if (this.nearMissComboTimer > 0) {
      this.nearMissComboTimer = Math.max(0, this.nearMissComboTimer - rawDt);
      if (this.nearMissComboTimer === 0) this.nearMissCombo = 0;
    }
    stepStyleComboState(this.styleComboState, null, rawDt);
    if (this.speedTrapFlashTimer > 0) {
      this.speedTrapFlashTimer = Math.max(0, this.speedTrapFlashTimer - rawDt);
    }
    if (this.driftBoostTimer > 0) {
      this.driftBoostTimer = Math.max(0, this.driftBoostTimer - rawDt);
    }
    if (this.boostPadTimer > 0) {
      this.boostPadTimer = Math.max(0, this.boostPadTimer - rawDt);
    }
    if (this.jammerCloakTimer > 0) {
      this.jammerCloakTimer = Math.max(0, this.jammerCloakTimer - rawDt);
    }
    if (this.chopperJammedTimer > 0) {
      this.chopperJammedTimer = Math.max(0, this.chopperJammedTimer - rawDt);
    }
    if (this.shortcutEscapeCooldown > 0) {
      this.shortcutEscapeCooldown = Math.max(0, this.shortcutEscapeCooldown - rawDt);
    }
    for (let bi = 0; bi < this.baySwapCooldowns.length; bi++) {
      if (this.baySwapCooldowns[bi] > 0) {
        this.baySwapCooldowns[bi] = Math.max(0, this.baySwapCooldowns[bi] - rawDt);
      }
    }
    if (this.introTimer <= 0 && this.countdownTimer <= 0) {
      this.jammerCharge = Math.min(100, this.jammerCharge + rawDt * EMP_JAMMER_PASSIVE_REGEN_PER_SEC);
    }
    if (this.upshiftKickTimer > 0) {
      this.upshiftKickTimer = Math.max(0, this.upshiftKickTimer - rawDt);
    }
    if (this.spikedTimer > 0) {
      this.spikedTimer = Math.max(0, this.spikedTimer - rawDt);
    }
    if (this.recklessInfractionTimer > 0) {
      this.recklessInfractionTimer = Math.max(0, this.recklessInfractionTimer - rawDt);
    }

    // Fixed 1/120s physics timestep accumulator with crisp micro-hitstop freeze on heavy takedowns/shunts
    const tPhysStart = performance.now();
    const hitstopStep = stepHitstopTimer(this.hitstopTimer, rawDt);
    this.hitstopTimer = hitstopStep.nextTimerSec;
    const physBudget = getPhysicsFrameBudget(this.fpsMode);
    if (!hitstopStep.frozen) {
      this.physicsAccumulator = Math.min(
        this.physicsAccumulator + rawDt,
        FIXED_PHYSICS_DT * physBudget.maxSubsteps,
      );
    }
    let substeps = 0;
    let raceFinishedInStep = false;

    while (!hitstopStep.frozen && this.physicsAccumulator >= FIXED_PHYSICS_DT) {
      const fixedDt = FIXED_PHYSICS_DT * timeScale;
      this.physicsAccumulator -= FIXED_PHYSICS_DT;
      substeps++;

      this.raceElapsedMs += fixedDt * 1000;

      // Tollbooth Countdown Clock
      if (this.raceParams.mode === 'tollbooth') {
        this.tollboothTimeLeftMs = Math.max(0, this.tollboothTimeLeftMs - fixedDt * 1000);
        if (this.tollboothTimeLeftMs <= 0) {
          this.completeRace(false, false, true);
          raceFinishedInStep = true;
          break;
        }
      }

      // Snapshot previous poses for smooth render interpolation across racers, traffic, and police
      this.playerPrevHeaveOffset = this.playerHeaveOffset;
      for (let i = 0; i < this.racers.length; i++) {
        const r = this.racers[i];
        r.prevPos.copy(r.pos);
        r.prevHeading = r.heading;
        r.prevSlopePitch = r.slopePitch;
        r.prevBankRoll = r.bankRoll;
        r.prevPitch = r.pitch;
        r.prevRoll = r.roll;
        r.prevAirHeight = r.airHeight;
      }
      for (let i = 0; i < this.traffic.length; i++) {
        const t = this.traffic[i];
        t.prevPos.copy(t.pos);
        t.prevHeading = t.heading;
        t.prevSlopePitch = t.slopePitch;
        t.prevBankAngle = t.bankAngle;
      }
      for (let i = 0; i < this.cops.length; i++) {
        const c = this.cops[i];
        c.prevPos.copy(c.pos);
        c.prevHeading = c.heading;
        c.prevSlopePitch = c.slopePitch;
        c.prevBankAngle = c.bankAngle;
      }

      this.stepPlayerPhysics(fixedDt, FIXED_PHYSICS_DT);
      for (let i = 0; i < this.racers.length; i++) {
        const r = this.racers[i];
        if (r.shuntCooldown > 0) r.shuntCooldown = Math.max(0, r.shuntCooldown - fixedDt);
        if (r.copSlowdownTimer > 0) r.copSlowdownTimer = Math.max(0, r.copSlowdownTimer - fixedDt);
        if (r.shortcutPassCooldown > 0) r.shortcutPassCooldown = Math.max(0, r.shortcutPassCooldown - fixedDt);
        for (let t = 0; t < r.trapCooldowns.length; t++) {
          if (r.trapCooldowns[t] > 0) r.trapCooldowns[t] = Math.max(0, r.trapCooldowns[t] - fixedDt);
        }
        if (!r.isPlayer && !r.knockedOut) this.updateAiRacer(r, fixedDt, FIXED_PHYSICS_DT);
      }
      this.updateCivilianTraffic(fixedDt);
      this.resolveCarCollisions();
      this.updateTrackInteractions(fixedDt);
      this.updatePolicePursuit(fixedDt, FIXED_PHYSICS_DT);
      this.enforcePostCollisionBarrierSafety();

      if (this.raceParams.mode === 'drift' && this.countdownTimer <= 0 && this.introTimer <= 0) {
        const driftStep = stepDriftChain(this.driftChain, {
          isDrifting: this.isDrifting,
          forwardSpeedMs: this.player.forwardSpeed,
          lateralSpeedMs: this.player.lateralSpeed,
          dt: fixedDt,
          countdownActive: false,
        });
        if (driftStep.bankedThisTick > 0) {
          soundEngine.triggerOvertake();
          this.pushCallout(
            driftStep.newRank
              ? `RANK UP: ${driftStep.newRank.toUpperCase()}! BANKED +${driftStep.bankedThisTick.toLocaleString()}`
              : `BANKED +${driftStep.bankedThisTick.toLocaleString()} PTS! SAFE: ${this.driftChain.bankedScore.toLocaleString()}`,
            'emerald',
          );
        }
        if (driftStep.timeExpired) {
          this.completeRace(false);
          raceFinishedInStep = true;
          break;
        }
      }

      if (this.rewindImmunityTimer > 0) {
        this.rewindImmunityTimer = Math.max(0, this.rewindImmunityTimer - fixedDt);
      }
      if (this.rewindBuffer.shouldCapture(fixedDt)) {
        this.captureRewindFrame();
      }
      this.ghostRecorder.sample(
        fixedDt,
        this.raceElapsedMs / 1000,
        this.player.pos,
        this.player.heading,
        this.player.slopePitch,
        this.player.bankRoll,
      );

      // Ensure post-collision positions don't create interpolation jitter on wall snaps
      if (this.raceParams.mode === 'knockout') {
        let activeCount = 0;
        let lap2Count = 0;
        let lap3Count = 0;
        for (let i = 0; i < this.racers.length; i++) {
          const r = this.racers[i];
          if (!r.knockedOut) {
            activeCount++;
            if (r.lap >= 2) lap2Count++;
            if (r.lap >= 3) lap3Count++;
          }
        }
        if (activeCount === 4 && lap2Count >= 3) {
          this.sortedRacersScratch.length = 0;
          for (let i = 0; i < this.racers.length; i++) {
            if (!this.racers[i].knockedOut) this.sortedRacersScratch.push(this.racers[i]);
          }
          this.sortedRacersScratch.sort((a, b) => b.totalProgress - a.totalProgress);
          const loser = this.sortedRacersScratch[this.sortedRacersScratch.length - 1];
          loser.knockedOut = true;
          loser.visual.root.visible = false;
          if (loser.isPlayer) {
            this.completeRace(false, true);
            raceFinishedInStep = true;
            break;
          }
          this.pushCallout(`KNOCKOUT! ${loser.name} ELIMINATED · 3 RACERS LEFT`, 'red');
          soundEngine.triggerBeep(true);
        } else if (activeCount === 3 && lap3Count >= 2) {
          this.sortedRacersScratch.length = 0;
          for (let i = 0; i < this.racers.length; i++) {
            if (!this.racers[i].knockedOut) this.sortedRacersScratch.push(this.racers[i]);
          }
          this.sortedRacersScratch.sort((a, b) => b.totalProgress - a.totalProgress);
          const loser = this.sortedRacersScratch[this.sortedRacersScratch.length - 1];
          loser.knockedOut = true;
          loser.visual.root.visible = false;
          if (loser.isPlayer) {
            this.completeRace(false, true);
            raceFinishedInStep = true;
            break;
          }
          this.pushCallout(`KNOCKOUT! ${loser.name} ELIMINATED · FINAL DUEL!`, 'amber');
          soundEngine.triggerBeep(true);
        }
      }

      const totalLaps = this.getTotalLaps();
      if (
        this.raceParams.mode !== 'pursuit' &&
        this.raceParams.mode !== 'freeroam' &&
        this.raceParams.mode !== 'tollbooth' &&
        this.player.lap > totalLaps &&
        !this.player.finished
      ) {
        this.player.finished = true;
        this.player.finishTimeMs = this.raceElapsedMs;
        this.completeRace(false);
        raceFinishedInStep = true;
        break;
      }
    }

    this.lastPhysicsMs = performance.now() - tPhysStart;
    this.lastSubsteps = substeps;
    if (raceFinishedInStep) return;

    const alpha = THREE.MathUtils.clamp(this.physicsAccumulator / FIXED_PHYSICS_DT, 0, 1);
    const dtRender = rawDt * timeScale;
    this.applyInterpolatedVisualsAndAudio(alpha, dtRender, rawDt, timeScale);
    this.syncTrafficAndPoliceVisuals(alpha, dtRender, rawDt);
    this.updateTrackVisuals(dtRender);

    if (this.heliGroup) {
      const heliAllowed =
        this.heatLevel >= 4 &&
        this.chopperJammedTimer <= 0 &&
        (this.pursuitState === 'pursuit' || (this.pursuitState === 'cooldown' && !this.isPlayerInTunnel() && !this.inCooldownZone));
      if (heliAllowed) {
        this.heliGroup.visible = true;
        const tNow = performance.now() * 0.0022;
        const hx = this.player.pos.x + Math.sin(tNow) * 14;
        const hz = this.player.pos.z + Math.cos(tNow) * 14;
        this.heliGroup.position.set(hx, this.player.pos.y + 42, hz);
        this.heliGroup.rotation.y = Math.atan2(this.player.pos.x - hx, this.player.pos.z - hz);
        this.heliGroup.rotation.x = 0.14;
        if (this.heliMainRotor) this.heliMainRotor.rotation.y += rawDt * 24;
        if (this.heliTailRotor) this.heliTailRotor.rotation.x += rawDt * 32;
        if (this.heliBeam) {
          this.heliBeam.rotation.z = Math.sin(tNow * 1.4) * 0.16;
          this.heliBeam.rotation.x = Math.cos(tNow * 1.1) * 0.16;
          const beamHidden = this.isPlayerInTunnel() || this.inCooldownZone || this.chopperJammedTimer > 0;
          this.heliBeam.visible = !beamHidden;
        }
      } else {
        this.heliGroup.visible = false;
      }
    }

    if (this.dynamicDayNight) {
      const sunTheta = this.weatherSnap.timeOfDayPhase * Math.PI * 2;
      const sunElev = 24 + Math.max(0, Math.sin((this.weatherSnap.timeOfDayPhase - 0.05) * Math.PI * 2)) * 46;
      this.sunLight.position.set(
        this.player.pos.x + Math.cos(sunTheta) * 72,
        this.player.pos.y + sunElev,
        this.player.pos.z + Math.sin(sunTheta) * 58,
      );
    } else {
      this.sunLight.position.set(this.player.pos.x + 65, this.player.pos.y + 58, this.player.pos.z - 45);
    }
    this.sunLight.target.position.copy(this.player.pos);

    this.updateCamera(rawDt, alpha);
    this.updateParticles(dtRender);
    this.nitrousTrail.update(dtRender);
    this.updateDebris(dtRender);
    this.updateShockwaves(rawDt);
    this.updateRain(rawDt);
    const nosDown = this.input.nitrous || this.gamepadNitrousDown;
    this.updateSpeedStreaks(
      rawDt,
      (nosDown && this.nitrous > 1 && throttleDown) || this.driftBoostTimer > 0 || this.boostPadTimer > 0,
    );

    const totalLaps = this.getTotalLaps();
    this.emitTelemetry(totalLaps, false);
  }

  private getRaceDifficulty(): TrackDifficulty {
    if (!this.raceParams) return this.difficultyMode !== 'auto' ? this.difficultyMode : 'Medium';
    if (this.raceParams.difficultyOverride && this.raceParams.difficultyOverride !== 'auto') {
      return this.raceParams.difficultyOverride;
    }
    if (this.difficultyMode !== 'auto') {
      return this.difficultyMode;
    }
    if (this.raceParams.mode === 'blacklist' && this.raceParams.rival) {
      const rank = this.raceParams.rival.rank;
      if (rank <= 5) return 'Expert';
      if (rank <= 12) return 'Hard';
      return 'Medium';
    }
    if (this.raceParams.mission?.difficulty) return this.raceParams.mission.difficulty;
    return TRACKS.find((t) => t.id === this.raceParams!.trackId)?.difficulty ?? 'Medium';
  }

  private handlePlayerDriftImpact(impactSpeedMps: number) {
    if (this.raceParams?.mode !== 'drift' || impactSpeedMps <= 8) return;
    const shred = shredDriftChain(this.driftChain);
    if (shred.lostPoints > 0) {
      this.pushCallout(
        `CHAIN SHREDDED! -${shred.lostPoints.toLocaleString()} AT-RISK (BANKED SAFE)`,
        'red',
      );
    }
  }

  private getTotalLaps(): number {
    if (!this.raceParams) return 3;
    if (this.raceParams.mode === 'pursuit' || this.raceParams.mode === 'freeroam' || this.raceParams.mode === 'drift') return 99;
    if (this.raceParams.mode === 'tollbooth') return 2;
    if (this.raceParams.mode === 'sprint') return 1;
    if (this.raceParams.mode === 'speedtrap') return this.raceParams.mission?.laps ?? 1;
    if (this.raceParams.mode === 'knockout') return 3;
    if (this.raceParams.mode === 'blacklist' && this.raceParams.rival) return this.raceParams.rival.laps;
    if (this.raceParams.mission?.laps) return this.raceParams.mission.laps;
    return TRACKS.find((t) => t.id === this.raceParams!.trackId)?.defaultLaps ?? 3;
  }

  private captureRewindFrame() {
    const slot = this.rewindBuffer.borrowNextWriteSlot();
    slot.raceElapsedMs = this.raceElapsedMs;
    slot.currentLapStartMs = this.currentLapStartMs;
    slot.tollboothTimeLeftMs = this.tollboothTimeLeftMs;
    slot.tollboothCheckpoint = this.tollboothCheckpoint;
    slot.driftTimeLeftMs = this.driftChain.timeLeftMs;
    slot.driftBankedScore = this.driftChain.bankedScore;
    slot.driftAtRiskFloat = this.driftChain.atRiskFloat;
    slot.driftMultiplier = this.driftChain.multiplier;
    slot.driftImpactsShredded = this.driftChain.impactsShredded;
    slot.driftCleanBankedChains = this.driftChain.cleanBankedChains;
    slot.nitrous = this.nitrous;
    slot.speedbreaker = this.speedbreaker;
    slot.sessionBounty = this.sessionBounty;

    for (let i = 0; i < slot.racers.length; i++) {
      const dst = slot.racers[i];
      if (i >= this.racers.length) {
        dst.active = false;
        continue;
      }
      const r = this.racers[i];
      dst.active = true;
      dst.x = r.pos.x;
      dst.y = r.pos.y;
      dst.z = r.pos.z;
      dst.heading = r.heading;
      dst.slopePitch = r.slopePitch;
      dst.bankRoll = r.bankRoll;
      dst.forwardSpeed = r.forwardSpeed;
      dst.lateralSpeed = r.lateralSpeed;
      dst.steerAngle = r.steerAngle;
      dst.pitch = r.pitch;
      dst.roll = r.roll;
      dst.airHeight = r.airHeight;
      dst.verticalVel = r.verticalVel;
      dst.airTimeTotal = r.airTimeTotal;
      dst.trackIdx = r.trackIdx;
      dst.progress = r.progress;
      dst.lap = r.lap;
      dst.totalProgress = r.totalProgress;
      dst.activeShortcutId = r.activeShortcutId;
      dst.reachedShortcutCore = r.reachedShortcutCore;
      dst.speedTrapTotalKmh = r.speedTrapTotalKmh;
      dst.speedTrapHits = r.speedTrapHits;
      dst.finished = r.finished;
      dst.knockedOut = r.knockedOut;
      dst.busted = r.busted;
      dst.frontDamage = r.frontDamage;
      dst.rearDamage = r.rearDamage;
      dst.sideDamage = r.sideDamage;
      dst.detachedHood = r.detachedHood;
      dst.detachedFrontBumper = r.detachedFrontBumper;
      dst.detachedRearBumper = r.detachedRearBumper;
      dst.detachedSpoiler = r.detachedSpoiler;
      dst.dmgEngine = r.damageState.engine;
      dst.dmgSteering = r.damageState.steering;
      dst.dmgBrakes = r.damageState.brakes;
      dst.dmgRadiator = r.damageState.radiator;
      dst.dmgTyres = r.damageState.tyres;
      dst.dmgBody = r.damageState.body;
      dst.coolantTemp = r.damageState.coolantTemp;
      dst.pullSign = r.damageState.pullSign;
    }
  }

  private computeGearAndRpm(forwardSpeed: number, throttle: boolean): { gear: number; rpm: number } {
    const state = computeGearboxDriveState(forwardSpeed, throttle);
    return { gear: state.gear, rpm: state.rpm };
  }

  private stepPlayerPhysics(dt: number, rawFixedDt: number) {
    const p = this.player!;
    const track = this.track!;
    const cfg = this.raceParams!.playerConfig;
    const stats = computeEffectiveStats(p.spec, cfg);

    const throttleDown = this.input.throttle || this.gamepadThrottleDown;
    const brakeDown = this.input.brake || this.gamepadBrakeDown;
    const handbrakeDown = this.input.handbrake || this.gamepadHandbrakeDown;
    const nitrousDown = this.input.nitrous || this.gamepadNitrousDown;

    const baseMaxMs = stats.topSpeedKmh / 3.6;
    const nosActive = nitrousDown && this.nitrous > 1 && throttleDown;
    const nosJustStarted = nosActive && !this.wasNosActive;
    this.wasNosActive = nosActive;
    const boostFlare = nosActive || this.driftBoostTimer > 0 || this.boostPadTimer > 0;

    // Aerodynamic Slipstream check
    const pFwdX = -Math.sin(p.heading);
    const pFwdZ = -Math.cos(p.heading);
    let drafting = false;
    if (p.forwardSpeed > 28 && throttleDown) {
      for (let i = 0; i < this.racers.length && !drafting; i++) {
        const other = this.racers[i];
        if (other.isPlayer) continue;
        const dx = other.pos.x - p.pos.x;
        const dz = other.pos.z - p.pos.z;
        const fwdDist = dx * pFwdX + dz * pFwdZ;
        if (fwdDist > 4 && fwdDist < 46) {
          const latDist = Math.abs(dx * -pFwdZ + dz * pFwdX);
          if (latDist < 3.6) drafting = true;
        }
      }
      for (let i = 0; i < this.traffic.length && !drafting; i++) {
        const tr = this.traffic[i];
        const dx = tr.pos.x - p.pos.x;
        const dz = tr.pos.z - p.pos.z;
        const fwdDist = dx * pFwdX + dz * pFwdZ;
        if (fwdDist > 4 && fwdDist < 42) {
          const latDist = Math.abs(dx * -pFwdZ + dz * pFwdX);
          if (latDist < 3.4) drafting = true;
        }
      }
    }
    this.isSlipstreaming = drafting;
    const slingshotStep = stepSlipstreamSlingshot(this.slingshotState, drafting, p.forwardSpeed, rawFixedDt);
    if (slingshotStep.triggered) {
      this.nitrous = Math.min(100, this.nitrous + slingshotStep.nosBonus);
      this.sessionBounty += slingshotStep.bountyBonus * this.styleComboState.multiplier;
      this.driftBoostTimer = Math.max(this.driftBoostTimer, 1.05);
      p.forwardSpeed = Math.min(baseMaxMs * 1.15, p.forwardSpeed + slingshotStep.speedKickMs);
      this.spawnShockwave(p.pos.x, p.pos.y, p.pos.z, '#22D3EE', 5.2, 0.38);
      soundEngine.triggerPerfectLaunch();
      this.pushCallout(
        `SLIPSTREAM SLINGSHOT! +$${(slingshotStep.bountyBonus * this.styleComboState.multiplier).toLocaleString()} · +12% NOS`,
        'cyan',
      );
    }
    const slingshotActive = this.slingshotState.boostTimer > 0;

    const spikeCapMs = this.spikedTimer > 0 ? 145 / 3.6 : Infinity;
    const maxForwardMs = Math.min(
      spikeCapMs,
      this.boostPadTimer > 0
        ? baseMaxMs * 1.16
        : nosActive
          ? baseMaxMs * 1.14
          : slingshotActive
            ? baseMaxMs * 1.12
            : this.driftBoostTimer > 0
              ? baseMaxMs * 1.09
              : drafting
                ? baseMaxMs * 1.06
                : baseMaxMs,
    );

    if (nosJustStarted) {
      const { gear: nosGear, rpm: nosRpm } = this.computeGearAndRpm(p.forwardSpeed, throttleDown);
      const surge = evaluateNosIgnitionSurge(nosRpm, nosGear, p.forwardSpeed);
      p.forwardSpeed = Math.min(maxForwardMs * 1.03, p.forwardSpeed + surge.speedKickMs);
      this.upshiftKickTimer = Math.max(this.upshiftKickTimer, surge.redlineBonus ? 0.2 : 0.12);
      if (surge.redlineBonus) {
        this.backfireTimer = Math.max(this.backfireTimer, 0.14);
      }
      soundEngine.triggerNosBurst();
      const exhaustX = p.pos.x - pFwdX * (p.spec.dimensions.length * 0.48);
      const exhaustZ = p.pos.z - pFwdZ * (p.spec.dimensions.length * 0.48);
      this.spawnShockwave(exhaustX, p.pos.y, exhaustZ, '#38BDF8', 4.4 * surge.shockwaveScale, 0.34);
    }

    const raceRules = getDifficultyChallengeRules(this.getRaceDifficulty());
    if (boostFlare) {
      if (nosActive) {
        this.nitrous = Math.max(0, this.nitrous - rawFixedDt * (25 - cfg.nitrousLevel * 2.0));
      }
    } else {
      const passiveRecharge =
        (1.6 + cfg.nitrousLevel * 0.55) * raceRules.passiveNosRegenScale + (drafting ? 7.5 : 0);
      this.nitrous = Math.min(100, this.nitrous + rawFixedDt * passiveRecharge);
    }

    const airborne = p.airHeight > 0.12;
    const kbSteer = (this.input.left ? 1 : 0) - (this.input.right ? 1 : 0);
    const rawSteerAnalog =
      Math.abs(this.gamepadSteer) > 0.05
        ? this.gamepadSteer
        : Math.abs(this.touchSteerAxis) > 0.015
          ? this.touchSteerAxis
          : kbSteer;
    const rawThrottleAnalog = this.gamepadThrottleDown ? this.gamepadThrottleAxis : throttleDown ? 1.0 : 0;
    const rawBrakeAnalog = this.gamepadBrakeDown ? this.gamepadBrakeAxis : brakeDown ? 1.0 : 0;
    const unifiedIntent = mapUnifiedDrivingIntent(rawSteerAnalog, rawThrottleAnalog, rawBrakeAnalog);

    const rawSteerInput = unifiedIntent.steer;
    const isReversingSteer = rawSteerInput * this.steerInputSmooth < -0.05;
    const steerRate = isReversingSteer ? 38.0 : Math.abs(rawSteerInput) > 0.05 ? 24.0 : 30.0;
    this.steerInputSmooth = THREE.MathUtils.damp(this.steerInputSmooth, rawSteerInput, steerRate, rawFixedDt);
    const steerInput = this.steerInputSmooth;

    const spikeWobble = this.spikedTimer > 0 ? Math.sin(performance.now() * 0.018) * 0.06 : 0;
    const targetWheelAngle = steerInput * 0.50 + spikeWobble;
    p.steerAngle = THREE.MathUtils.damp(p.steerAngle, targetWheelAngle, 38, rawFixedDt);

    // Track/shortcut surface query
    const info = track.getClosestTrackInfo(p.pos.x, p.pos.z, p.trackIdx, p.pos.y);
    const scHit =
      p.activeShortcutId !== null
        ? track.queryShortcut(p.pos.x, p.pos.z, p.activeShortcutId)
        : null;
    const inShortcut = Boolean(scHit && p.activeShortcutId !== null && scHit.shortcut.id === p.activeShortcutId);

    // Populate pre-allocated VehicleStepInput (zero heap allocations)
    const sIn = this.vehicleStepIn;
    sIn.dt = dt;
    sIn.rawDt = rawFixedDt;
    sIn.forwardSpeed = p.forwardSpeed;
    sIn.lateralSpeed = p.lateralSpeed;
    sIn.steerAngle = p.steerAngle;
    sIn.rawSteerInput = rawSteerInput;
    sIn.throttleInput = throttleDown;
    sIn.brakeInput = brakeDown;
    sIn.handbrakeInput = handbrakeDown;
    sIn.throttleAxis = unifiedIntent.throttle;
    sIn.brakeAxis = unifiedIntent.brake;
    sIn.nosActive = nosActive;
    sIn.driftBoostActive = this.driftBoostTimer > 0;
    sIn.drafting = drafting;
    sIn.airborne = airborne;
    sIn.spikedTimer = this.spikedTimer;
    sIn.isSpeedbreaker = this.isSpeedbreaker;
    sIn.baseMaxMs = baseMaxMs;
    sIn.maxForwardMs = maxForwardMs;
    sIn.accelStat = stats.accel;
    sIn.handlingStat = stats.handling;
    sIn.bodyStyle = p.spec.bodyStyle;
    sIn.upcomingTurnSeverity = 0;
    sIn.lateralOffset = info.lateralOffset;
    sIn.roadHalfWidth = track.roadHalfWidth;
    sIn.inShortcut = inShortcut;
    sIn.shortcutLateral = scHit ? scHit.lateral : 0;
    sIn.shortcutHalfWidth = scHit ? scHit.shortcut.halfWidth : 7;
    sIn.environment = this.activeEnvironment;
    sIn.trackId = this.raceParams!.trackId;
    sIn.roadWetness = this.weatherSnap.roadWetness;
    sIn.slopePitch = p.slopePitch;
    sIn.bankAngle = p.bankRoll;
    sIn.landingVelMps = p.lastLandingVelMps;
    p.lastLandingVelMps = 0;
    const inServiceBay = track.serviceBays.some(
      (sb) => p.pos.distanceToSquared(sb.position) < sb.radius * sb.radius,
    );
    this.inServiceBay = inServiceBay;

    stepDamageThermalAndEffects(p.damageState, {
      dt: rawFixedDt,
      throttleAxis: unifiedIntent.throttle,
      nosActive,
      brakeAxis: unifiedIntent.brake,
      speedMps: p.forwardSpeed,
      inServiceBay,
      inCooldownZone: this.inCooldownZone,
      coolingStageMult: stats.coolingStageMult,
    });

    if (inServiceBay || this.inCooldownZone) {
      const rep = repairDamageGradually(
        p.damageState,
        rawFixedDt,
        inServiceBay ? 'service_bay' : 'cooldown_zone',
      );
      if (rep.repairedAny) {
        p.frontDamage = p.damageState.frontDamage;
        p.rearDamage = p.damageState.rearDamage;
        p.sideDamage = p.damageState.sideDamage;
        p.detachedHood = p.damageState.detachedHood;
        p.detachedFrontBumper = p.damageState.detachedFrontBumper;
        p.detachedRearBumper = p.damageState.detachedRearBumper;
        p.detachedSpoiler = p.damageState.detachedSpoiler;
        applyCarVisualDamage(
          p.visual,
          p.frontDamage,
          p.rearDamage,
          p.sideDamage,
          p.detachedHood,
          p.detachedFrontBumper,
          p.detachedRearBumper,
          p.detachedSpoiler,
          p.knockedOut,
        );
        if (inServiceBay && !this.serviceBayAnnounced) {
          this.serviceBayAnnounced = true;
          this.pushCallout('SERVICE BAY — REPAIRING SYSTEMS', 'cyan');
        }
      } else if (inServiceBay && rep.fullyRepaired && this.serviceBayAnnounced) {
        this.serviceBayAnnounced = false;
        this.pushCallout('SERVICE BAY: ALL SYSTEMS RESTORED', 'emerald');
      }
    } else {
      this.serviceBayAnnounced = false;
    }

    const dmgMods = computeDamagePhysicsModifiers(
      p.damageState,
      this.raceElapsedMs * 0.001,
      p.forwardSpeed,
    );
    const totalDmg = dmgMods.summaryPercent / 100;
    sIn.damageDragFactor = totalDmg * raceRules.damageDragMax;
    sIn.alignmentPull = dmgMods.alignmentPullRad * (raceRules.alignmentPullMax / 0.045);
    sIn.enginePowerMult = dmgMods.accelMult;
    sIn.topSpeedDamageMult = dmgMods.topSpeedMult;
    sIn.brakeEfficiencyMult = dmgMods.brakeMult;
    sIn.steerAuthorityMult = dmgMods.steerAuthorityMult;
    sIn.tyreGripDamageMult = dmgMods.lateralGripMult;
    sIn.tyreWobbleRad = dmgMods.tyreWobbleRad;
    sIn.bodyAeroDragMult = dmgMods.aeroDragMult * stats.aeroDragTradeoff;
    sIn.weightMassMult = stats.weightMassMult;

    // Emit bounded hood smoke, radiator steam, and shredded-tyre sparks without hurting FPS
    if (dmgMods.overheatActive && Math.random() < 0.35) {
      _v1.set(p.pos.x + pFwdX * 1.45, p.pos.y + 0.88, p.pos.z + pFwdZ * 1.45);
      _v2.set((Math.random() - 0.5) * 1.6, 3.0 + Math.random() * 1.8, (Math.random() - 0.5) * 1.6);
      this.spawnParticle(_v1, _v2, '#E0F2FE', 0.44, 0.36);
    }
    if ((p.damageState.engine >= 0.45 || totalDmg >= 0.60) && Math.random() < 0.24) {
      _v1.set(p.pos.x + pFwdX * 1.35, p.pos.y + 0.84, p.pos.z + pFwdZ * 1.35);
      _v2.set((Math.random() - 0.5) * 1.8, 2.3 + Math.random() * 1.5, (Math.random() - 0.5) * 1.8);
      this.spawnParticle(_v1, _v2, p.damageState.engine >= 0.72 ? '#1F2937' : '#64748B', 0.48, 0.42);
    }
    if (p.damageState.tyres >= 0.55 && Math.abs(p.forwardSpeed) > 16 && Math.random() < 0.26) {
      const rx = -pFwdZ;
      const rz = pFwdX;
      _v1.set(p.pos.x + rx * 0.78 * (p.damageState.pullSign || 1), p.pos.y + 0.16, p.pos.z + rz * 0.78 * (p.damageState.pullSign || 1));
      _v2.set(-pFwdX * 4 + (Math.random() - 0.5) * 3, 1.2 + Math.random() * 1.5, -pFwdZ * 4 + (Math.random() - 0.5) * 3);
      this.spawnParticle(_v1, _v2, '#F59E0B', 0.28, 0.22);
    }
    sIn.wheelRadiusM = p.spec.dimensions.wheelRadius;
    sIn.tuning = this.tuning;
    sIn.assists = this.assists;

    stepVehiclePhysics(this.vehicleDynamics, sIn, this.vehicleStepOut);

    const sOut = this.vehicleStepOut;
    p.forwardSpeed = sOut.forwardSpeed;
    p.lateralSpeed = sOut.lateralSpeed;
    p.heading += sOut.yawRate * dt;
    this.playerHeaveOffset = sOut.heaveOffset;
    this.playerWheelspinIntensity = sOut.wheelspinIntensity;

    const perfStep = stepPlayerPerformanceScore(
      this.playerPerfScore,
      this.playerCrashPenalty,
      p.forwardSpeed,
      baseMaxMs,
      boostFlare || drafting,
      this.spikedTimer > 0 || sOut.surface === 'dirt' || sOut.surface === 'sand' || sOut.surface === 'grass',
      this.currentWallScrape,
      rawFixedDt,
    );
    this.playerPerfScore = perfStep.score;
    this.playerCrashPenalty = perfStep.crashPenalty;

    const airPitch = airborne ? THREE.MathUtils.clamp(p.verticalVel * 0.015, -0.14, 0.17) : 0;
    const airRoll = airborne ? rawSteerInput * -0.035 : 0;
    p.pitch = THREE.MathUtils.damp(p.pitch, sOut.targetPitch + airPitch, 8.5, rawFixedDt);
    p.roll = THREE.MathUtils.damp(p.roll, sOut.targetRoll + airRoll, 8.5, rawFixedDt);

    const driftSlip = airborne ? 0 : Math.min(1, Math.abs(p.lateralSpeed) / 7.8);
    const wasDrifting = this.isDrifting;
    this.isDrifting = !airborne && driftSlip > 0.24 && Math.abs(p.forwardSpeed) > 14;

    if (this.isDrifting) {
      this.driftHoldSec += rawFixedDt;
      this.driftTimeTotalSec += rawFixedDt;
      this.nitrous = Math.min(100, this.nitrous + rawFixedDt * 14 * driftSlip);
      this.speedbreaker = Math.min(100, this.speedbreaker + rawFixedDt * 11 * driftSlip);
    } else {
      if (wasDrifting && this.driftHoldSec >= 0.48 && p.forwardSpeed > 18 && throttleDown) {
        this.driftBoostTimer = 1.10;
        this.jammerCharge = Math.min(100, this.jammerCharge + 12);
        p.forwardSpeed = Math.min(maxForwardMs, p.forwardSpeed + 5.4);
        const rawDriftCash = Math.round(this.driftHoldSec * 320);
        const comboOut = this.recordStyleEvent('drift_exit', Math.max(150, rawDriftCash));
        this.pushCallout(
          comboOut.mult > 1
            ? `DRIFT EXIT BOOST x${comboOut.mult}! +$${comboOut.bountyAwarded.toLocaleString()}`
            : `DRIFT EXIT BOOST! +$${comboOut.bountyAwarded.toLocaleString()} BOUNTY`,
          'amber',
        );
      }
      this.driftHoldSec = 0;
    }

    const fwdX = -Math.sin(p.heading);
    const fwdZ = -Math.cos(p.heading);
    const rightX = Math.cos(p.heading);
    const rightZ = -Math.sin(p.heading);

    const dx = (fwdX * p.forwardSpeed + rightX * p.lateralSpeed) * dt;
    const dz = (fwdZ * p.forwardSpeed + rightZ * p.lateralSpeed) * dt;
    const stepDist = Math.hypot(dx, dz);

    this.currentWallScrape = THREE.MathUtils.damp(this.currentWallScrape, 0, 14, rawFixedDt);

    // Continuous incremental collision sub-steps so barrier pushback never gets overwritten at high speed
    const numChecks = stepDist > CONTINUOUS_STEP_DISTANCE_M
      ? Math.min(4, Math.ceil(stepDist / CONTINUOUS_STEP_DISTANCE_M))
      : 1;
    const invN = 1 / numChecks;
    for (let c = 0; c < numChecks; c++) {
      p.pos.x += dx * invN;
      p.pos.z += dz * invN;
      this.constrainToTrackAndUpdateLap(p, dt * invN, true);
    }

    for (let wi = 0; wi < p.visual.wheelSpinners.length; wi++) {
      const wh = this.vehicleDynamics.wheels[wi];
      const angVel = wh ? wh.angularVelRadSec : p.forwardSpeed / p.spec.dimensions.wheelRadius;
      p.visual.wheelSpinners[wi].rotation.x -= angVel * dt;
    }
  }

  private applyInterpolatedVisualsAndAudio(alpha: number, dtRender: number, rawDt: number, timeScale: number) {
    const p = this.player!;
    const throttleDown = this.input.throttle || this.gamepadThrottleDown;
    const brakeDown = this.input.brake || this.gamepadBrakeDown;
    const handbrakeDown = this.input.handbrake || this.gamepadHandbrakeDown;
    const nitrousDown = this.input.nitrous || this.gamepadNitrousDown;
    const nosActive = nitrousDown && this.nitrous > 1 && throttleDown;
    const boostFlare = nosActive || this.driftBoostTimer > 0 || this.boostPadTimer > 0;
    const airborne = p.airHeight > 0.12;
    const driftSlip = airborne ? 0 : Math.min(1, Math.abs(p.lateralSpeed) / 7.8);

    // Interpolate all active racers' visual poses cleanly between prevPos and pos
    let aiLineIdx = 0;
    for (let i = 0; i < this.racers.length; i++) {
      const r = this.racers[i];
      if (r.knockedOut) continue;
      _interpPos.lerpVectors(r.prevPos, r.pos, alpha);
      const rHead = lerpAngle(r.prevHeading, r.heading, alpha);
      const rSlope = THREE.MathUtils.lerp(r.prevSlopePitch, r.slopePitch, alpha);
      const rBank = THREE.MathUtils.lerp(r.prevBankRoll, r.bankRoll, alpha);
      r.visual.root.position.copy(_interpPos);
      setAlignedObjectRotation(r.visual.root, rSlope, rBank, r.slopeTangentX, r.slopeTangentZ, rHead);
      if (!r.isPlayer) {
        if (r.brain) {
          const b = r.brain;
          for (let wi = 0; wi < r.visual.wheelSpinners.length; wi++) {
            const wh = b.dyn.wheels[wi];
            const angVel = wh ? wh.angularVelRadSec : r.forwardSpeed / r.spec.dimensions.wheelRadius;
            r.visual.wheelSpinners[wi].rotation.x -= angVel * dtRender;
          }
          const aiSteer = r.steerAngle * 0.85;
          const flAck = aiSteer > 0 ? aiSteer * 1.09 : aiSteer * 0.91;
          const frAck = aiSteer < 0 ? aiSteer * 1.09 : aiSteer * 0.91;
          r.visual.wheelFrontLeft.rotation.y = flAck;
          r.visual.wheelFrontRight.rotation.y = frAck;

          const aiAir = r.airHeight > 0.12;
          const baseRad = r.visual.wheelBaseRadius;
          const latLean = aiAir ? 0 : THREE.MathUtils.clamp(b.dyn.latAccelG * 0.008, -0.014, 0.014);
          const aiWheelW = r.spec.bodyStyle === 'exotic' ? 0.31 : 0.28;
          for (let wi = 0; wi < 4; wi++) {
            const wh = b.dyn.wheels[wi];
            const isLeft = wi === 0 || wi === 2;
            const staticCam = Math.max(0, r.visual.baseCamberRad ?? (wi < 2 ? 0.018 : 0.012));
            const camberDrop = Math.sin(staticCam) * (aiWheelW * 0.42) + 0.004;
            const hubDrop = aiAir
              ? -0.042
              : THREE.MathUtils.clamp((wh.compression - 0.42) * 0.012, -0.008, 0.001);
            r.visual.wheelHubs[wi].position.y = baseRad - camberDrop + hubDrop;
            r.visual.wheelCamberPivots[wi].rotation.z = isLeft
              ? -staticCam + latLean
              : staticCam + latLean;
          }
          if (r.visual.rotorGlowMats.length >= 2) {
            const fTemp = Math.max(b.dyn.wheels[0].brakeTemp, b.dyn.wheels[1].brakeTemp);
            const rTemp = Math.max(b.dyn.wheels[2].brakeTemp, b.dyn.wheels[3].brakeTemp);
            r.visual.rotorGlowMats[0].emissiveIntensity = Math.pow(fTemp, 1.55) * 4.0;
            r.visual.rotorGlowMats[1].emissiveIntensity = Math.pow(rTemp, 1.55) * 3.2;
          }

          const aiSlipYaw = aiAir
            ? 0
            : THREE.MathUtils.clamp((r.lateralSpeed / Math.max(14, Math.abs(r.forwardSpeed))) * 0.26, -0.15, 0.15);
          r.visual.bodyGroup.position.y = -b.heaveOffset;
          r.visual.bodyGroup.rotation.x = THREE.MathUtils.lerp(r.prevPitch, r.pitch, alpha);
          r.visual.bodyGroup.rotation.y = THREE.MathUtils.damp(r.visual.bodyGroup.rotation.y, aiSlipYaw, 12, rawDt);
          r.visual.bodyGroup.rotation.z = THREE.MathUtils.lerp(r.prevRoll, r.roll, alpha);

          const tailGlowIdle = THREE.MathUtils.lerp(
            0.95,
            2.35,
            Math.min(1, this.weatherSnap.darknessFactor * 0.92 + this.weatherSnap.rainIntensity * 0.45),
          );
          r.visual.brakeLightMat.emissiveIntensity = b.braking ? 4.8 : tailGlowIdle;
          for (let bi = 0; bi < r.visual.brakeGlows.length; bi++) {
            const bg = r.visual.brakeGlows[bi];
            (bg.material as THREE.MeshBasicMaterial).opacity = b.braking ? 0.68 : 0.2;
            bg.scale.setScalar(b.braking ? 1.3 : 0.9);
          }
          for (let fi = 0; fi < r.visual.nosFlames.length; fi++) {
            const f = r.visual.nosFlames[fi];
            f.visible = b.nosActive;
            if (b.nosActive) f.scale.set(1.0 + Math.random() * 0.18, 1.0 + Math.random() * 0.18, 0.8 + Math.random() * 0.85);
          }
          for (let ci = 0; ci < r.visual.nosCores.length; ci++) {
            const c = r.visual.nosCores[ci];
            c.visible = b.nosActive;
            if (b.nosActive) c.scale.set(1.0, 1.0, 0.7 + Math.random() * 0.65);
          }
          for (let hi = 0; hi < r.visual.nosHalos.length; hi++) {
            const h = r.visual.nosHalos[hi];
            h.visible = b.nosActive;
            if (b.nosActive) h.scale.setScalar(0.95 + Math.random() * 0.4);
          }
          const nearPlayer = r.pos.distanceToSquared(p.pos) < 85 * 85;
          if (nearPlayer && b.nosActive) {
            const aiFwdX = -Math.sin(r.heading);
            const aiFwdZ = -Math.cos(r.heading);
            const hlOff = r.spec.dimensions.length * 0.5 + 0.15;
            this.nitrousTrail.core.emitSecondaryBurst(
              r.pos.x - aiFwdX * hlOff,
              r.pos.y + r.spec.dimensions.wheelRadius * 0.27 + 0.14,
              r.pos.z - aiFwdZ * hlOff,
              aiFwdX,
              0,
              aiFwdZ,
              r.forwardSpeed,
              this.isSoftwareGl ? 0.55 : GRAPHICS_QUALITY_PRESETS[this.graphicsQuality].particleRateScale,
            );
          }
          if (nearPlayer && (b.isDrifting || b.wheelspinIntensity > 0.35) && Math.random() < 0.5) {
            const aiSurfColor = SURFACE_MODIFIERS[b.dyn.currentSurface].particleColor;
            _v1.set(r.pos.x + (Math.random() - 0.5) * 1.4, r.pos.y + 0.16, r.pos.z + (Math.random() - 0.5) * 1.4);
            _v2.set((Math.random() - 0.5) * 2.1, 1.45, (Math.random() - 0.5) * 2.1);
            this.spawnParticle(_v1, _v2, aiSurfColor, 0.88, 0.48);
          } else if (nearPlayer && this.weatherSnap.roadWetness > 0.35 && Math.abs(r.forwardSpeed) > 22 && Math.random() < 0.35) {
            _v1.set(r.pos.x + (Math.random() - 0.5) * 1.5, r.pos.y + 0.2, r.pos.z + (Math.random() - 0.5) * 1.5);
            _v2.set((Math.random() - 0.5) * 1.8, 1.6, (Math.random() - 0.5) * 1.8);
            this.spawnParticle(_v1, _v2, '#94A3B8', 0.65, 0.32);
          }
          if (this.aiDebugVisible && aiLineIdx < this.aiDebugLines.length) {
            const line = this.aiDebugLines[aiLineIdx++];
            const posAttr = line.geometry.getAttribute('position') as THREE.BufferAttribute;
            const arr = posAttr.array as Float32Array;
            for (let k = 0; k < 6; k++) {
              arr[k * 3] = b.debugPoints[k].x;
              arr[k * 3 + 1] = b.debugPoints[k].y;
              arr[k * 3 + 2] = b.debugPoints[k].z;
            }
            posAttr.needsUpdate = true;
          }
        } else {
          const spin = (r.forwardSpeed * dtRender) / r.spec.dimensions.wheelRadius;
          for (let wi = 0; wi < r.visual.wheelSpinners.length; wi++) {
            r.visual.wheelSpinners[wi].rotation.x -= spin;
          }
          r.visual.wheelFrontLeft.rotation.y = r.steerAngle * 0.85;
          r.visual.wheelFrontRight.rotation.y = r.steerAngle * 0.85;
        }
      }
    }

    // Holographic Best Ghost Car playback
    if (this.ghostCarMesh) {
      if (this.showGhost && !this.outroActive && this.introTimer <= 0 && this.ghostPlayback.hasData()) {
        const active = this.ghostPlayback.samplePose(
          this.raceElapsedMs / 1000,
          this.ghostPosScratch,
          this.ghostRotScratch,
        );
        this.ghostCarMesh.root.visible = active;
        if (active) {
          this.ghostCarMesh.root.position.copy(this.ghostPosScratch);
          this.ghostCarMesh.root.rotation.copy(this.ghostRotScratch);
        }
      } else {
        this.ghostCarMesh.root.visible = false;
      }
    }

    // Player suspension heave, pitch, roll, slip yaw, Ackermann wheel steering, camber & rotor glow
    const interpPitch = THREE.MathUtils.lerp(p.prevPitch, p.pitch, alpha);
    const interpRoll = THREE.MathUtils.lerp(p.prevRoll, p.roll, alpha);
    const interpHeave = THREE.MathUtils.lerp(this.playerPrevHeaveOffset, this.playerHeaveOffset, alpha);
    this.playerHeaveSmooth = THREE.MathUtils.damp(this.playerHeaveSmooth, interpHeave, 13, rawDt);
    const visualSlipYaw = airborne
      ? 0
      : THREE.MathUtils.clamp((p.lateralSpeed / Math.max(14, Math.abs(p.forwardSpeed))) * 0.26, -0.14, 0.14);

    p.visual.bodyGroup.position.y = -this.playerHeaveSmooth;
    p.visual.bodyGroup.rotation.x = interpPitch;
    p.visual.bodyGroup.rotation.y = THREE.MathUtils.damp(p.visual.bodyGroup.rotation.y, visualSlipYaw, 10, rawDt);
    p.visual.bodyGroup.rotation.z = interpRoll;

    const steerViz = p.steerAngle * 0.88;
    p.visual.wheelFrontLeft.rotation.y = steerViz > 0 ? steerViz * 1.09 : steerViz * 0.91;
    p.visual.wheelFrontRight.rotation.y = steerViz < 0 ? steerViz * 1.09 : steerViz * 0.91;

    const pBaseRad = p.visual.wheelBaseRadius;
    const targetLatLean = airborne ? 0 : THREE.MathUtils.clamp(this.vehicleDynamics.latAccelG * 0.007, -0.012, 0.012);
    this.playerLatLeanSmooth = THREE.MathUtils.damp(this.playerLatLeanSmooth, targetLatLean, 12, rawDt);
    const pWheelW = p.spec.bodyStyle === 'exotic' ? 0.31 : 0.28;
    for (let wi = 0; wi < 4; wi++) {
      const wh = this.vehicleDynamics.wheels[wi];
      const isLeft = wi === 0 || wi === 2;
      const staticCam = Math.max(0, p.visual.baseCamberRad ?? (wi < 2 ? 0.02 : 0.012));
      const camberDrop = Math.sin(staticCam) * (pWheelW * 0.42) + 0.004;
      const targetHubDrop = airborne
        ? -0.042
        : THREE.MathUtils.clamp((wh.compression - 0.42) * 0.01, -0.006, 0.001);
      this.playerHubDrops[wi] = THREE.MathUtils.damp(this.playerHubDrops[wi], targetHubDrop, 15, rawDt);
      p.visual.wheelHubs[wi].position.y = pBaseRad - camberDrop + this.playerHubDrops[wi];
      p.visual.wheelCamberPivots[wi].rotation.z = isLeft
        ? -staticCam + this.playerLatLeanSmooth
        : staticCam + this.playerLatLeanSmooth;
    }
    if (p.visual.rotorGlowMats.length >= 2) {
      const fTemp = Math.max(this.vehicleDynamics.wheels[0].brakeTemp, this.vehicleDynamics.wheels[1].brakeTemp);
      const rTemp = Math.max(this.vehicleDynamics.wheels[2].brakeTemp, this.vehicleDynamics.wheels[3].brakeTemp);
      p.visual.rotorGlowMats[0].emissiveIntensity = Math.pow(fTemp, 1.55) * 4.4;
      p.visual.rotorGlowMats[1].emissiveIntensity = Math.pow(rTemp, 1.55) * 3.5;
      if (!airborne && fTemp > 0.78 && Math.abs(p.forwardSpeed) > 22 && Math.random() < 0.4) {
        const sSin = Math.sin(p.heading);
        const sCos = Math.cos(p.heading);
        const rgtX = sCos;
        const rgtZ = -sSin;
        const side = Math.random() > 0.5 ? p.spec.dimensions.width * 0.44 : -p.spec.dimensions.width * 0.44;
        const fAx = p.spec.dimensions.length * 0.305;
        _v1.set(p.pos.x - sSin * fAx + rgtX * side, p.pos.y + pBaseRad * 0.65, p.pos.z - sCos * fAx + rgtZ * side);
        _v2.set(sSin * 4 + (Math.random() - 0.5) * 2.5, 0.8 + Math.random() * 1.4, sCos * 4 + (Math.random() - 0.5) * 2.5);
        this.spawnParticle(_v1, _v2, '#FB923C', 0.28, 0.16);
      }
    }

    // Skidmarks & surface-colored tire smoke / wet rain spray once per render frame
    if (this.spikedTimer > 0 && Math.abs(p.forwardSpeed) > 12 && Math.random() < 0.65) {
      _v1.set(p.pos.x + (Math.random() - 0.5) * 1.4, p.pos.y + 0.14, p.pos.z + (Math.random() - 0.5) * 1.4);
      _v2.set((Math.random() - 0.5) * 6, 2.5, (Math.random() - 0.5) * 6);
      this.spawnParticle(_v1, _v2, '#F59E0B', 0.44, 0.28);
    }

    const pSinH = Math.sin(p.heading);
    const pCosH = Math.cos(p.heading);
    const pFwdX = -pSinH;
    const pFwdZ = -pCosH;
    const pRightX = pCosH;
    const pRightZ = -pSinH;
    const surfaceColor = SURFACE_MODIFIERS[this.vehicleDynamics.currentSurface].particleColor;
    const isTireSliding =
      !airborne &&
      (this.isDrifting || this.playerWheelspinIntensity > 0.25 || (handbrakeDown && Math.abs(p.forwardSpeed) > 8));

    if (isTireSliding) {
      this.skidAccum += rawDt;
      const emitSkid = this.skidAccum > 0.038;
      if (emitSkid) this.skidAccum = 0;

      const trackHalf = p.spec.dimensions.width * 0.44;
      const frontAx = p.spec.dimensions.length * 0.305;
      const rearAx = -p.spec.dimensions.length * 0.305;

      for (let wi = 0; wi < 4; wi++) {
        const wh = this.vehicleDynamics.wheels[wi];
        const wheelSlipping =
          Math.abs(wh.slipRatio) > 0.22 ||
          Math.abs(wh.slipAngleRad) > 0.2 ||
          (wi >= 2 && handbrakeDown && Math.abs(p.forwardSpeed) > 7);
        if (!wheelSlipping) continue;

        const side = wi === 0 || wi === 2 ? -trackHalf : trackHalf;
        const ax = wi < 2 ? frontAx : rearAx;
        const wx = p.pos.x + pFwdX * ax + pRightX * side;
        const wz = p.pos.z + pFwdZ * ax + pRightZ * side;

        if (emitSkid) {
          this.placeSkidmark(wx, p.pos.y, wz, p.heading);
        }
        if (Math.random() < 0.55) {
          const comboMult = this.styleComboState.multiplier;
          const smokePalette =
            comboMult >= 4
              ? ['#FACC15', '#EC4899', '#38BDF8', '#A855F7', '#10B981']
              : comboMult >= 2
                ? ['#38BDF8', '#D946EF', '#22D3EE']
                : null;
          const smokeColor =
            smokePalette && this.isDrifting
              ? smokePalette[Math.floor(Math.random() * smokePalette.length)]
              : surfaceColor;
          _v1.set(wx + (Math.random() - 0.5) * 0.25, p.pos.y + 0.16, wz + (Math.random() - 0.5) * 0.25);
          _v2.set((Math.random() - 0.5) * 2.2, 1.35 + Math.random() * 0.7, (Math.random() - 0.5) * 2.2);
          this.spawnParticle(_v1, _v2, smokeColor, smokePalette ? 1.05 : 0.92, 0.54);
        }
      }
    } else if (!airborne && this.weatherSnap.roadWetness > 0.32 && Math.abs(p.forwardSpeed) > 20 && Math.random() < 0.72) {
      const rearAx = -p.spec.dimensions.length * 0.31;
      const trackHalf = p.spec.dimensions.width * 0.44;
      const side = Math.random() > 0.5 ? trackHalf : -trackHalf;
      _v1.set(p.pos.x + pFwdX * rearAx + pRightX * side, p.pos.y + 0.2, p.pos.z + pFwdZ * rearAx + pRightZ * side);
      _v2.set(-pFwdX * 3.5 + (Math.random() - 0.5) * 1.8, 1.7 + Math.random() * 0.8, -pFwdZ * 3.5 + (Math.random() - 0.5) * 1.8);
      this.spawnParticle(_v1, _v2, '#CBD5E1', 0.68, 0.34);
    }

    // NOS Exhaust Flames & Additive Plasma Particle Trail
    if (boostFlare) {
      for (let k = 0; k < p.visual.nosFlames.length; k++) {
        const f = p.visual.nosFlames[k];
        f.visible = true;
        f.scale.set(1.0 + Math.random() * 0.22, 1.0 + Math.random() * 0.22, 0.85 + Math.random() * 0.95);
      }
      for (let k = 0; k < p.visual.nosCores.length; k++) {
        const c = p.visual.nosCores[k];
        c.visible = true;
        c.scale.set(1.0 + Math.random() * 0.15, 1.0 + Math.random() * 0.15, 0.75 + Math.random() * 0.7);
      }
      for (let k = 0; k < p.visual.nosHalos.length; k++) {
        const h = p.visual.nosHalos[k];
        h.visible = true;
        const pulse = 0.95 + Math.random() * 0.5;
        h.scale.setScalar(pulse);
        (h.material as THREE.MeshBasicMaterial).opacity = 0.45 + Math.random() * 0.35;
      }
      const pTrailHead = lerpAngle(p.prevHeading, p.heading, alpha);
      const pTrailSlope = THREE.MathUtils.lerp(p.prevSlopePitch, p.slopePitch, alpha);
      this.emitCarNitrousTrail(
        p.visual,
        p.spec,
        pTrailHead,
        pTrailSlope,
        p.forwardSpeed,
        p.lateralSpeed,
        dtRender,
        nosActive ? 1 : 2,
      );
    } else {
      this.nitrousTrail.core.resetContinuity();
      for (let k = 0; k < p.visual.nosFlames.length; k++) p.visual.nosFlames[k].visible = false;
      for (let k = 0; k < p.visual.nosCores.length; k++) p.visual.nosCores[k].visible = false;
      for (let k = 0; k < p.visual.nosHalos.length; k++) p.visual.nosHalos[k].visible = false;
    }

    const { gear, rpm } = this.computeGearAndRpm(p.forwardSpeed, throttleDown);
    this.backfireTimer = Math.max(-0.5, this.backfireTimer - rawDt);
    const isUpshift = gear > this.lastPlayerGear && gear > 1;
    if (isUpshift) {
      soundEngine.triggerGearShift();
      this.upshiftKickTimer = 0.18;
    }
    if (
      isUpshift ||
      (!throttleDown && rpm > 0.72 && p.forwardSpeed > 20 && this.backfireTimer <= -0.35)
    ) {
      this.backfireTimer = 0.16;
    }
    this.lastPlayerGear = gear;
    const showBackfire = this.backfireTimer > 0 && !boostFlare;
    for (let k = 0; k < p.visual.backfireFlames.length; k++) {
      const f = p.visual.backfireFlames[k];
      f.visible = showBackfire;
      if (showBackfire) {
        const s = 0.75 + Math.random() * 0.7;
        f.scale.set(0.95, 0.95, s);
      }
    }

    const braking = brakeDown || handbrakeDown;
    const playerTailIdle = THREE.MathUtils.lerp(
      0.95,
      2.45,
      Math.min(1, this.weatherSnap.darknessFactor * 0.92 + this.weatherSnap.rainIntensity * 0.45),
    );
    p.visual.brakeLightMat.emissiveIntensity = braking ? 5.1 : playerTailIdle;
    p.visual.reverseLightMat.emissiveIntensity = gear === -1 ? 3.5 : 0.15;
    for (let k = 0; k < p.visual.brakeGlows.length; k++) {
      const bg = p.visual.brakeGlows[k];
      const m = bg.material as THREE.MeshBasicMaterial;
      m.opacity = braking ? 0.72 : 0.22;
      bg.scale.setScalar(braking ? 1.35 : 0.9);
    }

    let copProx = 0;
    for (let i = 0; i < this.cops.length; i++) {
      const c = this.cops[i];
      if (!c.wrecked) {
        const d = c.pos.distanceTo(p.pos);
        copProx = Math.max(copProx, Math.max(0, 1 - d / 110));
      }
    }

    let inTunnel = false;
    if (this.track) {
      const ranges = this.track.tunnelRanges;
      for (let i = 0; i < ranges.length; i++) {
        if (p.trackIdx >= ranges[i].startIdx && p.trackIdx <= ranges[i].endIdx) {
          inTunnel = true;
          break;
        }
      }
    }

    soundEngine.update({
      active: true,
      rpm,
      throttle: throttleDown,
      gear,
      speedKmh: Math.abs(p.forwardSpeed) * 3.6,
      nosActive,
      driftSlip,
      copProximity: copProx,
      onCurb: this.playerOnCurb || this.vehicleDynamics.currentSurface !== 'asphalt',
      airborne,
      inTunnel,
      drafting: this.isSlipstreaming,
      nearBarrier: this.playerNearBarrier,
      wallScrape: this.currentWallScrape,
      wheelspin: this.playerWheelspinIntensity,
      timeScale,
    });
  }

  private updateAiRacer(ai: RacerEntity, dt: number, rawFixedDt = FIXED_PHYSICS_DT) {
    if (!this.track || !this.player || !this.raceParams) return;

    if (ai.brain) {
      const ctx = this.aiRaceContextScratch;
      const totalLaps = this.getTotalLaps();
      ctx.totalLaps = totalLaps;
      ctx.aiLap = Math.max(1, ai.lap);
      ctx.raceElapsedSec = this.raceElapsedMs / 1000;
      ctx.raceProgress = computeRaceProgressNormalized(
        this.player.totalProgress,
        ai.totalProgress,
        totalLaps,
      );
      ctx.playerPerfScore = this.playerPerfScore;
      ctx.isBoss = ai.id === 'rival_boss';
      stepAiRacerPhysics(
        ai,
        ai.brain,
        this.track,
        this.player,
        this.racers,
        this.traffic,
        this.cops,
        this.getRaceDifficulty(),
        this.aiSettings,
        this.tuning,
        this.assists,
        this.activeEnvironment,
        dt,
        rawFixedDt,
        this.weatherSnap.roadWetness,
        this.spikeStrips,
        this.raceParams.playerConfig,
        ctx,
      );
    }

    const fwdX = -Math.sin(ai.heading);
    const fwdZ = -Math.cos(ai.heading);
    const rightX = Math.cos(ai.heading);
    const rightZ = -Math.sin(ai.heading);

    const dx = (fwdX * ai.forwardSpeed + rightX * ai.lateralSpeed) * dt;
    const dz = (fwdZ * ai.forwardSpeed + rightZ * ai.lateralSpeed) * dt;
    const stepDist = Math.hypot(dx, dz);

    const numChecks = stepDist > CONTINUOUS_STEP_DISTANCE_M
      ? Math.min(4, Math.ceil(stepDist / CONTINUOUS_STEP_DISTANCE_M))
      : 1;
    const invN = 1 / numChecks;
    for (let c = 0; c < numChecks; c++) {
      ai.pos.x += dx * invN;
      ai.pos.z += dz * invN;
      this.constrainToTrackAndUpdateLap(ai, dt * invN, false);
    }
  }

  private updateCivilianTraffic(dt: number) {
    if (!this.track || !this.player) return;
    const samples = this.track.samples;

    for (const t of this.traffic) {
      if (t.nearMissCooldown > 0) t.nearMissCooldown -= dt;
      if (t.hitCooldown > 0) t.hitCooldown -= dt;

      const nSamplesT = samples.length;
      const targetIdx = t.isOncoming
        ? (t.trackIdx - 6 + nSamplesT) % nSamplesT
        : (t.trackIdx + 6) % nSamplesT;
      const targetS = samples[targetIdx];

      // Proactive monument/pillar + stunt-ramp lookahead steering so civilian traffic glides cleanly around obstacles & jumpers
      let trafficDodgeLat = 0;
      const tCurFwdX = -Math.sin(t.heading);
      const tCurFwdZ = -Math.cos(t.heading);
      const tCurRgtX = Math.cos(t.heading);
      const tCurRgtZ = -Math.sin(t.heading);
      const tClearance = t.isTruck ? 2.15 : 1.85;
      let nearestObsFwd = 36;
      for (let oi = 0; oi < this.track.obstacles.length; oi++) {
        const obs = this.track.obstacles[oi];
        if (Math.abs(obs.y - t.pos.y) > obs.height + 2.0) continue;
        const odx = obs.x - t.pos.x;
        const odz = obs.z - t.pos.z;
        const fwdD = odx * tCurFwdX + odz * tCurFwdZ;
        if (fwdD < -1.0 || fwdD >= nearestObsFwd) continue;
        const latD = odx * tCurRgtX + odz * tCurRgtZ;
        const safeLat = obs.radius + tClearance;
        if (Math.abs(latD) < safeLat) {
          nearestObsFwd = fwdD;
          const urgency = 1 - Math.max(0, fwdD) / 36;
          const pushSign = latD >= 0 ? -1 : 1;
          trafficDodgeLat = pushSign * (safeLat - Math.abs(latD) + 1.8) * Math.max(0.45, urgency);
        }
      }
      for (let ri = 0; ri < this.track.ramps.length; ri++) {
        const ramp = this.track.ramps[ri];
        if (Math.abs(ramp.position.y - t.pos.y) > 4.0) continue;
        const odx = ramp.position.x - t.pos.x;
        const odz = ramp.position.z - t.pos.z;
        const fwdD = odx * tCurFwdX + odz * tCurFwdZ;
        if (fwdD < -2.0 || fwdD >= nearestObsFwd) continue;
        const latD = odx * tCurRgtX + odz * tCurRgtZ;
        const safeLat = ramp.halfWidth + tClearance + 0.9;
        if (Math.abs(latD) < safeLat) {
          nearestObsFwd = fwdD;
          const urgency = 1 - Math.max(0, fwdD) / 36;
          const pushSign = latD >= 0 ? -1 : 1;
          trafficDodgeLat = pushSign * (safeLat - Math.abs(latD) + 1.9) * Math.max(0.55, urgency);
        }
      }
      const steeredLane = t.isOncoming
        ? THREE.MathUtils.clamp(
            t.laneOffset - trafficDodgeLat,
            -(this.track.roadHalfWidth - 1.65),
            -1.65,
          )
        : THREE.MathUtils.clamp(
            t.laneOffset + trafficDodgeLat,
            -(this.track.roadHalfWidth - 1.75),
            this.track.roadHalfWidth - 1.75,
          );
      _v1.copy(targetS.point).addScaledVector(targetS.right, steeredLane);
      const desiredHeading = Math.atan2(-(_v1.x - t.pos.x), -(_v1.z - t.pos.z));
      let diff = desiredHeading - t.heading;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      t.heading += THREE.MathUtils.clamp(diff * 4.2, -2.3, 2.3) * dt;

      const tFwdX = -Math.sin(t.heading);
      const tFwdZ = -Math.cos(t.heading);
      const tRightX = Math.cos(t.heading);
      const tRightZ = -Math.sin(t.heading);

      t.pos.x += (tFwdX * t.speed + tRightX * t.knockLatVel) * dt;
      t.pos.z += (tFwdZ * t.speed + tRightZ * t.knockLatVel) * dt;
      t.knockLatVel = THREE.MathUtils.damp(t.knockLatVel, 0, 5.5, dt);

      // Maintain safe lane spacing behind slower vehicles ahead so dense traffic never overlaps
      let desiredCruise = nearestObsFwd < 20 ? Math.max(9, t.cruiseSpeed * 0.72) : t.cruiseSpeed;
      for (let otherIdx = 0; otherIdx < this.traffic.length; otherIdx++) {
        const other = this.traffic[otherIdx];
        if (other === t || other.isOncoming !== t.isOncoming) continue;
        if (Math.abs(other.laneOffset - t.laneOffset) > 2.3) continue;
        const aheadDiff = t.isOncoming
          ? (t.trackIdx - other.trackIdx + nSamplesT) % nSamplesT
          : (other.trackIdx - t.trackIdx + nSamplesT) % nSamplesT;
        if (aheadDiff > 0 && aheadDiff < 14) {
          const gapMeters = t.pos.distanceTo(other.pos);
          if (gapMeters < 18) {
            desiredCruise = Math.min(desiredCruise, Math.max(4, other.speed * (gapMeters < 10 ? 0.6 : 0.92)));
          }
        }
      }
      t.speed = THREE.MathUtils.damp(t.speed, desiredCruise, 2.4, dt);

      const info = this.track.getClosestTrackInfo(t.pos.x, t.pos.z, t.trackIdx, t.pos.y);
      t.trackIdx = info.sample.index;
      const rampRes = resolveVehicleRampInteraction({
        posX: t.pos.x,
        posZ: t.pos.z,
        airHeight: t.airHeight,
        verticalVel: t.verticalVel,
        forwardSpeed: t.speed,
        lateralSpeed: t.knockLatVel,
        heading: t.heading,
        vehicleHalfW: t.isTruck ? 1.25 : 0.96,
        vehicleHalfL: t.isTruck ? 2.6 : 2.05,
        nosActive: false,
        allowLipLaunch: false,
        ramps: this.track.ramps,
      });
      t.pos.x = rampRes.posX;
      t.pos.z = rampRes.posZ;
      t.airHeight = rampRes.airHeight;
      t.verticalVel = rampRes.verticalVel;
      t.speed = Math.max(4, rampRes.forwardSpeed);
      t.knockLatVel = THREE.MathUtils.clamp(rampRes.lateralSpeed, -10, 10);
      if (t.airHeight > rampRes.activeRampFloorY + 0.02 || t.verticalVel > 0.01) {
        t.verticalVel -= AIR_GRAVITY_MPS2 * 1.15 * dt;
        t.airHeight = Math.max(rampRes.activeRampFloorY, t.airHeight + t.verticalVel * dt);
        if (t.airHeight <= rampRes.activeRampFloorY + 0.005 && t.verticalVel < 0) {
          t.verticalVel = 0;
        }
      }
      if (rampRes.sideOrBackWallHit) {
        const postRampInfo = this.track.getClosestTrackInfo(t.pos.x, t.pos.z, t.trackIdx, t.pos.y);
        t.laneOffset = THREE.MathUtils.clamp(postRampInfo.lateralOffset, -(this.track.roadHalfWidth - 1.6), this.track.roadHalfWidth - 1.6);
      }

      t.pos.y = info.elevationY + ROAD_SURFACE_OFFSET + Math.max(0, t.airHeight);
      const maxTrafficLat = this.track.roadHalfWidth - 1.6;
      if (Math.abs(info.lateralOffset) > maxTrafficLat) {
        const tSign = Math.sign(info.lateralOffset);
        const tEx = Math.abs(info.lateralOffset) - maxTrafficLat;
        t.pos.x -= info.sample.right.x * tSign * tEx;
        t.pos.z -= info.sample.right.z * tSign * tEx;
        t.knockLatVel *= -0.35;
      }

      const trObs = this.resolveTrackObstacleCollisions(
        t.pos,
        t.airHeight,
        t.heading,
        t.speed,
        t.knockLatVel,
        t.isTruck ? 1.55 : 1.28,
      );
      if (trObs.hit) {
        t.speed = Math.max(4, trObs.forwardSpeed);
        t.knockLatVel = THREE.MathUtils.clamp(trObs.lateralSpeed, -10, 10);
        const postHitInfo = this.track.getClosestTrackInfo(t.pos.x, t.pos.z, t.trackIdx, t.pos.y);
        t.laneOffset = THREE.MathUtils.clamp(postHitInfo.lateralOffset, -maxTrafficLat, maxTrafficLat);
      }

      t.slopePitch = rampRes.activeRampFloorY > 0.05 ? Math.max(info.slopePitch, rampRes.rampSlopePitch) : info.slopePitch;
      t.bankAngle = info.bankAngle;
      t.slopeTangentX = info.sample.tangent.x;
      t.slopeTangentZ = info.sample.tangent.z;

      // Check 2-circle / 3-circle (truck) collisions against BOTH Player AND AI Opponents
      const tCircles = t.isTruck ? [-1.85, 0, 1.85] : [-1.15, 1.15];
      const tRadius = t.isTruck ? 1.25 : 1.05;
      const rRadius = 1.05;
      const minDist = tRadius + rRadius;
      const minDistSq = minDist * minDist;

      for (let rIdx = 0; rIdx < this.racers.length; rIdx++) {
        const r = this.racers[rIdx];
        if (r.knockedOut || r.airHeight >= 1.25) continue;
        // Quick broad-phase check
        const bdx = r.pos.x - t.pos.x;
        const bdz = r.pos.z - t.pos.z;
        if (bdx * bdx + bdz * bdz > 6.8 * 6.8) continue;

        const rFwdX = -Math.sin(r.heading);
        const rFwdZ = -Math.cos(r.heading);
        const rRightX = Math.cos(r.heading);
        const rRightZ = -Math.sin(r.heading);

        let hitNx = 0;
        let hitNz = 0;
        let maxPen = 0;
        for (let rc = -1; rc <= 1; rc += 2) {
          const rx = r.pos.x + rFwdX * rc * 1.15;
          const rz = r.pos.z + rFwdZ * rc * 1.15;
          for (let tc = 0; tc < tCircles.length; tc++) {
            const tx = t.pos.x + tFwdX * tCircles[tc];
            const tz = t.pos.z + tFwdZ * tCircles[tc];
            const dx = rx - tx;
            const dz = rz - tz;
            const dSq = dx * dx + dz * dz;
            if (dSq < minDistSq && dSq > 0.0004) {
              const d = Math.sqrt(dSq);
              const pen = minDist - d;
              if (pen > maxPen) {
                maxPen = pen;
                hitNx = dx / d;
                hitNz = dz / d;
              }
            }
          }
        }

        if (maxPen > 0) {
          const pushFrac = t.isTruck ? 0.72 : 0.56;
          r.pos.x += hitNx * maxPen * pushFrac;
          r.pos.z += hitNz * maxPen * pushFrac;
          t.pos.x -= hitNx * maxPen * (1 - pushFrac);
          t.pos.z -= hitNz * maxPen * (1 - pushFrac);

          const rVx = rFwdX * r.forwardSpeed + rRightX * r.lateralSpeed;
          const rVz = rFwdZ * r.forwardSpeed + rRightZ * r.lateralSpeed;
          const tVx = tFwdX * t.speed + tRightX * t.knockLatVel;
          const tVz = tFwdZ * t.speed + tRightZ * t.knockLatVel;
          const relVn = (rVx - tVx) * hitNx + (rVz - tVz) * hitNz;

          if (relVn < 0) {
            const massScale = t.isTruck ? 0.85 : 0.65;
            const jImp = -(1 + 0.34) * relVn * massScale;
            const newRVx = rVx + hitNx * jImp;
            const newRVz = rVz + hitNz * jImp;
            const newFwd = newRVx * rFwdX + newRVz * rFwdZ;
            const newLat = newRVx * rRightX + newRVz * rRightZ;
            const directPenalty = r.isPlayer
              ? (t.isTruck ? 0.46 : 0.62)
              : (t.isTruck ? 0.78 : 0.86);
            r.forwardSpeed = Math.min(r.forwardSpeed * (Math.abs(newFwd) < Math.abs(r.forwardSpeed) ? 1 : directPenalty), newFwd);
            if (r.isPlayer && Math.abs(r.forwardSpeed) > 16 && relVn < -10) {
              r.forwardSpeed *= directPenalty;
            }
            r.lateralSpeed = THREE.MathUtils.clamp(newLat, -14, 14);
            const steerKick = hitNx * rRightX + hitNz * rRightZ;
            const kickScale = -relVn > 14 ? 0.08 : 0.03;
            r.heading += THREE.MathUtils.clamp(-steerKick * kickScale, -0.14, 0.14);

            // Knock traffic car forward & sideways
            t.speed = Math.max(8, t.speed + Math.max(0, -relVn) * 0.45);
            t.knockLatVel = THREE.MathUtils.clamp(t.knockLatVel - (hitNx * tRightX + hitNz * tRightZ) * 9.5, -12, 12);
            t.laneOffset = THREE.MathUtils.clamp(t.laneOffset + (t.laneOffset >= 0 ? -1.8 : 1.8), -8.2, 8.2);

            if (t.hitCooldown <= 0) {
              t.hitCooldown = 0.65;
              const impactSpd = -relVn;
              if (impactSpd > 8 && r.isPlayer) {
                this.handlePlayerDriftImpact(impactSpd);
              }
              if (impactSpd > 14) {
                const hitLocalX = hitNx * rRightX + hitNz * rRightZ;
                const hitLocalZ = -(hitNx * rFwdX + hitNz * rFwdZ);
                this.applyImpactDamage(r, hitLocalX, hitLocalZ, impactSpd, r.isPlayer);
              }
              if (r.isPlayer) {
                this.camShake = Math.max(this.camShake, t.isTruck ? 0.42 : 0.28);
                soundEngine.triggerImpact(t.isTruck ? 0.85 : 0.62);
                if (impactSpd > 10) {
                  this.recklessInfractionTimer = Math.max(this.recklessInfractionTimer, 5.0);
                }
              }
              if (r.isPlayer || r.pos.distanceToSquared(this.player.pos) < 110 * 110) {
                for (let k = 0; k < 6; k++) {
                  _v2.set((Math.random() - 0.5) * 11, 3 + Math.random() * 3.5, (Math.random() - 0.5) * 11);
                  this.spawnParticle(t.pos, _v2, '#F59E0B', 0.55, 0.35);
                }
              }
            }
          }
        }
      }

      const dist = t.pos.distanceTo(this.player.pos);
      const playerKmh = Math.abs(this.player.forwardSpeed) * 3.6;
      if (dist >= 2.8 && dist < 5.6 && playerKmh > 120 && t.nearMissCooldown <= 0) {
        t.nearMissCooldown = 4.0;
        this.nearMissCount++;
        this.nearMissCombo = Math.min(5, this.nearMissCombo + 1);
        this.nearMissComboTimer = 6.5;
        const comboOut = this.recordStyleEvent('near_miss', t.isOncoming ? 450 : undefined);
        const nosGain = t.isOncoming ? 14 : 10;
        this.nitrous = Math.min(100, this.nitrous + nosGain);
        this.pushCallout(
          t.isOncoming
            ? comboOut.mult > 1
              ? `ONCOMING NEAR MISS x${comboOut.mult}! +$${comboOut.bountyAwarded.toLocaleString()} · NOS +${nosGain}%`
              : `ONCOMING NEAR MISS! +$${comboOut.bountyAwarded.toLocaleString()} · NOS +${nosGain}%`
            : comboOut.mult > 1
              ? `NEAR MISS x${comboOut.mult}! +$${comboOut.bountyAwarded.toLocaleString()} · NOS +10%`
              : `NEAR MISS! +$${comboOut.bountyAwarded.toLocaleString()} BOUNTY · NOS +10%`,
          'cyan',
        );
        soundEngine.triggerBeep(true);
      }
    }
  }

  private constrainToTrackAndUpdateLap(r: RacerEntity, dt: number, isPlayer: boolean) {
    if (!this.track) return;
    const info = this.track.getClosestTrackInfo(r.pos.x, r.pos.z, r.trackIdx, r.pos.y);
    const prevProgress = r.progress;
    // Do NOT overwrite trackIdx while locked inside a shortcut corridor (shortcut block keeps monotonic trackIdx)
    if (r.activeShortcutId === null) {
      r.trackIdx = info.sample.index;
      r.progress = info.sample.progress;
    }

    let groundHeight = info.elevationY + ROAD_SURFACE_OFFSET;

    // Mega Stunt Ramp solid prism interaction: clean front climb/launch + solid side/rear wall collision
    const playerNosBoost =
      isPlayer && (this.input.nitrous || this.gamepadNitrousDown) && this.nitrous > 1;
    const racerRampRes = resolveVehicleRampInteraction({
      posX: r.pos.x,
      posZ: r.pos.z,
      airHeight: r.airHeight,
      verticalVel: r.verticalVel,
      forwardSpeed: r.forwardSpeed,
      lateralSpeed: r.lateralSpeed,
      heading: r.heading,
      vehicleHalfW: r.spec.dimensions.width * 0.5,
      vehicleHalfL: r.spec.dimensions.length * 0.5,
      nosActive: playerNosBoost,
      allowLipLaunch: true,
      ramps: this.track.ramps,
    });
    r.pos.x = racerRampRes.posX;
    r.pos.z = racerRampRes.posZ;
    r.airHeight = racerRampRes.airHeight;
    r.verticalVel = racerRampRes.verticalVel;
    r.forwardSpeed = racerRampRes.forwardSpeed;
    r.lateralSpeed = racerRampRes.lateralSpeed;
    const activeRampFloorY = racerRampRes.activeRampFloorY;
    const rampSlopePitch = racerRampRes.rampSlopePitch;
    if (racerRampRes.lipLaunched) {
      r.pitch = Math.max(r.pitch, 0.24);
      if (isPlayer) {
        soundEngine.triggerBeep(false);
        for (let k = 0; k < 6; k++) {
          _v2.set((Math.random() - 0.5) * 7, 1.8 + Math.random() * 2.5, (Math.random() - 0.5) * 7);
          this.spawnParticle(r.pos, _v2, '#38BDF8', 0.45, 0.25);
        }
      }
    } else if (racerRampRes.sideOrBackWallHit && isPlayer) {
      this.camShake = Math.max(this.camShake, 0.18);
      soundEngine.triggerImpact(0.45);
    }

    // Weighty parabolic jump physics with ramp-deck floor clamping & smooth landing compression
    if (r.airHeight > activeRampFloorY + 0.02 || r.verticalVel > 0.01) {
      const gravScale = computeAirGravityScale(r.forwardSpeed, playerNosBoost);
      r.verticalVel -= AIR_GRAVITY_MPS2 * gravScale * dt;
      r.airHeight += r.verticalVel * dt;
      if (r.airHeight > 8.5) {
        r.airHeight = 8.5;
        if (r.verticalVel > 0) r.verticalVel = 0;
      }
      if (r.airHeight > activeRampFloorY + 0.08) {
        r.airTimeTotal += dt;
        if (isPlayer) this.airTimeTotalSec += dt;
      }
      if (r.airHeight < activeRampFloorY) {
        r.airHeight = activeRampFloorY;
        if (r.verticalVel < 0) r.verticalVel = 0;
      }
      if (r.airHeight <= 0 && activeRampFloorY <= 0.01) {
        r.lastLandingVelMps = Math.max(r.lastLandingVelMps, Math.max(0, -r.verticalVel));
        if (isPlayer) {
          if (r.airTimeTotal > 0.22) {
            r.pitch = -0.044;
          }
          if (r.airTimeTotal > 0.28) {
            for (let k = 0; k < 4; k++) {
              const side = k % 2 === 0 ? -0.9 : 0.9;
              const ax = k < 2 ? 1.3 : -1.3;
              _v1.set(
                r.pos.x - Math.sin(r.heading) * ax + Math.cos(r.heading) * side,
                r.pos.y + 0.16,
                r.pos.z - Math.cos(r.heading) * ax - Math.sin(r.heading) * side,
              );
              _v2.set(side * 3.2 + (Math.random() - 0.5) * 2.0, 0.9 + Math.random() * 1.1, (Math.random() - 0.5) * 2.0);
              this.spawnParticle(_v1, _v2, '#CBD5E1', 0.55, 0.34);
            }
          }
          if (r.airTimeTotal > 0.38) {
            soundEngine.triggerLandingThump();
            if (r.airTimeTotal > 0.55) {
              this.camShake = Math.max(this.camShake, 0.12);
            }
            const baseAirBonus = 650 + Math.round(r.airTimeTotal * 1100);
            const comboOut = this.recordStyleEvent('mega_air', baseAirBonus);
            this.nitrous = Math.min(100, this.nitrous + 20);
            let airEscapeMsg = '';
            if (r.airTimeTotal >= 0.45 && (this.pursuitState === 'pursuit' || this.pursuitState === 'cooldown')) {
              let airStunned = 0;
              for (let ci = 0; ci < this.cops.length; ci++) {
                const cop = this.cops[ci];
                if (!cop.wrecked && cop.pos.distanceToSquared(r.pos) < 38 * 38) {
                  cop.hitStunTimer = Math.max(cop.hitStunTimer, 2.2);
                  cop.vx *= 0.6;
                  cop.vz *= 0.6;
                  airStunned++;
                }
              }
              this.losBrokenTimer += 1.2;
              this.evadeProgress = Math.min(100, this.evadeProgress + 14);
              this.recordStyleEvent('airborne_escape');
              airEscapeMsg = airStunned > 0 ? ` · SHAKE-OFF +14% EVADE!` : ` · +14% EVADE`;
            }
            this.pushCallout(
              comboOut.mult > 1
                ? `MEGA AIR ${r.airTimeTotal.toFixed(1)}S x${comboOut.mult} · +$${comboOut.bountyAwarded.toLocaleString()} · NOS +20%${airEscapeMsg}`
                : `MEGA AIR ${r.airTimeTotal.toFixed(1)}S · +$${comboOut.bountyAwarded.toLocaleString()} · NOS +20%${airEscapeMsg}`,
              'cyan',
            );
            for (let k = 0; k < 12; k++) {
              _v2.set((Math.random() - 0.5) * 11, 2.0 + Math.random() * 3.2, (Math.random() - 0.5) * 11);
              this.spawnParticle(r.pos, _v2, k % 3 === 0 ? '#F59E0B' : k % 3 === 1 ? '#FDE047' : '#38BDF8', 0.72, 0.42);
            }
            this.spawnShockwave(r.pos.x, r.pos.y, r.pos.z, '#E2E8F0', 5.8, 0.4);
          }
        }
        r.airHeight = 0;
        r.verticalVel = 0;
        r.airTimeTotal = 0;
      }
    }

    const nSamples = this.track.samples.length;
    const scHit =
      r.activeShortcutId !== null
        ? this.track.queryShortcut(r.pos.x, r.pos.z, r.activeShortcutId)
        : this.track.queryShortcut(r.pos.x, r.pos.z);

    // Determine active shortcut corridor cleanly:
    // - If already inside a shortcut, stay locked to it until emerging onto the main road.
    // - If not yet inside a shortcut, enter seamlessly only when crossing onto the shortcut mouth shoulder.
    const scLockLimitSq = scHit ? (scHit.shortcut.halfWidth + 4.8) * (scHit.shortcut.halfWidth + 4.8) : 0;
    const canContinueShortcut = Boolean(
      r.activeShortcutId !== null &&
        scHit &&
        scHit.shortcut.id === r.activeShortcutId &&
        scHit.distanceSq < scLockLimitSq,
    );
    const entryLatGate = isPlayer ? this.track.roadHalfWidth - 2.6 : this.track.roadHalfWidth - 3.6;
    const canEnterShortcut = Boolean(
      r.activeShortcutId === null &&
        scHit &&
        scHit.frac >= 0.001 &&
        scHit.frac <= scHit.shortcut.innerStartFrac + 0.14 &&
        info.lateralOffset * scHit.shortcut.side > entryLatGate &&
        Math.abs(scHit.lateral) <= scHit.shortcut.halfWidth + 3.2 &&
        r.forwardSpeed > -4.0,
    );

    if ((canContinueShortcut || canEnterShortcut) && scHit) {
      const sc = scHit.shortcut;
      if (r.activeShortcutId === null) {
        r.reachedShortcutCore = false;
        if (
          isPlayer &&
          this.shortcutEscapeCooldown <= 0 &&
          (this.pursuitState === 'pursuit' || this.pursuitState === 'cooldown')
        ) {
          this.shortcutEscapeCooldown = 8.0;
          for (let ci = 0; ci < this.cops.length; ci++) {
            const cop = this.cops[ci];
            if (!cop.wrecked && cop.pos.distanceToSquared(r.pos) < 55 * 55) {
              cop.hitStunTimer = Math.max(cop.hitStunTimer, 1.8);
            }
          }
          this.evadeProgress = Math.min(100, this.evadeProgress + 18);
          this.losBrokenTimer += 1.4;
          this.pushCallout('SHORTCUT ESCAPE! UNITS LOSING TRAIL · +18% EVADE', 'emerald');
        }
      }
      r.activeShortcutId = sc.id;
      if (scHit.frac >= sc.innerStartFrac + 0.06 && scHit.frac <= sc.innerEndFrac - 0.03) {
        r.reachedShortcutCore = true;
      }

      // Smoothly blend elevation, pitch, and banking across entry/exit merge throats (zero height pops)
      let mergeBlend = 1;
      if (scHit.frac < sc.innerStartFrac && sc.innerStartFrac > 0.01) {
        mergeBlend = THREE.MathUtils.clamp(scHit.frac / sc.innerStartFrac, 0, 1);
      } else if (scHit.frac > sc.innerEndFrac && sc.innerEndFrac < 0.99) {
        mergeBlend = THREE.MathUtils.clamp((1 - scHit.frac) / (1 - sc.innerEndFrac), 0, 1);
      }
      const blendedElev = THREE.MathUtils.lerp(info.elevationY, scHit.elevationY, mergeBlend);
      groundHeight = blendedElev + ROAD_SURFACE_OFFSET;
      r.pos.y = groundHeight + Math.max(0, r.airHeight);
      const onRampDeck = activeRampFloorY > 0.05 && r.airHeight <= activeRampFloorY + 0.15;
      const targetSlope = onRampDeck
        ? Math.max(THREE.MathUtils.lerp(info.slopePitch, scHit.slopePitch, mergeBlend), rampSlopePitch)
        : THREE.MathUtils.lerp(info.slopePitch, scHit.slopePitch, mergeBlend);
      r.slopePitch = THREE.MathUtils.damp(r.slopePitch, targetSlope, 12, dt);
      r.bankRoll = THREE.MathUtils.damp(r.bankRoll, THREE.MathUtils.lerp(info.bankAngle, 0, mergeBlend), 10, dt);
      const rawTanX = THREE.MathUtils.lerp(info.sample.tangent.x, scHit.tangent.x, mergeBlend);
      const rawTanZ = THREE.MathUtils.lerp(info.sample.tangent.z, scHit.tangent.z, mergeBlend);
      const tanLen = Math.hypot(rawTanX, rawTanZ) || 1;
      r.slopeTangentX = rawTanX / tanLen;
      r.slopeTangentZ = rawTanZ / tanLen;

      // Smash through breakable shortcut barricade planks
      for (let pk = 0; pk < sc.planks.length; pk++) {
        const plank = sc.planks[pk];
        if (!plank.smashed && r.pos.distanceToSquared(plank.mesh.position) < 3.4 * 3.4) {
          plank.smashed = true;
          plank.respawnTimer = 16;
          plank.vel.set(
            -Math.sin(r.heading) * Math.abs(r.forwardSpeed) * 0.72 + (Math.random() - 0.5) * 9,
            5.5 + Math.random() * 4,
            -Math.cos(r.heading) * Math.abs(r.forwardSpeed) * 0.72 + (Math.random() - 0.5) * 9,
          );
          plank.rotVel.set((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14);
          if (isPlayer) {
            soundEngine.triggerWoodSmash();
            for (let s = 0; s < 5; s++) {
              _v2.set((Math.random() - 0.5) * 8, 3 + Math.random() * 4, (Math.random() - 0.5) * 8);
              this.spawnParticle(plank.mesh.position, _v2, '#F59E0B', 0.5, 0.35);
            }
          }
        }
      }

      if (isPlayer) {
        this.playerOnCurb = false;
        this.playerNearBarrier = Math.abs(scHit.lateral) > sc.halfWidth - 2.6;
      }

      // Watertight shortcut barriers synchronized 1:1 with trackBuilder innerStartFrac..innerEndFrac:
      // - Outer barrier side ALWAYS clamps across 0..1 so vehicles never fall off.
      // - Inner wall clamps ONLY along the solid concrete divider span (innerStartFrac..innerEndFrac).
      const maxScLat = sc.halfWidth - 1.05;
      const outerSide = sc.side;
      const inClosedMid = scHit.frac >= sc.innerStartFrac && scHit.frac <= sc.innerEndFrac;
      const hitOuterWall = scHit.lateral * outerSide > maxScLat;
      const hitInnerWall = inClosedMid && scHit.lateral * outerSide < -maxScLat;

      if (hitOuterWall || hitInnerWall) {
        const sSign = hitOuterWall ? outerSide : -outerSide;
        const rawPen = (hitOuterWall ? scHit.lateral * outerSide : -scHit.lateral * outerSide) - maxScLat;
        const sEx = Math.min(Math.max(0, rawPen), 3.6);
        const scRightX = -scHit.tangent.z;
        const scRightZ = scHit.tangent.x;
        r.pos.x -= scRightX * sSign * sEx;
        r.pos.z -= scRightZ * sSign * sEx;

        // Smooth wall-sliding physics: cancel outward normal velocity instead of yanking steering on rails
        const fwdX = -Math.sin(r.heading);
        const fwdZ = -Math.cos(r.heading);
        const rgtX = Math.cos(r.heading);
        const rgtZ = -Math.sin(r.heading);
        const vx = fwdX * r.forwardSpeed + rgtX * r.lateralSpeed;
        const vz = fwdZ * r.forwardSpeed + rgtZ * r.lateralSpeed;
        const wallNx = scRightX * sSign;
        const wallNz = scRightZ * sSign;
        const vn = vx * wallNx + vz * wallNz;

        if (vn > 0) {
          const nvx = vx - wallNx * vn;
          const nvz = vz - wallNz * vn;
          const wallRules = getDifficultyChallengeRules(this.getRaceDifficulty());
          const impactSeverity = Math.min(1, vn / Math.max(12, Math.hypot(vx, vz)));
          const wallScrub = isPlayer
            ? impactSeverity > 0.34
              ? wallRules.wallScrubHeavy
              : impactSeverity > 0.16
                ? wallRules.wallScrubMedium
                : wallRules.wallScrubLight
            : impactSeverity > 0.36
              ? 0.78
              : impactSeverity > 0.16
                ? 0.91
                : 0.992;
          const grindDrag = isPlayer ? Math.max(0.75, 1 - wallRules.wallGrindDragPerSec * dt) : 1.0;
          r.forwardSpeed = (nvx * fwdX + nvz * fwdZ) * wallScrub * grindDrag;
          r.lateralSpeed = (nvx * rgtX + nvz * rgtZ) * 0.45;

          const scHead = Math.atan2(-scHit.tangent.x, -scHit.tangent.z);
          let hDiff = scHead - r.heading;
          while (hDiff > Math.PI) hDiff -= Math.PI * 2;
          while (hDiff < -Math.PI) hDiff += Math.PI * 2;
          if (Math.sin(hDiff) * sSign > 0) {
            r.heading += hDiff * Math.min(0.4, (0.3 + impactSeverity * 0.65) * dt * 7.0);
          }

          if (vn > (isPlayer ? wallRules.wallImpactThresholdMps : 16)) {
            const locX = wallNx * rgtX + wallNz * rgtZ;
            const locZ = wallNx * fwdX + wallNz * fwdZ;
            this.applyImpactDamage(r, locX, locZ, vn, isPlayer);
          }

          if (isPlayer && Math.abs(r.forwardSpeed) > 16) {
            this.currentWallScrape = Math.max(
              this.currentWallScrape,
              THREE.MathUtils.clamp((Math.abs(r.forwardSpeed) - 14) / 45, 0.25, 1.0),
            );
            if (Math.random() < 0.65) {
              _v1.set(r.pos.x + wallNx * 0.95, r.pos.y + 0.45, r.pos.z + wallNz * 0.95);
              _v2.set((Math.random() - 0.5) * 6, 2.5 + Math.random() * 3.5, (Math.random() - 0.5) * 6);
              this.spawnParticle(_v1, _v2, '#FBBF24', 0.36, 0.24);
            }
            if (Math.abs(r.forwardSpeed) > 20 && impactSeverity > 0.20) {
              soundEngine.triggerImpact(Math.min(0.65, 0.24 + impactSeverity * 0.55));
            }
          }
        }
      }

      // Never sink below shortcut road surface
      r.pos.y = Math.max(groundHeight, r.pos.y);

      // Keep trackIdx & progress continuously synchronized along bypassed main-track span
      const scStartIdx = sc.startIdx;
      const scEndIdx = sc.endIdx;
      const spanIdx = scEndIdx >= scStartIdx ? scEndIdx - scStartIdx : scEndIdx + nSamples - scStartIdx;
      r.trackIdx = (scStartIdx + Math.round(spanIdx * scHit.frac)) % nSamples;
      const startProg = this.track.samples[scStartIdx]?.progress ?? prevProgress;
      const endProg = this.track.samples[scEndIdx]?.progress ?? prevProgress;
      const spanProg = endProg >= startProg ? endProg - startProg : endProg + 1 - startProg;
      r.progress = (startProg + spanProg * scHit.frac) % 1;
      r.totalProgress = r.lap - 1 + r.progress;

      // Seamless merge back onto main track with ZERO position snap
      const insideMainBarriers = Math.abs(info.lateralOffset) <= this.track.barrierHalfWidth - 1.15;
      const mergedAtExit =
        insideMainBarriers &&
        scHit.frac > sc.innerEndFrac &&
        (scHit.frac >= 0.985 || info.lateralOffset * sc.side < this.track.roadHalfWidth - 0.7);
      const abortedAtEntry =
        scHit.frac < sc.innerStartFrac && info.lateralOffset * sc.side < this.track.roadHalfWidth - 1.35;

      if (mergedAtExit) {
        if (isPlayer && r.reachedShortcutCore && r.shortcutPassCooldown <= 0) {
          r.shortcutPassCooldown = 8.0;
          this.shortcutsTaken++;
          this.nitrous = Math.min(100, this.nitrous + 25);
          const comboOut = this.recordStyleEvent('shortcut');
          this.pushCallout(
            `SHORTCUT: ${sc.label.toUpperCase()}! +$${comboOut.bountyAwarded.toLocaleString()} · NOS +25%`,
            'emerald',
          );
          soundEngine.triggerBeep(true);
        }
        r.activeShortcutId = null;
        r.reachedShortcutCore = false;
        const exitInfo = this.track.getClosestTrackInfo(r.pos.x, r.pos.z, sc.endIdx, r.pos.y);
        r.trackIdx = exitInfo.sample.index;
        r.progress = exitInfo.sample.progress;
        r.totalProgress = r.lap - 1 + r.progress;
      } else if (abortedAtEntry) {
        r.activeShortcutId = null;
        r.reachedShortcutCore = false;
        const entryInfo = this.track.getClosestTrackInfo(r.pos.x, r.pos.z, sc.startIdx, r.pos.y);
        r.trackIdx = entryInfo.sample.index;
        r.progress = entryInfo.sample.progress;
        r.totalProgress = r.lap - 1 + r.progress;
      }
      this.resolveRacerObstacles(r, isPlayer);
      return;
    }

    if (r.activeShortcutId !== null) {
      r.activeShortcutId = null;
      r.reachedShortcutCore = false;
      const reSync = this.track.getClosestTrackInfo(r.pos.x, r.pos.z, r.trackIdx, r.pos.y);
      r.trackIdx = reSync.sample.index;
      r.progress = reSync.sample.progress;
    }

    r.pos.y = groundHeight + Math.max(0, r.airHeight);
    const onMainRampDeck = activeRampFloorY > 0.05 && r.airHeight <= activeRampFloorY + 0.15;
    r.slopePitch = THREE.MathUtils.damp(
      r.slopePitch,
      onMainRampDeck ? Math.max(info.slopePitch, rampSlopePitch) : info.slopePitch,
      12,
      dt,
    );
    r.bankRoll = THREE.MathUtils.damp(r.bankRoll, info.bankAngle, 10, dt);
    const smTanX = THREE.MathUtils.damp(r.slopeTangentX, info.sample.tangent.x, 16, dt);
    const smTanZ = THREE.MathUtils.damp(r.slopeTangentZ, info.sample.tangent.z, 16, dt);
    const smTanLen = Math.hypot(smTanX, smTanZ) || 1;
    r.slopeTangentX = smTanX / smTanLen;
    r.slopeTangentZ = smTanZ / smTanLen;

    if (isPlayer) {
      this.playerOnCurb = Math.abs(info.lateralOffset) > this.track.roadHalfWidth - 0.55;
      this.playerNearBarrier = Math.abs(info.lateralOffset) > this.track.barrierHalfWidth - 3.6;
    }

    // Tollbooth Checkpoint progression check
    if (isPlayer && this.raceParams?.mode === 'tollbooth' && this.tollboothCheckpoint < this.tollboothTotal) {
      const targetGate = this.track.tollbooths[this.tollboothCheckpoint % 4];
      if (r.pos.distanceToSquared(targetGate.position) < 16 * 16) {
        this.tollboothCheckpoint++;
        this.sessionBounty += 1200;
        this.nitrous = Math.min(100, this.nitrous + 25);
        soundEngine.triggerLapComplete(this.tollboothCheckpoint === this.tollboothTotal - 1);
        if (this.tollboothCheckpoint >= this.tollboothTotal) {
          this.completeRace(false);
          return;
        }
        const tollDiff = this.getRaceDifficulty();
        const splitBonusMs = tollDiff === 'Expert' ? 16500 : tollDiff === 'Hard' ? 17500 : 18500;
        this.tollboothTimeLeftMs += splitBonusMs;
        this.updateTollboothBeacons();
        this.pushCallout(
          `GATE ${this.tollboothCheckpoint}/${this.tollboothTotal} CLEARED · +${(splitBonusMs / 1000).toFixed(1)}S · NOS +25%`,
          'emerald',
        );
      }
    }

    const delta = r.progress - prevProgress;
    if (delta < -0.5) {
      r.lap++;
      if (isPlayer) {
        const lapMs = this.raceElapsedMs - this.currentLapStartMs;
        if (r.lap > 1 && this.currentLapStartMs > 0 && lapMs > 5000 && (this.bestLapMs === 0 || lapMs < this.bestLapMs)) {
          this.bestLapMs = lapMs;
        }
        this.currentLapStartMs = this.raceElapsedMs;
        const totalLaps = this.getTotalLaps();
        if (
          this.raceParams?.mode !== 'pursuit' &&
          this.raceParams?.mode !== 'freeroam' &&
          this.raceParams?.mode !== 'tollbooth'
        ) {
          if (r.lap === totalLaps) {
            this.pushCallout('FINAL LAP!', 'amber');
            soundEngine.triggerLapComplete(true);
          } else if (r.lap > 1 && r.lap < totalLaps) {
            soundEngine.triggerLapComplete(false);
          }
        }
      } else {
        const aiLapMs = this.raceElapsedMs - r.currentLapStartMs;
        if (r.lap > 1 && r.currentLapStartMs > 0 && aiLapMs > 5000) {
          r.lapTimesMs.push(aiLapMs);
        }
        r.currentLapStartMs = this.raceElapsedMs;
        const totalLaps = this.getTotalLaps();
        if (
          !r.finished &&
          this.raceParams &&
          this.raceParams.mode !== 'pursuit' &&
          this.raceParams.mode !== 'freeroam' &&
          this.raceParams.mode !== 'tollbooth' &&
          r.lap > totalLaps
        ) {
          r.finished = true;
          r.finishTimeMs = this.raceElapsedMs;
        }
      }
    } else if (delta > 0.5) {
      r.lap = Math.max(0, r.lap - 1);
    }

    if (
      isPlayer &&
      delta <= 0.5 &&
      r.lap >= 1 &&
      (this.raceParams?.mode === 'circuit' ||
        this.raceParams?.mode === 'sprint' ||
        this.raceParams?.mode === 'knockout' ||
        this.raceParams?.mode === 'blacklist')
    ) {
      const split = stepSectorSplit(this.sectorSplits, r.progress, delta < -0.5, this.raceElapsedMs);
      if (split.completedSector !== null && split.deltaMs !== null) {
        const secAbs = (Math.abs(split.deltaMs) / 1000).toFixed(2);
        const totalLaps = this.getTotalLaps();
        if (split.completedSector < 3 || r.lap < totalLaps) {
          this.pushCallout(
            split.isPersonalBest
              ? `SECTOR ${split.completedSector} · -${secAbs}S PB`
              : `SECTOR ${split.completedSector} · +${secAbs}S`,
            split.isPersonalBest ? 'emerald' : 'amber',
          );
          soundEngine.triggerSectorSplit(split.isPersonalBest);
        }
      }
    }

    r.totalProgress = r.lap - 1 + r.progress;

    // ONLY open the main-track barrier where a cutout exists (entry throat or exit merge funnel).
    // Synchronize both scHit width AND main-track sample cutout indices so no invisible wall ever blocks a shortcut turn-in.
    const latSign = info.lateralOffset >= 0 ? 1 : -1;
    const inSampleCutout = this.track.shortcuts.some(
      (sc) =>
        sc.side === latSign &&
        (isSampleInsideBarrierCutout(info.sample.index, sc.entryCutStartIdx, sc.entryCutEndIdx, nSamples) ||
          isSampleInsideBarrierCutout(info.sample.index, sc.exitCutStartIdx, sc.exitCutEndIdx, nSamples)),
    );
    const insideShortcutMouth = Boolean(
      inSampleCutout ||
        (scHit &&
          scHit.shortcut.side === latSign &&
          Math.abs(scHit.lateral) <= scHit.shortcut.halfWidth + 3.2 &&
          (scHit.frac <= scHit.shortcut.innerStartFrac + 0.08 || scHit.frac >= scHit.shortcut.innerEndFrac - 0.08)),
    );

    const maxLat = this.track.barrierHalfWidth - 1.15;
    if (!insideShortcutMouth && Math.abs(info.lateralOffset) > maxLat) {
      const sign = Math.sign(info.lateralOffset);
      const excess = Math.max(0, Math.abs(info.lateralOffset) - maxLat);
      r.pos.x -= info.sample.right.x * sign * excess;
      r.pos.z -= info.sample.right.z * sign * excess;

      // Cancel outward velocity component along barrier normal so vehicle slides smoothly without bouncing/teleporting
      const fwdX = -Math.sin(r.heading);
      const fwdZ = -Math.cos(r.heading);
      const rgtX = Math.cos(r.heading);
      const rgtZ = -Math.sin(r.heading);
      const vx = fwdX * r.forwardSpeed + rgtX * r.lateralSpeed;
      const vz = fwdZ * r.forwardSpeed + rgtZ * r.lateralSpeed;
      const wallNx = info.sample.right.x * sign;
      const wallNz = info.sample.right.z * sign;
      const vn = vx * wallNx + vz * wallNz;

      if (vn > 0) {
        const nvx = vx - wallNx * vn;
        const nvz = vz - wallNz * vn;
        const wallRules = getDifficultyChallengeRules(this.getRaceDifficulty());
        const impactSeverity = Math.min(1, vn / Math.max(12, Math.hypot(vx, vz)));
        const wallScrub = isPlayer
          ? impactSeverity > 0.34
            ? wallRules.wallScrubHeavy
            : impactSeverity > 0.16
              ? wallRules.wallScrubMedium
              : wallRules.wallScrubLight
          : impactSeverity > 0.34
            ? 0.68
            : impactSeverity > 0.16
              ? 0.86
              : 0.988;
        const grindDrag = isPlayer ? Math.max(0.75, 1 - wallRules.wallGrindDragPerSec * dt) : 1.0;
        r.forwardSpeed = (nvx * fwdX + nvz * fwdZ) * wallScrub * grindDrag;
        r.lateralSpeed = (nvx * rgtX + nvz * rgtZ) * 0.35;

        const tangentHeading = Math.atan2(-info.sample.tangent.x, -info.sample.tangent.z);
        let hDiff = tangentHeading - r.heading;
        while (hDiff > Math.PI) hDiff -= Math.PI * 2;
        while (hDiff < -Math.PI) hDiff += Math.PI * 2;
        if (Math.sin(hDiff) * sign > 0) {
          r.heading += hDiff * Math.min(0.45, (0.3 + impactSeverity * 0.7) * dt * 6.5);
        }

        if (isPlayer && vn > 8.5) {
          this.handlePlayerDriftImpact(vn);
        }
        if (vn > (isPlayer ? wallRules.wallImpactThresholdMps : 16)) {
          const locX = wallNx * rgtX + wallNz * rgtZ;
          const locZ = wallNx * fwdX + wallNz * fwdZ;
          this.applyImpactDamage(r, locX, locZ, vn, isPlayer);
        }

        if (isPlayer && Math.abs(r.forwardSpeed) > 16) {
          this.currentWallScrape = Math.max(
            this.currentWallScrape,
            THREE.MathUtils.clamp((Math.abs(r.forwardSpeed) - 14) / 45, 0.25, 1.0),
          );
          if (Math.random() < 0.85) {
            const sparkCount = impactSeverity > 0.45 ? 3 : 2;
            for (let sp = 0; sp < sparkCount; sp++) {
              _v1.set(
                r.pos.x + wallNx * 0.92 + (Math.random() - 0.5) * 0.4,
                r.pos.y + 0.35 + Math.random() * 0.35,
                r.pos.z + wallNz * 0.92 + (Math.random() - 0.5) * 0.4,
              );
              _v2.set(
                -fwdX * (4 + Math.random() * 6) + (Math.random() - 0.5) * 6,
                2.2 + Math.random() * 3.8,
                -fwdZ * (4 + Math.random() * 6) + (Math.random() - 0.5) * 6,
              );
              this.spawnParticle(_v1, _v2, sp % 2 === 0 ? '#FBBF24' : '#FB923C', 0.34, 0.28);
            }
          }
          if (Math.abs(r.forwardSpeed) > 18 && impactSeverity > 0.22) {
            this.camShake = Math.max(this.camShake, Math.min(0.18, impactSeverity * 0.30));
            soundEngine.triggerImpact(Math.min(0.75, 0.28 + impactSeverity * 0.60));
          }
        }
      }
    }
    this.resolveRacerObstacles(r, isPlayer);
  }

  private resolveTrackObstacleCollisions(
    pos: THREE.Vector3,
    airHeight: number,
    heading: number,
    forwardSpeed: number,
    lateralSpeed: number,
    carRadius = 1.18,
  ): {
    hit: boolean;
    impactSpeed: number;
    forwardSpeed: number;
    lateralSpeed: number;
    hitLocalX: number;
    hitLocalZ: number;
    hitNx: number;
    hitNz: number;
  } {
    let hit = false;
    let maxImpact = 0;
    let outFwd = forwardSpeed;
    let outLat = lateralSpeed;
    let outLocX = 0;
    let outLocZ = 0;
    let outNx = 0;
    let outNz = 0;

    if (!this.track || this.track.obstacles.length === 0) {
      return { hit, impactSpeed: maxImpact, forwardSpeed: outFwd, lateralSpeed: outLat, hitLocalX: 0, hitLocalZ: 0, hitNx: 0, hitNz: 0 };
    }

    const fwdX = -Math.sin(heading);
    const fwdZ = -Math.cos(heading);
    const rgtX = Math.cos(heading);
    const rgtZ = -Math.sin(heading);
    // pos.y already includes active elevation + airHeight; do not double-add airHeight
    const effectiveY = pos.y;

    for (let i = 0; i < this.track.obstacles.length; i++) {
      const obs = this.track.obstacles[i];
      if (obs.breakerId !== undefined && this.track.pursuitBreakers[obs.breakerId]?.triggered) continue;
      if (effectiveY < obs.y - 1.2 || effectiveY > obs.y + obs.height) continue;

      const minDist = obs.radius + carRadius;
      const dx = pos.x - obs.x;
      const dz = pos.z - obs.z;
      const dSq = dx * dx + dz * dz;
      if (dSq >= minDist * minDist) continue;

      const d = Math.sqrt(dSq);
      const nx = d > 0.001 ? dx / d : rgtX;
      const nz = d > 0.001 ? dz / d : rgtZ;
      const pen = minDist - d;
      pos.x += nx * (pen + 0.02);
      pos.z += nz * (pen + 0.02);

      const vx = fwdX * outFwd + rgtX * outLat;
      const vz = fwdZ * outFwd + rgtZ * outLat;
      const vn = vx * nx + vz * nz;
      hit = true;
      outNx = nx;
      outNz = nz;

      if (vn < 0) {
        const impact = -vn;
        if (impact > maxImpact) maxImpact = impact;
        const bounce = impact > 14 ? 0.34 : 0.14;
        const nvx = vx - nx * vn * (1 + bounce);
        const nvz = vz - nz * vn * (1 + bounce);
        const scrub = impact > 16 ? 0.62 : 0.86;
        outFwd = (nvx * fwdX + nvz * fwdZ) * scrub;
        outLat = (nvx * rgtX + nvz * rgtZ) * 0.55;
        outLocX = -nx * rgtX - nz * rgtZ;
        outLocZ = -nx * fwdX - nz * fwdZ;
      }
    }

    return {
      hit,
      impactSpeed: maxImpact,
      forwardSpeed: outFwd,
      lateralSpeed: outLat,
      hitLocalX: outLocX,
      hitLocalZ: outLocZ,
      hitNx: outNx,
      hitNz: outNz,
    };
  }

  private resolveRacerObstacles(r: RacerEntity, isPlayer: boolean) {
    const res = this.resolveTrackObstacleCollisions(
      r.pos,
      r.airHeight,
      r.heading,
      r.forwardSpeed,
      r.lateralSpeed,
      1.16,
    );
    if (!res.hit) return;
    r.forwardSpeed = res.forwardSpeed;
    r.lateralSpeed = res.lateralSpeed;
    if (res.impactSpeed > 8) {
      this.applyImpactDamage(r, res.hitLocalX, res.hitLocalZ, res.impactSpeed, isPlayer);
      if (isPlayer) {
        this.camShake = Math.max(this.camShake, Math.min(0.45, res.impactSpeed * 0.015));
        soundEngine.triggerImpact(Math.min(0.95, 0.35 + res.impactSpeed * 0.02));
      }
      if (isPlayer || (this.player && r.pos.distanceToSquared(this.player.pos) < 110 * 110)) {
        for (let k = 0; k < 6; k++) {
          _v1.set(r.pos.x - res.hitNx * 0.7, r.pos.y + 0.5, r.pos.z - res.hitNz * 0.7);
          _v2.set((Math.random() - 0.5) * 9, 2.5 + Math.random() * 3.5, (Math.random() - 0.5) * 9);
          this.spawnParticle(_v1, _v2, '#FBBF24', 0.45, 0.28);
        }
      }
    }
  }

  private enforcePostCollisionBarrierSafety() {
    if (!this.track) return;
    for (let i = 0; i < this.racers.length; i++) {
      const r = this.racers[i];
      if (r.knockedOut) continue;
      if (r.activeShortcutId !== null) {
        const scHit = this.track.queryShortcut(r.pos.x, r.pos.z, r.activeShortcutId);
        if (scHit && scHit.shortcut.id === r.activeShortcutId) {
          const maxScLat = scHit.shortcut.halfWidth - 1.05;
          const outerSide = scHit.shortcut.side;
          const inClosedMid = scHit.frac >= scHit.shortcut.innerStartFrac && scHit.frac <= scHit.shortcut.innerEndFrac;
          if (scHit.lateral * outerSide > maxScLat) {
            const sEx = Math.min(scHit.lateral * outerSide - maxScLat, 3.6);
            r.pos.x -= -scHit.tangent.z * outerSide * sEx;
            r.pos.z -= scHit.tangent.x * outerSide * sEx;
          } else if (inClosedMid && scHit.lateral * outerSide < -maxScLat) {
            const sEx = Math.min(-scHit.lateral * outerSide - maxScLat, 3.6);
            r.pos.x -= -scHit.tangent.z * -outerSide * sEx;
            r.pos.z -= scHit.tangent.x * -outerSide * sEx;
          }
          r.pos.y = Math.max(r.pos.y, scHit.elevationY + ROAD_SURFACE_OFFSET);
          continue;
        }
      }

      const info = this.track.getClosestTrackInfo(r.pos.x, r.pos.z, r.trackIdx, r.pos.y);
      const latSign = info.lateralOffset >= 0 ? 1 : -1;
      const nSamples = this.track.samples.length;
      const inSampleCutout = this.track.shortcuts.some(
        (sc) =>
          sc.side === latSign &&
          (isSampleInsideBarrierCutout(info.sample.index, sc.entryCutStartIdx, sc.entryCutEndIdx, nSamples) ||
            isSampleInsideBarrierCutout(info.sample.index, sc.exitCutStartIdx, sc.exitCutEndIdx, nSamples)),
      );
      const scHit = this.track.queryShortcut(r.pos.x, r.pos.z);
      const insideMouth = Boolean(
        inSampleCutout ||
          (scHit &&
            scHit.shortcut.side === latSign &&
            Math.abs(scHit.lateral) <= scHit.shortcut.halfWidth + 3.2 &&
            (scHit.frac <= scHit.shortcut.innerStartFrac + 0.08 || scHit.frac >= scHit.shortcut.innerEndFrac - 0.08)),
      );
      const maxLat = this.track.barrierHalfWidth - 1.15;
      if (!insideMouth && Math.abs(info.lateralOffset) > maxLat) {
        const sign = Math.sign(info.lateralOffset);
        const excess = Math.min(Math.abs(info.lateralOffset) - maxLat, 4.5);
        r.pos.x -= info.sample.right.x * sign * excess;
        r.pos.z -= info.sample.right.z * sign * excess;
      }
      this.resolveRacerObstacles(r, r.isPlayer);
      r.pos.y = Math.max(r.pos.y, info.elevationY + ROAD_SURFACE_OFFSET);
    }
  }

  private resolveCarCollisions() {
    const bumperRad = 1.05;
    const minDist = bumperRad * 2;
    const minDistSq = minDist * minDist;

    for (let i = 0; i < this.racers.length; i++) {
      const a = this.racers[i];
      if (a.knockedOut) continue;
      const aFwdX = -Math.sin(a.heading);
      const aFwdZ = -Math.cos(a.heading);
      const aRightX = Math.cos(a.heading);
      const aRightZ = -Math.sin(a.heading);

      for (let j = i + 1; j < this.racers.length; j++) {
        const b = this.racers[j];
        if (b.knockedOut) continue;
        if (Math.abs(a.airHeight - b.airHeight) > 1.35) continue;

        const bdx = b.pos.x - a.pos.x;
        const bdz = b.pos.z - a.pos.z;
        if (bdx * bdx + bdz * bdz > 5.2 * 5.2) continue;

        const bFwdX = -Math.sin(b.heading);
        const bFwdZ = -Math.cos(b.heading);
        const bRightX = Math.cos(b.heading);
        const bRightZ = -Math.sin(b.heading);

        // 2-circle front & rear bumper collision so cars collide realistically along their 4.4m chassis
        let bestNx = 0;
        let bestNz = 0;
        let maxPen = 0;
        for (let ac = -1; ac <= 1; ac += 2) {
          const ax = a.pos.x + aFwdX * ac * 1.18;
          const az = a.pos.z + aFwdZ * ac * 1.18;
          for (let bc = -1; bc <= 1; bc += 2) {
            const bx = b.pos.x + bFwdX * bc * 1.18;
            const bz = b.pos.z + bFwdZ * bc * 1.18;
            const dx = bx - ax;
            const dz = bz - az;
            const dSq = dx * dx + dz * dz;
            if (dSq < minDistSq && dSq > 0.0004) {
              const dist = Math.sqrt(dSq);
              const pen = minDist - dist;
              if (pen > maxPen) {
                maxPen = pen;
                bestNx = dx / dist;
                bestNz = dz / dist;
              }
            }
          }
        }

        if (maxPen > 0) {
          const overlap = maxPen * 0.52;
          a.pos.x -= bestNx * overlap;
          a.pos.z -= bestNz * overlap;
          b.pos.x += bestNx * overlap;
          b.pos.z += bestNz * overlap;

          // Real momentum exchange along collision normal (e = 0.36)
          const avx = aFwdX * a.forwardSpeed + aRightX * a.lateralSpeed;
          const avz = aFwdZ * a.forwardSpeed + aRightZ * a.lateralSpeed;
          const bvx = bFwdX * b.forwardSpeed + bRightX * b.lateralSpeed;
          const bvz = bFwdZ * b.forwardSpeed + bRightZ * b.lateralSpeed;
          const relVn = (bvx - avx) * bestNx + (bvz - avz) * bestNz;

          if (relVn < 0) {
            // Mass-weighted momentum exchange along collision normal (e = 0.38)
            const getMass = (style: CarSpec['bodyStyle']) =>
              style === 'muscle' ? 1610 : style === 'sedan' ? 1510 : style === 'gtr' ? 1410 : style === 'coupe' ? 1390 : 1340;
            const mA = getMass(a.spec.bodyStyle);
            const mB = getMass(b.spec.bodyStyle);
            const invMassSum = 1 / (mA + mB);
            const impBase = -(1 + 0.38) * relVn;
            const dVa = impBase * (mB * invMassSum);
            const dVb = impBase * (mA * invMassSum);
            const newAvx = avx - bestNx * dVa;
            const newAvz = avz - bestNz * dVa;
            const newBvx = bvx + bestNx * dVb;
            const newBvz = bvz + bestNz * dVb;

            a.forwardSpeed = newAvx * aFwdX + newAvz * aFwdZ;
            a.lateralSpeed = THREE.MathUtils.clamp(newAvx * aRightX + newAvz * aRightZ, -13, 13);
            b.forwardSpeed = newBvx * bFwdX + newBvz * bFwdZ;
            b.lateralSpeed = THREE.MathUtils.clamp(newBvx * bRightX + newBvz * bRightZ, -13, 13);

            // Scrub additional energy on heavy impacts so slamming into opponents visibly slows cars down
            const impactSpd = -relVn;
            if (impactSpd > 9) {
              const crashDrag = Math.max(0.62, 1 - impactSpd * 0.011);
              a.forwardSpeed *= crashDrag;
              b.forwardSpeed *= crashDrag;
              const sideKickA = bestNx * aRightX + bestNz * aRightZ;
              const sideKickB = bestNx * bRightX + bestNz * bRightZ;
              const kickCoef = impactSpd > 14 ? 0.075 : 0.028;
              a.heading += THREE.MathUtils.clamp(sideKickA * kickCoef, -0.12, 0.12);
              b.heading += THREE.MathUtils.clamp(-sideKickB * kickCoef, -0.12, 0.12);
              if (impactSpd > 15) {
                const fwdHitA = bestNx * aFwdX + bestNz * aFwdZ;
                const fwdHitB = -(bestNx * bFwdX + bestNz * bFwdZ);
                this.applyImpactDamage(a, sideKickA, fwdHitA, impactSpd, a.isPlayer && impactSpd > 38);
                this.applyImpactDamage(b, -sideKickB, fwdHitB, impactSpd, b.isPlayer && impactSpd > 38);
              }
            }
          }

          if (a.isPlayer || b.isPlayer) {
            const playerCar = a.isPlayer ? a : b;
            const rivalCar = a.isPlayer ? b : a;
            this.camShake = Math.max(this.camShake, Math.min(0.35, 0.15 + maxPen * 0.2));
            soundEngine.triggerImpact(0.55);
            _v1.set((a.pos.x + b.pos.x) * 0.5, a.pos.y + 0.6, (a.pos.z + b.pos.z) * 0.5);
            _v2.set((Math.random() - 0.5) * 9, 4, (Math.random() - 0.5) * 9);
            this.spawnParticle(_v1, _v2, '#FBBF24', 0.5, 0.35);

            if (Math.abs(playerCar.forwardSpeed) * 3.6 > 110 && rivalCar.shuntCooldown <= 0) {
              rivalCar.shuntCooldown = 4.0;
              rivalCar.forwardSpeed *= 0.64;
              rivalCar.pos.x += (rivalCar === b ? bestNx : -bestNx) * 1.4;
              rivalCar.pos.z += (rivalCar === b ? bestNz : -bestNz) * 1.4;
              this.nitrous = Math.min(100, this.nitrous + 22);
              this.sessionBounty += 1000;
              this.hitstopTimer = Math.max(this.hitstopTimer, 0.042);
              this.spawnShockwave(
                (a.pos.x + b.pos.x) * 0.5,
                a.pos.y,
                (a.pos.z + b.pos.z) * 0.5,
                '#F59E0B',
                5.6,
                0.36,
              );
              this.pushCallout(`RIVAL SHUNT ON ${rivalCar.name}! +$1,000 · NOS +22%`, 'amber');
            }
          }
        }
      }
    }
  }

  private updateTrackVisuals(dt: number) {
    if (!this.track) return;

    // Animate & respawn smashed shortcut barricade planks once per render frame
    for (let i = 0; i < this.track.shortcuts.length; i++) {
      const sc = this.track.shortcuts[i];
      for (let j = 0; j < sc.planks.length; j++) {
        const pk = sc.planks[j];
        if (pk.smashed) {
          pk.vel.y -= 18 * dt;
          pk.mesh.position.addScaledVector(pk.vel, dt);
          pk.mesh.rotation.x += pk.rotVel.x * dt;
          pk.mesh.rotation.y += pk.rotVel.y * dt;
          pk.mesh.rotation.z += pk.rotVel.z * dt;
          pk.respawnTimer -= dt;
          if (pk.respawnTimer <= 0) {
            pk.smashed = false;
            pk.mesh.position.copy(pk.homePos);
            pk.mesh.rotation.set(0, 0, 0);
          }
        }
      }
    }

    // Animate & respawn smashed water barrels once per render frame
    for (let i = 0; i < this.track.smashables.length; i++) {
      const sm = this.track.smashables[i];
      if (sm.hit) {
        sm.vel.y -= 18 * dt;
        sm.pos.addScaledVector(sm.vel, dt);
        sm.mesh.position.copy(sm.pos);
        sm.mesh.rotation.x += sm.rotVel.x * dt;
        sm.mesh.rotation.y += sm.rotVel.y * dt;
        sm.mesh.rotation.z += sm.rotVel.z * dt;
        sm.respawnTimer -= dt;
        if (sm.respawnTimer <= 0) {
          sm.hit = false;
          sm.pos.copy(sm.homePos);
          sm.mesh.position.copy(sm.homePos);
          sm.mesh.rotation.set(0, 0, 0);
        }
      }
    }

    // Fade speed trap camera strobe once per render frame
    for (let tIdx = 0; tIdx < this.track.speedTraps.length; tIdx++) {
      const trapMat = this.track.speedTraps[tIdx].flashMesh.material as THREE.MeshStandardMaterial;
      if (trapMat.emissiveIntensity > 2.0) {
        trapMat.emissiveIntensity = Math.max(2.0, trapMat.emissiveIntensity - dt * 14);
      }
    }

    // Animate triggered pursuit breaker collapse once per render frame
    for (let i = 0; i < this.track.pursuitBreakers.length; i++) {
      const pb = this.track.pursuitBreakers[i];
      if (pb.triggered) {
        if (pb.collapseAnim < 1) {
          pb.collapseAnim = Math.min(1, pb.collapseAnim + dt * 3.2);
          pb.group.rotation.z = pb.collapseAnim * 1.45;
          pb.group.position.y = pb.position.y - pb.collapseAnim * 1.2;
        }
        pb.respawnTimer -= dt;
        if (pb.respawnTimer <= 0) {
          pb.triggered = false;
          pb.collapseAnim = 0;
          pb.group.rotation.z = 0;
          pb.group.position.y = pb.position.y;
        }
      }
    }

    for (let i = 0; i < this.track.boostPads.length; i++) {
      const bp = this.track.boostPads[i];
      if (bp.cooldown > 0) bp.cooldown = Math.max(0, bp.cooldown - dt);
    }

    for (let i = 0; i < this.track.pickups.length; i++) {
      const pk = this.track.pickups[i];
      if (pk.collected) {
        pk.respawnTimer -= dt;
        if (pk.respawnTimer <= 0) {
          pk.collected = false;
          pk.group.visible = true;
        }
      }
    }
  }

  private updateTrackInteractions(_dt: number) {
    if (!this.track || !this.player) return;
    const p = this.player;

    // Turbo Boost Pads (non-solid glowing road chevrons)
    for (let i = 0; i < this.track.boostPads.length; i++) {
      const bp = this.track.boostPads[i];
      if (bp.cooldown <= 0 && p.airHeight < 1.3 && p.pos.distanceToSquared(bp.position) < 4.8 * 4.8) {
        bp.cooldown = 1.6;
        this.boostPadTimer = 0.95;
        const padCapMs = (computeEffectiveStats(p.spec, this.raceParams!.playerConfig).topSpeedKmh / 3.6) * 1.16;
        p.forwardSpeed = Math.min(padCapMs, Math.max(p.forwardSpeed, 22) + 7.5);
        this.nitrous = Math.min(100, this.nitrous + 20);
        this.jammerCharge = Math.min(100, this.jammerCharge + 12);
        this.spawnShockwave(bp.position.x, bp.position.y + 0.1, bp.position.z, '#06B6D4', 6.4, 0.4);
        this.spawnShockwave(bp.position.x, bp.position.y + 0.14, bp.position.z, '#D946EF', 4.4, 0.32);
        for (let k = 0; k < 10; k++) {
          _v2.set((Math.random() - 0.5) * 10, 2.2 + Math.random() * 3.5, (Math.random() - 0.5) * 10);
          this.spawnParticle(bp.position, _v2, k % 2 === 0 ? '#06B6D4' : '#D946EF', 0.65, 0.42);
        }
        const comboOut = this.recordStyleEvent('boost_pad');
        soundEngine.triggerBoostPad();
        this.pushCallout(
          comboOut.mult > 1
            ? `TURBO PAD x${comboOut.mult}! +20% NOS · +12% EMP · +$${comboOut.bountyAwarded.toLocaleString()}`
            : `TURBO PAD! +20% NOS · +12% EMP · +$${comboOut.bountyAwarded.toLocaleString()}`,
          'cyan',
        );
      }
    }

    // Colorful Rotating Arcade Pickup Orbs
    const confettiPalette = ['#FACC15', '#06B6D4', '#10B981', '#D946EF', '#FB7185'];
    for (let i = 0; i < this.track.pickups.length; i++) {
      const pk = this.track.pickups[i];
      if (!pk.collected && p.airHeight < 2.2 && p.pos.distanceToSquared(pk.position) < 3.6 * 3.6) {
        pk.collected = true;
        pk.respawnTimer = 14;
        pk.group.visible = false;
        this.pickupsCollected++;
        soundEngine.triggerPickupChime(pk.kind);
        for (let k = 0; k < 10; k++) {
          _v2.set((Math.random() - 0.5) * 9, 2.5 + Math.random() * 4.0, (Math.random() - 0.5) * 9);
          this.spawnParticle(pk.position, _v2, confettiPalette[k % confettiPalette.length], 0.58, 0.48);
        }
        if (pk.kind === 'bounty') {
          const comboOut = this.recordStyleEvent('pickup_orb', 1800);
          this.pushCallout(`BOUNTY ORB! +$${comboOut.bountyAwarded.toLocaleString()} BOUNTY`, 'amber');
        } else if (pk.kind === 'nitrous') {
          this.nitrous = Math.min(100, this.nitrous + 35);
          this.recordStyleEvent('pickup_orb', 400);
          this.pushCallout('NITROUS ORB! +35% NOS RECHARGED', 'cyan');
        } else if (pk.kind === 'repair') {
          repairDamageGradually(p.damageState, 1.5, 'service_bay');
          this.spikedTimer = 0;
          this.recordStyleEvent('pickup_orb', 400);
          this.pushCallout('REPAIR ORB! CHASSIS & TYRES RESTORED', 'emerald');
        } else {
          this.jammerCharge = Math.min(100, this.jammerCharge + 45);
          this.recordStyleEvent('pickup_orb', 500);
          this.pushCallout('EMP CELL! +45% JAMMER CHARGE', 'cyan');
        }
      }
    }

    // Smashable Water Barrels (collision check in physics step)
    for (let i = 0; i < this.track.smashables.length; i++) {
      const sm = this.track.smashables[i];
      if (!sm.hit) {
        if (p.airHeight < 1.2 && p.pos.distanceToSquared(sm.pos) < 2.2 * 2.2 && Math.abs(p.forwardSpeed) > 10) {
          sm.hit = true;
          this.smashablesHit++;
          if (this.smashablesHit >= 2) {
            this.recklessInfractionTimer = Math.max(this.recklessInfractionTimer, 5.0);
          }
          sm.respawnTimer = 18;
          sm.vel.set(
            -Math.sin(p.heading) * Math.abs(p.forwardSpeed) * 0.72 + (Math.random() - 0.5) * 10,
            6.5 + Math.random() * 4.5,
            -Math.cos(p.heading) * Math.abs(p.forwardSpeed) * 0.72 + (Math.random() - 0.5) * 10,
          );
          sm.rotVel.set((Math.random() - 0.5) * 12, (Math.random() - 0.5) * 12, (Math.random() - 0.5) * 12);
          soundEngine.triggerImpact(0.32);
          const comboOut = this.recordStyleEvent('smash');
          this.nitrous = Math.min(100, this.nitrous + 6);
          this.pushCallout(
            comboOut.mult > 1
              ? `SMASH x${comboOut.mult}! +$${comboOut.bountyAwarded.toLocaleString()} · NOS +6%`
              : `SMASH BONUS! +$${comboOut.bountyAwarded.toLocaleString()} BOUNTY · NOS +6%`,
            'amber',
          );
        }
      }
    }

    // Speed Traps (player + AI racers for competitive Speedtrap events)
    for (let tIdx = 0; tIdx < this.track.speedTraps.length; tIdx++) {
      const trap = this.track.speedTraps[tIdx];
      const trapMat = trap.flashMesh.material as THREE.MeshStandardMaterial;

      for (let rIdx = 0; rIdx < this.racers.length; rIdx++) {
        const r = this.racers[rIdx];
        if (r.knockedOut || r.finished) continue;
        if ((r.trapCooldowns[tIdx] ?? 0) > 0) continue;

        if (r.pos.distanceToSquared(trap.position) < 16 * 16) {
          r.trapCooldowns[tIdx] = 10;
          const rounded = Math.round(Math.abs(r.forwardSpeed) * 3.6);
          r.speedTrapTotalKmh += rounded;
          r.speedTrapHits++;

          if (r.isPlayer) {
            trapMat.emissiveIntensity = 9.0;
            this.speedTrapFlashTimer = 0.28;
            if (rounded > this.speedTrapBestKmh) this.speedTrapBestKmh = rounded;
            const bonus = rounded >= trap.targetKmh ? 1500 : 500;
            this.sessionBounty += bonus;
            this.pushCallout(
              this.raceParams?.mode === 'speedtrap'
                ? `CAMERA ${r.speedTrapHits}: +${rounded} KM/H (TOTAL ${r.speedTrapTotalKmh})`
                : `SPEED TRAP ${rounded} KM/H · +$${bonus.toLocaleString()} BOUNTY`,
              'cyan',
            );
            soundEngine.triggerCameraFlash();

            if (
              this.patrolsEnabled &&
              this.pursuitState === 'none' &&
              this.raceParams?.mode !== 'tollbooth' &&
              this.raceElapsedMs > 4500 &&
              this.jammerCloakTimer <= 0 &&
              (rounded >= 125 || rounded >= trap.targetKmh)
            ) {
              this.pursuitState = 'pursuit';
              this.heatLevel = 1;
              this.pushCallout('POLICE DISPATCHED — HEAT LEVEL 1', 'red');
              this.pushRadio(`Dispatch: Radar clocked speeders at ${rounded} km/h. Cruisers intercepting pack!`);
              this.spawnPoliceCruiser(p.trackIdx + 65, 3.2, false, false);
            }
          } else if (r.pos.distanceToSquared(p.pos) < 60 * 60) {
            trapMat.emissiveIntensity = 6.5;
          }
        }
      }
    }

    for (const pb of this.track.pursuitBreakers) {
      if (!pb.triggered && p.pos.distanceToSquared(pb.position) < 6.8 * 6.8) {
        pb.triggered = true;
        pb.respawnTimer = 24;
        this.camShake = 0.45;
        this.hitstopTimer = Math.max(this.hitstopTimer, 0.048);
        this.spawnShockwave(pb.position.x, pb.position.y, pb.position.z, '#F59E0B', 8.5, 0.46);
        soundEngine.triggerImpact(0.95);
        this.sessionBounty += 2000;
        this.jammerCharge = Math.min(100, this.jammerCharge + 30);
        if (this.pursuitState === 'pursuit' || this.pursuitState === 'cooldown') {
          this.evadeProgress = Math.min(100, this.evadeProgress + 28);
          this.losBrokenTimer += 1.6;
        }
        let knocked = 0;
        let firstKnockedCop: CopEntity | null = null;

        for (let k = 0; k < 14; k++) {
          _v2.set((Math.random() - 0.5) * 14, 4 + Math.random() * 8, (Math.random() - 0.5) * 14);
          this.spawnParticle(pb.position, _v2, k % 3 === 0 ? '#F59E0B' : k % 3 === 1 ? '#FACC15' : '#38BDF8', 0.9, 0.7);
        }
        for (let d = 0; d < 4; d++) {
          _v1.set(pb.position.x + (Math.random() - 0.5) * 2.5, pb.position.y + 2.2, pb.position.z + (Math.random() - 0.5) * 2.5);
          _v2.set((Math.random() - 0.5) * 12, 4.5 + Math.random() * 5, (Math.random() - 0.5) * 12);
          this.spawnDebris(_v1, _v2, 0.9, 0.4, 0.7, '#F59E0B');
        }

        for (const cop of this.cops) {
          if (!cop.wrecked && cop.pos.distanceTo(pb.position) < POLICE_PURSUIT_BREAKER_RADIUS_M) {
            cop.wrecked = true;
            cop.wreckTimer = 8;
            cop.vx *= 0.3;
            cop.vz *= 0.3;
            applyCarVisualDamage(cop.visual, 0.88, 0.45, 0.65, true, true, false, false, true);
            knocked++;
            if (!firstKnockedCop) firstKnockedCop = cop;
            this.copsTakedowns++;
            this.recordStyleEvent('takedown', 2500);
          }
        }
        if (knocked > 0) {
          this.nitrous = Math.min(100, this.nitrous + 35);
          if (firstKnockedCop) {
            this.triggerDramaticCam(firstKnockedCop.pos, 'takedown');
          }
        }
        this.pushCallout(
          knocked > 0
            ? `PURSUIT BREAKER! ${knocked} COP${knocked > 1 ? 'S' : ''} DOWN · +28% EVADE · +35% NOS`
            : 'PURSUIT BREAKER! +$2,000 · +30% EMP · +28% EVADE',
          'amber',
        );
      }
    }
  }

  private updatePolicePursuit(dt: number, rawDt: number) {
    if (!this.track || !this.player || !this.raceParams) return;
    if (!this.patrolsEnabled) {
      this.policeLosActive = false;
      this.inCooldownZone = false;
      this.losBrokenTimer = 0;
      return;
    }
    if (this.pursuitState === 'evaded' || this.pursuitState === 'busted') {
      this.policeLosActive = false;
      this.inCooldownZone = false;
      musicEngine.setPursuitIntensity(false, this.heatLevel);
      return;
    }

    const p = this.player;
    const isPursuitFocused = this.raceParams.mode === 'pursuit' || this.raceParams.mode === 'freeroam';
    const wet = this.weatherSnap.roadWetness;

    // Handle active patrolling cruisers BEFORE pursuit starts — real road motion, no teleporting
    if (this.pursuitState === 'none') {
      this.policeLosActive = false;
      this.inCooldownZone = false;
      this.losBrokenTimer = 0;
      musicEngine.setPursuitIntensity(false, this.heatLevel);
      for (let i = 0; i < this.cops.length; i++) {
        const cop = this.cops[i];
        if (cop.wrecked) continue;

        const aheadIdx = (cop.trackIdx + 7) % this.track.samples.length;
        const aheadS = this.track.samples[aheadIdx];
        const patLane = i % 2 === 0 ? 3.2 : -3.2;

        // Avoid static road obstacles AND stunt jumpers while patrolling
        let patrolDodge = 0;
        const patFwdX = -Math.sin(cop.heading);
        const patFwdZ = -Math.cos(cop.heading);
        const patRgtX = Math.cos(cop.heading);
        const patRgtZ = -Math.sin(cop.heading);
        let nearestPatFwd = 34;
        for (let oi = 0; oi < this.track.obstacles.length; oi++) {
          const obs = this.track.obstacles[oi];
          if (Math.abs(obs.y - cop.pos.y) > obs.height + 2.0) continue;
          const odx = obs.x - cop.pos.x;
          const odz = obs.z - cop.pos.z;
          const fwdD = odx * patFwdX + odz * patFwdZ;
          if (fwdD < -1 || fwdD > nearestPatFwd) continue;
          const latD = odx * patRgtX + odz * patRgtZ;
          const safeLat = obs.radius + 1.95;
          if (Math.abs(latD) < safeLat) {
            nearestPatFwd = fwdD;
            patrolDodge = (latD >= 0 ? -1 : 1) * (safeLat - Math.abs(latD) + 1.8);
          }
        }
        for (let ri = 0; ri < this.track.ramps.length; ri++) {
          const ramp = this.track.ramps[ri];
          if (Math.abs(ramp.position.y - cop.pos.y) > 4.0) continue;
          const odx = ramp.position.x - cop.pos.x;
          const odz = ramp.position.z - cop.pos.z;
          const fwdD = odx * patFwdX + odz * patFwdZ;
          if (fwdD < -2 || fwdD > nearestPatFwd) continue;
          const latD = odx * patRgtX + odz * patRgtZ;
          const safeLat = ramp.halfWidth + 2.5;
          if (Math.abs(latD) < safeLat) {
            nearestPatFwd = fwdD;
            patrolDodge = (latD >= 0 ? -1 : 1) * (safeLat - Math.abs(latD) + 1.8);
          }
        }
        const adjPatLane = THREE.MathUtils.clamp(
          patLane + patrolDodge,
          -(this.track.roadHalfWidth - 1.6),
          this.track.roadHalfWidth - 1.6,
        );
        _v1.copy(aheadS.point).addScaledVector(aheadS.right, adjPatLane);
        const desiredH = Math.atan2(-(_v1.x - cop.pos.x), -(_v1.z - cop.pos.z));
        let diff = desiredH - cop.heading;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        cop.heading += THREE.MathUtils.clamp(diff * 3.8, -2.2, 2.2) * dt;
        cop.speed = 29;
        cop.vx = -Math.sin(cop.heading) * cop.speed;
        cop.vz = -Math.cos(cop.heading) * cop.speed;
        cop.pos.x += cop.vx * dt;
        cop.pos.z += cop.vz * dt;
        const cInfo = this.track.getClosestTrackInfo(cop.pos.x, cop.pos.z, cop.trackIdx, cop.pos.y);
        cop.trackIdx = cInfo.sample.index;
        const maxPatrolLat = this.track.barrierHalfWidth - 1.2;
        if (Math.abs(cInfo.lateralOffset) > maxPatrolLat) {
          const sign = Math.sign(cInfo.lateralOffset);
          const ex = Math.abs(cInfo.lateralOffset) - maxPatrolLat;
          cop.pos.x -= cInfo.sample.right.x * sign * ex;
          cop.pos.z -= cInfo.sample.right.z * sign * ex;
        }
        const patRampRes = resolveVehicleRampInteraction({
          posX: cop.pos.x,
          posZ: cop.pos.z,
          airHeight: cop.airHeight,
          verticalVel: cop.verticalVel,
          forwardSpeed: cop.speed,
          lateralSpeed: 0,
          heading: cop.heading,
          vehicleHalfW: cop.isRhino ? 1.15 : 0.98,
          vehicleHalfL: cop.isRhino ? 2.45 : 2.15,
          nosActive: false,
          allowLipLaunch: false,
          ramps: this.track.ramps,
        });
        cop.pos.x = patRampRes.posX;
        cop.pos.z = patRampRes.posZ;
        cop.airHeight = patRampRes.airHeight;
        cop.verticalVel = patRampRes.verticalVel;
        cop.speed = Math.max(6, patRampRes.forwardSpeed);
        if (cop.airHeight > patRampRes.activeRampFloorY + 0.02 || cop.verticalVel > 0.01) {
          cop.verticalVel -= AIR_GRAVITY_MPS2 * 1.15 * dt;
          cop.airHeight = Math.max(patRampRes.activeRampFloorY, cop.airHeight + cop.verticalVel * dt);
          if (cop.airHeight <= patRampRes.activeRampFloorY + 0.005 && cop.verticalVel < 0) cop.verticalVel = 0;
        }
        cop.pos.y = cInfo.elevationY + ROAD_SURFACE_OFFSET + Math.max(0, cop.airHeight);
        const patrolObs = this.resolveTrackObstacleCollisions(cop.pos, cop.airHeight, cop.heading, cop.speed, 0, 1.25);
        if (patrolObs.hit) {
          cop.speed = Math.max(6, patrolObs.forwardSpeed);
        }
        cop.slopePitch = patRampRes.activeRampFloorY > 0.05 ? Math.max(cInfo.slopePitch, patRampRes.rampSlopePitch) : cInfo.slopePitch;
        cop.bankAngle = cInfo.bankAngle;
        cop.slopeTangentX = cInfo.sample.tangent.x;
        cop.slopeTangentZ = cInfo.sample.tangent.z;

        // Easy-to-trigger pursuit: speeding (>= 95 km/h within 105m), patrol bump, or reckless driving
        for (let r = 0; r < this.racers.length; r++) {
          const rc = this.racers[r];
          if (rc.knockedOut || rc.finished) continue;
          const dSq = cop.pos.distanceToSquared(rc.pos);
          const bumpedPatrol = dSq < 3.8 * 3.8 && rc.airHeight < 1.2;
          if (bumpedPatrol) {
            const dist = Math.max(0.1, Math.sqrt(dSq));
            const nx = (rc.pos.x - cop.pos.x) / dist;
            const nz = (rc.pos.z - cop.pos.z) / dist;
            const sep = (3.8 - dist) * 0.55;
            rc.pos.x += nx * sep;
            rc.pos.z += nz * sep;
            cop.pos.x -= nx * sep;
            cop.pos.z -= nz * sep;
            rc.forwardSpeed *= rc.isPlayer ? 0.74 : 0.58;
            if (rc.isPlayer) soundEngine.triggerImpact(0.65);
          }
          const raceDiff = this.getRaceDifficulty();
          const patrolRules = getDifficultyChallengeRules(raceDiff);
          const speedTriggerKmh =
            raceDiff === 'Easy' && this.raceParams.mode !== 'pursuit'
              ? POLICE_PATROL_EASY_SPEED_TRIGGER_KMH
              : POLICE_PATROL_SPEED_TRIGGER_KMH;
          const triggered = (bumpedPatrol || (this.raceElapsedMs > 4500 && this.jammerCloakTimer <= 0)) && evaluatePatrolPursuitTrigger({
            speedKmh: Math.abs(rc.forwardSpeed) * 3.6,
            distSq: dSq,
            detectRadiusM: POLICE_PATROL_DETECT_RADIUS_M + patrolRules.patrolDetectBonusM,
            speedTriggerKmh,
            bumped: bumpedPatrol,
            recklessTrigger: rc.isPlayer && this.recklessInfractionTimer > 0,
          });
          if (triggered) {
            this.pursuitState = 'pursuit';
            this.heatLevel = 1;
            this.highestHeat = Math.max(this.highestHeat, 1);
            this.policeLosActive = true;
            this.losBrokenTimer = 0;
            this.cops.forEach((c) => {
              c.patrolling = false;
            });
            this.pushCallout('POLICE ENGAGED — INTERCEPTING ENTIRE PACK!', 'red');
            this.pushRadio(
              bumpedPatrol
                ? 'Unit 04: Suspect rammed a patrol cruiser! All units respond!'
                : rc.isPlayer
                  ? 'Unit 04: Street racers spotted! All units intercept the pack!'
                  : `Unit 04: ${rc.name} clocked speeding! Engaging all street racers!`,
            );
            soundEngine.triggerBeep(true);
            break;
          }
        }
        if (this.pursuitState !== 'none') break;
      }
      return;
    }

    const raceDiff = this.getRaceDifficulty();
    const pursuitRules = getDifficultyChallengeRules(raceDiff);
    if (this.pursuitState === 'pursuit') {
      const bountyRateMult = raceDiff === 'Expert' ? 1.45 : raceDiff === 'Hard' ? 1.25 : 1.0;
      this.sessionBounty += Math.round(dt * 125 * this.heatLevel * bountyRateMult);
    }

    musicEngine.setPursuitIntensity(this.pursuitState === 'pursuit', this.heatLevel);

    const minMissionHeat = this.raceParams.mission?.minHeat ?? 1;
    const maxHeatCap =
      isPursuitFocused || this.raceParams.mode === 'blacklist'
        ? 5
        : Math.max(minMissionHeat, raceDiff === 'Easy' ? 3 : raceDiff === 'Medium' ? 4 : 5);

    const targetHeat = computeEscalatedHeatLevel(this.sessionBounty, maxHeatCap);
    if (targetHeat > this.heatLevel) {
      this.heatLevel = targetHeat;
      this.highestHeat = Math.max(this.highestHeat, this.heatLevel);
      this.pushCallout(`HEAT LEVEL ${this.heatLevel} — REINFORCEMENTS INBOUND`, 'red');
      if (this.heatLevel === 3) {
        this.pushRadio('Dispatch: Heat 3! Rhino Heavy Enforcers & spike strips authorized!');
      } else if (this.heatLevel === 4) {
        this.pushRadio('Chopper 2: Air support & Federal Corvettes deployed!');
      } else if (this.heatLevel === 5) {
        this.pushRadio('Cross: Condition 5! Full Rockport containment — hit them all!');
      } else {
        this.pushRadio(`Dispatch: Escalating to Heat ${this.heatLevel}. Interceptors responding.`);
      }
      soundEngine.triggerBeep(true);
    }

    const heatSpec = HEAT_POLICE_SPECS[Math.max(1, Math.min(5, this.heatLevel))] ?? HEAT_POLICE_SPECS[1];
    const rawDesiredCops = isPursuitFocused
      ? heatSpec.desiredUnitsMax
      : Math.min(heatSpec.desiredUnitsMax, Math.max(heatSpec.desiredUnitsMin, this.heatLevel));
    const desiredCops = Math.min(
      MAX_ACTIVE_POLICE_UNITS,
      Math.max(1, Math.round(rawDesiredCops * pursuitRules.copUnitCapScale)),
    );

    let activeNormalCops = 0;
    for (let i = 0; i < this.cops.length; i++) {
      if (!this.cops[i].wrecked && !this.cops[i].isRoadblock) activeNormalCops++;
    }

    this.copSpawnTimer -= dt;
    if (activeNormalCops < desiredCops && this.copSpawnTimer <= 0) {
      this.copSpawnTimer = Math.max(
        2.2,
        (5.4 - this.heatLevel * 0.58) *
          (raceDiff === 'Easy' ? 1.45 : raceDiff === 'Medium' ? 1.0 : raceDiff === 'Hard' ? 0.85 : 0.72),
      );
      let leadRacer = p;
      for (let i = 0; i < this.racers.length; i++) {
        const cand = this.racers[i];
        if (!cand.knockedOut && !cand.finished && cand.totalProgress > leadRacer.totalProgress) {
          leadRacer = cand;
        }
      }
      const rhinoMinHeat = raceDiff === 'Hard' || raceDiff === 'Expert' ? 2 : 3;
      const spawnRhino =
        this.heatLevel >= rhinoMinHeat && Math.random() > (this.heatLevel >= 4 ? 0.34 : 0.46);
      if (spawnRhino) {
        const aheadSamples =
          POLICE_SPAWN_AHEAD_MIN_SAMPLES +
          Math.floor(Math.random() * (POLICE_SPAWN_AHEAD_MAX_SAMPLES - POLICE_SPAWN_AHEAD_MIN_SAMPLES + 1));
        if (this.heatLevel >= 3 && activeNormalCops + 2 <= desiredCops + 1) {
          this.spawnPoliceCruiser(leadRacer.trackIdx + aheadSamples, -2.9, false, true, true);
          this.spawnPoliceCruiser(leadRacer.trackIdx + aheadSamples + 5, 2.9, false, true, true);
          this.pushCallout('TWIN RHINO ENFORCER BARRAGE INBOUND!', 'red');
          this.pushRadio('Cross: Send twin Rhinos down the centerline — crush every lane!');
        } else {
          this.spawnPoliceCruiser(leadRacer.trackIdx + aheadSamples, (Math.random() - 0.5) * 4.2, false, true, true);
          this.pushCallout('HEAVY RHINO ENFORCER AHEAD ON INTERCEPT!', 'red');
          this.pushRadio('Chopper 2: Heavy Rhino Enforcer charging down the highway!');
        }
      } else {
        const aheadOffset =
          activeNormalCops % 2 === 0
            ? POLICE_SPAWN_AHEAD_MIN_SAMPLES + Math.floor(Math.random() * 14)
            : -26;
        this.spawnPoliceCruiser(leadRacer.trackIdx + aheadOffset, (Math.random() - 0.5) * 5.6, false, false, false);
      }
    }

    const roadblockAllowedForDiff =
      (heatSpec.roadblockAllowed || (this.raceParams.mode === 'pursuit' && this.heatLevel >= 2)) &&
      !(raceDiff === 'Easy' && this.heatLevel <= 2);
    if (roadblockAllowedForDiff) {
      this.nextRoadblockCooldown -= dt;
      if (this.nextRoadblockCooldown <= 0) {
        this.nextRoadblockCooldown = Math.max(9.0, (18.5 - this.heatLevel * 1.9) * pursuitRules.roadblockIntervalMult);
        const nSamp = this.track.samples.length;
        let rbIdx = (p.trackIdx + 95) % nSamp;
        for (let shift = 0; shift < 8; shift++) {
          const sTest = this.track.samples[rbIdx];
          let blocked = false;
          for (let oi = 0; oi < this.track.obstacles.length; oi++) {
            const obs = this.track.obstacles[oi];
            if (obs.breakerId !== undefined) continue;
            const dx = obs.x - sTest.point.x;
            const dz = obs.z - sTest.point.z;
            if (dx * dx + dz * dz < 64) {
              blocked = true;
              break;
            }
          }
          if (!blocked) {
            for (let ri = 0; ri < this.track.ramps.length; ri++) {
              const ramp = this.track.ramps[ri];
              const dx = ramp.position.x - sTest.point.x;
              const dz = ramp.position.z - sTest.point.z;
              if (dx * dx + dz * dz < 484) {
                blocked = true;
                break;
              }
            }
          }
          if (!blocked) break;
          rbIdx = (rbIdx + 8) % nSamp;
        }
        const rbLat = Math.min(6.4, this.track.roadHalfWidth * 0.56);
        if (this.heatLevel >= 5) {
          // Condition 5 NFS Barrage: staggered wall with clear escape shoulders + spikes
          this.spawnPoliceCruiser(rbIdx, -rbLat * 0.85, true, false);
          this.spawnPoliceCruiser(rbIdx, -rbLat * 0.28, true, true);
          this.spawnPoliceCruiser(rbIdx + 2, rbLat * 0.30, true, true);
          this.spawnPoliceCruiser(rbIdx, rbLat * 0.85, true, false);
          this.spawnPoliceCruiser(rbIdx + 3, 0, true, false);
          this.spawnSpikeStrip(rbIdx + 2, -rbLat * 0.50);
          this.spawnSpikeStrip(rbIdx + 4, rbLat * 0.50);
          this.spawnRoadblockFlare(rbIdx - 4, -rbLat * 0.72);
          this.spawnRoadblockFlare(rbIdx - 4, rbLat * 0.72);
          this.pushCallout('CONDITION 5 RPD BARRAGE — HIT SHOULDERS OR TAIL UNITS!', 'red');
          this.pushRadio('Cross: Full 5-unit Rhino barricade deployed! Lock down the highway!');
        } else if (this.heatLevel >= 4) {
          this.spawnPoliceCruiser(rbIdx, -rbLat * 0.80, true, false);
          this.spawnPoliceCruiser(rbIdx, -rbLat * 0.22, true, true);
          this.spawnPoliceCruiser(rbIdx + 2, rbLat * 0.34, true, true);
          this.spawnPoliceCruiser(rbIdx, rbLat * 0.82, true, false);
          this.spawnSpikeStrip(rbIdx + 2, -rbLat * 0.30);
          this.spawnSpikeStrip(rbIdx + 4, rbLat * 0.48);
          this.spawnRoadblockFlare(rbIdx - 4, -rbLat * 0.68);
          this.spawnRoadblockFlare(rbIdx - 4, rbLat * 0.68);
          this.pushCallout('HEAT 4 RHINO BARRAGE — THREAD THE OUTER SHOULDER!', 'red');
          this.pushRadio('Dispatch: Multi-unit Rhino blockade & spike wall set ahead!');
        } else if (this.heatLevel >= 3) {
          this.spawnPoliceCruiser(rbIdx, -rbLat * 0.74, true, false);
          this.spawnPoliceCruiser(rbIdx + 1, 0, true, true);
          this.spawnPoliceCruiser(rbIdx, rbLat * 0.74, true, false);
          this.spawnSpikeStrip(rbIdx + 2, -rbLat * 0.35);
          this.spawnSpikeStrip(rbIdx + 3, rbLat * 0.38);
          this.spawnRoadblockFlare(rbIdx - 3, -rbLat * 0.62);
          this.spawnRoadblockFlare(rbIdx - 3, rbLat * 0.62);
          this.pushCallout('HEAT 3 ROADBLOCK AHEAD — THREAD THE SHOULDER!', 'red');
          this.pushRadio('Unit 14: 3-unit Heavy Rhino blockade and twin spikes across lanes!');
        } else {
          this.spawnPoliceCruiser(rbIdx, -rbLat * 0.54, true, false);
          this.spawnPoliceCruiser(rbIdx, rbLat * 0.54, true, false);
          this.spawnSpikeStrip(rbIdx + 2, 0);
          this.pushCallout('ROADBLOCK + SPIKE STRIP AHEAD — THREAD THE SHOULDER!', 'red');
          this.pushRadio('Unit 14: Roadblock and spike strip deployed — watch the shoulders!');
        }
      }
    }

    for (let fIdx = this.roadblockFlares.length - 1; fIdx >= 0; fIdx--) {
      const fl = this.roadblockFlares[fIdx];
      if (fl.pos.distanceToSquared(p.pos) > 240 * 240) {
        this.scene.remove(fl.mesh);
        this.roadblockFlares.splice(fIdx, 1);
      }
    }

    // Spike strip collisions (Player AND AI rivals!) & cleanup
    for (let sIdx = this.spikeStrips.length - 1; sIdx >= 0; sIdx--) {
      const sp = this.spikeStrips[sIdx];
      for (let rIdx = 0; rIdx < this.racers.length; rIdx++) {
        const rc = this.racers[rIdx];
        if (rc.knockedOut || rc.busted || rc.finished || rc.airHeight >= 0.75) continue;
        if (!sp.hit && sp.pos.distanceToSquared(rc.pos) < 4.2 * 4.2) {
          sp.hit = true;
          sp.mesh.visible = false;
          if (rc.isPlayer) {
            this.spikedTimer = pursuitRules.spikeDurationSec;
            applyTyreSpikeOrLandingDamage(rc.damageState, 0.22, 0.05);
            p.forwardSpeed *= 0.78;
            this.camShake = 0.42;
            soundEngine.triggerImpact(0.85);
            this.pushCallout(
              `SPIKE STRIP HIT! ${pursuitRules.spikeDurationSec.toFixed(1)}S RECOVERY · [F] EMP CLEARS`,
              'red',
            );
            this.pushRadio('Unit 14: Suspect clipped a spike strip! Keep pressure on.');
          } else {
            rc.copSlowdownTimer = 1.6;
            applyTyreSpikeOrLandingDamage(rc.damageState, 0.22, 0.05);
            rc.forwardSpeed *= 0.68;
            this.pushCallout(`${rc.name} HIT SPIKE STRIP!`, 'cyan');
            this.pushRadio(`Unit 14: ${rc.name} hit the spike strip — closing in!`);
          }
          break;
        }
      }
      if (sp.pos.distanceToSquared(p.pos) > 240 * 240) {
        this.scene.remove(sp.mesh);
        this.spikeStrips.splice(sIdx, 1);
      }
    }

    let closestCopDistToPlayer = Infinity;

    for (let i = this.cops.length - 1; i >= 0; i--) {
      const cop = this.cops[i];
      if (cop.aiHitCooldown && cop.aiHitCooldown > 0) {
        cop.aiHitCooldown = Math.max(0, cop.aiHitCooldown - dt);
      }
      if (cop.hitStunTimer > 0) {
        cop.hitStunTimer = Math.max(0, cop.hitStunTimer - dt);
      }

      if (cop.wrecked) {
        cop.wreckTimer -= dt;
        cop.vx = THREE.MathUtils.damp(cop.vx, 0, 3.2, dt);
        cop.vz = THREE.MathUtils.damp(cop.vz, 0, 3.2, dt);
        cop.pos.x += cop.vx * dt;
        cop.pos.z += cop.vz * dt;
        cop.speed = Math.hypot(cop.vx, cop.vz);
        if (Math.random() < 0.28) {
          _v1.set(cop.pos.x, cop.pos.y + 0.8, cop.pos.z);
          _v2.set((Math.random() - 0.5) * 1.4, 2.6 + Math.random() * 1.2, (Math.random() - 0.5) * 1.4);
          this.spawnParticle(_v1, _v2, Math.random() < 0.3 ? '#FB923C' : '#334155', 0.85, 0.65);
        }
        if (cop.wreckTimer <= 0) {
          this.scene.remove(cop.visual.root);
          cop.visual.dispose();
          this.cops.splice(i, 1);
        }
        continue;
      }

      const distToPlayer = cop.pos.distanceTo(p.pos);
      if (distToPlayer < closestCopDistToPlayer) closestCopDistToPlayer = distToPlayer;

      // Despawn far-away units cleanly so cops never teleport back behind the player
      if ((cop.isRoadblock && distToPlayer > 230) || (!cop.isRoadblock && !cop.isHeadOn && distToPlayer > POLICE_DESPAWN_DIST_M)) {
        let nearAnyRacer = false;
        for (let r = 0; r < this.racers.length; r++) {
          const rc = this.racers[r];
          if (!rc.knockedOut && !rc.finished && cop.pos.distanceTo(rc.pos) < 180) {
            nearAnyRacer = true;
            break;
          }
        }
        if (!nearAnyRacer) {
          this.scene.remove(cop.visual.root);
          cop.visual.dispose();
          this.cops.splice(i, 1);
          continue;
        }
      }

      // Multi-target pursuit — keep primary pressure on the player while still harassing pack rivals briefly
      let target: RacerEntity = p;
      let targetDist = distToPlayer;
      if (!cop.isRoadblock) {
        let bestScore = Infinity;
        const decoyBotCap = cop.id % 4 === 0;
        for (let r = 0; r < this.racers.length; r++) {
          const cand = this.racers[r];
          if (cand.knockedOut || cand.busted || cand.finished) continue;
          const d = cop.pos.distanceTo(cand.pos);
          const weight = cand.isPlayer ? 0.85 : (decoyBotCap ? 1.15 : 1.75);
          const score = d * weight;
          if (score < bestScore) {
            bestScore = score;
            target = cand;
            targetDist = d;
          }
        }
        if (cop.targetId !== target.id && !target.isPlayer && distToPlayer < 165) {
          this.pushRadio(`Dispatch: Interceptor briefly engaging ${target.name} in pack!`);
        }
        cop.targetId = target.id;
      }

      if (!cop.isRoadblock) {
        const info = this.track.getClosestTrackInfo(cop.pos.x, cop.pos.z, cop.trackIdx, cop.pos.y);
        cop.trackIdx = info.sample.index;
        cop.pos.y = info.elevationY + ROAD_SURFACE_OFFSET;

        if (cop.isHeadOn) {
          const tFwdX = -Math.sin(target.heading);
          const tFwdZ = -Math.cos(target.heading);
          const alongTarget = (cop.pos.x - target.pos.x) * tFwdX + (cop.pos.z - target.pos.z) * tFwdZ;
          if (alongTarget < -18) {
            cop.isHeadOn = false;
          }
        }

        if (cop.isHeadOn) {
          if (targetDist < 105) {
            _v1.copy(target.pos);
          } else {
            const backIdx = (cop.trackIdx - 8 + this.track.samples.length) % this.track.samples.length;
            _v1.copy(this.track.samples[backIdx].point);
          }
        } else if (targetDist < 65) {
          const role = cop.id % 4;
          const tFwdX = -Math.sin(target.heading);
          const tFwdZ = -Math.cos(target.heading);
          const tRightX = Math.cos(target.heading);
          const tRightZ = -Math.sin(target.heading);
          // Coordinated Rolling Box + Rear-Quarter PIT Maneuver
          let leadOffset = 0;
          let latAim = 0;
          if (cop.isRhino) {
            leadOffset = targetDist < 16 ? 0 : 1.8;
            latAim = 0;
          } else if (role === 0) {
            // PIT interceptor targets rear quarter bumper to induce spin
            const pitSide = cop.id % 2 === 0 ? -1.1 : 1.1;
            leadOffset = heatSpec.pitAggression > 0.14 && targetDist < 20 ? -2.0 * heatSpec.pitAggression : -0.6;
            latAim = pitSide * (1.0 - heatSpec.pitAggression * 0.35);
          } else if (role === 1) {
            // Left flank pinch unit
            leadOffset = targetDist < 16 ? 1.4 : 0.4;
            latAim = -2.05;
          } else if (role === 2) {
            // Right flank pinch unit
            leadOffset = targetDist < 16 ? 1.4 : 0.4;
            latAim = 2.05;
          } else {
            // Nose blocker / brake-check lead unit
            leadOffset = targetDist < 18 ? 3.2 : 1.2;
            latAim = 0;
          }
          _v1.set(
            target.pos.x + tRightX * latAim + tFwdX * leadOffset,
            target.pos.y,
            target.pos.z + tRightZ * latAim + tFwdZ * leadOffset,
          );
        } else {
          const aheadIdx = (cop.trackIdx + 8) % this.track.samples.length;
          _v1.copy(this.track.samples[aheadIdx].point);
        }

        // Proactive obstacle & stunt-ramp lookahead steering so pursuing police cruisers steer around pillars/monuments/jumpers
        const cCurFwdX = -Math.sin(cop.heading);
        const cCurFwdZ = -Math.cos(cop.heading);
        const cCurRgtX = Math.cos(cop.heading);
        const cCurRgtZ = -Math.sin(cop.heading);
        const copSafeR = cop.isRhino ? 2.15 : 1.85;
        let copObsAvoidX = 0;
        let copObsAvoidZ = 0;
        let nearestCopObsFwd = 34;
        for (let oi = 0; oi < this.track.obstacles.length; oi++) {
          const obs = this.track.obstacles[oi];
          if (Math.abs(obs.y - cop.pos.y) > obs.height + 2.0) continue;
          const odx = obs.x - cop.pos.x;
          const odz = obs.z - cop.pos.z;
          const fwdD = odx * cCurFwdX + odz * cCurFwdZ;
          if (fwdD < -1.0 || fwdD >= nearestCopObsFwd) continue;
          const latD = odx * cCurRgtX + odz * cCurRgtZ;
          const safeLat = obs.radius + copSafeR;
          if (Math.abs(latD) < safeLat) {
            nearestCopObsFwd = fwdD;
            const pushSign = latD >= 0 ? -1 : 1;
            const mag = (safeLat - Math.abs(latD) + 2.2) * (1 - Math.max(0, fwdD) / 36);
            copObsAvoidX = cCurRgtX * pushSign * mag;
            copObsAvoidZ = cCurRgtZ * pushSign * mag;
          }
        }
        for (let ri = 0; ri < this.track.ramps.length; ri++) {
          const ramp = this.track.ramps[ri];
          if (Math.abs(ramp.position.y - cop.pos.y) > 4.0) continue;
          const odx = ramp.position.x - cop.pos.x;
          const odz = ramp.position.z - cop.pos.z;
          const fwdD = odx * cCurFwdX + odz * cCurFwdZ;
          if (fwdD < -2.0 || fwdD >= nearestCopObsFwd) continue;
          const latD = odx * cCurRgtX + odz * cCurRgtZ;
          const safeLat = ramp.halfWidth + copSafeR + 0.85;
          if (Math.abs(latD) < safeLat) {
            nearestCopObsFwd = fwdD;
            const pushSign = latD >= 0 ? -1 : 1;
            const mag = (safeLat - Math.abs(latD) + 2.4) * (1 - Math.max(0, fwdD) / 36);
            copObsAvoidX = cCurRgtX * pushSign * mag;
            copObsAvoidZ = cCurRgtZ * pushSign * mag;
          }
        }
        _v1.x += copObsAvoidX;
        _v1.z += copObsAvoidZ;

        const desiredH = Math.atan2(-(_v1.x - cop.pos.x), -(_v1.z - cop.pos.z));
        let diff = desiredH - cop.heading;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;

        const steerLimit = heatSpec.maxSteerRate * (1 - wet * 0.16) * (cop.hitStunTimer > 0 ? 0.5 : 1.0);
        cop.heading += THREE.MathUtils.clamp(diff * 4.8, -steerLimit, steerLimit) * dt;

        // Real physics velocity-vector integration with difficulty fairness scaling & hit-stun cap
        const baseCopKmh = cop.isRhino ? heatSpec.rhinoTopSpeedKmh : heatSpec.topSpeedKmh;
        const effectiveCopKmh = computeEffectiveCopTargetSpeedKmh({
          baseCopTopSpeedKmh: baseCopKmh,
          difficulty: raceDiff,
          cornerAngleRad: diff,
          roadWetness: wet,
          hitStunActive: cop.hitStunTimer > 0,
          isHeadOn: Boolean(cop.isHeadOn),
          targetDistM: targetDist,
        });
        const targetMaxSpeed = effectiveCopKmh / 3.6;

        const fwdX = -Math.sin(cop.heading);
        const fwdZ = -Math.cos(cop.heading);
        const rightX = Math.cos(cop.heading);
        const rightZ = -Math.sin(cop.heading);

        let fwdVel = cop.vx * fwdX + cop.vz * fwdZ;
        let latVel = cop.vx * rightX + cop.vz * rightZ;

        const copAccel =
          heatSpec.accelMps2 * pursuitRules.copAccelScale * (cop.isRhino ? 0.84 : 1.0) * (1 - wet * 0.16);
        if (cop.hitStunTimer > 0) {
          fwdVel = THREE.MathUtils.damp(fwdVel, targetMaxSpeed, 2.8, dt);
        } else if (fwdVel < targetMaxSpeed) {
          fwdVel = Math.min(targetMaxSpeed, fwdVel + copAccel * dt);
        } else {
          fwdVel = Math.max(targetMaxSpeed, fwdVel - 22 * dt);
        }

        const latGripRate = (cop.hitStunTimer > 0 ? 2.6 : 7.8) * (1 - wet * 0.35);
        latVel = THREE.MathUtils.damp(latVel, 0, latGripRate, dt);

        cop.vx = fwdX * fwdVel + rightX * latVel;
        cop.vz = fwdZ * fwdVel + rightZ * latVel;
        cop.speed = Math.hypot(cop.vx, cop.vz);

        cop.pos.x += cop.vx * dt;
        cop.pos.z += cop.vz * dt;

        const copRampRes = resolveVehicleRampInteraction({
          posX: cop.pos.x,
          posZ: cop.pos.z,
          airHeight: cop.airHeight,
          verticalVel: cop.verticalVel,
          forwardSpeed: fwdVel,
          lateralSpeed: latVel,
          heading: cop.heading,
          vehicleHalfW: cop.isRhino ? 1.15 : 0.98,
          vehicleHalfL: cop.isRhino ? 2.45 : 2.15,
          nosActive: false,
          allowLipLaunch: false,
          ramps: this.track.ramps,
        });
        cop.pos.x = copRampRes.posX;
        cop.pos.z = copRampRes.posZ;
        cop.airHeight = copRampRes.airHeight;
        cop.verticalVel = copRampRes.verticalVel;
        cop.vx = fwdX * copRampRes.forwardSpeed + rightX * copRampRes.lateralSpeed;
        cop.vz = fwdZ * copRampRes.forwardSpeed + rightZ * copRampRes.lateralSpeed;
        cop.speed = Math.hypot(cop.vx, cop.vz);
        if (cop.airHeight > copRampRes.activeRampFloorY + 0.02 || cop.verticalVel > 0.01) {
          cop.verticalVel -= AIR_GRAVITY_MPS2 * 1.15 * dt;
          cop.airHeight = Math.max(copRampRes.activeRampFloorY, cop.airHeight + cop.verticalVel * dt);
          if (cop.airHeight <= copRampRes.activeRampFloorY + 0.005 && cop.verticalVel < 0) cop.verticalVel = 0;
        }

        const cInfo = this.track.getClosestTrackInfo(cop.pos.x, cop.pos.z, cop.trackIdx, cop.pos.y);
        const copScHit =
          target.activeShortcutId !== null
            ? this.track.queryShortcut(cop.pos.x, cop.pos.z, target.activeShortcutId)
            : this.track.queryShortcut(cop.pos.x, cop.pos.z);
        const copInShortcut = Boolean(
          copScHit &&
            Math.abs(copScHit.lateral) <= copScHit.shortcut.halfWidth - 0.3 &&
            (target.activeShortcutId === copScHit.shortcut.id ||
              (copScHit.frac >= copScHit.shortcut.innerStartFrac && copScHit.frac <= copScHit.shortcut.innerEndFrac)),
        );
        if (copInShortcut && copScHit) {
          const maxCopScLat = copScHit.shortcut.halfWidth - 1.15;
          const scOuter = copScHit.shortcut.side;
          const inScMid =
            copScHit.frac >= copScHit.shortcut.innerStartFrac && copScHit.frac <= copScHit.shortcut.innerEndFrac;
          if (copScHit.lateral * scOuter > maxCopScLat) {
            const ex = Math.min(copScHit.lateral * scOuter - maxCopScLat, 3.5);
            const nx = -copScHit.tangent.z * scOuter;
            const nz = copScHit.tangent.x * scOuter;
            cop.pos.x -= nx * ex;
            cop.pos.z -= nz * ex;
            const vn = cop.vx * nx + cop.vz * nz;
            if (vn > 0) {
              cop.vx -= nx * vn * 1.25;
              cop.vz -= nz * vn * 1.25;
            }
          } else if (inScMid && copScHit.lateral * scOuter < -maxCopScLat) {
            const ex = Math.min(-copScHit.lateral * scOuter - maxCopScLat, 3.5);
            const nx = -copScHit.tangent.z * -scOuter;
            const nz = copScHit.tangent.x * -scOuter;
            cop.pos.x -= nx * ex;
            cop.pos.z -= nz * ex;
            const vn = cop.vx * nx + cop.vz * nz;
            if (vn > 0) {
              cop.vx -= nx * vn * 1.25;
              cop.vz -= nz * vn * 1.25;
            }
          }
          cop.pos.y = copScHit.elevationY + ROAD_SURFACE_OFFSET + Math.max(0, cop.airHeight);
          cop.slopePitch = copRampRes.activeRampFloorY > 0.05 ? Math.max(copScHit.slopePitch, copRampRes.rampSlopePitch) : copScHit.slopePitch;
          cop.bankAngle = 0;
          cop.slopeTangentX = copScHit.tangent.x;
          cop.slopeTangentZ = copScHit.tangent.z;
        } else {
          cop.pos.y = cInfo.elevationY + ROAD_SURFACE_OFFSET + Math.max(0, cop.airHeight);
          const maxLat = this.track.barrierHalfWidth - 1.2;
          if (Math.abs(cInfo.lateralOffset) > maxLat) {
            const sign = Math.sign(cInfo.lateralOffset);
            const ex = Math.min(Math.abs(cInfo.lateralOffset) - maxLat, 3.5);
            const nx = cInfo.sample.right.x * sign;
            const nz = cInfo.sample.right.z * sign;
            cop.pos.x -= nx * ex;
            cop.pos.z -= nz * ex;
            const vn = cop.vx * nx + cop.vz * nz;
            if (vn > 0) {
              cop.vx -= nx * vn * 1.25;
              cop.vz -= nz * vn * 1.25;
            }
          }
          cop.slopePitch = copRampRes.activeRampFloorY > 0.05 ? Math.max(cInfo.slopePitch, copRampRes.rampSlopePitch) : cInfo.slopePitch;
          cop.bankAngle = cInfo.bankAngle;
          cop.slopeTangentX = cInfo.sample.tangent.x;
          cop.slopeTangentZ = cInfo.sample.tangent.z;
        }
        const copFwdX = -Math.sin(cop.heading);
        const copFwdZ = -Math.cos(cop.heading);
        const copRgtX = Math.cos(cop.heading);
        const copRgtZ = -Math.sin(cop.heading);
        const cFwdV = cop.vx * copFwdX + cop.vz * copFwdZ;
        const cLatV = cop.vx * copRgtX + cop.vz * copRgtZ;
        const copObs = this.resolveTrackObstacleCollisions(cop.pos, cop.airHeight, cop.heading, cFwdV, cLatV, cop.isRhino ? 1.52 : 1.26);
        if (copObs.hit) {
          cop.vx = copFwdX * copObs.forwardSpeed + copRgtX * copObs.lateralSpeed;
          cop.vz = copFwdZ * copObs.forwardSpeed + copRgtZ * copObs.lateralSpeed;
          cop.speed = Math.hypot(cop.vx, cop.vz);
        }
      } else {
        const rbInfo = this.track.getClosestTrackInfo(cop.pos.x, cop.pos.z, cop.trackIdx, cop.pos.y);
        cop.pos.y = rbInfo.elevationY + ROAD_SURFACE_OFFSET;
        cop.slopePitch = rbInfo.slopePitch;
        cop.bankAngle = rbInfo.bankAngle;
        cop.slopeTangentX = rbInfo.sample.tangent.x;
        cop.slopeTangentZ = rbInfo.sample.tangent.z;

        if (!cop.roadblockBreached && distToPlayer < 16 && Math.abs(p.forwardSpeed) * 3.6 > 85) {
          for (const other of this.cops) {
            if (other.isRoadblock && Math.abs(other.trackIdx - cop.trackIdx) <= 6) {
              other.roadblockBreached = true;
            }
          }
          this.roadblocksBreachedCount++;
          const comboOut = this.recordStyleEvent('roadblock');
          this.nitrous = Math.min(100, this.nitrous + 25);
          this.hitstopTimer = Math.max(this.hitstopTimer, 0.042);
          this.spawnShockwave(cop.pos.x, cop.pos.y, cop.pos.z, '#F59E0B', 7.2, 0.42);
          this.pushCallout(`ROADBLOCK BREACH! +$${comboOut.bountyAwarded.toLocaleString()} · +25% NOS`, 'amber');
          soundEngine.triggerBeep(true);
        }
      }

      // Cop collision against AI rivals — mass-weighted momentum exchange + visual damage
      for (let r = 0; r < this.racers.length; r++) {
        const ai = this.racers[r];
        if (ai.isPlayer || ai.knockedOut || ai.busted || ai.finished) continue;
        const aiDist = cop.pos.distanceTo(ai.pos);
        const minAiDist = cop.isRhino ? 2.85 : 2.55;
        if (aiDist < minAiDist) {
          const nx = (ai.pos.x - cop.pos.x) / Math.max(0.1, aiDist);
          const nz = (ai.pos.z - cop.pos.z) / Math.max(0.1, aiDist);
          const sep = (minAiDist - aiDist) * 0.55;
          ai.pos.x += nx * sep;
          ai.pos.z += nz * sep;
          cop.pos.x -= nx * sep;
          cop.pos.z -= nz * sep;

          if ((!cop.aiHitCooldown || cop.aiHitCooldown <= 0) && ai.copSlowdownTimer <= 0) {
            cop.aiHitCooldown = 2.4;
            cop.hitStunTimer = 0.65;
            ai.copSlowdownTimer = 0.65;
            const aiSpeedKmh = Math.abs(ai.forwardSpeed) * 3.6;
            ai.forwardSpeed *= cop.isRhino ? 0.80 : cop.isRoadblock ? 0.82 : 0.86;
            ai.heading += THREE.MathUtils.clamp((Math.random() - 0.5) * 0.14, -0.09, 0.09);
            cop.vx *= 0.55;
            cop.vz *= 0.55;

            const aFwdX = -Math.sin(ai.heading);
            const aFwdZ = -Math.cos(ai.heading);
            const aRightX = Math.cos(ai.heading);
            const aRightZ = -Math.sin(ai.heading);
            const lhx = (-nx) * aRightX + (-nz) * aRightZ;
            const lhz = (-nx) * aFwdX + (-nz) * aFwdZ;
            this.applyImpactDamage(ai, lhx, lhz, Math.max(15, aiSpeedKmh / 3.6), false);

            if (aiSpeedKmh > 175 && !cop.isRhino) {
              cop.wrecked = true;
              cop.wreckTimer = 7;
              applyCarVisualDamage(cop.visual, 0.86, 0.4, 0.6, true, true, false, false, true);
              if (distToPlayer < 135) {
                this.pushCallout(`${ai.name} WRECKED A CRUISER!`, 'cyan');
              }
            } else if (distToPlayer < 135) {
              this.pushCallout(`POLICE RAMMED ${ai.name}!`, 'cyan');
            }
            if (distToPlayer < 120) {
              for (let s = 0; s < 5; s++) {
                _v2.set((Math.random() - 0.5) * 10, 3 + Math.random() * 3.5, (Math.random() - 0.5) * 10);
                this.spawnParticle(ai.pos, _v2, '#F59E0B', 0.55, 0.35);
              }
            }
          }
        }
      }

      // Cop collision against Player — mass-weighted momentum impulse, visual damage & dramatic Takedown NOS
      const minPlDist = cop.isRhino ? 2.95 : 2.65;
      if (!cop.wrecked && distToPlayer < minPlDist && p.airHeight < 1.2) {
        const pFwdX = -Math.sin(p.heading);
        const pFwdZ = -Math.cos(p.heading);
        const pRightX = Math.cos(p.heading);
        const pRightZ = -Math.sin(p.heading);
        const pVx = pFwdX * p.forwardSpeed + pRightX * p.lateralSpeed;
        const pVz = pFwdZ * p.forwardSpeed + pRightZ * p.lateralSpeed;
        const copVx = cop.isRoadblock ? 0 : cop.vx;
        const copVz = cop.isRoadblock ? 0 : cop.vz;
        const relVx = pVx - copVx;
        const relVz = pVz - copVz;
        const relSpeedMps = Math.hypot(relVx, relVz);
        const relSpeedKmh = relSpeedMps * 3.6;

        const nosRam = this.input.nitrous && this.nitrous > 1;
        this.camShake = Math.max(this.camShake, 0.42);
        soundEngine.triggerImpact(0.88);

        for (let s = 0; s < 6; s++) {
          _v2.set((Math.random() - 0.5) * 12, 3 + Math.random() * 4, (Math.random() - 0.5) * 12);
          this.spawnParticle(cop.pos, _v2, '#F59E0B', 0.55, 0.4);
        }

        const nx = (p.pos.x - cop.pos.x) / Math.max(0.1, distToPlayer);
        const nz = (p.pos.z - cop.pos.z) / Math.max(0.1, distToPlayer);
        const sep = (minPlDist - distToPlayer) * 0.58;
        p.pos.x += nx * sep;
        p.pos.z += nz * sep;
        cop.pos.x -= nx * sep;
        cop.pos.z -= nz * sep;

        // Apply visual deformation on player chassis toward impact side (Ram Bar absorbs nose hits)
        const localHitX = (-nx) * pRightX + (-nz) * pRightZ;
        const localHitZ = (-nx) * pFwdX + (-nz) * pFwdZ;
        const hasRamBar = Boolean(this.patrolsEnabled && p.visual.ramBarGroup?.visible);
        const ramNoseHit = hasRamBar && localHitZ > 0.22;
        const effectiveImpactMps = ramNoseHit ? relSpeedMps * (1 - RAM_BAR_FRONT_DAMAGE_ABSORB) : relSpeedMps;
        this.applyImpactDamage(p, localHitX, localHitZ, effectiveImpactMps, false);

        // Mass-weighted impulse along collision normal
        const playerMass = ramNoseHit ? 1950 : 1480;
        const copMass = cop.massKg;
        const vn = relVx * nx + relVz * nz;
        if (vn < 0) {
          const j = (-(1 + 0.35) * vn) / (1 / playerMass + 1 / copMass);
          const pNextVx = pVx + (j / playerMass) * nx;
          const pNextVz = pVz + (j / playerMass) * nz;
          p.forwardSpeed = pNextVx * pFwdX + pNextVz * pFwdZ;
          p.lateralSpeed = pNextVx * pRightX + pNextVz * pRightZ;
          cop.vx -= (j / copMass) * nx;
          cop.vz -= (j / copMass) * nz;
          cop.speed = Math.hypot(cop.vx, cop.vz);
        }
        cop.hitStunTimer = ramNoseHit ? 0.92 : 0.56;

        const baseTakedown = cop.isRhino ? 112 : 70;
        const takedownThreshold = ramNoseHit ? baseTakedown * RAM_BAR_TAKEDOWN_MULT : baseTakedown;
        const nosTakedownSpeed = cop.isRhino ? 64 : 46;
        if (
          relSpeedKmh > takedownThreshold ||
          (nosRam && relSpeedKmh > nosTakedownSpeed) ||
          (cop.isRoadblock && Math.abs(p.forwardSpeed) * 3.6 > (ramNoseHit ? 84 : 112))
        ) {
          cop.wrecked = true;
          cop.wreckTimer = 7;
          applyCarVisualDamage(cop.visual, 0.9, 0.5, 0.65, true, true, false, false, true);
          this.copsTakedowns++;
          this.jammerCharge = Math.min(100, this.jammerCharge + 25);
          const baseReward = cop.isRhino ? 4500 : cop.isRoadblock ? 3000 : 2500;
          const comboOut = this.recordStyleEvent('takedown', baseReward);
          this.nitrous = Math.min(100, this.nitrous + 25);
          for (let d = 0; d < 3; d++) {
            _v1.set(cop.pos.x, cop.pos.y + 0.65, cop.pos.z);
            _v2.set((Math.random() - 0.5) * 11, 5 + Math.random() * 4, (Math.random() - 0.5) * 11);
            this.spawnDebris(_v1, _v2, 0.75, 0.16, 0.65, cop.isRhino ? '#334155' : '#0F172A');
          }
          this.triggerDramaticCam(cop.pos, 'takedown');
          this.hitstopTimer = Math.max(this.hitstopTimer, 0.045);
          this.spawnShockwave(cop.pos.x, cop.pos.y, cop.pos.z, '#F59E0B', cop.isRhino ? 8.2 : 6.8, 0.44);
          this.pushCallout(
            `${ramNoseHit ? 'RAM BAR ' : ''}${cop.isRhino ? 'RHINO' : 'COP'} TAKEDOWN! +$${comboOut.bountyAwarded.toLocaleString()} · +25% NOS`,
            'amber',
          );
          p.forwardSpeed *= cop.isRhino
            ? (ramNoseHit ? 0.80 : 0.68)
            : cop.isRoadblock
              ? (ramNoseHit ? 0.89 : 0.74)
              : (ramNoseHit ? RAM_BAR_SPEED_RETENTION : 0.88);
        } else {
          p.pos.x += nx * 0.72;
          p.pos.z += nz * 0.72;
          cop.pos.x -= nx * 0.85;
          cop.pos.z -= nz * 0.85;
          cop.vx *= 0.56;
          cop.vz *= 0.56;
          cop.speed = Math.hypot(cop.vx, cop.vz);
          p.forwardSpeed *= cop.isRhino ? 0.72 : cop.isRoadblock ? 0.70 : 0.90;
        }
      }

      if (!cop.isRoadblock && !cop.wrecked) {
        const postScHit = this.track.queryShortcut(cop.pos.x, cop.pos.z);
        const postInSc = Boolean(
          postScHit &&
            Math.abs(postScHit.lateral) <= postScHit.shortcut.halfWidth - 0.3 &&
            postScHit.frac >= postScHit.shortcut.innerStartFrac &&
            postScHit.frac <= postScHit.shortcut.innerEndFrac,
        );
        if (postInSc && postScHit) {
          const maxCopScLat = postScHit.shortcut.halfWidth - 1.15;
          if (Math.abs(postScHit.lateral) > maxCopScLat) {
            const sign = Math.sign(postScHit.lateral);
            const ex = Math.min(Math.abs(postScHit.lateral) - maxCopScLat, 3.5);
            cop.pos.x -= -postScHit.tangent.z * sign * ex;
            cop.pos.z -= postScHit.tangent.x * sign * ex;
          }
          cop.pos.y = postScHit.elevationY + ROAD_SURFACE_OFFSET;
        } else {
          const postCopInfo = this.track.getClosestTrackInfo(cop.pos.x, cop.pos.z, cop.trackIdx, cop.pos.y);
          cop.pos.y = postCopInfo.elevationY + ROAD_SURFACE_OFFSET;
          const maxCopLat = this.track.barrierHalfWidth - 1.2;
          if (Math.abs(postCopInfo.lateralOffset) > maxCopLat) {
            const sign = Math.sign(postCopInfo.lateralOffset);
            const ex = Math.min(Math.abs(postCopInfo.lateralOffset) - maxCopLat, 3.5);
            cop.pos.x -= postCopInfo.sample.right.x * sign * ex;
            cop.pos.z -= postCopInfo.sample.right.z * sign * ex;
          }
        }
      }
    }

    // Honest Line-of-Sight check: tunnel occlusion, Safe House paint-swap bays, EMP cloak, shortcuts & Heat 4+ chopper
    this.chopperSweepClock = (this.chopperSweepClock + rawDt) % CHOPPER_SWEEP_PERIOD_SEC;
    const inTunnel = this.isPlayerInTunnel();
    const inPlayerShortcut = p.activeShortcutId !== null;
    const empCloakActive = this.jammerCloakTimer > 0;
    const chopperBlinded = this.chopperJammedTimer > 0;
    let activeCooldownBayIdx = -1;
    for (let zi = 0; zi < this.track.cooldownZones.length; zi++) {
      const z = this.track.cooldownZones[zi];
      if (p.pos.distanceToSquared(z.position) < z.radius * z.radius) {
        activeCooldownBayIdx = zi;
        break;
      }
    }
    this.inCooldownZone = activeCooldownBayIdx >= 0;

    if (this.inCooldownZone && (this.baySwapCooldowns[activeCooldownBayIdx] ?? 0) <= 0) {
      this.baySwapCooldowns[activeCooldownBayIdx] = 12;
      repairDamageGradually(p.damageState, 5.0, 'service_bay');
      this.spikedTimer = 0;
      this.bustProgress = 0;
      this.evadeProgress = Math.min(100, this.evadeProgress + 30);
      this.losBrokenTimer = Math.max(this.losBrokenTimer, POLICE_LOS_BREAK_GRACE_SEC);
      soundEngine.triggerPickupChime('repair');
      for (let k = 0; k < 12; k++) {
        _v2.set((Math.random() - 0.5) * 10, 2.5 + Math.random() * 4.0, (Math.random() - 0.5) * 10);
        this.spawnParticle(p.pos, _v2, k % 2 === 0 ? '#10B981' : '#34D399', 0.62, 0.48);
      }
      this.pushCallout('SAFE HOUSE SWAP! +30% EVADE · FULL REPAIR', 'emerald');
    }

    const effectiveLos =
      inTunnel || this.inCooldownZone || empCloakActive
        ? Math.min(24, heatSpec.losRangeM * 0.30)
        : inPlayerShortcut
          ? Math.min(54, heatSpec.losRangeM * 0.46)
          : heatSpec.losRangeM;
    const heliSweepWindowActive = this.chopperSweepClock <= CHOPPER_SWEEP_LOCK_WINDOW_SEC;
    const heliLock =
      heatSpec.helicopterLocked &&
      !chopperBlinded &&
      heliSweepWindowActive &&
      !inTunnel &&
      !this.inCooldownZone &&
      !inPlayerShortcut &&
      closestCopDistToPlayer < 165;
    const hasVisual = closestCopDistToPlayer <= effectiveLos || heliLock;
    this.policeLosActive = hasVisual;

    if (!hasVisual) {
      this.losBrokenTimer += rawDt;
      if (this.losBrokenTimer >= POLICE_LOS_BREAK_GRACE_SEC && this.pursuitState !== 'cooldown') {
        this.pursuitState = 'cooldown';
        this.pushCallout(
          inTunnel
            ? 'TUNNEL COVER — LOS BROKEN! EVADING FASTER'
            : empCloakActive
              ? 'EMP RADAR CLOAK — EVADING!'
              : 'COOLDOWN — HEAD FOR GREEN SAFE HOUSE OR TUNNEL',
          'emerald',
        );
        this.pushRadio('Dispatch: Lost visual on suspect. Sweeping perimeter.');
      }
      if (this.pursuitState === 'cooldown') {
        const evadeRate = this.inCooldownZone
          ? POLICE_COOLDOWN_BAY_EVADE_RATE
          : inTunnel
            ? POLICE_COOLDOWN_EVADE_BASE_RATE * 1.65
            : POLICE_COOLDOWN_EVADE_BASE_RATE;
        this.evadeProgress = Math.min(100, this.evadeProgress + rawDt * evadeRate);
        this.bustProgress = Math.max(0, this.bustProgress - rawDt * 48);

        if (this.evadeProgress >= 100) {
          const evadeBonus = 3500 * this.heatLevel;
          this.sessionBounty += evadeBonus;
          this.pushCallout(`PURSUIT EVADED! +$${evadeBonus.toLocaleString()} BOUNTY`, 'emerald');
          if (this.raceParams.mode === 'pursuit') {
            this.pursuitState = 'evaded';
            this.completeRace(false);
          } else {
            this.pursuitState = 'none';
            this.evadeProgress = 0;
            this.losBrokenTimer = 0;
            this.heatLevel = 1;
            this.cops.forEach((c) => {
              this.scene.remove(c.visual.root);
              c.visual.dispose();
            });
            this.cops = [];
          }
        }
      }
    } else {
      this.losBrokenTimer = 0;
      if (this.pursuitState === 'cooldown') {
        this.pursuitState = 'pursuit';
        this.pushCallout(heliLock ? 'CHOPPER 2 RE-ACQUIRED HEAT SIGNATURE!' : 'UNITS RE-ACQUIRED VISUAL!', 'red');
      }
      this.evadeProgress = Math.max(0, this.evadeProgress - rawDt * 12);

      const playerSpeedKmh = Math.abs(p.forwardSpeed) * 3.6;
      if (closestCopDistToPlayer < 11.0 && playerSpeedKmh < pursuitRules.bustThresholdKmh) {
        let copsNearby = 0;
        for (let ci = 0; ci < this.cops.length; ci++) {
          if (!this.cops[ci].wrecked && this.cops[ci].pos.distanceToSquared(p.pos) < 14.5 * 14.5) {
            copsNearby++;
          }
        }
        const bustRate =
          ((this.spikedTimer > 0 ? 36 : 26) + (copsNearby >= 2 ? 14 : 0)) * pursuitRules.bustRateMult;
        this.bustProgress = Math.min(100, this.bustProgress + rawDt * bustRate);
        if (this.bustProgress >= 100) {
          this.pursuitState = 'busted';
          this.completeRace(true);
        }
      } else {
        this.bustProgress = Math.max(0, this.bustProgress - rawDt * 28);
      }
    }

    // Keep active rivals fighting through RPD interference instead of eliminating opponents for free mid-race
    if (this.cops.length > 0) {
      for (let r = 0; r < this.racers.length; r++) {
        const rc = this.racers[r];
        if (rc.isPlayer || rc.finished || rc.knockedOut || rc.busted) continue;
        rc.bustProgress = Math.max(0, rc.bustProgress - rawDt * 40);
      }
    }
  }

  private buildMissionChecklist(wonMainCondition: boolean): MissionChecklistItem[] {
    const m = this.raceParams?.mission;
    if (!m || !this.player) return [];
    const items: MissionChecklistItem[] = [];

    if (m.type === 'pursuit_milestone' || m.type === 'interceptor') {
      items.push({
        label: 'Session Bounty',
        current: `$${this.sessionBounty.toLocaleString()} / $${(m.targetBounty ?? 0).toLocaleString()}`,
        done: this.sessionBounty >= (m.targetBounty ?? 0),
      });
      if ((m.targetTakedowns ?? 0) > 0) {
        items.push({
          label: 'Cop Takedowns',
          current: `${this.copsTakedowns} / ${m.targetTakedowns}`,
          done: this.copsTakedowns >= (m.targetTakedowns ?? 0),
        });
      }
      items.push({
        label: `Reach Heat ${m.minHeat ?? 1}+`,
        current: `Heat ${this.highestHeat} / ${m.minHeat ?? 1}`,
        done: this.highestHeat >= (m.minHeat ?? 1),
      });
      items.push({
        label: 'Evade RPD',
        current: this.pursuitState === 'evaded' ? 'EVADED' : `${Math.round(this.evadeProgress)}%`,
        done: this.pursuitState === 'evaded',
      });
      return items;
    }

    if (m.type === 'tollbooth') {
      items.push({
        label: 'Clear All Gates Before 0.0s',
        current: `${this.tollboothCheckpoint} / ${this.tollboothTotal}`,
        done: this.tollboothCheckpoint >= this.tollboothTotal,
      });
    } else if (m.type === 'drift_showdown') {
      const targetPts = m.targetDriftScore ?? this.driftChain.targetScore;
      items.push({
        label: `Bank ${targetPts.toLocaleString()}+ Drift Pts`,
        current: `${this.driftChain.bankedScore.toLocaleString()} / ${targetPts.toLocaleString()}`,
        done: this.driftChain.bankedScore >= targetPts,
      });
    } else if (m.type === 'speedtrap') {
      items.push({
        label: 'Lead Total Radar Score',
        current: `${this.player.speedTrapTotalKmh} km/h`,
        done: wonMainCondition,
      });
      if ((m.targetSpeedtrapKmh ?? 0) > 0) {
        items.push({
          label: `Hit ${m.targetSpeedtrapKmh} km/h Target`,
          current: `${this.player.speedTrapTotalKmh} / ${m.targetSpeedtrapKmh}`,
          done: this.player.speedTrapTotalKmh >= (m.targetSpeedtrapKmh ?? 0),
        });
      }
    } else {
      items.push({
        label: m.type === 'knockout' ? 'Survive & Finish P1' : 'Finish 1st Place',
        current: wonMainCondition ? 'P1' : 'IN RACE',
        done: wonMainCondition,
      });
    }

    if ((m.targetShortcuts ?? 0) > 0) {
      items.push({
        label: 'Shortcuts Taken',
        current: `${this.shortcutsTaken} / ${m.targetShortcuts}`,
        done: this.shortcutsTaken >= (m.targetShortcuts ?? 0),
      });
    }
    if ((m.targetDriftSec ?? 0) > 0) {
      items.push({
        label: 'Total Drift Time',
        current: `${this.driftTimeTotalSec.toFixed(1)}s / ${m.targetDriftSec}s`,
        done: this.driftTimeTotalSec >= (m.targetDriftSec ?? 0),
      });
    }
    if ((m.targetNearMisses ?? 0) > 0) {
      items.push({
        label: 'Traffic Near Misses',
        current: `${this.nearMissCount} / ${m.targetNearMisses}`,
        done: this.nearMissCount >= (m.targetNearMisses ?? 0),
      });
    }
    if ((m.targetAirtimeSec ?? 0) > 0) {
      items.push({
        label: 'Ramp Air Time',
        current: `${this.airTimeTotalSec.toFixed(1)}s / ${m.targetAirtimeSec}s`,
        done: this.airTimeTotalSec >= (m.targetAirtimeSec ?? 0),
      });
    }
    if ((m.targetSmashables ?? 0) > 0) {
      items.push({
        label: 'Smash Barrels / Props',
        current: `${this.smashablesHit} / ${m.targetSmashables}`,
        done: this.smashablesHit >= (m.targetSmashables ?? 0),
      });
    }
    if ((m.maxDamagePercent ?? 0) > 0) {
      const dmgPct = Math.round(
        Math.min(100, (this.player.frontDamage * 0.45 + this.player.rearDamage * 0.3 + this.player.sideDamage * 0.25) * 100),
      );
      items.push({
        label: `Clean Chassis <= ${m.maxDamagePercent}%`,
        current: `${dmgPct}% / ${m.maxDamagePercent}%`,
        done: dmgPct <= (m.maxDamagePercent ?? 100),
      });
    }

    return items;
  }

  private isMissionCompleted(wonMainCondition: boolean): boolean {
    const m = this.raceParams?.mission;
    if (!m || !this.player) return wonMainCondition;
    const list = this.buildMissionChecklist(wonMainCondition);
    return list.length > 0 && list.every((item) => item.done);
  }

  private getMissionFailReason(
    wonMainCondition: boolean,
    busted: boolean,
    knockedOut: boolean,
    tollboothExpired: boolean,
    pos: number,
  ): string | undefined {
    if (busted) return 'Busted by Rockport PD — stay above 25 km/h or smash Pursuit Breakers to escape.';
    if (knockedOut) return 'Eliminated in last place on lap rollover — avoid trailing the pack.';
    if (tollboothExpired) return `Clock hit 0.0s with ${this.tollboothTotal - this.tollboothCheckpoint} gate(s) remaining.`;
    const m = this.raceParams?.mission;
    if (this.raceParams?.mode === 'drift' && !wonMainCondition) {
      return `Banked ${this.driftChain.bankedScore.toLocaleString()} / ${this.driftChain.targetScore.toLocaleString()} Drift Pts before 0.0s — straighten cleanly to lock open chains.`;
    }
    if (!m) {
      return !wonMainCondition ? `Finished P${pos} — win P1 to claim victory.` : undefined;
    }
    const list = this.buildMissionChecklist(wonMainCondition);
    const failed = list.find((item) => !item.done);
    if (!failed) return undefined;
    return `Missed requirement: ${failed.label} (${failed.current}).`;
  }

  private completeRace(busted: boolean, knockedOut = false, tollboothExpired = false) {
    if (!this.raceParams || !this.player || this.outroActive) return;
    soundEngine.stopRaceLoops();
    musicEngine.stop();

    const isSpeedtrap = this.raceParams.mode === 'speedtrap';
    const isDrift = this.raceParams.mode === 'drift';
    const activeList = this.racers.filter((r) => !r.knockedOut);
    const sorted = [...activeList].sort((a, b) => {
      if (a.busted !== b.busted) return a.busted ? 1 : -1;
      if (isSpeedtrap && b.speedTrapTotalKmh !== a.speedTrapTotalKmh) {
        return b.speedTrapTotalKmh - a.speedTrapTotalKmh;
      }
      return b.totalProgress - a.totalProgress;
    });
    const pos = knockedOut ? activeList.length + 1 : Math.max(1, sorted.findIndex((r) => r.isPlayer) + 1);
    const isPursuit = this.raceParams.mode === 'pursuit';
    const isFreeroam = this.raceParams.mode === 'freeroam';
    const isTollbooth = this.raceParams.mode === 'tollbooth';

    const mainConditionMet =
      !busted &&
      !knockedOut &&
      !tollboothExpired &&
      (isPursuit
        ? this.pursuitState === 'evaded'
        : isFreeroam
          ? true
          : isTollbooth
            ? this.tollboothCheckpoint >= this.tollboothTotal
            : isDrift
              ? this.driftChain.bankedScore >= this.driftChain.targetScore
              : pos === 1);

    const mission = this.raceParams.mission;
    const missionCompleted = mission ? !busted && !knockedOut && !tollboothExpired && this.isMissionCompleted(mainConditionMet) : undefined;
    const won = mission ? Boolean(missionCompleted) : mainConditionMet;
    const missionFailReason = won ? undefined : this.getMissionFailReason(mainConditionMet, busted, knockedOut, tollboothExpired, pos);

    const raceDiff = this.getRaceDifficulty();
    const rewardBreakdown = computeRaceRewards({
      mode: this.raceParams.mode,
      difficulty: raceDiff,
      won,
      busted,
      knockedOut,
      tollboothExpired,
      position: pos,
      carTier: this.raceParams.playerSpec.tier,
      carPrice: this.raceParams.playerSpec.price,
      sessionBounty: this.sessionBounty,
      highestHeat: this.highestHeat,
      copsTakedowns: this.copsTakedowns,
      roadblocksBreached: this.roadblocksBreachedCount,
      tollboothCheckpoint: this.tollboothCheckpoint,
      tollboothTimeLeftMs: this.tollboothTimeLeftMs,
      driftBankedScore: isDrift ? this.driftChain.bankedScore : undefined,
      driftTargetScore: isDrift ? this.driftChain.targetScore : undefined,
      driftRank: isDrift ? this.driftChain.rank : undefined,
      driftImpactsShredded: isDrift ? this.driftChain.impactsShredded : undefined,
      rivalCashReward: this.raceParams.rival?.cashReward,
      rivalBountyReward: this.raceParams.rival?.bountyReward,
      missionCompleted: Boolean(mission && missionCompleted),
      missionCashReward: mission?.cashReward,
      missionBountyReward: mission?.bountyReward,
    });
    const cashEarned = rewardBreakdown.cashEarned;
    const bountyEarned = rewardBreakdown.bountyEarned;

    const rivalDefeated = won && this.raceParams.mode === 'blacklist' ? this.raceParams.rival : undefined;
    const bossCarAwarded = rivalDefeated
      ? CARS.find((c) => c.id === rivalDefeated.bossCarId)
      : undefined;

    if (busted && this.cops.filter((c) => !c.wrecked).length < 2) {
      this.spawnPoliceCruiser(this.player.trackIdx + 3, 2.8, false, false);
      this.spawnPoliceCruiser(this.player.trackIdx - 3, -2.8, false, false);
    }

    // Record race telemetry & update persistent adaptive AI skill (target margin = 3.0s)
    const isAiRaceMode =
      this.raceParams.mode === 'circuit' ||
      this.raceParams.mode === 'sprint' ||
      this.raceParams.mode === 'knockout' ||
      this.raceParams.mode === 'blacklist';
    if (isAiRaceMode && !busted && !knockedOut && !tollboothExpired && this.track) {
      const aiOpponents = this.racers.filter((r) => !r.isPlayer && !r.knockedOut);
      if (aiOpponents.length > 0) {
        const bestAi = [...aiOpponents].sort((a, b) => {
          if (a.finished !== b.finished) return a.finished ? -1 : 1;
          if (a.finished && b.finished) return a.finishTimeMs - b.finishTimeMs;
          return b.totalProgress - a.totalProgress;
        })[0];
        let winMarginSec = 0;
        if (bestAi.finished && bestAi.finishTimeMs > 0) {
          winMarginSec = (bestAi.finishTimeMs - this.raceElapsedMs) / 1000;
        } else {
          const gapMeters = (this.player.totalProgress - bestAi.totalProgress) * this.track.totalLength;
          const refSpeedMs = Math.max(25, Math.abs(bestAi.forwardSpeed) || 55);
          winMarginSec = Math.max(-45, Math.min(45, gapMeters / refSpeedMs));
        }
        const allAiLapTimes = aiOpponents.flatMap((r) => r.lapTimesMs);
        const totalMistakes = aiOpponents.reduce((sum, r) => sum + (r.brain?.mistakeCount ?? 0), 0);
        this.adaptiveAiState = recordRaceAndAdjustAdaptiveSkill(
          raceDiff,
          winMarginSec,
          allAiLapTimes,
          totalMistakes,
        );
      }
    }

    const result: RaceResult = {
      mode: this.raceParams.mode,
      trackId: this.raceParams.trackId,
      environment: this.activeEnvironment,
      won,
      busted,
      knockedOut,
      tollboothExpired,
      position: pos,
      totalRacers: this.racers.length,
      totalTimeMs: Math.round(this.raceElapsedMs),
      bestLapMs: Math.round(this.bestLapMs || this.raceElapsedMs),
      cashEarned,
      bountyEarned,
      copsTakedowns: this.copsTakedowns,
      highestHeat: this.highestHeat,
      difficultyUsed: raceDiff,
      difficultyBonusCash: rewardBreakdown.difficultyBonusCash,
      heatBonusCash: rewardBreakdown.heatBonusCash,
      prestigeBonusCash: rewardBreakdown.prestigeBonusCash,
      roadblocksBreached: this.roadblocksBreachedCount,
      shortcutsTaken: this.shortcutsTaken,
      driftTimeTotalSec: Number(this.driftTimeTotalSec.toFixed(1)),
      driftBankedScore: isDrift ? this.driftChain.bankedScore : undefined,
      driftTargetScore: isDrift ? this.driftChain.targetScore : undefined,
      driftRank: isDrift ? this.driftChain.rank : undefined,
      driftImpactsShredded: isDrift ? this.driftChain.impactsShredded : undefined,
      driftCleanBonusCash: isDrift ? rewardBreakdown.driftCleanBonusCash : undefined,
      airTimeTotalSec: Number(this.airTimeTotalSec.toFixed(1)),
      smashablesHit: this.smashablesHit,
      nearMissCount: this.nearMissCount,
      speedTrapTotalKmh: this.player.speedTrapTotalKmh,
      missionId: mission?.id,
      missionTitle: mission?.title,
      missionCompleted,
      missionFailReason,
      rivalDefeated,
      bossCarAwarded,
    };

    // Persist offline Ghost replay & track personal best on valid non-busted completions
    if (
      !this.ghostSavedThisRun &&
      !busted &&
      !knockedOut &&
      !tollboothExpired &&
      this.raceParams.mode !== 'freeroam' &&
      this.raceParams.mode !== 'pursuit'
    ) {
      this.ghostSavedThisRun = true;
      const saved = saveBestGhostIfFaster(
        this.raceParams.trackId,
        this.raceParams.mode,
        this.raceParams.playerSpec.id,
        this.raceParams.playerSpec.name,
        'You',
        result.totalTimeMs,
        result.bestLapMs,
        this.ghostRecorder.frames,
        this.raceParams.playerConfig,
      );
      if (saved.isNewRecord && saved.data) {
        this.bestGhostForCurrentTrack = saved.data;
        this.callbacks.onGhostSaved?.(true, saved.data);
      } else {
        this.callbacks.onGhostSaved?.(false, saved.data);
      }
    }

    // Enter slow-motion 3D outro cinematic instead of freezing canvas
    this.outroActive = true;
    this.outroTimer = 0;
    this.outroOutcome = busted ? 'busted' : won ? 'win' : 'loss';
    this.resetInput();
    soundEngine.triggerFinishFanfare(won);
    this.emitTelemetry(this.getTotalLaps(), true);
    this.callbacks.onRaceComplete(result);
  }

  private updateCamera(rawDt: number, alpha = 1) {
    if (!this.player) return;
    const p = this.player;
    const carX = THREE.MathUtils.lerp(p.prevPos.x, p.pos.x, alpha);
    const carY = THREE.MathUtils.lerp(p.prevPos.y, p.pos.y, alpha);
    const carZ = THREE.MathUtils.lerp(p.prevPos.z, p.pos.z, alpha);
    const carHead = lerpAngle(p.prevHeading, p.heading, alpha);
    const carSlope = THREE.MathUtils.lerp(p.prevSlopePitch, p.slopePitch, alpha);
    const carAirHeight = THREE.MathUtils.lerp(p.prevAirHeight, p.airHeight, alpha);

    const fwdX = -Math.sin(carHead);
    const fwdZ = -Math.cos(carHead);

    let camDiff = carHead - this.camHeading;
    while (camDiff > Math.PI) camDiff -= Math.PI * 2;
    while (camDiff < -Math.PI) camDiff += Math.PI * 2;
    this.camHeading += camDiff * (1 - Math.exp(-13.8 * rawDt));

    const targetLookYaw =
      this.lookBack || (this.lookLeft && this.lookRight)
        ? Math.PI
        : this.lookLeft
          ? Math.PI * 0.54
          : this.lookRight
            ? -Math.PI * 0.54
            : 0;
    this.lookYawOffset = THREE.MathUtils.damp(this.lookYawOffset, targetLookYaw, 14, rawDt);
    const absLook = Math.abs(this.lookYawOffset);
    const lookingBehind = absLook > 1.85;

    const nosBoost = (this.input.nitrous && this.nitrous > 1 && this.input.throttle) || this.driftBoostTimer > 0;
    const speedRatio = Math.min(1, Math.abs(p.forwardSpeed) / 90);
    const swingFade = Math.max(0, 1 - absLook / 1.2);
    const rawDriftSwing = THREE.MathUtils.clamp(p.lateralSpeed * 0.095, -1.05, 1.05) * swingFade;
    this.camDriftSwing = THREE.MathUtils.damp(this.camDriftSwing, rawDriftSwing, 8.5, rawDt);

    // Smooth corner-anticipation camera yaw look-into-apex at racing speed
    let rawCornerApexShift = 0;
    if (this.track && absLook < 0.25 && Math.abs(p.forwardSpeed) > 16) {
      const nSamples = this.track.samples.length;
      const aheadS = this.track.samples[(p.trackIdx + 9) % nSamples];
      const aheadHead = Math.atan2(-aheadS.tangent.x, -aheadS.tangent.z);
      let dH = aheadHead - carHead;
      while (dH > Math.PI) dH -= Math.PI * 2;
      while (dH < -Math.PI) dH += Math.PI * 2;
      rawCornerApexShift = THREE.MathUtils.clamp(dH * 0.16 * speedRatio, -0.12, 0.12);
    }
    this.camApexShift = THREE.MathUtils.damp(this.camApexShift, rawCornerApexShift, 7.5, rawDt);

    const camSpec = CAMERA_MODE_SPECS[this.cameraMode];
    const slopeLookOffset = Math.sin(carSlope) * 11;
    if (camSpec.isFirstPerson) {
      const viewHeading = carHead + this.lookYawOffset + this.camApexShift * 0.45;
      const vFwdX = -Math.sin(viewHeading);
      const vFwdZ = -Math.cos(viewHeading);
      const mountAhead = lookingBehind ? -0.35 : camSpec.mountAhead;
      const mountY = lookingBehind ? 1.65 : camSpec.mountY;
      const lookY = lookingBehind ? 1.05 : camSpec.lookY;
      _v1.set(carX + fwdX * mountAhead, carY + mountY, carZ + fwdZ * mountAhead);
      _v2.set(
        carX + vFwdX * camSpec.lookAhead,
        carY + lookY + (lookingBehind ? -slopeLookOffset : slopeLookOffset * swingFade),
        carZ + vFwdZ * camSpec.lookAhead,
      );
    } else {
      const orbitHeading = this.camHeading + this.lookYawOffset;
      const orbFwdX = -Math.sin(orbitHeading);
      const orbFwdZ = -Math.cos(orbitHeading);
      const orbRightX = Math.cos(orbitHeading);
      const orbRightZ = -Math.sin(orbitHeading);
      const lookHeading = orbitHeading + this.camApexShift;
      const lkFwdX = -Math.sin(lookHeading);
      const lkFwdZ = -Math.cos(lookHeading);
      const airDistPull = Math.min(2.2, Math.max(0, carAirHeight) * 0.25);
      const targetDist =
        (absLook > 0.25
          ? Math.max(7.2, camSpec.baseDist * 0.92)
          : camSpec.baseDist + speedRatio * camSpec.speedDistAdd) + airDistPull;
      const targetHeight = camSpec.baseHeight + Math.min(0.85, Math.max(0, carAirHeight) * 0.14);
      this.camDistSmooth = THREE.MathUtils.damp(this.camDistSmooth, targetDist, 9.5, rawDt);
      this.camHeightSmooth = THREE.MathUtils.damp(this.camHeightSmooth, targetHeight, 10.5, rawDt);
      const lookAheadDist = THREE.MathUtils.lerp(camSpec.lookAhead, 15, Math.min(1, absLook / 1.5));
      _v1.set(
        carX - orbFwdX * this.camDistSmooth + orbRightX * this.camDriftSwing,
        carY + this.camHeightSmooth,
        carZ - orbFwdZ * this.camDistSmooth + orbRightZ * this.camDriftSwing,
      );
      _v2.set(
        carX + lkFwdX * lookAheadDist,
        carY + camSpec.lookY + (lookingBehind ? -slopeLookOffset : slopeLookOffset * swingFade),
        carZ + lkFwdZ * lookAheadDist,
      );
    }

    // Keep forward escape route unobstructed during takedown / crash slow-mo (never snap camera backward onto wrecked cops)
    const dramaActive = this.takedownCamTimer > 0 && !this.outroActive && absLook < 0.25;
    const dramaProgress = dramaActive ? 1 - this.takedownCamTimer / Math.max(0.1, this.takedownCamDuration) : 0;
    const dramaEnvelope = dramaActive ? Math.sin(dramaProgress * Math.PI) : 0;

    // Anchor X/Z directly and track Y crisply without sluggish double-damping over crests/jumps
    const posYLambda = camSpec.isFirstPerson ? 32 : 26;
    this.camPos.x = _v1.x;
    this.camPos.y = THREE.MathUtils.damp(this.camPos.y, _v1.y, posYLambda, rawDt);
    this.camPos.z = _v1.z;

    if (!camSpec.isFirstPerson && this.track) {
      const camTrackElev = this.track.getClosestTrackInfo(this.camPos.x, this.camPos.z, p.trackIdx, carY).elevationY;
      this.camPos.y = Math.max(this.camPos.y, camTrackElev + 0.95);
    }

    this.camLook.x = _v2.x;
    this.camLook.y = THREE.MathUtils.damp(this.camLook.y, _v2.y, 22, rawDt);
    this.camLook.z = _v2.z;

    // Smooth low-frequency damped impact sway (zero high-frequency Math.random() screen jitter)
    this.camShake = THREE.MathUtils.damp(this.camShake, 0, 11, rawDt);
    const tShake = performance.now() * 0.001;
    const shakeAmp = this.camShake * 0.14;
    const sx = shakeAmp > 0.0005 ? Math.sin(tShake * 20) * shakeAmp : 0;
    const sy = shakeAmp > 0.0005 ? Math.cos(tShake * 15) * shakeAmp * 0.7 : 0;

    this.camera.position.set(this.camPos.x + sx, this.camPos.y + sy, this.camPos.z);
    this.camera.lookAt(this.camLook);
    if (this.skyDomeMesh) {
      this.skyDomeMesh.position.set(this.camera.position.x, 0, this.camera.position.z);
    }
    const targetCamRoll =
      absLook < 0.25
        ? THREE.MathUtils.clamp(-this.steerInputSmooth * speedRatio * 0.011 - p.lateralSpeed * 0.0015, -0.018, 0.018)
        : 0;
    this.camRollTilt = THREE.MathUtils.damp(this.camRollTilt, targetCamRoll, 13, rawDt);
    const dramaRoll = dramaEnvelope * (this.takedownCamMode === 'takedown' ? 0.028 : -0.032);
    this.camera.rotation.z += this.camRollTilt + dramaRoll;

    const airFovLift = Math.min(5.5, Math.max(0, carAirHeight) * 0.75);
    const slingshotFov = this.slingshotState.boostTimer > 0 ? 5.2 : 0;
    const upshiftFov = this.upshiftKickTimer > 0 ? (this.upshiftKickTimer / 0.18) * 0.35 : 0;
    const targetFov =
      camSpec.baseFov +
      speedRatio * 15 +
      (nosBoost ? 11.0 : 0) +
      slingshotFov +
      upshiftFov +
      (this.isSpeedbreaker ? -3.5 : 0) -
      dramaEnvelope * 4.0 +
      airFovLift;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 7, rawDt);
      this.camera.updateProjectionMatrix();
    }
  }

  private updateSpeedStreaks(dt: number, nosActive: boolean) {
    if (!this.player) return;
    const p = this.player;
    const speedKmh = Math.abs(p.forwardSpeed) * 3.6;
    const shouldEmit = speedKmh > 130 || nosActive;

    if (shouldEmit) {
      this.streakSpawnAccum += dt * (nosActive ? 92 : (speedKmh - 115) * 0.25);
      const fwdX = -Math.sin(p.heading);
      const fwdZ = -Math.cos(p.heading);
      const rightX = Math.cos(p.heading);
      const rightZ = -Math.sin(p.heading);

      while (this.streakSpawnAccum >= 1) {
        this.streakSpawnAccum -= 1;
        for (let i = 0; i < this.speedStreakCount; i++) {
          const st = this.speedStreaks[i];
          if (!st.active) {
            const side = (Math.random() > 0.5 ? 1 : -1) * (2.6 + Math.random() * 4.4);
            const ahead = 14 + Math.random() * 20;
            const height = 0.55 + Math.random() * 2.2;
            st.active = true;
            st.pos.set(
              p.pos.x + fwdX * ahead + rightX * side,
              p.pos.y + height,
              p.pos.z + fwdZ * ahead + rightZ * side,
            );
            st.heading = p.heading;
            st.age = 0;
            st.maxAge = nosActive ? 0.19 : 0.26;
            this.speedStreakMesh.setColorAt(i, _color.set(nosActive ? '#38BDF8' : '#FEF3C7'));
            if (this.speedStreakMesh.instanceColor) this.speedStreakMesh.instanceColor.needsUpdate = true;
            break;
          }
        }
      }
    } else {
      this.streakSpawnAccum = 0;
    }

    let dirty = false;
    let colorDirty = false;
    const modeChanged = this.lastStreakNosColor !== nosActive;
    if (modeChanged) {
      this.lastStreakNosColor = nosActive;
      _color.set(nosActive ? '#38BDF8' : '#FEF3C7');
    }
    for (let i = 0; i < this.speedStreakCount; i++) {
      const st = this.speedStreaks[i];
      if (!st.active) continue;
      dirty = true;
      st.age += dt;
      if (st.age >= st.maxAge) {
        st.active = false;
        _dummy.scale.set(0, 0, 0);
        _dummy.updateMatrix();
        this.speedStreakMesh.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      const fwdX = -Math.sin(st.heading);
      const fwdZ = -Math.cos(st.heading);
      st.pos.x -= fwdX * 22 * dt;
      st.pos.z -= fwdZ * 22 * dt;
      const life = 1 - st.age / st.maxAge;
      _dummy.position.copy(st.pos);
      _dummy.rotation.set(0, st.heading, 0);
      _dummy.scale.set(1, 1, 0.7 + life * 0.8);
      _dummy.updateMatrix();
      this.speedStreakMesh.setMatrixAt(i, _dummy.matrix);
      if (modeChanged) {
        this.speedStreakMesh.setColorAt(i, _color);
        colorDirty = true;
      }
    }
    if (dirty) {
      this.speedStreakMesh.instanceMatrix.needsUpdate = true;
      if (colorDirty && this.speedStreakMesh.instanceColor) this.speedStreakMesh.instanceColor.needsUpdate = true;
    }
  }

  private syncTrafficAndPoliceVisuals(alpha: number, dtRender: number, rawDt: number) {
    for (let i = 0; i < this.traffic.length; i++) {
      const t = this.traffic[i];
      _interpPos.lerpVectors(t.prevPos, t.pos, alpha);
      const tHead = lerpAngle(t.prevHeading, t.heading, alpha);
      const tSlope = THREE.MathUtils.lerp(t.prevSlopePitch, t.slopePitch, alpha);
      const tBank = THREE.MathUtils.lerp(t.prevBankAngle, t.bankAngle, alpha);
      t.visual.root.position.copy(_interpPos);
      setAlignedObjectRotation(
        t.visual.root,
        tSlope,
        tBank,
        t.slopeTangentX,
        t.slopeTangentZ,
        tHead,
      );
      const spin = (t.speed * dtRender) / 0.35;
      for (let wi = 0; wi < t.visual.wheelSpinners.length; wi++) {
        t.visual.wheelSpinners[wi].rotation.x -= spin;
      }
    }

    const isPursuitPhase = this.pursuitState !== 'none';
    const flashRate = isPursuitPhase ? 18 : 10;
    const activeIntensity = isPursuitPhase ? 5.2 : 4.2;
    const dimIntensity = isPursuitPhase ? 0.25 : 0.35;

    for (let i = 0; i < this.cops.length; i++) {
      const cop = this.cops[i];
      cop.flashPhase += rawDt * flashRate;
      const alt = Math.sin(cop.flashPhase) > 0;
      if (cop.visual.lightbarRed && cop.visual.lightbarBlue) {
        cop.visual.lightbarRed.emissiveIntensity = alt ? activeIntensity : dimIntensity;
        cop.visual.lightbarBlue.emissiveIntensity = alt ? dimIntensity : activeIntensity;
      }
      if (cop.visual.lightbarHaloRed && cop.visual.lightbarHaloBlue) {
        cop.visual.lightbarHaloRed.visible = !cop.wrecked && alt;
        cop.visual.lightbarHaloBlue.visible = !cop.wrecked && !alt;
      }
      _interpPos.lerpVectors(cop.prevPos, cop.pos, alpha);
      cop.visual.root.position.copy(_interpPos);
      if (cop.wrecked) {
        cop.visual.bodyGroup.rotation.z = 0.18;
      } else {
        const cHead = lerpAngle(cop.prevHeading, cop.heading, alpha);
        const cSlope = THREE.MathUtils.lerp(cop.prevSlopePitch, cop.slopePitch, alpha);
        const cBank = THREE.MathUtils.lerp(cop.prevBankAngle, cop.bankAngle, alpha);
        setAlignedObjectRotation(
          cop.visual.root,
          cSlope,
          cBank,
          cop.slopeTangentX,
          cop.slopeTangentZ,
          cHead,
        );
      }
      const cSpin = (cop.speed * dtRender) / 0.36;
      for (let wi = 0; wi < cop.visual.wheelSpinners.length; wi++) {
        cop.visual.wheelSpinners[wi].rotation.x -= cSpin;
      }
    }
  }

  private updateRain(dt: number) {
    if (!this.rainMesh.visible || !this.player) return;
    const px = this.player.pos.x;
    const py = this.player.pos.y;
    const pz = this.player.pos.z;
    const activeCount = Math.min(this.rainCount, this.activeRainCount);
    const limit = Math.max(activeCount, this.prevActiveRainCount);
    for (let i = 0; i < limit; i++) {
      if (i >= activeCount) {
        _dummy.scale.set(0, 0, 0);
        _dummy.updateMatrix();
        this.rainMesh.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      const drop = this.rainDrops[i];
      drop.y -= drop.speed * dt;
      if (drop.y < -1) {
        drop.y = 22 + Math.random() * 4;
        drop.x = (Math.random() - 0.5) * 76;
        drop.z = (Math.random() - 0.5) * 76;
      }
      _dummy.position.set(px + drop.x, py + drop.y, pz + drop.z);
      _dummy.rotation.set(0.14, 0, 0.08);
      _dummy.scale.set(1, 1, 1);
      _dummy.updateMatrix();
      this.rainMesh.setMatrixAt(i, _dummy.matrix);
    }
    this.prevActiveRainCount = activeCount;
    this.rainMesh.instanceMatrix.needsUpdate = true;
  }

  private updateParticles(dt: number) {
    let dirty = false;
    for (let i = 0; i < this.particleCount; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      dirty = true;
      p.age += dt;
      if (p.age >= p.maxAge) {
        p.active = false;
        _dummy.scale.set(0, 0, 0);
        _dummy.updateMatrix();
        this.particleMesh.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      p.pos.addScaledVector(p.vel, dt);
      const t = 1 - p.age / p.maxAge;
      _dummy.position.copy(p.pos);
      _dummy.scale.setScalar(p.size * t);
      _dummy.updateMatrix();
      this.particleMesh.setMatrixAt(i, _dummy.matrix);
    }
    if (dirty) {
      this.particleMesh.instanceMatrix.needsUpdate = true;
    }
  }

  private emitTelemetry(totalLaps: number, force: boolean) {
    const now = performance.now();
    if (!force && now - this.lastTelemetryEmit < 95) return;
    this.lastTelemetryEmit = now;
    if (!this.player || !this.track) return;

    const p = this.player;
    const throttleDown = this.input.throttle || this.gamepadThrottleDown;
    const nitrousDown = this.input.nitrous || this.gamepadNitrousDown;
    const speedKmh = Math.round(Math.abs(p.forwardSpeed) * 3.6);
    const { gear, rpm } = this.computeGearAndRpm(p.forwardSpeed, throttleDown);

    const isSpeedtrap = this.raceParams?.mode === 'speedtrap';
    this.sortedRacersScratch.length = 0;
    let activeRacers = 0;
    for (let i = 0; i < this.racers.length; i++) {
      const r = this.racers[i];
      if (!r.knockedOut) {
        this.sortedRacersScratch.push(r);
        if (!r.busted) activeRacers++;
      }
    }
    this.sortedRacersScratch.sort((a, b) => {
      if (a.busted !== b.busted) return a.busted ? 1 : -1;
      if (isSpeedtrap && b.speedTrapTotalKmh !== a.speedTrapTotalKmh) {
        return b.speedTrapTotalKmh - a.speedTrapTotalKmh;
      }
      return b.totalProgress - a.totalProgress;
    });
    const position = Math.max(1, this.sortedRacersScratch.findIndex((r) => r.isPlayer) + 1);
    const speedTrapLeaderKmh = this.sortedRacersScratch[0]?.speedTrapTotalKmh ?? p.speedTrapTotalKmh;

    let gapMeters = 0;
    if (activeRacers > 1) {
      if (position === 1) {
        gapMeters = Math.round((p.totalProgress - this.sortedRacersScratch[1].totalProgress) * this.track.totalLength);
      } else {
        gapMeters = Math.round((p.totalProgress - this.sortedRacersScratch[0].totalProgress) * this.track.totalLength);
      }
    }

    const m = this.raceParams?.mission;
    const isPursuit = this.raceParams?.mode === 'pursuit';
    const isFreeroam = this.raceParams?.mode === 'freeroam';
    const isTollbooth = this.raceParams?.mode === 'tollbooth';
    const isDriftMode = this.raceParams?.mode === 'drift';
    const liveMainCondition = isPursuit
      ? this.pursuitState === 'evaded'
      : isFreeroam
        ? true
        : isTollbooth
          ? this.tollboothCheckpoint >= this.tollboothTotal
          : isDriftMode
            ? this.driftChain.bankedScore >= this.driftChain.targetScore
            : position === 1;
    const missionChecklist = this.buildMissionChecklist(liveMainCondition);
    let activeMissionObjective: string | null = m?.objectiveSummary ?? null;
    if (m && (m.type === 'pursuit_milestone' || m.type === 'interceptor')) {
      const bGoal = m.targetBounty ?? 0;
      const kGoal = m.targetTakedowns ?? 0;
      const hGoal = m.minHeat ?? 1;
      const allMilestonesMet =
        this.sessionBounty >= bGoal && this.copsTakedowns >= kGoal && this.highestHeat >= hGoal;
      activeMissionObjective = allMilestonesMet
        ? 'All Milestones Met — Evade Rockport PD Now!'
        : m.objectiveSummary;
    }

    const cinematicPhase: CinematicPhase = this.outroActive
      ? 'outro'
      : this.introTimer > 0
        ? 'intro'
        : this.countdownTimer > 0
          ? 'countdown'
          : 'racing';

    if (!this.cachedTrackMeta || this.cachedTrackMeta.id !== this.raceParams?.trackId) {
      this.cachedTrackMeta = TRACKS.find((t) => t.id === this.raceParams?.trackId) ?? null;
    }
    const trackMeta = this.cachedTrackMeta;
    const mode = this.raceParams?.mode ?? 'circuit';
    const introLabel = m
      ? `BLACKLIST #${m.tierRank} · ${m.title.toUpperCase()}`
      : mode === 'blacklist' && this.raceParams?.rival
        ? `RIVAL PINK-SLIP · #${this.raceParams.rival.rank} ${this.raceParams.rival.alias.toUpperCase()}`
        : `${trackMeta?.name.toUpperCase() ?? 'ROCKPORT'} · ${mode.toUpperCase()}`;
    const introSubLabel = m
      ? m.objectiveSummary
      : this.raceParams?.rival
        ? this.raceParams.rival.quote
        : `${trackMeta?.district ?? 'Rockport'} · ${this.racers.length} Cars on Grid`;

    const objKey = `${mode}|${m?.id ?? ''}|${totalLaps}|${this.racers.length}|${this.patrolsEnabled ? 1 : 0}|${this.tollboothTotal}|${this.raceParams?.rival?.rank ?? ''}`;
    if (this.cachedObjectiveKey !== objKey) {
      this.cachedObjectiveKey = objKey;
      let objectiveBadge = 'CIRCUIT RACE';
      let objectiveHeadline = `Finish 1st after ${totalLaps} laps`;
      let objectiveSteps: string[] = [];
      let objectiveFailRule: string | null = null;

      if (mode === 'circuit') {
        objectiveBadge = 'CIRCUIT RACE';
        objectiveHeadline = `Beat ${Math.max(1, this.racers.length - 1)} rivals across ${totalLaps} laps`;
        objectiveSteps = [
          `Complete ${totalLaps} laps and cross the finish line in 1st Place.`,
          'Take emerald shortcuts and apex lines to out-corner aggressive AI rivals.',
        ];
        objectiveFailRule = this.patrolsEnabled ? 'If Police BUST you (stay pinned), the run ends.' : null;
      } else if (mode === 'sprint') {
        objectiveBadge = 'POINT-TO-POINT SPRINT';
        objectiveHeadline = 'Reach the finish line in 1st Place';
        objectiveSteps = [
          'One continuous point-to-point run — every corner counts.',
          'Save Nitrous for uphill exits and straightaway overtakes.',
        ];
        objectiveFailRule = this.patrolsEnabled ? 'Lose RPD cruisers before finishing in 1st.' : null;
      } else if (mode === 'knockout') {
        objectiveBadge = 'LAP KNOCKOUT';
        objectiveHeadline = 'Survive every lap — finish 1st on the final lap';
        objectiveSteps = [
          'Last place at the end of each lap is immediately eliminated.',
          `Stay out of last place through ${totalLaps} laps and win the final duel.`,
        ];
        objectiveFailRule = 'Drop to last place when crossing a lap line = instant Knockout.';
      } else if (mode === 'tollbooth') {
        objectiveBadge = 'TOLLBOOTH TIME TRIAL';
        objectiveHeadline = `Hit all ${this.tollboothTotal} tollgates before time expires`;
        objectiveSteps = [
          `Pass through all ${this.tollboothTotal} amber radar gates before the clock hits 0.0s.`,
          'Each gate adds bonus seconds — carry clean speed through corners.',
        ];
        objectiveFailRule = 'Timer reaching 0.0s before the final gate = Time Up.';
      } else if (mode === 'speedtrap') {
        objectiveBadge = 'SPEEDTRAP CHALLENGE';
        objectiveHeadline = 'Set the highest combined speed through radar cameras';
        objectiveSteps = [
          `Blast past all ${this.track.speedTraps.length} glowing radar traps at max km/h.`,
          'Save Nitrous specifically for the straightaways before each speedtrap.',
        ];
        objectiveFailRule = 'Highest summed trap speed wins — finishing 1st alone is not enough!';
      } else if (mode === 'drift') {
        objectiveBadge = 'DRIFT SHOWDOWN · CLOSED COURSE';
        objectiveHeadline = `Bank ${this.driftChain.targetScore.toLocaleString()}+ Drift Pts before time expires`;
        objectiveSteps = [
          'Slide smoothly around closed-course bends to stack 1x–5x at-risk combo multipliers.',
          'Straighten out cleanly to bank open points into your safe Banked Score.',
        ];
        objectiveFailRule = 'Collisions shred unbanked at-risk chains (already banked points stay safe)!';
      } else if (mode === 'blacklist' && this.raceParams?.rival) {
        objectiveBadge = `BLACKLIST #${this.raceParams.rival.rank} BOSS DUEL`;
        objectiveHeadline = `Defeat ${this.raceParams.rival.alias} over ${totalLaps} laps`;
        objectiveSteps = [
          `Beat ${this.raceParams.rival.alias} cleanly to claim Rank #${this.raceParams.rival.rank} and unlock their pink-slip car.`,
          'Use drafting and Nitrous exits to counter boss rubber-banding.',
        ];
        objectiveFailRule = 'Finishing 2nd or getting Busted forfeits the Blacklist title.';
      } else if (mode === 'pursuit') {
        objectiveBadge = 'POLICE PURSUIT';
        objectiveHeadline = 'Build Bounty & Takedowns — then EVADE Rockport PD';
        objectiveSteps = [
          'Ram cruisers or smash amber Pursuit Breakers to rack up Takedowns and Bounty.',
          'Outrun all cops and enter a green Cooldown Zone to complete your escape.',
        ];
        objectiveFailRule = 'Pinned at low speed until the BUSTED meter fills = Arrested.';
      } else if (mode === 'freeroam') {
        objectiveBadge = 'FREE ROAM';
        objectiveHeadline = 'Explore Rockport, test tuning & chain stunts';
        objectiveSteps = [
          'Practice corners, shortcuts, drifts, jumps, and high-speed runs freely.',
          'Watch the Patrol toggle or open Tuning [T] anytime.',
        ];
        objectiveFailRule = null;
      }

      if (m) {
        objectiveBadge = m.modeTag ? `BLACKLIST #${m.tierRank} · ${m.modeTag}` : `BLACKLIST #${m.tierRank}`;
        objectiveHeadline = m.objectiveSummary;
        const missionSteps: string[] = [];
        if (m.type === 'pursuit_milestone' || m.type === 'interceptor') {
          if (m.targetBounty) missionSteps.push(`Reach $${m.targetBounty.toLocaleString()} Bounty by ramming cops & smashing props.`);
          if (m.targetTakedowns) missionSteps.push(`Wreck ${m.targetTakedowns} RPD Cruisers (aim for sides or Pursuit Breakers).`);
          if (m.minHeat) missionSteps.push(`Survive to Heat Level ${m.minHeat}+ before entering Cooldown.`);
          missionSteps.push('Once milestones are checked off, lose police sightlines to EVADE.');
        } else {
          missionSteps.push(
            mode === 'tollbooth'
              ? `Clear all ${this.tollboothTotal} tollbooths before the timer hits 0.0s.`
              : mode === 'speedtrap'
                ? `Beat ${m.targetSpeedtrapKmh ?? 'the rival'} km/h combined trap speed across ${totalLaps} laps.`
                : mode === 'drift'
                  ? `Bank ${this.driftChain.targetScore.toLocaleString()}+ Drift Pts cleanly before 0.0s.`
                  : `Finish 1st across ${totalLaps} laps.`,
          );
          if (m.targetShortcuts) missionSteps.push(`Take at least ${m.targetShortcuts} emerald shortcut(s).`);
          if (m.targetDriftSec) missionSteps.push(`Hold ${m.targetDriftSec}s total drift time through corners.`);
          if (m.targetNearMisses) missionSteps.push(`Score ${m.targetNearMisses} traffic near-misses at high speed.`);
          if (m.targetAirtimeSec) missionSteps.push(`Catch ${m.targetAirtimeSec}s total jump airtime off ramps.`);
          if (m.targetSmashables) missionSteps.push(`Smash ${m.targetSmashables} track props / cones along the route.`);
          if (m.targetBounty) missionSteps.push(`Earn $${m.targetBounty.toLocaleString()} Bounty during the run.`);
        }
        if (missionSteps.length > 0) objectiveSteps = missionSteps.slice(0, 3);
        if (m.maxDamagePercent !== undefined) {
          objectiveFailRule = `Keep car damage under ${m.maxDamagePercent}% (avoid head-on crashes)!`;
        }
      }

      this.cachedObjectiveBadge = objectiveBadge;
      this.cachedObjectiveHeadline = objectiveHeadline;
      this.cachedObjectiveSteps = objectiveSteps;
      this.cachedObjectiveFailRule = objectiveFailRule;
    }
    const objectiveBadge = this.cachedObjectiveBadge;
    const objectiveHeadline = this.cachedObjectiveHeadline;
    const objectiveSteps = this.cachedObjectiveSteps;
    const objectiveFailRule = this.cachedObjectiveFailRule;

    const sample = this.track.samples[p.trackIdx];
    const fwdX = -Math.sin(p.heading);
    const fwdZ = -Math.cos(p.heading);
    const dot = fwdX * sample.tangent.x + fwdZ * sample.tangent.z;
    const wrongWay = dot < -0.45 && p.forwardSpeed > 6;

    let blipIdx = 0;
    const pushBlip = (x: number, z: number, type: MinimapBlip['type'], heading?: number) => {
      let b = this.blipsScratch[blipIdx];
      if (!b) {
        b = { x, z, type, heading };
        this.blipsScratch[blipIdx] = b;
      } else {
        b.x = x;
        b.z = z;
        b.type = type;
        b.heading = heading;
      }
      blipIdx++;
    };
    for (let i = 0; i < this.track.cooldownZones.length; i++) {
      const z = this.track.cooldownZones[i];
      pushBlip(z.position.x, z.position.z, 'cooldown');
    }
    for (let i = 0; i < this.track.pursuitBreakers.length; i++) {
      const b = this.track.pursuitBreakers[i];
      if (!b.triggered) pushBlip(b.position.x, b.position.z, 'breaker');
    }
    for (let i = 0; i < this.track.boostPads.length; i++) {
      const bp = this.track.boostPads[i];
      pushBlip(bp.position.x, bp.position.z, 'boostpad');
    }
    for (let i = 0; i < this.track.pickups.length; i++) {
      const pk = this.track.pickups[i];
      if (!pk.collected) pushBlip(pk.position.x, pk.position.z, 'pickup');
    }
    for (let i = 0; i < this.racers.length; i++) {
      const r = this.racers[i];
      if (!r.isPlayer && !r.knockedOut && !r.busted) pushBlip(r.pos.x, r.pos.z, 'rival');
    }
    let activeCopsCount = 0;
    for (let i = 0; i < this.cops.length; i++) {
      const c = this.cops[i];
      if (!c.wrecked) {
        activeCopsCount++;
        pushBlip(c.pos.x, c.pos.z, c.isRhino ? 'rhino' : 'cop');
      }
    }
    pushBlip(p.pos.x, p.pos.z, 'player', p.heading);
    this.blipsScratch.length = blipIdx;

    // Populate Opponent Status List (zero allocation reuse)
    let oppIdx = 0;
    for (let i = 0; i < this.racers.length; i++) {
      const r = this.racers[i];
      if (r.isPlayer) continue;
      const rankIdx = this.sortedRacersScratch.indexOf(r);
      const rPos = rankIdx >= 0 ? rankIdx + 1 : this.racers.length;
      const rStatus: OpponentHudStatus = r.knockedOut
        ? 'knocked_out'
        : r.busted
          ? 'busted'
          : r.finished
            ? 'finished'
            : 'racing';
      const rGap = Math.round((r.totalProgress - p.totalProgress) * this.track.totalLength);
      const rSpd = Math.round(Math.abs(r.forwardSpeed) * 3.6);
      const rBust = Math.round(r.bustProgress);
      let opp = this.opponentsScratch[oppIdx];
      if (!opp) {
        opp = {
          id: r.id,
          name: r.name,
          carName: r.spec.name,
          paintHex: r.visual.paintHex,
          isBoss: r.id === 'rival_boss',
          position: rPos,
          status: rStatus,
          gapMeters: rGap,
          speedKmh: rSpd,
          bustProgress: rBust,
        };
        this.opponentsScratch[oppIdx] = opp;
      } else {
        opp.id = r.id;
        opp.name = r.name;
        opp.carName = r.spec.name;
        opp.paintHex = r.visual.paintHex;
        opp.isBoss = r.id === 'rival_boss';
        opp.position = rPos;
        opp.status = rStatus;
        opp.gapMeters = rGap;
        opp.speedKmh = rSpd;
        opp.bustProgress = rBust;
      }
      oppIdx++;
    }
    this.opponentsScratch.length = oppIdx;
    if (oppIdx > 1) {
      this.opponentsScratch.sort((a, b) => a.position - b.position);
    }

    if (this.callout && now > this.callout.expiresAt) this.callout = null;
    if (this.radioDispatch && now > this.radioExpiresAt) this.radioDispatch = null;

    let upcomingShortcut: { label: string; side: 'left' | 'right'; distanceM: number } | null = null;
    if (p.activeShortcutId === null && this.track.shortcuts.length > 0 && cinematicPhase === 'racing') {
      const nSamples = this.track.samples.length;
      let bestDelta = 26;
      for (let i = 0; i < this.track.shortcuts.length; i++) {
        const sc = this.track.shortcuts[i];
        const pastOpen = (p.trackIdx - sc.entryCutStartIdx + nSamples) % nSamples;
        if (pastOpen <= 4) {
          upcomingShortcut = {
            label: sc.label,
            side: sc.side < 0 ? 'left' : 'right',
            distanceM: 0,
          };
          break;
        }
        const deltaToOpen = (sc.entryCutStartIdx - p.trackIdx + nSamples) % nSamples;
        if (deltaToOpen >= 1 && deltaToOpen < bestDelta) {
          bestDelta = deltaToOpen;
          upcomingShortcut = {
            label: sc.label,
            side: sc.side < 0 ? 'left' : 'right',
            distanceM: Math.max(5, Math.round(((deltaToOpen / nSamples) * this.track.totalLength) / 5) * 5),
          };
        }
      }
    }

    // Update zero-GC Dev Telemetry structure in place
    let activeEntities = this.racers.length + this.traffic.length + this.spikeStrips.length;
    for (let i = 0; i < this.cops.length; i++) {
      if (!this.cops[i].wrecked) activeEntities++;
    }
    for (let i = 0; i < this.particleCount; i++) {
      if (this.particles[i].active) activeEntities++;
    }
    for (let i = 0; i < this.speedStreakCount; i++) {
      if (this.speedStreaks[i].active) activeEntities++;
    }
    activeEntities += this.nitrousTrail.core.activeGlowCount + this.nitrousTrail.core.activeStreakCount;

    const dtData = this.devTelemetryData;
    dtData.fps = this.currentFps;
    dtData.frameMs = Math.round(this.lastFrameMs * 100) / 100;
    dtData.physicsMs = Math.round(this.lastPhysicsMs * 100) / 100;
    dtData.drawCalls = this.renderer.info.render.calls;
    dtData.activeEntities = activeEntities;
    dtData.substeps = this.lastSubsteps;
    dtData.surface = this.vehicleDynamics.currentSurface;
    dtData.handlingMode = this.handlingMode;
    syncWheelTelemetry(this.vehicleDynamics, dtData.wheels);

    // Populate AI Debug telemetry entries (zero allocation reuse)
    let aiDebugIdx = 0;
    if (this.aiDebugVisible) {
      for (let i = 0; i < this.racers.length; i++) {
        const r = this.racers[i];
        if (r.isPlayer || !r.brain) continue;
        // Positive gapMeters = player is ahead of AI (matches gap = player_distance - ai_distance)
        const gapM = Math.round((p.totalProgress - r.totalProgress) * this.track.totalLength);
        let entry = this.aiDebugEntriesScratch[aiDebugIdx];
        if (!entry) {
          entry = {
            id: r.id,
            name: r.name,
            personality: r.brain.personality,
            action: r.brain.actionTag,
            speedKmh: 0,
            targetSpeedKmh: 0,
            nitrous: 100,
            skill: r.brain.skill,
            adaptiveMult: 1,
            dynamicScale: 1,
            mistakes: r.brain.mistakeCount,
            gapMeters: 0,
          };
          this.aiDebugEntriesScratch[aiDebugIdx] = entry;
        }
        entry.id = r.id;
        entry.name = r.name;
        entry.personality = r.brain.personality;
        entry.action = r.busted ? 'BUSTED' : r.brain.actionTag;
        entry.speedKmh = Math.round(Math.abs(r.forwardSpeed) * 3.6);
        entry.targetSpeedKmh = Math.round(r.brain.targetSpeedMs * 3.6);
        entry.nitrous = Math.round(r.brain.nitrous);
        entry.skill = Math.round(r.brain.skill * 100) / 100;
        entry.adaptiveMult = Math.round(r.brain.adaptiveMult * 100) / 100;
        entry.dynamicScale = Math.round(r.brain.dynamicScaling.compositeFactor * 100) / 100;
        entry.mistakes = r.brain.mistakeCount;
        entry.gapMeters = gapM;
        aiDebugIdx++;
      }
      this.aiDebugEntriesScratch.length = aiDebugIdx;
    } else {
      this.aiDebugEntriesScratch.length = 0;
    }

    const zInfo = computeRedlineShiftZone(rpm, gear);

    const ovDt =
      this.lastOvertakeTickMs > 0
        ? Math.max(0.016, Math.min(0.25, (now - this.lastOvertakeTickMs) / 1000))
        : 0.095;
    this.lastOvertakeTickMs = now;
    if (
      cinematicPhase === 'racing' &&
      (mode === 'circuit' || mode === 'sprint' || mode === 'knockout' || mode === 'blacklist' || mode === 'speedtrap')
    ) {
      const ov = stepOvertakeTracker(this.overtakeTracker, position, this.raceElapsedMs, p.forwardSpeed, ovDt);
      if (ov.triggered) {
        this.nitrous = Math.min(100, this.nitrous + ov.nosBonus);
        const comboOut = this.recordStyleEvent('overtake', ov.baseBounty);
        soundEngine.triggerOvertake();
        this.pushCallout(
          `OVERTAKE! P${ov.newPosition} · +$${comboOut.bountyAwarded.toLocaleString()} · +${ov.nosBonus}% NOS`,
          'emerald',
        );
      }
    }

    let rearThreat = null;
    if (cinematicPhase === 'racing') {
      const pRgtX = Math.cos(p.heading);
      const pRgtZ = -Math.sin(p.heading);
      const pVx = fwdX * p.forwardSpeed + pRgtX * p.lateralSpeed;
      const pVz = fwdZ * p.forwardSpeed + pRgtZ * p.lateralSpeed;
      let rtIdx = 0;
      for (let i = 0; i < this.racers.length && rtIdx < this.rearThreatBacking.length; i++) {
        const r = this.racers[i];
        if (r.isPlayer || r.knockedOut || r.busted || r.finished) continue;
        const c = this.rearThreatBacking[rtIdx];
        const rFwdX = -Math.sin(r.heading);
        const rFwdZ = -Math.cos(r.heading);
        const rRgtX = Math.cos(r.heading);
        const rRgtZ = -Math.sin(r.heading);
        c.kind = 'rival';
        c.name = r.name;
        c.dx = r.pos.x - p.pos.x;
        c.dz = r.pos.z - p.pos.z;
        c.vx = rFwdX * r.forwardSpeed + rRgtX * r.lateralSpeed;
        c.vz = rFwdZ * r.forwardSpeed + rRgtZ * r.lateralSpeed;
        this.rearThreatScratch[rtIdx] = c;
        rtIdx++;
      }
      for (let i = 0; i < this.cops.length && rtIdx < this.rearThreatBacking.length; i++) {
        const cop = this.cops[i];
        if (cop.wrecked || cop.isRoadblock) continue;
        const c = this.rearThreatBacking[rtIdx];
        c.kind = cop.isRhino ? 'rhino' : 'cop';
        c.name = cop.isRhino ? 'RHINO SUV' : 'RPD UNIT';
        c.dx = cop.pos.x - p.pos.x;
        c.dz = cop.pos.z - p.pos.z;
        c.vx = cop.vx;
        c.vz = cop.vz;
        this.rearThreatScratch[rtIdx] = c;
        rtIdx++;
      }
      this.rearThreatScratch.length = rtIdx;
      rearThreat = selectNearestRearThreat(fwdX, fwdZ, pRgtX, pRgtZ, pVx, pVz, this.rearThreatScratch);
    }

    this.callbacks.onTelemetry({
      speedKmh,
      rpm,
      gear,
      nitrous: this.nitrous,
      speedbreaker: this.speedbreaker,
      isSpeedbreakerActive: this.isSpeedbreaker,
      isNitrousActive:
        this.introTimer <= 0 &&
        this.countdownTimer <= 0 &&
        ((nitrousDown && this.nitrous > 1 && throttleDown) || this.driftBoostTimer > 0),
      isDrifting: this.isDrifting,
      isSlipstreaming: this.isSlipstreaming,
      spikedTimer: this.spikedTimer,
      position,
      totalRacers: this.racers.length,
      activeRacers,
      gapMeters,
      lap: Math.min(totalLaps, Math.max(1, p.lap)),
      totalLaps,
      lapTimeMs: Math.max(0, Math.round(this.raceElapsedMs - this.currentLapStartMs)),
      bestLapMs: Math.round(this.bestLapMs),
      totalRaceTimeMs: Math.round(this.raceElapsedMs),
      tollboothTimeLeftMs: Math.round(this.tollboothTimeLeftMs),
      tollboothCheckpoint: this.tollboothCheckpoint,
      tollboothTotal: this.tollboothTotal,
      speedTrapTotalKmh: p.speedTrapTotalKmh,
      speedTrapLeaderKmh,
      speedTrapTargetKmh: m?.targetSpeedtrapKmh ?? 0,
      speedTrapHits: p.speedTrapHits,
      driftTimeTotalSec: Number(this.driftTimeTotalSec.toFixed(1)),
      airTimeTotalSec: Number(this.airTimeTotalSec.toFixed(1)),
      smashablesHit: this.smashablesHit,
      activeMissionTitle: m?.title ?? null,
      activeMissionModeTag: m?.modeTag ?? null,
      activeMissionObjective,
      missionChecklist,
      objectiveBadge,
      objectiveHeadline,
      objectiveSteps,
      objectiveFailRule,
      musicTrackName: musicEngine.getCurrentTrackLabel(),
      progress: p.progress,
      wrongWay,
      cinematicPhase,
      introLabel,
      introSubLabel,
      outroOutcome: this.outroOutcome,
      countdown: this.introTimer > 0 ? -1 : this.countdownTimer > 0 ? Math.ceil(this.countdownTimer) : -1,
      heatLevel: this.heatLevel,
      pursuitState: this.pursuitState,
      evadeProgress: this.evadeProgress,
      bustProgress: this.bustProgress,
      activeCops: activeCopsCount,
      copsTakedowns: this.copsTakedowns,
      sessionBounty: this.sessionBounty,
      nearMissCount: this.nearMissCount,
      nearMissCombo: this.nearMissCombo,
      speedTrapBestKmh: this.speedTrapBestKmh,
      shortcutsTaken: this.shortcutsTaken,
      upcomingShortcut,
      driftHoldSec: this.isDrifting ? Number(this.driftHoldSec.toFixed(1)) : 0,
      driftComboScore: this.isDrifting ? Math.round(this.driftHoldSec * 280) : 0,
      drift:
        mode === 'drift'
          ? {
              bankedScore: this.driftChain.bankedScore,
              targetScore: this.driftChain.targetScore,
              atRiskScore: this.driftChain.atRiskScore,
              multiplier: Number(this.driftChain.multiplier.toFixed(1)),
              rank: this.driftChain.rank,
              timeLeftMs: Math.round(this.driftChain.timeLeftMs),
              impactsShredded: this.driftChain.impactsShredded,
              cleanBankedChains: this.driftChain.cleanBankedChains,
              transitionGracePct:
                this.driftChain.atRiskScore > 0
                  ? Math.round(
                      (this.driftChain.transitionGraceSec / this.driftChain.maxTransitionGraceSec) * 100,
                    )
                  : 0,
            }
          : undefined,
      speedTrapFlash: this.speedTrapFlashTimer > 0,
      gridRevRpm: this.countdownTimer > 0 ? this.gridRevRpm : undefined,
      slingshotCharge: Math.round(this.slingshotState.charge * 100),
      slingshotActive: this.slingshotState.boostTimer > 0,
      styleComboMult: this.styleComboState.multiplier,
      styleComboPoints: this.styleComboState.points,
      styleComboTimerPct:
        this.styleComboState.timerSec > 0
          ? Math.round((this.styleComboState.timerSec / this.styleComboState.maxTimerSec) * 100)
          : 0,
      redlineShiftLedCount: zInfo.ledCount,
      shiftNow: zInfo.shiftNow,
      environment: this.activeEnvironment,
      patrolsEnabled: this.patrolsEnabled,
      radioDispatch: this.radioDispatch,
      callout: this.callout ? { text: this.callout.text, tone: this.callout.tone, id: this.callout.id } : null,
      minimapPath: this.track.minimapPath,
      minimapShortcuts: this.minimapShortcutsCached,
      minimapBlips: this.blipsScratch,
      opponents: this.opponentsScratch.length > 0 ? this.opponentsScratch : undefined,
      cameraMode: this.cameraMode,
      fps: this.currentFps,
      targetFps: this.fpsMode,
      surfaceType: this.vehicleDynamics.currentSurface,
      handlingMode: this.handlingMode,
      gamepadConnected: this.gamepadConnected,
      rewindsLeft: this.rewindsLeft,
      rewindUnlimited: isFreeroam,
      rewindBufferSec: Math.round(this.rewindBuffer.getAvailableSeconds() * 10) / 10,
      hasBestGhost: Boolean(this.bestGhostForCurrentTrack),
      ghostEnabled: this.showGhost,
      aiDebugEntries: this.aiDebugVisible ? this.aiDebugEntriesScratch : undefined,
      aiDifficulty: this.getRaceDifficulty(),
      lastWinMarginSec: this.adaptiveAiState.lastWinMarginSec,
      weatherState: this.weatherSnap.activeWeather,
      roadWetness: this.weatherSnap.roadWetness,
      timeOfDayPhase: this.weatherSnap.timeOfDayPhase,
      clockLabel: formatClockAndPhase(this.weatherSnap.timeOfDayPhase).clockLabel,
      dayPhaseLabel: formatClockAndPhase(this.weatherSnap.timeOfDayPhase).phaseLabel,
      darknessFactor: this.weatherSnap.darknessFactor,
      damagePercent: computeDamageSummaryPercent(p.damageState),
      detachedPartsCount:
        (p.detachedHood ? 1 : 0) +
        (p.detachedFrontBumper ? 1 : 0) +
        (p.detachedRearBumper ? 1 : 0) +
        (p.detachedSpoiler ? 1 : 0),
      damageSystems: {
        engine: Math.round(p.damageState.engine * 100),
        steering: Math.round(p.damageState.steering * 100),
        brakes: Math.round(p.damageState.brakes * 100),
        radiator: Math.round(p.damageState.radiator * 100),
        tyres: Math.round(p.damageState.tyres * 100),
        body: Math.round(p.damageState.body * 100),
        coolantTemp: Math.round(Math.min(130, p.damageState.coolantTemp * 100)),
      },
      damageWarning: getPrimaryDamageWarning(p.damageState)?.headline ?? null,
      inServiceBay: this.inServiceBay,
      policeLosActive: this.policeLosActive,
      inCooldownZone: this.inCooldownZone,
      helicopterActive: Boolean(
        this.pursuitState !== 'none' &&
          this.patrolsEnabled &&
          (HEAT_POLICE_SPECS[Math.max(1, Math.min(5, this.heatLevel))]?.helicopterLocked ?? false),
      ),
      chopperJammedTimer: Number(this.chopperJammedTimer.toFixed(1)),
      jammerCharge: Math.round(this.jammerCharge),
      jammerReady: this.jammerCharge >= 100,
      jammerActiveTimer: Number(this.jammerCloakTimer.toFixed(1)),
      pickupsCollected: this.pickupsCollected,
      activeEscapeHint:
        this.pursuitState === 'pursuit' || this.pursuitState === 'cooldown'
          ? this.spikedTimer > 0 && this.jammerCharge >= 100
            ? 'PRESS [F] EMP JAMMER TO CLEAR SPIKES & STUN COPS'
            : this.jammerCharge >= 100
              ? 'EMP READY [F] — STUN PURSUERS & BLIND CHOPPER'
              : this.pursuitState === 'cooldown'
                ? 'ENTER GREEN SAFE HOUSE OR TUNNEL TO EVADE FAST'
                : 'HIT BREAKERS, SHORTCUTS, OR RAMPS TO SHAKE COPS'
          : null,
      takedownCamActive: this.takedownCamTimer > 0 && !this.outroActive,
      rearThreat,
      overtakesCount: this.overtakeTracker.totalOvertakes,
      lastSectorDeltaMs: this.sectorSplits.lastDeltaMs,
      devTelemetry: dtData,
    });
  }

  private handleResize = () => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.nitrousTrail.setViewportScale(h, this.currentPixelRatio);
    if (this.composer) {
      this.composer.setSize(w, h);
    }
    if (this.bloomPass) {
      this.bloomPass.resolution.set(Math.max(1, Math.floor(w * 0.5)), Math.max(1, Math.floor(h * 0.5)));
    }
    if (this.isSoftwareGl) {
      this.renderer.render(this.scene, this.camera);
    }
  };

  private resetInput() {
    this.input.throttle = false;
    this.input.brake = false;
    this.input.left = false;
    this.input.right = false;
    this.input.handbrake = false;
    this.input.nitrous = false;
    this.input.speedbreaker = false;
    this.touchSteerAxis = 0;
    this.lookLeft = false;
    this.lookRight = false;
    this.lookBack = false;
    this.lookYawOffset = 0;
  }

  private handleWindowBlur = () => {
    this.resetInput();
  };

  private handleVisibilityChange = () => {
    if (document.hidden) {
      this.resetInput();
      if (this.mode === 'race' && !this.paused && !this.outroActive) {
        this.setPaused(true);
        this.callbacks.onAutoPause?.();
      }
    } else {
      resetFramePacer(this.framePacer, performance.now());
    }
  };

  private handleGamepadConnected = (e: GamepadEvent) => {
    this.gamepadConnected = true;
    this.callbacks.onGamepadChange?.(true, e.gamepad.id);
    if (this.mode === 'race') {
      this.pushCallout('GAMEPAD CONNECTED', 'cyan');
    }
  };

  private handleGamepadDisconnected = () => {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    let anyActive = false;
    let activeId: string | null = null;
    for (let i = 0; i < pads.length; i++) {
      if (pads[i]) {
        anyActive = true;
        activeId = pads[i]!.id;
        break;
      }
    }
    this.gamepadConnected = anyActive;
    if (!anyActive) {
      this.gamepadSteer = 0;
      this.gamepadThrottleDown = false;
      this.gamepadBrakeDown = false;
      this.gamepadHandbrakeDown = false;
      this.gamepadNitrousDown = false;
      this.gamepadBreakerDown = false;
    }
    this.callbacks.onGamepadChange?.(anyActive, activeId);
  };

  private pollGamepad() {
    if (typeof navigator === 'undefined' || !navigator.getGamepads) return;
    const pads = navigator.getGamepads();
    let pad: Gamepad | null = null;
    for (let i = 0; i < pads.length; i++) {
      if (pads[i] && pads[i]!.connected) {
        pad = pads[i];
        break;
      }
    }
    if (!pad) {
      if (this.gamepadConnected) {
        this.gamepadConnected = false;
        this.gamepadSteer = 0;
        this.gamepadThrottleDown = false;
        this.gamepadBrakeDown = false;
        this.gamepadHandbrakeDown = false;
        this.gamepadNitrousDown = false;
        this.gamepadBreakerDown = false;
        this.callbacks.onGamepadChange?.(false, null);
      }
      return;
    }
    if (!this.gamepadConnected) {
      this.gamepadConnected = true;
      this.callbacks.onGamepadChange?.(true, pad.id);
    }

    const rawX = pad.axes[0] ?? 0;
    const deadzone = 0.18;
    if (Math.abs(rawX) > deadzone) {
      const mag = (Math.abs(rawX) - deadzone) / (1 - deadzone);
      // Negate X so left stick left (+1) matches keyboard left = +1 steer
      this.gamepadSteer = -Math.sign(rawX) * mag;
    } else {
      this.gamepadSteer = 0;
    }

    const rt = pad.buttons[7]?.value ?? 0;
    const lt = pad.buttons[6]?.value ?? 0;
    const btnA = Boolean(pad.buttons[0]?.pressed);
    const btnB = Boolean(pad.buttons[1]?.pressed);
    const btnX = Boolean(pad.buttons[2]?.pressed);
    const btnY = Boolean(pad.buttons[3]?.pressed);
    const btnLB = Boolean(pad.buttons[4]?.pressed);
    const btnRB = Boolean(pad.buttons[5]?.pressed);
    const btnBack = Boolean(pad.buttons[8]?.pressed);
    const btnStart = Boolean(pad.buttons[9]?.pressed);
    const btnDpadUp = Boolean(pad.buttons[12]?.pressed);
    const btnDpadDown = Boolean(pad.buttons[13]?.pressed);

    this.gamepadThrottleAxis = Math.max(rt, btnA ? 1 : 0);
    this.gamepadBrakeAxis = Math.max(lt, btnX ? 1 : 0);
    this.gamepadThrottleDown = this.gamepadThrottleAxis > 0.08;
    this.gamepadBrakeDown = this.gamepadBrakeAxis > 0.08;
    this.gamepadHandbrakeDown = btnB;
    this.gamepadNitrousDown = btnRB || btnY;
    this.gamepadBreakerDown = btnLB;

    if (btnStart && !this.gamepadPrevStart && this.mode === 'race' && !this.outroActive) {
      this.callbacks.onPauseRequest?.();
    }
    if (btnBack && !this.gamepadPrevCam && this.mode === 'race' && !this.outroActive) {
      this.cycleCameraMode();
    }
    if (btnDpadUp && !this.gamepadPrevReset && this.mode === 'race' && !this.outroActive) {
      this.resetPlayerToTrack();
    }
    if (btnDpadDown && !this.gamepadPrevJammer && this.mode === 'race' && !this.outroActive) {
      this.triggerEmpJammer();
    }
    this.gamepadPrevStart = btnStart;
    this.gamepadPrevCam = btnBack;
    this.gamepadPrevReset = btnDpadUp;
    this.gamepadPrevJammer = btnDpadDown;
  }

  private handleKeyDown = (e: KeyboardEvent) => {
    if (this.mode !== 'race' || this.outroActive) return;
    const target = e.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
      return;
    }
    if (
      e.code === 'Space' ||
      e.key === 'ArrowUp' ||
      e.key === 'ArrowDown' ||
      e.key === 'ArrowLeft' ||
      e.key === 'ArrowRight'
    ) {
      e.preventDefault();
    }
    soundEngine.init();
    if (this.introTimer > 0 && (e.code === 'Space' || e.key === 'Enter')) {
      this.skipIntro();
      return;
    }

    const b = this.controlBindings;
    const c = e.code;
    if (matchesKeyBinding(c, b.throttle.primary, b.throttle.secondary)) this.input.throttle = true;
    if (matchesKeyBinding(c, b.brake.primary, b.brake.secondary)) this.input.brake = true;
    if (matchesKeyBinding(c, b.left.primary, b.left.secondary)) this.input.left = true;
    if (matchesKeyBinding(c, b.right.primary, b.right.secondary)) this.input.right = true;
    if (matchesKeyBinding(c, b.lookLeft.primary, b.lookLeft.secondary)) this.lookLeft = true;
    if (matchesKeyBinding(c, b.lookRight.primary, b.lookRight.secondary)) this.lookRight = true;
    if (matchesKeyBinding(c, b.lookBack.primary, b.lookBack.secondary)) this.lookBack = true;
    if (matchesKeyBinding(c, b.handbrake.primary, b.handbrake.secondary)) this.input.handbrake = true;
    if (matchesKeyBinding(c, b.nitrous.primary, b.nitrous.secondary)) this.input.nitrous = true;
    if (matchesKeyBinding(c, b.speedbreaker.primary, b.speedbreaker.secondary)) this.input.speedbreaker = true;

    if (!e.repeat) {
      if (matchesKeyBinding(c, b.cycleCamera.primary, b.cycleCamera.secondary)) {
        this.cycleCameraMode();
      } else if (matchesKeyBinding(c, b.nextMusicTrack.primary, b.nextMusicTrack.secondary)) {
        this.skipMusicTrack();
      } else if (matchesKeyBinding(c, b.resetToTrack.primary, b.resetToTrack.secondary)) {
        this.resetPlayerToTrack();
      } else if (matchesKeyBinding(c, b.instantRestart.primary, b.instantRestart.secondary)) {
        e.preventDefault();
        this.instantRestartRace();
      } else if (matchesKeyBinding(c, b.rewind.primary, b.rewind.secondary)) {
        e.preventDefault();
        this.triggerRewind();
      } else if (matchesKeyBinding(c, b.toggleTuning.primary, b.toggleTuning.secondary)) {
        this.callbacks.onToggleTuning?.();
      } else if (matchesKeyBinding(c, b.toggleTelemetry.primary, b.toggleTelemetry.secondary)) {
        e.preventDefault();
        this.callbacks.onToggleTelemetry?.();
      } else if (matchesKeyBinding(c, b.toggleAiDebug.primary, b.toggleAiDebug.secondary)) {
        e.preventDefault();
        this.setAiDebugVisible(!this.aiDebugVisible);
        this.callbacks.onToggleAiDebug?.();
      } else if (matchesKeyBinding(c, b.toggleGhost.primary, b.toggleGhost.secondary)) {
        const next = !this.showGhost;
        this.setShowGhost(next);
        this.pushCallout(next ? 'BEST GHOST: ON' : 'BEST GHOST: OFF', 'cyan');
        this.callbacks.onToggleGhost?.(next);
      } else if (matchesKeyBinding(c, b.jammer.primary, b.jammer.secondary)) {
        this.triggerEmpJammer();
      }
    }
  };

  private handleKeyUp = (e: KeyboardEvent) => {
    const b = this.controlBindings;
    const c = e.code;
    if (matchesKeyBinding(c, b.throttle.primary, b.throttle.secondary)) this.input.throttle = false;
    if (matchesKeyBinding(c, b.brake.primary, b.brake.secondary)) this.input.brake = false;
    if (matchesKeyBinding(c, b.left.primary, b.left.secondary)) this.input.left = false;
    if (matchesKeyBinding(c, b.right.primary, b.right.secondary)) this.input.right = false;
    if (matchesKeyBinding(c, b.lookLeft.primary, b.lookLeft.secondary)) this.lookLeft = false;
    if (matchesKeyBinding(c, b.lookRight.primary, b.lookRight.secondary)) this.lookRight = false;
    if (matchesKeyBinding(c, b.lookBack.primary, b.lookBack.secondary)) this.lookBack = false;
    if (matchesKeyBinding(c, b.handbrake.primary, b.handbrake.secondary)) this.input.handbrake = false;
    if (matchesKeyBinding(c, b.nitrous.primary, b.nitrous.secondary)) this.input.nitrous = false;
    if (matchesKeyBinding(c, b.speedbreaker.primary, b.speedbreaker.secondary)) this.input.speedbreaker = false;
  };

  private handlePointerDown = (e: PointerEvent) => {
    if (this.mode === 'garage') {
      this.garageDragActive = true;
      this.garageLastPointerX = e.clientX;
    }
  };

  private handlePointerMove = (e: PointerEvent) => {
    if (this.mode === 'garage' && this.garageDragActive) {
      const dx = e.clientX - this.garageLastPointerX;
      this.garageLastPointerX = e.clientX;
      this.garageOrbitAngle -= dx * 0.008;
    }
  };

  private handlePointerUp = () => {
    this.garageDragActive = false;
  };

  private handleContextLost = (e: Event) => {
    e.preventDefault();
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
  };

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    soundEngine.stopRaceLoops();
    musicEngine.stop();

    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleWindowBlur);
    window.removeEventListener('gamepadconnected', this.handleGamepadConnected);
    window.removeEventListener('gamepaddisconnected', this.handleGamepadDisconnected);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    this.renderer.domElement.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);

    this.clearRaceEntities();
    if (this.garageCar) this.garageCar.dispose();
    if (this.garageShowroom) this.garageShowroom.dispose();
    if (this.track) this.track.dispose();
    this.shadowTexture.dispose();
    if (this.heliGroup) {
      this.heliGroup.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.geometry.dispose();
          if (Array.isArray(m.material)) m.material.forEach((mat) => mat.dispose());
          else m.material.dispose();
        }
      });
    }
    this.spikeGeo.dispose();
    this.spikeMat.dispose();
    if (this.flareGeo) {
      this.flareGeo.dispose();
      this.flareGeo = null;
    }
    if (this.flareMat) {
      this.flareMat.dispose();
      this.flareMat = null;
    }
    if (this.skyDomeMesh) {
      this.skyDomeMesh.geometry.dispose();
      const sMat = this.skyDomeMesh.material as THREE.MeshBasicMaterial;
      sMat.dispose();
    }
    if (this.skyTex) this.skyTex.dispose();
    this.rainMesh.geometry.dispose();
    (this.rainMesh.material as THREE.Material).dispose();
    this.particleMesh.geometry.dispose();
    (this.particleMesh.material as THREE.Material).dispose();
    this.skidMesh.geometry.dispose();
    (this.skidMesh.material as THREE.Material).dispose();
    this.speedStreakMesh.geometry.dispose();
    (this.speedStreakMesh.material as THREE.Material).dispose();
    this.nitrousTrail.dispose();
    this.debrisMesh.geometry.dispose();
    (this.debrisMesh.material as THREE.Material).dispose();
    this.shockwaveGeo.dispose();
    for (let i = 0; i < this.shockwavePool.length; i++) {
      this.shockwavePool[i].mat.dispose();
    }
    Object.values(this.raceEnvMaps).forEach((tex) => tex.dispose());
    this.garageEnvMap.dispose();
    if (this.bloomPass) {
      this.bloomPass.dispose();
      this.bloomPass = null;
    }
    if (this.composer) {
      this.composer.dispose();
      this.composer = null;
    }
    if (this.composerRt) {
      this.composerRt.dispose();
      this.composerRt = null;
    }
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
