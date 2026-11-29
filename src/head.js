import { clamp } from './physics.js';

const minTurn = 7;
const maxTurn = 36;
export const yawLimit = 44;
export const downLimit = 68;
export const upLimit = 19;
const deadZone = 2;
const zeroPose = () => ({ yaw: 0, pitch: 0 });

export function poseFromFace(matrix) {
  const data = matrix?.data;
  if (!data || ![data[8], data[9], data[10]].every(Number.isFinite)
      || Math.hypot(data[8], data[10]) < 0.1) return null;
  const degrees = 180 / Math.PI;
  return {
    yaw: Math.atan2(data[8], data[10]) * degrees,
    pitch: Math.atan2(data[9], Math.hypot(data[8], data[10])) * degrees,
  };
}

function angleDifference(angle, reference) {
  return (angle - reference + 540) % 360 - 180;
}

export function createHeadControl() {
  let step;
  let neutral;
  let left;
  let right;
  let down;
  let latest;
  let seenAt = -Infinity;
  let steadySince;
  let samples = [];
  let desired = zeroPose();
  let view = zeroPose();
  let previousFrame;

  function clearSamples() {
    samples = [];
    steadySince = undefined;
  }

  function reset() {
    step = neutral = left = right = down = undefined;
    latest = undefined;
    seenAt = -Infinity;
    desired = zeroPose();
    view = zeroPose();
    previousFrame = undefined;
    clearSamples();
  }

  function begin() {
    reset();
    step = 'center';
  }

  function read(pose, now) {
    if (!pose || !Number.isFinite(pose.yaw) || !Number.isFinite(pose.pitch)) {
      latest = undefined;
      clearSamples();
      return { step, tracked: false };
    }
    if (now - seenAt > 180) clearSamples();
    latest = pose;
    seenAt = now;
    if (!step) return { step, tracked: true };

    const { yaw, pitch } = pose;
    const yawDelta = neutral ? angleDifference(yaw, neutral.yaw) : 0;
    const pitchDelta = neutral ? angleDifference(pitch, neutral.pitch) : 0;
    if (step === 'done') {
      const toLeft = Math.sign(yawDelta) === Math.sign(left);
      const limit = Math.abs(toLeft ? left : right);
      const yawAmount = clamp((Math.abs(yawDelta) - deadZone) / (limit - deadZone), 0, 1);
      desired.yaw = yawLimit * yawAmount * (toLeft ? -1 : 1);
      const toDown = Math.sign(pitchDelta) === Math.sign(down);
      const pitchAmount = clamp((Math.abs(pitchDelta) - deadZone) / (Math.abs(down) - deadZone), 0, 1);
      desired.pitch = (toDown ? downLimit : -upLimit) * pitchAmount;
      return { step, tracked: true };
    }
    const turn = Math.abs(yawDelta);
    const tilt = Math.abs(pitchDelta);
    const eligible = step === 'center' ? Math.abs(yaw) < 24 && Math.abs(pitch) < 32
      : step === 'down' ? tilt >= 6 && tilt <= 34 && turn < 12
      : turn >= minTurn && turn <= maxTurn && tilt < 14
        && (step !== 'right' || Math.sign(yawDelta) !== Math.sign(left));
    if (!eligible) {
      clearSamples();
      return { step, tracked: true, holding: false };
    }
    samples.push(pose);
    if (samples.length > 8) samples.shift();
    if (samples.length < 4 || samples.some(frame =>
      Math.abs(frame.yaw - samples[0].yaw) > 3.5 || Math.abs(frame.pitch - samples[0].pitch) > 3.5)) {
      steadySince = undefined;
      return { step, tracked: true, holding: false };
    }
    steadySince ??= now;
    if (now - steadySince < 650) return { step, tracked: true, holding: true };

    const mean = samples.reduce((sum, frame) => ({
      yaw: sum.yaw + frame.yaw / samples.length,
      pitch: sum.pitch + frame.pitch / samples.length,
    }), zeroPose());
    if (step === 'center') {
      neutral = mean;
      step = 'left';
    } else if (step === 'left') {
      left = angleDifference(mean.yaw, neutral.yaw);
      step = 'right';
    } else if (step === 'right') {
      right = angleDifference(mean.yaw, neutral.yaw);
      step = 'down';
    } else {
      down = angleDifference(mean.pitch, neutral.pitch);
      step = 'done';
    }
    clearSamples();
    return { step, tracked: true, holding: false };
  }

  function recenter() {
    if (step !== 'done' || latest === undefined) return false;
    neutral = latest;
    desired = zeroPose();
    return true;
  }

  function frame(now) {
    const delta = previousFrame === undefined ? 16 : clamp(now - previousFrame, 0, 80);
    previousFrame = now;
    const rate = 1 - Math.exp(-delta / 112);
    view.yaw += (desired.yaw - view.yaw) * rate;
    view.pitch += (desired.pitch - view.pitch) * rate;
    return view;
  }

  return { begin, reset, read, recenter, frame };
}
