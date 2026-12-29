// Чытае правілы з content/rules/*.md: тыя самыя файлы, з якіх збіраецца сайт.

import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const RULES_DIR = fileURLToPath(new URL('../content/rules/', import.meta.url));
const SITE = 'https://pravilna.by';

/**
 * @typedef {{ number: number, ref: string, link: string, text: string }} Point
 * @typedef {{ number: number, title: string, chapter: string, section: string, link: string, points: Point[] }} Rule
 */

/** @returns {Rule[]} усе параграфы па парадку */
export function loadRules(dir = RULES_DIR) {
  return readdirSync(dir)
    .filter((name) => /^\d+\.md$/.test(name))
    .map((name) => parseRule(parseInt(name, 10), readFileSync(`${dir}/${name}`, 'utf8')))
    .sort((a, b) => a.number - b.number);
}

export function parseRule(number, source) {
  const [, meta, body] = source.replace(/\r\n/g, '\n').split(/^\+\+\+$/m);
  const field = (name) => meta.match(new RegExp(`^${name}\\s*=\\s*"(.*)"`, 'm'))?.[1] ?? '';
  const link = `${SITE}/rules/${number}/`;

  // Пункт пачынаецца з «N. » у пачатку радка і цягнецца да наступнага.
  const points = body
    .split(/^(?=\d+\. )/m)
    .filter((part) => /^\d+\. /.test(part))
    .map((part) => {
      const [, n, text] = part.match(/^(\d+)\. ([^]*)$/);
      return { number: Number(n), ref: `${number}.${n}`, link: `${link}#p${n}`, text: fixLatin(toMarkdown(text)) };
    });

  return {
    number,
    title: fixLatin(field('title')),
    chapter: fixLatin(field('chapter')),
    section: fixLatin(field('section')),
    link,
    points,
  };
}

/** Прыбірае HTML, пакідае простую разметку: **літара**, _прыклад_, > цытата. */
function toMarkdown(text) {
  return text
    .replace(/<pre>([^]*?)<\/pre>/g, (_, table) => table.trim().replace(/_/g, '').replace(/\n/g, '\n> '))
    .replace(/<\/?blockquote>/g, (tag) => (tag[1] === '/' ? '\n' : '\n> '))
    .replace(/<br\s*\/?>/g, '\n')
    .replace(/<\/?(em|i)>/g, '_')
    .replace(/<\/?strong>/g, '**')
    .replace(/__/g, '**')
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&nbsp;/g, ' ')
    .replace(/&alpha;/g, 'α')
    .replace(/&pi;/g, 'π')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/[ \t]+$/gm, '')
    .replace(/^> *\n+/gm, '> ')
    .replace(/\n{2,}/g, '\n')
    .trim();
}

const LATIN = { a: 'а', c: 'с', e: 'е', i: 'і', o: 'о', p: 'р', x: 'х', y: 'у' };

/** Лацінскія літары-двайнікі ўнутры кірылічнага слова: «cнeг» → «снег». */
export function fixLatin(text) {
  return text.replace(/[\p{L}\u0301]+/gu, (word) =>
    /\p{Script=Cyrillic}/u.test(word)
      ? word.replace(/[aceiopxy]/gi, (ch) => {
          const twin = LATIN[ch.toLowerCase()];
          return ch === ch.toLowerCase() ? twin : twin.toUpperCase();
        })
      : word,
  );
}
