import { BLOCKS, defaultKindOf } from '../world/blocks.js';
import { ITEMS } from '../world/items.js';
import { nameOf } from '../core/names.js';
import { t } from '../core/i18n.js';

// Sandık paneli (MC): tek 27 / çift 54 slot + çanta aynası.
// Yarılar ayrı 27'lik depolar; çift görünümde yan yana birleşir.
// Tüm sürükle-bırak işlemleri InventoryUI üzerinden yönetilir.

function kindOf(id) { return defaultKindOf(id); }
function maxOf(kind, id) {
  if (kind === 'item') return ITEMS[id]?.max ?? 64;
  return 64;
}

export class ChestUI {
  constructor(opts) {
    this.inventory = opts.inventory;
    this.getIcon = opts.getIcon;
    this.mgr = opts.mgr;
    this.onChange = opts.onChange || (() => {});
    this.pos = null;
    this.el = {
      panel: document.getElementById('chestPanel'),
      title: document.getElementById('chestTitle'),
      grid: document.getElementById('chestGrid'),
      main: document.getElementById('chestMain'),
      hot: document.getElementById('chestHot'),
      close: document.getElementById('chestClose'),
    };
    if (this.el.close) this.el.close.onclick = () => opts.onClose?.();
  }

  get isOpen() {
    return this.el.panel && !this.el.panel.classList.contains('hidden');
  }

  open(x, y, z, opts = {}) {
    this.pos = { x, y, z };
    this.customTitle = opts?.title || null;
    this.noPair = !!opts?.noPair;
    this.mgr.get(x, y, z);
    this.el.panel?.classList.remove('hidden');
    this.renderAll();
  }

  close() {
    this.pos = null;
    this.customTitle = null;
    this.noPair = false;
    this.el.panel?.classList.add('hidden');
    // Elde kalan stack'i oyuncu çantasına iade et
    if (this.inventory && this.inventory.cursor) {
      const c = this.inventory.cursor;
      this.inventory.cursor = null;
      this.inventory.hideGhost?.();
      try { this.inventory.addItem(c.id, c.count, c.kind, c.dur); } catch {}
    }
  }

  // Çantadan sandığa yığın ekleme (Shift+tık)
  insertStack(s) {
    if (!s || s.count <= 0) return 0;
    const hs = this.halves();
    if (!hs.length) return 0;
    const skind = s.kind || kindOf(s.id);
    const mx = maxOf(skind, s.id);
    const isTool = skind === 'item' && ITEMS[s.id]?.tool;
    let moved = 0;

    if (!isTool) {
      // 1. Mevcut yığınların üzerine doldur
      for (const h of hs) {
        for (let i = 0; i < h.st.slots.length && s.count > 0; i++) {
          const cur = h.st.slots[i];
          if (cur && cur.id === s.id && (cur.kind || kindOf(cur.id)) === skind && cur.count < mx) {
            const take = Math.min(s.count, mx - cur.count);
            cur.count += take;
            s.count -= take;
            moved += take;
          }
        }
      }
    }
    // 2. Boş slotlara yerleştir
    for (const h of hs) {
      for (let i = 0; i < h.st.slots.length && s.count > 0; i++) {
        if (!h.st.slots[i] && s.count > 0) {
          const take = isTool ? 1 : Math.min(s.count, mx);
          const itemSlot = { kind: skind, id: s.id, count: take };
          if (isTool && typeof s.dur === 'number') itemSlot.dur = s.dur;
          h.st.slots[i] = itemSlot;
          s.count -= take;
          moved += take;
        }
      }
    }
    this.renderAll();
    this.onChange();
    return moved;
  }

  // Görünüm yarıları: [tıklanan yarı, eşleşmiş yarı (varsa)]
  halves() {
    if (!this.pos) return [];
    const { x, y, z } = this.pos;
    const a = this.mgr.get(x, y, z);
    const out = [{ key: this.mgr.key(x, y, z), st: a }];
    if (!this.noPair && a.paired) {
      const [px, py, pz] = a.paired.split(',').map(Number);
      const b = this.mgr.peek(px, py, pz);
      if (b && b.paired === out[0].key) out.push({ key: a.paired, st: b });
    }
    return out;
  }

  get isDouble() { return this.halves().length > 1; }

  viewSlot(vi) {
    const hs = this.halves();
    const h = hs[Math.floor(vi / 27)];
    if (!h) return null;
    return { half: h, i: vi % 27 };
  }

  clickSlot(vi, e) {
    const inv = this.inventory;
    const slot = this.viewSlot(vi);
    if (!slot) return;
    const right = e.button === 2;
    const shift = e.shiftKey;
    const cur = slot.half.st.slots[slot.i];
    const curKind = cur ? (cur.kind || kindOf(cur.id)) : null;

    // Shift + tık: Sandıktan oyuncu çantasına hızlı aktarım
    if (shift && cur) {
      const take = cur.count;
      const success = inv.addItem(cur.id, take, curKind, cur.dur);
      if (success) {
        slot.half.st.slots[slot.i] = null;
      }
      this.renderAll();
      this.onChange();
      return;
    }

    // Çift tıkla aynı eşyaları sandıktan + çantadan tek yığında topla (MC 1.21.1)
    const now = performance.now();
    const isDbl = !right && !shift && this._lastClickVi === vi && (now - (this._lastClickAt || 0)) < 320;
    this._lastClickVi = vi;
    this._lastClickAt = now;
    if (isDbl && inv.cursor) {
      const ck = inv.cursor.kind || kindOf(inv.cursor.id);
      if (!(ck === 'item' && ITEMS[inv.cursor.id]?.tool)) {
        const mx = maxOf(ck, inv.cursor.id);
        const hs = this.halves();
        const pullFrom = (arr) => {
          for (let i = 0; i < arr.length && inv.cursor.count < mx; i++) {
            const s = arr[i];
            if (!s || s.id !== inv.cursor.id || (s.kind || kindOf(s.id)) !== ck) continue;
            const take = Math.min(s.count, mx - inv.cursor.count);
            inv.cursor.count += take;
            s.count -= take;
            if (s.count <= 0) arr[i] = null;
          }
        };
        for (const h of hs) pullFrom(h.st.slots);
        pullFrom(inv.main);
        pullFrom(inv.hotbar);
        try { inv.refreshGhost?.(); } catch {}
        this.renderAll();
        this.onChange();
        return;
      }
    }

    if (!inv.cursor && cur) {
      if (right && cur.count > 1 && !(curKind === 'item' && ITEMS[cur.id]?.tool)) {
        const half = Math.ceil(cur.count / 2);
        inv.cursor = { kind: curKind, id: cur.id, count: half };
        cur.count -= half;
        if (cur.count <= 0) slot.half.st.slots[slot.i] = null;
      } else { inv.cursor = cur; slot.half.st.slots[slot.i] = null; }
    } else if (inv.cursor && !cur) {
      const ck = inv.cursor.kind || kindOf(inv.cursor.id);
      if (right && inv.cursor.count > 1 && !(ck === 'item' && ITEMS[inv.cursor.id]?.tool)) {
        slot.half.st.slots[slot.i] = { kind: ck, id: inv.cursor.id, count: 1 };
        inv.cursor.count--;
        if (inv.cursor.count <= 0) inv.cursor = null;
      } else { slot.half.st.slots[slot.i] = inv.cursor; inv.cursor = null; }
    } else if (inv.cursor && cur) {
      const ck = inv.cursor.kind || kindOf(inv.cursor.id);
      const same = cur.id === inv.cursor.id && curKind === ck && !(ck === 'item' && ITEMS[cur.id]?.tool);
      if (same && right) {
        const mx = maxOf(ck, cur.id);
        if (cur.count < mx && inv.cursor.count > 0) {
          cur.count++;
          inv.cursor.count--;
          if (inv.cursor.count <= 0) inv.cursor = null;
        }
      } else if (same && !right) {
        const mx = maxOf(ck, cur.id);
        const take = Math.min(inv.cursor.count, mx - cur.count);
        cur.count += take; inv.cursor.count -= take;
        if (inv.cursor.count <= 0) inv.cursor = null;
      } else if (!right) {
        slot.half.st.slots[slot.i] = inv.cursor;
        inv.cursor = cur;
      }
    }
    try { if (!inv.cursor) inv.hideGhost?.(); else inv.refreshGhost?.(); } catch {}
    this.renderAll();
    this.onChange();
  }

  slotEl(content, vi) {
    const d = document.createElement('div');
    d.className = 'inv-slot chest-slot';
    d.dataset.area = 'chest';
    d.dataset.index = vi;
    if (content) {
      const kind = content.kind || kindOf(content.id);
      d.dataset.tipId = String(content.id);
      d.dataset.tipKind = kind;
      if (typeof content.dur === 'number') d.dataset.tipDur = String(content.dur);
      const img = document.createElement('img');
      img.src = this.getIcon(content.id, kind);
      img.alt = nameOf(kind, content.id);
      img.draggable = false;
      d.appendChild(img);
      if (content.count > 1) {
        const c = document.createElement('span'); c.className = 'cnt'; c.textContent = content.count;
        d.appendChild(c);
      }
      if (kind === 'item' && ITEMS[content.id]?.tool) {
        const max = ITEMS[content.id].maxDur, cur = content.dur ?? max;
        const f = Math.max(0, Math.min(1, cur / max));
        const bar = document.createElement('div'); bar.className = 'dur';
        const fill = document.createElement('div'); fill.className = 'dur-fill';
        fill.style.width = (f * 100) + '%';
        fill.style.background = f > 0.6 ? '#5dd65d' : f > 0.25 ? '#e6c832' : '#e03232';
        bar.appendChild(fill);
        d.appendChild(bar);
      }
    }
    // Tek tık/sürükle modeli (ana envanterle aynı): basışta inv drag başlar,
    // küçük harekette pointerup -> dragEnd -> inventory.clickSlot -> chest.clickSlot.
    d.onpointerdown = (e) => {
      e.preventDefault();
      const inv = this.inventory;
      if (inv) inv.dragStart('chest', vi, e);
    };
    d.onpointermove = (e) => {
      if (e.buttons === 1 || e.buttons === 2) {
        const inv = this.inventory;
        if (inv && !inv.drag) {
          inv.dragStart('chest', vi, e);
        }
        if (inv && inv.drag) inv.dragMove(e);
      }
    };
    d.onpointerup = (e) => {
      const inv = this.inventory;
      if (inv && inv.drag) inv.dragEnd(e);
    };
    d.oncontextmenu = (e) => e.preventDefault();
    d.ondragstart = (e) => e.preventDefault();
    return d;
  }

  renderInv() {
    if (!this.el.main || !this.el.hot || !this.inventory) return;
    this.el.main.innerHTML = '';
    this.inventory.main.forEach((s, i) => this.el.main.appendChild(this.inventory.slotEl(s, 'main', i)));
    this.el.hot.innerHTML = '';
    this.inventory.hotbar.forEach((s, i) => this.el.hot.appendChild(this.inventory.slotEl(s, 'hot', i)));
  }

  renderAll() {
    if (!this.el.grid) return;
    const hs = this.halves();
    if (this.el.title) this.el.title.textContent = this.customTitle || (hs.length > 1 ? t('chest.double') : t('chest.single'));
    this.el.grid.innerHTML = '';
    // CSS id seçicisi #chestGrid kullandığı için className değil classList ile double ekle/kaldır
    if (hs.length > 1) {
      this.el.grid.classList.add('double');
    } else {
      this.el.grid.classList.remove('double');
    }
    hs.forEach((h, hi) => {
      h.st.slots.forEach((s, i) => this.el.grid.appendChild(this.slotEl(s, hi * 27 + i)));
    });
    this.renderInv();
  }
}
