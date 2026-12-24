import * as THREE from 'three';
import { BLOCKS, defaultKindOf } from './blocks.js';
import { ITEMS } from './items.js';
import { faceTextureName } from '../core/atlas.js';
import { getCachedTexture } from '../core/textureCache.js';

// Kırılma çatlağı + blok partikülleri + yere düşen eşya entity'si.
// Renkler atlas tile'larının ortalamasından alınır (doğru blok rengi).
// Ayrıca yanan ateş (fire) blokları: 2'şer çapraz quad + animasyonlu canvas doku.

// MC 1.21.1 paritesi: düşen eşya 6000 tick (5 dk) sonra kaybolur, alma gecikmesi 10 tick
export const PICKUP_DELAY = 0.5; // yerden alma koruma süresi (sn, MC hissi)
export const DROP_CAP = 512;     // yere aynı anda bırakılabilecek eşya varlığı (MC'de pratikte yüksek; 60'tan 512'ye çıkarıldı)
export const DROP_LIFETIME = 300; // eşyanın despawn süresi (sn) — MC 6000 tick

function tileAvg(atlas, texName) {
  const key = 'avg:' + texName;
  tileAvg._c ??= {};
  if (tileAvg._c[key]) return tileAvg._c[key];
  try {
    const rect = atlas.uvMap[texName];
    const src = atlas.canvas;
    const sx = Math.floor(rect.u0 * src.width), sy = Math.floor((1 - rect.v1) * src.height);
    const sw = Math.max(1, Math.floor((rect.u1 - rect.u0) * src.width));
    const sh = Math.max(1, Math.floor((rect.v1 - rect.v0) * src.height));
    const g = src.getContext('2d', { willReadFrequently: true });
    const d = g.getImageData(sx, sy, sw, sh).data;
    let r = 0, gg = 0, b = 0, n = 0;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 128) continue;
      r += d[i]; gg += d[i + 1]; b += d[i + 2]; n++;
    }
    if (!n) return (tileAvg._c[key] = new THREE.Color(0x888888));
    // biyom tint'i — MC 1.21.1 doğrulanmış değerler
    const T = {
      grass_block_top: [145 / 255, 189 / 255, 89 / 255],  // #91BD59
      oak_leaves: [119 / 255, 171 / 255, 47 / 255],       // #77AB2F
      birch_leaves: [128 / 255, 167 / 255, 85 / 255],     // #80A755
      spruce_leaves: [97 / 255, 153 / 255, 97 / 255],     // #619961
      water_still: [63 / 255, 118 / 255, 228 / 255],      // #3F76E4
    }[texName];
    const col = new THREE.Color((r / n / 255) * (T?.[0] ?? 1), (gg / n / 255) * (T?.[1] ?? 1), (b / n / 255) * (T?.[2] ?? 1));
    return (tileAvg._c[key] = col);
  } catch { return (tileAvg._c[key] = new THREE.Color(0x888888)); }
}

function sideTex(id) {
  const b = BLOCKS[id];
  if (!b) return 'stone';
  return b.all ?? b.side;
}

// 5 aşamalı çatlak dokusu (bir kez üretilir, tekrar kullanılır)
const crackTexCache = [];
function crackTexture(stage) {
  if (crackTexCache[stage]) return crackTexCache[stage];
  const c = document.createElement('canvas');
  c.width = c.height = 16;
  const g = c.getContext('2d');
  g.clearRect(0, 0, 16, 16);
  g.strokeStyle = 'rgba(20,10,10,0.9)';
  g.lineWidth = 1;
  let seed = 1234 + stage * 777;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const lines = 2 + stage * 2;
  for (let i = 0; i < lines; i++) {
    g.beginPath();
    let x = 8, y = 8;
    g.moveTo(x, y);
    for (let s = 0; s < 4; s++) {
      x += (rnd() - 0.5) * 12; y += (rnd() - 0.5) * 12;
      g.lineTo(x, y);
    }
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter;
  crackTexCache[stage] = t;
  return t;
}

// Partikül miktarı oyun ayarından (graphics preset + Partiküller satırı). 'kapali' → 0, 'azaltilmis' → %35
function particleBudget() {
  try {
    const gs = (typeof window !== 'undefined' && window.gameSettings) || {};
    const p = gs.particles;
    if (p === 'kapali') return 0;
    if (p === 'azaltilmis') return 0.35;
    return 1;
  } catch { return 1; }
}

export class Effects {
  constructor(scene, atlas, getBlock) {
    this.scene = scene;
    this.atlas = atlas;
    this.getBlock = getBlock;
    this.parts = [];   // {m, vel, life}
    this.critParts = []; // {m, vel, life, maxLife} — MC 1.21.1 kritik vuruş partikülleri
    this.drops = [];   // {m, id, vel, age}
    this.fires = [];   // {m, x, y, z, age, sub} — Effects-managed fire meshes
    this.dropMatCache = {};
    this._fireTex = null; // paylaşılan alev kanvası dokusu (frame döngülü)
    this._fireFrame = 0;
    this._fireTick = 0;
    const cg = new THREE.BoxGeometry(1.004, 1.004, 1.004);
    this.crackMesh = new THREE.Mesh(cg, new THREE.MeshBasicMaterial({
      map: crackTexture(0), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2,
    }));
    this.crackMesh.visible = false;
    this.crackMesh.frustumCulled = false;
    scene.add(this.crackMesh);
    this.partGeo = new THREE.BoxGeometry(0.09, 0.09, 0.09);
    this.dropGeo = new THREE.BoxGeometry(0.28, 0.28, 0.28);
  }

  crack(x, y, z, prog) {
    const stage = Math.max(0, Math.min(4, Math.floor(prog * 5)));
    this.crackMesh.visible = true;
    this.crackMesh.position.set(x + 0.5, y + 0.5, z + 0.5);
    if (this.crackMesh.material.map !== crackTexture(stage)) {
      this.crackMesh.material.map = crackTexture(stage);
      this.crackMesh.material.needsUpdate = true;
    }
  }
  hideCrack() { this.crackMesh.visible = false; }
  clearAll() {
    try {
      for (const p of this.parts) { this.scene.remove(p.m); try { p.m.material.dispose(); } catch {} }
      for (const p of this.critParts) { this.scene.remove(p.m); try { p.m.material.dispose(); } catch {} }
      for (const d of this.drops) { this.scene.remove(d.m); }
      this.clearAllFire();
    } catch {}
    this.parts = []; this.critParts = []; this.drops = [];
    this.hideCrack();
  }

  // Yabancın animasyonlu alev dokusu (MC tarzı): tek canvas, 32 kare, her 0.13sn'de ilerler
  _fireTexture() {
    if (this._fireTex) return this._fireTex;
    try {
      const img = new Image();
      img.src = 'textures/fire_0.png';
      img.onload = () => { this._fireImg = img; this._fireReady = true; };
    } catch {}
    const c = document.createElement('canvas'); c.width = c.height = 16;
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter;
    this._fireTex = t;
    // İlk dolgu (yüklenene kadar kızıl)
    const g = c.getContext('2d');
    g.fillStyle = '#ff7a1a'; g.fillRect(0, 0, 16, 16);
    g.fillStyle = '#ffd23c'; g.fillRect(6, 2, 4, 5);
    return t;
  }
  attachFire(x, y, z) {
    // tek hücrelik ateş: 2 çapraz quad (X) + hafif dikey salınım
    if (this.fires.some((f) => f.x === x && f.y === y && f.z === z)) return;
    const tex = this._fireTexture();
    const mat = new THREE.MeshBasicMaterial({
      map: tex, transparent: true, alphaTest: 0.25, side: THREE.DoubleSide, depthWrite: false,
    });
    const geo = new THREE.PlaneGeometry(0.85, 0.85);
    const g = new THREE.Group();
    for (let i = 0; i < 2; i++) {
      const p = new THREE.Mesh(geo, mat);
      p.rotation.y = (i * Math.PI) / 2 + Math.PI / 4;
      g.add(p);
    }
    g.position.set(x + 0.5, y + 0.42, z + 0.5);
    this.scene.add(g);
    this.fires.push({ m: g, x, y, z, age: 0, sub: Math.random() * 0.2 });
  }
  detachFire(x, y, z) {
    for (let i = this.fires.length - 1; i >= 0; i--) {
      const f = this.fires[i];
      if (f.x === x && f.y === y && f.z === z) {
        this.scene.remove(f.m);
        for (const child of f.m.children) { child.geometry.dispose(); child.material?.dispose?.(); }
        this.fires.splice(i, 1);
      }
    }
  }
  fireAt(x, y, z) {
    return this.fires.some((f) => f.x === x && f.y === y && f.z === z);
  }
  clearAllFire() {
    for (const f of this.fires) { this.scene.remove(f.m); for (const c of f.m.children) { c.geometry?.dispose?.(); } }
    this.fires = [];
  }

  burst(x, y, z, id, n = 14) {
    const budget = particleBudget();
    if (budget <= 0) return;
    n = Math.max(1, Math.round(n * budget));
    const col = tileAvg(this.atlas, sideTex(id));
    for (let i = 0; i < n; i++) {
      if (this.parts.length > 220) { const p = this.parts.shift(); this.scene.remove(p.m); p.m.material.dispose(); }
      const m = new THREE.Mesh(this.partGeo, new THREE.MeshLambertMaterial({ color: col.clone().multiplyScalar(0.85 + Math.random() * 0.3) }));
      m.position.set(x + 0.2 + Math.random() * 0.6, y + 0.2 + Math.random() * 0.6, z + 0.2 + Math.random() * 0.6);
      this.scene.add(m);
      this.parts.push({
        m, life: 0.5 + Math.random() * 0.3,
        vel: new THREE.Vector3((Math.random() - 0.5) * 4, 2 + Math.random() * 3.5, (Math.random() - 0.5) * 4),
      });
    }
  }

  // MC 1.21.1 Kritik Vuruş Partikülü (yerel Faithful 1.21.1 textures/particle/critical_hit.png)
  _critTexture() {
    if (this._critTex) return this._critTex;
    this._critTex = getCachedTexture('textures/particle/critical_hit.png');
    return this._critTex;
  }

  // MC ölüm poof'u: devrilme bitiminde çıkan beyaz ölüm dumanı (yumuşak blob dokusu, tek seferlik)
  _poofTexture() {
    if (this._poofTex) return this._poofTex;
    const c = document.createElement('canvas');
    c.width = c.height = 16;
    const g = c.getContext('2d');
    const grad = g.createRadialGradient(8, 8, 1, 8, 8, 8);
    grad.addColorStop(0, 'rgba(255,255,255,0.95)');
    grad.addColorStop(0.55, 'rgba(245,245,245,0.65)');
    grad.addColorStop(1, 'rgba(240,240,240,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 16, 16);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    this._poofTex = t;
    return t;
  }

  spawnPoofParticles(x, y, z, count = 22) {
    const budget = particleBudget();
    if (budget <= 0) return;
    const n = Math.max(6, Math.round(count * budget));
    const tex = this._poofTexture();
    for (let i = 0; i < n; i++) {
      if (this.critParts.length > 140) {
        const old = this.critParts.shift();
        this.scene.remove(old.m);
        try { old.m.material.dispose(); } catch {}
      }
      const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false });
      const sp = new THREE.Sprite(mat);
      const sz = 0.3 + Math.random() * 0.3;
      sp.scale.set(sz, sz, 1);
      sp.position.set(
        x + (Math.random() - 0.5) * 0.7,
        y + (Math.random() - 0.5) * 1.1,
        z + (Math.random() - 0.5) * 0.7
      );
      this.scene.add(sp);
      const ang = Math.random() * Math.PI * 2;
      const spd = 0.5 + Math.random() * 1.1;
      const maxLife = 0.5 + Math.random() * 0.3;
      this.critParts.push({
        m: sp,
        life: maxLife,
        maxLife,
        vel: new THREE.Vector3(Math.cos(ang) * spd, 0.9 + Math.random() * 1.1, Math.sin(ang) * spd),
      });
    }
  }

  spawnCritParticles(x, y, z, count = 14) {
    const budget = particleBudget();
    if (budget <= 0) return;
    const n = Math.max(4, Math.round(count * budget));
    const tex = this._critTexture();
    for (let i = 0; i < n; i++) {
      if (this.critParts.length > 140) {
        const old = this.critParts.shift();
        this.scene.remove(old.m);
        try { old.m.material.dispose(); } catch {}
      }
      const shade = 0.85 + Math.random() * 0.15;
      const mat = new THREE.SpriteMaterial({
        map: tex,
        color: new THREE.Color(shade, shade * 0.96, shade * 0.88),
        transparent: true,
        depthWrite: false,
      });
      const sp = new THREE.Sprite(mat);
      const sz = 0.22 + Math.random() * 0.14;
      sp.scale.set(sz, sz, 1);
      sp.position.set(
        x + (Math.random() - 0.5) * 0.65,
        y + (Math.random() - 0.5) * 0.55,
        z + (Math.random() - 0.5) * 0.65
      );
      this.scene.add(sp);
      const ang = Math.random() * Math.PI * 2;
      const spd = 1.6 + Math.random() * 2.4;
      const maxLife = 0.42 + Math.random() * 0.25;
      this.critParts.push({
        m: sp,
        life: maxLife,
        maxLife,
        vel: new THREE.Vector3(Math.cos(ang) * spd, 1.4 + Math.random() * 2.2, Math.sin(ang) * spd),
      });
    }
  }

  // Ender İncisi ışınlanma mor/eflatun portal partikülleri
  spawnEnderParticles(x, y, z, count = 26) {
    const budget = particleBudget();
    if (budget <= 0) return;
    const n = Math.max(6, Math.round(count * budget));
    const palette = [0x9b30ff, 0xc855ff, 0x6a0dad, 0xe08cff];
    for (let i = 0; i < n; i++) {
      if (this.parts.length > 240) { const p = this.parts.shift(); this.scene.remove(p.m); p.m.material.dispose(); }
      const col = palette[i % palette.length];
      const m = new THREE.Mesh(this.partGeo, new THREE.MeshBasicMaterial({ color: col }));
      m.position.set(x + (Math.random() - 0.5) * 1.1, y + Math.random() * 1.7, z + (Math.random() - 0.5) * 1.1);
      this.scene.add(m);
      const ang = Math.random() * Math.PI * 2;
      const spd = 1.2 + Math.random() * 2.6;
      this.parts.push({
        m,
        life: 0.45 + Math.random() * 0.45,
        vel: new THREE.Vector3(Math.cos(ang) * spd, 1.2 + Math.random() * 2.5, Math.sin(ang) * spd),
      });
    }
  }

  // Kartopu çarpma kar partikülleri
  spawnSnowParticles(x, y, z, count = 12) {
    const budget = particleBudget();
    if (budget <= 0) return;
    const n = Math.max(4, Math.round(count * budget));
    for (let i = 0; i < n; i++) {
      if (this.parts.length > 240) { const p = this.parts.shift(); this.scene.remove(p.m); p.m.material.dispose(); }
      const m = new THREE.Mesh(this.partGeo, new THREE.MeshLambertMaterial({ color: i % 2 === 0 ? 0xf4fbff : 0xdbefff }));
      m.position.set(x + (Math.random() - 0.5) * 0.35, y + (Math.random() - 0.5) * 0.35, z + (Math.random() - 0.5) * 0.35);
      this.scene.add(m);
      this.parts.push({
        m,
        life: 0.35 + Math.random() * 0.25,
        vel: new THREE.Vector3((Math.random() - 0.5) * 4.5, 1.5 + Math.random() * 2.8, (Math.random() - 0.5) * 4.5),
      });
    }
  }

  // Resmi Faithful 1.21.1 Kalp partikülleri (hayvan çiftleştirme / aşk modu)
  spawnHeartParticles(x, y, z, count = 7) {
    const budget = particleBudget();
    if (budget <= 0) return;
    if (!this._heartTex) {
      const loader = new THREE.TextureLoader();
      const t = loader.load('textures/particle_heart.png');
      t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter;
      t.colorSpace = THREE.SRGBColorSpace;
      this._heartTex = t;
    }
    const n = Math.max(3, Math.round(count * budget));
    for (let i = 0; i < n; i++) {
      if (this.critParts.length > 140) {
        const old = this.critParts.shift();
        this.scene.remove(old.m);
        try { old.m.material.dispose(); } catch {}
      }
      const mat = new THREE.SpriteMaterial({ map: this._heartTex, transparent: true, depthWrite: false });
      const sp = new THREE.Sprite(mat);
      const sz = 0.24 + Math.random() * 0.12;
      sp.scale.set(sz, sz, 1);
      sp.position.set(x + (Math.random() - 0.5) * 0.8, y + 0.5 + Math.random() * 0.6, z + (Math.random() - 0.5) * 0.8);
      this.scene.add(sp);
      const maxLife = 0.75 + Math.random() * 0.35;
      this.critParts.push({ m: sp, life: maxLife, maxLife, vel: new THREE.Vector3((Math.random() - 0.5) * 0.6, 0.9 + Math.random() * 0.7, (Math.random() - 0.5) * 0.6) });
    }
  }

  // Resmi Faithful 1.21.1 Yeşil Büyüme / Kemik Tozu parıltı partikülleri
  spawnBoneMealParticles(x, y, z, count = 12) {
    const budget = particleBudget();
    if (budget <= 0) return;
    if (!this._boneTex) {
      const loader = new THREE.TextureLoader();
      const t = loader.load('textures/particle_bonemeal.png');
      t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter;
      t.colorSpace = THREE.SRGBColorSpace;
      this._boneTex = t;
    }
    const n = Math.max(5, Math.round(count * budget));
    for (let i = 0; i < n; i++) {
      if (this.critParts.length > 140) {
        const old = this.critParts.shift();
        this.scene.remove(old.m);
        try { old.m.material.dispose(); } catch {}
      }
      const mat = new THREE.SpriteMaterial({ map: this._boneTex, color: 0x55ff55, transparent: true, depthWrite: false });
      const sp = new THREE.Sprite(mat);
      const sz = 0.18 + Math.random() * 0.14;
      sp.scale.set(sz, sz, 1);
      sp.position.set(x + 0.5 + (Math.random() - 0.5) * 0.95, y + 0.25 + Math.random() * 0.75, z + 0.5 + (Math.random() - 0.5) * 0.95);
      this.scene.add(sp);
      const maxLife = 0.55 + Math.random() * 0.35;
      this.critParts.push({ m: sp, life: maxLife, maxLife, vel: new THREE.Vector3((Math.random() - 0.5) * 0.8, 0.7 + Math.random() * 0.9, (Math.random() - 0.5) * 0.8) });
    }
  }

  // MC gibi 6 yüzlü mini blok: [sağ, sol, üst, alt, ön, arka]
  // Eşyalar (id>=100) için düz item ikonlu küçük kutu.
  dropMats(id, kind = null) {
    const k = kind || defaultKindOf(id);
    const ck = k + ':' + id;
    if (!this.dropMatCache[ck]) {
      if (k === 'item') {
        const tex = ITEMS[id]?.tex || 'stick';
        const loader = new THREE.TextureLoader();
        const t = loader.load(`textures/${tex}.png`);
        t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter;
        t.colorSpace = THREE.SRGBColorSpace;
        const m = new THREE.MeshLambertMaterial({ map: t, transparent: true, alphaTest: 0.2 });
        this.dropMatCache[ck] = [m, m, m, m, m, m];
        return this.dropMatCache[ck];
      }
      const mk = (dir) => {
        const c = document.createElement('canvas'); c.width = c.height = 16;
        const g = c.getContext('2d');
        g.imageSmoothingEnabled = false;
        const texName = faceTextureName(id, dir);
        const rect = this.atlas.uvMap[texName] || this.atlas.uvMap['stone'];
        const src = this.atlas.canvas;
        g.drawImage(src, rect.u0 * src.width, (1 - rect.v1) * src.height,
          (rect.u1 - rect.u0) * src.width, (rect.v1 - rect.v0) * src.height, 0, 0, 16, 16);
        // biyom tint'i (üst, yan şeritle aynı yeşil) — MC 1.21.1 doğrulanmış değerler
        const T = { grass_block_top: '#91BD59', oak_leaves: '#77AB2F', birch_leaves: '#80A755', spruce_leaves: '#619961', water_still: '#3F76E4' }[texName];
        if (T) {
          const tmp = document.createElement('canvas'); tmp.width = tmp.height = 16;
          tmp.getContext('2d').drawImage(c, 0, 0);
          g.globalCompositeOperation = 'multiply'; g.fillStyle = T; g.fillRect(0, 0, 16, 16);
          g.globalCompositeOperation = 'destination-in'; g.drawImage(tmp, 0, 0);
          g.globalCompositeOperation = 'source-over';
        }
        const t = new THREE.CanvasTexture(c);
        t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter;
        t.colorSpace = THREE.SRGBColorSpace;
        return new THREE.MeshLambertMaterial({ map: t, transparent: true, alphaTest: 0.2 });
      };
      const side = mk('pz'), top = mk('py'), bottom = mk('ny');
      // BoxGeometry sıra: +x, -x, +y, -y, +z, -z
      this.dropMatCache[ck] = [side, side, top, bottom, side, side];
    }
    return this.dropMatCache[ck];
  }

  spawnDrop(id, x, y, z, vel = null, kind = null, dur = null) {
    // Yasak: su (16) ve ateş (86) yere düşmez / eşya olmaz — MC'de de düşmezler
    if (id === 16 || id === 86) return;
    const k = kind || defaultKindOf(id);
    if (this.drops.length > DROP_CAP) { const d = this.drops.shift(); this.scene.remove(d.m); this.dbg('drop-atıldı(eski)'); }
    const flat = k === 'item' || id === 21 || id === 197 || (BLOCKS[id]?.door && !BLOCKS[id].doorTop); // MC: eşyalar + düz bloklar (meşale/merdiven/kapı) 2D sprite
    const m = flat ? this.dropItemMesh(id, k) : new THREE.Mesh(this.dropGeo, this.dropMats(id, k));
    m.position.set(x + 0.5, y + 0.6, z + 0.5);
    m.rotation.y = Math.random() * Math.PI * 2; // rastgele yaw (MC)
    this.scene.add(m);
    this.drops.push({
      m, id, kind: k, dur: dur, flat, age: 0,
      vel: vel ? vel.clone() : new THREE.Vector3((Math.random() - 0.5) * 3, 4.5, (Math.random() - 0.5) * 3),
    });
    this.stat.spawned++;
    this.dbg(`spawn #${id} @${x},${y},${z}`);
  }

  // MC tarzı dik eşya: yere dikey, rastgele yaw ile döner (billboard değil)
  itemTexCache = {};
  itemTex(id, kind = 'item') {
    const ck = kind + ':' + id;
    if (!this.itemTexCache[ck]) {
      const tex = kind === 'item' ? (ITEMS[id]?.tex || 'stick') : (BLOCKS[id]?.door && !BLOCKS[id].doorTop ? `${BLOCKS[id].doorWood || 'oak'}_door_item` : (BLOCKS[id]?.all || 'torch'));
      this.itemTexCache[ck] = getCachedTexture(`textures/${tex}.png`);
    }
    return this.itemTexCache[ck];
  }
  dropItemMesh(id, kind = 'item') {
    const ck = kind + ':' + id;
    if (!this.dropItemGeo) this.dropItemGeo = new THREE.PlaneGeometry(0.38, 0.38);
    if (!this.dropItemMatCache) this.dropItemMatCache = {};
    if (!this.dropItemMatCache[ck]) {
      this.dropItemMatCache[ck] = new THREE.MeshLambertMaterial({
        map: this.itemTex(id, kind), transparent: true, alphaTest: 0.4, side: THREE.DoubleSide,
      });
    }
    const m = new THREE.Mesh(this.dropItemGeo, this.dropItemMatCache[ck]);
    // Dikey dur: düzlem X/Z düzleminde değil, Y ekseninde ayakta
    m.rotation.set(0, Math.random() * Math.PI * 2, 0);
    return m;
  }

  // Teşhis (?debug=drops): sayaçlar + son olaylar
  stat = { spawned: 0, picked: 0, expired: 0, voided: 0 };
  log = [];
  dbg(t) {
    this.log.unshift(`${new Date().toLocaleTimeString('tr-TR')}: ${t}`);
    if (this.log.length > 8) this.log.pop();
  }

  update(dt, playerPos, canPickup, onPickup) {
    // Ateş animasyonu: 0.13sn'de bir kare ilerlet + ufak dikey salınım
    this._fireTick += dt;
    if (this._fireTick >= 0.13 && this.fires.length) {
      this._fireTick = 0;
      try {
        if (this._fireReady && this._fireImg && this._fireTex) {
          this._fireFrame = (this._fireFrame + 1 + Math.floor(Math.random() * 6)) % 32;
          const c = this._fireTex.image;
          const g = c.getContext('2d');
          g.imageSmoothingEnabled = false;
          g.clearRect(0, 0, 16, 16);
          g.drawImage(this._fireImg, 0, this._fireFrame * 16, 16, 16, 0, 0, 16, 16);
          this._fireTex.needsUpdate = true;
        }
      } catch {}
      for (const f of this.fires) {
        f.age += 0.13;
        f.m.position.y = f.y + 0.42 + Math.sin(f.age * 9) * 0.03;
        f.m.scale.setScalar(0.92 + 0.12 * Math.abs(Math.sin(f.age * 7)));
      }
    }
    // partiküller
    for (let i = this.parts.length - 1; i >= 0; i--) {
      const p = this.parts[i];
      p.life -= dt;
      p.vel.y -= 14 * dt;
      p.m.position.addScaledVector(p.vel, dt);
      p.m.rotation.x += dt * 6; p.m.rotation.y += dt * 5;
      if (p.life <= 0) { this.scene.remove(p.m); p.m.material.dispose(); this.parts.splice(i, 1); }
    }
    // kritik vuruş partikülleri
    for (let i = this.critParts.length - 1; i >= 0; i--) {
      const p = this.critParts[i];
      p.life -= dt;
      p.vel.y -= 6.5 * dt;
      p.vel.multiplyScalar(Math.max(0, 1 - dt * 2.4));
      p.m.position.addScaledVector(p.vel, dt);
      p.m.material.opacity = Math.max(0, Math.min(1, p.life / p.maxLife));
      if (p.life <= 0) { this.scene.remove(p.m); try { p.m.material.dispose(); } catch {} this.critParts.splice(i, 1); }
    }
    // düşen eşyalar
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i];
      d.age += dt;
      // Ateş (86) veya Lav (87, 95-97) içindeki eşya yanıp yok olur (MC 1.21.1)
      const fbx = Math.floor(d.m.position.x), fby = Math.floor(d.m.position.y), fbz = Math.floor(d.m.position.z);
      const curB = this.getBlock ? this.getBlock(fbx, fby, fbz) : 0;
      const underB = this.getBlock ? this.getBlock(fbx, Math.floor(d.m.position.y - 0.25), fbz) : 0;
      const isBurnBlock = (b) => b === 86 || b === 87 || (b >= 95 && b <= 97);
      if (isBurnBlock(curB) || isBurnBlock(underB) || this.fireAt(fbx, fby, fbz)) {
        this.burst(fbx, fby, fbz, 3, 6);
        this.scene.remove(d.m); this.drops.splice(i, 1);
        this.stat.expired++; this.dbg(`ateş-lav-yanı #${d.id}`);
        continue;
      }
      if (d.age > DROP_LIFETIME) { this.scene.remove(d.m); this.drops.splice(i, 1); this.stat.expired++; this.dbg(`süre-doldu #${d.id}`); continue; }
      const toPlayer = new THREE.Vector3().subVectors(playerPos, d.m.position);
      toPlayer.y += 1;
      const dist = toPlayer.length();
      // Yerden alma koruması (PICKUP_DELAY): hemen geri alınmaz
      if (canPickup && d.age > PICKUP_DELAY && dist < 3) {
        toPlayer.normalize().multiplyScalar((4 - dist) * 3 * dt);
        d.m.position.add(toPlayer);
        if (dist < 1.1) {
          if (onPickup(d.id, d.kind, d.dur)) { this.scene.remove(d.m); this.drops.splice(i, 1); this.stat.picked++; this.dbg(`toplandı #${d.id}`); }
          continue;
        }
      } else {
        const isWat = (b) => b === 16 || (b >= 88 && b <= 94);
        const inWater = isWat(curB);
        if (inWater) {
          // MC 1.21.1: Suya atılan eşya hafif batıp kaldırma kuvvetiyle su yüzeyinde yüzer!
          d.vel.y = Math.min(2.2, d.vel.y + 16 * dt);
          d.vel.x *= Math.max(0, 1 - dt * 3.5);
          d.vel.z *= Math.max(0, 1 - dt * 3.5);
          const aboveWat = isWat(this.getBlock(fbx, fby + 1, fbz));
          const targetY = aboveWat ? (d.m.position.y + d.vel.y * dt) : Math.min(fby + 0.86, d.m.position.y + d.vel.y * dt);
          d.m.position.set(d.m.position.x + d.vel.x * dt, targetY, d.m.position.z + d.vel.z * dt);
        } else {
          d.vel.y -= 20 * dt;
          if (d.vel.y < -12) d.vel.y = -12;
          const nx = d.m.position.x + d.vel.x * dt;
          const ny = d.m.position.y + d.vel.y * dt;
          const nz = d.m.position.z + d.vel.z * dt;
          const below = this.getBlock(Math.floor(nx), Math.floor(ny - 0.2), Math.floor(nz));
          if (below === null) {
            d.vel.multiplyScalar(0.9);
          } else if (below && !isWat(below) && below !== 21 && below !== 86 && d.vel.y <= 0) {
            d.m.position.set(nx, Math.floor(ny - 0.2) + 1 + (d.flat ? 0.19 : 0.14), nz);
            d.vel.set(0, 0, 0);
          } else {
            d.m.position.set(nx, ny, nz);
            if (d.m.position.y < -80) { this.scene.remove(d.m); this.drops.splice(i, 1); this.stat.voided++; this.dbg(`boşluğa-düştü #${d.id}`); continue; }
          }
        }
      }
      if (d.flat) d.m.rotation.y += dt * 1.6; // dik eşya yavaşça Y'de döner
      else d.m.rotation.y += dt * 2;
      d.m.position.y += Math.sin(d.age * 2.2) * 0.0035; // hafif yukarı süzülme (MC bob)
    }
  }
}
