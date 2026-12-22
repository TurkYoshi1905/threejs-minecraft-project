import { getLang } from '../core/i18n.js';

// MC 1.21.1 Durum Efektleri (Status Effects) + HUD + Gece Görüşü (Night Vision).
// Faithful 1.21.1 textures/mob_effect/*.png ikonları kullanılır.

export const EFFECT_DEFS = {
  night_vision:    { tr: 'Gece Görüşü',           en: 'Night Vision',    icon: 'night_vision',    color: '#6b8cff' },
  invisibility:    { tr: 'Görünmezlik',           en: 'Invisibility',    icon: 'invisibility',    color: '#d9e0f2' },
  speed:           { tr: 'Hız',                   en: 'Speed',           icon: 'speed',           color: '#33ebff' },
  slowness:        { tr: 'Yavaşlık',              en: 'Slowness',        icon: 'slowness',        color: '#8bafe0' },
  jump_boost:      { tr: 'Zıplama Desteği',       en: 'Jump Boost',      icon: 'jump_boost',      color: '#fdff84' },
  strength:        { tr: 'Güç',                   en: 'Strength',        icon: 'strength',        color: '#ffc700' },
  weakness:        { tr: 'Zayıflık',              en: 'Weakness',        icon: 'weakness',        color: '#484d48' },
  regeneration:    { tr: 'Yenilenme',             en: 'Regeneration',    icon: 'regeneration',    color: '#cd5cab' },
  poison:          { tr: 'Zehir',                 en: 'Poison',          icon: 'poison',          color: '#4e9331' },
  absorption:      { tr: 'Emilim',                en: 'Absorption',      icon: 'absorption',      color: '#2552a5' },
  resistance:      { tr: 'Direnç',                en: 'Resistance',      icon: 'resistance',      color: '#9146f0' },
  fire_resistance: { tr: 'Ateş Direnci',          en: 'Fire Resistance', icon: 'fire_resistance', color: '#ff9900' },
  water_breathing: { tr: 'Su Altında Nefes',      en: 'Water Breathing', icon: 'water_breathing', color: '#98dac0' },
  haste:           { tr: 'Acele',                 en: 'Haste',           icon: 'haste',           color: '#d9c043' },
  mining_fatigue:  { tr: 'Madencilik Yorgunluğu', en: 'Mining Fatigue',  icon: 'mining_fatigue',  color: '#4a4217' },
  blindness:       { tr: 'Körlük',                en: 'Blindness',       icon: 'blindness',       color: '#1f1f23' },
  levitation:      { tr: 'Yükselme',              en: 'Levitation',      icon: 'levitation',      color: '#ceffff' },
};

const ALIASES = {
  night_vision: 'night_vision', nightvision: 'night_vision', nv: 'night_vision',
  gece_gorusu: 'night_vision', gecegorusu: 'night_vision', 'gece_görüşü': 'night_vision',
  invisibility: 'invisibility', invis: 'invisibility', gorunmezlik: 'invisibility', 'görünmezlik': 'invisibility',
  speed: 'speed', hiz: 'speed', 'hız': 'speed',
  slowness: 'slowness', yavaslik: 'slowness', 'yavaşlık': 'slowness',
  jump_boost: 'jump_boost', jump: 'jump_boost', ziplama: 'jump_boost', 'zıplama': 'jump_boost',
  strength: 'strength', guc: 'strength', 'güç': 'strength',
  weakness: 'weakness', zayiflik: 'weakness', 'zayıflık': 'weakness',
  regeneration: 'regeneration', regen: 'regeneration', yenilenme: 'regeneration',
  poison: 'poison', zehir: 'poison',
  absorption: 'absorption', emilim: 'absorption',
  resistance: 'resistance', direnc: 'resistance', 'direnç': 'resistance',
  fire_resistance: 'fire_resistance', fireres: 'fire_resistance', ates_direnci: 'fire_resistance', 'ateş_direnci': 'fire_resistance',
  water_breathing: 'water_breathing', su_altinda_nefes: 'water_breathing', nefes: 'water_breathing',
  haste: 'haste', acele: 'haste',
  mining_fatigue: 'mining_fatigue', fatigue: 'mining_fatigue', yorgunluk: 'mining_fatigue',
  blindness: 'blindness', korluk: 'blindness', 'körlük': 'blindness',
  levitation: 'levitation', yukselme: 'levitation', 'yükselme': 'levitation',
};

export function resolveEffectName(raw) {
  if (!raw) return null;
  const k = String(raw).toLowerCase().replace(/^minecraft:/, '').replace(/-/g, '_').trim();
  return ALIASES[k] || (EFFECT_DEFS[k] ? k : null);
}

function toRoman(n) {
  const map = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
  return map[n] || String(n);
}

function fmtDuration(sec) {
  if (!Number.isFinite(sec)) return '∞';
  const s = Math.max(0, Math.ceil(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

export class StatusEffectManager {
  constructor() {
    // id -> { id, level (1..10), remaining (sec | Infinity), regenAcc }
    this.active = new Map();
    this._hudEl = null;
    this._nvOverlay = null;
    this._hudAcc = 0;
    this._ensureDOM();
  }

  _ensureDOM() {
    if (typeof document === 'undefined') return;
    if (!document.getElementById('effectHudStyle')) {
      const st = document.createElement('style');
      st.id = 'effectHudStyle';
      st.textContent = `
        #effectHud {
          position: fixed; top: 12px; right: 12px; z-index: 45;
          display: flex; flex-direction: column; gap: 6px;
          pointer-events: none; user-select: none;
        }
        .eff-pill {
          display: flex; align-items: center; gap: 8px;
          background: rgba(16, 18, 26, 0.78);
          border: 2px solid rgba(255, 255, 255, 0.22);
          border-radius: 4px; padding: 5px 10px 5px 6px;
          color: #fff; font-family: monospace; font-size: 12px;
          text-shadow: 1px 1px 0 #000;
          box-shadow: 0 2px 8px rgba(0,0,0,0.45);
          min-width: 148px;
        }
        .eff-pill.expiring { animation: effPulse 0.6s infinite alternate; }
        @keyframes effPulse { from { opacity: 1; } to { opacity: 0.35; } }
        .eff-pill img { width: 22px; height: 22px; image-rendering: pixelated; flex-shrink: 0; }
        .eff-info { display: flex; flex-direction: column; line-height: 1.15; }
        .eff-name { font-weight: bold; font-size: 12px; }
        .eff-time { color: #cfd8e3; font-size: 11px; }
        #nightVisionOverlay {
          position: fixed; inset: 0; z-index: 5; pointer-events: none;
          background: radial-gradient(circle at 50% 50%, rgba(150, 185, 255, 0.08) 0%, rgba(85, 115, 210, 0.18) 100%);
          mix-blend-mode: screen;
          opacity: 0; transition: opacity 0.12s linear;
        }
      `;
      document.head.appendChild(st);
    }
    this._hudEl = document.getElementById('effectHud');
    if (!this._hudEl) {
      this._hudEl = document.createElement('div');
      this._hudEl.id = 'effectHud';
      document.body.appendChild(this._hudEl);
    }
    this._nvOverlay = document.getElementById('nightVisionOverlay');
    if (!this._nvOverlay) {
      this._nvOverlay = document.createElement('div');
      this._nvOverlay.id = 'nightVisionOverlay';
      document.body.appendChild(this._nvOverlay);
    }
  }

  give(rawName, durationSec = 60, level = 1) {
    const id = resolveEffectName(rawName);
    if (!id) return { ok: false, msg: `${getLang() === 'en' ? 'Unknown effect' : 'Bilinmeyen efekt'}: ${rawName}` };
    const lv = Math.max(1, Math.min(10, Math.floor(+level) || 1));
    const dur = durationSec === Infinity ? Infinity : Math.max(1, Math.min(86400, +durationSec || 60));
    this.active.set(id, { id, level: lv, remaining: dur, regenAcc: 0 });
    this.renderHUD();
    const def = EFFECT_DEFS[id];
    const name = getLang() === 'en' ? def.en : def.tr;
    return { ok: true, id, name, level: lv, duration: dur };
  }

  clear(rawName = null) {
    if (!rawName) {
      const n = this.active.size;
      this.active.clear();
      this.renderHUD();
      return { ok: true, clearedAll: true, count: n };
    }
    const id = resolveEffectName(rawName);
    if (!id) return { ok: false, msg: `${getLang() === 'en' ? 'Unknown effect' : 'Bilinmeyen efekt'}: ${rawName}` };
    const existed = this.active.delete(id);
    this.renderHUD();
    const def = EFFECT_DEFS[id];
    const name = getLang() === 'en' ? def.en : def.tr;
    return { ok: true, clearedAll: false, existed, name };
  }

  levelOf(id) {
    return this.active.get(id)?.level || 0;
  }

  has(id) {
    return this.active.has(id);
  }

  // Dünya kaydı için aktif durum efektlerini kalan süreleriyle dışa aktar
  serialize() {
    const out = [];
    for (const e of this.active.values()) {
      if (Number.isFinite(e.remaining) && e.remaining <= 0) continue;
      out.push({
        id: e.id,
        level: e.level,
        remaining: Number.isFinite(e.remaining) ? Math.round(e.remaining * 100) / 100 : -1,
      });
    }
    return out;
  }

  // Kayıtlı dünyadan aktif durum efektlerini tam kalan süreleriyle geri yükle
  deserialize(list) {
    this.active.clear();
    if (Array.isArray(list)) {
      for (const it of list) {
        if (!it || !EFFECT_DEFS[it.id]) continue;
        const rem = it.remaining === -1 ? Infinity : Number(it.remaining);
        if (Number.isFinite(rem) && rem <= 0) continue;
        this.active.set(it.id, {
          id: it.id,
          level: Math.max(1, Math.min(10, Math.floor(+it.level) || 1)),
          remaining: rem,
          regenAcc: 0,
        });
      }
    }
    this.renderHUD();
  }

  // MC 1.21.1 Gece Görüşü faktörü (0..1): son 10 saniyede yanıp söner
  nightVisionFactor() {
    const e = this.active.get('night_vision');
    if (!e) return 0;
    if (!Number.isFinite(e.remaining) || e.remaining > 10) return 1;
    // Son 10 sn MC tarzı yumuşak yanıp sönme uyarısı
    return 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(e.remaining * Math.PI * 3.0));
  }

  update(dt, hooks) {
    if (!dt || dt <= 0) return;
    let changed = false;
    for (const [id, e] of this.active) {
      if (Number.isFinite(e.remaining)) {
        e.remaining -= dt;
        if (e.remaining <= 0) {
          this.active.delete(id);
          changed = true;
          continue;
        }
      }
      // Yenilenme efekti: periyodik can yenileme
      if (id === 'regeneration' && hooks?.healPlayer) {
        e.regenAcc += dt;
        const interval = Math.max(0.4, 2.5 / e.level);
        if (e.regenAcc >= interval) {
          e.regenAcc = 0;
          hooks.healPlayer(1);
        }
      }
      // Zehir efekti: 1 HP'ye kadar periyodik hasar (öldürmez, MC 1.21.1)
      if (id === 'poison' && hooks?.poisonTick) {
        e.regenAcc += dt;
        const interval = Math.max(0.45, 1.25 / e.level);
        if (e.regenAcc >= interval) {
          e.regenAcc = 0;
          hooks.poisonTick(1);
        }
      }
    }

    // Gece görüşü & Körlük ekran filtresi
    const nv = this.nightVisionFactor();
    const blind = this.has('blindness');
    if (this._nvOverlay) {
      if (blind) {
        this._nvOverlay.style.background = 'radial-gradient(circle at 50% 50%, rgba(5,5,10,0.45) 10%, rgba(0,0,0,0.96) 65%)';
        this._nvOverlay.style.mixBlendMode = 'normal';
        this._nvOverlay.style.opacity = '1';
      } else {
        this._nvOverlay.style.background = 'radial-gradient(circle at 50% 50%, rgba(150, 185, 255, 0.08) 0%, rgba(85, 115, 210, 0.18) 100%)';
        this._nvOverlay.style.mixBlendMode = 'screen';
        this._nvOverlay.style.opacity = nv > 0 ? (0.85 * nv).toFixed(3) : '0';
      }
    }
    if (hooks?.canvas) {
      if (blind) {
        hooks.canvas.style.filter = 'brightness(0.42) contrast(1.15)';
      } else {
        hooks.canvas.style.filter = nv > 0
          ? `brightness(${(1 + 0.28 * nv).toFixed(3)}) contrast(${(1 + 0.05 * nv).toFixed(3)}) saturate(${(1 + 0.14 * nv).toFixed(3)})`
          : '';
      }
    }

    this._hudAcc += dt;
    if (changed || this._hudAcc >= 0.25) {
      this._hudAcc = 0;
      this.renderHUD();
    }
  }

  renderHUD() {
    if (!this._hudEl) return;
    if (this.active.size === 0) {
      this._hudEl.innerHTML = '';
      return;
    }
    const en = getLang() === 'en';
    let html = '';
    for (const e of this.active.values()) {
      const def = EFFECT_DEFS[e.id];
      const name = en ? def.en : def.tr;
      const exp = Number.isFinite(e.remaining) && e.remaining <= 10 ? ' expiring' : '';
      const lvStr = e.level > 1 ? ` ${toRoman(e.level)}` : ' I';
      html += `<div class="eff-pill${exp}" style="border-left:3px solid ${def.color}">` +
        `<img src="textures/mob_effect/${def.icon}.png" alt="${name}">` +
        `<div class="eff-info"><span class="eff-name">${name}${lvStr}</span>` +
        `<span class="eff-time">${fmtDuration(e.remaining)}</span></div></div>`;
    }
    this._hudEl.innerHTML = html;
  }
}
