import {
  BoxGeometry, ConeGeometry, CylinderGeometry, Group,
  IcosahedronGeometry, Mesh, MeshStandardMaterial,
} from 'three';

function easeOutCubic(t) {
  return 1 - Math.pow(1 - t, 3);
}

function addPart(parent, geometry, material, pos, rot, scale, castShadow = true) {
  const mesh = new Mesh(geometry, material);
  if (pos) mesh.position.set(pos[0], pos[1], pos[2]);
  if (rot) mesh.rotation.set(rot[0], rot[1], rot[2]);
  if (scale) mesh.scale.set(scale[0], scale[1], scale[2]);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

export function countTriangles(object) {
  let total = 0;
  object.traverse(child => {
    if (!child.isMesh || !child.geometry) return;
    const g = child.geometry;
    if (g.index) total += g.index.count / 3;
    else if (g.attributes.position) total += g.attributes.position.count / 3;
  });
  return Math.round(total);
}

function createSharedResources() {
  const geometries = {
    unitBox: new BoxGeometry(1, 1, 1),
    ico: new IcosahedronGeometry(1, 1),
    deerTorso: new CylinderGeometry(0.22, 0.25, 0.96, 8),
    deerNeck: new CylinderGeometry(0.095, 0.155, 0.56, 7),
    deerHead: new CylinderGeometry(0.068, 0.11, 0.34, 7),
    deerEar: new ConeGeometry(0.052, 0.18, 5),
    deerTail: new ConeGeometry(0.068, 0.24, 5),
    deerUpperLeg: new CylinderGeometry(0.058, 0.042, 0.42, 6),
    deerLowerLeg: new CylinderGeometry(0.036, 0.028, 0.40, 6),
    deerHoof: new CylinderGeometry(0.032, 0.038, 0.08, 6),
    antlerSeg: new CylinderGeometry(0.013, 0.022, 1, 5),
    rabbitEar: new CylinderGeometry(0.025, 0.038, 0.27, 6),
  };

  const materials = {
    stagCoat: new MeshStandardMaterial({ color: '#996a44', roughness: 0.91 }),
    doeCoat: new MeshStandardMaterial({ color: '#aa7f58', roughness: 0.91 }),
    deerBelly: new MeshStandardMaterial({ color: '#e1cfb5', roughness: 0.94 }),
    deerDark: new MeshStandardMaterial({ color: '#2b221b', roughness: 0.82 }),
    antler: new MeshStandardMaterial({ color: '#cbb796', roughness: 0.85 }),
    rabbitFurA: new MeshStandardMaterial({ color: '#9c8870', roughness: 0.94 }),
    rabbitFurB: new MeshStandardMaterial({ color: '#b49c7e', roughness: 0.94 }),
    rabbitWhite: new MeshStandardMaterial({ color: '#f2ede1', roughness: 0.96 }),
    rabbitEarInner: new MeshStandardMaterial({ color: '#cfa191', roughness: 0.93 }),
  };

  return {
    geometries,
    materials,
    dispose() {
      Object.values(geometries).forEach(g => g.dispose());
      Object.values(materials).forEach(m => m.dispose());
    },
  };
}

// Local forward = +Z, local up = +Y.
export function createDeerMesh(variant = 'stag', shared = createSharedResources()) {
  const { geometries: g, materials: m } = shared;
  const coat = variant === 'stag' ? m.stagCoat : m.doeCoat;

  const root = new Group();
  const bodyGroup = new Group();
  root.add(bodyGroup);

  // Torso, chest, hindquarters (~192 tris)
  addPart(bodyGroup, g.deerTorso, coat, [0, 0.96, 0], [Math.PI / 2, 0, 0]);
  addPart(bodyGroup, g.ico, coat, [0, 0.96, 0.44], null, [0.24, 0.26, 0.25]);
  addPart(bodyGroup, g.ico, coat, [0, 0.95, -0.44], null, [0.25, 0.25, 0.27]);
  // Pale belly & white rump patch
  addPart(bodyGroup, g.unitBox, m.deerBelly, [0, 0.77, 0.02], null, [0.30, 0.10, 0.82], false);
  addPart(bodyGroup, g.ico, m.deerBelly, [0, 0.92, -0.62], null, [0.16, 0.16, 0.10], false);

  // Tail pivot
  const tailPivot = new Group();
  tailPivot.position.set(0, 1.00, -0.67);
  bodyGroup.add(tailPivot);
  addPart(tailPivot, g.deerTail, m.deerBelly, [0, -0.08, -0.06], [0.55, 0, 0]);

  // Articulated neck & head pivot (lowers during grazing)
  const neckPivot = new Group();
  neckPivot.position.set(0, 1.06, 0.50);
  bodyGroup.add(neckPivot);

  addPart(neckPivot, g.deerNeck, coat, [0, 0.24, 0.12], [0.42, 0, 0]);
  addPart(neckPivot, g.deerHead, coat, [0, 0.50, 0.30], [Math.PI / 2 + 0.18, 0, 0]);
  // Snout & dark nose
  addPart(neckPivot, g.unitBox, coat, [0, 0.46, 0.48], [0.1, 0, 0], [0.095, 0.085, 0.14]);
  addPart(neckPivot, g.unitBox, m.deerDark, [0, 0.46, 0.56], null, [0.072, 0.056, 0.05], false);
  // Eyes
  for (const side of [-1, 1]) {
    addPart(neckPivot, g.unitBox, m.deerDark, [side * 0.085, 0.535, 0.36], null, [0.024, 0.028, 0.028], false);
    addPart(neckPivot, g.deerEar, coat, [side * 0.11, 0.62, 0.21], [-0.32, 0, -side * 0.52]);
  }

  // Stag branching antlers (low-poly cylinders, ~120 tris)
  if (variant === 'stag') {
    for (const side of [-1, 1]) {
      const rack = new Group();
      rack.position.set(side * 0.06, 0.60, 0.23);
      rack.rotation.set(-0.22, side * 0.15, -side * 0.38);
      neckPivot.add(rack);
      addPart(rack, g.antlerSeg, m.antler, [0, 0.20, 0], [0, 0, 0], [1, 0.42, 1]);
      addPart(rack, g.antlerSeg, m.antler, [side * 0.05, 0.34, 0.09], [0.58, 0, -side * 0.25], [0.8, 0.24, 0.8]);
      addPart(rack, g.antlerSeg, m.antler, [side * 0.09, 0.46, -0.02], [-0.20, 0, -side * 0.35], [0.72, 0.26, 0.72]);
    }
  }

  // 4 articulated legs
  const legDefs = [
    [-0.145, 0.78, 0.40, 0],        // front-left
    [0.145, 0.78, 0.40, Math.PI],   // front-right
    [-0.155, 0.78, -0.42, Math.PI], // back-left
    [0.155, 0.78, -0.42, 0],        // back-right
  ];
  const legs = legDefs.map(([lx, ly, lz, phase]) => {
    const pivot = new Group();
    pivot.position.set(lx, ly, lz);
    bodyGroup.add(pivot);
    addPart(pivot, g.deerUpperLeg, coat, [0, -0.20, 0]);
    addPart(pivot, g.deerLowerLeg, coat, [0, -0.56, 0]);
    addPart(pivot, g.deerHoof, m.deerDark, [0, -0.75, 0.015]);
    return { pivot, phase };
  });

  return {
    root,
    bodyGroup,
    neckPivot,
    tailPivot,
    legs,
    fallDrop: 0.74,
    species: 'deer',
  };
}

export function createRabbitMesh(variant = 'cottontail', shared = createSharedResources()) {
  const { geometries: g, materials: m } = shared;
  const fur = variant === 'sand' ? m.rabbitFurB : m.rabbitFurA;

  const root = new Group();
  const bodyGroup = new Group();
  root.add(bodyGroup);

  // Plump hare-scale meadow rabbit (~500 tris total) so it stays clearly readable at 11–18 m
  addPart(bodyGroup, g.ico, fur, [0, 0.19, 0.0], null, [0.16, 0.14, 0.24]);
  addPart(bodyGroup, g.ico, fur, [-0.10, 0.14, -0.10], null, [0.09, 0.10, 0.13]);
  addPart(bodyGroup, g.ico, fur, [0.10, 0.14, -0.10], null, [0.09, 0.10, 0.13]);
  // Bright fluffy cottontail
  addPart(bodyGroup, g.ico, m.rabbitWhite, [0, 0.19, -0.26], null, [0.075, 0.075, 0.075]);

  // Head pivot (nods/crouches when grazing)
  const neckPivot = new Group();
  neckPivot.position.set(0, 0.25, 0.18);
  bodyGroup.add(neckPivot);
  addPart(neckPivot, g.ico, fur, [0, 0.04, 0.07], null, [0.11, 0.10, 0.13]);
  addPart(neckPivot, g.unitBox, m.rabbitEarInner, [0, 0.03, 0.195], null, [0.036, 0.028, 0.026], false);

  for (const side of [-1, 1]) {
    addPart(neckPivot, g.unitBox, m.deerDark, [side * 0.078, 0.068, 0.13], null, [0.024, 0.026, 0.026], false);
    addPart(neckPivot, g.rabbitEar, fur, [side * 0.055, 0.22, 0.02], [-0.18, 0, -side * 0.20]);
    addPart(neckPivot, g.unitBox, m.rabbitEarInner, [side * 0.055, 0.21, 0.036], [-0.18, 0, -side * 0.20], [0.022, 0.18, 0.012], false);
  }

  // Front & back paws
  for (const side of [-1, 1]) {
    addPart(bodyGroup, g.unitBox, fur, [side * 0.08, 0.05, 0.14], null, [0.055, 0.08, 0.09]);
    addPart(bodyGroup, g.unitBox, fur, [side * 0.10, 0.045, -0.11], null, [0.07, 0.06, 0.15]);
  }

  return {
    root,
    bodyGroup,
    neckPivot,
    tailPivot: null,
    legs: [],
    fallDrop: 0.09,
    species: 'rabbit',
  };
}

export function createPreyField(scene, preyList) {
  const shared = createSharedResources();
  const group = new Group();
  group.name = 'Grassland Prey';
  scene.add(group);

  const entries = new Map();
  for (const animal of preyList) {
    const rig = animal.species === 'deer'
      ? createDeerMesh(animal.variant, shared)
      : createRabbitMesh(animal.variant, shared);
    group.add(rig.root);
    entries.set(animal.id, rig);
  }

  function sync(list) {
    for (const animal of list) {
      const rig = entries.get(animal.id);
      if (!rig) continue;
      rig.root.visible = animal.visible;
      if (!animal.visible) continue;

      rig.root.position.set(animal.x, animal.y + animal.hopHeight, animal.z);
      rig.root.rotation.y = animal.yaw;

      const moving = animal.state === 'roaming' || animal.state === 'fleeing';
      const fleeing = animal.state === 'fleeing';
      const fall = easeOutCubic(animal.fallProgress);

      rig.bodyGroup.rotation.z = animal.fallSide * fall * (Math.PI * 0.48);
      rig.bodyGroup.position.y = -fall * rig.fallDrop;

      if (rig.species === 'deer') {
        const stride = moving ? (fleeing ? 0.56 : 0.28) : 0;
        for (const leg of rig.legs) {
          leg.pivot.rotation.x = Math.sin(animal.gaitPhase + leg.phase) * stride * (1 - fall);
        }
        const nibble = animal.grazeAmount * Math.sin(animal.gaitPhase * 2.2) * 0.05;
        rig.neckPivot.rotation.x = animal.grazeAmount * 1.32 + nibble;
        if (rig.tailPivot) {
          rig.tailPivot.rotation.x = fleeing ? 0.85 + Math.sin(animal.gaitPhase * 1.6) * 0.2 : 0;
        }
      } else {
        // Rabbit body pitches subtly while bounding and dips forward while grazing
        rig.bodyGroup.rotation.x = moving
          ? -Math.cos(animal.gaitPhase) * (fleeing ? 0.24 : 0.14) * (1 - fall)
          : animal.grazeAmount * 0.22 * (1 - fall);
        rig.neckPivot.rotation.x = animal.grazeAmount * 0.45
          + animal.grazeAmount * Math.sin(animal.gaitPhase * 3.1) * 0.08;
      }
    }
  }

  function setVisible(visible) {
    group.visible = visible;
  }

  function getMeshRoot(preyId) {
    return entries.get(preyId)?.root ?? null;
  }

  function getBodyGroup(preyId) {
    return entries.get(preyId)?.bodyGroup ?? null;
  }

  function dispose() {
    scene.remove(group);
    shared.dispose();
    entries.clear();
  }

  return { sync, setVisible, getMeshRoot, getBodyGroup, dispose };
}
