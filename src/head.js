import { clamp } from './physics.js';

const minTurn = 7;
const maxTurn = 36;
const cameraLimit = 44;
const deadZone = 2;

export function yawFromFace(matrix) {
  const data = matrix?.data;
  if (!data || !Number.isFinite(data[8]) || !Number.isFinite(data[10])
      || Math.hypot(data[8], data[10]) < 0.1) return null;
  return Math.atan2(data[8], data[10]) * 180 / Math.PI;
}

function angleDifference(angle, reference) {
  return (angle - reference + 540) % 360 - 180;
}

export function createHeadControl() {
  let step;
  let neutral;
  let left;
  let right;
  let latest;
  let seenAt = -Infinity;
  let steadySince;
  let samples = [];
  let desired = 0;
  let view = 0;
  let previousFrame;

  function reset() {
    step = undefined;
    latest = undefined;
    seenAt = -Infinity;
    desired = view = 0;
    previousFrame = undefined;
    samples = [];
    steadySince = undefined;
  }

  function begin() {
    reset();
    step = 'center';
  }

  function read(yaw, now) {
    if (yaw === null || !Number.isFinite(yaw)) {
      latest = undefined;
      samples = [];
      steadySince = undefined;
      return { step, tracked: false };
    }
    if (now - seenAt > 180) {
      samples = [];
      steadySince = undefined;
    }
    latest = yaw;
    seenAt = now;
    if (step === 'done') {
      const fromCenter = angleDifference(yaw, neutral);
      const toLeft = Math.sign(fromCenter) === Math.sign(left);
      const limit = Math.abs(toLeft ? left : right);
      const amount = clamp((Math.abs(fromCenter) - deadZone) / (limit - deadZone), 0, 1);
      desired = cameraLimit * amount * (toLeft ? -1 : 1);
      return { step, tracked: true };
    }
    if (!step) return { step, tracked: true };
    const delta = step === 'center' ? 0 : angleDifference(yaw, neutral);
    const direction = step !== 'right' || Math.sign(delta) !== Math.sign(left);
    const eligible = step === 'center'
      ? Math.abs(yaw) < 24
      : direction && Math.abs(delta) >= minTurn && Math.abs(delta) <= maxTurn;
    if (!eligible) {
      samples = [];
      steadySince = undefined;
      return { step, tracked: true, holding: false };
    }
    samples.push(yaw);
    if (samples.length > 8) samples.shift();
    if (samples.length < 4 || Math.max(...samples) - Math.min(...samples) > 3.5) {
      steadySince = undefined;
      return { step, tracked: true, holding: false };
    }
    steadySince ??= now;
    if (now - steadySince < 650) return { step, tracked: true, holding: true };

    const mean = samples.reduce((sum, value) => sum + value, 0) / samples.length;
    if (step === 'center') {
      neutral = mean;
      step = 'left';
    } else if (step === 'left') {
      left = angleDifference(mean, neutral);
      step = 'right';
    } else {
      right = angleDifference(mean, neutral);
      step = 'done';
    }
    samples = [];
    steadySince = undefined;
    return { step, tracked: true, holding: false };
  }

  function recenter() {
    if (step !== 'done' || latest === undefined) return false;
    neutral = latest;
    desired = 0;
    return true;
  }

  function frame(now) {
    const delta = previousFrame === undefined ? 16 : clamp(now - previousFrame, 0, 80);
    previousFrame = now;
    view += (desired - view) * (1 - Math.exp(-delta / 112));
    return view;
  }

  return { begin, reset, read, recenter, frame };
}
