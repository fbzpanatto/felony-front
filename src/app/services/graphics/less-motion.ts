/** The player asked the system for less motion. The street checks load these files without a browser, so it cannot be read bare. */
export const lessMotion: Pick<MediaQueryList, 'matches'> = typeof matchMedia === 'undefined' ? { matches: false } : matchMedia('(prefers-reduced-motion: reduce)');
