import { describe, expect, it } from "vitest";
import { GUN_DEFINITION } from "../combat/index.js";
import { createProjectileState } from "./ProjectileState.js";
import { moveProjectile } from "./ProjectileMovement.js";

describe("moveProjectile", () => {
  it("moves deterministically from fixed delta and immutable direction", () => {
    const projectile = createProjectileState(
      1,
      { x: 10, y: 20 },
      { x: 30, y: 20 },
      GUN_DEFINITION,
    );
    const direction = projectile.direction;

    moveProjectile(projectile, 0.25);

    expect(projectile.position).toEqual({ x: 90, y: 20 });
    expect(projectile.direction).toBe(direction);
  });

  it("does not home when the original target position changes", () => {
    const target = { x: 30, y: 20 };
    const projectile = createProjectileState(
      1,
      { x: 10, y: 20 },
      target,
      GUN_DEFINITION,
    );
    target.y = 1_000;

    moveProjectile(projectile, 0.25);

    expect(projectile.position).toEqual({ x: 90, y: 20 });
  });

  it("produces equal movement for equal delta sequences", () => {
    const first = createProjectileState(
      1,
      { x: 10, y: 20 },
      { x: 13, y: 24 },
      GUN_DEFINITION,
    );
    const second = createProjectileState(
      1,
      { x: 10, y: 20 },
      { x: 13, y: 24 },
      GUN_DEFINITION,
    );

    for (const deltaSeconds of [0.1, 0.2, 0.3, 0.4]) {
      moveProjectile(first, deltaSeconds);
      moveProjectile(second, deltaSeconds);
    }

    expect(first.position).toEqual(second.position);
  });

  it("clips a diagonal step to a non-divisible travel budget", () => {
    const projectile = createProjectileState(
      1,
      { x: 10, y: 20 },
      { x: 13, y: 24 },
      {
        ...GUN_DEFINITION,
        projectileSpeedUnitsPerSecond: 10,
        projectileTravelUnits: 17,
      },
    );

    moveProjectile(projectile, 1);
    expect(projectile.position).toEqual({ x: 16, y: 28 });
    expect(projectile.distanceTravelledUnits).toBe(10);

    moveProjectile(projectile, 1);
    const { x, y } = projectile.position;
    expect(Math.hypot(x - 10, y - 20)).toBeCloseTo(17);
    expect(projectile.distanceTravelledUnits).toBe(17);

    moveProjectile(projectile, 1);
    expect(projectile.position).toEqual({ x, y });
  });

  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY])(
    "does not move for invalid delta %s",
    (deltaSeconds) => {
      const projectile = createProjectileState(
        1,
        { x: 10, y: 20 },
        { x: 30, y: 20 },
        GUN_DEFINITION,
      );

      moveProjectile(projectile, deltaSeconds);

      expect(projectile.position).toEqual({ x: 10, y: 20 });
    },
  );

  it("does not move invalid projectile state", () => {
    const projectile = createProjectileState(
      1,
      { x: 10, y: 20 },
      { x: 30, y: 20 },
      GUN_DEFINITION,
    );
    Object.defineProperty(projectile, "damage", { value: 0 });

    moveProjectile(projectile, 0.25);

    expect(projectile.position).toEqual({ x: 10, y: 20 });
  });
});
