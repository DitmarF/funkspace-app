import { describe, expect, it } from "vitest";
import { VISIBLE_ARENA_BOUNDS } from "../arena/index.js";
import { GUN_DEFINITION } from "../combat/index.js";
import { expandBoundsByOffset } from "../spawning/index.js";
import {
  createProjectileState,
  isProjectileStateValid,
  PROJECTILE_DESPAWN_MARGIN,
  shouldRetainProjectileWithinBounds,
  type ProjectileState,
} from "./ProjectileState.js";

const PROJECTILE_DESPAWN_BOUNDS = expandBoundsByOffset(
  VISIBLE_ARENA_BOUNDS,
  PROJECTILE_DESPAWN_MARGIN,
);

describe("createProjectileState", () => {
  it.each([
    ["right", { x: 10, y: 20 }, { x: 30, y: 20 }, { x: 1, y: 0 }],
    ["up", { x: 10, y: 20 }, { x: 10, y: 0 }, { x: 0, y: -1 }],
  ] as const)(
    "creates a projectile toward a %s target",
    (_direction, origin, target, expectedDirection) => {
      const projectile = createProjectileState(
        1,
        origin,
        target,
        GUN_DEFINITION,
      );

      expect(projectile.position).toEqual(origin);
      expect(projectile.position).not.toBe(origin);
      expect(projectile.direction).toEqual(expectedDirection);
      expect(projectile.distanceTravelledUnits).toBe(0);
    },
  );

  it("normalizes a diagonal firing direction", () => {
    const projectile = createProjectileState(
      1,
      { x: 10, y: 20 },
      { x: 13, y: 24 },
      GUN_DEFINITION,
    );

    expect(projectile.direction).toEqual({ x: 0.6, y: 0.8 });
  });

  it("uses a deterministic rightward fallback for an identical target", () => {
    const projectile = createProjectileState(
      1,
      { x: 180, y: 320 },
      { x: 180, y: 320 },
      GUN_DEFINITION,
    );

    expect(projectile.direction).toEqual({ x: 1, y: 0 });
    expect(Object.isFrozen(projectile.direction)).toBe(true);
  });

  it("captures launch data independently of the caller", () => {
    const origin = { x: 10, y: 20 };
    const launch = {
      kind: "gun" as ProjectileState["weaponKind"],
      damage: 2,
      projectileCollisionRadius: 3,
      projectileSpeedUnitsPerSecond: 50,
      projectileTravelUnits: 120,
    };
    const projectile = createProjectileState(
      1,
      origin,
      { x: 30, y: 20 },
      launch,
    );
    origin.x = 50;
    launch.kind = "shotgun";
    launch.damage = 10;
    launch.projectileCollisionRadius = 11;
    launch.projectileSpeedUnitsPerSecond = 500;
    launch.projectileTravelUnits = 1_000;

    expect(Object.isFrozen(projectile.origin)).toBe(true);
    expect(projectile).toMatchObject({
      weaponKind: "gun",
      origin: { x: 10, y: 20 },
      position: { x: 10, y: 20 },
      damage: 2,
      collisionRadius: 3,
      speedUnitsPerSecond: 50,
      travelUnits: 120,
    });
  });

  it.each([
    [0, { x: 0, y: 0 }, { x: 1, y: 0 }],
    [1, { x: Number.NaN, y: 0 }, { x: 1, y: 0 }],
    [1, { x: 0, y: 0 }, { x: Number.POSITIVE_INFINITY, y: 0 }],
  ] as const)("rejects invalid creation input %#", (id, origin, target) => {
    expect(() =>
      createProjectileState(id, origin, target, GUN_DEFINITION),
    ).toThrow(RangeError);
  });
});

describe("projectile validity and cleanup", () => {
  const validProjectile = createProjectileState(
    1,
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    GUN_DEFINITION,
  );

  it("accepts a projectile created from the gun definition", () => {
    expect(isProjectileStateValid(validProjectile)).toBe(true);
  });

  it.each([
    { id: 0 },
    { position: { x: Number.NaN, y: 0 } },
    { direction: { x: 2, y: 0 } },
    { collisionRadius: 0 },
    { damage: 0 },
    { speedUnitsPerSecond: 0 },
    { travelUnits: Number.NaN },
    { distanceTravelledUnits: validProjectile.travelUnits + 1 },
  ] satisfies Partial<ProjectileState>[])(
    "rejects invalid projectile state %#",
    (invalidFields) => {
      const projectile = { ...validProjectile, ...invalidFields };
      expect(isProjectileStateValid(projectile)).toBe(false);
      expect(
        shouldRetainProjectileWithinBounds(
          projectile,
          PROJECTILE_DESPAWN_BOUNDS,
        ),
      ).toBe(false);
    },
  );

  it("retains exact despawn-boundary tangency", () => {
    const projectile = createProjectileState(
      1,
      {
        x:
          PROJECTILE_DESPAWN_BOUNDS.x -
          GUN_DEFINITION.projectileCollisionRadius,
        y: 320,
      },
      { x: 180, y: 320 },
      GUN_DEFINITION,
    );

    expect(
      shouldRetainProjectileWithinBounds(projectile, PROJECTILE_DESPAWN_BOUNDS),
    ).toBe(true);
  });

  it("removes a projectile whose circle is fully outside despawn bounds", () => {
    const projectile = createProjectileState(
      1,
      {
        x:
          PROJECTILE_DESPAWN_BOUNDS.x -
          GUN_DEFINITION.projectileCollisionRadius -
          0.001,
        y: 320,
      },
      { x: 180, y: 320 },
      GUN_DEFINITION,
    );

    expect(
      shouldRetainProjectileWithinBounds(projectile, PROJECTILE_DESPAWN_BOUNDS),
    ).toBe(false);
  });
});
