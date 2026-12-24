// Three.js Minecraft — 3D Ok (Arrow) Fizik & Entity Yöneticisi (v28.0)
// Parabolik uçuş, bloklara saplanma + titreşim, destek bloğu kırılınca düşme,
// oyuncu tarafından atılan okları toplama, mob/oyuncu isabet + kalkan bloklama + kritik efekt.
import * as THREE from 'three';
import { BLOCKS } from './blocks.js';
import { createArrowMesh } from '../core/itemMeshCache.js';

const MAX_ARROWS = 60;
const ARROW_GRAVITY = 18.0;
const ARROW_DRAG = 0.992;
const ARROW_DESPAWN_SEC = 60.0;
const ARROW_PICKUP_DIST = 1.35;

function _isSolidArrowBlock(id) {
  if (!id || id <= 0) return false;
  const b = BLOCKS[id];
  if (!b) return false;
  if (b.passable || b.liquid || b.crossPlant || b.sign || b.ladder || b.carpet) return false;
  if (id === 21 || id === 86) return false; // Torch / Lantern pass-through for arrows? Lantern is small solid, torch passable
  return true;
}

export class ArrowManager {
  constructor(scene) {
    this.scene = scene;
    this.arrows = [];
    this._nextNetId = 1;
  }

  /**
   * Yeni 3D ok oluşturur.
   * @param {{x:number,y:number,z:number}} pos
   * @param {{x:number,y:number,z:number}} vel
   * @param {{crit?:boolean, damage?:number, canPickup?:boolean, fromPlayer?:boolean, ownerName?:string, remote?:boolean}} opts
   */
  spawnArrow(pos, vel, opts = {}) {
    // Maksimum ok limiti — en eski saplanmış (veya en eski) oku sil
    if (this.arrows.length >= MAX_ARROWS) {
      let idx = this.arrows.findIndex(a => a.stuck);
      if (idx < 0) idx = 0;
      this._removeAt(idx);
    }

    const mesh = createArrowMesh(1.0);
    mesh.position.set(pos.x, pos.y, pos.z);
    this._orientMesh(mesh, vel.x, vel.y, vel.z);
    this.scene.add(mesh);

    const arrow = {
      netId: opts.netId != null ? String(opts.netId) : 'a' + (this._nextNetId++),
      mesh,
      pos: new THREE.Vector3(pos.x, pos.y, pos.z),
      vel: new THREE.Vector3(vel.x, vel.y, vel.z),
      crit: !!opts.crit,
      damage: opts.damage != null ? opts.damage : 6,
      canPickup: opts.canPickup !== false,
      fromPlayer: opts.fromPlayer !== false,
      ownerName: opts.ownerName || '',
      remote: !!opts.remote,
      stuck: false,
      stuckBlock: null, // {x,y,z}
      shakeT: 0,
      age: 0,
      pickupDelay: 0.25,
      critEmitT: 0
    };
    this.arrows.push(arrow);
    return arrow;
  }

  removeByNetId(netId) {
    const idx = this.arrows.findIndex((a) => a.netId === String(netId));
    if (idx >= 0) { this._removeAt(idx); return true; }
    return false;
  }

  _orientMesh(mesh, vx, vy, vz) {
    const speed = Math.hypot(vx, vy, vz);
    if (speed < 1e-4) return;
    // createArrowMesh: uç -Z yönünde, tüy +Z yönünde; lookAt(+dir) +Z'yi hedefe döndürür,
    // dolayısıyla mesh'in -Z ucunu hareket yönüne bakacak şekilde (pos - vel) yönüne baktırıyoruz.
    mesh.lookAt(mesh.position.x - vx, mesh.position.y - vy, mesh.position.z - vz);
  }

  _removeAt(i) {
    const a = this.arrows[i];
    if (!a) return;
    if (a.mesh && a.mesh.parent) a.mesh.parent.remove(a.mesh);
    this.arrows.splice(i, 1);
  }

  clear() {
    for (let i = this.arrows.length - 1; i >= 0; i--) {
      this._removeAt(i);
    }
  }

  /**
   * Her karede tüm okları günceller.
   */
  update(dt, ctx) {
    if (!this.arrows.length) return;
    const stepDt = Math.min(dt, 0.05);
    const {
      getBlock,
      playerPos,
      playerHeight = 1.8,
      playerRadius = 0.35,
      mobMgr,
      mpMgr,
      onPickupArrow,
      onHitPlayer,
      onHitMob,
      onHitRemotePlayer,
      onCritFx,
      onArrowStick
    } = ctx;

    for (let i = this.arrows.length - 1; i >= 0; i--) {
      const a = this.arrows[i];
      a.age += stepDt;
      if (a.age > ARROW_DESPAWN_SEC || a.pos.y < -80) {
        this._removeAt(i);
        continue;
      }

      if (a.stuck) {
        // Saplanma titreşimi
        if (a.shakeT > 0) {
          a.shakeT = Math.max(0, a.shakeT - stepDt);
          const amp = (a.shakeT / 0.25) * 0.08;
          a.mesh.rotation.z = Math.sin(a.age * 70) * amp;
        } else {
          a.mesh.rotation.z = 0;
        }

        // Destek bloğu kırıldıysa ok tekrar düşsün
        if (a.stuckBlock && getBlock) {
          const bid = getBlock(a.stuckBlock.x, a.stuckBlock.y, a.stuckBlock.z);
          if (!_isSolidArrowBlock(bid)) {
            a.stuck = false;
            a.stuckBlock = null;
            a.vel.set(0, -0.4, 0);
            continue;
          }
        }

        // Oyuncu yaklaşınca oku otomatik topla (sadece canPickup:true olanlar)
        // Silindir testi: yatay <=1.35 ve ok gövde yüksekliği aralığında (tavana saplanan ok da alınabilir)
        if (a.canPickup && playerPos && a.age >= a.pickupDelay) {
          const dx = a.pos.x - playerPos.x;
          const dz = a.pos.z - playerPos.z;
          const dyOk = a.pos.y >= playerPos.y - 0.4 && a.pos.y <= playerPos.y + playerHeight + 0.4;
          if (dyOk && dx * dx + dz * dz <= ARROW_PICKUP_DIST * ARROW_PICKUP_DIST) {
            if (onPickupArrow && onPickupArrow(a) !== false) {
              this._removeAt(i);
              continue;
            }
          }
        }
        continue;
      }

      // Kritik ok uçuş partikülü
      if (a.crit && onCritFx) {
        a.critEmitT += stepDt;
        if (a.critEmitT >= 0.055) {
          a.critEmitT = 0;
          onCritFx(a.pos.x, a.pos.y, a.pos.z, true);
        }
      }

      // Parabolik hareket (alt adımlarla tünel geçişini önle)
      const prevX = a.pos.x, prevY = a.pos.y, prevZ = a.pos.z;
      a.vel.y -= ARROW_GRAVITY * stepDt;
      const drag = Math.pow(ARROW_DRAG, stepDt * 60);
      a.vel.multiplyScalar(drag);

      const moveX = a.vel.x * stepDt;
      const moveY = a.vel.y * stepDt;
      const moveZ = a.vel.z * stepDt;
      const dist = Math.hypot(moveX, moveY, moveZ);
      const subSteps = Math.max(1, Math.min(6, Math.ceil(dist / 0.25)));

      let hitSomething = false;

      for (let s = 1; s <= subSteps; s++) {
        const t = s / subSteps;
        const nx = prevX + moveX * t;
        const ny = prevY + moveY * t;
        const nz = prevZ + moveZ * t;

        // 1. Blok çarpışma kontrolü
        if (getBlock) {
          const bx = Math.floor(nx);
          const by = Math.floor(ny);
          const bz = Math.floor(nz);
          const bid = getBlock(bx, by, bz);
          if (_isSolidArrowBlock(bid)) {
            a.pos.set(nx - (moveX / Math.max(dist, 0.001)) * 0.08, ny - (moveY / Math.max(dist, 0.001)) * 0.08, nz - (moveZ / Math.max(dist, 0.001)) * 0.08);
            a.mesh.position.copy(a.pos);
            a.stuck = true;
            a.stuckBlock = { x: bx, y: by, z: bz };
            a.shakeT = 0.25;
            a.vel.set(0, 0, 0);
            if (onArrowStick) onArrowStick(a.pos);
            hitSomething = true;
            break;
          }
        }

        // 2. Yerel oyuncuya çarpma (sadece oyuncu dışı veya remote oklar)
        if (!a.fromPlayer && playerPos && a.age > 0.08) {
          const dx = nx - playerPos.x;
          const dz = nz - playerPos.z;
          const r = playerRadius + 0.14;
          if (dx * dx + dz * dz <= r * r && ny >= playerPos.y && ny <= playerPos.y + playerHeight) {
            if (onHitPlayer) {
              const res = onHitPlayer(a, { x: nx, y: ny, z: nz });
              if (res === 'blocked') {
                // Kalkandan sekme efekti!
                a.vel.x *= -0.32;
                a.vel.z *= -0.32;
                a.vel.y = Math.abs(a.vel.y) * 0.25 + 2.2;
                a.fromPlayer = true;
                a.canPickup = false;
                a.pos.set(nx, ny, nz);
                a.mesh.position.copy(a.pos);
                this._orientMesh(a.mesh, a.vel.x, a.vel.y, a.vel.z);
                hitSomething = true;
                break;
              }
            }
            this._removeAt(i);
            hitSomething = true;
            break;
          }
        }

        // 3. Mob/Hayvan çarpışma kontrolü (oyuncunun attığı yerel oklar)
        if (a.fromPlayer && !a.remote && mobMgr && mobMgr.mobs && mobMgr.mobs.length) {
          let hitMob = null;
          for (const m of mobMgr.mobs) {
            if (!m || m.hp <= 0) continue;
            const hr = (m.spec?.radius || 0.45) + 0.18;
            const hh = (m.spec?.height || 1.6) * (m.isBaby ? 0.55 : 1.0);
            const dx = nx - m.pos.x;
            const dz = nz - m.pos.z;
            if (dx * dx + dz * dz <= hr * hr && ny >= m.pos.y - 0.05 && ny <= m.pos.y + hh + 0.12) {
              hitMob = m;
              break;
            }
          }
          if (hitMob) {
            if (onHitMob) onHitMob(hitMob, a);
            this._removeAt(i);
            hitSomething = true;
            break;
          }
        }

        // 4. Çok oyunculu uzak oyunculara çarpışma (yerel oyuncunun attığı oklar)
        if (a.fromPlayer && !a.remote && mpMgr && mpMgr.active && mpMgr.peers && mpMgr.peers.size) {
          let hitPeerId = null;
          let hitPeer = null;
          for (const [pid, rp] of mpMgr.peers) {
            if (!rp || rp.isDead || rp.gamemode === 'creative' || rp.gamemode === 'spectator') continue;
            const rx = rp.pos ? rp.pos.x : (rp.targetPos ? rp.targetPos.x : 0);
            const ry = rp.pos ? rp.pos.y : (rp.targetPos ? rp.targetPos.y : -100);
            const rz = rp.pos ? rp.pos.z : (rp.targetPos ? rp.targetPos.z : 0);
            const dx = nx - rx;
            const dz = nz - rz;
            if (dx * dx + dz * dz <= 0.48 * 0.48 && ny >= ry && ny <= ry + 1.85) {
              hitPeerId = pid;
              hitPeer = rp;
              break;
            }
          }
          if (hitPeerId && hitPeer) {
            if (onHitRemotePlayer) onHitRemotePlayer(hitPeerId, hitPeer, a);
            this._removeAt(i);
            hitSomething = true;
            break;
          }
        }
      }

      if (!hitSomething && this.arrows[i] === a) {
        a.pos.set(prevX + moveX, prevY + moveY, prevZ + moveZ);
        a.mesh.position.copy(a.pos);
        this._orientMesh(a.mesh, a.vel.x, a.vel.y, a.vel.z);
      }
    }
  }
}
