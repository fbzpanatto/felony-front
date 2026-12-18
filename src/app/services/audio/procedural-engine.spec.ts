import { ProceduralEngine, type ProceduralEngineTelemetry } from './procedural-engine';

describe('ProceduralEngine recovery', () => {
  const sample: ProceduralEngineTelemetry = {
    id: 'player', vehicle: 'ronin', rpm: 2400, load: 0.6, speed: 15, simulationSeconds: 1,
    forwardSpeedScale: 1, throttle: 0.6, brake: 0, braking: false,
  };

  function setup() {
    const addModule = jasmine.createSpy('addModule').and.resolveTo();
    const context = new OfflineAudioContext(1, 48000, 48000);
    spyOn(context.audioWorklet, 'addModule').and.callFake(addModule);
    const master = context.createGain();
    const engine = new ProceduralEngine(context, master);
    const nodes: AudioWorkletNode[] = [];
    const create = spyOn(window, 'AudioWorkletNode').and.callFake(function () {
      const node = Object.assign(context.createGain(), {
        parameters: new Map(['rpm', 'load', 'gate'].map(key => [key, context.createGain().gain])),
        port: new MessageChannel().port1,
      }) as unknown as AudioWorkletNode;
      nodes.push(node);
      return node;
    });
    return { engine, addModule, create, nodes };
  }

  it('retries a failed module with a fresh URL only while driving', async () => {
    const { engine, addModule, create } = setup();
    addModule.and.rejectWith(new Error('offline'));
    engine.update(sample, 0);
    engine.update(sample, 0);
    await Promise.resolve();
    engine.update(sample, 0.1);
    engine.update(null, 1);
    expect(addModule).toHaveBeenCalledTimes(1);
    expect(create).not.toHaveBeenCalled();
    addModule.and.resolveTo();
    engine.update(sample, 1);
    await Promise.resolve();
    expect(addModule.calls.argsFor(1)[0]).not.toBe(addModule.calls.argsFor(0)[0]);
    engine.update(sample, 1.01);
    expect(create).toHaveBeenCalledTimes(1);
    engine.stop();
  });

  it('replaces a failed processor using the current vehicle without reloading the module', async () => {
    const { engine, addModule, create, nodes } = setup();
    engine.update(sample, 0);
    await Promise.resolve();
    engine.update(sample, 0);
    const disconnect = spyOn(nodes[0], 'disconnect').and.callThrough();
    nodes[0].onprocessorerror!(new Event('processorerror'));
    expect(disconnect).toHaveBeenCalled();
    engine.update(sample, 0.1);
    expect(create).toHaveBeenCalledTimes(1);
    engine.update({ ...sample, vehicle: 'kaido' }, 0.3);
    expect(create.calls.mostRecent().args[2]?.processorOptions?.vehicle).toBe('kaido');
    expect(addModule).toHaveBeenCalledTimes(1);
    engine.stop();
  });
});
