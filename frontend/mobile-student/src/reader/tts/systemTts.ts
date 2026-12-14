import * as Speech from 'expo-speech';
import type { SpeakOptions, TtsEngine } from './engine';

/**
 * Fallback engine: Android/iOS built-in TTS via expo-speech.
 * Zero bundle size, but Arabic voice quality/availability depends on the
 * device and code-switching is weak. Used only if the neural on-device
 * model cannot initialise.
 */
export class SystemTtsEngine implements TtsEngine {
  readonly name = 'system';
  readonly isNeuralOnDevice = false;
  private stopped = false;

  async init(): Promise<boolean> {
    return true;
  }

  speak(text: string, options: SpeakOptions): Promise<void> {
    this.stopped = false;
    const hasArabic = /[\u0600-\u06FF]/.test(text);
    return new Promise((resolve) => {
      Speech.speak(text, {
        language: hasArabic ? 'ar-EG' : 'en-US',
        rate: options.rate,
        pitch: options.voice === 'female' ? 1.1 : 0.95,
        onDone: () => resolve(),
        onStopped: () => resolve(),
        onError: () => resolve(),
      });
      // Safety: never hang the queue forever on a stuck utterance.
      const guard = setInterval(() => {
        if (this.stopped) {
          clearInterval(guard);
          resolve();
        }
      }, 300);
      setTimeout(() => clearInterval(guard), 120000);
    });
  }

  async pause(): Promise<void> {
    await Speech.pause().catch(() => undefined);
  }

  async resume(): Promise<void> {
    await Speech.resume().catch(() => undefined);
  }

  async stop(): Promise<void> {
    this.stopped = true;
    await Speech.stop().catch(() => undefined);
  }
}
