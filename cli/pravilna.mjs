#!/usr/bin/env node
// Правілы беларускай арфаграфіі і пунктуацыі ў тэрмінале.

import { parseArgs } from 'node:util';
import { loadRules } from './rules.mjs';
import { search } from './search.mjs';

const HELP = `Правільна! Правілы беларускай арфаграфіі і пунктуацыі (https://pravilna.by)

  pravilna                       спіс усіх параграфаў
  pravilna 19                    увесь § 19
  pravilna 19.4                  § 19, пункт 4
  pravilna калі пішацца апостраф знайсці пункты па словах

  -n, --limit <лік>   колькі пунктаў паказаць у пошуку (звычайна 5)
      --json          вынік у JSON
  -h, --help          гэтая даведка

Код выхаду: 0 — знойдзена, 1 — не знойдзена, 2 — памылка ў камандзе.`;

class UsageError extends Error {}

function main() {
  const { limit, json, help, query } = readArgs();
  if (help) return console.log(HELP);

  const rules = loadRules();
  if (!query) return print(json, listJson(rules), () => listText(rules));

  // «19», «19.4», «§ 19.4», «https://pravilna.by/rules/19/#p4»
  const ref =
    query.match(/^§?\s*(\d+)(?:\.(\d+))?\.?$/) ?? query.match(/pravilna\.by\/rules\/(\d+)\/?(?:#p(\d+))?$/);
  if (ref) {
    const { rule, points } = find(rules, Number(ref[1]), ref[2] && Number(ref[2]));
    return print(json, { ...rule, points }, () => ruleText(rule, points));
  }

  const hits = search(rules, query);
  const shown = hits.slice(0, limit);
  if (!shown.length && !json) return notFound(`Нічога не знойдзена: ${query}`);
  print(json, { query, total: hits.length, results: shown.map(hitJson) }, () => hitsText(query, hits.length, shown));
  if (!shown.length) process.exitCode = 1;
}

function readArgs() {
  let args;
  try {
    args = parseArgs({
      args: protectSuffixes(process.argv.slice(2)),
      allowPositionals: true,
      options: {
        limit: { type: 'string', short: 'n', default: '5' },
        json: { type: 'boolean', default: false },
        help: { type: 'boolean', short: 'h', default: false },
      },
    });
  } catch {
    throw new UsageError(`Незразумелая опцыя ў камандзе: pravilna ${process.argv.slice(2).join(' ')}`);
  }
  const limit = Number(args.values.limit);
  if (!Number.isInteger(limit) || limit < 1) throw new UsageError(`--limit: патрэбны лік ад 1, а не «${args.values.limit}»`);
  return { ...args.values, limit, query: args.positionals.join(' ').trim() };
}

/** «суфікс -ск-»: злучок перад кірылічнай літарай — частка запыту, а не опцыя. */
function protectSuffixes(argv) {
  return argv.map((arg) => (/^-+\p{Script=Cyrillic}/u.test(arg) ? arg.replace(/^-+/, '') : arg));
}

function find(rules, number, pointNumber) {
  const rule = rules.find((r) => r.number === number);
  if (!rule) return notFound(`Няма § ${number}: ёсць параграфы 1–${rules.at(-1).number}.`, true);
  if (pointNumber === undefined) return { rule, points: rule.points };
  const points = rule.points.filter((p) => p.number === pointNumber);
  if (!points.length) {
    notFound(`У § ${number} няма пункта ${pointNumber}: апошні пункт ${rule.points.at(-1).number}.`, true);
  }
  return { rule, points };
}

function notFound(message, stop = false) {
  console.error(message);
  process.exitCode = 1;
  if (stop) process.exit();
}

const print = (json, data, text) => console.log(json ? JSON.stringify(data, null, 2) : paint(text()));

const listJson = (rules) => rules.map(({ points, ...rule }) => ({ ...rule, points: points.length }));

const hitJson = ({ rule, point }) => ({ ...point, title: rule.title, chapter: rule.chapter, section: rule.section });

function listText(rules) {
  const lines = [];
  let section, chapter;
  for (const rule of rules) {
    if (rule.section !== section) lines.push('', `# ${rule.section}`);
    if (rule.chapter !== chapter) lines.push('', `## ${rule.chapter}`);
    ({ section, chapter } = rule);
    lines.push(`§ ${rule.number}. ${rule.title}`);
  }
  return lines.join('\n').trim();
}

function ruleText(rule, points) {
  const link = points.length === 1 ? points[0].link : rule.link;
  return [`# § ${rule.number}. ${rule.title}`, ...points.map((p) => `${p.number}. ${p.text}`), link].join('\n\n');
}

function hitsText(query, total, shown) {
  const results = shown.map(
    ({ rule, point }) => `## ${point.ref} ${rule.title}\n${shorten(point.text)}\n${point.link}`,
  );
  const footer = `Паказана ${shown.length} з ${total}. Увесь пункт: pravilna ${shown[0].point.ref}`;
  return [...results, footer].join('\n\n');
}

/** Пачатак пункта: чатырох радкоў хапае, каб пазнаць правіла. */
function shorten(text, maxLines = 4, maxLength = 240) {
  const lines = text.split('\n');
  const cut = lines.slice(0, maxLines).map((line) => {
    if (line.length <= maxLength) return line;
    const head = line.slice(0, line.lastIndexOf(' ', maxLength));
    // Не пакідаем незакрытую разметку.
    const open = ['**', '_'].filter((mark) => head.split(mark).length % 2 === 0);
    return `${head}${open.join('')} …`;
  });
  return lines.length > maxLines ? `${cut.join('\n')}\n…` : cut.join('\n');
}

/** У тэрмінале разметка становіцца шрыфтам, у файле або канале застаецца Markdown. */
function paint(text) {
  if (!process.stdout.isTTY || process.env.NO_COLOR) return text;
  return text
    .replace(/^#+ (.*)$/gm, '\x1b[1m$1\x1b[22m')
    .replace(/\*\*([^*]+)\*\*/g, '\x1b[1m$1\x1b[22m')
    .replace(/_([^_]+)_/g, '\x1b[3m$1\x1b[23m');
}

process.stdout.on('error', (error) => {
  if (error.code !== 'EPIPE') throw error; // pravilna 50 | head
});

try {
  main();
} catch (error) {
  if (!(error instanceof UsageError)) throw error;
  console.error(`${error.message}\n\n${HELP}`);
  process.exitCode = 2;
}
