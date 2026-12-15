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

/**
 * Harici CORS-uyumlu skin/pelerin görselini tek seferde indirip DataURL olarak önbellekler.
 * Eski 64x32 Minecraft skinlerini otomatik olarak modern 64x64 MC 1.21.1 formatına dönüştürür!
 * @param {string} url
 * @param {{ normalizeSkin64?: boolean }} [opts]
 * @returns {Promise<string|null>}
 */
export async function fetchCachedDataUrl(url, opts = {}) {
  if (!url) return null;
  if (url.startsWith('data:')) return url;
  const cacheKey = opts.normalizeSkin64 ? `skin64:${url}` : url;
  if (dataUrlMap.has(cacheKey)) return dataUrlMap.get(cacheKey);
  const p = new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const iw = img.naturalWidth || 64;
        const ih = img.naturalHeight || 64;
        const c = document.createElement('canvas');
        if (opts.normalizeSkin64 && iw === 64 && ih === 32) {
          // Legacy 64x32 -> Modern 64x64 MC skin dönüşümü (sol kol & sol bacak kopyalanır, siyahlık sıfır!)
          c.width = 64; c.height = 64;
          const ctx = c.getContext('2d');
          ctx.imageSmoothingEnabled = false;
          ctx.drawImage(img, 0, 0);
          ctx.drawImage(img, 0, 16, 16, 16, 16, 48, 16, 16);  // sağ bacak -> sol bacak
          ctx.drawImage(img, 40, 16, 16, 16, 32, 48, 16, 16); // sağ kol -> sol kol
        } else {
          c.width = iw; c.height = ih;
          const ctx = c.getContext('2d');
          ctx.imageSmoothingEnabled = false;
          ctx.drawImage(img, 0, 0);
        }
        resolve(c.toDataURL('image/png'));
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = url;
  });
  dataUrlMap.set(cacheKey, p);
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
