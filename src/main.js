import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';
import { GLTFLoader } from 'https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/loaders/GLTFLoader.js';

/*
 * NEON DISTRICT 3.0
 * One menu, one game-state controller, one camera rig.
 * Optimised for touch devices; the Jason GLB is loaded asynchronously.
 */
const $ = id => document.getElementById(id);
const ui = {
  canvas: $('world-canvas'), loading: $('loading'), loadingBar: $('loading-bar'),
  loadingLabel: $('loading-label'), menu: $('main-menu'), settings: $('settings-panel'),
  pause: $('pause-screen'), hud: $('hud'), mobile: $('mobile-controls'),
  minimap: $('minimap'), clock: $('game-clock'), money: $('money-value'),
  objective: $('objective-text'), energy: $('energy-value'), energyFill: $('energy-fill'),
  district: $('map-district'), prompt: $('interaction-prompt'), toast: $('toast'),
  fatal: $('fatal-error'), fatalMessage: $('fatal-message')
};
const mobile = matchMedia('(pointer:coarse)').matches || innerWidth <= 800;
const clamp = THREE.MathUtils.clamp;
const lerp = THREE.MathUtils.lerp;
const state = { screen: 'menu', time: 0, money: 2500, deliveries: 0, energy: 100, yaw: 0, pitch: -0.07, vertical: 0, grounded: true, phase: 0, toast: 0, mapTick: 0, dragging: false, lastX: 0, lastY: 0 };
const keys = Object.create(null);
const colliders = [];
const buildings = [];
const cars = [];
const parcels = [];
let rig = null;
let rigBones = {};
let rigRest = {};
let characterLoaded = false;
let worldReady = false;
let renderer, scene, camera, sun, hemi, clock;
let player, fallback, torso, armL, armR, legL, legR;
let playerVelocity = new THREE.Vector3();
let desiredVelocity = new THREE.Vector3();
const cameraTarget = new THREE.Vector3();
const desiredCamera = new THREE.Vector3();
const cameraDirection = new THREE.Vector3();
const cameraRay = new THREE.Raycaster();
const cameraBox = new THREE.Box3();
const cameraHit = new THREE.Vector3();
let mapContext;

function setLoading(value, label) {
  ui.loadingBar.style.width = value + '%';
  if (label) ui.loadingLabel.textContent = label;
}
function showFatal(message) {
  ui.fatalMessage.textContent = message || 'Sprawdź połączenie z internetem i odśwież stronę.';
  ui.fatal.classList.remove('is-hidden');
  ui.loading.classList.add('done');
}
function notify(message) {
  ui.toast.textContent = message;
  ui.toast.classList.add('visible');
  state.toast = 2.8;
}
function formatMoney(value) {
  return '$' + Math.round(value).toLocaleString('en-US');
}
function hideLoading() {
  setLoading(100, 'VICE COAST GOTOWE');
  window.setTimeout(() => ui.loading.classList.add('done'), 420);
}

function initRenderer() {
  renderer = new THREE.WebGLRenderer({
    canvas: ui.canvas, antialias: !mobile, alpha: false,
    powerPreference: 'high-performance', stencil: false
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, mobile ? 1.25 : 1.75));
  renderer.setSize(innerWidth, innerHeight, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.18;
  renderer.shadowMap.enabled = !mobile;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0d1b2b);
  scene.fog = new THREE.Fog(0x0d1b2b, 100, 430);
  camera = new THREE.PerspectiveCamera( sixtyFov(), innerWidth / innerHeight, 0.1, 650 );
  camera.position.set(76, 43, 82);
  camera.lookAt(12, 12, 12);
  hemi = new THREE.HemisphereLight(0x91c5df, 0x18202a, 1.42);
  scene.add(hemi);
  sun = new THREE.DirectionalLight(0xffd0a0, 1.45);
  sun.position.set(-85, 125, 45);
  sun.castShadow = !mobile;
  sun.shadow.mapSize.set(mobile ? 512 : 1024, mobile ? 512 : 1024);
  sun.shadow.camera.left = -175; sun.shadow.camera.right = 175;
  sun.shadow.camera.top = 175; sun.shadow.camera.bottom = -175;
  sun.shadow.camera.near = 10; sun.shadow.camera.far = 280;
  sun.shadow.bias = -0.00035;
  scene.add(sun);
  const moon = new THREE.DirectionalLight(0x76b8e4, 0.62);
  moon.position.set(95, 55, -110); scene.add(moon);
  const ambient = new THREE.PointLight(0x4ba7cf, 42, 170, 2);
  ambient.position.set(12, 17, 15); scene.add(ambient);
}
function sixtyFov() { return 61; }

function mat(color, roughness = 0.8, metalness = 0.08, extra = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
}
const M = {
  asphalt: mat(0x18232e, 0.96), sidewalk: mat(0x68727a, 0.95),
  concrete: mat(0x92979a, 0.93), curb: mat(0xa6a7a3, 0.9),
  dark: mat(0x172431, 0.62, 0.48), glass: mat(0x193b50, 0.2, 0.62, { transparent:true, opacity:0.88 }),
  trunk: mat(0x866c54, 0.96), leaves: mat(0x28634f, 0.96),
  roadLine: mat(0xe4ddca, 0.92), tire: mat(0x10151b, 0.98),
  cyan: mat(0x7de4ee, 0.28, 0.18, { emissive:0x1d94b2, emissiveIntensity:0.65 }),
  amber: mat(0xffcf91, 0.28, 0.12, { emissive:0xff9a42, emissiveIntensity:0.85 }),
  pink: mat(0xff8ca4, 0.25, 0.2, { emissive:0xf04c82, emissiveIntensity:0.75 })
};
const windowGeo = new THREE.BoxGeometry(1.05, 1.25, 0.075);
const coolWindow = mat(0x91dff1, 0.22, 0.14, { emissive:0x319cbe, emissiveIntensity:0.92 });
const warmWindow = mat(0xffd8a2, 0.25, 0.08, { emissive:0xe98b3c, emissiveIntensity:0.86 });
function box(parent, x,y,z, w,h,d, material, shadow = true) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w,h,d), material);
  mesh.position.set(x,y,z);
  mesh.castShadow = shadow && !mobile;
  mesh.receiveShadow = !mobile;
  parent.add(mesh);
  return mesh;
}
function plane(parent, x,y,z, w,d, material, rotation = -Math.PI/2) {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w,d), material);
  mesh.rotation.x = rotation;
  mesh.position.set(x,y,z);
  mesh.receiveShadow = !mobile;
  parent.add(mesh);
  return mesh;
}
function addWindowInstances(group, records, material) {
  if (!records.length) return;
  const mesh = new THREE.InstancedMesh(windowGeo, material, records.length);
  records.forEach((m, i) => mesh.setMatrixAt(i, m));
  mesh.instanceMatrix.needsUpdate = true;
  mesh.castShadow = false; mesh.receiveShadow = false;
  group.add(mesh);
}
function makeBuilding(x,z,w,d,h,index,random) {
  const group = new THREE.Group();
  group.position.set(x,0,z);
  scene.add(group);

  // A varied pastel / glass palette inspired by coastal Florida architecture.
  const palettes = [
    [0xe1bda3,0x345665,0x182d3b],
    [0xd6c6a9,0x5b8583,0x263e48],
    [0xe6a99b,0x76505b,0x352d3b],
    [0xb7d0c8,0x315e68,0x1b3440],
    [0xe3d39d,0x9b6b55,0x3c3537],
    [0xb5c6dc,0x52667d,0x26384c],
    [0xd7b8cc,0x78566f,0x332c42],
    [0xe4c6a0,0x8f6951,0x40353a]
  ];
  const palette = palettes[index % palettes.length];
  const facade = mat(palette[0],0.7,0.12);
  const trim = mat(palette[1],0.62,0.24);
  const darkTrim = mat(palette[2],0.52,0.38);
  const style = index % 4;

  // Main mass, raised ground-floor plinth and roof cap.
  box(group,0,h/2,0,w,h,d,facade);
  box(group,0,1.05,0,w+0.42,2.1,d+0.42,trim,false);
  box(group,0,h+0.16,0,w+0.65,0.32,d+0.65,darkTrim,false);

  const floors = Math.max(2,Math.floor((h-3.5)/3.7));
  const colsX = Math.max(3,Math.floor(w/2.75));
  const colsZ = Math.max(3,Math.floor(d/2.75));
  const cool = [];
  const warm = [];
  const dummy = new THREE.Object3D();

  // Correctly spaced window grids on all four sides.
  for(let f=0;f<floors;f++) {
    const y = 3.0 + f*3.7;
    for(let face=0;face<4;face++) {
      const count = face<2 ? colsX : colsZ;
      for(let c=0;c<count;c++) {
        if(random()<0.1) continue;
        const t = count<=1 ? 0 : c/(count-1);
        const px = -w*0.39 + t*w*0.78;
        const pz = -d*0.39 + t*d*0.78;
        dummy.position.set(
          face<2 ? px : (face===2 ? w/2+0.07 : -w/2-0.07),
          y,
          face<2 ? (face===0 ? d/2+0.07 : -d/2-0.07) : pz
        );
        dummy.rotation.set(0,face===0?0:face===1?Math.PI:face===2?Math.PI/2:-Math.PI/2,0);
        dummy.updateMatrix();
        (random()>0.76 ? warm : cool).push(dummy.matrix.clone());
      }
    }
  }
  addWindowInstances(group,cool,coolWindow);
  addWindowInstances(group,warm,warmWindow);

  // Vertical Art-Deco ribs and facade framing.
  const ribCount = style===0 ? 5 : 3;
  for(let i=0;i<ribCount;i++) {
    const px = -w*0.39 + i*(w*0.78/Math.max(1,ribCount-1));
    box(group,px,h/2,d/2+0.14,0.16,h,0.16,trim,false);
    if(style===0 || style===2) {
      box(group,px,h/2,-d/2-0.14,0.16,h,0.16,trim,false);
    }
  }
  // Strong floor bands on lower coastal hotels and apartment blocks.
  if(style===1 || style===2) {
    for(let f=2;f<floors;f+=2) {
      const y = 2.3 + f*3.7;
      box(group,0,y,d/2+0.17,w*0.94,0.12,0.2,trim,false);
    }
  }

  // Distinct skyline silhouettes: stepped Deco crown, glass penthouse or rooftop terrace.
  if(style===0) {
    box(group,0,h+2.0,0,w*0.7,3.7,d*0.7,facade);
    box(group,0,h+4.0,0,w*0.75,0.22,d*0.75,trim,false);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.055,0.08,4.2,7),darkTrim);
    mast.position.set(0,h+6.9,0);group.add(mast);
  } else if(style===1) {
    box(group,0,h+0.9,0,w*0.84,1.45,d*0.84,facade);
    box(group,0,h+1.7,0,w*0.63,0.2,d*0.63,trim,false);
    box(group,0,h+2.55,0,w*0.43,1.55,d*0.43,facade);
  } else {
    box(group,0,h+0.55,0,w*0.78,0.72,d*0.78,trim,false);
    // Small rooftop equipment gives the silhouettes more depth.
    const ac = 1 + Math.floor(random()*2);
    for(let i=0;i<ac;i++) {
      const ax=(random()-.5)*w*.45;
      const az=(random()-.5)*d*.45;
      box(group,ax,h+1.15,az,1.45,0.95,1.15,darkTrim,false);
      box(group,ax,h+1.66,az,1.0,0.08,0.8,M.curb,false);
    }
  }

  // Ground-floor shop windows, entrance and a coloured awning.
  box(group,0,1.22,d/2+0.19,w*0.62,1.68,0.12,M.glass,false);
  box(group,0,2.12,d/2+0.27,w*0.68,0.12,0.18,trim,false);
  box(group,0,0.25,d/2+0.28,w*0.7,0.18,0.2,darkTrim,false);

  if(index%2===0) {
    const signCanvas=document.createElement('canvas');
    signCanvas.width=512;
    signCanvas.height=112;
    const ctx=signCanvas.getContext('2d');
    ctx.fillStyle='#101e29';
    ctx.fillRect(0,0,512,112);
    ctx.strokeStyle=index%4===0?'#72e7e8':'#f1a18e';
    ctx.lineWidth=7;
    ctx.strokeRect(5,5,502,102);
    ctx.fillStyle=ctx.strokeStyle;
    ctx.font='900 48px Arial';
    ctx.textAlign='center';
    ctx.textBaseline='middle';
    const names=['OCEAN HOTEL','PALM CLUB','VICE MOTORS','SUNSET BAR','COAST MARKET','MIRAGE'];
    ctx.fillText(names[Math.floor(index/2)%names.length],256,58,470);
    const tex=new THREE.CanvasTexture(signCanvas);
    tex.colorSpace=THREE.SRGBColorSpace;
    const sign=new THREE.Mesh(
      new THREE.PlaneGeometry(Math.min(12,w*0.78),1.55),
      new THREE.MeshBasicMaterial({map:tex,side:THREE.DoubleSide})
    );
    sign.position.set(0,4.0,d/2+0.31);
    group.add(sign);
  }

  // Awnings and narrow balconies give low-rise buildings a human scale.
  if(style===1 || style===3) {
    for(let floor=1;floor<Math.min(floors,5);floor++) {
      const y=2.8+floor*3.7;
      box(group,0,y,d/2+0.3,w*0.76,0.1,0.55,trim,false);
      box(group,0,y+0.18,d/2+0.55,w*0.76,0.08,0.08,darkTrim,false);
    }
  }

  colliders.push({
    minX:x-w/2-0.8,maxX:x+w/2+0.8,
    minZ:z-d/2-0.8,maxZ:z+d/2+0.8,
    maxY:h+9
  });
  buildings.push({x,z,w,d});
}

function seeded(seed) {
  let s=seed>>>0;
  return () => { s=(s*1664525+1013904223)>>>0;return s/4294967296; };
}
function createPalm(x,z,scale=1) {
  const group=new THREE.Group();group.position.set(x,0,z);scene.add(group);
  const trunk=new THREE.Mesh(new THREE.CylinderGeometry(.13*scale,.24*scale,5.1*scale,8),M.trunk);
  trunk.position.y=2.55*scale;trunk.castShadow=!mobile;group.add(trunk);
  const crown=new THREE.Vector3(0,5.05*scale,0);
  for(let i=0;i<7;i++){
    const a=i*Math.PI*2/7;
    const direction=new THREE.Vector3(Math.cos(a)*3.25*scale,-1.25*scale,Math.sin(a)*3.25*scale);
    const leaf=new THREE.Mesh(new THREE.CylinderGeometry(.025*scale,.11*scale,direction.length(),5),M.leaves);
    leaf.position.copy(crown).addScaledVector(direction,.5);
    leaf.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),direction.clone().normalize());
    leaf.castShadow=!mobile;group.add(leaf);
  }
}
function createLamp(x,z,index) {
  const g=new THREE.Group();g.position.set(x,0,z);scene.add(g);
  const pole=new THREE.Mesh(new THREE.CylinderGeometry(.07,.11,6.1,7),M.dark);pole.position.y=3.05;g.add(pole);
  box(g,.45,5.92,0,.95,.12,.13,M.dark,false);
  box(g,.84,5.8,0,.55,.18,.42,index%3===0?M.cyan:M.amber,false);
  const lampGlow=new THREE.Mesh(new THREE.SphereGeometry(.13,8,6),index%3===0?M.cyan:M.amber);
  lampGlow.position.set(.84,5.6,0);g.add(lampGlow);
}
function buildCity() {
  setLoading(12,'BUDOWANIE ULIC VICE COAST...');
  const crosswalkMatrices=[];
  const laneMatrices=[];
  const centerLineMatrices=[];
  plane(scene,0,-0.08,0,520,520,mat(0x667078,0.98));

  // Wider avenues, pale sidewalks, raised curbs and proper lane markings.
  for(let line=-180;line<=180;line+=60) {
    plane(scene,0,0.005,line,440,14.5,M.asphalt);
    plane(scene,line,0.006,0,14.5,440,M.asphalt);
    plane(scene,0,0.012,line+9.7,440,5.0,M.sidewalk);
    plane(scene,0,0.012,line-9.7,440,5.0,M.sidewalk);
    plane(scene,line+9.7,0.013,0,5.0,440,M.sidewalk);
    plane(scene,line-9.7,0.013,0,5.0,440,M.sidewalk);

    box(scene,0,0.11,line-7.35,440,0.2,0.28,M.curb,false);
    box(scene,0,0.11,line+7.35,440,0.2,0.28,M.curb,false);
    box(scene,line-7.35,0.11,0,0.28,0.2,440,M.curb,false);
    box(scene,line+7.35,0.11,0,0.28,0.2,440,M.curb,false);

    // Double amber centre lines and broken white lane guides.
    for(let p=-210;p<=210;p+=16) {
      for(const side of [-1,1]) {
        const a=new THREE.Object3D();
        a.position.set(p,0.028,line+side*6.45);
        a.updateMatrix();
        laneMatrices.push(a.matrix.clone());
        const b=new THREE.Object3D();
        b.position.set(line+side*6.45,0.028,p);
        b.rotation.y=Math.PI/2;
        b.updateMatrix();
        laneMatrices.push(b.matrix.clone());
      }
    }
    for(const side of [-1,1]) {
      const a=new THREE.Object3D();
      a.position.set(0,0.03,line+side*0.16);
      a.updateMatrix();
      centerLineMatrices.push(a.matrix.clone());
      const b=new THREE.Object3D();
      b.position.set(line+side*0.16,0.03,0);
      b.rotation.y=Math.PI/2;
      b.updateMatrix();
      centerLineMatrices.push(b.matrix.clone());
    }

    for(let p=-180;p<=180;p+=60) {
      for(let k=0;k<6;k++) {
        const markA=new THREE.Object3D();
        markA.position.set(line-4.1+k*1.65,0.035,p+10.2);
        markA.updateMatrix();
        crosswalkMatrices.push(markA.matrix.clone());
        const markB=new THREE.Object3D();
        markB.position.set(p+10.2,0.035,line-4.1+k*1.65);
        markB.rotation.y=Math.PI/2;
        markB.updateMatrix();
        crosswalkMatrices.push(markB.matrix.clone());
      }
    }
  }

  const stripeMesh=new THREE.InstancedMesh(new THREE.BoxGeometry(0.9,0.03,0.22),M.roadLine,crosswalkMatrices.length);
  crosswalkMatrices.forEach((matrix,i)=>stripeMesh.setMatrixAt(i,matrix));
  stripeMesh.instanceMatrix.needsUpdate=true;
  scene.add(stripeMesh);

  const laneMesh=new THREE.InstancedMesh(new THREE.BoxGeometry(5.2,0.025,0.13),M.roadLine,laneMatrices.length);
  laneMatrices.forEach((matrix,i)=>laneMesh.setMatrixAt(i,matrix));
  laneMesh.instanceMatrix.needsUpdate=true;
  scene.add(laneMesh);

  const yellowMaterial=mat(0xf0c66f,0.8,0.04);
  const yellowMesh=new THREE.InstancedMesh(new THREE.BoxGeometry(440,0.03,0.12),yellowMaterial,centerLineMatrices.length);
  centerLineMatrices.forEach((matrix,i)=>yellowMesh.setMatrixAt(i,matrix));
  yellowMesh.instanceMatrix.needsUpdate=true;
  scene.add(yellowMesh);

  // Dense mixed-use blocks: two or three different buildings per city block.
  const rand=seeded(281228);
  let index=0;
  for(let ix=-2;ix<=2;ix++) {
    for(let iz=-2;iz<=2;iz++) {
      if((ix===0&&iz===0)||(ix===-1&&iz===-1)) continue;
      const cx=ix*60+30;
      const cz=iz*60+30;
      const downtown=Math.max(0,3-Math.abs(ix)-Math.abs(iz));
      const lots=[
        {dx:-9,dz:-9,w:16.5,d:16.5,tall:true},
        {dx:10,dz:10,w:16.5,d:16.5,tall:false}
      ];
      if(index%4===0) lots.push({dx:-9,dz:10,w:14.5,d:15.5,tall:false});
      for(const lot of lots) {
        const height=lot.tall
          ? 27+rand()*26+downtown*8
          : 13+rand()*23+downtown*3;
        const w=lot.w+rand()*1.5;
        const d=lot.d+rand()*1.5;
        makeBuilding(cx+lot.dx+(rand()-.5)*1.2,cz+lot.dz+(rand()-.5)*1.2,w,d,height,index++,rand);
      }
    }
  }

  // A small urban square with a fountain, paths, seating and palms.
  const park=new THREE.Group();
  park.position.set(30,0,30);
  scene.add(park);
  plane(park,0,0.045,0,36,36,mat(0x356b58,0.98));
  plane(park,0,0.06,0,3.2,34,mat(0xd0c3ac,0.96));
  plane(park,0,0.061,0,34,3.2,mat(0xd0c3ac,0.96));

  const basin=new THREE.Mesh(new THREE.CylinderGeometry(4.1,4.45,0.58,28),mat(0x71858c,0.35,0.55));
  basin.position.y=0.32;
  park.add(basin);
  const water=new THREE.Mesh(
    new THREE.CylinderGeometry(3.65,3.65,0.1,32),
    new THREE.MeshStandardMaterial({color:0x26a9c2,emissive:0x075c73,emissiveIntensity:0.75,metalness:0.48,roughness:0.18})
  );
  water.position.y=0.67;
  park.add(water);
  const core=new THREE.Mesh(new THREE.CylinderGeometry(0.65,0.95,1.6,14),M.concrete);
  core.position.y=1.45;
  park.add(core);

  for(let i=0;i<4;i++) {
    const a=i*Math.PI/2;
    createPalm(30+Math.cos(a)*13,30+Math.sin(a)*13,0.84);
    const bench=new THREE.Group();
    bench.position.set(30+Math.cos(a)*8,0,30+Math.sin(a)*8);
    bench.rotation.y=-a;
    const wood=mat(0x986c4c,0.85,0.04);
    box(bench,0,0.62,0,2.2,0.16,0.58,wood,false);
    box(bench,0,1.15,-0.23,2.2,0.85,0.13,wood,false);
    for(const side of [-1,1]) box(bench,side*0.78,0.3,0,0.13,0.62,0.48,M.dark,false);
    park.add(bench);
  }

  // Palm-lined boulevards and landscaped corners.
  for(let p=-150;p<=150;p+=60) {
    createPalm(-69,p,0.9);
    createPalm(69,p,0.9);
    createPalm(p,-69,0.86);
    createPalm(p,69,0.86);
  }
  for(const [x,z,r] of [[-90,-89,0.9],[90,-89,1],[-90,90,0.95],[90,90,1],[-30,150,0.9],[150,-30,0.9],[-150,30,0.9]]) {
    createPalm(x,z,r);
  }

  let lampIndex=0;
  for(let line=-120;line<=120;line+=60) {
    for(let p=-120;p<=120;p+=60) {
      createLamp(line+10,p+12,lampIndex++);
      createLamp(p+12,line-10,lampIndex++);
    }
  }

  // Warm pools of light around the main streets instead of an unlit flat grid.
  for(const [x,z] of [[-110,-48],[-50,12],[12,-110],[72,-48],[-48,72],[110,52],[12,132],[132,-130]]) {
    const light=new THREE.PointLight(0xffd0a0,mobile?12:24,mobile?25:38,1.8);
    light.position.set(x,5.2,z);
    scene.add(light);
  }
}

function createCar(color,index) {
  const root=new THREE.Group();
  const paint=mat(color,.34,.7);
  box(root,0,.72,0,2.1,.62,4.25,paint);
  box(root,0,1.1,-1.28,1.95,.2,1.55,paint);
  box(root,0,1.31,.25,1.68,.78,2.1,M.glass,false);
  box(root,0,1.72,.25,1.58,.08,1.98,M.dark,false);
  for(const x of [-.82,.82]){
    box(root,x,.73,-2.12,.2,.2,.12,M.amber,false);
    box(root,x,.73,2.12,.2,.2,.12,M.pink,false);
  }
  for(const x of [-1,1])for(const z of [-1,1]){
    const wheel=new THREE.Mesh(new THREE.CylinderGeometry(.42,.42,.24,12),M.tire);
    wheel.rotation.z=Math.PI/2;wheel.position.set(x*1.02,.43,z*1.35);root.add(wheel);
  }
  scene.add(root);
  return {root,index,speed:7.5+(index%4)*2.1,axisX:index%2===0,direction:index%3===0?-1:1,road:(index%5-2)*60,coord:((index*47)%340)-170,lane:index%2?3.2:-3.2};
}
function positionCar(car) {
  if(car.axisX){
    car.root.position.set(car.coord,0,car.road+car.lane);
    car.root.rotation.y=car.direction>0?-Math.PI/2:Math.PI/2;
  }else{
    car.root.position.set(car.road+car.lane,0,car.coord);
    car.root.rotation.y=car.direction>0?Math.PI:0;
  }
}
function buildTraffic() {
  const colors=[0x9a263d,0x273f59,0xb7b7b0,0x17222f,0x947348,0x3e6570,0x553b5e,0x8e998a];
  for(let i=0;i<8;i++){const c=createCar(colors[i],i);cars.push(c);positionCar(c);}
}

function makeLimb(parent,x,y,length,radius,material,foot=false) {
  const pivot=new THREE.Group();pivot.position.set(x,y,0);parent.add(pivot);
  const mesh=new THREE.Mesh(new THREE.CapsuleGeometry(radius,length-radius*2,5,10),material);
  mesh.position.y=-length/2;mesh.castShadow=!mobile;pivot.add(mesh);
  if(foot){
    const shoe=box(pivot,0,-length+.04,-.15,.34,.18,.53,mat(0x0b121a,.65,.25));
    shoe.position.z=-.17;
  }else{
    const hand=new THREE.Mesh(new THREE.SphereGeometry(.12,10,8),mat(0xc58a6a,.82));
    hand.position.y=-length-.04;pivot.add(hand);
  }
  return pivot;
}
function buildFallbackPlayer() {
  fallback=new THREE.Group();player.add(fallback);
  const skin=mat(0xc58a6a,.85),jacket=mat(0x253d52,.68,.18),pants=mat(0x202632,.88,.08),hair=mat(0x171a20,.85);
  torso=new THREE.Group();torso.position.y=1.18;fallback.add(torso);
  const chest=new THREE.Mesh(new THREE.CapsuleGeometry(.36,.44,6,12),jacket);
  chest.scale.set(1,1.06,.76);chest.position.y=.18;chest.castShadow=!mobile;torso.add(chest);
  box(torso,0,.12,-.275,.12,.68,.04,M.cyan,false);
  const neck=new THREE.Mesh(new THREE.CylinderGeometry(.1,.12,.19,10),skin);neck.position.y=.65;torso.add(neck);
  const head=new THREE.Mesh(new THREE.SphereGeometry(.255,18,14),skin);
  head.position.set(0,.92,0);head.scale.set(.93,1.12,.95);torso.add(head);
  const hairCap=new THREE.Mesh(new THREE.SphereGeometry(.265,16,10,0,Math.PI*2,0,Math.PI*.55),hair);
  hairCap.position.set(0,.99,.015);torso.add(hairCap);
  for(const x of [-.09,.09]){
    const eye=new THREE.Mesh(new THREE.SphereGeometry(.022,8,6),mat(0x171d24));eye.position.set(x,.92,-.23);torso.add(eye);
  }
  armL=makeLimb(fallback,-.49,1.68,.78,.14,jacket);
  armR=makeLimb(fallback,.49,1.68,.78,.14,jacket);
  legL=makeLimb(fallback,-.21,.88,.9,.17,pants,true);
  legR=makeLimb(fallback,.21,.88,.9,.17,pants,true);
}
function findBone(root,parts) {
  let result=null;
  root.traverse(n=>{
    if(result||!n.isBone)return;
    const name=n.name.toLowerCase();
    if(parts.some(p=>name.includes(p)))result=n;
  });
  return result;
}
function loadJason() {
  const loader=new GLTFLoader();
  const url=new URL('../assets/grand_theft_auto_vi_-_jason_duval_model_rip.glb',import.meta.url).href;
  loader.load(url,gltf=>{
    try {
    const model=gltf.scene;
    model.updateMatrixWorld(true);
    const bounds=new THREE.Box3().setFromObject(model);
    const center=bounds.getCenter(new THREE.Vector3());
    const height=bounds.max.y-bounds.min.y;
    if(!Number.isFinite(height)||height<.1)throw new Error('Model Jasona ma nieprawidłowe wymiary.');
    const wrapper=new THREE.Group();
    wrapper.scale.setScalar(1.88/height);
    wrapper.rotation.y=Math.PI;
    model.position.set(-center.x,-bounds.min.y,-center.z);
    model.traverse(node=>{
      if(!node.isMesh)return;
      node.castShadow=!mobile;node.receiveShadow=!mobile;
      if(node.material){
        const list=Array.isArray(node.material)?node.material:[node.material];
        list.forEach(m=>{if('roughness'in m&&m.roughness<.3)m.roughness=.45;m.needsUpdate=true;});
      }
    });
    wrapper.add(model);player.add(wrapper);
    rig=wrapper;fallback.visible=false;
    rigBones={
      leftArm:findBone(wrapper,['l_upperarm','leftupperarm','l_arm']),
      rightArm:findBone(wrapper,['r_upperarm','rightupperarm','r_arm']),
      leftLeg:findBone(wrapper,['l_thigh','leftthigh']),
      rightLeg:findBone(wrapper,['r_thigh','rightthigh']),
      spine:findBone(wrapper,['spine1','spine_01'])
    };
    rigRest={};
    Object.entries(rigBones).forEach(([key,bone])=>{if(bone)rigRest[key]={x:bone.rotation.x,y:bone.rotation.y,z:bone.rotation.z};});
    characterLoaded=true;
    notify('JASON DUVAL GOTOWY');
    } catch(error) {
      console.error('Jason model setup failed',error);
      characterLoaded=false;
      if(fallback)fallback.visible=true;
    }
  },progress=>{
    if(progress.total)setLoading(19+Math.round(progress.loaded/progress.total*21),'ŁADOWANIE MODELU JASONA...');
  },error=>{
    console.warn('Jason GLB failed to load; using fallback character.',error);
    characterLoaded=false;
  });
}
function buildPlayer() {
  setLoading(43,'PRZYGOTOWYWANIE POSTACI...');
  player=new THREE.Group();scene.add(player);
  player.position.set(0,0,0);
  buildFallbackPlayer();
  loadJason();
}

const parcelPoints=[
  {x:0,z:90,name:'OCEAN DRIVE'},
  {x:90,z:0,name:'NEON STRIP'},
  {x:-90,z:0,name:'OLD HARBOR'},
  {x:0,z:-90,name:'NORTH POINT'},
  {x:150,z:90,name:'PALM COAST'}
];
function createParcel(point,index) {
  const group=new THREE.Group();group.position.set(point.x,0,point.z);scene.add(group);
  const diamond=new THREE.Mesh(new THREE.OctahedronGeometry(.66,0),M.cyan);diamond.position.y=1.35;
  group.add(diamond);
  const halo=new THREE.Mesh(new THREE.TorusGeometry(.78,.035,6,28),M.amber);
  halo.position.y=.3;halo.rotation.x=Math.PI/2;group.add(halo);
  const beam=new THREE.Mesh(new THREE.CylinderGeometry(.035,.035,2.8,6),new THREE.MeshBasicMaterial({color:0x72e9fa,transparent:true,opacity:.18}));
  beam.position.y=1.5;group.add(beam);
  return {group,diamond,halo,point,collected:false,phase:index*1.6};
}
function buildParcels() {
  parcelPoints.forEach((p,i)=>parcels.push(createParcel(p,i)));
}

function collides(x,z) {
  const r=.68;
  return colliders.some(b=>x+r>b.minX&&x-r<b.maxX&&z+r>b.minZ&&z-r<b.maxZ);
}
function cameraForPlayer(dt,snap=false) {
  cameraTarget.set(player.position.x,player.position.y+1.48,player.position.z);
  const distance=7.25;
  desiredCamera.set(
    cameraTarget.x+Math.sin(state.yaw)*distance,
    cameraTarget.y+2.55+state.pitch*3.1,
    cameraTarget.z+Math.cos(state.yaw)*distance
  );
  cameraDirection.subVectors(desiredCamera,cameraTarget).normalize();
  const requested=cameraTarget.distanceTo(desiredCamera);
  cameraRay.set(cameraTarget,cameraDirection);
  let safe=requested;
  for(const b of colliders){
    cameraBox.min.set(b.minX,0,b.minZ);
    cameraBox.max.set(b.maxX,b.maxY||100,b.maxZ);
    const hit=cameraRay.ray.intersectBox(cameraBox,cameraHit);
    if(hit){
      const d=cameraTarget.distanceTo(hit);
      if(d>.8)safe=Math.min(safe,Math.max(3.4,d-.65));
    }
  }
  desiredCamera.copy(cameraTarget).addScaledVector(cameraDirection,safe);
  if(snap)camera.position.copy(desiredCamera);
  else camera.position.lerp(desiredCamera,1-Math.exp(-7.5*dt));
  camera.lookAt(cameraTarget);
}
function resetPlayer() {
  player.position.set(0,0,0);
  player.rotation.set(0,0,0);
  playerVelocity.set(0,0,0);desiredVelocity.set(0,0,0);
  state.yaw=0;state.pitch=-.07;state.vertical=0;state.grounded=true;state.phase=0;
  cameraForPlayer(0,true);
}
function updateRigAnimation(moving,running,phase) {
  const swing=moving?Math.sin(phase)*(running?.82:.57):Math.sin(phase)*.012;
  if(fallback.visible){
    armL.rotation.x=swing;armR.rotation.x=-swing;
    legL.rotation.x=-swing;legR.rotation.x=swing;
    torso.rotation.z=moving?Math.sin(phase)*.024:0;
    torso.position.y=1.18+(moving?Math.abs(Math.sin(phase*2))*.035:0);
  }
  if(rig){
    if(rigBones.leftArm)rigBones.leftArm.rotation.x=(rigRest.leftArm?.x||0)+swing*.16;
    if(rigBones.rightArm)rigBones.rightArm.rotation.x=(rigRest.rightArm?.x||0)-swing*.16;
    if(rigBones.leftLeg)rigBones.leftLeg.rotation.x=(rigRest.leftLeg?.x||0)-swing*.20;
    if(rigBones.rightLeg)rigBones.rightLeg.rotation.x=(rigRest.rightLeg?.x||0)+swing*.20;
    if(rigBones.spine)rigBones.spine.rotation.z=(rigRest.spine?.z||0)+(moving?Math.sin(phase)*.018:0);
  }
}
function updatePlayer(dt) {
  const forward=new THREE.Vector3(-Math.sin(state.yaw),0,-Math.cos(state.yaw));
  const right=new THREE.Vector3(Math.cos(state.yaw),0,-Math.sin(state.yaw));
  const input=new THREE.Vector3();
  if(keys.w||keys.arrowup)input.add(forward);
  if(keys.s||keys.arrowdown)input.sub(forward);
  if(keys.d||keys.arrowright)input.add(right);
  if(keys.a||keys.arrowleft)input.sub(right);
  const moving=input.lengthSq()>.001;
  const running=!!keys.shift;
  desiredVelocity.set(0,0,0);
  if(moving)desiredVelocity.copy(input.normalize()).multiplyScalar(running?11.2:7.1);
  playerVelocity.lerp(desiredVelocity,1-Math.exp((moving?19:14)*-dt));
  const nx=clamp(player.position.x+playerVelocity.x*dt,-205,205);
  if(!collides(nx,player.position.z))player.position.x=nx;else playerVelocity.x=0;
  const nz=clamp(player.position.z+playerVelocity.z*dt,-205,205);
  if(!collides(player.position.x,nz))player.position.z=nz;else playerVelocity.z=0;
  const speed=playerVelocity.length();
  const active=speed>.3;
  const actualRun=running&&speed>7.5;
  if(active){
    const target=Math.atan2(-playerVelocity.x,-playerVelocity.z);
    const delta=THREE.MathUtils.euclideanModulo(target-player.rotation.y+Math.PI,Math.PI*2)-Math.PI;
    player.rotation.y+=delta*(1-Math.exp(-11*dt));
    state.phase+=dt*(7+speed*.55);
  }else state.phase+=dt;
  updateRigAnimation(active,actualRun,state.phase);
  if(keys[' ']&&state.grounded){state.vertical=7.7;state.grounded=false;}
  state.vertical-=20*dt;
  player.position.y+=state.vertical*dt;
  if(player.position.y<=0){player.position.y=0;state.vertical=0;state.grounded=true;}
}
function updateCameraLook() {
  if(state.screen!=='playing')return;
  cameraForPlayer(1/60,false);
}
function releaseKeys(){Object.keys(keys).forEach(k=>keys[k]=false);}
function saveGame() {
  try{
    localStorage.setItem('neon-district-save',JSON.stringify({
      x:player.position.x,z:player.position.z,money:state.money,
      collected:parcels.map(p=>p.collected),deliveries:state.deliveries
    }));
  }catch(e){console.warn('Save unavailable',e);}
}
function loadGame() {
  try{
    const data=JSON.parse(localStorage.getItem('neon-district-save')||'null');
    if(!data)return false;
    const x=Number(data.x),z=Number(data.z);
    if(Number.isFinite(x)&&Number.isFinite(z)&&!collides(x,z))player.position.set(clamp(x,-205,205),0,clamp(z,-205,205));
    if(Number.isFinite(data.money))state.money=Math.max(0,data.money);
    if(Array.isArray(data.collected))parcels.forEach((p,i)=>{p.collected=!!data.collected[i];p.group.visible=!p.collected;});
    state.deliveries=parcels.filter(p=>p.collected).length;
    ui.money.textContent=formatMoney(state.money);updateObjective();
    return true;
  }catch(e){return false;}
}
function updateObjective() {
  ui.objective.textContent=state.deliveries>=parcels.length
    ?'Trasa ukończona. Odkrywaj miasto dalej.'
    :`Odbierz przesyłkę ${state.deliveries+1}/${parcels.length} — ${parcelPoints[state.deliveries].name}.`;
}
function interact() {
  if(state.screen!=='playing')return;
  let found=null,dist=5;
  for(const p of parcels){
    if(p.collected)continue;
    const d=Math.hypot(player.position.x-p.point.x,player.position.z-p.point.z);
    if(d<dist){dist=d;found=p;}
  }
  if(!found){notify('ROZEJRZYJ SIĘ ZA ŚWIETLNYM ZNACZNIKIEM');return;}
  found.collected=true;found.group.visible=false;state.deliveries++;state.money+=750;
  ui.money.textContent=formatMoney(state.money);updateObjective();
  notify('PRZESYŁKA DOSTARCZONA  +$750');saveGame();
}
function updateParcels(dt) {
  let close=false;
  for(const p of parcels){
    if(p.collected)continue;
    p.phase+=dt;p.group.position.y=Math.sin(p.phase*1.7)*.12;
    p.diamond.rotation.y+=dt*.9;p.halo.rotation.z-=dt*.5;
    if(Math.hypot(player.position.x-p.point.x,player.position.z-p.point.z)<5)close=true;
  }
  ui.prompt.classList.toggle('visible',close);
}
const mapCtx=ui.minimap.getContext('2d');
function drawMinimap() {
  const ctx=mapCtx,s=ui.minimap.width,c=s/2,k=s/440;
  ctx.clearRect(0,0,s,s);ctx.fillStyle='rgba(5,13,22,.96)';ctx.fillRect(0,0,s,s);
  ctx.save();ctx.translate(c,c);ctx.scale(k,k);
  ctx.fillStyle='#47535d';
  for(let line=-180;line<=180;line+=60){ctx.fillRect(line-5,-220,10,440);ctx.fillRect(-220,line-5,440,10);}
  ctx.fillStyle='#707c83';for(const b of buildings)ctx.fillRect(b.x-b.w/2,b.z-b.d/2,b.w,b.d);
  ctx.fillStyle='#28634f';ctx.fillRect(13,13,34,34);
  for(const p of parcels){if(p.collected)continue;ctx.fillStyle='#79edf5';ctx.beginPath();ctx.arc(p.point.x,p.point.z,3,0,Math.PI*2);ctx.fill();}
  for(const car of cars){ctx.fillStyle='#e7bd92';ctx.fillRect(car.root.position.x-1.3,car.root.position.z-1.3,2.6,2.6);}
  ctx.fillStyle='#fff';ctx.beginPath();ctx.arc(player.position.x,player.position.z,4,0,Math.PI*2);ctx.fill();
  ctx.strokeStyle='#7de4ee';ctx.lineWidth=1.3;ctx.beginPath();ctx.moveTo(player.position.x,player.position.z-10);ctx.lineTo(player.position.x-4,player.position.z+4);ctx.lineTo(player.position.x+4,player.position.z+4);ctx.closePath();ctx.stroke();
  ctx.restore();
  const x=player.position.x,z=player.position.z;
  ui.district.textContent=z<-85?'NORTH POINT':x>85?'NEON STRIP':x<-85?'OLD HARBOR':z>85?'PALM COAST':'DOWNTOWN';
}
function updateTime(dt) {
  state.time+=dt;
  const mins=(21*60+34+state.time*.42)%1440;
  const h=Math.floor(mins/60),m=Math.floor(mins%60);
  ui.clock.textContent=String(h).padStart(2,'0')+':'+String(m).padStart(2,'0');
  const daylight=clamp((Math.sin(((mins/60)-6)/12*Math.PI)+.12)/.8,0,1);
  const night=new THREE.Color(0x102234),day=new THREE.Color(0x98b8ca);
  scene.background.copy(night).lerp(day,daylight*.78);scene.fog.color.copy(scene.background);
  sun.intensity=.28+daylight*1.12;hemi.intensity=1.05+daylight*.72;
  renderer.toneMappingExposure=1.14+daylight*.16;
}
function showHUD(show) {
  ui.hud.classList.toggle('is-hidden',!show);
  ui.mobile.classList.toggle('is-hidden',!show||!mobile);
}
function startGame(continuing=false) {
  resetPlayer();
  if(continuing){
    if(!loadGame())notify('BRAK ZAPISU — ZACZYNASZ NOWĄ GRĘ');
  }else{
    state.money=2500;state.deliveries=0;state.time=0;state.energy=100;state.mapTick=0;
    parcels.forEach(p=>{p.collected=false;p.group.visible=true;});
    try{localStorage.removeItem('neon-district-save');}catch(e){}
    updateObjective();ui.money.textContent=formatMoney(state.money);
  }
  releaseKeys();
  state.screen='playing';
  ui.menu.classList.add('is-hidden');
  ui.settings.classList.add('is-hidden');
  ui.pause.classList.add('is-hidden');
  showHUD(true);
  cameraForPlayer(1/60,true);
  if(!mobile)ui.canvas.requestPointerLock?.();
}
function pauseGame() {
  if(state.screen!=='playing')return;
  state.screen='paused';releaseKeys();saveGame();showHUD(false);
  document.exitPointerLock?.();ui.pause.classList.remove('is-hidden');
}
function resumeGame() {
  if(state.screen!=='paused')return;
  state.screen='playing';ui.pause.classList.add('is-hidden');showHUD(true);
  if(!mobile)ui.canvas.requestPointerLock?.();
}
function returnToMenu() {
  saveGame();state.screen='menu';releaseKeys();document.exitPointerLock?.();
  ui.pause.classList.add('is-hidden');ui.menu.classList.remove('is-hidden');
  showHUD(false);camera.position.set(76,43,82);camera.lookAt(12,12,12);
}
function wireControls() {
  $('new-game').addEventListener('click',()=>startGame(false));
  $('continue-game').addEventListener('click',()=>startGame(true));
  $('open-settings').addEventListener('click',()=>ui.settings.classList.remove('is-hidden'));
  $('close-settings').addEventListener('click',()=>ui.settings.classList.add('is-hidden'));
  $('resume-game').addEventListener('click',resumeGame);
  $('back-to-title').addEventListener('click',returnToMenu);
  $('pause-button').addEventListener('click',pauseGame);
  $('reload-game').addEventListener('click',()=>location.reload());
  $('quality-select').addEventListener('change',e=>{
    const ratio=e.target.value==='high'?1.7:e.target.value==='performance'?1:1.3;
    renderer.setPixelRatio(Math.min(devicePixelRatio||1,mobile?Math.min(ratio,1.25):ratio));
    renderer.setSize(innerWidth,innerHeight,false);
    sun.shadow.mapSize.setScalar(e.target.value==='high'?1536:e.target.value==='performance'?512:1024);
    if(sun.shadow.map)sun.shadow.map.dispose();
  });
  $('shadows-toggle').addEventListener('change',e=>{renderer.shadowMap.enabled=e.target.checked&&!mobile;sun.castShadow=e.target.checked&&!mobile;});
  $('traffic-toggle').addEventListener('change',e=>cars.forEach(c=>c.root.visible=e.target.checked));
  document.addEventListener('keydown',e=>{
    const key=e.key.toLowerCase();
    if([' ','arrowup','arrowdown','arrowleft','arrowright'].includes(key))e.preventDefault();
    keys[key]=true;
    if(key==='escape'&&state.screen==='playing')pauseGame();
    else if(key==='escape'&&state.screen==='paused')resumeGame();
    else if(key==='e'||key==='f')interact();
  });
  document.addEventListener('keyup',e=>{keys[e.key.toLowerCase()]=false;});
  window.addEventListener('blur',releaseKeys);
  document.addEventListener('mousemove',e=>{
    if(document.pointerLockElement===ui.canvas&&state.screen==='playing'){
      state.yaw-=e.movementX*.0021;
      state.pitch=clamp(state.pitch-e.movementY*.0015,-.35,.3);
    }
  });
  ui.canvas.addEventListener('click',()=>{
    if(state.screen==='playing'&&!mobile&&document.pointerLockElement!==ui.canvas)ui.canvas.requestPointerLock?.();
  });
  ui.canvas.addEventListener('pointerdown',e=>{
    if(!mobile||e.pointerType!=='touch'||state.screen!=='playing')return;
    if(e.clientX<innerWidth*.38)return;
    state.dragging=true;state.lastX=e.clientX;state.lastY=e.clientY;
    ui.canvas.setPointerCapture?.(e.pointerId);
  });
  ui.canvas.addEventListener('pointermove',e=>{
    if(!state.dragging||e.pointerType!=='touch')return;
    const dx=e.clientX-state.lastX,dy=e.clientY-state.lastY;
    state.yaw-=dx*.006;state.pitch=clamp(state.pitch-dy*.0035,-.35,.3);
    state.lastX=e.clientX;state.lastY=e.clientY;
  });
  for(const name of ['pointerup','pointercancel','lostpointercapture'])ui.canvas.addEventListener(name,()=>state.dragging=false);
  document.querySelectorAll('[data-key]').forEach(button=>{
    const key=button.dataset.key;
    button.addEventListener('pointerdown',e=>{e.preventDefault();e.stopPropagation();keys[key]=true;button.setPointerCapture?.(e.pointerId);});
    for(const ev of ['pointerup','pointercancel','lostpointercapture'])button.addEventListener(ev,()=>keys[key]=false);
  });
  $('mobile-interact').addEventListener('pointerdown',e=>{e.preventDefault();interact();});
}
function animate() {
  requestAnimationFrame(animate);
  const dt=Math.min(clock.getDelta(),.04);
  if(state.screen==='playing'){
    updatePlayer(dt);cameraForPlayer(dt);updateParcels(dt);
  }else if(state.screen==='menu'){
    const t=performance.now()*.000065;
    camera.position.set(76+Math.sin(t)*25,39+Math.sin(t*.8)*4,82+Math.cos(t)*25);
    camera.lookAt(10,11,10);
  }
  if(state.screen!=='paused'){
    for(const car of cars){car.coord+=car.direction*car.speed*dt;if(car.coord>214)car.coord=-214;if(car.coord< -214)car.coord=214;positionCar(car);}
  }
  for(const p of parcels)if(!p.collected){p.diamond.rotation.y+=dt*.35;p.halo.rotation.z-=dt*.22;}
  if(state.screen==='playing')updateTime(dt);
  if(state.toast>0){state.toast-=dt;if(state.toast<=0)ui.toast.classList.remove('visible');}
  if(state.screen==='playing'&&state.time-state.mapTick>.14){drawMinimap();state.mapTick=state.time;}
  renderer.render(scene,camera);
}
function boot() {
  try{
    setLoading(4,'URUCHAMIANIE SILNIKA...');
    initRenderer();
    setLoading(9,'TWORZENIE MIASTA...');
    buildCity();buildTraffic();buildPlayer();buildParcels();
    ui.money.textContent=formatMoney(state.money);updateObjective();drawMinimap();
    wireControls();
    worldReady=true;
    setLoading(80,'VICE COAST GOTOWE');
    hideLoading();
    animate();
  }catch(error){
    console.error('NEON DISTRICT boot failed',error);
    showFatal(error?.message||'Nie udało się uruchomić świata 3D.');
  }
}
window.addEventListener('error',event=>{
  if(event?.message)console.error('Runtime error:',event.message);
});
window.addEventListener('unhandledrejection',event=>{
  console.error('Unhandled error:',event.reason);
});
window.addEventListener('resize',()=>{
  if(!renderer||!camera)return;
  camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();
  renderer.setSize(innerWidth,innerHeight,false);
  renderer.setPixelRatio(Math.min(devicePixelRatio||1,mobile?1.25:1.75));
});
window.addEventListener('beforeunload',()=>{if(player)saveGame();});
clock=new THREE.Clock();
boot();
