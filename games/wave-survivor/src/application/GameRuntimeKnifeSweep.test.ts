import { describe, expect, it } from "vitest";
import type { GameRenderSnapshot } from "../domain/GamePresentationPort.js";
import { calculateLogicalViewSize } from "../domain/arena/WorldView.js";
import { createBasicEnemyState } from "../domain/enemies/index.js";
import {
  createMovementIntent,
  ZERO_MOVEMENT_INTENT,
} from "../domain/movement/index.js";
import { createInitialRuntimeState } from "../domain/state/index.js";
import { createRunUpgradeState } from "../domain/upgrades/index.js";
import {
  createSpawnGroup,
  createWaveDefinition,
  createWaveScheduleProgress,
} from "../domain/waves/index.js";
import { SeededRandomSource } from "../infrastructure/random/SeededRandomSource.js";
import { GameRuntimeSession } from "./GameRuntimeSession.js";

const STEP_SECONDS = 1 / 32;

function createKnifeHarness() {
  const state = createInitialRuntimeState();
  state.selectedWeapon = "knife";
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
  let aspect = 9 / 16;
  let latestSnapshot: GameRenderSnapshot | undefined;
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
      readLogicalViewSize: () =>
        calculateLogicalViewSize(state.world.view, aspect),
      render: (snapshot) => {
        latestSnapshot = snapshot;
      },
      setTheme: () => {},
      destroy: () => {},
    },
    new SeededRandomSource(42),
    new SeededRandomSource(84),
  );
  session.start();

  const addTarget = (offsetX: number, offsetY: number, currentHealth = 3) => {
    const enemy = {
      ...createBasicEnemyState(state.nextEnemyId, {
        x: state.player.position.x + offsetX,
        y: state.player.position.y + offsetY,
      }),
      phase: "active" as const,
      movementSpeedUnitsPerSecond: 0,
      currentHealth,
    };
    state.enemies.push(enemy);
    state.nextEnemyId += 1;
    return enemy;
  };

  return {
    addTarget,
    move: (x: number, y: number) => {
      movement = createMovementIntent(x, y);
    },
    render: () => {
      session.render();
      if (!latestSnapshot) throw new Error("Expected a render snapshot.");
      return latestSnapshot;
    },
    resize: (newAspect: number) => {
      aspect = newAspect;
    },
    session,
    state,
  };
}

describe("GameRuntimeSession automatic knife sweep", () => {
  it("aims at the nearest target and hits each enemy in the sector once", () => {
    const { addTarget, render, session, state } = createKnifeHarness();
    const behind = addTarget(0, -30);
    const outsideAngle = addTarget(34, 12);
    const outsideRadius = addTarget(0, 48.01);
    const otherInside = addTarget(18, 40);
    const nearest = addTarget(0, 28);
    const origin = { ...state.player.position };
    state.gunMagazine = { rounds: 6, reloadAtSeconds: null };
    state.upgrades = createRunUpgradeState({ "rapid-fire": 5 });

    session.fixedUpdate(STEP_SECONDS);

    expect([nearest.currentHealth, otherInside.currentHealth]).toEqual([2, 2]);
    expect(
      [behind, outsideAngle, outsideRadius].map(
        ({ currentHealth }) => currentHealth,
      ),
    ).toEqual([3, 3, 3]);
    expect(state.gunMagazine).toEqual({ rounds: 6, reloadAtSeconds: null });
    expect(state.projectiles).toEqual([]);
    expect(state.nextAttackAtSeconds).toBe(STEP_SECONDS + 0.8);
    expect(render().knifeSweep).toEqual({
      origin,
      facing: { x: 0, y: 1 },
      radius: 48,
      halfAngleRadians: Math.PI / 3,
    });

    session.fixedUpdate(0.8 - STEP_SECONDS);
    expect([nearest.currentHealth, otherInside.currentHealth]).toEqual([2, 2]);
    session.fixedUpdate(STEP_SECONDS);
    expect([nearest.currentHealth, otherInside.currentHealth]).toEqual([1, 1]);
  });

  it("keeps the cue at the committed origin through movement, resize, and pause", () => {
    const { addTarget, move, render, resize, session } = createKnifeHarness();
    const target = addTarget(36, 0);
    session.fixedUpdate(STEP_SECONDS);
    const atSwing = render();
    expect(atSwing.knifeSweep).toBeDefined();
    expect(render().knifeSweep).toEqual(atSwing.knifeSweep);
    expect(target.currentHealth).toBe(2);

    move(-1, 0);
    resize(16 / 9);
    session.fixedUpdate(2 * STEP_SECONDS);
    const afterPan = render();
    expect(afterPan.playerX).toBeLessThan(atSwing.playerX);
    expect(afterPan.knifeSweep).toEqual(atSwing.knifeSweep);
    expect(afterPan.knifeFacing).toEqual({ x: 1, y: 0 });
    expect(target.currentHealth).toBe(2);

    expect(session.pause()).toBe(true);
    session.fixedUpdate(10);
    expect(render().knifeSweep).toEqual(atSwing.knifeSweep);
    expect(session.resume()).toBe(true);
    session.fixedUpdate(3 * STEP_SECONDS);
    expect(render().knifeSweep).toBeUndefined();
    expect(target.currentHealth).toBe(2);

    session.restart();
    expect(render()).not.toHaveProperty("knifeFacing");
    expect(render()).not.toHaveProperty("knifeSweep");
  });

  it("uses the initial right-facing direction and defeats a contact enemy first", () => {
    const { addTarget, render, session, state } = createKnifeHarness();
    const touching = addTarget(0, 0, 1);
    const inFront = addTarget(36, 0);
    const behind = addTarget(-36, 0);
    expect(render().knifeFacing).toEqual({ x: 1, y: 0 });

    session.fixedUpdate(STEP_SECONDS);
    expect(render().knifeSweep?.facing).toEqual({ x: 1, y: 0 });
    expect(touching).toMatchObject({ currentHealth: 0, phase: "dying" });
    expect(inFront.currentHealth).toBe(2);
    expect(behind.currentHealth).toBe(3);
    expect(state.killCount).toBe(1);
    expect(state.player.currentHealth).toBe(3);

    session.fixedUpdate(0.5);
    expect(state.enemies).not.toContain(touching);
    expect(state.killCount).toBe(1);
    expect(state.player.currentHealth).toBe(3);
  });

  it("uses the last attack facing when the next target shares the player center", () => {
    const { addTarget, render, session, state } = createKnifeHarness();
    addTarget(0, -36);
    session.fixedUpdate(STEP_SECONDS);
    expect(render().knifeFacing).toEqual({ x: 0, y: -1 });

    const touching = addTarget(0, 0, 1);
    const toTheRight = addTarget(36, 0);
    session.fixedUpdate(
      state.nextAttackAtSeconds - state.simulationTimeSeconds,
    );
    expect(render().knifeSweep?.facing).toEqual({ x: 0, y: -1 });
    expect(touching.currentHealth).toBe(0);
    expect(toTheRight.currentHealth).toBe(3);
  });
});
