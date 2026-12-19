import * as THREE from 'three';
import { pixelCoat } from './pixel-coat';
import { PlayerReflections } from './player-reflections';
import { PostProcessingService } from '../post-processing.service';
import { PixelArtPass, pixelScale } from './pixel-art';

describe('Pixel Art 3D', () => {
  it('uses integer blocks and keeps the same detail at 720p and 1080p', () => {
    expect(pixelScale(1280, 720)).toBe(2);
    expect(pixelScale(1920, 1080)).toBe(3);
    expect(pixelScale(1080, 1920)).toBe(3);
  });

  it('preserves the pixel grid across quality changes and restores the latest regular ratio', () => {
    const renderer = new THREE.WebGLRenderer();
    const post = new PostProcessingService();
    const canvas = renderer.domElement;
    canvas.style.imageRendering = 'auto';
    renderer.setDrawingBufferSize(1280, 720, .8);
    post.init(renderer, new THREE.Scene(), new THREE.OrthographicCamera());
    spyOn(renderer, 'render');
    const grid = () => {
      const target = post['pixels']!['target'];
      return [target.width - 2, target.height - 2];
    };
    try {
      post.pixelArt.set(true);
      post.render(.016);
      expect(grid()).toEqual([640, 360]);
      expect(canvas.style.imageRendering).toBe('pixelated');
      const resize = spyOn(renderer, 'setDrawingBufferSize').and.callThrough();
      post.render(.016);
      expect(resize).not.toHaveBeenCalled();
      for (const ratio of [.85, 1, .75]) {
        renderer.setDrawingBufferSize(1280, 720, ratio);
        post.setSize(1280, 720, ratio);
        post.render(.016);
        expect(grid()).toEqual([640, 360]);
        expect([canvas.width, canvas.height]).toEqual([1280, 720]);
      }
      renderer.setDrawingBufferSize(1920, 1080, .8);
      post.setSize(1920, 1080, .8);
      post.setCamera(new THREE.PerspectiveCamera());
      post.render(.016);
      expect(grid()).toEqual([640, 360]);
      post.pixelArt.set(false);
      spyOn(post['composer'], 'render');
      post.render(.016);
      expect([canvas.width, canvas.height]).toEqual([1536, 864]);
      expect(canvas.style.imageRendering).toBe('auto');
      expect(renderer.getPixelRatio()).toBe(.8);
    } finally {
      post.dispose();
      renderer.dispose();
    }
  });

  it('bounds pixel output on large screens and releases the override on disposal', () => {
    const renderer = new THREE.WebGLRenderer();
    const post = new PostProcessingService();
    renderer.setDrawingBufferSize(3840, 2160, .25);
    post.init(renderer, new THREE.Scene(), new THREE.PerspectiveCamera());
    spyOn(renderer, 'render');
    try {
      post.pixelArt.set(true);
      post.render(.016);
      expect(renderer.domElement.width).toBe(1920);
      expect(renderer.domElement.height).toBe(1080);
      post.dispose();
      expect(renderer.getPixelRatio()).toBe(.25);
      expect(renderer.domElement.style.imageRendering).toBe('');
    } finally {
      post.dispose();
      renderer.dispose();
    }
  });

  it('holds the orthographic grid still and compensates the remaining motion in the blit', () => {
    const camera = new THREE.OrthographicCamera(-320, 320, 180, -180, .1, 100);
    const scene = new THREE.Scene();
    const pass = new PixelArtPass();
    const positions: number[] = [];
    const offsets: number[] = [];
    const renderer = {
      domElement: { width: 1280, height: 720 },
      getRenderTarget: () => null,
      setRenderTarget: () => {},
      render: (object: THREE.Object3D) => {
        if (object === scene) positions.push(new THREE.Vector3().project(camera).x);
        else if (object instanceof THREE.Mesh && object.material === pass['material']) offsets.push(pass['crop'].z * pass['target'].width);
      },
    } as unknown as THREE.WebGLRenderer;
    for (const x of [0, .25, .75]) {
      camera.position.set(x, 0, 10);
      pass.render(renderer, scene, camera);
    }
    expect(positions[1]).toBeCloseTo(positions[0], 7);
    expect(positions[2] - positions[0]).toBeCloseTo(-2 / 642, 7);
    expect(offsets[1] - offsets[0]).toBeCloseTo(.25, 7);
    expect(offsets[2] - offsets[0]).toBeCloseTo(-.25, 7);
    pass.dispose();
  });

  it('keeps ordered shading on the scene grid and protects saturated paint', () => {
    const renderer = new THREE.WebGLRenderer();
    const camera = new THREE.OrthographicCamera(-8, 8, 8, -8, .1, 100);
    const scene = new THREE.Scene();
    const pass = new PixelArtPass();
    const gl = renderer.getContext();
    renderer.setSize(32, 32);
    const sample = (x: number, night = 0) => {
      camera.position.set(x, 0, 10);
      pass.render(renderer, scene, camera, night);
      const pixels = new Uint8Array(32 * 4);
      gl.readPixels(0, 8, 32, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      return pixels;
    };
    try {
      scene.background = new THREE.Color(.18, .18, .18);
      const day = sample(0);
      expect(day.slice(0, 4)).toEqual(day.slice(4, 8));
      expect(day.slice(0, 8)).not.toEqual(day.slice(8, 16));
      expect(sample(1).slice(0, 120)).toEqual(day.slice(8));
      expect(sample(0, 1)).not.toEqual(day);
      scene.background.setRGB(1, 0, 0);
      const paint = sample(0);
      expect(paint.slice(0, 8)).toEqual(paint.slice(8, 16));
      expect(paint[0]).toBeGreaterThan(paint[2]);
      expect(gl.getError()).toBe(0);
    } finally {
      pass.dispose();
      renderer.dispose();
    }
  });

  it('inks the inside edge of glossy panels without outlining the surrounding scene', () => {
    const renderer = new THREE.WebGLRenderer();
    renderer.setSize(32, 32);
    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-8, 8, 8, -8, .1, 100);
    camera.position.z = 10;
    const pass = new PixelArtPass();
    const reflections = new PlayerReflections();
    const sky = new THREE.ShaderMaterial({ uniforms: {
      topColor: { value: new THREE.Color() }, bottomColor: { value: new THREE.Color() },
      sunDir: { value: new THREE.Vector3(0, 1, 0) }, sunColor: { value: new THREE.Color() },
      night: { value: 0 },
    } });
    const paint = new THREE.MeshStandardMaterial({ emissive: 0x990808, roughness: .3 });
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(8, 8), paint);
    panel.geometry.userData['paintIndex'] = 0;
    scene.add(panel);
    const gl = renderer.getContext();
    const sample = () => {
      pass.render(renderer, scene, camera);
      const row = new Uint8Array(32 * 4);
      gl.readPixels(0, 16, 32, 1, gl.RGBA, gl.UNSIGNED_BYTE, row);
      return row;
    };
    try {
      const plain = sample();
      reflections.apply(panel, sky);
      const styled = sample();
      expect(styled.slice(0, 32)).toEqual(plain.slice(0, 32));
      expect(styled[8 * 4]).toBeLessThan(styled[16 * 4]);
      camera.zoom = 16;
      camera.updateProjectionMatrix();
      panel.scale.setScalar(1 / camera.zoom);
      const close = sample();
      expect(close[8 * 4]).toBeLessThan(close[16 * 4] * .6);
      expect(close[8 * 4]).toBeLessThan(styled[8 * 4]);
      expect(close.slice(0, 32)).toEqual(styled.slice(0, 32));
      expect(styled[8 * 4 + 3]).toBe(255);
      expect(pixelCoat.value).toBeFalse();
      expect(gl.getError()).toBe(0);
    } finally {
      reflections.dispose();
      paint.dispose();
      panel.geometry.dispose();
      pass.dispose();
      sky.dispose();
      renderer.dispose();
    }
  });

  it('restores the Y lens and renderer target even if the scene throws', () => {
    const camera = new THREE.PerspectiveCamera(40, 16 / 9, .5, 2000);
    camera.setViewOffset(16, 9, 0, -.5, 16, 9);
    const original = camera.projectionMatrix.clone();
    const inverse = camera.projectionMatrixInverse.clone();
    const previous = new THREE.WebGLRenderTarget();
    const renderer = {
      domElement: { width: 1365, height: 767 },
      getRenderTarget: () => previous,
      setRenderTarget: jasmine.createSpy(),
      render: () => {
        expect(pixelCoat.value).toBeTrue();
        throw new Error('interrupted');
      },
    } as unknown as THREE.WebGLRenderer;
    const pass = new PixelArtPass();
    expect(() => pass.render(renderer, new THREE.Scene(), camera)).toThrowError('interrupted');
    expect(pixelCoat.value).toBeFalse();
    expect(camera.projectionMatrix.equals(original)).toBeTrue();
    expect(camera.projectionMatrixInverse.equals(inverse)).toBeTrue();
    expect(renderer.setRenderTarget).toHaveBeenCalledWith(previous);
    pass.dispose();
    previous.dispose();
  });

  it('reuses the target, responds to resize and returns to the original pipeline', () => {
    const renderer = new THREE.WebGLRenderer();
    const post = new PostProcessingService();
    renderer.setSize(96, 54);
    post.init(renderer, new THREE.Scene(), new THREE.OrthographicCamera());
    const regular = spyOn(post['composer'], 'render');
    try {
      expect(post.pixelArt()).toBeFalse();
      expect(post['pixels']).toBeUndefined();
      post.pixelArt.set(true);
      post.render(.016);
      const target = post['pixels']!['target'];
      const graded = post['pixels']!['graded'];
      expect(target.width).toBe(50);
      expect(target.texture.magFilter).toBe(THREE.NearestFilter);
      post.pixelArt.set(false);
      post.render(.016);
      expect(regular).toHaveBeenCalledTimes(1);
      renderer.setSize(128, 72);
      post.setNight(.75);
      post.setCamera(new THREE.PerspectiveCamera());
      post.pixelArt.set(true);
      post.render(.016);
      expect(post['pixels']!['target']).toBe(target);
      expect(target.width).toBe(66);
      expect(post['pixels']!['graded']).toBe(graded);
      expect(graded.width).toBe(66);
      expect(post['pixels']!['night'].value).toBe(.75);
      expect(post['pixels']!['grid'].lengthSq()).toBe(0);
      expect(renderer.getContext().getError()).toBe(0);
    } finally {
      post.dispose();
      renderer.dispose();
    }
  });

  it('draws the shared speed blur in blocks and compiles the blit', () => {
    const renderer = new THREE.WebGLRenderer();
    renderer.setDrawingBufferSize(1280, 720, 1);
    const post = new PostProcessingService();
    post.init(renderer, new THREE.Scene(), new THREE.OrthographicCamera());
    const errors = spyOn(console, 'error').and.callThrough();
    try {
      post.pixelArt.set(true);
      post.setSpeedBlur(1, 1, .3, .6);
      post.render(.016);
      const uniforms = post['pixels']!['material'].uniforms;
      expect(uniforms['blur'].value).toBe(post.speedBlurLevel());
      expect(uniforms['blur'].value).toBeGreaterThan(0);
      expect(uniforms['blurCenter'].value.toArray()).toEqual([.3, .6]);
      expect(uniforms['cells'].value.toArray()).toEqual([642, 362]);
      post.setSpeedBlur(0, 1, .3, .6);
      post.render(.016);
      expect(uniforms['blur'].value).toBe(0);
      expect(errors).not.toHaveBeenCalled();
    } finally {
      post.dispose();
      renderer.dispose();
    }
  });
});
