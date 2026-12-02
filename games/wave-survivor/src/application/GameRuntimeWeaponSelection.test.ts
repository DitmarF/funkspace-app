import { describe, expect, it } from "vitest";
import type { GameController } from "../GameController.js";
import type { GameStatusSnapshot } from "../GameStatusSnapshot.js";
import type { GameRenderSnapshot } from "../domain/GamePresentationPort.js";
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

const STEP = 1 / 32;
const FULL_GUN = { rounds: 10, capacity: 10, isReloading: false };
const FULL_SHOTGUN = { rounds: 2, capacity: 2, isReloading: false };

function createHarness(onStatusChange?: (status: GameStatusSnapshot) => void) {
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
  const statuses: GameStatusSnapshot[] = [];
  let latestRender: GameRenderSnapshot | undefined;
  const session = new GameRuntimeSession(
    state,
    new ZeroMovementInput(),
    {
      render: (snapshot) => {
        latestRender = snapshot;
      },
      setTheme: () => {},
      destroy: () => {},
    },
    new SeededRandomSource(42),
    new SeededRandomSource(84),
    null,
    (status) => {
      statuses.push(status);
      onStatusChange?.(status);
    },
  );
  const controller: GameController = new GameControllerImpl(session);

  function advanceTo(seconds: number): void {
    for (
      let elapsed = state.simulationTimeSeconds;
      elapsed < seconds;
      elapsed += STEP
    ) {
      session.fixedUpdate(STEP);
    }
    expect(state.simulationTimeSeconds).toBe(seconds);
  }

  function render() {
    session.render();
    return latestRender;
  }

  return {
    advanceTo,
    controller,
    render,
    session,
    state,
    statuses,
    target,
  };
}

describe("public weapon selection", () => {
  it("applies the last valid choice on a fixed step and keeps the first attack's recovery", () => {
    const { advanceTo, controller, render, state, statuses, target } =
      createHarness();
    expect(controller.selectWeapon("shotgun")).toBe(false);
    controller.start();
    advanceTo(STEP);
    const gunShot = state.projectiles[0]!;
    const {
      id,
      origin,
      direction,
      damage,
      collisionRadius,
      speedUnitsPerSecond,
      travelUnits,
    } = structuredClone(gunShot);
    const paidUntil = STEP + 1.5;
    expect(state.nextAttackAtSeconds).toBe(paidUntil);
    expect(statuses.at(-1)).toMatchObject({
      selectedWeapon: "gun",
      gunAmmo: { ...FULL_GUN, rounds: 9 },
      shotgunAmmo: FULL_SHOTGUN,
    });

    expect(controller.selectWeapon("shotgun")).toBe(true);
    expect(state.selectedWeapon).toBe("gun");
    expect(state.nextProjectileId).toBe(2);
    advanceTo(2 * STEP);
    expect(statuses.at(-1)?.selectedWeapon).toBe("shotgun");

    expect(controller.selectWeapon("knife")).toBe(true);
    expect(controller.selectWeapon("gun")).toBe(true);
    expect(controller.selectWeapon("invalid" as never)).toBe(false);
    advanceTo(3 * STEP);
    expect(statuses.at(-1)).toMatchObject({
      selectedWeapon: "gun",
      gunAmmo: { ...FULL_GUN, rounds: 9 },
    });

    expect(controller.selectWeapon("shotgun")).toBe(true);
    advanceTo(4 * STEP);
    expect(statuses.at(-1)?.selectedWeapon).toBe("shotgun");
    expect(state.projectiles).toEqual([gunShot]);
    expect(render()?.projectiles).toMatchObject([{ id, weaponKind: "gun" }]);
    expect(gunShot).toMatchObject({
      id,
      origin,
      direction,
      damage,
      collisionRadius,
      speedUnitsPerSecond,
      travelUnits,
      position: { x: origin.x + 40, y: origin.y },
    });

    const statusCount = statuses.length;
    expect(controller.selectWeapon("knife")).toBe(true);
    expect(controller.selectWeapon("shotgun")).toBe(true);
    advanceTo(paidUntil - STEP);
    expect(statuses).toHaveLength(statusCount);
    expect(state.nextAttackAtSeconds).toBe(paidUntil);
    expect(state.nextProjectileId).toBe(2);
    expect(target.currentHealth).toBe(99);

    target.position.x = state.player.position.x + 52;
    advanceTo(paidUntil);
    expect(state.projectiles.map(({ id: pelletId }) => pelletId)).toEqual([
      2, 3, 4, 5, 6, 7,
    ]);
    expect(render()?.projectiles.map(({ weaponKind }) => weaponKind)).toEqual(
      Array(6).fill("shotgun"),
    );
    expect(statuses.at(-1)).toMatchObject({
      selectedWeapon: "shotgun",
      gunAmmo: { ...FULL_GUN, rounds: 9 },
      shotgunAmmo: { ...FULL_SHOTGUN, rounds: 1 },
    });
  });

  it.each([
    ["gun", 134.4, "gunAmmo", 10, 1],
    ["shotgun", 67.2, "shotgunAmmo", 2, 6],
  ] as const)(
    "spends no ammo outside %s reach and fires on the boundary",
    (weapon, reach, ammo, capacity, projectileCount) => {
      const { controller, session, state, statuses, target } = createHarness();
      target.position.x = state.player.position.x + reach + 1;
      controller.start();
      controller.selectWeapon(weapon);
      session.fixedUpdate(STEP);
      expect(statuses.at(-1)?.[ammo].rounds).toBe(capacity);
      expect(state.nextAttackAtSeconds).toBe(0);
      expect(state.projectiles).toEqual([]);

      target.position.x = state.player.position.x + reach;
      session.fixedUpdate(STEP);
      expect(statuses.at(-1)?.[ammo].rounds).toBe(capacity - 1);
      expect(state.projectiles).toHaveLength(projectileCount);
      expect(state.projectiles.map(({ travelUnits }) => travelUnits)).toEqual(
        Array(projectileCount).fill(reach),
      );
    },
  );

  it("keeps the committed reach in the render snapshot throughout play and pause", () => {
    const { controller, render, session } = createHarness();
    const readWeaponReach = () => render()?.weaponReachUnits;
    expect(readWeaponReach()).toBeUndefined();
    controller.start();
    expect(readWeaponReach()).toBe(134.4);

    controller.selectWeapon("knife");
    expect(readWeaponReach()).toBe(134.4);
    session.fixedUpdate(STEP);
    expect(readWeaponReach()).toBe(48);

    controller.pause();
    session.fixedUpdate(2);
    expect(readWeaponReach()).toBe(48);
    controller.resume();
    session.fixedUpdate(3);
    expect(readWeaponReach()).toBe(48);

    controller.selectWeapon("shotgun");
    session.fixedUpdate(STEP);
    expect(readWeaponReach()).toBe(67.2);
    controller.restart();
    expect(readWeaponReach()).toBe(134.4);
  });

  it("preserves an empty gun's reload deadline through holster and reselection", () => {
    const { advanceTo, controller, state, statuses } = createHarness();
    state.gunMagazine = { rounds: 1, reloadAtSeconds: null };
    controller.start();
    advanceTo(STEP);
    const reloadAtSeconds = STEP + 2;
    expect(state.gunMagazine).toEqual({ rounds: 0, reloadAtSeconds });

    expect(controller.selectWeapon("knife")).toBe(true);
    advanceTo(1.75);
    expect(statuses.at(-1)?.selectedWeapon).toBe("knife");
    expect(state.gunMagazine).toEqual({ rounds: 0, reloadAtSeconds });

    expect(controller.selectWeapon("gun")).toBe(true);
    advanceTo(1.75 + STEP);
    expect(statuses.at(-1)).toMatchObject({
      selectedWeapon: "gun",
      gunAmmo: { ...FULL_GUN, rounds: 0, isReloading: true },
    });
    expect(state.nextProjectileId).toBe(2);
    expect(state.gunMagazine).toEqual({ rounds: 0, reloadAtSeconds });

    expect(controller.selectWeapon("knife")).toBe(true);
    advanceTo(reloadAtSeconds - STEP);
    expect(state.gunMagazine).toEqual({ rounds: 0, reloadAtSeconds });
    advanceTo(reloadAtSeconds);
    expect(statuses.at(-1)).toMatchObject({
      selectedWeapon: "knife",
      gunAmmo: FULL_GUN,
    });
    expect(controller.selectWeapon("gun")).toBe(true);
    advanceTo(reloadAtSeconds + STEP);
    expect(statuses.at(-1)).toMatchObject({
      selectedWeapon: "gun",
      gunAmmo: { ...FULL_GUN, rounds: 9 },
    });
    expect(state.nextProjectileId).toBe(3);
  });

  it("clears uncommitted choices on pause and replay", () => {
    const { controller, session, state, statuses } = createHarness();
    controller.start();
    expect(controller.selectWeapon("shotgun")).toBe(true);
    controller.pause();
    expect(controller.selectWeapon("knife")).toBe(false);
    session.fixedUpdate(1);
    expect(state.simulationTimeSeconds).toBe(0);
    controller.resume();
    session.fixedUpdate(STEP);
    expect(statuses.at(-1)).toMatchObject({
      selectedWeapon: "gun",
      gunAmmo: { ...FULL_GUN, rounds: 9 },
    });

    expect(controller.selectWeapon("shotgun")).toBe(true);
    controller.restart();
    const freshStatus = statuses.at(-1);
    expect(freshStatus).toMatchObject({
      selectedWeapon: "gun",
      gunAmmo: FULL_GUN,
      shotgunAmmo: FULL_SHOTGUN,
    });
    session.fixedUpdate(STEP);
    expect(statuses.at(-1)).toBe(freshStatus);
  });

  it.each(["restart", "destroy"] as const)(
    "publishes the committed volley before a callback can %s the attempt",
    (action) => {
      const { controller, session, state, statuses, target } = createHarness(
        (status) => {
          if (status.selectedWeapon !== "shotgun") return;
          expect(status.shotgunAmmo).toEqual({ ...FULL_SHOTGUN, rounds: 1 });
          expect(state.projectiles.map(({ id }) => id)).toEqual([
            1, 2, 3, 4, 5, 6,
          ]);
          expect(state.nextAttackAtSeconds).toBe(STEP + 1.5);
          expect(controller.selectWeapon("knife")).toBe(true);
          controller[action]();
        },
      );
      target.position.x = state.player.position.x + 52;
      controller.start();
      expect(controller.selectWeapon("shotgun")).toBe(true);
      session.fixedUpdate(STEP);

      expect(statuses.map(({ selectedWeapon }) => selectedWeapon)).toEqual(
        action === "restart"
          ? ["gun", "gun", "shotgun", "gun"]
          : ["gun", "gun", "shotgun"],
      );
      if (action === "destroy") {
        expect(controller.selectWeapon("gun")).toBe(false);
      } else {
        expect(statuses.at(-1)).toMatchObject({
          gunAmmo: FULL_GUN,
          shotgunAmmo: FULL_SHOTGUN,
        });
      }

      const latestStatus = statuses.at(-1);
      session.fixedUpdate(STEP);
      expect(statuses.at(-1)).toBe(latestStatus);
    },
  );
});
