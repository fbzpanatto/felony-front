import * as THREE from 'three';
import { renderOrigin } from './render-origin';

interface PopupOverlay {
  id: number;
  el: HTMLDivElement;
  wx: number;
  wy: number;
  wz: number;
  ttl: number;
}

export class PopupOverlays {
  private popupContainer: HTMLDivElement | null = null;
  private popupPool: PopupOverlay[] = [];
  private nextPopupId = 0;
  private readonly _pv3 = new THREE.Vector3();

  initPopupContainer(canvas: HTMLCanvasElement | undefined, parent?: HTMLElement): void {
    if (this.popupContainer) {
      this.clearPopupOverlays();
      this.popupContainer.remove();
      this.popupContainer = null;
    }

    const host = parent ?? canvas?.parentElement;

    if (!host) return;

    if (getComputedStyle(host).position === 'static') {
      host.style.position = 'relative';
    }

    const container = document.createElement('div');
    container.id = 'popup-overlay';
    container.style.cssText =
      'position:absolute;inset:0;pointer-events:none;overflow:hidden;z-index:100;';

    host.appendChild(container);
    this.popupContainer = container;
  }

  addPopupOverlay(x: number, y: number, z: number, text: string | number, color = '#ffffff', ttl = 3.5): void {
    if (!this.popupContainer) return;
    const id = this.nextPopupId++;

    let adjustedY = y;
    for (const p of this.popupPool) {
      if (Math.abs(p.wy - adjustedY) < 1.5 && Math.hypot(p.wx - x, p.wz - z) < 10) {
        adjustedY += 1.5;
      }
    }

    const el = document.createElement('div');
    el.style.cssText =
      `position:absolute;transform:translate(-50%,-50%);` +
      `font-size:19px;font-weight:900;letter-spacing:.5px;` +
      `white-space:nowrap;pointer-events:none;font-family:inherit;` +
      `color:${color};text-shadow:0 0 10px ${color};`;
    el.textContent = String(text);
    this.popupContainer.appendChild(el);

    this.popupPool.push({ id, el, wx: x, wy: adjustedY, wz: z, ttl });
  }

  updatePopupOverlays(dt: number, playerVelX: number, playerVelZ: number, camera: THREE.Camera): void {
    const pool = this.popupPool;
    if (pool.length === 0) return;

    const hw = window.innerWidth / 2;
    const hh = window.innerHeight / 2;

    for (let i = pool.length - 1; i >= 0; i--) {
      const p = pool[i];
      p.ttl -= dt;
      if (p.ttl <= 0) {
        p.el.remove();
        pool.splice(i, 1);
        continue;
      }
      p.wy += 2.0 * dt;
      p.wx += playerVelX * dt * 0.8;
      p.wz += playerVelZ * dt * 0.8;

      this._pv3.set(p.wx - renderOrigin.x, p.wy, p.wz - renderOrigin.z);
      this._pv3.project(camera);

      const opacity = p.ttl < 0.5 ? p.ttl * 2 : 1;

      if (this._pv3.z < 1) {
        const sx = hw + this._pv3.x * hw;
        const sy = hh - this._pv3.y * hh;
        p.el.style.left = sx + 'px';
        p.el.style.top = sy + 'px';
        p.el.style.opacity = String(opacity);
      } else {
        p.el.style.left = '-999px';
        p.el.style.top = '-999px';
      }
    }
  }

  clearPopupOverlays(): void {
    for (const p of this.popupPool) p.el.remove();
    this.popupPool.length = 0;
  }
}
