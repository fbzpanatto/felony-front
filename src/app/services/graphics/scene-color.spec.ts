import * as T from 'three';
import { makePilotDaylight, samplePilotDaylight } from '../../models/pilot-daylight';
import { sceneOutput } from './scene-color';

describe('Scene color', () => {
  it('grades the full clock while protecting blacks, lamp highlights and alpha', () => {
    const renderer = new T.WebGLRenderer();
    const source = new T.WebGLRenderTarget(1, 1);
    const target = new T.WebGLRenderTarget(1, 1);
    const pass = sceneOutput();
    const sample = (daylight: number) => {
      pass.uniforms['daylight'].value = daylight;
      pass.render(renderer, target, source, 0, false);
      const pixel = new Uint8Array(4);
      renderer.readRenderTargetPixels(target, 0, 0, 1, 1, pixel);
      return pixel;
    };
    try {
      renderer.setRenderTarget(source);
      renderer.setClearColor(new T.Color(.2, .08, .04), 1);
      renderer.clear();
      const night = sample(0), day = sample(1);
      expect(night[0]).toBeLessThan(124);
      expect(day[0]).toBeLessThan(night[0]);
      expect(day[0] - day[2]).toBeLessThan(68);
      expect(day[3]).toBe(night[3]);
      const neutral = (value: number, daylight: number, alpha = 1) => {
        renderer.setRenderTarget(source);
        renderer.setClearColor(new T.Color(value, value, value), alpha);
        renderer.clear();
        return sample(daylight);
      };
      const shade = neutral(.045, 1), sun = neutral(.55, 1);
      expect(shade[2]).toBeGreaterThan(shade[0]);
      expect(shade[0]).toBeGreaterThan(40);
      expect(sun[0]).toBeGreaterThan(sun[2]);
      expect(sun[1]).toBeGreaterThan(196);
      const moon = neutral(.045, 0);
      expect(moon[2]).toBeGreaterThan(moon[1]);
      expect(moon[1]).toBeGreaterThan(moon[0]);
      expect(moon[1]).toBeGreaterThan(shade[1]);
      expect(neutral(.5, 0, .6)[3]).toBe(153);
      expect(neutral(.5, 1, .6)[3]).toBe(153);
      expect(neutral(0, 1)).toEqual(neutral(0, 0));
      expect(neutral(1, 1)).toEqual(neutral(1, 0));
      renderer.setRenderTarget(source);
      renderer.setClearColor(new T.Color(1, .04, 0), 1);
      renderer.clear();
      const tail = sample(0);
      expect(tail[0]).toBe(255);
      expect(tail[1]).toBeCloseTo(56, -1);
      expect(tail[2]).toBe(0);

      const clock = makePilotDaylight();
      const at = (hour: number) => neutral(.18, 1 - samplePilotDaylight(hour, clock).street);
      let previous = at(0);
      for (let minute = 10; minute <= 1440; minute += 10) {
        const current = at(minute / 60);
        for (let i = 0; i < 3; i++) expect(Math.abs(current[i] - previous[i])).toBeLessThan(6);
        previous = current;
      }
      expect(previous).toEqual(at(0));
    } finally {
      pass.dispose();
      target.dispose();
      source.dispose();
      renderer.dispose();
    }
  });
});
