import * as THREE from 'three';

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
  const tex = new THREE.TextureLoader().load(url || 'textures/entity/steve.png');
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  return tex;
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

// Tam eklemli MC 1.21.1 Oyuncu 3D Modeli (Skin Viewer + Multiplayer için ortak)
export function buildPlayerModel(skinUrl, isSlim = null) {
  const resolvedUrl = skinUrl || getActiveSkinUrl();
  const slim = isSlim !== null ? !!isSlim : resolvedUrl.includes('alex.png');
  const tex = loadPixelTexture(resolvedUrl);
  const baseMat = new THREE.MeshLambertMaterial({ map: tex });
  const overMat = new THREE.MeshLambertMaterial({ map: tex, transparent: true, alphaTest: 0.5, side: THREE.DoubleSide });

  const root = new THREE.Group();
  const S = 1 / 16; // 16 piksel = 1 blok (toplam boy ~1.8 blok)

  // Kafa (pivot boyun: y = 24px = 1.50m)
  const headPivot = new THREE.Group();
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

  const setSkin = (newUrl) => {
    const nt = loadPixelTexture(newUrl || 'textures/entity/steve.png');
    if (baseMat.map && baseMat.map !== nt) baseMat.map.dispose();
    baseMat.map = nt;
    overMat.map = nt;
    baseMat.needsUpdate = true;
    overMat.needsUpdate = true;
  };

  const setHurt = (active) => {
    const hex = active ? 0xaa1818 : 0x000000;
    baseMat.emissive.setHex(hex);
    overMat.emissive.setHex(hex);
  };

  return {
    root,
    parts: { head: headPivot, torso: torsoPivot, rightArm: rightArmPivot, leftArm: leftArmPivot, rightLeg: rightLegPivot, leftLeg: leftLegPivot, heldSlot },
    setSkin,
    setHurt,
    dispose() {
      baseMat.map?.dispose();
      baseMat.dispose();
      overMat.dispose();
    },
  };
}
