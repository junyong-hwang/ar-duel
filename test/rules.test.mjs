import test from 'node:test';
import assert from 'node:assert/strict';
import { Pistol, applyHit, newTally, score, RULES } from '../js/rules.js';
import { hitPart } from '../js/hit.js';

test('6발을 쏘면 재장전 전에는 못 쏜다', () => {
  const gun = new Pistol();
  let now = 0;
  for (let i = 0; i < 6; i++) assert.equal(gun.trigger((now += 1000)), 'fired');
  assert.equal(gun.trigger((now += 1000)), 'empty');
  assert.equal(gun.reload(now), true);
  assert.equal(gun.trigger(now + 100), 'busy');
  gun.finishReload();
  assert.equal(gun.ammo, 6);
  assert.equal(gun.trigger(now + RULES.reloadMs), 'fired');
});

test('연사 간격과 가득 찬 탄창', () => {
  const gun = new Pistol();
  assert.equal(gun.reload(0), false);
  assert.equal(gun.trigger(1000), 'fired');
  assert.equal(gun.trigger(1100), 'busy');
});

test('체력은 0 밑으로 내려가지 않는다', () => {
  assert.equal(applyHit(100, 'head'), 50);
  assert.equal(applyHit(10, 'body'), 0);
  assert.equal(applyHit(100, 'nothing'), 100);
});

test('부위 판정', () => {
  const lm = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0 }));
  const set = (i, x, y) => { lm[i] = { x, y, visibility: 1 }; };
  set(0, .5, .15); set(7, .54, .15); set(8, .46, .15);
  set(11, .62, .3); set(12, .38, .3); set(23, .57, .6); set(24, .43, .6);
  set(13, .72, .45); set(15, .78, .6);
  const at = (x, y) => hitPart(lm, { x: x * 1000, y: y * 1000 }, 1000, 1000);
  assert.equal(at(.5, .15), 'head');
  assert.equal(at(.5, .45), 'body');
  assert.equal(at(.75, .52), 'limb');
  assert.equal(at(.05, .05), null);
});

test('합산 점수', () => {
  const tally = newTally();
  assert.equal(score(tally), 0);
  tally.head = 1; tally.body = 2; tally.limb = 3;
  assert.equal(score(tally), 145);
});
