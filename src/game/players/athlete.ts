import { shirtMaterial } from './kit';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { PlayerProfile } from './roster';
import type { Rig } from './rig';
import { REFERENCE_HEIGHT } from './roster';
import { LEG_LOWER, LEG_UPPER } from './gait';

// Elliptical sections in local joint space. Sizes are radii in metres.
type Section = [height: number, width: number, depth: number, forward?: number];
function loft(rows: Section[], count = 16) {
  const v: number[] = [],
    index: number[] = [];
  for (const [i, [y, w, d, z = 0]] of rows.entries()) {
    for (let j = 0; j < count; j++) {
      const t = (j * 2 * Math.PI) / count;
      v.push(w * Math.sin(t), y, z + d * Math.cos(t));
      if (i > 0) {
        const a = (i - 1) * count + j,
          b = (i - 1) * count + ((j + 1) % count);
        index.push(a, b, a + count, b, b + count, a + count);
      }
    }
  }
  const end = (rows.length - 1) * count;
  for (let j = 1; j < count - 1; j++) index.push(0, j + 1, j, end, end + j, end + j + 1);
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  out.setIndex(index);
  out.computeVertexNormals();
  return out;
}

// Bake accents, clothing and skin into one mesh per moving bone. No network assets.
class Part {
  pieces: THREE.BufferGeometry[] = [];
  add(g: THREE.BufferGeometry, tint: string, x = 0, y = 0, z = 0, rot = 0) {
    const geo = g.index ? g.toNonIndexed() : g;
    if (geo !== g) g.dispose();
    geo.deleteAttribute('uv');
    geo.rotateZ(rot).translate(x, y, z);
    const c = new THREE.Color(tint);
    const colors = new Float32Array(geo.attributes.position.count * 3);
    for (let i = 0; i < colors.length; i += 3) c.toArray(colors, i);
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    this.pieces.push(geo);
    return this;
  }
  round(color: string, x: number, y: number, z: number, w: number, h: number, d: number, tilt = 0) {
    return this.add(new THREE.SphereGeometry(1, 12, 9).scale(w, h, d), color, x, y, z, tilt);
  }
  form(tint: string, sections: Section[]) {
    return this.add(loft(sections), tint);
  }
  bake(parent: THREE.Group, material: THREE.Material) {
    const shape = mergeGeometries(this.pieces);
    this.pieces.forEach((g) => g.dispose());
    const mesh = new THREE.Mesh(shape, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }
}

function joint(parent: THREE.Group, x = 0, y = 0, z = 0) {
  const g = new THREE.Group();
  parent.add(g);
  g.position.set(x, y, z);
  return g;
}

const white = '#f5faff',
  ink = '#10172c',
  sole = '#a9bed7';
const shade = (col: string, f: number) => '#' + new THREE.Color(col).multiplyScalar(f).getHexString();

// Seam is under the arm. Average the normals across the UV seam so there is
// no hard lighting edge when the character turns towards the camera.
function jerseySurface(rows: Section[]) {
  const g = new THREE.BufferGeometry();
  const pts: number[] = [],
    indices: number[] = [],
    uvs: number[] = [];
  const n = 36;
  rows.forEach(([y, w, d, z = 0], i) => {
    for (let j = 0; j <= n; j++) {
      const t = (j / n - 0.25) * Math.PI * 2;
      pts.push(w * Math.sin(t), y, z + d * Math.cos(t));
      uvs.push(j / n, (y + 0.02) / 0.56);
      if (i && j < n) {
        const a = (i - 1) * (n + 1) + j,
          b = a + n + 1;
        indices.push(a, a + 1, b, b, a + 1, b + 1);
      }
    }
  });
  g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  const normals = g.getAttribute('normal'),
    v = new THREE.Vector3();
  rows.forEach((_, i) => {
    const a = i * (n + 1);
    v.fromBufferAttribute(normals, a)
      .add(new THREE.Vector3().fromBufferAttribute(normals, a + n))
      .normalize();
    normals.setXYZ(a, v.x, v.y, v.z);
    normals.setXYZ(a + n, v.x, v.y, v.z);
  });
  return g;
}

export function buildAthlete(p: PlayerProfile): Rig {
  const root = new THREE.Group();
  root.scale.setScalar(p.heightM / REFERENCE_HEIGHT);
  const body = joint(root),
    torso = joint(body, 0, 0.04);
  const head = joint(torso, 0, 0.593, 0.017);
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.76 });
  const trim = p.trim;
  const { skin, shirt, hair, shorts, shoes } = p;
  const dark = shade(shirt, 0.36),
    chin = shade(skin, 0.72);
  const female = p.category === 'female',
    cap = p.style === 'cap',
    band = p.style === 'band';
  const width = female ? 0.895 : p.power > 90 ? 1.045 : 1;
  const shoulders = 0.207 * width;
  const shirtMat = shirtMaterial(p);
  const chest = new THREE.Mesh(
    jerseySurface([
      [-0.02, 0.167, 0.121],
      [0.013, 0.183, 0.128],
      [0.036, 0.174, 0.118],
      [0.049, 0.176, 0.121],
      [0.089, 0.161, 0.113],
      [0.117, 0.16, 0.106],
      [0.13, 0.164, 0.108],
      [0.178, 0.157, 0.103],
      [0.24, 0.17, 0.113, 0.003],
      [0.317, 0.199, 0.126, 0.01],
      [0.375, 0.215, 0.137, 0.011],
      [0.422, 0.222, 0.129, 0.008],
      [0.459, 0.22, 0.114, 0.002],
      [0.49, 0.201, 0.095],
      [0.516, 0.153, 0.084],
      [0.54, 0.092, 0.073],
    ]),
    shirtMat,
  );
  chest.castShadow = chest.receiveShadow = true;
  chest.scale.x = width;
  torso.add(chest);
  new Part()
    .form(chin, [
      [0.507, 0.083, 0.079],
      [0.57, 0.064, 0.069, 0.005],
      [0.66, 0.076, 0.074, 0.012],
    ])
    .form(dark, [
      [0.507, 0.15 * width, 0.09],
      [0.544, 0.108 * width, 0.083],
    ])
    .form(trim, [
      [0.527, 0.133 * width, 0.088],
      [0.549, 0.101 * width, 0.079],
    ])
    .bake(torso, mat);
  new Part()
    .form(shorts, [
      [-0.111, 0.153, 0.093, -0.014],
      [-0.072, 0.18, 0.119, -0.017],
      [-0.028, 0.183, 0.126, -0.014],
      [0.056, 0.165, 0.117],
    ])
    .form(shade(shorts, 0.68), [
      [0.019, 0.173, 0.122],
      [0.045, 0.166, 0.118],
    ])
    .bake(body, mat);

  // Cheekbones, jaw, stylised hair, brow and individually animated eyelids.
  const face = new Part()
    .add(
      loft(
        [
          [-0.018, 0.038, 0.046, 0.042],
          [0.001, 0.071, 0.081, 0.026],
          [0.032, 0.101, 0.101, 0.014],
          [0.067, 0.118, 0.114, 0.007],
          [0.097, 0.123, 0.12, 0.002],
          [0.145, 0.125, 0.117],
          [0.185, 0.118, 0.116],
          [0.222, 0.094, 0.086],
          [0.246, 0.044, 0.056],
        ],
        24,
      ),
      skin,
    )
    .round(hair, 0, 0.154, -0.026, 0.134, 0.126, 0.13)
    .round(hair, 0, 0.103, -0.071, 0.119, 0.096, 0.086)
    .round(chin, 0, 0.066, 0.118, 0.016, 0.015, 0.017)
    .round(skin, 0, 0.071, 0.121, 0.015, 0.014, 0.016)
    .round('#662a28', 0, 0.031, 0.115, 0.026, 0.0038, 0.004);
  const eyes = joint(head, 0, 0.093);
  const eye = new Part();
  for (const s of [-1, 1]) {
    face.round(skin, s * 0.119, 0.078, -0.001, 0.023, 0.033, 0.021);
    face.round(chin, s * 0.131, 0.079, 0.012, 0.01, 0.019, 0.009);
    face.round(hair, s * 0.115, 0.128, 0.002, 0.013, 0.057, 0.05);
    face.round(shade(hair, 0.56), s * 0.05, 0.127, 0.111, 0.035, 0.008, 0.006, s * 0.19);
    face.round('#662a28', s * 0.025, 0.033, 0.112, 0.011, 0.003, 0.003, s * 0.34);
    eye.round('#442727', s * 0.048, 0.001, 0.111, 0.026, 0.018, 0.008);
    eye.round('#fff4e6', s * 0.048, 0, 0.113, 0.025, 0.015, 0.009);
    eye.round(ink, s * 0.046, 0.0003, 0.12, 0.0138, 0.015, 0.006);
    eye.round('#fffaf0', s * 0.046 - 0.005, 0.006, 0.126, 0.0038, 0.0038, 0.002);
    if (p.beard) {
      face.round(shade(hair, 1.65), s * 0.101, 0.041, 0.047, 0.009, 0.056, 0.019, -s * 0.39);
      face.round(shade(hair, 1.65), s * 0.071, 0.002, 0.067, 0.042, 0.012, 0.026, s * 0.49);
    }
  }
  if (p.beard) face.round(shade(hair, 1.5), 0, -0.009, 0.077, 0.05, 0.014, 0.022);
  eye.bake(eyes, mat);
  const hairTie = joint(head, 0, 0.192, -0.132);
  if (cap) {
    face
      .round(dark, 0, 0.192, 0.001, 0.143, 0.103, 0.144)
      .round(shirt, 0, 0.202, 0.005, 0.144, 0.105, 0.14)
      .round(shirt, 0, 0.16, 0.14, 0.137, 0.014, 0.109)
      .round(ink, 0, 0.154, 0.141, 0.13, 0.01, 0.105)
      .round(trim, 0, 0.309, 0.004, 0.017, 0.009, 0.017)
      .round(trim, 0, 0.211, 0.143, 0.029, 0.029, 0.006);
  } else if (p.style === 'bun') {
    face.round(hair, 0, 0.2, -0.036, 0.14, 0.088, 0.14);
    face.round(trim, 0, 0.272, -0.068, 0.06, 0.019, 0.058);
    face.round(hair, 0, 0.315, -0.068, 0.082, 0.068, 0.079);
    for (const sign of [-1, 1]) face.round(hair, sign * 0.081, 0.193, 0.086, 0.065, 0.052, 0.067, sign * 0.32);
  } else if (p.style === 'braid') {
    face.round(hair, 0, 0.202, -0.015, 0.133, 0.098, 0.138);
    for (const sign of [-1, 1]) {
      face.round(hair, sign * 0.056, 0.209, 0.092, 0.077, 0.052, 0.058, sign * 0.25);
      for (let k = 0; k < 8; k++)
        face.round(
          shade(hair, 1 + (k % 2) * 0.3),
          sign * (0.109 + 0.013 * Math.sin(k)),
          0.14 - 0.036 * k,
          -0.082 - 0.013 * k,
          0.036,
          0.04,
          0.039,
        );
      face.round(trim, sign * 0.122, -0.08, -0.16, 0.037, 0.014, 0.038);
    }
  } else if (female) {
    face.round(hair, 0, 0.207, -0.076, 0.127, 0.098, 0.112).round(trim, 0, 0.19, -0.151, 0.055, 0.048, 0.056);
    new Part()
      .form(hair, [
        [-0.241, 0.012, 0.017, -0.095],
        [-0.19, 0.035, 0.033, -0.09],
        [-0.13, 0.052, 0.055, -0.08],
        [-0.044, 0.063, 0.062, -0.07],
        [0.023, 0.057, 0.051, -0.049],
        [0.05, 0.03, 0.026, -0.023],
      ])
      .bake(hairTie, mat);
    face.round(trim, 0, 0.168, 0.12, 0.135, 0.013, 0.086);
  } else if (p.style === 'curls') {
    for (let k = 0; k < 15; k++) {
      const a = (k * Math.PI * 2) / 15;
      face.round(
        shade(hair, 1 + (k % 3) * 0.38),
        0.101 * Math.sin(a),
        0.206 + 0.012 * Math.sin(4 * a),
        0.094 * Math.cos(a),
        0.052,
        0.055,
        0.053,
      );
    }
    face.round(hair, 0, 0.25, 0, 0.112, 0.056, 0.111);
  } else if (p.style === 'crop') {
    face.round(shade(hair, 1.35), 0, 0.201, -0.004, 0.129, 0.076, 0.132);
  } else {
    const tufts = band ? 7 : 5;
    for (let j = 0; j < tufts; j++) {
      const f = (j / (tufts - 1)) * 2 - 1,
        x = f * 0.096;
      const y = 0.245 - 0.041 * f * f - 0.017 * f;
      face.round(shade(hair, 1 + 0.34 * (j % 3)), x, y, 0.048 - 0.02 * f * f, 0.048, 0.075, 0.084, -0.57);
      face.round(shade(hair, 0.84), x, y - 0.036, 0.067 - 0.02 * f * f, 0.04, 0.055, 0.066, -0.51);
    }
  }
  if (band || female) {
    face
      .form(dark, [
        [0.142, 0.134, 0.148, -0.01],
        [0.18, 0.139, 0.151, -0.01],
      ])
      .form(trim, [
        [0.149, 0.137, 0.151, -0.01],
        [0.181, 0.14, 0.154, -0.01],
      ]);
    for (const s of [-1, 1]) face.add(new THREE.BoxGeometry(0.009, 0.02, 0.004), ink, s * 0.008, 0.165, 0.144, -0.4);
  }
  face.bake(head, mat);
  head.scale.setScalar(female ? 1.02 : 0.97);

  const hand = p.dominantHand === 'right' ? -1 : 1;
  function arm(s: number) {
    const shoulder = joint(torso, s * shoulders, 0.46),
      elbow = joint(shoulder, 0, -0.28);
    const palm = joint(elbow, 0, -0.28);
    new Part()
      .form(skin, [
        [-0.307, 0.042, 0.044],
        [-0.269, 0.05, 0.05],
        [-0.239, 0.05, 0.054],
        [-0.192, 0.061, 0.066, 0.006],
        [-0.141, 0.064, 0.066],
        [-0.039, 0.061, 0.06],
        [0.02, 0.044, 0.043],
      ])
      .form(shirt, [
        [-0.155, 0.072, 0.076],
        [-0.131, 0.074, 0.078],
        [-0.111, 0.074, 0.078],
        [-0.097, 0.081, 0.085],
        [-0.057, 0.084, 0.09],
        [0.004, 0.082, 0.092],
        [0.04, 0.069, 0.076],
        [0.062, 0.037, 0.052],
        [0.066, 0.012, 0.024],
      ])
      .form(dark, [
        [-0.158, 0.073, 0.077],
        [-0.135, 0.076, 0.08],
      ])
      .form(trim, [
        [-0.154, 0.074, 0.078],
        [-0.146, 0.076, 0.08],
      ])
      .round(trim, s * 0.078, -0.047, 0, 0.009, 0.032, 0.033)
      .round(dark, s * 0.084, -0.047, 0, 0.007, 0.023, 0.024)
      .bake(shoulder, mat);
    new Part()
      .round(skin, 0, 0, 0, 0.049, 0.048, 0.05)
      .form(skin, [
        [-0.273, 0.035, 0.038],
        [-0.218, 0.033, 0.035],
        [-0.175, 0.039, 0.042],
        [-0.085, 0.054, 0.057],
        [-0.045, 0.055, 0.057],
        [-0.012, 0.048, 0.051],
        [0.016, 0.039, 0.042],
      ])
      .form(white, [
        [-0.24, 0.039, 0.043],
        [-0.222, 0.041, 0.045],
        [-0.179, 0.045, 0.049],
        [-0.167, 0.045, 0.048],
      ])
      .form(dark, [
        [-0.225, 0.043, 0.047],
        [-0.197, 0.045, 0.049],
      ])
      .form(trim, [
        [-0.199, 0.045, 0.05],
        [-0.191, 0.046, 0.05],
      ])
      .bake(elbow, mat);
    const fist = new Part().round(skin, 0, 0.006, 0, 0.046, 0.057, 0.044);
    for (let i = 0; i < 4; i++) {
      const y = 0.026 - i * 0.021;
      fist.round(i % 2 ? skin : shade(skin, 0.92), -s * 0.017, y, 0.021, 0.034, 0.014, 0.028);
    }
    fist.round(shade(skin, 1.06), -s * 0.033, 0.018, 0.029, 0.019, 0.036, 0.016, -s * 0.62);
    fist.bake(palm, mat);
    return { shoulder, elbow, palm };
  }
  const main = arm(hand),
    other = arm(-hand);
  const racket = main.palm;
  const blade = new Part(),
    shell = new THREE.Shape();
  shell.absellipse(0, 0, 0.143, 0.162, 0, Math.PI * 2, false, 0);
  for (let i = -3; i <= 3; i++)
    for (let j = -4; j <= 4; j++) {
      if (((i * 0.035) / 0.13) ** 2 + ((j * 0.034) / 0.15) ** 2 > 0.97) continue;
      const hole = new THREE.Path();
      hole.absarc(i * 0.035, j * 0.034, 0.009, 0, Math.PI * 2, true);
      shell.holes.push(hole);
    }
  blade.add(
    new THREE.ExtrudeGeometry(shell, { depth: 0.035, bevelEnabled: false, curveSegments: 4 }),
    ink,
    0,
    0,
    -0.0175,
  );
  blade.add(new THREE.TorusGeometry(0.142, 0.009, 8, 40).scale(1, 1.13, 1.7), dark);
  for (const s of [-1, 1]) {
    blade.add(new THREE.TorusGeometry(0.14, 0.004, 6, 36).scale(1, 1.133, 1), trim, 0, 0, s * 0.016);
    for (let j = 0; j < 3; j++) {
      blade.add(
        new THREE.BoxGeometry(0.018, 0.12 - 0.027 * j, 0.002),
        j === 1 ? white : trim,
        s * (j - 1) * 0.034,
        0.018 * (j - 1),
        s * 0.019,
        -s * 0.47,
      );
    }
    blade.add(new THREE.BoxGeometry(0.024, 0.091, 0.028), ink, s * 0.032, 0.151, 0, -s * 0.63);
  }
  const racketFace = blade.bake(racket, mat);
  racketFace.position.y = -0.25;
  new Part()
    .add(new THREE.CylinderGeometry(0.019, 0.02, 0.196, 10), ink, 0, -0.017)
    .round(trim, 0, 0.081, 0, 0.025, 0.011, 0.025)
    .bake(racket, mat);

  function leg(s: number) {
    const hip = joint(body, s * 0.095),
      knee = joint(hip, 0, -LEG_UPPER),
      ankle = joint(knee, 0, -LEG_LOWER);
    const hem = female ? -0.193 : -0.258;
    new Part()
      .form(skin, [
        [-0.484, 0.055, 0.057],
        [-0.436, 0.063, 0.072, 0.006],
        [-0.398, 0.068, 0.079, 0.008],
        [-0.343, 0.081, 0.093, 0.005],
        [-0.245, 0.092, 0.099],
        [-0.14, 0.097, 0.099],
        [-0.06, 0.086, 0.091],
      ])
      .round(skin, 0, -LEG_UPPER, 0.009, 0.064, 0.066, 0.069)
      .form(shorts, [
        [hem, 0.105, 0.114],
        [hem + 0.03, 0.103, 0.111],
        [-0.156, 0.105, 0.117],
        [-0.099, 0.104, 0.123],
        [-0.054, 0.099, 0.116],
        [0.02, 0.084, 0.098],
      ])
      .form(shade(shorts, 0.6), [
        [hem - 0.006, 0.106, 0.115],
        [hem + 0.008, 0.106, 0.115],
      ])
      .form(dark, [
        [hem + 0.013, 0.106, 0.115],
        [hem + 0.026, 0.105, 0.114],
      ])
      .round(dark, s * 0.099, (hem - 0.02) * 0.5, 0, 0.009, -hem * 0.46, 0.028)
      .round(trim, s * 0.105, (hem - 0.02) * 0.5, 0.005, 0.006, -hem * 0.43, 0.011)
      .bake(hip, mat);
    new Part()
      .form(skin, [
        [-0.441, 0.041, 0.043],
        [-0.289, 0.051, 0.057, -0.009],
        [-0.189, 0.068, 0.079, -0.02],
        [-0.128, 0.071, 0.08, -0.018],
        [-0.078, 0.062, 0.069, -0.01],
        [-0.039, 0.058, 0.062],
        [0.01, 0.057, 0.061],
      ])
      .form(white, [
        [-0.463, 0.048, 0.052],
        [-0.409, 0.046, 0.054],
        [-0.39, 0.051, 0.055],
        [-0.375, 0.049, 0.054],
        [-0.297, 0.055, 0.061, -0.009],
        [-0.24, 0.063, 0.07, -0.016],
      ])
      .form(dark, [
        [-0.288, 0.058, 0.064, -0.011],
        [-0.265, 0.061, 0.068, -0.014],
      ])
      .form(shirt, [
        [-0.259, 0.063, 0.07, -0.014],
        [-0.246, 0.065, 0.072, -0.015],
      ])
      .bake(knee, mat);
    const shoe = new Part()
      .form(shoes, [
        [-0.051, 0.073, 0.147, 0.065],
        [-0.02, 0.074, 0.151, 0.068],
        [-0.002, 0.069, 0.142, 0.061],
        [0.02, 0.063, 0.111, 0.038],
        [0.054, 0.055, 0.076, 0.008],
        [0.062, 0.05, 0.066],
      ])
      .form(sole, [
        [-0.074, 0.069, 0.141, 0.066],
        [-0.065, 0.073, 0.154, 0.067],
      ])
      .form(white, [
        [-0.067, 0.075, 0.155, 0.067],
        [-0.039, 0.076, 0.155, 0.067],
        [-0.033, 0.074, 0.153, 0.067],
      ])
      .round(dark, 0, -0.019, -0.061, 0.061, 0.047, 0.029)
      .round(trim, 0, -0.014, -0.087, 0.032, 0.015, 0.006);
    for (const k of [-1, 1]) {
      shoe.add(new THREE.BoxGeometry(0.007, 0.017, 0.089).rotateX(0.42), dark, k * 0.071, -0.013, 0.067);
      shoe.add(new THREE.BoxGeometry(0.007, 0.013, 0.063).rotateX(-0.23), shirt, k * 0.069, -0.021, 0.096);
    }
    for (let j = 0; j < 4; j++)
      shoe.add(
        new THREE.BoxGeometry(0.065, 0.009, 0.011),
        j % 2 ? white : sole,
        0,
        0.044 - 0.011 * j,
        0.087 + 0.016 * j,
      );
    shoe.bake(ankle, mat);
    return { hip, knee, ankle };
  }
  const l = leg(-1),
    r = leg(1);
  return {
    root,
    body,
    torso,
    head,
    eyes,
    hairTie,
    handFree: other.palm,
    offset: p.id === 'martin' ? 0 : (Number(p.number) * 1.77) % 6.28,
    chest,
    shoulderRacket: main.shoulder,
    elbowRacket: main.elbow,
    shoulderFree: other.shoulder,
    elbowFree: other.elbow,
    hipL: l.hip,
    kneeL: l.knee,
    hipR: r.hip,
    kneeR: r.knee,
    ankleL: l.ankle,
    ankleR: r.ankle,
    racket,
    racketFace,
    dispose() {
      root.traverse((o) => {
        if (o instanceof THREE.Mesh) o.geometry.dispose();
      });
      shirtMat.map?.dispose();
      shirtMat.dispose();
      mat.dispose();
    },
  };
}
