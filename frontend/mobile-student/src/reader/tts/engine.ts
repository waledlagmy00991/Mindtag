import type { TtsVoice } from '../types';

export interface SpeakOptions {
  voice: TtsVoice;
  /** 0.75 .. 1.5 */
  rate: number;
}

export interface TtsEngine {
  readonly name: string;
  /** True when synthesis happens fully on-device with bundled model. */
  readonly isNeuralOnDevice: boolean;
  init(): Promise<boolean>;
  /** Speak one sentence; resolves when playback finishes. */
  speak(text: string, options: SpeakOptions): Promise<void>;
  /** Pre-synthesize next sentence into cache (no playback). */
  prefetch?(text: string, options: SpeakOptions): Promise<void>;
  pause(): Promise<void>;
  resume(): Promise<void>;
  stop(): Promise<void>;
}
