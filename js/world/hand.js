import * as THREE from 'three';
import { BLOCKS, faceTextureName, BED_COLORS } from './blocks.js';
import { ITEMS } from './items.js';
import { getActiveSkinUrl, getSkinSlim, loadPixelTexture } from '../core/skins.js?v=9';
import { createExtrudedItemMesh, createLanternMesh, createTorchPrismMesh, createShieldMesh } from '../core/itemMeshCache.js';

// MC 1.21.1 Birinci Şahıs Oyuncu Eli & Elde Tutulan Eşya (Viewmodel).
// Ayrı sahne + clearDepth() ile çizildiği için asla blokların/duvarların içine girmez.

const TINTS = {
  grass_block_top: [145 / 255, 189 / 255, 89 / 255],
  oak_leaves: [119 / 255, 171 / 255, 47 / 255],
  birch_leaves: [128 / 255, 167 / 255, 85 / 255],
  spruce_leaves: [97 / 255, 153 / 255, 97 / 255],
};

// Steve sağ kol UV eşlemesi (64x64 steve.png -> sağ kol (40,16), 4x12x4)
function steveArmGeometry(w, h, d, u, v, tw = 64, th = 64, scale = 1 / 16) {
  const g = new THREE.BoxGeometry(w * scale, h * scale, d * scale);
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
  setFaceUV(0, u + d + w, v + d, d, h);
  setFaceUV(1, u,         v + d, d, h);
  setFaceUV(2, u + d,     v,     w, d);
  setFaceUV(3, u + d + w, v,     w, d);
  setFaceUV(4, u + d,     v + d, w, h);
  setFaceUV(5, u + d + w + d, v + d, w, h);
  g.attributes.uv.needsUpdate = true;
  return g;
}

// 16x16 eşya dokusundan MC 1.21.1 tarzı 3D kalınlaştırılmış (extruded pixel) mesh üretir
function buildExtrudedItemMesh(img) {
  const w = Math.min(32, img.width || 16);
  const h = Math.min(32, img.height || 16);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(img, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h).data;

  const isOpaquePx = (x, y) => {
    if (x < 0 || y < 0 || x >= w || y >= h) return false;
    return data[(y * w + x) * 4 + 3] > 20;
  };

  const pos = [], nor = [], col = [], idx = [];
  const depth = 1 / 16;
  const pxW = 1 / w, pxH = 1 / h;

  const pushFace = (p0, p1, p2, p3, n, r, g, b) => {
    const base = pos.length / 3;
    pos.push(...p0, ...p1, ...p2, ...p3);
    nor.push(...n, ...n, ...n, ...n);
    col.push(r, g, b, r, g, b, r, g, b, r, g, b);
    idx.push(base, base + 1, base + 2, base + 2, base + 3, base);
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      if (data[o + 3] <= 20) continue;
      // sRGB -> linear yaklaşımı (vertexColors için doğru parlaklık)
      const r = Math.pow(data[o] / 255, 2.2);
      const g = Math.pow(data[o + 1] / 255, 2.2);
      const b = Math.pow(data[o + 2] / 255, 2.2);

      const x0 = x * pxW - 0.5, x1 = (x + 1) * pxW - 0.5;
      const y1 = 0.5 - y * pxH, y0 = 0.5 - (y + 1) * pxH;
      const z0 = -depth * 0.5, z1 = depth * 0.5;

      // Ön (+Z) ve Arka (-Z)
      pushFace([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], r, g, b);
      pushFace([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], r * 0.85, g * 0.85, b * 0.85);

      // Sadece dış kenarlarda yan yüzler
      if (!isOpaquePx(x - 1, y)) pushFace([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], r * 0.8, g * 0.8, b * 0.8);
      if (!isOpaquePx(x + 1, y)) pushFace([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], r * 0.8, g * 0.8, b * 0.8);
      if (!isOpaquePx(x, y - 1)) pushFace([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], r, g, b);
      if (!isOpaquePx(x, y + 1)) pushFace([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], r * 0.65, g * 0.65, b * 0.65);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  return new THREE.Mesh(geo, mat);
}

// Elde tutulan 3D blok modeli (atlas UV + biyom rengi + Yatak/Basamak/Merdiven/Meşale özel 3D modeller)
function makeAtlasBox(w, h, d, texName, atlas) {
  const g = new THREE.BoxGeometry(w, h, d);
  const rect = atlas.uvMap[texName] || atlas.uvMap['stone'];
  const uv = g.attributes.uv;
  for (let f = 0; f < 6; f++) {
    const o = f * 4;
    uv.setXY(o + 0, rect.u0, rect.v1);
    uv.setXY(o + 1, rect.u1, rect.v1);
    uv.setXY(o + 2, rect.u0, rect.v0);
    uv.setXY(o + 3, rect.u1, rect.v0);
  }
  uv.needsUpdate = true;
  const mat = new THREE.MeshLambertMaterial({ map: atlas.texture, alphaTest: 0.5 });
  return new THREE.Mesh(g, mat);
}

function buildHeldBlockMesh(id, atlas) {
  const b = BLOCKS[id];
  if (!b) return null;

  // Meşale (Torch): MC blok modeli gibi dokulu 3D prizma (2x10x2 px sap + alevli üst); poz holder'da verilir
  if (id === 21) {
    return createTorchPrismMesh(0.55);
  }

  // Fidanlar (296-299), Yabani Çimen (295), Merdiven (197), Demir Parmaklık (108): elde ince 2D piksel ekstrüzyonlu eşya!
  if (b.crossPlant || b.ladder || b.bars) {
    const texName = b.all || 'oak_sapling';
    const m = createExtrudedItemMesh(`textures/${texName}.png`, 0.56);
    m.rotation.set(0.06, -0.42, 0.08);
    return m;
  }

  // Yatak (tüm renkler): elde gerçek 3D minyatür yatak (renkli örtü + beyaz yastık + 4 ahşap bacak)
  if (b.bed) {
    const woolName = `${(BED_COLORS[b.bedColor] || BED_COLORS[14]).key}_wool`;
    const grp = new THREE.Group();
    const blanket = makeAtlasBox(0.30, 0.11, 0.36, woolName, atlas);
    blanket.position.set(0, 0.04, 0.09);
    const pillow = makeAtlasBox(0.30, 0.11, 0.18, 'white_wool', atlas);
    pillow.position.set(0, 0.04, -0.18);
    const frame = makeAtlasBox(0.30, 0.04, 0.54, 'oak_planks', atlas);
    frame.position.set(0, -0.035, -0.00);
    grp.add(blanket, pillow, frame);
    for (const [lx, lz] of [[-0.12, -0.24], [0.12, -0.24], [-0.12, 0.24], [0.12, 0.24]]) {
      const leg = makeAtlasBox(0.05, 0.07, 0.05, 'oak_planks', atlas);
      leg.position.set(lx, -0.09, lz);
      grp.add(leg);
    }
    return grp;
  }

  // Halı (Carpet): ince 1/16 düz kare
  if (b.carpet) {
    const m = makeAtlasBox(0.42, 0.04, 0.42, b.all || 'white_wool', atlas);
    m.position.y = -0.14;
    return m;
  }

  // Çit (Fence): 2 dikey direk + 2 yatay çıta (MC 1.21.1 elde tutma modeli)
  if (b.fence) {
    const grp = new THREE.Group();
    const texName = b.all || 'oak_planks';
    const p1 = makeAtlasBox(0.11, 0.42, 0.11, texName, atlas);
    p1.position.set(-0.12, 0, 0);
    const p2 = makeAtlasBox(0.11, 0.42, 0.11, texName, atlas);
    p2.position.set(0.12, 0, 0);
    const r1 = makeAtlasBox(0.32, 0.07, 0.06, texName, atlas);
    r1.position.set(0, 0.08, 0);
    const r2 = makeAtlasBox(0.32, 0.07, 0.06, texName, atlas);
    r2.position.set(0, -0.07, 0);
    grp.add(p1, p2, r1, r2);
    return grp;
  }

  // Çit Kapısı (Fence Gate): elde minyatür çit kapısı
  if (b.gate) {
    const grp = new THREE.Group();
    const texName = b.all || 'oak_planks';
    const p1 = makeAtlasBox(0.08, 0.36, 0.08, texName, atlas);
    p1.position.set(-0.16, 0, 0);
    const p2 = makeAtlasBox(0.08, 0.36, 0.08, texName, atlas);
    p2.position.set(0.16, 0, 0);
    const bar = makeAtlasBox(0.28, 0.22, 0.06, texName, atlas);
    bar.position.set(0, 0.02, 0);
    grp.add(p1, p2, bar);
    return grp;
  }

  // Fener (Lantern): temiz, kapalı 3D prizma fener modeli (kırık/boş küp değil!)
  if (b.lantern) {
    return createLanternMesh(1.0);
  }

  // Tabela (Sign): elde 3D piksel kalınlıklı tabela eşyası
  if (b.sign) {
    const m = createExtrudedItemMesh(`textures/${b.icon || 'oak_sign'}.png`, 0.56);
    m.rotation.set(0.06, -0.45, 0.08);
    return m;
  }

  // Yarım Basamak (Slab): elde gerçek yarım yükseklikli 3D basamak
  if (b.slab) {
    const m = makeAtlasBox(0.42, 0.21, 0.42, b.all || 'stone', atlas);
    m.position.y = -0.08;
    return m;
  }

  // Merdiven (Stairs): elde gerçek L-şekilli 3D merdiven
  if (b.stair) {
    const grp = new THREE.Group();
    const bot = makeAtlasBox(0.42, 0.21, 0.42, b.all || 'stone', atlas);
    bot.position.y = -0.105;
    const top = makeAtlasBox(0.42, 0.21, 0.21, b.all || 'stone', atlas);
    top.position.set(0, 0.105, -0.105);
    grp.add(bot, top);
    return grp;
  }

  const g = new THREE.BoxGeometry(0.42, 0.42, 0.42);
  // BoxGeometry yüz sırası: px, nx, py, ny, pz, nz
  const dirs = ['px', 'nx', 'py', 'ny', 'pz', 'nz'];
  const uv = g.attributes.uv;
  const colors = new Float32Array(24 * 3);
  for (let f = 0; f < 6; f++) {
    const tex = (id === 27 && dirs[f] === 'pz') ? 'chest_icon' : faceTextureName(id, dirs[f], 0, 0);
    const rect = atlas.uvMap[tex] || atlas.uvMap['stone'];
    const tint = TINTS[tex] || [1, 1, 1];
    const o = f * 4;
    uv.setXY(o + 0, rect.u0, rect.v1);
    uv.setXY(o + 1, rect.u1, rect.v1);
    uv.setXY(o + 2, rect.u0, rect.v0);
    uv.setXY(o + 3, rect.u1, rect.v0);
    for (let k = 0; k < 4; k++) {
      colors[(o + k) * 3 + 0] = tint[0];
      colors[(o + k) * 3 + 1] = tint[1];
      colors[(o + k) * 3 + 2] = tint[2];
    }
  }
  uv.needsUpdate = true;
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const isTrans = b.sivi === true || id === 9;
  const mat = new THREE.MeshLambertMaterial({
    map: atlas.texture,
    vertexColors: true,
    alphaTest: isTrans ? 0 : 0.5,
    transparent: isTrans,
    opacity: isTrans ? 0.8 : 1,
  });
  return new THREE.Mesh(g, mat);
}

export class FirstPersonHand {
  constructor(atlas) {
    this.atlas = atlas;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.05, 10);

    // Viewmodel ışıkları (ana dünya gün/gece ışığı ile senkron)
    this.hemi = new THREE.HemisphereLight(0xe4f1ff, 0x5f7f4a, 1.0);
    this.dir = new THREE.DirectionalLight(0xfff6e0, 1.0);
    this.dir.position.set(1.5, 3, 2);
    this.scene.add(this.hemi, this.dir);

    this.pivot = new THREE.Group();
    this.scene.add(this.pivot);

    // Oyuncu sağ kolu (Steve / Alex / Özel Skin — canlı güncellenir)
    const steveTex = loadPixelTexture(getActiveSkinUrl());
    const armMat = new THREE.MeshLambertMaterial({ map: steveTex });
    const sleeveMat = new THREE.MeshLambertMaterial({ map: steveTex, alphaTest: 0.5, transparent: true });
    this._armMat = armMat;
    this._sleeveMat = sleeveMat;
    window.addEventListener('mc-skin-change', (ev) => {
      const nt = loadPixelTexture(ev.detail?.url || getActiveSkinUrl());
      this._armMat.map = nt;
      this._sleeveMat.map = nt;
      this._armMat.needsUpdate = true;
      this._sleeveMat.needsUpdate = true;
    });
    this.armGroup = new THREE.Group();
    const buildArmMeshes = (slim) => {
      while (this.armGroup.children.length) this.armGroup.remove(this.armGroup.children[0]);
      const aw = slim ? 3 : 4;
      const armMesh = new THREE.Mesh(steveArmGeometry(aw, 12, 4, 40, 16, 64, 64, 1 / 18), armMat);
      const sleeveMesh = new THREE.Mesh(steveArmGeometry(aw + 0.35, 12.35, 4.35, 40, 32, 64, 64, 1 / 18), sleeveMat);
      this.armGroup.add(armMesh, sleeveMesh);
    };
    buildArmMeshes(getSkinSlim());
    window.addEventListener('mc-skin-change', (ev) => {
      buildArmMeshes(typeof ev.detail?.slim === 'boolean' ? ev.detail.slim : getSkinSlim());
    });
    // MC 1.21.1 zarif sağ alt boş el perspektifi ve açısı
    this.armGroup.position.set(0.56, -0.56, -0.82);
    this.armGroup.rotation.set(0.72, 0.36, -0.34);

    this.itemHolder = new THREE.Group();
    this.pivot.add(this.armGroup, this.itemHolder);

    // Sol El (Offhand) görünümü: ekranın sol alt köşesi (Kalkan / Meşale / Blok / Eşya)
    this.offPivot = new THREE.Group();
    this.offHolder = new THREE.Group();
    this.offPivot.add(this.offHolder);
    this.scene.add(this.offPivot);
    this._offKey = 'empty';
    this._offEquipY = 0;
    this._offIsShield = false;
    this._mainIsShield = false;
    this._mainIsBow = false;
    this._bowStage = -1;

    this._blockCache = new Map();
    this._itemCache = new Map();
    this._loadingItems = new Set();
    this._currentKey = 'empty';
    this._activeMesh = null;
    this._isBlock = false;
    this._isTool = false;

    // Animasyon durumları
    this.swingT = 0;        // 0..1 savurma animasyonu
    this.swinging = false;
    this.equipY = 0;        // slot değişiminde aşağıdan kalkma
    this.bobPhase = 0;
    this.bobAmp = 0;
  }

  resize(w, h) {
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
  }

  triggerSwing() {
    this.swinging = true;
    this.swingT = 0;
  }

  setHeldSlot(slot) {
    let key = 'empty';
    if (slot && slot.id) key = (slot.kind === 'item' ? 'item:' : 'block:') + slot.id;
    if (key === this._currentKey) return;
    this._currentKey = key;
    const b = slot?.id ? BLOCKS[slot.id] : null;
    this.equipY = -0.35; // MC slot değişim animasyonu

    // Önceki elde tutulan mesh'i temizle
    while (this.itemHolder.children.length) {
      this.itemHolder.remove(this.itemHolder.children[0]);
    }
    this._activeMesh = null;
    this._isBlock = false;
    this._isTool = false;
    this._mainIsShield = false;
    this._mainIsBow = false;
    this._bowStage = -1;

    if (key === 'empty') {
      this.armGroup.visible = true;
      return;
    }

    // Kalkan (339): sağ elde 3D kalkan modeli (boşta küçük/alt köşe, bloklarken lerp ile kalkar)
    if (slot.kind === 'item' && slot.id === 339) {
      this.armGroup.visible = false;
      this._mainIsShield = true;
      const sh = createShieldMesh(0.42);
      this._activeMesh = sh;
      this.itemHolder.add(sh);
      this.itemHolder.position.set(0.52, -0.55, -0.80);
      this.itemHolder.rotation.set(0.04, -0.30, 0.05);
      this.itemHolder.scale.set(1, 1, 1);
      return;
    }

    // Yay (364): 3 germe aşaması destekli
    if (slot.kind === 'item' && slot.id === 364) {
      this.armGroup.visible = false;
      this._mainIsBow = true;
      this._isTool = true;
      this._setBowTexture(0);
      return;
    }

    if (slot.kind === 'block' && !(b?.door && !b.doorTop)) {
      this.armGroup.visible = false;
      this._isBlock = true;
      let mesh = this._blockCache.get(slot.id);
      if (!mesh) {
        mesh = buildHeldBlockMesh(slot.id, this.atlas);
        if (mesh) this._blockCache.set(slot.id, mesh);
      }
      if (mesh) {
        this._activeMesh = mesh;
        this.itemHolder.add(mesh);
        if (slot.id === 21) {
          // Meşale prizması elde: sap yumrukta, alev ucu yukarı-sol-ileri bakar (MC 1P tutuşu, ince sopa görünümü)
          this.itemHolder.position.set(0.42, -0.40, -0.72);
          this.itemHolder.rotation.set(-0.5, -0.9, 0.7);
          this.itemHolder.scale.set(1, 1, 1);
        } else if (slot.id === 215) {
          // Fener elde dik tutulur
          this.itemHolder.position.set(0.42, -0.34, -0.72);
          this.itemHolder.rotation.set(0.08, -0.3, 0.08);
          this.itemHolder.scale.set(1, 1, 1);
        } else {
          // MC 1.21.1 izometrik blok tutuşu
          this.itemHolder.position.set(0.46, -0.40, -0.78);
          this.itemHolder.rotation.set(0.12, Math.PI * 0.25, -0.05);
          this.itemHolder.scale.set(1, 1, 1);
        }
      }
      return;
    }

    // Eşya / Alet (veya kapı eşya ikonu)
    this.armGroup.visible = false;
    const itemDef = slot.kind === 'item' ? ITEMS[slot.id] : null;
    const texName = slot.kind === 'block' && b?.door && !b.doorTop ? `${b.doorWood || 'oak'}_door_item` : itemDef?.tex;
    if (!texName) { this.armGroup.visible = true; return; }
    this._isTool = !!itemDef?.tool;

    const placeItemMesh = (mesh) => {
      if (this._currentKey !== key) return;
      while (this.itemHolder.children.length) this.itemHolder.remove(this.itemHolder.children[0]);
      this._activeMesh = mesh;
      this.itemHolder.add(mesh);
      if (this._isTool) {
        // Kılıç/Kazma/Balta/Kürek: MC 1.21.1 klasik ileri-yukarı tutuş açısı
        this.itemHolder.position.set(0.46, -0.34, -0.72);
        this.itemHolder.rotation.set(-0.22, -Math.PI * 0.42, -0.18);
        this.itemHolder.scale.set(0.62, 0.62, 0.62);
      } else if (slot.kind === 'item' && (slot.id === 139 || slot.id === 140 || slot.id === 141)) {
        // Kova: yemek tutuşundan büyük, MC klasik kova tutuşu
        this.itemHolder.position.set(0.46, -0.36, -0.72);
        this.itemHolder.rotation.set(0.05, -Math.PI * 0.28, -0.1);
        this.itemHolder.scale.set(0.60, 0.60, 0.60);
      } else {
        // Yemek/Külçe/Kova/Eşya tutuşu
        this.itemHolder.position.set(0.44, -0.38, -0.72);
        this.itemHolder.rotation.set(0.05, -Math.PI * 0.28, -0.1);
        this.itemHolder.scale.set(0.48, 0.48, 0.48);
      }
    };

    if (this._itemCache.has(texName)) {
      placeItemMesh(this._itemCache.get(texName));
      return;
    }
    const mesh = createExtrudedItemMesh(`textures/${texName}.png`, 1.0);
    this._itemCache.set(texName, mesh);
    placeItemMesh(mesh);
  }

  _setBowTexture(stage) {
    if (stage === this._bowStage) return;
    this._bowStage = stage;
    const texName = stage <= 0 ? 'bow' : stage === 1 ? 'bow_pulling_0' : stage === 2 ? 'bow_pulling_1' : 'bow_pulling_2';
    while (this.itemHolder.children.length) this.itemHolder.remove(this.itemHolder.children[0]);
    let mesh = this._itemCache.get(texName);
    if (!mesh) {
      mesh = createExtrudedItemMesh(`textures/${texName}.png`, 1.0);
      this._itemCache.set(texName, mesh);
    }
    this._activeMesh = mesh;
    this.itemHolder.add(mesh);
    // Duruş (boşta/çekili) update() içinde bowCharge ile yumuşak lerp uygulanır.
    // bow_pulling_* dokuları oku zaten içerir; ayrı ok mesh'i eklenmez.
  }

  // Sol El (Offhand) eşyasını ekranın sol alt köşesinde göster (Kalkan / Meşale / Blok / Eşya)
  setOffhandSlot(slot) {
    let key = 'empty';
    if (slot && slot.id) key = (slot.kind === 'item' ? 'item:' : 'block:') + slot.id;
    if (key === this._offKey) return;
    this._offKey = key;
    this._offEquipY = -0.30;
    this._offIsShield = false;
    this._offIsBow = false;
    while (this.offHolder.children.length) this.offHolder.remove(this.offHolder.children[0]);
    if (key === 'empty') return;
    if (slot.kind === 'item' && slot.id === 339) {
      this._offIsShield = true;
      const sh = createShieldMesh(0.42);
      this.offHolder.add(sh);
      this.offHolder.position.set(-0.52, -0.55, -0.80);
      this.offHolder.rotation.set(0.04, 0.30, -0.05);
      this.offHolder.scale.set(1, 1, 1);
      return;
    }
    // Sol elde yay: çekme aşamaları + poz ana elle aynı mantıkla
    if (slot.kind === 'item' && slot.id === 364) {
      this._offIsBow = true;
      this._setOffBowTexture(0);
      return;
    }
    const b = slot.kind === 'block' ? BLOCKS[slot.id] : null;
    if (slot.kind === 'block' && !(b?.door && !b.doorTop)) {
      const mesh = buildHeldBlockMesh(slot.id, this.atlas);
      if (mesh) {
        this.offHolder.add(mesh);
        if (slot.id === 21) {
          // Meşale sol elde ayna poz (sap yumrukta, alev yukarı-sağ-ileri)
          this.offHolder.position.set(-0.42, -0.40, -0.72);
          this.offHolder.rotation.set(-0.5, 0.9, -0.7);
          this.offHolder.scale.set(1, 1, 1);
        } else if (slot.id === 215) {
          // Fener sol elde dik tutulur
          this.offHolder.position.set(-0.42, -0.34, -0.72);
          this.offHolder.rotation.set(0.08, 0.3, 0.08);
          this.offHolder.scale.set(1, 1, 1);
        } else {
          this.offHolder.position.set(-0.48, -0.40, -0.78);
          this.offHolder.rotation.set(0.10, -Math.PI * 0.25, 0.05);
          this.offHolder.scale.set(0.95, 0.95, 0.95);
        }
      }
      return;
    }
    const itemDef = slot.kind === 'item' ? ITEMS[slot.id] : null;
    const texName = slot.kind === 'block' && b?.door && !b.doorTop ? `${b.doorWood || 'oak'}_door_item` : itemDef?.tex;
    if (!texName) return;
    const mesh = createExtrudedItemMesh(`textures/${texName}.png`, 1.0);
    this.offHolder.add(mesh);
    if (itemDef?.tool) {
      // Aletler sol elde de alet tutuşuyla (ana elle aynı ölçek/açı)
      this.offHolder.position.set(-0.48, -0.34, -0.72);
      this.offHolder.rotation.set(-0.22, Math.PI * 0.42, -0.18);
      this.offHolder.scale.set(0.62, 0.62, 0.62);
    } else {
      this.offHolder.position.set(-0.46, -0.38, -0.74);
      this.offHolder.rotation.set(0.06, Math.PI * 0.30, 0.12);
      this.offHolder.scale.set(0.48, 0.48, 0.48);
    }
  }

  _setOffBowTexture(stage) {
    if (stage === this._offBowStage) return;
    this._offBowStage = stage;
    const texName = stage <= 0 ? 'bow' : stage === 1 ? 'bow_pulling_0' : stage === 2 ? 'bow_pulling_1' : 'bow_pulling_2';
    while (this.offHolder.children.length) this.offHolder.remove(this.offHolder.children[0]);
    let mesh = this._itemCache.get(texName);
    if (!mesh) {
      mesh = createExtrudedItemMesh(`textures/${texName}.png`, 1.0);
      this._itemCache.set(texName, mesh);
    }
    this.offHolder.add(mesh);
  }

  update(dt, state) {
    const { moveSpeed = 0, onGround = false, eating = false, blocking = false, bowCharge = 0, bowFromOffhand = false, sunIntensity = 1.0, hemiIntensity = 0.8 } = state;

    // Işık senkronizasyonu (gündüz parlak, gece loş)
    this.dir.intensity = Math.max(0.25, sunIntensity * 0.95);
    this.hemi.intensity = Math.max(0.4, hemiIntensity * 0.95);

    // Slot değişim kalkışı (MC hızı: ~0.15 sn'de yerine oturur, yumuşak sürünme yok)
    if (this.equipY < 0) this.equipY = Math.min(0, this.equipY + dt * 6.0);
    if (this._offEquipY < 0) this._offEquipY = Math.min(0, this._offEquipY + dt * 6.0);

    // Yay germe aşamaları (0: boşta, 1..3: pulling 0/1/2) — çeken ele uygulanır
    const bowStageN = bowCharge <= 0.01 ? 0 : bowCharge < 0.45 ? 1 : bowCharge < 0.88 ? 2 : 3;
    const bowActive = (this._mainIsBow && !bowFromOffhand) || (this._offIsBow && bowFromOffhand);
    if (this._mainIsBow && !bowFromOffhand) this._setBowTexture(bowStageN);
    if (this._offIsBow && bowFromOffhand) this._setOffBowTexture(bowStageN);

    // MC 1.21.1 yay duruşu: boşta sağ altta hafif eğik, çekilirken büyüyüp kalkar
    // ve ok yatay olarak nişangaha (sola) döner. Tek bir --bowT ile yumuşak geçiş.
    this._bowT = THREE.MathUtils.lerp(this._bowT || 0, bowActive && bowCharge > 0.01 ? 1 : 0, Math.min(1, dt * 16));
    const bt = this._bowT || 0;
    // Yay sprite'ı: kiriş-uç ekseni (1,-1), kiriş yönü (1,1), kavis (-1,-1).
    // Rz(-45°) ile uçlar dikeye, kiriş +X'e gelir; Ry(-90°) ile kiriş OYUNCUYA (+Z), kavis ileri (-Z) bakar.
    const _bowQ = new THREE.Quaternion(), _qa = new THREE.Quaternion(), _ax = new THREE.Vector3();
    const poseBow = (holder, side) => {
      holder.position.set(
        THREE.MathUtils.lerp(0.46 * side, 0.20 * side, bt),
        THREE.MathUtils.lerp(-0.30, -0.14, bt),
        THREE.MathUtils.lerp(-0.80, -0.70, bt));
      const lean = THREE.MathUtils.lerp(-0.30, -0.10, bt); // üst uç ileri
      const roll = THREE.MathUtils.lerp(0.28, 0.06, bt) * side; // üst uç ekran ortasına doğru
      _bowQ.setFromAxisAngle(_ax.set(0, 0, 1), -Math.PI * 0.25);
      _qa.setFromAxisAngle(_ax.set(0, 1, 0), -Math.PI * 0.5);
      _bowQ.premultiply(_qa);
      _qa.setFromAxisAngle(_ax.set(1, 0, 0), lean);
      _bowQ.premultiply(_qa);
      _qa.setFromAxisAngle(_ax.set(0, 0, 1), roll);
      _bowQ.premultiply(_qa);
      holder.quaternion.copy(_bowQ);
      holder.scale.setScalar(THREE.MathUtils.lerp(0.72, 0.78, bt));
    };
    if (this._mainIsBow && !bowFromOffhand) poseBow(this.itemHolder, 1);
    if (this._offIsBow && bowFromOffhand) poseBow(this.offHolder, -1);

    // Kalkan bloklama: yumuşak lerp ile kalkış (holder pozu boşta<->blok arasında)
    this._blkT = THREE.MathUtils.lerp(this._blkT || 0, blocking ? 1 : 0, Math.min(1, dt * 16));
    const blk = this._blkT;
    if (this._mainIsShield) {
      this.itemHolder.position.set(
        THREE.MathUtils.lerp(0.52, 0.04, blk),
        THREE.MathUtils.lerp(-0.55, -0.12, blk),
        THREE.MathUtils.lerp(-0.80, -0.68, blk));
      this.itemHolder.rotation.set(
        THREE.MathUtils.lerp(0.04, 0, blk),
        THREE.MathUtils.lerp(-0.30, -0.04, blk),
        THREE.MathUtils.lerp(0.05, 0, blk));
    }

    // Yürüme sallanması (view bobbing) — knockback ani hızı bob'a karışmaz (sönümlü hız)
    this._bobSpeedSm = THREE.MathUtils.lerp(this._bobSpeedSm || 0, Math.min(moveSpeed, 6), Math.min(1, dt * 4));
    const bobSpeed = this._bobSpeedSm;
    const targetAmp = onGround ? Math.min(1, bobSpeed / 5.5) : 0;
    this.bobAmp += (targetAmp - this.bobAmp) * Math.min(1, dt * 20);
    if (this.bobAmp > 0.01) this.bobPhase += dt * (7.5 + bobSpeed * 0.6);
    const bobX = Math.cos(this.bobPhase) * 0.03 * this.bobAmp;
    const bobY = Math.abs(Math.sin(this.bobPhase)) * 0.032 * this.bobAmp;

    // Savurma (swing) animasyonu
    let swX = 0, swY = 0, swZ = 0, swRotX = 0, swRotY = 0, swRotZ = 0;
    if (this.swinging) {
      this.swingT += dt * 6.0;
      if (this.swingT >= 1) {
        this.swingT = 0;
        this.swinging = false;
      } else {
        const s = Math.sin(this.swingT * Math.PI);
        const s2 = Math.sin(Math.sqrt(this.swingT) * Math.PI);
        swX = -0.22 * s2;
        swY = 0.08 * Math.sin(this.swingT * Math.PI * 2) - 0.08 * s;
        swZ = -0.14 * s;
        swRotX = -0.72 * s;
        swRotY = 0.45 * s2;
        swRotZ = 0.35 * s;
      }
    }

    // Yemek yeme & Yay germe ofsetleri (kalkan bloklama holder lerp'iyle yukarıda uygulanır)
    let eatX = 0, eatY = 0, eatZ = 0, eatRot = 0;
    let offBowX = 0, offBowY = 0, offBowZ = 0;
    if (eating) {
      const m = Math.sin(performance.now() * 0.025);
      eatX = -0.24; eatY = 0.06 + m * 0.035; eatZ = 0.14; eatRot = 0.25 + m * 0.12;
    } else if (bowCharge > 0.01 && (this._mainIsBow || this._offIsBow)) {
      const vib = bowCharge > 0.85 ? (Math.random() - 0.5) * 0.008 : 0;
      if (bowFromOffhand && this._offIsBow) {
        offBowX = 0.08 * bowCharge + vib;
        offBowY = 0.04 * bowCharge + vib;
        offBowZ = 0.12 * bowCharge;
      } else {
        eatX = -0.08 * bowCharge + vib;
        eatY = 0.04 * bowCharge + vib;
        eatZ = 0.12 * bowCharge;
      }
    }

    this.pivot.position.set(bobX + swX + eatX, -bobY + this.equipY + swY + eatY, swZ + eatZ);
    this.pivot.rotation.set(swRotX + eatRot, swRotY, swRotZ);

    // Sol El (Offhand) pozu + Sol-el kalkan bloklama lerp'i + yay çekme ofseti
    if (this._offIsShield) {
      this.offHolder.position.set(
        THREE.MathUtils.lerp(-0.52, -0.04, blk),
        THREE.MathUtils.lerp(-0.55, -0.12, blk),
        THREE.MathUtils.lerp(-0.80, -0.68, blk));
      this.offHolder.rotation.set(
        THREE.MathUtils.lerp(0.04, 0, blk),
        THREE.MathUtils.lerp(0.30, 0.04, blk),
        THREE.MathUtils.lerp(-0.05, 0, blk));
    }
    this.offPivot.position.set(-bobX + offBowX, -bobY + this._offEquipY + offBowY, offBowZ);
    this.offPivot.rotation.set(0, 0, 0);
  }

  render(renderer) {
    const prevAuto = renderer.autoClear;
    renderer.autoClear = false;
    renderer.clearDepth();
    renderer.render(this.scene, this.camera);
    renderer.autoClear = prevAuto;
  }
}
