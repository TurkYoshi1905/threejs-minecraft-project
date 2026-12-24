import * as THREE from 'three';
import {
  buildPlayerModel,
  getActiveSkinUrl,
  getActiveSkinId,
  getSkinSlim,
  setSkinSlim,
  getCapeState,
  getActiveCapeUrl,
  setSkinPreset,
  setCustomSkinDataUrl,
  setActiveCape,
  CAPE_CATALOG,
  generateCapeDataUrl,
} from '../core/skins.js?v=9';
import {
  fetchCachedDataUrl,
  normalizeSkinDataUrl,
  extractHeadThumbDataUrl,
} from '../core/textureCache.js';

const FAV_KEY = 'mc_store_favorites_v1';

// Doğrulanmış, net kafa/yüz önizlemeli MC 1.21.1 Skin Kataloğu
const SKIN_CATALOG = [
  { id: 'steve', name: 'Steve (Klasik)', cat: 'Klasik', local: 'textures/entity/steve.png', preset: 'steve', slim: false },
  { id: 'alex', name: 'Alex (İnce Kol)', cat: 'Klasik', local: 'textures/entity/alex.png', preset: 'alex', slim: true },
  { id: 'technoblade', name: 'Technoblade', cat: 'Efsanevi', nick: 'Technoblade', slim: false },
  { id: 'notch', name: 'Notch', cat: 'Efsanevi', nick: 'Notch', slim: false },
  { id: 'jeb', name: 'Jeb_', cat: 'Efsanevi', nick: 'jeb_', slim: false },
  { id: 'herobrine', name: 'Herobrine', cat: 'Mob', nick: 'MHF_Herobrine', slim: false },
  { id: 'enderman', name: 'Enderman', cat: 'Mob', nick: 'MHF_Enderman', slim: false },
  { id: 'creeper', name: 'Creeper', cat: 'Mob', nick: 'MHF_Creeper', slim: false },
  { id: 'skeleton', name: 'İskelet', cat: 'Mob', nick: 'MHF_Skeleton', slim: false },
  { id: 'golem', name: 'Demir Golem', cat: 'Mob', nick: 'MHF_Golem', slim: false },
  { id: 'pigzombie', name: 'Zombi Piglin', cat: 'Mob', nick: 'MHF_PigZombie', slim: false },
  { id: 'villager', name: 'Köylü', cat: 'Mob', nick: 'MHF_Villager', slim: false },
  { id: 'sapnap', name: 'Sapnap', cat: 'PvP', nick: 'Sapnap', slim: false },
  { id: 'fruitberries', name: 'Fruitberries', cat: 'PvP', nick: 'fruitberries', slim: false },
  { id: 'illumina', name: 'Illumina', cat: 'PvP', nick: 'Illumina', slim: false },
  { id: 'dantdm', name: 'DanTDM', cat: 'PvP', nick: 'DanTDM', slim: false },
  { id: 'ldshadowlady', name: 'Sakura Gezgini', cat: 'Estetik', nick: 'LDShadowLady', slim: true },
  { id: 'grian', name: 'Grian', cat: 'Estetik', nick: 'Grian', slim: false },
  { id: 'scar', name: 'GoodTimesWithScar', cat: 'Estetik', nick: 'GoodTimesWithScar', slim: false },
  { id: 'mumbo', name: 'MumboJumbo', cat: 'Klasik', nick: 'MumboJumbo', slim: false },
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
  if (item.customDataUrl) return item.customDataUrl;
  if (item.local) return item.local;
  return `https://mc-heads.net/skin/${encodeURIComponent(item.nick)}`;
}

function skinFallbackUrl(item) {
  if (item.customDataUrl) return item.customDataUrl;
  if (item.local) return item.local;
  return `https://minotar.net/skin/${encodeURIComponent(item.nick)}`;
}

async function resolveSkin64(item) {
  if (item.customDataUrl) return normalizeSkinDataUrl(item.customDataUrl);
  if (item.local) return normalizeSkinDataUrl(item.local);
  let dataUrl = await fetchCachedDataUrl(skinApiUrl(item), { normalizeSkin64: true });
  if (!dataUrl) dataUrl = await fetchCachedDataUrl(skinFallbackUrl(item), { normalizeSkin64: true });
  return dataUrl;
}

async function resolveHeadThumb(item) {
  const skin64 = await resolveSkin64(item);
  if (skin64) {
    const thumb = await extractHeadThumbDataUrl(skin64);
    if (thumb) return thumb;
  }
  if (item.nick) return `https://mc-heads.net/avatar/${encodeURIComponent(item.nick)}/64`;
  return null;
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
  const initialActiveSkinId = getActiveSkinId();
  let selectedSkin = SKIN_CATALOG.find((s) => s.id === initialActiveSkinId) || SKIN_CATALOG[0];
  let selectedCape = CAPE_CATALOG.find((c) => c.id === getCapeState().id) || CAPE_CATALOG[0];
  let animMode = 'walk'; // 'idle' | 'walk' | 'run'
  let previewSlim = typeof selectedSkin.slim === 'boolean' ? selectedSkin.slim : getSkinSlim();
  let yaw = 0.42;
  let dragging = false;
  let lastX = 0;
  let currentPreviewSkinUrl = getActiveSkinUrl();
  let currentPreviewCapeUrl = getActiveCapeUrl();
  let previewReqId = 0;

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
        <div class="ss-toolbar-right">
          <input type="text" id="ssSearch" class="ss-search" placeholder="Skin, kullanıcı adı veya pelerin ara..." autocomplete="off" />
        </div>
      </div>

      <div class="ss-body">
        <div class="ss-grid-wrap">
          <div class="ss-grid" id="ssGrid"></div>
        </div>
        <div class="ss-preview-col">
          <div class="ss-preview-stage" id="ssPreviewStage">
            <div class="ss-preview-loading hidden" id="ssPreviewLoading">Yükleniyor...</div>
          </div>

          <div class="ss-ctrl-group">
            <div class="ss-seg" id="ssAnimSeg" role="group" aria-label="Animasyon">
              <button type="button" class="ss-seg-btn" data-anim="idle">Dur</button>
              <button type="button" class="ss-seg-btn active" data-anim="walk">Yürü</button>
              <button type="button" class="ss-seg-btn" data-anim="run">Koş</button>
            </div>
            <button type="button" class="ss-mini-btn ss-flip-btn" id="ssFlipBtn" title="180° Çevir">↻</button>
          </div>

          <div class="ss-ctrl-group" id="ssArmRow">
            <div class="ss-seg" id="ssArmSeg" role="group" aria-label="Kol Modeli">
              <button type="button" class="ss-seg-btn ${previewSlim ? '' : 'active'}" data-slim="0">Klasik (4px)</button>
              <button type="button" class="ss-seg-btn ${previewSlim ? 'active' : ''}" data-slim="1">İnce (3px)</button>
            </div>
          </div>

          <div class="ss-selected-info">
            <div class="ss-selected-name-row">
              <span class="ss-selected-name" id="ssSelName">Steve (Klasik)</span>
              <span class="ss-using-badge hidden" id="ssUsingBadge">Kullanılıyor ✓</span>
            </div>
            <div class="ss-selected-meta" id="ssSelMeta">Kategori: Klasik</div>
          </div>

          <div class="ss-apply-stack">
            <button type="button" class="mc-btn green ss-apply-btn" id="ssApplyBtn">Oyundaki Skinime Aktar</button>
            <button type="button" class="ss-upload-btn" id="ssUploadBtn">📁 Özel PNG Skin Yükle</button>
            <input type="file" id="ssUploadInput" accept="image/png" class="hidden" />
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
  const elLoading = modalEl.querySelector('#ssPreviewLoading');
  const elSelName = modalEl.querySelector('#ssSelName');
  const elSelMeta = modalEl.querySelector('#ssSelMeta');
  const elUsingBadge = modalEl.querySelector('#ssUsingBadge');
  const elApplyBtn = modalEl.querySelector('#ssApplyBtn');
  const elUploadBtn = modalEl.querySelector('#ssUploadBtn');
  const elUploadInput = modalEl.querySelector('#ssUploadInput');
  const elRemoveCapeBtn = modalEl.querySelector('#ssRemoveCapeBtn');
  const elArmRow = modalEl.querySelector('#ssArmRow');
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

  const rebuildPreviewModel = () => {
    if (!previewState) return;
    const { scene } = previewState;
    if (previewState.model) {
      scene.remove(previewState.model.root);
      try { previewState.model.dispose(); } catch {}
    }
    const model = buildPlayerModel(currentPreviewSkinUrl, previewSlim);
    model.setCape(currentPreviewCapeUrl);
    scene.add(model.root);
    previewState.model = model;
  };

  // 3D Canlı Önizleme Kurulumu (gerçek 1.80 blok oranlı model)
  const initPreview = () => {
    destroyPreview();
    const w = 232, h = 250;
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, w / h, 0.1, 20);
    camera.position.set(0, 0.96, 3.25);
    camera.lookAt(0, 0.88, 0);

    const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: false });
    renderer.setSize(w, h);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    elStage.appendChild(renderer.domElement);

    scene.add(new THREE.AmbientLight(0xffffff, 0.9));
    const dir = new THREE.DirectionalLight(0xffffff, 0.72);
    dir.position.set(2, 4, 3);
    scene.add(dir);

    const model = buildPlayerModel(currentPreviewSkinUrl, previewSlim);
    model.setCape(currentPreviewCapeUrl);
    scene.add(model.root);

    let phase = 0;
    let lastT = performance.now();
    const tick = (now) => {
      if (!previewState) return;
      const dt = Math.min(0.05, (now - lastT) / 1000);
      lastT = now;
      const m = previewState.model;
      if (m) {
        m.root.rotation.y = yaw;
        if (animMode === 'walk' || animMode === 'run') {
          const isRun = animMode === 'run';
          phase += dt * (isRun ? 8.2 : 4.4);
          const sw = Math.sin(phase) * (isRun ? 0.88 : 0.54);
          m.parts.leftLeg.rotation.x = sw;
          m.parts.rightLeg.rotation.x = -sw;
          m.parts.leftArm.rotation.x = -sw * (isRun ? 0.88 : 0.72);
          m.parts.rightArm.rotation.x = sw * (isRun ? 0.88 : 0.72);
          m.parts.torso.rotation.x = isRun ? 0.08 : 0;
          if (m.parts.cape?.visible) {
            m.parts.cape.rotation.x = (isRun ? 0.62 : 0.28) + Math.sin(phase * 2) * (isRun ? 0.09 : 0.05);
          }
        } else {
          m.parts.leftLeg.rotation.x = 0;
          m.parts.rightLeg.rotation.x = 0;
          m.parts.leftArm.rotation.x = 0;
          m.parts.rightArm.rotation.x = 0;
          m.parts.torso.rotation.x = 0;
          if (m.parts.cape?.visible) {
            m.parts.cape.rotation.x = 0.09 + Math.sin(now * 0.0022) * 0.015;
          }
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

  const syncArmButtons = () => {
    modalEl.querySelectorAll('#ssArmSeg .ss-seg-btn').forEach((b) => {
      b.classList.toggle('active', (b.dataset.slim === '1') === previewSlim);
    });
  };

  const refreshUsingState = () => {
    const isUsing = activeTab === 'skins'
      ? (getActiveSkinId() === selectedSkin.id && getSkinSlim() === previewSlim)
      : (getCapeState().id === selectedCape.id);
    elUsingBadge.classList.toggle('hidden', !isUsing);
  };

  const updatePreviewSelection = async () => {
    if (!previewState) return;
    const reqId = ++previewReqId;
    elStatus.textContent = '';
    refreshUsingState();

    if (activeTab === 'skins') {
      elSelName.textContent = selectedSkin.name;
      elSelMeta.textContent = `Kategori: ${selectedSkin.cat}`;
      elApplyBtn.textContent = 'Oyundaki Skinime Aktar';
      elUploadBtn.classList.remove('hidden');
      elArmRow.classList.remove('hidden');
      elRemoveCapeBtn.classList.add('hidden');
      elLoading.classList.remove('hidden');

      const cached = await resolveSkin64(selectedSkin);
      if (reqId !== previewReqId || !previewState) return;
      elLoading.classList.add('hidden');

      if (!cached) {
        elStatus.textContent = '⚠ Bu kullanıcı adı bulunamadı veya ağ erişimi kapalı.';
        elStatus.classList.add('err');
        return;
      }
      elStatus.classList.remove('err');
      currentPreviewSkinUrl = cached;
      currentPreviewCapeUrl = getActiveCapeUrl();
      if (previewState.model?.slim !== previewSlim) {
        rebuildPreviewModel();
      } else {
        previewState.model.setSkin(currentPreviewSkinUrl);
        previewState.model.setCape(currentPreviewCapeUrl);
      }
    } else {
      elSelName.textContent = selectedCape.name;
      elSelMeta.textContent = `Kategori: ${selectedCape.cat} • 3D Pelerin`;
      elApplyBtn.textContent = 'Oyundaki Pelerinime Aktar';
      elUploadBtn.classList.add('hidden');
      elArmRow.classList.add('hidden');
      elRemoveCapeBtn.classList.remove('hidden');
      elLoading.classList.add('hidden');

      currentPreviewSkinUrl = getActiveSkinUrl();
      currentPreviewCapeUrl = generateCapeDataUrl(selectedCape.id);
      if (previewState.model) {
        previewState.model.setSkin(currentPreviewSkinUrl);
        previewState.model.setCape(currentPreviewCapeUrl);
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
    const activeSkinId = getActiveSkinId();
    const activeCapeId = getCapeState().id;

    const filtered = list.filter((item) => {
      if (activeCat === 'Favoriler' && !favSet.has(item.id)) return false;
      if (activeCat !== 'Tümü' && activeCat !== 'Favoriler' && item.cat !== activeCat) return false;
      if (q && !item.name.toLowerCase().includes(q) && !item.cat.toLowerCase().includes(q) && !(item.nick || '').toLowerCase().includes(q)) return false;
      return true;
    });

    // Canlı Minecraft Kullanıcı Adı Araması: aranan isim katalogda yoksa doğrudan canlı kart oluştur!
    const rawQuery = searchQuery.trim();
    if (activeTab === 'skins' && rawQuery.length >= 2 && /^[a-zA-Z0-9_]{2,16}$/.test(rawQuery)) {
      const exists = filtered.some((it) => (it.nick || it.name).toLowerCase() === rawQuery.toLowerCase());
      if (!exists) {
        filtered.unshift({
          id: 'live:' + rawQuery.toLowerCase(),
          name: rawQuery,
          cat: 'Canlı Arama',
          nick: rawQuery,
          slim: false,
        });
      }
    }

    if (!filtered.length) {
      elGrid.innerHTML = '<div class="ss-empty">Aramana uygun sonuç bulunamadı.</div>';
      return;
    }

    for (const item of filtered) {
      const isSelected = activeTab === 'skins' ? selectedSkin.id === item.id : selectedCape.id === item.id;
      const isActiveEquipped = activeTab === 'skins' ? activeSkinId === item.id : activeCapeId === item.id;
      const isFav = favSet.has(item.id);

      const card = document.createElement('div');
      card.className = 'ss-card' + (isSelected ? ' selected' : '') + (isActiveEquipped ? ' equipped' : '');

      const thumb = document.createElement('div');
      thumb.className = 'ss-card-thumb';
      if (activeTab === 'skins') {
        const img = document.createElement('img');
        img.alt = item.name;
        img.className = 'ss-thumb-head';
        if (item.nick) {
          img.src = `https://mc-heads.net/avatar/${encodeURIComponent(item.nick)}/64`;
        }
        // Tüm skinler (Steve, Alex, Notch ve canlı arama dahil) normalize 64x64'ten keskin 8x8 yüz+şapka ile çizilir!
        resolveHeadThumb(item).then((headUrl) => {
          if (headUrl && img.isConnected) img.src = headUrl;
        });
        thumb.appendChild(img);
      } else {
        const capeImg = document.createElement('img');
        capeImg.src = generateCapeDataUrl(item.id);
        capeImg.alt = item.name;
        capeImg.className = 'ss-thumb-cape';
        thumb.appendChild(capeImg);
      }

      if (isActiveEquipped) {
        const eq = document.createElement('span');
        eq.className = 'ss-card-equipped';
        eq.textContent = '✓';
        eq.title = 'Kullanılıyor';
        thumb.appendChild(eq);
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
      info.innerHTML = `<div class="ss-card-name">${item.name}</div><div class="ss-card-cat">${isActiveEquipped ? 'Kullanılıyor ✓' : item.cat}</div>`;

      card.append(thumb, info);
      card.onclick = () => {
        if (activeTab === 'skins') {
          selectedSkin = item;
          if (typeof item.slim === 'boolean') {
            previewSlim = item.slim;
            syncArmButtons();
          }
        } else {
          selectedCape = item;
        }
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

  modalEl.querySelectorAll('#ssAnimSeg .ss-seg-btn').forEach((btn) => {
    btn.onclick = () => {
      animMode = btn.dataset.anim;
      modalEl.querySelectorAll('#ssAnimSeg .ss-seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
    };
  });

  modalEl.querySelectorAll('#ssArmSeg .ss-seg-btn').forEach((btn) => {
    btn.onclick = () => {
      previewSlim = btn.dataset.slim === '1';
      syncArmButtons();
      rebuildPreviewModel();
      refreshUsingState();
    };
  });

  elSearch.oninput = () => {
    searchQuery = elSearch.value;
    renderGrid();
  };

  elFlipBtn.onclick = () => {
    yaw += Math.PI;
  };

  elUploadBtn.onclick = () => {
    elUploadInput.value = '';
    elUploadInput.click();
  };

  elUploadInput.onchange = async () => {
    const file = elUploadInput.files?.[0];
    if (!file) return;
    elStatus.classList.remove('err');
    elStatus.textContent = 'Özel PNG normalize ediliyor...';
    const reader = new FileReader();
    reader.onload = async () => {
      const rawUrl = String(reader.result || '');
      const norm = await normalizeSkinDataUrl(rawUrl);
      if (!norm) {
        elStatus.classList.add('err');
        elStatus.textContent = '⚠ Geçersiz PNG dosyası.';
        return;
      }
      selectedSkin = {
        id: 'custom',
        name: file.name.replace(/\.png$/i, '').slice(0, 20) || 'Özel Skin',
        cat: 'Özel PNG',
        customDataUrl: norm,
        slim: previewSlim,
      };
      setCustomSkinDataUrl(norm, { skinId: 'custom', slim: previewSlim });
      elStatus.textContent = '✔ Özel PNG skin normalize edilip uygulandı!';
      renderGrid();
      updatePreviewSelection();
      if (typeof onApplied === 'function') onApplied();
    };
    reader.readAsDataURL(file);
  };

  elApplyBtn.onclick = async () => {
    elStatus.classList.remove('err');
    if (activeTab === 'skins') {
      if (selectedSkin.preset) {
        setSkinPreset(selectedSkin.preset, previewSlim);
        elStatus.textContent = `✔ ${selectedSkin.name} oyundaki skinine aktarıldı!`;
      } else {
        elStatus.textContent = 'Skin 64×64 hazırlanıyor...';
        const dataUrl = await resolveSkin64(selectedSkin);
        if (dataUrl && dataUrl.startsWith('data:image/')) {
          setSkinSlim(previewSlim);
          setCustomSkinDataUrl(dataUrl, { skinId: selectedSkin.id, slim: previewSlim });
          elStatus.textContent = `✔ ${selectedSkin.name} oyundaki skinine aktarıldı!`;
        } else {
          elStatus.classList.add('err');
          elStatus.textContent = '⚠ Bu kullanıcı adı bulunamadı veya ağ erişimi kapalı.';
          return;
        }
      }
    } else {
      setActiveCape(selectedCape.id);
      elStatus.textContent = `✔ ${selectedCape.name} sırtına takıldı!`;
    }
    refreshUsingState();
    renderGrid();
    if (typeof onApplied === 'function') onApplied();
  };

  elRemoveCapeBtn.onclick = () => {
    setActiveCape('');
    currentPreviewCapeUrl = '';
    if (previewState?.model) previewState.model.setCape('');
    elStatus.classList.remove('err');
    elStatus.textContent = 'Pelerin kaldırıldı.';
    refreshUsingState();
    renderGrid();
    if (typeof onApplied === 'function') onApplied();
  };

  initPreview();
  renderCategories();
  renderGrid();
  updatePreviewSelection();
}
