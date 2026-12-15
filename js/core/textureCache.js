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

  const tex = loader.load(clean);
  const f = opts.filter === 'linear' ? THREE.LinearFilter : THREE.NearestFilter;
  tex.magFilter = f;
  tex.minFilter = f;
  tex.generateMipmaps = false;
  if (opts.srgb !== false) tex.colorSpace = THREE.SRGBColorSpace;
  texMap.set(key, tex);
  return tex;
}

/**
 * Harici CORS-uyumlu skin/pelerin görselini tek seferde indirip DataURL olarak önbellekler.
 * @param {string} url
 * @returns {Promise<string|null>}
 */
export async function fetchCachedDataUrl(url) {
  if (!url) return null;
  if (url.startsWith('data:')) return url;
  if (dataUrlMap.has(url)) return dataUrlMap.get(url);
  const p = new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const c = document.createElement('canvas');
        c.width = img.naturalWidth || 64;
        c.height = img.naturalHeight || 64;
        const ctx = c.getContext('2d');
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(img, 0, 0);
        resolve(c.toDataURL('image/png'));
      } catch {
        resolve(url);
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
