import { Mesh, MeshBasicMaterial, MeshStandardMaterial, OrthographicCamera, RingGeometry, Scene, ShaderMaterial, WebGLRenderer } from 'three';
import { PixelWheels } from './pixel-wheels';

describe('Pixel wheel finishes', () => {
  const sky = new ShaderMaterial({ uniforms: { night: { value: 0 } } });

  it('reuses a shared kit and restores its original materials even if a wheel is submitted twice', () => {
    const wheels = new PixelWheels();
    const kit = [new MeshStandardMaterial(), new MeshStandardMaterial(), new MeshBasicMaterial()];
    const a = new Mesh(undefined, kit), b = a.clone(), c = a.clone();
    b.material = c.material = kit;
    c.visible = false;
    wheels.apply([a, b, c], sky);
    const styled = a.material;
    expect(styled).not.toBe(kit);
    expect(styled[1]).not.toBe(kit[1]);
    expect(styled[2]).toBe(kit[2]);
    expect(b.material).toBe(styled);
    expect(c.material).toBe(kit);
    wheels.apply([a], sky);
    wheels.restore();
    expect(a.material).toBe(kit);
    expect(b.material).toBe(kit);
    wheels.apply([b], sky);
    expect(b.material).toBe(styled);
    wheels.dispose();
    expect(b.material).toBe(kit);
  });

  it('keeps the upper rim lit while the wheel spins and dims it at night', () => {
    const renderer = new WebGLRenderer();
    renderer.setSize(32, 32);
    const wheels = new PixelWheels();
    const camera = new OrthographicCamera(-1, 1, 1, -1, .1, 10);
    camera.position.x = 4;
    camera.lookAt(0, 0, 0);
    const rim = new Mesh(new RingGeometry(.55, .9, 32).rotateY(Math.PI / 2), new MeshStandardMaterial());
    const scene = new Scene().add(rim);
    const gl = renderer.getContext();
    const sample = (spin: number, night: number) => {
      sky.uniforms['night'].value = night;
      rim.rotation.x = spin;
      wheels.apply([rim], sky);
      renderer.render(scene, camera);
      wheels.restore();
      const column = new Uint8Array(32 * 4);
      gl.readPixels(16, 0, 1, 32, gl.RGBA, gl.UNSIGNED_BYTE, column);
      return { upper: column[27 * 4], lower: column[4 * 4] };
    };
    try {
      const day = sample(0, 0);
      expect(day.upper).toBeGreaterThan(day.lower);
      expect(sample(Math.PI / 2, 0)).toEqual(day);
      expect(sample(0, 1).upper).toBeLessThan(day.upper);
      expect(gl.getError()).toBe(0);
    } finally {
      sky.uniforms['night'].value = 0;
      wheels.dispose();
      rim.geometry.dispose();
      rim.material.dispose();
      renderer.dispose();
    }
  });

  it('tracks material swaps for single-material wheels without disposing the source', () => {
    const wheels = new PixelWheels();
    const source = new MeshStandardMaterial();
    const wheel = new Mesh(undefined, source);
    wheels.apply([wheel], sky);
    const finish = wheel.material;
    spyOn(source, 'dispose');
    spyOn(finish, 'dispose');
    wheels.restore();
    const replacement = new MeshStandardMaterial();
    wheel.material = replacement;
    wheels.apply([wheel], sky);
    expect(wheel.material).not.toBe(finish);
    wheels.dispose();
    expect(wheel.material).toBe(replacement);
    expect(source.dispose).not.toHaveBeenCalled();
    expect(finish.dispose).toHaveBeenCalledTimes(1);
  });
});
