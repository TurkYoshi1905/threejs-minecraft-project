import { CHUNK_SIZE, WORLD_HEIGHT, MIN_Y, MAX_Y, UNLOAD_DISTANCE } from '../core/config.js';
import { generateChunk, generateFlatChunk } from './worldgen.js';
import { buildChunkGeometry, bucketToMesh } from './mesher.js';
import { dbChunks } from '../core/idb.js';
import { BLOCKS } from './blocks.js';

// ChunkManager: Web Worker havuzlu sonsuz streaming, zaman bütçeli GPU yükleme,
// LRU unload, kirli chunk persist ve anlık blok düzenleme remesh'i.

function getGenBudget() { try { const v = window.gameSettings?.chunkLoad; return v === 'hizli' ? 6 : v === 'sakin' ? 2 : 4; } catch { return 4; } }
function getMeshBudget() { try { const v = window.gameSettings?.chunkLoad; return v === 'hizli' ? 8 : v === 'sakin' ? 2 : 4; } catch { return 4; } }
function getRenderDistance() {
  try {
    const gs = window && window.gameSettings;
    if (gs && typeof gs.renderDistance === 'number') return gs.renderDistance;
  } catch {}
  return 5;
}

const key = (cx, cz) => cx + ',' + cz;

// Komşu chunk'ın yalnızca 1 blok kalınlığındaki sınır dilimini çıkarır (6 KB, 16x daha az IPC)
function extractEdgeSlice(blocks, edge) {
  if (!blocks) return null;
  const out = new Uint16Array(16 * WORLD_HEIGHT);
  if (edge === 'nx') { // komşunun x=0 sütunu (+X komşumuz)
    for (let yi = 0; yi < WORLD_HEIGHT; yi++) {
      const yb = yi * 256, ob = yi * 16;
      for (let lz = 0; lz < 16; lz++) out[ob + lz] = blocks[yb + lz * 16];
    }
  } else if (edge === 'px') { // komşunun x=15 sütunu (-X komşumuz)
    for (let yi = 0; yi < WORLD_HEIGHT; yi++) {
      const yb = yi * 256, ob = yi * 16;
      for (let lz = 0; lz < 16; lz++) out[ob + lz] = blocks[yb + lz * 16 + 15];
    }
  } else if (edge === 'nz') { // komşunun z=0 satırı (+Z komşumuz)
    for (let yi = 0; yi < WORLD_HEIGHT; yi++) {
      const yb = yi * 256, ob = yi * 16;
      for (let lx = 0; lx < 16; lx++) out[ob + lx] = blocks[yb + lx];
    }
  } else if (edge === 'pz') { // komşunun z=15 satırı (-Z komşumuz)
    for (let yi = 0; yi < WORLD_HEIGHT; yi++) {
      const yb = yi * 256 + 15 * 16, ob = yi * 16;
      for (let lx = 0; lx < 16; lx++) out[ob + lx] = blocks[yb + lx];
    }
  }
  return out;
}

export class ChunkManager {
  constructor(scene, atlas, worldId, seedStr, seedNum, materials, worldType = 'default') {
    this.scene = scene;
    this.atlas = atlas;
    this.worldId = worldId;
    this.seedStr = seedStr;
    this.seedNum = seedNum;
    this.materials = materials; // {opaque, transparent, emissive}
    this.worldType = worldType === 'flat' ? 'flat' : 'default';
    this.chunks = new Map();
    this.genQueue = [];
    this.genInFlight = new Set();
    this.meshQueue = new Set();
    this.urgentMeshQueue = new Set(); // oyuncu blok kırma/koyma: anında ana thread remesh
    this.meshInFlight = new Set();
    this.uploadQueue = [];            // Worker'dan gelen hazır geometri tamponları
    this.saveQueue = new Map();       // key -> {cx,cz,blocks snapshot}
    this.meshBuilt = 0;
    this.lastCenter = [Infinity, Infinity];
    this.onChunkLoaded = null;
    this.onChunkUnloaded = null;

    // Web Worker havuzu (2..4 worker, destek yoksa otomatik senkron fallback)
    this.workers = [];
    this.workerIdx = 0;
    this.reqId = 1;
    this._pendingGen = new Map(); // reqId -> {k, resolve}
    this._initWorkers();
  }

  _initWorkers() {
    try {
      const count = Math.min(4, Math.max(2, ((navigator && navigator.hardwareConcurrency) || 4) - 1));
      const url = new URL('./chunk.worker.js', import.meta.url);
      for (let i = 0; i < count; i++) {
        const w = new Worker(url, { type: 'module' });
        w.onmessage = (e) => this._onWorkerMessage(e.data);
        w.onerror = () => { /* worker hatasında fallback'e düş */ this._disableWorkers(); };
        w.postMessage({ type: 'init', uvMap: this.atlas.uvMap });
        this.workers.push(w);
      }
    } catch {
      this._disableWorkers();
    }
  }

  _disableWorkers() {
    for (const w of this.workers) { try { w.terminate(); } catch {} }
    this.workers = [];
    this.genInFlight.clear();
    this.meshInFlight.clear();
  }

  dispose() {
    this._disableWorkers();
    for (const c of this.chunks.values()) {
      if (c.meshOp) { this.scene.remove(c.meshOp); c.meshOp.geometry.dispose(); }
      if (c.meshTr) { this.scene.remove(c.meshTr); c.meshTr.geometry.dispose(); }
      if (c.meshEm) { this.scene.remove(c.meshEm); c.meshEm.geometry.dispose(); }
      if (c.meshFl) { this.scene.remove(c.meshFl); c.meshFl.geometry.dispose(); }
      if (c.meshFw) { this.scene.remove(c.meshFw); c.meshFw.geometry.dispose(); }
    }
    this.chunks.clear();
    this.uploadQueue.length = 0;
  }

  _nextWorker() {
    const w = this.workers[this.workerIdx % this.workers.length];
    this.workerIdx++;
    return w;
  }

  _onWorkerMessage(msg) {
    if (!msg) return;
    if (msg.type === 'genDone') {
      const { reqId, cx, cz, blocks } = msg;
      const k = key(cx, cz);
      this.genInFlight.delete(k);
      const pending = this._pendingGen.get(reqId);
      if (pending) this._pendingGen.delete(reqId);
      // Hâlâ istenen menzil içindeyse chunk'ı ekle
      const rd = getRenderDistance();
      const unloadDist = Math.max(UNLOAD_DISTANCE, rd + 2);
      if (Math.max(Math.abs(cx - this.lastCenter[0]), Math.abs(cz - this.lastCenter[1])) > unloadDist && !pending) {
        return;
      }
      const c = this._registerChunk(cx, cz, blocks, false);
      if (pending) pending.resolve(c);
      return;
    }

    if (msg.type === 'meshDone') {
      const { cx, cz, version, op, tr, em, fl, fw } = msg;
      const k = key(cx, cz);
      this.meshInFlight.delete(k);
      const c = this.chunks.get(k);
      if (!c || c.meshVersion !== version) return; // eski veya unload edilmiş
      this.uploadQueue.push({ k, c, version, op, tr, em, fl, fw });
    }
  }

  _registerChunk(cx, cz, blocks, fromSave) {
    const k = key(cx, cz);
    if (this.chunks.has(k)) return this.chunks.get(k);
    const c = {
      cx, cz, blocks, dirty: false,
      meshOp: null, meshTr: null, meshEm: null, meshFl: null, meshFw: null,
      meshVersion: 1, hasMeshed: false,
      dispatchedNeighborMask: 0, // bit 0:+X, 1:-X, 2:+Z, 3:-Z
    };
    this.chunks.set(k, c);
    this.meshQueue.add(k);
    try { this.onChunkLoaded?.(c); } catch {}
    // Yeni chunk geldiğinde ona temas eden (N/S/E/W) komşular bu yeni sınırı görmediyse TEK SEFERLİK yeniden mesh et!
    // (In-flight veya upload kuyruğunda bekleyen komşular dâhil -> su/lav sınır duvarı asla kalmaz!)
    const adj = [
      [cx - 1, cz, 1], // (cx-1,cz)'nin +X komşusu biziz (bit 0)
      [cx + 1, cz, 2], // (cx+1,cz)'nin -X komşusu biziz (bit 1)
      [cx, cz - 1, 4], // (cx,cz-1)'nin +Z komşusu biziz (bit 2)
      [cx, cz + 1, 8], // (cx,cz+1)'nin -Z komşusu biziz (bit 3)
    ];
    for (const [nx, nz, bit] of adj) {
      const nk = key(nx, nz);
      const nc = this.chunks.get(nk);
      if (nc && (nc.hasMeshed || this.meshInFlight.has(nk) || !this.meshQueue.has(nk)) && !(nc.dispatchedNeighborMask & bit)) {
        nc.meshVersion++;
        this.meshQueue.add(nk);
      }
    }
    return c;
  }

  getBlock(x, y, z) {
    if (y < MIN_Y) return 10;
    if (y > MAX_Y) return 0;
    const cx = Math.floor(x / 16), cz = Math.floor(z / 16);
    const c = this.chunks.get(key(cx, cz));
    if (!c) return 0;
    const lx = x - cx * 16, lz = z - cz * 16;
    return c.blocks[(y - MIN_Y) * 256 + lz * 16 + lx];
  }

  getBlockOrUnknown(x, y, z) {
    if (y < MIN_Y) return 10;
    if (y > MAX_Y) return 0;
    const cx = Math.floor(x / 16), cz = Math.floor(z / 16);
    const c = this.chunks.get(key(cx, cz));
    if (!c) return null;
    const lx = x - cx * 16, lz = z - cz * 16;
    return c.blocks[(y - MIN_Y) * 256 + lz * 16 + lx];
  }

  setBlock(x, y, z, id) {
    if (y < MIN_Y || y > MAX_Y) return false;
    const cx = Math.floor(x / 16), cz = Math.floor(z / 16);
    const c = this.chunks.get(key(cx, cz));
    if (!c) return false;
    const lx = x - cx * 16, lz = z - cz * 16;
    c.blocks[(y - MIN_Y) * 256 + lz * 16 + lx] = id;
    c.dirty = true;
    this.enqueueMesh(cx, cz, true);
    if (lx === 0) this.enqueueMesh(cx - 1, cz, true);
    if (lx === 15) this.enqueueMesh(cx + 1, cz, true);
    if (lz === 0) this.enqueueMesh(cx, cz - 1, true);
    if (lz === 15) this.enqueueMesh(cx, cz + 1, true);
    try { this.onEdit?.(x, y, z, id); } catch {}
    return true;
  }

  // Sıfır donmalı toplu blok yazımı (TNT patlamaları + MP Rejoin tam dünya senkronu):
  // Tüm blokları tek döngüde Uint8Array'e yazar ve etkilenen her chunk'ı YALNIZCA 1 KEZ re-mesh eder!
  setBlocksBatch(edits, opts = {}) {
    if (!Array.isArray(edits) || !edits.length) return 0;
    const touched = new Set();
    let applied = 0;
    for (let i = 0; i < edits.length; i++) {
      const e = edits[i];
      const x = e[0], y = e[1], z = e[2], id = e[3];
      if (y < MIN_Y || y > MAX_Y) continue;
      const cx = Math.floor(x / 16), cz = Math.floor(z / 16);
      const ck = key(cx, cz);
      const c = this.chunks.get(ck);
      if (!c) continue;
      const lx = x - cx * 16, lz = z - cz * 16;
      c.blocks[(y - MIN_Y) * 256 + lz * 16 + lx] = id;
      c.dirty = true;
      touched.add(ck);
      if (lx === 0) touched.add(key(cx - 1, cz));
      if (lx === 15) touched.add(key(cx + 1, cz));
      if (lz === 0) touched.add(key(cx, cz - 1));
      if (lz === 15) touched.add(key(cx, cz + 1));
      applied++;
    }
    for (const ck of touched) {
      const [cx, cz] = ck.split(',').map(Number);
      this.enqueueMesh(cx, cz, true);
    }
    // onBatchEdit yerel fizik kancasıdır (destek süpürmesi): sessiz batch'lerde de (patlama/rejoin) çalışır
    if (this.onBatchEdit) {
      try { this.onBatchEdit(edits); } catch {}
    }
    return applied;
  }

  enqueueMesh(cx, cz, urgent = false) {
    const k = key(cx, cz);
    const c = this.chunks.get(k);
    if (!c) return;
    c.meshVersion++;
    if (urgent) this.urgentMeshQueue.add(k);
    else this.meshQueue.add(k);
  }

  async ensureChunk(cx, cz) {
    const k = key(cx, cz);
    if (this.chunks.has(k)) return this.chunks.get(k);
    // 1. DB'de var mı?
    try {
      const saved = await dbChunks.get(this.worldId, cx, cz);
      if (saved?.blocks && saved.blocks.length === 16 * WORLD_HEIGHT * 16) {
        return this._registerChunk(cx, cz, new Uint16Array(saved.blocks), true);
      }
    } catch { /* DB yoksa üret */ }
    // 2. Worker ile veya senkron üret
    if (this.workers.length > 0) {
      return new Promise((resolve) => {
        const reqId = this.reqId++;
        this.genInFlight.add(k);
        this._pendingGen.set(reqId, { k, resolve });
        this._nextWorker().postMessage({
          type: 'gen', reqId, cx, cz,
          seedStr: this.seedStr, seedNum: this.seedNum, worldType: this.worldType,
        });
      });
    }
    const blocks = this.worldType === 'flat'
      ? generateFlatChunk(cx, cz, this.seedStr, this.seedNum)
      : generateChunk(cx, cz, this.seedStr, this.seedNum);
    return this._registerChunk(cx, cz, blocks, false);
  }

  _dispatchGen(cx, cz) {
    const k = key(cx, cz);
    if (this.chunks.has(k) || this.genInFlight.has(k)) return;
    this.genInFlight.add(k);
    // Önce DB kontrol et (async), yoksa worker'a gönder
    dbChunks.get(this.worldId, cx, cz).then((saved) => {
      if (this.chunks.has(k)) { this.genInFlight.delete(k); return; }
      if (saved?.blocks && saved.blocks.length === 16 * WORLD_HEIGHT * 16) {
        this.genInFlight.delete(k);
        this._registerChunk(cx, cz, new Uint16Array(saved.blocks), true);
        return;
      }
      if (this.workers.length > 0) {
        const reqId = this.reqId++;
        this._nextWorker().postMessage({
          type: 'gen', reqId, cx, cz,
          seedStr: this.seedStr, seedNum: this.seedNum, worldType: this.worldType,
        });
      } else {
        this.genInFlight.delete(k);
        const blocks = this.worldType === 'flat'
          ? generateFlatChunk(cx, cz, this.seedStr, this.seedNum)
          : generateChunk(cx, cz, this.seedStr, this.seedNum);
        this._registerChunk(cx, cz, blocks, false);
      }
    }).catch(() => {
      this.genInFlight.delete(k);
      if (this.chunks.has(k)) return;
      if (this.workers.length > 0) {
        this.genInFlight.add(k);
        const reqId = this.reqId++;
        this._nextWorker().postMessage({
          type: 'gen', reqId, cx, cz,
          seedStr: this.seedStr, seedNum: this.seedNum, worldType: this.worldType,
        });
      } else {
        const blocks = this.worldType === 'flat'
          ? generateFlatChunk(cx, cz, this.seedStr, this.seedNum)
          : generateChunk(cx, cz, this.seedStr, this.seedNum);
        this._registerChunk(cx, cz, blocks, false);
      }
    });
  }

  _dispatchMesh(c) {
    const k = key(c.cx, c.cz);
    if (this.workers.length === 0) {
      this.remesh(c);
      return;
    }
    this.meshInFlight.add(k);
    const { cx, cz, blocks } = c;
    const cPx = this.chunks.get(key(cx + 1, cz));
    const cNx = this.chunks.get(key(cx - 1, cz));
    const cPz = this.chunks.get(key(cx, cz + 1));
    const cNz = this.chunks.get(key(cx, cz - 1));
    c.dispatchedNeighborMask = (cPx ? 1 : 0) | (cNx ? 2 : 0) | (cPz ? 4 : 0) | (cNz ? 8 : 0);
    const nPx = extractEdgeSlice(cPx?.blocks, 'nx');
    const nNx = extractEdgeSlice(cNx?.blocks, 'px');
    const nPz = extractEdgeSlice(cPz?.blocks, 'nz');
    const nNz = extractEdgeSlice(cNz?.blocks, 'pz');

    // Bu chunk içindeki özel blokların (meşale, fırın, kapı, sandık, merdiven, yatak, duvar merdiveni, çit kapısı, yönlü kabak) durumunu topla
    let torches = null, furnaces = null, doors = null, chests = null, stairs = null, beds = null, ladders = null, gates = null;
    const baseWX = cx * 16, baseWZ = cz * 16;
    for (let i = 0; i < blocks.length; i++) {
      const id = blocks[i];
      if (id !== 21 && id !== 22 && id !== 24 && id !== 25 && id !== 26 && id !== 27 && id !== 147 && id !== 148 && id !== 149 && id !== 169 && id !== 199 && id !== 214 && id !== 217 && !BLOCKS[id]?.door && !BLOCKS[id]?.bed && (id < 186 || id > 197)) continue;
      const y = MIN_Y + Math.floor(i / 256);
      const lz = Math.floor((i % 256) / 16), lx = i % 16;
      const wx = baseWX + lx, wz = baseWZ + lz;
      const ck = wx + ',' + y + ',' + wz;
      if (id === 21 && this.torchFacing) {
        if (!torches) torches = {};
        torches[ck] = this.torchFacing(wx, y, wz) || 0;
      } else if ((id === 22 || id === 24 || id === 199 || id === 214 || id === 217) && this.furnaceFacing) {
        if (!furnaces) furnaces = {};
        furnaces[ck] = this.furnaceFacing(wx, y, wz) || 0;
      } else if (BLOCKS[id]?.door && this.doorState) {
        const by = BLOCKS[id].doorTop ? y - 1 : y;
        const dk = wx + ',' + by + ',' + wz;
        if (!doors) doors = {};
        if (!doors[dk]) doors[dk] = this.doorState(wx, by, wz) || null;
      } else if (id === 27 && this.chestState) {
        if (!chests) chests = {};
        chests[ck] = this.chestState(wx, y, wz) || null;
      } else if (((id >= 186 && id <= 189) || (id >= 192 && id <= 196)) && this.stairFacing) {
        if (!stairs) stairs = {};
        stairs[ck] = this.stairFacing(wx, y, wz) || 0;
      } else if (BLOCKS[id]?.bed && this.bedFacing) {
        if (!beds) beds = {};
        beds[ck] = this.bedFacing(wx, y, wz) || 0;
      } else if (id === 197 && this.ladderFacing) {
        if (!ladders) ladders = {};
        ladders[ck] = this.ladderFacing(wx, y, wz) || 0;
      } else if ((id === 147 || id === 148 || id === 149 || id === 169) && this.gateState) {
        if (!gates) gates = {};
        gates[ck] = this.gateState(wx, y, wz) || null;
      }
    }

    const torchList = typeof this.torchListFn === 'function' ? (this.torchListFn(cx, cz) || []) : [];
    const transfers = [];
    if (nPx) transfers.push(nPx.buffer);
    if (nNx) transfers.push(nNx.buffer);
    if (nPz) transfers.push(nPz.buffer);
    if (nNz) transfers.push(nNz.buffer);

    this._nextWorker().postMessage({
      type: 'mesh',
      reqId: this.reqId++,
      cx, cz, version: c.meshVersion,
      blocks,
      nPx, nNx, nPz, nNz,
      torches, furnaces, doors, chests, torchList, stairs, beds, ladders, gates,
    }, transfers);
  }

  _applyMeshBuckets(c, op, tr, em, fl, fw) {
    if (c.meshOp) { this.scene.remove(c.meshOp); c.meshOp.geometry.dispose(); c.meshOp = null; }
    if (c.meshTr) { this.scene.remove(c.meshTr); c.meshTr.geometry.dispose(); c.meshTr = null; }
    if (c.meshEm) { this.scene.remove(c.meshEm); c.meshEm.geometry.dispose(); c.meshEm = null; }
    if (c.meshFl) { this.scene.remove(c.meshFl); c.meshFl.geometry.dispose(); c.meshFl = null; }
    if (c.meshFw) { this.scene.remove(c.meshFw); c.meshFw.geometry.dispose(); c.meshFw = null; }
    c.meshOp = bucketToMesh(op, this.materials.opaque, true);
    c.meshTr = bucketToMesh(tr, this.materials.transparent, false);
    c.meshEm = bucketToMesh(em, this.materials.emissive, false);
    c.meshFl = bucketToMesh(fl, this.materials.waterStill || this.materials.transparent, false);
    c.meshFw = bucketToMesh(fw, this.materials.waterFlow || this.materials.transparent, false);
    c.hasMeshed = true;
    this.meshBuilt++;
    if (c.meshOp) this.scene.add(c.meshOp);
    if (c.meshTr) this.scene.add(c.meshTr);
    if (c.meshEm) this.scene.add(c.meshEm);
    if (c.meshFl) this.scene.add(c.meshFl);
    if (c.meshFw) this.scene.add(c.meshFw);
  }

  updateStreaming(px, pz) {
    const pcx = Math.floor(px / 16), pcz = Math.floor(pz / 16);
    if (pcx === this.lastCenter[0] && pcz === this.lastCenter[1]) return;
    this.lastCenter = [pcx, pcz];
    const want = [];
    const rd = getRenderDistance();
    const unloadDist = Math.max(UNLOAD_DISTANCE, rd + 2);
    for (let r = 0; r <= rd; r++) {
      for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
        want.push([pcx + dx, pcz + dz]);
      }
    }
    want.sort((a, b) => (Math.abs(a[0] - pcx) + Math.abs(a[1] - pcz)) - (Math.abs(b[0] - pcx) + Math.abs(b[1] - pcz)));
    this.genQueue = want.filter(([cx, cz]) => !this.chunks.has(key(cx, cz)) && !this.genInFlight.has(key(cx, cz)));

    for (const [k, c] of this.chunks) {
      if (Math.max(Math.abs(c.cx - pcx), Math.abs(c.cz - pcz)) > unloadDist) {
        if (c.dirty && !this.saveQueue.has(k)) this.saveQueue.set(k, { cx: c.cx, cz: c.cz, blocks: c.blocks.slice() });
        if (c.meshOp) { this.scene.remove(c.meshOp); c.meshOp.geometry.dispose(); }
        if (c.meshTr) { this.scene.remove(c.meshTr); c.meshTr.geometry.dispose(); }
        if (c.meshEm) { this.scene.remove(c.meshEm); c.meshEm.geometry.dispose(); }
        if (c.meshFl) { this.scene.remove(c.meshFl); c.meshFl.geometry.dispose(); }
        if (c.meshFw) { this.scene.remove(c.meshFw); c.meshFw.geometry.dispose(); }
        try { this.onChunkUnloaded?.(c); } catch {}
        // Kaldırılan chunk'ın hayatta kalan komşularındaki komşu bitini temizle (geri gelince yeniden mesh edilebilsin)
        const uAdj = [[c.cx - 1, c.cz, 1], [c.cx + 1, c.cz, 2], [c.cx, c.cz - 1, 4], [c.cx, c.cz + 1, 8]];
        for (const [nx, nz, bit] of uAdj) {
          const nc = this.chunks.get(key(nx, nz));
          if (nc) nc.dispatchedNeighborMask &= ~bit;
        }
        this.chunks.delete(k);
        this.meshQueue.delete(k);
        this.urgentMeshQueue.delete(k);
      }
    }
  }

  async persistChunk(c) {
    try {
      await dbChunks.put(this.worldId, c.cx, c.cz, c.blocks);
      c.dirty = false;
    } catch {}
  }

  async processSaves(budget = 1) {
    let n = 0;
    for (const [k, s] of [...this.saveQueue]) {
      if (n >= budget) break;
      this.saveQueue.delete(k);
      try {
        const live = this.chunks.get(k);
        if (live && live.dirty) await this.persistChunk(live);
        else await dbChunks.put(this.worldId, s.cx, s.cz, s.blocks);
        n++;
      } catch {}
    }
  }

  async persistAllDirty() {
    for (const [k, c] of this.chunks) {
      if (c.dirty && !this.saveQueue.has(k)) this.saveQueue.set(k, { cx: c.cx, cz: c.cz, blocks: c.blocks.slice() });
    }
    await this.processSaves(4);
  }

  processQueues() {
    const t0 = performance.now();

    // 1) Acil meshler (oyuncu blok kırdı/koydu): 0 gecikme ile anında ana thread'de güncelle
    for (const k of [...this.urgentMeshQueue]) {
      this.urgentMeshQueue.delete(k);
      this.meshQueue.delete(k);
      const c = this.chunks.get(k);
      if (c) this.remesh(c);
    }

    // 2) Worker'dan tamamlanmış mesh'leri zaman bütçeli (max 3.5 ms/kare) GPU'ya yükle
    while (this.uploadQueue.length > 0) {
      const item = this.uploadQueue.shift();
      if (item.c && this.chunks.get(item.k) === item.c && item.c.meshVersion === item.version) {
        this._applyMeshBuckets(item.c, item.op, item.tr, item.em, item.fl, item.fw);
      }
      if (performance.now() - t0 > 3.5) break;
    }

    // 3) Yeni chunk üretim görevlerini Worker havuzuna dağıt
    const maxInFlightGen = this.workers.length ? this.workers.length * 2 : getGenBudget();
    let genDispatched = 0;
    const genBudget = getGenBudget();
    while (this.genQueue.length && this.genInFlight.size < maxInFlightGen && genDispatched < genBudget) {
      const [cx, cz] = this.genQueue.shift();
      const k = key(cx, cz);
      if (!this.chunks.has(k) && !this.genInFlight.has(k)) {
        this._dispatchGen(cx, cz);
        genDispatched++;
      }
    }

    // 4) Bekleyen mesh görevlerini Worker havuzuna dağıt
    const maxInFlightMesh = this.workers.length ? this.workers.length * 2 : getMeshBudget();
    let meshDispatched = 0;
    const meshBudget = getMeshBudget();
    for (const k of [...this.meshQueue]) {
      if (this.meshInFlight.size >= maxInFlightMesh || meshDispatched >= meshBudget) break;
      if (this.meshInFlight.has(k)) continue;
      this.meshQueue.delete(k);
      const c = this.chunks.get(k);
      if (c) {
        this._dispatchMesh(c);
        meshDispatched++;
      }
    }
  }

  remesh(c) {
    const { cx, cz } = c;
    c.dispatchedNeighborMask =
      (this.chunks.has(key(cx + 1, cz)) ? 1 : 0) |
      (this.chunks.has(key(cx - 1, cz)) ? 2 : 0) |
      (this.chunks.has(key(cx, cz + 1)) ? 4 : 0) |
      (this.chunks.has(key(cx, cz - 1)) ? 8 : 0);
    const { op, tr, em, fl, fw } = buildChunkGeometry(
      c.blocks, cx, cz, (x, y, z) => {
        const v = this.getBlockOrUnknown(x, y, z);
        return v === null ? -1 : v;
      },
      this.atlas.uvMap, MIN_Y, WORLD_HEIGHT,
      this.torchFacing || null,
      this.furnaceFacing || null,
      this.doorState || null,
      this.chestState || null,
      this.torchListFn || null,
      this.stairFacing || null,
      this.bedFacing || null,
      this.ladderFacing || null,
      this.gateState || null
    );
    this._applyMeshBuckets(c, op, tr, em, fl, fw);
  }
}
