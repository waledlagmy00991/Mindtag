// Ported from tiny-voca-arabic-code-switching (oddadmix), Apache-2.0.
// Symbol inventory of the acoustic model (onnx/model.json, 86 symbols).
// Append-only in the original: order defines token ids, do not reorder.

export const PAD = '<pad>';
export const BOS = '<bos>';
export const EOS = '<eos>';
export const SP = '<sp>';
export const UNK = '<unk>';
export const SPECIALS = [PAD, BOS, EOS, SP, UNK] as const;
export const PUNCTUATION = [',', '.', '?', '!', ';', ':', '…'] as const;

// Arabic consonants: sorted(set(CONS.values()) | {'lˤ'}) in arabic_frontend.py.
// JS default string sort is by UTF-16 code unit, matching Python's code-point
// sort for this BMP-only set.
export const AR_CONSONANTS: readonly string[] = [
  'b', 'd', 'dʒ', 'dˤ', 'f', 'h', 'j', 'k', 'l', 'lˤ', 'm', 'n', 'q', 'r',
  's', 'sˤ', 't', 'tˤ', 'w', 'x', 'z', 'ð', 'ðˤ', 'ħ', 'ɣ', 'ʃ', 'ʔ', 'ʕ', 'θ',
];
export const AR_VOWELS = ['a', 'i', 'u', 'aː', 'iː', 'uː', 'ɑ', 'ɑː'] as const;
export const EN_CONSONANTS = [
  'p', 'b', 't', 'd', 'k', 'ɡ', 'f', 'v', 'θ', 'ð', 's', 'z', 'ʃ', 'ʒ', 'h',
  'm', 'n', 'ŋ', 'l', 'ɹ', 'j', 'w', 'tʃ', 'dʒ', 'ɾ', 'ʔ',
] as const;
export const EN_VOWELS = [
  'ə', 'ɐ', 'ɚ', 'ᵻ', 'ɪ', 'i', 'iː', 'ɛ', 'æ', 'ʌ', 'ɑː', 'ɔ', 'ɔː', 'ʊ', 'uː', 'ɜː',
  'eɪ', 'aɪ', 'ɔɪ', 'oʊ', 'aʊ', 'iə', 'oː', 'ɑːɹ', 'ɔːɹ', 'oːɹ', 'ɪɹ', 'ɛɹ', 'ʊɹ',
  'aɪɚ', 'aɪə', 'əl', 'n̩',
] as const;

const uniq = (seq: readonly string[]): string[] => [...new Set(seq)];
export const CONSONANTS: readonly string[] = uniq([...AR_CONSONANTS, ...EN_CONSONANTS]);
export const VOWELS: readonly string[] = uniq(
  [...AR_VOWELS, ...EN_VOWELS].filter((p) => !CONSONANTS.includes(p)),
);
export const PHONES: readonly string[] = [...CONSONANTS, ...VOWELS];
export const SYMBOLS: readonly string[] = [...SPECIALS, ...PUNCTUATION, ...PHONES];
export const SYMBOL_TO_ID: ReadonlyMap<string, number> = new Map(
  SYMBOLS.map((s, i) => [s, i] as const),
);
export const PHONE_SET: ReadonlySet<string> = new Set(PHONES);
export const VOWEL_SET: ReadonlySet<string> = new Set(VOWELS);
