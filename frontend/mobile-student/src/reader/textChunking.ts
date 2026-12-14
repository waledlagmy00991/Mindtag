import type { PageText, SentenceChunk } from './types';
import { repairArabicExtraction } from './arabicRepair';

/**
 * Turn extracted PDF page text into speakable sentence chunks.
 * Pure functions (no RN imports) so they can be unit-tested in Node.
 */

const SENTENCE_END = /(?<=[.!؟?؛;:])\s+|(?<=[.!؟?])\n+/;

/** Clean common PDF extraction artefacts without destroying Arabic. */
export function cleanExtractedText(raw: string): string {
  const cleaned = raw
    .normalize('NFKC') // Arabic presentation forms -> standard letters
    .replace(/\u00ad/g, '') // soft hyphen
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '') // control chars some producers emit
    .replace(/[\u202a-\u202e\u2066-\u2069]/g, '') // bidi controls
    .replace(/([A-Za-z])-\n([a-z])/g, '$1$2') // de-hyphenate English line breaks
    .replace(/[ \t]+/g, ' ')
    .replace(/ ([،.؟!:؛%])/g, '$1') // no space before punctuation
    .replace(/\n{3,}/g, '\n\n')
    .replace(/^\s*\d{1,4}\s*$/gm, '') // lone page numbers on their own line
    .trim();
  // Some producers reverse Arabic ligature letters in the text layer
  // (الأولى -> األوىل); repair only when that damage is detected.
  return repairArabicExtraction(cleaned);
}

/**
 * The tiny-voca code-switching frontend expects the Arabic article before
 * an English word written with tatweel: "الـ meeting". PDFs contain the
 * plain form "ال meeting" / "بال meeting", so normalise before synthesis.
 */
export function normalizeForCodeSwitchTts(text: string): string {
  return text
    .replace(/(^|\s)([وف]?[بك]?ال|[وف]?لل)(?=\s*[A-Za-z])/g, '$1$2ـ')
    .replace(/\s+/g, ' ')
    .trim();
}

const MAX_CHUNK_CHARS = 220;

/** Split one page of text into sentence-sized chunks (<= ~220 chars). */
export function splitIntoSentences(text: string): string[] {
  const cleaned = cleanExtractedText(text);
  if (!cleaned) return [];
  const rough = cleaned
    .split(/\n{2,}/)
    .flatMap((para) => para.replace(/\n/g, ' ').split(SENTENCE_END))
    .map((s) => s.trim())
    .filter((s) => s.length > 1 && /[\p{L}\p{N}]/u.test(s));

  const out: string[] = [];
  for (const sentence of rough) {
    if (sentence.length <= MAX_CHUNK_CHARS) {
      out.push(sentence);
      continue;
    }
    // Long sentence: split on commas / Arabic comma, then hard-wrap.
    let current = '';
    for (const part of sentence.split(/(?<=[,،])\s+/)) {
      if ((current + ' ' + part).trim().length > MAX_CHUNK_CHARS && current) {
        out.push(current.trim());
        current = part;
      } else {
        current = current ? `${current} ${part}` : part;
      }
      while (current.length > MAX_CHUNK_CHARS) {
        const cut = current.lastIndexOf(' ', MAX_CHUNK_CHARS);
        const at = cut > 40 ? cut : MAX_CHUNK_CHARS;
        out.push(current.slice(0, at).trim());
        current = current.slice(at).trim();
      }
    }
    if (current.trim()) out.push(current.trim());
  }
  return out;
}

export function pagesToChunks(pages: PageText[]): SentenceChunk[] {
  const chunks: SentenceChunk[] = [];
  for (const { page, text } of pages) {
    splitIntoSentences(text).forEach((sentence, i) => {
      chunks.push({ id: `p${page}-s${i}`, page, text: sentence });
    });
  }
  return chunks;
}

/** Small stable hash for audio-cache keys. */
export function hashText(text: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
}
