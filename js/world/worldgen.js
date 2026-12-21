import { MIN_Y, MAX_Y, SEA_LEVEL, CHUNK_SIZE, WORLD_HEIGHT } from '../core/config.js';
import { ValueNoise2D, caveNoise } from '../core/noise.js';
import { hashSeed, hash3, rngForChunk } from '../core/rng.js';

// Chunk üretimi: deterministik, seed'e bağlı.
// cx,cz -> Uint8Array(16*384*16), index: (y-MIN_Y)*256 + z*16 + x

const noiseCache = new Map(); // seedStr -> {cont, hill, moist, temp, river, lava, detail}

function noises(seedStr) {
  if (!noiseCache.has(seedStr)) {
    noiseCache.set(seedStr, {
      cont: new ValueNoise2D(seedStr + ':cont'),
      hill: new ValueNoise2D(seedStr + ':hill'),
      moist: new ValueNoise2D(seedStr + ':moist'),
      temp: new ValueNoise2D(seedStr + ':temp'),
      river: new ValueNoise2D(seedStr + ':river'),
      lava: new ValueNoise2D(seedStr + ':lava'),
      detail: new ValueNoise2D(seedStr + ':detail'),
    });
  }
  return noiseCache.get(seedStr);
}

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export function heightAt(x, z, seedStr) {
  const { cont, hill, river, temp, detail } = noises(seedStr);
  // Kıyılar: domain warp — blobby/yuvarlak kıyılar yerine kıvrımlı doğal kıyılar
  const warpX = cont.fbm(x / 260 + 13.7, z / 260 - 8.1, 3) * 28;
  const warpZ = cont.fbm(x / 260 - 4.2, z / 260 + 18.3, 3) * 28;
  const X = x + warpX, Z = z + warpZ;
  const c = cont.fbm(X / 230, Z / 230, 4);      // -1..1 kıta
  const h = hill.fbm(x / 52, z / 52, 3);        // -1..1 yumuşak tepeler
  const d = detail.fbm(x / 22, z / 22, 2);      // -1..1 mikro arazi detayı
  const r = river.fbm(X / 190, Z / 190, 2);     // kıvrımlı nehir maskesi (~0 = nehir)
  const tp = temp.fbm(X / 300, Z / 300, 2);     // -1..1 sıcaklık (biyom geçişi)

  // Yumuşak biyom geçişli yükseklik eğrisi (ani basamaklar yerine smoothstep)
  let y = 70 + c * 16 + h * 7.5 + d * 2.2;
  const oceanFactor = smoothstep(-0.22, -0.52, c);
  y -= oceanFactor * 16;
  const mountainFactor = smoothstep(0.32, 0.72, c);
  y += mountainFactor * (14 + Math.max(0, h) * 14);
  // Soğuk biyomlarda yüksek platolar, çöl biyomunda daha düz kumullar
  if (tp > 0.35 && c > -0.1 && c < 0.35) {
    const flatT = smoothstep(0.35, 0.6, tp);
    y = y * (1 - flatT * 0.35) + (SEA_LEVEL + 6 + d * 1.8) * (flatT * 0.35);
  }
  // Nehir yatağı ve göletler: yumuşak kenarlı doğal su kanalları
  const ar = Math.abs(r);
  if (ar < 0.095 && y > SEA_LEVEL - 5) {
    const t = Math.max(0, 1 - ar / 0.095);
    const s = t * t * (3 - 2 * t);
    const target = SEA_LEVEL - 2;
    const depth = Math.min(6, Math.max(0, y - target));
    y -= depth * s;
  }
  y = Math.max(MIN_Y + 4, Math.min(156, Math.floor(y)));
  // Lav havuzu çukuru: zemin 1-2 blok aşağı çekilir (MC badlands gölü)
  if (y > SEA_LEVEL + 2 && y < 110) {
    y -= lavaPoolDepth(x, z, seedStr);
  }
  return y;
}

// Yüzey lav havuzu derinliği (MC badlands tarzı):
//   0 = havuz yok, 1-2 = çukur derinliği.
// Çok nadir (gürültü eşiği yüksek), spawn'dan uzak, deniz seviyesinin üstünde.
export function lavaPoolDepth(x, z, seedStr) {
  const { lava } = noises(seedStr);
  // Spawn çevresinde lav havuzu olmasın (doğumda ölüm tuzağı)
  const dx = x - 8, dz = z - 8;
  if (dx * dx + dz * dz < 96 * 96) return 0;
  const v = lava.fbm(x / 34 + 31.7, z / 34 - 17.3, 2);
  if (v <= 0.75) return 0;
  // Merkezde daha derin, kenarda sığ (MC: göl ortada derin)
  return Math.min(2, 1 + Math.floor((v - 0.75) * 10));
}

function triangleProb(y, minY, peakY, maxY) {
  if (y < minY || y > maxY) return 0;
  if (y <= peakY) return (y - minY) / Math.max(1, peakY - minY);
  return 1 - (y - peakY) / Math.max(1, maxY - peakY);
}

function oreAt(x, y, z, seedNum) {
  const r = hash3(x, y, z, seedNum ^ 0x9e3779b9);
  // elmas: -64..16, tepe -59 — MC 1.18+: en derinlerde, nadir
  if (y <= 16 && r < 0.006 * triangleProb(y, -64, -59, 16)) return 13;
  // altın: -64..32, tepe -16 (MC 1.18+: nadir, derin bloklar)
  if (y <= 32 && y >= -64) {
    const rg = hash3(x, y, z, seedNum ^ 0x51ab3f77);
    if (rg < 0.0035 * triangleProb(y, -64, -16, 32)) return 23;
  }
  // demir (derin damar): -64..20 tepe -24 (MC 1.18+: derin eşleşik demir damarları)
  if (y <= 20 && r > 0.995 && triangleProb(y, -64, -24, 20) > 0.5) return 12;
  // demir (normal): 16..110 tepe 60
  if (y > 16 && y <= 110 && r < 0.005 * triangleProb(y, 20, 60, 110)) return 12;
  // bakır: -64..96 tepe 48 (arta kalan orta oluşum)
  if (y >= -64 && y <= 96) {
    const rc = hash3(x, y, z, seedNum ^ 0x2c1bf76d);
    if (rc < 0.001 * triangleProb(y, -64, 48, 96)) return 81;
  }
  // lapis: -64..64 tepe 0 (derinliğe indikçe artar, nadir)
  if (y >= -64 && y <= 64) {
    const rl = hash3(x, y, z, seedNum ^ 0x6a09e667);
    if (rl < 0.0008 * triangleProb(y, -64, 0, 64)) return 75;
  }
  // redstone: -64..16 tepe -58 (en derinde yoğun)
  if (y >= -64 && y <= 16) {
    const rr = hash3(x, y, z, seedNum ^ 0x1b873593);
    if (rr < 0.005 * triangleProb(y, -64, -58, 16)) return 77;
  }
  // zümrüt: sadece yüksek tepelerde, çok nadir
  if (y >= -16 && y <= 150) {
    const re = hash3(x, y, z, seedNum ^ 0x55f0e11d);
    if (re < 0.00008 * triangleProb(y, -16, 130, 150)) return 79;
  }
  // kömür: 50..319 (dağlarda daha sık)
  if (y >= 50 && r < 0.006 * triangleProb(y, 50, 110, 319)) return 11;
  // çakıl cebi
  if (r > 0.993 && y < 60) return 15;
  return 0;
}

// Damar: merkez cevherin etrafına 2-4 ek blok (deterministik, chunk içi)
function veinInto(blocks, set, cx, cz, lx, y, lz, id, seedNum) {
  const n = 2 + Math.floor(hash3(lx + cx * 31, y, lz + cz * 17, seedNum ^ id) * 3);
  for (let i = 0; i < n; i++) {
    const dx = Math.floor(hash3(lx * 7 + i, y, lz * 3, seedNum ^ 0x11) * 3) - 1;
    const dy = Math.floor(hash3(lx * 3, y + i, lz * 5, seedNum ^ 0x22) * 3) - 1;
    const dz = Math.floor(hash3(lx * 5, y, lz * 7 + i, seedNum ^ 0x33) * 3) - 1;
    const bx = lx + dx, by = y + dy, bz = lz + dz;
    if (bx < 0 || bx > 15 || bz < 0 || bz > 15) continue;
    if (by < MIN_Y + 1 || by > MAX_Y) continue;
    const idx = (by - MIN_Y) * 256 + bz * 16 + bx;
    if (blocks[idx] === 3 || blocks[idx] === 17) blocks[idx] = id;
  }
}

// MC 1.21.1 "Classic Flat" (Düz): Y=-64 bedrock, Y=-63..-62 2× toprůk, Y=-61 çim, üstü hava.
// Cevher/mağara/ağaç/su YOK (vanilla superflag özelliği). Y sınırları ve anakaya katmanı aynı.
export const FLAT_Y = MIN_Y + 3; // çim yüzey seviyesi (-61)
export function generateFlatChunk(cx, cz, seedStr, seedNum) {
  const blocks = new Uint16Array(CHUNK_SIZE * WORLD_HEIGHT * CHUNK_SIZE);
  const set = (lx, y, lz, id) => {
    if (y < MIN_Y || y > MAX_Y) return;
    blocks[(y - MIN_Y) * 256 + lz * 16 + lx] = id;
  };
  for (let lx = 0; lx < 16; lx++) {
    for (let lz = 0; lz < 16; lz++) {
      set(lx, MIN_Y, lz, 10);     // bedrock (Y=-64)
      set(lx, MIN_Y + 1, lz, 2);  // toprak (Y=-63)
      set(lx, MIN_Y + 2, lz, 2);  // toprak (Y=-62)
      set(lx, MIN_Y + 3, lz, 1);  // çim (Y=-61)
    }
  }
  return blocks;
}

export function generateChunk(cx, cz, seedStr, seedNum) {
  const blocks = new Uint16Array(CHUNK_SIZE * WORLD_HEIGHT * CHUNK_SIZE);
  const set = (lx, y, lz, id) => {
    if (y < MIN_Y || y > MAX_Y) return;
    blocks[(y - MIN_Y) * 256 + lz * 16 + lx] = id;
  };
  const seed32 = seedNum & 0xffffffff;

  for (let lx = 0; lx < 16; lx++) {
    for (let lz = 0; lz < 16; lz++) {
      const wx = cx * 16 + lx, wz = cz * 16 + lz;
      const h = heightAt(wx, wz, seedStr);
      const { moist, temp } = noises(seedStr);
      const m = moist.fbm(wx / 110, wz / 110, 2);   // -1..1 nem
      const tp = temp.fbm(wx / 300, wz / 300, 2);   // -1..1 sıcaklık
      // Sahil kum bandı + sıcak kurak çöl biyomu + soğuk karlı tepeler
      const beachM = moist.fbm(wx / 55 + 7.7, wz / 55 - 13.3, 2);
      const nearShore = h >= SEA_LEVEL - 2 && h <= SEA_LEVEL + 1;
      const desertBiome = tp > 0.42 && m < -0.12 && h >= SEA_LEVEL && h < 92;
      const sandy = desertBiome || (nearShore && beachM > -0.3) || (m > 0.52 && h < SEA_LEVEL + 5) || (h === SEA_LEVEL + 1 && beachM > 0.15);
      const gravelPatch = !desertBiome && m < -0.52 && h <= SEA_LEVEL + 3;
      const snowy = h >= 100 || (tp < -0.42 && h >= SEA_LEVEL + 8);
      for (let y = MIN_Y; y <= h; y++) {
        let id = 3; // taş
        if (y === MIN_Y) id = 10; // bedrock
        else if (y < 0 && y > MIN_Y) {
          // tek hash ile deepslate/taş seç (iki hash yerine)
          const hr = hash3(wx, y, wz, seedNum);
          id = hr > 0.45 ? 17 : 3;
          if (y >= h - 6 && y < h) {
            const ore = oreAt(wx, y, wz, seedNum);
            if (ore) id = ore;
          }
        }
        else if (y === h) id = snowy ? 18 : gravelPatch ? 15 : (sandy ? 8 : 1);
        else if (y > h - 4) id = gravelPatch ? 15 : sandy ? 8 : 2;
        else {
          const ore = oreAt(wx, y, wz, seedNum);
          if (ore) id = ore;
        }
        // mağara: spaghetti (2 noise kesişimi), y<45 ve yüzeyden 5 altta
        if (id !== 10 && y < h - 5 && y > MIN_Y + 1 && y < 45) {
          const c1 = caveNoise(wx / 18, y / 16, wz / 18, seed32);
          const c2 = caveNoise(wx / 14 + 100, y / 12, wz / 14, seed32 ^ 0x5bd1e995);
          if (c1 * c1 + c2 * c2 < 0.018) {
            // derinlerde (< -8) kısmen lav dolu: mağaranın bazı boşluklarını lav yap
            const { lava } = noises(seedStr);
            const lavVal = lava.fbm(wx / 60, wz / 60, 2);
            if (y <= -8 && lavVal > 0.45) { set(lx, y, lz, 87); continue; }
            set(lx, y, lz, 0); continue;
          }
        }
        set(lx, y, lz, id);
      }
      // deniz/göl
      if (h < SEA_LEVEL) {
        for (let y = h + 1; y <= SEA_LEVEL; y++) set(lx, y, lz, 16);
        // su altı tabanı: kum/çakıl karışık (m'ye göre)
        const bi = (h - MIN_Y) * 256 + lz * 16 + lx;
        if (m < -0.3) blocks[bi] = 15;
        else if (blocks[bi] === 2 || blocks[bi] === 1) blocks[bi] = 8;
      }
    }
  }

  // Damar genişletme (2. geçiş, sadece cevher merkezlerinden)
  for (let i = 0; i < blocks.length; i++) {
    const id = blocks[i];
    if (id !== 11 && id !== 12 && id !== 13 && id !== 23 && id !== 75 && id !== 77 && id !== 79 && id !== 81) continue;
    // her cevherin ~%60'ı damar merkezi olur (aşırı yayılmayı önler)
    const y = MIN_Y + Math.floor(i / 256);
    const lz = Math.floor((i % 256) / 16), lx = i % 16;
    const wx = cx * 16 + lx, wz = cz * 16 + lz;
    if (hash3(wx, y, wz, seedNum ^ 0x77) < 0.6) {
      const set2 = (bx, by, bz, nid) => {
        if (by < MIN_Y || by > MAX_Y || bx < 0 || bx > 15 || bz < 0 || bz > 15) return;
        const j = (by - MIN_Y) * 256 + bz * 16 + bx;
        if (blocks[j] === 3 || blocks[j] === 17) blocks[j] = nid;
      };
      veinInto(blocks, set2, cx, cz, lx, y, lz, id, seedNum);
    }
  }

  // Doğal Yüzey Lav Havuzları (MC 1.21.1):
  // - Obsidyen yerine doğal Taş (3) kenarlık (obsidyen sadece su+lav temasında oluşur)
  // - Asla su altında, deniz/göl yakınında veya dik yamaçlarda havada asılı oluşmaz!
  {
    const poolDepthAt = (wx, wz) => lavaPoolDepth(wx, wz, seedStr);
    const isFlatDryPool = (wx, wz, h) => {
      if (h <= SEA_LEVEL + 4 || h > 98) return false;
      for (const [dx, dz] of [[3, 0], [-3, 0], [0, 3], [0, -3]]) {
        const nh = heightAt(wx + dx, wz + dz, seedStr);
        if (nh <= SEA_LEVEL + 2) return false;
        if (Math.abs(nh - h) > 2) return false;
      }
      return true;
    };
    const validLava = new Uint8Array(256);
    // 1) Havuz tabanı: yalnızca düz, kuru çukurlarda lav kaynağı (87) + altı taş (3)
    for (let lx = 0; lx < 16; lx++) {
      for (let lz = 0; lz < 16; lz++) {
        const wx = cx * 16 + lx, wz = cz * 16 + lz;
        if (poolDepthAt(wx, wz) <= 0) continue;
        const h = heightAt(wx, wz, seedStr);
        if (!isFlatDryPool(wx, wz, h)) continue;
        validLava[lz * 16 + lx] = 1;
        set(lx, h, lz, 87);
        set(lx, h - 1, lz, 3);
      }
    }
    // 2) Kenar çemberi: doğal Taş (3) sınır (lav dışarı taşmasın, obsidyen halkası yok)
    for (let lx = 0; lx < 16; lx++) {
      for (let lz = 0; lz < 16; lz++) {
        if (validLava[lz * 16 + lx]) continue;
        const wx = cx * 16 + lx, wz = cz * 16 + lz;
        let poolFloor = null;
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nlx = lx + dx, nlz = lz + dz;
          const isPool = (nlx >= 0 && nlx < 16 && nlz >= 0 && nlz < 16)
            ? validLava[nlz * 16 + nlx] === 1
            : (poolDepthAt(wx + dx, wz + dz) > 0 && isFlatDryPool(wx + dx, wz + dz, heightAt(wx + dx, wz + dz, seedStr)));
          if (isPool) { poolFloor = heightAt(wx + dx, wz + dz, seedStr); break; }
        }
        if (poolFloor === null) continue;
        const nh = heightAt(wx, wz, seedStr);
        if (nh <= SEA_LEVEL + 2) continue;
        const wallTop = Math.max(nh, poolFloor);
        for (let y = Math.min(nh, poolFloor); y <= wallTop; y++) set(lx, y, lz, 3);
      }
    }
  }

  // Ağaçlar: biyoma duyarlı (taygada ladin, ormanda meşe/huş, ovada seyrek)
  const rng = rngForChunk(seedNum, cx, cz);
  const { moist: moistN, temp: tempN } = noises(seedStr);
  const forest = moistN.fbm(cx * 16 / 120, cz * 16 / 120, 2);
  const chunkTemp = tempN.fbm(cx * 16 / 300, cz * 16 / 300, 2);
  const maxTrees = forest > 0.2 ? 4 : (forest > -0.05 ? 2 : 1);
  const treeCount = forest < -0.35 ? (rng() < 0.35 ? 1 : 0) : Math.max(1, Math.floor(rng() * maxTrees));
  const placedTrees = []; // ağaçlar yan yana olmasın (Manhattan mesafe >= 3)
  for (let t = 0; t < treeCount; t++) {
    const lx = 2 + Math.floor(rng() * 12);
    const lz = 2 + Math.floor(rng() * 12);
    let tooClose = false;
    for (const [px, pz] of placedTrees) {
      if (Math.abs(px - lx) + Math.abs(pz - lz) < 3) { tooClose = true; break; }
    }
    if (tooClose) continue;
    const wx = cx * 16 + lx, wz = cz * 16 + lz;
    const h = heightAt(wx, wz, seedStr);
    if (h <= SEA_LEVEL + 1 || h > MAX_Y - 8) continue;
    if (h >= 150) continue; // tepe katlarında ağaç yok
    const topId = blocks[(h - MIN_Y) * 256 + lz * 16 + lx];
    if (topId !== 1 && topId !== 18) continue; // çim veya karlı çim üstüne
    // Biyom türüne göre doğal ağaç seçimi
    const roll = rng();
    const spruceHere = topId === 18 || chunkTemp < -0.22 ? roll < 0.78 : roll < 0.22;
    const birchHere = !spruceHere && (forest > 0.15 ? roll < 0.55 : roll < 0.45);
    placedTrees.push([lx, lz]);
    const trunkId = spruceHere ? 68 : birchHere ? 65 : 5;
    const leafId = spruceHere ? 70 : birchHere ? 67 : 6;
    const trunk = 4 + Math.floor(rng() * 3) + (spruceHere ? 2 : 0); // ladin daha uzun
    set(lx, h, lz, 2); // ağaç gövdesi altı toprak olur (MC)
    for (let y = 1; y <= trunk; y++) set(lx, h + y, lz, trunkId);
    for (let dy = trunk - 2; dy <= trunk + 1; dy++) {
      const r = dy >= trunk ? 1 : 2;
      for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) {
        if (dx === 0 && dz === 0 && dy <= trunk) continue;
        if (Math.abs(dx) === r && Math.abs(dz) === r && rng() < 0.6) continue;
        const bx = lx + dx, by = h + dy, bz = lz + dz;
        if (bx < 0 || bx > 15 || bz < 0 || bz > 15) continue;
        const i = (by - MIN_Y) * 256 + bz * 16 + bx;
        if (blocks[i] === 0) blocks[i] = leafId;
      }
    }
  }

  // Yabani Çimen / Kısa Ot (Short Grass — ID 295): çimen bloklarının üzerinde doğal kümeler hâlinde
  for (let lx = 0; lx < 16; lx++) {
    for (let lz = 0; lz < 16; lz++) {
      const wx = cx * 16 + lx, wz = cz * 16 + lz;
      const h = heightAt(wx, wz, seedStr);
      if (h <= SEA_LEVEL || h >= MAX_Y - 2) continue;
      const topId = blocks[(h - MIN_Y) * 256 + lz * 16 + lx];
      if (topId !== 1) continue; // yalnızca yeşil çim bloğu (kar biyomu hariç)
      if (blocks[(h + 1 - MIN_Y) * 256 + lz * 16 + lx] !== 0) continue;
      const gRoll = hash3(wx, h, wz, seedNum ^ 0x71e3a219);
      if (gRoll < 0.14) set(lx, h + 1, lz, 295);
    }
  }
  return blocks;
}
