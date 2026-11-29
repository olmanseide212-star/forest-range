import {
  ACESFilmicToneMapping, BackSide, BoxGeometry, BufferGeometry, CanvasTexture,
  CatmullRomCurve3, CircleGeometry, Color, ConeGeometry, CylinderGeometry, DirectionalLight,
  Float32BufferAttribute, FogExp2, Group, HemisphereLight, Line, LineBasicMaterial,
  LineDashedMaterial, MeshBasicMaterial, MeshStandardMaterial, PCFSoftShadowMap,
  PerspectiveCamera, RepeatWrapping, Scene, ShaderMaterial, SphereGeometry, SRGBColorSpace,
  TextureLoader, TubeGeometry, Vector2, Vector3, WebGLRenderer,
} from 'three';
import { buildTerrain, beam, groundHeight, piece, seededRandom } from './terrain3d.js';
import { bowHeight, eye, face, shooter } from './physics3d.js';

const radians = Math.PI / 180;
const stick = new BoxGeometry(1, 1, 1);
const shaft = new CylinderGeometry(1, 1, 1, 8);
const up = new Vector3(0, 1, 0);

function textureSet(renderer) {
  const loader = new TextureLoader();
  const prefix = import.meta.env.BASE_URL + 'terrain/';
  function load(filename, isColor = false) {
    const texture = loader.load(prefix + filename);
    texture.wrapS = texture.wrapT = RepeatWrapping;
    texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    if (isColor) texture.colorSpace = SRGBColorSpace;
    return texture;
  }
  return { mudColor: load('mud-color.jpg', true), mudNormal: load('mud-normal.jpg'), mudRough: load('mud-rough.jpg'),
    woodColor: load('wood-color.jpg', true), woodNormal: load('wood-normal.jpg'), fir: load('fir.png', true) };
}

function skyAndLight(scene) {
  scene.background = new Color('#9ca8a3');
  scene.fog = new FogExp2('#a7b0a6', 0.028);
  piece(scene, new SphereGeometry(106, 24, 12), new ShaderMaterial({
    side: BackSide, depthWrite: false,
    vertexShader: `
      varying vec3 direction;
      void main() {
        direction = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec3 direction;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(112.1, 247.4))) * 43758.54); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x),
          mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
      }
      void main() {
        vec3 d = normalize(direction);
        vec2 uv = d.xz / (max(0.0, d.y) + .27);
        float cloud = noise(uv * 2.4) * .54 + noise(uv * 5.4) * .28 + noise(uv * 12.0) * .18;
        vec3 blue = mix(vec3(.57,.62,.58), vec3(.24,.34,.38), smoothstep(0.0,.80,d.y));
        vec3 gray = mix(vec3(.40,.44,.43), vec3(.74,.74,.66), smoothstep(.24,.76,cloud));
        vec3 color = mix(blue, gray, smoothstep(.17,.58,cloud) * smoothstep(-.12,.16,d.y));
        float glow = pow(max(dot(d,normalize(vec3(-.58,.26,-.78))),0.0), 8.0);
        color += vec3(.21,.14,.067) * glow;
        gl_FragColor = vec4(color, 1.);
        #include <colorspace_fragment>
      }
    `,
  }), 0, 0, 0, false);

  scene.add(new HemisphereLight('#e2ece7', '#60513f', 2.02));
  const sun = new DirectionalLight('#ffe6bf', 2.65);
  sun.position.set(-9, 15, -2);
  sun.target.position.set(0, 0, -13);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  const shadow = sun.shadow.camera;
  shadow.left = shadow.bottom = -17;
  shadow.right = shadow.top = 17;
  shadow.far = 51;
  sun.shadow.normalBias = .047;
  sun.shadow.bias = -.00018;
  scene.add(sun, sun.target);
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

function addFences(scene, material) {
  const random = seededRandom(82);
  for (const side of [-1, 1]) {
    for (let i = 0; i < 11; i++) {
      const z = 2.7 - i * 3.0;
      const x = side * (3.8 + .10 * Math.sin(i * .9));
      const floor = groundHeight(x, z);
      const height = 1.26 + random() * .20;
      const post = box(scene, material, [.19, height, .23], [x, floor + height / 2 - .03, z]);
      post.rotation.z = (random() - .50) * .08;
      post.rotation.y = .09 * (random() - .50);
      if (i === 10) continue;
      for (const level of [.52, 1.02]) {
        const rail = box(scene, material, [.11, .16, 3.13], [x - side * .10, floor + level, z - 1.47]);
        rail.rotation.x = (random() - .5) * .036;
      }
    }
  }
  const x = 2.9, z = -3.65;
  const y = groundHeight(x, z);
  const crate = new Group();
  crate.position.set(x, y, z);
  crate.rotation.y = -.16;
  box(crate, material, [.78, .65, .66], [0, .33, 0]);
  for (const side of [-1, 1]) box(crate, material, [.086, .70, .035], [side * .31, .34, .35]);
  box(crate, material, [.82, .08, .71], [0, .68, 0]);
  scene.add(crate);
  woodBeam(scene, material, [-2.9,.055,-2.48], [-1.98,.04,-2.43], .09, .16);
  woodBeam(scene, material, [1.95,.04,-2.43], [2.92,.05,-2.48], .09, .16);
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
    ctx.fillStyle = random() < .5 ? '#32251918' : '#eee6cb22';
    ctx.fillRect(x, y, 1 + random() * 2, 1);
  }
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

function addTarget(scene, wood) {
  const [x,y,z] = [face.x,face.y,face.z];
  const back = new MeshStandardMaterial({ color: '#8d7250', roughness: .98 });
  const backing = piece(scene, new CylinderGeometry(face.radius + .048, face.radius + .048, .16, 56), back, x, y, z - .086);
  backing.rotation.x = Math.PI / 2;
  piece(scene, new CircleGeometry(face.radius, 56),
    new MeshStandardMaterial({ map: paintedTarget(), roughness: .94 }), x, y, z);
  for (const side of [-1, 1]) {
    woodBeam(scene, wood, [x + side * .39,1.66,z - .13], [x + side * .74,.03,z - .24], .145);
    woodBeam(scene, wood, [x + side * .44,1.35,z - .22], [x + side * .68,.02,z - 1.14], .105);
  }
  woodBeam(scene, wood, [x - .67,.68,z - .18], [x + .67,.68,z - .18], .125, .17);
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
  const dark = new MeshStandardMaterial({ color: '#806245', roughness: .58 });
  const tip = new MeshStandardMaterial({ color: '#555a56', metalness: .45, roughness: .38 });
  const vane = new MeshStandardMaterial({ color: '#a88d64', roughness: .94 });
  const body = piece(group, new CylinderGeometry(.012, .014, .68, 8), dark, 0, 0, .37, false);
  body.rotation.x = Math.PI / 2;
  const point = piece(group, new ConeGeometry(.022, .086, 8), tip, 0, 0, .043, false);
  point.rotation.x = -Math.PI / 2;
  for (let n = 0; n < 3; n++) {
    const fin = new Group();
    fin.rotation.z = n * 2 * Math.PI / 3;
    box(fin, vane, [.012, .033, .108], [0,.017,.65]).rotation.x = -.16;
    group.add(fin);
  }
  return group;
}

function equipBow(scene) {
  const bow = new Group();
  scene.add(bow);
  const hardwood = new MeshStandardMaterial({ color: '#835132', roughness: .47 });
  const trim = new MeshStandardMaterial({ color: '#c4955e', roughness: .55 });
  const cord = new MeshStandardMaterial({ color: '#d8c9a7', roughness: .92 });
  const glove = new MeshStandardMaterial({ color: '#382d23', roughness: .97 });
  const sleeve = new MeshStandardMaterial({ color: '#636552', roughness: .99 });
  const outline = [
    [-.54,.17], [-.47,.09], [-.33,-.025], [-.14,-.061],
    [0,-.035], [.14,-.061], [.33,-.025], [.47,.09], [.54,.17],
  ];
  const points = outline.map(([y,z]) => new Vector3(0,y,z));
  const limb = new CatmullRomCurve3(points);
  const tubes = new TubeGeometry(limb, 34, .027, 7, false);
  piece(bow, tubes, hardwood, 0, 0, 0, false);
  const inlay = new CatmullRomCurve3(points.map(p => p.clone().add(new Vector3(-.017,0,-.019))));
  piece(bow, new TubeGeometry(inlay, 32, .010, 5, false), trim, 0, 0, 0, false);
  piece(bow, new CylinderGeometry(.045,.043,.20,10), glove, 0, 0, -.025, false);
  for (let i = 0; i < 8; i++) {
    piece(bow, new CylinderGeometry(.048,.048,.010,10), hardwood, 0, -.083 + .023 * i, -.025, false);
  }
  for (const side of [-1,1]) piece(bow, new SphereGeometry(.033,8,7), trim, 0,side*.533,.161,false);
  const stringParts = [piece(bow, shaft, cord, 0,0,0,false), piece(bow, shaft, cord, 0,0,0,false)];
  const nocked = arrowModel();
  bow.add(nocked);
  const leftHand = piece(bow,new SphereGeometry(1,14,9),glove,-.02,-.076,.025,false);
  leftHand.scale.set(.092,.117,.082);
  const leftSleeve = piece(scene,shaft,sleeve,0,0,0,false);
  const rightSleeve = piece(scene,shaft,sleeve,0,0,0,false);
  const rightHand = piece(scene,new SphereGeometry(1,12,8),glove,0,0,0,false);
  rightHand.scale.set(.087,.093,.083);
  const lowerTip = points[0], upperTip = points.at(-1);
  const leftAnchor = new Vector3(-.64,.85,.47);
  const rightAnchor = new Vector3(.35,.82,.61);
  const gripPosition = new Vector3();
  const stringWorld = new Vector3();
  const drawPoint = new Vector3();
  return (angle, power, loaded) => {
    bow.position.set(shooter.x,bowHeight(angle),shooter.z);
    bow.rotation.set(angle * radians, -.026, -.055);
    drawPoint.set(0, 0, .17 + (loaded ? .12 + power * .38 : 0));
    orientTube(stringParts[0], lowerTip, drawPoint, .004);
    orientTube(stringParts[1], drawPoint, upperTip, .004);
    nocked.visible = loaded;
    nocked.position.set(.01,.002,drawPoint.z - .69);
    bow.updateMatrixWorld();
    gripPosition.copy(leftHand.position).applyMatrix4(bow.matrixWorld);
    orientTube(leftSleeve,leftAnchor,gripPosition,.093);
    rightSleeve.visible = rightHand.visible = loaded;
    if (loaded) {
      stringWorld.copy(drawPoint).applyMatrix4(bow.matrixWorld);
      rightHand.position.copy(stringWorld).add(new Vector3(.04,-.04,.035));
      orientTube(rightSleeve,rightAnchor,rightHand.position,.092);
    }
  };
}

export function createScene3d(canvas) {
  const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.6));
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  const scene = new Scene();
  const camera = new PerspectiveCamera(51, 1, .048, 112);
  camera.position.set(eye.x, eye.y, eye.z);
  camera.rotation.order = 'YXZ';
  const textures = textureSet(renderer);
  skyAndLight(scene);
  const waterTime = buildTerrain(scene, textures);
  const wood = new MeshStandardMaterial({
    color: '#bba386', map: textures.woodColor, normalMap: textures.woodNormal,
    normalScale: new Vector2(.45,.45), roughness: .92,
  });
  addFences(scene, wood);
  addTarget(scene, wood);
  const updateBow = equipBow(scene);
  renderer.shadowMap.needsUpdate = true;

  const pathGeo = new BufferGeometry().setAttribute('position',new Float32BufferAttribute(new Float32Array(51 * 3),3));
  const trail = new Line(pathGeo, new LineDashedMaterial({
    color: '#f5dc9a', dashSize: .11, gapSize: .11, transparent: true, opacity: .96,
  }));
  trail.frustumCulled = false;
  scene.add(trail);
  const predictionMarker = piece(scene,new SphereGeometry(.028,10,7),new MeshBasicMaterial({ color: '#ffe4a8' }),0,0,0,false);
  const arrow = arrowModel();
  scene.add(arrow);
  const impactMark = piece(scene, new CircleGeometry(.043,18),
    new MeshBasicMaterial({color:'#edba5d',transparent:true,opacity:.92}),0,0,0,false);
  const direction = new Vector3();
  const defaultAxis = new Vector3(0,0,-1);
  let previousPreview;
  let width = 0, height = 0;
  return function draw({ angle, power, loaded, preview, active, hit, now, cameraYaw }) {
    if (canvas.clientWidth !== width || canvas.clientHeight !== height) {
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      renderer.setSize(width, height, false);
      camera.aspect = width / Math.max(1, height);
      camera.updateProjectionMatrix();
    }
    camera.rotation.set(-.060,-cameraYaw * radians,0);
    waterTime.value = now / 1000;
    updateBow(angle, power, loaded);
    trail.visible = predictionMarker.visible = Boolean(preview);
    if (preview && preview !== previousPreview) {
      const positions = pathGeo.attributes.position;
      for (let i = 0; i <= 50; i++) {
        const p = preview.position(preview.end * i / 50);
        positions.setXYZ(i,p.x,p.y,p.z);
      }
      positions.needsUpdate = true;
      trail.computeLineDistances();
      const point = preview.impact;
      predictionMarker.position.set(point.x,point.y+.034,point.z + (preview.rings ? .05 : 0));
    }
    previousPreview = preview;
    arrow.visible = Boolean(active || hit);
    impactMark.visible = !active && Boolean(hit?.flight.rings);
    if (arrow.visible) {
      const flight = active?.flight ?? hit.flight;
      const t = active ? Math.min(flight.end, (now - active.started) / 1000) : flight.end;
      const p = flight.position(t), v = flight.direction(t);
      arrow.position.set(p.x,p.y,p.z + (impactMark.visible ? .013 : 0));
      arrow.quaternion.setFromUnitVectors(defaultAxis, direction.set(v.x,v.y,v.z).normalize());
      if (impactMark.visible) impactMark.position.set(p.x,p.y,p.z+.017);
    }
    renderer.render(scene,camera);
  };
}
