import React, { useMemo, useRef, useState } from 'react';
import {
  Check,
  Move,
  RotateCcw,
  ShieldAlert,
  Smartphone,
  X,
} from 'lucide-react';
import { soundEngine } from '../audio/soundEngine';
import {
  clampHudElementTransform,
  CustomHudLayout,
  HUD_ELEMENT_META,
  HudElementId,
  HudElementTransform,
  TouchControlConfig,
  TouchControlsMode,
} from '../config/settingsConfig';

interface Props {
  hudLayout: CustomHudLayout;
  touchControls: TouchControlConfig;
  touchControlsMode: TouchControlsMode;
  onUpdateElement: (id: HudElementId, transform: HudElementTransform) => void;
  onResetElement: (id: HudElementId) => void;
  onResetAll: () => void;
  onChangeTouchControlsMode?: (mode: TouchControlsMode) => void;
  onClose: () => void;
}

function getDefaultPreviewTransform(id: HudElementId, tc: TouchControlConfig): HudElementTransform {
  const swap = tc.swapSides;
  const mirrorX = (x: number) => (swap ? 100 - x : x);
  const baseScale =
    id === 'hudMinimap' || id === 'hudTelemetry' || id === 'hudTachometer' || id === 'hudPursuit'
      ? 1
      : tc.buttonScale;
  const baseOpacity =
    id === 'hudMinimap' || id === 'hudTelemetry' || id === 'hudTachometer' || id === 'hudPursuit'
      ? 1
      : tc.buttonOpacity;

  switch (id) {
    case 'throttle':
      return { xPct: mirrorX(90), yPct: 84, scale: baseScale, opacity: baseOpacity };
    case 'speedbreaker':
      return { xPct: mirrorX(90), yPct: 69, scale: baseScale, opacity: baseOpacity };
    case 'brake':
      return { xPct: mirrorX(77), yPct: 87, scale: baseScale, opacity: baseOpacity };
    case 'nitrous':
      return { xPct: mirrorX(77), yPct: 74, scale: baseScale, opacity: baseOpacity };
    case 'jammer':
      return { xPct: mirrorX(77), yPct: 62, scale: baseScale, opacity: baseOpacity };
    case 'handbrake':
      return { xPct: mirrorX(11), yPct: 72, scale: baseScale, opacity: baseOpacity };
    case 'steerLeft':
      return { xPct: mirrorX(8), yPct: 86, scale: baseScale, opacity: baseOpacity };
    case 'steerRight':
      return { xPct: mirrorX(19), yPct: 86, scale: baseScale, opacity: baseOpacity };
    case 'steerPad':
      return { xPct: mirrorX(14), yPct: 85, scale: baseScale, opacity: baseOpacity };
    default: {
      const m = HUD_ELEMENT_META[id];
      return { xPct: m.defaultX, yPct: m.defaultY, scale: m.defaultScale, opacity: 1 };
    }
  }
}

export const HudLayoutEditorModal: React.FC<Props> = ({
  hudLayout,
  touchControls,
  touchControlsMode,
  onUpdateElement,
  onResetElement,
  onResetAll,
  onChangeTouchControlsMode,
  onClose,
}) => {
  const activeIds = useMemo<HudElementId[]>(() => {
    const isSteerPad = touchControls.layout === 'wheel' || touchControls.layout === 'slider';
    return [
      'throttle',
      'brake',
      'nitrous',
      'speedbreaker',
      'jammer',
      'handbrake',
      ...(isSteerPad ? (['steerPad'] as HudElementId[]) : (['steerLeft', 'steerRight'] as HudElementId[])),
      'hudMinimap',
      'hudTelemetry',
      'hudTachometer',
      'hudPursuit',
    ];
  }, [touchControls.layout]);

  const [selectedId, setSelectedId] = useState<HudElementId>('throttle');
  const [toolbarBottom, setToolbarBottom] = useState(false);
  const dragRef = useRef<{
    id: HudElementId;
    pointerId: number;
    offsetX: number;
    offsetY: number;
  } | null>(null);

  const getTransform = (id: HudElementId): HudElementTransform => {
    return hudLayout[id] ?? getDefaultPreviewTransform(id, touchControls);
  };

  const selectedTransform = getTransform(selectedId);
  const selectedMeta = HUD_ELEMENT_META[selectedId];
  const isSelectedCustomized = Boolean(hudLayout[selectedId]);

  const handleElementPointerDown = (id: HudElementId, e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setSelectedId(id);
    try {
      e.currentTarget.setPointerCapture?.(e.pointerId);
    } catch {
      // ignore
    }
    const vw = Math.max(1, window.innerWidth);
    const vh = Math.max(1, window.innerHeight);
    const cur = getTransform(id);
    const curPxX = (cur.xPct / 100) * vw;
    const curPxY = (cur.yPct / 100) * vh;
    dragRef.current = {
      id,
      pointerId: e.pointerId,
      offsetX: e.clientX - curPxX,
      offsetY: e.clientY - curPxY,
    };
  };

  const handleElementPointerMove = (id: HudElementId, e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.id !== id || drag.pointerId !== e.pointerId) return;
    const vw = Math.max(1, window.innerWidth);
    const vh = Math.max(1, window.innerHeight);
    const xPct = ((e.clientX - drag.offsetX) / vw) * 100;
    const yPct = ((e.clientY - drag.offsetY) / vh) * 100;
    const cur = getTransform(id);
    onUpdateElement(id, clampHudElementTransform({ ...cur, xPct, yPct }, cur));
  };

  const handleElementPointerUp = (id: HudElementId, e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (drag && drag.id === id && drag.pointerId === e.pointerId) {
      dragRef.current = null;
    }
  };

  const renderPreviewNode = (id: HudElementId) => {
    switch (id) {
      case 'throttle':
        return (
          <div className="w-16 sm:w-20 h-16 sm:h-20 nfs-chamfer-sm border bg-amber-500/35 border-amber-400 text-amber-100 font-display font-bold text-sm tracking-wider flex items-center justify-center shadow-lg">
            {touchControls.autoGas ? 'AUTO' : 'GAS'}
          </div>
        );
      case 'brake':
        return (
          <div className="w-15 sm:w-16 h-12 sm:h-14 nfs-chamfer-sm border bg-red-500/25 border-red-400 text-red-200 font-display font-bold text-xs tracking-wider flex items-center justify-center shadow-lg">
            BRK
          </div>
        );
      case 'nitrous':
        return (
          <div className="w-15 sm:w-16 h-11 sm:h-12 nfs-chamfer-sm border bg-cyan-500/25 border-cyan-400 text-cyan-200 font-display font-bold text-xs tracking-wider flex items-center justify-center shadow-lg">
            NOS
          </div>
        );
      case 'speedbreaker':
        return (
          <div className="w-16 sm:w-20 h-9 sm:h-10 nfs-chamfer-sm border nfs-carbon-bg border-amber-400/60 text-amber-300 font-display font-bold text-[10px] tracking-wider flex items-center justify-center shadow-lg">
            BREAKER
          </div>
        );
      case 'handbrake':
        return (
          <div className="px-4 h-11 nfs-chamfer-sm border nfs-carbon-bg border-amber-400/60 text-amber-300 font-display font-bold text-xs tracking-wider flex items-center justify-center shadow-lg">
            DRIFT
          </div>
        );
      case 'jammer':
        return (
          <div className="w-15 sm:w-16 h-9 sm:h-10 nfs-chamfer-sm border bg-fuchsia-500/35 border-cyan-300 text-cyan-100 font-display font-bold text-[10px] tracking-wider flex items-center justify-center shadow-lg">
            EMP
          </div>
        );
      case 'steerLeft':
        return (
          <div
            className={`nfs-chamfer-sm border font-bold text-xl nfs-carbon-bg border-white/35 text-white flex items-center justify-center shadow-lg ${
              touchControls.layout === 'split_pedals' ? 'w-16 h-20 sm:w-18 sm:h-24' : 'w-15 h-15 sm:w-16 sm:h-16'
            }`}
          >
            ◀
          </div>
        );
      case 'steerRight':
        return (
          <div
            className={`nfs-chamfer-sm border font-bold text-xl nfs-carbon-bg border-white/35 text-white flex items-center justify-center shadow-lg ${
              touchControls.layout === 'split_pedals' ? 'w-16 h-20 sm:w-18 sm:h-24' : 'w-15 h-15 sm:w-16 sm:h-16'
            }`}
          >
            ▶
          </div>
        );
      case 'steerPad':
        return touchControls.layout === 'wheel' ? (
          <div className="w-28 h-28 sm:w-32 sm:h-32 rounded-full nfs-carbon-bg border-2 border-amber-400/75 flex items-center justify-center text-xs font-display font-bold text-amber-300 shadow-lg">
            STEER WHEEL
          </div>
        ) : (
          <div className="w-44 sm:w-52 h-16 nfs-chamfer-sm nfs-carbon-bg border border-white/35 flex items-center justify-between px-4 text-xs font-bold text-slate-300 shadow-lg">
            <span>◀</span>
            <span className="px-2 py-1 bg-amber-400 text-black font-black nfs-chamfer-sm">↔</span>
            <span>▶</span>
          </div>
        );
      case 'hudMinimap':
        return (
          <div className="w-20 h-20 sm:w-24 sm:h-24 nfs-chamfer nfs-carbon-bg border border-white/25 border-t-2 border-t-amber-400 p-2 flex flex-col items-center justify-center text-center shadow-lg">
            <div className="w-10 h-10 rounded-full border-2 border-slate-500/80 border-dashed" />
            <span className="text-[9px] font-mono-tabular uppercase text-amber-300 font-bold mt-1">MINIMAP</span>
          </div>
        );
      case 'hudTelemetry':
        return (
          <div className="w-44 sm:w-52 nfs-chamfer nfs-carbon-bg border border-white/20 border-t-2 border-t-amber-400 px-3 py-2 shadow-lg">
            <div className="text-[9px] font-mono-tabular uppercase text-amber-400 font-bold">CIRCUIT · P1/6</div>
            <div className="font-display text-base font-bold text-white leading-tight mt-0.5">LAP 1/3 · 00:42.18</div>
          </div>
        );
      case 'hudTachometer':
        return (
          <div className="w-36 sm:w-44 nfs-chamfer nfs-carbon-bg border border-white/20 border-t-2 border-t-amber-400 px-3 py-2 shadow-lg">
            <div className="flex items-baseline justify-between">
              <span className="font-display italic text-2xl font-bold text-white">248</span>
              <span className="text-[10px] font-mono-tabular text-amber-400 font-bold">KM/H · G5</span>
            </div>
            <div className="h-1.5 bg-white/15 mt-1">
              <div className="h-full w-3/4 bg-cyan-400" />
            </div>
          </div>
        );
      case 'hudPursuit':
        return (
          <div className="w-44 sm:w-52 nfs-chamfer nfs-carbon-bg border border-red-500/60 border-t-2 border-t-red-500 px-3 py-2 shadow-lg">
            <div className="flex items-center justify-between text-[10px] font-mono-tabular font-bold">
              <span className="text-red-400 flex items-center gap-1">
                <ShieldAlert className="w-3 h-3" /> PURSUIT
              </span>
              <span className="text-amber-400">HEAT 3</span>
            </div>
            <div className="grid grid-cols-5 gap-1 mt-1">
              {[1, 2, 3, 4, 5].map((i) => (
                <div key={i} className={`h-1 ${i <= 3 ? 'bg-amber-400' : 'bg-white/15'}`} />
              ))}
            </div>
          </div>
        );
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#05070B]/90 backdrop-blur-sm select-none touch-none overflow-hidden">
      {/* Subtle blueprint grid */}
      <div
        className="absolute inset-0 pointer-events-none opacity-25"
        style={{
          backgroundImage:
            'linear-gradient(to right, rgba(148,163,184,0.22) 1px, transparent 1px), linear-gradient(to bottom, rgba(148,163,184,0.22) 1px, transparent 1px)',
          backgroundSize: '40px 40px',
        }}
      />

      {/* Draggable / Resizable Elements */}
      {activeIds.map((id) => {
        const t = getTransform(id);
        const selected = selectedId === id;
        const customized = Boolean(hudLayout[id]);
        return (
          <div
            key={id}
            onPointerDown={(e) => handleElementPointerDown(id, e)}
            onPointerMove={(e) => handleElementPointerMove(id, e)}
            onPointerUp={(e) => handleElementPointerUp(id, e)}
            onPointerCancel={(e) => handleElementPointerUp(id, e)}
            className="fixed z-20 cursor-grab active:cursor-grabbing touch-none"
            style={{
              left: `${t.xPct}%`,
              top: `${t.yPct}%`,
              transform: `translate(-50%, -50%) scale(${t.scale})`,
              opacity: t.opacity ?? 1,
            }}
          >
            <div
              className={`relative rounded-sm transition-shadow ${
                selected
                  ? 'ring-2 ring-amber-400 shadow-[0_0_24px_rgba(251,191,36,0.45)]'
                  : customized
                    ? 'ring-1 ring-cyan-400/70'
                    : 'ring-1 ring-white/25'
              }`}
            >
              {renderPreviewNode(id)}
              <div
                className={`absolute -top-2.5 left-1/2 -translate-x-1/2 px-1.5 py-0.2 text-[8px] font-mono-tabular font-bold uppercase whitespace-nowrap pointer-events-none border ${
                  selected
                    ? 'bg-amber-400 text-black border-white'
                    : 'bg-[#0B0E14]/95 text-slate-200 border-white/25'
                }`}
              >
                {HUD_ELEMENT_META[id].shortLabel} {Math.round(t.scale * 100)}%
              </div>
            </div>
          </div>
        );
      })}

      {/* Floating Inspector Toolbar */}
      <div
        className={`fixed left-1/2 -translate-x-1/2 z-40 w-[95%] max-w-2xl nfs-chamfer nfs-carbon-bg border border-amber-400/60 shadow-2xl p-3 space-y-2.5 ${
          toolbarBottom ? 'bottom-3' : 'top-3'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Move className="w-4 h-4 text-amber-400 shrink-0" />
            <div className="min-w-0">
              <div className="font-display uppercase tracking-wider font-bold text-xs sm:text-sm text-white truncate">
                HUD &amp; Control Layout — <span className="text-amber-300">{selectedMeta.label}</span>
              </div>
              <div className="text-[10px] font-mono-tabular text-slate-400">
                Drag any button or panel anywhere · X {selectedTransform.xPct.toFixed(0)}% · Y {selectedTransform.yPct.toFixed(0)}% · Size {Math.round(selectedTransform.scale * 100)}%
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                soundEngine.triggerUiClick();
                setToolbarBottom((v) => !v);
              }}
              className="px-2 py-1 nfs-chamfer-sm bg-[#151A25] hover:bg-[#1E2534] border border-white/20 text-[10px] font-mono-tabular text-slate-200 cursor-pointer"
            >
              {toolbarBottom ? 'Dock Top' : 'Dock Bottom'}
            </button>
            {onChangeTouchControlsMode && (
              <button
                type="button"
                onClick={() => {
                  soundEngine.triggerUiClick();
                  const next: TouchControlsMode =
                    touchControlsMode === 'auto' ? 'always' : touchControlsMode === 'always' ? 'off' : 'auto';
                  onChangeTouchControlsMode(next);
                }}
                className="px-2 py-1 nfs-chamfer-sm bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/45 text-[10px] font-mono-tabular font-bold text-cyan-200 flex items-center gap-1 cursor-pointer"
                title="Touch Buttons Visibility"
              >
                <Smartphone className="w-3 h-3" />
                <span>Touch: {touchControlsMode.toUpperCase()}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                soundEngine.triggerUiClick();
                onClose();
              }}
              className="px-3 py-1 nfs-chamfer-sm bg-amber-400 hover:bg-amber-300 text-black font-display uppercase font-bold text-xs flex items-center gap-1 cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              <span>Done</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close HUD Editor"
              className="p-1 nfs-chamfer-sm bg-white/8 hover:bg-white/15 border border-white/15 text-slate-300 cursor-pointer sm:hidden"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Quick Element Picker Pills */}
        <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
          {activeIds.map((id) => {
            const active = selectedId === id;
            const edited = Boolean(hudLayout[id]);
            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  soundEngine.triggerUiClick();
                  setSelectedId(id);
                }}
                className={`px-2 py-1 nfs-chamfer-sm border text-[10px] font-mono-tabular font-bold uppercase whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  active
                    ? 'bg-amber-400 text-black border-amber-300'
                    : edited
                      ? 'bg-cyan-500/20 text-cyan-200 border-cyan-400/50 hover:border-cyan-300'
                      : 'bg-[#121621] text-slate-300 border-white/15 hover:border-white/35'
                }`}
              >
                {HUD_ELEMENT_META[id].shortLabel}
              </button>
            );
          })}
        </div>

        {/* Size, Opacity & Reset Row */}
        <div className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-2 items-center">
          <div className="flex items-center gap-2 bg-[#0B0D13] border border-white/12 px-2.5 py-1.5 nfs-chamfer-sm">
            <span className="text-[10px] font-mono-tabular uppercase text-slate-400 shrink-0">Size</span>
            <button
              type="button"
              onClick={() =>
                onUpdateElement(
                  selectedId,
                  clampHudElementTransform({ ...selectedTransform, scale: selectedTransform.scale - 0.1 }, selectedTransform),
                )
              }
              className="w-6 h-6 bg-[#181D29] hover:bg-[#232B3D] border border-white/20 text-white font-bold text-xs cursor-pointer"
            >
              -
            </button>
            <input
              type="range"
              min={60}
              max={220}
              step={5}
              value={Math.round(selectedTransform.scale * 100)}
              aria-label="Selected control size"
              onChange={(e) =>
                onUpdateElement(
                  selectedId,
                  clampHudElementTransform({ ...selectedTransform, scale: Number(e.target.value) / 100 }, selectedTransform),
                )
              }
              className="flex-1 h-1.5 accent-amber-400 cursor-pointer"
            />
            <button
              type="button"
              onClick={() =>
                onUpdateElement(
                  selectedId,
                  clampHudElementTransform({ ...selectedTransform, scale: selectedTransform.scale + 0.1 }, selectedTransform),
                )
              }
              className="w-6 h-6 bg-[#181D29] hover:bg-[#232B3D] border border-white/20 text-white font-bold text-xs cursor-pointer"
            >
              +
            </button>
            <span className="w-10 text-right text-[11px] font-mono-tabular font-bold text-amber-300">
              {Math.round(selectedTransform.scale * 100)}%
            </span>
          </div>

          <div className="flex items-center gap-2 bg-[#0B0D13] border border-white/12 px-2.5 py-1.5 nfs-chamfer-sm">
            <span className="text-[10px] font-mono-tabular uppercase text-slate-400 shrink-0">Opacity</span>
            <input
              type="range"
              min={30}
              max={100}
              step={5}
              value={Math.round((selectedTransform.opacity ?? 1) * 100)}
              aria-label="Selected control opacity"
              onChange={(e) =>
                onUpdateElement(
                  selectedId,
                  clampHudElementTransform({ ...selectedTransform, opacity: Number(e.target.value) / 100 }, selectedTransform),
                )
              }
              className="flex-1 h-1.5 accent-cyan-400 cursor-pointer"
            />
            <span className="w-10 text-right text-[11px] font-mono-tabular font-bold text-cyan-300">
              {Math.round((selectedTransform.opacity ?? 1) * 100)}%
            </span>
          </div>

          <div className="flex items-center gap-1.5 justify-end">
            <button
              type="button"
              disabled={!isSelectedCustomized}
              onClick={() => {
                soundEngine.triggerUiClick();
                onResetElement(selectedId);
              }}
              className="px-2.5 py-1.5 nfs-chamfer-sm bg-[#151A25] hover:bg-[#1E2534] disabled:opacity-40 border border-white/20 text-[10px] font-display uppercase font-bold text-slate-200 cursor-pointer"
            >
              Reset Item
            </button>
            <button
              type="button"
              onClick={() => {
                soundEngine.triggerUiClick();
                onResetAll();
              }}
              className="px-2.5 py-1.5 nfs-chamfer-sm bg-red-500/18 hover:bg-red-500/30 border border-red-400/50 text-[10px] font-display uppercase font-bold text-red-200 flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset All</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
