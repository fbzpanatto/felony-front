import * as THREE from 'three';
import { renderOrigin } from './render-origin';

const RANGE = 240;
const MAX_MARKS = 3;
const EDGE_MARGIN = 120;
const MIN_ALPHA = 0.6;
const STYLE_ID = 'threat-indicator-style';

export interface ThreatPoint { pos: THREE.Vector2 }

export interface ThreatIndicatorOptions {
  variant?: '' | 'cop' | 'gps';
  range?: number;
  maxMarks?: number;
  edgeMargin?: number;
}

export class ThreatIndicator {
  private readonly variant: string;
  private readonly range: number;
  private readonly maxMarks: number;
  private readonly edge: number;
  private icon = '';

  constructor(opts: ThreatIndicatorOptions = {}) {
    this.variant = opts.variant ?? '';
    this.range = opts.range ?? RANGE;
    this.maxMarks = opts.maxMarks ?? MAX_MARKS;
    this.edge = opts.edgeMargin ?? EDGE_MARGIN;
  }

  private host: HTMLElement | null = null;
  private readonly marks: HTMLDivElement[] = [];
  private readonly rots: HTMLElement[] = [];
  private readonly dists: HTMLElement[] = [];
  private readonly texts: string[] = [];
  private readonly v = new THREE.Vector3();

  setIcon(path: string): void {
    if (path === this.icon) return;
    this.icon = path;
    for (const el of this.marks) {
      const p = el.querySelector('path');
      if (p) p.setAttribute('d', path);
    }
  }

  update(canvas: HTMLCanvasElement | undefined, camera: THREE.Camera, threats: readonly ThreatPoint[], px: number, py: number, pz: number, active: boolean, fmt: (m: number) => string): void {
    if (!this.ensure(canvas)) return;
    const w = this.host!.clientWidth, h = this.host!.clientHeight;
    let used = 0;
    if (active) {
      for (const t of threats) {
        if (used >= this.maxMarks) break;
        const d = Math.hypot(t.pos.x - px, t.pos.y - pz);
        if (d > this.range) continue;
        this.v.set(t.pos.x - renderOrigin.x, py, t.pos.y - renderOrigin.z).project(camera);
        const behind = this.v.z > 1;
        let sx = behind ? -this.v.x : this.v.x;
        let sy = behind ? this.v.y : -this.v.y;
        if (!behind && Math.abs(sx) < 0.9 && Math.abs(sy) < 0.9) continue;
        sx *= w / 2; sy *= h / 2;
        const len = Math.hypot(sx, sy);
        if (len < 1e-3) continue;
        // Ellipse, not the screen rectangle: corners are covered by HUD panels.
        const k = 1 / Math.hypot(sx / (w / 2 - this.edge), sy / (h / 2 - this.edge));
        const ex = w / 2 + sx * k, ey = h / 2 + sy * k;
        const deg = Math.atan2(sy, sx) * 180 / Math.PI + 90;
        const i = used++;
        const el = this.marks[i];
        el.style.display = 'block';
        el.style.opacity = String(MIN_ALPHA + (1 - MIN_ALPHA) * (1 - d / this.range));
        el.style.transform = `translate(${ex}px, ${ey}px)`;
        this.rots[i].style.transform = `translate(-50%, -50%) rotate(${deg}deg)`;
        const txt = fmt(d);
        if (txt !== this.texts[i]) { this.texts[i] = txt; this.dists[i].textContent = txt; }
      }
    }
    for (let i = used; i < this.marks.length; i++) this.marks[i].style.display = 'none';
  }

  private ensure(canvas: HTMLCanvasElement | undefined): boolean {
    const parent = canvas?.parentElement ?? null;
    if (!parent) return false;
    if (this.host?.parentElement === parent) return true;
    this.host?.remove();
    this.marks.length = 0; this.rots.length = 0; this.dists.length = 0; this.texts.length = 0;
    injectStyle();
    const host = document.createElement('div');
    host.style.cssText = 'position:absolute;inset:0;pointer-events:none;overflow:hidden;z-index:150;';
    const icon = this.variant === 'gps'
      ? `<svg class="threat-mark__icon" viewBox="0 0 24 24"><path d="${this.icon}"/></svg>` : '';
    for (let i = 0; i < this.maxMarks; i++) {
      const el = document.createElement('div');
      el.className = this.variant ? `threat-mark threat-mark--${this.variant}` : 'threat-mark';
      el.innerHTML = `<div class="threat-mark__rot"><span class="threat-mark__arrow"></span></div>`
        + `<div class="threat-mark__info">${icon}<b class="threat-mark__dist"></b></div>`;
      host.appendChild(el);
      this.marks.push(el);
      this.rots.push(el.querySelector('.threat-mark__rot') as HTMLElement);
      this.dists.push(el.querySelector('.threat-mark__dist') as HTMLElement);
      this.texts.push('');
    }
    parent.appendChild(host);
    this.host = host;
    return true;
  }
}

function injectStyle(): void {
  if (document.getElementById(STYLE_ID)) return;
  const s = document.createElement('style');
  s.id = STYLE_ID;
  s.textContent = `
.threat-mark{position:absolute;left:0;top:0;width:0;height:0;display:none;will-change:transform,opacity}
.threat-mark__rot{position:absolute;left:0;top:0;width:300px;height:170px;
  background:radial-gradient(ellipse 50% 50% at 50% 50%,rgba(255,30,45,.85),rgba(255,30,45,.35) 45%,rgba(255,30,45,0) 100%);
  animation:threat-pulse .6s ease-in-out infinite alternate}
.threat-mark__arrow{position:absolute;left:50%;top:22px;width:0;height:0;transform:translateX(-50%);
  border-left:11px solid transparent;border-right:11px solid transparent;border-bottom:30px solid #fff;
  filter:drop-shadow(0 0 4px #ff1e2d) drop-shadow(0 0 10px #ff1e2d)}
.threat-mark__info{position:absolute;left:0;top:0;transform:translate(-50%,-50%);display:flex;flex-direction:column;align-items:center;gap:2px}
.threat-mark__icon{width:26px;height:26px;fill:#fff;filter:drop-shadow(0 0 3px rgba(0,0,0,.9))}
.threat-mark__dist{font:600 11px/1 system-ui,sans-serif;color:rgba(255,255,255,.85);letter-spacing:.04em;white-space:nowrap;
  text-shadow:0 0 3px #000,0 1px 2px #000}
.threat-mark--cop .threat-mark__rot{background:radial-gradient(ellipse 50% 50% at 50% 50%,rgba(40,110,255,.85),rgba(40,110,255,.35) 45%,rgba(40,110,255,0) 100%)}
.threat-mark--cop .threat-mark__arrow{filter:drop-shadow(0 0 4px #286eff) drop-shadow(0 0 10px #286eff)}
.threat-mark--gps .threat-mark__rot{width:150px;height:150px;animation:none;
  background:radial-gradient(circle,rgba(20,16,6,.75),rgba(255,194,61,.35) 40%,rgba(255,194,61,0) 70%)}
.threat-mark--gps .threat-mark__arrow{top:6px;border-left-width:9px;border-right-width:9px;border-bottom-width:22px;border-bottom-color:#ffc23d;
  filter:drop-shadow(0 0 3px #000) drop-shadow(0 0 8px #ffc23d)}
.threat-mark--gps .threat-mark__icon{fill:#ffc23d}
@keyframes threat-pulse{from{filter:brightness(.8)}to{filter:brightness(1.35)}}`;
  document.head.appendChild(s);
}
