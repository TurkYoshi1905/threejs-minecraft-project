import * as THREE from 'three';
import { BLOCKS, isOpaque } from './blocks.js';
import { playHit, playCreeperHiss, playBowShoot, playExplode, playShear } from '../core/audio.js';

// MC 1.21.1 Birleşik Canavar & Hayvan Sistemi (4 Canavar + 7 Hayvan):
// - Faithful 1.21.1 entity dokularıyla eklemli 3D modeller
// - Gerçek MC 1.21.1 Wander AI (idle, baş çevirme, hedef noktaya yumuşak dönüş, su/uçurum kaçınma)
// - Hayvanlarda hasar alınca 4.5-6 sn panik kaçış (Flee AI) + koyun kırkma + gerçek eşya düşürme

const PX = 1 / 16;
const MAX_HOSTILE = 14;
const MAX_PASSIVE = 14;
const MIN_SPAWN_DIST = 24;
const MAX_SPAWN_DIST = 56;
const DESPAWN_DIST = 72;
const SOFT_DESPAWN_DIST = 34;

function lerpAngle(a, b, t) {
  let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * Math.min(1, t);
}

function mcBoxGeometry(w, h, d, u, v, tw, th) {
  const g = new THREE.BoxGeometry(w * PX, h * PX, d * PX);
  const setFaceUV = (faceIdx, x, y, fw, fh) => {
    const u0 = x / tw, u1 = (x + fw) / tw;
    const v1 = 1 - y / th, v0 = 1 - (y + fh) / th;
    const uv = g.attributes.uv;
    const o = faceIdx * 4;
    uv.setXY(o + 0, u0, v1);
    uv.setXY(o + 1, u1, v1);
    uv.setXY(o + 2, u0, v0);
    uv.setXY(o + 3, u1, v0);
  };
  setFaceUV(0, u + d + w,     v + d, d, h); // +X
  setFaceUV(1, u,             v + d, d, h); // -X
  setFaceUV(2, u + d,         v,     w, d); // +Y
  setFaceUV(3, u + d + w,     v,     w, d); // -Y
  setFaceUV(4, u + d,         v + d, w, h); // +Z
  setFaceUV(5, u + d + w + d, v + d, w, h); // -Z
  g.attributes.uv.needsUpdate = true;
  return g;
}

function makePart(w, h, d, u, v, tw, th, mat, px = 0, py = 0, pz = 0, ox = 0, oy = 0, oz = 0) {
  const pivot = new THREE.Group();
  pivot.position.set(px * PX, py * PX, pz * PX);
  const mesh = new THREE.Mesh(mcBoxGeometry(w, h, d, u, v, tw, th), mat);
  mesh.position.set(ox * PX, oy * PX, oz * PX);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  pivot.add(mesh);
  return { pivot, mesh };
}

function loadEntityTexture(path) {
  const tex = new THREE.TextureLoader().load(path);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  return tex;
}

function createFireSprite() {
  const c = document.createElement('canvas');
  c.width = c.height = 16;
  const g = c.getContext('2d');
  g.fillStyle = '#ff6a00'; g.fillRect(2, 4, 12, 12);
  g.fillStyle = '#ffae00'; g.fillRect(4, 2, 8, 12);
  g.fillStyle = '#fff080'; g.fillRect(6, 5, 4, 9);
  const t = new THREE.CanvasTexture(c);
  t.magFilter = THREE.NearestFilter;
  t.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false }));
  sp.scale.set(1.1, 1.3, 1);
  sp.position.set(0, 1.0, 0);
  sp.visible = false;
  return sp;
}

// ===== CANAVAR MODELLERİ =====
function buildZombieModel(mat) {
  const root = new THREE.Group();
  const body = makePart(8, 12, 4, 16, 16, 64, 64, mat, 0, 18, 0);
  const head = makePart(8, 8, 8, 0, 0, 64, 64, mat, 0, 24, 0, 0, 4, 0);
  const armL = makePart(4, 12, 4, 40, 16, 64, 64, mat, 6, 22, 0, 0, -4, 0);
  const armR = makePart(4, 12, 4, 40, 16, 64, 64, mat, -6, 22, 0, 0, -4, 0);
  armL.pivot.rotation.x = -Math.PI * 0.45;
  armR.pivot.rotation.x = -Math.PI * 0.45;
  const legL = makePart(4, 12, 4, 0, 16, 64, 64, mat, 2, 12, 0, 0, -6, 0);
  const legR = makePart(4, 12, 4, 0, 16, 64, 64, mat, -2, 12, 0, 0, -6, 0);
  const fire = createFireSprite();
  root.add(body.pivot, head.pivot, armL.pivot, armR.pivot, legL.pivot, legR.pivot, fire);
  return { root, head: head.pivot, limbs: [legL.pivot, legR.pivot], fire };
}

function buildSkeletonModel(mat) {
  const root = new THREE.Group();
  const body = makePart(8, 12, 4, 16, 16, 64, 32, mat, 0, 18, 0);
  const head = makePart(8, 8, 8, 0, 0, 64, 32, mat, 0, 24, 0, 0, 4, 0);
  const armL = makePart(2, 12, 2, 40, 16, 64, 32, mat, 5, 22, 0, 0, -5, 0);
  const armR = makePart(2, 12, 2, 40, 16, 64, 32, mat, -5, 22, 0, 0, -5, 0);
  armL.pivot.rotation.x = -Math.PI * 0.42;
  armR.pivot.rotation.x = -Math.PI * 0.42;
  const bow = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.72, 0.14), new THREE.MeshLambertMaterial({ color: 0x6b4a26 }));
  bow.position.set(0, -0.58, 0.18);
  armR.pivot.add(bow);
  const legL = makePart(2, 12, 2, 0, 16, 64, 32, mat, 2, 12, 0, 0, -6, 0);
  const legR = makePart(2, 12, 2, 0, 16, 64, 32, mat, -2, 12, 0, 0, -6, 0);
  const fire = createFireSprite();
  root.add(body.pivot, head.pivot, armL.pivot, armR.pivot, legL.pivot, legR.pivot, fire);
  return { root, head: head.pivot, limbs: [legL.pivot, legR.pivot], fire };
}

function buildCreeperModel(mat) {
  const root = new THREE.Group();
  const body = makePart(8, 12, 4, 16, 16, 64, 32, mat, 0, 12, 0);
  const head = makePart(8, 8, 8, 0, 0, 64, 32, mat, 0, 18, 0, 0, 4, 0);
  const fl = makePart(4, 6, 4, 0, 16, 64, 32, mat, 2, 6, 4, 0, -3, 0);
  const fr = makePart(4, 6, 4, 0, 16, 64, 32, mat, -2, 6, 4, 0, -3, 0);
  const bl = makePart(4, 6, 4, 0, 16, 64, 32, mat, 2, 6, -4, 0, -3, 0);
  const br = makePart(4, 6, 4, 0, 16, 64, 32, mat, -2, 6, -4, 0, -3, 0);
  root.add(body.pivot, head.pivot, fl.pivot, fr.pivot, bl.pivot, br.pivot);
  return { root, head: head.pivot, limbs: [fl.pivot, fr.pivot, bl.pivot, br.pivot], fire: null };
}

function buildSpiderModel(mat, eyesMat) {
  const root = new THREE.Group();
  const head = makePart(8, 8, 8, 32, 4, 64, 32, mat, 0, 9, 7);
  if (eyesMat) head.pivot.add(new THREE.Mesh(mcBoxGeometry(8.1, 8.1, 8.1, 32, 4, 64, 32), eyesMat));
  const thorax = makePart(6, 6, 6, 0, 0, 64, 32, mat, 0, 9, 0);
  const abdomen = makePart(10, 8, 12, 0, 12, 64, 32, mat, 0, 9, -9);
  const limbs = [];
  const legAngles = [0.65, 0.25, -0.25, -0.65];
  for (let i = 0; i < 4; i++) {
    const zOff = 2 - i * 2.2;
    const legL = makePart(16, 2, 2, 18, 0, 64, 32, mat, 3, 9, zOff, 7, 0, 0);
    legL.pivot.rotation.y = legAngles[i]; legL.pivot.rotation.z = -0.58;
    const legR = makePart(16, 2, 2, 18, 0, 64, 32, mat, -3, 9, zOff, -7, 0, 0);
    legR.pivot.rotation.y = -legAngles[i]; legR.pivot.rotation.z = 0.58;
    root.add(legL.pivot, legR.pivot);
    limbs.push(legL.pivot, legR.pivot);
  }
  root.add(head.pivot, thorax.pivot, abdomen.pivot);
  return { root, head: head.pivot, limbs, fire: null };
}

// ===== HAYVAN MODELLERİ (Birebir MC 1.21.1 / Blockbench Geometri + 90° Yatırılmış Gövde UV'leri) =====
function buildSheepModel(mat, furMat) {
  const root = new THREE.Group();
  // MC Quadruped: gövde (8, 16, 6) @ (28, 8) dikey UV'lenir ve X'te +90° yatırılarak Z eksenine uzatılır!
  const body = makePart(8, 16, 6, 28, 8, 64, 32, mat, 0, 15, 0);
  body.mesh.rotation.x = Math.PI / 2;
  const head = makePart(6, 6, 8, 0, 0, 64, 32, mat, 0, 18, 8, 0, 0, 2);
  const fl = makePart(4, 12, 4, 0, 16, 64, 32, mat, 3, 12, 5, 0, -6, 0);
  const fr = makePart(4, 12, 4, 0, 16, 64, 32, mat, -3, 12, 5, 0, -6, 0);
  const bl = makePart(4, 12, 4, 0, 16, 64, 32, mat, 3, 12, -5, 0, -6, 0);
  const br = makePart(4, 12, 4, 0, 16, 64, 32, mat, -3, 12, -5, 0, -6, 0);

  // Kabarık yün katmanı (sheep_fur.png: gövde + kafa + 4 bacak üst manşeti — kırkılınca gizlenir!)
  const woolParts = [];
  if (furMat) {
    const wBody = new THREE.Mesh(mcBoxGeometry(8, 16, 6, 28, 8, 64, 32), furMat);
    wBody.scale.set(1.22, 1.08, 1.28);
    wBody.rotation.x = Math.PI / 2;
    wBody.position.set(0, 15 * PX, 0);
    root.add(wBody);
    woolParts.push(wBody);

    const wHead = new THREE.Mesh(mcBoxGeometry(6, 6, 6, 0, 0, 64, 32), furMat);
    wHead.scale.set(1.16, 1.16, 1.16);
    wHead.position.set(0, 0, 1.2 * PX);
    head.pivot.add(wHead);
    woolParts.push(wHead);

    for (const lp of [fl.pivot, fr.pivot, bl.pivot, br.pivot]) {
      const wLeg = new THREE.Mesh(mcBoxGeometry(4, 6, 4, 0, 16, 64, 32), furMat);
      wLeg.scale.set(1.16, 1.05, 1.16);
      wLeg.position.set(0, -3 * PX, 0);
      lp.add(wLeg);
      woolParts.push(wLeg);
    }
  }
  root.add(body.pivot, head.pivot, fl.pivot, fr.pivot, bl.pivot, br.pivot);
  return { root, head: head.pivot, limbs: [fl.pivot, fr.pivot, bl.pivot, br.pivot], woolParts, fire: null };
}

function buildCowModel(mat) {
  const root = new THREE.Group();
  // MC Cow: gövde (12, 18, 10) @ (18, 4) -> 90° yatırılmış (64x32 sınır içi, sıfır boşluk)
  const body = makePart(12, 18, 10, 18, 4, 64, 32, mat, 0, 17, 0);
  body.mesh.rotation.x = Math.PI / 2;
  const head = makePart(8, 8, 6, 0, 0, 64, 32, mat, 0, 20, 10, 0, 0, 2);
  const hornL = makePart(1, 3, 1, 22, 0, 64, 32, mat, 4.5, 4, 1);
  const hornR = makePart(1, 3, 1, 22, 0, 64, 32, mat, -4.5, 4, 1);
  head.pivot.add(hornL.pivot, hornR.pivot);
  const fl = makePart(4, 12, 4, 0, 16, 64, 32, mat, 4, 12, 6, 0, -6, 0);
  const fr = makePart(4, 12, 4, 0, 16, 64, 32, mat, -4, 12, 6, 0, -6, 0);
  const bl = makePart(4, 12, 4, 0, 16, 64, 32, mat, 4, 12, -6, 0, -6, 0);
  const br = makePart(4, 12, 4, 0, 16, 64, 32, mat, -4, 12, -6, 0, -6, 0);
  root.add(body.pivot, head.pivot, fl.pivot, fr.pivot, bl.pivot, br.pivot);
  return { root, head: head.pivot, limbs: [fl.pivot, fr.pivot, bl.pivot, br.pivot], fire: null };
}

function buildPigModel(mat) {
  const root = new THREE.Group();
  // MC Pig: gövde (10, 16, 8) @ (28, 8) -> 90° yatırılmış
  const body = makePart(10, 16, 8, 28, 8, 64, 32, mat, 0, 10, 0);
  body.mesh.rotation.x = Math.PI / 2;
  const head = makePart(8, 8, 8, 0, 0, 64, 32, mat, 0, 12, 8, 0, 0, 2);
  const snout = makePart(4, 3, 1, 16, 16, 64, 32, mat, 0, -1, 6.5);
  head.pivot.add(snout.pivot);
  const fl = makePart(4, 6, 4, 0, 16, 64, 32, mat, 3, 6, 5, 0, -3, 0);
  const fr = makePart(4, 6, 4, 0, 16, 64, 32, mat, -3, 6, 5, 0, -3, 0);
  const bl = makePart(4, 6, 4, 0, 16, 64, 32, mat, 3, 6, -5, 0, -3, 0);
  const br = makePart(4, 6, 4, 0, 16, 64, 32, mat, -3, 6, -5, 0, -3, 0);
  root.add(body.pivot, head.pivot, fl.pivot, fr.pivot, bl.pivot, br.pivot);
  return { root, head: head.pivot, limbs: [fl.pivot, fr.pivot, bl.pivot, br.pivot], fire: null };
}

function buildChickenModel(mat) {
  const root = new THREE.Group();
  // MC Chicken: gövde (6, 8, 6) @ (0, 9) -> 90° yatırılmış
  const body = makePart(6, 8, 6, 0, 9, 64, 32, mat, 0, 8, 0);
  body.mesh.rotation.x = Math.PI / 2;
  const head = makePart(4, 6, 3, 0, 0, 64, 32, mat, 0, 11, 4, 0, 2, 0);
  const beak = makePart(4, 2, 2, 14, 0, 64, 32, mat, 0, 2, 2);
  const wattle = makePart(2, 2, 2, 14, 4, 64, 32, mat, 0, 0, 1.5);
  head.pivot.add(beak.pivot, wattle.pivot);
  const wingL = makePart(1, 4, 6, 24, 13, 64, 32, mat, 3.5, 9, 0);
  const wingR = makePart(1, 4, 6, 24, 13, 64, 32, mat, -3.5, 9, 0);
  // MC 1.21.1 Tavuk bacakları: ince 1px sarı-turuncu bacak + 3x1x3 perdeli ayak (siyah blok hatası olmadan!)
  const legMat = new THREE.MeshLambertMaterial({ color: 0xe3a83b });
  const makeChickenLeg = (px) => {
    const pivot = new THREE.Group();
    pivot.position.set(px * PX, 5 * PX, 0);
    const shin = new THREE.Mesh(new THREE.BoxGeometry(1 * PX, 4.5 * PX, 1 * PX), legMat);
    shin.position.set(0, -2.25 * PX, 0);
    const foot = new THREE.Mesh(new THREE.BoxGeometry(2.6 * PX, 0.8 * PX, 2.8 * PX), legMat);
    foot.position.set(0, -4.6 * PX, 0.6 * PX);
    shin.castShadow = foot.castShadow = true;
    pivot.add(shin, foot);
    return { pivot };
  };
  const legL = makeChickenLeg(1.5);
  const legR = makeChickenLeg(-1.5);
  root.add(body.pivot, head.pivot, wingL.pivot, wingR.pivot, legL.pivot, legR.pivot);
  return { root, head: head.pivot, limbs: [legL.pivot, legR.pivot], wings: [wingL.pivot, wingR.pivot], fire: null };
}

function buildWolfModel(mat) {
  const root = new THREE.Group();
  // MC Wolf: gövde (6, 9, 6) @ (18, 14) + yele (8, 6, 7) @ (21, 0) + kuyruk (2, 8, 2) @ (9, 18) -> 90° yatırılmış
  const body = makePart(6, 9, 6, 18, 14, 64, 32, mat, 0, 10, -1.5);
  body.mesh.rotation.x = Math.PI / 2;
  const mane = makePart(8, 6, 7, 21, 0, 64, 32, mat, 0, 10.5, 4.5);
  mane.mesh.rotation.x = Math.PI / 2;
  const head = makePart(6, 6, 4, 0, 0, 64, 32, mat, 0, 11, 9, 0, 0, 1);
  const snout = makePart(3, 3, 4, 0, 10, 64, 32, mat, 0, -1, 4.5);
  const earL = makePart(2, 2, 1, 16, 14, 64, 32, mat, 2, 4, 0.5);
  const earR = makePart(2, 2, 1, 16, 14, 64, 32, mat, -2, 4, 0.5);
  head.pivot.add(snout.pivot, earL.pivot, earR.pivot);
  const tail = makePart(2, 8, 2, 9, 18, 64, 32, mat, 0, 11, -6, 0, -4, 0);
  tail.pivot.rotation.x = Math.PI * 0.62;
  const fl = makePart(2, 8, 2, 0, 18, 64, 32, mat, 2, 8, 5, 0, -4, 0);
  const fr = makePart(2, 8, 2, 0, 18, 64, 32, mat, -2, 8, 5, 0, -4, 0);
  const bl = makePart(2, 8, 2, 0, 18, 64, 32, mat, 2, 8, -4, 0, -4, 0);
  const br = makePart(2, 8, 2, 0, 18, 64, 32, mat, -2, 8, -4, 0, -4, 0);
  root.add(body.pivot, mane.pivot, head.pivot, tail.pivot, fl.pivot, fr.pivot, bl.pivot, br.pivot);
  return { root, head: head.pivot, limbs: [fl.pivot, fr.pivot, bl.pivot, br.pivot], fire: null };
}

function buildRabbitModel(mat) {
  const root = new THREE.Group();
  const body = makePart(6, 5, 10, 0, 0, 64, 32, mat, 0, 5, 0);
  const head = makePart(5, 4, 5, 32, 0, 64, 32, mat, 0, 8, 5, 0, 0, 1);
  const earL = makePart(2, 5, 1, 52, 0, 64, 32, mat, 1.5, 4.5, 0);
  const earR = makePart(2, 5, 1, 58, 0, 64, 32, mat, -1.5, 4.5, 0);
  head.pivot.add(earL.pivot, earR.pivot);
  const tail = makePart(3, 3, 2, 52, 6, 64, 32, mat, 0, 6, -6);
  const fl = makePart(2, 5, 2, 8, 15, 64, 32, mat, 2, 4.5, 3, 0, -2.5, 0);
  const fr = makePart(2, 5, 2, 0, 15, 64, 32, mat, -2, 4.5, 3, 0, -2.5, 0);
  const bl = makePart(2, 2, 6, 26, 24, 64, 32, mat, 2.5, 2, -2.5, 0, -1, 0);
  const br = makePart(2, 2, 6, 8, 24, 64, 32, mat, -2.5, 2, -2.5, 0, -1, 0);
  root.add(body.pivot, head.pivot, tail.pivot, fl.pivot, fr.pivot, bl.pivot, br.pivot);
  return { root, head: head.pivot, limbs: [fl.pivot, fr.pivot, bl.pivot, br.pivot], fire: null };
}

function buildFoxModel(mat) {
  const root = new THREE.Group();
  // MC Fox (48x32): gövde (6, 11, 6) @ (24, 15) + kuyruk (4, 9, 5) @ (30, 0) -> 90° yatırılmış
  const body = makePart(6, 11, 6, 24, 15, 48, 32, mat, 0, 7, 0);
  body.mesh.rotation.x = Math.PI / 2;
  const head = makePart(8, 6, 6, 1, 5, 48, 32, mat, 0, 8, 7, 0, 0, 2);
  const snout = makePart(4, 2, 3, 6, 18, 48, 32, mat, 0, -1.5, 5.5);
  const earL = makePart(2, 2, 1, 15, 1, 48, 32, mat, 2.5, 4, 1);
  const earR = makePart(2, 2, 1, 8, 1, 48, 32, mat, -2.5, 4, 1);
  head.pivot.add(snout.pivot, earL.pivot, earR.pivot);
  const tail = makePart(4, 9, 5, 30, 0, 48, 32, mat, 0, 6.5, -5.5, 0, -4.5, 0);
  tail.pivot.rotation.x = Math.PI / 2;
  const fl = makePart(2, 6, 2, 4, 24, 48, 32, mat, 2, 6, 4, 0, -3, 0);
  const fr = makePart(2, 6, 2, 13, 24, 48, 32, mat, -2, 6, 4, 0, -3, 0);
  const bl = makePart(2, 6, 2, 4, 24, 48, 32, mat, 2, 6, -4, 0, -3, 0);
  const br = makePart(2, 6, 2, 13, 24, 48, 32, mat, -2, 6, -4, 0, -3, 0);
  root.add(body.pivot, head.pivot, tail.pivot, fl.pivot, fr.pivot, bl.pivot, br.pivot);
  return { root, head: head.pivot, limbs: [fl.pivot, fr.pivot, bl.pivot, br.pivot], fire: null };
}

// drops: [id, min, max, kind]
const MOB_SPECS = {
  // Canavarlar
  zombie:   { hostile: true,  hp: 20, speed: 2.6, dmg: 3, radius: 0.35, height: 1.9, burns: true,  range: 1.75, cd: 1.0,  drops: [[220, 1, 2, 'item']] },
  skeleton: { hostile: true,  hp: 20, speed: 2.5, dmg: 3, radius: 0.32, height: 1.9, burns: true,  range: 13.0, cd: 2.0,  drops: [[221, 1, 2, 'item'], [222, 1, 2, 'item']] },
  creeper:  { hostile: true,  hp: 20, speed: 2.4, dmg: 0, radius: 0.35, height: 1.7, burns: false, range: 3.0,  cd: 1.5,  drops: [[132, 1, 2, 'item']] },
  spider:   { hostile: true,  hp: 16, speed: 3.7, dmg: 2, radius: 0.65, height: 0.9, burns: false, range: 1.85, cd: 0.85, drops: [[223, 1, 2, 'item'], [224, 0, 1, 'item']] },
  // Hayvanlar (Pasif, hasar alınca 4.5-6 sn kaçarlar!)
  sheep:    { hostile: false, hp: 8,  speed: 1.9, dmg: 0, radius: 0.45, height: 1.3, burns: false, drops: [[227, 1, 2, 'item']] },
  cow:      { hostile: false, hp: 10, speed: 1.8, dmg: 0, radius: 0.5,  height: 1.4, burns: false, drops: [[211, 1, 3, 'item'], [225, 1, 2, 'item']] },
  pig:      { hostile: false, hp: 10, speed: 2.0, dmg: 0, radius: 0.45, height: 0.9, burns: false, drops: [[212, 1, 3, 'item']] },
  chicken:  { hostile: false, hp: 4,  speed: 2.1, dmg: 0, radius: 0.28, height: 0.7, burns: false, drops: [[213, 1, 1, 'item'], [226, 1, 2, 'item']] },
  wolf:     { hostile: false, hp: 8,  speed: 2.6, dmg: 0, radius: 0.35, height: 0.85, burns: false, drops: [] },
  rabbit:   { hostile: false, hp: 3,  speed: 2.9, dmg: 0, radius: 0.28, height: 0.6, burns: false, hops: true, drops: [[225, 0, 1, 'item']] },
  fox:      { hostile: false, hp: 10, speed: 2.8, dmg: 0, radius: 0.35, height: 0.7, burns: false, drops: [] },
};

const PASSIVE_TYPES = ['sheep', 'cow', 'pig', 'chicken', 'wolf', 'rabbit', 'fox'];

export class MobManager {
  constructor(scene) {
    this.scene = scene;
    this.mobs = [];
    this.arrows = [];
    this.hostileTimer = 0;
    this.nextHostileIn = 4.5 + Math.random() * 2.5;
    this.passiveTimer = 0;
    this._textures = {
      zombie: loadEntityTexture('textures/entity/zombie.png'),
      skeleton: loadEntityTexture('textures/entity/skeleton.png'),
      creeper: loadEntityTexture('textures/entity/creeper.png'),
      spider: loadEntityTexture('textures/entity/spider.png'),
      spiderEyes: loadEntityTexture('textures/entity/spider_eyes.png'),
      sheep: loadEntityTexture('textures/entity/sheep.png'),
      sheepFur: loadEntityTexture('textures/entity/sheep_fur.png'),
      cow: loadEntityTexture('textures/entity/cow.png'),
      pig: loadEntityTexture('textures/entity/pig.png'),
      chicken: loadEntityTexture('textures/entity/chicken.png'),
      wolf: loadEntityTexture('textures/entity/wolf.png'),
      rabbit: loadEntityTexture('textures/entity/rabbit.png'),
      fox: loadEntityTexture('textures/entity/fox.png'),
    };
  }

  clear() {
    for (const m of this.mobs) {
      this.scene.remove(m.model.root);
      m.mat.dispose();
      if (m.furMat) m.furMat.dispose();
    }
    this.mobs.length = 0;
    for (const a of this.arrows) this.scene.remove(a.mesh);
    this.arrows.length = 0;
  }

  _makeMaterial(type) {
    // Ana vücut parçaları tam opak (alphaTest: 0) — hiçbir piksel kesilip delik açmaz!
    const needCutout = type === 'skeleton';
    return new THREE.MeshLambertMaterial({
      map: this._textures[type],
      alphaTest: needCutout ? 0.5 : 0,
      transparent: false,
    });
  }

  summon(type, x, y, z) {
    const spec = MOB_SPECS[type];
    if (!spec) return null;
    const mat = this._makeMaterial(type);
    let furMat = null;
    let model;
    if (type === 'zombie') model = buildZombieModel(mat);
    else if (type === 'skeleton') model = buildSkeletonModel(mat);
    else if (type === 'creeper') model = buildCreeperModel(mat);
    else if (type === 'spider') {
      const eyesMat = new THREE.MeshBasicMaterial({
        map: this._textures.spiderEyes, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
      });
      model = buildSpiderModel(mat, eyesMat);
    } else if (type === 'sheep') {
      furMat = new THREE.MeshLambertMaterial({ map: this._textures.sheepFur, alphaTest: 0.4, transparent: true });
      model = buildSheepModel(mat, furMat);
    } else if (type === 'cow') model = buildCowModel(mat);
    else if (type === 'pig') model = buildPigModel(mat);
    else if (type === 'chicken') model = buildChickenModel(mat);
    else if (type === 'wolf') model = buildWolfModel(mat);
    else if (type === 'rabbit') model = buildRabbitModel(mat);
    else model = buildFoxModel(mat);

    // Tüm mob ve hayvanlara yanma alevi sprite'ı bağla
    if (!model.fire) {
      const fire = createFireSprite();
      fire.position.set(0, spec.height * 0.55, 0);
      model.root.add(fire);
      model.fire = fire;
    }
    model.root.position.set(x, y, z);
    this.scene.add(model.root);

    const mob = {
      type, spec, mat, furMat, model,
      pos: new THREE.Vector3(x, y, z),
      vel: new THREE.Vector3(),
      yaw: Math.random() * Math.PI * 2,
      headYaw: 0,
      targetHeadYaw: 0,
      hp: spec.hp,
      maxHp: spec.hp,
      onGround: false,
      fallStartY: y,
      walkPhase: Math.random() * 6,
      attackCd: 0.6,
      hurtTimer: 0,
      iFrame: 0,          // MC 1.21.1 vuruş bağışıklığı (havaya uçmayı engeller)
      kbTimer: 0,         // Knockback kayma süresi
      burnTimer: 0,
      onFireTimer: 0,     // ateş/lav yanma süresi
      fuseTimer: -1,
      forcedFuse: false,  // Çakmaktaşı ile ateşlenen Creeper iptal olmaz!
      aggro: false,
      // Gelişmiş MC 1.21.1 Wander + Flee durum makinesi
      aiState: 'idle', // 'idle' | 'wander' | 'flee'
      aiTimer: 1.5 + Math.random() * 3.0,
      wanderTarget: null,
      fleeTimer: 0,
      fleeYaw: 0,
      sheared: false,
      woolRegrowT: 0,
      dead: false,
      deathTimer: 0,
      farTimer: 0,
    };
    this.mobs.push(mob);
    return mob;
  }

  // Çakmaktaşı ve Çelik ile Creeper ateşleme (MC 1.21.1)
  igniteCreeper(mob) {
    if (!mob || mob.dead || mob.type !== 'creeper') return false;
    if (mob.fuseTimer < 0) mob.fuseTimer = 0;
    mob.forcedFuse = true;
    playCreeperHiss();
    return true;
  }

  // Koyun kırkma (Makas + sağ tık): 1 Beyaz Yün düşürür
  shearSheep(mob, hooks) {
    if (!mob || mob.dead || mob.type !== 'sheep' || mob.sheared) return false;
    mob.sheared = true;
    mob.woolRegrowT = 60;
    if (mob.model.woolParts) {
      for (const wp of mob.model.woolParts) wp.visible = false;
    }
    playShear();
    if (hooks?.spawnDrop) {
      hooks.spawnDrop(28, mob.pos.x - 0.5, mob.pos.y + 0.3, mob.pos.z - 0.5, 'block');
    }
    return true;
  }

  _isSolid(getBlock, bx, by, bz) {
    const id = getBlock(bx, by, bz);
    if (!id) return false;
    const b = BLOCKS[id];
    if (!b || b.sivi || b.desteksiz || id === 86) return false;
    return true;
  }

  _collides(getBlock, x, y, z, r, h) {
    const minX = Math.floor(x - r), maxX = Math.floor(x + r);
    const minY = Math.floor(y),     maxY = Math.floor(y + h - 0.01);
    const minZ = Math.floor(z - r), maxZ = Math.floor(z + r);
    for (let by = minY; by <= maxY; by++) {
      for (let bz = minZ; bz <= maxZ; bz++) {
        for (let bx = minX; bx <= maxX; bx++) {
          if (this._isSolid(getBlock, bx, by, bz)) return true;
        }
      }
    }
    return false;
  }

  _hasOpenSky(getBlock, x, y, z) {
    const bx = Math.floor(x), bz = Math.floor(z);
    for (let by = Math.floor(y + 2); by < Math.floor(y + 40); by++) {
      if (isOpaque(getBlock(bx, by, bz))) return false;
    }
    return true;
  }

  _isValidSpawnFloor(id, grassOnly = false) {
    if (!id || !isOpaque(id)) return false;
    if (grassOnly) return id === 1 || id === 18;
    if (id === 6 || id === 9 || id === 10 || id === 21 || id === 25 || id === 26 || id === 27 || id === 67 || id === 70 || id >= 182) return false;
    return true;
  }

  // Su/lav/uçurumdan kaçınarak 4..10 blok mesafede geçerli dolaşma hedefi seç
  _pickWanderTarget(m, getBlock) {
    for (let t = 0; t < 6; t++) {
      const ang = Math.random() * Math.PI * 2;
      const dist = 4 + Math.random() * 6;
      const tx = m.pos.x + Math.cos(ang) * dist;
      const tz = m.pos.z + Math.sin(ang) * dist;
      const bx = Math.floor(tx), bz = Math.floor(tz);
      const baseY = Math.floor(m.pos.y);
      // Uçurum veya sıvı kontrolü
      let ok = false;
      for (let dy = 1; dy >= -2; dy--) {
        const floor = getBlock(bx, baseY + dy - 1, bz);
        const at = getBlock(bx, baseY + dy, bz);
        if (isOpaque(floor) && at === 0) { ok = true; break; }
      }
      if (ok) return { x: tx, z: tz };
    }
    return null;
  }

  _trySpawnHostilePack(hooks) {
    let hostileCount = 0;
    for (const m of this.mobs) if (m.spec.hostile) hostileCount++;
    if (hostileCount >= MAX_HOSTILE) return;

    const { playerPos, getBlock, isNearLight } = hooks;
    const r = Math.random();
    const type = r < 0.35 ? 'zombie' : r < 0.60 ? 'skeleton' : r < 0.80 ? 'creeper' : 'spider';
    const packSize = Math.min(MAX_HOSTILE - hostileCount, 1 + Math.floor(Math.random() * 2));

    const angle = Math.random() * Math.PI * 2;
    const dist = MIN_SPAWN_DIST + Math.random() * (MAX_SPAWN_DIST - MIN_SPAWN_DIST);
    const centerX = Math.floor(playerPos.x + Math.cos(angle) * dist);
    const centerZ = Math.floor(playerPos.z + Math.sin(angle) * dist);

    for (let p = 0; p < packSize; p++) {
      const sx = centerX + Math.floor((Math.random() - 0.5) * 6);
      const sz = centerZ + Math.floor((Math.random() - 0.5) * 6);
      const baseY = Math.floor(playerPos.y);
      let sy = null;
      for (let y = baseY + 14; y >= baseY - 14; y--) {
        if (this._isValidSpawnFloor(getBlock(sx, y - 1, sz)) && getBlock(sx, y, sz) === 0 && getBlock(sx, y + 1, sz) === 0) {
          sy = y; break;
        }
      }
      if (sy === null) continue;
      if (isNearLight && isNearLight(sx, sy, sz)) continue;
      this.summon(type, sx + 0.5, sy, sz + 0.5);
    }
  }

  _trySpawnPassivePack(hooks, countOverride = null) {
    let passiveCount = 0;
    for (const m of this.mobs) if (!m.spec.hostile) passiveCount++;
    if (passiveCount >= MAX_PASSIVE) return;

    const { playerPos, getBlock } = hooks;
    const type = PASSIVE_TYPES[Math.floor(Math.random() * PASSIVE_TYPES.length)];
    const packSize = countOverride || Math.min(MAX_PASSIVE - passiveCount, 1 + Math.floor(Math.random() * 2));
    const angle = Math.random() * Math.PI * 2;
    const dist = 16 + Math.random() * 34;
    const cx = Math.floor(playerPos.x + Math.cos(angle) * dist);
    const cz = Math.floor(playerPos.z + Math.sin(angle) * dist);

    for (let p = 0; p < packSize; p++) {
      const sx = cx + Math.floor((Math.random() - 0.5) * 6);
      const sz = cz + Math.floor((Math.random() - 0.5) * 6);
      const baseY = Math.floor(playerPos.y);
      let sy = null;
      // Engebeli normal dünyada tepeleri ve vadileri kapsamak için ±36 tarama
      for (let y = baseY + 36; y >= baseY - 36; y--) {
        if (this._isValidSpawnFloor(getBlock(sx, y - 1, sz), true) && getBlock(sx, y, sz) === 0 && getBlock(sx, y + 1, sz) === 0) {
          sy = y; break;
        }
      }
      if (sy !== null) this.summon(type, sx + 0.5, sy, sz + 0.5);
    }
  }

  spawnInitialWildlife(hooks) {
    for (let i = 0; i < 4; i++) this._trySpawnPassivePack(hooks, 1);
  }

  _shootArrow(mob, targetPos) {
    const start = mob.pos.clone();
    start.y += 1.45;
    const to = targetPos.clone();
    to.y += 1.1;
    const diff = to.sub(start);
    const horiz = Math.hypot(diff.x, diff.z);
    diff.y += horiz * 0.14;
    diff.normalize();

    const grp = new THREE.Group();
    const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.55), new THREE.MeshLambertMaterial({ color: 0x8b6b3e }));
    const tip = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.1), new THREE.MeshLambertMaterial({ color: 0xbfc4cc }));
    tip.position.z = 0.28;
    grp.add(shaft, tip);
    grp.position.copy(start);
    grp.lookAt(start.clone().add(diff));
    this.scene.add(grp);
    this.arrows.push({ mesh: grp, pos: start, vel: diff.multiplyScalar(22), life: 6.0 });
    playBowShoot();
  }

  raycastMob(origin, dir, maxDist = 4.5) {
    let best = null, bestDist = maxDist;
    for (const m of this.mobs) {
      if (m.dead) continue;
      const r = m.spec.radius + 0.28;
      const cx = m.pos.x, cz = m.pos.z;
      const ox = cx - origin.x, oy = (m.pos.y + m.spec.height * 0.5) - origin.y, oz = cz - origin.z;
      const proj = ox * dir.x + oy * dir.y + oz * dir.z;
      if (proj < 0 || proj > bestDist) continue;
      const px = origin.x + dir.x * proj;
      const py = origin.y + dir.y * proj;
      const pz = origin.z + dir.z * proj;
      if (py < m.pos.y - 0.15 || py > m.pos.y + m.spec.height + 0.2) continue;
      const d2 = (px - cx) * (px - cx) + (pz - cz) * (pz - cz);
      if (d2 <= r * r) { bestDist = proj; best = m; }
    }
    return best;
  }

  hitMob(mob, dmg, knockDir, hooks, opts = {}) {
    if (!mob || mob.dead) return false;
    if (!opts.ignoreIFrame && mob.iFrame > 0) return false; // MC 1.21.1 i-frame: üst üste vurunca uçmaz!
    mob.hp -= dmg;
    mob.hurtTimer = 0.28;
    if (!opts.ignoreIFrame) mob.iFrame = 0.45;
    mob.aggro = true;
    if (knockDir && (knockDir.x || knockDir.z)) {
      const len = Math.hypot(knockDir.x, knockDir.z) || 1;
      // MC 1.21.1 Knockback fiziği: normal vuruş ~2.5-3 blok, koşarak vuruş (sprint) ~4.5-5 blok geri itme + zıplatma
      const sprintBonus = !!opts.sprinting;
      const horiz = sprintBonus ? 12.8 : 8.4;
      const vert = sprintBonus ? 5.6 : 4.8;
      mob.vel.x = mob.vel.x * 0.35 + (knockDir.x / len) * horiz;
      mob.vel.z = mob.vel.z * 0.35 + (knockDir.z / len) * horiz;
      mob.vel.y = mob.onGround ? vert : Math.max(mob.vel.y, vert * 0.65);
      mob.onGround = false;
      mob.kbTimer = sprintBonus ? 0.36 : 0.28;
    }
    playHit();

    // Pasif hayvan hasar alınca 4.5–6 saniye panikleyip kaçar, sonra durur!
    if (!mob.spec.hostile && mob.hp > 0) {
      mob.aiState = 'flee';
      mob.fleeTimer = 4.5 + Math.random() * 1.5;
      mob.fleeYaw = (knockDir && (knockDir.x || knockDir.z))
        ? Math.atan2(knockDir.x, knockDir.z) + (Math.random() - 0.5) * 0.7
        : Math.random() * Math.PI * 2;
    }

    if (mob.hp <= 0) {
      mob.dead = true;
      mob.deathTimer = 0.45;
      const cookedByFire = mob.onFireTimer > 0 || !!opts.fromFire;
      const COOKED_MAP = { 211: 202, 212: 203, 213: 204, 227: 228 };
      if (hooks?.spawnDrop) {
        for (const [rawId, minC, maxC, kind] of mob.spec.drops) {
          const itemId = (cookedByFire && COOKED_MAP[rawId]) ? COOKED_MAP[rawId] : rawId;
          const count = minC + Math.floor(Math.random() * (maxC - minC + 1));
          for (let c = 0; c < count; c++) {
            hooks.spawnDrop(itemId, mob.pos.x - 0.5, mob.pos.y + 0.1, mob.pos.z - 0.5, kind || 'item');
          }
        }
        // Yünlü koyun ölünce 1 Beyaz Yün de düşürür (MC 1.21.1)
        if (mob.type === 'sheep' && !mob.sheared) {
          hooks.spawnDrop(28, mob.pos.x - 0.5, mob.pos.y + 0.1, mob.pos.z - 0.5, 'block');
        }
      }
    }
    return true;
  }

  update(dt, hooks) {
    if (!dt || dt <= 0) return;
    const { playerPos, timeOfDay, gamemode, playerDead, hardcore, getBlock, damagePlayer, onCreeperExplode } = hooks;
    const hardMul = hardcore ? 1.5 : 1.0; // MC 1.21.1 Hard zorluk (Hardcore): 1.5x düşman hasarı
    const isNight = timeOfDay >= 13188 && timeOfDay <= 22812;
    const isDay = timeOfDay < 12542 || timeOfDay > 23460;

    // 1) Gece canavar paketi doğuşu (MC 1.21.1 temposu: 4.5-7 sn)
    if (isNight) {
      this.hostileTimer += dt;
      if (this.hostileTimer >= this.nextHostileIn) {
        this.hostileTimer = 0;
        this.nextHostileIn = 4.5 + Math.random() * 2.5;
        this._trySpawnHostilePack(hooks);
      }
    }

    // 2) Gündüz çim alanlarda doğal hayvan doğuşu
    if (isDay) {
      this.passiveTimer += dt;
      if (this.passiveTimer >= 5.5) {
        this.passiveTimer = 0;
        this._trySpawnPassivePack(hooks);
      }
    }

    // 3) Mob & Hayvan güncellemesi
    for (let i = this.mobs.length - 1; i >= 0; i--) {
      const m = this.mobs[i];
      if (m.dead) {
        m.deathTimer -= dt;
        m.mat.color.setHex(0xff6666);
        m.model.root.rotation.z = Math.min(Math.PI * 0.5, (0.45 - m.deathTimer) * 4.5);
        if (m.deathTimer <= 0) {
          this.scene.remove(m.model.root);
          m.mat.dispose();
          if (m.furMat) m.furMat.dispose();
          this.mobs.splice(i, 1);
        }
        continue;
      }

      const dx = playerPos.x - m.pos.x;
      const dy = playerPos.y - m.pos.y;
      const dz = playerPos.z - m.pos.z;
      const dist = Math.hypot(dx, dy, dz);

      // Despawn kontrolü (pasif hayvanlar sadece çok uzaklaşınca silinir)
      if (dist > SOFT_DESPAWN_DIST && m.spec.hostile) m.farTimer += dt;
      else m.farTimer = 0;
      const softDespawn = m.spec.hostile && m.farTimer > 30 && Math.random() < dt * 0.08;
      if (dist > DESPAWN_DIST || m.pos.y < -80 || softDespawn) {
        this.scene.remove(m.model.root);
        m.mat.dispose();
        if (m.furMat) m.furMat.dispose();
        this.mobs.splice(i, 1);
        continue;
      }

      // Koyun yün uzaması
      if (m.type === 'sheep' && m.sheared) {
        m.woolRegrowT -= dt;
        if (m.woolRegrowT <= 0) {
          m.sheared = false;
          if (m.model.woolParts) {
            for (const wp of m.model.woolParts) wp.visible = true;
          }
        }
      }

      if (m.iFrame > 0) m.iFrame = Math.max(0, m.iFrame - dt);

      // Ateş (86) veya Lav (87, 95-97) teması -> tutuşma + hayvan panik kaçışı!
      const feetBid = getBlock(Math.floor(m.pos.x), Math.floor(m.pos.y + 0.15), Math.floor(m.pos.z));
      const inWat = feetBid === 16 || (feetBid >= 88 && feetBid <= 94);
      const inFireOrLava = feetBid === 86 || feetBid === 87 || (feetBid >= 95 && feetBid <= 97);
      if (inWat) {
        m.onFireTimer = 0;
        m.fallStartY = m.pos.y; // Suya düşünce düşme hasarı SIFIRLANIR!
      } else if (inFireOrLava) {
        m.onFireTimer = 5.0;
        if (!m.spec.hostile && m.aiState !== 'flee') {
          m.aiState = 'flee';
          m.fleeTimer = 5.0;
          m.fleeYaw = Math.random() * Math.PI * 2;
        }
      }

      // Gündüz güneş yanması (Zombi & İskelet) veya Ateş/Lav yanması (tüm mob & hayvanlar)
      const sunBurn = isDay && m.spec.burns && !inWat && this._hasOpenSky(getBlock, m.pos.x, m.pos.y, m.pos.z);
      if (sunBurn || m.onFireTimer > 0) {
        if (m.onFireTimer > 0) m.onFireTimer = Math.max(0, m.onFireTimer - dt);
        if (m.model.fire) m.model.fire.visible = true;
        m.burnTimer += dt;
        if (m.burnTimer >= 1.0) {
          m.burnTimer = 0;
          this.hitMob(m, 2, null, hooks, { ignoreIFrame: true, fromFire: true });
          if (m.dead) continue;
        }
      } else if (m.model.fire) {
        m.model.fire.visible = false;
      }

      // Hasar / Creeper fünye flaşı
      if (m.hurtTimer > 0) {
        m.hurtTimer -= dt;
        m.mat.color.setHex(0xff6666);
      } else if (m.type === 'creeper' && m.fuseTimer >= 0) {
        m.mat.color.setHex(Math.floor(m.fuseTimer * 12) % 2 === 0 ? 0xffffff : 0xcccccc);
      } else {
        m.mat.color.setHex(0xffffff);
      }

      const canTarget = m.spec.hostile && gamemode === 'survival' && !playerDead && dist < 30 &&
        (m.type !== 'spider' || isNight || m.aggro);

      let moveX = 0, moveZ = 0;
      if (canTarget) {
        const targetYaw = Math.atan2(dx, dz);
        m.yaw = lerpAngle(m.yaw, targetYaw, dt * 10);
        m.targetHeadYaw = 0;

        if (m.type === 'creeper') {
          if (dist < 3.2 || m.forcedFuse) {
            if (m.fuseTimer < 0) { m.fuseTimer = 0; playCreeperHiss(); }
            m.fuseTimer += dt;
            const s = 1 + Math.sin(m.fuseTimer * 18) * 0.08 + m.fuseTimer * 0.16;
            m.model.root.scale.set(s, 1 + m.fuseTimer * 0.08, s);
            if (m.fuseTimer >= 1.5) {
              playExplode();
              if (onCreeperExplode) onCreeperExplode(m.pos.x, m.pos.y + 0.8, m.pos.z, hardcore ? 4.2 : 3);
              this.scene.remove(m.model.root);
              m.mat.dispose();
              this.mobs.splice(i, 1);
              continue;
            }
          } else {
            if (dist > 6.0 && m.fuseTimer >= 0 && !m.forcedFuse) { m.fuseTimer = -1; m.model.root.scale.set(1, 1, 1); }
            moveX = (dx / dist) * m.spec.speed;
            moveZ = (dz / dist) * m.spec.speed;
          }
        } else if (m.type === 'skeleton') {
          if (dist > 11) { moveX = (dx / dist) * m.spec.speed; moveZ = (dz / dist) * m.spec.speed; }
          else if (dist < 5.5) { moveX = -(dx / dist) * m.spec.speed * 0.7; moveZ = -(dz / dist) * m.spec.speed * 0.7; }
          else { moveX = -(dz / dist) * m.spec.speed * 0.45; moveZ = (dx / dist) * m.spec.speed * 0.45; }
          m.attackCd -= dt;
          if (m.attackCd <= 0 && dist < 18) { m.attackCd = m.spec.cd; this._shootArrow(m, playerPos); }
        } else {
          moveX = (dx / dist) * m.spec.speed;
          moveZ = (dz / dist) * m.spec.speed;
          m.attackCd -= dt;
          if (m.type === 'spider' && dist < 4.0 && dist > 1.8 && m.onGround) {
            m.vel.y = 6.2; m.vel.x = (dx / dist) * 6.0; m.vel.z = (dz / dist) * 6.0; m.onGround = false;
          }
          if (dist < m.spec.range && m.attackCd <= 0) {
            m.attackCd = m.spec.cd;
            if (damagePlayer) damagePlayer(m.spec.dmg * hardMul, m.type);
          }
        }
      } else if (m.aiState === 'flee' && m.fleeTimer > 0) {
        // Panik kaçış (hasar alan hayvan 4.5-6 sn koşarak kaçar, sonra durur!)
        m.fleeTimer -= dt;
        if (Math.random() < dt * 1.2) m.fleeYaw += (Math.random() - 0.5) * 0.8;
        m.yaw = lerpAngle(m.yaw, m.fleeYaw, dt * 10);
        const fleeSpd = m.spec.speed * 1.85;
        moveX = Math.sin(m.yaw) * fleeSpd;
        moveZ = Math.cos(m.yaw) * fleeSpd;
        if (m.fleeTimer <= 0) {
          m.aiState = 'idle';
          m.aiTimer = 2.0 + Math.random() * 2.5;
        }
      } else {
        // Gerçek MC 1.21.1 Wander AI (idle <-> hedefe yürüme)
        m.aiTimer -= dt;
        if (m.aiState === 'idle') {
          if (Math.random() < dt * 0.8) m.targetHeadYaw = (Math.random() - 0.5) * 1.1;
          if (m.aiTimer <= 0) {
            const target = this._pickWanderTarget(m, getBlock);
            if (target) {
              m.aiState = 'wander';
              m.wanderTarget = target;
              m.aiTimer = 4.0 + Math.random() * 4.0;
            } else {
              m.aiTimer = 2.0 + Math.random() * 2.0;
            }
          }
        } else {
          // 'wander'
          const wt = m.wanderTarget;
          if (!wt || m.aiTimer <= 0) {
            m.aiState = 'idle';
            m.aiTimer = 2.5 + Math.random() * 3.5;
            m.wanderTarget = null;
          } else {
            const wdx = wt.x - m.pos.x, wdz = wt.z - m.pos.z;
            const wd = Math.hypot(wdx, wdz);
            if (wd < 0.7) {
              m.aiState = 'idle';
              m.aiTimer = 2.5 + Math.random() * 4.0;
              m.wanderTarget = null;
            } else {
              const desiredYaw = Math.atan2(wdx, wdz);
              m.yaw = lerpAngle(m.yaw, desiredYaw, dt * 6);
              m.targetHeadYaw = 0;
              const spd = m.spec.speed * 0.58;
              moveX = Math.sin(m.yaw) * spd;
              moveZ = Math.cos(m.yaw) * spd;
            }
          }
        }
      }

      // Fizik & çarpışma: Suda yüzme + knockback sönümleme + Düşme hasarı
      const watMul = inWat ? 0.52 : 1.0;
      if (m.kbTimer > 0) {
        m.kbTimer = Math.max(0, m.kbTimer - dt);
        const kbDrag = Math.max(0, 1 - dt * 2.8);
        m.vel.x *= kbDrag;
        m.vel.z *= kbDrag;
      } else {
        m.vel.x += (moveX * watMul - m.vel.x) * Math.min(1, dt * 8);
        m.vel.z += (moveZ * watMul - m.vel.z) * Math.min(1, dt * 8);
      }
      if (inWat) {
        // MC 1.21.1: su yüzeyinde yüzme kaldırma kuvveti
        const aboveWat = getBlock(Math.floor(m.pos.x), Math.floor(m.pos.y + 0.75), Math.floor(m.pos.z));
        const submerged = aboveWat === 16 || (aboveWat >= 88 && aboveWat <= 94);
        m.vel.y = submerged ? Math.min(3.4, m.vel.y + 18 * dt) : Math.max(-1.2, Math.min(2.2, m.vel.y + 10 * dt));
      } else {
        const grav = (m.type === 'chicken' && m.vel.y < 0) ? 7 : 24;
        m.vel.y -= grav * dt;
        if (m.vel.y < (m.type === 'chicken' ? -3.5 : -30)) m.vel.y = (m.type === 'chicken' ? -3.5 : -30);
      }

      if (m.spec.hops && m.onGround && !inWat && Math.hypot(moveX, moveZ) > 0.3) {
        m.vel.y = 5.4; m.onGround = false;
      }

      let hitWall = false;
      const nx = m.pos.x + m.vel.x * dt;
      if (!this._collides(getBlock, nx, m.pos.y, m.pos.z, m.spec.radius, m.spec.height)) m.pos.x = nx;
      else { hitWall = true; m.vel.x = 0; }

      const nz = m.pos.z + m.vel.z * dt;
      if (!this._collides(getBlock, m.pos.x, m.pos.y, nz, m.spec.radius, m.spec.height)) m.pos.z = nz;
      else { hitWall = true; m.vel.z = 0; }

      if (hitWall) {
        if (m.type === 'spider') m.vel.y = 4.2;
        else if (m.onGround || inWat) { m.vel.y = inWat ? 5.2 : 8.4; m.onGround = false; }
      }

      const wasOnGround = m.onGround;
      if (wasOnGround || inWat || m.vel.y > 0) m.fallStartY = Math.max(m.fallStartY ?? m.pos.y, m.pos.y);

      const ny = m.pos.y + m.vel.y * dt;
      if (!this._collides(getBlock, m.pos.x, ny, m.pos.z, m.spec.radius, m.spec.height)) {
        m.pos.y = ny; m.onGround = false;
      } else {
        if (m.vel.y < 0) {
          m.pos.y = Math.floor(m.pos.y);
          m.onGround = true;
          // Düşme hasarı: 3 bloktan yüksekten karaya düşerse hasar alır (tavuk ve su hariç!)
          if (!wasOnGround && !inWat && m.type !== 'chicken') {
            const drop = (m.fallStartY ?? m.pos.y) - m.pos.y;
            if (drop > 3.2) {
              this.hitMob(m, Math.floor(drop - 3), null, hooks, { ignoreIFrame: true });
            }
          }
          m.fallStartY = m.pos.y;
        }
        m.vel.y = 0;
      }

      // Model & animasyonlar
      m.model.root.position.copy(m.pos);
      m.model.root.rotation.y = m.yaw;
      if (m.model.head) {
        m.headYaw += (m.targetHeadYaw - m.headYaw) * Math.min(1, dt * 6);
        m.model.head.rotation.y = m.headYaw;
      }
      const spd = Math.hypot(m.vel.x, m.vel.z);
      if (spd > 0.15) {
        m.walkPhase += dt * spd * 3.0;
        const swing = Math.sin(m.walkPhase) * 0.55;
        if (m.type === 'spider') {
          for (let li = 0; li < m.model.limbs.length; li++) {
            m.model.limbs[li].rotation.z = (li % 2 === 0 ? -0.58 : 0.58) + Math.sin(m.walkPhase + li * 1.5) * 0.2;
          }
        } else {
          for (let li = 0; li < m.model.limbs.length; li++) {
            m.model.limbs[li].rotation.x = (li % 2 === 0 ? swing : -swing);
          }
        }
      } else {
        for (const limb of m.model.limbs) limb.rotation.x *= Math.max(0, 1 - dt * 10);
      }
      if (m.model.wings) {
        const flap = !m.onGround ? Math.sin(performance.now() * 0.03) * 0.8 + 0.5 : 0;
        m.model.wings[0].rotation.z = flap;
        m.model.wings[1].rotation.z = -flap;
      }
    }

    // 4) İskelet okları
    for (let i = this.arrows.length - 1; i >= 0; i--) {
      const a = this.arrows[i];
      a.life -= dt;
      a.vel.y -= 15 * dt;
      a.pos.addScaledVector(a.vel, dt);
      a.mesh.position.copy(a.pos);
      a.mesh.lookAt(a.pos.clone().add(a.vel));

      if (gamemode === 'survival' && !playerDead) {
        const dx = a.pos.x - playerPos.x, dz = a.pos.z - playerPos.z;
        if (dx * dx + dz * dz < 0.45 * 0.45 && a.pos.y >= playerPos.y && a.pos.y <= playerPos.y + 1.8) {
          if (damagePlayer) damagePlayer(3 * hardMul, 'skeleton');
          this.scene.remove(a.mesh);
          this.arrows.splice(i, 1);
          continue;
        }
      }
      if (a.life <= 0 || this._isSolid(getBlock, Math.floor(a.pos.x), Math.floor(a.pos.y), Math.floor(a.pos.z))) {
        this.scene.remove(a.mesh);
        this.arrows.splice(i, 1);
      }
    }
  }
}
