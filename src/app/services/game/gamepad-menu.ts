const CONTROLS = 'button, a[href], input, select, summary, [tabindex]';

function reachable(el: HTMLElement): boolean {
  if (el.tabIndex < 0 || el.matches(':disabled')) return false;
  const r = el.getBoundingClientRect();
  if (!r.width || !r.height) return false;
  // Whatever is painted on top owns the point, so controls behind a modal stay out.
  const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return !!hit && (el.contains(hit) || !!hit.closest('label')?.contains(el));
}

function focused(): HTMLElement | null {
  const el = document.activeElement;
  return el instanceof HTMLElement && el.matches(CONTROLS) && reachable(el) ? el : null;
}

function scrollFrom(el: HTMLElement, dx: number, dy: number): void {
  let box = el.parentElement;
  while (box) {
    const { overflowX, overflowY } = getComputedStyle(box);
    const free = dy ? /auto|scroll/.test(overflowY) && box.scrollHeight > box.clientHeight
      : /auto|scroll/.test(overflowX) && box.scrollWidth > box.clientWidth;
    if (free) {
      box.scrollBy(dx * 120, dy * 120);
      return;
    }
    box = box.parentElement;
  }
}

export function moveFocus(dx: number, dy: number): void {
  const all = Array.from(document.querySelectorAll<HTMLElement>(CONTROLS)).filter(reachable);
  const from = focused();
  if (!from) {
    all[0]?.focus();
    return;
  }
  if (dx && from instanceof HTMLInputElement && from.type === 'range' && from.closest('app-photo-mode')) {
    from.valueAsNumber += 5 * dx;
    from.dispatchEvent(new Event('input'));
    return;
  }
  const a = from.getBoundingClientRect();
  let best: HTMLElement | undefined, bestCost = Infinity;
  for (const el of all) {
    if (el === from || from.contains(el) || el.contains(from)) continue;
    const b = el.getBoundingClientRect();
    const x = (b.left + b.right - a.left - a.right) / 2, y = (b.top + b.bottom - a.top - a.bottom) / 2;
    const along = x * dx + y * dy;
    if (along < 4) continue;
    const gap = dx ? Math.max(0, b.top - a.bottom, a.top - b.bottom) : Math.max(0, b.left - a.right, a.left - b.right);
    const cost = along + gap * 3 + Math.abs(dx ? y : x) * .3;
    if (cost < bestCost) {
      best = el;
      bestCost = cost;
    }
  }
  if (!best) {
    scrollFrom(from, dx, dy);
    return;
  }
  best.focus();
  best.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

/** Clicks the focused control, or sends Enter so a screen with a default action (the main menu) can take it. */
export function confirmFocus(): void {
  const el = focused();
  if (el) {
    el.click();
    return;
  }
  if (sendKey('Enter', true)) moveFocus(0, 1);
}

/** Returns false when a screen consumed the key, like `dispatchEvent`. */
export function sendKey(code: string, pressed: boolean): boolean {
  // On the body: a focused button would swallow Space, and modals listen on window.
  return document.body.dispatchEvent(new KeyboardEvent(pressed ? 'keydown' : 'keyup',
    { code, key: code, bubbles: true, cancelable: true }));
}
