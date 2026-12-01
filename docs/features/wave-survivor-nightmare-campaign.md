# Wave Survivor Nightmare Campaign Plan

## Status and use

- **Status:** Concept accepted as the planning baseline on 2026-11-04. The detailed delivery outline is ready; implementation of the revised game has not started.
- **Owner:** Dimi, product and acceptance; Codex, architecture and implementation coordination; UI and asset tasks can be delegated within the agreed boundaries.
- **Updated:** 2026-11-04.
- **Baseline:** repository main `3ccc77f54bc61a776dba85195f3b7a40cd286530`.
- **Delivery:** staged playable increments; no calendar or numerical run-duration commitment yet.
- **Execution outline:** [Detailed Delivery Plan](wave-survivor-delivery-plan.md), with ordered WS-R0–R8 tasks, dependencies, asset inventory and completion criteria. This document owns product rules; the delivery plan owns task IDs and execution order.
- **Architecture:** [ADR-004](../decisions/ADR-004-game-development-architecture.md) governs the engine. [ADR-005](../decisions/ADR-005-wave-survivor-campaign-foundations.md) records the technically reviewed direction for the planned world, campaign and profile extension.

Wave Survivor becomes a mobile-first action survival game about an ordinary person learning to control recurring nightmares. The player explores a larger dream arena, switches between knife, gun and shotgun, dashes through danger, earns experience and chooses skills during play. Character growth carries across all three levels. Coins fund permanent weapon improvements and equipment choices in the waking workshop. The first campaign contains **three levels with three boss encounters each: nine boss encounters in total**.

This is the continuation plan for new game work. It replaces the unfinished WS-7–10 delivery sequence and the old product restrictions that conflict with the confirmed revision. The [original concept](wave-survivor.md) and [implementation history](wave-survivor-implementation-plan.md) retain the accepted four-wave, one-boss baseline and WS-0–6 evidence. Historical Gate 2 acceptance does not certify the revised game. Unchanged architecture, accessibility, lifecycle and standalone requirements still apply.

## Agreed direction and working defaults

### Confirmed product requirements

- One larger playable world per level, a character followed near the center of the view, mobile-first controls and a useful wide-screen presentation.
- Standard starting loadout: knife, gun and shotgun, with explicit damage, attack cadence, range and weapon-specific behavior. Retain automatic attacks with one selected weapon. Firearms have magazines and reload timing; Dimi's starting examples are a 10-round gun and a two-volley double-barrel shotgun, subject to tuning.
- Dash with a defined distance and recharge time.
- Direct enemy-earned XP, character levels and banked points that the player chooses when to spend in a character-development panel. XP, points and learned skills carry across all three campaign levels. Level-ups do not force pauses or open selection screens. Direct XP is the accepted planning default; collectible XP is not required.
- Coin drops and permanent weapon improvements in the workshop between attempts, potentially including ammunition variants. Keep the weapons recognizable and the dream fiction grounded. Map discoveries, coin caches and temporary buffs are possibilities to evaluate, not mandatory subsystems.
- Three levels, each with three bosses. Dimi explicitly chose nine encounters; boss designs may be reused and developed.
- Standard build first; further builds and harder repeat campaigns are a future direction.
- Minimal character/monster sprite animation, action sounds and music. Dimi intends to supply AI-generated music when the audio task is reached.
- Nightmare/dream fiction, with the protagonist progressing from involuntary survival toward control. The monomyth is structural inspiration.
- FunkSpace discovery section after About, a game information page analogous to Web Aperture, and a dedicated play experience with a clear return journey.

### Working defaults and validation points

Dimi accepted the revised concept as the basis for the detailed project plan on 2026-11-04. Use these defaults as the working baseline and validate them at the listed milestones. Exact tuning and art remain adjustable; a material change should update the plan rather than silently change the game. Technical review in R0 verifies the architecture and public contracts without reopening the accepted product direction.

| ID  | Working default                                                                                                                                                                                   | Validate in                          |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ |
| D1  | A run is one attempt at one level. Retain XP, points and skills across levels, defeat and Quit; do not silently reset a completed campaign. New-campaign/NG+ reset rules remain future decisions. | WS-R3 and WS-R4                      |
| D2  | A bounded world with a camera centered on the player, including near world edges. Render an outside-world backdrop; constrain the player, not the camera.                                         | WS-R1                                |
| D3  | Unlimited reserve ammo, automatic reload on empty, and started reloads continuing while holstered. Use the requested magazine examples for the prototype.                                         | WS-R2                                |
| D4  | Dash follows current or last movement direction, has brief explicit immunity, blocks new attacks during the burst and initially recharges in about five seconds.                                  | WS-R2                                |
| D5  | Collect coins once and save awards as discrete profile transactions. Retain earned coins after defeat or deliberate Quit. Share permanent weapon improvements across builds.                      | WS-R4                                |
| D6  | Save character XP, points and skills, workshop ownership and completed-level progress; do not restore an interrupted live fight or resume at an intermediate boss in the first release.           | WS-R4                                |
| D7  | First public campaign ships Standard only. Record campaign completion for later unlocks; advertise an alternate-build reward only if a playable alternate is explicitly added to release scope.   | WS-R0 and release content lock       |
| D8  | Three boss families, up to three normal enemy archetypes, three visual realm treatments; at most one coin-cache type. Buff caches follow after the core economy works.                            | WS-R5                                |
| D9  | Atmospheric nightmare horror with readable silhouettes and restrained effects. Final title, precise cause, imagery and intensity remain art decisions.                                            | WS-R6 asset brief                    |
| D10 | Award XP directly on enemy defeat. Keep selected coin drops and at most one cache type for optional collection/exploration.                                                                       | WS-R3                                |
| D11 | Four small skill branches: Knife, Gun, Shotgun and Mobility. Start with up to two nodes per branch and small rank caps; use coin-funded ammunition/blade configurations for equipment choices.    | WS-R3 for skills; WS-R4 for workshop |

Exact dimensions, wave counts, rewards, prices, rates, caps and durations are tuning data. The old 5–7-minute target is not reinstated. Measure a phone playthrough of one complete revised level before setting a duration target for nine encounters.

## Player experience and campaign structure

| Term            | Meaning                                                                                                |
| --------------- | ------------------------------------------------------------------------------------------------------ |
| Campaign        | The ordered sequence of three dream levels                                                             |
| Level           | One dream realm containing three stages and three boss encounters                                      |
| Stage           | One or more finite normal waves followed by one boss                                                   |
| Wave            | A finite scheduled group of enemy spawns with an active-enemy cap                                      |
| Run or attempt  | Playing a selected unlocked level until defeat, deliberate exit or that level's third boss is defeated |
| Character level | XP progression retained across the campaign; distinct from the selected dream level                    |
| Build           | A starting loadout and a small set of strengths/trade-offs; Standard is the first implemented build    |

The campaign progression is:

1. Prepare while awake; choose an unlocked dream level and available build.
2. Deliberately start the dream with fresh health/ammunition, the saved character growth and a snapshot of selected equipment/build improvements.
3. Survive the first stage, collect rewards, choose skills when convenient and defeat boss 1.
4. Continue through stages 2 and 3, keeping earned XP, points and skills, ending with boss 3.
5. Wake to a result, character panel and workshop. Completing the level unlocks the next one without resetting character growth; defeat permits another attempt at already unlocked levels.
6. Defeat level 3's third boss to complete the campaign. Completed levels remain replayable; D1 retains the character rather than silently starting a new one.

A brief lull after a stage/boss may let the player collect drops and spend points while movement remains available. Progression never waits for every skill point to be spent. Stage recovery, such as a small heal, must be an explicit reward rather than an accidental full reset.

Nine encounters do not require nine unrelated bosses. The proposed content matrix reuses three families:

| Dream level | Encounter development                                                  | Narrative function                                   |
| ----------- | ---------------------------------------------------------------------- | ---------------------------------------------------- |
| 1           | Introduce family A, B and C with clear, individually readable patterns | Survive the unfamiliar and discover repeatable rules |
| 2           | Develop each family with one meaningful variation or supporting threat | Return deliberately and test what was learned        |
| 3           | Combine established demands and resolve the final confrontation        | Demonstrate control and complete the return          |

Reuse the existing charger as family A. Select B and C only after the new weapons and dash reveal which decisions need testing. Do not replace encounter design with health multiplication alone. Use finite schedules and bounded enemy counts; the initial campaign does not need endless spawning, a procedural world or pathfinding through rooms.

## Narrative foundation

An ordinary person falls asleep and enters a nightmare that behaves like a hostile, recurring world. At first, waking is escape. Across repeated attempts, the person learns to recognize its patterns and shape the tools available inside it. By the last dream, returning becomes a deliberate act, and victory means recovering agency over the dream.

The proposed waking workshop can be a notebook or quiet preparation space. XP skills represent remembered techniques; workshop purchases represent greater control over the tools manifested in dreams. Knife, gun and shotgun remain recognizable dream tools; the story need not require buying physical weapons while awake. Keep the currency label “coins” until its fictional form is decided.

Use separation, initiation and return as broad movements. Separation begins with the first involuntary dream; initiation spans the campaign; the decisive return follows its conclusion. Intermediate awakenings support preparation. The [Joseph Campbell Foundation's explanation](https://www.jcf.org/learn/joseph-campbell-heros-journey) distinguishes those movements from a rigid checklist of every possible episode. This is inspiration for an original story, not an adaptation of the book's text.

Possible realm treatments are familiar surroundings made strange, fragmented memories, and a lucid threshold that responds to mastery. These are visual directions, not promises of houses, mazes, traversal puzzles or new collision systems. The initial narrative budget is a short opening, brief realm transitions and a compact ending. Avoid adding a dialogue/quest engine before an actual scene needs one.

## World, camera and spawning rules

- Keep world coordinates, logical view coordinates and browser/device pixels separate. World dimensions and weapon/dash distances are game data; resizing changes presentation, not the map, health or run state.
- D2 uses centered following without camera lag initially. Near world edges, draw harmless scenery beyond the legal movement boundary. Make that boundary understandable; do not hide an invisible wall in unreadable darkness.
- Prototype a roughly equal visible world area across portrait and landscape, with a bounded aspect ratio on ultra-wide screens. This reduces, but does not eliminate, directional visibility differences. Decide the final view policy through phone/desktop playtesting; do not claim identical competitive conditions.
- Camera translation alone must not change collision, damage, speed or rewards. Where target eligibility or spawn warnings depend on awareness/view bounds, pass explicit pure logical bounds into the rules rather than reading Canvas dimensions inside Domain.
- Touch controls and semantic HUD remain fixed in screen space. A camera transform must never move the joystick or shift its hit area.
- Separate world limits, the current view, spawn candidates and cleanup bounds. Offscreen enemies, bullets and pickups do not disappear merely because the camera moves.
- Preserve speed-aware warning time, minimum contact time, deterministic sampling and active caps. Near a world edge, delay an invalid spawn rather than silently placing it unfairly close.
- Auto-targeting initially selects a damageable, visible target within weapon reach. Already-fired projectiles keep their defined world-space behavior; camera movement does not cancel their hits. Test the awareness rule explicitly at viewport edges.
- Boss entry and attack warnings must be readable from the current position. Do not start an unavoidable charge outside the player's view or silently teleport the player into danger.
- Prevent a distant surviving enemy from indefinitely blocking the next encounter. Use bounded pursuit/encounter rules and visible guidance; choose any recall or timeout rule deliberately before content expansion.
- Start with an open bounded arena and decorative landmarks. Solid obstacles, tile maps and navigation meshes are separate scope.

## Combat and input rules

### Weapons

| Weapon  | Initial role                                    | Required rule                                                                               |
| ------- | ----------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Knife   | Short-range crowd control with positioning risk | A broad automatic sweep toward an eligible target; each enemy can be hit once per swing     |
| Gun     | Longer-range directed pressure                  | One straight projectile per shot, explicit travel range and magazine/reload state           |
| Shotgun | Close-to-medium burst and wider coverage        | A small deterministic pellet fan; one volley consumes one shell, regardless of pellet count |

Each definition contains damage, attack recovery, targeting/reach rules and only fields used by its behavior. Firearms additionally define capacity, reload duration, projectile speed and travel limit; shotgun defines pellet count and spread. Melee should not be forced into a fake projectile or ammunition model.

Specify whether reach is measured to the target center or nearest collision edge. Use one documented convention per attack shape. Collision radii, swing arcs and projectile travel limits remain simulation data even after artwork changes.

One weapon is active and attacks automatically. Switching changes the next attack but preserves shared recovery from the last attack. Switching cannot grant an immediate extra shot, reset a reload or refill ammunition. Existing projectiles continue. Under D3, an empty firearm reloads automatically and a started reload continues while holstered; partially used magazines do not refill just because the weapon was put away.

Treat attack rate, reload speed, magazine capacity and pellet damage separately. Multiple pellets may intentionally hit one boss, but a pellet cannot damage it repeatedly. Keep the initial 10-round gun and 2-shell shotgun capacities stable while tuning. Long-range safety, crowd coverage, recovery and close-range risk must all influence weapon choice.

### Dash

Use current movement direction, falling back to the last nonzero movement direction. Define a visible initial facing for a stationary first dash. Lock direction during the burst, bound distance at world limits and start recharge only when an activation succeeds.

D4 proposes a short approximately 0.15–0.2-second burst with explicit damage immunity, vulnerability on landing and about five seconds of recharge. These are tuning candidates. Dash is not a teleport; path checks still protect world constraints. If damage-vulnerable dash is chosen instead, use swept contact checks rather than accidentally skipping enemies at high speed. Do not reuse post-hit immunity as an implicit dash duration.

Dash prevents starting new attacks during the burst. Specify cancellation/recovery of an unfinished melee wind-up in WS-R2; no cancellation may refund an already-applied hit or create a free attack. Pause freezes dash and recharge. Restart/destroy clears pending actions and transient state.

### Controls and live upgrades

Retain a fixed movement joystick on the left. Prototype three distinct weapon selectors and one prominent Dash control on the right, with safe-area spacing and usable touch targets. Keyboard equivalents are proposed as WASD/arrows, 1/2/3 and Space while game controls have appropriate focus.

Track movement and action pointers independently. Both “joystick first” and “action first” must work. Native control focus must not unexpectedly stop held movement or trap browser navigation. Pointer cancellation, visibility loss and teardown clear stale input.

Level-up adds a point and updates a quiet badge; it never opens UI or steals focus. A voluntary nonmodal skills panel provides four stable branch selectors and a compact view of that branch's next available nodes, costs, prerequisites, next effects and capped states. It leaves movement and combat controls usable, has no selection timer and permits closing without spending. Require a fresh deliberate purchase action after opening or changing branches; decide direct purchase versus a compact confirm action through the phone prototype. Never replace Dash/weapon controls with upgrade buttons or reorder choices under a finger. Show the complete small tree during preparation or voluntary Pause, where there is room to read it.

The same choices are available during voluntary Pause for reading comfort. An allowed paused skill purchase uses a validated atomic command transaction without advancing game time or restarting the frame loop. Dash and attack requests are rejected/cleared while paused; hidden or terminal combat runtimes accept no skill purchases. After result settlement, the waking character panel may spend saved points for the next attempt through the same character rules. The default live panel does not pause or slow game time. A player cannot use one thumb to choose and dash simultaneously; banking points and natural lulls are intentional parts of this interaction. Returning from a hidden page requires deliberate Resume and fresh input.

## XP, rewards and campaign character growth

D10 uses direct XP: enemy defeat grants its XP once, independently of death-animation duration or player proximity. This removes a collection obligation and reduces visible objects while the player already manages movement, weapons and Dash. It is a readability/scope choice, not a measured claim that XP pickups would exceed the engine's performance budget. The trade-off is losing the risk/reward of returning to a dangerous location to gather XP; enemy patterns and optional coin/cache collection must provide enough movement decisions. Show a small XP bar and a quiet level-up badge rather than floating reward text for every kill. Selected coin drops and caches can still make movement/exploration rewarding.

An XP award can cross multiple thresholds in one update; award all earned points exactly once. Closing the panel, changing weapons or entering the next level does not discard XP, points or skills. Use global character XP rather than separate weapon XP so switching weapons is not penalized. Skills represent learned proficiency; the workshop changes equipment.

The first skill budget is four short branches, up to two nodes per branch and small finite rank caps. Begin with simple within-branch prerequisites rather than an interconnected graph. Example nodes are candidates for tuning, not finalized bonuses:

| Branch   | First node                      | Second node                      | Boundary                                        |
| -------- | ------------------------------- | -------------------------------- | ----------------------------------------------- |
| Knife    | Shorter recovery between swings | Increased melee damage           | No ammunition or firearm bonus                  |
| Gun      | Higher firing rate              | Faster reload technique          | Affects only the gun; magazines remain explicit |
| Shotgun  | Faster reload technique         | Shorter recovery between volleys | Does not silently add pellets or shells         |
| Mobility | Movement speed                  | Shorter dash recharge            | Does not change dash distance or immunity       |

Each node costs a stated number of points, has a clear rank limit and shows the actual next benefit. Choose XP thresholds, a finite character-level ceiling and total point budget together so every awarded point has a possible use; stop awarding unusable points at the ceiling. A first campaign need not fill every branch. Replay may earn further growth up to the cap, but Standard must remain viable without mandatory farming. Additional vitality, utility or build-specific branches require a demonstrated need; they are not first-release defaults.

The lifetime baseline is:

| State                                                           | Between stages/bosses inside a run    | Starting another level attempt                        |
| --------------------------------------------------------------- | ------------------------------------- | ----------------------------------------------------- |
| XP, character level, banked points and learned skills           | Keep                                  | Keep across levels; retain after defeat/quit under D1 |
| Health, current ammo, reloads and cooldowns                     | Keep, except explicit rewards         | Fresh starting state                                  |
| Active buffs and live entities                                  | Expire/clean according to their rules | Clear                                                 |
| Coins, owned weapon modifications, unlocked levels and settings | Keep                                  | Keep                                                  |
| Selected build, equipment and workshop modifiers                | Frozen for this run                   | Resolve again from the profile                        |

All three bosses award useful XP: boss 3's XP and any newly earned points carry into the next level or replay. Settle boss-defeat XP, level-ups, direct final-boss/completion coins and unlocks coherently before publishing the terminal result, instead of leaving uncollectable rewards after the simulation stops. Final campaign completion also preserves banked points under D1; they may be spent in the waking panel. Previously uncollected ordinary coin drops are not automatically credited. A failed save follows the unsaved/retry path below rather than awarding again. Unspent points never automatically turn into coins.

For simultaneous player/boss death, the working rule is that defeat wins the attempt outcome. Earned enemy-defeat rewards remain earned, but victory-only clear bonuses and next-level unlocks require a win. Validate this ordering in the first progression slice and full campaign tests.

### Relationship between monster health and rewards

Use explicit `xpReward` and `coinReward`/drop definitions on enemy content. Health can inform initial values, but is not the entire economy. A slow durable enemy and a fragile ranged threat may require very different effort despite their HP.

If a starter formula is useful, derive a reward from immutable archetype base HP plus a threat factor, round it, then store/review the resulting value as content. Never award from damage dealt, overkill, regenerated health or current HP. Do not automatically increase income whenever difficulty increases HP. Difficulty rewards need an explicit multiplier/cap and remain future NG+ work.

Every normal monster should provide useful XP until the character cap; only selected enemies need coin drops. Boss and first-clear rewards can carry a larger part of permanent income. Drop randomness uses the existing seeded source, and content review checks reward droughts as well as average income. Spawned summons do not provide unlimited farmable rewards: their encounter definition sets a finite reward budget or no rewards.

Under D10, pickup rules apply to coins and any explicitly added cache rewards; there is no XP-orb system or XP-collection upgrade. Pickups have modest attraction, bounded live counts and world-space collection. Merge compatible nearby drops without losing total value. Dash collection must not miss pickups merely because movement skips their center. Uncollected drops cannot block encounter completion. Explicitly define cleanup at terminal states and keep rewards already earned. If direct XP is rejected after playtesting, add collectible XP deliberately without changing the character-progression rules.

An optional coin cache is a one-use object with a seeded/defined placement and stable reward identity. It must not become a prerequisite for victory or a quest system. Temporary-buff caches require additional duration, stacking, replacement and UI rules; prototype at most one after basic progression works.

## Permanent progression and preparation

The workshop is available after waking from victory, defeat or deliberate exit. Coins purchase permanent ownership of weapon modifications; XP points purchase learned skills. Avoid selling the same generic damage/fire-rate improvement through both systems by default. The first economy should support meaningful partial-attempt progress while rewarding deeper advancement more than repetitive opening-wave farming. Standard must be capable of completing the campaign without mandatory repetitive grinding.

Start with standard ammunition and at most one purchased alternative per firearm. One ammunition/configuration slot per firearm is selected before an attempt; buying an option unlocks it permanently rather than charging per bullet or introducing an ammunition currency. Reserve ammo remains unlimited under D3, while magazines and reloads still matter. These candidates reuse the current weapon behaviors as much as possible:

| Workshop option               | Benefit                                    | Trade-off / implementation consequence                                                    |
| ----------------------------- | ------------------------------------------ | ----------------------------------------------------------------------------------------- |
| Gun: piercing rounds          | A projectile may hit one additional target | Lower damage per target; finite hit count and per-target hit tracking                     |
| Shotgun: slug                 | One projectile with greater useful reach   | Trades broad coverage for reach. One shell per shot, with the standard magazine capacity. |
| Optional knife: heavier blade | More damage or reach                       | Slower swing recovery; reuse existing melee fields before adding another attack behavior  |

The first two are the initial alternatives, with exact trade-offs tuned in play; a large catalogue is unnecessary. Hardware stat tracks may be added only when the economy needs a specific additional choice. Explosive ammunition is later scope because it adds area damage, repeated-hit rules, effects and balancing. Incendiary ammunition could fit recognizable dream weapons later, but needs burn duration and stacking limits. A full elemental/resistance system is unnecessary. Clarify the intended effect behind “cumulative” before naming an upgrade; penetration and damage that escalates with successive hits are different mechanics.

Use one calculation path from weapon/character base values, equipment/build modifiers, campaign skill ranks and transient buffs. Declare modifier order, units and caps. Attack-rate improvements do not change reload duration; movement improvements do not silently increase dash distance. Apply rate changes to subsequent attack/reload cycles without restarting, instantly completing or refilling an in-progress cycle.

D5 shares owned weapon modifications across future builds where the weapon is compatible. A new build can have its own explicitly defined skill mapping later; cross-build point transfer/reset is not part of Standard's first release. Future build definitions can change starting weapons and bounded trade-offs without copying every purchase. Standard has no special disadvantage. The bounded skill branches above are in scope; an inventory, item rarity, crafting and a general-purpose ability-tree framework are not.

Record campaign completion as a stable milestone. D7 defers playable alternate builds and NG+ until follow-up scope. If an alternate build becomes a launch reward, add a playable, tested variant to the content budget before advertising it. Replaying unlocked normal levels is supported; it is distinct from NG+.

### Saving and recovery

Store one versioned local profile with a campaign/character identity, total XP, banked points, skill ranks, coin balance, owned/selected weapon modifications, unlocked/completed levels, campaign-completion milestone, available/selected build and preferences. Derive character level from total XP and its versioned threshold definition. Group campaign-character data and workshop ownership within this profile rather than creating a second save manager. Keep sensitive personal information and account infrastructure out of the profile.

Use one authoritative in-memory character state. An XP award, all resulting level-ups and their points form one coherent update; a skill purchase deducts points and adds the rank together. During active play, effective combat stats derive from the current character skills and immutable starting equipment/build. Any cached combat projection is updated at that same ordered boundary and is not an independently editable copy of skill ranks. No separate UI and runtime copies may independently spend points. A new attempt resets combat state but loads the retained character.

Transactions validate cost, eligibility, caps, prerequisites and revision, and apply at most once. The defeat transition and stable attempt/reward identities reject duplicate callbacks; retries persist the already accepted state instead of applying its reward again. Legitimately replaying a level is a new attempt with new ordinary rewards; first-clear rewards remain once-only. Because live combat is not restored, no permanent record of every defeated enemy is necessary. Prefer ordered snapshots and a small transaction boundary over a growing permanent event ledger.

Persist discrete character/reward changes, never per-frame combat state. Storage writes may coalesce pending snapshots, but only a confirmed write is durable. One coordinator orders saves and tracks the saved revision so an older XP snapshot cannot overwrite a newer skill purchase or clear its unsaved indicator. In-play XP/skill changes can take effect in memory immediately; if persistence fails, keep them in the active session, show a clear unsaved state and retry that snapshot or a newer one without granting or spending twice. The game clock must not depend on a storage round-trip. Workshop purchases occur between attempts: form a candidate from the latest profile, including pending character changes, and report success only once coin deduction and ownership are saved together. A failed purchase remains unapplied and retryable. Settlement may publish an explicitly unsaved result; preparation must not overwrite its pending state with an older saved profile.

Under D1/D5, earned character growth and collected coins survive defeat/quit in the current session and, once saved, across browser closure. Attempt a final save on deliberate Quit. Under D6, browser closure ends the live attempt: confirmed XP/skill/profile writes survive, while current enemies, health, ammunition and intermediate-boss position do not resume. Avoid promising recovery of changes still marked unsaved. An explicitly temporary session remains playable when storage is unavailable, but must not claim durable purchases or progress.

Validate malformed, partial and newer-version data without silently overwriting an unsupported profile. Test rollback compatibility before introducing migrations. The first implementation must also prevent competing tabs from silently overwriting purchases; a single active progression session is sufficient. Cross-device accounts, cloud saves, anti-cheat and resumable live combat are outside the first release.

## Sprites, sound and atmosphere

First prove one player and one normal enemy with minimal movement, damage and death feedback. Add attack/anticipation clips only when corresponding gameplay states exist. The present contact enemy must not appear to have a timed melee swing unless that rule is implemented.

The asset brief defines style, logical size, anchor, directions and required actions. Consider shared body animation with separate weapon effects to avoid multiplying every character frame by three weapons. A clip definition contains frame rectangles, durations and visual mappings; it never applies damage. The renderer samples semantic action state and simulation time, so skipped render frames cannot skip hits. Keep hitboxes and boss warning geometry independent from the images.

Use the existing renderer and game clock. No per-sprite animation loop. Define asset ownership, loading, cancellation, missing-asset fallback and release. The same package-owned image/audio URLs must work in standalone Vite and the Next.js host; the current TypeScript-only package build needs an explicit asset delivery step.

Sound should cover shots/swing, hits, player damage, dash, pickups, level-up, reload/ready cues, boss warnings and outcomes, with overlap/voice limits. Begin with the essential cues and one atmosphere loop. Dimi supplies music later; level-specific tracks may follow without requiring a music-generation or streaming system in the game. Keep asset source/license notes with delivered assets.

Start audio only after deliberate activation. Provide separate effects/music controls when both exist, mute/volume persistence, pause/visibility behavior and teardown. Audio failure must not block play. Important information is also visible. Reduced effects simplify shake, flashes and particles without removing attack warnings. High-contrast themes retain readable silhouettes/outlines; horror atmosphere must not hide threats behind darkness or excessive effects.

## FunkSpace discovery and return journey

1. Homepage preview after About: image/lightweight artwork, premise, Play and About actions. Do not mount a hidden game runtime on the homepage.
2. Proposed `/games/wave-survivor`: familiar portfolio shell, objective, controls, screenshots and short development context. The Games navigation entry points here.
3. Proposed `/play/wave-survivor`: lazy game module, preparation, deliberate Start, screen-adaptive arena, HUD, skills, Pause and results. Direct links work without first visiting the information page.
4. Result offers retry with the chosen setup or return to the character panel/workshop to spend points and buy/change equipment. **Quit attempt** ends the run and opens its result/workshop. **Leave game** ends any active attempt and opens the known game-information route; its home link returns to the preview section. Both paths preserve confirmed character progress and coin awards under D1/D5. Browser Back keeps its normal navigation meaning and applies the same attempt cleanup.

Reuse current buttons, Dialog where a modal is actually appropriate, navigation/focus handoff, ThemeService and resolved `GameTheme`. The live skills panel is not a modal focus trap. The play layout does not inherit homepage particles or impose the portfolio's decorative-motion Pause on the simulation.

Loading, asset failure, module failure, unsupported/unavailable storage, saved/unsaved progress, ready, playing, paused, defeated and won states need complete usable actions. Announce milestones rather than every combat event. Unmount must cancel loading, destroy the controller and release input, observers, audio and subscriptions.

## Architecture and content foundations

Keep `Presentation → Application → Domain ← Infrastructure`. Continue extending `games/wave-survivor/`; no additional game engine, shared runtime package or general ECS is justified by these requirements.

| Responsibility                                       | Reuse or extend                                             | Boundary                                                                           |
| ---------------------------------------------------- | ----------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| Movement, world bounds, dash and collision           | Existing Domain movement/geometry/state                     | Pure world-space rules; no DOM, Canvas or React                                    |
| Weapons, attacks, magazines, reloads and targeting   | Existing combat/projectile modules                          | Small explicit behaviors for implemented weapon kinds                              |
| Waves, stages, levels and results                    | Existing wave/run definitions and application session       | Finite ordered content; progression independent of spending a point                |
| XP, campaign skills, coin pickups and rewards        | Extend upgrades; add focused Domain rules                   | One canonical character, deterministic capped rewards and validated point spending |
| Profile, equipment purchases and start configuration | Proposed pure profile rules and one application coordinator | Saved character and workshop data behind a port; shared rules in both hosts        |
| Commands, fixed updates and lifecycle                | Existing controller/runtime/loop                            | Validate commands at deterministic update boundaries                               |
| Camera transforms, sprites and effects               | Existing presentation contract and Canvas renderer          | Immutable semantic snapshots; no image objects in Domain                           |
| Input, asset decoding, audio, storage and clocks     | Browser infrastructure adapters                             | Explicit readiness, cancellation and cleanup                                       |
| Routes, HUD, skills and workshop UI                  | `frontend/features/games/` and standalone demo              | Public package API only; no per-frame React state                                  |

Use typed immutable definitions for weapons, ammunition/configuration variants, enemy archetypes, encounter variants, stages, levels, campaign order, skill nodes and implemented builds. Prefer small tables and explicit behavior dispatch. Adding a level using known behavior should mostly add data; a genuinely new behavior still needs code and tests. Validate IDs/references, finite schedules, counts, ranges, rates, caps, acyclic skill prerequisites, achievable point budgets and legal completion order. Four bounded skill branches do not require an arbitrary script interpreter, plugin registry, universal ability graph or unused NG+ abstraction.

Retain one simulation clock. It advances attacks, reloads, dash, waves and gameplay buffs; cosmetic sampling follows the same paused timeline. Use bounded fixed steps, deterministic random streams and controllable input. Slow rendering cannot change rule results.

An immutable run-start configuration resolves the selected level, seed, build, equipment and workshop modifiers. Equipment changes wait for the next attempt. Character XP and authorized skill purchases intentionally develop during play through one application-owned character state; arbitrary profile observers must not mutate the combat runtime. Expand the public controller with semantic commands only when consumed, such as weapon selection, dash request and skill purchase. During play, apply commands at fixed-update boundaries; allowed paused purchases use the ordered command transaction path without advancing simulation time. Existing `onEvent` is reused; do not introduce another event bus. Discrete status/milestones cover skills, coins, ammo/reload, encounter progress and results. Never expose private engine state or all entities to React.

### Existing baseline to preserve

The current package already delivers deterministic movement, fair spawning, projectile combat, contact immunity, four normal waves, three upgrades, the charger, scoring, terminal results and replay. Its controller, input, seeded randomness and tested lifecycle are reusable. `GameHost`/`GameLoader` already provide lazy loading, theme translation and cleanup; the host's automatic Start/resume and ignored upgrade/result events still require replacement.

The [portfolio handoff](../tasks/fs-6.6-portfolio-closure-game-handoff.md) records historical passing standalone type/build/demo checks, 920 tests and 18 browser checks. These are baseline evidence, not fresh validation of this revision.

### Expected paths

| Path                                                                                                  | Status          | Expected change                                                |
| ----------------------------------------------------------------------------------------------------- | --------------- | -------------------------------------------------------------- |
| `games/wave-survivor/src/domain/{state,movement,geometry,combat,projectiles,enemies,waves,upgrades}/` | Existing        | Extend current rules and their tests                           |
| `games/wave-survivor/src/domain/{rewards,profile,pickups}/`                                           | Proposed        | Focused pure rules, only as needed                             |
| `games/wave-survivor/src/application/GameRuntimeSession.ts` and `GameControllerImpl.ts`               | Existing        | Orchestrate revised progression/commands; keep modules focused |
| `games/wave-survivor/src/{GameController,GameEvent,GameStatusSnapshot,GameMountOptions,index}.ts`     | Existing        | Deliberate public contract changes and host compatibility      |
| `games/wave-survivor/src/renderer/CanvasGameRenderer.ts` and presentation port                        | Existing        | World/view separation and semantic animation state             |
| `games/wave-survivor/src/infrastructure/`                                                             | Existing parent | Extend input; add actual storage/audio/assets adapters         |
| `games/wave-survivor/assets/`                                                                         | Proposed        | First real sprite/audio assets and source notes                |
| `games/wave-survivor/demo/` and `e2e/wave-survivor/`                                                  | Existing        | Independently runnable revised game and tests                  |
| `frontend/features/games/`                                                                            | Existing        | Accessible host, workshop, HUD, skills, Pause/results          |
| `frontend/app/games/wave-survivor/`, `frontend/app/play/wave-survivor/`                               | Proposed        | Information and play routes                                    |
| `frontend/app/page.tsx`, `frontend/data/portfolioNavigation.ts`, section components                   | Existing        | Homepage preview, navigation and return anchor                 |
| `tokens/fs.game.tokens.json`                                                                          | Existing        | Only demonstrated new semantic roles, regenerated normally     |

No change to contact delivery, portfolio motion ownership, backend responsibilities or other games is required. No new external dependency or environment variable is currently planned. Review a concrete need before adding either.

## Delivery sequence and acceptance gates

The [Detailed Delivery Plan](wave-survivor-delivery-plan.md) is the authoritative execution outline. It expands each epic into ordered tasks with dependencies, protected behavior and observable completion evidence. Use its task IDs when creating execution records; the summary below does not duplicate the task backlog.

| Epic  | Outcome                                                                   | Dependency                                                |
| ----- | ------------------------------------------------------------------------- | --------------------------------------------------------- |
| WS-R0 | Verify baseline, release rules and technical contracts                    | This accepted planning direction                          |
| WS-R1 | Larger world, centered camera and fair spawning                           | R0                                                        |
| WS-R2 | Three weapons, magazines, reloads, Dash and combined input                | R1                                                        |
| WS-R3 | Independent encounter flow, direct XP and retained live skills            | R2                                                        |
| WS-R4 | Durable profile, coins, workshop, preparation and results                 | R3                                                        |
| WS-R5 | Three levels, nine authored encounters and cumulative balance             | R4 for full play; encounter design after R-A              |
| WS-R6 | Minimal sprites, effects, sounds, music and story                         | Stable R2 actions; first proof after R-A; final R5 roster |
| WS-R7 | Homepage discovery, information, hosted play and return journey           | R3 contracts; R4 progression; R6 final media              |
| WS-R8 | Full campaign/device/accessibility/performance checks and release handoff | R5–R7                                                     |

**Gate R-A, revised core play:** after R3, one normal-wave/boss slice works on a real phone and keyboard with the camera, weapons, Dash and voluntary skills. Fixture level changes preserve character growth. Resolve control/fairness problems before expanding content.

**Gate R-B, complete campaign:** R4–R6 deliver all three levels and nine encounters, retained character growth, workshop ownership, sprites, sound, music, minimal story and replay. Validate intended growth and maximum permitted upgrades.

**Gate R-C, public integration:** R7–R8 complete the hosted journey, accessibility, persistence failures, measured performance and resource cleanup. Publication remains a separate authorized action.

The first code task after R0 is R1.1–R1.2: world/view contracts and a centered grey-box camera using existing player/input. Future playable builds and NG+ require a separate feature plan after campaign feedback.

## Verification plan

| Area             | Required behavior checks                                                                                                                                                                                                                  |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| World and camera | Same world across sizes, centered edge behavior, DPR cap, resize/orientation without reset, offscreen entities retained appropriately                                                                                                     |
| Combat           | Range boundaries, one hit per swing/pellet, shotgun pellet stacking, last round, reload/swap spam, dash paths/immunity/landing and pause/reset                                                                                            |
| XP and skills    | Once-only direct defeat XP, multi-level awards, rank/point caps, prerequisites, cross-level retention, mid-cycle stat change, paused purchase without time advance, terminal runtime rejection and waking-panel spending                  |
| Campaign         | Exactly three levels and three bosses per level, ordered advancement, simultaneous player/boss death precedence, intermediate/final outcomes, no unreachable waves                                                                        |
| Economy and save | Character/coin retention, final-boss XP/points/coins before result, once-only first clears, legitimate replay, duplicate callbacks, failed/coalesced writes, snapshot ordering, purchase atomicity, invalid/newer data and competing tabs |
| Input and UI     | Both thumb orders, joystick held while switching/dashing/spending, action-button focus, no automatic popup, no click-through, keyboard and native scrolling boundaries                                                                    |
| Assets/audio     | First-load failure/retry/cancel, separate host URL resolution, paused sprite time, sound activation/mute, bounded voices and complete teardown                                                                                            |
| Lifecycle        | Repeated start/pause/resume/result/retry/destroy, hidden-tab return, stale command rejection, reentrant callbacks and route exit                                                                                                          |
| Accessibility    | Focus/announcements, readable touch targets and text, all supported themes, non-color cues, reduced effects and optional voluntary Pause                                                                                                  |
| Performance      | Low-power phone play, worst encounter plus drops/effects, frame-time tails, allocation pressure, asset bytes, loading cost and route bundle isolation                                                                                     |

Set numeric frame/entity/asset limits from the measured R-A slice and verify them against the worst R-B encounter. Use development-only counters; do not add pooling or a new renderer without evidence. Reuse affected unit/component tests and add deterministic full-campaign scenarios. Adapt tests deliberately when an approved rule changes; do not weaken lifecycle or accessibility assertions.

Current repository commands to select according to each diff:

```bash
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
pnpm e2e:production
```

Use repository Node/pnpm versions and the existing isolated-validation guidance. Add Storybook, theme, Lighthouse and targeted game-route tests when their surfaces change. Documentation-only planning needs content, relative-link, formatting and diff checks, not an application rebuild.

## Risks and limits

| Risk                                                    | Response and evidence                                                                                                                     |
| ------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Nine encounters outgrow a first-game schedule           | Three reusable families, one accepted stage first, bounded roster and separate future-build/NG+ scope                                     |
| Wide view or free movement removes pressure             | Explicit view policy; compare warning time, kiting and boss readability on phone/desktop                                                  |
| Live upgrading overloads the right thumb                | Bank points, stable panel, uninterrupted movement, optional manual Pause and physical-phone review                                        |
| Campaign skills, equipment and buffs trivialize enemies | One stat calculation, limited overlapping bonuses, caps and starter/max-profile campaign tests; record rewards and time per useful choice |
| HP scaling becomes an income exploit                    | Explicit base rewards, finite summon budgets and separate difficulty/economy tuning                                                       |
| Fight position is lost on browser interruption          | Save earned character growth separately under D6; measure level duration before accepting no mid-attempt continuation                     |
| Sprite/audio production dominates effort                | One player/enemy proof, small animation directions/actions, shared body/weapon effects and staged supplied music                          |
| Existing plan exclusions mislead future agents          | Revision links in both historical documents, fresh task IDs and proposed ADR-005                                                          |
| Save migration or rollback loses progress               | Versioned validation, no silent overwrite of unsupported data, documented migration/rollback tests before release                         |

No accounts, multiplayer, online leaderboard, monetization, generic editor, procedural world, branching narrative or unlimited progression is required for this campaign. Future content can reuse proven definitions, but new behavior must earn implementation scope.

## Rollout and implementation handoff

Develop in an isolated checkout of current main while preserving existing local game work. Keep incomplete gameplay on standalone/internal surfaces; wire public preview/navigation only when the full hosted candidate is ready. If parallel versions are needed for a bounded experiment, keep the old baseline as a revision/fixture rather than maintaining two permanent engines.

If integration regresses the site, unlink/disable the play destination while retaining the package. If a profile schema changes, preserve newer saves rather than replacing them with defaults during rollback. The accepted portfolio/contact behavior remains protected.

Begin with the [R0 baseline and contract task](wave-survivor-delivery-plan.md#ws-r0-establish-the-implementation-baseline), using the accepted product direction and listed working defaults. Review ADR-005's technical contracts and reproduce the current baseline before the R1 world/camera slice. Other tuning/art decisions stay attached to their tasks. This document authorizes no commit, push, merge, deployment or settings change. Implementation handoffs must report files changed, main decisions, validation performed and remaining risks or follow-up work.
