import { CameraMode, DifficultyOverride } from '../types/game';
import { AiSettings, DEFAULT_AI_SETTINGS } from './aiConfig';
import { AssistSettings, HANDLING_PRESETS, HandlingMode, PhysicsTuningParams } from './physicsConfig';
import { WeatherMode } from './weatherConfig';

export type GraphicsQuality = 'low' | 'medium' | 'high';
export type FpsMode = 30 | 60;
export type TouchControlsMode = 'auto' | 'always' | 'off';
export type TouchControlLayout = 'buttons' | 'wheel' | 'slider' | 'split_pedals';

export interface TouchControlConfig {
  layout: TouchControlLayout;
  swapSides: boolean;
  autoGas: boolean;
  tiltSteer: boolean;
  buttonScale: number; // 0.75..1.35
  buttonOpacity: number; // 0.40..1.0
  steerSensitivity: number; // 0.65..1.75
  haptics: boolean;
}

export const DEFAULT_TOUCH_CONTROL_CONFIG: TouchControlConfig = {
  layout: 'buttons',
  swapSides: false,
  autoGas: false,
  tiltSteer: false,
  buttonScale: 1.0,
  buttonOpacity: 0.88,
  steerSensitivity: 1.05,
  haptics: true,
};

export function normalizeTouchControlConfig(raw?: Partial<TouchControlConfig> | null): TouchControlConfig {
  const def = DEFAULT_TOUCH_CONTROL_CONFIG;
  if (!raw || typeof raw !== 'object') return { ...def };
  const layout: TouchControlLayout =
    raw.layout === 'buttons' || raw.layout === 'wheel' || raw.layout === 'slider' || raw.layout === 'split_pedals'
      ? raw.layout
      : def.layout;
  const clamp = (v: unknown, fallback: number, min: number, max: number) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : fallback;
  return {
    layout,
    swapSides: typeof raw.swapSides === 'boolean' ? raw.swapSides : def.swapSides,
    autoGas: typeof raw.autoGas === 'boolean' ? raw.autoGas : def.autoGas,
    tiltSteer: typeof raw.tiltSteer === 'boolean' ? raw.tiltSteer : def.tiltSteer,
    buttonScale: clamp(raw.buttonScale, def.buttonScale, 0.75, 1.5),
    buttonOpacity: clamp(raw.buttonOpacity, def.buttonOpacity, 0.35, 1.0),
    steerSensitivity: clamp(raw.steerSensitivity, def.steerSensitivity, 0.65, 1.75),
    haptics: typeof raw.haptics === 'boolean' ? raw.haptics : def.haptics,
  };
}

export type HudElementId =
  | 'throttle'
  | 'brake'
  | 'nitrous'
  | 'speedbreaker'
  | 'handbrake'
  | 'jammer'
  | 'steerLeft'
  | 'steerRight'
  | 'steerPad'
  | 'hudMinimap'
  | 'hudTelemetry'
  | 'hudTachometer'
  | 'hudPursuit';

export interface HudElementTransform {
  xPct: number; // 4..96
  yPct: number; // 4..96
  scale: number; // 0.6..2.2
  opacity?: number; // 0.3..1.0
}

export type CustomHudLayout = Partial<Record<HudElementId, HudElementTransform>>;

export interface HudElementMeta {
  id: HudElementId;
  label: string;
  shortLabel: string;
  category: 'Pedals & Boost' | 'Steering' | 'HUD Panels';
  defaultX: number;
  defaultY: number;
  defaultScale: number;
}

export const HUD_ELEMENT_META: Record<HudElementId, HudElementMeta> = {
  throttle: {
    id: 'throttle',
    label: 'Accelerate (GAS)',
    shortLabel: 'GAS',
    category: 'Pedals & Boost',
    defaultX: 90,
    defaultY: 85,
    defaultScale: 1,
  },
  brake: {
    id: 'brake',
    label: 'Brake / Reverse',
    shortLabel: 'BRK',
    category: 'Pedals & Boost',
    defaultX: 77,
    defaultY: 88,
    defaultScale: 1,
  },
  nitrous: {
    id: 'nitrous',
    label: 'Nitrous (NOS)',
    shortLabel: 'NOS',
    category: 'Pedals & Boost',
    defaultX: 77,
    defaultY: 75,
    defaultScale: 1,
  },
  speedbreaker: {
    id: 'speedbreaker',
    label: 'Speedbreaker',
    shortLabel: 'BREAKER',
    category: 'Pedals & Boost',
    defaultX: 90,
    defaultY: 70,
    defaultScale: 1,
  },
  handbrake: {
    id: 'handbrake',
    label: 'Handbrake / Drift',
    shortLabel: 'DRIFT',
    category: 'Steering',
    defaultX: 11,
    defaultY: 73,
    defaultScale: 1,
  },
  jammer: {
    id: 'jammer',
    label: 'EMP Jammer',
    shortLabel: 'EMP',
    category: 'Pedals & Boost',
    defaultX: 77,
    defaultY: 63,
    defaultScale: 1,
  },
  steerLeft: {
    id: 'steerLeft',
    label: 'Steer Left',
    shortLabel: 'LEFT ◀',
    category: 'Steering',
    defaultX: 8,
    defaultY: 87,
    defaultScale: 1,
  },
  steerRight: {
    id: 'steerRight',
    label: 'Steer Right',
    shortLabel: 'RIGHT ▶',
    category: 'Steering',
    defaultX: 19,
    defaultY: 87,
    defaultScale: 1,
  },
  steerPad: {
    id: 'steerPad',
    label: 'Wheel / Slider',
    shortLabel: 'STEER',
    category: 'Steering',
    defaultX: 14,
    defaultY: 85,
    defaultScale: 1,
  },
  hudMinimap: {
    id: 'hudMinimap',
    label: 'Track Minimap',
    shortLabel: 'MAP',
    category: 'HUD Panels',
    defaultX: 9,
    defaultY: 13,
    defaultScale: 1,
  },
  hudTelemetry: {
    id: 'hudTelemetry',
    label: 'Lap & Mission Info',
    shortLabel: 'RACE INFO',
    category: 'HUD Panels',
    defaultX: 25,
    defaultY: 14,
    defaultScale: 1,
  },
  hudTachometer: {
    id: 'hudTachometer',
    label: 'Speed & RPM',
    shortLabel: 'SPEEDO',
    category: 'HUD Panels',
    defaultX: 88,
    defaultY: 54,
    defaultScale: 1,
  },
  hudPursuit: {
    id: 'hudPursuit',
    label: 'Pursuit Scanner',
    shortLabel: 'PURSUIT',
    category: 'HUD Panels',
    defaultX: 83,
    defaultY: 20,
    defaultScale: 1,
  },
};

export const HUD_ELEMENT_IDS = Object.keys(HUD_ELEMENT_META) as HudElementId[];

export function clampHudElementTransform(raw: Partial<HudElementTransform>, base?: HudElementTransform): HudElementTransform {
  const clamp = (v: unknown, fallback: number, min: number, max: number) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : fallback;
  const fallbackX = base?.xPct ?? 50;
  const fallbackY = base?.yPct ?? 50;
  const fallbackScale = base?.scale ?? 1;
  const out: HudElementTransform = {
    xPct: Math.round(clamp(raw.xPct, fallbackX, 4, 96) * 10) / 10,
    yPct: Math.round(clamp(raw.yPct, fallbackY, 4, 96) * 10) / 10,
    scale: Math.round(clamp(raw.scale, fallbackScale, 0.6, 2.2) * 100) / 100,
  };
  if (raw.opacity !== undefined || base?.opacity !== undefined) {
    out.opacity = Math.round(clamp(raw.opacity, base?.opacity ?? 1, 0.3, 1.0) * 100) / 100;
  }
  return out;
}

export function normalizeHudLayout(raw: unknown): CustomHudLayout {
  if (!raw || typeof raw !== 'object') return {};
  const out: CustomHudLayout = {};
  for (const id of HUD_ELEMENT_IDS) {
    const entry = (raw as Record<string, unknown>)[id];
    if (entry && typeof entry === 'object') {
      const meta = HUD_ELEMENT_META[id];
      out[id] = clampHudElementTransform(entry as Partial<HudElementTransform>, {
        xPct: meta.defaultX,
        yPct: meta.defaultY,
        scale: meta.defaultScale,
      });
    }
  }
  return out;
}

export type ControlAction =
  | 'throttle'
  | 'brake'
  | 'left'
  | 'right'
  | 'handbrake'
  | 'nitrous'
  | 'speedbreaker'
  | 'jammer'
  | 'lookLeft'
  | 'lookRight'
  | 'lookBack'
  | 'resetToTrack'
  | 'instantRestart'
  | 'rewind'
  | 'cycleCamera'
  | 'nextMusicTrack'
  | 'toggleTuning'
  | 'toggleTelemetry'
  | 'toggleAiDebug'
  | 'toggleGhost';

export interface KeyBindingPair {
  primary: string;
  secondary?: string;
}

export type ControlBindings = Record<ControlAction, KeyBindingPair>;

export interface GraphicsQualitySpec {
  id: GraphicsQuality;
  label: string;
  description: string;
  pixelRatioCap: number;
  shadowsEnabled: boolean;
  bloomEnabled: boolean;
  rainDensityScale: number;
  particleRateScale: number;
}

export const GRAPHICS_QUALITY_PRESETS: Record<GraphicsQuality, GraphicsQualitySpec> = {
  low: {
    id: 'low',
    label: 'Low',
    description: '1.0x scale, shadows off, bloom off — maximum frame rate.',
    pixelRatioCap: 1.0,
    shadowsEnabled: false,
    bloomEnabled: false,
    rainDensityScale: 0.45,
    particleRateScale: 0.55,
  },
  medium: {
    id: 'medium',
    label: 'Medium',
    description: '1.25x scale, dynamic shadows on, crisp bloom-free rendering for smooth 60 FPS.',
    pixelRatioCap: 1.25,
    shadowsEnabled: true,
    bloomEnabled: false,
    rainDensityScale: 0.72,
    particleRateScale: 0.8,
  },
  high: {
    id: 'high',
    label: 'High',
    description: 'Up to 2.0x Retina scale, full shadows, bloom & dense FX.',
    pixelRatioCap: 2.0,
    shadowsEnabled: true,
    bloomEnabled: true,
    rainDensityScale: 1.0,
    particleRateScale: 1.0,
  },
};

export interface FpsModeSpec {
  id: FpsMode;
  label: string;
  badge: string;
  description: string;
}

export const FPS_MODE_SPECS: Record<FpsMode, FpsModeSpec> = {
  30: {
    id: 30,
    label: '30 FPS',
    badge: 'SMOOTH LOCK',
    description: 'Locked 30 FPS cadence with full 120Hz physics & half GPU load for steady frame pacing.',
  },
  60: {
    id: 60,
    label: '60 FPS',
    badge: 'ULTRA SMOOTH',
    description: 'Locked 60 FPS high-response rendering with crisp camera tracking & minimal latency.',
  },
};

export function normalizeFpsMode(v: unknown): FpsMode {
  return v === 30 ? 30 : 60;
}

export interface CameraModeSpec {
  id: CameraMode;
  label: string;
  shortLabel: string;
  description: string;
  isFirstPerson: boolean;
  baseDist: number;
  speedDistAdd: number;
  baseHeight: number;
  lookAhead: number;
  lookY: number;
  baseFov: number;
  mountAhead: number;
  mountY: number;
}

export const CAMERA_MODE_ORDER: CameraMode[] = [
  'chase_far',
  'chase_wide',
  'hood',
  'bumper',
  'chase_close',
];

export const CAMERA_MODE_SPECS: Record<CameraMode, CameraModeSpec> = {
  chase_far: {
    id: 'chase_far',
    label: 'Chase Standard',
    shortLabel: 'CHASE',
    description: 'Pulled-back chase cam with clear corner & traffic visibility.',
    isFirstPerson: false,
    baseDist: 8.1,
    speedDistAdd: 1.65,
    baseHeight: 2.86,
    lookAhead: 25,
    lookY: 1.18,
    baseFov: 65,
    mountAhead: 0,
    mountY: 0,
  },
  chase_wide: {
    id: 'chase_wide',
    label: 'Chase Wide',
    shortLabel: 'WIDE',
    description: 'Extra-far panoramic chase cam for maximum road & cop awareness.',
    isFirstPerson: false,
    baseDist: 9.85,
    speedDistAdd: 1.95,
    baseHeight: 3.38,
    lookAhead: 28,
    lookY: 1.24,
    baseFov: 67,
    mountAhead: 0,
    mountY: 0,
  },
  chase_close: {
    id: 'chase_close',
    label: 'Chase Close',
    shortLabel: 'CLOSE',
    description: 'Tighter pursuit chase cam for classic up-close speed.',
    isFirstPerson: false,
    baseDist: 6.1,
    speedDistAdd: 1.15,
    baseHeight: 2.26,
    lookAhead: 21,
    lookY: 1.04,
    baseFov: 64,
    mountAhead: 0,
    mountY: 0,
  },
  hood: {
    id: 'hood',
    label: 'Bonnet Cam',
    shortLabel: 'BONNET',
    description: 'Low forward bonnet view with wide apex & nose sightlines.',
    isFirstPerson: true,
    baseDist: 0,
    speedDistAdd: 0,
    baseHeight: 1.08,
    lookAhead: 27,
    lookY: 0.90,
    baseFov: 71,
    mountAhead: 1.32,
    mountY: 1.08,
  },
  bumper: {
    id: 'bumper',
    label: 'Bumper Cam',
    shortLabel: 'BUMP',
    description: 'Asphalt-level nose cam for pure high-speed sensation.',
    isFirstPerson: true,
    baseDist: 0,
    speedDistAdd: 0,
    baseHeight: 0.58,
    lookAhead: 26,
    lookY: 0.64,
    baseFov: 73,
    mountAhead: 2.4,
    mountY: 0.58,
  },
};

export function normalizeCameraMode(v: unknown): CameraMode {
  if (v === 'pov') return 'hood';
  return typeof v === 'string' && v in CAMERA_MODE_SPECS ? (v as CameraMode) : 'chase_far';
}

export function getNextCameraMode(current: CameraMode): CameraMode {
  const idx = CAMERA_MODE_ORDER.indexOf(current);
  return CAMERA_MODE_ORDER[(idx >= 0 ? idx + 1 : 0) % CAMERA_MODE_ORDER.length];
}

export function getDefaultControlBindings(aeLookEnabled = false): ControlBindings {
  return {
    throttle: { primary: 'ArrowUp', secondary: 'KeyW' },
    brake: { primary: 'ArrowDown', secondary: 'KeyS' },
    left: aeLookEnabled ? { primary: 'ArrowLeft' } : { primary: 'KeyA', secondary: 'ArrowLeft' },
    right: aeLookEnabled ? { primary: 'ArrowRight' } : { primary: 'KeyD', secondary: 'ArrowRight' },
    handbrake: { primary: 'Space' },
    nitrous: { primary: 'ShiftLeft', secondary: 'ShiftRight' },
    speedbreaker: { primary: 'KeyX', secondary: 'KeyB' },
    jammer: { primary: 'KeyF', secondary: 'KeyJ' },
    lookLeft: aeLookEnabled ? { primary: 'KeyA' } : { primary: 'KeyQ' },
    lookRight: { primary: 'KeyE' },
    lookBack: { primary: 'KeyL' },
    resetToTrack: { primary: 'KeyR' },
    instantRestart: { primary: 'Backspace' },
    rewind: { primary: 'KeyZ' },
    cycleCamera: { primary: 'KeyC', secondary: 'KeyV' },
    nextMusicTrack: { primary: 'KeyM' },
    toggleTuning: { primary: 'KeyT' },
    toggleTelemetry: { primary: 'F3', secondary: 'Backquote' },
    toggleAiDebug: { primary: 'F4' },
    toggleGhost: { primary: 'KeyG' },
  };
}

export const CONTROL_ACTION_LABELS: { action: ControlAction; label: string; category: 'Driving' | 'Camera & Tools' }[] = [
  { action: 'throttle', label: 'Throttle / Gas', category: 'Driving' },
  { action: 'brake', label: 'Brake / Reverse', category: 'Driving' },
  { action: 'left', label: 'Steer Left', category: 'Driving' },
  { action: 'right', label: 'Steer Right', category: 'Driving' },
  { action: 'handbrake', label: 'Handbrake / Drift', category: 'Driving' },
  { action: 'nitrous', label: 'Nitrous Boost (NOS)', category: 'Driving' },
  { action: 'speedbreaker', label: 'Speedbreaker Slow-Mo', category: 'Driving' },
  { action: 'jammer', label: 'EMP Jammer (Police Escape)', category: 'Driving' },
  { action: 'resetToTrack', label: 'Reset Car to Road', category: 'Driving' },
  { action: 'rewind', label: '5s Rewind', category: 'Driving' },
  { action: 'instantRestart', label: 'Instant Restart Event', category: 'Driving' },
  { action: 'cycleCamera', label: 'Cycle Camera', category: 'Camera & Tools' },
  { action: 'lookLeft', label: 'Look Left', category: 'Camera & Tools' },
  { action: 'lookRight', label: 'Look Right', category: 'Camera & Tools' },
  { action: 'lookBack', label: 'Look Back', category: 'Camera & Tools' },
  { action: 'nextMusicTrack', label: 'Next Music Track', category: 'Camera & Tools' },
  { action: 'toggleTuning', label: 'Live Physics Tuning', category: 'Camera & Tools' },
  { action: 'toggleTelemetry', label: 'Performance Monitor', category: 'Camera & Tools' },
  { action: 'toggleAiDebug', label: 'Rival Path Overlay', category: 'Camera & Tools' },
  { action: 'toggleGhost', label: 'Toggle Best Ghost Car', category: 'Camera & Tools' },
];

export function formatKeyCode(code?: string): string {
  if (!code) return '--';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  switch (code) {
    case 'ArrowUp':
      return '↑';
    case 'ArrowDown':
      return '↓';
    case 'ArrowLeft':
      return '←';
    case 'ArrowRight':
      return '→';
    case 'Space':
      return 'Space';
    case 'ShiftLeft':
      return 'L-Shift';
    case 'ShiftRight':
      return 'R-Shift';
    case 'ControlLeft':
      return 'L-Ctrl';
    case 'ControlRight':
      return 'R-Ctrl';
    case 'Backquote':
      return '`';
    case 'Backspace':
      return 'Bksp';
    case 'Enter':
      return 'Enter';
    default:
      return code;
  }
}

export interface AudioSettings {
  masterVolume: number;
  musicVolume: number;
  engineVolume: number;
  sfxVolume: number;
  environmentVolume: number;
  policeVolume: number;
  masterMuted: boolean;
  musicMuted: boolean;
}

export function getDefaultAudioSettings(): AudioSettings {
  return {
    masterVolume: 0.85,
    musicVolume: 0.85,
    engineVolume: 0.78,
    sfxVolume: 0.88,
    environmentVolume: 0.82,
    policeVolume: 0.85,
    masterMuted: false,
    musicMuted: false,
  };
}

function clampUnitVolume(v: unknown, fallback: number): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return fallback;
  return Math.max(0, Math.min(1, v));
}

export function normalizeAudioSettings(raw?: Partial<AudioSettings> | null): AudioSettings {
  const def = getDefaultAudioSettings();
  if (!raw || typeof raw !== 'object') return def;
  return {
    masterVolume: clampUnitVolume(raw.masterVolume, def.masterVolume),
    musicVolume: clampUnitVolume(raw.musicVolume, def.musicVolume),
    engineVolume: clampUnitVolume(raw.engineVolume, def.engineVolume),
    sfxVolume: clampUnitVolume(raw.sfxVolume, def.sfxVolume),
    environmentVolume: clampUnitVolume(raw.environmentVolume, def.environmentVolume),
    policeVolume: clampUnitVolume(raw.policeVolume, def.policeVolume),
    masterMuted: typeof raw.masterMuted === 'boolean' ? raw.masterMuted : def.masterMuted,
    musicMuted: typeof raw.musicMuted === 'boolean' ? raw.musicMuted : def.musicMuted,
  };
}

export interface PersistedDriverSettings {
  handlingMode: HandlingMode;
  difficultyMode: DifficultyOverride;
  assists: AssistSettings;
  tuning: PhysicsTuningParams;
  aiSettings: AiSettings;
  weatherMode: WeatherMode;
  dynamicDayNight: boolean;
  policeEnabled: boolean;
  showGhost: boolean;
  skipCountdownOnRestart: boolean;
  graphicsQuality: GraphicsQuality;
  fpsMode: FpsMode;
  cameraMode: CameraMode;
  touchControlsMode: TouchControlsMode;
  touchControls: TouchControlConfig;
  hudLayout: CustomHudLayout;
  controlBindings: ControlBindings;
  audio: AudioSettings;
}

const SETTINGS_STORAGE_KEY = 'blacklist_rockport_u1_settings_v1';

export function getDefaultDriverSettings(aeLookEnabled = false): PersistedDriverSettings {
  const preset = HANDLING_PRESETS.balanced;
  return {
    handlingMode: 'balanced',
    difficultyMode: 'auto',
    assists: { ...preset.defaultAssists },
    tuning: { ...preset.tuning },
    aiSettings: { ...DEFAULT_AI_SETTINGS },
    weatherMode: 'auto',
    dynamicDayNight: true,
    policeEnabled: true,
    showGhost: true,
    skipCountdownOnRestart: false,
    graphicsQuality: 'medium',
    fpsMode: 60,
    cameraMode: 'chase_far',
    touchControlsMode: 'auto',
    touchControls: { ...DEFAULT_TOUCH_CONTROL_CONFIG },
    hudLayout: {},
    controlBindings: getDefaultControlBindings(aeLookEnabled),
    audio: getDefaultAudioSettings(),
  };
}

export function loadDriverSettings(aeLookEnabled = false): PersistedDriverSettings {
  const defaults = getDefaultDriverSettings(aeLookEnabled);
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<PersistedDriverSettings>;
    const mode: HandlingMode =
      parsed.handlingMode && parsed.handlingMode in HANDLING_PRESETS ? parsed.handlingMode : 'balanced';
    const difficultyMode: DifficultyOverride =
      parsed.difficultyMode === 'auto' ||
      parsed.difficultyMode === 'Easy' ||
      parsed.difficultyMode === 'Medium' ||
      parsed.difficultyMode === 'Hard' ||
      parsed.difficultyMode === 'Expert'
        ? parsed.difficultyMode
        : 'auto';
    const preset = HANDLING_PRESETS[mode];
    const quality: GraphicsQuality =
      parsed.graphicsQuality && parsed.graphicsQuality in GRAPHICS_QUALITY_PRESETS
        ? parsed.graphicsQuality
        : 'medium';
    const touchMode: TouchControlsMode =
      parsed.touchControlsMode === 'auto' || parsed.touchControlsMode === 'always' || parsed.touchControlsMode === 'off'
        ? parsed.touchControlsMode
        : 'auto';
    const weatherMode: WeatherMode =
      parsed.weatherMode === 'auto' || parsed.weatherMode === 'clear' || parsed.weatherMode === 'rain' || parsed.weatherMode === 'fog'
        ? parsed.weatherMode
        : 'auto';

    const mergedBindings: ControlBindings = { ...defaults.controlBindings, ...(parsed.controlBindings ?? {}) };
    if (
      !aeLookEnabled &&
      mergedBindings.left.primary === 'ArrowLeft' &&
      !mergedBindings.left.secondary &&
      mergedBindings.right.primary === 'ArrowRight' &&
      !mergedBindings.right.secondary &&
      mergedBindings.lookLeft.primary === 'KeyA'
    ) {
      mergedBindings.left = { ...defaults.controlBindings.left };
      mergedBindings.right = { ...defaults.controlBindings.right };
      mergedBindings.lookLeft = { ...defaults.controlBindings.lookLeft };
    }

    const rawAssists = (parsed.assists ?? {}) as Partial<AssistSettings>;
    const normalizedAssists: AssistSettings = {
      abs: typeof rawAssists.abs === 'boolean' ? rawAssists.abs : preset.defaultAssists.abs,
      racingLine:
        typeof rawAssists.racingLine === 'boolean'
          ? rawAssists.racingLine
          : preset.defaultAssists.racingLine,
    };

    return {
      handlingMode: mode,
      difficultyMode,
      assists: normalizedAssists,
      tuning: { ...preset.tuning, ...(parsed.tuning ?? {}) },
      aiSettings: { ...DEFAULT_AI_SETTINGS },
      weatherMode,
      dynamicDayNight: parsed.dynamicDayNight ?? true,
      policeEnabled: parsed.policeEnabled ?? true,
      showGhost: parsed.showGhost ?? true,
      skipCountdownOnRestart: parsed.skipCountdownOnRestart ?? false,
      graphicsQuality: quality,
      fpsMode: normalizeFpsMode(parsed.fpsMode),
      cameraMode: normalizeCameraMode(parsed.cameraMode),
      touchControlsMode: touchMode,
      touchControls: normalizeTouchControlConfig(parsed.touchControls),
      hudLayout: normalizeHudLayout(parsed.hudLayout),
      controlBindings: mergedBindings,
      audio: normalizeAudioSettings(parsed.audio),
    };
  } catch {
    return defaults;
  }
}

export function saveDriverSettings(settings: PersistedDriverSettings): void {
  try {
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // ignore storage quota errors
  }
}
