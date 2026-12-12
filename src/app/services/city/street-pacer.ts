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

export function drain<V>(steps: Generator<void, V, void>): V {
  for (;;) {
    const step = steps.next();
    if (step.done) return step.value;
  }
}
