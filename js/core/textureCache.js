import * as THREE from 'three';

// Merkezi Texture & Image Önbelleği (Tekrar HTTP isteğini sıfırlar, GPU bellek paylaşımı sağlar).
const texMap = new Map();
const imgMap = new Map();
const dataUrlMap = new Map();
const loader = new THREE.TextureLoader();
loader.setCrossOrigin('anonymous');

/**
 * Aynı yol için tek bir THREE.Texture örneği döner (NearestFilter + sRGB).
 * @param {string} path
 * @param {{ filter?: number, srgb?: boolean }} [opts]
 */
export function getCachedTexture(path, opts = {}) {
  const clean = path || 'textures/stone.png';
  const key = `${clean}|${opts.filter || 'near'}|${opts.srgb === false ? 0 : 1}`;
  if (texMap.has(key)) return texMap.get(key);

  const f = opts.filter === 'linear' ? THREE.LinearFilter : THREE.NearestFilter;
  let tex;
  if (clean.startsWith('data:image/')) {
    const img = new Image();
    tex = new THREE.Texture(img);
    tex.magFilter = f;
    tex.minFilter = f;
    tex.generateMipmaps = false;
    if (opts.srgb !== false) tex.colorSpace = THREE.SRGBColorSpace;
    img.onload = () => { tex.needsUpdate = true; };
    img.src = clean;
  } else {
    tex = loader.load(clean);
    tex.magFilter = f;
    tex.minFilter = f;
    tex.generateMipmaps = false;
    if (opts.srgb !== false) tex.colorSpace = THREE.SRGBColorSpace;
  }
  texMap.set(key, tex);
  return tex;
}

// Tek-renk opak bölgeyi (ör. Notch gibi eski 64x32 skinlerde siyah #000000 şapka arka planı) temizler.
function stripSolidOpaqueRegion(ctx, rx, ry, rw, rh) {
  try {
    const imgData = ctx.getImageData(rx, ry, rw, rh);
    const d = imgData.data;
    if (d.length < 4) return;
    const r0 = d[0], g0 = d[1], b0 = d[2], a0 = d[3];
    if (a0 < 250) return; // zaten şeffaflık içeriyor -> gerçek şapka/overlay!
    for (let i = 4; i < d.length; i += 4) {
      if (d[i + 3] < 250) return; // şeffaf piksel var -> gerçek katman
      if (Math.abs(d[i] - r0) > 2 || Math.abs(d[i + 1] - g0) > 2 || Math.abs(d[i + 2] - b0) > 2) return;
    }
    // Tüm bölge tek renk ve tamamen opak (eski MC skin formatı artığı) -> temizle!
    ctx.clearRect(rx, ry, rw, rh);
  } catch {}
}

// Yatay aynalanmış kopyalama (64x32 -> 64x64 sol kol/bacak dönüşümü için)
function drawFlippedX(ctx, src, sx, sy, sw, sh, dx, dy) {
  ctx.save();
  ctx.translate(dx + sw, dy);
  ctx.scale(-1, 1);
  ctx.drawImage(src, sx, sy, sw, sh, 0, 0, sw, sh);
  ctx.restore();
}

/**
 * Herhangi bir HTMLImageElement skinini gerçek Minecraft 1.21.1 64x64 formatına normalize eder:
 * - Eski 64x32 skinlerde sol kol/bacak yüz bazlı aynalanarak 64x64'e yükseltilir.
 * - Eski skinlerde şapka/overlay bölgesindeki tek-renk opak (siyah) arka plan temizlenir.
 * @param {HTMLImageElement} img
 * @returns {HTMLCanvasElement}
 */
export function normalizeSkinCanvas(img) {
  const iw = img.naturalWidth || img.width || 64;
  const ih = img.naturalHeight || img.height || 64;
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingEnabled = false;

  if (iw === 64 && ih === 32) {
    // Legacy 64x32 -> Modern 64x64 MC 1.21.1 dönüşümü
    ctx.drawImage(img, 0, 0, 64, 32, 0, 0, 64, 32);
    // Sol bacak (16, 48): sağ bacaktan (0, 16) yüz bazlı aynalayarak kopyala
    drawFlippedX(ctx, img, 4, 16, 4, 4, 20, 48);  // üst
    drawFlippedX(ctx, img, 8, 16, 4, 4, 24, 48);  // alt
    drawFlippedX(ctx, img, 0, 20, 4, 12, 24, 52); // dış -> sağ yan
    drawFlippedX(ctx, img, 4, 20, 4, 12, 20, 52); // ön
    drawFlippedX(ctx, img, 8, 20, 4, 12, 16, 52); // iç -> sol yan
    drawFlippedX(ctx, img, 12, 20, 4, 12, 28, 52); // arka
    // Sol kol (32, 48): sağ koldan (40, 16) yüz bazlı aynalayarak kopyala
    drawFlippedX(ctx, img, 44, 16, 4, 4, 36, 48);  // üst
    drawFlippedX(ctx, img, 48, 16, 4, 4, 40, 48);  // alt
    drawFlippedX(ctx, img, 40, 20, 4, 12, 40, 52); // dış -> sağ yan
    drawFlippedX(ctx, img, 44, 20, 4, 12, 36, 52); // ön
    drawFlippedX(ctx, img, 48, 20, 4, 12, 32, 52); // iç -> sol yan
    drawFlippedX(ctx, img, 52, 20, 4, 12, 44, 52); // arka
    // Eski 64x32 skinlerde şapka bölgesi (32..63, 0..15) düz siyah opaksa temizle!
    stripSolidOpaqueRegion(ctx, 32, 0, 32, 16);
  } else {
    // Modern 64x64 (veya HD 128x128 -> 64x64 keskin ölçek)
    ctx.drawImage(img, 0, 0, iw, ih, 0, 0, 64, 64);
    stripSolidOpaqueRegion(ctx, 32, 0, 32, 16);
    stripSolidOpaqueRegion(ctx, 16, 32, 24, 16); // jacket
    stripSolidOpaqueRegion(ctx, 40, 32, 16, 16); // right sleeve
    stripSolidOpaqueRegion(ctx, 48, 48, 16, 16); // left sleeve
    stripSolidOpaqueRegion(ctx, 0, 32, 16, 16);  // right pant
    stripSolidOpaqueRegion(ctx, 0, 48, 16, 16);  // left pant
  }
  return c;
}

/**
 * Yerel veya DataURL bir skin görüntüsünü normalize edilmiş 64x64 DataURL'ye dönüştürür.
 * @param {string} urlOrDataUrl
 * @returns {Promise<string|null>}
 */
export async function normalizeSkinDataUrl(urlOrDataUrl) {
  if (!urlOrDataUrl) return null;
  const cacheKey = `norm64:${urlOrDataUrl}`;
  if (dataUrlMap.has(cacheKey)) return dataUrlMap.get(cacheKey);
  const p = new Promise((resolve) => {
    const img = new Image();
    if (!urlOrDataUrl.startsWith('data:')) img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const c = normalizeSkinCanvas(img);
        resolve(c.toDataURL('image/png'));
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = urlOrDataUrl;
  });
  dataUrlMap.set(cacheKey, p);
  return p;
}

/**
 * Herhangi bir skin URL/DataURL'sinden piksel-keskin 64x64 kafa (8x8 yüz + 8x8 şapka) önizlemesi üretir.
 * @param {string} skinUrlOrDataUrl
 * @returns {Promise<string|null>}
 */
export async function extractHeadThumbDataUrl(skinUrlOrDataUrl) {
  if (!skinUrlOrDataUrl) return null;
  const cacheKey = `headthumb:${skinUrlOrDataUrl}`;
  if (dataUrlMap.has(cacheKey)) return dataUrlMap.get(cacheKey);
  const p = (async () => {
    const normUrl = await normalizeSkinDataUrl(skinUrlOrDataUrl);
    if (!normUrl) return null;
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        try {
          const out = document.createElement('canvas');
          out.width = 64;
          out.height = 64;
          const ctx = out.getContext('2d');
          ctx.imageSmoothingEnabled = false;
          // 1) Taban yüz (8, 8, 8, 8) -> merkeze hafif boşluklu (4, 4, 56, 56) çiz ki şapka taşması kesilmesin
          ctx.drawImage(img, 8, 8, 8, 8, 4, 4, 56, 56);
          // 2) Şapka/Overlay katmanı (40, 8, 8, 8) -> tam (0, 0, 64, 64) üstüne bindir
          ctx.drawImage(img, 40, 8, 8, 8, 0, 0, 64, 64);
          resolve(out.toDataURL('image/png'));
        } catch {
          resolve(null);
        }
      };
      img.onerror = () => resolve(null);
      img.src = normUrl;
    });
  })();
  dataUrlMap.set(cacheKey, p);
  return p;
}

/**
 * Harici CORS-uyumlu skin/pelerin görselini tek seferde indirip DataURL olarak önbellekler.
 * Eski 64x32 Minecraft skinlerini otomatik olarak modern 64x64 MC 1.21.1 formatına dönüştürür!
 * @param {string} url
 * @param {{ normalizeSkin64?: boolean }} [opts]
 * @returns {Promise<string|null>}
 */
export async function fetchCachedDataUrl(url, opts = {}) {
  if (!url) return null;
  if (opts.normalizeSkin64) return normalizeSkinDataUrl(url);
  if (url.startsWith('data:')) return url;
  if (dataUrlMap.has(url)) return dataUrlMap.get(url);
  const p = new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const iw = img.naturalWidth || 64;
        const ih = img.naturalHeight || 64;
        const c = document.createElement('canvas');
        c.width = iw; c.height = ih;
        const ctx = c.getContext('2d');
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(img, 0, 0);
        resolve(c.toDataURL('image/png'));
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = url;
  });
  dataUrlMap.set(url, p);
  return p;
}

/**
 * Aynı yol için tek bir Promise<HTMLImageElement|null> döner (atlas ve canvas ikonları için).
 * @param {string} path
 */
export function getCachedImage(path) {
  const clean = path || 'textures/stone.png';
  if (imgMap.has(clean)) return imgMap.get(clean);
  const p = new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = clean;
  });
  imgMap.set(clean, p);
  return p;
}

export function getTextureCacheStats() {
  return { textures: texMap.size, images: imgMap.size };
}
