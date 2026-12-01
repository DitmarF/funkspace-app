import { describe, expect, it, vi } from "vitest";
import type { GamePresentationPort } from "../domain/GamePresentationPort.js";
import {
  calculateLogicalViewSize,
  createCenteredView,
} from "../domain/arena/WorldView.js";
import { createBasicEnemyState } from "../domain/enemies/EnemyState.js";
import { doesCircleIntersectBounds } from "../domain/geometry/index.js";
import {
  createMovementIntent,
  ZERO_MOVEMENT_INTENT,
} from "../domain/movement/index.js";
import { ENTRY_LEAD_SECONDS } from "../domain/spawning/index.js";
import { createInitialRuntimeState } from "../domain/state/RuntimeState.js";
import { countEnemiesOccupyingWaveCapacity } from "../domain/waves/index.js";
import { FIXED_SIMULATION_STEP_SECONDS as STEP } from "../infrastructure/loop/FixedStepLoop.js";
import { SeededRandomSource } from "../infrastructure/random/SeededRandomSource.js";
import { GameRuntimeSession } from "./GameRuntimeSession.js";

describe("last normal enemy returns by ordinary pursuit", () => {
  it.each([
    {
      scenario: "opposite corners",
      playerStart: { x: -528, y: -388 },
      enemyStart: { x: 888, y: 1028 },
      kiteTicks: 0,
      returnTicks: 1443,
    },
    {
      scenario: "ten-second kite then stop",
      playerStart: { x: -400, y: 320 },
      enemyStart: { x: -528, y: 320 },
      kiteTicks: 600,
      returnTicks: 347,
    },
  ])(
    "preserves and legitimately clears the survivor after $scenario",
    ({ playerStart, enemyStart, kiteTicks, returnTicks }) => {
      const state = createInitialRuntimeState();
      const schedule = state.waveSchedule!;
      schedule.nextScheduledSpawnIndex = schedule.requests.length;
      state.player.position = { ...playerStart };
      // Isolate return time, then use the real automatic attack to clear.
      state.nextAttackAtSeconds = 100;
      const enemy = createBasicEnemyState(1, enemyStart);
      enemy.phase = "active";
      state.enemies.push(enemy);
      state.nextEnemyId = 2;
      const presentation = {
        render: vi.fn<GamePresentationPort["render"]>(),
        setTheme: vi.fn(),
        destroy: vi.fn(),
      };
      let intent = createMovementIntent(1, 0);
      const session = new GameRuntimeSession(
        state,
        {
          readMovementIntent: () => intent,
          reset: () => {
            intent = ZERO_MOVEMENT_INTENT;
          },
          destroy: () => {},
        },
        presentation,
        new SeededRandomSource(1),
        new SeededRandomSource(2),
      );
      const { bounds, view } = state.world;
      const viewSize = calculateLogicalViewSize(view, view.minAspect);
      const visible = () =>
        doesCircleIntersectBounds(
          enemy.position,
          enemy.collisionRadius,
          createCenteredView(state.player.position, viewSize),
        );
      const upperBound =
        Math.hypot(bounds.width, bounds.height) /
          enemy.movementSpeedUnitsPerSecond +
        ENTRY_LEAD_SECONDS +
        STEP;

      session.start();
      for (let tick = 0; tick < kiteTicks; tick += 1) session.fixedUpdate(STEP);
      intent = ZERO_MOVEMENT_INTENT;
      const stoppedAt = state.simulationTimeSeconds;
      expect(visible()).toBe(false);
      session.render();
      expect(presentation.render.mock.lastCall?.[0].lastNormalEnemyId).toBe(1);
      expect(countEnemiesOccupyingWaveCapacity(state.enemies)).toBe(1);
      expect(state.killCount).toBe(0);

      for (let tick = 1; tick <= returnTicks; tick += 1) {
        session.fixedUpdate(STEP);
        expect(visible()).toBe(tick === returnTicks);
      }
      const returnSeconds = state.simulationTimeSeconds - stoppedAt;
      expect(returnSeconds).toBeCloseTo(returnTicks * STEP, 8);
      expect(returnSeconds).toBeLessThan(upperBound);
      expect(state.enemies[0]).toBe(enemy);
      expect(enemy).toMatchObject({ id: 1, phase: "active", currentHealth: 1 });
      expect(countEnemiesOccupyingWaveCapacity(state.enemies)).toBe(1);
      expect(state.nextEnemyId).toBe(2);
      expect(schedule.nextScheduledSpawnIndex).toBe(schedule.requests.length);
      expect(state.killCount).toBe(0);

      state.nextAttackAtSeconds = 0;
      for (let tick = 0; tick < 240 && session.phase === "playing"; tick += 1) {
        session.fixedUpdate(STEP);
      }
      expect(session.phase).toBe("choosing-upgrade");
      expect(state.killCount).toBe(1);
      expect(state.nextEnemyId).toBe(2);
      session.render();
      expect(
        presentation.render.mock.lastCall?.[0].lastNormalEnemyId,
      ).toBeUndefined();
      session.destroy();
    },
  );
});
