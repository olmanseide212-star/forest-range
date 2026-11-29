import {
  BufferGeometry, Color, DodecahedronGeometry, DoubleSide,
  Float32BufferAttribute, InstancedMesh, Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D,
  PlaneGeometry, ShaderMaterial, Vector2, Vector3,
} from 'three';
import { eye } from './physics3d.js';

export function seededRandom(seed) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

const poolLayouts = [
  [-1.25, -3.2, 0.68, 1.88],
  [1.45, -5.7, 0.75, 2.30],
  [-1.62, -9.4, 0.52, 1.22],
  [0.65, -16.1, 0.60, 2.08],
  [3.5, -12.3, 0.63, 1.3],
];

export function groundHeight(x, z) {
  const verge = Math.min(1, Math.max(0, (Math.abs(x) - 2) / 7));
  const rutCenter = 1.35 + Math.sin(z * 0.31) * 0.17;
  const rut = Math.exp(-Math.pow((Math.abs(x) - rutCenter) * 3.0, 2)) * 0.06;
  let y = 0.022 * Math.sin(x * 6.3 + z * 2.5) * Math.cos(z * 3.2)
    + 0.02 * Math.sin(z * 1.4 - x * 3.6) - rut;
  y += verge * (0.075 + 0.095 * Math.sin(x * 0.52 + z * 0.21));
  for (const [cx, cz, sx, sz] of poolLayouts) {
    const q = ((x - cx) / sx) ** 2 + ((z - cz) / sz) ** 2;
    y -= 0.13 * Math.exp(-q * 1.25);
  }
  return y;
}

export function piece(parent, geometry, material, x, y, z, shadow = true) {
  const mesh = new Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = shadow;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

export function beam(parent, material, geometry, a, b, shadow = true) {
  const origin = new Vector3(...a);
  const tip = new Vector3(...b);
  const offset = tip.sub(origin);
  const mesh = piece(parent, geometry, material, 0, 0, 0, shadow);
  mesh.position.copy(origin).addScaledVector(offset, 0.5);
  mesh.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), offset.clone().normalize());
  mesh.scale.y = offset.length();
  return mesh;
}

function field(parent, textures) {
  const geometry = new PlaneGeometry(62, 69, 176, 196);
  geometry.rotateX(-Math.PI / 2);
  geometry.translate(0, 0, -24);
  const position = geometry.attributes.position;
  const uv = geometry.attributes.uv;
  const colors = new Float32Array(position.count * 3);
  const mud = new Color('#b39a7e');
  const grassDirt = new Color('#75784a');
  const dark = new Color('#77614f');
  const color = new Color();
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const z = position.getZ(i);
    const y = groundHeight(x, z);
    position.setY(i, y);
    uv.setXY(i, x / 2.3, z / -2.3);
    const verge = Math.min(1, Math.max(0, (Math.abs(x) - 2.1) / 3.2 + 0.11 * Math.sin(z * 0.9)));
    color.copy(mud).lerp(grassDirt, verge * 0.8).lerp(dark, Math.min(0.54, Math.max(0, -y * 4.5)));
    colors.set(color.toArray(), i * 3);
  }
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  piece(parent, geometry, new MeshStandardMaterial({
    map: textures.mudColor, normalMap: textures.mudNormal, roughnessMap: textures.mudRough,
    normalScale: new Vector2(0.65, 0.65), roughness: 0.91, vertexColors: true,
  }), 0, 0, 0, false);
}

const waterVertex = `
  varying vec3 point;
  void main() {
    point = (modelMatrix * vec4(position, 1.0)).xyz;
    gl_Position = projectionMatrix * viewMatrix * vec4(point, 1.0);
  }
`;
const waterFragment = `
  uniform float time;
  varying vec3 point;
  void main() {
    vec3 view = normalize(cameraPosition - point);
    float r = sin(point.x * 25.0 + point.z * 16.0 - time * 2.2)
      + 0.55 * sin(point.x * -11.0 + point.z * 34.0 + time * 1.1);
    float fresnel = pow(1.0 - max(0.0, view.y), 2.35);
    vec3 mud = vec3(0.055, 0.038, 0.023);
    float cloud = 0.5 + 0.5 * sin(point.z * .69 - point.x * 1.3) * cos(point.z * .31 + point.x);
    vec3 sky = mix(vec3(.14, .17, .16), vec3(.29, .32, .29), cloud);
    vec3 shade = mix(mud, sky, fresnel * 0.88) + r * (0.004 + fresnel * 0.007);
    gl_FragColor = vec4(shade, 1.0);
    #include <colorspace_fragment>
  }
`;

function pools(parent) {
  const material = new ShaderMaterial({
    uniforms: { time: { value: 0 } }, vertexShader: waterVertex, fragmentShader: waterFragment,
    side: DoubleSide,
  });
  for (const [x, z, sx, sz] of poolLayouts) {
    const vertices = [];
    const divisions = 42;
    for (let i = 0; i < divisions; i++) {
      vertices.push(0, 0, 0);
      for (const phase of [i, i + 1]) {
        const theta = phase * Math.PI * 2 / divisions;
        const edge = 1 + Math.sin(theta * 5 + x) * 0.12 + Math.cos(theta * 9) * 0.045;
        vertices.push(Math.cos(theta) * sx * edge, 0, Math.sin(theta) * sz * edge);
      }
    }
    const geometry = new BufferGeometry().setAttribute('position', new Float32BufferAttribute(vertices, 3));
    piece(parent, geometry, material, x, -0.064, z, false);
  }
  return material.uniforms.time;
}

function vegetation(parent, random) {
  const blade = new BufferGeometry();
  blade.setAttribute('position', new Float32BufferAttribute([
    -0.029, 0, 0, 0.026, 0, 0, -0.014, 0.17, 0.02,
    0.026, 0, 0, 0.019, 0.17, 0.025, -0.014, 0.17, 0.02,
    -0.014, 0.17, 0.02, 0.019, 0.17, 0.025, 0.039, 0.34, 0.055,
  ], 3));
  blade.setAttribute('color', new Float32BufferAttribute([
    .46,.39,.22, .46,.39,.22, .77,.74,.43,
    .46,.39,.22, .77,.74,.43, .77,.74,.43,
    .77,.74,.43, .77,.74,.43, 1,.94,.64,
  ], 3));
  blade.computeVertexNormals();
  const tuftCount = 475;
  const grass = new InstancedMesh(blade, new MeshStandardMaterial({
    roughness: 0.98, side: DoubleSide, vertexColors: true,
  }), tuftCount * 9);
  const dummy = new Object3D();
  const colors = ['#808148', '#807247', '#686e41', '#8c8951', '#726440'].map(c => new Color(c));
  let instance = 0;
  for (let i = 0; i < tuftCount; i++) {
    const side = i % 2 ? 1 : -1;
    const x = side * (2.2 + Math.pow(random(), 1.75) * 14);
    const z = 4 - random() * 42;
    for (let b = 0; b < 9; b++) {
      const px = x + (random() - 0.5) * 0.36;
      const pz = z + (random() - 0.5) * 0.34;
      dummy.position.set(px, groundHeight(px, pz), pz);
      dummy.rotation.set(0.1, random() * Math.PI * 2, (random() - 0.5) * .5);
      dummy.scale.set(.72 + random() * 1.15, .55 + random() * .92, 1);
      dummy.updateMatrix();
      grass.setMatrixAt(instance, dummy.matrix);
      grass.setColorAt(instance++, colors[Math.floor(random() * colors.length)]);
    }
  }
  grass.receiveShadow = true;
  parent.add(grass);

  const stone = new InstancedMesh(new DodecahedronGeometry(1, 0), new MeshStandardMaterial({
    color: '#9b9a87', roughness: 0.84, flatShading: true,
  }), 140);
  for (let i = 0; i < stone.count; i++) {
    const x = (i % 2 ? 1 : -1) * (1.9 + random() * 9);
    const z = 2 - random() * 31;
    const scale = 0.035 + random() ** 2 * 0.23;
    dummy.position.set(x, groundHeight(x, z), z);
    dummy.rotation.set(random() * 3, random() * 6, random() * 4);
    dummy.scale.set(scale * 1.3, scale * 0.54, scale);
    dummy.updateMatrix();
    stone.setMatrixAt(i, dummy.matrix);
    stone.setColorAt(i, new Color().setScalar(0.56 + random() * 0.42));
  }
  stone.receiveShadow = true;
  parent.add(stone);
}

function treeLine(parent, random, map) {
  const count = 263;
  const trees = new InstancedMesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({
    map, alphaTest: .39, side: DoubleSide, toneMapped: false,
  }), count);
  const dummy = new Object3D();
  const tint = new Color();
  for (let i = 0; i < count; i++) {
    const side = i % 2 ? 1 : -1;
    const z = 3 - random() * 80;
    const x = side * (5.5 + random() * 28) * (z > -6 ? 1.21 : 1);
    const height = 3.1 + random() ** .9 * 6.8;
    dummy.position.set(x, groundHeight(x, z) + height * .5 - .12, z);
    dummy.rotation.set(0, Math.atan2(eye.x - x, eye.z - z), (random() - .5) * .12);
    dummy.scale.set(height * (.51 + random() * .23), height, 1);
    dummy.updateMatrix();
    trees.setMatrixAt(i, dummy.matrix);
    tint.setRGB(.61 + random() * .15, .67 + random() * .17, .63 + random() * .13);
    trees.setColorAt(i, tint);
  }
  parent.add(trees);
}

export function buildTerrain(scene, textures) {
  const random = seededRandom(61482);
  field(scene, textures);
  vegetation(scene, random);
  treeLine(scene, random, textures.fir);
  return pools(scene);
}
