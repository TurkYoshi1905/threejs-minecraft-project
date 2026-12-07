import { BLOCKS } from '../world/blocks.js';
import { ITEMS } from '../world/items.js';
import { t, getPlayerName } from '../core/i18n.js';
import { blockName, itemName } from '../core/names.js';

// Sohbet (T veya /) + komutlar. Minecraft fontu CSS'te.
// api: {
//   print(text, cls), isCreative(), setGamemode(m), give(id,count,kind),
//   setBlock(x,y,z,id), tp(x,y,z), setTime(v), getTime(), seed(),
//   clearInv(), kill(), pos(), releaseLock(), relock()
// }

const CMDS = ['help', 'gamemode', 'give', 'setblock', 'tp', 'time', 'seed', 'clear', 'kill', 'spawn'];

export function resolveBlock(query) {
  if (query == null) return 0;
  let q = String(query).toLowerCase().trim().replace(/^minecraft:/, '');
  if (/^\d+$/.test(q)) {
    const id = +q;
    return BLOCKS[id] ? id : 0;
  }
  // İngilizce takma adlar (Minecraft 1.21.1 uyumlu)
  const EN_BLOCKS = {
    'grass_block': 1, 'grass': 1, 'dirt': 2, 'stone': 3, 'cobblestone': 4,
    'oak_log': 5, 'log': 5, 'wood': 5, 'oak_leaves': 6, 'leaves': 6,
    'oak_planks': 7, 'planks': 7, 'sand': 8, 'glass': 9, 'bedrock': 10,
    'coal_ore': 11, 'iron_ore': 12, 'diamond_ore': 13, 'bricks': 14, 'brick': 14,
    'gravel': 15, 'deepslate': 17, 'snowy_grass': 18, 'snow_block': 19, 'snow': 19,
    'crafting_table': 20, 'workbench': 20, 'torch': 21, 'furnace': 22, 'gold_ore': 23,
    'oak_door': 25, 'door': 25, 'chest': 27,
    'white_wool': 28, 'orange_wool': 29, 'magenta_wool': 30, 'light_blue_wool': 31,
    'yellow_wool': 32, 'lime_wool': 33, 'pink_wool': 34, 'gray_wool': 35,
    'light_gray_wool': 36, 'cyan_wool': 37, 'purple_wool': 38, 'blue_wool': 39,
    'brown_wool': 40, 'green_wool': 41, 'red_wool': 42, 'black_wool': 43, 'wool': 28,
    'terracotta': 44, 'white_terracotta': 45, 'orange_terracotta': 46, 'magenta_terracotta': 47,
    'light_blue_terracotta': 48, 'yellow_terracotta': 49, 'lime_terracotta': 50, 'pink_terracotta': 51,
    'gray_terracotta': 52, 'light_gray_terracotta': 53, 'cyan_terracotta': 54, 'purple_terracotta': 55,
    'blue_terracotta': 56, 'brown_terracotta': 57, 'green_terracotta': 58, 'red_terracotta': 59,
    'black_terracotta': 60, 'white_concrete': 61, 'concrete': 61, 'stone_bricks': 62,
    'mossy_stone_bricks': 63,
    'tnt': 64, 'birch_log': 65, 'birch_planks': 66, 'birch_leaves': 67,
    'spruce_log': 68, 'spruce_planks': 69, 'spruce_leaves': 70,
    'coal_block': 71, 'iron_block': 72, 'gold_block': 73, 'diamond_block': 74,
    'lapis_ore': 75, 'lapis_block': 76, 'redstone_ore': 77, 'redstone_block': 78,
    'emerald_ore': 79, 'emerald_block': 80, 'copper_ore': 81, 'copper_block': 82,
    'raw_iron_block': 83, 'raw_gold_block': 84, 'raw_copper_block': 85,
  };
  if (EN_BLOCKS[q]) return EN_BLOCKS[q];

  for (const [id, b] of Object.entries(BLOCKS)) {
    const trLow = (b.ad || '').toLocaleLowerCase('tr');
    const enLow = (b.adEn || '').toLowerCase();
    if (trLow === q || enLow === q) return +id;
  }
  for (const [id, b] of Object.entries(BLOCKS)) {
    const trLow = (b.ad || '').toLocaleLowerCase('tr');
    const enLow = (b.adEn || '').toLowerCase();
    if (trLow.includes(q) || enLow.includes(q)) return +id;
  }
  const tex = q.replace(/\s+/g, '_');
  for (const [id, b] of Object.entries(BLOCKS)) {
    const names = [b.all, b.top, b.side, b.bottom, b.front].filter(Boolean);
    if (names.some((n) => n.toLowerCase() === tex || n.toLowerCase().includes(tex))) return +id;
  }
  return 0;
}

export function resolveItem(query) {
  if (query == null) return 0;
  let q = String(query).toLowerCase().trim().replace(/^minecraft:/, '');
  if (/^\d+$/.test(q)) {
    const id = +q;
    return ITEMS[id] ? id : 0;
  }
  // İngilizce takma adlar (Minecraft 1.21.1 uyumlu)
  const EN_ITEMS = {
    'stick': 100, 'coal': 101, 'iron_ingot': 102, 'iron': 102,
    'gold_ingot': 103, 'gold': 103, 'diamond': 104,
    'wooden_pickaxe': 110, 'wood_pickaxe': 110,
    'stone_pickaxe': 111,
    'iron_pickaxe': 112,
    'golden_pickaxe': 113, 'gold_pickaxe': 113,
    'diamond_pickaxe': 114, 'flint': 130, 'flint_and_steel': 131, 'gunpowder': 132,
    'lapis_lazuli': 133, 'lapis': 133, 'redstone': 134, 'emerald': 135,
    'copper_ingot': 136, 'copper': 136, 'raw_copper': 137,
    'wooden_shovel': 115, 'wood_shovel': 115,
    'stone_shovel': 116,
    'iron_shovel': 117,
    'golden_shovel': 118, 'gold_shovel': 118,
    'diamond_shovel': 119,
    'wooden_axe': 120, 'wood_axe': 120,
    'stone_axe': 121,
    'iron_axe': 122,
    'golden_axe': 123, 'gold_axe': 123,
    'diamond_axe': 124,
    'wooden_sword': 125, 'wood_sword': 125,
    'stone_sword': 126,
    'iron_sword': 127,
    'golden_sword': 128, 'gold_sword': 128,
    'diamond_sword': 129
  };
  if (EN_ITEMS[q]) return EN_ITEMS[q];

  for (const [id, b] of Object.entries(ITEMS)) {
    const trLow = (b.ad || '').toLocaleLowerCase('tr');
    const enLow = (b.adEn || '').toLowerCase();
    if (trLow === q || enLow === q) return +id;
  }
  for (const [id, b] of Object.entries(ITEMS)) {
    const trLow = (b.ad || '').toLocaleLowerCase('tr');
    const enLow = (b.adEn || '').toLowerCase();
    if (trLow.includes(q) || enLow.includes(q)) return +id;
  }
  const tex = q.replace(/\s+/g, '_');
  for (const [id, b] of Object.entries(ITEMS)) {
    if ((b.tex || '').toLowerCase() === tex || (b.tex || '').toLowerCase().includes(tex)) return +id;
  }
  return 0;
}

function num(v, fallback) {
  if (v === undefined) return fallback;
  if (typeof v === 'string' && v.startsWith('~')) {
    const d = v.length > 1 ? parseFloat(v.slice(1)) : 0;
    return { rel: isNaN(d) ? 0 : d };
  }
  const n = parseFloat(v);
  return isNaN(n) ? null : n;
}

export class ChatUI {
  constructor(api) {
    this.api = api;
    this.history = [];
    this.hi = -1;
    this.log = document.getElementById('chatLog');
    this.box = document.getElementById('chatBox');
    this.input = document.getElementById('chatInput');
    this.input.addEventListener('keydown', (e) => this.onKey(e));
    this.input.addEventListener('input', () => { this.hi = -1; });
  }
  get isOpen() { return !this.box.classList.contains('hidden'); }
  open(withSlash = false) {
    this.api.releaseLock?.();
    this.box.classList.remove('hidden');
    this.input.value = withSlash ? '/' : '';
    setTimeout(() => this.input.focus(), 0);
  }
  close(relock = false) {
    if (!this.isOpen) return;
    this.box.classList.add('hidden');
    this.input.blur();
    this.api.onClose?.(relock);
  }
  msg(text, cls = '') {
    const d = document.createElement('div');
    d.className = 'chat-msg ' + cls;
    d.textContent = text;
    this.log.appendChild(d);
    while (this.log.children.length > 50) this.log.firstChild.remove();
    setTimeout(() => d.classList.add('fade'), 12000);
  }
  onKey(e) {
    e.stopPropagation();
    if (e.code === 'Enter') {
      const v = this.input.value.trim();
      if (v) { this.history.unshift(v); if (this.history.length > 100) this.history.pop(); }
      this.close(true); // Enter = kullanıcı hareketi, kilidi geri almayı dene
      if (v) this.dispatch(v);
    } else if (e.code === 'Escape') {
      this.close(false);
    } else if (e.code === 'ArrowUp') {
      e.preventDefault();
      if (this.history.length) { this.hi = Math.min(this.hi + 1, this.history.length - 1); this.input.value = this.history[this.hi]; }
    } else if (e.code === 'ArrowDown') {
      e.preventDefault();
      if (this.hi > 0) { this.hi--; this.input.value = this.history[this.hi]; }
      else { this.hi = -1; this.input.value = ''; }
    } else if (e.code === 'Tab') {
      e.preventDefault();
      this.input.value = this.complete(this.input.value);
    }
  }
  complete(v) {
    if (!v.startsWith('/')) return v;
    const parts = v.slice(1).split(/\s+/);
    if (parts.length <= 1) {
      const hit = CMDS.find((c) => c.startsWith(parts[0] || ''));
      return hit ? '/' + hit + ' ' : v;
    }
    if (parts[0] === 'give' && parts.length === 2) {
      const qtr = parts[1].toLocaleLowerCase('tr');
      const qen = parts[1].toLowerCase();
      const matchName = (b) => (b.ad || '').toLocaleLowerCase('tr').startsWith(qtr) || (b.adEn || '').toLowerCase().startsWith(qen);
      const hitB = Object.entries(BLOCKS).find(([, b]) => matchName(b));
      if (hitB) return `/give ${blockName(+hitB[0])} `;
      const hitI = Object.entries(ITEMS).find(([, b]) => matchName(b));
      if (hitI) return `/give ${itemName(+hitI[0])} `;
    }
    return v;
  }
  dispatch(raw) {
    if (!raw.startsWith('/')) { this.msg(`<${getPlayerName()}> ${raw}`); return; }
    const parts = raw.slice(1).trim().split(/\s+/);
    const cmd = (parts.shift() || '').toLowerCase();
    try {
      const out = this.exec(cmd, parts, raw);
      if (out) this.msg(out.text, out.cls || '');
    } catch (err) {
      this.msg(t('chat.commandError', err.message), 'err');
    }
  }
  exec(cmd, a) {
    const A = this.api;
    switch (cmd) {
      case 'help': {
        const p = a[0] ? +a[0] : 1;
        if (p === 1) return { text: t('chat.commands'), cls: 'sys' };
        return { text: t('chat.commandsExamples'), cls: 'sys' };
      }
      case 'gamemode': {
        const m = (a[0] || '').toLowerCase();
        const mode = m.startsWith('c') || m === '1' ? 'creative' : m.startsWith('s') || m === '0' ? 'survival' : null;
        if (!mode) return { text: t('chat.usageGamemode'), cls: 'err' };
        A.setGamemode(mode);
        return { text: t('chat.gamemodeSet', mode), cls: 'ok' };
      }
      case 'give': {
        if (!a[0]) return { text: t('chat.usageGive'), cls: 'err' };
        let parts = [...a];
        const first = parts[0].toLowerCase();
        if (['@p', '@s', '@a', '@e', 'player', 'oyuncu', 'steve', 'alex'].includes(first)) {
          parts.shift();
        } else if (parts.length >= 2) {
          const r1 = resolveBlock(first) || resolveItem(first);
          if (!r1) {
            const r2 = resolveBlock(parts.slice(1).join(' ')) || resolveItem(parts.slice(1).join(' ')) || resolveBlock(parts[1]) || resolveItem(parts[1]);
            if (r2) parts.shift();
          }
        }
        if (!parts.length) return { text: t('chat.usageGive'), cls: 'err' };
        let count = 64;
        const last = parts[parts.length - 1];
        if (parts.length > 1 && /^-?\d+$/.test(last)) {
          count = Math.max(1, Math.min(64, +last));
          parts = parts.slice(0, -1);
        }
        const q = parts.join(' ');
        const bid = resolveBlock(q);
        if (bid) {
          if (bid === 16) return { text: t('chat.noWaterBlock'), cls: 'err' };
          if (bid === 86) return { text: t('chat.noFireBlock'), cls: 'err' };
          const ok = A.give(bid, count, 'block');
          return ok
            ? { text: t('chat.gave', count, blockName(bid)), cls: 'ok' }
            : { text: t('chat.inventoryFull2'), cls: 'err' };
        }
        const iid = resolveItem(q);
        if (iid) {
          const c = ITEMS[iid]?.tool ? 1 : count;
          const ok = A.give(iid, c, 'item');
          return ok
            ? { text: t('chat.gave', c, itemName(iid)), cls: 'ok' }
            : { text: t('chat.inventoryFull2'), cls: 'err' };
        }
        return { text: t('chat.unknownBlock', q), cls: 'err' };
      }
      case 'setblock': {
        if (a.length < 4) return { text: t('chat.usageSetblock'), cls: 'err' };
        const p = A.pos();
        const xyz = [a[0], a[1], a[2]].map((v, i) => {
          const r = num(v, 0);
          if (r && typeof r === 'object') return Math.floor([p.x, p.y, p.z][i] + r.rel);
          if (r === null) return null;
          return Math.floor(r);
        });
        if (xyz.some((v) => v === null)) return { text: t('chat.invalidCoords'), cls: 'err' };
        const id = resolveBlock(a.slice(3).join(' '));
        if (!id && a[3] !== '0') return { text: t('chat.unknownBlockSimple'), cls: 'err' };
        const r = A.setBlock(xyz[0], xyz[1], xyz[2], id);
        return r.ok ? { text: t('chat.blockPlaced', xyz.join(' ')), cls: 'ok' } : { text: r.msg, cls: 'err' };
      }
      case 'tp': {
        if (a.length < 3) return { text: t('chat.usageTp'), cls: 'err' };
        const p = A.pos();
        const xyz = [a[0], a[1], a[2]].map((v, i) => {
          const r = num(v, 0);
          if (r && typeof r === 'object') return [p.x, p.y, p.z][i] + r.rel;
          if (r === null) return null;
          return r;
        });
        if (xyz.some((v) => v === null)) return { text: t('chat.invalidCoords'), cls: 'err' };
        const r = A.tp(xyz[0], xyz[1], xyz[2]);
        return r.ok ? { text: t('chat.teleported', xyz.map((v) => v.toFixed(1)).join(' ')), cls: 'ok' } : { text: r.msg, cls: 'err' };
      }
      case 'time': {
        if (a[0] === 'set' && a[1] !== undefined) {
          const v = a[1].toLowerCase();
          const map = { day: 1000, noon: 6000, sunset: 12000, night: 18000, midnight: 18000, sunrise: 0 };
          const tv = map[v] !== undefined ? map[v] : (+v >= 0 && +v < 24000 ? +v : null); // i18n t() gölgeyi önlemek için yerel ad farklı
          if (tv === null) return { text: t('chat.usageTime'), cls: 'err' };
          A.setTime(tv);
          return { text: t('chat.timeSet', tv), cls: 'ok' };
        }
        return { text: t('chat.currentTime', A.getTime()), cls: 'sys' };
      }
      case 'seed': return { text: t('chat.seed', A.seed()), cls: 'sys' };
      case 'clear': A.clearInv(); return { text: t('chat.inventoryCleared'), cls: 'ok' };
      case 'kill': A.kill(); return { text: t('chat.killed'), cls: 'sys' };
      case 'spawn': { const r = A.tp(null, null, null, true); return r.ok ? { text: t('chat.teleportedSpawn'), cls: 'ok' } : { text: r.msg, cls: 'err' }; }
      case 'summon': {
        const raw = (a[0] || '').toLowerCase();
        const map = {
          zombie: 'zombie', zombi: 'zombie', skeleton: 'skeleton', iskelet: 'skeleton',
          creeper: 'creeper', spider: 'spider', orumcek: 'spider', 'örümcek': 'spider',
          sheep: 'sheep', koyun: 'sheep', cow: 'cow', inek: 'cow', pig: 'pig', domuz: 'pig',
          chicken: 'chicken', tavuk: 'chicken', wolf: 'wolf', kurt: 'wolf',
          rabbit: 'rabbit', tavsan: 'rabbit', 'tavşan': 'rabbit', fox: 'fox', tilki: 'fox',
        };
        const mtype = map[raw];
        if (!mtype) return { text: 'Kullanım: /summon <zombie|skeleton|creeper|spider|sheep|cow|pig|chicken|wolf|rabbit|fox>', cls: 'err' };
        const r = A.summon ? A.summon(mtype) : { ok: false, msg: 'Desteklenmiyor' };
        return r.ok ? { text: `Mob çağrıldı: ${mtype}`, cls: 'ok' } : { text: r.msg, cls: 'err' };
      }
      case 'effect': {
        const sub = (a[0] || '').toLowerCase();
        if (sub === 'give') {
          let parts = a.slice(1);
          if (parts[0] && ['@s', '@p', '@a', 'player', 'oyuncu'].includes(parts[0].toLowerCase())) parts.shift();
          const effName = parts[0];
          if (!effName) return { text: 'Kullanım: /effect give @s <efekt> [süre|infinite] [seviye]', cls: 'err' };
          let dur = 120;
          if (parts[1] !== undefined) {
            const rawD = parts[1].toLowerCase();
            dur = (rawD === 'infinite' || rawD === 'sonsuz' || rawD === 'inf') ? Infinity : Math.max(1, +rawD || 120);
          }
          const lv = parts[2] !== undefined ? Math.max(1, Math.min(10, +parts[2] || 1)) : 1;
          const r = A.effectGive ? A.effectGive(effName, dur, lv) : { ok: false, msg: 'Desteklenmiyor' };
          if (!r.ok) return { text: r.msg + ' (Örn: night_vision, speed, jump_boost, strength, regeneration, resistance, fire_resistance, water_breathing, haste)', cls: 'err' };
          const dStr = Number.isFinite(r.duration) ? `${r.duration} sn` : 'sonsuz';
          return { text: `Efekt verildi: ${r.name} (Seviye ${r.level}, ${dStr})`, cls: 'ok' };
        }
        if (sub === 'clear') {
          let parts = a.slice(1);
          if (parts[0] && ['@s', '@p', '@a', 'player', 'oyuncu'].includes(parts[0].toLowerCase())) parts.shift();
          const effName = parts[0] || null;
          const r = A.effectClear ? A.effectClear(effName) : { ok: false, msg: 'Desteklenmiyor' };
          if (!r.ok) return { text: r.msg, cls: 'err' };
          if (r.clearedAll) return { text: r.count ? `${r.count} efekt temizlendi.` : 'Aktif efekt yok.', cls: 'ok' };
          return { text: r.existed ? `Efekt kaldırıldı: ${r.name}` : `Aktif değil: ${r.name}`, cls: 'ok' };
        }
        return { text: 'Kullanım: /effect give @s <night_vision|speed|...> [süre|infinite] [seviye]  veya  /effect clear [@s] [efekt]', cls: 'err' };
      }
      default: return { text: t('chat.unknownCommand', cmd), cls: 'err' };
    }
  }
}
