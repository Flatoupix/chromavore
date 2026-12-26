#!/usr/bin/env node
import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ configFile: false, logLevel: 'error', server: { middlewareMode: true, hmr: false }, appType: 'custom' });
let checks = 0;
const check = (name, run) => { run(); checks++; console.log(`PASS ${name}`); };
try {
  const { TouchStick } = await vite.ssrLoadModule('/src/core/TouchStick.ts');
  const { followView, fitView, menuFocus, runInsets, easeCamera } = await vite.ssrLoadModule('/src/ui/MobileView.ts');
  const RIGHT = { x: 1, y: 0 }, UP = { x: 0, y: -1 }, LEFT = { x: -1, y: 0 };

  check('one thumb can chain turns without lifting', () => {
    const stick = new TouchStick();
    stick.start(1, 100, 100, 0);
    assert.equal(stick.move(1, 105, 102), null);
    assert.deepEqual(stick.move(1, 180, 104), RIGHT);
    assert.equal(stick.move(1, 220, 100), null);
    assert.deepEqual(stick.move(1, 212, 60), UP);
    assert.deepEqual(stick.move(1, 150, 58), LEFT);
  });
  check('a slight diagonal drift keeps the direction', () => {
    const stick = new TouchStick();
    stick.start(1, 0, 0, 0);
    stick.move(1, 20, 0);
    assert.equal(stick.move(1, 20, 22), null);
  });
  check('another finger, such as the one on Dash, never disturbs steering', () => {
    const stick = new TouchStick();
    stick.start(7, 0, 0, 0);
    assert.equal(stick.start(8, 300, 300, 5), false);
    assert.equal(stick.move(8, 300, 200), null);
    stick.end(8, 20);
    assert.ok(stick.active);
    assert.deepEqual(stick.move(7, 40, 0), RIGHT);
  });
  check('two quick swipes never trigger Dash, two quick taps do', () => {
    const stick = new TouchStick();
    for (const now of [0, 120]) {
      stick.start(1, 0, 0, now); stick.move(1, 40, 0);
      assert.equal(stick.end(1, now + 60), false);
    }
    stick.start(1, 0, 0, 1000); assert.equal(stick.end(1, 1050), false);
    stick.start(1, 0, 0, 1150); assert.equal(stick.end(1, 1200), true);
    stick.start(1, 0, 0, 1300); assert.equal(stick.end(1, 1350), false);
  });
  check('tiles stay readable and the player stays clear of the buttons', () => {
    for (const [w, h] of [[360, 640], [412, 839], [640, 300], [863, 360], [915, 412]]) {
      for (const cols of [21, 39]) {
        const insets = runInsets(w, h), arenaW = cols * 28;
        for (let x = 1.5; x < cols; x += 1) for (let y = 1.5; y < 21; y += 1) {
          const view = followView(w, h, arenaW, { x: x * 28, y: y * 28 });
          assert.ok(view.scale * 28 >= 16.9, `${w}x${h} ${cols}: ${view.scale * 28}`);
          const px = view.x + x * 28 * view.scale, py = view.y + (88 + y * 28) * view.scale;
          assert.ok(px >= insets.left && px <= w - insets.right && py >= insets.top && py <= h - insets.bottom, `${w}x${h} ${cols} ${x},${y}: ${px},${py}`);
        }
      }
    }
  });
  check('the 4:3 arena stays whole in portrait, and the camera catches up smoothly', () => {
    const view = followView(412, 839, 588, { x: 42, y: 42 });
    assert.ok(588 * view.scale <= 412.01);
    let cam = { x: 0, y: 0 };
    cam = easeCamera(cam, { x: 140, y: 0 }, 1 / 60);
    assert.ok(cam.x > 0 && cam.x < 70);
    for (let i = 0; i < 40; i++) cam = easeCamera(cam, { x: 140, y: 0 }, 1 / 60);
    assert.ok(cam.x > 139);
  });
  check('menus fit entirely and are larger than the full canvas', () => {
    for (const [w, h] of [[412, 839], [863, 360]]) for (const state of ['menu', 'paused', 'gameover']) {
      const focus = menuFocus(state, 1092, 844), view = fitView(w, h, focus);
      assert.ok(focus.w * view.scale <= w + 0.01 && focus.h * view.scale <= h + 0.01);
      assert.ok(view.scale > 1.4 * Math.min(w / 1092, h / 844));
    }
  });
  console.log(`\n${checks} touch checks passed.`);
} finally { await vite.close(); }
