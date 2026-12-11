import { maxEngineRpm } from './vehicle-audio.js';
import { ChargerDsp } from './charger-dsp.js';

/** @typedef {{ new (): { port: MessagePort } }} WorkletBase */
/** @typedef {{ AudioWorkletProcessor: WorkletBase, sampleRate: number, registerProcessor: (name: string, processor: typeof ChargerEngineProcessor) => void }} WorkletScope */

const worklet = /** @type {WorkletScope} */ (/** @type {unknown} */ (globalThis));

class ChargerEngineProcessor extends worklet.AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'rpm', defaultValue: 750, minValue: 0, maxValue: maxEngineRpm, automationRate: 'k-rate' },
      { name: 'load', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'gate', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'combustion', defaultValue: 1, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'intake', defaultValue: 1, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'exhaust', defaultValue: 1, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'mechanical', defaultValue: 1, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
    ];
  }

  controls = { rpm: 750, load: 0, gate: 0, combustion: 1, intake: 1, exhaust: 1, mechanical: 1 };

  /** @param {{ processorOptions?: { vehicle?: string } }} [options] */
  constructor(options) {
    super();
    this.dsp = new ChargerDsp(worklet.sampleRate, options?.processorOptions?.vehicle);
    this.port.onmessage = (message) => {
      if (message.data === 'stop') this.dsp.stop();
    };
  }

  /** @param {Float32Array[][]} _inputs @param {Float32Array[][]} outputs @param {Record<string, Float32Array>} parameters */
  process(_inputs, outputs, parameters) {
    const output = outputs[0]?.[0];
    if (!output) return this.dsp.releaseRemaining !== 0;

    this.controls.rpm = parameters.rpm[0];
    this.controls.load = parameters.load[0];
    this.controls.gate = parameters.gate[0];
    this.controls.combustion = parameters.combustion[0];
    this.controls.intake = parameters.intake[0];
    this.controls.exhaust = parameters.exhaust[0];
    this.controls.mechanical = parameters.mechanical[0];
    return this.dsp.process(output, this.controls);
  }
}

worklet.registerProcessor('charger-engine', ChargerEngineProcessor);
