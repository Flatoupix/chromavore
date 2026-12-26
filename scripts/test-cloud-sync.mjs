#!/usr/bin/env node
import assert from 'node:assert/strict';
import { createServer } from 'vite';

// Fake storage, clock and network: nothing leaves this process.
const storage = new Map();
globalThis.localStorage = {
  getItem: key => storage.get(key) ?? null,
  setItem: (key, value) => storage.set(key, String(value)),
  removeItem: key => storage.delete(key)
};
const requests = [];
let remote = null;
globalThis.fetch = async (url, options = {}) => {
  requests.push({ url, method: options.method ?? 'GET', body: options.body && JSON.parse(options.body) });
  return { ok: true, status: 200, json: async () => remote };
};
const realTimers = { setTimeout, clearTimeout };
const vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom' });
let checks = 0;
const check = async (name, run) => { requests.length = 0; await run(); checks++; console.log(`PASS ${name}`); };

try {
  const { FIREBASE_CONFIG } = await vite.ssrLoadModule('/src/config/firebase.ts');
  FIREBASE_CONFIG.databaseURL = 'https://example.invalid';
  storage.set('chv_profile_v1', JSON.stringify({
    pseudo: 'NEO', syncCode: 'CHV-8429', careerGhosts: 640, accountLevel: 7, accountXp: 10, skillPoints: 2,
    skillUpgrades: { chrono_tank: 1 }, hiScore: 900, arcadeHiScore: 900, customHiScore: 300, bestMadnessKills: 40, badges: {}, updatedAt: ''
  }));
  let pending = null;
  globalThis.setTimeout = (run, delay) => (pending = { run, delay });
  globalThis.clearTimeout = () => { pending = null; };
  const { profileManager, SYNC_CODE } = await vite.ssrLoadModule('/src/systems/ProfileManager.ts');
  const { leaderboard } = await vite.ssrLoadModule('/src/systems/Leaderboard.ts');

  await check('a short code is replaced once and progress is kept', () => {
    const code = profileManager.profile.syncCode;
    assert.match(code, SYNC_CODE);
    assert.equal(profileManager.profile.careerGhosts, 640);
    assert.equal(new profileManager.constructor().profile.syncCode, code);
  });
  await check('records from the old score scale are archived, kill records are kept', () => {
    const { profile } = new profileManager.constructor();
    assert.deepEqual(profile.archivedScores, { overall: 900, arcade: 900, custom: 300 });
    assert.deepEqual([profile.hiScore, profile.arcadeHiScore, profile.customHiScore], [0, 0, 0]);
    assert.equal(profile.bestMadnessKills, 40);
    profile.arcadeHiScore = 50;
    assert.equal(new profileManager.constructor().profile.archivedScores.arcade, 900);
  });
  await check('100 saves send one request, with the latest state', () => {
    profileManager.flushRemote();
    requests.length = 0;
    for (let i = 1; i <= 100; i++) { profileManager.profile.careerGhosts = 640 + i; profileManager.saveProfile(); }
    assert.equal(requests.length, 0);
    assert.equal(JSON.parse(storage.get('chv_profile_v1')).careerGhosts, 740);
    assert.ok(pending.delay >= 10000);
    pending.run();
    assert.equal(requests.length, 1);
    assert.equal(requests[0].body.careerGhosts, 740);
    assert.equal(requests[0].url, `https://example.invalid/players/${profileManager.profile.syncCode}.json`);
  });
  await check('flushing without pending changes sends nothing', () => {
    profileManager.flushRemote();
    assert.equal(requests.length, 0);
  });
  await check('restoring needs the right nickname and a full code', async () => {
    const code = 'CHV-ABCDEFGH2345';
    remote = { ...profileManager.profile, pseudo: 'TRINITY', syncCode: code, careerGhosts: 9000 };
    assert.equal(await profileManager.restoreProfile('NEO', code), false);
    assert.equal(await profileManager.restoreProfile('TRINITY', 'CHV-8429'), false);
    assert.equal(await profileManager.restoreProfile('trinity', code.toLowerCase()), true);
    assert.equal(profileManager.profile.careerGhosts, 9000);
  });
  await check('the shared default nickname is never published', async () => {
    const base = { score: 10, kills: 2, mode: 'arcade', date: '' };
    assert.equal(await leaderboard.pushRemote({ ...base, pseudo: 'PLAYER1' }), false);
    assert.equal(requests.length, 0);
    assert.equal(await leaderboard.pushRemote({ ...base, pseudo: 'NEO' }), true);
    assert.equal(requests.length, 1);
  });
  await check('a sync does not send back scores the server already has', async () => {
    const neo = { pseudo: 'NEO', score: 10, kills: 2, mode: 'arcade', date: 'x' };
    remote = { arcade: { NEO: neo }, custom: { NEO: { ...neo, mode: 'custom' } } };
    await leaderboard.syncRemote();
    requests.length = 0;
    await leaderboard.syncRemote();
    assert.deepEqual(requests.map(r => r.method), ['GET']);
  });
  console.log(`\n${checks} cloud sync checks passed.`);
} finally {
  Object.assign(globalThis, realTimers);
  await vite.close();
}
