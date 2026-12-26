#!/usr/bin/env node
// Runs against the local Firebase emulator only: npm run test:rules (needs Java).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const host = process.env.FIREBASE_DATABASE_EMULATOR_HOST;
if (!host) throw new Error('Start this script through "npm run test:rules"; it must never reach the live database.');
const url = path => `http://${host}/${path}.json?ns=chromavore-rules-test`;
const owner = { Authorization: 'Bearer owner' };
const call = async (method, path, body, headers = {}) =>
  (await fetch(url(path), { method, headers, body: body === undefined ? undefined : JSON.stringify(body) })).status;

const rules = readFileSync(new URL('../database.rules.json', import.meta.url), 'utf8');
const put = await fetch(url('.settings/rules'), { method: 'PUT', headers: owner, body: rules });
assert.equal(put.status, 200, await put.text());
await call('DELETE', '', undefined, owner);

const CODE = 'CHV-ABCDEFGH2345';
const profile = (syncCode = CODE) => ({ pseudo: 'NEO', syncCode, careerGhosts: 12, skillUpgrades: { chrono_tank: 2 }, badges: { a: true } });
const entry = (kills, score, extra = {}) => ({ pseudo: 'NEO', score, kills, streak: 3, mode: 'arcade', date: '2026-01-01T00:00:00.000Z', ...extra });
await call('PUT', 'players/OLDPLAYER', { pseudo: 'OLDPLAYER', syncCode: 'CHV-ABCD', careerGhosts: 5 }, owner);

const cases = [
  ['a profile is saved under its own code', 'PUT', `players/${CODE}`, profile(), true],
  ['its owner can read it back', 'GET', `players/${CODE}`, undefined, true],
  ['its owner can update it', 'PUT', `players/${CODE}`, profile(), true],
  ['profiles cannot be listed', 'GET', 'players', undefined, false],
  ['the whole database cannot be read', 'GET', '', undefined, false],
  ['older profiles keyed by nickname are no longer readable', 'GET', 'players/OLDPLAYER', undefined, false],
  ['older profiles cannot be overwritten', 'PUT', 'players/OLDPLAYER', profile(), false],
  ['a short code is refused', 'PUT', 'players/CHV-ABCD', profile('CHV-ABCD'), false],
  ['a profile cannot carry another code', 'PUT', 'players/CHV-ZZZZZZZZZZZZ', profile(), false],
  ['a profile cannot be deleted', 'DELETE', `players/${CODE}`, undefined, false],
  ['all profiles cannot be deleted', 'DELETE', 'players', undefined, false],
  ['a first score is accepted', 'PUT', 'leaderboard/arcade/NEO', entry(10, 1000), true],
  ['the leaderboard is public', 'GET', 'leaderboard', undefined, true],
  ['fewer kills never replace a score', 'PUT', 'leaderboard/arcade/NEO', entry(9, 9999), false],
  ['equal kills with a lower score are refused', 'PUT', 'leaderboard/arcade/NEO', entry(10, 999), false],
  ['equal kills with a higher score are accepted', 'PUT', 'leaderboard/arcade/NEO', entry(10, 1001), true],
  ['more kills are accepted', 'PUT', 'leaderboard/arcade/NEO', entry(11, 5), true],
  ['a score cannot be deleted', 'DELETE', 'leaderboard/arcade/NEO', undefined, false],
  ['the leaderboard cannot be deleted', 'DELETE', 'leaderboard', undefined, false],
  ['the leaderboard cannot be replaced at once', 'PUT', 'leaderboard', { arcade: { NEO: entry(99, 99) } }, false],
  ['an unknown board is refused', 'PUT', 'leaderboard/other/NEO', entry(1, 1, { mode: 'other' }), false],
  ['a malformed score is refused', 'PUT', 'leaderboard/arcade/BAD', entry('many', 1), false],
  ['unknown fields are refused', 'PUT', 'leaderboard/arcade/BAD', entry(1, 1, { html: 'x' }), false],
  ['a long nickname is refused', 'PUT', 'leaderboard/arcade/BAD', entry(1, 1, { pseudo: 'THIRTEENCHARS' }), false]
];
for (const [name, method, path, body, allowed] of cases) {
  const status = await call(method, path, body);
  assert.equal(status === 200, allowed, `${name}: HTTP ${status}`);
  if (!allowed) assert.ok([401, 403].includes(status), `${name}: HTTP ${status}`);
  console.log(`PASS ${name}`);
}
console.log(`\n${cases.length} database rule checks passed.`);
