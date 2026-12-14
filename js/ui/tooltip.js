import { BLOCKS, defaultKindOf } from '../world/blocks.js';
import { ITEMS } from '../world/items.js';
import { nameOf } from '../core/names.js';
import { getLang } from '../core/i18n.js';

// MC 1.21.1 Kaliteli Özel Envanter Tooltip'i (#mcTooltip).
// Envanter, Yaratıcı Envanter, Sandık, Fıçı, Çalışma Masası, Fırın ve Hotbar slotlarında
// fare imlecini akıcı takip eder, kenarlardan taşmaz ve eşya adını + kısa istatistiğini gösterir.

let tipEl = null;
let curSlotEl = null;

function ensureTooltipEl() {
  if (tipEl) return tipEl;
  tipEl = document.getElementById('mcTooltip');
  if (!tipEl) {
    tipEl = document.createElement('div');
    tipEl.id = 'mcTooltip';
    tipEl.className = 'mc-tooltip hidden';
    document.body.appendChild(tipEl);
  }
  return tipEl;
}

function buildMetaLines(id, kind, dur) {
  const en = getLang() === 'en';
  const lines = [];
  if (kind === 'item') {
    const it = ITEMS[id];
    if (!it) return lines;
    if (it.tool === 'sword') {
      const dmg = [0, 4, 5, 6, 7][it.tier] || 4;
      lines.push({ text: en ? `+${dmg} Attack Damage` : `+${dmg} Saldırı Hasarı`, cls: 'tip-stat' });
    } else if (it.tool === 'axe') {
      const dmg = [0, 3, 4, 5, 6][it.tier] || 3;
      lines.push({ text: en ? `+${dmg} Attack Damage` : `+${dmg} Saldırı Hasarı`, cls: 'tip-stat' });
    } else if (it.tool === 'pickaxe' || it.tool === 'shovel') {
      lines.push({ text: en ? `Mining Speed: ${it.speed}x` : `Kazma Hızı: ${it.speed}x`, cls: 'tip-stat' });
    } else if (it.armorPts) {
      lines.push({ text: en ? `+${it.armorPts} Armor` : `+${it.armorPts} Zırh`, cls: 'tip-armor' });
    } else if (it.food) {
      lines.push({ text: en ? `+${it.food.hunger} Hunger` : `+${it.food.hunger} Açlık`, cls: 'tip-food' });
    } else if (it.spawnMob) {
      lines.push({ text: en ? 'Right-click to spawn' : 'Sağ tıkla çağır', cls: 'tip-sub' });
    } else if (id === 300) {
      lines.push({ text: en ? 'Right-click to teleport' : 'Sağ tıkla ışınlan', cls: 'tip-sub' });
    } else if (id === 302) {
      lines.push({ text: en ? 'Hold right-click to throw' : 'Sağ tık basılı tut: fırlat', cls: 'tip-sub' });
    }
    if (it.maxDur) {
      const cur = (dur !== null && dur !== undefined && dur !== '') ? Number(dur) : it.maxDur;
      lines.push({ text: en ? `Durability: ${cur} / ${it.maxDur}` : `Dayanıklılık: ${cur} / ${it.maxDur}`, cls: 'tip-dur' });
    }
  } else {
    const b = BLOCKS[id];
    if (!b) return lines;
    if (b.isik) lines.push({ text: en ? `Light Level: ${b.isik}` : `Işık Seviyesi: ${b.isik}`, cls: 'tip-food' });
    else if (b.fence || b.gate) lines.push({ text: en ? 'Fence / Gate' : 'Çit / Kapı', cls: 'tip-sub' });
    else if (b.carpet) lines.push({ text: en ? 'Carpet' : 'Halı', cls: 'tip-sub' });
    else if (b.slab) lines.push({ text: en ? 'Slab' : 'Yarım Basamak', cls: 'tip-sub' });
    else if (b.stair) lines.push({ text: en ? 'Stairs' : 'Blok Merdiven', cls: 'tip-sub' });
    else if (id === 217 || id === 27) lines.push({ text: en ? '27 Storage Slots' : '27 Depolama Slotu', cls: 'tip-sub' });
  }
  return lines;
}

function nameColorClass(id, kind) {
  if (kind === 'item') {
    const t = ITEMS[id]?.tex || '';
    if (t.startsWith('diamond_') || id === 104 || id === 300) return 'tip-rare-aqua';
    if (t.startsWith('golden_') || id === 210) return 'tip-rare-gold';
  }
  return '';
}

function positionTooltip(x, y) {
  if (!tipEl || tipEl.classList.contains('hidden')) return;
  const pad = 14;
  const rect = tipEl.getBoundingClientRect();
  let left = x + pad;
  let top = y - rect.height * 0.5;
  if (left + rect.width > window.innerWidth - 8) {
    left = Math.max(8, x - rect.width - pad);
  }
  if (top < 8) top = 8;
  if (top + rect.height > window.innerHeight - 8) {
    top = Math.max(8, window.innerHeight - rect.height - 8);
  }
  tipEl.style.left = `${Math.round(left)}px`;
  tipEl.style.top = `${Math.round(top)}px`;
}

function showForSlot(slotEl, x, y) {
  const el = ensureTooltipEl();
  const id = Number(slotEl.dataset.tipId || 0);
  if (!id) { hideTooltip(); return; }
  const kind = slotEl.dataset.tipKind || defaultKindOf(id);
  const dur = slotEl.dataset.tipDur;
  const title = nameOf(kind, id);
  const colorCls = nameColorClass(id, kind);
  const lines = buildMetaLines(id, kind, dur);

  let html = `<div class="mc-tip-title ${colorCls}">${title}</div>`;
  for (const ln of lines) {
    html += `<div class="mc-tip-line ${ln.cls}">${ln.text}</div>`;
  }
  el.innerHTML = html;
  el.classList.remove('hidden');
  positionTooltip(x, y);
}

export function hideTooltip() {
  curSlotEl = null;
  if (tipEl) tipEl.classList.add('hidden');
}

export function initCustomTooltip() {
  ensureTooltipEl();
  document.addEventListener('pointermove', (e) => {
    const slot = e.target?.closest?.('[data-tip-id]');
    if (!slot || !slot.dataset.tipId) {
      if (curSlotEl) hideTooltip();
      return;
    }
    if (slot !== curSlotEl) {
      curSlotEl = slot;
      showForSlot(slot, e.clientX, e.clientY);
    } else {
      positionTooltip(e.clientX, e.clientY);
    }
  }, { passive: true });

  document.addEventListener('pointerdown', () => hideTooltip(), { passive: true });
  window.addEventListener('blur', () => hideTooltip());
  document.addEventListener('pointerlockchange', () => {
    if (document.pointerLockElement) hideTooltip();
  });
}
