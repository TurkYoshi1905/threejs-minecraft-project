import * as THREE from 'three';
import { getSupabaseConfig, hasSupabaseConfig } from './supabaseConfig.js';
import { buildPlayerModel, getActiveSkinUrl, loadPixelTexture } from '../core/skins.js';
import { getPlayerName } from '../core/i18n.js';
import { BLOCKS, faceTextureName } from '../world/blocks.js';
import { ITEMS } from '../world/items.js';

const LOCAL_SERVERS_KEY = 'mc_mp_local_servers_v1';

// ============ SUPABASE REST SUNUCU LİSTESİ ============
function sbHeaders(anonKey) {
  return {
    apikey: anonKey,
    Authorization: `Bearer ${anonKey}`,
    'Content-Type': 'application/json',
    Prefer: 'return=representation',
  };
}

export async function listServers() {
  if (hasSupabaseConfig()) {
    const { url, anonKey } = getSupabaseConfig();
    const cutoff = new Date(Date.now() - 45_000).toISOString();
    const res = await fetch(
      `${url}/rest/v1/mp_servers?last_heartbeat=gt.${encodeURIComponent(cutoff)}&order=created_at.desc`,
      { headers: sbHeaders(anonKey) }
    );
    if (!res.ok) throw new Error(`Supabase (${res.status})`);
    return await res.json();
  }
  // Supabase henüz girilmediyse yerel tarayıcı oturumundaki sunucuları göster
  try {
    const raw = JSON.parse(localStorage.getItem(LOCAL_SERVERS_KEY) || '[]');
    const now = Date.now();
    return raw.filter((s) => now - (s._ts || 0) < 120_000);
  } catch {
    return [];
  }
}

export async function registerServer(info) {
  const row = {
    room_id: info.roomId,
    server_name: info.serverName,
    host_name: info.hostName,
    world_name: info.worldName,
    world_type: info.worldType || 'normal',
    seed: String(info.seed || ''),
    gamemode: info.gamemode || 'survival',
    max_players: Math.max(2, Math.min(10, +info.maxPlayers || 10)),
    current_players: 1,
    last_heartbeat: new Date().toISOString(),
  };
  if (hasSupabaseConfig()) {
    const { url, anonKey } = getSupabaseConfig();
    const res = await fetch(`${url}/rest/v1/mp_servers`, {
      method: 'POST',
      headers: sbHeaders(anonKey),
      body: JSON.stringify(row),
    });
    if (!res.ok) throw new Error(`Sunucu kaydedilemedi (${res.status})`);
    const data = await res.json();
    return data[0] || row;
  }
  try {
    const list = JSON.parse(localStorage.getItem(LOCAL_SERVERS_KEY) || '[]').filter((s) => s.room_id !== row.room_id);
    list.unshift({ ...row, _ts: Date.now() });
    localStorage.setItem(LOCAL_SERVERS_KEY, JSON.stringify(list.slice(0, 20)));
  } catch {}
  return row;
}

export async function heartbeatServer(roomId, currentPlayers) {
  if (hasSupabaseConfig()) {
    const { url, anonKey } = getSupabaseConfig();
    await fetch(`${url}/rest/v1/mp_servers?room_id=eq.${encodeURIComponent(roomId)}`, {
      method: 'PATCH',
      headers: sbHeaders(anonKey),
      body: JSON.stringify({
        current_players: Math.max(1, Math.min(10, currentPlayers)),
        last_heartbeat: new Date().toISOString(),
      }),
    }).catch(() => {});
  } else {
    try {
      const list = JSON.parse(localStorage.getItem(LOCAL_SERVERS_KEY) || '[]');
      const it = list.find((s) => s.room_id === roomId);
      if (it) { it.current_players = currentPlayers; it._ts = Date.now(); localStorage.setItem(LOCAL_SERVERS_KEY, JSON.stringify(list)); }
    } catch {}
  }
}

export async function unregisterServer(roomId) {
  if (!roomId) return;
  if (hasSupabaseConfig()) {
    const { url, anonKey } = getSupabaseConfig();
    await fetch(`${url}/rest/v1/mp_servers?room_id=eq.${encodeURIComponent(roomId)}`, {
      method: 'DELETE',
      headers: sbHeaders(anonKey),
    }).catch(() => {});
  } else {
    try {
      const list = JSON.parse(localStorage.getItem(LOCAL_SERVERS_KEY) || '[]').filter((s) => s.room_id !== roomId);
      localStorage.setItem(LOCAL_SERVERS_KEY, JSON.stringify(list));
    } catch {}
  }
}

// ============ OYUNCU İSİM ETİKETİ (NAMETAG SPRITE) ============
function makeNametagSprite(name) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 56;
  const ctx = c.getContext('2d');
  ctx.font = 'bold 26px monospace';
  const tw = Math.min(236, ctx.measureText(name).width + 24);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.56)';
  ctx.fillRect((256 - tw) / 2, 10, tw, 36);
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(name, 128, 29);

  const tex = new THREE.CanvasTexture(c);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const spr = new THREE.Sprite(mat);
  spr.scale.set(1.6, 0.35, 1);
  spr.position.set(0, 2.25, 0);
  return { sprite: spr, tex, mat };
}

// ============ GERÇEK ZAMANLI ÇOK OYUNCULU YÖNETİCİSİ (TRYSTERO) ============
export class MultiplayerManager {
  constructor(opts) {
    this.scene = opts.scene;
    this.onChat = opts.onChat || (() => {});
    this.onRemoteBlock = opts.onRemoteBlock || (() => {});
    this.onLocalHit = opts.onLocalHit || (() => {});
    this.getLocalState = opts.getLocalState || (() => null);

    this.room = null;
    this.roomId = null;
    this.isHost = false;
    this.maxPlayers = 10;
    this.serverName = '';
    this.peers = new Map(); // peerId -> { name, skinUrl, model, tag, pos, targetPos, yaw, targetYaw, pitch, swingT, walkPhase, joinedAnnounced }
    this._sendState = null;
    this._sendSkin = null;
    this._sendBlock = null;
    this._sendChat = null;
    this._sendHit = null;
    this._stateAcc = 0;
    this._hbTimer = null;
    this._skinListener = (ev) => {
      if (this._sendSkin) {
        this._sendSkin({ name: getPlayerName(), skinUrl: ev.detail?.url || getActiveSkinUrl() });
      }
    };
    window.addEventListener('mc-skin-change', this._skinListener);
    this._unloadHandler = () => { if (this.isHost && this.roomId) unregisterServer(this.roomId); };
    window.addEventListener('beforeunload', this._unloadHandler);
  }

  get active() { return !!this.room; }
  get playerCount() { return 1 + this.peers.size; }

  async connect(cfg) {
    await this.leave();
    this.roomId = cfg.roomId;
    this.isHost = !!cfg.isHost;
    this.maxPlayers = Math.max(2, Math.min(10, +cfg.maxPlayers || 10));
    this.serverName = cfg.serverName || 'Sunucu';

    let joinRoom;
    let roomCfg;
    if (hasSupabaseConfig()) {
      const sb = getSupabaseConfig();
      const mod = await import('https://esm.sh/trystero/supabase');
      joinRoom = mod.joinRoom;
      roomCfg = { appId: sb.url, supabaseKey: sb.anonKey };
    } else {
      const mod = await import('https://esm.sh/trystero/nostr');
      joinRoom = mod.joinRoom;
      roomCfg = { appId: 'threejs-minecraft-v20' };
    }

    this.room = joinRoom(roomCfg, this.roomId);

    const [sendState, getState] = this.room.makeAction('state');
    const [sendSkin, getSkin] = this.room.makeAction('skin');
    const [sendBlock, getBlock] = this.room.makeAction('block');
    const [sendChat, getChat] = this.room.makeAction('chat');
    const [sendHit, getHit] = this.room.makeAction('hit');

    this._sendState = sendState;
    this._sendSkin = sendSkin;
    this._sendBlock = sendBlock;
    this._sendChat = sendChat;
    this._sendHit = sendHit;

    this.room.onPeerJoin((peerId) => {
      if (this.peers.size + 1 >= this.maxPlayers) return;
      this._ensurePeer(peerId, 'Oyuncu', 'textures/entity/steve.png');
      // Yeni gelene hemen kendi skin + adımızı gönder
      sendSkin({ name: getPlayerName(), skinUrl: getActiveSkinUrl() }, peerId);
      const st = this.getLocalState();
      if (st) sendState(st, peerId);
      if (this.isHost) heartbeatServer(this.roomId, this.playerCount);
    });

    this.room.onPeerLeave((peerId) => {
      const p = this.peers.get(peerId);
      if (p) {
        this.onChat(`${p.name} oyundan ayrıldı`, 'sys');
        this.scene.remove(p.model.root);
        try { p.model.dispose(); } catch {}
        try { p.tag.tex.dispose(); p.tag.mat.dispose(); } catch {}
        this.peers.delete(peerId);
      }
      if (this.isHost) heartbeatServer(this.roomId, this.playerCount);
    });

    getSkin((data, peerId) => {
      const p = this._ensurePeer(peerId, data?.name || 'Oyuncu', data?.skinUrl || 'textures/entity/steve.png');
      if (data?.name && data.name !== p.name) {
        p.name = data.name;
        this._updatePeerTag(p, p.name);
      }
      if (data?.skinUrl && data.skinUrl !== p.skinUrl) {
        p.skinUrl = data.skinUrl;
        p.model.setSkin(data.skinUrl);
      }
      if (!p.joinedAnnounced) {
        p.joinedAnnounced = true;
        this.onChat(`${p.name} oyuna katıldı`, 'ok');
      }
    });

    getState((data, peerId) => {
      if (!data) return;
      const p = this._ensurePeer(peerId, data.name || 'Oyuncu', 'textures/entity/steve.png');
      if (data.name && data.name !== p.name) {
        p.name = data.name;
        this._updatePeerTag(p, p.name);
      }
      if (!p.joinedAnnounced && data.name) {
        p.joinedAnnounced = true;
        this.onChat(`${p.name} oyuna katıldı`, 'ok');
      }
      p.targetPos.set(data.x, data.y, data.z);
      p.targetYaw = data.yaw || 0;
      p.pitch = data.pitch || 0;
      if (data.swinging) p.swingT = 0.25;
      p.sneaking = !!data.sneaking;
      p.sprinting = !!data.sprinting;
      p.inWater = !!data.inWater;
      p.onGround = data.onGround !== false;
      if (data.hurt) p.hurtT = 0.28;
      const hKey = data.heldId ? `${data.heldKind || 'block'}:${data.heldId}` : '';
      if (hKey !== p.heldKey) {
        p.heldKey = hKey;
        this._updateHeldMesh(p, data.heldId, data.heldKind);
      }
    });

    getBlock((data) => {
      if (!data) return;
      this.onRemoteBlock(data.x, data.y, data.z, data.id);
    });

    getChat((data) => {
      if (!data?.text) return;
      this.onChat(`<${data.name || 'Oyuncu'}> ${data.text}`, '');
    });

    getHit((data) => {
      if (!data) return;
      this.onLocalHit(data.dmg || 2, data.kx || 0, data.ky || 4.8, data.kz || 0, data.attacker || 'Oyuncu');
    });

    if (this.isHost) {
      await registerServer({
        roomId: this.roomId,
        serverName: this.serverName,
        hostName: getPlayerName(),
        worldName: cfg.worldName || 'Dünya',
        worldType: cfg.worldType || 'normal',
        seed: cfg.seed || '',
        gamemode: cfg.gamemode || 'survival',
        maxPlayers: this.maxPlayers,
      }).catch(() => {});
      this._hbTimer = setInterval(() => {
        heartbeatServer(this.roomId, this.playerCount);
      }, 15_000);
    }

    this.onChat(`Sunucuya bağlanıldı: ${this.serverName} (${hasSupabaseConfig() ? 'Supabase' : 'P2P'})`, 'ok');
  }

  _ensurePeer(peerId, name, skinUrl) {
    let p = this.peers.get(peerId);
    if (p) return p;
    const model = buildPlayerModel(skinUrl);
    const tag = makeNametagSprite(name);
    model.root.add(tag.sprite);
    this.scene.add(model.root);
    p = {
      id: peerId,
      name,
      skinUrl,
      model,
      tag,
      pos: new THREE.Vector3(0, -100, 0),
      targetPos: new THREE.Vector3(0, -100, 0),
      yaw: 0,
      targetYaw: 0,
      pitch: 0,
      swingT: 0,
      hurtT: 0,
      walkPhase: 0,
      sneaking: false,
      sprinting: false,
      inWater: false,
      onGround: true,
      heldKey: '',
      joinedAnnounced: false,
    };
    this.peers.set(peerId, p);
    return p;
  }

  _updateHeldMesh(p, id, kind) {
    const slot = p.model.parts.heldSlot;
    if (!slot) return;
    while (slot.children.length) {
      const ch = slot.children[0];
      slot.remove(ch);
      try { ch.geometry?.dispose(); ch.material?.map?.dispose(); ch.material?.dispose(); } catch {}
    }
    if (!id) return;
    if (kind === 'item') {
      const it = ITEMS[id];
      const texName = it?.tex || 'stick';
      const tex = loadPixelTexture(`textures/${texName}.png`);
      const mat = new THREE.MeshLambertMaterial({ map: tex, transparent: true, alphaTest: 0.4, side: THREE.DoubleSide });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.42), mat);
      mesh.rotation.set(-0.35, Math.PI * 0.5, 0.2);
      mesh.position.set(0, -0.02, 0.12);
      slot.add(mesh);
    } else {
      const b = BLOCKS[id];
      const texName = faceTextureName(b, 'side') || faceTextureName(b, 'top') || 'stone';
      const tex = loadPixelTexture(`textures/${texName}.png`);
      const mat = new THREE.MeshLambertMaterial({ map: tex, transparent: true, alphaTest: 0.4 });
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.28, 0.28), mat);
      mesh.position.set(0, -0.04, 0.08);
      mesh.rotation.set(0.25, 0.45, 0);
      slot.add(mesh);
    }
  }

  _updatePeerTag(p, newName) {
    p.model.root.remove(p.tag.sprite);
    try { p.tag.tex.dispose(); p.tag.mat.dispose(); } catch {}
    p.tag = makeNametagSprite(newName);
    p.model.root.add(p.tag.sprite);
  }

  sendBlock(x, y, z, id) {
    if (this._sendBlock) this._sendBlock({ x, y, z, id });
  }

  sendChat(text) {
    if (this._sendChat && text) this._sendChat({ name: getPlayerName(), text });
  }

  // PvP: Bakılan yöndeki uzak oyuncuya vur (dengeli knockback)
  raycastAndHit(origin, dir, maxDist, dmg) {
    if (!this._sendHit || !this.peers.size) return false;
    let best = null;
    let bestDist = maxDist;
    for (const p of this.peers.values()) {
      const cx = p.pos.x, cy = p.pos.y + 0.9, cz = p.pos.z;
      const vx = cx - origin.x, vy = cy - origin.y, vz = cz - origin.z;
      const proj = vx * dir.x + vy * dir.y + vz * dir.z;
      if (proj < 0 || proj > bestDist) continue;
      const dx = vx - dir.x * proj, dy = vy - dir.y * proj, dz = vz - dir.z * proj;
      if (dx * dx + dz * dz <= 0.45 * 0.45 && Math.abs(dy) <= 1.0) {
        bestDist = proj;
        best = p;
      }
    }
    if (!best) return false;
    const hLen = Math.hypot(dir.x, dir.z) || 1;
    const kx = (dir.x / hLen) * 5.8;
    const kz = (dir.z / hLen) * 5.8;
    best.hurtT = 0.28;
    this._sendHit({ dmg, kx, ky: 4.8, kz, attacker: getPlayerName() }, best.id);
    return true;
  }

  update(dt) {
    if (!this.room) return;
    // 20 Hz yerel durum yayını
    this._stateAcc += dt;
    if (this._stateAcc >= 0.05) {
      this._stateAcc = 0;
      const st = this.getLocalState();
      if (st && this._sendState) this._sendState(st);
    }

    // Uzak oyuncuları yumuşak interpolasyon + tam MC animasyonları (yürüme, koşma, eğilme, yüzme, zıplama, kırma, hasar)
    const lerp = Math.min(1, dt * 14);
    const S = 1 / 16;
    for (const p of this.peers.values()) {
      const prevX = p.pos.x, prevZ = p.pos.z;
      if (p.pos.y < -90 && p.targetPos.y > -90) p.pos.copy(p.targetPos);
      else p.pos.lerp(p.targetPos, lerp);

      let dy = p.targetYaw - p.yaw;
      while (dy > Math.PI) dy -= Math.PI * 2;
      while (dy < -Math.PI) dy += Math.PI * 2;
      p.yaw += dy * lerp;

      const moveSpd = Math.hypot(p.pos.x - prevX, p.pos.z - prevZ) / Math.max(0.001, dt);
      const moving = moveSpd > 0.18;
      const parts = p.model.parts;

      // Hasar kırmızı parlaması
      if (p.hurtT > 0) {
        p.hurtT = Math.max(0, p.hurtT - dt);
        p.model.setHurt(p.hurtT > 0);
      }

      // Yüzme / Eğilme / Koşma duruşu
      const swimming = p.inWater && (moving || p.sprinting);
      const sneak = p.sneaking && !swimming;
      const sprint = p.sprinting && moving && !sneak;

      p.model.root.position.set(p.pos.x, p.pos.y - (sneak ? 0.12 : 0) + (swimming ? 0.45 : 0), p.pos.z);
      p.model.root.rotation.y = p.yaw + Math.PI;
      p.model.root.rotation.x = THREE.MathUtils.lerp(p.model.root.rotation.x, swimming ? 1.25 : 0, Math.min(1, dt * 10));

      // Gövde eğimi (MC: eğilmede 0.48 rad öne, koşmada 0.12 rad hafif öne)
      const targetTorsoX = sneak ? 0.48 : (sprint ? 0.12 : 0);
      if (parts.torso) {
        parts.torso.rotation.x = THREE.MathUtils.lerp(parts.torso.rotation.x, targetTorsoX, Math.min(1, dt * 14));
      }
      // Kafa ve omuzlar eğilmede aşağı-öne kayar
      parts.head.position.set(0, (sneak ? 21.2 : 24) * S, (sneak ? 2.5 : 0) * S);
      parts.head.rotation.x = -(p.pitch || 0) - (swimming ? 0.9 : 0);
      parts.rightArm.position.set(-6 * S, (sneak ? 19.8 : 22) * S, (sneak ? 2.2 : 0) * S);
      parts.leftArm.position.set(6 * S, (sneak ? 19.8 : 22) * S, (sneak ? 2.2 : 0) * S);
      parts.rightLeg.position.set(-2 * S, 12 * S, (sneak ? -1.4 : 0) * S);
      parts.leftLeg.position.set(2 * S, 12 * S, (sneak ? -1.4 : 0) * S);

      // Eğilmede nametag yarı saydam (MC 1.21.1)
      if (p.tag?.mat) p.tag.mat.opacity = sneak ? 0.45 : 1.0;

      // Yürüme / Koşma / Yüzme / Zıplama kol-bacak animasyonu
      if (swimming) {
        p.walkPhase += dt * 9.5;
        const sw = Math.sin(p.walkPhase) * 0.75;
        parts.leftLeg.rotation.x = sw;
        parts.rightLeg.rotation.x = -sw;
        parts.leftArm.rotation.x = -2.2 + Math.cos(p.walkPhase) * 0.45;
        parts.rightArm.rotation.x = -2.2 - Math.cos(p.walkPhase) * 0.45;
      } else {
        if (moving) p.walkPhase += dt * Math.min(15, moveSpd * (sprint ? 2.6 : 2.1));
        const amp = !p.onGround ? 0.35 : (sprint ? 1.0 : (sneak ? 0.42 : 0.65));
        const sw = moving ? Math.sin(p.walkPhase) * amp : (!p.onGround ? 0.32 : 0);
        parts.leftLeg.rotation.x = sw;
        parts.rightLeg.rotation.x = -sw;
        parts.leftArm.rotation.x = (sneak ? 0.22 : 0) - sw * 0.85;

        if (p.swingT > 0) {
          p.swingT = Math.max(0, p.swingT - dt);
          const k = Math.sin((p.swingT / 0.25) * Math.PI);
          parts.rightArm.rotation.x = -0.35 - k * 1.45;
          parts.rightArm.rotation.z = -k * 0.25;
        } else {
          parts.rightArm.rotation.x = (sneak ? 0.22 : 0) + (p.heldKey ? -0.25 : 0) + sw * 0.85;
          parts.rightArm.rotation.z = 0;
        }
      }
    }
  }

  async leave() {
    if (this._hbTimer) { clearInterval(this._hbTimer); this._hbTimer = null; }
    if (this.isHost && this.roomId) {
      await unregisterServer(this.roomId);
    }
    if (this.room) {
      try { this.room.leave(); } catch {}
      this.room = null;
    }
    for (const p of this.peers.values()) {
      this.scene.remove(p.model.root);
      try { p.model.dispose(); } catch {}
      try { p.tag.tex.dispose(); p.tag.mat.dispose(); } catch {}
    }
    this.peers.clear();
    this.roomId = null;
    this.isHost = false;
    this._sendState = this._sendSkin = this._sendBlock = this._sendChat = this._sendHit = null;
  }
}
