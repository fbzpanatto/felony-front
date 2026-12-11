import { barrelRoof, block, cached, colonnadeGeo, Faces, gablePrism, gableRoof, merged, pyramidGeo, tankGeo, tankFittings, signIndex } from './building-kit';
import { GROUND_H, Job, civicCornerPiers, eachFace, entrance, entryShell, flatRoof, frontPlate, groundFaces, plantRoom, roofCap, shellFaces, tier } from './facade-parts';
import { outlinedSign } from './market-vila-sign';
import { recessedLobby } from './storefront';

export function hospital(job: Job): void {
  const { p, h } = job;
  const clinic = { ...job, wall: 'laWhite', trim: 'laTrimConcrete' };
  const base = { ...clinic, h: GROUND_H, floors: 1 };
  if (job.reservationGeometry) {
    shellFaces(base, 'wide', 4);
    entrance(base, 0);
  } else {
    groundFaces({ ...base, openCorners: true, exteriorWallOnly: true });
    recessedLobby(base, 'civic', 1.15);
  }
  flatRoof(base, false);
  const width = p.w * (job.reservationGeometry ? 0.76 : 0.62);
  const depth = p.d * (job.reservationGeometry ? 0.7 : 0.54);
  const shift = job.reservationGeometry ? 0 : -0.16 * p.d;
  const side = job.reservationGeometry ? 0 : (p.roll(716) < 0.5 ? -1 : 1) * p.w * 0.12;
  tier(job.reservationGeometry ? clinic : { ...clinic, exteriorWallOnly: true, openCorners: true },
    width, depth, GROUND_H + 0.1, h, 'ribbon', 4.5, side, shift);
  roofCap(clinic, side, shift, width, depth, h);
  if (!job.reservationGeometry) {
    p.piece('centralBlue', outlinedSign('HOSPITAL', false), 0, 3.38, p.d / 2 + 0.035, Math.min(6.8, p.w * 0.3), 0.32, 1, 0, 1);
    const cross = cached('hospital-cross-relief', () => {
      const f = new Faces();
      for (const [l, r, low, high] of [[-0.5, 0.5, -0.15, 0.15], [-0.15, 0.15, 0.15, 0.5], [-0.15, 0.15, -0.5, -0.15]]) {
        f.poly([[l, low, 0], [r, low, 0], [r, high, 0], [l, high, 0]]);
      }
      return f.build();
    });
    p.piece('shopCrossRed', cross, -Math.min(4.3, p.w * 0.23), 3.38, p.d / 2 + 0.035, 0.48, 0.48, 1, 0, 1);
    return;
  }
  p.box('shopPlateRed', 0, 3.15, p.d / 2 + 0.7, p.w * 0.55, 0.25, 1.4);
  eachFace(job, (span, u, v, nu, nv) => {
    const x = u - nu * 0.02, z = v - nv * 0.02;
    p.box('shopCrossRed', x, 2.3, z, nu ? 0.12 : 0.9, 0.26, nu ? 0.9 : 0.12);
    p.box('shopCrossRed', x, 2.3, z, nu ? 0.12 : 0.26, 0.9, nu ? 0.26 : 0.12);
  });
}

export function library(job: Job): void {
  const { p, h } = job;
  const base = { ...job, h: h - 1.1 };
  const reserve = job.reservationGeometry;
  entryShell(reserve ? base : { ...base, storefrontDepth: 0.52 }, 'tall', 3.7, 0, reserve ? undefined : 1.12);
  flatRoof(base, false);
  const width = p.w * 0.68, depth = p.d * 0.45;
  p.box('shopGlass', 0, h - 0.7, 0, width, 0.6, depth);
  p.piece(job.wall, gablePrism(), 0, h - 0.4, 0, reserve ? width : width - 0.08, reserve ? 0.4 : 0.37, depth, 0, 1);
  p.piece(p.pick(job.style.tileRoofs, 600), gableRoof(), 0, h - 0.4, 0, reserve ? width : width + 0.14, 0.4, reserve ? depth : depth + 0.16, 0, 1);
  if (!reserve) {
    const front = p.d / 2;
    const portal = cached('library-stone-portal', () => {
      const dressing = (u: number, y: number, v: number, w: number, h: number, d: number, underside: boolean) => {
        const geometry = block(u, y, v, w, h, d);
        const indices = geometry.index!.array;
        // BoxGeometry groups 3 and 5 face the sidewalk and wall.
        geometry.setIndex(geometry.groups.flatMap(({ start, count }, side) =>
          side === 5 || side === 3 && !underside ? [] : [...indices.slice(start, start + count)]));
        geometry.clearGroups();
        return geometry;
      };
      return merged([
        dressing(0, 3.4, 0.045, 0.34, 0.34, 0.36, true),
        ...[-0.14, 0.14].flatMap(u => [
          dressing(u, 0.30, 0.035, 0.041, 0.37, 0.28, false),
          dressing(u, 1.79, 0.03, 0.028, 2.7, 0.19, false),
          dressing(u, 3.17, 0.035, 0.039, 0.18, 0.27, true),
        ]),
      ]);
    });
    p.piece(job.trim, portal, 0, 0, front, p.w, 1, 1, 0, 1);
    p.piece('shopFrame', outlinedSign('BIBLIOTECA', false), 0, 3.4, front + 0.255, p.w * 0.25, 0.23, 1, 0, 1);
    civicCornerPiers(base, 0, base.h);
    return;
  }
  p.piece(job.trim, colonnadeGeo(4, 0.06), 0, 0, p.d / 2 + 0.25, p.w * 0.7, 3.2, p.w * 0.042, 0, 1);
  p.box(job.trim, 0, 3.45, p.d / 2 + 0.25, p.w * 0.75, 0.5, 0.9);
  frontPlate(job, 3.45, p.w * 0.5, 0.36, 601, 0.6, signIndex('LIVROS'));
}

export function theater(job: Job): void {
  const { p, h } = job;
  const reserve = job.reservationGeometry;
  const base = { ...job, h: h - 1.8, openCorners: !reserve, storefrontDepth: reserve ? undefined : 0.245, entranceLayerGap: reserve ? undefined : 0.025 };
  entryShell(base, 'arched', 4, 0, reserve ? undefined : 1.28);
  p.piece('euZinc', barrelRoof(), 0, base.h, 0, p.w, 1.8, p.d, 0, 1);
  const stageDepth = p.d * 0.3;
  p.box(job.wall, 0, h - 1, -p.d * 0.3, p.w * 0.7, 2, stageDepth);
  roofCap(job, 0, -p.d * 0.3, p.w * 0.7, stageDepth, h, 0.4);
  if (reserve) {
    p.box(job.trim, 0, 3.3, p.d / 2 + 0.6, p.w * 0.7, 0.7, 1.2);
    frontPlate(job, 3.3, p.w * 0.6, 0.5, 610, 1.14, signIndex('TEATRO'));
    return;
  }
  const front = p.d / 2;
  p.piece('centralBronze', outlinedSign('TEATRO', false), 0, 3.43, front + 0.03, p.w * 0.34, 0.3, 1, 0, 1);
}

export function policeStation(job: Job): void {
  const { p, h } = job;
  const reserve = job.reservationGeometry;
  entryShell(reserve ? job : { ...job, openCorners: true, entranceLayerGap: 0.025 }, 'square', 3.4, 0, reserve ? undefined : 1.1);
  flatRoof(job, false);
  if (reserve) {
    p.box('shopPlateBlue', 0, 3.3, p.d / 2 + 0.45, p.w * 0.65, 0.6, 0.9);
    frontPlate(job, 3.3, p.w * 0.55, 0.42, 620, 0.84, signIndex('POLICIA'));
  } else p.piece('centralBlue', outlinedSign('POLÍCIA', false), 0, 3.42, p.d / 2 + 0.035, p.w * 0.31, 0.28, 1, 0, 1);
  const side = p.roll(621) < 0.5 ? -1 : 1;
  p.box('shopPipe', side * p.w * 0.3, h + 1.05, 0, 0.1, 2.1, 0.1);
  p.box('shopPipe', side * p.w * 0.3, h + 1.7, 0, 1.2, 0.05, 0.05);
  plantRoom(job, -side * p.w * 0.26, 0, Math.max(2.6, p.w * 0.24), p.d * 0.35, h + 0.1, 2.2);
}

export function busTerminal(job: Job): void {
  const { p, h } = job;
  const base = { ...job, h: h - 1.4, floors: 2 };
  if (!job.reservationGeometry) {
    const front = p.d / 2;
    const roofBays = job.left && job.right && job.back ? Math.max(6, Math.floor(p.w / 3)) : 1;
    entryShell({ ...base, openCorners: true, lobbyFinish: 'civic' }, 'ribbon', 5, 0, 1.45);
    const platformRoof = cached(`terminal-platform-roof-${roofBays}`, () => {
      const f = new Faces();
      for (const [rear, backY, near, frontY] of [[-0.5, 0.1, -0.255, 1.33], [-0.255, 0.14, 0.015, 1.14]]) {
        f.poly([[-0.5, backY, rear], [-0.5, frontY, near], [0.5, frontY, near], [0.5, backY, rear]]);
        f.poly([[-0.5, 0, rear], [-0.5, 0, near], [-0.5, frontY, near], [-0.5, backY, rear]]);
        f.poly([[0.5, 0, near], [0.5, 0, rear], [0.5, backY, rear], [0.5, frontY, near]]);
        f.poly([[0.5, 0, rear], [-0.5, 0, rear], [-0.5, backY, rear], [0.5, backY, rear]]);
        for (let bay = 1; bay < roofBays; bay++) {
          const x = bay / roofBays - 0.5;
          f.poly([[x - 0.003, backY, rear], [x - 0.003, frontY, near], [x, frontY + 0.055, near], [x, backY + 0.055, rear]]);
          f.poly([[x, backY + 0.055, rear], [x, frontY + 0.055, near], [x + 0.003, frontY, near], [x + 0.003, backY, rear]]);
        }
      }
      return f.build();
    });
    p.piece('shopRoofLight', platformRoof, 0, base.h, 0, p.w, 1, p.d, 0, 1);
    const clerestories = cached('terminal-roof-clerestories', () => {
      const f = new Faces();
      for (const [v, low, high] of [[-0.255, 0.14, 1.33], [0.015, 0.48, 1.14]]) {
        f.poly([[-0.5, low, v], [0.5, low, v], [0.5, high, v], [-0.5, high, v]]);
      }
      return f.build();
    });
    p.piece('shopSkylight', clerestories, 0, base.h, 0, p.w, 1, p.d, 0, 1);
    if (roofBays > 1) {
      const mullions = cached(`terminal-clerestory-mullions-${roofBays}`, () => {
        const f = new Faces();
        for (const [v, low, high] of [[-0.252, 0.18, 1.30], [0.018, 0.51, 1.11]]) {
          for (let bay = 1; bay < roofBays; bay++) {
            const x = bay / roofBays - 0.5;
            f.poly([[x - 0.002, low, v], [x + 0.002, low, v], [x + 0.002, high, v], [x - 0.002, high, v]]);
          }
        }
        return f.build();
      });
      p.piece('centralBlue', mullions, 0, base.h, 0, p.w, 1, p.d, 0, 1);
    }
    const concourseRoof = cached('terminal-concourse-roof', () => {
      const f = new Faces();
      f.poly([[-0.5, 0.48, 0.015], [-0.5, 0.29, 0.51], [0.5, 0.29, 0.51], [0.5, 0.48, 0.015]]);
      f.poly([[-0.5, 0.04, 0.51], [0.5, 0.04, 0.51], [0.5, 0.29, 0.51], [-0.5, 0.29, 0.51]]);
      f.poly([[-0.5, 0.04, 0.015], [-0.5, 0.04, 0.51], [-0.5, 0.29, 0.51], [-0.5, 0.48, 0.015]]);
      f.poly([[0.5, 0.04, 0.51], [0.5, 0.04, 0.015], [0.5, 0.48, 0.015], [0.5, 0.29, 0.51]]);
      return f.build();
    });
    p.piece('centralBlue', concourseRoof, 0, base.h, 0, p.w, 1, p.d, 0, 1);
    p.piece('centralBlue', outlinedSign('RODOVIÁRIA', false), 0, 3.57, front + 0.03, Math.min(7.4, p.w * 0.31), 0.22, 1, 0, 1);
    return;
  }
  shellFaces(base, 'ribbon', 5);
  entrance(base, 0);
  const count = Math.max(2, Math.min(4, Math.round(p.w / 8)));
  const width = p.w / count;
  for (let i = 0; i < count; i++) {
    const u = -p.w / 2 + (i + 0.5) * width;
    p.piece('shopSteel', barrelRoof(), u, base.h, 0, width, 1.4, p.d, 0, 1);
    p.box(job.trim, u, 3.3, p.d / 2 + 0.75, width - 0.12, 0.2, 1.5);
    p.box('shopPlateBlue', u, 2.98, p.d / 2 + 1.42, 1, 0.44, 0.1);
  }
  frontPlate(job, 3.72, p.w * 0.5, 0.64, 630, 1.4, signIndex('TERMINAL'));
}

export function waterTower(job: Job): void {
  const { p, h } = job;
  const width = Math.min(p.w, p.d) * 0.62;
  const tankH = Math.min(4, h * 0.3);
  const deck = h - tankH * 1.06;
  const leg = width * 0.32;
  p.box('standConcrete', 0, 0.15, 0, p.w, 0.3, p.d);
  for (const x of [-1, 1]) for (const z of [-1, 1]) {
    p.box('standConcrete', x * leg, 0.45, z * leg, 1.1, 0.3, 1.1);
    p.box('shopSteel', x * leg, deck / 2 + 0.3, z * leg, 0.34, deck - 0.6, 0.34);
  }
  for (const y of [deck * 0.38, deck * 0.7]) {
    p.box('shopSteel', 0, y, leg, leg * 2, 0.16, 0.2);
    p.box('shopSteel', 0, y, -leg, leg * 2, 0.16, 0.2);
    p.box('shopSteel', leg, y, 0, 0.2, 0.16, leg * 2);
    p.box('shopSteel', -leg, y, 0, 0.2, 0.16, leg * 2);
  }
  p.box('shopSteel', 0, deck - 0.1, 0, width * 0.94, 0.2, width * 0.94);
  p.piece('shopTank', tankGeo(), 0, deck, 0, width, tankH, width, 0, 1);
  p.piece('tankFittings', tankFittings(), 0, deck, 0, width, tankH, width, 0, 1);
  p.piece('houseRoofSlate', pyramidGeo(), 0, deck + tankH, 0, width * 0.96, tankH * 0.4, width * 0.96, 0, 1);
}
