import * as THREE from 'three';
import { buildPlayerModel, getActiveSkinUrl, getActiveCapeUrl } from '../core/skins.js?v=7';

export class SkinViewer3D {
  constructor(container, width = 190, height = 250) {
    this.container = container;
    this.width = width;
    this.height = height;
    this.destroyed = false;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 20);
    this.camera.position.set(0, 1.02, 3.6);
    this.camera.lookAt(0, 0.96, 0);

    const hemi = new THREE.HemisphereLight(0xf2f7ff, 0x4b5563, 1.35);
    const dir = new THREE.DirectionalLight(0xffffff, 1.1);
    dir.position.set(2, 4, 3);
    this.scene.add(hemi, dir);

    this.model = buildPlayerModel(getActiveSkinUrl());
    this.model.setCape(getActiveCapeUrl());
    this.model.root.rotation.y = 0.35;
    this.scene.add(this.model.root);

    this.renderer = new THREE.WebGLRenderer({ alpha: true, antialias: false });
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.canvas = this.renderer.domElement;
    this.canvas.className = 'skin-viewer-canvas';
    this.canvas.title = 'Döndürmek için sürükle';
    container.appendChild(this.canvas);

    this.dragging = false;
    this.lastX = 0;
    this.yaw = 0.35;
    this.t = 0;

    this._onDown = (e) => { this.dragging = true; this.lastX = e.clientX; };
    this._onMove = (e) => {
      if (!this.dragging) return;
      const dx = e.clientX - this.lastX;
      this.lastX = e.clientX;
      this.yaw += dx * 0.015;
    };
    this._onUp = () => { this.dragging = false; };
    this._onSkin = (e) => { this.setSkin(e.detail?.url || getActiveSkinUrl()); };
    this._onCape = (e) => { this.model?.setCape(e.detail?.url || getActiveCapeUrl()); };

    this.canvas.addEventListener('pointerdown', this._onDown);
    window.addEventListener('pointermove', this._onMove);
    window.addEventListener('pointerup', this._onUp);
    window.addEventListener('mc-skin-change', this._onSkin);
    window.addEventListener('mc-cape-change', this._onCape);

    this._raf = requestAnimationFrame(() => this._loop());
  }

  setSkin(url) {
    const resolved = url || getActiveSkinUrl();
    const wantSlim = resolved.includes('alex.png');
    if (this._isSlim !== wantSlim && this.model) {
      const prevYaw = this.model.root.rotation.y;
      this.scene.remove(this.model.root);
      try { this.model.dispose(); } catch {}
      this.model = buildPlayerModel(resolved, wantSlim);
      this.model.setCape(getActiveCapeUrl());
      this.model.root.rotation.y = prevYaw;
      this.scene.add(this.model.root);
      this._isSlim = wantSlim;
      return;
    }
    this.model?.setSkin(resolved);
  }

  _loop() {
    if (this.destroyed) return;
    if (!document.body.contains(this.canvas)) {
      this.destroy();
      return;
    }
    this.t += 0.025;
    if (!this.dragging) this.yaw += 0.008;
    this.model.root.rotation.y = this.yaw;
    const sw = Math.sin(this.t * 1.4) * 0.25;
    this.model.parts.rightArm.rotation.x = sw;
    this.model.parts.leftArm.rotation.x = -sw;
    this.model.parts.rightLeg.rotation.x = -sw * 0.7;
    this.model.parts.leftLeg.rotation.x = sw * 0.7;
    this.model.parts.head.rotation.y = Math.sin(this.t * 0.7) * 0.14;
    this.renderer.render(this.scene, this.camera);
    this._raf = requestAnimationFrame(() => this._loop());
  }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    cancelAnimationFrame(this._raf);
    this.canvas.removeEventListener('pointerdown', this._onDown);
    window.removeEventListener('pointermove', this._onMove);
    window.removeEventListener('pointerup', this._onUp);
    window.removeEventListener('mc-skin-change', this._onSkin);
    window.removeEventListener('mc-cape-change', this._onCape);
    try { this.model.dispose(); } catch {}
    try { this.renderer.dispose(); } catch {}
  }
}
