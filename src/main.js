import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';
import { GLTFLoader } from 'https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/loaders/GLTFLoader.js';

// NEON DISTRICT — Vice Coast / procedural open-world prototype
const $ = (id) => document.getElementById(id);
const ui = {
  loading: $('loading'), loadingBar: $('loading-bar'), loadingLabel: $('loading-label'),
  menu: $('main-menu'), pause: $('pause-screen'), settings: $('settings-panel'),
  hud: $('hud'), mobile: $('mobile-controls'), minimap: $('minimap'),
  clock: $('game-clock'), money: $('money-value'), objective: $('objective-text'),
  prompt: $('interaction-prompt'), toast: $('toast'), energy: $('energy-value'),
  energyFill: $('energy-fill'), district: $('map-district')
};
const clamp = THREE.MathUtils.clamp;
const lerp = THREE.MathUtils.lerp;
const isTouch = matchMedia('(pointer:coarse)').matches || innerWidth <= 800;
const settings = { quality: 'balanced', shadows: true, traffic: true };
let state = 'menu', elapsed = 0, money = 2500, energy = 100;
let toastTimer = 0, gameClockUpdate = 0, mapUpdate = 0, nearbyParcel = null;
const keys = Object.create(null);
const colliders = [], buildingsForMap = [], traffic = [], parcels = [];
const clock = new THREE.Clock();

function setLoading(value, label) {
  ui.loadingBar.style.width = value + '%';
  if (label) ui.loadingLabel.textContent = label;
}
function notify(message) {
  ui.toast.textContent = message;
  ui.toast.classList.add('visible');
  toastTimer = 2.7;
}
function formatMoney(value) {
  return '$' + Math.round(value).toLocaleString('en-US');
}

// Renderer and world
const scene = new THREE.Scene();
const nightColor = new THREE.Color(0x102234);
const dayColor = new THREE.Color(0x9ab8c8);
scene.background = nightColor.clone();
scene.fog = new THREE.Fog(0x102234, 95, 420);

const camera = new THREE.PerspectiveCamera(64, innerWidth / innerHeight, 0.1, 850);
camera.position.set(50, 31, 70);
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isTouch ? 1.25 : 1.5));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.25;
renderer.shadowMap.enabled = settings.shadows;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.domElement.id = 'world-canvas';
renderer.domElement.setAttribute('aria-label', 'Świat gry NEON DISTRICT');
document.body.appendChild(renderer.domElement);
renderer.domElement.addEventListener('contextmenu', e => e.preventDefault());

const hemi = new THREE.HemisphereLight(0xc5e2f5, 0x394756, 1.55);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffd5bd, 0.78);
sun.position.set(-90, 130, 75);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
sun.shadow.camera.left = -120;
sun.shadow.camera.right = 120;
sun.shadow.camera.top = 120;
sun.shadow.camera.bottom = -120;
sun.shadow.bias = -0.00025;
scene.add(sun);
const moonFill = new THREE.DirectionalLight(0x709dcc, 1.0);
moonFill.position.set(80, 65, -100);
scene.add(moonFill);

function material(color, roughness = 0.7, metalness = 0.15, extra = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
}
const mats = {
  asphalt: material(0x303d49, 0.92),
  sidewalk: material(0x667480, 0.86),
  curb: material(0x8c989f, 0.8),
  concrete: material(0x75828c, 0.84),
  darkMetal: material(0x111a26, 0.4, 0.72),
  glass: material(0x214054, 0.22, 0.68),
  leaf: material(0x16463f, 0.94),
  trunk: material(0x49382f, 0.95),
  roadLine: new THREE.MeshBasicMaterial({ color: 0xc3d1d7 }),
  yellowLine: new THREE.MeshBasicMaterial({ color: 0xd4b66f }),
  cyanGlow: new THREE.MeshStandardMaterial({ color: 0x38dff5, emissive: 0x19bddd, emissiveIntensity: 2.1, roughness: 0.3 }),
  pinkGlow: new THREE.MeshStandardMaterial({ color: 0xff4b8c, emissive: 0xff216f, emissiveIntensity: 1.9, roughness: 0.3 }),
  warmGlow: new THREE.MeshStandardMaterial({ color: 0xffcd86, emissive: 0xffa93d, emissiveIntensity: 1.5, roughness: 0.25 })
};
function addBox(parent, x, y, z, w, h, d, mat, cast = true, receive = true) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  mesh.position.set(x, y, z);
  mesh.castShadow = cast;
  mesh.receiveShadow = receive;
  parent.add(mesh);
  return mesh;
}
function addPlane(parent, x, y, z, w, h, mat) {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(x, y, z);
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}
function seeded(seed) {
  let n = seed >>> 0;
  return () => {
    n = (n * 1664525 + 1013904223) >>> 0;
    return n / 4294967296;
  };
}

setLoading(8, 'TWORZENIE MAPY VICE COAST...');
const worldSize = 440;
const roadStep = 60;
const roadWidth = 14;
addPlane(scene, 0, -0.08, 0, worldSize, worldSize, mats.asphalt);

// Long avenue strips with sidewalks and lane markings
for (let line = -180; line <= 180; line += roadStep) {
  addPlane(scene, line, -0.035, 0, roadWidth, worldSize, mats.asphalt);
  addPlane(scene, 0, -0.034, line, worldSize, roadWidth, mats.asphalt);
  for (const side of [-1, 1]) {
    addPlane(scene, line + side * 9.1, -0.005, 0, 3.8, worldSize, mats.sidewalk);
    addPlane(scene, 0, -0.004, line + side * 9.1, worldSize, 3.8, mats.sidewalk);
    addPlane(scene, line + side * 11.1, 0.008, 0, 0.25, worldSize, mats.curb);
    addPlane(scene, 0, 0.009, line + side * 11.1, worldSize, 0.25, mats.curb);
  }
  for (let p = -205; p <= 205; p += 17) {
    addBox(scene, line, 0.012, p, 0.16, 0.018, 6.4, mats.yellowLine, false, false);
    addBox(scene, p, 0.012, line, 6.4, 0.018, 0.16, mats.yellowLine, false, false);
  }
  // Crosswalk bars at each intersection
  for (let arm = -1; arm <= 1; arm += 2) {
    for (let stripe = -4; stripe <= 4; stripe++) {
      addBox(scene, line + stripe * 0.78, 0.025, line + arm * 9.5, 0.48, 0.022, 2.3, mats.roadLine, false, false);
      addBox(scene, line + arm * 9.5, 0.025, line + stripe * 0.78, 2.3, 0.022, 0.48, mats.roadLine, false, false);
    }
  }
}

setLoading(18, 'BUDOWANIE DZIELNIC...');
const windowGeometry = new THREE.BoxGeometry(1.0, 1.32, 0.075);
const coolWindowMaterial = new THREE.MeshStandardMaterial({ color: 0x86d9ec, emissive: 0x2d99c4, emissiveIntensity: 1.08, roughness: 0.24, metalness: 0.28 });
const warmWindowMaterial = new THREE.MeshStandardMaterial({ color: 0xffd6a0, emissive: 0xffa84d, emissiveIntensity: 0.96, roughness: 0.28, metalness: 0.12 });
const facadeColors = [0x334556, 0x40515f, 0x2d4354, 0x414955, 0x344b5a, 0x454b55];
const signNames = ['NOVA HOTEL', '24 / 7 MARKET', 'VICE MOTORS', 'NEON CLUB', 'OCEAN VIEW', 'PALM PLAZA'];

function createSign(text, color, width) {
  const canvas = document.createElement('canvas');
  canvas.width = 512; canvas.height = 112;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#08131f'; ctx.fillRect(0, 0, 512, 112);
  ctx.strokeStyle = color; ctx.lineWidth = 5; ctx.strokeRect(4, 4, 504, 104);
  ctx.shadowColor = color; ctx.shadowBlur = 20;
  ctx.fillStyle = color; ctx.font = '900 55px Arial'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(text, 256, 58, 470);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const signMat = new THREE.MeshBasicMaterial({ map: texture, transparent: false, side: THREE.DoubleSide });
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(width, 2.1), signMat);
  return sign;
}

function createBuilding(x, z, w, d, h, index, random) {
  const group = new THREE.Group();
  group.position.set(x, 0, z);
  scene.add(group);
  const baseMat = material(facadeColors[index % facadeColors.length], 0.57, 0.42);
  addBox(group, 0, h / 2, 0, w, h, d, baseMat);
  addBox(group, 0, h + 0.18, 0, w + 0.75, 0.42, d + 0.75, mats.darkMetal, false);
  const floors = Math.max(2, Math.floor((h - 4) / 4.1));
  const cols = Math.max(3, Math.floor(w / 3.2));

  // Strong corner piers, horizontal floor reveals and a visible lobby level.
  for (const side of [-1, 1]) {
    addBox(group, side * (w / 2 - 0.28), h / 2, d / 2 + 0.105, 0.32, h, 0.18, mats.darkMetal, false, false);
    addBox(group, side * (w / 2 - 0.28), h / 2, -d / 2 - 0.105, 0.32, h, 0.18, mats.darkMetal, false, false);
  }
  const revealCount = Math.min(7, Math.floor(h / 13));
  for (let band = 1; band <= revealCount; band++) {
    const y = 2.4 + band * (h / (revealCount + 1));
    addBox(group, 0, y, d / 2 + 0.09, w + 0.18, 0.11, 0.16, mats.darkMetal, false, false);
    addBox(group, 0, y, -d / 2 - 0.09, w + 0.18, 0.11, 0.16, mats.darkMetal, false, false);
  }
  addBox(group, 0, 0.55, d / 2 + 0.04, w * 0.58, 1.1, 0.13, mats.glass);
  addBox(group, 0, 1.1, d / 2 + 0.13, w * 0.6, 0.12, 0.12, mats.cyanGlow, false, false);
  addBox(group, -w * 0.27, 1.05, d / 2 + 0.145, 0.12, 1.8, 0.08, mats.warmGlow, false, false);
  addBox(group, 0, 1.92, d / 2 + 0.15, w * 0.64, 0.12, 0.1, mats.darkMetal, false, false);
  // Selected towers get shallow balconies, giving the skyline less repetition.
  if (index % 3 === 1) {
    for (let floor = 1; floor < Math.min(floors, 7); floor += 2) {
      const balconyY = 2.2 + floor * 4.05;
      addBox(group, 0, balconyY, d / 2 + 0.46, w * 0.46, 0.13, 0.88, mats.darkMetal, false, false);
      addBox(group, 0, balconyY + 0.48, d / 2 + 0.88, w * 0.46, 0.07, 0.07, mats.curb, false, false);
      for (const side of [-1, 1]) {
        addBox(group, side * (w * 0.23), balconyY + 0.24, d / 2 + 0.63, 0.07, 0.48, 0.48, mats.darkMetal, false, false);
      }
    }
  }
  const windowRecords = [];
  for (let floor = 0; floor < floors; floor++) {
    const y = 3.2 + floor * 4.05;
    for (let col = 0; col < cols; col++) {
      if (random() < 0.14) continue;
      const px = -w * 0.39 + col * ((w * 0.78) / Math.max(1, cols - 1));
      const pz = -d * 0.39 + col * ((d * 0.78) / Math.max(1, cols - 1));
      const rot = new THREE.Object3D();
      rot.position.set(px, y, d / 2 + 0.065); rot.updateMatrix();
      windowRecords.push({ matrix: rot.matrix.clone(), warm: random() > 0.77 });
      const back = new THREE.Object3D();
      back.position.set(px, y, -d / 2 - 0.065); back.rotation.y = Math.PI; back.updateMatrix();
      windowRecords.push({ matrix: back.matrix.clone(), warm: random() > 0.77 });
      const sideA = new THREE.Object3D();
      sideA.position.set(w / 2 + 0.065, y, pz); sideA.rotation.y = Math.PI / 2; sideA.updateMatrix();
      windowRecords.push({ matrix: sideA.matrix.clone(), warm: random() > 0.77 });
      const sideB = new THREE.Object3D();
      sideB.position.set(-w / 2 - 0.065, y, pz); sideB.rotation.y = -Math.PI / 2; sideB.updateMatrix();
      windowRecords.push({ matrix: sideB.matrix.clone(), warm: random() > 0.77 });
    }
  }
  const cool = windowRecords.filter(r => !r.warm);
  const warm = windowRecords.filter(r => r.warm);
  for (const [records, winMat] of [[cool, coolWindowMaterial], [warm, warmWindowMaterial]]) {
    if (!records.length) continue;
    const windows = new THREE.InstancedMesh(windowGeometry, winMat, records.length);
    records.forEach((record, i) => windows.setMatrixAt(i, record.matrix));
    windows.instanceMatrix.needsUpdate = true;
    windows.castShadow = false; windows.receiveShadow = false;
    group.add(windows);
  }

  // Rooftop ventilation, water tank and a restrained neon sign
  const roofY = h + 0.48;
  const acCount = 1 + Math.floor(random() * 3);
  for (let i = 0; i < acCount; i++) {
    const ax = (random() - 0.5) * w * 0.55;
    const az = (random() - 0.5) * d * 0.55;
    addBox(group, ax, roofY + 0.65, az, 1.7, 1.25, 1.35, mats.darkMetal);
    addBox(group, ax, roofY + 1.31, az, 1.25, 0.09, 0.95, mats.curb, false);
  }
  if (index % 4 === 0) {
    const sign = createSign(signNames[(index / 4) % signNames.length | 0], index % 8 ? '#69efff' : '#ff6598', Math.min(15, w * 0.8));
    sign.position.set(0, Math.min(h - 2, 8), d / 2 + 0.19);
    group.add(sign);
    addBox(group, 0, sign.position.y - 1.13, d / 2 + 0.17, Math.min(15, w * 0.8), 0.12, 0.22, mats.darkMetal, false);
  }
  colliders.push({ minX: x - w / 2 - 0.85, maxX: x + w / 2 + 0.85, minZ: z - d / 2 - 0.85, maxZ: z + d / 2 + 0.85, maxY: h + 2 });
  buildingsForMap.push({ x, z, w, d });
}

const randomWorld = seeded(70228);
let buildingIndex = 0;
for (let i = -2; i <= 1; i++) {
  for (let j = -2; j <= 1; j++) {
    const cx = i * roadStep + roadStep / 2;
    const cz = j * roadStep + roadStep / 2;
    if (i === 0 && j === 0) continue; // central green square
    const w = 19 + randomWorld() * 8;
    const d = 19 + randomWorld() * 8;
    const h = 17 + Math.pow(randomWorld(), 0.65) * 78;
    createBuilding(cx + (randomWorld() - 0.5) * 3, cz + (randomWorld() - 0.5) * 3, w, d, h, buildingIndex++, randomWorld);
  }
}

setLoading(40, 'DODAWANIE PARKU I ŚWIATEŁ...');
function createTree(x, z, scale = 1) {
  const group = new THREE.Group();
  group.position.set(x, 0, z);
  scene.add(group);
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.17 * scale, 0.27 * scale, 2.2 * scale, 7), mats.trunk);
  trunk.position.y = 1.1 * scale; trunk.castShadow = true; group.add(trunk);
  const crownMat = mats.leaf;
  const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(1.35 * scale, 1), crownMat);
  crown.position.y = 2.85 * scale; crown.castShadow = true; group.add(crown);
  const crown2 = new THREE.Mesh(new THREE.IcosahedronGeometry(0.9 * scale, 1), material(0x205d50, 0.95));
  crown2.position.set(0.55 * scale, 3.1 * scale, 0.2 * scale); crown2.castShadow = true; group.add(crown2);
}
function createLamp(x, z, accent = false) {
  const group = new THREE.Group();
  group.position.set(x, 0, z);
  scene.add(group);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 6.3, 7), mats.darkMetal);
  pole.position.y = 3.15; pole.castShadow = true; group.add(pole);
  const arm = addBox(group, 0.45, 6.05, 0, 1.0, 0.12, 0.14, mats.darkMetal);
  const head = addBox(group, 0.86, 5.94, 0, 0.62, 0.19, 0.46, accent ? mats.pinkGlow : mats.warmGlow, false, false);
  const lampGlow = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 6), mats.warmGlow);
  lampGlow.position.set(0.84, 5.78, 0); group.add(lampGlow);
}
for (let line = -120; line <= 120; line += 60) {
  for (let p = -120; p <= 120; p += 60) {
    createLamp(line + 9.2, p + 11, ((line + p) / 60) % 3 === 0);
    createLamp(p + 11, line - 9.2, ((line - p) / 60) % 3 === 0);
  }
}

// A small number of real, non-shadow-casting street lights brighten the roads
// without multiplying the lighting cost across every lamp on mobile devices.
const streetLightPositions = [
  [-112, -46], [-52, 14], [10, -110], [70, -48],
  [-48, 72], [112, 52], [10, 132], [132, -130]
];
for (const [x, z] of streetLightPositions) {
  const light = new THREE.PointLight(0xffd1a0, 28, 38, 1.8);
  light.position.set(x, 5.2, z);
  light.castShadow = false;
  scene.add(light);
}

// A pocket park in the center of Downtown
const park = new THREE.Group();
park.position.set(30, 0, 30);
scene.add(park);
addPlane(park, 0, 0.025, 0, 31, 31, material(0x245044, 0.98));
addPlane(park, 0, 0.04, 0, 3.2, 30, material(0xb9b5a8, 0.96));
addPlane(park, 0, 0.045, 0, 30, 3.2, material(0xb9b5a8, 0.96));
const fountain = new THREE.Group(); fountain.position.set(0, 0, 0); park.add(fountain);
const basin = new THREE.Mesh(new THREE.CylinderGeometry(4.0, 4.3, 0.55, 20), material(0x647c87, 0.28, 0.65));
basin.position.y = 0.3; basin.castShadow = true; fountain.add(basin);
const water = new THREE.Mesh(new THREE.CylinderGeometry(3.55, 3.55, 0.1, 24), new THREE.MeshStandardMaterial({ color: 0x1d90b5, emissive: 0x064c79, emissiveIntensity: 0.7, metalness: 0.6, roughness: 0.15 }));
water.position.y = 0.62; fountain.add(water);
const fountainCore = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 1.0, 1.5, 12), mats.concrete);
fountainCore.position.y = 1.1; fountain.add(fountainCore);
for (let a = 0; a < 8; a++) {
  const ang = a * Math.PI / 4;
  createTree(30 + Math.cos(ang) * 12.1, 30 + Math.sin(ang) * 12.1, 0.8);
}
function createPalm(x, z, scale = 1) {
  const palm = new THREE.Group();
  palm.position.set(x, 0, z);
  scene.add(palm);
  const trunkMaterial = material(0x8b7058, 0.94, 0.02);
  const leafMaterial = material(0x236b55, 0.9, 0.02);
  for (let segment = 0; segment < 5; segment++) {
    const bend = Math.sin(segment * 0.36) * 0.12 * scale;
    const trunkPart = new THREE.Mesh(
      new THREE.CylinderGeometry(0.105 * scale, 0.16 * scale, 1.12 * scale, 7),
      trunkMaterial
    );
    trunkPart.position.set(bend, (segment + 0.5) * 1.12 * scale, 0);
    trunkPart.castShadow = true;
    palm.add(trunkPart);
  }
  const crown = new THREE.Vector3(Math.sin(1.45) * 0.12 * scale, 5.7 * scale, 0);
  const up = new THREE.Vector3(0, 1, 0);
  for (let leaf = 0; leaf < 6; leaf++) {
    const angle = leaf * Math.PI / 3;
    const direction = new THREE.Vector3(Math.cos(angle) * 3.15, -1.45, Math.sin(angle) * 3.15).multiplyScalar(scale);
    const frond = new THREE.Mesh(
      new THREE.CylinderGeometry(0.012 * scale, 0.105 * scale, direction.length(), 5),
      leafMaterial
    );
    frond.position.copy(crown).addScaledVector(direction, 0.5);
    frond.quaternion.setFromUnitVectors(up, direction.clone().normalize());
    frond.castShadow = true;
    palm.add(frond);
    for (const side of [-1, 1]) {
      for (let leaflet = 1; leaflet <= 2; leaflet++) {
        const t = leaflet / 4;
        const base = crown.clone().addScaledVector(direction, t);
        const lateral = new THREE.Vector3(-Math.sin(angle), 0.1, Math.cos(angle)).multiplyScalar(side * (0.55 + t * 0.55) * scale);
        const bladeDirection = direction.clone().normalize().multiplyScalar(0.8 * scale).add(lateral);
        const blade = new THREE.Mesh(
          new THREE.ConeGeometry(0.12 * scale, bladeDirection.length(), 4),
          leafMaterial
        );
        blade.position.copy(base).addScaledVector(bladeDirection, 0.5);
        blade.quaternion.setFromUnitVectors(up, bladeDirection.normalize());
        palm.add(blade);
      }
    }
  }
}
for (const [x, z, size] of [[15, 15, 0.9], [45, 15, 0.9], [15, 45, 0.9], [45, 45, 0.9], [-50, -50, 0.95], [50, -50, 0.95], [-50, 50, 0.95]]) {
  createPalm(x, z, size);
}
function createBench(x, z, rot = 0) {
  const bench = new THREE.Group(); bench.position.set(x, 0, z); bench.rotation.y = rot; park.add(bench);
  addBox(bench, 0, 0.58, 0, 2.5, 0.16, 0.65, material(0x745a48));
  addBox(bench, 0, 1.05, 0.26, 2.5, 0.9, 0.13, material(0x795b46));
  for (const x of [-0.9, 0.9]) addBox(bench, x, 0.28, 0, 0.13, 0.55, 0.55, mats.darkMetal);
}
createBench(-7, 0, Math.PI / 2); createBench(7, 0, -Math.PI / 2);
createBench(0, -7, 0); createBench(0, 7, Math.PI);

setLoading(54, 'MODELOWANIE RUCHU ULICZNEGO...');

// Low-poly but layered street cars with their own lights and wheels
function createCar(color, index) {
  const root = new THREE.Group();
  const paint = material(color, 0.3, 0.72);
  const body = addBox(root, 0, 0.72, 0, 2.0, 0.62, 4.05, paint);
  const hood = addBox(root, 0, 1.0, -1.32, 1.88, 0.22, 1.25, paint);
  const cabin = addBox(root, 0, 1.28, 0.05, 1.62, 0.72, 2.05, mats.glass);
  addBox(root, 0, 1.68, 0.02, 1.52, 0.08, 1.94, mats.darkMetal, false);
  addBox(root, 0, 1.28, -1.0, 1.52, 0.57, 0.08, material(0x5c8798, 0.2, 0.5), false);
  addBox(root, 0, 1.28, 1.1, 1.52, 0.55, 0.08, material(0x1b4052, 0.2, 0.55), false);
  for (const side of [-1, 1]) {
    addBox(root, side * 0.82, 0.66, -2.02, 0.2, 0.24, 0.12, mats.warmGlow, false, false);
    addBox(root, side * 0.82, 0.66, 2.02, 0.2, 0.24, 0.12, mats.pinkGlow, false, false);
  }
  for (const x of [-1, 1]) for (const z of [-1, 1]) {
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.43, 0.43, 0.23, 12), material(0x10141b, 0.97));
    wheel.rotation.z = Math.PI / 2; wheel.position.set(x * 0.99, 0.44, z * 1.3); wheel.castShadow = true; root.add(wheel);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.24, 10), material(0x8396a0, 0.4, 0.8));
    hub.rotation.z = Math.PI / 2; hub.position.copy(wheel.position); root.add(hub);
  }
  root.traverse(o => { if (o.isMesh && o !== cabin) o.castShadow = true; });
  scene.add(root);
  return { root, index, speed: 8 + (index % 5) * 1.7, axisX: index % 2 === 0, direction: index % 3 === 0 ? -1 : 1, lane: index % 2 ? 3.2 : -3.2, road: (index % 7 - 3) * roadStep, coord: ((index * 47) % 360) - 180 };
}
const carColors = [0x9a263d, 0x283e59, 0xb9b9b3, 0x17222f, 0x947348, 0x3e6570, 0x553b5e, 0x9c9b8a, 0x1a4651, 0x6a293c];
for (let i = 0; i < 8; i++) traffic.push(createCar(carColors[i % carColors.length], i));
function positionCar(car) {
  const c = car.root;
  if (car.axisX) {
    c.position.set(car.coord, 0, car.road + car.lane);
    c.rotation.y = car.direction > 0 ? -Math.PI / 2 : Math.PI / 2;
  } else {
    c.position.set(car.road + car.lane, 0, car.coord);
    c.rotation.y = car.direction > 0 ? Math.PI : 0;
  }
}
traffic.forEach(positionCar);

// Player character: separate body parts, joints and readable silhouette
setLoading(67, 'PRZYGOTOWYWANIE POSTACI...');
const player = new THREE.Group();
scene.add(player);
player.position.set(0, 0, 0);
const fallbackVisual = new THREE.Group();
player.add(fallbackVisual);
const skin = material(0xc58a6a, 0.82, 0.02);
const jacket = material(0x263e52, 0.68, 0.2);
const jacketDark = material(0x152536, 0.66, 0.2);
const pants = material(0x202632, 0.88, 0.08);
const shoes = material(0x0b1119, 0.65, 0.3);
const hair = material(0x171a20, 0.84);
const shirtLine = material(0x72d9e7, 0.4, 0.6);
const torso = new THREE.Group();
torso.position.y = 1.28;
fallbackVisual.add(torso);
const chest = new THREE.Mesh(new THREE.CapsuleGeometry(0.36, 0.42, 6, 12), jacket);
chest.scale.set(1, 1.05, 0.72); chest.position.y = 0.16; chest.castShadow = true; torso.add(chest);
addBox(torso, 0, 0.15, -0.265, 0.11, 0.72, 0.035, shirtLine, false, false);
addBox(torso, 0, -0.24, 0, 0.7, 0.17, 0.42, jacketDark);
const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.12, 0.2, 10), skin);
neck.position.y = 0.65; torso.add(neck);
const head = new THREE.Mesh(new THREE.SphereGeometry(0.255, 18, 14), skin);
head.position.set(0, 0.92, -0.005); head.scale.set(0.93, 1.12, 0.94); head.castShadow = true; torso.add(head);
const hairCap = new THREE.Mesh(new THREE.SphereGeometry(0.264, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.52), hair);
hairCap.position.set(0, 0.99, 0.015); torso.add(hairCap);
for (const x of [-0.09, 0.09]) {
  const eye = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 6), material(0x171d24, 0.7));
  eye.position.set(x, 0.92, -0.229); torso.add(eye);
}
const nose = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), skin);
nose.position.set(0, 0.855, -0.25); torso.add(nose);
function makeLimb(x, y, length, radius, mat, foot = false) {
  const pivot = new THREE.Group(); pivot.position.set(x, y, 0); fallbackVisual.add(pivot);
  const upper = new THREE.Mesh(new THREE.CapsuleGeometry(radius, length - radius * 2, 5, 10), mat);
  upper.position.y = -length / 2; upper.castShadow = true; pivot.add(upper);
  if (foot) {
    const shoe = addBox(pivot, 0, -length + 0.02, -0.13, 0.36, 0.2, 0.56, shoes);
    shoe.position.z = -0.16;
  } else {
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.125, 10, 8), skin);
    hand.position.y = -length - 0.055; pivot.add(hand);
  }
  return pivot;
}
const armL = makeLimb(-0.49, 1.74, 0.78, 0.14, jacket);
const armR = makeLimb(0.49, 1.74, 0.78, 0.14, jacket);
const legL = makeLimb(-0.21, 0.91, 0.9, 0.17, pants, true);
const legR = makeLimb(0.21, 0.91, 0.9, 0.17, pants, true);
const backpack = addBox(torso, 0, 0.05, 0.26, 0.42, 0.58, 0.2, jacketDark);
backpack.position.z = 0.24;


let riggedCharacter = null;
let riggedBones = {};
let riggedRest = {};
function findBone(root, fragment) {
  let found = null;
  root.traverse(node => { if (!found && node.isBone && node.name.includes(fragment)) found = node; });
  return found;
}
let characterReady = false;
let worldReady = false;
function finishBoot() {
  if (!worldReady || !characterReady) return;
  const loaded = window.__neonJasonStatus === 'loaded';
  setLoading(100, loaded ? 'VICE COAST GOTOWE' : 'VICE COAST GOTOWE • TRYB ZAPASOWY');

  // Always return to a visible title screen after boot. This guards against
  // stale UI state or a previous session leaving the 3D world visible alone.
  state = 'menu';
  ui.menu.classList.remove('is-hidden');
  ui.menu.style.display = 'block';
  ui.menu.style.visibility = 'visible';
  ui.menu.style.opacity = '1';
  ui.menu.style.pointerEvents = 'auto';
  ui.menu.style.zIndex = '50';
  ui.hud.classList.add('is-hidden');
  ui.mobile.classList.add('is-hidden');
  ui.pause.classList.add('is-hidden');
  setTimeout(() => ui.loading.classList.add('done'), 350);
}
function loadJasonCharacter() {
  const loader = new GLTFLoader();
  const modelUrl = new URL('../assets/grand_theft_auto_vi_-_jason_duval_model_rip.glb', import.meta.url).href;
  window.__neonJasonStatus = 'loading';
  loader.load(modelUrl, gltf => {
    const model = gltf.scene;
    model.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(model);
    const center = bounds.getCenter(new THREE.Vector3());
    const height = Math.max(0.01, bounds.max.y - bounds.min.y);
    const scale = 3.15 / height;

    // Keep scale/heading on a wrapper so the skin and its skeleton share one transform.
    const characterRoot = new THREE.Group();
    characterRoot.scale.setScalar(scale);
    characterRoot.rotation.y = Math.PI;
    model.position.set(-center.x, -bounds.min.y, -center.z);
    model.traverse(node => {
      if (!node.isMesh) return;
      node.castShadow = true;
      node.receiveShadow = true;
      node.frustumCulled = true;
      if (node.material) {
        const materials = Array.isArray(node.material) ? node.material : [node.material];
        for (const mat of materials) {
          if ('roughness' in mat && mat.roughness < 0.32) mat.roughness = 0.48;
          if ('metalness' in mat && mat.metalness > 0.72) mat.metalness = 0.5;
          mat.needsUpdate = true;
        }
      }
    });
    characterRoot.add(model);
    player.add(characterRoot);
    fallbackVisual.visible = false;
    riggedCharacter = characterRoot;

    // Names are matched by fragments because the GLB exporter appends numeric suffixes.
    const boneKeys = {
      pelvis: 'Bip01_Pelvis',
      leftClavicle: 'Bip01_L_Clavicle',
      rightClavicle: 'Bip01_R_Clavicle',
      leftUpperArm: 'Bip01_L_UpperArm',
      rightUpperArm: 'Bip01_R_UpperArm',
      leftForearm: 'Bip01_L_Forearm',
      rightForearm: 'Bip01_R_Forearm',
      leftThigh: 'Bip01_L_Thigh',
      rightThigh: 'Bip01_R_Thigh',
      leftCalf: 'Bip01_L_Calf',
      rightCalf: 'Bip01_R_Calf',
      leftFoot: 'Bip01_L_Foot',
      rightFoot: 'Bip01_R_Foot',
      spine: 'Bip01_Spine2',
      neck: 'Bip01_Neck1',
      head: 'Bip01_Head1'
    };
    for (const [key, fragment] of Object.entries(boneKeys)) {
      const bone = findBone(model, fragment);
      if (bone) {
        riggedBones[key] = bone;
        riggedRest[key] = bone.quaternion.clone();
      }
    }
    const missingBones = Object.keys(boneKeys).filter(key => !riggedBones[key]);
    window.__neonJasonStatus = 'loaded';
    window.__neonJasonProgress = 100;
    console.info('[NEON DISTRICT] Jason rig:', {
      source: modelUrl,
      height: height.toFixed(2),
      animatedBones: Object.keys(riggedBones),
      missingBones
    });
    if (missingBones.length) console.warn('[NEON DISTRICT] Missing rig bones:', missingBones);
    characterReady = true;
    finishBoot();
  }, progress => {
    if (progress.total > 0) {
      window.__neonJasonProgress = Math.round(progress.loaded / progress.total * 100);
      setLoading(Math.min(98, 88 + window.__neonJasonProgress * 0.1), 'ŁADOWANIE MODELU JASONA...');
    } else {
      setLoading(90, 'ŁADOWANIE MODELU JASONA...');
    }
  }, error => {
    window.__neonJasonStatus = 'error';
    window.__neonJasonError = String(error);
    console.error('[NEON DISTRICT] Jason GLB failed to load:', error);
    fallbackVisual.visible = true;
    characterReady = true;
    finishBoot();
  });
}
const poseEuler = new THREE.Euler(0, 0, 0, 'XYZ');
const poseQuaternion = new THREE.Quaternion();
function updateRiggedAnimation(moving, running, phase) {
  if (!riggedCharacter) return;
  const cycle = Math.sin(phase);
  const opposite = Math.sin(phase + Math.PI);
  const swing = moving ? cycle * (running ? 0.48 : 0.32) : Math.sin(phase * 0.5) * 0.008;
  const setBone = (key, x = 0, y = 0, z = 0) => {
    const bone = riggedBones[key];
    const rest = riggedRest[key];
    if (!bone || !rest) return;
    poseEuler.set(x, y, z, 'XYZ');
    poseQuaternion.setFromEuler(poseEuler);
    bone.quaternion.copy(rest).multiply(poseQuaternion);
  };

  // In this GLB the upper/lower limb segments extend along local +X.
  // Y rotates them through the walk plane; Z bends elbows and knees.
  setBone('leftClavicle', 0, moving ? 0.025 : 0.008, 0.012);
  setBone('rightClavicle', 0, moving ? -0.025 : -0.008, -0.012);
  setBone('leftUpperArm', 0, swing, 0.018);
  setBone('rightUpperArm', 0, -swing, -0.018);
  setBone('leftForearm', 0, 0, moving ? 0.1 + Math.max(0, -cycle) * (running ? 0.42 : 0.28) : 0.035);
  setBone('rightForearm', 0, 0, moving ? 0.1 + Math.max(0, cycle) * (running ? 0.42 : 0.28) : 0.035);
  setBone('leftThigh', 0, -swing * 0.92, 0);
  setBone('rightThigh', 0, swing * 0.92, 0);
  setBone('leftCalf', 0, 0, moving ? Math.max(0, -cycle) * (running ? 0.62 : 0.42) : 0.012);
  setBone('rightCalf', 0, 0, moving ? Math.max(0, cycle) * (running ? 0.62 : 0.42) : 0.012);
  setBone('leftFoot', 0, 0, moving ? Math.max(0, cycle) * 0.12 : 0);
  setBone('rightFoot', 0, 0, moving ? Math.max(0, opposite) * 0.12 : 0);
  setBone('pelvis', 0, moving ? Math.sin(phase * 2) * 0.018 : 0, moving ? Math.sin(phase) * 0.012 : 0);
  setBone('spine', 0, moving ? Math.sin(phase * 2) * 0.012 : 0, moving ? -0.018 : 0);
  setBone('neck', 0, Math.sin(phase * 0.45) * 0.008, 0);
  setBone('head', Math.sin(phase * 0.5) * 0.008, Math.sin(phase * 0.35) * 0.012, 0);
}
loadJasonCharacter();
// Five glowing delivery beacons create a simple free-roam activity
setLoading(77, 'ROZMIESZCZANIE ZADAŃ...');
const parcelPoints = [
  { x: 0, z: -64, name: 'OCEAN DRIVE' },
  { x: 64, z: 0, name: 'PALM AVENUE' },
  { x: 120, z: 60, name: 'NEON MARKET' },
  { x: -60, z: 120, name: 'OLD HARBOR' },
  { x: -120, z: -60, name: 'NORTH POINT' }
];
function createParcel(point, index) {
  const group = new THREE.Group(); group.position.set(point.x, 0, point.z); scene.add(group);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.35, 0.075, 8, 32), mats.cyanGlow);
  ring.rotation.x = Math.PI / 2; ring.position.y = 0.12; group.add(ring);
  const diamond = new THREE.Mesh(new THREE.OctahedronGeometry(0.58, 0), index % 2 ? mats.pinkGlow : mats.cyanGlow);
  diamond.position.y = 1.25; diamond.castShadow = true; group.add(diamond);
  const halo = new THREE.Mesh(new THREE.TorusGeometry(0.82, 0.035, 6, 28), mats.warmGlow);
  halo.position.y = 1.25; halo.rotation.x = Math.PI / 2; group.add(halo);
  return { group, diamond, halo, point, collected: false, phase: index * 1.7 };
}
parcelPoints.forEach((point, index) => parcels.push(createParcel(point, index)));
let deliveries = 0;
function updateObjective() {
  ui.objective.textContent = deliveries >= parcels.length
    ? 'Trasa ukończona. Odkrywaj miasto dalej.'
    : `Odbierz przesyłkę ${deliveries + 1}/${parcels.length} — ${parcelPoints[deliveries].name}.`;
}
updateObjective();

setLoading(88, 'URUCHAMIANIE SYSTEMÓW...');

// Input
let yaw = 0, pitch = -0.08, verticalVelocity = 0, onGround = true, walkPhase = 0;
let dragging = false, previousPointer = { x: 0, y: 0 };
function releaseKeys() { for (const key of Object.keys(keys)) keys[key] = false; }
window.addEventListener('keydown', e => {
  const key = e.key.toLowerCase();
  if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(key)) e.preventDefault();
  keys[key] = true;
  if (e.key === 'Escape' && state === 'playing') pauseGame();
  else if (e.key === 'Escape' && state === 'paused') resumeGame();
  if ((key === 'e' || key === 'f') && state === 'playing') interact();
  if (key === 'p' && state === 'playing') pauseGame();
});
window.addEventListener('keyup', e => { keys[e.key.toLowerCase()] = false; });
window.addEventListener('blur', releaseKeys);

renderer.domElement.addEventListener('click', () => {
  if (state === 'playing' && !isTouch && document.pointerLockElement !== renderer.domElement) {
    renderer.domElement.requestPointerLock?.();
  }
});
document.addEventListener('mousemove', e => {
  if (document.pointerLockElement === renderer.domElement && state === 'playing') {
    yaw -= e.movementX * 0.0021;
    pitch = clamp(pitch - e.movementY * 0.0015, -0.38, 0.33);
  }
});
renderer.domElement.addEventListener('pointerdown', e => {
  if (e.pointerType === 'touch' && state === 'playing') {
    dragging = true; previousPointer.x = e.clientX; previousPointer.y = e.clientY;
    renderer.domElement.setPointerCapture?.(e.pointerId);
  }
});
renderer.domElement.addEventListener('pointermove', e => {
  if (dragging && e.pointerType === 'touch') {
    const dx = e.clientX - previousPointer.x, dy = e.clientY - previousPointer.y;
    yaw -= dx * 0.006;
    pitch = clamp(pitch - dy * 0.0035, -0.38, 0.33);
    previousPointer.x = e.clientX; previousPointer.y = e.clientY;
  }
});
for (const eventName of ['pointerup', 'pointercancel', 'lostpointercapture']) {
  renderer.domElement.addEventListener(eventName, () => { dragging = false; });
}
document.querySelectorAll('[data-key]').forEach(button => {
  const key = button.dataset.key;
  button.addEventListener('pointerdown', e => {
    e.preventDefault(); e.stopPropagation(); keys[key] = true;
    button.setPointerCapture?.(e.pointerId);
  });
  for (const eventName of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    button.addEventListener(eventName, () => { keys[key] = false; });
  }
});
$('mobile-interact').addEventListener('pointerdown', e => { e.preventDefault(); interact(); });

// Camera and character movement
function collides(x, z) {
  const radius = 0.62;
  for (const box of colliders) {
    if (x + radius > box.minX && x - radius < box.maxX && z + radius > box.minZ && z - radius < box.maxZ) return true;
  }
  return false;
}
const playerVelocity = new THREE.Vector3();
const desiredPlayerVelocity = new THREE.Vector3();
function updatePlayer(dt) {
  const forward = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
  const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
  const input = new THREE.Vector3();
  if (keys.w || keys.arrowup) input.add(forward);
  if (keys.s || keys.arrowdown) input.sub(forward);
  if (keys.d || keys.arrowright) input.add(right);
  if (keys.a || keys.arrowleft) input.sub(right);
  const hasInput = input.lengthSq() > 0.001;
  const running = !!keys.shift;
  desiredPlayerVelocity.set(0, 0, 0);
  if (hasInput) desiredPlayerVelocity.copy(input.normalize()).multiplyScalar(running ? 12.2 : 7.4);
  const acceleration = hasInput ? (running ? 24 : 19) : 15;
  playerVelocity.lerp(desiredPlayerVelocity, 1 - Math.exp(-acceleration * dt));

  const dx = playerVelocity.x * dt;
  const dz = playerVelocity.z * dt;
  const nextX = clamp(player.position.x + dx, -207, 207);
  if (!collides(nextX, player.position.z)) player.position.x = nextX;
  else playerVelocity.x = 0;
  const nextZ = clamp(player.position.z + dz, -207, 207);
  if (!collides(player.position.x, nextZ)) player.position.z = nextZ;
  else playerVelocity.z = 0;

  const speed = playerVelocity.length();
  const moving = speed > 0.32;
  const actuallyRunning = running && speed > 8.2;
  if (moving) {
    const targetRotation = Math.atan2(-playerVelocity.x, -playerVelocity.z);
    const deltaRotation = THREE.MathUtils.euclideanModulo(targetRotation - player.rotation.y + Math.PI, Math.PI * 2) - Math.PI;
    player.rotation.y += deltaRotation * (1 - Math.exp(-12 * dt));
    walkPhase += dt * (7.2 + speed * 0.58);
  } else {
    walkPhase += dt * 1.4;
  }
  const swing = moving ? Math.sin(walkPhase) * (actuallyRunning ? 0.88 : 0.62) : Math.sin(walkPhase) * 0.018;
  armL.rotation.x = swing; armR.rotation.x = -swing;
  legL.rotation.x = -swing; legR.rotation.x = swing;
  if (fallbackVisual.visible) torso.rotation.z = moving ? Math.sin(walkPhase) * 0.025 : Math.sin(walkPhase * 0.5) * 0.007;
  updateRiggedAnimation(moving, actuallyRunning, walkPhase);
  torso.position.y = 1.28 + (moving ? Math.abs(Math.sin(walkPhase * 2)) * 0.035 : Math.sin(walkPhase) * 0.008);
  if (keys[' '] && onGround) {
    verticalVelocity = 8.2; onGround = false;
  }
  verticalVelocity -= 21 * dt;
  player.position.y += verticalVelocity * dt;
  if (player.position.y <= 0) { player.position.y = 0; verticalVelocity = 0; onGround = true; }
}
const cameraTarget = new THREE.Vector3();
const desiredCamera = new THREE.Vector3();
const cameraDirection = new THREE.Vector3();
const cameraRaycaster = new THREE.Raycaster();
const cameraHit = new THREE.Vector3();
const cameraBounds = new THREE.Box3();
function updateCamera(dt) {
  cameraTarget.set(player.position.x, player.position.y + 1.55, player.position.z);
  const distance = 7.9;
  desiredCamera.set(
    cameraTarget.x + Math.sin(yaw) * distance + Math.cos(yaw) * 0.42,
    cameraTarget.y + 2.75 + pitch * 3.5,
    cameraTarget.z + Math.cos(yaw) * distance - Math.sin(yaw) * 0.42
  );
  cameraDirection.subVectors(desiredCamera, cameraTarget).normalize();
  const requestedDistance = cameraTarget.distanceTo(desiredCamera);
  cameraRaycaster.set(cameraTarget, cameraDirection);
  let safeDistance = requestedDistance;
  for (const building of colliders) {
    cameraBounds.min.set(building.minX, 0, building.minZ);
    cameraBounds.max.set(building.maxX, building.maxY || 100, building.maxZ);
    const hit = cameraRaycaster.ray.intersectBox(cameraBounds, cameraHit);
    if (hit) {
      const hitDistance = cameraTarget.distanceTo(hit);
      if (hitDistance > 0.35) safeDistance = Math.min(safeDistance, Math.max(2.25, hitDistance - 0.5));
    }
  }
  desiredCamera.copy(cameraTarget).addScaledVector(cameraDirection, safeDistance);
  camera.position.lerp(desiredCamera, 1 - Math.pow(0.00045, dt));
  camera.lookAt(cameraTarget);
}

function interact() {
  if (state !== 'playing') return;
  if (nearbyParcel && !nearbyParcel.collected) {
    nearbyParcel.collected = true;
    nearbyParcel.group.visible = false;
    deliveries++;
    money += 750;
    ui.money.textContent = formatMoney(money);
    notify('PRZESYŁKA DOSTARCZONA  +$750');
    updateObjective();
    saveGame();
    nearbyParcel = null;
    ui.prompt.classList.remove('visible');
  } else {
    notify('ROZEJRZYJ SIĘ ZA ŚWIETLNYM ZNACZNIKIEM');
  }
}
function updateParcels(dt) {
  nearbyParcel = null;
  let closest = 999;
  for (const parcel of parcels) {
    if (parcel.collected) continue;
    parcel.phase += dt;
    parcel.group.position.y = Math.sin(parcel.phase * 1.7) * 0.12;
    parcel.diamond.rotation.y += dt * 0.9;
    parcel.halo.rotation.z -= dt * 0.5;
    const distance = Math.hypot(player.position.x - parcel.point.x, player.position.z - parcel.point.z);
    if (distance < closest && distance < 4.5) { closest = distance; nearbyParcel = parcel; }
  }
  ui.prompt.classList.toggle('visible', !!nearbyParcel);
  if (nearbyParcel) ui.prompt.textContent = '[ E ]  ODBIERZ PRZESYŁKĘ';
}

// Minimal local save: player position, wallet and collected parcels
function saveGame() {
  try {
    localStorage.setItem('neon-district-save', JSON.stringify({
      x: player.position.x, z: player.position.z, money,
      collected: parcels.map(p => p.collected), deliveries
    }));
  } catch (error) { /* storage may be disabled */ }
}
function loadGame() {
  try {
    const data = JSON.parse(localStorage.getItem('neon-district-save') || 'null');
    if (!data) return false;
    const x = Number(data.x), z = Number(data.z);
    if (Number.isFinite(x) && Number.isFinite(z) && !collides(x, z)) {
      player.position.set(clamp(x, -207, 207), 0, clamp(z, -207, 207));
    }
    if (Number.isFinite(data.money)) money = Math.max(0, data.money);
    if (Array.isArray(data.collected)) parcels.forEach((p, i) => {
      p.collected = !!data.collected[i]; p.group.visible = !p.collected;
    });
    deliveries = parcels.filter(p => p.collected).length;
    ui.money.textContent = formatMoney(money);
    updateObjective();
    return true;
  } catch (error) { return false; }
}

// Minimap
const mapContext = ui.minimap.getContext('2d');
function drawMinimap() {
  const ctx = mapContext, size = ui.minimap.width, center = size / 2, scale = size / 440;
  ctx.clearRect(0, 0, size, size);
  ctx.fillStyle = 'rgba(5,13,22,.95)'; ctx.fillRect(0, 0, size, size);
  ctx.save(); ctx.translate(center, center); ctx.scale(scale, scale);
  ctx.fillStyle = '#34414a';
  for (let line = -180; line <= 180; line += 60) {
    ctx.fillRect(line - 4, -220, 8, 440); ctx.fillRect(-220, line - 4, 440, 8);
  }
  ctx.fillStyle = '#66717a';
  for (const b of buildingsForMap) ctx.fillRect(b.x - b.w / 2, b.z - b.d / 2, b.w, b.d);
  ctx.fillStyle = '#3a7560'; ctx.fillRect(14, 14, 32, 32);
  for (const p of parcels) {
    if (p.collected) continue;
    ctx.fillStyle = '#5ceaff'; ctx.beginPath(); ctx.arc(p.point.x, p.point.z, 2.8, 0, Math.PI * 2); ctx.fill();
  }
  for (const car of traffic) {
    const c = car.root.position;
    ctx.fillStyle = '#ffcb79'; ctx.fillRect(c.x - 1.2, c.z - 1.2, 2.4, 2.4);
  }
  ctx.rotate(-player.rotation.y);
  ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(player.position.x, player.position.z, 3.8, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#60edff'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(player.position.x, player.position.z - 9); ctx.lineTo(player.position.x - 4, player.position.z + 4); ctx.lineTo(player.position.x + 4, player.position.z + 4); ctx.closePath(); ctx.stroke();
  ctx.restore();
  const px = player.position.x, pz = player.position.z;
  ui.district.textContent = pz < -85 ? 'NORTH POINT' : px > 85 ? 'NEON STRIP' : px < -85 ? 'OLD HARBOR' : pz > 85 ? 'PALM COAST' : 'DOWNTOWN';
}

// Time and city lighting
function updateTime(dt) {
  elapsed += dt;
  const totalMinutes = (21 * 60 + 34 + elapsed * 0.42) % 1440;
  const hours = Math.floor(totalMinutes / 60), minutes = Math.floor(totalMinutes % 60);
  if (elapsed - gameClockUpdate > 0.35) {
    ui.clock.textContent = String(hours).padStart(2, '0') + ':' + String(minutes).padStart(2, '0');
    gameClockUpdate = elapsed;
  }
  const daylight = clamp((Math.sin(((totalMinutes / 60) - 6) / 12 * Math.PI) + 0.12) / 0.8, 0, 1);
  scene.background.copy(nightColor).lerp(dayColor, daylight * 0.78);
  scene.fog.color.copy(scene.background);
  sun.intensity = 0.24 + daylight * 1.18;
  hemi.intensity = 1.18 + daylight * 0.72;
  moonFill.intensity = 0.48 + (1 - daylight) * 0.92;
  renderer.toneMappingExposure = 1.2 + daylight * 0.16;
}

// Interface and state
function showHUD(show) {
  ui.hud.classList.toggle('is-hidden', !show);
  ui.mobile.classList.toggle('is-hidden', !show || !isTouch);
}
function startGame(continueExisting = false) {
  if (continueExisting) loadGame();
  state = 'playing';
  ui.menu.classList.add('is-hidden');
  const recoveryMenu = document.getElementById('menu-recovery');
  if (recoveryMenu) recoveryMenu.style.display = 'none';
  ui.pause.classList.add('is-hidden');
  ui.settings.classList.remove('open');
  showHUD(true);
  if (!isTouch) renderer.domElement.requestPointerLock?.();
  notify(continueExisting ? 'WITAJ PONOWNIE W VICE COAST' : 'VICE COAST CZEKA. RUSZAJ W MIASTO.');
}
function pauseGame() {
  if (state !== 'playing') return;
  state = 'paused'; releaseKeys(); saveGame();
  document.exitPointerLock?.();
  ui.pause.classList.remove('is-hidden');
}
function resumeGame() {
  if (state !== 'paused') return;
  state = 'playing'; ui.pause.classList.add('is-hidden');
  if (!isTouch) renderer.domElement.requestPointerLock?.();
}
function returnToTitle() {
  saveGame(); state = 'menu'; releaseKeys();
  document.exitPointerLock?.();
  ui.pause.classList.add('is-hidden'); ui.menu.classList.remove('is-hidden');
  showHUD(false);
}
$('new-game').addEventListener('click', () => {
  money = 2500; deliveries = 0; elapsed = 0; gameClockUpdate = 0; mapUpdate = 0;
  yaw = 0; pitch = -0.08; verticalVelocity = 0; onGround = true;
  player.rotation.y = 0;
  try { localStorage.removeItem('neon-district-save'); } catch (error) { /* storage may be disabled */ }
  player.position.set(0, 0, 0);
  playerVelocity.set(0, 0, 0);
  parcels.forEach(p => { p.collected = false; p.group.visible = true; });
  ui.money.textContent = formatMoney(money); updateObjective(); startGame(false);
});
$('continue-game').addEventListener('click', () => startGame(true));
$('resume-game').addEventListener('click', resumeGame);
$('back-to-title').addEventListener('click', returnToTitle);
$('open-settings').addEventListener('click', () => ui.settings.classList.add('open'));
$('close-settings').addEventListener('click', () => ui.settings.classList.remove('open'));
$('quality-select').addEventListener('change', e => {
  settings.quality = e.target.value;
  const ratio = settings.quality === 'high' ? 1.8 : settings.quality === 'performance' ? 1 : 1.35;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, ratio));
  renderer.setSize(innerWidth, innerHeight);
  sun.shadow.mapSize.setScalar(settings.quality === 'high' ? 1536 : settings.quality === 'performance' ? 512 : 1024);
  sun.shadow.map?.dispose(); sun.shadow.map = null;
});
$('shadows-toggle').addEventListener('change', e => {
  settings.shadows = e.target.checked; renderer.shadowMap.enabled = settings.shadows;
  sun.castShadow = settings.shadows;
});
$('traffic-toggle').addEventListener('change', e => {
  settings.traffic = e.target.checked; traffic.forEach(car => car.root.visible = settings.traffic);
});

// Main loop
function updateWorld(dt) {
  if (state === 'playing') {
    updatePlayer(dt);
    updateCamera(dt);
    updateParcels(dt);
  } else if (state === 'menu') {
    const t = performance.now() * 0.000075;
    camera.position.set(72 + Math.sin(t) * 40, 35 + Math.sin(t * 0.8) * 5, 76 + Math.cos(t) * 42);
    camera.lookAt(12, 11, 12);
  }
  if (state !== 'paused') {
    for (const car of traffic) {
      car.coord += car.direction * car.speed * dt;
      if (car.coord > 214) car.coord = -214;
      if (car.coord < -214) car.coord = 214;
      positionCar(car);
    }
  }
  // Beacons keep a gentle pulse even when the menu is open.
  for (const parcel of parcels) {
    if (!parcel.collected) {
      parcel.diamond.rotation.y += dt * 0.4;
      parcel.halo.rotation.z -= dt * 0.2;
    }
  }
  updateTime(dt);
  if (toastTimer > 0) {
    toastTimer -= dt;
    if (toastTimer <= 0) ui.toast.classList.remove('visible');
  }
  if (elapsed - mapUpdate > 0.12) {
    drawMinimap(); mapUpdate = elapsed;
  }
}
function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.04);
  updateWorld(dt);
  renderer.render(scene, camera);
}
window.addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, settings.quality === 'performance' ? 1 : settings.quality === 'high' ? 1.8 : 1.35));
});
window.addEventListener('beforeunload', saveGame);

drawMinimap();
setLoading(88, 'ŁADOWANIE MODELU JASONA...');
worldReady = true;
finishBoot();
animate();
