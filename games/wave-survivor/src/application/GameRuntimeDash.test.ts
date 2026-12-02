import { describe, expect, it } from "vitest";
import type {
  GamePresentationPort,
  GameRenderSnapshot,
} from "../domain/GamePresentationPort.js";
import { createBasicEnemyState } from "../domain/enemies/index.js";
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
import type { GameStatusSnapshot } from "../GameStatusSnapshot.js";
import { FIXED_SIMULATION_STEP_SECONDS } from "../infrastructure/loop/FixedStepLoop.js";
import { SeededRandomSource } from "../infrastructure/random/SeededRandomSource.js";
import { GameControllerImpl } from "./GameControllerImpl.js";
import { GameRuntimeSession } from "./GameRuntimeSession.js";

function createHarness() {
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
      maxActiveEnemies: 2,
    }),
  );
  let movement = ZERO_MOVEMENT_INTENT;
  const statuses: GameStatusSnapshot[] = [];
  const snapshots: GameRenderSnapshot[] = [];
  const presentation: GamePresentationPort = {
    render: (snapshot) => snapshots.push(snapshot),
    setTheme: () => {},
    destroy: () => {},
  };
  const session = new GameRuntimeSession(
    state,
    {
      readMovementIntent: () => movement,
      reset: () => {
        movement = ZERO_MOVEMENT_INTENT;
      },
      destroy: () => {},
    },
    presentation,
    new SeededRandomSource(42),
    new SeededRandomSource(84),
    null,
    (status) => statuses.push(status),
  );
  const controller = new GameControllerImpl(session);
  const addTarget = (offset: number, health = 10) => {
    const enemy = {
      ...createBasicEnemyState(state.nextEnemyId, {
        x: state.player.position.x + offset,
        y: state.player.position.y,
      }),
      phase: "active" as const,
      movementSpeedUnitsPerSecond: 0,
      currentHealth: health,
    };
    state.enemies.push(enemy);
    state.nextEnemyId += 1;
    return enemy;
  };
  return {
    addTarget,
    controller,
    session,
    state,
    statuses,
    move: (x: number, y: number) => {
      movement = createMovementIntent(x, y);
    },
    render: () => {
      session.render();
      return snapshots.at(-1);
    },
  };
}

describe("public Dash", () => {
  it("coalesces requests, publishes only committed recharge, and requires a fresh request at readiness", () => {
    const { controller, session, state, statuses, render } = createHarness();
    const origin = { ...state.player.position };
    expect(controller.requestDash()).toBe(false);
    controller.start();
    expect(render()?.dashFacing).toEqual({ x: 1, y: 0 });
    const startedStatus = statuses.at(-1);

    expect(controller.requestDash()).toBe(true);
    expect(controller.requestDash()).toBe(true);
    expect(statuses.at(-1)).toBe(startedStatus);
    expect(state.player.position).toEqual(origin);
    session.fixedUpdate(0.125);
    expect(render()).toMatchObject({
      dashFacing: { x: 1, y: 0 },
      isPlayerInvulnerable: true,
    });
    expect(state.dashReadyAtSeconds).toBe(5);
    expect(statuses.at(-1)?.dashReady).toBe(false);

    expect(controller.requestDash()).toBe(false);
    session.fixedUpdate(4.75);
    expect(state.player.position).toEqual({ x: origin.x + 64, y: origin.y });
    expect(state.activeDash).toBeNull();
    expect(render()?.isPlayerInvulnerable).toBe(false);
    expect(controller.requestDash()).toBe(false);
    session.fixedUpdate(0.125);
    expect(state.simulationTimeSeconds).toBe(5);
    expect(statuses.map(({ dashReady }) => dashReady)).toEqual([
      true,
      true,
      false,
      true,
    ]);
    session.fixedUpdate(0.125);
    expect(state.player.position).toEqual({ x: origin.x + 64, y: origin.y });
    expect(state.dashReadyAtSeconds).toBe(5);

    expect(controller.requestDash()).toBe(true);
    session.fixedUpdate(0.125);
    expect(state.dashReadyAtSeconds).toBe(10.125);
  });

  it("recharges on the 300th production step after activation", () => {
    const { controller, session, state, statuses } = createHarness();
    controller.start();
    expect(controller.requestDash()).toBe(true);

    for (let step = 0; step < 299; step += 1) {
      session.fixedUpdate(FIXED_SIMULATION_STEP_SECONDS);
    }
    expect(statuses.at(-1)?.dashReady).toBe(false);
    expect(controller.requestDash()).toBe(false);

    session.fixedUpdate(FIXED_SIMULATION_STEP_SECONDS);
    expect(state.simulationTimeSeconds).toBeCloseTo(5, 12);
    expect(statuses.at(-1)?.dashReady).toBe(true);
    expect(controller.requestDash()).toBe(true);
  });

  it("normalizes the burst, freezes it on pause, and keeps its direction through resume", () => {
    const { controller, session, state, move, render } = createHarness();
    controller.start();
    const origin = { ...state.player.position };
    move(0.25, -0.25);
    expect(controller.requestDash()).toBe(true);
    session.fixedUpdate(0.0625);
    const burst = state.activeDash;
    const midpoint = { ...state.player.position };
    expect(burst?.elapsedSeconds).toBe(0.0625);
    expect(midpoint.x - origin.x).toBeCloseTo(
      (64 * 0.0625) / (0.18 * Math.SQRT2),
    );

    controller.pause();
    expect(controller.requestDash()).toBe(false);
    session.fixedUpdate(10);
    expect(state.simulationTimeSeconds).toBe(0.0625);
    expect(state.activeDash).toBe(burst);
    expect(state.player.position).toEqual(midpoint);
    expect(state.dashReadyAtSeconds).toBe(5);

    controller.resume();
    move(-1, 0);
    session.fixedUpdate(0.0625);
    expect(render()?.dashFacing).toEqual(burst?.direction);
    session.fixedUpdate(0.18 - 0.125);
    expect(state.activeDash).toBeNull();
    expect(state.player.position.x - origin.x).toBeCloseTo(64 / Math.SQRT2, 10);
    expect(state.player.position.y - origin.y).toBeCloseTo(
      -64 / Math.SQRT2,
      10,
    );
    expect(render()?.dashFacing).toEqual({ x: -1, y: 0 });
  });

  it("uses the last nonzero movement when Dash is requested at rest", () => {
    const { controller, session, state, move } = createHarness();
    controller.start();
    move(0, -0.25);
    session.fixedUpdate(0.125);
    const origin = { ...state.player.position };
    move(0, 0);
    expect(controller.requestDash()).toBe(true);
    session.fixedUpdate(0.25);
    expect(state.player.position).toEqual({ x: origin.x, y: origin.y - 64 });
  });

  it("rejects a blocked burst without recharge and charges for a partial diagonal burst", () => {
    const { controller, session, state, move, statuses } = createHarness();
    const { bounds } = state.world;
    const edge = bounds.x + bounds.width - state.player.collisionRadius;
    state.player.position.x = edge;
    controller.start();
    const startedStatus = statuses.at(-1);
    const y = state.player.position.y;
    expect(controller.requestDash()).toBe(true);
    session.fixedUpdate(0.125);
    expect(state.player.position).toEqual({ x: edge, y });
    expect(state.dashReadyAtSeconds).toBe(0);
    expect(statuses.at(-1)).toBe(startedStatus);

    state.player.position.x = edge - 15;
    move(1, -1);
    expect(controller.requestDash()).toBe(true);
    session.fixedUpdate(0.125);
    expect(state.activeDash).toBeNull();
    expect(state.player.position.x).toBe(edge);
    expect(state.player.position.y).toBeCloseTo(y - 15, 10);
    expect(state.dashReadyAtSeconds).toBe(5.125);
    expect(statuses.at(-1)?.dashReady).toBe(false);
  });

  it("commits selection before Dash, delays attacks through landing, and advances reload", () => {
    const { addTarget, controller, session, state, statuses } = createHarness();
    addTarget(112);
    state.gunMagazine = { rounds: 0, reloadAtSeconds: 0.125 };
    controller.start();
    expect(controller.selectWeapon("shotgun")).toBe(true);
    expect(controller.requestDash()).toBe(true);
    session.fixedUpdate(0.125);
    expect(statuses.at(-1)).toMatchObject({
      selectedWeapon: "shotgun",
      dashReady: false,
      gunAmmo: { rounds: 10, isReloading: false },
      shotgunAmmo: { rounds: 2, isReloading: false },
    });
    expect(state.nextProjectileId).toBe(1);
    expect(state.nextAttackAtSeconds).toBe(0);

    session.fixedUpdate(0.125);
    expect(state.activeDash).toBeNull();
    expect(state.nextProjectileId).toBe(1);
    session.fixedUpdate(0.03125);
    expect(state.projectiles.map(({ id }) => id)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(statuses.at(-1)?.shotgunAmmo.rounds).toBe(1);
  });

  it("continues launched shots and preserves both firearm and knife recovery during Dash", () => {
    const gun = createHarness();
    gun.addTarget(120);
    gun.controller.start();
    gun.session.fixedUpdate(0.03125);
    const projectile = gun.state.projectiles[0]!;
    const position = { ...projectile.position };
    const paidGunRecovery = gun.state.nextAttackAtSeconds;
    expect(gun.controller.requestDash()).toBe(true);
    gun.session.fixedUpdate(0.03125);
    expect(projectile.position.x).toBeGreaterThan(position.x);
    expect(gun.state.projectiles[0]).toBe(projectile);
    expect(gun.state.nextAttackAtSeconds).toBe(paidGunRecovery);

    const knife = createHarness();
    const target = knife.addTarget(34, 1);
    knife.controller.start();
    expect(knife.controller.selectWeapon("knife")).toBe(true);
    knife.session.fixedUpdate(0.03125);
    expect(target.phase).toBe("dying");
    const paidKnifeRecovery = knife.state.nextAttackAtSeconds;
    expect(knife.controller.requestDash()).toBe(true);
    knife.session.fixedUpdate(0.125);
    expect(target.currentHealth).toBe(0);
    expect(knife.state.killCount).toBe(1);
    expect(knife.state.nextAttackAtSeconds).toBe(paidKnifeRecovery);
  });

  it("starts replay ready and ignores a pending request after destroy", () => {
    const { controller, session, state, move, statuses, render } =
      createHarness();
    controller.start();
    move(0, 1);
    expect(controller.requestDash()).toBe(true);
    session.fixedUpdate(0.25);
    expect(statuses.at(-1)?.dashReady).toBe(false);
    controller.restart();
    expect(statuses.at(-1)?.dashReady).toBe(true);
    expect(render()).toMatchObject({
      dashFacing: { x: 1, y: 0 },
      isPlayerInvulnerable: false,
      simulationTimeSeconds: 0,
    });
    expect(controller.requestDash()).toBe(true);
    controller.destroy();
    session.fixedUpdate(0.125);
    expect(state.activeDash).toBeNull();
    expect(controller.requestDash()).toBe(false);
    expect(statuses.at(-1)?.dashReady).toBe(true);
  });
});
