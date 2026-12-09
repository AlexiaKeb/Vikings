// Translittération d'un prénom (orthographe française) en runes.
// Approche : on transcrit l'écriture, avec quelques règles de son du français (ch, ou, qu, c doux…).
// Convention runique : pas de lettre doublée, h muet supprimé, mots séparés par ᛫.
// À FAIRE VALIDER par une source sérieuse avant la mise en ligne (voir CLAUDE.md).

export type Futhark = 'ancien' | 'recent';

const ELDER: Record<string, string> = {
  a: 'ᚨ', b: 'ᛒ', c: 'ᚲ', d: 'ᛞ', e: 'ᛖ', f: 'ᚠ', g: 'ᚷ', i: 'ᛁ', j: 'ᛃ', k: 'ᚲ', l: 'ᛚ', m: 'ᛗ',
  n: 'ᚾ', o: 'ᛟ', p: 'ᛈ', q: 'ᚲ', r: 'ᚱ', s: 'ᛊ', t: 'ᛏ', u: 'ᚢ', v: 'ᚹ', w: 'ᚹ', x: 'ᚲᛊ', y: 'ᛁ', z: 'ᛉ',
  TH: 'ᚦ', NG: 'ᛜ', S: 'ᛊ', K: 'ᚲ', U: 'ᚢ', F: 'ᚠ', Y: 'ᛃ',
};

const YOUNGER: Record<string, string> = {
  a: 'ᛅ', b: 'ᛒ', c: 'ᚴ', d: 'ᛏ', e: 'ᛁ', f: 'ᚠ', g: 'ᚴ', i: 'ᛁ', j: 'ᛁ', k: 'ᚴ', l: 'ᛚ', m: 'ᛘ',
  n: 'ᚾ', o: 'ᚬ', p: 'ᛒ', q: 'ᚴ', r: 'ᚱ', s: 'ᛋ', t: 'ᛏ', u: 'ᚢ', v: 'ᚢ', w: 'ᚢ', x: 'ᚴᛋ', y: 'ᛁ', z: 'ᛋ',
  TH: 'ᚦ', NG: 'ᚾᚴ', S: 'ᛋ', K: 'ᚴ', U: 'ᚢ', F: 'ᚠ', Y: 'ᛁ',
};

export const WORD_SEPARATOR = '᛫';

/** Découpe un mot en sons (jetons). Majuscules = sons issus d'une règle (digramme, c doux…). */
export function tokenize(word: string): string[] {
  const w = word
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '') // accents
    .replace(/æ/g, 'ae')
    .replace(/ø/g, 'o')
    .replace(/[^a-z]/g, '');
  const out: string[] = [];
  let i = 0;
  while (i < w.length) {
    const two = w.slice(i, i + 2);
    const next = w[i + 1] ?? '';
    if (two === 'th') { out.push('TH'); i += 2; continue; }
    if (two === 'ng') { out.push('NG'); i += 2; continue; }
    if (two === 'ch') { out.push('S'); i += 2; continue; } // « ch » français : son proche de s
    if (two === 'ph') { out.push('F'); i += 2; continue; }
    if (two === 'qu') { out.push('K'); i += 2; continue; }
    if (two === 'ou') { out.push('U'); i += 2; continue; }
    const c = w[i];
    if (c === 'h') { i += 1; continue; } // h muet
    if (c === 'c' && /[eiy]/.test(next)) { out.push('S'); i += 1; continue; } // c doux : Céline
    if (c === 'y' && i === 0 && /[aeiou]/.test(next)) { out.push('Y'); i += 1; continue; } // y consonne : Yann
    out.push(c);
    i += 1;
  }
  // Pas de son doublé : Anne → Ane, Mattéo → Matéo
  return out.filter((t, k) => k === 0 || t.toLowerCase() !== out[k - 1].toLowerCase());
}

export function toRunes(text: string, futhark: Futhark = 'recent'): string {
  const table = futhark === 'ancien' ? ELDER : YOUNGER;
  return text
    .trim()
    .split(/[\s-]+/)
    .filter(Boolean)
    .map((word) => {
      const runes = tokenize(word).map((t) => table[t] ?? '').join('');
      // Une règle peut produire deux runes identiques de suite (ex. ancien : c doux + s) : on les fusionne.
      return [...runes].filter((r, k, arr) => k === 0 || r !== arr[k - 1]).join('');
    })
    .filter(Boolean)
    .join(WORD_SEPARATOR);
}
