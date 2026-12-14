// Ported from tiny-voca-arabic-code-switching tiny_voca/text.py (Apache-2.0),
// with the CATT diacritizer replaced by libtashkeel (MIT) supplied by the host.
//
//   text -> digits outside English names read as Arabic words
//        -> phrases (split at pause punctuation, kept as tokens)
//        -> runs of Arabic words and runs of Latin-script words
//   Arabic runs:  libtashkeel diacritizer -> MSA rules (arabicFrontend.ts)
//   English runs: dizione (CMUdict + small G2P model + rules)
//   "الـ" before an English word is the Arabic article, assimilated to a
//   following coronal (الـ team = at-team).

import { phonemizeArabic } from './arabicFrontend';
import { Dizione, Phone } from './dizione';
import { decodeDiacritized, encodeForDiacritizer } from './libtashkeel';
import { expandNumbers } from './numbers';
import { BOS, EOS, PHONE_SET, PUNCTUATION, SP, SYMBOL_TO_ID, UNK } from './symbols';

export interface PhonemizerLoaders {
  loadTextAsset(name: string): Promise<string>;
  loadBinaryAsset(name: string): Promise<ArrayBuffer>;
  /** libtashkeel ONNX run supplied by host (native module in RN, onnxruntime-node in tests) */
  diacritize(charIds: number[], hintIds: number[]): Promise<number[]>;
}

export interface Phonemizer {
  phonemize(text: string): Promise<{ ids: number[]; stress: number[]; symbols: string[] }>;
}

/** Every asset filename requested through the loaders (bare names). */
export const FRONTEND_ASSETS = [
  'lexicon.tsv',
  'align.json',
  'g2p.json',
  'g2p.bin',
  'homographs.json',
  'abbreviations.txt',
  'units.txt',
  'chat.txt',
  'exceptions.txt',
  'function_words.txt',
  'phrases.txt',
  'letters.txt',
  'homograph_rules.txt',
] as const;

const PUNCT_MAP: Record<string, string> = {
  '،': ',', ',': ',', '.': '.', '؟': '?', '?': '?', '!': '!', '؛': ';', ';': ';', ':': ':', '…': '…',
};
const PAUSE_PUNCT = '،,.؟?!:;؛…';
const SUN_EN = new Set(['t', 'd', 's', 'z', 'n', 'l', 'ɹ', 'ʃ', 'θ', 'ð']);
const AR_LETTER = /[ء-يٱ]/;
const ARTICLE = /^([وف]?[بك]?)(ال|لل)ـ$/;
const LATIN_TOKEN = /^[A-Za-z0-9']+$/;

export class NothingToPronounce extends Error {}

export function normalizeText(textIn: string): string {
  let text = textIn.normalize('NFC').replace(/’/g, "'").replace(/‘/g, "'");
  // tatweel, except the article before Latin
  text = text.replace(/ـ(?!\s*[A-Za-z0-9])/g, '');
  text = text.replace(/([A-Za-z0-9])\+\+/g, '$1 plus plus');
  text = text.replace(/([A-Za-z0-9])\s*\+\s*(?=[A-Za-z0-9])/g, '$1 plus ');
  text = text.replace(/([A-Za-z])\s*&\s*(?=[A-Za-z])/g, '$1 and ').replace(/&/g, ' و ');
  // digits inside an English name (iPhone 15, GPT-4, Windows 11, 5G) stay for
  // the English reader; the rest become Arabic words
  const protectedParts = new Map<string, string>();
  text = text.replace(
    /[A-Za-z][A-Za-z'.]*(?:[ \-]?[0-9]+(?:\.[0-9]+)?)+[A-Za-z]*|[0-9]+[A-Za-z]+/g,
    (whole) => {
      const key = `\uE000${String.fromCharCode(0xe100 + protectedParts.size)}\uE001`;
      protectedParts.set(key, whole);
      return key;
    },
  );
  text = expandNumbers(text);
  for (const [k, v] of protectedParts) text = text.split(k).join(v);
  text = text.replace(/["«»“”()[\]{}<>*_~`|/\\]/g, ' ');
  text = text.replace(/([A-Za-z0-9])-(?=[A-Za-z0-9])/g, '$1 '); // check-in, USB-C, GPT-4
  text = text.replace(/\s*-\s*/g, ' ');
  text = text.replace(/([A-Za-z])\.(?=[A-Za-z])/g, '$1 dot '); // Node.js, Booking.com
  text = text.replace(/([0-9])\.(?=[0-9])/g, '$1 point ');
  text = text.replace(/ـ\s*/g, 'ـ ');
  return text.replace(/\s+/g, ' ').trim();
}

export function splitPhrases(text: string): Array<[string, string]> {
  const parts = normalizeText(text).split(/([،,.؟?!:;؛…]+)/);
  const out: Array<[string, string]> = [];
  for (let i = 0; i < parts.length; i += 2) {
    const ph = parts[i].trim();
    const pu = i + 1 < parts.length ? parts[i + 1][0] : '';
    if (ph && (AR_LETTER.test(ph) || /[A-Za-z0-9]/.test(ph))) out.push([ph, pu]);
    else if (pu && out.length) out[out.length - 1] = [out[out.length - 1][0], out[out.length - 1][1] || pu];
  }
  return out;
}

type Run = ['ar' | 'en', string, [string, string] | null];

export function runsOf(phrase: string): Run[] {
  const out: Array<[string, string | [string, string], [string, string] | null]> = [];
  for (const w0 of phrase.split(/\s+/).filter(Boolean)) {
    let w = w0;
    const m = ARTICLE.exec(w);
    if (m) {
      out.push(['art', [m[1], m[2]], null]);
      continue;
    }
    let kind: string;
    if (LATIN_TOKEN.test(w)) kind = 'en';
    else if (AR_LETTER.test(w)) kind = 'ar';
    else continue;
    if (out.length && out[out.length - 1][0] === kind) {
      out[out.length - 1][1] = (out[out.length - 1][1] as string) + ' ' + w;
    } else {
      let article: [string, string] | null = null;
      if (out.length && out[out.length - 1][0] === 'art') {
        article = out.pop()?.[1] as [string, string];
      }
      if (article && kind !== 'en') {
        // الـ before an Arabic word: just Arabic
        w = article[0] + article[1] + w;
        article = null;
      }
      out.push([kind, w, article]);
    }
  }
  return out
    .filter(([k]) => k !== 'art')
    .map(([k, t, a]) => [k as 'ar' | 'en', t as string, a] as Run);
}

const CONJ: Record<string, string[]> = { 'و': ['w', 'a'], 'ف': ['f', 'a'] };
const PREFIX: Record<string, string[]> = {
  'و': ['w', 'a'], 'ف': ['f', 'a'], 'ب': ['b', 'i'], 'ك': ['k', 'a'],
};

function articlePhones(
  pre: string,
  al: string,
  firstPhone: string,
  phraseInitial: boolean,
): [string[], number[]] {
  let ph: string[] = [];
  let opt: number[] = [];
  for (const ch of pre) {
    ph = [...ph, ...PREFIX[ch]];
    opt = [...opt, 0, 0];
  }
  if (al === 'لل') {
    ph = [...ph, 'l', 'i'];
    opt = [...opt, 0, 0];
  } else if (!pre) {
    if (phraseInitial) {
      ph = ['ʔ', 'a'];
      opt = [1, 0];
    } else {
      ph = ['a'];
      opt = [1];
    }
  }
  ph.push(SUN_EN.has(firstPhone) ? firstPhone : 'l');
  opt.push(0);
  return [ph, opt];
}

type WordPhones = Array<[string, number, number]>; // (phone, stress, optional)

export async function createPhonemizer(loaders: PhonemizerLoaders): Promise<Phonemizer> {
  const [
    lexiconTsv, alignJson, g2pJson, g2pBin, homographsJson,
    abbreviationsTxt, unitsTxt, chatTxt, exceptionsTxt, functionWordsTxt,
    phrasesTxt, lettersTxt, homographRulesTxt,
  ] = await Promise.all([
    loaders.loadTextAsset('lexicon.tsv'),
    loaders.loadTextAsset('align.json'),
    loaders.loadTextAsset('g2p.json'),
    loaders.loadBinaryAsset('g2p.bin'),
    loaders.loadTextAsset('homographs.json'),
    loaders.loadTextAsset('abbreviations.txt'),
    loaders.loadTextAsset('units.txt'),
    loaders.loadTextAsset('chat.txt'),
    loaders.loadTextAsset('exceptions.txt'),
    loaders.loadTextAsset('function_words.txt'),
    loaders.loadTextAsset('phrases.txt'),
    loaders.loadTextAsset('letters.txt'),
    loaders.loadTextAsset('homograph_rules.txt'),
  ]);
  const dizione = new Dizione({
    lexiconTsv, alignJson, g2pJson, g2pBin, homographsJson,
    abbreviationsTxt, unitsTxt, chatTxt, exceptionsTxt, functionWordsTxt,
    phrasesTxt, lettersTxt, homographRulesTxt,
  });

  const diacritizeCache = new Map<string, string>();
  async function diacritizedRuns(phrases: string[]): Promise<string[]> {
    const missing = [...new Set(phrases)].filter((p) => !diacritizeCache.has(p));
    for (const phrase of missing) {
      const { chars, charIds, hintIds } = encodeForDiacritizer(phrase);
      const pred = await loaders.diacritize(charIds, hintIds);
      diacritizeCache.set(phrase, decodeDiacritized(chars, pred));
    }
    return phrases.map((p) => diacritizeCache.get(p) as string);
  }

  function englishWords(run: string): Phone[][] {
    const words: Phone[][] = [];
    for (const [isPunct, value] of dizione.pieces(run)) {
      if (!isPunct) words.push(...(value as Phone[][]));
    }
    return words;
  }

  function arabicWords(run: string, diacritized: string): WordPhones[] {
    const res = phonemizeArabic(run, [diacritized]);
    const words: WordPhones[] = [];
    let cur: WordPhones = [];
    for (const x of res.phones) {
      if (x.p === '^' || x.p === '$' || x.word < 0) {
        if (cur.length) {
          words.push(cur);
          cur = [];
        }
        continue;
      }
      cur.push([x.p, x.stress, x.optional ? 1 : 0]);
    }
    if (cur.length) words.push(cur);
    return words;
  }

  async function phonemize(
    text: string,
  ): Promise<{ ids: number[]; stress: number[]; symbols: string[] }> {
    if (typeof text !== 'string' || !text.trim()) throw new Error('text must not be empty');
    const parts = splitPhrases(text);
    if (!parts.length) throw new NothingToPronounce('the text has nothing to pronounce');
    const phraseRuns = parts.map(([p]) => runsOf(p));
    const arRuns = phraseRuns.flatMap((rs) => rs.filter(([k]) => k === 'ar').map(([, t]) => t));
    const diaList = arRuns.length ? await diacritizedRuns(arRuns) : [];
    const dia = new Map<string, string>();
    arRuns.forEach((run, i) => dia.set(run, diaList[i]));

    const symbols: string[] = [BOS];
    const stress: number[] = [0];
    const add = (sym: string, st = 0) => {
      symbols.push(sym);
      stress.push(st);
    };

    parts.forEach(([, punct], partIndex) => {
      const rs = phraseRuns[partIndex];
      let first = true;
      for (const [kind, run, article] of rs) {
        let words: WordPhones[];
        if (kind === 'ar') {
          words = arabicWords(run, dia.get(run) as string);
          const firstWord = run.split(/\s+/)[0];
          if (words.length && firstWord in CONJ) {
            // و / ف standing before an English word: wa / fa
            words[0] = CONJ[firstWord].map((p): [string, number, number] => [p, 0, 0]);
          } else if (
            words.length &&
            !first &&
            firstWord[0] === 'ا' &&
            words[0].length > 1 &&
            words[0][0][0] === 'ʔ'
          ) {
            // hamzat al-wasl inside a phrase: optional (not surfaced in the
            // public API, kept for parity with the Python optional flags)
            words[0][0] = [words[0][0][0], words[0][0][1], 1];
            words[0][1] = [words[0][1][0], words[0][1][1], 1];
          }
        } else {
          words = englishWords(run).map((w) =>
            w.map(([p, s]): [string, number, number] => [p, s, 0]),
          );
          if (words.length && words[0].length && article) {
            const [ph, op] = articlePhones(article[0], article[1], words[0][0][0], first);
            words[0] = [
              ...ph.map((p, i): [string, number, number] => [p, 0, op[i]]),
              ...words[0],
            ];
          }
        }
        for (const w of words) {
          if (!w.length) continue;
          const lastSym = symbols[symbols.length - 1];
          if (lastSym !== BOS && !(PUNCTUATION as readonly string[]).includes(lastSym)) add(SP);
          for (const [p, st] of w) {
            if (PHONE_SET.has(p)) add(p, st);
            else add(UNK);
          }
          first = false;
        }
      }
      if (punct) {
        const lastSym = symbols[symbols.length - 1];
        if (lastSym !== BOS && !(PUNCTUATION as readonly string[]).includes(lastSym)) {
          add(PUNCT_MAP[punct] ?? ',');
        }
      }
    });
    add(EOS);
    if (!symbols.some((s) => PHONE_SET.has(s))) {
      throw new NothingToPronounce('the text has nothing to pronounce');
    }
    return {
      ids: symbols.map((s) => SYMBOL_TO_ID.get(s) as number),
      stress,
      symbols,
    };
  }

  return { phonemize };
}
