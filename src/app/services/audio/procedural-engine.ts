import { vehicleAudio, hasProceduralAudio, type ProceduralVehicle } from '../../../../public/pvae/vehicle-audio.js';
import { clamp } from '../../models/utils';
import type { VehicleType } from '../../models/types';
import { VirtualTransmission, type VirtualTransmissionProfile } from './virtual-transmission';

export function supportsProceduralEngine(type: VehicleType): type is ProceduralVehicle {
  return hasProceduralAudio(type);
}

export interface ProceduralEngineTelemetry {
  id: string;
  vehicle: ProceduralVehicle;
  speed: number;
  forwardSpeedScale: number;
  simulationSeconds: number;
  throttle: number;
  brake: number;
  braking: boolean;
}

const FADE = 0.025;
const STALE = 0.25;
const RECLAIM_AFTER = 0.5;
const UPDATE_INTERVAL = 1 / 30;
export const TOFU86_TRANSMISSION: VirtualTransmissionProfile = vehicleAudio.tofu86.transmission;
export const BAVARIAN_TRANSMISSION: VirtualTransmissionProfile = vehicleAudio.bavarian.transmission;
export const APEX_TRANSMISSION: VirtualTransmissionProfile = vehicleAudio.apex.transmission;
export const KANSAINX_TRANSMISSION: VirtualTransmissionProfile = vehicleAudio.kansainx.transmission;
export const ESPRIT_TRANSMISSION: VirtualTransmissionProfile = vehicleAudio.esprit.transmission;
export const KANJO_TRANSMISSION: VirtualTransmissionProfile = vehicleAudio.kanjo.transmission;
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
  node: AudioWorkletNode;
  output: GainNode;
  rpm: AudioParam;
  load: AudioParam;
  gate: AudioParam;
  transmission: VirtualTransmission;
  nextUpdate: number;
  lastUpdate: number;
  lastSimulationSeconds: number;
  releaseAt: number | null;
}

export class ProceduralEngine {
  private module: 'idle' | 'loading' | 'ready' | 'failed' = 'idle';
  private voice: PreviewVoice | null = null;
  private cleanup: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly context: AudioContext,
    private readonly master: GainNode,
    private readonly legacyGain: AudioParam,
  ) {}

  update(sample: ProceduralEngineTelemetry | null, time: number): boolean {
    if (sample && (!Number.isFinite(sample.speed) || !Number.isFinite(sample.simulationSeconds)
      || !Number.isFinite(sample.throttle) || !Number.isFinite(sample.brake)
      || !Number.isFinite(sample.forwardSpeedScale) || sample.forwardSpeedScale <= 0)) sample = null;
    const current = this.voice;
    if (current && (!sample || sample.id !== current.id || sample.vehicle !== current.vehicle || this.module === 'failed'
      || sample.simulationSeconds < current.lastSimulationSeconds || time - current.lastUpdate > RECLAIM_AFTER)) {
      this.stop();
    }
    const releasing = this.voice;
    if (releasing && releasing.releaseAt !== null) {
      if (time < releasing.releaseAt) return true;
      this.dispose(releasing);
    }
    if (!sample || this.module === 'failed') return false;
    if (this.module === 'idle') this.loadModule();
    if (this.module !== 'ready') return false;

    const voice = this.voice ?? this.start(sample, time);
    if (!voice) return false;
    if (time < voice.nextUpdate) return true;

    const throttle = clamp(sample.throttle, 0, 1);
    const reverse = sample.braking ? 0 : clamp(sample.brake, 0, 1);
    const load = Math.max(throttle, reverse);
    const transmission = voice.transmission;
    transmission.update(sample.speed, throttle, load, reverse > 0, time - voice.lastUpdate, sample.forwardSpeedScale);

    voice.rpm.setValueAtTime(transmission.rpm, time);
    voice.load.setValueAtTime(transmission.load, time);
    voice.gate.cancelScheduledValues(time);
    voice.gate.setValueAtTime(1, time);
    voice.gate.setValueAtTime(0, time + STALE);
    voice.nextUpdate = time + UPDATE_INTERVAL;
    voice.lastUpdate = time;
    voice.lastSimulationSeconds = sample.simulationSeconds;
    return true;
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

  private loadModule(): void {
    const url = new URL('pvae/charger-engine.js', document.baseURI);
    if (!globalThis.isSecureContext || !this.context.audioWorklet || typeof AudioWorkletNode !== 'function'
      || url.origin !== location.origin) {
      this.module = 'failed';
      return;
    }
    this.module = 'loading';
    void this.context.audioWorklet.addModule(url.href).then(
      () => { this.module = 'ready'; },
      () => { this.module = 'failed'; },
    );
  }

  private start(sample: ProceduralEngineTelemetry, time: number): PreviewVoice | null {
    let node: AudioWorkletNode;
    try {
      node = new AudioWorkletNode(this.context, 'charger-engine', {
        numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [1],
        processorOptions: { vehicle: sample.vehicle },
      });
    } catch {
      this.module = 'failed';
      return null;
    }
    const parameters = node.parameters as ReadonlyMap<string, AudioParam>;
    const rpm = parameters.get('rpm');
    const load = parameters.get('load');
    const gate = parameters.get('gate');
    if (!rpm || !load || !gate) {
      node.port.postMessage('stop');
      node.port.close();
      this.module = 'failed';
      return null;
    }

    const output = this.context.createGain();
    const switchAt = time + FADE;
    output.gain.setValueAtTime(0, time);
    output.gain.setValueAtTime(0, switchAt);
    output.gain.linearRampToValueAtTime(0.75, switchAt + FADE);
    node.connect(output).connect(this.master);
    holdAt(this.legacyGain, time);
    this.legacyGain.linearRampToValueAtTime(0, switchAt);

    const voice: PreviewVoice = {
      id: sample.id, vehicle: sample.vehicle, node, output, rpm, load, gate,
      transmission: new VirtualTransmission(vehicleAudio[sample.vehicle].transmission),
      nextUpdate: time, lastUpdate: time,
      lastSimulationSeconds: sample.simulationSeconds, releaseAt: null,
    };
    this.voice = voice;
    node.onprocessorerror = () => {
      if (this.voice !== voice) return;
      this.module = 'failed';
      this.stop();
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
