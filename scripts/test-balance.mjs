#!/usr/bin/env node
import assert from 'node:assert/strict';
import { createServer } from 'vite';

// Drives the real Game class with inert browser objects: no rendering, sound or network.
const storage = new Map();
globalThis.localStorage = {
  getItem: key => storage.get(key) ?? null,
  setItem: (key, value) => storage.set(key, String(value)),
  removeItem: key => storage.delete(key)
};
globalThis.fetch = () => { throw new Error('Network access is forbidden in balance tests'); };
const inert = () => new Proxy(function () {}, {
  get: (target, key) => key in target ? target[key]
    : key === Symbol.toPrimitive ? () => 0
    : key === Symbol.iterator ? function* () {}
    : (target[key] = inert()),
  set: (target, key, value) => (target[key] = value, true),
  apply: () => inert(),
  construct: () => inert()
});
globalThis.document = Object.assign(inert(), { readyState: 'complete', hidden: false });
globalThis.window = Object.assign(inert(), { innerWidth: 1280, innerHeight: 800, devicePixelRatio: 1, game: undefined });
globalThis.location = { href: 'http://localhost/', search: '' };
globalThis.Image = globalThis.Audio = class { constructor() { return inert(); } };
globalThis.requestAnimationFrame = () => 0;
Object.defineProperty(globalThis, 'navigator', { value: { getGamepads: () => [], userAgent: '', maxTouchPoints: 0 }, configurable: true });

const vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom' });
let checks = 0;
const check = (name, run) => { run(); checks++; console.log(`PASS ${name}`); };

try {
  const { FIREBASE_CONFIG } = await vite.ssrLoadModule('/src/config/firebase.ts');
  FIREBASE_CONFIG.databaseURL = '';
  const { profileManager } = await vite.ssrLoadModule('/src/systems/ProfileManager.ts');
  const { experienceSystem } = await vite.ssrLoadModule('/src/systems/ExperienceSystem.ts');
  const balance = await vite.ssrLoadModule('/src/config/balance.ts');
  const { badges } = await vite.ssrLoadModule('/src/systems/BadgeSystem.ts');
  badges.unlock = () => {}; // Badges award their own XP, which would hide the amounts under test.
  await vite.ssrLoadModule('/src/main.ts');
  const game = window.game;
  const start = skillUpgrades => {
    Object.assign(profileManager.profile, {
      careerGhosts: 1700, gameMode: 'custom', accountLevel: 60, accountXp: 0, skillUpgrades
    });
    game.startGame();
    game.discoveries.update = () => {};
    game.isModalActive = () => false;
    game.state = 'playing';
  };
  const eat = kind => {
    for (let r = 0; r < game.maze.rows; r++) for (let c = 0; c < game.maze.cols; c++) {
      if (game.maze.dotMap[r][c] === kind) return game.onCollectDot(c, r);
    }
    throw new Error(`No collectible ${kind}`);
  };
  const DOT = 2, PELLET = 3;

  check('Chrono Tank capacity survives dots, pellets and near misses', () => {
    start({ chrono_tank: 5 });
    assert.equal(game.maxChronoEnergy, 200);
    game.chronoEnergy = 180;
    eat(DOT);
    assert.ok(game.chronoEnergy > 180, `dot: ${game.chronoEnergy}`);
    eat(PELLET);
    assert.ok(game.chronoEnergy > 186, `pellet: ${game.chronoEnergy}`);
    const before = game.chronoEnergy;
    const pp = game.player.getPos();
    const ghost = game.enemyManager.enemies[0];
    game.enemyManager.enemies = [ghost];
    Object.assign(ghost, { st: 'active', nm: false, frozen: false, isTitan: false });
    game.enemyManager.getPos = () => ({ x: pp.x + 30, y: pp.y });
    game.player.invuln = 0;
    game.checkCollisions();
    delete game.enemyManager.getPos;
    assert.ok(game.chronoEnergy > before, `near miss: ${game.chronoEnergy}`);
    game.chronoEnergy = 199.9;
    eat(DOT);
    assert.equal(game.chronoEnergy, 200);
  });

  check('Chrono still stops at 100 without Chrono Tank', () => {
    start({});
    game.chronoEnergy = 99.9;
    eat(DOT);
    assert.equal(game.chronoEnergy, 100);
  });

  const xpFrom = action => { profileManager.profile.accountXp = 0; action(); return profileManager.profile.accountXp; };
  check('Aether Harvest adds 15% XP per rank to every source, once', () => {
    for (const rank of [0, 2, 4]) {
      start({ super_frequency: rank });
      const factor = 1 + rank * 0.15;
      assert.equal(xpFrom(() => experienceSystem.addXp(400, 'maze_clear')), Math.round(400 * factor));
      game.combo.m = 1;
      assert.equal(xpFrom(() => game.onKillGhost(game.enemyManager.enemies[0], 50, 50)), Math.round(40 * factor));
      assert.equal(xpFrom(() => eat(PELLET)), Math.round(35 * factor));
    }
  });

  check('each completed loop speeds ghosts up as much as the player', () => {
    start({});
    const travel = loopCount => {
      game.loopCount = loopCount;
      const ghost = game.enemyManager.enemies[0];
      Object.assign(ghost, { st: 'active', frozen: false, isTitan: false, t: 0, speed: 4 });
      game.enemyManager.enemies = [ghost];
      Object.assign(game, { madnessSpawnTimer: 99, singularityIntroTimer: 0, hitlag: 0 });
      game.player.invuln = 99;
      game.update(0.05);
      return ghost.t;
    };
    const first = travel(0);
    assert.ok(Math.abs(first - 0.2 * balance.ghostArenaSpeed(true)) < 1e-9, `first loop: ${first}`);
    assert.ok(Math.abs(travel(3) / first - 1.3) < 1e-9);
  });
  check('opening the 16:9 arena never doubles the pace, and speed then rises smoothly', () => {
    const { playerBaseSpeed, ghostBaseSpeed, ghostArenaSpeed } = balance;
    assert.ok(playerBaseSpeed(true, 500) / playerBaseSpeed(false, 499) < 1.5);
    for (let kills = 500; kills < 4000; kills += 50) {
      const step = playerBaseSpeed(true, kills + 50) - playerBaseSpeed(true, kills);
      assert.ok(step >= 0 && step < 0.1, `${kills}: ${step}`);
    }
    // Late in a run, the fastest ghosts must be able to catch a player who has just opened the arena.
    assert.ok(ghostBaseSpeed('rusher', 200) * ghostArenaSpeed(true) > playerBaseSpeed(true, 500));
    assert.ok(ghostBaseSpeed('stalker', 200) * ghostArenaSpeed(true) < playerBaseSpeed(true, 500));
  });

  check('the game applies the shared speeds to the player and the ghosts', () => {
    for (const [careerGhosts, wide] of [[100, false], [500, true], [3000, true]]) {
      start({});
      profileManager.profile.careerGhosts = careerGhosts;
      game.maze.build(0, wide);
      game.player.reset(game.maze, 1);
      assert.equal(game.player.speed, balance.playerBaseSpeed(wide, careerGhosts));
    }
  });

  check('a 100-kill streak stays on the same scale as clearing arenas', () => {
    start({});
    Object.assign(game, { score: 0, madnessStreak: 0 });
    game.combo.m = 64;
    const ghost = game.enemyManager.enemies[0];
    for (let i = 0; i < 100; i++) { game.combo.m = 64; game.onKillGhost(ghost, 50, 50); }
    assert.equal(game.madnessStreak, 100);
    assert.ok(game.score > 100000 && game.score < 200000, `score: ${game.score}`);
  });
  console.log(`\n${checks} balance checks passed.`);
} finally {
  await vite.close();
}
