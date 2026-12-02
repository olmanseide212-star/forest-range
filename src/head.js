import { clamp } from './physics.js';

export const yawLimit = 44;
export const huntYawLimit = 60;
export const downLimit = 68;
export const upLimit = 19;
const zeroPose = () => ({ yaw: 0, pitch: 0 });
const median = values => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
const difference = (a, b) => (a - b + 540) % 360 - 180;
const validPose = p => p && [p.yaw, p.pitch].every(Number.isFinite);
const separation = (a, b) => Math.max(Math.abs(difference(a.yaw, b.yaw)), Math.abs(difference(a.pitch, b.pitch)));

export function poseFromFace(matrix) {
  const d = matrix?.data;
  if (!d || ![d[8], d[9], d[10]].every(Number.isFinite) || Math.hypot(d[8], d[10]) < 0.1) return null;
  return { yaw: Math.atan2(d[8], d[10]) * 180 / Math.PI,
    pitch: Math.atan2(d[9], Math.hypot(d[8], d[10])) * 180 / Math.PI };
}

export function validHeadCalibration(c) {
  return c && validPose(c.neutral) && [c.left, c.right, c.down].every(Number.isFinite)
    && Math.abs(c.neutral.yaw) <= 24 && Math.abs(c.neutral.pitch) <= 32
    && Math.abs(c.left) >= 10 && Math.abs(c.left) <= 36
    && Math.abs(c.right) >= 10 && Math.abs(c.right) <= 36 && c.left * c.right < 0
    && Math.abs(c.down) >= 8 && Math.abs(c.down) <= 34;
}

export function createHeadControl() {
  let step, neutral, left, right, down, latest, previousFrame;
  let seenAt, samples, desired, view, filtered, anchor, history, pending, recovering, tracking;
  let reuse = false;
  let sensitivity = { yaw: 1, pitch: 1 };
  let profile = { maxYaw: yawLimit, yawDeadzone: 2.5, yawHysteresis: 1.3, smoothTau: 95 };
  function clearSamples() { samples = []; }
  function reset() {
    step = neutral = left = right = down = latest = previousFrame = undefined;
    seenAt = -Infinity;
    desired = zeroPose(); view = zeroPose();
    filtered = anchor = undefined; history = []; pending = []; recovering = true; tracking = false;
    reuse = false; clearSamples();
  }
  reset();
  function begin() { reset(); step = 'center'; }
  function exportCalibration() {
    return step === 'done' ? { neutral: { ...neutral }, left, right, down } : null;
  }
  function restore(c) {
    if (!validHeadCalibration(c)) return false;
    reset();
    ({ left, right, down } = c);
    neutral = { ...c.neutral };
    reuse = true; step = 'center';
    return true;
  }
  function setSensitivity(yaw, pitch) {
    if ([yaw, pitch].every(Number.isFinite)) sensitivity = { yaw: clamp(yaw, .5, 1.5), pitch: clamp(pitch, .5, 1.5) };
  }
  function setProfile({
    maxYaw = yawLimit,
    yawDeadzone = 2.5,
    yawHysteresis = 1.3,
    smoothTau = 95,
  } = {}) {
    profile = {
      maxYaw: clamp(maxYaw, 20, 75),
      yawDeadzone: clamp(yawDeadzone, 0.5, 8),
      yawHysteresis: clamp(yawHysteresis, 0.4, 5),
      smoothTau: clamp(smoothTau, 40, 260),
    };
    desired.yaw = clamp(desired.yaw, -profile.maxYaw, profile.maxYaw);
    view.yaw = clamp(view.yaw, -profile.maxYaw, profile.maxYaw);
  }
  function read(pose, now) {
    if (!validPose(pose) || Math.abs(pose.yaw) > 80 || Math.abs(pose.pitch) > 70) {
      latest = undefined; tracking = false; recovering = true; pending = []; clearSamples();
      desired = { ...view };
      return { step, tracked: false };
    }
    const gap = now - seenAt;
    if (gap > 220) { clearSamples(); recovering = true; pending = []; desired = { ...view }; }
    seenAt = now;
    if (!step) return { step, tracked: true };
    if (step === 'done') {
      // A single bad frame must not rotate the camera. Confirm recovery or
      // large jumps across several consecutive, consistent observations.
      if (recovering || (filtered && separation(pose, filtered) > 12)) {
        if (pending.length && separation(pose, pending[0].pose) > 4) pending = [];
        pending.push({ pose, now });
        tracking = false;
        desired = { ...view };
        if (pending.length < 3 || now - pending[0].now < (recovering ? 260 : 120)) return { step, tracked: false };
        filtered = { ...pose }; anchor = { ...pose }; history = [];
        recovering = false;
      }
      pending = [];
      tracking = true; latest = { ...pose };
      history.push(pose); if (history.length > 3) history.shift();
      const robust = { yaw: median(history.map(p => p.yaw)), pitch: median(history.map(p => p.pitch)) };
      filtered ??= { ...robust }; anchor ??= { ...robust };
      for (const axis of ['yaw', 'pitch']) {
        const error = difference(robust[axis], filtered[axis]);
        const tau = Math.abs(error) > 3 ? 65 : 180;
        filtered[axis] += error * (1 - Math.exp(-clamp(gap, 1, 100) / tau));
        // Hysteresis applies at every viewing angle, not just straight ahead.
        const offset = difference(filtered[axis], anchor[axis]);
        const deadband = axis === 'yaw' ? profile.yawHysteresis : 1.5;
        if (Math.abs(offset) > deadband) anchor[axis] += offset - Math.sign(offset) * deadband;
      }
      const yawDelta = difference(anchor.yaw, neutral.yaw);
      const pitchDelta = difference(anchor.pitch, neutral.pitch);
      const toLeft = Math.sign(yawDelta) === Math.sign(left);
      const yawSpan = Math.max(4, Math.abs(toLeft ? left : right) - profile.yawDeadzone);
      desired.yaw = profile.maxYaw * clamp((Math.abs(yawDelta) - profile.yawDeadzone) / yawSpan * sensitivity.yaw, 0, 1) * (toLeft ? -1 : 1);
      const toDown = Math.sign(pitchDelta) === Math.sign(down);
      desired.pitch = (toDown ? downLimit : -upLimit) * clamp((Math.abs(pitchDelta) - 3) / (Math.abs(down) - 3) * sensitivity.pitch, 0, 1);
      return { step, tracked: true };
    }
    const yawDelta = neutral ? difference(pose.yaw, neutral.yaw) : 0;
    const pitchDelta = neutral ? difference(pose.pitch, neutral.pitch) : 0;
    const eligible = step === 'center' ? Math.abs(pose.yaw) < 24 && Math.abs(pose.pitch) < 32
      : step === 'down' ? Math.abs(pitchDelta) >= 8 && Math.abs(pitchDelta) <= 34 && Math.abs(yawDelta) < 12
      : Math.abs(yawDelta) >= 10 && Math.abs(yawDelta) <= 36 && Math.abs(pitchDelta) < 14
        && (step !== 'right' || Math.sign(yawDelta) !== Math.sign(left));
    if (!eligible) { clearSamples(); return { step, tracked: true, holding: false }; }
    if (samples.length && separation(pose, samples[0].pose) > 2.5) clearSamples();
    samples.push({ pose: { ...pose }, now });
    if (samples.length < 8 || now - samples[0].now < 900) return { step, tracked: true, holding: true };
    const center = { yaw: median(samples.map(s => s.pose.yaw)), pitch: median(samples.map(s => s.pose.pitch)) };
    if (step === 'center') { neutral = center; step = reuse ? 'done' : 'left'; }
    else if (step === 'left') { left = difference(center.yaw, neutral.yaw); step = 'right'; }
    else if (step === 'right') { right = difference(center.yaw, neutral.yaw); step = 'down'; }
    else { down = difference(center.pitch, neutral.pitch); step = 'done'; }
    clearSamples();
    return { step, tracked: true, holding: false };
  }
  function recenter() {
    if (step !== 'done' || !tracking || !latest || performance.now() - seenAt > 220) return false;
    neutral = { ...filtered }; anchor = { ...filtered }; history = [];
    desired = zeroPose();
    return true;
  }
  function frame(now) {
    const delta = previousFrame === undefined ? 16 : clamp(now - previousFrame, 0, 80);
    previousFrame = now;
    if (!tracking || now - seenAt > 220) return { ...view };
    const rate = 1 - Math.exp(-delta / profile.smoothTau);
    view.yaw += (desired.yaw - view.yaw) * rate;
    view.pitch += (desired.pitch - view.pitch) * rate;
    return { ...view };
  }
  return { begin, reset, read, recenter, frame, exportCalibration, restore, setSensitivity, setProfile };
}
