import { describe, expect, it } from "vitest";
import { INITIAL_ATTACK_FACING } from "./AttackFacing.js";
import { createShotgunVolley } from "./ShotgunVolley.js";
import { SHOTGUN_DEFINITION } from "./WeaponDefinition.js";

function directionDegrees({ x, y }: { x: number; y: number }): number {
  return (Math.atan2(y, x) * 180) / Math.PI;
}

describe("createShotgunVolley", () => {
  it("uses one aim and emits six ordered pellets", () => {
    const origin = { x: 20, y: 30 };
    const target = { x: 20, y: 60 };
    const { facing, pellets } = createShotgunVolley(
      7,
      origin,
      target,
      INITIAL_ATTACK_FACING,
    );
    origin.x = 100;
    target.x = 100;

    expect(facing).toEqual({ x: 0, y: 1 });
    expect(Object.isFrozen(facing)).toBe(true);
    expect(pellets.map(({ id }) => id)).toEqual([7, 8, 9, 10, 11, 12]);
    for (const [index, pellet] of pellets.entries()) {
      expect(directionDegrees(pellet.direction)).toBeCloseTo(67.5 + index * 9);
      expect(pellet).toMatchObject({
        weaponKind: "shotgun",
        origin: { x: 20, y: 30 },
        position: { x: 20, y: 30 },
        damage: 1,
        collisionRadius: 4,
        speedUnitsPerSecond: 320,
        travelUnits: SHOTGUN_DEFINITION.projectileTravelUnits,
        distanceTravelledUnits: 0,
      });
      expect(Object.isFrozen(pellet.direction)).toBe(true);
    }
  });

  it("keeps the previous aim when the target shares the origin", () => {
    const origin = { x: 20, y: 30 };
    const previousFacing = { x: 0, y: -1 };
    const { facing, pellets } = createShotgunVolley(
      1,
      origin,
      origin,
      previousFacing,
    );
    previousFacing.y = 1;

    expect(facing).toEqual({ x: 0, y: -1 });
    for (const [index, pellet] of pellets.entries()) {
      expect(directionDegrees(pellet.direction)).toBeCloseTo(
        -112.5 + index * 9,
      );
    }
  });
});
