import { Platform } from 'react-native';
import { FocusLockNative } from '@/modules/focuslock-blocker/src';

export type SoundPreset =
  | 'off'
  | 'lofi'
  | 'piano'
  | 'pad'
  | 'acoustic'
  | 'ambient';

export interface SoundOption {
  id: SoundPreset;
  label: string;
  subtitle: string;
  mood: string;
}

export const FOCUS_SOUND_OPTIONS: SoundOption[] = [
  { id: 'off', label: 'Silence', subtitle: 'Pure quiet focus', mood: 'QUIET' },
  { id: 'lofi', label: 'Lo-Fi Rhodes', subtitle: 'Warm electric piano chords', mood: 'CHILL' },
  { id: 'piano', label: 'Midnight Piano', subtitle: 'Soft felt-piano arpeggios', mood: 'CALM' },
  { id: 'pad', label: 'Calm Warm Pad', subtitle: 'Slow breathing harmony bed', mood: 'DEEP' },
  { id: 'acoustic', label: 'Soft Guitar', subtitle: 'Relaxed acoustic chord loop', mood: 'WARM' },
  { id: 'ambient', label: 'Sunset Drift', subtitle: 'Dreamy late-night Rhodes', mood: 'DRIFT' },
];

const CHORD_LIBRARY: Record<Exclude<SoundPreset, 'off'>, number[][]> = {
  // Fmaj7 -> Em7 -> Dm7 -> Cmaj7
  lofi: [
    [174.61, 220.0, 261.63, 329.63],
    [164.81, 196.0, 246.94, 293.66],
    [146.83, 174.61, 220.0, 261.63],
    [130.81, 164.81, 196.0, 246.94],
  ],
  // Cmaj9 -> Am7 -> Fmaj7 -> G6
  piano: [
    [130.81, 196.0, 246.94, 293.66],
    [110.0, 164.81, 196.0, 261.63],
    [174.61, 220.0, 261.63, 329.63],
    [196.0, 246.94, 293.66, 329.63],
  ],
  // Cmaj7 -> Fmaj7 -> Am7 -> Gmaj6 (slow lush pad)
  pad: [
    [130.81, 164.81, 196.0, 246.94],
    [174.61, 220.0, 261.63, 329.63],
    [110.0, 130.81, 164.81, 196.0],
    [146.83, 196.0, 246.94, 329.63],
  ],
  // Dmaj7 -> Bm7 -> Gmaj7 -> A6 (plucked warm guitar feel)
  acoustic: [
    [146.83, 220.0, 277.18, 369.99],
    [123.47, 185.0, 220.0, 293.66],
    [196.0, 246.94, 293.66, 369.99],
    [110.0, 164.81, 220.0, 277.18],
  ],
  // Emaj7 -> C#m7 -> Amaj7 -> B6 (sunset shimmer)
  ambient: [
    [164.81, 207.65, 246.94, 311.13],
    [138.59, 164.81, 207.65, 246.94],
    [110.0, 164.81, 207.65, 277.18],
    [123.47, 185.0, 246.94, 311.13],
  ],
};

function normalizePreset(raw: string): SoundPreset {
  if (raw === 'off') return 'off';
  if (raw === 'lofi' || raw === 'piano' || raw === 'pad' || raw === 'acoustic' || raw === 'ambient') {
    return raw;
  }
  // Gracefully map any legacy removed Hz/noise presets to Lo-Fi Rhodes
  return 'lofi';
}

/**
 * Pure Lo-Fi & Relaxed Music Engine (zero Hz tones, zero harsh noise).
 * - Built-in warm instrumental loops (AudioTrack on Android, Web Audio on web).
 * - User-uploaded MP3/WAV/M4A/OGG tracks (MediaPlayer on Android, HTML5 Audio on web).
 */
class FocusSoundEngine {
  private ctx: AudioContext | null = null;
  private gainNode: GainNode | null = null;
  private activeSource: AudioNode | null = null;
  private chordTimer: ReturnType<typeof setInterval> | null = null;
  private webAudioEl: HTMLAudioElement | null = null;
  private currentPreset: SoundPreset = 'off';
  private activeTrackId: string | null = null;
  private volume = 0.45;

  getPreset(): SoundPreset {
    return this.currentPreset;
  }

  getActiveTrackId(): string | null {
    return this.activeTrackId;
  }

  getVolume(): number {
    return this.volume;
  }

  setVolume(vol: number) {
    this.volume = Math.max(0, Math.min(1, vol));
    if (Platform.OS !== 'web') {
      FocusLockNative.setFocusSoundVolume(this.volume);
      return;
    }
    if (this.webAudioEl) {
      this.webAudioEl.volume = this.volume;
    }
    if (this.gainNode && this.ctx) {
      this.gainNode.gain.setTargetAtTime(this.volume * 0.45, this.ctx.currentTime, 0.08);
    }
  }

  playCustomTrack(uri: string, trackId: string, loop = true): boolean {
    this.stop();
    this.activeTrackId = trackId;
    this.currentPreset = 'off';
    if (Platform.OS !== 'web') {
      FocusLockNative.setFocusSoundVolume(this.volume);
      return FocusLockNative.playAudioFile(uri, loop);
    }
    try {
      const audio = new Audio(uri);
      audio.loop = loop;
      audio.volume = this.volume;
      audio.play().catch(() => {});
      this.webAudioEl = audio;
      return true;
    } catch {
      this.activeTrackId = null;
      return false;
    }
  }

  play(rawPreset: SoundPreset | string) {
    const preset = normalizePreset(rawPreset);
    this.stop();
    this.currentPreset = preset;
    if (preset === 'off') return;
    if (Platform.OS !== 'web') {
      FocusLockNative.setFocusSoundVolume(this.volume);
      FocusLockNative.playFocusSound(preset);
      return;
    }

    try {
      const AudioCtx =
        (window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext })
          .AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;

      const ctx = new AudioCtx();
      const gain = ctx.createGain();
      gain.gain.value = this.volume * 0.45;
      gain.connect(ctx.destination);
      this.ctx = ctx;
      this.gainNode = gain;

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value =
        preset === 'pad' ? 880 : preset === 'ambient' ? 1050 : preset === 'piano' ? 1450 : 1220;
      filter.connect(gain);

      const chords = CHORD_LIBRARY[preset];
      const chordDurSec =
        preset === 'pad' ? 5.2 : preset === 'ambient' ? 4.8 : preset === 'piano' ? 3.2 : 3.8;
      let chordIdx = 0;

      const playChord = () => {
        const now = ctx.currentTime;
        const chord = chords[chordIdx % chords.length];
        chordIdx += 1;

        chord.forEach((freq, noteIdx) => {
          const osc = ctx.createOscillator();
          const env = ctx.createGain();
          const isArp = preset === 'piano' || preset === 'acoustic';
          const delay = isArp ? noteIdx * (preset === 'piano' ? 0.36 : 0.14) : 0;
          const startAt = now + delay;
          const attack = preset === 'pad' ? 1.1 : preset === 'ambient' ? 0.7 : 0.08;
          const peak = preset === 'pad' ? 0.12 : preset === 'piano' ? 0.15 : 0.14;
          const endAt = now + chordDurSec + (isArp ? 0.4 : 0.0);

          osc.type = preset === 'pad' ? 'sine' : 'triangle';
          osc.frequency.setValueAtTime(freq, startAt);
          env.gain.setValueAtTime(0.0001, startAt);
          env.gain.linearRampToValueAtTime(peak, startAt + attack);
          env.gain.exponentialRampToValueAtTime(0.0008, endAt);

          osc.connect(env);
          env.connect(filter);
          osc.start(startAt);
          osc.stop(endAt + 0.05);
        });
      };

      playChord();
      this.chordTimer = setInterval(playChord, chordDurSec * 1000);
    } catch {
      // gracefully ignore browser audio restriction
    }
  }

  stop() {
    this.currentPreset = 'off';
    this.activeTrackId = null;
    if (this.chordTimer) {
      clearInterval(this.chordTimer);
      this.chordTimer = null;
    }
    if (Platform.OS !== 'web') {
      FocusLockNative.stopFocusSound();
      return;
    }
    try {
      if (this.webAudioEl) {
        this.webAudioEl.pause();
        this.webAudioEl.src = '';
        this.webAudioEl = null;
      }
      if (this.activeSource && 'stop' in this.activeSource) {
        (this.activeSource as OscillatorNode | AudioBufferSourceNode).stop();
      }
      if (this.ctx) {
        this.ctx.close().catch(() => {});
      }
    } catch {
      // ignore
    }
    this.activeSource = null;
    this.gainNode = null;
    this.ctx = null;
  }
}

export const soundEngine = new FocusSoundEngine();
