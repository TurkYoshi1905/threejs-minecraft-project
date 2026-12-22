import * as THREE from 'three';
import { BLOCKS, isOpaque } from './blocks.js';
import { playHit, playCreeperHiss, playBowShoot, playExplode, playShear } from '../core/audio.js';
import { getCachedTexture } from '../core/textureCache.js';
import { createExtrudedItemMesh } from '../core/itemMeshCache.js';

// MC 1.21.1 Birleşik Canavar & Hayvan Sistemi (4 Canavar + 7 Hayvan):
// - Faithful 1.21.1 entity dokularıyla eklemli 3D modeller
// - Gerçek MC 1.21.1 Wander AI (idle, baş çevirme, hedef noktaya yumuşak dönüş, su/uçurum kaçınma)
// - Hayvanlarda hasar alınca 4.5-6 sn panik kaçış (Flee AI) + koyun kırkma + gerçek eşya düşürme

const PX = 1 / 16;
const BASE_MAX_HOSTILE = 18;
const BASE_MAX_PASSIVE = 14;
const MIN_SPAWN_DIST = 24;   // MC 1.21.1: hiçbir mob oyuncuya 24 bloktan yakında doğmaz
const MAX_SPAWN_DIST = 96;   // MC 1.21.1: 24-96 blok arası aktif doğma bandı
const DESPAWN_DIST = 128;    // MC 1.21.1: tüm oyunculardan 128+ blok uzak düşman mob despawn olur
const SOFT_DESPAWN_DIST = 48;

// MC 1.21.1 Hayvan Yem / Çiftleştirme Eşleşmeleri (Tempt + Breeding + Baby Growth)
export const BREED_FOOD = {
  cow: [337],         // Buğday
  sheep: [337],       // Buğday
  pig: [205, 206],    // Havuç / Patates
  chicken: [338],     // Buğday Tohumu
};
const BABY_MAX_AGE = 1200; // 20 dk doğal büyüme (her beslemede kalan süre %10 kısalır)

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
  return getCachedTexture(path);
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
  // Boşta/dolaşırken kollar doğal olarak aşağıda durur; nişan alırken öne kalkar!
  const bowIdle = createExtrudedItemMesh('textures/bow.png', 0.62);
  bowIdle.position.set(0, -0.58, 0.14);
  bowIdle.rotation.set(0.18, -Math.PI * 0.5, 0);
  const bowPull = createExtrudedItemMesh('textures/bow_pulling_2.png', 0.62);
  bowPull.position.set(0, -0.58, 0.14);
  bowPull.rotation.set(0.18, -Math.PI * 0.5, 0);
  bowPull.visible = false;
  armR.pivot.add(bowIdle, bowPull);
  const legL = makePart(2, 12, 2, 0, 16, 64, 32, mat, 2, 12, 0, 0, -6, 0);
  const legR = makePart(2, 12, 2, 0, 16, 64, 32, mat, -2, 12, 0, 0, -6, 0);
  const fire = createFireSprite();
  root.add(body.pivot, head.pivot, armL.pivot, armR.pivot, legL.pivot, legR.pivot, fire);
  return { root, head: head.pivot, limbs: [legL.pivot, legR.pivot], arms: [armL.pivot, armR.pivot], bowIdle, bowPull, fire };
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

function buildIronGolemModel(mat) {
  const root = new THREE.Group();
  const body = makePart(18, 12, 11, 0, 40, 128, 128, mat, 0, 27, 0);
  const waist = makePart(9, 5, 6, 0, 70, 128, 128, mat, 0, 18.5, 0);
  const head = makePart(8, 10, 8, 0, 0, 128, 128, mat, 0, 33, 2, 0, 5, 0);
  const nose = makePart(2, 4, 2, 24, 0, 128, 128, mat, 0, 2, 4.5);
  head.pivot.add(nose.pivot);
  const armL = makePart(4, 30, 6, 60, 58, 128, 128, mat, 11, 31, 0, 0, -12, 0);
  const armR = makePart(4, 30, 6, 60, 21, 128, 128, mat, -11, 31, 0, 0, -12, 0);
  const legL = makePart(6, 16, 5, 60, 0, 128, 128, mat, 4, 16, 0, 0, -8, 0);
  const legR = makePart(6, 16, 5, 37, 0, 128, 128, mat, -4, 16, 0, 0, -8, 0);
  root.add(body.pivot, waist.pivot, head.pivot, armL.pivot, armR.pivot, legL.pivot, legR.pivot);
  return { root, head: head.pivot, limbs: [legL.pivot, legR.pivot], arms: [armL.pivot, armR.pivot], fire: null };
}

function buildSnowGolemModel(mat) {
  const root = new THREE.Group();
  const bot = makePart(12, 12, 12, 0, 36, 64, 64, mat, 0, 6, 0);
  const mid = makePart(10, 10, 10, 0, 16, 64, 64, mat, 0, 16, 0);
  const head = makePart(8, 8, 8, 0, 0, 64, 64, mat, 0, 21, 0, 0, 4, 0);
  const stickMat = new THREE.MeshLambertMaterial({ color: 0x5c3e1e });
  const armL = new THREE.Group(); armL.position.set(5 * PX, 18 * PX, 0);
  const aLm = new THREE.Mesh(new THREE.BoxGeometry(8 * PX, 1.5 * PX, 1.5 * PX), stickMat); aLm.position.x = 4 * PX; armL.add(aLm);
  const armR = new THREE.Group(); armR.position.set(-5 * PX, 18 * PX, 0);
  const aRm = new THREE.Mesh(new THREE.BoxGeometry(8 * PX, 1.5 * PX, 1.5 * PX), stickMat); aRm.position.x = -4 * PX; armR.add(aRm);
  root.add(bot.pivot, mid.pivot, head.pivot, armL, armR);
  return { root, head: head.pivot, limbs: [], arms: [armL, armR], fire: null };
}

function buildHorseModel(mat) {
  const root = new THREE.Group();
  // MC 1.21.1 Dengeli At Oranları (64x64): gövde (10,10,22) @ (0,32)
  const body = makePart(10, 10, 22, 0, 32, 64, 64, mat, 0, 15.5, 0);

  // Boyun: göğüs içine doğal oturan dengeli uzunluk (zürafa gibi uzamaz!)
  const neck = makePart(4, 10, 7, 0, 35, 64, 64, mat, 0, 16.5, 8.5, 0, 3.8, 0);
  neck.pivot.rotation.x = 0.50;

  // Yele: boyun arkasında orantılı
  const mane = makePart(2, 11, 2, 56, 36, 64, 64, mat, 0, 4.2, -3.9);
  neck.pivot.add(mane.pivot);

  // Baş grubu: boynun tepesinde sıkı oturan kafatası + burun + 2 küçük dik kulak
  const headGrp = new THREE.Group();
  headGrp.position.set(0, 8.2 * PX, 0.6 * PX);
  headGrp.rotation.x = -0.32;
  const skull = makePart(6, 5, 7, 0, 13, 64, 64, mat, 0, 1.2, 1.6);
  const muzzle = makePart(4, 4.5, 5, 0, 25, 64, 64, mat, 0, 0.6, 6.8);
  const earL = makePart(2, 3, 1, 19, 16, 64, 64, mat, 2.0, 4.4, -1.4);
  const earR = makePart(2, 3, 1, 19, 16, 64, 64, mat, -2.0, 4.4, -1.4);
  earL.pivot.rotation.x = -0.12;
  earR.pivot.rotation.x = -0.12;
  headGrp.add(skull.pivot, muzzle.pivot, earL.pivot, earR.pivot);
  neck.pivot.add(headGrp);

  // 4 Bacak (4,11,4) @ (48,21) — toynaklar zemine tam oturur
  const fl = makePart(4, 11, 4, 48, 21, 64, 64, mat, 3.1, 11, 8.0, 0, -5.5, 0);
  const fr = makePart(4, 11, 4, 48, 21, 64, 64, mat, -3.1, 11, 8.0, 0, -5.5, 0);
  const bl = makePart(4, 11, 4, 48, 21, 64, 64, mat, 3.1, 11, -8.0, 0, -5.5, 0);
  const br = makePart(4, 11, 4, 48, 21, 64, 64, mat, -3.1, 11, -8.0, 0, -5.5, 0);

  // İnce ve doğal kuyruk (2.2x12x2.2)
  const tail = makePart(2.2, 12, 2.2, 42, 36, 64, 64, mat, 0, 19.5, -10.8, 0, -5.8, -0.3);
  tail.pivot.rotation.x = 0.30;

  root.add(body.pivot, neck.pivot, fl.pivot, fr.pivot, bl.pivot, br.pivot, tail.pivot);
  return { root, head: neck.pivot, tail: tail.pivot, limbs: [fl.pivot, fr.pivot, bl.pivot, br.pivot], fire: null };
}

function buildBeeModel(mat) {
  const root = new THREE.Group();
  const body = makePart(7, 7, 10, 0, 0, 64, 64, mat, 0, 6, 0);
  const wingMat = new THREE.MeshLambertMaterial({ color: 0xdff6ff, transparent: true, opacity: 0.72, side: THREE.DoubleSide });
  const wingL = new THREE.Group(); wingL.position.set(3 * PX, 9.5 * PX, 0);
  const wLm = new THREE.Mesh(new THREE.PlaneGeometry(8 * PX, 6 * PX), wingMat);
  wLm.rotation.x = -Math.PI / 2; wLm.position.x = 4 * PX; wingL.add(wLm);
  const wingR = new THREE.Group(); wingR.position.set(-3 * PX, 9.5 * PX, 0);
  const wRm = new THREE.Mesh(new THREE.PlaneGeometry(8 * PX, 6 * PX), wingMat);
  wRm.rotation.x = -Math.PI / 2; wRm.position.x = -4 * PX; wingR.add(wRm);
  root.add(body.pivot, wingL, wingR);
  return { root, head: null, limbs: [], wings: [wingL, wingR], fire: null };
}

function buildVillagerModel(mat) {
  const root = new THREE.Group();
  // MC 1.21.1 Villager (64x64): iç gövde + bacaklara inen uzun cübbe (8,18,6) @ (0,38) + önde birleşik kollar
  const body = makePart(8, 12, 6, 16, 20, 64, 64, mat, 0, 18, 0);
  const robeGeo = mcBoxGeometry(8.6, 18.2, 6.6, 0, 38, 64, 64);
  const robe = new THREE.Mesh(robeGeo, mat);
  robe.position.set(0, 14.9 * PX, 0);
  const head = makePart(8, 10, 8, 0, 0, 64, 64, mat, 0, 24, 0, 0, 5, 0);
  const nose = makePart(2, 4, 2, 24, 0, 64, 64, mat, 0, 1.5, 4.5);
  head.pivot.add(nose.pivot);
  // Önde kavuşturulmuş kollar
  const armsGrp = new THREE.Group();
  armsGrp.position.set(0, 22 * PX, 0);
  armsGrp.rotation.x = -0.75;
  const armL = makePart(4, 8, 4, 44, 22, 64, 64, mat, 6, -2.5, 0);
  const armR = makePart(4, 8, 4, 44, 22, 64, 64, mat, -6, -2.5, 0);
  const armMid = makePart(8, 4, 4, 40, 38, 64, 64, mat, 0, -4.5, 0);
  armsGrp.add(armL.pivot, armR.pivot, armMid.pivot);
  const legL = makePart(4, 12, 4, 0, 22, 64, 64, mat, 2, 12, 0, 0, -6, 0);
  const legR = makePart(4, 12, 4, 0, 22, 64, 64, mat, -2, 12, 0, 0, -6, 0);
  root.add(body.pivot, robe, head.pivot, armsGrp, legL.pivot, legR.pivot);
  return { root, head: head.pivot, limbs: [legL.pivot, legR.pivot], fire: null };
}

function buildEndermanModel(mat, eyesMat) {
  const root = new THREE.Group();
  const body = makePart(8, 12, 4, 32, 16, 64, 32, mat, 0, 34, 0);
  const head = makePart(8, 8, 8, 0, 0, 64, 32, mat, 0, 40, 0, 0, 4, 0);
  if (eyesMat) {
    const em = new THREE.Mesh(mcBoxGeometry(8.15, 8.15, 8.15, 0, 0, 64, 32), eyesMat);
    em.position.y = 4 * PX;
    head.pivot.add(em);
  }
  const armL = makePart(2, 30, 2, 56, 0, 64, 32, mat, 5, 38, 0, 0, -14, 0);
  const armR = makePart(2, 30, 2, 56, 0, 64, 32, mat, -5, 38, 0, 0, -14, 0);
  const legL = makePart(2, 30, 2, 56, 0, 64, 32, mat, 2, 30, 0, 0, -15, 0);
  const legR = makePart(2, 30, 2, 56, 0, 64, 32, mat, -2, 30, 0, 0, -15, 0);
  root.add(body.pivot, head.pivot, armL.pivot, armR.pivot, legL.pivot, legR.pivot);
  return { root, head: head.pivot, limbs: [legL.pivot, legR.pivot], arms: [armL.pivot, armR.pivot], fire: null };
}

function buildSlimeModel(mat) {
  const root = new THREE.Group();
  // MC 1.21.1 Slime (64x32):
  // İç çekirdek (6x6x6) @ (0,16), Gözler (2x2x2) @ (32,0) & (32,4), Ağız (1x1x1) @ (32,8)
  // Dış yarı saydam jel küpü (8x8x8) @ (0,0) — tam eşmerkezli!
  const body = new THREE.Group();
  body.scale.setScalar(1.55); // Orta boy MC Slime (~0.78 blok)

  const inner = makePart(6, 6, 6, 0, 16, 64, 32, mat, 0, 4, 0);
  inner.mesh.renderOrder = 1;
  const eyeR = makePart(2, 2, 2, 32, 0, 64, 32, mat, -1.7, 4.9, 2.3);
  const eyeL = makePart(2, 2, 2, 32, 4, 64, 32, mat, 1.7, 4.9, 2.3);
  const mouth = makePart(1, 1, 1, 32, 8, 64, 32, mat, 0, 2.8, 2.8);
  eyeR.mesh.renderOrder = 1; eyeL.mesh.renderOrder = 1; mouth.mesh.renderOrder = 1;

  const outerMat = new THREE.MeshLambertMaterial({
    map: mat.map,
    transparent: true,
    opacity: 0.65,
    depthWrite: false,
    alphaTest: 0.01,
  });
  const outer = makePart(8, 8, 8, 0, 0, 64, 32, outerMat, 0, 4, 0);
  outer.mesh.renderOrder = 2;

  body.add(inner.pivot, eyeR.pivot, eyeL.pivot, mouth.pivot, outer.pivot);
  root.add(body);
  return { root, body, outerMat, head: null, limbs: [], fire: null };
}

function buildDrownedModel(mat) {
  return buildZombieModel(mat);
}

// drops: [id, min, max, kind]
export const MOB_SPECS = {
  // Canavarlar
  zombie:     { ad: 'Zombi', adEn: 'Zombie', hostile: true,  hp: 20,  speed: 2.6, dmg: 3, radius: 0.35, height: 1.9, burns: true,  range: 1.75, cd: 1.0,  drops: [[220, 1, 2, 'item']] },
  skeleton:   { ad: 'İskelet', adEn: 'Skeleton', hostile: true,  hp: 20,  speed: 2.5, dmg: 3, radius: 0.32, height: 1.9, burns: true,  range: 13.0, cd: 2.0,  drops: [[221, 1, 2, 'item'], [222, 1, 2, 'item']] },
  creeper:    { ad: 'Creeper', adEn: 'Creeper', hostile: true,  hp: 20,  speed: 2.4, dmg: 0, radius: 0.35, height: 1.7, burns: false, range: 3.0,  cd: 1.5,  drops: [[132, 1, 2, 'item']] },
  spider:     { ad: 'Örümcek', adEn: 'Spider', hostile: true,  hp: 16,  speed: 3.7, dmg: 2, radius: 0.65, height: 0.9, burns: false, range: 1.85, cd: 0.85, drops: [[223, 1, 2, 'item'], [224, 0, 1, 'item']] },
  enderman:   { ad: 'Enderman', adEn: 'Enderman', hostile: true,  hp: 40,  speed: 3.4, dmg: 7, radius: 0.36, height: 2.9, burns: false, range: 2.1,  cd: 1.1,  drops: [[300, 0, 1, 'item']] },
  slime:      { ad: 'Slime', adEn: 'Slime', hostile: true,  hp: 16,  speed: 2.3, dmg: 4, radius: 0.45, height: 0.8, burns: false, hops: true, range: 1.6, cd: 1.0, drops: [[301, 1, 2, 'item']] },
  drowned:    { ad: 'Boğulmuş', adEn: 'Drowned', hostile: true,  hp: 20,  speed: 2.7, dmg: 3, radius: 0.35, height: 1.9, burns: true,  swimmer: true, range: 1.75, cd: 1.0, drops: [[220, 1, 2, 'item'], [136, 0, 1, 'item']] },
  // Golemler (Düşman mob avcısı!)
  iron_golem: { ad: 'Demir Golem', adEn: 'Iron Golem', hostile: false, golem: true, hp: 100, speed: 2.3, dmg: 12, radius: 0.65, height: 2.6, burns: false, range: 2.4, cd: 1.1, drops: [[102, 3, 5, 'item']] },
  snow_golem: { ad: 'Kar Golemi', adEn: 'Snow Golem', hostile: false, golem: true, hp: 4,   speed: 2.1, dmg: 2,  radius: 0.40, height: 1.8, burns: false, range: 13.0, cd: 1.2, drops: [[302, 2, 4, 'item']] },
  // Hayvanlar & Dost Canlılar
  sheep:      { ad: 'Koyun', adEn: 'Sheep', hostile: false, hp: 8,  speed: 1.9, dmg: 0, radius: 0.45, height: 1.3, burns: false, drops: [[227, 1, 2, 'item']] },
  cow:        { ad: 'İnek', adEn: 'Cow', hostile: false, hp: 10, speed: 1.8, dmg: 0, radius: 0.5,  height: 1.4, burns: false, drops: [[211, 1, 3, 'item'], [225, 1, 2, 'item']] },
  pig:        { ad: 'Domuz', adEn: 'Pig', hostile: false, hp: 10, speed: 2.0, dmg: 0, radius: 0.45, height: 0.9, burns: false, drops: [[212, 1, 3, 'item']] },
  chicken:    { ad: 'Tavuk', adEn: 'Chicken', hostile: false, hp: 4,  speed: 2.1, dmg: 0, radius: 0.28, height: 0.7, burns: false, drops: [[213, 1, 1, 'item'], [226, 1, 2, 'item']] },
  wolf:       { ad: 'Kurt', adEn: 'Wolf', hostile: false, hp: 12, speed: 2.8, dmg: 4, radius: 0.35, height: 0.85, burns: false, range: 1.8, cd: 0.9, drops: [] },
  rabbit:     { ad: 'Tavşan', adEn: 'Rabbit', hostile: false, hp: 3,  speed: 2.9, dmg: 0, radius: 0.28, height: 0.6, burns: false, hops: true, drops: [[225, 0, 1, 'item']] },
  fox:        { ad: 'Tilki', adEn: 'Fox', hostile: false, hp: 10, speed: 2.8, dmg: 0, radius: 0.35, height: 0.7, burns: false, drops: [] },
  horse:      { ad: 'At', adEn: 'Horse', hostile: false, hp: 22, speed: 3.5, dmg: 0, radius: 0.6,  height: 1.6, burns: false, drops: [[225, 1, 2, 'item']] },
  bee:        { ad: 'Arı', adEn: 'Bee', hostile: false, hp: 10, speed: 2.8, dmg: 0, radius: 0.3,  height: 0.6, burns: false, flyer: true, drops: [] },
  villager:   { ad: 'Köylü', adEn: 'Villager', hostile: false, hp: 20, speed: 2.2, dmg: 0, radius: 0.35, height: 1.9, burns: false, drops: [[135, 0, 1, 'item']] },
};

const PASSIVE_TYPES = ['sheep', 'cow', 'pig', 'chicken', 'wolf', 'rabbit', 'fox', 'horse', 'bee'];

// Yün renk paleti (MC 1.21.1, indeks 0..15; yün bloğu ID = 28 + indeks)
const WOOL_HEX = [0xE9ECEC, 0xF07613, 0xBD44B3, 0x3AAFD9, 0xF8C627, 0x70B919, 0xED8DAC, 0x3E4447,
  0x8E8E86, 0x158991, 0x792AAC, 0x35399D, 0x724728, 0x546D1B, 0xA12722, 0x141519];
// Doğal koyun renk oranları (MC 1.21.1): beyaz %81.84, siyah/gri/açık gri %5, kahverengi %3, pembe %0.16
const NATURAL_SHEEP_COLORS = [[0, 81.84], [15, 5], [7, 5], [8, 5], [12, 3], [6, 0.16]];
function pickNaturalSheepColor() {
  let r = Math.random() * 100;
  for (const [c, w] of NATURAL_SHEEP_COLORS) { if ((r -= w) < 0) return c; }
  return 0;
}

export class MobManager {
  constructor(scene) {
    this.scene = scene;
    this.mobs = [];
    this.arrows = [];
    this._nextNetId = 1;
    this.remoteDriven = false; // Çok oyunculu Client modunda Host'tan gelen mobları yumuşak enterpolasyonla sürer
    this.onSpawn = null;
    this.onDie = null;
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
      wolfAngry: loadEntityTexture('textures/entity/wolf_angry.png'),
      rabbit: loadEntityTexture('textures/entity/rabbit.png'),
      fox: loadEntityTexture('textures/entity/fox.png'),
      iron_golem: loadEntityTexture('textures/entity/iron_golem.png'),
      snow_golem: loadEntityTexture('textures/entity/snow_golem.png'),
      horse: loadEntityTexture('textures/entity/horse.png'),
      bee: loadEntityTexture('textures/entity/bee.png'),
      villager: loadEntityTexture('textures/entity/villager.png'),
      enderman: loadEntityTexture('textures/entity/enderman.png'),
      endermanEyes: loadEntityTexture('textures/entity/enderman_eyes.png'),
      slime: loadEntityTexture('textures/entity/slime.png'),
      drowned: loadEntityTexture('textures/entity/drowned.png'),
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

  summon(type, x, y, z, forcedNetId = null, extra = null) {
    const spec = MOB_SPECS[type];
    if (!spec) return null;
    if (forcedNetId !== null) {
      const existing = this.findByNetId(forcedNetId);
      if (existing && !existing.dead) {
        existing.targetPos.set(x, y, z);
        if (type === 'sheep' && extra && typeof extra.woolColor === 'number') this._applySheepColor(existing, extra.woolColor);
        return existing;
      }
    }
    const netId = forcedNetId !== null ? forcedNetId : this._nextNetId++;
    if (forcedNetId !== null && forcedNetId >= this._nextNetId) this._nextNetId = forcedNetId + 1;
    const mat = this._makeMaterial(type);
    let furMat = null;
    let woolColor = 0;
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
      woolColor = extra && typeof extra.woolColor === 'number' ? (extra.woolColor & 15) : pickNaturalSheepColor();
      furMat = new THREE.MeshLambertMaterial({ map: this._textures.sheepFur, alphaTest: 0.4, transparent: true });
      furMat.color.setHex(WOOL_HEX[woolColor]);
      model = buildSheepModel(mat, furMat);
    } else if (type === 'cow') model = buildCowModel(mat);
    else if (type === 'pig') model = buildPigModel(mat);
    else if (type === 'chicken') model = buildChickenModel(mat);
    else if (type === 'wolf') model = buildWolfModel(mat);
    else if (type === 'rabbit') model = buildRabbitModel(mat);
    else if (type === 'fox') model = buildFoxModel(mat);
    else if (type === 'iron_golem') model = buildIronGolemModel(mat);
    else if (type === 'snow_golem') model = buildSnowGolemModel(mat);
    else if (type === 'horse') model = buildHorseModel(mat);
    else if (type === 'bee') model = buildBeeModel(mat);
    else if (type === 'villager') model = buildVillagerModel(mat);
    else if (type === 'enderman') {
      const eyesMat = new THREE.MeshBasicMaterial({
        map: this._textures.endermanEyes, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
      });
      model = buildEndermanModel(mat, eyesMat);
    } else if (type === 'slime') model = buildSlimeModel(mat);
    else model = buildDrownedModel(mat);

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
      netId,
      type, spec, mat, furMat, model,
      pos: new THREE.Vector3(x, y, z),
      targetPos: new THREE.Vector3(x, y, z),
      vel: new THREE.Vector3(),
      yaw: Math.random() * Math.PI * 2,
      targetYaw: 0,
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
      woolColor,
      isBaby: !!extra?.isBaby,
      babyAge: extra?.babyAge || 0,
      breedCd: extra?.breedCd || 0,
      loveTimer: 0,
      heartTick: 0,
      dead: false,
      deathTimer: 0,
      farTimer: 0,
      _lastNetX: x,
      _lastNetY: y,
      _lastNetZ: z,
      _lastNetYaw: 0,
    };
    if (mob.isBaby) {
      mob.model.root.scale.setScalar(0.5);
      if (mob.model.head) mob.model.head.scale.setScalar(1.65);
    }
    mob.targetYaw = mob.yaw;
    this.mobs.push(mob);
    if (forcedNetId === null && this.onSpawn) {
      try { this.onSpawn(mob); } catch {}
    }
    return mob;
  }

  findByNetId(netId) {
    for (const m of this.mobs) if (m.netId === netId) return m;
    return null;
  }

  // Hayvan besleme (Aşk Modu / Çiftleştirme & Bebek Büyütme — MC 1.21.1)
  feedMob(mob, itemId, hooks = {}) {
    if (!mob || mob.dead) return { fed: false };
    const foods = BREED_FOOD[mob.type];
    if (!foods || !foods.includes(itemId)) return { fed: false };
    if (mob.isBaby) {
      const rem = Math.max(0, BABY_MAX_AGE - (mob.babyAge || 0));
      mob.babyAge = (mob.babyAge || 0) + Math.max(120, rem * 0.25); // Her beslemede belirgin büyüme ilerlemesi
      if (hooks.onGrowthFx) hooks.onGrowthFx(mob.pos.x, mob.pos.y + 0.4, mob.pos.z);
      if (mob.babyAge >= BABY_MAX_AGE) {
        mob.isBaby = false;
        mob.model.root.scale.setScalar(1);
        if (mob.model.head) mob.model.head.scale.setScalar(1);
      }
      return { fed: true, mode: 'grow' };
    }
    if (mob.breedCd > 0 || mob.loveTimer > 0) return { fed: false };
    mob.loveTimer = 30;
    mob.heartTick = 0;
    if (hooks.onHeartFx) hooks.onHeartFx(mob.pos.x, mob.pos.y + (mob.spec.height || 1.2) * 0.75, mob.pos.z);
    return { fed: true, mode: 'love' };
  }

  killByNetId(netId) {
    const m = this.findByNetId(netId);
    if (!m || m.dead) return;
    m.dead = true;
    m.deathTimer = 0.45;
  }

  _applySheepColor(m, color) {
    if (!m || m.type !== 'sheep' || typeof color !== 'number') return;
    m.woolColor = color & 15;
    if (m.furMat) { m.furMat.color.setHex(WOOL_HEX[m.woolColor]); m.furMat.needsUpdate = true; }
  }

  exportMobs() {
    const out = [];
    for (const m of this.mobs) {
      if (m.dead) continue;
      out.push([
        m.netId,
        m.type,
        Math.round(m.pos.x * 100) / 100,
        Math.round(m.pos.y * 100) / 100,
        Math.round(m.pos.z * 100) / 100,
        Math.round(m.yaw * 100) / 100,
        Math.round(m.hp * 10) / 10,
        (m.angry ? 1 : 0) | (m.onFireTimer > 0 ? 2 : 0) | (m.sheared ? 4 : 0) | (((m.woolColor || 0) & 15) << 4),
      ]);
    }
    return out;
  }

  applyRemoteSnapshot(list) {
    if (!Array.isArray(list)) return;
    const seen = new Set();
    for (const row of list) {
      if (!Array.isArray(row) || row.length < 6) continue;
      const [netId, type, x, y, z, yaw, hp, flags = 0] = row;
      seen.add(netId);
      let m = this.findByNetId(netId);
      if (!m) {
        m = this.summon(type, x, y, z, netId, { woolColor: (flags >> 4) & 15 });
        if (!m) continue;
        m.yaw = yaw || 0;
        m.targetYaw = yaw || 0;
      } else {
        m.targetPos.set(x, y, z);
        m.targetYaw = yaw || 0;
        if (m.type === 'sheep') this._applySheepColor(m, (flags >> 4) & 15);
      }
      if (typeof hp === 'number') m.hp = hp;
      if ((flags & 1) && m.type === 'wolf' && !m.angry) {
        m.angry = true;
        m.mat.map = this._textures.wolfAngry;
        m.mat.needsUpdate = true;
      }
      if (m.model.fire) m.model.fire.visible = !!(flags & 2);
      if ((flags & 4) && m.type === 'sheep' && m.model.woolParts) {
        m.sheared = true;
        for (const wp of m.model.woolParts) wp.visible = false;
      }
    }
  }

  // Kompakt 12 Hz delta paketi: [[netId, x*10|0, y*10|0, z*10|0, yaw*100|0, flags], ...]
  applyRemoteDeltas(deltas) {
    if (!Array.isArray(deltas)) return;
    for (const row of deltas) {
      if (!Array.isArray(row) || row.length < 5) continue;
      const [netId, qx, qy, qz, qyaw, flags = 0] = row;
      const m = this.findByNetId(netId);
      if (!m || m.dead) continue;
      m.targetPos.set(qx / 10, qy / 10, qz / 10);
      m.targetYaw = qyaw / 100;
      if (flags & 8) m.hurtTimer = 0.28;
      if (m.model.fire) m.model.fire.visible = !!(flags & 2);
      if (m.type === 'sheep') {
        this._applySheepColor(m, (flags >> 4) & 15);
        const sh = !!(flags & 4);
        if (sh !== m.sheared) {
          m.sheared = sh;
          for (const wp of m.model.woolParts || []) wp.visible = !sh;
        }
      }
    }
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
      hooks.spawnDrop(28 + (mob.woolColor || 0), mob.pos.x - 0.5, mob.pos.y + 0.3, mob.pos.z - 0.5, 'block');
    }
    return true;
  }

  _isSolid(getBlock, bx, by, bz) {
    const id = getBlock(bx, by, bz);
    if (!id) return false;
    const b = BLOCKS[id];
    // Geçilebilir bitki/ot/fidan/ekin/meşale/ateş/tabela/merdiven/halı moblar için ASLA katı değildir!
    if (!b || b.sivi || b.desteksiz || b.passable || b.sign || b.ladder || b.carpet || id === 21 || id === 86) return false;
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
          // MC 1.21.1 Çit & Çit Kapısı 1.5 blok çarpışma kuralı
          const below = getBlock(bx, by - 1, bz);
          if (below && (BLOCKS[below]?.fence || BLOCKS[below]?.gate)) {
            const above = getBlock(bx, by, bz);
            if (!(above && BLOCKS[above]?.carpet) && (y - (by - 1)) < 1.5) return true;
          }
        }
      }
    }
    return false;
  }

  _hitsFenceOrGate(getBlock, x, y, z, r) {
    const minX = Math.floor(x - r - 0.08), maxX = Math.floor(x + r + 0.08);
    const minZ = Math.floor(z - r - 0.08), maxZ = Math.floor(z + r + 0.08);
    const baseY = Math.floor(y);
    for (let by = baseY - 1; by <= baseY + 1; by++) {
      for (let bz = minZ; bz <= maxZ; bz++) {
        for (let bx = minX; bx <= maxX; bx++) {
          const id = getBlock(bx, by, bz);
          if (id && (BLOCKS[id]?.fence || BLOCKS[id]?.gate)) {
            const above = getBlock(bx, by + 1, bz);
            if (!(above && BLOCKS[above]?.carpet)) return true;
          }
        }
      }
    }
    return false;
  }

  // Çağırma Yumurtası için güvenli doğma koordinatı (çit, kapı ve katı blokların içine gömülmez)
  findSafeSpawnPos(type, x, y, z, nx, ny, nz, getBlock) {
    const spec = MOB_SPECS[type] || MOB_SPECS.zombie;
    const r = (spec.radius || 0.35) + 0.04;
    const h = spec.height || 1.8;
    const ok = (px, py, pz) => !this._collides(getBlock, px, py, pz, r, h);
    if (ok(x, y, z)) return { x, y, z };
    // Tıklanan yüz normali yönünde hafifçe it
    if (ok(x + nx * 0.45, y + Math.max(0, ny * 0.25), z + nz * 0.45)) {
      return { x: x + nx * 0.45, y: y + Math.max(0, ny * 0.25), z: z + nz * 0.45 };
    }
    // 8 komşu güvenli ofset tara
    const offsets = [
      [0, 0.5, 0], [0, 1.0, 0],
      [0.65, 0, 0], [-0.65, 0, 0], [0, 0, 0.65], [0, 0, -0.65],
      [0.65, 0, 0.65], [-0.65, 0, -0.65], [0.65, 0, -0.65], [-0.65, 0, 0.65],
    ];
    for (const [ox, oy, oz] of offsets) {
      if (ok(x + ox, y + oy, z + oz)) return { x: x + ox, y: y + oy, z: z + oz };
    }
    return null;
  }

  // TNT & Creeper patlama hasarı + savrulma (tüm düşman moblar ve pasif hayvanlar)
  damageInRadius(ex, ey, ez, radius, hooks) {
    const r2 = radius * radius;
    for (let i = this.mobs.length - 1; i >= 0; i--) {
      const m = this.mobs[i];
      if (!m || m.dead) continue;
      const dx = m.pos.x - ex, dy = (m.pos.y + m.spec.height * 0.5) - ey, dz = m.pos.z - ez;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 >= r2) continue;
      const dist = Math.max(0.35, Math.sqrt(d2));
      const impact = Math.max(0, 1 - dist / radius);
      const dmg = Math.round(((impact * impact + impact) * 0.5) * 7 * radius + 1);
      if (dmg > 0) {
        this.hitMob(m, dmg, { x: dx / dist, z: dz / dist }, hooks, { ignoreIFrame: true, sprinting: impact > 0.45 });
        m.vel.y = Math.max(m.vel.y, 4.5 + impact * 5.0);
      }
    }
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

  // Host'ta spawn merkezi ve tüm oyunculara minimum mesafe yardımcıları (MC 1.21.1: 24 blok güvenli alan / 128 blok despawn)
  _allPlayers(hooks) {
    const centers = Array.isArray(hooks.playerCenters) ? hooks.playerCenters.filter((v) => v && typeof v.x === 'number') : [];
    return centers.length ? centers : [hooks.playerPos];
  }
  _spawnCenter(hooks) {
    const centers = this._allPlayers(hooks);
    if (centers.length > 1) return centers[Math.floor(Math.random() * centers.length)];
    return centers[0];
  }
  _minDistToPlayers(x, y, z, hooks) {
    const players = this._allPlayers(hooks);
    let best = Infinity;
    for (const p of players) {
      const d = Math.hypot(p.x - x, p.y - y, p.z - z);
      if (d < best) best = d;
    }
    return best;
  }

  _trySpawnHostilePack(hooks) {
    const playerCount = this._allPlayers(hooks).length;
    const hostileCap = Math.min(42, BASE_MAX_HOSTILE + Math.max(0, playerCount - 1) * 6);
    let hostileCount = 0;
    for (const m of this.mobs) if (m.spec.hostile) hostileCount++;
    if (hostileCount >= hostileCap) return;

    const { getBlock, isNearLight } = hooks;
    const playerPos = this._spawnCenter(hooks);
    const r = Math.random();
    const type = r < 0.28 ? 'zombie' : r < 0.50 ? 'skeleton' : r < 0.66 ? 'creeper' : r < 0.80 ? 'spider' : r < 0.88 ? 'slime' : r < 0.94 ? 'drowned' : 'enderman';
    const packSize = Math.min(hostileCap - hostileCount, 1 + Math.floor(Math.random() * 2));

    const isAirOrPassable = (id) => id === 0 || !!BLOCKS[id]?.passable;
    for (let attempt = 0; attempt < 5 && hostileCount < hostileCap; attempt++) {
      const angle = Math.random() * Math.PI * 2;
      const dist = MIN_SPAWN_DIST + Math.random() * (MAX_SPAWN_DIST - MIN_SPAWN_DIST);
      const centerX = Math.floor(playerPos.x + Math.cos(angle) * dist);
      const centerZ = Math.floor(playerPos.z + Math.sin(angle) * dist);
      let spawnedAny = false;
      for (let p = 0; p < packSize; p++) {
        const sx = centerX + Math.floor((Math.random() - 0.5) * 6);
        const sz = centerZ + Math.floor((Math.random() - 0.5) * 6);
        const baseY = Math.floor(playerPos.y);
        let sy = null;
        for (let y = baseY + 26; y >= baseY - 26; y--) {
          if (this._isValidSpawnFloor(getBlock(sx, y - 1, sz)) && isAirOrPassable(getBlock(sx, y, sz)) && isAirOrPassable(getBlock(sx, y + 1, sz))) {
            sy = y; break;
          }
        }
        if (sy === null) continue;
        if (this._minDistToPlayers(sx + 0.5, sy, sz + 0.5, hooks) < MIN_SPAWN_DIST) continue;
        if (isNearLight && isNearLight(sx, sy, sz)) continue;
        this.summon(type, sx + 0.5, sy, sz + 0.5);
        hostileCount++;
        spawnedAny = true;
      }
      if (spawnedAny) break;
    }
  }

  _trySpawnPassivePack(hooks, countOverride = null) {
    const playerCount = this._allPlayers(hooks).length;
    const passiveCap = Math.min(30, BASE_MAX_PASSIVE + Math.max(0, playerCount - 1) * 4);
    let passiveCount = 0;
    for (const m of this.mobs) if (!m.spec.hostile) passiveCount++;
    if (passiveCount >= passiveCap) return;

    const { getBlock } = hooks;
    const playerPos = this._spawnCenter(hooks);
    const type = PASSIVE_TYPES[Math.floor(Math.random() * PASSIVE_TYPES.length)];
    const packSize = countOverride || Math.min(passiveCap - passiveCount, 1 + Math.floor(Math.random() * 2));
    const isAirOrPassable = (id) => id === 0 || !!BLOCKS[id]?.passable;
    for (let attempt = 0; attempt < 4 && passiveCount < passiveCap; attempt++) {
      const angle = Math.random() * Math.PI * 2;
      const dist = MIN_SPAWN_DIST + Math.random() * 52;
      const cx = Math.floor(playerPos.x + Math.cos(angle) * dist);
      const cz = Math.floor(playerPos.z + Math.sin(angle) * dist);
      let spawnedAny = false;
      for (let p = 0; p < packSize; p++) {
        const sx = cx + Math.floor((Math.random() - 0.5) * 6);
        const sz = cz + Math.floor((Math.random() - 0.5) * 6);
        const baseY = Math.floor(playerPos.y);
        let sy = null;
        for (let y = baseY + 36; y >= baseY - 36; y--) {
          if (this._isValidSpawnFloor(getBlock(sx, y - 1, sz), true) && isAirOrPassable(getBlock(sx, y, sz)) && isAirOrPassable(getBlock(sx, y + 1, sz))) {
            sy = y; break;
          }
        }
        if (sy === null) continue;
        if (this._minDistToPlayers(sx + 0.5, sy, sz + 0.5, hooks) < MIN_SPAWN_DIST) continue;
        this.summon(type, sx + 0.5, sy, sz + 0.5);
        passiveCount++;
        spawnedAny = true;
      }
      if (spawnedAny) break;
    }
  }

  spawnInitialWildlife(hooks) {
    if (this.remoteDriven) return; // İstemci modunda yerel doğal spawn yok: moblar yalnız Host'ta doğar
    for (let i = 0; i < 4; i++) this._trySpawnPassivePack(hooks, 1);
  }

  _shootArrow(mob, targetPos, targetMob = null) {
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
    this.arrows.push({ mesh: grp, pos: start, vel: diff.multiplyScalar(22), life: 6.0, fromGolem: false, dmg: 3, targetMob });
    playBowShoot();
  }

  _shootSnowball(mob, targetMob) {
    const start = mob.pos.clone();
    start.y += 1.35;
    const to = targetMob.pos.clone();
    to.y += targetMob.spec.height * 0.6;
    const diff = to.sub(start);
    const horiz = Math.hypot(diff.x, diff.z);
    diff.y += horiz * 0.1;
    diff.normalize();

    const ball = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 0.18), new THREE.MeshLambertMaterial({ color: 0xf4f9ff }));
    ball.position.copy(start);
    this.scene.add(ball);
    this.arrows.push({ mesh: ball, pos: start, vel: diff.multiplyScalar(18), life: 4.0, fromGolem: true, dmg: 2, targetMob });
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

    // MC 1.21.1 Kurt / Köpek Sinirlenme & Sürü Saldırısı (16 blok yarıçapındaki tüm kurtlar!)
    if (mob.type === 'wolf' && !opts.fromFire && mob.hp > 0) {
      const angerWolf = (w) => {
        w.angry = true;
        w.aggro = true;
        w.mat.map = this._textures.wolfAngry;
        w.mat.needsUpdate = true;
      };
      angerWolf(mob);
      for (const other of this.mobs) {
        if (other !== mob && !other.dead && other.type === 'wolf' && other.pos.distanceTo(mob.pos) <= 16) {
          angerWolf(other);
        }
      }
    }
    // Enderman hasar alınca kısa mesafe ışınlanır (MC 1.21.1)
    if (mob.type === 'enderman' && mob.hp > 0 && Math.random() < 0.65) {
      const ang = Math.random() * Math.PI * 2;
      const d = 4 + Math.random() * 6;
      mob.pos.x += Math.cos(ang) * d;
      mob.pos.z += Math.sin(ang) * d;
      mob.pos.y += 0.5;
    }

    // Pasif hayvan hasar alınca 4.5–6 saniye panikleyip kaçar (sinirli kurtlar ve golemler hariç!)
    if (!mob.spec.hostile && !mob.spec.golem && !mob.angry && mob.hp > 0) {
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
        // Yünlü koyun ölünce kendi renginde 1 Yün de düşürür (MC 1.21.1)
        if (mob.type === 'sheep' && !mob.sheared) {
          hooks.spawnDrop(28 + (mob.woolColor || 0), mob.pos.x - 0.5, mob.pos.y + 0.1, mob.pos.z - 0.5, 'block');
        }
      }
      if (hooks?.onMobKill) {
        try { hooks.onMobKill(mob); } catch {}
      }
      if (this.onDie) {
        try { this.onDie(mob); } catch {}
      }
    }
    return true;
  }

  update(dt, hooks) {
    if (!dt || dt <= 0) return;
    // Çok oyunculu Client modu: yerel yapay zekâ kapalı, Host'tan gelen mobları yumuşak enterpolasyonla sür!
    if (this.remoteDriven) {
      const k = Math.min(1, dt * 12);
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
        const prevX = m.pos.x, prevZ = m.pos.z;
        m.pos.lerp(m.targetPos, k);
        m.yaw = lerpAngle(m.yaw, m.targetYaw, dt * 12);
        m.model.root.position.copy(m.pos);
        m.model.root.rotation.y = m.yaw;
        if (m.hurtTimer > 0) {
          m.hurtTimer -= dt;
          m.mat.color.setHex(0xff6666);
        } else {
          m.mat.color.setHex(0xffffff);
        }
        const spd = Math.hypot(m.pos.x - prevX, m.pos.z - prevZ) / Math.max(0.001, dt);
        if (spd > 0.15) {
          m.walkPhase += dt * Math.min(14, spd * 3.0);
          const sw = Math.sin(m.walkPhase) * 0.55;
          for (let li = 0; li < m.model.limbs.length; li++) {
            m.model.limbs[li].rotation.x = (li % 2 === 0 ? sw : -sw);
          }
        } else {
          for (const limb of m.model.limbs) limb.rotation.x *= Math.max(0, 1 - dt * 10);
        }
        if (m.model.wings) {
          const flap = Math.sin(performance.now() * 0.055) * 0.8 + 0.4;
          m.model.wings[0].rotation.z = flap;
          m.model.wings[1].rotation.z = -flap;
        }
        if (m.model.tail) {
          m.model.tail.rotation.z = Math.sin(performance.now() * 0.005 + m.walkPhase) * 0.14;
        }
      }
      return;
    }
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

      // Despawn kontrolü (MC 1.21.1: TÜM oyunculardan uzaklık esas alınır — 128 blok kesin despawn!)
      const minPlayerDist = this._minDistToPlayers(m.pos.x, m.pos.y, m.pos.z, hooks);
      if (minPlayerDist > SOFT_DESPAWN_DIST && m.spec.hostile) m.farTimer += dt;
      else m.farTimer = 0;
      const softDespawn = m.spec.hostile && m.farTimer > 30 && Math.random() < dt * 0.08;
      if ((m.spec.hostile && minPlayerDist > DESPAWN_DIST) || m.pos.y < -80 || softDespawn) {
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
      if (m.spec.flyer) {
        // Arı uçuş AI: yerden 1-2.5 blok yüksekte yumuşak süzülür
        const groundY = Math.floor(m.pos.y);
        const under = getBlock(Math.floor(m.pos.x), groundY - 2, Math.floor(m.pos.z));
        const hover = under ? 1.8 : -0.6;
        m.vel.y = hover + Math.sin(performance.now() * 0.006 + m.walkPhase) * 0.9;
      } else if (inWat) {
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

      // 1) GOLEM AI (Demir Golem & Kar Golemi): Görüş alanındaki en yakın düşman moba saldırır!
      let golemTarget = null;
      if (m.spec.golem) {
        let bestGD = 16;
        for (const o of this.mobs) {
          if (o === m || o.dead || !o.spec.hostile) continue;
          const gd = m.pos.distanceTo(o.pos);
          if (gd < bestGD) { bestGD = gd; golemTarget = o; }
        }
      }
      // 2) Düşman mobların Golemleri hedeflemesi (Çift Yönlü Golem <-> Düşman Mob Savaşı!)
      let hostileMobTarget = null;
      if (m.spec.hostile) {
        let bestHD = 16;
        for (const o of this.mobs) {
          if (o === m || o.dead || !o.spec.golem) continue;
          const hd = m.pos.distanceTo(o.pos);
          if (hd < bestHD) { bestHD = hd; hostileMobTarget = o; }
        }
      }

      const canTargetPlayer = (m.spec.hostile || m.angry) && gamemode === 'survival' && !playerDead && dist < 30 &&
        (m.type !== 'spider' || isNight || m.aggro) &&
        (m.type !== 'enderman' || m.aggro || dist < 10);
      const canTarget = !m.spec.golem && (canTargetPlayer || !!hostileMobTarget);

      let moveX = 0, moveZ = 0;
      if (golemTarget) {
        const gdx = golemTarget.pos.x - m.pos.x, gdz = golemTarget.pos.z - m.pos.z;
        const gdist = Math.hypot(gdx, gdz) || 0.001;
        m.yaw = lerpAngle(m.yaw, Math.atan2(gdx, gdz), dt * 10);
        m.targetHeadYaw = 0;
        m.attackCd -= dt;
        if (m.type === 'snow_golem') {
          if (gdist > 9) { moveX = (gdx / gdist) * m.spec.speed; moveZ = (gdz / gdist) * m.spec.speed; }
          if (gdist < m.spec.range && m.attackCd <= 0) {
            m.attackCd = m.spec.cd;
            this._shootSnowball(m, golemTarget);
          }
        } else {
          moveX = (gdx / gdist) * m.spec.speed;
          moveZ = (gdz / gdist) * m.spec.speed;
          if (gdist < m.spec.range && m.attackCd <= 0) {
            m.attackCd = m.spec.cd;
            m.golemSwingT = 0.35;
            this.hitMob(golemTarget, m.spec.dmg, { x: gdx, z: gdz }, hooks, { ignoreIFrame: false });
            golemTarget.vel.y = 8.5; // MC Demir Golem ikonik havaya fırlatma!
            golemTarget.onGround = false;
          }
        }
      } else if (canTarget) {
        // Hedef: yakın Golem varsa ve oyuncudan yakınsa Golem'e, değilse oyuncuya saldır!
        const tgtGolem = hostileMobTarget && (!canTargetPlayer || m.pos.distanceTo(hostileMobTarget.pos) < dist);
        const tdx = tgtGolem ? (hostileMobTarget.pos.x - m.pos.x) : dx;
        const tdz = tgtGolem ? (hostileMobTarget.pos.z - m.pos.z) : dz;
        const tdist = Math.hypot(tdx, tdz) || 0.001;
        const targetYaw = Math.atan2(tdx, tdz);
        m.yaw = lerpAngle(m.yaw, targetYaw, dt * 10);
        m.targetHeadYaw = 0;

        if (m.angry && m.type === 'wolf') {
          // Sinirli Kurt: hızlı takip + MC atılma (lunge) saldırısı!
          const wSpd = m.spec.speed * 1.45;
          moveX = (tdx / tdist) * wSpd;
          moveZ = (tdz / tdist) * wSpd;
          m.attackCd -= dt;
          if (tdist < 4.2 && tdist > 1.6 && m.onGround) {
            m.vel.y = 5.2; m.vel.x = (tdx / tdist) * 6.8; m.vel.z = (tdz / tdist) * 6.8; m.onGround = false;
          }
          if (tdist < m.spec.range && m.attackCd <= 0) {
            m.attackCd = m.spec.cd;
            if (damagePlayer) damagePlayer(m.spec.dmg * hardMul, 'Sinirli Kurt', { sourcePos: m.pos });
          }
        } else if (m.type === 'creeper') {
          if (tdist < 3.2 || m.forcedFuse) {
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
            if (tdist > 6.0 && m.fuseTimer >= 0 && !m.forcedFuse) { m.fuseTimer = -1; m.model.root.scale.set(1, 1, 1); }
            moveX = (tdx / tdist) * m.spec.speed;
            moveZ = (tdz / tdist) * m.spec.speed;
          }
        } else if (m.type === 'skeleton') {
          m._aiming = tdist < 18;
          if (tdist > 11) { moveX = (tdx / tdist) * m.spec.speed; moveZ = (tdz / tdist) * m.spec.speed; }
          else if (tdist < 5.5) { moveX = -(tdx / tdist) * m.spec.speed * 0.7; moveZ = -(tdz / tdist) * m.spec.speed * 0.7; }
          else { moveX = -(tdz / tdist) * m.spec.speed * 0.45; moveZ = (tdx / tdist) * m.spec.speed * 0.45; }
          m.attackCd -= dt;
          if (m.attackCd <= 0 && tdist < 18) {
            m.attackCd = m.spec.cd;
            if (!tgtGolem && hooks.onSkeletonArrow) {
              const ox = m.pos.x, oy = m.pos.y + 1.52, oz = m.pos.z;
              const tx = playerPos.x, ty = playerPos.y + 1.05, tz = playerPos.z;
              const adx = tx - ox, ady = ty - oy, adz = tz - oz;
              const hd = Math.hypot(adx, adz) || 1;
              const spd = 22;
              const vx = (adx / hd) * spd + (Math.random() - 0.5) * 1.1;
              const vz = (adz / hd) * spd + (Math.random() - 0.5) * 1.1;
              const vy = (ady / hd) * spd + hd * 0.34;
              hooks.onSkeletonArrow({ x: ox, y: oy, z: oz }, { x: vx, y: vy, z: vz }, 3 * hardMul);
            } else {
              this._shootArrow(m, tgtGolem ? hostileMobTarget.pos : playerPos, tgtGolem ? hostileMobTarget : null);
            }
          }
        } else {
          const swimSpd = (m.spec.swimmer && inWat) ? m.spec.speed * 1.45 : m.spec.speed;
          moveX = (tdx / tdist) * swimSpd;
          moveZ = (tdz / tdist) * swimSpd;
          m.attackCd -= dt;
          if (m.type === 'spider' && tdist < 4.0 && tdist > 1.8 && m.onGround) {
            m.vel.y = 6.2; m.vel.x = (tdx / tdist) * 6.0; m.vel.z = (tdz / tdist) * 6.0; m.onGround = false;
          }
          if (tdist < m.spec.range && m.attackCd <= 0) {
            m.attackCd = m.spec.cd;
            if (tgtGolem) this.hitMob(hostileMobTarget, m.spec.dmg, { x: tdx, z: tdz }, hooks);
            else if (damagePlayer) damagePlayer(m.spec.dmg * hardMul, m.type, { sourcePos: m.pos });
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
        // Bebek büyümesi & çiftleştirme bekleme süresi
        if (m.breedCd > 0) m.breedCd = Math.max(0, m.breedCd - dt);
        if (m.isBaby) {
          m.babyAge = (m.babyAge || 0) + dt;
          if (m.babyAge >= BABY_MAX_AGE) {
            m.isBaby = false;
            m.model.root.scale.setScalar(1);
            if (m.model.head) m.model.head.scale.setScalar(1);
          }
        }
        let handledBreedOrTempt = false;
        // 1) Aşk Modu: aynı türden eş ara ve bebek doğur (MC 1.21.1)
        if (m.loveTimer > 0) {
          m.loveTimer = Math.max(0, m.loveTimer - dt);
          m.heartTick = (m.heartTick || 0) + dt;
          if (m.heartTick >= 0.85) {
            m.heartTick = 0;
            if (hooks.onHeartFx) hooks.onHeartFx(m.pos.x, m.pos.y + (m.spec.height || 1.2) * 0.75, m.pos.z);
          }
          let mate = null, bestMD = 8.5;
          for (const o of this.mobs) {
            if (o === m || o.dead || o.type !== m.type || o.isBaby || o.loveTimer <= 0) continue;
            const d = Math.hypot(o.pos.x - m.pos.x, o.pos.z - m.pos.z);
            if (d < bestMD) { bestMD = d; mate = o; }
          }
          if (mate) {
            handledBreedOrTempt = true;
            const mdx = mate.pos.x - m.pos.x, mdz = mate.pos.z - m.pos.z;
            m.yaw = lerpAngle(m.yaw, Math.atan2(mdx, mdz), dt * 8);
            if (bestMD < 1.65) {
              const bx = (m.pos.x + mate.pos.x) * 0.5;
              const by = Math.max(m.pos.y, mate.pos.y);
              const bz = (m.pos.z + mate.pos.z) * 0.5;
              this.summon(m.type, bx, by, bz, null, { isBaby: true, woolColor: Math.random() < 0.5 ? m.woolColor : mate.woolColor });
              m.loveTimer = 0; mate.loveTimer = 0;
              m.breedCd = 300; mate.breedCd = 300;
              if (hooks.onHeartFx) hooks.onHeartFx(bx, by + 0.8, bz);
              if (hooks.onBreedXp) hooks.onBreedXp(bx, by + 0.5, bz, 1 + Math.floor(Math.random() * 7));
            } else {
              const spd = m.spec.speed * 0.9;
              moveX = Math.sin(m.yaw) * spd;
              moveZ = Math.cos(m.yaw) * spd;
            }
          }
        }
        // 2) Tempt AI: elde sevdiği yem varsa 10 blok içindeki hayvan oyuncuyu seri şekilde takip eder!
        const foods = BREED_FOOD[m.type];
        if (!handledBreedOrTempt && foods && hooks.heldItemId && foods.includes(hooks.heldItemId) && dist < 10.5) {
          handledBreedOrTempt = true;
          const desiredYaw = Math.atan2(dx, dz);
          m.yaw = lerpAngle(m.yaw, desiredYaw, dt * 8);
          m.targetHeadYaw = 0;
          if (dist > 2.0) {
            const spd = m.spec.speed * 1.18;
            moveX = Math.sin(m.yaw) * spd;
            moveZ = Math.cos(m.yaw) * spd;
          }
        }
        // 3) Standart MC 1.21.1 Wander AI (idle <-> hedefe yürüme)
        if (!handledBreedOrTempt) {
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
      if (m.spec.flyer) {
        // Arı uçuş AI: yerden 1-2.5 blok yüksekte yumuşak süzülür
        const groundY = Math.floor(m.pos.y);
        const under = getBlock(Math.floor(m.pos.x), groundY - 2, Math.floor(m.pos.z));
        const hover = under ? 1.8 : -0.6;
        m.vel.y = hover + Math.sin(performance.now() * 0.006 + m.walkPhase) * 0.9;
      } else if (inWat) {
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
      let hitFence = false;
      const nx = m.pos.x + m.vel.x * dt;
      if (!this._collides(getBlock, nx, m.pos.y, m.pos.z, m.spec.radius, m.spec.height)) m.pos.x = nx;
      else {
        hitWall = true;
        if (this._hitsFenceOrGate(getBlock, nx, m.pos.y, m.pos.z, m.spec.radius)) hitFence = true;
        m.vel.x = 0;
      }

      const nz = m.pos.z + m.vel.z * dt;
      if (!this._collides(getBlock, m.pos.x, m.pos.y, nz, m.spec.radius, m.spec.height)) m.pos.z = nz;
      else {
        hitWall = true;
        if (this._hitsFenceOrGate(getBlock, m.pos.x, m.pos.y, nz, m.spec.radius)) hitFence = true;
        m.vel.z = 0;
      }

      if (hitWall) {
        if (hitFence) {
          // Çitli alanda zıplama döngüsünü bitir: sakinçe yön değiştir, asla çite yapışıp zıplama!
          m.wanderTarget = null;
          m.aiState = 'idle';
          m.aiTimer = 1.4 + Math.random() * 1.8;
          m.yaw += (Math.random() < 0.5 ? 1 : -1) * (1.7 + Math.random() * 1.1);
        } else if (m.type === 'spider') {
          m.vel.y = 4.2;
        } else if (m.onGround || inWat) {
          m.vel.y = inWat ? 5.2 : 8.4;
          m.onGround = false;
        }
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

      // Model & animasyonlar + MC 1.21.1 Doğal Kafa Bakma (Look-At AI: YXZ sırası, roll=0, ±50° yaw, ±35° pitch)
      m.model.root.position.copy(m.pos);
      m.model.root.rotation.y = m.yaw;
      if (m.model.head) {
        m.model.head.rotation.order = 'YXZ';
        let targetPitch = 0;
        let targetYaw = m.targetHeadYaw || 0;
        if (!m.spec.hostile && !m.angry && !playerDead && dist < 7.5) {
          m.lookCd = (m.lookCd || 0) - dt;
          if ((m.lookTimer || 0) > 0) {
            m.lookTimer -= dt;
            const toPlYaw = Math.atan2(dx, dz);
            let relY = toPlYaw - m.yaw;
            while (relY > Math.PI) relY -= Math.PI * 2;
            while (relY < -Math.PI) relY += Math.PI * 2;
            // Oyuncu arkadaysa kafa ters dönmesin: yalnızca ±78° görüş konisi içindeyken bak, açıyı ±50° (±0.87 rad) ile sınırla!
            if (Math.abs(relY) <= 1.35) {
              targetYaw = Math.max(-0.87, Math.min(0.87, relY));
              const mobEyeY = m.pos.y + m.spec.height * 0.72;
              const plEyeY = playerPos.y + 1.62;
              const rawPitch = Math.atan2(plEyeY - mobEyeY, Math.max(0.8, Math.hypot(dx, dz)));
              // Dikey bakış en fazla ±35° (±0.61 rad) — asla aşırı geriye/alta kırılmaz
              targetPitch = -Math.max(-0.55, Math.min(0.61, rawPitch));
            } else {
              targetYaw = 0;
              targetPitch = 0;
            }
          } else if (m.lookCd <= 0) {
            m.lookTimer = 2.6 + Math.random() * 2.0;
            m.lookCd = 5.5 + Math.random() * 4.5;
          } else {
            targetYaw = 0;
            targetPitch = 0;
          }
        } else {
          targetYaw = Math.max(-0.87, Math.min(0.87, targetYaw));
          targetPitch = 0;
        }
        m.headYaw = (m.headYaw || 0) + (targetYaw - (m.headYaw || 0)) * Math.min(1, dt * 5.5);
        m.headPitch = (m.headPitch || 0) + (targetPitch - (m.headPitch || 0)) * Math.min(1, dt * 5.5);
        m.model.head.rotation.y = m.headYaw;
        m.model.head.rotation.x = m.headPitch;
        m.model.head.rotation.z = 0;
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
        const flap = (m.spec.flyer || !m.onGround) ? Math.sin(performance.now() * (m.spec.flyer ? 0.055 : 0.03)) * 0.8 + 0.4 : 0;
        m.model.wings[0].rotation.z = flap;
        m.model.wings[1].rotation.z = -flap;
      }
      if (m.golemSwingT > 0 && m.model.arms) {
        m.golemSwingT = Math.max(0, m.golemSwingT - dt);
        const sw = Math.sin((m.golemSwingT / 0.35) * Math.PI) * -2.1;
        m.model.arms[0].rotation.x = sw;
        m.model.arms[1].rotation.x = sw;
      }
      // İskelet MC 1.21.1 kol & yay animasyonu: boşta kollar aşağıda, nişan alınca iki kol öne kalkıp yayı gerer!
      if (m.type === 'skeleton' && m.model.arms) {
        const aiming = !!m._aiming;
        m._aiming = false;
        const tL = aiming ? -1.42 : (spd > 0.15 ? -Math.sin(m.walkPhase) * 0.35 : 0);
        const tR = aiming ? -1.48 : (spd > 0.15 ? Math.sin(m.walkPhase) * 0.35 : 0);
        m.model.arms[0].rotation.x += (tL - m.model.arms[0].rotation.x) * Math.min(1, dt * 10);
        m.model.arms[1].rotation.x += (tR - m.model.arms[1].rotation.x) * Math.min(1, dt * 10);
        if (m.model.bowIdle && m.model.bowPull) {
          m.model.bowIdle.visible = !aiming;
          m.model.bowPull.visible = aiming;
        }
      }
      // At kuyruk sallanması
      if (m.model.tail) {
        m.model.tail.rotation.z = Math.sin(performance.now() * 0.005 + m.walkPhase) * (spd > 0.2 ? 0.25 : 0.08);
      }
      // Slime zıplama ezilme/esneme (squash & stretch) animasyonu
      if (m.type === 'slime' && m.model.body) {
        const base = 1.55;
        const targetSy = !m.onGround ? (m.vel.y > 0 ? 1.18 : 1.06) : (spd > 0.2 ? 0.88 : 1.0);
        const targetSxz = 1 / Math.sqrt(targetSy);
        const curSy = m.model.body.scale.y / base;
        const nextSy = curSy + (targetSy - curSy) * Math.min(1, dt * 12);
        const nextSxz = 1 / Math.sqrt(nextSy);
        m.model.body.scale.set(base * nextSxz, base * nextSy, base * nextSxz);
        if (m.model.outerMat) m.model.outerMat.color.copy(m.mat.color);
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

      // Kar Golemi kartopları düşman moblara, İskelet okları golem veya oyuncuya çarpar
      let hitSomething = false;
      if (a.fromGolem) {
        for (const tm of this.mobs) {
          if (tm.dead || !tm.spec.hostile) continue;
          const dx = a.pos.x - tm.pos.x, dz = a.pos.z - tm.pos.z;
          const r = tm.spec.radius + 0.25;
          if (dx * dx + dz * dz < r * r && a.pos.y >= tm.pos.y && a.pos.y <= tm.pos.y + tm.spec.height) {
            this.hitMob(tm, a.dmg || 2, { x: a.vel.x, z: a.vel.z }, hooks);
            hitSomething = true;
            break;
          }
        }
      } else {
        for (const tm of this.mobs) {
          if (tm.dead || !tm.spec.golem) continue;
          const dx = a.pos.x - tm.pos.x, dz = a.pos.z - tm.pos.z;
          const r = tm.spec.radius + 0.25;
          if (dx * dx + dz * dz < r * r && a.pos.y >= tm.pos.y && a.pos.y <= tm.pos.y + tm.spec.height) {
            this.hitMob(tm, a.dmg || 3, { x: a.vel.x, z: a.vel.z }, hooks);
            hitSomething = true;
            break;
          }
        }
      }
      if (hitSomething) {
        this.scene.remove(a.mesh);
        this.arrows.splice(i, 1);
        continue;
      }

      if (!a.fromGolem && gamemode === 'survival' && !playerDead) {
        const dx = a.pos.x - playerPos.x, dz = a.pos.z - playerPos.z;
        if (dx * dx + dz * dz < 0.45 * 0.45 && a.pos.y >= playerPos.y && a.pos.y <= playerPos.y + 1.8) {
          if (damagePlayer) damagePlayer(3 * hardMul, 'skeleton', { sourcePos: a.pos, isProjectile: true });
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
