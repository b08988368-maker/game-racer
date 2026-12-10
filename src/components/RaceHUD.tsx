import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Bot,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  CloudFog,
  CloudRain,
  Eye,
  EyeOff,
  FastForward,
  Flag,
  Flame,
  Ghost,
  History,
  MoreHorizontal,
  Moon,
  Music,
  Pause,
  Radio,
  RotateCcw,
  Settings,
  ShieldAlert,
  SkipForward,
  Sliders,
  Sun,
  Target,
  Volume2,
  VolumeX,
  Wrench,
  Zap,
} from 'lucide-react';
import { AI_PERSONALITY_TRAITS } from '../config/aiConfig';
import { SURFACE_MODIFIERS } from '../config/physicsConfig';
import {
  CAMERA_MODE_ORDER,
  CAMERA_MODE_SPECS,
  ControlBindings,
  formatKeyCode,
  FpsMode,
  getDefaultControlBindings,
  TouchControlsMode,
} from '../config/settingsConfig';
import { formatCurrency, formatTimeMs } from '../data/gameData';
import { CameraMode, RaceMode, RaceTelemetry } from '../types/game';

type TouchActionKey = 'throttle' | 'brake' | 'left' | 'right' | 'nitrous' | 'speedbreaker' | 'handbrake';

interface Props {
  telemetry: RaceTelemetry;
  mode: RaceMode;
  outroModalOpen?: boolean;
  muted: boolean;
  musicMuted: boolean;
  showDebug?: boolean;
  aiDebugOpen?: boolean;
  tuningOpen?: boolean;
  aeLookEnabled?: boolean;
  fpsMode?: FpsMode;
  cameraMode?: CameraMode;
  touchControlsMode?: TouchControlsMode;
  controlBindings?: ControlBindings;
  onChangeFpsMode?: (fps: FpsMode) => void;
  onChangeCameraMode?: (mode: CameraMode) => void;
  onToggleAeLook?: () => void;
  onToggleTuning?: () => void;
  onToggleDebug?: () => void;
  onToggleAiDebug?: () => void;
  onToggleGhost?: () => void;
  onRewind?: () => void;
  onInstantRestart?: () => void;
  onOpenSettings?: () => void;
  onToggleMute: () => void;
  onToggleMusicMute: () => void;
  onSkipTrack: () => void;
  onCycleCamera: () => void;
  onPause: () => void;
  onSkipIntro?: () => void;
  onFinishFreeroam?: () => void;
  onTriggerJammer?: () => void;
  onTouchInput: (key: TouchActionKey, down: boolean) => void;
}

export const RaceHUD: React.FC<Props> = React.memo(({
  telemetry,
  mode,
  outroModalOpen = false,
  muted,
  musicMuted,
  showDebug = false,
  aiDebugOpen = false,
  tuningOpen = false,
  aeLookEnabled = false,
  fpsMode = 60,
  cameraMode,
  touchControlsMode = 'auto',
  controlBindings,
  onChangeFpsMode,
  onChangeCameraMode,
  onToggleAeLook,
  onToggleTuning,
  onToggleDebug,
  onToggleAiDebug,
  onToggleGhost,
  onRewind,
  onInstantRestart,
  onOpenSettings,
  onToggleMute,
  onToggleMusicMute,
  onSkipTrack,
  onCycleCamera,
  onPause,
  onSkipIntro,
  onFinishFreeroam,
  onTriggerJammer,
  onTouchInput,
}) => {
  const keys = controlBindings ?? getDefaultControlBindings(aeLookEnabled);
  const [hudMinimal, setHudMinimal] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [opponentsCollapsed, setOpponentsCollapsed] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 || window.innerHeight < 540 : false,
  );
  const [viewportFlags, setViewportFlags] = useState(() => {
    if (typeof window === 'undefined') {
      return { isTouch: false, isShort: false, isNarrowPortrait: false };
    }
    const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
    const hasTouch = (navigator.maxTouchPoints ?? 0) > 0;
    const isShort = window.innerHeight < 520;
    const isNarrowPortrait = window.innerWidth < 640 && !isShort;
    return {
      isTouch: coarse || hasTouch || window.innerWidth < 768 || window.innerHeight < 540,
      isShort,
      isNarrowPortrait,
    };
  });
  const activePointersRef = useRef<Map<number, TouchActionKey>>(new Map());
  const [pressedActions, setPressedActions] = useState<Partial<Record<TouchActionKey, boolean>>>({});

  const showTouchControls =
    touchControlsMode === 'always' || (touchControlsMode === 'auto' && viewportFlags.isTouch);

  const syncPressedVisuals = useCallback(() => {
    const next: Partial<Record<TouchActionKey, boolean>> = {};
    for (const action of activePointersRef.current.values()) {
      next[action] = true;
    }
    setPressedActions(next);
  }, []);

  const releaseAllTouchInputs = useCallback(() => {
    const actions = new Set(activePointersRef.current.values());
    activePointersRef.current.clear();
    actions.forEach((act) => onTouchInput(act, false));
    setPressedActions({});
  }, [onTouchInput]);

  const handleTouchPointerDown = useCallback(
    (action: TouchActionKey, e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      e.stopPropagation();
      try {
        e.currentTarget.setPointerCapture?.(e.pointerId);
      } catch {
        // ignore unsupported pointer capture
      }
      const prevAction = activePointersRef.current.get(e.pointerId);
      if (prevAction && prevAction !== action) {
        activePointersRef.current.delete(e.pointerId);
        let stillHeld = false;
        for (const v of activePointersRef.current.values()) {
          if (v === prevAction) {
            stillHeld = true;
            break;
          }
        }
        if (!stillHeld) onTouchInput(prevAction, false);
      }
      activePointersRef.current.set(e.pointerId, action);
      onTouchInput(action, true);
      syncPressedVisuals();
    },
    [onTouchInput, syncPressedVisuals],
  );

  const handleTouchPointerRelease = useCallback(
    (action: TouchActionKey, e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      const mapped = activePointersRef.current.get(e.pointerId);
      if (mapped !== undefined) {
        activePointersRef.current.delete(e.pointerId);
        let stillHeld = false;
        for (const v of activePointersRef.current.values()) {
          if (v === mapped) {
            stillHeld = true;
            break;
          }
        }
        if (!stillHeld) onTouchInput(mapped, false);
        syncPressedVisuals();
      } else {
        onTouchInput(action, false);
      }
    },
    [onTouchInput, syncPressedVisuals],
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const coarseMq = window.matchMedia?.('(pointer: coarse)');
    const checkTouchViewport = () => {
      const coarse = coarseMq ? coarseMq.matches : false;
      const hasTouch = (navigator.maxTouchPoints ?? 0) > 0;
      const isShort = window.innerHeight < 520;
      const isNarrowPortrait = window.innerWidth < 640 && !isShort;
      const isTouch = coarse || hasTouch || window.innerWidth < 768 || window.innerHeight < 540;
      setViewportFlags({
        isTouch,
        isShort,
        isNarrowPortrait,
      });
      if (isShort || isNarrowPortrait) {
        setOpponentsCollapsed(true);
      }
    };
    checkTouchViewport();
    window.addEventListener('resize', checkTouchViewport);
    coarseMq?.addEventListener?.('change', checkTouchViewport);
    return () => {
      window.removeEventListener('resize', checkTouchViewport);
      coarseMq?.removeEventListener?.('change', checkTouchViewport);
    };
  }, []);

  useEffect(() => {
    const onBlurOrHide = () => {
      if (document.hidden || document.visibilityState === 'hidden' || !document.hasFocus()) {
        releaseAllTouchInputs();
      }
    };
    window.addEventListener('blur', releaseAllTouchInputs);
    document.addEventListener('visibilitychange', onBlurOrHide);
    return () => {
      window.removeEventListener('blur', releaseAllTouchInputs);
      document.removeEventListener('visibilitychange', onBlurOrHide);
      releaseAllTouchInputs();
    };
  }, [releaseAllTouchInputs]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat || e.code !== 'KeyH') return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        return;
      }
      setHudMinimal((prev) => !prev);
      setToolsOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const minimapData = useMemo(() => {
    const pts = telemetry.minimapPath;
    if (!pts.length) {
      return {
        pathD: '',
        shortcutDs: [] as string[],
        shortcutEntries: [] as { x: number; y: number }[],
        toMap: (_x: number, _z: number) => ({ x: 64, y: 64 }),
      };
    }

    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    pts.forEach((p) => {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.z < minZ) minZ = p.z;
      if (p.z > maxZ) maxZ = p.z;
    });

    const span = Math.max(maxX - minX, maxZ - minZ, 1);
    const pad = 14;
    const size = 128 - pad * 2;
    const offsetX = pad + (size - ((maxX - minX) / span) * size) * 0.5;
    const offsetY = pad + (size - ((maxZ - minZ) / span) * size) * 0.5;

    const toMap = (wx: number, wz: number) => ({
      x: offsetX + ((wx - minX) / span) * size,
      y: offsetY + ((wz - minZ) / span) * size,
    });

    const d =
      pts
        .map((p, idx) => {
          const m = toMap(p.x, p.z);
          return `${idx === 0 ? 'M' : 'L'}${m.x.toFixed(1)},${m.y.toFixed(1)}`;
        })
        .join(' ') + ' Z';

    const rawScs = telemetry.minimapShortcuts ?? [];
    const shortcutDs = rawScs.map((scPts) =>
      scPts
        .map((p, idx) => {
          const m = toMap(p.x, p.z);
          return `${idx === 0 ? 'M' : 'L'}${m.x.toFixed(1)},${m.y.toFixed(1)}`;
        })
        .join(' '),
    );
    const shortcutEntries = rawScs
      .filter((scPts) => scPts.length > 0)
      .map((scPts) => toMap(scPts[0].x, scPts[0].z));

    return { pathD: d, shortcutDs, shortcutEntries, toMap };
  }, [telemetry.minimapPath, telemetry.minimapShortcuts]);

  const rpmAngle = -215 + telemetry.rpm * 250;
  const rpmRad = (rpmAngle * Math.PI) / 180;
  const nosDash = (telemetry.nitrous / 100) * 142;

  const nosActiveVisual = telemetry.isNitrousActive || Boolean(telemetry.slingshotActive);
  const speedStreakOpacity = nosActiveVisual
    ? 0.62
    : Math.max(0, Math.min(0.48, (telemetry.speedKmh - 165) / 165));

  const speedRays = useMemo(() => {
    const rays: { x1: number; y1: number; x2: number; y2: number; width: number; op: number }[] = [];
    const count = 28;
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2 + (i % 2 === 0 ? 0.03 : -0.02);
      const rIn = 398 + (i % 3) * 28;
      const rOut = 590;
      rays.push({
        x1: 500 + Math.cos(ang) * rIn,
        y1: 500 + Math.sin(ang) * rIn,
        x2: 500 + Math.cos(ang) * rOut,
        y2: 500 + Math.sin(ang) * rOut,
        width: i % 4 === 0 ? 3.2 : 1.7,
        op: i % 3 === 0 ? 0.78 : 0.45,
      });
    }
    return rays;
  }, []);

  return (
    <div className="pointer-events-none fixed inset-0 z-10 select-none overflow-hidden">
      {/* NFS Most Wanted Speedbreaker Precision Slow-Motion Vignette (Lightened Reflex) */}
      {telemetry.isSpeedbreakerActive && (
        <>
          <div
            className="fixed inset-0 pointer-events-none transition-opacity duration-150"
            style={{
              background:
                'radial-gradient(circle at center, rgba(245, 158, 11, 0.02) 55%, rgba(180, 83, 9, 0.14) 100%)',
              boxShadow: 'inset 0 0 42px rgba(245, 158, 11, 0.16)',
            }}
          />
          <div className="fixed top-4 left-1/2 -translate-x-1/2 z-20 px-3 py-0.5 nfs-chamfer-sm nfs-carbon-bg border border-amber-400/50 border-l-4 border-l-amber-400 font-mono-tabular text-[10px] font-bold uppercase tracking-widest text-amber-300 pointer-events-none">
            SPEEDBREAKER · PRECISION GRIP
          </div>
        </>
      )}

      {/* High-Speed / Nitrous / Slingshot Perimeter Radial Speed Lines */}
      {speedStreakOpacity > 0.02 && (
        <div
          className="fixed inset-0 pointer-events-none"
          style={{
            opacity: speedStreakOpacity,
            background: nosActiveVisual
              ? 'radial-gradient(circle at center, transparent 54%, rgba(6, 182, 212, 0.34) 100%)'
              : 'radial-gradient(circle at center, transparent 60%, rgba(245, 158, 11, 0.22) 100%)',
          }}
        >
          <svg
            viewBox="0 0 1000 1000"
            preserveAspectRatio="none"
            className="w-full h-full nfs-speed-rays"
            aria-hidden="true"
          >
            {speedRays.map((ray, idx) => (
              <line
                key={idx}
                x1={ray.x1}
                y1={ray.y1}
                x2={ray.x2}
                y2={ray.y2}
                stroke={nosActiveVisual ? '#38BDF8' : '#FDE68A'}
                strokeWidth={ray.width}
                strokeOpacity={ray.op}
                strokeLinecap="round"
              />
            ))}
          </svg>
        </div>
      )}

      {/* Active Police Pursuit Edge Vignette */}
      {telemetry.pursuitState === 'pursuit' && telemetry.activeCops > 0 && !telemetry.isSpeedbreakerActive && (
        <div
          className="fixed inset-0 pointer-events-none"
          style={{
            background:
              'radial-gradient(circle at 85% 15%, rgba(239, 68, 68, 0.16) 0%, transparent 42%), radial-gradient(circle at 15% 15%, rgba(59, 130, 246, 0.16) 0%, transparent 42%)',
          }}
        />
      )}

      {/* Speed-Trap Radar Strobe Flash */}
      {telemetry.speedTrapFlash && (
        <div
          className="fixed inset-0 pointer-events-none"
          style={{
            background:
              'radial-gradient(circle at center, rgba(224, 242, 254, 0.18) 20%, rgba(56, 189, 248, 0.34) 100%)',
            boxShadow: 'inset 0 0 70px rgba(255, 255, 255, 0.45)',
          }}
        />
      )}

      {/* U3 Slow-Motion Takedown / Heavy Impact Camera Frame */}
      {telemetry.takedownCamActive && (
        <>
          <div
            className="fixed inset-0 pointer-events-none"
            style={{
              background:
                'radial-gradient(circle at center, transparent 48%, rgba(245, 158, 11, 0.24) 100%)',
              boxShadow: 'inset 0 0 80px rgba(0, 0, 0, 0.65)',
            }}
          />
          <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-20 px-4 py-1 nfs-chamfer-sm nfs-carbon-bg border border-amber-400/60 border-l-4 border-l-amber-400 font-display italic font-bold uppercase tracking-widest text-xs text-amber-300 pointer-events-none">
            IMPACT CAM · 0.44x SLOW-MO
          </div>
        </>
      )}

      {/* Cinema Widescreen Intro & Outro Letterbox Overlays */}
      {(telemetry.cinematicPhase === 'intro' || telemetry.cinematicPhase === 'outro') && (
        <>
          <div className="fixed top-0 left-0 right-0 h-14 sm:h-16 bg-black/95 border-b border-amber-400/35 nfs-letterbox-top z-20 pointer-events-none" />
          <div className="fixed bottom-0 left-0 right-0 h-16 sm:h-20 bg-black/95 border-t border-amber-400/35 nfs-letterbox-bottom z-20 pointer-events-none" />

          {telemetry.cinematicPhase === 'intro' && (
            <div className="fixed inset-x-0 bottom-20 sm:bottom-24 z-20 flex flex-col items-center px-4 gap-2.5 pointer-events-none">
              <div className="max-w-2xl w-full nfs-chamfer nfs-carbon-bg border border-amber-400/50 border-l-4 border-l-amber-400 px-5 py-4 shadow-2xl nfs-anim-stamp">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-white/10">
                  <div className="flex items-center gap-2 text-[11px] font-mono-tabular uppercase tracking-widest text-amber-400 font-bold">
                    <span className="inline-block w-2 h-2 bg-amber-400" />
                    <Target className="w-3.5 h-3.5 text-amber-400" />
                    <span>{telemetry.objectiveBadge}</span>
                  </div>
                  <div className="text-[10px] font-mono-tabular uppercase tracking-widest text-slate-300">
                    {telemetry.introLabel}
                  </div>
                </div>

                <div className="mt-2.5 flex items-start gap-2.5 nfs-anim-slide-up">
                  <Flag className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                  <div>
                    <div className="text-[10px] font-mono-tabular uppercase tracking-widest text-amber-300/90 font-bold">
                      HOW TO WIN THIS RUN
                    </div>
                    <div className="font-display italic uppercase text-xl sm:text-2xl font-bold text-white tracking-wide leading-tight">
                      {telemetry.objectiveHeadline}
                    </div>
                  </div>
                </div>

                {telemetry.objectiveSteps.length > 0 && (
                  <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {telemetry.objectiveSteps.map((step, idx) => (
                      <div
                        key={idx}
                        className="flex items-start gap-2 bg-white/5 border border-white/10 px-2.5 py-2 nfs-chamfer-sm nfs-anim-slide-up"
                        style={{ animationDelay: `${110 + idx * 110}ms`, animationFillMode: 'both' }}
                      >
                        <span className="w-5 h-5 shrink-0 bg-amber-400 text-black font-mono-tabular font-bold text-xs flex items-center justify-center">
                          {idx + 1}
                        </span>
                        <span className="text-xs text-slate-100 leading-snug">{step}</span>
                      </div>
                    ))}
                  </div>
                )}

                {telemetry.objectiveFailRule && (
                  <div
                    className="mt-2.5 flex items-center gap-2 bg-red-500/12 border border-red-500/35 border-l-2 border-l-red-400 px-3 py-1.5 text-[11px] font-mono-tabular text-red-200 nfs-anim-slide-up"
                    style={{ animationDelay: '340ms', animationFillMode: 'both' }}
                  >
                    <ShieldAlert className="w-3.5 h-3.5 text-red-400 shrink-0" />
                    <span>{telemetry.objectiveFailRule}</span>
                  </div>
                )}

                <div className="mt-3 pt-2 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono-tabular uppercase tracking-wider text-slate-300">
                  <span>
                    [{keys.throttle.secondary ? `${formatKeyCode(keys.throttle.secondary)}/${formatKeyCode(keys.throttle.primary)}` : formatKeyCode(keys.throttle.primary)}] DRIVE · [{formatKeyCode(keys.nitrous.primary)}] NITROUS · [{formatKeyCode(keys.speedbreaker.primary)}] SPEEDBREAKER
                  </span>
                  <span className="text-amber-300 font-bold">HOLD GAS FOR LAUNCH BOOST</span>
                </div>
              </div>
              {onSkipIntro && (
                <button
                  type="button"
                  onClick={onSkipIntro}
                  className="pointer-events-auto px-4 py-1.5 nfs-chamfer-sm bg-amber-400 hover:bg-amber-300 text-black font-display uppercase tracking-wider font-bold text-xs flex items-center gap-1.5 shadow-lg transition-colors cursor-pointer nfs-anim-slide-up"
                >
                  <FastForward className="w-3.5 h-3.5" />
                  <span>Skip Intro [Space]</span>
                </button>
              )}
            </div>
          )}

          {telemetry.cinematicPhase === 'outro' && (
            <>
              <div className="fixed top-20 inset-x-0 z-20 flex justify-center px-4 pointer-events-none">
                <div
                  className={`px-9 py-4 nfs-chamfer nfs-carbon-bg border border-white/25 border-l-4 shadow-2xl nfs-anim-stamp text-center ${
                    telemetry.outroOutcome === 'win'
                      ? 'border-l-amber-400'
                      : telemetry.outroOutcome === 'busted'
                        ? 'border-l-red-500'
                        : 'border-l-slate-400'
                  }`}
                >
                  <div className="text-[10px] font-mono-tabular uppercase tracking-[0.28em] text-slate-300 font-bold mb-1">
                    {telemetry.outroOutcome === 'win'
                      ? `P${telemetry.position} FINISH · ${formatTimeMs(telemetry.totalRaceTimeMs)}`
                      : telemetry.outroOutcome === 'busted'
                        ? `HEAT LEVEL ${telemetry.heatLevel} · LOCKDOWN`
                        : `P${telemetry.position}/${telemetry.totalRacers} · ${formatTimeMs(telemetry.totalRaceTimeMs)}`}
                  </div>
                  <div
                    className={`font-display italic uppercase text-4xl sm:text-5xl font-black tracking-wider leading-none ${
                      telemetry.outroOutcome === 'win'
                        ? 'text-amber-400'
                        : telemetry.outroOutcome === 'busted'
                          ? 'text-red-500'
                          : 'text-white'
                    }`}
                  >
                    {telemetry.outroOutcome === 'win'
                      ? '1ST PLACE VICTORY'
                      : telemetry.outroOutcome === 'busted'
                        ? 'BUSTED BY RPD'
                        : 'FINISH CROSSED'}
                  </div>
                  <div className="text-[11px] font-mono-tabular uppercase tracking-widest text-amber-200/90 mt-1.5 font-bold">
                    {telemetry.outroOutcome === 'win'
                      ? 'ROCKPORT MOST WANTED // VICTORY SHOWCASE'
                      : telemetry.outroOutcome === 'busted'
                        ? 'SUSPECT IMMOBILIZED // UNITS CONVERGING'
                        : 'PHOTO FINISH // CALCULATING PAYOUT'}
                  </div>
                </div>
              </div>
              {!outroModalOpen && (
                <div className="fixed bottom-4 sm:bottom-6 inset-x-0 z-20 flex justify-center px-4 pointer-events-none">
                  <div className="text-[10px] font-mono-tabular uppercase tracking-[0.25em] text-amber-300/85 font-bold nfs-anim-slide-up">
                    {telemetry.outroOutcome === 'win'
                      ? 'LIVE FINISH REPLAY · PREPARING PAYOUT SHEET'
                      : telemetry.outroOutcome === 'busted'
                        ? 'RPD PERIMETER LOCKDOWN · PREPARING REPORT'
                        : 'STANDINGS LOCKED · PREPARING RESULTS'}
                  </div>
                </div>
              )}
            </>
          )}
        </>
      )}

      {/* Top Row (Hidden cleanly during cinema intro/outro for dramatic full-bleed 3D shots) */}
      {telemetry.cinematicPhase !== 'intro' && telemetry.cinematicPhase !== 'outro' && (
      <div className="relative flex items-start justify-between p-2 sm:p-4 gap-2 sm:gap-3">
        <div className="flex items-start gap-1.5 sm:gap-2.5 min-w-0">
        {!hudMinimal ? (
        <>
          <div
            className={`shrink-0 nfs-chamfer nfs-carbon-bg border border-white/18 border-t-2 border-t-amber-400 p-0.5 sm:p-1 ${
              viewportFlags.isShort ? 'w-14 h-14' : 'w-14 h-14 sm:w-24 sm:h-24 md:w-28 md:h-28'
            }`}
          >
            <svg viewBox="0 0 128 128" className="w-full h-full">
              {minimapData.pathD && (
                <path
                  d={minimapData.pathD}
                  fill="none"
                  stroke="#475569"
                  strokeWidth="5"
                  strokeLinejoin="round"
                />
              )}
              {minimapData.shortcutDs.map((sd, idx) => (
                <path
                  key={`sc-${idx}`}
                  d={sd}
                  fill="none"
                  stroke="#34D399"
                  strokeWidth="3.0"
                  strokeDasharray="3 2"
                  strokeLinecap="round"
                />
              ))}
              {minimapData.shortcutEntries.map((pt, idx) => (
                <polygon
                  key={`sce-${idx}`}
                  points={`${pt.x},${pt.y - 4.2} ${pt.x + 4.2},${pt.y} ${pt.x},${pt.y + 4.2} ${pt.x - 4.2},${pt.y}`}
                  fill="#34D399"
                  stroke="#062019"
                  strokeWidth="1.2"
                />
              ))}
              {telemetry.minimapBlips.map((b, idx) => {
                const pt = minimapData.toMap(b.x, b.z);
                if (b.type === 'cooldown') {
                  return <circle key={`cd-${idx}`} cx={pt.x} cy={pt.y} r="3.8" fill="#10B981" stroke="#D1FAE5" strokeWidth="0.9" opacity="0.95" />;
                }
                if (b.type === 'breaker') {
                  return <rect key={`pb-${idx}`} x={pt.x - 2.3} y={pt.y - 2.3} width="4.6" height="4.6" fill="#F59E0B" />;
                }
                if (b.type === 'boostpad') {
                  return (
                    <polygon
                      key={`bp-${idx}`}
                      points={`${pt.x},${pt.y - 3.1} ${pt.x + 3.1},${pt.y} ${pt.x},${pt.y + 3.1} ${pt.x - 3.1},${pt.y}`}
                      fill="#06B6D4"
                      stroke="#E0F2FE"
                      strokeWidth="0.7"
                    />
                  );
                }
                if (b.type === 'pickup') {
                  return <circle key={`pk-${idx}`} cx={pt.x} cy={pt.y} r="2.1" fill="#FACC15" stroke="#D946EF" strokeWidth="0.8" />;
                }
                if (b.type === 'rival') {
                  return <circle key={`rv-${idx}`} cx={pt.x} cy={pt.y} r="3.2" fill="#E2E8F0" />;
                }
                if (b.type === 'rhino') {
                  return <rect key={`rh-${idx}`} x={pt.x - 3} y={pt.y - 3} width="6" height="6" fill="#EF4444" stroke="#F8FAFC" strokeWidth="1" />;
                }
                if (b.type === 'cop') {
                  return <circle key={`cp-${idx}`} cx={pt.x} cy={pt.y} r="3.4" fill="#EF4444" stroke="#3B82F6" strokeWidth="1.5" />;
                }
                return (
                  <polygon
                    key={`pl-${idx}`}
                    points={`${pt.x},${pt.y - 6} ${pt.x + 4.5},${pt.y + 4.5} ${pt.x},${pt.y + 2} ${pt.x - 4.5},${pt.y + 4.5}`}
                    fill="#F59E0B"
                    stroke="#FFFFFF"
                    strokeWidth="1.2"
                    strokeLinejoin="round"
                    transform={`rotate(${-((b.heading ?? 0) * 180) / Math.PI} ${pt.x} ${pt.y})`}
                  />
                );
              })}
            </svg>
          </div>

          <div
            className={`flex flex-col gap-1 sm:gap-1.5 min-w-0 ${
              viewportFlags.isShort ? 'max-w-[168px]' : 'max-w-[152px] sm:max-w-[238px]'
            }`}
          >
          <div className="nfs-chamfer nfs-carbon-bg border border-white/15 border-l-4 border-l-amber-400 px-2 py-1.5 sm:px-3 sm:py-2 space-y-0.5 sm:space-y-1">
            {telemetry.activeMissionTitle ? (
              <div className="border-b border-white/10 pb-1 space-y-0.5">
                <div className="flex items-center justify-between gap-1">
                  <div className="text-[10px] font-display font-bold uppercase tracking-wider text-amber-400 truncate">
                    {telemetry.activeMissionTitle}
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {telemetry.activeMissionModeTag && (
                      <span className="px-1 py-0.5 bg-amber-400/20 text-amber-300 text-[8px] font-mono-tabular font-bold uppercase">
                        {telemetry.activeMissionModeTag}
                      </span>
                    )}
                    {telemetry.aiDifficulty && (
                      <span
                        className={`px-1 py-0.5 text-[8px] font-mono-tabular font-bold uppercase border ${
                          telemetry.aiDifficulty === 'Expert'
                            ? 'bg-red-500/20 border-red-500/60 text-red-300'
                            : telemetry.aiDifficulty === 'Hard'
                              ? 'bg-orange-500/20 border-orange-400/60 text-orange-300'
                              : 'bg-white/8 border-white/15 text-slate-300'
                        }`}
                      >
                        {telemetry.aiDifficulty}
                      </span>
                    )}
                  </div>
                </div>
                {telemetry.missionChecklist.length > 0 ? (
                  <div className="space-y-0.5">
                    {telemetry.missionChecklist.map((item, idx) => (
                      <div key={idx} className="flex items-center justify-between gap-2 text-[9px] font-mono-tabular">
                        <span className={`flex items-center gap-1 truncate ${item.done ? 'text-emerald-300' : 'text-slate-200'}`}>
                          {item.done ? (
                            <CheckCircle2 className="w-2.5 h-2.5 text-emerald-400 shrink-0" />
                          ) : (
                            <Circle className="w-2.5 h-2.5 text-slate-500 shrink-0" />
                          )}
                          <span className="truncate">{item.label}</span>
                        </span>
                        <span className={`font-bold shrink-0 ${item.done ? 'text-emerald-400' : 'text-amber-300'}`}>
                          {item.current}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  telemetry.activeMissionObjective && (
                    <div className="text-[10px] font-mono-tabular text-slate-200 truncate">
                      {telemetry.activeMissionObjective}
                    </div>
                  )
                )}
              </div>
            ) : (
              <div className="border-b border-white/10 pb-1 space-y-0.5">
                <div className="flex items-center justify-between gap-1 text-[9px] font-mono-tabular font-bold uppercase tracking-wider text-amber-400">
                  <span className="flex items-center gap-1 min-w-0">
                    <Target className="w-2.5 h-2.5 shrink-0" />
                    <span className="truncate">{telemetry.objectiveBadge}</span>
                  </span>
                  {telemetry.aiDifficulty && (
                    <span
                      className={`px-1 py-0.2 text-[8px] font-mono-tabular font-bold uppercase shrink-0 border ${
                        telemetry.aiDifficulty === 'Expert'
                          ? 'bg-red-500/20 border-red-500/60 text-red-300'
                          : telemetry.aiDifficulty === 'Hard'
                            ? 'bg-orange-500/20 border-orange-400/60 text-orange-300'
                            : 'bg-white/8 border-white/15 text-slate-300'
                      }`}
                    >
                      {telemetry.aiDifficulty}
                    </span>
                  )}
                </div>
                <div className="text-[10px] text-slate-100 leading-tight line-clamp-2">
                  {telemetry.objectiveHeadline}
                </div>
              </div>
            )}
            {(telemetry.clockLabel || telemetry.weatherState) && (
              <div
                data-testid="world-clock-weather-badge"
                className="flex items-center justify-between gap-2 text-[9px] font-mono-tabular uppercase tracking-wider text-slate-300 border-b border-white/10 pb-1"
              >
                <span className="flex items-center gap-1 text-amber-200 font-bold">
                  {telemetry.dayPhaseLabel === 'Night' || telemetry.dayPhaseLabel === 'Dusk' ? (
                    <Moon className="w-2.5 h-2.5 text-indigo-300 shrink-0" />
                  ) : (
                    <Sun className="w-2.5 h-2.5 text-amber-300 shrink-0" />
                  )}
                  <span>{telemetry.clockLabel ?? '19:20'}</span>
                  <span className="text-slate-400">·</span>
                  <span>{telemetry.dayPhaseLabel ?? 'Dusk'}</span>
                </span>
                <span
                  className={`flex items-center gap-1 font-bold ${
                    telemetry.weatherState === 'rain'
                      ? 'text-cyan-300'
                      : telemetry.weatherState === 'fog'
                        ? 'text-slate-200'
                        : 'text-emerald-300'
                  }`}
                >
                  {telemetry.weatherState === 'rain' ? (
                    <CloudRain className="w-2.5 h-2.5 shrink-0" />
                  ) : telemetry.weatherState === 'fog' ? (
                    <CloudFog className="w-2.5 h-2.5 shrink-0" />
                  ) : null}
                  <span>
                    {telemetry.weatherState === 'rain'
                      ? 'RAIN'
                      : telemetry.weatherState === 'fog'
                        ? 'FOG'
                        : 'CLEAR'}
                  </span>
                </span>
              </div>
            )}
            {mode === 'tollbooth' ? (
              <>
                <div className="flex items-baseline gap-3">
                  <div>
                    <div className="text-[9px] font-display uppercase tracking-wider text-slate-400">TOLL</div>
                    <div
                      className={`font-display text-xl font-bold font-mono-tabular leading-none ${
                        telemetry.tollboothTimeLeftMs < 8000 ? 'text-red-400' : 'text-amber-400'
                      }`}
                    >
                      {(telemetry.tollboothTimeLeftMs / 1000).toFixed(1)}s
                    </div>
                  </div>
                  <div>
                    <div className="text-[9px] font-display uppercase tracking-wider text-slate-400">GATES</div>
                    <div className="font-display text-xl font-bold text-white tabular-nums leading-none">
                      {telemetry.tollboothCheckpoint}
                      <span className="text-xs text-slate-400">/{telemetry.tollboothTotal}</span>
                    </div>
                  </div>
                  <div>
                    <div className="text-[9px] font-display uppercase tracking-wider text-slate-400">LAP</div>
                    <div className="font-display text-xl font-bold text-slate-200 tabular-nums leading-none">
                      {telemetry.lap}
                      <span className="text-xs text-slate-400">/{telemetry.totalLaps}</span>
                    </div>
                  </div>
                </div>
                <div className="text-[11px] font-mono-tabular text-slate-300">
                  {formatTimeMs(telemetry.totalRaceTimeMs)} · {formatCurrency(telemetry.sessionBounty)}
                </div>
              </>
            ) : mode === 'speedtrap' ? (
              <>
                <div className="flex items-baseline gap-3">
                  <div>
                    <div className="text-[9px] font-display uppercase tracking-wider text-slate-400">RADAR</div>
                    <div className="font-display text-xl font-bold text-cyan-300 font-mono-tabular leading-none">
                      {telemetry.speedTrapTotalKmh}
                    </div>
                  </div>
                  <div>
                    <div className="text-[9px] font-display uppercase tracking-wider text-slate-400">LEAD</div>
                    <div
                      className={`font-display text-lg font-bold font-mono-tabular leading-none ${
                        telemetry.speedTrapTotalKmh >= telemetry.speedTrapLeaderKmh
                          ? 'text-emerald-400'
                          : 'text-amber-400'
                      }`}
                    >
                      {telemetry.speedTrapLeaderKmh}
                    </div>
                  </div>
                  <div>
                    <div className="text-[9px] font-display uppercase tracking-wider text-slate-400">TRAP</div>
                    <div className="font-display text-lg font-bold text-white tabular-nums leading-none">
                      {telemetry.speedTrapHits}
                    </div>
                  </div>
                </div>
                <div className="text-[11px] font-mono-tabular text-slate-300 flex items-center gap-1.5">
                  <span>P{telemetry.position}/{telemetry.activeRacers}</span>
                  {telemetry.speedTrapTargetKmh > 0 && (
                    <span className="text-amber-400">· Target {telemetry.speedTrapTargetKmh}</span>
                  )}
                </div>
              </>
            ) : mode === 'drift' && telemetry.drift ? (
              <>
                <div className="flex items-baseline justify-between gap-2">
                  <div>
                    <div className="text-[9px] font-display uppercase tracking-wider text-slate-400">BANKED</div>
                    <div
                      className={`font-display text-xl font-bold font-mono-tabular leading-none ${
                        telemetry.drift.bankedScore >= telemetry.drift.targetScore
                          ? 'text-emerald-400'
                          : 'text-amber-400'
                      }`}
                    >
                      {telemetry.drift.bankedScore.toLocaleString()}
                    </div>
                  </div>
                  <div>
                    <div className="text-[9px] font-display uppercase tracking-wider text-slate-400">TARGET</div>
                    <div className="font-display text-base font-bold text-slate-200 font-mono-tabular leading-none">
                      {telemetry.drift.targetScore.toLocaleString()}
                    </div>
                  </div>
                  <div>
                    <div className="text-[9px] font-display uppercase tracking-wider text-slate-400">TIME</div>
                    <div
                      className={`font-display text-lg font-bold font-mono-tabular leading-none ${
                        telemetry.drift.timeLeftMs <= 15000 ? 'text-red-400 animate-pulse' : 'text-white'
                      }`}
                    >
                      {(telemetry.drift.timeLeftMs / 1000).toFixed(1)}s
                    </div>
                  </div>
                </div>
                <div className="h-1 bg-white/10 overflow-hidden">
                  <div
                    className={`h-full transition-[width] duration-100 ${
                      telemetry.drift.bankedScore >= telemetry.drift.targetScore ? 'bg-emerald-400' : 'bg-amber-400'
                    }`}
                    style={{
                      width: `${Math.min(
                        100,
                        Math.round((telemetry.drift.bankedScore / Math.max(1, telemetry.drift.targetScore)) * 100),
                      )}%`,
                    }}
                  />
                </div>
                <div className="text-[10px] font-mono-tabular flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
                  <span className="font-bold uppercase text-cyan-300">
                    RANK {telemetry.drift.rank}
                  </span>
                  <span className={telemetry.drift.atRiskScore > 0 ? 'text-amber-300 font-bold' : 'text-slate-400'}>
                    x{telemetry.drift.multiplier.toFixed(1)} · RISK +{telemetry.drift.atRiskScore.toLocaleString()}
                  </span>
                </div>
              </>
            ) : mode !== 'pursuit' && mode !== 'freeroam' ? (
              <>
                <div className="flex items-baseline gap-3">
                  <div>
                    <div className="text-[9px] font-display uppercase tracking-wider text-slate-400">POS</div>
                    <div className="font-display text-xl font-bold text-amber-400 tabular-nums leading-none">
                      {telemetry.position}
                      <span className="text-xs text-slate-400">/{telemetry.activeRacers}</span>
                    </div>
                  </div>
                  <div>
                    <div className="text-[9px] font-display uppercase tracking-wider text-slate-400">
                      {mode === 'sprint' ? 'SPRINT' : mode === 'knockout' ? 'KO' : 'LAP'}
                    </div>
                    <div className="font-display text-xl font-bold text-white tabular-nums leading-none">
                      {telemetry.lap}
                      <span className="text-xs text-slate-400">/{telemetry.totalLaps}</span>
                    </div>
                  </div>
                  {telemetry.activeRacers > 1 && (
                    <div>
                      <div className="text-[9px] font-display uppercase tracking-wider text-slate-400">GAP</div>
                      <div
                        className={`font-mono-tabular text-xs font-bold leading-none ${
                          telemetry.gapMeters >= 0 ? 'text-emerald-400' : 'text-red-400'
                        }`}
                      >
                        {telemetry.gapMeters >= 0 ? `+${telemetry.gapMeters}m` : `${telemetry.gapMeters}m`}
                      </div>
                    </div>
                  )}
                </div>
                <div className="text-[11px] font-mono-tabular text-slate-300 flex items-center gap-2">
                  <span>
                    {formatTimeMs(telemetry.lapTimeMs)}
                    {telemetry.bestLapMs > 0 && (
                      <span className="text-amber-400"> · B {formatTimeMs(telemetry.bestLapMs)}</span>
                    )}
                  </span>
                  {mode === 'knockout' &&
                    telemetry.position === telemetry.activeRacers &&
                    telemetry.activeRacers > 1 && (
                      <span className="px-1 py-0.2 bg-red-500/25 border border-red-500/60 text-red-300 text-[9px] font-display font-bold uppercase">
                        RISK
                      </span>
                    )}
                </div>
              </>
            ) : (
              <>
                <div className="text-[9px] font-display uppercase tracking-wider text-slate-400">
                  {mode === 'freeroam' ? 'FREE ROAM' : 'PURSUIT'}
                </div>
                <div className="font-display text-xl font-bold text-white font-mono-tabular leading-none">
                  {formatTimeMs(telemetry.totalRaceTimeMs)}
                </div>
                <div className="text-[11px] font-mono-tabular text-slate-300">
                  {formatCurrency(telemetry.sessionBounty)} · Near Miss {telemetry.nearMissCount}
                </div>
              </>
            )}
            {((telemetry.damagePercent ?? 0) > 0 ||
              telemetry.inServiceBay ||
              Boolean(telemetry.damageWarning) ||
              telemetry.shortcutsTaken > 0 ||
              (telemetry.overtakesCount ?? 0) > 0 ||
              (telemetry.lastSectorDeltaMs !== null &&
                telemetry.lastSectorDeltaMs !== undefined &&
                telemetry.lastSectorDeltaMs !== 0)) && (
              <div className="text-[9px] font-mono-tabular space-y-1 pt-0.5">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  {telemetry.shortcutsTaken > 0 && (
                    <span className="text-emerald-400 font-bold">SHORTCUTS {telemetry.shortcutsTaken}</span>
                  )}
                  {(telemetry.overtakesCount ?? 0) > 0 && (
                    <span className="text-cyan-300 font-bold">PASSES {telemetry.overtakesCount}</span>
                  )}
                  {telemetry.lastSectorDeltaMs !== null &&
                    telemetry.lastSectorDeltaMs !== undefined &&
                    telemetry.lastSectorDeltaMs !== 0 && (
                      <span
                        className={`font-bold ${
                          telemetry.lastSectorDeltaMs < 0 ? 'text-emerald-400' : 'text-amber-300'
                        }`}
                      >
                        SEC {telemetry.lastSectorDeltaMs < 0 ? '-' : '+'}
                        {(Math.abs(telemetry.lastSectorDeltaMs) / 1000).toFixed(2)}S
                      </span>
                    )}
                  {(telemetry.damagePercent ?? 0) > 0 && (
                    <span
                      className={`inline-flex items-center gap-1 font-bold ${
                        (telemetry.damagePercent ?? 0) >= 65 ? 'text-red-400' : 'text-amber-300'
                      }`}
                    >
                      <Wrench className="w-2.5 h-2.5 inline" /> DMG {telemetry.damagePercent}%
                      {(telemetry.damagePercent ?? 0) >= 65 &&
                        (telemetry.aiDifficulty === 'Hard' || telemetry.aiDifficulty === 'Expert') &&
                        ' · CRITICAL'}
                    </span>
                  )}
                  {telemetry.inServiceBay && (
                    <span className="text-cyan-300 font-bold animate-pulse">
                      SERVICE BAY · REPAIRING
                    </span>
                  )}
                </div>
                {telemetry.damageWarning && (
                  <div className="text-[9px] font-bold uppercase tracking-wide text-red-300 bg-red-500/15 border border-red-400/35 px-1.5 py-0.5 leading-tight">
                    {telemetry.damageWarning}
                  </div>
                )}
                {telemetry.damageSystems && (telemetry.damagePercent ?? 0) >= 12 && (
                  <div className="grid grid-cols-6 gap-1 text-[8px] font-mono-tabular uppercase">
                    {(
                      [
                        ['ENG', telemetry.damageSystems.engine],
                        ['RAD', telemetry.damageSystems.radiator],
                        ['STR', telemetry.damageSystems.steering],
                        ['BRK', telemetry.damageSystems.brakes],
                        ['TYR', telemetry.damageSystems.tyres],
                        ['BDY', telemetry.damageSystems.body],
                      ] as const
                    ).map(([label, pct]) => (
                      <div
                        key={label}
                        className={`px-1 py-0.5 border text-center leading-none ${
                          pct >= 55
                            ? 'border-red-500/60 bg-red-500/15 text-red-300'
                            : pct >= 25
                              ? 'border-amber-400/50 bg-amber-500/10 text-amber-200'
                              : 'border-white/10 bg-white/5 text-slate-400'
                        }`}
                      >
                        {label} {pct}%
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
          {telemetry.opponents &&
            telemetry.opponents.length > 0 &&
            !(telemetry.countdown > 0 && (viewportFlags.isNarrowPortrait || viewportFlags.isShort)) && (
            <div className="pointer-events-auto nfs-chamfer nfs-carbon-bg border border-white/15 border-l-4 border-l-cyan-400 px-2 py-1 sm:px-2.5 sm:py-1.5 space-y-1">
              <button
                type="button"
                aria-expanded={!opponentsCollapsed}
                aria-label="Toggle Opponents List"
                onClick={(e) => {
                  e.currentTarget.blur();
                  setOpponentsCollapsed((v) => !v);
                }}
                className="w-full flex items-center justify-between gap-2 text-left cursor-pointer"
              >
                <span className="font-display text-[9px] font-bold uppercase tracking-wider text-cyan-300">
                  OPPONENTS ({telemetry.opponents.length})
                </span>
                <span className="flex items-center gap-1 font-mono-tabular text-[9px] uppercase text-slate-300">
                  <span>
                    {telemetry.opponents.filter((o) => o.status === 'racing').length} RUN
                    {telemetry.opponents.some((o) => o.status === 'busted')
                      ? ` · ${telemetry.opponents.filter((o) => o.status === 'busted').length} BUST`
                      : ''}
                  </span>
                  {opponentsCollapsed ? <ChevronDown className="w-3 h-3" /> : <ChevronUp className="w-3 h-3" />}
                </span>
              </button>
              {!opponentsCollapsed && (
              <div className="space-y-0.5 pt-0.5 border-t border-white/10">
                {telemetry.opponents.map((opp) => {
                  const isBusted = opp.status === 'busted';
                  const isKo = opp.status === 'knocked_out';
                  const isFin = opp.status === 'finished';
                  return (
                    <div
                      key={opp.id}
                      className={`bg-[#0B0E14] border px-1.5 py-0.5 space-y-0.5 ${
                        isBusted
                          ? 'border-red-500/45 opacity-85'
                          : isKo
                            ? 'border-white/10 opacity-65'
                            : 'border-white/12'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <div className="flex items-center gap-1 min-w-0">
                          <span className="font-mono-tabular text-[9px] font-bold text-slate-400 shrink-0">
                            P{opp.position}
                          </span>
                          <span
                            className="w-1 h-3 shrink-0"
                            style={{ backgroundColor: opp.paintHex || '#E2E8F0' }}
                          />
                          <span
                            className={`text-[10px] font-bold truncate ${
                              isBusted || isKo ? 'line-through text-slate-400' : 'text-white'
                            }`}
                          >
                            {opp.name}
                          </span>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          {!isBusted && !isKo && (
                            <span
                              className={`font-mono-tabular text-[9px] font-bold ${
                                opp.gapMeters > 0 ? 'text-red-300' : 'text-emerald-300'
                              }`}
                            >
                              {opp.gapMeters >= 0 ? `+${opp.gapMeters}m` : `${opp.gapMeters}m`}
                            </span>
                          )}
                          <span
                            className={`px-1 py-0.2 text-[8px] font-display font-bold uppercase border ${
                              isBusted
                                ? 'bg-red-500/25 border-red-500/60 text-red-300'
                                : isKo
                                  ? 'bg-slate-700/60 border-slate-500/40 text-slate-300'
                                  : isFin
                                    ? 'bg-amber-400/20 border-amber-400/50 text-amber-300'
                                    : 'bg-emerald-500/20 border-emerald-500/50 text-emerald-300'
                            }`}
                          >
                            {isBusted ? 'BUSTED' : isKo ? 'KO' : isFin ? 'FIN' : 'RACING'}
                          </span>
                        </div>
                      </div>
                      {opp.status === 'racing' && opp.bustProgress > 5 && (
                        <div className="flex items-center gap-1.5">
                          <span className="text-[8px] font-mono-tabular uppercase text-red-300 font-bold shrink-0">
                            PIN {opp.bustProgress}%
                          </span>
                          <div className="flex-1 h-1 bg-white/10 overflow-hidden">
                            <div
                              className="h-full bg-red-500"
                              style={{ width: `${Math.min(100, opp.bustProgress)}%` }}
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
              )}
            </div>
          )}
          </div>
        </>
        ) : (
          <div className="nfs-chamfer-sm nfs-carbon-bg border border-white/15 border-l-4 border-l-amber-400 px-3 py-1.5 flex items-baseline gap-3">
            <span className="font-display text-lg font-bold text-amber-400 tabular-nums">
              P{telemetry.position}/{telemetry.activeRacers}
            </span>
            <span className="font-display text-sm font-bold text-white tabular-nums">
              L{telemetry.lap}/{telemetry.totalLaps}
            </span>
            <span className="font-mono-tabular text-xs text-slate-300">
              {formatTimeMs(telemetry.lapTimeMs)}
            </span>
          </div>
        )}
          {showDebug && telemetry.countdown <= 0 && telemetry.devTelemetry && (
            <div className="nfs-chamfer nfs-carbon-bg border border-cyan-400/45 border-l-4 border-l-cyan-400 px-3.5 py-2.5 w-[310px] space-y-2 text-[10px] font-mono-tabular">
              <div className="flex items-center justify-between border-b border-white/10 pb-1">
                <span className="font-display font-bold uppercase tracking-wider text-cyan-300 text-[11px]">
                  DEV TELEMETRY [F3 / `]
                </span>
                <span className="text-amber-300 font-bold uppercase">
                  {SURFACE_MODIFIERS[telemetry.devTelemetry.surface].label}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-x-2 gap-y-1 text-slate-200">
                <div>
                  FPS{' '}
                  <span className="text-white font-bold">
                    {telemetry.devTelemetry.fps}/{telemetry.targetFps ?? fpsMode}
                  </span>
                </div>
                <div>
                  FRM <span className="text-white font-bold">{telemetry.devTelemetry.frameMs.toFixed(1)}ms</span>
                </div>
                <div>
                  PHY <span className="text-emerald-300 font-bold">{telemetry.devTelemetry.physicsMs.toFixed(2)}ms</span>
                </div>
                <div>
                  DRAW <span className="text-white font-bold">{telemetry.devTelemetry.drawCalls}</span>
                </div>
                <div>
                  ENT <span className="text-white font-bold">{telemetry.devTelemetry.activeEntities}</span>
                </div>
                <div>
                  STEP <span className="text-cyan-300 font-bold">{telemetry.devTelemetry.substeps}x120Hz</span>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-1.5 pt-1 border-t border-white/10">
                {telemetry.devTelemetry.wheels.map((w) => {
                  const slipPct = Math.round(w.slipRatio * 100);
                  const compPct = Math.round(w.compression * 100);
                  return (
                    <div key={w.id} className="bg-[#0B0E14] border border-white/10 px-2 py-1 space-y-0.5">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-amber-300">{w.id}</span>
                        <span className="text-slate-300">{Math.round(w.loadN)}N</span>
                      </div>
                      <div className="flex items-center justify-between text-slate-400">
                        <span>SLP {slipPct}%</span>
                        <span>ANG {w.slipAngleDeg.toFixed(0)}°</span>
                      </div>
                      <div className="h-1 bg-white/10 overflow-hidden">
                        <div
                          className={`h-full ${compPct > 80 ? 'bg-red-400' : 'bg-cyan-400'}`}
                          style={{ width: `${compPct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
          {aiDebugOpen && telemetry.countdown <= 0 && telemetry.aiDebugEntries && telemetry.aiDebugEntries.length > 0 && (
            <div className="nfs-chamfer nfs-carbon-bg border border-amber-400/45 border-l-4 border-l-amber-400 px-3.5 py-2.5 w-[350px] space-y-1.5 text-[10px] font-mono-tabular">
              <div className="flex items-center justify-between border-b border-white/10 pb-1">
                <span className="font-display font-bold uppercase tracking-wider text-amber-300 text-[11px]">
                  AI DEBUG [{formatKeyCode(keys.toggleAiDebug.primary)}] · {telemetry.aiDifficulty ?? 'MEDIUM'}
                </span>
                <span className="text-slate-300">
                  LAST MARGIN:{' '}
                  <span
                    className={
                      telemetry.lastWinMarginSec == null
                        ? 'text-slate-400'
                        : telemetry.lastWinMarginSec >= 0
                          ? 'text-emerald-300 font-bold'
                          : 'text-red-300 font-bold'
                    }
                  >
                    {telemetry.lastWinMarginSec == null
                      ? '--'
                      : `${telemetry.lastWinMarginSec >= 0 ? '+' : ''}${telemetry.lastWinMarginSec.toFixed(1)}s`}
                  </span>
                </span>
              </div>
              <div className="space-y-1">
                {telemetry.aiDebugEntries.map((ai, i) => {
                  const trait = AI_PERSONALITY_TRAITS[ai.personality];
                  return (
                    <div key={`${ai.name}-${i}`} className="bg-[#0B0E14] border border-white/10 px-2 py-1 space-y-0.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-white truncate">
                          {ai.name}{' '}
                          <span className="text-[9px] text-cyan-300">[{trait.shortTag}]</span>
                        </span>
                        <span
                          className={`px-1 py-0.2 text-[9px] font-bold uppercase ${
                            ai.action === 'NOS' || ai.action === 'DRAFT'
                              ? 'bg-cyan-500/20 text-cyan-300'
                              : ai.action === 'PASS' || ai.action === 'DEFEND'
                                ? 'bg-amber-400/20 text-amber-300'
                                : ai.action === 'BRAKE' || ai.action === 'DODGE' || ai.action === 'BUSTED' || ai.action === 'SLIP'
                                  ? 'bg-red-500/20 text-red-300'
                                  : 'bg-white/10 text-slate-300'
                          }`}
                        >
                          {ai.action}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-slate-300">
                        <span>
                          {ai.speedKmh}/{ai.targetSpeedKmh} <span className="text-slate-500">km/h</span>
                        </span>
                        <span className="text-cyan-300">SKL {ai.skill.toFixed(2)}</span>
                        <span className="text-emerald-300">RUB x{ai.adaptiveMult.toFixed(2)}</span>
                        {ai.dynamicScale !== undefined && (
                          <span className="text-amber-300">DYN x{ai.dynamicScale.toFixed(2)}</span>
                        )}
                        <span className="text-slate-400">MIS {ai.mistakes}</span>
                        <span className={ai.gapMeters >= 0 ? 'text-amber-300' : 'text-sky-300'}>
                          GAP {ai.gapMeters >= 0 ? `+${ai.gapMeters}m` : `${ai.gapMeters}m`}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Top-Right: Pursuit Status, Police Scanner & Utility Buttons */}
        <div className="flex flex-col-reverse sm:flex-row items-end sm:items-start gap-1.5 sm:gap-2.5 shrink-0">
          <div className="flex flex-col items-end gap-1.5 sm:gap-2">
            {telemetry.pursuitState !== 'none' && (
              <div
                className={`nfs-chamfer nfs-carbon-bg border border-white/15 border-l-4 px-2.5 py-1.5 sm:px-4 sm:py-2.5 min-w-[168px] sm:min-w-[224px] space-y-1 sm:space-y-1.5 ${
                  telemetry.pursuitState === 'cooldown' || telemetry.pursuitState === 'evaded'
                    ? 'border-l-emerald-400'
                    : 'border-l-red-500'
                }`}
              >
                <div className="flex items-center justify-between gap-3">
                  <span
                    className={`font-display text-xs font-bold tracking-wider uppercase flex items-center gap-1.5 ${
                      telemetry.pursuitState === 'cooldown'
                        ? 'text-emerald-400'
                        : telemetry.pursuitState === 'evaded'
                          ? 'text-emerald-300'
                          : 'text-red-400'
                    }`}
                  >
                    <ShieldAlert className="w-3.5 h-3.5" />
                    {telemetry.pursuitState === 'cooldown'
                      ? 'COOLDOWN'
                      : telemetry.pursuitState === 'evaded'
                        ? 'EVADED'
                        : 'PURSUIT ACTIVE'}
                  </span>
                  <span className="text-xs font-mono-tabular font-bold text-amber-400 flex items-center gap-1">
                    <Flame className="w-3.5 h-3.5" />
                    HEAT {telemetry.heatLevel}
                  </span>
                </div>

                <div className="grid grid-cols-5 gap-1">
                  {[1, 2, 3, 4, 5].map((lvl) => (
                    <div
                      key={lvl}
                      className={`h-1.5 ${
                        lvl <= telemetry.heatLevel
                          ? lvl >= 4
                            ? 'bg-red-500'
                            : 'bg-amber-400'
                          : 'bg-white/12'
                      }`}
                    />
                  ))}
                </div>

                <div className="flex items-center justify-between text-[10px] font-mono-tabular uppercase">
                  <span
                    className={
                      telemetry.inCooldownZone
                        ? 'text-emerald-300 font-bold'
                        : telemetry.policeLosActive
                          ? 'text-red-300 font-bold'
                          : 'text-amber-300'
                    }
                  >
                    {telemetry.inCooldownZone
                      ? 'HIDING BAY COVER'
                      : telemetry.policeLosActive
                        ? 'VISUAL LOS LOCKED'
                        : 'LOS BROKEN'}
                  </span>
                  {telemetry.helicopterActive && (
                    <span
                      className={
                        (telemetry.chopperJammedTimer ?? 0) > 0
                          ? 'text-cyan-300 font-bold'
                          : telemetry.inCooldownZone
                            ? 'text-slate-400'
                            : 'text-amber-300 font-bold'
                      }
                    >
                      {(telemetry.chopperJammedTimer ?? 0) > 0
                        ? `CHOPPER JAMMED ${telemetry.chopperJammedTimer?.toFixed(0)}S`
                        : telemetry.inCooldownZone
                          ? 'CHOPPER MASKED'
                          : 'CHOPPER 2'}
                    </span>
                  )}
                </div>

                {telemetry.pursuitState === 'cooldown' ? (
                  <div className="space-y-0.5">
                    <div className="flex justify-between text-[11px] text-emerald-300 font-mono-tabular uppercase">
                      <span>Evading</span>
                      <span>{Math.round(telemetry.evadeProgress)}%</span>
                    </div>
                    <div className="h-1.5 bg-white/12 overflow-hidden">
                      <div className="h-full bg-emerald-400" style={{ width: `${telemetry.evadeProgress}%` }} />
                    </div>
                  </div>
                ) : (
                  telemetry.bustProgress > 2 && (
                    <div className="space-y-0.5">
                      <div className="flex justify-between text-[11px] text-red-400 font-mono-tabular font-bold uppercase">
                        <span>BUSTED WARNING</span>
                        <span>{Math.round(telemetry.bustProgress)}%</span>
                      </div>
                      <div className="h-1.5 bg-white/12 overflow-hidden">
                        <div className="h-full bg-red-500" style={{ width: `${telemetry.bustProgress}%` }} />
                      </div>
                    </div>
                  )
                )}

                <div className="pointer-events-auto pt-0.5 space-y-1">
                  <button
                    type="button"
                    disabled={!telemetry.jammerReady || !onTriggerJammer}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onTriggerJammer?.();
                    }}
                    className={`w-full px-2 py-1 nfs-chamfer-sm border flex items-center justify-between text-[10px] font-mono-tabular font-bold uppercase tracking-wider transition-colors ${
                      telemetry.jammerReady
                        ? 'bg-cyan-500/25 border-cyan-400 text-cyan-200 hover:bg-cyan-400 hover:text-black cursor-pointer'
                        : 'bg-white/5 border-white/15 text-slate-400 cursor-default'
                    }`}
                  >
                    <span className="flex items-center gap-1">
                      <Zap className="w-3 h-3 text-cyan-300" />
                      EMP JAMMER
                    </span>
                    <span>
                      {(telemetry.jammerActiveTimer ?? 0) > 0
                        ? `CLOAK ${telemetry.jammerActiveTimer?.toFixed(1)}S`
                        : telemetry.jammerReady
                          ? `READY [${formatKeyCode(keys.jammer.primary)}]`
                          : `${telemetry.jammerCharge ?? 0}%`}
                    </span>
                  </button>
                  <div className="h-1 bg-white/12 overflow-hidden">
                    <div
                      className={`h-full transition-[width] duration-75 ${
                        telemetry.jammerReady ? 'bg-cyan-400' : 'bg-fuchsia-400'
                      }`}
                      style={{ width: `${Math.max(0, Math.min(100, telemetry.jammerCharge ?? 0))}%` }}
                    />
                  </div>
                </div>

                {telemetry.activeEscapeHint && (
                  <div className="px-2 py-1 bg-emerald-500/15 border border-emerald-400/40 text-[10px] font-mono-tabular font-bold text-emerald-200 uppercase leading-tight">
                    {telemetry.activeEscapeHint}
                  </div>
                )}

                <div className="flex items-center justify-between text-xs font-mono-tabular text-slate-300">
                  <span>Bounty {formatCurrency(telemetry.sessionBounty)}</span>
                  <span>Cops {telemetry.activeCops} · KO {telemetry.copsTakedowns}</span>
                </div>
              </div>
            )}

            {telemetry.radioDispatch && (
              <div className="max-w-[295px] nfs-chamfer-sm nfs-carbon-bg border border-white/15 border-l-4 border-l-red-500 px-3.5 py-2 flex items-start gap-2 text-xs text-slate-200">
                <Radio className="w-3.5 h-3.5 text-red-400 shrink-0 mt-0.5" />
                <span className="font-mono-tabular text-[11px] leading-snug">{telemetry.radioDispatch}</span>
              </div>
            )}
          </div>

          <div className="pointer-events-auto relative flex items-center gap-1 sm:gap-1.5 shrink-0">
            {mode === 'freeroam' && onFinishFreeroam && (
              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onFinishFreeroam();
                }}
                title="Bank Bounty & Finish Run"
                aria-label="Bank Bounty and Finish Run"
                className="px-2 py-1.5 sm:px-2.5 sm:py-2 nfs-chamfer-sm bg-amber-400 hover:bg-amber-300 text-black font-display font-bold uppercase tracking-wider text-[11px] sm:text-xs flex items-center gap-1 sm:gap-1.5 transition-colors cursor-pointer"
              >
                <Flag className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Bank Run</span>
                <span className="sm:hidden">Bank</span>
              </button>
            )}
            {onRewind && (
              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onRewind();
                }}
                disabled={
                  (!telemetry.rewindUnlimited && (telemetry.rewindsLeft ?? 0) <= 0) ||
                  (telemetry.rewindBufferSec ?? 0) < 0.25
                }
                title={`Rewind 2.75s (${formatKeyCode(keys.rewind.primary)})`}
                aria-label="Rewind"
                className="px-2 py-1.5 sm:px-2.5 sm:py-2 nfs-chamfer-sm nfs-carbon-bg border border-white/18 text-slate-200 hover:text-cyan-300 hover:border-cyan-400/60 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer flex items-center gap-1 text-[11px] font-mono-tabular font-bold"
              >
                <History className="w-3.5 h-3.5" />
                <span>{telemetry.rewindUnlimited ? '∞' : telemetry.rewindsLeft ?? 0}</span>
              </button>
            )}
            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                onCycleCamera();
              }}
              title={`Switch Camera (${formatKeyCode(keys.cycleCamera.primary)}) · Current: ${CAMERA_MODE_SPECS[telemetry.cameraMode ?? cameraMode ?? 'chase_far'].label}`}
              aria-label="Switch Camera"
              className="px-2 py-1.5 sm:px-2.5 sm:py-2 nfs-chamfer-sm nfs-carbon-bg border border-white/18 text-slate-200 hover:text-amber-400 hover:border-amber-400/60 transition-colors cursor-pointer flex items-center gap-1"
            >
              <Camera className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              <span className="text-[10px] font-mono-tabular font-bold text-amber-300">
                {CAMERA_MODE_SPECS[telemetry.cameraMode ?? cameraMode ?? 'chase_far'].shortLabel}
              </span>
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                onSkipTrack();
              }}
              title={`Next Music Track (${formatKeyCode(keys.nextMusicTrack.primary)})`}
              aria-label="Next Music Track"
              className="hidden sm:inline-flex p-2 nfs-chamfer-sm nfs-carbon-bg border border-white/18 text-slate-200 hover:text-amber-400 hover:border-amber-400/60 transition-colors cursor-pointer"
            >
              <SkipForward className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                setHudMinimal((v) => !v);
                setToolsOpen(false);
              }}
              title={hudMinimal ? 'Show Full HUD (H)' : 'Clean HUD (H)'}
              aria-label={hudMinimal ? 'Show Full HUD' : 'Clean HUD'}
              className={`hidden sm:inline-flex p-2 nfs-chamfer-sm nfs-carbon-bg border transition-colors cursor-pointer ${
                hudMinimal
                  ? 'border-amber-400 text-amber-300'
                  : 'border-white/18 text-slate-200 hover:text-amber-400 hover:border-amber-400/60'
              }`}
            >
              {hudMinimal ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                setToolsOpen((v) => !v);
              }}
              title="Race Tools & Audio"
              aria-label="Race Tools and Audio"
              aria-expanded={toolsOpen}
              className={`p-1.5 sm:p-2 nfs-chamfer-sm nfs-carbon-bg border transition-colors cursor-pointer ${
                toolsOpen
                  ? 'border-amber-400 text-amber-400'
                  : 'border-white/18 text-slate-200 hover:text-amber-400 hover:border-amber-400/60'
              }`}
            >
              <MoreHorizontal className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                onPause();
              }}
              title="Pause (Esc)"
              aria-label="Pause Race"
              className="p-1.5 sm:p-2 nfs-chamfer-sm nfs-carbon-bg border border-white/18 text-slate-200 hover:text-amber-400 hover:border-amber-400/60 transition-colors cursor-pointer"
            >
              <Pause className="w-4 h-4" />
            </button>

            {toolsOpen && (
              <div className="absolute right-0 top-11 w-48 nfs-chamfer-sm nfs-carbon-bg border border-amber-400/45 p-1.5 shadow-2xl z-30 space-y-1 text-xs font-display uppercase tracking-wide">
                {onInstantRestart && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      setToolsOpen(false);
                      onInstantRestart();
                    }}
                    className="w-full px-2.5 py-1.5 text-left text-slate-200 hover:bg-white/10 hover:text-amber-300 flex items-center justify-between cursor-pointer"
                  >
                    <span className="flex items-center gap-2"><RotateCcw className="w-3.5 h-3.5" /> Restart</span>
                    <span className="text-[10px] font-mono-tabular text-slate-400">{formatKeyCode(keys.instantRestart.primary)}</span>
                  </button>
                )}
                {onToggleTuning && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      setToolsOpen(false);
                      onToggleTuning();
                    }}
                    className={`w-full px-2.5 py-1.5 text-left hover:bg-white/10 flex items-center justify-between cursor-pointer ${
                      tuningOpen ? 'text-amber-400 font-bold' : 'text-slate-200'
                    }`}
                  >
                    <span className="flex items-center gap-2"><Sliders className="w-3.5 h-3.5" /> Live Tune</span>
                    <span className="text-[10px] font-mono-tabular text-slate-400">{formatKeyCode(keys.toggleTuning.primary)}</span>
                  </button>
                )}
                {onToggleGhost && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onToggleGhost();
                    }}
                    className={`w-full px-2.5 py-1.5 text-left hover:bg-white/10 flex items-center justify-between cursor-pointer ${
                      telemetry.ghostEnabled ? 'text-cyan-300 font-bold' : 'text-slate-200'
                    }`}
                  >
                    <span className="flex items-center gap-2"><Ghost className="w-3.5 h-3.5" /> Ghost</span>
                    <span className="text-[10px] font-mono-tabular text-slate-400">{telemetry.ghostEnabled ? 'ON' : 'OFF'}</span>
                  </button>
                )}
                {onToggleAiDebug && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onToggleAiDebug();
                    }}
                    className={`w-full px-2.5 py-1.5 text-left hover:bg-white/10 flex items-center justify-between cursor-pointer ${
                      aiDebugOpen ? 'text-amber-300 font-bold' : 'text-slate-200'
                    }`}
                  >
                    <span className="flex items-center gap-2"><Bot className="w-3.5 h-3.5" /> AI Lines</span>
                    <span className="text-[10px] font-mono-tabular text-slate-400">{aiDebugOpen ? 'ON' : 'OFF'}</span>
                  </button>
                )}
                {onToggleDebug && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onToggleDebug();
                    }}
                    className={`w-full px-2.5 py-1.5 text-left hover:bg-white/10 flex items-center justify-between cursor-pointer ${
                      showDebug ? 'text-cyan-300 font-bold' : 'text-slate-200'
                    }`}
                  >
                    <span className="flex items-center gap-2"><Activity className="w-3.5 h-3.5" /> Dev Stats</span>
                    <span className="text-[10px] font-mono-tabular text-slate-400">{showDebug ? 'ON' : 'OFF'}</span>
                  </button>
                )}
                <div className="border-t border-white/10 my-0.5" />
                <button
                  type="button"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onSkipTrack();
                  }}
                  className="sm:hidden w-full px-2.5 py-1.5 text-left text-slate-200 hover:bg-white/10 hover:text-amber-300 flex items-center justify-between cursor-pointer"
                >
                  <span className="flex items-center gap-2"><SkipForward className="w-3.5 h-3.5" /> Next Track</span>
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    setHudMinimal((v) => !v);
                    setToolsOpen(false);
                  }}
                  className="sm:hidden w-full px-2.5 py-1.5 text-left text-slate-200 hover:bg-white/10 hover:text-amber-300 flex items-center justify-between cursor-pointer"
                >
                  <span className="flex items-center gap-2">{hudMinimal ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />} Clean HUD</span>
                  <span className="text-[10px] font-mono-tabular text-slate-400">{hudMinimal ? 'ON' : 'OFF'}</span>
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onToggleMusicMute();
                  }}
                  className={`w-full px-2.5 py-1.5 text-left hover:bg-white/10 flex items-center justify-between cursor-pointer ${
                    musicMuted ? 'text-red-400' : 'text-slate-200'
                  }`}
                >
                  <span className="flex items-center gap-2"><Music className="w-3.5 h-3.5" /> Music</span>
                  <span className="text-[10px] font-mono-tabular text-slate-400">{musicMuted ? 'MUTED' : 'ON'}</span>
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onToggleMute();
                  }}
                  className={`w-full px-2.5 py-1.5 text-left hover:bg-white/10 flex items-center justify-between cursor-pointer ${
                    muted ? 'text-red-400' : 'text-slate-200'
                  }`}
                >
                  <span className="flex items-center gap-2">{muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />} Master Audio</span>
                  <span className="text-[10px] font-mono-tabular text-slate-400">{muted ? 'OFF' : 'ON'}</span>
                </button>
                {onChangeCameraMode && (
                  <div className="px-2 py-1.5 space-y-1 border-t border-white/10 mt-0.5">
                    <div className="text-[10px] font-mono-tabular text-slate-400 flex items-center justify-between">
                      <span className="flex items-center gap-1"><Camera className="w-3 h-3 text-amber-400" /> CAMERA POV</span>
                      <span>{formatKeyCode(keys.cycleCamera.primary)}</span>
                    </div>
                    <div className="grid grid-cols-3 gap-1">
                      {CAMERA_MODE_ORDER.map((modeId) => {
                        const spec = CAMERA_MODE_SPECS[modeId];
                        const active = (telemetry.cameraMode ?? cameraMode ?? 'chase_far') === modeId;
                        return (
                          <button
                            key={modeId}
                            type="button"
                            onClick={(e) => {
                              e.currentTarget.blur();
                              onChangeCameraMode(modeId);
                            }}
                            className={`px-1 py-1 text-[10px] font-mono-tabular font-bold border text-center cursor-pointer transition-colors ${
                              active
                                ? 'bg-amber-400 text-black border-amber-300'
                                : 'bg-white/6 text-slate-300 border-white/12 hover:border-amber-400/60 hover:text-white'
                            }`}
                          >
                            {spec.shortLabel}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
                {onChangeFpsMode && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onChangeFpsMode(fpsMode === 60 ? 30 : 60);
                    }}
                    className="w-full px-2.5 py-1.5 text-left text-cyan-200 hover:bg-white/10 hover:text-cyan-100 flex items-center justify-between cursor-pointer"
                  >
                    <span className="flex items-center gap-2"><Activity className="w-3.5 h-3.5" /> Frame Rate</span>
                    <span className="text-[10px] font-mono-tabular text-cyan-300 font-bold">{fpsMode} FPS</span>
                  </button>
                )}
                {onOpenSettings && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      setToolsOpen(false);
                      onOpenSettings();
                    }}
                    className="w-full px-2.5 py-1.5 text-left text-slate-200 hover:bg-white/10 hover:text-amber-300 flex items-center gap-2 cursor-pointer"
                  >
                    <Settings className="w-3.5 h-3.5" /> Settings
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
      )}

      {/* Center-Top Countdown & Callouts */}
      {telemetry.cinematicPhase !== 'intro' && telemetry.cinematicPhase !== 'outro' && (
      <>
      <div
        className={`fixed left-1/2 -translate-x-1/2 flex flex-col items-center gap-1.5 sm:gap-2 pointer-events-none ${
          viewportFlags.isShort
            ? 'top-1'
            : viewportFlags.isNarrowPortrait
              ? 'top-36'
              : 'top-14'
        }`}
      >
        {telemetry.countdown > 0 && (
          <div
            key={`cd-${telemetry.countdown}`}
            className={`font-display italic font-bold text-amber-400 drop-shadow-[0_4px_16px_rgba(0,0,0,0.95)] tabular-nums nfs-anim-stamp ${
              viewportFlags.isShort ? 'text-4xl' : 'text-6xl sm:text-7xl'
            }`}
          >
            {telemetry.countdown}
          </div>
        )}
        {telemetry.wrongWay && (
          <div className="px-4 sm:px-5 py-1 sm:py-1.5 nfs-chamfer-sm bg-red-600/95 border-l-4 border-white text-white font-display font-bold uppercase tracking-widest text-xs sm:text-sm nfs-anim-stamp">
            WRONG WAY — TURN AROUND
          </div>
        )}
        {telemetry.spikedTimer > 0 && (
          <div className="px-4 sm:px-5 py-1 sm:py-1.5 nfs-chamfer-sm bg-red-700/95 border border-red-300 border-l-4 text-white font-display font-bold uppercase tracking-wider text-xs sm:text-sm font-mono-tabular">
            SPIKED TIRES · {telemetry.spikedTimer.toFixed(1)}S
          </div>
        )}
        {telemetry.callout && (
          <div
            key={`co-${telemetry.callout.id}`}
            className={`px-3 sm:px-4 py-1 sm:py-1.5 nfs-chamfer-sm nfs-carbon-bg border border-white/15 border-l-4 font-display font-bold uppercase tracking-wider text-xs sm:text-sm nfs-anim-slide-up ${
              telemetry.callout.tone === 'red'
                ? 'border-l-red-500 text-red-400'
                : telemetry.callout.tone === 'cyan'
                  ? 'border-l-cyan-400 text-cyan-300'
                  : telemetry.callout.tone === 'emerald'
                    ? 'border-l-emerald-400 text-emerald-300'
                    : 'border-l-amber-400 text-amber-300'
            }`}
          >
            {telemetry.callout.text}
          </div>
        )}
        {telemetry.upcomingShortcut && (
          <div className="px-3 sm:px-4 py-1 nfs-chamfer-sm nfs-carbon-bg border border-emerald-400/50 border-l-4 border-l-emerald-400 flex items-center gap-2 text-[11px] sm:text-xs font-display font-bold uppercase tracking-wider text-emerald-300">
            <span className="text-amber-300">
              {telemetry.upcomingShortcut.distanceM === 0
                ? telemetry.upcomingShortcut.side === 'left'
                  ? '◀ TURN LEFT NOW · SHORTCUT'
                  : 'SHORTCUT · TURN RIGHT NOW ▶'
                : telemetry.upcomingShortcut.side === 'left'
                  ? `◀ KEEP LEFT · SHORTCUT IN ${telemetry.upcomingShortcut.distanceM}M`
                  : `SHORTCUT IN ${telemetry.upcomingShortcut.distanceM}M · KEEP RIGHT ▶`}
            </span>
            <span className="text-white/80 font-mono-tabular text-[10px] sm:text-[11px]">{telemetry.upcomingShortcut.label}</span>
          </div>
        )}
      </div>
      {telemetry.countdown > 0 && (
        <div
          className={`fixed left-1/2 -translate-x-1/2 z-20 nfs-chamfer nfs-carbon-bg border border-amber-400/45 border-l-4 border-l-amber-400 shadow-2xl pointer-events-none nfs-anim-slide-up ${
            viewportFlags.isShort
              ? 'top-14 w-[272px] px-3 py-1.5'
              : viewportFlags.isNarrowPortrait
                ? 'top-56 w-[92%] max-w-md px-3.5 py-2'
                : 'top-36 max-w-lg w-[92%] px-4 py-2.5'
          }`}
        >
          <div className="flex items-center justify-between gap-2 text-[10px] font-mono-tabular uppercase tracking-widest text-amber-400 font-bold">
            <span className="flex items-center gap-1.5 truncate">
              <Target className="w-3 h-3 shrink-0" />
              <span className="truncate">{telemetry.objectiveBadge}</span>
            </span>
            <span className="text-slate-300 shrink-0">READY</span>
          </div>
          <div className={`font-display italic uppercase font-bold text-white leading-tight mt-0.5 ${viewportFlags.isShort ? 'text-sm truncate' : 'text-base sm:text-lg'}`}>
            {telemetry.objectiveHeadline}
          </div>
          {!viewportFlags.isShort && telemetry.objectiveSteps[0] && (
            <div className="text-[11px] text-slate-200 mt-1 leading-snug">
              1. {telemetry.objectiveSteps[0]}
            </div>
          )}
          {!viewportFlags.isShort && telemetry.objectiveFailRule && (
            <div className="text-[10px] font-mono-tabular text-red-300 mt-1 flex items-center gap-1.5">
              <ShieldAlert className="w-3 h-3 text-red-400 shrink-0" />
              <span>{telemetry.objectiveFailRule}</span>
            </div>
          )}
          {(() => {
            const launchRpmPct = Math.round(Math.max(0, Math.min(1, telemetry.gridRevRpm ?? telemetry.rpm)) * 100);
            const inSweetSpot = launchRpmPct >= 68 && launchRpmPct <= 88;
            const overRev = launchRpmPct > 88;
            return (
              <div className="mt-2 pt-2 border-t border-white/10">
                <div className="flex items-center justify-between text-[10px] font-mono-tabular mb-1">
                  <span className="text-slate-300 uppercase tracking-wider">Launch RPM Target</span>
                  <span
                    className={
                      inSweetSpot
                        ? 'text-emerald-400 font-bold'
                        : overRev
                          ? 'text-red-400 font-bold'
                          : 'text-amber-300 font-bold'
                    }
                  >
                    {inSweetSpot
                      ? 'GREEN ZONE · PERFECT LAUNCH'
                      : overRev
                        ? 'OVER-REV · WHEELSPIN'
                        : 'HOLD GAS INTO GREEN (68-88%)'}{' '}
                    · {launchRpmPct}%
                  </span>
                </div>
                <div className="relative h-2.5 bg-slate-900/90 border border-white/15 overflow-hidden">
                  {/* 68% - 88% sweet-spot green window */}
                  <div
                    className="absolute top-0 bottom-0 bg-emerald-500/35 border-x border-emerald-400"
                    style={{ left: '68%', width: '20%' }}
                  />
                  {/* Redline wheelspin zone > 88% */}
                  <div
                    className="absolute top-0 bottom-0 bg-red-500/25"
                    style={{ left: '88%', width: '12%' }}
                  />
                  {/* Live RPM fill */}
                  <div
                    className={`h-full transition-[width] duration-75 ${
                      inSweetSpot ? 'bg-emerald-400' : overRev ? 'bg-red-500' : 'bg-amber-400'
                    }`}
                    style={{ width: `${launchRpmPct}%` }}
                  />
                  {/* Crisp needle marker */}
                  <div
                    className="absolute top-0 bottom-0 w-0.5 bg-white shadow-[0_0_6px_#ffffff]"
                    style={{ left: `calc(${Math.min(99, launchRpmPct)}% - 1px)` }}
                  />
                </div>
              </div>
            );
          })()}
        </div>
      )}
      </>
      )}

      {/* Bottom Row & Responsive Split Touch Controls */}
      {telemetry.cinematicPhase !== 'intro' && telemetry.cinematicPhase !== 'outro' && (
      <>
        {/* Rear-View Proximity Threat Radar Chip */}
        {!hudMinimal && telemetry.countdown <= 0 && telemetry.rearThreat && !telemetry.takedownCamActive && (
          <div
            data-testid="rear-threat-radar"
            className={`fixed left-1/2 -translate-x-1/2 z-20 pointer-events-none px-3 py-1 nfs-chamfer-sm nfs-carbon-bg border flex items-center gap-2 font-mono-tabular text-[11px] font-bold uppercase tracking-wider shadow-lg ${
              showTouchControls ? (viewportFlags.isShort ? 'bottom-20' : 'bottom-24') : 'bottom-4'
            } ${
              telemetry.rearThreat.kind === 'rival'
                ? 'border-amber-400/70 border-l-4 border-l-amber-400 text-amber-300'
                : 'border-red-500/80 border-l-4 border-l-red-500 text-red-300'
            }`}
          >
            <span className="text-xs leading-none">
              {telemetry.rearThreat.side === 'left'
                ? '◀'
                : telemetry.rearThreat.side === 'right'
                  ? '▶'
                  : '▼'}
            </span>
            <span>
              {telemetry.rearThreat.kind === 'rival'
                ? `RIVAL ${telemetry.rearThreat.name}`
                : telemetry.rearThreat.name}
            </span>
            <span className="text-white tabular-nums">{telemetry.rearThreat.distanceM}M</span>
            {telemetry.rearThreat.closing && (
              <span className="px-1 bg-white/12 text-[9px] text-white">CLOSING</span>
            )}
          </div>
        )}

        {/* Style / Drift / Draft / EMP / Pickup Callout Chips (raised cleanly above left-thumb steering when touch controls are visible) */}
        {(telemetry.isDrifting ||
          (mode === 'drift' && (telemetry.drift?.atRiskScore ?? 0) > 0) ||
          telemetry.isSlipstreaming ||
          telemetry.nearMissCombo > 1 ||
          telemetry.slingshotActive ||
          (telemetry.slingshotCharge ?? 0) > 5 ||
          (telemetry.styleComboMult ?? 1) > 1 ||
          (telemetry.styleComboPoints ?? 0) > 0 ||
          (telemetry.pickupsCollected ?? 0) > 0 ||
          (telemetry.jammerActiveTimer ?? 0) > 0) && (
          <div
            className={`fixed left-3 sm:left-4 z-20 flex flex-wrap items-center gap-2 pointer-events-none ${
              showTouchControls ? (viewportFlags.isShort ? 'bottom-28' : 'bottom-40') : 'bottom-4'
            }`}
          >
            {(telemetry.jammerActiveTimer ?? 0) > 0 && (
              <div className="inline-block px-3 py-1 nfs-chamfer-sm nfs-carbon-bg border border-cyan-400 border-l-4 border-l-fuchsia-400 font-display uppercase tracking-wider text-xs font-bold text-cyan-200 tabular-nums">
                EMP CLOAK {telemetry.jammerActiveTimer?.toFixed(1)}S
              </div>
            )}
            {(telemetry.pickupsCollected ?? 0) > 0 && (
              <div className="inline-block px-3 py-1 nfs-chamfer-sm nfs-carbon-bg border border-fuchsia-400/60 border-l-4 border-l-yellow-400 font-display uppercase tracking-wider text-xs font-bold text-yellow-300 tabular-nums">
                ORBS {telemetry.pickupsCollected}
              </div>
            )}
            {mode === 'drift' && telemetry.drift && telemetry.drift.atRiskScore > 0 && (
              <div className="inline-flex flex-col gap-1 px-3 py-1.5 nfs-chamfer-sm nfs-carbon-bg border border-amber-400/70 border-l-4 border-l-amber-400 font-display uppercase tracking-wider text-xs font-bold text-white tabular-nums">
                <div className="flex items-center gap-2">
                  <span className="text-amber-300">AT-RISK +{telemetry.drift.atRiskScore.toLocaleString()}</span>
                  <span className="px-1 bg-amber-400 text-black font-mono-tabular text-[10px]">
                    x{telemetry.drift.multiplier.toFixed(1)}
                  </span>
                </div>
                <div className="h-1 w-full bg-white/15 overflow-hidden">
                  <div
                    className="h-full bg-emerald-400 transition-[width] duration-75"
                    style={{ width: `${Math.max(0, Math.min(100, telemetry.drift.transitionGracePct))}%` }}
                  />
                </div>
              </div>
            )}
            {((telemetry.styleComboMult ?? 1) > 1 || (telemetry.styleComboPoints ?? 0) > 0) && (
              <div className="inline-flex flex-col gap-1 px-3 py-1 nfs-chamfer-sm nfs-carbon-bg border border-amber-400/50 border-l-4 border-l-amber-400 font-display uppercase tracking-wider text-xs font-bold text-white tabular-nums">
                <div className="flex items-center gap-2">
                  <span className="text-amber-400">STYLE x{telemetry.styleComboMult ?? 1}</span>
                  <span className="text-slate-200 font-mono-tabular text-[11px]">
                    {(telemetry.styleComboPoints ?? 0).toLocaleString()} PTS
                  </span>
                </div>
                <div className="h-1 w-full bg-white/15 overflow-hidden">
                  <div
                    className="h-full bg-amber-400 transition-[width] duration-75"
                    style={{ width: `${Math.max(0, Math.min(100, telemetry.styleComboTimerPct ?? 0))}%` }}
                  />
                </div>
              </div>
            )}
            {telemetry.slingshotActive ? (
              <div className="inline-block px-3 py-1 nfs-chamfer-sm nfs-carbon-bg border border-cyan-400 border-l-4 border-l-cyan-300 font-display uppercase tracking-wider text-xs font-bold text-cyan-300">
                SLIPSTREAM SLINGSHOT!
              </div>
            ) : (telemetry.slingshotCharge ?? 0) > 5 ? (
              <div className="inline-flex flex-col gap-1 px-3 py-1 nfs-chamfer-sm nfs-carbon-bg border border-cyan-400/45 border-l-4 border-l-cyan-400 font-display uppercase tracking-wider text-xs font-bold text-cyan-300 tabular-nums">
                <span>SLINGSHOT {Math.round(telemetry.slingshotCharge ?? 0)}%</span>
                <div className="h-1 w-full bg-white/15 overflow-hidden">
                  <div
                    className="h-full bg-cyan-400 transition-[width] duration-75"
                    style={{ width: `${Math.max(0, Math.min(100, telemetry.slingshotCharge ?? 0))}%` }}
                  />
                </div>
              </div>
            ) : null}
            {telemetry.isDrifting && (
              <div className="inline-block px-3 py-1 nfs-chamfer-sm nfs-carbon-bg border border-white/15 border-l-4 border-l-amber-400 font-display uppercase tracking-wider text-xs font-bold text-amber-400 font-mono-tabular">
                POWER SLIDE
                {telemetry.driftHoldSec && telemetry.driftHoldSec > 0 ? ` ${telemetry.driftHoldSec.toFixed(1)}S` : ''}
                {telemetry.driftComboScore && telemetry.driftComboScore >= 150
                  ? ` · +$${telemetry.driftComboScore.toLocaleString()}`
                  : ' · +NOS'}
              </div>
            )}
            {telemetry.isSlipstreaming && !telemetry.slingshotActive && (
              <div className="inline-block px-3 py-1 nfs-chamfer-sm nfs-carbon-bg border border-white/15 border-l-4 border-l-cyan-400 font-display uppercase tracking-wider text-xs font-bold text-cyan-300">
                DRAFTING · +NOS
              </div>
            )}
            {telemetry.nearMissCombo > 1 && (
              <div className="inline-block px-3 py-1 nfs-chamfer-sm nfs-carbon-bg border border-white/15 border-l-4 border-l-emerald-400 font-display uppercase tracking-wider text-xs font-bold text-emerald-300 tabular-nums">
                TRAFFIC CHAIN x{telemetry.nearMissCombo}
              </div>
            )}
          </div>
        )}

        {/* Two-Sided Ergonomic Mobile Multi-Touch Controls (Left Thumb = Steer/Drift, Right Thumb = Gas/Brake/NOS/Breaker) */}
        {showTouchControls && (
          <>
            {/* Bottom-Left: Steering + Handbrake Drift */}
            <div
              data-testid="touch-controls-left"
              className={`fixed left-3 z-30 pointer-events-auto flex flex-col items-start touch-none select-none ${
                viewportFlags.isShort ? 'bottom-2.5 gap-1.5' : 'bottom-4 gap-2'
              }`}
              style={{ touchAction: 'none' }}
            >
              <button
                type="button"
                aria-label="Handbrake Drift"
                onContextMenu={(e) => e.preventDefault()}
                onPointerDown={(e) => handleTouchPointerDown('handbrake', e)}
                onPointerUp={(e) => handleTouchPointerRelease('handbrake', e)}
                onPointerCancel={(e) => handleTouchPointerRelease('handbrake', e)}
                onLostPointerCapture={(e) => handleTouchPointerRelease('handbrake', e)}
                className={`px-4 nfs-chamfer-sm border font-display font-bold text-xs tracking-wider touch-none select-none transition-colors ${
                  viewportFlags.isShort ? 'h-8' : 'h-10'
                } ${
                  pressedActions.handbrake
                    ? 'bg-amber-400 border-white text-black'
                    : 'nfs-carbon-bg border-amber-400/60 text-amber-300'
                }`}
              >
                DRIFT
              </button>
              <div className="flex items-center gap-2 sm:gap-2.5">
                <button
                  type="button"
                  aria-label="Steer Left"
                  onContextMenu={(e) => e.preventDefault()}
                  onPointerDown={(e) => handleTouchPointerDown('left', e)}
                  onPointerUp={(e) => handleTouchPointerRelease('left', e)}
                  onPointerCancel={(e) => handleTouchPointerRelease('left', e)}
                  onLostPointerCapture={(e) => handleTouchPointerRelease('left', e)}
                  className={`nfs-chamfer-sm border font-bold text-xl touch-none select-none transition-colors ${
                    viewportFlags.isShort ? 'w-14 h-12' : 'w-14 h-14 sm:w-16 sm:h-16'
                  } ${
                    pressedActions.left
                      ? 'bg-amber-400 border-white text-black'
                      : 'nfs-carbon-bg border-white/30 text-white'
                  }`}
                >
                  ◀
                </button>
                <button
                  type="button"
                  aria-label="Steer Right"
                  onContextMenu={(e) => e.preventDefault()}
                  onPointerDown={(e) => handleTouchPointerDown('right', e)}
                  onPointerUp={(e) => handleTouchPointerRelease('right', e)}
                  onPointerCancel={(e) => handleTouchPointerRelease('right', e)}
                  onLostPointerCapture={(e) => handleTouchPointerRelease('right', e)}
                  className={`nfs-chamfer-sm border font-bold text-xl touch-none select-none transition-colors ${
                    viewportFlags.isShort ? 'w-14 h-12' : 'w-14 h-14 sm:w-16 sm:h-16'
                  } ${
                    pressedActions.right
                      ? 'bg-amber-400 border-white text-black'
                      : 'nfs-carbon-bg border-white/30 text-white'
                  }`}
                >
                  ▶
                </button>
              </div>
            </div>

            {/* Bottom-Right: Brake, Throttle Pedals + NOS / Speedbreaker */}
            <div
              data-testid="touch-controls-right"
              className={`fixed right-3 z-30 pointer-events-auto flex items-end gap-1.5 sm:gap-2 touch-none select-none ${
                viewportFlags.isShort ? 'bottom-2.5' : 'bottom-4'
              }`}
              style={{ touchAction: 'none' }}
            >
              <div className={`flex flex-col ${viewportFlags.isShort ? 'gap-1.5' : 'gap-2'}`}>
                {(telemetry.pursuitState !== 'none' || telemetry.jammerReady) && onTriggerJammer && (
                  <button
                    type="button"
                    aria-label="Activate EMP Jammer"
                    disabled={!telemetry.jammerReady}
                    onContextMenu={(e) => e.preventDefault()}
                    onPointerDown={(e) => {
                      e.preventDefault();
                      onTriggerJammer();
                    }}
                    className={`w-14 sm:w-16 nfs-chamfer-sm border font-display font-bold text-[10px] tracking-wider touch-none select-none transition-colors ${
                      viewportFlags.isShort ? 'h-7' : 'h-8 sm:h-9'
                    } ${
                      telemetry.jammerReady
                        ? 'bg-fuchsia-500/35 border-cyan-300 text-cyan-100'
                        : 'bg-white/10 border-white/20 text-slate-400'
                    }`}
                  >
                    {telemetry.jammerReady ? 'EMP' : `${telemetry.jammerCharge ?? 0}%`}
                  </button>
                )}
                <button
                  type="button"
                  aria-label="Activate Nitrous"
                  onContextMenu={(e) => e.preventDefault()}
                  onPointerDown={(e) => handleTouchPointerDown('nitrous', e)}
                  onPointerUp={(e) => handleTouchPointerRelease('nitrous', e)}
                  onPointerCancel={(e) => handleTouchPointerRelease('nitrous', e)}
                  onLostPointerCapture={(e) => handleTouchPointerRelease('nitrous', e)}
                  className={`w-14 sm:w-16 nfs-chamfer-sm border font-display font-bold text-xs tracking-wider touch-none select-none transition-colors ${
                    viewportFlags.isShort ? 'h-9' : 'h-11 sm:h-12'
                  } ${
                    pressedActions.nitrous || telemetry.isNitrousActive
                      ? 'bg-cyan-400 border-white text-black'
                      : 'bg-cyan-500/25 border-cyan-400 text-cyan-200'
                  }`}
                >
                  NOS
                </button>
                <button
                  type="button"
                  aria-label="Brake"
                  onContextMenu={(e) => e.preventDefault()}
                  onPointerDown={(e) => handleTouchPointerDown('brake', e)}
                  onPointerUp={(e) => handleTouchPointerRelease('brake', e)}
                  onPointerCancel={(e) => handleTouchPointerRelease('brake', e)}
                  onLostPointerCapture={(e) => handleTouchPointerRelease('brake', e)}
                  className={`w-14 sm:w-16 nfs-chamfer-sm border font-display font-bold text-xs tracking-wider touch-none select-none transition-colors ${
                    viewportFlags.isShort ? 'h-11' : 'h-12 sm:h-14'
                  } ${
                    pressedActions.brake
                      ? 'bg-red-500 border-white text-white'
                      : 'bg-red-500/25 border-red-400 text-red-200'
                  }`}
                >
                  BRK
                </button>
              </div>
              <div className={`flex flex-col items-end ${viewportFlags.isShort ? 'gap-1.5' : 'gap-2'}`}>
                <button
                  type="button"
                  aria-label="Speedbreaker"
                  onContextMenu={(e) => e.preventDefault()}
                  onPointerDown={(e) => handleTouchPointerDown('speedbreaker', e)}
                  onPointerUp={(e) => handleTouchPointerRelease('speedbreaker', e)}
                  onPointerCancel={(e) => handleTouchPointerRelease('speedbreaker', e)}
                  onLostPointerCapture={(e) => handleTouchPointerRelease('speedbreaker', e)}
                  className={`w-16 sm:w-20 nfs-chamfer-sm border font-display font-bold text-[10px] tracking-wider touch-none select-none transition-colors ${
                    viewportFlags.isShort ? 'h-7' : 'h-8 sm:h-9'
                  } ${
                    pressedActions.speedbreaker || telemetry.isSpeedbreakerActive
                      ? 'bg-amber-400 border-white text-black'
                      : 'nfs-carbon-bg border-amber-400/60 text-amber-300'
                  }`}
                >
                  BREAKER
                </button>
                <button
                  type="button"
                  aria-label="Throttle"
                  onContextMenu={(e) => e.preventDefault()}
                  onPointerDown={(e) => handleTouchPointerDown('throttle', e)}
                  onPointerUp={(e) => handleTouchPointerRelease('throttle', e)}
                  onPointerCancel={(e) => handleTouchPointerRelease('throttle', e)}
                  onLostPointerCapture={(e) => handleTouchPointerRelease('throttle', e)}
                  className={`w-16 sm:w-20 nfs-chamfer-sm border font-display font-bold text-sm tracking-wider touch-none select-none transition-colors ${
                    viewportFlags.isShort ? 'h-14' : 'h-16 sm:h-20'
                  } ${
                    pressedActions.throttle
                      ? 'bg-amber-400 border-white text-black'
                      : 'bg-amber-500/35 border-amber-400 text-amber-100'
                  }`}
                >
                  GAS
                </button>
              </div>
            </div>
          </>
        )}

        {/* Right: Radial Tachometer & Speedometer (compact bar above right controls on touch viewports so zero controls overlap) */}
        {hudMinimal || showTouchControls ? (
          <div
            data-testid="hud-tachometer"
            className={`fixed right-3 sm:right-4 z-20 pointer-events-none nfs-chamfer-sm nfs-carbon-bg border border-white/15 border-t-2 border-t-amber-400 px-3 py-1.5 flex items-baseline gap-2.5 ${
              showTouchControls ? (viewportFlags.isShort ? 'bottom-28' : 'bottom-36') : 'bottom-4'
            }`}
          >
            <div>
              <span className="font-display italic text-2xl sm:text-3xl font-bold text-white tabular-nums leading-none">
                {telemetry.speedKmh}
              </span>
              <span className="text-[10px] font-mono-tabular text-slate-400 ml-1">KM/H</span>
            </div>
            <span className={`text-xs font-mono-tabular font-bold ${telemetry.shiftNow ? 'text-red-400' : 'text-amber-400'}`}>
              G{telemetry.gear === -1 ? 'R' : telemetry.gear === 0 ? 'N' : telemetry.gear}
              {telemetry.shiftNow ? '!' : ''}
            </span>
            <span className={`text-[11px] font-mono-tabular font-bold ${telemetry.isNitrousActive ? 'text-cyan-200' : 'text-cyan-400'}`}>
              NOS {Math.round(telemetry.nitrous)}%
            </span>
          </div>
        ) : (
        <div
          data-testid="hud-tachometer"
          className={`fixed bottom-4 right-4 z-20 pointer-events-none nfs-chamfer nfs-carbon-bg p-2.5 w-36 sm:w-44 border transition-colors ${
            telemetry.rpm > 0.88
              ? 'border-red-500 border-t-2 border-t-red-500 shadow-[0_0_24px_rgba(239,68,68,0.45)]'
              : 'border-white/15 border-t-2 border-t-amber-400/80'
          }`}
        >
          {/* 6-LED Sequential Shift Light Strip */}
          <div className="flex items-center justify-between gap-1 mb-1">
            <div className="grid grid-cols-6 gap-1 flex-1">
              {[1, 2, 3, 4, 5, 6].map((ledIdx) => {
                const lit = (telemetry.redlineShiftLedCount ?? 0) >= ledIdx;
                const toneClass = !lit
                  ? 'bg-slate-800/90'
                  : ledIdx <= 2
                    ? 'bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.7)]'
                    : ledIdx <= 4
                      ? 'bg-amber-400 shadow-[0_0_6px_rgba(251,191,36,0.75)]'
                      : 'bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.9)]';
                return <div key={ledIdx} className={`h-1.5 transition-colors ${toneClass}`} />;
              })}
            </div>
            <span
              className={`text-[9px] font-mono-tabular font-bold uppercase tracking-wider ml-1.5 ${
                telemetry.shiftNow ? 'text-red-400' : 'text-slate-500'
              }`}
            >
              {telemetry.shiftNow ? 'SHIFT!' : 'RPM'}
            </span>
          </div>
          <div className="relative w-full aspect-[1.15/1]">
            <svg viewBox="0 0 200 175" className="w-full h-full">
              <path
                d="M 35 140 A 78 78 0 1 1 165 140"
                fill="none"
                stroke="#1E293B"
                strokeWidth="12"
                strokeLinecap="butt"
              />
              <path
                d="M 155 48 A 78 78 0 0 1 165 140"
                fill="none"
                stroke="#EF4444"
                strokeWidth="12"
                strokeLinecap="butt"
                opacity="0.7"
              />
              <path
                d="M 35 140 A 78 78 0 1 1 165 140"
                fill="none"
                stroke={telemetry.rpm > 0.85 ? '#EF4444' : '#F59E0B'}
                strokeWidth="12"
                strokeLinecap="butt"
                strokeDasharray={`${telemetry.rpm * 335} 400`}
              />
              {[0, 1, 2, 3, 4, 5, 6, 7, 8].map((tick) => {
                const deg = -215 + (tick / 8) * 250;
                const rad = (deg * Math.PI) / 180;
                const x1 = 100 + Math.cos(rad) * 65;
                const y1 = 100 + Math.sin(rad) * 65;
                const x2 = 100 + Math.cos(rad) * 72;
                const y2 = 100 + Math.sin(rad) * 72;
                const lx = 100 + Math.cos(rad) * 55;
                const ly = 100 + Math.sin(rad) * 55 + 3;
                return (
                  <g key={tick}>
                    <line
                      x1={x1}
                      y1={y1}
                      x2={x2}
                      y2={y2}
                      stroke={tick >= 7 ? '#F87171' : '#94A3B8'}
                      strokeWidth={tick >= 7 ? '2' : '1.4'}
                    />
                    <text
                      x={lx}
                      y={ly}
                      textAnchor="middle"
                      fontSize="8"
                      fontWeight="700"
                      fill={tick >= 7 ? '#FCA5A5' : '#94A3B8'}
                    >
                      {tick}
                    </text>
                  </g>
                );
              })}
              <path
                d="M 22 146 A 92 92 0 0 1 40 38"
                fill="none"
                stroke="#1E293B"
                strokeWidth="6"
                strokeLinecap="butt"
              />
              <path
                d="M 22 146 A 92 92 0 0 1 40 38"
                fill="none"
                stroke="#06B6D4"
                strokeWidth="6"
                strokeLinecap="butt"
                strokeDasharray={`${nosDash} 200`}
              />
              <line
                x1="100"
                y1="100"
                x2={100 + Math.cos(rpmRad) * 64}
                y2={100 + Math.sin(rpmRad) * 64}
                stroke="#F8FAFC"
                strokeWidth="3"
                strokeLinecap="butt"
              />
              <circle cx="100" cy="100" r="5" fill="#F59E0B" />
            </svg>

            <div className="absolute inset-0 flex flex-col items-center justify-end pb-1">
              <div className="font-display italic text-3xl font-bold text-white tabular-nums leading-none">
                {telemetry.speedKmh}
              </div>
              <div className="flex items-center gap-2 text-[11px] font-mono-tabular mt-1">
                <span className="text-slate-400">KM/H</span>
                <span className="text-amber-400 font-bold">
                  G{telemetry.gear === -1 ? 'R' : telemetry.gear === 0 ? 'N' : telemetry.gear}
                </span>
              </div>
            </div>
          </div>

          <div className="mt-1 space-y-1">
            <div className="flex items-center justify-between text-[10px] font-mono-tabular">
              <span className={telemetry.isNitrousActive ? 'text-cyan-400 font-bold' : 'text-slate-400'}>
                NOS {Math.round(telemetry.nitrous)}%
              </span>
              <span className={telemetry.isSpeedbreakerActive ? 'text-amber-400 font-bold' : 'text-slate-400'}>
                BREAKER {Math.round(telemetry.speedbreaker)}%
              </span>
            </div>
            <div className="h-1.5 bg-white/12 overflow-hidden">
              <div className="h-full bg-amber-400 transition-[width] duration-75" style={{ width: `${telemetry.speedbreaker}%` }} />
            </div>
          </div>
        </div>
        )}
      </>
      )}
    </div>
  );
});

