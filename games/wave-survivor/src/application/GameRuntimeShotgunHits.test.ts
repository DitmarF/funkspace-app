import { describe, expect, it } from "vitest";
import {
  createWorldDefinition,
  PROTOTYPE_WORLD,
} from "../domain/arena/WorldDefinition.js";
import {
  calculateLogicalViewSize,
  createCenteredView,
} from "../domain/arena/WorldView.js";
import { SHOTGUN_DEFINITION } from "../domain/combat/WeaponDefinition.js";
import { createChargerBossState } from "../domain/enemies/ChargerBoss.js";
import {
  BASIC_ENEMY_DEFINITION,
  createBasicEnemyState,
} from "../domain/enemies/index.js";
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

const PELLET_DISTANCE_PER_TICK =
  SHOTGUN_DEFINITION.projectileSpeedUnitsPerSecond *
  FIXED_SIMULATION_STEP_SECONDS;
const PELLET_TRAVEL_TICKS = Math.ceil(
  SHOTGUN_DEFINITION.projectileTravelUnits / PELLET_DISTANCE_PER_TICK,
);

function createShotgunHarness(world = PROTOTYPE_WORLD) {
  const state = createInitialRuntimeState(world);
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

  const addNormal = (
    offsetX: number,
    offsetY = 0,
    collisionRadius = BASIC_ENEMY_DEFINITION.collisionRadius,
  ) => {
    const enemy = {
      ...createBasicEnemyState(state.nextEnemyId, {
        x: state.player.position.x + offsetX,
        y: state.player.position.y + offsetY,
      }),
      phase: "active" as const,
      collisionRadius,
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
  it("damages the same surviving charger with all six pellets", () => {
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
    expect(state.projectiles.map(({ id }) => id)).toEqual([1, 2, 3, 4, 5, 6]);
    step(5);
    expect(boss.currentHealth).toBe(initialHealth - 4);
    expect(state.projectiles.map(({ id }) => id)).toEqual([1, 6]);

    step();
    expect(boss.currentHealth).toBe(initialHealth - 6);
    expect(boss.phase).toBe("active");
    expect(state.projectiles).toEqual([]);
    expect(state.killCount).toBe(0);
  });

  it("resolves overlapping enemies by ID and keeps pellets that have no living target", () => {
    const { state, step, addNormal } = createShotgunHarness();
    const lowerId = addNormal(52);
    lowerId.currentHealth = 2;
    const higherId = addNormal(52);
    state.enemies.reverse();

    step(7);
    expect(lowerId).toMatchObject({ phase: "dying", currentHealth: 0 });
    expect(higherId).toMatchObject({ phase: "active", currentHealth: 1 });
    expect(state.projectiles.map(({ id }) => id)).toEqual([1, 2, 5, 6]);
    expect(state.killCount).toBe(1);

    step();
    expect(higherId).toMatchObject({ phase: "dying", currentHealth: 0 });
    expect(state.projectiles.map(({ id }) => id)).toEqual([1, 5, 6]);
    expect(state.killCount).toBe(2);

    step(PELLET_TRAVEL_TICKS - 8);
    expect(state.projectiles).toEqual([]);
    expect(state.killCount).toBe(2);
    expect([lowerId.currentHealth, higherId.currentHealth]).toEqual([0, 0]);
  });

  it("misses a small enemy just outside the outer pellet path", () => {
    const { state, step, addNormal } = createShotgunHarness();
    const aim = addNormal(48);
    const angle =
      ((SHOTGUN_DEFINITION.pelletSpreadDegrees / 2 + 6) * Math.PI) / 180;
    const distance = SHOTGUN_DEFINITION.projectileTravelUnits - 1;
    // At this distance, the center stays beyond the combined collision radius.
    const outsideFan = addNormal(
      distance * Math.cos(angle),
      distance * Math.sin(angle),
      2,
    );

    step();
    expect(state.projectiles.map(({ id }) => id)).toEqual([1, 2, 3, 4, 5, 6]);
    // Let every pellet pass through its captured ray after the target moves.
    aim.position.y += 80;
    step(PELLET_TRAVEL_TICKS - 2);
    expect(state.projectiles).toHaveLength(6);

    step();
    expect(state.projectiles).toEqual([]);
    expect([aim.currentHealth, outsideFan.currentHealth]).toEqual([1, 1]);
    expect(state.killCount).toBe(0);
  });

  it("keeps offscreen pellets until their travel limit after a pan and resize", () => {
    // Use a close logical view to exercise offscreen flight at the new range.
    const world = createWorldDefinition({
      ...PROTOTYPE_WORLD,
      view: { ...PROTOTYPE_WORLD.view, area: 132 ** 2 },
    });
    function runVolley(changeView: boolean) {
      const { state, step, addNormal, getView, panAndNarrow } =
        createShotgunHarness(world);
      const aim = addNormal(52, 0, 4);
      const launchX = state.player.position.x;
      step();
      const firedPellets = [...state.projectiles];
      expect(firedPellets).toHaveLength(6);

      if (changeView) panAndNarrow();
      step(PELLET_TRAVEL_TICKS - 2);
      if (changeView) expect(state.player.position.x).toBeLessThan(launchX);
      expect(state.projectiles.map(({ id }) => id)).toEqual([1, 2, 4, 5, 6]);
      const nearLimit = [...state.projectiles];
      for (const pellet of nearLimit) {
        expect(pellet.distanceTravelledUnits).toBeCloseTo(
          (PELLET_TRAVEL_TICKS - 1) * PELLET_DISTANCE_PER_TICK,
        );
        expect(
          doesCircleIntersectBounds(
            pellet.position,
            pellet.collisionRadius,
            getView(),
          ),
        ).toBe(!changeView);
      }

      step();
      expect(state.projectiles).toEqual([]);
      expect(state.killCount).toBe(1);
      expect(aim.currentHealth).toBe(0);
      for (const pellet of nearLimit) {
        expect(pellet.distanceTravelledUnits).toBe(
          SHOTGUN_DEFINITION.projectileTravelUnits,
        );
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
