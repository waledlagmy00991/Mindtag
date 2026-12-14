import { NativeModules } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import { createAudioPlayer, setAudioModeAsync, AudioPlayer } from 'expo-audio';
import type { SpeakOptions, TtsEngine } from './engine';
import { createPhonemizer, Phonemizer } from './frontend/phonemize';
import { hashText, normalizeForCodeSwitchTts } from '../textChunking';

interface MindtagTtsNative {
  ensureAssets(): Promise<string>;
  init(): Promise<boolean>;
  diacritize(charIds: number[], hintIds: number[]): Promise<number[]>;
  synthesize(
    tokens: number[],
    stress: number[],
    voice: number,
    speed: number,
    outPath: string
  ): Promise<{ path: string; durationMs: number }>;
}

const nativeModule = NativeModules.MindtagTts as MindtagTtsNative | undefined;
const CACHE_DIR = `${FileSystem.cacheDirectory}mindtag-tts-cache/`;

/**
 * Neural on-device TTS: tiny-voca Arabic/English code-switching model
 * (male + female voices, Apache-2.0) with libtashkeel diacritizer
 * (MIT), bundled in the APK and run via ONNX Runtime in a native
 * module. No external API, works fully offline.
 *
 * Pipeline: sentence -> TS phonemizer (Arabic rules + dizione English)
 * -> native ONNX synthesis -> cached WAV -> expo-audio playback.
 * Next sentence is prefetched while the current one plays.
 */
export class TinyVocaEngine implements TtsEngine {
  readonly name = 'tiny-voca';
  readonly isNeuralOnDevice = true;

  private phonemizer: Phonemizer | null = null;
  private assetsDir: string | null = null;
  private player: AudioPlayer | null = null;
  private stopped = false;
  private finishCurrent: (() => void) | null = null;
  private synthQueue: Promise<unknown> = Promise.resolve();

  async init(): Promise<boolean> {
    if (!nativeModule) return false;
    this.assetsDir = await nativeModule.ensureAssets();
    const dir = this.assetsDir.endsWith('/') ? this.assetsDir : `${this.assetsDir}/`;
    const fileUri = (name: string) => `file://${dir}${name}`;
    this.phonemizer = await createPhonemizer({
      loadTextAsset: (name) => FileSystem.readAsStringAsync(fileUri(name)),
      loadBinaryAsset: async (name) => {
        const base64 = await FileSystem.readAsStringAsync(fileUri(name), {
          encoding: FileSystem.EncodingType.Base64,
        });
        const binary = globalThis.atob(base64);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
        return bytes.buffer;
      },
      diacritize: (charIds, hintIds) => nativeModule.diacritize(charIds, hintIds),
    });
    await nativeModule.init();
    await FileSystem.makeDirectoryAsync(CACHE_DIR, { intermediates: true }).catch(() => undefined);
    await setAudioModeAsync({ playsInSilentMode: true }).catch(() => undefined);
    return true;
  }

  private cachePath(text: string, options: SpeakOptions): string {
    return `${CACHE_DIR}${hashText(text)}-${options.voice}-${options.rate}.wav`;
  }

  /** Serialise synthesis so prefetch + speak never race the ONNX session. */
  private synthesizeToCache(text: string, options: SpeakOptions): Promise<string> {
    const run = async (): Promise<string> => {
      if (!nativeModule || !this.phonemizer) throw new Error('TTS not initialised');
      const path = this.cachePath(text, options);
      const info = await FileSystem.getInfoAsync(path);
      if (info.exists && (info.size ?? 0) > 44) return path;
      const { ids, stress } = await this.phonemizer.phonemize(normalizeForCodeSwitchTts(text));
      if (ids.length === 0) throw new Error('Nothing to pronounce');
      const outPath = path.replace('file://', '');
      await nativeModule.synthesize(
        ids,
        stress,
        options.voice === 'female' ? 1 : 0,
        options.rate,
        outPath
      );
      return path;
    };
    const result = this.synthQueue.then(run, run);
    this.synthQueue = result.catch(() => undefined);
    return result;
  }

  async prefetch(text: string, options: SpeakOptions): Promise<void> {
    await this.synthesizeToCache(text, options).catch(() => undefined);
  }

  async speak(text: string, options: SpeakOptions): Promise<void> {
    this.stopped = false;
    const uri = await this.synthesizeToCache(text, options);
    if (this.stopped) return;
    await new Promise<void>((resolve) => {
      this.player?.remove();
      const player = createAudioPlayer({ uri });
      this.player = player;
      let settled = false;
      const finish = () => {
        if (!settled) {
          settled = true;
          this.finishCurrent = null;
          resolve();
        }
      };
      this.finishCurrent = finish;
      const sub = player.addListener('playbackStatusUpdate', (status: any) => {
        if (status.didJustFinish) {
          sub.remove();
          finish();
        }
      });
      player.play();
      // Safety net: resolve if status events stall.
      setTimeout(finish, 90000);
    });
  }

  async pause(): Promise<void> {
    this.player?.pause();
  }

  async resume(): Promise<void> {
    this.player?.play();
  }

  async stop(): Promise<void> {
    this.stopped = true;
    try {
      this.player?.pause();
      this.player?.remove();
    } catch {
      // player already released
    }
    this.player = null;
    this.finishCurrent?.();
  }
}
