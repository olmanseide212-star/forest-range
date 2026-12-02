import {
  AdditiveBlending, BufferGeometry, Color, CylinderGeometry, DodecahedronGeometry, DoubleSide,
  Float32BufferAttribute, InstancedMesh, LineBasicMaterial, LineSegments, Mesh,
  MeshDepthMaterial, MeshStandardMaterial, Object3D, Points, PlaneGeometry,
  RGBADepthPacking, ShaderMaterial, Vector2, Vector3,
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
  if (biome.ground === 'grassland') {
    const r = Math.hypot(x, z - eye.z);
    const flat = Math.min(1, Math.max(0, (r - 3.6) / 7.5));
    const rolls = 0.34 * Math.sin(x * 0.082 + 0.45) * Math.cos(z * 0.072)
      + 0.20 * Math.sin(x * 0.15 - z * 0.12)
      + 0.035 * Math.cos(x * 0.52 + z * 0.46);
    const rim = Math.min(1, Math.max(0, (r - 35) / 26));
    const rear = Math.min(1, Math.max(0, (-39 - z) / 26));
    const hills = (rim ** 1.45) * (2.5 + 1.0 * Math.sin(x * 0.11 + z * 0.10))
      + (rear ** 1.35) * (2.1 + 0.75 * Math.cos(x * 0.11));
    return flat * rolls + hills;
  }

  const verge = Math.min(1, Math.max(0, (Math.abs(x) - 2) / 7));
  const bank = Math.min(1, Math.max(0, (Math.abs(x) - 3.8) / 13));
  const rearBank = Math.min(1, Math.max(0, (-17.5 - z) / 22));

  if (biome.ground === 'sand') {
    const crest = Math.sin(z * 0.28 + x * 0.15);
    const canyon = (bank ** 1.4) * (1.75 + 0.85 * Math.sin(z * 0.16 + x * 0.12))
      + (rearBank ** 1.35) * (2.4 + 0.9 * Math.cos(x * 0.14 - z * 0.09));
    return verge * (0.21 + Math.max(0, crest) * 0.36)
      + canyon
      + 0.023 * Math.sin(z * 6.2 + x * 3.0);
  }

  if (biome.ground === 'snow') {
    const ridge = (bank ** 1.45) * (1.35 + 0.65 * Math.sin(z * 0.18 + x * 0.21))
      + (rearBank ** 1.4) * (1.8 + 0.7 * Math.cos(x * 0.17 - z * 0.13));
    return verge * (0.08 + 0.11 * Math.sin(z * 0.48 + x * 0.63))
      + ridge
      + 0.022 * Math.cos(x * 3.1 - z * 2.4);
  }

  const rutCenter = 1.35 + Math.sin(z * 0.31) * 0.17;
  const rut = Math.exp(-Math.pow((Math.abs(x) - rutCenter) * 3.0, 2)) * 0.06;
  let y = 0.022 * Math.sin(x * 6.3 + z * 2.5) * Math.cos(z * 3.2)
    + 0.02 * Math.sin(z * 1.4 - x * 3.6) - rut;
  y += verge * (0.075 + 0.095 * Math.sin(x * 0.52 + z * 0.21));
  y += (bank ** 1.45) * (1.45 + 0.72 * Math.sin(z * 0.19 + x * 0.24));
  y += (rearBank ** 1.4) * (1.85 + 0.65 * Math.cos(x * 0.16 - z * 0.12));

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
  const grassland = biome.ground === 'grassland';
  const wide = biome.ground === 'sand' || grassland;
  const geometry = grassland
    ? new PlaneGeometry(126, 114, 180, 176)
    : wide ? new PlaneGeometry(116, 110, 180, 178) : new PlaneGeometry(74, 86, 180, 192);
  geometry.rotateX(-Math.PI / 2);
  geometry.translate(0, 0, grassland ? -40 : wide ? -38 : -32);

  const position = geometry.attributes.position;
  const uv = geometry.attributes.uv;
  const surface = new Float32Array(position.count * 2);
  const terrainCfg = biome.terrain;

  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const z = position.getZ(i);
    const y = heightAt(x, z);
    position.setY(i, y);
    uv.setXY(i, x / terrainCfg.pathRepeat, z / -terrainCfg.pathRepeat);

    if (grassland) {
      const trailA = Math.exp(-Math.pow((z + 18.5 + Math.sin(x * 0.15) * 4.4) * 0.42, 2));
      const trailB = Math.exp(-Math.pow((z + 28.5 - Math.cos(x * 0.12) * 3.8) * 0.36, 2));
      const standPad = Math.exp(-Math.pow(Math.hypot(x, z - eye.z) / 2.6, 2));
      const grassCover = Math.min(1, Math.max(0.18, 0.96 - trailA * 0.46 - trailB * 0.34 - standPad * 0.65));
      surface[i * 2] = grassCover;
      surface[i * 2 + 1] = 0;
    } else {
      const verge = Math.min(1, Math.max(0, (Math.abs(x) - 2.05) / 2.9 + 0.12 * Math.sin(z * 0.9)));
      const trough = Math.min(0.65, Math.max(0, -y * 4.5));
      surface[i * 2] = verge;
      surface[i * 2 + 1] = trough;
    }
  }

  geometry.setAttribute('aSurface', new Float32BufferAttribute(surface, 2));
  geometry.computeVertexNormals();

  const material = new MeshStandardMaterial({
    map: textures.pathColor,
    normalMap: textures.pathNormal,
    roughnessMap: textures.pathRough,
    normalScale: new Vector2(0.85, 0.85),
    roughness: terrainCfg.roughness,
  });

  material.onBeforeCompile = shader => {
    shader.uniforms.uGrassMap = { value: textures.grassColor };
    shader.uniforms.uGrassNormal = { value: textures.grassNormal };
    shader.uniforms.uGrassRough = { value: textures.grassRough };
    shader.uniforms.uRockMap = { value: textures.rockColor };
    shader.uniforms.uRockNormal = { value: textures.rockNormal };
    shader.uniforms.uRockRough = { value: textures.rockRough };
    shader.uniforms.uPathTint = { value: new Color(terrainCfg.pathTint) };
    shader.uniforms.uGrassTint = { value: new Color(terrainCfg.grassTint) };
    shader.uniforms.uRockTint = { value: new Color(terrainCfg.rockTint) };
    shader.uniforms.uTroughTint = { value: new Color(terrainCfg.troughTint) };
    shader.uniforms.uPathRepeat = { value: terrainCfg.pathRepeat };
    shader.uniforms.uGrassRepeat = { value: terrainCfg.grassRepeat };
    shader.uniforms.uRockRepeat = { value: terrainCfg.rockRepeat };
    shader.uniforms.uRockSlopeStart = { value: terrainCfg.rockSlopeStart };
    shader.uniforms.uRockSlopeEnd = { value: terrainCfg.rockSlopeEnd };
    shader.uniforms.uGrassStrength = { value: terrainCfg.grassStrength };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute vec2 aSurface;
        varying vec2 vSurface;
        varying vec3 vTerrainWorldPos;
        varying vec3 vTerrainWorldNormal;`,
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vSurface = aSurface;
        vec4 terrainWp = modelMatrix * vec4( transformed, 1.0 );
        vTerrainWorldPos = terrainWp.xyz;
        vTerrainWorldNormal = normalize( mat3( modelMatrix ) * objectNormal );`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform sampler2D uGrassMap;
        uniform sampler2D uGrassNormal;
        uniform sampler2D uGrassRough;
        uniform sampler2D uRockMap;
        uniform sampler2D uRockNormal;
        uniform sampler2D uRockRough;
        uniform vec3 uPathTint;
        uniform vec3 uGrassTint;
        uniform vec3 uRockTint;
        uniform vec3 uTroughTint;
        uniform float uPathRepeat;
        uniform float uGrassRepeat;
        uniform float uRockRepeat;
        uniform float uRockSlopeStart;
        uniform float uRockSlopeEnd;
        uniform float uGrassStrength;
        varying vec2 vSurface;
        varying vec3 vTerrainWorldPos;
        varying vec3 vTerrainWorldNormal;

        float terrainHash( vec2 p ) {
          return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 );
        }
        float terrainNoise( vec2 p ) {
          vec2 i = floor( p );
          vec2 f = fract( p );
          f = f * f * ( 3.0 - 2.0 * f );
          return mix(
            mix( terrainHash( i ), terrainHash( i + vec2( 1.0, 0.0 ) ), f.x ),
            mix( terrainHash( i + vec2( 0.0, 1.0 ) ), terrainHash( i + vec2( 1.0, 1.0 ) ), f.x ),
            f.y
          );
        }`,
      )
      .replace(
        '#include <map_fragment>',
        `vec2 pathUv = vec2( vTerrainWorldPos.x / uPathRepeat, vTerrainWorldPos.z / -uPathRepeat );
        vec2 grassUv = vec2( vTerrainWorldPos.x / uGrassRepeat, vTerrainWorldPos.z / -uGrassRepeat );
        vec2 rockUv = vec2( vTerrainWorldPos.x / uRockRepeat, vTerrainWorldPos.z / -uRockRepeat );

        float blendNoise = terrainNoise( vTerrainWorldPos.xz * 0.55 ) * 0.24
          + terrainNoise( vTerrainWorldPos.xz * 1.75 ) * 0.11 - 0.175;
        float grassWeight = clamp( ( vSurface.x + blendNoise * 0.75 ) * uGrassStrength, 0.0, 1.0 );
        float slope = 1.0 - clamp( normalize( vTerrainWorldNormal ).y, 0.0, 1.0 );
        float rockWeight = smoothstep( uRockSlopeStart, uRockSlopeEnd, slope + blendNoise * 0.35 );

        vec3 pathCol = texture2D( map, pathUv ).rgb * uPathTint;
        pathCol = mix( pathCol, pathCol * uTroughTint, clamp( vSurface.y, 0.0, 0.65 ) );
        vec3 grassCol = texture2D( uGrassMap, grassUv ).rgb * uGrassTint;
        vec3 rockCol = texture2D( uRockMap, rockUv ).rgb * uRockTint;

        diffuseColor.rgb *= mix( mix( pathCol, grassCol, grassWeight ), rockCol, rockWeight );`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `float rPath = texture2D( roughnessMap, pathUv ).g;
        float rGrass = texture2D( uGrassRough, grassUv ).g;
        float rRock = texture2D( uRockRough, rockUv ).g;
        float roughnessFactor = roughness * mix( mix( rPath, rGrass, grassWeight ), rRock, rockWeight );`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `vec3 nPath = texture2D( normalMap, pathUv ).xyz * 2.0 - 1.0;
        vec3 nGrass = texture2D( uGrassNormal, grassUv ).xyz * 2.0 - 1.0;
        vec3 nRock = texture2D( uRockNormal, rockUv ).xyz * 2.0 - 1.0;
        vec3 mapN = normalize( mix( mix( nPath, nGrass, grassWeight ), nRock, rockWeight ) );
        mapN.xy *= normalScale;
        normal = normalize( tbn * mapN );`,
      );
  };
  material.customProgramCacheKey = () => 'terrain-slope-pbr-v1';

  piece(parent, geometry, material, 0, 0, 0, false);
}

const waterVertex = `
  attribute float aEdge;
  varying vec3 point;
  varying float vEdge;
  void main() {
    vEdge = aEdge;
    point = (modelMatrix * vec4(position, 1.0)).xyz;
    gl_Position = projectionMatrix * viewMatrix * vec4(point, 1.0);
  }
`;

const waterFragment = `
  uniform float time;
  uniform float rain;
  uniform vec3 uSkyHorizon;
  uniform vec3 uSkyZenith;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform float uSpecStrength;
  varying vec3 point;
  varying float vEdge;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(112.14, 241.3))) * 43758.54); }
  void main() {
    vec3 view = normalize(cameraPosition - point);
    float r = sin(point.x * 22.0 + point.z * 14.0 - time * 2.0)
      + 0.55 * sin(point.x * -11.0 + point.z * 28.0 + time * 1.1);
    vec3 n = normalize(vec3(r * 0.009, 1.0, r * -0.008));
    float fresnel = pow(1.0 - max(0.0, dot(view, n)), 3.0);
    vec3 mud = vec3(0.018, 0.012, 0.008);
    float cloud = 0.5 + 0.5 * sin(point.z * 0.69 - point.x * 1.3) * cos(point.z * 0.31 + point.x);
    vec3 sky = mix(uSkyZenith * 0.34, uSkyHorizon * 0.42, 0.28 + 0.45 * cloud);
    vec3 halfVec = normalize(uSunDir + view);
    float spec = pow(max(0.0, dot(n, halfVec)), 140.0) * (1.0 - rain * 0.72) * uSpecStrength;
    vec3 shade = mix(mud, sky, fresnel * 0.78) + uSunColor * spec * 0.45 + r * (0.0007 + fresnel * 0.0012);
    if (rain > 0.5) {
      vec2 scaled = point.xz * 6.6;
      vec2 cell = floor(scaled);
      vec2 center = vec2(0.24 + hash(cell) * 0.52, 0.24 + hash(cell.yx + 9.0) * 0.52);
      float age = fract(time * 1.8 + hash(cell + 7.2));
      float dist = length(fract(scaled) - center);
      float ring = (1.0 - smoothstep(0.014, 0.070, abs(dist - age * 0.48))) * (1.0 - age);
      shade += ring * 0.06;
    }
    float alpha = smoothstep(0.02, 0.28, vEdge);
    gl_FragColor = vec4(shade, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

function pools(parent, biome, sunDir) {
  const water = biome.water ?? { skyHorizon: '#d6a978', skyZenith: '#4e6070', sunColor: '#ffcb86' };
  const rainy = biome.weather === 'rain';
  const material = new ShaderMaterial({
    uniforms: {
      time: { value: 0 },
      rain: { value: Number(rainy) },
      uSkyHorizon: { value: new Color(water.skyHorizon) },
      uSkyZenith: { value: new Color(water.skyZenith) },
      uSunDir: { value: sunDir.clone() },
      uSunColor: { value: new Color(water.sunColor) },
      uSpecStrength: { value: water.specStrength ?? 1.0 },
    },
    vertexShader: waterVertex,
    fragmentShader: waterFragment,
    side: DoubleSide,
    transparent: true,
    depthWrite: false,
  });
  for (const [x, z, sx, sz] of poolLayouts) {
    const vertices = [];
    const edges = [];
    const divisions = 42;
    for (let i = 0; i < divisions; i++) {
      vertices.push(0, 0, 0);
      edges.push(1.0);
      for (const phase of [i, i + 1]) {
        const theta = phase * Math.PI * 2 / divisions;
        const edge = 1 + Math.sin(theta * 5 + x) * 0.12 + Math.cos(theta * 9) * 0.045;
        vertices.push(Math.cos(theta) * sx * edge, 0, Math.sin(theta) * sz * edge);
        edges.push(0.0);
      }
    }
    const geometry = new BufferGeometry()
      .setAttribute('position', new Float32BufferAttribute(vertices, 3))
      .setAttribute('aEdge', new Float32BufferAttribute(edges, 1));
    piece(parent, geometry, material, x, -0.064, z, false);
  }
  return {
    time: material.uniforms.time,
    setLight(waterCfg, nextSunDir) {
      material.uniforms.uSkyHorizon.value.set(waterCfg.skyHorizon);
      material.uniforms.uSkyZenith.value.set(waterCfg.skyZenith);
      material.uniforms.uSunColor.value.set(waterCfg.sunColor);
      material.uniforms.uSunDir.value.copy(nextSunDir);
      material.uniforms.uSpecStrength.value = waterCfg.specStrength ?? 1.0;
    },
  };
}

function buildGrassTuftGeometry() {
  const positions = [];
  const colors = [];
  const bladeCount = 5;

  for (let b = 0; b < bladeCount; b++) {
    const angle = (b / bladeCount) * Math.PI * 2 + (b % 2) * 0.35;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const ox = cos * 0.045;
    const oz = sin * 0.045;
    const lean = 0.075 + (b % 3) * 0.028;
    const h = 0.28 + (b % 3) * 0.055;
    const w0 = 0.024;
    const w1 = 0.015;

    const px = -sin;
    const pz = cos;

    const x0L = ox - px * w0;
    const z0L = oz - pz * w0;
    const x0R = ox + px * w0;
    const z0R = oz + pz * w0;

    const midX = ox + cos * lean * 0.42;
    const midZ = oz + sin * lean * 0.42;
    const x1L = midX - px * w1;
    const z1L = midZ - pz * w1;
    const x1R = midX + px * w1;
    const z1R = midZ + pz * w1;

    const tipX = ox + cos * lean;
    const tipZ = oz + sin * lean;

    // Lower quad (2 triangles) + upper tip triangle
    positions.push(
      x0L, 0, z0L, x0R, 0, z0R, x1L, h * 0.55, z1L,
      x0R, 0, z0R, x1R, h * 0.55, z1R, x1L, h * 0.55, z1L,
      x1L, h * 0.55, z1L, x1R, h * 0.55, z1R, tipX, h, tipZ,
    );

    colors.push(
      0.34, 0.30, 0.18, 0.34, 0.30, 0.18, 0.72, 0.68, 0.42,
      0.34, 0.30, 0.18, 0.72, 0.68, 0.42, 0.72, 0.68, 0.42,
      0.72, 0.68, 0.42, 0.72, 0.68, 0.42, 1.0, 0.94, 0.68,
    );
  }

  const tuft = new BufferGeometry();
  tuft.setAttribute('position', new Float32BufferAttribute(positions, 3));
  tuft.setAttribute('color', new Float32BufferAttribute(colors, 3));
  tuft.computeVertexNormals();
  return tuft;
}

function vegetation(parent, random, textures, biome, heightAt) {
  const tuftGeometry = buildGrassTuftGeometry();
  const windTime = { value: 0 };
  const grassMaterial = new MeshStandardMaterial({
    roughness: 0.92,
    side: DoubleSide,
    vertexColors: true,
  });

  grassMaterial.onBeforeCompile = shader => {
    shader.uniforms.uTime = windTime;
    shader.uniforms.uWindStrength = { value: biome.grass.windStrength };
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;
        uniform float uWindStrength;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec2 grassWorldXZ = instanceMatrix[3].xz;
          float grassBend = pow( clamp( position.y / 0.36, 0.0, 1.0 ), 1.5 );
          float grassPhase = grassWorldXZ.x * 0.72 + grassWorldXZ.y * 0.58;
          float grassSway = sin( uTime * 1.65 + grassPhase ) + 0.42 * sin( uTime * 3.1 + grassPhase * 1.9 );
          transformed.x += grassBend * uWindStrength * grassSway;
          transformed.z += grassBend * uWindStrength * 0.55 * cos( uTime * 1.35 + grassPhase * 1.3 );
        #endif`,
      );
  };
  grassMaterial.customProgramCacheKey = () => 'sway-grass-v1';

  const tuftCount = biome.grass.tufts;
  const grass = new InstancedMesh(tuftGeometry, grassMaterial, tuftCount);
  const dummy = new Object3D();
  const colors = biome.grass.colors.map(c => new Color(c));
  const tint = new Color();

  const grassland = biome.ground === 'grassland';
  for (let i = 0; i < tuftCount; i++) {
    let x;
    let z;
    if (grassland) {
      const theta = (random() - 0.5) * Math.PI * 0.92;
      const dist = 3.2 + Math.pow(random(), 0.72) * 38;
      x = Math.sin(theta) * dist;
      z = eye.z - Math.cos(theta) * dist;
    } else {
      const side = i % 2 ? 1 : -1;
      x = side * (2.15 + Math.pow(random(), 1.65) * 14.5);
      z = 4 - random() * 44;
    }
    dummy.position.set(x, heightAt(x, z) - 0.015, z);
    dummy.rotation.set((random() - 0.5) * 0.14, random() * Math.PI * 2, (random() - 0.5) * 0.18);
    const scaleXZ = (grassland ? 0.95 : 0.8) + random() * 0.95;
    const scaleY = (grassland ? 0.76 : 0.68) + random() * 0.92;
    dummy.scale.set(scaleXZ, scaleY, scaleXZ);
    dummy.updateMatrix();
    grass.setMatrixAt(i, dummy.matrix);
    tint.copy(colors[Math.floor(random() * colors.length)]).multiplyScalar(0.85 + random() * 0.3);
    grass.setColorAt(i, tint);
  }
  grass.receiveShadow = true;
  parent.add(grass);

  const stoneMat = new MeshStandardMaterial({
    color: biome.ground === 'sand' ? '#cc9e7c' : '#aaa99e',
    map: textures.rockColor,
    normalMap: textures.rockNormal,
    roughnessMap: textures.rockRough,
    normalScale: new Vector2(0.85, 0.85),
    roughness: biome.weather === 'rain' ? 0.55 : 0.88,
  });
  const stoneCount = grassland ? 95 : 140;
  const stone = new InstancedMesh(new DodecahedronGeometry(1, 1), stoneMat, stoneCount);
  for (let i = 0; i < stone.count; i++) {
    let x;
    let z;
    if (grassland) {
      const theta = (random() - 0.5) * Math.PI * 0.96;
      const dist = 9 + random() * 34;
      x = Math.sin(theta) * dist;
      z = eye.z - Math.cos(theta) * dist;
    } else {
      x = (i % 2 ? 1 : -1) * (1.95 + random() * 10);
      z = 2 - random() * 32;
    }
    const scale = 0.045 + random() ** 2 * 0.28;
    dummy.position.set(x, heightAt(x, z) + scale * 0.12, z);
    dummy.rotation.set(random() * 3, random() * 6, random() * 4);
    dummy.scale.set(scale * 1.35, scale * 0.58, scale);
    dummy.updateMatrix();
    stone.setMatrixAt(i, dummy.matrix);
    stone.setColorAt(i, new Color().setScalar(0.62 + random() * 0.36));
  }
  stone.castShadow = true;
  stone.receiveShadow = true;
  parent.add(stone);

  return windTime;
}

function buildCrossedCardGeometry() {
  // Two crossed vertical quads (0° and 90° around Y) in a single BufferGeometry
  const positions = new Float32Array([
    -0.5, -0.5, 0,  0.5, -0.5, 0,  0.5,  0.5, 0, -0.5,  0.5, 0,
     0, -0.5,  0.5, 0, -0.5, -0.5, 0,  0.5, -0.5, 0,  0.5,  0.5,
  ]);
  const normals = new Float32Array([
    0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1,
    1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0,
  ]);
  const uvs = new Float32Array([
    0, 0, 1, 0, 1, 1, 0, 1,
    0, 0, 1, 0, 1, 1, 0, 1,
  ]);
  const indices = [0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7];
  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

function treeLine(parent, random, textures, biome, heightAt) {
  const count = biome.treeDensity;
  const trunkGeo = new CylinderGeometry(0.065, 0.22, 1, 7);
  trunkGeo.translate(0, 0.5, 0);
  const trunkMat = new MeshStandardMaterial({
    color: biome.weather === 'rain' ? '#95897a' : '#c2b3a0',
    map: textures.barkColor,
    normalMap: textures.barkNormal,
    roughnessMap: textures.barkRough,
    normalScale: new Vector2(0.9, 0.9),
    roughness: biome.weather === 'rain' ? 0.65 : 0.92,
  });
  const trunks = new InstancedMesh(trunkGeo, trunkMat, count);
  trunks.castShadow = true;
  trunks.receiveShadow = true;

  const foliageGeo = buildCrossedCardGeometry();
  const foliageMat = new MeshStandardMaterial({
    map: textures.fir,
    alphaTest: 0.42,
    side: DoubleSide,
    roughness: 0.90,
    metalness: 0.0,
  });
  const foliage = new InstancedMesh(foliageGeo, foliageMat, count);
  foliage.castShadow = true;
  foliage.receiveShadow = true;
  foliage.customDepthMaterial = new MeshDepthMaterial({
    depthPacking: RGBADepthPacking,
    map: textures.fir,
    alphaTest: 0.42,
  });

  const dummy = new Object3D();
  const tint = new Color();
  const grassland = biome.ground === 'grassland';
  for (let i = 0; i < count; i++) {
    let x;
    let z;
    if (grassland) {
      if (i < count * 0.72) {
        // Far perimeter treeline framing the open hunting meadow
        const theta = (random() - 0.5) * Math.PI * 0.94;
        const dist = 37 + random() * 28;
        x = Math.sin(theta) * dist;
        z = eye.z - Math.cos(theta) * dist;
      } else {
        // Side flanks strictly outside the ±58° hunting arc
        const side = i % 2 ? 1 : -1;
        const angle = (59 + random() * 42) * Math.PI / 180;
        const dist = 11 + random() * 34;
        x = side * Math.sin(angle) * dist;
        z = eye.z - Math.cos(angle) * dist;
      }
    } else {
      const side = i % 2 ? 1 : -1;
      z = 3 - random() * 82;
      x = side * ((biome.weather === 'rain' ? 4.4 : 6.1) + random() * 28) * (z > -6 ? 1.22 : 1);
    }
    const height = 3.2 + random() ** 0.9 * 7.0;
    const width = height * (0.52 + random() * 0.22);
    const floor = heightAt(x, z);
    const tilt = (random() - 0.5) * 0.10;
    const yaw = Math.atan2(eye.x - x, eye.z - z) + (random() - 0.5) * 0.45;

    dummy.position.set(x, floor - 0.08, z);
    dummy.rotation.set(0, yaw, tilt);
    const trunkR = Math.max(0.55, width * 0.24);
    dummy.scale.set(trunkR, height * 0.52, trunkR);
    dummy.updateMatrix();
    trunks.setMatrixAt(i, dummy.matrix);

    dummy.position.set(x, floor + height * 0.5 - 0.12, z);
    dummy.scale.set(width, height, width);
    dummy.updateMatrix();
    foliage.setMatrixAt(i, dummy.matrix);

    const light = biome.weather === 'rain' ? 0.62 : biome.weather === 'snow' ? 0.92 : 0.84;
    tint.setRGB(light + random() * 0.14, light + random() * 0.14, light + random() * 0.10);
    foliage.setColorAt(i, tint);
    trunks.setColorAt(i, new Color().setScalar(0.80 + random() * 0.24));
  }
  parent.add(trunks, foliage);

  // Add a few fallen bark-textured logs along the perimeter
  const logGeo = new CylinderGeometry(0.13, 0.17, 2.7, 9);
  const logs = grassland
    ? [[-21, -29, 1.1], [23, -25, 2.05]]
    : [[-4.7, -6.2, 1.38], [5.1, -9.8, 1.72], [-5.4, -15.4, 1.25]];
  for (const [lx, lz, yaw] of logs) {
    const log = piece(parent, logGeo, trunkMat, lx, heightAt(lx, lz) + 0.11, lz, true);
    log.rotation.set(Math.PI / 2, yaw, 0.04);
  }
}

function rockyRidge(scene, textures, biome, random) {
  const winter = biome.ground === 'snow';
  const desert = biome.ground === 'sand';
  const grassland = biome.ground === 'grassland';
  const ringCount = 9;
  const segmentCount = 28;
  const positions = [];
  const colors = [];
  const uvs = [];
  const indices = [];
  const landscape = winter
    ? [[-30, -52, 24, 13], [-13, -73, 24, 17], [15, -74, 24, 21], [38, -55, 25, 19], [-43, -34, 15, 8], [50, -36, 18, 11]]
    : desert
      ? [[-22, -26, 7.8, 8], [-34, -41, 13, 12], [-10, -63, 12, 10], [7, -72, 16, 13], [31, -49, 12, 14], [43, -30, 12, 9], [15, -42, 7, 9], [28, -56, 10, 8]]
      : grassland
        ? [[-56, -54, 26, 14], [-34, -76, 30, 18], [-6, -86, 32, 16], [26, -82, 30, 19], [56, -58, 28, 15]]
        : [[-34, -62, 24, 12], [-12, -78, 28, 15], [18, -76, 26, 16], [42, -58, 24, 13]];

  const lower = new Color(winter ? '#8191a0' : desert ? '#aa6948' : '#7a756b');
  const upper = new Color(winter ? '#e5edf5' : desert ? '#cc8862' : '#968f82');
  const tint = new Color();

  for (const [x, z, width, height] of landscape) {
    const start = positions.length / 3;
    const phase = random() * 6;
    for (let row = 0; row < ringCount; row++) {
      const level = row / (ringCount - 1);
      const taper = winter ? (1 - level) ** 0.89 : 1 - level * 0.48 - 0.23 * (1 - Math.exp(-level * 22));
      for (let column = 0; column <= segmentCount; column++) {
        const theta = column * 2 * Math.PI / segmentCount;
        const notch = 0.83 + 0.14 * Math.sin(theta * 4 + phase) + 0.07 * Math.cos(theta * 9 - level);
        const band = winter ? 0.035 : 0.065;
        const r = width * Math.max(0.025, taper * notch + band * Math.sin(row * 2 + theta * 2));
        const y = height * level * (0.92 + 0.11 * Math.sin(theta * 2 + phase)) - 0.40;
        positions.push(x + r * Math.cos(theta), y, z + r * 0.77 * Math.sin(theta));
        uvs.push((column / segmentCount) * 4.0, level * 2.5);
        tint.copy(lower).lerp(
          upper,
          winter
            ? Math.max(0, Math.min(1, (level - 0.29) * 2.7 + 0.24 * Math.sin(theta * 7)))
            : 0.23 + level * 0.33 + 0.16 * Math.sin(row * 4),
        );
        tint.multiplyScalar(0.90 + 0.16 * random());
        colors.push(tint.r, tint.g, tint.b);
        if (row < ringCount - 1 && column < segmentCount) {
          const at = start + row * (segmentCount + 1) + column;
          const next = at + segmentCount + 1;
          indices.push(at, next, at + 1, next, next + 1, at + 1);
        }
      }
    }
    const top = positions.length / 3;
    positions.push(x, height * 0.94, z);
    uvs.push(2.0, 2.5);
    colors.push(upper.r, upper.g, upper.b);
    for (let column = 0; column < segmentCount; column++) {
      const at = start + (ringCount - 1) * (segmentCount + 1) + column;
      indices.push(at, top, at + 1);
    }
  }

  const geometry = new BufferGeometry().setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();

  piece(
    scene,
    geometry,
    new MeshStandardMaterial({
      map: textures.rockColor,
      normalMap: textures.rockNormal,
      roughnessMap: textures.rockRough,
      normalScale: new Vector2(0.75, 0.75),
      vertexColors: true,
      roughness: 0.94,
      side: DoubleSide,
    }),
    0,
    0,
    0,
    false,
  );
}

function makeWeather(scene, type, random) {
  const rain = type === 'rain';
  const count = rain ? 445 : 155;
  const geometry = new BufferGeometry();
  const coords = new Float32BufferAttribute(new Float32Array(count * (rain ? 6 : 3)), 3);
  geometry.setAttribute('position', coords);
  const particles = Array.from({ length: count }, () => [
    (random() - 0.5) * (rain ? 21 : 24), 2.4 - random() * 31, random(),
  ]);
  let cloud;
  if (rain) {
    cloud = new LineSegments(geometry, new LineBasicMaterial({
      color: '#a8c5cf', transparent: true, opacity: 0.48, depthWrite: false,
    }));
  } else {
    cloud = new Points(geometry, new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { density: { value: 1 } },
      vertexShader: `
        uniform float density;
        varying float fade;
        void main() {
          vec4 pos = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * pos;
          gl_PointSize = clamp(20.0 / max(1.0, -pos.z), 1.3, 4.7) * density;
          fade = 1.0 - smoothstep(12.0, 30.0, -pos.z);
        }
      `,
      fragmentShader: `
        varying float fade;
        void main() {
          float a = 1.0 - smoothstep(0.14, 0.49, length(gl_PointCoord - vec2(0.5)));
          gl_FragColor = vec4(0.88, 0.95, 0.98, a * fade * 0.79);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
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
      const fraction = seed - t * (rain ? 1.55 + seed * 0.5 : 0.13 + seed * 0.10);
      const y = (fraction - Math.floor(fraction)) * 5.7;
      const x = px + (rain ? y * -0.18 : Math.sin(t * 0.7 + pz) * 0.38);
      coords.setXYZ(index * stride, x, y, pz);
      if (rain) coords.setXYZ(index * stride + 1, x + 0.043, y - 0.24 - seed * 0.08, pz + 0.025);
    }
    coords.needsUpdate = true;
  };
}

function makeDustMotes(scene, biome, sunDir, random) {
  const cfg = biome.dust;
  const count = cfg.count;
  const positions = new Float32Array(count * 3);
  const seeds = new Float32Array(count * 3);

  for (let i = 0; i < count; i++) {
    positions[i * 3] = (random() - 0.5) * 18;
    positions[i * 3 + 1] = 0.25 + random() * 3.8;
    positions[i * 3 + 2] = 2.0 - random() * 19;
    seeds[i * 3] = random() * 6.283;
    seeds[i * 3 + 1] = 0.5 + random() * 0.9;
    seeds[i * 3 + 2] = 0.6 + random() * 0.8;
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('aSeed', new Float32BufferAttribute(seeds, 3));

  const time = { value: 0 };
  const densityUniform = { value: 1 };
  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    uniforms: {
      uTime: time,
      uSpeed: { value: cfg.speed },
      uSize: { value: cfg.size },
      uDensity: densityUniform,
      uColor: { value: new Color(cfg.color) },
      uOpacity: { value: cfg.opacity },
      uSunDir: { value: sunDir.clone() },
    },
    vertexShader: `
      attribute vec3 aSeed;
      uniform float uTime;
      uniform float uSpeed;
      uniform float uSize;
      uniform float uDensity;
      uniform vec3 uSunDir;
      varying float vAlpha;
      varying float vSunBoost;

      void main() {
        float t = uTime * uSpeed * aSeed.y + aSeed.x;
        vec3 p = position;
        p.x += sin( t * 0.9 + position.z * 0.4 ) * 0.35;
        p.y += sin( t * 0.65 + position.x * 0.5 ) * 0.22;
        p.z += cos( t * 0.75 + position.y * 0.8 ) * 0.28;

        vec4 worldPos = modelMatrix * vec4( p, 1.0 );
        vec3 viewDir = normalize( worldPos.xyz - cameraPosition );
        vSunBoost = 0.65 + 0.85 * pow( max( 0.0, dot( viewDir, uSunDir ) ), 4.0 );

        vec4 mvPosition = viewMatrix * worldPos;
        gl_Position = projectionMatrix * mvPosition;
        gl_PointSize = clamp( ( 19.0 * aSeed.z * uSize ) / max( 1.0, -mvPosition.z ), 1.4, 5.5 );

        float distFade = 1.0 - smoothstep( 10.0, 20.0, -mvPosition.z );
        float twinkle = 0.6 + 0.4 * sin( uTime * 1.4 * aSeed.z + aSeed.x * 3.0 );
        vAlpha = distFade * twinkle * uDensity;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying float vAlpha;
      varying float vSunBoost;

      void main() {
        float d = length( gl_PointCoord - vec2( 0.5 ) );
        float glow = 1.0 - smoothstep( 0.08, 0.50, d );
        glow *= glow;
        gl_FragColor = vec4( uColor * vSunBoost, glow * uOpacity * vAlpha );
      }
    `,
  });

  const points = new Points(geometry, material);
  points.frustumCulled = false;
  scene.add(points);

  return {
    update(t, density) {
      if (!points.visible) return;
      time.value = t;
      densityUniform.value = density;
      geometry.setDrawRange(0, Math.round(count * density));
    },
    setVisible(visible) {
      points.visible = visible;
    },
  };
}

export function buildTerrain(scene, textures, biome, heightAt, sunDir = new Vector3(-0.5, 0.2, -0.8).normalize()) {
  const random = seededRandom(61482);
  field(scene, textures, biome, heightAt);
  const windTime = vegetation(scene, random, textures, biome, heightAt);
  if (biome.treeDensity) treeLine(scene, random, textures, biome, heightAt);
  rockyRidge(scene, textures, biome, random);
  const water = biome.ground === 'mud' ? pools(scene, biome, sunDir) : null;
  const weather = biome.weather ? makeWeather(scene, biome.weather, random) : null;
  const dust = makeDustMotes(scene, biome, sunDir, random);

  return {
    update(now, density) {
      const t = now / 1000;
      windTime.value = t;
      if (water) water.time.value = t;
      weather?.(t, density);
      dust.update(t, density);
    },
    setLighting(enabled, waterCfg, nextSunDir) {
      dust.setVisible(enabled);
      if (water && waterCfg) water.setLight(waterCfg, nextSunDir);
    },
  };
}
