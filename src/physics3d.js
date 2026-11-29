import { clamp, lerp } from './physics.js';

export const face = { x: 0, y: 1.27, z: -12.6, radius: 0.76 };
export const shooter = { x: -0.31, y: 1.28, z: -0.76 };
export const eye = { x: 0, y: 1.72, z: 0.20 };
export const neutralAngle3d = 10;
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
