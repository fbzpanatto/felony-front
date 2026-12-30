import * as THREE from 'three';
import { renderOrigin } from './render-origin';

const EDGE_MARGIN = 220;
const STYLE_ID = 'gps-mark-style';

/** Arrow at the edge of the screen that points to a GPS target out of view. */
export class GpsIndicator {
  private host: HTMLElement | null = null;
  private mark!: HTMLElement;
  private rot!: HTMLElement;
  private dist!: HTMLElement;
  private path!: Element;
  private icon = '';
  private text = '';
  private width = 0;
  private height = 0;
  private readonly v = new THREE.Vector3();

  update(canvas: HTMLCanvasElement | undefined, camera: THREE.Camera, target: THREE.Vector2, icon: string, py: number, away: number, active: boolean, fmt: (m: number) => string): void {
    const shown = active && this.ensure(canvas) && this.place(camera, target, py);
    if (this.host) this.mark.style.display = shown ? 'block' : 'none';
    if (!shown) return;
    if (icon !== this.icon) this.path.setAttribute('d', this.icon = icon);
    const text = fmt(away);
    if (text !== this.text) this.dist.textContent = this.text = text;
  }

  private place(camera: THREE.Camera, target: THREE.Vector2, py: number): boolean {
    // Reading the size makes the browser lay the page out again, so it happens once per resize and never per frame.
    if (!this.width) {
      this.width = this.host!.clientWidth;
      this.height = this.host!.clientHeight;
    }
    const w = this.width, h = this.height;
    this.v.set(target.x - renderOrigin.x, py, target.y - renderOrigin.z).project(camera);
    const behind = this.v.z > 1;
    let sx = behind ? -this.v.x : this.v.x;
    let sy = behind ? this.v.y : -this.v.y;
    if (!behind && Math.abs(sx) < 0.9 && Math.abs(sy) < 0.9) return false;
    sx *= w / 2; sy *= h / 2;
    if (Math.hypot(sx, sy) < 1e-3) return false;
    // Ellipse, not the screen rectangle: corners are covered by HUD panels.
    const k = 1 / Math.hypot(sx / (w / 2 - EDGE_MARGIN), sy / (h / 2 - EDGE_MARGIN));
    this.mark.style.transform = `translate(${w / 2 + sx * k}px, ${h / 2 + sy * k}px)`;
    this.rot.style.transform = `translate(-50%, -50%) rotate(${Math.atan2(sy, sx) * 180 / Math.PI + 90}deg)`;
    return true;
  }

  private ensure(canvas: HTMLCanvasElement | undefined): boolean {
    const parent = canvas?.parentElement ?? null;
    if (!parent) return false;
    if (this.host?.parentElement === parent) return true;
    if (!this.host) {
      injectStyle();
      this.host = document.createElement('div');
      this.host.style.cssText = 'position:absolute;inset:0;pointer-events:none;overflow:hidden;z-index:150;';
      this.host.innerHTML = '<div class="gps-mark"><div class="gps-mark__rot"><span class="gps-mark__arrow"></span></div>'
        + '<div class="gps-mark__info"><svg class="gps-mark__icon" viewBox="0 0 24 24"><path/></svg><b class="gps-mark__dist"></b></div></div>';
      const part = <T extends Element>(name: string) => this.host!.querySelector(name) as T;
      this.mark = part('.gps-mark');
      this.rot = part('.gps-mark__rot');
      this.dist = part('.gps-mark__dist');
      this.path = part('path');
      window.addEventListener('resize', () => { this.width = 0; });
    }
    parent.appendChild(this.host);
    this.width = 0;
    return true;
  }
}

function injectStyle(): void {
  if (document.getElementById(STYLE_ID)) return;
  const s = document.createElement('style');
  s.id = STYLE_ID;
  s.textContent = `
.gps-mark{position:absolute;left:0;top:0;width:0;height:0;display:none;will-change:transform}
.gps-mark__rot{position:absolute;left:0;top:0;width:150px;height:150px;
  background:radial-gradient(circle,rgba(20,16,6,.75),rgba(255,194,61,.35) 40%,rgba(255,194,61,0) 70%)}
.gps-mark__arrow{position:absolute;left:50%;top:6px;width:0;height:0;transform:translateX(-50%);
  border-left:9px solid transparent;border-right:9px solid transparent;border-bottom:22px solid #ffc23d;
  filter:drop-shadow(0 0 3px #000) drop-shadow(0 0 8px #ffc23d)}
.gps-mark__info{position:absolute;left:0;top:0;transform:translate(-50%,-50%);display:flex;flex-direction:column;align-items:center;gap:2px}
.gps-mark__icon{width:26px;height:26px;fill:#ffc23d;filter:drop-shadow(0 0 3px rgba(0,0,0,.9))}
.gps-mark__dist{font:600 11px/1 system-ui,sans-serif;color:rgba(255,255,255,.85);letter-spacing:.04em;white-space:nowrap;
  text-shadow:0 0 3px #000,0 1px 2px #000}`;
  document.head.appendChild(s);
}
