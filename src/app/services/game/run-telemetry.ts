import { ApiRunTickResponse } from '../api/api.types';
import { MissionService } from '../mission.service';
import { RunService } from '../run.service';
import { LoopHost } from './loop-host';
import { OnFoot } from './on-foot';

export class RunTelemetry {
  constructor(
    private readonly host: Pick<LoopHost, 'player' | 'state' | 'onFoot'>,
    private readonly foot: Pick<OnFoot, 'actorX' | 'actorZ'>,
    private readonly mission: Pick<MissionService, 'updateProgress'>,
    private readonly runs: Pick<RunService, 'tick'>,
  ) {}

  tick(dt: number, onResult: (result: ApiRunTickResponse) => void): void {
    if (this.host.state !== 'PLAYING') return;
    if (this.host.onFoot) {
      this.runs.tick(dt, this.foot.actorX(), this.foot.actorZ(), null, null, true, onResult);
      return;
    }
    const player = this.host.player;
    if (!player.temporaryPolice) this.mission.updateProgress(player.pos.x, player.pos.y);
    const id = player.instanceId;
    const instanceId = !player.temporaryPolice && typeof id === 'string' && id !== '' ? id : null;
    this.runs.tick(dt, player.pos.x, player.pos.y, instanceId, player.temporaryPolice ? null : player.type,
      false, onResult, player.temporaryPolice);
  }
}
