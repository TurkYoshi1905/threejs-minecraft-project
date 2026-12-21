import { BLOCKS } from './blocks.js';
import { fluidTypeOf, FLUID_WATER } from './sim.js';

// =========================================================================
// MC 1.21.1 TARIM, FİDANCILIK & ÇİM YAYILMASI MOTORU (js/world/farming.js)
// - Tarla Arazisi 2 aşamalı nem sistemi (Kuru 293 [moisture=0] <-> Islak 294 [moisture=1..7])
//   9x9 yatay (±4 blok, aynı Y veya Y+1) içinde su varsa nem=7; su yoksa kademeli kurur.
// - Ekin büyümesi: Buğday (340-347), Havuç (348-355), Patates (356-363). Islak tarlada ~3x hızlı!
// - Fidan büyümesi (296-299): üst boşluk + ışık kontrolü -> gerçek ağaç üretir.
// - Kemik Tozu: fidan ve ekinleri hızlandırılmış büyütür.
// - Çim Yayılması: aktif/yakın toprak (2) -> komşu 3x3x3 çim (1) varsa çime dönüşür.
// - Performans: 2 Hz zamanlanmış kuyruk, kare başına max 16 işlem (sıfır FPS düşüşü!).
// =========================================================================

export const FARMLAND_DRY = 293;
export const FARMLAND_MOIST = 294;
export const SHORT_GRASS_ID = 295;
export const SAPLING_IDS = { oak: 296, birch: 297, spruce: 298, dark_oak: 299 };

export const CROP_RANGES = {
  wheat:  { base: 340, maxStage: 7, seedItem: 338, produceItem: 337 },
  carrot: { base: 348, maxStage: 7, seedItem: 205, produceItem: 205 },
  potato: { base: 356, maxStage: 7, seedItem: 206, produceItem: 206 },
};

export function isFarmlandId(id) { return id === FARMLAND_DRY || id === FARMLAND_MOIST; }
export function isSaplingId(id) { return id >= 296 && id <= 299; }
export function isCropId(id) { return id >= 340 && id <= 363; }

export function cropInfoOf(id) {
  if (id >= 340 && id <= 347) return { type: 'wheat', stage: id - 340, base: 340, maxStage: 7 };
  if (id >= 348 && id <= 355) return { type: 'carrot', stage: id - 348, base: 348, maxStage: 7 };
  if (id >= 356 && id <= 363) return { type: 'potato', stage: id - 356, base: 356, maxStage: 7 };
  return null;
}

export function cropDropsFor(id) {
  const info = cropInfoOf(id);
  if (!info) return [];
  if (info.stage < info.maxStage) {
    // Olgunlaşmadan kırılırsa yalnızca 1 tohum/ürün
    return [{ id: CROP_RANGES[info.type].seedItem, count: 1, kind: 'item' }];
  }
  if (info.type === 'wheat') {
    const seeds = 1 + Math.floor(Math.random() * 3); // 1-3 tohum
    return [
      { id: 337, count: 1, kind: 'item' },
      { id: 338, count: seeds, kind: 'item' },
    ];
  }
  if (info.type === 'carrot') {
    return [{ id: 205, count: 2 + Math.floor(Math.random() * 4), kind: 'item' }]; // 2-5 havuç
  }
  return [{ id: 206, count: 1 + Math.floor(Math.random() * 5), kind: 'item' }]; // 1-5 patates
}

function fkey(x, y, z) { return `${x},${y},${z}`; }

export class FarmingManager {
  constructor() {
    this.farmland = new Map(); // "x,y,z" -> { moisture: 0..7, dryTicks: 0 }
    this.crops = new Map();    // "x,y,z" -> { nextGrowAt: ms }
    this.saplings = new Map(); // "x,y,z" -> { stage: 0|1, nextGrowAt: ms }
    this.dirtSpread = new Map(); // "x,y,z" -> { nextCheckAt: ms }
    this._tickAcc = 0;
  }

  clear() {
    this.farmland.clear();
    this.crops.clear();
    this.saplings.clear();
    this.dirtSpread.clear();
    this._tickAcc = 0;
  }

  serialize() {
    const fm = {};
    for (const [k, v] of this.farmland) fm[k] = v.moisture | 0;
    const sp = {};
    for (const [k, v] of this.saplings) sp[k] = v.stage | 0;
    return {
      farmland: fm,
      crops: [...this.crops.keys()].slice(0, 3000),
      saplings: sp,
    };
  }

  load(data) {
    this.clear();
    if (!data || typeof data !== 'object') return;
    const now = Date.now();
    if (data.farmland && typeof data.farmland === 'object') {
      for (const [k, m] of Object.entries(data.farmland)) {
        this.farmland.set(k, { moisture: Math.max(0, Math.min(7, m | 0)), dryTicks: 0 });
      }
    }
    if (Array.isArray(data.crops)) {
      for (const k of data.crops) {
        this.crops.set(String(k), { nextGrowAt: now + 8000 + Math.random() * 14000 });
      }
    }
    if (data.saplings && typeof data.saplings === 'object') {
      for (const [k, st] of Object.entries(data.saplings)) {
        this.saplings.set(k, { stage: st ? 1 : 0, nextGrowAt: now + 20000 + Math.random() * 35000 });
      }
    }
  }

  // Tarla etrafında yatayda ±4 blok (9x9) ve aynı Y veya Y+1 seviyesinde su var mı?
  hasNearbyWater(x, y, z, getBlock) {
    for (let dy = 0; dy <= 1; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        for (let dz = -4; dz <= 4; dz++) {
          if (dx === 0 && dz === 0 && dy === 0) continue;
          if (fluidTypeOf(getBlock(x + dx, y + dy, z + dz)) === FLUID_WATER) return true;
        }
      }
    }
    return false;
  }

  registerFarmland(x, y, z, getBlock, setBlock) {
    const wet = this.hasNearbyWater(x, y, z, getBlock);
    const moisture = wet ? 7 : 0;
    this.farmland.set(fkey(x, y, z), { moisture, dryTicks: 0 });
    const targetId = moisture > 0 ? FARMLAND_MOIST : FARMLAND_DRY;
    if (getBlock(x, y, z) !== targetId) setBlock(x, y, z, targetId);
  }

  registerCrop(x, y, z) {
    this.crops.set(fkey(x, y, z), { nextGrowAt: Date.now() + 9000 + Math.random() * 12000 });
  }

  registerSapling(x, y, z) {
    this.saplings.set(fkey(x, y, z), { stage: 0, nextGrowAt: Date.now() + 30000 + Math.random() * 45000 });
  }

  registerDirtCandidate(x, y, z) {
    if (this.dirtSpread.size > 1500) return;
    this.dirtSpread.set(fkey(x, y, z), { nextCheckAt: Date.now() + 12000 + Math.random() * 20000 });
  }

  onBlockRemoved(x, y, z) {
    const k = fkey(x, y, z);
    this.farmland.delete(k);
    this.crops.delete(k);
    this.saplings.delete(k);
    this.dirtSpread.delete(k);
  }

  // Kemik tozu uygulaması (fidan veya ekin üzerinde) -> true dönerse 1 adet harcanır!
  applyBoneMeal(x, y, z, getBlock, setBlock) {
    const id = getBlock(x, y, z);
    if (isCropId(id)) {
      const info = cropInfoOf(id);
      if (!info || info.stage >= info.maxStage) return false;
      const inc = 2 + Math.floor(Math.random() * 4); // MC 1.21.1: +2..+5 aşama
      const nextStage = Math.min(info.maxStage, info.stage + inc);
      setBlock(x, y, z, info.base + nextStage);
      this.registerCrop(x, y, z);
      return true;
    }
    if (isSaplingId(id)) {
      const k = fkey(x, y, z);
      const rec = this.saplings.get(k) || { stage: 0, nextGrowAt: Date.now() + 30000 };
      if (rec.stage === 0 && Math.random() < 0.55) {
        rec.stage = 1;
        this.saplings.set(k, rec);
        return true;
      }
      // Ağaca dönüştürmeyi dene!
      if (this.growTreeAt(x, y, z, id, getBlock, setBlock)) {
        this.saplings.delete(k);
        return true;
      }
      return true; // partikül + kemik tozu yine de harcanır (MC davranışı)
    }
    return false;
  }

  // Gerçek Minecraft ağaç üreticisi (Meşe, Huş, Ladin, Koyu Meşe)
  growTreeAt(x, y, z, saplingId, getBlock, setBlock) {
    const isSpruce = saplingId === SAPLING_IDS.spruce;
    const isBirch = saplingId === SAPLING_IDS.birch;
    const isDarkOak = saplingId === SAPLING_IDS.dark_oak;
    const trunkH = isSpruce ? (6 + Math.floor(Math.random() * 3)) : (4 + Math.floor(Math.random() * 3));
    // Üst boşluk kontrolü (en az trunkH + 1 blok açık olmalı)
    for (let dy = 1; dy <= trunkH + 1; dy++) {
      const bid = getBlock(x, y + dy, z);
      if (bid !== 0 && bid !== SHORT_GRASS_ID && !BLOCKS[bid]?.saydam) return false;
    }
    const trunkId = isSpruce ? 68 : isBirch ? 65 : isDarkOak ? 178 : 5;
    const leafId = isSpruce ? 70 : isBirch ? 67 : 6;

    // Fidanın altındaki bloğu toprak (2) yap, gövdeyi dik
    const below = getBlock(x, y - 1, z);
    if (below === 1 || isFarmlandId(below)) setBlock(x, y - 1, z, 2);
    for (let dy = 0; dy < trunkH; dy++) {
      setBlock(x, y + dy, z, trunkId);
    }
    // Yaprak tacı
    for (let dy = trunkH - 3; dy <= trunkH; dy++) {
      const r = dy >= trunkH - 1 ? 1 : 2;
      for (let dx = -r; dx <= r; dx++) {
        for (let dz = -r; dz <= r; dz++) {
          if (dx === 0 && dz === 0 && dy < trunkH) continue;
          if (Math.abs(dx) === r && Math.abs(dz) === r && (dy >= trunkH - 1 || Math.random() < 0.45)) continue;
          const bx = x + dx, by = y + dy, bz = z + dz;
          const cur = getBlock(bx, by, bz);
          if (cur === 0 || cur === SHORT_GRASS_ID) setBlock(bx, by, bz, leafId);
        }
      }
    }
    return true;
  }

  // 2 Hz optimize tarım tick'i (kare başına en fazla 16 işlem -> sıfır FPS düşüşü)
  update(dt, { getBlock, setBlock, isDaylight = true, onCropPop = null }) {
    this._tickAcc += dt;
    if (this._tickAcc < 0.5) return;
    this._tickAcc = 0;
    const now = Date.now();
    let budget = 16;

    // 1) Tarla 2 aşamalı nem & kuruma kontrolü
    for (const [k, st] of this.farmland) {
      if (budget <= 0) break;
      if (Math.random() > 0.25) continue;
      budget--;
      const [x, y, z] = k.split(',').map(Number);
      const id = getBlock(x, y, z);
      if (!isFarmlandId(id)) { this.farmland.delete(k); continue; }
      const aboveId = getBlock(x, y + 1, z);
      // Üstünde katı opak blok varsa tarla toprağa döner (MC)
      if (aboveId && !BLOCKS[aboveId]?.saydam) {
        setBlock(x, y, z, 2);
        this.farmland.delete(k);
        this.registerDirtCandidate(x, y, z);
        continue;
      }
      const wet = this.hasNearbyWater(x, y, z, getBlock);
      if (wet) {
        st.moisture = 7;
        st.dryTicks = 0;
        if (id !== FARMLAND_MOIST) setBlock(x, y, z, FARMLAND_MOIST);
      } else {
        if (st.moisture > 0) {
          st.moisture--;
          if (st.moisture === 0 && id !== FARMLAND_DRY) setBlock(x, y, z, FARMLAND_DRY);
        } else if (!isCropId(aboveId)) {
          // Üzerinde ekin yoksa ve kuruysa bir süre sonra normal toprağa dönüşür
          st.dryTicks = (st.dryTicks || 0) + 1;
          if (st.dryTicks >= 10) {
            setBlock(x, y, z, 2);
            this.farmland.delete(k);
            this.registerDirtCandidate(x, y, z);
          }
        }
      }
    }

    // 2) Ekin büyümesi (Buğday, Havuç, Patates)
    for (const [k, st] of this.crops) {
      if (budget <= 0) break;
      if (now < st.nextGrowAt) continue;
      budget--;
      const [x, y, z] = k.split(',').map(Number);
      const id = getBlock(x, y, z);
      const info = cropInfoOf(id);
      if (!info) { this.crops.delete(k); continue; }
      const below = getBlock(x, y - 1, z);
      if (!isFarmlandId(below)) {
        setBlock(x, y, z, 0);
        this.crops.delete(k);
        if (onCropPop) onCropPop(id, x, y, z);
        continue;
      }
      if (info.stage >= info.maxStage) {
        this.crops.delete(k);
        continue;
      }
      const moist = below === FARMLAND_MOIST;
      // Islak tarlada ~3x daha hızlı büyüme (MC 1.21.1)
      const growChance = isDaylight ? (moist ? 0.65 : 0.22) : (moist ? 0.20 : 0.06);
      if (Math.random() < growChance) {
        setBlock(x, y, z, info.base + info.stage + 1);
      }
      st.nextGrowAt = now + (moist ? 7000 + Math.random() * 8000 : 16000 + Math.random() * 14000);
    }

    // 3) Fidan büyümesi
    for (const [k, st] of this.saplings) {
      if (budget <= 0) break;
      if (now < st.nextGrowAt) continue;
      budget--;
      const [x, y, z] = k.split(',').map(Number);
      const id = getBlock(x, y, z);
      if (!isSaplingId(id)) { this.saplings.delete(k); continue; }
      if (isDaylight) {
        if (st.stage === 0) {
          st.stage = 1;
          st.nextGrowAt = now + 25000 + Math.random() * 30000;
        } else if (this.growTreeAt(x, y, z, id, getBlock, setBlock)) {
          this.saplings.delete(k);
        } else {
          st.nextGrowAt = now + 20000;
        }
      } else {
        st.nextGrowAt = now + 15000;
      }
    }

    // 4) Çim Yayılması (Grass Spread: Toprak -> Çim Bloğu)
    for (const [k, st] of this.dirtSpread) {
      if (budget <= 0) break;
      if (now < st.nextCheckAt) continue;
      budget--;
      const [x, y, z] = k.split(',').map(Number);
      if (getBlock(x, y, z) !== 2) { this.dirtSpread.delete(k); continue; }
      const above = getBlock(x, y + 1, z);
      if (above && !BLOCKS[above]?.saydam) {
        st.nextCheckAt = now + 20000;
        continue;
      }
      let hasGrassNeighbor = false;
      for (let dx = -1; dx <= 1 && !hasGrassNeighbor; dx++) {
        for (let dy = -1; dy <= 1 && !hasGrassNeighbor; dy++) {
          for (let dz = -1; dz <= 1 && !hasGrassNeighbor; dz++) {
            if (dx === 0 && dy === 0 && dz === 0) continue;
            if (getBlock(x + dx, y + dy, z + dz) === 1) hasGrassNeighbor = true;
          }
        }
      }
      if (hasGrassNeighbor && isDaylight && Math.random() < 0.55) {
        setBlock(x, y, z, 1);
        this.dirtSpread.delete(k);
      } else {
        st.nextCheckAt = now + 12000 + Math.random() * 16000;
      }
    }
  }
}
