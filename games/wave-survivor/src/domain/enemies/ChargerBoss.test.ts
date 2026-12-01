import { describe, expect, it } from "vitest";
import { ARENA, createBounds } from "../arena/index.js";
import { LEGACY_ENCOUNTER_BOUNDS } from "../arena/Arena.js";
import type { LogicalPosition } from "../geometry/LogicalPosition.js";
import { createSpawnGroup } from "../waves/WaveDefinition.js";
import {
  advanceChargerBoss,
  CHARGER_BOSS_DEFINITION,
  createChargerBossState,
} from "./ChargerBoss.js";
import { isEnemyStateValid, type ChargerBossState } from "./EnemyState.js";

function activeBoss() {
  const boss = createChargerBossState(1, { x: 180, y: 160 });
  boss.phase = "active";
  return boss;
}
const TARGET = { x: 180, y: 470 };

function advance(
  boss: ChargerBossState,
  target: LogicalPosition,
  time: number,
  step: number,
) {
  return advanceChargerBoss(
    boss,
    target,
    time,
    step,
    LEGACY_ENCOUNTER_BOUNDS,
    LEGACY_ENCOUNTER_BOUNDS,
    12,
  );
}

describe("charger boss action cycle", () => {
  it("creates one independent shared enemy body and no active action during entry", () => {
    const position = { x: 180, y: -48 };
    const boss = createChargerBossState(1, position);
    position.x = 0;
    expect(boss.position).toEqual({ x: 180, y: -48 });
    expect(boss.currentHealth).toBe(CHARGER_BOSS_DEFINITION.maximumHealth);
    expect(boss.phase).toBe("entering");
    advance(boss, TARGET, 0, 10);
    expect(boss.action).toBeNull();
    expect(Object.isFrozen(CHARGER_BOSS_DEFINITION)).toBe(true);
  });

  it("transitions at exact gameplay deadlines with stationary wind-up and recovery", () => {
    const boss = activeBoss();
    advance(boss, TARGET, 0, 1.24);
    expect(boss.action?.phase).toBe("approach");
    advance(boss, TARGET, 1.24, 0.01);
    expect(boss.action).toMatchObject({
      phase: "wind-up",
      endsAtSeconds: 2.05,
    });
    expect(boss.position.y).toBeCloseTo(220);
    const position = { ...boss.position };
    advance(boss, TARGET, 1.25, 0.79);
    expect(boss.position).toEqual(position);
    expect(boss.action?.phase).toBe("wind-up");
    advance(boss, TARGET, 2.04, 0.01);
    expect(boss.action?.phase).toBe("charge");
    advance(boss, TARGET, 2.05, 0.8);
    expect(boss.action?.phase).toBe("recovery");
    expect(boss.position.y).toBeCloseTo(444);
    const stopped = { ...boss.position };
    advance(boss, TARGET, 2.85, 1);
    expect(boss.action?.phase).toBe("approach");
    expect(boss.position).toEqual(stopped);
  });

  it("locks aim at wind-up, preserving direction through a moving target and charge", () => {
    const boss = activeBoss();
    advance(boss, TARGET, 0, 1.25);
    const locked = boss.action;
    advance(boss, { x: 24, y: 24 }, 1.25, 0.8);
    expect(boss.action).toMatchObject({
      phase: "charge",
      direction: { x: 0, y: 1 },
    });
    if (locked?.phase === "wind-up" && boss.action?.phase === "charge") {
      expect(boss.action.direction).toBe(locked.direction);
      expect(Object.isFrozen(locked.direction)).toBe(true);
    }
    advance(boss, { x: 24, y: 24 }, 2.05, 0.4);
    expect(boss.position.x).toBe(180);
    expect(boss.position.y).toBeCloseTo(332);
  });

  it("continues approach if the player is still outside its prospective sweep", () => {
    const boss = activeBoss();
    const target = { x: 180, y: 520 };
    advance(boss, target, 0, 1.25);
    expect(boss.action?.phase).toBe("approach");
    expect(boss.position.y).toBeCloseTo(220);

    advance(boss, target, 1.25, 0.75);
    expect(boss.action?.phase).toBe("approach");
    expect(boss.position.y).toBeCloseTo(256);

    advance(boss, target, 2, 0.125);
    expect(boss.action).toMatchObject({
      phase: "wind-up",
      endsAtSeconds: 2.925,
      direction: { x: 0, y: 1 },
    });
  });

  it("waits at a wall when the reachable target coincides with the boss", () => {
    const world = createBounds(-540, -400, 1440, 1440);
    const awareness = createBounds(700, 140, 360, 360);
    const boss = activeBoss();
    boss.position = { x: 876, y: 320 };

    advanceChargerBoss(boss, { x: 888, y: 320 }, 0, 1.25, world, awareness, 12);
    expect(boss.action?.phase).toBe("approach");
    expect(boss.position).toEqual({ x: 876, y: 320 });

    advanceChargerBoss(
      boss,
      { x: 820, y: 320 },
      1.25,
      1 / 60,
      world,
      awareness,
      12,
    );
    expect(boss.action).toMatchObject({
      phase: "wind-up",
      direction: { x: -1, y: 0 },
      endsAtSeconds: 2.05,
    });
  });

  it("abandons a clipped wind-up and requires a fresh full warning after the view returns", () => {
    const boss = activeBoss();
    advance(boss, TARGET, 0, 1.25);
    expect(boss.action).toMatchObject({
      phase: "wind-up",
      endsAtSeconds: 2.05,
    });

    const clippedView = createBounds(170, 175, 140, 450);
    const partialWarning = { x: 180, y: 470 };
    advanceChargerBoss(
      boss,
      partialWarning,
      1.25,
      0.25,
      LEGACY_ENCOUNTER_BOUNDS,
      clippedView,
      12,
    );
    expect(boss.action).toMatchObject({
      phase: "approach",
      endsAtSeconds: 2.5,
    });

    advance(boss, TARGET, 1.5, 1);
    expect(boss.action).toMatchObject({ phase: "wind-up", endsAtSeconds: 3.3 });
    const pose = { ...boss.position };
    advance(boss, TARGET, 2.5, 0.799);
    expect(boss.action?.phase).toBe("wind-up");
    expect(boss.position).toEqual(pose);
    advance(boss, TARGET, 3.299, 0.002);
    expect(boss.action?.phase).toBe("charge");
  });

  it("aims toward the player beyond the original arena and keeps a committed path after a pan", () => {
    const world = createBounds(-540, -400, 1440, 1440);
    const awareness = createBounds(460, -120, 360, 640);
    const player = { x: 640, y: 200 };
    const boss = createChargerBossState(1, { x: 440, y: 200 });
    boss.phase = "active";
    advanceChargerBoss(boss, player, 0, 1.25, world, awareness, 12);
    expect(boss.position).toEqual({ x: 500, y: 200 });
    expect(boss.action).toMatchObject({
      phase: "wind-up",
      direction: { x: 1, y: 0 },
    });
    advanceChargerBoss(boss, player, 1.25, 0.8, world, awareness, 12);
    expect(boss.action?.phase).toBe("charge");

    const pannedView = createBounds(-400, -120, 360, 640);
    advanceChargerBoss(
      boss,
      { x: -220, y: 200 },
      2.05,
      0.4,
      world,
      pannedView,
      12,
    );
    expect(boss.action?.phase).toBe("charge");
    expect(boss.position).toEqual({ x: 612, y: 200 });
  });

  it("is repeatable and splits large updates at action boundaries", () => {
    const first = activeBoss();
    const second = activeBoss();
    advance(first, TARGET, 0, 4);
    for (let step = 0; step < 400; step += 1)
      advance(second, TARGET, step / 100, 0.01);
    expect(second.position.x).toBeCloseTo(first.position.x);
    expect(second.position.y).toBeCloseTo(first.position.y);
    expect(second.action?.phase).toBe(first.action?.phase);
    expect(second.action?.endsAtSeconds).toBeCloseTo(
      first.action!.endsAtSeconds,
    );
    const repeat = activeBoss();
    advance(repeat, TARGET, 0, 4);
    expect(repeat).toEqual(first);
  });

  it.each([
    { x: 180, y: 320 },
    { x: 24, y: 24 },
    { x: 336, y: 616 },
  ])(
    "handles coincident aim at %j and eventually leaves the wall",
    (position) => {
      const boss = activeBoss();
      boss.position = { ...position };
      advance(boss, position, 0, 2.45);
      expect(isEnemyStateValid(boss)).toBe(true);
      expect(boss.position).not.toEqual(position);
      expect(boss.position.x).toBeGreaterThanOrEqual(24);
      expect(boss.position.x).toBeLessThanOrEqual(336);
      expect(boss.position.y).toBeGreaterThanOrEqual(24);
      expect(boss.position.y).toBeLessThanOrEqual(616);
    },
  );

  it.each([
    [
      { x: 330, y: 320 },
      { x: 1, y: 0 },
    ],
    [
      { x: 30, y: 320 },
      { x: -1, y: 0 },
    ],
    [
      { x: 180, y: 30 },
      { x: 0, y: -1 },
    ],
    [
      { x: 180, y: 610 },
      { x: 0, y: 1 },
    ],
    [
      { x: 330, y: 610 },
      { x: Math.SQRT1_2, y: Math.SQRT1_2 },
    ],
  ])(
    "stops at first boundary contact and completes recovery (%j)",
    (position, direction) => {
      const boss = activeBoss();
      boss.position = { ...position };
      boss.action = { phase: "charge", endsAtSeconds: 0.8, direction };
      advance(boss, TARGET, 0, 0.1);
      expect(boss.action?.phase).toBe("recovery");
      const stopped = { ...boss.position };
      expect(stopped.x).toBeGreaterThanOrEqual(boss.collisionRadius);
      expect(stopped.x).toBeLessThanOrEqual(ARENA.width - boss.collisionRadius);
      expect(stopped.y).toBeGreaterThanOrEqual(boss.collisionRadius);
      expect(stopped.y).toBeLessThanOrEqual(
        ARENA.height - boss.collisionRadius,
      );
      advance(boss, TARGET, 0.1, 0.8);
      expect(boss.position).toEqual(stopped);
      advance(boss, { x: 180, y: 320 }, 0.9, 1);
      expect(boss.action?.phase).toBe("approach");
      expect(boss.position).not.toEqual(stopped);
    },
  );

  it("never advances action or movement after defeat", () => {
    const boss = activeBoss();
    boss.currentHealth = 0;
    const before = structuredClone(boss);
    advance(boss, TARGET, 0, 1);
    expect(boss).toEqual(before);
    boss.phase = "dying";
    boss.removeAtSimulationSeconds = 1;
    advance(boss, TARGET, 0, 1);
    expect(boss.action).toBeNull();
    expect(boss.position).toEqual(before.position);
  });

  it.each([0, -1, NaN, Infinity])("ignores invalid delta %s", (delta) => {
    const boss = activeBoss();
    const before = structuredClone(boss);
    advance(boss, TARGET, 0, delta);
    expect(boss).toEqual(before);
  });

  it("rejects corrupt action directions and keeps bosses out of normal wave data", () => {
    const boss = activeBoss();
    boss.action = {
      phase: "charge",
      endsAtSeconds: 1,
      direction: { x: 0, y: 0 },
    };
    expect(isEnemyStateValid(boss)).toBe(false);
    expect(() => createChargerBossState(0, TARGET)).toThrow(RangeError);
    expect(() =>
      createSpawnGroup({
        startOffsetSeconds: 0,
        enemyId: "charger",
        count: 1,
        intervalSeconds: 0,
        pattern: "random-perimeter",
      }),
    ).toThrow(TypeError);
  });
});
