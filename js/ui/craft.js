import { BLOCKS, defaultKindOf } from '../world/blocks.js';
import { ITEMS } from '../world/items.js';
import { nameOf } from '../core/names.js';
import { t } from '../core/i18n.js';

// Tarifler (şekilli, kırpılarak eşleşir). Çıktı blok veya eşya olabilir.
// ID <100 blok, >=100 eşya. MC basitleştirmesi.
// p: satırlar, 0 = boş.
export const RECIPES = [
  { out: { id: 7, count: 4 }, p: [[5]] },                    // meşe kütüğü -> 4 meşe tahtası
  { out: { id: 66, count: 4 }, p: [[65]] },                  // huş kütüğü -> 4 huş tahtası
  { out: { id: 69, count: 4 }, p: [[68]] },                  // ladin kütüğü -> 4 ladin tahtası
  { out: { id: 100, count: 4 }, p: [[7], [7]] },             // 2 meşe tahtası dikey -> 4 çubuk
  { out: { id: 100, count: 4 }, p: [[66], [66]] },           // 2 huş tahtası dikey -> 4 çubuk
  { out: { id: 100, count: 4 }, p: [[69], [69]] },           // 2 ladin tahtası dikey -> 4 çubuk
  { out: { id: 20, count: 1 }, p: [[7, 7], [7, 7]] },        // 4 meşe tahtası -> masa
  { out: { id: 20, count: 1 }, p: [[66, 66], [66, 66]] },    // 4 huş tahtası -> masa
  { out: { id: 20, count: 1 }, p: [[69, 69], [69, 69]] },    // 4 ladin tahtası -> masa
  { out: { id: 20, count: 1 }, p: [[7, 66], [69, 7]] },      // karışık tahta -> masa (MC uyumu)
  { out: { id: 7, count: 1 }, p: [[20]] },                   // masa geri dönüşüm -> 1 tahta
  { out: { id: 21, count: 4 }, p: [[101], [100]] },          // kömür üstte + çubuk altta -> 4 meşale (MC)
  { out: { id: 21, count: 4 }, p: [[138], [100]] },          // odun kömürü üstte + çubuk altta -> 4 meşale (MC)
  { out: { id: 21, count: 4 }, p: [[11]] },                  // eski kolay tarif korunur (kömür cevheri -> meşale)
  // --- Göğüs (MC 1.21.1): 8 tahta halka, ortası boş — herhangi tahta türü ---
  { out: { id: 27, count: 1 }, p: [[7, 7, 7], [7, 0, 7], [7, 7, 7]] },
  { out: { id: 27, count: 1 }, p: [[66, 66, 66], [66, 0, 66], [66, 66, 66]] },
  { out: { id: 27, count: 1 }, p: [[69, 69, 69], [69, 0, 69], [69, 69, 69]] },
  { out: { id: 110, count: 1 }, p: [[7, 7, 7], [0, 100, 0], [0, 100, 0]] },   // meşe kazma
  { out: { id: 110, count: 1 }, p: [[66, 66, 66], [0, 100, 0], [0, 100, 0]] }, // huş kazma
  { out: { id: 110, count: 1 }, p: [[69, 69, 69], [0, 100, 0], [0, 100, 0]] }, // ladin kazma
  { out: { id: 111, count: 1 }, p: [[4, 4, 4], [0, 100, 0], [0, 100, 0]] },   // taş kazma
  { out: { id: 112, count: 1 }, p: [[102, 102, 102], [0, 100, 0], [0, 100, 0]] }, // demir kazma
  { out: { id: 113, count: 1 }, p: [[103, 103, 103], [0, 100, 0], [0, 100, 0]] }, // altın kazma
  { out: { id: 114, count: 1 }, p: [[104, 104, 104], [0, 100, 0], [0, 100, 0]] }, // elmas kazma
  { out: { id: 115, count: 1 }, p: [[7], [100], [100]] },       // meşe kürek
  { out: { id: 115, count: 1 }, p: [[66], [100], [100]] },      // huş kürek
  { out: { id: 115, count: 1 }, p: [[69], [100], [100]] },      // ladin kürek
  { out: { id: 116, count: 1 }, p: [[4], [100], [100]] },       // taş kürek
  { out: { id: 117, count: 1 }, p: [[102], [100], [100]] },     // demir kürek
  { out: { id: 118, count: 1 }, p: [[103], [100], [100]] },     // altın kürek
  { out: { id: 119, count: 1 }, p: [[104], [100], [100]] },     // elmas kürek
  { out: { id: 120, count: 1 }, p: [[7, 7], [7, 100], [0, 100]] },       // meşe balta
  { out: { id: 120, count: 1 }, p: [[66, 66], [66, 100], [0, 100]] },    // huş balta
  { out: { id: 120, count: 1 }, p: [[69, 69], [69, 100], [0, 100]] },    // ladin balta
  { out: { id: 121, count: 1 }, p: [[4, 4], [4, 100], [0, 100]] },       // taş balta
  { out: { id: 122, count: 1 }, p: [[102, 102], [102, 100], [0, 100]] }, // demir balta
  { out: { id: 123, count: 1 }, p: [[103, 103], [103, 100], [0, 100]] }, // altın balta
  { out: { id: 124, count: 1 }, p: [[104, 104], [104, 100], [0, 100]] }, // elmas balta
  { out: { id: 125, count: 1 }, p: [[7], [7], [100]] },         // meşe kılıç
  { out: { id: 125, count: 1 }, p: [[66], [66], [100]] },       // huş kılıç
  { out: { id: 125, count: 1 }, p: [[69], [69], [100]] },       // ladin kılıç
  { out: { id: 126, count: 1 }, p: [[4], [4], [100]] },         // taş kılıç
  { out: { id: 127, count: 1 }, p: [[102], [102], [100]] },     // demir kılıç
  { out: { id: 128, count: 1 }, p: [[103], [103], [100]] },     // altın kılıç
  { out: { id: 129, count: 1 }, p: [[104], [104], [100]] },     // elmas kılıç
  { out: { id: 22, count: 1 }, p: [[4, 4, 4], [4, 0, 4], [4, 4, 4]] }, // 8 kırma taş -> fırın
  { out: { id: 25, count: 3 }, p: [[7, 7], [7, 7], [7, 7]] }, // 6 meşe tahtası -> 3 kapı (MC)
  { out: { id: 25, count: 3 }, p: [[66, 66], [66, 66], [66, 66]] }, // 6 huş tahtası -> 3 kapı (MC)
  { out: { id: 25, count: 3 }, p: [[69, 69], [69, 69], [69, 69]] }, // 6 ladin tahtası -> 3 kapı (MC)
  // ============ DUVAR MERDİVENİ (Ladder, MC 1.21.1): 7 Çubuk H-deseni -> 3 Merdiven ============
  { out: { id: 197, count: 3 }, p: [[100, 0, 100], [100, 100, 100], [100, 0, 100]] },
  // ============ ÇİTLER (4 Tahta + 2 Çubuk -> 3 Çit) & ÇİT KAPILARI (4 Çubuk + 2 Tahta -> 1 Kapı) ============
  ...[[7, 143, 147], [66, 144, 148], [69, 145, 149], [179, 146, 169]].flatMap(([pl, fId, gId]) => [
    { out: { id: fId, count: 3 }, p: [[pl, 100, pl], [pl, 100, pl]] },
    { out: { id: gId, count: 1 }, p: [[100, pl, 100], [100, pl, 100]] },
  ]),
  // ============ 16 RENK HALI (2 Aynı Renk Yün -> 3 Halı) ============
  ...[241, 242, 243, 244, 245, 246, 247, 248, 249, 250, 251, 252, 253, 254, 255, 219].map((cId, i) => ({
    out: { id: cId, count: 3 }, p: [[28 + i, 28 + i]],
  })),
  // ============ BALKABAĞI FENERİ & FENER & DEMİR PARMAKLIK ============
  { out: { id: 214, count: 1 }, p: [[199], [21]] },
  { out: { id: 215, count: 1 }, p: [[102], [21]] },
  { out: { id: 108, count: 16 }, p: [[102, 102, 102], [102, 102, 102]] },
  // ============ KOVA (MC 1.21.1) ============
  { out: { id: 139, count: 1 }, p: [[102, 0, 102], [0, 102, 0]] },  // demir külçesi V -> kova
  // Kova için 3 ayrı iron ingot da V üstünde M V V — opsiyonel 2. tarif:
  // Demir azsa da geçim, bu 3 demir recipe'sidir MC'de koyun 3 ingot koyun 3 külçe.
  // ============ ZIRH (MC 1.21.1) ============
  // Miğfer: XXX / X.X (XXX üst sıra, iki yan orta)
  { out: { id: 150, count: 1 }, p: [[102, 102, 102], [102, 0, 102]] },   // demir miğfer
  { out: { id: 154, count: 1 }, p: [[103, 103, 103], [103, 0, 103]] },   // altın miğfer
  { out: { id: 158, count: 1 }, p: [[104, 104, 104], [104, 0, 104]] },   // elmas miğfer
  // Gömlek: X.X / XXX / XXX ("kapşon")
  { out: { id: 151, count: 1 }, p: [[102, 0, 102], [102, 102, 102], [102, 102, 102]] }, // demir gömlek
  { out: { id: 155, count: 1 }, p: [[103, 0, 103], [103, 103, 103], [103, 103, 103]] }, // altın gömlek
  { out: { id: 159, count: 1 }, p: [[104, 0, 104], [104, 104, 104], [104, 104, 104]] }, // elmas gömlek
  // Bacak: XXX / X.X / X.X (bacak bacak)
  { out: { id: 152, count: 1 }, p: [[102, 102, 102], [102, 0, 102], [102, 0, 102]] },   // demir bacak
  { out: { id: 156, count: 1 }, p: [[103, 103, 103], [103, 0, 103], [103, 0, 103]] },   // altın bacak
  { out: { id: 160, count: 1 }, p: [[104, 104, 104], [104, 0, 104], [104, 0, 104]] },   // elmas bacak
  // Bot: X.X / X.X
  { out: { id: 153, count: 1 }, p: [[102, 0, 102], [102, 0, 102]] },      // demir bot
  { out: { id: 157, count: 1 }, p: [[103, 0, 103], [103, 0, 103]] },      // altın bot
  { out: { id: 161, count: 1 }, p: [[104, 0, 104], [104, 0, 104]] },      // elmas bot
  // Çakmak ve Çelik (MC 1.21.1): demir + çakmak, 2x2 diyagonal her yönde
  { out: { id: 131, count: 1 }, p: [[102, 0], [0, 130]] },
  { out: { id: 131, count: 1 }, p: [[0, 102], [130, 0]] },
  { out: { id: 131, count: 1 }, p: [[130, 0], [0, 102]] },
  { out: { id: 131, count: 1 }, p: [[0, 130], [102, 0]] },
  // TNT (MC 1.21.1): 5 barut + 4 kum (haç deseni)
  { out: { id: 64, count: 1 }, p: [[132, 8, 132], [8, 132, 8], [132, 8, 132]] },
  // ============ MAKAS (Shears, MC 1.21.1): 2 Demir Külçesi çapraz ============
  { out: { id: 142, count: 1 }, p: [[0, 102], [102, 0]] },
  { out: { id: 142, count: 1 }, p: [[102, 0], [0, 102]] },
  // ============ KIRMIZI YATAK (Red Bed, MC 1.21.1): 3 Kırmızı Yün + 3 Tahta ============
  { out: { id: 190, count: 1 }, p: [[42, 42, 42], [7, 7, 7]] },
  { out: { id: 190, count: 1 }, p: [[42, 42, 42], [66, 66, 66]] },
  { out: { id: 190, count: 1 }, p: [[42, 42, 42], [69, 69, 69]] },
  { out: { id: 190, count: 1 }, p: [[42, 42, 42], [179, 179, 179]] },
  // Koyu Meşe Tahtası (1 kütük -> 4 tahta)
  { out: { id: 179, count: 4 }, p: [[178]] },
  // ============ YARIM BASAMAKLAR (Slabs: 3 blok -> 6 basamak) ============
  { out: { id: 182, count: 6 }, p: [[7, 7, 7]] },
  { out: { id: 162, count: 6 }, p: [[66, 66, 66]] },
  { out: { id: 163, count: 6 }, p: [[69, 69, 69]] },
  { out: { id: 164, count: 6 }, p: [[179, 179, 179]] },
  { out: { id: 165, count: 6 }, p: [[3, 3, 3]] },
  { out: { id: 183, count: 6 }, p: [[4, 4, 4]] },
  { out: { id: 184, count: 6 }, p: [[62, 62, 62]] },
  { out: { id: 185, count: 6 }, p: [[14, 14, 14]] },
  { out: { id: 166, count: 6 }, p: [[175, 175, 175]] },
  { out: { id: 167, count: 6 }, p: [[170, 170, 170]] },
  // ============ MERDİVENLER (Stairs: 6 blok L-desen -> 4 merdiven) ============
  ...[
    [7, 186], [66, 192], [69, 193], [179, 194],
    [4, 187], [62, 188], [14, 189], [175, 195], [170, 196],
  ].flatMap(([m, outId]) => [
    { out: { id: outId, count: 4 }, p: [[m, 0, 0], [m, m, 0], [m, m, m]] },
    { out: { id: outId, count: 4 }, p: [[0, 0, m], [0, m, m], [m, m, m]] },
  ]),
];

// Maden blokları: 9 malzeme -> blok, blok -> 9 malzeme (MC 1.21.1, çift yönlü)
const COMPRESS_BLOCKS = [
  [101, 71],  // 9 kömür -> kömür bloğu
  [102, 72],  // 9 demir külçe -> demir bloğu
  [103, 73],  // 9 altın külçe -> altın bloğu
  [104, 74],  // 9 elmas -> elmas bloğu
  [133, 76],  // 9 lapis lazuli -> lapis bloğu
  [134, 78],  // 9 redstone -> redstone bloğu
  [135, 80],  // 9 zümrüt -> zümrüt bloğu
  [136, 82],  // 9 bakır külçe -> bakır bloğu
  [105, 83],  // 9 ham demir -> ham demir bloğu
  [106, 84],  // 9 ham altın -> ham altın bloğu
  [137, 85],  // 9 ham bakır -> ham bakır bloğu
];
for (const [itemId, blockId] of COMPRESS_BLOCKS) {
  RECIPES.push({ out: { id: blockId, count: 1 }, p: [[itemId, itemId, itemId], [itemId, itemId, itemId], [itemId, itemId, itemId]] });
  RECIPES.push({ out: { id: itemId, count: 9 }, p: [[blockId]] });
}

function normalize(grid, size) {
  // grid: size*size, 0/boş veya id. Dolu alanı kırp, id listesi döndür.
  let minR = size, maxR = -1, minC = size, maxC = -1;
  for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) {
    if (grid[r * size + c]) { minR = Math.min(minR, r); maxR = Math.max(maxR, r); minC = Math.min(minC, c); maxC = Math.max(maxC, c); }
  }
  if (maxR < 0) return null;
  const rows = [];
  for (let r = minR; r <= maxR; r++) {
    const row = [];
    for (let c = minC; c <= maxC; c++) row.push(grid[r * size + c] || 0);
    rows.push(row);
  }
  return rows;
}

const WOOL_IDS = new Set([28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43]);
const PLANK_IDS = new Set([7, 66, 69, 179]);

export function matchRecipe(grid, size) {
  const n = normalize(grid, size);
  if (!n) return null;
  // Kırmızı Yatak (MC 1.21.1): 3x3'te üst sıra herhangi 3 Yün (beyaz/kırmızı/renkli) + alt sıra herhangi 3 Tahta
  if (n.length === 2 && n[0].length === 3 && n[1].length === 3 &&
      n[0].every((id) => WOOL_IDS.has(id)) && n[1].every((id) => PLANK_IDS.has(id))) {
    return { id: 190, count: 1 };
  }
  const key = JSON.stringify(n);
  for (const r of RECIPES) {
    if (JSON.stringify(r.p) === key) return r.out;
  }
  return null;
}

// Izgara paneli (2x2 envanter içi veya 3x3 masa).
// inventory: addItem/consume için InventoryUI referansı (cursor paylaşılır).
export class CraftUI {
  constructor(opts) {
    this.size = opts.size; // 2 veya 3
    this.embed = !!opts.embed; // gömülü ızgara (paneli kendi yönetmez)
    this.inventory = opts.inventory;
    this.getIcon = opts.getIcon;
    this.onCraft = opts.onCraft || (() => {});
    this.onItemCrafted = opts.onItemCrafted || (() => {});
    this.onDropOverflow = opts.onDropOverflow || (() => {});
    this.grid = new Array(this.size * this.size).fill(null);
    this.result = null;
    this.el = {
      panel: document.getElementById(opts.panelId),
      grid: document.getElementById(opts.gridId),
      out: document.getElementById(opts.outId),
      close: opts.closeId ? document.getElementById(opts.closeId) : null,
      title: opts.titleId ? document.getElementById(opts.titleId) : null,
    };
    if (this.el.close) this.el.close.onclick = () => opts.onClose?.();
    // Craft panelini inventory'ye tanıt (sürükle-bırak craft grid'ine yazmak için)
    if (this.inventory && this.inventory.registerCraftUI) {
      this.inventory.registerCraftUI(this.el.panel.id, this);
    }
    this.renderAll();
  }
  get isOpen() { return this.el.panel && !this.el.panel.classList.contains('hidden'); }
  open() { this.el.panel?.classList.remove('hidden'); this.renderAll(); }
  returnGridItems() {
    if (!this.inventory) return;
    // ızgaradakileri çantaya iade et, sığmayan yere düşer (alet dur korunur)
    for (let i = 0; i < this.grid.length; i++) {
      const s = this.grid[i];
      if (!s) continue;
      this.grid[i] = null;
      const kind = s.kind || defaultKindOf(s.id);
      let ok = false;
      if (kind === 'item' && ITEMS[s.id]?.tool) {
        const bags = [this.inventory.hotbar, this.inventory.main];
        for (const bag of bags) {
          const idx = bag.findIndex((x) => !x);
          if (idx >= 0) { bag[idx] = s; ok = true; break; }
        }
        this.inventory.renderAll();
      } else {
        ok = this.inventory.addItem(s.id, s.count, kind);
      }
      if (!ok) this.onDropOverflow(s.id, s.count, kind);
    }
    this.inventory.renderAll();
  }
  close(returnItems = true) {
    if (returnItems) this.returnGridItems();
    if (!this.embed) this.el.panel?.classList.add('hidden');
    this.refresh();
  }
  ids() { return this.grid.map((s) => (s ? s.id : 0)); }
  kinds() { return this.grid.map((s) => (s ? (s.kind || defaultKindOf(s.id)) : null)); }
  refresh() {
    this.result = matchRecipe(this.ids(), this.size);
    this.renderAll();
    this.onCraft();
  }
  clickCell(i, e) {
    const inv = this.inventory;
    const right = e.button === 2;
    const cur = this.grid[i];
    const sameId = (a, b) => a && b && a.id === b.id;
    if (!inv.cursor && cur) {
      if (right) {
        if (cur.count === 1) { inv.cursor = cur; this.grid[i] = null; }
        else {
          const half = Math.ceil(cur.count / 2);
          const ck = cur.kind || defaultKindOf(cur.id);
          inv.cursor = { kind: ck, id: cur.id, count: half };
          if (ck === 'item' && ITEMS[cur.id]?.tool) inv.cursor.dur = cur.dur ?? ITEMS[cur.id].maxDur;
          cur.count -= half;
          if (cur.count <= 0) this.grid[i] = null;
        }
      } else { inv.cursor = cur; this.grid[i] = null; }
      try { inv.refreshGhost?.(); } catch {}
    } else if (inv.cursor && !cur) {
      const ck = inv.cursor.kind || defaultKindOf(inv.cursor.id);
      if (right) {
        if (ck === 'item' && ITEMS[inv.cursor.id]?.tool) { this.grid[i] = inv.cursor; inv.cursor = null; }
        else {
          this.grid[i] = { kind: ck, id: inv.cursor.id, count: 1 };
          inv.cursor.count--;
          if (inv.cursor.count <= 0) inv.cursor = null;
        }
      } else { this.grid[i] = inv.cursor; inv.cursor = null; }
      try { if (!inv.cursor) inv.hideGhost?.(); else inv.refreshGhost?.(); } catch {}
    } else if (inv.cursor && cur) {
      const ck = inv.cursor.kind || defaultKindOf(inv.cursor.id);
      const tk = cur.kind || defaultKindOf(cur.id);
      const same = cur.id === inv.cursor.id && ck === tk && !(ck === 'item' && ITEMS[cur.id]?.tool);
      if (same && right) {
        // MC: sağ tık dolu-aynı slota 1 tane ekler (max 64, el bitince durur)
        const mx = ck === 'item' ? (ITEMS[cur.id]?.max ?? 64) : 64;
        if (cur.count < mx && inv.cursor.count > 0) {
          cur.count++;
          inv.cursor.count--;
          if (inv.cursor.count <= 0) inv.cursor = null;
        }
      } else if (same && !right) {
        const mx = ck === 'item' ? (ITEMS[cur.id]?.max ?? 64) : 64;
        const take = Math.min(inv.cursor.count, mx - cur.count);
        cur.count += take; inv.cursor.count -= take;
        if (inv.cursor.count <= 0) inv.cursor = null;
      } else if (!right) { this.grid[i] = inv.cursor; inv.cursor = cur; }
      // sağ + farklı id = hiçbir şey (MC)
      try { if (!inv.cursor) inv.hideGhost?.(); else inv.refreshGhost?.(); } catch {}
    }
    this.refresh();
  }
  clickOut(e) {
    if (!this.result) return;
    const max = e.shiftKey ? 64 : 1; // shift = olabildiğince
    let made = 0;
    for (let n = 0; n < max; n++) {
      const r = matchRecipe(this.ids(), this.size);
      if (!r) break;
      // MC 1.21: ızgara malzemesi her üretimde eksilir (yaratıcıda da).
      // Yaratıcıdaki sonsuzluk palettedir, ızgarada değil.
      for (let i = 0; i < this.grid.length; i++) {
        if (!this.grid[i]) continue;
        this.grid[i].count--;
        if (this.grid[i].count <= 0) this.grid[i] = null;
      }
      const kind = defaultKindOf(r.id);
      if (!this.inventory.addItem(r.id, r.count, kind)) this.onDropOverflow(r.id, r.count, kind);
      try { this.onItemCrafted(r.id); } catch {}
      made++;
    }
    if (made) this.inventory.renderAll();
    this.refresh();
  }
  slotEl(content, index, onclick = () => {}) {
    const d = document.createElement('div');
    const isOut = index === -1; // üretim çıktı hücresi: sürüklenemez, tık = craft
    d.className = 'inv-slot craft-slot';
    d.dataset.area = 'craft';
    d.dataset.index = index;
    d.dataset.craftPanel = this.el.panel.id;
    if (content) {
      const kind = content.kind || defaultKindOf(content.id);
      d.dataset.tipId = String(content.id);
      d.dataset.tipKind = kind;
      if (typeof content.dur === 'number') d.dataset.tipDur = String(content.dur);
      const img = document.createElement('img');
      img.src = this.getIcon(content.id, kind);
      const nm = nameOf(kind, content.id);
      img.alt = nm;
      img.draggable = false;
      d.appendChild(img);
      if (content.count > 1) {
        const c = document.createElement('span'); c.className = 'cnt'; c.textContent = content.count;
        d.appendChild(c);
      }
    }
    // Tek tık/sürükle modeli (ana envanterle aynı): basışta drag başlar,
    // 5-6px'ten az harekette pointerup'ta clickSlot -> clickCell çağrılır.
    // Çıktı hücresi (-1) sürüklenmez; tık = craft (yerinde pointerdown).
    const panelId = this.el.panel.id;
    d.onpointerdown = (e) => {
      e.preventDefault();
      if (isOut) { onclick(e); return; }
      if (this.inventory) this.inventory.dragStart('craft', index, e, panelId);
    };
    // Sürükle-bırak devamı (panel kimliğiyle birlikte)
    d.onpointermove = (e) => {
      if (isOut) return;
      if ((e.buttons === 1 || e.buttons === 2) && this.inventory) {
        const inv = this.inventory;
        if (!inv.drag) {
          inv.dragStart('craft', +d.dataset.index, e, panelId);
        }
        inv.dragMove(e);
      }
    };
    d.onpointerup = (e) => {
      if (this.inventory && this.inventory.drag) {
        this.inventory.dragEnd(e);
      }
    };
    d.oncontextmenu = (e) => e.preventDefault();
    d.ondragstart = (e) => e.preventDefault();
    return d;
  }
  renderAll() {
    if (!this.el.grid || !this.el.out) return;
    this.el.grid.innerHTML = '';
    this.el.grid.style.gridTemplateColumns = `repeat(${this.size}, 1fr)`;
    this.el.grid.className = 'craft-grid';
    this.grid.forEach((s, i) => this.el.grid.appendChild(this.slotEl(s, i, (e) => this.clickCell(i, e))));
    this.el.out.innerHTML = '';
    const o = this.result ? this.slotEl({ id: this.result.id, count: this.result.count }, -1, (e) => this.clickOut(e)) : this.slotEl(null, -1, () => {});
    if (this.result) o.classList.add('craft-out');
    this.el.out.appendChild(o);
  }
}
