import { Platform } from 'react-native';
import { FocusLockNative } from '@/modules/focuslock-blocker/src';

export type SoundPreset =
  | 'off'
  | 'lofi'
  | 'cafe'
  | 'rain'
  | 'forest'
  | 'alpha'
  | 'brown'
  | 'pink'
  | 'binaural';

export interface SoundOption {
  id: SoundPreset;
  label: string;
  subtitle: string;
}

export const FOCUS_SOUND_OPTIONS: SoundOption[] = [
  { id: 'off', label: 'Silence', subtitle: 'Pure quiet' },
  { id: 'lofi', label: 'Lo-Fi Rhodes', subtitle: 'Warm study chords & soft vinyl' },
  { id: 'cafe', label: 'Rainy Cafe', subtitle: 'Cozy rain & gentle room hum' },
  { id: 'rain', label: 'Night Rain', subtitle: 'Soothing steady rainfall' },
  { id: 'forest', label: 'Forest Breeze', subtitle: 'Calm wind through leaves' },
  { id: 'alpha', label: 'Alpha Study', subtitle: 'Relaxed 10Hz deep-study wave' },
  { id: 'brown', label: 'Warm Brown', subtitle: 'Soft low-end distraction mask' },
  { id: 'pink', label: 'Soft Pink', subtitle: 'Balanced gentle air' },
];

// Warm Lo-Fi chord progression: Fmaj7 -> Em7 -> Dm7 -> Cmaj7 (Hz)
const LOFI_CHORDS: number[][] = [
  [174.61, 220.0, 261.63, 329.63],
  [164.81, 196.0, 246.94, 293.66],
  [146.83, 174.61, 220.0, 261.63],
  [130.81, 164.81, 196.0, 246.94],
];

/**
 * Offline Study Music & Ambient Sound Engine:
 * - Procedural relaxing Lo-Fi & student soundscapes (AudioTrack on Android, Web Audio on web).
 * - Custom user-uploaded MP3/WAV/M4A/OGG songs (MediaPlayer on Android, HTML5 Audio on web).
 */
class FocusSoundEngine {
  private ctx: AudioContext | null = null;
  private gainNode: GainNode | null = null;
  private activeSource: AudioNode | null = null;
  private secondaryOsc: OscillatorNode | null = null;
  private lofiTimer: ReturnType<typeof setInterval> | null = null;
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
      this.gainNode.gain.setTargetAtTime(this.volume * 0.42, this.ctx.currentTime, 0.08);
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

  play(preset: SoundPreset) {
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
      gain.gain.value = this.volume * 0.42;
      gain.connect(ctx.destination);
      this.ctx = ctx;
      this.gainNode = gain;

      if (preset === 'lofi') {
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 1150;
        filter.connect(gain);

        let chordIdx = 0;
        const playChord = () => {
          const now = ctx.currentTime;
          const chord = LOFI_CHORDS[chordIdx % LOFI_CHORDS.length];
          chordIdx += 1;
          for (const freq of chord) {
            const osc = ctx.createOscillator();
            const env = ctx.createGain();
            osc.type = 'triangle';
            osc.frequency.setValueAtTime(freq, now);
            env.gain.setValueAtTime(0.0001, now);
            env.gain.linearRampToValueAtTime(0.16, now + 0.35);
            env.gain.exponentialRampToValueAtTime(0.0008, now + 3.7);
            osc.connect(env);
            env.connect(filter);
            osc.start(now);
            osc.stop(now + 3.8);
          }
        };
        playChord();
        this.lofiTimer = setInterval(playChord, 3800);

        // Soft vinyl warmth bed
        const bufferSize = ctx.sampleRate * 3;
        const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
        const data = buffer.getChannelData(0);
        let last = 0;
        for (let i = 0; i < bufferSize; i++) {
          const white = Math.random() * 2 - 1;
          last = (last + 0.018 * white) / 1.018;
          data[i] = last * 0.7 + (Math.random() < 0.00008 ? white * 0.14 : 0);
        }
        const vinyl = ctx.createBufferSource();
        vinyl.buffer = buffer;
        vinyl.loop = true;
        vinyl.connect(filter);
        vinyl.start();
        this.activeSource = vinyl;
        return;
      }

      if (preset === 'alpha' || preset === 'binaural') {
        const oscL = ctx.createOscillator();
        const oscR = ctx.createOscillator();
        oscL.frequency.value = 180;
        oscR.frequency.value = preset === 'binaural' ? 194 : 190; // Gentle 10Hz Alpha study wave
        oscL.type = 'sine';
        oscR.type = 'sine';
        const merger = ctx.createChannelMerger(2);
        oscL.connect(merger, 0, 0);
        oscR.connect(merger, 0, 1);
        merger.connect(gain);
        oscL.start();
        oscR.start();
        this.activeSource = oscL;
        this.secondaryOsc = oscR;
        return;
      }

      const bufferSize = ctx.sampleRate * 3;
      const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = buffer.getChannelData(0);

      let lastOut = 0.0;
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;

      for (let i = 0; i < bufferSize; i++) {
        const white = Math.random() * 2 - 1;
        if (preset === 'brown') {
          data[i] = (lastOut + 0.02 * white) / 1.02;
          lastOut = data[i];
          data[i] *= 3.0;
        } else if (preset === 'pink') {
          b0 = 0.997 * b0 + white * 0.029;
          b1 = 0.985 * b1 + white * 0.032;
          b2 = 0.95 * b2 + white * 0.048;
          data[i] = (b0 + b1 + b2 + white * 0.16) * 1.3;
        } else if (preset === 'forest') {
          const swell = 0.55 + 0.45 * Math.sin(i / (ctx.sampleRate * 0.8));
          b0 = 0.996 * b0 + white * 0.03;
          data[i] = b0 * 2.1 * swell;
        } else if (preset === 'cafe') {
          lastOut = (lastOut + 0.045 * white) / 1.045;
          data[i] = lastOut * 2.2 + white * 0.04;
        } else {
          // rain
          lastOut = (lastOut + 0.055 * white) / 1.055;
          data[i] = lastOut * 2.0;
        }
      }

      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;

      if (preset === 'rain' || preset === 'cafe') {
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = preset === 'cafe' ? 1400 : 1050;
        source.connect(filter);
        filter.connect(gain);
      } else {
        source.connect(gain);
      }

      source.start();
      this.activeSource = source;
    } catch {
      // gracefully ignore audio restriction
    }
  }

  stop() {
    this.currentPreset = 'off';
    this.activeTrackId = null;
    if (this.lofiTimer) {
      clearInterval(this.lofiTimer);
      this.lofiTimer = null;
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
      if (this.secondaryOsc) {
        this.secondaryOsc.stop();
      }
      if (this.ctx) {
        this.ctx.close().catch(() => {});
      }
    } catch {
      // ignore
    }
    this.activeSource = null;
    this.secondaryOsc = null;
    this.gainNode = null;
    this.ctx = null;
  }
}

export const soundEngine = new FocusSoundEngine();
