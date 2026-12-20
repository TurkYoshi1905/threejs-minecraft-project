import * as THREE from 'three';
import { BLOCKS, BED_COLORS } from '../world/blocks.js';

// Tüm blok texture'larını tek atlas'ta birleştirir.
// Neden: chunk başına 10 draw call yerine 2 draw call (opaque + transparent).
// Atlas: dinamik grid (varsayılan 16x16, 256 tile kapasitesi).
const TILE = 16;

function collectTextureNames() {
  const names = new Set();
  for (const b of Object.values(BLOCKS)) {
    if (b.all) names.add(b.all);
    if (b.top) names.add(b.top);
    if (b.side) names.add(b.side);
    if (b.bottom) names.add(b.bottom);
    if (b.front) names.add(b.front);
    if (b.frontL) names.add(b.frontL);
    if (b.frontR) names.add(b.frontR);
    if (b.backL) names.add(b.backL);
    if (b.backR) names.add(b.backR);
    if (b.topL) names.add(b.topL);
    if (b.topR) names.add(b.topR);
    if (b.bottomL) names.add(b.bottomL);
    if (b.bottomR) names.add(b.bottomR);
  }
  names.add('furnace_front_on'); // yanık fırın ağzı
  names.add('chest_latch');      // sandık 3D kilit dokusu
  names.add('chest_icon');       // envanter/hotbar için kilitli Faithful 1.21.1 sandık ön yüzü
  names.add('bed_top_head');
  names.add('bed_top_foot');
  names.add('bed_side_head');
  names.add('bed_side_foot');
  names.add('bed_end_head');
  names.add('bed_end_foot');
  names.add('bed_icon');
  // 16 renk yatak: kırmızı dışındaki renkler için <renk> önekli tile'lar
  for (const c of BED_COLORS) {
    if (c.key === 'red') continue;
    for (const part of ['top_head', 'top_foot', 'side_head', 'side_foot', 'end_head', 'end_foot', 'icon']) {
      names.add(`bed_${c.key}_${part}`);
    }
  }
  names.add('barrel_top_open');
  names.add('lantern_iron');
  names.add('lantern_glow');
  names.add('iron_bar_metal');
  return [...names];
}

function placeholderImage(name) {
  const c = document.createElement('canvas');
  c.width = c.height = TILE;
  const g = c.getContext('2d');
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  g.fillStyle = '#' + (h & 0xffffff).toString(16).padStart(6, '0');
  g.fillRect(0, 0, TILE, TILE);
  g.fillStyle = 'rgba(0,0,0,0.25)';
  g.fillRect(0, 0, TILE, 4); g.fillRect(0, 12, TILE, 4);
  return c;
}

// Prosedürel dokular (dosyasız bloklar: çalışma masası)
function plankBase(g) {
  g.fillStyle = '#a0824f'; g.fillRect(0, 0, 16, 16);
  g.fillStyle = '#8a6c40';
  for (let y = 3; y < 16; y += 4) g.fillRect(0, y, 16, 1);
  g.fillStyle = '#b5935c';
  for (let y = 0; y < 16; y += 4) g.fillRect(0, y, 16, 1);
  // tahta aralıkları
  g.fillStyle = 'rgba(0,0,0,0.35)';
  g.fillRect(5, 0, 1, 16); g.fillRect(11, 0, 1, 16);
}
function proceduralTile(name) {
  if (!['crafting_table_top', 'crafting_table_side', 'torch', 'chest_front', 'chest_front_l', 'chest_front_r', 'chest_side', 'chest_top', 'lantern_iron', 'lantern_glow', 'iron_bar_metal'].includes(name)) return null;
  const c = document.createElement('canvas');
  c.width = c.height = TILE;
  const g = c.getContext('2d');
  if (name === 'lantern_iron') {
    g.fillStyle = '#333842'; g.fillRect(0, 0, 16, 16);
    g.fillStyle = '#474e5c'; g.fillRect(1, 1, 14, 14);
    g.fillStyle = '#252930'; g.fillRect(0, 0, 16, 2); g.fillRect(0, 14, 16, 2);
    g.fillStyle = '#5a6375'; g.fillRect(3, 3, 4, 2); g.fillRect(9, 10, 4, 2);
    return c;
  }
  if (name === 'lantern_glow') {
    g.fillStyle = '#ff9824'; g.fillRect(0, 0, 16, 16);
    g.fillStyle = '#ffca42'; g.fillRect(2, 2, 12, 12);
    g.fillStyle = '#fff1a8'; g.fillRect(4, 4, 8, 8);
    g.fillStyle = '#ffffff'; g.fillRect(6, 6, 4, 4);
    return c;
  }
  if (name === 'iron_bar_metal') {
    g.fillStyle = '#585e68'; g.fillRect(0, 0, 16, 16);
    g.fillStyle = '#7b8391'; g.fillRect(2, 0, 4, 16); g.fillRect(10, 0, 3, 16);
    g.fillStyle = '#3b4048'; g.fillRect(0, 0, 2, 16); g.fillRect(14, 0, 2, 16);
    g.fillStyle = '#9aa3b2'; g.fillRect(3, 2, 2, 4); g.fillRect(3, 10, 2, 4);
    return c;
  }
  if (name === 'torch') {
    // MC düzeni: alev üstte (0-5), sap altta (6-15), 2px genişlikte ortalı.
    // NOT: repodaki block/torch.png alevsiz bozuk geldiği için dosya değil bu çizim kullanılır.
    g.clearRect(0, 0, 16, 16);
    g.fillStyle = '#7a5a2e'; g.fillRect(7, 6, 2, 10); // sap
    g.fillStyle = '#5e421f'; g.fillRect(7, 6, 1, 10); // sap gölgesi
    g.fillStyle = '#3d2c12'; g.fillRect(7, 5, 2, 1);  // alev-sap birleşimi
    g.fillStyle = '#ff9d2e'; g.fillRect(6, 1, 4, 5);  // alev dış (turuncu)
    g.fillStyle = '#ffdf6b'; g.fillRect(6, 1, 4, 3);  // alev iç (sarı)
    g.fillStyle = '#fff6c8'; g.fillRect(7, 1, 2, 2);  // alev çekirdeği (beyaz-sarı)
    return c;
  }
  if (name === 'crafting_table_top') {
    plankBase(g);
    g.strokeStyle = '#4a3418'; g.lineWidth = 2;
    g.strokeRect(1, 1, 14, 14); // koyu çerçeve
    g.strokeStyle = '#6b4c22'; g.lineWidth = 1;
    g.beginPath(); g.moveTo(8, 2); g.lineTo(8, 14); g.moveTo(2, 8); g.lineTo(14, 8); g.stroke(); // ızgara izi
    g.fillStyle = '#5b5b5b'; g.fillRect(2, 2, 2, 2); g.fillRect(12, 12, 2, 2); // alet başları hissi
  } else if (name === 'chest_front') {
    // Tek sandık ön yüzü: 16x16, orta dikey çizgili iki panel
    g.fillStyle = '#8a6d3b'; g.fillRect(0, 0, 16, 16); // gövde
    g.fillStyle = '#6b4f2f';
    g.fillRect(0, 0, 16, 3);   // üst kenar
    g.fillRect(0, 13, 16, 3);  // alt kenar
    g.fillRect(0, 0, 3, 16);   // sol kenar
    g.fillRect(13, 0, 3, 16);  // sağ kenar
    g.fillStyle = '#5c3e1e'; g.fillRect(7, 0, 2, 16);   // orta dikey çizgi
    g.fillStyle = '#a0824f'; g.fillRect(2, 2, 5, 6);    // sol panel üst
    g.fillRect(2, 8, 5, 6);    // sol panel alt
    g.fillRect(9, 2, 5, 6);    // sağ panel üst
    g.fillRect(9, 8, 5, 6);    // sağ panel alt
    g.fillStyle = '#3e2a13';
    g.fillRect(2, 7, 5, 1); g.fillRect(9, 7, 5, 1);     // panel ayraç
    g.fillRect(3, 3, 1, 1); g.fillRect(12, 3, 1, 1);    // kilit/niş
    g.fillRect(3, 12, 1, 1); g.fillRect(12, 12, 1, 1);
  } else if (name === 'chest_front_l') {
    // Çift sandık sol yarı ön yüzü
    g.fillStyle = '#8a6d3b'; g.fillRect(0, 0, 16, 16);
    g.fillStyle = '#6b4f2f';
    g.fillRect(0, 0, 16, 3);   // üst kenar
    g.fillRect(0, 13, 16, 3);  // alt kenar
    g.fillRect(0, 0, 3, 16);   // sol kenar
    g.fillStyle = '#5c3e1e'; g.fillRect(13, 0, 3, 16);  // orta dikey çizgi (sağda)
    g.fillStyle = '#a0824f'; g.fillRect(2, 2, 5, 6);    // sol panel üst
    g.fillRect(2, 8, 5, 6);    // sol panel alt
    g.fillStyle = '#3e2a13';
    g.fillRect(2, 7, 5, 1);    // panel ayraç
    g.fillRect(3, 3, 1, 1); g.fillRect(3, 12, 1, 1);    // kilit/niş
  } else if (name === 'chest_front_r') {
    // Çift sandık sağ yarı ön yüzü
    g.fillStyle = '#8a6d3b'; g.fillRect(0, 0, 16, 16);
    g.fillStyle = '#6b4f2f';
    g.fillRect(0, 0, 16, 3);   // üst kenar
    g.fillRect(0, 13, 16, 3);  // alt kenar
    g.fillRect(13, 0, 3, 16);  // sağ kenar
    g.fillStyle = '#5c3e1e'; g.fillRect(0, 0, 3, 16);   // orta dikey çizgi (solda)
    g.fillStyle = '#a0824f'; g.fillRect(9, 2, 5, 6);    // sağ panel üst
    g.fillRect(9, 8, 5, 6);    // sağ panel alt
    g.fillStyle = '#3e2a13';
    g.fillRect(9, 7, 5, 1);    // panel ayraç
    g.fillRect(12, 3, 1, 1); g.fillRect(12, 12, 1, 1);  // kilit/niş
  } else if (name === 'chest_side') {
    // Sandık yan yüzü
    g.fillStyle = '#8a6d3b'; g.fillRect(0, 0, 16, 16);
    g.fillStyle = '#6b4f2f';
    g.fillRect(0, 0, 16, 3);   // üst kenar
    g.fillRect(0, 13, 16, 3);  // alt kenar
    g.fillRect(0, 0, 3, 16);   // kenar
    g.fillRect(13, 0, 3, 16);  // kenar
    g.fillStyle = '#a0824f'; g.fillRect(5, 6, 6, 4);    // orta panel
    g.fillStyle = '#3e2a13'; g.fillRect(5, 10, 6, 1);   // ayraç
  } else if (name === 'chest_top') {
    // Sandık üst yüzü
    g.fillStyle = '#a0824f'; g.fillRect(0, 0, 16, 16);
    g.fillStyle = '#8a6d3b';
    g.fillRect(0, 0, 16, 2);   // ön kenar
    g.fillRect(0, 14, 16, 2);  // arka kenar
    g.fillRect(0, 0, 2, 16);   // sol kenar
    g.fillRect(14, 0, 2, 16);  // sağ kenar
    g.fillStyle = '#6b4f2f';
    g.fillRect(4, 4, 8, 8);    // orta bölüm
    g.fillStyle = '#3e2a13';
    g.fillRect(6, 2, 4, 1); g.fillRect(6, 13, 4, 1);    // detay
    g.fillRect(2, 6, 1, 4); g.fillRect(13, 6, 1, 4);
  }
  return c;
}

// Faithful 1.21.1 entity/chest/normal*.png dokularından kusursuz tek/çift sandık yüzleri üretir.
let chestSheetsPromise = null;
function loadChestSheets() {
  if (!chestSheetsPromise) {
    const loader = new THREE.TextureLoader();
    const loadOne = (p) => loader.loadAsync(p).then((t) => t.image).catch(() => null);
    chestSheetsPromise = Promise.all([
      loadOne('textures/entity/chest/normal.png'),
      loadOne('textures/entity/chest/normal_left.png'),
      loadOne('textures/entity/chest/normal_right.png'),
    ]).then(([normal, left, right]) => ({ normal, left, right }));
  }
  return chestSheetsPromise;
}

// 14x14 veya 15x14 sandık yüzünü 16x16 atlas tile'ına piksel netliğinde çizer.
function sliceChestFace(img, sx, sy, sw, sh, flipX = false) {
  const c = document.createElement('canvas');
  c.width = c.height = TILE;
  const g = c.getContext('2d');
  g.imageSmoothingEnabled = false;
  if (flipX) {
    g.translate(TILE, 0);
    g.scale(-1, 1);
  }
  g.drawImage(img, sx, sy, sw, sh, 0, 0, TILE, TILE);
  return c;
}

// 5px kapak + 9px gövde = 14px yüksekliğindeki sandık ön/arka/yan yüzünü birebir MC 1.21.1 oranında birleştirir.
function sliceChestSide(img, lidX, lidY, baseX, baseY, w, flipX = false) {
  const tmp = document.createElement('canvas');
  tmp.width = w; tmp.height = 14;
  const tg = tmp.getContext('2d');
  tg.imageSmoothingEnabled = false;
  tg.drawImage(img, lidX, lidY, w, 5, 0, 0, w, 5);
  tg.drawImage(img, baseX, baseY + 1, w, 9, 0, 5, w, 9);

  const c = document.createElement('canvas');
  c.width = c.height = TILE;
  const g = c.getContext('2d');
  g.imageSmoothingEnabled = false;
  if (flipX) {
    g.translate(TILE, 0);
    g.scale(-1, 1);
  }
  g.drawImage(tmp, 0, 0, w, 14, 0, 0, TILE, TILE);
  return c;
}

// Envanter/hotbar için kilitli Faithful 1.21.1 sandık ön yüzü (normal.png + (1,1,2,4) kilit)
function buildChestIconFromNormal(normal) {
  const tmp = document.createElement('canvas');
  tmp.width = 14; tmp.height = 14;
  const tg = tmp.getContext('2d');
  tg.imageSmoothingEnabled = false;
  tg.drawImage(normal, 42, 14, 14, 5, 0, 0, 14, 5);
  tg.drawImage(normal, 42, 34, 14, 9, 0, 5, 14, 9);
  // Demir kilit tam ortada (x=6..8, y=3..7)
  tg.drawImage(normal, 1, 1, 2, 4, 6, 3, 2, 4);

  const c = document.createElement('canvas');
  c.width = c.height = TILE;
  const g = c.getContext('2d');
  g.imageSmoothingEnabled = false;
  g.drawImage(tmp, 0, 0, 14, 14, 0, 0, TILE, TILE);
  return c;
}

async function buildChestTileFromEntity(name) {
  const { normal, left, right } = await loadChestSheets();
  if (!normal) return null;
  if (name === 'chest_icon') return buildChestIconFromNormal(normal);
  if (name === 'chest_latch') return sliceChestFace(normal, 1, 1, 2, 4);
  if (name === 'chest_top') return sliceChestFace(normal, 28, 0, 14, 14);
  if (name === 'chest_bottom') return sliceChestFace(normal, 14, 19, 14, 14);
  if (name === 'chest_front') return sliceChestSide(normal, 42, 14, 42, 33, 14);
  if (name === 'chest_side') return sliceChestSide(normal, 0, 14, 0, 33, 14);

  // Piksel-doğrulanmış MC 1.21.1 çift sandık UV eşlemesi (sıfır siyah orta dikiş):
  // normal_left front: sol kenar siyah, sağ kenar dikişsiz -> front_l (izleyici solu)
  // normal_right front: sol kenar dikişsiz, sağ kenar siyah -> front_r (izleyici sağı)
  if (left && right) {
    if (name === 'chest_front_l') return sliceChestSide(left, 43, 14, 43, 33, 15);
    if (name === 'chest_front_r') return sliceChestSide(right, 43, 14, 43, 33, 15);
    if (name === 'chest_back_l') return sliceChestSide(left, 14, 14, 14, 33, 15);
    if (name === 'chest_back_r') return sliceChestSide(right, 14, 14, 14, 33, 15);
    // Üst ve alt yüz: normal.png'den iç 1px siyah kenarlık kırpılarak %100 dikişsiz birleşim
    if (name === 'chest_top_l') return sliceChestFace(normal, 28, 0, 13, 14);
    if (name === 'chest_top_r') return sliceChestFace(normal, 29, 0, 13, 14);
    if (name === 'chest_bottom_l') return sliceChestFace(normal, 14, 19, 13, 14);
    if (name === 'chest_bottom_r') return sliceChestFace(normal, 15, 19, 13, 14);
  }
  return null;
}

// Çim blok yan yüzü: grass_block_side.png + Plains (#91BD59) boyalı grass_block_side_overlay.png
async function compositeGrassSide(baseImg) {
  try {
    const ovTex = await new THREE.TextureLoader().loadAsync('textures/grass_block_side_overlay.png');
    const ov = ovTex.image;
    if (!ov) return baseImg;
    const w = baseImg.width || TILE, h = baseImg.height || TILE;
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d');
    g.imageSmoothingEnabled = false;
    g.drawImage(baseImg, 0, 0, w, h);

    // Overlay'i Plains çimen rengi (#91BD59) ile çarp (grass_block_top ile %100 birebir ton)
    const oc = document.createElement('canvas');
    oc.width = w; oc.height = h;
    const og = oc.getContext('2d');
    og.imageSmoothingEnabled = false;
    og.drawImage(ov, 0, 0, w, h);
    const idata = og.getImageData(0, 0, w, h);
    const d = idata.data;
    const tr = 145 / 255, tg = 189 / 255, tb = 89 / 255;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] === 0) continue;
      d[i] = Math.round(d[i] * tr);
      d[i + 1] = Math.round(d[i + 1] * tg);
      d[i + 2] = Math.round(d[i + 2] * tb);
    }
    og.putImageData(idata, 0, 0);
    g.drawImage(oc, 0, 0);
    return c;
  } catch {
    return baseImg;
  }
}

// Faithful 1.21.1 entity/bed/<renk>.png (64x64) dokularından yatak yüzleri üretir.
// İsim biçimi: bed_top_head (kırmızı, eski) veya bed_<renk>_top_head / bed_<renk>_icon.
const bedSheetCache = new Map();
function loadBedSheet(colorKey) {
  const key = colorKey || 'red';
  if (!bedSheetCache.has(key)) {
    bedSheetCache.set(key, new THREE.TextureLoader().loadAsync(`textures/entity/bed/${key}.png`)
      .then((t) => t.image)
      .catch(() => (key === 'red' ? null : loadBedSheet('red'))));
  }
  return bedSheetCache.get(key);
}
function parseBedTileName(name) {
  // bed_<key...> -> renk anahtarı + parça ayrıştır. Eski kırmızı isimlerde renk yok.
  for (const c of BED_COLORS) {
    const pre = `bed_${c.key}_`;
    if (name.startsWith(pre)) return { color: c.key, part: name.slice(pre.length) };
  }
  if (name === 'bed_icon') return { color: 'red', part: 'icon' };
  return { color: 'red', part: name.startsWith('bed_') ? name.slice(4) : name };
}

async function buildBedTileFromEntity(name) {
  const { color, part } = parseBedTileName(name);
  const img = await loadBedSheet(color);
  if (!img) return null;
  const name2 = 'bed_' + part; // aşağıdaki eski dallar 'bed_<parça>' adlarıyla çalışır
  const c = document.createElement('canvas');
  c.width = c.height = TILE;
  const g = c.getContext('2d');
  g.imageSmoothingEnabled = false;
  // MC 1.21.1 entity/bed/red.png (64x64):
  // Head top: (6, 6, 16, 16) -> üstte beyaz yastık (y=6..12), altta kırmızı battaniye (y=12..22)
  // Foot top: (6, 28, 16, 16) -> kırmızı battaniye
  // Head side (sol): (0, 6, 6, 16) -> x=0 ahşap alt kenar, x=5 üst yorgan/yastık kenarı; y=6..12 beyaz yastık, y=12..22 kırmızı
  // Foot side (sol): (0, 28, 6, 16) -> x=0 ahşap alt kenar, x=5 üst yorgan kenarı
  // Head end: (6, 0, 16, 6) -> y=0 ahşap alt kenar, y=5 üst yastık kenarı
  // Foot end: (22, 22, 16, 6) -> y=22 ahşap alt kenar, y=27 üst yorgan kenarı
  if (name2 === 'bed_top_head') { g.drawImage(img, 6, 6, 16, 16, 0, 0, 16, 16); return c; }
  if (name2 === 'bed_top_foot') { g.drawImage(img, 6, 28, 16, 16, 0, 0, 16, 16); return c; }
  if (name2 === 'bed_side_head') {
    // -90° döndür: x=5 (üst yastık/battaniye) -> y=0 (ÜST), x=0 (ahşap çerçeve) -> y=16 (ALT);
    // y=6 (yastık ucu) -> x=0 (SOL), y=22 (battaniye/orta birleşim) -> x=16 (SAĞ).
    g.save(); g.translate(0, 16); g.rotate(-Math.PI / 2);
    g.drawImage(img, 0, 6, 6, 16, 0, 0, 16, 16); g.restore(); return c;
  }
  if (name2 === 'bed_side_foot') {
    g.save(); g.translate(0, 16); g.rotate(-Math.PI / 2);
    g.drawImage(img, 0, 28, 6, 16, 0, 0, 16, 16); g.restore(); return c;
  }
  if (name2 === 'bed_end_head') {
    // Dikey ters çevir: ahşap çerçeve ALTTA, beyaz yastık ÜSTTE
    g.save(); g.translate(0, 16); g.scale(1, -1);
    g.drawImage(img, 6, 0, 16, 6, 0, 0, 16, 16); g.restore(); return c;
  }
  if (name2 === 'bed_end_foot') {
    // Dikey ters çevir: ahşap çerçeve ALTTA, kırmızı yorgan ÜSTTE
    g.save(); g.translate(0, 16); g.scale(1, -1);
    g.drawImage(img, 22, 22, 16, 6, 0, 0, 16, 16); g.restore(); return c;
  }
  if (name2 === 'bed_icon') {
    // Temiz & keskin MC 1.21.1 yatak ikonu: ahşap taban/bacaklar + kendi renginde yorgan/yastık (kalın koyu çerçeve yok!)
    g.clearRect(0, 0, TILE, TILE);
    // İki meşe ayak (altta) + koyu ahşap iç gölge
    g.fillStyle = '#8b6a3c';
    g.fillRect(1, 11, 2, 3);
    g.fillRect(13, 11, 2, 3);
    g.fillStyle = '#6e522d';
    g.fillRect(1, 13, 2, 1);
    g.fillRect(13, 13, 2, 1);
    // Ahşap taban çerçevesi
    g.fillStyle = '#9c7844';
    g.fillRect(1, 9, 14, 2);
    g.fillStyle = '#755830';
    g.fillRect(1, 10, 14, 1);
    // Yatak üst yüzü: sol 6px yastık, sağ 8px battaniye (sheet'in gerçek renginden)
    g.drawImage(img, 6, 6, 16, 12, 1, 4, 6, 5);
    g.drawImage(img, 6, 28, 16, 16, 7, 4, 8, 5);
    // Ön üst hafif ışık & alt kenar gölgesi (MC derinlik hissi)
    g.fillStyle = 'rgba(255,255,255,0.16)';
    g.fillRect(1, 4, 14, 1);
    g.fillStyle = 'rgba(0,0,0,0.22)';
    g.fillRect(1, 8, 14, 1);
    return c;
  }
  return null;
}

async function loadImage(name) {
  // Sandık dokuları önce Faithful 1.21.1 entity/chest/ sheet'lerinden üretilir (dikişsiz çift sandık!)
  if (name.startsWith('chest_')) {
    const chestTile = await buildChestTileFromEntity(name);
    if (chestTile) return { image: chestTile, usedName: name };
  }
  if (name.startsWith('bed_')) {
    const bedTile = await buildBedTileFromEntity(name);
    if (bedTile) return { image: bedTile, usedName: name };
  }
  // Sıra: gerçek dosya (Faithful 1.21.1) -> prosedürel fallback -> placeholder.
  const tryNames = [name];
  for (const n of tryNames) {
    try {
      const tex = await new THREE.TextureLoader().loadAsync(`textures/${n}.png`);
      if (tex.image) {
        const img = tex.image;
        if (n === 'grass_block_side') {
          const comp = await compositeGrassSide(img);
          return { image: comp, usedName: n };
        }
        // Animasyonlu şerit (water_still 16x512): sadece ilk 16x16 frame
        if (img.height > img.width) {
          const c = document.createElement('canvas');
          c.width = c.height = TILE;
          c.getContext('2d').drawImage(img, 0, 0, img.width, img.width, 0, 0, TILE, TILE);
          return { image: c, usedName: n };
        }
        return { image: img, usedName: n };
      }
    } catch { /* devam */ }
  }
  const proc = proceduralTile(name);
  if (proc) return { image: proc, usedName: name };
  return { image: placeholderImage(name), usedName: name };
}

export async function buildAtlas() {
  const names = collectTextureNames();
  // Dinamik atlas boyutu: tüm dokuları taşmadan barındıracak kapasite (en az 16x16 = 256 tile)
  const count = names.length;
  const cols = Math.max(16, Math.ceil(Math.sqrt(count)));
  const rows = Math.max(16, Math.ceil(count / cols));
  // Gutter: her tile'ın etrafına 4px kenar-piksel tekrarı. Vanilla MC de mip'li
  // atlasında pay bırakır; mipmap küçültmelerinde komşu tile sızmasını bitirir.
  const GUT = 4, CELL = TILE + GUT * 2;
  const canvas = document.createElement('canvas');
  canvas.width = cols * CELL;
  canvas.height = rows * CELL;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;

  const uvMap = {}; // texName -> {u0,v0,u1,v1} (0..1, flipY=true uyumlu)
  const loaded = await Promise.all(names.map(loadImage));

  loaded.forEach(({ image }, i) => {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const dx = col * CELL + GUT, dy = row * CELL + GUT;
    const iw = image.width || TILE, ih = image.height || TILE;
    ctx.drawImage(image, 0, 0, iw, ih, dx, dy, TILE, TILE);
    // kenarları gutter'a kopyala (sol/sağ sütun, üst/alt satır, 4 köşe)
    ctx.drawImage(canvas, dx, dy, 1, TILE, dx - GUT, dy, GUT, TILE);
    ctx.drawImage(canvas, dx + TILE - 1, dy, 1, TILE, dx + TILE, dy, GUT, TILE);
    ctx.drawImage(canvas, dx, dy, TILE, 1, dx, dy - GUT, TILE, GUT);
    ctx.drawImage(canvas, dx, dy + TILE - 1, TILE, 1, dx, dy + TILE, TILE, GUT);
    ctx.drawImage(canvas, dx, dy, 1, 1, dx - GUT, dy - GUT, GUT, GUT);
    ctx.drawImage(canvas, dx + TILE - 1, dy, 1, 1, dx + TILE, dy - GUT, GUT, GUT);
    ctx.drawImage(canvas, dx, dy + TILE - 1, 1, 1, dx - GUT, dy + TILE, GUT, GUT);
    ctx.drawImage(canvas, dx + TILE - 1, dy + TILE - 1, 1, 1, dx + TILE, dy + TILE, GUT, GUT);
    const name = names[i];
    // Canvas satırı üstten, UV v'si alttan: dönüştür (sadece 16px iç bölge)
    const u0 = (col * CELL + GUT) / canvas.width;
    const u1 = (col * CELL + GUT + TILE) / canvas.width;
    const v1 = 1 - (row * CELL + GUT) / canvas.height;
    const v0 = 1 - (row * CELL + GUT + TILE) / canvas.height;
    // Gutter zaten kenar piksellerini 4px dışarı tekrarladığı için
    // tam (0..1) piksel sınırları kullanılır (bloklar arası dikiş/çerçeve çizgisi kalmaz, MC gibi tam birleşik olur).
    uvMap[name] = { u0, v0, u1, v1 };
  });

  const texture = new THREE.CanvasTexture(canvas);
  // Vanilla MC: yakında keskin (Nearest büyütme), uzakta mipmap (MC: GL_NEAREST_MIPMAP_LINEAR)
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.colorSpace = THREE.SRGBColorSpace;

  // fallback isimleri de map'e ekle (eski kayıt uyumu)
  uvMap['stone'] ??= uvMap['cobblestone'];

  return { texture, uvMap, canvas };
}

export function faceTextureName(id, dir, facing = 0, code = 0) {
  const b = BLOCKS[id];
  if (!b) return 'stone';
  if (b.all) return b.all;
  // Sandık: kod = dbl*4+face (0 tek, 1 sol, 2 sağ). py/ny kontrolünden ÖNCE gelmeli!
  if (b.chest) {
    const face = code % 4, dbl = Math.floor(code / 4) % 3;
    const FDIR = ['pz', 'nz', 'px', 'nx'];
    const BDIR = ['nz', 'pz', 'nx', 'px'];
    if (dir === 'py') return dbl === 1 ? (b.topL || b.top) : dbl === 2 ? (b.topR || b.top) : b.top;
    if (dir === 'ny') return dbl === 1 ? (b.bottomL || b.bottom) : dbl === 2 ? (b.bottomR || b.bottom) : b.bottom;
    if (dir === (FDIR[face] || 'pz')) return dbl === 1 ? (b.frontL || b.front) : dbl === 2 ? (b.frontR || b.front) : b.front;
    if (dir === (BDIR[face] || 'nz')) return dbl === 1 ? (b.backL || b.side) : dbl === 2 ? (b.backR || b.side) : b.side;
    return b.side;
  }
  if (dir === 'py') return b.top;
  if (dir === 'ny') return b.bottom;
  if (b.furnace) {
    const FDIR = ['pz', 'nz', 'px', 'nx'];
    return dir === (FDIR[facing] || 'pz') ? (id === 24 ? 'furnace_front_on' : b.front) : b.side;
  }
  // Kapı: tüm yüzler (ön, arka, yan) için oak_door_bottom / oak_door_top
  if (b.door) {
    return b.all;
  }
  return b.side;
}
