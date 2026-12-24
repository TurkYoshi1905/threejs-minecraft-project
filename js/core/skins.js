import * as THREE from 'three';
import { getCachedTexture } from './textureCache.js';
import { BLOCKS, faceTextureName } from '../world/blocks.js';
import { ITEMS } from '../world/items.js';
import { createExtrudedItemMesh, createLanternMesh, createTorchItemMesh, createShieldMesh } from './itemMeshCache.js';

const KEY_PRESET = 'mc_skin_preset_v1'; // 'steve' | 'alex' | 'custom'
const KEY_CUSTOM = 'mc_skin_custom_v1'; // data:image/png;base64,...
const KEY_SLIM = 'mc_skin_slim_v1';     // '1' | '0' (Klasik 4px vs İnce 3px Alex kolu)
const KEY_SKIN_ID = 'mc_skin_id_v1';    // mağazada "Kullanılıyor ✓" rozeti için aktif skin id
const KEY_CAPE_ID = 'mc_cape_id_v1';    // '' | preset id | 'custom'
const KEY_CAPE_DATA = 'mc_cape_data_v1'; // data:image/png;base64,...

// Gerçek MC 1.21.1 Oyuncu Model Ölçeği: 32 piksel (12 bacak + 12 gövde + 8 kafa) = TAM 1.80 blok!
export const PLAYER_PIXEL_SCALE = 1.8 / 32; // 0.05625 blok/piksel

// Yerel, %100 offline + CORS-sorunsuz yüksek kaliteli 64x32 Minecraft Pelerin kataloğu
export const CAPE_CATALOG = [
  { id: 'migrator', name: 'Göçmen Pelerini', cat: 'Efsanevi', bg: '#b81d24', border: '#e5b82e', emblem: 'migrator' },
  { id: 'creeper_2011', name: 'MineCon 2011 Creeper', cat: 'Klasik', bg: '#a81c1c', border: '#242424', emblem: 'creeper' },
  { id: 'pickaxe_2012', name: 'MineCon 2012 Altın Kazma', cat: 'Klasik', bg: '#1e4ea8', border: '#143370', emblem: 'pickaxe' },
  { id: 'piston_2013', name: 'MineCon 2013 Kızıltaş', cat: 'Klasik', bg: '#1e7a34', border: '#124a1f', emblem: 'piston' },
  { id: 'enderman_2016', name: 'Enderman Pelerini', cat: 'Mob', bg: '#18141e', border: '#8c2be2', emblem: 'enderman' },
  { id: 'cherry', name: 'Kiraz Çiçeği Pelerini', cat: 'Estetik', bg: '#f2a7c3', border: '#d9729a', emblem: 'cherry' },
  { id: 'pan', name: '15. Yıl Creeper (Pan)', cat: 'Efsanevi', bg: '#3c9a3c', border: '#1f5e1f', emblem: 'pan' },
  { id: 'founder', name: 'Kurucu Pelerini', cat: 'PvP', bg: '#c98a18', border: '#5c3b07', emblem: 'founder' },
  { id: 'netherite', name: 'Netherite Savaşçı', cat: 'PvP', bg: '#3b3438', border: '#d95b26', emblem: 'netherite' },
  { id: 'amethyst', name: 'Ametist Kristali', cat: 'Estetik', bg: '#5a2d8c', border: '#b37cf0', emblem: 'amethyst' },
];

const capeDataUrlCache = new Map();

export function generateCapeDataUrl(capeId) {
  if (!capeId) return '';
  if (capeId.startsWith('data:image/') || capeId.startsWith('http')) return capeId;
  if (capeDataUrlCache.has(capeId)) return capeDataUrlCache.get(capeId);
  const def = CAPE_CATALOG.find((c) => c.id === capeId) || CAPE_CATALOG[0];
  const c = document.createElement('canvas');
  c.width = 64; c.height = 32;
  const ctx = c.getContext('2d');
  ctx.imageSmoothingEnabled = false;

  // MC 64x32 pelerin düzeni: ön yüz (1,1,10,16), arka yüz (12,1,10,16), kenarlar (0,1,1,16), (11,1,1,16), üst (1,0,10,1), alt (11,0,10,1)
  const paintFace = (ox, oy) => {
    ctx.fillStyle = def.bg;
    ctx.fillRect(ox, oy, 10, 16);
    // Doku derinliği (hafif piksel gürültüsü)
    ctx.fillStyle = 'rgba(0,0,0,0.12)';
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 10; x++) {
        if (((x * 7 + y * 13) % 5) === 0) ctx.fillRect(ox + x, oy + y, 1, 1);
      }
    }
    // Kenarlık
    ctx.fillStyle = def.border;
    ctx.fillRect(ox, oy, 10, 1);
    ctx.fillRect(ox, oy + 15, 10, 1);
    ctx.fillRect(ox, oy, 1, 16);
    ctx.fillRect(ox + 9, oy, 1, 16);

    // Amblem
    if (def.emblem === 'migrator') {
      ctx.fillStyle = '#f5d245';
      ctx.fillRect(ox + 2, oy + 3, 6, 2);
      ctx.fillRect(ox + 2, oy + 11, 6, 2);
      ctx.fillRect(ox + 4, oy + 5, 2, 6);
    } else if (def.emblem === 'creeper' || def.emblem === 'pan') {
      ctx.fillStyle = '#111111';
      ctx.fillRect(ox + 2, oy + 4, 2, 2);
      ctx.fillRect(ox + 6, oy + 4, 2, 2);
      ctx.fillRect(ox + 4, oy + 6, 2, 3);
      ctx.fillRect(ox + 3, oy + 8, 1, 3);
      ctx.fillRect(ox + 6, oy + 8, 1, 3);
    } else if (def.emblem === 'pickaxe') {
      ctx.fillStyle = '#ffd93b';
      ctx.fillRect(ox + 2, oy + 3, 6, 2);
      ctx.fillRect(ox + 2, oy + 5, 1, 1);
      ctx.fillRect(ox + 7, oy + 5, 1, 1);
      ctx.fillStyle = '#7a4b21';
      ctx.fillRect(ox + 4, oy + 5, 2, 8);
    } else if (def.emblem === 'enderman') {
      ctx.fillStyle = '#d86bff';
      ctx.fillRect(ox + 2, oy + 6, 2, 1);
      ctx.fillRect(ox + 6, oy + 6, 2, 1);
      ctx.fillStyle = '#f5d0ff';
      ctx.fillRect(ox + 3, oy + 6, 1, 1);
      ctx.fillRect(ox + 6, oy + 6, 1, 1);
    } else if (def.emblem === 'cherry') {
      ctx.fillStyle = '#fff0f6';
      ctx.fillRect(ox + 4, oy + 4, 2, 2);
      ctx.fillRect(ox + 2, oy + 6, 2, 2);
      ctx.fillRect(ox + 6, oy + 6, 2, 2);
      ctx.fillRect(ox + 4, oy + 8, 2, 2);
      ctx.fillStyle = '#ff6699';
      ctx.fillRect(ox + 4, oy + 6, 2, 2);
    } else if (def.emblem === 'netherite') {
      ctx.fillStyle = '#ff7b29';
      ctx.fillRect(ox + 4, oy + 3, 2, 10);
      ctx.fillRect(ox + 2, oy + 5, 6, 2);
    } else if (def.emblem === 'amethyst') {
      ctx.fillStyle = '#e2b8ff';
      ctx.fillRect(ox + 4, oy + 3, 2, 2);
      ctx.fillRect(ox + 3, oy + 5, 4, 6);
      ctx.fillRect(ox + 4, oy + 11, 2, 2);
    } else {
      ctx.fillStyle = '#ffe270';
      ctx.fillRect(ox + 3, oy + 5, 4, 6);
      ctx.fillStyle = def.bg;
      ctx.fillRect(ox + 4, oy + 6, 2, 4);
    }
  };

  ctx.fillStyle = def.border;
  ctx.fillRect(0, 0, 22, 17);
  paintFace(1, 1);
  paintFace(12, 1);

  const url = c.toDataURL('image/png');
  capeDataUrlCache.set(capeId, url);
  return url;
}

export function getCapeState() {
  try {
    const id = localStorage.getItem(KEY_CAPE_ID) || '';
    const custom = localStorage.getItem(KEY_CAPE_DATA) || '';
    return { id, custom };
  } catch {
    return { id: '', custom: '' };
  }
}

export function getActiveCapeUrl() {
  const st = getCapeState();
  if (!st.id) return '';
  if (st.id === 'custom' && st.custom) return st.custom;
  return generateCapeDataUrl(st.id);
}

export function setActiveCape(capeId, customDataUrl = '') {
  try {
    if (!capeId) {
      localStorage.removeItem(KEY_CAPE_ID);
      localStorage.removeItem(KEY_CAPE_DATA);
    } else if (capeId === 'custom' && customDataUrl) {
      localStorage.setItem(KEY_CAPE_ID, 'custom');
      localStorage.setItem(KEY_CAPE_DATA, customDataUrl);
    } else {
      localStorage.setItem(KEY_CAPE_ID, capeId);
      localStorage.removeItem(KEY_CAPE_DATA);
    }
  } catch {}
  window.dispatchEvent(new CustomEvent('mc-cape-change', { detail: { id: capeId || '', url: getActiveCapeUrl() } }));
}

export function getSkinState() {
  try {
    const preset = localStorage.getItem(KEY_PRESET) || 'steve';
    const custom = localStorage.getItem(KEY_CUSTOM) || '';
    return { preset: (preset === 'custom' && !custom) ? 'steve' : preset, custom };
  } catch {
    return { preset: 'steve', custom: '' };
  }
}

export function getActiveSkinUrl() {
  const st = getSkinState();
  if (st.preset === 'alex') return 'textures/entity/alex.png';
  if (st.preset === 'custom' && st.custom) return st.custom;
  return 'textures/entity/steve.png';
}

export function getSkinSlim() {
  try {
    const v = localStorage.getItem(KEY_SLIM);
    if (v === '1') return true;
    if (v === '0') return false;
    return getSkinState().preset === 'alex';
  } catch {
    return false;
  }
}

export function setSkinSlim(slim) {
  try { localStorage.setItem(KEY_SLIM, slim ? '1' : '0'); } catch {}
}

export function getActiveSkinId() {
  try {
    const id = localStorage.getItem(KEY_SKIN_ID);
    if (id) return id;
    return getSkinState().preset || 'steve';
  } catch {
    return 'steve';
  }
}

export function setSkinPreset(preset, slimOverride = null) {
  const norm = preset === 'alex' ? 'alex' : preset === 'custom' ? 'custom' : 'steve';
  try {
    localStorage.setItem(KEY_PRESET, norm);
    localStorage.setItem(KEY_SKIN_ID, norm);
    if (slimOverride !== null) localStorage.setItem(KEY_SLIM, slimOverride ? '1' : '0');
    else localStorage.setItem(KEY_SLIM, norm === 'alex' ? '1' : '0');
  } catch {}
  window.dispatchEvent(new CustomEvent('mc-skin-change', { detail: { url: getActiveSkinUrl(), preset: norm, slim: getSkinSlim() } }));
}

export function setCustomSkinDataUrl(dataUrl, opts = {}) {
  if (!dataUrl || !dataUrl.startsWith('data:image/')) return false;
  try {
    localStorage.setItem(KEY_CUSTOM, dataUrl);
    localStorage.setItem(KEY_PRESET, 'custom');
    if (opts.skinId) localStorage.setItem(KEY_SKIN_ID, String(opts.skinId));
    else localStorage.setItem(KEY_SKIN_ID, 'custom');
    if (typeof opts.slim === 'boolean') localStorage.setItem(KEY_SLIM, opts.slim ? '1' : '0');
  } catch {
    return false;
  }
  window.dispatchEvent(new CustomEvent('mc-skin-change', { detail: { url: dataUrl, preset: 'custom', slim: getSkinSlim() } }));
  return true;
}

export function loadPixelTexture(url) {
  return getCachedTexture(url || 'textures/entity/steve.png');
}

// MC 64x64 kutu UV eşleyici (Steve/Alex standart 1.21.1 düzeni).
// inflate: dış katmanlar (hat/jacket/sleeve/pant) için geometri genişletme — UV piksel koordinatlarını ASLA kaydırmaz!
function mcBoxGeo(w, h, d, u, v, tw = 64, th = 64, scale = 1 / 16, inflate = 0) {
  const g = new THREE.BoxGeometry((w + inflate) * scale, (h + inflate) * scale, (d + inflate) * scale);
  const setFaceUV = (faceIdx, x, y, fw, fh, flipU = false, flipV = false) => {
    const u0 = x / tw, u1 = (x + fw) / tw;
    const v1 = 1 - y / th, v0 = 1 - (y + fh) / th;
    const a = flipU ? u1 : u0, b = flipU ? u0 : u1;
    const top = flipV ? v0 : v1, bot = flipV ? v1 : v0;
    const uv = g.attributes.uv;
    const o = faceIdx * 4;
    uv.setXY(o + 0, a, top);
    uv.setXY(o + 1, b, top);
    uv.setXY(o + 2, a, bot);
    uv.setXY(o + 3, b, bot);
  };
  setFaceUV(0, u + d + w,     v + d, d, h); // +X (sol yan)
  setFaceUV(1, u,             v + d, d, h); // -X (sağ yan)
  setFaceUV(2, u + d,         v,     w, d); // +Y (üst)
  setFaceUV(3, u + d + w,     v,     w, d, false, true); // -Y (alt)
  setFaceUV(4, u + d,         v + d, w, h); // +Z (ön)
  setFaceUV(5, u + d + w + d, v + d, w, h); // -Z (arka)
  g.attributes.uv.needsUpdate = true;
  return g;
}

// Açıyı her zaman [-PI, +PI] aralığına sarar (negatif değerlerde bile % hatası yapmaz)
export function wrapAngle(a) {
  let r = (a + Math.PI) % (Math.PI * 2);
  if (r < 0) r += Math.PI * 2;
  return r - Math.PI;
}

export function lerpAngleShort(cur, tgt, t) {
  return cur + wrapAngle(tgt - cur) * Math.min(1, t);
}

// Zırh eşya ID'sinden Faithful 1.21.1 materyal adını bulur ('iron' | 'gold' | 'diamond' | 'netherite' | 'leather')
function armorMaterialOf(id) {
  if (!id) return null;
  const tex = ITEMS[id]?.tex || '';
  if (tex.startsWith('diamond_')) return 'diamond';
  if (tex.startsWith('golden_')) return 'gold';
  if (tex.startsWith('iron_')) return 'iron';
  if (tex.startsWith('netherite_')) return 'netherite';
  if (tex.startsWith('leather_')) return 'leather';
  return null;
}

// Tam eklemli MC 1.21.1 Oyuncu 3D Modeli (Skin Viewer + F5 + Multiplayer için ortak)
export function buildPlayerModel(skinUrl, isSlim = null) {
  const resolvedUrl = skinUrl || getActiveSkinUrl();
  const slim = isSlim !== null ? !!isSlim : (resolvedUrl === getActiveSkinUrl() ? getSkinSlim() : resolvedUrl.includes('alex.png'));
  const tex = loadPixelTexture(resolvedUrl);
  const baseMat = new THREE.MeshLambertMaterial({ map: tex });
  const overMat = new THREE.MeshLambertMaterial({ map: tex, transparent: true, alphaTest: 0.5, side: THREE.DoubleSide });

  const root = new THREE.Group();
  const S = PLAYER_PIXEL_SCALE; // 1.80 / 32 = 0.05625 (ayak tabanından kafa tepesine TAM 1.80 blok!)

  // Kafa (pivot boyun: y = 24px = 1.50m) — MC 1.21.1 rotasyon sırası: 'YXZ', roll (Z) her zaman 0!
  const headPivot = new THREE.Group();
  headPivot.rotation.order = 'YXZ';
  headPivot.position.set(0, 24 * S, 0);
  const head = new THREE.Mesh(mcBoxGeo(8, 8, 8, 0, 0, 64, 64, S, 0), baseMat);
  head.position.y = 4 * S;
  const hat = new THREE.Mesh(mcBoxGeo(8, 8, 8, 32, 0, 64, 64, S, 0.5), overMat);
  hat.position.y = 4 * S;
  headPivot.add(head, hat);
  root.add(headPivot);

  // Gövde pivotu (eğilme/koşma/yüzme için öne eğilebilir)
  const torsoPivot = new THREE.Group();
  torsoPivot.position.set(0, 12 * S, 0);
  const body = new THREE.Mesh(mcBoxGeo(8, 12, 4, 16, 16, 64, 64, S, 0), baseMat);
  body.position.set(0, 6 * S, 0);
  const jacket = new THREE.Mesh(mcBoxGeo(8, 12, 4, 16, 32, 64, 64, S, 0.5), overMat);
  jacket.position.set(0, 6 * S, 0);
  torsoPivot.add(body, jacket);
  root.add(torsoPivot);

  // ===== 3D PELERİN (CAPE — MC 1.21.1: 10×16×1 px, sırt üst pivotu, doğal dalgalanma) =====
  const capePivot = new THREE.Group();
  capePivot.position.set(0, 11.8 * S, -2.25 * S);
  const capeMat = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
  const capeMesh = new THREE.Mesh(mcBoxGeo(10, 16, 1, 0, 0, 64, 32, S, 0), capeMat);
  capeMesh.position.set(0, -8 * S, -0.5 * S);
  capePivot.add(capeMesh);
  capePivot.visible = false;
  torsoPivot.add(capePivot);

  const armW = slim ? 3 : 4;
  const armX = slim ? 5.5 : 6;

  // Sağ Kol (omuz pivot: x = -armX, y = 22px)
  const rightArmPivot = new THREE.Group();
  rightArmPivot.position.set(-armX * S, 22 * S, 0);
  const rArm = new THREE.Mesh(mcBoxGeo(armW, 12, 4, 40, 16, 64, 64, S, 0), baseMat);
  rArm.position.y = -4 * S;
  const rSleeve = new THREE.Mesh(mcBoxGeo(armW, 12, 4, 40, 32, 64, 64, S, 0.45), overMat);
  rSleeve.position.y = -4 * S;
  const heldSlot = new THREE.Group();
  heldSlot.position.set(0, -10 * S, 3 * S);
  rightArmPivot.add(rArm, rSleeve, heldSlot);
  root.add(rightArmPivot);

  // Sol Kol (omuz pivot: x = +armX, y = 22px)
  const leftArmPivot = new THREE.Group();
  leftArmPivot.position.set(armX * S, 22 * S, 0);
  const lArm = new THREE.Mesh(mcBoxGeo(armW, 12, 4, 32, 48, 64, 64, S, 0), baseMat);
  lArm.position.y = -4 * S;
  const lSleeve = new THREE.Mesh(mcBoxGeo(armW, 12, 4, 48, 48, 64, 64, S, 0.45), overMat);
  lSleeve.position.y = -4 * S;
  const offhandSlot = new THREE.Group();
  offhandSlot.position.set(0, -10 * S, 3 * S);
  leftArmPivot.add(lArm, lSleeve, offhandSlot);
  root.add(leftArmPivot);

  // Sağ Bacak (kalça pivot: x = -2px, y = 12px)
  const rightLegPivot = new THREE.Group();
  rightLegPivot.position.set(-2 * S, 12 * S, 0);
  const rLeg = new THREE.Mesh(mcBoxGeo(4, 12, 4, 0, 16, 64, 64, S, 0), baseMat);
  rLeg.position.y = -6 * S;
  const rPant = new THREE.Mesh(mcBoxGeo(4, 12, 4, 0, 32, 64, 64, S, 0.45), overMat);
  rPant.position.y = -6 * S;
  rightLegPivot.add(rLeg, rPant);
  root.add(rightLegPivot);

  // Sol Bacak (kalça pivot: x = +2px, y = 12px)
  const leftLegPivot = new THREE.Group();
  leftLegPivot.position.set(2 * S, 12 * S, 0);
  const lLeg = new THREE.Mesh(mcBoxGeo(4, 12, 4, 16, 48, 64, 64, S, 0), baseMat);
  lLeg.position.y = -6 * S;
  const lPant = new THREE.Mesh(mcBoxGeo(4, 12, 4, 0, 48, 64, 64, S, 0.45), overMat);
  lPant.position.y = -6 * S;
  leftLegPivot.add(lLeg, lPant);
  root.add(leftLegPivot);

  // ===== 3D ZIRH KATMANI (MC 1.21.1 Faithful layer_1 & layer_2, 64x32 UV, inflate ~1.08-1.14) =====
  const mkArmorMat = () => new THREE.MeshLambertMaterial({
    transparent: true, alphaTest: 0.45, side: THREE.DoubleSide,
  });
  const aHelmMat = mkArmorMat();
  const aChestMat = mkArmorMat();
  const aLegsMat = mkArmorMat();
  const aBootsMat = mkArmorMat();

  const aHelm = new THREE.Mesh(mcBoxGeo(8, 8, 8, 0, 0, 64, 32, S, 1.25), aHelmMat);
  aHelm.position.y = 4 * S;
  aHelm.visible = false;
  headPivot.add(aHelm);

  const aChestBody = new THREE.Mesh(mcBoxGeo(8, 12, 4, 16, 16, 64, 32, S, 1.15), aChestMat);
  aChestBody.position.set(0, 6 * S, 0);
  aChestBody.visible = false;
  torsoPivot.add(aChestBody);

  const aChestR = new THREE.Mesh(mcBoxGeo(armW, 12, 4, 40, 16, 64, 32, S, 1.1), aChestMat);
  aChestR.position.y = -4 * S;
  aChestR.visible = false;
  rightArmPivot.add(aChestR);

  const aChestL = new THREE.Mesh(mcBoxGeo(armW, 12, 4, 40, 16, 64, 32, S, 1.1), aChestMat);
  aChestL.position.y = -4 * S;
  aChestL.visible = false;
  leftArmPivot.add(aChestL);

  const aLegsWaist = new THREE.Mesh(mcBoxGeo(8, 12, 4, 16, 16, 64, 32, S, 0.72), aLegsMat);
  aLegsWaist.position.set(0, 6 * S, 0);
  aLegsWaist.visible = false;
  torsoPivot.add(aLegsWaist);

  const aLegsR = new THREE.Mesh(mcBoxGeo(4, 12, 4, 0, 16, 64, 32, S, 0.75), aLegsMat);
  aLegsR.position.y = -6 * S;
  aLegsR.visible = false;
  rightLegPivot.add(aLegsR);

  const aLegsL = new THREE.Mesh(mcBoxGeo(4, 12, 4, 0, 16, 64, 32, S, 0.75), aLegsMat);
  aLegsL.position.y = -6 * S;
  aLegsL.visible = false;
  leftLegPivot.add(aLegsL);

  const aBootsR = new THREE.Mesh(mcBoxGeo(4, 12, 4, 0, 16, 64, 32, S, 1.15), aBootsMat);
  aBootsR.position.y = -6 * S;
  aBootsR.visible = false;
  rightLegPivot.add(aBootsR);

  const aBootsL = new THREE.Mesh(mcBoxGeo(4, 12, 4, 0, 16, 64, 32, S, 1.15), aBootsMat);
  aBootsL.position.y = -6 * S;
  aBootsL.visible = false;
  leftLegPivot.add(aBootsL);

  const armorMats = [aHelmMat, aChestMat, aLegsMat, aBootsMat];
  let lastArmorKey = '';

  const setArmor = (armorIds) => {
    const arr = Array.isArray(armorIds) ? armorIds : [0, 0, 0, 0];
    const key = `${arr[0] || 0},${arr[1] || 0},${arr[2] || 0},${arr[3] || 0}`;
    if (key === lastArmorKey) return;
    lastArmorKey = key;

    const mH = armorMaterialOf(arr[0]);
    const mC = armorMaterialOf(arr[1]);
    const mL = armorMaterialOf(arr[2]);
    const mB = armorMaterialOf(arr[3]);

    if (mH) { aHelmMat.map = loadPixelTexture(`textures/models/armor/${mH}_layer_1.png`); aHelmMat.needsUpdate = true; }
    aHelm.visible = !!mH;

    if (mC) { aChestMat.map = loadPixelTexture(`textures/models/armor/${mC}_layer_1.png`); aChestMat.needsUpdate = true; }
    aChestBody.visible = aChestR.visible = aChestL.visible = !!mC;
    capePivot.position.z = mC ? -2.95 * S : -2.25 * S;

    if (mL) { aLegsMat.map = loadPixelTexture(`textures/models/armor/${mL}_layer_2.png`); aLegsMat.needsUpdate = true; }
    aLegsWaist.visible = aLegsR.visible = aLegsL.visible = !!mL;

    if (mB) { aBootsMat.map = loadPixelTexture(`textures/models/armor/${mB}_layer_1.png`); aBootsMat.needsUpdate = true; }
    aBootsR.visible = aBootsL.visible = !!mB;
  };

  const build3pHeldMesh = (id, kind) => {
    if (!id) return null;
    if (kind === 'item' && id === 339) {
      // Kalkan ön kola paralel, ön yüz dışa (+Z): plaka gövdeyi örter, tutamak kola gömülür
      const sh = createShieldMesh(0.9);
      sh.position.set(0, 0.02, 0.17);
      sh.rotation.set(0, 0, 0);
      sh.userData.isShield3p = true;
      return sh;
    }
    if (kind === 'item' && id === 364) {
      // Yay: 4 aşama mesh'i üst üste (rig aşamaya göre görünürlük değiştirir).
      // bow_pulling_* dokuları oku zaten içerir; ayrı ok mesh'i eklenmez.
      const grp = new THREE.Group();
      grp.userData.isBow3p = true;
      const stages = ['bow', 'bow_pulling_0', 'bow_pulling_1', 'bow_pulling_2'];
      stages.forEach((tn, i) => {
        const m = createExtrudedItemMesh(`textures/${tn}.png`, 0.85);
        m.userData.bowStage = i;
        m.visible = i === 0;
        grp.add(m);
      });
      // Boşta duruş: uçlar dikey, kiriş gövdeye (-Z), kavis ileri (+Z); çekiliş pozu update() içinde lerp edilir
      grp.quaternion.copy(bowQuat(0.30, 0));
      grp.position.set(0, 0.04, 0.10);
      return grp;
    }
    if (kind === 'item') {
      const it = ITEMS[id];
      const texName = it?.tex || 'stick';
      const isTool = !!it?.tool;
      const sz = isTool ? 0.62 : 0.36;
      const mesh = createExtrudedItemMesh(`textures/${texName}.png`, sz);
      // MC 3P tutuşu: alet DİK durur (dokunun yukarısı = dünyanın yukarısı), sap yumrukta, uç yukarı.
      // Ry(-90°) sprite'ı gövdeye paralel (sagittal) düzleme taşır; merkez yukarı kaydırılır ki DIŞARI
      // sapın altı yumruğun içinde kalsın, uç göğse yatmasın. (Eğik 55° poz kaldırıldı.)
      if (isTool) {
        mesh.rotation.set(0, -Math.PI * 0.5, 0);
        mesh.position.set(0, 0.17, 0.12);
      } else {
        mesh.rotation.set(0, -Math.PI * 0.5, 0);
        mesh.position.set(0, 0.10, 0.12);
      }
      return mesh;
    }
    if (id === 215) {
      const lantern = createLanternMesh(0.75);
      lantern.position.set(0, -0.02, 0.12);
      return lantern;
    }
    if (id === 21) {
      // Alevli meşale çiziminden ekstrüzyon; MC tutuşu: DİK, sap yumrukta, alev yukarıda
      const torch = createTorchItemMesh(0.5);
      torch.rotation.set(0.08, -Math.PI * 0.5, 0);
      torch.position.set(0, 0.18, 0.12);
      return torch;
    }
    const b = BLOCKS[id];
    if (b?.crossPlant || b?.ladder || b?.bars || b?.sign || (b?.door && !b.doorTop)) {
      const tex = b.sign ? (b.icon || 'oak_sign') : (b.door ? `${b.doorWood || 'oak'}_door_item` : (b.all || 'oak_sapling'));
      const mesh = createExtrudedItemMesh(`textures/${tex}.png`, 0.42);
      mesh.rotation.set(0, -Math.PI * 0.5, 0);
      mesh.position.set(0, 0.10, 0.14);
      return mesh;
    }
    const sideName = faceTextureName(id, 'pz') || b?.all || b?.side || 'stone';
    const topName = faceTextureName(id, 'py') || sideName;
    const sideMat = new THREE.MeshLambertMaterial({ map: loadPixelTexture(`textures/${sideName}.png`), transparent: true, alphaTest: 0.4 });
    const topMat = topName === sideName ? sideMat : new THREE.MeshLambertMaterial({ map: loadPixelTexture(`textures/${topName}.png`), transparent: true, alphaTest: 0.4 });
    const h = b?.carpet ? 0.05 : b?.slab ? 0.14 : 0.28;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.28, h, 0.28), [sideMat, sideMat, topMat, sideMat, sideMat, sideMat]);
    mesh.position.set(0, -0.02, 0.10);
    mesh.rotation.set(0.25, 0.55, 0);
    return mesh;
  };

  let lastHeldKey = '';
  const setHeldItem = (id, kind) => {
    const k = id ? `${kind || 'block'}:${id}` : '';
    heldSlot.userData.isShield = kind === 'item' && id === 339;
    heldSlot.userData.isBow = kind === 'item' && id === 364;
    if (k === lastHeldKey) return;
    lastHeldKey = k;
    while (heldSlot.children.length) {
      const ch = heldSlot.children[0];
      heldSlot.remove(ch);
      try {
        if (!ch.userData?.sharedGeo) ch.geometry?.dispose?.();
        if (!ch.userData?.sharedMat) {
          if (Array.isArray(ch.material)) ch.material.forEach((mm) => mm.dispose());
          else ch.material?.dispose?.();
        }
      } catch {}
    }
    const m = build3pHeldMesh(id, kind);
    if (m) heldSlot.add(m);
  };

  let lastOffKey = '';
  const setOffhandItem = (id, kind) => {
    const k = id ? `${kind || 'block'}:${id}` : '';
    offhandSlot.userData.isShield = kind === 'item' && id === 339;
    offhandSlot.userData.isBow = kind === 'item' && id === 364;
    if (k === lastOffKey) return;
    lastOffKey = k;
    while (offhandSlot.children.length) {
      const ch = offhandSlot.children[0];
      offhandSlot.remove(ch);
      try {
        if (!ch.userData?.sharedGeo) ch.geometry?.dispose?.();
        if (!ch.userData?.sharedMat) {
          if (Array.isArray(ch.material)) ch.material.forEach((mm) => mm.dispose());
          else ch.material?.dispose?.();
        }
      } catch {}
    }
    const m = build3pHeldMesh(id, kind);
    if (m) offhandSlot.add(m);
  };

  let lastCapeKey = '';
  const setCape = (capeIdOrUrl) => {
    const key = capeIdOrUrl || '';
    if (key === lastCapeKey) return;
    lastCapeKey = key;
    if (!key) {
      capePivot.visible = false;
      return;
    }
    const url = (key.startsWith('data:') || key.startsWith('http') || key.startsWith('textures/'))
      ? key
      : generateCapeDataUrl(key);
    if (!url) {
      capePivot.visible = false;
      return;
    }
    capeMat.map = loadPixelTexture(url);
    capeMat.needsUpdate = true;
    capePivot.visible = true;
  };

  const setSkin = (newUrl) => {
    const nt = loadPixelTexture(newUrl || 'textures/entity/steve.png');
    baseMat.map = nt;
    overMat.map = nt;
    baseMat.needsUpdate = true;
    overMat.needsUpdate = true;
  };

  const setHurt = (active) => {
    const hex = active ? 0xaa1818 : 0x000000;
    baseMat.emissive.setHex(hex);
    overMat.emissive.setHex(hex);
    capeMat.emissive.setHex(hex);
    for (const am of armorMats) am.emissive.setHex(hex);
  };

  return {
    root,
    slim,
    parts: { head: headPivot, torso: torsoPivot, cape: capePivot, rightArm: rightArmPivot, leftArm: leftArmPivot, rightLeg: rightLegPivot, leftLeg: leftLegPivot, heldSlot, offhandSlot },
    setSkin,
    setCape,
    setHurt,
    setArmor,
    setHeldItem,
    setOffhandItem,
    dispose() {
      baseMat.dispose();
      overMat.dispose();
      capeMat.dispose();
      for (const am of armorMats) am.dispose();
    },
  };
}

// Yay sprite'ı: kiriş-uç ekseni (1,-1), kiriş yönü (1,1), kavis (-1,-1).
// Rz(-45°) uçları dikeye / kirişi +X'e getirir; Ry(+90°) kirişi -Z'ye (gövdeye), kavisi +Z'ye (ileri) çevirir;
// Rx(lean) üst ucu öne yatırır, Rx(comp) kol yükselince oluşan eğimi telafi eder.
const _bq1 = new THREE.Quaternion(), _bq2 = new THREE.Quaternion(), _bAx = new THREE.Vector3();
const _bowQa = new THREE.Quaternion(), _bowQb = new THREE.Quaternion();
function bowQuat(lean, comp) {
  const q = new THREE.Quaternion().setFromAxisAngle(_bAx.set(0, 0, 1), -Math.PI * 0.25);
  _bq1.setFromAxisAngle(_bAx.set(0, 1, 0), Math.PI * 0.5);
  q.premultiply(_bq1);
  _bq2.setFromAxisAngle(_bAx.set(1, 0, 0), lean + comp);
  q.premultiply(_bq2);
  return q;
}

// MC 1.21.1 Ortak 3D Oyuncu Kinematiği (F5 Yerel + Çok Oyunculu Uzak Oyuncular)
export function updatePlayerRig(model, st, dt) {
  const S = PLAYER_PIXEL_SCALE; // 1.80 / 32 = 0.05625 blok/piksel
  const parts = model.parts;
  const armX = model.slim ? 5.5 : 6;
  const moveSpd = st.moveSpd || 0;
  const moving = moveSpd > 0.15;
  // Gerçek MC 1.21.1 Yüzme: yalnızca yatay yüzme modunda (swimming=true) yüzüstü yatar; normal suda dik kalır!
  const swimming = !!st.swimming;
  const inWaterTread = !!st.inWater && !swimming;
  // Su altında/içinde Shift ile eğilme (sneak) desteklenir; sadece yatay yüzmede kapalıdır!
  const sneak = !!st.sneaking && !swimming;
  const sprint = !!st.sprinting && moving && !sneak;
  const lookYaw = st.lookYaw || 0;

  // 1) Doğal MC 1.21.1 Gövde Yönelimi:
  let bodyYaw = st.bodyYaw;
  if (swimming) {
    bodyYaw = lerpAngleShort(bodyYaw, lookYaw, dt * 12);
  } else if (st.swinging) {
    bodyYaw = lerpAngleShort(bodyYaw, lookYaw, dt * 14);
  } else if (moving && (Math.abs(st.moveDX) > 1e-4 || Math.abs(st.moveDZ) > 1e-4)) {
    const moveYaw = Math.atan2(-st.moveDX, -st.moveDZ);
    const diffMove = wrapAngle(moveYaw - lookYaw);
    let desiredBody;
    if (Math.abs(diffMove) <= 1.25) {
      desiredBody = moveYaw;
    } else if (Math.abs(diffMove) > 1.75) {
      desiredBody = lookYaw; // Geri yürüyüş (S): yüz ileri bakmaya devam eder!
    } else {
      desiredBody = lookYaw + Math.sign(diffMove) * 0.42;
    }
    bodyYaw = lerpAngleShort(bodyYaw, desiredBody, dt * 10);
  }

  const headDiff = wrapAngle(lookYaw - bodyYaw);
  if (Math.abs(headDiff) > 0.7854) {
    bodyYaw = lerpAngleShort(bodyYaw, lookYaw - Math.sign(headDiff) * 0.7854, dt * 13);
  }
  st.bodyYaw = bodyYaw;

  // 2) Bağıl Kafa Dönüşü: order='YXZ', roll (Z) = 0, yaw ∈ [-75°, +75°], pitch ∈ [-85°, +85°]
  const relHeadYaw = THREE.MathUtils.clamp(wrapAngle(lookYaw - bodyYaw), -1.309, 1.309);
  const headPitch = THREE.MathUtils.clamp(st.pitch || 0, -1.48, 1.48);

  // Yatay yüzmede gövde suya paralel (+PI/2 - pitch*0.7), normal suda dik (0)!
  const targetRootX = swimming ? (Math.PI * 0.5 - THREE.MathUtils.clamp(headPitch, -1.0, 1.0) * 0.72) : 0;
  const rootYOffset = swimming ? 0.32 : (sneak ? -0.08 : 0);
  model.root.position.set(st.x, st.y + rootYOffset, st.z);
  model.root.rotation.order = 'YXZ';
  model.root.rotation.y = bodyYaw + Math.PI;
  model.root.rotation.x = THREE.MathUtils.lerp(model.root.rotation.x, targetRootX, Math.min(1, dt * 11));
  model.root.rotation.z = 0;

  // Dengeli MC 1.21.1 Eğilme (Sneak): gövde 0.34 rad hafif öne eğilir, bel pivotu bacaklarla kesintisiz birleşir!
  const targetTorsoX = sneak ? 0.34 : (sprint && !swimming ? 0.08 : 0);
  if (parts.torso) {
    parts.torso.rotation.x = THREE.MathUtils.lerp(parts.torso.rotation.x, targetTorsoX, Math.min(1, dt * 14));
    parts.torso.position.set(0, (sneak ? 11.0 : 12.0) * S, (sneak ? -1.2 : 0) * S);
  }

  parts.head.rotation.order = 'YXZ';
  parts.head.position.set(0, (sneak ? 22.0 : 24) * S, (sneak ? 2.8 : 0) * S);
  parts.head.rotation.y = swimming ? 0 : relHeadYaw;
  parts.head.rotation.x = swimming ? -0.95 : -headPitch;
  parts.head.rotation.z = 0;

  parts.rightArm.position.set(-armX * S, (sneak ? 20.4 : 22) * S, (sneak ? 2.4 : 0) * S);
  parts.leftArm.position.set(armX * S, (sneak ? 20.4 : 22) * S, (sneak ? 2.4 : 0) * S);
  parts.rightLeg.position.set(-2 * S, (sneak ? 11.4 : 12) * S, (sneak ? -1.6 : 0) * S);
  parts.leftLeg.position.set(2 * S, (sneak ? 11.4 : 12) * S, (sneak ? -1.6 : 0) * S);

  // 3) Uzuv Animasyonu (Yatay Yüzme kulaç + çırpma / Suda dik durma / Yürüme-Koşma)
  if (swimming) {
    st.walkPhase = (st.walkPhase || 0) + dt * 8.5;
    const kick = Math.sin(st.walkPhase * 2.0) * 0.42;
    const strokeL = Math.sin(st.walkPhase);
    const strokeR = Math.sin(st.walkPhase + Math.PI);
    parts.leftLeg.rotation.x = kick;
    parts.rightLeg.rotation.x = -kick;
    parts.leftArm.rotation.x = -2.45 + strokeL * 0.55;
    parts.rightArm.rotation.x = -2.45 + strokeR * 0.55;
    parts.leftArm.rotation.z = 0.25 + Math.max(0, Math.cos(st.walkPhase)) * 0.35;
    parts.rightArm.rotation.z = -0.25 - Math.max(0, Math.cos(st.walkPhase + Math.PI)) * 0.35;
  } else {
    parts.leftArm.rotation.z = 0;
    if (moving) {
      // Sprint-Jump sürekliliği: koşarken zıpladığında havada koşma adımı devam eder; suda hareketsizken animasyon OYNAMAZ!
      const airRate = (!st.onGround && sprint) ? 0.88 : 1.0;
      st.walkPhase = (st.walkPhase || 0) + dt * (inWaterTread ? Math.min(7.5, moveSpd * 1.9) : Math.min(14, moveSpd * (sprint ? 2.45 : 2.0) * airRate));
    }
    const targetAmp = inWaterTread
      ? (moving ? 0.45 : 0)
      : (moving
        ? (!st.onGround ? (sprint ? 0.84 : 0.42) : (sprint ? 0.92 : (sneak ? 0.38 : 0.65)))
        : (!st.onGround ? 0.14 : 0));
    st.limbAmp = THREE.MathUtils.lerp(st.limbAmp || 0, targetAmp, Math.min(1, dt * 16));
    const sw = Math.sin(st.walkPhase || 0) * st.limbAmp;
    parts.leftLeg.rotation.x = sw;
    parts.rightLeg.rotation.x = -sw;
    parts.leftArm.rotation.x = (sneak ? 0.18 : 0) - sw * 0.82;
    if ((st.swingT || 0) > 0) {
      st.swingT = Math.max(0, st.swingT - dt);
      const k = Math.sin((st.swingT / 0.2) * Math.PI);
      parts.rightArm.rotation.x = -0.40 - k * 1.45;
      parts.rightArm.rotation.z = -k * 0.28;
    } else {
      parts.rightArm.rotation.x = (sneak ? 0.18 : 0) + (st.hasHeld ? -0.28 : 0) + sw * 0.82;
      parts.rightArm.rotation.z = 0;
    }
    // Kalkan bloklama / yay çekme pozları (MC 1.21.1): kol(lar) öne kalkar, yay iki elle nişan alır
    const bowCharge = st.bowCharge || 0;
    const bowHeld = parts.heldSlot?.userData?.isBow || parts.offhandSlot?.userData?.isBow;
    const shieldBlk = st.blocking && (parts.heldSlot?.userData?.isShield || parts.offhandSlot?.userData?.isShield);
    if (shieldBlk) {
      st._shieldT = THREE.MathUtils.lerp(st._shieldT || 0, 1, Math.min(1, dt * 12));
    } else {
      st._shieldT = THREE.MathUtils.lerp(st._shieldT || 0, 0, Math.min(1, dt * 10));
    }
    const shieldT = st._shieldT || 0;
    // rig her kare yeni oluşturulur; yumuşak geçiş model üzerinde saklanır
    model._bowT = THREE.MathUtils.lerp(model._bowT || 0, bowCharge > 0.01 && bowHeld ? 1 : 0, Math.min(1, dt * 10));
    const bowT = model._bowT || 0;
    if (bowT > 0.001) {
      const aim = -1.45 - headPitch * 0.85;
      parts.rightArm.rotation.x = THREE.MathUtils.lerp(parts.rightArm.rotation.x, aim, bowT);
      parts.leftArm.rotation.x = THREE.MathUtils.lerp(parts.leftArm.rotation.x, aim + 0.18, bowT);
      parts.rightArm.rotation.z = THREE.MathUtils.lerp(parts.rightArm.rotation.z, -0.08, bowT);
      parts.leftArm.rotation.z = THREE.MathUtils.lerp(parts.leftArm.rotation.z, 0.08, bowT);
    } else if (shieldBlk) {
      if (parts.offhandSlot?.userData?.isShield && !parts.heldSlot?.userData?.isShield) {
        parts.leftArm.rotation.x = -1.15;
      } else {
        parts.rightArm.rotation.x = -1.15;
      }
    }
    // Kalkan pozu telafisi: kol kalkınca plaka gövdeden ayrılmasın diye holder'ı
    // kol açısına ters döndür + öne yaklaştır (MC bloklama pozu).
    for (const slot of [parts.heldSlot, parts.offhandSlot]) {
      if (!slot) continue;
      for (const ch of slot.children) {
        if (!ch.userData?.isShield3p) continue;
        ch.rotation.x = shieldT * 1.15;
        ch.position.set(0, 0.02 + shieldT * 0.10, 0.17 + shieldT * 0.10);
        ch.scale.setScalar(1 - shieldT * 0.12);
      }
    }
    // Yay aşama dokusu + boşta/çekili duruş (hangi elde olursa olsun)
    for (const slot of [parts.heldSlot, parts.offhandSlot]) {
      if (!slot) continue;
      for (const ch of slot.children) {
        if (!ch.userData?.isBow3p) continue;
        const stage = bowCharge <= 0.01 ? 0 : bowCharge < 0.45 ? 1 : bowCharge < 0.88 ? 2 : 3;
        for (const sm of ch.children) {
          if (typeof sm.userData?.bowStage === 'number') sm.visible = sm.userData.bowStage === stage;
        }
        // Kolun X açısı telafi edilir: çekilişte yay gövde çerçevesinde dik durur, ok ileri (+Z) bakar
        const aimComp = 1.45 + headPitch * 0.85;
        _bowQa.copy(bowQuat(0.30, 0));
        _bowQb.copy(bowQuat(0, aimComp));
        ch.quaternion.copy(_bowQa).slerp(_bowQb, bowT);
        ch.position.set(0, THREE.MathUtils.lerp(0.04, 0.0, bowT), THREE.MathUtils.lerp(0.10, 0.06, bowT));
      }
    }
  }

  // 4) 3D Pelerin (Cape) Doğal Dalgalanma Fiziği (hız + düşüş + sprint-jump + eğilme)
  if (parts.cape && parts.cape.visible) {
    const vy = st.vy || 0;
    const fallBoost = !st.onGround && vy < -0.5 ? Math.min(0.62, (-vy) * 0.055) : (!st.onGround && sprint ? 0.22 : 0);
    const speedLift = Math.min(0.82, moveSpd * (sprint ? 0.135 : 0.095));
    const sneakTilt = sneak ? 0.18 : 0;
    const flutter = moving ? Math.sin((st.walkPhase || 0) * 2.0) * Math.min(0.065, moveSpd * 0.012) : Math.sin(performance.now() * 0.0022) * 0.015;
    const targetCapeX = THREE.MathUtils.clamp(0.08 + speedLift + fallBoost + sneakTilt + flutter, 0.06, 1.25);
    parts.cape.rotation.x = THREE.MathUtils.lerp(parts.cape.rotation.x, targetCapeX, Math.min(1, dt * 10));
  }
}
