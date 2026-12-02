import './style.css';
import { startCamera } from './camera.js';
import { createGestureController, pullDistance } from './gestures.js';
import { createHeadControl, downLimit, huntYawLimit, upLimit, yawLimit } from './head.js';
import { loadCalibration, storeCalibration, cameraSignature, sameCamera } from './calibration-store.js';
import { biomes, biomeKey } from './biomes.js';
import { createFlight3d, createHuntFlight, huntBounds, huntNeutralAngle, neutralAngle3d } from './physics3d.js';
import { createHuntSession, WAVE_SIZE } from './hunt.js';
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
const routeMode = route.get('mode');
const go3d = route.get('view') === '3d' || routeMode === 'hunt';
const rangeSceneKeys = new Set(['mud', 'snow', 'desert', 'rain']);
const initialRangeBiome = rangeSceneKeys.has(route.get('scene')) ? route.get('scene') : 'mud';
let gameMode = routeMode === 'hunt' ? 'hunt' : 'range';
const isHunt = () => is3d && gameMode === 'hunt';
const toggleView = get('switch-view');
const modeOverlay = get('mode-select');
let draw;
let scene3d;
let is3d = false;
if (go3d) {
  try {
    const { createScene3d } = await import('./scene3d.js');
    scene3d = createScene3d(field, gameMode === 'hunt' ? 'grassland' : initialRangeBiome);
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
const hunt = is3d ? createHuntSession({ heightAt: (x, z) => scene3d.heightAt(x, z) }) : null;
const simulate = is3d ? createFlight3d : createFlight;
const rangeMouseHelp = is3d
  ? '向左拖动，松手放箭。A / D 左右，W / S 抬头或低头，R 回正。'
  : '在靶场内按住并向左拖动。也可聚焦靶场后用方向键调整、空格放箭。';
const huntMouseHelp = '移动鼠标随时左右转头（±60°）并调仰角；按住左键蓄力拉弓，期间仍可自由移动视角跟瞄，松手放箭（右键 / Esc 取消）。';
const activeMouseHelp = () => (isHunt() ? huntMouseHelp : rangeMouseHelp);
if (is3d) {
  document.body.classList.add('range-3d');
  toggleView.href = location.pathname + '?mode=range';
  toggleView.textContent = '返回 2D';
  get('subtitle').textContent = '第一人称 · 左手抬弓，右手拉弦，转头与低头查看身体。';
  get('scene-picker').hidden = false;
  get('head-panel').hidden = false;
  get('look-controls').hidden = false;
  get('input-help').textContent = activeMouseHelp();
} else if (new URLSearchParams(location.search).has('webgl')) {
  get('result').textContent = '当前浏览器无法启用 WebGL 2，已切回 2D';
}
drawLogo(get('logo'));

let activeRangeBiome = initialRangeBiome;
let selectScene = () => {};
let applyGameMode = () => {};
if (is3d) {
  const sceneButtons = [...get('scene-picker').querySelectorAll('[data-scene]')];
  const quality = get('quality-toggle');
  let reduced = false;
  selectScene = function selectSceneImpl(key, updateUrl) {
    const safeKey = rangeSceneKeys.has(key) ? key : 'mud';
    activeRangeBiome = safeKey;
    if (isHunt()) return;
    if (updateUrl && document.body.dataset.biome !== safeKey) controller.pauseForSceneChange(performance.now());
    scene3d.setBiome(safeKey);
    const { title, environment } = biomes[safeKey];
    document.body.dataset.biome = safeKey;
    document.title = title + ' · Pine Range';
    get('title').textContent = title;
    get('distance').textContent = environment + ' · 12 m';
    for (const button of sceneButtons) button.setAttribute('aria-pressed', String(button.dataset.scene === safeKey));
    if (updateUrl) {
      const url = new URL(location.href);
      url.searchParams.set('scene', safeKey);
      history.replaceState(null, '', url);
    }
  };
  for (const button of sceneButtons) button.addEventListener('click', () => selectScene(button.dataset.scene, true));
  const lightingButton = get('lighting-toggle');
  let lighting = true;
  lightingButton.addEventListener('click', () => {
    lighting = !lighting;
    scene3d.setLighting(lighting);
    lightingButton.textContent = lighting ? '光影 · 开' : '光影 · 关';
    lightingButton.setAttribute('aria-pressed', String(lighting));
  });
  quality.addEventListener('click', () => {
    reduced = !reduced;
    scene3d.setReduced(reduced);
    quality.textContent = reduced ? '画质 · 流畅' : '画质 · 标准';
    quality.setAttribute('aria-pressed', String(reduced));
  });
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
const HUNT_MOUSE_DRAW_SECONDS = 0.85;
let angle = startAngle;
let mouseAngle = huntNeutralAngle;
let mouseYaw = 0;
let shownYaw = 0;
let mousePitch = 0;
let shownPitch = 0;
let previewFlight;
let previewAngle;
let previewPower;
let previewYaw = 0;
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
  if (!active && !hit) text('result', isHunt() ? '移动鼠标瞄准 · 按住左键拉弓，松手放箭' : '向左拖动，松手放箭');
  status(message ? '摄像头提示' : '鼠标模式', message || activeMouseHelp());
  if (is3d) {
    head.reset();
    mouseYaw = shownYaw = mousePitch = shownPitch = 0;
    mouseAngle = huntNeutralAngle;
    if (isHunt()) angle = huntNeutralAngle;
    get('look-controls').hidden = isHunt();
    text('head-status', isHunt() ? '鼠标模式 · 移动鼠标随时转头瞄准（±60°），按住左键拉弓' : '鼠标模式 · A / D 左右，W / S 上下');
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
  if (!is3d || isHunt() || mode !== 'mouse') return;
  mouseYaw = clamp(mouseYaw + yaw, -yawLimit, yawLimit);
  mousePitch = clamp(mousePitch + pitch, -upLimit, downLimit);
  field.focus({ preventScroll: true });
}

get('look-left').addEventListener('click', () => moveMouseView(-12, 0));
get('look-right').addEventListener('click', () => moveMouseView(12, 0));
get('look-up').addEventListener('click', () => moveMouseView(0, -17));
get('look-down').addEventListener('click', () => moveMouseView(0, 17));
get('reset-view').addEventListener('click', () => {
  if (mode === 'mouse') {
    if (isHunt()) { mouseYaw = mousePitch = 0; mouseAngle = huntNeutralAngle; }
    else moveMouseView(-mouseYaw, -mousePitch);
  } else if (head.recenter()) text('head-status', '已回正');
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
    status('已搭箭', isHunt()
      ? '转头对准猎物，右手保持捏合朝右肩后拉。'
      : '右手保持捏合，沿标定方向朝右肩后拉。', 'draw');
    text('result', '已搭箭 · 拉开右手');
  } else if (stage === 'drawing') {
    status('拉弓中', isHunt()
      ? '转头左右跟瞄，左手上下控制仰角，张开右手放箭。'
      : '左手上下调整角度。准备好后张开右手手掌。', 'release');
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
  if (is3d && !isHunt() && mode === 'mouse' && ['a','d','w','s'].includes(key)
      && !event.metaKey && !event.ctrlKey && !event.altKey) {
    event.preventDefault();
    moveMouseView(key === 'a' ? -9 : key === 'd' ? 9 : 0, key === 'w' ? -13 : key === 's' ? 13 : 0);
  }
  if (is3d && !event.repeat && !event.metaKey && !event.ctrlKey && !event.altKey
      && key === 'r' && mode !== 'head') {
    if (isHunt() && mode === 'mouse') { mouseYaw = mousePitch = 0; mouseAngle = huntNeutralAngle; }
    else get('reset-view').click();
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
  if (isHunt() && hunt) {
    text('shot-count', String(hunt.getScore()).padStart(3, '0'));
    text('score-total', hunt.remaining() + ' / ' + WAVE_SIZE);
    text('score-best', '第 ' + hunt.getWave() + ' 轮');
    return;
  }
  text('shot-count', String(shots).padStart(2, '0'));
  text('score-total', String(total).padStart(2, '0'));
  text('score-best', best === null ? '—' : best);
}
get('reset').addEventListener('click', () => {
  clearDraw();
  active = undefined;
  hit = undefined;
  if (isHunt() && hunt) {
    hunt.reset();
    scoreDisplay();
    text('result', '狩猎已重置 · 第 1 轮开始');
  } else {
    shots = 0;
    total = 0;
    best = null;
    scoreDisplay();
    text('result', '成绩已清空');
  }
  if (mode === 'camera') messageForPose('ready');
});

function simulateShot(releaseAngle, releasePower, releaseYaw = shownYaw) {
  if (isHunt()) return createHuntFlight(releaseAngle, releasePower, releaseYaw, scene3d.heightAt);
  return simulate(releaseAngle, releasePower);
}

function fire(releaseAngle, releasePower, trial = false) {
  if (active) return;
  const yaw = isHunt() ? clamp(shownYaw, -huntYawLimit, huntYawLimit) : 0;
  active = { flight: simulateShot(releaseAngle, releasePower, yaw), started: performance.now(), trial, prevTime: 0 };
  hit = undefined;
  loaded = false;
  power = 0;
  text('result', '箭在飞行中');
}

function point(event) {
  const rect = field.getBoundingClientRect();
  return { x: (event.clientX - rect.left) * W / rect.width, y: (event.clientY - rect.top) * H / rect.height };
}
function updateHuntMouseAim(event) {
  const at = point(event);
  const horiz = clamp((at.x / W - 0.5) / 0.46, -1, 1);
  const vert = clamp((0.94 - at.y / H) / 0.88, 0, 1);
  mouseYaw = horiz * huntYawLimit;
  mouseAngle = clamp(
    huntBounds.min + vert * (huntBounds.max - huntBounds.min),
    huntBounds.min,
    huntBounds.max,
  );
}

field.addEventListener('pointerdown', event => {
  if (mode !== 'mouse' || active) return;
  if (isHunt()) {
    if (!modeOverlay.hidden) return;
    if (event.button === 2 && pointer?.hunt) {
      clearDraw();
      text('result', '已取消拉弓');
      return;
    }
    if (pointer || event.button !== 0) return;
    field.focus({ preventScroll: true });
    field.setPointerCapture(event.pointerId);
    updateHuntMouseAim(event);
    pointer = { id: event.pointerId, hunt: true, started: performance.now(), start: point(event) };
    keyDrawing = false;
    power = 0;
    loaded = true;
    text('result', '拉弓蓄力中 · 移动鼠标跟瞄，松手放箭（右键取消）');
    return;
  }
  if (pointer || event.button !== 0) return;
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
  const activeBounds = isHunt() ? huntBounds : bounds;
  power = clamp(dx > 0 ? Math.hypot(dx, dy) / 176 : 0, 0, 1);
  if (dx > 2) angle = clamp(Math.atan2(dy, dx) * 180 / Math.PI, activeBounds.min, activeBounds.max);
}

field.addEventListener('pointermove', event => {
  if (isHunt() && mode === 'mouse') {
    if (!modeOverlay.hidden) return;
    if (pointer?.hunt && (event.buttons & 2)) {
      clearDraw();
      text('result', '已取消拉弓');
      return;
    }
    if (!pointer || pointer.id === event.pointerId) updateHuntMouseAim(event);
    return;
  }
  if (pointer?.id === event.pointerId) updatePointer(event);
});
field.addEventListener('pointerup', event => {
  if (pointer?.id !== event.pointerId) return;
  if (pointer.hunt) {
    updateHuntMouseAim(event);
    const strength = clamp((performance.now() - pointer.started) / (HUNT_MOUSE_DRAW_SECONDS * 1000), 0, 1);
    clearDraw();
    if (strength >= 0.17) fire(angle, strength);
    else text('result', '按住左键蓄力后再松手放箭');
    return;
  }
  updatePointer(event);
  const strength = power;
  clearDraw();
  if (strength >= 0.17) fire(angle, strength);
  else text('result', '向左拉开一些再放箭');
});
field.addEventListener('contextmenu', event => {
  if (isHunt() && mode === 'mouse') {
    event.preventDefault();
    if (pointer?.hunt) {
      clearDraw();
      text('result', '已取消拉弓');
    }
  }
});
function cancelPointer(event) {
  if (pointer?.id === event.pointerId) clearDraw();
}
field.addEventListener('pointercancel', cancelPointer);
field.addEventListener('lostpointercapture', cancelPointer);

field.addEventListener('keydown', event => {
  if (mode !== 'mouse' || isHunt() || active || pointer || !['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(event.key)) return;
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

function completeTrialShot() {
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
}

let lastAnimNow;
function animate(now) {
  const dt = lastAnimNow === undefined ? 1 / 60 : clamp((now - lastAnimNow) / 1000, 0, 0.1);
  lastAnimNow = now;
  if (isHunt() && hunt && modeOverlay.hidden) {
    const stepInfo = hunt.update(dt);
    if (stepInfo.waveJustSpawned) {
      scoreDisplay();
      text('result', '第 ' + stepInfo.wave + ' 轮开始 · 5 只新猎物已进入草甸');
    }
  }
  if (active && isHunt() && hunt) {
    const { flight, trial } = active;
    const elapsed = Math.min(flight.end, (now - active.started) / 1000);
    const prevT = active.prevTime ?? 0;
    const segStart = flight.position(prevT);
    const segEnd = flight.position(elapsed);
    active.prevTime = elapsed;
    const preyHit = hunt.checkFlightSegment(segStart, segEnd, !trial, !trial);
    if (preyHit) {
      const hitTime = prevT + (elapsed - prevT) * preyHit.t;
      hit = { flight, finished: now, hitTime, huntResult: preyHit };
      active = undefined;
      if (trial) {
        completeTrialShot();
      } else {
        hunt.recordShot();
        scoreDisplay();
        if (preyHit.zone === 'vital') {
          text('result', '要害命中 ' + preyHit.label + ' · 一箭毙命 +' + preyHit.points);
        } else if (preyHit.killed) {
          text('result', '再次命中 ' + preyHit.label + ' · 猎物倒地 +' + preyHit.points);
        } else {
          text('result', '躯干命中 ' + preyHit.label + ' +' + preyHit.points + ' · 受惊逃跑中');
        }
        if (preyHit.remaining === 0) {
          text('result', '第 ' + preyHit.wave + ' 轮猎物已全部捕获！稍后刷新下一波');
        }
      }
    } else if (now >= active.started + flight.end * 1000) {
      hit = { flight, finished: now, hitTime: flight.end };
      active = undefined;
      if (trial) {
        completeTrialShot();
      } else {
        hunt.recordShot();
        scoreDisplay();
        text('result', '未命中 · 预判猎物走位或等其低头吃草');
      }
    }
  } else if (active && now >= active.started + active.flight.end * 1000) {
    const { flight, trial } = active;
    hit = { flight, finished: now };
    active = undefined;
    if (trial) {
      completeTrialShot();
    } else {
      shots++;
      total += flight.rings;
      best = Math.max(best ?? 0, flight.rings);
      scoreDisplay();
      text('result', flight.rings ? '命中 · ' + flight.rings + ' 环' : '脱靶 · 试着调整力度或角度');
    }
  }
  if (is3d) {
    if (mode === 'mouse') {
      if (isHunt()) {
        const yawRate = 1 - Math.exp(-dt / 0.075);
        const angleRate = 1 - Math.exp(-dt / 0.055);
        shownYaw = Math.abs(mouseYaw - shownYaw) < 0.01 ? mouseYaw : shownYaw + (mouseYaw - shownYaw) * yawRate;
        shownPitch += (mousePitch - shownPitch) * yawRate;
        angle = Math.abs(mouseAngle - angle) < 0.01 ? mouseAngle : angle + (mouseAngle - angle) * angleRate;
        if (pointer?.hunt && loaded) {
          power = clamp((now - pointer.started) / (HUNT_MOUSE_DRAW_SECONDS * 1000), 0, 1);
        }
      } else {
        shownYaw += (mouseYaw - shownYaw) * 0.19;
        shownPitch += (mousePitch - shownPitch) * 0.19;
      }
    } else {
      const view = head.frame(now);
      shownYaw = view.yaw;
      shownPitch = view.pitch;
    }
    if (isHunt()) {
      shownYaw = clamp(shownYaw, -huntYawLimit, huntYawLimit);
      const pct = 50 + (shownYaw / huntYawLimit) * 50;
      get('hunt-compass-pin').style.left = pct.toFixed(1) + '%';
      const roundedYaw = Math.round(shownYaw);
      text('hunt-yaw-readout', (roundedYaw > 0 ? '+' : '') + roundedYaw + '°');
    }
  }
  if (loaded && power >= 0.17) {
    const yawChanged = isHunt() && Math.abs(previewYaw - shownYaw) > 0.15;
    if (!previewFlight || previewAngle !== angle || previewPower !== power || yawChanged) {
      previewFlight = simulateShot(angle, power, shownYaw);
      previewAngle = angle;
      previewPower = power;
      previewYaw = shownYaw;
    }
  } else previewFlight = null;
  const preview = previewFlight;
  const percent = Math.round(power * 100);
  get('power-bar').value = percent;
  text('power-value', percent + '%');
  const rounded = Math.round(angle);
  text('angle-value', (rounded > 0 ? '+' : '') + rounded + '°');
  if (isHunt()) {
    const yawDeg = Math.round(shownYaw);
    const yawLabel = Math.abs(yawDeg) < 2 ? '正中' : (yawDeg < 0 ? '左 ' : '右 ') + Math.abs(yawDeg) + '°';
    const previewLock = preview && hunt ? hunt.previewFlightZone(preview) : null;
    get('hunt-reticle').classList.toggle('locked', Boolean(previewLock));
    get('hunt-reticle').classList.toggle('vital', previewLock?.zone === 'vital');
    text('prediction', previewLock
      ? (previewLock.zone === 'vital' ? '要害 · ' : '躯干 · ') + previewLock.label
      : yawLabel);
  } else {
    text('prediction', preview ? (preview.rings ? preview.rings + ' 环' : '脱靶') : '—');
  }
  const range = preview ?? active?.flight ?? hit?.flight;
  text('range-value', range ? (is3d ? range.groundRange.toFixed(1) + ' m' : Math.round(range.groundRange) + ' px') : '—');
  draw({ angle, power, loaded, preview: trajectory.checked ? preview : null, active, hit, now,
    cameraYaw: shownYaw, cameraPitch: shownPitch, prey: isHunt() ? hunt?.prey : null });
  requestAnimationFrame(animate);
}
applyGameMode = function applyGameModeImpl(nextMode, updateUrl = true) {
  if (!is3d) return;
  const targetMode = nextMode === 'hunt' ? 'hunt' : 'range';
  const changed = targetMode !== gameMode;
  gameMode = targetMode;
  clearDraw();
  active = undefined;
  hit = undefined;
  previewFlight = null;
  mouseYaw = shownYaw = mousePitch = shownPitch = 0;
  mouseAngle = huntNeutralAngle;
  scene3d.setMode(gameMode);

  const hunting = isHunt();
  head.setProfile(hunting
    ? { maxYaw: huntYawLimit, yawDeadzone: 3.5, yawHysteresis: 1.8, smoothTau: 115 }
    : undefined);
  controller.setAimConfig(hunting
    ? {
        neutralAngle: huntNeutralAngle,
        minAngle: huntBounds.min,
        maxAngle: huntBounds.max,
        aimScale: 112,
        aimSmoothing: 0.26,
      }
    : undefined);
  angle = hunting ? huntNeutralAngle : startAngle;
  get('scene-options').hidden = hunting;
  get('hunt-compass').hidden = !hunting;
  get('hunt-reticle').hidden = !hunting;
  get('look-controls').hidden = hunting || mode !== 'mouse';
  toggleView.hidden = hunting;

  if (hunting) {
    if (changed) controller.pauseForSceneChange(performance.now());
    scene3d.setBiome('grassland');
    hunt?.reset();
    const { title, environment } = biomes.grassland;
    document.body.dataset.biome = 'grassland';
    document.title = title + ' · Pine Range';
    get('title').textContent = title;
    get('subtitle').textContent = '驻足狩猎台 · 转头左右瞄准（±60°），左手控仰角，右手拉弦放箭。';
    get('distance').textContent = environment + ' · ±60° 狩猎区';
    text('stat-1-label', '狩猎得分');
    text('stat-2-label', '剩余猎物');
    text('stat-3-label', '当前轮次');
    text('prediction-label', '瞄准方位');
    if (mode === 'mouse') {
      text('result', '移动鼠标瞄准 · 按住左键拉弓，松手放箭');
      status('鼠标模式', huntMouseHelp);
      text('head-status', '鼠标模式 · 移动鼠标随时转头瞄准（±60°），按住左键拉弓');
    }
  } else {
    get('subtitle').textContent = '第一人称 · 左手抬弓，右手拉弦，转头与低头查看身体。';
    text('stat-1-label', '发射');
    text('stat-2-label', '累计环数');
    text('stat-3-label', '最佳');
    text('prediction-label', '预测命中');
    selectScene(activeRangeBiome, false);
    if (mode === 'mouse') {
      text('result', '向左拖动，松手放箭');
      status('鼠标模式', rangeMouseHelp);
      text('head-status', '鼠标模式 · A / D 左右，W / S 上下');
    }
  }
  scoreDisplay();
  if (updateUrl) {
    const url = new URL(location.href);
    url.searchParams.set('view', '3d');
    url.searchParams.set('mode', gameMode);
    if (hunting) url.searchParams.delete('scene');
    else url.searchParams.set('scene', activeRangeBiome);
    history.replaceState(null, '', url);
  }
};

function openModeSelect() {
  clearDraw();
  modeOverlay.hidden = false;
}
function closeModeSelect() {
  modeOverlay.hidden = true;
  modeOverlay.dataset.chosen = 'true';
}
get('switch-mode').addEventListener('click', openModeSelect);
get('pick-range').addEventListener('click', () => {
  if (is3d) {
    closeModeSelect();
    applyGameMode('range', true);
  } else {
    location.href = location.pathname + '?view=3d&mode=range';
  }
});
get('pick-hunt').addEventListener('click', () => {
  if (is3d) {
    closeModeSelect();
    applyGameMode('hunt', true);
  } else {
    location.href = location.pathname + '?view=3d&mode=hunt';
  }
});
get('pick-range-2d').addEventListener('click', event => {
  if (!is3d) {
    event.preventDefault();
    closeModeSelect();
    const url = new URL(location.href);
    url.searchParams.set('mode', 'range');
    history.replaceState(null, '', url);
  }
});
modeOverlay.addEventListener('click', event => {
  if (event.target === modeOverlay && (routeMode || modeOverlay.dataset.chosen === 'true')) closeModeSelect();
});
window.addEventListener('keydown', event => {
  if (event.key === 'Escape') {
    if (!modeOverlay.hidden && (routeMode || modeOverlay.dataset.chosen === 'true')) {
      closeModeSelect();
    } else if (isHunt() && mode === 'mouse' && pointer?.hunt) {
      clearDraw();
      text('result', '已取消拉弓');
    }
  }
});
if (is3d) applyGameMode(gameMode, false);
if (!routeMode && !route.has('webgl')) {
  openModeSelect();
} else {
  modeOverlay.dataset.chosen = 'true';
}

if (draw) requestAnimationFrame(animate);
