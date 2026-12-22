import type { mountainSurvey, RallyStage } from '../../services/challenges/mountain/mountain-tracks';
import { roadBends } from '../../services/places/real-road/real-road';

export function rallyProfile(survey: ReturnType<typeof mountainSurvey>, stage: RallyStage) {
  const { axisMeters, stepMeters } = survey.properties;
  const road = roadBends(survey.bendAxis, { x: 0, z: 0 }, survey.bendNodes);
  const c = .5, s = Math.sqrt(3) / 2;
  const points = survey.geometry.coordinates.map((_, i) => {
    const { x, z } = road.at(i * stepMeters);
    return { x: c*x - s*z, y: s*x + c*z };
  });
  const xs = points.map(p => p.x), ys = points.map(p => p.y);
  const left = Math.min(...xs), right = Math.max(...xs), top = Math.min(...ys), bottom = Math.max(...ys);
  const scale = Math.min(260 / (right-left), 120 / (bottom-top));
  const plan = points.map(p => ({
    x: +(135 + (p.x - (right+left)/2)*scale).toFixed(1),
    y: +(76 + (p.y - (bottom+top)/2)*scale).toFixed(1),
  }));
  const at = (meters: number) => plan[Math.round(meters / stepMeters)];
  const path = plan.map((p,i) => (i ? 'L' : 'M') + p.x + ' ' + p.y).join('');
  return {
    path, start: at(0), finish: at(axisMeters),
    marks: [
      { ...at(stage.vila[1]), label: 'Vila Pouca', dx: -9, dy: 12, color: '#86edff' },
      { ...at(stage.pereira), label: 'Pereira', dx: 9, dy: 9, color: '#ffcf45' },
      { ...at(stage.confurco[0]), label: 'Confurco', dx: 9, dy: 2, color: '#86edff' },
      { ...at(stage.jump), label: 'Pedra Sentada', dx: -10, dy: 2, color: '#ffcf45' },
    ],
  };
}
