/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { User } from 'firebase/auth';
import { useCallback, useEffect, useRef, useState } from 'react';
import { musicEngine } from './audio/musicEngine';
import { soundEngine } from './audio/soundEngine';
import { ErrorBoundary } from './components/ErrorBoundary';
import { HudLayoutEditorModal } from './components/HudLayoutEditorModal';
import { LiveTuningPanel } from './components/LiveTuningPanel';
import { MainMenuGarage, MenuTab } from './components/MainMenuGarage';
import { PauseModal, PostRaceModal } from './components/PostRaceModal';
import { RaceHUD } from './components/RaceHUD';
import { SettingsModal } from './components/SettingsModal';
import { DEFAULT_AI_SETTINGS } from './config/aiConfig';
import { HANDLING_PRESETS, HandlingMode } from './config/physicsConfig';
import {
  AudioSettings,
  clampHudElementTransform,
  ControlAction,
  DEFAULT_TOUCH_CONTROL_CONFIG,
  FpsMode,
  getDefaultAudioSettings,
  getDefaultControlBindings,
  GraphicsQuality,
  HudElementId,
  HudElementTransform,
  loadDriverSettings,
  normalizeAudioSettings,
  normalizeTouchControlConfig,
  PersistedDriverSettings,
  saveDriverSettings,
  TouchControlConfig,
  TouchControlsMode,
} from './config/settingsConfig';
import { WeatherMode } from './config/weatherConfig';
import {
  CARS,
  getDefaultCarConfig,
  getDefaultCareerProfile,
  getPartUpgradeCost,
  isTierBossUnlocked,
  MAX_UPGRADE_LEVEL,
  normalizeCarConfig,
  TOTAL_BLACKLIST_RANKS,
} from './data/gameData';
import {
  fetchRapSheetLeaderboard,
  loadCloudCareer,
  publishRapSheetEntry,
  saveCloudCareer,
  saveCloudCarConfig,
  signInWithGoogle,
  signOutDriver,
  subscribeAuth,
} from './services/firebase';
import { RacingEngine, RaceStartParams } from './three/RacingEngine';
import {
  AssistSettings,
  BlacklistRival,
  CameraMode,
  CareerProfile,
  DifficultyOverride,
  EnvironmentId,
  GarageCameraPreset,
  GarageCarConfig,
  GarageDynoTelemetry,
  GarageLightingMood,
  LeaderboardEntry,
  MissionDefinition,
  PhysicsTuningParams,
  RaceMode,
  RaceResult,
  RaceTelemetry,
  TrackId,
} from './types/game';

const LOCAL_CAREER_KEY = 'blacklist_rockport_career_v1';
const LOCAL_GARAGE_KEY = 'blacklist_rockport_garage_v1';
const LOCAL_LOOK_KEY = 'blacklist_rockport_aelook_v1';

function loadAeLookSetting(): boolean {
  try {
    const raw = localStorage.getItem(LOCAL_LOOK_KEY);
    if (raw === 'true') return true;
  } catch {
    // ignore storage errors
  }
  return false;
}

function loadLocalCareer(): CareerProfile {
  try {
    const raw = localStorage.getItem(LOCAL_CAREER_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        ...getDefaultCareerProfile(),
        ...parsed,
        wonTrackIds: Array.isArray(parsed.wonTrackIds) ? parsed.wonTrackIds : [],
        completedMissionIds: Array.isArray(parsed.completedMissionIds)
          ? parsed.completedMissionIds
          : [],
      };
    }
  } catch {
    // ignore storage errors
  }
  return getDefaultCareerProfile();
}

function loadLocalGarage(): Record<string, GarageCarConfig> {
  try {
    const raw = localStorage.getItem(LOCAL_GARAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, Partial<GarageCarConfig>>;
      const hydrated: Record<string, GarageCarConfig> = {};
      if (parsed && typeof parsed === 'object') {
        for (const [carId, entry] of Object.entries(parsed)) {
          hydrated[carId] = normalizeCarConfig(entry, carId, entry?.ownerId || 'guest');
        }
      }
      if (!hydrated.cobalt_gt) {
        hydrated.cobalt_gt = getDefaultCarConfig('cobalt_gt');
      }
      return hydrated;
    }
  } catch {
    // ignore
  }
  return { cobalt_gt: getDefaultCarConfig('cobalt_gt') };
}

function getGarageUpgradeScore(cfg?: Partial<GarageCarConfig>): number {
  if (!cfg) return 0;
  return (
    (cfg.engineLevel ?? 1) +
    (cfg.turboLevel ?? 1) +
    (cfg.nitrousLevel ?? 1) +
    (cfg.tiresLevel ?? 1)
  );
}

function mergeCareerProfiles(local: CareerProfile, cloud: CareerProfile): CareerProfile {
  const ownedSet = new Set<string>(['cobalt_gt', ...(cloud.ownedCarIds ?? []), ...(local.ownedCarIds ?? [])]);
  const wonTracksSet = new Set<string>([...(cloud.wonTrackIds ?? []), ...(local.wonTrackIds ?? [])]);
  const missionsSet = new Set<string>([
    ...(cloud.completedMissionIds ?? []),
    ...(local.completedMissionIds ?? []),
  ]);
  const bestLapMs =
    local.bestLapMs > 0 && cloud.bestLapMs > 0
      ? Math.min(local.bestLapMs, cloud.bestLapMs)
      : Math.max(local.bestLapMs, cloud.bestLapMs);
  const selectedCarId =
    local.selectedCarId && ownedSet.has(local.selectedCarId) && local.selectedCarId !== 'cobalt_gt'
      ? local.selectedCarId
      : cloud.selectedCarId && ownedSet.has(cloud.selectedCarId)
        ? cloud.selectedCarId
        : ownedSet.has(local.selectedCarId)
          ? local.selectedCarId
          : 'cobalt_gt';

  return {
    ...cloud,
    uid: cloud.uid || local.uid,
    driverName: cloud.driverName && cloud.driverName !== 'Street Racer' ? cloud.driverName : local.driverName,
    cash: Math.max(local.cash, cloud.cash),
    totalBounty: Math.max(local.totalBounty, cloud.totalBounty),
    blacklistDefeated: Math.max(local.blacklistDefeated, cloud.blacklistDefeated),
    racesWon: Math.max(local.racesWon, cloud.racesWon),
    copsTakedowns: Math.max(local.copsTakedowns, cloud.copsTakedowns),
    bestLapMs,
    highestHeat: Math.max(local.highestHeat, cloud.highestHeat),
    selectedCarId,
    ownedCarIds: Array.from(ownedSet),
    wonTrackIds: Array.from(wonTracksSet),
    completedMissionIds: Array.from(missionsSet),
  };
}

function mergeGarageConfigs(
  localGarage: Record<string, GarageCarConfig>,
  cloudGarage: Record<string, GarageCarConfig>,
  uid: string,
): Record<string, GarageCarConfig> {
  const merged: Record<string, GarageCarConfig> = {};
  const allCarIds = new Set<string>([...Object.keys(localGarage), ...Object.keys(cloudGarage)]);
  for (const carId of allCarIds) {
    const loc = localGarage[carId];
    const cld = cloudGarage[carId];
    if (loc && cld) {
      const winner = getGarageUpgradeScore(loc) > getGarageUpgradeScore(cld) ? loc : cld;
      merged[carId] = normalizeCarConfig(
        {
          ...winner,
          engineLevel: Math.max(loc.engineLevel, cld.engineLevel),
          turboLevel: Math.max(loc.turboLevel, cld.turboLevel),
          nitrousLevel: Math.max(loc.nitrousLevel, cld.nitrousLevel),
          tiresLevel: Math.max(loc.tiresLevel, cld.tiresLevel),
        },
        carId,
        uid,
      );
    } else {
      merged[carId] = normalizeCarConfig(loc ?? cld, carId, uid);
    }
  }
  return merged;
}

function GameRoot() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<RacingEngine | null>(null);

  const [screen, setScreen] = useState<'menu' | 'race'>(() =>
    typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('autostart') === '1'
      ? 'race'
      : 'menu',
  );
  const [activeTab, setActiveTab] = useState<MenuTab>('missions');
  const [paused, setPaused] = useState(false);
  const [currentTrackLabel, setCurrentTrackLabel] = useState(() => musicEngine.getCurrentTrackLabel());
  const [showDebug, setShowDebug] = useState(false);
  const [aiDebugOpen, setAiDebugOpen] = useState(false);
  const [tuningOpen, setTuningOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [hudEditOpen, setHudEditOpen] = useState(false);
  const hudEditReturnPausedRef = useRef(false);
  const [aeLookEnabled, setAeLookEnabled] = useState<boolean>(() => loadAeLookSetting());
  const [driverSettings, setDriverSettings] = useState<PersistedDriverSettings>(() =>
    loadDriverSettings(loadAeLookSetting()),
  );
  const [gamepadState, setGamepadState] = useState<{ connected: boolean; id: string | null }>({
    connected: false,
    id: null,
  });
  const isCapturingKeyRef = useRef(false);

  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  const [profile, setProfile] = useState<CareerProfile>(() => loadLocalCareer());
  const [garageConfigs, setGarageConfigs] = useState<Record<string, GarageCarConfig>>(() =>
    loadLocalGarage(),
  );

  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [leaderboardLoading, setLeaderboardLoading] = useState(false);

  const [activeRaceParams, setActiveRaceParams] = useState<RaceStartParams | null>(null);
  const [telemetry, setTelemetry] = useState<RaceTelemetry | null>(null);
  const [raceResult, setRaceResult] = useState<RaceResult | null>(null);
  const [isNewGhostRecord, setIsNewGhostRecord] = useState(false);
  const [ghostCopied, setGhostCopied] = useState(false);
  const [outroRevealReady, setOutroRevealReady] = useState(false);
  const [garagePreset, setGaragePreset] = useState<GarageCameraPreset>('orbit');
  const [garageLightingMood, setGarageLightingMood] = useState<GarageLightingMood>('amber');
  const [garageAutoSpin, setGarageAutoSpin] = useState(true);
  const [garageHeadlightsOn, setGarageHeadlightsOn] = useState(true);
  const [dynoTelemetry, setDynoTelemetry] = useState<GarageDynoTelemetry | null>(null);

  // Refs for stable RacingEngine callbacks
  const profileRef = useRef(profile);
  profileRef.current = profile;
  const authUserRef = useRef(authUser);
  authUserRef.current = authUser;

  const garageConfigsRef = useRef(garageConfigs);
  garageConfigsRef.current = garageConfigs;

  const persistCareer = useCallback((nextProfile: CareerProfile, nextGarage?: Record<string, GarageCarConfig>) => {
    try {
      localStorage.setItem(LOCAL_CAREER_KEY, JSON.stringify(nextProfile));
      if (nextGarage) {
        localStorage.setItem(LOCAL_GARAGE_KEY, JSON.stringify(nextGarage));
      }
    } catch {
      // ignore storage quota
    }
    if (authUserRef.current) {
      void saveCloudCareer(nextProfile);
    }
  }, []);

  const refreshLeaderboard = useCallback(async () => {
    setLeaderboardLoading(true);
    try {
      const rows = await fetchRapSheetLeaderboard();
      setLeaderboard(rows);
    } catch {
      // handled in service
    } finally {
      setLeaderboardLoading(false);
    }
  }, []);

  const handleRaceComplete = useCallback(
    (result: RaceResult) => {
      const cur = profileRef.current;
      let nextDefeated = cur.blacklistDefeated;
      if (result.rivalDefeated) {
        const rankCleared = TOTAL_BLACKLIST_RANKS + 1 - result.rivalDefeated.rank; // #15 => 1, #1 => 15
        if (rankCleared > nextDefeated) {
          nextDefeated = rankCleared;
        }
      }

      const countsAsCircuitWin = result.won && result.mode !== 'pursuit' && result.mode !== 'freeroam';
      const curWonTracks = Array.isArray(cur.wonTrackIds) ? cur.wonTrackIds : [];
      const isNewTrackWin = countsAsCircuitWin && !curWonTracks.includes(result.trackId);
      const nextWonTracks = isNewTrackWin ? [...curWonTracks, result.trackId] : curWonTracks;

      const curCompletedMissions = Array.isArray(cur.completedMissionIds)
        ? cur.completedMissionIds
        : [];
      const nextCompletedMissions =
        result.missionCompleted &&
        result.missionId &&
        !curCompletedMissions.includes(result.missionId)
          ? [...curCompletedMissions, result.missionId]
          : curCompletedMissions;

      let nextOwnedCars = cur.ownedCarIds;
      let nextGarage: Record<string, GarageCarConfig> | undefined;
      if (result.bossCarAwarded && !cur.ownedCarIds.includes(result.bossCarAwarded.id)) {
        const bossId = result.bossCarAwarded.id;
        nextOwnedCars = [...cur.ownedCarIds, bossId];
        const bossCfg = getDefaultCarConfig(bossId, cur.uid);
        nextGarage = { ...garageConfigsRef.current, [bossId]: bossCfg };
        setGarageConfigs(nextGarage);
        if (authUserRef.current) {
          void saveCloudCarConfig(authUserRef.current.uid, bossCfg);
        }
      }

      const nextBestLap =
        result.bestLapMs > 0 && (cur.bestLapMs === 0 || result.bestLapMs < cur.bestLapMs)
          ? result.bestLapMs
          : cur.bestLapMs;

      const updated: CareerProfile = {
        ...cur,
        cash: cur.cash + result.cashEarned,
        totalBounty: cur.totalBounty + result.bountyEarned,
        blacklistDefeated: nextDefeated,
        racesWon: cur.racesWon + (countsAsCircuitWin ? 1 : 0),
        copsTakedowns: cur.copsTakedowns + result.copsTakedowns,
        bestLapMs: nextBestLap,
        highestHeat: Math.max(cur.highestHeat, result.highestHeat),
        ownedCarIds: nextOwnedCars,
        wonTrackIds: nextWonTracks,
        completedMissionIds: nextCompletedMissions,
      };

      setRaceResult({ ...result, isNewTrackWin });
      setProfile(updated);
      persistCareer(updated, nextGarage);

      if (authUserRef.current) {
        const activeCar = CARS.find((c) => c.id === updated.selectedCarId) ?? CARS[0];
        void publishRapSheetEntry(updated, activeCar.name);
      }
    },
    [persistCareer],
  );

  // Mount Three.js RacingEngine once
  useEffect(() => {
    if (!canvasMountRef.current) return;
    const engine = new RacingEngine(canvasMountRef.current, {
      onTelemetry: (t) => setTelemetry(t),
      onRaceComplete: (res) => handleRaceComplete(res),
      onToggleTuning: () => setTuningOpen((prev) => !prev),
      onToggleTelemetry: () => setShowDebug((prev) => !prev),
      onToggleAiDebug: () => setAiDebugOpen((prev) => !prev),
      onToggleGhost: (enabled) =>
        setDriverSettings((prev) => ({
          ...prev,
          showGhost: enabled,
        })),
      onGhostSaved: (isNewRec) => setIsNewGhostRecord(isNewRec),
      onPauseRequest: () => {
        setPaused((prev) => {
          const next = !prev;
          if (next) engineRef.current?.setTouchSteerAxis(0);
          engineRef.current?.setPaused(next);
          return next;
        });
      },
      onAutoPause: () => setPaused(true),
      onGamepadChange: (connected, id) => setGamepadState({ connected, id }),
      onGarageDyno: (d) => setDynoTelemetry(d),
      onCameraModeChange: (cameraMode) => setDriverSettings((prev) => ({ ...prev, cameraMode })),
    });
    engine.setAeLookEnabled(aeLookEnabled);
    engine.setHandlingMode(driverSettings.handlingMode);
    engine.setAssists(driverSettings.assists);
    engine.setPhysicsTuning(driverSettings.tuning);
    engine.setGraphicsQuality(driverSettings.graphicsQuality);
    engine.setFpsMode(driverSettings.fpsMode);
    engine.setCameraMode(driverSettings.cameraMode);
    engine.setControlBindings(driverSettings.controlBindings);
    engine.setDifficultyMode(driverSettings.difficultyMode);
    engine.setAiSettings(DEFAULT_AI_SETTINGS);
    engine.setShowGhost(driverSettings.showGhost);
    engine.setSkipCountdownOnRestart(driverSettings.skipCountdownOnRestart);
    engine.setWeatherMode(driverSettings.weatherMode);
    engine.setDynamicDayNight(driverSettings.dynamicDayNight);
    engine.setPoliceEnabled(driverSettings.policeEnabled);
    soundEngine.applyAudioSettings(driverSettings.audio);
    musicEngine.setMusicVolume(driverSettings.audio.musicVolume);
    musicEngine.setMusicMuted(driverSettings.audio.musicMuted);
    engineRef.current = engine;

    const spec = CARS.find((c) => c.id === profileRef.current.selectedCarId) ?? CARS[0];
    const cfg = normalizeCarConfig(garageConfigs[spec.id], spec.id, profileRef.current.uid);

    if (typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('autostart') === '1') {
      const autoParams: RaceStartParams = {
        mode: 'circuit',
        trackId: 'rockport_loop',
        environment: 'auto',
        patrolsEnabled: driverSettings.policeEnabled,
        difficultyOverride: driverSettings.difficultyMode,
        playerSpec: spec,
        playerConfig: cfg,
      };
      setActiveRaceParams(autoParams);
      setScreen('race');
      engine.startRace(autoParams);
    } else {
      engine.showGarageCar(spec, cfg);
    }

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync body state attribute for clean UI & test state observability
  useEffect(() => {
    const state =
      raceResult && outroRevealReady
        ? 'gameover'
        : screen === 'race' && paused && !raceResult
          ? 'paused'
          : screen === 'race'
            ? 'playing'
            : 'title';
    document.body.dataset.state = state;
  }, [screen, paused, raceResult, outroRevealReady]);

  // Persist & sync U1/U2/U3 driver settings + Audio mix to engines whenever updated
  useEffect(() => {
    saveDriverSettings(driverSettings);
    soundEngine.applyAudioSettings(driverSettings.audio);
    musicEngine.setMusicVolume(driverSettings.audio.musicVolume);
    musicEngine.setMusicMuted(driverSettings.audio.musicMuted);
    const engine = engineRef.current;
    if (!engine) return;
    engine.setHandlingMode(driverSettings.handlingMode);
    engine.setAssists(driverSettings.assists);
    engine.setPhysicsTuning(driverSettings.tuning);
    engine.setGraphicsQuality(driverSettings.graphicsQuality);
    engine.setFpsMode(driverSettings.fpsMode);
    engine.setCameraMode(driverSettings.cameraMode);
    engine.setControlBindings(driverSettings.controlBindings);
    engine.setDifficultyMode(driverSettings.difficultyMode);
    engine.setAiSettings(DEFAULT_AI_SETTINGS);
    engine.setShowGhost(driverSettings.showGhost);
    engine.setSkipCountdownOnRestart(driverSettings.skipCountdownOnRestart);
    engine.setWeatherMode(driverSettings.weatherMode);
    engine.setDynamicDayNight(driverSettings.dynamicDayNight);
    engine.setPoliceEnabled(driverSettings.policeEnabled);
  }, [driverSettings]);

  // Sync 3D AI debug racing-line ribbons visibility
  useEffect(() => {
    engineRef.current?.setAiDebugVisible(aiDebugOpen);
  }, [aiDebugOpen]);

  // Sync garage 3D car whenever selected car or customization changes on menu screen
  useEffect(() => {
    if (screen !== 'menu' || !engineRef.current) return;
    const spec = CARS.find((c) => c.id === profile.selectedCarId) ?? CARS[0];
    const cfg = normalizeCarConfig(garageConfigs[spec.id], spec.id, profile.uid);
    engineRef.current.showGarageCar(spec, cfg);
  }, [screen, profile.selectedCarId, profile.uid, garageConfigs]);

  // Start Safe House menu music on first user gesture while on menu
  useEffect(() => {
    if (screen !== 'menu') return;
    const kickAudio = () => {
      soundEngine.init();
      musicEngine.startMenuMusic();
    };
    window.addEventListener('pointerdown', kickAudio, { once: true });
    window.addEventListener('keydown', kickAudio, { once: true });
    return () => {
      window.removeEventListener('pointerdown', kickAudio);
      window.removeEventListener('keydown', kickAudio);
    };
  }, [screen]);

  // Stage PostRaceModal after ~2.95s of live multi-beat celebratory / busted 3D outro cinema
  useEffect(() => {
    if (!raceResult) {
      setOutroRevealReady(false);
      return;
    }
    const timer = window.setTimeout(() => setOutroRevealReady(true), 2950);
    return () => window.clearTimeout(timer);
  }, [raceResult]);

  // Guarantee local progress flush when tab hides or closes
  useEffect(() => {
    const flushProgress = () => {
      try {
        localStorage.setItem(LOCAL_CAREER_KEY, JSON.stringify(profileRef.current));
        localStorage.setItem(LOCAL_GARAGE_KEY, JSON.stringify(garageConfigsRef.current));
      } catch {
        // ignore quota errors
      }
    };
    const onVisChange = () => {
      if (document.visibilityState === 'hidden') flushProgress();
    };
    window.addEventListener('beforeunload', flushProgress);
    window.addEventListener('pagehide', flushProgress);
    document.addEventListener('visibilitychange', onVisChange);
    return () => {
      window.removeEventListener('beforeunload', flushProgress);
      window.removeEventListener('pagehide', flushProgress);
      document.removeEventListener('visibilitychange', onVisChange);
    };
  }, []);

  // Firebase Auth listener (merges local guest progress non-destructively with cloud profile)
  useEffect(() => {
    const unsub = subscribeAuth(async (user) => {
      setAuthUser(user);
      if (user) {
        setAuthBusy(true);
        try {
          const cloud = await loadCloudCareer(user);
          const mergedProfile = mergeCareerProfiles(profileRef.current, cloud.profile);
          const mergedGarage = mergeGarageConfigs(garageConfigsRef.current, cloud.garage, user.uid);
          setProfile(mergedProfile);
          setGarageConfigs(mergedGarage);
          try {
            localStorage.setItem(LOCAL_CAREER_KEY, JSON.stringify(mergedProfile));
            localStorage.setItem(LOCAL_GARAGE_KEY, JSON.stringify(mergedGarage));
          } catch {
            // ignore quota errors
          }
          void saveCloudCareer(mergedProfile);
          for (const [carId, cfg] of Object.entries(mergedGarage)) {
            if (!cloud.garage[carId] || getGarageUpgradeScore(cfg) > getGarageUpgradeScore(cloud.garage[carId])) {
              void saveCloudCarConfig(user.uid, cfg);
            }
          }
          void refreshLeaderboard();
        } catch {
          // fallback gracefully if offline
        } finally {
          setAuthBusy(false);
        }
      }
    });
    return () => unsub();
  }, [refreshLeaderboard]);

  // Subscribe to soundtrack playlist updates
  useEffect(() => {
    return musicEngine.subscribe((label) => {
      setCurrentTrackLabel(label);
    });
  }, []);

  // Escape key closes HUD Editor / SettingsModal or toggles Pause during race (respects active keybind capture)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isCapturingKeyRef.current) return;
      if (e.key === 'Escape') {
        if (hudEditOpen) {
          setHudEditOpen(false);
          if (screen === 'race' && !raceResult && !hudEditReturnPausedRef.current) {
            setPaused(false);
            engineRef.current?.setPaused(false);
          }
          return;
        }
        if (settingsOpen) {
          setSettingsOpen(false);
          return;
        }
        if (screen === 'race' && !raceResult) {
          setPaused((prev) => {
            const next = !prev;
            if (next) engineRef.current?.setTouchSteerAxis(0);
            engineRef.current?.setPaused(next);
            return next;
          });
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [screen, raceResult, settingsOpen, hudEditOpen]);

  const muted = driverSettings.audio.masterMuted;
  const musicMuted = driverSettings.audio.musicMuted;

  const handleToggleMute = useCallback(() => {
    soundEngine.init();
    setDriverSettings((prev) => ({
      ...prev,
      audio: {
        ...prev.audio,
        masterMuted: !prev.audio.masterMuted,
      },
    }));
  }, []);

  const handleToggleMusicMute = useCallback(() => {
    soundEngine.init();
    setDriverSettings((prev) => ({
      ...prev,
      audio: {
        ...prev.audio,
        musicMuted: !prev.audio.musicMuted,
      },
    }));
  }, []);

  const handleUpdateAudioSettings = useCallback((patch: Partial<AudioSettings>) => {
    setDriverSettings((prev) => ({
      ...prev,
      audio: normalizeAudioSettings({ ...prev.audio, ...patch }),
    }));
  }, []);

  const handleResetAudioSettings = useCallback(() => {
    setDriverSettings((prev) => ({
      ...prev,
      audio: getDefaultAudioSettings(),
    }));
  }, []);

  const handleSkipTrack = useCallback(() => {
    soundEngine.init();
    const label = engineRef.current ? engineRef.current.skipMusicTrack() : musicEngine.nextTrack();
    setCurrentTrackLabel(label);
  }, []);

  const handleSelectTrackIdx = useCallback((idx: number) => {
    soundEngine.init();
    const label = engineRef.current ? engineRef.current.selectMusicTrack(idx) : musicEngine.selectTrack(idx);
    setCurrentTrackLabel(label);
  }, []);

  const handleToggleAeLook = useCallback(() => {
    soundEngine.init();
    soundEngine.triggerUiClick();
    setAeLookEnabled((prev) => {
      const next = !prev;
      engineRef.current?.setAeLookEnabled(next);
      try {
        localStorage.setItem(LOCAL_LOOK_KEY, String(next));
      } catch {
        // ignore storage errors
      }
      const presetKeys = getDefaultControlBindings(next);
      setDriverSettings((s) => ({
        ...s,
        controlBindings: {
          ...s.controlBindings,
          left: presetKeys.left,
          right: presetKeys.right,
          lookLeft: presetKeys.lookLeft,
        },
      }));
      return next;
    });
  }, []);

  const handleSelectHandlingMode = (mode: HandlingMode) => {
    const preset = HANDLING_PRESETS[mode];
    setDriverSettings((prev) => ({
      ...prev,
      handlingMode: mode,
      tuning: { ...preset.tuning },
      assists: { ...preset.defaultAssists },
    }));
  };

  const handleResetModePreset = () => {
    setDriverSettings((prev) => {
      const preset = HANDLING_PRESETS[prev.handlingMode];
      return {
        ...prev,
        tuning: { ...preset.tuning },
        assists: { ...preset.defaultAssists },
      };
    });
  };

  const handleToggleAssist = (key: keyof AssistSettings) => {
    setDriverSettings((prev) => ({
      ...prev,
      assists: {
        ...prev.assists,
        [key]: !prev.assists[key],
      },
    }));
  };

  const handleChangeTuning = (key: keyof PhysicsTuningParams, value: number) => {
    setDriverSettings((prev) => ({
      ...prev,
      tuning: {
        ...prev.tuning,
        [key]: value,
      },
    }));
  };

  const handleChangeGraphicsQuality = (graphicsQuality: GraphicsQuality) => {
    setDriverSettings((prev) => ({ ...prev, graphicsQuality }));
  };

  const handleChangeDifficultyMode = useCallback((difficultyMode: DifficultyOverride) => {
    setDriverSettings((prev) => ({ ...prev, difficultyMode }));
  }, []);

  const handleChangeFpsMode = useCallback((fpsMode: FpsMode) => {
    setDriverSettings((prev) => ({ ...prev, fpsMode }));
  }, []);

  const handleChangeCameraMode = useCallback(
    (cameraMode: CameraMode) => {
      setDriverSettings((prev) => ({ ...prev, cameraMode }));
      engineRef.current?.setCameraMode(cameraMode, screen === 'race');
    },
    [screen],
  );

  const handleChangeTouchControlsMode = useCallback((touchControlsMode: TouchControlsMode) => {
    setDriverSettings((prev) => ({ ...prev, touchControlsMode }));
  }, []);

  const handleUpdateTouchControls = useCallback((patch: Partial<TouchControlConfig>) => {
    setDriverSettings((prev) => ({
      ...prev,
      touchControls: normalizeTouchControlConfig({ ...prev.touchControls, ...patch }),
    }));
  }, []);

  const handleResetTouchControls = useCallback(() => {
    setDriverSettings((prev) => ({
      ...prev,
      touchControls: { ...DEFAULT_TOUCH_CONTROL_CONFIG },
    }));
  }, []);

  const handleUpdateHudElement = useCallback((id: HudElementId, transform: HudElementTransform) => {
    setDriverSettings((prev) => ({
      ...prev,
      hudLayout: {
        ...prev.hudLayout,
        [id]: clampHudElementTransform(transform),
      },
    }));
  }, []);

  const handleResetHudElement = useCallback((id: HudElementId) => {
    setDriverSettings((prev) => {
      const next = { ...prev.hudLayout };
      delete next[id];
      return { ...prev, hudLayout: next };
    });
  }, []);

  const handleResetHudLayout = useCallback(() => {
    setDriverSettings((prev) => ({
      ...prev,
      hudLayout: {},
    }));
  }, []);

  const handleEnterHudEditMode = useCallback(
    (returnToPaused = false) => {
      hudEditReturnPausedRef.current = returnToPaused;
      setSettingsOpen(false);
      if (screen === 'race' && !raceResult) {
        setPaused(true);
        engineRef.current?.setTouchSteerAxis(0);
        engineRef.current?.setPaused(true);
      }
      setHudEditOpen(true);
    },
    [raceResult, screen],
  );

  const handleExitHudEditMode = useCallback(() => {
    setHudEditOpen(false);
    if (screen === 'race' && !raceResult && !hudEditReturnPausedRef.current) {
      setPaused(false);
      engineRef.current?.setPaused(false);
    }
  }, [raceResult, screen]);

  const handleUpdateBinding = useCallback(
    (action: ControlAction, slot: 'primary' | 'secondary', code: string | undefined) => {
      setDriverSettings((prev) => ({
        ...prev,
        controlBindings: {
          ...prev.controlBindings,
          [action]: {
            ...prev.controlBindings[action],
            [slot]: code,
          },
        },
      }));
    },
    [],
  );

  const handleResetBindings = useCallback(() => {
    setDriverSettings((prev) => ({
      ...prev,
      controlBindings: getDefaultControlBindings(aeLookEnabled),
    }));
  }, [aeLookEnabled]);

  const handleToggleShowGhost = useCallback(() => {
    setDriverSettings((prev) => ({ ...prev, showGhost: !prev.showGhost }));
  }, []);

  const handleToggleSkipCountdown = useCallback(() => {
    setDriverSettings((prev) => ({ ...prev, skipCountdownOnRestart: !prev.skipCountdownOnRestart }));
  }, []);

  const handleChangeWeatherMode = useCallback((weatherMode: WeatherMode) => {
    setDriverSettings((prev) => ({ ...prev, weatherMode }));
  }, []);

  const handleToggleDynamicDayNight = useCallback(() => {
    setDriverSettings((prev) => ({ ...prev, dynamicDayNight: !prev.dynamicDayNight }));
  }, []);

  const handleTogglePoliceEnabled = useCallback(() => {
    setDriverSettings((prev) => ({ ...prev, policeEnabled: !prev.policeEnabled }));
  }, []);

  const handleInstantRestart = useCallback(() => {
    setRaceResult(null);
    setIsNewGhostRecord(false);
    setGhostCopied(false);
    setOutroRevealReady(false);
    setPaused(false);
    engineRef.current?.setTouchSteerAxis(0);
    engineRef.current?.instantRestartRace();
  }, []);

  const handleToggleTuning = useCallback(() => setTuningOpen((prev) => !prev), []);
  const handleToggleDebug = useCallback(() => setShowDebug((prev) => !prev), []);
  const handleToggleAiDebug = useCallback(() => setAiDebugOpen((prev) => !prev), []);
  const handleRewind = useCallback(() => {
    soundEngine.init();
    engineRef.current?.triggerRewind();
  }, []);
  const handleOpenSettingsPaused = useCallback(() => {
    setPaused(true);
    engineRef.current?.setTouchSteerAxis(0);
    engineRef.current?.setPaused(true);
    setSettingsOpen(true);
  }, []);
  const handleCycleCamera = useCallback(() => engineRef.current?.cycleCameraMode(), []);
  const handleSkipIntro = useCallback(() => engineRef.current?.skipIntro(), []);
  const handlePauseRace = useCallback(() => {
    setPaused(true);
    engineRef.current?.setTouchSteerAxis(0);
    engineRef.current?.setPaused(true);
  }, []);
  const handleFinishFreeroam = useCallback(() => engineRef.current?.finishFreeroamEarly(), []);
  const handleTriggerJammer = useCallback(() => {
    soundEngine.init();
    engineRef.current?.triggerEmpJammer();
  }, []);
  const handleTouchInput = useCallback(
    (
      key: 'throttle' | 'brake' | 'left' | 'right' | 'nitrous' | 'speedbreaker' | 'handbrake',
      down: boolean,
    ) => {
      if (!engineRef.current) return;
      soundEngine.init();
      engineRef.current.input[key] = down;
    },
    [],
  );
  const handleTouchSteerAxis = useCallback((axis: number) => {
    engineRef.current?.setTouchSteerAxis(axis);
  }, []);

  const handleExportCurrentGhost = async () => {
    const json = engineRef.current?.exportBestGhostJson();
    if (!json) return;
    try {
      await navigator.clipboard.writeText(json);
      setGhostCopied(true);
      window.setTimeout(() => setGhostCopied(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleSelectGaragePreset = (preset: GarageCameraPreset) => {
    setGaragePreset(preset);
    engineRef.current?.setGarageCameraPreset(preset);
  };

  const handleChangeGarageMood = useCallback((mood: GarageLightingMood) => {
    setGarageLightingMood(mood);
    engineRef.current?.setGarageLightingMood(mood);
  }, []);

  const handleToggleGarageAutoSpin = useCallback(() => {
    setGarageAutoSpin((prev) => {
      const next = !prev;
      engineRef.current?.setGarageShowcaseState({ autoSpin: next });
      return next;
    });
  }, []);

  const handleToggleGarageHeadlights = useCallback(() => {
    setGarageHeadlightsOn((prev) => {
      const next = !prev;
      engineRef.current?.setGarageShowcaseState({ headlightsOn: next });
      return next;
    });
  }, []);

  const handleSetGarageDynoMode = useCallback(
    (active: boolean, opts?: { gasHeld?: boolean; autoPull?: boolean; nosHeld?: boolean }) => {
      if (active) {
        soundEngine.init();
      }
      engineRef.current?.setGarageDynoMode(active, opts);
    },
    [],
  );

  const handleTriggerGarageDynoAction = useCallback((action: 'reset' | 'rev') => {
    soundEngine.init();
    engineRef.current?.triggerGarageDynoAction(action);
  }, []);

  const handleSignIn = async () => {
    setAuthBusy(true);
    try {
      await signInWithGoogle();
    } catch {
      // user closed popup or cancelled
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    setAuthBusy(true);
    try {
      await signOutDriver();
      setProfile(loadLocalCareer());
      setGarageConfigs(loadLocalGarage());
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSelectCar = (carId: string) => {
    if (!profile.ownedCarIds.includes(carId)) return;
    const nextGarage = {
      ...garageConfigs,
      [carId]: normalizeCarConfig(garageConfigs[carId], carId, profile.uid),
    };
    const nextProfile = { ...profile, selectedCarId: carId };
    setGarageConfigs(nextGarage);
    setProfile(nextProfile);
    persistCareer(nextProfile, nextGarage);
  };

  const handleBuyCar = (carId: string) => {
    const spec = CARS.find((c) => c.id === carId);
    const currentRank = Math.max(1, TOTAL_BLACKLIST_RANKS + 1 - profile.blacklistDefeated);
    if (!spec || spec.bossOnly || currentRank > spec.unlockRank || profile.ownedCarIds.includes(carId) || profile.cash < spec.price) {
      return;
    }
    const cfg = getDefaultCarConfig(carId, profile.uid);
    const nextGarage = { ...garageConfigs, [carId]: cfg };
    const nextProfile: CareerProfile = {
      ...profile,
      cash: profile.cash - spec.price,
      selectedCarId: carId,
      ownedCarIds: [...profile.ownedCarIds, carId],
    };
    soundEngine.init();
    soundEngine.triggerUpgradeClunk();
    setGarageConfigs(nextGarage);
    setProfile(nextProfile);
    persistCareer(nextProfile, nextGarage);
    if (authUser) void saveCloudCarConfig(authUser.uid, cfg);
  };

  const handleUpgradePart = (part: 'engineLevel' | 'turboLevel' | 'nitrousLevel' | 'tiresLevel') => {
    const carId = profile.selectedCarId;
    const curCfg = normalizeCarConfig(garageConfigs[carId], carId, profile.uid);
    const curLvl = curCfg[part];
    if (curLvl >= MAX_UPGRADE_LEVEL) return;
    const cost = getPartUpgradeCost(carId, curLvl);
    if (profile.cash < cost) return;

    const nextCfg: GarageCarConfig = { ...curCfg, [part]: curLvl + 1 };
    const nextGarage = { ...garageConfigs, [carId]: nextCfg };
    const nextProfile = { ...profile, cash: profile.cash - cost };

    soundEngine.init();
    soundEngine.triggerUpgradeClunk();
    setGarageConfigs(nextGarage);
    setProfile(nextProfile);
    persistCareer(nextProfile, nextGarage);
    if (authUser) void saveCloudCarConfig(authUser.uid, nextCfg);
  };

  const handleCustomizeCar = (patch: Partial<GarageCarConfig>) => {
    const carId = profile.selectedCarId;
    const curCfg = normalizeCarConfig(garageConfigs[carId], carId, profile.uid);
    const nextCfg: GarageCarConfig = normalizeCarConfig({ ...curCfg, ...patch }, carId, profile.uid);
    const nextGarage = { ...garageConfigs, [carId]: nextCfg };

    setGarageConfigs(nextGarage);
    try {
      localStorage.setItem(LOCAL_GARAGE_KEY, JSON.stringify(nextGarage));
    } catch {
      // ignore
    }
    if (authUser) void saveCloudCarConfig(authUser.uid, nextCfg);
  };

  const handleStartRace = (
    mode: RaceMode,
    trackId: TrackId,
    rival?: BlacklistRival,
    environment?: EnvironmentId,
    patrolsEnabled = true,
    mission?: MissionDefinition,
  ) => {
    if (!engineRef.current) return;
    if (mode === 'blacklist' && rival) {
      const alreadyDefeated = profile.blacklistDefeated > TOTAL_BLACKLIST_RANKS - rival.rank;
      const gate = isTierBossUnlocked(rival, profile);
      if (!alreadyDefeated && !gate.unlocked) {
        return;
      }
    }
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    soundEngine.init();
    const spec = CARS.find((c) => c.id === profile.selectedCarId) ?? CARS[0];
    const cfg = normalizeCarConfig(garageConfigs[spec.id], spec.id, profile.uid);
    const isMandatoryPursuit =
      mode === 'pursuit' ||
      mission?.type === 'pursuit_milestone' ||
      Boolean(mission?.targetTakedowns) ||
      (mission?.minHeat ?? 0) >= 2;
    const params: RaceStartParams = {
      mode,
      trackId,
      environment,
      patrolsEnabled: mode === 'drift' ? false : patrolsEnabled && (driverSettings.policeEnabled || isMandatoryPursuit),
      difficultyOverride: driverSettings.difficultyMode,
      playerSpec: spec,
      playerConfig: cfg,
      rival,
      mission,
    };
    setActiveRaceParams(params);
    setRaceResult(null);
    setIsNewGhostRecord(false);
    setGhostCopied(false);
    setOutroRevealReady(false);
    setPaused(false);
    setScreen('race');
    engineRef.current.startRace(params);
  };

  const handleReturnToGarage = () => {
    setRaceResult(null);
    setOutroRevealReady(false);
    setPaused(false);
    setDynoTelemetry(null);
    setScreen('menu');
    const spec = CARS.find((c) => c.id === profile.selectedCarId) ?? CARS[0];
    const cfg = normalizeCarConfig(garageConfigs[spec.id], spec.id, profile.uid);
    engineRef.current?.setTouchSteerAxis(0);
    engineRef.current?.setGarageDynoMode(false);
    engineRef.current?.showGarageCar(spec, cfg);
    soundEngine.init();
    musicEngine.startMenuMusic();
  };

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#0D0E12]">
      {/* Dedicated WebGL Mount Container (never unmounted by React UI transitions) */}
      <div ref={canvasMountRef} className="w-full h-full" />

      {screen === 'menu' && (
        <MainMenuGarage
          activeTab={activeTab}
          setActiveTab={setActiveTab}
          profile={profile}
          garageConfigs={garageConfigs}
          leaderboard={leaderboard}
          leaderboardLoading={leaderboardLoading}
          isSignedIn={Boolean(authUser)}
          authBusy={authBusy}
          muted={muted}
          onToggleMute={handleToggleMute}
          musicMuted={musicMuted}
          onToggleMusicMute={handleToggleMusicMute}
          onSkipTrack={handleSkipTrack}
          onSelectTrackIdx={handleSelectTrackIdx}
          currentTrackLabel={currentTrackLabel}
          garagePreset={garagePreset}
          onSelectGaragePreset={handleSelectGaragePreset}
          garageLightingMood={garageLightingMood}
          onChangeGarageMood={handleChangeGarageMood}
          garageAutoSpin={garageAutoSpin}
          onToggleGarageAutoSpin={handleToggleGarageAutoSpin}
          garageHeadlightsOn={garageHeadlightsOn}
          onToggleGarageHeadlights={handleToggleGarageHeadlights}
          dynoTelemetry={dynoTelemetry}
          onSetGarageDynoMode={handleSetGarageDynoMode}
          onTriggerGarageDynoAction={handleTriggerGarageDynoAction}
          difficultyMode={driverSettings.difficultyMode}
          onChangeDifficultyMode={handleChangeDifficultyMode}
          onOpenSettings={() => setSettingsOpen(true)}
          onSignIn={handleSignIn}
          onSignOut={handleSignOut}
          onSelectCar={handleSelectCar}
          onBuyCar={handleBuyCar}
          onUpgradePart={handleUpgradePart}
          onCustomizeCar={handleCustomizeCar}
          onStartRace={handleStartRace}
          onRefreshLeaderboard={refreshLeaderboard}
        />
      )}

      {screen === 'race' && telemetry && activeRaceParams && (
        <RaceHUD
          telemetry={telemetry}
          mode={activeRaceParams.mode}
          outroModalOpen={Boolean(raceResult && outroRevealReady)}
          muted={muted}
          musicMuted={musicMuted}
          showDebug={showDebug}
          aiDebugOpen={aiDebugOpen}
          tuningOpen={tuningOpen}
          aeLookEnabled={aeLookEnabled}
          fpsMode={driverSettings.fpsMode}
          cameraMode={driverSettings.cameraMode}
          touchControlsMode={driverSettings.touchControlsMode}
          touchControls={driverSettings.touchControls}
          hudLayout={driverSettings.hudLayout}
          hudEditMode={hudEditOpen}
          controlBindings={driverSettings.controlBindings}
          onChangeFpsMode={handleChangeFpsMode}
          onChangeCameraMode={handleChangeCameraMode}
          onChangeTouchControlsMode={handleChangeTouchControlsMode}
          onUpdateHudElement={handleUpdateHudElement}
          onResetHudElement={handleResetHudElement}
          onResetHudLayout={handleResetHudLayout}
          onEnterHudEditMode={() => handleEnterHudEditMode(false)}
          onExitHudEditMode={handleExitHudEditMode}
          onToggleAeLook={handleToggleAeLook}
          onToggleTuning={handleToggleTuning}
          onToggleDebug={handleToggleDebug}
          onToggleAiDebug={handleToggleAiDebug}
          onToggleGhost={handleToggleShowGhost}
          onRewind={handleRewind}
          onInstantRestart={handleInstantRestart}
          onOpenSettings={handleOpenSettingsPaused}
          onToggleMute={handleToggleMute}
          onToggleMusicMute={handleToggleMusicMute}
          onSkipTrack={handleSkipTrack}
          onCycleCamera={handleCycleCamera}
          onSkipIntro={handleSkipIntro}
          onPause={handlePauseRace}
          onFinishFreeroam={handleFinishFreeroam}
          onTriggerJammer={handleTriggerJammer}
          onTouchInput={handleTouchInput}
          onTouchSteerAxis={handleTouchSteerAxis}
        />
      )}

      {screen === 'race' && tuningOpen && !raceResult && !hudEditOpen && (
        <LiveTuningPanel
          handlingMode={driverSettings.handlingMode}
          assists={driverSettings.assists}
          tuning={driverSettings.tuning}
          onSelectMode={handleSelectHandlingMode}
          onToggleAssist={handleToggleAssist}
          onChangeTuning={handleChangeTuning}
          onResetModePreset={handleResetModePreset}
          onClose={() => setTuningOpen(false)}
        />
      )}

      {screen === 'race' && paused && !settingsOpen && !hudEditOpen && !raceResult && (
        <PauseModal
          aeLookEnabled={aeLookEnabled}
          fpsMode={driverSettings.fpsMode}
          cameraMode={driverSettings.cameraMode}
          onChangeFpsMode={handleChangeFpsMode}
          onChangeCameraMode={handleChangeCameraMode}
          onToggleAeLook={handleToggleAeLook}
          onOpenTuning={() => {
            setPaused(false);
            engineRef.current?.setPaused(false);
            setTuningOpen(true);
          }}
          onOpenSettings={() => setSettingsOpen(true)}
          onOpenHudEditor={() => handleEnterHudEditMode(true)}
          onResume={() => {
            setPaused(false);
            engineRef.current?.setPaused(false);
          }}
          onRestart={handleInstantRestart}
          onQuit={handleReturnToGarage}
        />
      )}

      {screen === 'race' && raceResult && outroRevealReady && (
        <PostRaceModal
          result={raceResult}
          profile={profile}
          carConfig={activeRaceParams?.playerConfig ?? garageConfigs[profile.selectedCarId]}
          isNewGhostRecord={isNewGhostRecord}
          ghostCopied={ghostCopied}
          onExportGhost={telemetry?.hasBestGhost ? () => void handleExportCurrentGhost() : undefined}
          onRaceAgain={handleInstantRestart}
          onReturnGarage={handleReturnToGarage}
        />
      )}

      {settingsOpen && (
        <SettingsModal
          graphicsQuality={driverSettings.graphicsQuality}
          fpsMode={driverSettings.fpsMode}
          cameraMode={driverSettings.cameraMode}
          touchControlsMode={driverSettings.touchControlsMode}
          touchControls={driverSettings.touchControls}
          difficultyMode={driverSettings.difficultyMode}
          handlingMode={driverSettings.handlingMode}
          assists={driverSettings.assists}
          controlBindings={driverSettings.controlBindings}
          showGhost={driverSettings.showGhost}
          skipCountdownOnRestart={driverSettings.skipCountdownOnRestart}
          weatherMode={driverSettings.weatherMode}
          dynamicDayNight={driverSettings.dynamicDayNight}
          policeEnabled={driverSettings.policeEnabled}
          aeLookEnabled={aeLookEnabled}
          audioSettings={driverSettings.audio}
          gamepadConnected={gamepadState.connected}
          gamepadId={gamepadState.id}
          customizedHudCount={Object.keys(driverSettings.hudLayout ?? {}).length}
          onOpenHudEditor={() => handleEnterHudEditMode(screen === 'race' && paused)}
          onResetHudLayout={handleResetHudLayout}
          onChangeGraphicsQuality={handleChangeGraphicsQuality}
          onChangeFpsMode={handleChangeFpsMode}
          onChangeCameraMode={handleChangeCameraMode}
          onChangeTouchControlsMode={handleChangeTouchControlsMode}
          onUpdateTouchControls={handleUpdateTouchControls}
          onResetTouchControls={handleResetTouchControls}
          onChangeDifficultyMode={handleChangeDifficultyMode}
          onSelectHandlingMode={handleSelectHandlingMode}
          onToggleAssist={handleToggleAssist}
          onUpdateBinding={handleUpdateBinding}
          onResetBindings={handleResetBindings}
          onToggleShowGhost={handleToggleShowGhost}
          onToggleSkipCountdown={handleToggleSkipCountdown}
          onChangeWeatherMode={handleChangeWeatherMode}
          onToggleDynamicDayNight={handleToggleDynamicDayNight}
          onTogglePoliceEnabled={handleTogglePoliceEnabled}
          onToggleAeLook={handleToggleAeLook}
          onUpdateAudioSettings={handleUpdateAudioSettings}
          onResetAudioSettings={handleResetAudioSettings}
          onCapturingChange={(capturing) => {
            isCapturingKeyRef.current = capturing;
          }}
          onClose={() => setSettingsOpen(false)}
        />
      )}

      {hudEditOpen && screen === 'menu' && (
        <HudLayoutEditorModal
          hudLayout={driverSettings.hudLayout}
          touchControls={driverSettings.touchControls}
          touchControlsMode={driverSettings.touchControlsMode}
          onUpdateElement={handleUpdateHudElement}
          onResetElement={handleResetHudElement}
          onResetAll={handleResetHudLayout}
          onChangeTouchControlsMode={handleChangeTouchControlsMode}
          onClose={handleExitHudEditMode}
        />
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <GameRoot />
    </ErrorBoundary>
  );
}
