import { CONFIG } from '../constants';

/** Inside a describe: its cars drift by the base physics, which vans, motorcycles, traffic and the police use. */
export function useBaseDrift(): void {
  beforeEach(() => { CONFIG.PLAYER_DRIFT = false; });
  afterEach(() => { CONFIG.PLAYER_DRIFT = true; });
}
