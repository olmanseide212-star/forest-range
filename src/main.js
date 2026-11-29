import './style.css';
import { startCamera } from './camera.js';
import { createGestureController, pullDistance } from './gestures.js';
import { createHeadControl, downLimit, upLimit, yawLimit } from './head.js';
import { loadCalibration, storeCalibration, cameraSignature, sameCamera } from './calibration-store.js';
import { biomes, biomeKey } from './biomes.js';
import { createFlight3d, neutralAngle3d } from './physics3d.js';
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
const route = new URLSearchParams(location.search);
const go3d = route.get('view') === '3d';
const initialBiome = biomeKey(route.get('scene'));
const toggleView = get('switch-view');
let draw;
let scene3d;
let is3d = false;
if (go3d) {
  try {
    const { createScene3d } = await import('./scene3d.js');
    scene3d = createScene3d(field, initialBiome);
    draw = scene3d.draw;
    is3d = true;
  } catch (error) {
    console.warn('3D renderer unavailable', error);
    // A WebGL context cannot be replaced by a 2D context on the same canvas.
    location.replace(location.pathname + '?webgl=unavailable');
  }
}
if (!draw && !go3d) draw = createScene(field, import.meta.env.BASE_URL + 'meadow.webp');
const startAngle = is3d ? neutralAngle3d : 12;
const controller = createGestureController({ neutralAngle: startAngle, independentLift: is3d });
const head = createHeadControl();
const simulate = is3d ? createFlight3d : createFlight;
const mouseHelp = is3d
  ? '向左拖动，松手放箭。A / D 左右，W / S 抬头或低头，R 回正。'
  : '在靶场内按住并向左拖动。也可聚焦靶场后用方向键调整、空格放箭。';
if (is3d) {
  document.body.classList.add('range-3d');
  toggleView.href = location.pathname;
  toggleView.textContent = '返回 2D';
  get('subtitle').textContent = '第一人称 · 左手抬弓，右手拉弦，转头与低头查看身体。';
  get('scene-picker').hidden = false;
  get('head-panel').hidden = false;
  get('look-controls').hidden = false;
  get('input-help').textContent = mouseHelp;
} else if (new URLSearchParams(location.search).has('webgl')) {
  get('result').textContent = '当前浏览器无法启用 WebGL 2，已切回 2D';
}
drawLogo(get('logo'));

if (is3d) {
  const sceneButtons = [...get('scene-picker').querySelectorAll('[data-scene]')];
  const quality = get('quality-toggle');
  let reduced = false;
  function selectScene(key, updateUrl) {
    if (updateUrl && document.body.dataset.biome !== key) controller.pauseForSceneChange(performance.now());
    scene3d.setBiome(key);
    const { title, environment } = biomes[key];
    document.body.dataset.biome = key;
    document.title = title + ' · Pine Range';
    get('title').textContent = title;
    get('distance').textContent = environment + ' · 12 m';
    for (const button of sceneButtons) button.setAttribute('aria-pressed', String(button.dataset.scene === key));
    if (updateUrl) {
      const url = new URL(location.href);
      url.searchParams.set('scene', key);
      history.replaceState(null, '', url);
    }
  }
  for (const button of sceneButtons) button.addEventListener('click', () => selectScene(button.dataset.scene, true));
  quality.addEventListener('click', () => {
    reduced = !reduced;
    scene3d.setReduced(reduced);
    quality.textContent = reduced ? '画质 · 流畅' : '画质 · 标准';
    quality.setAttribute('aria-pressed', String(reduced));
  });
  selectScene(initialBiome, false);
}

let mode = 'mouse';
let cameraRequest;
let calibrationStep;
let currentHands;
let sampleBuffer = [];
let firstSample;
let fullSample;
let steadySince;
let gestureStage = 'ready';
let nockHint;
let wasTracked = false;
let pointer;
let keyDrawing = false;
let angle = startAngle;
let mouseYaw = 0;
let shownYaw = 0;
let mousePitch = 0;
let shownPitch = 0;
let previewFlight;
let previewAngle;
let previewPower;
let power = 0;
let loaded = false;
let active;
let hit;
let shots = 0;
let total = 0;
let best = null;
let saved = loadCalibration(is3d);
let handProfile = saved?.hands;
let handReady = Boolean(handProfile);
let afterHead = 'hands';
let quickHead = false;
const calibrationPlan = get('calibration-plan');
function refreshSaved() {
  for (const option of calibrationPlan.options) {
    if (option.value !== 'full') option.disabled = !saved || (!is3d && option.value === 'head');
  }
  if (saved) text('saved-calibration', '已有标定。沿用时正视约 1 秒即可开始。换机位或距离后请重新标定。');
}
refreshSaved();
if (saved) calibrationPlan.value = 'resume';
get('head-settings').hidden = !is3d;
for (const axis of ['yaw', 'pitch']) {
  const input = get(axis + '-sensitivity');
  const value = saved?.sensitivity?.[axis];
  if (Number.isFinite(value) && value >= .5 && value <= 1.5) input.value = value;
  input.addEventListener('input', () => { applySensitivity(); if (mode === 'camera') persistCalibration(); });
}
function applySensitivity() {
  for (const axis of ['yaw', 'pitch']) text(axis + '-setting', Number(get(axis + '-sensitivity').value).toFixed(1) + '×');
  head.setSensitivity(Number(get('yaw-sensitivity').value), Number(get('pitch-sensitivity').value));
}
applySensitivity();
function persistCalibration() {
  if (!handReady) return;
  const ok = storeCalibration(is3d, handProfile, is3d ? head.exportCalibration() : null,
    cameraSignature(video), { yaw: Number(get('yaw-sensitivity').value), pitch: Number(get('pitch-sensitivity').value) });
  if (ok) { saved = loadCalibration(is3d); refreshSaved(); }
  else text('saved-calibration', '当前标定可用，但无法保存。请允许本地存储，或下次重新标定。');
}
function enterCamera() {
  clearDraw();
  controller.configure(handProfile.low, handProfile.high, handProfile.release);
  mode = 'camera'; calibrationStep = undefined; wasTracked = false;
  calibrationButton.hidden = true;
  cameraStart.textContent = '按所选方式重新标定';
  text('mode-label', '双手体感');
  text('result', '已沿用手部标定 · 捏合搭箭');
  messageForPose('ready');
}
function startCalibrationPlan() {
  active = hit = undefined;
  clearDraw();
  let plan = calibrationPlan.value;
  if (plan !== 'full' && (!saved || !sameCamera(saved.camera, cameraSignature(video)))) {
    plan = 'full';
    calibrationPlan.value = 'full';
    text('saved-calibration', '摄像头或分辨率已变化，请重新标定。');
  }
  if (plan !== 'full') { handProfile = saved.hands; handReady = true; }
  quickHead = plan === 'resume' || plan === 'hands';
  afterHead = plan === 'resume' || plan === 'head' ? 'play' : 'hands';
  if (!is3d) { if (plan === 'resume') enterCamera(); else beginCalibration(); return; }
  beginHeadCalibration();
  if (plan === 'resume' || plan === 'hands') {
    head.restore(saved.head);
    status('快速回正 · 正视屏幕', '保持约 1 秒，更新本次坐姿。随后' + (afterHead === 'play' ? '直接开始练习。' : '重新标定双手。'));
  }
}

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
  nockHint = undefined;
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
  status(message ? '摄像头提示' : '鼠标模式', message || mouseHelp);
  if (is3d) {
    head.reset();
    mouseYaw = shownYaw = mousePitch = shownPitch = 0;
    get('look-controls').hidden = false;
    text('head-status', '鼠标模式 · A / D 左右，W / S 上下');
  }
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

const headPrompts = {
  center: ['头部 1 / 4 · 正视', '正视屏幕，保持约 1 秒。'],
  left: ['头部 2 / 4 · 向左转', '头部向左转约 10–30°，眼睛看着屏幕，停稳约 1 秒。'],
  right: ['头部 3 / 4 · 向右转', '头部向右转约 10–30°，眼睛看着屏幕，停稳约 1 秒。'],
  down: ['头部 4 / 4 · 轻微低头', '先回正，再低头约 8–25°。眼睛看着屏幕，保持约 1 秒。'],
};

function beginHeadCalibration() {
  clearDraw();
  mode = 'head';
  head.begin();
  mouseYaw = shownYaw = mousePitch = shownPitch = 0;
  calibrationStep = undefined;
  calibrationButton.hidden = true;
  get('look-controls').hidden = true;
  cameraStart.textContent = '重新标定';
  text('mode-label', '头部标定');
  text('result', '按右侧提示完成头部标定');
  text('head-status', '等待人脸入镜');
  status(...headPrompts.center);
}

function onHeadFrame(pose, now) {
  const sample = head.read(pose, now);
  if (sample.step === 'done') {
    const degrees = Math.round(shownYaw);
    const elevation = Math.round(shownPitch);
    const labels = [];
    if (Math.abs(degrees) >= 2) labels.push((degrees < 0 ? '左 ' : '右 ') + Math.abs(degrees) + '°');
    if (Math.abs(elevation) >= 2) labels.push((elevation < 0 ? '向上 ' : '向下 ') + Math.abs(elevation) + '°');
    text('head-status', sample.tracked ? (labels.join(' · ') || '已回正') : '人脸暂时丢失 · 保持视角');
    if (mode === 'head') {
      if (afterHead === 'play') { enterCamera(); persistCalibration(); }
      else beginCalibration();
    }
  } else if (mode === 'head' && sample.step) {
    text('head-status', !sample.tracked ? '等待人脸入镜' : sample.holding ? '请保持' : '已识别人脸');
    if (sample.step === 'center' && quickHead)
      status('快速回正 · 正视屏幕', '保持约 1 秒。若位置、距离变化较大，请选择重新完整标定。');
    else status(...headPrompts[sample.step]);
  }
}

function moveMouseView(yaw, pitch) {
  if (!is3d || mode !== 'mouse') return;
  mouseYaw = clamp(mouseYaw + yaw, -yawLimit, yawLimit);
  mousePitch = clamp(mousePitch + pitch, -upLimit, downLimit);
  field.focus({ preventScroll: true });
}

get('look-left').addEventListener('click', () => moveMouseView(-12, 0));
get('look-right').addEventListener('click', () => moveMouseView(12, 0));
get('look-up').addEventListener('click', () => moveMouseView(0, -17));
get('look-down').addEventListener('click', () => moveMouseView(0, 17));
get('reset-view').addEventListener('click', () => {
  if (mode === 'mouse') moveMouseView(-mouseYaw, -mousePitch);
  else if (head.recenter()) text('head-status', '已回正');
});

function beginCalibration() {
  clearDraw();
  mode = 'calibration';
  firstSample = fullSample = undefined;
  handReady = false;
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
    && (calibrationStep === 'near' || pullDistance(firstSample, pose, is3d) >= 0.10);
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
    if (pullDistance(firstSample, sample, is3d) < 0.10) return;
    fullSample = sample;
    promptCalibration('open');
    return;
  }
  handProfile = { low: firstSample, high: fullSample, release: sample };
  controller.configure(firstSample, fullSample, sample);
  calibrationStep = 'trial';
  calibrationButton.hidden = true;
  mode = 'camera';
  angle = startAngle;
  text('mode-label', '标定试射');
  text('result', '回到轻拉位置，试射一箭');
  messageForPose('ready');
  wasTracked = false;
}

const nockHints = {
  grip: '左手像握住竖直把手一样握弓，保持在镜头内。',
  pinch: '右手收紧拇指和食指或中指，再靠近左手。',
  distance: '已看到捏合。把右手指尖再靠近左手，留一点缝让镜头看到两只手。',
  hold: '两手位置已对齐，短暂停稳即可搭箭。',
};

function messageForPose(stage, hint) {
  if (stage === 'nocked') {
    status('已搭箭', '右手保持捏合，沿标定方向朝右肩后拉。', 'draw');
    text('result', '已搭箭 · 拉开右手');
  } else if (stage === 'drawing') {
    status('拉弓中', '左手上下调整角度。准备好后张开右手手掌。', 'release');
    text('result', '瞄准中 · 张开右手放箭');
  } else status('等待搭箭', nockHints[hint]
    ?? '左手竖握，右手捏住拇指和食指或中指，再靠近左手。', 'nock');
}

function onCameraFrame(left, right, pose, now, leftY) {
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
  const update = controller.update(pose, now, is3d ? leftY : undefined);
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
  } else if (!wasTracked || update.stage !== gestureStage
      || (update.stage === 'ready' && update.nockHint !== nockHint)) {
    if (gestureStage === 'pending' && update.stage === 'ready') text('result', '跟踪中断，已取消蓄力');
    if (calibrationStep === 'trial' && gestureStage === 'nocked' && update.stage === 'ready') {
      text('result', '试射未完成 · 搭箭后先拉开，再张掌');
    }
    messageForPose(update.stage, update.nockHint);
    gestureStage = update.stage;
    nockHint = update.nockHint;
  }
  wasTracked = true;
}

cameraStart.addEventListener('click', async () => {
  if (mode === 'camera' || mode === 'calibration' || mode === 'head') {
    startCalibrationPlan();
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
    await startCamera(video, tracking, onCameraFrame, cameraError, request.signal, is3d ? onHeadFrame : undefined);
    if (cameraRequest !== request || request.signal.aborted) return;
    get('camera-empty').hidden = true;
    video.hidden = false;
    tracking.hidden = false;
    cameraStart.disabled = false;
    startCalibrationPlan();
  } catch (error) {
    if (!request.signal.aborted) cameraError(error);
  }
});
mouseMode.addEventListener('click', () => useMouse());
calibrationButton.addEventListener('click', saveCalibration);
window.addEventListener('keydown', event => {
  const key = event.key.toLowerCase();
  if (['INPUT', 'SELECT', 'TEXTAREA'].includes(event.target.tagName)) return;
  if (is3d && mode === 'mouse' && ['a','d','w','s'].includes(key)
      && !event.metaKey && !event.ctrlKey && !event.altKey) {
    event.preventDefault();
    moveMouseView(key === 'a' ? -9 : key === 'd' ? 9 : 0, key === 'w' ? -13 : key === 's' ? 13 : 0);
  }
  if (is3d && !event.repeat && !event.metaKey && !event.ctrlKey && !event.altKey
      && key === 'r' && mode !== 'head') {
    get('reset-view').click();
  }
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
  active = { flight: simulate(releaseAngle, releasePower), started: performance.now(), trial };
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
        handReady = true;
        persistCalibration();
        calibrationPlan.value = 'resume';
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
  if (loaded && power >= 0.17) {
    if (!previewFlight || previewAngle !== angle || previewPower !== power) {
      previewFlight = simulate(angle, power);
      previewAngle = angle;
      previewPower = power;
    }
  } else previewFlight = null;
  const preview = previewFlight;
  const percent = Math.round(power * 100);
  get('power-bar').value = percent;
  text('power-value', percent + '%');
  const rounded = Math.round(angle);
  text('angle-value', (rounded > 0 ? '+' : '') + rounded + '°');
  text('prediction', preview ? (preview.rings ? preview.rings + ' 环' : '脱靶') : '—');
  const range = preview ?? active?.flight ?? hit?.flight;
  text('range-value', range ? (is3d ? range.groundRange.toFixed(1) + ' m' : Math.round(range.groundRange) + ' px') : '—');
  if (is3d) {
    if (mode === 'mouse') {
      shownYaw += (mouseYaw - shownYaw) * .19;
      shownPitch += (mousePitch - shownPitch) * .19;
    } else {
      const view = head.frame(now);
      shownYaw = view.yaw;
      shownPitch = view.pitch;
    }
  }
  draw({ angle, power, loaded, preview: trajectory.checked ? preview : null, active, hit, now,
    cameraYaw: shownYaw, cameraPitch: shownPitch });
  requestAnimationFrame(animate);
}
if (draw) requestAnimationFrame(animate);
