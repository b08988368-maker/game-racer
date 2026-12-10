import { TrackId } from '../types/game';
import { clampAudioValue, stepMusicLookaheadWindow } from './audioSafety';
import { soundEngine } from './soundEngine';

export type GrooveFlavor = 'rock_breaks' | 'big_beat' | 'dnb_pursuit' | 'electro_dark';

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
  chordShifts?: number[];
  leadTone?: 'guitar_crunch' | 'acid_303' | 'neuro_lead' | 'brass_stab';
  grooveFlavor?: GrooveFlavor;
}

export const EA_TRAX_PLAYLIST: EaTraxEntry[] = [
  {
    id: 'km_metalmania',
    title: 'Metalmania',
    artist: 'Kevin MacLeod',
    genre: 'Heavy Metal · Nightdrive',
    kind: 'stream',
    url: 'https://incompetech.com/music/royalty-free/mp3-royaltyfree/Metalmania.mp3',
    bpm: 156,
    bassPattern: [38, 38, 38, 39, 38, 38, 41, 39, 38, 38, 38, 43, 41, 39, 38, 37],
    leadPattern: [50, 50, 0, 51, 50, 0, 53, 51, 50, 50, 0, 55, 53, 51, 50, 49],
    chordShifts: [0, 1, 3, 1],
    leadTone: 'guitar_crunch',
    grooveFlavor: 'rock_breaks',
  },
  {
    id: 'km_noise_attack',
    title: 'Noise Attack',
    artist: 'Kevin MacLeod',
    genre: 'Industrial Metal · Nightdrive',
    kind: 'stream',
    url: 'https://incompetech.com/music/royalty-free/mp3-royaltyfree/Noise%20Attack.mp3',
    bpm: 158,
    bassPattern: [36, 36, 0, 37, 36, 36, 39, 37, 36, 36, 0, 41, 39, 37, 36, 34],
    leadPattern: [48, 48, 0, 49, 48, 0, 51, 49, 48, 48, 0, 53, 51, 49, 48, 46],
    chordShifts: [0, 1, -2, 1],
    leadTone: 'guitar_crunch',
    grooveFlavor: 'electro_dark',
  },
  {
    id: 'km_severe_tire',
    title: 'Severe Tire Damage',
    artist: 'Kevin MacLeod',
    genre: 'Hard Rock · Nightdrive',
    kind: 'stream',
    url: 'https://incompetech.com/music/royalty-free/mp3-royaltyfree/Severe%20Tire%20Damage.mp3',
    bpm: 152,
    bassPattern: [38, 38, 0, 38, 41, 38, 43, 39, 38, 38, 0, 45, 43, 41, 39, 38],
    leadPattern: [50, 50, 0, 50, 53, 0, 55, 51, 50, 0, 57, 55, 53, 51, 50, 49],
    chordShifts: [0, 0, 3, 1],
    leadTone: 'guitar_crunch',
    grooveFlavor: 'rock_breaks',
  },
  {
    id: 'km_blown_away',
    title: 'Blown Away',
    artist: 'Kevin MacLeod',
    genre: 'Hard Electronic · Drift',
    kind: 'stream',
    url: 'https://incompetech.com/music/royalty-free/mp3-royaltyfree/Blown%20Away.mp3',
    bpm: 170,
    bassPattern: [36, 0, 36, 37, 36, 39, 36, 41, 36, 0, 36, 43, 41, 39, 37, 36],
    leadPattern: [48, 49, 48, 51, 48, 55, 51, 49, 48, 55, 53, 51, 49, 48, 46, 48],
    chordShifts: [0, 3, 1, -2],
    leadTone: 'neuro_lead',
    grooveFlavor: 'dnb_pursuit',
  },
  {
    id: 'km_volatile',
    title: 'Volatile Reaction',
    artist: 'Kevin MacLeod',
    genre: 'Industrial Electro · Nightdrive',
    kind: 'stream',
    url: 'https://incompetech.com/music/royalty-free/mp3-royaltyfree/Volatile%20Reaction.mp3',
    bpm: 150,
    bassPattern: [36, 0, 36, 48, 36, 37, 39, 41, 36, 0, 36, 48, 43, 41, 39, 37],
    leadPattern: [48, 0, 51, 48, 55, 0, 53, 49, 48, 0, 58, 55, 53, 51, 49, 48],
    chordShifts: [0, 1, 3, -2],
    leadTone: 'acid_303',
    grooveFlavor: 'big_beat',
  },
  {
    id: 'km_harmful_fatal',
    title: 'Harmful or Fatal',
    artist: 'Kevin MacLeod',
    genre: 'Dark Industrial · Nightdrive',
    kind: 'stream',
    url: 'https://incompetech.com/music/royalty-free/mp3-royaltyfree/Harmful%20or%20Fatal.mp3',
    bpm: 154,
    bassPattern: [35, 35, 36, 35, 38, 35, 41, 36, 35, 35, 36, 42, 41, 38, 36, 35],
    leadPattern: [47, 48, 47, 50, 47, 53, 50, 48, 47, 54, 53, 50, 48, 47, 45, 47],
    chordShifts: [0, 1, 5, 1],
    leadTone: 'guitar_crunch',
    grooveFlavor: 'electro_dark',
  },
  {
    id: 'km_chase_pulse',
    title: 'Chase Pulse Faster',
    artist: 'Kevin MacLeod',
    genre: 'Pursuit Breaks · Nightdrive',
    kind: 'stream',
    url: 'https://incompetech.com/music/royalty-free/mp3-royaltyfree/Chase%20Pulse%20Faster.mp3',
    bpm: 164,
    bassPattern: [36, 0, 36, 37, 39, 0, 41, 37, 36, 0, 43, 39, 41, 39, 37, 36],
    leadPattern: [48, 0, 51, 49, 55, 53, 51, 49, 48, 0, 58, 55, 53, 51, 49, 48],
    chordShifts: [0, 3, 5, 1],
    leadTone: 'neuro_lead',
    grooveFlavor: 'dnb_pursuit',
  },
  {
    id: 'km_killers',
    title: 'Killers',
    artist: 'Kevin MacLeod',
    genre: 'Techno Metal · Nightdrive',
    kind: 'stream',
    url: 'https://incompetech.com/music/royalty-free/mp3-royaltyfree/Killers.mp3',
    bpm: 154,
    bassPattern: [33, 33, 45, 34, 36, 36, 48, 34, 38, 38, 50, 36, 40, 43, 41, 34],
    leadPattern: [45, 46, 45, 52, 45, 48, 50, 46, 45, 55, 52, 48, 50, 48, 46, 45],
    chordShifts: [0, 1, 3, 5],
    leadTone: 'guitar_crunch',
    grooveFlavor: 'electro_dark',
  },
  {
    id: 'nfs_blacklist_riff',
    title: 'Blacklist Drop-D',
    artist: 'Rockport Sessions',
    genre: 'Nu-Metal Rock · Nightdrive',
    kind: 'synth',
    bpm: 154,
    bassPattern: [38, 38, 39, 38, 38, 39, 41, 39, 38, 38, 43, 38, 41, 39, 38, 37],
    leadPattern: [50, 50, 51, 50, 50, 51, 53, 51, 50, 50, 55, 50, 53, 51, 50, 49],
    chordShifts: [0, 1, 3, 1],
    leadTone: 'guitar_crunch',
    grooveFlavor: 'rock_breaks',
  },
  {
    id: 'nfs_heat5_pursuit',
    title: 'Most Wanted Heat 5',
    artist: 'Rockport Sessions',
    genre: 'Pursuit Neuro · Drift',
    kind: 'synth',
    bpm: 172,
    bassPattern: [36, 0, 36, 37, 39, 0, 41, 37, 36, 0, 43, 39, 41, 39, 37, 36],
    leadPattern: [48, 0, 51, 49, 55, 53, 51, 49, 48, 0, 58, 55, 53, 51, 49, 48],
    chordShifts: [0, 1, 3, 5],
    leadTone: 'neuro_lead',
    grooveFlavor: 'dnb_pursuit',
  },
  {
    id: 'nfs_redline_phonk',
    title: 'Apex Redline Phonk',
    artist: 'Rockport Sessions',
    genre: 'Aggressive Phonk · Drift',
    kind: 'synth',
    bpm: 158,
    bassPattern: [36, 36, 48, 37, 36, 36, 39, 37, 36, 36, 48, 43, 41, 39, 37, 36],
    leadPattern: [48, 0, 49, 51, 48, 0, 55, 51, 48, 0, 58, 55, 53, 51, 49, 48],
    chordShifts: [0, 1, -2, 1],
    leadTone: 'acid_303',
    grooveFlavor: 'big_beat',
  },
  {
    id: 'nfs_carbon_assault',
    title: 'Carbon Ridge Assault',
    artist: 'Rockport Sessions',
    genre: 'Industrial Metal · Nightdrive',
    kind: 'synth',
    bpm: 156,
    bassPattern: [35, 35, 36, 35, 38, 35, 41, 36, 35, 35, 36, 42, 41, 38, 36, 35],
    leadPattern: [47, 48, 47, 50, 47, 53, 50, 48, 47, 54, 53, 50, 48, 47, 45, 47],
    chordShifts: [0, 1, 3, 1],
    leadTone: 'guitar_crunch',
    grooveFlavor: 'electro_dark',
  },
];

const TRACK_TO_INDEX: Record<TrackId, number> = {
  rockport_loop: 0,
  rosewood_park: 1,
  hwy99_speedway: 8,
  camden_coast: 3,
  rosewood_canyon: 4,
  heritage_forest: 5,
  gray_point_bay: 6,
  silverton_pass: 9,
  downtown_labyrinth: 10,
  blackridge_summit: 7,
};

function makeDistortionCurve(amount = 44): Float32Array<ArrayBuffer> {
  const n = 512;
  const curve = new Float32Array(new ArrayBuffer(n * 4));
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    curve[i] = ((3 + amount) * x * 20 * (Math.PI / 180)) / (Math.PI + amount * Math.abs(x));
  }
  return curve;
}

function makeGuitarAmpCurve(drive = 18): Float32Array<ArrayBuffer> {
  const n = 512;
  const curve = new Float32Array(new ArrayBuffer(n * 4));
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    // Asymmetric tube overdrive for crunchy rock power chords
    curve[i] = Math.tanh(x * drive + 0.18 * x * x) * 0.78;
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

  // Multi-bus Web Audio NFS-inspired studio arrangement synth engine
  private synthActive = false;
  private synthTimer: number | null = null;
  private synthStep = 0;
  private synthNextTime = 0;
  private noiseBuf: AudioBuffer | null = null;
  private driveShaper: WaveShaperNode | null = null;
  private guitarShaper: WaveShaperNode | null = null;
  private guitarCab: BiquadFilterNode | null = null;
  private masterBus: DynamicsCompressorNode | null = null;
  private sidechainBus: GainNode | null = null;
  private delaySend: GainNode | null = null;
  private delayLeft: DelayNode | null = null;
  private delayRight: DelayNode | null = null;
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
            ? 0.48
            : this.pursuitActive
              ? Math.min(0.68, 0.54 + this.heatLevel * 0.025)
              : 0.58;
        this.audioEl.volume = clampAudioValue(
          baseVol * this.musicVolume * soundEngine.getMasterVolumeScale(),
          0.42,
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
          ? 0.14
          : this.mode === 'menu'
            ? 0.44
            : this.pursuitActive
              ? Math.min(0.66, 0.52 + this.heatLevel * 0.025)
              : 0.56;
      const scaledGain = baseGain * this.musicVolume;
      dest.gain.setTargetAtTime(clampAudioValue(scaledGain, 0, 0, 0.76), ctx.currentTime, 0.06);
    }
  }

  private playIndex(idx: number) {
    this.stopSynthLoop();
    this.clearStreamStallTimer();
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
    this.armStreamStallFallback();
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
    const len = Math.floor(ctx.sampleRate * 0.65);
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
      comp.threshold.value = -14;
      comp.knee.value = 10;
      comp.ratio.value = 4.2;
      comp.attack.value = 0.004;
      comp.release.value = 0.14;
      comp.connect(dest);
      this.masterBus = comp;

      const sidechain = ctx.createGain();
      sidechain.gain.value = 1.0;
      sidechain.connect(comp);
      this.sidechainBus = sidechain;

      const send = ctx.createGain();
      send.gain.value = 0.24;
      const dL = ctx.createDelay(0.8);
      const dR = ctx.createDelay(0.8);
      dL.delayTime.value = 0.19;
      dR.delayTime.value = 0.285;
      const toneL = ctx.createBiquadFilter();
      toneL.type = 'lowpass';
      toneL.frequency.value = 2100;
      const toneR = ctx.createBiquadFilter();
      toneR.type = 'lowpass';
      toneR.frequency.value = 1950;
      const fbL = ctx.createGain();
      const fbR = ctx.createGain();
      fbL.gain.value = 0.22;
      fbR.gain.value = 0.22;
      const panL = ctx.createStereoPanner();
      const panR = ctx.createStereoPanner();
      panL.pan.value = -0.52;
      panR.pan.value = 0.52;

      send.connect(dL);
      send.connect(dR);
      dL.connect(toneL);
      toneL.connect(panL);
      panL.connect(sidechain);
      toneL.connect(fbL);
      fbL.connect(dR);

      dR.connect(toneR);
      toneR.connect(panR);
      panR.connect(sidechain);
      toneR.connect(fbR);
      fbR.connect(dL);

      this.delaySend = send;
      this.delayLeft = dL;
      this.delayRight = dR;
    }
    if (!this.driveShaper || this.driveShaper.context !== ctx) {
      const shaper = ctx.createWaveShaper();
      shaper.curve = makeDistortionCurve(52);
      shaper.oversample = 'none';
      shaper.connect(this.masterBus);
      this.driveShaper = shaper;
    }
    if (!this.guitarCab || this.guitarCab.context !== ctx) {
      const cab = ctx.createBiquadFilter();
      cab.type = 'bandpass';
      cab.frequency.value = 1120;
      cab.Q.value = 0.6;
      cab.connect(this.sidechainBus ?? this.masterBus);
      const amp = ctx.createWaveShaper();
      amp.curve = makeGuitarAmpCurve(24);
      amp.oversample = 'none';
      amp.connect(cab);
      this.guitarCab = cab;
      this.guitarShaper = amp;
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
      this.synthTimer = window.setInterval(() => this.scheduleSynthStep(), 38);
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
    window.setTimeout(disconnectAll, lifetimeMs + 95);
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
    const guitarAmp = this.guitarShaper ?? drive;
    const pumpBus = this.sidechainBus ?? bus;
    const echoBus = this.delaySend ?? pumpBus;

    const isMenuGroove = this.mode === 'menu';
    const entry = EA_TRAX_PLAYLIST[this.currentIdx] ?? EA_TRAX_PLAYLIST[0];
      const bpm = isMenuGroove
      ? Math.max(142, entry.bpm - 4)
      : entry.bpm + (this.pursuitActive ? this.heatLevel * 2.5 : 0);
    const stepDur = 60 / bpm / 4;

    if (this.delayLeft && this.delayRight) {
      this.delayLeft.delayTime.setValueAtTime(stepDur * 3, ctx.currentTime);
      this.delayRight.delayTime.setValueAtTime(stepDur * 4.5, ctx.currentTime);
    }

    const { startTime, maxSteps } = stepMusicLookaheadWindow(this.synthNextTime, ctx.currentTime, stepDur, 3);
    this.synthNextTime = startTime;

    const noiseBuf = this.ensureNoiseBuffer(ctx);
    const bassSeq = entry.bassPattern ?? [38, 38, 39, 38, 38, 39, 41, 39, 38, 38, 43, 38, 41, 39, 38, 37];
    const leadSeq = entry.leadPattern ?? [50, 50, 51, 50, 50, 51, 53, 51, 50, 50, 55, 50, 53, 51, 50, 49];
    const chordShifts = entry.chordShifts ?? [0, 1, 3, 1];
    const leadTone = entry.leadTone ?? 'guitar_crunch';
    const flavor = entry.grooveFlavor ?? 'rock_breaks';

    let stepsScheduled = 0;
    while (this.synthNextTime < ctx.currentTime + 0.14 && stepsScheduled < maxSteps) {
      stepsScheduled++;
      const s = this.synthStep % 16;
      const bar = Math.floor(this.synthStep / 16) % 8;
      const phraseBar = bar % 4;
      const sectionShift = chordShifts[phraseBar] ?? 0;
      const isBuildBar = false;
      const isPeakSection = true;
      const isFillBar = bar === 3 || bar === 7;
      const t = this.synthNextTime;

      // 1. Punchy 808 / Double-Kick Metal Drum
      const kickHit =
        flavor === 'dnb_pursuit'
          ? s === 0 || s === 6 || s === 10 || (this.pursuitActive && s === 14)
          : flavor === 'electro_dark'
            ? s === 0 || s === 4 || s === 8 || s === 12 || (isFillBar && (s === 10 || s === 14))
            : s === 0 || s === 3 || s === 6 || s === 8 || s === 10 || (isFillBar && s === 14);

      if (kickHit) {
        if (this.sidechainBus) {
          this.sidechainBus.gain.cancelScheduledValues(t);
          this.sidechainBus.gain.setValueAtTime(0.95, t);
          this.sidechainBus.gain.linearRampToValueAtTime(0.32, t + 0.01);
          this.sidechainBus.gain.exponentialRampToValueAtTime(1.0, t + Math.min(0.16, stepDur * 1.45));
        }

        const osc = ctx.createOscillator();
        const click = ctx.createOscillator();
        const g = ctx.createGain();
        const cg = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(158, t);
        osc.frequency.exponentialRampToValueAtTime(34, t + 0.12);
        g.gain.setValueAtTime(isMenuGroove ? 0.38 : 0.54, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.21);

        click.type = 'triangle';
        click.frequency.setValueAtTime(2100, t);
        click.frequency.exponentialRampToValueAtTime(160, t + 0.015);
        cg.gain.setValueAtTime(isMenuGroove ? 0.16 : 0.26, t);
        cg.gain.exponentialRampToValueAtTime(0.001, t + 0.022);

        osc.connect(g);
        click.connect(cg);
        g.connect(drive);
        cg.connect(bus);
        osc.start(t);
        click.start(t);
        osc.stop(t + 0.23);
        click.stop(t + 0.028);
        this.cleanupSynthNodes(osc, [osc, click, g, cg], 250);
      }

      // 2. Heavy Gated Industrial Snare + Urgent Ghost Rolls
      const mainSnare = s === 4 || s === 12;
      const ghostSnare =
        (flavor === 'dnb_pursuit' && (s === 7 || s === 9 || s === 15)) ||
        (flavor === 'big_beat' && (s === 11 || s === 15)) ||
        (isFillBar && (s === 13 || s === 14 || s === 15));
      if ((mainSnare || ghostSnare) && !(isBuildBar && s < 4)) {
        const vel = mainSnare ? 1.0 : 0.48;
        const src = ctx.createBufferSource();
        src.buffer = noiseBuf;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = flavor === 'rock_breaks' ? 2200 : 2500;
        bp.Q.value = 0.65;
        const ng = ctx.createGain();
        ng.gain.setValueAtTime((isMenuGroove ? 0.2 : 0.32) * vel, t);
        ng.gain.exponentialRampToValueAtTime(0.001, t + (mainSnare ? 0.18 : 0.075));
        src.connect(bp);
        bp.connect(ng);
        ng.connect(drive);
        if (mainSnare) ng.connect(echoBus);
        src.start(t);
        src.stop(t + 0.19);
        this.cleanupSynthNodes(src, [src, bp, ng], 220);

        const body = ctx.createOscillator();
        body.type = 'triangle';
        body.frequency.setValueAtTime(228, t);
        body.frequency.exponentialRampToValueAtTime(106, t + 0.075);
        const bg = ctx.createGain();
        bg.gain.setValueAtTime(0.22 * vel, t);
        bg.gain.exponentialRampToValueAtTime(0.001, t + 0.095);
        body.connect(bg);
        bg.connect(drive);
        body.start(t);
        body.stop(t + 0.1);
        this.cleanupSynthNodes(body, [body, bg], 150);
      }

      // 3. Aggressive Crash Cymbals + Double-Time Hi-Hats
      if (bar % 2 === 0 && s === 0) {
        const crash = ctx.createBufferSource();
        crash.buffer = noiseBuf;
        const hp = ctx.createBiquadFilter();
        hp.type = 'bandpass';
        hp.frequency.setValueAtTime(4400, t);
        hp.Q.value = 0.55;
        const cg = ctx.createGain();
        cg.gain.setValueAtTime(isMenuGroove ? 0.055 : 0.11, t);
        cg.gain.exponentialRampToValueAtTime(0.001, t + 0.62);
        crash.connect(hp);
        hp.connect(cg);
        cg.connect(pumpBus);
        crash.start(t);
        crash.stop(t + 0.65);
        this.cleanupSynthNodes(crash, [crash, hp, cg], 700);
      }

      {
        const openHat = s === 2 || s === 6 || s === 10 || s === 14;
        const accent = s % 4 === 0 ? 1.0 : openHat ? 0.85 : 0.42;
        const src = ctx.createBufferSource();
        src.buffer = noiseBuf;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = openHat ? 5100 : 6800;
        bp.Q.value = 1.1;
        const hg = ctx.createGain();
        hg.gain.setValueAtTime((isMenuGroove ? 0.028 : 0.048) * accent, t);
        hg.gain.exponentialRampToValueAtTime(0.001, t + (openHat ? 0.075 : 0.025));
        src.connect(bp);
        bp.connect(hg);
        hg.connect(pumpBus);
        src.start(t);
        src.stop(t + 0.085);
        this.cleanupSynthNodes(src, [src, bp, hg], 140);
      }

      // 4. Aggressive Overdriven Sub + Neuro Reese Bass
      const baseRoot = bassSeq[s];
      if (baseRoot > 0) {
        const noteMidi = baseRoot + sectionShift;
        const freq = 440 * Math.pow(2, (noteMidi - 69) / 12);
        const osc = ctx.createOscillator();
        const oscDet = ctx.createOscillator();
        const sub = ctx.createOscillator();
        const lp = ctx.createBiquadFilter();
        const g = ctx.createGain();
        osc.type = 'sawtooth';
        oscDet.type = 'sawtooth';
        sub.type = 'sine';
        osc.frequency.setValueAtTime(freq, t);
        oscDet.frequency.setValueAtTime(freq * 1.008, t);
        sub.frequency.setValueAtTime(freq * 0.5, t);
        lp.type = 'lowpass';
        const baseCut = isMenuGroove ? 920 : this.pursuitActive ? 1680 + this.heatLevel * 140 : 1420;
        lp.frequency.setValueAtTime(baseCut, t);
        lp.frequency.exponentialRampToValueAtTime(Math.max(240, baseCut * 0.34), t + stepDur * 1.5);
        lp.Q.value = flavor === 'big_beat' || flavor === 'dnb_pursuit' ? 3.4 : 2.1;
        g.gain.setValueAtTime(0.002, t);
        g.gain.linearRampToValueAtTime(isMenuGroove ? 0.24 : 0.34, t + 0.008);
        g.gain.exponentialRampToValueAtTime(0.001, t + stepDur * 1.6);
        osc.connect(lp);
        oscDet.connect(lp);
        lp.connect(g);
        g.connect(drive);
        sub.connect(g);
        osc.start(t);
        oscDet.start(t);
        sub.start(t);
        osc.stop(t + stepDur * 1.65);
        oscDet.stop(t + stepDur * 1.65);
        sub.stop(t + stepDur * 1.65);
        this.cleanupSynthNodes(osc, [osc, oscDet, sub, lp, g], Math.ceil(stepDur * 1700) + 100);
      }

      // 5. Drop-D Heavy Metal Chug / Neuro Lead / Dark Phonk Stab
      const riffMidi = leadSeq[s];
      if (riffMidi > 0 && isPeakSection) {
        const noteMidi = riffMidi + sectionShift;
        const rootHz = 440 * Math.pow(2, (noteMidi - 69) / 12);

        if (leadTone === 'guitar_crunch') {
          // Layered Drop-D Power Chord (low root + fifth + octave) pushed through heavy overdrive amp
          const chordRatios = [0.5, 1.0, 1.498, 2.0];
          const palmMute = s % 2 === 1;
          const dur = palmMute ? stepDur * 0.78 : stepDur * 1.65;
          chordRatios.forEach((ratio, ci) => {
            const osc = ctx.createOscillator();
            osc.type = 'sawtooth';
            osc.frequency.setValueAtTime(rootHz * ratio * (ci === 2 ? 1.004 : 1.0), t);
            const lp = ctx.createBiquadFilter();
            lp.type = 'lowpass';
            lp.frequency.setValueAtTime(palmMute ? 1050 : 2350, t);
            lp.frequency.exponentialRampToValueAtTime(palmMute ? 320 : 520, t + dur);
            lp.Q.value = 1.5;
            const gg = ctx.createGain();
            gg.gain.setValueAtTime(0.001, t);
            gg.gain.linearRampToValueAtTime((isMenuGroove ? 0.048 : 0.076) * (ci <= 1 ? 1.0 : 0.65), t + 0.006);
            gg.gain.exponentialRampToValueAtTime(0.001, t + dur);
            osc.connect(lp);
            lp.connect(gg);
            gg.connect(guitarAmp);
            osc.start(t);
            osc.stop(t + dur + 0.02);
            this.cleanupSynthNodes(osc, [osc, lp, gg], Math.ceil(dur * 1000) + 100);
          });
        } else {
          // Aggressive Neuro Saw + Sub-Octave Industrial Stab
          const f1 = rootHz * 0.5;
          const o1 = ctx.createOscillator();
          const o2 = ctx.createOscillator();
          const o3 = ctx.createOscillator();
          const lp = ctx.createBiquadFilter();
          const lg = ctx.createGain();
          o1.type = 'sawtooth';
          o2.type = 'sawtooth';
          o3.type = 'square';
          o1.frequency.setValueAtTime(f1, t);
          o2.frequency.setValueAtTime(f1 * 1.009, t);
          o3.frequency.setValueAtTime(f1 * 1.498, t);
          lp.type = 'lowpass';
          lp.frequency.setValueAtTime(isMenuGroove ? 1150 : 1950 + (this.pursuitActive ? this.heatLevel * 140 : 0), t);
          lp.frequency.exponentialRampToValueAtTime(260, t + stepDur * 1.75);
          lp.Q.value = leadTone === 'acid_303' ? 4.8 : 2.6;
          lg.gain.setValueAtTime(0.001, t);
          lg.gain.linearRampToValueAtTime(isMenuGroove ? 0.068 : 0.105, t + 0.008);
          lg.gain.exponentialRampToValueAtTime(0.001, t + stepDur * 1.8);
          o1.connect(lp);
          o2.connect(lp);
          o3.connect(lp);
          lp.connect(lg);
          lg.connect(drive);
          lg.connect(echoBus);
          o1.start(t);
          o2.start(t);
          o3.start(t);
          o1.stop(t + stepDur * 1.85);
          o2.stop(t + stepDur * 1.85);
          o3.stop(t + stepDur * 1.85);
          this.cleanupSynthNodes(o1, [o1, o2, o3, lp, lg], Math.ceil(stepDur * 1900) + 100);
        }
      }

      // 6. Dark Atmospheric Minor Power Pad on Bar Downbeats
      if (s === 0 || s === 8) {
        const rootMidi = (bassSeq[0] > 0 ? bassSeq[0] : 38) + 24 + sectionShift;
        [0, 7, 15].forEach((iv, ci) => {
          const cf = 440 * Math.pow(2, (rootMidi + iv - 69) / 12);
          const padOsc = ctx.createOscillator();
          const padFilter = ctx.createBiquadFilter();
          const padPan = ctx.createStereoPanner();
          const padGain = ctx.createGain();
          padOsc.type = 'sawtooth';
          padOsc.frequency.setValueAtTime(cf, t);
          padFilter.type = 'lowpass';
          padFilter.frequency.setValueAtTime(isMenuGroove ? 720 : 980, t);
          padFilter.frequency.exponentialRampToValueAtTime(280, t + stepDur * 6.8);
          padPan.pan.value = ci === 1 ? -0.42 : ci === 2 ? 0.42 : 0;
          padGain.gain.setValueAtTime(0.001, t);
          padGain.gain.linearRampToValueAtTime(isMenuGroove ? 0.024 : 0.036, t + 0.05);
          padGain.gain.exponentialRampToValueAtTime(0.001, t + stepDur * 7.4);
          padOsc.connect(padFilter);
          padFilter.connect(padPan);
          padPan.connect(padGain);
          padGain.connect(pumpBus);
          padOsc.start(t);
          padOsc.stop(t + stepDur * 7.6);
          this.cleanupSynthNodes(padOsc, [padOsc, padFilter, padPan, padGain], Math.ceil(stepDur * 7600) + 120);
        });
      }

      this.synthNextTime += stepDur;
      this.synthStep = (this.synthStep + 1) % 128;
    }
  }
}

export const musicEngine = new MusicEngine();
