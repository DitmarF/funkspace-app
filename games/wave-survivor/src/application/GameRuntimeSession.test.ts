import { describe, expect, it, vi } from "vitest";
import type { MovementInputPort } from "../domain/MovementInputPort.js";
import type { RandomSource } from "../domain/RandomSource.js";
import type {
  GamePresentationPort,
  GameRenderSnapshot,
} from "../domain/GamePresentationPort.js";
import { createBounds, VISIBLE_ARENA_BOUNDS } from "../domain/arena/index.js";
import {
  createWorldDefinition,
  PROTOTYPE_WORLD,
} from "../domain/arena/WorldDefinition.js";
import {
  calculateLogicalViewSize,
  createCenteredView,
  worldToView,
  type LogicalViewSize,
} from "../domain/arena/WorldView.js";
import {
  GUN_DEFINITION,
  PROVISIONAL_PLAYER_INVULNERABILITY_DURATION_SECONDS,
} from "../domain/combat/index.js";
import {
  BASIC_ENEMY_DEFINITION,
  createBasicEnemyState,
  PROVISIONAL_ENEMY_DYING_DURATION_SECONDS,
  type EnemyPhase,
} from "../domain/enemies/index.js";
import {
  doesCircleIntersectBounds,
  type LogicalPosition,
} from "../domain/geometry/index.js";
import {
  createMovementIntent,
  ZERO_MOVEMENT_INTENT,
  type MovementIntent,
} from "../domain/movement/index.js";
import {
  createProjectileState,
  PROJECTILE_DESPAWN_MARGIN,
} from "../domain/projectiles/index.js";
import {
  calculateEnemySpawnOffset,
  DESPAWN_EXTRA_MARGIN,
  ENTRY_LEAD_SECONDS,
  expandBoundsByOffset,
  MAX_SPAWN_ATTEMPTS,
} from "../domain/spawning/index.js";
import {
  createInitialRuntimeState,
  type RuntimeState,
} from "../domain/state/index.js";
import { createRunUpgradeState } from "../domain/upgrades/index.js";
import {
  createSpawnGroup,
  createWaveDefinition,
  createWaveScheduleProgress,
  isWaveComplete,
  PROVISIONAL_EPIC_5_WAVES,
} from "../domain/waves/index.js";
import { FIXED_SIMULATION_STEP_SECONDS } from "../infrastructure/loop/FixedStepLoop.js";
import { SeededRandomSource } from "../infrastructure/random/SeededRandomSource.js";
import { GameRuntimeSession } from "./GameRuntimeSession.js";

const SPAWN_BOUNDS = expandBoundsByOffset(
  VISIBLE_ARENA_BOUNDS,
  calculateEnemySpawnOffset(
    BASIC_ENEMY_DEFINITION.collisionRadius,
    BASIC_ENEMY_DEFINITION.movementSpeedUnitsPerSecond,
    ENTRY_LEAD_SECONDS,
  ),
);
const TOP_CENTER_DISTANCE = SPAWN_BOUNDS.width / 2;
const BOTTOM_CENTER_DISTANCE =
  SPAWN_BOUNDS.width + SPAWN_BOUNDS.height + SPAWN_BOUNDS.width / 2;
const DESPAWN_BOUNDS = expandBoundsByOffset(
  PROTOTYPE_WORLD.bounds,
  DESPAWN_EXTRA_MARGIN,
);
const PROJECTILE_DESPAWN_BOUNDS = expandBoundsByOffset(
  PROTOTYPE_WORLD.bounds,
  PROJECTILE_DESPAWN_MARGIN,
);
const FIRST_WAVE_GROUP = PROVISIONAL_EPIC_5_WAVES[0]!.groups[0]!;
const FIRST_WAVE_FIRST_SPAWN_SECONDS = FIRST_WAVE_GROUP.startOffsetSeconds;
const FIRST_WAVE_SPAWN_INTERVAL_SECONDS = FIRST_WAVE_GROUP.intervalSeconds;

class ControlledMovementInput implements MovementInputPort {
  movementIntent: MovementIntent = ZERO_MOVEMENT_INTENT;
  resetCount = 0;

  readMovementIntent(): MovementIntent {
    return this.movementIntent;
  }

  reset(): void {
    this.movementIntent = ZERO_MOVEMENT_INTENT;
    this.resetCount += 1;
  }

  destroy(): void {
    this.reset();
  }
}

class SequenceRandomSource implements RandomSource {
  readonly calls: Array<readonly [number, number]> = [];
  resetCount = 0;
  private index = 0;

  constructor(private readonly values: readonly number[]) {}

  nextFloat(minInclusive: number, maxExclusive: number): number {
    this.calls.push([minInclusive, maxExclusive]);
    const value = this.values[Math.min(this.index, this.values.length - 1)];
    this.index += 1;

    if (value === undefined || value < minInclusive || value >= maxExclusive) {
      throw new RangeError(
        "Controlled random value is outside the requested range.",
      );
    }

    return value;
  }

  reset(): void {
    this.index = 0;
    this.resetCount += 1;
  }
}

function createSession(
  state: RuntimeState,
  spawnRandomSource: RandomSource,
  input = new ControlledMovementInput(),
  upgradeRandomSource: RandomSource = new SeededRandomSource(2),
) {
  const session = new GameRuntimeSession(
    state,
    input,
    null,
    spawnRandomSource,
    upgradeRandomSource,
  );
  session.start();

  return { input, session };
}

function readOwnedRuntimeState(session: GameRuntimeSession): RuntimeState {
  return (session as unknown as { readonly state: RuntimeState }).state;
}

function readCurrentWaveCompletion(session: GameRuntimeSession): boolean {
  const state = readOwnedRuntimeState(session);
  return isWaveComplete(state.waveSchedule!, state.enemies);
}

function createExpectedPlayingState(): RuntimeState {
  const state = createInitialRuntimeState();
  state.phase = "playing";
  return state;
}

function exhaustWaveSchedule(state: RuntimeState): void {
  state.waveSchedule!.nextScheduledSpawnIndex =
    state.waveSchedule!.requests.length;
}

function configureTestWave(
  state: RuntimeState,
  maxActiveEnemies: number,
  startOffsetSeconds = 0.5,
  count = 4,
  intervalSeconds = 1,
): void {
  state.waveSchedule = createWaveScheduleProgress(
    1,
    createWaveDefinition({
      groups: [
        createSpawnGroup({
          startOffsetSeconds,
          enemyId: "basic",
          count,
          intervalSeconds,
          pattern: "random-perimeter",
        }),
      ],
      maxActiveEnemies,
    }),
  );
}

/** Keep unrelated behavior tests in a live wave without releasing a spawn. */
function configureNonDueTestWave(state: RuntimeState): void {
  configureTestWave(state, 4, 10_000, 1, 0);
}

function addEnemy(
  state: RuntimeState,
  id: number,
  position: Readonly<LogicalPosition>,
  phase: EnemyPhase,
): void {
  const enemy = createBasicEnemyState(id, position);
  enemy.phase = phase;
  if (phase === "dying") enemy.removeAtSimulationSeconds = 100;
  state.enemies.push(enemy);
  state.nextEnemyId = Math.max(state.nextEnemyId, id + 1);
}

function addProjectile(
  state: RuntimeState,
  id: number,
  position: Readonly<LogicalPosition>,
): void {
  state.projectiles.push(
    createProjectileState(
      id,
      position,
      { x: position.x + 1, y: position.y },
      GUN_DEFINITION,
    ),
  );
  state.nextProjectileId = Math.max(state.nextProjectileId, id + 1);
}

describe("GameRuntimeSession world movement", () => {
  it("keeps fixed-tick movement, contact and time identical across logical views", () => {
    const ticks = 100;
    const contactTick = 12;
    const deltaSeconds = FIXED_SIMULATION_STEP_SECONDS;
    const { x: startX, y: startY } = PROTOTYPE_WORLD.playerStart;
    const contactDistance =
      PROTOTYPE_WORLD.playerCollisionRadius +
      BASIC_ENEMY_DEFINITION.collisionRadius;
    const enemyX = startX + 24 + contactDistance;

    function runTrace(availableAspect: number): GameRenderSnapshot[] {
      const state = createInitialRuntimeState();
      configureNonDueTestWave(state);
      state.nextAttackAtSeconds = 10;
      const enemy = createBasicEnemyState(state.nextEnemyId, {
        x: enemyX,
        y: startY,
      });
      state.enemies.push({
        ...enemy,
        phase: "active",
        movementSpeedUnitsPerSecond: 0,
      });
      state.nextEnemyId += 1;
      const input = new ControlledMovementInput();
      input.movementIntent = createMovementIntent(1, 0);
      const size = calculateLogicalViewSize(state.world.view, availableAspect);
      const snapshots: GameRenderSnapshot[] = [];
      const session = new GameRuntimeSession(
        state,
        input,
        {
          render(snapshot) {
            const player = { x: snapshot.playerX, y: snapshot.playerY };
            const view = createCenteredView(player, size);
            const centeredPlayer = worldToView(player, view);
            expect(centeredPlayer.x).toBeCloseTo(size.width / 2);
            expect(centeredPlayer.y).toBeCloseTo(size.height / 2);
            snapshots.push(snapshot);
          },
          setTheme: () => {},
          destroy: () => {},
        },
        new SeededRandomSource(42),
        new SeededRandomSource(84),
      );
      session.start();
      for (let tick = 0; tick < ticks; tick += 1) {
        session.fixedUpdate(deltaSeconds);
        session.render();
      }
      return snapshots;
    }

    const portrait = runTrace(9 / 16);
    expect(runTrace(16 / 9)).toEqual(portrait);
    expect(runTrace(32 / 9)).toEqual(portrait);

    const end = portrait[ticks - 1]!;
    const displacement = end.playerX - startX;
    expect(displacement).toBe(200);
    expect(end.playerY).toBe(startY);
    expect(end.simulationTimeSeconds).toBeCloseTo(ticks * deltaSeconds);
    expect(displacement / end.simulationTimeSeconds).toBeCloseTo(120);

    const beforeContact = portrait[contactTick - 2]!;
    const atContact = portrait[contactTick - 1]!;
    expect(beforeContact.enemies[0]!.x - beforeContact.playerX).toBe(
      contactDistance + 2,
    );
    expect(beforeContact.playerCurrentHealth).toBe(3);
    expect(atContact.enemies[0]!.x - atContact.playerX).toBe(contactDistance);
    expect(atContact.playerCurrentHealth).toBe(2);
  });
});

describe("GameRuntimeSession loss transition", () => {
  it("enters lost once after lethal contact and freezes all progression", () => {
    const state = createInitialRuntimeState();
    state.player.currentHealth = 1;
    state.nextAttackAtSeconds = 100;
    exhaustWaveSchedule(state);
    addEnemy(state, 1, state.player.position, "active");
    const input = new ControlledMovementInput();
    input.movementIntent = createMovementIntent(1, 0);
    const { session } = createSession(
      state,
      new SequenceRandomSource([BOTTOM_CENTER_DISTANCE]),
      input,
    );

    session.fixedUpdate(0.01);

    expect(state.phase).toBe("lost");
    expect(state.player.currentHealth).toBe(0);
    expect(state.movementIntent).toBe(ZERO_MOVEMENT_INTENT);
    expect(input.movementIntent).toBe(ZERO_MOVEMENT_INTENT);
    expect(input.resetCount).toBe(1);
    expect(state.simulationTimeSeconds).toBe(0.01);

    const frozenState = structuredClone(state);
    input.movementIntent = createMovementIntent(0, 1);
    session.fixedUpdate(10);
    session.fixedUpdate(10);

    expect(state).toEqual(frozenState);
    expect(input.resetCount).toBe(1);
    expect(session.pause()).toBe(false);
    expect(session.resume()).toBe(false);
    expect(state).toEqual(frozenState);
  });

  it("transitions a pre-defeated player before moving or spawning", () => {
    const state = createInitialRuntimeState();
    state.player.currentHealth = 0;
    const input = new ControlledMovementInput();
    input.movementIntent = createMovementIntent(1, 0);
    const { session } = createSession(
      state,
      new SequenceRandomSource([BOTTOM_CENTER_DISTANCE]),
      input,
    );

    session.fixedUpdate(1);

    expect(state).toMatchObject({
      phase: "lost",
      simulationTimeSeconds: 0,
      enemies: [],
    });
    expect(state.player.position).toEqual({ x: 180, y: 320 });
    expect(input.resetCount).toBe(1);
  });

  it("renders the final lost snapshot and restarts through fresh state", () => {
    const state = createInitialRuntimeState();
    state.player.currentHealth = 0;
    const snapshots: GameRenderSnapshot[] = [];
    const presentation: GamePresentationPort = {
      render: (snapshot) => snapshots.push(snapshot),
      setTheme: () => {},
      destroy: () => {},
    };
    const session = new GameRuntimeSession(
      state,
      new ControlledMovementInput(),
      presentation,
      new SequenceRandomSource([BOTTOM_CENTER_DISTANCE]),
      new SeededRandomSource(2),
    );
    session.start();
    session.fixedUpdate(0.01);
    session.render();

    const lostSnapshot = snapshots.at(-1);
    expect(lostSnapshot).toMatchObject({
      phase: "lost",
      simulationTimeSeconds: 0,
    });
    expect(Object.isFrozen(lostSnapshot)).toBe(true);
    expect(Object.isFrozen(lostSnapshot?.enemies)).toBe(true);
    expect(Object.isFrozen(lostSnapshot?.projectiles)).toBe(true);

    session.restart();

    expect(session.phase).toBe("playing");
    session.render();
    expect(snapshots.at(-1)).toMatchObject({
      phase: "playing",
      simulationTimeSeconds: 0,
      enemies: [],
      projectiles: [],
    });
  });
});

describe("GameRuntimeSession complete restart reset", () => {
  it("replays from the configured start with the same shifted world", () => {
    const world = createWorldDefinition({
      ...PROTOTYPE_WORLD,
      bounds: createBounds(-800, -300, 400, 400),
      playerStart: { x: -780, y: 40 },
    });
    const state = createInitialRuntimeState(world);
    const { session, input } = createSession(state, new SeededRandomSource(42));

    expect(state.player.position).toEqual({ x: -780, y: 40 });
    input.movementIntent = createMovementIntent(-1, 0);
    session.fixedUpdate(0.1);
    expect(state.player.position).toEqual({ x: -788, y: 40 });

    session.restart();

    const replay = readOwnedRuntimeState(session);
    expect(replay.world).toBe(world);
    expect(replay.player.position).toEqual({ x: -780, y: 40 });
    expect(replay.simulationTimeSeconds).toBe(0);
    expect(input.movementIntent).toBe(ZERO_MOVEMENT_INTENT);
    input.movementIntent = createMovementIntent(-1, 0);
    session.fixedUpdate(0.1);
    expect(replay.player.position).toEqual(state.player.position);
  });

  it("replaces every transient field from the initial-state source", () => {
    const input = new ControlledMovementInput();
    const randomSource = new SequenceRandomSource([BOTTOM_CENTER_DISTANCE]);
    const { session } = createSession(
      createInitialRuntimeState(),
      randomSource,
      input,
    );

    for (let runNumber = 1; runNumber <= 3; runNumber += 1) {
      const progressedState = readOwnedRuntimeState(session);
      progressedState.phase = runNumber === 1 ? "playing" : "lost";
      progressedState.simulationTimeSeconds = 90 + runNumber;
      progressedState.movementIntent = createMovementIntent(1, 0);
      progressedState.player.position = { x: 24, y: 48 };
      progressedState.player.collisionRadius = 99;
      progressedState.player.currentHealth = 0;
      progressedState.player.invulnerableUntilSeconds = 100;
      addEnemy(progressedState, 8, { x: 12, y: 12 }, "dying");
      progressedState.enemies[0]!.removeAtSimulationSeconds = 100;
      progressedState.nextEnemyId = 9;
      progressedState.waveSchedule!.elapsedSeconds = 99;
      progressedState.waveSchedule!.nextScheduledSpawnIndex = 3;
      addProjectile(progressedState, 7, { x: 50, y: 50 });
      progressedState.nextProjectileId = 8;
      progressedState.nextAttackAtSeconds = 99;
      progressedState.killCount = 7;
      input.movementIntent = createMovementIntent(0, 1);

      session.restart();

      const restartedState = readOwnedRuntimeState(session);
      expect(restartedState).toEqual(createExpectedPlayingState());
      expect(restartedState).not.toBe(progressedState);
      expect(restartedState.player).not.toBe(progressedState.player);
      expect(restartedState.enemies).not.toBe(progressedState.enemies);
      expect(restartedState.projectiles).not.toBe(progressedState.projectiles);
      expect(input.movementIntent).toBe(ZERO_MOVEMENT_INTENT);
      expect(input.resetCount).toBe(runNumber);
      expect(randomSource.resetCount).toBe(runNumber);
    }
  });

  it("replays the same complete runtime state across three runs", () => {
    const input = new ControlledMovementInput();
    const session = new GameRuntimeSession(
      createInitialRuntimeState(),
      input,
      null,
      new SeededRandomSource(42),
      new SeededRandomSource(84),
    );
    const steps = [
      [createMovementIntent(-1, 0), FIRST_WAVE_FIRST_SPAWN_SECONDS],
      [createMovementIntent(0, 1), FIRST_WAVE_SPAWN_INTERVAL_SECONDS],
      [createMovementIntent(1, 0), FIRST_WAVE_SPAWN_INTERVAL_SECONDS],
    ] as const;
    const completedRuns: RuntimeState[] = [];
    session.start();

    for (let runNumber = 0; runNumber < 3; runNumber += 1) {
      for (const [intent, deltaSeconds] of steps) {
        input.movementIntent = intent;
        session.fixedUpdate(deltaSeconds);
      }
      const state = readOwnedRuntimeState(session);
      input.movementIntent = ZERO_MOVEMENT_INTENT;
      for (let tick = 0; tick < 120 && state.killCount === 0; tick += 1) {
        session.fixedUpdate(FIXED_SIMULATION_STEP_SECONDS);
      }
      completedRuns.push(structuredClone(state));
      if (runNumber < 2) session.restart();
    }

    expect(completedRuns[1]).toEqual(completedRuns[0]);
    expect(completedRuns[2]).toEqual(completedRuns[0]);
    expect(completedRuns[0]).toMatchObject({
      phase: "playing",
      player: {
        maximumHealth: 3,
        currentHealth: 3,
        invulnerableUntilSeconds: 0,
      },
      nextEnemyId: 3,
      nextProjectileId: 2,
      killCount: 1,
    });
    expect(completedRuns[0]?.enemies.map((enemy) => enemy.id)).toEqual([1, 2]);
    expect(
      completedRuns[0]?.enemies.filter(({ phase }) => phase === "dying"),
    ).toHaveLength(1);
    expect(completedRuns[0]?.projectiles).toEqual([]);
  });
});

describe("GameRuntimeSession enemy spawning and pursuit", () => {
  it("moves the player before validating a due candidate", () => {
    const state = createInitialRuntimeState();
    state.player.position = { x: 180, y: 30 };
    const randomSource = new SequenceRandomSource([TOP_CENTER_DISTANCE]);
    const { input, session } = createSession(state, randomSource);
    input.movementIntent = createMovementIntent(0, -1);

    session.fixedUpdate(FIRST_WAVE_FIRST_SPAWN_SECONDS);

    expect(state.player.position).toEqual({ x: 180, y: -30 });
    expect(state.enemies).toEqual([]);
    expect(randomSource.calls).toHaveLength(MAX_SPAWN_ATTEMPTS);
  });

  it("leaves a request pending after failed bounded attempts", () => {
    const state = createInitialRuntimeState();
    state.player.position = { x: 180, y: -30 };
    const randomSource = new SequenceRandomSource([
      ...Array.from({ length: MAX_SPAWN_ATTEMPTS }, () => TOP_CENTER_DISTANCE),
      BOTTOM_CENTER_DISTANCE,
    ]);
    const { session } = createSession(state, randomSource);

    session.fixedUpdate(FIRST_WAVE_FIRST_SPAWN_SECONDS);

    expect(state.enemies).toEqual([]);
    expect(state.waveSchedule!.nextScheduledSpawnIndex).toBe(0);
    expect(randomSource.calls).toHaveLength(MAX_SPAWN_ATTEMPTS);

    session.fixedUpdate(0.01);
    expect(state.enemies).toHaveLength(1);
    expect(state.waveSchedule!.nextScheduledSpawnIndex).toBe(1);
    expect(randomSource.calls).toHaveLength(MAX_SPAWN_ATTEMPTS + 1);
  });

  it("freezes wave time at capacity while movement and combat continue", () => {
    const state = createInitialRuntimeState();
    configureTestWave(state, 1);
    addEnemy(state, 1, { x: 180, y: 200 }, "active");
    const randomSource = new SequenceRandomSource([BOTTOM_CENTER_DISTANCE]);
    const { session } = createSession(state, randomSource);

    session.fixedUpdate(0.1);

    expect(state.simulationTimeSeconds).toBe(0.1);
    expect(state.waveSchedule!.elapsedSeconds).toBe(0);
    expect(state.waveSchedule!.nextScheduledSpawnIndex).toBe(0);
    expect(state.enemies[0]?.position).toEqual({ x: 180, y: 207.2 });
    expect(state.projectiles).toHaveLength(1);
    expect(randomSource.calls).toHaveLength(0);
  });

  it("preserves a pending request through several capped updates", () => {
    const state = createInitialRuntimeState();
    configureTestWave(state, 1);
    state.nextAttackAtSeconds = 100;
    addEnemy(state, 1, { x: -66, y: 100 }, "entering");
    const randomSource = new SequenceRandomSource([BOTTOM_CENTER_DISTANCE]);
    const { session } = createSession(state, randomSource);

    session.fixedUpdate(0.25);
    session.fixedUpdate(0.25);
    session.fixedUpdate(0.25);

    expect(state.simulationTimeSeconds).toBe(0.75);
    expect(state.waveSchedule!.elapsedSeconds).toBe(0);
    expect(state.waveSchedule!.nextScheduledSpawnIndex).toBe(0);
    expect(randomSource.calls).toHaveLength(0);
  });

  it("reopens capacity when an enemy becomes dying", () => {
    const state = createInitialRuntimeState();
    configureTestWave(state, 1, 0.1, 2, 0.1);
    state.nextAttackAtSeconds = 100;
    addEnemy(state, 1, { x: 180, y: 200 }, "active");
    state.enemies[0]!.currentHealth = 0;
    const randomSource = new SequenceRandomSource([BOTTOM_CENTER_DISTANCE]);
    const { session } = createSession(state, randomSource);

    session.fixedUpdate(0.1);

    expect(state.enemies.map((enemy) => enemy.phase)).toEqual([
      "dying",
      "entering",
    ]);
    expect(state.waveSchedule!.elapsedSeconds).toBe(0.1);
    expect(state.waveSchedule!.nextScheduledSpawnIndex).toBe(1);
    expect(randomSource.calls).toHaveLength(1);
  });

  it("reopens after removal without bursting overdue requests", () => {
    const state = createInitialRuntimeState();
    configureTestWave(state, 1, 0.1, 3, 0.1);
    state.nextAttackAtSeconds = 100;
    addEnemy(state, 1, { x: -66, y: 100 }, "entering");
    const randomSource = new SequenceRandomSource([BOTTOM_CENTER_DISTANCE]);
    const { session } = createSession(state, randomSource);

    session.fixedUpdate(0.5);
    expect(state.waveSchedule!.elapsedSeconds).toBe(0);

    state.enemies = [];
    session.fixedUpdate(0.5);

    expect(state.enemies).toHaveLength(1);
    expect(state.waveSchedule!.elapsedSeconds).toBe(0.5);
    expect(state.waveSchedule!.nextScheduledSpawnIndex).toBe(1);

    session.fixedUpdate(0.5);
    expect(state.waveSchedule!.elapsedSeconds).toBe(0.5);
    expect(state.waveSchedule!.nextScheduledSpawnIndex).toBe(1);

    state.enemies = [];
    session.fixedUpdate(0.01);

    expect(state.enemies).toHaveLength(1);
    expect(state.waveSchedule!.nextScheduledSpawnIndex).toBe(2);
    expect(randomSource.calls).toHaveLength(2);
  });

  it("replays an impossible corner spawn, cap delay and later single acceptance", () => {
    function runCornerTrace() {
      const world = createWorldDefinition({
        ...PROTOTYPE_WORLD,
        bounds: createBounds(-540, -400, 240, 360),
        playerStart: { x: -528, y: -388 },
      });
      const state = createInitialRuntimeState(world);
      configureTestWave(state, 1, 0.5, 2, 0.1);
      state.nextAttackAtSeconds = 100;
      addEnemy(state, 1, { x: -350, y: -200 }, "active");
      const wave = state.waveSchedule!;
      const portrait = calculateLogicalViewSize(world.view, 9 / 16);
      const landscape = calculateLogicalViewSize(world.view, 16 / 9);
      let size = portrait;
      const readLogicalViewSize = vi.fn(() => size);
      const input = new ControlledMovementInput();
      const randomSource = new SeededRandomSource(42);
      const sample = vi.spyOn(randomSource, "nextFloat");
      const session = new GameRuntimeSession(
        state,
        input,
        {
          render: () => {},
          setTheme: () => {},
          destroy: () => {},
          readLogicalViewSize,
        },
        randomSource,
        new SeededRandomSource(84),
      );
      session.start();
      let capBlockedTicks = 0;
      let rejectedAttempts = 0;
      let rejectedSamples = 0;
      const step = (deltaSeconds: number) => {
        const waveTime = wave.elapsedSeconds;
        const index = wave.nextScheduledSpawnIndex;
        const sampleCount = sample.mock.calls.length;
        session.fixedUpdate(deltaSeconds);
        const sampled = sample.mock.calls.length - sampleCount;
        if (wave.elapsedSeconds === waveTime) capBlockedTicks += 1;
        if (sampled > 0 && wave.nextScheduledSpawnIndex === index) {
          rejectedAttempts += 1;
          rejectedSamples += sampled;
        }
      };

      // The occupied slot freezes the wave clock on these two attempt ticks.
      input.movementIntent = createMovementIntent(-1, -1);
      step(0.25);
      step(0.25);
      expect(state.player.position).toEqual(world.playerStart);
      expect(wave.elapsedSeconds).toBe(0);
      expect(state.simulationTimeSeconds).toBe(0.5);
      expect(sample).not.toHaveBeenCalled();

      state.enemies = [];
      input.movementIntent = ZERO_MOVEMENT_INTENT;
      const pending = wave.requests[0]!;
      step(0.5);

      expect(wave.elapsedSeconds).toBe(pending.scheduledAtSeconds);
      expect(wave.nextScheduledSpawnIndex).toBe(0);
      expect(wave.requests[wave.nextScheduledSpawnIndex]).toBe(pending);
      expect(state.enemies).toEqual([]);
      expect(state.nextEnemyId).toBe(2);
      expect(sample).toHaveBeenCalledTimes(MAX_SPAWN_ATTEMPTS);

      size = landscape;
      session.render();
      expect(state.simulationTimeSeconds).toBe(1);
      expect(wave.nextScheduledSpawnIndex).toBe(0);
      expect(sample).toHaveBeenCalledTimes(MAX_SPAWN_ATTEMPTS);

      input.movementIntent = createMovementIntent(0.5, 0);
      step(0.125);
      const acceptedAt = state.simulationTimeSeconds;
      const accepted = state.enemies[0]!;
      expect(state.enemies).toHaveLength(1);
      expect(accepted).toMatchObject({
        id: 2,
        kind: "basic",
        phase: "entering",
        entryReadyAtSeconds: acceptedAt + ENTRY_LEAD_SECONDS,
      });
      expect(wave.nextScheduledSpawnIndex).toBe(1);
      expect(state.nextEnemyId).toBe(3);
      expect(sample).toHaveBeenCalledTimes(MAX_SPAWN_ATTEMPTS + 1);

      size = portrait;
      const revealed = createCenteredView(state.player.position, size);
      expect(
        doesCircleIntersectBounds(
          accepted.position,
          accepted.collisionRadius,
          revealed,
        ),
      ).toBe(true);
      step(0.125);
      expect(state.enemies[0]).toBe(accepted);
      expect(accepted.phase).toBe("entering");
      expect(state.nextEnemyId).toBe(3);
      expect(wave.elapsedSeconds).toBe(0.625);
      expect(wave.nextScheduledSpawnIndex).toBe(1);
      expect(sample).toHaveBeenCalledTimes(MAX_SPAWN_ATTEMPTS + 1);
      expect(readLogicalViewSize).toHaveBeenCalledTimes(5);

      return {
        scheduledAtOnWaveClock: pending.scheduledAtSeconds,
        acceptedAtOnAttemptClock: acceptedAt,
        capBlockedTicks,
        rejectedAttempts,
        rejectedSamples,
        enemy: accepted,
        wave,
        draws: sample.mock.results.map(({ value }) => value),
      };
    }

    const first = runCornerTrace();
    expect(first).toMatchObject({
      scheduledAtOnWaveClock: 0.5,
      acceptedAtOnAttemptClock: 1.125,
      capBlockedTicks: 3,
      rejectedAttempts: 1,
      rejectedSamples: 12,
    });
    expect(runCornerTrace()).toEqual(first);
  });

  it("releases at most one successful request per fixed update", () => {
    const state = createInitialRuntimeState();
    const tiedWave = createWaveDefinition({
      groups: [
        createSpawnGroup({
          startOffsetSeconds: 0.5,
          enemyId: "basic",
          count: 1,
          intervalSeconds: 0,
          pattern: "random-perimeter",
        }),
        createSpawnGroup({
          startOffsetSeconds: 0.5,
          enemyId: "basic",
          count: 1,
          intervalSeconds: 0,
          pattern: "random-perimeter",
        }),
      ],
      maxActiveEnemies: 2,
    });
    state.waveSchedule = createWaveScheduleProgress(1, tiedWave);
    const randomSource = new SequenceRandomSource([BOTTOM_CENTER_DISTANCE]);
    const { session } = createSession(state, randomSource);

    session.fixedUpdate(0.5);

    expect(state.enemies.map((enemy) => enemy.id)).toEqual([1]);
    expect(state.waveSchedule!.nextScheduledSpawnIndex).toBe(1);

    session.fixedUpdate(0.01);

    expect(state.enemies.map((enemy) => enemy.id)).toEqual([1, 2]);
    expect(state.waveSchedule!.nextScheduledSpawnIndex).toBe(2);
  });

  it("retains overdue finite requests instead of creating a same-update burst", () => {
    const state = createInitialRuntimeState();
    const randomSource = new SequenceRandomSource([BOTTOM_CENTER_DISTANCE]);
    const { session } = createSession(state, randomSource);

    session.fixedUpdate(10);

    expect(state.enemies).toHaveLength(1);
    expect(state.nextEnemyId).toBe(2);
    expect(randomSource.calls).toHaveLength(1);
    expect(state.waveSchedule!.elapsedSeconds).toBe(10);
    expect(state.waveSchedule!.nextScheduledSpawnIndex).toBe(1);
  });

  it("moves a newly spawned enemy during the same fixed update", () => {
    const state = createInitialRuntimeState();
    const randomSource = new SequenceRandomSource([BOTTOM_CENTER_DISTANCE]);
    const { session } = createSession(state, randomSource);

    session.fixedUpdate(FIRST_WAVE_FIRST_SPAWN_SECONDS);

    expect(state.enemies).toHaveLength(1);
    expect(state.enemies[0]?.position).toEqual({ x: 180, y: 670 });
    expect(state.enemies[0]?.phase).toBe("entering");
  });

  it("stops spawning after a finite test schedule is exhausted", () => {
    const state = createInitialRuntimeState();
    configureTestWave(state, 4);
    const spawnCount = state.waveSchedule!.requests.length;
    state.nextAttackAtSeconds = 100;
    const randomSource = new SequenceRandomSource([BOTTOM_CENTER_DISTANCE]);
    const { session } = createSession(state, randomSource);

    session.fixedUpdate(FIRST_WAVE_FIRST_SPAWN_SECONDS);
    for (let spawnIndex = 1; spawnIndex < spawnCount; spawnIndex += 1) {
      session.fixedUpdate(FIRST_WAVE_SPAWN_INTERVAL_SECONDS);
    }

    expect(state.enemies).toHaveLength(spawnCount);
    expect(state.waveSchedule!.nextScheduledSpawnIndex).toBe(
      state.waveSchedule!.requests.length,
    );

    state.enemies = [];
    session.fixedUpdate(10);
    session.fixedUpdate(10);

    expect(state.enemies).toEqual([]);
    expect(randomSource.calls).toHaveLength(spawnCount);
  });

  it("pursues the player's newly updated position", () => {
    const state = createInitialRuntimeState();
    state.player.position = { x: 100, y: 100 };
    configureNonDueTestWave(state);
    state.nextAttackAtSeconds = 100;
    state.enemies.push(createBasicEnemyState(1, { x: 0, y: 0 }));
    state.nextEnemyId = 2;
    const randomSource = new SequenceRandomSource([BOTTOM_CENTER_DISTANCE]);
    const { input, session } = createSession(state, randomSource);
    input.movementIntent = createMovementIntent(1, 0);

    session.fixedUpdate(0.5);

    const targetDistance = Math.hypot(160, 100);
    expect(state.player.position).toEqual({ x: 160, y: 100 });
    expect(state.enemies[0]?.position.x).toBeCloseTo(
      (160 / targetDistance) * 36,
    );
    expect(state.enemies[0]?.position.y).toBeCloseTo(
      (100 / targetDistance) * 36,
    );
  });

  it("activates a warned entrant when pursuit reaches the awareness rectangle", () => {
    const state = createInitialRuntimeState();
    exhaustWaveSchedule(state);
    state.enemies.push(createBasicEnemyState(1, { x: -20, y: 320 }));
    state.nextEnemyId = 2;
    const randomSource = new SequenceRandomSource([BOTTOM_CENTER_DISTANCE]);
    const { session } = createSession(state, randomSource);

    session.fixedUpdate(0.125);

    expect(state.enemies[0]?.position).toEqual({ x: -11, y: 320 });
    expect(state.enemies[0]?.phase).toBe("active");
  });

  it("keeps a visible entrant harmless until the warning lead elapses", () => {
    const state = createInitialRuntimeState();
    configureNonDueTestWave(state);
    state.nextAttackAtSeconds = 100;
    const enemy = createBasicEnemyState(
      1,
      { x: 200, y: 320 },
      ENTRY_LEAD_SECONDS,
    );
    state.enemies.push(enemy);
    state.nextEnemyId = 2;
    const { session } = createSession(state, new SeededRandomSource(42));

    session.fixedUpdate(0.5);
    expect(enemy.phase).toBe("entering");
    expect(state.player.currentHealth).toBe(3);

    session.fixedUpdate(0.25);
    expect(enemy.phase).toBe("active");
    expect(state.player.currentHealth).toBe(2);
  });

  it("keeps an active enemy's identity, health and cap slot through a pan and scores its death once", () => {
    const state = createInitialRuntimeState();
    configureTestWave(state, 1, 100, 1, 0);
    state.nextAttackAtSeconds = 100;
    const enemy = {
      ...createBasicEnemyState(1, { x: 320, y: 320 }),
      phase: "active" as const,
      movementSpeedUnitsPerSecond: 0,
    };
    state.enemies.push(enemy);
    state.nextEnemyId = 2;
    const randomSource = new SequenceRandomSource([BOTTOM_CENTER_DISTANCE]);
    const { input, session } = createSession(state, randomSource);
    const size = calculateLogicalViewSize(state.world.view, 9 / 16);
    const isEnemyVisible = () =>
      doesCircleIntersectBounds(
        enemy.position,
        enemy.collisionRadius,
        createCenteredView(state.player.position, size),
      );
    const initialHealth = enemy.currentHealth;
    expect(isEnemyVisible()).toBe(true);

    input.movementIntent = createMovementIntent(-1, 0);
    session.fixedUpdate(1);
    expect(isEnemyVisible()).toBe(false);
    expect(state.enemies[0]).toBe(enemy);
    expect(state.waveSchedule!.elapsedSeconds).toBe(0);
    expect(randomSource.calls).toHaveLength(0);

    input.movementIntent = createMovementIntent(1, 0);
    session.fixedUpdate(1);
    expect(isEnemyVisible()).toBe(true);
    expect(state.enemies[0]).toBe(enemy);
    expect(enemy).toMatchObject({
      id: 1,
      phase: "active",
      currentHealth: initialHealth,
    });

    enemy.currentHealth = 0;
    input.movementIntent = createMovementIntent(-1, 0);
    session.fixedUpdate(1);
    expect(isEnemyVisible()).toBe(false);
    expect(state.enemies[0]).toBe(enemy);
    expect(enemy.phase).toBe("dying");
    expect(state.killCount).toBe(1);

    session.fixedUpdate(
      enemy.removeAtSimulationSeconds! - state.simulationTimeSeconds,
    );
    expect(state.enemies).toEqual([]);
    expect(state.killCount).toBe(1);
  });

  it("retains exact despawn-boundary tangency", () => {
    const state = createInitialRuntimeState();
    configureNonDueTestWave(state);
    const enemy = createBasicEnemyState(1, {
      x: DESPAWN_BOUNDS.x - BASIC_ENEMY_DEFINITION.collisionRadius,
      y: 320,
    });
    enemy.phase = "dying";
    enemy.removeAtSimulationSeconds = 100;
    state.enemies.push(enemy);
    const { session } = createSession(
      state,
      new SequenceRandomSource([BOTTOM_CENTER_DISTANCE]),
    );

    session.fixedUpdate(1 / 60);

    expect(state.enemies).toEqual([enemy]);
  });

  it("removes an enemy whose circle is fully outside the despawn bounds", () => {
    const state = createInitialRuntimeState();
    exhaustWaveSchedule(state);
    const enemy = createBasicEnemyState(1, {
      x: DESPAWN_BOUNDS.x - BASIC_ENEMY_DEFINITION.collisionRadius - 10,
      y: 320,
    });
    enemy.phase = "active";
    state.enemies.push(enemy);
    const { session } = createSession(
      state,
      new SequenceRandomSource([BOTTOM_CENTER_DISTANCE]),
    );

    session.fixedUpdate(1 / 60);

    expect(state.enemies).toEqual([]);
  });

  it("removes invalid enemy coordinates without simulating or rendering them", () => {
    const state = createInitialRuntimeState();
    exhaustWaveSchedule(state);
    state.enemies.push(createBasicEnemyState(1, { x: Number.NaN, y: 320 }));
    const snapshots: GameRenderSnapshot[] = [];
    const presentation: GamePresentationPort = {
      render: (snapshot) => snapshots.push(snapshot),
      setTheme: () => {},
      destroy: () => {},
    };
    const input = new ControlledMovementInput();
    const session = new GameRuntimeSession(
      state,
      input,
      presentation,
      new SequenceRandomSource([BOTTOM_CENTER_DISTANCE]),
      new SeededRandomSource(2),
    );
    session.start();

    expect(() => session.fixedUpdate(1 / 60)).not.toThrow();
    session.render();

    expect(state.enemies).toEqual([]);
    expect(snapshots.at(-1)?.enemies).toEqual([]);
  });

  it("consumes neither simulation time nor random values while paused", () => {
    const state = createInitialRuntimeState();
    state.enemies.push(createBasicEnemyState(1, { x: 0, y: 0 }));
    const escapedEnemy = createBasicEnemyState(2, {
      x: DESPAWN_BOUNDS.x - BASIC_ENEMY_DEFINITION.collisionRadius - 1,
      y: 320,
    });
    escapedEnemy.phase = "dying";
    escapedEnemy.removeAtSimulationSeconds = 100;
    state.enemies.push(escapedEnemy);
    state.nextEnemyId = 3;
    const initialEnemyPosition = { ...state.enemies[0]!.position };
    const randomSource = new SequenceRandomSource([BOTTOM_CENTER_DISTANCE]);
    const { session } = createSession(state, randomSource);

    session.pause();
    session.fixedUpdate(10);

    expect(state.simulationTimeSeconds).toBe(0);
    expect(state.waveSchedule!.elapsedSeconds).toBe(0);
    expect(state.waveSchedule!.nextScheduledSpawnIndex).toBe(0);
    expect(state.enemies[0]?.position).toEqual(initialEnemyPosition);
    expect(state.enemies[0]?.phase).toBe("entering");
    expect(state.enemies).toContain(escapedEnemy);
    expect(randomSource.calls).toHaveLength(0);

    session.resume();
    session.fixedUpdate(1 / 60);

    expect(state.enemies).not.toContain(escapedEnemy);
    expect(state.simulationTimeSeconds).toBeCloseTo(1 / 60);
  });

  it("does not advance wave-local time before gameplay starts", () => {
    const state = createInitialRuntimeState();
    const session = new GameRuntimeSession(
      state,
      new ControlledMovementInput(),
      null,
      new SequenceRandomSource([BOTTOM_CENTER_DISTANCE]),
      new SeededRandomSource(2),
    );

    session.fixedUpdate(10);

    expect(state.phase).toBe("idle");
    expect(state.waveSchedule!.elapsedSeconds).toBe(0);
    expect(state.waveSchedule!.nextScheduledSpawnIndex).toBe(0);
  });

  it("restart resets the random sequence and the original wave-one schedule", () => {
    const state = createInitialRuntimeState();
    const randomSource = new SequenceRandomSource([BOTTOM_CENTER_DISTANCE]);
    const { session } = createSession(state, randomSource);
    session.fixedUpdate(FIRST_WAVE_FIRST_SPAWN_SECONDS);
    expect(state.enemies.map((enemy) => enemy.id)).toEqual([1]);
    expect(state.nextEnemyId).toBe(2);

    session.restart();

    expect(randomSource.resetCount).toBe(1);
    const restartedState = readOwnedRuntimeState(session);
    expect(restartedState.waveSchedule!.currentWaveNumber).toBe(1);
    expect(restartedState.waveSchedule!.maxActiveEnemies).toBe(
      PROVISIONAL_EPIC_5_WAVES[0]!.maxActiveEnemies,
    );
    expect(restartedState.waveSchedule!.elapsedSeconds).toBe(0);
    expect(restartedState.waveSchedule!.nextScheduledSpawnIndex).toBe(0);
    session.fixedUpdate(FIRST_WAVE_FIRST_SPAWN_SECONDS - 0.01);
    expect(randomSource.calls).toHaveLength(1);
    session.fixedUpdate(0.01);
    expect(randomSource.calls).toHaveLength(2);
    expect(restartedState.waveSchedule!.nextScheduledSpawnIndex).toBe(1);
  });

  it("reproduces enemy positions for the same seed and input sequence", () => {
    const firstState = createInitialRuntimeState();
    const secondState = createInitialRuntimeState();
    const first = createSession(firstState, new SeededRandomSource(42));
    const second = createSession(secondState, new SeededRandomSource(42));
    const steps = [
      [createMovementIntent(-1, 0), FIRST_WAVE_FIRST_SPAWN_SECONDS],
      [createMovementIntent(0, 1), FIRST_WAVE_SPAWN_INTERVAL_SECONDS],
      [createMovementIntent(1, 0), FIRST_WAVE_SPAWN_INTERVAL_SECONDS],
    ] as const;

    for (const [intent, deltaSeconds] of steps) {
      first.input.movementIntent = intent;
      second.input.movementIntent = intent;
      first.session.fixedUpdate(deltaSeconds);
      second.session.fixedUpdate(deltaSeconds);
    }

    expect(firstState.enemies.map((enemy) => enemy.position)).toEqual(
      secondState.enemies.map((enemy) => enemy.position),
    );
    expect(firstState.enemies.map((enemy) => enemy.phase)).toEqual(
      secondState.enemies.map((enemy) => enemy.phase),
    );
    expect(firstState.enemies.map((enemy) => enemy.id)).toEqual([1, 2]);
    expect(secondState.enemies.map((enemy) => enemy.id)).toEqual([1, 2]);
  });

  it("replays the same spawn positions, IDs, and schedule after restart", () => {
    const snapshots: GameRenderSnapshot[] = [];
    const input = new ControlledMovementInput();
    const presentation: GamePresentationPort = {
      render: (snapshot) => snapshots.push(snapshot),
      setTheme: () => {},
      destroy: () => {},
    };
    const session = new GameRuntimeSession(
      createInitialRuntimeState(),
      input,
      presentation,
      new SeededRandomSource(42),
      new SeededRandomSource(84),
    );
    const steps = [
      [createMovementIntent(-1, 0), FIRST_WAVE_FIRST_SPAWN_SECONDS],
      [createMovementIntent(0, 1), FIRST_WAVE_SPAWN_INTERVAL_SECONDS],
      [createMovementIntent(1, 0), FIRST_WAVE_SPAWN_INTERVAL_SECONDS],
    ] as const;
    session.start();

    for (const [intent, deltaSeconds] of steps) {
      input.movementIntent = intent;
      session.fixedUpdate(deltaSeconds);
    }
    session.render();
    const firstRun = snapshots.at(-1);

    session.restart();
    for (const [intent, deltaSeconds] of steps) {
      input.movementIntent = intent;
      session.fixedUpdate(deltaSeconds);
    }
    session.render();
    const restartedRun = snapshots.at(-1);

    expect(restartedRun?.enemies).toEqual(firstRun?.enemies);
    expect(restartedRun?.simulationTimeSeconds).toBe(
      firstRun?.simulationTimeSeconds,
    );
    expect(restartedRun?.playerX).toBe(firstRun?.playerX);
    expect(restartedRun?.playerY).toBe(firstRun?.playerY);
  });
});

describe("GameRuntimeSession effective run upgrades", () => {
  it("moves with the effective swift-movement speed", () => {
    const state = createInitialRuntimeState();
    state.upgrades = createRunUpgradeState({ "swift-movement": 1 });
    configureTestWave(state, 1, 100, 1, 0);
    const { input, session } = createSession(
      state,
      new SequenceRandomSource([BOTTOM_CENTER_DISTANCE]),
    );
    input.movementIntent = createMovementIntent(1, 0);

    session.fixedUpdate(0.1);

    expect(state.player.position.x).toBeCloseTo(
      180 + state.player.movementSpeedUnitsPerSecond * 1.1 * 0.1,
    );
  });

  it("schedules the next attack from the effective rapid-fire cooldown", () => {
    const state = createInitialRuntimeState();
    state.upgrades = createRunUpgradeState({ "rapid-fire": 1 });
    exhaustWaveSchedule(state);
    addEnemy(state, 1, { x: 300, y: 320 }, "active");
    const { session } = createSession(
      state,
      new SequenceRandomSource([BOTTOM_CENTER_DISTANCE]),
    );

    session.fixedUpdate(0.1);

    expect(state.nextAttackAtSeconds).toBeCloseTo(
      0.1 + GUN_DEFINITION.recoverySeconds / 1.1,
    );
  });

  it("uses effective vitality health for contact and rendering", () => {
    const state = createInitialRuntimeState();
    state.upgrades = createRunUpgradeState({ vitality: 1 });
    state.player.currentHealth = 4;
    state.nextAttackAtSeconds = 100;
    exhaustWaveSchedule(state);
    addEnemy(state, 1, state.player.position, "active");
    const snapshots: GameRenderSnapshot[] = [];
    const presentation: GamePresentationPort = {
      render: (snapshot) => snapshots.push(snapshot),
      setTheme: () => {},
      destroy: () => {},
    };
    const session = new GameRuntimeSession(
      state,
      new ControlledMovementInput(),
      presentation,
      new SequenceRandomSource([BOTTOM_CENTER_DISTANCE]),
      new SeededRandomSource(2),
    );
    session.start();

    session.fixedUpdate(0.01);
    session.render();

    expect(state.player.currentHealth).toBe(3);
    expect(snapshots.at(-1)).toMatchObject({
      playerCurrentHealth: 3,
      playerMaximumHealth: 4,
    });
  });
});

describe("GameRuntimeSession automatic attack", () => {
  it("keeps an immediately ready attack ready when no target exists", () => {
    const state = createInitialRuntimeState();
    configureNonDueTestWave(state);
    const { session } = createSession(
      state,
      new SequenceRandomSource([BOTTOM_CENTER_DISTANCE]),
    );

    session.fixedUpdate(0.25);

    expect(state.projectiles).toEqual([]);
    expect(state.nextProjectileId).toBe(1);
    expect(state.nextAttackAtSeconds).toBe(0);
  });

  it.each([
    ["entering", { x: 180, y: -66 }],
    ["dying", { x: 180, y: 300 }],
  ] as const)("does not fire at an %s enemy", (phase, position) => {
    const state = createInitialRuntimeState();
    configureNonDueTestWave(state);
    addEnemy(state, 1, position, phase);
    const { session } = createSession(
      state,
      new SequenceRandomSource([BOTTOM_CENTER_DISTANCE]),
    );

    session.fixedUpdate(0.01);

    expect(state.enemies[0]?.phase).toBe(phase);
    expect(state.projectiles).toEqual([]);
    expect(state.nextAttackAtSeconds).toBe(0);
  });

  it("fires immediately at an active target and advances the cooldown", () => {
    const state = createInitialRuntimeState();
    exhaustWaveSchedule(state);
    addEnemy(state, 1, { x: 300, y: 320 }, "active");
    const { session } = createSession(
      state,
      new SequenceRandomSource([BOTTOM_CENTER_DISTANCE]),
    );

    session.fixedUpdate(0.1);

    expect(state.projectiles).toHaveLength(1);
    expect(state.projectiles[0]).toMatchObject({
      id: 1,
      origin: { x: 180, y: 320 },
      position: { x: 212, y: 320 },
      direction: { x: 1, y: 0 },
      speedUnitsPerSecond: 320,
      travelUnits: GUN_DEFINITION.projectileTravelUnits,
      distanceTravelledUnits: 32,
    });
    expect(state.nextProjectileId).toBe(2);
    expect(state.nextAttackAtSeconds).toBe(
      0.1 + GUN_DEFINITION.recoverySeconds,
    );
  });

  it("does not fire before the cooldown deadline", () => {
    const state = createInitialRuntimeState();
    exhaustWaveSchedule(state);
    state.nextAttackAtSeconds = 0.5;
    addEnemy(state, 1, { x: 180, y: 300 }, "active");
    const { session } = createSession(
      state,
      new SequenceRandomSource([BOTTOM_CENTER_DISTANCE]),
    );

    session.fixedUpdate(0.25);

    expect(state.projectiles).toEqual([]);
    expect(state.nextProjectileId).toBe(1);
    expect(state.nextAttackAtSeconds).toBe(0.5);
  });

  it("fires at the exact cooldown deadline", () => {
    const state = createInitialRuntimeState();
    exhaustWaveSchedule(state);
    state.simulationTimeSeconds = 0.25;
    state.nextAttackAtSeconds = 0.5;
    addEnemy(state, 1, { x: 180, y: 300 }, "active");
    const { session } = createSession(
      state,
      new SequenceRandomSource([BOTTOM_CENTER_DISTANCE]),
    );

    session.fixedUpdate(0.25);

    expect(state.projectiles).toHaveLength(1);
    expect(state.nextProjectileId).toBe(2);
    expect(state.nextAttackAtSeconds).toBe(
      0.5 + GUN_DEFINITION.recoverySeconds,
    );
  });

  it("fires as soon as a target appears without consuming no-target time", () => {
    const state = createInitialRuntimeState();
    configureTestWave(state, 1, 100, 1, 0);
    const { session } = createSession(
      state,
      new SequenceRandomSource([BOTTOM_CENTER_DISTANCE]),
    );
    session.fixedUpdate(0.5);

    addEnemy(state, 1, { x: 180, y: 300 }, "active");
    session.fixedUpdate(0.25);

    expect(state.projectiles).toHaveLength(1);
    expect(state.nextProjectileId).toBe(2);
    expect(state.nextAttackAtSeconds).toBe(
      0.75 + GUN_DEFINITION.recoverySeconds,
    );
  });

  it("freezes the attack deadline relationship while paused", () => {
    const state = createInitialRuntimeState();
    exhaustWaveSchedule(state);
    state.nextAttackAtSeconds = 0.5;
    addEnemy(state, 1, { x: 180, y: 300 }, "active");
    const { session } = createSession(
      state,
      new SequenceRandomSource([BOTTOM_CENTER_DISTANCE]),
    );

    session.pause();
    session.fixedUpdate(10);

    expect(state.simulationTimeSeconds).toBe(0);
    expect(state.nextAttackAtSeconds).toBe(0.5);
    expect(state.nextProjectileId).toBe(1);

    session.resume();
    session.fixedUpdate(0.25);
    expect(state.nextProjectileId).toBe(1);

    session.fixedUpdate(0.25);
    expect(state.nextProjectileId).toBe(2);
    expect(state.nextAttackAtSeconds).toBe(
      0.5 + GUN_DEFINITION.recoverySeconds,
    );
  });

  it("emits at most one projectile after a large delta", () => {
    const state = createInitialRuntimeState();
    exhaustWaveSchedule(state);
    addEnemy(state, 1, state.player.position, "active");
    const { session } = createSession(
      state,
      new SequenceRandomSource([BOTTOM_CENTER_DISTANCE]),
    );

    session.fixedUpdate(10);

    expect(state.nextProjectileId).toBe(2);
    expect(state.nextAttackAtSeconds).toBe(10 + GUN_DEFINITION.recoverySeconds);
    expect(state.projectiles).toEqual([]);
  });

  it("aims at the nearest active enemy after enemy movement", () => {
    const state = createInitialRuntimeState();
    exhaustWaveSchedule(state);
    addEnemy(state, 1, { x: 300, y: 320 }, "active");
    addEnemy(state, 2, { x: 180, y: 300 }, "active");
    const { session } = createSession(
      state,
      new SequenceRandomSource([BOTTOM_CENTER_DISTANCE]),
    );

    session.fixedUpdate(0.000001);

    expect(state.projectiles).toHaveLength(1);
    expect(state.projectiles[0]?.direction).toEqual({ x: 0, y: -1 });
  });

  it("replays the same first attack and projectile ID across three runs", () => {
    const snapshots: GameRenderSnapshot[] = [];
    const input = new ControlledMovementInput();
    const presentation: GamePresentationPort = {
      render: (snapshot) => snapshots.push(snapshot),
      setTheme: () => {},
      destroy: () => {},
    };
    const randomSource = new SequenceRandomSource([BOTTOM_CENTER_DISTANCE]);
    const session = new GameRuntimeSession(
      createInitialRuntimeState(),
      input,
      presentation,
      randomSource,
      new SeededRandomSource(84),
    );
    function renderFirstAttack() {
      const state = readOwnedRuntimeState(session);
      for (
        let tick = 0;
        tick < 300 && state.projectiles.length === 0;
        tick += 1
      ) {
        session.fixedUpdate(FIXED_SIMULATION_STEP_SECONDS);
      }
      session.render();
      return snapshots.at(-1);
    }

    session.start();
    const firstRun = renderFirstAttack();
    session.restart();
    const secondRun = renderFirstAttack();
    session.restart();
    const thirdRun = renderFirstAttack();

    expect(firstRun?.projectiles).toEqual([
      {
        id: 1,
        x: 180,
        y:
          320 +
          GUN_DEFINITION.projectileSpeedUnitsPerSecond *
            FIXED_SIMULATION_STEP_SECONDS,
        weaponKind: "gun",
      },
    ]);
    expect(randomSource.resetCount).toBe(2);
    expect(secondRun).toEqual(firstRun);
    expect(thirdRun).toEqual(firstRun);
  });
});

describe("GameRuntimeSession projectile hit resolution", () => {
  it("hits the same enemy after the camera pans or the view narrows", () => {
    // Fit a closer camera so both movement and resize can hide a short shot.
    const world = createWorldDefinition({
      ...PROTOTYPE_WORLD,
      view: { ...PROTOTYPE_WORLD.view, area: 216 ** 2 },
    });
    function runShot(viewChange: "none" | "pan" | "narrow") {
      const state = createInitialRuntimeState(world);
      state.player.position = { x: 360, y: 320 };
      configureNonDueTestWave(state);
      const enemy = {
        ...createBasicEnemyState(1, { x: 490, y: 320 }),
        phase: "active" as const,
        movementSpeedUnitsPerSecond: 0,
        currentHealth: 1,
      };
      state.enemies.push(enemy);
      state.nextEnemyId = 2;
      const { view } = state.world;
      let size: LogicalViewSize = calculateLogicalViewSize(view, 16 / 9);
      const input = new ControlledMovementInput();
      const session = new GameRuntimeSession(
        state,
        input,
        {
          render: () => {},
          setTheme: () => {},
          destroy: () => {},
          readLogicalViewSize: () => size,
        },
        new SeededRandomSource(42),
        new SeededRandomSource(84),
      );
      session.start();
      session.fixedUpdate(FIXED_SIMULATION_STEP_SECONDS);
      expect(state.projectiles.map(({ id }) => id)).toEqual([1]);

      if (viewChange === "narrow")
        size = calculateLogicalViewSize(view, 9 / 16);
      if (viewChange === "pan")
        input.movementIntent = createMovementIntent(-1, 0);
      const trace = [];
      let shotLeftView = false;
      for (let tick = 0; tick < 60; tick += 1) {
        session.fixedUpdate(FIXED_SIMULATION_STEP_SECONDS);
        const projectile = state.projectiles[0];
        const awareness = createCenteredView(state.player.position, size);
        if (
          projectile &&
          !doesCircleIntersectBounds(
            projectile.position,
            projectile.collisionRadius,
            awareness,
          )
        ) {
          shotLeftView = true;
        }
        trace.push({
          shot: projectile ? { ...projectile.position } : null,
          enemyHealth: enemy.currentHealth,
          kills: state.killCount,
        });
      }

      expect(state.killCount).toBe(1);
      expect(state.nextProjectileId).toBe(2);
      expect(shotLeftView).toBe(viewChange !== "none");
      return trace;
    }

    const unchangedViewTrace = runShot("none");
    expect(runShot("pan")).toEqual(unchangedViewTrace);
    expect(runShot("narrow")).toEqual(unchangedViewTrace);
  });

  it("retires a hitting projectile before the next renderer snapshot", () => {
    const state = createInitialRuntimeState();
    configureNonDueTestWave(state);
    state.nextAttackAtSeconds = 100;
    addEnemy(state, 1, state.player.position, "active");
    addProjectile(state, 1, state.player.position);
    const snapshots: GameRenderSnapshot[] = [];
    const presentation: GamePresentationPort = {
      render: (snapshot) => snapshots.push(snapshot),
      setTheme: () => {},
      destroy: () => {},
    };
    const session = new GameRuntimeSession(
      state,
      new ControlledMovementInput(),
      presentation,
      new SequenceRandomSource([BOTTOM_CENTER_DISTANCE]),
      new SeededRandomSource(2),
    );
    session.start();

    session.fixedUpdate(0.01);
    session.render();

    expect(state.enemies[0]?.currentHealth).toBe(0);
    expect(state.enemies[0]?.phase).toBe("dying");
    expect(state.killCount).toBe(1);
    expect(state.projectiles).toEqual([]);
    expect(snapshots.at(-1)?.projectiles).toEqual([]);

    const renderedEnemies = snapshots.at(-1)?.enemies;
    expect(snapshots.at(-1)?.killCount).toBe(1);
    expect(renderedEnemies?.[0]?.phase).toBe("dying");
    expect(renderedEnemies?.[0]).not.toBe(state.enemies[0]);
    expect(Object.isFrozen(renderedEnemies)).toBe(true);
    expect(Object.isFrozen(renderedEnemies?.[0])).toBe(true);
  });

  it("does not apply damage again on the next fixed update", () => {
    const state = createInitialRuntimeState();
    exhaustWaveSchedule(state);
    state.nextAttackAtSeconds = 100;
    addEnemy(state, 1, state.player.position, "active");
    state.enemies[0]!.currentHealth = 3;
    addProjectile(state, 1, state.player.position);
    const { session } = createSession(
      state,
      new SequenceRandomSource([BOTTOM_CENTER_DISTANCE]),
    );

    session.fixedUpdate(0.01);
    expect(state.enemies[0]?.currentHealth).toBe(2);
    expect(state.killCount).toBe(0);
    expect(state.projectiles).toEqual([]);

    session.fixedUpdate(0.01);
    expect(state.enemies[0]?.currentHealth).toBe(2);
  });

  it("allows two projectiles to damage the same active enemy in one update", () => {
    const state = createInitialRuntimeState();
    exhaustWaveSchedule(state);
    state.nextAttackAtSeconds = 100;
    addEnemy(state, 1, state.player.position, "active");
    state.enemies[0]!.currentHealth = 3;
    addProjectile(state, 1, state.player.position);
    addProjectile(state, 2, state.player.position);
    const { session } = createSession(
      state,
      new SequenceRandomSource([BOTTOM_CENTER_DISTANCE]),
    );

    session.fixedUpdate(0.01);

    expect(state.enemies[0]?.currentHealth).toBe(1);
    expect(state.enemies[0]?.phase).toBe("active");
    expect(state.killCount).toBe(0);
    expect(state.projectiles).toEqual([]);
  });
});

describe("GameRuntimeSession wave completion boundary", () => {
  it("detects completion on the fixed update that defeats the final enemy", () => {
    const state = createInitialRuntimeState();
    exhaustWaveSchedule(state);
    state.nextAttackAtSeconds = 100;
    addEnemy(state, 1, state.player.position, "active");
    addProjectile(state, 1, state.player.position);
    const { session } = createSession(
      state,
      new SequenceRandomSource([BOTTOM_CENTER_DISTANCE]),
    );

    expect(readCurrentWaveCompletion(session)).toBe(false);

    session.fixedUpdate(0.01);

    expect(state.enemies).toEqual([]);
    expect(state.projectiles).toEqual([]);
    expect(readCurrentWaveCompletion(session)).toBe(true);
    expect(state.phase).toBe("choosing-upgrade");
  });

  it("lets player loss win when the final enemy falls on the same update", () => {
    const state = createInitialRuntimeState();
    state.player.currentHealth = 1;
    exhaustWaveSchedule(state);
    state.nextAttackAtSeconds = 100;
    addEnemy(state, 1, state.player.position, "active");
    addProjectile(state, 1, state.player.position);
    const input = new ControlledMovementInput();
    input.readMovementIntent = () => {
      state.player.currentHealth = 0;
      return ZERO_MOVEMENT_INTENT;
    };
    const { session } = createSession(
      state,
      new SequenceRandomSource([BOTTOM_CENTER_DISTANCE]),
      input,
    );

    session.fixedUpdate(0.01);

    expect(state.enemies[0]?.phase).toBe("dying");
    expect(readCurrentWaveCompletion(session)).toBe(true);
    expect(state.phase).toBe("lost");
  });

  it("evaluates completion only after invalid and escaped cleanup", () => {
    const state = createInitialRuntimeState();
    exhaustWaveSchedule(state);
    state.nextAttackAtSeconds = 100;
    addEnemy(state, 1, { x: Number.NaN, y: 100 }, "active");
    addEnemy(
      state,
      2,
      {
        x: DESPAWN_BOUNDS.x + DESPAWN_BOUNDS.width + 100,
        y: DESPAWN_BOUNDS.y + DESPAWN_BOUNDS.height / 2,
      },
      "active",
    );
    const { session } = createSession(
      state,
      new SequenceRandomSource([BOTTOM_CENTER_DISTANCE]),
    );

    expect(readCurrentWaveCompletion(session)).toBe(false);

    session.fixedUpdate(0.01);

    expect(state.enemies).toEqual([]);
    expect(readCurrentWaveCompletion(session)).toBe(true);
    expect(state.phase).toBe("choosing-upgrade");
  });
});

describe("GameRuntimeSession enemy defeat lifecycle", () => {
  const FIXED_TEST_STEP_SECONDS = 1 / 64;

  it("does not score or damage a dying enemy again", () => {
    const state = createInitialRuntimeState();
    configureNonDueTestWave(state);
    state.nextAttackAtSeconds = 100;
    addEnemy(state, 1, state.player.position, "active");
    addProjectile(state, 1, state.player.position);
    const { session } = createSession(
      state,
      new SequenceRandomSource([BOTTOM_CENTER_DISTANCE]),
    );

    session.fixedUpdate(FIXED_TEST_STEP_SECONDS);
    const dyingPosition = { ...state.enemies[0]!.position };
    addProjectile(state, 2, state.player.position);

    session.fixedUpdate(FIXED_TEST_STEP_SECONDS);

    expect(state.enemies[0]?.phase).toBe("dying");
    expect(state.enemies[0]?.currentHealth).toBe(0);
    expect(state.enemies[0]?.position).toEqual(dyingPosition);
    expect(state.killCount).toBe(1);
    expect(state.projectiles.map((projectile) => projectile.id)).toEqual([2]);
  });

  it("removes a dying enemy at the exact simulation-time deadline", () => {
    const state = createInitialRuntimeState();
    state.nextAttackAtSeconds = 100;
    addEnemy(state, 1, state.player.position, "active");
    state.enemies[0]!.currentHealth = 0;
    const { session } = createSession(
      state,
      new SequenceRandomSource([BOTTOM_CENTER_DISTANCE]),
    );

    session.fixedUpdate(FIXED_TEST_STEP_SECONDS);
    expect(state.enemies[0]?.removeAtSimulationSeconds).toBe(
      FIXED_TEST_STEP_SECONDS + PROVISIONAL_ENEMY_DYING_DURATION_SECONDS,
    );

    session.fixedUpdate(
      PROVISIONAL_ENEMY_DYING_DURATION_SECONDS - FIXED_TEST_STEP_SECONDS,
    );
    expect(state.enemies).toHaveLength(1);

    session.fixedUpdate(FIXED_TEST_STEP_SECONDS);
    expect(state.enemies).toEqual([]);
    expect(state.killCount).toBe(1);
  });

  it("freezes dying cleanup while paused", () => {
    const state = createInitialRuntimeState();
    configureNonDueTestWave(state);
    state.nextAttackAtSeconds = 100;
    addEnemy(state, 1, state.player.position, "active");
    state.enemies[0]!.currentHealth = 0;
    const { session } = createSession(
      state,
      new SequenceRandomSource([BOTTOM_CENTER_DISTANCE]),
    );
    session.fixedUpdate(FIXED_TEST_STEP_SECONDS);
    const deadline = state.enemies[0]?.removeAtSimulationSeconds;

    session.pause();
    session.fixedUpdate(10);

    expect(state.simulationTimeSeconds).toBe(FIXED_TEST_STEP_SECONDS);
    expect(state.enemies[0]?.removeAtSimulationSeconds).toBe(deadline);
    expect(state.enemies[0]?.phase).toBe("dying");
    expect(state.killCount).toBe(1);
  });

  it("restart clears the dying renderer state", () => {
    const state = createInitialRuntimeState();
    configureNonDueTestWave(state);
    state.nextAttackAtSeconds = 100;
    addEnemy(state, 1, state.player.position, "active");
    state.enemies[0]!.currentHealth = 0;
    const snapshots: GameRenderSnapshot[] = [];
    const presentation: GamePresentationPort = {
      render: (snapshot) => snapshots.push(snapshot),
      setTheme: () => {},
      destroy: () => {},
    };
    const session = new GameRuntimeSession(
      state,
      new ControlledMovementInput(),
      presentation,
      new SequenceRandomSource([BOTTOM_CENTER_DISTANCE]),
      new SeededRandomSource(2),
    );
    session.start();
    session.fixedUpdate(FIXED_TEST_STEP_SECONDS);
    session.render();
    expect(snapshots.at(-1)?.enemies[0]?.phase).toBe("dying");

    session.restart();
    session.render();

    expect(snapshots.at(-1)?.enemies).toEqual([]);
  });
});

describe("GameRuntimeSession player contact damage", () => {
  it("applies one active-enemy contact hit after enemy movement", () => {
    const state = createInitialRuntimeState();
    exhaustWaveSchedule(state);
    state.nextAttackAtSeconds = 100;
    addEnemy(state, 1, state.player.position, "active");
    const { session } = createSession(
      state,
      new SequenceRandomSource([BOTTOM_CENTER_DISTANCE]),
    );

    session.fixedUpdate(0.01);

    expect(state.player.currentHealth).toBe(2);
    expect(state.player.invulnerableUntilSeconds).toBe(
      0.01 + PROVISIONAL_PLAYER_INVULNERABILITY_DURATION_SECONDS,
    );
    expect(state.enemies[0]?.phase).toBe("active");
  });

  it("ignores continued overlap during invulnerability", () => {
    const state = createInitialRuntimeState();
    exhaustWaveSchedule(state);
    state.nextAttackAtSeconds = 100;
    addEnemy(state, 1, state.player.position, "active");
    const { session } = createSession(
      state,
      new SequenceRandomSource([BOTTOM_CENTER_DISTANCE]),
    );

    session.fixedUpdate(0.01);
    session.fixedUpdate(0.1);

    expect(state.player.currentHealth).toBe(2);
  });

  it("does not let another overlapping enemy bypass invulnerability", () => {
    const state = createInitialRuntimeState();
    exhaustWaveSchedule(state);
    state.nextAttackAtSeconds = 100;
    addEnemy(state, 1, state.player.position, "active");
    const { session } = createSession(
      state,
      new SequenceRandomSource([BOTTOM_CENTER_DISTANCE]),
    );
    session.fixedUpdate(0.01);
    addEnemy(state, 2, state.player.position, "active");

    session.fixedUpdate(0.1);

    expect(state.player.currentHealth).toBe(2);
  });

  it("ignores contact just before invulnerability expires", () => {
    const state = createInitialRuntimeState();
    exhaustWaveSchedule(state);
    state.nextAttackAtSeconds = 100;
    addEnemy(state, 1, state.player.position, "active");
    const { session } = createSession(
      state,
      new SequenceRandomSource([BOTTOM_CENTER_DISTANCE]),
    );
    session.fixedUpdate(0.01);
    const deadline = state.player.invulnerableUntilSeconds;

    session.fixedUpdate(deadline - state.simulationTimeSeconds - 0.001);

    expect(state.simulationTimeSeconds).toBeCloseTo(deadline - 0.001);
    expect(state.player.currentHealth).toBe(2);
  });

  it("allows contact at exact invulnerability expiration", () => {
    const state = createInitialRuntimeState();
    exhaustWaveSchedule(state);
    state.nextAttackAtSeconds = 100;
    addEnemy(state, 1, state.player.position, "active");
    const { session } = createSession(
      state,
      new SequenceRandomSource([BOTTOM_CENTER_DISTANCE]),
    );
    session.fixedUpdate(0.01);
    const deadline = state.player.invulnerableUntilSeconds;

    session.fixedUpdate(deadline - state.simulationTimeSeconds);

    expect(state.simulationTimeSeconds).toBe(deadline);
    expect(state.player.currentHealth).toBe(1);
  });

  it("freezes the invulnerability relationship while paused", () => {
    const state = createInitialRuntimeState();
    exhaustWaveSchedule(state);
    state.nextAttackAtSeconds = 100;
    addEnemy(state, 1, state.player.position, "active");
    const { session } = createSession(
      state,
      new SequenceRandomSource([BOTTOM_CENTER_DISTANCE]),
    );
    session.fixedUpdate(0.01);
    const deadline = state.player.invulnerableUntilSeconds;

    session.pause();
    session.fixedUpdate(10);

    expect(state.simulationTimeSeconds).toBe(0.01);
    expect(state.player.invulnerableUntilSeconds).toBe(deadline);
    expect(state.player.currentHealth).toBe(2);
  });

  it("resumes with the remaining simulation-time immunity intact", () => {
    const state = createInitialRuntimeState();
    exhaustWaveSchedule(state);
    state.nextAttackAtSeconds = 100;
    addEnemy(state, 1, state.player.position, "active");
    const { session } = createSession(
      state,
      new SequenceRandomSource([BOTTOM_CENTER_DISTANCE]),
    );
    session.fixedUpdate(0.01);
    const deadline = state.player.invulnerableUntilSeconds;
    session.pause();
    session.fixedUpdate(10);
    session.resume();

    session.fixedUpdate(deadline - state.simulationTimeSeconds - 0.001);
    expect(state.player.currentHealth).toBe(2);

    session.fixedUpdate(0.001);
    expect(state.player.currentHealth).toBe(1);
  });

  it("does not advance immunity for invalid deltas", () => {
    const state = createInitialRuntimeState();
    exhaustWaveSchedule(state);
    state.nextAttackAtSeconds = 100;
    addEnemy(state, 1, state.player.position, "active");
    const { session } = createSession(
      state,
      new SequenceRandomSource([BOTTOM_CENTER_DISTANCE]),
    );
    session.fixedUpdate(0.01);
    const deadline = state.player.invulnerableUntilSeconds;

    for (const deltaSeconds of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
      session.fixedUpdate(deltaSeconds);
    }

    expect(state.simulationTimeSeconds).toBe(0.01);
    expect(state.player.invulnerableUntilSeconds).toBe(deadline);
    expect(state.player.currentHealth).toBe(2);
  });

  it("restart reports a fresh vulnerable player", () => {
    const state = createInitialRuntimeState();
    exhaustWaveSchedule(state);
    state.nextAttackAtSeconds = 100;
    addEnemy(state, 1, state.player.position, "active");
    const snapshots: GameRenderSnapshot[] = [];
    const presentation: GamePresentationPort = {
      render: (snapshot) => snapshots.push(snapshot),
      setTheme: () => {},
      destroy: () => {},
    };
    const session = new GameRuntimeSession(
      state,
      new ControlledMovementInput(),
      presentation,
      new SequenceRandomSource([BOTTOM_CENTER_DISTANCE]),
      new SeededRandomSource(2),
    );
    session.start();
    session.fixedUpdate(0.01);
    session.render();
    expect(snapshots.at(-1)?.isPlayerInvulnerable).toBe(true);

    session.restart();
    session.render();

    expect(snapshots.at(-1)?.isPlayerInvulnerable).toBe(false);
  });

  it("allows contact damage to reduce health to zero", () => {
    const state = createInitialRuntimeState();
    state.player.currentHealth = 1;
    exhaustWaveSchedule(state);
    state.nextAttackAtSeconds = 100;
    addEnemy(state, 1, state.player.position, "active");
    const { session } = createSession(
      state,
      new SequenceRandomSource([BOTTOM_CENTER_DISTANCE]),
    );

    session.fixedUpdate(0.01);

    expect(state.player.currentHealth).toBe(0);
    expect(state.player.invulnerableUntilSeconds).toBeGreaterThan(
      state.simulationTimeSeconds,
    );
  });

  it("reports invulnerability only before its renderer-snapshot deadline", () => {
    const state = createInitialRuntimeState();
    exhaustWaveSchedule(state);
    state.nextAttackAtSeconds = 100;
    addEnemy(state, 1, state.player.position, "active");
    const snapshots: GameRenderSnapshot[] = [];
    const presentation: GamePresentationPort = {
      render: (snapshot) => snapshots.push(snapshot),
      setTheme: () => {},
      destroy: () => {},
    };
    const session = new GameRuntimeSession(
      state,
      new ControlledMovementInput(),
      presentation,
      new SequenceRandomSource([BOTTOM_CENTER_DISTANCE]),
      new SeededRandomSource(2),
    );
    session.start();
    session.render();
    expect(snapshots.at(-1)?.isPlayerInvulnerable).toBe(false);

    session.fixedUpdate(0.01);
    session.render();
    expect(snapshots.at(-1)?.isPlayerInvulnerable).toBe(true);

    state.enemies = [];
    session.fixedUpdate(
      state.player.invulnerableUntilSeconds - state.simulationTimeSeconds,
    );
    session.render();
    expect(snapshots.at(-1)?.isPlayerInvulnerable).toBe(false);
  });

  it("does not take contact damage from an enemy defeated earlier in the update", () => {
    const state = createInitialRuntimeState();
    configureNonDueTestWave(state);
    state.nextAttackAtSeconds = 100;
    addEnemy(state, 1, state.player.position, "active");
    addProjectile(state, 1, state.player.position);
    const { session } = createSession(
      state,
      new SequenceRandomSource([BOTTOM_CENTER_DISTANCE]),
    );

    session.fixedUpdate(0.01);

    expect(state.enemies[0]?.phase).toBe("dying");
    expect(state.player.currentHealth).toBe(state.player.maximumHealth);
  });
});

describe("GameRuntimeSession projectile movement and presentation", () => {
  it("moves a seeded projectile without an eligible target", () => {
    const state = createInitialRuntimeState();
    configureNonDueTestWave(state);
    state.projectiles.push(
      createProjectileState(
        state.nextProjectileId,
        state.player.position,
        { x: state.player.position.x + 1, y: state.player.position.y },
        GUN_DEFINITION,
      ),
    );
    state.nextProjectileId += 1;
    const { session } = createSession(
      state,
      new SequenceRandomSource([BOTTOM_CENTER_DISTANCE]),
    );

    session.fixedUpdate(0.25);

    expect(state.projectiles).toHaveLength(1);
    expect(state.projectiles[0]?.position).toEqual({ x: 260, y: 320 });
    expect(state.nextProjectileId).toBe(2);
  });

  it.each([
    ["touching", 0, 0],
    ["just beyond", 0.01, 1],
  ])(
    "clips and retires a shot with an enemy %s its final collision reach",
    (_, gap, expectedHealth) => {
      const state = createInitialRuntimeState();
      configureNonDueTestWave(state);
      const { position: origin } = state.player;
      const finalX = origin.x + GUN_DEFINITION.projectileTravelUnits;
      const projectile = createProjectileState(
        1,
        origin,
        { x: origin.x + 1, y: origin.y },
        GUN_DEFINITION,
      );
      const enemy = {
        ...createBasicEnemyState(1, {
          x:
            finalX +
            projectile.collisionRadius +
            BASIC_ENEMY_DEFINITION.collisionRadius +
            gap,
          y: origin.y,
        }),
        phase: "active" as const,
        movementSpeedUnitsPerSecond: 0,
        currentHealth: 1,
      };
      state.enemies.push(enemy);
      state.nextEnemyId = 2;
      state.projectiles.push(projectile);
      state.nextProjectileId = 2;
      const { session } = createSession(
        state,
        new SequenceRandomSource([BOTTOM_CENTER_DISTANCE]),
      );

      session.fixedUpdate(0.375);
      expect(projectile.position.x).toBe(origin.x + 120);
      expect(state.projectiles).toEqual([projectile]);
      expect(enemy.currentHealth).toBe(1);

      session.fixedUpdate(0.0625);

      expect(projectile.position).toEqual({ x: finalX, y: origin.y });
      expect(state.projectiles).toEqual([]);
      expect(enemy.currentHealth).toBe(expectedHealth);
      expect(state.killCount).toBe(1 - expectedHealth);
    },
  );

  it("removes invalid and fully escaped projectiles safely", () => {
    const state = createInitialRuntimeState();
    exhaustWaveSchedule(state);
    const invalid = createProjectileState(
      1,
      { x: 180, y: 320 },
      { x: 181, y: 320 },
      GUN_DEFINITION,
    );
    invalid.position.x = Number.NaN;
    const escaped = createProjectileState(
      2,
      {
        x:
          PROJECTILE_DESPAWN_BOUNDS.x -
          GUN_DEFINITION.projectileCollisionRadius -
          1,
        y: 320,
      },
      { x: PROJECTILE_DESPAWN_BOUNDS.x - 100, y: 320 },
      GUN_DEFINITION,
    );
    state.projectiles.push(invalid, escaped);
    state.nextProjectileId = 3;
    const { session } = createSession(
      state,
      new SequenceRandomSource([BOTTOM_CENTER_DISTANCE]),
    );

    expect(() => session.fixedUpdate(1 / 60)).not.toThrow();

    expect(state.projectiles).toEqual([]);
  });

  it("freezes projectile movement while paused", () => {
    const state = createInitialRuntimeState();
    exhaustWaveSchedule(state);
    const projectile = createProjectileState(
      1,
      { x: 180, y: 320 },
      { x: 181, y: 320 },
      GUN_DEFINITION,
    );
    state.projectiles.push(projectile);
    const { session } = createSession(
      state,
      new SequenceRandomSource([BOTTOM_CENTER_DISTANCE]),
    );

    session.pause();
    session.fixedUpdate(1);

    expect(projectile.position).toEqual({ x: 180, y: 320 });
    expect(state.simulationTimeSeconds).toBe(0);

    session.resume();
    session.fixedUpdate(0.1);

    expect(projectile.position).toEqual({ x: 212, y: 320 });
  });

  it("renders immutable projectile snapshots copied from runtime state", () => {
    const state = createInitialRuntimeState();
    const projectile = createProjectileState(
      1,
      { x: 180, y: 320 },
      { x: 181, y: 320 },
      GUN_DEFINITION,
    );
    state.projectiles.push(projectile);
    const snapshots: GameRenderSnapshot[] = [];
    const presentation: GamePresentationPort = {
      render: (snapshot) => snapshots.push(snapshot),
      setTheme: () => {},
      destroy: () => {},
    };
    const session = new GameRuntimeSession(
      state,
      new ControlledMovementInput(),
      presentation,
      new SequenceRandomSource([BOTTOM_CENTER_DISTANCE]),
      new SeededRandomSource(2),
    );

    session.render();

    const snapshotProjectiles = snapshots.at(-1)?.projectiles;
    expect(snapshotProjectiles).toEqual([
      { id: 1, x: 180, y: 320, weaponKind: "gun" },
    ]);
    expect(Object.isFrozen(snapshotProjectiles)).toBe(true);
    expect(Object.isFrozen(snapshotProjectiles?.[0])).toBe(true);
    expect(snapshotProjectiles?.[0]).not.toBe(projectile);

    projectile.position.x = 999;

    expect(snapshotProjectiles?.[0]?.x).toBe(180);
  });

  it("renders an empty projectile collection after restart", () => {
    const state = createInitialRuntimeState();
    state.projectiles.push(
      createProjectileState(
        1,
        { x: 180, y: 320 },
        { x: 181, y: 320 },
        GUN_DEFINITION,
      ),
    );
    state.nextProjectileId = 2;
    const snapshots: GameRenderSnapshot[] = [];
    const presentation: GamePresentationPort = {
      render: (snapshot) => snapshots.push(snapshot),
      setTheme: () => {},
      destroy: () => {},
    };
    const session = new GameRuntimeSession(
      state,
      new ControlledMovementInput(),
      presentation,
      new SequenceRandomSource([BOTTOM_CENTER_DISTANCE]),
      new SeededRandomSource(2),
    );
    session.start();
    session.render();
    expect(snapshots.at(-1)?.projectiles).toHaveLength(1);

    session.restart();
    session.render();

    expect(snapshots.at(-1)?.projectiles).toEqual([]);
  });
});
