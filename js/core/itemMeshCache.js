import * as THREE from 'three';

// MC 1.21.1 Tek-Draw-Call 3D Ekstrüzyonlu Eşya Geometri Önbelleği & 3D Fener Modeli.
// Her 16x16 / 32x32 eşya dokusundan yalnızca BİR KEZ birleştirilmiş BufferGeometry üretilir
// ve tüm 1. şahıs / 3. şahıs / Çok Oyunculu el görünümleri arasında paylaşılır.

const _geoCache = new Map();     // texPath -> THREE.BufferGeometry
const _pending = new Map();      // texPath -> Array<(geo) => void>
const _sharedItemMat = new THREE.MeshLambertMaterial({ vertexColors: true });

function buildMergedExtrudedGeo(img) {
  const w = Math.min(32, img.width || 16);
  const h = Math.min(32, img.height || 16);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(img, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h).data;

  const isOpaque = (x, y) => {
    if (x < 0 || y < 0 || x >= w || y >= h) return false;
    return data[(y * w + x) * 4 + 3] > 24;
  };

  const pos = [], nor = [], col = [], idx = [];
  const depth = 1 / 16;
  const pxW = 1 / w, pxH = 1 / h;

  const pushQuad = (p0, p1, p2, p3, n, r, g, b) => {
    const base = pos.length / 3;
    pos.push(...p0, ...p1, ...p2, ...p3);
    nor.push(...n, ...n, ...n, ...n);
    col.push(r, g, b, r, g, b, r, g, b, r, g, b);
    idx.push(base, base + 1, base + 2, base + 2, base + 3, base);
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      if (data[o + 3] <= 24) continue;
      // sRGB -> linear renk dönüşümü
      const r = Math.pow(data[o] / 255, 2.2);
      const g = Math.pow(data[o + 1] / 255, 2.2);
      const b = Math.pow(data[o + 2] / 255, 2.2);

      const x0 = x * pxW - 0.5, x1 = (x + 1) * pxW - 0.5;
      const y1 = 0.5 - y * pxH, y0 = 0.5 - (y + 1) * pxH;
      const z0 = -depth * 0.5, z1 = depth * 0.5;

      // Ön (+Z) ve Arka (-Z)
      pushQuad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], r, g, b);
      pushQuad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], r * 0.88, g * 0.88, b * 0.88);

      // Sadece dış sınır piksellerine yan ekstrüzyon yüzleri (minimum üçgen sayısı)
      if (!isOpaque(x - 1, y)) pushQuad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], r * 0.80, g * 0.80, b * 0.80);
      if (!isOpaque(x + 1, y)) pushQuad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], r * 0.80, g * 0.80, b * 0.80);
      if (!isOpaque(x, y - 1)) pushQuad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], r, g, b);
      if (!isOpaque(x, y + 1)) pushQuad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], r * 0.68, g * 0.68, b * 0.68);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeBoundingSphere();
  return geo;
}

export function getExtrudedItemGeometry(texPath, onReady) {
  if (_geoCache.has(texPath)) {
    const g = _geoCache.get(texPath);
    if (onReady) onReady(g);
    return g;
  }
  if (_pending.has(texPath)) {
    if (onReady) _pending.get(texPath).push(onReady);
    return null;
  }
  const cbs = onReady ? [onReady] : [];
  _pending.set(texPath, cbs);

  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    try {
      const geo = buildMergedExtrudedGeo(img);
      _geoCache.set(texPath, geo);
      const list = _pending.get(texPath) || [];
      _pending.delete(texPath);
      for (const fn of list) { try { fn(geo); } catch {} }
    } catch {
      _pending.delete(texPath);
    }
  };
  img.onerror = () => { _pending.delete(texPath); };
  img.src = texPath;
  return null;
}

// Tek draw-call'lık önbellekli 3D ekstrüzyonlu eşya Mesh'i döndürür (asla paylaşılan geometriyi dispose etme!)
export function createExtrudedItemMesh(texPath, scale = 1.0) {
  const placeholder = new THREE.BufferGeometry();
  const mesh = new THREE.Mesh(placeholder, _sharedItemMat);
  mesh.scale.setScalar(scale);
  mesh.userData.sharedGeo = true;
  mesh.userData.sharedMat = true;

  const cached = getExtrudedItemGeometry(texPath, (geo) => {
    if (mesh.geometry && mesh.geometry !== geo && !mesh.userData._geoAssigned) {
      try { mesh.geometry.dispose(); } catch {}
    }
    mesh.geometry = geo;
    mesh.userData._geoAssigned = true;
  });
  if (cached) {
    try { placeholder.dispose(); } catch {}
    mesh.geometry = cached;
    mesh.userData._geoAssigned = true;
  }
  return mesh;
}

// Paylaşılan kapalı 3D prizma Fener (Lantern) modeli — hem 1. şahıs hem 3. şahıs/MP elde net görünür!
let _lanternIronMat = null;
let _lanternDarkMat = null;
let _lanternGlowMat = null;

export function createLanternMesh(scale = 1.0) {
  if (!_lanternIronMat) {
    _lanternIronMat = new THREE.MeshLambertMaterial({ color: 0x3b4450 });
    _lanternDarkMat = new THREE.MeshLambertMaterial({ color: 0x262d36 });
    _lanternGlowMat = new THREE.MeshLambertMaterial({
      color: 0xffc65c,
      emissive: 0xff8c1a,
      emissiveIntensity: 0.72,
    });
  }
  const grp = new THREE.Group();
  const S = (1 / 16) * scale * 0.72; // elde temiz ve orantılı boyut

  const addPart = (w, h, d, x, y, z, mat) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w * S, h * S, d * S), mat);
    m.position.set(x * S, y * S, z * S);
    m.userData.sharedMat = true;
    grp.add(m);
  };

  // Alt demir taban (6x1x6)
  addPart(6, 1.2, 6, 0, -3.4, 0, _lanternDarkMat);
  // Parlayan sıcak cam çekirdek (5.2x5x5.2)
  addPart(5.2, 5.2, 5.2, 0, -0.2, 0, _lanternGlowMat);
  // 4 köşe demir dikme çubuğu (1.1x5.4x1.1)
  for (const sx of [-2.45, 2.45]) {
    for (const sz of [-2.45, 2.45]) {
      addPart(1.1, 5.4, 1.1, sx, -0.2, sz, _lanternIronMat);
    }
  }
  // Üst demir çerçeve (6x1x6) + üst kapak (4x1.8x4)
  addPart(6, 1.1, 6, 0, 2.9, 0, _lanternIronMat);
  addPart(4, 1.8, 4, 0, 4.3, 0, _lanternDarkMat);
  // Üst asma halkası (kapalı ince kemer)
  addPart(2.2, 0.7, 0.8, 0, 6.4, 0, _lanternIronMat);
  addPart(0.7, 1.4, 0.8, -0.8, 5.6, 0, _lanternIronMat);
  addPart(0.7, 1.4, 0.8, 0.8, 5.6, 0, _lanternIronMat);

  return grp;
}

// Paylaşılan 3D piksel kalınlıklı Meşale (Torch) modeli — hem 1. şahıs hem 3. şahıs/MP elde gerçekçi görünüm
let _torchWoodMat = null;
let _torchCharMat = null;
let _torchFlameOuterMat = null;
let _torchFlameCoreMat = null;

export function createTorchMesh(scale = 1.0) {
  if (!_torchWoodMat) {
    _torchWoodMat = new THREE.MeshLambertMaterial({ color: 0x8b6236 });
    _torchCharMat = new THREE.MeshLambertMaterial({ color: 0x3b2c1d });
    _torchFlameOuterMat = new THREE.MeshBasicMaterial({ color: 0xff8c1a, transparent: true, opacity: 0.92 });
    _torchFlameCoreMat = new THREE.MeshBasicMaterial({ color: 0xfff08a });
  }
  const grp = new THREE.Group();
  const S = (1 / 16) * scale;

  const add = (w, h, d, y, mat) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w * S, h * S, d * S), mat);
    m.position.y = y * S;
    m.userData.sharedMat = true;
    grp.add(m);
    return m;
  };

  // Ahşap sap (2x8x2 px)
  add(2.0, 8.0, 2.0, -1.0, _torchWoodMat);
  // Kömürlü uç (2.1x1.4x2.1 px)
  add(2.1, 1.4, 2.1, 3.6, _torchCharMat);
  // Parlayan alev (2.2x2.2x2.2 px dış + 1.3x1.3x1.3 px sıcak çekirdek)
  add(2.2, 2.2, 2.2, 5.0, _torchFlameOuterMat);
  add(1.3, 1.3, 1.3, 5.2, _torchFlameCoreMat);
  return grp;
}

// Elde tutulan Meşale: gerçek 16x16 meşale çiziminden (alev+sap) piksel ekstrüzyonlu model.
// NOT: textures/torch.png dosyası alevsiz sopa olduğu için atlas prosedürel çizimiyle aynı canvas kullanılır.
let _torchItemGeo = null;
function torchCanvasImage() {
  const c = document.createElement('canvas');
  c.width = c.height = 16;
  const g = c.getContext('2d');
  g.clearRect(0, 0, 16, 16);
  g.fillStyle = '#7a5a2e'; g.fillRect(7, 6, 2, 10); // sap
  g.fillStyle = '#5e421f'; g.fillRect(7, 6, 1, 10); // sap gölgesi
  g.fillStyle = '#3d2c12'; g.fillRect(7, 5, 2, 1);  // alev-sap birleşimi
  g.fillStyle = '#ff9d2e'; g.fillRect(6, 1, 4, 5);  // alev dış (turuncu)
  g.fillStyle = '#ffdf6b'; g.fillRect(6, 1, 4, 3);  // alev iç (sarı)
  g.fillStyle = '#fff6c8'; g.fillRect(7, 1, 2, 2);  // alev çekirdeği (beyaz-sarı)
  return c;
}
// MC blok modeli meşalesi: 2x10x2 px prizma gövde, yüzler meşale çiziminden dokulu (sap + alev)
let _torchPrismMat = null;
export function createTorchPrismMesh(scale = 1.0) {
  if (!_torchPrismMat) {
    const tex = new THREE.CanvasTexture(torchCanvasImage());
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    tex.colorSpace = THREE.SRGBColorSpace;
    _torchPrismMat = new THREE.MeshLambertMaterial({ map: tex });
  }
  const g = new THREE.BoxGeometry(2 / 16, 10 / 16, 2 / 16);
  const uv = g.attributes.uv;
  const FACE_RECT = {
    0: [7 / 16, 0, 9 / 16, 15 / 16],        // +x yan: sap sütunu + alev (üst kenar şeffaf satıra denk gelmez)
    1: [7 / 16, 0, 9 / 16, 15 / 16],        // -x yan
    2: [6 / 16, 13 / 16, 10 / 16, 15 / 16], // +y üst: alev çekirdeği (satır 1-3)
    3: [7 / 16, 0, 9 / 16, 1 / 16],         // -y alt: sap ucu
    4: [7 / 16, 0, 9 / 16, 15 / 16],        // +z ön
    5: [7 / 16, 0, 9 / 16, 15 / 16],        // -z arka
  };
  for (let f = 0; f < 6; f++) {
    const [u0, v0, u1, v1] = FACE_RECT[f];
    for (let k = 0; k < 4; k++) {
      const o = f * 4 + k;
      uv.setXY(o, u0 + (u1 - u0) * uv.getX(o), v0 + (v1 - v0) * uv.getY(o));
    }
  }
  uv.needsUpdate = true;
  const mesh = new THREE.Mesh(g, _torchPrismMat);
  mesh.scale.setScalar(scale);
  mesh.userData.sharedMat = true;
  return mesh;
}

export function createTorchItemMesh(scale = 0.55) {
  if (!_torchItemGeo) _torchItemGeo = buildMergedExtrudedGeo(torchCanvasImage());
  const mesh = new THREE.Mesh(_torchItemGeo, _sharedItemMat);
  mesh.scale.setScalar(scale);
  mesh.userData.sharedGeo = true;
  mesh.userData.sharedMat = true;
  return mesh;
}

// Paylaşılan 3D Kalkan (Shield — MC 1.21.1: 12x22x1 ahşap gövde + metal çerçeve + arka tutamak)
let _shieldFaceMat = null;
let _shieldWoodMat = null;
let _shieldIronMat = null;

export function createShieldMesh(scale = 1.0) {
  if (!_shieldFaceMat) {
    const loader = new THREE.TextureLoader();
    const tex = loader.load('textures/shield_base.png');
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    tex.colorSpace = THREE.SRGBColorSpace;
    _shieldFaceMat = new THREE.MeshLambertMaterial({ map: tex });
    _shieldWoodMat = new THREE.MeshLambertMaterial({ color: 0x8f6b43 });
    _shieldIronMat = new THREE.MeshLambertMaterial({ color: 0xa6adb8 });
  }
  const grp = new THREE.Group();
  const S = (1 / 16) * scale;
  const plateGeo = new THREE.BoxGeometry(12 * S, 22 * S, 1.2 * S);
  const uv = plateGeo.attributes.uv;
  const u0 = 1 / 64, u1 = 13 / 64, v1 = 1 - 1 / 64, v0 = 1 - 23 / 64;
  for (let f = 0; f < 6; f++) {
    const o = f * 4;
    uv.setXY(o + 0, u0, v1);
    uv.setXY(o + 1, u1, v1);
    uv.setXY(o + 2, u0, v0);
    uv.setXY(o + 3, u1, v0);
  }
  uv.needsUpdate = true;
  const plate = new THREE.Mesh(plateGeo, [_shieldIronMat, _shieldIronMat, _shieldIronMat, _shieldIronMat, _shieldFaceMat, _shieldWoodMat]);
  plate.userData.sharedMat = true;
  const handle = new THREE.Mesh(new THREE.BoxGeometry(2 * S, 6 * S, 3.4 * S), _shieldWoodMat);
  handle.position.set(0, 0, -2.3 * S);
  handle.userData.sharedMat = true;
  grp.add(plate, handle);
  return grp;
}

// Paylaşılan 3D Ok (Arrow — MC 1.21.1: ahşap gövde + metal uç + arkada 45° çapraz tüyler)
let _arrowShaftGeo = null, _arrowTipGeo = null, _arrowFeatherGeo = null;
let _arrowShaftMat = null, _arrowTipMat = null, _arrowFeatherMat = null;

export function createArrowMesh(scale = 1.0) {
  if (!_arrowShaftGeo) {
    _arrowShaftGeo = new THREE.BoxGeometry(0.055, 0.055, 0.86);
    _arrowTipGeo = new THREE.BoxGeometry(0.11, 0.11, 0.14);
    _arrowFeatherGeo = new THREE.PlaneGeometry(0.24, 0.24);
    _arrowShaftMat = new THREE.MeshLambertMaterial({ color: 0x8b6236 });
    _arrowTipMat = new THREE.MeshLambertMaterial({ color: 0xbec5cf });
    _arrowFeatherMat = new THREE.MeshLambertMaterial({ color: 0xf4f4f0, side: THREE.DoubleSide });
  }
  const grp = new THREE.Group();
  const shaft = new THREE.Mesh(_arrowShaftGeo, _arrowShaftMat);
  shaft.userData.sharedGeo = true; shaft.userData.sharedMat = true;
  const tip = new THREE.Mesh(_arrowTipGeo, _arrowTipMat);
  tip.position.z = 0.44;
  tip.userData.sharedGeo = true; tip.userData.sharedMat = true;
  const f1 = new THREE.Mesh(_arrowFeatherGeo, _arrowFeatherMat);
  f1.position.z = -0.34; f1.rotation.y = Math.PI * 0.5; f1.rotation.x = Math.PI * 0.25;
  f1.userData.sharedGeo = true; f1.userData.sharedMat = true;
  const f2 = new THREE.Mesh(_arrowFeatherGeo, _arrowFeatherMat);
  f2.position.z = -0.34; f2.rotation.y = Math.PI * 0.5; f2.rotation.x = -Math.PI * 0.25;
  f2.userData.sharedGeo = true; f2.userData.sharedMat = true;
  grp.add(shaft, tip, f1, f2);
  if (scale !== 1.0) grp.scale.setScalar(scale);
  return grp;
}
