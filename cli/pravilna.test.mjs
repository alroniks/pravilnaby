import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { loadRules } from './rules.mjs';
import { search } from './search.mjs';

const CLI = fileURLToPath(new URL('./pravilna.mjs', import.meta.url));
const run = (...args) => spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8' });

const rules = loadRules();

test('66 параграфаў, пункты ў кожным ідуць запар ад 1', () => {
  assert.deepEqual(rules.map((r) => r.number), Array.from({ length: 66 }, (_, i) => i + 1));
  for (const rule of rules) {
    assert.ok(rule.title && rule.chapter && rule.section, `§ ${rule.number}: пустая назва`);
    assert.deepEqual(rule.points.map((p) => p.number), rule.points.map((_, i) => i + 1), `§ ${rule.number}`);
    assert.ok(rule.points.length > 0, `§ ${rule.number}: няма пунктаў`);
  }
});

test('у тэксце не застаецца HTML', () => {
  for (const point of rules.flatMap((r) => r.points)) {
    assert.doesNotMatch(point.text, /<\/?[a-z]+[^>]*>|&#?\w+;/, point.ref);
  }
});

test('параграф, пункт і спасылка паказваюць адно правіла', () => {
  const { stdout, status } = run('19.4');
  assert.equal(status, 0);
  assert.match(stdout, /^# § 19\. Раздзяляльны мяккі знак і апостраф\n\n4\. Апостраф пішацца/);
  assert.match(stdout, /https:\/\/pravilna\.by\/rules\/19\/#p4/);
  for (const same of ['§19.4', '§ 19.4', 'https://pravilna.by/rules/19/#p4']) assert.equal(run(same).stdout, stdout);
  assert.match(run('19').stdout, /\n\n1\. [^]*\n\n5\. /);
});

test('таблица скланення ў § 5 застаецца таблицай', () => {
  assert.match(run('5.4').stdout, /\n> Н\. шэсцьсот +семсот +восемсот\n> Р\. шасцісот/);
});

test('без аргументаў — спіс параграфаў', () => {
  const { stdout } = run();
  assert.match(stdout, /^# Арфаграфія/);
  assert.equal(stdout.match(/^§ \d+\. /gm).length, 66);
});

test('чаго няма — таго няма: код 1 і тлумачэнне', () => {
  for (const [args, message] of [
    [['99'], 'Няма § 99: ёсць параграфы 1–66.'],
    [['12.9'], 'У § 12 няма пункта 9: апошні пункт 7.'],
    [['ыъыъ'], 'Нічога не знойдзена: ыъыъ'],
  ]) {
    const { stdout, stderr, status } = run(...args);
    assert.deepEqual([stdout, stderr.trim(), status], ['', message, 1]);
  }
});

test('памылка ў камандзе — код 2', () => {
  assert.equal(run('--foo').status, 2);
  assert.equal(run('апостраф', '-n', '0').status, 2);
});

test('--json', () => {
  assert.deepEqual(JSON.parse(run('--json', '19.4').stdout).points.map((p) => p.ref), ['19.4']);
  const found = JSON.parse(run('--json', '-n', '2', 'апостраф').stdout);
  assert.equal(found.results.length, 2);
  assert.ok(found.total > 2);
  assert.ok(found.results[0].title && found.results[0].text && found.results[0].link);
  assert.deepEqual(JSON.parse(run('--json', 'ыъыъ').stdout).results, []);
  assert.equal(JSON.parse(run('--json').stdout).length, 66);
});

test('злучок у пачатку суфікса — не опцыя', () => {
  assert.match(run('суфікс', '-ск-').stdout, /^## 23\.21 /);
});

// Запыт → пункты, якія на яго адказваюць. Адзін з іх павінен быць у першых трох.
const LOOKUPS = {
  'калі пішацца апостраф': ['19.4', '19.5'],
  'у нескладовае': ['15.1'],
  'й паміж галоснымі ў запазычаных словах': ['16.3'],
  'мяккі знак не пішацца': ['18.7'],
  'прыстаўка з ці с': ['22.8'],
  'не з дзеясловамі': ['40.2'],
  'часціца ні': ['40.3', '40.4'],
  'прыслоўі праз злучок': ['38.4'],
  'складаныя прыметнікі праз злучок': ['36.2'],
  'перанос слоў': ['41.1', '41.3'],
  'працяжнік паміж дзейнікам і выказнікам': ['61.1', '61.16', '61.17'],
  'коска пры дзеепрыслоўі': ['50.1', '50.3', '50.4'],
  'пабочныя словы': ['52.1', '52.2'],
  зваротак: ['53.1', '53.2'],
  'простая мова': ['64.1'],
  // словы з прыкладаў
  снягі: ['6.1'],
  тэлефон: ['4.4'],
  'па-беларуску': ['38.4'],
  // іншы апостраф; лацінскія «c» і «i»
  "сям'я": ['18.7', '19.4'],
  'cнягi': ['6.1'],
};

for (const [query, want] of Object.entries(LOOKUPS)) {
  test(`пошук: ${query}`, () => {
    const top = search(rules, query).slice(0, 3).map((hit) => hit.point.ref);
    assert.ok(top.some((ref) => want.includes(ref)), `чакалі ${want}, атрымалі ${top}`);
  });
}
