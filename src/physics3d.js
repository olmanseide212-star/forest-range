import { clamp, lerp } from './physics.js';

export const face = { x: 0, y: 1.27, z: -12.6, radius: 0.76 };
export const shooter = { x: -0.31, y: 1.28, z: -0.76 };
export const eye = { x: 0, y: 1.72, z: 0.20 };
export const neutralAngle3d = 10;
export const huntNeutralAngle = 6;
export const huntBounds = { min: -14, max: 32 };
const huntConvergence = 22;
const gravity = 9.81;
const directionLength = Math.hypot(face.x - shooter.x, face.z - shooter.z);
const across = (face.x - shooter.x) / directionLength;
const forward = (face.z - shooter.z) / directionLength;

export function bowHeight(angle) {
  return shooter.y + clamp((angle - neutralAngle3d) * 0.0105, -0.30, 0.34);
}

export function createFlight3d(angle, power) {
  const radians = angle * Math.PI / 180;
  const speed = lerp(6.5, 22, power);
  const horizontal = speed * Math.cos(radians);
  const vertical = speed * Math.sin(radians);
  const y = bowHeight(angle);
  const position = t => ({
    x: shooter.x + across * horizontal * t,
    y: y + vertical * t - gravity * t * t / 2,
    z: shooter.z + forward * horizontal * t,
  });
  const direction = t => ({
    x: across * horizontal,
    y: vertical - gravity * t,
    z: forward * horizontal,
  });
  const targetAt = directionLength / horizontal;
  const groundAt = (vertical + Math.sqrt(vertical * vertical + 2 * gravity * y)) / gravity;
  const atFace = position(targetAt);
  const radial = Math.hypot(atFace.x - face.x, atFace.y - face.y);
  const rings = targetAt <= groundAt && radial <= face.radius
    ? clamp(10 - Math.floor(radial / (face.radius / 10)), 1, 10)
    : 0;
  const end = rings ? targetAt : groundAt;
  return { position, direction, end, impact: position(end), rings, groundRange: horizontal * groundAt };
}

export function createHuntFlight(angle, power, aimYawDeg = 0, heightAt = () => 0) {
  const radians = angle * Math.PI / 180;
  const yawRad = aimYawDeg * Math.PI / 180;
  const ry = -yawRad;
  const cosRy = Math.cos(ry);
  const sinRy = Math.sin(ry);
  const localX = shooter.x - eye.x;
  const localZ = shooter.z - eye.z;
  const startX = eye.x + localX * cosRy + localZ * sinRy;
  const startY = bowHeight(angle);
  const startZ = eye.z - localX * sinRy + localZ * cosRy;

  const fwdX = Math.sin(yawRad);
  const fwdZ = -Math.cos(yawRad);
  const aimX = eye.x + fwdX * huntConvergence - startX;
  const aimZ = eye.z + fwdZ * huntConvergence - startZ;
  const aimLen = Math.hypot(aimX, aimZ) || 1;
  const dirX = aimX / aimLen;
  const dirZ = aimZ / aimLen;

  const speed = lerp(6.5, 22, power);
  const horizontal = speed * Math.cos(radians);
  const vertical = speed * Math.sin(radians);

  const position = t => ({
    x: startX + dirX * horizontal * t,
    y: startY + vertical * t - gravity * t * t / 2,
    z: startZ + dirZ * horizontal * t,
  });
  const direction = t => ({
    x: dirX * horizontal,
    y: vertical - gravity * t,
    z: dirZ * horizontal,
  });

  const step = 0.04;
  const maxTime = 5.5;
  let groundAt = maxTime;
  for (let t = step; t <= maxTime; t += step) {
    const p = position(t);
    if (p.y <= heightAt(p.x, p.z)) {
      let lo = t - step;
      let hi = t;
      for (let i = 0; i < 8; i++) {
        const mid = (lo + hi) * 0.5;
        const mp = position(mid);
        if (mp.y <= heightAt(mp.x, mp.z)) hi = mid;
        else lo = mid;
      }
      groundAt = hi;
      break;
    }
  }

  return {
    position,
    direction,
    end: groundAt,
    impact: position(groundAt),
    rings: 0,
    groundRange: horizontal * groundAt,
    yaw: aimYawDeg,
  };
}
