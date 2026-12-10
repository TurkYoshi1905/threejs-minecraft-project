import { RECIPES } from './craft.js';
import { defaultKindOf } from '../world/blocks.js';
import { nameOf } from '../core/names.js';

const STORAGE_KEY = 'mc_recipes_v1';

// Yün ve tahta ID'leri (yatak gibi esnek tarifler için)
const WOOL_IDS = [28, 42, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 43];
const PLANK_IDS = [7, 66, 69, 179];

function loadUnlocked() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return new Set();
    const arr = JSON.parse(raw);
    return new Set(Array.isArray(arr) ? arr.map(Number) : []);
  } catch {
    return new Set();
  }
}

function saveUnlocked(set) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify([...set]));
  } catch {}
}

// Paylaşımlı açılan tarif seti
const unlockedIds = loadUnlocked();

export function unlockRecipe(outId) {
  if (!outId) return;
  if (!unlockedIds.has(outId)) {
    unlockedIds.add(outId);
    saveUnlocked(unlockedIds);
  }
}

// Aynı çıktı ID'sine sahip tüm varyantları grupla
function buildRecipeGroups(maxGridSize) {
  const map = new Map();
  // Kırmızı yatak için beyaz yün + tüm tahtalar varyantlarını da ekle
  const extraBedVariants = [];
  if (maxGridSize >= 3) {
    for (const w of [28, 42]) {
      for (const pl of PLANK_IDS) {
        extraBedVariants.push({ out: { id: 190, count: 1 }, p: [[w, w, w], [pl, pl, pl]] });
      }
    }
  }
  const all = [...RECIPES, ...extraBedVariants];
  for (const r of all) {
    const rows = r.p.length;
    const cols = Math.max(...r.p.map((row) => row.length));
    if (rows > maxGridSize || cols > maxGridSize) continue;
    const id = r.out.id;
    if (!map.has(id)) {
      map.set(id, { id, count: r.out.count, variants: [] });
    }
    const g = map.get(id);
    const key = JSON.stringify(r.p);
    if (!g.variants.some((v) => JSON.stringify(v.p) === key)) {
      g.variants.push(r);
    }
  }
  return [...map.values()];
}

function countInventoryItems(inv) {
  const counts = new Map();
  const addBag = (bag) => {
    if (!bag) return;
    for (const s of bag) {
      if (!s || !s.id || s.count <= 0) continue;
      counts.set(s.id, (counts.get(s.id) || 0) + s.count);
    }
  };
  addBag(inv.hotbar);
  addBag(inv.main);
  return counts;
}

function patternNeeds(p) {
  const needs = new Map();
  for (const row of p) {
    for (const id of row) {
      if (!id) continue;
      needs.set(id, (needs.get(id) || 0) + 1);
    }
  }
  return needs;
}

function canCraftVariant(variant, invCounts) {
  const needs = patternNeeds(variant.p);
  for (const [id, qty] of needs.entries()) {
    if ((invCounts.get(id) || 0) < qty) return false;
  }
  return true;
}

function findCraftableVariant(group, invCounts) {
  for (const v of group.variants) {
    if (canCraftVariant(v, invCounts)) return v;
  }
  return null;
}

function formatIngredients(variant) {
  const needs = patternNeeds(variant.p);
  const parts = [];
  for (const [id, qty] of needs.entries()) {
    parts.push(`${qty}× ${nameOf(defaultKindOf(id), id)}`);
  }
  return parts.join(', ');
}

function takeOneFromInventory(inv, itemId) {
  for (const bag of [inv.main, inv.hotbar]) {
    for (let i = 0; i < bag.length; i++) {
      const s = bag[i];
      if (!s || s.id !== itemId || s.count <= 0) continue;
      const kind = s.kind || defaultKindOf(s.id);
      s.count--;
      if (s.count <= 0) bag[i] = null;
      return { kind, id: itemId, count: 1 };
    }
  }
  return null;
}

export class RecipeBookUI {
  constructor(opts) {
    this.craftUI = opts.craftUI;
    this.inventory = opts.inventory;
    this.getIcon = opts.getIcon;
    this.container = document.getElementById(opts.containerId);
    this.toggleBtn = document.getElementById(opts.toggleBtnId);
    this.size = this.craftUI.size;
    this.groups = buildRecipeGroups(this.size);
    this.isOpen = false;
    this.onlyCraftable = false;
    this.filter = '';

    if (this.toggleBtn) {
      this.toggleBtn.onclick = (e) => {
        e.preventDefault();
        this.toggle();
      };
    }
    this._buildDom();
  }

  _buildDom() {
    if (!this.container) return;
    this.container.innerHTML = '';
    this.container.classList.add('recipe-book-panel', 'hidden');

    const head = document.createElement('div');
    head.className = 'rb-head';
    head.innerHTML = `<span>📖 Tarif Kitabı</span>`;
    const filterBtn = document.createElement('button');
    filterBtn.type = 'button';
    filterBtn.className = 'rb-filter-btn';
    filterBtn.textContent = 'Yapılabilir';
    filterBtn.title = 'Sadece elindeki malzemelerle yapılabilenleri göster';
    filterBtn.onclick = () => {
      this.onlyCraftable = !this.onlyCraftable;
      filterBtn.classList.toggle('active', this.onlyCraftable);
      this.render();
    };
    head.appendChild(filterBtn);
    this.container.appendChild(head);

    const search = document.createElement('input');
    search.type = 'text';
    search.className = 'rb-search';
    search.placeholder = '🔍 Tarif ara...';
    search.oninput = () => {
      this.filter = search.value.trim().toLocaleLowerCase('tr');
      this.render();
    };
    this.container.appendChild(search);

    const grid = document.createElement('div');
    grid.className = 'rb-grid';
    this.container.appendChild(grid);
    this.gridEl = grid;

    const hint = document.createElement('div');
    hint.className = 'rb-foot';
    hint.textContent = 'Tıkla: ızgaraya yerleştir • Shift+Tık: toplu';
    this.container.appendChild(hint);
  }

  toggle(force) {
    this.isOpen = typeof force === 'boolean' ? force : !this.isOpen;
    if (this.container) this.container.classList.toggle('hidden', !this.isOpen);
    if (this.toggleBtn) this.toggleBtn.classList.toggle('active', this.isOpen);
    if (this.isOpen) this.render();
  }

  render() {
    if (!this.gridEl || !this.isOpen) return;
    const invCounts = countInventoryItems(this.inventory);
    // Elinde malzemesi olan tarifleri otomatik olarak açılanlara ekle (MC 1.21.1 davranışı)
    let unlockedChanged = false;
    for (const g of this.groups) {
      if (findCraftableVariant(g, invCounts) && !unlockedIds.has(g.id)) {
        unlockedIds.add(g.id);
        unlockedChanged = true;
      }
    }
    if (unlockedChanged) saveUnlocked(unlockedIds);

    this.gridEl.innerHTML = '';
    const items = [];
    for (const g of this.groups) {
      const craftable = findCraftableVariant(g, invCounts);
      const unlocked = unlockedIds.has(g.id) || !!craftable;
      if (this.onlyCraftable && !craftable) continue;
      if (!unlocked && !this.filter) continue;
      const nm = nameOf(defaultKindOf(g.id), g.id);
      if (this.filter && !nm.toLocaleLowerCase('tr').includes(this.filter)) continue;
      items.push({ g, craftable, nm });
    }

    // Önce yapılabilirler, sonra açılmış olanlar
    items.sort((a, b) => (b.craftable ? 1 : 0) - (a.craftable ? 1 : 0) || a.nm.localeCompare(b.nm, 'tr'));

    if (!items.length) {
      const empty = document.createElement('div');
      empty.className = 'rb-empty';
      empty.textContent = this.onlyCraftable
        ? 'Elindeki malzemelerle yapılabilir tarif yok.'
        : 'Eşya ürettikçe veya malzeme topladıkça tarifler burada açılır.';
      this.gridEl.appendChild(empty);
      return;
    }

    for (const { g, craftable, nm } of items) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'rb-slot' + (craftable ? ' craftable' : ' locked');
      const vShow = craftable || g.variants[0];
      btn.title = `${nm} (${g.count}×)\nGerekli: ${formatIngredients(vShow)}`;

      const img = document.createElement('img');
      img.src = this.getIcon(g.id, defaultKindOf(g.id));
      img.alt = nm;
      img.draggable = false;
      btn.appendChild(img);

      btn.onclick = (e) => {
        e.preventDefault();
        this.applyRecipe(g, e.shiftKey, btn);
      };
      this.gridEl.appendChild(btn);
    }
  }

  applyRecipe(group, fillMax = false, btnEl = null) {
    // Önce ızgaradaki mevcut eşyaları çantaya iade et
    if (typeof this.craftUI.returnGridItems === 'function') {
      this.craftUI.returnGridItems();
    }
    const invCounts = countInventoryItems(this.inventory);
    const variant = findCraftableVariant(group, invCounts);
    if (!variant) {
      if (btnEl) {
        btnEl.classList.add('shake');
        setTimeout(() => btnEl.classList.remove('shake'), 320);
      }
      return;
    }

    // Kaç kez doldurulabilir?
    let times = 1;
    if (fillMax) {
      const needs = patternNeeds(variant.p);
      times = 64;
      for (const [id, qty] of needs.entries()) {
        times = Math.min(times, Math.floor((invCounts.get(id) || 0) / qty));
      }
      times = Math.max(1, Math.min(64, times));
    }

    const sz = this.size;
    for (let t = 0; t < times; t++) {
      for (let r = 0; r < variant.p.length; r++) {
        for (let c = 0; c < variant.p[r].length; c++) {
          const id = variant.p[r][c];
          if (!id) continue;
          const idx = r * sz + c;
          const taken = takeOneFromInventory(this.inventory, id);
          if (!taken) continue;
          const cur = this.craftUI.grid[idx];
          if (!cur) this.craftUI.grid[idx] = taken;
          else if (cur.id === taken.id) cur.count += taken.count;
        }
      }
    }

    this.inventory.renderAll();
    this.craftUI.refresh();
    this.render();
  }
}
