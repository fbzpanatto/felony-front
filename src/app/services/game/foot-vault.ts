import { MathUtils, Vector2, Vector3 } from 'three';
import type { FootWorld } from '../police/foot-route';
import { footObstacle, placeGroundY, vaultHeight } from './place-support';
import { personGroundPose } from './person-ground';
import { posePlayerPerson, type PlayerPerson } from './player-model';
import type { VaultPose } from './vault-pose';

const normal = new Vector2(), probe = new Vector2();
const gravity = 9.81;
const vaultTempo = 1.12;

export class FootVault {
  private elapsed = 0;
  private readonly pose: VaultPose = { reach: 0, tuck: 0, lean: 0, grip: 0, hand: new Vector3() };
  private readonly duration: number;
  private readonly low: boolean;
  private readonly peak: number;
  private readonly takeoff: number;
  private readonly landing: number;
  private readonly approach: number;
  private readonly plant: number;

  readonly yaw: number;

  private constructor(private readonly x: number, private readonly z: number,
    private readonly dx: number, private readonly dz: number, private readonly distance: number,
    private readonly top: number, private readonly start: number, private readonly end: number,
    private readonly startLift: number, private readonly endLift: number,
    private readonly landingRun: number, readonly speed: number) {
    this.yaw = Math.atan2(dx,dz);
    this.low = top-Math.max(start,end) < .52;
    this.peak = Math.max(start+.26, end+.26, top-.52);
    this.takeoff = Math.sqrt(2*(this.peak-start)/gravity);
    this.landing = Math.sqrt(2*(this.peak-end)/gravity);
    this.plant = Math.min(.53,distance*.8);
    this.approach = this.low ? 0 : Math.max(.12,(distance-this.plant)/Math.max(speed,3));
    this.duration = this.approach+(this.takeoff+this.landing)/vaultTempo;
  }

  static plan(city: FootWorld, pos: Vector3, forwardX: number, forwardZ: number, speed = 0, maxTravel = Infinity) {
    const { x,z } = pos;
    const run = MathUtils.smoothstep(speed,2,6);
    const reach = 1.38 + .72*run;
    const depth = footObstacle(x,z,reach,normal);
    if (!depth) return;
    const dx = -normal.x, dz = -normal.y;
    const distance = reach-depth;
    if (distance < .35 || dx*forwardX+dz*forwardZ < .42 || maxTravel < distance+.38) return;
    const u = x+dx*distance, v = z+dz*distance;
    const top = vaultHeight(u,v);
    if (top === null) return;
    const start = placeGroundY(x,z);
    const landingRun = Math.min(1+run, Math.max(1,maxTravel-distance));
    const end = placeGroundY(u+dx*landingRun,v+dz*landingRun);
    if (start === null || end === null || Math.abs(end-start) > .85 || top-Math.min(start,end) > 1.65) return;
    const steps = Math.ceil((distance+landingRun)/.35);
    for (let i = 1; i <= steps; i++) {
      const d = (distance+landingRun)*i/steps;
      probe.set(x+dx*d,z+dz*d);
      if (footObstacle(probe.x,probe.y,.6,normal,i !== steps && Math.abs(d-distance) <= .601)
        || city.collideBuildings(probe,.6,normal) || city.collideSignals(probe,.6,normal)) return;
    }
    const support = { y: 0, left: 0, right: 0 };
    const yaw = Math.atan2(dx,dz);
    personGroundPose(city,x,z,yaw,0,0,0,1,.088,support);
    const startLift = support.y;
    personGroundPose(city,u+dx*landingRun,v+dz*landingRun,yaw,0,0,0,1,.088,support);
    return new FootVault(x,z,dx,dz,distance,top,start,end,startLift,support.y,landingRun,speed);
  }

  get done() { return this.elapsed >= this.duration; }

  step(person: PlayerPerson, dt: number) {
    this.elapsed = Math.min(this.duration,this.elapsed+dt);
    const time = (this.elapsed-this.approach)*vaultTempo-this.takeoff;
    const approach = this.low ? 1 : Math.min(1,this.elapsed/this.approach);
    const push = MathUtils.clamp(1+time/this.takeoff,0,1);
    const release = MathUtils.smoothstep(time/this.landing,0,1);
    const blend = MathUtils.smoothstep(push,0,1)*(1-release);
    const riseSpeed = this.plant/this.takeoff;
    const exitSpeed = this.landingRun/this.landing;
    const transition = .09;
    const remaining = Math.max(0,transition-Math.abs(time));
    const offset = (approach-1)*(this.distance-this.plant)+(push-1)*this.plant
      + Math.max(0,time)*exitSpeed
      + (exitSpeed-riseSpeed)*remaining*remaining/(4*transition);
    const phase = this.elapsed/this.duration;
    const travel = this.low ? phase*(this.distance+this.landingRun) : this.distance+offset;
    const y = this.low
      ? MathUtils.lerp(this.start+this.startLift,this.end+this.endLift,phase)
        + .5*gravity*phase*(1-phase)*(this.takeoff+this.landing)**2
      : time < 0
      ? MathUtils.lerp(this.start+this.startLift,this.peak,MathUtils.smoothstep(push,0,1))
      : this.peak-gravity*time*time/2+this.endLift*release;
    const pose = this.pose;
    if (this.low) {
      pose.tuck = .48*blend;
    } else {
      pose.tuck = blend;
      pose.lean = MathUtils.smoothstep(push,.12,1)*(1-release);
      pose.reach = MathUtils.smoothstep(approach,0,1)*(1-MathUtils.smoothstep(push,0,1));
      // The steel lip sits 10.4 cm outside the rail collision line.
      const handZ = (this.start >= this.end ? .104 : -.104)-offset;
      pose.grip = MathUtils.smoothstep(approach,0,.94)*(1-MathUtils.smoothstep(-handZ,.23,.72));
      pose.hand.set(.34,this.top+.05-y,handZ);
    }
    person.position.set(this.x+this.dx*travel,y,this.z+this.dz*travel);
    person.rotation.y = this.yaw;
    posePlayerPerson(person,0,0);
    person.userData.contact.visible = this.done || push === 0;
    person.userData.updateModel?.(dt,this.speed,0,undefined,this.done ? undefined : pose);
    if (!person.userData.updateModel) {
      const rig = person.userData;
      rig.bodyGroup.rotation.z = -.88*pose.lean;
      rig.leftLegGroup.rotation.set(-pose.tuck,0,-pose.lean);
      rig.rightLegGroup.rotation.set(-1.4*pose.tuck,0,-pose.lean);
      rig.leftKneeGroup.rotation.x = 1.5*pose.tuck;
      rig.rightKneeGroup.rotation.x = 1.2*pose.tuck;
    }
    return this.start+(this.end-this.start)*this.elapsed/this.duration;
  }
}
