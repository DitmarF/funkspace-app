import { describe, expect, it } from "vitest";
import {
  calculateLogicalViewSize,
  createCenteredView,
} from "../domain/arena/WorldView.js";
import { createChargerBossState } from "../domain/enemies/ChargerBoss.js";
import { createBasicEnemyState } from "../domain/enemies/index.js";
import { doesCircleIntersectBounds } from "../domain/geometry/index.js";
import {
  createMovementIntent,
  ZERO_MOVEMENT_INTENT,
} from "../domain/movement/index.js";
import { createInitialRuntimeState } from "../domain/state/index.js";
import {
  createSpawnGroup,
  createWaveDefinition,
  createWaveScheduleProgress,
} from "../domain/waves/index.js";
import { FIXED_SIMULATION_STEP_SECONDS } from "../infrastructure/loop/FixedStepLoop.js";
import { SeededRandomSource } from "../infrastructure/random/SeededRandomSource.js";
import { GameRuntimeSession } from "./GameRuntimeSession.js";

function createShotgunHarness() {
  const state = createInitialRuntimeState();
  state.selectedWeapon = "shotgun";
  // Keep the wave open so it never clears a pellet during a collision check.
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
      maxActiveEnemies: 6,
    }),
  );
  let movement = ZERO_MOVEMENT_INTENT;
  let aspect = 16 / 9;
  const readLogicalViewSize = () =>
    calculateLogicalViewSize(state.world.view, aspect);
  const session = new GameRuntimeSession(
    state,
    {
      readMovementIntent: () => movement,
      reset: () => {
        movement = ZERO_MOVEMENT_INTENT;
      },
      destroy: () => {},
    },
    {
      readLogicalViewSize,
      render: () => {},
      setTheme: () => {},
      destroy: () => {},
    },
    new SeededRandomSource(42),
    new SeededRandomSource(84),
  );
  session.start();

  const addNormal = (offsetX: number, offsetY = 0) => {
    const enemy = {
      ...createBasicEnemyState(state.nextEnemyId, {
        x: state.player.position.x + offsetX,
        y: state.player.position.y + offsetY,
      }),
      phase: "active" as const,
      movementSpeedUnitsPerSecond: 0,
    };
    state.enemies.push(enemy);
    state.nextEnemyId += 1;
    return enemy;
  };

  return {
    state,
    addNormal,
    step: (count = 1) => {
      for (let tick = 0; tick < count; tick += 1)
        session.fixedUpdate(FIXED_SIMULATION_STEP_SECONDS);
    },
    getView: () =>
      createCenteredView(state.player.position, readLogicalViewSize()),
    panAndNarrow: () => {
      movement = createMovementIntent(-1, 0);
      aspect = 9 / 16;
    },
  };
}

describe("GameRuntimeSession shotgun collision", () => {
  it("damages the same surviving charger with all three pellets", () => {
    const { state, step } = createShotgunHarness();
    const boss = createChargerBossState(state.nextEnemyId, {
      x: state.player.position.x + 55,
      y: state.player.position.y,
    });
    boss.phase = "active";
    boss.action = { phase: "recovery", endsAtSeconds: 1 };
    state.enemies.push(boss);
    state.nextEnemyId += 1;
    const initialHealth = boss.currentHealth;

    step();
    expect(state.projectiles.map(({ id }) => id)).toEqual([1, 2, 3]);
    step(5);

    expect(boss.currentHealth).toBe(initialHealth - 3);
    expect(boss.phase).toBe("active");
    expect(state.projectiles).toEqual([]);
    expect(state.killCount).toBe(0);
  });

  it("resolves overlapping enemies by ID and keeps a pellet that has no living target", () => {
    const { state, step, addNormal } = createShotgunHarness();
    const lowerId = addNormal(52);
    const higherId = addNormal(52);
    state.enemies.reverse();

    step(7);
    expect(lowerId).toMatchObject({ phase: "dying", currentHealth: 0 });
    expect(higherId).toMatchObject({ phase: "active", currentHealth: 1 });
    expect(state.projectiles.map(({ id }) => id)).toEqual([1, 3]);
    expect(state.killCount).toBe(1);

    step();
    expect(higherId).toMatchObject({ phase: "dying", currentHealth: 0 });
    expect(state.projectiles.map(({ id }) => id)).toEqual([3]);
    expect(state.killCount).toBe(2);

    step(24);
    expect(state.projectiles).toEqual([]);
    expect(state.killCount).toBe(2);
    expect([lowerId.currentHealth, higherId.currentHealth]).toEqual([0, 0]);
  });

  it("misses a normal enemy centered in the gap between two rays", () => {
    const { state, step, addNormal } = createShotgunHarness();
    const aim = addNormal(130);
    const angle = Math.PI / 30;
    const gap = addNormal(159 * Math.cos(angle), 159 * Math.sin(angle));

    step();
    expect(state.projectiles.map(({ id }) => id)).toEqual([1, 2, 3]);
    // Let every pellet pass through its captured ray after the target moves.
    aim.position.y += 80;
    step(23);
    expect(state.projectiles).toHaveLength(3);

    step(8);
    expect(state.projectiles).toEqual([]);
    expect([aim.currentHealth, gap.currentHealth]).toEqual([1, 1]);
    expect(state.killCount).toBe(0);
  });

  it("keeps offscreen pellets until their travel limit after a pan and resize", () => {
    function runVolley(changeView: boolean) {
      const { state, step, addNormal, getView, panAndNarrow } =
        createShotgunHarness();
      const aim = addNormal(144);
      const launchX = state.player.position.x;
      step();
      const firedPellets = [...state.projectiles];
      expect(firedPellets).toHaveLength(3);

      if (changeView) panAndNarrow();
      step(28);
      if (changeView) expect(state.player.position.x).toBeLessThan(launchX);
      expect(state.projectiles.map(({ id }) => id)).toEqual([1, 3]);
      const nearLimit = [...state.projectiles];
      for (const pellet of nearLimit) {
        expect(pellet.distanceTravelledUnits).toBeCloseTo((29 * 320) / 60);
        expect(
          doesCircleIntersectBounds(
            pellet.position,
            pellet.collisionRadius,
            getView(),
          ),
        ).toBe(!changeView);
      }

      step(2);
      expect(state.projectiles).toEqual([]);
      expect(state.killCount).toBe(1);
      expect(aim.currentHealth).toBe(0);
      for (const pellet of nearLimit) {
        expect(pellet.distanceTravelledUnits).toBe(160);
        expect(
          doesCircleIntersectBounds(
            pellet.position,
            pellet.collisionRadius,
            state.world.bounds,
          ),
        ).toBe(true);
      }
      return firedPellets;
    }

    expect(runVolley(true)).toEqual(runVolley(false));
  });
});
