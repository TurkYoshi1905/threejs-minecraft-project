import * as THREE from 'three';
import { MIN_Y, MAX_Y, SEA_LEVEL, REACH, REACH_SURVIVAL, REACH_CREATIVE, EYE, EYE_SNEAK, EYE_SWIM, PW, PH, PH_SNEAK, PH_SWIM, RENDER_DISTANCE, DEFAULT_SEED, SAVE_AUTOSAVE_MS } from './core/config.js';
import { BLOCKS, HOTBAR_DEFAULT, BREAK_TIME, defaultKindOf, faceTextureName, bedColorOfBlock, bedFootIdOfColor, BED_HEAD_BY_COLOR } from './world/blocks.js';
import { ITEMS, breakInfo, armorReduction } from './world/items.js';
import { buildAtlas } from './core/atlas.js';
import { ChunkManager } from './world/chunks.js';
import { WorldBorder } from './world/border.js';
import { heightAt } from './world/worldgen.js';
import { hashSeed } from './core/rng.js';
import { dbWorlds, dbPlayers, dbChunks, dbMeta, openDB } from './core/idb.js';
import { InventoryUI } from './ui/inventory.js';
import { ChatUI, resolveBlock } from './ui/chat.js';
import { t, applyI18n, getLang, getPlayerName } from './core/i18n.js';
import { blockName, itemName } from './core/names.js';
import { heartIcons, foodIcons } from './ui/hearts.js';
import { CraftUI } from './ui/craft.js';
import { RecipeBookUI, unlockRecipe } from './ui/recipeBook.js';
import { FurnaceManager, FurnaceUI } from './ui/furnace.js';
import { DoorManager } from './world/doors.js';
import { ChestManager } from './world/chests.js';
import { ChestUI } from './ui/chest.js';
import { FallSim, FluidSim, isFluidBlock, fluidInfo, fluidTypeOf, FLUID_WATER, FLUID_LAVA, WATER_SOURCE_ID, LAVA_SOURCE_ID, OBSIDIAN_ID } from './world/sim.js';
import { TNTSim } from './world/tnt.js';
import { playIgnite, playExplode, playEat, playBowShoot, playHit, playFenceGate, playShieldBlock } from './core/audio.js';
import { Sky } from './world/sky.js';
import { Effects } from './world/effects.js';
import { MobManager, BREED_FOOD, MOB_SPECS } from './world/mobs.js';
import { ArrowManager } from './world/arrows.js';
import { FirstPersonHand } from './world/hand.js?v=5';
import { StatusEffectManager } from './world/statusEffects.js';
import { XPManager } from './world/xp.js';
import { initCustomTooltip } from './ui/tooltip.js';
import { getBind } from './core/keybinds.js';
import { MultiplayerManager } from './net/multiplayer.js';
import { buildPlayerModel, getActiveSkinUrl, getActiveCapeUrl, getSkinSlim, loadPixelTexture, updatePlayerRig } from './core/skins.js?v=6';
import { SignManager } from './world/signs.js';
import { FarmingManager, FARMLAND_DRY, FARMLAND_MOIST, SHORT_GRASS_ID, SAPLING_IDS, isFarmlandId, isSaplingId, isCropId, cropDropsFor, cropInfoOf } from './world/farming.js';

// ============ WORLD META (çoklu dünya: aktif kayıt DB'den okunur) ============
const BUILD = 'v20';
window.__BUILD = BUILD;
try { console.log('%cThree.js Minecraft ' + BUILD, 'font-weight:bold'); } catch {}
try { document.getElementById('buildTag').textContent = BUILD; } catch {}
const urlParams = new URLSearchParams(location.search);
const urlWorld = urlParams.get('world');
const urlSeed = urlParams.get('seed');
let WORLD_ID = urlWorld || 'default';
let WORLD_NAME = 'Dünya';
let SEED_STR = urlSeed || DEFAULT_SEED;
let SEED_NUM = hashSeed(SEED_STR) & 0xffffffff;
let GAMEMODE = 'creative';
let WORLD_TYPE = 'default'; // 'default' | 'flat' (MC 1.21.1 Düz/Superflat)

// ============ THREE KURULUM (optimize) ============
const canvas = document.getElementById('game');
let renderer = null;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
} catch (err) {
  // Tarayıcı WebGL context vermedi (çok sekme/yenileme sonrası engellenir).
  // Boş siyah ekran yerine yönlendirmeli hata göster.
  console.error('WebGL oluşturulamadı:', err);
  document.getElementById('loading')?.classList.add('hidden');
  document.getElementById('menu')?.style.setProperty('display', 'none');
  document.getElementById('webglError')?.classList.remove('hidden');
  throw err;
}
renderer.setSize(innerWidth, innerHeight);
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap; // PCFSoft yerine hızlı PCF
renderer.shadowMap.autoUpdate = false; // her kare sahneyi 2x çizmemek için (aşağıda throttle)
renderer.shadowMap.needsUpdate = true;
let lastShadowCell = '';
let frameNo = 0;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x87ceeb);
scene.fog = new THREE.Fog(0x87ceeb, RENDER_DISTANCE * 16 * 0.45, RENDER_DISTANCE * 16 * 0.95);
// Görsel ayarlar (Render Ölçeği / Gölgeler / Bulutlar) — ilk açılışta ve ayar değişince uygulanır.
// MC 1.21.1 GUI ölçeği (orijinal formül): auto = ekranda kullanılabilir EN BÜYÜK ölçek
//   max(1, min(floor(w/320), floor(h/240))), üst sınır 4. Manuel (1-4) sabit kalır,
//   pencere boyutu değişince yalnızca Auto yeniden hesaplanır (MC davranışı).
function applyGuiScale() {
  try {
    const gs = window.gameSettings || {};
    const raw = String(gs.guiScale || 'auto');
    let s = null;
    if (/^[1-4]$/.test(raw)) s = +raw;
    else {
      // Ayar nesnesi henüz oluşmadıysa menünün yazdığı manuel tercihi oku (geçici stub koruması)
      try {
        const m = localStorage.getItem('mc-gui-scale-manual');
        if (m && /^[1-4]$/.test(m)) s = +m;
      } catch {}
    }
    if (s === null) {
      const aw = Math.floor((window.innerWidth || 1280) / 320);
      const ah = Math.floor((window.innerHeight || 720) / 240);
      s = Math.max(1, Math.min(4, Math.min(aw, ah)));
    }
    document.documentElement.style.setProperty('--gui-scale', String(s));
  } catch {}
}
let _guiResizeT = null;
window.addEventListener('resize', () => {
  try {
    // Manuel ölçek (1-4) her hâlükârda sabit kalır; Auto ise pencere boyutuna göre yeniden hesaplanır.
    const gs = window.gameSettings || {};
    let manual = String(gs.guiScale || 'auto');
    if (!/^[1-4]$/.test(manual)) {
      try { const m = localStorage.getItem('mc-gui-scale-manual'); if (m && /^[1-4]$/.test(m)) manual = m; } catch {}
    }
    if (/^[1-4]$/.test(manual)) return;
    clearTimeout(_guiResizeT);
    _guiResizeT = setTimeout(applyGuiScale, 120);
  } catch {}
});
function applyVisualSettings() {
  try {
    applyGuiScale();
    const gs = window.gameSettings || {};
    const scale = typeof gs.renderScale === 'number' ? gs.renderScale : 100;
    const clamped = Math.max(50, Math.min(100, scale)) / 100;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5) * clamped);
    const shadowsOn = gs.shadows !== 'kapali';
    if (typeof sun !== 'undefined' && sun) { sun.castShadow = shadowsOn; renderer.shadowMap.enabled = shadowsOn; renderer.shadowMap.needsUpdate = true; }
    if (typeof clouds !== 'undefined' && clouds) clouds.visible = gs.clouds !== 'kapali';
  } catch {}
}
window.addEventListener('gamesettingschange', (e) => {
  const rd = (e.detail && typeof e.detail.renderDistance === 'number') ? e.detail.renderDistance : 5;
  if (scene.fog && !headUnderwater) {
    scene.fog.near = rd * 16 * 0.45;
    scene.fog.far = rd * 16 * 0.95;
  }
  applyVisualSettings();
});

const camera = new THREE.PerspectiveCamera(75, innerWidth / innerHeight, 0.1, 1000);
camera.rotation.order = 'YXZ';

const hemi = new THREE.HemisphereLight(0xd8ecff, 0x5f7f4a, 1.0);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff6e0, 1.2);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024); // 2048 -> 1024 (2x hız)
sun.shadow.camera.left = -45; sun.shadow.camera.right = 45;
sun.shadow.camera.top = 45; sun.shadow.camera.bottom = -45;
sun.shadow.camera.near = 1; sun.shadow.camera.far = 160;
sun.shadow.bias = -0.0008;
scene.add(sun); scene.add(sun.target);

// ============ MATERYALLER (atlas sonradan) ============
let chunkManager = null;
let border = null;
let atlas = null;
let matOpaque = null, matTransparent = null, matEmissive = null;
let matWaterStill = null, matWaterFlow = null; // animasyonlu su: ayrı şerit dokular (offset ile)
let effects = null;
let sky = null;
let mobMgr = null;
let xpMgr = null;
let furnaceXpAcc = 0;
const mpSessionEdits = new Map(); // "x,y,z" -> id (Host oturum blok değişiklikleri -> yeni katılana sync)
let fpHand = null;
const statusEffects = new StatusEffectManager();
const DAY_LENGTH_S = 1200; // tam gün 20 dk (MC gibi), /time ile atlanabilir

// ---- UI durum makinesi: menu (ilk) / pause / overlay / death ----
let hasStarted = false;   // ilk kilit alındı mı
let wantMain = true;      // ana menü mü isteniyor (pause değil)
let worldReady = false;
let justEntered = false;  // dünya yeni açıldı: async tryLock reddedilse bile menüye geri atmasın

// ============ OYUNCU ============
const player = {
  pos: new THREE.Vector3(8.5, 80, 8.5),
  vel: new THREE.Vector3(),
  yaw: Math.PI * 0.25, pitch: -0.1,
  onGround: false, flying: false,
  health: 20, dead: false, fallStart: 80,
  deathAnimT: 0, // MC 1.21.1 ölüm devrilme animasyonu ilerlemesi (0..1, ~0.9 sn)
  oxygen: 300, drownTimer: 0,
  sneaking: false,
  sprinting: false,
  // MC 1.21.1 açlık (başlangıç doygunluğu 5) + Kalkan & Yay durumu (v28.0)
  hunger: 20, saturation: 5, exhaustion: 0,
  eating: null, // { id, elapsed, dur, slotIdx, offhand }
  blocking: false,
  shieldDisableT: 0,
  bowCharging: false,
  bowCharge: 0,
  bowSlotIdx: -1,
  bowFromOffhand: false,
};
let currentEye = EYE;
let lastWTime = 0;
const DOUBLE_TAP_MS = 300;
let targetSpeed = 0;   // yumuşak geçiş için hedef hız
let currentSpeed = 0;  // mevcut hız (yumuşak)
let targetFlying = false; // yaratıcı uçma hedef durumu
let isFlyingSmooth = false; // uçma geçiş aktif mi
let currentFov = 70;    // mevcut FOV (yumuşak geçiş)
let targetFov = 70;     // hedef FOV
const FOV_SPRINT_BOOST = 12; // sprintte FOV artışı (vanilla MC ~%15 kick)
const FOV_FLY_BOOST = 7;    // uçarken FOV artışı
let flyBobPhase = 0;        // uçma süzülme animasyon fazı
let flyTransitionY = 0;     // uçmaya kalkarken yumuşak yükseliş animasyonu
let timeOfDay = 1000; // 0-23999, yeni dünya her zaman sabah (1000) başlar
let timeSlew = 0;     // host zaman senkronundan gelen geçici hız düzeltmesi (tick/sn)
const WATER_FOG = new THREE.Color(0x144a8f); // su altı fog rengi
let headUnderwater = false;
const keys = {};
let locked = false;
let inventory = null;
let chat = null;
let craftInv = null;   // envanter içi 2x2
let craftTable = null; // masa 3x3
let invRecipeBook = null;
let tableRecipeBook = null;
let mpMgr = null;
let arrowMgr = null;
let mpApplyingRemote = false;
let playerHurtFlashT = 0;
// MC 1.21.1 Hurt Camera: 10 tick (0.5 sn) hurtTime, sin(p²·π) eğrisi, maks ~12.6° roll; yön hasar kaynağından
let hurtTimeT = 0;
let hurtTiltSign = 1;
const HURT_TILT_MAX = 0.22; // ~12.6°
function hurtCamTilt() {
  if (hurtTimeT <= 0) return 0;
  const p = Math.min(1, hurtTimeT / 0.5);
  return Math.sin(p * p * Math.PI) * HURT_TILT_MAX * hurtTiltSign;
}
// MC ölüm devrilmesi: 0..1 ilerlemeyi yumuşakça 90°'ye taşıyan ease-out (yerel + uzak oyuncu ortak)
function deathEase01(t) {
  const c = Math.max(0, Math.min(1, t || 0));
  return 1 - Math.pow(1 - c, 3);
}
let furnaceMgr = new FurnaceManager();
let furnaceUI = null;
let chestUI = null; // sandik paneli (uiBuilt blogunda kurulur)
const doorMgr = new DoorManager();
const chestMgr = new ChestManager();
const fallSim = new FallSim();
const fluidSim = new FluidSim(); // MC 1.21.1 sıvı motoru (su + lav, kaynak/akan seviyeli)
const tntSim = new TNTSim();
const farmingMgr = new FarmingManager();
const BUCKET_BLOCK_ID = 99; // kova bloğu (boş kova yere yerleştirilebilir, MC)
const flashLights = []; // patlama flaş ışıkları (kısa ömürlü, fade-out)

// ===== MC 1.21.1 OTOMATİK YAPRAK ÇÜRÜMESİ (BFS Mesafe <= 6 + Persistent Oyuncu Yaprakları) =====
const LOG_IDS = new Set([5, 65, 68, 178]);    // Meşe, Huş, Ladin, Koyu Meşe Kütükleri
const LEAF_IDS = new Set([6, 67, 70]);        // Meşe, Huş, Ladin Yaprakları
const persistentLeaves = new Set();           // Oyuncunun kendi koyduğu yapraklar ("x,y,z") -> asla çürümez!
const decayingLeaves = new Map();             // "x,y,z" -> çürüme zaman damgası (ms)
const LEAF_DECAY_MAX_DIST = 6;                // MC 1.21.1: kütüğe bağlılık BFS mesafesi (<= 6 blok)
let lastLeafDecayCheck = 0;

// Sınırlı 3D BFS: bir yapraktan komşu yapraklar üzerinden <= 6 blok içinde herhangi bir kütük (Log) var mı?
function hasNearbyLog(sx, sy, sz, maxDist = LEAF_DECAY_MAX_DIST) {
  if (!chunkManager) return true;
  const visited = new Set([tkey(sx, sy, sz)]);
  const q = [[sx, sy, sz, 0]];
  let head = 0;
  const DIRS6 = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
  while (head < q.length && visited.size < 256) {
    const [x, y, z, d] = q[head++];
    for (let i = 0; i < 6; i++) {
      const nx = x + DIRS6[i][0], ny = y + DIRS6[i][1], nz = z + DIRS6[i][2];
      const bid = chunkManager.getBlock(nx, ny, nz);
      if (LOG_IDS.has(bid)) return true; // Doğal odun bağlantısı bulundu -> çürümez!
      if (d + 1 < maxDist && LEAF_IDS.has(bid)) {
        const nk = tkey(nx, ny, nz);
        if (!visited.has(nk)) {
          visited.add(nk);
          q.push([nx, ny, nz, d + 1]);
        }
      }
    }
  }
  return false;
}

// Odun veya yaprak kırıldığında çevredeki doğal yaprakları hafif rastgele gecikmelerle çürüme kuyruğuna ekle
function scheduleLeafDecayAround(cx, cy, cz, radius = 5) {
  if (!chunkManager) return;
  if (mpMgr?.active && !mpMgr.isHost) return; // Çok oyunculuda sadece Host simüle eder ve tüm oyunculara yayınlar
  const now = Date.now();
  for (let dx = -radius; dx <= radius; dx++) {
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dz = -radius; dz <= radius; dz++) {
        if (Math.abs(dx) + Math.abs(dy) + Math.abs(dz) > radius + 2) continue;
        const bx = cx + dx, by = cy + dy, bz = cz + dz;
        const bid = chunkManager.getBlock(bx, by, bz);
        if (!LEAF_IDS.has(bid)) continue;
        const k = tkey(bx, by, bz);
        if (persistentLeaves.has(k) || decayingLeaves.has(k)) continue;
        // Doğal, yavaş rastgele gecikme (1.0 - 5.5 sn) — yapraklar tek tek organik çürür!
        decayingLeaves.set(k, now + 1000 + Math.random() * 4500);
      }
    }
  }
}

// Meşale ışık takibi: koyulan/kırılan meşaleler + sarı ışık havuzu
const torchMap = new Map(); // "x,y,z" -> facing (0 yerde, 1..4 duvarda)
const stairMap = new Map(); // "x,y,z" -> face (0:+z 1:-z 2:+x 3:-x)
const bedMap = new Map();   // "x,y,z" -> face (0:+z 1:-z 2:+x 3:-x)
const ladderMap = new Map(); // "x,y,z" -> face (0:+z wall, 1:-z wall, 2:+x wall, 3:-x wall)
const gateMap = new Map();   // "x,y,z" -> { face, open }
const playerInsideGates = new Set(); // Kendi üstüne kapatılan çit kapılarından fırlatılmayı önler (inside-overlap istisnası)
let signMgr = null;
const dirBlockMap = new Map(); // "x,y,z" -> face (oyulmuş bal kabağı / balkabağı feneri)
let IS_HARDCORE = false;
let IS_SPECTATOR = false;
let DIFFICULTY = 'normal'; // 'peaceful' | 'easy' | 'normal' | 'hard'
const cmdBlockMap = new Map(); // "x,y,z" -> { cmd, mode: 'impulse'|'repeat', acc, lastOut }
let activeCmdKey = null;
let bedSpawnPos = null;     // uyunan yatağın respawn koordinatı
let sleepState = null;      // { remaining: 10, bedX, bedY, bedZ } | null
const lavaSet = new Set();  // "x,y,z" lav blokları (meşale gibi statik ışık kaynağı; dünya gen + kova + sim)
const lightBlockMap = new Map(); // "x,y,z" -> id ışık yayan bloklar (176 Işıktaşı, 181 Deniz Feneri, 214 Balkabağı Feneri, 215 Fener, 229 Ağlayan Obsidyen)
const isLightBlock = (id) => id === 176 || id === 181 || id === 214 || id === 215 || id === 229;
const TORCH_DIR = [[0, -1, 0], [0, 0, 1], [0, 0, -1], [1, 0, 0], [-1, 0, 0]]; // mesaleden destega yon
const torchLights = [];
let torchScanT = 0;
let furnTickAcc = 0;
let furnDirty = false;
const tkey = (x, y, z) => x + ',' + y + ',' + z;
function trackTorch(x, y, z, id, facing = 0) {
  const k = tkey(x, y, z);
  if (id === 21) torchMap.set(k, facing);
  else torchMap.delete(k);
  if (isLightBlock(id)) lightBlockMap.set(k, id);
  else lightBlockMap.delete(k);
}
function trackLava(x, y, z, id) {
  const k = tkey(x, y, z);
  // Kaynak lav (87) ve akan lav (95-97) ışık yayar (MC: seviye 15)
  if (fluidTypeOf(id) === FLUID_LAVA) lavaSet.add(k);
  else lavaSet.delete(k);
}
function torchFacingAt(x, y, z) { const f = torchMap.get(tkey(x, y, z)); return f == null ? 0 : f; }
// Destek kırılınca düşen bloklar (merdiven 197, duvar meşalesi 21, duvar tabelası 109):
// kırılan hücrenin komşularında, desteği tam bu hücre olanları kır + hayatta kalmada düşür.
// setBlock wrapper'ı sayesinde kayıt + MP senkronu otomatik gelir; patlama batch'inde de çalışır.
let _poppingSupports = false;
const LADDER_SUPPORT_DIR = [[0, 0, 1], [0, 0, -1], [1, 0, 0], [-1, 0, 0]]; // face -> destek hücresi ofseti
const SIGN_WALL_SUPPORT_DIR = [[0, 0, -1], [0, 0, 1], [-1, 0, 0], [1, 0, 0]]; // rot -> destek hücresi ofseti
const SIGN_WOOD_ITEM = { oak: 327, birch: 328, spruce: 329, dark_oak: 330 };
function popUnsupportedSupports(bx, by, bz) {
  if (_poppingSupports || !chunkManager) return 0;
  _poppingSupports = true;
  let n = 0;
  try {
    n += popUnsupportedTorches(bx, by, bz);
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = bx + dx, z = bz + dz;
      const nid = chunkManager.getBlock(x, by, z);
      if (nid === 197) {
        const f = ladderMap.get(tkey(x, by, z)) || 0;
        const d = LADDER_SUPPORT_DIR[f & 3];
        if (x + d[0] === bx && z + d[2] === bz) {
          chunkManager.setBlock(x, by, z, 0);
          ladderMap.delete(tkey(x, by, z));
          if (GAMEMODE === 'survival') effects?.spawnDrop(197, x, by, z);
          n++;
        }
      } else if (nid === 109 && signMgr) {
        const entry = signMgr.getSign(x, by, z);
        if (entry && entry.wall) {
          const d = SIGN_WALL_SUPPORT_DIR[(entry.rot | 0) & 3];
          if (x + d[0] === bx && z + d[2] === bz) {
            chunkManager.setBlock(x, by, z, 0);
            signMgr.removeSign(x, by, z);
            if (GAMEMODE === 'survival') effects?.spawnDrop(SIGN_WOOD_ITEM[entry.wood] || 327, x, by, z, null, 'item');
            n++;
          }
        }
      }
    }
  } catch {} finally {
    _poppingSupports = false;
  }
  return n;
}
// Destegi kirilan mesaleleri dusur (yer + duvar, MC). Donus: dusurulen sayisi.
function popUnsupportedTorches(bx, by, bz) {
  let n = 0;
  const offs = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
  for (const [dx, dy, dz] of offs) {
    const x = bx + dx, y = by + dy, z = bz + dz;
    if (chunkManager.getBlock(x, y, z) !== 21) continue;
    const f = torchFacingAt(x, y, z);
    const d = TORCH_DIR[f] || TORCH_DIR[0];
    if (x + d[0] === bx && y + d[1] === by && z + d[2] === bz) {
      chunkManager.setBlock(x, y, z, 0);
      trackTorch(x, y, z, 0);
      if (GAMEMODE === 'survival') effects?.spawnDrop(21, x, y, z);
      n++;
    }
  }
  return n;
}
function updateTorchLights() {
  // oyuncuya en yakın max 5 ışık kaynağına (meşale + fener + deniz feneri + lav + ateş) renkli ışık ata
  const px = player.pos.x, py = player.pos.y + 1, pz = player.pos.z;
  const near = []; // [d2, x, y, z, intensity, colorHex]
  for (const k of torchMap.keys()) {
    if (near.length > 400 && torchMap.size > 2000) break; // güvenlik
    const [x, y, z] = k.split(',').map(Number);
    const d2 = (x + 0.5 - px) ** 2 + (y + 0.5 - py) ** 2 + (z + 0.5 - pz) ** 2;
    if (d2 < 30 * 30) near.push([d2, x, y, z, 24, 0xffb648]); // meşale: seviye 14
  }
  let lavaChecked = 0;
  for (const k of lavaSet) {
    if (++lavaChecked > 4000) break; // güvenlik tavanı (eski kayıtlar)
    const [x, y, z] = k.split(',').map(Number);
    const d2 = (x + 0.5 - px) ** 2 + (y + 0.5 - py) ** 2 + (z + 0.5 - pz) ** 2;
    if (d2 < 30 * 30) near.push([d2, x, y, z, 36, 0xff6a1f]); // lav: seviye 15 sıcak kırmızı-turuncu
  }
  for (const [k, bid] of lightBlockMap.entries()) {
    const [x, y, z] = k.split(',').map(Number);
    const d2 = (x + 0.5 - px) ** 2 + (y + 0.5 - py) ** 2 + (z + 0.5 - pz) ** 2;
    if (d2 >= 32 * 32) continue;
    if (bid === 181) near.push([d2, x, y, z, 44, 0x5ee4ff]);      // Deniz Feneri: soğuk mavi / camgöbeği ışık (seviye 15)
    else if (bid === 215) near.push([d2, x, y, z, 42, 0xffb44c]); // Fener: sıcak sarı/turuncu ışık (seviye 15)
    else if (bid === 214) near.push([d2, x, y, z, 42, 0xffa838]); // Balkabağı Feneri: sıcak turuncu (seviye 15)
    else if (bid === 229) near.push([d2, x, y, z, 22, 0xa855f7]); // Ağlayan Obsidyen: mor parıltı (seviye 10)
    else near.push([d2, x, y, z, 42, 0xffd27a]);                  // Işıktaşı: sıcak altın ışık (seviye 15)
  }
  if (effects) {
    for (const f of effects.fires) {
      const d2 = (f.x + 0.5 - px) ** 2 + (f.y + 0.5 - py) ** 2 + (f.z + 0.5 - pz) ** 2;
      if (d2 < 30 * 30) near.push([d2, f.x, f.y, f.z, 33, 0xff9d3c]); // ateş: seviye 15
    }
  }
  near.sort((a, b) => a[0] - b[0]);
  for (let i = 0; i < torchLights.length; i++) {
    const L = torchLights[i];
    if (i < near.length) {
      L.position.set(near[i][1] + 0.5, near[i][2] + 0.7, near[i][3] + 0.5);
      L.color.setHex(near[i][5]);
      L.intensity = near[i][4];
    } else L.intensity = 0;
  }
}

let customWorldSpawn = null;
function spawnPos() {
  if (customWorldSpawn) return new THREE.Vector3(customWorldSpawn.x, customWorldSpawn.y, customWorldSpawn.z);
  // Düz (Classic Flat) dünyada: Y=-60'ta doğ (bedrock -64, toprak -63..-62, çim -61)
  if (WORLD_TYPE === 'flat') return new THREE.Vector3(8.5, MIN_Y + 4, 8.5);
  // Suda doğma yok: önce (8,8), yoksa spiral kara ara (deterministik, seed'e bağlı).
  const h0 = heightAt(8, 8, SEED_STR);
  if (h0 > SEA_LEVEL && h0 < 120) return new THREE.Vector3(8.5, h0 + 2, 8.5);
  for (let r = 16; r <= 256; r += 16) {
    for (let a = 0; a < 12; a++) {
      const x = 8 + Math.round(Math.cos((a / 12) * Math.PI * 2) * r);
      const z = 8 + Math.round(Math.sin((a / 12) * Math.PI * 2) * r);
      const h = heightAt(x, z, SEED_STR);
      if (h > SEA_LEVEL && h < 110) return new THREE.Vector3(x + 0.5, h + 2, z + 0.5);
    }
  }
  // Kara bulunamazsa (ağır okyanus seed'i): en yüksek halka noktasına düş
  let best = { h: h0, x: 8, z: 8 };
  for (let r = 16; r <= 256; r += 16) {
    for (let a = 0; a < 12; a++) {
      const x = 8 + Math.round(Math.cos((a / 12) * Math.PI * 2) * r);
      const z = 8 + Math.round(Math.sin((a / 12) * Math.PI * 2) * r);
      const h = heightAt(x, z, SEED_STR);
      if (h > best.h) best = { h, x, z };
    }
  }
  return new THREE.Vector3(best.x + 0.5, best.h + 2, best.z + 0.5);
}

function findSafeYAt(wx, wz) {
  if (!chunkManager) return null;
  const bx = Math.floor(wx), bz = Math.floor(wz);
  const startY = WORLD_TYPE === 'flat' ? MIN_Y + 12 : Math.min(MAX_Y - 2, Math.max(SEA_LEVEL + 60, heightAt(bx, bz, SEED_STR) + 32));
  for (let y = startY; y >= MIN_Y + 1; y--) {
    const id = getBlock(bx, y, bz);
    if (!id) continue;
    // Sıvı (su/lav) veya ateş üstünde doğma!
    if (isFluid(id) || id === 86) return null;
    const b = BLOCKS[id];
    if (!b || b.saydam && !b.slab && !b.stair) continue;
    const a1 = getBlock(bx, y + 1, bz);
    const a2 = getBlock(bx, y + 2, bz);
    const clear1 = !a1 || (!isFluid(a1) && a1 !== 86 && (a1 === 21 || a1 === 197));
    const clear2 = !a2 || (!isFluid(a2) && a2 !== 86 && (a2 === 21 || a2 === 197));
    if (clear1 && clear2) return y + 1.02;
  }
  return null;
}

function ensureSafeSpawn(pos) {
  if (!chunkManager || !pos) return pos;
  const directY = findSafeYAt(pos.x, pos.z);
  if (directY !== null) {
    pos.y = directY;
    return pos;
  }
  // Mevcut sütun sıvı/tıkalıysa yüklü spawn çevresinde en yakın güvenli katı yüzeyi bul
  const bx0 = Math.floor(pos.x), bz0 = Math.floor(pos.z);
  for (let r = 1; r <= 14; r++) {
    for (let dx = -r; dx <= r; dx++) {
      for (let dz = -r; dz <= r; dz++) {
        if (Math.abs(dx) !== r && Math.abs(dz) !== r) continue;
        const sy = findSafeYAt(bx0 + dx, bz0 + dz);
        if (sy !== null) {
          pos.set(bx0 + dx + 0.5, sy, bz0 + dz + 0.5);
          return pos;
        }
      }
    }
  }
  // Son emniyet: blok içinde kalmamak için yukarı çıkar
  while (collides(pos.x, pos.y, pos.z) && pos.y < MAX_Y - 2) pos.y += 1;
  return pos;
}

function getBlock(x, y, z) { return chunkManager ? chunkManager.getBlock(x, y, z) : 0; }
function isDoorBlock(id) { return !!BLOCKS[id]?.door; }
// Sıvılar (su, lav, akan su/lav) hiçbir zaman katı değildir -> oyuncu içine girer (MC)
function isFluid(id) { return !!BLOCKS[id]?.sivi; }
function isFloorSolid(x, y, z) {
  const id = getBlock(Math.floor(x), Math.floor(y), Math.floor(z));
  if (!id || isFluid(id)) return false;
  if (id === 21 || isDoorBlock(id) || id === 86 || id === 197 || BLOCKS[id]?.bars || BLOCKS[id]?.passable) return false;
  return true;
}
function blockTopHeight(bx, by, bz, wx, wz) {
  const id = getBlock(bx, by, bz);
  if (!id || isFluid(id) || id === 21 || id === 86 || id === 197) return 0;
  const b = BLOCKS[id];
  if (!b) return 1;
  if (b.carpet) return 1 / 16;
  if (b.fence) {
    // MC 1.21.1 Çit-Halı Mekaniği: çitin üstünde halı varsa oyuncu zıplayıp üstünden geçebilir (1.0), yoksa 1.5 blok engel!
    const above = getBlock(bx, by + 1, bz);
    if (above && BLOCKS[above]?.carpet) return 1.0;
    return 1.5;
  }
  if (b.gate) {
    const gk = tkey(bx, by, bz);
    if (playerInsideGates.has(gk)) return 0;
    const st = gateMap.get(gk);
    return (st && st.open) ? 0 : 1.5;
  }
  if (b.sign || b.passable) return 0;
  if (b.farmland) return 15 / 16;
  if (b.slab) return 0.5;
  if (b.bed) return 9 / 16;
  if (b.stair) {
    const f = stairMap.get(tkey(bx, by, bz)) || 0;
    const lx = wx - bx, lz = wz - bz;
    // Üst arka basamaktaysa 1.0, ön alt basamaktaysa 0.5
    if (f === 0) return lz < 0.5 ? 1.0 : 0.5;
    if (f === 1) return lz >= 0.5 ? 1.0 : 0.5;
    if (f === 2) return lx < 0.5 ? 1.0 : 0.5;
    return lx >= 0.5 ? 1.0 : 0.5;
  }
  return 1;
}
// Kapı kanadı çarpışması (mesher addDoor ile birebir): kapalı = merkez 3/16 şerit;
// açık = menteşe çizgisinden -normal yönünde 1.0 uzanan, 3/16 kalınlığında dikdörtgen.
// Açık kanadın yarısı komşu hücrede olduğundan kendi hücresi + 4 komşu hücre test edilir.
const DOOR_NORMALS_XZ = [[0, 1], [0, -1], [1, 0], [-1, 0]]; // face: 0:+z 1:-z 2:+x 3:-x ([x,z])
function doorCollisionAt(x, y, z, bx, by, bz) {
  const hh = 3 / 32; // yarı kalınlık (toplam 3/16)
  const cand = [[bx, bz], [bx + 1, bz], [bx - 1, bz], [bx, bz + 1], [bx, bz - 1]];
  for (const [cx, cz] of cand) {
    for (let baseY = by; baseY >= by - 1; baseY--) {
      const db = BLOCKS[getBlock(cx, baseY, cz)];
      if (!db?.door || db.doorTop) continue; // alt yarı (tüm ahşap türleri)
      if (y < baseY || y >= baseY + 2) continue;
      const st = doorMgr.peek(cx, baseY, cz);
      const face = (st ? (st.face | 0) : 0) & 3;
      const n = DOOR_NORMALS_XZ[face];
      const tx = -n[1], tz = n[0];
      const rx = (x - cx) - 0.5, rz = (z - cz) - 0.5;
      const nc = rx * n[0] + rz * n[1];
      const tc = rx * tx + rz * tz;
      if (!st || !st.open) {
        if (Math.abs(nc) <= hh && Math.abs(tc) <= 0.5) return true;
      } else {
        const hs = st.hinge < 0 ? -1 : 1;
        const ht = (0.5 - hh) * hs; // menteşe çizgisinin teğet koordinatı
        if (Math.abs(tc - ht) <= hh && nc >= -1 && nc <= 0) return true;
      }
      break; // bu sütunda alt yarı bulunduysa ikinci baseY'ye gerek yok
    }
  }
  return false;
}
function solidAt(x, y, z) {
  const bx = Math.floor(x), by = Math.floor(y), bz = Math.floor(z);
  // ÖNCE alt blok 1.5 yüksekliğinde çit / kapalı çit kapısı mı kontrol et!
  // (Üstteki hücre hava olsa bile y - (by - 1) < 1.5 ise engel oluşturur; üstünde halı varsa blockTopHeight 1.0 döner.)
  const belowId = getBlock(bx, by - 1, bz);
  if (belowId && (BLOCKS[belowId]?.fence || BLOCKS[belowId]?.gate)) {
    const bh = blockTopHeight(bx, by - 1, bz, x, z);
    if (bh > 1.0 && (y - (by - 1)) < bh) return true;
  }
  // Kapı kanadı (açıkken komşu hücreye taşar) her şeyden önce test edilir.
  try { if (doorCollisionAt(x, y, z, bx, by, bz)) return true; } catch { return true; }
  const id = getBlock(bx, by, bz);
  if (!id) return false;
  if (isFluid(id)) return false; // su/lav: içinden geçilir
  if (id === 21 || isDoorBlock(id) || id === 86 || id === 197 || BLOCKS[id]?.bars || BLOCKS[id]?.sign || BLOCKS[id]?.passable) return false; // meşale, tüm kapılar, ateş, merdiven, tabela, ot/fidan/ekin katı değil
  const h = blockTopHeight(bx, by, bz, x, z);
  if (h <= 0) return false;
  if ((y - by) < h) return true;
  return false;
}
function inWater(px, py, pz) { return fluidTypeOf(getBlock(Math.floor(px), Math.floor(py + 0.4), Math.floor(pz))) === FLUID_WATER; }
// Lav içinde mi? (kaynak 87 veya akan lav 95-97)
function inLava(px, py, pz) { return fluidTypeOf(getBlock(Math.floor(px), Math.floor(py + 0.4), Math.floor(pz))) === FLUID_LAVA; }
function onLadder(px, py, pz) {
  const bx = Math.floor(px), bz = Math.floor(pz);
  const b0 = getBlock(bx, Math.floor(py + 0.1), bz);
  const b1 = getBlock(bx, Math.floor(py + 1.0), bz);
  return b0 === 197 || b1 === 197;
}
function getReach() {
  return GAMEMODE === 'creative' ? REACH_CREATIVE : REACH_SURVIVAL;
}
function currentPlayerHeight() {
  if (player.swimming) return PH_SWIM;
  if (player.sneaking && !player.flying) return PH_SNEAK;
  return PH;
}
// Kapı kanadının kesin dünya AABB kutusu (mesherCore.js addDoor ile birebir, sıfır nokta-örnekleme boşluğu!).
// Açık kanat 0.1875 kalınlığında olduğundan oyuncu AABB'siyle sürekli (continuous) AABB-AABB kesişimi yapılır;
// böylece ne olursa olsun oyuncu açık veya kapalı kapı kanadının ortasından/içinden geçemez!
function doorCollidesBox(px, py, pz, hw, h) {
  const hh = 3 / 32; // yarı kalınlık (toplam 3/16 = 0.1875)
  const pMinX = px - hw, pMaxX = px + hw;
  const pMinZ = pz - hw, pMaxZ = pz + hw;
  const pMinY = py + 0.005, pMaxY = py + h - 0.02;
  const x0 = Math.floor(pMinX) - 1, x1 = Math.floor(pMaxX) + 1;
  const z0 = Math.floor(pMinZ) - 1, z1 = Math.floor(pMaxZ) + 1;
  const y0 = Math.floor(pMinY) - 1, y1 = Math.floor(pMaxY);
  for (let cx = x0; cx <= x1; cx++) {
    for (let cz = z0; cz <= z1; cz++) {
      for (let baseY = y0; baseY <= y1; baseY++) {
        const db = BLOCKS[getBlock(cx, baseY, cz)];
        if (!db?.door || db.doorTop) continue;
        if (pMaxY <= baseY || pMinY >= baseY + 2) continue;
        const st = doorMgr.peek(cx, baseY, cz);
        const face = (st ? (st.face | 0) : 0) & 3;
        const n = DOOR_NORMALS_XZ[face];
        const tx = -n[1], tz = n[0];
        let nMin, nMax, tMin, tMax;
        if (!st || !st.open) {
          nMin = -hh; nMax = hh;
          tMin = -0.5; tMax = 0.5;
        } else {
          const hs = st.hinge < 0 ? -1 : 1;
          const ht = (0.5 - hh) * hs;
          tMin = ht - hh; tMax = ht + hh;
          nMin = -1.0; nMax = 0.0;
        }
        let dMinX, dMaxX, dMinZ, dMaxZ;
        if (n[0] !== 0) {
          const ax = cx + 0.5 + n[0] * nMin, bx2 = cx + 0.5 + n[0] * nMax;
          const az = cz + 0.5 + tz * tMin, bz2 = cz + 0.5 + tz * tMax;
          dMinX = Math.min(ax, bx2); dMaxX = Math.max(ax, bx2);
          dMinZ = Math.min(az, bz2); dMaxZ = Math.max(az, bz2);
        } else {
          const az = cz + 0.5 + n[1] * nMin, bz2 = cz + 0.5 + n[1] * nMax;
          const ax = cx + 0.5 + tx * tMin, bx2 = cx + 0.5 + tx * tMax;
          dMinX = Math.min(ax, bx2); dMaxX = Math.max(ax, bx2);
          dMinZ = Math.min(az, bz2); dMaxZ = Math.max(az, bz2);
        }
        if (pMaxX > dMinX && pMinX < dMaxX && pMaxZ > dMinZ && pMinZ < dMaxZ) return true;
      }
    }
  }
  return false;
}
// Demir parmaklık (pane) AABB'leri: merkez 2/16 direk + komşu parmaklık/katı bloğa uzanan 2/16 kalınlıkta kollar (mesher ile aynı bağlanma kuralı).
function barsConnect(id) {
  if (!id) return false;
  const nb = BLOCKS[id];
  // Mesher (addIronBars) ile birebir: parmaklık + cam bloğu (9) + tam katı blok
  return !!(nb && !nb.sivi && (nb.bars || id === 9 || !nb.saydam));
}
function barsCollidesBox(px, py, pz, hw, h) {
  const pMinX = px - hw, pMaxX = px + hw, pMinZ = pz - hw, pMaxZ = pz + hw;
  const pMinY = py + 0.005, pMaxY = py + h - 0.02;
  for (let cx = Math.floor(pMinX); cx <= Math.floor(pMaxX); cx++) {
    for (let cz = Math.floor(pMinZ); cz <= Math.floor(pMaxZ); cz++) {
      for (let cy = Math.floor(pMinY); cy <= Math.floor(pMaxY); cy++) {
        if (!BLOCKS[getBlock(cx, cy, cz)]?.bars) continue;
        const L = (a, b, c, d) => pMaxX > cx + a / 16 && pMinX < cx + b / 16 && pMaxZ > cz + c / 16 && pMinZ < cz + d / 16;
        if (L(7, 9, 7, 9)) return true;
        if (barsConnect(getBlock(cx + 1, cy, cz)) && L(9, 16, 7, 9)) return true;
        if (barsConnect(getBlock(cx - 1, cy, cz)) && L(0, 7, 7, 9)) return true;
        if (barsConnect(getBlock(cx, cy, cz + 1)) && L(7, 9, 9, 16)) return true;
        if (barsConnect(getBlock(cx, cy, cz - 1)) && L(7, 9, 0, 7)) return true;
      }
    }
  }
  return false;
}
function thinCollidesBox(px, py, pz, hw, h) {
  return doorCollidesBox(px, py, pz, hw, h) || barsCollidesBox(px, py, pz, hw, h);
}
// İnce kanat/pane üst yüzeyleri (kapı baseY+2, parmaklık cy+1): yatayda kullanılan AABB ile BİREBİR aynı kutu.
// (oldY, newY] aralığında ayakların geçtiği en yüksek üst yüzeyi döndürür; -Infinity = yok.
// oldY'ye +0.25 tolerans: hızlı inişte hafif içeri girmiş ayak kanadın üstüne geri oturtulur (içinden geçme biter).
function thinLandingTop(px, pz, hw, oldY, newY) {
  const pMinX = px - hw, pMaxX = px + hw, pMinZ = pz - hw, pMaxZ = pz + hw;
  const yHi = oldY + 0.25;
  let best = -Infinity;
  const hh = 3 / 32;
  const x0 = Math.floor(pMinX) - 1, x1 = Math.floor(pMaxX) + 1;
  const z0 = Math.floor(pMinZ) - 1, z1 = Math.floor(pMaxZ) + 1;
  const y0 = Math.floor(newY) - 1, y1 = Math.floor(yHi);
  for (let cx = x0; cx <= x1; cx++) {
    for (let cz = z0; cz <= z1; cz++) {
      // Kapı kanadı üstü (baseY+2)
      for (let baseY = y0; baseY <= y1; baseY++) {
        const top = baseY + 2;
        if (top <= newY || top > yHi) continue;
        const db = BLOCKS[getBlock(cx, baseY, cz)];
        if (!db?.door || db.doorTop) continue;
        const st = doorMgr.peek(cx, baseY, cz);
        const face = (st ? (st.face | 0) : 0) & 3;
        const n = DOOR_NORMALS_XZ[face];
        const tx = -n[1], tz = n[0];
        let nMin, nMax, tMin, tMax;
        if (!st || !st.open) { nMin = -hh; nMax = hh; tMin = -0.5; tMax = 0.5; }
        else {
          const hs = st.hinge < 0 ? -1 : 1;
          const ht = (0.5 - hh) * hs;
          tMin = ht - hh; tMax = ht + hh; nMin = -1.0; nMax = 0.0;
        }
        let dMinX, dMaxX, dMinZ, dMaxZ;
        if (n[0] !== 0) {
          const ax = cx + 0.5 + n[0] * nMin, bx2 = cx + 0.5 + n[0] * nMax;
          const az = cz + 0.5 + tz * tMin, bz2 = cz + 0.5 + tz * tMax;
          dMinX = Math.min(ax, bx2); dMaxX = Math.max(ax, bx2);
          dMinZ = Math.min(az, bz2); dMaxZ = Math.max(az, bz2);
        } else {
          const az = cz + 0.5 + n[1] * nMin, bz2 = cz + 0.5 + n[1] * nMax;
          const ax = cx + 0.5 + tx * tMin, bx2 = cx + 0.5 + tx * tMax;
          dMinX = Math.min(ax, bx2); dMaxX = Math.max(ax, bx2);
          dMinZ = Math.min(az, bz2); dMaxZ = Math.max(az, bz2);
        }
        if (pMaxX > dMinX && pMinX < dMaxX && pMaxZ > dMinZ && pMinZ < dMaxZ && top > best) best = top;
      }
      // Parmaklık üstü (cy+1): merkez direk + bağlı kollar (barsCollidesBox ile aynı)
      for (let cy = y0; cy <= y1; cy++) {
        const top = cy + 1;
        if (top <= newY || top > yHi) continue;
        if (!BLOCKS[getBlock(cx, cy, cz)]?.bars) continue;
        const L = (a, b, c, d) => pMaxX > cx + a / 16 && pMinX < cx + b / 16 && pMaxZ > cz + c / 16 && pMinZ < cz + d / 16;
        if (L(7, 9, 7, 9)
          || (barsConnect(getBlock(cx + 1, cy, cz)) && L(9, 16, 7, 9))
          || (barsConnect(getBlock(cx - 1, cy, cz)) && L(0, 7, 7, 9))
          || (barsConnect(getBlock(cx, cy, cz + 1)) && L(7, 9, 9, 16))
          || (barsConnect(getBlock(cx, cy, cz - 1)) && L(7, 9, 0, 7))) {
          if (top > best) best = top;
        }
      }
    }
  }
  return best;
}
function collides(px, py, pz, customH = null) {
  const h = customH ?? currentPlayerHeight();
  // Önce tüm kapı kanatlarıyla kesin AABB-AABB çarpışma kontrolü (açık kapı kanadından asla geçilemez!)
  try { if (thinCollidesBox(px, py, pz, PW, h)) return true; } catch {}
  const samples = h <= 0.7
    ? [0.005, h * 0.5, h - 0.03]
    : (h <= 1.55 ? [0.005, 0.45, 0.95, h - 0.03] : [0.005, 0.45, 0.95, 1.40, h - 0.03]);
  // 3x3 ayak izi (köşeler + orta kenar + merkez)
  for (const dx of [-PW, 0, PW]) for (const dz of [-PW, 0, PW]) for (const dy of samples) {
    if (solidAt(px + dx, py + dy, pz + dz)) return true;
  }
  return false;
}

function hasGround(px, py, pz) {
  for (const cx of [-PW, PW]) {
    for (const cz of [-PW, PW]) {
      if (isFloorSolid(px + cx, py - 0.1, pz + cz)) return true;
    }
  }
  // Kapı kanadı / parmaklık üstünde eğilerek dururken kenardan düşmemek için (MC sneak kenar koruması)
  return thinLandingTop(px, pz, PW, py + 0.001, py - 0.001) > -Infinity;
}

function movePlayer(dt, allowInput = true) {
  // border clamp
  if (border) {
    if (border.clamp(player.pos)) { /* duvara vurdu */ }
  }
  // Hedef hızı belirle (yumuşak geçiş için)
  const baseF = getBaseFov();
  const sprintKick = FOV_SPRINT_BOOST; // MC 1.21.1: koşu FOV artışı tüm kamera modlarında aynı
  if (player.flying) {
    targetSpeed = 12;
    targetFov = baseF + FOV_FLY_BOOST;
  } else if (player.sprinting && !player.sneaking && !player.blocking && !player.bowCharging) {
    targetSpeed = 5.612;
    targetFov = baseF + sprintKick;
  } else if (player.sneaking) {
    targetSpeed = 3.15;
    targetFov = baseF;
  } else {
    targetSpeed = 4.5;
    targetFov = baseF;
  }
  if (player.blocking || player.bowCharging) {
    targetSpeed *= 0.35;
    player.sprinting = false;
  }
  if (player.bowCharging) {
    targetFov = Math.max(35, baseF - Math.min(1, player.bowCharge) * 8);
  }
  // Yumuşak geçiş: mevcut hızı hedef hızla eşitle (MC anlık değil, yumuşak ivme)
  const speedLerp = Math.min(1, dt * 12);
  currentSpeed += (targetSpeed - currentSpeed) * speedLerp;
  // Su ve lav içinde yatay hareket sürtünmesi + Gerçek MC 1.21.1 Yatay Yüzme (Ctrl+W / çift W -> 0.6 hitbox!)
  const inWaterNow = inWater(player.pos.x, player.pos.y, player.pos.z);
  const inLavaNow = inLava(player.pos.x, player.pos.y, player.pos.z);
  player.inWater = inWaterNow;
  player.inLava = inLavaNow;
  const f = allowInput ? ((keys[getBind('forward')] ? 1 : 0) - (keys[getBind('back')] ? 1 : 0)) : 0;
  const s = allowInput ? ((keys[getBind('right')] ? 1 : 0) - (keys[getBind('left')] ? 1 : 0)) : 0;

  if (inWaterNow && !player.flying) {
    if (player.sprinting && f > 0) {
      player.swimming = true;
    } else if (player.swimming && (f <= 0 || !player.sprinting)) {
      // Üstünde 1 blokluk alçak tavan yoksa dik duruşa çık; tavan varsa 0.6 blokluk yüzmede kal
      if (!collides(player.pos.x, player.pos.y, player.pos.z, PH)) player.swimming = false;
    }
  } else if (player.swimming) {
    if (!collides(player.pos.x, player.pos.y, player.pos.z, PH)) player.swimming = false;
  }

  // MC 1.21.1 Zorunlu Eğilme (Forced Crouch): Shift bırakılsa bile üstte 1.5 blokluk alçak tavan varsa
  // oyuncu başını çarpmadan eğili kalır; tavan açıldığı an otomatik doğrulur!
  if (!player.flying && !player.swimming) {
    const sneakKeyHeld = allowInput && !!(keys[getBind('sneak')] || keys['ShiftRight']);
    if (sneakKeyHeld) {
      player.sneaking = true;
      player.sprinting = false;
    } else if (player.sneaking) {
      if (!collides(player.pos.x, player.pos.y, player.pos.z, PH)) {
        player.sneaking = false;
      }
    }
  }

  const spdLv = statusEffects.levelOf('speed');
  const slwLv = statusEffects.levelOf('slowness');
  const effSpdMul = Math.max(0.2, 1 + spdLv * 0.2 - slwLv * 0.15);
  const fluidSpdMul = inLavaNow ? 0.45 : (player.swimming ? 1.02 : (inWaterNow ? 0.62 : 1));
  const eatSpdMul = player.eating ? 0.38 : 1;
  const speed = currentSpeed * fluidSpdMul * effSpdMul * eatSpdMul;
  const sin = Math.sin(player.yaw), cos = Math.cos(player.yaw);
  let dx = (-sin * f + cos * s), dz = (-cos * f - sin * s);
  const len = Math.hypot(dx, dz) || 1;
  dx = dx / len * speed * dt; dz = dz / len * speed * dt;

  // Sürünme (Shift): Oyuncu yerdeyken kenardan asla düşmez (MC)
  if (player.sneaking && player.onGround && !player.flying) {
    while (dx !== 0 && !hasGround(player.pos.x + dx, player.pos.y, player.pos.z)) {
      if (Math.abs(dx) < 0.005) { dx = 0; break; }
      dx *= 0.5;
    }
    while (dz !== 0 && !hasGround(player.pos.x, player.pos.y, player.pos.z + dz)) {
      if (Math.abs(dz) < 0.005) { dz = 0; break; }
      dz *= 0.5;
    }
  }

  // Otomatik Basamak Çıkma (MC 1.21.1 STEP_HEIGHT = 0.6): YALNIZCA yerdeyken (onGround) çalışır; havada/zıplarken ASLA devreye girmez!
  let hitHorizWall = false;
  const canStep = player.onGround && player.vel.y <= 0 && !player.flying;
  const tryStepAxis = (nx, nz) => {
    if (!collides(nx, player.pos.y, nz)) {
      player.pos.x = nx; player.pos.z = nz;
      return true;
    }
    if (canStep) {
      // 0.0625..0.60 arası en düşük engelsiz yüksekliği bul (halı 0.0625, slab 0.5, yatak 0.5625, merdiven 0.5->1.0)
      for (const sh of [0.08, 0.28, 0.52, 0.605]) {
        if (!collides(nx, player.pos.y + sh, nz)) {
          const oldY = player.pos.y;
          // Tam zemin üstüne oturt
          let exactY = player.pos.y + sh;
          const bx = Math.floor(nx), bz = Math.floor(nz), by = Math.floor(oldY + 0.05);
          const th = blockTopHeight(bx, by, bz, nx, nz);
          if (th > 0 && by + th >= oldY && by + th <= oldY + 0.605 && !collides(nx, by + th + 0.002, nz)) {
            exactY = by + th + 0.002;
          }
          player.pos.y = exactY;
          player.pos.x = nx;
          player.pos.z = nz;
          cameraStepOffset = Math.max(-0.65, cameraStepOffset - (exactY - oldY));
          return true;
        }
      }
    }
    return false;
  };
  if (dx !== 0 && !tryStepAxis(player.pos.x + dx, player.pos.z)) hitHorizWall = true;
  if (dz !== 0 && !tryStepAxis(player.pos.x, player.pos.z + dz)) hitHorizWall = true;

  const water = inWater(player.pos.x, player.pos.y, player.pos.z);
  const lava = inLava(player.pos.x, player.pos.y, player.pos.z);
  const feetFluid = fluidTypeOf(getBlock(Math.floor(player.pos.x), Math.floor(player.pos.y + 0.12), Math.floor(player.pos.z)));
  const touchingWater = water || feetFluid === FLUID_WATER;
  const touchingLava = lava || feetFluid === FLUID_LAVA;
  player.inWater = water;
  player.inLava = lava;
  if (player.onGround) player.coyoteT = 0.08;
  else player.coyoteT = Math.max(0, (player.coyoteT || 0) - dt);

  // ===== MC 1.21.1 SU VE LAVDAN KENAR BLOĞA ÇIKMA (SHORE / LEDGE EXIT) =====
  // Oyuncu su/lav yüzeyinde kenardaki katı bloğa doğru iterken (Space veya yüzme) temiz çıkış boost + adım uygular.
  // Halısız çit / kapalı çit kapısı (topHeight > 1.07) KESİNLİKLE engellenir!
  const tryFluidShoreExit = () => {
    if (!hitHorizWall || (!touchingWater && !touchingLava)) return false;
    if (!allowInput || (dx === 0 && dz === 0)) return false;
    const jumpHeld = !!keys[getBind('jump')];
    if (!jumpHeld && !player.swimming) return false;
    const hLen = Math.hypot(dx, dz) || 1;
    const ux = dx / hLen, uz = dz / hLen;
    // Hedef kıyı bloğunu ileri yönde 0.45 blok ötede ara
    const probeX = player.pos.x + ux * (PW + 0.22);
    const probeZ = player.pos.z + uz * (PW + 0.22);
    const tx = Math.floor(probeX), tz = Math.floor(probeZ);
    const baseY = Math.floor(player.pos.y + 0.25);
    // Kıyı bloğu ayak seviyesinde (baseY) veya bir üstte (baseY+1) olabilir
    for (const ty of [baseY, baseY + 1]) {
      const bid = getBlock(tx, ty, tz);
      if (!bid || isFluid(bid)) continue;
      const th = blockTopHeight(tx, ty, tz, probeX, probeZ);
      // 1.5 blokluk halısız çit / kapalı çit kapısını ASLA geçirme!
      if (th <= 0 || th > 1.07) continue;
      const shoreTop = ty + th;
      const gap = shoreTop - player.pos.y;
      if (gap < -0.05 || gap > 1.15) continue;
      // Hedef üst yüzeyde 2 blokluk açık alan (oyuncu sığıyor mu?) kontrolü
      const landX = player.pos.x + ux * 0.22;
      const landZ = player.pos.z + uz * 0.22;
      if (collides(landX, shoreTop + 0.01, landZ, PH)) continue;
      // 1) Yüzeye yakınsa (<= 0.55 blok kaldıysa) doğrudan kıyı bloğunun üstüne yumuşakça çıkar!
      if (gap <= 0.55) {
        const oldY = player.pos.y;
        player.pos.x = landX;
        player.pos.z = landZ;
        player.pos.y = shoreTop + 0.005;
        player.vel.y = 0;
        player.onGround = true;
        player.swimming = false;
        player.fallStart = player.pos.y;
        cameraStepOffset = Math.max(-0.6, cameraStepOffset - (player.pos.y - oldY));
        return true;
      }
      // 2) Henüz biraz aşağıdaysa MC 1.21.1 çıkış ivmesi ver (vel.y = 7.2) -> bir sonraki karede kıyıya çıkar!
      player.vel.y = Math.max(player.vel.y, 7.2);
      return false;
    }
    return false;
  };

  if (player.flying) {
    player.vel.y = 0;
    if (keys[getBind('jump')]) player.pos.y += 10 * dt;
    if (keys[getBind('sneak')]) player.pos.y -= 10 * dt;
    // uçarken çarpışma: yukarı/aşağı da kontrol (izleyici modunda da güvenli)
    if (!IS_SPECTATOR && collides(player.pos.x, player.pos.y, player.pos.z)) {
      if (keys[getBind('jump')]) player.pos.y -= 10 * dt;
      if (keys[getBind('sneak')]) player.pos.y += 10 * dt;
    }
    if (player.pos.y > MAX_Y + 10) player.pos.y = MAX_Y + 10;
    if (player.pos.y < MIN_Y + 1) player.pos.y = MIN_Y + 1;
    player.onGround = false;
    return;
  }

  // MC 1.21.1 Merdiven (Ladder) Tırmanma Fiziği:
  // Space basılı -> yukarı tırman (+3.2 m/s), Shift -> sabit tutun (0), bırakınca sabit iniş (-2.4 m/s), düşme hasarı sıfırlanır.
  if (onLadder(player.pos.x, player.pos.y, player.pos.z)) {
    const jumpHeld = allowInput && keys[getBind('jump')];
    const sneakHeld = allowInput && keys[getBind('sneak')];
    if (jumpHeld) player.vel.y = 3.2;
    else if (sneakHeld) player.vel.y = 0;
    else player.vel.y = -2.4;
    player.fallStart = player.pos.y;
    const nyLad = player.pos.y + player.vel.y * dt;
    if (!collides(player.pos.x, nyLad, player.pos.z)) {
      player.pos.y = nyLad;
      player.onGround = false;
    } else {
      if (player.vel.y < 0) player.onGround = true;
      player.vel.y = 0;
    }
    return;
  }

  // Yükselme (Levitation) efekti: havaya doğru sabit yükselme
  const levLv = statusEffects.levelOf('levitation');
  if (levLv > 0) {
    player.vel.y = 1.6 + levLv * 0.8;
    player.fallStart = player.pos.y;
    const nyLev = player.pos.y + player.vel.y * dt;
    if (!collides(player.pos.x, nyLev, player.pos.z)) {
      player.pos.y = nyLev;
      player.onGround = false;
    } else {
      player.vel.y = 0;
    }
    return;
  }

  // MC 1.21.1: lavda ağır yüzme + kenar kuru bloğa güvenilir tırmanma/çıkış (Bank Climb-Out)
  if (lava) {
    if (tryFluidShoreExit()) return;
    player.vel.y -= 4.5 * dt;
    if (player.vel.y < -1.8) player.vel.y = -1.8;
    const jumpHeld = allowInput && keys[getBind('jump')];
    if (jumpHeld) {
      player.vel.y = Math.min(4.2, player.vel.y + 22 * dt);
    }
    player.fallStart = player.pos.y;
    const nyL = player.pos.y + player.vel.y * dt;
    player.onGround = false;
    if (player.vel.y <= 0) {
      let maxFloorL = -Infinity;
      for (const cdx of [-PW, PW]) {
        for (const cdz of [-PW, PW]) {
          const bx = Math.floor(player.pos.x + cdx);
          const bz = Math.floor(player.pos.z + cdz);
          for (let by = Math.floor(nyL); by <= Math.floor(player.pos.y - 0.0001); by++) {
            if (isFloorSolid(bx, by, bz)) maxFloorL = Math.max(maxFloorL, by + 1);
          }
        }
      }
      if (maxFloorL > -Infinity && nyL <= maxFloorL && player.pos.y >= maxFloorL - 0.25) {
        player.pos.y = maxFloorL;
        player.onGround = true;
        player.vel.y = 0;
      } else player.pos.y = nyL;
    } else {
      let hitCeilL = false, lowestCeilL = Infinity;
      for (const cdx of [-PW, PW]) {
        for (const cdz of [-PW, PW]) {
          const bx = Math.floor(player.pos.x + cdx);
          const bz = Math.floor(player.pos.z + cdz);
          const by = Math.floor(nyL + PH);
          if (isFloorSolid(bx, by, bz)) {
            hitCeilL = true;
            if (by < lowestCeilL) lowestCeilL = by;
          }
        }
      }
      if (hitCeilL && lowestCeilL < Infinity) {
        player.pos.y = lowestCeilL - PH - 0.001;
        player.vel.y = 0;
      } else {
        player.pos.y = nyL;
        if (collides(player.pos.x, player.pos.y, player.pos.z)) player.vel.y = 0;
      }
    }
    return;
  }

  // Su/lav yüzeyinden kuru kenar bloğa çıkış (ayaklar hâlâ sıvıdayken de çalışır!)
  if (touchingWater || touchingLava) {
    if (tryFluidShoreExit()) return;
  }

  // MC 1.21.1 Aktif Yatay Yüzme (Ctrl+W / çift W): kamera bakış yönüne doğru 3D hızlı yüzme (0.6 hitbox!)
  const curPH = currentPlayerHeight();
  if (player.swimming && water) {
    const pitchSin = Math.sin(player.pitch || 0);
    const jumpHeld = allowInput && keys[getBind('jump')];
    const sneakHeld = allowInput && keys[getBind('sneak')];
    let targetVy = f > 0 ? pitchSin * 5.2 : 0;
    if (jumpHeld) targetVy = Math.max(targetVy, 4.4);
    if (sneakHeld) targetVy = Math.min(targetVy, -3.4);
    player.vel.y += (targetVy - player.vel.y) * Math.min(1, dt * 10);
  } else {
    const sneakInWater = water && allowInput && keys[getBind('sneak')];
    if (sneakInWater) {
      // MC 1.21.1 Su altı hızlı dalış & eğilme (Shift basılıyken kontrollü hızlı batış)
      player.vel.y = Math.max(-5.4, player.vel.y - 24 * dt);
    } else {
      player.vel.y -= (water ? 6.5 : 28) * dt;
      if (player.vel.y < (water ? -3.0 : -40)) player.vel.y = (water ? -3.0 : -40);
    }
    if (allowInput && keys[getBind('jump')]) {
      if (water) {
        const targetSwimUp = hitHorizWall ? 7.2 : 4.5;
        player.vel.y = Math.min(targetSwimUp, player.vel.y + 26 * dt);
      } else if (player.onGround) {
        // MC 1.21.1 standart zıplama yüksekliği (~1.27 blok: 1.0 blok ve 1.0625 halılı çit geçilir, 1.5 halısız çit ASLA aşılmaz!)
        player.vel.y = 8.45 + statusEffects.levelOf('jump_boost') * 1.25;
        player.coyoteT = 0;
        if (GAMEMODE === 'survival') addExhaustion(player.sprinting ? 0.8 : 0.25);
      }
    }
  }
  if (water) player.fallStart = player.pos.y;
  if (player.onGround) player.fallStart = player.pos.y;
  const ny = player.pos.y + player.vel.y * dt;
  player.onGround = false;

  if (player.vel.y <= 0) {
    // Aşağı düşüş veya zeminde durma: altındaki 1.5 blokluk çitler dahil (by1 = floor(ny)-1) gerçek üst yüzeyi bul!
    let maxFloor = -Infinity;
    for (const cdx of [-PW, 0, PW]) {
      for (const cdz of [-PW, 0, PW]) {
        const bx = Math.floor(player.pos.x + cdx);
        const bz = Math.floor(player.pos.z + cdz);
        const by1 = Math.floor(ny) - 1;
        const by2 = Math.floor(player.pos.y);
        for (let by = by1; by <= by2; by++) {
          if (isFloorSolid(bx, by, bz)) {
            const floorTop = by + blockTopHeight(bx, by, bz, player.pos.x + cdx, player.pos.z + cdz);
            if (floorTop <= player.pos.y + 0.14 && floorTop > maxFloor) maxFloor = floorTop;
          }
        }
      }
    }

    if (maxFloor > -Infinity && ny <= maxFloor && player.pos.y >= maxFloor - 0.25) {
      player.pos.y = maxFloor;
      player.onGround = true;
      player.vel.y = 0;
      // Düşme hasarı (survival, suya düşmede yok). MC: 4 blok=1 kalp
      const drop = player.fallStart - player.pos.y;
      player.fallStart = player.pos.y;
      // MC 1.21.1 Tarla Zıplayarak Bozma (Trampling): tarla üstüne zıplanıp inilince Toprak (2) olur ve üstündeki ekin düşer!
      if (drop > 0.75 && !player.flying) {
        const fx = Math.floor(player.pos.x), fy = Math.floor(player.pos.y - 0.12), fz = Math.floor(player.pos.z);
        const fBid = getBlock(fx, fy, fz);
        if (isFarmlandId(fBid)) {
          chunkManager.setBlock(fx, fy, fz, 2);
          farmingMgr.onBlockRemoved(fx, fy, fz);
          farmingMgr.registerDirtCandidate(fx, fy, fz);
          const cropAbove = getBlock(fx, fy + 1, fz);
          if (isCropId(cropAbove)) {
            chunkManager.setBlock(fx, fy + 1, fz, 0);
            farmingMgr.onBlockRemoved(fx, fy + 1, fz);
            if (GAMEMODE === 'survival') spawnBlockDrop(cropAbove, fx, fy + 1, fz);
          }
        }
      }
      if (drop > 3 && GAMEMODE === 'survival' && !player.dead
        && !inWater(player.pos.x, player.pos.y, player.pos.z)
        && !inLava(player.pos.x, player.pos.y, player.pos.z)) {
        const landedBlock = getBlock(Math.floor(player.pos.x), Math.floor(player.pos.y - 0.15), Math.floor(player.pos.z));
        const hayMul = landedBlock === 216 ? 0.2 : 1.0; // Saman Balyası düşme hasarını %80 azaltır (MC 1.21.1)
        const fallDmg = Math.floor((drop - 3) * hayMul);
        if (fallDmg > 0) damage(fallDmg, t('msg.fellFromHeight'));
      }
    } else if (!IS_SPECTATOR && thinLandingTop(player.pos.x, player.pos.z, PW, player.pos.y, ny) > -Infinity) {
      // Kapı kanadı (açık/kapalı, aynı AABB) / parmaklık üstüne inme: swept üst yüzey katı blok gibi davranır, içinden geçilmez
      const thinTop = thinLandingTop(player.pos.x, player.pos.z, PW, player.pos.y, ny);
      const dropThin = player.fallStart - thinTop;
      player.pos.y = thinTop;
      player.onGround = true;
      player.vel.y = 0;
      player.fallStart = thinTop;
      if (dropThin > 3 && GAMEMODE === 'survival' && !player.dead
        && !inWater(player.pos.x, player.pos.y, player.pos.z)
        && !inLava(player.pos.x, player.pos.y, player.pos.z)) {
        const fallDmgThin = Math.floor(dropThin - 3);
        if (fallDmgThin > 0) damage(fallDmgThin, t('msg.fellFromHeight'));
      }
    } else {
      player.pos.y = ny;
    }
  } else {
    // Yukarı zıplama / yükselme (tavan kontrolü — yüzmede 0.6 hitbox!)
    let hitCeil = false;
    let lowestCeil = Infinity;
    for (const cdx of [-PW, PW]) {
      for (const cdz of [-PW, PW]) {
        const bx = Math.floor(player.pos.x + cdx);
        const bz = Math.floor(player.pos.z + cdz);
        const by = Math.floor(ny + curPH);
        if (isFloorSolid(bx, by, bz)) {
          hitCeil = true;
          if (by < lowestCeil) lowestCeil = by;
        }
      }
    }
    if (hitCeil && lowestCeil < Infinity) {
      player.pos.y = lowestCeil - curPH - 0.001;
      player.vel.y = 0;
    } else if (!IS_SPECTATOR && thinCollidesBox(player.pos.x, ny, player.pos.z, PW, curPH) && !thinCollidesBox(player.pos.x, player.pos.y, player.pos.z, PW, curPH)) {
      player.vel.y = 0; // kapı kanadının altına kafa çarpması
    } else {
      player.pos.y = ny;
    }
  }

  if (playerInsideGates.size) {
    for (const gk of [...playerInsideGates]) {
      const [gx, gy, gz] = gk.split(',').map(Number);
      const overlap = (player.pos.x + PW > gx && player.pos.x - PW < gx + 1) &&
        (player.pos.z + PW > gz && player.pos.z - PW < gz + 1) &&
        (player.pos.y + currentPlayerHeight() > gy && player.pos.y < gy + 1.5);
      if (!overlap) playerInsideGates.delete(gk);
    }
  }
  if (player.pos.y < MIN_Y - 20) { // void
    if (GAMEMODE === 'survival' && !player.dead) { kill(t('msg.edgeOfWorld')); }
    else { player.pos.copy(spawnPos()); player.vel.set(0, 0, 0); }
  }
  if (player.pos.y > MAX_Y + 30) player.pos.y = MAX_Y + 30;
}

// ============ CAN / ÖLÜM / GAMEMODE / OKSİJEN / XP / FOV ============
// Faithful 1.21.1 hava kabarcığı sprite'ı (textures/hud/air.png)
const AIR_ICON = 'textures/hud/air.png';

function getBaseFov() {
  const f = window.gameSettings?.fov;
  return typeof f === 'number' && f >= 30 && f <= 110 ? f : 70;
}

function updateBubbles() {
  const el = document.getElementById('bubbles');
  if (!el) return;
  if (GAMEMODE !== 'survival' || (!headUnderwater && player.oxygen >= 300)) {
    el.classList.add('hidden');
    el.innerHTML = '';
    return;
  }
  el.classList.remove('hidden');
  const count = Math.max(0, Math.min(10, Math.ceil(player.oxygen / 30)));
  let html = '';
  for (let i = 0; i < count; i++) {
    html += `<img class="bb" src="${AIR_ICON}" alt="O2">`;
  }
  el.innerHTML = html;
}

// ============ AÇLIK (MC 1.21.1) ============
// Faithful 1.21.1 açlık spriteları textures/hud/food_*.png (bkz. ui/hearts.js)

function updateHunger() {
  const el = document.getElementById('hungerBar');
  if (!el) return;
  if (GAMEMODE !== 'survival') { el.classList.add('hidden'); el.innerHTML = ''; return; }
  el.classList.remove('hidden');
  el.classList.toggle('starving', player.hunger <= 6);
  // MC 1.21.1 (defraw_haunch): koyu food_empty arkada + food_full/half üstte
  const F = foodIcons();
  const blink = player.hunger <= 6;
  const base = blink ? F.emptyHungry : F.empty;
  const full = blink ? F.fullHungry : F.full;
  const half = blink ? F.halfHungry : F.half;
  let html = '';
  // MC 1.21.1: açlık barı SOLDAN SAĞA doğru azalır (en sağdaki ikon en son boşalır)
  for (let i = 9; i >= 0; i--) {
    const hp = player.hunger - i * 2;
    const top = hp >= 2 ? full : hp >= 1 ? half : null;
    html += hudSlot(base, top);
  }
  el.innerHTML = html;
}
let hungerTickAcc = 0; // 0.5sn tick birikimi
let hungerRegenAcc = 0;  // 1 HP yenileme sayacı (MC: 18+ açlık -> 4sn'de 1 HP)
function updateHungerTick(dt) {
  if (player.dead || GAMEMODE !== 'survival') return;
  hungerTickAcc += dt;
  if (hungerTickAcc >= 0.5) {
    hungerTickAcc = 0;
    // MC: her 4 yorulma puanı -> 1 doygunluk (doygunluk yoksa 1 açlık)
    if (player.exhaustion >= 4) {
      player.exhaustion -= 4;
      if (player.saturation > 0) player.saturation = Math.max(0, player.saturation - 1);
      else if (player.hunger > 0) player.hunger = Math.max(0, player.hunger - 1);
    }
    // MC 1.21.1 doğal yorulma kaynakları (yürüme, koşma, yüzme, metabolizma)
    const moving = locked && !sleepState && (keys[getBind('forward')] || keys[getBind('back')] || keys[getBind('left')] || keys[getBind('right')]);
    if (player.sprinting && moving && player.onGround) addExhaustion(0.45);
    else if (moving && player.onGround) addExhaustion(0.08);
    else if (moving && inWater(player.pos.x, player.pos.y, player.pos.z)) addExhaustion(0.18);
    else addExhaustion(0.03);
    if (player.hunger <= 6) player.sprinting = false;
    // Açlık 0 ve can 1'den yüksekse 1 HP düşer (MC Normal: açlıktan ölmez)
    if (player.hunger <= 0 && player.health > 1) {
      player.health = Math.max(1, player.health - 1);
      hurtFlash();
      updateHearts();
    }
    updateHunger();
  }
  // Can yenilenmesi (MC: açlık >= 18 -> 4sn'de 1 HP)
  if (player.hunger >= 18 && player.health < 20) {
    hungerRegenAcc += dt;
    if (hungerRegenAcc >= 4) {
      hungerRegenAcc = 0;
      player.health = Math.min(20, player.health + 1);
      addExhaustion(6); // MC: her 1 HP yenileme 6 yorulma ekler
      updateHearts();
    }
  } else hungerRegenAcc = 0;
}
function addExhaustion(n) { player.exhaustion = Math.min(40, (player.exhaustion || 0) + n); }

// ============ YEME ANIMASYONU (MC 1.21.1: Yalnızca sağ tık basılı tutarak 1.6s, ana el + sol el) ============
function startEating(fromOffhand = false) {
  const sel = fromOffhand ? inventory?.offhand : inventory?.selectedSlot();
  if (!sel || (sel.kind || 'item') !== 'item') return false;
  const id = sel.id;
  const food = ITEMS[id]?.food;
  if (!food) return false;
  if (player.dead) return false;
  // Altın Elma (210) tokken de yenebilir (MC 1.21.1)
  if (GAMEMODE === 'survival' && player.hunger >= 20 && id !== 210) { toast(t('hunger.full')); return false; }
  player.eating = { id, slotIdx: inventory.sel, offhand: !!fromOffhand, elapsed: 0, dur: 1.6, soundAcc: 0, partAcc: 0 };
  showEatOverlay(id, 0);
  try { playEat(); } catch {}
  return true;
}
function cancelEating() {
  if (!player.eating) return;
  player.eating = null;
  hideEatOverlay();
}
function finishEating() {
  if (!player.eating) return;
  const id = player.eating.id;
  const fromOff = !!player.eating.offhand;
  const food = ITEMS[id]?.food;
  player.eating = null;
  hideEatOverlay();
  if (!food) return;
  if (GAMEMODE === 'survival') {
    player.hunger = Math.min(20, player.hunger + food.hunger);
    player.saturation = Math.min(20, player.saturation + food.saturation);
    updateHunger();
  }
  // Altın Elma (210): Yenilenme II (5 sn) + Emilim I (120 sn)
  if (id === 210) {
    statusEffects.give('regeneration', 5, 2);
    statusEffects.give('absorption', 120, 1);
  }
  const sel = fromOff ? inventory?.offhand : inventory?.selectedSlot();
  if (sel && sel.id === id && (sel.kind || 'item') === 'item') {
    if (GAMEMODE === 'survival') {
      sel.count = Math.max(0, (sel.count || 1) - 1);
      if (sel.count <= 0) {
        if (fromOff) inventory.offhand = null;
        else inventory.hotbar[inventory.sel] = null;
      }
    }
    try { inventory.renderHot(); inventory.renderOffhandSlot?.(); } catch {}
    renderHotbar();
  }
}
function updateEating(dt) {
  if (!player.eating) return;
  const fromOff = !!player.eating.offhand;
  const sel = fromOff ? inventory?.offhand : inventory?.selectedSlot();
  // Sağ tık bırakıldıysa, kilit açıldıysa veya elde başka eşyaya geçildiyse yeme iptal!
  if (!mouseR || !locked || anyOverlay() || !sel || sel.id !== player.eating.id || (!fromOff && inventory.sel !== player.eating.slotIdx)) {
    cancelEating();
    return;
  }
  player.eating.elapsed += dt;
  player.eating.soundAcc += dt;
  player.eating.partAcc += dt;
  if (player.eating.soundAcc >= 0.26) {
    player.eating.soundAcc = 0;
    try { playEat(); } catch {}
  }
  if (player.eating.partAcc >= 0.22 && effects) {
    player.eating.partAcc = 0;
    const dir = new THREE.Vector3();
    camera.getWorldDirection(dir);
    effects.burst(
      player.pos.x + dir.x * 0.55 - 0.5,
      player.pos.y + currentEye - 0.25,
      player.pos.z + dir.z * 0.55 - 0.5,
      2, 3
    );
  }
  const p = Math.min(1, player.eating.elapsed / player.eating.dur);
  showEatOverlay(player.eating.id, p);
  if (p >= 1) finishEating();
}
function showEatOverlay(id, progress) {
  const ov = document.getElementById('eatOverlay');
  const img = document.getElementById('eatIcon');
  const circ = document.querySelector('#eatRing .eat-fill');
  if (!ov || !img || !circ) return;
  img.src = `textures/${ITEMS[id]?.tex || 'apple'}.png`;
  ov.classList.remove('hidden');
  const CIRC = 94.2; // 2*Math.PI*r (r = 15)
  circ.style.strokeDashoffset = String(CIRC * (1 - progress));
}
function hideEatOverlay() {
  const ov = document.getElementById('eatOverlay');
  if (ov) ov.classList.add('hidden');
}


function updateXpBar() {
  const el = document.getElementById('xpContainer');
  if (!el) return;
  if (GAMEMODE !== 'survival' || IS_SPECTATOR) {
    el.classList.add('hidden');
    return;
  }
  el.classList.remove('hidden');
  const fill = document.getElementById('xpFill');
  const lvl = document.getElementById('xpLevel');
  if (fill) fill.style.width = `${Math.round((xpMgr?.progress || 0) * 100)}%`;
  // MC: seviye 0 iken rakam gösterilmez
  if (lvl) {
    const level = xpMgr?.level || 0;
    lvl.textContent = level > 0 ? String(level) : '';
    lvl.style.visibility = level > 0 ? 'visible' : 'hidden';
  }
}

function spawnXpAt(x, y, z, value) {
  if (!xpMgr || value <= 0) return;
  const orb = xpMgr.spawnOrb(x, y, z, value);
  if (orb && mpMgr?.active && mpMgr.isHost) {
    mpMgr.sendXpEvent({ op: 'spawn', id: orb.id, val: orb.value, x, y, z });
  }
}

function xpForMobKill(mob) {
  if (!mob?.spec || mob.spec.golem) return 0;
  if (mob.type === 'slime') return 4;
  if (mob.spec.hostile) return 5;
  return 1 + Math.floor(Math.random() * 3); // Pasif hayvanlar: 1-3 XP
}

function xpForOreBlock(id) {
  if (id === 11) return Math.floor(Math.random() * 3);     // Kömür: 0-2
  if (id === 77) return 1 + Math.floor(Math.random() * 5); // Redstone: 1-5
  if (id === 75) return 2 + Math.floor(Math.random() * 4); // Lapis: 2-5
  if (id === 13 || id === 79) return 3 + Math.floor(Math.random() * 5); // Elmas / Zümrüt: 3-7
  return 0;
}

function updateArmorBar() {
  const el = document.getElementById('armorBar');
  if (!el) return;
  const pts = (GAMEMODE === 'survival' && inventory?.armorPoints) ? inventory.armorPoints() : 0;
  if (pts <= 0) { el.classList.add('hidden'); el.innerHTML = ''; return; }
  el.classList.remove('hidden');
  // MC 1.21.1: 10 simge, her biri 2 zırh puanı; full/half/empty
  let html = '';
  for (let i = 0; i < 10; i++) {
    const p = pts - i * 2;
    const src = p >= 2 ? 'textures/hud/armor_full.png' : p >= 1 ? 'textures/hud/armor_half.png' : 'textures/hud/armor_empty.png';
    html += `<img class="ar" src="${src}" alt="">`;
  }
  el.innerHTML = html;
}

function updateHearts() {
  const el = document.getElementById('hearts');
  if (!el) return;
  updateArmorBar();
  if (GAMEMODE !== 'survival' || IS_SPECTATOR) { el.innerHTML = ''; return; }
  // MC 1.21.1: her yuva = koyu container (arka) + full/half (üst) — Hardcore'da Faithful hardcore kalp ikonları
  const H = heartIcons(IS_HARDCORE);
  let html = '';
  for (let i = 0; i < 10; i++) {
    const hp = player.health - i * 2;
    const top = hp >= 2 ? H.full : hp >= 1 ? H.half : null;
    html += hudSlot(H.empty, top);
  }
  el.innerHTML = html;
}
// MC HUD yuvası: koyu arka katman (container) + üstteki ikon
function hudSlot(baseSrc, topSrc) {
  const top = topSrc ? `<img class="hud-top" src="${topSrc}" alt="">` : '';
  return `<span class="hud-slot"><img class="hud-base" src="${baseSrc}" alt="">${top}</span>`;
}
function hurtFlash() {
  const el = document.getElementById('hearts');
  if (!el) return;
  el.classList.remove('hurt');
  void el.offsetWidth; // animasyonu yeniden tetikle
  el.classList.add('hurt');
  clearTimeout(hurtFlash._t);
  hurtFlash._t = setTimeout(() => el.classList.remove('hurt'), 220);
}
function updateModeBadge() {
  const el = document.getElementById('modeBadge');
  if (el) {
    if (IS_SPECTATOR) { el.textContent = t('main.spectatorBadge'); el.style.color = '#9fd3ff'; }
    else if (IS_HARDCORE) { el.textContent = 'HARDCORE'; el.style.color = '#ff6b6b'; }
    else { el.textContent = GAMEMODE === 'creative' ? t('mode.creative') : t('mode.survival'); el.style.color = ''; }
  }
  // Seçili eşya adı konumu: yaratıcıda hotbar'a yakın, hayatta kalmada barların üstünde
  try { selNameEl?.classList.toggle('sel-creative', !(GAMEMODE === 'survival' && !IS_SPECTATOR)); } catch {}
  // 2x2 üretim ızgarası sadece survival'da (MC kuralı)
  const cw = document.getElementById('craft2Wrap');
  if (cw) cw.style.display = (GAMEMODE === 'survival' && !IS_SPECTATOR) ? '' : 'none';
  if (GAMEMODE !== 'survival' || IS_SPECTATOR) try { invRecipeBook?.toggle(false); } catch {}
}
function damageShieldDurability(pts = 1) {
  if (GAMEMODE !== 'survival' || !inventory) return;
  const main = inventory.selectedSlot();
  const off = inventory.offhand;
  const target = (main && main.id === 339) ? main : ((off && off.id === 339) ? off : null);
  if (!target) return;
  const loss = Math.max(1, Math.round(pts));
  target.dur = (typeof target.dur === 'number' ? target.dur : (ITEMS[339]?.maxDur || 336)) - loss;
  if (target.dur <= 0) {
    if (target === main) inventory.hotbar[inventory.sel] = null;
    else inventory.offhand = null;
    player.blocking = false;
    toast(t('main.shieldBroken'));
  }
  try { inventory.renderHot(); inventory.renderOffhandSlot?.(); } catch {}
  renderHotbar();
}

function damage(n, reason, opts = {}) {
  if (GAMEMODE !== 'survival' || IS_SPECTATOR || player.dead || n <= 0) return false;
  // Ateş direnci efekti: ateş ve lav hasarını tamamen engeller (MC)
  if (statusEffects.has('fire_resistance') && (reason === t('msg.fire') || reason === t('subtitle.ignite'))) return false;
  // MC 1.21.1 Kalkan (Shield) Bloklaması — ön yarım küre kontrolü (dot > 0)
  if (player.blocking && player.shieldDisableT <= 0 && !opts.unblockable) {
    let fromFront = true;
    if (opts.sourcePos) {
      const fx = -Math.sin(player.yaw);
      const fz = -Math.cos(player.yaw);
      const dx = opts.sourcePos.x - player.pos.x;
      const dz = opts.sourcePos.z - player.pos.z;
      fromFront = (dx * fx + dz * fz) > -0.15;
    }
    if (fromFront && (opts.sourcePos || opts.isProjectile || opts.isExplosion)) {
      try { playShieldBlock(); } catch {}
      damageShieldDurability(Math.max(1, Math.round(n)));
      if (opts.isAxe) {
        player.shieldDisableT = 5.0;
        player.blocking = false;
        toast(t('main.shieldDisabled'));
      }
      if (opts.isExplosion) {
        // Patlamalarda %75 hasar azaltma (MC 1.21.1)
        n = n * 0.25;
      } else {
        // Yakın dövüş & ok: %100 bloklama!
        return 'blocked';
      }
    }
  }
  // Zırh azaltması + Direnç efekti (%20/seviye, maks %80)
  const armorPts = inventory?.armorPoints ? inventory.armorPoints() : 0;
  const pen = armorReduction(armorPts);
  const resMul = Math.max(0.2, 1 - statusEffects.levelOf('resistance') * 0.2);
  const realDmg = Math.max(0.5, n * (1 - pen) * resMul);
  player.health -= realDmg;
  playerHurtFlashT = 0.3;
  // MC hurt cam: 0.5 sn; kaynak biliniyorsa geldiği tarafa doğru eğil, yoksa sabit tek yön
  hurtTimeT = 0.5;
  hurtTiltSign = 1;
  if (opts.sourcePos) {
    const fx = -Math.sin(player.yaw), fz = -Math.cos(player.yaw);
    const side = (opts.sourcePos.x - player.pos.x) * -fz + (opts.sourcePos.z - player.pos.z) * fx;
    if (Math.abs(side) > 0.01) hurtTiltSign = side > 0 ? 1 : -1;
  }
  updateHearts();
  hurtFlash();
  try { showSubtitle('subtitle.hurt'); } catch {}
  if (player.health <= 0) kill(reason);
  return true;
}
function kill(reason = t('death.defaultReason')) {
  if (player.dead) return;
  if (GAMEMODE !== 'survival') { toast(t('msg.noKillCreative')); return; }
  player.dead = true;
  player.health = 0;
  player.deathAnimT = 0; // MC 1.21.1: ~0.9 sn yana devrilme animasyonu başlasın
  player._deathStartAt = performance.now();
  player._deathPoofDone = false;
  statusEffects.clear();
  cancelEating();
  updateHearts();
  updateBubbles();
  hideBreakBar();
  effects?.hideCrack();
  document.exitPointerLock?.();
  document.getElementById('deathMsg').textContent = reason;
  const respBtn = document.getElementById('respawnBtn');
  const hcBtns = document.getElementById('hardcoreDeathBtns');
  const dTitle = document.getElementById('deathTitle');
  if (IS_HARDCORE) {
    if (dTitle) dTitle.textContent = t('main.hardcoreEnd');
    if (respBtn) respBtn.classList.add('hidden');
    if (hcBtns) hcBtns.classList.remove('hidden');
    dbWorlds.get(WORLD_ID).then((w) => {
      if (w) { w.hardcoreDead = true; w.lastPlayed = Date.now(); dbWorlds.put(w); }
    }).catch(() => {});
  } else {
    if (dTitle) dTitle.textContent = t('death.title');
    if (respBtn) respBtn.classList.remove('hidden');
    if (hcBtns) hcBtns.classList.add('hidden');
  }
  document.getElementById('deathScreen').classList.remove('hidden');
  refreshMenus();
}
function respawn() {
  if (IS_HARDCORE) return;
  player.pos.copy(bedSpawnPos || spawnPos());
  ensureSafeSpawn(player.pos);
  player.vel.set(0, 0, 0);
  player.health = 20; player.dead = false;
  player.deathAnimT = 0; player._deathPoofDone = false; player._deathStartAt = 0;
  if (localPlayerModel) { try { localPlayerModel.setHurt(false); } catch {} }
  player.oxygen = 300; player.drownTimer = 0;
  player.hunger = 20; player.saturation = 5; player.exhaustion = 0;
  player.eating = null; hideEatOverlay();
  player.fallStart = player.pos.y;
  updateHearts(); updateBubbles(); updateXpBar(); updateHunger();
  document.getElementById('deathScreen').classList.add('hidden');
  tryLock();
}
async function setGamemode(mode) {
  const prev = GAMEMODE;
  GAMEMODE = mode === 'survival' ? 'survival' : 'creative';
  if (GAMEMODE === 'survival') { player.flying = false; if (player.health <= 0) player.health = 20; }
  updateHearts(); updateModeBadge(); updateBubbles(); updateXpBar(); showSelectedName(); updateHunger();
  inventory?.setMode(GAMEMODE);
  renderHotbar();
  if (prev !== GAMEMODE) toast(GAMEMODE === 'survival' ? t('msg.welcomeSurvival') : t('msg.welcomeCreative'));
  try {
    const w = await dbWorlds.get(WORLD_ID);
    if (w) { w.gamemode = GAMEMODE; w.lastPlayed = Date.now(); await dbWorlds.put(w); }
  } catch {}
  const seedEl2 = document.getElementById('seedInfo');
  if (seedEl2) seedEl2.textContent = `${WORLD_NAME} | Seed: ${SEED_STR} | Y: ${MIN_Y}..${MAX_Y} | Border: ±250k | ${GAMEMODE === 'creative' ? t('mode.creative') : t('mode.survival')}`;
  saveAll();
}

// ============ RAYCAST (DDA, chunkManager üzerinden) ============
function raycastVoxel(origin, dir, maxDist, opts = {}) {
  const includeFluids = !!opts.includeFluids;
  let x = Math.floor(origin.x), y = Math.floor(origin.y), z = Math.floor(origin.z);
  const stepX = Math.sign(dir.x), stepY = Math.sign(dir.y), stepZ = Math.sign(dir.z);
  const tDeltaX = stepX ? Math.abs(1 / (dir.x || 1e-9)) : Infinity;
  const tDeltaY = stepY ? Math.abs(1 / (dir.y || 1e-9)) : Infinity;
  const tDeltaZ = stepZ ? Math.abs(1 / (dir.z || 1e-9)) : Infinity;
  let tMaxX = stepX ? (stepX > 0 ? x + 1 - origin.x : origin.x - x) * tDeltaX : Infinity;
  let tMaxY = stepY ? (stepY > 0 ? y + 1 - origin.y : origin.y - y) * tDeltaY : Infinity;
  let tMaxZ = stepZ ? (stepZ > 0 ? z + 1 - origin.z : origin.z - z) * tDeltaZ : Infinity;
  let nx = 0, ny = 0, nz = 0, t = 0;
  for (let i = 0; i < 256; i++) {
    if (tMaxX < tMaxY && tMaxX < tMaxZ) { x += stepX; t = tMaxX; tMaxX += tDeltaX; nx = -stepX; ny = 0; nz = 0; }
    else if (tMaxY < tMaxZ) { y += stepY; t = tMaxY; tMaxY += tDeltaY; nx = 0; ny = -stepY; nz = 0; }
    else { z += stepZ; t = tMaxZ; tMaxZ += tDeltaZ; nx = 0; ny = 0; nz = -stepZ; }
    if (t > maxDist) return null;
    if (y < MIN_Y || y > MAX_Y) continue;
    const id = getBlock(x, y, z);
    if (!id) continue;
    if (isFluid(id)) {
      if (includeFluids) return { x, y, z, nx, ny, nz, id, fluid: true };
      continue; // sıvılar normal nişanlamayı engellemez (MC: suyun arkasındaki blok hedeflenir)
    }
    return { x, y, z, nx, ny, nz, id };
  }
  return null;
}

const highlight = new THREE.LineSegments(
  new THREE.EdgesGeometry(new THREE.BoxGeometry(1.0, 1.0, 1.0)),
  new THREE.LineBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35 })
);
highlight.visible = false;
scene.add(highlight);
// Seçim çerçevesi kapalı: kare çizen tek mekanizma buydu, istek üzerine devre dışı.
// Kırma/koyma raycast ile çalışır, oyuna etkisi yok. Geri açmak için true yap.
// (MC Java'da bu çerçeve vardır; istersen tek satırla döner.)
const SHOW_SELECTION = false;
const DBG_NOHIGHLIGHT = urlParams.get('debug') === 'nohighlight';
const DBG_NOSHADOW = urlParams.get('debug') === 'noshadow';
if (DBG_NOSHADOW) {
  try { renderer.shadowMap.enabled = false; } catch {}
  try { sun.castShadow = false; } catch {}
}

// ============ BULUTLAR (yüksekte, Y=190) ============
const clouds = new THREE.Group();
{
  const cm = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.65, fog: false });
  for (let i = 0; i < 14; i++) {
    const w = 8 + Math.random() * 12;
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, 2, 6 + Math.random() * 8), cm);
    m.position.set(8 + Math.random() * 96 - 48, 185 + Math.random() * 12, 8 + Math.random() * 96 - 48);
    clouds.add(m);
  }
  scene.add(clouds);
}
// Açılışta görsel ayarları uygula (render ölçeği / gölgeler / bulutlar oyun ayarından)
try { applyVisualSettings(); } catch {}

// ============ HOTBAR (envantere bağlı, atlas'tan tint'li ikon) ============
let selected = 0;
const hotbarEl = document.getElementById('hotbar');
const selNameEl = document.getElementById('selected-name');
const iconCache = {};
function iconFor(id, kind = null) {
  if (BLOCKS[id]?.door && !BLOCKS[id].doorTop) return `textures/${BLOCKS[id].doorWood || 'oak'}_door_item.png`; // kapı ikonu = eşya dokusu (MC)
  if (id === 22 || id === 24) return 'textures/furnace_front_on.png'; // fırın ikonu = yanan fırın önü (MC)
  const k = kind || defaultKindOf(id);
  if (k === 'item') {
    const t = ITEMS[id]?.tex || 'stick';
    return `textures/${t}.png`;
  }
  return sideIcon(id);
}
function sideIcon(id) {
  if (!id || !BLOCKS[id]) return '';
  if (iconCache[id]) return iconCache[id];
  try {
    // atlas hazırsa tint'li kare üret (yaprak gri -> yeşil, su mavi) — sandık & bal kabaklarında ÖN yüz kullan (MC 1.21.1)
    const b = BLOCKS[id];
    const texName = id === 27 ? 'chest_icon'
      : (id === 199 || id === 214) ? b.front
      : (b.all ?? b.side);
    const rect = atlas?.uvMap?.[texName];
    if (atlas && rect) {
      const TINTS2 = { grass_block_top: '#91BD59', oak_leaves: '#77AB2F', birch_leaves: '#80A755', spruce_leaves: '#619961', water_still: '#3F76E4' };
      const src = atlas.canvas;
      const c = document.createElement('canvas'); c.width = c.height = 32;
      const g = c.getContext('2d');
      g.imageSmoothingEnabled = false;
      const sx = rect.u0 * src.width, sy = (1 - rect.v1) * src.height;
      const sw = (rect.u1 - rect.u0) * src.width, sh = (rect.v1 - rect.v0) * src.height;
      if (b.slab) {
        // Yarım basamak ikonu: alt yarı blok + üst kenar gölgesi
        g.drawImage(src, sx, sy + sh * 0.5, sw, sh * 0.5, 0, 16, 32, 16);
        g.fillStyle = 'rgba(255,255,255,0.22)'; g.fillRect(0, 16, 32, 2);
        g.strokeStyle = 'rgba(0,0,0,0.45)'; g.lineWidth = 2; g.strokeRect(1, 17, 30, 14);
      } else if (b.stair) {
        // Merdiven ikonu: L-şekilli 2 basamak
        g.drawImage(src, sx, sy + sh * 0.5, sw, sh * 0.5, 0, 16, 32, 16);
        g.drawImage(src, sx + sw * 0.5, sy, sw * 0.5, sh * 0.5, 16, 0, 16, 16);
        g.fillStyle = 'rgba(255,255,255,0.22)'; g.fillRect(16, 0, 16, 2); g.fillRect(0, 16, 16, 2);
        g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(15, 0, 2, 17);
      } else if (b.fence) {
        // MC 1.21.1 Çit ikonu: 2 dikey direk + 2 yatay çıta
        g.drawImage(src, sx, sy, sw, sh, 4, 2, 6, 28);
        g.drawImage(src, sx, sy, sw, sh, 22, 2, 6, 28);
        g.drawImage(src, sx, sy, sw, sh, 10, 7, 12, 5);
        g.drawImage(src, sx, sy, sw, sh, 10, 19, 12, 5);
        g.strokeStyle = 'rgba(0,0,0,0.45)'; g.lineWidth = 1;
        g.strokeRect(4.5, 2.5, 5, 27); g.strokeRect(22.5, 2.5, 5, 27);
        g.strokeRect(10.5, 7.5, 11, 4); g.strokeRect(10.5, 19.5, 11, 4);
      } else if (b.gate) {
        // MC 1.21.1 Çit Kapısı ikonu: 2 kenar direk + ortada kapı kanatları
        g.drawImage(src, sx, sy, sw, sh, 2, 6, 5, 22);
        g.drawImage(src, sx, sy, sw, sh, 25, 6, 5, 22);
        g.drawImage(src, sx, sy, sw, sh, 7, 9, 18, 13);
        g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(15, 9, 2, 13);
        g.strokeStyle = 'rgba(0,0,0,0.45)'; g.lineWidth = 1;
        g.strokeRect(2.5, 6.5, 4, 21); g.strokeRect(25.5, 6.5, 4, 21);
        g.strokeRect(7.5, 9.5, 17, 12);
      } else if (b.carpet) {
        // MC 1.21.1 Halı ikonu: perspektif ince halı şeridi
        g.drawImage(src, sx, sy, sw, sh, 2, 18, 28, 10);
        g.fillStyle = 'rgba(255,255,255,0.22)'; g.fillRect(2, 18, 28, 2);
        g.fillStyle = 'rgba(0,0,0,0.32)'; g.fillRect(2, 25, 28, 3);
        g.strokeStyle = 'rgba(0,0,0,0.45)'; g.lineWidth = 1; g.strokeRect(2.5, 18.5, 27, 9);
      } else if (id === 215) {
        // MC 1.21.1 Fener ikonu: üst halka + demir kapak + parlayan çekirdek + alt taban
        g.fillStyle = '#4a5562'; g.fillRect(13, 3, 6, 3); g.fillRect(15, 6, 2, 2);
        g.fillStyle = '#333b44'; g.fillRect(10, 8, 12, 3); g.fillRect(8, 11, 16, 2);
        g.fillStyle = '#ff9d2e'; g.fillRect(9, 13, 14, 12);
        g.fillStyle = '#ffe580'; g.fillRect(12, 15, 8, 8);
        g.fillStyle = '#333b44'; g.fillRect(8, 13, 2, 12); g.fillRect(22, 13, 2, 12);
        g.fillStyle = '#2c333b'; g.fillRect(8, 25, 16, 4);
      } else if (id === 108) {
        // MC 1.21.1 Demir Parmaklık ikonu: 3 dikey demir çubuk + yatay bağlantılar
        g.fillStyle = '#5c646d';
        g.fillRect(5, 2, 4, 28); g.fillRect(14, 2, 4, 28); g.fillRect(23, 2, 4, 28);
        g.fillRect(5, 8, 22, 3); g.fillRect(5, 21, 22, 3);
        g.fillStyle = '#8d96a0';
        g.fillRect(6, 2, 1, 28); g.fillRect(15, 2, 1, 28); g.fillRect(24, 2, 1, 28);
      } else {
        g.drawImage(src, sx, sy, sw, sh, 0, 0, 32, 32);
      }
      const tint = TINTS2[texName];
      if (tint) {
        const tmp = document.createElement('canvas'); tmp.width = tmp.height = 32;
        const tg = tmp.getContext('2d'); tg.drawImage(c, 0, 0);
        g.globalCompositeOperation = 'multiply'; g.fillStyle = tint; g.fillRect(0, 0, 32, 32);
        g.globalCompositeOperation = 'destination-in'; g.drawImage(tmp, 0, 0);
        g.globalCompositeOperation = 'source-over';
      }
      const url = c.toDataURL();
      iconCache[id] = url;
      return url;
    }
  } catch {}
  const b = BLOCKS[id];
  const t = b.all ?? b.side;
  return `textures/${t}.png`;
}
function selectedId() { return inventory ? inventory.selectedId() : (HOTBAR_DEFAULT[selected] || 0); }
function selectedToolId() { return inventory ? inventory.selectedToolId() : 0; }
function slotName(s) {
  if (!s) return t('inv.empty');
  const k = s.kind || defaultKindOf(s.id);
  return k === 'item' ? itemName(s.id) : blockName(s.id);
}
function syncSelected() {
  selected = inventory ? inventory.sel : selected;
}
function renderHotbar() {
  syncSelected();
  hotbarEl.innerHTML = '';
  const hb = inventory ? inventory.hotbar : HOTBAR_DEFAULT.map((id) => ({ kind: 'block', id, count: 64 }));
  hb.forEach((s, i) => {
    const d = document.createElement('div');
    d.className = 'slot' + (i === selected ? ' selected' : '');
    const id = s?.id;
    const kind = s ? (s.kind || defaultKindOf(s.id)) : null;
    const label = s ? slotName(s) : t('inv.empty');
    const cnt = s && s.count > 1 ? `<span class="cnt2">${s.count}</span>` : '';
    let dur = '';
    if (kind === 'item' && ITEMS[id]?.tool) {
      const max = ITEMS[id].maxDur, cur = s.dur ?? max;
      const f = Math.max(0, Math.min(1, cur / max));
      const col = f > 0.6 ? '#5dd65d' : f > 0.25 ? '#e6c832' : '#e03232';
      dur = `<div class="dur"><div class="dur-fill" style="width:${f * 100}%;background:${col}"></div></div>`;
    }
    // MC tarzı: numara rozeti yok, özel tooltip öznitelikleri + ikon + adet + dayanıklılık
    if (id) {
      d.dataset.tipId = String(id);
      d.dataset.tipKind = kind || 'block';
      if (typeof s?.dur === 'number') d.dataset.tipDur = String(s.dur);
    }
    d.innerHTML = (id ? `<img src="${iconFor(id, kind)}" alt="${label}">${cnt}${dur}` : '');
    d.onclick = () => {
      cancelEating();
      selected = i;
      if (inventory) { inventory.sel = i; inventory.renderHot(); }
      renderHotbar();
      showSelectedName();
    };
    hotbarEl.appendChild(d);
  });
  // Sol El (Offhand) HUD slotu: doluysa hotbar'ın hemen solunda görünür (MC 1.21.1)
  const offHud = document.getElementById('offhandHud');
  if (offHud) {
    const off = inventory ? inventory.offhand : null;
    if (off && off.id) {
      offHud.classList.remove('hidden');
      const ok = off.kind || defaultKindOf(off.id);
      const oLabel = slotName(off);
      const oCnt = off.count > 1 ? `<span class="cnt2">${off.count}</span>` : '';
      let oDur = '';
      if (ok === 'item' && ITEMS[off.id]?.tool) {
        const max = ITEMS[off.id].maxDur, cur = off.dur ?? max;
        const f = Math.max(0, Math.min(1, cur / max));
        const col = f > 0.6 ? '#5dd65d' : f > 0.25 ? '#e6c832' : '#e03232';
        oDur = `<div class="dur"><div class="dur-fill" style="width:${f * 100}%;background:${col}"></div></div>`;
      }
      offHud.innerHTML = `<div class="slot" data-tip-id="${off.id}" data-tip-kind="${ok}"${typeof off.dur === 'number' ? ` data-tip-dur="${off.dur}"` : ''}><img src="${iconFor(off.id, ok)}" alt="${oLabel}"><span class="offhand-key">F</span>${oCnt}${oDur}</div>`;
    } else {
      offHud.classList.add('hidden');
      offHud.innerHTML = '';
    }
  }
  try {
    fpHand?.setHeldSlot(inventory ? inventory.selectedSlot() : null);
    fpHand?.setOffhandSlot(inventory ? inventory.offhand : null);
  } catch {}
}

// MC 1.21.1: envanterde seçili eşyanın adı kısa süreyle görünür (seçim değişince),
// sonra kaybolur. Kısmi güncelleme: kırılma/koyma/dayanıklılık ekranında isim çıkmaz.
function showSelectedName() {
  const el = selNameEl; if (!el) return;
  // Yaratıcı/İzleyici: can-açlık-XP barları gizli -> isim hotbar'ın hemen üstüne iner (bkz. style.css .sel-creative)
  el.classList.toggle('sel-creative', !(GAMEMODE === 'survival' && !IS_SPECTATOR));
  const sel = inventory ? inventory.selectedSlot() : null;
  const sid = selectedId();
  let name = '';
  if (sel && (sel.kind || (sel.id >= 100 ? 'item' : 'block')) === 'item') name = itemName(sel.id) || '';
  else if (sid && BLOCKS[sid]) name = blockName(sid) || '';
  el.textContent = name;
  el.classList.toggle('hidden', !name);
  clearTimeout(showSelectedName._t);
  if (name) showSelectedName._t = setTimeout(() => { el.textContent = ''; el.classList.add('hidden'); }, 1800);
}

// ============ KAYIT (IndexedDB) ============
let isExitingWorld = false;
let _autosaveTimer = null;

function buildPlayerSaveSnapshot() {
  const clone = (v) => (v == null ? v : JSON.parse(JSON.stringify(v)));
  const mapToObj = (m) => {
    try {
      const o = {};
      for (const [k, v] of m) o[k] = v;
      return o;
    } catch { return null; }
  };
  return {
    worldId: WORLD_ID,
    worldName: WORLD_NAME || 'Dünya',
    seed: SEED_STR,
    gamemode: GAMEMODE,
    worldType: WORLD_TYPE === 'flat' ? 'flat' : 'default',
    pos: [player.pos.x, player.pos.y, player.pos.z],
    yaw: player.yaw,
    pitch: player.pitch,
    selected,
    inv: inventory ? clone(inventory.serialize()) : null,
    health: player.health,
    time: Math.floor(timeOfDay),
    hunger: player.hunger,
    saturation: player.saturation,
    exhaustion: player.exhaustion,
    oxygen: player.oxygen,
    bedSpawn: bedSpawnPos ? [bedSpawnPos.x, bedSpawnPos.y, bedSpawnPos.z] : null,
    xp: xpMgr ? clone(xpMgr.serializePlayer()) : null,
    effects: statusEffects ? clone(statusEffects.serialize()) : [],
    furnaces: furnaceMgr ? clone(furnaceMgr.serialize()) : null,
    doors: doorMgr ? clone(doorMgr.serialize()) : null,
    torches: mapToObj(torchMap),
    ladders: mapToObj(ladderMap),
    gates: clone(mapToObj(gateMap)),
    dirBlocks: mapToObj(dirBlockMap),
    stairs: mapToObj(stairMap),
    beds: mapToObj(bedMap),
    signs: signMgr ? clone(signMgr.serialize()) : null,
    persistentLeaves: (() => { try { return [...persistentLeaves].slice(0, 4000); } catch { return []; } })(),
    chests: chestMgr ? clone(chestMgr.serialize()) : null,
    farming: farmingMgr ? clone(farmingMgr.serialize()) : null,
    tnt: (() => { try { return clone(tntSim.serialize()); } catch { return null; } })(),
  };
}

function scheduleSave(delayMs = 300) {
  if (isExitingWorld || !chunkManager || !worldReady) return;
  if (_autosaveTimer) clearTimeout(_autosaveTimer);
  _autosaveTimer = setTimeout(() => {
    _autosaveTimer = null;
    if (!isExitingWorld && chunkManager && worldReady) saveAll();
  }, delayMs);
}

async function saveAll(snapshotOverride = null) {
  try {
    if (!chunkManager && !snapshotOverride) return;
    if (isExitingWorld && !snapshotOverride) return;
    // Deep-cloned anlık görüntü: async IndexedDB yazımı sırasında state sıfırlansa bile kayıt bozulmaz!
    const snap = snapshotOverride || buildPlayerSaveSnapshot();
    if (!snap || !snap.worldId) return;
    if (chunkManager) await chunkManager.persistAllDirty();
    await dbPlayers.put({
      worldId: snap.worldId,
      pos: snap.pos,
      yaw: snap.yaw, pitch: snap.pitch,
      gamemode: snap.gamemode, selected: snap.selected,
      inv: snap.inv,
      health: snap.health, time: snap.time,
      hunger: snap.hunger, saturation: snap.saturation, exhaustion: snap.exhaustion,
      oxygen: snap.oxygen, bedSpawn: snap.bedSpawn,
      xp: snap.xp,
      effects: snap.effects,
      furnaces: snap.furnaces,
      doors: snap.doors,
      torches: snap.torches,
      ladders: snap.ladders,
      gates: snap.gates,
      dirBlocks: snap.dirBlocks,
      stairs: snap.stairs,
      beds: snap.beds,
      signs: snap.signs,
      persistentLeaves: snap.persistentLeaves,
      chests: snap.chests,
      farming: snap.farming,
      tnt: snap.tnt,
    });
    const prev = await dbWorlds.get(snap.worldId).catch(() => null);
    // Kaydın TÜM alanlarını koru (ör. type='flat', hardcore) — sadece değişenleri güncelle
    await dbWorlds.put({
      ...(prev || {}),
      id: snap.worldId, name: prev?.name || snap.worldName || 'Dünya', seed: snap.seed,
      gamemode: snap.gamemode,
      type: prev?.type === 'flat' ? 'flat' : snap.worldType,
      lastPlayed: Date.now(), createdAt: prev?.createdAt || Date.now(),
    });
  } catch (err) {
    console.warn('[saveAll] kayıt hatası:', err);
  }
}

// ============ OLAYLAR + UI DURUMU ============
const menu = document.getElementById('menu');
const pauseEl = document.getElementById('pauseMenu');
// MC paritesi: TEK OYUNCULU oyunda envanter/masa/fırın/sandık/durdurma menüsü açıkken
// dünya DONMAZ — simülasyon (fırın, düşen bloklar, su, moblar, açlık, güneş) akmaya devam eder.
// (MC ana menüsünde pause olur; bizde kapatılan yerlerde bile dünya akar — kullanıcı isteği.)
function isPaused() {
  if (!worldReady || locked || player.dead) return false;
  if (typeof chat !== "undefined" && chat && chat.isOpen) return false;
  // Artık hiçbir panel simülasyonu dondurmaz — MC "pause" burada yok.
  // Not: Duraklama menüsü açıkken de dünya akar; sadece oyuncunun etrafına bakması/etkilemesi kilitli.
  return false;
}
let wasPaused = false;
function deathHidden() { return document.getElementById('deathScreen').classList.contains('hidden'); }
function anyOverlay() {
  const settingsOpen = !!(document.getElementById('settingsPanel') && !document.getElementById('settingsPanel').classList.contains('hidden'));
  const cmdOpen = !!(document.getElementById('cmdBlockModal') && document.getElementById('cmdBlockModal').style.display === 'flex');
  const openMpOpen = !document.getElementById('openMpModal')?.classList.contains('hidden');
  return settingsOpen || cmdOpen || openMpOpen || !!sleepState || (inventory && inventory.isOpen) || (chat && chat.isOpen) || (craftTable && craftTable.isOpen) || (furnaceUI && furnaceUI.isOpen) || (chestUI && chestUI.isOpen) || !deathHidden();
}
function dropOverflowAtPlayer(id, count, kind = null) {
  // çanta dolunca üretilenler yere düşer (blok+eşya)
  const k = kind || defaultKindOf(id);
  for (let i = 0; i < count; i++)
    effects?.spawnDrop(id, Math.floor(player.pos.x), Math.floor(player.pos.y), Math.floor(player.pos.z), null, k);
}
// Masa/fırın panelindeki ayna envanter (27+10, MC sırasıyla). Aynı state'i kullanır:
// tıklama/sürükleme ana paneldekiyle birebir çalışır.
function renderTableInv() {
  const tm = document.getElementById('tableMain');
  const th = document.getElementById('tableHot');
  if (!tm || !th || !inventory) return;
  tm.innerHTML = '';
  inventory.main.forEach((s, i) => tm.appendChild(inventory.slotEl(s, 'main', i)));
  th.innerHTML = '';
  inventory.hotbar.forEach((s, i) => th.appendChild(inventory.slotEl(s, 'hot', i)));
}
function renderFurnaceInv() {
  try { furnaceUI?.renderInv(); } catch {}
}
function openTable() {
  if (!craftTable || player.dead) return;
  try { furnaceUI?.close(); } catch {}
      try { chestUI?.close(); } catch {}
  document.exitPointerLock?.();
  craftTable.open();
  renderTableInv();
  try { tableRecipeBook?.render(); } catch {}
  refreshMenus();
}
function closeTable(returnItems = true) {
  if (!craftTable || !craftTable.isOpen) return;
  craftTable.close(returnItems);
  renderHotbar();
  if (!player.dead) tryLock(); else refreshMenus();
}
// ============ TNT (çakmak ve çelikle ateşleme + patlama) ============
function explosionEffect(x, y, z) {
  try { playExplode(); } catch {}
  try { showSubtitle('subtitle.explosion'); } catch {}
  // bölgesel patlama efekti: tonlarca taş/kıvılcım + sıcak flaş ışığı
  try { effects?.burst(Math.floor(x), Math.floor(y), Math.floor(z), 64, 26); } catch {}
  try { effects?.burst(Math.floor(x), Math.floor(y), Math.floor(z), 3, 14); } catch {}
  const L = new THREE.PointLight(0xffc27a, 220, 34, 1.6);
  L.position.set(x, y + 1, z);
  scene.add(L);
  flashLights.push({ L, life: 0.6 });
}
// Çakmak ve çeliğin dayanıklılığını 1 azaltır (MC: 64 kullanım). Bitince kırar.
function consumeFlintSteelDurability() {
  if (GAMEMODE !== 'survival' || !inventory) return;
  const sel = inventory.selectedSlot();
  if (sel && sel.id === 131) {
    sel.dur = (typeof sel.dur === 'number' ? sel.dur : ITEMS[131].maxDur) - 1;
    if (sel.dur <= 0) {
      inventory.hotbar[inventory.sel] = null;
      toast(t('msg.flintSteelFinished'));
    }
    try { inventory.renderHot(); inventory.onChange(); } catch {}
  }
}

function igniteTNTAt(x, y, z) {
  if (!chunkManager) return;
  chunkManager.setBlock(x, y, z, 0); // blok silinir, primed TNT doğar (MC)
  try { playIgnite(); } catch {}
  try { showSubtitle('subtitle.ignite'); } catch {}
  try { tntSim.spawn(x, y, z, scene, fallTileMaterial, fallFaceMaterial); } catch (e) { console.warn('TNT spawn hatası:', e); } // fitil: MC 1.21.1 = 4.0sn (tnt.js varsayılanı)
  consumeFlintSteelDurability();
  renderHotbar();
}

// Çakmak ve çelikle hedef hücreye ateş yakma (MC 1.21.1).
// Alev yalnızca destek varsa konur: altı katı blok VEYA komşuda katı/yanıcı blok — havada olmaz.
function igniteFireAt(x, y, z, consumeTool = true) {
  if (!chunkManager) return;
  const supported = fireSupportedAt((xx, yy, zz) => chunkManager.getBlock(xx, yy, zz), x, y, z);
  if (!supported) { if (consumeTool) toast(t('msg.fireNeedsBase')); return; }
  try { playIgnite(); } catch {}
  try { showSubtitle('subtitle.ignite'); } catch {}
  const cur = chunkManager.getBlock(x, y, z);
  if (cur === 0 || cur === 21) chunkManager.setBlock(x, y, z, 86); // suyun içine ateş koyulamıyor (MC)
  if (consumeTool) consumeFlintSteelDurability();
  renderHotbar();
}
function tntHooks() {
  return {
    scene, player,
    getBlock: simGet,
    setBlock: (x, y, z, id) => chunkManager.setBlock(x, y, z, id),
    setBlocksBatch: (edits) => {
      if (!chunkManager) return;
      chunkManager.setBlocksBatch(edits);
      if (mpMgr?.active && mpMgr.isHost) {
        for (const [x, y, z, id] of edits) {
          if (mpSessionEdits.size < 12000) mpSessionEdits.set(tkey(x, y, z), id);
        }
      }
    },
    isLoaded: (x, y, z) => {
      try { return chunkManager.chunks.has(Math.floor(x / 16) + ',' + Math.floor(z / 16)); }
      catch { return true; }
    },
    spawnDrop: (id, x, y, z) => effects?.spawnDrop(id, x, y, z),
    dropLoot: (id, x, y, z) => dropBlockLoot(id, x, y, z),
    damagePlayer: (n, reason) => damage(n, reason),
    damageEntitiesInRadius: (ex, ey, ez, radius) => {
      if (!mobMgr) return;
      mobMgr.damageInRadius(ex, ey, ez, radius, {
        spawnDrop: (id, x, y, z, kind = 'item') => effects?.spawnDrop(id, x, y, z, null, kind),
        onMobKill: (m) => { const xp = xpForMobKill(m); if (xp > 0) spawnXpAt(m.pos.x, m.pos.y + 0.5, m.pos.z, xp); },
      });
    },
    onExplosion: (payload) => {
      if (mpMgr?.active && mpMgr.isHost) mpMgr.sendExplosion(payload);
    },
    tileMaterial: fallTileMaterial,
    faceMaterial: fallFaceMaterial,
    onIgniteChain: (x, y, z, fuse) => { try { tntSim.spawn(x, y, z, scene, fallTileMaterial, fallFaceMaterial, fuse); } catch {} },
    explosionEffect,
  };
}
// ===== KIRMIZI YATAK: GECE 10 SANİYELİK UYUMA SİSTEMİ (MC 1.21.1) =====
function ensureSleepOverlay() {
  let el = document.getElementById('sleepOverlay');
  if (!el) {
    el = document.createElement('div');
    el.id = 'sleepOverlay';
    el.style.cssText = 'position:fixed;inset:0;z-index:85;display:none;flex-direction:column;align-items:center;justify-content:center;gap:14px;background:rgba(4,6,18,0.72);color:#fff;font-family:monospace;text-shadow:2px 2px 0 #000';
    el.innerHTML = '<div id="sleepTitle" style="font-size:22px;font-weight:bold">' + t('main.sleeping') + '</div>' +
      '<div style="font-size:13px;color:#b8c4dc">' + t('main.wakeAtMorning') + '</div>' +
      '<button id="btnLeaveBed" style="margin-top:8px;padding:10px 22px;font-size:14px;font-family:inherit;background:#555;color:#fff;border:2px solid #fff;cursor:pointer">' + t('main.leaveBed') + '</button>';
    document.body.appendChild(el);
    el.querySelector('#btnLeaveBed').onclick = () => cancelSleep();
  }
  return el;
}
function trySleepInBed(bx, by, bz) {
  const isNightNow = timeOfDay >= 12542 || timeOfDay < 1000;
  if (!isNightNow) {
    toast(t('main.onlyNight'));
    return;
  }
  const bf = (bedMap.get(tkey(bx, by, bz)) || 0) & 3;
  const bedYaws = [Math.PI, 0, -Math.PI / 2, Math.PI / 2];
  const prevPos = player.pos.clone();
  sleepState = { remaining: 10.0, bx, by, bz, yaw: bedYaws[bf] || 0, prevPos };
  // Respawn noktası yatağın BAŞ yarısına yazılır (MC): tıklanan yarı baş değilse yönle ilerle
  const bDir = [[0, 1], [0, -1], [1, 0], [-1, 0]][bf] || [0, 1];
  const clickedHead = !!BLOCKS[chunkManager.getBlock(bx, by, bz)]?.bedHead;
  const spawnBx = clickedHead ? bx : bx + bDir[0];
  const spawnBz = clickedHead ? bz : bz + bDir[1];
  bedSpawnPos = new THREE.Vector3(spawnBx + 0.5, by + 0.8, spawnBz + 0.5);
  player.pos.set(bx + 0.5, by + 0.58, bz + 0.5);
  player.vel.set(0, 0, 0);
  player.sneaking = false;
  player.sprinting = false;
  clearAllKeys();
  document.exitPointerLock?.();
  const el = ensureSleepOverlay();
  el.style.display = 'flex';
  el.querySelector('#sleepTitle').textContent = t('main.sleeping');
  refreshMenus();
}
function cancelSleep() {
  if (!sleepState) return;
  const st = sleepState;
  sleepState = null;
  player.pos.set(st.bx + 0.5, st.by + 0.65, st.bz + 0.5);
  player.vel.set(0, 0, 0);
  const el = document.getElementById('sleepOverlay');
  if (el) el.style.display = 'none';
  if (!player.dead) tryLock();
  refreshMenus();
}
function updateSleep(dt) {
  if (!sleepState) return;
  sleepState.remaining -= dt;
  const el = document.getElementById('sleepOverlay');
  if (el) {
    const sec = Math.max(0, Math.ceil(sleepState.remaining));
    const title = el.querySelector('#sleepTitle');
    if (title) title.textContent = t('main.sleepingSec', sec);
  }
  if (sleepState.remaining <= 0) {
    // MP'de zaman yalnızca Host tarafından değiştirilir; istemci Host'un wtime paketini bekler.
    const mp = window.__mp;
    if (!mp || !mp.active || mp.isHost) {
      timeOfDay = 1000; // Sabah!
      try { window.__mp?.sendWorldTime?.(timeOfDay, 'clear'); } catch {}
    }
    cancelSleep();
    toast(t(mp && mp.active && !mp.isHost ? 'main.sleptHost' : 'main.goodMorning'));
    try { canvas.requestPointerLock?.(); } catch {}
  }
}

// ===== KOMUT BLOĞU (Command Block — sadece /give ile alınır, işlevsel) =====
function ensureCmdBlockModal() {
  let el = document.getElementById('cmdBlockModal');
  if (!el) {
    el = document.createElement('div');
    el.id = 'cmdBlockModal';
    el.style.cssText = 'position:fixed;inset:0;z-index:88;display:none;align-items:center;justify-content:center;background:rgba(0,0,0,0.62);font-family:monospace;';
    el.innerHTML =
      '<div style="width:min(540px,90vw);background:#25272d;border:3px solid #111;box-shadow:inset 2px 2px 0 #484c56,0 16px 40px rgba(0,0,0,0.7);padding:16px;color:#eee;">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">' +
          '<strong id="cmdBlockTitle" style="font-size:14px;color:#ffd27a;">' + t('main.cmdblockTitle') + '</strong>' +
          '<button id="cmdBlockClose" style="background:#555;color:#fff;border:2px solid #999;padding:3px 9px;cursor:pointer;">✕</button>' +
        '</div>' +
        '<label style="display:block;font-size:12px;color:#b8c0d0;margin-bottom:4px;">' + t('main.cmdblockHint') + '</label>' +
        '<input id="cmdBlockInput" type="text" placeholder="/time set day" style="width:100%;box-sizing:border-box;padding:9px 10px;background:#111318;color:#7CFC00;border:2px solid #555;font-family:monospace;font-size:13px;margin-bottom:10px;" />' +
        '<div id="cmdBlockOut" style="min-height:22px;font-size:12px;color:#9fd3ff;background:#16181e;border:1px solid #383c46;padding:6px 8px;margin-bottom:12px;">' + t('main.ready') + '</div>' +
        '<div style="display:flex;gap:8px;flex-wrap:wrap;">' +
          '<button id="cmdBlockMode" style="flex:1;padding:8px 10px;background:#444a58;color:#fff;border:2px solid #777;cursor:pointer;font-family:monospace;">' + t('main.modeImpulse') + '</button>' +
          '<button id="cmdBlockRun" style="flex:1;padding:8px 10px;background:#3d7a37;color:#fff;border:2px solid #62b05a;cursor:pointer;font-family:monospace;font-weight:bold;">' + t('main.run') + '</button>' +
          '<button id="cmdBlockSave" style="padding:8px 14px;background:#555;color:#fff;border:2px solid #999;cursor:pointer;font-family:monospace;">' + t('main.save') + '</button>' +
        '</div>' +
      '</div>';
    document.body.appendChild(el);
    el.querySelector('#cmdBlockClose').onclick = () => closeCommandBlock();
    el.querySelector('#cmdBlockMode').onclick = () => {
      if (!activeCmdKey) return;
      const st = cmdBlockMap.get(activeCmdKey) || { cmd: '', mode: 'impulse', acc: 0, lastOut: '' };
      st.mode = st.mode === 'repeat' ? 'impulse' : 'repeat';
      cmdBlockMap.set(activeCmdKey, st);
      el.querySelector('#cmdBlockMode').textContent = st.mode === 'repeat' ? t('main.modeRepeat') : t('main.modeImpulse');
    };
    el.querySelector('#cmdBlockRun').onclick = () => {
      if (!activeCmdKey || !chat) return;
      const cmd = el.querySelector('#cmdBlockInput').value.trim();
      const st = cmdBlockMap.get(activeCmdKey) || { cmd: '', mode: 'impulse', acc: 0, lastOut: '' };
      st.cmd = cmd;
      const [cx, cy, cz] = activeCmdKey.split(',').map(Number);
      const res = chat.runCommand(cmd, { x: cx, y: cy, z: cz, fromCmdBlock: true });
      st.lastOut = res?.text || t('main.executed');
      cmdBlockMap.set(activeCmdKey, st);
      el.querySelector('#cmdBlockOut').textContent = st.lastOut;
      chat.msg('[' + t('main.cmdblockTitle') + '] ' + st.lastOut, res?.cls || 'sys');
    };
    el.querySelector('#cmdBlockSave').onclick = () => {
      if (activeCmdKey) {
        const st = cmdBlockMap.get(activeCmdKey) || { cmd: '', mode: 'impulse', acc: 0, lastOut: '' };
        st.cmd = el.querySelector('#cmdBlockInput').value.trim();
        cmdBlockMap.set(activeCmdKey, st);
      }
      closeCommandBlock();
    };
  }
  return el;
}
function openCommandBlock(x, y, z) {
  activeCmdKey = tkey(x, y, z);
  const st = cmdBlockMap.get(activeCmdKey) || { cmd: '', mode: 'impulse', acc: 0, lastOut: 'Hazır.' };
  cmdBlockMap.set(activeCmdKey, st);
  document.exitPointerLock?.();
  const el = ensureCmdBlockModal();
  el.querySelector('#cmdBlockTitle').textContent = t('main.cmdblockTitle') + ` (${x}, ${y}, ${z})`;
  el.querySelector('#cmdBlockInput').value = st.cmd || '';
  el.querySelector('#cmdBlockMode').textContent = st.mode === 'repeat' ? 'Mod: Tekrarlayan (1sn)' : 'Mod: Tek Seferlik';
  el.querySelector('#cmdBlockOut').textContent = st.lastOut || 'Hazır.';
  el.style.display = 'flex';
  setTimeout(() => el.querySelector('#cmdBlockInput')?.focus(), 0);
}
function closeCommandBlock() {
  activeCmdKey = null;
  const el = document.getElementById('cmdBlockModal');
  if (el) el.style.display = 'none';
}

function toggleDoor(x, y, z) {
  const cur = chunkManager.getBlock(x, y, z);
  const cb = BLOCKS[cur];
  const bx = x, by = cb?.doorTop ? y - 1 : y, bz = z;
  const baseId = chunkManager.getBlock(bx, by, bz);
  if (!BLOCKS[baseId]?.door || BLOCKS[baseId].doorTop) return;
  const st = doorMgr.get(bx, by, bz);
  st.open = !st.open;
  // Kapı kapanırken oyuncu kapı kanadının içindeyse hemen önüne veya arkasına yumuşakça it (içine/üstüne girmesin!)
  if (!st.open && player && player.pos) {
    if (Math.abs(player.pos.y - by) < 2.0 && Math.abs(player.pos.x - (bx + 0.5)) < 0.7 && Math.abs(player.pos.z - (bz + 0.5)) < 0.7) {
      const face = (st.face | 0) & 3;
      if (face === 0 || face === 1) {
        const side = player.pos.z >= bz + 0.5 ? 1 : -1;
        player.pos.z = bz + 0.5 + side * (3 / 32 + PW + 0.08);
      } else {
        const side = player.pos.x >= bx + 0.5 ? 1 : -1;
        player.pos.x = bx + 0.5 + side * (3 / 32 + PW + 0.08);
      }
    }
  }
  const cx = Math.floor(bx / 16), cz = Math.floor(bz / 16);
  chunkManager.enqueueMesh(cx, cz);
  const c = chunkManager.chunks.get(cx + ',' + cz);
  if (c) chunkManager.remesh(c);
  // Kapı durumunu çok oyunculuda senkronla (face/hinge/open blok ID'sinde taşınmaz)
  try { window.__mp?.sendDoorState?.({ x: bx, y: by, z: bz, face: (st.face | 0) & 3, hinge: st.hinge < 0 ? -1 : 1, open: !!st.open }); } catch {}
  renderHotbar();
  saveAll();
}
// "x,y,z" → {x, y, z} (yetim kayıtları çözmek için)
function parseChestKey(k) {
  const p = (k || '').split(',');
  return { x: +p[0] || 0, y: +p[1] || 0, z: +p[2] || 0 };
}
function chestCellIsChest(x, y, z) {
  // Yüklenmemiş chunk = bilinmiyor (dokunma); yok=0/katı. Sadece "sandık mı" sorusuna cevap arar.
  try { return chunkManager ? chunkManager.getBlockOrUnknown(x, y, z) === 27 : false; } catch { return false; }
}
function meshChestCell(x, y, z) {
  try {
    const cx = Math.floor(x / 16), cz = Math.floor(z / 16);
    chunkManager.enqueueMesh(cx, cz);
    if (x - cx * 16 === 0) chunkManager.enqueueMesh(cx - 1, cz);
    if (x - cx * 16 === 15) chunkManager.enqueueMesh(cx + 1, cz);
    if (z - cz * 16 === 0) chunkManager.enqueueMesh(cx, cz - 1);
    if (z - cz * 16 === 15) chunkManager.enqueueMesh(cx, cz + 1);
  } catch {}
}
// Sandık bloğu yok oldu (kırıldı / TNT / /setblock ile ezildi): içindekiler 4 yöne saçılır,
// partner çiftse tek'e döner. Tüm yıkım yollarının TEK köprüsü (MC: içerik asla kaybolmaz).
function destroyChestBlock(x, y, z) {
  try {
    const cst = chestMgr.peek(x, y, z);
    if (cst) {
      for (const slot of cst.slots) {
        if (!slot) continue;
        const sk = slot.kind || defaultKindOf(slot.id);
        const n = (sk === 'item' && ITEMS[slot.id]?.tool) ? 1 : slot.count;
        for (let i = 0; i < n; i++) effects?.spawnDrop(slot.id, x, y, z, null, sk, slot.dur);
      }
      if (cst.paired) {
        const { x: px, y: py, z: pz } = parseChestKey(cst.paired);
        const ps = chestMgr.peek(px, py, pz);
        if (ps && ps.paired === chestMgr.key(x, y, z)) {
          ps.paired = null;
          meshChestCell(px, py, pz);
        }
      }
    }
  } catch {}
  try { chestMgr.remove(x, y, z); } catch {}
  try {
    if (chestUI?.isOpen && ((chestUI.pos?.x === x && chestUI.pos?.y === y && chestUI.pos?.z === z) ||
        (chestUI.halves().length > 1 && chestUI.halves()[1].key === x + ',' + y + ',' + z))) chestUI.close();
  } catch {}
  meshChestCell(x, y, z);
  try { saveAll(); } catch {}
}
// TEK KAYNAK: bir sandık hücresinin (+4 yatay komşusunun) çift durumunu MC gibi yeniden hesapla.
// Koşul: aynı face + yatay komşu + partnerin partneri kendisi olmak zorunda. Yetim/komşu-komut
// dahil her kenar yolu düzelir. Idempotent; her setBlock'ta (handleBlockEdit) çağrılır.
// Sadece durum DEĞİŞTİĞİNDE mesh sıraya alınır (her blok editinde komşu chunk remesh yok).
function syncChest(x, y, z) {
  if (!chunkManager) return;
  const cells = [[x, y, z]];
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) cells.push([x + dx, y, z + dz]);
  const meshLater = new Set();
  const mark = (bx, bz) => meshLater.add(bx + ',' + bz);
  for (const [cx, cy, cz] of cells) {
    if (typeof chunkManager.getBlockOrUnknown === 'function' && chunkManager.getBlockOrUnknown(cx, cy, cz) === null) continue; // yüklenmemiş
    const isChest = chestCellIsChest(cx, cy, cz);
    const st = chestMgr.peek(cx, cy, cz);
    if (!isChest) {
      if (st) destroyChestBlock(cx, cy, cz); // kayıt var, blok sandık değil → içerik yere + temizle
      continue;
    }
    const s = chestMgr.get(cx, cy, cz); // kayıt yoksa oluştur (komut /setblock koyması dahil; face varsayılan 0)
    // Mevcut partner gerçeği hâlâ karşılıyor mu? (sandık + ayna kayıt + aynı face)
    if (s.paired) {
      const { x: px, y: py, z: pz } = parseChestKey(s.paired);
      const ps = chestCellIsChest(px, py, pz) ? chestMgr.peek(px, py, pz) : null;
      if (!(ps && ps.paired === chestMgr.key(cx, cy, cz) && (ps.face | 0) === (s.face | 0))) {
        if (ps && ps.paired === chestMgr.key(cx, cy, cz)) ps.paired = null;
        s.paired = null;
        mark(cx, cz);
        if (ps) mark(px, pz);
      }
    }
    if (!s.paired && !s.noPair) {
      // MC 1.21.1 Sandık Birleşme Kuralı: SADECE yan yana (face eksenine dik) ve AYNI yöne bakan sandıklar birleşir!
      // Ön öne / arka arkaya koyulan sandıklar asla birleşmez.
      const myFace = (s.face | 0) & 3;
      const sideDirs = (myFace === 0 || myFace === 1) ? [[1, 0], [-1, 0]] : [[0, 1], [0, -1]];
      for (const [dx, dz] of sideDirs) {
        const nx = cx + dx, nz = cz + dz;
        if (!chestCellIsChest(nx, cy, nz)) continue;
        const nb = chestMgr.get(nx, cy, nz);
        if (nb.noPair) continue;
        if (((nb.face | 0) & 3) !== myFace) continue; // farklı yöne bakan sandıkla birleşme!
        if (nb.paired) {
          const { x: qx, y: qy, z: qz } = parseChestKey(nb.paired);
          const qst = chestCellIsChest(qx, qy, qz) ? chestMgr.peek(qx, qy, qz) : null;
          if (qst && qst.paired === chestMgr.key(nx, cy, nz)) continue;
          nb.paired = null;
        }
        s.paired = chestMgr.key(nx, cy, nz);
        nb.paired = chestMgr.key(cx, cy, cz);
        mark(cx, cz);
        mark(nx, nz);
        break;
      }
    }
  }
  // Yalnız DEĞİŞTİĞI blokların chunk'ı + chunk sınırındaki sandıklar için komşu chunk
  for (const k of meshLater) {
    const [bx, bz] = k.split(',').map(Number);
    const cx = Math.floor(bx / 16), cz = Math.floor(bz / 16);
    try { chunkManager.enqueueMesh(cx, cz); } catch {}
    try {
      const lx = bx - cx * 16, lz = bz - cz * 16;
      if (lx === 0) chunkManager.enqueueMesh(cx - 1, cz);
      if (lx === 15) chunkManager.enqueueMesh(cx + 1, cz);
      if (lz === 0) chunkManager.enqueueMesh(cx, cz - 1);
      if (lz === 15) chunkManager.enqueueMesh(cx, cz + 1);
    } catch {}
  }
}
// Sandık yüzü koyma anında ve handleBlockEdit üzerinden yönetilir (pairChest kaldırıldı).
// Dünya açılışında çağrılır: yetim/dengeli olmayan sandıkları MC gibi yeniden eşler.
function scanChestPairs() {
  try {
    if (!chunkManager || !chestMgr) return;
    const keys = [...chestMgr.map.keys()];
    for (const k of keys) {
      const [x, y, z] = k.split(',').map(Number);
      if (typeof chunkManager.getBlockOrUnknown === 'function' && chunkManager.getBlockOrUnknown(x, y, z) === null) continue;
      syncChest(x, y, z); // birleşik kuralı tek noktadan uygula (komut yolu dahil)
    }
  } catch {}
}
let openBarrelKey = null;
function openChest(x, y, z, isBarrel = false) {
  if (!chestUI || player.dead) return;
  try { craftTable?.close(true); } catch {}
  try { inventory?.close(); } catch {}
  document.exitPointerLock?.();
  if (isBarrel) {
    openBarrelKey = tkey(x, y, z);
    try { chunkManager?.enqueueMesh(Math.floor(x / 16), Math.floor(z / 16)); } catch {}
    chestUI.open(x, y, z, { title: `${t('main.barrelTitle')} (27)`, noPair: true });
  } else {
    chestUI.open(x, y, z);
  }
  refreshMenus();
}
function closeChest() {
  if (!chestUI || !chestUI.isOpen) return;
  chestUI.close();
  if (openBarrelKey) {
    const [bx, , bz] = openBarrelKey.split(',').map(Number);
    openBarrelKey = null;
    try { chunkManager?.enqueueMesh(Math.floor(bx / 16), Math.floor(bz / 16)); } catch {}
  }
  renderHotbar();
  if (!player.dead) tryLock(); else refreshMenus();
}
function openFurnace(x, y, z) {
  if (!furnaceUI || player.dead) return;
  try { craftTable?.close(true); } catch {}
  try { inventory?.close(); } catch {}
  document.exitPointerLock?.();
  furnaceUI.open(x, y, z);
  refreshMenus();
}
function closeFurnace() {
  if (!furnaceUI || !furnaceUI.isOpen) return;
  furnaceUI.close();
  renderHotbar();
  if (!player.dead) tryLock(); else refreshMenus();
}
// Hangi menü görünsün? İlk açılışta ana menü, sonrasında pause menüsü.
// Böylece oyundayken bir tuş ana menüye fırlatmaz.
function refreshMenus() {
  if (!worldReady) {
    // Boot: logo+menü görünür, pause gizli. Geçiş sırasında: hepsi gizli (yükleme kaplar).
    // DÜZELTME: booted sonrası menü gizlenmeyecek — aksine her zaman görünür olacak.
    // Yükleme ekranı açıksa menü arkada kalabilir, ama display:none yapılmaz.
    const loadingOpen = !document.getElementById('loading')?.classList.contains('hidden');
    menu.style.display = loadingOpen && booted ? 'none' : 'flex';
    pauseEl?.classList.add('hidden');
    return;
  }
  if (justEntered && !locked && !wantMain && !player.dead && !anyOverlay()) {
    menu.style.display = 'none';
    pauseEl?.classList.add('hidden');
    return;
  }
  const showMain = !locked && !player.dead && !anyOverlay() && (!hasStarted || wantMain);
  const showPause = !locked && !player.dead && !anyOverlay() && hasStarted && !wantMain;
  lockDbg(`menü kararı: main=${showMain} pause=${showPause} (kilit=${locked} başladı=${hasStarted} anaMenü=${wantMain})`);
  menu.style.display = showMain ? 'flex' : 'none';
  const wasPauseHidden = pauseEl?.classList.contains('hidden');
  pauseEl?.classList.toggle('hidden', !showPause);
  if (showPause && wasPauseHidden) scheduleSave(150);
}
// Chrome: ESC ile ayrıldıktan ~1.25sn içinde yeniden kilit isteği reddedilir ("user has exited the lock").
// Bu yüzden reddedilirse 1.4sn sonra TEK SEFER otomatik tekrar deneriz — oyun "takılı" kalmaz.
function tryLock(attempt = 0) {
  try {
    const p = canvas.requestPointerLock();
    if (p && p.catch) {
      p.catch((err) => {
        lockDbg('kilit reddi: ' + (err && err.message ? err.message : err));
        if (attempt === 0) {
          setTimeout(() => { if (!locked && !player.dead) tryLock(1); }, 1400);
        } else {
          refreshMenus(); // yine olmadı: kullanıcı "Oyuna Dön"e tıklasın
        }
      });
    } else setTimeout(refreshMenus, 60);
  } catch (err) { lockDbg('kilit hatası: ' + err); refreshMenus(); }
}
// ?debug=lock: kilit + menü karar günlüğü (ana menüye atma teşhisi)
function lockDbg(t) {
  try {
    console.log('[lock]', t);
    const el = document.getElementById('lockDebug');
    if (!el) return;
    const d = document.createElement('div');
    d.textContent = `${new Date().toLocaleTimeString('tr-TR')}: ${t}`;
    el.prepend(d);
    while (el.children.length > 10) el.lastChild.remove();
  } catch {}
}
document.getElementById('playBtn').onclick = async () => {
  wantMain = false;
  if (!worldReady) {
    // Menüden ilk giriş: aktif dünyayı yükle (ağır iş sadece burada)
    let id = WORLD_ID;
    try { id = (await dbMeta.get('active-world', null)) || WORLD_ID; } catch {}
    enterWorld(id);
  } else tryLock();
};
document.getElementById('resumeBtn').onclick = () => {
  try { document.getElementById('settingsPanel')?.classList.add('hidden'); } catch {}
  wantMain = false; tryLock();
};
document.getElementById('toMainBtn').onclick = async () => {
  if (mpMgr?.active) {
    if (mpMgr.isHost) {
      await mpMgr.shutdownRoom('Host sunucudan ayrıldı. Bağlantı kapatıldı.');
    } else {
      await mpMgr.leave();
    }
  }
  await exitToMenu(true);
};
document.getElementById('spectateBtn')?.addEventListener('click', () => {
  IS_SPECTATOR = true;
  player.dead = false;
  player.deathAnimT = 0; player._deathPoofDone = false; player._deathStartAt = 0;
  player.flying = true;
  player.health = 20;
  document.getElementById('deathScreen')?.classList.add('hidden');
  updateHearts(); updateModeBadge();
  toast(t('main.spectatorOn'));
  tryLock();
});
document.getElementById('deleteHardcoreBtn')?.addEventListener('click', async () => {
  const wid = WORLD_ID;
  document.getElementById('deathScreen')?.classList.add('hidden');
  await exitToMenu(false);
  try {
    await dbChunks.deleteWorld(wid);
    await dbWorlds.delete(wid);
    await dbPlayers.remove(wid);
  } catch {}
  location.reload();
});

// ============ ESC -> ÇOK OYUNCULU AÇ MODALI ============
(function wireOpenMpModal() {
  const btn = document.getElementById('openMpBtn');
  const modal = document.getElementById('openMpModal');
  const closeBtn = document.getElementById('openMpClose');
  const cancelBtn = document.getElementById('openMpCancel');
  const startBtn = document.getElementById('openMpStart');
  const nameIn = document.getElementById('openMpName');
  const maxIn = document.getElementById('openMpMax');
  const maxVal = document.getElementById('openMpMaxVal');
  const cheatsBtn = document.getElementById('openMpCheats');
  if (!btn || !modal) return;
  const closeModal = () => { modal.classList.add('hidden'); refreshMenus(); };
  if (maxIn && maxVal) {
    maxIn.oninput = () => { maxVal.textContent = maxIn.value; };
  }
  if (cheatsBtn) {
    cheatsBtn.onclick = () => {
      const on = cheatsBtn.dataset.on === '1';
      cheatsBtn.dataset.on = on ? '0' : '1';
      cheatsBtn.textContent = on ? 'Kapalı' : 'Açık';
    };
  }
  btn.onclick = () => {
    if (mpMgr?.active) { toast(t('main.alreadyMp')); return; }
    if (nameIn && !nameIn.value.trim()) nameIn.value = `${WORLD_NAME || getPlayerName()} Sunucusu`;
    if (maxIn && maxVal) maxVal.textContent = maxIn.value;
    modal.classList.remove('hidden');
    pauseEl?.classList.add('hidden');
  };
  if (closeBtn) closeBtn.onclick = closeModal;
  if (cancelBtn) cancelBtn.onclick = closeModal;
  if (startBtn) {
    startBtn.onclick = async () => {
      const srvName = (nameIn?.value || '').trim().slice(0, 32) || `${getPlayerName()} Sunucusu`;
      const maxPlayers = Math.max(2, Math.min(10, parseInt(maxIn?.value || '8', 10) || 8));
      const allowCheats = cheatsBtn?.dataset.on !== '0';
      const roomId = 'srv-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6);
      modal.classList.add('hidden');
      try {
        await mpMgr?.connect({
          roomId,
          serverKey: 'w-' + WORLD_ID,
          isHost: true,
          serverName: srvName,
          maxPlayers,
          allowCheats,
          worldName: WORLD_NAME,
          worldType: WORLD_TYPE,
          seed: SEED_STR,
          gamemode: GAMEMODE,
        });
        toast(t('main.mpOpened', srvName, maxPlayers));
      } catch (e) {
        toast(t('main.mpOpenFail') + (e?.message || String(e)));
      }
      updateOpenMpBtnVisibility();
      tryLock();
    };
  }
})();

function updateOpenMpBtnVisibility() {
  const btn = document.getElementById('openMpBtn');
  if (btn) btn.style.display = mpMgr?.active ? 'none' : '';
}

// ============ ÇOK OYUNCULU TAB OYUNCU LİSTESİ & CANLI PING ============
let tabListOpen = false;
let tabListTimer = null;
function renderTabPlayerList() {
  const box = document.getElementById('tabPlayerList');
  if (!box || !mpMgr?.active) { box?.classList.add('hidden'); return; }
  const players = mpMgr.getPlayerList();
  const titleEl = document.getElementById('tabPlTitle');
  const cntEl = document.getElementById('tabPlCount');
  const rowsEl = document.getElementById('tabPlRows');
  if (titleEl) titleEl.textContent = mpMgr.serverName || 'Çok Oyunculu Sunucu';
  if (cntEl) cntEl.textContent = `${players.length} / ${mpMgr.maxPlayers}`;
  if (rowsEl) {
    rowsEl.innerHTML = players.map((p) => {
      const ms = p.isHost && p.self ? (p.ping || p.avgClientPing || 0) : (p.ping || 0);
      const bars = ms <= 0 ? 5 : ms < 60 ? 5 : ms < 120 ? 4 : ms < 200 ? 3 : ms < 350 ? 2 : 1;
      const cls = bars >= 4 ? '' : (bars >= 2 ? ' med' : ' bad');
      const barHtml = [4, 6, 8, 10, 12].map((h, i) => `<i style="height:${h}px" class="${i < bars ? 'on' : ''}"></i>`).join('');
      const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
      const roleBadge = p.isHost
        ? '<span class="tab-pl-host">KURUCU</span>'
        : p.role === 'op' ? '<span class="tab-pl-role op">OP</span>'
        : p.role === 'mod' ? '<span class="tab-pl-role mod">MOD</span>' : '';
      const pingText = p.isHost && p.self
        ? (p.avgClientPing > 0 ? `${p.avgClientPing} ms (ort.)` : (ms > 0 ? `${ms} ms` : 'Ölçülüyor...'))
        : `${ms} ms`;
      return `<div class="tab-pl-row">` +
        `<span class="tab-pl-name">${esc(p.name)}${roleBadge}</span>` +
        `<span class="tab-pl-ping-wrap"><span>${pingText}</span><span class="tab-ping-bars${cls}">${barHtml}</span></span>` +
      `</div>`;
    }).join('');
  }
}
// ============ F5 / V KAMERA MODLARI (1. ŞAHIS / ARKADAN 3. ŞAHIS / ÖNDEN 3. ŞAHIS) ============
let cameraMode = 0; // 0: 1. Şahıs, 1: Arkadan 3. Şahıs, 2: Önden 3. Şahıs
let localPlayerModel = null;
let localPlayerSlim = null;
let localHeldKey = '';
let localOffKey = '';
let smoothCamDist = 4.0;
let localWalkPhase = 0;
let localPrevX = 0, localPrevZ = 0;
let localSwingT = 0;

function ensureLocalPlayerModel() {
  const url = getActiveSkinUrl();
  const wantSlim = getSkinSlim();
  if (!localPlayerModel || localPlayerSlim !== wantSlim) {
    if (localPlayerModel) {
      scene.remove(localPlayerModel.root);
      try { localPlayerModel.dispose(); } catch {}
    }
    localPlayerModel = buildPlayerModel(url, wantSlim);
    localPlayerModel.setCape(getActiveCapeUrl());
    localPlayerSlim = wantSlim;
    localHeldKey = '';
    localOffKey = '';
    localPlayerModel.root.visible = false;
    scene.add(localPlayerModel.root);
  }
  return localPlayerModel;
}
window.addEventListener('mc-cape-change', (ev) => {
  if (localPlayerModel) localPlayerModel.setCape(ev.detail?.url || getActiveCapeUrl());
});
window.addEventListener('mc-skin-change', (ev) => {
  if (!localPlayerModel) return;
  const url = ev.detail?.url || getActiveSkinUrl();
  const wantSlim = typeof ev.detail?.slim === 'boolean' ? ev.detail.slim : getSkinSlim();
  if (wantSlim !== localPlayerSlim) {
    ensureLocalPlayerModel();
  } else {
    localPlayerModel.setSkin(url);
  }
});

function updateLocalHeldMesh(model, id, kind) {
  const slot = model?.parts?.heldSlot;
  if (!slot) return;
  while (slot.children.length) {
    const ch = slot.children[0];
    slot.remove(ch);
    try { ch.geometry?.dispose(); ch.material?.map?.dispose(); ch.material?.dispose(); } catch {}
  }
  if (!id) return;
  if (kind === 'item') {
    const it = ITEMS[id];
    const tex = loadPixelTexture(`textures/${it?.tex || 'stick'}.png`);
    const mat = new THREE.MeshLambertMaterial({ map: tex, transparent: true, alphaTest: 0.4, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.42), mat);
    mesh.rotation.set(-0.35, Math.PI * 0.5, 0.2);
    mesh.position.set(0, -0.02, 0.12);
    slot.add(mesh);
  } else {
    const b = BLOCKS[id];
    const texName = faceTextureName(id, 'pz') || b?.all || b?.side || 'stone';
    const tex = loadPixelTexture(`textures/${texName}.png`);
    const mat = new THREE.MeshLambertMaterial({ map: tex, transparent: true, alphaTest: 0.4 });
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.28, 0.28), mat);
    mesh.position.set(0, -0.04, 0.08);
    mesh.rotation.set(0.25, 0.45, 0);
    slot.add(mesh);
  }
}

function getEquippedArmorIds() {
  const a = inventory?.armor;
  if (!a) return [0, 0, 0, 0];
  return [a.head?.id || 0, a.chest?.id || 0, a.legs?.id || 0, a.feet?.id || 0];
}

function cycleCameraMode() {
  cameraMode = (cameraMode + 1) % 3;
  if (cameraMode > 0) {
    localBodyYaw = player.yaw;
    localPrevX = player.pos.x;
    localPrevZ = player.pos.z;
  }
  const labels = [t('main.cam1'), t('main.cam3back'), t('main.cam3front')];
  toast(labels[cameraMode]);
}

window.addEventListener('keydown', (e) => {
  if (e.code === 'F5' && worldReady && !anyOverlay() && !chat?.isOpen) {
    e.preventDefault();
    cycleCameraMode();
    return;
  }
  if (e.code === 'KeyV' && worldReady && locked && !anyOverlay() && !chat?.isOpen && !typingTarget(e)) {
    e.preventDefault();
    cycleCameraMode();
    return;
  }
  // MC 1.21.1 F Tuşu: Aktif el <-> Sol El (Offhand) hızlı eşya takası (oyun içi & envanter hover)
  if (e.code === 'KeyF' && worldReady && !chat?.isOpen && !typingTarget(e)) {
    if (locked && !anyOverlay() && !player.dead && !IS_SPECTATOR) {
      e.preventDefault();
      cancelEating();
      player.blocking = false;
      player.bowCharging = false;
      player.bowCharge = 0;
      inventory?.swapOffhand('hot', selected);
      renderHotbar();
      return;
    }
    if (inventory?.isOpen) {
      const hovered = document.querySelector('#invPanel .inv-slot:hover');
      const area = hovered?.dataset?.area;
      const idx = hovered?.dataset?.index != null ? Number(hovered.dataset.index) : -1;
      if ((area === 'hot' || area === 'main') && idx >= 0) {
        e.preventDefault();
        inventory.swapOffhand(area, idx);
        renderHotbar();
        return;
      }
    }
  }
  if (e.code === 'Tab' && worldReady && mpMgr?.active && !anyOverlay() && !chat?.isOpen) {
    e.preventDefault();
    if (!tabListOpen) {
      tabListOpen = true;
      renderTabPlayerList();
      document.getElementById('tabPlayerList')?.classList.remove('hidden');
      tabListTimer = setInterval(renderTabPlayerList, 500);
    }
  }
});
window.addEventListener('keyup', (e) => {
  if (e.code === 'Tab' && tabListOpen) {
    tabListOpen = false;
    document.getElementById('tabPlayerList')?.classList.add('hidden');
    if (tabListTimer) { clearInterval(tabListTimer); tabListTimer = null; }
  }
});
document.getElementById('respawnBtn2').onclick = () => {
  player.pos.copy(spawnPos()); player.vel.set(0, 0, 0);
  wantMain = false; tryLock();
};
document.getElementById('pauseSettingsBtn').onclick = () => {
  if (typeof window.openPauseSettings === 'function') window.openPauseSettings();
};
// Canvas'a tıklayınca kilidi geri al (envanter/sohbet kapandıktan sonra takılmayı önler)
canvas.addEventListener('click', () => {
  if (!worldReady || locked || player.dead || sleepState || anyOverlay()) return;
  wantMain = false;
  tryLock();
});
document.addEventListener('pointerlockchange', () => {
  locked = document.pointerLockElement === canvas;
  lockDbg(locked ? 'kilit ALINDI' : 'kilit BIRAKILDI');
  if (locked) { hasStarted = true; wantMain = false; justEntered = false; mouseGuard = true; }
  else { mouseL = false; mouseR = false; player.blocking = false; player.bowCharging = false; player.bowCharge = 0; placeCd = 0; hideBreakBar(); effects?.hideCrack(); }
  refreshMenus();
});
let mouseGuard = true; // kilit sonrasi ilk olaydaki sicrama artigi yoksay
document.addEventListener('mousemove', (e) => {
  if (!locked) return;
  if (mouseGuard) { mouseGuard = false; return; }
  const sens = ((window.gameSettings && typeof window.gameSettings.mouseSensitivity === 'number') ? window.gameSettings.mouseSensitivity : 100) / 100;
  const invert = (window.gameSettings && window.gameSettings.invertMouse) ? -1 : 1;
  // Tarayici kilit gecislerinde dev movementX firlatir (360 donme); kelepcele (MC hissi ayni)
  const dx = Math.max(-60, Math.min(60, e.movementX || 0));
  const dy = Math.max(-60, Math.min(60, e.movementY || 0));
  player.yaw -= dx * 0.0025 * sens;
  player.pitch -= dy * 0.0025 * sens * invert;
  player.pitch = THREE.MathUtils.clamp(player.pitch, -1.55, 1.55);
  camera.rotation.order = 'YXZ'; // emniyet: sira hicbir zaman bozulmasin
});
function typingTarget(e) {
  const t = e.target;
  return t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA');
}
function toggleInventory() {
  if (!inventory) return;
  if (inventory.isOpen) {
    try { craftInv?.close(true); } catch {}
    inventory.close();
    // E ile kapatınca oyuna dönüşü dene (başarısızsa pause menüsü gelir)
    if (!player.dead) tryLock(); else refreshMenus();
  }
  else {
    if (player.dead) return;
    document.exitPointerLock?.();
    inventory.open(GAMEMODE);
    refreshMenus();
  }
}
document.addEventListener('keydown', (e) => {
  if (chat && chat.isOpen) return; // sohbet kendi tuşlarını yönetir
  if (typingTarget(e)) { if (e.code !== 'Escape') return; }
  const sp = document.getElementById('settingsPanel');
  if (e.code === 'Escape' && sp && !sp.classList.contains('hidden')) {
    sp.classList.add('hidden');
    refreshMenus();
    return;
  }
  if (e.code === 'Escape' && sleepState) { cancelSleep(); return; }
  if (e.code === 'Escape' && activeCmdKey) { closeCommandBlock(); return; }
  if (e.code === 'Escape' && inventory && inventory.isOpen) { toggleInventory(); return; }
  if (e.code === 'Escape' && craftTable && craftTable.isOpen) { closeTable(true); return; }
  if (e.code === 'Escape' && furnaceUI && furnaceUI.isOpen) { closeFurnace(); return; }
  if (e.code === 'Escape' && chestUI && chestUI.isOpen) { closeChest(); return; }
  keys[e.code] = true;

  // Sürünme (Shift) — MC gibi yavaşlatır, kenardan düşmeme sağlar
  // Envanter/craft/fırın/sandık gibi panel açıkken eğilim devre dışı
  // Eğilme sprint'i iptal eder (koşarken eğilip yürüyemeyiz)
  if ((e.code === getBind('sneak') || e.code === 'ShiftRight') && !anyOverlay()) {
    player.sneaking = true;
    player.sprinting = false; // eğilince koşma durur
  }
  if (e.code === getBind('sprint') && locked && !player.dead && !player.flying && !anyOverlay() && !player.sneaking) {
    if (GAMEMODE === 'survival' && player.hunger <= 6) toast(t('hunger.hungry'));
    else player.sprinting = true;
  }

  // Çift-ileri koşma (MC sprint)
  if (e.code === getBind('forward') && !e.repeat && locked && !player.dead && !player.flying && !anyOverlay() && !player.sneaking) {
    const now = performance.now();
    if (now - lastWTime < DOUBLE_TAP_MS) {
      // MC: sprint için en az 7 açlık gerekir (hayatta kalma)
      if (GAMEMODE === 'survival' && player.hunger <= 6) toast(t('hunger.hungry'));
      else player.sprinting = true;
    }
    lastWTime = now;
  }

  // Kilit yoksa oyun tuşları çalışmaz (envanter/masa/fırın açıkken E/Esc hariç).
  // Böylece kilitsizken basılan tuşlar oyunun durumunu bozamaz.
  if (!locked && !(inventory && inventory.isOpen) && !(craftTable && craftTable.isOpen) && !(furnaceUI && furnaceUI.isOpen)) {
    if (e.code.startsWith('Digit') || e.code === 'KeyQ' || e.code === 'KeyT' || e.code === 'Slash' || e.code === 'Space') {
      if (e.code === 'Space') e.preventDefault();
      return;
    }
  }
  if (e.code.startsWith('Digit')) {
    const n = e.code === 'Digit0' ? 10 : +e.code.slice(5);
    if (n >= 1 && n <= 10) {
      cancelEating();
      selected = n - 1;
      if (inventory) { inventory.sel = selected; inventory.renderHot(); }
      renderHotbar();
      showSelectedName();
    }
  }
  if (e.code === getBind('inventory')) {
    if (craftTable && craftTable.isOpen) closeTable(true);
    else if (furnaceUI && furnaceUI.isOpen) closeFurnace();
    else if (chestUI && chestUI.isOpen) closeChest();
    else if (locked || (inventory && inventory.isOpen)) toggleInventory();
  }
  if (e.code === 'KeyH') document.getElementById('helpPanel').classList.toggle('hidden');
  if (e.code === getBind('chat') && locked && !player.dead) { e.preventDefault(); chat?.open(false); }
  if (e.code === 'Slash' && locked && !player.dead) { e.preventDefault(); chat?.open(true); }
    if (e.code === getBind('jump') && !e.repeat && locked && !player.dead && GAMEMODE === 'creative' && !anyOverlay()) {
    // MC: yaratıcıda çift-Space uçmayı açar/kapatır (basılı tutma sayılmaz)
    const now = performance.now();
    if (now - lastSpaceT < DOUBLE_SPACE_MS) {
      lastSpaceT = 0;
      player.flying = !player.flying;
      targetFlying = player.flying;
      if (player.flying) {
        // Yumuşak kalkış: hafif yukarı ivme ve kamera yaylanma animasyonu
        player.vel.y = 2.0;
        flyTransitionY = 0.28;
      } else {
        player.vel.y = -0.5;
        flyTransitionY = 0;
      }
      toast(player.flying ? t('msg.flyOn') : t('msg.flyOff'));
    } else lastSpaceT = now;
  }
  if (e.code === getBind('drop') && locked && !player.dead && chunkManager) {
    // MC gibi seçili slot'tan 1 tane yere at (blok+eşya, iki modda da).
    // Q her basışta 1 eksiltir (alet elden gider) — iki modda da, ev kuralı
    const sel = inventory?.selectedSlot();
    if (sel) {
      const sk = sel.kind || defaultKindOf(sel.id);
      const isTool = sk === 'item' && ITEMS[sel.id]?.tool;
      const dir = new THREE.Vector3();
      camera.getWorldDirection(dir);
      const eye = player.pos.clone(); eye.y += EYE;
      const dropAt = [Math.floor(eye.x + dir.x), Math.floor(eye.y), Math.floor(eye.z + dir.z)];
      const dropVel = new THREE.Vector3(dir.x * 6, 2.5, dir.z * 6);
      if (isTool) {
        // Alet Q ile elden gider (iki modda da, ev kurali); dusen kopya ayni dayaniklilikta
        const dd = sel.dur;
        inventory.hotbar[inventory.sel] = null;
        effects?.spawnDrop(sel.id, dropAt[0], dropAt[1], dropAt[2], dropVel, sk, dd);
        inventory.renderHot();
        inventory.onChange();
      } else if (inventory.consumeSelected(true)) {
        // Stack her basista 1 eksilir (yaraticida da, ev kurali)
        effects?.spawnDrop(sel.id, dropAt[0], dropAt[1], dropAt[2], dropVel, sk);
        renderHotbar();
      }
    }
  }
    if (e.code === 'Space') e.preventDefault();
});
document.addEventListener('keyup', (e) => {
  keys[e.code] = false;
  // Shift bırakıldığında üstte alçak tavan yoksa doğrul (alçak tavan varsa movePlayer zorunlu eğili tutar)
  if (e.code === getBind('sneak') || e.code === 'ShiftRight') {
    if (!collides(player.pos.x, player.pos.y, player.pos.z, PH)) player.sneaking = false;
  }
  if (e.code === getBind('forward') || e.code === getBind('sprint')) {
    player.sprinting = false;
  }
});
document.addEventListener('wheel', (e) => {
  if (!inventory) return;
  // Herhangi bir envanter, büyük sandık, fırın, çalışma masası veya modal açıkken doğal scroll çalışsın!
  if (!locked || anyOverlay()) return;
  e.preventDefault();
  cancelEating();
  const len = inventory.hotbar.length;
  selected = (selected + (e.deltaY > 0 ? 1 : -1) + len) % len;
  inventory.sel = selected; inventory.renderHot();
  renderHotbar();
  showSelectedName();
}, { passive: false });
// Pencere odağı kaybolursa / sekme gizlenirse tüm basılı tuş ve kırık durumu temizlenir
// (yoksa "W basılı kaldı, oyunum kendi kendine yürüyor" bug'ı olur).
function clearAllKeys() {
  for (const k in keys) keys[k] = false;
  player.sprinting = false;
  player.sneaking = false;
  mouseL = false; mouseR = false;
  placeCd = 0; creativeBreakCd = 0;
  hideBreakBar();
  try { effects?.hideCrack(); } catch {}
}
window.addEventListener('blur', clearAllKeys);
document.addEventListener('visibilitychange', () => { if (document.hidden) clearAllKeys(); });
document.addEventListener('contextmenu', (e) => e.preventDefault());
document.getElementById('closeHelp').onclick = () => document.getElementById('helpPanel').classList.add('hidden');
document.getElementById('respawnBtn').onclick = () => respawn();
document.getElementById('deathMenuBtn').onclick = async () => {
  if (mpMgr?.active) {
    if (mpMgr.isHost) await mpMgr.shutdownRoom('Host sunucudan ayrıldı. Bağlantı kapatıldı.');
    else await mpMgr.leave();
  }
  await exitToMenu(true);
};

function playerInside(x, y, z) {
  const minX = player.pos.x - PW, maxX = player.pos.x + PW;
  const minY = player.pos.y, maxY = player.pos.y + PH;
  const minZ = player.pos.z - PW, maxZ = player.pos.z + PW;
  return x + 1 > minX && x < maxX && y + 1 > minY && y < maxY && z + 1 > minZ && z < maxZ;
}
// basılı-tutarak kırma (survival) + basılı-tutup koyma (MC gibi) durumu
let mouseL = false;
let mouseR = false;
let placeCd = 0;
let creativeBreakCd = 0;
const PLACE_INTERVAL = 0.2; // MC hissi: sn'de ~5 blok
const CREATIVE_BREAK_INTERVAL = 0.25; // ilk vurus aninda, tekrar yavas (spam korumasi) // yaratıcıda neredeyse anında (MC)
let breakTarget = null; // "x,y,z"
let breakProg = 0;
let breakCd = 0; // MC 6-tick blok-arasi bekleme
let lastSpaceT = 0; // çift-Space uçma takibi (MC)
const DOUBLE_SPACE_MS = 300;
function hideBreakBar() {
  breakTarget = null; breakProg = 0;
  document.getElementById('breakBar')?.classList.add('hidden');
  try { effects?.hideCrack(); } catch {}
}
function faceFromYaw() {
  const lx = -Math.sin(player.yaw), lz = -Math.cos(player.yaw);
  return Math.abs(lx) > Math.abs(lz) ? (lx > 0 ? 3 : 2) : (lz > 0 ? 1 : 0);
}
function heldToolId() { return inventory ? inventory.selectedToolId() : 0; }
// Blok fiziği kancası: her setBlock (koyma/kırma/komut/su/fizik) burayı besler.
// getSafe: yüklenmemiş chunk = -1 (katı sayılır, boşluğa akma yok).
function simGet(x, y, z) {
  if (!chunkManager) return -1;
  const v = chunkManager.getBlockOrUnknown(x, y, z);
  return v === null ? -1 : v;
}
function handleBlockEdit(x, y, z) {
  fallSim.pushColumn(x, y, z);
  const id = chunkManager.getBlock(x, y, z);
  // Çit kapısı kırıldığında eski yön kaydını temizle
  if (!BLOCKS[id]?.gate) gateMap.delete(tkey(x, y, z));
  if (id !== 197) ladderMap.delete(tkey(x, y, z));
  // Sıvı kuyruğu koruması: FluidSim kendi yazımlarında 6 komşuyu tekrar kuyruğa dökmesin!
  if (!fluidSim.suppressed) fluidSim.pushNeighbors(x, y, z);
  // Lav ışığını güncel tut: 87 oldu/çıktı (kova, sim dönüşümü, TNT deligi)
  try { trackLava(x, y, z, id); } catch {}
  // Ateş efekti: 86'ya dönüştüğünde spawn et, çıktığında temizle
  try {
    const k = tkey(x, y, z);
    const wasLight = lightBlockMap.has(k);
    const isLight = isLightBlock(id);
    if (isLight) lightBlockMap.set(k, id);
    else lightBlockMap.delete(k);
    if (wasLight !== isLight) {
      updateTorchLights();
      const ccx = Math.floor(x / 16), ccz = Math.floor(z / 16);
      for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) chunkManager.enqueueMesh(ccx + dx, ccz + dz);
    }
    if (id === 86) effects?.attachFire(x, y, z);
    else effects?.detachFire(x, y, z);
  } catch {}
  // Sandık: yerleşim/yıkım/komut/TNT hangi yoldan olursa olsun çift senkronu tek darboğazdan akar.
  // getBlockOrUnknown null (yüklenmemiş) ise dokunma; böylece kayıtlı sandık yanlışlıkla silinmez.
  try {
    if (typeof chunkManager.getBlockOrUnknown !== 'function' || chunkManager.getBlockOrUnknown(x, y, z) !== null) {
      syncChest(x, y, z);
    }
  } catch {}
  // Destek kırılması süpürmesi (merdiven / duvar meşalesi / duvar tabelası düşer)
  try { popUnsupportedSupports(x, y, z); } catch {}
}
// Yanar tablosu: odun, yaprak, tahta, yün, terrakota (MC)
const FLAMMABLE = new Set([
  5, 7, 6, 65, 68, 66, 69, 67, 70,
  28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43, // yünler
  44, 45, 46, 47, 48, 49, 50, 51, 52, 53, 54, 55, 56, 57, 58, 59, 60, // terrakotalar
]);
// Alevin desteği: altı katı blok (veya herhangi komşu katı/yanıcı) yoksa alev asılsız havadır ve söner.
function fireSupportedAt(getB, x, y, z) {
  const solidBelow = (id) => {
    if (!id) return false;
    const b = BLOCKS[id];
    if (!b) return false;
    return !b.saydam && !b.door; // cam/door/yaprak/su saydam; bunlara alev oturmaz
  };
  const sideOk = (id) => {
    if (!id) return false;
    if (FLAMMABLE.has(id)) return true; // komşu yanıcı yeter
    const b = BLOCKS[id];
    return b && !b.saydam && !b.door; // komşu katı blok yeter
  };
  if (solidBelow(getB(x, y - 1, z))) return true;
  const nbs = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, 0, 1], [0, 0, -1]];
  for (const [dx, dy, dz] of nbs) {
    if (sideOk(getB(x + dx, y + dy, z + dz))) return true;
  }
  return false;
}

// Ateş yayılma / sönme zamanlayıcısı (MC-lite): 1.6sn'de bir kontrol
let fireTickAcc = 0;
function updateFire(dt) {
  fireTickAcc += dt;
  if (fireTickAcc < 1.6) return;
  fireTickAcc = 0;
  if (!chunkManager || !effects) return;
  const snapshot = [...effects.fires];
  const nbs = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
  for (const f of snapshot) {
    // Ateş hücresinde hâlâ 86 var mı?
    if (chunkManager.getBlock(f.x, f.y, f.z) !== 86) { effects.detachFire(f.x, f.y, f.z); continue; }
    // Su komşusu veya desteksiz (havada kalmış) → sön
    let watery = false;
    for (const [dx, dy, dz] of nbs) { if (getBlock(f.x + dx, f.y + dy, f.z + dz) === 16) { watery = true; break; } }
    const supported = fireSupportedAt(getBlock, f.x, f.y, f.z);
    if (watery || !supported || f.age > 22) {
      chunkManager.setBlock(f.x, f.y, f.z, 0);
      effects?.burst(f.x, f.y, f.z, 3, 4);
      continue;
    }
    // YAYILMA YOK — alev her zaman çakmak ve çelik ile konduğu yerde kalır (kullanıcı isteği).
  }
}
function simHooks() {
  return {
    getBlock: simGet,
    setBlock: (x, y, z, id) => chunkManager.setBlock(x, y, z, id),
    isLoaded: (x, y, z) => {
      try { return chunkManager.chunks.has(Math.floor(x / 16) + ',' + Math.floor(z / 16)); }
      catch { return false; }
    },
    scene,
    tileMaterial: (id) => fallTileMaterial(id),
    // MC: meşaleye inen kum/çakıl eşya olur, MEŞALE YERİNDE KALIR (çiftlikler buna güvenir)
    onTorchCrush: (x, y, z, id) => {
      effects?.spawnDrop(id, x, y, z);
    },
    spawnDrop: (id, x, y, z) => effects?.spawnDrop(id, x, y, z),
    // Lav yanıcı bloğa değdi -> ateş çıkar (MC)
    onLavaTouch: (x, y, z, id) => {
      try {
        if (!FLAMMABLE.has(id)) return;
        if (getBlock(x, y + 1, z) !== 0) return; // ateş üstte doğar
        igniteFireAt(x, y + 1, z, false); // çakmak/çelik harcanmaz
      } catch {}
    },
  };
}
// Düşen kum/çakıl görseli: blok dokulu malzeme (dokubaşı önbellekli)
const fallTileMatCache = {};
function fallTileMaterial(id) {
  if (!fallTileMatCache[id]) {
    const b = BLOCKS[id];
    const texName = b.all ?? b.side;
    const rect = atlas?.uvMap?.[texName] || atlas?.uvMap?.['stone'];
    const src = atlas.canvas;
    const c = document.createElement('canvas'); c.width = c.height = 16;
    const g = c.getContext('2d');
    g.imageSmoothingEnabled = false;
    g.drawImage(src, rect.u0 * src.width, (1 - rect.v1) * src.height,
      (rect.u1 - rect.u0) * src.width, (rect.v1 - rect.v0) * src.height, 0, 0, 16, 16);
    const t = new THREE.CanvasTexture(c);
    t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter;
    t.colorSpace = THREE.SRGBColorSpace;
    fallTileMatCache[id] = new THREE.MeshLambertMaterial({ map: t });
  }
  return fallTileMatCache[id];
}
// Yüz-bazlı malzeme (primed TNT vb.: üst/alt yüz kendi doğru dokusuyla görünür)
const fallFaceMatCache = {};
function fallFaceMaterial(id, dir) {
  const key = id + ':' + dir;
  if (!fallFaceMatCache[key]) {
    const b = BLOCKS[id];
    if (!b) return fallTileMaterial(id);
    const texName = dir === 'py' ? b.top : dir === 'ny' ? b.bottom : (b.all ?? b.side);
    const rect = atlas?.uvMap?.[texName] || atlas?.uvMap?.['stone'];
    const src = atlas.canvas;
    const c = document.createElement('canvas'); c.width = c.height = 16;
    const g = c.getContext('2d');
    g.imageSmoothingEnabled = false;
    g.drawImage(src, rect.u0 * src.width, (1 - rect.v1) * src.height,
      (rect.u1 - rect.u0) * src.width, (rect.v1 - rect.v0) * src.height, 0, 0, 16, 16);
    const T = { oak_leaves: '#77AB2F', birch_leaves: '#80A755', spruce_leaves: '#619961', grass_block_top: '#91BD59', water_still: '#3F76E4' }[texName];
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
    // Primed blink emissive'i için bağımsız instance (shared cache değil)
    fallFaceMatCache[key] = new THREE.MeshLambertMaterial({ map: t, emissive: 0xffffff, emissiveIntensity: 0 });
  }
  return fallFaceMatCache[key];
}
// MC düşüm tablosu — kırılma ve TNT patlaması paylaşır.
// Çakıl: MC 1.21.1 — %10 çakmak, %90 çakılın kendisi (Silk Touch yok).
function spawnBlockDrop(id, x, y, z) {
  // Ekin üstünde kalan blok (tarla kırılınca üstteki ekin) vb.: ekinse hasat düşümü, değilse blok düşümü
  try {
    if (cropInfoOf(id)) {
      for (const d of cropDropsFor(id)) {
        for (let i = 0; i < d.count; i++) effects?.spawnDrop(d.id, x, y, z, null, d.kind || 'item');
      }
      return;
    }
    dropBlockLoot(id, x, y, z);
  } catch {}
}
function dropBlockLoot(realId, x, y, z, tool = heldToolId()) {
  const info = breakInfo(realId, tool);
  if (!info.drops) return;
  if (realId === 16 || realId === 86) return; // su/ateş hiçbir zaman eşya olmaz
  if (realId === BUCKET_BLOCK_ID) { effects?.spawnDrop(139, x, y, z, null, 'item'); return; } // kova bloğu -> kova eşyası (MC)
  if (realId === 1 || realId === 18) effects?.spawnDrop(2, x, y, z); // toprak
  else if (realId === 3) effects?.spawnDrop(4, x, y, z); // kırık taş
  else if (realId === 11) effects?.spawnDrop(101, x, y, z, null, 'item'); // kömür
  else if (realId === 12) effects?.spawnDrop(105, x, y, z, null, 'item'); // ham demir
  else if (realId === 23) effects?.spawnDrop(106, x, y, z, null, 'item'); // ham altın
  else if (realId === 13) effects?.spawnDrop(104, x, y, z, null, 'item'); // elmas
  else if (realId === 75) { for (let i = 0; i < 4 + Math.floor(Math.random() * 2); i++) effects?.spawnDrop(133, x, y, z, null, 'item'); } // lapis: 4-5 (MC: 4-9, sadeleştirme 4-5)
  else if (realId === 77) { for (let i = 0; i < 4 + Math.floor(Math.random() * 2); i++) effects?.spawnDrop(134, x, y, z, null, 'item'); } // redstone: 4-5
  else if (realId === 79) effects?.spawnDrop(135, x, y, z, null, 'item'); // zümrüt
  else if (realId === 81) { for (let i = 0; i < 2 + Math.floor(Math.random() * 2); i++) effects?.spawnDrop(137, x, y, z, null, 'item'); } // bakır cevheri: 2-3 ham bakır
  else if (realId === 24) effects?.spawnDrop(22, x, y, z); // yanık fırın -> sönmüş fırın
  else if (BLOCKS[realId]?.door) { const db = BLOCKS[realId].doorTop ? realId - 1 : realId; effects?.spawnDrop(db, x, y, z); } // kapı: hangi yarı kırılırsa kırılsın yalnızca 1 eşya düşer (MC 1.21.1)
  else if (realId === 15) { const flint = Math.random() < 0.1; effects?.spawnDrop(flint ? 130 : 15, x, y, z, null, flint ? 'item' : 'block'); }
  else if (realId === SHORT_GRASS_ID) { if (Math.random() < 0.125) effects?.spawnDrop(338, x, y, z, null, 'item'); } // Yabani Çimen: %12.5 Buğday Tohumu
  else if (isFarmlandId(realId)) { effects?.spawnDrop(2, x, y, z, null, 'block'); } // Tarla kırılınca Toprak düşer (MC)
  else if (isCropId(realId)) {
    for (const d of cropDropsFor(realId)) {
      for (let i = 0; i < d.count; i++) effects?.spawnDrop(d.id, x, y, z, null, d.kind);
    }
  }
  else if (LEAF_IDS.has(realId)) {
    // Elle yaprak kırılınca %5 ilgili fidan + %2 çubuk + meşede %0.5 elma (MC 1.21.1)
    if (Math.random() < 0.05) {
      const sap = realId === 67 ? SAPLING_IDS.birch : realId === 70 ? SAPLING_IDS.spruce : SAPLING_IDS.oak;
      effects?.spawnDrop(sap, x, y, z, null, 'block');
    }
    if (Math.random() < 0.02) effects?.spawnDrop(100, x, y, z, null, 'item');
    if (realId === 6 && Math.random() < 0.005) effects?.spawnDrop(200, x, y, z, null, 'item');
  }
  else effects?.spawnDrop(realId, x, y, z); // yerden toplanır
}

// Ateşe/lava teması hasarı (hayatta kalma)
// MC 1.21.1: ateş 2 HP / 0.6sn, lav 4 HP / sn (saniyede 4 kalp)
let firePlayerTickAcc = 0;
let lavaDamageAcc = 0;
function updateFireDamage(simDt) {
  // LAV: sürekli hasar (MC: 4 HP/sn = 0.5sn'de 2 kalp)
  lavaDamageAcc += simDt;
  if (lavaDamageAcc >= 0.5) {
    lavaDamageAcc = 0;
    if (chunkManager && !player.dead && GAMEMODE === 'survival') {
      const lf = getBlock(Math.floor(player.pos.x), Math.floor(player.pos.y + 0.4), Math.floor(player.pos.z));
      const lh = getBlock(Math.floor(player.pos.x), Math.floor(player.pos.y + 1.4), Math.floor(player.pos.z));
      if (fluidTypeOf(lf) === FLUID_LAVA || fluidTypeOf(lh) === FLUID_LAVA) {
        damage(2, t('subtitle.ignite'));
      }
    }
  }
  // ATEŞ: 0.6sn'de 2 HP
  firePlayerTickAcc += simDt;
  if (firePlayerTickAcc < 0.6) return;
  firePlayerTickAcc = 0;
  if (!chunkManager || player.dead || GAMEMODE !== 'survival') return;
  const p1 = getBlock(Math.floor(player.pos.x), Math.floor(player.pos.y + 0.2), Math.floor(player.pos.z));
  const p2 = getBlock(Math.floor(player.pos.x), Math.floor(player.pos.y + 1.2), Math.floor(player.pos.z));
  if (p1 === 86 || p2 === 86) damage(2, t('msg.fire'));
}
function breakInstant(hit) {
  // Sıvılar hayatta kalmada kırılamaz (MC: su/lav madencilikle alınmaz, kova ile alınır).
  // Yaratıcıda ise MC gibi kaldırılabilir.
  if (isFluid(hit.id)) {
    if (GAMEMODE === 'creative') {
      chunkManager.setBlock(hit.x, hit.y, hit.z, 0);
  farmingMgr.onBlockRemoved(hit.x, hit.y, hit.z);
  // Tarla/çim/toprak kırıldığında üstündeki ekin, fidan veya yabani ot da kırılıp düşsün
  try {
    const abId = chunkManager.getBlock(hit.x, hit.y + 1, hit.z);
    if (abId && (isCropId(abId) || isSaplingId(abId) || abId === SHORT_GRASS_ID)) {
      chunkManager.setBlock(hit.x, hit.y + 1, hit.z, 0);
      farmingMgr.onBlockRemoved(hit.x, hit.y + 1, hit.z);
      if (GAMEMODE === 'survival') spawnBlockDrop(abId, hit.x, hit.y + 1, hit.z);
    }
  } catch {}
      hideBreakBar();
      try { effects?.hideCrack(); } catch {}
      return;
    }
    hideBreakBar();
    try { effects?.hideCrack(); } catch {}
    return;
  }
  // Ateş (86): elle kır, düşmez, kırılması anında olur
  if (hit.id === 86) {
    chunkManager.setBlock(hit.x, hit.y, hit.z, 0);
  farmingMgr.onBlockRemoved(hit.x, hit.y, hit.z);
  // Tarla/çim/toprak kırıldığında üstündeki ekin, fidan veya yabani ot da kırılıp düşsün
  try {
    const abId = chunkManager.getBlock(hit.x, hit.y + 1, hit.z);
    if (abId && (isCropId(abId) || isSaplingId(abId) || abId === SHORT_GRASS_ID)) {
      chunkManager.setBlock(hit.x, hit.y + 1, hit.z, 0);
      farmingMgr.onBlockRemoved(hit.x, hit.y + 1, hit.z);
      if (GAMEMODE === 'survival') spawnBlockDrop(abId, hit.x, hit.y + 1, hit.z);
    }
  } catch {}
    hideBreakBar();
    try { effects?.hideCrack(); } catch {}
    return;
  }
  // Yaratıcıda anakaya dahil her şey kırılır (MC). Hayatta kalmada asla.
  if (hit.id === 10 && GAMEMODE !== 'creative') { toast(t('msg.bedrockBreak')); return; }
  const bid = chunkManager.getBlock(hit.x, hit.y, hit.z);
  const realId = bid || hit.id;
  chunkManager.setBlock(hit.x, hit.y, hit.z, 0);
  farmingMgr.onBlockRemoved(hit.x, hit.y, hit.z);
  // Tarla/çim/toprak kırıldığında üstündeki ekin, fidan veya yabani ot da kırılıp düşsün
  try {
    const abId = chunkManager.getBlock(hit.x, hit.y + 1, hit.z);
    if (abId && (isCropId(abId) || isSaplingId(abId) || abId === SHORT_GRASS_ID)) {
      chunkManager.setBlock(hit.x, hit.y + 1, hit.z, 0);
      farmingMgr.onBlockRemoved(hit.x, hit.y + 1, hit.z);
      if (GAMEMODE === 'survival') spawnBlockDrop(abId, hit.x, hit.y + 1, hit.z);
    }
  } catch {}
  trackTorch(hit.x, hit.y, hit.z, 0);
  try { popUnsupportedTorches(hit.x, hit.y, hit.z); } catch {} // desteksiz meşale düşer (MC) ışık listesinden düşer
  if (realId === 22 || realId === 24) {
    // Fırın kırılınca içi yere saçılır + sönmüş blok düşer (MC)
    try {
      const st = furnaceMgr.get(hit.x, hit.y, hit.z);
      for (const slot of [st.input, st.fuel, st.output]) {
        if (slot) {
          const sk = slot.kind || defaultKindOf(slot.id);
          for (let i = 0; i < slot.count; i++) effects?.spawnDrop(slot.id, hit.x, hit.y, hit.z, null, sk);
        }
      }
    } catch {}
    furnaceMgr.remove(hit.x, hit.y, hit.z);
    try { if (furnaceUI?.pos && furnaceUI.pos.x === hit.x && furnaceUI.pos.y === hit.y && furnaceUI.pos.z === hit.z) furnaceUI.close(); } catch {}
  }
  if (BLOCKS[realId]?.door) {
    // Kapı (Meşe, Huş, Ladin, Koyu Meşe): HANGİ yarı kırılırsa kırılsın üst + alt tek seferde komple kırılır!
    const baseY = BLOCKS[realId].doorTop ? hit.y - 1 : hit.y;
    const topY = baseY + 1;
    try {
      const topId = chunkManager.getBlock(hit.x, topY, hit.z);
      if (BLOCKS[topId]?.door) chunkManager.setBlock(hit.x, topY, hit.z, 0);
    } catch {}
    try {
      const botId = chunkManager.getBlock(hit.x, baseY, hit.z);
      if (BLOCKS[botId]?.door) chunkManager.setBlock(hit.x, baseY, hit.z, 0);
    } catch {}
    try { doorMgr.remove(hit.x, baseY, hit.z); } catch {}
    try { popUnsupportedTorches(hit.x, baseY, hit.z); } catch {}
    try { popUnsupportedTorches(hit.x, topY, hit.z); } catch {}
  } else {
    // Kapının tam altındaki destek bloğu kırıldıysa üstteki kapının her iki yarısı da otomatik kırılır (MC 1.21.1)
    try {
      const aboveId = chunkManager.getBlock(hit.x, hit.y + 1, hit.z);
      if (BLOCKS[aboveId]?.door && !BLOCKS[aboveId].doorTop) {
        const doorBaseY = hit.y + 1;
        const doorTopY = hit.y + 2;
        chunkManager.setBlock(hit.x, doorBaseY, hit.z, 0);
        const topId = chunkManager.getBlock(hit.x, doorTopY, hit.z);
        if (BLOCKS[topId]?.door) chunkManager.setBlock(hit.x, doorTopY, hit.z, 0);
        doorMgr.remove(hit.x, doorBaseY, hit.z);
        if (GAMEMODE === 'survival') effects?.spawnDrop(aboveId, hit.x, doorBaseY, hit.z);
        try { popUnsupportedTorches(hit.x, doorBaseY, hit.z); } catch {}
        try { popUnsupportedTorches(hit.x, doorTopY, hit.z); } catch {}
      }
    } catch {}
  }
  // Yatak yıkımı (16 renk): diğer yarıyı da kır, 1 ilgili renk yatak düşür
  if (BLOCKS[hit.id]?.bed) {
    const color = bedColorOfBlock(hit.id);
    const footId = bedFootIdOfColor(color);
    const headId = BED_HEAD_BY_COLOR[color] || 191;
    const bf = (bedMap.get(tkey(hit.x, hit.y, hit.z)) || 0) & 3;
    const BDIR = [[0, 1], [0, -1], [1, 0], [-1, 0]];
    const [bdx, bdz] = BDIR[bf] || [0, 1];
    const isFoot = hit.id === footId;
    const ox = isFoot ? hit.x + bdx : hit.x - bdx;
    const oz = isFoot ? hit.z + bdz : hit.z - bdz;
    const otherId = isFoot ? headId : footId;
    if (chunkManager.getBlock(ox, hit.y, oz) === otherId) {
      chunkManager.setBlock(ox, hit.y, oz, 0);
      bedMap.delete(tkey(ox, hit.y, oz));
    }
    bedMap.delete(tkey(hit.x, hit.y, hit.z));
    // Kırık yatağa respawn riskini önle: spawn noktası bu yataktaysa temizle
    try {
      if (bedSpawnPos && Math.abs(bedSpawnPos.y - (hit.y + 0.8)) < 2 &&
          Math.abs(bedSpawnPos.x - (hit.x + 0.5)) < 2 && Math.abs(bedSpawnPos.z - (hit.z + 0.5)) < 2) bedSpawnPos = null;
    } catch {}
    if (GAMEMODE === 'survival') effects?.spawnDrop(footId, hit.x, hit.y, hit.z, null, 'block');
    chunkManager.setBlock(hit.x, hit.y, hit.z, 0);
  farmingMgr.onBlockRemoved(hit.x, hit.y, hit.z);
  // Tarla/çim/toprak kırıldığında üstündeki ekin, fidan veya yabani ot da kırılıp düşsün
  try {
    const abId = chunkManager.getBlock(hit.x, hit.y + 1, hit.z);
    if (abId && (isCropId(abId) || isSaplingId(abId) || abId === SHORT_GRASS_ID)) {
      chunkManager.setBlock(hit.x, hit.y + 1, hit.z, 0);
      farmingMgr.onBlockRemoved(hit.x, hit.y + 1, hit.z);
      if (GAMEMODE === 'survival') spawnBlockDrop(abId, hit.x, hit.y + 1, hit.z);
    }
  } catch {}
    return;
  }
  if (BLOCKS[hit.id]?.stair) stairMap.delete(tkey(hit.x, hit.y, hit.z));
  if (hit.id === 168) cmdBlockMap.delete(tkey(hit.x, hit.y, hit.z));
  if (GAMEMODE === 'survival') addExhaustion(0.05);
  // Sandık yıkımı (içerik saçılımı + partneri tek'e döndürme + kayıt temizleme) artık
  // handleBlockEdit -> syncChest -> destroyChestBlock hattında, her yıkım yolunda çalışır.
  // Odun (Log) veya Yaprak (Leaf) kırıldığında yakındaki doğal yaprakları BFS çürüme kuyruğuna al (MC 1.21.1)
  if (LEAF_IDS.has(realId)) {
    const lk = tkey(hit.x, hit.y, hit.z);
    persistentLeaves.delete(lk);
    decayingLeaves.delete(lk);
    scheduleLeafDecayAround(hit.x, hit.y, hit.z, 2);
  } else if (LOG_IDS.has(realId)) {
    scheduleLeafDecayAround(hit.x, hit.y, hit.z, 5);
  }
  effects?.burst(hit.x, hit.y, hit.z, realId);
  if (GAMEMODE === 'survival' && realId !== 16 && BLOCKS[realId] && !BLOCKS[realId].secilemez) {
    const tool = heldToolId();
    if (breakInfo(realId, tool).drops) {
      dropBlockLoot(realId, hit.x, hit.y, hit.z, tool);
      const oreXp = xpForOreBlock(realId);
      if (oreXp > 0) spawnXpAt(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5, oreXp);
    }
    // Meşe yaprakları kırma -> %2.5 elma düşer (MC eğrisine yakın; yeme içkisi)
    if (realId === 6 && Math.random() < 0.025) {
      try { effects?.spawnDrop(200, hit.x, hit.y, hit.z, null, 'item'); } catch {}
    }
    // Alet yıpranması (çakmak ve çelik madencilikle yıpranmaz; MC: ateş yakınca eksilir)
    const itm = tool ? ITEMS[tool] : null;
    if (tool && itm && !itm.neverWornByMining) {
      const broke = inventory.damageHeldTool(1);
      if (broke) toast(t('msg.toolBroken'));
      renderHotbar();
    }
  }
  hideBreakBar();
  effects?.hideCrack();
}
// ===== KOVA (MC 1.21.1) =====
// Boş kova + KAYNAK su/lav -> kova dolar (MC: akan sıvı kapılamaz)
// Dolu kova -> hedef hücreye sıvı konur, kova boşalır
// Boş kova + katı blok -> kova bloğu olarak yerleştirilir (MC)
function swapHeldItem(newId) {
  const slot = inventory?.hotbar?.[inventory.sel];
  if (!slot) return;
  slot.kind = 'item';
  slot.id = newId;
  slot.count = 1;
  delete slot.dur;
}
function tryBucket(hit) {
  const sel = inventory?.selectedSlot();
  if (!sel || (sel.kind || 'item') !== 'item') return 'none';
  if (sel.id === 139) { // BOŞ KOVA: yalnızca su/lav kaynağı çeker, asla 3D blok olarak yere konulmaz!
    if (hit.fluid) {
      const info = fluidInfo(hit.id);
      if (!info) return 'none';
      if (info.l !== 0) { toast(t('msg.bucketNotSource')); return 'bucket'; } // akan sıvı kapılanmaz
      const filled = info.t === FLUID_LAVA ? 141 : 140;
      chunkManager.setBlock(hit.x, hit.y, hit.z, 0);
  farmingMgr.onBlockRemoved(hit.x, hit.y, hit.z);
  // Tarla/çim/toprak kırıldığında üstündeki ekin, fidan veya yabani ot da kırılıp düşsün
  try {
    const abId = chunkManager.getBlock(hit.x, hit.y + 1, hit.z);
    if (abId && (isCropId(abId) || isSaplingId(abId) || abId === SHORT_GRASS_ID)) {
      chunkManager.setBlock(hit.x, hit.y + 1, hit.z, 0);
      farmingMgr.onBlockRemoved(hit.x, hit.y + 1, hit.z);
      if (GAMEMODE === 'survival') spawnBlockDrop(abId, hit.x, hit.y + 1, hit.z);
    }
  } catch {} // kaynak alınır
      swapHeldItem(filled);
      try { fluidSim?.pushNeighbors(hit.x, hit.y, hit.z); } catch {}
      renderHotbar();
      return 'bucket';
    }
    return 'bucket';
  }
  if (sel.id === 140 || sel.id === 141) { // DOLU KOVA
    const fluidId = sel.id === 140 ? WATER_SOURCE_ID : LAVA_SOURCE_ID;
    const bx = hit.x + hit.nx, by = hit.y + hit.ny, bz = hit.z + hit.nz;
    if (by < MIN_Y || by > MAX_Y) return 'none';
    const cur = chunkManager.getBlock(bx, by, bz);
    if (cur !== 0 && !isFluid(cur)) { toast(t('msg.bucketNoSpace')); return 'bucket'; }
    if (playerInside(bx, by, bz)) return 'none';
    chunkManager.setBlock(bx, by, bz, fluidId);
    swapHeldItem(139);
    try { fluidSim?.pushNeighbors(bx, by, bz); } catch {}
    renderHotbar();
    return 'bucket';
  }
  return 'none';
}
// Havuç/Patates hem yemek hem tohum: tarlaya nişan alınmışsa ekim yemekten ÖNCE gelir (MC 1.21.1)
function wouldPlantNow() {
  try {
    const sel = inventory?.selectedSlot();
    if (!sel || (sel.kind || 'item') !== 'item' || ![205, 206, 338].includes(sel.id)) return false;
    const dir = new THREE.Vector3();
    camera.getWorldDirection(dir);
    const eye = player.pos.clone(); eye.y += EYE;
    const hit = raycastVoxel(eye, dir, getReach(), {});
    if (!hit || !isFarmlandId(hit.id) || hit.ny !== 1) return false;
    return chunkManager.getBlock(hit.x, hit.y + 1, hit.z) === 0;
  } catch { return false; }
}
function tryPlaceFromCross() {
  // MC gibi nişangâhtan blok koy. 'table'/'furnace' dönerse panel açıldı (tutmayı bırak).
  if (!chunkManager || player.dead) return 'none';
  const dir = new THREE.Vector3();
  camera.getWorldDirection(dir);
  const eye = player.pos.clone(); eye.y += EYE;
  // Kova eldeyken: YALNIZCA BOŞ KOVA (139) sıvıları hedefler; dolu Su/Lav kovası (140/141) katı yüzeyi hedefler ki havuz dışına taşmasın!
  const heldItem = inventory?.selectedSlot();
  const heldBucket = !!(heldItem && (heldItem.kind || 'item') === 'item' && (heldItem.id === 139 || heldItem.id === 140 || heldItem.id === 141));
  const heldEmptyBucket = !!(heldItem && (heldItem.kind || 'item') === 'item' && heldItem.id === 139);
  const hit = raycastVoxel(eye, dir, getReach(), { includeFluids: heldEmptyBucket });
  // ===== MAKAS İLE KOYUN KIRKMA (MC 1.21.1) =====
  const selSlot = inventory?.selectedSlot();
  const selKind = selSlot ? (selSlot.kind || defaultKindOf(selSlot.id)) : null;
  if (selSlot && selKind === 'item' && selSlot.id === 142 && mobMgr) {
    camera.getWorldDirection(_rayDirTmp);
    _rayEyeTmp.set(player.pos.x, player.pos.y + currentEye, player.pos.z);
    const hitSheep = mobMgr.raycastMob(_rayEyeTmp, _rayDirTmp, 4.5);
    if (hitSheep && hitSheep.type === 'sheep' && !hitSheep.sheared) {
      mobMgr.shearSheep(hitSheep, {
        spawnDrop: (id, x, y, z, kind = 'block') => effects?.spawnDrop(id, x, y, z, null, kind),
      });
      if (GAMEMODE === 'survival' && typeof selSlot.dur === 'number') {
        selSlot.dur--;
        if (selSlot.dur <= 0) inventory.hotbar[inventory.sel] = null;
        renderHotbar();
      }
      return 'sheared';
    }
  }
  // ===== HAYVAN BESLEME / ÇİFTLEŞTİRME & BEBEK BÜYÜTME (Buğday 337, Havuç 205, Patates 206, Tohum 338) =====
  if (selSlot && selKind === 'item' && (selSlot.id === 337 || selSlot.id === 205 || selSlot.id === 206 || selSlot.id === 338) && mobMgr) {
    camera.getWorldDirection(_rayDirTmp);
    _rayEyeTmp.set(player.pos.x, player.pos.y + currentEye, player.pos.z);
    const hitAnimal = mobMgr.raycastMob(_rayEyeTmp, _rayDirTmp, 4.8);
    if (hitAnimal && BREED_FOOD[hitAnimal.type]?.includes(selSlot.id)) {
      const res = mobMgr.feedMob(hitAnimal, selSlot.id, {
        onHeartFx: (hx, hy, hz) => effects?.spawnHeartParticles(hx, hy, hz, 7),
        onGrowthFx: (gx, gy, gz) => effects?.spawnBoneMealParticles(gx - 0.5, gy, gz - 0.5, 10),
      });
      if (res.fed) {
        if (GAMEMODE === 'survival') { inventory.consumeSelected(); renderHotbar(); }
        try { if (mpMgr?.active) mpMgr.sendMobEvent({ op: 'feed', netId: hitAnimal.netId, itemId: selSlot.id }); } catch {}
      }
      // Hayvan bekleme süresinde veya aşk modunda olsa bile asla "Alet yerleştiremezsin" uyarısına düşme!
      return 'fed';
    }
  }
  // ===== ÇAKMAKTAŞI VE ÇELİK İLE CREEPER ATEŞLEME (MC 1.21.1) =====
  if (selSlot && selKind === 'item' && selSlot.id === 131 && mobMgr) {
    camera.getWorldDirection(_rayDirTmp);
    _rayEyeTmp.set(player.pos.x, player.pos.y + currentEye, player.pos.z);
    const hitMobR = mobMgr.raycastMob(_rayEyeTmp, _rayDirTmp, 4.5);
    if (hitMobR && hitMobR.type === 'creeper') {
      mobMgr.igniteCreeper(hitMobR);
      consumeFlintSteelDurability();
      renderHotbar();
      return 'ignited';
    }
  }
  if (!hit) return 'none';
  // ===== ÇAPA İLE TOPRAK ÇAPALAMA (Çim/Toprak -> Tarla Arazisi 293/294, MC 1.21.1) =====
  if (selSlot && selKind === 'item' && ITEMS[selSlot.id]?.tool === 'hoe' && (hit.id === 1 || hit.id === 2)) {
    const above = chunkManager.getBlock(hit.x, hit.y + 1, hit.z);
    if (above === 0 || above === SHORT_GRASS_ID) {
      if (above === SHORT_GRASS_ID) chunkManager.setBlock(hit.x, hit.y + 1, hit.z, 0);
      farmingMgr.registerFarmland(hit.x, hit.y, hit.z, simGet, (x, y, z, id) => chunkManager.setBlock(x, y, z, id));
      if (GAMEMODE === 'survival' && typeof selSlot.dur === 'number') {
        selSlot.dur--;
        if (selSlot.dur <= 0) inventory.hotbar[inventory.sel] = null;
        renderHotbar();
      }
      return 'tilled';
    }
  }
  // ===== KEMİK TOZU (336) İLE FİDAN / EKİN BÜYÜTME (MC 1.21.1) =====
  if (selSlot && selKind === 'item' && selSlot.id === 336 && (isCropId(hit.id) || isSaplingId(hit.id))) {
    const grew = farmingMgr.applyBoneMeal(hit.x, hit.y, hit.z, simGet, (x, y, z, id) => chunkManager.setBlock(x, y, z, id));
    if (grew) {
      try { effects?.spawnBoneMealParticles(hit.x, hit.y, hit.z, 12); } catch {}
      if (GAMEMODE === 'survival') { inventory.consumeSelected(); renderHotbar(); }
      return 'bonemeal';
    }
  }
  // ===== TARLAYA EKİN EKME (Buğday Tohumu 338, Havuç 205, Patates 206 -> stage 0) =====
  if (selSlot && selKind === 'item' && isFarmlandId(hit.id) && hit.ny === 1) {
    const cropStart = selSlot.id === 338 ? 340 : selSlot.id === 205 ? 348 : selSlot.id === 206 ? 356 : 0;
    if (cropStart && chunkManager.getBlock(hit.x, hit.y + 1, hit.z) === 0) {
      if (GAMEMODE === 'survival' && !inventory.consumeSelected()) return 'none';
      chunkManager.setBlock(hit.x, hit.y + 1, hit.z, cropStart);
      farmingMgr.registerCrop(hit.x, hit.y + 1, hit.z);
      renderHotbar();
      return 'planted';
    }
  }
  // ===== MAKAS İLE BAL KABAĞI OYMA (198 -> 199 Oyulmuş Bal Kabağı, MC 1.21.1) =====
  if (selSlot && selKind === 'item' && selSlot.id === 142 && hit.id === 198) {
    const face = faceFromYaw();
    dirBlockMap.set(tkey(hit.x, hit.y, hit.z), face);
    chunkManager.setBlock(hit.x, hit.y, hit.z, 199);
    try { effects?.spawnDrop(303, hit.x, hit.y + 0.5, hit.z, null, 'item'); } catch {}
    if (GAMEMODE === 'survival' && typeof selSlot.dur === 'number') {
      selSlot.dur--;
      if (selSlot.dur <= 0) inventory.hotbar[inventory.sel] = null;
      renderHotbar();
    }
    toast(t('main.carvedPumpkin'));
    return 'sheared';
  }
  // ===== EĞİLME (SHIFT) DEĞİLKEN ETKİLEŞİMLİ BLOKLAR AÇILIR; EĞİLİRKEN ÜST ÜSTE BLOK KONULUR (MC 1.21.1) =====
  if (!player.sneaking) {
    if (hit.id === 20) { openTable(); return 'table'; } // çalışma masası
    if (hit.id === 22 || hit.id === 24) { openFurnace(hit.x, hit.y, hit.z); return 'furnace'; } // fırın
    if (BLOCKS[hit.id]?.door) { toggleDoor(hit.x, hit.y, hit.z); return 'door'; } // kapı
    if (BLOCKS[hit.id]?.gate) {
      const gk = tkey(hit.x, hit.y, hit.z);
      const gst = gateMap.get(gk) || { face: 0, open: false };
      gst.open = !gst.open;
      gateMap.set(gk, gst);
      // Çit kapısı oyuncunun tam üstüne kapatıldıysa inside-overlap istisnası ekle (fırlatma/sıkışma yok!)
      if (!gst.open) {
        const overlap = (player.pos.x + PW > hit.x && player.pos.x - PW < hit.x + 1) &&
          (player.pos.z + PW > hit.z && player.pos.z - PW < hit.z + 1) &&
          (player.pos.y + currentPlayerHeight() > hit.y && player.pos.y < hit.y + 1.5);
        if (overlap) playerInsideGates.add(gk);
      } else {
        playerInsideGates.delete(gk);
      }
      try { playFenceGate(gst.open); } catch {}
      try { window.__mp?.sendDoorState?.({ kind: 'gate', x: hit.x, y: hit.y, z: hit.z, face: (gst.face | 0) & 3, open: !!gst.open }); } catch {}
      chunkManager.enqueueMesh(Math.floor(hit.x / 16), Math.floor(hit.z / 16));
      saveAll();
      return 'door';
    }
    if (BLOCKS[hit.id]?.sign && signMgr) {
      signMgr.openEditor(hit.x, hit.y, hit.z, (signData) => {
        if (mpMgr?.active) mpMgr.sendSignUpdate(signData);
      });
      return 'table';
    }
    if (hit.id === 27) { openChest(hit.x, hit.y, hit.z, false); return 'chest'; } // sandık
    if (hit.id === 217) { openChest(hit.x, hit.y, hit.z, true); return 'chest'; } // fıçı (27 slot)
    if (hit.id === 168) { openCommandBlock(hit.x, hit.y, hit.z); return 'cmdblock'; } // komut bloğu
    if (BLOCKS[hit.id]?.bed) { trySleepInBed(hit.x, hit.y, hit.z); return 'bed'; } // yatak (16 renk)
  }
  // ===== SPAWN YUMURTASI (SAĞ TIKLA GÜVENLİ DOĞURMA + ÇOK OYUNCULU HOST SENKRONU, MC 1.21.1) =====
  if (selSlot && selKind === 'item' && ITEMS[selSlot.id]?.spawnMob && mobMgr) {
    const rawX = hit.x + hit.nx + 0.5;
    const rawY = hit.y + hit.ny + 0.05;
    const rawZ = hit.z + hit.nz + 0.5;
    const mobType = ITEMS[selSlot.id].spawnMob;
    const safe = mobMgr.findSafeSpawnPos(mobType, rawX, rawY, rawZ, hit.nx, hit.ny, hit.nz, simGet);
    if (!safe) {
      toast(t('main.spawnNoSpace'));
      return 'none';
    }
    if (mpMgr?.active && !mpMgr.isHost) {
      mpMgr.sendMobEvent({ op: 'spawn_req', type: mobType, x: safe.x, y: safe.y, z: safe.z });
    } else {
      mobMgr.summon(mobType, safe.x, safe.y, safe.z);
    }
    if (GAMEMODE === 'survival') { inventory.consumeSelected(); renderHotbar(); }
    return 'spawned';
  }
  // ===== YARIM BASAMAK BİRLEŞTİRME (aynı basamağa sağ tık -> tam blok) =====
  if (selSlot && selKind === 'block' && BLOCKS[selSlot.id]?.slab && hit.id === selSlot.id && BLOCKS[hit.id]?.fullBlock) {
    if (GAMEMODE === 'survival' && !inventory.consumeSelected()) return 'none';
    chunkManager.setBlock(hit.x, hit.y, hit.z, BLOCKS[hit.id].fullBlock);
    renderHotbar();
    return 'placed';
  }
  // TNT: elde çakmak ve çelik varken sağ tık -> ateşle (MC). Yoksa normal koyma davranışı.
  if (hit.id === 64) {
    const sel = inventory?.selectedSlot();
    if (sel && (sel.kind || 'item') === 'item' && sel.id === 131) {
      igniteTNTAt(hit.x, hit.y, hit.z);
      return 'tnt';
    }
  }
  // ===== KOVA (MC 1.21.1) =====
  if (heldBucket) {
    const r = tryBucket(hit);
    if (r !== 'none') return r;
  }
  const px = hit.x + hit.nx, py = hit.y + hit.ny, pz = hit.z + hit.nz;
  if (py < MIN_Y || py > MAX_Y) { toast(t('msg.heightLimit')); return 'none'; }
  const cur = chunkManager.getBlock(px, py, pz);
  if (cur !== 0 && !isFluid(cur) && cur !== 21) return 'none'; // hava/sıvı/meşale üstüne kurulur
  if (playerInside(px, py, pz)) return 'none';
  // Çakmak ve çelik: hedef yüzün komşusuna ateş (MC 1.21.1)
  const selFlint = inventory?.selectedSlot();
  if (selFlint && (selFlint.kind || 'item') === 'item' && selFlint.id === 131) {
    igniteFireAt(px, py, pz);
    return 'fire';
  }
  // Tabela eşyaları (327-330): blok 109 olarak yerleştirilir + ahşap türüyle 3D prizma + 4 satır düzenleme modalı açılır!
  if (selFlint && (selFlint.kind || 'item') === 'item' && ITEMS[selFlint.id]?.signWood && signMgr) {
    if (GAMEMODE === 'survival' && !inventory.consumeSelected()) return 'none';
    const wood = ITEMS[selFlint.id].signWood;
    const isWall = hit.ny === 0;
    const wallRot = hit.nz === 1 ? 0 : hit.nz === -1 ? 1 : hit.nx === 1 ? 2 : 3;
    const groundRot = ((Math.round((player.yaw / (Math.PI * 2)) * 16) % 16) + 16) % 16;
    chunkManager.setBlock(px, py, pz, 109);
    const signData = { x: px, y: py, z: pz, wood, wall: isWall, rot: isWall ? wallRot : groundRot, lines: ['', '', '', ''] };
    signMgr.setSign(px, py, pz, signData);
    if (mpMgr?.active) mpMgr.sendSignUpdate(signData);
    signMgr.openEditor(px, py, pz, (updated) => {
      if (mpMgr?.active) mpMgr.sendSignUpdate(updated);
    });
    renderHotbar();
    return 'table';
  }
  const id = selectedId();
  if (!id) {
    const sel = inventory?.selectedSlot();
    if (sel && (sel.kind || 'block') === 'item') { toast(t('msg.toolNotPlaceable')); return 'none'; }
    toast(t('msg.hotbarEmpty'));
    return 'none';
  }
  // Kapı (tüm ahşap türleri: alt ID + 1 = üst ID): hedef + üst hücreye alt/üst yarı; ikisi de boş olmalı (MC)
  if (BLOCKS[id]?.door && !BLOCKS[id].doorTop) {
    if (py + 1 > MAX_Y) { toast(t('msg.heightLimit')); return 'none'; }
    const sup = chunkManager.getBlock(px, py - 1, pz);
    const sb = BLOCKS[sup];
    if (!sup || !sb || sb.saydam) { toast(t('msg.doorNeedsBase')); return 'none'; }
    const cur2 = chunkManager.getBlock(px, py + 1, pz);
    if (cur2 !== 0 && cur2 !== 16 && cur2 !== 21) return 'none';
    if (playerInside(px, py, pz) || playerInside(px, py + 1, pz)) return 'none';
    if (GAMEMODE === 'survival' && !inventory.consumeSelected()) { toast(t('msg.noBlocks')); return 'none'; }
    chunkManager.setBlock(px, py, pz, id);
    chunkManager.setBlock(px, py + 1, pz, id + 1);
    trackTorch(px, py, pz, id);
    trackTorch(px, py + 1, pz, id + 1);
    try {
      const dst = doorMgr.get(px, py, pz);
      dst.face = faceFromYaw();
      dst.hinge = 1;
      // MC cift kapi: yandaki kapiyla ayni yone bak, mentese ters (tam duz durur)
      const ord = [[1, 0], [-1, 0], [0, 1], [0, -1]];
      for (const [dx, dz] of ord) {
        const nbId = chunkManager.getBlock(px + dx, py, pz + dz);
        if (!BLOCKS[nbId]?.door || BLOCKS[nbId].doorTop) continue;
        const nb = doorMgr.peek(px + dx, py, pz + dz);
        if (!nb) continue;
        dst.face = (nb.face | 0) & 3;
        dst.hinge = (nb.hinge < 0 ? -1 : 1) < 0 ? 1 : -1;
        break;
      }
    } catch {}
    renderHotbar();
    return 'placed';
  }
  if (BLOCKS[id]?.doorTop) { toast(t('msg.doorPlaceBottom')); return 'none'; }
  // Fidan (296-299): yalnızca Çim (1), Toprak (2) veya Tarla (293/294) üstüne dikilir
  if (isSaplingId(id)) {
    const sup = chunkManager.getBlock(px, py - 1, pz);
    if (sup !== 1 && sup !== 2 && !isFarmlandId(sup)) { toast(t('main.saplingSoil')); return 'none'; }
    if (GAMEMODE === 'survival' && !inventory.consumeSelected()) return 'none';
    chunkManager.setBlock(px, py, pz, id);
    farmingMgr.registerSapling(px, py, pz);
    renderHotbar();
    return 'placed';
  }
  // Yaratıcıda Tarla bloğu (293) doğrudan konulduğunda nem sistemine kaydet
  if (isFarmlandId(id)) {
    if (GAMEMODE === 'survival' && !inventory.consumeSelected()) return 'none';
    farmingMgr.registerFarmland(px, py, pz, simGet, (x, y, z, bid) => chunkManager.setBlock(x, y, z, bid));
    renderHotbar();
    return 'placed';
  }
  // Yatak (16 renk): 2 blok uzunluğunda (ayak oyuncuya yakın + baş bakılan yönde ileri, MC 1.21.1)
  if (BLOCKS[id]?.bedFoot) {
    const color = bedColorOfBlock(id);
    const OPP = [1, 0, 3, 2];
    const bf = OPP[faceFromYaw()] ?? 0;
    // Ayaktan başa yön (oyuncunun baktığı ileri yön): face 0:+z, 1:-z, 2:+x, 3:-x
    const BDIR = [[0, 1], [0, -1], [1, 0], [-1, 0]];
    const [bdx, bdz] = BDIR[bf] || [0, 1];
    const hx = px + bdx, hz = pz + bdz;
    const hCur = chunkManager.getBlock(hx, py, hz);
    if (hCur !== 0 && !isFluid(hCur) && hCur !== 21) { toast(t('main.bedNeeds2')); return 'none'; }
    if (playerInside(px, py, pz) || playerInside(hx, py, hz)) return 'none';
    if (GAMEMODE === 'survival' && !inventory.consumeSelected()) { toast(t('msg.noBlocks')); return 'none'; }
    const headId = BED_HEAD_BY_COLOR[color] || 191;
    const code = bf | (color << 2);
    bedMap.set(tkey(px, py, pz), code);
    bedMap.set(tkey(hx, py, hz), code);
    chunkManager.setBlock(px, py, pz, id);
    chunkManager.setBlock(hx, py, hz, headId);
    renderHotbar();
    return 'placed';
  }
  if (BLOCKS[id]?.bedHead) return 'none';
  // Duvar Merdiveni (197): yalnızca katı dikey duvar yüzeyine yerleştirilir (MC 1.21.1)
  if (id === 197) {
    const clickedSolidWall = hit.ny === 0 && hit.id && BLOCKS[hit.id] && !BLOCKS[hit.id].saydam;
    if (!clickedSolidWall) { toast(t('main.ladderWallOnly')); return 'none'; }
    const wxDir = -hit.nx, wzDir = -hit.nz;
    const lFace = wzDir === 1 ? 0 : wzDir === -1 ? 1 : wxDir === 1 ? 2 : 3;
    if (GAMEMODE === 'survival' && !inventory.consumeSelected()) { toast(t('msg.noBlocks')); return 'none'; }
    ladderMap.set(tkey(px, py, pz), lFace);
    chunkManager.setBlock(px, py, pz, 197);
    renderHotbar();
    return 'placed';
  }
  // Meşale: SADECE katı opak bloğun yan yüzüne tıklanırsa duvar meşalesi olur (Görsel 2 düzeltmesi!).
  // Yan yana meşale veya saydam bloğa tıklanırsa altı katıysa DİK yer meşalesi (facing=0) olur.
  let torchFace = 0;
  if (id === 21) {
    const clickedSolidWall = hit.ny === 0 && hit.id && BLOCKS[hit.id] && !BLOCKS[hit.id].saydam;
    if (clickedSolidWall) {
      const sx = -hit.nx, sz = -hit.nz;
      torchFace = sx === 1 ? 3 : sx === -1 ? 4 : sz === 1 ? 1 : 2;
    } else if (hit.ny >= 0) {
      const below = chunkManager.getBlock(px, py - 1, pz);
      const bb = BLOCKS[below];
      if (!below || !bb || bb.saydam) { toast(t('msg.torchNeedsBase')); return 'none'; }
      torchFace = 0;
    } else { toast(t('msg.torchWallOrFloor')); return 'none'; }
  }
  if (GAMEMODE === 'survival' && !inventory.consumeSelected()) { toast(t('msg.noBlocks')); return 'none'; }
  // Sandık yüzünü BLOĞU KOYMADAN ÖNCE kaydet (eğilirken konulan sandık birleşmez!)
  if (id === 27) {
    try {
      const cst = chestMgr.get(px, py, pz);
      cst.face = faceFromYaw();
      cst.noPair = !!player.sneaking;
    } catch {}
  }
  // Halı (206-221): yalnızca altında destekleyici katı blok veya çit varken konulabilir (MC 1.21.1)
  if (BLOCKS[id]?.carpet) {
    const belowId = chunkManager.getBlock(px, py - 1, pz);
    const bb = BLOCKS[belowId];
    if (!belowId || !bb || (bb.saydam && !bb.fence && !bb.slab && !bb.gate)) {
      toast(t('main.carpetBlock'));
      return 'none';
    }
  }
  // Çit Kapısı (147-149, 169): yerleştirme yönünü kaydet + anlık kayıt + MP senkronu
  if (BLOCKS[id]?.gate) {
    const gf = faceFromYaw();
    gateMap.set(tkey(px, py, pz), { face: gf, open: false });
    try { window.__mp?.sendDoorState?.({ kind: 'gate', x: px, y: py, z: pz, face: gf, open: false }); } catch {}
    saveAll();
  }
  // Oyulmuş Bal Kabağı (199) / Balkabağı Feneri (214): yönü kaydet + Golem yapısı kontrolü!
  if (id === 199 || id === 214) {
    dirBlockMap.set(tkey(px, py, pz), faceFromYaw());
  }
  // Merdiven yönünü bloğu koymadan önce kaydet
  if (BLOCKS[id]?.stair) {
    stairMap.set(tkey(px, py, pz), faceFromYaw());
  }
  // Oyuncunun kendi koyduğu yapraklar 'persistent' işaretlenir -> asla otomatik çürümez!
  if (LEAF_IDS.has(id)) {
    const lk = tkey(px, py, pz);
    persistentLeaves.add(lk);
    decayingLeaves.delete(lk);
  }
  chunkManager.setBlock(px, py, pz, id);
  // Tabela (Sign 200-203): 3D prizma + 4 satırlı düzenleme modalını otomatik aç + MP senkronu
  if (BLOCKS[id]?.sign && signMgr) {
    const isWall = hit.ny === 0;
    const wallRot = hit.nz === 1 ? 0 : hit.nz === -1 ? 1 : hit.nx === 1 ? 2 : 3;
    const groundRot = ((Math.round((player.yaw / (Math.PI * 2)) * 16) % 16) + 16) % 16;
    const signData = { x: px, y: py, z: pz, id, wall: isWall, rot: isWall ? wallRot : groundRot, lines: ['', '', '', ''] };
    signMgr.setSign(px, py, pz, signData);
    if (mpMgr?.active) mpMgr.sendSignUpdate(signData);
    signMgr.openEditor(px, py, pz, (updated) => {
      if (mpMgr?.active) mpMgr.sendSignUpdate(updated);
    });
    renderHotbar();
    return 'table';
  }
  // Golem Spawn Yapısı Kontrolü (MC 1.21.1 — Survival & Yaratıcı):
  if (id === 199 && mobMgr) {
    const b1 = chunkManager.getBlock(px, py - 1, pz);
    const b2 = chunkManager.getBlock(px, py - 2, pz);
    // 1) Kar Golemi: 2 Kar Bloğu (19) üst üste + Oyulmuş Bal Kabağı (223)
    if (b1 === 19 && b2 === 19) {
      chunkManager.setBlock(px, py, pz, 0);
      chunkManager.setBlock(px, py - 1, pz, 0);
      chunkManager.setBlock(px, py - 2, pz, 0);
      effects?.burst(px, py - 1, pz, 19, 16);
      mobMgr.summon('snow_golem', px + 0.5, py - 2, pz + 0.5);
      toast(t('main.snowGolemBorn'));
    } else if (b1 === 72 && b2 === 72) {
      // 2) Demir Golem: T şeklinde 4 Demir Bloğu (72) + Oyulmuş Bal Kabağı (223)
      const armsX = chunkManager.getBlock(px - 1, py - 1, pz) === 72 && chunkManager.getBlock(px + 1, py - 1, pz) === 72;
      const armsZ = chunkManager.getBlock(px, py - 1, pz - 1) === 72 && chunkManager.getBlock(px, py - 1, pz + 1) === 72;
      if (armsX || armsZ) {
        chunkManager.setBlock(px, py, pz, 0);
        chunkManager.setBlock(px, py - 1, pz, 0);
        chunkManager.setBlock(px, py - 2, pz, 0);
        if (armsX) { chunkManager.setBlock(px - 1, py - 1, pz, 0); chunkManager.setBlock(px + 1, py - 1, pz, 0); }
        else { chunkManager.setBlock(px, py - 1, pz - 1, 0); chunkManager.setBlock(px, py - 1, pz + 1, 0); }
        effects?.burst(px, py - 1, pz, 72, 20);
        mobMgr.summon('iron_golem', px + 0.5, py - 2, pz + 0.5);
        toast(t('main.ironGolemBorn'));
      }
    }
  }
  trackTorch(px, py, pz, id, torchFace);
  if (id === 22) {
    // Firin on yuzu oyuncuya bakar (MC): bakis yonunun tersi
    try {
      const lx = -Math.sin(player.yaw), lz = -Math.cos(player.yaw);
      const face = Math.abs(lx) > Math.abs(lz) ? (lx > 0 ? 3 : 2) : (lz > 0 ? 1 : 0);
      furnaceMgr.get(px, py, pz).face = face;
    } catch {}
  }
  renderHotbar();
  return 'placed';
}
// MC 1.21.1: orta tık (tekerlek düğmesi) — Yaratıcıda canlıya bakıyorsan Çağırma Yumurtası, yoksa bloğu al!
function pickBlockFromCross() {
  if (!chunkManager || player.dead) return;
  if (!inventory) return;
  const dir = new THREE.Vector3();
  camera.getWorldDirection(dir);
  const eye = player.pos.clone(); eye.y += EYE;
  // 1) Yaratıcı Modda Mob/Hayvan Orta Tık (Pick Entity -> Spawn Egg)
  if (GAMEMODE === 'creative' && mobMgr) {
    const hitMob = mobMgr.raycastMob(eye, dir, 8.0);
    if (hitMob && hitMob.type) {
      let eggId = 0;
      for (const [iid, def] of Object.entries(ITEMS)) {
        if (def.spawnMob === hitMob.type) { eggId = Number(iid); break; }
      }
      if (eggId) {
        const existingIdx = inventory.hotbar.findIndex((s) => s && (s.kind || defaultKindOf(s.id)) === 'item' && s.id === eggId);
        if (existingIdx >= 0) {
          inventory.sel = existingIdx;
        } else if (!inventory.hotbar[inventory.sel]) {
          inventory.hotbar[inventory.sel] = { kind: 'item', id: eggId, count: 64 };
        } else {
          const emptyIdx = inventory.hotbar.findIndex((s) => !s);
          if (emptyIdx >= 0) {
            inventory.hotbar[emptyIdx] = { kind: 'item', id: eggId, count: 64 };
            inventory.sel = emptyIdx;
          } else {
            inventory.hotbar[inventory.sel] = { kind: 'item', id: eggId, count: 64 };
          }
        }
        try { inventory.renderHot(); inventory.onChange(); } catch {}
        renderHotbar();
        showSelectedName();
        return;
      }
    }
  }
  const hit = raycastVoxel(eye, dir, getReach());
  if (!hit) return;
  const raw = hit.id;
  if (!BLOCKS[raw]) return; // eşya değil (donanımsal blok)
  const b = BLOCKS[raw];
  if (!b || b.secilemez || b.gizli) { toast(t('msg.pickNotPickable')); return; }
  const id = BLOCKS[raw]?.doorTop ? (raw - 1) : (raw === 24 ? 22 : raw); // tüm kapı üstleri→alt kapı, yanan fırın→fırın
  const sel = inventory.sel;
  const sameKindBlock = (s) => s && (s.kind || defaultKindOf(s.id)) === 'block' && s.id === id;
  if (GAMEMODE === 'creative') {
    // Yaratıcı: seçili slota 64'lüğüne koy (MC: ücretsiz alır)
    inventory.hotbar[sel] = { kind: 'block', id, count: 64 };
    try { inventory.renderHot(); inventory.onChange(); } catch {}
    renderHotbar();
    showSelectedName();
    return;
  }
  // Hayatta kalma: önce hotbar'da, yoksa çantada ara; bulursan swap ile seçili slota al
  const hotIdx = inventory.hotbar.findIndex(sameKindBlock);
  if (hotIdx >= 0) {
    if (hotIdx !== sel) {
      const tmp = inventory.hotbar[sel];
      inventory.hotbar[sel] = inventory.hotbar[hotIdx];
      inventory.hotbar[hotIdx] = tmp;
    }
    try { inventory.renderHot(); inventory.onChange(); } catch {}
    renderHotbar();
    showSelectedName();
    return;
  }
  const mainIdx = inventory.main.findIndex(sameKindBlock);
  if (mainIdx >= 0) {
    const tmp = inventory.hotbar[sel];
    inventory.hotbar[sel] = inventory.main[mainIdx];
    inventory.main[mainIdx] = tmp;
    try { inventory.renderHot(); inventory.onChange(); } catch {}
    renderHotbar();
    showSelectedName();
    return;
  }
  toast(t('msg.pickNotInInventory'));
}
function tryBreakFromCross() {
  // Creative basılı-tut kırma için (survival zaten mouseL+progress ile kırıyor)
  if (!chunkManager || player.dead || GAMEMODE !== 'creative') return;
  const dir = new THREE.Vector3();
  camera.getWorldDirection(dir);
  const eye = player.pos.clone(); eye.y += EYE;
  const hit = raycastVoxel(eye, dir, getReach());
  if (hit) breakInstant(hit);
}
// MC 1.21.1 Kritik Vuruş koşulu (Sprint aktifken de çalışır!):
// Havada + aşağı düşerken (vel.y < -0.5), suda/lavda/merdivende değilken ve körlük yokken 1.5x hasar + partikül!
function isCriticalHit() {
  return !player.onGround && !player.flying && player.vel.y < -0.5
    && !player.inWater && !player.inLava
    && !onLadder(player.pos.x, player.pos.y, player.pos.z)
    && !statusEffects.has('blindness');
}

document.addEventListener('mousedown', (e) => {
  if (!locked || !chunkManager || player.dead || IS_SPECTATOR) return;
  if (inventory?.isOpen || chat?.isOpen) return;
  if (craftTable?.isOpen || furnaceUI?.isOpen) return;
  if (e.button === 0) {
    fpHand?.triggerSwing();
    const crit = isCriticalHit();
    // Önce mob vuruş kontrolü (MC 1.21.1 savaş sistemi)
    if (mobMgr) {
      camera.getWorldDirection(_rayDirTmp);
      _rayEyeTmp.set(player.pos.x, player.pos.y + currentEye, player.pos.z);
      const hitMob = mobMgr.raycastMob(_rayEyeTmp, _rayDirTmp, 4.5);
      if (hitMob) {
        const slot = inventory ? inventory.selectedSlot() : null;
        const itemDef = (slot && slot.kind === 'item') ? ITEMS[slot.id] : null;
        let dmg = 1;
        if (itemDef?.tool === 'sword') dmg = [0, 4, 5, 6, 7][itemDef.tier] || 4;
        else if (itemDef?.tool === 'axe') dmg = [0, 3, 4, 5, 6][itemDef.tier] || 3;
        else if (itemDef?.tool === 'pickaxe') dmg = [0, 2, 3, 4, 5][itemDef.tier] || 2;
        else if (itemDef?.tool === 'shovel') dmg = 2;
        dmg += statusEffects.levelOf('strength') * 3;
        dmg = Math.max(0.5, dmg - statusEffects.levelOf('weakness') * 2);
        if (crit) dmg = Math.round(dmg * 1.5 * 2) / 2;
        if (mpMgr?.active && !mpMgr.isHost) {
          // Client -> Host'a otoriter mob vuruş paketi gönder
          mpMgr.sendMobEvent({ op: 'hit', netId: hitMob.netId, dmg, kx: _rayDirTmp.x, kz: _rayDirTmp.z, crit, sprinting: !!player.sprinting });
          hitMob.hurtTimer = 0.28;
          try { playHit(); } catch {}
          if (crit) {
            const cx = hitMob.pos.x, cy = hitMob.pos.y + hitMob.spec.height * 0.65, cz = hitMob.pos.z;
            effects?.spawnCritParticles(cx, cy, cz);
            mpMgr.sendCrit(cx, cy, cz);
          }
          return;
        }
        const didHit = mobMgr.hitMob(hitMob, dmg, _rayDirTmp, {
          spawnDrop: (id, x, y, z, kind = 'item') => effects?.spawnDrop(id, x, y, z, null, kind),
          onMobKill: (m) => { const xp = xpForMobKill(m); if (xp > 0) spawnXpAt(m.pos.x, m.pos.y + 0.5, m.pos.z, xp); },
        }, { sprinting: !!player.sprinting });
        if (didHit && crit) {
          const cx = hitMob.pos.x, cy = hitMob.pos.y + hitMob.spec.height * 0.65, cz = hitMob.pos.z;
          effects?.spawnCritParticles(cx, cy, cz);
          if (mpMgr?.active) mpMgr.sendCrit(cx, cy, cz);
        }
        return;
      }
    }
    // Çok Oyunculu PvP vuruş kontrolü (dengeli knockback + MC 1.21.1 kritik vuruş)
    if (mpMgr && mpMgr.active) {
      camera.getWorldDirection(_rayDirTmp);
      _rayEyeTmp.set(player.pos.x, player.pos.y + currentEye, player.pos.z);
      const slot = inventory ? inventory.selectedSlot() : null;
      const itemDef = (slot && slot.kind === 'item') ? ITEMS[slot.id] : null;
      let dmg = 1;
      if (itemDef?.tool === 'sword') dmg = [0, 4, 5, 6, 7][itemDef.tier] || 4;
      else if (itemDef?.tool === 'axe') dmg = [0, 3, 4, 5, 6][itemDef.tier] || 3;
      else if (itemDef?.tool === 'pickaxe') dmg = [0, 2, 3, 4, 5][itemDef.tier] || 2;
      else if (itemDef?.tool === 'shovel') dmg = 2;
      dmg += statusEffects.levelOf('strength') * 3;
      dmg = Math.max(0.5, dmg - statusEffects.levelOf('weakness') * 2);
      if (crit) dmg = Math.round(dmg * 1.5 * 2) / 2;
      const pvpRes = mpMgr.raycastAndHit(_rayEyeTmp, _rayDirTmp, 4.5, dmg, { crit, sprinting: !!player.sprinting });
      if (pvpRes) {
        try { playHit(); } catch {}
        if (crit && pvpRes.pos) effects?.spawnCritParticles(pvpRes.pos.x, pvpRes.pos.y, pvpRes.pos.z);
        return;
      }
    }
    if (GAMEMODE === 'creative') {
      const dir = new THREE.Vector3();
      camera.getWorldDirection(dir);
      const eye = player.pos.clone(); eye.y += EYE;
      const hit = raycastVoxel(eye, dir, getReach());
      if (hit) breakInstant(hit);
      mouseL = true; creativeBreakCd = CREATIVE_BREAK_INTERVAL; // basılı tutunca sürekli kır (MC)
    }
    else { mouseL = true; breakTarget = null; breakProg = 0; }
  } else if (e.button === 2) {
    // 0) MC 1.21.1 YAY (364) GERME & KALKAN (339) BLOKLAMA (Ana El önceliği)
    const selR = inventory?.selectedSlot();
    const selRK = selR ? (selR.kind || defaultKindOf(selR.id)) : null;
    if (selR && selRK === 'item' && selR.id === 364) {
      if (GAMEMODE === 'creative' || inventory?.hasItem(222, 'item')) {
        player.bowCharging = true;
        player.bowCharge = 0;
        player.bowSlotIdx = inventory.sel;
        player.bowFromOffhand = false;
        mouseR = true;
        return;
      } else {
        toast(t('main.noArrows'));
        return;
      }
    }
    if (selR && selRK === 'item' && selR.id === 339) {
      if (player.shieldDisableT <= 0) {
        player.blocking = true;
        mouseR = true;
      } else {
        toast(t('main.shieldDisabledCd', Math.ceil(player.shieldDisableT)));
      }
      return;
    }
    // 1) ÖNCELİK: Elde hayvan yemi (Buğday/Havuç/Patates/Tohum) varken hayvana nişan alındıysa ÖNCE hayvanı besle!
    if (selR && selRK === 'item' && (selR.id === 337 || selR.id === 205 || selR.id === 206 || selR.id === 338) && mobMgr) {
      camera.getWorldDirection(_rayDirTmp);
      _rayEyeTmp.set(player.pos.x, player.pos.y + currentEye, player.pos.z);
      const hitA = mobMgr.raycastMob(_rayEyeTmp, _rayDirTmp, 4.8);
      if (hitA && BREED_FOOD[hitA.type]?.includes(selR.id)) {
        const res = mobMgr.feedMob(hitA, selR.id, {
          onHeartFx: (hx, hy, hz) => effects?.spawnHeartParticles(hx, hy, hz, 7),
          onGrowthFx: (gx, gy, gz) => effects?.spawnBoneMealParticles(gx - 0.5, gy, gz - 0.5, 10),
        });
        if (res.fed) {
          if (GAMEMODE === 'survival') { inventory.consumeSelected(); renderHotbar(); }
          try { if (mpMgr?.active) mpMgr.sendMobEvent({ op: 'feed', netId: hitA.netId, itemId: selR.id }); } catch {}
        }
        fpHand?.triggerSwing();
        mouseR = false;
        return;
      }
    }
    // 1.5) EKİM ÖNCELİĞİ: Havuç/Patates eldeyken tarlaya bakılıyorsa önce ek, yeme sonra (MC 1.21.1)
    if (wouldPlantNow()) {
      const rp = tryPlaceFromCross();
      if (rp === 'planted') { fpHand?.triggerSwing(); mouseR = false; return; }
    }
    // 2) MC 1.21.1: eldeki yemek -> sağ tık BASILI tutarak 1.6sn ye; erken bırakılırsa iptal olur!
    if (startEating(false)) { mouseR = true; return; }
    // 3) MC 1.21.1: Ender İncisi (tek tık) & Kartopu (tık + basılı tutarak seri atış)
    const thr = tryRightClickThrowable();
    if (thr === 'pearl' || thr === 'pearl_cd') { mouseR = false; return; }
    if (thr === 'snowball' || thr === 'snowball_cd') { mouseR = true; placeCd = 0.18; return; }
    // 4) MC: sağ basılı tutunca sürekli koy — ilk bloğu hemen koy, gerisi döngüde
    const r = tryPlaceFromCross();
    if (r && r !== 'none') {
      fpHand?.triggerSwing();
      if (r === 'table' || r === 'furnace' || r === 'door' || r === 'chest' || r === 'bucket' || r === 'fire' || r === 'bed' || r === 'sheared' || r === 'cmdblock' || r === 'ignited' || r === 'fed' || r === 'tilled' || r === 'bonemeal' || r === 'planted') { mouseR = false; return; }
      mouseR = true; placeCd = r === 'spawned' ? 0.16 : PLACE_INTERVAL;
      return;
    }
    // 5) SOL EL (OFFHAND) SAĞ TIK FALLBACK (Ana elde geçerli etkileşim yoksa sol eli kullan: Kalkan / Yay / Yemek / Blok-Meşale!)
    const off = inventory?.offhand;
    if (off && off.id) {
      const offK = off.kind || defaultKindOf(off.id);
      if (offK === 'item' && off.id === 339) {
        if (player.shieldDisableT <= 0) { player.blocking = true; mouseR = true; }
        else toast(t('main.shieldDisabledCd', Math.ceil(player.shieldDisableT)));
        return;
      }
      if (offK === 'item' && off.id === 364) {
        if (GAMEMODE === 'creative' || inventory?.hasItem(222, 'item')) {
          player.bowCharging = true;
          player.bowCharge = 0;
          player.bowSlotIdx = -1;
          player.bowFromOffhand = true;
          mouseR = true;
        } else toast(t('main.noArrows'));
        return;
      }
      if (offK === 'item' && ITEMS[off.id]?.food) {
        if (startEating(true)) { mouseR = true; return; }
      }
      if (offK === 'block' && BLOCKS[off.id]) {
        // Geçici olarak aktif hotbar ile sol eli takas edip tryPlaceFromCross çalıştır, sonra geri takas et!
        const prevMain = inventory.hotbar[inventory.sel];
        inventory.hotbar[inventory.sel] = inventory.offhand;
        const ro = tryPlaceFromCross();
        inventory.offhand = inventory.hotbar[inventory.sel];
        inventory.hotbar[inventory.sel] = prevMain;
        inventory.renderOffhandSlot?.();
        renderHotbar();
        if (ro && ro !== 'none') {
          fpHand?.triggerSwing();
          mouseR = false;
          return;
        }
      }
    }
    mouseR = true; placeCd = PLACE_INTERVAL;
  } else if (e.button === 1) {
    // Orta tık (tekerlek): baktığın bloğu elindeki slota al (MC "pick block")
    e.preventDefault();
    cancelEating();
    pickBlockFromCross();
  }
});
// ===== FIRLATILABİLİR EŞYALAR: ENDER İNCİSİ (300) & KARTOPU (302) =====
const playerProjectiles = [];
let pearlCooldown = 0;
let snowballCooldown = 0;
function clearPlayerProjectiles() {
  for (const p of playerProjectiles) {
    try { scene.remove(p.mesh); p.mesh.geometry?.dispose?.(); p.mesh.material?.dispose?.(); } catch {}
  }
  playerProjectiles.length = 0;
}
function throwProjectile(type) {
  if (!chunkManager || player.dead) return false;
  if (type === 'ender_pearl') {
    if (pearlCooldown > 0) return false;
    pearlCooldown = 0.85;
  } else if (type === 'snowball') {
    if (snowballCooldown > 0) return false;
    snowballCooldown = 0.18;
  } else return false;

  const dir = new THREE.Vector3();
  camera.getWorldDirection(dir);
  const start = new THREE.Vector3(player.pos.x, player.pos.y + EYE - 0.1, player.pos.z).addScaledVector(dir, 0.55);
  const geo = type === 'ender_pearl' ? new THREE.SphereGeometry(0.14, 10, 8) : new THREE.BoxGeometry(0.18, 0.18, 0.18);
  const mat = type === 'ender_pearl'
    ? new THREE.MeshBasicMaterial({ color: 0x18b8a8 })
    : new THREE.MeshLambertMaterial({ color: 0xf4fbff });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.copy(start);
  scene.add(mesh);

  const speed = type === 'ender_pearl' ? 24 : 25;
  const vel = dir.clone().multiplyScalar(speed);
  vel.y += 1.6;
  playerProjectiles.push({ type, mesh, pos: start, vel, life: 6.0 });

  if (GAMEMODE === 'survival') {
    inventory?.consumeSelected();
    renderHotbar();
  }
  fpHand?.triggerSwing();
  try { playBowShoot(); } catch {}
  return true;
}
function updatePlayerProjectiles(dt) {
  if (pearlCooldown > 0) pearlCooldown = Math.max(0, pearlCooldown - dt);
  if (snowballCooldown > 0) snowballCooldown = Math.max(0, snowballCooldown - dt);
  if (!playerProjectiles.length || !chunkManager) return;

  for (let i = playerProjectiles.length - 1; i >= 0; i--) {
    const p = playerProjectiles[i];
    p.life -= dt;
    p.vel.y -= 18 * dt;

    // Alt adımlarla tünel geçişini engelle
    const steps = 3;
    const subDt = dt / steps;
    let hitPos = null;
    let hitMob = null;
    let hitPeer = null;
    for (let s = 0; s < steps; s++) {
      const prev = p.pos.clone();
      p.pos.addScaledVector(p.vel, subDt);
      if (solidAt(p.pos.x, p.pos.y, p.pos.z)) {
        hitPos = prev;
        break;
      }
      if (mobMgr) {
        for (const m of mobMgr.mobs) {
          if (m.dead) continue;
          const dx = p.pos.x - m.pos.x, dz = p.pos.z - m.pos.z;
          const r = m.spec.radius + 0.25;
          if (dx * dx + dz * dz <= r * r && p.pos.y >= m.pos.y && p.pos.y <= m.pos.y + m.spec.height) {
            hitMob = m;
            hitPos = prev;
            break;
          }
        }
        if (hitMob) break;
      }
      if (p.type === 'snowball' && mpMgr?.active && mpMgr.peers.size) {
        for (const peer of mpMgr.peers.values()) {
          if (peer.isDead || peer.gamemode === 'creative' || peer.gamemode === 'spectator') continue;
          const dx = p.pos.x - peer.pos.x, dz = p.pos.z - peer.pos.z;
          if (dx * dx + dz * dz <= 0.48 * 0.48 && p.pos.y >= peer.pos.y && p.pos.y <= peer.pos.y + 1.85) {
            hitPeer = peer;
            hitPos = prev;
            break;
          }
        }
        if (hitPeer) break;
      }
    }
    p.mesh.position.copy(p.pos);
    p.mesh.rotation.x += dt * 10;
    p.mesh.rotation.y += dt * 8;

    if (hitPos || p.life <= 0) {
      if (hitPos) {
        if (p.type === 'ender_pearl') {
          let tx = hitPos.x, ty = Math.max(MIN_Y + 2, hitPos.y), tz = hitPos.z;
          // Güvenli yüzeye hizala (blok içine sıkışmasın)
          let guard = 0;
          while (collides(tx, ty, tz) && guard < 4) { ty += 0.55; guard++; }
          player.pos.set(tx, ty, tz);
          player.vel.set(0, 0, 0);
          player.fallStartY = ty;
          effects?.spawnEnderParticles(tx, ty + 0.4, tz, 28);
          try { playHit(); } catch {}
          if (GAMEMODE === 'survival' && !player.dead && !IS_SPECTATOR) {
            damagePlayer(5, 'Ender İncisi');
          }
        } else if (p.type === 'snowball') {
          effects?.spawnSnowParticles(p.pos.x, p.pos.y, p.pos.z, 12);
          if (hitMob && mobMgr) {
            mobMgr.hitMob(hitMob, 0.01, { x: p.vel.x, z: p.vel.z }, {
              spawnDrop: (id, x, y, z, kind) => effects?.spawnDrop(id, x, y, z, null, kind),
            });
          } else if (hitPeer && mpMgr?.active) {
            mpMgr.hitPeer(hitPeer, 0.01, p.vel, { kbMul: 5.2, ky: 3.8 });
            try { playHit(); } catch {}
          }
        }
      }
      try { scene.remove(p.mesh); p.mesh.geometry?.dispose?.(); p.mesh.material?.dispose?.(); } catch {}
      playerProjectiles.splice(i, 1);
    }
  }
}

// İlk sağ tık basışında (mousedown) fırlatma/yeme/yerleştirme
function tryRightClickThrowable() {
  const sel = inventory?.selectedSlot();
  if (!sel || (sel.kind || defaultKindOf(sel.id)) !== 'item') return null;
  if (sel.id === 300) return throwProjectile('ender_pearl') ? 'pearl' : 'pearl_cd';
  if (sel.id === 302) return throwProjectile('snowball') ? 'snowball' : 'snowball_cd';
  return null;
}

function releaseBow() {
  if (!player.bowCharging || !arrowMgr) {
    player.bowCharging = false;
    player.bowCharge = 0;
    return;
  }
  const charge = Math.min(1, player.bowCharge);
  const fromOff = !!player.bowFromOffhand;
  player.bowCharging = false;
  player.bowCharge = 0;
  if (charge < 0.15) return; // Çok kısa basışta ok fırlatma (MC 1.21.1)

  if (GAMEMODE === 'survival') {
    if (!inventory?.consumeItem(222, 'item')) return;
    const bowSlot = fromOff ? inventory.offhand : inventory.selectedSlot();
    if (bowSlot && bowSlot.id === 364) {
      bowSlot.dur = (typeof bowSlot.dur === 'number' ? bowSlot.dur : (ITEMS[364]?.maxDur || 384)) - 1;
      if (bowSlot.dur <= 0) {
        if (fromOff) inventory.offhand = null;
        else inventory.hotbar[inventory.sel] = null;
        toast(t('main.bowBroken'));
      }
    }
    try { inventory.renderHot(); inventory.renderOffhandSlot?.(); } catch {}
    renderHotbar();
  }

  const dir = new THREE.Vector3();
  camera.getWorldDirection(dir);
  const start = new THREE.Vector3(player.pos.x, player.pos.y + currentEye - 0.08, player.pos.z).addScaledVector(dir, 0.52);
  // MC 1.21.1 hız & hasar formülü: tam germe = ~36 blk/sn, 9-10 hasar + kritik!
  const power = Math.min(1, (charge * charge + charge * 2) / 3);
  const speed = 10 + power * 28;
  const crit = charge >= 0.96;
  const dmg = crit ? (9 + (Math.random() < 0.5 ? 1 : 0)) : Math.max(2, Math.round(1 + power * 6));
  const vel = { x: dir.x * speed, y: dir.y * speed + 1.2, z: dir.z * speed };

  const spawnedArrow = arrowMgr.spawnArrow(start, vel, {
    crit,
    damage: dmg,
    canPickup: true, // MC: oyuncunun oku her modda toplanabilir (yaratıcıda envantere eklenmez)
    fromPlayer: true,
    ownerName: getPlayerName(),
  });
  try { playBowShoot(); } catch {}
  if (mpMgr?.active) {
    mpMgr.sendArrow({
      x: start.x, y: start.y, z: start.z,
      vx: vel.x, vy: vel.y, vz: vel.z,
      crit, dmg,
      netId: getPlayerName() + ':' + spawnedArrow.netId,
      canPickup: true,
    });
  }
}

document.addEventListener('mouseup', (e) => {
  if (e.button === 0) { mouseL = false; hideBreakBar(); }
  if (e.button === 2) {
    if (player.bowCharging) releaseBow();
    player.blocking = false;
    mouseR = false;
    placeCd = 0;
    cancelEating();
  }
});

let subtitleT;
// MC altyazıları (oyun ayarı): kritik seslerde kısa satır gösterir
function showSubtitle(key) {
  try {
    if (!window.gameSettings?.subtitles) return;
    const el = document.getElementById('subtitleLine');
    if (!el) return;
    el.textContent = t(key);
    el.classList.remove('hidden');
    clearTimeout(subtitleT);
    subtitleT = setTimeout(() => el.classList.add('hidden'), 2200);
  } catch {}
}
function toast(msg) {
  selNameEl.textContent = msg;
  selNameEl.classList.remove('hidden');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => { selNameEl.textContent = ''; selNameEl.classList.add('hidden'); }, 1500);
}

// ============ DÖNGÜ ============
const coordsEl = document.getElementById('coords');
const fpsEl = document.getElementById('fps');
const seedEl = document.getElementById('seedInfo');
let last = performance.now(), fpsAcc = 0, fpsN = 0, fpsT = 0;
const perfAcc = { ms: 0, max: 0, n: 0 };

const _skyNightCol = new THREE.Color(0x070b18);
const _skyDayCol = new THREE.Color(0x87ceeb);
const _nvSkyTint = new THREE.Color(0x52689a);
const _skyCurCol = new THREE.Color();
const _rayDirTmp = new THREE.Vector3();
const _rayEyeTmp = new THREE.Vector3();

let cameraStepOffset = 0;
let localBodyYaw = 0;
let rafId = null;

function lerpAngleShort(a, b, t) {
  let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * Math.min(1, t);
}

function animate() {
  if (!animating || !worldReady) { rafId = null; return; }
  rafId = requestAnimationFrame(animate);
  const now = performance.now();
  // FPS sınırı (oyun ayarı): kare çok kısaysa bu kareyi atla — MC "maxFramerate" hissi
  const fpsCap = +(window.gameSettings?.fpsLimit) || 0; // 0 = sınırsız
  if (fpsCap > 0 && now - last < 1000 / fpsCap - 0.5) return;
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;

  const paused = isPaused();
  if (paused && !wasPaused) { try { saveAll(); } catch {} } // duraklatmada otomatik kayit (MC)
  wasPaused = paused;
  const simDt = paused ? 0 : dt;
  // Paneller açıkken dünya ve yerçekimi durmaz; sadece WASD/Space girişi kilitlidir (uyurken hareket tamamen kilitli)
  if (!sleepState && worldReady && !player.dead) {
    movePlayer(simDt, locked && !anyOverlay());
  }

  if (chunkManager) {
    chunkManager.updateStreaming(player.pos.x, player.pos.z);
    // Normal ve düz dünyada başlangıç hayvanlarını doğal olarak doğur (gündüz)
    if (mobMgr && (timeOfDay < 12542 || timeOfDay > 23460)) {
      try { mobMgr.spawnInitialWildlife({ playerPos: player.pos, getBlock: simGet }); } catch {}
    }
    chunkManager.processQueues();
    chunkManager.processSaves(1);
  }
  const targetEye = sleepState ? 0.32 : (player.swimming ? EYE_SWIM : ((player.sneaking && !player.flying) ? EYE_SNEAK : EYE));
  currentEye += (targetEye - currentEye) * Math.min(1, dt * 15);
  // Yumuşak basamak/merdiven kamera geçişi (cameraStepOffset -> 0 sönümleme)
  if (Math.abs(cameraStepOffset) > 0.0005) cameraStepOffset *= Math.exp(-dt * 18);
  else cameraStepOffset = 0;
  const smoothEyeY = player.pos.y + currentEye + cameraStepOffset;
  if (sleepState) {
    // MC 1.21.1 yatağa yatma kamera açısı (yastık üstünden hafif yukarı bakış)
    camera.position.set(sleepState.bx + 0.5, sleepState.by + 0.85, sleepState.bz + 0.5);
    camera.rotation.set(0.32, sleepState.yaw, 0);
    if (localPlayerModel) localPlayerModel.root.visible = false;
  } else if (cameraMode === 0) {
    camera.position.set(player.pos.x, smoothEyeY, player.pos.z);
    camera.rotation.set(player.pitch, player.yaw, 0);
    camera.rotation.z = hurtCamTilt(); // MC 1.21.1 hurt tilt (1. şahıs eli ayrı sahnede, etkilenmez)
    if (localPlayerModel) localPlayerModel.root.visible = false;
  } else {
    // MC 1.21.1 3. Şahıs Kamera (1: Arka, 2: Ön) + Duvar/Blok Raycast Çarpışma Kontrolü
    const headX = player.pos.x, headY = smoothEyeY, headZ = player.pos.z;
    const cosP = Math.cos(player.pitch), sinP = Math.sin(player.pitch);
    const sinY = Math.sin(player.yaw), cosY = Math.cos(player.yaw);
    // Oyuncunun baktığı ileri birim vektör
    const fwdX = -sinY * cosP, fwdY = sinP, fwdZ = -cosY * cosP;
    const sign = cameraMode === 1 ? -1 : 1; // 1: arkaya (-fwd), 2: öne (+fwd)
    const camDir = new THREE.Vector3(fwdX * sign, fwdY * sign, fwdZ * sign).normalize();
    const maxCamDist = 4.0;
    let targetCamDist = maxCamDist;
    if (chunkManager) {
      const origin = new THREE.Vector3(headX, headY, headZ);
      const hitCam = raycastVoxel(origin, camDir, maxCamDist);
      if (hitCam) {
        const hx = hitCam.x + 0.5 - headX, hy = hitCam.y + 0.5 - headY, hz = hitCam.z + 0.5 - headZ;
        const proj = hx * camDir.x + hy * camDir.y + hz * camDir.z;
        targetCamDist = Math.max(0.55, Math.min(maxCamDist, proj - 0.65));
      }
    }
    // Duvara çarpınca anında çekil, duvar açılınca yumuşakça uzaklaş (sıfır kamera sıçraması!)
    if (targetCamDist < smoothCamDist) smoothCamDist = targetCamDist;
    else smoothCamDist += (targetCamDist - smoothCamDist) * Math.min(1, dt * 10);
    const camDist = smoothCamDist;
    camera.position.set(headX + camDir.x * camDist, headY + camDir.y * camDist, headZ + camDir.z * camDist);
    if (cameraMode === 1) {
      camera.rotation.set(player.pitch, player.yaw, 0);
    camera.rotation.z = hurtCamTilt(); // MC 1.21.1 hurt tilt (1. şahıs eli ayrı sahnede, etkilenmez)
    } else {
      camera.lookAt(headX, headY, headZ);
    }

    // Yerel 3D Oyuncu Modelini Güncelle & Animasyonla
    const m = ensureLocalPlayerModel();
    const hiddenByEffect = statusEffects.has('invisibility') || IS_SPECTATOR;
    // Ölümde: devrilme animasyonu (~0.9 sn) boyunca görünür, bitince poof ile yok olur
    const deathAnimating = player.dead && (player.deathAnimT || 0) < 1;
    m.root.visible = !hiddenByEffect && (!player.dead || deathAnimating);
    if (m.root.visible) {
      const moveDX = player.pos.x - localPrevX, moveDZ = player.pos.z - localPrevZ;
      const moveSpd = Math.hypot(moveDX, moveDZ) / Math.max(0.001, dt);
      if (fpHand?.swinging || mouseL) localSwingT = 0.25;

      const sel = inventory ? inventory.selectedSlot() : null;
      const selId = sel ? sel.id : 0;
      const selKind = sel ? (sel.kind || defaultKindOf(sel.id)) : '';
      const hKey = selId ? `${selKind}:${selId}` : '';
      if (hKey !== localHeldKey) {
        localHeldKey = hKey;
        m.setHeldItem(selId, selKind);
      }
      const off = inventory ? inventory.offhand : null;
      const offId = off ? off.id : 0;
      const offKind = off ? (off.kind || defaultKindOf(off.id)) : '';
      const oKey = offId ? `${offKind}:${offId}` : '';
      if (oKey !== localOffKey) {
        localOffKey = oKey;
        m.setOffhandItem?.(offId, offKind);
      }
      m.setArmor(getEquippedArmorIds());
      m.setHurt(playerHurtFlashT > 0 || (player.dead && (player.deathAnimT || 0) < 0.35));

      const rig = {
        x: player.pos.x,
        y: player.pos.y,
        z: player.pos.z,
        lookYaw: player.yaw,
        bodyYaw: localBodyYaw,
        pitch: player.pitch || 0,
        moveDX,
        moveDZ,
        moveSpd,
        vy: player.vel.y,
        sneaking: !!player.sneaking,
        sprinting: !!player.sprinting,
        inWater: !!player.inWater,
        swimming: !!player.swimming,
        onGround: !!player.onGround,
        swinging: localSwingT > 0 || !!fpHand?.swinging || !!mouseL,
        swingT: localSwingT,
        blocking: !!player.blocking,
        bowCharge: player.bowCharging ? (player.bowCharge || 0) : 0,
        walkPhase: localWalkPhase,
        limbAmp: m._limbAmp || 0,
        hasHeld: !!localHeldKey,
      };
      updatePlayerRig(m, rig, dt);
      localBodyYaw = rig.bodyYaw;
      localWalkPhase = rig.walkPhase;
      m._limbAmp = rig.limbAmp;
      localSwingT = rig.swingT;
      if (player.dead) {
        // MC 1.21.1 ölüm devrilmesi: ~0.9 sn içinde yana 90° (rig z'yi sıfırlar, üstüne yazıyoruz)
        const ang = deathEase01(player.deathAnimT || 0) * (Math.PI / 2);
        m.root.rotation.z = -ang;
        m.root.position.y += Math.sin(ang) * 0.35; // pivot kaldırması: uzuvlar yerin altına gömülmez
      }
    }
  }
  localPrevX = player.pos.x;
  localPrevZ = player.pos.z;

  // FOV yumuşak geçiş (sprint/uçma ile FOV artışı)
  const fovLerp = Math.min(1, dt * 10);
  currentFov += (targetFov - currentFov) * fovLerp;
  camera.fov = currentFov;
  camera.updateProjectionMatrix();

  // Uçma animasyonu: yaratıcı modda uçarken yumuşak süzülme ve yaylanma animasyonu
  if (player.flying && GAMEMODE === 'creative' && locked) {
    flyBobPhase += dt * 3.5;
    const flyBob = Math.sin(flyBobPhase) * 0.035;
    if (flyTransitionY > 0) {
      flyTransitionY = Math.max(0, flyTransitionY - dt * 1.2);
    }
    camera.position.y += flyBob + flyTransitionY;
  }

  // Koşma (sprint): kamera sarsılmaz, yumuşak FOV geçişi ile hız hissi sağlanır
  // Ölümde MC 1.21.1: kamera yana hafifçe eğilir (roll), ölüm ekranı açıkken sabitlenir
  if (player.dead) camera.rotation.z += -0.42 * deathEase01(player.deathAnimT || 0);
  // ---- gün döngüsü (/time): zaman akar, güneş/ay/yıldız senkron ----
  // Zaman: normal hız + host senkronundan gelen yumuşak düzeltme (slew), kısa sürede söner
  timeOfDay = (timeOfDay + (simDt * 24000) / DAY_LENGTH_S + timeSlew * simDt) % 24000;
  if (timeOfDay < 0) timeOfDay += 24000;
  timeSlew *= Math.exp(-2.5 * simDt);
  if (Math.abs(timeSlew) < 0.05) timeSlew = 0;
  {
    const ang = ((timeOfDay - 6000) / 24000) * Math.PI * 2; // öğle=0
    const elev = Math.cos(ang); // 1 öğle, -1 gece
    const dayF = Math.max(0, Math.min(1, (elev + 0.25) / 1.25));
    const nv = statusEffects.nightVisionFactor();
    _skyCurCol.copy(_skyNightCol).lerp(_skyDayCol, dayF);
    if (nv > 0) {
      // MC 1.21.1 Gece Görüşü: gece sisi & gökyüzünü koyu siyahtan aydınlık mavi-gümüş tona çeker
      _skyCurCol.lerp(_nvSkyTint, nv * (1 - dayF) * 0.65);
    }
    scene.background = _skyCurCol;
    if (scene.fog) scene.fog.color.copy(_skyCurCol);
    const gamma = Math.max(0, Math.min(1, ((window.gameSettings?.brightness ?? 55) / 100)));
    const gammaBoost = 0.22 + gamma * 0.48;
    sun.intensity = Math.max(0.14 + 1.08 * dayF, 0.95 * nv);
    hemi.intensity = Math.max(0.45 + 0.65 * dayF + gammaBoost * 0.35, 1.45 * nv);
    if (nv > 0) {
      hemi.color.setHex(0xeef5ff);
      hemi.groundColor.setHex(0xa8c6b2);
    } else {
      hemi.color.setHex(0xe4f1ff);
      hemi.groundColor.setHex(0x839678);
    }
    // FPS göstergesi (ayarlardan açılıp kapatılabilir)
    if (dt > 0) {
      animate._fpsAcc = (animate._fpsAcc || 0) + dt;
      animate._fpsFrames = (animate._fpsFrames || 0) + 1;
      if (animate._fpsAcc >= 0.35) {
        const fpsEl = document.getElementById('fpsCounter');
        const showFps = !!window.gameSettings?.showFps;
        if (fpsEl) {
          fpsEl.classList.toggle('hidden', !showFps);
          if (showFps) {
            const fps = Math.round(animate._fpsFrames / animate._fpsAcc);
            const ms = Math.round((animate._fpsAcc / animate._fpsFrames) * 1000);
            fpsEl.textContent = `${fps} FPS (${ms} ms)`;
          }
        }
        animate._fpsAcc = 0;
        animate._fpsFrames = 0;
      }
    }
    sun.color.setHSL(0.12, 0.5, 0.5 + 0.5 * dayF);
    const R = 80;
    sun.position.set(player.pos.x + Math.sin(ang) * R, player.pos.y + Math.max(elev, -0.3) * R + 20, player.pos.z + 20);
    sun.target.position.set(player.pos.x, player.pos.y - 10, player.pos.z);
    sky?.update(ang, dayF, camera.position);
  }
  // ---- su altı (MC gibi: yoğun mavi fog + perde) ----
  {
    const headY = player.pos.y + currentEye;
    const headBid = chunkManager ? getBlock(Math.floor(camera.position.x), Math.floor(headY), Math.floor(camera.position.z)) : 0;
    const uw = fluidTypeOf(headBid) === FLUID_WATER;
    if (uw !== headUnderwater) {
      headUnderwater = uw;
      document.getElementById('waterOverlay')?.classList.toggle('hidden', !uw);
    }
    // Su altı oksijen & boğulma sistemi (MC 1.21.1: 300 tick / 15 sn, bitince 1 sn'de 1 kalp hasar)
    if (GAMEMODE === 'survival' && !player.dead) {
      if (uw && !statusEffects.has('water_breathing')) {
        player.oxygen = Math.max(0, player.oxygen - 20 * simDt);
        if (player.oxygen <= 0) {
          player.drownTimer = (player.drownTimer || 0) + simDt;
          if (player.drownTimer >= 1.0) {
            player.drownTimer = 0;
            damage(2, t('msg.drowned'));
          }
        }
      } else {
        player.drownTimer = 0;
        if (player.oxygen < 300) {
          // Sudan çıkınca baloncuklar normal/hızlı şekilde dolar (MC: saniyede ~5-10 balon)
          player.oxygen = Math.min(300, player.oxygen + 300 * simDt);
        }
      }
      updateBubbles();
    } else {
      player.oxygen = 300;
      player.drownTimer = 0;
      updateBubbles();
    }
    if (uw) {
      scene.fog.color.copy(WATER_FOG);
      scene.fog.near = 1;
      scene.fog.far = 14;
      scene.background = WATER_FOG;
    } else {
      const rd = (window.gameSettings && typeof window.gameSettings.renderDistance === 'number') ? window.gameSettings.renderDistance : RENDER_DISTANCE;
      scene.fog.near = rd * 16 * 0.45;
      scene.fog.far = rd * 16 * 0.95;
    }
  }
  clouds.children.forEach(c => {
    c.position.x += simDt * 0.7;
    if (c.position.x > player.pos.x + 90) c.position.x = player.pos.x - 90;
    if (c.position.x < player.pos.x - 90) c.position.x = player.pos.x + 90;
    if (c.position.z > player.pos.z + 90) c.position.z = player.pos.z - 90;
    if (c.position.z < player.pos.z - 90) c.position.z = player.pos.z + 90;
    c.position.y = 185 + (c.id % 7);
  });

  if (border) {
    const b = border.update(simDt, player.pos.x, player.pos.z);
    document.body.classList.toggle('at-border', b.dist < 16);
    const bw = document.getElementById('borderWarn');
    if (bw) bw.classList.toggle('hidden', b.dist >= 16);
    if (b.dist < 16) coordsEl.style.color = '#ff8080';
    else coordsEl.style.color = '';
  }

  if (locked && chunkManager && !player.dead) {
    camera.getWorldDirection(_rayDirTmp);
    _rayEyeTmp.set(player.pos.x, player.pos.y + currentEye, player.pos.z);
    const hit = raycastVoxel(_rayEyeTmp, _rayDirTmp, getReach());
    if (hit && !DBG_NOHIGHLIGHT && SHOW_SELECTION) {
      highlight.visible = true;
      if (hit.id === 21) {
        // Meşale ince direk: seçim kutusu da küçük (MC hissi)
        highlight.scale.set(0.25, 0.7, 0.25);
        highlight.position.set(hit.x + 0.5, hit.y + 0.35, hit.z + 0.5);
      } else {
        highlight.scale.set(1, 1, 1);
        highlight.position.set(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5);
      }
    }
    else highlight.visible = false;
    // MC: sağ basılı sürekli koyma veya Kartopu seri fırlatma (yaratıcı + hayatta kalma). Masa/fırın açılırsa tutmayı bırak.
    if (mouseR && !anyOverlay() && !player.eating) {
      const selR = inventory?.selectedSlot();
      if (selR && (selR.kind || defaultKindOf(selR.id)) === 'item' && selR.id === 302) {
        if (snowballCooldown <= 0) throwProjectile('snowball');
      } else {
        placeCd -= dt;
        if (placeCd <= 0) {
          const r = tryPlaceFromCross();
          if (r === 'table' || r === 'furnace' || r === 'door' || r === 'chest') mouseR = false;
          else placeCd = PLACE_INTERVAL;
          // survival'da blok bittiyse spam yapma: bir süre bekle
          if (r === 'none' && GAMEMODE === 'survival' && !selectedId()) placeCd = 0.5;
        }
      }
    }
    // MC: creative sol basılı sürekli kırma (neredeyse anında)
    if (mouseL && GAMEMODE === 'creative' && !anyOverlay()) {
      creativeBreakCd -= dt;
      if (creativeBreakCd <= 0) {
        if (hit) breakInstant(hit);
        creativeBreakCd = CREATIVE_BREAK_INTERVAL;
      }
    }
    // survival basılı-tut kırma (alet hızı + hasat kuralı)
    const bar = document.getElementById('breakBar');
    const fill = document.getElementById('breakFill');
    if (mouseL && GAMEMODE === 'survival') {
      if (!hit) { hideBreakBar(); }
      else {
        const key = hit.x + ',' + hit.y + ',' + hit.z;
        if (breakTarget !== key) { breakTarget = key; breakProg = 0; breakCd = 0.3; }
        const baseNeed = BREAK_TIME[hit.id] ?? 1;
        if (!isFinite(baseNeed)) { toast(t('msg.bedrockBreak')); mouseL = false; hideBreakBar(); }
        else {
          // Alet çarpanı (MC): doğru alet hızlı, yanlış alet 3.33x, yumuşak el hızı
          const tool = heldToolId();
          const info = breakInfo(hit.id, tool);
          const need = baseNeed * (info.timeMult || 1);
          let gate = true;
          if (breakCd > 0) { breakCd -= dt; if (need > 0.05) gate = false; }
          const hasteMul = 1 + statusEffects.levelOf('haste') * 0.2;
          if (gate) breakProg += (dt * hasteMul) / need;
          bar?.classList.remove('hidden');
          if (fill) fill.style.width = Math.min(100, breakProg * 100) + '%';
          effects?.crack(hit.x, hit.y, hit.z, breakProg);
          // hedef değiştiyse güncel id ile kır
          const cur = chunkManager.getBlock(hit.x, hit.y, hit.z);
          if (!cur) { hideBreakBar(); }
          else if (breakProg >= 1) { breakInstant({ ...hit, id: cur }); renderHotbar(); }
        }
      }
    } else if (!mouseL) { bar?.classList.add('hidden'); }
  } else { highlight.visible = false; if (!mouseL) document.getElementById('breakBar')?.classList.add('hidden'); }

  coordsEl.textContent = `${player.pos.x.toFixed(1)}, ${player.pos.y.toFixed(1)}, ${player.pos.z.toFixed(1)}`;
  // Su animasyonu: şerit dokuda kare adımı (32 kare; durgun 2fps, akan 4fps) — tek texture offset'i, remesh yok
  try {
    const tNow = performance.now() / 1000;
    // ~100 ms/kare (2 MC tick); v ekseni alttan başlar -> kare 0 en üsttedir
    for (const wm of [matWaterStill, matWaterFlow]) {
      const tx = wm?.map;
      if (!tx) continue;
      const n = tx.userData.frames || 1;
      if (n > 1) tx.offset.y = 1 - (Math.floor(tNow * 10) % n + 1) / n;
    }
  } catch {}
  // efektler: partikül + düşen eşya (iki modda da yerden toplanır, MC gibi)
  effects?.update(simDt, new THREE.Vector3(player.pos.x, player.pos.y + 1, player.pos.z),
    !player.dead,
    (id, kind, dur) => {
      const k = kind || defaultKindOf(id);
      const ok = inventory ? inventory.addItem(id, 1, k, (typeof dur === 'number') ? dur : null) : false;
      if (ok) { renderHotbar(); try { furnaceUI?.renderAll(); } catch {} }
      return ok;
    });
  // Fırın tick (0.2sn birikimli): eritme + yakıt
  furnTickAcc += simDt;
  if (furnTickAcc > 0.2 && chunkManager && furnaceMgr) {
    const acc = furnTickAcc; furnTickAcc = 0;
    try {
      const dirty = furnaceMgr.tick(acc, (x, y, z) => {
        try {
          const cx = Math.floor(x / 16), cz = Math.floor(z / 16);
          return chunkManager.chunks.has(cx + ',' + cz);
        } catch { return true; }
      });
      if (dirty && furnaceUI?.isOpen) furnaceUI.renderAll();
      if (dirty) furnDirty = true;
      // Yanma geçişi (sönmüş<->yanık): blok takası + remesh (MC yanık fırın ağzı)
      try {
        const swaps = furnaceMgr.litSwaps || [];
        furnaceMgr.litSwaps = [];
        for (const sw of swaps) {
          const cur = chunkManager.getBlock(sw.x, sw.y, sw.z);
          if (sw.lit && cur === 22) chunkManager.setBlock(sw.x, sw.y, sw.z, 24);
          else if (!sw.lit && cur === 24) chunkManager.setBlock(sw.x, sw.y, sw.z, 22);
        }
      } catch {}
    } catch {}
  }
  // Kum/çakıl yerçekimi: MC fiziğiyle düşen-varlık (16 blok/sn², limit 39.2)
  if (chunkManager && fallSim.size) {
    if (!paused) { try { fallSim.update(dt, simHooks()); } catch {} }
  }
  // TNT: primed varlıklar (fitil + fizik) — patlama yıkımı blast dayanıklılığa göre
  if (chunkManager && tntSim.size) {
    if (!paused) { try { tntSim.update(dt, tntHooks()); } catch (e) { console.warn('TNT tick hatası:', e); } }
  }
  // Ateş: yayılma/sönme + oyuncu hasarı
  if (chunkManager) {
    if (!paused) { try { updateFire(simDt); } catch {} }
    try { updateFireDamage(simDt); } catch {}
    try { updateEating(simDt); } catch {}
    try { updateHungerTick(simDt); } catch {}
  }
  // Patlama flaş ışıkları: hızlı sönüm
  if (flashLights.length) {
    for (let i = flashLights.length - 1; i >= 0; i--) {
      const f = flashLights[i];
      f.life -= dt;
      f.L.intensity = Math.max(0, f.life / 0.6) * 220;
      if (f.life <= 0) { try { scene.remove(f.L); f.L.dispose?.(); } catch {} flashLights.splice(i, 1); }
    }
  }
  // Sıvı dolgusu: su 4 tick/sn, lav 2 tick/sn (MC tick rate), bütçeli
  if (chunkManager && fluidSim.size) {
    try { fluidSim.step(simDt, simHooks()); } catch (e) { console.warn('Sivi tick hatasi:', e); }
  }
  // gölge kısması: SADECE güneş hücresi değişince / 10sn periyot.
  // (Mesh sayacına bağlanmaz: streaming sırasında her kare 2x çizim biter.)
  frameNo++;
  // meşale ışıkları: 0.4sn'de bir en yakınlara ata (her kare tarama yok)
  torchScanT += dt;
  if (torchScanT > 0.4) { torchScanT = 0; try { updateTorchLights(); } catch {} }
  if (chunkManager) {
    const cell = `${Math.floor(player.pos.x / 8)},${Math.floor(player.pos.y / 8)},${Math.floor(player.pos.z / 8)}`;
    if (cell !== lastShadowCell || frameNo % 600 === 0) {
      lastShadowCell = cell;
      renderer.shadowMap.needsUpdate = true;
    }
  }
  // ?debug=perf: kare süresi + kuyruk derinlikleri
  perfAcc.ms += dt * 1000;
  if (dt * 1000 > perfAcc.max) perfAcc.max = dt * 1000;
  perfAcc.n++;
  fpsAcc += 1 / Math.max(dt, 1e-4); fpsN++; fpsT += dt;
  if (fpsT > 0.5) {
    const fps = Math.round(fpsAcc / fpsN);
    const cc = chunkManager ? chunkManager.chunks.size : 0;
    const q = chunkManager ? chunkManager.genQueue.length + chunkManager.meshQueue.size : 0;
    const sq = chunkManager ? chunkManager.saveQueue.size : 0;
    fpsEl.textContent = `${fps} (${cc}c${q ? '+' + q : ''}${sq ? ' s' + sq : ''})`;
    const pd = document.getElementById('perfDebug');
    if (pd && chunkManager) {
      pd.innerHTML = `kare: ${(perfAcc.ms / perfAcc.n).toFixed(1)}ms avg / ${perfAcc.max.toFixed(0)}ms max<br>` +
        `chunk: ${cc} | üret-kuyruğu: ${chunkManager.genQueue.length} | mesh-kuyruğu: ${chunkManager.meshQueue.size} | kayıt-kuyruğu: ${sq}<br>` +
        `drawcall: ${renderer.info.render.calls} | üçgen: ${(renderer.info.render.triangles / 1000).toFixed(0)}k`;
    }
    fpsAcc = 0; fpsN = 0; fpsT = 0;
    perfAcc.ms = 0; perfAcc.max = 0; perfAcc.n = 0;
  }

  // MC 1.21.1 Otomatik Yaprak Çürümesi: 4 Hz kuyruk işleme (kare başına max 8 yaprak -> sıfır FPS düşüşü!)
  if (chunkManager && !paused && decayingLeaves.size > 0 && !(mpMgr?.active && !mpMgr.isHost)) {
    lastLeafDecayCheck += dt;
    if (lastLeafDecayCheck >= 0.25) {
      lastLeafDecayCheck = 0;
      const now = Date.now();
      let budget = 8;
      for (const [k, decayTime] of decayingLeaves.entries()) {
        if (now < decayTime) continue;
        decayingLeaves.delete(k);
        if (persistentLeaves.has(k)) continue;
        const [bx, by, bz] = k.split(',').map(Number);
        const bid = chunkManager.getBlock(bx, by, bz);
        if (!LEAF_IDS.has(bid)) continue;
        // 6 blok BFS içinde hâlâ bir kütük (Log) varsa çürütme!
        if (hasNearbyLog(bx, by, bz, LEAF_DECAY_MAX_DIST)) continue;
        // Doğal çürüme: bloğu kaldır (MP'de otomatik tüm istemcilere yayınlanır) + partikül + MC drop oranları
        chunkManager.setBlock(bx, by, bz, 0);
        effects?.burst(bx, by, bz, bid, 5);
        if (GAMEMODE === 'survival') {
          if (Math.random() < 0.025) {
            const cnt = Math.random() < 0.5 ? 1 : 2;
            for (let c = 0; c < cnt; c++) effects?.spawnDrop(100, bx, by, bz, null, 'item'); // Çubuk (%2.5)
          }
          if (bid === 6 && Math.random() < 0.015) {
            effects?.spawnDrop(200, bx, by, bz, null, 'item'); // Meşe yaprağından Elma (%1.5)
          }
          if (Math.random() < 0.05) {
            const sap = bid === 67 ? SAPLING_IDS.birch : bid === 70 ? SAPLING_IDS.spruce : SAPLING_IDS.oak;
            effects?.spawnDrop(sap, bx, by, bz, null, 'block'); // Doğal yaprak çürümesinden %5 Fidan!
          }
        }
        // Komşu dış yapraklara dalga hâlinde yayıl
        scheduleLeafDecayAround(bx, by, bz, 1);
        if (--budget <= 0) break;
      }
    }
  }

  // MC 1.21.1 Tarım, Fidan & Çim Yayılması motoru (Host otoriter, 2 Hz)
  if (chunkManager && !paused && !(mpMgr?.active && !mpMgr.isHost)) {
    try {
      const isDaylight = timeOfDay < 13000 || timeOfDay > 23000;
      farmingMgr.update(simDt, {
        getBlock: simGet,
        setBlock: (x, y, z, id) => chunkManager.setBlock(x, y, z, id),
        isDaylight,
        onCropPop: (cid, x, y, z) => {
          if (GAMEMODE === 'survival') spawnBlockDrop(cid, x, y, z);
        },
      });
    } catch {}
  }

  // Fırlatılan Ender İncisi & Kartopu güncellemesi
  if (chunkManager && !paused) {
    try { updatePlayerProjectiles(simDt); } catch {}
  }

  // Gece Mob Sistemi: Zombi, İskelet, Creeper, Örümcek güncellemesi
  if (chunkManager && mobMgr && !paused) {
    try {
      const heldSlotMob = inventory ? inventory.selectedSlot() : null;
      const heldItemIdMob = heldSlotMob && (heldSlotMob.kind || defaultKindOf(heldSlotMob.id)) === 'item' ? heldSlotMob.id : 0;
      mobMgr.update(simDt, {
        playerPos: player.pos,
        heldItemId: heldItemIdMob,
        onHeartFx: (hx, hy, hz) => effects?.spawnHeartParticles(hx, hy, hz, 6),
        onGrowthFx: (gx, gy, gz) => effects?.spawnBoneMealParticles(gx - 0.5, gy, gz - 0.5, 10),
        onBreedXp: (bx, by, bz, amount) => spawnXpAt(bx, by, bz, amount),
        // Host: bağlı tüm oyuncuların çevresinde spawn; istemcide zaten yerel spawner kapalı.
        playerCenters: [player.pos, ...(mpMgr?.active && mpMgr.isHost ? [...mpMgr.peers.values()].filter((p) => !p.isDead).map((p) => p.pos) : [])],
        timeOfDay,
        gamemode: IS_SPECTATOR ? 'creative' : GAMEMODE,
        playerDead: player.dead || IS_SPECTATOR,
        hardcore: IS_HARDCORE || DIFFICULTY === 'hard',
        getBlock: simGet,
        isNearLight: (sx, sy, sz) => {
          for (const k of torchMap.keys()) {
            const [tx, ty, tz] = k.split(',').map(Number);
            if (Math.abs(tx - sx) + Math.abs(ty - sy) + Math.abs(tz - sz) < 14) return true;
          }
          for (const k of lavaSet.keys()) {
            const [lx, ly, lz] = k.split(',').map(Number);
            if (Math.abs(lx - sx) + Math.abs(ly - sy) + Math.abs(lz - sz) < 14) return true;
          }
          for (const [k, bid] of lightBlockMap.entries()) {
            const [lx, ly, lz] = k.split(',').map(Number);
            const r = bid === 229 ? 10 : 15;
            if (Math.abs(lx - sx) + Math.abs(ly - sy) + Math.abs(lz - sz) < r) return true;
          }
          return false;
        },
        damagePlayer: (n, mobType, dOpts) => {
          const names = {}; for (const [k, sp] of Object.entries(MOB_SPECS)) names[k] = getLang() === 'en' ? (sp.adEn || sp.ad) : sp.ad;
          return damage(n, names[mobType] || mobType, dOpts);
        },
        onSkeletonArrow: (pos, vel, dmg) => {
          if (arrowMgr) {
            arrowMgr.spawnArrow(pos, vel, {
              crit: false,
              damage: dmg,
              canPickup: false, // İskelet okları yerden toplanamaz (MC 1.21.1)
              fromPlayer: false,
            });
            try { playBowShoot(); } catch {}
          }
        },
        spawnDrop: (id, x, y, z, kind = 'item') => effects?.spawnDrop(id, x, y, z, null, kind),
        onMobKill: (m) => { const xp = xpForMobKill(m); if (xp > 0) spawnXpAt(m.pos.x, m.pos.y + 0.5, m.pos.z, xp); },
        onCreeperExplode: (ex, ey, ez, power) => {
          try { explosionEffect(ex, ey, ez); } catch {}
          const r = Math.ceil(power);
          const cx0 = Math.floor(ex), cy0 = Math.floor(ey), cz0 = Math.floor(ez);
          const batch = [];
          for (let dx = -r; dx <= r; dx++) {
            for (let dy = -r; dy <= r; dy++) {
              for (let dz = -r; dz <= r; dz++) {
                if (dx * dx + dy * dy + dz * dz > power * power) continue;
                const bx = cx0 + dx, by = cy0 + dy, bz = cz0 + dz;
                const bid = chunkManager.getBlock(bx, by, bz);
                if (!bid || bid === 10 || bid === 16 || bid === 87 || bid === 98) continue;
                const blast = BLOCKS[bid]?.blast ?? 1;
                if (blast < 18) batch.push([bx, by, bz, 0]);
              }
            }
          }
          if (batch.length) {
            chunkManager.setBlocksBatch(batch);
            if (mpMgr?.active && mpMgr.isHost) {
              for (const [bx, by, bz] of batch) {
                if (mpSessionEdits.size < 12000) mpSessionEdits.set(tkey(bx, by, bz), 0);
              }
              mpMgr.sendExplosion({ cx: cx0, cy: cy0, cz: cz0, r: power, blocks: batch.map(([bx, by, bz]) => [bx, by, bz]) });
            }
          }
          // Creeper patlaması menzildeki tüm moblara/hayvanlara da hasar + knockback verir!
          mobMgr?.damageInRadius(ex, ey, ez, power * 2.2, {
            spawnDrop: (id, x, y, z, kind = 'item') => effects?.spawnDrop(id, x, y, z, null, kind),
            onMobKill: (m) => { const xp = xpForMobKill(m); if (xp > 0) spawnXpAt(m.pos.x, m.pos.y + 0.5, m.pos.z, xp); },
          });
          const d = Math.hypot(player.pos.x - ex, player.pos.y + 0.9 - ey, player.pos.z - ez);
          if (d < power * 2.2) {
            const impact = Math.max(0, 1 - d / (power * 2.2));
            const baseCreep = (IS_HARDCORE || DIFFICULTY === 'hard') ? 28 : 18;
            const dmg = Math.max(2, Math.round(impact * baseCreep));
            damage(dmg, 'Creeper', { isExplosion: true, sourcePos: { x: ex, y: ey, z: ez } });
            const inv = 1 / Math.max(0.4, d);
            player.vel.x += (player.pos.x - ex) * inv * impact * 10;
            player.vel.z += (player.pos.z - ez) * inv * impact * 10;
            player.vel.y += Math.max(2.2, impact * 6.5);
          }
        },
      });
    } catch (e) { console.warn('Mob tick hatası:', e); }
  }

  // XP Küreleri (Orb Merging + manyetik çekim + toplama)
  if (xpMgr && !paused) {
    try {
      xpMgr.update(simDt, player.pos, !player.dead && !IS_SPECTATOR, (orbId) => {
        if (mpMgr?.active) mpMgr.sendXpEvent({ op: 'pickup', id: orbId });
      });
    } catch {}
  }

  // Durum efektleri + Tekrarlayan Komut Blokları + Uyuma güncellemesi
  if (!paused) {
    updateSleep(simDt);
    if (cmdBlockMap.size && chat && chunkManager) {
      for (const [k, st] of cmdBlockMap) {
        if (st.mode !== 'repeat' || !st.cmd) continue;
        st.acc = (st.acc || 0) + simDt;
        if (st.acc >= 1.0) {
          st.acc = 0;
          const [cx, cy, cz] = k.split(',').map(Number);
          if (chunkManager.getBlock(cx, cy, cz) === 168) {
            const res = chat.runCommand(st.cmd, { x: cx, y: cy, z: cz, fromCmdBlock: true });
            st.lastOut = res?.text || '';
          }
        }
      }
    }
    statusEffects.update(simDt, {
      canvas,
      healPlayer: (n) => {
        if (GAMEMODE === 'survival' && !IS_SPECTATOR && !player.dead && player.health < 20) {
          player.health = Math.min(20, player.health + n);
          updateHearts();
        }
      },
      poisonTick: (n) => {
        if (GAMEMODE === 'survival' && !IS_SPECTATOR && !player.dead && player.health > 1) {
          player.health = Math.max(1, player.health - n);
          playerHurtFlashT = 0.22;
          updateHearts();
          hurtFlash();
        }
      },
    });
  }

  // Kalkan devre dışı sayacı & Yay germe (Bow Charge 0..1) + 3D Oklar (ArrowManager)
  if (!paused) {
    if (player.shieldDisableT > 0) player.shieldDisableT = Math.max(0, player.shieldDisableT - simDt);
    if (player.bowCharging) {
      const bowSlot = player.bowFromOffhand ? inventory?.offhand : inventory?.selectedSlot();
      if (!mouseR || !locked || anyOverlay() || !bowSlot || bowSlot.id !== 364 || (!player.bowFromOffhand && inventory?.sel !== player.bowSlotIdx)) {
        player.bowCharging = false;
        player.bowCharge = 0;
      } else {
        player.bowCharge = Math.min(1, player.bowCharge + simDt);
      }
    }
    if (player.blocking) {
      const mSlot = inventory?.selectedSlot();
      const oSlot = inventory?.offhand;
      const hasShield = (mSlot && mSlot.id === 339) || (oSlot && oSlot.id === 339);
      if (!mouseR || !locked || anyOverlay() || !hasShield || player.shieldDisableT > 0) {
        player.blocking = false;
      }
    }
    if (arrowMgr && chunkManager) {
      arrowMgr.update(simDt, {
        getBlock: simGet,
        playerPos: player.pos,
        playerHeight: currentPlayerHeight(),
        playerRadius: PW,
        mobMgr,
        mpMgr,
        onPickupArrow: (a) => {
          if (player.dead || IS_SPECTATOR) return false;
          if (GAMEMODE === 'creative') {
            // MC: yaratıcıda ok toplanır ama envantere eklenmez (sadece kaybolur)
            try { window.__mp?.sendArrowPickup?.(a); } catch {}
            return true;
          }
          if (GAMEMODE !== 'survival') return false;
          const added = inventory?.addItem(222, 1, 'item');
          if (added) {
            renderHotbar();
            try { playHit(); } catch {}
            try { window.__mp?.sendArrowPickup?.(a); } catch {}
          }
          return !!added;
        },
        onHitPlayer: (a) => {
          const res = damage(a.damage, a.ownerName || 'İskelet', { sourcePos: a.pos, isProjectile: true });
          if (res === 'blocked') return 'blocked';
          return true;
        },
        onHitMob: (m, a) => {
          if (mpMgr?.active && !mpMgr.isHost) {
            mpMgr.sendMobEvent({ op: 'hit', netId: m.netId, dmg: a.damage, kx: a.vel.x, kz: a.vel.z, crit: !!a.crit });
            m.hurtTimer = 0.28;
          } else {
            mobMgr.hitMob(m, a.damage, { x: a.vel.x, z: a.vel.z }, {
              spawnDrop: (id, x, y, z, kind = 'item') => effects?.spawnDrop(id, x, y, z, null, kind),
              onMobKill: (km) => { const xp = xpForMobKill(km); if (xp > 0) spawnXpAt(km.pos.x, km.pos.y + 0.5, km.pos.z, xp); },
            });
          }
          try { playHit(); } catch {}
          if (a.crit) {
            effects?.spawnCritParticles(m.pos.x, m.pos.y + (m.spec?.height || 1.5) * 0.65, m.pos.z);
            if (mpMgr?.active) mpMgr.sendCrit(m.pos.x, m.pos.y + (m.spec?.height || 1.5) * 0.65, m.pos.z);
          }
        },
        onHitRemotePlayer: (pid, rp, a) => {
          if (mpMgr?.active && rp) {
            mpMgr.hitPeer(rp, a.damage, a.vel, { crit: !!a.crit });
            try { playHit(); } catch {}
            if (a.crit) effects?.spawnCritParticles(a.pos.x, a.pos.y, a.pos.z);
          }
        },
        onCritFx: (cx, cy, cz) => {
          try { effects?.spawnCritParticles(cx, cy, cz); } catch {}
        },
      });
    }
  }

  // Birinci şahıs oyuncu eli & elde tutulan eşya animasyonu
  if (fpHand) {
    if (mouseL && locked && !fpHand.swinging && !player.dead && !IS_SPECTATOR) fpHand.triggerSwing();
    fpHand.update(dt, {
      // Bob yalnızca hareket tuşları basılıyken (girdi hızı) çalışır: currentSpeed tuş yokken de 4.5'e
      // lerp'lendiği için tek başına kullanılamaz; patlama/hasar itmesi (vel) eli ASLA oynatmaz.
      moveSpeed: locked && (keys[getBind('forward')] || keys[getBind('back')] || keys[getBind('left')] || keys[getBind('right')]) ? currentSpeed : 0,
      onGround: player.onGround && !player.flying,
      eating: !!player.eating,
      blocking: !!player.blocking,
      bowCharge: player.bowCharging ? player.bowCharge : 0,
      bowFromOffhand: !!player.bowFromOffhand,
      sunIntensity: sun.intensity,
      hemiIntensity: hemi.intensity,
    });
  }
  if (playerHurtFlashT > 0) playerHurtFlashT = Math.max(0, playerHurtFlashT - simDt);
  if (hurtTimeT > 0) hurtTimeT = Math.max(0, hurtTimeT - simDt);
  // Ölüm devrilme animasyonu: ~0.9 sn (zaman damgalı -> FPS'ten bağımsız), bitiminde beyaz poof (bir kez)
  if (player.dead && player._deathStartAt) {
    player.deathAnimT = Math.min(1, (performance.now() - player._deathStartAt) / 900);
    if (player.deathAnimT >= 1 && !player._deathPoofDone) {
      player._deathPoofDone = true;
      try { effects?.spawnPoofParticles(player.pos.x, player.pos.y + 0.9, player.pos.z); } catch {}
    }
  }
  if (mpMgr && mpMgr.active) {
    if (mobMgr) mobMgr.remoteDriven = !mpMgr.isHost;
    mpMgr.update(simDt);
    // Host: 12 Hz mob delta sıkıştırma + 5 sn dünya zamanı senkronizasyonu
    if (mpMgr.isHost) {
      mpMgr._mobDeltaAcc += simDt;
      if (mpMgr._mobDeltaAcc >= 0.083) {
        mpMgr._mobDeltaAcc = 0;
        if (mobMgr) mpMgr.broadcastMobDeltas(mobMgr.mobs);
      }
      mpMgr._timeSyncAcc += simDt;
      if (mpMgr._timeSyncAcc >= 5.0) {
        mpMgr._timeSyncAcc = 0;
        mpMgr.sendWorldTime(timeOfDay, 'clear');
      }
    }
  } else if (mobMgr) {
    mobMgr.remoteDriven = false;
  }

  renderer.render(scene, camera);
  if (fpHand && hasStarted && !player.dead && !sleepState && cameraMode === 0) {
    fpHand.render(renderer);
  }
}

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  fpHand?.resize(innerWidth, innerHeight);
});

// ============ BOOT (hafif: menü anında gelir, ağır iş YOK) ============
// "Dünya üretiliyor" yazısı artık SADECE dünyaya girerken çıkar.
const loadingEl = document.getElementById('loading');
const loadingText = document.getElementById('loadingText');
const say = (t) => { if (loadingText) loadingText.textContent = t; };
let booted = false;
let animating = false;
let uiBuilt = false;

function showLoading(t) {
  say(t);
  loadingEl?.classList.remove('hidden');
}
function hideLoading() { loadingEl?.classList.add('hidden'); }

function disposeWorld() {
  try { tntSim.clear(); } catch {}
  try { mobMgr?.clear(); } catch {}
  for (const f of flashLights) { try { scene.remove(f.L); } catch {} }
  flashLights.length = 0;
  if (!chunkManager) return;
  for (const c of chunkManager.chunks.values()) {
    if (c.meshOp) { scene.remove(c.meshOp); c.meshOp.geometry.dispose(); }
    if (c.meshTr) { scene.remove(c.meshTr); c.meshTr.geometry.dispose(); }
    if (c.meshEm) { scene.remove(c.meshEm); c.meshEm.geometry.dispose(); }
  }
  chunkManager.chunks.clear();
  chunkManager.genQueue = [];
  chunkManager.meshQueue.clear();
  chunkManager = null;
}

function scanTorches() {
  // yüklü chunk'lardaki kayıtlı meşaleleri ışık listesine al
  try {
    for (const c of chunkManager.chunks.values()) {
      const { blocks, cx, cz } = c;
      for (let i = 0; i < blocks.length; i++) {
        if (blocks[i] !== 21) continue;
        const y = MIN_Y + Math.floor(i / 256);
        const lz = Math.floor((i % 256) / 16), lx = i % 16;
        if (!torchMap.has(tkey(cx * 16 + lx, y, cz * 16 + lz))) torchMap.set(tkey(cx * 16 + lx, y, cz * 16 + lz), 0);
      }
    }
  } catch {}
}

function scanLava() {
  // yüklü chunk'lardaki lav bloklarını ışık listesine al (kova/sim ile eklenenler handleBlockEdit'ten akar)
  try {
    lavaSet.clear();
    for (const c of chunkManager.chunks.values()) {
      const { blocks, cx, cz } = c;
      for (let i = 0; i < blocks.length; i++) {
        if (fluidTypeOf(blocks[i]) !== FLUID_LAVA) continue;
        const y = MIN_Y + Math.floor(i / 256);
        const lz = Math.floor((i % 256) / 16), lx = i % 16;
        lavaSet.add(tkey(cx * 16 + lx, y, cz * 16 + lz));
      }
    }
  } catch {}
}

// Dünya açılışında: tüm yüklenen chunk'lardaki 86 blokları effects fire mesh'lerine bağla
function scanFires() {
  try {
    if (!chunkManager || !effects) return;
    for (const c of chunkManager.chunks.values()) {
      const { blocks, cx, cz } = c;
      for (let i = 0; i < blocks.length; i++) {
        if (blocks[i] !== 86) continue;
        const y = MIN_Y + Math.floor(i / 256);
        const lz = Math.floor((i % 256) / 16), lx = i % 16;
        effects.attachFire(cx * 16 + lx, y, cz * 16 + lz);
      }
    }
  } catch {}
}
function scanFurnaces() {
  // Yüklenen chunk'lardaki fırın görselini yanma durumuna eşitle (22 sönmüş / 24 yanık).
  // Fırın verisi koordinatla anahtarlı olduğu için blok takasında veri kaybolmaz.
  try {
    for (const [k, st] of furnaceMgr.map) {
      const [x, y, z] = k.split(',').map(Number);
      const cx = Math.floor(x / 16), cz = Math.floor(z / 16);
      if (!chunkManager.chunks.has(cx + ',' + cz)) continue;
      const cur = chunkManager.getBlock(x, y, z);
      if (st.burn > 0 && cur === 22) chunkManager.setBlock(x, y, z, 24);
      else if (!(st.burn > 0) && cur === 24) chunkManager.setBlock(x, y, z, 22);
    }
  } catch {}
}

// Dünyalar arası tam veri izolasyonu: tüm oturum state'lerini tek noktadan sıfırlar!
function resetWorldSessionState() {
  timeOfDay = 1000; // Yeni dünya her zaman net sabah (1000) başlar!
  bedSpawnPos = null;
  customWorldSpawn = null;
  sleepState = null;
  openBarrelKey = null;
  furnaceXpAcc = 0;
  player.health = 20;
  player.hunger = 20;
  player.saturation = 5;
  player.exhaustion = 0;
  player.oxygen = 300;
  player.dead = false;
  player.deathAnimT = 0; player._deathPoofDone = false; player._deathStartAt = 0;
  player.flying = false;
  player.swimming = false;
  player.sneaking = false;
  player.sprinting = false;
  player.inWater = false;
  player.inLava = false;
  player.blocking = false;
  player.shieldDisableT = 0;
  player.bowCharging = false;
  player.bowCharge = 0;
  player.vel.set(0, 0, 0);
  playerHurtFlashT = 0;
  hurtTimeT = 0; hurtTiltSign = 1;
  selected = 0;
  try { inventory?.clearAll?.(true); if (inventory) inventory.sel = 0; } catch {}
  try { statusEffects?.clear(); } catch {}
  try { xpMgr?.resetPlayerXP(); xpMgr?.clear(); } catch {}
  try { furnaceMgr?.clear(); } catch {}
  try { doorMgr?.clear(); } catch {}
  try { chestMgr?.clear(); } catch {}
  try { farmingMgr?.clear(); } catch {}
  try { mobMgr?.clear(); if (mobMgr) mobMgr.remoteDriven = false; } catch {}
  try { arrowMgr?.clear(); } catch {}
  try { fallSim?.clear(); fluidSim?.clear(); tntSim?.clear(); } catch {}
  try { effects?.clearAll?.(); } catch {}
  clearPlayerProjectiles();
  torchMap.clear();
  lightBlockMap.clear();
  lavaSet.clear();
  ladderMap.clear();
  gateMap.clear();
  playerInsideGates.clear();
  try { signMgr?.clearAll?.(); } catch {}
  dirBlockMap.clear();
  stairMap.clear();
  bedMap.clear();
  persistentLeaves.clear();
  decayingLeaves.clear();
  cmdBlockMap.clear();
  mpSessionEdits.clear();
  for (const L of torchLights) L.intensity = 0;
  localHeldKey = '';
  localOffKey = '';
  try { localPlayerModel?.setArmor([0, 0, 0, 0]); localPlayerModel?.setHeldItem(0, ''); localPlayerModel?.setOffhandItem?.(0, ''); } catch {}
}

// Dünyaya gir (ilk giriş veya reload'sız geçiş). Buton tıklamasından çağrılır.
async function enterWorld(id, opts = null) {
  if (!id) return;
  try { await mpMgr?.leave(); } catch {}
  document.exitPointerLock?.();
  showLoading(t('loading.preparing'));
  refreshMenus();
  try {
    // geçiş yapıyorsak önce mevcut dünyayı kaydet + toparla
    if (worldReady) {
      say(t('loading.saving'));
      try { craftTable?.close(true); } catch {}
      try { craftInv?.close(true); } catch {}
      try { furnaceUI?.close(); } catch {}
      try { chestUI?.close(); } catch {}
      try { inventory?.close(); } catch {}
      await saveAll();
    }
    disposeWorld();
    resetWorldSessionState();
    mouseL = false; mouseR = false; placeCd = 0; hideBreakBar(); try { effects?.hideCrack(); } catch {}
    document.getElementById('deathScreen')?.classList.add('hidden');

    WORLD_ID = id;
    try { await dbMeta.set('active-world', WORLD_ID); } catch {}

    // dünya kaydı (yoksa oluştur)
    say(t('loading.loadingWorld'));
    try {
      let w = await dbWorlds.get(WORLD_ID);
      if (!w) {
        w = { id: WORLD_ID, name: 'Dünya', seed: DEFAULT_SEED, gamemode: 'creative', createdAt: Date.now(), lastPlayed: Date.now() };
        await dbWorlds.put(w);
      }
      WORLD_NAME = w.name || 'Dünya';
      SEED_STR = String(w.seed || DEFAULT_SEED);
      SEED_NUM = hashSeed(SEED_STR) & 0xffffffff;
      GAMEMODE = w.gamemode === 'survival' ? 'survival' : 'creative';
      IS_HARDCORE = !!w.hardcore;
      IS_SPECTATOR = !!(w.hardcore && w.hardcoreDead);
      DIFFICULTY = IS_HARDCORE ? 'hard' : 'normal';
      WORLD_TYPE = w.type === 'flat' ? 'flat' : 'default';
      player.flying = IS_SPECTATOR; // Hardcore'da ölen dünya İzleyici Modu (uçuş) ile açılır
      ladderMap.clear();
      w.lastPlayed = Date.now();
      try { await dbWorlds.put(w); } catch {}
    } catch {}

    // atlas + sahne + arayüz: oturumda bir kez kurulur, tekrar kullanılır
    if (!atlas) {
      say(t('loading.buildingAtlas'));
      atlas = await buildAtlas();
      for (const k in iconCache) delete iconCache[k]; // yeni atlas ile temiz ikonlar üretilsin
      try {
        if (new URLSearchParams(location.search).get('debug') === 'atlas') {
          const dbg = document.createElement('div');
          dbg.style.cssText = 'position:fixed;right:8px;top:8px;z-index:200;background:#000;padding:6px;border:2px solid #fff;cursor:pointer;color:#fff;font-size:12px';
          dbg.title = 'Atlas denetimi (kapatmak için tıkla)';
          const im = document.createElement('img');
          im.src = atlas.canvas.toDataURL();
          im.style.cssText = 'width:256px;height:256px;image-rendering:pixelated;display:block';
          dbg.appendChild(im);
          dbg.appendChild(document.createTextNode('atlas (tıkla kapat)'));
          dbg.onclick = () => dbg.remove();
          document.body.appendChild(dbg);
        }
      } catch {}
      matOpaque = new THREE.MeshLambertMaterial({ map: atlas.texture, vertexColors: true, alphaTest: 0.5, side: THREE.FrontSide });
      matTransparent = new THREE.MeshLambertMaterial({ map: atlas.texture, vertexColors: true, transparent: true, opacity: 0.8, depthWrite: false, side: THREE.FrontSide });
      // Meşale cross quad'lar çift taraflı görünsün
      matEmissive = new THREE.MeshLambertMaterial({ map: atlas.texture, vertexColors: true, emissive: 0xffffff, emissiveMap: atlas.texture, alphaTest: 0.4, side: THREE.DoubleSide });
      // Animasyonlu su (MC 1.21.1 şerit dokular, 32 kare): ayrı materyaller, offset.y adım adım kayar
      if (!matWaterStill) {
        const makeWaterMat = (path) => {
          // Dikey şerit (16x512 = 32 kare): kare sayısı = yükseklik / genişlik; tek kare repeat.y = 1/n ile gösterilir
          const t = new THREE.TextureLoader().load(path, (tx) => {
            const im = tx.image;
            const n = Math.max(1, Math.round((im?.height || 16) / Math.max(1, im?.width || 16)));
            tx.userData.frames = n;
            tx.repeat.set(1, 1 / n);
            tx.offset.set(0, 1 - 1 / n);
          });
          t.userData.frames = 1;
          t.wrapS = t.wrapT = THREE.RepeatWrapping;
          t.magFilter = THREE.NearestFilter;
          t.colorSpace = THREE.SRGBColorSpace;
          // Gri tonlamalı doku × MC Plains su rengi (#3F76E4); tüm dünyadaki sular bu tek materyali paylaşır
          return new THREE.MeshLambertMaterial({ map: t, color: 0x3F76E4, vertexColors: true, transparent: true, opacity: 0.8, depthWrite: false, side: THREE.FrontSide });
        };
        matWaterStill = makeWaterMat('textures/water_still.png');
        matWaterFlow = makeWaterMat('textures/water_flow.png');
      }
    }
    if (!border) border = new WorldBorder(scene);
    if (!sky) sky = new Sky(scene);
    if (!mobMgr) mobMgr = new MobManager(scene);
    if (!arrowMgr) arrowMgr = new ArrowManager(scene);
    if (!fpHand) fpHand = new FirstPersonHand(atlas);
    if (torchLights.length === 0) {
      for (let i = 0; i < 5; i++) {
        const L = new THREE.PointLight(0xffb648, 0, 15, 1.8);
        scene.add(L);
        torchLights.push(L);
      }
    }
    if (!effects) {
      effects = new Effects(scene, atlas, (x, y, z) => chunkManager.getBlockOrUnknown(x, y, z));
      try {
        if (new URLSearchParams(location.search).get('debug') === 'drops') {
          const dd = document.createElement('div');
          dd.id = 'dropDebug';
          dd.style.cssText = 'position:fixed;left:8px;top:120px;z-index:200;background:rgba(0,0,0,0.75);color:#7CFC00;font-size:12px;padding:8px 10px;border:1px solid #7CFC00;border-radius:6px;max-width:320px;pointer-events:none;font-family:monospace';
          document.body.appendChild(dd);
          setInterval(() => {
            if (!effects) return;
            dd.innerHTML = `drops: ${effects.drops.length} | spawn:${effects.stat.spawned} pick:${effects.stat.picked} exp:${effects.stat.expired} void:${effects.stat.voided}<br>` +
              effects.log.map((l) => l.replace(/</g, '&lt;')).join('<br>');
          }, 500);
        }
      } catch {}
    }
    if (chunkManager) { try { chunkManager.dispose(); } catch {} }
    chunkManager = new ChunkManager(scene, atlas, WORLD_ID, SEED_STR, SEED_NUM, {
      opaque: matOpaque, transparent: matTransparent, emissive: matEmissive,
      waterStill: matWaterStill, waterFlow: matWaterFlow,
    }, WORLD_TYPE);
    chunkManager.onEdit = (x, y, z, id) => {
      if (id === 0 && signMgr) signMgr.removeSign(x, y, z);
      handleBlockEdit(x, y, z, id);
    };
    // Toplu yazımda (patlama/rejoin snapshot) destek süpürmesi: her istemci aynı sonucu yerel hesaplar
    chunkManager.onBatchEdit = (edits) => {
      for (const e of edits || []) {
        try { popUnsupportedSupports(e[0], e[1], e[2]); } catch {}
      }
    };
    // Lav ışık registrisini chunk yükleme/çıkarmasıyla senkron tut (sonradan akan chunk'lar karanlık kalmasın)
    chunkManager.onChunkLoaded = (c) => {
      try {
        const { blocks, cx, cz } = c;
        for (let i = 0; i < blocks.length; i++) {
          const bid = blocks[i];
          if (isLightBlock(bid)) {
            const y = MIN_Y + Math.floor(i / 256);
            const lz = Math.floor((i % 256) / 16), lx = i % 16;
            lightBlockMap.set(tkey(cx * 16 + lx, y, cz * 16 + lz), bid);
            continue;
          }
          if (fluidTypeOf(bid) !== FLUID_LAVA) continue;
          const y = MIN_Y + Math.floor(i / 256);
          const lz = Math.floor((i % 256) / 16), lx = i % 16;
          lavaSet.add(tkey(cx * 16 + lx, y, cz * 16 + lz));
        }
      } catch {}
    };
    chunkManager.onChunkUnloaded = (c) => {
      try {
        const { cx, cz } = c;
        for (const k of [...lavaSet]) {
          const [x, y, z] = k.split(',').map(Number);
          if (Math.floor(x / 16) === cx && Math.floor(z / 16) === cz) lavaSet.delete(k);
        }
      } catch {}
    };
    chunkManager.torchFacing = (x, y, z) => torchFacingAt(x, y, z);
    chunkManager.stairFacing = (x, y, z) => stairMap.get(tkey(x, y, z)) || 0;
    chunkManager.bedFacing = (x, y, z) => bedMap.get(tkey(x, y, z)) || 0;
    chunkManager.ladderFacing = (x, y, z) => ladderMap.get(tkey(x, y, z)) || 0;
    chunkManager.gateState = (x, y, z) => gateMap.get(tkey(x, y, z)) || null;
    // Mesher ışığı: chunk + payındaki meşaleler (14) ve lav (15) — taxicab’a seviye etiketini taşır
    chunkManager.torchListFn = (ccx, ccz) => {
      const out = [];
      const x0 = ccx * 16 - 16, x1 = ccx * 16 + 32, z0 = ccz * 16 - 16, z1 = ccz * 16 + 32;
      for (const k of torchMap.keys()) {
        const [x, y, z] = k.split(',').map(Number);
        if (x < x0 || x >= x1 || z < z0 || z >= z1) continue;
        out.push([x, y, z, 14]);
      }
      let lavaIn = 0;
      for (const k of lavaSet) {
        const [x, y, z] = k.split(',').map(Number);
        if (x < x0 || x >= x1 || z < z0 || z >= z1) continue;
        if (++lavaIn > 600) break; // tavan: yoğun lav cepleri mesh maliyetini şişirmesin
        out.push([x, y, z, 15]);
      }
      for (const [k, bid] of lightBlockMap.entries()) {
        const [x, y, z] = k.split(',').map(Number);
        if (x < x0 || x >= x1 || z < z0 || z >= z1) continue;
        out.push([x, y, z, bid === 229 ? 10 : 15]);
      }
      return out;
    };
    chunkManager.doorState = (x, y, z) => { try { return doorMgr.map.get(x + ',' + y + ',' + z) || null; } catch { return null; } };
    chunkManager.chestState = (x, y, z) => { try { return chestMgr.info(x, y, z); } catch { return null; } };
    chunkManager.furnaceFacing = (x, y, z) => {
      try {
        if (openBarrelKey && openBarrelKey === tkey(x, y, z) && chunkManager.getBlock(x, y, z) === 217) return 1;
        const dk = dirBlockMap.get(tkey(x, y, z));
        if (dk !== undefined) return dk;
        const st = furnaceMgr.map.get(x + ',' + y + ',' + z);
        return (st && st.face | 0) || 0;
      } catch { return 0; }
    };
    // Çok Oyunculu blok senkronizasyonu: yerel blok değişikliklerini kaydet ve odaya yayınla
    const _origSetBlock = chunkManager.setBlock.bind(chunkManager);
    chunkManager.setBlock = (x, y, z, id, ...rest) => {
      const res = _origSetBlock(x, y, z, id, ...rest);
      if (mpSessionEdits.size < 6000) mpSessionEdits.set(tkey(x, y, z), id);
      if (!mpApplyingRemote && mpMgr?.active) {
        try { mpMgr.sendBlock(x, y, z, id); } catch {}
      }
      return res;
    };
    if (!xpMgr) {
      xpMgr = new XPManager(scene, simGet);
      xpMgr.onChange = updateXpBar;
    } else {
      xpMgr.getBlock = simGet;
    }
    fallSim.clear(); fluidSim.clear();

    if (!uiBuilt) {
      uiBuilt = true;
      say(t('loading.buildingInv'));
      inventory = new InventoryUI({
        getIcon: (id, kind) => iconFor(id, kind),
        onChange: () => { renderHotbar(); updateHearts(); scheduleSave(250); if (craftTable?.isOpen) renderTableInv(); if (furnaceUI?.isOpen) renderFurnaceInv(); if (typeof chestUI !== 'undefined' && chestUI?.isOpen) { try { chestUI.renderInv(); } catch {} } },
        onClose: () => {
          try { craftInv?.close(true); } catch {}
          inventory.close();
          renderHotbar();
          scheduleSave(150);
          if (!player.dead) tryLock(); else refreshMenus();
        },
      });
      inventory.setMode(GAMEMODE);
      chat = new ChatUI({
        releaseLock: () => document.exitPointerLock?.(),
        relockHint: () => {},
        onClose: (relock) => { if (relock && !player.dead) tryLock(); else refreshMenus(); },
        setGamemode: (m) => setGamemode(m),
        give: (id, count, kind = null) => {
          const k = kind || defaultKindOf(id);
          if (GAMEMODE === 'creative') {
            // Yaratıcıda seçili slota 64 koy (eksilmez)
            if (k === 'item' && ITEMS[id]?.tool) inventory.hotbar[inventory.sel] = { kind: k, id, count: 1, dur: ITEMS[id].maxDur };
            else inventory.hotbar[inventory.sel] = { kind: k, id, count: Math.min(64, count || 64) };
            inventory.renderHot(); renderHotbar(); return true;
          }
          return inventory.addItem(id, count, k);
        },
        setBlock: (x, y, z, id) => {
          if (y < MIN_Y || y > MAX_Y) return { ok: false, msg: t('chat.yRange') };
          if (Math.abs(x) > 250000 || Math.abs(z) > 250000) return { ok: false, msg: t('chat.outsideBorder') };
          chunkManager.setBlock(x, y, z, id);
          trackTorch(x, y, z, id);
          return { ok: true };
        },
        pos: () => ({ x: player.pos.x, y: player.pos.y, z: player.pos.z }),
        tp: (x, y, z, toSpawn = false) => {
          if (toSpawn) { player.pos.copy(spawnPos()); ensureSafeSpawn(player.pos); player.vel.set(0, 0, 0); return { ok: true }; }
          if (Math.abs(x) > 250000 || Math.abs(z) > 250000) return { ok: false, msg: t('chat.outsideBorder') };
          player.pos.set(
            Math.max(-249999, Math.min(249999, x)),
            Math.max(MIN_Y + 1, Math.min(MAX_Y + 5, y)),
            Math.max(-249999, Math.min(249999, z))
          );
          player.vel.set(0, 0, 0);
          return { ok: true };
        },
        listPlayers: () => mpMgr?.active ? mpMgr.getPlayerList() : [{ name: getPlayerName(), isHost: true, ping: 0, self: true }],
        tpPlayer: (fromName, toName) => {
          if (!mpMgr?.active) return { ok: false, msg: 'Oyuncu ışınlama yalnızca çok oyunculuda kullanılabilir.' };
          const selfName = getPlayerName().toLowerCase();
          const resolvePos = (name) => {
            const low = String(name || '').toLowerCase();
            if (low === selfName || low === '@s') return { self: true, name: getPlayerName(), pos: player.pos };
            const peer = mpMgr.findPeerByName(name);
            return peer ? { self: false, peer, name: peer.name, pos: peer.pos } : null;
          };
          const dest = resolvePos(toName);
          if (!dest) return { ok: false, msg: `Oyuncu bulunamadı: ${toName}` };
          if (!fromName) {
            player.pos.set(dest.pos.x, dest.pos.y + 0.2, dest.pos.z);
            player.vel.set(0, 0, 0);
            return { ok: true, msg: `${dest.name} oyuncusuna ışınlanıldı.` };
          }
          const src = resolvePos(fromName);
          if (!src) return { ok: false, msg: `Oyuncu bulunamadı: ${fromName}` };
          if (src.self) {
            player.pos.set(dest.pos.x, dest.pos.y + 0.2, dest.pos.z);
            player.vel.set(0, 0, 0);
            return { ok: true, msg: `${dest.name} oyuncusuna ışınlanıldı.` };
          }
          mpMgr.sendTeleportToPeer(src.peer.id, dest.pos.x, dest.pos.y + 0.2, dest.pos.z);
          return { ok: true, msg: `${src.name} → ${dest.name} konumuna ışınlandı.` };
        },
        setDifficulty: (d) => {
          if (IS_HARDCORE) return { ok: false, msg: 'Hardcore dünyada zorluk değiştirilemez (Hard kilitli)!' };
          DIFFICULTY = d;
          return { ok: true, msg: `Zorluk seviyesi ayarlandı: ${d}` };
        },
        locate: (what) => {
          if (what === 'spawn') {
            const sp = spawnPos();
            return { ok: true, msg: `Doğma noktası: X=${Math.floor(sp.x)}, Y=${Math.floor(sp.y)}, Z=${Math.floor(sp.z)}` };
          }
          const bx = Math.floor(player.pos.x), bz = Math.floor(player.pos.z);
          const h = heightAt(bx, bz, SEED_STR);
          return { ok: true, msg: `Konum (${bx}, ${bz}) • Yüzey Y=${h}` };
        },
        setTime: (t) => {
          // MP'de zaman yalnız Host'ta değişir: istemci isteği hosta gider, host uygular ve herkese yayınlar.
          const mp = window.__mp;
          if (mp && mp.active && !mp.isHost) {
            try { mp.sendAdminCommand({ op: 'exec', cmd: 'time', time: t }); } catch {}
            return;
          }
          timeOfDay = ((t % 24000) + 24000) % 24000;
          timeSlew = 0;
          try { window.__mp?.sendWorldTime?.(timeOfDay, 'clear'); } catch {}
        },
        getTime: () => Math.floor(timeOfDay),
        seed: () => SEED_STR,
        clearInv: () => {
          inventory.clearAll();
          updateArmorBar();
          renderHotbar();
          localHeldKey = '';
          try { localPlayerModel?.setArmor([0, 0, 0, 0]); localPlayerModel?.setHeldItem(0, ''); } catch {}
        },
        kill: () => kill(t('chat.killUsed')),
        killEntities: () => {
          if (!mobMgr) return 0;
          const cnt = mobMgr.mobs.length;
          mobMgr.clear();
          return cnt;
        },
        heal: () => {
          player.health = 20;
          player.hunger = 20;
          player.saturation = 5;
          updateHearts();
          updateHunger();
        },
        feed: () => {
          player.hunger = 20;
          player.saturation = 5;
          updateHunger();
        },
        setFly: (val) => {
          player.flying = val === null ? !player.flying : !!val;
          if (player.flying) player.vel.y = 0;
          return player.flying;
        },
        setWorldSpawn: (origin) => {
          const src = origin?.fromCmdBlock
            ? { x: origin.x + 0.5, y: origin.y + 1, z: origin.z + 0.5 }
            : { x: player.pos.x, y: player.pos.y, z: player.pos.z };
          customWorldSpawn = src;
          return src;
        },
        setWeather: (w) => {
          if (scene.fog) {
            if (w === 'rain') {
              scene.fog.near = 18;
              scene.fog.far = Math.min(scene.fog.far, 78);
              scene.background = new THREE.Color(0x6c7a89);
              scene.fog.color.setHex(0x6c7a89);
            } else {
              scene.fog.near = 60;
              scene.fog.far = 160;
            }
          }
        },
        summon: (mobType, origin) => {
          if (!mobMgr) return { ok: false, msg: 'Mob sistemi hazır değil' };
          let sx, sy, sz;
          if (origin?.fromCmdBlock) {
            // Komut bloğunun 1 blok önünde boş bir yan komşu bul (duvar yoksa üstüne koyma!)
            const dirs = [[0, 1], [1, 0], [0, -1], [-1, 0]];
            let chosen = null;
            for (const [dx, dz] of dirs) {
              const tx = origin.x + dx, ty = origin.y, tz = origin.z + dz;
              if (!solidAt(tx, ty, tz) && !solidAt(tx, ty + 1, tz)) {
                chosen = [tx + 0.5, ty + 0.1, tz + 0.5];
                break;
              }
            }
            if (!chosen) chosen = [origin.x + 0.5, origin.y + 1.1, origin.z + 0.5];
            [sx, sy, sz] = chosen;
          } else {
            camera.getWorldDirection(_rayDirTmp);
            sx = player.pos.x + _rayDirTmp.x * 4;
            sz = player.pos.z + _rayDirTmp.z * 4;
            sy = player.pos.y + 0.2;
          }
          // MP istemcisi: mob yalnız Host'ta doğar -> istek gönder, host otoriter doğurup herkese yayınlar.
          if (mpMgr?.active && !mpMgr.isHost) {
            mpMgr.sendMobEvent({ op: 'spawn_req', type: mobType, x: sx, y: sy, z: sz });
            return { ok: true };
          }
          const m = mobMgr.summon(mobType, sx, sy, sz);
          return m ? { ok: true } : { ok: false, msg: 'Bilinmeyen mob: ' + mobType };
        },
        onChatSend: (text, opts) => {
          try { window.__mp?.sendChat?.(text, opts); } catch {}
        },
        sendPrivateMsg: (target, text) => {
          try { return !!window.__mp?.sendPrivateMessage?.(target, text); } catch { return false; }
        },
        roleBadge: (name) => {
          try { return window.__mp?.roleBadgeOf?.(name) || ''; } catch { return ''; }
        },
        effectGive: (name, dur, lv) => statusEffects.give(name, dur, lv),
        effectClear: (name) => statusEffects.clear(name),
      });
      craftInv = new CraftUI({
        size: 2, embed: true, inventory, getIcon: (id, kind) => iconFor(id, kind),
        panelId: 'invPanel', gridId: 'craft2Grid', outId: 'craft2Out',
        onItemCrafted: (id) => { unlockRecipe(id); invRecipeBook?.render(); tableRecipeBook?.render(); },
        onDropOverflow: (id, count, kind) => dropOverflowAtPlayer(id, count, kind),
      });
      craftTable = new CraftUI({
        size: 3, inventory, getIcon: (id, kind) => iconFor(id, kind),
        panelId: 'tablePanel', gridId: 'craft3Grid', outId: 'craft3Out',
        closeId: 'tableClose', onClose: () => closeTable(true),
        onItemCrafted: (id) => { unlockRecipe(id); invRecipeBook?.render(); tableRecipeBook?.render(); },
        onDropOverflow: (id, count, kind) => dropOverflowAtPlayer(id, count, kind),
      });
      invRecipeBook = new RecipeBookUI({
        craftUI: craftInv, inventory, getIcon: (id, kind) => iconFor(id, kind),
        containerId: 'invRecipeBook', toggleBtnId: 'invBookBtn',
      });
      tableRecipeBook = new RecipeBookUI({
        craftUI: craftTable, inventory, getIcon: (id, kind) => iconFor(id, kind),
        containerId: 'tableRecipeBook', toggleBtnId: 'tableBookBtn',
      });
      furnaceUI = new FurnaceUI({
        inventory, mgr: furnaceMgr, getIcon: (id, kind) => iconFor(id, kind),
        onChange: () => { renderHotbar(); saveAll(); },
        onClose: () => closeFurnace(),
        onSmeltCollect: (id, count, kind, pos) => {
          if (GAMEMODE !== 'survival') return;
          // MC 1.21.1 fırın XP oranları: külçe 1.0, pişmiş yemek 0.35, taş/cam 0.15
          const rate = (id === 102 || id === 103 || id === 136 || id === 101 || id === 138) ? 1.0
            : (kind === 'item' && ITEMS[id]?.food) ? 0.35 : 0.15;
          furnaceXpAcc += rate * count;
          const whole = Math.floor(furnaceXpAcc);
          if (whole > 0) {
            furnaceXpAcc -= whole;
            const px = pos ? pos.x + 0.5 : player.pos.x;
            const py = pos ? pos.y + 1.1 : player.pos.y + 1.0;
            const pz = pos ? pos.z + 0.5 : player.pos.z;
            spawnXpAt(px, py, pz, whole);
          }
        },
      });
      try { document.getElementById('furnaceClose').onclick = () => closeFurnace(); } catch {}
      chestUI = new ChestUI({
        inventory, mgr: chestMgr, getIcon: (id, kind) => iconFor(id, kind),
        onChange: () => { renderHotbar(); saveAll(); },
        onClose: () => closeChest(),
      });
      window.chestUI = chestUI;
      window.__inv = inventory; // debug/test tutamacı (konsoldan erişim)
      try { document.getElementById('chestClose').onclick = () => closeChest(); } catch {}
    } else {
      inventory.setMode(GAMEMODE);
    }

    // oyuncu kaydını yükle (yeni dünya = boş envanter + spawn)
    say(t('loading.loadingPlayer'));
    let saved = null;
    try {
      saved = await dbPlayers.get(WORLD_ID);
      // Fırın verisini yükle (yoksa boş)
      try { furnaceMgr.clear(); if (saved?.furnaces) furnaceMgr.load(saved.furnaces); } catch {}
      try { doorMgr.clear(); if (saved?.doors) doorMgr.load(saved.doors); } catch {}
      try { torchMap.clear(); if (saved?.torches) { for (const [k, f] of Object.entries(saved.torches)) torchMap.set(k, (f | 0) % 5); } } catch {}
      try { ladderMap.clear(); if (saved?.ladders) { for (const [k, f] of Object.entries(saved.ladders)) ladderMap.set(k, (f | 0) & 3); } } catch {}
      try { gateMap.clear(); if (saved?.gates) { for (const [k, st] of Object.entries(saved.gates)) gateMap.set(k, { face: (st?.face | 0) & 3, open: !!st?.open }); } } catch {}
      try { dirBlockMap.clear(); if (saved?.dirBlocks) { for (const [k, f] of Object.entries(saved.dirBlocks)) dirBlockMap.set(k, (f | 0) & 3); } } catch {}
      try { stairMap.clear(); if (saved?.stairs) { for (const [k, f] of Object.entries(saved.stairs)) stairMap.set(k, (f | 0) & 3); } } catch {}
      try { bedMap.clear(); if (saved?.beds) { for (const [k, f] of Object.entries(saved.beds)) bedMap.set(k, (f | 0) & 63); } } catch {}
      try { if (!signMgr) signMgr = new SignManager(scene); signMgr.load(saved?.signs || null); } catch {}
      try { playerInsideGates.clear(); } catch {}
      try { persistentLeaves.clear(); if (Array.isArray(saved?.persistentLeaves)) { for (const k of saved.persistentLeaves) persistentLeaves.add(String(k)); } } catch {}
      try { chestMgr.clear(); if (saved?.chests) chestMgr.load(saved.chests); } catch {}
      try { farmingMgr.clear(); if (saved?.farming) farmingMgr.load(saved.farming); } catch {}
      try { tntSim.clear(); if (saved?.tnt) tntSim.load(saved.tnt, scene, fallFaceMaterial); } catch {}
      if (saved?.pos) {
        player.pos.set(saved.pos[0], saved.pos[1], saved.pos[2]);
        player.yaw = saved.yaw ?? player.yaw;
        player.pitch = saved.pitch ?? player.pitch;
        if (saved.inv) inventory.load(saved.inv);
        else inventory.clearAll(true);
        if (saved.selected != null) { selected = saved.selected; inventory.sel = selected; }
        player.health = typeof saved.health === 'number' ? Math.max(0, Math.min(20, saved.health)) : 20;
        player.hunger = typeof saved.hunger === 'number' ? Math.max(0, Math.min(20, saved.hunger)) : 20;
        player.saturation = typeof saved.saturation === 'number' ? Math.max(0, Math.min(20, saved.saturation)) : 20;
        player.exhaustion = typeof saved.exhaustion === 'number' ? Math.max(0, Math.min(40, saved.exhaustion)) : 0;
        player.oxygen = typeof saved.oxygen === 'number' && Number.isFinite(saved.oxygen) ? Math.max(0, Math.min(300, saved.oxygen)) : 300;
        bedSpawnPos = (Array.isArray(saved.bedSpawn) && saved.bedSpawn.length === 3 && saved.bedSpawn.every((v) => Number.isFinite(v)))
          ? new THREE.Vector3(saved.bedSpawn[0], saved.bedSpawn[1], saved.bedSpawn[2]) : null;
        timeOfDay = typeof saved.time === 'number' ? ((saved.time % 24000) + 24000) % 24000 : 1000;
        if (saved.xp) xpMgr?.deserializePlayer(saved.xp);
        if (Array.isArray(saved.effects)) statusEffects?.deserialize(saved.effects);
      } else {
        player.pos.copy(spawnPos());
        player.health = 20;
        player.hunger = 20; player.saturation = 5; player.exhaustion = 0;
        timeOfDay = 1000; // Yeni dünya her zaman sabah (1000) başlar!
        inventory.clearAll(true);
        inventory.sel = 0; selected = 0;
        xpMgr?.resetPlayerXP();
        statusEffects?.clear();
      }
      selected = inventory.sel || 0;
      renderHotbar();
    } catch {
      player.pos.copy(spawnPos());
    }
    player.vel.set(0, 0, 0);
    player.fallStart = player.pos.y;
    updateHearts(); updateModeBadge(); updateBubbles(); updateXpBar(); showSelectedName(); updateHunger();

    // spawn çevresini önden yükle: önce 3x3 hızlı, gerisi stream
    say(t('loading.spawning'));
    const scx = Math.floor(player.pos.x / 16), scz = Math.floor(player.pos.z / 16);
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++)
      await chunkManager.ensureChunk(scx + dx, scz + dz);
    // Güvenli doğma noktası doğrulaması (asla yerin altında, blok içinde veya sıvıda doğma yok!)
    if (!saved?.pos || collides(player.pos.x, player.pos.y, player.pos.z)) {
      ensureSafeSpawn(player.pos);
      player.fallStart = player.pos.y;
    }
    // Eski kayıtlardan gelen veya yönü eksik kalmış merdivenleri ve çit kapılarını otomatik hizala
    try {
      for (const c of chunkManager.chunks.values()) {
        const blks = c.blocks;
        const baseWX = c.cx * 16, baseWZ = c.cz * 16;
        for (let i = 0; i < blks.length; i++) {
          const bid = blks[i];
          if (bid !== 197 && !BLOCKS[bid]?.gate) continue;
          const y = MIN_Y + Math.floor(i / 256);
          const lz = Math.floor((i % 256) / 16), lx = i % 16;
          const wx = baseWX + lx, wz = baseWZ + lz;
          const k = tkey(wx, y, wz);
          if (bid === 197) {
            if (ladderMap.has(k)) continue;
            const isSolidWall = (id) => id && BLOCKS[id] && !BLOCKS[id].saydam;
            let f = 0;
            if (isSolidWall(chunkManager.getBlock(wx, y, wz + 1))) f = 0;
            else if (isSolidWall(chunkManager.getBlock(wx, y, wz - 1))) f = 1;
            else if (isSolidWall(chunkManager.getBlock(wx + 1, y, wz))) f = 2;
            else if (isSolidWall(chunkManager.getBlock(wx - 1, y, wz))) f = 3;
            ladderMap.set(k, f);
          } else {
            // Çit kapısı kaydı eksikse komşu çit/katı bloğa göre X veya Z eksenine hizala
            if (gateMap.has(k)) continue;
            const conn = (id) => !!(id && BLOCKS[id] && (BLOCKS[id].fence || BLOCKS[id].gate || !BLOCKS[id].saydam));
            const hasX = conn(chunkManager.getBlock(wx + 1, y, wz)) || conn(chunkManager.getBlock(wx - 1, y, wz));
            const hasZ = conn(chunkManager.getBlock(wx, y, wz + 1)) || conn(chunkManager.getBlock(wx, y, wz - 1));
            gateMap.set(k, { face: (!hasX && hasZ) ? 2 : 0, open: false });
          }
        }
      }
    } catch {}
    for (const c of chunkManager.chunks.values()) chunkManager.remesh(c);
    scanTorches();
    scanLava();
    scanFurnaces();
    scanChestPairs();
    scanFires();
    chunkManager.updateStreaming(player.pos.x, player.pos.z);
    // Normal ve düz dünyada başlangıç hayvanlarını doğal olarak doğur (gündüz)
    if (mobMgr && (timeOfDay < 12542 || timeOfDay > 23460)) {
      try { mobMgr.spawnInitialWildlife({ playerPos: player.pos, getBlock: simGet }); } catch {}
    }

    if (seedEl) seedEl.textContent = `${WORLD_NAME} | Seed: ${SEED_STR} | Y: ${MIN_Y}..${MAX_Y} | Border: ±250k | ${GAMEMODE === 'creative' ? t('mode.creative') : t('mode.survival')}`;
    const menuSeed = document.getElementById('menuSeed');
    if (menuSeed) menuSeed.textContent = `${WORLD_NAME} (Seed: ${SEED_STR})`;
    renderHotbar();
    hideLoading();
    worldReady = true;
    hasStarted = true;
    wantMain = false;
    justEntered = true;
    // Kesin canlılık kuralı: 0 canla/kayıtlı ölüyle oyuna ASLA başlanmaz (MC: ölüm ekranı -> Yeniden Doğ)
    if (IS_SPECTATOR) {
      player.health = 20;
    } else if (GAMEMODE === 'survival' && player.health <= 0) {
      player.health = 0;
      kill(t('death.defaultReason'));
    }
    refreshMenus();
    if (!animating) { animating = true; animate(); }
    try {
      chat.msg(t('msg.enteredWorld', WORLD_NAME, GAMEMODE === 'creative' ? t('msg.modeCreative') : t('msg.modeSurvival')), 'sys');
      if (GAMEMODE === 'survival') chat.msg(t('msg.welcomeSurvival'), 'sys');
      else chat.msg(t('msg.welcomeCreative'), 'sys');
    } catch {}
    if (!mpMgr) {
      mpMgr = new MultiplayerManager({
        scene,
        onChat: (text, cls) => { try { chat?.msg(text, cls); } catch {} },
        onRemoteBlock: (x, y, z, id) => {
          if (!chunkManager) return;
          const prevId = chunkManager.getBlock(x, y, z);
          mpApplyingRemote = true;
          try {
            chunkManager.setBlock(x, y, z, id);
            // Başka oyuncu blok kırdıysa (prevId -> 0) o bloğun dokusundan partikül üret.
            if (id === 0 && prevId) { try { effects?.burst(x, y, z, prevId); } catch {} }
            // Uzak ekin/tarla kayıtları host büyümesi için işlensin, kırılan ekin kaydı temizlensin
            try {
              if (isCropId(id)) farmingMgr.registerCrop(x, y, z);
              else if (id === 0) farmingMgr.onBlockRemoved(x, y, z);
            } catch {}
            trackTorch(x, y, z, id);
            if (mpMgr?.isHost) {
              if (LEAF_IDS.has(id)) persistentLeaves.add(tkey(x, y, z));
              else if (id === 0 && (LOG_IDS.has(prevId) || LEAF_IDS.has(prevId))) {
                persistentLeaves.delete(tkey(x, y, z));
                scheduleLeafDecayAround(x, y, z, LOG_IDS.has(prevId) ? 5 : 2);
              }
            }
          } finally {
            mpApplyingRemote = false;
          }
        },
        onLocalHit: (dmg, kx, ky, kz, attacker, crit = false) => {
          if (player.dead || GAMEMODE !== 'survival' || IS_SPECTATOR) return;
          const now = performance.now();
          if (now < (player._pvpIFrameUntil || 0)) return; // MC 1.21.1: 0.5 sn dokunulmazlık (i-frame)
          player._pvpIFrameUntil = now + 500;
          player.vel.x = kx;
          player.vel.y = Math.min(5.2, ky);
          player.vel.z = kz;
          player.onGround = false;
          try { playHit(); } catch {}
          if (crit) effects?.spawnCritParticles(player.pos.x, player.pos.y + 1.05, player.pos.z);
          if (dmg >= 0.25) {
            damage(dmg, `${attacker} tarafından ${crit ? 'kritik ' : ''}vuruldun`);
          } else {
            playerHurtFlashT = 0.28;
          }
        },
        onCrit: (x, y, z) => {
          effects?.spawnCritParticles(x, y, z);
        },
        onPlayerDeathPoof: (x, y, z) => {
          try { effects?.spawnPoofParticles(x, y, z); } catch {}
        },
        onRemoteTp: (x, y, z, by) => {
          player.pos.set(
            Math.max(-249999, Math.min(249999, x)),
            Math.max(MIN_Y + 1, Math.min(MAX_Y + 5, y)),
            Math.max(-249999, Math.min(249999, z))
          );
          player.vel.set(0, 0, 0);
          toast(t('main.teleportedBy', by));
        },
        onHostShutdown: async (info) => {
          await exitToMenu(false);
          const isObj = info && typeof info === 'object';
          const kind = isObj ? info.kind : 'disconnect';
          const reason = isObj ? info.reason : (info || 'Sunucu bağlantısı kapatıldı.');
          const by = isObj ? info.by : '';
          const modal = document.getElementById('disconnectModal');
          if (modal && (kind === 'kick' || kind === 'ban')) {
            const titleEl = document.getElementById('dcTitle');
            const iconEl = document.getElementById('dcIcon');
            const reasonEl = document.getElementById('dcReason');
            const byEl = document.getElementById('dcBy');
            const backBtn = document.getElementById('dcBackBtn');
            modal.classList.toggle('dc-ban', kind === 'ban');
            if (iconEl) iconEl.textContent = kind === 'ban' ? '🚫' : '⚠️';
            if (titleEl) titleEl.textContent = kind === 'ban' ? t('main.kickTitleBan') : t('main.kickTitleKick');
            if (reasonEl) reasonEl.textContent = reason;
            if (byEl) byEl.textContent = by ? t('main.kickBy', by) : '';
            if (backBtn) {
              backBtn.onclick = () => {
                modal.classList.add('hidden');
                if (typeof window.__openMultiMenu === 'function') window.__openMultiMenu();
              };
            }
            modal.classList.remove('hidden');
          } else {
            toast(reason);
            if (typeof window.__openMultiMenu === 'function') window.__openMultiMenu();
          }
        },
        getLocalState: () => {
          const sel = inventory ? inventory.selectedSlot() : null;
          const off = inventory ? inventory.offhand : null;
          return {
            x: player.pos.x,
            y: player.pos.y,
            z: player.pos.z,
            yaw: player.yaw,
            pitch: player.pitch,
            swinging: !!fpHand?.swinging || !!mouseL,
            sneaking: !!player.sneaking,
            sprinting: !!player.sprinting,
            inWater: !!player.inWater,
            swimming: !!player.swimming,
            onGround: !!player.onGround,
            blocking: !!player.blocking,
            bow: player.bowCharging ? Math.round((player.bowCharge || 0) * 255) : 0,
            eat: player.eating ? 1 : 0,
            hurt: playerHurtFlashT > 0,
            dead: !!player.dead,
            deathT: player.dead ? Math.min(1, player.deathAnimT || 0) : 0,
            hp: Math.max(0, Math.round((player.health || 0) * 10) / 10),
            hunger: Math.round(player.hunger || 0),
            sat: Math.round((player.saturation || 0) * 10) / 10,
            fx: statusEffects.serialize().map((e) => e.id + ':' + e.level).join(','),
            invisible: statusEffects.has('invisibility'),
            heldId: sel ? sel.id : 0,
            heldKind: sel ? (sel.kind || defaultKindOf(sel.id)) : '',
            offId: off ? off.id : 0,
            offKind: off ? (off.kind || defaultKindOf(off.id)) : '',
            armor: getEquippedArmorIds(),
            gamemode: IS_SPECTATOR ? 'spectator' : GAMEMODE,
            name: getPlayerName(),
          };
        },
        onRemoteArrow: (data) => {
          if (!arrowMgr || !data) return;
          if (data.op === 'pickup') { arrowMgr.removeByNetId(data.netId); return; }
          arrowMgr.spawnArrow(
            { x: data.x, y: data.y, z: data.z },
            { x: data.vx, y: data.vy, z: data.vz },
            { crit: !!data.crit, damage: data.dmg || 6, canPickup: data.canPickup !== false, fromPlayer: false, remote: true, netId: data.netId }
          );
          try { playBowShoot(); } catch {}
        },
        // Host -> Yeni katılan / tekrar giren (Rejoin) istemciye otoriter tam dünya durumu
        getFullWorldSnapshot: () => {
          const blocks = [];
          for (const [k, bid] of mpSessionEdits.entries()) {
            const [bx, by, bz] = k.split(',').map(Number);
            blocks.push([bx, by, bz, bid]);
          }
          const gates = {};
          for (const [k, st] of gateMap) gates[k] = st;
          return {
            meta: { timeOfDay: Math.floor(timeOfDay), weather: 'clear', difficulty: DIFFICULTY, hardcore: IS_HARDCORE },
            blocks,
            gates,
            doors: doorMgr ? doorMgr.serialize() : {},
            farming: farmingMgr ? farmingMgr.serialize() : {},
            beds: (() => { try { const o = {}; for (const [k, f] of bedMap) o[k] = f; return o; } catch { return {}; } })(),
            signs: signMgr ? signMgr.serialize() : {},
            mobs: mobMgr ? mobMgr.exportMobs() : [],
            orbs: xpMgr ? xpMgr.exportOrbs() : [],
          };
        },
        onFullWorldSync: (snap) => {
          if (!snap) return;
          if (typeof snap.meta?.timeOfDay === 'number') timeOfDay = ((snap.meta.timeOfDay % 24000) + 24000) % 24000;
          if (snap.gates && typeof snap.gates === 'object') {
            for (const [k, st] of Object.entries(snap.gates)) gateMap.set(k, { face: (st?.face | 0) & 3, open: !!st?.open });
          }
          if (snap.doors && typeof snap.doors === 'object') { try { doorMgr.load(snap.doors); } catch {} }
          if (snap.beds && typeof snap.beds === 'object') { try { bedMap.clear(); for (const [k, f] of Object.entries(snap.beds)) bedMap.set(k, (f | 0) & 63); } catch {} }
          if (snap.farming && typeof snap.farming === 'object') { try { farmingMgr.load(snap.farming); } catch {} }
          if (snap.signs && signMgr) signMgr.load(snap.signs);
          if (Array.isArray(snap.blocks) && chunkManager) {
            mpApplyingRemote = true;
            try {
              chunkManager.setBlocksBatch(snap.blocks, { silent: true });
              for (const [bx, by, bz, bid] of snap.blocks) trackTorch(bx, by, bz, bid);
            } finally { mpApplyingRemote = false; }
          }
          if (mobMgr && Array.isArray(snap.mobs)) {
            mobMgr.remoteDriven = true;
            mobMgr.applyRemoteSnapshot(snap.mobs);
          }
          if (xpMgr && Array.isArray(snap.orbs)) {
            for (const [oid, val, ox, oy, oz] of snap.orbs) xpMgr.spawnOrb(ox, oy, oz, val, oid);
          }
        },
        onRemoteSign: (data) => {
          if (!data || !signMgr) return;
          signMgr.setSign(data.x, data.y, data.z, data);
        },
        onRemoteDoor: (data) => {
          if (!data || !chunkManager) return;
          const bx = data.x | 0, by = data.y | 0, bz = data.z | 0;
          if (data.kind === 'gate') {
            gateMap.set(tkey(bx, by, bz), { face: (data.face | 0) & 3, open: !!data.open });
          } else {
            try {
              const st = doorMgr.get(bx, by, bz);
              st.face = (data.face | 0) & 3;
              st.hinge = data.hinge < 0 ? -1 : 1;
              st.open = !!data.open;
            } catch {}
          }
          const cx = Math.floor(bx / 16), cz = Math.floor(bz / 16);
          chunkManager.enqueueMesh(cx, cz, true);
          const c = chunkManager.chunks.get(cx + ',' + cz);
          if (c) chunkManager.remesh(c);
        },
        onRemoteExplosion: (data) => {
          if (!data || !chunkManager) return;
          try { explosionEffect((data.cx || 0) + 0.5, (data.cy || 0) + 0.5, (data.cz || 0) + 0.5); } catch {}
          if (Array.isArray(data.blocks) && data.blocks.length) {
            mpApplyingRemote = true;
            try {
              chunkManager.setBlocksBatch(data.blocks.map(([x, y, z]) => [x, y, z, 0]), { silent: true });
            } finally { mpApplyingRemote = false; }
          }
          const ex = (data.cx || 0) + 0.5, ey = (data.cy || 0) + 0.5, ez = (data.cz || 0) + 0.5;
          const rad = (data.r || 4) * 2;
          const d = Math.hypot(player.pos.x - ex, player.pos.y + 0.9 - ey, player.pos.z - ez);
          if (d < rad && GAMEMODE === 'survival' && !player.dead && !IS_SPECTATOR) {
            const impact = Math.max(0, 1 - d / rad);
            const dmg = Math.round(((impact * impact + impact) * 0.5) * 7 * rad + 1);
            if (dmg > 0) damage(dmg, 'Patlama');
            const inv = 1 / Math.max(0.4, d);
            player.vel.x += (player.pos.x - ex) * inv * impact * 11;
            player.vel.z += (player.pos.z - ez) * inv * impact * 11;
            player.vel.y += Math.max(2.5, impact * 7);
          }
        },
        onAdminAction: (act) => {
          if (!act) return;
          if (act.cmd === 'gamemode' && act.mode) {
            setGamemode(act.mode);
            toast(t('main.modeBy', act.by, act.mode));
          } else if (act.cmd === 'give' && act.itemId) {
            inventory?.addItem(act.itemId, act.count || 1, act.kind || null);
            renderHotbar();
            toast(t('main.giftBy', act.by));
          } else if (act.cmd === 'clear') {
            inventory?.clearAll();
            renderHotbar();
            toast(t('main.clearedBy', act.by));
          } else if (act.cmd === 'heal') {
            player.health = 20; player.hunger = 20; player.saturation = 20;
            updateHearts(); updateHungerUI();
            toast(t('main.healedBy', act.by));
          } else if (act.cmd === 'kill') {
            kill(`${act.by} tarafından öldürüldü`);
          } else if (act.cmd === 'effect' && act.effect) {
            if (act.effect === 'clear') statusEffects.clear();
            else statusEffects.apply(act.effect, act.duration || 30, act.level || 1);
            toast(t('main.effectBy', act.by));
          } else if (act.cmd === 'time' && typeof act.time === 'number') {
            timeOfDay = act.time;
          }
        },
        onWorldTime: (d) => {
          if (typeof d?.timeOfDay !== 'number') return;
          // Paket yaşı + işaretli en kısa fark: büyükse sert snap, küçükse yumuşak slew (drift düzeltme)
          const ageMs = typeof d.t === 'number' ? Math.min(5000, Math.max(0, Date.now() - d.t)) : 0;
          const elapsed = (ageMs / 1000) * (24000 / DAY_LENGTH_S);
          const expected = (((d.timeOfDay + elapsed) % 24000) + 24000) % 24000;
          let diff = expected - timeOfDay;
          if (diff > 12000) diff -= 24000;
          else if (diff < -12000) diff += 24000;
          if (Math.abs(diff) > 600) { timeOfDay = expected; timeSlew = 0; }
          else if (Math.abs(diff) > 2) timeSlew = Math.max(-500, Math.min(500, diff * 1.2));
        },
        onMobEvent: (data) => {
          if (!data || !mobMgr) return;
          if (data.op === 'spawn_req' && mpMgr?.isHost) {
            // İstemci yumurta ile mob çağırdı -> Host otoriter olarak doğurup herkese yayınlar!
            const m = mobMgr.summon(data.type, data.x, data.y, data.z);
            if (m) mpMgr.sendMobEvent({ op: 'spawn', netId: m.netId, type: m.type, x: m.pos.x, y: m.pos.y, z: m.pos.z });
          } else if (data.op === 'spawn' && !mpMgr?.isHost) {
            mobMgr.summon(data.type, data.x, data.y, data.z, data.netId, { woolColor: data.color });
          } else if (data.op === 'delta' && !mpMgr?.isHost) {
            mobMgr.applyRemoteDeltas(data.d);
          } else if (data.op === 'hit' && mpMgr?.isHost) {
            const m = mobMgr.findByNetId(data.netId);
            if (m && !m.dead) {
              mobMgr.hitMob(m, data.dmg || 2, { x: data.kx || 0, z: data.kz || 0 }, {
                spawnDrop: (id, x, y, z, kind = 'item') => effects?.spawnDrop(id, x, y, z, null, kind),
                onMobKill: (km) => { const xp = xpForMobKill(km); if (xp > 0) spawnXpAt(km.pos.x, km.pos.y + 0.5, km.pos.z, xp); },
              }, { sprinting: !!data.sprinting });
            }
          } else if (data.op === 'die' && !mpMgr?.isHost) {
            mobMgr.killByNetId(data.netId);
          }
        },
        onXpEvent: (data) => {
          if (!data || !xpMgr) return;
          if (data.op === 'spawn' && !mpMgr?.isHost) {
            xpMgr.spawnOrb(data.x, data.y, data.z, data.val || 3, data.id);
          } else if (data.op === 'pickup') {
            xpMgr.removeById(data.id);
          }
        },
      });
      window.__mp = mpMgr;
      if (mobMgr) {
        mobMgr.onSpawn = (m) => {
          if (mpMgr?.active && mpMgr.isHost) {
            mpMgr.sendMobEvent({ op: 'spawn', netId: m.netId, type: m.type, x: m.pos.x, y: m.pos.y, z: m.pos.z, color: m.woolColor || 0 });
          }
        };
        mobMgr.onDie = (m) => {
          if (mpMgr?.active && mpMgr.isHost) {
            mpMgr.sendMobEvent({ op: 'die', netId: m.netId });
          }
        };
      }
    }
    if (opts?.mp) {
      mpMgr.connect(opts.mp).then(() => updateOpenMpBtnVisibility()).catch((e) => {
        try { chat?.msg('Çok oyunculu bağlantı hatası: ' + (e.message || e), 'err'); } catch {}
      });
    } else {
      updateOpenMpBtnVisibility();
    }

    tryLock(); // buton tıklamasından gelindiği için genelde tutar
  } catch (err) {
    console.error('Dünya girişi başarısız:', err);
    say(t('loading.errorFallback'));
    setTimeout(() => { hideLoading(); worldReady = false; wantMain = true; refreshMenus(); }, 800);
  }
}

// Menüye çık (kayıtlı dünyayı korur, oyun döngüsü + moblar + fizik + ağ tamamen durdurulur!)
// KESİN SIRA: 1) Bekleyen autosave'i iptal et + açık panellerden imleç eşyasını iade et
//             2) Deep-clone snapshot al ve await saveAll(snapshot) ile IndexedDB'ye yazılmasını BEKLE
//             3) isExitingWorld kilidi altında sahneyi imha et ve state'i sessizce (silent) sıfırla!
async function exitToMenu(save = true) {
  if (_autosaveTimer) { clearTimeout(_autosaveTimer); _autosaveTimer = null; }
  animating = false;
  if (rafId !== null) { cancelAnimationFrame(rafId); rafId = null; }
  worldReady = false;
  hasStarted = false;
  if (tabListTimer) { clearInterval(tabListTimer); tabListTimer = null; }
  tabListOpen = false;
  document.getElementById('tabPlayerList')?.classList.add('hidden');
  document.getElementById('openMpModal')?.classList.add('hidden');
  // Ölüm ekranı / kick-ban modalı ana menüde ASLA asılı kalmaz (ölümden çıkış dahil)
  document.getElementById('deathScreen')?.classList.add('hidden');
  document.getElementById('disconnectModal')?.classList.add('hidden');
  player.dead = false;
  player.deathAnimT = 0; player._deathStartAt = 0; player._deathPoofDone = false;
  hurtTimeT = 0;
  if (camera) camera.rotation.z = 0;
  cancelEating();
  if (sleepState) {
    sleepState = null;
    const sl = document.getElementById('sleepOverlay');
    if (sl) sl.style.display = 'none';
  }
  clearAllKeys();
  mouseL = false; mouseR = false;
  cameraMode = 0;
  if (localPlayerModel) localPlayerModel.root.visible = false;
  try { await mpMgr?.leave(); } catch {}
  document.exitPointerLock?.();
  // Önce açık craft/envanter panellerini kapat (imleçte/2x2'de tutulan eşyalar çantaya geri dönsün)
  try { craftInv?.close(true); } catch {}
  try { craftTable?.close(true); } catch {}
  try { furnaceUI?.close(); } catch {}
  try { chestUI?.close(); } catch {}
  try { inventory?.close(); } catch {}
  // Şimdi deep-cloned tam anlık görüntüyü al ve IndexedDB'ye yazımı kesin olarak BEKLE
  if (save && chunkManager) {
    const exitSnap = buildPlayerSaveSnapshot();
    try { await saveAll(exitSnap); } catch {}
  }
  // Kayıt bittikten sonra kilitle, dünyayı imha et ve oturum state'ini sessizce sıfırla
  isExitingWorld = true;
  try {
    hideBreakBar(); try { effects?.hideCrack(); } catch {}
    disposeWorld();
    resetWorldSessionState();
  } finally {
    isExitingWorld = false;
  }
  wantMain = true;
  justEntered = false;
  hideLoading();
  refreshMenus();
}

window.__enterWorld = enterWorld;
window.__exitToMenu = exitToMenu;
window.__currentWorld = () => (worldReady ? WORLD_ID : null);
// Hata ayıklama/QA tutamağı: konsoldan (veya otomasyonla) oyunun iç durumuna erişim.
// Sıvı motoru, kova akışı ve zırh takımı bu üzerinden test edilir.
window.__game = {
  get chunkManager() { return chunkManager; },
  get player() { return player; },
  get camera() { return camera; },
  get fluidSim() { return fluidSim; },
  get fallSim() { return fallSim; },
  get inventory() { return inventory; },
  get worldReady() { return worldReady; },
  get gamemode() { return GAMEMODE; },
  getBlock: (x, y, z) => getBlock(x, y, z),
  setBlock: (x, y, z, id) => chunkManager?.setBlock(x, y, z, id),
  tryPlaceFromCross,
  raycastVoxel,
  simHooks,
  damage,
  setGamemode,
  teleport: (x, y, z) => { player.pos.set(x, y, z); player.vel.set(0, 0, 0); player.fallStart = y; },
  look: (yaw, pitch) => { player.yaw = yaw; player.pitch = pitch ?? 0; },
};

// Hafif boot: DB + aktif id, o kadar. Ağır iş enterWorld'de.
(async function bootLight() {
  try { applyI18n(); } catch {}
  try { initCustomTooltip(); } catch {}
  // Dil değişiminde dinamik UI metinleri yeniden uygulanır
  window.addEventListener('langchange', () => {
    try { applyI18n(); } catch {}
    try { updateModeBadge(); } catch {}
    try { renderHotbar(); } catch {}
    try { if (inventory) inventory.renderAll(); } catch {}
  });
  try { await openDB(); } catch {}
  try {
    if (urlWorld) { WORLD_ID = urlWorld; await dbMeta.set('active-world', WORLD_ID); }
    else {
      const fromMeta = await dbMeta.get('active-world', null);
      const legacy = localStorage.getItem('mc-v2-active-world');
      WORLD_ID = fromMeta || legacy || 'default';
      if (legacy && !fromMeta) await dbMeta.set('active-world', WORLD_ID);
      try { localStorage.removeItem('mc-v2-active-world'); localStorage.removeItem('mc-v2-seed'); localStorage.removeItem('mc-v2-gamemode'); } catch {}
    }
  } catch {}
  setInterval(saveAll, SAVE_AUTOSAVE_MS);
  addEventListener('beforeunload', () => {
    saveAll();
    try { renderer.forceContextLoss(); } catch {}
  });
  booted = true;
  refreshMenus(); // menü + logo anında görünür
  // ?debug=lock: kilit/menü günlüğü
  try {
    if (new URLSearchParams(location.search).get('debug') === 'lock') {
      const el = document.createElement('div');
      el.id = 'lockDebug';
      el.style.cssText = 'position:fixed;right:8px;bottom:8px;z-index:200;background:rgba(0,0,0,0.8);color:#ffd27a;font-size:11px;padding:8px 10px;border:1px solid #ffd27a;border-radius:6px;max-width:340px;pointer-events:none;font-family:monospace';
      document.body.appendChild(el);
    }
  } catch {}
  // ?debug=perf: kare süresi + kuyruk + drawcall
  try {
    if (new URLSearchParams(location.search).get('debug') === 'perf') {
      const el = document.createElement('div');
      el.id = 'perfDebug';
      el.style.cssText = 'position:fixed;right:8px;top:120px;z-index:200;background:rgba(0,0,0,0.8);color:#7cc4ff;font-size:11px;padding:8px 10px;border:1px solid #7cc4ff;border-radius:6px;max-width:360px;pointer-events:none;font-family:monospace';
      el.textContent = 'perf bekleniyor...';
      document.body.appendChild(el);
    }
  } catch {}
  // Açılış splash: logo 1.2sn tam ekran, sonra menüye geçiş
  try {
    setTimeout(() => {
      const sp = document.getElementById('bootSplash');
      if (!sp) return;
      sp.classList.add('gone');
      setTimeout(() => sp.classList.add('off'), 550);
    }, 1200);
  } catch {}
})();
