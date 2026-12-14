import AsyncStorage from '@react-native-async-storage/async-storage';
import type { SavedTextNote } from './types';

/**
 * The student's "small memory": text selections saved while reading.
 * Local-first (works offline, per device) keyed by owner so switching
 * accounts on one phone does not mix notes. The reader screen can also
 * append a selection to the existing per-folder note on the backend
 * (PUT /student/folders/{id}/note) when a folderId is known.
 */
const keyFor = (ownerId: string) => `@mindtag_reader_notes_${ownerId || 'anon'}`;

export async function loadReaderNotes(ownerId: string): Promise<SavedTextNote[]> {
  try {
    const raw = await AsyncStorage.getItem(keyFor(ownerId));
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function persist(ownerId: string, notes: SavedTextNote[]): Promise<void> {
  await AsyncStorage.setItem(keyFor(ownerId), JSON.stringify(notes));
}

export async function addReaderNote(
  ownerId: string,
  note: Omit<SavedTextNote, 'id' | 'createdAt'>
): Promise<SavedTextNote[]> {
  const notes = await loadReaderNotes(ownerId);
  const entry: SavedTextNote = {
    ...note,
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    createdAt: Date.now(),
  };
  const next = [entry, ...notes];
  await persist(ownerId, next);
  return next;
}

export async function deleteReaderNote(ownerId: string, id: string): Promise<SavedTextNote[]> {
  const notes = await loadReaderNotes(ownerId);
  const next = notes.filter((n) => n.id !== id);
  await persist(ownerId, next);
  return next;
}

export function notesForMaterial(notes: SavedTextNote[], materialId: string): SavedTextNote[] {
  return notes.filter((n) => n.materialId === materialId);
}
