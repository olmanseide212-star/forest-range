import {
  ACESFilmicToneMapping, BoxGeometry, BufferGeometry, CanvasTexture, CatmullRomCurve3,
  CircleGeometry, Color, ConeGeometry, CylinderGeometry, DirectionalLight,
  Float32BufferAttribute, FogExp2, Group, HalfFloatType, HemisphereLight, Line,
  LineDashedMaterial, MeshBasicMaterial, MeshStandardMaterial, PCFSoftShadowMap,
  PerspectiveCamera, PMREMGenerator, Scene, SphereGeometry, SRGBColorSpace,
  TubeGeometry, Vector2, Vector3, WebGLRenderer, WebGLRenderTarget,
} from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { buildTerrain, beam, groundHeight, piece, seededRandom } from './terrain3d.js';
import { loadBiomeTextures } from './textures3d.js';
import { createAvatar } from './avatar3d.js';
import { biomes, biomeKey, sunDirectionFromAngles } from './biomes.js';
import { bowHeight, eye, face, shooter } from './physics3d.js';

const radians = Math.PI / 180;
const stick = new BoxGeometry(1, 1, 1);
const shaft = new CylinderGeometry(1, 1, 1, 8);
const up = new Vector3(0, 1, 0);

const VignetteShader = {
  uniforms: {
    tDiffuse: { value: null },
    uOffset: { value: 0.34 },
    uDarkness: { value: 0.38 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uOffset;
    uniform float uDarkness;
    varying vec2 vUv;
    void main() {
      vec4 texel = texture2D(tDiffuse, vUv);
      vec2 dist = vUv - vec2(0.5);
      float len = length(dist * vec2(1.15, 1.0));
      float vig = smoothstep(uOffset, 0.92, len);
      texel.rgb *= mix(1.0, 1.0 - uDarkness, vig);
      gl_FragColor = texel;
    }
  `,
};

function configureSky(sky, biome, sunDir) {
  const uniforms = sky.material.uniforms;
  uniforms.turbidity.value = biome.sky.turbidity;
  uniforms.rayleigh.value = biome.sky.rayleigh;
  uniforms.mieCoefficient.value = biome.sky.mieCoefficient;
  uniforms.mieDirectionalG.value = biome.sky.mieDirectionalG;
  uniforms.sunPosition.value.copy(sunDir).multiplyScalar(400);
}

function skyAndLight(renderer, scene, group, biome, reduced) {
  const sunDir = sunDirectionFromAngles(biome.sun.elevation, biome.sun.azimuth);
  scene.background = new Color(biome.fog);
  scene.fog = new FogExp2(biome.fog, biome.density);

  const sky = new Sky();
  sky.scale.setScalar(200);
  configureSky(sky, biome, sunDir);
  group.add(sky);

  // Build static environment map once per biome switch for realistic PBR reflections
  const envScene = new Scene();
  const envSky = new Sky();
  envSky.scale.setScalar(200);
  configureSky(envSky, biome, sunDir);
  envScene.add(envSky);
  const pmrem = new PMREMGenerator(renderer);
  const pmremRT = pmrem.fromScene(envScene, 0.04);
  scene.environment = pmremRT.texture;
  scene.environmentIntensity = biome.terrain.envIntensity;
  pmrem.dispose();
  envSky.geometry.dispose();
  envSky.material.dispose();

  group.add(new HemisphereLight(...biome.hemi));

  const sun = new DirectionalLight(biome.sun.color, biome.sun.intensity);
  sun.target.position.set(0, 0, -10);
  sun.position.copy(sun.target.position).addScaledVector(sunDir, 28);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(reduced ? 1024 : 2048);
  const shadow = sun.shadow.camera;
  shadow.left = -18;
  shadow.right = 18;
  shadow.top = 16;
  shadow.bottom = -16;
  shadow.near = 1;
  shadow.far = 65;
  sun.shadow.normalBias = 0.035;
  sun.shadow.bias = -0.00025;
  group.add(sun, sun.target);

  return { sun, sunDir, pmremRT };
}

function box(parent, material, size, location) {
  const mesh = piece(parent, stick, material, ...location);
  mesh.scale.set(...size);
  return mesh;
}

function woodBeam(parent, material, a, b, width, depth = width) {
  const mesh = beam(parent, material, stick, a, b);
  mesh.scale.x = width;
  mesh.scale.z = depth;
  return mesh;
}

function addFences(scene, material, biome, heightAt) {
  const random = seededRandom(82);
  const snow = biome.ground === 'snow' ? new MeshStandardMaterial({ color: '#e3edf2', roughness: 0.90 }) : null;
  for (const side of [-1, 1]) {
    for (let i = 0; i < 11; i++) {
      const z = 2.7 - i * 3.0;
      const x = side * (biome.fence + 0.10 * Math.sin(i * 0.9));
      const floor = heightAt(x, z);
      const height = 1.26 + random() * 0.20;
      const post = box(scene, material, [0.19, height, 0.23], [x, floor + height / 2 - 0.03, z]);
      post.rotation.z = (random() - 0.50) * 0.08;
      post.rotation.y = 0.09 * (random() - 0.50);
      if (snow) box(scene, snow, [0.209, 0.054, 0.246], [x, floor + height - 0.012, z]);
      if (i === 10) continue;
      for (const level of [0.52, 1.02]) {
        const rail = box(scene, material, [0.11, 0.16, 3.13], [x - side * 0.10, floor + level, z - 1.47]);
        rail.rotation.x = (random() - 0.5) * 0.036;
        if (snow) {
          const cap = box(scene, snow, [0.123, 0.035, 3.13], [rail.position.x, rail.position.y + 0.091, rail.position.z]);
          cap.rotation.x = rail.rotation.x;
        }
      }
    }
  }
  const x = 2.9, z = -3.65;
  const y = heightAt(x, z);
  const crate = new Group();
  crate.position.set(x, y, z);
  crate.rotation.y = -0.16;
  box(crate, material, [0.78, 0.65, 0.66], [0, 0.33, 0]);
  for (const side of [-1, 1]) box(crate, material, [0.086, 0.70, 0.035], [side * 0.31, 0.34, 0.35]);
  box(crate, material, [0.82, 0.08, 0.71], [0, 0.68, 0]);
  if (snow) box(crate, snow, [0.82, 0.035, 0.71], [0, 0.735, 0]);
  scene.add(crate);
  woodBeam(scene, material, [-2.9, 0.055, -2.48], [-1.98, 0.04, -2.43], 0.09, 0.16);
  woodBeam(scene, material, [1.95, 0.04, -2.43], [2.92, 0.05, -2.48], 0.09, 0.16);
}

function paintedTarget() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 768;
  const ctx = canvas.getContext('2d');
  const center = canvas.width / 2;
  const colors = ['#ece4cf', '#e7ddc3', '#4a4841', '#3f3d37', '#54757b',
    '#51767d', '#a7543d', '#b6553a', '#d8aa52', '#dbb254'];
  colors.forEach((color, i) => {
    const r = center * (10 - i) / 10;
    ctx.beginPath();
    ctx.arc(center, center, r, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = '#2f2b24aa';
    ctx.stroke();
  });
  const random = seededRandom(741);
  for (let i = 0; i < 32000; i++) {
    const x = random() * canvas.width;
    const y = random() * canvas.height;
    ctx.fillStyle = random() < 0.5 ? '#32251918' : '#eee6cb22';
    ctx.fillRect(x, y, 1 + random() * 2, 1);
  }
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

function addTarget(scene, wood) {
  const [x, y, z] = [face.x, face.y, face.z];
  const back = new MeshStandardMaterial({ color: '#8d7250', roughness: 0.98 });
  const backing = piece(scene, new CylinderGeometry(face.radius + 0.048, face.radius + 0.048, 0.16, 56), back, x, y, z - 0.086);
  backing.rotation.x = Math.PI / 2;
  piece(scene, new CircleGeometry(face.radius, 56),
    new MeshStandardMaterial({ map: paintedTarget(), roughness: 0.94 }), x, y, z);
  for (const side of [-1, 1]) {
    woodBeam(scene, wood, [x + side * 0.39, 1.66, z - 0.13], [x + side * 0.74, 0.03, z - 0.24], 0.145);
    woodBeam(scene, wood, [x + side * 0.44, 1.35, z - 0.22], [x + side * 0.68, 0.02, z - 1.14], 0.105);
  }
  woodBeam(scene, wood, [x - 0.67, 0.68, z - 0.18], [x + 0.67, 0.68, z - 0.18], 0.125, 0.17);
}

function orientTube(object, a, b, width) {
  const offset = b.clone().sub(a);
  object.position.copy(a).addScaledVector(offset, 0.5);
  object.quaternion.setFromUnitVectors(up, offset.clone().normalize());
  object.scale.set(width, offset.length(), width);
}

function arrowModel() {
  // The contact point is the tip. The fletching extends back from it along +Z.
  const group = new Group();
  const dark = new MeshStandardMaterial({ color: '#806245', roughness: 0.58 });
  const tip = new MeshStandardMaterial({ color: '#555a56', metalness: 0.45, roughness: 0.38 });
  const vane = new MeshStandardMaterial({ color: '#a88d64', roughness: 0.94 });
  const body = piece(group, new CylinderGeometry(0.012, 0.014, 0.68, 8), dark, 0, 0, 0.37, false);
  body.rotation.x = Math.PI / 2;
  const point = piece(group, new ConeGeometry(0.022, 0.086, 8), tip, 0, 0, 0.043, false);
  point.rotation.x = -Math.PI / 2;
  for (let n = 0; n < 3; n++) {
    const fin = new Group();
    fin.rotation.z = n * 2 * Math.PI / 3;
    box(fin, vane, [0.012, 0.033, 0.108], [0, 0.017, 0.65]).rotation.x = -0.16;
    group.add(fin);
  }
  return group;
}

function equipBow(scene) {
  const bow = new Group();
  scene.add(bow);
  const hardwood = new MeshStandardMaterial({ color: '#835132', roughness: 0.47 });
  const trim = new MeshStandardMaterial({ color: '#c4955e', roughness: 0.55 });
  const cord = new MeshStandardMaterial({ color: '#d8c9a7', roughness: 0.92 });
  const glove = new MeshStandardMaterial({ color: '#382d23', roughness: 0.97 });
  const poseBody = createAvatar(scene);
  const outline = [
    [-0.54, 0.17], [-0.47, 0.09], [-0.33, -0.025], [-0.14, -0.061],
    [0, -0.035], [0.14, -0.061], [0.33, -0.025], [0.47, 0.09], [0.54, 0.17],
  ];
  const points = outline.map(([y, z]) => new Vector3(0, y, z));
  const limb = new CatmullRomCurve3(points);
  const tubes = new TubeGeometry(limb, 34, 0.027, 7, false);
  piece(bow, tubes, hardwood, 0, 0, 0, false);
  const inlay = new CatmullRomCurve3(points.map(p => p.clone().add(new Vector3(-0.017, 0, -0.019))));
  piece(bow, new TubeGeometry(inlay, 32, 0.010, 5, false), trim, 0, 0, 0, false);
  piece(bow, new CylinderGeometry(0.045, 0.043, 0.20, 10), glove, 0, 0, -0.025, false);
  for (let i = 0; i < 8; i++) {
    piece(bow, new CylinderGeometry(0.048, 0.048, 0.010, 10), hardwood, 0, -0.083 + 0.023 * i, -0.025, false);
  }
  for (const side of [-1, 1]) piece(bow, new SphereGeometry(0.033, 8, 7), trim, 0, side * 0.533, 0.161, false);
  const stringParts = [piece(bow, shaft, cord, 0, 0, 0, false), piece(bow, shaft, cord, 0, 0, 0, false)];
  const nocked = arrowModel();
  bow.add(nocked);
  const lowerTip = points[0], upperTip = points.at(-1);
  const gripAnchor = new Vector3(-0.005, -0.070, 0.029);
  const restHand = new Vector3(0.29, 0.96, -0.15);
  const gripPosition = new Vector3();
  const rightHand = restHand.clone();
  const offset = new Vector3(0.048, -0.047, 0.016);
  const stringWorld = new Vector3();
  const drawPoint = new Vector3();
  return (angle, power, loaded, now) => {
    bow.position.set(shooter.x, bowHeight(angle), shooter.z);
    bow.rotation.set(angle * radians, -0.026, -0.055);
    bow.scale.setScalar(0.84);
    drawPoint.set(0, 0, 0.17 + (loaded ? 0.12 + power * 0.38 : 0));
    orientTube(stringParts[0], lowerTip, drawPoint, 0.004);
    orientTube(stringParts[1], drawPoint, upperTip, 0.004);
    nocked.visible = loaded;
    nocked.position.set(0.01, 0.002, drawPoint.z - 0.69);
    bow.updateMatrixWorld();
    gripPosition.copy(gripAnchor).applyMatrix4(bow.matrixWorld);
    if (loaded) {
      rightHand.lerp(stringWorld.copy(drawPoint).applyMatrix4(bow.matrixWorld).add(offset), 0.68);
    } else rightHand.lerp(restHand, 0.22);
    poseBody(gripPosition, rightHand, now);
  };
}

export function createScene3d(canvas, initialBiome) {
  const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.6));
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;

  const scene = new Scene();
  const camera = new PerspectiveCamera(55, 1, 0.043, 260);
  camera.position.set(eye.x, eye.y, eye.z);
  camera.rotation.order = 'YXZ';

  const targetWood = new MeshStandardMaterial({ color: '#9c8666', roughness: 0.91 });
  addTarget(scene, targetWood);
  const updateBow = equipBow(scene);

  let biomeId;
  let environment;
  let updateWeather;
  let reduced = false;
  let sun;
  let width = 0;
  let height = 0;
  let lastShadow = -Infinity;

  let renderTarget = new WebGLRenderTarget(1, 1, {
    type: HalfFloatType,
    samples: 4,
  });
  let composer = new EffectComposer(renderer, renderTarget);
  const renderPass = new RenderPass(scene, camera);
  const bloomPass = new UnrealBloomPass(new Vector2(1, 1), 0.25, 0.45, 0.85);
  const vignettePass = new ShaderPass(VignetteShader);
  const outputPass = new OutputPass();
  composer.addPass(renderPass);
  composer.addPass(bloomPass);
  composer.addPass(vignettePass);
  composer.addPass(outputPass);

  function setBiome(key) {
    const next = biomeKey(key);
    if (next === biomeId && environment) return;
    if (environment) {
      scene.remove(environment.group);
      const geometries = new Set();
      const materials = new Set();
      environment.group.traverse(item => {
        if (item.geometry && item.geometry !== stick) geometries.add(item.geometry);
        if (item.material) materials.add(item.material);
        if (item.isInstancedMesh) item.dispose();
      });
      geometries.forEach(geometry => geometry.dispose());
      materials.forEach(material => material.dispose());
      environment.textures.dispose();
      environment.pmremRT?.dispose();
      sun.shadow.dispose();
    }

    biomeId = next;
    const biome = biomes[next];
    const group = new Group();
    scene.add(group);
    const textures = loadBiomeTextures(renderer, biome);
    const { sun: dirSun, sunDir, pmremRT } = skyAndLight(renderer, scene, group, biome, reduced);
    sun = dirSun;
    environment = { group, textures, pmremRT };

    renderer.toneMappingExposure = biome.exposure;
    bloomPass.strength = biome.bloomStrength;
    bloomPass.threshold = biome.bloomThreshold;
    vignettePass.uniforms.uDarkness.value = biome.vignette;

    targetWood.map = textures.woodColor;
    targetWood.normalMap = textures.woodNormal;
    targetWood.normalScale = new Vector2(0.45, 0.45);
    targetWood.needsUpdate = true;

    const heightAt = (x, z) => groundHeight(x, z, biome);
    updateWeather = buildTerrain(group, textures, biome, heightAt, sunDir);
    const wood = new MeshStandardMaterial({
      color: biome.weather === 'rain' ? '#9d8d72' : '#bba386',
      map: textures.woodColor,
      normalMap: textures.woodNormal,
      normalScale: new Vector2(0.45, 0.45),
      roughness: biome.weather === 'rain' ? 0.69 : 0.92,
    });
    addFences(group, wood, biome, heightAt);
    renderer.shadowMap.needsUpdate = true;
  }

  function setReduced(value) {
    reduced = value;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, reduced ? 1 : 1.6));
    bloomPass.enabled = !reduced;

    renderTarget.dispose();
    renderTarget = new WebGLRenderTarget(Math.max(1, width), Math.max(1, height), {
      type: HalfFloatType,
      samples: reduced ? 0 : 4,
    });
    composer = new EffectComposer(renderer, renderTarget);
    composer.addPass(renderPass);
    composer.addPass(bloomPass);
    composer.addPass(vignettePass);
    composer.addPass(outputPass);
    width = 0;

    sun.shadow.dispose();
    sun.shadow.map = null;
    sun.shadow.mapSize.setScalar(reduced ? 1024 : 2048);
    renderer.shadowMap.needsUpdate = true;
  }

  setBiome(initialBiome);

  const pathGeo = new BufferGeometry().setAttribute('position', new Float32BufferAttribute(new Float32Array(51 * 3), 3));
  const trail = new Line(pathGeo, new LineDashedMaterial({
    color: '#f5dc9a', dashSize: 0.11, gapSize: 0.11, transparent: true, opacity: 0.96,
  }));
  trail.frustumCulled = false;
  scene.add(trail);
  const predictionMarker = piece(scene, new SphereGeometry(0.028, 10, 7), new MeshBasicMaterial({ color: '#ffe4a8' }), 0, 0, 0, false);
  const arrow = arrowModel();
  scene.add(arrow);
  const impactMark = piece(scene, new CircleGeometry(0.043, 18),
    new MeshBasicMaterial({ color: '#edba5d', transparent: true, opacity: 0.92 }), 0, 0, 0, false);
  const direction = new Vector3();
  const defaultAxis = new Vector3(0, 0, -1);
  let previousPreview;

  function draw({ angle, power, loaded, preview, active, hit, now, cameraYaw, cameraPitch }) {
    if (canvas.clientWidth !== width || canvas.clientHeight !== height) {
      width = Math.max(1, canvas.clientWidth);
      height = Math.max(1, canvas.clientHeight);
      const pixelRatio = renderer.getPixelRatio();
      renderer.setSize(width, height, false);
      composer.setPixelRatio(pixelRatio);
      composer.setSize(width, height);
      bloomPass.resolution.set(width, height);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    }
    const lean = Math.max(0, cameraPitch) / 68;
    camera.position.set(eye.x, eye.y - lean * 0.032, eye.z - lean * 0.105);
    camera.rotation.set(-0.119 - cameraPitch * radians, -cameraYaw * radians, 0);
    updateWeather(now, reduced ? 0.46 : 1);
    updateBow(angle, power, loaded, now);
    if (now - lastShadow > (reduced ? 190 : 95)) {
      renderer.shadowMap.needsUpdate = true;
      lastShadow = now;
    }
    trail.visible = predictionMarker.visible = Boolean(preview);
    if (preview && preview !== previousPreview) {
      const positions = pathGeo.attributes.position;
      for (let i = 0; i <= 50; i++) {
        const p = preview.position(preview.end * i / 50);
        positions.setXYZ(i, p.x, p.y, p.z);
      }
      positions.needsUpdate = true;
      trail.computeLineDistances();
      const point = preview.impact;
      predictionMarker.position.set(point.x, point.y + 0.034, point.z + (preview.rings ? 0.05 : 0));
    }
    previousPreview = preview;
    arrow.visible = Boolean(active || hit);
    impactMark.visible = !active && Boolean(hit?.flight.rings);
    if (arrow.visible) {
      const flight = active?.flight ?? hit.flight;
      const t = active ? Math.min(flight.end, (now - active.started) / 1000) : flight.end;
      const p = flight.position(t), v = flight.direction(t);
      arrow.position.set(p.x, p.y, p.z + (impactMark.visible ? 0.013 : 0));
      arrow.quaternion.setFromUnitVectors(defaultAxis, direction.set(v.x, v.y, v.z).normalize());
      if (impactMark.visible) impactMark.position.set(p.x, p.y, p.z + 0.017);
    }
    composer.render();
  }

  return { draw, setBiome, setReduced };
}
