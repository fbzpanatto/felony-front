import { isDevMode, signal } from '@angular/core';
import { environment } from '../../../environments/environment';

/** Running under `ng serve`. The published game leaves the Deora II, the Mach 6 and the DEV panel out. */
export const dev = !environment.production && isDevMode();
/** The DEV panel is on screen, so the game leaves the mouse free for its sliders. */
export const devPanelOpen = signal(false);
/** Mouse steering keeps its pointer in sight and shows the wheel at the bottom of the screen. */
export const wheelInSight = signal(false);
// Approved by the owner and on for everyone. The DEV panel still switches them off to compare.
/** Scraping a hard wall throws a visible stream of sparks. */
export const richSparks = signal(true);
/** Sliding tyres are simulated one by one instead of a filtered hiss. */
export const realTyres = signal(true);
/** Tail lamps leave their light along the path the car really took, instead of a straight beam stuck to it. */
export const tailTrails = signal(true);
/** Drifting tyres pile up a white wall of smoke that stays on the road and thins out, instead of small grey puffs. */
export const tireSmoke = signal(true);
/** Nitro leaves the real exhaust of each car, cars without one get a pipe, and the red glow has the size of the lamp. */
export const realRears = signal(true);
/** Headlights light the ground point by point, instead of a flat picture laid in front of the car. */
export const realHeadlights = signal(true);
/** Leaves lie in chosen spots of a mountain road, most of them hairpins, instead of evenly along both rails. */
export const leafSpots = signal(true);
/** Nitro as burning gas with a valve you hear, instead of the painted cone and the plain hiss. */
export const realNitro = signal(true);
/** Bavarian engine sound, chosen in the DEV menu or the test pilot panel. Ids follow `pipeSound` in vehicle-audio.js. */
export const bavarianSound = signal(1);
export const bavarianSounds = [
  { id: 2, name: 'Primeira versão', detail: 'Mais limpo e agudo, feito sem vídeo de referência' },
  { id: 0, name: 'Ronco que borbulha', detail: 'Grave e irregular, do primeiro vídeo' },
  { id: 1, name: 'GTR com engrenagens · padrão', detail: 'Motor liso com canto das engrenagens, do segundo vídeo' },
] as const;
