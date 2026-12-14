// Ported from tiny-voca-arabic-code-switching tiny_voca/numbers.py (Apache-2.0).
// Read digits as Modern Standard Arabic words before diacritization.
// Cardinals use the masculine nominative form without gender agreement.

const ONES = ['صفر', 'واحد', 'اثنان', 'ثلاثة', 'أربعة', 'خمسة', 'ستة', 'سبعة', 'ثمانية', 'تسعة'];
const TEENS = [
  'عشرة', 'أحد عشر', 'اثنا عشر', 'ثلاثة عشر', 'أربعة عشر', 'خمسة عشر', 'ستة عشر',
  'سبعة عشر', 'ثمانية عشر', 'تسعة عشر',
];
const TENS = ['', '', 'عشرون', 'ثلاثون', 'أربعون', 'خمسون', 'ستون', 'سبعون', 'ثمانون', 'تسعون'];
const HUNDREDS = [
  '', 'مائة', 'مئتان', 'ثلاثمائة', 'أربعمائة', 'خمسمائة', 'ستمائة', 'سبعمائة', 'ثمانمائة', 'تسعمائة',
];
// (value, singular, dual, plural for 3-10)
const SCALES: ReadonlyArray<readonly [number, string, string, string]> = [
  [10 ** 9, 'مليار', 'ملياران', 'مليارات'],
  [10 ** 6, 'مليون', 'مليونان', 'ملايين'],
  [1000, 'ألف', 'ألفان', 'آلاف'],
];

const INDIC_FROM = '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹';
const INDIC_TO = '01234567890123456789';
function translateIndic(text: string): string {
  let out = '';
  for (const ch of text) {
    const i = INDIC_FROM.indexOf(ch);
    out += i >= 0 ? INDIC_TO[i] : ch;
  }
  return out;
}

function below1000(n: number): string {
  const parts: string[] = [];
  const h = Math.floor(n / 100);
  const rest = n % 100;
  if (h) parts.push(HUNDREDS[h]);
  if (rest) {
    if (rest < 10) parts.push(ONES[rest]);
    else if (rest < 20) parts.push(TEENS[rest - 10]);
    else {
      const t = Math.floor(rest / 10);
      const o = rest % 10;
      parts.push(o ? `${ONES[o]} و${TENS[t]}` : TENS[t]);
    }
  }
  return parts.join(' و');
}

export function numberWords(nIn: number): string {
  let n = nIn;
  if (n === 0) return ONES[0];
  if (n >= 10 ** 12) return String(n).split('').map((d) => ONES[Number(d)]).join(' ');
  const parts: string[] = [];
  for (const [value, one, two, few] of SCALES) {
    const k = Math.floor(n / value);
    n %= value;
    if (!k) continue;
    if (k === 1) parts.push(one);
    else if (k === 2) parts.push(two);
    else if (k <= 10) parts.push(`${below1000(k)} ${few}`);
    else parts.push(`${below1000(k)} ${one}`);
  }
  if (n) parts.push(below1000(n));
  return parts.join(' و');
}

const NUMBER_RE = /(-?)(\d{1,3}(?:[,٬]\d{3})+|\d+)(?:[.٫](\d+))?(\s*[%٪])?/g;

export function expandNumbers(text: string): string {
  const replaced = translateIndic(text).replace(
    NUMBER_RE,
    (_m, sign: string, whole: string, frac: string | undefined, pct: string | undefined) => {
      let out = numberWords(parseInt(whole.replace(/[,٬]/g, ''), 10));
      if (frac) {
        out +=
          ' فاصلة ' +
          (!frac.startsWith('0')
            ? numberWords(parseInt(frac, 10))
            : frac.split('').map((d) => ONES[Number(d)]).join(' '));
      }
      if (sign) out = 'سالب ' + out;
      if (pct) out += ' في المائة';
      return ` ${out} `;
    },
  );
  return replaced.replace(/[ \t]+/g, ' ').trim();
}
