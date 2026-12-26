const BYTES = 28;
/** Dead reckoning past this many seconds would drive the rival into a wall. */
const MAX_AHEAD = .6;
const STALE_MS = 2500;
const SETTLE = .12;
const SNAP = 15;

/** One car as its driver sees it. `clock` counts milliseconds from the green light. */
export interface RacePose { clock: number; distance: number; x: number; z: number; vx: number; vz: number; angle: number; steer: number }

const wrap = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));

export function encodePose({ clock, distance, x, z, vx, vz, angle, steer }: RacePose): ArrayBuffer {
  const view = new DataView(new ArrayBuffer(BYTES));
  [clock, distance, x, z, vx, vz].forEach((value, i) => view.setFloat32(i * 4, value, true));
  view.setInt16(24, Math.round(wrap(angle) * 32767 / Math.PI), true);
  view.setInt16(26, Math.round(steer * 10000), true);
  return view.buffer as ArrayBuffer;
}

/** Reads what the server relays: the seat of the car, then its pose. Null for anything else. */
export function decodePose(frame: ArrayBuffer): { seat: number; pose: RacePose } | null {
  if (frame.byteLength !== BYTES + 1) return null;
  const view = new DataView(frame, 1);
  const [clock, distance, x, z, vx, vz] = Array.from({ length: 6 }, (_, i) => view.getFloat32(i * 4, true));
  if (![clock, distance, x, z, vx, vz].every(Number.isFinite)) return null;
  const angle = view.getInt16(24, true) * Math.PI / 32767, steer = view.getInt16(26, true) / 10000;
  return { seat: new DataView(frame).getUint8(0), pose: { clock, distance, x, z, vx, vz, angle, steer } };
}

interface Track { pose: RacePose; turn: number }

/** Where a car is at `clock` if it keeps the speed and the bend of its last pose. */
function carry({ pose, turn }: Track, clock: number) {
  const ahead = Math.max(0, Math.min(MAX_AHEAD, (clock - pose.clock) / 1000));
  const spin = turn * ahead, sin = Math.sin(spin / 2), cos = Math.cos(spin / 2);
  return {
    x: pose.x + (pose.vx * cos + pose.vz * sin) * ahead,
    z: pose.z + (pose.vz * cos - pose.vx * sin) * ahead,
    angle: pose.angle + spin,
  };
}

/** Carries a rival from its last pose to the present and blends each correction in. */
export class RivalMotion {
  x: number;
  z: number;
  angle: number;
  steer = 0;
  /** Metres a second, and the pull of the bend in g, positive to the left. */
  speed = 0;
  side = 0;
  /** The pose on screen, and the newest one received. */
  private shown?: Track;
  private latest?: Track;
  private readonly error = { x: 0, z: 0, angle: 0 };

  constructor(box: { x: number; z: number; angle: number }) {
    this.x = box.x;
    this.z = box.z;
    this.angle = box.angle;
  }

  receive(pose: RacePose): void {
    const last = this.latest?.pose, dt = last ? (pose.clock - last.clock) / 1000 : 0;
    if (last && dt <= 0) return;
    this.latest = { pose, turn: last && dt < 1 ? wrap(pose.angle - last.angle) / dt : 0 };
  }

  /** False once the driver has been silent for too long. */
  step(clock: number, dt: number): boolean {
    const { latest, shown, error } = this;
    if (!latest) return true;
    const now = carry(latest, clock);
    if (latest !== shown) {
      const old = shown ? carry(shown, clock) : this;
      error.x += old.x - now.x;
      error.z += old.z - now.z;
      error.angle = wrap(error.angle + old.angle - now.angle);
      if (Math.hypot(error.x, error.z) > SNAP) Object.assign(error, { x: 0, z: 0, angle: 0 });
      this.shown = latest;
    }
    const keep = Math.exp(-dt / SETTLE);
    error.x *= keep;
    error.z *= keep;
    error.angle *= keep;
    this.x = now.x + error.x;
    this.z = now.z + error.z;
    this.angle = now.angle + error.angle;
    this.steer = latest.pose.steer;
    this.speed = Math.hypot(latest.pose.vx, latest.pose.vz);
    this.side += (this.speed * latest.turn / 9.81 - this.side) * (1 - keep);
    return clock - latest.pose.clock < STALE_MS;
  }
}
