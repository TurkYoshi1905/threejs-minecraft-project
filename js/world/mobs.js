import * as THREE from 'three';
import { BLOCKS, isOpaque } from './blocks.js';
import { playHit, playCreeperHiss, playBowShoot, playExplode } from '../core/audio.js';

// MC 1.21.1 Gece Mob Sistemi: Zombi, İskelet, Creeper, Örümcek.
// Faithful 1.21.1 entity dokuları ile eklemli 3D modeller, gece spawn, gündüz yanma,
// fizik/çarpışma, AI, iskelet okları, creeper patlaması ve savaş/drop entegrasyonu.

const PX = 1 / 16; // 1 Minecraft pikseli = 1/16 blok
const MAX_MOBS = 9;          // MC 1.21.1 dengeli yerel mob limiti (oyuncu çevresi dolmasın)
const MAX_NEAR_MOBS = 4;     // 32 blok yakında en fazla 4 düşman mob
const MIN_SPAWN_DIST = 24;   // MC 1.21.1 güvenli çember: 24 blok içine asla doğmaz
const MAX_SPAWN_DIST = 60;
const DESPAWN_DIST = 68;     // anında despawn mesafesi
const SOFT_DESPAWN_DIST = 32;

// Minecraft standart kutu UV eşlemesi: (w, h, d) piksel boyutu, (u, v) sol-üst köşe, (tw, th) doku boyutu
function mcBoxGeometry(w, h, d, u, v, tw, th) {
  const g = new THREE.BoxGeometry(w * PX, h * PX, d * PX);
  // BoxGeometry yüz sırası: 0:+X(left), 1:-X(right), 2:+Y(top), 3:-Y(bottom), 4:+Z(front), 5:-Z(back)
  const setFaceUV = (faceIdx, x, y, fw, fh, flipX = false) => {
    const u0 = x / tw, u1 = (x + fw) / tw;
    const v1 = 1 - y / th, v0 = 1 - (y + fh) / th;
    const uv = g.attributes.uv;
    const o = faceIdx * 4;
    if (!flipX) {
      uv.setXY(o + 0, u0, v1);
      uv.setXY(o + 1, u1, v1);
      uv.setXY(o + 2, u0, v0);
      uv.setXY(o + 3, u1, v0);
    } else {
      uv.setXY(o + 0, u1, v1);
      uv.setXY(o + 1, u0, v1);
      uv.setXY(o + 2, u1, v0);
      uv.setXY(o + 3, u0, v0);
    }
  };
  setFaceUV(0, u + d + w, v + d, d, h);      // +X (sol yan)
  setFaceUV(1, u,         v + d, d, h);      // -X (sağ yan)
  setFaceUV(2, u + d,     v,     w, d);      // +Y (üst)
  setFaceUV(3, u + d + w, v,     w, d);      // -Y (alt)
  setFaceUV(4, u + d,     v + d, w, h);      // +Z (ön)
  setFaceUV(5, u + d + w + d, v + d, w, h);  // -Z (arka)
  g.attributes.uv.needsUpdate = true;
  return g;
}

function makePart(w, h, d, u, v, tw, th, mat, px = 0, py = 0, pz = 0, ox = 0, oy = 0, oz = 0) {
  const pivot = new THREE.Group();
  pivot.position.set(px * PX, py * PX, pz * PX);
  const mesh = new THREE.Mesh(mcBoxGeometry(w, h, d, u, v, tw, th), mat);
  mesh.position.set(ox * PX, oy * PX, oz * PX);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  pivot.add(mesh);
  return { pivot, mesh };
}

function loadEntityTexture(path) {
  const tex = new THREE.TextureLoader().load(path);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  return tex;
}

function createFireSprite() {
  const c = document.createElement('canvas');
  c.width = c.height = 16;
  const g = c.getContext('2d');
  g.fillStyle = '#ff6a00'; g.fillRect(2, 4, 12, 12);
  g.fillStyle = '#ffae00'; g.fillRect(4, 2, 8, 12);
  g.fillStyle = '#fff080'; g.fillRect(6, 5, 4, 9);
  const t = new THREE.CanvasTexture(c);
  t.magFilter = THREE.NearestFilter;
  t.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false }));
  sp.scale.set(1.1, 1.3, 1);
  sp.position.set(0, 1.0, 0);
  sp.visible = false;
  return sp;
}

function buildZombieModel(mat) {
  const root = new THREE.Group();
  const body = makePart(8, 12, 4, 16, 16, 64, 64, mat, 0, 18, 0, 0, 0, 0);
  const head = makePart(8, 8, 8, 0, 0, 64, 64, mat, 0, 24, 0, 0, 4, 0);
  const armL = makePart(4, 12, 4, 40, 16, 64, 64, mat, 6, 22, 0, 0, -4, 0);
  const armR = makePart(4, 12, 4, 40, 16, 64, 64, mat, -6, 22, 0, 0, -4, 0);
  armL.pivot.rotation.x = -Math.PI * 0.45;
  armR.pivot.rotation.x = -Math.PI * 0.45;
  const legL = makePart(4, 12, 4, 0, 16, 64, 64, mat, 2, 12, 0, 0, -6, 0);
  const legR = makePart(4, 12, 4, 0, 16, 64, 64, mat, -2, 12, 0, 0, -6, 0);
  root.add(body.pivot, head.pivot, armL.pivot, armR.pivot, legL.pivot, legR.pivot);
  const fire = createFireSprite();
  root.add(fire);
  return { root, head: head.pivot, limbs: [legL.pivot, legR.pivot], arms: [armL.pivot, armR.pivot], fire };
}

function buildSkeletonModel(mat) {
  const root = new THREE.Group();
  const body = makePart(8, 12, 4, 16, 16, 64, 32, mat, 0, 18, 0, 0, 0, 0);
  const head = makePart(8, 8, 8, 0, 0, 64, 32, mat, 0, 24, 0, 0, 4, 0);
  const armL = makePart(2, 12, 2, 40, 16, 64, 32, mat, 5, 22, 0, 0, -5, 0);
  const armR = makePart(2, 12, 2, 40, 16, 64, 32, mat, -5, 22, 0, 0, -5, 0);
  armL.pivot.rotation.x = -Math.PI * 0.42;
  armR.pivot.rotation.x = -Math.PI * 0.42;
  // Basit 3D yay iskeletin sağ elinde
  const bowMat = new THREE.MeshLambertMaterial({ color: 0x6b4a26 });
  const bow = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.72, 0.14), bowMat);
  bow.position.set(0, -0.58, 0.18);
  armR.pivot.add(bow);
  const legL = makePart(2, 12, 2, 0, 16, 64, 32, mat, 2, 12, 0, 0, -6, 0);
  const legR = makePart(2, 12, 2, 0, 16, 64, 32, mat, -2, 12, 0, 0, -6, 0);
  root.add(body.pivot, head.pivot, armL.pivot, armR.pivot, legL.pivot, legR.pivot);
  const fire = createFireSprite();
  root.add(fire);
  return { root, head: head.pivot, limbs: [legL.pivot, legR.pivot], arms: [armL.pivot, armR.pivot], fire };
}

function buildCreeperModel(mat) {
  const root = new THREE.Group();
  const body = makePart(8, 12, 4, 16, 16, 64, 32, mat, 0, 12, 0, 0, 0, 0);
  const head = makePart(8, 8, 8, 0, 0, 64, 32, mat, 0, 18, 0, 0, 4, 0);
  const fl = makePart(4, 6, 4, 0, 16, 64, 32, mat, 2, 6, 4, 0, -3, 0);
  const fr = makePart(4, 6, 4, 0, 16, 64, 32, mat, -2, 6, 4, 0, -3, 0);
  const bl = makePart(4, 6, 4, 0, 16, 64, 32, mat, 2, 6, -4, 0, -3, 0);
  const br = makePart(4, 6, 4, 0, 16, 64, 32, mat, -2, 6, -4, 0, -3, 0);
  root.add(body.pivot, head.pivot, fl.pivot, fr.pivot, bl.pivot, br.pivot);
  return { root, head: head.pivot, limbs: [fl.pivot, fr.pivot, bl.pivot, br.pivot], arms: [], fire: null };
}

function buildSpiderModel(mat, eyesMat) {
  const root = new THREE.Group();
  const head = makePart(8, 8, 8, 32, 4, 64, 32, mat, 0, 9, 7, 0, 0, 0);
  // Parlayan kırmızı gözler
  if (eyesMat) {
    const eyes = new THREE.Mesh(mcBoxGeometry(8.1, 8.1, 8.1, 32, 4, 64, 32), eyesMat);
    head.pivot.add(eyes);
  }
  const thorax = makePart(6, 6, 6, 0, 0, 64, 32, mat, 0, 9, 0, 0, 0, 0);
  const abdomen = makePart(10, 8, 12, 0, 12, 64, 32, mat, 0, 9, -9, 0, 0, 0);
  const limbs = [];
  const legAngles = [0.65, 0.25, -0.25, -0.65];
  for (let i = 0; i < 4; i++) {
    const zOff = 2 - i * 2.2;
    const legL = makePart(16, 2, 2, 18, 0, 64, 32, mat, 3, 9, zOff, 7, 0, 0);
    legL.pivot.rotation.y = legAngles[i];
    legL.pivot.rotation.z = -0.58;
    const legR = makePart(16, 2, 2, 18, 0, 64, 32, mat, -3, 9, zOff, -7, 0, 0);
    legR.pivot.rotation.y = -legAngles[i];
    legR.pivot.rotation.z = 0.58;
    root.add(legL.pivot, legR.pivot);
    limbs.push(legL.pivot, legR.pivot);
  }
  root.add(head.pivot, thorax.pivot, abdomen.pivot);
  return { root, head: head.pivot, limbs, arms: [], fire: null };
}

const MOB_SPECS = {
  zombie:   { hp: 20, speed: 2.6, dmg: 3, radius: 0.35, height: 1.9, burns: true,  range: 1.75, cd: 1.0, drops: [[220, 1, 2]] },
  skeleton: { hp: 20, speed: 2.5, dmg: 3, radius: 0.32, height: 1.9, burns: true,  range: 13.0, cd: 2.0, drops: [[221, 1, 2], [222, 1, 2]] },
  creeper:  { hp: 20, speed: 2.4, dmg: 0, radius: 0.35, height: 1.7, burns: false, range: 3.0,  cd: 1.5, drops: [[132, 1, 2]] },
  spider:   { hp: 16, speed: 3.7, dmg: 2, radius: 0.65, height: 0.9, burns: false, range: 1.85, cd: 0.85, drops: [[223, 1, 2], [224, 0, 1]] },
};

export class MobManager {
  constructor(scene) {
    this.scene = scene;
    this.mobs = [];
    this.arrows = [];
    this.spawnTimer = 0;
    this.nextSpawnIn = 6 + Math.random() * 4;
    this._textures = {
      zombie: loadEntityTexture('textures/entity/zombie.png'),
      skeleton: loadEntityTexture('textures/entity/skeleton.png'),
      creeper: loadEntityTexture('textures/entity/creeper.png'),
      spider: loadEntityTexture('textures/entity/spider.png'),
      spiderEyes: loadEntityTexture('textures/entity/spider_eyes.png'),
    };
  }

  clear() {
    for (const m of this.mobs) {
      this.scene.remove(m.model.root);
      m.mat.dispose();
    }
    this.mobs.length = 0;
    for (const a of this.arrows) {
      this.scene.remove(a.mesh);
    }
    this.arrows.length = 0;
  }

  _makeMaterial(type) {
    return new THREE.MeshLambertMaterial({
      map: this._textures[type],
      alphaTest: 0.5,
      transparent: false,
    });
  }

  summon(type, x, y, z) {
    const spec = MOB_SPECS[type];
    if (!spec) return null;
    const mat = this._makeMaterial(type);
    let model;
    if (type === 'zombie') model = buildZombieModel(mat);
    else if (type === 'skeleton') model = buildSkeletonModel(mat);
    else if (type === 'creeper') model = buildCreeperModel(mat);
    else {
      const eyesMat = new THREE.MeshBasicMaterial({
        map: this._textures.spiderEyes,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      model = buildSpiderModel(mat, eyesMat);
    }
    model.root.position.set(x, y, z);
    this.scene.add(model.root);

    const mob = {
      type,
      spec,
      mat,
      model,
      pos: new THREE.Vector3(x, y, z),
      vel: new THREE.Vector3(),
      yaw: Math.random() * Math.PI * 2,
      hp: spec.hp,
      maxHp: spec.hp,
      onGround: false,
      walkPhase: Math.random() * 6,
      attackCd: 0.5,
      hurtTimer: 0,
      burnTimer: 0,
      fuseTimer: -1, // Creeper fünyesi
      aggro: false,
      wanderYaw: Math.random() * Math.PI * 2,
      wanderT: 2 + Math.random() * 3,
      dead: false,
      deathTimer: 0,
      farTimer: 0,
    };
    this.mobs.push(mob);
    return mob;
  }

  _isSolid(getBlock, bx, by, bz) {
    const id = getBlock(bx, by, bz);
    if (!id) return false;
    const b = BLOCKS[id];
    if (!b || b.sivi || b.desteksiz || id === 86) return false;
    return true;
  }

  _collides(getBlock, x, y, z, r, h) {
    const minX = Math.floor(x - r), maxX = Math.floor(x + r);
    const minY = Math.floor(y),     maxY = Math.floor(y + h - 0.01);
    const minZ = Math.floor(z - r), maxZ = Math.floor(z + r);
    for (let by = minY; by <= maxY; by++) {
      for (let bz = minZ; bz <= maxZ; bz++) {
        for (let bx = minX; bx <= maxX; bx++) {
          if (this._isSolid(getBlock, bx, by, bz)) return true;
        }
      }
    }
    return false;
  }

  _hasOpenSky(getBlock, x, y, z) {
    const bx = Math.floor(x), bz = Math.floor(z);
    for (let by = Math.floor(y + 2); by < Math.floor(y + 40); by++) {
      if (isOpaque(getBlock(bx, by, bz))) return false;
    }
    return true;
  }

  _isValidSpawnFloor(id) {
    if (!id || !isOpaque(id)) return false;
    // Yaprak, cam, ana kaya, kapı, sandık, meşale, sıvı üstüne mob doğmaz (MC 1.21.1)
    if (id === 6 || id === 9 || id === 10 || id === 21 || id === 25 || id === 26 || id === 27 || id === 67 || id === 70) return false;
    return true;
  }

  _trySpawnNightMob(hooks) {
    if (this.mobs.length >= MAX_MOBS) return;
    const { playerPos, getBlock, isNearLight } = hooks;
    // Yakın 32 blok içinde zaten yeterli mob varsa yeni doğurma
    let nearCount = 0;
    for (const m of this.mobs) {
      if (m.pos.distanceToSquared(playerPos) < SOFT_DESPAWN_DIST * SOFT_DESPAWN_DIST) nearCount++;
    }
    if (nearCount >= MAX_NEAR_MOBS) return;

    // En fazla 4 deneme ile geçerli karanlık yüzey bul
    for (let attempt = 0; attempt < 4; attempt++) {
      const angle = Math.random() * Math.PI * 2;
      const dist = MIN_SPAWN_DIST + Math.random() * (MAX_SPAWN_DIST - MIN_SPAWN_DIST);
      const sx = Math.floor(playerPos.x + Math.cos(angle) * dist);
      const sz = Math.floor(playerPos.z + Math.sin(angle) * dist);

      // Başka bir mobun 9 blok yakınına üst üste doğma
      let crowded = false;
      for (const m of this.mobs) {
        const dx = m.pos.x - (sx + 0.5), dz = m.pos.z - (sz + 0.5);
        if (dx * dx + dz * dz < 81) { crowded = true; break; }
      }
      if (crowded) continue;

      const baseY = Math.floor(playerPos.y);
      let sy = null;
      for (let y = baseY + 14; y >= baseY - 14; y--) {
        const below = getBlock(sx, y - 1, sz);
        const b0 = getBlock(sx, y, sz);
        const b1 = getBlock(sx, y + 1, sz);
        if (this._isValidSpawnFloor(below) && b0 === 0 && b1 === 0) {
          sy = y;
          break;
        }
      }
      if (sy === null) continue;
      if (isNearLight && isNearLight(sx, sy, sz)) continue;

      const r = Math.random();
      const type = r < 0.35 ? 'zombie' : r < 0.60 ? 'skeleton' : r < 0.80 ? 'creeper' : 'spider';
      this.summon(type, sx + 0.5, sy, sz + 0.5);
      return;
    }
  }

  _shootArrow(mob, targetPos) {
    const start = mob.pos.clone();
    start.y += 1.45;
    const to = targetPos.clone();
    to.y += 1.1;
    const diff = to.sub(start);
    const horiz = Math.hypot(diff.x, diff.z);
    diff.y += horiz * 0.14; // yerçekimi telafisi
    diff.normalize();
    const speed = 22;

    const grp = new THREE.Group();
    const shaft = new THREE.Mesh(
      new THREE.BoxGeometry(0.05, 0.05, 0.55),
      new THREE.MeshLambertMaterial({ color: 0x8b6b3e })
    );
    const tip = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 0.08, 0.1),
      new THREE.MeshLambertMaterial({ color: 0xbfc4cc })
    );
    tip.position.z = 0.28;
    grp.add(shaft, tip);
    grp.position.copy(start);
    grp.lookAt(start.clone().add(diff));
    this.scene.add(grp);

    this.arrows.push({
      mesh: grp,
      pos: start,
      vel: diff.multiplyScalar(speed),
      life: 6.0,
    });
    playBowShoot();
  }

  raycastMob(origin, dir, maxDist = 4.5) {
    let best = null, bestDist = maxDist;
    for (const m of this.mobs) {
      if (m.dead) continue;
      // Küre/silindir yaklaşımı ile hızlı ve tutarlı isabet
      const r = m.spec.radius + 0.25;
      const cx = m.pos.x, cy = m.pos.y + m.spec.height * 0.5, cz = m.pos.z;
      const ox = cx - origin.x, oy = cy - origin.y, oz = cz - origin.z;
      const proj = ox * dir.x + oy * dir.y + oz * dir.z;
      if (proj < 0 || proj > bestDist) continue;
      const px = origin.x + dir.x * proj;
      const py = origin.y + dir.y * proj;
      const pz = origin.z + dir.z * proj;
      if (py < m.pos.y - 0.15 || py > m.pos.y + m.spec.height + 0.15) continue;
      const d2 = (px - cx) * (px - cx) + (pz - cz) * (pz - cz);
      if (d2 <= r * r) {
        bestDist = proj;
        best = m;
      }
    }
    return best;
  }

  hitMob(mob, dmg, knockDir, hooks) {
    if (!mob || mob.dead) return false;
    mob.hp -= dmg;
    mob.hurtTimer = 0.28;
    mob.aggro = true;
    mob.vel.x += knockDir.x * 6.5;
    mob.vel.z += knockDir.z * 6.5;
    mob.vel.y = Math.max(mob.vel.y, 4.2);
    mob.onGround = false;
    playHit();

    if (mob.hp <= 0) {
      mob.dead = true;
      mob.deathTimer = 0.45;
      // Gerçek eşyaları tek tek yere düşür (MC 1.21.1 mob drop tablosu — alınabilir item)
      if (hooks?.spawnDrop) {
        for (const [itemId, minC, maxC] of mob.spec.drops) {
          const count = minC + Math.floor(Math.random() * (maxC - minC + 1));
          for (let c = 0; c < count; c++) {
            hooks.spawnDrop(itemId, mob.pos.x - 0.5, mob.pos.y + 0.1, mob.pos.z - 0.5, 'item');
          }
        }
      }
    }
    return true;
  }

  update(dt, hooks) {
    if (!dt || dt <= 0) return;
    const { playerPos, timeOfDay, gamemode, playerDead, getBlock, damagePlayer, onCreeperExplode } = hooks;
    const isNight = timeOfDay >= 13188 && timeOfDay <= 22812; // MC 1.21.1 gerçek düşman mob gecesi
    const isDay = timeOfDay < 12542 || timeOfDay > 23460;

    // 1) Gece olunca MC 1.21.1 ritmiyle dengeli mob spawn (8–12 sn aralık)
    if (isNight) {
      this.spawnTimer += dt;
      if (this.spawnTimer >= this.nextSpawnIn) {
        this.spawnTimer = 0;
        this.nextSpawnIn = 8 + Math.random() * 4;
        this._trySpawnNightMob(hooks);
      }
    }

    // 2) Mob güncelleme
    for (let i = this.mobs.length - 1; i >= 0; i--) {
      const m = this.mobs[i];

      // Ölüm animasyonu
      if (m.dead) {
        m.deathTimer -= dt;
        m.mat.color.setHex(0xff6666);
        m.model.root.rotation.z = Math.min(Math.PI * 0.5, (0.45 - m.deathTimer) * 4.5);
        if (m.deathTimer <= 0) {
          this.scene.remove(m.model.root);
          m.mat.dispose();
          this.mobs.splice(i, 1);
        }
        continue;
      }

      const dx = playerPos.x - m.pos.x;
      const dy = playerPos.y - m.pos.y;
      const dz = playerPos.z - m.pos.z;
      const distSq = dx * dx + dy * dy + dz * dz;
      const dist = Math.sqrt(distSq);

      // Uzaklaşınca anında despawn (>68) veya 32+ blokta 30 sn sonra yumuşak despawn (MC 1.21.1)
      if (dist > SOFT_DESPAWN_DIST) m.farTimer += dt;
      else m.farTimer = 0;
      const softDespawn = m.farTimer > 30 && Math.random() < dt * 0.08;
      if (dist > DESPAWN_DIST || m.pos.y < -80 || softDespawn) {
        this.scene.remove(m.model.root);
        m.mat.dispose();
        this.mobs.splice(i, 1);
        continue;
      }

      // Gündüz güneş yanması (Zombi & İskelet)
      if (isDay && m.spec.burns && this._hasOpenSky(getBlock, m.pos.x, m.pos.y, m.pos.z)) {
        if (m.model.fire) m.model.fire.visible = true;
        m.burnTimer += dt;
        if (m.burnTimer >= 1.1) {
          m.burnTimer = 0;
          this.hitMob(m, 2, new THREE.Vector3(0, 0, 0), hooks);
          if (m.dead) continue;
        }
      } else if (m.model.fire) {
        m.model.fire.visible = false;
      }

      // Hasar flaşı
      if (m.hurtTimer > 0) {
        m.hurtTimer -= dt;
        m.mat.color.setHex(0xff6666);
      } else if (m.type === 'creeper' && m.fuseTimer >= 0) {
        const flash = Math.floor(m.fuseTimer * 12) % 2 === 0;
        m.mat.color.setHex(flash ? 0xffffff : 0xcccccc);
      } else {
        m.mat.color.setHex(0xffffff);
      }

      // Hedefleme: creative modda veya oyuncu ölüyse saldırmaz; örümcek gündüz nötr (vurulmazsa)
      const canTarget = gamemode === 'survival' && !playerDead && dist < 30 &&
        (m.type !== 'spider' || isNight || m.aggro);

      let moveX = 0, moveZ = 0;
      if (canTarget) {
        const targetYaw = Math.atan2(dx, dz);
        m.yaw = targetYaw;

        if (m.type === 'creeper') {
          if (dist < 3.2) {
            if (m.fuseTimer < 0) { m.fuseTimer = 0; playCreeperHiss(); }
            m.fuseTimer += dt;
            const s = 1 + Math.sin(m.fuseTimer * 18) * 0.08 + m.fuseTimer * 0.16;
            m.model.root.scale.set(s, 1 + m.fuseTimer * 0.08, s);
            if (m.fuseTimer >= 1.5) {
              // Creeper patlar!
              playExplode();
              if (onCreeperExplode) onCreeperExplode(m.pos.x, m.pos.y + 0.8, m.pos.z, 3);
              this.scene.remove(m.model.root);
              m.mat.dispose();
              this.mobs.splice(i, 1);
              continue;
            }
          } else {
            if (dist > 6.0 && m.fuseTimer >= 0) {
              m.fuseTimer = -1;
              m.model.root.scale.set(1, 1, 1);
            }
            moveX = (dx / dist) * m.spec.speed;
            moveZ = (dz / dist) * m.spec.speed;
          }
        } else if (m.type === 'skeleton') {
          if (dist > 11) {
            moveX = (dx / dist) * m.spec.speed;
            moveZ = (dz / dist) * m.spec.speed;
          } else if (dist < 5.5) {
            moveX = -(dx / dist) * m.spec.speed * 0.7;
            moveZ = -(dz / dist) * m.spec.speed * 0.7;
          } else {
            // Yan strafe
            moveX = -(dz / dist) * m.spec.speed * 0.45;
            moveZ = (dx / dist) * m.spec.speed * 0.45;
          }
          m.attackCd -= dt;
          if (m.attackCd <= 0 && dist < 18) {
            m.attackCd = m.spec.cd;
            this._shootArrow(m, playerPos);
          }
        } else {
          // Zombi & Örümcek: yaklaş + yakın dövüş
          moveX = (dx / dist) * m.spec.speed;
          moveZ = (dz / dist) * m.spec.speed;
          m.attackCd -= dt;
          if (m.type === 'spider' && dist < 4.0 && dist > 1.8 && m.onGround) {
            // Örümcek sıçraması
            m.vel.y = 6.2;
            m.vel.x = (dx / dist) * 6.0;
            m.vel.z = (dz / dist) * 6.0;
            m.onGround = false;
          }
          if (dist < m.spec.range && m.attackCd <= 0) {
            m.attackCd = m.spec.cd;
            if (damagePlayer) damagePlayer(m.spec.dmg, m.type);
          }
        }
      } else {
        // Hedef yoksa sakin dolaşma
        m.wanderT -= dt;
        if (m.wanderT <= 0) {
          m.wanderT = 2.5 + Math.random() * 4;
          m.wanderYaw = Math.random() * Math.PI * 2;
        }
        m.yaw = m.wanderYaw;
        moveX = Math.sin(m.yaw) * m.spec.speed * 0.35;
        moveZ = Math.cos(m.yaw) * m.spec.speed * 0.35;
      }

      // Yatay hız karışımı (knockback'i ezmeden yumuşak yaklaşım)
      m.vel.x += (moveX - m.vel.x) * Math.min(1, dt * 8);
      m.vel.z += (moveZ - m.vel.z) * Math.min(1, dt * 8);
      m.vel.y -= 24 * dt;
      if (m.vel.y < -30) m.vel.y = -30;

      // X ekseni hareketi + engel aşma (zıplama / örümcek tırmanışı)
      const nx = m.pos.x + m.vel.x * dt;
      let hitWall = false;
      if (!this._collides(getBlock, nx, m.pos.y, m.pos.z, m.spec.radius, m.spec.height)) {
        m.pos.x = nx;
      } else {
        hitWall = true;
        m.vel.x = 0;
      }

      // Z ekseni hareketi
      const nz = m.pos.z + m.vel.z * dt;
      if (!this._collides(getBlock, m.pos.x, m.pos.y, nz, m.spec.radius, m.spec.height)) {
        m.pos.z = nz;
      } else {
        hitWall = true;
        m.vel.z = 0;
      }

      if (hitWall) {
        if (m.type === 'spider') m.vel.y = 4.2; // Örümcek duvara tırmanır!
        else if (m.onGround) { m.vel.y = 8.4; m.onGround = false; }
      }

      // Y ekseni hareketi
      const ny = m.pos.y + m.vel.y * dt;
      if (!this._collides(getBlock, m.pos.x, ny, m.pos.z, m.spec.radius, m.spec.height)) {
        m.pos.y = ny;
        m.onGround = false;
      } else {
        if (m.vel.y < 0) {
          m.pos.y = Math.floor(m.pos.y);
          m.onGround = true;
        }
        m.vel.y = 0;
      }

      // Model pozisyonu ve yürüme animasyonu
      m.model.root.position.copy(m.pos);
      m.model.root.rotation.y = m.yaw;
      const spd = Math.hypot(m.vel.x, m.vel.z);
      if (spd > 0.2) {
        m.walkPhase += dt * spd * 2.8;
        const swing = Math.sin(m.walkPhase) * 0.55;
        if (m.type === 'spider') {
          for (let li = 0; li < m.model.limbs.length; li++) {
            m.model.limbs[li].rotation.z = (li % 2 === 0 ? -0.58 : 0.58) + Math.sin(m.walkPhase + li * 1.5) * 0.2;
          }
        } else {
          for (let li = 0; li < m.model.limbs.length; li++) {
            m.model.limbs[li].rotation.x = (li % 2 === 0 ? swing : -swing);
          }
        }
      }
    }

    // 3) İskelet okları güncellemesi
    for (let i = this.arrows.length - 1; i >= 0; i--) {
      const a = this.arrows[i];
      a.life -= dt;
      a.vel.y -= 15 * dt;
      a.pos.addScaledVector(a.vel, dt);
      a.mesh.position.copy(a.pos);
      a.mesh.lookAt(a.pos.clone().add(a.vel));

      // Oyuncuya isabet kontrolü
      if (gamemode === 'survival' && !playerDead) {
        const dx = a.pos.x - playerPos.x;
        const dz = a.pos.z - playerPos.z;
        if (dx * dx + dz * dz < 0.45 * 0.45 && a.pos.y >= playerPos.y && a.pos.y <= playerPos.y + 1.8) {
          if (damagePlayer) damagePlayer(3, 'skeleton');
          this.scene.remove(a.mesh);
          this.arrows.splice(i, 1);
          continue;
        }
      }

      // Bloğa çarpma veya ömür bitimi
      if (a.life <= 0 || this._isSolid(getBlock, Math.floor(a.pos.x), Math.floor(a.pos.y), Math.floor(a.pos.z))) {
        this.scene.remove(a.mesh);
        this.arrows.splice(i, 1);
      }
    }
  }
}
