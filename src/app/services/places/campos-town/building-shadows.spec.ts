import * as T from 'three';
import { canopyShadowMaterial } from '../../graphics/canopy-shadow';
import { BuildingShadows } from './building-shadows';

describe('Campos building shadows', () => {
  it('batches the transformed silhouettes without drawing the full models', () => {
    const root = new T.Group();
    const shadows = new BuildingShadows();
    shadows.attach(root);
    expect(root.children.length).toBe(0);
    const model = new T.BoxGeometry(1, 1, .5).translate(0, .5, 0);
    const transform = new T.Matrix4().makeRotationY(Math.PI/2)
      .scale(new T.Vector3(10, 20, 8)).setPosition(12, 3, 0);
    shadows.add(model, transform);
    shadows.add(model, transform.setPosition(-12, 3, 0));
    shadows.attach(root);
    expect(root.children.length).toBe(1);
    const mesh = root.children[0] as T.Mesh;
    expect(mesh.castShadow).toBeTrue();
    expect(mesh.material).toBe(canopyShadowMaterial);
    expect(canopyShadowMaterial.visible).toBeFalse();
    mesh.geometry.computeBoundingBox();
    const box = mesh.geometry.boundingBox!;
    expect(box.min.x).toBeCloseTo(-13.92);
    expect(box.max.x).toBeCloseTo(13.92);
    expect(box.min.y).toBeCloseTo(3);
    expect(box.max.y).toBeCloseTo(22.2);
    expect(box.max.z).toBeCloseTo(4.8);
    mesh.geometry.dispose();
    model.dispose();
  });
});
