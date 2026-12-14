import type { TtsEngine } from './engine';
import { SystemTtsEngine } from './systemTts';
import { TinyVocaEngine } from './tinyVocaEngine';

let cached: TtsEngine | null = null;
let initPromise: Promise<TtsEngine> | null = null;

/**
 * Neural on-device model first (tiny-voca Arabic/English code-switching,
 * bundled in the APK, no external API). Falls back to the device TTS
 * only if the model/native module cannot initialise on this phone.
 */
export function getTtsEngine(): Promise<TtsEngine> {
  if (cached) return Promise.resolve(cached);
  if (!initPromise) {
    initPromise = (async () => {
      const neural = new TinyVocaEngine();
      try {
        if (await neural.init()) {
          cached = neural;
          return cached;
        }
      } catch {
        // fall through to system TTS
      }
      cached = new SystemTtsEngine();
      return cached;
    })();
  }
  return initPromise;
}
