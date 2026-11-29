import test from 'node:test';
import assert from 'node:assert/strict';
import { createHeadControl } from '../src/head.js';
import { loadCalibration, storeCalibration, validHandCalibration, sameCamera } from '../src/calibration-store.js';
const profile = { neutral: { yaw: 0, pitch: 0 }, left: -20, right: 20, down: 18 };
function setup() {
  const h = createHeadControl(); let now = 0;
  const tick = (yaw, pitch = 0) => { now += 67; const state = h.read(yaw === null ? null : { yaw, pitch }, now); return { ...h.frame(now), ...state }; };
  const hold = (yaw, pitch = 0, frames = 40) => { let r; for (let i = 0; i < frames; i++) r = tick(yaw, pitch); return r; };
  assert(h.restore(profile)); hold(0);
  return { h, tick, hold };
}
test('center and turned positions resist stationary noise', () => {
  const { tick, hold } = setup();
  for (let i = 0; i < 100; i++) assert.equal(tick(Math.sin(i) * .8, Math.cos(i) * .8).yaw, 0);
  const before = hold(12, 9, 100);
  let maxYaw = 0, maxPitch = 0;
  for (let i = 0; i < 100; i++) {
    const v = tick(12 + Math.sin(i) * .7, 9 + Math.cos(i) * .7);
    maxYaw = Math.max(maxYaw, Math.abs(v.yaw - before.yaw));
    maxPitch = Math.max(maxPitch, Math.abs(v.pitch - before.pitch));
  }
  assert(maxYaw < .6, String(maxYaw)); assert(maxPitch < .6, String(maxPitch));
});
test('one-frame spike and lost face cannot rotate the view', () => {
  const { tick, hold } = setup();
  const v = hold(12, 0, 100);
  assert.equal(tick(-40).yaw, v.yaw);
  const settled = hold(12, 0, 50);
  for (let i = 0; i < 20; i++) assert.equal(tick(null).yaw, settled.yaw);
  assert.equal(tick(-20).yaw, settled.yaw);
  assert(hold(-20).yaw < -25);
});
test('slow deliberate turns and nods still move the view; gain is adjustable', () => {
  const { h, tick, hold } = setup();
  for (let yaw = 0; yaw <= 16; yaw += .4) tick(yaw, yaw);
  const normal = hold(16, 16);
  assert(normal.yaw > 25); assert(normal.pitch > 45);
  h.setSensitivity(.5, .5);
  const reduced = hold(16, 16);
  assert(reduced.yaw < normal.yaw * .6); assert(reduced.pitch < normal.pitch * .6);
});
test('full calibration rejects narrow turns and drift, then exports valid medians', () => {
  const h = createHeadControl(); h.begin(); let now = 0;
  const hold = (yaw, pitch = 0, count = 20) => { let s; for (let i = 0; i < count; i++) s = h.read({ yaw, pitch }, now += 67); return s; };
  assert.equal(hold(0).step, 'left'); assert.equal(hold(6).step, 'left');
  assert.equal(hold(-20).step, 'right'); assert.equal(hold(-20).step, 'right');
  assert.equal(hold(20).step, 'down'); assert.equal(hold(0, 4).step, 'down');
  assert.equal(hold(0, 18).step, 'done'); assert.deepEqual(h.exportCalibration(), profile);
  assert.equal(h.restore({ ...profile, down: 2 }), false);
});
test('storage accepts completed profiles and rejects corrupt or mismatched data', () => {
  const memory = new Map();
  globalThis.localStorage = { getItem: k => memory.get(k) ?? null, setItem: (k,v) => memory.set(k,v) };
  const hands = { low: { pullX: .1, pullY: .1, aimY: .5, gap: .1 }, high: { pullX: .4, pullY: .1, aimY: .5, gap: .15 }, release: { pullX: .4, pullY: .1, aimY: .5, gap: .9 } };
  assert(validHandCalibration(hands, true)); assert.equal(loadCalibration(true), null);
  assert(storeCalibration(true, hands, profile, { deviceId: 'test', width: 640, height: 480 }, { yaw: 1, pitch: 1 }));
  assert.deepEqual(loadCalibration(true).hands, hands); assert.equal(loadCalibration(false), null);
  assert(!sameCamera({deviceId:'a'}, {deviceId:'b'}));
  memory.set('pine-range-calibration-v1-3d', '{broken'); assert.equal(loadCalibration(true), null);
  globalThis.localStorage = { getItem() { throw Error('blocked'); }, setItem() { throw Error('blocked'); } };
  assert.equal(loadCalibration(true), null); assert.equal(storeCalibration(true, hands, profile, null, {}), false);
});
