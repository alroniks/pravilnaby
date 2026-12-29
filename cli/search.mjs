// Пошук пункта па словах: назва параграфа, пачатак пункта, літары, прыклады, астатні тэкст.

import { fixLatin } from './rules.mjs';

const WEIGHT = { title: 3, lead: 2, letters: 2, example: 2, body: 1 };
const STEM_MATCH = 0.7; // супала аснова, а не форма слова
const NOISE = new Set(['ці', 'калі', 'дзе', 'што', 'чаму', 'трэба', 'правіла', 'правілы', 'пра', 'для']);

const ENDINGS = [
  'амі', 'ямі', 'ымі', 'імі', 'ага', 'яга', 'ому', 'аму', 'яму', 'ыя', 'ія', 'ае', 'яе', 'ую', 'юю',
  'ых', 'іх', 'ым', 'ім', 'ай', 'яй', 'ой', 'ей', 'ый', 'ою', 'аю', 'яю', 'ау', 'яу', 'оу', 'еу', 'ам', 'ям', 'ом', 'ем',
  'ах', 'ях', 'ца', 'а', 'я', 'о', 'е', 'э', 'ы', 'і', 'у', 'ю', 'ь', 'й',
].sort((a, b) => b.length - a.length);

/** Словы ў ніжнім рэгістры, без націскаў, з адным апострафам. */
export function words(text) {
  return (
    fixLatin(text.replace(/\u0301/g, ''))
      .toLowerCase()
      .replace(/['ʼ`´]/g, '’')
      .match(/\p{L}+(?:[’-]\p{L}+)*/gu) ?? []
  );
}

function stem(word) {
  const plain = word.replace(/ў/g, 'у').replace(/ё/g, 'е');
  const ending = ENDINGS.find((e) => plain.endsWith(e) && plain.length - e.length >= 3);
  return ending ? plain.slice(0, -ending.length) : plain;
}

function addField(index, text, weight) {
  const exact = new Set();
  for (const word of words(text)) {
    // «па-беларуску» шукаецца і цалкам, і па частках
    exact.add(word);
    if (word.includes('-')) word.split('-').forEach((part) => exact.add(part));
  }
  const stems = new Set([...exact].map(stem));
  for (const word of exact) index.exact.set(word, (index.exact.get(word) ?? 0) + weight);
  for (const root of stems) index.stems.set(root, (index.stems.get(root) ?? 0) + weight * STEM_MATCH);
}

function indexPoint(rule, point) {
  const index = { rule, point, exact: new Map(), stems: new Map() };
  const examples = point.text.match(/_[^_]+_/g) ?? [];
  const letters = point.text.match(/\*\*[^*]+\*\*/g) ?? [];
  addField(index, rule.title, WEIGHT.title);
  addField(index, point.text.split('\n')[0].replace(/_[^_]+_/g, ''), WEIGHT.lead);
  addField(index, letters.join(' '), WEIGHT.letters);
  addField(index, examples.filter((example) => words(example).length === 1).join(' '), WEIGHT.example);
  addField(index, point.text, WEIGHT.body);
  return index;
}

/**
 * @param {import('./rules.mjs').Rule[]} rules
 * @returns {{ rule: import('./rules.mjs').Rule, point: import('./rules.mjs').Point, score: number }[]} лепшыя спачатку
 */
export function search(rules, query) {
  const all = words(query);
  const meaningful = all.filter((word) => !NOISE.has(word));
  const terms = [...new Set(meaningful.length ? meaningful : all)];
  if (!terms.length) return [];

  const points = rules.flatMap((rule) => rule.points.map((point) => indexPoint(rule, point)));
  // Адна літара — гэта сама літара: «ў» не роўная «у».
  const strength = (index, term) =>
    Math.max(index.exact.get(term) ?? 0, term.length > 1 ? (index.stems.get(stem(term)) ?? 0) : 0);

  // Рэдкае слова важнейшае за частае; слова, якога няма ў правілах, змяншае ўпэўненасць.
  const rarity = terms.map((term) => {
    const found = points.filter((index) => strength(index, term) > 0).length;
    return Math.log(1 + points.length / Math.max(found, 1));
  });
  const total = rarity.reduce((sum, value) => sum + value, 0);

  return points
    .map((index) => {
      let score = 0;
      let covered = 0;
      terms.forEach((term, i) => {
        const found = strength(index, term);
        score += found * rarity[i];
        if (found) covered += rarity[i];
      });
      return { rule: index.rule, point: index.point, score: score * (covered / total) };
    })
    .filter((hit) => hit.score > 0)
    .sort((a, b) => b.score - a.score || a.rule.number - b.rule.number || a.point.number - b.point.number);
}
