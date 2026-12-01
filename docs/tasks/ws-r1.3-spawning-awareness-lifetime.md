# Task WS-R1.3 — Fair spawning, awareness and offscreen lifetime

## Task metadata

- **Status:** Implemented, verified in automated game and browser checks, and accepted by Dimi after playtesting.
- **Task group:** [WS-R1](../features/wave-survivor-delivery-plan.md#ws-r1-build-the-larger-world-and-centered-camera).
- **Owner:** Dimi owns product acceptance. The implementing agent owns the code and automated evidence.
- **Last updated:** 2026-12-01.
- **Related documentation:** [R1.1–R1.2 checkpoint](ws-r1.1-r1.2-world-camera.md#r12-first-playable-checkpoint) and [ADR-005](../decisions/ADR-005-wave-survivor-campaign-foundations.md).

## Requested outcome

Use the larger world for normal enemies and projectiles. Give normal entries a fair warning, and keep ordinary enemy and projectile lifetime independent of what the camera draws.

## Context and scope

The starting revision `eb6e33f30254a55ae9e62c8428d8db8ff508fdc6` has the centered camera and responsive Canvas, while normal spawning, activation and cleanup still use the original arena. Target acquisition considers all active enemies. Retain the deterministic fixed step, package boundary, replay seeds, cap timing, projectile hit rules, and existing charger encounter.

## Files changed

- `GameRuntimeSession.ts`, `GamePresentationPort.ts` and `CanvasGameRenderer.ts` pass the latest usable logical size into fixed-step awareness and project warnings against the moving view.
- `SpawnFairness.ts`, `EnemyState.ts` and `NearestEnemyTarget.ts` enforce legal candidates, the entry deadline, and visible in-range targeting.
- Domain, application and renderer fixtures cover the new rules and update assertions grounded in the former single-screen arena.

## Main decisions

| Geometry              | Consumer                                                                                                                                                                                                                                                                                                |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Immutable legal world | Full-body spawn clearance and the radius-safe destination for direct pursuit. The inset world is convex, so the path from an accepted candidate to that destination is legal.                                                                                                                           |
| Logical awareness     | Center once per fixed update after player movement, using the renderer's last usable logical size. Use the 360 × 640 reference view in headless play. Awareness gates normal activation and acquisition of a new target. Canvas projects warnings from the latest pose without changing the simulation. |
| Candidate perimeter   | Expand awareness by enemy radius plus speed × 0.75 s. Keep the 1.25 s minimum estimated contact time and at most 12 seeded samples per due attempt. Consume the request and allocate an ID only on success.                                                                                             |
| Cleanup               | Retain normal enemies against world bounds plus 64 units and projectiles against world bounds plus 32 units, with circle intersection at the boundary. Keep death expiry and the projectile's 2.5 s lifetime on the attempt clock.                                                                      |

A normal entrant stays harmless until at least 0.75 s after acceptance and its body touches the current awareness rectangle. Early reveal shows an outlined cue. An active enemy keeps its ID, health and cap slot through a pan. New shots choose the nearest visible, damageable enemy within inclusive 800-unit center reach. Equal distance selects the lower ID. A fired shot keeps its trajectory and can hit outside the view.

## Validation performed

The same seeded input and resize trace held an impossible spawn at a world corner. A later legal view accepted exactly one enemy. The scheduled wave time, accepted attempt time and delays were asserted separately in the session fixture.

| Fixture measurement                  | Result                         |
| ------------------------------------ | ------------------------------ |
| Scheduled due time on the wave clock | 0.500 s                        |
| Accepted time on the attempt clock   | 1.125 s                        |
| Fixed updates blocked by the cap     | 3                              |
| Fairness rejection before acceptance | 1 attempt, 12 rejected samples |

Application tests also covered harmless early reveal, offscreen identity and cap occupancy, one kill and expiry for an offscreen dying actor, and identical hit traces for a shot fired before a view resize. The narrowed view lost sight of the projectile before its hit. Legacy full-run fixtures exercised wins, losses and replay with the updated normal entries and visible-only acquisition. The moving rectangle fixture is 20 units wider on each side so it still exercises a win with Swift Movement.

All checks passed on the diff based on `eb6e33f30254a55ae9e62c8428d8db8ff508fdc6` in the isolated checkout with Node 22.22.0 and pnpm 10.30.3. [Exact commands and results](/Users/dimi/.codex/.chatgpt-projects/g-p-6a8710cd7ee88191854df38f76499083/artifacts/ws-r1.3-2026-12-01.gOB7Zt/automated-results.jsonl)

| Check                                                    | Result                       |
| -------------------------------------------------------- | ---------------------------- |
| Game typecheck and scoped ESLint                         | Pass                         |
| Focused game tests                                       | 203 passed across 6 files    |
| Full game tests                                          | 1,005 passed across 60 files |
| Package and standalone production builds                 | Pass                         |
| Standalone Playwright, fresh loopback evidence directory | 20 passed                    |
| Formatting and Git diff checks                           | Pass                         |

Dimi reported that the R1.3 changes worked in his playtest on 2026-12-01.

## Remaining risks or follow-up work

R1.4 should use the fixed update's logical awareness and actual legal world for choosing a fair boss entry lane and evaluating warning readability. Preserve the independent world-space path and collision of a committed charge. The charger still uses its legacy region for entry, movement, wall stops, cleanup and completion. Reuse world-relative projectile rules and keep the existing once-only defeat and loss-precedence behavior. A point-blank hit can still resolve within its firing tick, before Canvas can draw the projectile. R1.5 owns camera tuning and comparative physical-device evidence.
