# ADR-005: Wave Survivor campaign foundations

Date: 2026-11-04

## Status

Technically accepted with amendments in [WS-R0.3](../tasks/ws-r0-baseline-and-contracts.md#r03--review-state-ownership-and-migration-contracts) on 2026-12-01. The [nightmare campaign plan](../features/wave-survivor-nightmare-campaign.md) records the product direction Dimi accepted for detailed planning on 2026-11-04. The [delivery outline](../features/wave-survivor-delivery-plan.md) schedules implementation of these contracts. The verified runtime behavior is recorded in R0.2.

## Context

The accepted standalone game has a fully visible portrait arena, movement-only input, one automatic projectile weapon, upgrades tied to wave completion and one final boss. The revised product requires a larger world and centered camera, three switchable weapons, dash, live XP skill spending, character growth retained across all three levels, persistent coins/weapon purchases and nine boss encounters. Direct XP rather than XP pickups is the working release default; collectible coins remain a separate reward path.

These requirements change the world/view relationship, progression model, public commands and persistent data. They do not justify replacing the custom TypeScript/Canvas engine accepted in [ADR-004](ADR-004-game-development-architecture.md). The standalone demo and portfolio are real consumers of the same gameplay and profile behavior.

## Reviewed decision

Extend the existing game package with explicit world, combat-attempt, campaign-character and profile responsibilities while retaining its layer direction, one fixed-step runtime and one public integration boundary. These are responsibilities within the package, not a requirement for new services or packages.

1. **World and view.** The simulation owns legal world positions and bounds. The camera centers exactly on the player at the edges, drawing the readable boundary against an inert outside-world backdrop. Pure logical view calculations establish the visible rectangle. The Canvas adapter applies uniform CSS fit and separate bounded backing scaling. Input and HUD use fixed screen space independent of camera translation. View-aware targeting and spawning receive explicit logical inputs. Entity cleanup has its own bounds.
2. **Run:** a run is provisionally one level attempt with three stages/bosses. Run state owns health, entities, ammunition, attack/reload/dash timing, transient buffs and ordered encounters. It uses effective stats derived from the retained character and starting equipment; it does not independently own another mutable copy of XP or skill ranks. Spending a point is independent of encounter progression.
3. **Character and profile:** pure rules own campaign XP, level thresholds, banked points, skill prerequisites/caps, coins, equipment eligibility and unlocked levels/builds. One application coordinator owns the authoritative character/profile state and an injected persistence port. One versioned profile groups character growth and workshop ownership. A browser adapter serves both hosts; the portfolio must not contain the only implementation of game progression.
4. **Start configuration:** resolve the selected level, seed, loadout/build and workshop modifiers into an immutable run configuration. Equipment changes wait for the next attempt. XP awards and authorized skill purchases intentionally develop the character during play; arbitrary profile observers cannot mutate the runtime. The result records the starting configuration/content version and final character-progress revision needed to interpret it.
5. **Commands and events.** Extend the controller for actual consumers of weapon selection, Dash and skill spending. During play, validate and apply commands at deterministic update boundaries. Spending deducts points and updates rank and effective stats in one transaction, independent of advancing an encounter or resetting an active combat cycle. A visible voluntary Pause permits the same validated spend with the clock stopped. Reject spending from hidden, interruption-only or terminal combat runtimes and reject paused Dash/attack. The waking character panel uses the same package rules after settlement. Reuse `onEvent`, changed semantic status and the existing callback guards. Each observer sees committed state, and reentry or late work cannot publish from an abandoned attempt. Per-frame state stays inside the engine.
6. **Content:** typed definitions and small explicit behavior modules describe implemented weapons/ammunition variants, enemies, waves, stages, levels, bounded skill branches and builds. Validate prerequisites, rank caps and point budgets as well as combat data. A new level using known behavior primarily adds validated data. Four short branches do not require a general ability-tree framework, scripting system, ECS, plugin engine or speculative NG+ runtime.
7. **Assets and effects:** game-owned asset references resolve in standalone and hosted builds. Browser adapters decode images/audio; renderer clips map semantic action states and game time to frames. Simulation owns damage and hit windows. One lifecycle releases loops, input, observers, assets and audio.

Local persistence covers character growth, discrete awards/purchases and completed-level progress. Keep accepted XP, points and skills across stages, levels, defeat, Quit and campaign completion. Only a confirmed profile snapshot survives browser closure. The same package adapter behavior serves both hosts, with storage local to each origin and live combat excluded from saves.

Award enemy XP once at the active-to-dying transition and grant all earned threshold points coherently. Resolve a simultaneous player/boss death as defeat. Keep earned enemy rewards and collected coins. Clear bonuses and unlocks require victory. Settle the attempt and its profile revision before `run-finished`, which may report pending or failed durability.

Accept in-play growth in canonical memory and enqueue a complete immutable profile snapshot before public notification. One save coordinator serializes writes independently of the combat clock and can coalesce to a newer full snapshot. Confirmation advances durability only for the snapshot actually saved. Fence competing writers at commit time, so ignoring a late acknowledgment cannot be the only safeguard. Failed saves leave visible pending growth, and retry saves the latest accepted snapshot. Protect unsupported profiles and let blocked sessions wait for write ownership or explicitly play without durability.

A workshop purchase uses the latest accepted profile, including pending growth. Accept and publish ownership only after deduction and ownership commit together. Until the outcome is known, serialize the candidate ahead of competing mutations. Failure leaves an uncommitted candidate unapplied. Reconcile ambiguous outcomes before retry. Use attempt-lifetime guards for ordinary rewards and durable completion milestones for first clears. The reviewed scope stays with local saves and the existing package and engine.

## Alternatives considered

### Stretch or resize the existing simulation arena to fit each screen

Would change movement space and weapon reach with presentation. Separate world/view coordinates instead and test the chosen field of view.

### Keep upgrading as the action that starts the next encounter

Conflicts with banked points and uninterrupted voluntary spending. Encounter progression and skill purchase need separate rules.

### Reset character skills at each level

Conflicts with confirmed campaign-wide growth. Reset combat entities, health, ammunition and transient effects for a new attempt, while retaining the character's XP, points and learned skills. Balance later levels against cumulative progression.

### Put coins and the workshop entirely in frontend services

Would make the standalone game depend on the portfolio or require duplicate progression logic. Keep shared game-specific rules and storage orchestration within the game boundary.

### Add a general RPG framework or replace the engine

The requirements need a small set of known behavior types and browser adapters. A framework migration is not demonstrated to be smaller or safer. ADR-004 still governs any future engine proposal.

### Save the entire active simulation

Would add migration and restoration of input, timing, entities, events and assets before level duration is measured. Initially save character growth, workshop ownership and completed-level progress; revisit if real sessions require mid-attempt continuation. Keeping learned skills does not require restoring a half-finished fight.

## Consequences

The existing deterministic rules, tests and lifecycle can be extended. Both hosts share the same profile and gameplay contracts, while content additions remain bounded and inspectable.

The revision still has meaningful costs: mobile multi-touch changes, view-aware fairness, high-speed collision, nine encounter configurations, profile transactions and asset packaging. Previous Gate 2 approval cannot substitute for the revised playability gates. The selected camera policy and stat/reset rules must be tested, not inferred from the new type structure.

No new workspace package, backend, engine dependency or global portfolio service is proposed. [ADR-002](ADR-002-design-token-source-of-truth.md), [ADR-003](ADR-003-interactive-experience-boundary.md) and ADR-004 remain in force. This ADR adds planning detail without retroactively changing accepted implementation history.

## Review and migration

The [WS-R0.3 review](../tasks/ws-r0-baseline-and-contracts.md#r03--review-state-ownership-and-migration-contracts) records the lifetime table, transition ordering, source migration and immediate R1.1–R1.2 contracts. The order remains world/combat, then progression and economy, then full campaign. Define concrete schemas, content identities and public signatures when the owning work has a real consumer. Update architecture documentation as implementation lands.
