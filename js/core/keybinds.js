// Dinamik Tuş Atama (Keybindings) sistemi — localStorage kalıcı.
// Hem menu.js (Ayarlar -> Kontroller) hem main.js (oyun içi hareket/eylem) buradan okur.

const STORAGE_KEY = 'mc_keybinds_v1';

export const DEFAULT_KEYBINDS = {
  forward:   'KeyW',
  back:      'KeyS',
  left:      'KeyA',
  right:     'KeyD',
  jump:      'Space',
  sneak:     'ShiftLeft',
  sprint:    'ControlLeft',
  inventory: 'KeyE',
  chat:      'KeyT',
  drop:      'KeyQ',
};

export const KEYBIND_META = [
  { id: 'forward',   tr: 'İleri Yürü',        en: 'Walk Forward',     icon: '⬆️' },
  { id: 'back',      tr: 'Geri Yürü',         en: 'Walk Backward',    icon: '⬇️' },
  { id: 'left',      tr: 'Sola Git',          en: 'Strafe Left',      icon: '⬅️' },
  { id: 'right',     tr: 'Sağa Git',          en: 'Strafe Right',     icon: '➡️' },
  { id: 'jump',      tr: 'Zıpla / Yukarı Uç', en: 'Jump / Fly Up',    icon: '⏫' },
  { id: 'sneak',     tr: 'Eğil / Aşağı Uç',   en: 'Sneak / Fly Down', icon: '⏬' },
  { id: 'sprint',    tr: 'Koş (Sprint)',      en: 'Sprint',           icon: '🏃' },
  { id: 'inventory', tr: 'Envanter',          en: 'Inventory',        icon: '🎒' },
  { id: 'chat',      tr: 'Sohbet / Komut',    en: 'Chat / Command',   icon: '💬' },
  { id: 'drop',      tr: 'Eşya At',           en: 'Drop Item',        icon: '📤' },
];

export function formatKeyCode(code) {
  if (!code) return '—';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  const map = {
    Space: 'SPACE',
    ShiftLeft: 'L-SHIFT',
    ShiftRight: 'R-SHIFT',
    ControlLeft: 'L-CTRL',
    ControlRight: 'R-CTRL',
    AltLeft: 'L-ALT',
    AltRight: 'R-ALT',
    Tab: 'TAB',
    Enter: 'ENTER',
    Backquote: '`',
    Slash: '/',
  };
  return map[code] || code.toUpperCase();
}

function loadBinds() {
  const out = { ...DEFAULT_KEYBINDS };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      for (const k of Object.keys(DEFAULT_KEYBINDS)) {
        if (typeof parsed[k] === 'string' && parsed[k]) out[k] = parsed[k];
      }
    }
  } catch {}
  return out;
}

const current = loadBinds();
try { window.keybinds = current; } catch {}

export function getBind(action) {
  return current[action] || DEFAULT_KEYBINDS[action];
}

export function setBind(action, code) {
  if (!(action in DEFAULT_KEYBINDS) || !code) return;
  // Çakışma varsa eski eylemle takas et
  const prev = current[action];
  for (const k of Object.keys(current)) {
    if (k !== action && current[k] === code) {
      current[k] = prev;
    }
  }
  current[action] = code;
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(current)); } catch {}
}

export function resetBinds() {
  Object.assign(current, DEFAULT_KEYBINDS);
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(current)); } catch {}
}
