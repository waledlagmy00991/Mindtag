# tiny-voca Arabic+English code-switching TTS frontend (TypeScript port)

Port of the Python frontend of
[tiny-voca-arabic-code-switching](https://huggingface.co/oddadmix/tiny-voca-arabic-code-switching)
(Apache-2.0: `tiny_voca/text.py`, `arabic_frontend.py`, `numbers.py`, and the
`dizione` English phonemizer), with the 92.7 MB CATT diacritizer replaced by
libtashkeel (MIT, 4.79 MB ONNX, run by the host). Pure logic: **no React
Native imports**, runs in Node for tests and in Hermes on device (regexes
avoid lookbehind and named groups).

Pipeline: text → digits outside English names become Arabic number words →
phrases split at pause punctuation → Arabic runs (libtashkeel diacritization
→ MSA rules: article sun/moon assimilation, hamzat al-wasl, shadda, tanween,
ta marbuta, pausal forms, emphasis, syllable-weight stress) and English runs
(dizione: CMUdict lexicon, morphology, homograph classifier, GRU G2P for
unknown words, function-word stress, linking/flapping). `الـ`/`بالـ`/`للـ`
before an English word is the Arabic article, assimilated to a following
coronal (`الـ team` → `a t t iː m`). Output is token ids + stress for the
acoustic model (86 symbols, see `symbols.ts`; order matches `model.json`).

## API

```ts
import { createPhonemizer, PhonemizerLoaders } from './phonemize';

const phonemizer = await createPhonemizer({
  loadTextAsset: (name) => /* read bundled asset as UTF-8 string */,
  loadBinaryAsset: (name) => /* read bundled asset as ArrayBuffer */,
  // libtashkeel ONNX run supplied by host (native module in RN,
  // onnxruntime-node in tests). Inputs: char_inputs int64[1,T],
  // diac_inputs int64[1,T], input_lengths int64[1]; return the first
  // output (per-char target ids) as number[].
  diacritize: (charIds, hintIds) => /* ... */,
});

const { ids, stress, symbols } = await phonemizer.phonemize(
  'مرحبا بكم في محاضرة اليوم، سنتحدث عن الـ machine learning وتطبيقاته في الجامعة.',
);
// ids/stress: number[] of equal length, feed straight to the acoustic model
//   tokens=ids, stress=stress, voice=0|1 (arcs_male|arcs_female),
//   speed=1.0, pitch_shift=0.0, pitch_range=1.0  -> 24 kHz audio
// symbols: the phoneme strings, for debugging/logging
```

`phonemize` throws `NothingToPronounce` (exported from `phonemize.ts`) when
the text has nothing to say, and `Error('text must not be empty')` for empty
input — same contract as the Python. Diacritization results are cached per
Arabic run inside the phonemizer instance. One call handles one utterance;
the acoustic model caps at 512 tokens, so synthesize sentence by sentence.

`libtashkeel.ts` also exports the shared encode/decode logic so the host and
tests use exactly the same mapping:

```ts
import { encodeForDiacritizer, decodeDiacritized } from './libtashkeel';
const { chars, charIds, hintIds } = encodeForDiacritizer(arabicRun);
const pred = await hostRunLibtashkeel(charIds, hintIds);
const diacritized = decodeDiacritized(chars, pred);
```

The libtashkeel char/hint/target maps (867 B JSON upstream) are embedded in
`libtashkeel.ts`, so no maps asset is requested.

## Assets

Every filename requested through the loaders (bare names; also exported as
`FRONTEND_ASSETS` from `phonemize.ts`). Bundle them under
`android/app/src/main/assets/mindtag-tts/`; the native module copies the
folder to filesDir and the loaders read from there. Prepared copies live in
`work/android-assets/mindtag-tts/` (regenerate with
`work/frontend-test/convert_g2p.py`).

| asset | bytes | source |
|---|---:|---|
| `lexicon.tsv` | 3,454,357 | dizione phonemizer data (CMUdict-derived) |
| `g2p.bin` | 1,834,728 | converted from `g2p.npz` (see below) |
| `homographs.json` | 51,956 | dizione phonemizer data |
| `align.json` | 29,729 | dizione phonemizer data |
| `exceptions.txt` | 8,151 | dizione `data/` |
| `function_words.txt` | 5,845 | dizione `data/` |
| `units.txt` | 3,342 | dizione `data/` |
| `abbreviations.txt` | 3,265 | dizione `data/` |
| `homograph_rules.txt` | 2,710 | dizione `data/` |
| `phrases.txt` | 2,506 | dizione `data/` |
| `chat.txt` | 2,504 | dizione `data/` |
| `g2p.json` | 834 | dizione phonemizer data (G2P settings) |
| `letters.txt` | 406 | dizione `data/` |
| **total frontend data** | **5,400,333** | (~5.40 MB / 5.15 MiB) |

Not requested: `endings.txt` and `homograph_fixes.txt` (only used by
dizione's URL/file-name reading, unreachable from an English run — see
below), `lexicon.json`/`sources.json` (build metadata). The acoustic
`model.onnx` (21,398,986 B) and `libtashkeel.onnx` (4,788,213 B) are loaded
by the host/native module, not by this frontend.

`g2p.bin` format: raw little-endian float32 arrays concatenated in the order
`g2pShapes()` in `dizione.ts` derives from `g2p.json` (slot, embed, per-layer
GRU ih/hh weights+biases fwd/rev, output weight+bias; 458,682 params).
`convert_g2p.py` writes exactly that order and asserts the array set matches
the `.npz`. Loading views the buffer directly on little-endian hosts.

## Modules

| file | port of | contents |
|---|---|---|
| `phonemize.ts` | `tiny_voca/text.py` | public API, normalize, phrase split, Arabic/Latin runs, الـ article, merge ids+stress |
| `arabicFrontend.ts` | `tiny_voca/arabic_frontend.py` | MSA rules on diacritized text |
| `numbers.ts` | `tiny_voca/numbers.py` | digits → Arabic number words (decimals, %, Arabic-Indic) |
| `libtashkeel.ts` | `run_libtashkeel.py` + maps | diacritizer encode/decode; ONNX session injected |
| `dizione.ts` | dizione `engine/convert/align/morphology/sentence/homographs/g2p/tables.py` | English phonemizer |
| `dizioneNormalize.ts` | dizione `normalize.py` (subset) | English text → words to say |
| `symbols.ts` | `text.py` + `model.json` | 86-symbol inventory |

`dizioneNormalize.ts` is a deliberate subset: from this frontend, an English
run can only contain `[A-Za-z0-9']` tokens (see `runsOf`), so normalize
passes for `$` money, `9:30` times, slash dates, URLs, emoji, inline
`{...}` pronunciations and comparisons are unreachable and omitted. Every
pass that can fire on such a run is ported in the original order — numbers
after an English word stay English (`cost 100`, `iPhone 15`, `16GB`,
`March 20 2026`, `9am`, `call 555 123 4567`, `USD 100`, ordinals, decades,
chat forms `gr8`/`lol`, camelCase `iPhone`/`YouTube`, initialisms `SQL`).

## Verification (work/frontend-test/)

- `goldens.json` — 24 sentences (5 bench + 19 covering pure Arabic/English,
  code-switch with الـ/بالـ, numbers/decimals/%, dates/times, SQL/API/GPT-4/
  iPhone 15, ؟ ، ؛ punctuation, long sentence, hamza/shadda/tanween/
  ta-marbuta, English OOV → G2P, homographs read/live/record) with expected
  ids+stress+symbols from the Python frontend on the libtashkeel path.
  `run_goldens.js`: **24/24 exact**.
- Differential fuzz vs Python: `run_en_fuzz.js` 3,208 English phrases
  (lexicon sample + derived forms, random phrases, number/unit/date/chat/
  caps/camel/homograph templates, generated OOV spellings) — **3,208/3,208
  exact**; `run_mixed_fuzz.js` 159 Arabic/mixed sentences — **159/159 exact**
  (ids+stress).
- `run_e2e.js` — TS phonemize → acoustic `model.onnx` via onnxruntime-node →
  `S1_arcs_male_ts.wav` / `S1_arcs_female_ts.wav`: durations identical to the
  bench libtashkeel samples (male 6.507 s, female 6.965 s), RMS 0.0304/0.0288
  vs bench 0.0304/0.0288, peak 0.171/0.144 vs 0.172/0.147.

Run them with:

```sh
cd work/frontend-test
npm install   # typescript + onnxruntime-node (set TMPDIR inside the
              # workspace if /tmp is small: onnxruntime-node extracts there)
./node_modules/.bin/tsc -p tsconfig.json
node run_goldens.js && node run_en_fuzz.js && node run_mixed_fuzz.js && node run_e2e.js
```

## Performance notes (Node, this VM; mobile will differ)

- `createPhonemizer` asset parse: ~0.2 s (lexicon 125k entries + G2P weights).
- `phonemize`: ~1–25 ms/sentence plus one libtashkeel run per Arabic run
  (host-side; ~5–15 ms each on this VM) — diacritization is cached per run.
- English OOV words go through the GRU G2P in JS: ~15 ms/word warm here.
  Dictionary words are ~0 ms. Cache is per phonemizer instance.
- Output is quiet (peak ~0.15–0.17): apply gain normalization in the player.

## Licenses

tiny-voca + dizione: Apache-2.0 (CMUdict and homograph-data licenses ship
with the upstream phonemizer data). libtashkeel: MIT. Attribution headers are
kept at the top of each ported file.
