import { drawHarmonizedStoreStrip, drawHarmonizedStoreStripGlow } from './storefront-strip';
import { STORE_THEMES } from './storefront-themes';

export function drawStoreYellowStrip(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  drawHarmonizedStoreStrip(ctx, w, h, STORE_THEMES['yellow']);
}
export function drawStoreYellowStripGlow(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  drawHarmonizedStoreStripGlow(ctx, w, h, STORE_THEMES['yellow']);
}

export function drawStoreBrickStrip(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  drawHarmonizedStoreStrip(ctx, w, h, STORE_THEMES['brick']);
}
export function drawStoreBrickStripGlow(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  drawHarmonizedStoreStripGlow(ctx, w, h, STORE_THEMES['brick']);
}

export function drawStoreStoneStrip(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  drawHarmonizedStoreStrip(ctx, w, h, STORE_THEMES['stone']);
}
export function drawStoreStoneStripGlow(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  drawHarmonizedStoreStripGlow(ctx, w, h, STORE_THEMES['stone']);
}

export function drawStoreBurgundyStrip(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  drawHarmonizedStoreStrip(ctx, w, h, STORE_THEMES['burgundy']);
}
export function drawStoreBurgundyStripGlow(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  drawHarmonizedStoreStripGlow(ctx, w, h, STORE_THEMES['burgundy']);
}

export function drawStoreTealStrip(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  drawHarmonizedStoreStrip(ctx, w, h, STORE_THEMES['teal']);
}
export function drawStoreTealStripGlow(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  drawHarmonizedStoreStripGlow(ctx, w, h, STORE_THEMES['teal']);
}

export function drawStoreConcreteStrip(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  drawHarmonizedStoreStrip(ctx, w, h, STORE_THEMES['concrete']);
}
export function drawStoreConcreteStripGlow(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  drawHarmonizedStoreStripGlow(ctx, w, h, STORE_THEMES['concrete']);
}

export function drawStoreStrip(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  drawStoreYellowStrip(ctx, w, h);
}
export function drawStoreStripGlow(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  drawStoreYellowStripGlow(ctx, w, h);
}
export function drawStoreAltStrip(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  drawStoreStoneStrip(ctx, w, h);
}
export function drawStoreAltStripGlow(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  drawStoreStoneStripGlow(ctx, w, h);
}
