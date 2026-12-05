// =====================================================================
//  J&A Supermarket – the walk-in 3D supermarket (Three.js)
// =====================================================================
import * as THREE from 'three';
import {
  cameraSupported, loadFaceModels, startCamera, stopCamera, scanFace, faceLogin,
  pinLogin, authStatus, logout
} from './faceid.js';

const $ = s => document.querySelector(s);
let CURRENCY = '$';
let WHISH_NUMBER = '';
const money = v => CURRENCY + Number(v).toFixed(2);
const POINTS = { perDollar: 10, perDollarOff: 100 };   // replaced by api/loyalty.php?action=rules

// ---------------------------------------------------------------------
//  Game state
// ---------------------------------------------------------------------
// intro -> entering -> play <-> paused / modal -> cinematic (admin door)
let state = 'intro';
let products = [];
const cart = new Map();                 // product id -> { p, qty }
const keys = {};
let yaw = 0, pitch = 0;
const EYE = 1.65;
const RADIUS = 0.32;

// ---------------------------------------------------------------------
//  Renderer, scene, camera
// ---------------------------------------------------------------------
const renderer = new THREE.WebGLRenderer({ antialias: true });
const PHONE = !!window.FM_PHONE;     // touch controls (online demo only, see js/demo-api.js)
const joy = { active: false, x: 0, y: 0 };
renderer.setPixelRatio(Math.min(devicePixelRatio, PHONE ? 1.5 : 2));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
$('#scene').appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9fd3ff);
scene.fog = new THREE.Fog(0x9fd3ff, 35, 110);

const camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.05, 200);
camera.rotation.order = 'YXZ';
camera.position.set(0, EYE, 30);

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

scene.add(new THREE.HemisphereLight(0xffffff, 0xb6c2d1, 1.7));
scene.add(new THREE.AmbientLight(0xffffff, 0.35));
const sun = new THREE.DirectionalLight(0xfff4e0, 1.6);
sun.position.set(15, 30, 20);
scene.add(sun);

// ---------------------------------------------------------------------
//  Small helpers
// ---------------------------------------------------------------------
const colliders = [];   // {minX,maxX,minZ,maxZ}
function addCollider(minX, maxX, minZ, maxZ) { colliders.push({ minX, maxX, minZ, maxZ }); }

const mat = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.7, ...extra });

function addBox(w, h, d, material, x, y, z, parent = scene) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}

function toTexture(c) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function fitFont(g, text, maxW, size, weight = 'bold') {
  let s = size;
  do { g.font = `${weight} ${s}px "Segoe UI", Arial, sans-serif`; s -= 2; }
  while (g.measureText(text).width > maxW && s > 8);
}

/** Flat sign with a big title and an optional subtitle. */
function makeSign(text, { w = 3, h = 0.7, bg = '#16a34a', fg = '#ffffff', sub = '', border = null } = {}) {
  const px = 1024, ph = Math.round(px * h / w);
  const [c, g] = canvas(px, ph);
  g.fillStyle = bg; g.fillRect(0, 0, px, ph);
  if (border) { g.strokeStyle = border; g.lineWidth = ph * 0.08; g.strokeRect(0, 0, px, ph); }
  g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
  fitFont(g, text, px * 0.9, ph * (sub ? 0.5 : 0.62));
  g.fillText(text, px / 2, sub ? ph * 0.38 : ph / 2);
  if (sub) { fitFont(g, sub, px * 0.9, ph * 0.24, '600'); g.fillText(sub, px / 2, ph * 0.76); }
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h),
    new THREE.MeshBasicMaterial({ map: toTexture(c), toneMapped: false }));
  return m;
}

function isLight(hex) {
  const n = parseInt(hex.slice(1), 16);
  const r = n >> 16 & 255, g = n >> 8 & 255, b = n & 255;
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.6;
}

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.remove('show'), 2200);
}

// Simple sounds made with the Web Audio API (no files needed)
let actx = null;
function beep(freq = 880, dur = 0.09, type = 'sine', vol = 0.12, delay = 0) {
  try {
    actx = actx || new AudioContext();
    const o = actx.createOscillator(), g = actx.createGain();
    const t = actx.currentTime + delay;
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(actx.destination);
    o.start(t); o.stop(t + dur);
  } catch { /* sound is optional */ }
}
const dingDong = () => { beep(988, 0.35, 'sine', 0.15); beep(784, 0.5, 'sine', 0.15, 0.3); };

// ---------------------------------------------------------------------
//  Outside world
// ---------------------------------------------------------------------
{
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(260, 260), mat(0x4b5563));
  ground.rotation.x = -Math.PI / 2; ground.position.y = -0.02;
  scene.add(ground);
  const grass = new THREE.Mesh(new THREE.PlaneGeometry(260, 120), mat(0x4d7c0f));
  grass.rotation.x = -Math.PI / 2; grass.position.set(0, -0.015, -76);
  scene.add(grass);
  addBox(60, 0.12, 6, mat(0xd6d3d1), 0, 0.04, 19);                 // sidewalk
  const lineMat = mat(0xffffff);
  for (let x = -24; x <= 24; x += 4) if (Math.abs(x) > 3) addBox(0.12, 0.02, 5, lineMat, x, 0.0, 27);
  // trees
  for (const [x, z] of [[-26, 20], [26, 20], [-26, 5], [26, 5], [-26, -10], [26, -10]]) {
    addBox(0.4, 2.4, 0.4, mat(0x78350f), x, 1.2, z);
    const crown = new THREE.Mesh(new THREE.SphereGeometry(1.6, 16, 12), mat(0x15803d));
    crown.position.set(x, 3.4, z); scene.add(crown);
  }
}

// ---------------------------------------------------------------------
//  Building: floor, walls, ceiling, lights
// ---------------------------------------------------------------------
const W = 40, D = 32, H = 5;
const wallMat = mat(0xf1f5f9);
const trimMat = mat(0x16a34a);
{
  // tiled floor
  const [c, g] = canvas(256, 256);
  g.fillStyle = '#e2e8f0'; g.fillRect(0, 0, 256, 256);
  g.fillStyle = '#f8fafc'; g.fillRect(0, 0, 128, 128); g.fillRect(128, 128, 128, 128);
  g.strokeStyle = '#cbd5e1'; g.lineWidth = 3; g.strokeRect(0, 0, 256, 256); g.strokeRect(0, 0, 128, 128); g.strokeRect(128, 128, 128, 128);
  const tex = toTexture(c); tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(W / 2, D / 2);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.35 }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = 0.001;
  scene.add(floor);

  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(W, D), mat(0xffffff));
  ceil.rotation.x = Math.PI / 2; ceil.position.y = H - 0.01;
  scene.add(ceil);
  addBox(W + 0.6, 0.4, D + 0.6, mat(0x334155), 0, H + 0.2, 0);    // roof

  // ceiling light panels
  const lamp = new THREE.MeshBasicMaterial({ color: 0xffffff });
  for (let x = -15; x <= 15; x += 6) for (let z = -12; z <= 12; z += 6) addBox(2.6, 0.06, 0.5, lamp, x, H - 0.04, z);

  // side + back walls (back wall has a gap for the staff door)
  addBox(0.3, H, D, wallMat, -W / 2, H / 2, 0); addCollider(-21, -19.85, -17, 17);
  addBox(0.3, H, D, wallMat, W / 2, H / 2, 0);  addCollider(19.85, 21, -17, 17);
  addBox(4.35, H, 0.3, wallMat, -17.825, H / 2, -D / 2);
  addBox(34.35, H, 0.3, wallMat, 2.825, H / 2, -D / 2);
  addBox(1.3, H - 2.4, 0.3, wallMat, -15, 2.4 + (H - 2.4) / 2, -D / 2);
  addCollider(-21, 21, -17, -15.85);

  // front wall with the entrance gap (x -2..2)
  for (const sx of [-1, 1]) {
    addBox(18, H, 0.3, wallMat, sx * 11, H / 2, D / 2);
    addBox(18, 0.5, 0.32, trimMat, sx * 11, 0.25, D / 2);
    // shop windows on the outside
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(14, 2.2),
      new THREE.MeshStandardMaterial({ color: 0x7dd3fc, metalness: 0.6, roughness: 0.1 }));
    glass.position.set(sx * 11, 1.9, D / 2 + 0.17); scene.add(glass);
  }
  addBox(4, H - 3, 0.3, wallMat, 0, 3 + (H - 3) / 2, D / 2);
  addCollider(-21, 21, 15.85, 17);   // also closes the doorway once inside

  const big = makeSign('J&A Supermarket', { w: 9, h: 1.3, bg: '#1d6fd8', sub: 'OPEN 24/7 · NOW IN 3D' });
  big.position.set(0, 4.1, D / 2 + 0.17); scene.add(big);
  const welcome = makeSign('Welcome!', { w: 3, h: 0.6, bg: '#facc15', fg: '#14532d' });
  welcome.position.set(0, 3.6, D / 2 - 0.17); welcome.rotation.y = Math.PI; scene.add(welcome);
}

// ---------------------------------------------------------------------
//  Automatic sliding entrance doors
// ---------------------------------------------------------------------
const entrance = { open: 0, target: 0, left: null, right: null };
{
  const glassMat = new THREE.MeshStandardMaterial({ color: 0xbae6fd, transparent: true, opacity: 0.35, metalness: 0.5, roughness: 0.05 });
  const frameMat = mat(0x475569, { metalness: 0.6 });
  const panel = () => {
    const g = new THREE.Group();
    addBox(2, 3, 0.05, glassMat, 0, 1.5, 0, g);
    addBox(2, 0.08, 0.08, frameMat, 0, 0.04, 0, g);
    addBox(2, 0.08, 0.08, frameMat, 0, 2.96, 0, g);
    addBox(0.08, 3, 0.08, frameMat, -0.96, 1.5, 0, g);
    addBox(0.08, 3, 0.08, frameMat, 0.96, 1.5, 0, g);
    addBox(0.05, 0.8, 0.12, frameMat, 0, 1.1, 0, g);          // handle bar
    scene.add(g);
    return g;
  };
  entrance.left = panel();  entrance.left.position.set(-1, 0, D / 2 + 0.25);
  entrance.right = panel(); entrance.right.position.set(1, 0, D / 2 + 0.25);
  addBox(4.3, 0.2, 0.4, frameMat, 0, 3.05, D / 2 + 0.25);
  const sensor = addBox(0.5, 0.1, 0.1, new THREE.MeshBasicMaterial({ color: 0x22c55e }), 0, 3.2, D / 2 + 0.45);
  entrance.sensor = sensor;
}

// ---------------------------------------------------------------------
//  Shelves
// ---------------------------------------------------------------------
const shelfMat = mat(0xe5e7eb, { metalness: 0.35, roughness: 0.5 });
const shelfDark = mat(0x334155, { metalness: 0.3 });
const LEVEL_Y = [0.14, 0.64, 1.14, 1.64];        // where products stand
const faces = [];                                 // places where products go
const saleFaces = [];

/**
 * axis: direction the shelf runs ('z' or 'x'), pos: centre on the other axis,
 * from/to: start/end along the axis, sides: normals of the product faces (+1/-1)
 */
let LAYOUT = [], SECTION_COLORS = {}, a5Built = false;   // from api/products.php

const occluders = [];   // shelf walls: you can't see/take products behind them
function buildShelf({ axis, pos, from, to, sides, list = faces, frame = shelfDark, keys = [] }) {
  const len = to - from, mid = (from + to) / 2, depth = sides.length * 0.6;
  const piece = (h, y, across = depth, along = len, off = 0) =>
    axis === 'z' ? addBox(across, h, along, shelfMat, pos + off, y, mid)
                 : addBox(along, h, across, shelfMat, mid, y, pos + off);
  const base = piece(0.14, 0.07); base.material = frame;
  for (const y of [0.62, 1.12, 1.62, 2.12]) piece(0.04, y);
  if (sides.length === 2) occluders.push(piece(2.25, 1.125, 0.05));   // middle wall between the two sides
  // end panels
  for (const e of [from, to]) {
    occluders.push(axis === 'z' ? addBox(depth + 0.04, 2.3, 0.06, frame, pos, 1.15, e)
                                : addBox(0.06, 2.3, depth + 0.04, frame, e, 1.15, pos));
  }
  if (axis === 'z') addCollider(pos - depth / 2 - 0.02, pos + depth / 2 + 0.02, from - 0.05, to + 0.05);
  else addCollider(from - 0.05, to + 0.05, pos - depth / 2 - 0.02, pos + depth / 2 + 0.02);

  sides.forEach((n, i) => {
    const c = sides.length === 2 ? pos + n * 0.3 : pos;
    list.push({ key: keys[i], axis, c, mid, len, n, signC: sides.length === 2 ? pos + n * 0.03 : pos - n * 0.28, label: '' });
  });
}

// left wall, 4 double-sided aisles, right wall
buildShelf({ axis: 'z', pos: -19.55, from: -12, to: 6, sides: [1], keys: ['L'] });
[-12, -5, 2, 9].forEach((x, i) => buildShelf({ axis: 'z', pos: x, from: -9, to: 5, sides: [-1, 1], keys: [`A${i + 1}W`, `A${i + 1}E`] }));
buildShelf({ axis: 'z', pos: 19.55, from: -7.5, to: 8, sides: [-1], keys: ['R'] });

// sale corner (back right)
const saleRed = mat(0xb91c1c);
buildShelf({ axis: 'x', pos: -15.55, from: 11.3, to: 19.2, sides: [1], list: saleFaces, frame: saleRed });
buildShelf({ axis: 'z', pos: 19.55, from: -15.1, to: -9.6, sides: [-1], list: saleFaces, frame: saleRed });

// sale corner decoration
const saleBulbs = [];
{
  const floorMat = new THREE.Mesh(new THREE.PlaneGeometry(8.8, 7), mat(0xfecaca));
  floorMat.rotation.x = -Math.PI / 2; floorMat.position.set(15.4, 0.005, -12.3); scene.add(floorMat);
  const s = makeSign('SALE CORNER', { w: 6, h: 1.2, bg: '#dc2626', fg: '#fde047', sub: 'Close to expiry · up to 50% OFF', border: '#fde047' });
  s.position.set(15.3, 3.4, -15.83); scene.add(s);
  const s2 = makeSign('% SALE %', { w: 3.2, h: 0.8, bg: '#facc15', fg: '#b91c1c' });
  s2.position.set(19.83, 3.2, -12.3); s2.rotation.y = -Math.PI / 2; scene.add(s2);
  for (let i = 0; i < 14; i++) {
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 8), new THREE.MeshBasicMaterial({ color: 0xfde047 }));
    b.position.set(12.2 + i * 0.47, 4.15, -15.78); scene.add(b); saleBulbs.push(b);
  }
}

// ---------------------------------------------------------------------
//  Cashier
// ---------------------------------------------------------------------
const CASHIER_POINT = new THREE.Vector3(-10, 0, 8.9);
let cashierNPC, cashierArm, beltMat, laser;
const SCANNER_POS = new THREE.Vector3(-10.9, 1.03, 10);
const BAG_POS = new THREE.Vector3(-12.55, 1.0, 10);
// register screen that shows the last scanned item and the total
const [regCanvas, regCtx] = canvas(512, 320);
const regTex = toTexture(regCanvas);
function drawRegister(line1 = 'WELCOME', line2 = 'J&A Supermarket', total = null) {
  const g = regCtx;
  g.fillStyle = '#052e16'; g.fillRect(0, 0, 512, 320);
  g.fillStyle = '#4ade80'; g.textAlign = 'left'; g.textBaseline = 'top';
  fitFont(g, line1, 470, 46, '700'); g.fillText(line1, 22, 30);
  fitFont(g, line2, 470, 40, '600'); g.fillText(line2, 22, 100);
  if (total !== null) {
    g.fillStyle = '#facc15'; g.font = '800 64px Consolas, monospace';
    g.fillText('TOTAL ' + money(total), 22, 200);
  }
  regTex.needsUpdate = true;
}
drawRegister();
{
  const counterMat = mat(0x1e293b);
  // belt texture with stripes so it visibly moves
  const [bc, bg] = canvas(64, 64);
  bg.fillStyle = '#111827'; bg.fillRect(0, 0, 64, 64);
  bg.fillStyle = '#1f2937'; bg.fillRect(0, 0, 8, 64);
  const beltTex = toTexture(bc); beltTex.wrapS = beltTex.wrapT = THREE.RepeatWrapping; beltTex.repeat.set(12, 1);
  beltMat = new THREE.MeshStandardMaterial({ map: beltTex, roughness: 0.4 });

  for (const cx of [-10, -15.5]) {
    addBox(4, 1, 1, counterMat, cx, 0.5, 10);
    addBox(2.6, 0.03, 0.7, cx === -10 ? beltMat : mat(0x0f172a), cx + 0.6, 1.02, 10);   // belt
    addCollider(cx - 2.05, cx + 2.05, 9.45, 10.55);
  }
  // register 1: scanner glass, register with live screen, packing table and bag
  addBox(0.45, 0.02, 0.35, new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.8, roughness: 0.1 }), SCANNER_POS.x, 1.015, 10);
  laser = addBox(0.4, 0.005, 0.02, new THREE.MeshBasicMaterial({ color: 0xff0000, transparent: true, opacity: 0.3 }), SCANNER_POS.x, 1.03, 10);
  addBox(0.5, 0.3, 0.4, mat(0x94a3b8), -11.6, 1.15, 10.25);
  addBox(0.06, 0.35, 0.06, mat(0x94a3b8), -11.6, 1.45, 10.15);
  const screen = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.32, 0.03), [
    ...Array(5).fill(mat(0x0f172a)), new THREE.MeshBasicMaterial({ map: regTex, toneMapped: false })]);
  screen.position.set(-11.6, 1.72, 10.1); screen.rotation.x = 0.25;
  scene.add(screen);
  addBox(1.2, 0.95, 1, counterMat, -12.6, 0.475, 10); addCollider(-13.25, -11.95, 9.45, 10.55);
  const bagMat = mat(0xc8a06a);
  const bag = new THREE.Group();
  addBox(0.5, 0.45, 0.02, bagMat, 0, 0.225, -0.15, bag); addBox(0.5, 0.45, 0.02, bagMat, 0, 0.225, 0.15, bag);
  addBox(0.02, 0.45, 0.3, bagMat, -0.25, 0.225, 0, bag); addBox(0.02, 0.45, 0.3, bagMat, 0.25, 0.225, 0, bag);
  addBox(0.5, 0.02, 0.3, bagMat, 0, 0.01, 0, bag);
  bag.position.set(BAG_POS.x, 0.95, BAG_POS.z); scene.add(bag);
  // closed register 2
  addBox(0.5, 0.35, 0.4, mat(0x94a3b8), -17, 1.2, 10);
  const pay = makeSign('CASHIER', { w: 3, h: 0.8, sub: 'Pay here · Cash or Whish Money', bg: '#16a34a' });
  pay.position.set(-10, 3.4, 10); pay.rotation.y = Math.PI; scene.add(pay);
  const pay2 = pay.clone(); pay2.rotation.y = 0; pay2.position.z = 10.02; scene.add(pay2);
  const closed = makeSign('CLOSED', { w: 2, h: 0.5, bg: '#64748b' });
  closed.position.set(-15.5, 3.3, 10); closed.rotation.y = Math.PI; scene.add(closed);

  // the cashier person
  cashierNPC = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.32, 1.0, 16), mat(0x16a34a));
  body.position.y = 1.0;
  const legs = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.6, 12), mat(0x1e293b));
  legs.position.y = 0.3;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 16, 12), mat(0xf1c27d));
  head.position.y = 1.72;
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.21, 0.1, 16), mat(0x15803d));
  cap.position.y = 1.86;
  const eyes = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.04, 0.02), mat(0x111827));
  eyes.position.set(0, 1.75, -0.19);
  cashierNPC.add(body, legs, head, cap, eyes);
  // right arm (animated when scanning)
  cashierArm = new THREE.Group();
  cashierArm.position.set(-0.33, 1.42, 0);
  const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.055, 0.62, 10), mat(0x16a34a));
  arm.position.y = -0.31;
  const hand = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), mat(0xf1c27d));
  hand.position.y = -0.64;
  cashierArm.add(arm, hand);
  const leftArm = cashierArm.clone(); leftArm.position.x = 0.33;
  cashierNPC.add(cashierArm, leftArm);
  cashierNPC.position.set(SCANNER_POS.x + 0.2, 0, 10.9);
  scene.add(cashierNPC);
}

// ---------------------------------------------------------------------
//  Staff door (Face ID) – back wall, left
// ---------------------------------------------------------------------
const ADMIN_POINT = new THREE.Vector3(-15, 0, -14.6);
const staffDoor = { open: 0, target: 0, pivot: null, scanner: null };
{
  const frameMat = mat(0x374151);
  addBox(0.1, 2.5, 0.36, frameMat, -15.7, 1.25, -16);
  addBox(0.1, 2.5, 0.36, frameMat, -14.3, 1.25, -16);
  addBox(1.5, 0.1, 0.36, frameMat, -15, 2.45, -16);
  staffDoor.pivot = new THREE.Group();
  staffDoor.pivot.position.set(-15.65, 0, -15.95);
  const door = addBox(1.3, 2.4, 0.07, mat(0x7c2d12), 0.65, 1.2, 0, staffDoor.pivot);
  addBox(0.06, 0.06, 0.18, mat(0xd4d4d8, { metalness: 0.9 }), 1.15, 1.1, 0, staffDoor.pivot);
  door.name = 'staffDoor';
  scene.add(staffDoor.pivot);

  const sign = makeSign('STAFF ONLY', { w: 1.6, h: 0.4, bg: '#dc2626', sub: 'Face ID access' });
  sign.position.set(-15, 2.85, -15.83); scene.add(sign);

  // Face ID panel on the wall (camera on top + glowing screen)
  addBox(0.3, 0.42, 0.06, mat(0x111827), -13.95, 1.35, -15.82);
  const cam = new THREE.Mesh(new THREE.SphereGeometry(0.035, 12, 8), new THREE.MeshBasicMaterial({ color: 0x22c55e }));
  cam.position.set(-13.95, 1.52, -15.78); scene.add(cam);
  staffDoor.scanner = addBox(0.2, 0.2, 0.02, new THREE.MeshBasicMaterial({ color: 0x38bdf8 }), -13.95, 1.38, -15.78);

  // staff room behind the door
  const room = new THREE.Mesh(new THREE.BoxGeometry(4, H, 4), new THREE.MeshStandardMaterial({ color: 0x1e3a5f, side: THREE.BackSide }));
  room.position.set(-15, H / 2, -18.2); scene.add(room);
  addBox(1.6, 0.8, 0.8, mat(0x78350f), -15, 0.4, -19.6);
  addBox(0.9, 0.55, 0.05, new THREE.MeshBasicMaterial({ color: 0x38bdf8 }), -15, 1.15, -19.6);
  addBox(0.5, 0.05, 0.5, new THREE.MeshBasicMaterial({ color: 0xffffff }), -15, H - 0.03, -18);
}

// ---------------------------------------------------------------------
//  Products on shelves
// ---------------------------------------------------------------------
/** Joins several geometries into one; each piece keeps its own material slot. */
function mergeParts(parts) {
  const geos = parts.map(g => g.index ? g.toNonIndexed() : g);
  const out = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'uv']) {
    const arrs = geos.map(g => g.getAttribute(name).array);
    const all = new Float32Array(arrs.reduce((n, a) => n + a.length, 0));
    let o = 0;
    for (const a of arrs) { all.set(a, o); o += a.length; }
    out.setAttribute(name, new THREE.BufferAttribute(all, name === 'uv' ? 2 : 3));
  }
  let start = 0;
  geos.forEach((g, i) => {
    const n = g.getAttribute('position').count;
    out.addGroup(start, n, i);
    start += n;
  });
  out.computeBoundingSphere();
  return out;
}

/** Bottle: label in the middle, plastic shoulders, neck and a cap.  Groups: 0 label, 1 plastic, 2 cap */
function bottleGeometry() {
  const R = 0.052, H = 0.32, y0 = -H / 2;
  const body = new THREE.CylinderGeometry(R, R, 0.15, 28, 1, true, Math.PI, Math.PI * 2);
  body.translate(0, y0 + 0.035 + 0.075, 0);
  const prof = [                                   // bottom + shoulders + neck (outline turned around the axis)
    [0, y0], [R * 0.78, y0], [R * 0.97, y0 + 0.008], [R, y0 + 0.02], [R, y0 + 0.035],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  const bottom = new THREE.LatheGeometry(prof, 28);
  const top = new THREE.LatheGeometry([
    [R, y0 + 0.185], [R * 0.98, y0 + 0.205], [R * 0.85, y0 + 0.228], [R * 0.6, y0 + 0.25],
    [R * 0.38, y0 + 0.266], [R * 0.33, y0 + 0.28], [R * 0.33, y0 + 0.29],
  ].map(([x, y]) => new THREE.Vector2(x, y)), 28);
  const cap = new THREE.CylinderGeometry(R * 0.4, R * 0.4, 0.03, 20);
  cap.translate(0, y0 + 0.305, 0);
  return mergeParts([body, mergeParts([bottom, top]), cap]);
}

/** Can: printed body + metal lids with a rim.  Groups: 0 label, 1 metal */
function canGeometry() {
  const R = 0.065, H = 0.17, y0 = -H / 2;
  const body = new THREE.CylinderGeometry(R, R, H - 0.02, 28, 1, true, Math.PI, Math.PI * 2);
  // lid outline from the middle to the rim (the bottom one is the same, upside down and in the other order)
  const lid = s => {
    const pts = [[0, H / 2 - 0.006], [R * 0.86, H / 2 - 0.006], [R * 0.9, H / 2], [R * 0.97, H / 2], [R, H / 2 - 0.01]]
      .map(([x, y]) => new THREE.Vector2(x, s * y));
    return new THREE.LatheGeometry(s > 0 ? pts.reverse() : pts, 28);
  };
  return mergeParts([body, mergeParts([lid(1), lid(-1)])]);
}

/** Crinkled bag (chips, bread, rice): puffy in the middle, sealed flat at top and bottom. */
function bagGeometry() {
  const W = 0.26, H = 0.34, D = 0.1;
  const g = new THREE.BoxGeometry(W, H, D, 10, 16, 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) / (W / 2), y = p.getY(i) / (H / 2);
    const ay = Math.abs(y), seal = 0.86;
    let k = 1 - Math.pow(Math.abs(x), 6) * 0.8;                   // thinner at the left/right edges
    k *= ay > seal ? 0.06 : 1 - Math.pow(ay / seal, 3) * 0.75;    // flat seal at top and bottom
    p.setZ(i, p.getZ(i) * k);
    if (ay > seal) p.setX(i, p.getX(i) * 1.02);                    // the seal is a bit wider
    p.setZ(i, p.getZ(i) + Math.sin(x * 9 + y * 5) * 0.002);        // crinkles
  }
  g.computeVertexNormals();
  return g;
}

const SHAPES = {
  box:    { geo: new THREE.BoxGeometry(0.2, 0.28, 0.14), w: 0.2,  h: 0.28, round: false },
  bag:    { geo: bagGeometry(),                          w: 0.26, h: 0.34, round: false },
  bottle: { geo: bottleGeometry(),                       w: 0.13, h: 0.32, round: true },
  can:    { geo: canGeometry(),                          w: 0.14, h: 0.17, round: true },
};

const productGroup = new THREE.Group();
scene.add(productGroup);
let pickables = [];
const productMeshes = new Map();       // id -> InstancedMesh

/** Label colours per brand (text colour, accent). Other brands get colours from the package colour. */
const BRAND_STYLE = {
  'Candia': ['#1d4ed8', '#60a5fa'], 'Taanayel': ['#15803d', '#f59e0b'], 'Almarai': ['#0f766e', '#1d4ed8'],
  'Dairy Khoury': ['#b91c1c', '#1d4ed8'], 'Kraft': ['#ffffff', '#dc2626'], 'President': ['#ffffff', '#e11d48'],
  'Lurpak': ['#1e3a8a', '#94a3b8'], 'Maccaw': ['#ffffff', '#16a34a'], 'Tropicana': ['#ffffff', '#15803d'],
  'Pepsi': ['#ffffff', '#dc2626'], 'Coca-Cola': ['#ffffff', '#ffffff', 'italic'], 'Tannourine': ['#1d4ed8', '#38bdf8'],
  'Sannine': ['#0369a1', '#22c55e'], 'Aquafina': ['#1e3a8a', '#3b82f6'], 'Lipton': ['#b91c1c', '#ffffff'],
  'Nestea': ['#7c2d12', '#f59e0b'], 'Red Bull': ['#dc2626', '#1e3a8a'], 'Monster': ['#84cc16', '#84cc16'],
  'XXL': ['#facc15', '#dc2626'], "Lay's": ['#dc2626', '#ffffff'], 'Master': ['#ffffff', '#facc15'],
  'Cadbury': ['#ffffff', '#fbbf24', 'italic'], 'Milka': ['#ffffff', '#ffffff'], 'Galaxy': ['#fbbf24', '#a16207', 'italic'],
  'Oreo': ['#ffffff', '#93c5fd'], 'Gandour': ['#ffffff', '#facc15'], 'Pop Secret': ['#facc15', '#ffffff'],
  'Act II': ['#ffffff', '#facc15'], "Snyder's": ['#ffffff', '#facc15'], 'Barilla': ['#ffffff', '#dc2626'],
  'Panzani': ['#1e3a8a', '#dc2626'], "Ben's Original": ['#ffffff', '#1e3a8a'], 'Sunwhite': ['#b91c1c', '#1d4ed8'],
  'Al Wadi Al Akhdar': ['#fde68a', '#84cc16'], 'Zejd': ['#3f6212', '#a16207'], 'Bertolli': ['#ffffff', '#fbbf24'],
  'Cortas': ['#ffffff', '#facc15'], 'Al Alali': ['#ffffff', '#facc15'], 'Rio Mare': ['#ffffff', '#dc2626'],
  'Wooden Bakery': ['#fde68a', '#a16207'], "Moulin d'Or": ['#facc15', '#ffffff'], '7 Days': ['#ffffff', '#facc15'],
  'Abou Arab': ['#ffffff', '#fde68a'], 'Fairy': ['#ffffff', '#fde047'], 'Pril': ['#ffffff', '#1d4ed8'],
  'Fine': ['#ffffff', '#ffffff'], 'Bounty': ['#1e40af', '#0ea5e9'], 'Ariel': ['#ffffff', '#dc2626'],
  'Persil': ['#ffffff', '#15803d'], 'Tide': ['#1e3a8a', '#facc15'], 'Head & Shoulders': ['#ffffff', '#93c5fd'],
  'Pantene': ['#1e3a8a', '#a16207'], 'Garnier': ['#ffffff', '#84cc16'], 'Colgate': ['#ffffff', '#ffffff'],
  'Signal': ['#1d4ed8', '#dc2626'], 'Sensodyne': ['#ffffff', '#f97316'],
};

function shade(hex, k) {             // k < 0 darker, k > 0 lighter
  const n = parseInt(hex.slice(1), 16);
  const f = c => Math.round(k < 0 ? c * (1 + k) : c + (255 - c) * k);
  return `rgb(${f(n >> 16 & 255)},${f(n >> 8 & 255)},${f(n & 255)})`;
}

function brandStyle(p) {
  const [fg, accent, font] = BRAND_STYLE[p.brand] || [];
  const light = isLight(p.color);
  return {
    bg: p.color,
    fg: fg || (light ? '#0f172a' : '#ffffff'),
    accent: accent || (light ? shade(p.color, -0.35) : shade(p.color, 0.45)),
    italic: font === 'italic',
  };
}

const PHOTOS = new Map();             // product id -> loaded <img> of the admin's photo

/** Writes text that always fits in maxW (shrinks the font). */
function fitText(g, text, x, y, maxW, size, weight = '800', family = '"Rubik", "Segoe UI", Arial') {
  let s = size;
  do { g.font = `${weight} ${s}px ${family}`; s -= 1; } while (g.measureText(text).width > maxW && s > 8);
  g.fillText(text, x, y);
}

/** "Mineral Water 1.5L" -> ["Mineral Water", "1.5L"] */
function splitSize(name) {
  const m = name.match(/\s(\d+(?:\.\d+)?\s?(?:ml|l|g|kg)|x\d+)$/i);
  return m ? [name.slice(0, m.index), m[1]] : [name, ''];
}

/** The front of the package, drawn in the box (x, y, w, h) of a canvas. */
function drawFront(g, x, y, w, h, p) {
  const st = brandStyle(p);
  const img = PHOTOS.get(p.id);
  g.save();
  g.beginPath(); g.rect(x, y, w, h); g.clip();
  if (img) {                                            // real photo of the product
    g.fillStyle = '#ffffff'; g.fillRect(x, y, w, h);
    const k = Math.max(w / img.width, h / img.height);  // fill the label
    const iw = img.width * k, ih = img.height * k;
    g.drawImage(img, x + (w - iw) / 2, y + (h - ih) / 2, iw, ih);
  } else {
    const grad = g.createLinearGradient(x, y, x, y + h);
    grad.addColorStop(0, shade(st.bg, 0.12)); grad.addColorStop(1, shade(st.bg, -0.12));
    g.fillStyle = grad; g.fillRect(x, y, w, h);
    // a wave of the brand's accent colour
    g.fillStyle = st.accent; g.globalAlpha = 0.85;
    g.beginPath(); g.moveTo(x, y + h * 0.62);
    g.bezierCurveTo(x + w * 0.3, y + h * 0.5, x + w * 0.65, y + h * 0.8, x + w, y + h * 0.6);
    g.lineTo(x + w, y + h * 0.7);
    g.bezierCurveTo(x + w * 0.65, y + h * 0.9, x + w * 0.3, y + h * 0.6, x, y + h * 0.72);
    g.closePath(); g.fill(); g.globalAlpha = 1;
    // brand name: big, with a soft shadow like printed packaging
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.shadowColor = 'rgba(0,0,0,.25)'; g.shadowBlur = h * 0.02; g.shadowOffsetY = h * 0.008;
    g.fillStyle = st.fg;
    fitText(g, p.brand || p.category, x + w / 2, y + h * 0.3, w * 0.88, h * 0.2, st.italic ? 'italic 800' : '800');
    g.shadowColor = 'transparent';
    // product name + size
    const [prod, size] = splitSize(p.product || p.name);
    g.fillStyle = isLight(st.bg) ? '#1e293b' : '#ffffff';
    fitText(g, prod, x + w / 2, y + h * 0.5, w * 0.86, h * 0.085, '700', '"Nunito Sans", "Segoe UI", Arial');
    if (size) {
      g.font = `800 ${Math.round(h * 0.07)}px "Rubik", Arial`;
      const tw = g.measureText(size).width + h * 0.08;
      g.fillStyle = '#ffffff';
      g.beginPath(); g.roundRect(x + w / 2 - tw / 2, y + h * 0.8, tw, h * 0.1, h * 0.05); g.fill();
      g.fillStyle = '#0f172a'; g.fillText(size, x + w / 2, y + h * 0.853);
    }
  }
  g.restore();
  if (p.on_sale) {                                      // the shop's sale sticker
    const r = Math.min(w, h) * 0.17, cx = x + w - r * 1.1, cy = y + r * 1.1;
    g.fillStyle = '#dc2626'; g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#fde047'; g.textAlign = 'center'; g.textBaseline = 'middle';
    fitText(g, `-${p.discount}%`, cx, cy + 1, r * 1.7, r * 0.8, '900');
  }
}

/** Back of the package: ingredients lines + barcode. */
function drawBack(g, x, y, w, h, p) {
  g.fillStyle = shade(p.color, isLight(p.color) ? -0.04 : 0.85); g.fillRect(x, y, w, h);
  g.fillStyle = '#ffffff'; g.fillRect(x + w * 0.1, y + h * 0.1, w * 0.8, h * 0.45);
  g.fillStyle = '#64748b';
  for (let i = 0; i < 6; i++) g.fillRect(x + w * 0.16, y + h * (0.16 + i * 0.06), w * (i % 3 === 2 ? 0.4 : 0.66), h * 0.02);
  g.fillStyle = '#ffffff'; g.fillRect(x + w * 0.2, y + h * 0.64, w * 0.6, h * 0.26);
  g.fillStyle = '#000000';
  const code = barcodeFor(p.id);
  for (let i = 0, bx = x + w * 0.24; i < 30 && bx < x + w * 0.76; i++) {
    const bw = (Number(code[i % code.length]) % 3 + 1) * w * 0.006;
    g.fillRect(bx, y + h * 0.67, bw, h * 0.17); bx += bw + w * 0.008;
  }
}

/** Builds the materials for one product, matching the parts of its shape. */
function productMaterials(p) {
  const st = brandStyle(p);
  const shape = p.shape in SHAPES ? p.shape : 'box';
  const printed = (map, rough = 0.5, extra = {}) => new THREE.MeshStandardMaterial({ map, roughness: rough, ...extra });

  if (shape === 'bottle' || shape === 'can') {
    // the label goes all around: front in the middle, back on the other side
    const [c, g] = canvas(512, 256);
    drawBack(g, 0, 0, 128, 256, p); drawBack(g, 384, 0, 128, 256, p);
    g.fillStyle = shade(st.bg, -0.05); g.fillRect(118, 0, 10, 256); g.fillRect(384, 0, 10, 256);
    drawFront(g, 128, 0, 256, 256, p);
    const label = printed(toTexture(c), shape === 'can' ? 0.35 : 0.4, { metalness: shape === 'can' ? 0.25 : 0 });
    if (shape === 'can') return [label, new THREE.MeshStandardMaterial({ color: 0xd4d8de, metalness: 0.75, roughness: 0.3, side: THREE.DoubleSide })];
    const water = /water/i.test(p.name);
    const plastic = new THREE.MeshStandardMaterial(water
      ? { color: 0xbfe6ff, roughness: 0.08, transparent: true, opacity: 0.55, side: THREE.DoubleSide }
      : { color: p.color, roughness: 0.25, side: THREE.DoubleSide });
    const cap = new THREE.MeshStandardMaterial({ color: st.accent === '#ffffff' ? st.fg : st.accent, roughness: 0.45 });
    return [label, plastic, cap];
  }

  // box and bag: printed front, back, and coloured sides with the brand name
  const [fc, fg] = canvas(320, 448);
  drawFront(fg, 0, 0, 320, 448, p);
  const front = printed(toTexture(fc), shape === 'bag' ? 0.28 : 0.55, { metalness: shape === 'bag' ? 0.15 : 0 });
  const [bc, bg] = canvas(160, 224);
  drawBack(bg, 0, 0, 160, 224, p);
  const back = printed(toTexture(bc), 0.6);
  if (shape === 'bag') return [front, front, front, front, front, back];   // the bag is one printed foil
  const [sc, sg] = canvas(96, 192);
  sg.fillStyle = st.bg; sg.fillRect(0, 0, 96, 192);
  sg.fillStyle = st.accent; sg.fillRect(0, 150, 96, 14);
  sg.save(); sg.translate(48, 96); sg.rotate(-Math.PI / 2);
  sg.fillStyle = st.fg; sg.textAlign = 'center'; sg.textBaseline = 'middle';
  fitText(sg, p.brand || p.category, 0, 0, 170, 40, st.italic ? 'italic 800' : '800');
  sg.restore();
  const side = printed(toTexture(sc), 0.6);
  const plain = new THREE.MeshStandardMaterial({ color: p.color, roughness: 0.6 });
  return [side, side, plain, plain, front, back];
}

/** Loads the admin's product photos before the shelves are filled. */
function loadPhotos(list) {
  for (const p of list) if (!p.image) PHOTOS.delete(p.id);
  return Promise.all(list.filter(p => p.image && PHOTOS.get(p.id)?.src !== p.image).map(p => new Promise(done => {
    const img = new Image();
    img.onload = () => { PHOTOS.set(p.id, img); done(); };
    img.onerror = done;
    img.src = p.image;
  })));
}

function priceTag(p) {
  const [c, g] = canvas(256, 96);
  g.fillStyle = p.on_sale ? '#fde047' : '#ffffff'; g.fillRect(0, 0, 256, 96);
  g.fillStyle = p.on_sale ? '#dc2626' : '#16a34a'; g.fillRect(0, 0, 256, 12);
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#0f172a';
  if (p.on_sale) {
    g.font = '600 24px Arial'; g.fillStyle = '#64748b';
    const old = money(p.price); g.fillText(old, 60, 56);
    const w = g.measureText(old).width; g.strokeStyle = '#dc2626'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(60 - w / 2, 56); g.lineTo(60 + w / 2, 56); g.stroke();
    g.font = '900 44px Arial'; g.fillStyle = '#b91c1c'; g.fillText(money(p.final_price), 172, 56);
  } else {
    g.font = '900 48px Arial'; g.fillText(money(p.final_price), 128, 56);
  }
  const m = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.11), new THREE.MeshBasicMaterial({ map: toTexture(c), toneMapped: false }));
  return m;
}

/** Places on a face: returns world position for "t" metres along it. */
function facePoint(f, t, y, out = 0) {
  return f.axis === 'z'
    ? new THREE.Vector3(f.c + f.n * out, y, f.mid + t)
    : new THREE.Vector3(f.mid + t, y, f.c + f.n * out);
}
const faceRot = f => f.axis === 'z' ? (f.n > 0 ? Math.PI / 2 : -Math.PI / 2) : (f.n > 0 ? 0 : Math.PI);

function fillFace(f, list) {
  if (!list.length) return;
  const usable = f.len - 0.3;
  const seg = usable / list.length;
  const rot = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), faceRot(f));
  const one = new THREE.Vector3(1, 1, 1);
  const m4 = new THREE.Matrix4();

  list.forEach((p, i) => {
    const shape = SHAPES[p.shape] || SHAPES.box;
    const step = shape.w + 0.04;
    const perLevel = Math.max(1, Math.floor((seg - 0.08) / step));
    const count = Math.max(1, Math.min(p.stock, perLevel * 4));
    const mesh = new THREE.InstancedMesh(shape.geo, productMaterials(p), count);
    const centre = -usable / 2 + seg * i + seg / 2;
    let k = 0;
    for (const lv of [2, 1, 3, 0]) {                         // eye level first
      for (let j = 0; j < perLevel && k < count; j++, k++) {
        const t = centre + (j - (perLevel - 1) / 2) * step;
        m4.compose(facePoint(f, t, LEVEL_Y[lv] + shape.h / 2, 0.05), rot, one);
        mesh.setMatrixAt(k, m4);
      }
    }
    mesh.userData = { product: p, hidden: [], home: facePoint(f, centre, 1.0, 0.7), face: f };   // where you stand to put it back
    productGroup.add(mesh);
    pickables.push(mesh);
    productMeshes.set(p.id, mesh);

    const tag = priceTag(p);
    tag.position.copy(facePoint(f, centre, 1.07, 0.315));
    tag.rotation.y = faceRot(f);
    productGroup.add(tag);
  });
}

function buildProducts() {
  // clear previous
  for (const o of [...productGroup.children]) {
    productGroup.remove(o);
    if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => { m.map?.dispose(); m.dispose(); });
    if (o.geometry && !Object.values(SHAPES).some(s => s.geo === o.geometry)) o.geometry.dispose();
  }
  pickables = [];
  productMeshes.clear();

  const regular = products.filter(p => !p.on_sale);
  const sale = products.filter(p => p.on_sale).sort((a, b) => a.days_left - b.days_left);

  // the admin's "Edit store" layout: which section stands on which shelf
  if (LAYOUT.some(l => l.slot.startsWith('A5')) && !a5Built) {
    a5Built = true;                                    // the free spot gets a new shelf
    buildShelf({ axis: 'z', pos: 14.5, from: -5, to: 5, sides: [-1, 1], keys: ['A5W', 'A5E'] });
  }
  const byKey = Object.fromEntries(faces.map((f, i) => [f.key, i]));
  const slotsOf = {};
  for (const l of LAYOUT) if (byKey[l.slot] !== undefined) (slotsOf[l.section] ||= []).push(byKey[l.slot]);
  const cats = [...new Set(regular.map(p => p.category))].sort();
  if (!LAYOUT.length) cats.forEach((cat, i) => { slotsOf[cat] = [i % faces.length]; });

  const perFace = faces.map(() => []);
  const faceCats = faces.map(() => []);
  const faceColor = faces.map(() => null);
  const homeless = [];
  cats.forEach(cat => {
    const items = regular.filter(p => p.category === cat);
    const fs = slotsOf[cat];
    if (!fs?.length) { homeless.push(cat); return; }
    const per = Math.ceil(items.length / fs.length);          // one section on several shelves: split it
    fs.forEach((fi, k) => {
      const part = items.slice(k * per, (k + 1) * per);
      if (!part.length) return;
      perFace[fi].push(...part);
      if (!faceCats[fi].includes(cat)) faceCats[fi].push(cat);
      faceColor[fi] = faceColor[fi] || SECTION_COLORS[cat];
    });
  });
  // a section without a shelf goes to the emptiest shelf, so nothing disappears
  homeless.forEach(cat => {
    const fi = perFace.reduce((b, l, i) => l.length < perFace[b].length ? i : b, 0);
    perFace[fi].push(...regular.filter(p => p.category === cat));
    faceCats[fi].push(cat);
    faceColor[fi] = faceColor[fi] || SECTION_COLORS[cat];
  });

  faces.forEach((f, fi) => {
    f.label = faceCats[fi].join(' & ');
    fillFace(f, perFace[fi]);
    if (f.label) {
      const s = makeSign(f.label, { w: Math.min(3.4, f.len * 0.4), h: 0.5, bg: faceColor[fi] || '#0f766e' });
      s.position.copy(facePoint(f, 0, 2.5)); s.position[f.axis === 'z' ? 'x' : 'z'] = f.signC;
      s.rotation.y = faceRot(f);
      productGroup.add(s);
    }
  });

  // sale corner
  const half = Math.ceil(sale.length / 2);
  fillFace(saleFaces[0], sale.slice(0, half));
  fillFace(saleFaces[1], sale.slice(half));
  saleFaces.forEach(f => f.label = 'Sale Corner');
  if (!sale.length) {
    const s = makeSign('No sale items today', { w: 3, h: 0.5, bg: '#ffffff', fg: '#b91c1c' });
    s.position.set(15.3, 1.4, -15.2); productGroup.add(s);
  }
}

// ---------------------------------------------------------------------
//  Cart
// ---------------------------------------------------------------------
const HIDDEN = new THREE.Matrix4().makeTranslation(0, -100, 0);

function takeFromShelf(p, instanceId) {
  const mesh = productMeshes.get(p.id);
  if (!mesh) return;
  if (instanceId === undefined) {
    // take any visible instance (used by the + button)
    for (let i = mesh.count - 1; i >= 0; i--) {
      if (!mesh.userData.hidden.some(h => h.i === i)) { instanceId = i; break; }
    }
    if (instanceId === undefined) return;
  }
  const m = new THREE.Matrix4();
  mesh.getMatrixAt(instanceId, m);
  mesh.userData.hidden.push({ i: instanceId, m });
  mesh.setMatrixAt(instanceId, HIDDEN);
  mesh.instanceMatrix.needsUpdate = true;
  mesh.boundingSphere = null;
}

function putBackOnShelf(p) {
  const mesh = productMeshes.get(p.id);
  const h = mesh?.userData.hidden.pop();
  if (!h) return;
  mesh.setMatrixAt(h.i, h.m);
  mesh.instanceMatrix.needsUpdate = true;
  mesh.boundingSphere = null;
}

let IS_ADMIN = false;                      // staff logged in -> cannot buy
const cartOrder = [];                      // product ids in the order they went into the cart

function addToCart(p, instanceId, alreadyInHand = false) {
  if (IS_ADMIN) { toast('👤 You are logged in as admin – staff cannot buy. Log out first.'); return false; }
  const line = cart.get(p.id) || { p, qty: 0 };
  if (line.qty >= p.stock) { toast(`No more ${p.name} in stock`); return false; }
  line.qty++;
  cart.set(p.id, line);
  cartOrder.push(p.id);
  if (!alreadyInHand) takeFromShelf(p, instanceId);
  updateCartHud(true);
  return true;
}

function removeFromCart(p) {
  const line = cart.get(p.id);
  if (!line) return;
  line.qty--;
  if (line.qty <= 0) cart.delete(p.id);
  cartOrder.splice(cartOrder.lastIndexOf(p.id), 1);
  putBackOnShelf(p);
  updateCartHud();
}

/** A product from your cart whose shelf spot is right in front of you (so you can put it back there). */
function returnable() {
  if (!cart.size) return null;
  if (hovered && cart.has(hovered.p.id)) return hovered.p;
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
  let best = null, bd = 1.9;
  for (const { p } of cart.values()) {
    const { home: h, face: f } = productMeshes.get(p.id)?.userData || {};
    if (!h) continue;
    if (((f.axis === 'z' ? camera.position.x : camera.position.z) - f.c) * f.n < -0.05) continue;   // other side of the shelf
    const dx = h.x - camera.position.x, dz = h.z - camera.position.z, d = Math.hypot(dx, dz);
    if (d < bd && (d < 0.6 || (dx * fx + dz * fz) / d > 0.35)) { bd = d; best = p; }
  }
  return best;
}

/** Q (or the phone button): put one product back in its place on the shelf. */
function putBack() {
  const p = returnable();
  if (!p) { toast(cart.size ? 'Go to the shelf where you took it to put it back' : 'Your cart is empty'); return; }
  removeFromCart(p);
  beep(660, 0.07, 'triangle', 0.06);
  toast(`↩ Put back ${p.name}`);
}

function clearCart() {
  cart.clear();
  cartOrder.length = 0;
  updateCartHud();
}

// ---------------------------------------------------------------------
//  The shopping cart you push (with your hands on the handle)
// ---------------------------------------------------------------------
const cartRig = new THREE.Group();        // follows the player
const cartModel = new THREE.Group();
const cartItems = new THREE.Group();      // products inside the cart
cartRig.add(cartModel);
cartModel.add(cartItems);
scene.add(cartRig);

/** A cylinder from point a to point b (rods, arms). */
function rod(a, b, r, material, parent) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, dir.length(), 10), material);
  m.position.copy(a).addScaledVector(dir, 0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  parent.add(m);
  return m;
}

{
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  // wire mesh texture (transparent squares)
  const [wc, wg] = canvas(64, 64);
  wg.strokeStyle = '#e5e7eb'; wg.lineWidth = 5;
  for (let i = 0; i <= 64; i += 16) { wg.beginPath(); wg.moveTo(i, 0); wg.lineTo(i, 64); wg.stroke(); wg.beginPath(); wg.moveTo(0, i); wg.lineTo(64, i); wg.stroke(); }
  const wireTex = new THREE.CanvasTexture(wc); wireTex.wrapS = wireTex.wrapT = THREE.RepeatWrapping;
  const wire = (w, h) => {
    const t = wireTex.clone(); t.needsUpdate = true; t.repeat.set(w * 9, h * 9);
    return new THREE.MeshStandardMaterial({ map: t, transparent: true, alphaTest: 0.35, side: THREE.DoubleSide, metalness: 0.75, roughness: 0.3 });
  };
  const metal = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.85, roughness: 0.25 });
  const red = mat(0xdc2626, { roughness: 0.4 });
  const W2 = 0.28, ZB = -0.95, ZF = -1.8, Y0 = 0.55, Y1 = 0.98;
  const zc = (ZB + ZF) / 2, len = ZB - ZF, h = Y1 - Y0;

  const plane = (w, hh, m, x, y, z, rx = 0, ry = 0) => {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(w, hh), m);
    p.position.set(x, y, z); p.rotation.set(rx, ry, 0); cartModel.add(p); return p;
  };
  plane(W2 * 2, len, wire(W2 * 2, len), 0, Y0, zc, -Math.PI / 2);                 // bottom
  plane(len, h, wire(len, h), -W2, Y0 + h / 2, zc, 0, Math.PI / 2);               // sides
  plane(len, h, wire(len, h), W2, Y0 + h / 2, zc, 0, Math.PI / 2);
  plane(W2 * 2, h, wire(W2 * 2, h), 0, Y0 + h / 2, ZF);                          // front
  plane(W2 * 2, h + 0.08, wire(W2 * 2, h), 0, Y0 + (h + 0.08) / 2, ZB);          // back
  plane(W2 * 2 - 0.04, len - 0.1, wire(0.5, 0.7), 0, 0.17, zc, -Math.PI / 2);     // lower tray
  // top rails + frame
  for (const [a, b] of [[V(-W2, Y1, ZB), V(-W2, Y1, ZF)], [V(W2, Y1, ZB), V(W2, Y1, ZF)], [V(-W2, Y1, ZF), V(W2, Y1, ZF)],
                        [V(-W2, Y1 + 0.08, ZB), V(W2, Y1 + 0.08, ZB)], [V(-W2, Y0, ZB), V(-W2, 0.12, ZB + 0.02)],
                        [V(W2, Y0, ZB), V(W2, 0.12, ZB + 0.02)], [V(-W2, Y0, ZF), V(-0.22, 0.12, ZF + 0.08)],
                        [V(W2, Y0, ZF), V(0.22, 0.12, ZF + 0.08)], [V(-0.22, 0.12, ZB), V(-0.22, 0.12, ZF + 0.08)],
                        [V(0.22, 0.12, ZB), V(0.22, 0.12, ZF + 0.08)]]) rod(a, b, 0.011, metal, cartModel);
  // handle with red grip
  rod(V(-W2, Y1 + 0.08, ZB), V(-W2, 1.16, -0.84), 0.012, metal, cartModel);
  rod(V(W2, Y1 + 0.08, ZB), V(W2, 1.16, -0.84), 0.012, metal, cartModel);
  rod(V(-W2 - 0.01, 1.16, -0.84), V(W2 + 0.01, 1.16, -0.84), 0.024, red, cartModel);
  // wheels
  const wheelGeo = new THREE.CylinderGeometry(0.05, 0.05, 0.035, 14);
  for (const [x, z] of [[-0.22, ZB + 0.02], [0.22, ZB + 0.02], [-0.22, ZF + 0.08], [0.22, ZF + 0.08]]) {
    const w = new THREE.Mesh(wheelGeo, mat(0x111827)); w.rotation.z = Math.PI / 2; w.position.set(x, 0.05, z); cartModel.add(w);
  }
  // J&A plate on the front
  const plate = makeSign('J&A', { w: 0.3, h: 0.1, bg: '#1d6fd8' });
  plate.position.set(0, Y0 + 0.2, ZF - 0.005); plate.rotation.y = Math.PI; cartModel.add(plate);

  // your arms and hands holding the handle
  const sleeve = mat(0x1d4ed8), skin = mat(0xc68863, { roughness: 0.6 });
  for (const s of [-1, 1]) {
    rod(V(s * 0.3, 1.32, -0.18), V(s * 0.19, 1.17, -0.8), 0.05, sleeve, cartRig);
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.055, 14, 10), skin);
    hand.scale.set(1, 0.8, 1.35); hand.position.set(s * 0.18, 1.17, -0.83); cartRig.add(hand);
    for (let f = 0; f < 4; f++) {                     // fingers around the grip
      const fin = new THREE.Mesh(new THREE.CapsuleGeometry(0.012, 0.03, 4, 8), skin);
      fin.position.set(s * (0.15 + f * 0.022), 1.15, -0.865); fin.rotation.x = 1.2; cartRig.add(fin);
    }
  }
}

/** Shows every product of the basket inside the 3D cart. */
function rebuildCartVisual(newest = false) {
  cartItems.clear();
  const ids = cartOrder.slice(0, 45);
  ids.forEach((id, i) => {
    const p = cart.get(id)?.p;
    const src = productMeshes.get(id);
    if (!p) return;
    const shape = SHAPES[p.shape] || SHAPES.box;
    const m = new THREE.Mesh(shape.geo, src ? src.material : productMaterials(p));
    const col = i % 3, row = Math.floor(i / 3) % 5, layer = Math.floor(i / 15);
    m.scale.setScalar(0.8);
    m.position.set(-0.16 + col * 0.16, 0.56 + shape.h * 0.4 + layer * 0.2, -1.05 - row * 0.165);
    m.rotation.set(shape.round ? 0 : 0.15 * Math.sin(i * 2.1), i * 1.7, shape.round ? 0 : 0.12 * Math.cos(i));
    m.userData.baseY = m.position.y;
    if (newest && i === ids.length - 1) { m.userData.fall = 0.45; m.position.y += 0.45; }   // drops into the cart
    cartItems.add(m);
  });
}

let cartSway = 0, lastYaw = 0;
function updateCartRig(dt) {
  if (state === 'scanning') return;                    // parked at the cashier
  // the cart only appears once you put a product in it (never for the admin)
  cartRig.visible = state !== 'cinematic' && state !== 'intro' && !IS_ADMIN && cart.size > 0;
  cartRig.children.forEach(c => { c.visible = true; });    // hands back on the handle
  cartRig.position.set(camera.position.x, 0, camera.position.z);
  updateCartSwing(dt);
  cartRig.rotation.y = yaw + cartOff;
  const turn = (yaw - lastYaw) / Math.max(dt, 0.001);
  lastYaw = yaw;
  cartSway += (THREE.MathUtils.clamp(-turn * 0.02, -0.06, 0.06) - cartSway) * Math.min(1, dt * 6);
  cartModel.rotation.z = cartSway;
  cartModel.position.y = (jumpY > 0 ? 0 : Math.abs(Math.sin(bobT)) * 0.008);
  for (const m of cartItems.children) {          // the newest product drops in
    if (m.userData.fall > 0) {
      m.userData.fall = Math.max(0, m.userData.fall - dt * 1.6);
      m.position.y = m.userData.baseY + m.userData.fall;
    }
  }
}

/** How deep the cart would be inside shelves/walls if you stood at (x, z) with the cart turned to angle a (0 = not touching). */
function cartDepth(x, z, a) {
  if (!cartRig.visible) return 0;                      // no cart, nothing to bump
  const fx = -Math.sin(a), fz = -Math.cos(a), rx = Math.cos(a), rz = -Math.sin(a);
  let depth = 0;
  for (const d of [0.8, 1.1, 1.45, 1.85])              // points all over the cart: front to back...
    for (const w of [-0.32, 0, 0.32]) {                // ...and left to right
      const px = x + fx * d + rx * w, pz = z + fz * d + rz * w;
      for (const c of colliders) {
        const m = Math.min(px - c.minX, c.maxX - px, pz - c.minZ, c.maxZ - pz) + 0.04;
        if (m > 0) depth += m;
      }
    }
  return depth;
}

// When you turn towards a shelf, the cart swings to your side instead of going through it
let cartOff = 0;                                       // cart angle compared to where you look
const SWINGS = [0, 0.35, -0.35, 0.7, -0.7, 1.05, -1.05, 1.4, -1.4, 1.75, -1.75, 2.1, -2.1];
function updateCartSwing(dt) {
  const { x, z } = camera.position;
  let target = cartOff, best = Infinity;
  for (const o of SWINGS) {
    const d = cartDepth(x, z, yaw + o);
    // prefer straight ahead, then the side the cart is already on
    const cost = d * 100 + Math.abs(o) + (o && Math.sign(o) !== Math.sign(cartOff || o) ? 0.5 : 0);
    if (cost < best) { best = cost; target = o; }
  }
  cartOff += (target - cartOff) * Math.min(1, dt * 9);
}

const cartTotals = () => {
  let total = 0, saved = 0, count = 0;
  for (const { p, qty } of cart.values()) {
    total += p.final_price * qty; saved += (p.price - p.final_price) * qty; count += qty;
  }
  return { total, saved, count };
};

function updateCartHud(newest = false) {
  rebuildCartVisual(newest);
  const { total, count } = cartTotals();
  $('#cartCount').textContent = count;
  $('#cartTotal').textContent = money(total);
  const b = $('#cartBadge');
  b.classList.remove('bump'); void b.offsetWidth; b.classList.add('bump');
}

function renderMiniCart() {
  const el = $('#pauseCart');
  if (!cart.size) { el.innerHTML = '<div><span>Your basket is empty</span></div>'; return; }
  const { total } = cartTotals();
  el.innerHTML = [...cart.values()].map(({ p, qty }) =>
    `<div><span>${qty} × ${esc(p.name)}${p.on_sale ? ' 🔥' : ''}</span><span>${money(p.final_price * qty)}</span></div>`).join('')
    + `<div style="border-top:1px solid rgba(255,255,255,.2);margin-top:6px;padding-top:6px"><b>Total</b><b>${money(total)}</b></div>`;
}

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---------------------------------------------------------------------
//  Pointer lock & UI states
// ---------------------------------------------------------------------
function lockMouse() {
  if (PHONE) {                                   // phones have no mouse lock: just start playing
    if (state === 'paused') {
      $('#pause').classList.add('hidden');
      for (const k in keys) keys[k] = false;
      firstStart = false;
      state = 'play';
    }
    return;
  }
  try {
    const r = renderer.domElement.requestPointerLock();
    if (r && r.catch) r.catch(() => toast('Click again to continue'));
  } catch { toast('Click again to continue'); }
}

let firstStart = true;
function showPause() {
  state = 'paused';
  renderMiniCart();
  $('#pauseTitle').textContent = firstStart ? 'Welcome to J&A Supermarket!' : 'Paused';
  $('#pauseText').textContent = PHONE
    ? (firstStart ? 'Tap anywhere to start shopping. Turn your phone sideways for the best view.' : 'Tap anywhere to go back into the store.')
    : (firstStart ? 'Click anywhere to start shopping.' : 'Your mouse is free. Click anywhere to go back into the store.');
  $('#resumeBtn').textContent = firstStart ? '▶ Start shopping' : '▶ Continue shopping';
  $('#pause').classList.remove('hidden');
}

document.addEventListener('pointerlockchange', () => {
  const locked = document.pointerLockElement === renderer.domElement;
  if (locked && state === 'paused') {
    $('#pause').classList.add('hidden');
    for (const k in keys) keys[k] = false;
    firstStart = false;
    state = 'play';
  } else if (!locked && state === 'play') {
    showPause();
  } else if (!locked && state === 'inspect') {
    endInspect(false);
    showPause();
  }
});

// the whole pause screen is clickable
$('#pause').addEventListener('click', () => { actx?.resume?.(); lockMouse(); });

function openModal(id) {
  state = 'modal';
  document.exitPointerLock?.();
  $(id).classList.remove('hidden');
}

function closeModals() {
  document.querySelectorAll('#checkout, #adminDoor').forEach(m => m.classList.add('hidden'));
  stopCamera($('#faceVideo'));
  rebuildCartVisual();            // products go back into the cart if you didn't pay
  showPause();
}
document.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', closeModals));

addEventListener('keydown', e => {
  keys[e.code] = true;
  if (state === 'play' && e.code === 'Space') { e.preventDefault(); jump(); }
  else if (state === 'play' && e.code === 'KeyE') interact();
  else if (state === 'play' && e.code === 'KeyQ') putBack();
  else if (state === 'play' && e.code === 'KeyF' && hovered) startInspect();
  else if (state === 'inspect' && e.code === 'KeyF') endInspect(false);
});
addEventListener('keyup', e => { keys[e.code] = false; });

addEventListener('mousemove', e => {
  if (document.pointerLockElement !== renderer.domElement) return;
  if (state === 'play') {
    yaw -= e.movementX * 0.0022;
    pitch -= e.movementY * 0.0022;
    pitch = Math.max(-1.35, Math.min(1.35, pitch));
  } else if (state === 'inspect') {
    inspecting.ry += e.movementX * 0.012;
    inspecting.rx += e.movementY * 0.012;
    inspecting.idle = 0;
  }
});

addEventListener('contextmenu', e => e.preventDefault());

renderer.domElement.addEventListener('mousedown', e => {
  if (PHONE) return;                             // phone mode uses the on-screen buttons
  if (state === 'inspect') {
    if (e.button === 0) endInspect(true);        // left: into the basket
    else if (e.button === 2) endInspect(false);  // right: put it back
    return;
  }
  if (state !== 'play' || !hovered) return;
  if (e.button === 2) { startInspect(); return; }
  if (e.button !== 0) return;
  if (addToCart(hovered.p, hovered.instanceId)) {
    beep(1320, 0.07, 'square', 0.06);
    toast(`Added ${hovered.p.name} – ${money(hovered.p.final_price)}`);
    hovered = null;
  }
});

// ---------------------------------------------------------------------
//  Inspect a product (take it in your hand and turn it around)
// ---------------------------------------------------------------------
let inspecting = null;
const STORAGE = {
  Dairy: 'Keep refrigerated (2–6 °C)', Drinks: 'Best served chilled', Snacks: 'Store in a cool, dry place',
  Pantry: 'Keep in a dry cupboard', Bakery: 'Best eaten fresh', Household: 'Keep away from children',
};

function barcodeFor(id) {
  const digits = ('528' + String(id).padStart(9, '0')).split('').map(Number);   // 528 = Lebanon
  const sum = digits.reduce((s, d, i) => s + d * (i % 2 ? 3 : 1), 0);
  return digits.join('') + ((10 - sum % 10) % 10);
}

function startInspect() {
  const { p, instanceId } = hovered;
  takeFromShelf(p, instanceId);
  const src = productMeshes.get(p.id);
  const mats = (Array.isArray(src.material) ? src.material : [src.material]).map(m => {
    const c = m.clone(); c.depthTest = false; c.depthWrite = false; return c;
  });
  const mesh = new THREE.Mesh((SHAPES[p.shape] || SHAPES.box).geo, mats);
  mesh.renderOrder = 999;
  mesh.scale.setScalar(p.shape === 'can' ? 1.7 : 1.3);
  scene.add(mesh);
  inspecting = { p, mesh, rx: 0.15, ry: -0.5, idle: 0 };
  state = 'inspect';
  hovered = null;
  beep(500, 0.06, 'triangle', 0.06);

  const days = p.days_left;
  const fresh = days === null ? 100 : Math.max(4, Math.min(100, days / 30 * 100));
  const freshColor = days === null || days > 14 ? '#22c55e' : days > 7 ? '#eab308' : '#ef4444';
  const left = p.stock - (cart.get(p.id)?.qty || 0);
  $('#inspectCard').innerHTML = `
    <div class="cat">${p.brand ? esc(p.brand) + ' · ' : ''}${esc(p.category)}</div>
    <h2>${esc(p.name)}</h2>
    <div class="price">${p.on_sale ? `<s>${money(p.price)}</s>` : ''}${money(p.final_price)}
      ${p.on_sale ? `<span class="badge">-${p.discount}%</span>` : ''}</div>
    <dl>
      <dt>Expiry</dt><dd>${p.expiry_date || 'Does not expire'}
        <div class="fresh"><div style="width:${fresh}%;background:${freshColor}"></div></div>
        <small>${days === null ? 'Non-food item' : days === 0 ? 'Expires today!' : days + ' days left'}</small></dd>
      <dt>In stock</dt><dd>${left} left</dd>
      <dt>Storage</dt><dd>${STORAGE[p.category] || 'Store in a cool, dry place'}</dd>
      <dt>Package</dt><dd style="text-transform:capitalize">${p.shape}</dd>
      <dt>Card points</dt><dd>⭐ +${Math.floor(p.final_price * POINTS.perDollar)} points</dd>
    </dl>
    ${p.on_sale ? '<p class="small" style="color:#b91c1c">🔥 On sale because it is close to its expiry date.</p>' : ''}
    <div class="barcode"><div class="bars"></div>${barcodeFor(p.id)}</div>`;
  $('#inspect').classList.remove('hidden');
  $('#productTip').classList.add('hidden');
  $('#crosshair').classList.add('hidden');
}

function endInspect(addIt) {
  if (!inspecting) return;
  const { p, mesh } = inspecting;
  scene.remove(mesh);
  mesh.material.forEach(m => m.dispose());
  inspecting = null;
  $('#inspect').classList.add('hidden');
  $('#crosshair').classList.remove('hidden');
  if (addIt && addToCart(p, undefined, true)) {
    beep(1320, 0.07, 'square', 0.06);
    toast(`Added ${p.name} – ${money(p.final_price)}`);
  } else {
    putBackOnShelf(p);
  }
  if (state === 'inspect') state = 'play';
}

const _off = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler();
function updateInspect(dt) {
  const it = inspecting;
  it.idle += dt;
  if (it.idle > 1.5) it.ry += dt * 0.6;              // slow spin when you don't move the mouse
  _off.set(-0.17, -0.01, -0.8).applyQuaternion(camera.quaternion);
  it.mesh.position.copy(camera.position).add(_off);
  _q.setFromEuler(_e.set(it.rx, it.ry, 0, 'YXZ'));
  it.mesh.quaternion.copy(camera.quaternion).multiply(_q);
}

// ---------------------------------------------------------------------
//  Entering the store: the doors open by themselves after loading
// ---------------------------------------------------------------------
let enterT = 0;
function startEntering() {
  loadStep(3);
  document.querySelectorAll('#loadSteps li').forEach(li => { li.classList.add('done'); li.classList.remove('active'); });
  $('#intro').setAttribute('aria-busy', 'false');
  $('#intro').classList.add('fade');
  setTimeout(() => $('#intro').classList.add('hidden'), 900);
  $('#hud').classList.remove('hidden');
  state = 'entering';
  enterT = 0;
  yaw = 0; pitch = -0.05;
}

const ease = t => t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;

function updateEntering(dt) {
  enterT += dt;
  if (enterT > 0.8 && entrance.target === 0 && enterT < 5) { entrance.target = 1; dingDong(); }
  const t = Math.min(1, Math.max(0, (enterT - 1.5) / 3.8));
  camera.position.z = 30 - ease(t) * 18;            // 30 -> 12
  camera.position.y = EYE + Math.sin(t * Math.PI * 7) * 0.03 * (1 - t);
  pitch = -0.05 + ease(t) * 0.05;
  if (enterT > 5.4) {
    entrance.target = 0;
    showPause();
    // download Face ID in the background so the staff door is fast later
    if (cameraSupported()) setTimeout(() => loadFaceModels().catch(() => {}), 3000);
  }
}

// ---------------------------------------------------------------------
//  Movement
// ---------------------------------------------------------------------
function blocked(x, z) {
  for (const c of colliders) {
    if (x + RADIUS > c.minX && x - RADIUS < c.maxX && z + RADIUS > c.minZ && z - RADIUS < c.maxZ) return true;
  }
  return false;
}

let bobT = 0;
let jumpY = 0, jumpV = 0;            // height above the floor and up/down speed
const GRAVITY = 14, JUMP_SPEED = 4.6;
function jump() {
  if (jumpY > 0) return;              // only from the floor
  jumpV = JUMP_SPEED;
  beep(420, 0.08, 'triangle', 0.05);
}

function updateMovement(dt) {
  let f = 0, s = 0;
  if (keys.KeyW || keys.ArrowUp) f += 1;
  if (keys.KeyS || keys.ArrowDown) f -= 1;
  if (keys.KeyD || keys.ArrowRight) s += 1;
  if (keys.KeyA || keys.ArrowLeft) s -= 1;
  if (joy.active) { f -= joy.y; s += joy.x; }    // phone joystick
  const speed = (keys.ShiftLeft || keys.ShiftRight) ? 6 : 3.2;
  const len = Math.hypot(f, s);
  if (len) {
    f /= len; s /= len;
    const dx = (-Math.sin(yaw) * f + Math.cos(yaw) * s) * speed * dt;
    const dz = (-Math.cos(yaw) * f - Math.sin(yaw) * s) * speed * dt;
    const p = camera.position;
    // the cart in front must not go into shelves (if it already touches one, you can still back away)
    const now = cartDepth(p.x, p.z, yaw + cartOff);
    const cartFree = (x, z) => { const d = cartDepth(x, z, yaw + cartOff); return d === 0 || d < now; };
    if (!blocked(p.x + dx, p.z) && cartFree(p.x + dx, p.z)) p.x += dx;
    if (!blocked(p.x, p.z + dz) && cartFree(p.x, p.z + dz)) p.z += dz;
    if (jumpY === 0) bobT += dt * speed * 2.2;
  }
  // jumping: go up, gravity pulls back down
  if (jumpV !== 0 || jumpY > 0) {
    jumpV -= GRAVITY * dt;
    jumpY += jumpV * dt;
    if (jumpY <= 0) { jumpY = 0; jumpV = 0; beep(140, 0.08, 'sine', 0.08); }   // landing thud
  }
  camera.position.y = EYE + jumpY + (jumpY === 0 ? Math.sin(bobT) * 0.035 : 0);
}

// ---------------------------------------------------------------------
//  Looking at products / places
// ---------------------------------------------------------------------
const ray = new THREE.Raycaster();
ray.far = PHONE ? 3.8 : 3.2;
let hovered = null;
const center = new THREE.Vector2(0, 0);
// phone mode: also look a little around the circle, so a product is easier to hit with a thumb
const AIM = PHONE ? [[0, 0], [0.05, 0], [-0.05, 0], [0, 0.07], [0, -0.07], [0.09, 0], [-0.09, 0]] : [[0, 0]];
const _aim = new THREE.Vector2();

function updateHover() {
  let hit;
  for (const [x, y] of AIM) {
    ray.setFromCamera(_aim.set(x, y), camera);
    hit = ray.intersectObjects([...pickables, ...occluders], false)
      .find(h => !h.object.userData.hidden || !h.object.userData.hidden.some(k => k.i === h.instanceId));
    if (hit && !hit.object.userData.product) hit = null;          // a shelf wall is in front: nothing behind it
    if (hit) break;
  }
  const tip = $('#productTip');
  if (hit && hit.instanceId !== undefined) {
    const p = hit.object.userData.product;
    hovered = { p, instanceId: hit.instanceId };
    const left = p.stock - (cart.get(p.id)?.qty || 0);
    const exp = p.days_left === null ? 'No expiry date'
      : p.days_left === 0 ? 'Expires TODAY' : `Expires in ${p.days_left} day${p.days_left === 1 ? '' : 's'}`;
    tip.innerHTML = `<b>${esc(p.name)}</b>${p.on_sale ? `<span class="sale">-${p.discount}%</span>` : ''}<br>`
      + (p.on_sale ? `<span class="old">${money(p.price)}</span>` : '') + `<b>${money(p.final_price)}</b>`
      + `<small>${exp} · ${left} left</small>`
      + (PHONE ? `<div class="tip-keys"><span>🛒 Add</span><span>🔍 Inspect</span></div>`
               : `<div class="tip-keys"><span><kbd>Left-click</kbd> Add to cart</span><span><kbd>Right-click</kbd> Inspect</span>`
                 + (cart.has(p.id) ? `<span><kbd>Q</kbd> Put back</span>` : '') + `</div>`);
    tip.classList.remove('hidden');
    $('#crosshair').classList.add('active');
  } else {
    hovered = null;
    tip.classList.add('hidden');
    $('#crosshair').classList.remove('active');
  }
}

const near = (pt, d) => Math.hypot(camera.position.x - pt.x, camera.position.z - pt.z) < d;

function updateHint() {
  const hint = $('#hint');
  let text = '';
  if (near(CASHIER_POINT, 2.4)) text = cart.size ? 'Press E to pay at the cashier' : 'Your basket is empty – grab some products first';
  else if (near(ADMIN_POINT, 2.2)) text = 'Press E for Face ID (staff only)';
  else if (camera.position.z > 13.5) text = cart.size
    ? "You can't leave until you pay at the cashier 🛒"   // products in the cart
    : 'Goodbye – see you again! 👋';                         // empty cart
  else if (!hovered && state === 'play') {
    const p = returnable();
    if (p) text = PHONE ? `Tap ↩ to put back ${p.name}` : `Press Q to put back ${p.name}`;
  }
  hint.textContent = text;
  hint.classList.toggle('hidden', !text);
}

function zoneName() {
  const { x, z } = camera.position;
  if (x < -6 && x > -18 && z > 7) return 'Cashier';
  if (x > 10.5 && z < -8.5) return 'Sale Corner 🔥';
  if (x < -12 && z < -12) return 'Staff Door';
  if (z > 12) return 'Entrance';
  let best = null, bd = 3.2;
  for (const f of faces) {
    const along = f.axis === 'z' ? z : x;
    if (along < f.mid - f.len / 2 || along > f.mid + f.len / 2 || !f.label) continue;
    const d = Math.abs((f.axis === 'z' ? x : z) - f.c);
    if (d < bd) { bd = d; best = f; }
  }
  return best ? best.label : 'Store';
}

function interact() {
  if (near(CASHIER_POINT, 2.4)) {
    if (IS_ADMIN) { toast('👤 Staff cannot buy while logged in as admin. Log out first (Esc → Log out).'); return; }
    if (!cart.size) { toast('Your cart is empty'); say('Hi! Your cart is empty – grab some products first.'); return; }
    startScanScene();
  } else if (near(ADMIN_POINT, 2.2)) {
    openAdminDoor();
  }
}

// ---------------------------------------------------------------------
//  The cashier talks (speech bubble only, no sound)
// ---------------------------------------------------------------------
const bubble = document.createElement('div');
bubble.className = 'bubble hidden';
document.body.appendChild(bubble);
let bubbleT = 0;
const _head = new THREE.Vector3();

/** The cashier "talks" with a speech bubble above the head (no sound). */
function say(text) {
  bubble.textContent = text;
  bubble.classList.remove('hidden');
  bubbleT = Math.max(2.8, text.length * 0.075);
}

function updateBubble(dt) {
  if (bubble.classList.contains('hidden')) return;
  bubbleT -= dt;
  _head.set(cashierNPC.position.x, 2.15, cashierNPC.position.z).project(camera);
  const onScreen = _head.z < 1 && Math.abs(_head.x) < 1.1 && Math.abs(_head.y) < 1.1 && near(CASHIER_POINT, 9);
  bubble.style.left = ((_head.x + 1) / 2 * innerWidth) + 'px';
  bubble.style.top = ((1 - _head.y) / 2 * innerHeight) + 'px';
  bubble.style.opacity = onScreen ? 1 : 0;
  if (bubbleT <= 0) bubble.classList.add('hidden');
}

// ---------------------------------------------------------------------
//  Cashier scene: you unload the cart, the belt brings the products,
//  the cashier scans them one by one, then prints the receipt.
// ---------------------------------------------------------------------
let scan = null;
const scanBeep = () => { beep(1850, 0.11, 'square', 0.07); beep(2400, 0.05, 'square', 0.03, 0.02); };
const failBeep = () => beep(320, 0.18, 'square', 0.05);
const chaChing = () => { beep(1568, 0.12, 'triangle', 0.12); beep(2093, 0.35, 'triangle', 0.12, 0.12); };
const printerSound = () => { for (let i = 0; i < 14; i++) beep(140 + (i % 2) * 40, 0.05, 'sawtooth', 0.025, i * 0.06); };
const BELT_FRONT = -10.3, BELT_START = -8.2, BELT_Y = 1.035, GAP = 0.3, BELT_SPEED = 1.1;
const CART_PARK = { x: -7.45, z: 9.0, yaw: Math.PI / 2 };

// receipt paper that comes out of the register
const paper = new THREE.Mesh(new THREE.PlaneGeometry(0.09, 1), new THREE.MeshStandardMaterial({ color: 0xfffef5, side: THREE.DoubleSide }));
paper.position.set(-11.6, 1.31, 10.02); paper.scale.y = 0.001; paper.visible = false;
scene.add(paper);

function startScanScene() {
  const queue = cartOrder.map(id => cart.get(id).p);   // in the order you took them
  state = 'scanning';
  document.exitPointerLock?.();
  $('#hint').classList.add('hidden'); $('#productTip').classList.add('hidden');
  $('#crosshair').classList.add('hidden');
  $('#scanLines').innerHTML = ''; $('#scanTotal').textContent = money(0);
  $('#scanCount').textContent = `Cashier: Rana · ${queue.length} item${queue.length > 1 ? 's' : ''}`;
  $('#scanPanel').classList.remove('hidden');
  drawRegister('Hello!', 'Welcome to J&A', 0);
  paper.visible = false; paper.scale.y = 0.001;
  scan = {
    pending: queue, flying: [], belt: [], current: null, unloadT: 0, total: 0, fast: false,
    done: 0, count: queue.length, scanned: 0,
    camFrom: camera.position.clone(), yaw0: yaw, pitch0: pitch, camT: 0,
    yaw1: Math.round((yaw - Math.PI) / (Math.PI * 2)) * Math.PI * 2 + Math.PI,
    cartFrom: { x: cartRig.position.x, z: cartRig.position.z, yaw: cartRig.rotation.y },
    greeted: false,
  };
}

$('#skipScan').addEventListener('click', () => { if (scan) scan.fast = true; });

function scanMesh(p) {
  const src = productMeshes.get(p.id);
  const shape = SHAPES[p.shape] || SHAPES.box;
  const mesh = new THREE.Mesh(shape.geo, src ? src.material : productMaterials(p));
  mesh.userData = { p, h: shape.h };
  scene.add(mesh);
  return mesh;
}

function addScanLine(p) {
  scan.total = Math.round((scan.total + p.final_price) * 100) / 100;
  scan.scanned++;
  const row = document.createElement('div');
  if (p.on_sale) row.className = 'sale';
  row.innerHTML = `<span>${esc(p.name)}</span><span>${money(p.final_price)}</span>`;
  $('#scanLines').appendChild(row);
  $('#scanLines').scrollTop = 1e6;
  $('#scanTotal').textContent = money(scan.total);
  drawRegister(p.name, money(p.final_price) + (p.on_sale ? `  (-${p.discount}%)` : ''), scan.total);
}

const _v = new THREE.Vector3();
function updateScanScene(dt) {
  const s = scan;
  const step = dt * (s.fast ? 5 : 1);

  // 1) you push the cart next to the belt and stand at the counter
  s.camT = Math.min(1, s.camT + dt / 1.3);
  const a = ease(s.camT);
  camera.position.x = THREE.MathUtils.lerp(s.camFrom.x, -9.9, a);
  camera.position.z = THREE.MathUtils.lerp(s.camFrom.z, 8.05, a);
  camera.position.y = EYE;
  yaw = THREE.MathUtils.lerp(s.yaw0, s.yaw1 - 0.25, a);
  pitch = THREE.MathUtils.lerp(s.pitch0, -0.3, a);
  cartRig.position.x = THREE.MathUtils.lerp(s.cartFrom.x, CART_PARK.x, a);
  cartRig.position.z = THREE.MathUtils.lerp(s.cartFrom.z, CART_PARK.z, a);
  cartRig.rotation.y = THREE.MathUtils.lerp(s.cartFrom.yaw, Math.round((s.cartFrom.yaw - CART_PARK.yaw) / (Math.PI * 2)) * Math.PI * 2 + CART_PARK.yaw, a);
  cartRig.children.forEach(c => { if (c !== cartModel) c.visible = s.camT < 0.6; });   // hands let go of the cart
  if (s.camT < 1) return;
  if (!s.greeted) { s.greeted = true; say('Hello! Welcome to J&A Supermarket. Please put your items on the belt.'); }

  // 2) unload: one product at a time flies from the cart onto the belt
  s.unloadT += step;
  if (s.pending.length && s.belt.length + s.flying.length < 7 && s.unloadT > 0.35) {
    s.unloadT = 0;
    const p = s.pending.shift();
    const m = scanMesh(p);
    const from = new THREE.Vector3();
    const visible = cartItems.children.filter(c => c.visible);
    const top = visible[visible.length - 1];
    if (top) { top.getWorldPosition(from); top.visible = false; } else from.set(CART_PARK.x - 1.2, 1.0, CART_PARK.z);
    m.position.copy(from);
    s.flying.push({ m, t: 0, from });
    beep(520, 0.03, 'triangle', 0.03);
  }
  for (const f of [...s.flying]) {
    f.t += step / 0.5;
    const k = Math.min(1, f.t);
    const h = f.m.userData.h;
    f.m.position.set(THREE.MathUtils.lerp(f.from.x, BELT_START, k), THREE.MathUtils.lerp(f.from.y, BELT_Y + h / 2, k) + Math.sin(k * Math.PI) * 0.35,
                     THREE.MathUtils.lerp(f.from.z, 9.95, k));
    f.m.rotation.y = -Math.PI / 2 * k;
    if (k >= 1) { s.flying.splice(s.flying.indexOf(f), 1); s.belt.push(f.m); }
  }

  // 3) the belt moves every product forward to the cashier (they line up)
  let moving = false;
  s.belt.forEach((m, i) => {
    const target = BELT_FRONT + i * GAP;
    if (m.position.x > target + 0.005) { m.position.x = Math.max(target, m.position.x - BELT_SPEED * step); moving = true; }
  });
  if (moving) beltMat.map.offset.x -= step * 0.6;

  // 4) cashier picks up the first product, scans it (sometimes twice!), puts it in the bag
  const arm = cashierArm;
  if (!s.current && s.belt.length && s.belt[0].position.x <= BELT_FRONT + 0.01) {
    s.current = { m: s.belt.shift(), t: 0, tries: Math.random() < 0.18 ? 2 : 1, beeped: 0 };
  }
  if (s.current) {
    const c = s.current, m = c.m, h = m.userData.h;
    c.t += step;
    const LIFT = 0.3, SCAN = LIFT + 0.25 * c.tries, BAG = SCAN + 0.35;
    if (c.t < LIFT) {
      const k = ease(c.t / LIFT);
      m.position.set(THREE.MathUtils.lerp(BELT_FRONT, SCANNER_POS.x, k), BELT_Y + h / 2 + Math.sin(k * Math.PI) * 0.18 + k * 0.06, 9.95 + k * 0.1);
      arm.rotation.x = THREE.MathUtils.lerp(arm.rotation.x, 1.15, 0.3);
    } else if (c.t < SCAN) {
      // wave over the scanner; a failed first try gives a low beep
      const k = (c.t - LIFT) / (SCAN - LIFT);
      m.rotation.z = Math.sin(k * Math.PI * c.tries) * 0.6;
      m.position.y = BELT_Y + h / 2 + 0.06 + Math.sin(k * Math.PI * 2 * c.tries) * 0.03;
      const pass = Math.floor(k * c.tries);
      if (pass >= c.beeped) {
        c.beeped++;
        laser.material.opacity = 1;
        if (c.beeped < c.tries) failBeep();
        else { scanBeep(); addScanLine(m.userData.p); }
      }
    } else if (c.t < BAG) {
      const k = ease((c.t - SCAN) / (BAG - SCAN));
      m.position.set(THREE.MathUtils.lerp(SCANNER_POS.x, BAG_POS.x, k), BELT_Y + h / 2 + 0.06 + Math.sin(k * Math.PI) * 0.35 - k * 0.1, 10.05 - k * 0.05);
      m.rotation.z = 0.5 + k * 1.5;
      arm.rotation.x = 1.15 - k * 0.3;
    } else {
      scene.remove(m);
      s.current = null;
    }
    cashierNPC.rotation.y = c.t < BAG ? -0.45 : 0.2;
  } else {
    arm.rotation.x *= 0.92;
    cashierNPC.rotation.y += (0.2 - cashierNPC.rotation.y) * 0.1;
  }
  laser.material.opacity = Math.max(0.3, laser.material.opacity - dt * 3);

  // 5) all done: total, the receipt prints, then you pay
  if (!s.pending.length && !s.flying.length && !s.belt.length && !s.current) {
    s.done += dt;
    if (!s.said) {
      s.said = true;
      chaChing();
      drawRegister('TOTAL', `${s.scanned} items`, s.total);
      say(`That's ${money(s.total)} please. I'll scan your J&A card.`);
      paper.visible = true; printerSound();
    }
    paper.scale.y = Math.min(0.28, s.done * 0.3);
    paper.position.y = 1.31 + paper.scale.y / 2;
    if (s.done > 1.6) finishScanScene();
  }
}

function finishScanScene() {
  scan = null;
  $('#scanPanel').classList.add('hidden');
  $('#crosshair').classList.remove('hidden');
  openCheckout();
}


// ---------------------------------------------------------------------
//  Checkout: loyalty card + Cash on delivery / Whish Money
// ---------------------------------------------------------------------
// ---- loading screen: 4 real steps with a progress bar
const LOAD_STEPS = ['Checking your account', 'Stocking the shelves', 'Printing labels & prices', 'Opening the doors'];
function loadStep(i) {
  const pct = Math.round((i + 1) / LOAD_STEPS.length * 100);
  $('#progBar').style.width = pct + '%';
  document.querySelector('#intro .progress').setAttribute('aria-valuenow', String(pct));
  document.querySelectorAll('#loadSteps li').forEach((li, k) => { li.classList.toggle('done', k < i); li.classList.toggle('active', k === i); });
  $('#loadText').textContent = `Step ${i + 1} of ${LOAD_STEPS.length} · ${LOAD_STEPS[i]}`;
}
loadStep(0);

let card = null;          // the customer's J&A card = their account
let account = null;       // the logged-in customer (from api/account.php)

/** Only logged-in customers (or staff) can enter the store: otherwise back to the home page to log in. */
async function checkAccount() {
  const res = await fetch('api/account.php?action=status', { cache: 'no-store' });
  const d = await res.json();
  if (!d.logged_in && !d.is_admin) { location.replace('index.html?login=1'); throw new Error('Log in to enter the store.'); }
  account = d.user;
  card = account;
  showAccount();
  $('#introHello').textContent = account ? `Welcome, ${account.full_name.split(' ')[0]}! Your store is almost ready…` : 'Welcome, staff member…';
  loadStep(1);
}
function showAccount() {
  $('#custBar').classList.toggle('hidden', !account);
  if (!account) return;
  $('#custName').textContent = account.full_name;
  $('#custWallet').textContent = money(account.wallet);
}
$('#custLogout').addEventListener('click', async e => {
  e.stopPropagation();
  await fetch('api/account.php?action=logout', { method: 'POST', body: '{}' });
  location.href = 'index.html';
});
$('#custBar').addEventListener('click', e => e.stopPropagation());

async function loyalty(action, body) {
  const res = await fetch('api/loyalty.php?action=' + action, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {})
  });
  const data = await res.json().catch(() => ({ error: 'Server error' }));
  if (!res.ok) throw new Error(data.error || 'Request failed');
  return data;
}

function openCheckout() {
  $('#checkoutForm').classList.remove('hidden');
  $('#receipt').classList.add('hidden');
  $('#payError').textContent = '';
  card = account;
  const f = $('#payForm');
  if (account) {
    f.elements.name.value = account.full_name;
    f.elements.phone.value = account.phone;
    f.elements.address.value = [account.building && 'Bldg ' + account.building, account.street, account.area].filter(Boolean).join(', ') || account.address || '';
  }
  renderCard();
  renderCheckout();
  updatePayBox();
  openModal('#checkout');
  setTimeout(() => f.elements.address.focus(), 350);
}

/** Cash: how much you give -> the change for the wallet.  Wallet: is there enough money? */
function updatePayBox() {
  const f = $('#payForm'), pay = f.elements.payment.value, { total: goods } = pointsMath();
  const add = pay === 'wallet' ? 0 : Math.max(0, Math.min(500, parseFloat(f.elements.wallet_add.value) || 0));
  const total = Math.round((goods + add) * 100) / 100;              // what you pay now
  $('#topupBox').classList.toggle('hidden', pay === 'wallet');
  $('#toPay').textContent = money(pay === 'wallet' ? goods : total);
  $('#toPayRow').querySelector('span').textContent = add > 0 ? `To pay now (${money(goods)} + ${money(add)} for your card)` : 'To pay now';
  $('#whishAmt').textContent = money(total);
  $('#topupMsg').innerHTML = add > 0 ? `👍 The cashier adds <b>${money(add)}</b> to your J&amp;A card. Wallet after: <b>${money((account?.wallet || 0) + add)}</b>`
    : 'You pay it with this order, and it goes to your wallet for next time.';
  $('#whishBox').classList.toggle('hidden', pay !== 'whish');
  $('#walletBal').textContent = 'Balance ' + money(account?.wallet || 0);
  const wm = $('#walletMsg');
  wm.classList.toggle('hidden', pay !== 'wallet');
  if (pay === 'wallet') {
    const enough = (account?.wallet || 0) >= goods - 0.001;
    wm.innerHTML = enough ? `👛 ${money(goods)} will be paid from your wallet. Left after: <b>${money((account?.wallet || 0) - goods)}</b>`
      : `⚠️ Not enough money in your wallet (${money(account?.wallet || 0)}). Pay in cash or with Whish – you can ask the cashier to add money to your card.`;
    wm.style.color = enough ? '' : '#b91c1c';
  }
}
$('#payForm').addEventListener('input', e => { if (e.target.name === 'wallet_add') updatePayBox(); });
$('#topupBox').addEventListener('click', e => {
  const b = e.target.closest('[data-add]'); if (!b) return;
  const inp = $('#payForm').elements.wallet_add;
  inp.value = Math.min(500, (parseFloat(inp.value) || 0) + +b.dataset.add);
  updatePayBox();
});

function pointsMath() {
  const { total: subtotal, saved } = cartTotals();
  let used = 0, discount = 0, earn = 0;
  if (card && $('#usePoints')?.checked) {
    const dollars = Math.min(Math.floor(card.points / POINTS.perDollarOff), Math.floor(subtotal));
    used = dollars * POINTS.perDollarOff; discount = dollars;
  }
  const total = Math.round((subtotal - discount) * 100) / 100;
  if (card) earn = Math.floor(total * POINTS.perDollar * card.multiplier);
  return { subtotal, saved, used, discount, total, earn };
}

function renderCheckout() {
  $('#cartList').innerHTML = [...cart.values()].map(({ p, qty }) => `
    <div class="cart-item">
      <span class="swatch" style="background:${p.color}"></span>
      <span class="nm">${esc(p.name)}
        <small>${p.on_sale ? `<span class="tag-sale">SALE -${p.discount}%</span> ` : ''}${qty} × ${money(p.final_price)}</small></span>
      <span class="qty-ctl">
        <span class="stepper">
          <button type="button" data-ret="${p.id}" title="Give one back" aria-label="One less ${esc(p.name)}">−</button>
          <output aria-label="Quantity">${qty}</output>
          <button type="button" data-more="${p.id}" title="Add one more" aria-label="One more ${esc(p.name)}" ${qty >= p.stock ? 'disabled' : ''}>+</button>
        </span>
        <button type="button" class="del" data-ret="${p.id}" data-all="1" title="Remove from my order" aria-label="Remove ${esc(p.name)}">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg></button>
      </span>
      <b>${money(p.final_price * qty)}</b>
    </div>`).join('');
  const m = pointsMath();
  $('#subTotal').textContent = money(m.subtotal);
  $('#savedAmt').textContent = money(m.saved);
  $('#pointsRow').classList.toggle('hidden', !m.used);
  $('#pointsAmt').textContent = `-${money(m.discount)} (${m.used} pts)`;
  $('#grandTotal').textContent = money(m.total);
  $('#earnRow').classList.toggle('hidden', !card);
  $('#earnRow').textContent = card ? `⭐ You will earn ${m.earn} points with this order` : '';
  $('#whishNum').textContent = WHISH_NUMBER;
  if ($('#payForm').elements.wallet_add) updatePayBox();
}

// Changed your mind at the cashier (took 2 by mistake, not enough money...): give items back
$('#cartList').addEventListener('click', e => {
  // "+": one more of the same product (taken from its shelf)
  const more = e.target.closest('[data-more]');
  if (more) {
    const l = cart.get(+more.dataset.more);
    if (l && addToCart(l.p)) {
      beep(1320, 0.07, 'square', 0.06);
      say(`One more ${l.p.name}, sure!`);
      const { count } = cartTotals();
      drawRegister('TOTAL', `${count} item${count > 1 ? 's' : ''}`, pointsMath().total);
      renderCheckout();
    }
    return;
  }
  const b = e.target.closest('[data-ret]');
  const line = b && cart.get(+b.dataset.ret);
  if (!line) return;
  const n = b.dataset.all ? line.qty : 1;
  for (let i = 0; i < n; i++) removeFromCart(line.p);        // goes back to its place on the shelf
  beep(660, 0.07, 'triangle', 0.06);
  say(`No problem! I took ${n === 1 ? 'one' : n} ${line.p.name} back.`);
  if (!cart.size) { closeModals(); toast('Everything went back to the shelves – your cart is empty'); return; }
  toast(`Gave back ${n} × ${line.p.name}`);
  const { count } = cartTotals();
  drawRegister('TOTAL', `${count} item${count > 1 ? 's' : ''}`, pointsMath().total);
  renderCheckout();
});

function renderCard() {
  const show = $('#cardShow');
  $('#cardArea').classList.toggle('hidden', !!card);
  show.classList.toggle('hidden', !card);
  $('#cardError').textContent = '';
  if (!card) return;
  const canUse = card.points >= POINTS.perDollarOff;
  show.innerHTML = `
    <div class="lcard" style="background:linear-gradient(135deg, ${card.tier_color}, #0f172a)">
      <div class="brand">J&amp;A ⭐ Card</div><div class="tier">${esc(card.tier)}</div>
      <div class="num">${esc(card.card_number)}</div>
      <div class="row2"><div>${esc(card.full_name)}<br><small>x${card.multiplier} points</small></div>
        <div style="text-align:right"><div class="pts">${card.points}</div><small>points = ${money(card.points_value)}</small></div></div>
    </div>
    <div class="card-extra">
      ${canUse ? `<label><input type="checkbox" id="usePoints"> Use my points (${POINTS.perDollarOff} pts = ${money(1)} off)</label>`
               : `<small>Collect ${POINTS.perDollarOff - card.points} more points to get ${money(1)} off.</small>`}
      ${card.next_tier ? `<small>${card.next_tier_in} more points to reach <b>${esc(card.next_tier)}</b>.</small>` : '<small>Top level reached 🏆</small>'}
    </div>`;
  $('#usePoints')?.addEventListener('change', () => { renderCheckout(); updatePayBox(); });
  // fill delivery details from the card
  const f = $('#payForm');
  if (!f.elements.name.value) f.elements.name.value = card.full_name;
  if (!f.elements.phone.value) f.elements.phone.value = card.phone;
  if (!f.elements.address.value && card.address) f.elements.address.value = card.address;
}

async function useCard(promise) {
  $('#cardError').textContent = '';
  try {
    card = await promise;
    beep(1850, 0.1, 'square', 0.06);
    renderCard(); renderCheckout();
  } catch (err) { $('#cardError').textContent = err.message; }
}
$('#cardFind').addEventListener('click', () => useCard(loyalty('lookup', { query: $('#cardQuery').value })));
$('#cardQuery').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $('#cardFind').click(); } });
$('#cardNewBtn').addEventListener('click', () => {
  $('#cardNew').classList.toggle('hidden');
  const f = $('#payForm');                // copy the details already typed
  if (!$('#newName').value) $('#newName').value = f.elements.name.value;
  if (!$('#newPhone').value) $('#newPhone').value = f.elements.phone.value;
});

// The cashier finds the card automatically when the name AND phone match a card.
let autoTimer = null, autoTried = '';
const autoKey = () => {
  const f = $('#payForm');
  return f.elements.name.value.trim().toLowerCase() + '|' + f.elements.phone.value.replace(/\D/g, '');
};
function autoFindCard() {
  if (card) return;
  const f = $('#payForm');
  const name = f.elements.name.value.trim(), phone = f.elements.phone.value.trim();
  const key = autoKey();
  if (name.length < 2 || phone.replace(/\D/g, '').length < 6 || key === autoTried) return;
  autoTried = key;
  $('#cardAutoMsg').textContent = '🔎 Looking for your card…';
  loyalty('auto', { name, phone }).then(r => {
    if (card) return;
    if (r.found) {
      card = r.card;
      beep(1850, 0.1, 'square', 0.06);
      toast(`⭐ Card ${card.card_number} found automatically!`);
      renderCard(); renderCheckout();
    } else {
      $('#cardAutoMsg').textContent = 'No card found for this name + phone. Scan it below, or get a free one.';
    }
  }).catch(() => {});
}
['name', 'phone'].forEach(n => $('#payForm').elements[n].addEventListener('input', () => {
  clearTimeout(autoTimer);
  autoTimer = setTimeout(autoFindCard, 600);
}));
$('#cardCreate').addEventListener('click', () =>
  useCard(loyalty('create', { name: $('#newName').value, phone: $('#newPhone').value, address: $('#payForm').elements.address.value })));

$('#payForm').addEventListener('change', e => {
  if (e.target.name === 'payment') updatePayBox();
});

$('#payForm').addEventListener('submit', async e => {
  e.preventDefault();
  const fd = Object.fromEntries(new FormData(e.target));
  const btn = $('#payBtn');
  $('#payError').textContent = '';
  if (!cart.size) { $('#payError').textContent = 'Your basket is empty.'; return; }
  btn.disabled = true; btn.textContent = 'Processing…';
  try {
    const res = await fetch('api/order.php', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...fd,
        use_points: !!$('#usePoints')?.checked,
        items: [...cart.values()].map(({ p, qty }) => ({ id: p.id, qty }))
      })
    });
    const data = await res.json();
    if (res.status === 401) { location.href = 'index.html?login=1'; return; }
    if (!res.ok) throw new Error(data.error || 'Payment failed');
    if (account) { account.wallet = data.wallet; account.points = data.card?.points ?? account.points; showAccount(); }
    showReceipt(data, fd);
  } catch (err) {
    $('#payError').textContent = err.message;
  } finally {
    btn.disabled = false; btn.textContent = 'Place order';
  }
});

/** Coloured paper pieces falling over the screen (card upgrade party). */
function confetti() {
  const box = document.createElement('div');
  box.className = 'confetti';
  const colors = ['#facc15', '#16a34a', '#dc2626', '#3b82f6', '#a855f7', '#f97316'];
  for (let i = 0; i < 90; i++) {
    const s = document.createElement('i');
    s.style.cssText = `left:${Math.random() * 100}%;background:${colors[i % colors.length]};animation-delay:${Math.random() * 0.8}s;animation-duration:${1.8 + Math.random() * 1.6}s;transform:rotate(${Math.random() * 360}deg)`;
    box.appendChild(s);
  }
  document.body.appendChild(box);
  setTimeout(() => box.remove(), 4200);
}

function showReceipt(order, fd) {
  chaChing();
  const rows = [...cart.values()].map(({ p, qty }) =>
    `<tr><td>${qty} × ${esc(p.name)}${p.on_sale ? ' <small style="color:#dc2626">(sale)</small>' : ''}</td><td>${money(p.final_price * qty)}</td></tr>`).join('');
  const how = order.payment === 'wallet'
    ? `Paid from your J&amp;A wallet. Wallet balance now: <b>${money(order.wallet)}</b>.`
    : order.payment === 'cod'
    ? 'Pay <b>' + money(order.to_pay ?? order.total) + '</b> in cash when your order arrives. Any change goes to your J&amp;A wallet.'
    : 'Your Whish Money transfer (ref <b>' + esc(fd.whish_ref) + '</b>) will be checked by our staff.';
  const added = order.wallet_add > 0 ? `<p class="earn">💳 The cashier added <b>${money(order.wallet_add)}</b> to your J&amp;A card · Wallet now <b>${money(order.wallet)}</b></p>` : '';
  const c = order.card;
  $('#receipt').innerHTML = `
    <div class="receipt">
      <div class="check">✅</div>
      <h2>Thank you, ${esc(fd.name)}!</h2>
      <p>Order <b>#${order.order_id}</b> was placed.</p>
      <table>${rows}
        ${order.points_used ? `<tr><td>Points used (${order.points_used})</td><td>-${money(order.points_discount)}</td></tr>` : ''}
        <tr><td><b>Total</b></td><td><b>${money(order.total)}</b></td></tr>
        ${order.wallet_add > 0 ? `<tr><td>Added to your J&amp;A card</td><td>+${money(order.wallet_add)}</td></tr><tr><td><b>Paid</b></td><td><b>${money(order.to_pay)}</b></td></tr>` : ''}</table>
      ${added}
      ${order.upgrade ? `<div class="upgrade" style="--tc:${order.upgrade.color}">
          <div class="up-badge">🎉 CARD UPGRADED</div>
          <div class="up-tiers"><span>${esc(order.upgrade.from)}</span> ➜ <b>${esc(order.upgrade.to)}</b></div>
          ${order.upgrade.bonus ? `<div>+${order.upgrade.bonus} gift points added to your card!</div>` : ''}
        </div>` : ''}
      ${c ? `<p class="earn">⭐ +${order.points_earned} points · New balance: <b>${c.points}</b> points · Level: <b>${esc(c.tier)}</b></p>` : ''}
      <p class="small">${how}<br>Delivery to: ${esc(fd.address)}</p><br>
      <button class="btn big" id="doneBtn">Continue shopping</button>
    </div>`;
  $('#checkoutForm').classList.add('hidden');
  $('#receipt').classList.remove('hidden');
  drawRegister('Paid - thank you!', 'Order #' + order.order_id, order.total);
  if (order.upgrade) {
    confetti();
    [523, 659, 784, 1046].forEach((f, i) => beep(f, 0.25, 'triangle', 0.1, 0.4 + i * 0.12));
    say(`Congratulations! Your card is now ${order.upgrade.to}!`);
  } else {
    say(order.wallet_add > 0 ? `Done! I added ${money(order.wallet_add)} to your card. Have a nice day!` : 'Thank you! Have a nice day!');
  }
  $('#doneBtn').addEventListener('click', async () => {
    clearCart();
    card = account;
    $('#payForm').reset(); $('#whishBox').classList.add('hidden'); $('#cardNew').classList.add('hidden'); $('#cardQuery').value = '';
    await loadProducts();                 // shelves show the new stock
    $('#checkout').classList.add('hidden');
    drawRegister();
    showPause();
    lockMouse();
  });
}

// ---------------------------------------------------------------------
//  Staff door: Face ID first, small "Enter with PIN" button as backup
// ---------------------------------------------------------------------
const faceBox = $('#faceBox'), faceVideo = $('#faceVideo'), faceRing = $('#faceRing');
const doorMsg = $('#doorMsg'), doorActions = $('#doorActions');
const pinBox = $('#pinBox'), pinDots = $('#pinDots'), pinLink = $('#pinLink');
let doorStatus = null, pin = '', pinBusy = false;

function faceState(cls, msg, progress = null) {
  faceBox.className = 'facebox ' + (cls || '');
  if (msg !== undefined) doorMsg.innerHTML = msg;
  if (progress !== null) faceRing.style.strokeDashoffset = 296 * (1 - progress);
}

function actionButton(label, fn, cls = 'btn full') {
  const b = document.createElement('button');
  b.className = cls; b.textContent = label;
  b.addEventListener('click', fn);
  doorActions.appendChild(b);
  return b;
}

async function openAdminDoor() {
  openModal('#adminDoor');
  doorActions.innerHTML = '';
  showPin(false);
  faceState('', 'Checking…', 0);
  try { doorStatus = await authStatus(); }
  catch (e) { faceState('fail', e.message); return; }

  if (doorStatus.logged_in) {
    faceState('ok', 'You are already signed in as admin.', 1);
    actionButton('Open the door', () => grantAccess());
    return;
  }
  if (!doorStatus.has_face) {
    showPin(true);
    doorMsg.innerHTML = 'No Face ID saved yet – enter the staff PIN.<br><small class="small">Then add your face in the admin panel → Face ID &amp; security.</small>';
    return;
  }
  faceUnlock();                                     // starts by itself, like a phone
}

async function faceUnlock() {
  doorActions.innerHTML = '';
  showPin(false);
  if (!cameraSupported()) { faceState('fail', 'The camera needs <b>http://localhost</b> or https.'); return; }
  try {
    faceState('', 'Loading Face ID…', 0);
    await loadFaceModels();
    if (pinBox.classList.contains('hidden') === false) return;   // switched to PIN meanwhile
    await startCamera(faceVideo);
    faceState('scanning', 'Look at the camera…', 0);
    const desc = await scanFace(faceVideo, { samples: 3, timeout: 12000, onProgress: (k, msg) => faceState('scanning', msg, k) });
    faceState('scanning', 'Checking your face…', 1);
    await faceLogin(desc);
    stopCamera(faceVideo);
    faceState('ok', undefined, 1);
    grantAccess('Face recognised. Welcome back!');
  } catch (e) {
    stopCamera(faceVideo);
    if (!pinBox.classList.contains('hidden')) return;
    beep(180, 0.3, 'sawtooth', 0.08);
    const msg = e.name === 'NotAllowedError' ? 'Camera permission was refused. Allow the camera in the address bar.' : e.message;
    faceState('fail', '❌ ' + msg);
    doorActions.innerHTML = '';
    actionButton('😀 Try Face ID again', faceUnlock);
  }
}

// ----- PIN pad -----
function showPin(on) {
  pinBox.classList.toggle('hidden', !on);
  faceBox.classList.toggle('hidden', on);
  pinLink.classList.toggle('hidden', on);
  if (!on) return;
  stopCamera(faceVideo);
  pin = ''; drawPin();
  doorMsg.textContent = 'Enter the staff PIN';
  doorActions.innerHTML = '';
  if (doorStatus?.has_face) actionButton('😀 Back to Face ID', faceUnlock, 'btn full secondary');
}
pinLink.addEventListener('click', () => showPin(true));

function drawPin(cls = '') {
  pinDots.className = 'pin-dots ' + cls;
  pinDots.innerHTML = pin.length ? [...pin].map(() => '<i></i>').join('') : '<span>Type your PIN</span>';
}
pinBox.addEventListener('click', e => { const k = e.target.closest('[data-k]')?.dataset.k; if (k) pinKey(k); });
addEventListener('keydown', e => {
  if ($('#adminDoor').classList.contains('hidden') || pinBox.classList.contains('hidden')) return;
  if (/^\d$/.test(e.key)) pinKey(e.key);
  else if (e.key === 'Backspace') pinKey('del');
  else if (e.key === 'Enter') pinKey('ok');
});
function pinKey(k) {
  if (pinBusy) return;
  if (k === 'del') pin = pin.slice(0, -1);
  else if (k === 'ok') { submitPin(); return; }
  else if (pin.length < 12) { pin += k; beep(900, 0.04, 'sine', 0.04); }
  drawPin();
}
async function submitPin() {
  if (pin.length < 4) { doorMsg.textContent = 'The PIN is too short.'; return; }
  pinBusy = true;
  doorMsg.textContent = 'Checking…';
  try {
    await pinLogin(pin);
    drawPin('ok');
    grantAccess('PIN correct. Welcome back!');
  } catch (e) {
    beep(180, 0.3, 'sawtooth', 0.08);
    drawPin('fail');
    doorMsg.textContent = '❌ ' + e.message;
    pin = '';
    setTimeout(() => drawPin(), 700);
  } finally { pinBusy = false; }
}

function grantAccess(msg = 'Access granted. Welcome back!') {
  doorMsg.innerHTML = '✅ ' + msg;
  doorActions.innerHTML = '';
  pinLink.classList.add('hidden');
  beep(1046, 0.15); beep(1568, 0.25, 'sine', 0.12, 0.15);
  setTimeout(() => {
    $('#adminDoor').classList.add('hidden');
    startStaffCinematic();
  }, 1300);
}
// camera walks through the staff door, then the admin panel opens
let cine = null;
const fade = document.createElement('div');
fade.style.cssText = 'position:fixed;inset:0;background:#000;opacity:0;pointer-events:none;transition:opacity .8s;z-index:60';
document.body.appendChild(fade);

function startStaffCinematic() {
  state = 'cinematic';
  $('#hud').classList.add('hidden');
  const targetYaw = Math.round(yaw / (Math.PI * 2)) * Math.PI * 2;
  cine = { t: 0, from: camera.position.clone(), yaw0: yaw, yaw1: targetYaw, pitch0: pitch, opened: false };
}

function updateCinematic(dt) {
  cine.t += dt;
  const a = ease(Math.min(1, cine.t / 1.2));
  camera.position.x = THREE.MathUtils.lerp(cine.from.x, -15, a);
  yaw = THREE.MathUtils.lerp(cine.yaw0, cine.yaw1, a);
  pitch = THREE.MathUtils.lerp(cine.pitch0, 0, a);
  if (cine.t < 1.2) camera.position.z = THREE.MathUtils.lerp(cine.from.z, -14, a);
  if (cine.t > 1.0 && !cine.opened) { cine.opened = true; staffDoor.target = 1; beep(300, 0.4, 'triangle', 0.1); }
  if (cine.t > 1.9) camera.position.z = -14 - ease(Math.min(1, (cine.t - 1.9) / 1.8)) * 4;
  if (cine.t > 3.0) fade.style.opacity = 1;
  if (cine.t > 3.9 && !cine.done) { cine.done = true; location.href = 'admin.html'; }
}

// ---------------------------------------------------------------------
//  Loading products from the database
// ---------------------------------------------------------------------
async function loadProducts() {
  const res = await fetch('api/products.php', { cache: 'no-store' });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Server error');
  CURRENCY = data.currency; WHISH_NUMBER = data.whish;
  products = data.products;
  for (const p of products) { p.product = p.name; if (p.brand) p.name = `${p.brand} ${p.name}`; }   // "Tannourine Mineral Water 1.5L"
  // labels are drawn with the page fonts and the admin's photos: wait for them (max 2.5 s)
  if (state === 'intro') loadStep(2);
  await Promise.race([
    Promise.all([document.fonts.load('800 20px Rubik'), document.fonts.load('700 20px "Nunito Sans"'), loadPhotos(products)]),
    new Promise(r => setTimeout(r, 2500)),
  ]).catch(() => {});
  LAYOUT = data.layout || [];
  SECTION_COLORS = data.colors || {};
  setAdminMode(!!data.is_admin);
  buildProducts();
}

/** Logged in as admin -> a badge is shown and buying is blocked. */
function setAdminMode(on) {
  IS_ADMIN = on;
  $('#adminTag').classList.toggle('hidden', !on);
  $('#adminBar').classList.toggle('hidden', !on);
}
$('#adminBar').addEventListener('click', e => e.stopPropagation());   // don't lock the mouse
$('#logoutBtn').addEventListener('click', async () => {
  await logout().catch(() => {});
  setAdminMode(false);
  toast('Logged out – you can shop now 🛒');
});

fetch('api/loyalty.php?action=rules').then(r => r.json()).then(r => {
  if (r.points_per_dollar) { POINTS.perDollar = r.points_per_dollar; POINTS.perDollarOff = r.points_per_dollar_off; }
}).catch(() => {});

// load the shelves, then the doors open by themselves
checkAccount().then(loadProducts).then(() => setTimeout(startEntering, 600)).catch(err => {
  $('#loadText').textContent = 'The store is closed';
  document.querySelector('#intro .progress').classList.add('failed');
  $('#loadHome').classList.remove('hidden');
  $('#loadError').innerHTML = 'Could not load products: ' + esc(err.message)
    + '<br>Start Apache + MySQL in XAMPP, import <b>database/supermarket.sql</b>, and open <b>http://localhost/supermarket/</b>';
});

// ---------------------------------------------------------------------
//  Phone mode (online demo only): joystick, swipe to look, big buttons
// ---------------------------------------------------------------------
let updateTouchUI = () => {};
if (PHONE) {
  const ui = document.createElement('div');
  ui.id = 'touchUI';
  ui.innerHTML = `
    <div id="joy"><div id="joyKnob"></div></div>
    <button id="tPause" class="t-btn small">⏸</button>
    <div class="t-right">
      <button id="tBack" class="t-btn" aria-label="Put back">↩<small>Back</small></button>
      <button id="tInspect" class="t-btn">🔍</button>
      <button id="tTake" class="t-btn big">🛒<small>Add</small></button>
      <button id="tUse" class="t-btn">E</button>
      <button id="tJump" class="t-btn">⤒</button>
    </div>`;
  document.body.appendChild(ui);
  const $u = s => ui.querySelector(s);
  const base = $u('#joy'), knob = $u('#joyKnob');
  let joyId = null, cx = 0, cy = 0, lookId = null, lx = 0, ly = 0;

  function moveJoy(t) {
    let dx = (t.clientX - cx) / 50, dy = (t.clientY - cy) / 50;
    const m = Math.hypot(dx, dy);
    if (m > 1) { dx /= m; dy /= m; }
    joy.x = dx; joy.y = dy;
    knob.style.transform = `translate(${dx * 38}px, ${dy * 38}px)`;
  }
  function look(t) {
    const dx = t.clientX - lx, dy = t.clientY - ly;
    lx = t.clientX; ly = t.clientY;
    if (state === 'play') {
      yaw -= dx * 0.005;
      pitch = Math.max(-1.35, Math.min(1.35, pitch - dy * 0.005));
    } else if (state === 'inspect' && inspecting) {
      inspecting.ry += dx * 0.015; inspecting.rx += dy * 0.015; inspecting.idle = 0;
    }
  }
  base.addEventListener('touchstart', e => {
    e.preventDefault();
    const t = e.changedTouches[0], r = base.getBoundingClientRect();
    joyId = t.identifier; cx = r.left + r.width / 2; cy = r.top + r.height / 2;
    joy.active = true; moveJoy(t);
  }, { passive: false });
  renderer.domElement.addEventListener('touchstart', e => {
    if (lookId !== null) return;
    const t = e.changedTouches[0];
    lookId = t.identifier; lx = t.clientX; ly = t.clientY;
  }, { passive: true });
  addEventListener('touchmove', e => {
    for (const t of e.changedTouches) {
      if (t.identifier === joyId) moveJoy(t);
      else if (t.identifier === lookId) look(t);
    }
    if (state === 'play' || state === 'inspect') e.preventDefault();
  }, { passive: false });
  const endTouch = e => {
    for (const t of e.changedTouches) {
      if (t.identifier === joyId) { joyId = null; joy.active = false; joy.x = joy.y = 0; knob.style.transform = ''; }
      if (t.identifier === lookId) lookId = null;
    }
  };
  addEventListener('touchend', endTouch);
  addEventListener('touchcancel', endTouch);

  const tap = (id, fn) => $u(id).addEventListener('click', e => { e.stopPropagation(); actx?.resume?.(); fn(); });
  tap('#tTake', () => {
    if (state === 'inspect') endInspect(true);
    else if (state === 'play' && hovered) {
      if (addToCart(hovered.p, hovered.instanceId)) {
        beep(1320, 0.07, 'square', 0.06);
        toast(`Added ${hovered.p.name} – ${money(hovered.p.final_price)}`);
        hovered = null;
      }
    } else toast('Point the circle at a product first');
  });
  tap('#tInspect', () => {
    if (state === 'inspect') endInspect(false);
    else if (state === 'play' && hovered) startInspect();
    else toast('Point the circle at a product first');
  });
  tap('#tUse', () => { if (state === 'play') interact(); });
  tap('#tBack', () => { if (state === 'inspect') endInspect(false); else if (state === 'play') putBack(); });
  tap('#tJump', () => { if (state === 'play') jump(); });
  tap('#tPause', () => {
    if (state === 'inspect') endInspect(false);
    if (state === 'play') showPause();
  });

  updateTouchUI = () => {
    const on = state === 'play' || state === 'inspect';
    ui.classList.toggle('show', on);
    if (!on && joy.active) { joy.active = false; joy.x = joy.y = 0; knob.style.transform = ''; joyId = null; }
    $u('#tTake').classList.toggle('ready', !!hovered || state === 'inspect');
    const insp = state === 'inspect';
    if (ui.dataset.insp !== String(insp)) {          // change the labels only when needed
      ui.dataset.insp = String(insp);
      $u('#tTake').innerHTML = insp ? '✅<small>Add</small>' : '🛒<small>Add</small>';
      $u('#tInspect').textContent = insp ? '↩' : '🔍';
    }
    $u('#tBack').classList.toggle('ready', state === 'play' && !!returnable());
    $u('#tUse').classList.toggle('ready', near(CASHIER_POINT, 2.4) || near(ADMIN_POINT, 2.2));
  };
}

// ---------------------------------------------------------------------
//  Main loop
// ---------------------------------------------------------------------
const clock = new THREE.Clock();
function loop() {
  const dt = Math.min(clock.getDelta(), 0.05);
  const time = clock.elapsedTime;

  if (state === 'entering') updateEntering(dt);
  if (state === 'play') { updateMovement(dt); updateHover(); updateHint(); $('#zoneName').textContent = zoneName(); }
  if (state === 'cinematic') updateCinematic(dt);
  if (state === 'scanning' && scan) updateScanScene(dt);
  camera.rotation.set(pitch, yaw, 0);
  if (state === 'inspect' && inspecting) updateInspect(dt);
  updateCartRig(dt);
  updateBubble(dt);
  updateTouchUI();

  // sliding entrance doors
  entrance.open += (entrance.target - entrance.open) * Math.min(1, dt * 3);
  entrance.left.position.x = -1 - entrance.open * 1.9;
  entrance.right.position.x = 1 + entrance.open * 1.9;
  entrance.sensor.material.color.setHex(entrance.target ? 0x22c55e : 0xef4444);

  // staff door swings open
  staffDoor.open += (staffDoor.target - staffDoor.open) * Math.min(1, dt * 2.5);
  staffDoor.pivot.rotation.y = staffDoor.open * 1.7;
  staffDoor.scanner.material.color.setHSL(0.55, 0.9, 0.45 + Math.sin(time * 4) * 0.15);

  // blinking sale lights, cashier idle
  saleBulbs.forEach((b, i) => b.material.color.setHex(((i + Math.floor(time * 3)) % 2) ? 0xfde047 : 0xdc2626));
  cashierNPC.position.y = Math.sin(time * 2) * 0.015;
  if (state !== 'scanning') {
    cashierNPC.rotation.y = Math.sin(time * 0.7) * 0.25;
    cashierArm.rotation.x *= 0.95;
  }

  renderer.render(scene, camera);
  requestAnimationFrame(loop);
}
loop();
