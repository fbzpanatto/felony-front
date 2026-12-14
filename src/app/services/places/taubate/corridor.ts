import { loadCampos } from '../../challenges/mountain/campos-data';
import { MathUtils } from 'three';
import { loadSp070, type Sp070Axis, type Sp070Pack } from '../sp070/sp070-pack';

function join(a: Sp070Axis, b: Sp070Axis): Sp070Axis {
  const points = new Float64Array(a.points.length + b.points.length - 3);
  points.set(a.points);
  points.set(b.points, a.points.length - 3);
  const stations = [0];
  for (let i = 3; i < points.length; i += 3) {
    stations.push(stations.at(-1)! + Math.hypot(points[i]! - points[i-3]!, points[i+2]! - points[i-1]!));
  }
  const lengthM = stations.at(-1)!;
  return {
    points, stations, lengthM, count: stations.length, stepM: 10,
    sections: [...a.sections, ...b.sections.map(s => ({ ...s, fromIndex: a.count - 1 + s.fromIndex }))],
    kmMarks: [...a.kmMarks, ...b.kmMarks.map(([m, km, quality]) => [stations[a.count-1]! + m, km, quality] as const)],
  };
}

export async function loadCorridor(): Promise<Sp070Pack> {
  const [highway, link] = await Promise.all([loadSp070(), loadSp070('/assets/places/taubate/v1/'), loadCampos()]);
  if (!link.townLoopCm?.length) throw new Error('Missing Campos entrance circulation');
  return {
    axes: { e: join(highway.axes.e, link.axes.e), w: join(link.axes.w, highway.axes.w) },
    altitudeOffsetM: highway.altitudeOffsetM,
    townLoopCm: link.townLoopCm,
    pois: [...highway.pois, ...link.pois],
    hasTile: (i,j) => highway.hasTile(i,j) || link.hasTile(i,j),
    heightAt: (x,z) => {
      if (z >= -15760) return highway.heightAt(x,z);
      if (z <= -15900) return link.heightAt(x,z);
      return MathUtils.lerp(highway.heightAt(x,z), link.heightAt(x,z), MathUtils.smoothstep(-z,15760,15900));
    },
  };
}
