import { TrackId } from '../types/game';
import { clampAudioValue, stepMusicLookaheadWindow } from './audioSafety';
import { soundEngine } from './soundEngine';

export interface EaTraxEntry {
  id: string;
  title: string;
  artist: string;
  genre: string;
  kind: 'synth' | 'stream';
  url?: string;
  bpm: number;
  bassPattern?: number[];
  leadPattern?: number[];
}

// 100% Pure Adrenaline Nightdrive & Drift Phonk Soundtrack (Zero NEFFEX)
export const EA_TRAX_PLAYLIST: EaTraxEntry[] = [
  {
    id: 'pk_nightdrive',
    title: 'Nightdrive Phonk Mix',
    artist: 'LXST CXNTURY Style',
    genre: 'Nightdrive Phonk',
    kind: 'synth',
    bpm: 146,
    bassPattern: [36, 0, 36, 48, 36, 0, 39, 41, 36, 0, 36, 48, 43, 41, 39, 34],
    leadPattern: [72, 0, 75, 72, 79, 0, 77, 75, 72, 0, 82, 79, 77, 75, 72, 70],
  },
  {
    id: 'pk_waveloom_1',
    title: 'Waveloom Drift I',
    artist: 'Waveloom',
    genre: 'Nightdrive Drift Phonk',
    kind: 'synth',
    bpm: 150,
    bassPattern: [36, 36, 48, 36, 39, 36, 43, 41, 36, 36, 48, 36, 46, 43, 41, 39],
    leadPattern: [72, 0, 75, 79, 75, 0, 77, 75, 72, 0, 82, 79, 77, 75, 74, 70],
  },
  {
    id: 'pk_waveloom_2',
    title: 'Waveloom Drift II',
    artist: 'Waveloom',
    genre: 'Dark Nightdrive Drift',
    kind: 'synth',
    bpm: 154,
    bassPattern: [34, 0, 34, 46, 34, 0, 39, 41, 34, 0, 34, 46, 44, 41, 39, 37],
    leadPattern: [58, 62, 65, 58, 67, 0, 65, 62, 58, 62, 70, 67, 65, 62, 60, 57],
  },
  {
    id: 'pk_waveloom_3',
    title: 'Waveloom Drift III',
    artist: 'Waveloom',
    genre: 'Sub-Tunnel Nightdrive',
    kind: 'synth',
    bpm: 158,
    bassPattern: [36, 0, 36, 39, 41, 0, 43, 46, 36, 0, 36, 39, 43, 41, 39, 34],
    leadPattern: [60, 0, 67, 63, 60, 0, 70, 67, 63, 0, 72, 70, 67, 65, 63, 60],
  },
  {
    id: 'pk_soundore',
    title: 'Midnight Tunnel Overdrive',
    artist: 'Soundore',
    genre: 'Dark Nightdrive Wave',
    kind: 'synth',
    bpm: 152,
    bassPattern: [36, 0, 36, 39, 36, 0, 41, 43, 36, 0, 36, 46, 43, 41, 39, 0],
    leadPattern: [60, 63, 60, 67, 60, 63, 65, 63, 60, 70, 67, 63, 65, 63, 60, 58],
  },
  {
    id: 'sy_nightdrive_drift',
    title: 'Midnight Rain Nightdrive',
    artist: 'Nightdrive Division',
    genre: 'Atmospheric Nightdrive Wave',
    kind: 'synth',
    bpm: 146,
    bassPattern: [38, 38, 0, 50, 38, 0, 41, 43, 38, 38, 0, 50, 45, 43, 41, 36],
    leadPattern: [62, 0, 65, 62, 69, 0, 67, 65, 62, 0, 72, 69, 67, 65, 62, 60],
  },
  {
    id: 'sy_highway_cowbell',
    title: 'Highway 99 Nightdrive',
    artist: 'CXNTURY Shift',
    genre: 'Adrenaline Nightdrive',
    kind: 'synth',
    bpm: 154,
    bassPattern: [36, 36, 48, 36, 39, 39, 51, 39, 41, 41, 53, 41, 43, 43, 46, 43],
    leadPattern: [60, 63, 60, 67, 63, 67, 70, 67, 60, 63, 72, 70, 67, 65, 63, 60],
  },
  {
    id: 'sy_canyon_fury',
    title: 'Canyon Redline Drift Phonk',
    artist: 'Redline Phonk',
    genre: 'Aggressive Nightdrive Bass',
    kind: 'synth',
    bpm: 152,
    bassPattern: [35, 0, 35, 47, 35, 38, 40, 42, 35, 0, 35, 47, 45, 42, 40, 38],
    leadPattern: [59, 62, 66, 59, 71, 69, 66, 62, 59, 62, 74, 71, 69, 66, 64, 62],
  },
  {
    id: 'sy_fog_wave_phonk',
    title: 'Ghostline Wave Phonk',
    artist: 'Ghostline Phonk',
    genre: 'Nightdrive Wave',
    kind: 'synth',
    bpm: 148,
    bassPattern: [36, 0, 48, 36, 39, 0, 51, 39, 43, 0, 55, 43, 41, 39, 36, 34],
    leadPattern: [60, 0, 63, 67, 72, 0, 70, 67, 63, 0, 72, 70, 67, 65, 63, 60],
  },
  {
    id: 'sy_summit_devil',
    title: "Devil's Spine Nightdrive",
    artist: 'Apex Nightdrive',
    genre: 'Heavy Tunnel Nightdrive',
    kind: 'synth',
    bpm: 158,
    bassPattern: [33, 33, 45, 33, 36, 36, 48, 36, 38, 38, 50, 38, 40, 43, 45, 40],
    leadPattern: [57, 60, 57, 64, 69, 0, 67, 64, 57, 60, 72, 69, 67, 64, 62, 60],
  },
  {
    id: 'sy_subway_nightdrive',
    title: 'Subway Tunnel Nightdrive',
    artist: 'LXST Sector',
    genre: 'Dark Nightdrive Wave',
    kind: 'synth',
    bpm: 144,
    bassPattern: [34, 0, 46, 34, 37, 0, 49, 37, 39, 0, 51, 39, 41, 39, 37, 34],
    leadPattern: [58, 0, 61, 65, 70, 0, 68, 65, 61, 0, 70, 68, 65, 63, 61, 58],
  },
  {
    id: 'sy_apex_midnight',
    title: 'Apex Midnight Nightdrive',
    artist: 'Rockport Underground',
    genre: 'Adrenaline Nightdrive',
    kind: 'synth',
    bpm: 156,
    bassPattern: [36, 36, 0, 48, 39, 39, 0, 51, 41, 41, 53, 41, 43, 46, 48, 43],
    leadPattern: [60, 63, 67, 60, 72, 70, 67, 63, 60, 63, 75, 72, 70, 67, 65, 63],
  },
];

const TRACK_TO_INDEX: Record<TrackId, number> = {
  rockport_loop: 0,       // Nightdrive Phonk Mix
  rosewood_park: 5,       // Midnight Rain Nightdrive
  hwy99_speedway: 6,      // Highway 99 Nightdrive
  camden_coast: 0,        // Nightdrive Phonk Mix
  rosewood_canyon: 7,     // Canyon Redline Drift Phonk
  heritage_forest: 8,     // Ghostline Wave Phonk
  gray_point_bay: 4,      // Midnight Tunnel Overdrive
  silverton_pass: 2,      // Waveloom Drift II
  downtown_labyrinth: 1,  // Waveloom Drift I
  blackridge_summit: 3,   // Waveloom Drift III
};

function makeDistortionCurve(amount = 48): Float32Array<ArrayBuffer> {
  const n = 512;
  const curve = new Float32Array(new ArrayBuffer(n * 4));
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    curve[i] = ((3 + amount) * x * 20 * (Math.PI / 180)) / (Math.PI + amount * Math.abs(x));
  }
  return curve;
}

class MusicEngine {
  private audioEl: HTMLAudioElement | null = null;
  private currentIdx = 0;
  private running = false;
  private mode: 'race' | 'menu' | 'stopped' = 'stopped';
  private paused = false;
  private musicMuted = false;
  private musicVolume = 0.85;
  private pursuitActive = false;
  private heatLevel = 1;
  private listeners = new Set<(label: string) => void>();
  private autoplayRetryArmed = false;

  // Multi-layered Phonk / Electronic-Rock Web Audio DSP Synth Engine
  private synthActive = false;
  private synthTimer: number | null = null;
  private synthStep = 0;
  private synthNextTime = 0;
  private noiseBuf: AudioBuffer | null = null;
  private driveShaper: WaveShaperNode | null = null;
  private masterBus: DynamicsCompressorNode | null = null;
  private streamStallTimer: number | null = null;

  public subscribe(cb: (label: string) => void): () => void {
    this.listeners.add(cb);
    return () => {
      this.listeners.delete(cb);
    };
  }

  private notify() {
    const label = this.getCurrentTrackLabel();
    this.listeners.forEach((cb) => cb(label));
  }

  public getTrackTitle(trackId: TrackId): string {
    const idx = TRACK_TO_INDEX[trackId] ?? 0;
    const entry = EA_TRAX_PLAYLIST[idx];
    return `${entry.title} · ${entry.artist}`;
  }

  public getCurrentTrackLabel(): string {
    const entry = EA_TRAX_PLAYLIST[this.currentIdx] ?? EA_TRAX_PLAYLIST[0];
    return `${entry.title} · ${entry.artist}`;
  }

  public getCurrentIndex(): number {
    return this.currentIdx;
  }

  public isMusicMuted(): boolean {
    return this.musicMuted;
  }

  public getMusicVolume(): number {
    return this.musicVolume;
  }

  public setMusicVolume(volume: number) {
    this.musicVolume = clampAudioValue(volume, 0.85, 0, 1);
    this.syncPlaybackVolume();
  }

  public setMusicMuted(muted: boolean) {
    this.musicMuted = muted;
    this.syncPlaybackVolume();
    if (!muted && this.musicVolume > 0.005 && this.running && !this.paused && !soundEngine.isMuted()) {
      const entry = EA_TRAX_PLAYLIST[this.currentIdx];
      if (entry?.kind === 'stream' && this.audioEl && this.audioEl.paused && !this.synthActive) {
        void this.audioEl.play().catch(() => this.activateSynthLoop());
      } else if (entry?.kind === 'synth' && !this.synthActive) {
        this.activateSynthLoop();
      }
    }
  }

  public startMenuMusic() {
    if (this.mode === 'menu' && this.running) return;
    this.mode = 'menu';
    this.running = true;
    this.paused = false;
    this.pursuitActive = false;
    // Play a real Drift Phonk track in the Safe House garage (user can skip any time)
    if (this.currentIdx < 0 || this.currentIdx >= EA_TRAX_PLAYLIST.length) {
      this.currentIdx = 0;
    }
    this.playIndex(this.currentIdx);
  }

  public startTrack(trackId: TrackId) {
    this.mode = 'race';
    this.currentIdx = TRACK_TO_INDEX[trackId] ?? 0;
    this.running = true;
    this.paused = false;
    this.playIndex(this.currentIdx);
  }

  public selectTrack(index: number): string {
    this.currentIdx = ((index % EA_TRAX_PLAYLIST.length) + EA_TRAX_PLAYLIST.length) % EA_TRAX_PLAYLIST.length;
    this.mode = this.mode === 'stopped' ? 'menu' : this.mode;
    this.running = true;
    this.paused = false;
    this.playIndex(this.currentIdx);
    return this.getCurrentTrackLabel();
  }

  public nextTrack(): string {
    this.currentIdx = (this.currentIdx + 1) % EA_TRAX_PLAYLIST.length;
    if (this.running) {
      this.playIndex(this.currentIdx);
    } else {
      this.notify();
    }
    return this.getCurrentTrackLabel();
  }

  public prevTrack(): string {
    this.currentIdx = (this.currentIdx - 1 + EA_TRAX_PLAYLIST.length) % EA_TRAX_PLAYLIST.length;
    if (this.running) {
      this.playIndex(this.currentIdx);
    } else {
      this.notify();
    }
    return this.getCurrentTrackLabel();
  }

  public setPursuitIntensity(active: boolean, heatLevel: number) {
    this.pursuitActive = active;
    this.heatLevel = heatLevel;
    this.syncPlaybackVolume();
  }

  public setPaused(paused: boolean) {
    this.paused = paused;
    this.syncPlaybackVolume();
    if (!paused && this.running && !this.musicMuted && !soundEngine.isMuted()) {
      const entry = EA_TRAX_PLAYLIST[this.currentIdx];
      if (entry?.kind === 'stream' && this.audioEl && this.audioEl.paused && !this.synthActive) {
        void this.audioEl.play().catch(() => {
          // ignore autoplay restriction
        });
      }
    }
  }

  public stop() {
    this.running = false;
    this.mode = 'stopped';
    this.paused = false;
    this.pursuitActive = false;
    this.clearStreamStallTimer();
    this.stopSynthLoop();
    if (this.audioEl) {
      this.audioEl.pause();
      this.audioEl.currentTime = 0;
    }
  }

  private armAutoplayRetry() {
    if (this.autoplayRetryArmed || typeof window === 'undefined') return;
    this.autoplayRetryArmed = true;
    const resumeAudio = () => {
      this.autoplayRetryArmed = false;
      window.removeEventListener('pointerdown', resumeAudio);
      window.removeEventListener('keydown', resumeAudio);
      if (!this.running || this.paused || this.musicMuted || soundEngine.isMuted()) return;
      soundEngine.init();
      const entry = EA_TRAX_PLAYLIST[this.currentIdx];
      if (entry?.kind === 'stream' && this.audioEl) {
        this.audioEl
          .play()
          .then(() => {
            this.stopSynthLoop();
          })
          .catch(() => {
            if (this.running && !this.synthActive) this.activateSynthLoop();
          });
      } else if (!this.synthActive) {
        this.activateSynthLoop();
      }
    };
    window.addEventListener('pointerdown', resumeAudio, { once: true });
    window.addEventListener('keydown', resumeAudio, { once: true });
  }

  private clearStreamStallTimer() {
    if (this.streamStallTimer !== null) {
      window.clearTimeout(this.streamStallTimer);
      this.streamStallTimer = null;
    }
  }

  private armStreamStallFallback() {
    if (this.streamStallTimer !== null || !this.running || this.paused) return;
    this.streamStallTimer = window.setTimeout(() => {
      this.streamStallTimer = null;
      if (this.running && !this.paused && !this.synthActive) {
        const entry = EA_TRAX_PLAYLIST[this.currentIdx];
        if (entry?.kind === 'stream' && this.audioEl && (this.audioEl.readyState < 3 || this.audioEl.paused)) {
          this.activateSynthLoop();
        }
      }
    }, 2600);
  }

  private ensureAudioElement(): HTMLAudioElement {
    if (!this.audioEl) {
      const el = new Audio();
      el.preload = 'auto';
      el.addEventListener('ended', () => {
        this.clearStreamStallTimer();
        if (this.running) {
          this.nextTrack();
        }
      });
      el.addEventListener('playing', () => {
        this.clearStreamStallTimer();
        // Real MP3 started cleanly — turn off fallback synth if it was running
        if (this.synthActive && EA_TRAX_PLAYLIST[this.currentIdx]?.kind === 'stream') {
          this.stopSynthLoop();
        }
      });
      el.addEventListener('waiting', () => {
        this.armStreamStallFallback();
      });
      el.addEventListener('stalled', () => {
        this.armStreamStallFallback();
      });
      el.addEventListener('error', () => {
        this.clearStreamStallTimer();
        if (this.running) {
          this.activateSynthLoop();
        }
      });
      this.audioEl = el;
    }
    return this.audioEl;
  }

  private syncPlaybackVolume() {
    const globallyMuted = this.musicMuted || soundEngine.isMuted() || this.musicVolume <= 0.005;
    if (this.audioEl) {
      if (globallyMuted) {
        this.audioEl.muted = true;
      } else {
        this.audioEl.muted = false;
        const baseVol = this.paused
          ? 0.14
          : this.mode === 'menu'
            ? 0.42
            : this.pursuitActive
              ? Math.min(0.62, 0.48 + this.heatLevel * 0.024)
              : 0.52;
        this.audioEl.volume = clampAudioValue(
          baseVol * this.musicVolume * soundEngine.getMasterVolumeScale(),
          0.4,
          0,
          0.95,
        );
      }
    }
    const ctx = soundEngine.getAudioContext();
    const dest = soundEngine.getMusicDestination() as GainNode | null;
    if (ctx && dest) {
      const baseGain = globallyMuted
        ? 0
        : this.paused
          ? 0.12
          : this.mode === 'menu'
            ? 0.40
            : this.pursuitActive
              ? Math.min(0.62, 0.50 + this.heatLevel * 0.022)
              : 0.54;
      const scaledGain = baseGain * this.musicVolume;
      dest.gain.setTargetAtTime(clampAudioValue(scaledGain, 0, 0, 0.72), ctx.currentTime, 0.06);
    }
  }

  private playIndex(idx: number) {
    this.stopSynthLoop();
    const entry = EA_TRAX_PLAYLIST[idx] ?? EA_TRAX_PLAYLIST[0];
    this.notify();

    if (entry.kind === 'synth' || !entry.url) {
      if (this.audioEl) {
        this.audioEl.pause();
      }
      this.syncPlaybackVolume();
      this.activateSynthLoop();
      return;
    }

    const el = this.ensureAudioElement();
    if (el.src !== entry.url) {
      el.src = entry.url;
    }
    el.currentTime = 0;
    this.syncPlaybackVolume();
    el.play().catch(() => {
      this.armAutoplayRetry();
      if (this.running) {
        this.activateSynthLoop();
      }
    });
  }

  private ensureNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuf && this.noiseBuf.sampleRate === ctx.sampleRate) {
      return this.noiseBuf;
    }
    const len = Math.floor(ctx.sampleRate * 0.45);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      ch[i] = Math.random() * 2 - 1;
    }
    this.noiseBuf = buf;
    return buf;
  }

  private ensureSynthBus(ctx: AudioContext, dest: AudioNode): AudioNode {
    if (!this.masterBus || this.masterBus.context !== ctx) {
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -16;
      comp.knee.value = 12;
      comp.ratio.value = 5.0;
      comp.attack.value = 0.004;
      comp.release.value = 0.14;
      comp.connect(dest);
      this.masterBus = comp;
    }
    if (!this.driveShaper || this.driveShaper.context !== ctx) {
      const shaper = ctx.createWaveShaper();
      shaper.curve = makeDistortionCurve(48);
      shaper.oversample = 'none';
      shaper.connect(this.masterBus);
      this.driveShaper = shaper;
    }
    return this.masterBus;
  }

  private activateSynthLoop() {
    if (this.synthActive) return;
    this.synthActive = true;
    const ctx = soundEngine.getAudioContext();
    const dest = soundEngine.getMusicDestination();
    if (!ctx || !dest) return;
    this.ensureSynthBus(ctx, dest);
    this.syncPlaybackVolume();
    this.synthStep = 0;
    this.synthNextTime = ctx.currentTime + 0.04;
    if (this.synthTimer === null) {
      this.synthTimer = window.setInterval(() => this.scheduleSynthStep(), 40);
    }
  }

  private stopSynthLoop() {
    this.synthActive = false;
    if (this.synthTimer !== null) {
      window.clearInterval(this.synthTimer);
      this.synthTimer = null;
    }
  }

  private cleanupSynthNodes(endSource: AudioScheduledSourceNode, nodes: AudioNode[], lifetimeMs: number) {
    let done = false;
    const disconnectAll = () => {
      if (done) return;
      done = true;
      for (let i = 0; i < nodes.length; i++) {
        try {
          nodes[i].disconnect();
        } catch {
          // ignore
        }
      }
    };
    endSource.onended = disconnectAll;
    window.setTimeout(disconnectAll, lifetimeMs + 90);
  }

  private scheduleSynthStep() {
    if (
      !this.running ||
      !this.synthActive ||
      this.paused ||
      this.musicMuted ||
      this.musicVolume <= 0.005 ||
      soundEngine.isMuted() ||
      soundEngine.getMasterVolumeScale() <= 0.005
    )
      return;
    const ctx = soundEngine.getAudioContext();
    const dest = soundEngine.getMusicDestination();
    if (!ctx || !dest || ctx.state !== 'running') return;

    const bus = this.ensureSynthBus(ctx, dest);
    const drive = this.driveShaper ?? bus;

    const isMenuGroove = this.mode === 'menu';
    const entry = EA_TRAX_PLAYLIST[this.currentIdx] ?? EA_TRAX_PLAYLIST[0];
    const bpm = isMenuGroove ? Math.max(138, entry.bpm - 6) : entry.bpm + (this.pursuitActive ? this.heatLevel * 2.5 : 0);
    const stepDur = 60 / bpm / 4;
    const { startTime, maxSteps } = stepMusicLookaheadWindow(this.synthNextTime, ctx.currentTime, stepDur, 3);
    this.synthNextTime = startTime;

    const noiseBuf = this.ensureNoiseBuffer(ctx);
    const bassSeq = entry.bassPattern ?? [36, 0, 36, 39, 36, 0, 41, 43, 36, 0, 36, 46, 43, 41, 39, 0];
    const leadSeq = entry.leadPattern ?? [72, 0, 75, 72, 79, 0, 77, 75, 72, 0, 82, 79, 77, 75, 72, 70];

    let stepsScheduled = 0;
    while (this.synthNextTime < ctx.currentTime + 0.14 && stepsScheduled < maxSteps) {
      stepsScheduled++;
      const s = this.synthStep % 16;
      const bar = Math.floor(this.synthStep / 16) % 4;
      const t = this.synthNextTime;

      // 1. Slamming Saturated 808 Sub Kick (Phonk sidechain anchor)
      const kickHit = s === 0 || s === 3 || s === 6 || s === 10 || s === 13 || (this.pursuitActive && s === 15);
      if (kickHit) {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(164, t);
        osc.frequency.exponentialRampToValueAtTime(38, t + 0.115);
        g.gain.setValueAtTime(isMenuGroove ? 0.34 : 0.45, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
        osc.connect(g);
        g.connect(drive);
        osc.start(t);
        osc.stop(t + 0.23);
        this.cleanupSynthNodes(osc, [osc, g], 290);
      }

      // 2. Razor-Sharp Memphis Snare + Layered Clap Snap
      const snareHit = s === 4 || s === 12 || (!isMenuGroove && bar === 3 && (s === 14 || s === 15));
      if (snareHit) {
        const ghost = s >= 14 ? 0.62 : 1.0;
        const src = ctx.createBufferSource();
        src.buffer = noiseBuf;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = 2350;
        bp.Q.value = 0.85;
        const ng = ctx.createGain();
        ng.gain.setValueAtTime((isMenuGroove ? 0.18 : 0.30) * ghost, t);
        ng.gain.exponentialRampToValueAtTime(0.001, t + 0.145);
        src.connect(bp);
        bp.connect(ng);
        ng.connect(bus);
        src.start(t);
        src.stop(t + 0.155);
        this.cleanupSynthNodes(src, [src, bp, ng], 225);

        const body = ctx.createOscillator();
        body.type = 'triangle';
        body.frequency.setValueAtTime(248, t);
        body.frequency.exponentialRampToValueAtTime(114, t + 0.075);
        const bg = ctx.createGain();
        bg.gain.setValueAtTime(0.20 * ghost, t);
        bg.gain.exponentialRampToValueAtTime(0.001, t + 0.095);
        body.connect(bg);
        bg.connect(bus);
        body.start(t);
        body.stop(t + 0.1);
        this.cleanupSynthNodes(body, [body, bg], 195);
      }

      // 3. Dark Analog Hats (Crisp low-fatigue rhythmic pulse)
      const isRoll = bar === 3 && (s === 11 || s === 13 || s === 14 || s === 15);
      const hatRepeats = isRoll ? 2 : 1;
      for (let r = 0; r < hatRepeats; r++) {
        const ht = t + r * (stepDur * 0.5);
        const openHat = s === 2 || s === 10;
        const accent = s % 2 === 0 ? 1.0 : 0.65;
        const src = ctx.createBufferSource();
        src.buffer = noiseBuf;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = 5100;
        bp.Q.value = 1.4;
        const hg = ctx.createGain();
        hg.gain.setValueAtTime((isMenuGroove ? 0.030 : 0.048) * accent, ht);
        hg.gain.exponentialRampToValueAtTime(0.001, ht + (openHat ? 0.08 : 0.032));
        src.connect(bp);
        bp.connect(hg);
        hg.connect(bus);
        src.start(ht);
        src.stop(ht + 0.09);
        this.cleanupSynthNodes(src, [src, bp, hg], 185);
      }

      // 4. Stereo Detuned Nightdrive Reese + Saturated 808 Sub Glide (pumps away from kick)
      const baseRoot = bassSeq[s];
      if (baseRoot > 0) {
        const transpose = bar === 3 && s >= 8 ? 3 : bar === 2 && s >= 12 ? -2 : 0;
        const freq = 440 * Math.pow(2, (baseRoot + transpose - 69) / 12);
        const osc = ctx.createOscillator();
        const oscDetune = ctx.createOscillator();
        const sub = ctx.createOscillator();
        const lp = ctx.createBiquadFilter();
        const g = ctx.createGain();
        osc.type = 'sawtooth';
        oscDetune.type = 'sawtooth';
        sub.type = 'sine';
        osc.frequency.setValueAtTime(freq * 0.994, t);
        osc.frequency.linearRampToValueAtTime(freq, t + 0.025);
        oscDetune.frequency.setValueAtTime(freq * 1.01, t);
        oscDetune.frequency.linearRampToValueAtTime(freq * 1.007, t + 0.025);
        sub.frequency.setValueAtTime(freq * 0.5, t);
        lp.type = 'lowpass';
        const cutoff = isMenuGroove ? 860 : this.pursuitActive ? 1420 + this.heatLevel * 135 : 1180;
        lp.frequency.setValueAtTime(cutoff * 1.65, t);
        lp.frequency.exponentialRampToValueAtTime(cutoff * 0.42, t + stepDur * 1.55);
        lp.Q.value = 2.8;
        const attackDelay = kickHit ? 0.024 : 0.006;
        g.gain.setValueAtTime(0.002, t);
        g.gain.linearRampToValueAtTime(isMenuGroove ? 0.21 : 0.30, t + attackDelay);
        g.gain.exponentialRampToValueAtTime(0.001, t + stepDur * 1.6);
        osc.connect(lp);
        oscDetune.connect(lp);
        lp.connect(g);
        g.connect(drive);
        sub.connect(g);
        osc.start(t);
        oscDetune.start(t);
        sub.start(t);
        osc.stop(t + stepDur * 1.65);
        oscDetune.stop(t + stepDur * 1.65);
        sub.stop(t + stepDur * 1.65);
        this.cleanupSynthNodes(osc, [osc, oscDetune, sub, lp, g], Math.ceil(stepDur * 1650) + 120);
      }

      // 5. Nocturnal Nightdrive Wide Supersaw Pad (atmospheric midnight highway wave)
      if (s === 0 || s === 8) {
        const rootMidi = (bassSeq[0] > 0 ? bassSeq[0] : 36) + 24 + (bar === 3 ? 3 : bar === 2 ? -2 : 0);
        const chordIntervals = [0, 3, 7, 10];
        chordIntervals.forEach((iv) => {
          const cf = 440 * Math.pow(2, (rootMidi + iv - 69) / 12);
          const padOsc = ctx.createOscillator();
          const padFilter = ctx.createBiquadFilter();
          const padGain = ctx.createGain();
          padOsc.type = 'sawtooth';
          padOsc.frequency.setValueAtTime(cf, t);
          padFilter.type = 'lowpass';
          padFilter.frequency.setValueAtTime(isMenuGroove ? 920 : 1280, t);
          padFilter.frequency.exponentialRampToValueAtTime(340, t + stepDur * 6.5);
          padFilter.Q.value = 1.0;
          padGain.gain.setValueAtTime(0.001, t);
          padGain.gain.linearRampToValueAtTime(isMenuGroove ? 0.032 : 0.044, t + 0.04);
          padGain.gain.exponentialRampToValueAtTime(0.001, t + stepDur * 7.2);
          padOsc.connect(padFilter);
          padFilter.connect(padGain);
          padGain.connect(bus);
          padOsc.start(t);
          padOsc.stop(t + stepDur * 7.5);
          this.cleanupSynthNodes(padOsc, [padOsc, padFilter, padGain], Math.ceil(stepDur * 7500) + 120);
        });
      }

      // 6. Warm Mid-Register Nightdrive Rolling Arp Pulse (zero shrill high-octave treble)
      if (s % 2 === 0) {
        const arpOffset = [0, 7, 12, 15][(s / 2) % 4];
        const arpMidi = (bassSeq[0] > 0 ? bassSeq[0] : 36) + 12 + arpOffset + (bar === 3 ? 3 : 0);
        const arpFreq = 440 * Math.pow(2, (arpMidi - 69) / 12);
        const a1 = ctx.createOscillator();
        const a2 = ctx.createOscillator();
        const aFilter = ctx.createBiquadFilter();
        const ag = ctx.createGain();
        a1.type = 'sawtooth';
        a2.type = 'triangle';
        a1.frequency.setValueAtTime(arpFreq, t);
        a2.frequency.setValueAtTime(arpFreq * 1.005, t);
        aFilter.type = 'lowpass';
        aFilter.frequency.setValueAtTime(isMenuGroove ? 780 : 1120 + (this.pursuitActive ? this.heatLevel * 85 : 0), t);
        aFilter.frequency.exponentialRampToValueAtTime(340, t + stepDur * 1.85);
        aFilter.Q.value = 1.6;
        ag.gain.setValueAtTime(0.001, t);
        ag.gain.linearRampToValueAtTime(isMenuGroove ? 0.068 : 0.095, t + 0.015);
        ag.gain.exponentialRampToValueAtTime(0.001, t + stepDur * 1.88);
        a1.connect(aFilter);
        a2.connect(aFilter);
        aFilter.connect(ag);
        ag.connect(bus);
        a1.start(t);
        a2.start(t);
        a1.stop(t + stepDur * 1.9);
        a2.stop(t + stepDur * 1.9);
        this.cleanupSynthNodes(a1, [a1, a2, aFilter, ag], Math.ceil(stepDur * 1900) + 120);
      }

      // 7. Hypnotic Dark Nightdrive Analog Synth Lead (warm low-mid saw/triangle wave, zero cowbell pips)
      const leadMidi = leadSeq[s];
      if (leadMidi > 0 && s % 2 === 0) {
        const transposedMidi = (leadMidi > 64 ? leadMidi - 12 : leadMidi) + (bar === 3 && s >= 8 ? 3 : 0);
        const f1 = 440 * Math.pow(2, (transposedMidi - 69) / 12);
        const f2 = f1 * 1.005;
        const o1 = ctx.createOscillator();
        const o2 = ctx.createOscillator();
        const lp = ctx.createBiquadFilter();
        const lg = ctx.createGain();
        o1.type = 'sawtooth';
        o2.type = 'triangle';
        o1.frequency.setValueAtTime(f1, t);
        o2.frequency.setValueAtTime(f2, t);
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(
          isMenuGroove ? 780 : 1080 + (this.pursuitActive ? this.heatLevel * 95 : 0),
          t,
        );
        lp.frequency.exponentialRampToValueAtTime(320, t + stepDur * 2.1);
        lp.Q.value = 1.35;
        const amp = isMenuGroove ? 0.062 : this.pursuitActive ? 0.105 : 0.088;
        lg.gain.setValueAtTime(0.001, t);
        lg.gain.linearRampToValueAtTime(amp, t + 0.022);
        lg.gain.exponentialRampToValueAtTime(0.001, t + stepDur * 2.15);
        o1.connect(lp);
        o2.connect(lp);
        lp.connect(lg);
        lg.connect(drive);
        o1.start(t);
        o2.start(t);
        o1.stop(t + stepDur * 2.2);
        o2.stop(t + stepDur * 2.2);
        this.cleanupSynthNodes(o1, [o1, o2, lp, lg], Math.ceil(stepDur * 2250) + 120);
      }

      this.synthNextTime += stepDur;
      this.synthStep = (this.synthStep + 1) % 64;
    }
  }
}

export const musicEngine = new MusicEngine();
