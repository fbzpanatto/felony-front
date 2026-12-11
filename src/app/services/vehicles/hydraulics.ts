import { Vehicle } from '../../models/vehicle';

type Corner = 'front' | 'rear' | 'left' | 'right';

const KEYS: Record<Corner, string> = { front: 'Numpad8', rear: 'Numpad2', left: 'Numpad4', right: 'Numpad6' };
const CORNERS = Object.keys(KEYS) as Corner[];
const MAX_SPEED = 3;
const MAX_PITCH = 0.05;
const MAX_ROLL = 0.07;
const BOTH_LIFT = 0.1;
const HOP_RATE = Math.PI * 1.6;
const RISE = 8;
const FALL = 4;

interface Channel { amp: number; phase: number }
type HydState = Record<Corner, Channel>;

const states = new WeakMap<Vehicle, HydState>();

function stateFor(v: Vehicle): HydState {
  let s = states.get(v);
  if (!s) {
    s = { front: { amp: 0, phase: 0 }, rear: { amp: 0, phase: 0 }, left: { amp: 0, phase: 0 }, right: { amp: 0, phase: 0 } };
    states.set(v, s);
  }
  return s;
}

function hop(c: Channel, held: boolean, dt: number): number {
  c.amp = held ? Math.min(1, c.amp + dt * RISE) : c.amp * Math.exp(-FALL * dt);
  if (c.amp < 0.002) {
    c.amp = 0;
    c.phase = 0;
    return 0;
  }
  c.phase = (c.phase + dt * HOP_RATE) % Math.PI;
  return c.amp * Math.sin(c.phase);
}

/** Lowrider hop on numpad 8/2/4/6; call right after syncMesh, which rewrites the chassis pivot every frame. */
export function updateHydraulics(v: Vehicle, keys: { [code: string]: boolean }, enabled: boolean, dt: number): void {
  const pivot = v.chassisPivot;
  if (!pivot) return;
  const allowed = enabled && Math.abs(v.speed) < MAX_SPEED;
  const s = stateFor(v);
  const h = {} as Record<Corner, number>;
  for (const c of CORNERS) h[c] = hop(s[c], allowed && !!keys[KEYS[c]], dt);
  if (!h.front && !h.rear && !h.left && !h.right) return;
  const pitch = -(h.front - h.rear) * MAX_PITCH;
  const roll = (h.left - h.right) * MAX_ROLL;
  pivot.rotation.x += pitch;
  pivot.rotation.z += roll;
  // Tilting about the axle centre would sink the other end into the wheels: lift so the low end stays put.
  pivot.position.y += Math.sin(Math.abs(pitch)) * v.halfLen + Math.sin(Math.abs(roll)) * v.spec.wid * 0.5
    + (Math.min(h.front, h.rear) + Math.min(h.left, h.right)) * BOTH_LIFT;
}
