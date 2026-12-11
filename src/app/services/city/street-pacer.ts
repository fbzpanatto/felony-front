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
