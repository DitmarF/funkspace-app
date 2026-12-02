import { describe, expect, it, vi } from "vitest";
import { SHOTGUN_DEFINITION } from "../domain/combat/WeaponDefinition.js";
import { createBasicEnemyState } from "../domain/enemies/index.js";
import { createInitialRuntimeState } from "../domain/state/index.js";
import {
  createSpawnGroup,
  createWaveDefinition,
  createWaveScheduleProgress,
} from "../domain/waves/index.js";
import { ZeroMovementInput } from "../infrastructure/input/ZeroMovementInput.js";
import { SeededRandomSource } from "../infrastructure/random/SeededRandomSource.js";
import { GameRuntimeSession } from "./GameRuntimeSession.js";

const STEP_SECONDS = 1 / 32;
const SECOND_VOLLEY_AT = STEP_SECONDS + 1.5;
const SHOTGUN_RELOAD_AT = SECOND_VOLLEY_AT + 2.5;

function createVolleyFixture(selectedWeapon: "shotgun" | "knife" = "shotgun") {
  const state = createInitialRuntimeState();
  state.selectedWeapon = selectedWeapon;
  state.waveSchedule = createWaveScheduleProgress(
    1,
    createWaveDefinition({
      groups: [
        createSpawnGroup({
          startOffsetSeconds: 3.25,
          enemyId: "basic",
          count: 2,
          intervalSeconds: 0.5,
          pattern: "random-perimeter",
        }),
      ],
      maxActiveEnemies: 4,
    }),
  );
  const target = {
    ...createBasicEnemyState(state.nextEnemyId, {
      x: state.player.position.x + 60,
      y: state.player.position.y,
    }),
    phase: "active" as const,
    // Both inner pellets can hit this target while the four outer rays miss.
    collisionRadius: 4,
    currentHealth: 100,
    movementSpeedUnitsPerSecond: 0,
  };
  state.enemies.push(target);
  state.nextEnemyId += 1;

  const spawnRandom = new SeededRandomSource(42);
  const upgradeRandom = new SeededRandomSource(84);
  const spawnDraw = vi.spyOn(spawnRandom, "nextFloat");
  const upgradeDraw = vi.spyOn(upgradeRandom, "nextFloat");
  const session = new GameRuntimeSession(
    state,
    new ZeroMovementInput(),
    null,
    spawnRandom,
    upgradeRandom,
  );
  session.start();

  function advanceTo(seconds: number): void {
    // Binary-fraction steps land exactly on both combat deadlines.
    for (
      let elapsed = state.simulationTimeSeconds;
      elapsed < seconds;
      elapsed += STEP_SECONDS
    ) {
      session.fixedUpdate(STEP_SECONDS);
    }
    expect(state.simulationTimeSeconds).toBe(seconds);
  }

  return { advanceTo, session, spawnDraw, state, target, upgradeDraw };
}

describe("GameRuntimeSession shotgun volleys", () => {
  it("emits two fans and refills its own magazine only at the reload deadline", () => {
    const { advanceTo, state, target } = createVolleyFixture();
    const gunReload = { rounds: 0, reloadAtSeconds: 2.75 };
    state.gunMagazine = gunReload;
    expect(state.shotgunMagazine).toEqual({ rounds: 2, reloadAtSeconds: null });

    advanceTo(STEP_SECONDS);
    expect(state.shotgunMagazine).toEqual({ rounds: 1, reloadAtSeconds: null });
    expect(state.nextAttackAtSeconds).toBe(SECOND_VOLLEY_AT);
    expect(state.gunMagazine).toBe(gunReload);
    expect(state.projectiles.map(({ id }) => id)).toEqual([1, 2, 3, 4, 5, 6]);
    const firstPellets = [...state.projectiles];
    const launchOrigin = { ...state.player.position };
    for (const [index, degrees] of [
      -22.5, -13.5, -4.5, 4.5, 13.5, 22.5,
    ].entries()) {
      const pellet = firstPellets[index]!;
      expect(pellet).toMatchObject({
        origin: launchOrigin,
        damage: 1,
        collisionRadius: 4,
        speedUnitsPerSecond: 320,
        travelUnits: SHOTGUN_DEFINITION.projectileTravelUnits,
        distanceTravelledUnits: 10,
      });
      expect(
        Math.atan2(pellet.direction.y, pellet.direction.x) * (180 / Math.PI),
      ).toBeCloseTo(degrees, 12);
    }

    const targetPosition = target.position;
    target.position = { x: targetPosition.x, y: targetPosition.y + 48 };
    advanceTo(2 * STEP_SECONDS);
    target.position = targetPosition;
    for (const {
      direction,
      position,
      distanceTravelledUnits,
    } of firstPellets) {
      expect(distanceTravelledUnits).toBe(20);
      expect(position.x).toBeCloseTo(launchOrigin.x + 20 * direction.x, 12);
      expect(position.y).toBeCloseTo(launchOrigin.y + 20 * direction.y, 12);
    }

    advanceTo(6 * STEP_SECONDS);
    expect(target.currentHealth).toBe(98);
    expect(state.projectiles.map(({ id }) => id)).toEqual([1, 2, 5, 6]);

    advanceTo(SECOND_VOLLEY_AT - STEP_SECONDS);
    expect(state.nextProjectileId).toBe(7);
    expect(target.currentHealth).toBe(98);

    advanceTo(SECOND_VOLLEY_AT);
    const shotgunReload = { rounds: 0, reloadAtSeconds: SHOTGUN_RELOAD_AT };
    expect(state.shotgunMagazine).toEqual(shotgunReload);
    expect(state.gunMagazine).toBe(gunReload);
    expect(state.nextAttackAtSeconds).toBe(SECOND_VOLLEY_AT + 1.5);
    expect(state.projectiles.map(({ id }) => id)).toEqual([
      7, 8, 9, 10, 11, 12,
    ]);
    expect(state.projectiles.map(({ direction }) => direction)).toEqual(
      firstPellets.map(({ direction }) => direction),
    );

    advanceTo(2.75);
    expect(state.gunMagazine).toEqual({ rounds: 10, reloadAtSeconds: null });
    expect(state.shotgunMagazine).toEqual(shotgunReload);
    expect(target.currentHealth).toBe(96);

    advanceTo(SHOTGUN_RELOAD_AT - STEP_SECONDS);
    expect(state.nextProjectileId).toBe(13);
    expect(state.shotgunMagazine).toEqual(shotgunReload);
    state.selectedWeapon = "knife";

    advanceTo(SHOTGUN_RELOAD_AT);
    expect(state.shotgunMagazine).toEqual({ rounds: 2, reloadAtSeconds: null });
    advanceTo(SHOTGUN_RELOAD_AT + STEP_SECONDS);
    expect(state.shotgunMagazine).toEqual({ rounds: 2, reloadAtSeconds: null });
    expect(state.nextProjectileId).toBe(13);
  });

  it("repeats seeded pellet traces without changing spawns or upgrade draws", () => {
    function run(selectedWeapon: "shotgun" | "knife") {
      const { advanceTo, session, spawnDraw, state, target, upgradeDraw } =
        createVolleyFixture(selectedWeapon);
      const gunMagazine = { rounds: 4, reloadAtSeconds: null };
      state.gunMagazine = gunMagazine;
      const flights = [
        STEP_SECONDS,
        2 * STEP_SECONDS,
        SECOND_VOLLEY_AT,
        SECOND_VOLLEY_AT + STEP_SECONDS,
      ].map((seconds) => {
        advanceTo(seconds);
        return structuredClone(state.projectiles);
      });
      expect(state.gunMagazine).toBe(gunMagazine);
      expect(spawnDraw).not.toHaveBeenCalled();
      expect(upgradeDraw).not.toHaveBeenCalled();

      advanceTo(4);
      const spawns = state.enemies
        .filter(({ id }) => id !== target.id)
        .map(({ id, position, phase }) => ({ id, position, phase }));
      expect(spawns).toHaveLength(2);
      expect(spawnDraw).toHaveBeenCalled();

      // Complete the private wave to observe the offers from the upgrade stream.
      state.enemies = [];
      advanceTo(4 + STEP_SECONDS);
      expect(session.phase).toBe("choosing-upgrade");
      expect(upgradeDraw).toHaveBeenCalled();
      return {
        flights,
        health: target.currentHealth,
        spawns,
        spawnDraws: spawnDraw.mock.results.map(({ value }) => value),
        upgradeDraws: upgradeDraw.mock.results.map(({ value }) => value),
        upgrades: state.pendingUpgradeOptionIds,
      };
    }

    const shotgun = run("shotgun");
    const control = run("knife");
    expect(run("shotgun")).toEqual(shotgun);
    expect(
      shotgun.flights.map((pellets) => pellets.map(({ id }) => id)),
    ).toEqual([
      [1, 2, 3, 4, 5, 6],
      [1, 2, 3, 4, 5, 6],
      [7, 8, 9, 10, 11, 12],
      [7, 8, 9, 10, 11, 12],
    ]);
    expect(shotgun.health).toBe(96);
    expect(control.health).toBe(100);
    expect(shotgun.spawns).toEqual(control.spawns);
    expect(shotgun.spawnDraws).toEqual(control.spawnDraws);
    expect(shotgun.upgradeDraws).toEqual(control.upgradeDraws);
    expect(shotgun.upgrades).toEqual(control.upgrades);
  });
});
