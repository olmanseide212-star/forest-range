import test from 'node:test';
import assert from 'node:assert/strict';
import { createHeadControl, huntYawLimit, yawLimit } from '../src/head.js';
import { createGestureController } from '../src/gestures.js';
import { createHuntFlight, eye, huntBounds, huntNeutralAngle, shooter } from '../src/physics3d.js';
import {
  BODY_SCORE,
  createHuntSession,
  getPreyColliders,
  viewingArcAngleDeg,
  VITAL_SCORE,
  WAVE_SIZE,
} from '../src/hunt.js';
import { countTriangles, createDeerMesh, createRabbitMesh } from '../src/prey3d.js';

const profile = { neutral: { yaw: 0, pitch: 0 }, left: -20, right: 20, down: 18 };

function setupHead(options) {
  const h = createHeadControl();
  if (options) h.setProfile(options);
  let now = 0;
  const tick = (yaw, pitch = 0) => {
    now += 67;
    const state = h.read(yaw === null ? null : { yaw, pitch }, now);
    return { ...h.frame(now), ...state };
  };
  const hold = (yaw, pitch = 0, frames = 45) => {
    let r;
    for (let i = 0; i < frames; i++) r = tick(yaw, pitch);
    return r;
  };
  assert(h.restore(profile));
  hold(0);
  return { h, tick, hold };
}

test('hunt head profile reaches ±60° while resisting dead-zone jitter and preserving target-range ±44°', () => {
  const { h, tick, hold } = setupHead({
    maxYaw: huntYawLimit,
    yawDeadzone: 3.5,
    yawHysteresis: 1.8,
    smoothTau: 115,
  });

  // Small head jitter inside dead zone should not move view
  for (let i = 0; i < 60; i++) {
    assert.equal(tick(Math.sin(i * 0.6) * 2.1, 0).yaw, 0);
  }

  // Full calibrated left/right turn reaches ~±60° and never exceeds ±60°
  const rightView = hold(22, 0, 80);
  assert(rightView.yaw > 56 && rightView.yaw <= huntYawLimit, `right=${rightView.yaw}`);
  const leftView = hold(-22, 0, 90);
  assert(leftView.yaw < -56 && leftView.yaw >= -huntYawLimit, `left=${leftView.yaw}`);

  // Switching back to Target Range defaults clamps back to ±44°
  h.setProfile();
  const clamped = hold(-22, 0, 60);
  assert(Math.abs(clamped.yaw) <= yawLimit + 0.01, `clamped=${clamped.yaw}`);
});

test('createHuntFlight rotates arrow launch origin and horizontal direction with aimYaw', () => {
  const straight = createHuntFlight(8, 0.85, 0, () => 0);
  const start0 = straight.position(0);
  assert(Math.abs(start0.x - shooter.x) < 1e-6);
  assert(Math.abs(start0.z - shooter.z) < 1e-6);
  assert(straight.impact.z < -15);
  assert(Math.abs(straight.impact.x) < 0.8);

  const right = createHuntFlight(8, 0.85, 45, () => 0);
  const left = createHuntFlight(8, 0.85, -45, () => 0);
  assert(right.impact.x > 10 && right.impact.z < -10);
  assert(left.impact.x < -10 && left.impact.z < -10);
  // Symmetric range for ±45° on flat terrain
  assert(Math.abs(right.groundRange - left.groundRange) < 0.05);
  // Impact obeys uneven terrain heightAt
  const elevated = createHuntFlight(8, 0.85, 0, () => 0.5);
  assert(Math.abs(elevated.impact.y - 0.5) < 0.02);
  assert(elevated.end < straight.end);
  assert.equal(Math.hypot(right.position(0).x - eye.x, right.position(0).z - eye.z).toFixed(3),
    Math.hypot(shooter.x - eye.x, shooter.z - eye.z).toFixed(3));
});

test('left-hand vertical elevation clamps to comfortable hunt bounds while right-hand pinch-draw-release stays intact', () => {
  const ctrl = createGestureController({ neutralAngle: 10, independentLift: true });
  const low = { grip: true, leftOpen: false, leftScale: 0.12, contactDistance: 0.04, gap: 0.12, openFingers: false, pullX: 0.05, pullY: 0.0, aimY: 0.55 };
  const high = { ...low, pullX: 0.42, gap: 0.14 };
  const release = { ...high, openFingers: true, gap: 0.85 };
  ctrl.setAimConfig({
    neutralAngle: huntNeutralAngle,
    minAngle: huntBounds.min,
    maxAngle: huntBounds.max,
    aimScale: 112,
    aimSmoothing: 0.26,
  });
  ctrl.configure(low, high, release);

  let now = 0;
  // Raise left hand high (small aimY) -> clamps at huntBounds.max (+32°)
  let res;
  for (let i = 0; i < 30; i++) res = ctrl.update(null, now += 33, 0.05);
  assert(res.aim <= huntBounds.max && res.aim > 30, `high aim=${res.aim}`);

  // Lower left hand low (large aimY) -> clamps at huntBounds.min (-14°)
  for (let i = 0; i < 35; i++) res = ctrl.update(null, now += 33, 0.95);
  assert(res.aim >= huntBounds.min && res.aim < -12, `low aim=${res.aim}`);

  // Neutral aim + right-hand pinch-nock -> draw -> open palm release
  for (let i = 0; i < 20; i++) res = ctrl.update({ ...low, aimY: 0.55 }, now += 33);
  assert.equal(res.stage, 'nocked');
  for (let i = 0; i < 10; i++) res = ctrl.update({ ...high, aimY: 0.48 }, now += 33);
  assert.equal(res.stage, 'drawing');
  assert(res.power > 0.7 && res.aim > huntNeutralAngle);
  let shotRes;
  for (let i = 0; i < 4; i++) {
    res = ctrl.update({ ...release, aimY: 0.48 }, now += 33);
    if (res.shot) shotRes = res;
  }
  assert(shotRes?.shot, 'expected open-palm release to fire arrow');
  assert(shotRes.aim >= huntBounds.min && shotRes.aim <= huntBounds.max);
});

test('procedural low-poly deer and rabbit meshes stay well under 2000 triangles', () => {
  const stagTris = countTriangles(createDeerMesh('stag').root);
  const doeTris = countTriangles(createDeerMesh('doe').root);
  const rabbitTris = countTriangles(createRabbitMesh('cottontail').root);
  assert(stagTris > 100 && stagTris < 2000, `stagTris=${stagTris}`);
  assert(doeTris > 100 && doeTris < 2000, `doeTris=${doeTris}`);
  assert(rabbitTris > 100 && rabbitTris < 2000, `rabbitTris=${rabbitTris}`);
});

test('prey roam closed waypoint loops inside ±60° forward arc, face movement direction, and pause to graze', () => {
  const session = createHuntSession({ heightAt: (x, z) => 0.2 * Math.sin(x * 0.1 + z * 0.1) });
  assert.equal(session.prey.length, WAVE_SIZE);

  const sawGrazing = new Set();
  const sawRoaming = new Set();
  const visitedWaypoints = new Map(session.prey.map(p => [p.id, new Set([p.waypointIndex])]));

  for (let step = 0; step < 1800; step++) { // 60 seconds at 30 Hz
    session.update(1 / 30);
    for (const p of session.prey) {
      const arc = Math.abs(viewingArcAngleDeg(p.x, p.z));
      assert(arc <= huntYawLimit - 5, `${p.id} left forward arc: ${arc.toFixed(1)}°`);
      assert(p.z < -6, `${p.id} came too close: z=${p.z}`);
      if (p.state === 'grazing') sawGrazing.add(p.id);
      if (p.state === 'roaming') sawRoaming.add(p.id);
      visitedWaypoints.get(p.id).add(p.waypointIndex);
    }
  }

  assert.equal(sawGrazing.size, WAVE_SIZE, 'every prey should pause to graze');
  assert.equal(sawRoaming.size, WAVE_SIZE, 'every prey should roam between waypoints');
  for (const [id, set] of visitedWaypoints) {
    assert(set.size >= 3, `${id} should advance around its closed waypoint loop (saw ${set.size})`);
  }
});

test('vital hit kills in 1 shot (+100); body hit (+30) triggers flee then kills on 2nd hit; misses and corpses ignore hits', () => {
  const session = createHuntSession({ heightAt: () => 0 });
  const stag = session.prey[0];
  const doe = session.prey[1];

  // Miss well above the deer
  const miss = session.checkFlightSegment(
    { x: stag.x - 1, y: stag.y + 4, z: stag.z },
    { x: stag.x + 1, y: stag.y + 4, z: stag.z },
  );
  assert.equal(miss, null);

  // Vital hit on stag head/chest -> instant kill (+100), remaining drops 5 -> 4
  const stagVital = getPreyColliders(stag).find(c => c.zone === 'vital');
  const vitalHit = session.checkFlightSegment(
    { x: stagVital.center.x, y: stagVital.center.y, z: stagVital.center.z + 1.2 },
    { x: stagVital.center.x, y: stagVital.center.y, z: stagVital.center.z - 1.2 },
  );
  assert.equal(vitalHit.zone, 'vital');
  assert.equal(vitalHit.points, VITAL_SCORE);
  assert.equal(vitalHit.killed, true);
  assert.equal(stag.state, 'dead');
  assert.equal(session.remaining(), WAVE_SIZE - 1);
  assert.equal(session.getScore(), VITAL_SCORE);

  // Already-dead stag ignores subsequent arrows
  assert.equal(session.checkFlightSegment(
    { x: stagVital.center.x, y: stagVital.center.y, z: stagVital.center.z + 1.2 },
    { x: stagVital.center.x, y: stagVital.center.y, z: stagVital.center.z - 1.2 },
  ), null);

  // 1st body hit on doe hindquarters -> +30, flees instead of dying
  const doeBody = getPreyColliders(doe).filter(c => c.zone === 'body').at(-1);
  const bodyHit1 = session.checkFlightSegment(
    { x: doeBody.center.x, y: doeBody.center.y + 0.5, z: doeBody.center.z },
    { x: doeBody.center.x, y: doeBody.center.y - 0.1, z: doeBody.center.z },
  );
  assert.equal(bodyHit1.zone, 'body');
  assert.equal(bodyHit1.points, BODY_SCORE);
  assert.equal(bodyHit1.killed, false);
  assert.equal(bodyHit1.fled, true);
  assert.equal(doe.state, 'fleeing');
  assert.equal(session.remaining(), WAVE_SIZE - 1);

  // 2nd body hit on wounded doe -> +30, kills doe (remaining 5 -> 3)
  const bodyHit2 = session.checkFlightSegment(
    { x: doeBody.center.x, y: doeBody.center.y + 0.5, z: doeBody.center.z },
    { x: doeBody.center.x, y: doeBody.center.y - 0.1, z: doeBody.center.z },
  );
  assert.equal(bodyHit2.zone, 'body');
  assert.equal(bodyHit2.points, BODY_SCORE);
  assert.equal(bodyHit2.killed, true);
  assert.equal(doe.state, 'dead');
  assert.equal(session.remaining(), WAVE_SIZE - 2);
  assert.equal(session.getScore(), VITAL_SCORE + BODY_SCORE * 2);
});

test('killed prey fall over, linger for several seconds, and respawn as a fresh wave at random waypoints once cleared', () => {
  const session = createHuntSession({ heightAt: () => 0 });
  const initialPositions = new Map(session.prey.map(p => [p.id, [p.x, p.z]]));

  // Down all 5 prey via vital hits
  for (const animal of session.prey) {
    const vital = getPreyColliders(animal).find(c => c.zone === 'vital');
    const res = session.checkFlightSegment(
      { x: vital.center.x, y: vital.center.y, z: vital.center.z + 0.5 },
      { x: vital.center.x, y: vital.center.y, z: vital.center.z - 0.5 },
    );
    assert.equal(res.killed, true);
  }
  assert.equal(session.remaining(), 0);
  assert.equal(session.getScore(), WAVE_SIZE * VITAL_SCORE);
  assert.equal(session.getWave(), 1);

  // After 0.6s: fallen completely onto their sides and still visibly lying on the meadow
  for (let i = 0; i < 18; i++) session.update(1 / 30);
  for (const animal of session.prey) {
    assert.equal(animal.state, 'dead');
    assert.equal(animal.visible, true);
    assert(animal.fallProgress >= 0.99, `expected fallen pose, got ${animal.fallProgress}`);
  }

  // After another 4s: corpses clear and Wave 2 spawns automatically with full HP & score preserved
  let spawned = false;
  for (let i = 0; i < 130; i++) {
    const step = session.update(1 / 30);
    if (step.waveJustSpawned) spawned = true;
  }
  assert.equal(spawned, true, 'expected wave 2 to spawn after downed prey linger');
  assert.equal(session.getWave(), 2);
  assert.equal(session.remaining(), WAVE_SIZE);
  assert.equal(session.getScore(), WAVE_SIZE * VITAL_SCORE);
  let movedCount = 0;
  for (const animal of session.prey) {
    assert.equal(animal.visible, true);
    assert.equal(animal.hp, animal.maxHp);
    assert.equal(animal.fallProgress, 0);
    const [ix, iz] = initialPositions.get(animal.id);
    if (Math.hypot(animal.x - ix, animal.z - iz) > 0.5) movedCount++;
  }
  assert(movedCount >= 3, `expected respawn at varied random waypoints, moved=${movedCount}`);

  // Reset restores Wave 1 and zero score
  session.reset();
  assert.equal(session.getScore(), 0);
  assert.equal(session.getWave(), 1);
  assert.equal(session.remaining(), WAVE_SIZE);
});
