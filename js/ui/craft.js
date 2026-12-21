import { BLOCKS, defaultKindOf, BED_COLORS, BED_FOOT_BY_COLOR } from '../world/blocks.js';
import { ITEMS } from '../world/items.js';
import { nameOf } from '../core/names.js';
import { t } from '../core/i18n.js';

// Tarifler (MC 1.21.1 standartları — şekilli, kırpılarak eşleşir).
// KURAL: Sadece gerçek kütükler (5, 65, 68, 178) kendi tahtasına dönüşür; işlenmiş bloklar asla geri tahtaya dönüşmez!
// ID'ler blok ve eşya arasında çakışmaz. p: satırlar, 0 = boş.
const ALL_PLANKS = [7, 66, 69, 179];
const WOOD_SLABS = [182, 162, 163, 164];
const PLANK_SLAB_PAIRS = [[7, 182], [66, 162], [69, 163], [179, 164]];

export const RECIPES = [
  // ============ KÜTÜK -> TAHTA (Yalnızca 4 gerçek kütük, her biri kendi tahtasına: 1 -> 4) ============
  { out: { id: 7, count: 4 }, p: [[5]] },       // meşe kütüğü -> 4 meşe tahtası
  { out: { id: 66, count: 4 }, p: [[65]] },     // huş kütüğü -> 4 huş tahtası
  { out: { id: 69, count: 4 }, p: [[68]] },     // ladin kütüğü -> 4 ladin tahtası
  { out: { id: 179, count: 4 }, p: [[178]] },   // koyu meşe kütüğü -> 4 koyu meşe tahtası

  // ============ ÇUBUK (2 Tahta dikey -> 4 Çubuk, 4 tahta türünün tamamı) ============
  ...ALL_PLANKS.map((pl) => ({ out: { id: 100, count: 4 }, p: [[pl], [pl]] })),

  // ============ ÇALIŞMA MASASI (4 Tahta 2x2 -> 1 Çalışma Masası, 4 tahta türü) ============
  ...ALL_PLANKS.map((pl) => ({ out: { id: 20, count: 1 }, p: [[pl, pl], [pl, pl]] })),

  // ============ MEŞALE (Kömür veya Odun Kömürü üstte + Çubuk altta -> 4 Meşale) ============
  { out: { id: 21, count: 4 }, p: [[101], [100]] },
  { out: { id: 21, count: 4 }, p: [[138], [100]] },

  // ============ SANDIK (8 Tahta halka -> 1 Sandık, 4 tahta türü) ============
  ...ALL_PLANKS.map((pl) => ({ out: { id: 27, count: 1 }, p: [[pl, pl, pl], [pl, 0, pl], [pl, pl, pl]] })),

  // ============ FIÇI (Barrel, MC 1.21.1: 6 Tahta + 2 Ahşap Basamak -> 1 Fıçı) ============
  ...PLANK_SLAB_PAIRS.map(([pl, sb]) => ({ out: { id: 217, count: 1 }, p: [[pl, sb, pl], [pl, 0, pl], [pl, sb, pl]] })),

  // ============ KAZMALAR (Tahta: 4 ahşap türü + Taş/Demir/Altın/Elmas) ============
  ...ALL_PLANKS.map((pl) => ({ out: { id: 110, count: 1 }, p: [[pl, pl, pl], [0, 100, 0], [0, 100, 0]] })),
  { out: { id: 111, count: 1 }, p: [[4, 4, 4], [0, 100, 0], [0, 100, 0]] },         // taş kazma
  { out: { id: 112, count: 1 }, p: [[102, 102, 102], [0, 100, 0], [0, 100, 0]] },   // demir kazma
  { out: { id: 113, count: 1 }, p: [[103, 103, 103], [0, 100, 0], [0, 100, 0]] },   // altın kazma
  { out: { id: 114, count: 1 }, p: [[104, 104, 104], [0, 100, 0], [0, 100, 0]] },   // elmas kazma

  // ============ KÜREKLER ============
  ...ALL_PLANKS.map((pl) => ({ out: { id: 115, count: 1 }, p: [[pl], [100], [100]] })),
  { out: { id: 116, count: 1 }, p: [[4], [100], [100]] },       // taş kürek
  { out: { id: 117, count: 1 }, p: [[102], [100], [100]] },     // demir kürek
  { out: { id: 118, count: 1 }, p: [[103], [100], [100]] },     // altın kürek
  { out: { id: 119, count: 1 }, p: [[104], [100], [100]] },     // elmas kürek

  // ============ BALTALAR (Sol & Sağ aynalanmış her iki MC yönü destekli!) ============
  ...ALL_PLANKS.flatMap((pl) => [
    { out: { id: 120, count: 1 }, p: [[pl, pl], [pl, 100], [0, 100]] },
    { out: { id: 120, count: 1 }, p: [[pl, pl], [100, pl], [100, 0]] },
  ]),
  ...[[4, 121], [102, 122], [103, 123], [104, 124]].flatMap(([m, outId]) => [
    { out: { id: outId, count: 1 }, p: [[m, m], [m, 100], [0, 100]] },
    { out: { id: outId, count: 1 }, p: [[m, m], [100, m], [100, 0]] },
  ]),

  // ============ KILIÇLAR ============
  ...ALL_PLANKS.map((pl) => ({ out: { id: 125, count: 1 }, p: [[pl], [pl], [100]] })),
  { out: { id: 126, count: 1 }, p: [[4], [4], [100]] },         // taş kılıç
  { out: { id: 127, count: 1 }, p: [[102], [102], [100]] },     // demir kılıç
  { out: { id: 128, count: 1 }, p: [[103], [103], [100]] },     // altın kılıç
  { out: { id: 129, count: 1 }, p: [[104], [104], [100]] },     // elmas kılıç

  // ============ FIRIN & KAPI & TAŞ TUĞLA & KAR BLOĞU ============
  { out: { id: 22, count: 1 }, p: [[4, 4, 4], [4, 0, 4], [4, 4, 4]] }, // 8 kırık taş -> fırın
  { out: { id: 62, count: 4 }, p: [[3, 3], [3, 3]] },                  // 4 taş -> 4 taş tuğla (MC 1.21.1)
  { out: { id: 19, count: 1 }, p: [[302, 302], [302, 302]] },          // 4 kartopu -> 1 kar bloğu (MC 1.21.1)
  // Kapılar: 6 aynı tür tahta -> 3 kapı (her tahta kendi kapısını üretir: meşe 25, huş 256, ladin 258, koyu meşe 260)
  ...[[7, 25], [66, 256], [69, 258], [179, 260]].map(([pl, dId]) => ({ out: { id: dId, count: 3 }, p: [[pl, pl], [pl, pl], [pl, pl]] })),

  // ============ MERDİVEN (Ladder, MC 1.21.1: 7 Çubuk H-deseni -> 3 Merdiven) ============
  { out: { id: 197, count: 3 }, p: [[100, 0, 100], [100, 100, 100], [100, 0, 100]] },

  // ============ ÇİTLER (4 Aynı Tahta + 2 Çubuk -> 3 Çit) & ÇİT KAPILARI (4 Çubuk + 2 Aynı Tahta -> 1 Kapı) ============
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

  // ============ KOVA (MC 1.21.1: 3 Demir Külçesi V-deseni) ============
  { out: { id: 139, count: 1 }, p: [[102, 0, 102], [0, 102, 0]] },

  // ============ ZIRH (MC 1.21.1: Demir, Altın, Elmas) ============
  { out: { id: 150, count: 1 }, p: [[102, 102, 102], [102, 0, 102]] },
  { out: { id: 154, count: 1 }, p: [[103, 103, 103], [103, 0, 103]] },
  { out: { id: 158, count: 1 }, p: [[104, 104, 104], [104, 0, 104]] },
  { out: { id: 151, count: 1 }, p: [[102, 0, 102], [102, 102, 102], [102, 102, 102]] },
  { out: { id: 155, count: 1 }, p: [[103, 0, 103], [103, 103, 103], [103, 103, 103]] },
  { out: { id: 159, count: 1 }, p: [[104, 0, 104], [104, 104, 104], [104, 104, 104]] },
  { out: { id: 152, count: 1 }, p: [[102, 102, 102], [102, 0, 102], [102, 0, 102]] },
  { out: { id: 156, count: 1 }, p: [[103, 103, 103], [103, 0, 103], [103, 0, 103]] },
  { out: { id: 160, count: 1 }, p: [[104, 104, 104], [104, 0, 104], [104, 0, 104]] },
  { out: { id: 153, count: 1 }, p: [[102, 0, 102], [102, 0, 102]] },
  { out: { id: 157, count: 1 }, p: [[103, 0, 103], [103, 0, 103]] },
  { out: { id: 161, count: 1 }, p: [[104, 0, 104], [104, 0, 104]] },

  // ============ ÇAKMAKTAŞI VE ÇELİK & TNT & MAKAS ============
  { out: { id: 131, count: 1 }, p: [[102, 0], [0, 130]] },
  { out: { id: 131, count: 1 }, p: [[0, 102], [130, 0]] },
  { out: { id: 131, count: 1 }, p: [[130, 0], [0, 102]] },
  { out: { id: 131, count: 1 }, p: [[0, 130], [102, 0]] },
  { out: { id: 64, count: 1 }, p: [[132, 8, 132], [8, 132, 8], [132, 8, 132]] },
  { out: { id: 142, count: 1 }, p: [[0, 102], [102, 0]] },
  { out: { id: 142, count: 1 }, p: [[102, 0], [0, 102]] },

  // ============ 16 RENK YATAK (3 aynı renk Yün üst sıra + 3 Tahta alt sıra -> 1 Yatak) ============
  ...BED_COLORS.flatMap((c, i) => ALL_PLANKS.map((pl) => ({
    out: { id: BED_FOOT_BY_COLOR[i], count: 1 }, p: [[c.wool, c.wool, c.wool], [pl, pl, pl]],
  }))),

  // ============ YARIM BASAMAKLAR (3 aynı blok -> 6 basamak) ============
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

  // ============ BLOK MERDİVENLER (6 aynı blok L-desen -> 4 merdiven) ============
  ...[
    [7, 186], [66, 192], [69, 193], [179, 194],
    [4, 187], [62, 188], [14, 189], [175, 195], [170, 196],
  ].flatMap(([m, outId]) => [
    { out: { id: outId, count: 4 }, p: [[m, 0, 0], [m, m, 0], [m, m, m]] },
    { out: { id: outId, count: 4 }, p: [[0, 0, m], [0, m, m], [m, m, m]] },
  ]),

  // ============ DERİ ZIRH (MC 1.21.1: Deri 225 -> 312..315) ============
  { out: { id: 312, count: 1 }, p: [[225, 225, 225], [225, 0, 225]] },
  { out: { id: 313, count: 1 }, p: [[225, 0, 225], [225, 225, 225], [225, 225, 225]] },
  { out: { id: 314, count: 1 }, p: [[225, 225, 225], [225, 0, 225], [225, 0, 225]] },
  { out: { id: 315, count: 1 }, p: [[225, 0, 225], [225, 0, 225]] },

  // ============ NETHERITE KÜLÇESİ & YÜKSELTME (MC 1.21.1) ============
  { out: { id: 317, count: 1 }, p: [[103, 98, 103], [98, 0, 98], [103, 98, 103]] },
  ...[
    [158, 318], // Elmas Miğfer -> Netherite Miğfer
    [159, 319], // Elmas Gömlek -> Netherite Göğüslük
    [160, 320], // Elmas Bacak -> Netherite Pantolon
    [161, 321], // Elmas Bot -> Netherite Bot
    [129, 322], // Elmas Kılıç -> Netherite Kılıç
    [114, 323], // Elmas Kazma -> Netherite Kazma
    [124, 324], // Elmas Balta -> Netherite Balta
    [119, 325], // Elmas Kürek -> Netherite Kürek
  ].flatMap(([diaId, nethId]) => [
    { out: { id: nethId, count: 1 }, p: [[diaId, 317]] },
    { out: { id: nethId, count: 1 }, p: [[317, diaId]] },
  ]),
  { out: { id: 326, count: 1 }, p: [[317, 317], [0, 100], [0, 100]] },
  { out: { id: 326, count: 1 }, p: [[317, 317], [100, 0], [100, 0]] },

  // ============ TABELALAR (MC 1.21.1: 6 aynı tür tahta + 1 çubuk -> 3 Tabela) ============
  ...[
    [7, 327],   // Meşe Tabelası
    [66, 328],  // Huş Tabelası
    [69, 329],  // Ladin Tabelası
    [179, 330], // Koyu Meşe Tabelası
  ].map(([plank, signId]) => ({
    out: { id: signId, count: 3 },
    p: [[plank, plank, plank], [plank, plank, plank], [0, 100, 0]],
  })),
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
  [317, 292], // 9 Netherite Külçesi -> Netherite Bloğu
  [337, 216], // 9 Buğday -> Saman Balyası (tersi 1 Saman Balyası -> 9 Buğday)
];
for (const [itemId, blockId] of COMPRESS_BLOCKS) {
  RECIPES.push({ out: { id: blockId, count: 1 }, p: [[itemId, itemId, itemId], [itemId, itemId, itemId], [itemId, itemId, itemId]] });
  RECIPES.push({ out: { id: itemId, count: 9 }, p: [[blockId]] });
}

// ===== MC 1.21.1 ÇAPA (HOE) TARİFLERİ, KEMİK TOZU & EKMEK =====
// 1 Kemik (221) -> 3 Kemik Tozu (336)
RECIPES.push({ out: { id: 336, count: 3 }, p: [[221]] });
// 3 Buğday (337) yatay -> 1 Ekmek (201)
RECIPES.push({ out: { id: 201, count: 1 }, p: [[337, 337, 337]] });
// Tahta / Taş / Demir / Altın / Elmas Çapa (2 malzeme + 2 çubuk, sol ve sağ yönlü)
const HOE_TIERS = [
  [7, 331], [66, 331], [69, 331], [179, 331], // 4 ahşap tahta -> Tahta Çapa
  [4, 332],   // Kırık Taş -> Taş Çapa
  [102, 333], // Demir Külçesi -> Demir Çapa
  [103, 334], // Altın Külçesi -> Altın Çapa
  [104, 335], // Elmas -> Elmas Çapa
];
for (const [mat, hoeId] of HOE_TIERS) {
  RECIPES.push({ out: { id: hoeId, count: 1 }, p: [[mat, mat], [0, 100], [0, 100]] });
  RECIPES.push({ out: { id: hoeId, count: 1 }, p: [[mat, mat], [100, 0], [100, 0]] });
}
// Elmas Çapa (335) + Netherite Külçesi (317) -> Netherite Çapa (326)
RECIPES.push({ out: { id: 326, count: 1 }, p: [[335, 317]] });
RECIPES.push({ out: { id: 326, count: 1 }, p: [[317, 335]] });

// ===== MC 1.21.1 KALKAN (339), YAY (364) VE OK (222) TARİFLERİ =====
// Kalkan: 6 Tahta + 1 Demir Külçesi (Y düzeni — tüm 4 ahşap türü)
for (const p of ALL_PLANKS) {
  RECIPES.push({ out: { id: 339, count: 1 }, p: [[p, 102, p], [p, p, p], [0, p, 0]] });
}
// Yay: 3 Çubuk (100) + 3 İp (223) (sol ve sağ simetrik D düzeni)
RECIPES.push({ out: { id: 364, count: 1 }, p: [[0, 100, 223], [100, 0, 223], [0, 100, 223]] });
RECIPES.push({ out: { id: 364, count: 1 }, p: [[223, 100, 0], [223, 0, 100], [223, 100, 0]] });
// Ok: 1 Çakmaktaşı (130) + 1 Çubuk (100) + 1 Tüy (226) -> 4 Ok (222)
RECIPES.push({ out: { id: 222, count: 4 }, p: [[130], [100], [226]] });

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
const PLANK_IDS = new Set(ALL_PLANKS);
const WOOD_SLAB_IDS = new Set(WOOD_SLABS);

// Karışık #minecraft:planks (yalnızca 4 gerçek tahta ID'si!) kabul eden MC 1.21.1 genel tarifler
function matchMixedPlankRecipe(n) {
  const h = n.length, w = n[0].length;
  const isP = (id) => PLANK_IDS.has(id);
  // 2 dikey karışık tahta -> 4 Çubuk
  if (h === 2 && w === 1 && isP(n[0][0]) && isP(n[1][0])) return { id: 100, count: 4 };
  // 2x2 karışık tahta -> 1 Çalışma Masası
  if (h === 2 && w === 2 && n.every((row) => row.every(isP))) return { id: 20, count: 1 };
  // 3x3 halka karışık tahta -> 1 Sandık
  if (h === 3 && w === 3 && n[1][1] === 0 &&
      isP(n[0][0]) && isP(n[0][1]) && isP(n[0][2]) &&
      isP(n[1][0]) && isP(n[1][2]) &&
      isP(n[2][0]) && isP(n[2][1]) && isP(n[2][2])) return { id: 27, count: 1 };
  // 3x3 Fıçı: yan sütunlar karışık tahta, üst-orta & alt-orta ahşap basamak, orta boş
  if (h === 3 && w === 3 && n[1][1] === 0 &&
      isP(n[0][0]) && WOOD_SLAB_IDS.has(n[0][1]) && isP(n[0][2]) &&
      isP(n[1][0]) && isP(n[1][2]) &&
      isP(n[2][0]) && WOOD_SLAB_IDS.has(n[2][1]) && isP(n[2][2])) return { id: 217, count: 1 };
  // Karışık tahta aletler (Kazma / Kürek / Balta / Kılıç)
  if (h === 3 && w === 3 && isP(n[0][0]) && isP(n[0][1]) && isP(n[0][2]) &&
      n[1][0] === 0 && n[1][1] === 100 && n[1][2] === 0 &&
      n[2][0] === 0 && n[2][1] === 100 && n[2][2] === 0) return { id: 110, count: 1 };
  if (h === 3 && w === 1 && isP(n[0][0]) && n[1][0] === 100 && n[2][0] === 100) return { id: 115, count: 1 };
  if (h === 3 && w === 1 && isP(n[0][0]) && isP(n[1][0]) && n[2][0] === 100) return { id: 125, count: 1 };
  if (h === 3 && w === 2 && isP(n[0][0]) && isP(n[0][1]) &&
      ((isP(n[1][0]) && n[1][1] === 100 && n[2][0] === 0 && n[2][1] === 100) ||
       (n[1][0] === 100 && isP(n[1][1]) && n[2][0] === 100 && n[2][1] === 0))) return { id: 120, count: 1 };
  // Karışık tahta Çapa (2 tahta + 2 çubuk)
  if (h === 3 && w === 2 && isP(n[0][0]) && isP(n[0][1]) &&
      ((n[1][0] === 0 && n[1][1] === 100 && n[2][0] === 0 && n[2][1] === 100) ||
       (n[1][0] === 100 && n[1][1] === 0 && n[2][0] === 100 && n[2][1] === 0))) return { id: 331, count: 1 };
  // Karışık tahta Kalkan (6 tahta + 1 demir külçesi)
  if (h === 3 && w === 3 && isP(n[0][0]) && n[0][1] === 102 && isP(n[0][2]) &&
      isP(n[1][0]) && isP(n[1][1]) && isP(n[1][2]) &&
      n[2][0] === 0 && isP(n[2][1]) && n[2][2] === 0) return { id: 339, count: 1 };
  return null;
}

export function matchRecipe(grid, size) {
  const n = normalize(grid, size);
  if (!n) return null;
  const key = JSON.stringify(n);
  for (const r of RECIPES) {
    if (JSON.stringify(r.p) === key) return r.out;
  }
  return matchMixedPlankRecipe(n);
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
