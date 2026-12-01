# Task WS-R1.4 — Adapt the charger and bring distant survivors back into play

## Task metadata

- **Status:** Implemented, verified in automated checks, and accepted by Dimi after browser and mobile playtesting.
- **Task group:** [WS-R1](../features/wave-survivor-delivery-plan.md#ws-r1-build-the-larger-world-and-centered-camera).
- **Owner:** Dimi owns playability acceptance. The implementing agent owns code and automated evidence.
- **Last updated:** 2026-12-01.
- **Related documentation:** [R1.3 entry, awareness and lifetime](ws-r1.3-spawning-awareness-lifetime.md) and [ADR-005](../decisions/ADR-005-wave-survivor-campaign-foundations.md).

## Requested outcome

Complete the standalone normal-wave → upgrade → charger → result → Replay flow in the larger world. Make charger warnings readable and keep a distant final normal enemy in play until its legitimate defeat.

## Context and scope

The starting revision `bd6f44d36adcec75419d9c50f0a0e1116580fa14` has R1.3 world-aware normal enemies and projectiles. The charger uses the old rectangle for entry, movement, cleanup and final defeat qualification. Keep the existing run, upgrades, deterministic fixed step, replay seeds, scoring and public controller.

## Files changed

- `BossEntry.ts`, `EnemyState.ts` and `ChargerBoss.ts` own legal anchored entry, warning eligibility and shared world-space charge travel.
- `GameRuntimeSession.ts`, `RuntimeState.ts` and `WaveCompletion.ts` handle pending entry, once-only progression, legal defeat and the last-enemy cue.
- Canvas, the standalone shell and `GameHost.tsx` project the direction and announce the boss with side-neutral wording. Domain, runtime, renderer, host and browser fixtures cover the migrated behavior.

## Main decisions

The final upgrade resumes movement and leaves the encounter waiting until a fixed update finds a fair lane. The lane search tries top, right, bottom, then left. Both endpoints fit the full boss body in the legal world. The exit allows at least 1.25 seconds of estimated contact time from the player pose at acceptance. A failed search allocates no ID and publishes no boss event. A successful search fixes the lane in world coordinates and publishes one boss event. The entry gives 1.5 seconds before the body reaches the acceptance view and activates only after the 2.5-second full clearance.

The charger pursues within the radius-inset world. After the approach interval it can begin its 0.8-second wind-up when the boss body and the threatening part of the charge path fit in awareness. The prospective charge has to reach the player circle. A wall that blocks all charge travel keeps the boss in approach. A lost warning returns it to approach before launch. A visible sidestep can still dodge the locked aim. Once launched, the charge remains committed and uses the same world path for its warning, swept contact, and wall stop.

A legal boss defeat can settle the encounter beyond the old arena or outside the view. A simultaneous lethal hit on the player takes precedence. The last-enemy cue appears only once all normal requests are served and exactly one valid normal enemy still blocks the wave. It points toward that enemy when its body is outside the view.

## Validation performed

The isolated tests measure time from the tick the player stops until the last enemy's body touches the fixed portrait awareness. The active enemy keeps its ID, health and cap slot, and only its legitimate defeat advances the wave.

| Fixture                                      | Time to re-enter view |
| -------------------------------------------- | --------------------: |
| Active survivor at the opposite world corner |  1,443 ticks, 24.05 s |
| Ten-second kite to the east, then stop       |     347 ticks, 5.78 s |

The world diagonal gives 28.28 seconds of travel at 72 units/s. The conservative upper bound with a full remaining normal warning lead and one tick of rounding is about 29.05 seconds.

The full runtime fixture cleared the actual normal waves and upgrades, beat the charger, emitted one scored result and replayed identically with the same seed and input. Session fixtures covered an offscreen final hit at (620, 320), both with a surviving player and with simultaneous lethal damage to the player. The legal defeat counts in either case. The latter settles as a loss.

The checks ran against the R1.4 diff based on `bd6f44d36adcec75419d9c50f0a0e1116580fa14` with Node 22.22.0 and pnpm 10.30.3. The focused GameHost check used local test mode after a preliminary run applied whole-repository coverage thresholds to the single test file. [Exact commands and results](/Users/dimi/.codex/.chatgpt-projects/g-p-6a8710cd7ee88191854df38f76499083/artifacts/ws-r1.4-2026-12-01.jJtYsU/automated-results.jsonl)

| Check                                                    | Result                       |
| -------------------------------------------------------- | ---------------------------- |
| Game and frontend typecheck, scoped ESLint               | Pass                         |
| Focused game tests                                       | 362 passed across 20 files   |
| Full game tests                                          | 1,038 passed across 62 files |
| Focused GameHost tests                                   | 3 passed                     |
| Package and standalone production builds                 | Pass                         |
| Standalone Playwright, fresh loopback evidence directory | 20 passed                    |
| Formatting and Git diff checks                           | Pass                         |

Dimi reported that the R1.4 build worked in browser and mobile playtests on 2026-12-01.

## Remaining risks or follow-up work

Pursuit uses the existing 72 units/s. Revisit the return speed if future playtests support a shorter target. R1.5 owns normal landscape layout and camera tuning.

### Playability review

The deterministic charger fixture uses spawn seed 1 and upgrade seed 2. It clears the normal waves with Rapid Fire, circles during the actual charger encounter, wins, and replays the same full run. The survivor fixture starts at opposite corners or kites for 600 fixed ticks, then measures return and allows the real automatic attack to clear the wave.

```bash
pnpm -F @funkspace/wave-survivor test --no-cache src/application/GameRuntimeFullRun.test.ts -t 'circle-at-boss earns won'
pnpm -F @funkspace/wave-survivor test --no-cache src/application/GameRuntimeDistantSurvivor.test.ts
```

In the standalone build, move toward a world edge before the final upgrade and watch for the entry cue and announcement. Once the charger shows a wind-up, move across the corridor and check that the charge follows the warned path. Background and return during a charge, then finish the encounter and Replay. During an ordinary wave, lead a surviving enemy outside the view until the last-enemy cue appears. Stop, time the return, and check that the wave waits for the kill.
