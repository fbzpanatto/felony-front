import type { ArtworkKind } from '../../models/collectibles';

export function artworkImage(kind: ArtworkKind, index: number) {
  return {
    label: (kind === 'cinema' ? 'Cartaz ' : 'Mural ') + (index + 1),
    src: `hud/collectibles/${kind}/${index}.webp`,
  };
}
