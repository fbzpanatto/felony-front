import * as THREE from 'three';
import { renderOrigin } from './render-origin';

const BELOW_CAR_PX = 46;
const STYLE_ID = 'bust-meter-style';

export class BustMeter {
  private host: HTMLDivElement | null = null;
  private escapeFill: HTMLElement | null = null;
  private captureFill: HTMLElement | null = null;
  private escape = -1;
  private capture = -1;
  private visible = false;
  private readonly v = new THREE.Vector3();

  update(canvas: HTMLCanvasElement | undefined, camera: THREE.Camera, px: number, py: number, pz: number, active: boolean, capture: number, escape: number): void {
    if (!this.ensure(canvas)) return;
    const host = this.host!;
    if (!active) return this.hide(host);
    this.v.set(px - renderOrigin.x, py, pz - renderOrigin.z).project(camera);
    if (this.v.z >= 1) return this.hide(host);
    const w = host.parentElement!.clientWidth, h = host.parentElement!.clientHeight;
    const sx = (this.v.x + 1) * w / 2, sy = (1 - this.v.y) * h / 2 + BELOW_CAR_PX;
    host.style.transform = `translate(${sx}px, ${sy}px) translateX(-50%)`;
    if (!this.visible) { host.style.display = 'block'; this.visible = true; }
    const c = Math.max(0, Math.min(100, capture)) / 100, e = Math.max(0, Math.min(100, escape)) / 100;
    if (c !== this.capture) { this.capture = c; this.captureFill!.style.transform = `scaleX(${c})`; }
    if (e !== this.escape) { this.escape = e; this.escapeFill!.style.transform = `scaleX(${e})`; }
  }

  private hide(host: HTMLDivElement): void {
    if (!this.visible) return;
    host.style.display = 'none';
    this.visible = false;
  }

  private ensure(canvas: HTMLCanvasElement | undefined): boolean {
    const parent = canvas?.parentElement ?? null;
    if (!parent) return false;
    if (this.host?.parentElement === parent) return true;
    this.host?.remove();
    injectStyle();
    const host = document.createElement('div');
    host.className = 'bust-meter';
    host.setAttribute('aria-hidden', 'true');
    host.innerHTML = '<i class="bust-meter__escape"></i><i class="bust-meter__capture"></i><i class="bust-meter__center"></i>';
    this.escapeFill = host.querySelector('.bust-meter__escape');
    this.captureFill = host.querySelector('.bust-meter__capture');
    parent.appendChild(host);
    this.host = host;
    this.visible = false;
    this.escape = this.capture = -1;
    return true;
  }
}

function injectStyle(): void {
  if (document.getElementById(STYLE_ID)) return;
  const s = document.createElement('style');
  s.id = STYLE_ID;
  s.textContent = `
.bust-meter{position:absolute;left:0;top:0;display:none;width:96px;height:8px;background:#191f29cc;border:1px solid #596170;
  pointer-events:none;z-index:150;will-change:transform}
.bust-meter i{position:absolute;top:0;bottom:0;width:50%}
.bust-meter__escape{right:50%;background:#a8c6b0;transform-origin:right center;transform:scaleX(0)}
.bust-meter__capture{left:50%;background:#e0243f;transform-origin:left center;transform:scaleX(0)}
.bust-meter__center{left:50%;width:1px!important;top:-2px!important;bottom:-2px!important;background:#a3adbd}`;
  document.head.appendChild(s);
}
