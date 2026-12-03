# Wave Survivor Detailed Delivery Plan

## Project status and authority

- **Status:** Dimi accepted the concept as the basis for this detailed outline on 2026-11-04. Dimi accepted and closed WS-R1 on 2026-12-01 after browser and mobile playtests. See the [WS-R0 execution record](../tasks/ws-r0-baseline-and-contracts.md) and the [WS-R1 closure record](../tasks/ws-r1.5-camera-and-device-validation.md).
- **Owner:** Dimi owns product direction, supplied music/art decisions and play acceptance. The implementation owner maintains code, tests and execution records.
- **Target release:** First complete public campaign; not calendar-scheduled.
- **Baseline:** Inspected repository revision 3ccc77f54bc61a776dba85195f3b7a40cd286530. Recheck the selected implementation revision in WS-R0.
- **Product rules:** [Nightmare Campaign Plan](wave-survivor-nightmare-campaign.md).
- **Architecture:** [ADR-004](../decisions/ADR-004-game-development-architecture.md) governs the engine. [ADR-005](../decisions/ADR-005-wave-survivor-campaign-foundations.md) records the planned extension reviewed in [WS-R0.3](../tasks/ws-r0-baseline-and-contracts.md#r03--review-state-ownership-and-migration-contracts).
- **Execution:** Use the [task template](../templates/task.md) when starting a meaningful bounded task. Keep task status and actual validation evidence there; a planned acceptance condition is not a passing test.

Deliver an independently runnable, mobile-first nightmare survival game and integrate it into FunkSpace. The player survives three dream levels, each containing three boss encounters, while developing a retained character and buying weapon modifications between attempts.

The campaign plan owns gameplay meaning and design rationale. This document owns task IDs, ordering, dependencies, deliverables and acceptance evidence. Historical WS-0–6 implementation and Gate 2 evidence remain in the [original implementation history](wave-survivor-implementation-plan.md); they do not certify this revision.

## First release contract

Use the accepted direction and working defaults below without repeating already answered planning questions. Numbers, visual treatment and encounter patterns remain adjustable through the named prototype tasks.

| Area             | First complete release                                                                                                                                                                                                      |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| World            | A bounded larger arena per level, a centered following camera, a readable boundary and useful portrait/landscape views. No procedural world or room navigation.                                                             |
| Combat           | Automatic attack with one selected weapon: knife, gun or shotgun. Explicit reach, damage, recovery and projectile travel limits.                                                                                            |
| Ammunition       | Start with a 10-round gun and two-shell shotgun; unlimited reserve and automatic reload. Started reloads continue while holstered. Capacities are prototype values.                                                         |
| Dash             | Current/last movement direction, bounded distance, brief explicit immunity, landing vulnerability and about five-second initial recharge. No new attack begins during the burst.                                            |
| Character growth | Direct XP on defeat; one point per character level; bank and spend voluntarily. XP, points and learned skills remain through all three levels, defeat, deliberate Quit and normal replay.                                   |
| Skill choices    | Knife, Gun, Shotgun and Mobility branches; up to two nodes each, finite ranks and a finite useful point budget. Live compact panel; full view during preparation or voluntary Pause.                                        |
| Economy          | Selected enemies drop coins. Final-boss/completion awards settle directly. Coins and purchased equipment persist. No currency purchase with real money.                                                                     |
| Workshop         | Standard ammunition plus one permanent alternative per firearm: piercing gun rounds and a shotgun slug, with trade-offs. Select equipment before an attempt.                                                                |
| Campaign         | Three levels × three bosses = nine authored encounters, using three boss families. Normal waves continue without forced upgrade screens.                                                                                    |
| Results          | Fresh health/ammunition for a new attempt; retained character growth and equipment. Completed levels remain replayable. No automatic wipe after campaign completion.                                                        |
| Presentation     | One player, up to three normal enemy archetypes, three boss families, three realm treatments, minimal sprite animation, readable effects, action sounds and at least one music/atmosphere loop.                             |
| Story            | Ordinary person enters recurring nightmares, learns their rules and recovers control. Short opening, transitions, waking context and ending.                                                                                |
| Site             | Homepage preview after About → game information → dedicated play/preparation → results/workshop → information/home. Direct play links also work.                                                                            |
| Saving           | Versioned local profile with character growth, coins, equipment and milestones. No restoration of a half-finished fight. Browser storage is origin-local; separate demo and site origins do not share a save automatically. |
| Technology       | Extend the existing TypeScript/Canvas game and public API. No game framework, backend, account system or per-frame React state.                                                                                             |

Optional additions after the required behavior works are one coin-cache type, one knife configuration and, later, one temporary-buff cache. Each needs its own small task and must fit the content budget. They are not dependencies of the first complete campaign.

Playable alternate builds, new weapon families, explosive/incendiary ammunition, elemental resistance systems, NG+, unlimited growth, procedural maps, crafting, cloud saving and multiplayer remain future work. Record campaign completion so future rewards have a reliable prerequisite, but do not advertise an alternate-build unlock before that build exists.

## Starting point and migration constraints

| Verified foundation                                                                                                                                                                                                  | Required change                                                                                                                       |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Deterministic movement, spawning, projectile combat, contact immunity, charger boss, results and replay already work.                                                                                                | Extend these rules; preserve lifecycle and deterministic test coverage.                                                               |
| [Arena.ts](../../games/wave-survivor/src/domain/arena/Arena.ts) fixes the arena at 360 × 640; movement, rendering and spawning share this assumption.                                                                | Separate world, view and device coordinates before adding large-world content.                                                        |
| [GameRuntimeSession.ts](../../games/wave-survivor/src/application/GameRuntimeSession.ts) applies an upgrade and advances the encounter in the same operation.                                                        | Split skill purchase from encounter progression; spending must not clear projectiles, reset movement or start a wave.                 |
| [RunDefinition.ts](../../games/wave-survivor/src/domain/waves/RunDefinition.ts) limits wave count through the old upgrade pool and expects a final boss.                                                             | Remove both old assumptions before authoring the three-stage levels.                                                                  |
| [EnemyDefeat.ts](../../games/wave-survivor/src/domain/enemies/EnemyDefeat.ts) already has a once-only defeat transition.                                                                                             | Resolve XP there, independent of death-animation duration.                                                                            |
| [BrowserVirtualJoystickInput.ts](../../games/wave-survivor/src/infrastructure/input/BrowserVirtualJoystickInput.ts) rejects a non-primary pointer.                                                                   | Support joystick-first and action-first multi-touch without stale input.                                                              |
| [GameHost.tsx](../../frontend/features/games/GameHost.tsx) starts/resumes automatically and ignores upgrade/result flows; [GameLoader.ts](../../frontend/features/games/GameLoader.ts) duplicates a narrow contract. | Introduce deliberate Start/Resume and the complete game flow through the package-owned public contract.                               |
| [Game package](../../games/wave-survivor/package.json) builds TypeScript and packages dist.                                                                                                                          | Prove image/audio delivery in both the standalone and portfolio production builds.                                                    |
| Homepage currently has Start and AboutPreview; Games navigation is pending.                                                                                                                                          | Add the new section after About. Reuse existing page/design patterns without assuming a Web Aperture homepage section already exists. |

The original local game checkout contains unrelated combat work. Preserve it. Continue from the isolated planning checkout or an explicitly selected implementation checkout after comparing current main in R0.

## Order, dependencies and checkpoints

The main sequence is **R0 → R1 → R2 → R3 → R4 → R5 → R8**. R6 art/audio and R7 site integration overlap only at the dependency points below. Do not create finished assets or all nine encounters before the mobile core is proven.

| Epic  | Outcome                                                                 | Entry dependency                                                       | Checkpoint                                    |
| ----- | ----------------------------------------------------------------------- | ---------------------------------------------------------------------- | --------------------------------------------- |
| WS-R0 | Recorded implementation baseline, release rules and technical contracts | This plan                                                              | Ready to implement the world slice            |
| WS-R1 | Larger world and centered camera with fair spawning                     | R0                                                                     | Existing enemy/boss works across screen sizes |
| WS-R2 | Three weapons, reloading, Dash and combined controls                    | R1; input layout can be prototyped early                               | All combat actions usable together            |
| WS-R3 | Independent encounter flow, direct XP and retained live skills          | R2                                                                     | **Gate R-A: revised core play**               |
| WS-R4 | Durable character/coin saving, workshop and attempt loop                | R3; fixture levels are sufficient                                      | Earn → spend → save → retry works             |
| WS-R5 | Three levels, nine encounters and a balanced growth curve               | R4 for full play; encounter briefs can begin after R-A                 | Campaign gameplay complete                    |
| WS-R6 | Sprite animation, sound, music, story and realm presentation            | Action vocabulary from R2; first proof after R-A; final roster from R5 | **Gate R-B: complete campaign**, with R4–R5   |
| WS-R7 | Full FunkSpace discovery, play and return journey                       | R3 contracts; R4 for preparation; R6 for final media                   | Complete hosted candidate                     |
| WS-R8 | Device, accessibility, performance and release evidence                 | R5–R7                                                                  | **Gate R-C: public candidate**                |

**Gate R-A:** complete a normal-wave/boss slice on a real phone and with a keyboard. The camera, warning, range and Dash rules are understandable. Movement, three selectors, Dash and voluntary skill spending work together. A fixture confirms retained growth across two level starts. Fix interaction problems before increasing content.

**Gate R-B:** all three levels and nine encounters work with retained growth, coins, workshop, sprites, sounds, music, minimal story and replay. Check the intended growth curve and maximum permitted upgrades. This may be demonstrated in the standalone game while hosted polish continues.

**Gate R-C:** the hosted campaign and the discovery/return journey pass the release checks. The candidate is ready for publication; an authorized release task performs deployment and activates promotion.

Within the backlog, a task depends on the prior rows of its epic unless an explicit dependency permits parallel work. Tests, cleanup and relevant documentation are part of each task, not deferred wholesale to R8.

## WS-R0 Establish the implementation baseline

**Goal:** make the first code change against verified current code, with a coherent state model and a bounded release scope.

| ID   | Deliverable                                                                                                                                                                                           | Completion evidence                                                                                                                                       |
| ---- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R0.1 | Record this release contract, content budget and current choices in the implementation record. Keep direct XP, retained growth and four branches as the baseline.                                     | No conflicting current requirement still mandates XP orbs, per-level skill resets or forced upgrade pauses. Optional and future scope is separate.        |
| R0.2 | Select and inspect the implementation revision; preserve unrelated work. Reproduce game typecheck, tests, package/demo builds and relevant existing browser checks.                                   | Fresh revision, environment and actual command results recorded separately from historical counts. Failures are classified before extending the baseline. |
| R0.3 | Review ADR-005 and trace combat state, retained character and workshop ownership through start → XP → skill spend → defeat/clear → next attempt. Define only IDs/contracts needed by the first slice. | One canonical character owner, one save boundary and an explicit command/event migration plan. No portfolio dependency inside the game.                   |
| R0.4 | Record prototype settings, device coverage and first-slice limits. Specify how future figures will be measured: visible area, wave pacing, level duration, frame time and maximum live objects.       | Phone and desktop test targets are named, tuning values have an owner/task, and the first code scope is R1.1–R1.2.                                        |

**Protected:** accepted portfolio/contact behavior, original local game work, generated tokens, custom engine boundary and historical execution records.

**Exit:** a runnable baseline and reviewed technical direction. R0 verifies the accepted product direction; it does not restart brainstorming.

## WS-R1 Build the larger world and centered camera

**Goal:** movement and combat remain correct while the world extends beyond the screen.

| ID   | Deliverable                                                                                                                                                              | Completion evidence                                                                                                                  |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| R1.1 | Separate world bounds, logical view bounds and device pixels. Pass world limits into movement and define pure centered-camera/view calculations.                         | Unit checks cover transforms and edges; changing screen size cannot change world positions, movement speed or collision distances.   |
| R1.2 | Apply the camera transform to world objects. Keep controls/HUD in screen space; draw scenery beyond the legal edge and make the boundary readable.                       | Player remains centered, controls stay fixed and resize/orientation changes do not restart play. Existing DPR limits remain bounded. |
| R1.3 | Separate spawn candidates, awareness bounds and cleanup rules. Preserve offscreen threats and defined projectile travel. Adapt warnings and invalid-edge spawn handling. | Moving the camera cannot erase enemies or rewards; impossible spawns wait; minimum warning/contact time remains fair.                |
| R1.4 | Adapt the existing charger encounter and its warning/charge geometry. Choose a bounded pursuit/guidance policy for distant surviving enemies.                            | One complete encounter stays readable and cannot stall indefinitely because an enemy is outside the view.                            |
| R1.5 | Review portrait, landscape and a wide monitor. Tune visible area/aspect limits and record early frame/object measurements.                                               | Device evidence supports the camera policy before realm art or further encounters are produced.                                      |

**Reuse:** existing geometry, movement, spawn sampling, warning rules, renderer and resize lifecycle.

**Protected:** world-space damage/range semantics, fixed simulation timing and screen-space input targets.

The [R1.3 task record](../tasks/ws-r1.3-spawning-awareness-lifetime.md) records normal entry, awareness, projectile lifetime and the charger handoff.
The [R1.4 task record](../tasks/ws-r1.4-charger-and-distant-survivors.md) records the charger migration, last-enemy timing and playability fixtures.
The [R1.5 task record](../tasks/ws-r1.5-camera-and-device-validation.md) records the responsive playfield, final camera settings and device acceptance.

**Exit:** WS-R1 closed on 2026-12-01. Use the retained 1,440 × 1,440 world, 230,400 square world-unit view area and 9:16–16:9 aspect band as the WS-R2 baseline. Gate R-A follows WS-R3.

## WS-R2 Implement weapons, Dash and combined controls

**Goal:** knife, gun and shotgun offer distinct choices, and mobile players can move and act simultaneously.

| ID   | Deliverable                                                                                                                                                         | Completion evidence                                                                                                                                   |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| R2.1 | Define explicit weapon kinds, attack recovery, target reach, attack shapes and projectile travel limits. Preserve deterministic target tie-breaking.                | Visible, damageable targets are eligible only within reach; fired projectiles retain world behavior when the camera moves.                            |
| R2.2 | Add the gun magazine, unlimited reserve, auto-reload and independent reload state.                                                                                  | Last round and exact reload completion work; pausing freezes time; holstered reload continues; active cycles cannot be refilled by switching.         |
| R2.3 | Add a short-range knife sweep, facing, anticipation if needed, and recovery.                                                                                        | A swing can hit several enemies but each at most once; displayed reach agrees with collision; no fake ammunition state.                               |
| R2.4 | Add a deterministic shotgun pellet fan and magazine, starting with a two-shell prototype.                                                                           | A volley uses one shell. On empty, reload. Multiple pellets can hit a boss, and each pellet hits a target at most once.                               |
| R2.5 | Implement selected weapon and switching commands, preserving shared post-attack recovery and each firearm's state.                                                  | Switching cannot create free shots, erase paid recovery or refill magazines. Existing projectiles continue.                                           |
| R2.6 | Implement movement-direction Dash, stationary fallback, distance, recharge, explicit immunity and landing vulnerability. Define melee interruption.                 | Failed activations do not consume recharge; edge/path checks, pause, repeated input and reset/teardown work; no hit/refund exploit from cancellation. |
| R2.7 | Integrate fixed joystick, three selectors, Dash and scoped keyboard actions in the standalone demo. Add ammo, reload and recharge feedback through discrete status. | Both touch orders work; movement survives an action-button press; focus, pointer cancellation and visibility loss clear stale input.                  |

R2.2–R2.4 can proceed independently after R2.1. The standalone keyboard mapping is WASD/arrows, 1/2/3 for Knife/Gun/Shotgun, and Space for Dash with the Canvas focused. The [WS-R2 execution record](../tasks/ws-r2-controls-and-device-acceptance.md) tracks the implementation, automated evidence, and Dimi's browser and mobile playtest result.

**Protected:** deterministic simulation, contact immunity, no per-frame React state and reusable lifecycle handling.

**Exit:** WS-R2 closed on 2026-12-03. The standalone encounter is playable with all three weapons and Dash. Gate R-A follows WS-R3. Enemy projectiles are added only when an R5 enemy/boss actually needs them.

## WS-R3 Add direct XP and retained character development

**Goal:** earning and spending points works during combat without controlling wave advancement.

| ID   | Deliverable                                                                                                                                                            | Completion evidence                                                                                                                                                     |
| ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R3.1 | Separate encounter completion/advancement from skill purchase. Replace old upgrade-pool wave-count limits with minimal level/stage/encounter definitions and fixtures. | Stages advance with zero points spent; skill purchase cannot start a wave, clear projectiles or reset movement/attack timing.                                           |
| R3.2 | Introduce one canonical character containing total XP, points and skill ranks, initially with an in-memory persistence adapter. Keep health/ammo/entities separate.    | A new attempt/fixture level resets combat while retaining character growth; UI and runtime cannot independently spend the same point.                                   |
| R3.3 | Award explicit XP at the existing defeat transition. Handle several thresholds in one award, one point per level and a finite level ceiling.                           | Duplicate callbacks do not grant XP twice; animation, overkill, regeneration and actual remaining HP cannot inflate rewards.                                            |
| R3.4 | Define four small branches, up to eight total nodes, simple prerequisites, rank caps and clear next-rank effects. Align threshold and point budgets.                   | Invalid references/cycles/ranks are rejected; earned points remain spendable up to the ceiling; weapon switching does not lose progress.                                |
| R3.5 | Implement atomic point spending and effective stats from current skills plus fixed starting equipment. Support playing, voluntary Pause and waking preparation.        | Paused spending advances no time; terminal/hidden runtimes reject purchases; current attack/reload cycles are not restarted or instantly completed.                     |
| R3.6 | Build quiet XP/point feedback, stable branch selectors and compact live choices. Show the full small tree in preparation/Pause.                                        | No forced popup, pause, selection deadline or focus theft. Opening/changing branches cannot click through to a purchase. Movement/action controls keep their positions. |
| R3.7 | Test retained growth through fixture level changes, defeat, Quit and final-boss settlement. Review the whole slice on phone/keyboard.                                  | Final-boss XP and new points exist before results; character state survives fresh combat starts; Gate R-A evidence is recorded.                                         |

Initial node candidates are knife recovery/damage, gun fire rate/reload technique, shotgun reload technique/volley recovery, and movement speed/Dash recharge. Exact bonuses and prerequisites are tuning work in R3.4.

**Protected:** no XP pickup subsystem, one character state owner, no generic ability framework, no automatic skill spending and no skill requirement to start the next wave.

## WS-R4 Save progress and build the workshop

**Goal:** earned character growth and equipment survive between attempts and page visits, with understandable failure behavior.

| ID   | Deliverable                                                                                                                                                                                                           | Completion evidence                                                                                                                                                                                                           |
| ---- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R4.1 | Define the versioned profile and validation: character identity/XP/points/ranks, coins, equipment ownership/selection, unlocked levels, milestones and preferences. Derive character level from versioned thresholds. | A serialization/validation round-trip with the in-memory adapter preserves those values. Malformed/newer profiles are not silently replaced. Live combat state is excluded; actual page-reload recovery follows in R4.2/R4.5. |
| R4.2 | Add browser persistence behind the existing R3 port. Save latest snapshots through one owner; track saved revision, retry without replaying rewards and handle a competing session.                                   | Older saves cannot overwrite newer progress or clear its unsaved indicator; failure leaves current play usable and visibly unsaved; retries duplicate nothing.                                                                |
| R4.3 | Add selected coin drops, bounded live counts, attraction, collection and cleanup. Define explicit enemy reward values.                                                                                                | Coins collect once in world space, including during Dash; panning does not erase them; uncollected coins never block advancement.                                                                                             |
| R4.4 | Add permanent firearm alternatives and shop rules: standard/piercing gun rounds and standard/slug shotgun. Buy once; select before starting.                                                                          | Purchase saves deduction and ownership together or remains unapplied. Piercing has finite hits with per-target tracking. A slug uses one shell per shot and the same magazine capacity as standard shotgun ammunition.        |
| R4.5 | Complete standalone preparation, character panel, workshop, results, retry and deliberate Quit. Keep in-memory unsaved growth authoritative.                                                                          | Earn → lose/Quit/win → spend points/buy → retry → reload page produces the intended retained state and fresh combat state.                                                                                                    |
| R4.6 | Settle first-clear rewards, next-level unlocks and campaign completion. Keep replay and final-boss XP useful.                                                                                                         | First-clear bonuses occur once; legitimate replay earns ordinary rewards; final XP/points/direct coins/unlocks settle before callbacks and results.                                                                           |

R4 uses fixture levels before all nine encounters exist. Equipment changes are frozen during an attempt; learned skills may change through validated commands. A workshop purchase candidate includes the latest character state, including pending changes, and succeeds only after the complete candidate saves.

**Protected:** one profile/save coordinator, no permanent per-enemy event ledger, no accounts, no live-fight restoration and no claim that unsaved changes survive browser closure.

**Exit:** persistent progress works independently of FunkSpace. Optional coin caches and knife configurations may follow only after this loop passes.

## WS-R5 Author the three-level campaign

**Goal:** deliver nine designed encounters that develop the same combat vocabulary and support the full progression curve.

| ID   | Deliverable                                                                                                                                                              | Completion evidence                                                                                                                                          |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| R5.1 | Author the campaign matrix: three ordered levels, three stages/bosses per level, normal-wave schedules, caps, boss family/variant, intended player decision and rewards. | Validation rejects missing IDs, invalid references, illegal order and non-finite schedules. Exactly nine boss encounters are represented.                    |
| R5.2 | Define the smallest useful enemy roster and add missing behaviors. Retain the existing normal enemy; add at most two complementary archetypes.                           | Each addition tests a stated combat choice. Enemy projectile ownership/hit rules exist if required; warnings stay avoidable in every supported view.         |
| R5.3 | Complete level 1 using charger family A plus two new boss families selected for distinct combat demands.                                                                 | Three stages form a complete phone/keyboard attempt. Bosses 1/2 continue play; boss 3 resolves the level. No unreachable survivor blocks progress.           |
| R5.4 | Build levels 2 and 3 from developed boss variants, supporting threats and different pacing.                                                                              | All nine encounters have a stated difference; challenge changes involve behavior/positioning, not only more HP. Summon rewards/counts remain bounded.        |
| R5.5 | Tune skills, XP, coin income, shop prices, enemy pressure, recovery and level length together.                                                                           | Standard can complete without mandatory grinding; intended-growth and maximum profiles are viable; no weapon/branch/configuration dominates every situation. |
| R5.6 | Verify full campaign completion, replay, rewards and simultaneous-death precedence. Record a complete real-device playthrough.                                           | Legal unlock order, retained growth and completion milestone work. No absent alternate build or NG+ mode is advertised as an earned reward.                  |

R5.1 design can start after R-A while saving is implemented. R5.3 depends on the required R5.2 behaviors; R5.4 follows a playable level 1. Full acceptance requires R4 settlement.

| Level | Encounter intention                                                | Narrative role                         |
| ----- | ------------------------------------------------------------------ | -------------------------------------- |
| 1     | Introduce families A/B/C with readable separate demands            | Survive and discover rules             |
| 2     | Add one meaningful variation or supporting pressure to each family | Return deliberately and apply learning |
| 3     | Combine established demands and resolve the strongest variants     | Recover control and return             |

The matrix commits to roles and reuse, not finished monster names/designs. Boss B/C patterns are chosen after weapons and Dash reveal which decisions the game still lacks.

**Protected:** finite schedules, bounded active counts, explicit base rewards, nine encounters, useful but capped growth and replay without automatic reset.

## WS-R6 Create graphics, animation, sound and story

**Goal:** make the game expressive and readable with a small reusable asset set.

| ID   | Deliverable                                                                                                                                        | Dependencies and completion evidence                                                                                                                                   |
| ---- | -------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R6.1 | Produce the visual/audio brief: style, anchors, logical sprite sizes, directions, required actions, realm treatments, contrast and source records. | R0 budget and R2 action vocabulary. One player/enemy sample establishes the production approach before multiplying sheets.                                             |
| R6.2 | Prove package-owned image/audio URLs, build/export delivery, cancellation, fallback and disposal with one sprite and sound.                        | R6.1. Files load in the production-built Vite demo and production-built minimal Next host harness; failures do not prevent play; leaving during loading leaks nothing. |
| R6.3 | Add sprite clips sampled from semantic action state and simulation time. Keep hit windows and damage in rules.                                     | R6.2. Player/enemy animate, Pause freezes clips and skipped render frames never skip hits. Geometry fallback remains readable.                                         |
| R6.4 | Add game-owned audio using discrete events, overlap limits, deliberate activation, effects volume, mute and pause/visibility/teardown behavior.    | R2/R3 events and R6.2. No autoplay, repeated render-triggered cues or accumulating audio voices; silent play remains complete.                                         |
| R6.5 | Deliver the remaining player, normal enemy and three boss-family assets, weapon effects, coins and three realm treatments.                         | R5 roster/patterns and R6.3. Every required state has intentional feedback; all nine encounters remain readable; art does not change hitboxes.                         |
| R6.6 | Integrate Dimi's supplied music, starting with one atmosphere loop; add separate music volume and bounded transitions.                             | Supplied usable files and R6.4. Retry/resume cannot duplicate tracks; loops and transitions are checked; source records accompany bundled files.                       |
| R6.7 | Write and integrate the opening, realm transitions, waking context and ending.                                                                     | R5 sequence. Nightmare → learning → control is understandable; returning players can skip previously seen text. No dialogue/quest engine.                              |
| R6.8 | Complete high-contrast/reduced-effects readability and capture actual gameplay images for the site.                                                | R6.3–R6.7 with R5. Warnings survive reduced shake/flashes/particles, effects do not obscure threats and images match delivered gameplay.                               |

R6.1 may begin while R3 is being tested. The asset-loading proof follows Gate R-A and can overlap R4; its small Next harness does not require the finished R7 routes. Final roster production follows R5 behavior decisions.

Once weapon graphics are integrated, review the [current control layout](../tasks/ws-r2-controls-and-device-acceptance.md#compact-right-edge-stack) with the actual art in the standalone phone playtest.

### Asset inventory

| Asset group         | Required initial scope                                                                                                              | Expansion boundary                                                  |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| Player              | One body sheet shared across knife/gun/shotgun, with separate weapon feedback                                                       | Start with few directions; expand after readability review          |
| Normal enemies      | Up to three archetype sheets                                                                                                        | Reuse movement/damage/death conventions                             |
| Bosses              | Three family sheets supporting nine encounter variants                                                                              | Add anticipation/attack clips only for real timed actions           |
| Animation           | Minimal idle/movement plus damage/death feedback                                                                                    | A damage flash may replace a separate hurt clip; no per-sprite loop |
| Realms              | Three ground/backdrop treatments and a small landmark set                                                                           | Decoration does not imply solid obstacles or pathfinding            |
| Effects and HUD     | Knife/gun/shotgun feedback, projectiles, coins, warning shapes and necessary action/skill symbols                                   | Reuse semantic design roles; do not invent a parallel icon system   |
| Sound               | Roughly a dozen reusable cues covering weapons, enemy/player damage, Dash, coins, level-up, reload/ready, boss warning and outcomes | Share cues before adding variations for every monster               |
| Music               | One supplied looping atmosphere track                                                                                               | Level-specific tracks are an optional asset expansion               |
| Story and portfolio | Short opening/transitions/ending, concise controls/objective, real gameplay preview                                                 | No cinematic pipeline or branching narrative                        |

Store clip rectangles/durations, logical anchors, URL ownership, filenames and source/license notes with the assets. Music is supplied as files; runtime AI generation or streaming is not required.

**Protected:** deterministic damage, one simulation timeline, sprite-independent hitboxes, visual equivalents for sound cues and complete teardown.

## WS-R7 Integrate the game into FunkSpace

**Goal:** visitors can discover, understand, play and leave the game through a complete portfolio experience.

| ID   | Deliverable                                                                                                                                                                 | Dependencies and completion evidence                                                                                                                                  |
| ---- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R7.1 | Add information and play-route structure with existing portfolio layouts, metadata and loading/error states.                                                                | R3 public boundary. Proposed paths are /games/wave-survivor and /play/wave-survivor. Direct links work; information pages start no runtime.                           |
| R7.2 | Replace automatic host Start/resume with preparation, deliberate Start and explicit Resume after interruption. Consolidate loader/controller types at the package boundary. | R3; R4 for full preparation. React receives discrete status; visibility return cannot silently resume combat.                                                         |
| R7.3 | Present level/equipment selection, saved character, full skill panel, coins and workshop purchases.                                                                         | R4. All actions use package rules; save failures are visible; no frontend-only progression manager.                                                                   |
| R7.4 | Complete health, XP/level/points, stage/boss, selected weapon, magazine/reload, Dash recharge and coin HUD.                                                                 | R2–R4. Portrait/landscape safe areas, stable touch controls and keyboard focus work; displayed values agree with authoritative state.                                 |
| R7.5 | Adapt the compact live skill panel and full paused/preparation view.                                                                                                        | R3 and R7.4. No focus trap during live play, forced pause or click-through; movement remains usable and paused purchases advance no time.                             |
| R7.6 | Complete Pause, results, retry, Quit, Leave game, Browser Back and failure/retry paths.                                                                                     | R4 and R7.2–R7.5. Correct settlement precedes results; known return destinations and meaningful focus are restored; loading/input/audio/subscriptions clean up.       |
| R7.7 | Add the homepage preview after About, Games navigation, information/Play actions and return anchor.                                                                         | R7 routes and R6 preview assets. Home mounts no hidden game/audio; navigation from direct play links also works; promotion remains inactive until release acceptance. |
| R7.8 | Verify standalone and hosted parity plus reusable UI state stories/tests.                                                                                                   | R7.1–R7.7. Loading, failure, ready, playing, paused, unsaved, defeated and won states have complete usable actions in supported themes.                               |

Static page copy/layout can be drafted earlier. Do not expose unfinished public Play links or copy the standalone presentation wholesale into React; share gameplay rules/public contracts and adapt presentation to each host.

**Protected:** portfolio ThemeService and motion ownership, existing contact behavior, lazy loading, normal browser navigation and independent game packaging.

## WS-R8 Validate and prepare the public release

**Goal:** deliver a reviewable release candidate with evidence for the entire experience.

| ID   | Deliverable                                                                                                                                | Completion evidence                                                                                                                                  |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| R8.1 | Run complete campaign/progression scenarios for starter, intended-growth and maximum profiles, including replay and interrupted saves.     | All nine encounters, legal unlocks, retained growth, atomic purchases and terminal rewards pass; no duplicate rewards.                               |
| R8.2 | Complete real-phone and keyboard sessions, portrait/landscape changes, both pointer orders, interruptions and extended play.               | Controls remain usable under pressure; no stale movement/actions; skill choices and HUD do not conceal essential threats.                            |
| R8.3 | Verify labels, focus, announcements, contrast, non-color cues, reduced effects, audio controls and voluntary Pause.                        | Menus/actions work with keyboard; announcements avoid combat spam; visual-action-game accessibility limits are described accurately.                 |
| R8.4 | Measure worst-encounter frame times, object/effect counts, memory, asset bytes, loading and route isolation. Repeatedly start/retry/leave. | Budgets set from earlier measurements pass; no growing loops/listeners/audio; the homepage does not load the full game bundle.                       |
| R8.5 | Update game README, actual public/API/architecture contracts, asset records, public copy, limitations and migration/rollback instructions. | Documentation describes delivered behavior; disabling game promotion preserves the portfolio and newer saves.                                        |
| R8.6 | Assemble production-build/test/device evidence and the release handoff.                                                                    | Dimi can review the complete hosted candidate; deployment and public promotion changes are performed only in the separately authorized release task. |

**Protected:** existing checks and coverage thresholds, standalone compatibility, user saves and portfolio performance.

**Exit:** Gate R-C. The plan is complete only when all required rows have recorded evidence; optional extras do not compensate for a missing required flow.

## Validation and shared completion rules

Each task must identify its exact affected paths before editing, use the existing public boundaries, validate its behavior and review its complete diff. The [campaign plan verification matrix](wave-survivor-nightmare-campaign.md#verification-plan) supplies edge cases; the checks below are selected according to the actual change.

| Change                                 | Required evidence                                                                                   |
| -------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Pure world/combat/progression rules    | Deterministic unit tests, package typecheck and affected existing tests                             |
| Commands, profile, events or lifecycle | Application/adapter tests, duplicate/reentrant callback checks, failure recovery and cleanup        |
| Input, live skills and host UI         | Component/interaction checks, both touch orders, focus/keyboard and real-phone review               |
| Assets or package exports              | Game package/demo builds and production frontend build using the same packaged assets               |
| Routes or full integration             | Focused Playwright journeys, supported themes, standalone regression and relevant production checks |
| Performance                            | Measured low-power-phone/worst-encounter data and repeated lifecycle observations                   |
| Documentation only                     | Content, relative links, formatting and diff review; no application rebuild                         |

Commands verified in the current repository include:

    pnpm -F @funkspace/wave-survivor typecheck
    pnpm -F @funkspace/wave-survivor test
    pnpm -F @funkspace/wave-survivor build
    pnpm -F @funkspace/wave-survivor demo:build
    WS_R0_EVIDENCE_DIR="$(mktemp -d /tmp/funkspace-ws-r0.XXXXXX)"
    FS_CI_SUITE=demo FS_CI_PHASE_OUTPUT="$WS_R0_EVIDENCE_DIR" PLAYWRIGHT_BROWSERS_PATH=0 pnpm exec playwright test --config playwright.ci.config.ts
    pnpm -F frontend exec tsc --noEmit
    pnpm lint
    pnpm test
    pnpm build
    pnpm storybook:build
    pnpm e2e:production

Select existing Lighthouse suites when homepage/route performance changes; record the actual suite and result. Use repository Node/pnpm versions and isolated-validation guidance. Do not claim historical 920-test/18-browser-check results as fresh evidence.

## Tuning decisions and supplied inputs

| Decision/input                                  | Working approach                                                                                                          | Resolve in             |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | ---------------------- |
| World size and portrait/landscape view area     | Bounded world, centered camera, roughly comparable visible area and capped extreme aspect ratios                          | R1.1/R1.5              |
| Attack/reload/Dash figures                      | Prototype gun 10, shotgun 2, Dash about five seconds; all rates/distances are explicit data                               | R2, then R5.5          |
| XP thresholds, node ranks and cap               | Up to eight nodes, one point per level and no unusable overflow points                                                    | R3.3/R3.4, then R5.5   |
| Simultaneous player/boss death                  | Working rule: defeat wins the attempt outcome; defeated-enemy XP remains earned; victory-only clear rewards require a win | R3.7, verified in R5.6 |
| Boss B/C and normal-enemy roles                 | Pick behaviors that test missing combat decisions; preserve the bounded roster                                            | R5.1/R5.2              |
| Wave counts, lulls, recovery and run length     | Finite schedules; no spending gate; explicit recovery rewards                                                             | R5.1/R5.5              |
| Sprite style, facing count and horror intensity | Dimi reviews the first small player/enemy sample before full production                                                   | R6.1                   |
| Sound palette and music files                   | Bounded reusable cues; Dimi supplies AI-generated music when the brief is ready                                           | R6.1/R6.6              |
| Final title, realm names and story wording      | Short original dream narrative with separation/initiation/return as broad inspiration                                     | R6.7                   |
| Future builds/NG+                               | Separate skill mapping, reset, scaling and reward decisions after campaign feedback                                       | Future feature plan    |

No missing art or music input blocks the early world/combat slice. Use temporary geometric art and local placeholder cues only where needed to validate behavior; final release requires the agreed presentation assets.

## Delivery risks and scope control

| Risk                                            | Control                                                                                                                                         |
| ----------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Nine encounters consume the available time      | Prove one stage, then one level; reuse three boss families. Trim optional catalogue/cache/asset variants before changing the required campaign. |
| Live controls overwhelm the right thumb         | Prototype combined controls early; bank points; preserve fixed targets and offer voluntary Pause.                                               |
| Permanent growth trivializes later levels       | Tune the full cumulative curve, cap ranks and avoid duplicating every skill bonus in the workshop.                                              |
| Direct XP removes a reason to move              | Use enemy patterns and optional coin collection to create movement decisions; evaluate actual play before adding more pickups.                  |
| Save failures lose or duplicate progress        | One canonical profile, ordered snapshots, explicit unsaved state and atomic workshop purchase confirmation.                                     |
| Art/audio fail only in the portfolio build      | Prove one real sprite/sound in both production builds before full asset production.                                                             |
| First-game scope expands into an engine project | Small definitions and explicit behavior modules; new abstractions need a present consumer.                                                      |
| Long sessions are interrupted on mobile         | Save earned growth independently; measure level duration before considering live-fight restoration.                                             |

There is no reliable calendar estimate until Gate R-A reveals control, camera and progression costs. At that checkpoint, estimate remaining work from actual completed tasks and the fixed asset/encounter inventory. If scope must change, revise this plan explicitly; do not silently reduce nine encounters or omit required saving/accessibility.

## First implementation handoff

Follow **R0.1–R0.4** in order and record each task in the [WS-R0 execution record](../tasks/ws-r0-baseline-and-contracts.md). Read AGENTS, both current plans, ADR-004/005, affected source and package scripts. R0.2 selects the implementation revision, preserves unrelated work and reproduces baseline checks. R0.3 reviews the state and public contracts.

The [R1.1–R1.2 task brief](../tasks/ws-r1.1-r1.2-world-camera.md) defines the first code slice and its checks for stable world movement, centered readable boundaries, fixed controls and resize continuity. The [WS-R0 completion gate](../tasks/ws-r0-baseline-and-contracts.md#ws-r0-completion-gate) records planning readiness and device evidence gaps. Implementation requires a separate instruction.

For each completed task, report files changed, main decisions, validation performed and remaining risks or follow-up work. Update the task record and link it from this plan when evidence exists. No task, gate, implementation change or deployment is completed merely by being described here.
