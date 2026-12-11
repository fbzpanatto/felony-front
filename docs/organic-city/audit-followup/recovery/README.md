# Controlled police obstruction on the legacy grid

## Protocol and decision rules

Use the same frozen frontend build and development WebGL2 runtime as the original A0 capture. Compare two fresh documents in order (control, obstruction). Set the same browser test RNG at boot and at fixture setup. This only seeds test inputs. Development code still uses the legacy road seed. Fix home to (0,0), stage the guest sedan at (−3.45,93), place a production chaser at (3.45,19) facing +Z and report the player's location at heat 2. Set High, default orthographic camera, 10:00, and seed 20 production civilian spawn attempts before each trial. The fixture bypasses the camera-based exclusion for these initial spawn attempts only. Retain ambient civilian traffic, pedestrians, signals, road geometry and collision. The same two production buses exist in both sessions. The obstruction puts their 12 m bodies transversely across the road at z=36 with centers at x=−6 and +6. The control puts them out of the corridor at z=80, in an adjacent street with centers (42,80) and (54,80). Both use the existing abandoned-vehicle registry, which participates in neighbor queries and collision. The fixture emulates a disabled vehicle rather than the behavior of a bus driver. The original physics may move these buses on contact.

Step the complete production gameplay frame with a fixed 1/60 s input delta. Sample the subject every six ticks. After six simulated seconds, clear the test obstruction by moving only the buses to those adjacent-street positions. Continue for another twelve simulated seconds, stopping early on removal, death or game over. Keep the same subject and write a screenshot after the hold phase. The render cadence is intentionally decoupled from simulation time. This experiment tests behavior only. For the screenshot only, translate the orthographic camera from the player toward the obstacle, then restore its transform before resuming. The numerical trace identifies the actual subject and obstacle positions.

Criteria declared before interpreting results:

- Setup: same initial player and subject pose, facing and lane, active pursuit opportunity, distinct obstacle positions, same number of ambient vehicles at setup. Report actor-identity differences on fresh loads.
- Obstruction: the control must cross z=42 (beyond the buses). During the hold the blocked subject must show reduced longitudinal progress or route around the obstacle. Record actual minimum speed, reverse/gap activity, obstruction position and any contacts or bypass.
- Recovery: after release the same live subject must cross z=42 and either change chunk or reduce distance to the player by at least 15 m. No manually assigned subject position, speed, route or recovery timer after initialization; maximum single-tick movement must stay under 2 m. A reverse-only trace without later progress is insufficient.
- If the control stalls, the bus positions do not obstruct, or the two scenarios have materially different starting conditions, report an inconclusive trial and retain it. A staged obstruction or one passing trajectory cannot establish parity across the whole grid.

## Reproduction

Use the static A0 server command in the original A0 README and its Chrome command with a fresh user data directory and CDP port 9523. Verify the full `main.js` SHA-256 checked by the runner. The fixture blocks the game API and external HTTPS in this browser and reads no player account. Run from the game root:

```sh
node docs/organic-city/audit-followup/recovery/replay.mjs /tmp/fg-recovery-reproduction
```

The JSON contains the initial, hold-end and final state, observed traffic count, subject ID and presence, self-state, lane, rounded city cell indices, player and bus coordinates, bus membership, maximum displacement per individual game step, renderer and source bundle digest. The runtime frame and collision pipeline are the original implementations in `game-loop.service.ts`, `game/vehicle-collisions.ts`, `police/driving.ts`, `police/driving-scan.ts` and `police/fsm.ts`.

The first pair in `preliminary/` was inconclusive. The startup camera influenced normal traffic spawn (24 vs. 23 vehicles), and the far-away control buses were recycled. That pair observed reverse and later forward progress but cannot meet matched setup. For the corrected pair, log every initial traffic type, position, direction and speed and compare the lists as well as the counts.
