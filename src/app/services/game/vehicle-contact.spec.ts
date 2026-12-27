import { Vector2 } from 'three';
import { CONFIG } from '../../models/constants';
import { Vehicle } from '../../models/vehicle';
import { CAMPOS_TOP } from '../../models/world-descriptor';
import { loadTown } from '../places/campos-town/town-loader';
import { attachTrailer, followTrailer } from '../traffic/trailer';
import { SEMI_FIFTH_Z, SEMI_KINGPIN_Z, SEMI_TRAILER_AXLE_Z } from '../vehicles/stylized/semi/rig';
import { placeRoadCollide, setPlaceRoad } from './place-support';
import { rideStreetDeck, updateVehicleSupport } from './vehicle-support';

describe('Campos vehicle contact', () => {
  afterEach(() => setPlaceRoad(null));

  it('selects support and barriers per actor and preserves the sweep when leaving coverage', () => {
    const town = {
      covers: (x: number) => x < 0, groundY: () => 12,
      support: (v: Vehicle) => { v.roadY = 12; },
      collide: jasmine.createSpy().and.returnValue(false),
    };
    const corridor = { ...town, covers: (x: number) => x >= 1,
      support: (v: Vehicle) => { v.roadY = 4; }, collide: jasmine.createSpy().and.returnValue(false) };
    setPlaceRoad({ roadAt: x => x < 0 ? town : corridor });
    const player = new Vehicle('player', 'sedan', 0);
    const remote = new Vehicle('traffic', 'bus', 0);
    player.pos.set(-8, 0);
    remote.pos.set(2, 0);
    rideStreetDeck(player);
    rideStreetDeck(remote);
    expect(player.roadY).toBe(12);
    expect(remote.roadY).toBe(4);
    remote.pos.x = 0;
    placeRoadCollide(remote, new Vector2(), undefined, 2, 0);
    expect(corridor.collide).toHaveBeenCalled();
    expect(town.collide).not.toHaveBeenCalled();
    rideStreetDeck(remote);
    expect(remote.onPlaceRoad).toBeFalse();
    expect(remote.roadY).toBe(0);
  });

  it('keeps both axles and the articulated hitch on the SP-123 profile', async () => {
    const town = await loadTown();
    setPlaceRoad(town);
    const s = town.route!.sections.find((a, i, route) =>
      a.meters > 500 && i + 1 < route.length && Math.abs(a.p.y - route[i + 1].p.y) > 0.05)!;
    function check(v: Vehicle, h: number) {
      const y = town.groundY(v.pos.x + h * Math.sin(v.angle), v.pos.y + h * Math.cos(v.angle));
      expect(v.roadY + h * v.roadGrade).withContext(v.type).toBeCloseTo(y!, 7);
    }
    for (const dir of [-1, 1]) for (const kmh of [30, 60, 100]) {
      const player = new Vehicle('player', 'sedan', 0);
      const cop = new Vehicle('police', 'interceptor-c5', 0);
      const traffic = (['moto', 'bus', 'truck', 'semi'] as const).map(type => new Vehicle('traffic', type, 0));
      for (const v of [player, cop, ...traffic]) {
        v.pos.set(CAMPOS_TOP.x + s.p.x, CAMPOS_TOP.z + s.p.z);
        v.angle = Math.atan2(dir * s.tx, dir * s.tz);
        v.speed = kmh / 3.6;
        v.vel.set(Math.sin(v.angle), Math.cos(v.angle)).multiplyScalar(v.speed);
        const support = v.role === 'traffic' ? rideStreetDeck : updateVehicleSupport;
        support(v);
        const trailer = v.type === 'semi' ? attachTrailer(v) : null;
        const initial = v.angle;
        const ctl = { throttle: 1, brake: 0, steer: dir, handbrake: false };
        for (let i = 0; i < 12; i++) {
          v.step(CONFIG.FIXED_DT, ctl, true, v.roadGrade);
          support(v);
          followTrailer(v);
        }
        expect(v.onPlaceRoad).toBeTrue();
        expect(v.angle).not.toBeCloseTo(initial, 6);
        if (v === player) expect(v.speed).toBeGreaterThan(kmh / 3.6);
        const speed = v.speed;
        v.step(CONFIG.FIXED_DT, { ...ctl, throttle: 0, brake: 1 }, true, v.roadGrade);
        expect(v.speed).toBeLessThan(speed);
        if (v === player) {
          for (let i = 0; i < (kmh >= 60 ? 60 : 1) && !v.drifting; i++) {
            v.step(CONFIG.FIXED_DT, { ...ctl, handbrake: true }, true, v.roadGrade);
            support(v);
          }
          if (kmh >= 60) expect(v.drifting).toBeTrue();
        }
        support(v);
        check(v, v.wheelbase / 2);
        check(v, -v.wheelbase / 2);
        if (trailer) {
          followTrailer(v);
          check(trailer, SEMI_TRAILER_AXLE_Z);
          expect(trailer.roadY + trailer.roadGrade * SEMI_KINGPIN_Z)
            .toBeCloseTo(v.roadY + v.roadGrade * SEMI_FIFTH_Z, 8);
        }
      }
      player.angle = Math.atan2(dir * s.tz, -dir * s.tx);
      player.pos.set(CAMPOS_TOP.x + s.p.x, CAMPOS_TOP.z + s.p.z);
      player.vel.set(Math.sin(player.angle), Math.cos(player.angle)).multiplyScalar(kmh / 3.6);
      player.speed = kmh / 3.6;
      for (let i = 0; i < 60 && town.onRoad(player.pos.x, player.pos.y); i++) {
        updateVehicleSupport(player);
        player.step(CONFIG.FIXED_DT, { throttle: 1, brake: 0, steer: 0, handbrake: false }, true, player.roadGrade);
      }
      expect(town.onRoad(player.pos.x, player.pos.y)).toBeFalse();
      updateVehicleSupport(player);
      check(player, player.wheelbase / 2);
      check(player, -player.wheelbase / 2);
    }
  }, 120000);
});
