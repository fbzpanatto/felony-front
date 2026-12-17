import { vehicleAudio, hasProceduralAudio } from '../../../../public/pvae/vehicle-audio.js';
import { playTrafficHorn, playVehicleHorn } from './vehicle-horn';

describe('Vehicle horns', () => {
  for (const rate of [44100, 48000]) {
    it(`renders distinct, bounded horns with silent tails at ${rate} Hz`, async () => {
      const signatures = new Set<string>();
      const vehicles = Object.keys(vehicleAudio).filter(hasProceduralAudio);
      for (const vehicle of vehicles) {
        const ctx = new OfflineAudioContext(1, rate / 2, rate);
        const master = ctx.createGain();
        master.connect(ctx.destination);
        playVehicleHorn(master, vehicle, 0.72, 0.26);
        const samples = (await ctx.startRendering()).getChannelData(0);
        let peak = 0;
        for (const sample of samples) peak = Math.max(peak, Math.abs(sample));
        expect(peak).withContext(vehicle).toBeGreaterThan(0.1);
        expect(peak).withContext(vehicle).toBeLessThan(0.9);
        expect(samples.subarray(Math.floor(rate * 0.45)).every(x => x === 0)).withContext(vehicle).toBeTrue();
        signatures.add(samples.slice(rate / 10, rate / 10 + 32).join(','));
      }
      expect(signatures.size).toBe(vehicles.length);
    });
  }

  it('keeps traffic silent at and beyond the audible range', async () => {
    const ctx = new OfflineAudioContext(1, 22050, 44100);
    const master = ctx.createGain();
    master.connect(ctx.destination);
    playTrafficHorn(master, 95, 1, 'semi');
    playTrafficHorn(master, 120, 1.3, 'moto');
    expect((await ctx.startRendering()).getChannelData(0).every(x => x === 0)).toBeTrue();
  });
});
