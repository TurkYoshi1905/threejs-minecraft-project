import * as THREE from 'three';
import { playXpPickup, playLevelUp } from '../core/audio.js';

// MC 1.21.1 XP Küreleri (Experience Orbs), Küre Birleştirme (Orb Merging) ve Seviye (Level) Sistemi.
// Yerel Faithful 1.21.1 dokusu: textures/particle/experience_orb.png

const MAX_ORBS = 180;
const ORB_LIFETIME = 300; // 5 dakika (MC 6000 tick)
const MERGE_RADIUS = 1.75;
const MAGNET_RADIUS = 7.2;
const PICKUP_RADIUS = 1.15;

// MC 1.21.1 Resmi XP -> Sonraki Seviye Formülü
export function xpForNextLevel(level) {
  const L = Math.max(0, Math.floor(level));
  if (L <= 15) return 2 * L + 7;
  if (L <= 30) return 5 * L - 38;
  return 9 * L - 158;
}

// Değer aralığına göre XP küresi sprite boyutu
function orbScaleFor(val) {
  if (val >= 149) return 0.44;
  if (val >= 37) return 0.36;
  if (val >= 17) return 0.31;
  if (val >= 7) return 0.27;
  return 0.22;
}

// Faithful 64x64 experience_orb.png içinden tek bir 16x16 parlak küre karesi keser
function makeOrbTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 16;
  const g = c.getContext('2d');
  // Anında görünür parlak yeşil-sarı küre yedeği, PNG yüklenince Faithful pikselleriyle değişir
  const grad = g.createRadialGradient(8, 8, 1, 8, 8, 7);
  grad.addColorStop(0, '#f4ff8a');
  grad.addColorStop(0.55, '#68ff28');
  grad.addColorStop(1, 'rgba(30, 140, 10, 0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 16, 16);

  const tex = new THREE.CanvasTexture(c);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.colorSpace = THREE.SRGBColorSpace;

  const img = new Image();
  img.onload = () => {
    try {
      g.clearRect(0, 0, 16, 16);
      g.imageSmoothingEnabled = false;
      // 64x64 sheet'te (2,0) orta-parlak küre karesi (32..48, 0..16)
      const cell = Math.max(16, Math.floor(img.width / 4));
      g.drawImage(img, cell * 2, 0, cell, cell, 0, 0, 16, 16);
      tex.needsUpdate = true;
    } catch {}
  };
  img.src = 'textures/particle/experience_orb.png';
  return tex;
}

export class XPManager {
  constructor(scene, getBlock) {
    this.scene = scene;
    this.getBlock = getBlock;
    this.orbs = []; // { id, mesh, pos, vel, value, age, phase }
    this._nextId = 1;
    this._mergeAcc = 0;
    this._tex = makeOrbTexture();
    // Oyuncu XP state'i
    this.level = 0;
    this.progress = 0; // 0..1 arası (mevcut seviyedeki doluluk)
    this.total = 0;
    this.onChange = null;
  }

  resetPlayerXP() {
    this.level = 0;
    this.progress = 0;
    this.total = 0;
    this.onChange?.();
  }

  serializePlayer() {
    return {
      level: this.level | 0,
      progress: Math.round(this.progress * 10000) / 10000,
      total: this.total | 0,
    };
  }

  deserializePlayer(data) {
    if (!data || typeof data !== 'object') {
      this.resetPlayerXP();
      return;
    }
    this.level = Math.max(0, Math.floor(+data.level) || 0);
    this.progress = Math.max(0, Math.min(0.9999, Number(data.progress) || 0));
    this.total = Math.max(0, Math.floor(+data.total) || 0);
    this.onChange?.();
  }

  addXP(amount, silent = false) {
    const add = Math.max(0, Math.floor(amount));
    if (add <= 0) return;
    this.total += add;
    let curPoints = this.progress * xpForNextLevel(this.level) + add;
    let leveledUp = false;
    let crossedFive = false;
    while (curPoints >= xpForNextLevel(this.level)) {
      curPoints -= xpForNextLevel(this.level);
      this.level++;
      leveledUp = true;
      if (this.level % 5 === 0) crossedFive = true;
    }
    this.progress = Math.max(0, Math.min(0.9999, curPoints / xpForNextLevel(this.level)));
    if (!silent) {
      if (crossedFive || leveledUp) {
        try { crossedFive ? playLevelUp() : playXpPickup(); } catch {}
      } else {
        try { playXpPickup(); } catch {}
      }
    }
    this.onChange?.();
  }

  spawnOrb(x, y, z, value = 3, forcedId = null) {
    const val = Math.max(1, Math.floor(value));
    // Yakındaki küreyle anında birleş (Orb Merging — performans & FPS koruması)
    if (forcedId === null) {
      for (const o of this.orbs) {
        if (o.value >= 2477) continue;
        const dx = o.pos.x - x, dy = o.pos.y - y, dz = o.pos.z - z;
        if (dx * dx + dy * dy + dz * dz <= MERGE_RADIUS * MERGE_RADIUS) {
          o.value = Math.min(2477, o.value + val);
          o.age = 0;
          const sc = orbScaleFor(o.value);
          o.mesh.scale.set(sc, sc, 1);
          return o;
        }
      }
    }
    if (this.orbs.length >= MAX_ORBS) {
      const old = this.orbs.shift();
      this.scene.remove(old.mesh);
      try { old.mesh.material.dispose(); } catch {}
    }
    const mat = new THREE.SpriteMaterial({
      map: this._tex,
      color: new THREE.Color(0x8cff3a),
      transparent: true,
      depthWrite: false,
    });
    const sp = new THREE.Sprite(mat);
    const sc = orbScaleFor(val);
    sp.scale.set(sc, sc, 1);
    sp.position.set(x, y, z);
    this.scene.add(sp);
    const id = forcedId !== null ? forcedId : this._nextId++;
    if (forcedId !== null && forcedId >= this._nextId) this._nextId = forcedId + 1;
    const orb = {
      id,
      mesh: sp,
      pos: new THREE.Vector3(x, y, z),
      vel: new THREE.Vector3((Math.random() - 0.5) * 3.4, 2.8 + Math.random() * 1.8, (Math.random() - 0.5) * 3.4),
      value: val,
      age: 0,
      phase: Math.random() * Math.PI * 2,
    };
    this.orbs.push(orb);
    return orb;
  }

  removeById(id) {
    for (let i = this.orbs.length - 1; i >= 0; i--) {
      if (this.orbs[i].id === id) {
        this.scene.remove(this.orbs[i].mesh);
        try { this.orbs[i].mesh.material.dispose(); } catch {}
        this.orbs.splice(i, 1);
        return true;
      }
    }
    return false;
  }

  exportOrbs() {
    return this.orbs.map((o) => [
      o.id,
      o.value,
      Math.round(o.pos.x * 100) / 100,
      Math.round(o.pos.y * 100) / 100,
      Math.round(o.pos.z * 100) / 100,
    ]);
  }

  clear() {
    for (const o of this.orbs) {
      this.scene.remove(o.mesh);
      try { o.mesh.material.dispose(); } catch {}
    }
    this.orbs.length = 0;
  }

  update(dt, playerPos, canPickup = true, onPickupOrb = null) {
    if (!dt || dt <= 0 || !this.orbs.length) return;
    const t = performance.now() * 0.005;

    // 1) Küre hareketi, yerçekimi, manyetik çekim ve toplama
    for (let i = this.orbs.length - 1; i >= 0; i--) {
      const o = this.orbs[i];
      o.age += dt;
      if (o.age >= ORB_LIFETIME || o.pos.y < -80) {
        this.scene.remove(o.mesh);
        try { o.mesh.material.dispose(); } catch {}
        this.orbs.splice(i, 1);
        continue;
      }

      // Manyetik çekim (oyuncu 7.2 blok içindeyse hızlanarak çekilir)
      let pulled = false;
      if (canPickup && playerPos) {
        const dx = playerPos.x - o.pos.x;
        const dy = (playerPos.y + 0.9) - o.pos.y;
        const dz = playerPos.z - o.pos.z;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 <= PICKUP_RADIUS * PICKUP_RADIUS) {
          this.addXP(o.value);
          if (onPickupOrb) onPickupOrb(o.id);
          this.scene.remove(o.mesh);
          try { o.mesh.material.dispose(); } catch {}
          this.orbs.splice(i, 1);
          continue;
        }
        if (d2 <= MAGNET_RADIUS * MAGNET_RADIUS) {
          const d = Math.sqrt(d2) || 0.01;
          const strength = Math.pow(1 - d / MAGNET_RADIUS, 1.4) * 28;
          o.vel.x += (dx / d) * strength * dt;
          o.vel.y += (dy / d) * strength * dt;
          o.vel.z += (dz / d) * strength * dt;
          o.vel.clampLength(0, 12);
          pulled = true;
        }
      }

      if (!pulled) {
        o.vel.y -= 14 * dt;
        o.vel.x *= Math.max(0, 1 - dt * 3.5);
        o.vel.z *= Math.max(0, 1 - dt * 3.5);
      }

      const nx = o.pos.x + o.vel.x * dt;
      const ny = o.pos.y + o.vel.y * dt;
      const nz = o.pos.z + o.vel.z * dt;
      const bid = this.getBlock ? this.getBlock(Math.floor(nx), Math.floor(ny - 0.12), Math.floor(nz)) : 0;
      if (bid && bid !== 16 && bid !== 86 && bid !== 21 && !(bid >= 88 && bid <= 97) && !pulled && o.vel.y < 0) {
        o.pos.x = nx;
        o.pos.z = nz;
        o.pos.y = Math.floor(ny - 0.12) + 1.15;
        o.vel.y = 0;
      } else {
        o.pos.set(nx, ny, nz);
      }

      // Parlama & hafif süzülme animasyonu (yeşil <-> sarı-yeşil)
      const pulse = 0.5 + 0.5 * Math.sin(t + o.phase);
      o.mesh.position.set(o.pos.x, o.pos.y + Math.sin(t * 0.9 + o.phase) * 0.06, o.pos.z);
      o.mesh.material.color.setRGB(0.45 + pulse * 0.55, 1.0, 0.15 + (1 - pulse) * 0.25);
    }

    // 2) Periyodik Küre Birleştirme (her 0.25 sn'de bir)
    this._mergeAcc += dt;
    if (this._mergeAcc >= 0.25 && this.orbs.length > 1) {
      this._mergeAcc = 0;
      const r2 = MERGE_RADIUS * MERGE_RADIUS;
      for (let i = 0; i < this.orbs.length; i++) {
        const a = this.orbs[i];
        if (!a || a.value >= 2477) continue;
        for (let j = this.orbs.length - 1; j > i; j--) {
          const b = this.orbs[j];
          const dx = a.pos.x - b.pos.x, dy = a.pos.y - b.pos.y, dz = a.pos.z - b.pos.z;
          if (dx * dx + dy * dy + dz * dz <= r2) {
            a.value = Math.min(2477, a.value + b.value);
            a.age = Math.min(a.age, b.age);
            const sc = orbScaleFor(a.value);
            a.mesh.scale.set(sc, sc, 1);
            this.scene.remove(b.mesh);
            try { b.mesh.material.dispose(); } catch {}
            this.orbs.splice(j, 1);
          }
        }
      }
    }
  }
}
