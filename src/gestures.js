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

function isUprightGrip(hand, frameAspect, extendedCount) {
  const wristToKnuckle = distance(hand[0], hand[9], frameAspect);
  const knuckleSpan = distance(hand[5], hand[17], frameAspect);
  const fingersUp = hand[0].y - hand[9].y > wristToKnuckle * 0.45;
  const thumbSideUp = hand[17].y - hand[5].y > knuckleSpan * 0.45;
  return (fingersUp || thumbSideUp) && extendedCount <= 1;
}

export function describeHands(left, right, frameAspect) {
  if (!left || !right) return null;
  const palmWidth = palmScale(right, frameAspect);
  const leftScale = palmScale(left, frameAspect);
  const leftExtended = extendedFingers(left, frameAspect, leftScale);
  const indexGap = distance(right[4], right[8], frameAspect);
  const middleGap = distance(right[4], right[12], frameAspect);
  const finger = right[indexGap < middleGap ? 8 : 12];
  const pinchPoint = { x: (right[4].x + finger.x) / 2, y: (right[4].y + finger.y) / 2 };
  const contactDistance = Math.min(...[5, 9, 17].map(i => distance(pinchPoint, left[i], frameAspect)));
  return {
    grip: isUprightGrip(left, frameAspect, leftExtended),
    leftOpen: leftExtended >= 3,
    leftScale,
    contactDistance,
    gap: Math.min(indexGap, middleGap) / palmWidth,
    openFingers: extendedFingers(right, frameAspect, palmWidth) >= 3,
    pullX: (right[9].x - left[9].x) * frameAspect,
    pullY: right[9].y - left[9].y,
    aimY: left[9].y,
  };
}

function drawDeltaY(low, high, independentLift) {
  return high.pullY - low.pullY + (independentLift ? high.aimY - low.aimY : 0);
}

export function pullDistance(low, high, independentLift = false) {
  return Math.hypot(high.pullX - low.pullX, drawDeltaY(low, high, independentLift));
}

export function createGestureController({ neutralAngle = 12, independentLift = false } = {}) {
  let aimConfig = {
    neutralAngle,
    minAngle: bounds.min,
    maxAngle: bounds.max,
    aimScale: 128,
    aimSmoothing: 0.32,
  };
  let stage = 'ready';
  let previousTime = -Infinity;
  let nockFrames = 0;
  let lastNockFrame = -Infinity;
  let lastGripFrame = -Infinity;
  let nockPull = 0;
  let openFrames = 0;
  let aim = neutralAngle;
  let power = 0;
  let calibration;
  let missingSince;
  let sceneResumeUntil;

  function setAimConfig({
    neutralAngle: nextNeutral = neutralAngle,
    minAngle = bounds.min,
    maxAngle = bounds.max,
    aimScale = 128,
    aimSmoothing = 0.32,
  } = {}) {
    aimConfig = {
      neutralAngle: nextNeutral,
      minAngle,
      maxAngle,
      aimScale,
      aimSmoothing,
    };
    aim = clamp(aim, minAngle, maxAngle);
  }

  function cancel() {
    stage = 'ready';
    nockFrames = 0;
    lastNockFrame = lastGripFrame = -Infinity;
    nockPull = 0;
    openFrames = 0;
    power = 0;
    missingSince = undefined;
    sceneResumeUntil = undefined;
  }

  function pauseForSceneChange(now) {
    if (stage === 'nocked' || stage === 'drawing') {
      sceneResumeUntil = now + 1600;
      openFrames = 0;
    }
  }

  function configure(low, high, release) {
    const span = pullDistance(low, high, independentLift);
    const tightGap = Math.max(low.gap, high.gap);
    calibration = {
      low,
      pinchGap: lerp(tightGap, release.gap, 0.24),
      openGap: lerp(tightGap, release.gap, 0.68),
      span,
      axisX: (high.pullX - low.pullX) / span,
      axisY: drawDeltaY(low, high, independentLift) / span,
    };
    aim = aimConfig.neutralAngle;
    previousTime = -Infinity;
    cancel();
  }

  function update(hand, now, leftY) {
    // A heavier scene render can delay camera callbacks. It may only resume
    // a draw if the next detected frame still shows a deliberate pinch.
    const resuming = sceneResumeUntil !== undefined && now <= sceneResumeUntil
      && hand && hand.gap <= calibration.pinchGap;
    if (sceneResumeUntil !== undefined && !resuming) cancel();
    sceneResumeUntil = undefined;
    if (!calibration || (!resuming && now - previousTime > 240)) cancel();
    previousTime = now;
    const aimY = hand?.aimY ?? leftY;
    if (calibration && Number.isFinite(aimY) && openFrames === 0) {
      const adjusted = clamp(
        aimConfig.neutralAngle + (calibration.low.aimY - aimY) * aimConfig.aimScale,
        aimConfig.minAngle,
        aimConfig.maxAngle,
      );
      aim = lerp(aim, adjusted, aimConfig.aimSmoothing);
    }
    if (!hand) {
      if (stage !== 'ready') {
        missingSince ??= now;
        if (now - missingSince >= 150) cancel();
      } else if (now - lastNockFrame > 110) {
        nockFrames = 0;
      }
      openFrames = 0;
      return { stage: stage === 'ready' ? 'lost' : 'pending', aim, power: 0, shot: false };
    }
    if (!calibration) return { stage, aim, power, shot: false };
    const pinched = hand.gap <= calibration.pinchGap;
    const open = hand.openFingers && hand.gap >= calibration.openGap;
    const heldPinch = !open
      && hand.gap <= Math.min(calibration.pinchGap + 0.10, calibration.openGap - 0.04);
    if (missingSince !== undefined) {
      // A reacquired open hand cannot be counted as an intentional release.
      if (!pinched || now - missingSince >= 150) cancel();
      missingSince = undefined;
    }

    const alongPull = (hand.pullX - calibration.low.pullX) * calibration.axisX
      + drawDeltaY(calibration.low, hand, independentLift) * calibration.axisY;

    if (stage === 'ready') {
      if (hand.grip) lastGripFrame = now;
      if (hand.leftOpen) lastGripFrame = -Infinity;
      const gripping = now - lastGripFrame <= 150;
      const near = alongPull <= calibration.span * 0.48
        && (pullDistance(calibration.low, hand) <= Math.max(calibration.span * 0.34, hand.leftScale)
          || hand.contactDistance <= hand.leftScale * 0.9);
      const nockHint = !gripping ? 'grip' : !heldPinch ? 'pinch' : !near ? 'distance' : 'hold';
      if (open || hand.leftOpen || !near || now - lastNockFrame > 110) nockFrames = 0;
      if (nockHint === 'hold') {
        lastNockFrame = now;
        if (++nockFrames >= 3) {
          nockPull = alongPull;
          stage = 'nocked';
        }
      }
      return { stage, aim, power, shot: false, nockHint };
    }
    if (heldPinch) {
      openFrames = 0;
      const measured = clamp((alongPull - nockPull) / (calibration.span - nockPull), 0, 1);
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

  return { configure, update, cancel, pauseForSceneChange, setAimConfig };
}
