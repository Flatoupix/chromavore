#!/usr/bin/env node
// Checks that the LIVE database enforces database.rules.json. It never changes data:
// the only write attempted is the deletion of a key that does not exist.
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../src/config/firebase.ts', import.meta.url), 'utf8');
const dbUrl = source.match(/databaseURL:\s*['"]([^'"]+)['"]/)?.[1].replace(/\/+$/, '');
if (!dbUrl) throw new Error('databaseURL is empty in src/config/firebase.ts');

const checks = [
  ['leaderboard is readable', 'GET', 'leaderboard.json?shallow=true', true],
  ['player profiles cannot be listed', 'GET', 'players.json?shallow=true', false],
  ['leaderboard entries cannot be deleted', 'DELETE', 'leaderboard/arcade/__RULES_PROBE__.json', false]
];
let failed = 0;
for (const [name, method, path, allowed] of checks) {
  const { ok, status } = await fetch(`${dbUrl}/${path}`, { method });
  const pass = allowed ? ok : status === 401 || status === 403;
  if (!pass) failed++;
  console.log(`${pass ? 'PASS' : 'FAIL'} ${name} (HTTP ${status})`);
}
if (failed) {
  console.error('\nPublish database.rules.json in Firebase Console > Realtime Database > Rules.');
  process.exitCode = 1;
}
