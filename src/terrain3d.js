import {
  BufferGeometry, Color, DodecahedronGeometry, DoubleSide,
  Float32BufferAttribute, InstancedMesh, LineBasicMaterial, LineSegments, Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, Points,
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

export function groundHeight(x, z, biome) {
  const verge = Math.min(1, Math.max(0, (Math.abs(x) - 2) / 7));
  if (biome.ground === 'sand') {
    const crest = Math.sin(z * .28 + x * .15);
    return verge * (0.21 + Math.max(0, crest) * .36) + .023 * Math.sin(z * 6.2 + x * 3.0);
  }
  if (biome.ground === 'snow') {
    return verge * (.08 + .11 * Math.sin(z * .48 + x * .63)) + .022 * Math.cos(x * 3.1 - z * 2.4);
  }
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

function field(parent, textures, biome, heightAt) {
  const wide = biome.ground === 'sand';
  const geometry = wide ? new PlaneGeometry(112, 105, 175, 173) : new PlaneGeometry(68, 82, 174, 186);
  geometry.rotateX(-Math.PI / 2);
  geometry.translate(0, 0, wide ? -37 : -30);
  const position = geometry.attributes.position;
  const uv = geometry.attributes.uv;
  const colors = new Float32Array(position.count * 3);
  const mud = new Color(biome.path);
  const grassDirt = new Color(biome.verge);
  const dark = new Color(biome.trough);
  const color = new Color();
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const z = position.getZ(i);
    const y = heightAt(x, z);
    position.setY(i, y);
    uv.setXY(i, x / biome.repeat, z / -biome.repeat);
    const verge = Math.min(1, Math.max(0, (Math.abs(x) - 2.1) / 3.2 + 0.11 * Math.sin(z * 0.9)));
    color.copy(mud).lerp(grassDirt, verge * 0.8).lerp(dark, Math.min(0.54, Math.max(0, -y * 4.5)));
    colors.set(color.toArray(), i * 3);
  }
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  piece(parent, geometry, new MeshStandardMaterial({
    map: textures.groundColor, normalMap: textures.groundNormal, roughnessMap: textures.groundRough,
    normalScale: new Vector2(.65, .65), roughness: biome.roughness, vertexColors: true,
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
  uniform float rain;
  varying vec3 point;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(112.14, 241.3))) * 43758.54); }
  void main() {
    vec3 view = normalize(cameraPosition - point);
    float r = sin(point.x * 25.0 + point.z * 16.0 - time * 2.2)
      + 0.55 * sin(point.x * -11.0 + point.z * 34.0 + time * 1.1);
    float fresnel = pow(1.0 - max(0.0, view.y), 2.35);
    vec3 mud = vec3(0.055, 0.038, 0.023);
    float cloud = 0.5 + 0.5 * sin(point.z * .69 - point.x * 1.3) * cos(point.z * .31 + point.x);
    vec3 sky = mix(vec3(.14, .17, .16), vec3(.29, .32, .29), cloud);
    vec3 shade = mix(mud, sky, fresnel * 0.88) + r * (0.004 + fresnel * 0.007);
    if (rain > 0.5) {
      vec2 scaled = point.xz * 6.6;
      vec2 cell = floor(scaled);
      vec2 center = vec2(.24 + hash(cell) * .52, .24 + hash(cell.yx + 9.0) * .52);
      float age = fract(time * 1.8 + hash(cell + 7.2));
      float dist = length(fract(scaled) - center);
      float ring = (1.0 - smoothstep(.014,.070,abs(dist - age * .48))) * (1.0 - age);
      shade += ring * .085;
    }
    gl_FragColor = vec4(shade, 1.0);
    #include <colorspace_fragment>
  }
`;

function pools(parent, rainy) {
  const material = new ShaderMaterial({
    uniforms: { time: { value: 0 }, rain: { value: Number(rainy) } }, vertexShader: waterVertex, fragmentShader: waterFragment,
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

function vegetation(parent, random, biome, heightAt) {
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
  const tuftCount = biome.ground === 'snow' ? 155 : biome.ground === 'sand' ? 240 : 475;
  const grass = new InstancedMesh(blade, new MeshStandardMaterial({
    roughness: 0.98, side: DoubleSide, vertexColors: true,
  }), tuftCount * 9);
  const dummy = new Object3D();
  const tint = biome.ground === 'sand' ? ['#9e7349','#b89b63','#938554']
    : biome.ground === 'snow' ? ['#89877a','#827a61','#6c756c']
    : ['#808148', '#807247', '#686e41', '#8c8951', '#726440'];
  const colors = tint.map(c => new Color(c));
  let instance = 0;
  for (let i = 0; i < tuftCount; i++) {
    const side = i % 2 ? 1 : -1;
    const x = side * (2.2 + Math.pow(random(), 1.75) * 14);
    const z = 4 - random() * 42;
    for (let b = 0; b < 9; b++) {
      const px = x + (random() - 0.5) * 0.36;
      const pz = z + (random() - 0.5) * 0.34;
      dummy.position.set(px, heightAt(px, pz), pz);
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
    color: biome.ground === 'sand' ? '#c09575' : '#9b9a87', roughness: 0.84, flatShading: true,
  }), 140);
  for (let i = 0; i < stone.count; i++) {
    const x = (i % 2 ? 1 : -1) * (1.9 + random() * 9);
    const z = 2 - random() * 31;
    const scale = 0.035 + random() ** 2 * 0.23;
    dummy.position.set(x, heightAt(x, z), z);
    dummy.rotation.set(random() * 3, random() * 6, random() * 4);
    dummy.scale.set(scale * 1.3, scale * 0.54, scale);
    dummy.updateMatrix();
    stone.setMatrixAt(i, dummy.matrix);
    stone.setColorAt(i, new Color().setScalar(0.56 + random() * 0.42));
  }
  stone.receiveShadow = true;
  parent.add(stone);
}

function treeLine(parent, random, map, biome, heightAt) {
  const count = biome.treeDensity;
  const trees = new InstancedMesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({
    map, alphaTest: .39, side: DoubleSide, toneMapped: false,
  }), count);
  const dummy = new Object3D();
  const tint = new Color();
  for (let i = 0; i < count; i++) {
    const side = i % 2 ? 1 : -1;
    const z = 3 - random() * 80;
    const x = side * ((biome.weather === 'rain' ? 4.35 : 6.2) + random() * 28) * (z > -6 ? 1.21 : 1);
    const height = 3.1 + random() ** .9 * 6.8;
    dummy.position.set(x, heightAt(x, z) + height * .5 - .12, z);
    dummy.rotation.set(0, Math.atan2(eye.x - x, eye.z - z), (random() - .5) * .12);
    dummy.scale.set(height * (.51 + random() * .23), height, 1);
    dummy.updateMatrix();
    trees.setMatrixAt(i, dummy.matrix);
    const light = biome.weather === 'rain' ? .51 : biome.weather === 'snow' ? .86 : .66;
    tint.setRGB(light + random() * .15, light + random() * .17, light + random() * .13);
    trees.setColorAt(i, tint);
  }
  parent.add(trees);
}

function rockyRidge(scene, biome, random) {
  const winter = biome.ground === 'snow';
  const ringCount = 9;
  const segmentCount = 28;
  const positions = [];
  const colors = [];
  const indices = [];
  const landscape = winter
    ? [[-30,-52,24,13],[-13,-73,24,17],[15,-74,24,21],[38,-55,25,19],[-43,-34,15,8],[50,-36,18,11]]
    : [[-22,-26,7.8,8],[-34,-41,13,12],[-10,-63,12,10],[7,-72,16,13],[31,-49,12,14],[43,-30,12,9],[15,-42,7,9],[28,-56,10,8]];
  const lower = new Color(winter ? '#8191a0' : '#aa6948');
  const upper = new Color(winter ? '#e5edf5' : '#cc8862');
  const tint = new Color();
  for (const [x, z, width, height] of landscape) {
    const start = positions.length / 3;
    const phase = random() * 6;
    for (let row = 0; row < ringCount; row++) {
      const level = row / (ringCount - 1);
      const taper = winter ? (1 - level) ** .89 : 1 - level * .48 - .23 * (1 - Math.exp(-level * 22));
      for (let column = 0; column <= segmentCount; column++) {
        const theta = column * 2 * Math.PI / segmentCount;
        const notch = .83 + .14 * Math.sin(theta * 4 + phase) + .07 * Math.cos(theta * 9 - level);
        const band = winter ? .035 : .065;
        const r = width * Math.max(.025, taper * notch + band * Math.sin(row * 2 + theta * 2));
        const y = height * level * (.92 + .11 * Math.sin(theta * 2 + phase)) - .40;
        positions.push(x + r * Math.cos(theta), y, z + r * .77 * Math.sin(theta));
        tint.copy(lower).lerp(upper, winter ? Math.max(0, Math.min(1, (level - .29) * 2.7 + .24 * Math.sin(theta * 7)))
          : .23 + level * .33 + .16 * Math.sin(row * 4));
        tint.multiplyScalar(.90 + .16 * random());
        colors.push(tint.r, tint.g, tint.b);
        if (row < ringCount - 1 && column < segmentCount) {
          const at = start + row * (segmentCount + 1) + column;
          const next = at + segmentCount + 1;
          indices.push(at, next, at + 1, next, next + 1, at + 1);
        }
      }
    }
    const top = positions.length / 3;
    positions.push(x, height * .94, z);
    colors.push(upper.r,upper.g,upper.b);
    for (let column = 0; column < segmentCount; column++) {
      const at = start + (ringCount - 1) * (segmentCount + 1) + column;
      indices.push(at, top, at + 1);
    }
  }
  const geometry = new BufferGeometry().setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  piece(scene, geometry, new MeshStandardMaterial({ vertexColors: true, roughness: .97, flatShading: true, side: DoubleSide }), 0, 0, 0, false);
}

function makeWeather(scene, type, random) {
  const rain = type === 'rain';
  const count = rain ? 445 : 155;
  const geometry = new BufferGeometry();
  const coords = new Float32BufferAttribute(new Float32Array(count * (rain ? 6 : 3)), 3);
  geometry.setAttribute('position', coords);
  const particles = Array.from({ length: count }, () => [
    (random() - .5) * (rain ? 21 : 24), 2.4 - random() * 31, random(),
  ]);
  let cloud;
  if (rain) {
    cloud = new LineSegments(geometry, new LineBasicMaterial({
      color:'#a8c5cf', transparent:true, opacity:.48, depthWrite:false,
    }));
  } else {
    cloud = new Points(geometry, new ShaderMaterial({
      transparent:true, depthWrite:false, uniforms:{ density:{value:1} },
      vertexShader:`
        uniform float density;
        varying float fade;
        void main() {
          vec4 pos = modelViewMatrix * vec4(position,1.);
          gl_Position = projectionMatrix * pos;
          gl_PointSize = clamp(20. / max(1.0, -pos.z), 1.3, 4.7) * density;
          fade = 1. - smoothstep(12.,30.,-pos.z);
        }
      `,
      fragmentShader:`
        varying float fade;
        void main() {
          float a = 1. - smoothstep(.14,.49,length(gl_PointCoord-vec2(.5)));
          gl_FragColor = vec4(.88,.95,.98,a * fade * .79);
        }
      `,
    }));
  }
  cloud.frustumCulled = false;
  scene.add(cloud);
  return (t, density) => {
    const visible = Math.round(count * density);
    const stride = rain ? 2 : 1;
    geometry.setDrawRange(0, visible * stride);
    for (let index = 0; index < visible; index++) {
      const [px, pz, seed] = particles[index];
      const fraction = seed - t * (rain ? 1.55 + seed * .5 : .13 + seed * .10);
      const y = (fraction - Math.floor(fraction)) * 5.7;
      const x = px + (rain ? y * -.18 : Math.sin(t * .7 + pz) * .38);
      coords.setXYZ(index * stride, x, y, pz);
      if (rain) coords.setXYZ(index * stride + 1, x + .043, y - .24 - seed * .08, pz + .025);
    }
    coords.needsUpdate = true;
  };
}

export function buildTerrain(scene, textures, biome, heightAt) {
  const random = seededRandom(61482);
  field(scene, textures, biome, heightAt);
  vegetation(scene, random, biome, heightAt);
  if (biome.treeDensity) treeLine(scene, random, textures.fir, biome, heightAt);
  if (biome.ground !== 'mud') rockyRidge(scene, biome, random);
  const water = biome.ground === 'mud' ? pools(scene, biome.weather === 'rain') : null;
  const weather = biome.weather ? makeWeather(scene, biome.weather, random) : null;
  return (now, density) => {
    if (water) water.value = now / 1000;
    weather?.(now / 1000, density);
  };
}
