import { vehicleAudio, hasProceduralAudio, type ProceduralVehicle } from '../../../../public/pvae/vehicle-audio.js';
import type { VehicleType } from '../../models/types';
import type { VirtualTransmissionProfile } from './virtual-transmission';

export function supportsProceduralEngine(type: VehicleType): type is ProceduralVehicle {
  return hasProceduralAudio(type);
}

export interface ProceduralEngineTelemetry {
  id: string;
  vehicle: ProceduralVehicle;
  rpm: number;
  load: number;
  gear: number;
  trial: number;
  simulationSeconds: number;
}

const FADE = 0.025;
const STALE = 0.25;
const RECLAIM_AFTER = 0.5;
export const CHARGER_TRANSMISSION: VirtualTransmissionProfile = vehicleAudio.charger69.transmission;
export const KAIDO_TRANSMISSION: VirtualTransmissionProfile = vehicleAudio.kaido.transmission;
export const RONIN_TRANSMISSION: VirtualTransmissionProfile = vehicleAudio.ronin.transmission;
export const PICKUP_TRANSMISSION: VirtualTransmissionProfile = vehicleAudio.pickup.transmission;
export const MUSCLE_TRANSMISSION: VirtualTransmissionProfile = vehicleAudio.muscle.transmission;

// Firefox has no AudioParam.cancelAndHoldAtTime.
function holdAt(param: AudioParam, time: number): void {
  param.cancelScheduledValues(time);
  param.setValueAtTime(param.value, time);
}

interface PreviewVoice {
  id: string;
  vehicle: ProceduralVehicle;
  trial: number;
  node: AudioWorkletNode;
  output: GainNode;
  rpm: AudioParam;
  load: AudioParam;
  gear: AudioParam;
  gate: AudioParam;
  lastUpdate: number;
  lastSimulationSeconds: number;
  releaseAt: number | null;
}

export class ProceduralEngine {
  private module: 'idle' | 'loading' | 'ready' | 'unavailable' = 'idle';
  private retryAt = 0;
  private failures = 0;
  private loadAttempt = 0;
  private voice: PreviewVoice | null = null;
  private cleanup: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly context: BaseAudioContext,
    private readonly master: GainNode,
    /** Hears of every exhaust pop as it sounds, with its strength from 0 to about 1. */
    private readonly onPop?: (power: number) => void,
  ) {}

  update(sample: ProceduralEngineTelemetry | null, time: number): void {
    if (sample && (!Number.isFinite(sample.rpm) || sample.rpm <= 0 || !Number.isFinite(sample.load))) sample = null;
    const current = this.voice;
    if (current && (!sample || sample.id !== current.id || sample.vehicle !== current.vehicle || sample.trial !== current.trial
      || sample.simulationSeconds < current.lastSimulationSeconds || time - current.lastUpdate > RECLAIM_AFTER)) {
      this.stop();
    }
    const releasing = this.voice;
    if (releasing && releasing.releaseAt !== null) {
      if (time < releasing.releaseAt) return;
      this.dispose(releasing);
    }
    if (!sample || time < this.retryAt) return;
    if (this.module === 'idle') void this.loadModule();
    if (this.module !== 'ready') return;

    const voice = this.voice ?? this.start(sample, time);
    if (!voice) return;
    if (time >= this.retryAt + 5) this.failures = 0;

    voice.rpm.setValueAtTime(sample.rpm, time);
    voice.load.setValueAtTime(sample.load, time);
    voice.gear.setValueAtTime(sample.gear, time);
    voice.gate.cancelScheduledValues(time);
    voice.gate.setValueAtTime(1, time);
    voice.gate.setValueAtTime(0, time + STALE);
    voice.lastUpdate = time;
    voice.lastSimulationSeconds = sample.simulationSeconds;
  }

  stop(): void {
    const voice = this.voice;
    if (!voice || voice.releaseAt !== null) return;
    const time = this.context.currentTime;
    voice.releaseAt = time + FADE;
    holdAt(voice.output.gain, time);
    voice.output.gain.linearRampToValueAtTime(0, voice.releaseAt);
    voice.node.port.postMessage('stop');
    this.scheduleCleanup(voice, FADE);
  }

  private retry(): void {
    this.retryAt = this.context.currentTime + Math.min(5, 0.25 * 2 ** this.failures);
    this.failures = Math.min(this.failures + 1, 5);
  }

  private async loadModule(): Promise<void> {
    const url = new URL('pvae/charger-engine.js', document.baseURI);
    if (!globalThis.isSecureContext || !this.context.audioWorklet || typeof AudioWorkletNode !== 'function'
      || url.origin !== location.origin) {
      this.module = 'unavailable';
      return;
    }
    this.module = 'loading';
    // Worklets can cache failed module requests by URL.
    if (this.loadAttempt) url.searchParams.set('retry', String(this.loadAttempt));
    try {
      await this.context.audioWorklet.addModule(url.href);
      this.module = 'ready';
    } catch {
      this.loadAttempt++;
      this.module = 'idle';
      this.retry();
    }
  }

  private start(sample: ProceduralEngineTelemetry, time: number): PreviewVoice | null {
    let node: AudioWorkletNode;
    try {
      node = new AudioWorkletNode(this.context, 'charger-engine', {
        numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2],
        processorOptions: { vehicle: sample.vehicle, trial: sample.trial },
      });
    } catch {
      this.retry();
      return null;
    }
    const parameters = node.parameters as ReadonlyMap<string, AudioParam>;
    const rpm = parameters.get('rpm');
    const load = parameters.get('load');
    const gear = parameters.get('gear');
    const gate = parameters.get('gate');
    if (!rpm || !load || !gear || !gate) {
      node.port.postMessage('stop');
      node.port.close();
      this.retry();
      return null;
    }

    const output = this.context.createGain();
    output.gain.setValueAtTime(0, time);
    output.gain.linearRampToValueAtTime(0.75, time + FADE);
    node.connect(output).connect(this.master);

    const voice: PreviewVoice = {
      id: sample.id, vehicle: sample.vehicle, trial: sample.trial, node, output, rpm, load, gear, gate,
      lastUpdate: time,
      lastSimulationSeconds: sample.simulationSeconds, releaseAt: null,
    };
    this.voice = voice;
    node.port.onmessage = ({ data }: MessageEvent<number>) => {
      if (this.voice === voice && voice.releaseAt === null) this.onPop?.(data);
    };
    node.onprocessorerror = () => {
      if (this.voice !== voice) return;
      this.dispose(voice);
      this.retry();
    };
    this.scheduleCleanup(voice, RECLAIM_AFTER);
    return voice;
  }

  private scheduleCleanup(voice: PreviewVoice, seconds: number): void {
    clearTimeout(this.cleanup);
    this.cleanup = setTimeout(() => {
      if (this.voice !== voice) return;
      const deadline = voice.releaseAt ?? voice.lastUpdate + RECLAIM_AFTER;
      const remaining = deadline - this.context.currentTime;
      if (this.context.state === 'running' && remaining > 0) {
        this.scheduleCleanup(voice, remaining);
        return;
      }
      if (voice.releaseAt === null) voice.node.port.postMessage('stop');
      this.dispose(voice);
    }, Math.max(10, Math.ceil(seconds * 1000)));
  }

  private dispose(voice: PreviewVoice): void {
    clearTimeout(this.cleanup);
    voice.node.onprocessorerror = null;
    voice.node.disconnect();
    voice.node.port.close();
    voice.output.disconnect();
    this.voice = null;
  }
}
