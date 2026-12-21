import * as T from 'three';
import { Vehicle } from '../../../models/vehicle';
import { CAMPOS_TOP } from '../../../models/world-descriptor';
import { CAPIVARI_LINE } from './bus-line';
import { loadPassengers, PassengerBatch } from './passenger-batch';
import { loadTown } from './town-loader';
import { TownPassengers } from './town-passengers';
import { setCharacterStyle } from '../../graphics/anime-character';
import { civilians } from '../../game/anime-player/cast';

describe('Capivari passenger GLB', () => {
  it('keeps each passenger shape through waiting, walking and stepping up', async () => {
    const source=await loadPassengers(), batch=new PassengerBatch(source);
    const actors=source.scene.children.filter((node):node is T.Mesh=>node instanceof T.Mesh);
    expect(actors.map(actor=>actor.name)).toEqual(civilians.map(person=>person.name));
    const probe=actors[0].clone();
    for(const [id,actor] of actors.entries()) {
      expect(actor.geometry).toBe(probe.geometry);
      expect(actor.scale.y).toBeCloseTo(civilians[id].height,3);
      for(const [distance,step] of [[0,-1],[.12,-1],[.85,-1],[1,.27]]) {
        batch.begin(0,0,0);
        batch.add(id,0,0,0,0,.1,distance,step);
        batch.finish();
        batch.mesh.getMorphAt(0,probe);
        const weights=probe.morphTargetInfluences!;
        expect(weights.every(Number.isFinite)).toBeTrue();
        const pose=actor.morphTargetDictionary!['wait_'+actor.name];
        expect(weights[pose]).withContext(actor.name).toBeCloseTo(distance===0?1:distance===.12?.5:0,4);
        for(let i=1;i<civilians.length;i++) {
          expect(weights[i-1]).withContext(actor.name).toBe(Number(i===id));
        }
      }
    }
    batch.mesh.dispose();
  });

  it('varies upper-body motion while keeping the same foot contacts', async () => {
    const source=await loadPassengers();
    const first=source.scene.children[0] as T.Mesh;
    const shape=first.morphTargetDictionary!['armSwing'];
    const swing=first.geometry.morphAttributes.position![shape];
    const body=first.geometry.getAttribute('position');
    let moved=0;
    for(let i=0;i<swing.count;i++) {
      const length=Math.hypot(swing.getX(i),swing.getY(i),swing.getZ(i));
      if(body.getY(i)<.35) expect(length).toBe(0);
      if(length>.015) moved++;
    }
    expect(moved).toBeGreaterThan(0);
    const board=source.animations.find(clip=>clip.name==='board')!;
    const amplitudes=board.tracks.map(track=>track.values[shape]);
    expect(new Set(amplitudes).size).toBeGreaterThan(1);
  });

  it('renders one batch through boarding and hides unloaded queues', async () => {
    const [world, asset] = await Promise.all([loadTown(), loadPassengers()]);
    const scene = new T.Scene(), root = new T.Group();
    scene.add(root, new T.AmbientLight());
    const batch = new PassengerBatch(asset), mesh = batch.mesh;
    for (const target of mesh.geometry.morphAttributes.position!) {
      expect(target.array.every(Number.isFinite)).toBeTrue();
    }
    const queues = new TownPassengers(world, scene, batch);
    queues.shelter(root, 7906.51 - CAMPOS_TOP.x, -48820.57 - CAMPOS_TOP.z, .29, () => 0);
    const stop = CAPIVARI_LINE[0];
    const idle = { boardingStop: -1, boardingSeconds: 0, lastServed: -1 };
    queues.update(.1, stop.x, stop.z, null, idle);
    expect(mesh.count).toBe(3);
    expect(mesh.castShadow).toBeFalse();
    const camera = new T.OrthographicCamera(-5, 5, 3, -3, .1, 30);
    camera.position.copy(mesh.position).add(new T.Vector3(0, 1, 10));
    const renderer = new T.WebGLRenderer({ alpha: true });
    try {
      renderer.setSize(180, 108);
      const gl = renderer.getContext();
      const draw = () => {
        renderer.render(scene, camera);
        const pixels = new Uint8Array(180 * 108 * 4);
        gl.readPixels(0, 0, 180, 108, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
        expect(gl.getError()).toBe(gl.NO_ERROR);
        expect(pixels.some(v => v > 0)).toBeTrue();
        expect(renderer.info.render.calls).toBe(1);
        expect(renderer.info.render.triangles).toBeLessThanOrEqual(mesh.count * 1500);
      };
      draw();
      setCharacterStyle(scene,true);
      draw();
      const before = mesh.instanceMatrix.array.slice();
      const bus = new Vehicle('player', 'bus', 0);
      bus.pos.set(stop.x, stop.z);
      bus.angle = -1.29;
      bus.roadY = stop.y;
      const board = (boardingSeconds: number) =>
        queues.update(.1, stop.x, stop.z, bus, { ...idle, boardingStop: 0, boardingSeconds });
      board(1);
      expect(mesh.instanceMatrix.array).not.toEqual(before);
      draw();
      board(2.55);
      draw();
      board(2.8);
      expect(mesh.count).toBe(2);
      board(3.48);
      expect(mesh.visible).toBeFalse();
      queues.update(.1, stop.x, stop.z, bus, { boardingStop: 0, boardingSeconds: 1, lastServed: 5 });
      expect(mesh.count).toBe(6);
      draw();
      board(3.48);
      expect(mesh.visible).toBeFalse();
      queues.update(.1, stop.x, stop.z, bus, { ...idle, lastServed: 0 });
      expect(mesh.visible).toBeFalse();
      queues.update(.1, stop.x, stop.z, null, idle);
      expect(mesh.visible).toBeTrue();
      queues.update(.1, stop.x + 100, stop.z, null, idle);
      expect(mesh.visible).toBeFalse();
      root.removeFromParent();
      queues.update(.1, stop.x, stop.z, null, idle);
      expect(mesh.visible).toBeFalse();
    } finally {
      mesh.dispose();
      renderer.dispose();
    }
  }, 30000);
});
