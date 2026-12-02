import { clamp, lerp } from './physics.js';
import { eye } from './physics3d.js';

export const VITAL_SCORE = 100;
export const BODY_SCORE = 30;
export const WAVE_SIZE = 5;
const FALL_DURATION = 0.45;
const CORPSE_DURATION = 3.8;
const FLEE_DURATION = 4.5;

function createRng(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function wrapAngle(a) {
  let angle = (a + Math.PI) % (Math.PI * 2);
  if (angle < 0) angle += Math.PI * 2;
  return angle - Math.PI;
}

function moveAngleToward(current, target, maxStep) {
  const diff = wrapAngle(target - current);
  if (Math.abs(diff) <= maxStep) return target;
  return wrapAngle(current + Math.sign(diff) * maxStep);
}

// All waypoints stay strictly inside the player's ±50° forward arc (comfortably inside ±60° head tracking)
// and within realistic hunting stand bow range (11–32 m).
export const PREY_BLUEPRINTS = [
  {
    id: 'deer-stag',
    species: 'deer',
    variant: 'stag',
    label: '雄鹿',
    speed: 1.42,
    fleeSpeed: 3.65,
    grazeBase: 3.4,
    startIndex: 2,
    waypoints: [
      [-12.5, -20.5],
      [-5.5, -25.5],
      [2.2, -22.5],
      [-3.2, -18.2],
      [-10.2, -17.0],
    ],
  },
  {
    id: 'deer-doe-right',
    species: 'deer',
    variant: 'doe',
    label: '雌鹿',
    speed: 1.32,
    fleeSpeed: 3.45,
    grazeBase: 3.8,
    startIndex: 0,
    waypoints: [
      [4.5, -20.8],
      [12.2, -24.2],
      [16.2, -18.5],
      [10.4, -15.4],
      [4.2, -17.2],
    ],
  },
  {
    id: 'deer-doe-far',
    species: 'deer',
    variant: 'doe',
    label: '草甸鹿',
    speed: 1.48,
    fleeSpeed: 3.7,
    grazeBase: 3.2,
    startIndex: 1,
    waypoints: [
      [-15.5, -24.8],
      [-6.5, -29.5],
      [5.5, -30.0],
      [14.2, -27.2],
      [2.0, -26.8],
    ],
  },
  {
    id: 'rabbit-west',
    species: 'rabbit',
    variant: 'cottontail',
    label: '野兔',
    speed: 1.18,
    fleeSpeed: 3.15,
    grazeBase: 2.8,
    startIndex: 2,
    waypoints: [
      [-9.2, -11.6],
      [-6.6, -15.2],
      [-2.4, -13.4],
      [-4.6, -10.5],
      [-7.8, -9.8],
    ],
  },
  {
    id: 'rabbit-east',
    species: 'rabbit',
    variant: 'sand',
    label: '草兔',
    speed: 1.24,
    fleeSpeed: 3.25,
    grazeBase: 3.0,
    startIndex: 0,
    waypoints: [
      [2.6, -12.6],
      [7.2, -15.6],
      [10.4, -12.4],
      [7.8, -9.7],
      [3.8, -10.4],
    ],
  },
];

export function viewingArcAngleDeg(x, z) {
  return Math.atan2(x - eye.x, -(z - eye.z)) * 180 / Math.PI;
}

const ARROW_HIT_MARGIN = 0.045;

function localToWorld(animal, lx, ly, lz) {
  const cosY = Math.cos(animal.yaw);
  const sinY = Math.sin(animal.yaw);
  return {
    x: animal.x + lx * cosY + lz * sinY,
    y: animal.y + animal.hopHeight + ly,
    z: animal.z - lx * sinY + lz * cosY,
  };
}

export function getPreyColliders(animal) {
  if (animal.species === 'deer') {
    const neckAngle = animal.grazeAmount * 1.32;
    const cosN = Math.cos(neckAngle);
    const sinN = Math.sin(neckAngle);
    // Match neckPivot (0, 1.06, 0.50) + head offset (0, 0.50, 0.30) in prey3d.js
    const headLocalY = 1.06 + 0.50 * cosN - 0.30 * sinN;
    const headLocalZ = 0.50 + 0.50 * sinN + 0.30 * cosN;
    return [
      { zone: 'vital', center: localToWorld(animal, 0, headLocalY, headLocalZ), radius: 0.25 },
      { zone: 'vital', center: localToWorld(animal, 0, 0.98, 0.42), radius: 0.32 },
      { zone: 'body', center: localToWorld(animal, 0, 0.96, -0.04), radius: 0.34 },
      { zone: 'body', center: localToWorld(animal, 0, 0.95, -0.44), radius: 0.32 },
    ];
  }
  return [
    { zone: 'vital', center: localToWorld(animal, 0, 0.28 - animal.grazeAmount * 0.05, 0.21), radius: 0.23 },
    { zone: 'body', center: localToWorld(animal, 0, 0.19, -0.05), radius: 0.27 },
  ];
}

export function segmentSphereHit(a, b, center, radius) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dz = b.z - a.z;
  const fx = a.x - center.x;
  const fy = a.y - center.y;
  const fz = a.z - center.z;
  const lenSq = dx * dx + dy * dy + dz * dz;
  const r2 = radius * radius;
  const c = fx * fx + fy * fy + fz * fz - r2;
  if (c <= 0) return 0;
  if (lenSq < 1e-10) return null;
  const halfB = fx * dx + fy * dy + fz * dz;
  const disc = halfB * halfB - lenSq * c;
  if (disc < 0) return null;
  const t = (-halfB - Math.sqrt(disc)) / lenSq;
  return t >= 0 && t <= 1 ? t : null;
}

export function detectArrowSegment(preyList, segStart, segEnd) {
  let best = null;
  for (const animal of preyList) {
    if (!animal.visible || animal.state === 'dead' || animal.state === 'cleared') continue;
    const colliders = getPreyColliders(animal);
    let vitalT = null;
    let bodyT = null;
    for (const col of colliders) {
      const hitT = segmentSphereHit(segStart, segEnd, col.center, col.radius + ARROW_HIT_MARGIN);
      if (hitT === null) continue;
      if (col.zone === 'vital') {
        if (vitalT === null || hitT < vitalT) vitalT = hitT;
      } else if (bodyT === null || hitT < bodyT) {
        bodyT = hitT;
      }
    }
    // Favor vital on overlapping chest/shoulder seams while honoring distinct rear-body hits.
    const preferVital = vitalT !== null && (bodyT === null || vitalT <= bodyT + 0.15);
    const chosenZone = preferVital ? 'vital' : bodyT !== null ? 'body' : null;
    const chosenT = preferVital ? vitalT : bodyT;
    if (chosenZone !== null && (!best || chosenT < best.t)) {
      best = {
        animal,
        preyId: animal.id,
        zone: chosenZone,
        t: chosenT,
        point: {
          x: lerp(segStart.x, segEnd.x, chosenT),
          y: lerp(segStart.y, segEnd.y, chosenT),
          z: lerp(segStart.z, segEnd.z, chosenT),
        },
      };
    }
  }
  return best;
}

export function createHuntSession({ heightAt = () => 0, seed = 202612 } = {}) {
  const rand = createRng(seed);
  let score = 0;
  let shots = 0;
  let kills = 0;
  let wave = 1;
  let waveJustSpawned = false;

  const prey = PREY_BLUEPRINTS.map(bp => ({
    id: bp.id,
    species: bp.species,
    variant: bp.variant,
    label: bp.label,
    speed: bp.speed,
    fleeSpeed: bp.fleeSpeed,
    grazeBase: bp.grazeBase,
    waypoints: bp.waypoints,
    waypointIndex: bp.startIndex,
    x: 0,
    y: 0,
    z: 0,
    yaw: 0,
    state: 'roaming',
    hp: 2,
    maxHp: 2,
    stateTimer: 0,
    gaitPhase: 0,
    hopHeight: 0,
    grazeAmount: 0,
    fallProgress: 0,
    fallSide: 1,
    visible: true,
    lastDeathWaypoint: -1,
  }));

  function placePreyAtWaypoint(animal, index, initialGrazing) {
    const wp = animal.waypoints[index];
    const nextIdx = (index + 1) % animal.waypoints.length;
    const nextWp = animal.waypoints[nextIdx];
    animal.waypointIndex = nextIdx;
    animal.x = wp[0];
    animal.z = wp[1];
    animal.y = heightAt(animal.x, animal.z);
    animal.yaw = Math.atan2(nextWp[0] - wp[0], nextWp[1] - wp[1]);
    animal.hp = animal.maxHp;
    animal.state = initialGrazing ? 'grazing' : 'roaming';
    animal.stateTimer = initialGrazing ? (1.4 + rand() * 2.2) : 0;
    animal.gaitPhase = rand() * Math.PI * 2;
    animal.hopHeight = 0;
    animal.grazeAmount = initialGrazing ? 0.65 : 0;
    animal.fallProgress = 0;
    animal.fallSide = rand() < 0.5 ? -1 : 1;
    animal.visible = true;
  }

  function spawnWave(useInitialIndices = false) {
    prey.forEach((animal, i) => {
      let idx;
      if (useInitialIndices) {
        idx = PREY_BLUEPRINTS[i].startIndex;
      } else {
        idx = Math.floor(rand() * animal.waypoints.length);
        if (idx === animal.lastDeathWaypoint && animal.waypoints.length > 1) {
          idx = (idx + 1 + Math.floor(rand() * (animal.waypoints.length - 1))) % animal.waypoints.length;
        }
      }
      placePreyAtWaypoint(animal, idx, i % 2 === 1);
    });
  }

  function reset() {
    score = 0;
    shots = 0;
    kills = 0;
    wave = 1;
    waveJustSpawned = false;
    for (const animal of prey) animal.lastDeathWaypoint = -1;
    spawnWave(true);
  }

  reset();

  function remaining() {
    let count = 0;
    for (const animal of prey) {
      if (animal.state !== 'dead' && animal.state !== 'cleared') count++;
    }
    return count;
  }

  function update(dtSeconds) {
    const dt = clamp(dtSeconds, 0, 0.1);
    waveJustSpawned = false;
    let clearedCount = 0;

    for (const animal of prey) {
      if (animal.state === 'cleared') {
        clearedCount++;
        continue;
      }

      if (animal.state === 'dead') {
        animal.fallProgress = Math.min(1, animal.fallProgress + dt / FALL_DURATION);
        animal.grazeAmount = lerp(animal.grazeAmount, 0, Math.min(1, dt * 8));
        animal.hopHeight = lerp(animal.hopHeight, 0, Math.min(1, dt * 12));
        animal.stateTimer -= dt;
        if (animal.stateTimer <= 0) {
          animal.state = 'cleared';
          animal.visible = false;
          clearedCount++;
        }
        continue;
      }

      if (animal.state === 'grazing') {
        animal.grazeAmount = lerp(animal.grazeAmount, 1, Math.min(1, dt * 3.8));
        animal.hopHeight = lerp(animal.hopHeight, 0, Math.min(1, dt * 10));
        animal.gaitPhase += dt * 1.4;
        animal.stateTimer -= dt;
        if (animal.stateTimer <= 0) {
          animal.state = 'roaming';
        }
        animal.y = heightAt(animal.x, animal.z);
        continue;
      }

      // Roaming or fleeing along closed waypoint loop
      const fleeing = animal.state === 'fleeing';
      if (fleeing) {
        animal.stateTimer -= dt;
        if (animal.stateTimer <= 0) animal.state = 'roaming';
      }

      animal.grazeAmount = lerp(animal.grazeAmount, 0, Math.min(1, dt * 6));
      const target = animal.waypoints[animal.waypointIndex];
      const dx = target[0] - animal.x;
      const dz = target[1] - animal.z;
      const dist = Math.hypot(dx, dz);
      const speed = fleeing ? animal.fleeSpeed : animal.speed;
      const step = speed * dt;

      if (dist > 0.001) {
        const desiredYaw = Math.atan2(dx, dz);
        animal.yaw = moveAngleToward(animal.yaw, desiredYaw, (fleeing ? 7.2 : 3.2) * dt);
      }

      if (dist <= Math.max(0.22, step)) {
        animal.x = target[0];
        animal.z = target[1];
        animal.waypointIndex = (animal.waypointIndex + 1) % animal.waypoints.length;
        if (!fleeing) {
          animal.state = 'grazing';
          animal.stateTimer = animal.grazeBase * (0.78 + rand() * 0.48);
        }
      } else {
        animal.x += (dx / dist) * step;
        animal.z += (dz / dist) * step;
      }

      animal.y = heightAt(animal.x, animal.z);
      const strideRate = animal.species === 'rabbit'
        ? (fleeing ? 15.5 : 8.2)
        : (fleeing ? 11.5 : 5.4);
      animal.gaitPhase += dt * strideRate;
      animal.hopHeight = animal.species === 'rabbit'
        ? Math.abs(Math.sin(animal.gaitPhase)) * (fleeing ? 0.24 : 0.12)
        : 0;
    }

    if (clearedCount === prey.length) {
      wave++;
      spawnWave(false);
      waveJustSpawned = true;
    }

    return { waveJustSpawned, wave, remaining: remaining() };
  }

  function checkFlightSegment(segStart, segEnd, apply = true, recordScore = true) {
    const hit = detectArrowSegment(prey, segStart, segEnd);
    if (!hit) return null;
    if (!apply) return hit;

    const { animal, zone, point, t } = hit;
    const points = zone === 'vital' ? VITAL_SCORE : BODY_SCORE;
    if (recordScore) score += points;

    let killed = false;
    let fled = false;
    if (zone === 'vital') {
      animal.hp = 0;
      killed = true;
    } else {
      animal.hp = Math.max(0, animal.hp - 1);
      if (animal.hp <= 0) killed = true;
      else fled = true;
    }

    if (killed) {
      animal.state = 'dead';
      animal.stateTimer = CORPSE_DURATION;
      animal.fallProgress = 0;
      animal.lastDeathWaypoint = (animal.waypointIndex + animal.waypoints.length - 1) % animal.waypoints.length;
      if (recordScore) kills++;
    } else if (fled) {
      animal.state = 'fleeing';
      animal.stateTimer = FLEE_DURATION;
    }

    return {
      preyId: animal.id,
      label: animal.label,
      species: animal.species,
      zone,
      points: recordScore ? points : 0,
      killed,
      fled,
      point,
      t,
      remaining: remaining(),
      score,
      wave,
    };
  }

  function previewFlightZone(flight) {
    if (!flight || flight.end <= 0) return null;
    const steps = 26;
    let prev = flight.position(0);
    for (let i = 1; i <= steps; i++) {
      const curr = flight.position((flight.end * i) / steps);
      const hit = detectArrowSegment(prey, prev, curr);
      if (hit) return { zone: hit.zone, label: hit.animal.label, preyId: hit.preyId };
      prev = curr;
    }
    return null;
  }

  return {
    prey,
    update,
    reset,
    remaining,
    checkFlightSegment,
    previewFlightZone,
    getScore: () => score,
    getKills: () => kills,
    getShots: () => shots,
    getWave: () => wave,
    recordShot: () => { shots++; },
  };
}
