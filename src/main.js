import './style.css';
import { startCamera } from './camera.js';
import { createGestureController, pullDistance } from './gestures.js';
import { bounds, clamp, createFlight, H, W } from './physics.js';
import { createScene, drawLogo } from './scene.js';

const get = id => document.getElementById(id);
const field = get('range');
const video = get('video');
const tracking = get('tracking');
const cameraStart = get('camera-start');
const mouseMode = get('mouse-mode');
const calibrationButton = get('calibrate');
const trajectory = get('trajectory');
const controller = createGestureController();
const draw = createScene(field, import.meta.env.BASE_URL + 'meadow.webp');
drawLogo(get('logo'));

let mode = 'mouse';
let cameraRequest;
let calibrationStep;
let currentHands;
let sampleBuffer = [];
let firstSample;
let fullSample;
let steadySince;
let gestureStage = 'ready';
let wasTracked = false;
let pointer;
let keyDrawing = false;
let angle = 12;
let power = 0;
let loaded = false;
let active;
let hit;
let shots = 0;
let total = 0;
let best = null;

function text(id, value) {
  const element = get(id);
  if (element.textContent !== String(value)) element.textContent = value;
}

function hands(left, right) {
  get('left-indicator').classList.toggle('on', left);
  get('right-indicator').classList.toggle('on', right);
}

function status(title, help, step) {
  text('input-state', calibrationStep === 'trial' ? '标定 4 / 4 · ' + title : title);
  text('input-help', help);
  for (const item of ['nock', 'draw', 'release']) {
    get('step-' + item).classList.toggle('active', item === step);
  }
}

function clearDraw() {
  pointer = null;
  keyDrawing = false;
  loaded = false;
  power = 0;
  controller.cancel();
  gestureStage = 'ready';
}

function useMouse(message) {
  cameraRequest?.abort();
  cameraRequest = undefined;
  clearDraw();
  hands(false, false);
  mode = 'mouse';
  calibrationStep = undefined;
  cameraStart.disabled = false;
  cameraStart.textContent = '开启摄像头';
  mouseMode.hidden = true;
  calibrationButton.hidden = true;
  get('camera-empty').hidden = false;
  video.hidden = true;
  tracking.hidden = true;
  text('mode-label', '鼠标练习');
  if (!active && !hit) text('result', '向左拖动，松手放箭');
  status(message ? '摄像头提示' : '鼠标模式', message || '在靶场内按住并向左拖动。也可聚焦靶场后用方向键调整、空格放箭。');
}

function cameraError(error) {
  const messages = {
    NotAllowedError: '摄像头权限未开启。可在 Chrome 地址栏的网站设置中授权，或使用鼠标练习。',
    NotFoundError: '未检测到摄像头。可连接摄像头后重试，或使用鼠标练习。',
    NotReadableError: '摄像头当前无法读取。关闭占用摄像头的应用后可重试。',
  };
  useMouse(messages[error.name] || (error.name === 'Error' && /[\u4e00-\u9fa5]/.test(error.message)
    ? error.message
    : '手部模型未能启动。可以重试，或继续使用鼠标练习。'));
}

const calibrationPrompts = {
  near: ['标定 1 / 4 · 轻拉', '左手竖握，右手拇指捏住食指或中指并靠近左手。保持约 2 秒。', '记录轻拉', 'nock'],
  far: ['标定 2 / 4 · 满拉', '左手保持竖握，右手捏紧并朝右肩后拉。双手留在镜头内，保持约 2 秒。', '记录满拉', 'draw'],
  open: ['标定 3 / 4 · 满拉张掌', '右手留在满拉位置，张开手掌约 2 秒。此时只采样。', '记录张掌', 'release'],
};

function promptCalibration(step) {
  calibrationStep = step;
  currentHands = null;
  sampleBuffer = [];
  steadySince = undefined;
  calibrationButton.hidden = false;
  calibrationButton.disabled = true;
  const [title, help, button, highlight] = calibrationPrompts[step];
  calibrationButton.textContent = button;
  status(title, help, highlight);
}

function beginCalibration() {
  clearDraw();
  mode = 'calibration';
  firstSample = fullSample = undefined;
  cameraStart.textContent = '重新标定';
  text('mode-label', '双手标定');
  if (!active) text('result', '把两只手放进镜头');
  promptCalibration('near');
}

function eligibleSample(pose) {
  if (!pose?.grip) return false;
  if (calibrationStep === 'open') {
    const tightGap = Math.max(firstSample.gap, fullSample.gap);
    const tolerance = Math.max(0.12, pullDistance(firstSample, fullSample) * 0.42);
    return pose.openFingers && pose.gap >= tightGap + 0.22
      && pullDistance(fullSample, pose) <= tolerance;
  }
  return pose.gap < 0.52
    && (calibrationStep === 'near' || pullDistance(firstSample, pose) >= 0.10);
}

function saveCalibration() {
  if (mode !== 'calibration' || calibrationButton.disabled || !currentHands
      || performance.now() - currentHands.time > 220) return;
  const sample = sampleBuffer.reduce((sum, point) => ({
    pullX: sum.pullX + point.pullX / sampleBuffer.length,
    pullY: sum.pullY + point.pullY / sampleBuffer.length,
    aimY: sum.aimY + point.aimY / sampleBuffer.length,
    gap: sum.gap + point.gap / sampleBuffer.length,
  }), { pullX: 0, pullY: 0, aimY: 0, gap: 0 });
  if (calibrationStep === 'near') {
    firstSample = sample;
    promptCalibration('far');
    return;
  }
  if (calibrationStep === 'far') {
    if (pullDistance(firstSample, sample) < 0.10) return;
    fullSample = sample;
    promptCalibration('open');
    return;
  }
  controller.configure(firstSample, fullSample, sample);
  calibrationStep = 'trial';
  calibrationButton.hidden = true;
  mode = 'camera';
  angle = 12;
  text('mode-label', '标定试射');
  text('result', '回到轻拉位置，试射一箭');
  messageForPose('ready');
  wasTracked = false;
}

function messageForPose(stage) {
  if (stage === 'nocked') {
    status('已搭箭', '右手保持捏合，沿标定方向朝右肩后拉。', 'draw');
    text('result', '已搭箭 · 拉开右手');
  } else if (stage === 'drawing') {
    status('拉弓中', '左手上下调整角度。准备好后张开右手手掌。', 'release');
    text('result', '瞄准中 · 张开右手放箭');
  } else status('等待搭箭', '左手像握竖直把手一样握住。右手用拇指捏食指或中指，靠近左手。', 'nock');
}

function onCameraFrame(left, right, pose, now) {
  hands(left, right);
  if (mode === 'calibration') {
    if (!currentHands || now - currentHands.time > 220) {
      sampleBuffer = [];
      steadySince = undefined;
    }
    currentHands = pose && { ...pose, time: now };
    if (eligibleSample(pose)) {
      sampleBuffer.push(pose);
      if (sampleBuffer.length > 7) sampleBuffer.shift();
    } else sampleBuffer = [];
    const stable = sampleBuffer.length >= 4
      && sampleBuffer.every(sample => pullDistance(sample, sampleBuffer[0]) < 0.055
        && Math.abs(sample.gap - sampleBuffer[0].gap) < 0.18);
    calibrationButton.disabled = !stable;
    if (stable) {
      steadySince ??= now;
      if (now - steadySince >= 1700) saveCalibration();
    } else steadySince = undefined;
    return;
  }
  if (mode !== 'camera') return;
  if (active) {
    controller.cancel();
    return;
  }
  const update = controller.update(pose, now);
  angle = update.aim;
  power = update.power;
  loaded = update.stage === 'nocked' || update.stage === 'drawing';
  if (!pose) {
    if (update.stage === 'pending') {
      status('双手跟踪暂时中断', '保持捏合，让两只手回到镜头内。', 'draw');
    } else if (wasTracked || gestureStage !== 'lost') {
      if (['nocked', 'drawing', 'pending'].includes(gestureStage)) text('result', '跟踪中断，已取消蓄力');
      status('等待双手入镜', '把两只手放回镜头，重新捏合搭箭。', 'nock');
    }
    wasTracked = false;
    gestureStage = update.stage;
    return;
  }
  if (update.shot) {
    fire(update.aim, update.power, calibrationStep === 'trial');
    status('已放箭', '等箭命中或落地后，再搭下一箭。', 'release');
    gestureStage = 'released';
  } else if (!wasTracked || update.stage !== gestureStage) {
    if (gestureStage === 'pending' && update.stage === 'ready') text('result', '跟踪中断，已取消蓄力');
    if (calibrationStep === 'trial' && gestureStage === 'nocked' && update.stage === 'ready') {
      text('result', '试射未完成 · 搭箭后先拉开，再张掌');
    }
    messageForPose(update.stage);
    gestureStage = update.stage;
  }
  wasTracked = true;
}

cameraStart.addEventListener('click', async () => {
  if (mode === 'camera' || mode === 'calibration') {
    beginCalibration();
    return;
  }
  clearDraw();
  mode = 'connecting';
  cameraStart.disabled = true;
  cameraStart.textContent = '正在开启…';
  mouseMode.hidden = false;
  status('正在开启摄像头', '请在 Chrome 中允许摄像头访问。');
  cameraRequest = new AbortController();
  const request = cameraRequest;
  try {
    await startCamera(video, tracking, onCameraFrame, cameraError, request.signal);
    if (cameraRequest !== request || request.signal.aborted) return;
    get('camera-empty').hidden = true;
    video.hidden = false;
    tracking.hidden = false;
    cameraStart.disabled = false;
    beginCalibration();
  } catch (error) {
    if (!request.signal.aborted) cameraError(error);
  }
});
mouseMode.addEventListener('click', () => useMouse());
calibrationButton.addEventListener('click', saveCalibration);
window.addEventListener('keydown', event => {
  if (mode === 'calibration' && !event.repeat && event.key === 'Enter') {
    event.preventDefault();
    saveCalibration();
  }
});
window.addEventListener('pagehide', () => {
  if (cameraRequest) useMouse();
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) clearDraw();
});

function scoreDisplay() {
  text('shot-count', String(shots).padStart(2, '0'));
  text('score-total', String(total).padStart(2, '0'));
  text('score-best', best === null ? '—' : best);
}
get('reset').addEventListener('click', () => {
  clearDraw();
  active = undefined;
  hit = undefined;
  shots = 0;
  total = 0;
  best = null;
  scoreDisplay();
  text('result', '成绩已清空');
  if (mode === 'camera') messageForPose('ready');
});

function fire(releaseAngle, releasePower, trial = false) {
  if (active) return;
  active = { flight: createFlight(releaseAngle, releasePower), started: performance.now(), trial };
  hit = undefined;
  loaded = false;
  power = 0;
  text('result', '箭在飞行中');
}

function point(event) {
  const rect = field.getBoundingClientRect();
  return { x: (event.clientX - rect.left) * W / rect.width, y: (event.clientY - rect.top) * H / rect.height };
}
field.addEventListener('pointerdown', event => {
  if (mode !== 'mouse' || active || pointer || event.button !== 0) return;
  field.focus({ preventScroll: true });
  field.setPointerCapture(event.pointerId);
  pointer = { id: event.pointerId, start: point(event) };
  keyDrawing = false;
  power = 0;
  loaded = true;
  text('result', '拖动中 · 松手放箭');
});

function updatePointer(event) {
  const at = point(event);
  const dx = pointer.start.x - at.x;
  const dy = at.y - pointer.start.y;
  power = clamp(dx > 0 ? Math.hypot(dx, dy) / 176 : 0, 0, 1);
  if (dx > 2) angle = clamp(Math.atan2(dy, dx) * 180 / Math.PI, bounds.min, bounds.max);
}

field.addEventListener('pointermove', event => {
  if (pointer?.id === event.pointerId) updatePointer(event);
});
field.addEventListener('pointerup', event => {
  if (pointer?.id !== event.pointerId) return;
  updatePointer(event);
  const strength = power;
  clearDraw();
  if (strength >= 0.17) fire(angle, strength);
  else text('result', '向左拉开一些再放箭');
});
function cancelPointer(event) {
  if (pointer?.id === event.pointerId) clearDraw();
}
field.addEventListener('pointercancel', cancelPointer);
field.addEventListener('lostpointercapture', cancelPointer);

field.addEventListener('keydown', event => {
  if (mode !== 'mouse' || active || pointer || !['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(event.key)) return;
  event.preventDefault();
  if (!keyDrawing) {
    keyDrawing = true;
    loaded = true;
    power = 0.72;
  }
  if (event.key === 'ArrowUp') angle = clamp(angle + 1, bounds.min, bounds.max);
  if (event.key === 'ArrowDown') angle = clamp(angle - 1, bounds.min, bounds.max);
  if (event.key === 'ArrowRight') power = clamp(power + 0.04, 0.17, 1);
  if (event.key === 'ArrowLeft') power = clamp(power - 0.04, 0.17, 1);
  if (event.key === ' ' && !event.repeat) {
    const strength = power;
    clearDraw();
    fire(angle, strength);
  }
});

function animate(now) {
  if (active && now >= active.started + active.flight.end * 1000) {
    const { flight, trial } = active;
    hit = { flight, finished: now };
    active = undefined;
    if (trial) {
      if (mode === 'camera' && calibrationStep === 'trial') {
        calibrationStep = undefined;
        gestureStage = 'ready';
        text('mode-label', '双手体感');
        status('标定完成', '试射通过。可以开始正式练习。');
        text('result', '试射通过 · 不计入成绩');
      }
    } else {
      shots++;
      total += flight.rings;
      best = Math.max(best ?? 0, flight.rings);
      scoreDisplay();
      text('result', flight.rings ? '命中 · ' + flight.rings + ' 环' : '脱靶 · 试着调整力度或角度');
    }
  }
  const preview = loaded && power >= 0.17 ? createFlight(angle, power) : null;
  const percent = Math.round(power * 100);
  get('power-bar').value = percent;
  text('power-value', percent + '%');
  const rounded = Math.round(angle);
  text('angle-value', (rounded > 0 ? '+' : '') + rounded + '°');
  text('prediction', preview ? (preview.rings ? preview.rings + ' 环' : '脱靶') : '—');
  const range = preview ?? active?.flight ?? hit?.flight;
  text('range-value', range ? Math.round(range.groundRange) + ' px' : '—');
  draw({ angle, power, loaded, preview: trajectory.checked ? preview : null, active, hit, now });
  requestAnimationFrame(animate);
}
requestAnimationFrame(animate);
