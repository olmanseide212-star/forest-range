export const W = 1200;
export const H = 665;
export const origin = { x: 185, y: 393 };
export const target = { x: 977, y: 355, radius: 73 };
export const ground = 557;
export const bounds = { min: -24, max: 45 };
const gravity = 465;

export const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
export const lerp = (from, to, amount) => from + (to - from) * amount;

export function scoreAt(y) {
  const displacement = Math.abs(y - target.y);
  return displacement <= target.radius
    ? clamp(10 - Math.floor(displacement / (target.radius / 10)), 1, 10)
    : 0;
}

export function createFlight(angle, power) {
  const radians = angle * Math.PI / 180;
  const speed = lerp(300, 1320, power);
  const vx = speed * Math.cos(radians);
  const vy = -speed * Math.sin(radians);
  const position = t => ({ x: origin.x + vx * t, y: origin.y + vy * t + gravity * t * t / 2 });
  const direction = t => Math.atan2(vy + gravity * t, vx);
  const targetTime = (target.x - origin.x) / vx;
  const targetPoint = position(targetTime);
  const groundTime = (-vy + Math.sqrt(vy * vy + 2 * gravity * (ground - origin.y))) / gravity;
  const rings = targetTime <= groundTime ? scoreAt(targetPoint.y) : 0;
  const end = rings ? targetTime : Math.min(groundTime, (W - 18 - origin.x) / vx);
  return { position, direction, end, impact: position(end), rings, groundRange: vx * groundTime };
}
