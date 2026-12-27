import { CONFIG } from '../constants';

/** Inside a describe: its cars drift by the base physics, which vans and the first option of the dev menu still use. */
export function useBaseDrift(): void {
  const shipped = CONFIG.DRIFT_MODE;
  beforeEach(() => { CONFIG.DRIFT_MODE = 0; });
  afterEach(() => { CONFIG.DRIFT_MODE = shipped; });
}
