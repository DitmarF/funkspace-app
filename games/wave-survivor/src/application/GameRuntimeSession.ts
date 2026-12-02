import type { GameEvent, UpgradeOption } from "../GameEvent.js";
import type { GameTheme } from "../GameTheme.js";
import type { GameStatusSnapshot } from "../GameStatusSnapshot.js";
import { calculateScore } from "../domain/score/CalculateScore.js";
import { createRunResult, type RunResult } from "../domain/result/RunResult.js";
import type {
  GamePresentationPort,
  GameRenderSnapshot,
  JoystickRenderSnapshot,
  ProjectileRenderSnapshot,
} from "../domain/GamePresentationPort.js";
import type { MovementInputPort } from "../domain/MovementInputPort.js";
import type { RandomSource } from "../domain/RandomSource.js";
import {
  clampCircleCenterToBounds,
  doesCircleFitInsideBounds,
  type Bounds,
} from "../domain/arena/Arena.js";
import {
  calculateLogicalViewSize,
  createCenteredView,
  type LogicalViewSize,
} from "../domain/arena/WorldView.js";
import {
  advanceChargerBoss,
  getBossActionTelegraph,
} from "../domain/enemies/ChargerBoss.js";
import { doesBossSweepContactPlayer } from "../domain/combat/BossContactSweep.js";
import {
  createKnifeSweepSector,
  resolveKnifeSweep,
} from "../domain/combat/KnifeSweep.js";
import {
  advanceMagazineReload,
  spendMagazineRound,
} from "../domain/combat/MagazineState.js";
import { createShotgunVolley } from "../domain/combat/ShotgunVolley.js";
import type { WeaponKind } from "../domain/combat/WeaponDefinition.js";
import type { LogicalPosition } from "../domain/geometry/index.js";
import {
  advanceBossEntry,
  createEnteringBoss,
  findBossEntryLane,
} from "../domain/enemies/BossEntry.js";
import {
  findNearestTargetableEnemy,
  GUN_DEFINITION,
  isPlayerInvulnerable,
  KNIFE_DEFINITION,
  resolvePlayerContactDamage,
  resolveProjectileHit,
  SHOTGUN_DEFINITION,
} from "../domain/combat/index.js";
import {
  BASIC_ENEMY_DEFINITION,
  calculateNextEnemyPosition,
  createBasicEnemyState,
  getEnemyPhaseAfterBoundsIntersection,
  hasEnemyDyingExpired,
  isEnemyStateValid,
  shouldRetainEnemyWithinBounds,
  transitionEnemyToDying,
} from "../domain/enemies/index.js";
import {
  advanceDashBurst,
  createDashBurst,
  DASH_RECHARGE_SECONDS,
  INITIAL_DASH_DIRECTION,
  resolveDashDirection,
} from "../domain/movement/Dash.js";
import { calculateNextPlayerPosition } from "../domain/movement/PlayerMovement.js";
import {
  type MovementIntent,
  ZERO_MOVEMENT_INTENT,
} from "../domain/movement/index.js";
import {
  createProjectileState,
  isProjectileStateValid,
  moveProjectile,
  PROJECTILE_DESPAWN_MARGIN,
  shouldRetainProjectileWithinBounds,
} from "../domain/projectiles/index.js";
import {
  ENTRY_LEAD_SECONDS,
  DESPAWN_EXTRA_MARGIN,
  MAX_SPAWN_ATTEMPTS,
  MINIMUM_CONTACT_TIME_SECONDS,
  expandBoundsByOffset,
  tryCreateFairEnemySpawnCandidate,
} from "../domain/spawning/index.js";
import {
  createInitialRuntimeState,
  type RuntimePhase,
  type RuntimeState,
} from "../domain/state/RuntimeState.js";
import {
  applyRunUpgrade,
  generateUpgradeOptionIds,
  getEffectiveAttackCooldownSeconds,
  getEffectiveMaximumHealth,
  getEffectiveMovementSpeedUnitsPerSecond,
  getUpgradeDefinition,
  INITIAL_UPGRADE_DEFINITIONS,
  type UpgradeId,
} from "../domain/upgrades/index.js";
import {
  advanceWaveSchedule,
  consumeNextScheduledSpawnRequest,
  countEnemiesOccupyingWaveCapacity,
  createWaveScheduleProgress,
  getDueScheduledSpawnRequest,
  getLastBlockingNormalEnemyId,
  isWaveComplete,
  PROVISIONAL_RUN_DEFINITION,
  resolveNextEncounter,
  type ScheduledSpawnRequest,
  type WaveScheduleProgress,
} from "../domain/waves/index.js";

const UPGRADE_OPTION_COUNT = 3;
const KNIFE_SWEEP_CUE_SECONDS = 0.15;
// Fixed steps accumulate rounding error over the recharge interval.
const DASH_RECHARGE_EPSILON_SECONDS = 1e-10;
const ATTACK_DEFINITIONS = {
  gun: GUN_DEFINITION,
  knife: KNIFE_DEFINITION,
  shotgun: SHOTGUN_DEFINITION,
};
const NO_PENDING_UPGRADE_OPTIONS: readonly UpgradeId[] = Object.freeze([]);

/** Owns the current deterministic session and coordinates one fixed update. */
export class GameRuntimeSession {
  private destroyed = false;
  private completionPublished = false;
  private lastStatusSnapshot: GameStatusSnapshot | null = null;
  private pendingWeaponSelection: {
    readonly kind: WeaponKind;
    readonly inputGeneration: number | undefined;
  } | null = null;
  private pendingDash: { readonly inputGeneration: number | undefined } | null =
    null;
  private readonly referenceViewSize: LogicalViewSize;
  private readonly enemyDespawnBounds: Bounds;
  private readonly projectileDespawnBounds: Bounds;

  constructor(
    private state: RuntimeState,
    private input: MovementInputPort | null,
    private presentation: GamePresentationPort | null,
    private readonly spawnRandomSource: RandomSource,
    private readonly upgradeRandomSource: RandomSource,
    private readJoystickSnapshot:
      | (() => JoystickRenderSnapshot | null)
      | null = null,
    private onStatusChange:
      | ((snapshot: GameStatusSnapshot) => void)
      | null = null,
    private onEvent: ((event: GameEvent) => void) | null = null,
  ) {
    const world = state.world;
    this.referenceViewSize = calculateLogicalViewSize(
      world.view,
      world.view.minAspect,
    );
    this.enemyDespawnBounds = expandBoundsByOffset(
      world.bounds,
      DESPAWN_EXTRA_MARGIN,
    );
    this.projectileDespawnBounds = expandBoundsByOffset(
      world.bounds,
      PROJECTILE_DESPAWN_MARGIN,
    );
    this.emitStatusIfChanged();
  }

  get phase(): RuntimePhase {
    return this.state.phase;
  }

  /** The committed result shared by completion publication and internal callers. */
  get result(): RunResult | null {
    return this.state.result;
  }

  get pendingUpgradeOptionIds(): readonly UpgradeId[] {
    return this.state.pendingUpgradeOptionIds;
  }

  start(): boolean {
    if (this.destroyed || this.state.phase !== "idle") return false;

    this.state.phase = "playing";
    const startedState = this.state;
    this.emitStatusIfChanged();
    this.emitWaveStarted(startedState);
    return true;
  }

  pause(): boolean {
    if (this.destroyed || this.state.phase !== "playing") return false;

    this.state.phase = "paused";
    this.resetInput();
    this.emitStatusIfChanged();
    return true;
  }

  resume(): boolean {
    if (this.destroyed || this.state.phase !== "paused") return false;

    this.state.phase = "playing";
    this.emitStatusIfChanged();
    return true;
  }

  selectWeapon(kind: WeaponKind): boolean {
    if (
      this.destroyed ||
      this.state.phase !== "playing" ||
      !this.input ||
      typeof kind !== "string" ||
      !Object.hasOwn(ATTACK_DEFINITIONS, kind)
    ) {
      return false;
    }

    const inputGeneration = this.input.readActionInputGeneration?.();
    if (inputGeneration === null) return false;

    this.pendingWeaponSelection =
      kind === this.state.selectedWeapon ? null : { kind, inputGeneration };
    return true;
  }

  requestDash(): boolean {
    if (
      this.destroyed ||
      this.state.phase !== "playing" ||
      !this.input ||
      !this.dashReady
    ) {
      return false;
    }

    const inputGeneration = this.input.readActionInputGeneration?.();
    if (inputGeneration === null) return false;
    this.pendingDash = { inputGeneration };
    return true;
  }

  /** Enter upgrade choice after the application has prepared valid options. */
  beginUpgradeSelection(): boolean {
    if (
      this.destroyed ||
      this.state.waveSchedule === null ||
      this.state.phase !== "wave-cleared" ||
      this.state.pendingUpgradeOptionIds.length === 0
    ) {
      return false;
    }

    this.state.phase = "choosing-upgrade";
    const choosingState = this.state;
    this.emitStatusIfChanged();
    return (
      !this.destroyed &&
      this.state === choosingState &&
      this.phase === "choosing-upgrade"
    );
  }

  /** Apply one pending choice and prepare the next finite wave. */
  chooseUpgrade(upgradeId: string): boolean {
    if (
      this.destroyed ||
      this.state.waveSchedule === null ||
      this.state.phase !== "choosing-upgrade" ||
      !this.state.pendingUpgradeOptionIds.some(
        (pendingUpgradeId) => pendingUpgradeId === upgradeId,
      )
    ) {
      return false;
    }

    const applied = applyRunUpgrade(
      upgradeId,
      this.state.upgrades,
      this.state.player.currentHealth,
      this.state.player.maximumHealth,
    );
    if (!applied) return false;

    let nextWaveSchedule: WaveScheduleProgress | null;
    try {
      const next = resolveNextEncounter(
        PROVISIONAL_RUN_DEFINITION,
        this.state.waveSchedule.currentWaveNumber - 1,
      );
      if (next.kind !== "upgrade") return false;
      nextWaveSchedule =
        next.nextEncounter.kind === "normal-wave"
          ? createWaveScheduleProgress(
              this.state.waveSchedule.currentWaveNumber + 1,
              next.nextEncounter.wave,
            )
          : null;
    } catch {
      return false;
    }

    this.state.upgrades = applied.upgrades;
    this.state.player.currentHealth = applied.currentHealth;
    this.state.pendingUpgradeOptionIds = NO_PENDING_UPGRADE_OPTIONS;
    this.state.waveSchedule = nextWaveSchedule;
    this.state.bossEntryPending = nextWaveSchedule === null;
    this.state.enemies = [];
    this.state.projectiles = [];
    this.state.activeKnifeSweep = null;
    this.resetInput();

    const upgradedState = this.state;
    const completed = this.completeUpgradeSelection();
    if (completed && nextWaveSchedule !== null) {
      this.emitWaveStarted(upgradedState);
    }
    return completed;
  }

  private completeUpgradeSelection(): boolean {
    if (this.state.phase !== "choosing-upgrade") return false;

    this.state.phase = "playing";
    this.emitStatusIfChanged();
    return true;
  }

  restart(): void {
    if (this.destroyed) return;
    this.resetInput();
    this.spawnRandomSource.reset();
    this.upgradeRandomSource.reset();
    this.state = createInitialRuntimeState(this.state.world);
    this.completionPublished = false;
    this.state.phase = "playing";
    this.lastStatusSnapshot = null;
    const restartedState = this.state;
    this.emitStatusIfChanged();
    this.emitWaveStarted(restartedState);
  }

  fixedUpdate(deltaSeconds: number): void {
    if (this.destroyed || this.state.phase !== "playing" || !this.input) return;
    if (this.transitionToLostIfPlayerDefeated()) {
      return;
    }
    if (!Number.isFinite(deltaSeconds) || deltaSeconds <= 0) return;

    const nextSimulationTimeSeconds =
      this.state.simulationTimeSeconds + deltaSeconds;
    if (!Number.isFinite(nextSimulationTimeSeconds)) return;

    const selection = this.pendingWeaponSelection;
    this.pendingWeaponSelection = null;
    const dashRequest = this.pendingDash;
    this.pendingDash = null;
    const inputGeneration =
      selection || dashRequest
        ? this.input.readActionInputGeneration?.()
        : null;
    if (selection && selection.inputGeneration === inputGeneration) {
      this.state.selectedWeapon = selection.kind;
    }

    const playerFrom = this.state.player.position;
    const dashStep = this.advancePlayerMovement(
      this.input.readMovementIntent(),
      deltaSeconds,
      dashRequest !== null && dashRequest.inputGeneration === inputGeneration,
    );

    // Keep the landing position for the rest of this step. Both immunity
    // windows must have ended before a charger sweep can count as a hit.
    let contactStartFraction: number | null = 0;
    if (dashStep) {
      contactStartFraction = dashStep.burst
        ? null
        : Math.max(
            dashStep.immuneSeconds,
            this.state.player.invulnerableUntilSeconds -
              this.state.simulationTimeSeconds,
          ) / deltaSeconds;
    }
    const awareness = createCenteredView(
      this.state.player.position,
      this.presentation?.readLogicalViewSize?.() ?? this.referenceViewSize,
    );
    let finalBossDefeated = this.transitionDefeatedEnemies(
      nextSimulationTimeSeconds,
    );
    if (
      this.state.waveSchedule !== null &&
      countEnemiesOccupyingWaveCapacity(this.state.enemies) <
        this.state.waveSchedule.maxActiveEnemies
    ) {
      advanceWaveSchedule(this.state.waveSchedule, deltaSeconds);
      this.spawnScheduledEnemyIfDue(awareness, nextSimulationTimeSeconds);
    }
    const bossEntered = this.tryBeginBossEntry(
      awareness,
      nextSimulationTimeSeconds,
    );
    const sweptBossContactIds = this.moveEnemiesTowardPlayer(
      deltaSeconds,
      dashStep ? this.state.player.position : playerFrom,
      awareness,
      contactStartFraction,
    );
    this.activateEnteringEnemies(awareness, nextSimulationTimeSeconds);
    this.removeInvalidEscapedOrExpiredEnemies(nextSimulationTimeSeconds);
    this.state.gunMagazine = advanceMagazineReload(
      this.state.gunMagazine,
      GUN_DEFINITION,
      nextSimulationTimeSeconds,
    );
    this.state.shotgunMagazine = advanceMagazineReload(
      this.state.shotgunMagazine,
      SHOTGUN_DEFINITION,
      nextSimulationTimeSeconds,
    );
    if (
      this.state.activeKnifeSweep &&
      nextSimulationTimeSeconds >= this.state.activeKnifeSweep.expiresAtSeconds
    ) {
      this.state.activeKnifeSweep = null;
    }
    if (!dashStep) {
      finalBossDefeated =
        this.commitAutomaticAttackIfReady(
          awareness,
          nextSimulationTimeSeconds,
        ) || finalBossDefeated;
    }
    finalBossDefeated =
      this.updateProjectiles(deltaSeconds, nextSimulationTimeSeconds) ||
      finalBossDefeated;
    // Attack hits transition defeated enemies before contact eligibility is
    // evaluated, so a same-update defeat cannot damage the player.
    if (contactStartFraction !== null) {
      this.resolvePlayerEnemyContact(
        nextSimulationTimeSeconds,
        sweptBossContactIds,
      );
    }
    this.state.simulationTimeSeconds = nextSimulationTimeSeconds;
    if (this.transitionToLostIfPlayerDefeated()) {
      return;
    }
    if (finalBossDefeated) {
      this.finalizeRun("won");
      return;
    }

    if (this.transitionToWaveClearedIfComplete()) {
      const clearedWaveNumber = this.currentEncounterNumber;
      this.emitEvent(
        Object.freeze({
          type: "wave-cleared",
          waveNumber: clearedWaveNumber,
        }),
      );
      this.prepareUpgradeSelection(clearedWaveNumber);
      return;
    }
    const updatedState = this.state;
    this.emitStatusIfChanged();
    if (bossEntered) this.emitWaveStarted(updatedState);
  }

  render(): void {
    if (!this.presentation) return;

    const enemies = Object.freeze(
      this.state.enemies.filter(isEnemyStateValid).map((enemy) => {
        const bossAction =
          enemy.kind === "charger"
            ? getBossActionTelegraph(
                enemy,
                this.state.simulationTimeSeconds,
                this.state.world.bounds,
              )
            : undefined;
        return Object.freeze({
          id: enemy.id,
          phase: enemy.phase,
          x: enemy.position.x,
          y: enemy.position.y,
          collisionRadius: enemy.collisionRadius,
          ...(bossAction ? { bossAction } : {}),
          ...(enemy.kind === "charger" &&
          enemy.phase === "entering" &&
          enemy.entryLane
            ? {
                entryWarning: "boss" as const,
                bossEntrySide: enemy.entryLane.side,
              }
            : {}),
        });
      }),
    );
    const projectileSnapshots: ProjectileRenderSnapshot[] = [];
    for (const projectile of this.state.projectiles) {
      if (!isProjectileStateValid(projectile)) continue;

      projectileSnapshots.push(
        Object.freeze({
          id: projectile.id,
          x: projectile.position.x,
          y: projectile.position.y,
          weaponKind: projectile.weaponKind,
        }),
      );
    }
    const joystick = this.readJoystickSnapshot?.() ?? null;
    const playerMaximumHealth = getEffectiveMaximumHealth(
      this.state.player.maximumHealth,
      this.state.upgrades,
    );
    const lastNormalEnemyId = this.state.waveSchedule
      ? getLastBlockingNormalEnemyId(
          this.state.waveSchedule,
          this.state.enemies,
        )
      : undefined;
    const showWeaponRange =
      this.state.phase === "playing" || this.state.phase === "paused";
    const snapshot: GameRenderSnapshot = Object.freeze({
      phase: this.state.phase,
      simulationTimeSeconds: this.state.simulationTimeSeconds,
      playerX: this.state.player.position.x,
      playerY: this.state.player.position.y,
      playerCollisionRadius: this.state.player.collisionRadius,
      playerCurrentHealth: this.state.player.currentHealth,
      playerMaximumHealth,
      isPlayerInvulnerable:
        this.state.activeDash !== null ||
        isPlayerInvulnerable(
          this.state.player,
          this.state.simulationTimeSeconds,
        ),
      dashFacing:
        this.state.activeDash?.direction ?? this.state.lastMovementDirection,
      killCount: this.state.killCount,
      enemies,
      ...(lastNormalEnemyId === undefined ? {} : { lastNormalEnemyId }),
      projectiles: Object.freeze(projectileSnapshots),
      ...(showWeaponRange
        ? {
            weaponReachUnits:
              ATTACK_DEFINITIONS[this.state.selectedWeapon].reachUnits,
          }
        : {}),
      ...(this.state.selectedWeapon === KNIFE_DEFINITION.kind
        ? { knifeFacing: this.state.attackFacing }
        : {}),
      ...(this.state.activeKnifeSweep
        ? { knifeSweep: this.state.activeKnifeSweep.sector }
        : {}),
      joystick: joystick ? Object.freeze({ ...joystick }) : null,
    });
    this.presentation.render(snapshot);
  }

  setTheme(theme: GameTheme): void {
    this.presentation?.setTheme(theme);
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.pendingWeaponSelection = null;
    this.pendingDash = null;
    this.state.lastMovementDirection = INITIAL_DASH_DIRECTION;
    this.state.activeDash = null;
    this.state.dashReadyAtSeconds = 0;
    this.state.enemies = [];
    this.state.projectiles = [];
    this.state.activeKnifeSweep = null;

    this.input?.reset();
    this.input?.destroy();
    this.input = null;
    this.readJoystickSnapshot = null;
    this.lastStatusSnapshot = null;
    this.onStatusChange = null;
    this.onEvent = null;

    this.presentation?.destroy();
    this.presentation = null;
  }

  private spawnScheduledEnemyIfDue(
    awareness: Bounds,
    simulationTimeSeconds: number,
  ): void {
    if (this.state.waveSchedule === null) return;
    const request = getDueScheduledSpawnRequest(this.state.waveSchedule);
    if (!request || !this.isSupportedSpawnRequest(request)) return;

    const candidate = tryCreateFairEnemySpawnCandidate(
      awareness,
      this.state.world.bounds,
      BASIC_ENEMY_DEFINITION,
      ENTRY_LEAD_SECONDS,
      this.state.player.position,
      this.state.player.collisionRadius,
      MINIMUM_CONTACT_TIME_SECONDS,
      MAX_SPAWN_ATTEMPTS,
      this.spawnRandomSource,
    );
    if (!candidate) return;

    this.state.enemies.push(
      createBasicEnemyState(
        this.state.nextEnemyId,
        candidate.position,
        simulationTimeSeconds + ENTRY_LEAD_SECONDS,
      ),
    );
    this.state.nextEnemyId += 1;
    consumeNextScheduledSpawnRequest(this.state.waveSchedule);
  }

  private isSupportedSpawnRequest(request: ScheduledSpawnRequest): boolean {
    return (
      request.enemyId === BASIC_ENEMY_DEFINITION.kind &&
      request.pattern === "random-perimeter"
    );
  }

  private tryBeginBossEntry(
    awareness: Bounds,
    simulationTimeSeconds: number,
  ): boolean {
    if (!this.state.bossEntryPending) return false;

    const player = this.state.player;
    const lane = findBossEntryLane(
      this.state.world.bounds,
      awareness,
      player.position,
      player.collisionRadius,
    );
    if (!lane) return false;

    this.state.enemies.push(
      createEnteringBoss(this.state.nextEnemyId, simulationTimeSeconds, lane),
    );
    this.state.nextEnemyId += 1;
    this.state.bossEntryPending = false;
    return true;
  }

  private advancePlayerMovement(
    movementIntent: MovementIntent,
    deltaSeconds: number,
    dashRequested: boolean,
  ): ReturnType<typeof advanceDashBurst> | null {
    const { player, world } = this.state;
    this.state.movementIntent = movementIntent;
    this.state.lastMovementDirection = resolveDashDirection(
      movementIntent,
      this.state.lastMovementDirection,
    );
    if (dashRequested && this.dashReady) {
      const burst = createDashBurst(
        player.position,
        player.collisionRadius,
        world.bounds,
        this.state.lastMovementDirection,
      );
      if (burst) {
        this.state.activeDash = burst;
        this.state.dashReadyAtSeconds =
          this.state.simulationTimeSeconds + DASH_RECHARGE_SECONDS;
      }
    }

    if (this.state.activeDash) {
      const dashStep = advanceDashBurst(this.state.activeDash, deltaSeconds);
      player.position = dashStep.position;
      this.state.activeDash = dashStep.burst;
      return dashStep;
    }

    player.position = calculateNextPlayerPosition(
      player,
      movementIntent,
      deltaSeconds,
      world.bounds,
      getEffectiveMovementSpeedUnitsPerSecond(
        player.movementSpeedUnitsPerSecond,
        this.state.upgrades,
      ),
    );
    return null;
  }

  /** Newly spawned enemies participate in pursuit during their spawn update. */
  private moveEnemiesTowardPlayer(
    deltaSeconds: number,
    playerFrom: Readonly<LogicalPosition>,
    awareness: Bounds,
    contactStartFraction: number | null,
  ): ReadonlySet<number> | undefined {
    let sweptBossContactIds: Set<number> | undefined;
    for (const enemy of this.state.enemies) {
      if (!isEnemyStateValid(enemy)) continue;
      if (
        enemy.kind === "charger" &&
        !doesCircleFitInsideBounds(
          enemy.position,
          enemy.collisionRadius,
          this.state.world.bounds,
        )
      ) {
        continue;
      }

      if (
        enemy.kind === "charger" &&
        enemy.phase === "entering" &&
        enemy.entryStartedAtSeconds !== null
      ) {
        advanceBossEntry(
          enemy,
          this.state.simulationTimeSeconds + deltaSeconds,
        );
        continue;
      }
      if (enemy.kind === "charger" && enemy.phase === "active") {
        const segments = advanceChargerBoss(
          enemy,
          this.state.player.position,
          this.state.simulationTimeSeconds,
          deltaSeconds,
          this.state.world.bounds,
          awareness,
          this.state.player.collisionRadius,
        );
        if (
          contactStartFraction !== null &&
          doesBossSweepContactPlayer(
            segments,
            playerFrom,
            this.state.player.position,
            enemy.collisionRadius + this.state.player.collisionRadius,
            contactStartFraction,
          )
        ) {
          sweptBossContactIds ??= new Set<number>();
          sweptBossContactIds.add(enemy.id);
        }
        continue;
      }
      enemy.position = calculateNextEnemyPosition(
        enemy,
        enemy.kind === "basic"
          ? clampCircleCenterToBounds(
              this.state.player.position,
              enemy.collisionRadius,
              this.state.world.bounds,
            )
          : this.state.player.position,
        deltaSeconds,
      );
    }
    return sweptBossContactIds;
  }

  private activateEnteringEnemies(
    awareness: Bounds,
    simulationTimeSeconds: number,
  ): void {
    for (const enemy of this.state.enemies) {
      if (
        enemy.kind !== "basic" ||
        enemy.phase !== "entering" ||
        !isEnemyStateValid(enemy)
      ) {
        continue;
      }

      enemy.phase = getEnemyPhaseAfterBoundsIntersection(
        enemy,
        awareness,
        simulationTimeSeconds,
      );
    }
  }

  private transitionDefeatedEnemies(simulationTimeSeconds: number): boolean {
    let finalBossDefeated = false;
    for (const enemy of this.state.enemies) {
      if (
        enemy.kind === "charger" &&
        !doesCircleFitInsideBounds(
          enemy.position,
          enemy.collisionRadius,
          this.state.world.bounds,
        )
      ) {
        continue;
      }
      if (transitionEnemyToDying(enemy, simulationTimeSeconds)) {
        this.state.killCount += 1;
        if (this.state.waveSchedule === null && enemy.kind === "charger") {
          finalBossDefeated = true;
        }
      }
    }
    return finalBossDefeated;
  }

  private removeInvalidEscapedOrExpiredEnemies(
    simulationTimeSeconds: number,
  ): void {
    this.state.enemies = this.state.enemies.filter(
      (enemy) =>
        (enemy.kind === "charger"
          ? isEnemyStateValid(enemy) &&
            doesCircleFitInsideBounds(
              enemy.position,
              enemy.collisionRadius,
              this.state.world.bounds,
            )
          : shouldRetainEnemyWithinBounds(enemy, this.enemyDespawnBounds)) &&
        !hasEnemyDyingExpired(enemy, simulationTimeSeconds),
    );
  }

  /** Commit the selected attack and report a final-boss defeat from melee. */
  private commitAutomaticAttackIfReady(
    awareness: Bounds,
    simulationTimeSeconds: number,
  ): boolean {
    const { selectedWeapon, nextAttackAtSeconds } = this.state;
    if (
      !Number.isFinite(nextAttackAtSeconds) ||
      nextAttackAtSeconds < 0 ||
      simulationTimeSeconds < nextAttackAtSeconds
    ) {
      return false;
    }

    const weapon = ATTACK_DEFINITIONS[selectedWeapon];
    if (
      (weapon.kind === "gun" && this.state.gunMagazine.rounds === 0) ||
      (weapon.kind === "shotgun" && this.state.shotgunMagazine.rounds === 0)
    ) {
      return false;
    }

    const origin = this.state.player.position;
    const target = findNearestTargetableEnemy(
      origin,
      this.state.enemies,
      awareness,
      weapon.reachUnits,
    );
    if (!target) return false;

    const recoverySeconds =
      weapon.kind === "knife"
        ? weapon.recoverySeconds
        : getEffectiveAttackCooldownSeconds(
            weapon.recoverySeconds,
            this.state.upgrades,
          );
    const recoveryEndsAt = simulationTimeSeconds + recoverySeconds;
    if (!Number.isFinite(recoveryEndsAt)) return false;

    if (weapon.kind === KNIFE_DEFINITION.kind) {
      const sector = createKnifeSweepSector(
        origin,
        target.position,
        this.state.attackFacing,
      );
      resolveKnifeSweep(sector, this.state.enemies, awareness);
      this.state.attackFacing = sector.facing;
      this.state.activeKnifeSweep = {
        sector,
        expiresAtSeconds: simulationTimeSeconds + KNIFE_SWEEP_CUE_SECONDS,
      };
      this.state.nextAttackAtSeconds = recoveryEndsAt;
      return this.transitionDefeatedEnemies(simulationTimeSeconds);
    }

    const magazineKey =
      weapon.kind === "gun" ? "gunMagazine" : "shotgunMagazine";
    const spentMagazine = spendMagazineRound(
      this.state[magazineKey],
      weapon,
      simulationTimeSeconds,
    );
    if (!spentMagazine) return false;

    if (weapon.kind === "shotgun") {
      const { facing, pellets } = createShotgunVolley(
        this.state.nextProjectileId,
        origin,
        target.position,
        this.state.attackFacing,
      );
      this.state.projectiles.push(...pellets);
      this.state.nextProjectileId += pellets.length;
      this.state.attackFacing = facing;
    } else {
      const projectile = createProjectileState(
        this.state.nextProjectileId,
        origin,
        target.position,
        weapon,
      );
      this.state.projectiles.push(projectile);
      this.state.nextProjectileId += 1;
      if (target.position.x !== origin.x || target.position.y !== origin.y) {
        this.state.attackFacing = projectile.direction;
      }
    }
    this.state[magazineKey] = spentMagazine;
    this.state.nextAttackAtSeconds = recoveryEndsAt;
    return false;
  }

  /**
   * Projectile IDs are appended monotonically, so this in-place traversal is
   * stable ID order without sorting. Newly emitted projectiles move during
   * their emission update.
   */
  private updateProjectiles(
    deltaSeconds: number,
    simulationTimeSeconds: number,
  ): boolean {
    let retainedProjectileCount = 0;
    let finalBossDefeated = false;

    for (const projectile of this.state.projectiles) {
      moveProjectile(projectile, deltaSeconds);

      if (
        !shouldRetainProjectileWithinBounds(
          projectile,
          this.projectileDespawnBounds,
        )
      ) {
        continue;
      }

      if (resolveProjectileHit(projectile, this.state.enemies)) {
        finalBossDefeated =
          this.transitionDefeatedEnemies(simulationTimeSeconds) ||
          finalBossDefeated;
        continue;
      }

      // The final legal position can hit before the shot spends its budget.
      if (projectile.distanceTravelledUnits === projectile.travelUnits)
        continue;

      this.state.projectiles[retainedProjectileCount] = projectile;
      retainedProjectileCount += 1;
    }

    this.state.projectiles.length = retainedProjectileCount;
    return finalBossDefeated;
  }

  private resolvePlayerEnemyContact(
    simulationTimeSeconds: number,
    sweptBossContactIds: ReadonlySet<number> | undefined,
  ): void {
    resolvePlayerContactDamage(
      this.state.player,
      this.state.enemies,
      simulationTimeSeconds,
      getEffectiveMaximumHealth(
        this.state.player.maximumHealth,
        this.state.upgrades,
      ),
      sweptBossContactIds,
    );
  }

  private transitionToLostIfPlayerDefeated(): boolean {
    if (
      this.state.phase !== "playing" ||
      !Number.isFinite(this.state.player.currentHealth) ||
      this.state.player.currentHealth > 0
    ) {
      return false;
    }

    this.finalizeRun("lost");
    return true;
  }

  /** Commit all completion data before invoking input/status adapters. The caller
   * returns immediately, even if a callback restarts or destroys this session.
   */
  private finalizeRun(outcome: RunResult["outcome"]): void {
    if (this.destroyed || this.state.phase !== "playing" || this.state.result)
      return;
    const currentHealth =
      outcome === "lost" ? 0 : this.state.player.currentHealth;
    // Completion occurs only from playing. Every earlier normal encounter was
    // cleared before its upgrade allowed entry here; the boss is not a clear.
    const normalWavesCleared =
      this.state.waveSchedule === null
        ? PROVISIONAL_RUN_DEFINITION.normalWaves.length
        : this.state.waveSchedule.currentWaveNumber - 1;
    const result = createRunResult({
      outcome,
      score: calculateScore({
        enemiesDefeated: this.state.killCount,
        normalWavesCleared,
        won: outcome === "won",
        currentHealth,
        effectiveMaximumHealth: getEffectiveMaximumHealth(
          this.state.player.maximumHealth,
          this.state.upgrades,
        ),
      }),
      waveReached: this.currentEncounterNumber,
      elapsedSeconds: this.state.simulationTimeSeconds,
    });
    this.state.result = result;
    this.state.phase = outcome;
    this.state.player.currentHealth = currentHealth;
    this.state.pendingUpgradeOptionIds = NO_PENDING_UPGRADE_OPTIONS;
    const completedState = this.state;
    this.resetInput();
    // Guard before callbacks: reentrant updates cannot publish twice. Publish
    // before terminal status so a status-driven restart cannot suppress delivery.
    if (!this.completionPublished) {
      this.completionPublished = true;
      this.emitEvent(Object.freeze({ type: "run-finished", result }));
    }
    if (!this.destroyed && this.state === completedState)
      this.emitStatusIfChanged();
  }

  private transitionToWaveClearedIfComplete(): boolean {
    if (
      this.state.phase !== "playing" ||
      this.state.waveSchedule === null ||
      !isWaveComplete(this.state.waveSchedule, this.state.enemies)
    ) {
      return false;
    }

    this.state.phase = "wave-cleared";
    this.clearCompletedWaveArtifacts();
    return true;
  }

  /** Establish one clean, frozen boundary between completed and future waves. */
  private clearCompletedWaveArtifacts(): void {
    this.state.enemies = [];
    this.state.projectiles = [];
    this.resetInput();
  }

  private prepareUpgradeSelection(clearedWaveNumber: number): void {
    if (
      this.destroyed ||
      this.state.phase !== "wave-cleared" ||
      this.state.pendingUpgradeOptionIds.length > 0
    ) {
      return;
    }

    this.state.pendingUpgradeOptionIds = generateUpgradeOptionIds(
      INITIAL_UPGRADE_DEFINITIONS,
      this.state.upgrades,
      UPGRADE_OPTION_COUNT,
      this.upgradeRandomSource,
    );
    if (this.state.pendingUpgradeOptionIds.length === 0) {
      // Defensive custom-state handling; the finite production run validates
      // enough upgrade capacity. Never publish an empty choice.
      this.emitStatusIfChanged();
      return;
    }
    if (!this.beginUpgradeSelection()) return;

    const options = this.createPendingUpgradeOptions();
    this.emitEvent(
      Object.freeze({
        type: "upgrade-choice-requested",
        clearedWaveNumber,
        options,
      }),
    );
  }

  private createPendingUpgradeOptions(): readonly UpgradeOption[] {
    const options: UpgradeOption[] = [];
    for (const upgradeId of this.state.pendingUpgradeOptionIds) {
      const definition = getUpgradeDefinition(upgradeId);
      if (!definition) continue;

      options.push(
        Object.freeze({
          id: definition.id,
          title: definition.title,
          description: definition.description,
        }),
      );
    }

    return Object.freeze(options);
  }

  private emitWaveStarted(expectedState: RuntimeState): void {
    // A status callback may abandon the run. Pausing the same entered
    // encounter still warrants its milestone, without scheduling gameplay.
    if (
      this.destroyed ||
      this.state !== expectedState ||
      (this.state.phase !== "playing" && this.state.phase !== "paused")
    )
      return;

    this.emitEvent(
      Object.freeze({
        type: "wave-started",
        waveNumber: this.currentEncounterNumber,
        ...(this.state.waveSchedule === null
          ? { encounterKind: "boss" as const }
          : {}),
      }),
    );
  }

  private emitEvent(event: GameEvent): void {
    this.onEvent?.(event);
  }

  private resetInput(): void {
    this.pendingWeaponSelection = null;
    this.pendingDash = null;
    this.state.movementIntent = ZERO_MOVEMENT_INTENT;
    this.input?.reset();
  }

  private emitStatusIfChanged(): void {
    if (!this.onStatusChange) return;

    const maximumHealth = getEffectiveMaximumHealth(
      this.state.player.maximumHealth,
      this.state.upgrades,
    );
    const { gunMagazine, shotgunMagazine, selectedWeapon } = this.state;
    const isGunReloading = gunMagazine.reloadAtSeconds !== null;
    const isShotgunReloading = shotgunMagazine.reloadAtSeconds !== null;
    const dashReady = this.dashReady;
    const previous = this.lastStatusSnapshot;
    if (
      previous?.phase === this.state.phase &&
      previous.waveNumber === this.currentEncounterNumber &&
      previous.currentHealth === this.state.player.currentHealth &&
      previous.maximumHealth === maximumHealth &&
      previous.killCount === this.state.killCount &&
      previous.selectedWeapon === selectedWeapon &&
      previous.gunAmmo.rounds === gunMagazine.rounds &&
      previous.gunAmmo.isReloading === isGunReloading &&
      previous.shotgunAmmo.rounds === shotgunMagazine.rounds &&
      previous.shotgunAmmo.isReloading === isShotgunReloading &&
      previous.dashReady === dashReady
    ) {
      return;
    }

    const snapshot: GameStatusSnapshot = Object.freeze({
      phase: this.state.phase,
      waveNumber: this.currentEncounterNumber,
      currentHealth: this.state.player.currentHealth,
      maximumHealth,
      killCount: this.state.killCount,
      selectedWeapon,
      dashReady,
      gunAmmo: Object.freeze({
        rounds: gunMagazine.rounds,
        capacity: GUN_DEFINITION.magazineCapacity,
        isReloading: isGunReloading,
      }),
      shotgunAmmo: Object.freeze({
        rounds: shotgunMagazine.rounds,
        capacity: SHOTGUN_DEFINITION.magazineCapacity,
        isReloading: isShotgunReloading,
      }),
    });
    this.lastStatusSnapshot = snapshot;
    this.onStatusChange(snapshot);
  }

  private get dashReady(): boolean {
    return (
      this.state.activeDash === null &&
      this.state.dashReadyAtSeconds - this.state.simulationTimeSeconds <=
        DASH_RECHARGE_EPSILON_SECONDS
    );
  }

  private get currentEncounterNumber(): number {
    return (
      this.state.waveSchedule?.currentWaveNumber ??
      PROVISIONAL_RUN_DEFINITION.normalWaves.length +
        (this.state.bossEntryPending ? 0 : 1)
    );
  }
}
