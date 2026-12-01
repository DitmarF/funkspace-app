# Task WS-R1.1–R1.2 — Separate world bounds and render a centered camera

## Task metadata

- **Status:** R1.1 geometry complete. R1.2 and the combined playable checkpoint are pending.
- **Task group or epic:** [WS-R1](../features/wave-survivor-delivery-plan.md#ws-r1-build-the-larger-world-and-centered-camera).
- **Owner:** Dimi owns product acceptance and physical-device observations. The implementing agent owns the code, automated measurements and evidence.
- **Last updated:** 2026-12-01.
- **Related documentation:** [WS-R0 record](ws-r0-baseline-and-contracts.md), [R0.3 coordinate contracts](ws-r0-baseline-and-contracts.md#immediate-r11r12-contracts), [ADR-004](../decisions/ADR-004-game-development-architecture.md), [ADR-005](../decisions/ADR-005-wave-survivor-campaign-foundations.md) [repository guidance](../../AGENTS.md) and [task template](../templates/task.md).

## Requested outcome

Build a bounded world with the existing player and input behavior. Render a centered camera in a logical view that fits the browser independently of world simulation and backing-buffer resolution.

### Acceptance criteria from the request

- [ ] Identical starting state and fixed-step input produce the same world positions, movement speed and collision distances across viewport sizes.
- [ ] The player remains at the logical view center, including near all legal world edges and corners. The legal limit and inert outside backdrop are readable.
- [ ] HUD and movement control draw and hit areas stay fixed in screen space as the camera moves. Existing movement, keyboard focus and pointer behavior remain usable.
- [ ] Resize and orientation changes preserve the attempt, simulation time, live objects and input lifecycle. Invalid/empty dimensions skip drawing safely.
- [ ] The layout fits without stretching and DPR does not exceed the existing backing cap of 2. Logical coordinates remain stable across device scales.
- [ ] The existing Start, pause/resume, retry and destroy contracts, deterministic fixed step and public package boundary continue to work.

## Context and repository evidence

The [R0.2 baseline](ws-r0-baseline-and-contracts.md#r02--select-and-reproduce-the-implementation-baseline) identifies `c8e30295a7c969f3d125adf51e2440e16354874f` on `feature/wave-survivor`. Recheck code revision, branch and working changes when authorized to start. Work from Dimi's Wave Survivor checkout with the accepted planning changes and preserve the isolated baseline for comparison.

The baseline uses fixed 360 × 640 arena dimensions in movement, initial spawn, encounter queries, aspect fit and Canvas drawing. The joystick reads client coordinates and uses the arena dimensions for its visual snapshot. The renderer observes an independently sized viewport and repaints its latest snapshot. One fixed-step loop drives simulation and presentation, while replay re-creates runtime state and resets the existing random streams. The package root owns the public controller, status and events. The standalone shell and portfolio host each mount through that contract.

### Assumptions and open decisions

- Choose a reversible test world larger than the logical view, with a legal starting position compatible with the legacy encounter area. Record its bounds, view area and supported aspect band as prototype parameters in R1.1. R1.5 compares those values on actual screens.
- Use the R0.3 centered view and equal-area prototype math. Reuse the current 1.5 display scale cap and DPR fallback 1/cap 2. These are existing settings for this slice.
- The [device matrix](ws-r0-baseline-and-contracts.md#device-and-coverage-matrix) names the MacBook and Xperia. Dimi recorded Chrome `158.0.8127.42` on the Xperia. Verify the current version and capture actual viewport information at the physical run. A synthetic browser viewport remains a software check.

## Scope

### In scope

Explicit world bounds and legal spawn, pure camera/view transforms, uniform CSS fit and bounded backing buffer, camera-based world drawing, fixed HUD and control hit geometry, legible world edge/backdrop, and resize/orientation on the same live instance.

### Out of scope

R1.3 owns revised spawn, activation, awareness and world-space cleanup policies. R1.4 owns charger entry, warnings/attack readability and pursuit. R2 owns multi-touch and new combat controls. XP, profile persistence, final assets, full campaign, explicit revised host Resume and performance-budget instrumentation belong to later tasks.

### Protected areas

Keep ADR-004, the existing layer direction and one simulation clock. Keep public `createGame`, `GameMountOptions`, `GameController`, `onEvent` and status contracts, the existing player and input behavior, deterministic seeds, canvas unmount cleanup and the current host-specific visibility behavior. Use existing theme roles and private renderer data. Keep the portfolio, contact flow, tokens and independent game packaging outside the code change.

## Planned changes

Paths below are relative to the repository. Links identify inspected files at the selected source revision.

| Path                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Status   | Planned change and reason                                                                                                                                                                                                                                                                                                                    |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`games/wave-survivor/src/domain/arena/Arena.ts`](../../games/wave-survivor/src/domain/arena/Arena.ts)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | Existing | Reuse immutable `Bounds` and keep legacy encounter regions explicit. Add or compose a named prototype world definition with validated extents and an in-bounds initial player center.                                                                                                                                                        |
| `games/wave-survivor/src/domain/arena/WorldView.ts` and `games/wave-survivor/src/domain/arena/WorldView.test.ts`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Proposed | A private pure helper and unit test for logical view sizing, centered origin and inverse transforms. Keep CSS measurement at the adapter. Use the existing arena geometry wherever it already serves the operation.                                                                                                                          |
| [`games/wave-survivor/src/domain/movement/PlayerMovement.ts`](../../games/wave-survivor/src/domain/movement/PlayerMovement.ts) and [`domain/state/RuntimeState.ts`](../../games/wave-survivor/src/domain/state/RuntimeState.ts)                                                                                                                                                                                                                                                                                                                                                                  | Existing | Pass explicit bounds to the radius-aware clamp and initialize at the chosen legal spawn. Keep normalized intent, timing, health, speed and collision rules.                                                                                                                                                                                  |
| [`games/wave-survivor/src/application/GameRuntimeSession.ts`](../../games/wave-survivor/src/application/GameRuntimeSession.ts) and [`games/wave-survivor/src/createGame.ts`](../../games/wave-survivor/src/createGame.ts)                                                                                                                                                                                                                                                                                                                                                                        | Existing | Compose one immutable world configuration for movement, renderer and state creation. Replay creates fresh state from the same world definition. Keep the no-DOM construction, encounter region, loop and public mount behavior.                                                                                                              |
| [`games/wave-survivor/src/renderer/AspectFit.ts`](../../games/wave-survivor/src/renderer/AspectFit.ts) and [`renderer/CanvasGameRenderer.ts`](../../games/wave-survivor/src/renderer/CanvasGameRenderer.ts)                                                                                                                                                                                                                                                                                                                                                                                      | Existing | Fit the logical view in CSS and apply actual rounded backing scale. Draw the clipped, translated world pass with its legal edge and backdrop, then restore and draw the fixed screen pass. Reuse [`renderer/BackingResolution.ts`](../../games/wave-survivor/src/renderer/BackingResolution.ts) and the existing observed viewport/teardown. |
| [`games/wave-survivor/src/infrastructure/input/BrowserVirtualJoystickInput.ts`](../../games/wave-survivor/src/infrastructure/input/BrowserVirtualJoystickInput.ts) and [`domain/GamePresentationPort.ts`](../../games/wave-survivor/src/domain/GamePresentationPort.ts)                                                                                                                                                                                                                                                                                                                          | Existing | Draw and hit-test from the same screen-space layout. Update the private joystick projection/comment as needed. Its CSS hit geometry derives from the fitted client rect without camera translation or DPR, while Domain receives normalized intent. Use the existing capture/reset rules and avoid synthetic displacement on resize.         |
| [`Arena.test.ts`](../../games/wave-survivor/src/domain/arena/Arena.test.ts), [`PlayerMovement.test.ts`](../../games/wave-survivor/src/domain/movement/PlayerMovement.test.ts), [`RuntimeState.test.ts`](../../games/wave-survivor/src/domain/state/RuntimeState.test.ts), [`AspectFit.test.ts`](../../games/wave-survivor/src/renderer/AspectFit.test.ts), [`CanvasGameRenderer.test.ts`](../../games/wave-survivor/src/renderer/CanvasGameRenderer.test.ts) and [`BrowserVirtualJoystickInput.test.ts`](../../games/wave-survivor/src/infrastructure/input/BrowserVirtualJoystickInput.test.ts) | Existing | Extend the narrowest applicable tests for changed input, world bounds, transforms and resize. Keep existing behavior assertions.                                                                                                                                                                                                             |
| [`e2e/wave-survivor/demo.spec.ts`](../../e2e/wave-survivor/demo.spec.ts)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Existing | Extend the real-runtime browser lifecycle/resize case for the changed fit and continuity. Use the existing suite and fixtures.                                                                                                                                                                                                               |

Inspect [`EntryWarningGeometry.ts`](../../games/wave-survivor/src/renderer/EntryWarningGeometry.ts), [`BossEntry.ts`](../../games/wave-survivor/src/domain/enemies/BossEntry.ts) and [`ChargerBoss.ts`](../../games/wave-survivor/src/domain/enemies/ChargerBoss.ts) for legacy coordinate assumptions. Apply camera translation to existing world geometry in the renderer and keep screen announcements fixed. Keep existing warning timing, spawn activation/despawn inputs and charger behavior. `FixedStepLoop.ts`, the demo shell and the frontend host are regression consumers, outside the intended production edits.

### Implementation sequence

1. Recheck the diff and source anchors and record one bounded, reversible world fixture. Reuse existing bounds, pass them to movement and initialize a legal spawn at Start and Replay. Compare fixed-step positions and collisions on the same scripted input.
2. Define the pure centered camera and configured logical view sizing. For world-space origin `player − (W/2, H/2)`, map world to view by subtraction and view to world by addition. Cover shifted origins and all corners. Keep explicit legacy encounter bounds independent of the moving view.
3. Fit the view to the host, reuse DPR limits, and transform only the world draw pass. Draw the world boundary/backdrop with the current theme and restore transforms for screen HUD and controls. Share the measured control layout across drawing and hit-testing.
4. Verify the same instance and world state through resize, rotation, pause/visibility, replay and teardown. Check the real-runtime demo path and record known limitations with the existing suite.

## Dependencies and risks

- **Internal dependencies.** R0.1–R0.4 and the baseline package and Playwright/Vitest infrastructure. The [R0 gate](ws-r0-baseline-and-contracts.md#ws-r0-completion-gate) identifies the next authorized action.
- **External dependencies.** None for the code slice. Physical execution evidence uses the available devices in the R0 record.
- **Primary risks and mitigations.** An accidental replacement of movement or encounter bounds with visibility can change collisions or despawn actors when panning. Keep the inputs explicit and compare the same script across viewport sizes. Double-scaling can desynchronize joystick hits and drawings. Use one layout calculation and test drawing/hit agreement and repeat resize. An extra loop or observer can reset or leak state. Reuse the existing lifecycle and test teardown and repeated remounts.

## Validation plan

| Acceptance criterion                   | Planned test or manual evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Equal position, movement and collision | Extend arena, movement and runtime tests with signed world origins, legal spawn/circle clamp and the same fixed-step input under different view sizes. Compare world displacement, speed, collision threshold and elapsed simulation explicitly.                                                                                                                                                                                                                                    |
| Centered view and legal edge/backdrop  | Pure camera round-trip at center, every edge and corners. Renderer test traces the world transform and boundary draw. Desktop and Xperia checks reach legal edges, observe centered player and record readable backdrop.                                                                                                                                                                                                                                                            |
| Fixed screen-space controls            | Renderer test compares HUD/joystick geometry under different camera origins. Joystick tests exercise fitted rectangles, capture continuity and hit/draw agreement at different CSS fits. Exercise ordinary touch and keyboard movement and focus.                                                                                                                                                                                                                                   |
| Resize/orientation continuity          | Extend the real mounted demo and renderer regression to show the same Canvas, attempt and in-progress state across resize, orientation-shaped sizes and collapsed/valid viewport. Check both paused and playing state and that a viewport change cannot drop actors. Rotate the physical phone during a run.                                                                                                                                                                        |
| Bounded device scaling                 | Fit/backing tests for portrait, short/landscape, capped wide and DPR 1/2/above cap with rounding. Check equal logical movement and hit geometry across DPR and record actual device values separately.                                                                                                                                                                                                                                                                              |
| Lifecycle and fixed-step determinism   | Reuse [`GameInputLifecycle.test.ts`](../../games/wave-survivor/src/application/GameInputLifecycle.test.ts), [`GameRuntimeReplay.test.ts`](../../games/wave-survivor/src/application/GameRuntimeReplay.test.ts), [`GameControllerImpl.test.ts`](../../games/wave-survivor/src/application/GameControllerImpl.test.ts) and the standalone lifecycle cases. Compare repeated Start, pause/resume, replay and destroy for one loop, disposal and no stale input or work after teardown. |

From the selected implementation workspace root, later run the existing frozen-lockfile setup if needed and the scoped checks below. Verify current scripts first. Set `WS_R1_PHASE_OUTPUT` to a new absolute evidence directory for this run and use the repository's isolated local validation guidance.

```bash
pnpm -F @funkspace/wave-survivor typecheck
pnpm -F @funkspace/wave-survivor test
pnpm exec eslint --config frontend/eslint.config.mjs games/wave-survivor/src games/wave-survivor/demo/main.js e2e/wave-survivor/demo.spec.ts --max-warnings=0
pnpm -F @funkspace/wave-survivor build
pnpm -F @funkspace/wave-survivor demo:build
FS_CI_SUITE=demo FS_CI_PHASE_OUTPUT="$WS_R1_PHASE_OUTPUT" PLAYWRIGHT_BROWSERS_PATH=0 pnpm exec playwright test --config playwright.ci.config.ts
```

### Manual checks

1. On the MacBook, use keyboard movement from the center to the edges. Resize across the portfolio-independent demo fixture sizes and switch away/return. Record focus, visible geometry, input and continuity using the baseline shell lifecycle.
2. On the Xperia, capture the browser/version, CSS viewport, DPR and text setting first. Repeat edge movement in portrait and landscape, rotate during play, try the named control with touch, interrupt visibility and verify current lifecycle and controls. Repeat with larger text where available. Dimi records reachability and readability.
3. Keep visual observations separate from automated layout checks. Record absent or pending device coverage using the [R0 measurement procedure](ws-r0-baseline-and-contracts.md#repeatable-measurement-procedure).

## Completion record

### R1.1 geometry phase

#### Files changed

- Game geometry in `domain/arena/{Arena,WorldDefinition,WorldView}.ts`, movement in `domain/movement/PlayerMovement.ts`, and runtime initialization and wiring in `domain/state/RuntimeState.ts`, `application/GameRuntimeSession.ts`, and `createGame.ts`.
- Internal Domain exports and explicit encounter bounds in `domain/enemies/{BossEntry,ChargerBoss}.ts`.
- Tests for world definition, view transforms, player movement, runtime initialization, and session movement and replay.

#### Main decisions

The former 360 × 640 arena served as the player movement limit and start reference, the Canvas and input layout, and the base region for spawning, activation, cleanup, and charger geometry. `LEGACY_ENCOUNTER_BOUNDS` now names that encounter region. The existing Canvas, aspect fit, and joystick still draw or measure the original presentation.

[`PROTOTYPE_WORLD`](../../games/wave-survivor/src/domain/arena/WorldDefinition.ts) defines the 1,440 × 1,440 world at (−540, −400), start (180, 320), radius 12, logical view area 230,400, and supported aspect band 9:16 through 16:9. The definition validates extents, clearance for the entire player circle, and the logical view settings. Initialization and Replay share the immutable definition, and the fixed update uses its bounds for radius-aware movement.

R1.2 should use these entry points:

1. In [`createGame.ts`](../../games/wave-survivor/src/createGame.ts), supply the same `PROTOTYPE_WORLD` to the Canvas adapter that initializes the session. Use `world.bounds` for the legal edge and `world.view` for the view settings.
2. Measure the viewport in the browser adapter. For a finite positive width-to-height ratio, call [`calculateLogicalViewSize(world.view, availableAspect)`](../../games/wave-survivor/src/domain/arena/WorldView.ts). Feed its width and height into CSS fit. Keep CSS and backing-buffer calculations at the adapter.
3. Use `createCenteredView({ x: snapshot.playerX, y: snapshot.playerY }, size)` for the world-space view rectangle. Translate the Canvas world pass by `(-view.x, -view.y)`. The same module exports `worldToView(position, view)` and `viewToWorld(position, view)` for explicit point projections. Use the logical size and fitted CSS rect for the screen pass and joystick layout.

#### Validation performed

Tested the R1.1 diff based on `5815dd64aceda9f9244bbd1d8932223d91dbe8f9` in an isolated local checkout with Node 22.22.0 and pnpm 10.30.3.

| Command                                                                                                                                                         | Result                          |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------- |
| `pnpm -F @funkspace/wave-survivor typecheck`                                                                                                                    | Pass                            |
| `pnpm -F @funkspace/wave-survivor test --no-cache`                                                                                                              | Pass, 965 tests across 60 files |
| `pnpm exec eslint --config frontend/eslint.config.mjs games/wave-survivor/src games/wave-survivor/demo/main.js e2e/wave-survivor/demo.spec.ts --max-warnings=0` | Pass                            |
| `git diff --check`                                                                                                                                              | Pass                            |

Automated geometry tests cover invalid configurations, all edges and corners, and inverse transforms. In portrait, the top-left legal center (−528, −388) maps to (180, 320). The session fixture ran the same 100 fixed ticks with portrait, landscape, and capped-wide logical views. All three produced 200 units of displacement at 120 units/s, the same elapsed time, and first contact at 24 units on tick 12. Replay restored the configured start and reproduced the shifted boundary.

#### Remaining risks or follow-up work

The Canvas still displays the original arena, and player movement can leave that visible rectangle until R1.2 applies the camera. R1.2 owns the mounted resize, draw, and input evidence and the six-check combined checkpoint above. The geometry evidence is automated. MacBook and Xperia playability observations are pending. R1.3 and R1.4 own adoption of the larger world for encounters.
