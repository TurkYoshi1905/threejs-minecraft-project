import * as THREE from 'three';
import { getCachedTexture } from './textureCache.js';
import { BLOCKS, faceTextureName } from '../world/blocks.js';
import { ITEMS } from '../world/items.js';
import { createExtrudedItemMesh, createLanternMesh } from './itemMeshCache.js';

const KEY_PRESET = 'mc_skin_preset_v1'; // 'steve' | 'alex' | 'custom'
const KEY_CUSTOM = 'mc_skin_custom_v1'; // data:image/png;base64,...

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

export function setSkinPreset(preset) {
  try {
    localStorage.setItem(KEY_PRESET, preset === 'alex' ? 'alex' : preset === 'custom' ? 'custom' : 'steve');
  } catch {}
  window.dispatchEvent(new CustomEvent('mc-skin-change', { detail: { url: getActiveSkinUrl(), preset } }));
}

export function setCustomSkinDataUrl(dataUrl) {
  if (!dataUrl || !dataUrl.startsWith('data:image/')) return false;
  try {
    localStorage.setItem(KEY_CUSTOM, dataUrl);
    localStorage.setItem(KEY_PRESET, 'custom');
  } catch {
    return false;
  }
  window.dispatchEvent(new CustomEvent('mc-skin-change', { detail: { url: dataUrl, preset: 'custom' } }));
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
  const slim = isSlim !== null ? !!isSlim : resolvedUrl.includes('alex.png');
  const tex = loadPixelTexture(resolvedUrl);
  const baseMat = new THREE.MeshLambertMaterial({ map: tex });
  const overMat = new THREE.MeshLambertMaterial({ map: tex, transparent: true, alphaTest: 0.5, side: THREE.DoubleSide });

  const root = new THREE.Group();
  const S = 1 / 16; // 16 piksel = 1 blok (toplam boy ~1.8 blok)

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
  leftArmPivot.add(lArm, lSleeve);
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

    if (mL) { aLegsMat.map = loadPixelTexture(`textures/models/armor/${mL}_layer_2.png`); aLegsMat.needsUpdate = true; }
    aLegsWaist.visible = aLegsR.visible = aLegsL.visible = !!mL;

    if (mB) { aBootsMat.map = loadPixelTexture(`textures/models/armor/${mB}_layer_1.png`); aBootsMat.needsUpdate = true; }
    aBootsR.visible = aBootsL.visible = !!mB;
  };

  let lastHeldKey = '';
  const setHeldItem = (id, kind) => {
    const k = id ? `${kind || 'block'}:${id}` : '';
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
    if (!id) return;
    if (kind === 'item') {
      const it = ITEMS[id];
      const texName = it?.tex || 'stick';
      const isTool = !!it?.tool;
      // Tek draw-call önbellekli 3D ekstrüzyonlu alet/eşya modeli!
      // Kabza (-0.5,-0.5) avuç içinde, keskin uç (+0.5,+0.5) -PI/2 Y dönüşüyle +Z (ileri) ve +Y (yukarı) bakar!
      const sz = isTool ? 0.62 : 0.36;
      const mesh = createExtrudedItemMesh(`textures/${texName}.png`, sz);
      if (isTool) {
        mesh.rotation.set(0.18, -Math.PI * 0.5, 0.0);
        mesh.position.set(0, 0.14, 0.24);
      } else {
        mesh.rotation.set(0.08, -Math.PI * 0.5, 0.0);
        mesh.position.set(0, 0.02, 0.14);
      }
      heldSlot.add(mesh);
    } else if (id === 215) {
      // Kapalı 3D prizma Fener modeli (3. şahıs / MP)
      const lantern = createLanternMesh(0.75);
      lantern.position.set(0, -0.02, 0.12);
      heldSlot.add(lantern);
    } else {
      const b = BLOCKS[id];
      const sideName = faceTextureName(id, 'pz') || b?.all || b?.side || 'stone';
      const topName = faceTextureName(id, 'py') || sideName;
      const sideMat = new THREE.MeshLambertMaterial({ map: loadPixelTexture(`textures/${sideName}.png`), transparent: true, alphaTest: 0.4 });
      const topMat = topName === sideName ? sideMat : new THREE.MeshLambertMaterial({ map: loadPixelTexture(`textures/${topName}.png`), transparent: true, alphaTest: 0.4 });
      const h = b?.carpet ? 0.05 : b?.slab ? 0.14 : 0.28;
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.28, h, 0.28), [sideMat, sideMat, topMat, sideMat, sideMat, sideMat]);
      mesh.position.set(0, -0.02, 0.10);
      mesh.rotation.set(0.25, 0.55, 0);
      heldSlot.add(mesh);
    }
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
    for (const am of armorMats) am.emissive.setHex(hex);
  };

  return {
    root,
    slim,
    parts: { head: headPivot, torso: torsoPivot, rightArm: rightArmPivot, leftArm: leftArmPivot, rightLeg: rightLegPivot, leftLeg: leftLegPivot, heldSlot },
    setSkin,
    setHurt,
    setArmor,
    setHeldItem,
    dispose() {
      baseMat.dispose();
      overMat.dispose();
      for (const am of armorMats) am.dispose();
    },
  };
}

// MC 1.21.1 Ortak 3D Oyuncu Kinematiği (F5 Yerel + Çok Oyunculu Uzak Oyuncular)
export function updatePlayerRig(model, st, dt) {
  const S = 1 / 16;
  const parts = model.parts;
  const armX = model.slim ? 5.5 : 6;
  const moveSpd = st.moveSpd || 0;
  const moving = moveSpd > 0.15;
  // Gerçek MC 1.21.1 Yüzme: yalnızca yatay yüzme modunda (swimming=true) yüzüstü yatar; normal suda dik kalır!
  const swimming = !!st.swimming;
  const inWaterTread = !!st.inWater && !swimming;
  const sneak = !!st.sneaking && !swimming && !inWaterTread;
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
    if (moving || inWaterTread) {
      st.walkPhase = (st.walkPhase || 0) + dt * (inWaterTread ? 5.5 : Math.min(14, moveSpd * (sprint ? 2.4 : 2.0)));
    }
    const targetAmp = inWaterTread
      ? (moving ? 0.48 : 0.22)
      : (moving ? (!st.onGround ? 0.32 : (sprint ? 0.92 : (sneak ? 0.38 : 0.65))) : (!st.onGround ? 0.20 : 0));
    st.limbAmp = THREE.MathUtils.lerp(st.limbAmp || 0, targetAmp, Math.min(1, dt * 11));
    const sw = Math.sin(st.walkPhase || 0) * st.limbAmp;
    parts.leftLeg.rotation.x = sw;
    parts.rightLeg.rotation.x = -sw;
    parts.leftArm.rotation.x = (sneak ? 0.18 : 0) - sw * 0.82;
    if ((st.swingT || 0) > 0) {
      st.swingT = Math.max(0, st.swingT - dt);
      const k = Math.sin((st.swingT / 0.25) * Math.PI);
      parts.rightArm.rotation.x = -0.40 - k * 1.45;
      parts.rightArm.rotation.z = -k * 0.28;
    } else {
      parts.rightArm.rotation.x = (sneak ? 0.18 : 0) + (st.hasHeld ? -0.28 : 0) + sw * 0.82;
      parts.rightArm.rotation.z = 0;
    }
  }
}
