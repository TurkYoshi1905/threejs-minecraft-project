import { BLOCKS, faceTextureName, BED_COLORS } from './blocks.js';

// Pure JS chunk mesher (Web Worker + Main Thread uyumlu, THREE.js bağımlılığı yok).
// Chunk başına 3 kova: op (opak + cutout yaprak/kapı/sandık), tr (cam/su/lav), em (meşale).

const FACES = [
  { dir: 'px', n: [1, 0, 0],  shade: 0.8, corners: [[1,0,1],[1,0,0],[1,1,0],[1,1,1]] },
  { dir: 'nx', n: [-1, 0, 0], shade: 0.8, corners: [[0,0,0],[0,0,1],[0,1,1],[0,1,0]] },
  { dir: 'py', n: [0, 1, 0],  shade: 1.0, corners: [[0,1,1],[1,1,1],[1,1,0],[0,1,0]] },
  { dir: 'ny', n: [0, -1, 0], shade: 0.5, corners: [[0,0,0],[1,0,0],[1,0,1],[0,0,1]] },
  { dir: 'pz', n: [0, 0, 1],  shade: 0.7, corners: [[0,0,1],[1,0,1],[1,1,1],[0,1,1]] },
  { dir: 'nz', n: [0, 0, -1], shade: 0.7, corners: [[1,0,0],[0,0,0],[0,1,0],[1,1,0]] },
];
const FACE_UV = [[0,0],[1,0],[1,1],[0,1]];

// Biyom/tint renkleri (Minecraft 1.21.1 Java doğrulanmış değerler)
const TINTS = {
  grass_block_top: [145 / 255, 189 / 255, 89 / 255],  // #91BD59
  oak_leaves: [119 / 255, 171 / 255, 47 / 255],       // #77AB2F
  birch_leaves: [128 / 255, 167 / 255, 85 / 255],     // #80A755
  spruce_leaves: [97 / 255, 153 / 255, 97 / 255],     // #619961
  water_still: [63 / 255, 118 / 255, 228 / 255],      // #3F76E4
  water_flow: [63 / 255, 118 / 255, 228 / 255],       // #3F76E4
  short_grass: [124 / 255, 189 / 255, 107 / 255],     // #7CBD6B biyom yeşili yabani ot
};
const WHITE = [1, 1, 1];

// Hızlı opaklık tablosu (Uint16 blok ID aralığı: 0..65535)
const OPAQUE_LUT = new Uint8Array(65536);
for (let i = 0; i < 65536; i++) {
  const b = BLOCKS[i];
  OPAQUE_LUT[i] = (i !== 0 && b && !b.saydam) ? 1 : 0;
}
function isOpaqueFast(id) {
  return id >= 0 && id < 65536 ? OPAQUE_LUT[id] === 1 : true;
}

// Sıvı yardımcıları (saf fonksiyon, sim.js'ten bağımsız worker-güvenli)
function fluidTypeFast(id) {
  if (id === 16 || (id >= 88 && id <= 94)) return 1; // su
  if (id === 87 || (id >= 95 && id <= 97)) return 2; // lav
  return 0;
}
function fluidHeightFast(id) {
  if (id === 16 || id === 87) return 14 / 16; // kaynak: 14/16
  if (id >= 88 && id <= 94) {
    const lv = id - 87; // 1..7
    return Math.max(2 / 16, (14 - lv * 1.7) / 16);
  }
  if (id >= 95 && id <= 97) {
    const lv = id - 94; // 1..3
    return Math.max(2 / 16, (14 - lv * 3.8) / 16);
  }
  return 0;
}

function chestCode(st) {
  if (!st) return 0;
  return (((st.dbl | 0) % 3) * 4) + ((st.face | 0) & 3);
}

// Otomatik CCW sarım doğrulamalı quad ekleyici (ters yüz / inside-out hatası imkansız).
function pushQuad(bucket, p0, p1, p2, p3, n, uvs, cr, cg, cb) {
  const base = bucket.pos.length / 3;
  const len = Math.hypot(n[0], n[1], n[2]) || 1;
  const nx = n[0] / len, ny = n[1] / len, nz = n[2] / len;
  // (p1 - p0) x (p2 - p0) . n < 0 ise sarım ters demektir -> üçgen sırasını çevir
  const ax = p1[0] - p0[0], ay = p1[1] - p0[1], az = p1[2] - p0[2];
  const bx = p2[0] - p0[0], by = p2[1] - p0[1], bz = p2[2] - p0[2];
  const cx = ay * bz - az * by;
  const cy = az * bx - ax * bz;
  const cz = ax * by - ay * bx;
  const flip = (cx * nx + cy * ny + cz * nz) < 0;

  const pts = [p0, p1, p2, p3];
  for (let i = 0; i < 4; i++) {
    const v = pts[i];
    bucket.pos.push(v[0], v[1], v[2]);
    bucket.nor.push(nx, ny, nz);
    bucket.uv.push(uvs[i][0], uvs[i][1]);
    bucket.col.push(cr, cg, cb);
  }
  if (flip) {
    bucket.idx.push(base, base + 3, base + 2, base + 2, base + 1, base);
  } else {
    bucket.idx.push(base, base + 1, base + 2, base + 2, base + 3, base);
  }
}

// Yeniden kullanılabilir gökyüzü ışık tamponu (her remesh'te yeni Float32Array ayırmaz)
let sharedColBlocked = null;
function getColBlockedBuffer(worldHeight) {
  const need = 16 * 16 * worldHeight;
  if (!sharedColBlocked || sharedColBlocked.length !== need) {
    sharedColBlocked = new Float32Array(need);
  }
  return sharedColBlocked;
}

// MC 1.21.1 3D Meşale: 2/16 x 10/16 x 2/16 prizma, torch.png'den tam piksel kırpmalı UV
function addTorch(bucket, wx, y, wz, rect, facing = 0) {
  // facing: 0 yerde, 1:+z duvara, 2:-z duvara, 3:+x duvara, 4:-x duvara
  const TD = { 1: [0, 0, 1], 2: [0, 0, -1], 3: [1, 0, 0], 4: [-1, 0, 0] };
  const sd = TD[facing] || [0, 0, 0];
  const wallMount = facing >= 1 && facing <= 4;
  // Duvar meşalesi: taban duvara TAM yapışık (7/16 -> dış kenar 16/16, sıfır boşluk!), üstü duvardan dışa ~22.5° eğimli
  const baseOx = wallMount ? sd[0] * (7.0 / 16) : 0;
  const baseOz = wallMount ? sd[2] * (7.0 / 16) : 0;
  const topOx = wallMount ? sd[0] * (3.2 / 16) : 0;
  const topOz = wallMount ? sd[2] * (3.2 / 16) : 0;
  const y0 = y + (wallMount ? 3.2 / 16 : 0);
  const y1 = y0 + 10 / 16;

  const bx0 = wx + 7 / 16 + baseOx, bx1 = wx + 9 / 16 + baseOx;
  const bz0 = wz + 7 / 16 + baseOz, bz1 = wz + 9 / 16 + baseOz;
  const tx0 = wx + 7 / 16 + topOx,  tx1 = wx + 9 / 16 + topOx;
  const tz0 = wz + 7 / 16 + topOz,  tz1 = wz + 9 / 16 + topOz;

  const B00 = [bx0, y0, bz0], B10 = [bx1, y0, bz0], B11 = [bx1, y0, bz1], B01 = [bx0, y0, bz1];
  const T00 = [tx0, y1, tz0], T10 = [tx1, y1, tz0], T11 = [tx1, y1, tz1], T01 = [tx0, y1, tz1];

  const du = rect.u1 - rect.u0, dv = rect.v1 - rect.v0;
  const uA = rect.u0 + du * (7 / 16), uB = rect.u0 + du * (9 / 16);
  const vBot = rect.v0, vTop = rect.v0 + dv * (10 / 16);
  const vHead0 = rect.v0 + dv * (8 / 16), vHead1 = rect.v0 + dv * (10 / 16);
  const vBase0 = rect.v0, vBase1 = rect.v0 + dv * (2 / 16);

  const sideUV = [[uA, vBot], [uB, vBot], [uB, vTop], [uA, vTop]];
  const topUV  = [[uA, vHead0], [uB, vHead0], [uB, vHead1], [uA, vHead1]];
  const botUV  = [[uA, vBase0], [uB, vBase0], [uB, vBase1], [uA, vBase1]];

  // 4 yan yüz + üst alev kapağı + alt taban
  pushQuad(bucket, B01, B11, T11, T01, [0, 0, 1], sideUV, 1, 1, 1);
  pushQuad(bucket, B10, B00, T00, T10, [0, 0, -1], sideUV, 1, 1, 1);
  pushQuad(bucket, B11, B10, T10, T11, [1, 0, 0], sideUV, 1, 1, 1);
  pushQuad(bucket, B00, B01, T01, T00, [-1, 0, 0], sideUV, 1, 1, 1);
  pushQuad(bucket, T01, T11, T10, T00, [0, 1, 0], topUV, 1, 1, 1);
  if (wallMount) {
    pushQuad(bucket, B00, B10, B11, B01, [0, -1, 0], botUV, 0.85, 0.85, 0.85);
  }
}

// MC 1.21.1 Kapı: 3/16 kalınlık, doğru CCW sarım, z-fighting'siz taban, doğru üst/kenar UV
const DOOR_N = [[0, 0, 1], [0, 0, -1], [1, 0, 0], [-1, 0, 0]];
function addDoor(bucket, wx, y, wz, rect, face, open, hinge, isTop, isBottom, belowOpaque, light) {
  const n = DOOR_N[face & 3] || DOOR_N[0];
  const t = [-n[2], 0, n[0]];
  const shadeMain = Math.abs(n[0]) > 0 ? 0.82 : 0.74;
  const shadeEdge = Math.abs(n[0]) > 0 ? 0.74 : 0.82;
  const hh = 1.5 / 16; // toplam 3/16 kalınlık
  const du = (rect.u1 - rect.u0) * (3 / 16);
  const dv = (rect.v1 - rect.v0) * (3 / 16);
  const yBot = isBottom && !belowOpaque ? y + 0.002 : y;

  let C00, C10, C11, C01, T00, T10, T11, T01, nFront, nSide;
  if (!open) {
    const cx = wx + 0.5, cz = wz + 0.5;
    C00 = [cx - t[0] * 0.5 - n[0] * hh, yBot, cz - t[2] * 0.5 - n[2] * hh];
    C10 = [cx + t[0] * 0.5 - n[0] * hh, yBot, cz + t[2] * 0.5 - n[2] * hh];
    C11 = [cx + t[0] * 0.5 + n[0] * hh, yBot, cz + t[2] * 0.5 + n[2] * hh];
    C01 = [cx - t[0] * 0.5 + n[0] * hh, yBot, cz - t[2] * 0.5 + n[2] * hh];
    nFront = n;
    nSide = t;
  } else {
    const hs = hinge < 0 ? -1 : 1;
    const hx = wx + 0.5 + t[0] * (0.5 - hh) * hs;
    const hz = wz + 0.5 + t[2] * (0.5 - hh) * hs;
    const dx = -n[0], dz = -n[2];
    C00 = [hx - t[0] * hh, yBot, hz - t[2] * hh];
    C01 = [hx + t[0] * hh, yBot, hz + t[2] * hh];
    C11 = [hx + dx + t[0] * hh, yBot, hz + dz + t[2] * hh];
    C10 = [hx + dx - t[0] * hh, yBot, hz + dz - t[2] * hh];
    nFront = t;
    nSide = [dx, 0, dz];
  }
  T00 = [C00[0], y + 1, C00[2]];
  T10 = [C10[0], y + 1, C10[2]];
  T11 = [C11[0], y + 1, C11[2]];
  T01 = [C01[0], y + 1, C01[2]];

  const sM = shadeMain * light;
  const sE = shadeEdge * light;

  // Ön yüz (+nFront)
  pushQuad(bucket, C01, C11, T11, T01, nFront,
    [[rect.u0, rect.v0], [rect.u1, rect.v0], [rect.u1, rect.v1], [rect.u0, rect.v1]], sM, sM, sM);
  // Arka yüz (-nFront)
  pushQuad(bucket, C10, C00, T00, T10, [-nFront[0], 0, -nFront[2]],
    [[rect.u1, rect.v0], [rect.u0, rect.v0], [rect.u0, rect.v1], [rect.u1, rect.v1]], sM, sM, sM);
  // Sol kenar (-nSide)
  pushQuad(bucket, C00, C01, T01, T00, [-nSide[0], 0, -nSide[2]],
    [[rect.u0, rect.v0], [rect.u0 + du, rect.v0], [rect.u0 + du, rect.v1], [rect.u0, rect.v1]], sE, sE, sE);
  // Sağ kenar (+nSide)
  pushQuad(bucket, C11, C10, T10, T11, nSide,
    [[rect.u1 - du, rect.v0], [rect.u1, rect.v0], [rect.u1, rect.v1], [rect.u1 - du, rect.v1]], sE, sE, sE);
  // Üst kapak (+y) — sadece üst yarı (id 26), dokunun ÜST şeridinden (v1-dv..v1)
  if (isTop) {
    const sT = 1.0 * light;
    pushQuad(bucket, T00, T01, T11, T10, [0, 1, 0],
      [[rect.u0, rect.v1 - dv], [rect.u0, rect.v1], [rect.u1, rect.v1], [rect.u1, rect.v1 - dv]], sT, sT, sT);
  }
  // Alt kapak (-y) — sadece alt yarıda ve altta opak blok yoksa (z-fighting önlenir)
  if (isBottom && !belowOpaque) {
    const sB = 0.5 * light;
    pushQuad(bucket, C01, C00, C10, C11, [0, -1, 0],
      [[rect.u0, rect.v0], [rect.u0, rect.v0 + dv], [rect.u1, rect.v0 + dv], [rect.u1, rect.v0]], sB, sB, sB);
  }
}

// MC 1.21.1 3D Sandık: 14/16 x 14/16 x 14/16 (çift sandıkta bitişik kenar dikişsiz birleşir) + 3D kilit
function addChest(bucket, wx, y, wz, uvMap, st, light) {
  const face = st ? (st.face & 3) : 0; // 0:+z, 1:-z, 2:+x, 3:-x
  const dbl = st ? (st.dbl | 0) : 0;   // 0 tek, 1 sol yarı (viewer's left), 2 sağ yarı (viewer's right)
  const cc = chestCode(st);
  const pad = 1 / 16;

  // Bitişik kenarın (seam) yönü:
  // face 0 (+z): sol(-X) dbl=1, sağ(+X) dbl=2 -> dbl=1'in +X kenarı seam, dbl=2'nin -X kenarı seam
  // face 1 (-z): sol(+X) dbl=1, sağ(-X) dbl=2 -> dbl=1'in -X kenarı seam, dbl=2'nin +X kenarı seam
  // face 2 (+x): sol(+Z) dbl=1, sağ(-Z) dbl=2 -> dbl=1'in -Z kenarı seam, dbl=2'nin +Z kenarı seam
  // face 3 (-x): sol(-Z) dbl=1, sağ(+Z) dbl=2 -> dbl=1'in +Z kenarı seam, dbl=2'nin -Z kenarı seam
  let skipDir = null;
  if (dbl === 1) skipDir = ['px', 'nx', 'nz', 'pz'][face];
  else if (dbl === 2) skipDir = ['nx', 'px', 'pz', 'nz'][face];

  const x0 = wx + (skipDir === 'nx' ? 0 : pad);
  const x1 = wx + (skipDir === 'px' ? 1 : 1 - pad);
  const z0 = wz + (skipDir === 'nz' ? 0 : pad);
  const z1 = wz + (skipDir === 'pz' ? 1 : 1 - pad);
  const y0 = y;
  const y1 = y + 14 / 16;

  const boxFaces = [
    { dir: 'px', n: [1, 0, 0],  shade: 0.8, p: [[x1,y0,z1],[x1,y0,z0],[x1,y1,z0],[x1,y1,z1]] },
    { dir: 'nx', n: [-1, 0, 0], shade: 0.8, p: [[x0,y0,z0],[x0,y0,z1],[x0,y1,z1],[x0,y1,z0]] },
    { dir: 'py', n: [0, 1, 0],  shade: 1.0, p: [[x0,y1,z1],[x1,y1,z1],[x1,y1,z0],[x0,y1,z0]] },
    { dir: 'ny', n: [0, -1, 0], shade: 0.5, p: [[x0,y0,z0],[x1,y0,z0],[x1,y0,z1],[x0,y0,z1]] },
    { dir: 'pz', n: [0, 0, 1],  shade: 0.7, p: [[x0,y0,z1],[x1,y0,z1],[x1,y1,z1],[x0,y1,z1]] },
    { dir: 'nz', n: [0, 0, -1], shade: 0.7, p: [[x1,y0,z0],[x0,y0,z0],[x0,y1,z0],[x1,y1,z0]] },
  ];

  // Üst/alt yüz UV rotasyonu: çift sandıkta topL/topR 4 yönde de dikişsiz birleşir.
  // face 0 (+z): 0°, face 1 (-z): 180°, face 2 (+x): 270°, face 3 (-x): 90°
  const TOP_ROT = [0, 2, 3, 1][face];
  for (const f of boxFaces) {
    if (f.dir === skipDir) continue;
    const tex = faceTextureName(27, f.dir, 0, cc);
    const rect = uvMap[tex] || uvMap['chest_side'] || uvMap['stone'];
    const uvs = [];
    for (let i = 0; i < 4; i++) {
      const idx = (f.dir === 'py' || f.dir === 'ny') ? (i + TOP_ROT) & 3 : i;
      const [fu, fv] = FACE_UV[idx];
      uvs.push([rect.u0 + (rect.u1 - rect.u0) * fu, rect.v0 + (rect.v1 - rect.v0) * fv]);
    }
    const s = f.shade * light;
    pushQuad(bucket, f.p[0], f.p[1], f.p[2], f.p[3], f.n, uvs, s, s, s);
  }

  // 3D Demir Kilit (2/16 x 4/16 x 1/16): tek sandıkta ortada, çift sandıkta birleşim yerinin tam ortasında
  const lRect = uvMap['chest_latch'] || uvMap['iron_block'] || uvMap['stone'];
  const lUV = [[lRect.u0, lRect.v0], [lRect.u1, lRect.v0], [lRect.u1, lRect.v1], [lRect.u0, lRect.v1]];
  const ly0 = y + 7 / 16, ly1 = y + 11 / 16;
  const lt = 1 / 16;
  // Çift sandıkta kilit yarım yarım her iki bloğun seam kenarında birleşir (toplam 2/16 genişlik)
  let lx0, lx1, lz0, lz1;
  if (face === 0) { // +z ön
    lz0 = z1; lz1 = z1 + lt;
    if (dbl === 0) { lx0 = wx + 7 / 16; lx1 = wx + 9 / 16; }
    else if (dbl === 1) { lx0 = wx + 15 / 16; lx1 = wx + 1; }
    else { lx0 = wx; lx1 = wx + 1 / 16; }
  } else if (face === 1) { // -z ön
    lz0 = z0 - lt; lz1 = z0;
    if (dbl === 0) { lx0 = wx + 7 / 16; lx1 = wx + 9 / 16; }
    else if (dbl === 1) { lx0 = wx; lx1 = wx + 1 / 16; }
    else { lx0 = wx + 15 / 16; lx1 = wx + 1; }
  } else if (face === 2) { // +x ön
    lx0 = x1; lx1 = x1 + lt;
    if (dbl === 0) { lz0 = wz + 7 / 16; lz1 = wz + 9 / 16; }
    else if (dbl === 1) { lz0 = wz; lz1 = wz + 1 / 16; }
    else { lz0 = wz + 15 / 16; lz1 = wz + 1; }
  } else { // -x ön
    lx0 = x0 - lt; lx1 = x0;
    if (dbl === 0) { lz0 = wz + 7 / 16; lz1 = wz + 9 / 16; }
    else if (dbl === 1) { lz0 = wz + 15 / 16; lz1 = wz + 1; }
    else { lz0 = wz; lz1 = wz + 1 / 16; }
  }
  const ls = 0.9 * light;
  pushQuad(bucket, [lx0,ly0,lz1],[lx1,ly0,lz1],[lx1,ly1,lz1],[lx0,ly1,lz1], [0,0,1], lUV, ls, ls, ls);
  pushQuad(bucket, [lx1,ly0,lz0],[lx0,ly0,lz0],[lx0,ly1,lz0],[lx1,ly1,lz0], [0,0,-1], lUV, ls, ls, ls);
  pushQuad(bucket, [lx1,ly0,lz1],[lx1,ly0,lz0],[lx1,ly1,lz0],[lx1,ly1,lz1], [1,0,0], lUV, ls, ls, ls);
  pushQuad(bucket, [lx0,ly0,lz0],[lx0,ly0,lz1],[lx0,ly1,lz1],[lx0,ly1,lz0], [-1,0,0], lUV, ls, ls, ls);
  pushQuad(bucket, [lx0,ly1,lz1],[lx1,ly1,lz1],[lx1,ly1,lz0],[lx0,ly1,lz0], [0,1,0], lUV, light, light, light);
  pushQuad(bucket, [lx0,ly0,lz0],[lx1,ly0,lz0],[lx1,ly0,lz1],[lx0,ly0,lz1], [0,-1,0], lUV, 0.5*light, 0.5*light, 0.5*light);
}

// Genel kutu ekleyici (Basamak, Merdiven, Yatak için temiz 3D geometri)
function addSubBox(bucket, x0, y0, z0, x1, y1, z1, rect, light, topUVScale = false) {
  const du = rect.u1 - rect.u0, dv = rect.v1 - rect.v0;
  const hFrac = Math.min(1, Math.max(0.05, y1 - y0));
  const vTop = rect.v0 + dv * hFrac;
  const sideUV = [[rect.u0, rect.v0], [rect.u1, rect.v0], [rect.u1, vTop], [rect.u0, vTop]];
  const fullUV = [[rect.u0, rect.v0], [rect.u1, rect.v0], [rect.u1, rect.v1], [rect.u0, rect.v1]];
  const sX = 0.8 * light, sZ = 0.7 * light, sT = 1.0 * light, sB = 0.5 * light;
  pushQuad(bucket, [x1,y0,z1],[x1,y0,z0],[x1,y1,z0],[x1,y1,z1], [1,0,0],  topUVScale ? fullUV : sideUV, sX, sX, sX);
  pushQuad(bucket, [x0,y0,z0],[x0,y0,z1],[x0,y1,z1],[x0,y1,z0], [-1,0,0], topUVScale ? fullUV : sideUV, sX, sX, sX);
  pushQuad(bucket, [x0,y1,z1],[x1,y1,z1],[x1,y1,z0],[x0,y1,z0], [0,1,0],  fullUV, sT, sT, sT);
  pushQuad(bucket, [x0,y0,z0],[x1,y0,z0],[x1,y0,z1],[x0,y0,z1], [0,-1,0], fullUV, sB, sB, sB);
  pushQuad(bucket, [x0,y0,z1],[x1,y0,z1],[x1,y1,z1],[x0,y1,z1], [0,0,1],  topUVScale ? fullUV : sideUV, sZ, sZ, sZ);
  pushQuad(bucket, [x1,y0,z0],[x0,y0,z0],[x0,y1,z0],[x1,y1,z0], [0,0,-1], topUVScale ? fullUV : sideUV, sZ, sZ, sZ);
}

// MC 1.21.1 Yarım Basamak (Slab): 0..0.5 yükseklik
function addSlab(bucket, wx, y, wz, rect, light) {
  addSubBox(bucket, wx, y, wz, wx + 1, y + 0.5, wz + 1, rect, light, false);
}

// MC 1.21.1 Merdiven (Stairs): alt yarım basamak + yöne göre üst arka basamak (face 0:+z 1:-z 2:+x 3:-x)
function addStair(bucket, wx, y, wz, rect, face, light) {
  // Alt basamak (tam 1x0.5x1)
  addSubBox(bucket, wx, y, wz, wx + 1, y + 0.5, wz + 1, rect, light, false);
  // Üst basamak (arka yarı: oyuncunun baktığı tarafta yükselir)
  const f = (face | 0) & 3;
  if (f === 0) addSubBox(bucket, wx, y + 0.5, wz, wx + 1, y + 1, wz + 0.5, rect, light, false);       // +z'ye bakar -> arkası -z
  else if (f === 1) addSubBox(bucket, wx, y + 0.5, wz + 0.5, wx + 1, y + 1, wz + 1, rect, light, false); // -z'ye bakar -> arkası +z
  else if (f === 2) addSubBox(bucket, wx, y + 0.5, wz, wx + 0.5, y + 1, wz + 1, rect, light, false);   // +x'e bakar -> arkası -x
  else addSubBox(bucket, wx + 0.5, y + 0.5, wz, wx + 1, y + 1, wz + 1, rect, light, false);            // -x'e bakar -> arkası +x
}

// Birebir Minecraft 1.21.1 Kırmızı Yatak: Düz 9/16 şilte + 4 meşe bacak + gerçek entity/bed/red.png UV
function addBed(bucket, wx, y, wz, uvMap, face, isHead, light, color = 14) {
  const f = (face | 0) & 3; // 0:+z, 1:-z, 2:+x, 3:-x (ayaktan başa doğru yön)
  const ck = (BED_COLORS[color & 15] || BED_COLORS[14]).key;
  const tn = (part) => (ck === 'red' ? `bed_${part}` : `bed_${ck}_${part}`);
  const woolFallback = uvMap[`${ck}_wool`] || uvMap['red_wool'] || uvMap['stone'];
  const topRect = uvMap[tn(isHead ? 'top_head' : 'top_foot')] || woolFallback;
  const sideRect = uvMap[tn(isHead ? 'side_head' : 'side_foot')] || woolFallback;
  const endRect = uvMap[tn(isHead ? 'end_head' : 'end_foot')] || woolFallback;
  const woodRect = uvMap['oak_planks'] || uvMap['stone'];

  const yBot = y + 3 / 16, yTop = y + 9 / 16;
  const x0 = wx, x1 = wx + 1, z0 = wz, z1 = wz + 1;
  const { u0, v0, u1, v1 } = topRect;
  // Üst yüz köşeleri: p0=(x0,z1), p1=(x1,z1), p2=(x1,z0), p3=(x0,z0).
  // bed_top_head'de yastık v1'de, kırmızı örtü v0'da. Baş uç (+Z/+X/-Z/-X) v1'e hizalanır!
  let topUV;
  if (f === 0) topUV = [[u0, v1], [u1, v1], [u1, v0], [u0, v0]];      // baş +Z (z1 -> v1)
  else if (f === 1) topUV = [[u1, v0], [u0, v0], [u0, v1], [u1, v1]]; // baş -Z (z0 -> v1)
  else if (f === 2) topUV = [[u0, v0], [u0, v1], [u1, v1], [u1, v0]]; // baş +X (x1 -> v1)
  else topUV = [[u1, v1], [u1, v0], [u0, v0], [u0, v1]];              // baş -X (x0 -> v1)

  const full = (r) => [[r.u0, r.v0], [r.u1, r.v0], [r.u1, r.v1], [r.u0, r.v1]];
  const flipU = (r) => [[r.u1, r.v0], [r.u0, r.v0], [r.u0, r.v1], [r.u1, r.v1]];
  const sT = 1.0 * light, sX = 0.8 * light, sZ = 0.72 * light, sB = 0.55 * light;

  // Düz 9/16 şilte üst & alt
  pushQuad(bucket, [x0,yTop,z1],[x1,yTop,z1],[x1,yTop,z0],[x0,yTop,z0], [0,1,0], topUV, sT, sT, sT);
  pushQuad(bucket, [x0,yBot,z0],[x1,yBot,z0],[x1,yBot,z1],[x0,yBot,z1], [0,-1,0], full(woodRect), sB, sB, sB);

  // Yan ve uç yüzler (iç birleşim yüzü atlanır -> ortada dikiş yok).
  // bed_side_head'de u0 (sol) = yastık/baş ucu, u1 (sağ) = orta birleşim ucu.
  // Her yan yüzde u0'ın baş ucuna denk gelmesi için p0/p1 sırasına göre full vs flipU seçilir!
  const skipDir = isHead ? ['nz', 'pz', 'nx', 'px'][f] : ['pz', 'nz', 'px', 'nx'][f];
  const zEnd = f === 0 || f === 1;
  if (skipDir !== 'pz') {
    const uv = zEnd ? full(endRect) : (f === 2 ? flipU(sideRect) : full(sideRect));
    pushQuad(bucket, [x0,yBot,z1],[x1,yBot,z1],[x1,yTop,z1],[x0,yTop,z1], [0,0,1], uv, sZ, sZ, sZ);
  }
  if (skipDir !== 'nz') {
    const uv = zEnd ? full(endRect) : (f === 2 ? full(sideRect) : flipU(sideRect));
    pushQuad(bucket, [x1,yBot,z0],[x0,yBot,z0],[x0,yTop,z0],[x1,yTop,z0], [0,0,-1], uv, sZ, sZ, sZ);
  }
  if (skipDir !== 'px') {
    const uv = zEnd ? (f === 0 ? full(sideRect) : flipU(sideRect)) : full(endRect);
    pushQuad(bucket, [x1,yBot,z1],[x1,yBot,z0],[x1,yTop,z0],[x1,yTop,z1], [1,0,0], uv, sX, sX, sX);
  }
  if (skipDir !== 'nx') {
    const uv = zEnd ? (f === 0 ? flipU(sideRect) : full(sideRect)) : full(endRect);
    pushQuad(bucket, [x0,yBot,z0],[x0,yBot,z1],[x0,yTop,z1],[x0,yTop,z0], [-1,0,0], uv, sX, sX, sX);
  }

  // 2 ahşap ayak (dış köşelerde 3/16 x 3/16 x 3/16)
  const lw = 3 / 16;
  const corners = [];
  if ((f === 0 && isHead) || (f === 1 && !isHead)) corners.push([x0, z1 - lw], [x1 - lw, z1 - lw]);
  else if ((f === 1 && isHead) || (f === 0 && !isHead)) corners.push([x0, z0], [x1 - lw, z0]);
  else if ((f === 2 && isHead) || (f === 3 && !isHead)) corners.push([x1 - lw, z0], [x1 - lw, z1 - lw]);
  else corners.push([x0, z0], [x0, z1 - lw]);
  for (const [lx, lz] of corners) {
    addSubBox(bucket, lx, y, lz, lx + lw, yBot, lz + lw, woodRect, light, true);
  }
}

// MC 1.21.1 Simetrik & Çatlaksız Sıvı Mesher'ı:
// Ortak grid köşesini paylaşan 4 hücre birebir aynı yüksekliği üretir -> bloklar arası sıfır çatlak/çizgi!
function addFluid(bucket, wx, y, wz, id, fType, getAt, rect, tint, light) {
  const above = getAt(0, 1, 0);
  const aboveSame = fluidTypeFast(above) === fType;
  const isSrc = (nid) => (fType === 1 ? nid === 16 : nid === 87);

  // Grid köşesi (cx, cz) ∈ {0,1}x{0,1}: bu köşeye değen 4 hücre (cx-1..cx, cz-1..cz) simetrik taranır
  const cornerH = (cx, cz) => {
    let sum = 0, cnt = 0, hasSrc = false;
    for (let dx = cx - 1; dx <= cx; dx++) {
      for (let dz = cz - 1; dz <= cz; dz++) {
        if (fluidTypeFast(getAt(dx, 1, dz)) === fType) return 1.0;
        const nid = getAt(dx, 0, dz);
        if (fluidTypeFast(nid) === fType) {
          if (isSrc(nid)) hasSrc = true;
          sum += fluidHeightFast(nid);
          cnt++;
        }
      }
    }
    if (hasSrc) return 14 / 16; // Kaynak su/lav köşesi daima düz 14/16 -> havuzlar ayna gibi düz!
    return cnt > 0 ? sum / cnt : fluidHeightFast(id);
  };

  const h00 = aboveSame ? 1.0 : cornerH(0, 0); // (x0, z0)
  const h10 = aboveSame ? 1.0 : cornerH(1, 0); // (x1, z0)
  const h11 = aboveSame ? 1.0 : cornerH(1, 1); // (x1, z1)
  const h01 = aboveSame ? 1.0 : cornerH(0, 1); // (x0, z1)

  const x0 = wx, x1 = wx + 1, z0 = wz, z1 = wz + 1;
  const fullUV = [[rect.u0, rect.v0], [rect.u1, rect.v0], [rect.u1, rect.v1], [rect.u0, rect.v1]];
  const fl = fType === 2 ? 1.0 : light; // lav kendi ışığını yayar

  // Üst yüzey (+Y): üstte aynı sıvı yoksa çiz
  if (!aboveSame) {
    const c = fl;
    pushQuad(bucket,
      [x0, y + h01, z1], [x1, y + h11, z1], [x1, y + h10, z0], [x0, y + h00, z0],
      [0, 1, 0], fullUV, tint[0] * c, tint[1] * c, tint[2] * c);
  }
  // Alt yüzey (-Y): altta opak veya aynı sıvı yoksa çiz
  const below = getAt(0, -1, 0);
  if (!isOpaqueFast(below) && fluidTypeFast(below) !== fType) {
    const c = 0.5 * fl;
    pushQuad(bucket,
      [x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1],
      [0, -1, 0], fullUV, tint[0] * c, tint[1] * c, tint[2] * c);
  }
  // 4 yan yüz: komşu opak, aynı sıvı türü veya henüz yüklenmemiş chunk (-1) ise GİZLE (iç dikey duvar yok!)
  const sides = [
    { ox: 1, oz: 0,  n: [1, 0, 0],  shade: 0.8, p: [[x1,y,z1],[x1,y,z0],[x1,y+h10,z0],[x1,y+h11,z1]] },
    { ox: -1, oz: 0, n: [-1, 0, 0], shade: 0.8, p: [[x0,y,z0],[x0,y,z1],[x0,y+h01,z1],[x0,y+h00,z0]] },
    { ox: 0, oz: 1,  n: [0, 0, 1],  shade: 0.7, p: [[x0,y,z1],[x1,y,z1],[x1,y+h11,z1],[x0,y+h01,z1]] },
    { ox: 0, oz: -1, n: [0, 0, -1], shade: 0.7, p: [[x1,y,z0],[x0,y,z0],[x0,y+h00,z0],[x1,y+h10,z0]] },
  ];
  for (const s of sides) {
    const nid = getAt(s.ox, 0, s.oz);
    if (nid < 0 || isOpaqueFast(nid) || fluidTypeFast(nid) === fType) continue;
    const c = s.shade * fl;
    pushQuad(bucket, s.p[0], s.p[1], s.p[2], s.p[3], s.n, fullUV, tint[0] * c, tint[1] * c, tint[2] * c);
  }
}

// MC 1.21.1 Duvar Merdiveni (Ladder): dikey duvara yapışık 1/16 kalınlık, çift taraflı cutout
// face: 0 = +Z duvarına yapışık, 1 = -Z duvarına yapışık, 2 = +X duvarına yapışık, 3 = -X duvarına yapışık
function addLadder(bucket, wx, y, wz, rect, face, light) {
  const f = (face | 0) & 3;
  const eps = 1 / 16;
  const uv = [[rect.u0, rect.v0], [rect.u1, rect.v0], [rect.u1, rect.v1], [rect.u0, rect.v1]];
  const s = (f >= 2 ? 0.85 : 0.78) * light;
  if (f === 0) {
    const z = wz + 1 - eps;
    pushQuad(bucket, [wx + 1, y, z], [wx, y, z], [wx, y + 1, z], [wx + 1, y + 1, z], [0, 0, -1], uv, s, s, s);
    pushQuad(bucket, [wx, y, z], [wx + 1, y, z], [wx + 1, y + 1, z], [wx, y + 1, z], [0, 0, 1], uv, s, s, s);
  } else if (f === 1) {
    const z = wz + eps;
    pushQuad(bucket, [wx, y, z], [wx + 1, y, z], [wx + 1, y + 1, z], [wx, y + 1, z], [0, 0, 1], uv, s, s, s);
    pushQuad(bucket, [wx + 1, y, z], [wx, y, z], [wx, y + 1, z], [wx + 1, y + 1, z], [0, 0, -1], uv, s, s, s);
  } else if (f === 2) {
    const x = wx + 1 - eps;
    pushQuad(bucket, [x, y, wz], [x, y, wz + 1], [x, y + 1, wz + 1], [x, y + 1, wz], [-1, 0, 0], uv, s, s, s);
    pushQuad(bucket, [x, y, wz + 1], [x, y, wz], [x, y + 1, wz], [x, y + 1, wz + 1], [1, 0, 0], uv, s, s, s);
  } else {
    const x = wx + eps;
    pushQuad(bucket, [x, y, wz + 1], [x, y, wz], [x, y + 1, wz], [x, y + 1, wz + 1], [1, 0, 0], uv, s, s, s);
    pushQuad(bucket, [x, y, wz], [x, y, wz + 1], [x, y + 1, wz + 1], [x, y + 1, wz], [-1, 0, 0], uv, s, s, s);
  }
}

// MC 1.21.1 Çit (Fence): ortada 4/16 direk + komşu çit/kapı/katı bloğa otomatik 2 yatay çıta
function addFence(bucket, wx, y, wz, rect, getAt, light) {
  const p0 = 6 / 16, p1 = 10 / 16;
  addSubBox(bucket, wx + p0, y, wz + p0, wx + p1, y + 1, wz + p1, rect, light, true);
  const connects = (nid) => {
    if (!nid) return false;
    const nb = BLOCKS[nid];
    return !!(nb && (nb.fence || nb.gate || !nb.saydam));
  };
  const r0 = 7 / 16, r1 = 9 / 16;
  if (connects(getAt(1, 0, 0))) {
    addSubBox(bucket, wx + p1, y + 6 / 16, wz + r0, wx + 1, y + 9 / 16, wz + r1, rect, light, true);
    addSubBox(bucket, wx + p1, y + 12 / 16, wz + r0, wx + 1, y + 15 / 16, wz + r1, rect, light, true);
  }
  if (connects(getAt(-1, 0, 0))) {
    addSubBox(bucket, wx, y + 6 / 16, wz + r0, wx + p0, y + 9 / 16, wz + r1, rect, light, true);
    addSubBox(bucket, wx, y + 12 / 16, wz + r0, wx + p0, y + 15 / 16, wz + r1, rect, light, true);
  }
  if (connects(getAt(0, 0, 1))) {
    addSubBox(bucket, wx + r0, y + 6 / 16, wz + p1, wx + r1, y + 9 / 16, wz + 1, rect, light, true);
    addSubBox(bucket, wx + r0, y + 12 / 16, wz + p1, wx + r1, y + 15 / 16, wz + 1, rect, light, true);
  }
  if (connects(getAt(0, 0, -1))) {
    addSubBox(bucket, wx + r0, y + 6 / 16, wz, wx + r1, y + 9 / 16, wz + p0, rect, light, true);
    addSubBox(bucket, wx + r0, y + 12 / 16, wz, wx + r1, y + 15 / 16, wz + p0, rect, light, true);
  }
}

// MC 1.21.1 Çit Kapısı (Fence Gate): 2 sabit yan direk + pencereli üst/alt raylı çift kapı kanadı (açıkta 90° dışa açılır)
function addFenceGate(bucket, wx, y, wz, rect, st, light) {
  const face = st ? (st.face & 3) : 0; // 0/1: X ekseni boyunca, 2/3: Z ekseni boyunca
  const open = !!(st && st.open);
  const axisX = face === 0 || face === 1;
  const p = 1 / 16;
  if (axisX) {
    // Sabit sol & sağ yan direkler (komşu çitlerle tam hizalı)
    addSubBox(bucket, wx, y + 5 * p, wz + 7 * p, wx + 2 * p, y + 16 * p, wz + 9 * p, rect, light, true);
    addSubBox(bucket, wx + 14 * p, y + 5 * p, wz + 7 * p, wx + 1, y + 16 * p, wz + 9 * p, rect, light, true);
    if (!open) {
      // Kapalı: üst ve alt yatay çıta + ortada iki kanat birleşim dikmesi (klasik MC pencereli görünüm)
      addSubBox(bucket, wx + 2 * p, y + 12 * p, wz + 7 * p, wx + 14 * p, y + 15 * p, wz + 9 * p, rect, light, true);
      addSubBox(bucket, wx + 2 * p, y + 6 * p, wz + 7 * p, wx + 14 * p, y + 9 * p, wz + 9 * p, rect, light, true);
      addSubBox(bucket, wx + 6 * p, y + 6 * p, wz + 7 * p, wx + 10 * p, y + 15 * p, wz + 9 * p, rect, light, true);
    } else {
      // Açık: iki kanat 90° dışa paralel açılır (her kanatta üst/alt çıta + uç dikmesi)
      const dz = face === 0 ? 1 : -1;
      const za = dz > 0 ? wz + 9 * p : wz + 1 * p;
      const zb = dz > 0 ? wz + 15 * p : wz + 7 * p;
      const tipA = dz > 0 ? wz + 13 * p : wz + 1 * p;
      const tipB = dz > 0 ? wz + 15 * p : wz + 3 * p;
      // Sol kanat
      addSubBox(bucket, wx, y + 12 * p, za, wx + 2 * p, y + 15 * p, zb, rect, light, true);
      addSubBox(bucket, wx, y + 6 * p, za, wx + 2 * p, y + 9 * p, zb, rect, light, true);
      addSubBox(bucket, wx, y + 6 * p, tipA, wx + 2 * p, y + 15 * p, tipB, rect, light, true);
      // Sağ kanat
      addSubBox(bucket, wx + 14 * p, y + 12 * p, za, wx + 1, y + 15 * p, zb, rect, light, true);
      addSubBox(bucket, wx + 14 * p, y + 6 * p, za, wx + 1, y + 9 * p, zb, rect, light, true);
      addSubBox(bucket, wx + 14 * p, y + 6 * p, tipA, wx + 1, y + 15 * p, tipB, rect, light, true);
    }
  } else {
    // Sabit kuzey & güney yan direkler
    addSubBox(bucket, wx + 7 * p, y + 5 * p, wz, wx + 9 * p, y + 16 * p, wz + 2 * p, rect, light, true);
    addSubBox(bucket, wx + 7 * p, y + 5 * p, wz + 14 * p, wx + 9 * p, y + 16 * p, wz + 1, rect, light, true);
    if (!open) {
      addSubBox(bucket, wx + 7 * p, y + 12 * p, wz + 2 * p, wx + 9 * p, y + 15 * p, wz + 14 * p, rect, light, true);
      addSubBox(bucket, wx + 7 * p, y + 6 * p, wz + 2 * p, wx + 9 * p, y + 9 * p, wz + 14 * p, rect, light, true);
      addSubBox(bucket, wx + 7 * p, y + 6 * p, wz + 6 * p, wx + 9 * p, y + 15 * p, wz + 10 * p, rect, light, true);
    } else {
      const dx = face === 2 ? 1 : -1;
      const xa = dx > 0 ? wx + 9 * p : wx + 1 * p;
      const xb = dx > 0 ? wx + 15 * p : wx + 7 * p;
      const tipA = dx > 0 ? wx + 13 * p : wx + 1 * p;
      const tipB = dx > 0 ? wx + 15 * p : wx + 3 * p;
      // Kuzey kanat
      addSubBox(bucket, xa, y + 12 * p, wz, xb, y + 15 * p, wz + 2 * p, rect, light, true);
      addSubBox(bucket, xa, y + 6 * p, wz, xb, y + 9 * p, wz + 2 * p, rect, light, true);
      addSubBox(bucket, tipA, y + 6 * p, wz, tipB, y + 15 * p, wz + 2 * p, rect, light, true);
      // Güney kanat
      addSubBox(bucket, xa, y + 12 * p, wz + 14 * p, xb, y + 15 * p, wz + 1, rect, light, true);
      addSubBox(bucket, xa, y + 6 * p, wz + 14 * p, xb, y + 9 * p, wz + 1, rect, light, true);
      addSubBox(bucket, tipA, y + 6 * p, wz + 14 * p, tipB, y + 15 * p, wz + 1, rect, light, true);
    }
  }
}

// MC 1.21.1 Halı (Carpet): 1/16 blok yüksekliğinde (0.0625) düz kaplama
function addCarpet(bucket, wx, y, wz, rect, light) {
  addSubBox(bucket, wx, y, wz, wx + 1, y + 1 / 16, wz + 1, rect, light, true);
}

// MC 1.21.1 Tarla Arazisi (Farmland): 15/16 (0.9375) yükseklik, üstte sürülmüş kuru/ıslak doku, yan/alt toprak
function addFarmland(bucket, wx, y, wz, topRect, dirtRect, light) {
  const h = 15 / 16;
  const x0 = wx, x1 = wx + 1, y0 = y, y1 = y + h, z0 = wz, z1 = wz + 1;
  const uv = (r) => [[r.u0, r.v0], [r.u1, r.v0], [r.u1, r.v1], [r.u0, r.v1]];
  // Üst (+Y) -> sürülmüş tarla dokusu
  const sT = 1.0 * light;
  pushQuad(bucket, [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], uv(topRect), sT, sT, sT);
  // Alt (-Y) -> toprak
  const sB = 0.55 * light;
  pushQuad(bucket, [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], uv(dirtRect), sB, sB, sB);
  // 4 yan yüz -> toprak (15/16 yükseklik)
  const sX = 0.80 * light, sZ = 0.72 * light;
  pushQuad(bucket, [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], uv(dirtRect), sX, sX, sX);
  pushQuad(bucket, [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], uv(dirtRect), sX, sX, sX);
  pushQuad(bucket, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], uv(dirtRect), sZ, sZ, sZ);
  pushQuad(bucket, [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], uv(dirtRect), sZ, sZ, sZ);
}

// MC 1.21.1 Çapraz Bitki (Short Grass & Fidanlar): 45° kesişen iki çift-yüzlü piksel düzlem
function addCrossPlant(bucket, wx, y, wz, rect, tint, light) {
  const m = 0.14;
  const x0 = wx + m, x1 = wx + 1 - m, z0 = wz + m, z1 = wz + 1 - m, y0 = y, y1 = y + 0.92;
  const uv = [[rect.u0, rect.v0], [rect.u1, rect.v0], [rect.u1, rect.v1], [rect.u0, rect.v1]];
  const r = tint[0] * light * 0.94, g = tint[1] * light * 0.94, b = tint[2] * light * 0.94;
  // Köşegen 1 (iki yüz)
  pushQuad(bucket, [x0, y0, z0], [x1, y0, z1], [x1, y1, z1], [x0, y1, z0], [0.7, 0.2, -0.7], uv, r, g, b);
  pushQuad(bucket, [x1, y0, z1], [x0, y0, z0], [x0, y1, z0], [x1, y1, z1], [-0.7, 0.2, 0.7], uv, r, g, b);
  // Köşegen 2 (iki yüz)
  pushQuad(bucket, [x0, y0, z1], [x1, y0, z0], [x1, y1, z0], [x0, y1, z1], [0.7, 0.2, 0.7], uv, r, g, b);
  pushQuad(bucket, [x1, y0, z0], [x0, y0, z1], [x0, y1, z1], [x1, y1, z0], [-0.7, 0.2, -0.7], uv, r, g, b);
}

// MC 1.21.1 Ekin (Buğday/Havuç/Patates): # (hash) düzeninde 4 çift-yüzlü dikey düzlem (y - 1/16 tarla tabanına oturur)
function addCropGrid(bucket, wx, y, wz, rect, light) {
  const y0 = y - 1 / 16, y1 = y0 + 1.0;
  const o1 = 4 / 16, o2 = 12 / 16;
  const uv = [[rect.u0, rect.v0], [rect.u1, rect.v0], [rect.u1, rect.v1], [rect.u0, rect.v1]];
  const s = 0.95 * light;
  // X sabit 2 düzlem (o1 ve o2)
  for (const ox of [o1, o2]) {
    const px = wx + ox;
    pushQuad(bucket, [px, y0, wz], [px, y0, wz + 1], [px, y1, wz + 1], [px, y1, wz], [1, 0, 0], uv, s, s, s);
    pushQuad(bucket, [px, y0, wz + 1], [px, y0, wz], [px, y1, wz], [px, y1, wz + 1], [-1, 0, 0], uv, s, s, s);
  }
  // Z sabit 2 düzlem (o1 ve o2)
  for (const oz of [o1, o2]) {
    const pz = wz + oz;
    pushQuad(bucket, [wx, y0, pz], [wx + 1, y0, pz], [wx + 1, y1, pz], [wx, y1, pz], [0, 0, 1], uv, s, s, s);
    pushQuad(bucket, [wx + 1, y0, pz], [wx, y0, pz], [wx, y1, pz], [wx + 1, y1, pz], [0, 0, -1], uv, s, s, s);
  }
}

// MC 1.21.1 3D Fener Prizması: koyu demir taban + sıcak parlayan cam çekirdek + 4 demir köşe direği + üst kapak + asma halkası/zincir
function addLantern(bucket, wx, y, wz, uvMap, ceilingAbove) {
  const iron = uvMap['lantern_iron'] || uvMap['iron_block'] || uvMap['stone'];
  const glow = uvMap['lantern_glow'] || uvMap['glowstone'] || uvMap['stone'];
  const yOff = ceilingAbove ? 1 / 16 : 0;
  // Alt demir taban (6x1.5x6)
  addSubBox(bucket, wx + 5 / 16, y + yOff, wz + 5 / 16, wx + 11 / 16, y + yOff + 1.5 / 16, wz + 11 / 16, iron, 0.9, true);
  // Parlayan turuncu/sarı cam çekirdek (5x5x5)
  addSubBox(bucket, wx + 5.5 / 16, y + yOff + 1.5 / 16, wz + 5.5 / 16, wx + 10.5 / 16, y + yOff + 6.5 / 16, wz + 10.5 / 16, glow, 1.0, true);
  // 4 köşede ince demir çerçeve çubukları
  const cs = 1 / 16;
  for (const [cx, cz] of [[5 / 16, 5 / 16], [10 / 16, 5 / 16], [5 / 16, 10 / 16], [10 / 16, 10 / 16]]) {
    addSubBox(bucket, wx + cx, y + yOff + 1.5 / 16, wz + cz, wx + cx + cs, y + yOff + 6.5 / 16, wz + cz + cs, iron, 0.88, true);
  }
  // Üst demir çerçeve (6x1.5x6) + tepe kapağı (4x1.5x4)
  addSubBox(bucket, wx + 5 / 16, y + yOff + 6.5 / 16, wz + 5 / 16, wx + 11 / 16, y + yOff + 8 / 16, wz + 11 / 16, iron, 0.92, true);
  addSubBox(bucket, wx + 6 / 16, y + yOff + 8 / 16, wz + 6 / 16, wx + 10 / 16, y + yOff + 9.5 / 16, wz + 10 / 16, iron, 0.92, true);
  // Asma halkası (tavanda blok varsa tavana kadar zincir uzatır)
  const topY = ceilingAbove ? (y + 1) : (y + yOff + 11.5 / 16);
  addSubBox(bucket, wx + 7.2 / 16, y + yOff + 9.5 / 16, wz + 7.2 / 16, wx + 8.8 / 16, topY, wz + 8.8 / 16, iron, 0.85, true);
}

// MC 1.21.1 Demir Parmaklık (Iron Bars / pane): gerçek iron_bars.png dokusu (alpha-test ile keskin şeffaflık),
// tek başına 2/16 kalınlıkta direk; komşu parmaklık / katı blok yönünde 2/16 kalınlıkta, tam yükseklikte panel kolları.
// Kutuların yüzleri doku üzerinde yerel (blok-içi) koordinatla örneklenir -> komşu bloklarla süreklilik, temiz üst/alt kapak UV'leri.
function addPaneBox(bucket, wx, y, wz, x0, z0, x1, z1, rect, light, skip) {
  // Koordinatlar piksel (0..16); yükseklik tam blok
  const du = rect.u1 - rect.u0, dv = rect.v1 - rect.v0;
  const U = (px) => rect.u0 + du * (px / 16);
  const V = (py) => rect.v0 + dv * (py / 16);
  const X0 = wx + x0 / 16, X1 = wx + x1 / 16, Z0 = wz + z0 / 16, Z1 = wz + z1 / 16, Y0 = y, Y1 = y + 1;
  const sX = 0.82 * light, sZ = 0.74 * light, sT = light, sB = 0.6 * light;
  // +X (u = 16 - z), -X (u = z), +Z (u = x), -Z (u = 16 - x)
  if (!skip.px) pushQuad(bucket, [X1, Y0, Z1], [X1, Y0, Z0], [X1, Y1, Z0], [X1, Y1, Z1], [1, 0, 0], [[U(16 - z1), V(0)], [U(16 - z0), V(0)], [U(16 - z0), V(16)], [U(16 - z1), V(16)]], sX, sX, sX);
  if (!skip.nx) pushQuad(bucket, [X0, Y0, Z0], [X0, Y0, Z1], [X0, Y1, Z1], [X0, Y1, Z0], [-1, 0, 0], [[U(z0), V(0)], [U(z1), V(0)], [U(z1), V(16)], [U(z0), V(16)]], sX, sX, sX);
  if (!skip.pz) pushQuad(bucket, [X0, Y0, Z1], [X1, Y0, Z1], [X1, Y1, Z1], [X0, Y1, Z1], [0, 0, 1], [[U(x0), V(0)], [U(x1), V(0)], [U(x1), V(16)], [U(x0), V(16)]], sZ, sZ, sZ);
  if (!skip.nz) pushQuad(bucket, [X1, Y0, Z0], [X0, Y0, Z0], [X0, Y1, Z0], [X1, Y1, Z0], [0, 0, -1], [[U(16 - x1), V(0)], [U(16 - x0), V(0)], [U(16 - x0), V(16)], [U(16 - x1), V(16)]], sZ, sZ, sZ);
  // Üst / alt kapak: dokunun ilgili şeridi
  pushQuad(bucket, [X0, Y1, Z1], [X1, Y1, Z1], [X1, Y1, Z0], [X0, Y1, Z0], [0, 1, 0], [[U(x0), V(z0)], [U(x1), V(z0)], [U(x1), V(z1)], [U(x0), V(z1)]], sT, sT, sT);
  pushQuad(bucket, [X0, Y0, Z0], [X1, Y0, Z0], [X1, Y0, Z1], [X0, Y0, Z1], [0, -1, 0], [[U(x0), V(z0)], [U(x1), V(z0)], [U(x1), V(z1)], [U(x0), V(z1)]], sB, sB, sB);
}
function addIronBars(bucket, wx, y, wz, uvMap, getAt, light) {
  const rect = uvMap['iron_bars'] || uvMap['iron_block'] || uvMap['stone'];
  const connects = (nid) => {
    if (!nid) return false;
    const nb = BLOCKS[nid];
    // Parmaklık + cam bloğu (id 9) + tam katı bloklara bağlanır (MC pane bağlantı kuralı)
    return !!(nb && !nb.sivi && (nb.bars || nid === 9 || !nb.saydam));
  };
  const px = connects(getAt(1, 0, 0)), nx = connects(getAt(-1, 0, 0));
  const pz = connects(getAt(0, 0, 1)), nz = connects(getAt(0, 0, -1));
  const none = !px && !nx && !pz && !nz;
  if (none) {
    addPaneBox(bucket, wx, y, wz, 7, 7, 9, 9, rect, light, {});
    return;
  }
  // Merkez direk (kollar birleşince gizli yüzler atlanır)
  addPaneBox(bucket, wx, y, wz, 7, 7, 9, 9, rect, light, { px, nx, pz, nz });
  if (px) addPaneBox(bucket, wx, y, wz, 9, 7, 16, 9, rect, light, { px: true, nx: true });
  if (nx) addPaneBox(bucket, wx, y, wz, 0, 7, 7, 9, rect, light, { px: true, nx: true, nxEnd: true });
  if (pz) addPaneBox(bucket, wx, y, wz, 7, 9, 9, 16, rect, light, { pz: true, nz: true });
  if (nz) addPaneBox(bucket, wx, y, wz, 7, 0, 9, 7, rect, light, { pz: true, nz: true });
}
export function buildChunkGeometry(
  blocks, cx, cz, getBlockGlobal, uvMap, MIN_Y, WORLD_HEIGHT,
  getTorch, getFurnace, getDoor, getChest, getTorchList, getStair, getBed, getLadder, getGate
) {
  const op = { pos: [], nor: [], uv: [], col: [], idx: [] };
  const tr = { pos: [], nor: [], uv: [], col: [], idx: [] };
  const em = { pos: [], nor: [], uv: [], col: [], idx: [] };
  // Animasyonlu su kovaları: durgun (fl) ve akan (fw) — atlas dışı şerit dokular, offset ile animasyon
  const fl = { pos: [], nor: [], uv: [], col: [], idx: [] };
  const fw = { pos: [], nor: [], uv: [], col: [], idx: [] };

  // Gökyüzü tıkanması tamponu (yumuşak MC 1.21.1 gölge geçişi — ağaç gövdeleri ve yaprak altları zifiri siyah olmaz!)
  const colBlocked = getColBlockedBuffer(WORLD_HEIGHT);
  for (let lz = 0; lz < 16; lz++) {
    for (let lx = 0; lx < 16; lx++) {
      let shade = 1.0;
      const colOff = (lz * 16 + lx) * WORLD_HEIGHT;
      for (let yi = WORLD_HEIGHT - 1; yi >= 0; yi--) {
        colBlocked[colOff + yi] = shade;
        const bid = blocks[yi * 256 + lz * 16 + lx];
        if (isOpaqueFast(bid)) {
          shade *= 0.78;
          if (shade < 0.52) shade = 0.52;
        } else if (bid && BLOCKS[bid]?.cutout) {
          shade *= 0.92;
          if (shade < 0.62) shade = 0.62;
        }
      }
    }
  }

  const torchList = (typeof getTorchList === 'function') ? (getTorchList(cx, cz) || []) : (Array.isArray(getTorchList) ? getTorchList : []);
  const hasTorches = torchList.length > 0;
  function torchLightAt(wx, y, wz) {
    if (!hasTorches) return 0;
    let best = 0;
    for (let i = 0; i < torchList.length; i++) {
      const t = torchList[i];
      const d = Math.abs(t[0] - wx) + Math.abs(t[1] - y) + Math.abs(t[2] - wz);
      const lvl = t[3] === 15 ? 15 : 14;
      const l = lvl - d;
      if (l > best) best = l;
    }
    if (best <= 0) return 0;
    return Math.pow(best / 15, 2.3);
  }

  const baseWX = cx * 16, baseWZ = cz * 16;
  const maxY = MIN_Y + WORLD_HEIGHT - 1;

  for (let yi = 0; yi < WORLD_HEIGHT; yi++) {
    const y = MIN_Y + yi;
    const yBase = yi * 256;
    for (let lz = 0; lz < 16; lz++) {
      const wz = baseWZ + lz;
      const zBase = yBase + lz * 16;
      for (let lx = 0; lx < 16; lx++) {
        const id = blocks[zBase + lx];
        if (!id || id === 86) continue;
        const b = BLOCKS[id];
        if (!b) continue;

        // Meşale: her zaman çiz (3D prizma)
        if (id === 21) {
          const wx = baseWX + lx;
          const rect = uvMap['torch'] || uvMap['stone'];
          addTorch(em, wx, y, wz, rect, getTorch ? getTorch(wx, y, wz) : 0);
          continue;
        }

        // Kapı: 3D ince panel (alt/üst yarı, tüm ahşap türleri b.door bayrağıyla)
        if (b.door) {
          const wx = baseWX + lx;
          const by = b.doorTop ? y - 1 : y;
          const st = getDoor ? getDoor(wx, by, wz) : null;
          const face = (st && st.face | 0) || 0;
          const open = !!(st && st.open);
          const hinge = (st && st.hinge) || 1;
          const rect = uvMap[b.all] || uvMap['stone'];
          const blocked = colBlocked[(lz * 16 + lx) * WORLD_HEIGHT + yi];
          const faceLight = Math.max(blocked, torchLightAt(wx, y, wz) * 0.97 + 0.03);
          const belowId = yi > 0 ? blocks[(yi - 1) * 256 + lz * 16 + lx] : 10;
          addDoor(op, wx, y, wz, rect, face, open, hinge, !!b.doorTop, !b.doorTop, isOpaqueFast(belowId), faceLight);
          continue;
        }

        // Sandık: 14/16 3D sandık + dikişsiz çift sandık + 3D kilit
        if (id === 27) {
          const wx = baseWX + lx;
          const st = getChest ? getChest(wx, y, wz) : null;
          const blocked = colBlocked[(lz * 16 + lx) * WORLD_HEIGHT + yi];
          const faceLight = Math.max(blocked, torchLightAt(wx, y, wz) * 0.97 + 0.03);
          addChest(op, wx, y, wz, uvMap, st, faceLight);
          continue;
        }

        // Yarım Basamak (Slab)
        if (b.slab) {
          const wx = baseWX + lx;
          const rect = uvMap[b.all] || uvMap['stone'];
          const blocked = colBlocked[(lz * 16 + lx) * WORLD_HEIGHT + yi];
          const faceLight = Math.max(blocked, torchLightAt(wx, y, wz) * 0.97 + 0.03);
          addSlab(op, wx, y, wz, rect, faceLight);
          continue;
        }

        // Merdiven (Stairs)
        if (b.stair) {
          const wx = baseWX + lx;
          const rect = uvMap[b.all] || uvMap['stone'];
          const face = getStair ? (getStair(wx, y, wz) || 0) : 0;
          const blocked = colBlocked[(lz * 16 + lx) * WORLD_HEIGHT + yi];
          const faceLight = Math.max(blocked, torchLightAt(wx, y, wz) * 0.97 + 0.03);
          addStair(op, wx, y, wz, rect, face, faceLight);
          continue;
        }

        // Yatak (16 renk: getBed değeri face | renk<<2 kodludur; blok bedColor yedeği)
        if (b.bed) {
          const wx = baseWX + lx;
          const v = getBed ? ((getBed(wx, y, wz) || 0) | 0) : 0;
          const face = v & 3;
          const color = typeof b.bedColor === 'number' ? b.bedColor : ((v >> 2) & 15);
          const blocked = colBlocked[(lz * 16 + lx) * WORLD_HEIGHT + yi];
          const faceLight = Math.max(blocked, torchLightAt(wx, y, wz) * 0.97 + 0.03);
          addBed(op, wx, y, wz, uvMap, face, !!b.bedHead, faceLight, color);
          continue;
        }

        // Duvar Merdiveni (Ladder)
        if (b.ladder) {
          const wx = baseWX + lx;
          const rect = uvMap['ladder'] || uvMap['oak_planks'] || uvMap['stone'];
          const face = getLadder ? (getLadder(wx, y, wz) || 0) : 0;
          const blocked = colBlocked[(lz * 16 + lx) * WORLD_HEIGHT + yi];
          const faceLight = Math.max(blocked, torchLightAt(wx, y, wz) * 0.97 + 0.03);
          addLadder(op, wx, y, wz, rect, face, faceLight);
          continue;
        }

        // Çit (Fence) & Demir Parmaklık (Iron Bars)
        if (b.fence || b.bars) {
          const wx = baseWX + lx;
          const rect = uvMap[b.all] || uvMap['oak_planks'] || uvMap['stone'];
          const blocked = colBlocked[(lz * 16 + lx) * WORLD_HEIGHT + yi];
          const faceLight = Math.max(blocked, torchLightAt(wx, y, wz) * 0.97 + 0.03);
          const getAt = (ox, oy, oz) => {
            const nx2 = lx + ox, ny2 = y + oy, nz2 = lz + oz;
            if (ny2 < MIN_Y || ny2 > maxY) return 0;
            if (nx2 >= 0 && nx2 < 16 && nz2 >= 0 && nz2 < 16) return blocks[(ny2 - MIN_Y) * 256 + nz2 * 16 + nx2];
            return getBlockGlobal(baseWX + nx2, ny2, baseWZ + nz2);
          };
          if (b.fence) addFence(op, wx, y, wz, rect, getAt, faceLight);
          else addIronBars(op, wx, y, wz, uvMap, getAt, faceLight);
          continue;
        }

        // Çit Kapısı (Fence Gate)
        if (b.gate) {
          const wx = baseWX + lx;
          const rect = uvMap[b.all] || uvMap['oak_planks'] || uvMap['stone'];
          const st = getGate ? getGate(wx, y, wz) : null;
          const blocked = colBlocked[(lz * 16 + lx) * WORLD_HEIGHT + yi];
          const faceLight = Math.max(blocked, torchLightAt(wx, y, wz) * 0.97 + 0.03);
          addFenceGate(op, wx, y, wz, rect, st, faceLight);
          continue;
        }

        // Tarla Arazisi (Farmland — 15/16 yükseklik)
        if (b.farmland) {
          const wx = baseWX + lx;
          const topRect = uvMap[b.top] || uvMap['farmland'] || uvMap['dirt'];
          const dirtRect = uvMap['dirt'] || topRect;
          const blocked = colBlocked[(lz * 16 + lx) * WORLD_HEIGHT + yi];
          const faceLight = Math.max(blocked, torchLightAt(wx, y, wz) * 0.97 + 0.03);
          addFarmland(op, wx, y, wz, topRect, dirtRect, faceLight);
          continue;
        }

        // Çapraz Bitkiler (Yabani Çimen & Fidanlar)
        if (b.crossPlant) {
          const wx = baseWX + lx;
          const tex = b.all || 'short_grass';
          const rect = uvMap[tex] || uvMap['short_grass'] || uvMap['oak_sapling'];
          const tint = TINTS[tex] || WHITE;
          const blocked = colBlocked[(lz * 16 + lx) * WORLD_HEIGHT + yi];
          const faceLight = Math.max(blocked, torchLightAt(wx, y, wz) * 0.97 + 0.03);
          addCrossPlant(op, wx, y, wz, rect, tint, faceLight);
          continue;
        }

        // Ekinler (Buğday, Havuç, Patates — # hash düzeni)
        if (b.crop) {
          const wx = baseWX + lx;
          const rect = uvMap[b.all] || uvMap['wheat_stage0'];
          const blocked = colBlocked[(lz * 16 + lx) * WORLD_HEIGHT + yi];
          const faceLight = Math.max(blocked, torchLightAt(wx, y, wz) * 0.97 + 0.03);
          addCropGrid(op, wx, y, wz, rect, faceLight);
          continue;
        }

        // Halı (Carpet)
        if (b.carpet) {
          const wx = baseWX + lx;
          const rect = uvMap[b.all] || uvMap['white_wool'] || uvMap['stone'];
          const blocked = colBlocked[(lz * 16 + lx) * WORLD_HEIGHT + yi];
          const faceLight = Math.max(blocked, torchLightAt(wx, y, wz) * 0.97 + 0.03);
          addCarpet(op, wx, y, wz, rect, faceLight);
          continue;
        }

        // Fener (Lantern)
        if (b.lantern) {
          const wx = baseWX + lx;
          const aboveId = (y + 1 <= maxY) ? blocks[(yi + 1) * 256 + lz * 16 + lx] : 0;
          addLantern(em, wx, y, wz, uvMap, isOpaqueFast(aboveId));
          continue;
        }

        // Tabela (Sign): 3D prizma + canlı 4 satır yazı SignManager tarafından çizilir
        if (b.sign) continue;

        // Sıvılar (Su/Lav): MC 1.21.1 seviyeli ve eğimli akış geometrisi
        if (b.sivi) {
          const wx = baseWX + lx;
          const fType = fluidTypeFast(id);
          const tex = b.all || 'water_still';
          const rect = uvMap[tex] || uvMap['stone'];
          const tint = TINTS[tex] || WHITE;
          const blocked = colBlocked[(lz * 16 + lx) * WORLD_HEIGHT + yi];
          const faceLight = Math.max(blocked, torchLightAt(wx, y, wz) * 0.97 + 0.03);
          const getAt = (ox, oy, oz) => {
            const nx2 = lx + ox, ny2 = y + oy, nz2 = lz + oz;
            if (ny2 < MIN_Y || ny2 > maxY) return 0;
            if (nx2 >= 0 && nx2 < 16 && nz2 >= 0 && nz2 < 16) return blocks[(ny2 - MIN_Y) * 256 + nz2 * 16 + nx2];
            return getBlockGlobal(baseWX + nx2, ny2, baseWZ + nz2);
          };
          if (fType === 1) {
            // Su: ayrı kovalar + tam-yüz UV (0..1); doku animasyonu materyal offset'iyle (remesh yok)
            const wb = id === 16 ? fl : fw;
            addFluid(wb, wx, y, wz, id, fType, getAt, { u0: 0, v0: 0, u1: 1, v1: 1 }, WHITE, faceLight);
          } else {
            addFluid(tr, wx, y, wz, id, fType, getAt, rect, tint, faceLight);
          }
          continue;
        }

        // Standart bloklar: su/lav/cam saydam (tr), Işıktaşı/Deniz Feneri parlayan (em), diğerleri opak/cutout (op)
        const isTrans = b.sivi === true || id === 9;
        const isEmissiveBlock = id === 176 || id === 181;
        const isSaydam = b.saydam === true;
        const isCutout = b.cutout === true;
        const bucket = isEmissiveBlock ? em : (isTrans ? tr : op);

        // Performans: ışık hesabını sadece en az 1 yüzü görünür bloklarda yap!
        let faceLight = -1;
        const wx = baseWX + lx;

        for (let fi = 0; fi < 6; fi++) {
          const f = FACES[fi];
          const nx2 = lx + f.n[0], ny2 = y + f.n[1], nz2 = lz + f.n[2];
          let nid;
          if (ny2 < MIN_Y || ny2 > maxY) nid = 0;
          else if (nx2 >= 0 && nx2 < 16 && nz2 >= 0 && nz2 < 16) nid = blocks[(ny2 - MIN_Y) * 256 + nz2 * 16 + nx2];
          else nid = getBlockGlobal(baseWX + nx2, ny2, baseWZ + nz2);

          if (nid < 0) continue; // Yüklenmemiş komşu chunk sınırında iç/ufuk duvarı çizme
          if (isOpaqueFast(nid)) continue;
          // Cam-cam ve su-su iç yüzü gizlenir; yaprak-yaprak (cutout) MC Fancy gibi çizilir!
          if (nid === id && isSaydam && !isCutout) continue;

          if (faceLight < 0) {
            if (isEmissiveBlock) {
              faceLight = 1.0;
            } else {
              const blocked = colBlocked[(lz * 16 + lx) * WORLD_HEIGHT + yi];
              const tf = torchLightAt(wx, y, wz);
              faceLight = Math.max(blocked, tf * 0.97 + 0.03);
            }
          }

          const ff = (id === 22 || id === 24 || id === 199 || id === 214 || id === 217) && getFurnace ? (getFurnace(wx, y, wz) || 0) : 0;
          const tex = (id === 217 && f.dir === 'py' && ff === 1) ? 'barrel_top_open' : faceTextureName(id, f.dir, ff, 0);
          const rect = uvMap[tex] || uvMap['stone'];
          const tint = TINTS[tex] || WHITE;
          const baseR = tint[0] * f.shade * faceLight;
          const baseG = tint[1] * f.shade * faceLight;
          const baseB = tint[2] * f.shade * faceLight;

          // Yumuşak 4-köşe Ambient Occlusion (MC 1.21.1 Smooth Lighting)
          const occAt = (ox, oy, oz) => {
            const ax = lx + ox, ay = y + oy, az = lz + oz;
            if (ay < MIN_Y || ay > maxY) return 0;
            const b2 = (ax >= 0 && ax < 16 && az >= 0 && az < 16)
              ? blocks[(ay - MIN_Y) * 256 + az * 16 + ax]
              : getBlockGlobal(baseWX + ax, ay, baseWZ + az);
            return isOpaqueFast(b2) ? 1 : 0;
          };
          const AO_CURVE = [1.0, 0.90, 0.80, 0.72];

          const base = bucket.pos.length / 3;
          for (let i = 0; i < 4; i++) {
            const c = f.corners[i];
            let ao = 1.0;
            if (!isEmissiveBlock && !isTrans) {
              const sx = c[0] ? 1 : -1, sy = c[1] ? 1 : -1, sz = c[2] ? 1 : -1;
              let s1 = 0, s2 = 0, crn = 0;
              if (f.n[1] !== 0) {
                s1 = occAt(sx, f.n[1], 0); s2 = occAt(0, f.n[1], sz); crn = occAt(sx, f.n[1], sz);
              } else if (f.n[0] !== 0) {
                s1 = occAt(f.n[0], sy, 0); s2 = occAt(f.n[0], 0, sz); crn = occAt(f.n[0], sy, sz);
              } else {
                s1 = occAt(sx, 0, f.n[2]); s2 = occAt(0, sy, f.n[2]); crn = occAt(sx, sy, f.n[2]);
              }
              const occ = (s1 && s2) ? 3 : (s1 + s2 + crn);
              ao = AO_CURVE[occ];
            }
            bucket.pos.push(wx + c[0], y + c[1], wz + c[2]);
            bucket.nor.push(f.n[0], f.n[1], f.n[2]);
            const [fu, fv] = FACE_UV[i];
            bucket.uv.push(
              rect.u0 + (rect.u1 - rect.u0) * fu,
              rect.v0 + (rect.v1 - rect.v0) * fv
            );
            bucket.col.push(baseR * ao, baseG * ao, baseB * ao);
          }
          bucket.idx.push(base, base + 1, base + 2, base + 2, base + 3, base);
        }
      }
    }
  }
  return { op, tr, em, fl, fw };
}
