// Ported from tiny-voca-arabic-code-switching tiny_voca/arabic_frontend.py
// (Apache-2.0). MSA rules: diacritized text -> phonemes + stress.
// Diacritization itself is supplied by the caller (libtashkeel, see
// libtashkeel.ts); this module is the rule system that consumes it:
// definite-article sun/moon assimilation, hamzat al-wasl elision, shadda,
// tanween, ta marbuta, pausal forms, emphasis backing, syllable-weight stress.

export const FATHA = 'َ';
export const DAMMA = 'ُ';
export const KASRA = 'ِ';
export const SUKUN = 'ْ';
export const SHADDA = 'ّ';
export const FATHATAN = 'ً';
export const DAMMATAN = 'ٌ';
export const KASRATAN = 'ٍ';
export const DAGGER = 'ٰ';
const MARKS = new Set([FATHA, DAMMA, KASRA, SUKUN, SHADDA, FATHATAN, DAMMATAN, KASRATAN, DAGGER]);
const SHORT: Record<string, string> = { [FATHA]: 'a', [DAMMA]: 'u', [KASRA]: 'i' };
const TANWEEN: Record<string, string> = { [FATHATAN]: 'a', [DAMMATAN]: 'u', [KASRATAN]: 'i' };

const CONS: Record<string, string> = {
  'ء': 'ʔ', 'أ': 'ʔ', 'إ': 'ʔ', 'ؤ': 'ʔ', 'ئ': 'ʔ', 'ب': 'b', 'ت': 't', 'ث': 'θ', 'ج': 'dʒ',
  'ح': 'ħ', 'خ': 'x', 'د': 'd', 'ذ': 'ð', 'ر': 'r', 'ز': 'z', 'س': 's', 'ش': 'ʃ', 'ص': 'sˤ',
  'ض': 'dˤ', 'ط': 'tˤ', 'ظ': 'ðˤ', 'ع': 'ʕ', 'غ': 'ɣ', 'ف': 'f', 'ق': 'q', 'ك': 'k', 'ل': 'l',
  'م': 'm', 'ن': 'n', 'ه': 'h', 'و': 'w', 'ي': 'j', 'ة': 't',
};
const SUN = new Set('تثدذرزسشصضطظلن'.split(''));
const EMPHATIC = new Set(['sˤ', 'dˤ', 'tˤ', 'ðˤ', 'q', 'lˤ']);
const BACKING_BEFORE = new Set(['x', 'ɣ', 'r']);
export const AR_VOWELS_LIST = ['a', 'i', 'u', 'aː', 'iː', 'uː', 'ɑ', 'ɑː'];
const LONG = new Set(['aː', 'iː', 'uː', 'ɑː']);
export const PAUSE_PUNCT = '،,.؟?!:;؛…';

// Words whose spelling hides a long vowel or is irregular.
const LEXICON: Record<string, string> = {
  'هذا': 'haːðaː', 'هذه': 'haːðihi', 'هذان': 'haːðaːni', 'هذين': 'haːðajni', 'هؤلاء': 'haːʔulaːʔi',
  'ذلك': 'ðaːlika', 'ذلكم': 'ðaːlikum', 'تلك': 'tilka', 'لكن': 'laːkin', 'لكنه': 'laːkinnahu',
  'لكنها': 'laːkinnahaː', 'لكنني': 'laːkinnaniː', 'لكني': 'laːkinniː', 'أولئك': 'ʔulaːʔika',
  'هكذا': 'haːkaðaː', 'الله': 'ʔallˤaːh', 'والله': 'wallˤaːhi', 'بالله': 'billaːhi',
  'لله': 'lillaːhi', 'الرحمن': 'ʔarraħmaːn', 'إله': 'ʔilaːh', 'طه': 'tˤaːhaː', 'داود': 'daːwuːd',
  'عمرو': 'ʕamr', 'مئة': 'miʔa', 'مائة': 'miʔa',
};

export interface ArPhone {
  p: string;
  word: number; // word index in the utterance (-1 = boundary/punctuation)
  stress: number;
  optional: boolean;
}

export interface ArResult {
  phrases: string[];
  phones: ArPhone[];
}

export function normalizeAr(text: string): string {
  let t = text.normalize('NFC').replace(/ـ/g, ''); // tatweel
  t = t.replace(/["'«»“”()[\]{}<>*_~`]/g, ' ');
  t = t.replace(/\s*-\s*/g, ' ');
  return t.replace(/\s+/g, ' ').trim();
}

export function splitPhrasesAr(text: string): Array<[string, string]> {
  const parts = normalizeAr(text).split(/([،,.؟?!:;؛…]+)/);
  const out: Array<[string, string]> = [];
  for (let i = 0; i < parts.length; i += 2) {
    const ph = parts[i].trim();
    const pu = i + 1 < parts.length ? parts[i + 1][0] : '';
    if (ph) out.push([ph, pu]);
    else if (pu && out.length) out[out.length - 1] = [out[out.length - 1][0], out[out.length - 1][1] || pu];
  }
  return out;
}

type Letter = [string, Set<string>];

function letters(word: string): Letter[] {
  const out: Letter[] = [];
  for (const ch of word) {
    if (MARKS.has(ch) && out.length) out[out.length - 1][1].add(ch);
    else if ((ch >= 'ء' && ch <= 'ي') || ch === 'ٱ') out.push([ch, new Set()]);
  }
  return out;
}

export function stripMarks(s: string): string {
  return [...s].filter((c) => !MARKS.has(c)).join('');
}

function firstOf(set: Set<string>, candidates: string[]): string | undefined {
  // Python: next(iter(m & set(SHORT)), default). Set iteration order there is
  // hash-based, but a letter carries at most one short vowel / tanween mark
  // in practice, so any deterministic choice matches.
  for (const c of candidates) if (set.has(c)) return c;
  return undefined;
}

type SeqItem = [string, boolean]; // (phone, optional)

/** Phones of one diacritized word -> [list of (phone, optional), startsWithWasl]. */
export function wordPhones(
  word: string,
  firstInPhrase: boolean,
  lastInPhrase: boolean,
): [SeqItem[], boolean] {
  const bare = stripMarks(word);
  if (bare in LEXICON) {
    let seq: string[] = LEXICON[bare].match(/dʒ|sˤ|dˤ|tˤ|ðˤ|lˤ|[a-zʔʕħθðʃɣχ]ː?/g) ?? [];
    if (bare.startsWith('ال') && !firstInPhrase) seq = seq.slice(2);
    if (!lastInPhrase && 'aiu'.includes(LEXICON[bare].slice(-1)) && seq.length > 1) {
      return [seq.map((s, i): SeqItem => [s, i === seq.length - 1]), bare.startsWith('ال')];
    }
    return [seq.map((s): SeqItem => [s, false]), bare.startsWith('ال')];
  }
  const L = letters(word);
  if (!L.length) return [[], false];
  const out: SeqItem[] = [];
  let wasl = false;
  let i = 0;
  // proclitics before a definite article: و ف ب ك ل + ال / لل
  const pro: Letter[] = [];
  while (i < L.length - 2 && 'وفبك'.includes(L[i][0]) && L[i + 1][0] === 'ا' && L[i + 2][0] === 'ل' && i === 0) {
    pro.push(L[i]);
    i += 1;
    break;
  }
  let artL = false;
  if (i === 0 && L.length > 2 && L[0][0] === 'ل' && L[1][0] === 'ل' && !L[0][1].has(SUKUN)) {
    // لل = li + l(article)
    out.push(['l', false], ['i', false]);
    i = 1;
    artL = true;
  }
  for (const [c, m] of pro) {
    const mark = firstOf(m, [FATHA, DAMMA, KASRA]) ?? (c !== 'ب' ? FATHA : KASRA);
    out.push([CONS[c], false], [SHORT[mark] ?? 'a', false]);
  }
  // article
  if (!artL && i < L.length - 1 && 'اٱ'.includes(L[i][0]) && L[i + 1][0] === 'ل') {
    const nxt = i + 2 < L.length ? L[i + 2][0] : '';
    if (!pro.length) {
      wasl = true;
      if (firstInPhrase) out.push(['ʔ', false], ['a', false]);
    }
    i += 1; // skip the alif
    if (SUN.has(nxt)) {
      i += 1; // silent l; the sun letter carries shadda
      if (L[i][0] !== 'ل' && !L[i][1].has(SHADDA)) L[i][1].add(SHADDA);
    } else {
      out.push(['l', false]);
      i += 1;
    }
  } else if (artL) {
    i = 1;
    const nxt = L.length > 2 ? L[2][0] : '';
    if (SUN.has(nxt) && nxt !== 'ل') {
      i = 2;
      if (!L[2][1].has(SHADDA)) L[2][1].add(SHADDA);
    } else {
      out.push(['l', false]);
      i = 2;
    }
  } else if (i === 0 && 'اٱ'.includes(L[0][0])) {
    // other hamzat al-wasl (verbs, ism, ibn ...)
    wasl = true;
    const v = SHORT[firstOf(L[0][1], [FATHA, DAMMA, KASRA]) ?? KASRA] ?? 'i';
    if (firstInPhrase) out.push(['ʔ', false], [v, false]);
    i = 1;
  }
  const n = L.length;
  while (i < n) {
    const [c, m0] = L[i];
    let m = m0;
    const last = i === n - 1;
    const nxt = i + 1 < n ? L[i + 1] : null;
    const prevV = out.length ? out[out.length - 1][0] : '';
    if (c === 'ا') {
      if (prevV === 'a' || prevV === 'ɑ') out[out.length - 1] = ['aː', false];
      else if (i === n - 1 && L.length > 1 && L[i - 1][0] === 'و') {
        // silent alif after plural waw (كتبوا)
      } else if (i > 0 && L[i - 1][1].has(FATHATAN)) {
        // silent
      } else out.push(['aː', false]);
      i += 1;
      continue;
    }
    if (c === 'آ') {
      out.push(['ʔ', false], ['aː', false]);
      i += 1;
      continue;
    }
    if (c === 'ى') {
      if (prevV === 'a' || prevV === 'ɑ' || !prevV) {
        if (out.length) out[out.length - 1] = ['aː', false];
        else out.push(['aː', false]);
      } else if (prevV === 'i') out[out.length - 1] = ['iː', false];
      else out.push(['aː', false]);
      i += 1;
      continue;
    }
    if ('وي'.includes(c) && ![...m].some((x) => x in SHORT || x in TANWEEN || x === SHADDA)) {
      const longv: [string, string] = c === 'و' ? ['u', 'uː'] : ['i', 'iː'];
      if (prevV === longv[0]) {
        out[out.length - 1] = [longv[1], false];
        i += 1;
        continue;
      }
      if ((prevV === 'a' || prevV === 'ɑ') && m.has(SUKUN)) {
        out.push([CONS[c], false]); // diphthong aw / aj
        i += 1;
        continue;
      }
      if (!prevV || AR_VOWELS_LIST.includes(prevV)) {
        if (!m.has(SUKUN) && m.size === 0 && !AR_VOWELS_LIST.includes(prevV)) {
          out.push([longv[1], false]);
          i += 1;
          continue;
        }
      }
    }
    let cons: string | undefined;
    if (c === 'ة') {
      if (lastInPhrase) {
        i += 1;
        continue; // pausal: ...a(h)
      }
      cons = 't';
    } else cons = CONS[c];
    if (cons === undefined) {
      i += 1;
      continue;
    }
    out.push([cons, false]);
    if (
      'أإ'.includes(c) &&
      ![...m].some((x) => x in SHORT || x in TANWEEN || x === SUKUN) &&
      nxt !== null &&
      !'اوي'.includes(nxt[0])
    ) {
      m = new Set(m);
      m.add(c === 'إ' ? KASRA : FATHA);
    }
    if (m.has(SHADDA)) out.push([cons, false]);
    if (m.has(DAGGER)) out.push(['aː', false]);
    const tv = firstOf(m, [FATHATAN, DAMMATAN, KASRATAN]);
    const sv = firstOf(m, [FATHA, DAMMA, KASRA]);
    if (tv) {
      const v = TANWEEN[tv];
      if (lastInPhrase) {
        if (v === 'a' && c !== 'ة') out.push(['aː', false]);
      } else out.push([v, true], ['n', true]);
    } else if (sv) {
      const v = SHORT[sv];
      if (!(last && lastInPhrase)) out.push([v, last]); // pausal: final short vowel dropped
    }
    i += 1;
  }
  return [out, wasl];
}

/** Back a/aː near emphatics. */
export function emphasis(seq: string[]): string[] {
  const out = [...seq];
  for (let k = 0; k < out.length; k++) {
    const p = out[k];
    if (p !== 'a' && p !== 'aː') continue;
    const prev = k ? out[k - 1] : '';
    const nxt = k + 1 < out.length ? out[k + 1] : '';
    if (EMPHATIC.has(prev) || BACKING_BEFORE.has(prev) || EMPHATIC.has(nxt)) {
      out[k] = p === 'a' ? 'ɑ' : 'ɑː';
    }
  }
  return out;
}

/** Index (into phones) of the stressed vowel of one word, by syllable weight. */
export function syllableStress(phones: string[]): number | null {
  const vidx = phones.map((p, k) => (AR_VOWELS_LIST.includes(p) ? k : -1)).filter((k) => k >= 0);
  if (!vidx.length) return null;
  const syl: Array<[number, number]> = [];
  vidx.forEach((k, j) => {
    let coda = j + 1 < vidx.length ? vidx[j + 1] - k - 2 : phones.length - k - 1;
    coda = Math.max(coda, 0);
    const isLong = LONG.has(phones[k]);
    const w = !isLong && coda === 0 ? 1 : (isLong ? 1 : 0) + coda === 1 ? 2 : 3;
    syl.push([k, w]);
  });
  if (syl.length === 1) return syl[0][0];
  if (syl[syl.length - 1][1] === 3) return syl[syl.length - 1][0];
  if (syl[syl.length - 2][1] >= 2 || syl.length === 2) return syl[syl.length - 2][0];
  return syl[syl.length - 3][0];
}

/**
 * Diacritized Arabic run -> phones. `diacritized` is the single diacritized
 * phrase corresponding to `text` (the caller diacritizes whole runs).
 * Tokens: '^' start, '$' end, ' ' word boundary, punctuation, phones.
 */
export function phonemizeArabic(text: string, diacritized: string[]): ArResult {
  const parts = splitPhrasesAr(text);
  const dia = diacritized;
  const res: ArResult = { phrases: dia, phones: [{ p: '^', word: -1, stress: 0, optional: false }] };
  let wi = 0;
  parts.forEach(([, punct], partIndex) => {
    const dphrase = dia[partIndex] ?? '';
    const words = dphrase.split(/\s+/).filter(Boolean);
    const pw: Array<[SeqItem[], boolean]> = words.map((w, j) =>
      wordPhones(w, j === 0, j === words.length - 1),
    );
    // elision across words: wasl after a long vowel shortens it; after a
    // consonant add a helping vowel
    for (let j = 1; j < pw.length; j++) {
      if (pw[j][1] && pw[j - 1][0].length) {
        const prev = pw[j - 1][0];
        const last = prev[prev.length - 1][0];
        if (LONG.has(last)) {
          prev[prev.length - 1] = [
            ({ 'aː': 'a', 'iː': 'i', 'uː': 'u', 'ɑː': 'ɑ' } as Record<string, string>)[last],
            false,
          ];
        } else if (!AR_VOWELS_LIST.includes(last)) {
          const prevBare = stripMarks(words[j - 1]);
          const helper = ['هم', 'أنتم', 'لكم', 'عليهم', 'بكم', 'منهم'].includes(prevBare)
            ? 'u'
            : prevBare === 'من'
              ? 'a'
              : 'i';
          prev.push([helper, false]);
        } else if (prev[prev.length - 1][1]) {
          prev[prev.length - 1] = [last, false]; // case vowel carries liaison
        }
      }
    }
    for (let j = 1; j < pw.length; j++) {
      if (
        stripMarks(words[j]) === 'الله' &&
        pw[j - 1][0].length &&
        pw[j - 1][0][pw[j - 1][0].length - 1][0] === 'i'
      ) {
        pw[j][0] = pw[j][0].map(([p, o]): SeqItem => [p === 'lˤ' ? 'l' : p, o]);
      }
    }
    pw.forEach(([seq], j) => {
      if (!seq.length) return;
      const ps = emphasis(seq.map(([p]) => p));
      const st = syllableStress(ps);
      if (j) res.phones.push({ p: ' ', word: -1, stress: 0, optional: false });
      ps.forEach((p, k) => {
        res.phones.push({ p, word: wi, stress: k === st ? 1 : 0, optional: seq[k][1] });
      });
      wi += 1;
    });
    res.phones.push({ p: punct ? punct : ' ', word: -1, stress: 0, optional: false });
  });
  if (res.phones.length && res.phones[res.phones.length - 1].p === ' ') res.phones.pop();
  res.phones.push({ p: '$', word: -1, stress: 0, optional: false });
  return res;
}
