import { TyreSquealDsp } from './tyre-squeal-dsp.js';

/** @typedef {{ new (): { port: MessagePort } }} WorkletBase */
/** @typedef {{ AudioWorkletProcessor: WorkletBase, sampleRate: number, registerProcessor: (name: string, processor: typeof TyreSquealProcessor) => void }} WorkletScope */

const worklet = /** @type {WorkletScope} */ (/** @type {unknown} */ (globalThis));

class TyreSquealProcessor extends worklet.AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'front', defaultValue: 0, minValue: 0, maxValue: 40, automationRate: 'k-rate' },
      { name: 'rear', defaultValue: 0, minValue: 0, maxValue: 40, automationRate: 'k-rate' },
      { name: 'spin', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'speed', defaultValue: 0, minValue: 0, maxValue: 120, automationRate: 'k-rate' },
      { name: 'side', defaultValue: 0, minValue: -1, maxValue: 1, automationRate: 'k-rate' },
      { name: 'gate', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
    ];
  }

  dsp = new TyreSquealDsp(worklet.sampleRate);
  controls = { front: 0, rear: 0, spin: 0, speed: 0, side: 0, gate: 0 };

  /** @param {Float32Array[][]} _inputs @param {Float32Array[][]} outputs @param {Record<string, Float32Array>} parameters */
  process(_inputs, outputs, parameters) {
    const { controls } = this;
    controls.front = parameters.front[0];
    controls.rear = parameters.rear[0];
    controls.spin = parameters.spin[0];
    controls.speed = parameters.speed[0];
    controls.side = parameters.side[0];
    controls.gate = parameters.gate[0];
    this.dsp.process(outputs[0][0], outputs[0][1], controls);
    return true;
  }
}

worklet.registerProcessor('tyre-squeal', TyreSquealProcessor);
