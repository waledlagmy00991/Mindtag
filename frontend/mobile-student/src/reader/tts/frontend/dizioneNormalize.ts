// Ported from dizione (tiny-voca English phonemizer), Apache-2.0:
// dizione/normalize.py, restricted to what can reach it from the Arabic+
// English code-switching frontend. There, an English run consists only of
// [A-Za-z0-9'] tokens separated by spaces (tiny_voca/text.py runs()), so
// passes for money symbols, dates with slashes/colons, URLs, emoji, inline
// pronunciations, comparisons etc. are unreachable and omitted; every pass
// that can fire on such a run is ported in the original order. Numbers that
// follow an English word stay in the run ("cost 100", "iPhone 15", "16GB"),
// so the number/unit/code/chat/ordinal/grouped-digit rules are all here.
// Regexes avoid lookbehind (Hermes) by capturing the preceding character.

export type Phone = [string, number];

export interface EnWord {
  kind: 'word';
  text: string; // letters and apostrophes, lower case
  attach: boolean; // continues the previous word (parts of one token)
  raw: string; // as written
  spell: boolean; // read letter by letter
  phones: Phone[] | null; // pronunciation given directly (hiss sounds)
}
export interface EnPunct {
  kind: 'punct';
  mark: string;
}
export type EnToken = EnWord | EnPunct;

function word(
  text: string,
  opts: Partial<Omit<EnWord, 'kind' | 'text'>> = {},
): EnWord {
  return {
    kind: 'word',
    text,
    attach: opts.attach ?? false,
    raw: opts.raw ?? '',
    spell: opts.spell ?? false,
    phones: opts.phones ?? null,
  };
}

// Private-use markers carrying decisions through rewriting: letters to be
// named sit between SPELL and END.
const SPELL = '\uE000';
const END = '\uE001';
const ONES =
  'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ');
const TENS = 'twenty thirty forty fifty sixty seventy eighty ninety'.split(' ');
const SCALES = ['thousand', 'million', 'billion', 'trillion', 'quadrillion', 'quintillion'];
const NUMBER_WORDS = new Set([...ONES, ...TENS, 'hundred']);
const ORDINAL: Record<string, string> = {
  one: 'first', two: 'second', three: 'third', five: 'fifth', eight: 'eighth',
  nine: 'ninth', twelve: 'twelfth',
};
const MONTHS = 'January February March April May June July August September October November December'.split(' ');
const MONTH_NUMBER: Record<string, number> = {};
MONTHS.forEach((name, i) => (MONTH_NUMBER[name.toLowerCase().slice(0, 3)] = i + 1));
const MONTH_PATTERN = MONTHS.join('|') + '|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept|Sep|Oct|Nov|Dec';
const CURRENCY: Record<string, [string, string, string, string]> = {
  USD: ['dollar', 'dollars', 'cent', 'cents'],
  EUR: ['euro', 'euros', 'cent', 'cents'],
  GBP: ['pound', 'pounds', 'penny', 'pence'],
  JPY: ['yen', 'yen', '', ''],
  INR: ['rupee', 'rupees', 'paisa', 'paise'],
  CHF: ['Swiss franc', 'Swiss francs', 'centime', 'centimes'],
  CAD: ['Canadian dollar', 'Canadian dollars', 'cent', 'cents'],
  AUD: ['Australian dollar', 'Australian dollars', 'cent', 'cents'],
  CNY: ['yuan', 'yuan', '', ''],
};
const CURRENCY_CODES = 'USD|EUR|GBP|JPY|INR|CHF|CAD|AUD|CNY';
const SCALE_LETTER: Record<string, string> = {
  k: 'thousand', m: 'million', b: 'billion', bn: 'billion', t: 'trillion',
};
const INITIALISMS = new Set('US IT AI ID UN EU UK LA AD BC AM PM OS PE PA MA LED SAT RIP ER RAF SAS UPS'.split(' '));
const NOT_A_NOUN = new Set(
  ('will would is was are were has had have can could should may might must shall did does do ' +
    'to for in on at of from and or but nor that which who whom whose i you he she we they it me him ' +
    'them us back each a an the per now today yesterday tomorrow already more less extra plus off ' +
    'only as by with so then if when every monthly weekly yearly annually daily later instead too again ' +
    'upfront up down out over under into onto than before after since until while because just still ' +
    'also even here there this these those what where how why worth apiece total altogether ' +
    'is being been not no cash').split(' '),
);
const PAGE_LIKE = new Set('p pp fig vol ch sec'.split(' '));
const CAPITAL_PAIRS = new Set('OK OH HI YO UH UM AH HA OW OX EH OI HM MM SH EX'.split(' '));
const SOUNDS = new Set('sh shh ss zz hm hmm mm tsk psst pfft hmph psh pssh'.split(' '));
const SENTENCE_STARTERS = new Set(
  'the he she it i we they this that there but and in on at a an if when what why how who my our you then so now after before however'.split(' '),
);
const YEAR_CONTEXT = new Set(
  'in since by from until till before after during around circa of year early late mid summer winter spring fall autumn class'.split(' '),
);
const CARDINAL_AFTER = new Set(
  'war chapter part book volume act scene section phase type class level stage title article appendix world'.split(' '),
);
const LABELLED = new Set(
  'plan vitamin grade type option class section part team group exhibit appendix point model series hepatitis level'.split(' '),
);
const ROMAN: Record<string, number> = {
  II: 2, III: 3, IV: 4, VI: 6, VII: 7, VIII: 8, IX: 9, XI: 11, XII: 12, XIII: 13,
  XIV: 14, XV: 15, XVI: 16, XVII: 17, XVIII: 18, XIX: 19, XX: 20, XXI: 21, XXII: 22,
  XXIII: 23, XXIV: 24, XXV: 25,
};
const LEADING_APOSTROPHE = new Set(["'em", "'tis", "'twas", "'til", "'cause", "'bout", "'round", "'n"]);
const PHONE_WORDS = new Set('call dial ring phone telephone tel mobile cell fax hotline text sms whatsapp'.split(' '));
const PHONE_LINKS = new Set('to on at or us me him her them back'.split(' '));
const PIN_WORDS = new Set('code pin extension ext passcode password zip postcode cvv cvc otp'.split(' '));
const STRONG_WORDS = new Set('number id reference ref serial account tracking booking confirmation'.split(' '));
const WEAK_WORDS = new Set(
  'order ticket invoice case claim policy receipt transaction parcel shipment container payment reservation membership customer batch lot item job issue bug request'.split(' '),
);
const LINK_WORDS = new Set('is was are were ends ending in with starts starting begins beginning'.split(' '));
const NOT_COUNTED = new Set(
  'is was has does goes ships arrives departs leaves shows needs blocks remains includes contains says reads starts ends closes opens runs takes comes this his its us as yes plus minus less'.split(' '),
);
const NUMBERED = new Set(
  'ref reference serial account order invoice tracking part model phone tel fax id room flight case ticket policy licence license booking customer vat tax reg registration'.split(' '),
);
const CAPITAL_WORDS = new Set(
  'IN ON AT TO OF BY OR IS AS IF NO SO WE HE MY ME DO GO UP AN AM PM BE IT US THE AND FOR BUT NOT ALL'.split(' '),
);
const ZONES = 'ET|CT|MT|PT|EST|EDT|CST|CDT|MST|MDT|PST|PDT|GMT|UTC|BST|CET|CEST|IST|AEST|AEDT|JST';
const LENGTHS = 'mm|cm|km|m|ft|in|inch|inches|feet|foot|metres?|meters?|yards?|yd|px|pixels?';
const PUNCTUATION_EN = [',', '.', '?', '!', ';', ':', '"', "'", '(', ')', '—', '…'];

// ---- numbers as words ------------------------------------------------------

export function cardinal(number: number): string {
  if (number < 0) return 'minus ' + cardinal(-number);
  if (number < 20) return ONES[number];
  if (number < 100) {
    const tens = Math.floor(number / 10);
    const ones = number % 10;
    return TENS[tens - 2] + (ones ? ' ' + ONES[ones] : '');
  }
  if (number < 1000) {
    const hundreds = Math.floor(number / 100);
    const rest = number % 100;
    return ONES[hundreds] + ' hundred' + (rest ? ' ' + cardinal(rest) : '');
  }
  if (number >= 1000 ** (SCALES.length + 1)) return digitsOf(String(number));
  const parts: string[] = [];
  let n = number;
  for (let power = SCALES.length; power > 0; power--) {
    const count = Math.floor(n / 1000 ** power);
    n %= 1000 ** power;
    if (count) parts.push(cardinal(count) + ' ' + SCALES[power - 1]);
  }
  if (n) parts.push(cardinal(n));
  return parts.join(' ');
}

export function ordinal(number: number): string {
  const words = cardinal(number).split(' ');
  const last = words[words.length - 1];
  words[words.length - 1] =
    ORDINAL[last] ?? (last.endsWith('y') ? last.slice(0, -1) + 'ieth' : last + 'th');
  return words.join(' ');
}

export function digitsOf(text: string, zero = 'zero'): string {
  return text
    .split('')
    .filter((c) => c >= '0' && c <= '9')
    .map((c) => (c === '0' ? zero : ONES[Number(c)]))
    .join(' ');
}

export function yearWords(number: number): string {
  if (!(number >= 1000 && number <= 2999)) return cardinal(number);
  const high = Math.floor(number / 100);
  const low = number % 100;
  if (low === 0) return high % 10 === 0 ? cardinal(number) : cardinal(high) + ' hundred';
  if (high === 20 && low < 10) return 'two thousand ' + ONES[low];
  return cardinal(high) + (low < 10 ? ' oh ' + ONES[low] : ' ' + cardinal(low));
}

export function pairs(number: number): string {
  const high = Math.floor(number / 100);
  const low = number % 100;
  if (!(number >= 100 && number <= 9999) || (low === 0 && (high < 10 || high % 10 === 0))) {
    return cardinal(number);
  }
  if (low === 0) return cardinal(high) + ' hundred';
  return cardinal(high) + (low < 10 ? ' oh ' + ONES[low] : ' ' + cardinal(low));
}

export function numberWordsEn(text: string): string {
  const clean = text.replace(/,/g, '');
  const dot = clean.indexOf('.');
  const whole = dot >= 0 ? clean.slice(0, dot) : clean;
  const fraction = dot >= 0 ? clean.slice(dot + 1) : '';
  if (fraction) return (whole ? cardinal(parseInt(whole, 10)) : '') + ' point ' + digitsOf(fraction);
  if ((whole.length > 1 && whole.startsWith('0')) || whole.length > 18) return digitsOf(whole);
  return cardinal(parseInt(whole, 10));
}

function pluralOf(words: string): string {
  const cut = words.lastIndexOf(' ');
  const head = cut >= 0 ? words.slice(0, cut) : '';
  let last = cut >= 0 ? words.slice(cut + 1) : words;
  last = last.endsWith('y') ? last.slice(0, -1) + 'ies' : last + 's';
  return (head ? head + ' ' : '') + last;
}

function shortNumber(text: string): boolean {
  if (text.startsWith('0')) return false;
  return text.length <= 2 || new Set(text.slice(1).split('')).size === 1 && text[1] === '0';
}

function spelled(letters: string): string {
  return `${SPELL}${letters}${END}`;
}

function beforeWords(text: string, position: number, count = 4): string[] {
  const slice = text.slice(Math.max(0, position - 80), position);
  const clause = slice.split(/[.!?;…]\s|[()"]/);
  const last = clause[clause.length - 1];
  return (last.match(/[A-Za-z]+/g) ?? []).map((w) => w.toLowerCase()).slice(-count);
}

function identifier(text: string, position: number): string | null {
  const words = beforeWords(text, position);
  if (!words.length) return null;
  if (
    PHONE_WORDS.has(words[words.length - 1]) ||
    (PHONE_LINKS.has(words[words.length - 1]) &&
      words.slice(-3, -1).some((w) => PHONE_WORDS.has(w)))
  ) {
    return 'phone';
  }
  let index = words.length - 1;
  while (index > 0 && LINK_WORDS.has(words[index])) index -= 1;
  const groups: Array<[string, Set<string>]> = [
    ['phone', PHONE_WORDS],
    ['pin', PIN_WORDS],
    ['strong', STRONG_WORDS],
    ['weak', WEAK_WORDS],
  ];
  for (const [kind, group] of groups) if (group.has(words[index])) return kind;
  return words[words.length - 1] === 'enter' ? 'enter' : null;
}

function decimalComma(text: string): string {
  return /^\d+,\d{1,2}$/.test(text) ? text.replace(',', '.') : text;
}

// Regex replace with a Python-match-like object.
interface MatchInfo {
  whole: string;
  groups: Array<string | undefined>;
  index: number;
  input: string;
}
function sub(text: string, regex: RegExp, fn: (m: MatchInfo) => string): string {
  return text.replace(regex, (...args: unknown[]) => {
    const whole = args[0] as string;
    const input = args[args.length - 1] as string;
    const index = args[args.length - 2] as number;
    const groups = args.slice(1, -2) as Array<string | undefined>;
    return fn({ whole, groups, index, input });
  });
}
const g = (m: MatchInfo, n: number): string | undefined => m.groups[n - 1];

export interface NormalizeTables {
  abbreviations: Map<string, [string, string]>; // key -> (when, words)
  units: Map<string, [string, string]>;
  exactUnits: Map<string, [string, string]>;
  chat: Map<string, string>;
  replies: Set<string>;
}

export class EnNormalizer {
  private isWord: (w: string) => boolean;
  private abbreviations: Map<string, [string, string]>;
  private units: Map<string, [string, string]>;
  private exactUnits: Map<string, [string, string]>;
  private chat: Map<string, string>;
  private replies: Set<string>;
  private unitNames: string;
  private unitRe: RegExp;
  private areaPlainRe: RegExp;

  constructor(isWord: (w: string) => boolean, tables: NormalizeTables) {
    this.isWord = isWord;
    this.abbreviations = tables.abbreviations;
    this.units = tables.units;
    this.exactUnits = tables.exactUnits;
    this.chat = tables.chat;
    this.replies = tables.replies;
    const names = [...new Set([...this.units.keys(), ...this.exactUnits.keys()])]
      .map((u) => u.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
      .sort((a, b) => b.length - a.length || (a < b ? -1 : a > b ? 1 : 0));
    this.unitNames = names.join('|');
    // Python original uses a lookbehind for the preceding char and IGNORECASE.
    this.unitRe = new RegExp(
      '(^|[^\\w.])(\\d[\\d,]*(?:\\.\\d+)?)(?:[-–](\\d[\\d,]*(?:\\.\\d+)?))?\\s?(' +
        this.unitNames +
        ')(?![A-Za-z])(\\.(?=\\s+[a-z]))?',
      'gi',
    );
    this.areaPlainRe = /(^|[^\w.])(\d[\d,]*(?:\.\d+)?)\s?(km|cm|mm|m|ft)([23])(?![\w])/g;
  }

  private amount(
    symbol: string,
    whole: string,
    fraction: string | undefined,
    scale: string | undefined,
    beforeNoun = false,
  ): string {
    let [one, many, cent, cents] = CURRENCY[symbol];
    if (beforeNoun) {
      many = one;
      cents = cent;
    }
    if (scale) {
      const s = SCALE_LETTER[scale.toLowerCase()] ?? scale.toLowerCase();
      return `${numberWordsEn(whole + (fraction ? '.' + fraction : ''))} ${s} ${many}`;
    }
    if (fraction && (fraction.length > 2 || !cent)) {
      return `${numberWordsEn(whole + '.' + fraction)} ${many}`;
    }
    const amount = parseInt(whole, 10);
    const change = parseInt(((fraction ?? '0') + '00').slice(0, 2), 10);
    const parts: string[] = [];
    if (amount || !change) parts.push(`${cardinal(amount)} ${amount === 1 ? one : many}`);
    if (change && cent) parts.push(`${cardinal(change)} ${change === 1 ? cent : cents}`);
    return parts.join(' and ');
  }

  private beforeNoun(input: string, start: number, end: number): boolean {
    const before = /(?:^|[\s(])(a|an|the|this|that|your|my|our|their|his|her|its)\s+$/i.exec(
      input.slice(0, start),
    );
    const after = /^\s+([a-z]+)\b(?!['’])/.exec(input.slice(end));
    if (!before || !after || NOT_A_NOUN.has(after[1])) return false;
    if (['a', 'an'].includes(before[1].toLowerCase())) {
      return !(after[1].endsWith('ed') || after[1].endsWith('ly'));
    }
    const w = after[1];
    return (
      !(w.endsWith('ed') || w.endsWith('ing') || w.endsWith('ly')) &&
      (!w.endsWith('s') || w.endsWith('ss'))
    );
  }

  private halfDay(input: string, end: number, whole: string, letter: string | undefined): string {
    if (!letter) return '';
    return `${SPELL}${letter.toUpperCase()}M${END} `;
  }

  private dateWords(month: number, day: number, yearText?: string, the = false, plain = false): string | null {
    if (!(month >= 1 && month <= 12 && day >= 1 && day <= 31)) return null;
    let words: string;
    if (plain) words = `${MONTHS[month - 1]} ${cardinal(day)}`;
    else words = the ? `the ${ordinal(day)} of ${MONTHS[month - 1]}` : `${MONTHS[month - 1]} ${ordinal(day)}`;
    if (yearText) {
      words +=
        ' ' +
        (yearText.length === 4
          ? yearWords(parseInt(yearText, 10))
          : (parseInt(yearText, 10) < 10 ? 'oh ' : '') + cardinal(parseInt(yearText, 10)));
    }
    return ` ${words} `;
  }

  private measure(m: MatchInfo): string {
    const prefix = g(m, 1) ?? '';
    const unit = g(m, 4) as string;
    const names = this.exactUnits.get(unit) ?? this.units.get(unit.toLowerCase());
    const afterUnit = m.input[m.index + m.whole.length - (g(m, 5)?.length ?? 0)] ?? '';
    if (!names || (unit.length === 1 && ['-', "'", '/'].includes(afterUnit))) return m.whole;
    const [one, many] = names;
    const value = decimalComma(g(m, 2) as string);
    const upper = g(m, 3) ? decimalComma(g(m, 3) as string) : undefined;
    if (upper) return `${prefix} ${numberWordsEn(value)} to ${numberWordsEn(upper)} ${many} `;
    return `${prefix} ${numberWordsEn(value)} ${value === '1' || value === '1.0' ? one : many} `;
  }

  private square(m: MatchInfo): string {
    const prefix = g(m, 1) ?? '';
    const unit = g(m, 3) as string;
    const names =
      unit === 'in' ? (['inch', 'inches'] as [string, string]) : this.exactUnits.get(unit) ?? this.units.get(unit);
    if (!names) return m.whole;
    const [one, many] = names;
    const kind = g(m, 4) === '2' ? 'square' : 'cubic';
    const value = decimalComma(g(m, 2) as string);
    return `${prefix} ${numberWordsEn(value)} ${kind} ${value === '1' || value === '1.0' ? one : many} `;
  }

  private counted(text: string, end: number): boolean {
    const after = /^\s*([A-Za-z]+)/.exec(text.slice(end));
    if (!after) return false;
    const w = after[1].toLowerCase();
    if (['people', 'men', 'women', 'children', 'feet', 'miles'].includes(w)) return true;
    return w.length > 3 && w.endsWith('s') && !w.endsWith('ss') && !NOT_COUNTED.has(w) && this.isWord(w.slice(0, -1));
  }

  private number(m: MatchInfo, text: string): string {
    const value = m.whole;
    const plain = value.replace(/,/g, '');
    if (!plain.includes('.') && !value.includes(',') && !plain.startsWith('0') && plain.length > 2) {
      const kind = identifier(text, m.index);
      const limit = ({ phone: 3, pin: 3, strong: 4, enter: 4, weak: 5 } as Record<string, number>)[
        kind ?? ''
      ] ?? 7;
      if (
        plain.length >= limit &&
        !(kind === null && plain.endsWith('000')) &&
        !(kind === 'enter' && plain.length === 4 && parseInt(plain, 10) >= 1900 && parseInt(plain, 10) <= 2099) &&
        !((kind === null || kind === 'phone' || kind === 'weak') && this.counted(text, m.index + value.length))
      ) {
        return ` ${digitsOf(plain, kind === 'phone' ? 'oh' : 'zero')} `;
      }
    }
    if (!plain.includes('.') && !value.includes(',') && plain.length === 4 && !plain.startsWith('0')) {
      const number = parseInt(plain, 10);
      const before = text.slice(0, m.index).slice(-24).match(/[A-Za-z]+/g) ?? [];
      const after = /^\s*([A-Za-z]+)/.exec(text.slice(m.index + value.length));
      const counted =
        !!after && /(?:[^s]s|people|men|women|children|feet|miles)$/.test(after[1].toLowerCase());
      const dated =
        before.length > 0 &&
        (YEAR_CONTEXT.has(before[before.length - 1].toLowerCase()) ||
          before[before.length - 1].toLowerCase().slice(0, 3) in MONTH_NUMBER);
      const model = /(?:^|[^A-Za-z])([A-Z]{2,5}) $/.exec(text.slice(0, m.index));
      if (model && !CAPITAL_WORDS.has(model[1]) && !counted) return ` ${pairs(number)} `;
      if (
        (number >= 1100 && number <= 1999) ||
        (number >= 2000 && number <= 2099 && (dated || !counted)) ||
        (number > 1000 && number < 1100 && dated && !counted)
      ) {
        return ` ${yearWords(number)} `;
      }
    }
    return ` ${numberWordsEn(value)} `;
  }

  private readsAsWord(letters: string): boolean {
    const lower = letters.toLowerCase();
    if (lower.length < 3 || !this.isWord(lower)) return false;
    return lower.length > 3 || ['s', 'es', 'ed', 'ing'].some((e) => this.isWord(lower + e));
  }

  private digitGroups(groups: string[], zero = 'zero'): string {
    if (groups.every((gr) => shortNumber(gr) && gr.length <= 2)) {
      return groups.map((gr) => cardinal(parseInt(gr, 10))).join(' , ');
    }
    return groups.map((gr) => digitsOf(gr, zero)).join(' , ');
  }

  private alnum(group: string, zero = 'zero'): string {
    return (group.match(/[A-Za-z]+|\d+/g) ?? [])
      .map((run) => (/^\d+$/.test(run) ? digitsOf(run, zero) : spelled(run)))
      .join(' ');
  }

  private grouped(m: MatchInfo): string {
    // groups: 1 prefix, 2 lead, 3 core, 4 trail (plus sign unreachable: '+'
    // is rewritten by the code-switching frontend before this point)
    const text = m.input;
    const prefix = g(m, 1) ?? '';
    let lead = g(m, 2);
    let trail = g(m, 4);
    const core = ((g(m, 3) ?? g(m, 5)) as string).split(' ');
    let head = '';
    let tail = '';
    if (lead && CAPITAL_WORDS.has(lead)) {
      head = lead + ' ';
      tail = trail ? ' ' + trail : '';
      lead = undefined;
      trail = undefined;
    }
    const kind = identifier(text, m.index + prefix.length);
    const pure = core.every((part) => /^\d+$/.test(part));
    if (pure && !lead) {
      const following = text.slice(m.index + m.whole.length);
      const amount =
        this.counted(text, m.index + m.whole.length) ||
        new RegExp('^\\s?(?:' + this.unitNames + ')(?![A-Za-z])', 'i').test(following);
      if (
        kind === null &&
        core[0][0] !== '0' &&
        core[0].length <= 3 &&
        core.slice(1).every((part) => part.length === 3) &&
        (core[core.length - 1] === '000' || (amount && core.length > 2))
      ) {
        return prefix + head + core.join(',') + tail;
      }
      if (
        !(
          kind ||
          (core[0].length > 1 && core[0][0] === '0') ||
          (core.length > 2 && core.some((part) => part.length > 2))
        )
      ) {
        return m.whole;
      }
    } else if (!pure && !lead && kind === null) {
      return m.whole;
    }
    const zero =
      kind === 'phone' || (pure && core[0][0] === '0' && core.reduce((s, p) => s + p.length, 0) >= 10)
        ? 'oh'
        : 'zero';
    let spoken = pure
      ? this.digitGroups(core, zero)
      : core.map((part) => (/^\d+$/.test(part) ? digitsOf(part, zero) : this.alnum(part, zero))).join(' , ');
    if (lead) spoken = `${spelled(lead)} , ${spoken}`;
    if (trail) spoken = `${spoken} , ${spelled(trail)}`;
    return prefix + head + ' ' + spoken + ' ' + tail;
  }

  private glued(m: MatchInfo): string {
    const prefix = g(m, 1) ?? '';
    const token = g(m, 2) as string;
    const out: string[] = [];
    for (const run of token.match(/[A-Za-z]+|\d+/g) ?? []) {
      if (/^\d+$/.test(run)) out.push(shortNumber(run) ? cardinal(parseInt(run, 10)) : digitsOf(run));
      else if (run.length === 1 || ((run === run.toUpperCase() || run.length <= 3) && !this.readsAsWord(run))) {
        out.push(spelled(run));
      } else out.push(run);
    }
    return prefix + ' ' + out.join(' ') + ' ';
  }

  private chatForm(m: MatchInfo): string {
    const prefix = g(m, 1) ?? '';
    const token = g(m, 2) as string;
    const said = this.chat.get(token.toLowerCase());
    if (said === undefined) return m.whole;
    if (said === '-') return prefix + ' ';
    return (
      prefix +
      ' ' +
      said
        .split(' ')
        .map((part) => (part.startsWith('*') ? `${SPELL}${part.slice(1)}${END}` : part))
        .join(' ') +
      ' '
    );
  }

  private abbreviation(m: MatchInfo, text: string): string {
    const token = g(m, 1) as string;
    const stop = g(m, 2) ?? '';
    const key = token.toLowerCase();
    const following = text.slice(m.index + m.whole.length);
    const nextWord = /^\s*([A-Za-z]+|\d)/.exec(following);
    const capitalNext = !!nextWord && /[A-Z]/.test(nextWord[1][0]);
    const capitalBefore = /[A-Z][a-z]+\s+$/.test(text.slice(0, m.index));
    if ((key === 'st' || key === 'dr') && /[A-Z]/.test(token[0])) {
      if (capitalNext && (stop || key === 'dr' || !capitalBefore)) {
        return key === 'st' ? ' saint ' : ' doctor ';
      }
      if (capitalBefore && stop) {
        return (key === 'st' ? ' street' : ' drive') + (!following.trim() ? ' .' : ' ');
      }
      return m.whole;
    }
    const entry = this.abbreviations.get(key);
    if (!entry) return m.whole;
    const when = entry[0];
    let words = entry[1];
    const numberNext =
      !!nextWord &&
      (/^\d$/.test(nextWord[1]) || (PAGE_LIKE.has(key) && NUMBER_WORDS.has(nextWord[1].toLowerCase())));
    if (when === 'title') {
      if (!(/[A-Z]/.test(token[0]) && (capitalNext || stop))) return m.whole;
    } else if (when === 'number') {
      const previous = /([A-Za-z]+)\.?\s+$/.exec(text.slice(0, m.index));
      if (!(stop && (numberNext || (key === 'no' && previous && NUMBERED.has(previous[1].toLowerCase()))))) {
        return m.whole;
      }
    } else if (!stop || (when === 'small' && token === token.toUpperCase())) {
      return m.whole;
    } else if (
      ['mar', 'sun', 'sat', 'jan', 'dec', 'max', 'min', 'est', 'no'].includes(key) &&
      !/[A-Z]/.test(token[0]) &&
      !numberNext
    ) {
      if (
        !(
          ['max', 'min', 'est'].includes(key) &&
          nextWord &&
          /[a-z]/.test(nextWord[1][0])
        )
      ) {
        return m.whole;
      }
    }
    if (key === 'est' && !numberNext) words = 'estimated';
    const endsSentence =
      when !== 'title' &&
      (!following.trim() || (capitalNext && !!nextWord && SENTENCE_STARTERS.has(nextWord[1].toLowerCase())));
    return ` ${words}${endsSentence ? ' .' : ''} `;
  }

  rewrite(textIn: string): string {
    let text = textIn.split("'n'").join(" 'n ");
    if (/\d/.test(text)) text = this.figures(text);
    return this.signs(text);
  }

  private figures(textIn: string): string {
    let text = textIn;
    // a height: 6'2'', 5ft 6in
    text = sub(text, /(^|[^\w.'])([1-9])\s?'\s?(\d|1[01])\s?(?:''|")/g, (m) =>
      `${g(m, 1)} ${cardinal(parseInt(g(m, 2) as string, 10))} foot ${cardinal(parseInt(g(m, 3) as string, 10))} `);
    text = sub(text, /(^|[^\w.])([1-9])\s?ft\.?\s?(\d|1[01])\s?in\b\.?/g, (m) =>
      `${g(m, 1)} ${cardinal(parseInt(g(m, 2) as string, 10))} feet ${cardinal(parseInt(g(m, 3) as string, 10))} inches `);
    // money with a currency code: "USD 100", "100 USD", "a USD 5 fee"
    const amount = '(\\d{1,3}(?:,\\d{3})+|\\d+)(?:\\.(\\d+))?';
    text = sub(
      text,
      new RegExp(
        '(^|[^\\w.])(' + CURRENCY_CODES + ')(?![A-Za-z])\\s?(-)?' + amount +
          '(?:\\s?(thousand|million|billion|trillion|bn|[kKmMbB])(?![A-Za-z]))?',
        'g',
      ),
      (m) => {
        const whole = (g(m, 4) as string).replace(/,/g, '');
        const words = this.amount(
          g(m, 2) as string, whole, g(m, 5), g(m, 6),
          this.beforeNoun(m.input, m.index + (g(m, 1)?.length ?? 0), m.index + m.whole.length),
        );
        return `${g(m, 1)}${g(m, 3) ? ' minus ' : ' '}${words} `;
      },
    );
    text = sub(
      text,
      new RegExp(
        '(^|[^\\w.,^])(\\d{1,3}(?:,\\d{3})+|[1-9]\\d{0,2}(?: \\d{3})+|\\d+)(?:\\.(\\d+))?\\s?(' +
          CURRENCY_CODES + ')(?![A-Za-z])',
        'g',
      ),
      (m) => {
        const whole = (g(m, 2) as string).replace(/[ ,]/g, '');
        const words = this.amount(
          g(m, 4) as string, whole, g(m, 3), undefined,
          this.beforeNoun(m.input, m.index + (g(m, 1)?.length ?? 0), m.index + m.whole.length),
        );
        return `${g(m, 1)} ${words} `;
      },
    );
    // "9am EST": the zone is named
    text = sub(
      text,
      new RegExp('(\\d{1,2}\\s?[AaPp]\\.?[Mm]\\.?)(\\s)(' + ZONES + ')\\b', 'g'),
      (m) => `${g(m, 1)} ${spelled(g(m, 3) as string)}`,
    );
    // "9am", "9 pm"
    text = sub(text, /(^|[^\d.:,])(\d{1,2})\s?([AaPp])[Mm]\b(?![A-Za-z])/g, (m) => {
      const hour = parseInt(g(m, 2) as string, 10);
      return `${g(m, 1)} ${cardinal(hour)} ` + this.halfDay(m.input, m.index + m.whole.length, m.whole, g(m, 3));
    });
    // dates: "March 20", "March 20th 2026", "20 March"
    text = sub(
      text,
      new RegExp('\\b(' + MONTH_PATTERN + ')\\.?\\s+(\\d{1,2})(st|nd|rd|th)?(?:,?\\s+(\\d{4}))?(?![\\d:])', 'g'),
      (m) =>
        this.dateWords(
          MONTH_NUMBER[(g(m, 1) as string).toLowerCase().slice(0, 3)],
          parseInt(g(m, 2) as string, 10),
          g(m, 4),
          false,
          !(g(m, 3) || g(m, 4)),
        ) ?? m.whole,
    );
    text = sub(
      text,
      new RegExp(
        '(^|[^\\d.,/:-])(\\d{1,2})(?:st|nd|rd|th)?\\s+(' + MONTH_PATTERN + ')\\b(\\.(?=\\s+[a-z\\d]))?(?:,?\\s+(\\d{4}))?',
        'g',
      ),
      (m) => {
        const month = g(m, 3) as string;
        const spoken = this.dateWords(
          MONTH_NUMBER[month.toLowerCase().slice(0, 3)],
          parseInt(g(m, 2) as string, 10),
          g(m, 5),
          true,
        );
        if (spoken === null) return m.whole;
        return (g(m, 1) ?? '') + spoken + (g(m, 4) && MONTHS.includes(month) ? '. ' : '');
      },
    );
    // telephone numbers written with spaces
    text = sub(text, /(^|[^\d-])(?:(1)[-.\s])?\(?(\d{3})\)?[-.\s](\d{3})[-.\s](\d{4})(?![\d-])/g, (m) => {
      const groups = [g(m, 2), g(m, 3), g(m, 4), g(m, 5)].filter(Boolean) as string[];
      return (
        (g(m, 1) ?? '') +
        ' ' +
        groups.map((gr) => (gr === '800' ? 'eight hundred' : digitsOf(gr, 'oh'))).join(' , ') +
        ' '
      );
    });
    // digits in groups with spaces: a card/tracking number or grouped amount
    text = sub(
      text,
      /(^|[^\w.,:/#+-])(?:([A-Z]{2}) ([A-Z0-9]*\d[A-Z0-9]*(?: [A-Z0-9]*\d[A-Z0-9]*)+)(?: ([A-Z]{2})(?![\w]))?|([A-Z0-9]*\d[A-Z0-9]*(?: [A-Z0-9]*\d[A-Z0-9]*)+))(?![\w]|[.,:/-]\d|\s?[%°])/g,
      (m) => this.grouped(m),
    );
    // dimensions and multiplication
    text = sub(
      text,
      new RegExp('(\\d)\\s?[xX]\\s?(?=\\d[\\d.,]*\\s?(?:' + LENGTHS + ')\\b)', 'g'),
      (m) => `${g(m, 1)} by `,
    );
    text = sub(text, /(\d)\s[xX]\s(?=\d)/g, (m) => `${g(m, 1)} times `);
    text = sub(text, /(^|[^\w.,])(\d{1,4})[xX](\d{1,4})(?![\w.,]|\.\d)/g, (m) =>
      `${g(m, 1)} ${pairs(parseInt(g(m, 2) as string, 10))} by ${pairs(parseInt(g(m, 3) as string, 10))} `);
    // chat spellings that contain a digit: gr8, b4, 2day
    text = sub(text, /(^|[^\w/'])([A-Za-z0-9/]*[0-9/][A-Za-z0-9/]*)(?![\w/'])/g, (m) => this.chatForm(m));
    // decades: '90s, 1990s
    text = sub(text, /(^|[^\w.])'?(\d{2}|\d{4})'?s\b/g, (m) => {
      const v = g(m, 2) as string;
      return `${g(m, 1)} ${pluralOf(v.length === 4 ? yearWords(parseInt(v, 10)) : cardinal(parseInt(v, 10)))} `;
    });
    // ordinals: 21st
    text = sub(text, /(^|[^\w.])(\d+)(?:st|nd|rd|th)\b/g, (m) =>
      `${g(m, 1)} ${ordinal(parseInt(g(m, 2) as string, 10))} `);
    // 1080p
    text = sub(text, /(^|[^\w.])(144|240|360|480|540|576|720|900|1080|1440|2160|4320)([pi])\b/g, (m) =>
      `${g(m, 1)} ${pairs(parseInt(g(m, 2) as string, 10))} ${spelled(g(m, 3) as string)} `);
    // square/cubic measures and units: 120m2, 16GB, 5 kg
    text = sub(text, this.areaPlainRe, (m) => this.square(m));
    text = sub(text, this.unitRe, (m) => this.measure(m));
    // 10x
    text = sub(text, /(^|[^\w.])(\d+)x\b/g, (m) => `${g(m, 1)} ${numberWordsEn(g(m, 2) as string)} times `);
    return text;
  }

  private signs(textIn: string): string {
    let text = textIn;
    text = sub(text, /(\d) Ti\b/g, (m) => `${g(m, 1)} ${spelled('TI')}`); // RTX 4070 Ti
    text = sub(text, /\b([A-Za-z]{1,6})\b(\.?)(?![A-Za-z'’])/g, (m) => this.abbreviation(m, text));
    if (/\d/.test(text)) {
      text = sub(text, /(^|[^\w'.])([A-Za-z0-9]+)(?![\w']|\.\d)/g, (m) => {
        const token = g(m, 2) as string;
        if (!(/[A-Za-z]/.test(token) && /\d/.test(token))) return m.whole;
        return this.glued(m);
      });
      text = sub(
        text,
        /(^|[^\w.])(\d{1,3}(?:,\d{3})+(?:\.\d+)?)|(\d+(?:\.\d+)?)|(^|[^\w.])(\.\d+)/g,
        (m) => {
          const value = (g(m, 2) ?? g(m, 3) ?? g(m, 5)) as string;
          const prefix = g(m, 2) !== undefined ? (g(m, 1) ?? '') : g(m, 5) !== undefined ? (g(m, 4) ?? '') : '';
          const info: MatchInfo = {
            whole: value,
            groups: [],
            index: m.index + prefix.length,
            input: text,
          };
          return prefix + this.number(info, text);
        },
      );
    }
    return text;
  }

  // -- words --

  private static unstretched(w: string): string[] {
    if (!/(.)\1\1/.test(w)) return [];
    const cut = (doubleInside: boolean, doubleFinal: boolean): string =>
      w.replace(/(.)\1{2,}/g, (whole, ch: string, offset: number) => {
        const final = offset + whole.length === w.length;
        return ch.repeat((final ? doubleFinal : doubleInside) ? 2 : 1);
      });
    const liked =
      /([lfsz])\1\1+$/.test(w) || new Set(w.split('')).size === 1 && w[0] === 'm' ||
      w.replace(/(.)\1{2,}$/, '$1') === 'to';
    const ordered = [cut(true, liked), cut(true, !liked), cut(false, liked), cut(false, !liked)];
    return [...new Set(ordered)];
  }

  private chatWords(chat: string, raw: string): EnWord[] {
    if (chat === '-') return [];
    return chat
      .split(' ')
      .map((part) =>
        part.startsWith('*')
          ? word(part.slice(1).toLowerCase(), { raw, spell: true })
          : word(part.toLowerCase(), { raw: part }),
      );
  }

  private static reply(out: EnToken[], place: number): boolean {
    const marks: string[] = [];
    for (const step of [-1, 1]) {
      let index = place + step;
      while (
        index >= 0 &&
        index < out.length &&
        out[index].kind === 'punct' &&
        '"\'()'.includes((out[index] as EnPunct).mark)
      ) {
        index += step;
      }
      if (index < 0 || index >= out.length) marks.push('');
      else if (out[index].kind === 'word') return false;
      else {
        const mark = (out[index] as EnPunct).mark;
        marks.push(mark);
        const beyond = index + step >= 0 && index + step < out.length ? out[index + step] : null;
        if (mark === ',' && beyond && beyond.kind === 'word' && beyond.text.length === 1 && beyond.text !== 'i') {
          return false;
        }
      }
    }
    return !(marks[0] === ',' && marks[1] === ',');
  }

  private wordTokens(
    raw: string,
    allCaps: boolean,
    previous: string,
    following = true,
    fresh = false,
  ): EnWord[] {
    const lower = raw.toLowerCase();
    const chat = this.chat.get(lower);
    const name = /^[A-Z]/.test(raw) && /^[a-z]+$/.test(raw.slice(1)) && !fresh;
    if (chat !== undefined && (raw.length > 1 || raw === raw.toLowerCase()) && !this.replies.has(lower) && !name) {
      return this.chatWords(chat, raw);
    }
    const roman = raw.endsWith("'s") ? raw.slice(0, -2) : raw;
    const owner = raw.endsWith("'s") ? "'s" : '';
    if (roman in ROMAN && previous && /^[A-Z]/.test(previous)) {
      const number = ROMAN[roman];
      const words =
        CARDINAL_AFTER.has(previous.toLowerCase()) ? cardinal(number) : 'the ' + ordinal(number);
      return (words + owner).split(' ').map((w) => word(w, { raw }));
    }
    if (
      raw === 'I' &&
      previous &&
      /^[A-Z]/.test(previous) &&
      CARDINAL_AFTER.has(previous.toLowerCase()) &&
      previous.toLowerCase() !== 'world'
    ) {
      return [word('one', { raw })];
    }
    const letters = raw.replace(/'/g, '');
    const possessive = lower.endsWith("'s");
    const stem = possessive ? raw.slice(0, -2) : raw;
    if (stem.length === 1 && /^[A-Za-z]$/.test(stem)) {
      const label =
        stem === 'A' && !!previous && (!following || (!fresh && LABELLED.has(previous.toLowerCase())));
      if (['a', 'A', 'I', 'i'].includes(stem) && !possessive && !label) {
        return [word(stem.toLowerCase(), { raw })];
      }
      return [word(lower, { raw, spell: true })];
    }
    if (
      stem.length > 2 &&
      'SsZz'.includes(stem[0]) &&
      new Set(lower.split('')).size === 1 &&
      (allCaps || stem !== stem.toUpperCase())
    ) {
      return [word(lower, { raw, phones: [[lower[0], 0]] })];
    }
    if (
      stem === stem.toUpperCase() &&
      /^[A-Za-z]+$/.test(stem) &&
      stem.length >= 2 &&
      stem.length <= 5 &&
      (!allCaps || !this.isWord(stem.toLowerCase()))
    ) {
      if (
        INITIALISMS.has(stem) ||
        !this.isWord(stem.toLowerCase()) ||
        (stem.length === 2 && !CAPITAL_WORDS.has(stem) && !CAPITAL_PAIRS.has(stem))
      ) {
        return [word(lower, { raw, spell: true })];
      }
    }
    if (!/^[A-Za-z]+$/.test(letters)) return [];
    // iOS, macOS, eSIM: small letters, then capitals that are named.
    const capitals = /^[a-z]+(?:[A-Z][a-z]+)*[A-Z]{2,}(?:'s)?$/.test(raw);
    if (capitals || !this.isWord(lower)) {
      if (!capitals) {
        for (const candidate of EnNormalizer.unstretched(lower)) {
          if (this.isWord(candidate)) return [word(candidate, { raw })];
        }
      }
      const parts = raw.match(/[A-Z]?[a-z']+|[A-Z]+(?![a-z])/g) ?? [];
      if (parts.length > 1 && parts.join('') === raw) {
        const out: EnWord[] = [];
        for (const part of parts) {
          const named = capitals && part === part.toUpperCase() ? INITIALISMS.has(part) : false;
          const spelledPart =
            part.length === 1 || named || (part === part.toUpperCase() && !this.isWord(part.toLowerCase()));
          if (capitals && out.length && out[out.length - 1].spell && (spelledPart || part === "'s")) {
            const prev = out[out.length - 1];
            out[out.length - 1] = { ...prev, text: prev.text + part.toLowerCase(), raw: prev.raw + part };
          } else {
            out.push(word(part.toLowerCase(), { attach: out.length > 0, raw: part, spell: spelledPart }));
          }
        }
        return out;
      }
    }
    return [word(lower, { raw })];
  }

  tokens(textIn: string): EnToken[] {
    const text = this.rewrite(textIn);
    const runs = text.match(/[A-Za-z]{2,}/g) ?? [];
    const allCaps =
      runs.length >= 3 && runs.filter((r) => r === r.toUpperCase()).length >= 0.6 * runs.length;
    const out: EnToken[] = [];
    const pattern = new RegExp(
      SPELL + '([A-Za-z ]+)' + END + "|('?[A-Za-z]+(?:'[A-Za-z]+)*)|(\\d+)|(-)|(\\S)",
      'g',
    );
    let attach = false;
    let previous = '';
    let fresh = true;
    const short: number[] = [];
    const replies: number[] = [];
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(text)) !== null) {
      const spelledGroup = match[1];
      let wordGroup = match[2];
      const numberGroup = match[3];
      const hyphen = match[4];
      const other = match[5];
      const before = match.index ? text[match.index - 1] : ' ';
      if (hyphen) {
        attach =
          out.length > 0 &&
          out[out.length - 1].kind === 'word' &&
          !/\s/.test(before) &&
          match.index + match[0].length < text.length &&
          /[A-Za-z0-9]/.test(text[match.index + match[0].length]);
        continue;
      }
      let freshTokens: EnWord[] = [];
      if (spelledGroup !== undefined) {
        freshTokens = [word(spelledGroup.replace(/ /g, '').toLowerCase(), { raw: spelledGroup, spell: true })];
      } else if (wordGroup !== undefined) {
        if (wordGroup.startsWith("'") && !LEADING_APOSTROPHE.has(wordGroup.toLowerCase())) {
          out.push({ kind: 'punct', mark: "'" });
          wordGroup = wordGroup.slice(1);
        } else if (wordGroup.startsWith("'") && !this.isWord(wordGroup.toLowerCase())) {
          wordGroup = wordGroup.slice(1);
        }
        freshTokens = this.wordTokens(
          wordGroup,
          allCaps,
          previous,
          /^\s*[A-Za-z]/.test(text.slice(match.index + match[0].length)),
          fresh,
        );
        previous = wordGroup;
        if (
          ['Ss', 'ss', 'Zz', 'zz'].includes(wordGroup) &&
          freshTokens.length === 1 &&
          (/\s/.test(before) || '"\'('.includes(before)) &&
          /^[.!?…,;:—"')]*(?:\s|$)/.test(text.slice(match.index + match[0].length))
        ) {
          short.push(out.length);
        }
        if (
          this.replies.has(wordGroup.toLowerCase()) &&
          (wordGroup.length > 1 || wordGroup === wordGroup.toLowerCase()) &&
          freshTokens.length === 1 &&
          (/\s/.test(before) || '"\''.includes(before)) &&
          /^(?:[.?…,;—]*["']?(?:\s|$)|!+["']?\s*$)/.test(text.slice(match.index + match[0].length))
        ) {
          replies.push(out.length);
        }
      } else if (numberGroup !== undefined) {
        freshTokens = numberWordsEn(numberGroup).split(' ').map((part) => word(part, { raw: numberGroup }));
      } else if (other !== undefined && PUNCTUATION_EN.includes(other)) {
        if (
          !(
            other === "'" &&
            /[A-Za-z0-9]/.test(before) &&
            match.index + match[0].length < text.length &&
            /[A-Za-z0-9]/.test(text[match.index + match[0].length])
          )
        ) {
          out.push({ kind: 'punct', mark: other });
        }
        if ('.!?…;'.includes(other)) fresh = true;
        attach = false;
        continue;
      }
      if (freshTokens.length && attach) freshTokens[0] = { ...freshTokens[0], attach: true };
      out.push(...freshTokens);
      attach = false;
      fresh = fresh && freshTokens.length === 0;
    }
    for (const place of short) {
      let first = place;
      let last = place + 1;
      while (
        first > 0 &&
        (out[first - 1].kind === 'word' || '"\'()'.includes((out[first - 1] as EnPunct).mark))
      ) {
        first -= 1;
      }
      while (
        last < out.length &&
        (out[last].kind === 'word' || '"\'()'.includes((out[last] as EnPunct).mark))
      ) {
        last += 1;
      }
      const wordsInRange = out.slice(first, last).filter((t): t is EnWord => t.kind === 'word');
      if (
        wordsInRange.every(
          (t) => SOUNDS.has(t.text) || (t.phones !== null && new Set(t.text.split('')).size === 1),
        )
      ) {
        const t = out[place] as EnWord;
        out[place] = { ...t, phones: [[t.text[0], 0]] };
      }
    }
    for (const place of [...replies].reverse()) {
      if (EnNormalizer.reply(out, place)) {
        const raw = (out[place] as EnWord).raw;
        out.splice(place, 1, ...this.chatWords(this.chat.get(raw.toLowerCase()) as string, raw));
      }
    }
    return out;
  }
}
