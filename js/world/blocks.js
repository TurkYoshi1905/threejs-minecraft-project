// Blok kayıtları. ID'ler kalıcıdır (kayıt uyumluluğu için ASLA değiştirme, sadece ekle).
// 1-15 eski dünyayla uyumlu. 16+ yeni.
// blast = Minecraft 1.21.1 patlama dayanıklılığı (TNT patlaması buna göre bloğu yıkar/yıkamaz).

export const BLOCKS = {
  1:  { ad: 'Çim Blok', adEn: 'Grass Block',      top: 'grass_block_top',  side: 'grass_block_side', bottom: 'dirt', blast: 0.6 },
  2:  { ad: 'Toprak', adEn: 'Dirt',     all: 'dirt', blast: 0.5 },
  3:  { ad: 'Taş', adEn: 'Stone',        all: 'stone', blast: 6 },
  4:  { ad: 'Kırık Taş', adEn: 'Cobblestone',  all: 'cobblestone', blast: 6 },
  5:  { ad: 'Meşe Kütüğü', adEn: 'Oak Log', top: 'oak_log_top', side: 'oak_log', bottom: 'oak_log_top', blast: 2 },
  6:  { ad: 'Meşe Yaprakları', adEn: 'Oak Leaves',     all: 'oak_leaves', saydam: true, cutout: true, blast: 0.2 },
  7:  { ad: 'Meşe Tahtası', adEn: 'Oak Planks', all: 'oak_planks', blast: 2 },
  8:  { ad: 'Kum', adEn: 'Sand',        all: 'sand', blast: 0.5 },
  9:  { ad: 'Cam', adEn: 'Glass',        all: 'glass', saydam: true, transparent: true, blast: 0.3 },
  10: { ad: 'Ana kaya', adEn: 'Bedrock',   all: 'bedrock', blast: 3600000 },
  11: { ad: 'Kömür Cevheri', adEn: 'Coal Ore',  all: 'coal_ore', blast: 3 },
  12: { ad: 'Demir Cevheri', adEn: 'Iron Ore',  all: 'iron_ore', blast: 3 },
  13: { ad: 'Elmas Cevheri', adEn: 'Diamond Ore',  all: 'diamond_ore', blast: 3 },
  14: { ad: 'Tuğla', adEn: 'Bricks',      all: 'bricks', blast: 3 },
  15: { ad: 'Çakıl', adEn: 'Gravel',      all: 'gravel', blast: 0.6 },
  // --- Yeni (1.21 uyumu) ---
  16: { ad: 'Su', adEn: 'Water',         all: 'water_still', saydam: true, transparent: true, sivi: true, secilemez: true, blast: 100 },
  17: { ad: 'Derin Taş', adEn: 'Deepslate', all: 'deepslate', blast: 6 },
  18: { ad: 'Karlı Çimen', adEn: 'Snowy Grass Block', top: 'snow', side: 'grass_block_snow', bottom: 'dirt', blast: 0.6 },
  19: { ad: 'Kar Blok', adEn: 'Snow Block',  all: 'snow', blast: 0.2 },
  20: { ad: 'Çalışma Masası', adEn: 'Crafting Table', top: 'crafting_table_top', side: 'crafting_table_side', bottom: 'oak_planks', blast: 2.5 },
  21: { ad: 'Meşale', adEn: 'Torch', all: 'torch', saydam: true, isik: 14, cross: true, desteksiz: true, blast: 0 },
  22: { ad: 'Fırın', adEn: 'Furnace', top: 'furnace_top', side: 'furnace_side', front: 'furnace_front', bottom: 'furnace_top', furnace: true, blast: 3.5 },
  23: { ad: 'Altın Cevheri', adEn: 'Gold Ore', all: 'gold_ore', blast: 3 },
  24: { ad: 'Yanık Fırın', adEn: 'Lit Furnace', top: 'furnace_top', side: 'furnace_side', front: 'furnace_front_on', bottom: 'furnace_top', furnace: true, lit: true, blast: 3.5 },
  25: { ad: 'Meşe Kapı', adEn: 'Oak Door', all: 'oak_door_bottom', door: true, saydam: true, blast: 3 },
  26: { ad: 'Kapı Üstü', adEn: 'Door Top', all: 'oak_door_top', door: true, gizli: true, saydam: true, blast: 3 },
  27: { ad: 'Sandık', adEn: 'Chest', top: 'chest_top', topL: 'chest_top_l', topR: 'chest_top_r', side: 'chest_side',
        bottom: 'chest_bottom', bottomL: 'chest_bottom_l', bottomR: 'chest_bottom_r',
        front: 'chest_front', frontL: 'chest_front_l', frontR: 'chest_front_r',
        backL: 'chest_back_l', backR: 'chest_back_r', chest: true, saydam: true, blast: 2.5 },
  // --- Renkli Yünler (16 renk, Faithful 1.21.1) ---
  28: { ad: 'Beyaz Yün', adEn: 'White Wool', all: 'white_wool', blast: 0.8 },
  29: { ad: 'Turuncu Yün', adEn: 'Orange Wool', all: 'orange_wool', blast: 0.8 },
  30: { ad: 'Magenta Yün', adEn: 'Magenta Wool', all: 'magenta_wool', blast: 0.8 },
  31: { ad: 'Açık Mavi Yün', adEn: 'Light Blue Wool', all: 'light_blue_wool', blast: 0.8 },
  32: { ad: 'Sarı Yün', adEn: 'Yellow Wool', all: 'yellow_wool', blast: 0.8 },
  33: { ad: 'Lime Yün', adEn: 'Lime Wool', all: 'lime_wool', blast: 0.8 },
  34: { ad: 'Pembe Yün', adEn: 'Pink Wool', all: 'pink_wool', blast: 0.8 },
  35: { ad: 'Gri Yün', adEn: 'Gray Wool', all: 'gray_wool', blast: 0.8 },
  36: { ad: 'Açık Gri Yün', adEn: 'Light Gray Wool', all: 'light_gray_wool', blast: 0.8 },
  37: { ad: 'Cyan Yün', adEn: 'Cyan Wool', all: 'cyan_wool', blast: 0.8 },
  38: { ad: 'Mor Yün', adEn: 'Purple Wool', all: 'purple_wool', blast: 0.8 },
  39: { ad: 'Mavi Yün', adEn: 'Blue Wool', all: 'blue_wool', blast: 0.8 },
  40: { ad: 'Kahverengi Yün', adEn: 'Brown Wool', all: 'brown_wool', blast: 0.8 },
  41: { ad: 'Yeşil Yün', adEn: 'Green Wool', all: 'green_wool', blast: 0.8 },
  42: { ad: 'Kırmızı Yün', adEn: 'Red Wool', all: 'red_wool', blast: 0.8 },
  43: { ad: 'Siyah Yün', adEn: 'Black Wool', all: 'black_wool', blast: 0.8 },
  // --- Yeni Bloklar (20 adet) ---
  // Terrakota serisi: düz terracotta (siray/renksiz) = ID 44, sonra 16 renkli varyant = ID 45-60
  44: { ad: 'Terrakota', adEn: 'Terracotta', all: 'terracotta', blast: 0.8 },           // renksiz/siray terrakotta
  45: { ad: 'Beyaz Terrakota', adEn: 'White Terracotta', all: 'white_terracotta', blast: 0.8 },
  46: { ad: 'Turuncu Terrakota', adEn: 'Orange Terracotta', all: 'orange_terracotta', blast: 0.8 },
  47: { ad: 'Magenta Terrakota', adEn: 'Magenta Terracotta', all: 'magenta_terracotta', blast: 0.8 },
  48: { ad: 'Açık Mavi Terrakota', adEn: 'Light Blue Terracotta', all: 'light_blue_terracotta', blast: 0.8 },
  49: { ad: 'Sarı Terrakota', adEn: 'Yellow Terracotta', all: 'yellow_terracotta', blast: 0.8 },
  50: { ad: 'Lime Terrakota', adEn: 'Lime Terracotta', all: 'lime_terracotta', blast: 0.8 },
  51: { ad: 'Pembe Terrakota', adEn: 'Pink Terracotta', all: 'pink_terracotta', blast: 0.8 },
  52: { ad: 'Gri Terrakota', adEn: 'Gray Terracotta', all: 'gray_terracotta', blast: 0.8 },
  53: { ad: 'Açık Gri Terrakota', adEn: 'Light Gray Terracotta', all: 'light_gray_terracotta', blast: 0.8 },
  54: { ad: 'Cyan Terrakota', adEn: 'Cyan Terracotta', all: 'cyan_terracotta', blast: 0.8 },
  55: { ad: 'Mor Terrakota', adEn: 'Purple Terracotta', all: 'purple_terracotta', blast: 0.8 },
  56: { ad: 'Mavi Terrakota', adEn: 'Blue Terracotta', all: 'blue_terracotta', blast: 0.8 },
  57: { ad: 'Kahverengi Terrakota', adEn: 'Brown Terracotta', all: 'brown_terracotta', blast: 0.8 },
  58: { ad: 'Yeşil Terrakota', adEn: 'Green Terracotta', all: 'green_terracotta', blast: 0.8 },
  59: { ad: 'Kırmızı Terrakota', adEn: 'Red Terracotta', all: 'red_terracotta', blast: 0.8 },
  60: { ad: 'Siyah Terrakota', adEn: 'Black Terracotta', all: 'black_terracotta', blast: 0.8 },
  61: { ad: 'Beyaz Beton', adEn: 'White Concrete', all: 'white_concrete', blast: 1.8 },
  62: { ad: 'Taş Tuğla', adEn: 'Stone Bricks', all: 'stone_bricks', blast: 6 },
  63: { ad: 'Yosunlu Taş Tuğla', adEn: 'Mossy Stone Bricks', all: 'mossy_stone_bricks', blast: 6 },
  // --- TNT + Huş/Ladin seti (Faithful 1.21.1) ---
  64: { ad: 'TNT', adEn: 'TNT', top: 'tnt_top', side: 'tnt_side', bottom: 'tnt_bottom', blast: 0 },
  65: { ad: 'Huş Ağacı Kütüğü', adEn: 'Birch Log', top: 'birch_log_top', side: 'birch_log', bottom: 'birch_log_top', blast: 2 },
  66: { ad: 'Huş Tahtası', adEn: 'Birch Planks', all: 'birch_planks', blast: 2 },
  67: { ad: 'Huş Ağacı Yaprakları', adEn: 'Birch Leaves', all: 'birch_leaves', saydam: true, cutout: true, blast: 0.2 },
  68: { ad: 'Ladin Kütüğü', adEn: 'Spruce Log', top: 'spruce_log_top', side: 'spruce_log', bottom: 'spruce_log_top', blast: 2 },
  69: { ad: 'Ladin Tahtası', adEn: 'Spruce Planks', all: 'spruce_planks', blast: 2 },
  70: { ad: 'Ladin Yaprağı', adEn: 'Spruce Leaves', all: 'spruce_leaves', saydam: true, cutout: true, blast: 0.2 },
  // --- Maden Blokları ve Cevherler (Faithful 1.21.1) ---
  71: { ad: 'Kömür Bloku', adEn: 'Coal Block', all: 'coal_block', blast: 2.5 },
  72: { ad: 'Demir Bloku', adEn: 'Iron Block', all: 'iron_block', blast: 6 },
  73: { ad: 'Altın Bloku', adEn: 'Gold Block', all: 'gold_block', blast: 6 },
  74: { ad: 'Elmas Bloku', adEn: 'Diamond Block', all: 'diamond_block', blast: 6 },
  75: { ad: 'Lapis Lazuli Cevheri', adEn: 'Lapis Lazuli Ore', all: 'lapis_ore', blast: 3 },
  76: { ad: 'Lapis Lazuli Bloku', adEn: 'Lapis Lazuli Block', all: 'lapis_block', blast: 3 },
  77: { ad: 'Redstone Cevheri', adEn: 'Redstone Ore', all: 'redstone_ore', blast: 3 },
  78: { ad: 'Redstone Bloku', adEn: 'Redstone Block', all: 'redstone_block', blast: 6 },
  79: { ad: 'Zümrüt Cevheri', adEn: 'Emerald Ore', all: 'emerald_ore', blast: 3 },
  80: { ad: 'Zümrüt Bloku', adEn: 'Emerald Block', all: 'emerald_block', blast: 6 },
  81: { ad: 'Bakır Cevheri', adEn: 'Copper Ore', all: 'copper_ore', blast: 3 },
  82: { ad: 'Bakır Bloku', adEn: 'Copper Block', all: 'copper_block', blast: 6 },
  83: { ad: 'Ham Demir Bloku', adEn: 'Raw Iron Block', all: 'raw_iron_block', blast: 6 },
  84: { ad: 'Ham Altın Bloku', adEn: 'Raw Gold Block', all: 'raw_gold_block', blast: 6 },
  85: { ad: 'Ham Bakır Bloku', adEn: 'Raw Copper Block', all: 'raw_copper_block', blast: 6 },
  86: { ad: 'Ateş', adEn: 'Fire', all: 'fire_0', saydam: true, cutout: true, blast: 0, gizli: true, secilemez: true },
  // --- Sıvılar (MC 1.21.1) ---
  // 16 = su kaynağı, 87 = lav kaynağı, 88-94 = akan su (seviye 1..7), 95-97 = akan lav (seviye 1..3)
  87: { ad: 'Lav', adEn: 'Lava', all: 'lava_still', sivi: true, saydam: true, transparent: true, blast: 100, isik: 15, secilemez: true },
  88: { ad: 'Akış Suyu', adEn: 'Flowing Water', all: 'water_flow', sivi: true, saydam: true, transparent: true, blast: 100, secilemez: true, gizli: true },
  89: { ad: 'Akış Suyu', adEn: 'Flowing Water', all: 'water_flow', sivi: true, saydam: true, transparent: true, blast: 100, secilemez: true, gizli: true },
  90: { ad: 'Akış Suyu', adEn: 'Flowing Water', all: 'water_flow', sivi: true, saydam: true, transparent: true, blast: 100, secilemez: true, gizli: true },
  91: { ad: 'Akış Suyu', adEn: 'Flowing Water', all: 'water_flow', sivi: true, saydam: true, transparent: true, blast: 100, secilemez: true, gizli: true },
  92: { ad: 'Akış Suyu', adEn: 'Flowing Water', all: 'water_flow', sivi: true, saydam: true, transparent: true, blast: 100, secilemez: true, gizli: true },
  93: { ad: 'Akış Suyu', adEn: 'Flowing Water', all: 'water_flow', sivi: true, saydam: true, transparent: true, blast: 100, secilemez: true, gizli: true },
  94: { ad: 'Akış Suyu', adEn: 'Flowing Water', all: 'water_flow', sivi: true, saydam: true, transparent: true, blast: 100, secilemez: true, gizli: true },
  95: { ad: 'Akış Lavı', adEn: 'Flowing Lava', all: 'lava_flow', sivi: true, saydam: true, transparent: true, blast: 100, isik: 15, secilemez: true, gizli: true },
  96: { ad: 'Akış Lavı', adEn: 'Flowing Lava', all: 'lava_flow', sivi: true, saydam: true, transparent: true, blast: 100, isik: 15, secilemez: true, gizli: true },
  97: { ad: 'Akış Lavı', adEn: 'Flowing Lava', all: 'lava_flow', sivi: true, saydam: true, transparent: true, blast: 100, isik: 15, secilemez: true, gizli: true },
  // Obsidyen: lav kaynağı suya değdiğinde oluşur (MC)
  98: { ad: 'Obsidyen', adEn: 'Obsidian', all: 'obsidian', blast: 50 },
  // Kova bloğu: boş kova katı yüzeye sağ tıkla yerleştirilir (MC)
  99: { ad: 'Kova', adEn: 'Bucket', all: 'bucket', blast: 0.3, gizli: true },
  // --- Genişletilmiş Yarım Basamaklar (Slabs, ID 162-167) ---
  162: { ad: 'Huş Basamak', adEn: 'Birch Slab', all: 'birch_planks', slab: true, fullBlock: 66, saydam: true, blast: 2 },
  163: { ad: 'Ladin Basamak', adEn: 'Spruce Slab', all: 'spruce_planks', slab: true, fullBlock: 69, saydam: true, blast: 2 },
  164: { ad: 'Koyu Meşe Basamak', adEn: 'Dark Oak Slab', all: 'dark_oak_planks', slab: true, fullBlock: 179, saydam: true, blast: 2 },
  165: { ad: 'Taş Basamak', adEn: 'Stone Slab', all: 'stone', slab: true, fullBlock: 3, saydam: true, blast: 6 },
  166: { ad: 'Kuvars Basamak', adEn: 'Quartz Slab', all: 'quartz_block_top', slab: true, fullBlock: 175, saydam: true, blast: 0.8 },
  167: { ad: 'Cilalı Andezit Basamak', adEn: 'Polished Andesite Slab', all: 'polished_andesite', slab: true, fullBlock: 170, saydam: true, blast: 6 },
  // --- Komut Bloğu (Yalnızca /give ile alınabilir, yaratıcı envanterde gizli!) ---
  168: { ad: 'Komut Bloğu', adEn: 'Command Block', top: 'command_block_side', side: 'command_block_front', bottom: 'command_block_back', commandBlock: true, gizli: true, blast: 3600000 },
  // --- Yeni İnşa Blokları (Faithful 1.21.1, ID 170-181) ---
  170: { ad: 'Cilalı Andezit', adEn: 'Polished Andesite', all: 'polished_andesite', blast: 6 },
  171: { ad: 'Cilalı Diyorit', adEn: 'Polished Diorite', all: 'polished_diorite', blast: 6 },
  172: { ad: 'Cilalı Granit', adEn: 'Polished Granite', all: 'polished_granite', blast: 6 },
  173: { ad: 'Çatlak Taş Tuğla', adEn: 'Cracked Stone Bricks', all: 'cracked_stone_bricks', blast: 6 },
  174: { ad: 'Yontulmuş Taş Tuğla', adEn: 'Chiseled Stone Bricks', all: 'chiseled_stone_bricks', blast: 6 },
  175: { ad: 'Kuvars Bloğu', adEn: 'Quartz Block', top: 'quartz_block_top', side: 'quartz_block_side', bottom: 'quartz_block_top', blast: 0.8 },
  176: { ad: 'Işıktaşı', adEn: 'Glowstone', all: 'glowstone', isik: 15, blast: 0.3 },
  177: { ad: 'Kitaplık', adEn: 'Bookshelf', top: 'oak_planks', side: 'bookshelf', bottom: 'oak_planks', blast: 1.5 },
  178: { ad: 'Koyu Meşe Kütüğü', adEn: 'Dark Oak Log', top: 'dark_oak_log_top', side: 'dark_oak_log', bottom: 'dark_oak_log_top', blast: 2 },
  179: { ad: 'Koyu Meşe Tahtası', adEn: 'Dark Oak Planks', all: 'dark_oak_planks', blast: 2 },
  180: { ad: 'Yosun Bloğu', adEn: 'Moss Block', all: 'moss_block', blast: 0.1 },
  181: { ad: 'Deniz Feneri', adEn: 'Sea Lantern', all: 'sea_lantern', isik: 15, blast: 0.3 },
  // --- Yarım Basamaklar (Slabs, ID 182-185) ---
  182: { ad: 'Meşe Basamak', adEn: 'Oak Slab', all: 'oak_planks', slab: true, fullBlock: 7, saydam: true, blast: 2 },
  183: { ad: 'Kırık Taş Basamak', adEn: 'Cobblestone Slab', all: 'cobblestone', slab: true, fullBlock: 4, saydam: true, blast: 6 },
  184: { ad: 'Taş Tuğla Basamak', adEn: 'Stone Brick Slab', all: 'stone_bricks', slab: true, fullBlock: 62, saydam: true, blast: 6 },
  185: { ad: 'Tuğla Basamak', adEn: 'Brick Slab', all: 'bricks', slab: true, fullBlock: 14, saydam: true, blast: 6 },
  // --- Merdivenler (Stairs, ID 186-189) ---
  186: { ad: 'Meşe Merdiven', adEn: 'Oak Stairs', all: 'oak_planks', stair: true, saydam: true, blast: 2 },
  187: { ad: 'Kırık Taş Merdiven', adEn: 'Cobblestone Stairs', all: 'cobblestone', stair: true, saydam: true, blast: 6 },
  188: { ad: 'Taş Tuğla Merdiven', adEn: 'Stone Brick Stairs', all: 'stone_bricks', stair: true, saydam: true, blast: 6 },
  189: { ad: 'Tuğla Merdiven', adEn: 'Brick Stairs', all: 'bricks', stair: true, saydam: true, blast: 6 },
  // --- Kırmızı Yatak (Red Bed, ID 190-191) ---
  190: { ad: 'Kırmızı Yatak', adEn: 'Red Bed', all: 'bed_icon', bed: true, bedFoot: true, saydam: true, blast: 0.2 },
  191: { ad: 'Yatak Başlığı', adEn: 'Bed Head', all: 'bed_icon', bed: true, bedHead: true, gizli: true, saydam: true, blast: 0.2 },
  // --- Genişletilmiş Merdivenler (Stairs, ID 192-196) ---
  192: { ad: 'Huş Merdiven', adEn: 'Birch Stairs', all: 'birch_planks', stair: true, saydam: true, blast: 2 },
  193: { ad: 'Ladin Merdiven', adEn: 'Spruce Stairs', all: 'spruce_planks', stair: true, saydam: true, blast: 2 },
  194: { ad: 'Koyu Meşe Merdiven', adEn: 'Dark Oak Stairs', all: 'dark_oak_planks', stair: true, saydam: true, blast: 2 },
  195: { ad: 'Kuvars Merdiven', adEn: 'Quartz Stairs', all: 'quartz_block_top', stair: true, saydam: true, blast: 0.8 },
  196: { ad: 'Cilalı Andezit Merdiven', adEn: 'Polished Andesite Stairs', all: 'polished_andesite', stair: true, saydam: true, blast: 6 },
  // --- Merdiven (Ladder, ID 197) ---
  197: { ad: 'Merdiven', adEn: 'Ladder', all: 'ladder', ladder: true, saydam: true, cutout: true, desteksiz: true, blast: 0.4 },
  // --- Çitler (Fences, ID 143-146) — 4 Ahşap Türü ---
  143: { ad: 'Meşe Çit', adEn: 'Oak Fence', all: 'oak_planks', fence: true, saydam: true, blast: 3 },
  144: { ad: 'Huş Çit', adEn: 'Birch Fence', all: 'birch_planks', fence: true, saydam: true, blast: 3 },
  145: { ad: 'Ladin Çit', adEn: 'Spruce Fence', all: 'spruce_planks', fence: true, saydam: true, blast: 3 },
  146: { ad: 'Koyu Meşe Çit', adEn: 'Dark Oak Fence', all: 'dark_oak_planks', fence: true, saydam: true, blast: 3 },
  // --- Çit Kapıları (Fence Gates, ID 147-149, 169) — 4 Ahşap Türü ---
  147: { ad: 'Meşe Çit Kapısı', adEn: 'Oak Fence Gate', all: 'oak_planks', gate: true, saydam: true, blast: 3 },
  148: { ad: 'Huş Çit Kapısı', adEn: 'Birch Fence Gate', all: 'birch_planks', gate: true, saydam: true, blast: 3 },
  149: { ad: 'Ladin Çit Kapısı', adEn: 'Spruce Fence Gate', all: 'spruce_planks', gate: true, saydam: true, blast: 3 },
  169: { ad: 'Koyu Meşe Çit Kapısı', adEn: 'Dark Oak Fence Gate', all: 'dark_oak_planks', gate: true, saydam: true, blast: 3 },
  // --- 16 Renk Halı (Carpets, ID 241-255 + 219) ---
  241: { ad: 'Beyaz Halı', adEn: 'White Carpet', all: 'white_wool', carpet: true, saydam: true, blast: 0.1 },
  242: { ad: 'Turuncu Halı', adEn: 'Orange Carpet', all: 'orange_wool', carpet: true, saydam: true, blast: 0.1 },
  243: { ad: 'Magenta Halı', adEn: 'Magenta Carpet', all: 'magenta_wool', carpet: true, saydam: true, blast: 0.1 },
  244: { ad: 'Açık Mavi Halı', adEn: 'Light Blue Carpet', all: 'light_blue_wool', carpet: true, saydam: true, blast: 0.1 },
  245: { ad: 'Sarı Halı', adEn: 'Yellow Carpet', all: 'yellow_wool', carpet: true, saydam: true, blast: 0.1 },
  246: { ad: 'Lime Halı', adEn: 'Lime Carpet', all: 'lime_wool', carpet: true, saydam: true, blast: 0.1 },
  247: { ad: 'Pembe Halı', adEn: 'Pink Carpet', all: 'pink_wool', carpet: true, saydam: true, blast: 0.1 },
  248: { ad: 'Gri Halı', adEn: 'Gray Carpet', all: 'gray_wool', carpet: true, saydam: true, blast: 0.1 },
  249: { ad: 'Açık Gri Halı', adEn: 'Light Gray Carpet', all: 'light_gray_wool', carpet: true, saydam: true, blast: 0.1 },
  250: { ad: 'Cyan Halı', adEn: 'Cyan Carpet', all: 'cyan_wool', carpet: true, saydam: true, blast: 0.1 },
  251: { ad: 'Mor Halı', adEn: 'Purple Carpet', all: 'purple_wool', carpet: true, saydam: true, blast: 0.1 },
  252: { ad: 'Mavi Halı', adEn: 'Blue Carpet', all: 'blue_wool', carpet: true, saydam: true, blast: 0.1 },
  253: { ad: 'Kahverengi Halı', adEn: 'Brown Carpet', all: 'brown_wool', carpet: true, saydam: true, blast: 0.1 },
  254: { ad: 'Yeşil Halı', adEn: 'Green Carpet', all: 'green_wool', carpet: true, saydam: true, blast: 0.1 },
  255: { ad: 'Kırmızı Halı', adEn: 'Red Carpet', all: 'red_wool', carpet: true, saydam: true, blast: 0.1 },
  219: { ad: 'Siyah Halı', adEn: 'Black Carpet', all: 'black_wool', carpet: true, saydam: true, blast: 0.1 },
  // --- Bal Kabağı & Yeni MC 1.21.1 Blokları ---
  198: { ad: 'Bal Kabağı', adEn: 'Pumpkin', top: 'pumpkin_top', side: 'pumpkin_side', bottom: 'pumpkin_top', blast: 1 },
  199: { ad: 'Oyulmuş Bal Kabağı', adEn: 'Carved Pumpkin', top: 'pumpkin_top', side: 'pumpkin_side', front: 'carved_pumpkin', bottom: 'pumpkin_top', directional: true, blast: 1 },
  214: { ad: 'Balkabağı Feneri', adEn: 'Jack o Lantern', top: 'pumpkin_top', side: 'pumpkin_side', front: 'jack_o_lantern', bottom: 'pumpkin_top', directional: true, isik: 15, blast: 1 },
  215: { ad: 'Fener', adEn: 'Lantern', all: 'lantern', lantern: true, saydam: true, isik: 15, blast: 3.5 },
  216: { ad: 'Saman Balyası', adEn: 'Hay Bale', top: 'hay_block_top', side: 'hay_block_side', bottom: 'hay_block_top', hay: true, blast: 0.5 },
  217: { ad: 'Fıçı', adEn: 'Barrel', top: 'barrel_top', side: 'barrel_side', bottom: 'barrel_bottom', blast: 2.5 },
  218: { ad: 'Netherrack', adEn: 'Netherrack', all: 'netherrack', blast: 0.4 },
  229: { ad: 'Ağlayan Obsidyen', adEn: 'Crying Obsidian', all: 'crying_obsidian', isik: 10, blast: 50 },
  107: { ad: 'Ametist Bloğu', adEn: 'Amethyst Block', all: 'amethyst_block', blast: 1.5 },
  108: { ad: 'Demir Parmaklık', adEn: 'Iron Bars', all: 'iron_bars', bars: true, saydam: true, cutout: true, blast: 6 },
  // --- Tabela Bloğu (ID 109 — eşya hâli ITEMS 327-330; ahşap türü SignManager'da tutulur) ---
  109: { ad: 'Tabela', adEn: 'Sign', all: 'oak_planks', icon: 'oak_sign', sign: true, saydam: true, gizli: true, blast: 1 },
};

// --- 1.21.1 Yeni İçerikler (Uint16 ID alanı, 256+) ---
// Kapılar: huş 256/257, ladin 258/259, koyu meşe 260/261 (alt/üst). Meşe 25/26 korunur.
for (const [bot, wood, adTr, adEn] of [
  [256, 'birch', 'Huş Kapısı', 'Birch Door'],
  [258, 'spruce', 'Ladin Kapısı', 'Spruce Door'],
  [260, 'dark_oak', 'Koyu Meşe Kapısı', 'Dark Oak Door'],
]) {
  BLOCKS[bot] = { ad: adTr, adEn, all: `${wood}_door_bottom`, door: true, saydam: true, blast: 3, doorWood: wood };
  BLOCKS[bot + 1] = { ad: adTr + ' Üstü', adEn: adEn + ' Top', all: `${wood}_door_top`, door: true, gizli: true, saydam: true, blast: 3, doorWood: wood, doorTop: true };
}
BLOCKS[25].doorWood = 'oak';
BLOCKS[26].doorWood = 'oak'; BLOCKS[26].doorTop = true;

// 16 renk yatak: renk indeksi = yün bloğu sırası (28..43). Kırmızı mevcut 190/191'i korur;
// diğerleri ayak 262..276 / baş 277..291 (kırmızı hariç sırayla).
export const BED_COLORS = [
  { key: 'white', ad: 'Beyaz Yatak', adEn: 'White Bed', wool: 28 },
  { key: 'orange', ad: 'Turuncu Yatak', adEn: 'Orange Bed', wool: 29 },
  { key: 'magenta', ad: 'Magenta Yatak', adEn: 'Magenta Bed', wool: 30 },
  { key: 'light_blue', ad: 'Açık Mavi Yatak', adEn: 'Light Blue Bed', wool: 31 },
  { key: 'yellow', ad: 'Sarı Yatak', adEn: 'Yellow Bed', wool: 32 },
  { key: 'lime', ad: 'Lime Yatak', adEn: 'Lime Bed', wool: 33 },
  { key: 'pink', ad: 'Pembe Yatak', adEn: 'Pink Bed', wool: 34 },
  { key: 'gray', ad: 'Gri Yatak', adEn: 'Gray Bed', wool: 35 },
  { key: 'light_gray', ad: 'Açık Gri Yatak', adEn: 'Light Gray Bed', wool: 36 },
  { key: 'cyan', ad: 'Cyan Yatak', adEn: 'Cyan Bed', wool: 37 },
  { key: 'purple', ad: 'Mor Yatak', adEn: 'Purple Bed', wool: 38 },
  { key: 'blue', ad: 'Mavi Yatak', adEn: 'Blue Bed', wool: 39 },
  { key: 'brown', ad: 'Kahverengi Yatak', adEn: 'Brown Bed', wool: 40 },
  { key: 'green', ad: 'Yeşil Yatak', adEn: 'Green Bed', wool: 41 },
  { key: 'red', ad: 'Kırmızı Yatak', adEn: 'Red Bed', wool: 42 },
  { key: 'black', ad: 'Siyah Yatak', adEn: 'Black Bed', wool: 43 },
];
export const BED_FOOT_BY_COLOR = new Array(16).fill(0);
export const BED_HEAD_BY_COLOR = new Array(16).fill(0);
BED_FOOT_BY_COLOR[14] = 190; BED_HEAD_BY_COLOR[14] = 191;
{
  let n = 0;
  for (let ci = 0; ci < 16; ci++) {
    if (ci === 14) continue;
    const foot = 262 + n, head = 277 + n;
    BED_FOOT_BY_COLOR[ci] = foot; BED_HEAD_BY_COLOR[ci] = head;
    const c = BED_COLORS[ci];
    BLOCKS[foot] = { ad: c.ad, adEn: c.adEn, all: `bed_${c.key}_icon`, bed: true, bedFoot: true, bedColor: ci, saydam: true, blast: 0.2 };
    BLOCKS[head] = { ad: c.ad + ' Başlığı', adEn: c.adEn + ' Head', all: `bed_${c.key}_icon`, bed: true, bedHead: true, bedColor: ci, gizli: true, saydam: true, blast: 0.2 };
    n++;
  }
}
BLOCKS[190].bedColor = 14; BLOCKS[191].bedColor = 14;
export function bedColorOfBlock(id) {
  const b = BLOCKS[id];
  return b && b.bed ? (typeof b.bedColor === 'number' ? b.bedColor : 14) : -1;
}
export function bedFootIdOfColor(ci) { return BED_FOOT_BY_COLOR[ci & 15] || 190; }

// Netherite Bloğu (ID 292): 9 külçe <-> blok, yüksek patlama direnci (obsidyen deseni)
BLOCKS[292] = { ad: 'Netherite Bloğu', adEn: 'Block of Netherite', all: 'netherite_block', blast: 40 };

// ===== MC 1.21.1 TARIM, FİDAN & YABANİ ÇİMEN BLOKLARI (ID 293-299 & 340-363 — ITEMS ile 0 çakışma!) =====
BLOCKS[293] = { ad: 'Tarla Arazisi', adEn: 'Farmland', top: 'farmland', side: 'dirt', bottom: 'dirt', farmland: true, moist: false, saydam: true, blast: 0.6 };
BLOCKS[294] = { ad: 'Islak Tarla Arazisi', adEn: 'Moist Farmland', top: 'farmland_moist', side: 'dirt', bottom: 'dirt', farmland: true, moist: true, saydam: true, gizli: true, blast: 0.6 };
BLOCKS[295] = { ad: 'Yabani Çimen', adEn: 'Short Grass', all: 'short_grass', crossPlant: true, passable: true, saydam: true, cutout: true, blast: 0 };
BLOCKS[296] = { ad: 'Meşe Fidanı', adEn: 'Oak Sapling', all: 'oak_sapling', sapling: 'oak', crossPlant: true, passable: true, saydam: true, cutout: true, blast: 0 };
BLOCKS[297] = { ad: 'Huş Fidanı', adEn: 'Birch Sapling', all: 'birch_sapling', sapling: 'birch', crossPlant: true, passable: true, saydam: true, cutout: true, blast: 0 };
BLOCKS[298] = { ad: 'Ladin Fidanı', adEn: 'Spruce Sapling', all: 'spruce_sapling', sapling: 'spruce', crossPlant: true, passable: true, saydam: true, cutout: true, blast: 0 };
BLOCKS[299] = { ad: 'Koyu Meşe Fidanı', adEn: 'Dark Oak Sapling', all: 'dark_oak_sapling', sapling: 'dark_oak', crossPlant: true, passable: true, saydam: true, cutout: true, blast: 0 };

// Ekin Aşamaları (340-347 Buğday, 348-355 Havuç, 356-363 Patates — gizli, tohum/ürünle ekilir)
for (let s = 0; s <= 7; s++) {
  BLOCKS[340 + s] = { ad: 'Buğday Ekini', adEn: 'Wheat Crop', all: `wheat_stage${s}`, crop: 'wheat', stage: s, passable: true, saydam: true, cutout: true, gizli: true, blast: 0 };
  const cTex = s < 2 ? 0 : s < 4 ? 1 : s < 7 ? 2 : 3;
  BLOCKS[348 + s] = { ad: 'Havuç Ekini', adEn: 'Carrot Crop', all: `carrots_stage${cTex}`, crop: 'carrot', stage: s, passable: true, saydam: true, cutout: true, gizli: true, blast: 0 };
  BLOCKS[356 + s] = { ad: 'Patates Ekini', adEn: 'Potato Crop', all: `potatoes_stage${cTex}`, crop: 'potato', stage: s, passable: true, saydam: true, cutout: true, gizli: true, blast: 0 };
}

export function defaultKindOf(id) {
  return BLOCKS[id] ? 'block' : 'item';
}

export const HOTBAR_DEFAULT = [1, 2, 3, 4, 7, 5, 6, 8, 9, 14];

export function isOpaque(id) {
  if (!id) return false;
  const b = BLOCKS[id];
  if (!b) return true;
  return !b.saydam;
}

export function faceTextureName(id, dir, facing = 0, code = 0) {
  const b = BLOCKS[id];
  if (!b) return 'stone';
  if (b.all) return b.all;
  if (b.chest) {
    const face = code % 4, dbl = Math.floor(code / 4) % 3;
    const FDIR = ['pz', 'nz', 'px', 'nx'];
    const BDIR = ['nz', 'pz', 'nx', 'px'];
    if (dir === 'py') return dbl === 1 ? (b.topL || b.top) : dbl === 2 ? (b.topR || b.top) : b.top;
    if (dir === 'ny') return dbl === 1 ? (b.bottomL || b.bottom) : dbl === 2 ? (b.bottomR || b.bottom) : b.bottom;
    if (dir === (FDIR[face] || 'pz')) return dbl === 1 ? (b.frontL || b.front) : dbl === 2 ? (b.frontR || b.front) : b.front;
    if (dir === (BDIR[face] || 'nz')) return dbl === 1 ? (b.backL || b.side) : dbl === 2 ? (b.backR || b.side) : b.side;
    return b.side;
  }
  if (dir === 'py') return b.top;
  if (dir === 'ny') return b.bottom;
  if (b.furnace) {
    const FDIR = ['pz', 'nz', 'px', 'nx'];
    return dir === (FDIR[facing] || 'pz') ? (id === 24 ? 'furnace_front_on' : b.front) : b.side;
  }
  if (b.directional && b.front) {
    const FDIR = ['pz', 'nz', 'px', 'nx'];
    return dir === (FDIR[facing] || 'pz') ? b.front : b.side;
  }
  if (b.door) return b.all;
  return b.side;
}

// Kırma süreleri: EL ile saniye = MC sertlik x 1.5 (Wiki tablosu).
// Dogrusal alet: /hiz. Ornek: tas+demir kazma 2.25/6 = 0.375sn (MC ile ayni).
export const BREAK_TIME = {
  1: 0.9, 2: 0.75, 3: 2.25, 4: 3.0, 5: 3.0, 6: 0.3, 7: 3.0,
  8: 0.75, 9: 0.45, 10: Infinity, 11: 4.5, 12: 4.5, 13: 4.5,
  14: 3.0, 15: 0.9, 17: 4.5, 18: 0.9, 19: 0.3, 20: 3.75, 21: 0.05, 22: 5.25, 23: 4.5, 24: 5.25, 25: 4.5, 26: 4.5, 27: 3.75,
  // Yünler
  28: 0.3, 29: 0.3, 30: 0.3, 31: 0.3, 32: 0.3, 33: 0.3, 34: 0.3, 35: 0.3,
  36: 0.3, 37: 0.3, 38: 0.3, 39: 0.3, 40: 0.3, 41: 0.3, 42: 0.3, 43: 0.3,
  // Terrakotalar
  44: 0.7, 45: 0.7, 46: 0.7, 47: 0.7, 48: 0.7, 49: 0.7, 50: 0.7, 51: 0.7,
  52: 0.7, 53: 0.7, 54: 0.7, 55: 0.7, 56: 0.7, 57: 0.7, 58: 0.7, 59: 0.7,
  60: 0.7,
  // Beton ve taşı tuğla
  61: 0.9, 62: 1.5, 63: 1.5,
  // TNT (MC: sıfır sertlik, elle anında kırılır) + Huş/Ladin seti
  64: 0, 65: 3.0, 66: 3.0, 67: 0.3, 68: 3.0, 69: 3.0, 70: 0.3,
  // Maden blokları ve cevherler
  71: 7.5, 72: 7.5, 73: 4.5, 74: 7.5,
  75: 4.5, 76: 4.5, 77: 4.5, 78: 7.5, 79: 4.5, 80: 7.5, 81: 4.5, 82: 4.5,
  83: 4.5, 84: 4.5, 85: 4.5,
  86: 0, // ateş: elle kır, eşya düşmez
  87: 100, // lav: çıkarılamaz (kova ile alınır)
  88: 100, 89: 100, 90: 100, 91: 100, 92: 100, 93: 100, 94: 100, // akan su
  95: 100, 96: 100, 97: 100, // akan lav
  98: 75,  // obsidyen (MC sertlik 50 -> 75 sn)
  99: 0.45, // kova bloğu
  162: 3.0, 163: 3.0, 164: 3.0, 165: 2.25, 166: 1.2, 167: 2.25, 168: Infinity,
  170: 2.25, 171: 2.25, 172: 2.25, 173: 2.25, 174: 2.25, 175: 1.2,
  293: 0.9, 294: 0.9, 295: 0, 296: 0, 297: 0, 298: 0, 299: 0,
  340: 0, 341: 0, 342: 0, 343: 0, 344: 0, 345: 0, 346: 0, 347: 0,
  348: 0, 349: 0, 350: 0, 351: 0, 352: 0, 353: 0, 354: 0, 355: 0,
  356: 0, 357: 0, 358: 0, 359: 0, 360: 0, 361: 0, 362: 0, 363: 0,
  176: 0.45, 177: 2.25, 178: 3.0, 179: 3.0, 180: 0.15, 181: 0.45,
  182: 3.0, 183: 3.0, 184: 2.25, 185: 3.0,
  186: 3.0, 187: 3.0, 188: 2.25, 189: 3.0,
  190: 0.3, 191: 0.3,
  192: 3.0, 193: 3.0, 194: 3.0, 195: 1.2, 196: 2.25,
  197: 0.6,
  143: 3.0, 144: 3.0, 145: 3.0, 146: 3.0,
  147: 3.0, 148: 3.0, 149: 3.0, 169: 3.0,
  241: 0.15, 242: 0.15, 243: 0.15, 244: 0.15, 245: 0.15, 246: 0.15, 247: 0.15, 248: 0.15,
  249: 0.15, 250: 0.15, 251: 0.15, 252: 0.15, 253: 0.15, 254: 0.15, 255: 0.15, 219: 0.15,
  198: 1.5, 199: 1.5, 214: 1.5, 215: 3.5, 216: 0.75, 217: 3.75, 218: 0.6, 229: 75, 107: 2.25, 108: 5.0,
  109: 1.5,
  256: 4.5, 257: 4.5, 258: 4.5, 259: 4.5, 260: 4.5, 261: 4.5, // yeni kapılar (meşe ile aynı)
  292: 75, // Netherite bloğu (MC sertlik 50 -> obsidyen ile aynı)
};
for (let ci = 0; ci < 16; ci++) { BREAK_TIME[BED_FOOT_BY_COLOR[ci]] = 0.3; BREAK_TIME[BED_HEAD_BY_COLOR[ci]] = 0.3; }
