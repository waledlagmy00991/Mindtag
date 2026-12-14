// Ported from dizione (tiny-voca English phonemizer), Apache-2.0:
// engine.py, convert.py, align.py, morphology.py, sentence.py,
// homographs.py, g2p.py, tables.py. Dictionary (CMUdict-derived lexicon.tsv)
// + morphology + homograph classifier + small GRU G2P for unknown words.
// Data files are injected as text/binary assets (see phonemize.ts loaders).

import { EN_CONSONANTS, EN_VOWELS } from './symbols';
import { EnNormalizer, EnToken, EnWord, Phone } from './dizioneNormalize';

export type { Phone };
const EN_PHONE_SET = new Set<string>([...EN_CONSONANTS, ...EN_VOWELS]);
const EN_VOWEL_SET = new Set<string>(EN_VOWELS);

// ---- tables.py --------------------------------------------------------------

const COLUMNS = /\t+| {2,}/;

export function tableRows(text: string): Array<[number, string[]]> {
  const out: Array<[number, string[]]> = [];
  text.split('\n').forEach((rawLine, i) => {
    const line = rawLine.trim();
    if (line && !line.startsWith('#')) {
      out.push([i + 1, line.split(COLUMNS).map((c) => c.trim())]);
    }
  });
  return out;
}

type PronEntry = ['arpabet', string[]] | ['phones', Phone[]];

function pronunciationOf(text: string): PronEntry {
  const symbols = text.split(/\s+/).filter(Boolean);
  return isArpabet(symbols) ? ['arpabet', symbols] : ['phones', fromText(text)];
}

function pronunciations(text: string): Map<string, PronEntry> {
  const table = new Map<string, PronEntry>();
  for (const [, columns] of tableRows(text)) {
    if (columns.length !== 2) throw new Error('expected word and pronunciation');
    if (columns[0].split(/\s+/).length === 1) {
      table.set(columns[0].toLowerCase(), pronunciationOf(columns[1]));
    }
  }
  return table;
}

function multiNames(text: string): Map<string, PronEntry[]> {
  const table = new Map<string, PronEntry[]>();
  for (const [, columns] of tableRows(text)) {
    const words = columns[0].toLowerCase().split(/\s+/);
    if (columns.length !== 2 || words.length < 2) continue;
    const parts = columns[1].split('|').map((p) => p.trim());
    if (parts.length !== words.length) throw new Error(`bad name entry ${columns[0]}`);
    table.set(words.join(' '), parts.map(pronunciationOf));
  }
  return table;
}

function mappingOf(text: string): Map<string, string> {
  const table = new Map<string, string>();
  for (const [, columns] of tableRows(text)) {
    table.set(columns[0], columns.length > 1 ? columns[1] : '');
  }
  return table;
}

// ---- convert.py -------------------------------------------------------------

const ARPA_VOWELS = new Set('AA AE AH AO AW AY EH ER EY IH IY OW OY UH UW'.split(' '));
const ARPA_CONS: Record<string, string> = {
  B: 'b', CH: 'tʃ', D: 'd', DH: 'ð', F: 'f', G: 'ɡ', HH: 'h', JH: 'dʒ', K: 'k', L: 'l',
  M: 'm', N: 'n', NG: 'ŋ', P: 'p', R: 'ɹ', S: 's', SH: 'ʃ', T: 't', TH: 'θ', V: 'v',
  W: 'w', Y: 'j', Z: 'z', ZH: 'ʒ',
};
const FULL_VOWELS: Record<string, string> = {
  AA: 'ɑː', AE: 'æ', AH: 'ʌ', AO: 'ɔː', AW: 'aʊ', AY: 'aɪ', EH: 'ɛ', ER: 'ɜː', EY: 'eɪ',
  IH: 'ɪ', IY: 'iː', OW: 'oʊ', OY: 'ɔɪ', UH: 'ʊ', UW: 'uː',
};
const ARPABET = new Set<string>([
  ...Object.keys(ARPA_CONS),
  ...[...ARPA_VOWELS].flatMap((v) => ['0', '1', '2'].map((d) => v + d)),
]);
const SIBILANTS_ARPA = new Set(['S', 'Z', 'SH', 'ZH', 'CH', 'JH']);
const VOWEL_LETTERS = new Set('aeiouy'.split(''));
const FORCE_SPELLINGS = ['forc', 'ford', 'sword', 'worn', 'torn', 'sworn', 'borne', 'shorn', 'pork', 'divorc'];
const PREFIXES_SPELL = ['dis', 'mis', 'un', 'in', 're', 'non', 'over', 'pre'];
const WEAK_PREFIXES = ['be', 'de', 're', 'pre'];
const IRE_ENDINGS = ['ing', 'ings', 'ingly', 'able', 'y', 'er', 'ers', 'est'];

export function isArpabet(symbols: string[]): boolean {
  return symbols.length > 0 && symbols.every((s) => ARPABET.has(s));
}

export function fromText(text: string): Phone[] {
  const phones: Phone[] = [];
  for (const unit of text.split(/\s+/).filter(Boolean)) {
    const stress = unit[0] === 'ˈ' ? 1 : unit[0] === 'ˌ' ? 2 : 0;
    const phone = stress ? unit.slice(1) : unit;
    if (!EN_PHONE_SET.has(phone)) throw new Error(`${phone} is not a phone of the inventory`);
    if (stress && !EN_VOWEL_SET.has(phone)) throw new Error(`stress mark on consonant ${phone}`);
    phones.push([phone, stress]);
  }
  return phones;
}

function arpaBase(symbol: string): string {
  return symbol.replace(/[012]+$/, '');
}

class ConvertWord {
  word: string;
  bases: string[];
  stress: Array<number | null>;
  aligned: boolean;
  runs: string[];
  starts: number[] = [];
  count: number;

  constructor(word: string, arpabet: string[], runs: string[] | null) {
    this.word = word;
    this.bases = arpabet.map(arpaBase);
    this.stress = arpabet.map((s) => ('012'.includes(s[s.length - 1]) ? Number(s[s.length - 1]) : null));
    this.aligned = runs !== null;
    this.runs = runs !== null ? [...runs] : arpabet.map(() => '');
    let position = 0;
    for (const run of this.runs) {
      this.starts.push(position);
      position += run.length;
    }
    this.count = this.bases.length;
  }
  base(i: number): string | null {
    return i >= 0 && i < this.count ? this.bases[i] : null;
  }
  vowel(i: number): boolean {
    return i >= 0 && i < this.count && ARPA_VOWELS.has(this.bases[i]);
  }
  unstressed(i: number): boolean {
    return this.vowel(i) && !this.stress[i];
  }
  letters(i: number): string {
    return [...this.runs[i]].filter((c) => VOWEL_LETTERS.has(c)).join('');
  }
  before(i: number): string {
    return this.aligned ? this.word.slice(0, this.starts[i]) : '';
  }
  after(i: number): string {
    return this.aligned ? this.word.slice(this.starts[i] + this.runs[i].length) : '';
  }
  endsWith(i: number, ...symbols: string[]): boolean {
    const tail = this.bases.slice(i + 1);
    return tail.length === symbols.length && tail.every((s, k) => s === symbols[k]);
  }
  firstVowel(i: number): boolean {
    return !this.bases.slice(0, i).some((b) => ARPA_VOWELS.has(b));
  }
  nextVowelStress(i: number): number | null {
    for (let j = i + 1; j < this.count; j++) {
      if (ARPA_VOWELS.has(this.bases[j])) return this.stress[j];
    }
    return null;
  }
  weakPrefix(i: number): boolean {
    return (
      this.aligned &&
      this.firstVowel(i) &&
      this.letters(i) === 'e' &&
      WEAK_PREFIXES.some((p) => this.word.startsWith(p)) &&
      ['b', 'd', 'r', 'pr'].includes(this.before(i))
    );
  }
}

function northOrForce(w: ConvertWord, i: number, beforeVowel: boolean): string {
  if (!w.aligned) return 'ɔː';
  const spelled = w.letters(i);
  if (['oa', 'oo', 'ou'].includes(spelled)) return 'oː';
  if (spelled !== 'o') return 'ɔː';
  const run = w.runs[i];
  const tail = run.slice(run.indexOf('o') + 1) + w.after(i);
  const rest = tail.slice(1);
  if (!beforeVowel) {
    if (rest.startsWith('e')) return 'oː';
    if (w.before(i).endsWith('p') && rest.startsWith('t')) return 'oː';
    return FORCE_SPELLINGS.some((s) => w.word.includes(s)) ? 'oː' : 'ɔː';
  }
  if (rest.startsWith('r')) return 'ɔː';
  if (
    ['y', 'ies', 'ied', 'a', 'as', 'ah', 'er', 'ers'].includes(rest) ||
    ['ia', 'io', 'iu', 'ing', 'age'].some((p) => rest.startsWith(p))
  ) {
    return 'oː';
  }
  return 'ɔː';
}

function weakI(w: ConvertWord, i: number): string {
  const nxt = w.base(i + 1);
  const nxt2 = w.base(i + 2);
  if (nxt === 'F' && nxt2 === 'AH' && w.base(i + 3) === 'L') return 'i';
  if (
    (nxt === 'T' && nxt2 === 'IY') ||
    (nxt === 'B' && (nxt2 === 'AH' || nxt2 === 'L')) ||
    (nxt === 'F' && nxt2 === 'AY')
  ) {
    return 'ᵻ';
  }
  if (nxt === 'T' && w.endsWith(i, 'T') && ['R', 'ER'].includes(w.base(i - 1) ?? '') && w.word.endsWith('ite')) {
    return 'ᵻ';
  }
  return 'ɪ';
}

function weakE(w: ConvertWord, i: number): string {
  const nxt = w.base(i + 1);
  const prev = w.base(i - 1);
  if (nxt === 'T' && (w.endsWith(i, 'T') || w.endsWith(i, 'T', 'S'))) {
    return prev === 'L' ? 'ə' : prev === 'R' ? 'ᵻ' : 'ɪ';
  }
  if (nxt === 'S' && (w.endsWith(i, 'S', 'T') || w.endsWith(i, 'S', 'T', 'L', 'IY'))) return 'ɪ';
  if (nxt === 'JH') return 'ɪ';
  if (nxt === 'K' && w.base(i + 2) === 'T') return 'ɛ';
  if (nxt === 'D' && w.endsWith(i, 'D')) return 'ɪ';
  return 'ə';
}

function inflection(w: ConvertWord, i: number): boolean {
  if (i + 1 >= w.count || (w.aligned && !(w.runs[i] + w.runs[i + 1]).includes('e'))) return false;
  const nxt = w.base(i + 1);
  const prev = w.base(i - 1);
  if (nxt === 'D' && (prev === 'T' || prev === 'D') && (w.endsWith(i, 'D') || w.endsWith(i, 'D', 'L', 'IY'))) {
    return true;
  }
  return nxt === 'Z' && prev !== null && SIBILANTS_ARPA.has(prev) && w.endsWith(i, 'Z');
}

function firstSyllable(w: ConvertWord, i: number): string | null {
  if (!w.aligned || !w.firstVowel(i) || !w.nextVowelStress(i)) return null;
  const word = w.word;
  if (i === 0 && word.startsWith('e')) {
    if (word.startsWith('ex')) return 'ɛ';
    if (
      'nms'.includes(word[1] ?? '') &&
      word[2] &&
      !VOWEL_LETTERS.has(word[2]) &&
      word[2] !== word[1]
    ) {
      return 'ɛ';
    }
    return 'ɪ';
  }
  if (w.weakPrefix(i)) {
    if (word.startsWith('pre') || (word.startsWith('be') && 'cg'.includes(word[2] ?? ''))) return 'ɪ';
    return 'ᵻ';
  }
  if (
    w.letters(i) === 'i' &&
    word.startsWith('di') &&
    word.length > 3 &&
    !VOWEL_LETTERS.has(word[2]) &&
    word[2] !== 's' &&
    VOWEL_LETTERS.has(word[3])
  ) {
    return 'ᵻ';
  }
  return null;
}

function reduced(w: ConvertWord, i: number): string {
  const name = w.bases[i];
  const spelled = w.letters(i);
  const nxt = w.base(i + 1);
  const prev = w.base(i - 1);
  if (name === 'IH' && nxt === 'NG') return 'ɪ';
  if (inflection(w, i)) return 'ᵻ';
  if (name === 'AH') {
    if (prev === 'Y' && (w.runs[i - 1] + w.runs[i]).includes('u')) return 'ʊ';
    if (i === 0 && w.word.startsWith('a')) return 'ɐ';
    if (i === 0 && nxt === 'N' && w.word.startsWith('un')) return 'ʌ';
    if (spelled === 'a' && PREFIXES_SPELL.includes(w.before(i)) && w.runs[i].startsWith('a')) return 'ɐ';
  }
  const prefix = firstSyllable(w, i);
  if (prefix) return prefix;
  if (
    spelled === 'e' &&
    (nxt === 'K' || nxt === 'G') &&
    w.runs[i + 1].startsWith('x') &&
    w.nextVowelStress(i)
  ) {
    return 'ɛ';
  }
  if (['i', 'ai', 'ui', 'y'].includes(spelled)) return weakI(w, i);
  if (spelled === 'e') return weakE(w, i);
  if (spelled === 'a') {
    if (nxt === 'JH' || (nxt === 'N' && w.base(i + 2) === 'JH')) return 'ɪ';
    if (nxt === 'S' && w.endsWith(i, 'S') && w.word.endsWith('ace')) return 'ɪ';
    if (name === 'IH' && !(nxt === 'T' && w.endsWith(i, 'T'))) return 'ɪ';
    return 'ə';
  }
  if (name === 'AH' && nxt === 'M' && w.endsWith(i, 'M') && w.word.endsWith('ome')) return 'ʌ';
  return name === 'IH' && !['o', 'u', 'ou'].includes(spelled) ? 'ɪ' : 'ə';
}

function unstressedIy(w: ConvertWord, i: number): Phone {
  const nxt = w.base(i + 1);
  if (nxt === null || w.endsWith(i, 'Z') || w.endsWith(i, 'D')) return ['i', 0];
  if (w.vowel(i + 1)) {
    return [nxt === 'IH' && w.base(i + 2) === 'NG' ? 'i' : 'ɪ', 0];
  }
  if (w.weakPrefix(i)) return w.nextVowelStress(i) === 1 ? ['ᵻ', 0] : ['iː', 2];
  return ['ɪ', 0];
}

function flap(out: Phone[]): void {
  for (let k = 1; k < out.length - 1; k++) {
    if (out[k][0] !== 't') continue;
    const before = out[k - 1][0];
    const [after, stress] = out[k + 1];
    if (
      (!EN_VOWEL_SET.has(before) && before !== 'ɹ') ||
      before === 'n̩' ||
      before === 'əl' ||
      !EN_VOWEL_SET.has(after) ||
      after === 'n̩'
    ) {
      continue;
    }
    const finalO =
      after === 'oʊ' && (k + 2 === out.length || (k + 3 === out.length && out[k + 2][0] === 'z'));
    if (stress && !finalO) continue;
    if ((after === 'ə' || after === 'ɚ') && k + 2 < out.length && out[k + 2][0] === 'n') continue;
    out[k] = ['ɾ', out[k][1]];
  }
}

function settleStressInPlace(out: Phone[]): void {
  const vowels = out.map((p, k) => (EN_VOWEL_SET.has(p[0]) ? k : -1)).filter((k) => k >= 0);
  const primaries = vowels.filter((k) => out[k][1] === 1);
  for (const k of primaries.slice(0, -1)) out[k] = [out[k][0], 2];
  vowels.forEach((k, position) => {
    if (out[k][1] !== 2) return;
    const neighbours = [position - 1, position + 1]
      .filter((p) => p >= 0 && p < vowels.length)
      .map((p) => vowels[p]);
    if (neighbours.some((n) => out[n][1] === 1)) out[k] = [out[k][0], 0];
  });
}

export function settleStress(phones: Phone[]): Phone[] {
  const out = phones.map((p): Phone => [p[0], p[1]]);
  settleStressInPlace(out);
  return out;
}

export function convertArpabet(word: string, arpabet: string[], runs: string[] | null = null): Phone[] {
  const w = new ConvertWord(word, arpabet, runs);
  const out: Phone[] = [];
  const emit = (phone: string, stress = 0) => out.push([phone, stress || 0]);
  let i = 0;
  while (i < w.count) {
    const name = w.bases[i];
    const stress = w.stress[i] ?? 0;
    const nxt = w.base(i + 1);
    if (!ARPA_VOWELS.has(name)) {
      if (
        name === 'Y' &&
        nxt === 'AH' &&
        w.unstressed(i + 1) &&
        ['N', 'L'].includes(w.base(i - 1) ?? '') &&
        w.base(i + 2) !== 'L' &&
        (!w.aligned || (w.runs[i] + w.runs[i + 1]).includes('i'))
      ) {
        emit('iə');
        i += 2;
        continue;
      }
      emit(ARPA_CONS[name]);
      i += 1;
      continue;
    }
    const beforeVowel = w.vowel(i + 2);
    if (name === 'ER') {
      emit(stress ? 'ɜː' : 'ɚ', stress);
      if (nxt === 'R') i += 1;
      if (w.vowel(i + 1)) emit('ɹ');
    } else if (nxt === 'R' && name === 'AW') {
      emit('aʊ', stress);
      emit('ɚ');
      if (beforeVowel) emit('ɹ');
      i += 1;
    } else if (nxt === 'R' && ['AA', 'AO', 'IH', 'IY', 'EH', 'UH', 'UW', 'AY'].includes(name)) {
      let quality: string;
      let single: string;
      if (name === 'AA') {
        quality = 'ɑː';
        single = 'ɑːɹ';
      } else if (name === 'AO') {
        quality = northOrForce(w, i, beforeVowel);
        single = quality + 'ɹ';
      } else if (name === 'IH' || name === 'IY') {
        quality = stress && ['e', 'eo'].includes(w.letters(i)) ? 'iə' : 'ɪ';
        single = 'ɪɹ';
      } else if (name === 'EH') {
        const doubled =
          (w.runs[i + 1] + w.after(i + 1)).startsWith('rr') ||
          (w.runs[i].endsWith('r') && w.runs[i + 1].startsWith('r'));
        quality = w.letters(i) === 'a' && doubled ? 'æ' : 'ɛ';
        single = 'ɛɹ';
      } else if (name === 'UH' || name === 'UW') {
        quality = single = 'ʊɹ';
      } else {
        quality = !w.aligned || IRE_ENDINGS.includes(w.after(i + 1)) ? 'aɪɚ' : 'aɪ';
        single = 'aɪɚ';
      }
      if (beforeVowel) {
        emit(quality, stress);
        emit('ɹ');
      } else emit(single, stress);
      i += 1;
    } else if (name === 'AY' && nxt === 'ER' && w.unstressed(i + 1) && w.runs[i + 1] === 'er' && w.runs[i] !== 'i') {
      emit('aɪ', stress);
    } else if (name === 'AY' && nxt === 'ER' && w.unstressed(i + 1)) {
      emit('aɪɚ', stress);
      i += 1;
      if (w.vowel(i + 1)) emit('ɹ');
    } else if (name === 'AY' && nxt === 'AH' && w.unstressed(i + 1)) {
      emit('aɪə', stress);
      i += 1;
    } else if (name === 'IY' && nxt === 'AH' && w.unstressed(i + 1) && !w.weakPrefix(i)) {
      const after = w.base(i + 2);
      if (
        stress !== 1 &&
        (['L', 'D', 'T'].includes(after ?? '') || (after === 'N' && w.base(i + 3) === 'S'))
      ) {
        emit('ɪ');
      } else {
        emit('iə', stress);
        i += 1;
      }
    } else if (
      !stress &&
      name === 'AH' &&
      nxt === 'N' &&
      w.base(i - 1) === 'T' &&
      w.base(i + 2) !== 'T' &&
      out.length >= 2 &&
      out[out.length - 1][0] === 't' &&
      EN_VOWEL_SET.has(out[out.length - 2][0]) &&
      out[out.length - 2][1]
    ) {
      out[out.length - 1] = ['ʔ', out[out.length - 1][1]];
      emit('n̩');
      i += 1;
    } else if (
      !stress &&
      name === 'AH' &&
      nxt === 'W' &&
      w.base(i + 2) === 'AH' &&
      w.unstressed(i + 2) &&
      (w.runs[i] + w.runs[i + 1]).includes('u')
    ) {
      emit('uː');
      i += 1;
    } else if (!stress && name === 'AH' && nxt === 'L' && i > 0 && !(w.vowel(i + 2) && w.stress[i + 2])) {
      if (w.letters(i) === 'i' && w.vowel(i + 2)) emit('ɪ');
      else if (w.base(i - 1) === 'Y' && (w.runs[i - 1] + w.runs[i]).includes('u')) emit('ʊ');
      else {
        emit('əl');
        i += 1;
      }
    } else if (!stress && (name === 'AH' || name === 'IH')) {
      emit(reduced(w, i));
    } else if (name === 'IY' && (!stress || (stress === 2 && nxt === null))) {
      const [phone, st] = unstressedIy(w, i);
      emit(phone, st);
    } else if (!stress && name === 'AE' && i === 0 && (w.word.startsWith('ad') || w.word.startsWith('acc')) && (nxt === 'D' || nxt === 'K')) {
      emit('ɐ');
    } else if (!stress && name === 'ER') {
      emit('ɚ');
    } else if (
      (name === 'AA' || name === 'AO') &&
      w.letters(i) === 'a' &&
      (w.before(i).endsWith('w') || w.before(i).endsWith('qu')) &&
      nxt === 'N'
    ) {
      emit('ɔ', stress);
    } else if (name === 'AO' && w.letters(i) === 'o') {
      emit('ɔ', stress);
    } else {
      emit(FULL_VOWELS[name], stress);
    }
    i += 1;
  }
  flap(out);
  for (let k = 0; k < out.length - 1; k++) {
    if (out[k][0] === 'n' && (out[k + 1][0] === 'k' || out[k + 1][0] === 'ɡ')) {
      out[k] = ['ŋ', out[k][1]];
    }
  }
  settleStressInPlace(out);
  return out;
}

// ---- align.py ---------------------------------------------------------------

const MAX_RUN = 4;
const UNSEEN = -14.0;

export class Aligner {
  private table: Record<string, Record<string, number>>;
  constructor(table: Record<string, Record<string, number>>) {
    this.table = table;
  }
  private score(phone: string, run: string): number {
    const known = this.table[phone];
    const value = known ? known[run] : undefined;
    return value !== undefined ? value : UNSEEN - 2.0 * Math.abs(run.length - 1);
  }
  align(word: string, phonesIn: string[]): string[] | null {
    const phones = phonesIn.map(arpaBase);
    const letters = word.length;
    const count = phones.length;
    if (!count || letters > MAX_RUN * count) return null;
    const low = -1e18;
    const best: number[][] = Array.from({ length: count + 1 }, () => new Array(letters + 1).fill(low));
    const step: number[][] = Array.from({ length: count + 1 }, () => new Array(letters + 1).fill(0));
    best[0][0] = 0.0;
    for (let j = 1; j <= count; j++) {
      const phone = phones[j - 1];
      for (let i = 0; i <= letters; i++) {
        for (let k = 0; k <= Math.min(MAX_RUN, i); k++) {
          if (best[j - 1][i - k] > low) {
            const value = best[j - 1][i - k] + this.score(phone, word.slice(i - k, i));
            if (value > best[j][i]) {
              best[j][i] = value;
              step[j][i] = k;
            }
          }
        }
      }
    }
    if (best[count][letters] <= low) return null;
    const runs: string[] = [];
    let i = letters;
    for (let j = count; j >= 1; j--) {
      const k = step[j][i];
      runs.push(word.slice(i - k, i));
      i -= k;
    }
    return runs.reverse();
  }
}

// ---- morphology.py ----------------------------------------------------------

const SHORT_STEM = /(?:^|[^aeiou])[aeiou](?:[bcdfgklmnprstvz]|th)$/;
const SIBILANT = new Set(['s', 'z', 'ʃ', 'ʒ', 'tʃ', 'dʒ']);
const VOICELESS_M = new Set(['p', 't', 'k', 'f', 'θ', 'ʔ']);
const SPLIT_R: Record<string, string> = { 'ɑːɹ': 'ɑː', 'ɔːɹ': 'ɔː', 'oːɹ': 'oː', 'ɪɹ': 'ɪ', 'ɛɹ': 'ɛ' };
const RHOTIC_M = new Set(['ɚ', 'ɜː', 'aɪɚ', 'ʊɹ']);
const CONSONANT_LETTERS = new Set('bcdfghjklmnpqrstvwxz'.split(''));
const P = (...phones: string[]): Phone[] => phones.map((p): Phone => [p, 0]);

const ENDINGS: Array<[string, Phone[]]> = [
  ['fully', P('f', 'əl', 'i')], ['lessly', P('l', 'ə', 's', 'l', 'i')], ['ness', P('n', 'ə', 's')],
  ['less', P('l', 'ə', 's')], ['ments', P('m', 'ə', 'n', 't', 's')], ['ment', P('m', 'ə', 'n', 't')],
  ['ful', P('f', 'əl')], ['ship', [['ʃ', 0], ['ɪ', 2], ['p', 0]]], ['hood', [['h', 0], ['ʊ', 2], ['d', 0]]],
  ['like', [['l', 0], ['aɪ', 2], ['k', 0]]], ['dom', P('d', 'ə', 'm')], ['ish', P('ɪ', 'ʃ')],
  ['able', P('ə', 'b', 'əl')], ['ism', P('ɪ', 'z', 'ə', 'm')], ['ist', P('ɪ', 's', 't')],
  ['wards', P('w', 'ɚ', 'd', 'z')], ['ward', P('w', 'ɚ', 'd')], ['age', P('ɪ', 'dʒ')],
  ['ers', P('ɚ', 'z')], ['er', P('ɚ')], ['est', P('ɪ', 's', 't')], ['y', P('i')],
];
const PREFIXES_M: Array<[string, [Phone[], Phone[]]]> = [
  ['under', [[['ʌ', 2], ['n', 0], ['d', 0], ['ɚ', 0]], [['ʌ', 2], ['n', 0], ['d', 0], ['ɚ', 0]]]],
  ['over', [[['oʊ', 2], ['v', 0], ['ɚ', 0]], [['oʊ', 2], ['v', 0], ['ɚ', 0]]]],
  ['anti', [[['æ', 2], ['n', 0], ['t', 0], ['i', 0]], [['æ', 2], ['n', 0], ['t', 0], ['i', 0]]]],
  ['semi', [[['s', 0], ['ɛ', 2], ['m', 0], ['i', 0]], [['s', 0], ['ɛ', 2], ['m', 0], ['i', 0]]]],
  ['non', [[['n', 0], ['ɑː', 2], ['n', 0]], [['n', 0], ['ɑː', 2], ['n', 0]]]],
  ['out', [[['aʊ', 2], ['t', 0]], [['aʊ', 2], ['t', 0]]]],
  ['dis', [P('d', 'ɪ', 's'), [['d', 0], ['ɪ', 2], ['s', 0]]]],
  ['mis', [P('m', 'ɪ', 's'), [['m', 0], ['ɪ', 2], ['s', 0]]]],
  ['un', [P('ʌ', 'n'), [['ʌ', 2], ['n', 0]]]],
  ['in', [P('ɪ', 'n'), [['ɪ', 2], ['n', 0]]]],
  ['re', [P('ɹ', 'ᵻ'), [['ɹ', 0], ['iː', 2]]]],
  ['pre', [[['p', 0], ['ɹ', 0], ['iː', 2]], [['p', 0], ['ɹ', 0], ['iː', 2]]]],
];
const BRITISH: Array<[string, string]> = [
  ['isation', 'ization'], ['ising', 'izing'], ['ised', 'ized'], ['ises', 'izes'], ['ise', 'ize'],
  ['yse', 'yze'], ['our', 'or'], ['ourable', 'orable'], ['ours', 'ors'], ['oured', 'ored'],
  ['ouring', 'oring'], ['tre', 'ter'], ['tres', 'ters'], ['bre', 'ber'], ['ence', 'ense'],
  ['ogue', 'og'], ['mme', 'm'], ['lled', 'led'], ['lling', 'ling'], ['ller', 'ler'],
  ['oul', 'ol'], ['ae', 'e'], ['enqui', 'inqui'],
];

export function joinPhones(stemIn: Phone[], ending: Phone[]): Phone[] {
  const stem = stemIn.map((p): Phone => [p[0], p[1]]);
  if (!stem.length || !ending.length) return [...stem, ...ending];
  const [last, stress] = stem[stem.length - 1];
  const [first, firstStress] = ending[0];
  if (EN_VOWEL_SET.has(first)) {
    if (last in SPLIT_R) stem.splice(stem.length - 1, 1, [SPLIT_R[last], stress], ['ɹ', 0]);
    else if (RHOTIC_M.has(last)) stem.push(['ɹ', 0]);
    else if (
      last === 't' &&
      stem.length > 1 &&
      (EN_VOWEL_SET.has(stem[stem.length - 2][0]) || stem[stem.length - 2][0] === 'ɹ') &&
      !firstStress &&
      !(first === 'ə' && ending.length > 1 && ending[1][0] === 'n')
    ) {
      stem[stem.length - 1] = ['ɾ', 0];
    } else if (last === 'i') {
      stem[stem.length - 1] = first !== 'ɪ' ? ['ɪ', stress] : ['i', stress];
    }
  } else if (last === 'i' && ['n', 'l', 'f', 'm'].includes(first)) {
    stem[stem.length - 1] = ['ɪ', stress];
  } else if (last === 'n' && (first === 'k' || first === 'ɡ')) {
    stem[stem.length - 1] = ['ŋ', 0];
  }
  return [...stem, ...ending];
}

export function pluralPhones(stem: Phone[]): Phone[] {
  const last = stem[stem.length - 1][0];
  return joinPhones(stem, SIBILANT.has(last) ? P('ᵻ', 'z') : VOICELESS_M.has(last) ? P('s') : P('z'));
}

function pastPhones(stem: Phone[]): Phone[] {
  const last = stem[stem.length - 1][0];
  if (['t', 'd', 'ɾ'].includes(last)) return joinPhones(stem, P('ᵻ', 'd'));
  return joinPhones(stem, VOICELESS_M.has(last) || ['s', 'ʃ', 'tʃ'].includes(last) ? P('t') : P('d'));
}

function adverbPhones(stem: Phone[]): Phone[] {
  const last = stem[stem.length - 1][0];
  return joinPhones(stem, last === 'əl' || last === 'l' ? P('i') : P('l', 'i'));
}

function stemsOf(body: string): string[] {
  const out = [body];
  if (body.length > 2 && body[body.length - 1] === body[body.length - 2] && CONSONANT_LETTERS.has(body[body.length - 1])) {
    out.push(body.slice(0, -1));
  }
  if (body && (CONSONANT_LETTERS.has(body[body.length - 1]) || body.endsWith('u'))) {
    const single = SHORT_STEM.test(body);
    if (single) out.unshift(body + 'e');
    else out.push(body + 'e');
  }
  if (body.endsWith('i') && body.length > 2) out.push(body.slice(0, -1) + 'y');
  return out;
}

function secondary(phones: Phone[]): Phone[] {
  return phones.map(([p, s]): Phone => [p, s === 1 ? 2 : s]);
}

export function compoundPhones(first: Phone[], second: Phone[]): Phone[] {
  return joinPhones(first, secondary(second));
}

type Lookup = (spelling: string) => Phone[] | null;

export function derivePhones(
  word: string,
  lookup: Lookup,
  partIn?: Lookup,
  depth = 0,
): Phone[] | null {
  const part = partIn ?? lookup;
  const stem = (spelling: string): Phone[] | null => {
    if (spelling.length < 2) return null;
    return lookup(spelling) ?? (depth < 2 ? derivePhones(spelling, lookup, part, depth + 1) : null);
  };
  const first = (
    candidates: string[],
    build: (found: Phone[]) => Phone[] | null,
  ): Phone[] | null => {
    for (const spelling of candidates) {
      const found = stem(spelling);
      if (found) return build(found);
    }
    return null;
  };

  if (word.endsWith("'s")) return first([word.slice(0, -2)], pluralPhones);
  if (word.endsWith("s'")) return first([word.slice(0, -1)], (f) => f);
  if (word.endsWith('ies') && word.length > 4) {
    const found = first([word.slice(0, -3) + 'y'], pluralPhones);
    if (found) return found;
  }
  if (word.endsWith('ves') && word.length > 4) {
    const found = first([word.slice(0, -3) + 'f', word.slice(0, -3) + 'fe'], (f) =>
      f[f.length - 1][0] === 'f' ? joinPhones([...f.slice(0, -1), ['v', 0]], P('z')) : null,
    );
    if (found) return found;
  }
  if (word.endsWith('es') && word.length > 3) {
    const found = first('sxzh'.includes(word[word.length - 3]) ? [word.slice(0, -2)] : [], pluralPhones);
    if (found) return found;
  }
  if (word.endsWith('s') && !/(ss|us|is)$/.test(word) && word.length > 3) {
    const found = first([word.slice(0, -1)], pluralPhones);
    if (found) return found;
  }
  if (word.endsWith('ied') && word.length > 4) {
    const found = first([word.slice(0, -3) + 'y'], pastPhones);
    if (found) return found;
  }
  if (word.endsWith('ed') && word.length > 3) {
    const found = first(stemsOf(word.slice(0, -2)), pastPhones);
    if (found) return found;
  }
  if (word.endsWith('ing') && word.length > 4) {
    const found = first(stemsOf(word.slice(0, -3)), (f) => joinPhones(f, P('ɪ', 'ŋ')));
    if (found) return found;
  }
  if (word.endsWith('ily') && word.length > 4) {
    const found = first([word.slice(0, -3) + 'y'], adverbPhones);
    if (found) return found;
  }
  if (word.endsWith('ly') && word.length > 3) {
    const found = first(
      word.endsWith('bly') || word.endsWith('ply')
        ? [word.slice(0, -2), word.slice(0, -2) + 'le', word.slice(0, -1) + 'e']
        : [word.slice(0, -2)],
      adverbPhones,
    );
    if (found) return found;
  }
  for (const [spelling, phones] of ENDINGS) {
    if (word.endsWith(spelling) && word.length - spelling.length > 2) {
      const body = word.slice(0, -spelling.length);
      if (spelling === 'y' && !CONSONANT_LETTERS.has(body[body.length - 1])) continue;
      const vowelFirst = EN_VOWEL_SET.has(phones[0][0]);
      const candidates = vowelFirst
        ? stemsOf(body)
        : body.endsWith('i')
          ? [body.slice(0, -1) + 'y', body]
          : [body];
      const found = first(candidates, (f) => joinPhones(f, phones));
      if (found) return found;
    }
  }
  for (const [spelling, [plain, stressed]] of PREFIXES_M) {
    if (word.startsWith(spelling) && word.length - spelling.length > 2) {
      const found = stem(word.slice(spelling.length));
      if (found) {
        const vowels = found.filter(([p]) => EN_VOWEL_SET.has(p)).map(([, s]) => s);
        const head = vowels.length && vowels[0] === 1 ? plain : stressed;
        return joinPhones(head, found);
      }
    }
  }
  for (const [oldSpelling, newSpelling] of BRITISH) {
    if (word.includes(oldSpelling)) {
      const found = stem(word.replace(oldSpelling, newSpelling));
      if (found) return found;
    }
  }
  if (depth === 0) {
    let best: [number, Phone[], Phone[]] | null = null;
    const tail = (spelling: string): Phone[] | null => {
      let found = part(spelling);
      if (
        found === null &&
        spelling.endsWith('s') &&
        !/(ss|us|is)$/.test(spelling) &&
        spelling.length > 3
      ) {
        const single = part(spelling.slice(0, -1));
        found = single ? (lookup(spelling) ?? pluralPhones(single)) : null;
      }
      return found;
    };
    for (let cut = 4; cut < word.length - 3; cut++) {
      const left = part(word.slice(0, cut));
      const right = tail(word.slice(cut));
      if (left && right) {
        const score = Math.min(cut, word.length - cut);
        if (best === null || score > best[0]) best = [score, left, right];
      }
    }
    if (best) return compoundPhones(best[1], best[2]);
  }
  return null;
}

// ---- sentence.py ------------------------------------------------------------

const SPLIT_S: Record<string, string> = {
  'ɑːɹ': 'ɑː', 'ɔːɹ': 'ɔː', 'oːɹ': 'oː', 'ɪɹ': 'ɪ', 'ɛɹ': 'ɛ', 'ʊɹ': 'ʊ',
};
const RHOTIC_S = new Set(['ɚ', 'ɜː', 'aɪɚ']);
const NO_LINK_BEFORE = new Set(['and', 'or', 'if']);
const FLAP_BEFORE_VOWEL = new Set(['it', 'at']);

export interface Unit {
  word: string;
  phones: Phone[];
  kind: string; // stress class of function_words.txt; 'c' = as given
  final: Phone[] | null;
  attach: boolean;
  source: string;
}

function unstress(phones: Phone[]): Phone[] {
  return phones.map(([p]): Phone => [p, 0]);
}

export function promote(phones: Phone[]): Phone[] {
  const marks = phones.map(([, s]) => s);
  if (marks.includes(1)) return phones.map((p): Phone => [p[0], p[1]]);
  let target: number | undefined;
  if (marks.includes(2)) target = marks.length - 1 - [...marks].reverse().indexOf(2);
  else {
    const idx = phones.findIndex(([p]) => EN_VOWEL_SET.has(p));
    target = idx >= 0 ? idx : undefined;
  }
  return phones.map(([p, s], i): Phone => [p, i === target ? 1 : s]);
}

function stressClause(units: Unit[]): void {
  let primaryFollows = false;
  for (let index = units.length - 1; index >= 0; index--) {
    const unit = units[index];
    const promoted = (): Phone[] => (unit.final !== null ? unit.final : promote(unit.phones));
    let phones: Phone[];
    if (unit.kind === 'u') phones = unstress(unit.phones);
    else if (unit.kind === 'uf') phones = index === units.length - 1 ? promoted() : unstress(unit.phones);
    else if (unit.kind === 'ur') phones = primaryFollows ? unstress(unit.phones) : promoted();
    else if (unit.kind === 's') phones = primaryFollows ? unit.phones : promoted();
    else if (unit.kind === 'si') {
      phones = !primaryFollows ? promoted() : index === 0 ? unit.phones : unstress(unit.phones);
    } else if (unit.kind === 'pf') phones = index === units.length - 1 ? promoted() : unit.phones;
    else phones = unit.phones;
    unit.phones = phones.map((p): Phone => [p[0], p[1]]);
    primaryFollows = primaryFollows || unit.phones.some(([, s]) => s === 1);
  }
  if (units.length && !units.some((u) => u.phones.some(([, s]) => s !== 0))) {
    for (const unit of [...units].reverse()) {
      if (unit.phones.some(([p]) => EN_VOWEL_SET.has(p))) {
        unit.phones = promote(unit.phones);
        break;
      }
    }
  }
}

function joinClause(units: Unit[]): void {
  for (let idx = 0; idx < units.length - 1; idx++) {
    const unit = units[idx];
    const following = units[idx + 1];
    if (!unit.phones.length || !following.phones.length || !EN_VOWEL_SET.has(following.phones[0][0])) {
      continue;
    }
    const [last, stress] = unit.phones[unit.phones.length - 1];
    const lastWord = unit.word.split(' ').pop() as string;
    const firstWord = following.word.split(' ')[0];
    if (lastWord === 'the' && last === 'ə') {
      unit.phones = [...unit.phones.slice(0, -1), ['ɪ', stress]];
    } else if (lastWord === 'to' && last === 'ə') {
      unit.phones = [...unit.phones.slice(0, -1), ['ʊ', stress]];
    } else if (NO_LINK_BEFORE.has(firstWord)) {
      continue;
    } else if (last in SPLIT_S) {
      unit.phones = [...unit.phones.slice(0, -1), [SPLIT_S[last], stress], ['ɹ', 0]];
    } else if (RHOTIC_S.has(last)) {
      unit.phones = [...unit.phones, ['ɹ', 0]];
    } else if (
      last === 't' &&
      FLAP_BEFORE_VOWEL.has(unit.word) &&
      unit.phones.length > 1 &&
      EN_VOWEL_SET.has(unit.phones[unit.phones.length - 2][0])
    ) {
      unit.phones = [...unit.phones.slice(0, -1), ['ɾ', 0]];
    }
  }
}

function groupsOf(units: Unit[]): Phone[][] {
  const out: Phone[][] = [];
  for (const unit of units) {
    if (unit.attach && out.length) out[out.length - 1] = [...out[out.length - 1], ...unit.phones];
    else out.push([...unit.phones]);
  }
  return out.filter((group) => group.length > 0);
}

// ---- homographs.py ----------------------------------------------------------

const CLASSES: Array<[string, string]> = [
  ['TO', 'to'],
  ['DET', 'the a an this that these those every each no some any another such what which whose'],
  ['POSS', 'my your his her its our their'],
  ['SUBJ', 'i you he she it we they who'],
  ['OBJ', 'me him us them'],
  ['MODAL', "will would shall should can could may might must 'll 'd won't can't cannot couldn't shouldn't wouldn't let's please"],
  ['DO', "do does did don't doesn't didn't"],
  ['BE', "am is are was were be been being isn't aren't wasn't weren't i'm you're we're they're he's she's it's that's there's"],
  ['HAVE', "have has had having haven't hasn't hadn't i've you've we've they've"],
  ['NEG', 'not never'],
  ['PREP', 'of in on at by for from with into onto over under about after before between through during without within against among around across behind beside near upon toward towards as than like'],
  ['CONJ', 'and or but nor so yet if because although though while when where unless until since whether'],
  ['ADV', 'very too quite rather more most less least also just only even still always often sometimes usually again now then here there soon already almost'],
];
const TAG = new Map<string, string>();
for (const [name, words] of CLASSES) for (const w of words.split(' ')) TAG.set(w, name);
const SENTENCE_END = new Set(['.', '?', '!']);
const WINDOW = 6;

function tagOf(token: string): string {
  if (token === '<s>' || token === '</s>') return token;
  if (!/[A-Za-z]/.test(token[0])) return /[0-9]/.test(token[0]) ? 'NUM' : 'PUNCT';
  const lower = token.toLowerCase();
  const known = TAG.get(lower);
  if (known) return known;
  for (const [ending, name] of [["'s", 'POS'], ['ly', 'LY'], ['ing', 'ING'], ['ed', 'ED']] as const) {
    if (lower.endsWith(ending) && lower.length > ending.length + 1) return name;
  }
  if (lower.endsWith('s') && !lower.endsWith('ss') && lower.length > 3) return 'S';
  return /[A-Z]/.test(token[0]) ? 'CAP' : 'W';
}

function homographFeatures(tokens: string[], index: number): string[] {
  const at = (offset: number): string => {
    const position = index + offset;
    return position >= 0 && position < tokens.length ? tokens[position] : offset < 0 ? '<s>' : '</s>';
  };
  const p2 = at(-2);
  const p1 = at(-1);
  const n1 = at(1);
  const n2 = at(2);
  const tp2 = tagOf(p2);
  const tp1 = tagOf(p1);
  const tn1 = tagOf(n1);
  const tn2 = tagOf(n2);
  const out = [
    'tp1=' + tp1, 'tp2=' + tp2, 'tn1=' + tn1, 'tn2=' + tn2,
    'tp2p1=' + tp2 + '+' + tp1, 'tp1n1=' + tp1 + '+' + tn1, 'tn1n2=' + tn1 + '+' + tn2,
  ];
  if (index === 0) out.push('first');
  else if (/[A-Z]/.test(tokens[index][0])) out.push('cap');
  out.push('p1=' + p1.toLowerCase(), 'p2=' + p2.toLowerCase(), 'n1=' + n1.toLowerCase(), 'n2=' + n2.toLowerCase());
  const target = tokens[index].toLowerCase();
  const nearby = new Set(
    tokens
      .slice(Math.max(0, index - WINDOW), index + WINDOW + 1)
      .filter((t) => /[A-Za-z]/.test(t[0]))
      .map((t) => t.toLowerCase()),
  );
  nearby.delete(target);
  for (const w of [...nearby].sort()) out.push('w=' + w);
  return out;
}

function sharedFeatures(names: string[]): string[] {
  return names.filter((n) => n[0] === 't' || n === 'first' || n === 'cap');
}

function sentenceOf(tokens: string[], index: number): [string[], number] {
  let start = index;
  while (start > 0 && !SENTENCE_END.has(tokens[start - 1])) start -= 1;
  let end = index;
  while (end < tokens.length && !SENTENCE_END.has(tokens[end])) end += 1;
  return [tokens.slice(start, end + 1), index - start];
}

const SKIP_FOR_BEFORE = new Set(['ADV', 'NEG', 'LY']);
const SKIP_FOR_AUX = new Set([...SKIP_FOR_BEFORE, 'SUBJ', 'OBJ', 'DET', 'POSS']);

function leftOf(tokens: string[], index: number, skip: Set<string>): string {
  for (let position = index - 1; position > Math.max(index - 6, -1); position--) {
    const token = tokens[position];
    if (skip.has(tagOf(token))) continue;
    const lower = token.toLowerCase();
    return lower.endsWith("'ll") ? 'will' : lower.endsWith("'ve") ? 'have' : lower;
  }
  return '<s>';
}

type HomographRules = Map<string, Array<[string, Array<[string, Set<string>]>]>>;

function readHomographRules(text: string): HomographRules {
  const rules: HomographRules = new Map();
  for (const [, columns] of tableRows(text)) {
    if (columns.length !== 3) throw new Error('homograph_rules: expected word, sense, conditions');
    const conditions: Array<[string, Set<string>]> = [];
    for (const part of columns[2].split(';')) {
      const trimmed = part.trim();
      const colon = trimmed.indexOf(':');
      const name = colon >= 0 ? trimmed.slice(0, colon) : trimmed;
      const words = colon >= 0 ? trimmed.slice(colon + 1) : '';
      if (
        !['aux', 'before', 'next', 'near', 'first', 'joined'].includes(name) ||
        (name === 'first') === !!words.trim()
      ) {
        throw new Error(`homograph_rules: bad condition ${trimmed}`);
      }
      conditions.push([name, new Set(words.split(/\s+/).filter(Boolean))]);
    }
    const list = rules.get(columns[0]) ?? [];
    list.push([columns[1], conditions]);
    rules.set(columns[0], list);
  }
  return rules;
}

function ruleHolds(
  condition: string,
  words: Set<string>,
  tokens: string[],
  index: number,
  joined = false,
): boolean {
  if (condition === 'first') return index === 0;
  if (condition === 'joined') return joined && index > 0 && words.has(tokens[index - 1].toLowerCase());
  if (condition === 'aux') return words.has(leftOf(tokens, index, SKIP_FOR_AUX));
  if (condition === 'before') return words.has(leftOf(tokens, index, SKIP_FOR_BEFORE));
  if (condition === 'next') {
    return words.has(index + 1 < tokens.length ? tokens[index + 1].toLowerCase() : '</s>');
  }
  return tokens
    .slice(Math.max(0, index - WINDOW), index + WINDOW + 1)
    .some((t) => words.has(t.toLowerCase()));
}

interface HomographSense {
  id: string;
  role: string;
  phones: string;
}
interface HomographEntry {
  senses: HomographSense[];
  model:
    | { kind: 'noun-verb'; bias: number; weights: Record<string, number> }
    | { kind: string; bias: number[]; weights: Array<Record<string, number>> };
}

export class Homographs {
  private words: Record<string, HomographEntry>;
  private pooled: { bias: number; weights: Record<string, number> };
  private pluralBases: Set<string>;
  private rules: HomographRules;

  constructor(data: unknown, rulesText: string) {
    const parsed = data as {
      words: Record<string, HomographEntry>;
      pooled: { bias: number; weights: Record<string, number> };
      plural_bases?: string[];
    };
    this.words = parsed.words;
    this.pooled = parsed.pooled;
    this.pluralBases = new Set(parsed.plural_bases ?? []);
    this.rules = readHomographRules(rulesText);
  }

  covers(word: string): boolean {
    return word in this.words || (word.endsWith('s') && this.pluralBases.has(word.slice(0, -1)));
  }

  /** (phones as text, needs the -s ending) */
  pronounce(word: string, tokens: string[], index: number, joined = false): [string, boolean] {
    if (word in this.words) return [this.choose(word, tokens, index, joined).phones, false];
    const entry = this.words[word.slice(0, -1)];
    const adjective = entry.senses.find((s) => s.role === 'n');
    if (adjective && adjective.id === 'adj') {
      return [(entry.senses.find((s) => s.role === 'v') as HomographSense).phones, true];
    }
    return [this.choose(word.slice(0, -1), tokens, index, joined).phones, true];
  }

  private scores(word: string, tokens: string[], index: number): number[] {
    const entry = this.words[word];
    const [sentence, position] = sentenceOf(tokens, index);
    const names = homographFeatures(sentence, position);
    const model = entry.model;
    if (model.kind === 'noun-verb') {
      const m = model as { bias: number; weights: Record<string, number> };
      let verb =
        this.pooled.bias +
        sharedFeatures(names).reduce((sum, n) => sum + (this.pooled.weights[n] ?? 0), 0);
      verb += m.bias + names.reduce((sum, n) => sum + (m.weights[n] ?? 0), 0);
      return entry.senses.map((sense) => (sense.role === 'v' ? verb : -verb));
    }
    const m = model as { bias: number[]; weights: Array<Record<string, number>> };
    return m.bias.map(
      (bias, i) => bias + names.reduce((sum, n) => sum + (m.weights[i][n] ?? 0), 0),
    );
  }

  private choose(word: string, tokens: string[], index: number, joined = false): HomographSense {
    const entry = this.words[word];
    const [sentence, position] = sentenceOf(tokens, index);
    for (const [sense, conditions] of this.rules.get(word) ?? []) {
      if (conditions.every(([name, words]) => ruleHolds(name, words, sentence, position, joined))) {
        return entry.senses.find((s) => s.id === sense) as HomographSense;
      }
    }
    const scores = this.scores(word, tokens, index);
    let best = 0;
    scores.forEach((s, i) => {
      if (s > scores[best]) best = i;
    });
    return entry.senses[best];
  }
}

// ---- g2p.py -----------------------------------------------------------------
// Unknown-word model: letter embeddings (each letter given `slots` positions),
// residual convolutions (none in this build), bidirectional GRU, CTC greedy.
// Weights arrive as g2p.bin: raw little-endian float32, arrays concatenated
// in G2P_ARRAY_ORDER, shapes derived from g2p.json settings.

export interface G2pSettings {
  letters: string;
  symbols: string[];
  width: number;
  hidden: number;
  convs: number;
  kernel: number;
  layers: number;
  slots: number;
}

function g2pShapes(s: G2pSettings): Array<[string, number[]]> {
  const shapes: Array<[string, number[]]> = [
    ['slot', [s.slots, s.width]],
    ['embed__weight', [s.letters.length + 1, s.width]],
  ];
  for (let block = 0; block < s.convs; block++) {
    shapes.push([`norms__${block}__weight`, [s.width]]);
    shapes.push([`norms__${block}__bias`, [s.width]]);
    shapes.push([`convs__${block}__weight`, [s.width, s.width, s.kernel]]);
    shapes.push([`convs__${block}__bias`, [s.width]]);
  }
  let input = s.width;
  for (let layer = 0; layer < s.layers; layer++) {
    for (const suffix of ['', '_reverse']) {
      shapes.push([`gru__weight_ih_l${layer}${suffix}`, [3 * s.hidden, input]]);
      shapes.push([`gru__weight_hh_l${layer}${suffix}`, [3 * s.hidden, s.hidden]]);
      shapes.push([`gru__bias_ih_l${layer}${suffix}`, [3 * s.hidden]]);
      shapes.push([`gru__bias_hh_l${layer}${suffix}`, [3 * s.hidden]]);
    }
    input = 2 * s.hidden;
  }
  shapes.push(['out__weight', [s.symbols.length + 1, input]]);
  shapes.push(['out__bias', [s.symbols.length + 1]]);
  return shapes;
}

/** Array order of g2p.bin; the converter script writes exactly this order. */
export function g2pArrayOrder(s: G2pSettings): string[] {
  return g2pShapes(s).map(([name]) => name);
}

const sigmoid = (x: number): number => 1 / (1 + Math.exp(-x));

export class G2pModel {
  private settings: G2pSettings;
  private weights = new Map<string, Float32Array>();
  private weightsT = new Map<string, Float32Array>();
  private letters = new Map<string, number>();
  private symbols: string[];

  constructor(settings: G2pSettings, bin: ArrayBuffer) {
    this.settings = settings;
    this.symbols = settings.symbols;
    [...settings.letters].forEach((letter, i) => this.letters.set(letter, i + 1));
    const shapes = g2pShapes(settings);
    const total = shapes.reduce((sum, [, shape]) => sum + shape.reduce((a, b) => a * b, 1), 0);
    if (total * 4 !== bin.byteLength) {
      throw new Error(`g2p.bin size ${bin.byteLength} != expected ${total * 4}`);
    }
    // Fast path: little-endian host (Android arm64, x86) views the buffer
    // directly; otherwise decode element by element.
    const probe = new DataView(new ArrayBuffer(4));
    probe.setFloat32(0, 1, true);
    const littleEndian = new Uint8Array(probe.buffer)[0] === 0;
    let all: Float32Array;
    if (littleEndian && bin.byteLength % 4 === 0) {
      all = new Float32Array(bin);
    } else {
      const view = new DataView(bin);
      all = new Float32Array(total);
      for (let i = 0; i < total; i++) all[i] = view.getFloat32(i * 4, true);
    }
    let offset = 0;
    for (const [name, shape] of shapes) {
      const size = shape.reduce((a, b) => a * b, 1);
      this.weights.set(name, all.subarray(offset, offset + size));
      offset += size;
    }
    // Transposed copies of the matvec weights so the inner loop is
    // contiguous: out[r] += x[c] * Wt[c * rows + r].
    for (const [name, shape] of shapes) {
      if (shape.length !== 2 || name === 'slot' || name === 'embed__weight') continue;
      const [rows, cols] = shape;
      const w = this.weights.get(name) as Float32Array;
      const wt = new Float32Array(rows * cols);
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) wt[c * rows + r] = w[r * cols + c];
      }
      this.weightsT.set(name, wt);
    }
  }

  spellable(word: string): string {
    const plain = word.toLowerCase().normalize('NFKD');
    return [...plain].filter((c) => this.letters.has(c)).join('').replace(/^'+|'+$/g, '');
  }

  private gru(
    x: Float32Array,
    frames: number,
    inDim: number,
    wIh: Float32Array,
    wHh: Float32Array,
    bIh: Float32Array,
    bHh: Float32Array,
    reverse: boolean,
  ): Float32Array {
    const size = this.settings.hidden;
    // inputs = x @ w_ih.T + b_ih   (frames x 3*size); wIh/wHh are the
    // transposed weights (inDim x 3*size / size x 3*size).
    const inputs = new Float32Array(frames * 3 * size);
    for (let t = 0; t < frames; t++) {
      const inRow = t * 3 * size;
      inputs.set(bIh, inRow);
      const xRow = t * inDim;
      for (let c = 0; c < inDim; c++) {
        const xv = x[xRow + c];
        if (xv === 0) continue;
        const wRow = c * 3 * size;
        for (let r = 0; r < 3 * size; r++) inputs[inRow + r] += xv * wIh[wRow + r];
      }
    }
    const state = new Float32Array(size);
    const out = new Float32Array(frames * size);
    const recurrent = new Float32Array(3 * size);
    for (let step = 0; step < frames; step++) {
      const t = reverse ? frames - 1 - step : step;
      recurrent.set(bHh);
      for (let c = 0; c < size; c++) {
        const sv = state[c];
        if (sv === 0) continue;
        const wRow = c * 3 * size;
        for (let r = 0; r < 3 * size; r++) recurrent[r] += sv * wHh[wRow + r];
      }
      const inRow = t * 3 * size;
      for (let i = 0; i < size; i++) {
        const reset = sigmoid(inputs[inRow + i] + recurrent[i]);
        const update = sigmoid(inputs[inRow + size + i] + recurrent[size + i]);
        const candidate = Math.tanh(inputs[inRow + 2 * size + i] + reset * recurrent[2 * size + i]);
        state[i] = (1 - update) * candidate + update * state[i];
      }
      out.set(state, t * size);
    }
    return out;
  }

  predict(wordIn: string): string[] {
    const word = this.spellable(wordIn);
    if (!word) return [];
    const { slots, width, hidden, layers } = this.settings;
    const embed = this.weights.get('embed__weight') as Float32Array;
    const slot = this.weights.get('slot') as Float32Array;
    const frames = word.length * slots;
    let x = new Float32Array(frames * width);
    [...word].forEach((ch, li) => {
      const id = this.letters.get(ch) as number;
      for (let s = 0; s < slots; s++) {
        const row = (li * slots + s) * width;
        for (let c = 0; c < width; c++) x[row + c] = embed[id * width + c] + slot[s * width + c];
      }
    });
    let dim = width;
    for (let layer = 0; layer < layers; layer++) {
      const parts: Float32Array[] = [];
      for (const suffix of ['', '_reverse']) {
        parts.push(
          this.gru(
            x, frames, dim,
            this.weightsT.get(`gru__weight_ih_l${layer}${suffix}`) as Float32Array,
            this.weightsT.get(`gru__weight_hh_l${layer}${suffix}`) as Float32Array,
            this.weights.get(`gru__bias_ih_l${layer}${suffix}`) as Float32Array,
            this.weights.get(`gru__bias_hh_l${layer}${suffix}`) as Float32Array,
            suffix === '_reverse',
          ),
        );
      }
      const next = new Float32Array(frames * 2 * hidden);
      for (let t = 0; t < frames; t++) {
        next.set(parts[0].subarray(t * hidden, (t + 1) * hidden), t * 2 * hidden);
        next.set(parts[1].subarray(t * hidden, (t + 1) * hidden), t * 2 * hidden + hidden);
      }
      x = next;
      dim = 2 * hidden;
    }
    const outW = this.weightsT.get('out__weight') as Float32Array;
    const outB = this.weights.get('out__bias') as Float32Array;
    const classes = this.symbols.length + 1;
    const result: string[] = [];
    let previous = 0;
    const logits = new Float32Array(classes);
    for (let t = 0; t < frames; t++) {
      logits.set(outB);
      const xRow = t * dim;
      for (let c = 0; c < dim; c++) {
        const xv = x[xRow + c];
        if (xv === 0) continue;
        const wRow = c * classes;
        for (let r = 0; r < classes; r++) logits[r] += xv * outW[wRow + r];
      }
      let best = 0;
      let bestValue = -Infinity;
      for (let r = 0; r < classes; r++) {
        if (logits[r] > bestValue) {
          bestValue = logits[r];
          best = r;
        }
      }
      if (best !== previous && best !== 0) result.push(this.symbols[best - 1]);
      previous = best;
    }
    return result;
  }
}

// ---- engine.py --------------------------------------------------------------

const LEIGH = /([a-z]{2})leigh(?=s?$)/;
const VIRUS = ['viruses', 'virus'];
const HYPHEN_PREFIXES: Record<string, string> = { re: 'ɹ ˌiː', inter: 'ˌɪ n t ɚ' };

export interface DizioneData {
  lexiconTsv: string;
  alignJson: string;
  g2pJson: string;
  g2pBin: ArrayBuffer;
  homographsJson: string;
  abbreviationsTxt: string;
  unitsTxt: string;
  chatTxt: string;
  exceptionsTxt: string;
  functionWordsTxt: string;
  phrasesTxt: string;
  lettersTxt: string;
  homographRulesTxt: string;
}

export class Dizione {
  private lexicon = new Map<string, string>();
  private aligner: Aligner;
  private model: G2pModel;
  private homographs: Homographs;
  private functions = new Map<string, [string, Phone[], Phone[] | null]>();
  private phrases = new Map<string, [string, Phone[][], Phone[] | null]>();
  private phraseLength: number;
  private exceptions: Map<string, PronEntry>;
  private names: Map<string, PronEntry[]>;
  private nameStarts = new Set<string>();
  private nameLength: number;
  private letterNames: Map<string, Phone[]>;
  private normalizer: EnNormalizer;
  private cache = new Map<string, [Phone[], string]>();

  constructor(data: DizioneData) {
    for (const line of data.lexiconTsv.split('\n')) {
      if (!line) continue;
      const tab = line.indexOf('\t');
      this.lexicon.set(line.slice(0, tab), line.slice(tab + 1));
    }
    this.aligner = new Aligner(JSON.parse(data.alignJson));
    this.model = new G2pModel(JSON.parse(data.g2pJson) as G2pSettings, data.g2pBin);
    this.homographs = new Homographs(JSON.parse(data.homographsJson), data.homographRulesTxt);
    for (const [, columns] of tableRows(data.functionWordsTxt)) {
      this.functions.set(columns[0], [
        columns[1],
        fromText(columns[2]),
        columns.length === 4 ? fromText(columns[3]) : null,
      ]);
    }
    for (const [, columns] of tableRows(data.phrasesTxt)) {
      const forms = columns[2].split('|').map((part) => fromText(part));
      this.phrases.set(columns[0].split(/\s+/).join(' '), [
        columns[1],
        forms,
        columns.length === 4 ? fromText(columns[3]) : null,
      ]);
    }
    this.phraseLength = Math.max(1, ...[...this.phrases.keys()].map((k) => k.split(' ').length));
    this.exceptions = pronunciations(data.exceptionsTxt);
    this.names = multiNames(data.exceptionsTxt);
    for (const key of this.names.keys()) this.nameStarts.add(key.split(' ')[0]);
    this.nameLength = Math.max(1, ...[...this.names.keys()].map((k) => k.split(' ').length));
    this.letterNames = new Map(
      [...mappingOf(data.lettersTxt).entries()].map(([k, v]) => [k, fromText(v)] as const),
    );
    const abbreviations = new Map<string, [string, string]>();
    for (const [, columns] of tableRows(data.abbreviationsTxt)) {
      abbreviations.set(columns[0], [columns[1], columns[2]]);
    }
    const units = new Map<string, [string, string]>();
    const exactUnits = new Map<string, [string, string]>();
    for (const [, columns] of tableRows(data.unitsTxt)) {
      if (columns.length > 3 && columns[3] === 'exact') exactUnits.set(columns[0], [columns[1], columns[2]]);
      else units.set(columns[0].toLowerCase(), [columns[1], columns[2]]);
    }
    const chat = new Map<string, string>();
    const replies = new Set<string>();
    for (const [, columns] of tableRows(data.chatTxt)) {
      chat.set(columns[0], columns.length > 1 ? columns[1] : '-');
      if (columns.length > 2) replies.add(columns[0]);
    }
    this.normalizer = new EnNormalizer((w) => this.isWord(w), {
      abbreviations,
      units,
      exactUnits,
      chat,
      replies,
    });
  }

  private entry(word: string, entry: PronEntry): Phone[] {
    const [kind, value] = entry;
    if (kind === 'phones') return value.map((p): Phone => [p[0], p[1]]);
    return convertArpabet(word, value, this.aligner.align(word, value));
  }

  private known(word: string): Phone[] | null {
    const exception = this.exceptions.get(word);
    if (exception) return this.entry(word, exception);
    const text = this.lexicon.get(word);
    return text !== undefined ? fromText(text) : null;
  }

  private ordinary(word: string): Phone[] | null {
    if (
      word.length < 3 ||
      !['s', 'es', 'ed', 'ing'].some((ending) => this.lexicon.has(word + ending))
    ) {
      return null;
    }
    return this.known(word);
  }

  private guess(word: string): Phone[] {
    const spelling = this.model.spellable(word);
    const symbols = this.model.predict(spelling);
    for (let k = 0; k < symbols.length; k++) {
      if (
        symbols[k] === 'R' &&
        ![k - 1, k + 1].some(
          (j) => j >= 0 && j < symbols.length && '012'.includes(symbols[j][symbols[j].length - 1]),
        )
      ) {
        symbols[k] = 'ER0';
      }
    }
    if (!symbols.some((s) => '012'.includes(s[s.length - 1]))) return this.spell(word);
    return promote(convertArpabet(spelling, symbols, this.aligner.align(spelling, symbols)));
  }

  spell(letters: string): Phone[] {
    const possessive = letters.toLowerCase().endsWith("'s");
    const base = possessive ? letters.slice(0, -2) : letters;
    const names = [...base.toLowerCase()]
      .filter((c) => this.letterNames.has(c))
      .map((c) => this.letterNames.get(c) as Phone[]);
    const out: Phone[] = [];
    names.forEach((name, index) => {
      for (const [phone, stress] of name) {
        out.push([phone, stress && index < names.length - 1 ? 2 : stress]);
      }
    });
    return possessive && out.length ? pluralPhones(out) : out;
  }

  isWord(word: string): boolean {
    return this.lexicon.has(word) || this.functions.has(word) || this.exceptions.has(word);
  }

  private fromParts(word: string): [Phone[], string] | null {
    if (word.endsWith("'s") && word.length > 3) {
      const found = this.fromParts(word.slice(0, -2));
      return found ? [pluralPhones(found[0]), found[1]] : null;
    }
    if (LEIGH.test(word)) return this.word(word.replace(LEIGH, '$1ley'));
    for (const tail of VIRUS) {
      const second =
        word.endsWith(tail) && word.length - tail.length > 2 ? this.known(tail) : null;
      if (second !== null) {
        const [first, source] = this.word(word.slice(0, -tail.length));
        const phones = promote(settleStress(compoundPhones(first, second)));
        return [phones, source === 'model' ? 'model' : 'ending'];
      }
    }
    return null;
  }

  word(word: string): [Phone[], string] {
    const cached = this.cache.get(word);
    if (cached) return cached;
    let phones = this.known(word);
    let source = 'dictionary';
    if (phones === null) {
      phones = derivePhones(word, (w) => this.known(w), (w) => this.ordinary(w));
      source = 'ending';
      if (phones !== null) phones = settleStress(phones);
    }
    if (phones === null) {
      const found = this.fromParts(word);
      if (found) [phones, source] = found;
    }
    if (phones === null && word.endsWith("'s") && word.length > 3) {
      phones = pluralPhones(this.guess(word.slice(0, -2)));
      source = 'model';
    }
    if (phones === null) {
      phones = this.guess(word);
      source = 'model';
    }
    const result: [Phone[], string] = [phones, source];
    this.cache.set(word, result);
    return result;
  }

  private nameSize(words: EnWord[], index: number): number {
    for (let size = Math.min(this.nameLength, words.length - index); size > 1; size--) {
      const span = words.slice(index, index + size);
      const key = span.map((w) => w.text).join(' ');
      if (
        this.names.has(key) &&
        span.every((w) => w.phones === null && !w.spell) &&
        !span.slice(1).some((w) => w.attach)
      ) {
        return size;
      }
    }
    return 0;
  }

  private phraseSize(words: EnWord[], index: number): number {
    for (let size = Math.min(this.phraseLength, words.length - index); size > 1; size--) {
      const span = words.slice(index, index + size);
      if (
        span.slice(1).every((w) => w.phones === null && !w.spell && !w.attach) &&
        span[0].phones === null &&
        !span[0].spell &&
        this.phrases.has(span.map((w) => w.text).join(' '))
      ) {
        return size;
      }
    }
    return 0;
  }

  private units(words: EnWord[], places: number[], written: string[]): Unit[] {
    const units: Unit[] = [];
    let index = 0;
    while (index < words.length) {
      const token = words[index];
      if (token.phones !== null) {
        units.push({
          word: token.text, phones: token.phones.map((p): Phone => [p[0], p[1]]),
          kind: 'p', final: null, attach: token.attach, source: 'inline',
        });
      } else if (token.spell) {
        units.push({
          word: token.text, phones: this.spell(token.text),
          kind: 'p', final: null, attach: token.attach, source: 'letters',
        });
      } else {
        const nameSize = this.nameStarts.has(token.text) ? this.nameSize(words, index) : 0;
        if (nameSize) {
          const key = words.slice(index, index + nameSize).map((w) => w.text);
          const entries = this.names.get(key.join(' ')) as PronEntry[];
          key.forEach((text, position) => {
            units.push({
              word: text, phones: this.entry(text, entries[position]),
              kind: 'p', final: null,
              attach: token.attach && position === 0, source: 'name',
            });
          });
          index += nameSize;
          continue;
        }
        const phraseSize = this.phraseSize(words, index);
        if (phraseSize) {
          const key = words.slice(index, index + phraseSize).map((w) => w.text);
          const [kind, forms, final] = this.phrases.get(key.join(' ')) as [
            string, Phone[][], Phone[] | null,
          ];
          if (forms.length === 1) {
            units.push({
              word: key.join(' '), phones: forms[0].map((p): Phone => [p[0], p[1]]),
              kind, final: final ? final.map((p): Phone => [p[0], p[1]]) : null,
              attach: token.attach, source: 'phrase',
            });
          } else {
            key.forEach((text, position) => {
              units.push({
                word: text, phones: forms[position].map((p): Phone => [p[0], p[1]]),
                kind, final: null,
                attach: token.attach && position === 0, source: 'phrase',
              });
            });
          }
          index += phraseSize;
          continue;
        }
        if (
          token.text in HYPHEN_PREFIXES &&
          index + 1 < words.length &&
          words[index + 1].attach &&
          words[index + 1].phones === null &&
          !words[index + 1].spell
        ) {
          units.push({
            word: token.text, phones: fromText(HYPHEN_PREFIXES[token.text]),
            kind: 'c', final: null, attach: token.attach, source: 'prefix',
          });
        } else if (this.homographs.covers(token.text) && !this.exceptions.has(token.text)) {
          const [phonesText, ending] = this.homographs.pronounce(
            token.text, written, places[index], token.attach,
          );
          const phones = ending ? pluralPhones(fromText(phonesText)) : fromText(phonesText);
          units.push({
            word: token.text, phones, kind: 'c', final: null,
            attach: token.attach, source: 'homograph',
          });
        } else if (this.functions.has(token.text)) {
          const [kind, form, final] = this.functions.get(token.text) as [
            string, Phone[], Phone[] | null,
          ];
          units.push({
            word: token.text, phones: form.map((p): Phone => [p[0], p[1]]),
            kind, final: final ? final.map((p): Phone => [p[0], p[1]]) : null,
            attach: token.attach, source: 'function',
          });
        } else {
          const [phones, source] = this.word(token.text);
          units.push({
            word: token.text, phones: phones.map((p): Phone => [p[0], p[1]]),
            kind: 'c', final: null, attach: token.attach, source,
          });
        }
      }
      index += 1;
    }
    return units;
  }

  analyse(text: string): Array<['punct', string] | ['clause', Unit[]]> {
    const stream: EnToken[] = this.normalizer.tokens(text);
    const written = stream.map((token) =>
      token.kind === 'punct' ? token.mark : token.raw || token.text || 'x',
    );
    const out: Array<['punct', string] | ['clause', Unit[]]> = [];
    let words: EnWord[] = [];
    let places: number[] = [];
    const flush = () => {
      if (words.length) {
        const units = this.units(words, places, written);
        stressClause(units);
        joinClause(units);
        out.push(['clause', units]);
        words = [];
        places = [];
      }
    };
    stream.forEach((token, place) => {
      if (token.kind === 'punct') {
        flush();
        out.push(['punct', token.mark]);
      } else {
        words.push(token);
        places.push(place);
      }
    });
    flush();
    return out;
  }

  /** (true, mark) for punctuation, (false, words) for text, in order. */
  pieces(text: string): Array<[boolean, string | Phone[][]]> {
    return this.analyse(text).map(([kind, value]) =>
      kind === 'punct' ? [true, value as string] : [false, groupsOf(value as Unit[])],
    );
  }
}
