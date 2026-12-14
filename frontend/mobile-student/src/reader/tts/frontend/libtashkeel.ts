// libtashkeel diacritizer glue (model: mush42/libtashkeel, MIT; ONNX mirror
// TigreGotico/libtashkeel-diacritizer). The ONNX session itself is supplied
// by the host (native module in React Native, onnxruntime-node in tests);
// this module owns the exact char/hint encoding and prediction decoding,
// matching bench/run_libtashkeel.py.
//
// Model I/O (host side): inputs char_inputs int64[1,T], diac_inputs
// int64[1,T], input_lengths int64[1]; first output = per-char target ids.

export interface DiacritizerEncoding {
  chars: string[];
  charIds: number[];
  hintIds: number[];
}

// libtashkeel.maps.json, embedded (867 bytes) so encode/decode stay sync.
const INPUT_MAP: Record<string, number> = {
  _: 0, ' ': 1, '#': 2, '!': 3, '"': 4, '(': 5, ')': 6, '-': 7, '.': 8, '/': 9,
  ':': 10, '[': 11, ']': 12, '«': 13, '»': 14, '،': 15, '؛': 16, '؟': 17,
  'ء': 18, 'آ': 19, 'أ': 20, 'ؤ': 21, 'إ': 22, 'ئ': 23, 'ا': 24, 'ب': 25,
  'ة': 26, 'ت': 27, 'ث': 28, 'ج': 29, 'ح': 30, 'خ': 31, 'د': 32, 'ذ': 33,
  'ر': 34, 'ز': 35, 'س': 36, 'ش': 37, 'ص': 38, 'ض': 39, 'ط': 40, 'ظ': 41,
  'ع': 42, 'غ': 43, 'ف': 44, 'ق': 45, 'ك': 46, 'ل': 47, 'م': 48, 'ن': 49,
  'ه': 50, 'و': 51, 'ى': 52, 'ي': 53,
};
const HINT_MAP: Record<string, number> = {
  _: 0, '': 1, 'ً': 2, 'ٌ': 3, 'ٍ': 4, 'َ': 5, 'ُ': 6, 'ِ': 7,
  'ًّ': 8, 'ٌّ': 9, 'ٍّ': 10, 'َّ': 11, 'ُّ': 12, 'ِّ': 13, 'ْ': 14, 'ّ': 15,
};
const TARGET_INV: Record<number, string> = {
  0: '_', 1: '', 2: 'ً', 3: 'ٌ', 4: 'ٍ', 5: 'َ', 6: 'ُ', 7: 'ِ',
  8: 'ًّ', 9: 'ٌّ', 10: 'ٍّ', 11: 'َّ', 12: 'ُّ', 13: 'ِّ', 14: 'ْ',
};
// Diacritic characters recognised as hints when already present in the text
// (hint keys except '_' and ''). Note the two-codepoint shadda+vowel combos
// can never match a single input char; that mirrors the Python exactly.
const DIAC = new Set(Object.keys(HINT_MAP).filter((k) => k !== '_' && k !== ''));

export function encodeForDiacritizer(text: string): DiacritizerEncoding {
  const chars: string[] = [];
  const hintIds: number[] = [];
  for (const ch of text) {
    if (DIAC.has(ch) && chars.length) {
      hintIds[hintIds.length - 1] = HINT_MAP[ch] ?? 1;
    } else {
      chars.push(ch);
      hintIds.push(1);
    }
  }
  const charIds = chars.map((c) => INPUT_MAP[c] ?? 0);
  return { chars, charIds, hintIds };
}

export function decodeDiacritized(chars: string[], pred: number[]): string {
  const out: string[] = [];
  chars.forEach((c, i) => {
    out.push(c);
    const d = TARGET_INV[pred[i]] ?? '';
    if (d && d !== '_') out.push(d);
  });
  return out.join('');
}
