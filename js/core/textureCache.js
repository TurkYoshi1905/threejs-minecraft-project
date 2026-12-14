import * as THREE from 'three';

// Merkezi Texture & Image Önbelleği (Tekrar HTTP isteğini sıfırlar, GPU bellek paylaşımı sağlar).
const texMap = new Map();
const imgMap = new Map();
const loader = new THREE.TextureLoader();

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
