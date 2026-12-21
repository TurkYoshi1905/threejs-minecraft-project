// Eşyalar (blok değil): çubuk, hammaddeler, kazma/kürek/balta/kılıç.
// ID'ler 100+ (bloklarla çakışmaz). Slot: {kind:'block'|'item', id, count, dur?}
// Faithful 1.21.1 dokuları textures/ altında vendor edildi.
// 110-114 kazma, 115-119 kürek, 120-124 balta, 125-129 kılıç (ID'ler kalıcı).

export const ITEMS = {
  100: { ad: 'Sopa', adEn: 'Stick', tex: 'stick', max: 64 },
  101: { ad: 'Kömür', adEn: 'Coal', tex: 'coal', max: 64, fuel: 80 },
  102: { ad: 'Demir Külçesi', adEn: 'Iron Ingot', tex: 'iron_ingot', max: 64 },
  103: { ad: 'Altın Külçesi', adEn: 'Gold Ingot', tex: 'gold_ingot', max: 64 },
  104: { ad: 'Elmas', adEn: 'Diamond', tex: 'diamond', max: 64 },
  105: { ad: 'Ham Demir', adEn: 'Raw Iron', tex: 'raw_iron', max: 64 },
  106: { ad: 'Ham Altın', adEn: 'Raw Gold', tex: 'raw_gold', max: 64 },
  110: { ad: 'Tahta Kazma', adEn: 'Wooden Pickaxe', tex: 'wooden_pickaxe', tool: 'pickaxe', tier: 1, speed: 2, maxDur: 59, max: 1 },
  111: { ad: 'Taş Kazma', adEn: 'Stone Pickaxe', tex: 'stone_pickaxe', tool: 'pickaxe', tier: 2, speed: 4, maxDur: 131, max: 1 },
  112: { ad: 'Demir Kazma', adEn: 'Iron Pickaxe', tex: 'iron_pickaxe', tool: 'pickaxe', tier: 3, speed: 6, maxDur: 250, max: 1 },
  113: { ad: 'Altın Kazma', adEn: 'Golden Pickaxe', tex: 'golden_pickaxe', tool: 'pickaxe', tier: 1, speed: 12, maxDur: 32, max: 1 },
  114: { ad: 'Elmas Kazma', adEn: 'Diamond Pickaxe', tex: 'diamond_pickaxe', tool: 'pickaxe', tier: 4, speed: 8, maxDur: 1561, max: 1 },
  115: { ad: 'Tahta Kürek', adEn: 'Wooden Shovel', tex: 'wooden_shovel', tool: 'shovel', tier: 1, speed: 2, maxDur: 59, max: 1 },
  116: { ad: 'Taş Kürek', adEn: 'Stone Shovel', tex: 'stone_shovel', tool: 'shovel', tier: 2, speed: 4, maxDur: 131, max: 1 },
  117: { ad: 'Demir Kürek', adEn: 'Iron Shovel', tex: 'iron_shovel', tool: 'shovel', tier: 3, speed: 6, maxDur: 250, max: 1 },
  118: { ad: 'Altın Kürek', adEn: 'Golden Shovel', tex: 'golden_shovel', tool: 'shovel', tier: 1, speed: 12, maxDur: 32, max: 1 },
  119: { ad: 'Elmas Kürek', adEn: 'Diamond Shovel', tex: 'diamond_shovel', tool: 'shovel', tier: 4, speed: 8, maxDur: 1561, max: 1 },
  120: { ad: 'Tahta Balta', adEn: 'Wooden Axe', tex: 'wooden_axe', tool: 'axe', tier: 1, speed: 2, maxDur: 59, max: 1 },
  121: { ad: 'Taş Balta', adEn: 'Stone Axe', tex: 'stone_axe', tool: 'axe', tier: 2, speed: 4, maxDur: 131, max: 1 },
  122: { ad: 'Demir Balta', adEn: 'Iron Axe', tex: 'iron_axe', tool: 'axe', tier: 3, speed: 6, maxDur: 250, max: 1 },
  123: { ad: 'Altın Balta', adEn: 'Golden Axe', tex: 'golden_axe', tool: 'axe', tier: 1, speed: 12, maxDur: 32, max: 1 },
  124: { ad: 'Elmas Balta', adEn: 'Diamond Axe', tex: 'diamond_axe', tool: 'axe', tier: 4, speed: 8, maxDur: 1561, max: 1 },
  125: { ad: 'Tahta Kılıç', adEn: 'Wooden Sword', tex: 'wooden_sword', tool: 'sword', tier: 1, speed: 1.5, maxDur: 59, max: 1 },
  126: { ad: 'Taş Kılıç', adEn: 'Stone Sword', tex: 'stone_sword', tool: 'sword', tier: 2, speed: 1.5, maxDur: 131, max: 1 },
  127: { ad: 'Demir Kılıç', adEn: 'Iron Sword', tex: 'iron_sword', tool: 'sword', tier: 3, speed: 1.5, maxDur: 250, max: 1 },
  128: { ad: 'Altın Kılıç', adEn: 'Golden Sword', tex: 'golden_sword', tool: 'sword', tier: 1, speed: 1.5, maxDur: 32, max: 1 },
  129: { ad: 'Elmas Kılıç', adEn: 'Diamond Sword', tex: 'diamond_sword', tool: 'sword', tier: 4, speed: 1.5, maxDur: 1561, max: 1 },
  // --- Çakmak ve patlatma seti (MC 1.21.1) ---
  130: { ad: 'Çakmaktaşı', adEn: 'Flint', tex: 'flint', max: 64 },
  131: { ad: 'Çakmaktaşı ve Çelik', adEn: 'Flint and Steel', tex: 'flint_and_steel', tool: 'flintsteel', tier: 0, speed: 1, maxDur: 64, max: 1, neverWornByMining: true },
  132: { ad: 'Barut', adEn: 'Gunpowder', tex: 'gunpowder', max: 64 },
  // --- Maden/gem eşyaları (MC 1.21.1) ---
  133: { ad: 'Lapis Lazuli', adEn: 'Lapis Lazuli', tex: 'lapis_lazuli', max: 64 },
  134: { ad: 'Redstone', adEn: 'Redstone', tex: 'redstone', max: 64 },
  135: { ad: 'Zümrüt', adEn: 'Emerald', tex: 'emerald', max: 64 },
  136: { ad: 'Bakır Külçesi', adEn: 'Copper Ingot', tex: 'copper_ingot', max: 64 },
  137: { ad: 'Ham Bakır', adEn: 'Raw Copper', tex: 'raw_copper', max: 64 },
  // --- Odun kömürü (kütüklerin fırında pişirilmesi, MC 1.21.1) ---
  138: { ad: 'Odun Kömürü', adEn: 'Charcoal', tex: 'charcoal', max: 64, fuel: 80 },
  // --- Kovalar ---
  139: { ad: 'Kova', adEn: 'Bucket', tex: 'bucket', max: 1 },
  140: { ad: 'Su Kovası', adEn: 'Water Bucket', tex: 'water_bucket', max: 1 },
  141: { ad: 'Lav Kovası', adEn: 'Lava Bucket', tex: 'lava_bucket', max: 1, fuel: 80 },
  // --- Makas (Shears, MC 1.21.1) ---
  142: { ad: 'Makas', adEn: 'Shears', tex: 'shears', tool: 'shears', tier: 1, speed: 5, maxDur: 238, max: 1 },
  // --- Zırh: Demir ---
  150: { ad: 'Demir Miğfer', adEn: 'Iron Helmet', tex: 'iron_helmet', max: 1, armorPts: 2, armorSlot: 'head' },
  151: { ad: 'Demir Gömlek', adEn: 'Iron Chestplate', tex: 'iron_chestplate', max: 1, armorPts: 6, armorSlot: 'chest' },
  152: { ad: 'Demir Bacak', adEn: 'Iron Leggings', tex: 'iron_leggings', max: 1, armorPts: 5, armorSlot: 'legs' },
  153: { ad: 'Demir Bot', adEn: 'Iron Boots', tex: 'iron_boots', max: 1, armorPts: 2, armorSlot: 'feet' },
  // --- Zırh: Altın ---
  154: { ad: 'Altın Miğfer', adEn: 'Golden Helmet', tex: 'golden_helmet', max: 1, armorPts: 2, armorSlot: 'head' },
  155: { ad: 'Altın Gömlek', adEn: 'Golden Chestplate', tex: 'golden_chestplate', max: 1, armorPts: 5, armorSlot: 'chest' },
  156: { ad: 'Altın Bacak', adEn: 'Golden Leggings', tex: 'golden_leggings', max: 1, armorPts: 3, armorSlot: 'legs' },
  157: { ad: 'Altın Bot', adEn: 'Golden Boots', tex: 'golden_boots', max: 1, armorPts: 1, armorSlot: 'feet' },
  // --- Zırh: Elmas ---
  158: { ad: 'Elmas Miğfer', adEn: 'Diamond Helmet', tex: 'diamond_helmet', max: 1, armorPts: 3, armorSlot: 'head' },
  159: { ad: 'Elmas Gömlek', adEn: 'Diamond Chestplate', tex: 'diamond_chestplate', max: 1, armorPts: 8, armorSlot: 'chest' },
  160: { ad: 'Elmas Bacak', adEn: 'Diamond Leggings', tex: 'diamond_leggings', max: 1, armorPts: 6, armorSlot: 'legs' },
  161: { ad: 'Elmas Bot', adEn: 'Diamond Boots', tex: 'diamond_boots', max: 1, armorPts: 3, armorSlot: 'feet' },
  // --- Yemekler (id 200+, MC 1.21.1: hunger = açlık puanı, saturation = doygunluk) ---
  200: { ad: 'Elma', adEn: 'Apple', tex: 'apple', max: 64, food: { hunger: 4, saturation: 2.4 } },
  201: { ad: 'Ekmek', adEn: 'Bread', tex: 'bread', max: 64, food: { hunger: 5, saturation: 6.0 } },
  202: { ad: 'Pişmiş Dana', adEn: 'Cooked Beef', tex: 'cooked_beef', max: 64, food: { hunger: 8, saturation: 12.8 } },
  203: { ad: 'Pişmiş Domuz Pirzolası', adEn: 'Cooked Porkchop', tex: 'cooked_porkchop', max: 64, food: { hunger: 8, saturation: 12.8 } },
  204: { ad: 'Pişmiş Tavuk', adEn: 'Cooked Chicken', tex: 'cooked_chicken', max: 64, food: { hunger: 6, saturation: 7.2 } },
  205: { ad: 'Havuç', adEn: 'Carrot', tex: 'carrot', max: 64, food: { hunger: 3, saturation: 3.6 } },
  206: { ad: 'Patates', adEn: 'Potato', tex: 'potato', max: 64, food: { hunger: 1, saturation: 0.6 } },
  207: { ad: 'Fırın Patates', adEn: 'Baked Potato', tex: 'baked_potato', max: 64, food: { hunger: 5, saturation: 6.0 } },
  208: { ad: 'Kavun Dilimi', adEn: 'Melon Slice', tex: 'melon_slice', max: 64, food: { hunger: 2, saturation: 1.2 } },
  209: { ad: 'Kurabiye', adEn: 'Cookie', tex: 'cookie', max: 64, food: { hunger: 2, saturation: 0.4 } },
  210: { ad: 'Altın Elma', adEn: 'Golden Apple', tex: 'golden_apple', max: 64, food: { hunger: 4, saturation: 9.6 } },
  211: { ad: 'Çiğ Dana', adEn: 'Raw Beef', tex: 'beef', max: 64, food: { hunger: 3, saturation: 1.8 } },
  212: { ad: 'Çiğ Domuz Pirzolası', adEn: 'Raw Porkchop', tex: 'porkchop', max: 64, food: { hunger: 3, saturation: 1.8 } },
  213: { ad: 'Çiğ Tavuk', adEn: 'Raw Chicken', tex: 'chicken', max: 64, food: { hunger: 2, saturation: 1.2 } },
  // --- Mob Düşürmeleri (MC 1.21.1) ---
  220: { ad: 'Çürük Et', adEn: 'Rotten Flesh', tex: 'rotten_flesh', max: 64, food: { hunger: 4, saturation: 0.8 } },
  221: { ad: 'Kemik', adEn: 'Bone', tex: 'bone', max: 64 },
  222: { ad: 'Ok', adEn: 'Arrow', tex: 'arrow', max: 64 },
  223: { ad: 'İp', adEn: 'String', tex: 'string', max: 64 },
  224: { ad: 'Örümcek Gözü', adEn: 'Spider Eye', tex: 'spider_eye', max: 64, food: { hunger: 2, saturation: 3.2 } },
  // --- Hayvan Düşürmeleri ---
  225: { ad: 'Deri', adEn: 'Leather', tex: 'leather', max: 64 },
  226: { ad: 'Tüy', adEn: 'Feather', tex: 'feather', max: 64 },
  227: { ad: 'Çiğ Koyun Eti', adEn: 'Raw Mutton', tex: 'mutton', max: 64, food: { hunger: 2, saturation: 1.2 } },
  228: { ad: 'Pişmiş Koyun Eti', adEn: 'Cooked Mutton', tex: 'cooked_mutton', max: 64, food: { hunger: 6, saturation: 9.6 } },
  // --- Spawn Yumurtaları (Gerçek Faithful 1.21.5+ bireysel mob yumurtaları, ID 230-240) ---
  230: { ad: 'Zombi Yumurtası', adEn: 'Zombie Spawn Egg', tex: 'eggs/zombie_spawn_egg', max: 64, spawnMob: 'zombie' },
  231: { ad: 'İskelet Yumurtası', adEn: 'Skeleton Spawn Egg', tex: 'eggs/skeleton_spawn_egg', max: 64, spawnMob: 'skeleton' },
  232: { ad: 'Creeper Yumurtası', adEn: 'Creeper Spawn Egg', tex: 'eggs/creeper_spawn_egg', max: 64, spawnMob: 'creeper' },
  233: { ad: 'Örümcek Yumurtası', adEn: 'Spider Spawn Egg', tex: 'eggs/spider_spawn_egg', max: 64, spawnMob: 'spider' },
  234: { ad: 'Koyun Yumurtası', adEn: 'Sheep Spawn Egg', tex: 'eggs/sheep_spawn_egg', max: 64, spawnMob: 'sheep' },
  235: { ad: 'İnek Yumurtası', adEn: 'Cow Spawn Egg', tex: 'eggs/cow_spawn_egg', max: 64, spawnMob: 'cow' },
  236: { ad: 'Domuz Yumurtası', adEn: 'Pig Spawn Egg', tex: 'eggs/pig_spawn_egg', max: 64, spawnMob: 'pig' },
  237: { ad: 'Tavuk Yumurtası', adEn: 'Chicken Spawn Egg', tex: 'eggs/chicken_spawn_egg', max: 64, spawnMob: 'chicken' },
  238: { ad: 'Kurt Yumurtası', adEn: 'Wolf Spawn Egg', tex: 'eggs/wolf_spawn_egg', max: 64, spawnMob: 'wolf' },
  239: { ad: 'Tavşan Yumurtası', adEn: 'Rabbit Spawn Egg', tex: 'eggs/rabbit_spawn_egg', max: 64, spawnMob: 'rabbit' },
  240: { ad: 'Tilki Yumurtası', adEn: 'Fox Spawn Egg', tex: 'eggs/fox_spawn_egg', max: 64, spawnMob: 'fox' },
  // --- Yeni Eşyalar (ID 300-303) ---
  300: { ad: 'Ender İncisi', adEn: 'Ender Pearl', tex: 'ender_pearl', max: 16 },
  301: { ad: 'Slime Topu', adEn: 'Slimeball', tex: 'slime_ball', max: 64 },
  302: { ad: 'Kartopu', adEn: 'Snowball', tex: 'snowball', max: 16 },
  303: { ad: 'Bal Kabağı Tohumu', adEn: 'Pumpkin Seeds', tex: 'pumpkin_seeds', max: 64 },
  // --- Yeni Çağırma Yumurtaları (Golemler + 6 Yeni Mob, ID 304-311) ---
  304: { ad: 'Demir Golem Yumurtası', adEn: 'Iron Golem Spawn Egg', tex: 'eggs/iron_golem_spawn_egg', max: 64, spawnMob: 'iron_golem' },
  305: { ad: 'Kar Golemi Yumurtası', adEn: 'Snow Golem Spawn Egg', tex: 'eggs/snow_golem_spawn_egg', max: 64, spawnMob: 'snow_golem' },
  306: { ad: 'At Yumurtası', adEn: 'Horse Spawn Egg', tex: 'eggs/horse_spawn_egg', max: 64, spawnMob: 'horse' },
  307: { ad: 'Arı Yumurtası', adEn: 'Bee Spawn Egg', tex: 'eggs/bee_spawn_egg', max: 64, spawnMob: 'bee' },
  308: { ad: 'Köylü Yumurtası', adEn: 'Villager Spawn Egg', tex: 'eggs/villager_spawn_egg', max: 64, spawnMob: 'villager' },
  309: { ad: 'Enderman Yumurtası', adEn: 'Enderman Spawn Egg', tex: 'eggs/enderman_spawn_egg', max: 64, spawnMob: 'enderman' },
  310: { ad: 'Slime Yumurtası', adEn: 'Slime Spawn Egg', tex: 'eggs/slime_spawn_egg', max: 64, spawnMob: 'slime' },
  311: { ad: 'Boğulmuş Yumurtası', adEn: 'Drowned Spawn Egg', tex: 'eggs/drowned_spawn_egg', max: 64, spawnMob: 'drowned' },
  // --- Zırh: Deri (MC 1.21.1, ID 312-315) ---
  312: { ad: 'Deri Kask', adEn: 'Leather Cap', tex: 'leather_helmet', max: 1, armorPts: 1, maxDur: 55, armorSlot: 'head' },
  313: { ad: 'Deri Göğüslük', adEn: 'Leather Tunic', tex: 'leather_chestplate', max: 1, armorPts: 3, maxDur: 80, armorSlot: 'chest' },
  314: { ad: 'Deri Pantolon', adEn: 'Leather Pants', tex: 'leather_leggings', max: 1, armorPts: 2, maxDur: 75, armorSlot: 'legs' },
  315: { ad: 'Deri Bot', adEn: 'Leather Boots', tex: 'leather_boots', max: 1, armorPts: 1, maxDur: 65, armorSlot: 'feet' },
  // --- Netherite Külçesi, Zırh ve Aletler (MC 1.21.1, ID 317-326) ---
  317: { ad: 'Netherite Külçesi', adEn: 'Netherite Ingot', tex: 'netherite_ingot', max: 64 },
  318: { ad: 'Netherite Miğfer', adEn: 'Netherite Helmet', tex: 'netherite_helmet', max: 1, armorPts: 3, toughness: 3, kbRes: 0.1, maxDur: 407, armorSlot: 'head' },
  319: { ad: 'Netherite Göğüslük', adEn: 'Netherite Chestplate', tex: 'netherite_chestplate', max: 1, armorPts: 8, toughness: 3, kbRes: 0.1, maxDur: 592, armorSlot: 'chest' },
  320: { ad: 'Netherite Pantolon', adEn: 'Netherite Leggings', tex: 'netherite_leggings', max: 1, armorPts: 6, toughness: 3, kbRes: 0.1, maxDur: 555, armorSlot: 'legs' },
  321: { ad: 'Netherite Bot', adEn: 'Netherite Boots', tex: 'netherite_boots', max: 1, armorPts: 3, toughness: 3, kbRes: 0.1, maxDur: 481, armorSlot: 'feet' },
  322: { ad: 'Netherite Kılıç', adEn: 'Netherite Sword', tex: 'netherite_sword', tool: 'sword', tier: 5, speed: 1.5, damage: 8, maxDur: 2031, max: 1 },
  323: { ad: 'Netherite Kazma', adEn: 'Netherite Pickaxe', tex: 'netherite_pickaxe', tool: 'pickaxe', tier: 5, speed: 9, damage: 6, maxDur: 2031, max: 1 },
  324: { ad: 'Netherite Balta', adEn: 'Netherite Axe', tex: 'netherite_axe', tool: 'axe', tier: 5, speed: 9, damage: 10, maxDur: 2031, max: 1 },
  325: { ad: 'Netherite Kürek', adEn: 'Netherite Shovel', tex: 'netherite_shovel', tool: 'shovel', tier: 5, speed: 9, damage: 6.5, maxDur: 2031, max: 1 },
  326: { ad: 'Netherite Çapa', adEn: 'Netherite Hoe', tex: 'netherite_hoe', tool: 'hoe', tier: 5, speed: 9, damage: 1, maxDur: 2031, max: 1 },
  // --- Tabelalar (Signs — MC 1.21.1 gerçek Faithful 1.21.1 eşya ikonları, ID 327-330) ---
  327: { ad: 'Meşe Tabelası', adEn: 'Oak Sign', tex: 'oak_sign', max: 16, signWood: 'oak' },
  328: { ad: 'Huş Tabelası', adEn: 'Birch Sign', tex: 'birch_sign', max: 16, signWood: 'birch' },
  329: { ad: 'Ladin Tabelası', adEn: 'Spruce Sign', tex: 'spruce_sign', max: 16, signWood: 'spruce' },
  330: { ad: 'Koyu Meşe Tabelası', adEn: 'Dark Oak Sign', tex: 'dark_oak_sign', max: 16, signWood: 'dark_oak' },
  // --- Çapalar (Hoe Seti — MC 1.21.1, ID 331-335; 326 Netherite Çapa zaten mevcut) ---
  331: { ad: 'Tahta Çapa', adEn: 'Wooden Hoe', tex: 'wooden_hoe', tool: 'hoe', tier: 1, speed: 2, damage: 1, maxDur: 59, max: 1 },
  332: { ad: 'Taş Çapa', adEn: 'Stone Hoe', tex: 'stone_hoe', tool: 'hoe', tier: 2, speed: 4, damage: 1, maxDur: 131, max: 1 },
  333: { ad: 'Demir Çapa', adEn: 'Iron Hoe', tex: 'iron_hoe', tool: 'hoe', tier: 3, speed: 6, damage: 1, maxDur: 250, max: 1 },
  334: { ad: 'Altın Çapa', adEn: 'Golden Hoe', tex: 'golden_hoe', tool: 'hoe', tier: 1, speed: 12, damage: 1, maxDur: 32, max: 1 },
  335: { ad: 'Elmas Çapa', adEn: 'Diamond Hoe', tex: 'diamond_hoe', tool: 'hoe', tier: 4, speed: 8, damage: 1, maxDur: 1561, max: 1 },
  // --- Tarım Eşyaları (Kemik Tozu, Buğday, Buğday Tohumu — ID 336-338) ---
  336: { ad: 'Kemik Tozu', adEn: 'Bone Meal', tex: 'bone_meal', max: 64 },
  337: { ad: 'Buğday', adEn: 'Wheat', tex: 'wheat', max: 64 },
  338: { ad: 'Buğday Tohumu', adEn: 'Wheat Seeds', tex: 'wheat_seeds', max: 64, plantsCrop: 'wheat' },
  // --- Savaş Ekipmanları: Kalkan (339) & Yay (364) (MC 1.21.1) ---
  339: { ad: 'Kalkan', adEn: 'Shield', tex: 'shield_icon', tool: 'shield', maxDur: 336, max: 1, neverWornByMining: true },
  364: { ad: 'Yay', adEn: 'Bow', tex: 'bow', tool: 'bow', maxDur: 384, max: 1, neverWornByMining: true },
};

export const ARMOR_SLOTS = ['head', 'chest', 'legs', 'feet'];

// MC 1.21.1 benzeri: zırh puanı başına %4 azalma, maksimum %80
// (Düşme hasarı dahil her hasar türü damage() içinde buna göre azaltılır)
export function armorReduction(points) {
  return Math.min(0.80, points * 0.04);
}

// Düşük seviyeli zırh dayanıklılığı
export function isTool(id) {
  return !!ITEMS[id]?.tool;
}

// Blok -> hangi alet gerekir (MC basitleştirmesi).
// required: null = el ile düşer. Kazma/kürek/balta/kılıç şart olanlarda el ile uzun + drop yok.
// soft: doğru alet hızlandırır ama el ile de düşer (toprak/kum/odun gibi).
// minTier: 1 tahta/altın, 2 taş, 3 demir, 4 elmas.
export const HARVEST = {
  1:  { tool: 'shovel', minTier: 1, soft: true }, // çim (toprak düşer, breakInstant'ta)
  2:  { tool: 'shovel', minTier: 1, soft: true }, // toprak
  3:  { tool: 'pickaxe', minTier: 1 }, // taş
  4:  { tool: 'pickaxe', minTier: 1 }, // kırma taş
  6:  { tool: 'sword', minTier: 1, neverDrop: true }, // yaprak: hızlı kırılır ama bir şey düşürmez
  8:  { tool: 'shovel', minTier: 1, soft: true }, // kum
  9:  { noDrop: true }, // cam: MC'de ipeksi dokunuşsuz düşürmez
  10: { tool: 'pickaxe', minTier: 1, never: true }, // anakaya survival'da asla
  11: { tool: 'pickaxe', minTier: 1, dropItem: 101 }, // kömür cevheri -> kömür eşyası
  12: { tool: 'pickaxe', minTier: 2, dropItem: 105 }, // demir cevheri -> ham demir (fırında külçeye pişer)
  13: { tool: 'pickaxe', minTier: 3, dropItem: 104 }, // elmas cevheri -> elmas
  23: { tool: 'pickaxe', minTier: 3, dropItem: 106 }, // altın cevheri -> ham altın (fırında külçeye pişer)
  // Yeni cevherler: lapis taş kazma, redstone/zümrüt demir kazma, bakır taş kazma (MC)
  75: { tool: 'pickaxe', minTier: 2, dropItem: 133 }, // lapis lazuli cevheri -> lapis
  77: { tool: 'pickaxe', minTier: 3, dropItem: 134 }, // redstone cevheri -> redstone
  79: { tool: 'pickaxe', minTier: 3, dropItem: 135 }, // zümrüt cevheri -> zümrüt
  81: { tool: 'pickaxe', minTier: 2, dropItem: 137 }, // bakır cevheri -> ham bakır
  14: { tool: 'pickaxe', minTier: 1 },
  15: { tool: 'shovel', minTier: 1, soft: true }, // çakıl
  17: { tool: 'pickaxe', minTier: 1 }, // derin kayrak
  18: { tool: 'shovel', minTier: 1, soft: true }, // karlı çim (toprak düşer)
  20: { tool: 'axe', minTier: 1, soft: true },    // masa
  22: { tool: 'pickaxe', minTier: 1 }, // fırın
  24: { tool: 'pickaxe', minTier: 1 }, // yanık fırın (sönmüşle aynı)
  5:  { tool: 'axe', minTier: 1, soft: true },
  7:  { tool: 'axe', minTier: 1, soft: true },
  25: { tool: 'axe', minTier: 1, soft: true }, // kapı alt
  26: { tool: 'axe', minTier: 1, soft: true }, // kapı üst
  // TNT (64): hasar tablosunda yok -> her aletle/elle anında kırılır, kendisi düşer (MC)
  // Ateş (86): hiçbir durumda eşya düşmez (blok olarak envantere giremez; MC paritesi)
  86: { noDrop: true },
  // Huş/Ladin seti (meşe ile aynı kurallar)
  65: { tool: 'axe', minTier: 1, soft: true },
  66: { tool: 'axe', minTier: 1, soft: true },
  67: { tool: 'sword', minTier: 1, neverDrop: true },
  68: { tool: 'axe', minTier: 1, soft: true },
  69: { tool: 'axe', minTier: 1, soft: true },
  70: { tool: 'sword', minTier: 1, neverDrop: true },
};

// El ile kırınca 5x yavaş + drop yok (sert bloklarda). Doğru alet Tier yetmezse de drop yok.
// soft: 1.5x yavaş ama düşer. neverDrop (yaprak): her zaman düşürmez.
// Yeni kapılar meşe ile aynı kural; Netherite bloğu demir+ kazma ister (düşer).
for (const id of [256, 257, 258, 259, 260, 261]) HARVEST[id] = { tool: 'axe', minTier: 1, soft: true };
HARVEST[292] = { tool: 'pickaxe', minTier: 3 };

export function breakInfo(blockId, heldItemId) {
  const h = HARVEST[blockId];
  if (!h) return { timeMult: 1, drops: true };
  if (h.noDrop) return { timeMult: 1, drops: false }; // cam gibi: hızlı kırılır ama düşürmez
  if (h.neverDrop) return { timeMult: heldItemId && ITEMS[heldItemId]?.tool === 'sword' ? 1 / (ITEMS[heldItemId].speed || 1) : 1, drops: false };
  const held = heldItemId ? ITEMS[heldItemId] : null;
  const correct = held && held.tool === h.tool && held.tier >= (h.minTier || 1);
  if (h.never) return { timeMult: 1, drops: false, never: true };
  if (correct) return { timeMult: 1 / held.speed, drops: true, tool: held };
  // yanlış alet / el: yumuşaklarda düşer, sertlerde düşürmez
  if (h.soft) return { timeMult: 1.0, drops: true }; // alet istemeyen blok: yanlis alet = el hizi (MC)
  return { timeMult: 10 / 3, drops: false }; // alet isteyen blokta el/yantis: sertlik x 5sn (MC birebir)
}

// Yakıt süreleri (sn, MC: kömür 80, odun kömürü 80, odun/kütük 15, tahta 15, çubuk 5)
export const FUEL_TIME = {
  101: 80, // kömür eşyası
  138: 80, // odun kömürü
  100: 5,  // çubuk
};
// Blok yakıtlar blok id ile (envanterde blok olarak durur)
export const FUEL_BLOCK_TIME = {
  5: 15, // kütük
  7: 15, // tahta
  65: 15, // huş kütük
  66: 15, // huş tahta
  68: 15, // ladin kütük
  69: 15, // ladin tahta
};

// Eritme tarifleri: girdi blok id -> {outItem, time}
export const SMELT = {
  12: { out: 105, time: 10 }, // demir cevheri -> ham demir (MC'de fırın hamı pişirir; cevher bloğu da kabul)
  23: { out: 106, time: 10 }, // altın cevheri -> ham altın
  11: { out: 101, time: 10 }, // kömür cevheri -> kömür
  // Kütükler -> Odun Kömürü (MC 1.21.1: kütük pişirilince charcoal düşer, kömür DEĞİL)
  5:  { out: 138, time: 10 }, // meşe kütüğü -> odun kömürü
  65: { out: 138, time: 10 }, // huş kütüğü -> odun kömürü
  68: { out: 138, time: 10 }, // ladin kütüğü -> odun kömürü
  4:  { out: 3, outKind: 'block', time: 10 }, // kırık taş -> taş (MC)
  8:  { out: 9, outKind: 'block', time: 10 }, // kum -> cam
  81: { out: 137, time: 10 }, // bakır cevheri -> ham bakır
};

// Eritme tarifleri (eşya girdiler): ham -> külçe (MC) + çiğ yemekler -> pişmiş
export const SMELT_ITEM = {
  105: { out: 102, time: 10 }, // ham demir -> demir külçe
  106: { out: 103, time: 10 }, // ham altın -> altın külçe
  137: { out: 136, time: 10 }, // ham bakır -> bakır külçe
  // Çiğ yemekler -> pişmiş yemekler (MC)
  211: { out: 202, time: 10 }, // çiğ dana -> pişmiş dana
  212: { out: 203, time: 10 }, // çiğ domuz -> pişmiş domuz pirzolası
  213: { out: 204, time: 10 }, // çiğ tavuk -> pişmiş tavuk
  227: { out: 228, time: 10 }, // çiğ koyun eti -> pişmiş koyun eti
  206: { out: 207, time: 10 }, // patates -> fırın patates
};
