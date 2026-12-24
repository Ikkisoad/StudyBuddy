/**
 * From a conjugated verb or い-adjective to the dictionary words it may come from. Only what a
 * learner meets in a textbook. These are guesses: the dictionary says which of them are words.
 */
export interface Candidate {
  /** What to ask the dictionary for. */
  word: string;
  /** A noun used with する: 勉強しました is looked up as 勉強. */
  suru: boolean;
}

/** Likeliest first. The words of one group are all real possibilities, so they are asked together. */
type Groups = Candidate[][];

const I_ROW = 'いきぎしじちぢにひびぴみり';
const E_ROW = 'えけげせぜてでねへべぺめれ';
const FROM_I: Record<string, string> = { い: 'う', き: 'く', ぎ: 'ぐ', し: 'す', ち: 'つ', に: 'ぬ', び: 'ぶ', み: 'む', り: 'る' };
const FROM_A: Record<string, string> = { わ: 'う', か: 'く', が: 'ぐ', さ: 'す', た: 'つ', な: 'ぬ', ば: 'ぶ', ま: 'む', ら: 'る' };
const POLITE_STEMS: Record<string, string> = {
  ござい: 'ござる', いらっしゃい: 'いらっしゃる', おっしゃい: 'おっしゃる', なさい: 'なさる', ください: 'くださる',
};
/** Kana that two common verbs share: おきます is 置く or 起きる. */
const SHARED_STEMS = ['おき', 'かり', 'おり', 'いき', 'あき', 'すぎ', 'とじ'];
const SHARED_TE: Record<string, string[]> = {
  かっ: ['かう', 'かつ', 'かる'], いっ: ['いう', 'いく'], あっ: ['ある', 'あう'], うっ: ['うる', 'うつ'], よん: ['よむ', 'よぶ'],
};

const JAPANESE_WORD = /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー々]+$/u;
const KANJI = /[\p{Script=Han}々]/u;

const word = (text: string): Candidate => ({ word: text, suru: false });
const suru = (noun: string): Candidate => (noun ? { word: noun, suru: true } : word('する'));
const groups = (...list: (Candidate | null)[]): Groups => list.filter((item) => item !== null).map((item) => [item]);
const canBeIchidan = (stem: string) => !!stem && (`${I_ROW}${E_ROW}`.includes(stem.at(-1)!) || KANJI.test(stem.at(-1)!));

/** 話し is 話す; 勉強し is 勉強する. Both are tried, the likelier first. */
function shi(prefix: string): Groups {
  const godan = word(`${prefix}す`);
  const compound = prefix.length > 1 && /[\p{Script=Han}\p{Script=Katakana}]$/u.test(prefix);
  return compound ? groups(suru(prefix), godan) : groups(godan, suru(prefix));
}

/** From the stem that goes before ます. */
function fromStem(stem: string): Groups {
  if (!stem) return [];
  if (POLITE_STEMS[stem]) return groups(word(POLITE_STEMS[stem]));
  if (stem === 'し') return groups(word('する'));
  if (stem === 'き') return [[word('くる'), word('きる')]];
  if (stem.endsWith('し')) return shi(stem.slice(0, -1));
  const prefix = stem.slice(0, -1);
  const ending = FROM_I[stem.at(-1)!];
  const godan = prefix && ending ? word(prefix + ending) : null;
  const ichidan = canBeIchidan(stem) ? word(`${stem}る`) : null;
  if (godan && ichidan && SHARED_STEMS.includes(stem)) return [[godan, ichidan]];
  return groups(godan, ichidan);
}

/** From what goes before て or た (`voiced`: before で or だ). */
function fromTe(body: string, voiced: boolean): Groups {
  if (!body) return [];
  if (SHARED_TE[body] && voiced === (body === 'よん')) return [SHARED_TE[body].map(word)];
  const prefix = body.slice(0, -1);
  const last = body.at(-1);
  if (voiced) {
    if (!prefix) return [];
    if (last === 'ん') return groups(word(`${prefix}む`), word(`${prefix}ぶ`), word(`${prefix}ぬ`));
    return last === 'い' ? groups(word(`${prefix}ぐ`)) : [];
  }
  if (body === 'し') return groups(word('する'));
  if (body === 'き') return [[word('くる'), word('きる')]];
  if (last === 'し') return shi(prefix);
  if (last === 'っ') {
    if (!prefix) return [];
    if (prefix.endsWith('行')) return groups(word(`${prefix}く`));
    return groups(word(`${prefix}る`), word(`${prefix}う`), word(`${prefix}つ`));
  }
  const godan = last === 'い' && prefix ? word(`${prefix}く`) : null;
  return groups(godan, canBeIchidan(body) ? word(`${body}る`) : null);
}

function fromNegative(body: string): Groups {
  if (!body) return [];
  if (body === 'こ') return groups(word('くる'));
  if (body.endsWith('し')) return groups(suru(body.slice(0, -1)));
  const prefix = body.slice(0, -1);
  const ending = FROM_A[body.at(-1)!];
  return groups(prefix && ending ? word(prefix + ending) : null, canBeIchidan(body) ? word(`${body}る`) : null);
}

/** What is left of `term` without the first of `endings` it has, or null if it has none of them. */
function without(term: string, endings: string[]): { body: string; ending: string } | null {
  const ending = endings.find((end) => term.length > end.length && term.endsWith(end));
  return ending ? { body: term.slice(0, -ending.length), ending } : null;
}

function conjugated(typed: string): Groups {
  // A question, such as 食べますか.
  const term = typed.replace(/(?<=ます|ました|ません|ませんでした|ましょう)か$/, '');
  // ～ている and its forms. The short ones, such as 捨てます, can also belong to a verb in てる.
  const ongoing = term.match(/^(.+?)([てで])(い?)(る|た|ます|ました|ません|ない)$/);
  const ongoingGroups = ongoing ? fromTe(ongoing[1], ongoing[2] === 'で') : [];
  if (ongoingGroups.length && ongoing![3]) return ongoingGroups;

  const polite = without(term, ['ませんでした', 'ましょう', 'ました', 'ません', 'ます']);
  if (polite) {
    const plain = fromStem(polite.body);
    if (!ongoingGroups.length) return plain;
    const [first = [], ...rest] = ongoingGroups;
    const [other = [], ...more] = plain;
    return [[...first, ...other], ...rest, ...more];
  }

  const found: Groups = [...ongoingGroups];
  const wanting = without(term, ['たくなかった', 'たくない', 'たかった', 'たい']);
  if (wanting) found.push(...fromStem(wanting.body));
  const negative = without(term, ['なかった', 'ないで', 'なくて', 'なければ', 'ない']);
  if (negative) found.push(...fromNegative(negative.body));
  const adjective = without(term, ['くなかった', 'くない', 'かった', 'くて', 'ければ']);
  if (adjective) {
    const { body } = adjective;
    // よかった is いい.
    if (body.endsWith('よ')) found.push(...groups(word(`${body.slice(0, -1)}いい`)));
    found.push(...groups(word(`${body}い`)));
  }
  const te = without(term, ['てください', 'でください', 'たら', 'だら', 'て', 'た', 'で', 'だ']);
  if (te) found.push(...fromTe(te.body, /^[でだ]/.test(te.ending)));
  return found;
}

/** The stem alone, such as かぶり. Many nouns look like one, so a kana word gets a single guess. */
function bareStem(term: string): Groups {
  const last = term.at(-1)!;
  // せんせい and とけい end in a long vowel, not in a verb's stem.
  const longVowel = last === 'い' && E_ROW.includes(term.at(-2)!);
  if (!`${I_ROW}${E_ROW}`.includes(last) || longVowel) return [];
  const found = fromStem(term);
  return KANJI.test(term) ? found : found.slice(0, 1);
}

export function deconjugate(term: string): Candidate[][] {
  if (term.length < 2 || !JAPANESE_WORD.test(term)) return [];
  let found = conjugated(term);
  if (!found.length) found = bareStem(term);
  const seen = new Set([term]);
  return found
    .map((group) => group.filter((candidate) => {
      const key = candidate.suru ? `${candidate.word}する` : candidate.word;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    }))
    .filter((group) => group.length > 0);
}
