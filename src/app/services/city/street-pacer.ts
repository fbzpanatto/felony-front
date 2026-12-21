const SLICE_MS = 2;

export function pacer(): () => boolean {
  let last = performance.now();
  return () => {
    const now = performance.now();
    if (now - last < SLICE_MS) return false;
    last = now;
    return true;
  };
}

export function pauseBuild(): Promise<void> {
  const { scheduler } = globalThis as { scheduler?: { yield?(): Promise<void> } };
  return scheduler?.yield?.() ?? new Promise<void>(resolve => setTimeout(resolve, 0));
}

export function drain<V>(steps: Generator<void, V, void>): V {
  for (;;) {
    const step = steps.next();
    if (step.done) return step.value;
  }
}
