import { bounds, clamp, lerp } from './physics.js';

function distance(a, b, frameAspect) {
  return Math.hypot((a.x - b.x) * frameAspect, a.y - b.y);
}

function extendedFingers(hand, frameAspect, palmWidth) {
  const wrist = hand[0];
  const fingers = [[5, 6, 8], [9, 10, 12], [13, 14, 16], [17, 18, 20]];
  const straight = fingers.filter(([base, joint, tip]) => {
    const full = distance(hand[tip], hand[base], frameAspect);
    const segments = distance(hand[tip], hand[joint], frameAspect)
      + distance(hand[joint], hand[base], frameAspect);
    return full > palmWidth * 0.55 && full > segments * 0.84
      && distance(hand[tip], wrist, frameAspect) > distance(hand[joint], wrist, frameAspect);
  });
  return straight.length;
}

function palmScale(hand, frameAspect) {
  return Math.max(
    distance(hand[5], hand[17], frameAspect),
    distance(hand[0], hand[9], frameAspect) * 0.68,
    0.018,
  );
}

function isUprightGrip(hand, frameAspect) {
  const wristToKnuckle = distance(hand[0], hand[9], frameAspect);
  const knuckleSpan = distance(hand[5], hand[17], frameAspect);
  const fingersUp = hand[0].y - hand[9].y > wristToKnuckle * 0.45;
  const thumbSideUp = hand[17].y - hand[5].y > knuckleSpan * 0.45;
  return (fingersUp || thumbSideUp)
    && extendedFingers(hand, frameAspect, palmScale(hand, frameAspect)) <= 1;
}

export function describeHands(left, right, frameAspect) {
  if (!left || !right) return null;
  const palmWidth = palmScale(right, frameAspect);
  const gap = Math.min(
    distance(right[4], right[8], frameAspect),
    distance(right[4], right[12], frameAspect),
  ) / palmWidth;
  return {
    grip: isUprightGrip(left, frameAspect),
    gap,
    openFingers: extendedFingers(right, frameAspect, palmWidth) >= 3,
    pullX: (right[9].x - left[9].x) * frameAspect,
    pullY: right[9].y - left[9].y,
    aimY: left[9].y,
  };
}

export function pullDistance(low, high) {
  return Math.hypot(high.pullX - low.pullX, high.pullY - low.pullY);
}

export function createGestureController() {
  let stage = 'ready';
  let previousTime = -Infinity;
  let pinchedFrames = 0;
  let openFrames = 0;
  let aim = 12;
  let power = 0;
  let calibration;
  let missingSince;

  function cancel() {
    stage = 'ready';
    pinchedFrames = 0;
    openFrames = 0;
    power = 0;
    missingSince = undefined;
  }

  function configure(low, high, release) {
    const span = pullDistance(low, high);
    const tightGap = Math.max(low.gap, high.gap);
    calibration = {
      low,
      pinchGap: lerp(tightGap, release.gap, 0.24),
      openGap: lerp(tightGap, release.gap, 0.68),
      span,
      axisX: (high.pullX - low.pullX) / span,
      axisY: (high.pullY - low.pullY) / span,
    };
    aim = 12;
    previousTime = -Infinity;
    cancel();
  }

  function update(hand, now) {
    if (!calibration || now - previousTime > 240) cancel();
    previousTime = now;
    if (!hand) {
      if (stage !== 'ready') {
        missingSince ??= now;
        if (now - missingSince >= 150) cancel();
      } else {
        pinchedFrames = 0;
      }
      openFrames = 0;
      return { stage: stage === 'ready' ? 'lost' : 'pending', aim, power: 0, shot: false };
    }
    if (!calibration) return { stage, aim, power, shot: false };
    const pinched = hand.gap <= calibration.pinchGap;
    const open = hand.openFingers && hand.gap >= calibration.openGap;
    if (missingSince !== undefined) {
      // A reacquired open hand cannot be counted as an intentional release.
      if (!pinched || now - missingSince >= 150) cancel();
      missingSince = undefined;
    }

    const adjusted = clamp(12 + (calibration.low.aimY - hand.aimY) * 128, bounds.min, bounds.max);
    if (openFrames === 0) aim = lerp(aim, adjusted, 0.32);

    if (stage === 'ready') {
      const closeEnough = pullDistance(calibration.low, hand) < calibration.span * 0.28;
      pinchedFrames = hand.grip && pinched && closeEnough ? pinchedFrames + 1 : 0;
      if (pinchedFrames >= 3) stage = 'nocked';
    } else if (pinched) {
      openFrames = 0;
      const alongPull = (hand.pullX - calibration.low.pullX) * calibration.axisX
        + (hand.pullY - calibration.low.pullY) * calibration.axisY;
      const measured = clamp(alongPull / calibration.span, 0, 1);
      power = lerp(power, measured, 0.44);
      stage = power >= 0.17 ? 'drawing' : 'nocked';
    } else if (open) {
      if (stage !== 'drawing') cancel();
      else if (++openFrames >= 3) {
        const release = { stage: 'released', aim, power, shot: true };
        cancel();
        return release;
      }
    } else {
      // Preserve the nock in the transition between pinch and open, while
      // requiring the complete open-palm gesture to persist before release.
      openFrames = 0;
    }
    return { stage, aim, power, shot: false };
  }

  return { configure, update, cancel };
}
