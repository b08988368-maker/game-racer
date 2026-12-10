import React, { useEffect, useState } from 'react';
import {
  Check,
  CloudRain,
  Copy,
  Download,
  Gamepad2,
  Ghost,
  Keyboard,
  Monitor,
  Move,
  Music,
  Play,
  RotateCcw,
  Shield,
  Sliders,
  Smartphone,
  Sun,
  Trophy,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { soundEngine } from '../audio/soundEngine';
import {
  ASSIST_LABELS,
  HANDLING_PRESETS,
  HandlingMode,
} from '../config/physicsConfig';
import {
  AudioSettings,
  CAMERA_MODE_ORDER,
  CAMERA_MODE_SPECS,
  CONTROL_ACTION_LABELS,
  ControlAction,
  ControlBindings,
  DEFAULT_TOUCH_CONTROL_CONFIG,
  formatKeyCode,
  FPS_MODE_SPECS,
  FpsMode,
  GRAPHICS_QUALITY_PRESETS,
  GraphicsQuality,
  TouchControlConfig,
  TouchControlLayout,
  TouchControlsMode,
} from '../config/settingsConfig';
import { WEATHER_MODE_OPTIONS, WeatherMode } from '../config/weatherConfig';
import { formatTimeMs, TRACKS } from '../data/gameData';
import {
  exportGhostShareCode,
  GhostRunData,
  importGhostShareCode,
  loadAllGhosts,
  loadOfflineTrackRecords,
  TrackBestRecord,
} from '../three/ghostAndRewind';
import { AssistSettings, CameraMode, DifficultyOverride } from '../types/game';

interface Props {
  graphicsQuality: GraphicsQuality;
  fpsMode: FpsMode;
  cameraMode: CameraMode;
  touchControlsMode: TouchControlsMode;
  touchControls?: TouchControlConfig;
  difficultyMode: DifficultyOverride;
  handlingMode: HandlingMode;
  assists: AssistSettings;
  controlBindings: ControlBindings;
  showGhost: boolean;
  skipCountdownOnRestart: boolean;
  weatherMode: WeatherMode;
  dynamicDayNight: boolean;
  policeEnabled: boolean;
  aeLookEnabled: boolean;
  audioSettings: AudioSettings;
  gamepadConnected: boolean;
  gamepadId: string | null;
  customizedHudCount?: number;
  onOpenHudEditor?: () => void;
  onResetHudLayout?: () => void;
  onChangeGraphicsQuality: (q: GraphicsQuality) => void;
  onChangeFpsMode: (fps: FpsMode) => void;
  onChangeCameraMode: (mode: CameraMode) => void;
  onChangeTouchControlsMode: (m: TouchControlsMode) => void;
  onUpdateTouchControls?: (patch: Partial<TouchControlConfig>) => void;
  onResetTouchControls?: () => void;
  onChangeDifficultyMode: (d: DifficultyOverride) => void;
  onSelectHandlingMode: (m: HandlingMode) => void;
  onToggleAssist: (k: keyof AssistSettings) => void;
  onUpdateBinding: (action: ControlAction, slot: 'primary' | 'secondary', code: string | undefined) => void;
  onResetBindings: () => void;
  onToggleShowGhost: () => void;
  onToggleSkipCountdown: () => void;
  onChangeWeatherMode: (w: WeatherMode) => void;
  onToggleDynamicDayNight: () => void;
  onTogglePoliceEnabled: () => void;
  onToggleAeLook: () => void;
  onUpdateAudioSettings: (patch: Partial<AudioSettings>) => void;
  onResetAudioSettings: () => void;
  onCapturingChange?: (capturing: boolean) => void;
  onClose: () => void;
}

type SettingsTab = 'display' | 'audio' | 'records' | 'controls';

export const SettingsModal: React.FC<Props> = ({
  graphicsQuality,
  fpsMode,
  cameraMode,
  touchControlsMode,
  touchControls = DEFAULT_TOUCH_CONTROL_CONFIG,
  difficultyMode,
  handlingMode,
  assists,
  controlBindings,
  showGhost,
  skipCountdownOnRestart,
  weatherMode,
  dynamicDayNight,
  policeEnabled,
  aeLookEnabled,
  audioSettings,
  gamepadConnected,
  gamepadId,
  customizedHudCount = 0,
  onOpenHudEditor,
  onResetHudLayout,
  onChangeGraphicsQuality,
  onChangeFpsMode,
  onChangeCameraMode,
  onChangeTouchControlsMode,
  onUpdateTouchControls,
  onResetTouchControls,
  onChangeDifficultyMode,
  onSelectHandlingMode,
  onToggleAssist,
  onUpdateBinding,
  onResetBindings,
  onToggleShowGhost,
  onToggleSkipCountdown,
  onChangeWeatherMode,
  onToggleDynamicDayNight,
  onTogglePoliceEnabled,
  onToggleAeLook,
  onUpdateAudioSettings,
  onResetAudioSettings,
  onCapturingChange,
  onClose,
}) => {
  const [tab, setTab] = useState<SettingsTab>(() => {
    if (typeof window !== 'undefined' && (window.matchMedia?.('(pointer: coarse)').matches || window.innerWidth < 768)) {
      return 'controls';
    }
    return 'display';
  });
  const [listening, setListening] = useState<{ action: ControlAction; slot: 'primary' | 'secondary' } | null>(null);
  const [ghostImportRaw, setGhostImportRaw] = useState('');
  const [ghostFeedback, setGhostFeedback] = useState<{ ok: boolean; msg: string } | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [recordsRefresh, setRecordsRefresh] = useState(0);
  const [gyroStatus, setGyroStatus] = useState<string | null>(null);

  const offlineRecords: TrackBestRecord[] = Object.values(loadOfflineTrackRecords()).sort((a, b) =>
    a.trackId.localeCompare(b.trackId),
  );
  const savedGhosts: Record<string, GhostRunData> = loadAllGhosts();
  void recordsRefresh;

  useEffect(() => {
    onCapturingChange?.(Boolean(listening));
    return () => onCapturingChange?.(false);
  }, [listening, onCapturingChange]);

  useEffect(() => {
    if (!listening) return;
    const handleCapture = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.code === 'Escape') {
        setListening(null);
        return;
      }
      onUpdateBinding(listening.action, listening.slot, e.code);
      setListening(null);
      soundEngine.triggerUiClick();
    };
    window.addEventListener('keydown', handleCapture, true);
    return () => window.removeEventListener('keydown', handleCapture, true);
  }, [listening, onUpdateBinding]);

  const drivingActions = CONTROL_ACTION_LABELS.filter((a) => a.category === 'Driving');
  const toolActions = CONTROL_ACTION_LABELS.filter((a) => a.category === 'Camera & Tools');

  const handleCopyGhost = async (key: string, ghost: GhostRunData) => {
    try {
      const code = exportGhostShareCode(ghost);
      await navigator.clipboard.writeText(code);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      setGhostFeedback({ ok: false, msg: 'Clipboard unavailable in this browser context.' });
    }
  };

  const handleImportGhost = () => {
    const res = importGhostShareCode(ghostImportRaw);
    if (res.ok) {
      soundEngine.triggerUpgradeClunk();
      setGhostImportRaw('');
      setRecordsRefresh((n) => n + 1);
      const trackName = TRACKS.find((t) => t.id === res.data.trackId)?.name ?? res.data.trackId;
      setGhostFeedback({
        ok: true,
        msg: `Imported ghost for ${trackName} (${res.data.mode.toUpperCase()} · ${formatTimeMs(res.data.timeMs)})`,
      });
    } else {
      setGhostFeedback({ ok: false, msg: res.error });
    }
  };

  const handleToggleTiltSteer = async () => {
    soundEngine.triggerUiClick();
    if (!touchControls.tiltSteer) {
      const DeviceOrient = typeof window !== 'undefined'
        ? (window.DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> } | undefined)
        : undefined;
      if (DeviceOrient && typeof DeviceOrient.requestPermission === 'function') {
        try {
          const perm = await DeviceOrient.requestPermission();
          if (perm !== 'granted') {
            setGyroStatus('Motion sensor permission denied by browser.');
            return;
          }
          setGyroStatus('Tilt sensor permission granted.');
        } catch {
          setGyroStatus('Motion sensor permission required on iOS Safari.');
          return;
        }
      } else {
        setGyroStatus('Tilt steering active when driving.');
      }
      onUpdateTouchControls?.({ tiltSteer: true });
    } else {
      setGyroStatus(null);
      onUpdateTouchControls?.({ tiltSteer: false });
    }
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#06070A]/82 p-2.5 sm:p-4">
      <div className="w-full max-w-2xl max-h-[92dvh] flex flex-col nfs-chamfer nfs-carbon-bg border border-amber-400/45 border-t-2 border-t-amber-400 shadow-2xl overflow-hidden">
        <div className="h-1.5 w-full nfs-hazard-stripe border-b border-white/10 shrink-0" />

        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3 bg-[#0A0C11] border-b border-white/12 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <Sliders className="w-5 h-5 text-amber-400 shrink-0" />
            <div className="min-w-0">
              <h2 className="font-display italic uppercase tracking-wider text-lg sm:text-xl font-bold text-white leading-none truncate">
                Driver &amp; System Settings
              </h2>
              <p className="text-[11px] font-mono-tabular text-slate-400 mt-0.5 truncate">
                Saved locally · Handling, Touch Layouts, Audio Mix &amp; Controls
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              soundEngine.triggerUiClick();
              onClose();
            }}
            className="min-w-[40px] min-h-[40px] flex items-center justify-center nfs-chamfer-sm bg-white/8 hover:bg-white/16 border border-white/15 text-slate-300 hover:text-white cursor-pointer shrink-0"
            aria-label="Close Settings"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Sub-Tabs */}
        <div className="flex items-center gap-2 px-4 sm:px-5 pt-2.5 pb-2 bg-[#0D1017] border-b border-white/10 overflow-x-auto shrink-0">
          <button
            type="button"
            onClick={() => {
              soundEngine.triggerUiClick();
              setTab('display');
            }}
            className={`min-h-[38px] px-3 py-1.5 nfs-chamfer-sm font-display uppercase tracking-wider font-bold text-xs flex items-center gap-1.5 border cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
              tab === 'display'
                ? 'bg-amber-400 text-black border-amber-300'
                : 'bg-[#141822] text-slate-300 border-white/15 hover:text-white'
            }`}
          >
            <Monitor className="w-3.5 h-3.5" />
            <span>Graphics &amp; Handling</span>
          </button>
          <button
            type="button"
            onClick={() => {
              soundEngine.triggerUiClick();
              setTab('audio');
            }}
            className={`min-h-[38px] px-3 py-1.5 nfs-chamfer-sm font-display uppercase tracking-wider font-bold text-xs flex items-center gap-1.5 border cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
              tab === 'audio'
                ? 'bg-amber-400 text-black border-amber-300'
                : 'bg-[#141822] text-slate-300 border-white/15 hover:text-white'
            }`}
          >
            <Volume2 className="w-3.5 h-3.5" />
            <span>Audio &amp; Mix</span>
          </button>
          <button
            type="button"
            onClick={() => {
              soundEngine.triggerUiClick();
              setTab('records');
            }}
            className={`min-h-[38px] px-3 py-1.5 nfs-chamfer-sm font-display uppercase tracking-wider font-bold text-xs flex items-center gap-1.5 border cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
              tab === 'records'
                ? 'bg-amber-400 text-black border-amber-300'
                : 'bg-[#141822] text-slate-300 border-white/15 hover:text-white'
            }`}
          >
            <Ghost className="w-3.5 h-3.5" />
            <span>Ghosts &amp; Records</span>
          </button>
          <button
            type="button"
            onClick={() => {
              soundEngine.triggerUiClick();
              setTab('controls');
            }}
            className={`min-h-[38px] px-3 py-1.5 nfs-chamfer-sm font-display uppercase tracking-wider font-bold text-xs flex items-center gap-1.5 border cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
              tab === 'controls'
                ? 'bg-amber-400 text-black border-amber-300'
                : 'bg-[#141822] text-slate-300 border-white/15 hover:text-white'
            }`}
          >
            <Keyboard className="w-3.5 h-3.5" />
            <span>Touch &amp; Controls</span>
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {tab === 'display' ? (
            <>
              {/* Graphics Quality */}
              <section className="space-y-2">
                <div className="text-xs font-display uppercase tracking-wider font-bold text-amber-400">
                  Graphics Quality
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {(['low', 'medium', 'high'] as GraphicsQuality[]).map((qKey) => {
                    const spec = GRAPHICS_QUALITY_PRESETS[qKey];
                    const active = graphicsQuality === qKey;
                    return (
                      <button
                        key={qKey}
                        type="button"
                        onClick={() => {
                          soundEngine.triggerUiClick();
                          onChangeGraphicsQuality(qKey);
                        }}
                        className={`text-left p-3 nfs-chamfer-sm border transition-colors cursor-pointer ${
                          active
                            ? 'bg-amber-400/15 border-amber-400 text-white'
                            : 'bg-[#0C0F16] border-white/12 text-slate-300 hover:border-white/30'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-display uppercase font-bold text-sm">{spec.label}</span>
                          {active && (
                            <span className="text-[10px] font-mono-tabular uppercase font-bold text-amber-300">
                              ACTIVE
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-400 mt-1 leading-snug">{spec.description}</p>
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* Frame Rate Mode (30 FPS / 60 FPS) */}
              <section className="space-y-2 pt-3 border-t border-white/10">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-display uppercase tracking-wider font-bold text-cyan-300">
                    Frame Rate Mode (30 / 60 FPS)
                  </div>
                  <span className="text-[10px] font-mono-tabular text-slate-400">
                    120Hz Physics Always Active
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {([30, 60] as FpsMode[]).map((modeVal) => {
                    const spec = FPS_MODE_SPECS[modeVal];
                    const active = fpsMode === modeVal;
                    return (
                      <button
                        key={modeVal}
                        type="button"
                        onClick={() => {
                          soundEngine.triggerUiClick();
                          onChangeFpsMode(modeVal);
                        }}
                        className={`text-left p-3 nfs-chamfer-sm border transition-colors cursor-pointer ${
                          active
                            ? 'bg-cyan-500/18 border-cyan-400 text-white'
                            : 'bg-[#0C0F16] border-white/12 text-slate-300 hover:border-white/30'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="font-display uppercase font-bold text-sm">{spec.label}</span>
                            <span className="text-[9px] font-mono-tabular uppercase px-1.5 py-0.5 bg-white/8 text-cyan-200 border border-white/12">
                              {spec.badge}
                            </span>
                          </div>
                          {active && (
                            <span className="text-[10px] font-mono-tabular uppercase font-bold text-cyan-300">
                              ACTIVE
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-400 mt-1 leading-snug">{spec.description}</p>
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* Camera View / POV */}
              <section className="space-y-2 pt-3 border-t border-white/10">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-display uppercase tracking-wider font-bold text-amber-400">
                    Camera View / POV
                  </div>
                  <span className="text-[10px] font-mono-tabular text-slate-400">
                    Cycle in-race with [{formatKeyCode(controlBindings.cycleCamera.primary)}]
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {CAMERA_MODE_ORDER.map((modeId) => {
                    const spec = CAMERA_MODE_SPECS[modeId];
                    const active = cameraMode === modeId;
                    return (
                      <button
                        key={modeId}
                        type="button"
                        onClick={() => {
                          soundEngine.triggerUiClick();
                          onChangeCameraMode(modeId);
                        }}
                        className={`text-left p-2.5 nfs-chamfer-sm border transition-colors cursor-pointer ${
                          active
                            ? 'bg-amber-400/18 border-amber-400 text-white'
                            : 'bg-[#0C0F16] border-white/12 text-slate-300 hover:border-white/30'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-display uppercase font-bold text-xs">{spec.label}</span>
                          <span
                            className={`text-[9px] font-mono-tabular uppercase px-1.5 py-0.5 border ${
                              active
                                ? 'bg-amber-400 text-black border-amber-300 font-bold'
                                : 'bg-white/6 text-slate-400 border-white/12'
                            }`}
                          >
                            {spec.shortLabel}
                          </span>
                        </div>
                        <p className="text-[10px] text-slate-400 mt-1 leading-tight">{spec.description}</p>
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* Touch Controls */}
              <section className="space-y-2 pt-3 border-t border-white/10">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-display uppercase tracking-wider font-bold text-cyan-300">
                    <Smartphone className="w-3.5 h-3.5" />
                    <span>On-Screen Touch Controls</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.triggerUiClick();
                      setTab('controls');
                    }}
                    className="px-2 py-0.5 nfs-chamfer-sm bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/50 text-[10px] font-display uppercase tracking-wider font-bold text-cyan-200 cursor-pointer"
                  >
                    Customize Layout
                  </button>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'auto', label: 'Auto (Mobile)', desc: 'Shows on touch viewports' },
                      { id: 'always', label: 'Always On', desc: 'Visible on all screen sizes' },
                      { id: 'off', label: 'Off', desc: 'Hide touch buttons completely' },
                    ] as { id: TouchControlsMode; label: string; desc: string }[]
                  ).map((opt) => {
                    const active = touchControlsMode === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          soundEngine.triggerUiClick();
                          onChangeTouchControlsMode(opt.id);
                        }}
                        className={`text-left p-2.5 nfs-chamfer-sm border transition-colors cursor-pointer ${
                          active
                            ? 'bg-cyan-500/18 border-cyan-400 text-white'
                            : 'bg-[#0C0F16] border-white/12 text-slate-300 hover:border-white/30'
                        }`}
                      >
                        <div className="font-display uppercase font-bold text-xs">{opt.label}</div>
                        <div className="text-[10px] text-slate-400 mt-0.5 leading-tight">{opt.desc}</div>
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* Race Difficulty Override */}
              <section className="space-y-2.5 pt-3 border-t border-white/10">
                <div className="flex items-center justify-between text-xs font-display uppercase tracking-wider font-bold text-orange-400">
                  <span>Race Difficulty Override</span>
                  <span className="text-[10px] font-mono-tabular text-slate-400 font-normal">
                    Controls AI pace, oncoming lanes, wall/damage drag &amp; rewinds
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {(
                    [
                      { id: 'auto', label: 'Auto (Track)', desc: 'Follows event or Blacklist tier', tone: 'amber' },
                      { id: 'Medium', label: 'Medium', desc: 'Balanced pack · 3 rewinds', tone: 'amber' },
                      { id: 'Hard', label: 'Hard (+25%)', desc: '1 rewind · wall drag · oncoming', tone: 'orange' },
                      { id: 'Expert', label: 'Expert (+50%)', desc: '0 rewinds · totaled wreck · ruthless AI', tone: 'red' },
                    ] as { id: DifficultyOverride; label: string; desc: string; tone: string }[]
                  ).map((opt) => {
                    const active = difficultyMode === opt.id;
                    const activeCls =
                      opt.tone === 'red'
                        ? 'bg-red-500/22 border-red-500 text-white'
                        : opt.tone === 'orange'
                          ? 'bg-orange-500/22 border-orange-400 text-white'
                          : 'bg-amber-400/20 border-amber-400 text-white';
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          soundEngine.triggerUiClick();
                          onChangeDifficultyMode(opt.id);
                        }}
                        className={`text-left p-2.5 nfs-chamfer-sm border transition-colors cursor-pointer ${
                          active
                            ? activeCls
                            : 'bg-[#0C0F16] border-white/12 text-slate-300 hover:border-white/30'
                        }`}
                      >
                        <div className="font-display uppercase font-bold text-xs">{opt.label}</div>
                        <div className="text-[10px] text-slate-400 mt-0.5 leading-tight">{opt.desc}</div>
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* Handling Mode & Assists */}
              <section className="space-y-2.5 pt-3 border-t border-white/10">
                <div className="text-xs font-display uppercase tracking-wider font-bold text-amber-400">
                  Default Handling Mode &amp; Assists
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {(['arcade', 'balanced', 'sim_lite'] as HandlingMode[]).map((mKey) => {
                    const m = HANDLING_PRESETS[mKey];
                    const active = handlingMode === mKey;
                    return (
                      <button
                        key={mKey}
                        type="button"
                        onClick={() => {
                          soundEngine.triggerUiClick();
                          onSelectHandlingMode(mKey);
                        }}
                        className={`p-2.5 nfs-chamfer-sm border text-left transition-colors cursor-pointer ${
                          active
                            ? 'bg-amber-400 text-black border-amber-300'
                            : 'bg-[#0C0F16] text-slate-200 border-white/12 hover:border-amber-400/50'
                        }`}
                      >
                        <div className="font-display uppercase font-bold text-xs">{m.label}</div>
                        <div className={`text-[10px] mt-0.5 leading-tight ${active ? 'text-black/80' : 'text-slate-400'}`}>
                          {m.tagline}
                        </div>
                      </button>
                    );
                  })}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                  {ASSIST_LABELS.map((item) => {
                    const enabled = assists[item.key];
                    return (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() => {
                          soundEngine.triggerUiClick();
                          onToggleAssist(item.key);
                        }}
                        className="text-left px-3 py-2 nfs-chamfer-sm bg-[#0C0F16] hover:bg-[#131823] border border-white/12 flex items-center justify-between gap-2 cursor-pointer"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-white truncate">{item.label}</div>
                          <div className="text-[10px] text-slate-400 leading-tight">{item.explanation}</div>
                        </div>
                        <span
                          className={`shrink-0 px-2 py-0.5 text-[10px] font-mono-tabular font-bold uppercase nfs-chamfer-sm border ${
                            enabled
                              ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-300'
                              : 'bg-white/6 border-white/15 text-slate-400'
                          }`}
                        >
                          {enabled ? 'ON' : 'OFF'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* Atmosphere, Dynamic Weather & Police */}
              <section className="space-y-2.5 pt-3 border-t border-white/10">
                <div className="flex items-center gap-2 text-xs font-display uppercase tracking-wider font-bold text-cyan-300">
                  <CloudRain className="w-3.5 h-3.5" />
                  <span>Dynamic Weather, Day/Night &amp; Police Patrols</span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {WEATHER_MODE_OPTIONS.map((wOpt) => {
                    const active = weatherMode === wOpt.id;
                    return (
                      <button
                        key={wOpt.id}
                        type="button"
                        onClick={() => {
                          soundEngine.triggerUiClick();
                          onChangeWeatherMode(wOpt.id);
                        }}
                        className={`text-left p-2.5 nfs-chamfer-sm border transition-colors cursor-pointer ${
                          active
                            ? 'bg-cyan-500/18 border-cyan-400 text-white'
                            : 'bg-[#0C0F16] border-white/12 text-slate-300 hover:border-white/30'
                        }`}
                      >
                        <div className="font-display uppercase font-bold text-xs">{wOpt.label}</div>
                        <div className="text-[10px] text-slate-400 mt-0.5 leading-tight">{wOpt.desc}</div>
                      </button>
                    );
                  })}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.triggerUiClick();
                      onToggleDynamicDayNight();
                    }}
                    className="text-left px-3 py-2 nfs-chamfer-sm bg-[#0C0F16] hover:bg-[#131823] border border-white/12 flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <Sun className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-white truncate">Dynamic Day / Night Loop</div>
                        <div className="text-[10px] text-slate-400 leading-tight">
                          Sun angle &amp; ambient exposure shift live
                        </div>
                      </div>
                    </div>
                    <span
                      className={`shrink-0 px-2 py-0.5 text-[10px] font-mono-tabular font-bold uppercase nfs-chamfer-sm border ${
                        dynamicDayNight
                          ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-300'
                          : 'bg-white/6 border-white/15 text-slate-400'
                      }`}
                    >
                      {dynamicDayNight ? 'ON' : 'OFF'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.triggerUiClick();
                      onTogglePoliceEnabled();
                    }}
                    className="text-left px-3 py-2 nfs-chamfer-sm bg-[#0C0F16] hover:bg-[#131823] border border-white/12 flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <Shield className="w-3.5 h-3.5 text-red-400 shrink-0" />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-white truncate">Police Patrols (Pure Racing Toggle)</div>
                        <div className="text-[10px] text-slate-400 leading-tight">
                          Disable patrols in races &amp; free roam
                        </div>
                      </div>
                    </div>
                    <span
                      className={`shrink-0 px-2 py-0.5 text-[10px] font-mono-tabular font-bold uppercase nfs-chamfer-sm border ${
                        policeEnabled
                          ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-300'
                          : 'bg-red-500/20 border-red-400/60 text-red-300'
                      }`}
                    >
                      {policeEnabled ? 'ON' : 'OFF'}
                    </span>
                  </button>
                </div>
              </section>
            </>
          ) : tab === 'audio' ? (
            <>
              {/* Master & Music Quick Mute */}
              <section className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-display uppercase tracking-wider font-bold text-amber-400">
                    <Volume2 className="w-4 h-4" />
                    <span>Master Switches</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.triggerUiClick();
                      onResetAudioSettings();
                    }}
                    className="px-3 py-1 nfs-chamfer-sm bg-[#161B26] hover:bg-[#1F2636] border border-white/20 text-[11px] font-display uppercase tracking-wider font-bold text-slate-200 flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Reset Audio Mix</span>
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.init();
                      onUpdateAudioSettings({ masterMuted: !audioSettings.masterMuted });
                    }}
                    className="text-left px-3.5 py-2.5 nfs-chamfer-sm bg-[#0C0F16] hover:bg-[#131823] border border-white/14 flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {audioSettings.masterMuted ? (
                        <VolumeX className="w-4 h-4 text-red-400 shrink-0" />
                      ) : (
                        <Volume2 className="w-4 h-4 text-emerald-400 shrink-0" />
                      )}
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-white truncate">Master Game Audio</div>
                        <div className="text-[10px] text-slate-400 leading-tight">
                          Mute or unmute all sound channels
                        </div>
                      </div>
                    </div>
                    <span
                      className={`shrink-0 px-2.5 py-0.5 text-[10px] font-mono-tabular font-bold uppercase nfs-chamfer-sm border whitespace-nowrap ${
                        !audioSettings.masterMuted
                          ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-300'
                          : 'bg-red-500/20 border-red-400/60 text-red-300'
                      }`}
                    >
                      {audioSettings.masterMuted ? 'MUTED' : 'ACTIVE'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.init();
                      soundEngine.triggerUiClick();
                      onUpdateAudioSettings({ musicMuted: !audioSettings.musicMuted });
                    }}
                    className="text-left px-3.5 py-2.5 nfs-chamfer-sm bg-[#0C0F16] hover:bg-[#131823] border border-white/14 flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Music
                        className={`w-4 h-4 shrink-0 ${
                          audioSettings.musicMuted ? 'text-slate-400' : 'text-cyan-300'
                        }`}
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-white truncate">Race Soundtrack</div>
                        <div className="text-[10px] text-slate-400 leading-tight">
                          Nightdrive &amp; Drift Phonk music channel
                        </div>
                      </div>
                    </div>
                    <span
                      className={`shrink-0 px-2.5 py-0.5 text-[10px] font-mono-tabular font-bold uppercase nfs-chamfer-sm border whitespace-nowrap ${
                        !audioSettings.musicMuted
                          ? 'bg-cyan-500/20 border-cyan-400/60 text-cyan-200'
                          : 'bg-white/8 border-white/20 text-slate-400'
                      }`}
                    >
                      {audioSettings.musicMuted ? 'MUTED' : 'PLAYING'}
                    </span>
                  </button>
                </div>
              </section>

              {/* Channel Volume Mixers */}
              <section className="space-y-2.5 pt-3 border-t border-white/10">
                <div className="text-xs font-display uppercase tracking-wider font-bold text-cyan-300">
                  Channel Volume Sliders
                </div>
                <div className="space-y-2.5">
                  {(
                    [
                      {
                        key: 'masterVolume',
                        label: 'Master Output Volume',
                        desc: 'Overall loudness across every engine, music & SFX channel',
                        accentClass: 'accent-amber-400',
                        badgeClass: 'text-amber-300',
                      },
                      {
                        key: 'musicVolume',
                        label: 'Soundtrack Music Volume',
                        desc: 'Garage & race Nightdrive / Drift Phonk soundtrack level',
                        accentClass: 'accent-cyan-400',
                        badgeClass: 'text-cyan-300',
                      },
                      {
                        key: 'engineVolume',
                        label: 'Engine, Turbo & Exhaust',
                        desc: 'Combustion revs, straight-cut gear whine, blowoff & anti-lag pops',
                        accentClass: 'accent-orange-400',
                        badgeClass: 'text-orange-300',
                        testCategory: 'engine' as const,
                      },
                      {
                        key: 'sfxVolume',
                        label: 'Race SFX, NOS & Impacts',
                        desc: 'Countdown ticks, nitrous blast, collisions & menu feedback',
                        accentClass: 'accent-emerald-400',
                        badgeClass: 'text-emerald-300',
                        testCategory: 'sfx' as const,
                      },
                      {
                        key: 'environmentVolume',
                        label: 'Tires, Curbs & Wind Rush',
                        desc: 'Tire drift squeal, shoulder rumble strips, barrier scrape & air rush',
                        accentClass: 'accent-sky-400',
                        badgeClass: 'text-sky-300',
                        testCategory: 'environment' as const,
                      },
                      {
                        key: 'policeVolume',
                        label: 'Police Sirens & Radio',
                        desc: 'RPD cruiser sirens and heat dispatch radio squelch',
                        accentClass: 'accent-rose-400',
                        badgeClass: 'text-rose-300',
                        testCategory: 'police' as const,
                      },
                    ] as const
                  ).map((row) => {
                    const pct = Math.round((audioSettings[row.key] ?? 0) * 100);
                    return (
                      <div
                        key={row.key}
                        className="p-3 nfs-chamfer-sm bg-[#0C0F16] border border-white/12 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-white">{row.label}</div>
                            <div className="text-[10px] text-slate-400 leading-tight">{row.desc}</div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            {'testCategory' in row && row.testCategory && (
                              <button
                                type="button"
                                onClick={() => {
                                  soundEngine.playTestCue(row.testCategory);
                                }}
                                className="px-2 py-1 nfs-chamfer-sm bg-[#161C28] hover:bg-white/14 border border-white/18 text-[10px] font-display uppercase tracking-wider font-bold text-slate-200 flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                              >
                                <Play className="w-2.5 h-2.5 fill-current" />
                                <span>Test</span>
                              </button>
                            )}
                            <span
                              className={`w-11 text-right font-mono-tabular text-xs font-bold ${row.badgeClass}`}
                            >
                              {pct}%
                            </span>
                          </div>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          step={1}
                          value={pct}
                          aria-label={row.label}
                          onChange={(e) => {
                            soundEngine.init();
                            const nextVal = Math.max(0, Math.min(1, Number(e.target.value) / 100));
                            onUpdateAudioSettings({ [row.key]: nextVal });
                          }}
                          className={`w-full h-1.5 bg-[#1B2230] rounded-sm cursor-pointer ${row.accentClass}`}
                        />
                      </div>
                    );
                  })}
                </div>
              </section>
            </>
          ) : tab === 'records' ? (
            <>
              {/* Ghost & Fast Restart Toggles */}
              <section className="space-y-3">
                <div className="text-xs font-display uppercase tracking-wider font-bold text-amber-400">
                  Race Flow, Rewind &amp; Personal Best Ghost
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">

                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.triggerUiClick();
                      onToggleShowGhost();
                    }}
                    className="text-left px-3 py-2 nfs-chamfer-sm bg-[#0C0F16] hover:bg-[#131823] border border-white/12 flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <div>
                      <div className="text-xs font-semibold text-white">Best Run Ghost [G]</div>
                      <div className="text-[10px] text-slate-400 leading-tight">Cyan holographic personal best</div>
                    </div>
                    <span
                      className={`px-2 py-0.5 text-[10px] font-mono-tabular font-bold uppercase nfs-chamfer-sm border ${
                        showGhost
                          ? 'bg-cyan-500/20 border-cyan-400/60 text-cyan-300'
                          : 'bg-white/6 border-white/15 text-slate-400'
                      }`}
                    >
                      {showGhost ? 'ON' : 'OFF'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.triggerUiClick();
                      onToggleSkipCountdown();
                    }}
                    className="text-left px-3 py-2 nfs-chamfer-sm bg-[#0C0F16] hover:bg-[#131823] border border-white/12 flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <div>
                      <div className="text-xs font-semibold text-white">Fast Restart Grid</div>
                      <div className="text-[10px] text-slate-400 leading-tight">Skip countdown on [Bksp] restart</div>
                    </div>
                    <span
                      className={`px-2 py-0.5 text-[10px] font-mono-tabular font-bold uppercase nfs-chamfer-sm border ${
                        skipCountdownOnRestart
                          ? 'bg-amber-400/20 border-amber-400/60 text-amber-300'
                          : 'bg-white/6 border-white/15 text-slate-400'
                      }`}
                    >
                      {skipCountdownOnRestart ? 'ON' : 'OFF'}
                    </span>
                  </button>
                </div>
              </section>

              {/* Offline Best Records & Ghost Share */}
              <section className="space-y-2.5 pt-3 border-t border-white/10">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs font-display uppercase tracking-wider font-bold text-cyan-300">
                    <Trophy className="w-3.5 h-3.5" />
                    <span>Offline Track Records &amp; Ghost Share</span>
                  </div>
                  <span className="text-[10px] font-mono-tabular text-slate-400">
                    {offlineRecords.length} record{offlineRecords.length === 1 ? '' : 's'} saved locally
                  </span>
                </div>

                {offlineRecords.length === 0 ? (
                  <div className="p-3 nfs-chamfer-sm bg-[#0C0F16] border border-white/10 text-xs text-slate-400">
                    Finish a Sprint, Circuit, Tollbooth, or Blacklist duel to record your personal best &amp; ghost car offline.
                  </div>
                ) : (
                  <div className="max-h-40 overflow-y-auto space-y-1.5 pr-1">
                    {offlineRecords.map((rec) => {
                      const k = `${rec.trackId}::${rec.mode}`;
                      const ghost = savedGhosts[k];
                      const trackName = TRACKS.find((t) => t.id === rec.trackId)?.name ?? rec.trackId;
                      return (
                        <div
                          key={k}
                          className="flex items-center justify-between gap-2 px-3 py-2 nfs-chamfer-sm bg-[#0C0F16] border border-white/10 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="font-semibold text-white truncate">
                              {trackName}{' '}
                              <span className="text-[10px] font-mono-tabular uppercase text-amber-400">
                                [{rec.mode}]
                              </span>
                            </div>
                            <div className="text-[10px] font-mono-tabular text-slate-400 truncate">
                              {rec.carName} · Best Lap {formatTimeMs(rec.bestLapMs)}
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="font-mono-tabular font-bold text-emerald-400">
                              {formatTimeMs(rec.timeMs)}
                            </span>
                            {ghost && (
                              <button
                                type="button"
                                onClick={() => void handleCopyGhost(k, ghost)}
                                className="px-2 py-1 nfs-chamfer-sm bg-[#161B26] hover:bg-cyan-500/20 border border-cyan-400/40 text-[10px] font-mono-tabular font-bold text-cyan-200 flex items-center gap-1 cursor-pointer"
                              >
                                {copiedKey === k ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                                <span>{copiedKey === k ? 'COPIED' : 'GHOST'}</span>
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Import Ghost JSON Share Code */}
                <div className="p-3 nfs-chamfer-sm bg-[#0C0F16] border border-white/12 space-y-2">
                  <div className="flex items-center gap-1.5 text-[11px] font-display uppercase tracking-wider font-bold text-slate-200">
                    <Ghost className="w-3.5 h-3.5 text-cyan-300" />
                    <span>Import Challenger Ghost Share JSON</span>
                  </div>
                  <div className="flex gap-2">
                    <textarea
                      rows={2}
                      value={ghostImportRaw}
                      onChange={(e) => setGhostImportRaw(e.target.value)}
                      placeholder='Paste exported ghost JSON string here...'
                      className="flex-1 bg-[#080A0F] border border-white/15 px-2.5 py-1.5 text-[11px] font-mono-tabular text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
                    />
                    <button
                      type="button"
                      onClick={handleImportGhost}
                      className="px-3 py-1.5 nfs-chamfer-sm bg-cyan-500/25 hover:bg-cyan-500/35 border border-cyan-400/60 text-cyan-200 font-display uppercase font-bold text-xs flex items-center gap-1 shrink-0 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Import</span>
                    </button>
                  </div>
                  {ghostFeedback && (
                    <div
                      className={`text-[11px] font-mono-tabular ${
                        ghostFeedback.ok ? 'text-emerald-300' : 'text-red-400'
                      }`}
                    >
                      {ghostFeedback.msg}
                    </div>
                  )}
                </div>
              </section>
            </>
          ) : (
            <>
              {/* Mobile Touch & Gyro Customization */}
              <section className="p-3.5 nfs-chamfer-sm bg-[#0C0F16] border border-cyan-400/35 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-display uppercase tracking-wider font-bold text-cyan-300">
                    <Smartphone className="w-4 h-4" />
                    <span>Mobile Touch &amp; Tilt Customization</span>
                  </div>
                  {onResetTouchControls && (
                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.triggerUiClick();
                        onResetTouchControls();
                        setGyroStatus(null);
                      }}
                      className="px-2.5 py-1 min-h-[34px] nfs-chamfer-sm bg-[#161B26] hover:bg-[#1F2636] border border-white/18 text-[10px] font-display uppercase tracking-wider font-bold text-slate-200 flex items-center gap-1 cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Reset Touch</span>
                    </button>
                  )}
                </div>

                {/* Visibility */}
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'auto', label: 'Auto' },
                      { id: 'always', label: 'Always On' },
                      { id: 'off', label: 'Off' },
                    ] as { id: TouchControlsMode; label: string }[]
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        soundEngine.triggerUiClick();
                        onChangeTouchControlsMode(opt.id);
                      }}
                      className={`min-h-[40px] px-2.5 py-1.5 nfs-chamfer-sm border text-xs font-display uppercase font-bold transition-colors cursor-pointer ${
                        touchControlsMode === opt.id
                          ? 'bg-cyan-400 text-black border-cyan-300'
                          : 'bg-[#141925] text-slate-300 border-white/15 hover:border-white/35'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                {/* Steering Layout Style */}
                <div className="space-y-1.5">
                  <div className="text-[11px] font-display uppercase tracking-wider font-bold text-slate-300">
                    Steering Control Style
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {(
                      [
                        { id: 'buttons', label: 'Arrows + Drift', desc: 'Crisp L/R thumb pads' },
                        { id: 'wheel', label: 'Steer Wheel', desc: 'Drag virtual rim' },
                        { id: 'slider', label: 'Steer Slider', desc: 'Smooth thumb bar' },
                        { id: 'split_pedals', label: 'Edge Pedals', desc: 'Tall thumb triggers' },
                      ] as { id: TouchControlLayout; label: string; desc: string }[]
                    ).map((opt) => {
                      const active = touchControls.layout === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            soundEngine.triggerUiClick();
                            onUpdateTouchControls?.({ layout: opt.id });
                          }}
                          className={`min-h-[54px] text-left p-2 nfs-chamfer-sm border transition-colors cursor-pointer ${
                            active
                              ? 'bg-amber-400/20 border-amber-400 text-white'
                              : 'bg-[#121722] border-white/12 text-slate-300 hover:border-white/30'
                          }`}
                        >
                          <div className="font-display uppercase font-bold text-[11px] text-amber-300">
                            {opt.label}
                          </div>
                          <div className="text-[10px] text-slate-400 leading-tight mt-0.5">{opt.desc}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Behavior Toggles */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <button
                    type="button"
                    onClick={() => void handleToggleTiltSteer()}
                    className={`min-h-[46px] px-2.5 py-2 nfs-chamfer-sm border text-left transition-colors cursor-pointer ${
                      touchControls.tiltSteer
                        ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                        : 'bg-[#121722] border-white/12 text-slate-300 hover:border-white/30'
                    }`}
                  >
                    <div className="text-[10px] font-display uppercase font-bold">Gyro / Tilt</div>
                    <div className="text-[10px] font-mono-tabular font-bold mt-0.5">
                      {touchControls.tiltSteer ? 'ENABLED' : 'OFF'}
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.triggerUiClick();
                      onUpdateTouchControls?.({ autoGas: !touchControls.autoGas });
                    }}
                    className={`min-h-[46px] px-2.5 py-2 nfs-chamfer-sm border text-left transition-colors cursor-pointer ${
                      touchControls.autoGas
                        ? 'bg-amber-400/20 border-amber-400 text-amber-200'
                        : 'bg-[#121722] border-white/12 text-slate-300 hover:border-white/30'
                    }`}
                  >
                    <div className="text-[10px] font-display uppercase font-bold">Auto-Gas</div>
                    <div className="text-[10px] font-mono-tabular font-bold mt-0.5">
                      {touchControls.autoGas ? 'ENABLED' : 'MANUAL'}
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.triggerUiClick();
                      onUpdateTouchControls?.({ swapSides: !touchControls.swapSides });
                    }}
                    className={`min-h-[46px] px-2.5 py-2 nfs-chamfer-sm border text-left transition-colors cursor-pointer ${
                      touchControls.swapSides
                        ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                        : 'bg-[#121722] border-white/12 text-slate-300 hover:border-white/30'
                    }`}
                  >
                    <div className="text-[10px] font-display uppercase font-bold">Hand Layout</div>
                    <div className="text-[10px] font-mono-tabular font-bold mt-0.5">
                      {touchControls.swapSides ? 'SWAPPED' : 'STANDARD'}
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.triggerUiClick();
                      onUpdateTouchControls?.({ haptics: !touchControls.haptics });
                    }}
                    className={`min-h-[46px] px-2.5 py-2 nfs-chamfer-sm border text-left transition-colors cursor-pointer ${
                      touchControls.haptics
                        ? 'bg-amber-400/20 border-amber-400 text-amber-200'
                        : 'bg-[#121722] border-white/12 text-slate-300 hover:border-white/30'
                    }`}
                  >
                    <div className="text-[10px] font-display uppercase font-bold">Haptics</div>
                    <div className="text-[10px] font-mono-tabular font-bold mt-0.5">
                      {touchControls.haptics ? 'ON' : 'OFF'}
                    </div>
                  </button>
                </div>

                {gyroStatus && (
                  <div className="text-[10px] font-mono-tabular text-emerald-300 bg-emerald-500/10 border border-emerald-400/35 px-2.5 py-1.5 nfs-chamfer-sm">
                    {gyroStatus}
                  </div>
                )}

                {/* Touch Sliders */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
                  <div className="p-2.5 nfs-chamfer-sm bg-[#121722] border border-white/10 space-y-1">
                    <div className="flex justify-between text-[10px] font-mono-tabular">
                      <span className="text-slate-300 uppercase">Button Size</span>
                      <span className="text-amber-300 font-bold">{Math.round(touchControls.buttonScale * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={75}
                      max={150}
                      step={5}
                      value={Math.round(touchControls.buttonScale * 100)}
                      aria-label="Touch Button Size"
                      onChange={(e) => onUpdateTouchControls?.({ buttonScale: Number(e.target.value) / 100 })}
                      className="w-full h-2 accent-amber-400 cursor-pointer"
                    />
                  </div>
                  <div className="p-2.5 nfs-chamfer-sm bg-[#121722] border border-white/10 space-y-1">
                    <div className="flex justify-between text-[10px] font-mono-tabular">
                      <span className="text-slate-300 uppercase">Opacity</span>
                      <span className="text-cyan-300 font-bold">{Math.round(touchControls.buttonOpacity * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={35}
                      max={100}
                      step={5}
                      value={Math.round(touchControls.buttonOpacity * 100)}
                      aria-label="Touch Button Opacity"
                      onChange={(e) => onUpdateTouchControls?.({ buttonOpacity: Number(e.target.value) / 100 })}
                      className="w-full h-2 accent-cyan-400 cursor-pointer"
                    />
                  </div>
                  <div className="p-2.5 nfs-chamfer-sm bg-[#121722] border border-white/10 space-y-1">
                    <div className="flex justify-between text-[10px] font-mono-tabular">
                      <span className="text-slate-300 uppercase">Steer Sensitivity</span>
                      <span className="text-emerald-300 font-bold">{touchControls.steerSensitivity.toFixed(2)}x</span>
                    </div>
                    <input
                      type="range"
                      min={65}
                      max={175}
                      step={5}
                      value={Math.round(touchControls.steerSensitivity * 100)}
                      aria-label="Touch Steering Sensitivity"
                      onChange={(e) => onUpdateTouchControls?.({ steerSensitivity: Number(e.target.value) / 100 })}
                      className="w-full h-2 accent-emerald-400 cursor-pointer"
                    />
                  </div>
                </div>

                {onOpenHudEditor && (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.triggerUiClick();
                        onOpenHudEditor();
                      }}
                      className="flex-1 min-h-[42px] px-3.5 py-2 nfs-chamfer-sm bg-amber-400 hover:bg-amber-300 text-black font-display uppercase tracking-wider font-bold text-xs flex items-center justify-center gap-2 cursor-pointer transition-colors"
                    >
                      <Move className="w-4 h-4" />
                      <span>
                        Move &amp; Resize HUD / Controls{' '}
                        {customizedHudCount > 0 ? `(${customizedHudCount} Custom)` : '(Drag Anywhere)'}
                      </span>
                    </button>
                    {customizedHudCount > 0 && onResetHudLayout && (
                      <button
                        type="button"
                        onClick={() => {
                          soundEngine.triggerUiClick();
                          onResetHudLayout();
                        }}
                        className="min-h-[42px] px-3 py-2 nfs-chamfer-sm bg-[#161B26] hover:bg-red-500/20 border border-red-400/45 text-red-200 font-display uppercase tracking-wider font-bold text-xs flex items-center gap-1.5 cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Reset Positions</span>
                      </button>
                    )}
                  </div>
                )}

                {/* Live Layout Preview Bar */}
                <div className="flex items-center justify-between gap-3 px-3 py-2 bg-[#080A0F] border border-white/10 nfs-chamfer-sm text-[10px] font-mono-tabular text-slate-300">
                  <span>
                    LEFT:{' '}
                    <strong className="text-amber-300">
                      {touchControls.swapSides
                        ? `${touchControls.autoGas ? 'COAST' : 'GAS'} · BRK · NOS`
                        : touchControls.layout === 'wheel'
                          ? 'STEER WHEEL + DRIFT'
                          : touchControls.layout === 'slider'
                            ? 'ANALOG SLIDER + DRIFT'
                            : touchControls.layout === 'split_pedals'
                              ? 'EDGE STEER + DRIFT'
                              : 'L / R + DRIFT'}
                    </strong>
                  </span>
                  <span>
                    RIGHT:{' '}
                    <strong className="text-cyan-300">
                      {touchControls.swapSides
                        ? touchControls.layout === 'wheel'
                          ? 'STEER WHEEL + DRIFT'
                          : touchControls.layout === 'slider'
                            ? 'ANALOG SLIDER + DRIFT'
                            : 'L / R + DRIFT'
                        : `${touchControls.autoGas ? 'COAST' : 'GAS'} · BRK · NOS · BRK`}
                    </strong>
                  </span>
                </div>
              </section>

              {/* Gamepad Status */}
              <section className="p-3.5 nfs-chamfer-sm bg-[#0C0F16] border border-white/12 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-display uppercase tracking-wider font-bold text-cyan-300">
                    <Gamepad2 className="w-4 h-4" />
                    <span>Gamepad Controller</span>
                  </div>
                  <span
                    className={`px-2 py-0.5 text-[10px] font-mono-tabular font-bold uppercase nfs-chamfer-sm border ${
                      gamepadConnected
                        ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-300'
                        : 'bg-white/6 border-white/15 text-slate-400'
                    }`}
                  >
                    {gamepadConnected ? 'CONNECTED' : 'NOT DETECTED'}
                  </span>
                </div>
                <div className="text-[11px] font-mono-tabular text-slate-300 truncate">
                  {gamepadConnected && gamepadId
                    ? gamepadId
                    : 'Press any button on an Xbox / PlayStation / USB gamepad to activate analog triggers & steering.'}
                </div>
                <div className="text-[10px] font-mono-tabular text-slate-400 pt-1 border-t border-white/8">
                  RT/A: Throttle · LT/X: Brake · L-Stick: Analog Steer · B: Handbrake · RB/Y: NOS · LB: Breaker · Start: Pause · Back: Camera · D-Pad Up: Reset
                </div>
              </section>

              {/* Quick Look/Drive Layout & Reset */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.triggerUiClick();
                    onToggleAeLook();
                  }}
                  className={`px-3 py-1.5 nfs-chamfer-sm border text-xs font-mono-tabular font-bold uppercase cursor-pointer transition-colors ${
                    aeLookEnabled
                      ? 'bg-cyan-500/18 border-cyan-400/60 text-cyan-200'
                      : 'bg-[#131722] border-white/20 text-slate-200'
                  }`}
                >
                  {aeLookEnabled ? 'Preset: Arrows Drive + A/E Look' : 'Preset: WASD Drive + Q/E Look'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.triggerUiClick();
                    onResetBindings();
                  }}
                  className="px-3 py-1.5 nfs-chamfer-sm bg-[#161B26] hover:bg-[#1F2636] border border-white/20 text-xs font-display uppercase tracking-wider font-bold text-slate-200 flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset Defaults</span>
                </button>
              </div>

              {/* Remappable Keys Table */}
              {[
                { title: 'Driving Controls', items: drivingActions },
                { title: 'Camera, Audio & Tools', items: toolActions },
              ].map((group) => (
                <section key={group.title} className="space-y-1.5">
                  <div className="text-[11px] font-display uppercase tracking-wider font-bold text-amber-400">
                    {group.title}
                  </div>
                  <div className="space-y-1">
                    {group.items.map(({ action, label }) => {
                      const pair = controlBindings[action];
                      const capPrimary = listening?.action === action && listening.slot === 'primary';
                      const capSecondary = listening?.action === action && listening.slot === 'secondary';
                      return (
                        <div
                          key={action}
                          className="flex items-center justify-between gap-3 px-3 py-1.5 nfs-chamfer-sm bg-[#0C0F16] border border-white/10"
                        >
                          <span className="text-xs font-medium text-slate-200">{label}</span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setListening({ action, slot: 'primary' })}
                              className={`min-w-[84px] px-2.5 py-1 nfs-chamfer-sm border text-[11px] font-mono-tabular font-bold cursor-pointer transition-colors ${
                                capPrimary
                                  ? 'bg-amber-400 text-black border-amber-300'
                                  : 'bg-[#161B26] hover:border-amber-400/60 text-white border-white/18'
                              }`}
                            >
                              {capPrimary ? 'PRESS KEY...' : formatKeyCode(pair.primary)}
                            </button>
                            <button
                              type="button"
                              onClick={() => setListening({ action, slot: 'secondary' })}
                              className={`min-w-[84px] px-2.5 py-1 nfs-chamfer-sm border text-[11px] font-mono-tabular cursor-pointer transition-colors ${
                                capSecondary
                                  ? 'bg-amber-400 text-black border-amber-300 font-bold'
                                  : 'bg-[#11151E] hover:border-amber-400/50 text-slate-300 border-white/12'
                              }`}
                            >
                              {capSecondary ? 'PRESS KEY...' : formatKeyCode(pair.secondary)}
                            </button>
                            {pair.secondary && (
                              <button
                                type="button"
                                onClick={() => onUpdateBinding(action, 'secondary', undefined)}
                                title="Clear secondary key"
                                className="px-1.5 py-1 text-[10px] font-mono-tabular text-slate-400 hover:text-red-400 cursor-pointer"
                              >
                                ×
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              ))}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 bg-[#0A0C11] border-t border-white/12 flex items-center justify-end shrink-0">
          <button
            type="button"
            onClick={() => {
              soundEngine.triggerUiClick();
              onClose();
            }}
            className="px-5 py-2 nfs-chamfer-sm bg-amber-400 hover:bg-amber-300 text-black font-display uppercase tracking-wider font-bold text-xs cursor-pointer transition-colors"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};

