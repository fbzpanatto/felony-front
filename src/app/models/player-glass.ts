import { BufferGeometry, Group, Mesh } from 'three';

const windows = new WeakMap<BufferGeometry, { shell: BufferGeometry; glass: Mesh }>();

export function cachePlayerGlass(body: Mesh, split: (copy: Mesh) => void): void {
  const group = new Group();
  const copy = new Mesh(body.geometry.clone(), body.material);
  group.add(copy);
  split(copy);
  const glass = group.getObjectByName('glb_glass');
  if (glass instanceof Mesh) windows.set(body.geometry, { shell: copy.geometry, glass });
}

export function adaptPlayerGlass(source: BufferGeometry, target: BufferGeometry,
  adapt: (shell: BufferGeometry) => BufferGeometry): void {
  const parts = windows.get(source);
  if (parts) windows.set(target,{shell:adapt(parts.shell),glass:parts.glass});
}

export function attachPlayerGlass(panel: Mesh): (() => void) | undefined {
  const source = panel.geometry;
  const parts = windows.get(source);
  if (!parts) return;
  const glass = parts.glass.clone();
  panel.add(glass);
  panel.geometry = parts.shell;
  return () => {
    glass.removeFromParent();
    if (panel.geometry === parts.shell) panel.geometry = source;
  };
}
