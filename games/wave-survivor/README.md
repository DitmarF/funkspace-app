# Wave Survivor

Wave Survivor is the first standalone FunkSpace game package. It exposes a
minimal lifecycle API for portfolio integration and currently renders a
responsive grey-box arena with deterministic player movement, keyboard and
virtual-joystick input, automatic projectile combat, health, enemy defeat,
four normal waves, between-wave upgrades, one boss, won/lost results, and replay.
The standalone demo starts idle until its native Start button is activated.

## Try the standalone demo

From the repository root, install the workspace dependencies and start the demo:

```bash
pnpm install --frozen-lockfile
pnpm --filter @funkspace/wave-survivor demo
```

Open [http://localhost:5173](http://localhost:5173). The demo command builds the
package before starting Vite on localhost and requires port 5173 to be free.
Select **Start game**. Move with WASD or the arrow keys and select **1** Knife,
**2** Gun, or **3** Shotgun. Press **Space** with the Canvas focused to Dash.
Tab to the action buttons and use Enter or Space for the focused button.

On a phone, keep one thumb on the lower-left joystick and use the lower-right
playfield overlay with the other thumb. Knife, Gun and Shotgun stack along
the right edge above the wider Dash button. Either thumb can touch first.
The selected button shows a checkmark and pressed state. Firearm ammo and
reload status appear above the weapon stack, and Dash shows Ready or Recharging.

Attacks are automatic. A faint ring around the player shows the selected
weapon's targeting reach throughout play. The ring changes size when you
switch weapons. The knife still damages enemies in its facing sweep.
Clear four waves, choose an upgrade after each one, and defeat the charger.
The result screen offers replay.

The automatic gun acquires the nearest visible, damageable enemy within 134.4
world units, using the lower enemy ID for ties. A fired shot keeps its launch
direction through camera movement and travels up to 134.4 world units. The final
step stops at that distance and tests contact there before the shot expires.
The gun starts each attempt with 10 rounds. The tenth shot starts a two-second
automatic reload from unlimited reserve. Reload uses simulation time, which
stops while paused or choosing an upgrade. Replay starts with a full magazine.

The knife uses a 48-unit center reach, a 120-degree sweep, and 0.8 seconds of
shared attack recovery. The swing deals 1 damage to each eligible enemy inside
its sector and displays that sector in world space for 0.15 simulation seconds.

The shotgun acquires one target within 67.2 world units, half the gun's reach,
and fires six pellets across a 45° fan at −22.5°, −13.5°, −4.5°, +4.5°,
+13.5°, and +22.5° from its captured aim.
One volley spends one shell and
starts 1.5 seconds of shared attack recovery. Each pellet can travel up to 67.2
world units and deal 1 damage. The second volley starts a 2.5-second reload
from unlimited reserve. Each firearm tracks its own magazine and reload.
The Canvas draws a gun shot at a 2.4-unit radius and each shotgun pellet at a
1.2-unit radius. Both firearms use a 4-unit collision radius.

The standalone demo starts with the gun. Its buttons and keyboard shortcuts
use the package controller for weapon selection and Dash.

## Current status and integration

The standalone game passed Gate 2, including its pacing, in September 2026.
See the [implementation history](../../docs/features/wave-survivor-implementation-plan.md)
and [portfolio handoff](../../docs/tasks/fs-6.6-portfolio-closure-game-handoff.md)
for that evidence. The [campaign plan](../../docs/features/wave-survivor-nightmare-campaign.md)
defines the revised game, and [WS-R7 in the delivery plan](../../docs/features/wave-survivor-delivery-plan.md#ws-r7-integrate-the-game-into-funkspace)
covers the planned dedicated play route and accessible game UI.

The package root exports `createGame()` and its public controller, mount,
theme, status, event and result types. A host supplies a Canvas, a sized
viewport and resolved theme values. The controller supports start, pause,
resume, restart, upgrade selection, theme updates and destruction. The optional
`onStatusChange` and `onEvent` callbacks expose discrete UI updates while the
game owns simulation and rendering. See the [public API](#public-api) for an
integration example, lifecycle details and cleanup requirements.

For package checks and builds, see [commands](#commands). The game runs
independently of the portfolio and does not import frontend code.

## Implementation and acceptance history

The sections below preserve the dated development and validation history. Where
an older checkpoint describes work or approval as pending, the later Gate 2
decision and current status above supersede that checkpoint.

The current gameplay slice uses seeded randomness to sample fair offscreen
spawn candidates by perimeter length. Entering enemies receive static
directional border warnings, become active when their collision circles first
intersect the visible arena, and then continue direct deterministic pursuit.
The runtime caps live enemies, rejects candidates with insufficient contact
time, and removes invalid or fully escaped enemies only beyond a larger logical
despawn boundary. Enemy runtime phases are `entering`, `active`, and `dying`.
Finite schedules apply per-wave active-enemy caps, and seeded upgrade choices
offer Rapid Fire, Swift Movement, and Vitality between waves.

## Gate 1 status

Gate 1 passed on August 30, 2026 after successful PC and real-smartphone manual
reviews and the complete automated validation suite. The accepted grey-box loop
includes movement, enemy pressure, automatic projectile combat, enemy defeat
and kill count, player health and invulnerability, terminal loss, semantic
status, and clean restart.

### Historical Gate 1 tuning

This is the Gate 1 acceptance snapshot. Finite-wave scheduling/capacity below
supersedes its single spawn interval and live-enemy limit.

| Value                         | Accepted setting |
| ----------------------------- | ---------------: |
| Player speed                  |    `120 units/s` |
| Enemy speed                   |     `72 units/s` |
| Player health                 |              `3` |
| Enemy health                  |              `1` |
| Contact and projectile damage |              `1` |
| First spawn delay             |           `0.5s` |
| Spawn interval                |          `0.75s` |
| Maximum live enemies          |              `4` |
| Minimum contact warning       |          `1.25s` |
| Attack cooldown               |           `1.5s` |
| Projectile speed              |    `320 units/s` |
| Projectile radius             |        `4 units` |
| Player invulnerability        |          `0.65s` |
| Enemy dying display           |         `0.125s` |

## EPIC 5 implementation status

Implementation is complete. Dimi reported PASS for PC and smartphone gameplay
and the standalone upgrade flow (recorded September 4, 2026). The subsequent
EPIC 5 review identified upgrade exhaustion and short-viewport layout issues;
both now have fixes and automated regressions. Those follow-up fixes have not
had a separately documented targeted real-device review. Dimi subsequently
confirmed current PC/smartphone PASS and approved Gate 2 on September 6, 2026;
the specific short-viewport/input recheck remains a follow-up evidence item.

## WS-6.1 finite run candidate

The [Gate 2 follow-up](../../docs/features/wave-survivor-implementation-plan.md#gate-2-review-follow-up--2026-09-06)
fixes the review's nonterminal callback publication defect and scoped test-lint
warnings. Dimi explicitly confirmed PC/smartphone PASS, Gate 2 approval and
accepted current pacing on September 6, 2026. Earlier task-level pending
statements below are historical and superseded by that decision. Human duration
measurements and the specifically documented EPIC 5 short-viewport/input recheck
remain unrecorded; approval does not manufacture either.

Status callbacks may restart, pause or destroy the same controller. Follow-on
wave milestones require the same live run; pausing preserves an already entered
encounter's milestone but schedules no gameplay. Upgrade requests require that
run still to be choosing. Controller scheduling checks the actual phase after
callbacks. Valid upgrade acceptance still returns true if a callback subsequently
changes lifecycle. No public event/type or second callback system is added.

The internal `PROVISIONAL_RUN_DEFINITION` now specifies four existing normal
waves followed by one explicit boss encounter. Finite lookup rejects invalid
indexes instead of repeating a wave. Successor resolution requires one upgrade
after each normal wave (four choices, including before the boss), and no upgrade
after final encounter completion. Construction validates nested wave content
and rejects runs whose upgrade opportunities exceed the canonical 15 levels.
Tests cover all 81 legal four-choice paths without pool exhaustion.

WS-6.3 removes the production repeat bridge: the fourth upgrade now enters one
boss. The normal schedule is absent during that final encounter, preventing
additional normal waves or upgrades. Normal completion remains queue empty
plus no entering/active enemies. WS-6.5 implements victory and terminal stop;
an empty boss arena is not treated as victory.

See the [candidate pacing record](../../docs/features/wave-survivor.md#106-ws-61-candidate-pacing-record--2026-09-05)
for counts, intervals, caps, and provisional review targets. Dimi's explicit
enemy totals remain `4 / 6 / 8 / 10`. WS-6.10 provisionally reduces wave 4's
entering/active cap from 6 to 5, yielding `2 / 3 / 4 / 5`. Wave 3 uses `4 + 4`
and wave 4 uses `6 + 4`; group offsets/intervals are unchanged.
The old repeat bridge has been removed by WS-6.3.
A reproducible session test (spawn seed 1, upgrade seed 2, stationary player,
`1/60s` updates, Rapid Fire after each completed wave) clears all four normal
waves in `6.95 / 8.58 / 10.48 / 11.88s`, totaling `37.90` simulation seconds
with 28 kills and 2 health remaining.
Earlier tuning measurements are historical. Measurements exclude choice time and the
absent boss; scheduled offsets alone exclude capacity waiting.
Current structure and pacing are accepted by Dimi. The original 5–7-minute target
is superseded for this build without a replacement numerical target; human
duration observations have not been supplied.

## WS-6.2 charger candidate

`src/domain/enemies/ChargerBoss.ts` defines one provisional charger and its
deterministic **approach → wind-up → charge → recovery** cycle. The existing
session dispatches active charger movement, reusing normal targeting, projectile
hits, contact damage/immunity, and exactly-once defeat counting. Boss actions
are separate from entering/active/dying and add no second body or health owner.

Candidate tuning: 24 health, radius 24, contact damage 1; approach at 48 units/s
for 1.25s; stationary wind-up 0.8s; charge at 280 units/s for at most 0.8s/224
units; stationary recovery 1s. Direction locks at wind-up. First wall contact
ends charge immediately; the body stays inside the arena, and zero-length aim
has a deterministic inward fallback. All active actions remain damage-eligible.
Action deadlines use the existing gameplay simulation clock and freeze on pause.

Real-session fixtures with an already-active boss and a scripted rectangular
route defeated it in **30.82s / 43.13s / 46.00s** for four Rapid Fire / Swift
Movement / Vitality upgrades respectively, without taking damage. These are
simulation diagnostics, not human gameplay, production-entry, or fairness
acceptance. See the [definition and evidence](../../docs/features/wave-survivor.md#107-ws-62-charger-candidate)
for exact configuration, fixture setup, and ideal all-hit duration estimates.

Production entry and static action telegraphs are implemented by WS-6.3/6.4.
Terminal integration is implemented by WS-6.5. At the entry/telegraph validation
checkpoint, the planned PC/phone assessment of the positioning challenge,
final balance, manual acceptance and Gate 2 were pending. Dimi later accepted
the current pacing and approved Gate 2.

## WS-6.3 boss entry

After the fourth upgrade, one boss enters straight down from `(180,-96)` at
48 units/s. The warning lasts 1.5s before first visibility and 2.5s until the
full body is inside at `(180,24)`. Player movement remains available; entry
is untargetable and contact-harmless even while partly visible. Pause freezes
entry on the overall simulation clock. Boss-specific cleanup bounds retain
the larger entry safely. Health/upgrades and overall time are preserved.

A static double chevron and text announce the top entry using semantic colors.
The existing `wave-started` event adds optional `encounterKind`; boss entry
sets it to `"boss"`. Both demo and portfolio host announce the boss without a
new event variant. Normal events retain their existing payloads. See the
[entry contract and acceptance record](../../docs/features/wave-survivor.md#108-ws-63-deliberate-boss-entry).

No normal schedule or upgrade follows the boss. WS-6.5 now ends gameplay on
confirmed boss defeat; no victory is inferred from
an empty arena. Action telegraphs are implemented below. Dimi's PC/phone warning and escape
review, including thumb/joystick occlusion, remains pending.

## WS-6.4 static boss action telegraphs

Active boss snapshots carry a copied, frozen `bossAction`: phase, remaining
simulation seconds, and the Domain-calculated charge corridor during wind-up
and charge. The same bounded travel calculation drives movement and warning;
the renderer never predicts a target or endpoint. Direction stays locked after
wind-up begins. Wall contact shortens the charge and immediately starts recovery.

Approach has its label and existing diamond; wind-up adds an inner ring,
countdown, outlined corridor, and endpoint arrow; charge keeps the remaining
corridor/arrow with a heavier outline; recovery shows two bars and a countdown.
All cues are static shapes/text using existing semantic colors, with no flashing,
pulsing, shake, or optional-effects dependency. Pause freezes the countdown/path;
theme and size changes only redraw. Entry/death/restart remove action warnings.

The outlined capsule is the boss's physical **48-unit-wide swept body**, including
rounded ends. The player center needs **more than 12 units beyond its outline**
to avoid contact (combined radii 36); touching counts as contact. Recovery is a
stationary repositioning opportunity, not contact immunity. All active actions
remain contact-dangerous. Focused relative swept-circle checks use actual boss
movement segments and the player's bounded fixed-step displacement; this catches
grazes missed by endpoint sampling while retaining projectile-before-contact
defeat, shared immunity, and normal-enemy behavior.

See the [telegraph contract and collision evidence](../../docs/features/wave-survivor.md#109-ws-64-static-action-telegraphs).
**Manual acceptance — 2026-09-05:** Dimi reports all WS-6.4 manual tests PASS:
smartphone anticipation/avoidance, recovery readability across themes and
simplified effects, and thumb/joystick occlusion. No device models or measured
durations were supplied. This accepts that task's checks, not Gate 2 or the new
victory behavior. WS-6.10 still owns final tuning.

## WS-6.5 terminal victory and loss

`won` joins the existing lifecycle. One shared session finalizer computes score,
constructs a frozen `RunResult`, and commits it to `RuntimeState.result` before
resetting input and notifying status observers. The internal `session.result`
getter returns that same object; rendering and status never recalculate it.
WS-6.8 now publishes that result and displays it in the standalone demo.

Victory requires a valid active charger to transition to dying through existing
defeat accounting in the final encounter. Missing, invalid, escaped, or already
dying bosses and empty arenas do not award a win. Projectiles/defeats still precede
contact: a boss killed that update cannot deal contact damage. If another active
enemy nevertheless defeats the player, loss takes precedence. A player already
dead at update start loses without advancing time or processing enemies.

Kills include the boss once. Completed normal waves are derived from progression:
current normal number minus one, or all four when the boss is entered. Encounter
reached includes the boss at 5. Time is the committed overall simulation clock,
including the final combat step, entry and wind-up, excluding choices/pauses and
terminal time. At 29 kills, four normal clears and 5/7 health, victory scores 1261.

Both outcomes block updates, choices, start/resume, and progression. The existing
loop draws the terminal frame and suspends scheduling; static WON/LOST markers,
theme redraws and resizing remain available. The demo's existing announcement
and Restart button support both outcomes. Restart creates fresh state/result;
previous result references remain frozen. A loop generation guard prevents a
callback-driven restart/destroy from continuing the old frame.

WS-6.8 newcomer checks were reported PASS by Dimi (2026-09-05). WS-6.9 replay
automation and Dimi's manual PASS are recorded below. At this earlier checkpoint,
final tuning and Gate 2 remained pending; Dimi subsequently accepted the current
pacing and approved Gate 2. See the [terminal rules and evidence](../../docs/features/wave-survivor.md#1010-ws-65-terminal-completion).

## WS-6.8 standalone Start → result → Replay

The demo initially stays idle behind movement/auto-fire instructions and a native
**Start game** button. Starting hides the instructions and focuses the Canvas.
Visibility return calls the existing guarded resume; it cannot start idle or
terminal runs. Keyboard and joystick gameplay remain in the existing adapters.

Each completed run publishes one frozen public event:

```ts
{ readonly type: "run-finished"; readonly result: RunResult }
```

The event holds the already-finalized frozen result. Notification order is commit
result/outcome → reset movement → guarded `run-finished` → terminal status. The
publication flag is set before calling the host. If that callback restarts or
destroys, obsolete terminal status is suppressed using the completed run's state
identity. A status callback may also restart/destroy safely after publication.
Restart resets the per-run guard; abandoned or destroyed unfinished runs publish
nothing. No new event bus, live score, clock, or result recalculation is added.

The demo explicitly switches over every event variant. Its semantic result panel
shows **You won! / You lost**, score, wave reached, and elapsed time formatted as
minutes:seconds (fractional seconds omitted). A native **Replay** button calls
the existing `restart()`. Focus moves to the outcome heading; Tab reaches Replay.
A polite announcement summarizes the supplied record. Start/result/upgrade
panels are mutually hidden as appropriate; replay clears stale results/options
and returns focus to the Canvas. Panels scroll and fill short screens, including
landscape and enlarged text. The defensive upgrade-exhaustion Restart remains.

The frontend loader aliases the package `GameEvent`, including its `RunResult`.
At the WS-6.8 checkpoint, the portfolio host ignored result and upgrade milestones.

Real runtime fixtures prove publication/immutability and callback safety. Mocked
result events in browser tests prove DOM behavior only; a separate real-runtime
browser check proves idle/Start and visibility gating. **Manual update:** Dimi
reports the WS-6.8 newcomer checks PASS (2026-09-05); no device models or duration
measurements were supplied. See the [event/UI contract](../../docs/features/wave-survivor.md#156-ws-68-result-publication-and-standalone-flow).

## WS-6.9 immediate replay

Replay reuses the controller, Canvas, renderer, resolved theme and input adapters.
The existing initial-state factory resets all gameplay fields, result and boss
state; both seeded streams rewind under the unchanged production seed policy.
The one loop stops and clears accumulated time before restarting. Retained frozen
results stay unchanged, and each newly completed run can publish exactly once.
Restart callbacks cannot append an obsolete wave notification or override pause.

Held-key repeats cannot revive cleared movement; release and press again. Replay
releases joystick capture, so an old pointer gesture cannot move the new player.
The demo clears result/upgrade panels and restores Canvas focus. Hidden activation
immediately pauses the new run and defers focus until visibility returns.

Automated fixtures compare full state and event/status/render sequences for fresh
win/loss runs against three replays, exercising both streams, all four choices and
boss actions. Controlled enemy defeats/invulnerability make these lifecycle tests,
not pacing evidence. Browser mocked results separately verify UI cleanup.

**Manual update — 2026-09-05:** Dimi reports the WS-6.9 repeated-replay and input
interruption checks PASS. No device models or timing measurements were supplied.
Gate 2 remains separate from that task acceptance.

## WS-6.11 deterministic production full runs

`src/application/GameRuntimeFullRun.test.ts` uses production combat, spawn seed
**1**, upgrade seed **2**, and the production fixed step (currently 1/60 second).
The WS-6.11 winning script stood still through four normal waves, selected
**Rapid Fire** from each offer, then rotated its movement intent at one radian
per simulation second starting at boss entry. The loss script stayed still.

With the WS-R2.2 magazine, the win script also circles in wave 4. It won at
81.97 simulation seconds with 29 kills and 2 health. The stationary script lost
in wave 4 at 38.68 simulation seconds with 27 kills. Both use production inputs
and seeded offers.

Each run is bounded by **9000 gameplay steps** (currently 150 simulated seconds),
with progress/health/enemy diagnostics on failure. This is not a completion timer
or pacing target. Tests assert ordered events, score/progress/time, frozen
results, unchanged terminal state and fresh/replay equivalence. The winning
run takes four legal upgrades and defeats the boss. Twelve companion
cases naturally reach entry/wind-up/charge/recovery, pause, then resume, restart
or destroy, checking clocks, warnings and cleanup.

Older constructed-combat/queue tests remain boundary evidence; browser mocked
result events prove UI behavior only. **Rerun after WS-6.10 tuning** without
altering production balance merely to make scripts pass. Successful scripts prove
correctness, not human playability, pacing or boss fairness. Dimi retains Gate 2.

## WS-6.10 provisional balance

For current full-run tuning and device handoff, see the
[WS-6.10 evidence record](../../docs/features/wave-survivor.md#159-ws-610-provisional-full-run-balance).
Only wave 4's cap changes (6 → 5); counts, combat, upgrades, boss timings and
score weights remain unchanged. A test-only 18-run matrix covers three build
paths, spawn seeds 1/42/2026 (upgrade seed 2), and rectangular/stationary input.
Each build wins at least one moving run; all nine stationary controls lose.
Successful scripts take 72.47–93.08 simulation seconds, including boss entry,
excluding choices/pauses. They do not establish a human visit duration. Dimi
accepted current pacing and approved Gate 2 on September 6, superseding the
original 5–7-minute target for this build. No balance values change in the
callback cleanup.

## WS-6.6 score candidate

The internal `src/domain/score/CalculateScore.ts` provides a readonly
`ScoreInput`, frozen `SCORE_WEIGHTS`, and pure `calculateScore()` function:

```text
10 * enemiesDefeated + 100 * normalWavesCleared
  + (won ? 500 + floor(100 * currentHealth / effectiveMaximumHealth) : 0)
```

A defeated boss counts as one enemy, never an additional normal wave. Use the
existing kill count, completed finite normal encounters, terminal outcome,
player health, and `getEffectiveMaximumHealth()` after upgrades as inputs.
Counts must be non-negative safe integers; health values must be finite, with
a positive maximum and current health within bounds. Invalid numeric inputs
or unsafe totals throw `RangeError`; a non-boolean win flag throws `TypeError`.
Repeated evaluation is stateless and never accumulates points. Time is not an
input, and losses earn neither victory nor remaining-health bonuses.

For example, a loss with 7 kills and one normal clear scores **170**. A
win with 29 kills, four normal clears, and full health scores **1290**; at
3/6 upgraded health it scores **1240**. These arithmetic examples now use the same
formula as terminal integration. See [input ownership and examples](../../docs/features/wave-survivor.md#113-ws-66-score-candidate).

WS-6.5 integrates authoritative session inputs with WS-6.7 result construction. The
scoring rule adds no live-score system, economy, time bonus, or persistence.
At the earlier score-candidate checkpoint, reward approval and Gate 2 were
pending; the subsequent Gate 2 decision accepted the current gameplay and pacing.

## Public API

`RunResult` is also exported as a type from the package root:

```ts
import type { RunResult } from "@funkspace/wave-survivor";
// { readonly outcome: "won" | "lost"; readonly score: number;
//   readonly waveReached: number; readonly elapsedSeconds: number; }
```

WS-6.7 defines this minimal completion record and the internal pure
`createRunResult()` factory. The factory validates, copies just the four
primitive fields, and freezes the new object at runtime. It rejects invalid
outcomes with `TypeError`, and invalid numeric values with `RangeError`: score
must be a non-negative safe integer, wave reached a positive safe integer,
and elapsed seconds finite and non-negative. Readonly types alone do not
freeze arbitrary objects created by a host.

Wave reached means the highest encounter entered (one-based), including the
boss at `normalWaves.length + 1`, currently 5; it is distinct from normal waves
cleared for scoring. Score comes from `calculateScore()`. Elapsed seconds come
from the overall gameplay simulation clock, including capacity waiting and
boss entry/wind-up, excluding idle, pauses, upgrade selection, and terminal
time. The per-wave schedule clock is unsuitable because it pauses at capacity.

See [field ownership and integration requirements](../../docs/features/wave-survivor.md#155-ws-67-completion-record).
The frontend loader aliases the package type. WS-6.8 delivers results and the
standalone result UI; WS-6.9 adds deterministic replay verification. WS-6.5 tests
terminal sampling and preservation of retained result references across restart.
Boss entry does not itself complete the run. Dimi reported the WS-6.8 newcomer
flow PASS; at that earlier checkpoint final Gate 2 approval was pending and was
subsequently granted.

```ts
import {
  createGame,
  type GameEvent,
  type GameStatusSnapshot,
} from "@funkspace/wave-survivor";

const onStatusChange = (status: GameStatusSnapshot) => {
  // Update semantic DOM when phase, progress, selection, or ammunition changes.
};
const onEvent = (event: GameEvent) => {
  // Announce wave milestones or render event.options for an upgrade choice.
};
const game = createGame({
  canvas,
  viewport,
  keyboardScope: inputScope,
  theme,
  onStatusChange,
  onEvent,
});
game.start();
game.selectWeapon("knife");
game.requestDash();
game.pause();
game.resume();
game.restart();
game.chooseUpgrade(selectedUpgradeId);
game.setTheme(nextTheme);
game.destroy();
```

`createGame()` returns a fresh `GameController`. Lifecycle calls are
idempotent. `restart()` starts a new session from any non-destroyed state, and
`destroy()` is terminal and safe to repeat. `chooseUpgrade(id)` returns `true`
only when the ID is a valid pending option; a successful choice applies once
and resumes the existing game loop. When mount options are supplied, the
factory composes the deterministic runtime, seeded random source, movement
input, and responsive Canvas renderer. A host supplies a canvas, an
independently sized viewport boundary, and resolved `GameTheme` values through
`GameMountOptions`; theme changes are forwarded with `setTheme()`.

The optional `keyboardScope` contains the Canvas and gameplay buttons. Held
movement and key releases follow focus within it. Leaving the scope clears
held keys and queued actions. The default scope is the Canvas. The host owns
the native action buttons and shortcuts.

When the buttons overlay the playfield, the host can supply one element or
separate control regions as `controlOverlay`. The renderer measures them when
the viewport or controls resize so charger labels and entry chevrons can
clear the occupied areas.

`selectWeapon(kind)` accepts the public `WeaponKind` values `"gun"`, `"knife"`,
and `"shotgun"`. It returns whether the request was accepted. The last valid
request takes effect at the next playing fixed update. Requesting the current
weapon cancels a queued switch. Interruption and phase changes discard pending
requests. A switch preserves paid recovery, each magazine and reload, and shots
in flight. Rapid Fire shortens the recovery paid by subsequent gun shots and
shotgun volleys. Knife recovery and reload durations use their weapon definitions.

`requestDash()` queues one burst for the next playing fixed update when Dash is
ready. Current movement sets its direction, followed by the last nonzero
movement or the initial right-facing direction shown on the player. Dash moves
up to 64 world units in 0.18 seconds and stops at the first wall contact. A
successful burst starts a five-second recharge at activation. A fully blocked
burst leaves Dash ready. Pause freezes the burst and recharge, and replay
restores readiness and the initial direction.

Dash grants contact immunity until landing. Existing post-hit immunity runs
independently. The player holds the landing position through the rest of that
fixed step, where contact can deal damage once both immunity intervals have
ended. New attacks start on eligible steps outside the burst. Launched shots,
reloads, and paid attack recovery continue during Dash.

Hosts may also supply `onStatusChange`. It receives immutable snapshots with
`phase`, `waveNumber`, `currentHealth`, `maximumHealth`, `killCount`,
`selectedWeapon`, `dashReady`, and both `gunAmmo` and `shotgunAmmo` (`rounds`,
`capacity`, and `isReloading`). The callback receives the initial idle state and then runs
when a committed value changes. The final shot publishes zero rounds and
active reload together. Per-frame positions and entity state remain private to
the game and Canvas renderer.

A published `wave-cleared` status with no subsequent upgrade request is the
temporary exhausted-upgrade endpoint. Hosts should offer `restart()` here.
The demo announces “All upgrades maxed” and focuses its Restart button. The
session stays frozen, keeps the cleared wave number, and emits no empty
upgrade-choice request. The three five-level upgrades allow 15 selections;
this defensive exhaustion endpoint is unreachable in the finite four-choice
run. The old Wave 16 repeat endpoint was removed by WS-6.3. WS-6.5 implements
runtime victory behavior.

The optional `onEvent` callback receives frozen `wave-started`, `wave-cleared`,
`upgrade-choice-requested`, and `run-finished` events. Upgrade-choice events contain a frozen
array of copied `{ id, title, description }` option DTOs; effect definitions,
runtime entities, scheduler state, and random sources remain private.

Wave completion establishes a clean transition boundary: completed-wave
projectiles and dying presentation states are removed, movement input is reset,
and the gameplay clock, schedule, cooldowns, entities, health, and random
streams remain frozen while an upgrade choice is pending. Player position,
health, invulnerability deadline, kills, simulation time, accumulated upgrades,
selected weapon, magazines, reload deadlines, and paid attack recovery carry
into the next wave. Only a valid `chooseUpgrade(id)` initializes that wave and
resumes the existing loop. Replay selects the gun and starts with full
magazines and fresh recovery.

Pause, restart, window blur, document hiding, and destruction clear movement
input. Pointer cancellation or lost capture releases the joystick only when
that pointer owns the stick. The portfolio `GameHost` and standalone demo
pause on document hiding and resume on return with fresh input.

See the [WS-R2 execution and playtest record](../../docs/tasks/ws-r2-controls-and-device-acceptance.md)
for the tested build, device preview, and acceptance sequence.

## Package boundaries

- `src/domain/` owns deterministic game state, rules, actions, and port
  contracts. It must remain independent of browser and rendering APIs.
- `src/application/` coordinates the game session and lifecycle through Domain
  contracts.
- `src/infrastructure/` implements browser clocks, input, persistence, audio,
  randomness, and other external adapters.
- `src/renderer/` owns game-specific drawing and renderer implementations.
- `src/index.ts` is the only package entry point. Export public integration
  contracts deliberately; internal layers remain private.

The frontend loader aliases the event contract and mirrors selection details.
The standalone demo provides the existing upgrade selection flow. The current
`GameHost` omits those controls. The revised portfolio shell is planned in
[WS-R7](../../docs/features/wave-survivor-delivery-plan.md#ws-r7-integrate-the-game-into-funkspace).

The package uses project-owned TypeScript modules and browser primitives. It
does not use React, Next.js, Phaser, or another game engine, and it must not
import frontend source.

## Commands

From the repository root:

```bash
pnpm --filter @funkspace/wave-survivor typecheck
pnpm --filter @funkspace/wave-survivor test
pnpm exec eslint --config frontend/eslint.config.mjs games/wave-survivor/src games/wave-survivor/demo/main.js e2e/wave-survivor/demo.spec.ts --max-warnings=0
pnpm --filter @funkspace/wave-survivor build
pnpm --filter @funkspace/wave-survivor demo
pnpm --filter @funkspace/wave-survivor demo:build
pnpm exec cross-env PLAYWRIGHT_BROWSERS_PATH=0 playwright test --config playwright.demo.config.ts
```

Run the explicit scoped ESLint command as well as `pnpm lint`: root lint covers
frontend ESLint and repository formatting, but does not lint game TypeScript.
Build output is emitted to `dist/` and is not source-controlled.

## Standalone demo

`demo/` is a framework-free HTML entry point that proves the game can run
without the portfolio or Next.js. The demo builds and imports the package's
public JavaScript entry point, creates a game controller, and renders the same
responsive 360 × 640 logical arena as the portfolio host. It has no separate
gameplay or renderer implementation. Semantic wave, health, and kill text
accompany the Canvas. A keyboard- and pointer-operable DOM upgrade panel uses
the public event and controller contracts. Its scrollable panel overlays the
game with absolute positioning and a width independent of the portrait Canvas.
On short screens it uses a fixed overlay with screen-edge margins. Opening,
scrolling, and closing the panel leave the game layout and page scroll unchanged.
Loss and upgrade exhaustion are announced politely and expose a native Restart
button. Browser regressions use public-contract fixtures with the actual demo
markup and handlers, checking normal/short portrait, landscape, 200% text, full
heading/option reachability, layout stability, selection focus, and
exhausted-pool restart.
