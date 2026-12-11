/** Dá ao Angular e ao navegador uma oportunidade de pintar antes do trabalho síncrono. */
export function loadingFrame(): Promise<void> {
  return new Promise(resolve => requestAnimationFrame(() => setTimeout(resolve, 0)));
}
