import * as THREE from 'three';
import {
  buildPlayerModel,
  getActiveSkinUrl,
  getCapeState,
  getActiveCapeUrl,
  setSkinPreset,
  setCustomSkinDataUrl,
  setActiveCape,
  CAPE_CATALOG,
  generateCapeDataUrl,
} from '../core/skins.js';
import { fetchCachedDataUrl } from '../core/textureCache.js';

const FAV_KEY = 'mc_store_favorites_v1';

// Skin Kataloğu: CORS-uyumlu Minotar/MC-Heads API + yerel/prosedürel yedek destekli
const SKIN_CATALOG = [
  { id: 'steve', name: 'Steve (Klasik)', cat: 'Klasik', local: 'textures/entity/steve.png', preset: 'steve' },
  { id: 'alex', name: 'Alex (İnce Kol)', cat: 'Klasik', local: 'textures/entity/alex.png', preset: 'alex', slim: true },
  { id: 'technoblade', name: 'Technoblade', cat: 'Efsanevi', nick: 'Technoblade' },
  { id: 'dream', name: 'Dream', cat: 'PvP', nick: 'Dream' },
  { id: 'notch', name: 'Notch', cat: 'Efsanevi', nick: 'Notch' },
  { id: 'jeb', name: 'Jeb_', cat: 'Efsanevi', nick: 'jeb_' },
  { id: 'herobrine', name: 'Herobrine', cat: 'Mob', nick: 'MHF_Herobrine' },
  { id: 'enderman', name: 'Enderman', cat: 'Mob', nick: 'MHF_Enderman' },
  { id: 'creeper', name: 'Creeper', cat: 'Mob', nick: 'MHF_Creeper' },
  { id: 'skeleton', name: 'İskelet', cat: 'Mob', nick: 'MHF_Skeleton' },
  { id: 'golem', name: 'Demir Golem', cat: 'Mob', nick: 'MHF_Golem' },
  { id: 'blaze', name: 'Blaze', cat: 'Mob', nick: 'MHF_Blaze' },
  { id: 'pvper_knight', name: 'Zümrüt Şövalye', cat: 'PvP', nick: 'Sapnap' },
  { id: 'pvper_flame', name: 'Alev Savaşçısı', cat: 'PvP', nick: 'fruitberries' },
  { id: 'pvper_ice', name: 'Buz Suikastçısı', cat: 'PvP', nick: 'Illumina' },
  { id: 'estetik_sakura', name: 'Sakura Gezgini', cat: 'Estetik', nick: 'LDShadowLady', slim: true },
  { id: 'estetik_astro', name: 'Kozmik Kaşif', cat: 'Estetik', nick: 'Grian' },
  { id: 'estetik_mumbo', name: 'Kızıltaş Ustası', cat: 'Klasik', nick: 'MumboJumbo' },
];

const CATEGORIES = ['Tümü', 'Favoriler', 'Klasik', 'PvP', 'Mob', 'Estetik', 'Efsanevi'];

function loadFavorites() {
  try {
    const raw = JSON.parse(localStorage.getItem(FAV_KEY) || '{}');
    return { skins: new Set(raw.skins || []), capes: new Set(raw.capes || []) };
  } catch {
    return { skins: new Set(), capes: new Set() };
  }
}

function saveFavorites(favs) {
  try {
    localStorage.setItem(FAV_KEY, JSON.stringify({
      skins: [...favs.skins],
      capes: [...favs.capes],
    }));
  } catch {}
}

function skinApiUrl(item) {
  if (item.local) return item.local;
  return `https://mc-heads.net/skin/${encodeURIComponent(item.nick)}`;
}

function skinFallbackUrl(item) {
  if (item.local) return item.local;
  return `https://minotar.net/skin/${encodeURIComponent(item.nick)}`;
}

function skinHeadThumbUrl(item) {
  if (item.local) return item.local;
  return `https://mc-heads.net/avatar/${encodeURIComponent(item.nick)}/64`;
}

async function resolveSkin64(item) {
  if (item.local) return item.local;
  let dataUrl = await fetchCachedDataUrl(skinApiUrl(item), { normalizeSkin64: true });
  if (!dataUrl) dataUrl = await fetchCachedDataUrl(skinFallbackUrl(item), { normalizeSkin64: true });
  return dataUrl;
}

let modalEl = null;
let previewState = null;

function destroyPreview() {
  if (!previewState) return;
  try {
    cancelAnimationFrame(previewState.raf);
    previewState.model?.dispose?.();
    previewState.renderer?.dispose?.();
  } catch {}
  previewState = null;
}

export function openSkinStoreModal(onApplied) {
  if (modalEl) {
    modalEl.classList.remove('hidden');
    return;
  }

  const favs = loadFavorites();
  let activeTab = 'skins'; // 'skins' | 'capes'
  let activeCat = 'Tümü';
  let searchQuery = '';
  let selectedSkin = SKIN_CATALOG[0];
  let selectedCape = CAPE_CATALOG.find((c) => c.id === getCapeState().id) || CAPE_CATALOG[0];
  let walkPreview = true;
  let yaw = 0.42;
  let dragging = false;
  let lastX = 0;

  modalEl = document.createElement('div');
  modalEl.id = 'skinStoreModal';
  modalEl.className = 'skin-store-overlay';
  modalEl.innerHTML = `
    <div class="skin-store-dialog" role="dialog" aria-modal="true" aria-label="Skin ve Pelerin Mağazası">
      <div class="ss-header">
        <div class="ss-title-wrap">
          <span class="ss-title-badge">MC 1.21.1</span>
          <h2 class="ss-title">Skin &amp; Pelerin Mağazası</h2>
        </div>
        <div class="ss-tabs">
          <button type="button" class="ss-tab active" data-tab="skins">Skinler</button>
          <button type="button" class="ss-tab" data-tab="capes">Pelerinler</button>
        </div>
        <button type="button" class="ss-close-btn" id="ssCloseBtn" title="Kapat">✕</button>
      </div>

      <div class="ss-toolbar">
        <div class="ss-cats" id="ssCats"></div>
        <input type="text" id="ssSearch" class="ss-search" placeholder="Skin veya pelerin ara..." autocomplete="off" />
      </div>

      <div class="ss-body">
        <div class="ss-grid-wrap">
          <div class="ss-grid" id="ssGrid"></div>
        </div>
        <div class="ss-preview-col">
          <div class="ss-preview-stage" id="ssPreviewStage"></div>
          <div class="ss-preview-controls">
            <button type="button" class="ss-mini-btn active" id="ssWalkToggle">Yürüyüş: Açık</button>
            <button type="button" class="ss-mini-btn" id="ssFlipBtn">↻ Çevir</button>
          </div>
          <div class="ss-selected-info">
            <div class="ss-selected-name" id="ssSelName">Steve (Klasik)</div>
            <div class="ss-selected-meta" id="ssSelMeta">Kategori: Klasik</div>
          </div>
          <div class="ss-apply-stack">
            <button type="button" class="mc-btn green ss-apply-btn" id="ssApplyBtn">Oyundaki Skinime Aktar</button>
            <button type="button" class="mc-btn ss-remove-cape-btn hidden" id="ssRemoveCapeBtn">Pelerini Kaldır</button>
          </div>
          <div class="ss-status" id="ssStatus"></div>
        </div>
      </div>
    </div>
  `;
  document.body.appendChild(modalEl);

  const elCats = modalEl.querySelector('#ssCats');
  const elGrid = modalEl.querySelector('#ssGrid');
  const elSearch = modalEl.querySelector('#ssSearch');
  const elStage = modalEl.querySelector('#ssPreviewStage');
  const elSelName = modalEl.querySelector('#ssSelName');
  const elSelMeta = modalEl.querySelector('#ssSelMeta');
  const elApplyBtn = modalEl.querySelector('#ssApplyBtn');
  const elRemoveCapeBtn = modalEl.querySelector('#ssRemoveCapeBtn');
  const elWalkToggle = modalEl.querySelector('#ssWalkToggle');
  const elFlipBtn = modalEl.querySelector('#ssFlipBtn');
  const elStatus = modalEl.querySelector('#ssStatus');

  const closeModal = () => {
    destroyPreview();
    if (modalEl) {
      modalEl.remove();
      modalEl = null;
    }
  };
  modalEl.querySelector('#ssCloseBtn').onclick = closeModal;
  modalEl.addEventListener('click', (e) => {
    if (e.target === modalEl) closeModal();
  });

  // 3D Canlı Önizleme Kurulumu
  const initPreview = () => {
    destroyPreview();
    elStage.innerHTML = '';
    const w = 230, h = 270;
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, w / h, 0.1, 20);
    camera.position.set(0, 1.05, 3.6);
    camera.lookAt(0, 0.92, 0);

    const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: false });
    renderer.setSize(w, h);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    elStage.appendChild(renderer.domElement);

    scene.add(new THREE.AmbientLight(0xffffff, 0.88));
    const dir = new THREE.DirectionalLight(0xffffff, 0.72);
    dir.position.set(2, 4, 3);
    scene.add(dir);

    const model = buildPlayerModel(getActiveSkinUrl());
    model.setCape(getActiveCapeUrl());
    scene.add(model.root);

    let phase = 0;
    let lastT = performance.now();
    const tick = (now) => {
      if (!previewState) return;
      const dt = Math.min(0.05, (now - lastT) / 1000);
      lastT = now;
      model.root.rotation.y = yaw;
      if (walkPreview) {
        phase += dt * 4.2;
        const sw = Math.sin(phase) * 0.55;
        model.parts.leftLeg.rotation.x = sw;
        model.parts.rightLeg.rotation.x = -sw;
        model.parts.leftArm.rotation.x = -sw * 0.75;
        model.parts.rightArm.rotation.x = sw * 0.75;
        if (model.parts.cape?.visible) {
          model.parts.cape.rotation.x = 0.28 + Math.sin(phase * 2) * 0.06;
        }
      } else {
        model.parts.leftLeg.rotation.x = 0;
        model.parts.rightLeg.rotation.x = 0;
        model.parts.leftArm.rotation.x = 0;
        model.parts.rightArm.rotation.x = 0;
        if (model.parts.cape?.visible) {
          model.parts.cape.rotation.x = 0.10;
        }
      }
      renderer.render(scene, camera);
      previewState.raf = requestAnimationFrame(tick);
    };

    previewState = { scene, camera, renderer, model, raf: 0 };
    previewState.raf = requestAnimationFrame(tick);

    renderer.domElement.style.cursor = 'grab';
    renderer.domElement.addEventListener('pointerdown', (e) => {
      dragging = true;
      lastX = e.clientX;
      renderer.domElement.style.cursor = 'grabbing';
      try { renderer.domElement.setPointerCapture(e.pointerId); } catch {}
    });
    renderer.domElement.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      yaw += (e.clientX - lastX) * 0.014;
      lastX = e.clientX;
    });
    const endDrag = () => {
      dragging = false;
      renderer.domElement.style.cursor = 'grab';
    };
    renderer.domElement.addEventListener('pointerup', endDrag);
    renderer.domElement.addEventListener('pointercancel', endDrag);
  };

  const updatePreviewSelection = async () => {
    if (!previewState) return;
    elStatus.textContent = '';
    if (activeTab === 'skins') {
      elSelName.textContent = selectedSkin.name;
      elSelMeta.textContent = `Kategori: ${selectedSkin.cat}`;
      elApplyBtn.textContent = 'Oyundaki Skinime Aktar';
      elRemoveCapeBtn.classList.add('hidden');
      const cached = await resolveSkin64(selectedSkin);
      if (previewState?.model) {
        previewState.model.setSkin(cached || 'textures/entity/steve.png');
        previewState.model.setCape(getActiveCapeUrl());
      }
    } else {
      elSelName.textContent = selectedCape.name;
      elSelMeta.textContent = `Kategori: ${selectedCape.cat} • 3D Pelerin`;
      elApplyBtn.textContent = 'Oyundaki Pelerinime Aktar';
      elRemoveCapeBtn.classList.remove('hidden');
      if (previewState?.model) {
        previewState.model.setSkin(getActiveSkinUrl());
        previewState.model.setCape(generateCapeDataUrl(selectedCape.id));
      }
    }
  };

  const renderCategories = () => {
    elCats.innerHTML = '';
    for (const cat of CATEGORIES) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'ss-cat-pill' + (activeCat === cat ? ' active' : '');
      b.textContent = cat === 'Favoriler' ? '★ Favoriler' : cat;
      b.onclick = () => {
        activeCat = cat;
        renderCategories();
        renderGrid();
      };
      elCats.appendChild(b);
    }
  };

  const renderGrid = () => {
    elGrid.innerHTML = '';
    const q = searchQuery.trim().toLowerCase();
    const list = activeTab === 'skins' ? SKIN_CATALOG : CAPE_CATALOG;
    const favSet = activeTab === 'skins' ? favs.skins : favs.capes;

    const filtered = list.filter((item) => {
      if (activeCat === 'Favoriler' && !favSet.has(item.id)) return false;
      if (activeCat !== 'Tümü' && activeCat !== 'Favoriler' && item.cat !== activeCat) return false;
      if (q && !item.name.toLowerCase().includes(q) && !item.cat.toLowerCase().includes(q) && !(item.nick || '').toLowerCase().includes(q)) return false;
      return true;
    });

    // Canlı Minecraft Kullanıcı Adı Araması: aranan isim katalogda yoksa doğrudan mc-heads.net'ten kart oluştur!
    const rawQuery = searchQuery.trim();
    if (activeTab === 'skins' && rawQuery.length >= 2 && /^[a-zA-Z0-9_]{2,16}$/.test(rawQuery)) {
      const exists = filtered.some((it) => (it.nick || it.name).toLowerCase() === rawQuery.toLowerCase());
      if (!exists) {
        filtered.unshift({
          id: 'live:' + rawQuery.toLowerCase(),
          name: rawQuery,
          cat: 'Canlı Arama',
          nick: rawQuery,
        });
      }
    }

    if (!filtered.length) {
      elGrid.innerHTML = '<div class="ss-empty">Aramana uygun sonuç bulunamadı.</div>';
      return;
    }

    for (const item of filtered) {
      const isSelected = activeTab === 'skins' ? selectedSkin.id === item.id : selectedCape.id === item.id;
      const isFav = favSet.has(item.id);
      const card = document.createElement('div');
      card.className = 'ss-card' + (isSelected ? ' selected' : '');

      const thumb = document.createElement('div');
      thumb.className = 'ss-card-thumb';
      if (activeTab === 'skins') {
        const img = document.createElement('img');
        img.src = skinHeadThumbUrl(item);
        img.alt = item.name;
        img.loading = 'lazy';
        img.onerror = () => { img.src = 'textures/entity/steve.png'; };
        if (item.local) img.className = 'ss-thumb-local-face';
        thumb.appendChild(img);
      } else {
        const capeImg = document.createElement('img');
        capeImg.src = generateCapeDataUrl(item.id);
        capeImg.alt = item.name;
        capeImg.className = 'ss-thumb-cape';
        thumb.appendChild(capeImg);
      }

      const favBtn = document.createElement('button');
      favBtn.type = 'button';
      favBtn.className = 'ss-fav-btn' + (isFav ? ' active' : '');
      favBtn.textContent = isFav ? '★' : '☆';
      favBtn.title = isFav ? 'Favorilerden çıkar' : 'Favorilere ekle';
      favBtn.onclick = (e) => {
        e.stopPropagation();
        if (favSet.has(item.id)) favSet.delete(item.id);
        else favSet.add(item.id);
        saveFavorites(favs);
        renderGrid();
      };
      thumb.appendChild(favBtn);

      const info = document.createElement('div');
      info.className = 'ss-card-info';
      info.innerHTML = `<div class="ss-card-name">${item.name}</div><div class="ss-card-cat">${item.cat}</div>`;

      card.append(thumb, info);
      card.onclick = () => {
        if (activeTab === 'skins') selectedSkin = item;
        else selectedCape = item;
        renderGrid();
        updatePreviewSelection();
      };
      elGrid.appendChild(card);
    }
  };

  modalEl.querySelectorAll('.ss-tab').forEach((btn) => {
    btn.onclick = () => {
      activeTab = btn.dataset.tab;
      modalEl.querySelectorAll('.ss-tab').forEach((b) => b.classList.toggle('active', b === btn));
      yaw = activeTab === 'capes' ? Math.PI + 0.35 : 0.42;
      renderGrid();
      updatePreviewSelection();
    };
  });

  elSearch.oninput = () => {
    searchQuery = elSearch.value;
    renderGrid();
  };

  elWalkToggle.onclick = () => {
    walkPreview = !walkPreview;
    elWalkToggle.textContent = walkPreview ? 'Yürüyüş: Açık' : 'Yürüyüş: Kapalı';
    elWalkToggle.classList.toggle('active', walkPreview);
  };

  elFlipBtn.onclick = () => {
    yaw += Math.PI;
  };

  elApplyBtn.onclick = async () => {
    if (activeTab === 'skins') {
      if (selectedSkin.preset) {
        setSkinPreset(selectedSkin.preset);
        elStatus.textContent = `✔ ${selectedSkin.name} oyundaki skinine aktarıldı!`;
      } else {
        elStatus.textContent = 'Skin 64×64 hazırlanıyor...';
        const dataUrl = await resolveSkin64(selectedSkin);
        if (dataUrl && dataUrl.startsWith('data:image/')) {
          setCustomSkinDataUrl(dataUrl);
          elStatus.textContent = `✔ ${selectedSkin.name} oyundaki skinine aktarıldı!`;
        } else {
          elStatus.textContent = '⚠ Bu kullanıcı adı bulunamadı veya ağ erişimi kapalı.';
          return;
        }
      }
    } else {
      setActiveCape(selectedCape.id);
      elStatus.textContent = `✔ ${selectedCape.name} sırtına takıldı!`;
    }
    if (typeof onApplied === 'function') onApplied();
  };

  elRemoveCapeBtn.onclick = () => {
    setActiveCape('');
    if (previewState?.model) previewState.model.setCape('');
    elStatus.textContent = 'Pelerin kaldırıldı.';
    if (typeof onApplied === 'function') onApplied();
  };

  initPreview();
  renderCategories();
  renderGrid();
  updatePreviewSelection();
}
