import { validHeadCalibration } from './head.js';
import { pullDistance } from './gestures.js';
const key = is3d => 'pine-range-calibration-v1-' + (is3d ? '3d' : '2d');
export function validHandCalibration(c, is3d) {
  const valid = p => p && ['pullX', 'pullY', 'aimY', 'gap'].every(k => Number.isFinite(p[k]) && Math.abs(p[k]) <= 4)
    && p.aimY >= 0 && p.aimY <= 1 && p.gap >= 0;
  return c && [c.low, c.high, c.release].every(valid)
    && pullDistance(c.low, c.high, is3d) >= .1
    && c.release.gap >= Math.max(c.low.gap, c.high.gap) + .22;
}
export function loadCalibration(is3d) {
  try {
    const c = JSON.parse(localStorage.getItem(key(is3d)));
    if (c?.version !== 1 || !validHandCalibration(c.hands, is3d) || (is3d && !validHeadCalibration(c.head))) return null;
    return c;
  } catch { return null; }
}
export function storeCalibration(is3d, hands, head, camera, sensitivity) {
  if (!validHandCalibration(hands, is3d) || (is3d && !validHeadCalibration(head))) return false;
  try {
    localStorage.setItem(key(is3d), JSON.stringify({ version: 1, savedAt: Date.now(), hands, head, camera, sensitivity }));
    return true;
  } catch { return false; }
}
export function cameraSignature(video) {
  const s = video.srcObject?.getVideoTracks()[0]?.getSettings();
  return s ? { deviceId: s.deviceId ?? '', width: s.width, height: s.height } : null;
}
export function sameCamera(a, b) {
  return a && b && a.deviceId === b.deviceId && a.width === b.width && a.height === b.height;
}
