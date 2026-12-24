import { openDB, dbWorlds, dbChunks, dbPlayers, dbMeta } from '../core/idb.js';
import { DEFAULT_SEED } from '../core/config.js';
import { t, applyI18n, getLang, setLang, getPlayerName, setPlayerName } from '../core/i18n.js';
import { KEYBIND_META, getBind, setBind, resetBinds, formatKeyCode } from '../core/keybinds.js';
import { getSkinState, setSkinPreset, setCustomSkinDataUrl, getCapeState } from '../core/skins.js?v=5';
import { SkinViewer3D } from './skinViewer.js';
import { openSkinStoreModal } from './skinStore.js';
import { hasSupabaseConfig } from '../net/supabaseConfig.js';
import { listServers } from '../net/multiplayer.js';

let activeSkinViewer = null;
function destroySkinViewer() {
  if (activeSkinViewer) {
    try { activeSkinViewer.destroy(); } catch {}
    activeSkinViewer = null;
  }
}

const $ = (id) => document.getElementById(id);
let activeCache = 'default';
const activeId = () => activeCache;

// ============ İLK GİRİŞ MODALI (Premium / Profesyonel) ============
// Oyuncu adı + dil girilmeden oyun başlamaz; localStorage'a kaydedilir.
(function setupFirstRun() {
  try {
    const modal = document.getElementById('firstRunModal');
    if (!modal) return;
    const hasName = !!localStorage.getItem('mc-player-name');
    const hasLang = !!localStorage.getItem('mc-lang');
    if (hasName && hasLang) { applyI18n(); return; } // zaten kayıtlı

    applyI18n();
    modal.style.display = 'flex';
    const btnTr = document.getElementById('frLangTr');
    const btnEn = document.getElementById('frLangEn');
    const nameInput = document.getElementById('frName');
    const err = document.getElementById('frError');
    const startBtn = document.getElementById('frStart');
    let pendingLang = getLang();
    const refreshActive = () => {
      btnTr?.classList.toggle('active', pendingLang === 'tr');
      btnEn?.classList.toggle('active', pendingLang === 'en');
    };
    btnTr?.addEventListener('click', () => { pendingLang = 'tr'; setLang('tr'); applyI18n(); refreshActive(); });
    btnEn?.addEventListener('click', () => { pendingLang = 'en'; setLang('en'); applyI18n(); refreshActive(); });
    refreshActive();
    nameInput?.addEventListener('keydown', (e) => { if (e.key === 'Enter' && startBtn) startBtn.click(); });
    startBtn?.addEventListener('click', () => {
      const name = (nameInput?.value || '').trim();
      if (name.length < 2) { if (err) err.textContent = t('firstRun.errorName'); return; }
      setPlayerName(name);
      setLang(pendingLang);
      applyI18n();
      modal.style.display = 'none';
      try { document.getElementById('chatInput')?.blur(); } catch {}
      // Menüyü yeniden çevirilerle çiz
      try { window.dispatchEvent(new CustomEvent('langchange', { detail: pendingLang })); } catch {}
    });
    setTimeout(() => nameInput?.focus(), 80);
  } catch (e) { console.warn('[firstRun]', e); }
})();

// Oyun-wide ayar state'i (main.js ve diğer modüller tarafından okunabilir)
window.gameSettings = window.gameSettings || {
  guiScale: 'auto', // 'auto' | '1' | '2' | '3' | '4' (MC 1.21.1 GUI ölçeği; auto açılışta hesaplanır ve sabitlenir)
  renderDistance: 6,
  fov: 70, // MC 1.21.1: 30 (Zoom) - 110 (Quake Pro), varsayılan: 70
  brightness: 55, // 0..100 Parlaklık / Gamma
  shadowQuality: 'orta', // 'dusuk' | 'orta' | 'yuksek'
  showFps: false, // FPS göstergesi
  graphics: 'hizli', // 'hizli' | 'güzel'
  particles: 'tam', // 'tam' | 'azaltilmis' | 'kapali'
  invertMouse: false,
  mouseSensitivity: 100,
  subtitles: true,
  volume: 100,
};

// Kullanıcı tanımlı özel ayarlar (localStorage'da kalıcı olarak saklanır)
window.customSettings = window.customSettings || {};

const GAME_SETTINGS_KEY = 'mc-game-settings';
const CUSTOM_SETTINGS_KEY = 'mc-custom-settings';

function loadGameSettings() {
  try {
    const raw = localStorage.getItem(GAME_SETTINGS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        Object.assign(window.gameSettings, parsed);
      }
    }
  } catch {}
}
function saveGameSettings() {
  try {
    localStorage.setItem(GAME_SETTINGS_KEY, JSON.stringify(window.gameSettings));
    window.dispatchEvent(new CustomEvent('gamesettingschange', { detail: window.gameSettings }));
  } catch {}
}

function loadCustomSettings() {
  try {
    const raw = localStorage.getItem(CUSTOM_SETTINGS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        window.customSettings = parsed;
      }
    }
  } catch {}
}
function saveCustomSettings() {
  try {
    localStorage.setItem(CUSTOM_SETTINGS_KEY, JSON.stringify(window.customSettings));
  } catch {}
}

async function loadActive() {
  try {
    const m = await dbMeta.get('active-world', null);
    const legacy = localStorage.getItem('mc-v2-active-world');
    activeCache = m || legacy || 'default';
    if (legacy && !m) await dbMeta.set('active-world', activeCache);
    try { localStorage.removeItem('mc-v2-active-world'); } catch {}
  } catch {}
}
async function setActive(id) {
  activeCache = id;
  try { await dbMeta.set('active-world', id); } catch {}
}

function fmtDate(ts) {
  try { return new Date(ts).toLocaleDateString('tr-TR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }); }
  catch { return ''; }
}

function randomSeed() {
  return String(Math.floor(Math.random() * 2 ** 31) - 2 ** 30);
}

async function ensureDefault() {
  const list = await dbWorlds.list();
  if (!list.length) {
    await dbWorlds.put({
      id: 'default', name: t('world.firstDefaultName'), seed: DEFAULT_SEED,
      gamemode: 'creative',
      createdAt: Date.now(), lastPlayed: Date.now(),
    });
  }
  const worlds = await dbWorlds.list();
  if (!worlds.some((w) => w.id === activeCache)) {
    await setActive(worlds[0]?.id || 'default');
  }
}

const SPLASHES_TR = [
  '%100 JavaScript!', 'Sonsuz chunk!', 'Creeper yok!', "Seed'in yaz!", 'KankaCraft!',
  '1.21 uyumlu!', 'Elmas -59\'da!', 'Kırmızı bariyere dikkat!', 'T ile sohbet!',
  'Sürün ve koş!', 'Yaprak çürümeli!', 'Mesafe ayarla!',
];
const SPLASHES_EN = [
  '100% JavaScript!', 'Endless chunks!', 'No creepers!', 'Type the seed!', 'KankaCraft!',
  '1.21 compatible!', 'Diamonds at -59!', 'Watch the red border!', 'T for chat!',
  'Sneak and sprint!', 'Leaves should decay!', 'Adjust distance!',
];
function splashes() { return getLang() === 'en' ? SPLASHES_EN : SPLASHES_TR; }

function showScreen(name) {
  const screens = ['menuMain', 'menuSingle', 'menuCreateWorld', 'menuHelp', 'menuSettings', 'menuMulti', 'menuCreateServer'];
  for (const s of screens) {
    const el = document.getElementById(s);
    if (el) el.classList.toggle('hidden', s !== name);
  }
}

// ============ AYARLAR PANELİ (kategorili, neredeyse tam ekran) ============
// Sidebar'lı tam-ekran modal: Oyun & Görüntü / Kontroller / Ses & Altyazı / Oyuncu & Dil / Özel / Hakkında.
const SETTINGS_CATS = [
  { id: 'game', icon: '🎮', key: 'settings.catGame' },
  { id: 'controls', icon: '🖱️', key: 'settings.catControls' },
  { id: 'audio', icon: '🔊', key: 'settings.catAudio' },
  { id: 'performance', icon: '⚡', key: 'settings.catPerformance' },
  { id: 'player', icon: '👤', key: 'settings.catPlayer' },
  { id: 'custom', icon: '🛠️', key: 'settings.catCustom' },
  { id: 'about', icon: 'ℹ️', key: 'settings.catAbout' },
];
let settingsTab = 'game';
// Sekme metninden baştaki emojiyi at (ikon ayrı gösteriliyor; yoksa çift görünür)
const LEADING_EMOJI = /^(\p{Extended_Pictographic}(\uFE0F|\u200D\p{Extended_Pictographic})*\s*)+/u;
const cleanLabel = (s) => String(s).replace(LEADING_EMOJI, '');

function closeSettingsPanel() {
  destroySkinViewer();
  const p = document.getElementById('settingsPanel');
  if (p) p.classList.add('hidden');
}

function sectionLabel(text) {
  const d = document.createElement('div');
  d.className = 'setting-section-label';
  d.textContent = text;
  return d;
}
function iconSpan(icon) {
  const s = document.createElement('span');
  s.className = 'setting-icon-row';
  s.textContent = icon;
  return s;
}
function labelSpan(text, sub = '') {
  const wrap = document.createElement('div');
  wrap.className = 'setting-label-wrap';
  const s = document.createElement('span');
  s.className = 'setting-label';
  s.textContent = text;
  wrap.appendChild(s);
  if (sub) {
    const d = document.createElement('span');
    d.className = 'setting-sub';
    d.textContent = sub;
    wrap.appendChild(d);
  }
  return wrap;
}
function sliderRow({ icon, label, sub = '', min, max, step = 1, unit = '', get, set }) {
  const row = document.createElement('div');
  row.className = 'setting-row setting-card';
  row.appendChild(iconSpan(icon));
  row.appendChild(labelSpan(label, sub));
  const cur = Math.max(min, Math.min(max, Number(get()) || min));
  const ctrl = document.createElement('div');
  ctrl.className = 'setting-slider-wrap';
  const range = document.createElement('input');
  range.type = 'range';
  range.className = 'setting-range';
  range.min = String(min);
  range.max = String(max);
  range.step = String(step);
  range.value = String(cur);
  const badge = document.createElement('span');
  badge.className = 'setting-val-pill';
  const syncFill = (v) => {
    const pct = ((v - min) / Math.max(1e-6, max - min)) * 100;
    range.style.setProperty('--pct', pct.toFixed(1) + '%');
    badge.textContent = unit === '%' ? `%${Math.round(v)}` : `${v}${unit}`;
  };
  syncFill(cur);
  range.oninput = (e) => {
    const v = Number(e.target.value);
    set(v);
    syncFill(v);
    saveGameSettings();
  };
  ctrl.append(range, badge);
  row.appendChild(ctrl);
  return row;
}
function toggleRow({ icon, label, sub = '', get, set }) {
  const row = document.createElement('div');
  row.className = 'setting-row setting-card';
  row.appendChild(iconSpan(icon));
  row.appendChild(labelSpan(label, sub));
  const btn = document.createElement('button');
  btn.type = 'button';
  const sync = () => {
    const on = !!get();
    btn.className = 'setting-switch' + (on ? ' on' : '');
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    btn.innerHTML = `<span class="sw-track"><span class="sw-thumb"></span></span><span class="sw-text">${on ? t('settings.on') : t('settings.off')}</span>`;
  };
  sync();
  btn.onclick = () => {
    set(!get());
    saveGameSettings();
    sync();
  };
  row.appendChild(btn);
  return row;
}
function segmentedRow({ icon, label, sub = '', options, get, set }) {
  const row = document.createElement('div');
  row.className = 'setting-row setting-card';
  row.appendChild(iconSpan(icon));
  row.appendChild(labelSpan(label, sub));
  const seg = document.createElement('div');
  seg.className = 'setting-seg';
  const renderBtns = () => {
    const cur = get();
    seg.innerHTML = '';
    for (const opt of options) {
      const val = typeof opt === 'object' ? opt.value : opt;
      const lbl = typeof opt === 'object' ? opt.label : String(opt);
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'setting-seg-btn' + (cur === val ? ' active' : '');
      b.textContent = lbl;
      b.onclick = () => {
        set(val);
        saveGameSettings();
        renderBtns();
      };
      seg.appendChild(b);
    }
  };
  renderBtns();
  row.appendChild(seg);
  return row;
}
function enumRow({ icon, label, sub = '', values, get, set }) {
  const row = document.createElement('div');
  row.className = 'setting-row setting-card';
  row.appendChild(iconSpan(icon));
  row.appendChild(labelSpan(label, sub));
  const value = document.createElement('button');
  value.type = 'button';
  value.className = 'setting-value';
  value.textContent = get();
  value.onclick = () => {
    const vals = values;
    let idx = vals.indexOf(get());
    if (idx < 0) idx = 0;
    const next = vals[(idx + 1) % vals.length];
    set(next);
    value.textContent = next;
    saveGameSettings();
  };
  row.appendChild(value);
  return row;
}
function fovRow() {
  const gs = window.gameSettings;
  const row = document.createElement('div');
  row.className = 'setting-row';
  const curFov = typeof gs.fov === 'number' ? gs.fov : 70;
  row.innerHTML = `
    <span class="setting-icon-row">👁️</span>
    <span class="setting-label">${t('settings.fov')}</span>
    <div class="setting-slider-wrap">
      <input type="range" class="setting-range" min="30" max="110" step="1" value="${curFov}" aria-label="FOV range">
      <input type="number" class="setting-num" min="30" max="110" step="1" value="${curFov}" aria-label="FOV">
    </div>
  `;
  const rangeInput = row.querySelector('.setting-range');
  const numInput = row.querySelector('.setting-num');
  const updateFov = (val) => {
    let n = Math.round(Number(val));
    if (isNaN(n)) n = 70;
    n = Math.max(30, Math.min(110, n));
    gs.fov = n;
    rangeInput.value = n;
    numInput.value = n;
    saveGameSettings();
  };
  rangeInput.oninput = (e) => updateFov(e.target.value);
  numInput.onchange = (e) => updateFov(e.target.value);
  return row;
}
// Grafik Hızı (Hızlı/Güzel) bir BİLEŞİM: gölge+bulut+partikül preset'i. Tek tıkla tam deneyim.
function applyGraphics(level) {
  const fancy = level === 'güzel';
  const gs = window.gameSettings;
  gs.shadows = fancy ? 'acik' : 'kapali';
  gs.clouds = fancy ? 'acik' : 'kapali';
  gs.particles = fancy ? 'tam' : 'azaltilmis';
  gs.graphics = level;
  saveGameSettings();
}
// Kategoriyi varsayılanlara döndürür (oyuncu adı/dil ve özel ayarlar hariç — bilinçli)
const CAT_DEFAULTS = {
  game: { fov: 70, guiScale: 'auto', renderDistance: 5, graphics: 'hizli', particles: 'tam' },
  controls: { invertMouse: false, mouseSensitivity: 100 },
  audio: { volume: 100, subtitles: true },
  performance: { renderScale: 100, shadows: 'acik', clouds: 'acik', chunkLoad: 'dengeli', fpsLimit: 0 },
};
function resetCurrentCategory() {
  const def = CAT_DEFAULTS[settingsTab];
  if (!def) return;
  const gs = window.gameSettings;
  for (const k of Object.keys(def)) {
    if (def[k] === undefined) delete gs[k]; else gs[k] = def[k];
  }
  // Oyun sekmesi resetlendi: grafik bileşimi ve görsel ayarları da uygula
  if (settingsTab === 'game') applyGraphics('hizli');
  else saveGameSettings();
  renderSettings();
}
const CONTROL_ROWS = [
  ['W A S D', 'help.key.move'], ['Space', 'help.key.jump'],
  ['Shift', 'help.key.sneak'], ['W ×2', 'help.key.sprint'],
  ['E', 'help.key.inventory'], ['T  veya  /', 'help.key.chat'],
  ['Q', 'help.key.drop'], ['1 – 0', 'help.key.select'],
  ['Sol Tık', 'help.key.break'], ['Sağ Tık', 'help.key.place'],
  ['Space ×2', 'help.key.fly'], ['Esc', 'help.key.close'],
  ['H', 'help.key.help'],
];
function controlReferenceRow() {
  const div = document.createElement('div');
  div.className = 'keys-grid';
  for (const [key, labelKey] of CONTROL_ROWS) {
    const row = document.createElement('div');
    row.className = 'krow';
    row.innerHTML = `<kbd>${key}</kbd><span>${t(labelKey)}</span>`;
    div.appendChild(row);
  }
  return div;
}

function renderSettings() {
  destroySkinViewer();
  const panel = document.getElementById('settingsPanel');
  if (!panel) { console.warn('[menu] #settingsPanel bulunamadı'); return; }
  const tabs = panel.querySelector('#settingsTabs');
  if (tabs) {
    tabs.innerHTML = '';
    for (const cat of SETTINGS_CATS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'settings-tab' + (cat.id === settingsTab ? ' active' : '');
      btn.innerHTML = `<span class="tab-ic">${cat.icon}</span><span>${cleanLabel(t(cat.key))}</span>`;
      btn.onclick = () => { settingsTab = cat.id; renderSettings(); };
      tabs.appendChild(btn);
    }
  }
  const cat = SETTINGS_CATS.find((c) => c.id === settingsTab) || SETTINGS_CATS[0];
  const ci = panel.querySelector('#settingsCatIcon'); if (ci) ci.textContent = cat.icon;
  const ct = panel.querySelector('#settingsCatTitle'); if (ct) ct.textContent = cleanLabel(t(cat.key));
  // Sıfırla butonu: sadece varsayılanı olan sekmelerde gösterilir (Oyuncu/Özel/Hakkında hariç)
  const resetBtn = panel.querySelector('#settingsResetCatBtn');
  if (resetBtn) {
    const hasDefaults = !!CAT_DEFAULTS[cat.id];
    resetBtn.classList.toggle('hidden', !hasDefaults);
    resetBtn.title = t('settings.resetCategory');
    resetBtn.setAttribute('aria-label', t('settings.resetCategory'));
  }
  const box = panel.querySelector('#settingsContent');
  if (!box) return;
  box.innerHTML = '';
  const gs = window.gameSettings;

  if (settingsTab === 'game') {
    const en = getLang() === 'en';
    box.appendChild(sectionLabel(cleanLabel(t('settings.catGame'))));
    box.appendChild(sliderRow({
      icon: '👁️', label: t('settings.fov'),
      sub: en ? 'Camera field of view angle (30° – 110°)' : 'Kamera görüş açısı genişliği (30° – 110°)',
      min: 30, max: 110, step: 1, unit: '°',
      get: () => typeof gs.fov === 'number' ? gs.fov : 70,
      set: (v) => { gs.fov = Math.round(v); },
    }));
    box.appendChild(segmentedRow({
      icon: '🔲', label: t('settings.guiScale'),
      sub: en ? 'Fixed MC 1.21.1 interface scale (does not shrink with the window)' : 'Sabit MC 1.21.1 arayüz ölçeği (pencere küçülse de küçülmez)',
      options: [
        { value: 'auto', label: t('settings.guiScaleAuto') },
        { value: '1', label: '1' }, { value: '2', label: '2' }, { value: '3', label: '3' }, { value: '4', label: '4' },
      ],
      get: () => gs.guiScale || 'auto',
      set: (v) => {
        gs.guiScale = v;
        try { localStorage.setItem('mc-gui-scale-manual', v === 'auto' ? '' : String(v)); } catch {}
        try { window.dispatchEvent(new CustomEvent('gamesettingschange', { detail: window.gameSettings })); } catch {}
      },
    }));
    box.appendChild(sliderRow({
      icon: '🔭', label: t('settings.renderDist'),
      sub: en ? 'How many chunks are rendered around you' : 'Çevrende aynı anda çizilen chunk yarıçapı',
      min: 4, max: 16, step: 2, unit: ' ch',
      get: () => gs.renderDistance || 6,
      set: (v) => { gs.renderDistance = Math.round(v); },
    }));
    box.appendChild(sliderRow({
      icon: '☀️', label: en ? 'Brightness / Gamma' : 'Parlaklık / Gamma',
      sub: en ? 'Adjust cave and night visibility' : 'Gece ve gölge içi aydınlık seviyesi',
      min: 0, max: 100, step: 5, unit: '%',
      get: () => typeof gs.brightness === 'number' ? gs.brightness : 55,
      set: (v) => { gs.brightness = Math.round(v); },
    }));
    box.appendChild(segmentedRow({
      icon: '🌗', label: en ? 'Lighting Quality' : 'Gölge & Işık Kalitesi',
      sub: en ? 'Soft face shading and shadow detail' : 'Blok yüzeyi gölgelendirme ve ışık kalitesi',
      options: [
        { value: 'dusuk', label: en ? 'Low' : 'Düşük' },
        { value: 'orta', label: en ? 'Medium' : 'Orta' },
        { value: 'yuksek', label: en ? 'High' : 'Yüksek' },
      ],
      get: () => gs.shadowQuality || 'orta',
      set: (v) => { gs.shadowQuality = v; },
    }));
    box.appendChild(segmentedRow({
      icon: '🖥️', label: t('settings.graphics'),
      sub: en ? 'Quick visual preset for shadows, clouds & particles' : 'Gölge, bulut ve partikül için hızlı kalite profili',
      options: [
        { value: 'hizli', label: t('settings.fast') },
        { value: 'güzel', label: t('settings.fancy') },
      ],
      get: () => gs.graphics === 'güzel' ? 'güzel' : 'hizli',
      set: (v) => { applyGraphics(v); },
    }));
    box.appendChild(segmentedRow({
      icon: '✨', label: t('settings.particles'),
      sub: en ? 'Block break, crit, heart and bone meal particles' : 'Blok kırma, kritik vuruş, kalp ve kemik tozu efektleri',
      options: [
        { value: 'tam', label: t('settings.particlesFull') },
        { value: 'azaltilmis', label: t('settings.particlesReduced') },
        { value: 'kapali', label: t('settings.particlesOff') },
      ],
      get: () => gs.particles || 'tam',
      set: (v) => { gs.particles = v; },
    }));
    box.appendChild(toggleRow({
      icon: '📊', label: en ? 'Show FPS Counter' : 'FPS Göstergesi',
      sub: en ? 'Display live frame rate in top-left corner' : 'Sol üstte anlık kare hızı ve gecikme (ms) gösterir',
      get: () => !!gs.showFps,
      set: (v) => { gs.showFps = !!v; },
    }));
  } else if (settingsTab === 'controls') {
    const en = getLang() === 'en';
    box.appendChild(sectionLabel(cleanLabel(t('settings.catControls'))));
    box.appendChild(sliderRow({
      icon: '⚡', label: t('settings.mouseSens'),
      sub: en ? 'Camera turn speed with mouse movement' : 'Fare hareketiyle kamera dönme hassasiyeti',
      min: 25, max: 200, step: 5, unit: '%',
      get: () => Math.round(gs.mouseSensitivity || 100),
      set: (v) => { gs.mouseSensitivity = Math.round(v); },
    }));
    box.appendChild(toggleRow({
      icon: '🖱️', label: t('settings.invertMouse'),
      sub: en ? 'Reverse vertical mouse look axis' : 'Dikey fare bakış yönünü ters çevirir',
      get: () => !!gs.invertMouse,
      set: (v) => { gs.invertMouse = !!v; },
    }));
    box.appendChild(sectionLabel(en ? 'Keybindings (Click to Rebind)' : 'Tuş Atamaları (Değiştirmek İçin Tıkla)'));
    for (const kb of KEYBIND_META) {
      const row = document.createElement('div');
      row.className = 'setting-row setting-card';
      row.appendChild(iconSpan(kb.icon));
      row.appendChild(labelSpan(en ? kb.en : kb.tr));
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'setting-value keybind-btn';
      btn.textContent = formatKeyCode(getBind(kb.id));
      btn.onclick = () => {
        btn.textContent = en ? 'Press a key...' : 'Tuşa bas...';
        btn.classList.add('listening');
        const onKey = (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          window.removeEventListener('keydown', onKey, true);
          if (ev.code !== 'Escape') setBind(kb.id, ev.code);
          renderSettings();
        };
        window.addEventListener('keydown', onKey, true);
      };
      row.appendChild(btn);
      box.appendChild(row);
    }
    const rstRow = document.createElement('div');
    rstRow.className = 'setting-row setting-card';
    rstRow.appendChild(iconSpan('↺'));
    rstRow.appendChild(labelSpan(en ? 'Reset All Keybindings' : 'Tüm Tuşları Varsayılana Sıfırla', en ? 'Restore default WASD & shortcut bindings' : 'Varsayılan WASD ve kısayol tuşlarına dön'));
    const rstBtn = document.createElement('button');
    rstBtn.type = 'button';
    rstBtn.className = 'setting-value';
    rstBtn.textContent = en ? 'Reset' : 'Sıfırla';
    rstBtn.onclick = () => { resetBinds(); renderSettings(); };
    rstRow.appendChild(rstBtn);
    box.appendChild(rstRow);
  } else if (settingsTab === 'audio') {
    const en = getLang() === 'en';
    box.appendChild(sectionLabel(cleanLabel(t('settings.catAudio'))));
    box.appendChild(sliderRow({
      icon: '🔊', label: t('settings.volume'),
      sub: en ? 'Master volume for all game sounds' : 'Blok, mob ve arayüz sesleri ana seviyesi',
      min: 0, max: 100, step: 5, unit: '%',
      get: () => typeof gs.volume === 'number' ? Math.round(gs.volume) : 100,
      set: (v) => { gs.volume = Math.round(v); },
    }));
    box.appendChild(toggleRow({
      icon: '💬', label: t('settings.subtitles'),
      sub: en ? 'Show accessibility text cues for game sounds' : 'Oyun içi ses olayları için alt yazı ipuçları gösterir',
      get: () => !!gs.subtitles,
      set: (v) => { gs.subtitles = !!v; },
    }));
  } else if (settingsTab === 'performance') {
    const en = getLang() === 'en';
    box.appendChild(sectionLabel(cleanLabel(t('settings.catPerformance'))));
    box.appendChild(sliderRow({
      icon: '🌫️', label: t('settings.renderScale'),
      sub: en ? 'Lower scale boosts FPS on integrated GPUs' : 'Düşük ölçek dahili ekran kartlarında FPS artırır',
      min: 50, max: 100, step: 5, unit: '%',
      get: () => typeof gs.renderScale === 'number' ? gs.renderScale : 100,
      set: (v) => { gs.renderScale = Math.round(v); },
    }));
    box.appendChild(toggleRow({
      icon: '🌑', label: t('settings.shadows'),
      sub: en ? 'Real-time directional sunlight shadows' : 'Gerçek zamanlı güneş gölgelendirmesi',
      get: () => gs.shadows !== 'kapali',
      set: (v) => { gs.shadows = v ? 'acik' : 'kapali'; },
    }));
    box.appendChild(toggleRow({
      icon: '☁️', label: t('settings.clouds'),
      sub: en ? 'Animated 3D clouds drifting in the sky' : 'Gökyüzünde süzülen 3D Minecraft bulutları',
      get: () => gs.clouds !== 'kapali',
      set: (v) => { gs.clouds = v ? 'acik' : 'kapali'; },
    }));
    box.appendChild(segmentedRow({
      icon: '🧱', label: t('settings.chunkLoad'),
      sub: en ? 'Chunk generation speed per frame' : 'Kare başına yeni chunk üretim hızı',
      options: [
        { value: 'sakin', label: t('settings.chunkSpeedCalm') },
        { value: 'dengeli', label: t('settings.chunkSpeedBalanced') },
        { value: 'hizli', label: t('settings.chunkSpeedFast') },
      ],
      get: () => gs.chunkLoad || 'dengeli',
      set: (v) => { gs.chunkLoad = v; },
    }));
    box.appendChild(segmentedRow({
      icon: '⏱️', label: t('settings.fpsLimit'),
      sub: en ? 'Cap maximum frames per second' : 'Maksimum kare hızı sınırı (pil/ısı tasarrufu)',
      options: [
        { value: 0, label: t('settings.fpsUnlimited') },
        { value: 144, label: '144' },
        { value: 60, label: '60' },
        { value: 30, label: '30' },
      ],
      get: () => (+gs.fpsLimit) || 0,
      set: (v) => { gs.fpsLimit = +v; },
    }));
  } else if (settingsTab === 'player') {
    box.appendChild(sectionLabel(cleanLabel(t('settings.catPlayer'))));
    const nameRow = document.createElement('div');
    nameRow.className = 'setting-row setting-card';
    nameRow.appendChild(iconSpan('👤'));
    nameRow.appendChild(labelSpan(t('settings.playerName'), t('settings.playerNameHint')));
    const nameInput = document.createElement('input');
    nameInput.className = 'mc-input';
    nameInput.id = 'playerNameInput';
    nameInput.maxLength = 16;
    nameInput.autocomplete = 'off';
    nameInput.spellcheck = false;
    nameInput.value = getPlayerName();
    nameInput.addEventListener('change', () => { setPlayerName(nameInput.value); nameInput.value = getPlayerName(); });
    nameRow.appendChild(nameInput);
    box.appendChild(nameRow);
    const langRow = document.createElement('div');
    langRow.className = 'setting-row setting-card';
    langRow.appendChild(iconSpan('🌐'));
    langRow.appendChild(labelSpan(t('settings.language'), getLang() === 'en' ? 'Interface & item names language' : 'Arayüz ve eşya isimleri dili'));
    const wrap = document.createElement('div');
    wrap.className = 'setting-slider-wrap';
    for (const [lang, label] of [['tr', 'Türkçe'], ['en', 'English']]) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'setting-value' + (getLang() === lang ? ' active' : '');
      b.textContent = label;
      b.onclick = () => { setLang(lang); applyI18n(); renderSettings(); };
      wrap.appendChild(b);
    }
    langRow.appendChild(wrap);
    box.appendChild(langRow);
    const hint = document.createElement('div');
    hint.className = 'setting-section-label';
    hint.textContent = t('settings.playerNameHint');
    box.appendChild(hint);

    // 3D Karakter & Skin Önizleme (Steve / Alex / Özel PNG)
    box.appendChild(sectionLabel(t('skin.section')));
    const skinCard = document.createElement('div');
    skinCard.className = 'skin-panel-card';

    const viewerBox = document.createElement('div');
    viewerBox.className = 'skin-viewer-box';
    skinCard.appendChild(viewerBox);

    const skinControls = document.createElement('div');
    skinControls.className = 'skin-controls';

    const st = getSkinState();
    const presetLabel = document.createElement('div');
    presetLabel.className = 'skin-sub-title';
    presetLabel.textContent = t('skin.presets');
    skinControls.appendChild(presetLabel);

    const presetBtns = document.createElement('div');
    presetBtns.className = 'skin-preset-row';
    for (const [id, label] of [['steve', '🧑 Steve'], ['alex', '👩 Alex']]) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'mc-btn' + (st.preset === id ? ' green' : '');
      b.textContent = label;
      b.onclick = () => {
        setSkinPreset(id);
        renderSettings();
      };
      presetBtns.appendChild(b);
    }
    skinControls.appendChild(presetBtns);

    const uploadLabel = document.createElement('div');
    uploadLabel.className = 'skin-sub-title';
    uploadLabel.textContent = t('skin.uploadLabel');
    skinControls.appendChild(uploadLabel);

    const fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.accept = 'image/png';
    fileInput.style.display = 'none';
    fileInput.onchange = () => {
      const f = fileInput.files?.[0];
      if (!f) return;
      if (f.size > 512 * 1024) { alert(t('skin.tooLarge')); return; }
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string' && setCustomSkinDataUrl(reader.result)) {
          renderSettings();
        }
      };
      reader.readAsDataURL(f);
    };

    const uploadRow = document.createElement('div');
    uploadRow.className = 'skin-preset-row';
    const uploadBtn = document.createElement('button');
    uploadBtn.type = 'button';
    uploadBtn.className = 'mc-btn' + (st.preset === 'custom' ? ' green' : '');
    uploadBtn.textContent = st.preset === 'custom' ? t('skin.loaded') : t('skin.upload');
    uploadBtn.onclick = () => fileInput.click();
    uploadRow.appendChild(uploadBtn);
    skinControls.appendChild(uploadRow);
    skinControls.appendChild(fileInput);

    // Skin & Pelerin Mağazası Butonu (v24.0)
    const storeRow = document.createElement('div');
    storeRow.className = 'skin-preset-row';
    storeRow.style.marginTop = '8px';
    const storeBtn = document.createElement('button');
    storeBtn.type = 'button';
    storeBtn.className = 'mc-btn green';
    const curCape = getCapeState().id;
    storeBtn.textContent = curCape ? t('skin.storeCape') : t('skin.store');
    storeBtn.onclick = () => openSkinStoreModal(() => renderSettings());
    storeRow.appendChild(storeBtn);
    skinControls.appendChild(storeRow);

    const skinTip = document.createElement('div');
    skinTip.className = 'skin-tip';
    skinTip.textContent = 'Karakteri döndürmek için sürükle. Seçtiğin skin hem elinde hem de Çok Oyunculu sunucularda diğer oyunculara görünür.';
    skinControls.appendChild(skinTip);

    skinCard.appendChild(skinControls);
    box.appendChild(skinCard);

    try {
      activeSkinViewer = new SkinViewer3D(viewerBox, 180, 235);
    } catch {}
  } else if (settingsTab === 'custom') {
    const controls = document.createElement('div');
    controls.className = 'settings-controls';
    const btnAdd = document.createElement('button');
    btnAdd.type = 'button';
    btnAdd.className = 'settings-btn-add';
    btnAdd.textContent = t('settings.addCustom');
    btnAdd.onclick = () => {
      const name = prompt(t('settings.customNamePrompt'));
      if (!name || !name.trim()) return;
      const key = name.trim().replace(/\s+/g, '_').toLowerCase();
      if (window.customSettings[key]) { alert(t('settings.customExists')); return; }
      const value = prompt(t('settings.customValuePrompt'));
      if (value === null) return;
      window.customSettings[key] = value.trim() || '1';
      saveCustomSettings();
      renderSettings();
    };
    const btnReset = document.createElement('button');
    btnReset.type = 'button';
    btnReset.className = 'settings-btn-add danger';
    btnReset.textContent = t('settings.reset');
    btnReset.onclick = () => {
      if (!confirm(t('settings.customDeleteAll'))) return;
      window.customSettings = {};
      saveCustomSettings();
      renderSettings();
    };
    controls.appendChild(btnAdd);
    controls.appendChild(btnReset);
    box.appendChild(controls);
    box.appendChild(sectionLabel(t('settings.customTitle')));
    const keys = Object.keys(window.customSettings);
    if (!keys.length) {
      const empty = document.createElement('div');
      empty.className = 'setting-row';
      empty.innerHTML = `<span class="setting-icon-row">🛠️</span><span class="setting-label">${t('inv.empty')}</span>`;
      box.appendChild(empty);
    } else {
      for (const key of keys) {
        const value = window.customSettings[key];
        const row = document.createElement('div');
        row.className = 'setting-row custom-setting-row';
        row.appendChild(iconSpan('🛠️'));
        row.appendChild(labelSpan(key.replace(/_/g, ' ').replace(/\b\w/g, (l) => l.toUpperCase())));
        const valueBtn = document.createElement('button');
        valueBtn.type = 'button';
        valueBtn.className = 'setting-value';
        valueBtn.textContent = value;
        valueBtn.onclick = () => {
          const pretty = key.replace(/_/g, ' ');
          const newValue = prompt(t('settings.customPrompt', pretty), value);
          if (newValue !== null) {
            window.customSettings[key] = newValue.trim() || value;
            saveCustomSettings();
            renderSettings();
          }
        };
        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'custom-del';
        delBtn.textContent = '🗑️';
        delBtn.onclick = () => {
          if (confirm(t('settings.customDelete', key.replace(/_/g, ' ')))) {
            delete window.customSettings[key];
            saveCustomSettings();
            renderSettings();
          }
        };
        row.appendChild(valueBtn);
        row.appendChild(delBtn);
        box.appendChild(row);
      }
    }
  } else if (settingsTab === 'about') {
    const wrap = document.createElement('div');
    wrap.className = 'settings-about';
    wrap.innerHTML = `
      <div class="about-mark" aria-hidden="true">⛏️</div>
      <div class="about-badge">MC 1.21.1 • v2.1</div>
      <p>${t('settings.aboutText')}</p>
    `;
    box.appendChild(wrap);
  }
  panel.classList.remove('hidden');
}

async function playWorld(id) {
  await setActive(id);
  const worlds = await dbWorlds.list();
  const w = worlds.find((x) => x.id === id);
  if (w) {
    w.lastPlayed = Date.now();
    try { await dbWorlds.put(w); } catch {}
  }
  if (typeof window.__enterWorld === 'function') window.__enterWorld(id);
  else location.reload();
}

async function renderList() {
  const box = $('worldList');
  if (!box) {
    console.warn('[menu] #worldList element bulunamadı');
    return;
  }
  const worlds = await dbWorlds.list();
  const act = activeId();
  try {
    const cur = worlds.find((w) => w.id === act);
    const ms = $('menuSeed');
    if (ms) ms.textContent = cur ? `${cur.name || t('game.title')} (Seed: ${cur.seed})` : '';
  } catch {}
  // Alt bilgi: toplam dünya sayısı
  const ft = $('menuFooterText');
  if (ft) ft.textContent = t('brand.footer') + ' • ' + t('menu.footerWorlds', worlds.length);
  box.innerHTML = '';
  if (!worlds.length) {
    box.innerHTML = '<div class="world-empty" data-i18n-html="menu.noWorlds"></div>';
    box.querySelector('.world-empty').textContent = t('menu.noWorlds');
    return;
  }
  for (const w of worlds) {
    const isAct = w.id === act;
    const row = document.createElement('div');
    row.className = 'world-row' + (isAct ? ' active' : '');
    
    // Tıklandığında seç, çift tıklandığında hemen oyna
    row.onclick = async () => {
      await setActive(w.id);
      renderList();
    };
    row.ondblclick = () => playWorld(w.id);

    const icon = document.createElement('div');
    icon.className = 'w-icon';
    icon.textContent = (w.gamemode || 'creative') === 'survival' ? '⚔️' : '⛏️';

    const info = document.createElement('div');
    info.className = 'w-info';

    const name = document.createElement('div');
    name.className = 'w-name';
    name.textContent = w.name || t('game.title');

    const meta = document.createElement('div');
    meta.className = 'w-meta';
    const gmTr = (w.gamemode || 'creative') === 'survival' ? t('msg.modeSurvival') : t('msg.modeCreative');
    const flatTag = w.type === 'flat' ? `<span class="gm-tag flat">${t('create.worldTypeFlat')}</span> ` : '';
    meta.innerHTML = `${flatTag}<span class="gm-tag ${w.gamemode || 'creative'}">${gmTr}</span> • Seed: <span class="seed-tag">${String(w.seed).slice(0, 16)}</span> • ${fmtDate(w.lastPlayed)}`;

    info.append(name, meta);

    const play = document.createElement('button');
    play.className = 'w-play';
    play.textContent = isAct ? t('menu.selected') : t('menu.play');
    play.onclick = (e) => {
      e.stopPropagation();
      playWorld(w.id);
    };

    row.append(icon, info, play);
    box.appendChild(row);
  }
}

async function init() {
  const sp = document.getElementById('splash');
  const pool = splashes();
  if (sp) sp.textContent = pool[Math.floor(Math.random() * pool.length)];
  showScreen('menuMain');

  // Ayarları yükle
  loadGameSettings();
  loadCustomSettings();

  // Ana menü butonları
  const btnSingle = $('btnSingle');
  if (btnSingle) btnSingle.onclick = () => { showScreen('menuSingle'); renderList(); };
  const btnSettings = $('btnSettings');
  if (btnSettings) btnSettings.onclick = () => { renderSettings(); };
  const btnHelpMenu = $('btnHelpMenu');
  if (btnHelpMenu) btnHelpMenu.onclick = () => showScreen('menuHelp');
  const btnBackMain = $('btnBackMain');
  if (btnBackMain) btnBackMain.onclick = () => showScreen('menuMain');
  const btnBackMain2 = $('btnBackMain2');
  if (btnBackMain2) btnBackMain2.onclick = () => showScreen('menuMain');
  const btnBackSettings = $('btnBackSettings');
  if (btnBackSettings) btnBackSettings.onclick = () => showScreen('menuMain');

  // Tek Oyunculu ekranı butonları
  const playBtn = $('playBtn');
  if (playBtn) {
    playBtn.onclick = () => {
      const act = activeId();
      if (act) playWorld(act);
    };
  }

  const btnOpenCreate = $('btnOpenCreate');
  if (btnOpenCreate) {
    btnOpenCreate.onclick = async () => {
      // Dünyaların adını kontrol edip sıralı isim ver (dil-duyarlı)
      const worlds = await dbWorlds.list();
      const base = t('create.defaultName').toLowerCase();
      const existingNames = new Set(worlds.map((w) => (w.name || '').trim().toLowerCase()));
      let num = 1;
      while (existingNames.has(`${base} ${num}`.toLowerCase()) || (num === 1 && existingNames.has(base))) {
        num++;
      }
      const wn = $('worldName');
      if (wn) wn.value = `${t('create.defaultName')} ${num}`;
      const ws = $('worldSeed');
      if (ws) ws.value = '';

      // Varsayılan Oyun Modu: Hayatta Kalma
      const worldMode = $('worldMode');
      const btnToggleMode = $('btnToggleMode');
      const modeDescription = $('modeDescription');
      if (worldMode) worldMode.value = 'survival';
      if (btnToggleMode) btnToggleMode.textContent = t('create.gameModeSurvival');
      if (modeDescription) {
        modeDescription.innerHTML = `
          <span class="mode-desc-title">${t('create.modeSurvivalTitle')}</span>
          <span class="mode-desc-text">${t('create.modeSurvivalDesc')}</span>
        `;
      }

      showScreen('menuCreateWorld');
    };
  }

  const btnDeleteSelected = $('btnDeleteSelected');
  if (btnDeleteSelected) {
    btnDeleteSelected.onclick = async () => {
      const act = activeId();
      const worlds = await dbWorlds.list();
      const cur = worlds.find((w) => w.id === act);
      if (!cur) return;
      if (!confirm(t('menu.deleteConfirm', cur.name))) return;
      const wasCurrent = typeof window.__currentWorld === 'function' && window.__currentWorld() === cur.id;
      try {
        await dbChunks.deleteWorld(cur.id);
        await dbWorlds.delete(cur.id);
        try { await dbPlayers.remove(cur.id); } catch {}
        const remain = await dbWorlds.list();
        if (remain.length) await setActive(remain[0].id);
        else await ensureDefault();
        if (wasCurrent && typeof window.__exitToMenu === 'function') await window.__exitToMenu(false);
        renderList();
      } catch (e) {
        alert(t('menu.deleteFailed', String(e)));
      }
    };
  }

  // Yeni Dünya Oluşturma Ekranı Sekmeleri
  const tabBtnGame = $('tabBtnGame');
  const tabBtnWorld = $('tabBtnWorld');
  const tabPaneGame = $('tabPaneGame');
  const tabPaneWorld = $('tabPaneWorld');

  if (tabBtnGame && tabBtnWorld) {
    tabBtnGame.onclick = () => {
      tabBtnGame.classList.add('active');
      tabBtnWorld.classList.remove('active');
      if (tabPaneGame) tabPaneGame.classList.remove('hidden');
      if (tabPaneWorld) tabPaneWorld.classList.add('hidden');
    };
    tabBtnWorld.onclick = () => {
      tabBtnWorld.classList.add('active');
      tabBtnGame.classList.remove('active');
      if (tabPaneWorld) tabPaneWorld.classList.remove('hidden');
      if (tabPaneGame) tabPaneGame.classList.add('hidden');
    };
  }

  // Oyun Modu Değiştirme Butonu (Minecraft Java Tarzı: Hayatta Kalma -> Zorlu/Hardcore -> Yaratıcı)
  const btnToggleMode = $('btnToggleMode');
  const worldMode = $('worldMode');
  const modeDescription = $('modeDescription');
  const renderModeUI = (mode) => {
    if (!btnToggleMode || !worldMode) return;
    worldMode.value = mode;
    if (mode === 'hardcore') {
      btnToggleMode.textContent = 'Oyun Modu: Hardcore (Zorlu)';
      btnToggleMode.style.color = '#ff8080';
      if (modeDescription) {
        modeDescription.innerHTML = `
          <span class="mode-desc-title" style="color:#ff6b6b">☠️ Hardcore Mod (Tek Can — Zor)</span>
          <span class="mode-desc-text">MC 1.21.1 Zor (Hard) hasar dengesi, tek yaşam! Ölürsen yeniden doğamazsın (yalnızca İzleyici Modu veya dünyayı silme).</span>
        `;
      }
    } else if (mode === 'creative') {
      btnToggleMode.textContent = t('create.gameModeCreative');
      btnToggleMode.style.color = '';
      if (modeDescription) {
        modeDescription.innerHTML = `
          <span class="mode-desc-title">${t('create.modeCreativeTitle')}</span>
          <span class="mode-desc-text">${t('create.modeCreativeDesc')}</span>
        `;
      }
    } else {
      btnToggleMode.textContent = t('create.gameModeSurvival');
      btnToggleMode.style.color = '';
      if (modeDescription) {
        modeDescription.innerHTML = `
          <span class="mode-desc-title">${t('create.modeSurvivalTitle')}</span>
          <span class="mode-desc-text">${t('create.modeSurvivalDesc')}</span>
        `;
      }
    }
  };
  if (btnToggleMode && worldMode) {
    btnToggleMode.onclick = () => {
      const cur = worldMode.value;
      const next = cur === 'survival' ? 'hardcore' : (cur === 'hardcore' ? 'creative' : 'survival');
      renderModeUI(next);
    };
  }

  // Rastgele Seed Butonu
  const randomSeedBtn = $('randomSeedBtn');
  if (randomSeedBtn) {
    randomSeedBtn.onclick = () => {
      const ws = $('worldSeed');
      if (ws) ws.value = randomSeed();
    };
  }

  // İptal Butonu
  const btnCancelCreate = $('btnCancelCreate');
  if (btnCancelCreate) {
    btnCancelCreate.onclick = () => {
      showScreen('menuSingle');
      renderList();
    };
  }

  // Dünya Tipi seçici (kartlar): Varsayılan / Düz
  try {
    const typeCards = [
      document.getElementById('typeDefaultBtn'),
      document.getElementById('typeFlatBtn'),
    ].filter(Boolean);
    const hiddenType = document.getElementById('worldType');
    const selectType = (v) => {
      for (const c of typeCards) {
        const active = c.dataset.type === v;
        c.classList.toggle('active', active);
        c.setAttribute('aria-checked', String(active));
      }
      if (hiddenType) hiddenType.value = v;
    };
    for (const c of typeCards) c.addEventListener('click', () => selectType(c.dataset.type || 'default'));
    selectType('default');
  } catch (e) { console.warn('[menu] dünya tipi seçici', e); }

  // Dünyayı Oluştur Butonu
  const createBtn = $('createBtn');
  if (createBtn) {
    createBtn.onclick = async () => {
      const wn = $('worldName');
      const ws = $('worldSeed');
      const wm = $('worldMode');
      const name = (wn ? wn.value.trim() : '') || t('create.defaultName');
      const seed = (ws ? ws.value.trim() : '') || randomSeed();
      const rawMode = wm ? wm.value : 'survival';
      const hardcore = rawMode === 'hardcore';
      const gamemode = rawMode === 'creative' ? 'creative' : 'survival';
      const type = (document.getElementById('worldType')?.value === 'flat') ? 'flat' : 'default';
      const id = 'w-' + Date.now().toString(36);
      await dbWorlds.put({
        id,
        name: name.slice(0, 32),
        seed: seed.slice(0, 64),
        gamemode,
        hardcore,
        hardcoreDead: false,
        type,
        createdAt: Date.now(),
        lastPlayed: Date.now(),
      });
      await setActive(id);
      showScreen('menuMain');
      if (typeof window.__enterWorld === 'function') window.__enterWorld(id);
      else location.reload();
    };
  }

  // Ayarlar panelini (oyun içi overlay) kapatma
  const settingsDoneBtn = $('settingsDoneBtn');
  if (settingsDoneBtn) {
    settingsDoneBtn.onclick = () => {
      const p = document.getElementById('settingsPanel');
      if (p) p.classList.add('hidden');
    };
  }

  // ============ ÇOK OYUNCULU (SUNUCULAR) ============
  const updateSbStatus = () => {
    const st = $('mpSbStatus');
    if (st) {
      const ok = hasSupabaseConfig();
      st.innerHTML = ok
        ? '<span class="mp-dot"></span>' + t('menuMp.online')
        : '<span class="mp-dot off"></span>' + t('menuMp.localP2p');
      st.classList.toggle('connected', ok);
    }
  };

  async function renderServerList() {
    const box = $('serverList');
    if (!box) return;
    updateSbStatus();
    box.innerHTML = '<div class="mp-empty">' + t('menuMp.searching') + '</div>';
    try {
      const list = await listServers();
      box.innerHTML = '';
      if (!list.length) {
        box.innerHTML = '<div class="mp-empty"><div class="mp-empty-title">' + t('menuMp.noneTitle') + '</div><div>' + t('menuMp.noneHint') + '</div></div>';
        return;
      }
      for (const srv of list) {
        const cur = Number(srv.current_players || 1);
        const max = Number(srv.max_players || 10);
        const full = cur >= max;
        const isCreative = srv.gamemode === 'creative';
        const row = document.createElement('div');
        row.className = 'mp-server-row';
        row.innerHTML = `
          <div class="mp-srv-icon"><img src="textures/grass_block_side.png" alt="" /></div>
          <div class="mp-srv-main">
            <div class="mp-srv-top">
              <span class="mp-srv-title">${escapeHtml(srv.server_name || t('menuMp.serverWord'))}</span>
              <span class="mp-mode-tag ${isCreative ? 'creative' : 'survival'}">${isCreative ? t('menuMp.creative') : t('menuMp.survival')}</span>
            </div>
            <div class="mp-srv-meta">
              <span>Host: <b>${escapeHtml(srv.host_name || t('menuMp.playerWord'))}</b></span>
              <span>Dünya: <b>${escapeHtml(srv.world_name || t('menuMp.worldWord'))}</b></span>
              <span>Seed: <code>${escapeHtml(String(srv.seed || ''))}</code></span>
            </div>
          </div>
          <div class="mp-srv-right">
            <div class="mp-signal-wrap" title="${t('menuMp.goodConn')}">
              <span class="mp-srv-players ${full ? 'full' : ''}">${cur}/${max}</span>
              <span class="mp-ping-bars"><i></i><i></i><i></i><i></i><i></i></span>
            </div>
            <button class="mc-btn green small" type="button" ${full ? 'disabled' : ''}>${full ? t('menuMp.full') : t('menuMp.join')}</button>
          </div>
        `;
        const doJoin = async () => {
          if (full) return;
          const wid = 'mp-' + srv.room_id;
          await dbWorlds.put({
            id: wid,
            name: (srv.world_name || srv.server_name || 'Sunucu Dünyası').slice(0, 32),
            seed: String(srv.seed || '12345').slice(0, 64),
            gamemode: isCreative ? 'creative' : 'survival',
            type: srv.world_type === 'flat' ? 'flat' : 'default',
            createdAt: Date.now(),
            lastPlayed: Date.now(),
          });
          await setActive(wid);
          showScreen('menuMain');
          if (typeof window.__enterWorld === 'function') {
            window.__enterWorld(wid, {
              mp: {
                roomId: srv.room_id,
                isHost: false,
                serverName: srv.server_name,
                maxPlayers: max,
              },
            });
          }
        };
        const joinBtn = row.querySelector('button');
        if (joinBtn) joinBtn.onclick = doJoin;
        row.ondblclick = doJoin;
        box.appendChild(row);
      }
    } catch (err) {
      box.innerHTML = `<div class="mp-empty err">${t('menuMp.listFail')}: ${escapeHtml(err.message || String(err))}</div>`;
    }
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  async function openCreateServerScreen() {
    showScreen('menuCreateServer');
    const sel = $('mpSrvWorld');
    const preview = $('mpSrvHostPreview');
    const nameIn = $('mpSrvName');
    const maxIn = $('mpSrvMax');
    const maxVal = $('mpSrvMaxVal');
    if (nameIn && !nameIn.value.trim()) nameIn.value = `${getPlayerName()} Sunucusu`;
    if (maxIn && maxVal) {
      maxVal.textContent = maxIn.value;
      maxIn.oninput = () => { maxVal.textContent = maxIn.value; };
    }
    if (sel) {
      sel.innerHTML = '';
      const worlds = (await dbWorlds.getAll()).filter((w) => !String(w.id).startsWith('mp-'));
      worlds.sort((a, b) => (b.lastPlayed || 0) - (a.lastPlayed || 0));
      if (!worlds.length) {
        const opt = document.createElement('option');
        opt.value = '';
        opt.textContent = t('menuMp.makeWorldFirst');
        sel.appendChild(opt);
      } else {
        for (const w of worlds) {
          const opt = document.createElement('option');
          opt.value = w.id;
          opt.textContent = `${w.name} (${w.gamemode === 'creative' ? t('menuMp.creative') : t('menuMp.survival')} • Seed: ${w.seed})`;
          sel.appendChild(opt);
        }
      }
      const updatePreview = () => {
        const chosen = worlds.find((w) => w.id === sel.value);
        if (preview) {
          preview.innerHTML = chosen
            ? `<div>Host: <b>${escapeHtml(getPlayerName())}</b></div><div>Dünya: <b>${escapeHtml(chosen.name)}</b></div><div>Seed: <code>${escapeHtml(chosen.seed)}</code></div>`
            : '<div>' + t('menuMp.worldNotSelected') + '</div>';
        }
      };
      sel.onchange = updatePreview;
      updatePreview();
    }
  }

  // ============ DÜNYA DIŞA AKTAR (EXPORT) & İÇE AKTAR (IMPORT) ============
  const u8ToBase64 = (u8) => {
    let bin = '';
    const step = 0x8000;
    for (let i = 0; i < u8.length; i += step) {
      bin += String.fromCharCode(...u8.subarray(i, i + step));
    }
    return btoa(bin);
  };
  const base64ToU8 = (b64) => {
    const bin = atob(b64);
    const u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    return u8;
  };

  const btnExportWorld = $('btnExportWorld');
  if (btnExportWorld) {
    btnExportWorld.onclick = async () => {
      const act = activeId();
      const world = await dbWorlds.get(act);
      if (!world) { alert('Önce indirmek için bir dünya seçin.'); return; }
      try {
        const player = await dbPlayers.get(world.id);
        const chunks = await dbChunks.listWorld(world.id);
        const payload = {
          format: 'threejs-minecraft-world',
          version: 1,
          exportedAt: Date.now(),
          world: {
            name: world.name,
            seed: world.seed,
            gamemode: world.gamemode || 'survival',
            hardcore: !!world.hardcore,
            hardcoreDead: !!world.hardcoreDead,
            type: world.type || 'default',
            createdAt: world.createdAt || Date.now(),
          },
          player: player ? { ...player, worldId: undefined } : null,
          chunks: chunks.map((c) => ({
            cx: c.cx | 0,
            cz: c.cz | 0,
            blocksB64: (() => { const u16 = c.blocks instanceof Uint16Array ? c.blocks : new Uint16Array(c.blocks); return u8ToBase64(new Uint8Array(u16.buffer, u16.byteOffset, u16.byteLength)); })(),
            enc: 'u16',
          })),
        };
        const blob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        const safeName = String(world.name || 'dunya').replace(/[^a-zA-Z0-9çğıöşüÇĞİÖŞÜ _-]/g, '').trim().replace(/\s+/g, '_') || 'dunya';
        a.href = url;
        a.download = `${safeName}.mcworld.json`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 3000);
      } catch (err) {
        alert('Dünya dışa aktarılamadı: ' + (err?.message || String(err)));
      }
    };
  }

  const btnImportWorld = $('btnImportWorld');
  const importWorldInput = $('importWorldInput');
  if (btnImportWorld && importWorldInput) {
    btnImportWorld.onclick = () => { importWorldInput.value = ''; importWorldInput.click(); };
    importWorldInput.onchange = async () => {
      const file = importWorldInput.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        const data = JSON.parse(text);
        if (!data || data.format !== 'threejs-minecraft-world' || data.version !== 1 || !data.world || typeof data.world !== 'object') {
          throw new Error('Geçersiz veya desteklenmeyen dünya dosyası biçimi.');
        }
        if (typeof data.world.name !== 'string' || typeof data.world.seed !== 'string') {
          throw new Error('Dünya meta verisi (ad/seed) eksik.');
        }
        const expectedLen = 16 * 384 * 16;
        const decodedChunks = [];
        if (Array.isArray(data.chunks)) {
          for (const ch of data.chunks) {
            if (typeof ch?.cx !== 'number' || typeof ch?.cz !== 'number' || typeof ch?.blocksB64 !== 'string') {
              throw new Error('Bozuk chunk kaydı tespit edildi.');
            }
            const u8 = base64ToU8(ch.blocksB64);
            let blocks;
            if (u8.length === expectedLen * 2) {
              blocks = new Uint16Array(u8.buffer, u8.byteOffset, expectedLen).slice(); // u16 biçimi
            } else if (u8.length === expectedLen) {
              blocks = new Uint16Array(u8); // eski u8 biçimi (değerler korunur)
            } else {
              throw new Error(`Chunk boyutu uyuşmuyor (${u8.length} != ${expectedLen}).`);
            }
            decodedChunks.push({ cx: ch.cx | 0, cz: ch.cz | 0, blocks });
          }
        }
        const newId = 'w-imp-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 5);
        await dbWorlds.put({
          id: newId,
          name: String(data.world.name).slice(0, 32),
          seed: String(data.world.seed).slice(0, 64),
          gamemode: data.world.gamemode === 'creative' ? 'creative' : 'survival',
          hardcore: !!data.world.hardcore,
          hardcoreDead: !!data.world.hardcoreDead,
          type: data.world.type === 'flat' ? 'flat' : 'default',
          createdAt: data.world.createdAt || Date.now(),
          lastPlayed: Date.now(),
        });
        if (data.player && typeof data.player === 'object') {
          await dbPlayers.put({ ...data.player, worldId: newId });
        }
        for (const ch of decodedChunks) {
          await dbChunks.put(newId, ch.cx, ch.cz, ch.blocks);
        }
        await setActive(newId);
        await renderList();
        alert(`"${data.world.name}" dünyası başarıyla içe aktarıldı (${decodedChunks.length} chunk).`);
      } catch (err) {
        alert('Dünya içe aktarılamadı: ' + (err?.message || String(err)));
      }
    };
  }

  window.__openMultiMenu = () => { showScreen('menuMulti'); renderServerList(); };

  const btnMulti = $('btnMulti');
  if (btnMulti) btnMulti.onclick = () => { showScreen('menuMulti'); renderServerList(); };
  const btnBackMulti = $('btnBackMulti');
  if (btnBackMulti) btnBackMulti.onclick = () => showScreen('menuMain');
  const btnRefreshServers = $('btnRefreshServers');
  if (btnRefreshServers) btnRefreshServers.onclick = () => renderServerList();
  const btnOpenCreateServer = $('btnOpenCreateServer');
  if (btnOpenCreateServer) btnOpenCreateServer.onclick = () => openCreateServerScreen();
  const btnCancelCreateServer = $('btnCancelCreateServer');
  if (btnCancelCreateServer) btnCancelCreateServer.onclick = () => { showScreen('menuMulti'); renderServerList(); };
  const btnStartServer = $('btnStartServer');
  if (btnStartServer) {
    btnStartServer.onclick = async () => {
      const wid = $('mpSrvWorld')?.value;
      if (!wid) { alert('Lütfen önce bir dünya seçin veya oluşturun.'); return; }
      const world = await dbWorlds.get(wid);
      if (!world) { alert('Seçilen dünya bulunamadı.'); return; }
      const serverName = ($('mpSrvName')?.value || '').trim() || `${getPlayerName()} Sunucusu`;
      const maxPlayers = Math.max(2, Math.min(10, parseInt($('mpSrvMax')?.value || '10', 10) || 10));
      const roomId = 'srv-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6);
      await setActive(world.id);
      showScreen('menuMain');
      if (typeof window.__enterWorld === 'function') {
        window.__enterWorld(world.id, {
          mp: {
            roomId,
            serverKey: 'w-' + world.id,
            isHost: true,
            serverName: serverName.slice(0, 32),
            maxPlayers,
            worldName: world.name,
            worldType: world.type || 'default',
            seed: world.seed,
            gamemode: world.gamemode,
          },
        });
      }
    };
  }

  try { await openDB(); } catch { return; }
  try { await ensureDefault(); } catch {}
  try { await renderList(); } catch {}
}

async function boot() {
  try { await openDB(); } catch { return; }
  await loadActive();
  await init();
}

boot();

// ---- Ayarlar paneli: kapatma + sıfırlama düğmeleri + dışa açık API (main.js çağırır) ----
try {
  document.getElementById('settingsDoneBtn')?.addEventListener('click', closeSettingsPanel);
  document.getElementById('settingsCloseBtn')?.addEventListener('click', closeSettingsPanel);
  document.getElementById('settingsResetCatBtn')?.addEventListener('click', () => {
    if (!window.confirm(t('settings.resetCategoryConfirm'))) return;
    resetCurrentCategory();
  });
} catch {}

window.openPauseSettings = function() {
  renderSettings();
  const t2 = document.getElementById('settingsTitle');
  if (t2) t2.innerHTML = t('settings.titleHtml');
};

window.closePauseSettings = closeSettingsPanel;