import {
  Bone, BoxGeometry, BufferGeometry, CanvasTexture, Color, Float32BufferAttribute, Group,
  Mesh, MeshStandardMaterial, Quaternion, RepeatWrapping, Skeleton, SkinnedMesh,
  SphereGeometry, SRGBColorSpace, Uint16BufferAttribute, Vector3,
} from 'three';
import { seededRandom } from './terrain3d.js';
import { eye } from './physics3d.js';

const up = new Vector3(0, 1, 0);
const clothGeometry = new BoxGeometry(1, 1, 1);

function weaveMap() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const context = canvas.getContext('2d');
  const data = context.createImageData(128, 128);
  const noise = seededRandom(4890);
  for (let y = 0; y < 128; y++) {
    for (let x = 0; x < 128; x++) {
      const i = (y * 128 + x) * 4;
      const value = 177 + 15 * Math.sin((x+y)*Math.PI/2) + 9 * Math.cos(y*Math.PI) + noise()*28;
      data.data.set([value + 5, value + 3, value, 255], i);
    }
  }
  context.putImageData(data, 0, 0);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.repeat.set(2.5, 3);
  texture.anisotropy = 4;
  return texture;
}

function loft(rows, tint, segments = 14) {
  const positions = [], colors = [], uvs = [], faces = [];
  const base = new Color(tint);
  const color = new Color();
  rows.forEach(([y, x, z, rx, rz], i) => {
    for (let j = 0; j <= segments; j++) {
      const theta = j * Math.PI * 2 / segments;
      const fold = 1 + .042 * Math.sin(theta * 5 + i * 1.3);
      positions.push(x + Math.cos(theta) * rx * fold, y, z + Math.sin(theta) * rz * fold);
      uvs.push(j/segments, i/(rows.length-1));
      const shade = .85 + .14 * Math.cos(theta * 2 + .3) + .045 * Math.sin(i * 3.7 + theta * 4);
      color.copy(base).multiplyScalar(shade);
      colors.push(color.r, color.g, color.b);
      if (i < rows.length-1 && j < segments) {
        const next = i * (segments+1) + j;
        const higher = next + segments + 1;
        faces.push(next, higher, next+1, higher, higher+1, next+1);
      }
    }
  });
  const result = new BufferGeometry()
    .setAttribute('position', new Float32BufferAttribute(positions,3))
    .setAttribute('uv', new Float32BufferAttribute(uvs,2))
    .setAttribute('color', new Float32BufferAttribute(colors,3));
  result.setIndex(faces);
  result.computeVertexNormals();
  return result;
}

function mesh(parent, geometry, material, castShadow = true) {
  const item = new Mesh(geometry, material);
  item.castShadow = castShadow;
  item.receiveShadow = true;
  parent.add(item);
  return item;
}

function trim(parent, material, position, scale, rotation = 0) {
  const detail = mesh(parent, clothGeometry, material, false);
  detail.position.set(...position);
  detail.scale.set(...scale);
  detail.rotation.z = rotation;
}

function buildOutfit(parent, canvas) {
  const fabric = new MeshStandardMaterial({ map:canvas, roughness:.97, vertexColors:true });
  const stitching = new MeshStandardMaterial({ color:'#8b866f', roughness:.93 });
  const waistband = new MeshStandardMaterial({ color:'#3b3228', roughness:.83 });
  const jacket = mesh(parent, loft([
    [.85,0,.245,.14,.086],[.88,0,.246,.207,.127],[.99,0,.248,.212,.154],
    [1.10,0,.252,.205,.161],[1.22,0,.248,.228,.169],
    [1.35,0,.247,.257,.162],[1.43,0,.251,.25,.128],
    [1.50,0,.258,.128,.095],[1.52,0,.258,.093,.080],
    [1.523,0,.258,.012,.012],
  ], '#766b50', 23), fabric);
  jacket.name = 'Jacket';
  for (const [y, z, span] of [[.955,.105,.13],[1.063,.089,.10],[1.168,.083,.115],[1.28,.080,.112],[1.371,.092,.075]]) {
    trim(parent,waistband,[0,y,z],[.016,span,.008]);
    trim(parent,stitching,[-.013,y,z-.001],[.003,span,.005]);
  }
  trim(parent,waistband,[0,.92,.100],[.292,.036,.016]);
  trim(parent,stitching,[.018,.923,.085],[.053,.043,.012]);
  for (const side of [-1,1]) {
    trim(parent,waistband,[side*.116,1.19,.105],[.11,.052,.019],side*.13);
    trim(parent,stitching,[side*.117,1.195,.092],[.088,.005,.01],side*.13);
  }
  const bootLeather = new MeshStandardMaterial({ roughness:.76, vertexColors:true });
  for (const side of [-1,1]) {
    const x = side * .135;
    const z = side < 0 ? -.047 : .066;
    mesh(parent,loft([
      [.16,x,z,.072,.063],[.23,x,z,.083,.070],[.36,x,z+.082,.080,.075],
      [.45,x,z+.100,.085,.087],[.52,x,z+.140,.103,.100],[.62,x,z+.206,.094,.108],
      [.74,x-.015*side,.286,.112,.114],[.86,x*.85,.281,.127,.119],[.92,x*.82,.277,.106,.103],
    ], '#676250', 18),fabric);
    const boot = mesh(parent,loft([
      [.014,x,z-.11,.100,.201],[.036,x,z-.11,.105,.201],[.058,x,z-.112,.109,.199],
      [.086,x,z-.113,.103,.191],[.123,x,z-.091,.094,.168],
      [.181,x,z+.004,.084,.097],[.222,x,z+.023,.085,.074],
      [.269,x,z+.020,.078,.067],[.273,x,z+.020,.058,.052],
    ], '#533e2d', 21),bootLeather);
    boot.name = side < 0 ? 'Left boot' : 'Right boot';
    for (let i=0;i<5;i++) {
      trim(parent,stitching,[x,.146 + i*.016,z-.171 + i*.026],[.074,.006,.013],i%2 ? .16 : -.12);
    }
  }
}

function skinArm(parent, side, material, cuff, waistMaterial) {
  const upper = new Bone();
  const lower = new Bone();
  upper.name = side < 0 ? 'Left shoulder' : 'Right shoulder';
  lower.name = side < 0 ? 'Left elbow' : 'Right elbow';
  const upperLength = .47;
  const lowerLength = .46;
  lower.position.y = upperLength;
  upper.add(lower);
  const sleeve = loft([
    [0,0,0,.096,.083],[.06,0,0,.110,.094],[.16,0,0,.100,.088],[.27,0,0,.086,.081],
    [.37,0,0,.081,.075],[.444,0,0,.074,.070],[.49,0,0,.082,.068],[.55,0,0,.079,.076],
    [.64,0,0,.075,.064],[.74,0,0,.062,.058],[.81,0,0,.060,.054],
    [.867,0,0,.055,.048],[.897,0,0,.052,.048],[.92,0,0,.053,.046],
  ],'#807358');
  const ids = [], weights = [];
  const positions = sleeve.attributes.position;
  for (let i=0;i<positions.count;i++) {
    const t = Math.max(0, Math.min(1,(positions.getY(i) - .33)/.26));
    ids.push(0,1,0,0);
    weights.push(1-t,t,0,0);
  }
  sleeve.setAttribute('skinIndex',new Uint16BufferAttribute(ids,4));
  sleeve.setAttribute('skinWeight',new Float32BufferAttribute(weights,4));
  const count = sleeve.index.count;
  sleeve.addGroup(0,count - 2*14*6,0);
  sleeve.addGroup(count - 2*14*6,2*14*6,1);
  const arm = new SkinnedMesh(sleeve,[material,cuff]);
  arm.add(upper);
  arm.bind(new Skeleton([upper,lower]));
  arm.frustumCulled = false;
  arm.castShadow = true;
  arm.receiveShadow = true;
  parent.add(arm);

  const mitt = mesh(parent, new SphereGeometry(1,16,12), waistMaterial);
  mitt.scale.set(.055,.079,.058);
  const thumb = mesh(mitt,new SphereGeometry(1,10,8),waistMaterial,false);
  thumb.scale.set(.42,.51,.55);
  thumb.position.set(-side*.70,.08,-.27);
  const shoulder = new Vector3(side*.215, 1.399, eye.z - .105);
  const favor = new Vector3(side*.75,-.7, .24);
  const direction = new Vector3(), bend = new Vector3(), elbow = new Vector3(), fore = new Vector3();
  const elbowRotation = new Quaternion(), shoulderInverse = new Quaternion();
  const anchored = new Vector3();

  return (end, now) => {
    anchored.copy(shoulder);
    anchored.y += Math.sin(now * .0021) * .005;
    direction.copy(end).sub(anchored);
    const distance = Math.min(upperLength+lowerLength-.008, Math.max(.089,direction.length()));
    direction.normalize();
    bend.copy(favor).addScaledVector(direction, -favor.dot(direction)).normalize();
    const along = (upperLength**2 - lowerLength**2 + distance**2) / (2 * distance);
    elbow.copy(anchored).addScaledVector(direction, along)
      .addScaledVector(bend, Math.sqrt(Math.max(0, upperLength**2 - along**2)));
    fore.copy(end).sub(elbow).normalize();
    upper.position.copy(anchored);
    upper.quaternion.setFromUnitVectors(up,direction.copy(elbow).sub(anchored).normalize());
    elbowRotation.setFromUnitVectors(up,fore);
    lower.quaternion.copy(shoulderInverse.copy(upper.quaternion).invert().multiply(elbowRotation));
    mitt.position.copy(end);
    mitt.quaternion.copy(elbowRotation);
  };
}

export function createAvatar(scene) {
  const body = new Group();
  body.name = 'First-person body';
  scene.add(body);
  const canvas = weaveMap();
  buildOutfit(body, canvas);
  const fabric = new MeshStandardMaterial({ map:canvas, roughness:.97, vertexColors:true });
  const cuff = new MeshStandardMaterial({color:'#55513f', map:canvas, roughness:.97});
  const leather = new MeshStandardMaterial({color:'#4a3727', roughness:.84});
  const poseLeft = skinArm(body, -1, fabric, cuff, leather);
  const poseRight = skinArm(body, 1, fabric, cuff, leather);
  return (left, right, now) => { poseLeft(left,now); poseRight(right,now); };
}
