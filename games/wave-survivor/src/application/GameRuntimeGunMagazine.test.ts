import { describe, expect, it, vi } from "vitest";
import type { GameStatusSnapshot } from "../GameStatusSnapshot.js";
import { createBasicEnemyState } from "../domain/enemies/index.js";
import { createInitialRuntimeState } from "../domain/state/index.js";
import {
  createSpawnGroup,
  createWaveDefinition,
  createWaveScheduleProgress,
} from "../domain/waves/index.js";
import { ZeroMovementInput } from "../infrastructure/input/ZeroMovementInput.js";
import { SeededRandomSource } from "../infrastructure/random/SeededRandomSource.js";
import { GameControllerImpl } from "./GameControllerImpl.js";
import { GameRuntimeSession } from "./GameRuntimeSession.js";

// Use a binary fraction so the test can land exactly on both deadlines.
const STEP_SECONDS = 1 / 32;
const FULL_AMMO = { rounds: 10, capacity: 10, isReloading: false };
const EMPTY_AMMO = { rounds: 0, capacity: 10, isReloading: true };

function createGunHarness() {
  const state = createInitialRuntimeState();
  state.waveSchedule = createWaveScheduleProgress(
    1,
    createWaveDefinition({
      groups: [
        createSpawnGroup({
          startOffsetSeconds: 100,
          enemyId: "basic",
          count: 1,
          intervalSeconds: 0,
          pattern: "random-perimeter",
        }),
      ],
      maxActiveEnemies: 1,
    }),
  );
  const target = {
    ...createBasicEnemyState(state.nextEnemyId, {
      x: state.player.position.x + 120,
      y: state.player.position.y,
    }),
    phase: "active" as const,
    currentHealth: 100,
    movementSpeedUnitsPerSecond: 0,
  };
  state.enemies.push(target);
  state.nextEnemyId += 1;
  const onStatus = vi.fn((snapshot: GameStatusSnapshot) => ({
    snapshot,
    projectileIds: state.projectiles.map(({ id }) => id),
    nextProjectileId: state.nextProjectileId,
    attackAt: state.nextAttackAtSeconds,
  }));
  const session = new GameRuntimeSession(
    state,
    new ZeroMovementInput(),
    null,
    new SeededRandomSource(42),
    new SeededRandomSource(84),
    null,
    onStatus,
  );
  const controller = new GameControllerImpl(session);
  controller.start();

  return { controller, onStatus, session, state, target };
}

function advanceBy(session: GameRuntimeSession, seconds: number): void {
  for (let elapsed = 0; elapsed < seconds; elapsed += STEP_SECONDS) {
    session.fixedUpdate(STEP_SECONDS);
  }
}

function emptyGun(session: GameRuntimeSession): void {
  advanceBy(session, STEP_SECONDS + 9 * 1.5);
}

describe("GameRuntimeSession gun magazine", () => {
  it("commits the ninth and tenth shots and waits for the reload deadline", () => {
    const { onStatus, session, state } = createGunHarness();
    expect(onStatus).toHaveBeenLastCalledWith(
      expect.objectContaining({ gunAmmo: FULL_AMMO }),
    );

    advanceBy(session, STEP_SECONDS + 8 * 1.5);
    expect(state.gunMagazine).toEqual({ rounds: 1, reloadAtSeconds: null });
    expect(state.projectiles.map(({ id }) => id)).toEqual([9]);

    onStatus.mockClear();
    advanceBy(session, 1.5);
    const lastShotAt = state.simulationTimeSeconds;
    expect(state.gunMagazine).toEqual({
      rounds: 0,
      reloadAtSeconds: lastShotAt + 2,
    });
    expect(onStatus).toHaveBeenCalledOnce();
    expect(onStatus.mock.results[0]?.value).toMatchObject({
      snapshot: { gunAmmo: EMPTY_AMMO },
      projectileIds: [10],
      nextProjectileId: 11,
      attackAt: lastShotAt + 1.5,
    });
    const emptyAmmo = onStatus.mock.calls[0]?.[0].gunAmmo;
    expect(Object.isFrozen(emptyAmmo)).toBe(true);

    onStatus.mockClear();
    advanceBy(session, 2 - STEP_SECONDS);
    expect(state.simulationTimeSeconds).toBe(lastShotAt + 2 - STEP_SECONDS);
    expect(state.nextAttackAtSeconds).toBe(lastShotAt + 1.5);
    expect(state.nextProjectileId).toBe(11);
    expect(state.gunMagazine).toEqual({
      rounds: 0,
      reloadAtSeconds: lastShotAt + 2,
    });
    expect(onStatus).not.toHaveBeenCalled();

    session.fixedUpdate(STEP_SECONDS);
    expect(state.simulationTimeSeconds).toBe(lastShotAt + 2);
    expect(state.projectiles.map(({ id }) => id)).toEqual([11]);
    expect(state.gunMagazine).toEqual({ rounds: 9, reloadAtSeconds: null });
    expect(onStatus).toHaveBeenCalledOnce();
    expect(onStatus).toHaveBeenLastCalledWith(
      expect.objectContaining({
        gunAmmo: { rounds: 9, capacity: 10, isReloading: false },
      }),
    );
    expect(emptyAmmo).toEqual(EMPTY_AMMO);
  });

  it("preserves a partial magazine while holstered", () => {
    const { controller, onStatus, session, state } = createGunHarness();
    session.fixedUpdate(STEP_SECONDS);
    expect(state.gunMagazine.rounds).toBe(9);

    onStatus.mockClear();
    expect(controller.selectWeapon("knife")).toBe(true);
    advanceBy(session, 3);
    expect(state.gunMagazine).toEqual({ rounds: 9, reloadAtSeconds: null });
    expect(state.nextProjectileId).toBe(2);
    expect(onStatus).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        selectedWeapon: "knife",
        gunAmmo: { ...FULL_AMMO, rounds: 9 },
      }),
    );

    expect(controller.selectWeapon("gun")).toBe(true);
    session.fixedUpdate(STEP_SECONDS);
    expect(state.nextProjectileId).toBe(3);
    expect(state.gunMagazine.rounds).toBe(8);
  });

  it("refills a holstered gun exactly once at the deadline", () => {
    const { controller, onStatus, session, state } = createGunHarness();
    emptyGun(session);
    const deadline = state.gunMagazine.reloadAtSeconds;
    expect(deadline).toBe(state.simulationTimeSeconds + 2);

    onStatus.mockClear();
    expect(controller.selectWeapon("knife")).toBe(true);
    advanceBy(session, 2 - STEP_SECONDS);
    expect(state.gunMagazine).toEqual({ rounds: 0, reloadAtSeconds: deadline });
    expect(onStatus).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ selectedWeapon: "knife", gunAmmo: EMPTY_AMMO }),
    );
    onStatus.mockClear();

    session.fixedUpdate(STEP_SECONDS);
    expect(state.simulationTimeSeconds).toBe(deadline);
    expect(state.gunMagazine).toEqual({ rounds: 10, reloadAtSeconds: null });
    expect(onStatus).toHaveBeenLastCalledWith(
      expect.objectContaining({ gunAmmo: FULL_AMMO }),
    );

    advanceBy(session, 3);
    expect(onStatus).toHaveBeenCalledOnce();
    expect(state.nextProjectileId).toBe(11);
    expect(state.gunMagazine).toEqual({ rounds: 10, reloadAtSeconds: null });
  });

  it("freezes an active reload while paused and refills without a target", () => {
    vi.useFakeTimers();
    try {
      const { onStatus, session, state } = createGunHarness();
      emptyGun(session);
      state.enemies = [];
      advanceBy(session, 0.5);
      const pausedTime = state.simulationTimeSeconds;
      const deadline = state.gunMagazine.reloadAtSeconds;
      expect(deadline).toBe(pausedTime + 1.5);

      expect(session.pause()).toBe(true);
      vi.advanceTimersByTime(10_000);
      session.fixedUpdate(10);
      expect(state.simulationTimeSeconds).toBe(pausedTime);
      expect(state.gunMagazine).toEqual({
        rounds: 0,
        reloadAtSeconds: deadline,
      });

      expect(session.resume()).toBe(true);
      onStatus.mockClear();
      advanceBy(session, 1.5 - STEP_SECONDS);
      expect(state.gunMagazine.rounds).toBe(0);
      expect(onStatus).not.toHaveBeenCalled();

      session.fixedUpdate(STEP_SECONDS);
      expect(state.simulationTimeSeconds).toBe(deadline);
      expect(state.nextProjectileId).toBe(11);
      expect(onStatus).toHaveBeenCalledOnce();
      expect(onStatus).toHaveBeenLastCalledWith(
        expect.objectContaining({ gunAmmo: FULL_AMMO }),
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it("spends nothing without a target and starts replay at full capacity", () => {
    const { onStatus, session, state, target } = createGunHarness();
    state.enemies = [];
    const startPosition = { ...state.player.position };
    onStatus.mockClear();

    advanceBy(session, 4);
    expect(state.player.position).toEqual(startPosition);
    expect(state.gunMagazine).toEqual({ rounds: 10, reloadAtSeconds: null });
    expect(state.nextProjectileId).toBe(1);
    expect(state.nextAttackAtSeconds).toBe(0);
    expect(onStatus).not.toHaveBeenCalled();

    state.enemies.push(target);
    emptyGun(session);
    expect(onStatus).toHaveBeenLastCalledWith(
      expect.objectContaining({ gunAmmo: EMPTY_AMMO }),
    );

    session.restart();
    expect(onStatus).toHaveBeenLastCalledWith(
      expect.objectContaining({ phase: "playing", gunAmmo: FULL_AMMO }),
    );
  });
});
