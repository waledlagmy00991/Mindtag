import * as FileSystem from 'expo-file-system/legacy';
import { resolveMediaUrl } from '../api/workspaceApi';
import type { ReaderMaterial } from './types';

/**
 * Download-once cache for doctor files / books.
 * Files land in documentDirectory/mindtag-files/<materialId>.pdf so the
 * reader and the on-device TTS work fully offline after first download.
 * Backend signed URLs expire after ~15 minutes, so callers may pass a
 * refreshUrl callback that refetches a fresh signed URL on failure.
 */
const FILES_DIR = `${FileSystem.documentDirectory}mindtag-files/`;

export function localPathFor(materialId: string): string {
  return `${FILES_DIR}${materialId}.pdf`;
}

export async function isDownloaded(materialId: string): Promise<boolean> {
  const info = await FileSystem.getInfoAsync(localPathFor(materialId));
  return info.exists && (info.size ?? 0) > 0;
}

export async function downloadedIds(): Promise<Set<string>> {
  try {
    await FileSystem.makeDirectoryAsync(FILES_DIR, { intermediates: true }).catch(() => undefined);
    const names = await FileSystem.readDirectoryAsync(FILES_DIR);
    return new Set(names.filter((n) => n.endsWith('.pdf')).map((n) => n.replace(/\.pdf$/, '')));
  } catch {
    return new Set();
  }
}

export interface DownloadProgress {
  written: number;
  total: number;
}

export async function ensureDownloaded(
  material: ReaderMaterial,
  options?: {
    onProgress?: (p: DownloadProgress) => void;
    /** Return a fresh signed fileUrl for this material (URL expiry retry). */
    refreshUrl?: () => Promise<string | null>;
  }
): Promise<string> {
  const dest = localPathFor(material.id);
  if (await isDownloaded(material.id)) return dest;

  await FileSystem.makeDirectoryAsync(FILES_DIR, { intermediates: true }).catch(() => undefined);

  const attempt = async (rawUrl: string): Promise<string> => {
    const url = resolveMediaUrl(rawUrl);
    if (!url) throw new Error('NO_URL');
    const tmp = `${dest}.part`;
    await FileSystem.deleteAsync(tmp, { idempotent: true }).catch(() => undefined);
    const task = FileSystem.createDownloadResumable(url, tmp, {}, (p) => {
      options?.onProgress?.({
        written: p.totalBytesWritten,
        total: p.totalBytesExpectedToWrite,
      });
    });
    const result = await task.downloadAsync();
    if (!result || result.status < 200 || result.status >= 300) {
      await FileSystem.deleteAsync(tmp, { idempotent: true }).catch(() => undefined);
      throw new Error(`DOWNLOAD_HTTP_${result?.status ?? 'none'}`);
    }
    await FileSystem.deleteAsync(dest, { idempotent: true }).catch(() => undefined);
    await FileSystem.moveAsync({ from: tmp, to: dest });
    return dest;
  };

  try {
    return await attempt(material.fileUrl || material.externalUrl || '');
  } catch (err) {
    if (options?.refreshUrl) {
      const fresh = await options.refreshUrl().catch(() => null);
      if (fresh) return attempt(fresh);
    }
    throw err;
  }
}

export async function deleteDownload(materialId: string): Promise<void> {
  await FileSystem.deleteAsync(localPathFor(materialId), { idempotent: true }).catch(() => undefined);
}
