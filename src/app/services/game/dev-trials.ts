import { signal } from '@angular/core';

/** Trials of the dev menu, off for everyone until the owner approves them. */
/** Mouse steering keeps its pointer in sight and shows the wheel at the bottom of the screen. */
export const wheelInSight = signal(false);
/** Scraping a hard wall throws a visible stream of sparks. */
export const richSparks = signal(false);
