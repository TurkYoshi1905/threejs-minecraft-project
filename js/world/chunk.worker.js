import { MIN_Y, WORLD_HEIGHT } from '../core/config.js';
import { generateChunk, generateFlatChunk } from './worldgen.js';
import { buildChunkGeometry } from './mesherCore.js';

// Arka plan Web Worker: arazi üretimi (worldgen) + geometri üretimi (mesher).
// Ana thread'i bloklamadan Transferable ArrayBuffer ile sıfır kopya sonuç döner.

let cachedUvMap = null;

function packBucket(b) {
  if (!b || !b.idx.length) return null;
  return {
    pos: new Float32Array(b.pos),
    nor: new Float32Array(b.nor),
    uv: new Float32Array(b.uv),
    col: new Float32Array(b.col),
    idx: new Uint32Array(b.idx),
  };
}

function collectTransfers(packed, list) {
  if (!packed) return;
  list.push(packed.pos.buffer, packed.nor.buffer, packed.uv.buffer, packed.col.buffer, packed.idx.buffer);
}

self.onmessage = (e) => {
  const msg = e.data;
  if (!msg) return;

  if (msg.type === 'init') {
    cachedUvMap = msg.uvMap;
    return;
  }

  if (msg.type === 'gen') {
    const { reqId, cx, cz, seedStr, seedNum, worldType } = msg;
    const blocks = worldType === 'flat'
      ? generateFlatChunk(cx, cz, seedStr, seedNum)
      : generateChunk(cx, cz, seedStr, seedNum);
    self.postMessage({ type: 'genDone', reqId, cx, cz, blocks }, [blocks.buffer]);
    return;
  }

  if (msg.type === 'mesh') {
    const { reqId, cx, cz, version, blocks, nPx, nNx, nPz, nNz, torches, furnaces, doors, chests, torchList, stairs, beds, ladders, gates } = msg;
    if (!cachedUvMap) return;

    const baseWX = cx * 16, baseWZ = cz * 16;
    const getBlockGlobal = (wx, y, wz) => {
      if (y < MIN_Y) return 10;
      const yi = y - MIN_Y;
      if (yi >= WORLD_HEIGHT) return 0;
      const lx = wx - baseWX;
      const lz = wz - baseWZ;
      // Komşu chunk henüz yüklenmediyse -1 döndür (0/hava değil -> ufukta dikey su duvarı çizilmez!)
      if (lx === 16 && lz >= 0 && lz < 16) return nPx ? nPx[yi * 16 + lz] : -1;
      if (lx === -1 && lz >= 0 && lz < 16) return nNx ? nNx[yi * 16 + lz] : -1;
      if (lz === 16 && lx >= 0 && lx < 16) return nPz ? nPz[yi * 16 + lx] : -1;
      if (lz === -1 && lx >= 0 && lx < 16) return nNz ? nNz[yi * 16 + lx] : -1;
      return -1;
    };

    const getTorch = torches ? (x, y, z) => torches[x + ',' + y + ',' + z] || 0 : null;
    const getFurnace = furnaces ? (x, y, z) => furnaces[x + ',' + y + ',' + z] || 0 : null;
    const getDoor = doors ? (x, y, z) => doors[x + ',' + y + ',' + z] || null : null;
    const getChest = chests ? (x, y, z) => chests[x + ',' + y + ',' + z] || null : null;
    const getStair = stairs ? (x, y, z) => stairs[x + ',' + y + ',' + z] || 0 : null;
    const getBed = beds ? (x, y, z) => beds[x + ',' + y + ',' + z] || 0 : null;
    const getLadder = ladders ? (x, y, z) => ladders[x + ',' + y + ',' + z] || 0 : null;
    const getGate = gates ? (x, y, z) => gates[x + ',' + y + ',' + z] || null : null;

    const { op, tr, em, fl, fw } = buildChunkGeometry(
      blocks, cx, cz, getBlockGlobal, cachedUvMap, MIN_Y, WORLD_HEIGHT,
      getTorch, getFurnace, getDoor, getChest, torchList || [], getStair, getBed, getLadder, getGate
    );

    const pOp = packBucket(op);
    const pTr = packBucket(tr);
    const pEm = packBucket(em);
    const pFl = packBucket(fl);
    const pFw = packBucket(fw);
    const transfers = [];
    collectTransfers(pOp, transfers);
    collectTransfers(pTr, transfers);
    collectTransfers(pEm, transfers);
    collectTransfers(pFl, transfers);
    collectTransfers(pFw, transfers);

    self.postMessage(
      { type: 'meshDone', reqId, cx, cz, version, op: pOp, tr: pTr, em: pEm, fl: pFl, fw: pFw },
      transfers
    );
  }
};
