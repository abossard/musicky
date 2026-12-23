import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse, type Token } from '@messageformat/parser';
import { expect, test } from 'vitest';
import { languages } from '../web/words';

type Texts = Record<string, string>;
const HERE = import.meta.dirname;
const files = readdirSync(join(HERE, 'en'));
const read = (language: string): Texts => Object.assign({}, ...files.map((file) => JSON.parse(readFileSync(join(HERE, language, file), 'utf8')) as Texts));
/** The values and the marks in a text: "<b>{name}</b>" has "name" and "<b>". */
const valuesIn = (tokens: Token[]): string[] =>
  tokens.flatMap((token) => (token.type === 'content' ? (token.value.match(/<\w+>/g) ?? []) : 'arg' in token ? [token.arg, ...('cases' in token ? token.cases.flatMap((one) => valuesIn(one.tokens)) : [])] : []));
const valuesOf = (text: string) => [...new Set(valuesIn(parse(text)))].sort();
const english = read('en');

test.each(languages.map((language) => [language]))('%s has each text with the same values', (language) => {
  const own = read(language);
  expect(Object.keys(own).sort()).toEqual(Object.keys(english).sort());
  expect(Object.keys(own).filter((key) => String(valuesOf(own[key])) !== String(valuesOf(english[key])))).toEqual([]);
});

test('each text has the name of its file, and the code uses it', () => {
  const code = ['app/web', 'app/core', 'app/server', 'analysis/src'].flatMap((folder) =>
    readdirSync(folder, { recursive: true, encoding: 'utf8' }).filter((file) => /(?<!\.test)\.(tsx?|py)$/.test(file)).map((file) => readFileSync(join(folder, file), 'utf8'))).join('\n');
  const used = new Set(code.match(/\b[a-z]+(?:_[a-z0-9]+)+\b/g));
  expect(files.flatMap((file) => Object.keys(JSON.parse(readFileSync(join(HERE, 'en', file), 'utf8')) as Texts).filter((key) => !key.startsWith(file.replace('.json', '_')) || !used.has(key)))).toEqual([]);
});

/** Verbs for hands, ears and people. The program shows, saves, adds and exports. The table is in docs/words.md. */
const NOT_FOR_A_PROGRAM = /\b(hears?|heard|listen(s|ing)?|grabs?|sits?|lives? in|stays?|kept|keeps|wants?|knows?|learns?|says?|tells?|speaks?|thinks?|gives?|gave|gets?|got|puts?|picks?|brings?|carr(y|ies)|holds|lands?|rides?|come(s)? from|goes|follows|survives?|remembers?|fits?|magic|seamless(ly)?|effortless(ly)?|powerful|unlock|dive|journey|craft)\b/i;

test('no English text has a verb of a hand or of a person for something that the program does', () => {
  expect(Object.entries(english).filter(([, text]) => NOT_FOR_A_PROGRAM.test(text))).toEqual([]);
});
