import * as THREE from 'three';
import { getSupabaseConfig, hasSupabaseConfig } from './supabaseConfig.js';
import { buildPlayerModel, getActiveSkinUrl, getActiveCapeUrl, loadPixelTexture, updatePlayerRig, wrapAngle } from '../core/skins.js?v=6';
import { getPlayerName, t } from '../core/i18n.js';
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
    this.onCrit = opts.onCrit || (() => {});
    this.onRemoteTp = opts.onRemoteTp || (() => {});
    this.onHostShutdown = opts.onHostShutdown || (() => {});
    this.getLocalState = opts.getLocalState || (() => null);
    this.getFullWorldSnapshot = opts.getFullWorldSnapshot || (() => null);
    this.onFullWorldSync = opts.onFullWorldSync || (() => {});
    this.onWorldTime = opts.onWorldTime || (() => {});
    this.onMobEvent = opts.onMobEvent || (() => {});
    this.onXpEvent = opts.onXpEvent || (() => {});
    this.onRemoteSign = opts.onRemoteSign || (() => {});
    this.onRemoteExplosion = opts.onRemoteExplosion || (() => {});
    this.onAdminAction = opts.onAdminAction || (() => {});
    this.onRemoteDoor = opts.onRemoteDoor || (() => {});
    this.onRemoteArrow = opts.onRemoteArrow || (() => {});
    this.onPlayerDeathPoof = opts.onPlayerDeathPoof || (() => {});

    this.room = null;
    this.roomId = null;
    this.serverKey = null;
    this.selfId = 'p-' + Math.random().toString(36).slice(2, 10);
    this.isHost = false;
    this.allowCheats = true;
    this.maxPlayers = 10;
    this.serverName = '';
    this.peers = new Map();
    this._syncBufs = new Map(); // tid -> { total, parts, count, timer, retries, peerKey, isP2P }
    this._sentSyncs = new Map(); // tid -> { parts, peerKey, isP2P, ts }
    this._gotFullSync = false;
    this._syncSeq = 1;
    // Rol ve Moderasyon Sistemi (Host = kalıcı Kurucu OP)
    this.roles = new Map(); // playerNameLower -> 'host' | 'op' | 'mod' | 'member'
    this.bans = new Map();  // playerNameLower -> { name, reason, by }
    this.muted = new Set(); // playerNameLower
    this.selfRole = 'member';
    this._mobDeltaAcc = 0;
    this._mobTickNo = 0;
    this._timeSyncAcc = 0;
    this._rtWs = null;
    this._rtHb = null;
    this._rtRef = 1;
    this._rtReady = false;
    this._rtPingSent = new Map(); // ref -> performance.now()
    this._supabasePingMs = 0;     // Host'un canlı Supabase Realtime WSS RTT ölçümü (ms)
    this._rtStateAcc = 0;
    this._helloTimers = [];
    this._sendState = null;
    this._sendSkin = null;
    this._sendBlock = null;
    this._sendChat = null;
    this._sendHit = null;
    this._sendCrit = null;
    this._sendTp = null;
    this._sendPing = null;
    this._sendPong = null;
    this._sendShutdown = null;
    this._sendSync = null;
    this._sendWTime = null;
    this._sendMob = null;
    this._sendXp = null;
    this._sendSign = null;
    this._sendExplode = null;
    this._sendCmd = null;
    this._stateAcc = 0;
    this._pingTimer = null;
    this._hbTimer = null;
    // Ağ sağlamlaştırma: RT/P2P kimlik birleştirme, paket sıra numaraları, sohbet tekilleştirme, sync pacing
    this._rtAlias = new Map();   // 'rt:<selfId>' -> P2P peerKey (aynı insanın ikizi)
    this._outSeq = 0;           // giden blok paketi sıra numarası
    this._peerSeq = new Map();  // gönderen adı -> son blok seq
    this._chatSeq = 0;
    this._seenChat = new Set(); // sohbet mid tekilleştirme (çift kanaldan gelen aynı mesaj)
    this._syncBusyUntil = 0;    // tam dünya senkronu sürerken state hızını düşür
    this._skinListener = (ev) => {
      const p = { name: getPlayerName(), skinUrl: ev.detail?.url || getActiveSkinUrl(), capeUrl: getActiveCapeUrl(), isHost: this.isHost };
      if (this._sendSkin) this._sendSkin(p);
      if (this._rtReady) this._rtBroadcast?.('skin', p);
    };
    this._capeListener = (ev) => {
      const p = { name: getPlayerName(), skinUrl: getActiveSkinUrl(), capeUrl: ev.detail?.url || getActiveCapeUrl(), isHost: this.isHost };
      if (this._sendSkin) this._sendSkin(p);
      if (this._rtReady) this._rtBroadcast?.('skin', p);
    };
    window.addEventListener('mc-skin-change', this._skinListener);
    window.addEventListener('mc-cape-change', this._capeListener);
    this._unloadHandler = () => {
      if (this.isHost && this.roomId) {
        try { this._sendShutdown?.({ reason: t('mp.hostClosed') }); } catch {}
        unregisterServer(this.roomId);
      }
    };
    window.addEventListener('beforeunload', this._unloadHandler);
  }

  get active() { return !!(this.room || this._rtReady); }
  get playerCount() { return 1 + this.peers.size; }

  // Katman 2: Supabase Realtime WSS (Port 443) — Simetrik NAT / Okul Ağı / Farklı İnternet Garantisi
  _connectRealtimeRelay(sbUrl, anonKey, roomId) {
    try {
      const wsUrl = sbUrl.replace(/^http/i, 'ws') + `/realtime/v1/websocket?apikey=${encodeURIComponent(anonKey)}&vsn=1.0.0`;
      const ws = new WebSocket(wsUrl);
      this._rtWs = ws;
      const topic = `realtime:mc-room:${roomId}`;
      const sendFrame = (event, payload) => {
        if (ws.readyState !== WebSocket.OPEN) return;
        ws.send(JSON.stringify({ topic, event, payload, ref: String(this._rtRef++) }));
      };
      this._rtBroadcast = (ev, data, target = null) => {
        if (!this._rtReady) return;
        sendFrame('broadcast', { type: 'broadcast', event: ev, payload: { from: this.selfId, to: target, data } });
      };
      ws.onopen = () => {
        sendFrame('phx_join', {
          config: { broadcast: { self: false, ack: false }, presence: { key: this.selfId } },
        });
        this._rtReady = true;
        const sendRtHeartbeat = () => {
          if (ws.readyState === WebSocket.OPEN) {
            const ref = String(this._rtRef++);
            this._rtPingSent.set(ref, performance.now());
            if (this._rtPingSent.size > 16) {
              const firstKey = this._rtPingSent.keys().next().value;
              this._rtPingSent.delete(firstKey);
            }
            ws.send(JSON.stringify({ topic: 'phoenix', event: 'heartbeat', payload: {}, ref }));
          }
        };
        sendRtHeartbeat();
        this._rtHb = setInterval(sendRtHeartbeat, 2000);
        // İlk katılım & tekrarlı el sıkışma (geç katılanlar için %100 görünürlük)
        const announce = () => {
          this._rtBroadcast('skin', { name: getPlayerName(), skinUrl: getActiveSkinUrl(), capeUrl: getActiveCapeUrl(), isHost: this.isHost });
          const st = this.getLocalState();
          if (st) this._rtBroadcast('state', { ...st, isHost: this.isHost });
          if (!this.isHost && !this._gotFullSync) this._rtBroadcast('sync', { op: 'req' });
          this._rtBroadcast('ping', { t: performance.now() });
        };
        announce();
        this._helloTimers = [1500, 3500, 6000].map((ms) => setTimeout(announce, ms));
      };
      ws.onmessage = (msg) => {
        try {
          const pkt = JSON.parse(msg.data);
          // Host & Client canlı Realtime WSS RTT ölçümü (phoenix heartbeat phx_reply)
          if (pkt.event === 'phx_reply' && pkt.ref && this._rtPingSent.has(String(pkt.ref))) {
            const sentAt = this._rtPingSent.get(String(pkt.ref));
            this._rtPingSent.delete(String(pkt.ref));
            const rtt = Math.max(1, Math.round(performance.now() - sentAt));
            this._supabasePingMs = this._supabasePingMs ? Math.round(this._supabasePingMs * 0.6 + rtt * 0.4) : rtt;
            return;
          }
          if (pkt.event === 'broadcast' && pkt.payload?.payload) {
            const { from, to, data } = pkt.payload.payload;
            if (!from || from === this.selfId) return;
            if (to && to !== this.selfId) return;
            const ev = pkt.payload.event;
            this._handleIncomingEvent(ev, data, 'rt:' + from, false);
          }
        } catch {}
      };
      ws.onclose = () => { this._rtReady = false; };
      ws.onerror = () => {};
    } catch {}
  }

  _handleIncomingEvent(ev, data, peerKey, isP2P) {
    if (!data) return;
    if (ev === 'skin' || ev === 'state') peerKey = this._canonicalPeerKey(peerKey, data.name || '');
    if (ev === 'skin') {
      const pName = data.name || 'Oyuncu';
      // Host Ban Kontrolü: yasaklı oyuncu odaya giremez!
      if (this.isHost && this.bans.has(pName.toLowerCase())) {
        const ban = this.bans.get(pName.toLowerCase());
        const kickPkt = { op: 'kick', kind: 'ban', target: pName, reason: ban.reason || t('mp.banReasonDefault'), by: ban.by || 'Sunucu' };
        if (isP2P && this._sendCmd) this._sendCmd(kickPkt, peerKey);
        else this._rtBroadcast?.('cmd', kickPkt, peerKey.replace(/^rt:/, ''));
        return;
      }
      const p = this._ensurePeer(peerKey, pName, data.skinUrl || 'textures/entity/steve.png');
      p.lastSeen = performance.now();
      if (isP2P) p.viaP2P = true;
      if (data.isHost !== undefined) {
        p.isHost = !!data.isHost;
        if (p.isHost) this.roles.set(pName.toLowerCase(), 'host');
      }
      if (data.name && data.name !== p.name) { p.name = data.name; this._updatePeerTag(p, p.name); }
      if (data.skinUrl && data.skinUrl !== p.skinUrl) { p.skinUrl = data.skinUrl; p.model.setSkin(data.skinUrl); }
      if (data.capeUrl !== undefined && data.capeUrl !== p.capeUrl) { p.capeUrl = data.capeUrl; p.model.setCape(data.capeUrl); }
      if (!p.joinedAnnounced) {
        p.joinedAnnounced = true;
        this.onChat(t('mp.joined', p.name), 'ok');
        if (!isP2P) {
          this._rtBroadcast?.('skin', { name: getPlayerName(), skinUrl: getActiveSkinUrl(), capeUrl: getActiveCapeUrl(), isHost: this.isHost });
          const st = this.getLocalState();
          if (st) this._rtBroadcast?.('state', { ...st, isHost: this.isHost });
        }
        if (this.isHost) {
          heartbeatServer(this.roomId, this.playerCount);
          this._broadcastRoles();
          if (!p._synced) {
            p._synced = true;
            this._sendFullSnapshotTo(peerKey, isP2P);
          }
        }
      }
      return;
    }
    if (ev === 'state') {
      const existing = this.peers.get(peerKey);
      // P2P zaten bağlıysa 170ms'lik yavaş Realtime WSS state paketini yoksay (sıfır rubber-banding!)
      if (existing && existing.viaP2P && !isP2P) return;
      const p = this._ensurePeer(peerKey, data.name || 'Oyuncu', 'textures/entity/steve.png');
      p.lastSeen = performance.now();
      if (isP2P) p.viaP2P = true;
      if (data.isHost !== undefined) p.isHost = !!data.isHost;
      if (data.name && data.name !== p.name) { p.name = data.name; this._updatePeerTag(p, p.name); }
      if (!p.joinedAnnounced && data.name) {
        p.joinedAnnounced = true;
        this.onChat(t('mp.joined', p.name), 'ok');
        if (this.isHost) {
          heartbeatServer(this.roomId, this.playerCount);
          this._broadcastRoles();
          if (!p._synced) {
            p._synced = true;
            this._sendFullSnapshotTo(peerKey, isP2P);
          }
        }
      }
      p.targetPos.set(data.x, data.y, data.z);
      p.targetYaw = data.yaw || 0;
      p.pitch = data.pitch || 0;
      if (data.swinging) p.swingT = 0.25;
      p.sneaking = !!data.sneaking;
      p.sprinting = !!data.sprinting;
      p.inWater = !!data.inWater;
      p.swimming = !!data.swimming;
      p.onGround = data.onGround !== false;
      p.invisible = !!data.invisible;
      if (data.gamemode) p.gamemode = data.gamemode;
      if (data.hurt) p.hurtT = 0.28;
      if (Array.isArray(data.armor)) p.model.setArmor(data.armor);
      const hKey = data.heldId ? `${data.heldKind || 'block'}:${data.heldId}` : '';
      if (hKey !== p.heldKey) { p.heldKey = hKey; p.model.setHeldItem(data.heldId, data.heldKind); }
      const oKey = data.offId ? `${data.offKind || 'block'}:${data.offId}` : '';
      if (oKey !== p.offKey) { p.offKey = oKey; p.model.setOffhandItem?.(data.offId, data.offKind); }
      p.blocking = !!data.blocking;
      p.bowCharge = (typeof data.bow === 'number' ? data.bow : 0) / 255;
      p.eating = !!data.eat;
      // Can/açlık/doygunluk/efekt takibi (Host otorite kaydı; giriş/çıkış/respawn'da güncel tutulur)
      if (typeof data.hp === 'number') p.health = Math.max(0, Math.min(20, data.hp));
      if (typeof data.hunger === 'number') p.hunger = Math.max(0, Math.min(20, data.hunger));
      if (typeof data.sat === 'number') p.saturation = Math.max(0, Math.min(20, data.sat));
      if (typeof data.fx === 'string') p.fx = data.fx;
      // Ölüm senkronu (MC 1.21.1): anında isDead + devrilme ilerlemesi; respawn'da snap + görünür
      const nowDead = !!data.dead;
      if (nowDead && !p.isDead) {
        p.isDead = true;
        p.deathT = Math.max(0, Math.min(1, typeof data.deathT === 'number' ? data.deathT : 0));
        p._poofDone = p.deathT >= 1; // geç katılan: poof geçmişte kalmış sayılır
        p.model.setHurt(true);
      } else if (nowDead && p.isDead && typeof data.deathT === 'number') {
        p.deathT = Math.max(0, Math.min(1, data.deathT));
      } else if (!nowDead && p.isDead) {
        p.isDead = false;
        p.deathT = 0;
        p._poofDone = false;
        p.snapNext = true; // Yeniden Doğ: ölüm noktasından spawn'a kayarak gitme, ışınlan
        p.model.setHurt(false);
      }
      return;
    }
    if (ev === 'sync') {
      if (this.isHost) {
        if (data.op === 'req') {
          this._sendFullSnapshotTo(peerKey, isP2P);
        } else if (data.op === 'nack' && data.tid && Array.isArray(data.missing)) {
          this._resendMissingSyncChunks(data.tid, data.missing, peerKey, isP2P);
        }
      } else {
        this._receiveSyncChunk(data, peerKey, isP2P);
      }
      return;
    }
    if (ev === 'sign') { this.onRemoteSign(data); return; }
    if (ev === 'explode') { this.onRemoteExplosion(data); return; }
    if (ev === 'arrow') { this.onRemoteArrow(data, peerKey); return; }
    if (ev === 'cmd') { this._handleAdminPacket(data, peerKey, isP2P); return; }
    if (ev === 'wtime' && !this.isHost) {
      this.onWorldTime(data);
      return;
    }
    if (ev === 'mob') {
      this.onMobEvent(data, peerKey);
      return;
    }
    if (ev === 'xp') {
      this.onXpEvent(data, peerKey);
      return;
    }
    if (ev === 'block') {
      // Sıra numarası ile geç gelen çift kopyayı düşür (P2P + RT aynı paketi taşıyabilir)
      if (data.s) {
        const by = String(data.by || '').toLowerCase() || 'anon';
        const last = this._peerSeq.get(by) || 0;
        if (data.s <= last) return;
        this._peerSeq.set(by, data.s);
      }
      this.onRemoteBlock(data.x, data.y, data.z, data.id);
      return;
    }
    if (ev === 'chat' && data.text) {
      if (data.mid) {
        if (this._seenChat.has(data.mid)) return;
        this._seenChat.add(data.mid);
        if (this._seenChat.size > 500) { const it = this._seenChat.values().next().value; this._seenChat.delete(it); }
      }
      if (data.system) {
        this.onChat(`[Sunucu] ${data.text}`, 'sys');
      } else {
        this.onChat(`${data.pm ? t('mp.privatePrefix') : ''}${this.roleBadgeOf(data.name)}<${data.name || t('mp.playerFallback')}> ${data.text}`, '');
      }
      return;
    }
    if (ev === 'door') { this.onRemoteDoor(data); return; }
    if (ev === 'hit') { this.onLocalHit(data.dmg || 2, data.kx || 0, data.ky || 4.8, data.kz || 0, data.attacker || 'Oyuncu', !!data.crit); return; }
    if (ev === 'crit' && typeof data.x === 'number') { this.onCrit(data.x, data.y, data.z); return; }
    if (ev === 'tp' && typeof data.x === 'number') { this.onRemoteTp(data.x, data.y, data.z, data.by || 'Sunucu'); return; }
    if (ev === 'ping' && data.t !== undefined) {
      if (isP2P) this._sendPong?.({ t: data.t }, peerKey);
      else this._rtBroadcast?.('pong', { t: data.t }, peerKey.replace(/^rt:/, ''));
      return;
    }
    if (ev === 'pong' && typeof data.t === 'number') {
      const p = this.peers.get(peerKey);
      // P2P bağlıysa yavaş Realtime WSS pong'unun LAN pingini 170ms'e bozmasına izin verme!
      if (p && !(p.viaP2P && !isP2P)) {
        const rtt = Math.max(1, Math.round(performance.now() - data.t));
        p.pingMs = p.pingMs ? Math.round(p.pingMs * 0.6 + rtt * 0.4) : rtt;
      }
      return;
    }
    if (ev === 'leave') {
      const p = this.peers.get(peerKey);
      if (p) {
        this.onChat(t('mp.left', p.name), 'sys');
        this.scene.remove(p.model.root);
        try { p.model.dispose(); } catch {}
        try { p.tag.tex.dispose(); p.tag.mat.dispose(); } catch {}
        this.peers.delete(peerKey);
        if (this.isHost) heartbeatServer(this.roomId, this.playerCount);
      }
      return;
    }
    if (ev === 'shutdown' && !this.isHost) {
      const reason = data?.reason || 'Host sunucudan ayrıldı. Bağlantı sonlandırıldı.';
      this.leave().finally(() => { this.onHostShutdown(reason); });
    }
  }

  async connect(cfg) {
    await this.leave();
    this.roomId = cfg.roomId;
    this.serverKey = cfg.serverKey || cfg.roomId; // kalıcı rol/ban/mute anahtarı (dünya başına)
    this.isHost = !!cfg.isHost;
    this.selfRole = this.isHost ? 'host' : 'member';
    this.roles.clear();
    if (this.isHost) this.roles.set(getPlayerName().toLowerCase(), 'host');
    this._gotFullSync = this.isHost;
    this.allowCheats = cfg.allowCheats !== false;
    this.maxPlayers = Math.max(2, Math.min(10, +cfg.maxPlayers || 10));
    this.serverName = cfg.serverName || 'Sunucu';

    let joinRoom;
    let roomCfg;
    const rtcConfig = {
      iceServers: [
        { urls: 'stun:stun.l.google.com:19302' },
        { urls: 'stun:stun1.l.google.com:19302' },
        { urls: 'stun:stun2.l.google.com:19302' },
        { urls: 'stun:stun3.l.google.com:19302' },
        { urls: 'stun:stun4.l.google.com:19302' },
        { urls: 'stun:stun.cloudflare.com:3478' },
      ],
      iceCandidatePoolSize: 4,
    };
    if (hasSupabaseConfig()) {
      const sb = getSupabaseConfig();
      // Katman 2 (WSS 443 Realtime Relay) hemen paralel başlar -> farklı ağ/NAT/firewall'da %100 anında bağlantı!
      this._connectRealtimeRelay(sb.url, sb.anonKey, this.roomId);
      let mod;
      try {
        mod = await import('../../vendor/trystero-supabase.js');
      } catch {
        mod = await import('https://cdn.jsdelivr.net/npm/trystero@0.21.0/supabase/+esm');
      }
      joinRoom = mod.joinRoom;
      roomCfg = { appId: sb.url, supabaseKey: sb.anonKey, rtcConfig };
    } else {
      const mod = await import('https://cdn.jsdelivr.net/npm/trystero@0.21.0/nostr/+esm');
      joinRoom = mod.joinRoom;
      roomCfg = { appId: 'threejs-minecraft-v22', rtcConfig };
    }

    this.room = joinRoom(roomCfg, this.roomId);

    const [sendState, getState] = this.room.makeAction('state');
    const [sendSkin, getSkin] = this.room.makeAction('skin');
    const [sendBlock, getBlock] = this.room.makeAction('block');
    const [sendChat, getChat] = this.room.makeAction('chat');
    const [sendHit, getHit] = this.room.makeAction('hit');
    const [sendCrit, getCrit] = this.room.makeAction('crit');
    const [sendTp, getTp] = this.room.makeAction('tp');
    const [sendPing, getPing] = this.room.makeAction('ping');
    const [sendPong, getPong] = this.room.makeAction('pong');
    const [sendShutdown, getShutdown] = this.room.makeAction('shutdown');
    const [sendSync, getSync] = this.room.makeAction('sync');
    const [sendWTime, getWTime] = this.room.makeAction('wtime');
    const [sendMob, getMob] = this.room.makeAction('mob');
    const [sendXp, getXp] = this.room.makeAction('xp');
    const [sendSign, getSign] = this.room.makeAction('sign');
    const [sendExplode, getExplode] = this.room.makeAction('explode');
    const [sendCmd, getCmd] = this.room.makeAction('cmd');
    const [sendDoor, getDoor] = this.room.makeAction('door');
    const [sendArrow, getArrow] = this.room.makeAction('arrow');

    this._sendState = sendState;
    this._sendSkin = sendSkin;
    this._sendBlock = sendBlock;
    this._sendChat = sendChat;
    this._sendHit = sendHit;
    this._sendCrit = sendCrit;
    this._sendTp = sendTp;
    this._sendPing = sendPing;
    this._sendPong = sendPong;
    this._sendShutdown = sendShutdown;
    this._sendSync = sendSync;
    this._sendWTime = sendWTime;
    this._sendMob = sendMob;
    this._sendXp = sendXp;
    this._sendSign = sendSign;
    this._sendExplode = sendExplode;
    this._sendCmd = sendCmd;
    this._sendDoor = sendDoor;
    this._sendArrow = sendArrow;

    this.room.onPeerJoin((peerId) => {
      if (this.peers.size + 1 >= this.maxPlayers) return;
      const peer = this._ensurePeer(peerId, 'Oyuncu', 'textures/entity/steve.png');
      peer.viaP2P = true;
      sendSkin({ name: getPlayerName(), skinUrl: getActiveSkinUrl(), capeUrl: getActiveCapeUrl(), isHost: this.isHost }, peerId);
      const st = this.getLocalState();
      if (st) sendState({ ...st, isHost: this.isHost }, peerId);
      sendPing({ t: performance.now() }, peerId);
      if (this.isHost) {
        heartbeatServer(this.roomId, this.playerCount);
        this._broadcastRoles();
        if (!peer._synced) {
          peer._synced = true;
          this._sendFullSnapshotTo(peerId, true);
        }
      }
    });

    this.room.onPeerLeave((peerId) => {
      const p = this.peers.get(peerId);
      if (p) {
        this.onChat(t('mp.left', p.name), 'sys');
        this.scene.remove(p.model.root);
        try { p.model.dispose(); } catch {}
        try { p.tag.tex.dispose(); p.tag.mat.dispose(); } catch {}
        this.peers.delete(peerId);
      }
      if (this.isHost) heartbeatServer(this.roomId, this.playerCount);
    });

    getSkin((data, peerId) => this._handleIncomingEvent('skin', data, peerId, true));
    getState((data, peerId) => this._handleIncomingEvent('state', data, peerId, true));
    getTp((data, peerId) => this._handleIncomingEvent('tp', data, peerId, true));
    getPing((data, peerId) => this._handleIncomingEvent('ping', data, peerId, true));
    getPong((data, peerId) => this._handleIncomingEvent('pong', data, peerId, true));
    getShutdown((data, peerId) => this._handleIncomingEvent('shutdown', data, peerId, true));
    getSync((data, peerId) => this._handleIncomingEvent('sync', data, peerId, true));
    getWTime((data, peerId) => this._handleIncomingEvent('wtime', data, peerId, true));
    getMob((data, peerId) => this._handleIncomingEvent('mob', data, peerId, true));
    getXp((data, peerId) => this._handleIncomingEvent('xp', data, peerId, true));
    getSign((data, peerId) => this._handleIncomingEvent('sign', data, peerId, true));
    getExplode((data, peerId) => this._handleIncomingEvent('explode', data, peerId, true));
    getCmd((data, peerId) => this._handleIncomingEvent('cmd', data, peerId, true));
    getDoor((data, peerId) => this._handleIncomingEvent('door', data, peerId, true));
    getArrow((data, peerId) => this._handleIncomingEvent('arrow', data, peerId, true));

    this._pingTimer = setInterval(() => {
      const now = performance.now();
      let hasNonP2P = false;
      for (const p of this.peers.values()) {
        if (!p.viaP2P) hasNonP2P = true;
      }
      // Doğrudan P2P ping (LAN'da 2-15ms!) — Realtime WSS ping sadece P2P olmayan peer varsa gider!
      if (this.room && this._sendPing && this.peers.size) this._sendPing({ t: now });
      if (this._rtReady && (hasNonP2P || this.peers.size === 0)) this._rtBroadcast?.('ping', { t: now });
      // 18 sn sessiz kalan Realtime peer'ları temizle
      for (const [pid, p] of this.peers) {
        if (!p.viaP2P && p.lastSeen && now - p.lastSeen > 18_000) {
          this._handleIncomingEvent('leave', {}, pid, false);
        }
      }
    }, 2000);

    getBlock((data, peerId) => this._handleIncomingEvent('block', data, peerId, true));

    getChat((data, peerId) => this._handleIncomingEvent('chat', data, peerId, true));

    getHit((data) => {
      if (!data) return;
      this.onLocalHit(data.dmg || 2, data.kx || 0, data.ky || 4.8, data.kz || 0, data.attacker || 'Oyuncu', !!data.crit);
    });

    getCrit((data) => {
      if (!data || typeof data.x !== 'number') return;
      this.onCrit(data.x, data.y, data.z);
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

    this.onChat(t('mp.connected', this.serverName, hasSupabaseConfig() ? 'Supabase' : 'P2P'), 'ok');
    if (this.isHost) this._dbLoadRoomState();
  }

  // ===== Supabase kalıcılığı (host RAM'i otorite, DB önbellek) =====
  _sbHeaders() {
    const sb = getSupabaseConfig();
    return { apikey: sb.anonKey, Authorization: `Bearer ${sb.anonKey}`, 'Content-Type': 'application/json' };
  }

  async _dbLoadRoomState() {
    if (!this.isHost || !this.serverKey || !hasSupabaseConfig()) return;
    const sb = getSupabaseConfig();
    const h = this._sbHeaders();
    const q = encodeURIComponent(this.serverKey);
    try {
      const get = (path) => fetch(`${sb.url}/rest/v1/${path}`, { headers: h }).then((r) => (r.ok ? r.json() : [])).catch(() => []);
      const [roles, bans, mutes] = await Promise.all([
        get(`mp_room_roles?room_id=eq.${q}&select=player_name,role`),
        get(`mp_room_bans?room_id=eq.${q}&select=player_name,reason,banned_by`),
        get(`mp_room_mutes?room_id=eq.${q}&select=player_name`),
      ]);
      const me = getPlayerName().toLowerCase();
      for (const row of roles || []) {
        const k = String(row.player_name || '').toLowerCase();
        if (!k || k === me) continue;
        const role = ['op', 'mod', 'member'].includes(row.role) ? row.role : 'member';
        if (role === 'member') this.roles.delete(k); else this.roles.set(k, role);
      }
      for (const row of bans || []) {
        const k = String(row.player_name || '').toLowerCase();
        if (k) this.bans.set(k, { name: row.player_name, reason: row.reason, by: row.banned_by });
      }
      for (const row of mutes || []) {
        const k = String(row.player_name || '').toLowerCase();
        if (k) this.muted.add(k);
      }
      this._broadcastRoles();
    } catch {}
  }

  async _dbUpsert(table, row, onConflict) {
    if (!hasSupabaseConfig()) return;
    const sb = getSupabaseConfig();
    try {
      await fetch(`${sb.url}/rest/v1/${table}${onConflict ? `?on_conflict=${onConflict}` : ''}`, {
        method: 'POST',
        headers: { ...this._sbHeaders(), Prefer: 'resolution=merge-duplicates,return=minimal' },
        body: JSON.stringify(row),
      });
    } catch {}
  }

  async _dbDelete(table, filter) {
    if (!hasSupabaseConfig()) return;
    const sb = getSupabaseConfig();
    try { await fetch(`${sb.url}/rest/v1/${table}?${filter}`, { method: 'DELETE', headers: this._sbHeaders() }); } catch {}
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
      swimming: false,
      onGround: true,
      invisible: false,
      gamemode: 'survival',
      isHost: false,
      pingMs: 0,
      heldKey: '',
      offKey: '',
      blocking: false,
      bodyYaw: 0,
      limbAmp: 0,
      joinedAnnounced: false,
      isDead: false,
      deathT: 0,
      _poofDone: false,
      snapNext: false,
      health: 20,
      hunger: 20,
      saturation: 5,
      fx: '',
    };
    this.peers.set(peerId, p);
    return p;
  }

  // P2P bağlantısı olmayan (yalnız Realtime WSS ile ulaşılabilen) peer var mı?
  _hasRtOnlyPeer() {
    for (const p of this.peers.values()) if (!p.viaP2P) return true;
    return false;
  }

  // Aynı insanın RT (`rt:<selfId>`) ve P2P (Trystero peerId) kayıtlarını TEK kimlikte birleştir.
  // Bu olmadan RT ikizi hep "P2P'siz" görünür: yanlış needRelay, çift TAB satırı, çift snapshot, çift avatar.
  _canonicalPeerKey(peerKey, name) {
    const low = String(name || '').trim().toLowerCase();
    if (!peerKey) return peerKey;
    if (!peerKey.startsWith('rt:')) {
      if (low) {
        for (const [k, p] of this.peers) {
          if (!k.startsWith('rt:') || p.name.toLowerCase() !== low) continue;
          this._rtAlias.set(k, peerKey);
          // RT ikizinin geçici kaydını kaldır (avatarı P2P kaydı temsil eder)
          this.scene.remove(p.model.root);
          try { p.model.dispose(); } catch {}
          try { p.tag.tex.dispose(); p.tag.mat.dispose(); } catch {}
          this.peers.delete(k);
        }
      }
      return peerKey;
    }
    const ali = this._rtAlias.get(peerKey);
    if (ali && this.peers.has(ali)) return ali;
    if (low) {
      for (const [k, p] of this.peers) {
        if (k.startsWith('rt:') || !p.viaP2P || p.name.toLowerCase() !== low) continue;
        this._rtAlias.set(peerKey, k);
        return k;
      }
    }
    return peerKey;
  }

  // Oyun olaylarını RT'ye YALNIZCA gerçekten RT-only peer varsa yolla (çift gönderim/geç kopya sorunu biter).
  _broadcastEventFallback(ev, data, target = null) {
    if (!this._rtReady || !this._hasRtOnlyPeer()) return;
    this._rtBroadcast?.(ev, data, target);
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
    const pkt = { x, y, z, id, s: ++this._outSeq, by: getPlayerName() };
    if (this._sendBlock) this._sendBlock(pkt);
    this._broadcastEventFallback('block', pkt);
  }

  sendChat(text, opts = {}) {
    if (!text) return;
    if (!opts?.system && this.muted.has(getPlayerName().toLowerCase())) {
      this.onChat(t('mp.mutedYou'), 'err');
      return;
    }
    const payload = { name: getPlayerName(), text, system: !!opts?.system, mid: this.selfId + ':' + (++this._chatSeq) };
    if (this._sendChat) this._sendChat(payload);
    this._broadcastEventFallback('chat', payload);
  }

  getRoleOf(name) {
    const k = String(name || '').trim().toLowerCase();
    if (!k) return 'member';
    if (this.isHost && k === getPlayerName().toLowerCase()) return 'host';
    return this.roles.get(k) || 'member';
  }

  roleRank(role) {
    return role === 'host' ? 3 : role === 'op' ? 2 : role === 'mod' ? 1 : 0;
  }

  roleBadgeOf(name) {
    const r = this.getRoleOf(name);
    return r === 'host' ? '[KURUCU] ' : r === 'op' ? '[OP] ' : r === 'mod' ? '[MOD] ' : '';
  }

  sendPrivateMessage(targetName, text) {
    const peer = this.findPeerByName(targetName);
    if (!peer || !text) return false;
    const payload = { name: getPlayerName(), text, pm: true, mid: this.selfId + ':' + (++this._chatSeq) };
    if (peer.id.startsWith('rt:')) this._rtBroadcast?.('chat', payload, peer.id.slice(3));
    else if (this._sendChat) this._sendChat(payload, peer.id);
    return true;
  }

  canExecuteCommand(actorName, cmd, targetName = '') {
    const actorRole = this.getRoleOf(actorName);
    const aRank = this.roleRank(actorRole);
    const targetRole = targetName ? this.getRoleOf(targetName) : 'member';
    const tRank = this.roleRank(targetRole);
    const c = String(cmd || '').toLowerCase();
    // Herkese açık temel komutlar
    if (['help', 'list', 'ping', 'msg'].includes(c)) return { ok: true };
    // Kendine kick / ban KESİNLİKLE engellenir (Kurucu/Host dahil!)
    if (targetName && String(actorName || '').trim().toLowerCase() === String(targetName).trim().toLowerCase()) {
      if (c === 'kick' || c === 'kick_req') return { ok: false, reason: t('mp.noSelfKick') };
      if (c === 'ban') return { ok: false, reason: t('mp.noSelfBan') };
    }
    // Host (Kurucu) hiçbir işlemle hedef alınamaz (bilgi/özel mesaj hariç)
    if (targetName && targetRole === 'host' && actorRole !== 'host') {
      return { ok: false, reason: t('mp.hostProtected') };
    }
    if (actorRole === 'host') return { ok: true };
    // OP komutları
    const opOnly = ['op', 'deop', 'mod', 'unmod', 'ban', 'unban', 'gamemode', 'give', 'heal', 'kill', 'summon', 'setblock', 'setworldspawn', 'difficulty', 'fly', 'feed'];
    if (opOnly.includes(c)) {
      if (aRank < 2) return { ok: false, reason: t('mp.needOp') };
      if (targetName && tRank >= aRank) return { ok: false, reason: t('mp.ownLevel') };
      return { ok: true };
    }
    // Moderatör komutları
    const modCmds = ['kick', 'mute', 'unmute', 'tp', 'clear', 'effect', 'time', 'weather'];
    if (modCmds.includes(c)) {
      if (aRank < 1) return { ok: false, reason: t('mp.needMod') };
      if (targetName && tRank >= aRank) return { ok: false, reason: t('mp.modMembersOnly') };
      return { ok: true };
    }
    if (aRank < 2 && !this.allowCheats) return { ok: false, reason: t('mp.cheatsOff') };
    return { ok: true };
  }

  _broadcastRoles() {
    if (!this.isHost) return;
    const obj = {};
    for (const [k, v] of this.roles) obj[k] = v;
    const pkt = { op: 'roles', roles: obj, mutes: [...this.muted] };
    if (this._sendCmd) this._sendCmd(pkt);
    this._broadcastEventFallback('cmd', pkt);
  }

  sendSignUpdate(data) {
    if (!data) return;
    if (this._sendSign) this._sendSign(data);
    this._broadcastEventFallback('sign', data);
  }

  sendExplosion(data) {
    if (!data) return;
    if (this._sendExplode) this._sendExplode(data);
    this._broadcastEventFallback('explode', data);
  }

  sendDoorState(data) {
    if (!data) return;
    if (this._sendDoor) this._sendDoor(data);
    this._broadcastEventFallback('door', data);
  }

  sendAdminCommand(payload) {
    if (!payload) return;
    const pkt = { ...payload, by: getPlayerName() };
    if (this.isHost) {
      this._handleAdminPacket(pkt, 'self', true);
    } else {
      if (this._sendCmd) this._sendCmd(pkt);
      this._broadcastEventFallback('cmd', pkt);
    }
  }

  _handleAdminPacket(data, peerKey, isP2P) {
    if (!data || !data.op) return;
    // Kimlik: peer kaydı (taşıyıcıya bağlı), paketteki `by` beyanı DEĞİL.
    const canonKey = this._rtAlias.get(peerKey) || peerKey;
    const senderPeer = this.peers.get(canonKey);
    const senderIsHost = peerKey === 'self' ? this.isHost : !!senderPeer?.isHost;
    const senderName = peerKey === 'self' ? getPlayerName() : (senderPeer?.name || 'Oyuncu');
    // roles/kick/exec yalnızca HOST'tan gelirse uygulanır (sahte exec ile yetki baypası engellenir)
    if (!this.isHost) {
      if (!senderIsHost) return;
      if (data.op === 'roles' && data.roles) {
        this.roles.clear();
        for (const [k, v] of Object.entries(data.roles)) this.roles.set(k, v);
        if (Array.isArray(data.mutes)) this.muted = new Set(data.mutes.map((s) => String(s).toLowerCase()));
        this.selfRole = this.getRoleOf(getPlayerName());
        return;
      }
      if (data.op === 'kick') {
        const me = getPlayerName().toLowerCase();
        if (!data.target || data.target.toLowerCase() === me) {
          const info = {
            kind: data.kind === 'ban' ? 'ban' : 'kick',
            reason: data.reason || (data.kind === 'ban' ? t('mp.banReasonDefault') : t('mp.kickReasonDefault')),
            by: data.by || 'Sunucu',
          };
          this.leave().finally(() => { this.onHostShutdown(info); });
        }
        return;
      }
      if (data.op === 'exec') {
        const me = getPlayerName().toLowerCase();
        if (!data.target || data.target === '@a' || data.target.toLowerCase() === me) {
          this.onAdminAction(data);
        }
        return;
      }
      return;
    }
    // Host otoriter yetki doğrulaması ve uygulama
    {
      const actor = senderName;
      const perm = this.canExecuteCommand(actor, data.cmd || data.op, data.target || '');
      if (!perm.ok) {
        if (peerKey === 'self') this.onChat(perm.reason, 'err');
        else this.sendChat(`[Yetki] ${actor}: ${perm.reason}`);
        return;
      }
      const tgtLower = String(data.target || '').toLowerCase();
      if (data.op === 'set_role' && tgtLower) {
        const newRole = data.role || 'member';
        if (newRole === 'member') this.roles.delete(tgtLower);
        else this.roles.set(tgtLower, newRole);
        this._broadcastRoles();
        if (newRole === 'member') this._dbDelete('mp_room_roles', `room_id=eq.${encodeURIComponent(this.serverKey)}&player_id=eq.${encodeURIComponent(tgtLower)}`);
        else this._dbUpsert('mp_room_roles', { room_id: this.serverKey, player_id: tgtLower, player_name: data.target, role: newRole, granted_by: actor }, 'room_id,player_id');
        this.onChat(t('mp.roleIs', data.target, newRole.toUpperCase()), 'ok');
        this.sendChat(t('mp.roleIs', data.target, newRole.toUpperCase()));
        return;
      }
      if (data.op === 'ban' && tgtLower) {
        const cleanReason = (data.reason || '').trim() || t('mp.banReasonDefault');
        this.bans.set(tgtLower, { name: data.target, reason: cleanReason, by: actor });
        this._dbUpsert('mp_room_bans', { room_id: this.serverKey, player_id: tgtLower, player_name: data.target, reason: cleanReason, banned_by: actor }, 'room_id,player_id');
        const peer = this.findPeerByName(data.target);
        if (peer) {
          const kp = { op: 'kick', kind: 'ban', target: peer.name, reason: cleanReason, by: actor };
          if (this._sendCmd) this._sendCmd(kp, peer.id);
          if (this._rtReady) this._rtBroadcast?.('cmd', kp, peer.id.replace(/^rt:/, ''));
        }
        this.onChat(t('mp.bannedUser', data.target, cleanReason), 'err');
        return;
      }
      if (data.op === 'unban' && tgtLower) {
        this.bans.delete(tgtLower);
        this._dbDelete('mp_room_bans', `room_id=eq.${encodeURIComponent(this.serverKey)}&player_id=eq.${encodeURIComponent(tgtLower)}`);
        this.onChat(t('mp.unbannedUser', data.target), 'ok');
        return;
      }
      if (data.op === 'mute' && tgtLower) {
        this.muted.add(tgtLower);
        this._broadcastRoles();
        this._dbUpsert('mp_room_mutes', { room_id: this.serverKey, player_id: tgtLower, player_name: data.target, muted_by: actor }, 'room_id,player_id');
        this.onChat(t('mp.mutedUser', data.target), 'sys');
        return;
      }
      if (data.op === 'unmute' && tgtLower) {
        this.muted.delete(tgtLower);
        this._broadcastRoles();
        this._dbDelete('mp_room_mutes', `room_id=eq.${encodeURIComponent(this.serverKey)}&player_id=eq.${encodeURIComponent(tgtLower)}`);
        this.onChat(t('mp.unmutedUser', data.target), 'ok');
        return;
      }
      if (data.op === 'kick_req' && tgtLower) {
        const peer = this.findPeerByName(data.target);
        if (peer) {
          const cleanReason = (data.reason || '').trim() || t('mp.kickReasonDefault');
          const kp = { op: 'kick', kind: 'kick', target: peer.name, reason: cleanReason, by: actor };
          if (this._sendCmd) this._sendCmd(kp, peer.id);
          if (this._rtReady) this._rtBroadcast?.('cmd', kp, peer.id.replace(/^rt:/, ''));
          this.onChat(t('mp.kickedUser', peer.name, cleanReason), 'sys');
        }
        return;
      }
      if (data.op === 'exec') {
        // Hedef Host ise yerelde uygula, diğer oyunculara yayınla
        const me = getPlayerName().toLowerCase();
        if (!data.target || data.target === '@a' || tgtLower === me) {
          this.onAdminAction(data);
        }
        if (this._sendCmd) this._sendCmd(data);
        this._broadcastEventFallback('cmd', data);
      }
    }
  }

  getPlayerList() {
    const selfName = getPlayerName();
    let selfPing = 0;
    let avgClientPing = 0;
    if (this.isHost) {
      const pings = [...this.peers.values()].map((p) => p.pingMs || 0).filter((v) => v > 0);
      avgClientPing = pings.length ? Math.round(pings.reduce((a, b) => a + b, 0) / pings.length) : 0;
      selfPing = avgClientPing > 0 ? avgClientPing : (this._supabasePingMs || 0);
    } else if (this.peers.size) {
      const hostPeer = [...this.peers.values()].find((p) => p.isHost) || [...this.peers.values()][0];
      selfPing = hostPeer?.pingMs || 0;
    }
    const list = [{
      id: 'self',
      name: selfName,
      isHost: this.isHost,
      role: this.getRoleOf(selfName),
      ping: selfPing,
      avgClientPing,
      self: true,
    }];
    for (const p of this.peers.values()) {
      list.push({
        id: p.id,
        name: p.name,
        isHost: !!p.isHost,
        role: p.isHost ? 'host' : this.getRoleOf(p.name),
        ping: p.pingMs || 0,
        self: false,
        pos: p.pos,
        hp: p.isDead ? 0 : (typeof p.health === 'number' ? p.health : 20),
        hunger: typeof p.hunger === 'number' ? p.hunger : 20,
        dead: !!p.isDead,
      });
    }
    list.sort((a, b) => (b.isHost ? 1 : 0) - (a.isHost ? 1 : 0) || a.name.localeCompare(b.name));
    return list;
  }

  findPeerByName(name) {
    const q = String(name || '').trim().toLowerCase();
    if (!q) return null;
    for (const p of this.peers.values()) {
      if (p.name.toLowerCase() === q) return p;
    }
    for (const p of this.peers.values()) {
      if (p.name.toLowerCase().startsWith(q)) return p;
    }
    return null;
  }

  sendTeleportToPeer(peerId, x, y, z) {
    if (!peerId) return false;
    const payload = { x, y, z, by: getPlayerName() };
    if (peerId.startsWith('rt:')) this._rtBroadcast?.('tp', payload, peerId.slice(3));
    else if (this._sendTp) this._sendTp(payload, peerId);
    return true;
  }

  async shutdownRoom(reason = t('mp.hostLeftDefault')) {
    if (this.isHost) {
      try { this._sendShutdown?.({ reason }); } catch {}
      try { this._rtBroadcast?.('shutdown', { reason }); } catch {}
      await new Promise((r) => setTimeout(r, 120));
    }
    await this.leave();
  }

  // ===== PARÇALI + KAYIPSIZ (ACK/NACK RETRY) TAM DÜNYA SENKRONİZASYONU =====
  _sendFullSnapshotTo(peerKey, isP2P) {
    if (!this.isHost) return;
    const snap = this.getFullWorldSnapshot?.();
    if (!snap) return;
    try {
      const json = JSON.stringify(snap);
      const CHUNK = 13500;
      const total = Math.max(1, Math.ceil(json.length / CHUNK));
      const tid = `${this.selfId}-${this._syncSeq++}`;
      const parts = new Array(total);
      for (let i = 0; i < total; i++) parts[i] = json.slice(i * CHUNK, (i + 1) * CHUNK);
      this._sentSyncs.set(tid, { parts, peerKey, isP2P, ts: Date.now() });
      // 30 sn eski kayıtları temizle
      for (const [k, v] of this._sentSyncs) {
        if (Date.now() - v.ts > 30_000) this._sentSyncs.delete(k);
      }
      const sendOne = (idx) => {
        const pkt = { op: 'chunk', tid, idx, total, chunk: parts[idx] };
        if (isP2P && this._sendSync && !peerKey.startsWith('rt:')) {
          this._sendSync(pkt, peerKey);
        } else if (this._rtReady) {
          this._rtBroadcast?.('sync', pkt, peerKey.replace(/^rt:/, ''));
        }
      };
      for (let i = 0; i < total; i++) {
        setTimeout(() => sendOne(i), i * 14);
      }
      // Büyük senkron boyunca state yayınını yavaşlat (head-of-line blocking azaltma)
      this._syncBusyUntil = performance.now() + total * 14 + 400;
    } catch {}
  }

  _resendMissingSyncChunks(tid, missing, peerKey, isP2P) {
    const rec = this._sentSyncs.get(tid);
    if (!rec) return;
    for (let j = 0; j < missing.length; j++) {
      const idx = missing[j];
      if (idx < 0 || idx >= rec.parts.length) continue;
      setTimeout(() => {
        const pkt = { op: 'chunk', tid, idx, total: rec.parts.length, chunk: rec.parts[idx] };
        if (isP2P && this._sendSync && !peerKey.startsWith('rt:')) this._sendSync(pkt, peerKey);
        else if (this._rtReady) this._rtBroadcast?.('sync', pkt, peerKey.replace(/^rt:/, ''));
      }, j * 14);
    }
  }

  _receiveSyncChunk(data, peerKey, isP2P) {
    if (!data || !data.tid || typeof data.chunk !== 'string') return;
    let buf = this._syncBufs.get(data.tid);
    if (!buf) {
      buf = { total: data.total || 1, parts: new Array(data.total || 1), count: 0, retries: 0, timer: null };
      this._syncBufs.set(data.tid, buf);
    }
    if (buf.parts[data.idx] === undefined) {
      buf.parts[data.idx] = data.chunk;
      buf.count++;
    }
    if (buf.timer) { clearTimeout(buf.timer); buf.timer = null; }
    if (buf.count >= buf.total) {
      this._syncBufs.delete(data.tid);
      this._gotFullSync = true;
      try {
        const snap = JSON.parse(buf.parts.join(''));
        this.onFullWorldSync(snap);
      } catch {}
      return;
    }
    // 650ms içinde kalan parçalar gelmezse eksik sıra numaralarını (NACK) Host'tan tekrar iste!
    buf.timer = setTimeout(() => {
      if (!this._syncBufs.has(data.tid)) return;
      if (buf.retries >= 3) { this._syncBufs.delete(data.tid); return; }
      buf.retries++;
      const missing = [];
      for (let i = 0; i < buf.total; i++) if (buf.parts[i] === undefined) missing.push(i);
      if (!missing.length) return;
      const nack = { op: 'nack', tid: data.tid, missing };
      if (isP2P && this._sendSync && !peerKey.startsWith('rt:')) this._sendSync(nack, peerKey);
      else if (this._rtReady) this._rtBroadcast?.('sync', nack, peerKey.replace(/^rt:/, ''));
    }, 650);
  }

  // Otoriter Mob & XP Ağ Olayları
  sendMobEvent(payload, p2pOnly = false) {
    if (this._sendMob) this._sendMob(payload);
    if (!p2pOnly) this._broadcastEventFallback('mob', payload);
  }

  sendXpEvent(payload) {
    if (this._sendXp) this._sendXp(payload);
    this._broadcastEventFallback('xp', payload);
  }

  sendArrowPickup(arrow) {
    if (!arrow || !arrow.netId) return;
    const nid = String(arrow.netId).includes(':') ? String(arrow.netId) : getPlayerName() + ':' + arrow.netId;
    const payload = { op: 'pickup', netId: nid };
    if (this._sendArrow) this._sendArrow(payload);
    this._broadcastEventFallback('arrow', payload);
  }

  sendArrow(payload) {
    if (this._sendArrow) this._sendArrow(payload);
    this._broadcastEventFallback('arrow', payload);
  }

  sendWorldTime(timeOfDay, weather = 'clear') {
    if (!this.isHost) return;
    // t: makineler arası ortak saat (Date.now) — performance.now() her sayfada farklı sıfırdan başlar
    const pkt = { timeOfDay, weather, t: Date.now() };
    if (this._sendWTime) this._sendWTime(pkt);
    this._broadcastEventFallback('wtime', pkt);
  }

  // Host: 12 Hz Delta Sıkıştırma + Mesafe Bazlı Öncelik (Interest Management: <=48 blk 12Hz, 48-72 blk 3Hz, >72 blk durdur)
  broadcastMobDeltas(mobs) {
    if (!this.isHost || !this.peers.size || !Array.isArray(mobs) || !mobs.length) return;
    this._mobTickNo++;
    const slowTick = (this._mobTickNo % 4) === 0;
    const peerList = [...this.peers.values()];
    const hasRealtimeOnlyPeer = peerList.some((pp) => !pp.viaP2P);
    const deltas = [];
    for (const m of mobs) {
      if (m.dead) continue;
      let minD2 = Infinity;
      for (const pp of peerList) {
        const dx = m.pos.x - pp.pos.x, dz = m.pos.z - pp.pos.z;
        const d2 = dx * dx + dz * dz;
        if (d2 < minD2) minD2 = d2;
      }
      if (minD2 > 72 * 72) continue;
      if (minD2 > 48 * 48 && !slowTick) continue;
      const moved = Math.hypot(m.pos.x - (m._lastNetX || 0), m.pos.y - (m._lastNetY || 0), m.pos.z - (m._lastNetZ || 0));
      const turned = Math.abs(wrapAngle(m.yaw - (m._lastNetYaw || 0)));
      const hurtFlag = m.hurtTimer > 0.18 ? 8 : 0;
      if (moved < 0.04 && turned < 0.06 && !hurtFlag) continue;
      m._lastNetX = m.pos.x;
      m._lastNetY = m.pos.y;
      m._lastNetZ = m.pos.z;
      m._lastNetYaw = m.yaw;
      const flags = (m.angry ? 1 : 0) | (m.onFireTimer > 0 ? 2 : 0) | (m.sheared ? 4 : 0) | hurtFlag | (((m.woolColor || 0) & 15) << 4);
      deltas.push([
        m.netId,
        Math.round(m.pos.x * 10),
        Math.round(m.pos.y * 10),
        Math.round(m.pos.z * 10),
        Math.round(m.yaw * 100),
        flags,
      ]);
      if (deltas.length >= 60) break;
    }
    if (!deltas.length) return;
    const payload = { op: 'delta', d: deltas };
    if (this._sendMob) this._sendMob(payload);
    // Supabase Free Plan koruması: Realtime WSS yedeğine sadece P2P olmayan peer varsa ve 6 Hz'de yolla!
    if (hasRealtimeOnlyPeer && this._rtReady && (this._mobTickNo % 2 === 0)) {
      this._rtBroadcast?.('mob', payload);
    }
  }

  sendCrit(x, y, z) {
    if (this._sendCrit) this._sendCrit({ x, y, z });
    this._broadcastEventFallback('crit', { x, y, z });
  }

  _sendHitPacket(peer, payload) {
    if (!peer) return;
    if (peer.id.startsWith('rt:')) {
      this._rtBroadcast?.('hit', payload, peer.id.slice(3));
    } else {
      if (this._sendHit) this._sendHit(payload, peer.id);
      if (this._rtReady && !peer.viaP2P) this._rtBroadcast?.('hit', payload);
    }
  }

  // PvP: Uzak oyuncuya doğrudan hasar + knockback gönder (yakın dövüş & kartopu/mermi ortak)
  hitPeer(peer, dmg, dir, opts = {}) {
    if (!peer || (!this._sendHit && !this._rtReady)) return null;
    if (peer.isDead || peer.gamemode === 'creative' || peer.gamemode === 'spectator') return null;
    const hLen = Math.hypot(dir.x || 0, dir.z || 0) || 1;
    const kbMul = opts.kbMul ?? (opts.sprinting ? 8.8 : 5.8);
    const kx = ((dir.x || 0) / hLen) * kbMul;
    const kz = ((dir.z || 0) / hLen) * kbMul;
    const ky = opts.ky ?? (opts.sprinting ? 5.2 : 4.6);
    peer.hurtT = 0.35;
    const crit = !!opts.crit;
    this._sendHitPacket(peer, { dmg, kx, ky, kz, attacker: getPlayerName(), crit });
    if (crit) {
      this.sendCrit(peer.pos.x, peer.pos.y + 1.05, peer.pos.z);
    }
    return { hit: true, peer, pos: { x: peer.pos.x, y: peer.pos.y + 1.05, z: peer.pos.z } };
  }

  // PvP: Bakılan yöndeki uzak oyuncuya vur (Trystero P2P + Supabase Realtime WSS tam destekli!)
  raycastAndHit(origin, dir, maxDist, dmg, opts = {}) {
    if ((!this._sendHit && !this._rtReady) || !this.peers.size) return null;
    let best = null;
    let bestDist = maxDist;
    for (const p of this.peers.values()) {
      if (p.isDead || p.gamemode === 'creative' || p.gamemode === 'spectator') continue;
      const cx = p.pos.x, cy = p.pos.y + 0.9, cz = p.pos.z;
      const vx = cx - origin.x, vy = cy - origin.y, vz = cz - origin.z;
      const proj = vx * dir.x + vy * dir.y + vz * dir.z;
      if (proj < 0 || proj > bestDist) continue;
      const px = origin.x + dir.x * proj;
      const py = origin.y + dir.y * proj;
      const pz = origin.z + dir.z * proj;
      const dx = px - cx, dz = pz - cz;
      // MC 1.21.1 oyuncu hitbox: genişlik ~0.6 (yarıçap 0.48 toleranslı), yükseklik 1.85
      if (dx * dx + dz * dz <= 0.48 * 0.48 && py >= p.pos.y - 0.1 && py <= p.pos.y + 1.92) {
        bestDist = proj;
        best = p;
      }
    }
    if (!best) return null;
    return this.hitPeer(best, dmg, dir, opts);
  }

  update(dt) {
    if (!this.room && !this._rtReady) return;
    // 20 Hz WebRTC P2P durum yayını (tam dünya senkronu sürerken 10 Hz'e düşer)
    // Ölüm animasyonu bittikten sonra durum sabittir: paketleri 0.5 sn aralığa seyrelterek bant genişliği kazan
    this._stateAcc += dt;
    if (this._stateAcc >= (performance.now() < this._syncBusyUntil ? 0.1 : 0.05)) {
      this._stateAcc = 0;
      const st = this.getLocalState();
      if (st && this._sendState) {
        const nowMs = performance.now();
        const settledDead = st.dead && (st.deathT || 0) >= 1;
        if (!settledDead || nowMs - (this._lastDeadSendAt || 0) >= 500) {
          if (settledDead) this._lastDeadSendAt = nowMs;
          this._sendState({ ...st, isHost: this.isHost });
        }
      }
    }
    // 10 Hz Supabase Realtime WSS yedeği — YALNIZCA P2P bağlanmamış uzak peer varsa gönder!
    // (Tüm oyuncular doğrudan LAN/WebRTC P2P bağlıysa Supabase relay kullanılmaz -> 170ms gecikme tamamen kalkar!)
    this._rtStateAcc += dt;
    if (this._rtReady && this._rtStateAcc >= 0.1) {
      this._rtStateAcc = 0;
      let needRelay = this.peers.size === 0;
      if (!needRelay) {
        for (const pp of this.peers.values()) {
          if (!pp.viaP2P) { needRelay = true; break; }
        }
      }
      if (needRelay) {
        const st = this.getLocalState();
        if (st) this._rtBroadcast?.('state', { ...st, isHost: this.isHost });
      }
    }

    // Uzak oyuncuları yumuşak interpolasyon + MC 1.21.1 kinematik animasyonlar (updatePlayerRig)
    const lerp = Math.min(1, dt * 14);
    for (const p of this.peers.values()) {
      const prevX = p.pos.x, prevZ = p.pos.z;
      const firstSnap = (p.pos.y < -90 && p.targetPos.y > -90) || p.snapNext;
      if (firstSnap) {
        p.snapNext = false;
        p.pos.copy(p.targetPos);
        p.yaw = p.targetYaw;
        p.bodyYaw = p.targetYaw;
      } else {
        p.pos.lerp(p.targetPos, lerp);
        p.yaw += wrapAngle(p.targetYaw - p.yaw) * lerp;
      }

      const moveDX = p.pos.x - prevX, moveDZ = p.pos.z - prevZ;
      const moveSpd = Math.hypot(moveDX, moveDZ) / Math.max(0.001, dt);

      // Hasar kırmızı parlaması + ölüm devrilmesi ilerlemesi (MC 1.21.1: ~0.9 sn, bitince poof)
      if (p.hurtT > 0) p.hurtT = Math.max(0, p.hurtT - dt);
      if (p.isDead && p.deathT < 1) {
        p.deathT = Math.min(1, p.deathT + dt / 0.9);
        if (p.deathT >= 1 && !p._poofDone) {
          p._poofDone = true;
          try { this.onPlayerDeathPoof(p.pos.x, p.pos.y + 0.9, p.pos.z); } catch {}
        }
      }
      p.model.setHurt((p.hurtT > 0) || (p.isDead && p.deathT < 0.35));
      const deadHidden = p.isDead && p.deathT >= 1;

      // Görünmezlik (Invisibility) / ölüm sonrası gizlilik: model + isim etiketi + eşyalar tamamen yok
      p.model.root.visible = !p.invisible && !deadHidden;
      if (p.invisible || deadHidden) continue;

      const rig = {
        x: p.pos.x,
        y: p.pos.y,
        z: p.pos.z,
        lookYaw: p.yaw,
        bodyYaw: p.bodyYaw,
        pitch: p.pitch || 0,
        moveDX,
        moveDZ,
        moveSpd,
        sneaking: p.sneaking,
        sprinting: p.sprinting,
        inWater: p.inWater,
        swimming: p.swimming,
        onGround: p.onGround,
        swinging: p.swingT > 0,
        swingT: p.swingT,
        blocking: !!p.blocking,
        bowCharge: p.bowCharge || 0,
        walkPhase: p.walkPhase,
        limbAmp: p.limbAmp,
        hasHeld: !!p.heldKey,
      };
      updatePlayerRig(p.model, rig, dt);
      p.bodyYaw = rig.bodyYaw;
      p.walkPhase = rig.walkPhase;
      p.limbAmp = rig.limbAmp;
      p.swingT = rig.swingT;

      // Ölüm devrilmesi: ~0.9 sn'de yana 90° (rig z'yi sıfırlar, üstüne yazıyoruz) + etiket gizli
      if (p.isDead) {
        const ct = Math.max(0, Math.min(1, p.deathT));
        const ang = (1 - Math.pow(1 - ct, 3)) * (Math.PI / 2);
        p.model.root.rotation.z = -ang;
        p.model.root.position.y += Math.sin(ang) * 0.35;
      }
      if (p.tag?.sprite) p.tag.sprite.visible = !p.isDead;

      // Eğilmede nametag yarı saydam (MC 1.21.1)
      if (p.tag?.mat) p.tag.mat.opacity = p.sneaking ? 0.45 : 1.0;
    }
  }

  async leave() {
    for (const tid of this._helloTimers) clearTimeout(tid);
    this._helloTimers = [];
    if (this._rtReady) { try { this._rtBroadcast?.('leave', {}); } catch {} }
    if (this._rtHb) { clearInterval(this._rtHb); this._rtHb = null; }
    if (this._rtWs) { try { this._rtWs.close(); } catch {} this._rtWs = null; }
    this._rtReady = false;
    this._rtBroadcast = null;
    if (this._hbTimer) { clearInterval(this._hbTimer); this._hbTimer = null; }
    if (this._pingTimer) { clearInterval(this._pingTimer); this._pingTimer = null; }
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
    this._syncBufs.clear();
    this._sentSyncs.clear();
    this._gotFullSync = false;
    this.roles.clear();
    this.bans.clear();
    this.muted.clear();
    this._sendState = this._sendSkin = this._sendBlock = this._sendChat = this._sendHit = this._sendCrit = this._sendTp = this._sendPing = this._sendPong = this._sendShutdown = this._sendSync = this._sendWTime = this._sendMob = this._sendXp = this._sendSign = this._sendExplode = this._sendCmd = this._sendDoor = this._sendArrow = null;
    this._rtAlias.clear(); this._peerSeq.clear(); this._seenChat.clear();
  }
}
