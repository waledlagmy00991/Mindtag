/**
 * Shared types for the in-app PDF reader / books library / on-device TTS.
 * A "material" is the existing CourseMaterial DTO from the backend
 * (doctor-uploaded file inside a course folder). Books reuse the same
 * DTO: they live in folders whose folderType is "Book".
 */
export interface ReaderMaterial {
  id: string;
  title: string;
  fileName?: string | null;
  contentType?: string | null;
  /** Signed download URL (relative or absolute). Expires after ~15 min. */
  fileUrl?: string | null;
  externalUrl?: string | null;
  fileSizeBytes?: number | null;
  description?: string | null;
  createdAt?: string | null;
}

export interface ReaderRouteParams {
  material: ReaderMaterial;
  courseId?: string;
  courseName?: string;
  folderId?: string;
  folderName?: string;
  /** Start listening automatically once text is extracted. */
  autoPlay?: boolean;
}

export interface PageText {
  page: number; // 1-based
  text: string;
}

export interface SentenceChunk {
  id: string;
  page: number;
  text: string;
}

export interface SavedTextNote {
  id: string;
  materialId: string;
  materialTitle: string;
  courseId?: string;
  folderId?: string;
  page: number;
  selectedText: string;
  noteText?: string;
  createdAt: number;
}

export type TtsVoice = 'male' | 'female';

export const isPdfMaterial = (m: ReaderMaterial): boolean => {
  const ct = (m.contentType || '').toLowerCase();
  const name = (m.fileName || '').toLowerCase();
  const url = (m.fileUrl || m.externalUrl || '').toLowerCase();
  return ct.includes('pdf') || name.endsWith('.pdf') || url.includes('.pdf');
};
