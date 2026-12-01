import { describe, expect, it } from "vitest";
import { createBasicEnemyState, type EnemyState } from "../enemies/index.js";
import type { LogicalPosition } from "../geometry/index.js";
import { INITIAL_ATTACK_FACING } from "./AttackFacing.js";
import { createKnifeSweepSector, resolveKnifeSweep } from "./KnifeSweep.js";
import { findNearestTargetableEnemy } from "./NearestEnemyTarget.js";

const ORIGIN = { x: 180, y: 320 };
const VIEW = { x: 0, y: 0, width: 360, height: 640 };
const RIGHT = createKnifeSweepSector(
  ORIGIN,
  { x: 200, y: 320 },
  INITIAL_ATTACK_FACING,
);

function makeEnemy(id: number, position: LogicalPosition): EnemyState {
  return {
    ...createBasicEnemyState(id, position),
    phase: "active",
    currentHealth: 2,
  };
}

function atAngle(distance: number, degrees: number): LogicalPosition {
  const angle = (degrees * Math.PI) / 180;
  return {
    x: ORIGIN.x + distance * Math.cos(angle),
    y: ORIGIN.y + distance * Math.sin(angle),
  };
}

describe("createKnifeSweepSector", () => {
  it("locks a unit aim and detaches the geometry from the combatants", () => {
    const origin = { x: 10, y: 10 };
    const target = { x: 13, y: 14 };
    const sector = createKnifeSweepSector(
      origin,
      target,
      INITIAL_ATTACK_FACING,
    );
    origin.x = 100;
    target.y = 100;

    expect(sector).toEqual({
      origin: { x: 10, y: 10 },
      facing: { x: 0.6, y: 0.8 },
      radius: 48,
      halfAngleRadians: Math.PI / 3,
    });
    expect(Object.isFrozen(sector)).toBe(true);
    expect(Object.isFrozen(sector.origin)).toBe(true);
    expect(Object.isFrozen(sector.facing)).toBe(true);
  });

  it("uses the last attack facing for a target at the origin", () => {
    const sector = createKnifeSweepSector(ORIGIN, ORIGIN, { x: 0, y: -1 });
    expect(sector.facing).toEqual({ x: 0, y: -1 });
    expect(
      createKnifeSweepSector(ORIGIN, ORIGIN, INITIAL_ATTACK_FACING).facing,
    ).toEqual({ x: 1, y: 0 });
  });
});

describe("resolveKnifeSweep", () => {
  it.each([
    ["center", 0, 0, 1],
    ["reach boundary", 48, 0, 1],
    ["clockwise boundary", 48, 60, 1],
    ["counterclockwise boundary", 48, -60, 1],
    ["past clockwise boundary", 30, 60.01, 2],
    ["past counterclockwise boundary", 30, -60.01, 2],
    ["past reach boundary", 48.01, 0, 2],
    ["behind the player", 30, 180, 2],
  ] as const)("checks the center %s", (_, distance, degrees, health) => {
    const enemy = makeEnemy(1, atAngle(distance, degrees));

    resolveKnifeSweep(RIGHT, [enemy], VIEW);

    expect(enemy.currentHealth).toBe(health);
  });

  it("spans both sides of the angle wrap for a left-facing attack", () => {
    const left = createKnifeSweepSector(
      ORIGIN,
      { x: 170, y: 320 },
      INITIAL_ATTACK_FACING,
    );
    const upper = makeEnemy(1, atAngle(25, 150));
    const lower = makeEnemy(2, atAngle(25, -150));
    resolveKnifeSweep(left, [upper, lower], VIEW);
    expect(upper.currentHealth).toBe(1);
    expect(lower.currentHealth).toBe(1);
  });

  it("can acquire and hit a diagonal target on the reach boundary", () => {
    const enemy = makeEnemy(1, atAngle(48, 15));
    const sector = createKnifeSweepSector(
      ORIGIN,
      enemy.position,
      INITIAL_ATTACK_FACING,
    );
    expect(
      findNearestTargetableEnemy(ORIGIN, [enemy], VIEW, sector.radius),
    ).toBe(enemy);
    resolveKnifeSweep(sector, [enemy], VIEW);
    expect(enemy.currentHealth).toBe(1);
  });

  it("requires a valid, active, living enemy whose body touches the view", () => {
    const narrowView = { ...VIEW, width: 211 };
    const tangent = makeEnemy(1, { x: 223, y: 320 });
    const offscreen = makeEnemy(2, { x: 223.01, y: 320 });
    const entering = {
      ...makeEnemy(3, { x: 200, y: 320 }),
      phase: "entering" as const,
    };
    const dying = {
      ...makeEnemy(4, { x: 200, y: 320 }),
      phase: "dying" as const,
      removeAtSimulationSeconds: 1,
    };
    const invalid = { ...makeEnemy(0, { x: 200, y: 320 }) };
    const dead = { ...makeEnemy(5, { x: 200, y: 320 }), currentHealth: 0 };
    const enemies = [offscreen, entering, dying, invalid, dead, tangent];

    resolveKnifeSweep(RIGHT, enemies, narrowView);

    expect(enemies.map(({ currentHealth }) => currentHealth)).toEqual([
      2, 2, 2, 2, 0, 1,
    ]);
  });

  it("damages overlapping targets once per ID without reordering the collection", () => {
    const hits: number[] = [];
    function recordDamage(id: number) {
      const enemy = makeEnemy(id, atAngle(20, 0));
      let health = enemy.currentHealth;
      return {
        ...enemy,
        get currentHealth() {
          return health;
        },
        set currentHealth(value: number) {
          hits.push(id);
          health = value;
        },
      };
    }

    const first = recordDamage(1);
    const second = recordDamage(2);
    const enemies = [second, first, second];
    resolveKnifeSweep(RIGHT, enemies, VIEW);

    expect(hits).toEqual([1, 2]);
    expect([first.currentHealth, second.currentHealth]).toEqual([1, 1]);
    expect(enemies).toEqual([second, first, second]);
  });
});
