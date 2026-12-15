import * as THREE from 'three';
import { BLOCKS } from './blocks.js';
import { getCachedTexture } from '../core/textureCache.js';

// MC 1.21.1 3D Tabela (Sign) Yöneticisi:
// - 4 ahşap türü (Meşe 200, Huş 201, Ladin 202, Koyu Meşe 203)
// - Yerde 16 açılı direkli prizma / Duvarda duvara yaslı levha prizması
// - Ön yüzde 4 satırlı net piksel Canvas yazı dokusu (önbellekli)
// - 4 satırlı MC 1.21.1 düzenleme modalı + IndexedDB / Export / Multiplayer senkronu

const WOOD_TEX = {
  oak: 'textures/oak_planks.png',
  birch: 'textures/birch_planks.png',
  spruce: 'textures/spruce_planks.png',
  dark_oak: 'textures/dark_oak_planks.png',
};

const _woodMats = new Map();
function getWoodMat(wood) {
  const key = wood || 'oak';
  if (_woodMats.has(key)) return _woodMats.get(key);
  const mat = new THREE.MeshLambertMaterial({ map: getCachedTexture(WOOD_TEX[key] || WOOD_TEX.oak) });
  _woodMats.set(key, mat);
  return mat;
}

const _sharedPostGeo = new THREE.BoxGeometry(2 / 16, 14 / 16, 2 / 16);
const _sharedBoardGeo = new THREE.BoxGeometry(16 / 16, 8 / 16, 2 / 16);
const _sharedTextGeo = new THREE.PlaneGeometry(15.2 / 16, 7.2 / 16);

function makeSignTextTexture(lines) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 256, 128);
  ctx.fillStyle = '#14100a';
  ctx.font = 'bold 20px "Press Start 2P", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const arr = Array.isArray(lines) ? lines : ['', '', '', ''];
  for (let i = 0; i < 4; i++) {
    const txt = String(arr[i] || '').slice(0, 16);
    if (!txt) continue;
    ctx.fillText(txt, 128, 22 + i * 28, 240);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class SignManager {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.scene.add(this.group);
    this.entries = new Map(); // "x,y,z" -> { x, y, z, id, wall, rot, lines, mesh, textMat, textTex }
    this._editingKey = null;
    this._onEditDone = null;
    this._bindModal();
  }

  _bindModal() {
    const modal = document.getElementById('signEditModal');
    const saveBtn = document.getElementById('signSaveBtn');
    const cancelBtn = document.getElementById('signCancelBtn');
    if (!modal || !saveBtn || !cancelBtn) return;

    const closeModal = (save) => {
      if (save && this._editingKey) {
        const lines = [0, 1, 2, 3].map((i) => {
          const inp = document.getElementById(`signLine${i}`);
          return (inp ? inp.value : '').slice(0, 16);
        });
        const entry = this.entries.get(this._editingKey);
        if (entry) {
          this.setSign(entry.x, entry.y, entry.z, { ...entry, lines });
          if (typeof this._onEditDone === 'function') {
            this._onEditDone({ x: entry.x, y: entry.y, z: entry.z, wood: entry.wood, wall: entry.wall, rot: entry.rot, lines });
          }
        }
      }
      this._editingKey = null;
      this._onEditDone = null;
      modal.classList.add('hidden');
    };

    saveBtn.onclick = () => closeModal(true);
    cancelBtn.onclick = () => closeModal(false);
    for (let i = 0; i < 4; i++) {
      const inp = document.getElementById(`signLine${i}`);
      if (!inp) continue;
      inp.addEventListener('keydown', (e) => {
        e.stopPropagation();
        if (e.key === 'Enter') {
          if (i < 3) document.getElementById(`signLine${i + 1}`)?.focus();
          else closeModal(true);
        } else if (e.key === 'Escape') {
          closeModal(false);
        }
      });
    }
  }

  isModalOpen() {
    const m = document.getElementById('signEditModal');
    return !!(m && !m.classList.contains('hidden'));
  }

  openEditor(x, y, z, onDone) {
    const key = `${x},${y},${z}`;
    const entry = this.entries.get(key);
    const modal = document.getElementById('signEditModal');
    if (!entry || !modal) return;
    try { if (document.pointerLockElement) document.exitPointerLock(); } catch {}
    this._editingKey = key;
    this._onEditDone = onDone || null;
    for (let i = 0; i < 4; i++) {
      const inp = document.getElementById(`signLine${i}`);
      if (inp) inp.value = entry.lines?.[i] || '';
    }
    modal.classList.remove('hidden');
    setTimeout(() => document.getElementById('signLine0')?.focus(), 20);
  }

  setSign(x, y, z, data) {
    const key = `${x},${y},${z}`;
    this.removeSign(x, y, z);

    const wood = data.wood || BLOCKS[data.id]?.signWood || 'oak';
    const wall = !!data.wall;
    const rot = Number.isFinite(data.rot) ? data.rot : 0;
    const lines = Array.isArray(data.lines)
      ? [0, 1, 2, 3].map((i) => String(data.lines[i] || '').slice(0, 16))
      : ['', '', '', ''];

    const root = new THREE.Group();
    const woodMat = getWoodMat(wood);
    const textTex = makeSignTextTexture(lines);
    const textMat = new THREE.MeshBasicMaterial({ map: textTex, transparent: true, depthWrite: false });

    const board = new THREE.Mesh(_sharedBoardGeo, woodMat);
    const textMesh = new THREE.Mesh(_sharedTextGeo, textMat);
    textMesh.position.z = 1.06 / 16;

    if (wall) {
      // Duvarda yaslı levha (rot: 0=+Z güneye bakar, 1=-Z kuzeye bakar, 2=+X doğuya bakar, 3=-X batıya bakar)
      const holder = new THREE.Group();
      board.position.set(0, 0.5, -7 / 16);
      textMesh.position.set(0, 0.5, -5.9 / 16);
      holder.add(board, textMesh);
      const angles = [0, Math.PI, Math.PI * 0.5, -Math.PI * 0.5];
      holder.rotation.y = angles[rot % 4] || 0;
      root.add(holder);
    } else {
      // Yerde 16 açılı direkli tabela
      const post = new THREE.Mesh(_sharedPostGeo, woodMat);
      post.position.y = 7 / 16;
      board.position.y = 14 / 16;
      textMesh.position.set(0, 14 / 16, 1.06 / 16);
      root.add(post, board, textMesh);
      root.rotation.y = (rot / 16) * Math.PI * 2;
    }

    root.position.set(x + 0.5, y, z + 0.5);
    this.group.add(root);
    this.entries.set(key, { x, y, z, wood, wall, rot, lines, mesh: root, textMat, textTex });
  }

  getSign(x, y, z) {
    return this.entries.get(`${x},${y},${z}`) || null;
  }

  removeSign(x, y, z) {
    const key = `${x},${y},${z}`;
    const old = this.entries.get(key);
    if (!old) return;
    this.group.remove(old.mesh);
    try { old.textMat?.dispose?.(); } catch {}
    try { old.textTex?.dispose?.(); } catch {}
    this.entries.delete(key);
  }

  clearAll() {
    for (const old of this.entries.values()) {
      this.group.remove(old.mesh);
      try { old.textMat?.dispose?.(); } catch {}
      try { old.textTex?.dispose?.(); } catch {}
    }
    this.entries.clear();
  }

  serialize() {
    const out = {};
    for (const [k, e] of this.entries) {
      out[k] = { wood: e.wood || 'oak', wall: e.wall, rot: e.rot, lines: e.lines };
    }
    return out;
  }

  load(obj) {
    this.clearAll();
    if (!obj || typeof obj !== 'object') return;
    for (const [k, v] of Object.entries(obj)) {
      const [x, y, z] = k.split(',').map(Number);
      if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z) && v) {
        this.setSign(x, y, z, v);
      }
    }
  }
}
