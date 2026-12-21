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

const CMDS = ['ban', 'clear', 'deop', 'difficulty', 'effect', 'feed', 'fly', 'gamemode', 'give', 'heal', 'help', 'kick', 'kill', 'list', 'locate', 'mod', 'msg', 'mute', 'op', 'ping', 'say', 'seed', 'setblock', 'setworldspawn', 'spawn', 'summon', 'time', 'tp', 'unban', 'unmod', 'unmute', 'weather'];
const SUGGEST_MOBS = ['zombie', 'skeleton', 'creeper', 'spider', 'enderman', 'slime', 'drowned', 'sheep', 'cow', 'pig', 'chicken', 'wolf', 'rabbit', 'fox', 'horse', 'bee', 'villager', 'iron_golem', 'snow_golem'];
const SUGGEST_EFFECTS = ['invisibility', 'night_vision', 'speed', 'slowness', 'jump_boost', 'strength', 'weakness', 'regeneration', 'poison', 'absorption', 'resistance', 'fire_resistance', 'water_breathing', 'haste', 'mining_fatigue', 'blindness', 'levitation'];
const SUGGEST_TIMES = ['day', 'noon', 'sunset', 'night', 'midnight', 'sunrise'];
const SUGGEST_MODES = ['creative', 'survival'];
const SUGGEST_DURS = ['30', '60', '120', '300', 'infinite'];
const SUGGEST_LEVELS = ['1', '2', '3', '5', '10'];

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
    'birch_door': 256, 'spruce_door': 258, 'dark_oak_door': 260, 'netherite_block': 292,
    'white_bed': 262, 'orange_bed': 263, 'magenta_bed': 264, 'light_blue_bed': 265,
    'yellow_bed': 266, 'lime_bed': 267, 'pink_bed': 268, 'gray_bed': 269,
    'light_gray_bed': 270, 'cyan_bed': 271, 'purple_bed': 272, 'blue_bed': 273,
    'brown_bed': 274, 'green_bed': 275, 'black_bed': 276,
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
    'command_block': 168, 'komut_bloku': 168, 'komut_blogu': 168, 'komutbloğu': 168,
    'glowstone': 176, 'sea_lantern': 181, 'red_bed': 190, 'bed': 190, 'ladder': 197, 'merdiven': 197,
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
    'diamond_sword': 129, 'shears': 142, 'makas': 142,
    'leather_helmet': 312, 'leather_chestplate': 313, 'leather_leggings': 314, 'leather_boots': 315,
    'netherite_ingot': 317, 'netherite': 317,
    'netherite_helmet': 318, 'netherite_chestplate': 319, 'netherite_leggings': 320, 'netherite_boots': 321,
    'netherite_sword': 322, 'netherite_pickaxe': 323, 'netherite_axe': 324, 'netherite_shovel': 325, 'netherite_hoe': 326,
    'oak_sign': 327, 'sign': 327, 'tabela': 327, 'birch_sign': 328, 'spruce_sign': 329, 'dark_oak_sign': 330,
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
    this._suggList = [];
    this._suggIdx = 0;
    this._suggNavigated = false;
    this._suggEl = document.createElement('div');
    this._suggEl.id = 'chatSuggest';
    this._suggEl.style.cssText = 'position:absolute;left:0;right:0;bottom:100%;margin-bottom:4px;background:rgba(12,14,18,0.94);border:1px solid rgba(255,255,255,0.22);display:none;flex-direction:column;max-height:170px;overflow-y:auto;font-family:monospace;font-size:13px;z-index:90;';
    if (this.box) {
      this.box.style.position = 'fixed';
      this.box.appendChild(this._suggEl);
    }
    this.input.addEventListener('keydown', (e) => this.onKey(e));
    this.input.addEventListener('input', () => { this.hi = -1; this.updateSuggestions(); });
  }
  get isOpen() { return !this.box.classList.contains('hidden'); }
  open(withSlash = false) {
    this.api.releaseLock?.();
    this.box.classList.remove('hidden');
    this.input.value = withSlash ? '/' : '';
    this.updateSuggestions();
    setTimeout(() => this.input.focus(), 0);
  }
  close(relock = false) {
    if (!this.isOpen) return;
    this.box.classList.add('hidden');
    this._hideSuggestions();
    this.input.blur();
    this.api.onClose?.(relock);
  }
  _hideSuggestions() {
    this._suggList = [];
    this._suggIdx = 0;
    this._suggNavigated = false;
    if (this._suggEl) this._suggEl.style.display = 'none';
  }
  _allGiveNames() {
    const out = ['command_block'];
    for (const [, b] of Object.entries(BLOCKS)) {
      if (b.adEn) out.push(b.adEn.toLowerCase().replace(/\s+/g, '_'));
    }
    for (const [, it] of Object.entries(ITEMS)) {
      if (it.tex) out.push(it.tex.toLowerCase());
    }
    return [...new Set(out)];
  }
  getSuggestions(v) {
    if (!v || !v.startsWith('/')) return [];
    const body = v.slice(1);
    const endsSpace = /\s$/.test(body);
    const parts = body.trim() ? body.trim().split(/\s+/) : [];
    const cur = endsSpace ? '' : (parts[parts.length - 1] || '');
    const argIdx = endsSpace ? parts.length : Math.max(0, parts.length - 1);
    const q = cur.toLowerCase();

    let pool = [];
    if (argIdx === 0) {
      pool = CMDS.map((c) => '/' + c);
      const qCmd = '/' + q;
      return pool.filter((x) => x.startsWith(qCmd)).slice(0, 18);
    }
    const cmd = (parts[0] || '').toLowerCase();
    const mpNames = (typeof this.api.listPlayers === 'function' ? this.api.listPlayers() : []).map((p) => p.name).filter(Boolean);
    const SEL = ['@a', '@p', '@s'];
    if (cmd === 'gamemode' && argIdx === 1) pool = SUGGEST_MODES;
    else if (cmd === 'gamemode' && argIdx === 2) pool = [...SEL, ...mpNames];
    else if (cmd === 'give' && argIdx === 1) pool = [...SEL, ...mpNames, ...this._allGiveNames()];
    else if (['clear', 'kill', 'heal'].includes(cmd) && argIdx === 1) pool = [...SEL, ...mpNames];
    else if (['kick', 'ban', 'unban', 'op', 'deop', 'mod', 'unmod', 'mute', 'unmute', 'msg'].includes(cmd) && argIdx === 1) pool = [...SEL, ...mpNames];
    else if (cmd === 'difficulty' && argIdx === 1) pool = ['peaceful', 'easy', 'normal', 'hard'];
    else if (cmd === 'locate' && argIdx === 1) pool = ['spawn', 'biome', 'surface'];
    else if (cmd === 'time' && argIdx === 1) pool = ['set', 'add', 'query'];
    else if (cmd === 'time' && argIdx === 2 && parts[1] === 'set') pool = SUGGEST_TIMES;
    else if (cmd === 'time' && argIdx === 2 && parts[1] === 'add') pool = ['1000', '6000', '12000'];
    else if (cmd === 'summon' && argIdx === 1) pool = SUGGEST_MOBS;
    else if (cmd === 'kill' && argIdx === 1) pool = ['@s', '@e', ...SEL, ...mpNames];
    else if (cmd === 'fly' && argIdx === 1) pool = ['on', 'off'];
    else if (cmd === 'weather' && argIdx === 1) pool = ['clear', 'rain'];
    else if (cmd === 'effect') {
      const hasTarget = parts[2] && ['@s', '@p', '@a', 'player', 'oyuncu'].includes(parts[2].toLowerCase());
      if (argIdx === 1) pool = ['give', 'clear'];
      else if (argIdx === 2) pool = ['@s', ...SUGGEST_EFFECTS];
      else if (parts[1] === 'give') {
        if (hasTarget) {
          if (argIdx === 3) pool = SUGGEST_EFFECTS;
          else if (argIdx === 4) pool = SUGGEST_DURS;
          else if (argIdx === 5) pool = SUGGEST_LEVELS;
        } else {
          if (argIdx === 3) pool = SUGGEST_DURS;
          else if (argIdx === 4) pool = SUGGEST_LEVELS;
        }
      } else if (parts[1] === 'clear' && hasTarget && argIdx === 3) {
        pool = SUGGEST_EFFECTS;
      }
    }
    else if (cmd === 'give') {
      const hasTarget = parts[1] && ['@s', '@p', '@a', 'player', 'oyuncu'].includes(parts[1].toLowerCase());
      if (argIdx === 1) pool = ['@s', ...this._allGiveNames()];
      else if (argIdx === 2) pool = hasTarget ? this._allGiveNames() : ['1', '16', '32', '64'];
      else if (argIdx === 3 && hasTarget) pool = ['1', '16', '32', '64'];
    }
    else if (cmd === 'setblock') {
      if (argIdx >= 1 && argIdx <= 3) pool = ['~', '~1', '~-1'];
      else if (argIdx === 4) pool = this._allGiveNames();
    }
    else if (cmd === 'tp') {
      if (argIdx === 1) pool = [...mpNames, '~', '0', '80'];
      else if (argIdx === 2) pool = [...mpNames, '~', '80', '0'];
      else if (argIdx === 3) pool = ['~', '0'];
    }

    return pool.filter((x) => x.toLowerCase().startsWith(q)).slice(0, 18);
  }
  updateSuggestions() {
    const list = this.getSuggestions(this.input.value);
    this._suggList = list;
    this._suggIdx = 0;
    this._suggNavigated = false;
    if (!list.length) { this._hideSuggestions(); return; }
    this._suggEl.style.display = 'flex';
    this._renderSuggestions();
  }
  _renderSuggestions() {
    if (!this._suggEl) return;
    this._suggEl.innerHTML = '';
    let activeRow = null;
    this._suggList.forEach((item, idx) => {
      const row = document.createElement('div');
      row.textContent = item;
      row.style.cssText = 'padding:4px 8px;cursor:pointer;' +
        (idx === this._suggIdx ? 'background:rgba(255,255,85,0.22);color:#ffff55;font-weight:bold;' : 'color:#d8dde8;');
      row.onmousedown = (ev) => {
        ev.preventDefault();
        this._suggIdx = idx;
        this._applySuggestion();
      };
      this._suggEl.appendChild(row);
      if (idx === this._suggIdx) activeRow = row;
    });
    if (activeRow) {
      try { activeRow.scrollIntoView({ block: 'nearest' }); } catch {}
    }
  }
  _applySuggestion() {
    if (!this._suggList.length) return;
    const pick = this._suggList[this._suggIdx] || this._suggList[0];
    const v = this.input.value;
    const body = v.slice(1);
    const endsSpace = /\s$/.test(body);
    if (pick.startsWith('/')) {
      this.input.value = pick + ' ';
    } else if (endsSpace) {
      this.input.value = v + pick + ' ';
    } else {
      const parts = body.split(/\s+/);
      parts[parts.length - 1] = pick;
      this.input.value = '/' + parts.join(' ') + ' ';
    }
    this.updateSuggestions();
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
      if (this._suggList.length && this._suggNavigated) {
        e.preventDefault();
        this._applySuggestion();
        return;
      }
      const v = this.input.value.trim();
      if (v) { this.history.unshift(v); if (this.history.length > 100) this.history.pop(); }
      this.close(true);
      if (v) this.dispatch(v);
    } else if (e.code === 'Escape') {
      this.close(false);
    } else if (e.code === 'Tab') {
      e.preventDefault();
      if (this._suggList.length) this._applySuggestion();
    } else if (e.code === 'ArrowUp') {
      e.preventDefault();
      if (this._suggList.length) {
        this._suggIdx = (this._suggIdx - 1 + this._suggList.length) % this._suggList.length;
        this._suggNavigated = true;
        this._renderSuggestions();
      } else if (this.history.length) {
        this.hi = Math.min(this.hi + 1, this.history.length - 1);
        this.input.value = this.history[this.hi];
      }
    } else if (e.code === 'ArrowDown') {
      e.preventDefault();
      if (this._suggList.length) {
        this._suggIdx = (this._suggIdx + 1) % this._suggList.length;
        this._suggNavigated = true;
        this._renderSuggestions();
      } else if (this.hi > 0) {
        this.hi--;
        this.input.value = this.history[this.hi];
      } else {
        this.hi = -1;
        this.input.value = '';
      }
    }
  }
  runCommand(raw, origin = null) {
    const clean = String(raw || '').trim();
    if (!clean) return { text: 'Boş komut.', cls: 'err' };
    const line = clean.startsWith('/') ? clean : '/' + clean;
    const parts = line.slice(1).trim().split(/\s+/);
    const cmd = (parts.shift() || '').toLowerCase();
    try {
      const out = this.exec(cmd, parts, origin);
      return out || { text: 'Komut çalıştırıldı.', cls: 'ok' };
    } catch (err) {
      return { text: t('chat.commandError', err.message), cls: 'err' };
    }
  }
  dispatch(raw) {
    if (!raw.startsWith('/')) {
      const badge = (this.api.roleBadge && this.api.roleBadge(getPlayerName())) || '';
      this.msg(`${badge}<${getPlayerName()}> ${raw}`);
      try { this.api.onChatSend?.(raw); } catch {}
      return;
    }
    const out = this.runCommand(raw);
    if (out) this.msg(out.text, out.cls || '');
  }
  exec(cmd, a, origin = null) {
    const A = this.api;
    // Çok oyunculuda TÜM komutlar tek yetki kapısından geçer (host otoritesiyle aynı kural seti).
    const mp = window.__mp;
    if (mp && mp.active && !origin?.fromCmdBlock) {
      const raw = (a[0] || '').toString();
      const me = getPlayerName();
      let targets = [];
      if (/^@[apser]$/i.test(raw)) {
        const list = (typeof A.listPlayers === 'function' ? A.listPlayers() : []).map((p) => p.name).filter(Boolean);
        const sel = raw[1].toLowerCase();
        targets = sel === 'a' ? list : sel === 'p' ? list : sel === 's' ? [me] : [];
      } else if (raw && !/^[\d~.-]+$/.test(raw)) {
        targets = [raw];
      }
      if (!targets.length) targets = [''];
      for (const tg of targets) {
        const perm = mp.canExecuteCommand(me, cmd, tg);
        if (!perm.ok) return { text: perm.reason, cls: 'err' };
      }
    }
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
        const tgt = a[1];
        if (tgt && window.__mp?.active && tgt.toLowerCase() !== '@s' && tgt.toLowerCase() !== getPlayerName().toLowerCase()) {
          const perm = window.__mp.canExecuteCommand(getPlayerName(), 'gamemode', tgt === '@a' ? '' : tgt);
          if (!perm.ok) return { text: perm.reason, cls: 'err' };
          window.__mp.sendAdminCommand({ op: 'exec', cmd: 'gamemode', target: tgt, mode });
          return { text: `${tgt} oyun modu: ${mode}`, cls: 'ok' };
        }
        A.setGamemode(mode);
        return { text: t('chat.gamemodeSet', mode), cls: 'ok' };
      }
      case 'give': {
        if (!a[0]) return { text: t('chat.usageGive'), cls: 'err' };
        let parts = [...a];
        let remoteTarget = null;
        const firstRaw = parts[0];
        const first = firstRaw.toLowerCase();
        if (['@p', '@s', '@a', '@e', 'player', 'oyuncu', 'steve', 'alex'].includes(first)) {
          if (first === '@a' && window.__mp?.active) remoteTarget = '@a';
          parts.shift();
        } else if (parts.length >= 2) {
          const r1 = resolveBlock(first) || resolveItem(first);
          if (!r1) {
            const r2 = resolveBlock(parts.slice(1).join(' ')) || resolveItem(parts.slice(1).join(' ')) || resolveBlock(parts[1]) || resolveItem(parts[1]);
            if (r2) {
              if (window.__mp?.active && first !== getPlayerName().toLowerCase()) remoteTarget = firstRaw;
              parts.shift();
            }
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
          if (remoteTarget && window.__mp?.active) {
            const perm = window.__mp.canExecuteCommand(getPlayerName(), 'give', remoteTarget === '@a' ? '' : remoteTarget);
            if (!perm.ok) return { text: perm.reason, cls: 'err' };
            window.__mp.sendAdminCommand({ op: 'exec', cmd: 'give', target: remoteTarget, itemId: bid, count, kind: 'block' });
            return { text: `${remoteTarget} oyuncusuna ${count}× ${blockName(bid)} verildi.`, cls: 'ok' };
          }
          const ok = A.give(bid, count, 'block');
          return ok
            ? { text: t('chat.gave', count, blockName(bid)), cls: 'ok' }
            : { text: t('chat.inventoryFull2'), cls: 'err' };
        }
        const iid = resolveItem(q);
        if (iid) {
          const c = ITEMS[iid]?.tool ? 1 : count;
          if (remoteTarget && window.__mp?.active) {
            const perm = window.__mp.canExecuteCommand(getPlayerName(), 'give', remoteTarget === '@a' ? '' : remoteTarget);
            if (!perm.ok) return { text: perm.reason, cls: 'err' };
            window.__mp.sendAdminCommand({ op: 'exec', cmd: 'give', target: remoteTarget, itemId: iid, count: c, kind: 'item' });
            return { text: `${remoteTarget} oyuncusuna ${c}× ${itemName(iid)} verildi.`, cls: 'ok' };
          }
          const ok = A.give(iid, c, 'item');
          return ok
            ? { text: t('chat.gave', c, itemName(iid)), cls: 'ok' }
            : { text: t('chat.inventoryFull2'), cls: 'err' };
        }
        return { text: t('chat.unknownBlock', q), cls: 'err' };
      }
      case 'setblock': {
        if (a.length < 4) return { text: t('chat.usageSetblock'), cls: 'err' };
        const p = origin?.fromCmdBlock ? origin : A.pos();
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
        // Çok oyunculu oyuncular arası ışınlanma: /tp <hedefOyuncu>  veya  /tp <oyuncu1> <oyuncu2>
        if (a.length === 1 && A.tpPlayer) {
          const r = A.tpPlayer(null, a[0]);
          return r.ok ? { text: r.msg, cls: 'ok' } : { text: r.msg, cls: 'err' };
        }
        if (a.length === 2 && A.tpPlayer) {
          const r = A.tpPlayer(a[0], a[1]);
          return r.ok ? { text: r.msg, cls: 'ok' } : { text: r.msg, cls: 'err' };
        }
        if (a.length < 3) return { text: 'Kullanım: /tp <x> <y> <z> | /tp <oyuncu> | /tp <oyuncu1> <oyuncu2>', cls: 'err' };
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
      case 'list': {
        const players = A.listPlayers ? A.listPlayers() : [{ name: getPlayerName(), ping: 0 }];
        const names = players.map((p) => `${p.name}${p.isHost ? ' [Host]' : ''} (${p.ping ?? 0}ms)`).join(', ');
        return { text: `Çevrimiçi oyuncular (${players.length}): ${names}`, cls: 'sys' };
      }
      case 'say': {
        const text = a.join(' ').trim();
        if (!text) return { text: 'Kullanım: /say <mesaj>', cls: 'err' };
        try { A.onChatSend?.(text, { system: true }); } catch {}
        return { text: `[Sunucu] ${text}`, cls: 'sys' };
      }
      case 'msg': {
        const target = a[0];
        const text = a.slice(1).join(' ').trim();
        if (!target || !text) return { text: 'Kullanım: /msg <oyuncu> <mesaj>', cls: 'err' };
        const ok = A.sendPrivateMsg ? A.sendPrivateMsg(target, text) : false;
        return ok ? { text: `[ÖZEL] → ${target}: ${text}`, cls: 'ok' } : { text: 'Oyuncu bulunamadı (çok oyunculuda bağlı olmalı).', cls: 'err' };
      }
      case 'difficulty': {
        const d = (a[0] || '').toLowerCase();
        if (!['peaceful', 'easy', 'normal', 'hard'].includes(d)) {
          return { text: 'Kullanım: /difficulty <peaceful|easy|normal|hard>', cls: 'err' };
        }
        const r = A.setDifficulty ? A.setDifficulty(d) : { ok: true, msg: `Zorluk ayarlandı: ${d}` };
        return r.ok ? { text: r.msg, cls: 'ok' } : { text: r.msg, cls: 'err' };
      }
      case 'locate': {
        const what = (a[0] || 'spawn').toLowerCase();
        const r = A.locate ? A.locate(what) : { ok: false, msg: 'Konum bulunamadı.' };
        return r.ok ? { text: r.msg, cls: 'ok' } : { text: r.msg, cls: 'err' };
      }
      case 'time': {
        if (a[0] === 'set' && a[1] !== undefined) {
          const v = a[1].toLowerCase();
          const map = { day: 1000, noon: 6000, sunset: 12000, night: 18000, midnight: 18000, sunrise: 0 };
          const tv = map[v] !== undefined ? map[v] : (+v >= 0 && +v < 24000 ? +v : null);
          if (tv === null) return { text: t('chat.usageTime'), cls: 'err' };
          A.setTime(tv);
          return { text: t('chat.timeSet', tv), cls: 'ok' };
        }
        if (a[0] === 'add' && a[1] !== undefined) {
          const dv = parseInt(a[1], 10);
          if (isNaN(dv)) return { text: 'Kullanım: /time add <tik>', cls: 'err' };
          const nt = ((A.getTime() + dv) % 24000 + 24000) % 24000;
          A.setTime(nt);
          return { text: t('chat.timeSet', nt), cls: 'ok' };
        }
        return { text: t('chat.currentTime', A.getTime()), cls: 'sys' };
      }
      case 'seed': return { text: t('chat.seed', A.seed()), cls: 'sys' };
      case 'ping': {
        if (window.__mp?.active) {
          const list = window.__mp.getPlayerList();
          const me = list.find((p) => p.self);
          if (me?.isHost) {
            return { text: me.avgClientPing > 0 ? `Ping (Kurucu): ${me.avgClientPing} ms (bağlı istemcilerin ortalaması)` : 'Ping (Kurucu): bağlı istemci yok', cls: 'ok' };
          }
          return { text: `Ping: ${me?.ping || 0} ms`, cls: 'ok' };
        }
        return { text: 'Ping: 0 ms (Tek Oyunculu)', cls: 'sys' };
      }
      case 'op':
      case 'deop':
      case 'mod':
      case 'unmod':
      case 'kick':
      case 'ban':
      case 'unban':
      case 'mute':
      case 'unmute': {
        if (!window.__mp?.active) return { text: 'Bu komut yalnızca Çok Oyunculu sunucularda çalışır.', cls: 'err' };
        const tgt = a[0];
        if (!tgt) return { text: `Kullanım: /${cmd} <oyuncu> [sebep]`, cls: 'err' };
        if (tgt.toLowerCase() === getPlayerName().toLowerCase()) {
          if (cmd === 'kick') return { text: 'Kendini sunucudan atamazsın!', cls: 'err' };
          if (cmd === 'ban') return { text: 'Kendini yasaklayamazsın!', cls: 'err' };
        }
        const reason = a.slice(1).join(' ').trim();
        const perm = window.__mp.canExecuteCommand(getPlayerName(), cmd, tgt);
        if (!perm.ok) return { text: perm.reason, cls: 'err' };
        if (cmd === 'op') window.__mp.sendAdminCommand({ op: 'set_role', cmd, target: tgt, role: 'op' });
        else if (cmd === 'deop' || cmd === 'unmod') window.__mp.sendAdminCommand({ op: 'set_role', cmd, target: tgt, role: 'member' });
        else if (cmd === 'mod') window.__mp.sendAdminCommand({ op: 'set_role', cmd, target: tgt, role: 'mod' });
        else if (cmd === 'kick') window.__mp.sendAdminCommand({ op: 'kick_req', cmd, target: tgt, reason });
        else if (cmd === 'ban') window.__mp.sendAdminCommand({ op: 'ban', cmd, target: tgt, reason });
        else if (cmd === 'unban') window.__mp.sendAdminCommand({ op: 'unban', cmd, target: tgt });
        else if (cmd === 'mute') window.__mp.sendAdminCommand({ op: 'mute', cmd, target: tgt });
        else if (cmd === 'unmute') window.__mp.sendAdminCommand({ op: 'unmute', cmd, target: tgt });
        return { text: `Komut işlendi: /${cmd} ${tgt}`, cls: 'ok' };
      }
      case 'clear': {
        const tgt = a[0];
        if (tgt && window.__mp?.active && tgt.toLowerCase() !== '@s' && tgt.toLowerCase() !== getPlayerName().toLowerCase()) {
          const perm = window.__mp.canExecuteCommand(getPlayerName(), 'clear', tgt === '@a' ? '' : tgt);
          if (!perm.ok) return { text: perm.reason, cls: 'err' };
          window.__mp.sendAdminCommand({ op: 'exec', cmd: 'clear', target: tgt });
          return { text: `${tgt} envanteri temizlendi.`, cls: 'ok' };
        }
        A.clearInv();
        return { text: t('chat.inventoryCleared'), cls: 'ok' };
      }
      case 'kill': {
        if ((a[0] || '').toLowerCase() === '@e') {
          const n = A.killEntities ? A.killEntities() : 0;
          return { text: `${n} varlık temizlendi.`, cls: 'ok' };
        }
        const tgt = a[0];
        if (tgt && window.__mp?.active && tgt.toLowerCase() !== '@s' && tgt.toLowerCase() !== getPlayerName().toLowerCase()) {
          const perm = window.__mp.canExecuteCommand(getPlayerName(), 'kill', tgt === '@a' ? '' : tgt);
          if (!perm.ok) return { text: perm.reason, cls: 'err' };
          window.__mp.sendAdminCommand({ op: 'exec', cmd: 'kill', target: tgt });
          return { text: `${tgt} öldürüldü.`, cls: 'sys' };
        }
        A.kill();
        return { text: t('chat.killed'), cls: 'sys' };
      }
      case 'heal': {
        const tgt = a[0];
        if (tgt && window.__mp?.active && tgt.toLowerCase() !== '@s' && tgt.toLowerCase() !== getPlayerName().toLowerCase()) {
          const perm = window.__mp.canExecuteCommand(getPlayerName(), 'heal', tgt === '@a' ? '' : tgt);
          if (!perm.ok) return { text: perm.reason, cls: 'err' };
          window.__mp.sendAdminCommand({ op: 'exec', cmd: 'heal', target: tgt });
          return { text: `${tgt} iyileştirildi.`, cls: 'ok' };
        }
        if (A.heal) A.heal();
        return { text: 'Can ve açlık tamamen yenilendi.', cls: 'ok' };
      }
      case 'feed': {
        if (A.feed) A.feed();
        return { text: 'Açlık tamamen dolduruldu.', cls: 'ok' };
      }
      case 'fly': {
        const mode = (a[0] || '').toLowerCase();
        const state = A.setFly ? A.setFly(mode === 'on' ? true : mode === 'off' ? false : null) : false;
        return { text: state ? 'Uçma modu açıldı.' : 'Uçma modu kapatıldı.', cls: 'ok' };
      }
      case 'setworldspawn': {
        const sp = A.setWorldSpawn ? A.setWorldSpawn(origin) : null;
        return sp ? { text: `Dünya doğma noktası ayarlandı: ${Math.floor(sp.x)}, ${Math.floor(sp.y)}, ${Math.floor(sp.z)}`, cls: 'ok' } : { text: 'Ayarlanamadı.', cls: 'err' };
      }
      case 'weather': {
        const w = (a[0] || 'clear').toLowerCase();
        if (w !== 'clear' && w !== 'rain') return { text: 'Kullanım: /weather <clear|rain>', cls: 'err' };
        if (A.setWeather) A.setWeather(w);
        return { text: w === 'rain' ? 'Hava durumu: Yağmurlu' : 'Hava durumu: Açık', cls: 'ok' };
      }
      case 'spawn': { const r = A.tp(null, null, null, true); return r.ok ? { text: t('chat.teleportedSpawn'), cls: 'ok' } : { text: r.msg, cls: 'err' }; }
      case 'summon': {
        const raw = (a[0] || '').toLowerCase();
        const map = {
          zombie: 'zombie', zombi: 'zombie', skeleton: 'skeleton', iskelet: 'skeleton',
          creeper: 'creeper', spider: 'spider', orumcek: 'spider', 'örümcek': 'spider',
          sheep: 'sheep', koyun: 'sheep', cow: 'cow', inek: 'cow', pig: 'pig', domuz: 'pig',
          chicken: 'chicken', tavuk: 'chicken', wolf: 'wolf', kurt: 'wolf',
          rabbit: 'rabbit', tavsan: 'rabbit', 'tavşan': 'rabbit', fox: 'fox', tilki: 'fox',
          iron_golem: 'iron_golem', demir_golem: 'iron_golem', snow_golem: 'snow_golem', kar_golemi: 'snow_golem',
          horse: 'horse', at: 'horse', bee: 'bee', ari: 'bee', 'arı': 'bee',
          villager: 'villager', koylu: 'villager', 'köylü': 'villager',
          enderman: 'enderman', slime: 'slime', drowned: 'drowned', bogulmus: 'drowned', 'boğulmuş': 'drowned',
        };
        const mtype = map[raw];
        if (!mtype) return { text: 'Kullanım: /summon <zombie|skeleton|creeper|spider|sheep|cow|pig|chicken|wolf|rabbit|fox>', cls: 'err' };
        const r = A.summon ? A.summon(mtype, origin) : { ok: false, msg: 'Desteklenmiyor' };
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
