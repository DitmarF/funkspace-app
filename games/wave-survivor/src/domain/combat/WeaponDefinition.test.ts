import { describe, expect, it } from "vitest";
import {
  createWeaponDefinition,
  GUN_DEFINITION,
  KNIFE_DEFINITION,
  SHOTGUN_DEFINITION,
  type WeaponDefinition,
} from "./index.js";

describe("WS-R2 weapon definitions", () => {
  it("defines the gun with its acquisition, recovery, travel and reload tuning", () => {
    expect(GUN_DEFINITION).toEqual({
      kind: "gun",
      damage: 1,
      recoverySeconds: 1.5,
      reachUnits: 134.4,
      projectileSpeedUnitsPerSecond: 320,
      projectileCollisionRadius: 4,
      projectileTravelUnits: 134.4,
      magazineCapacity: 10,
      reloadSeconds: 2,
    });
  });

  it("defines the knife with its attack sector", () => {
    expect(KNIFE_DEFINITION).toEqual({
      kind: "knife",
      damage: 1,
      recoverySeconds: 0.8,
      reachUnits: 48,
      arcDegrees: 120,
    });
  });

  it("defines the shotgun with six rays spanning 45 degrees", () => {
    expect(SHOTGUN_DEFINITION).toEqual({
      kind: "shotgun",
      damage: 1,
      recoverySeconds: 1.5,
      reachUnits: 67.2,
      projectileSpeedUnitsPerSecond: 320,
      projectileCollisionRadius: 4,
      projectileTravelUnits: 67.2,
      magazineCapacity: 2,
      reloadSeconds: 2.5,
      pelletCount: 6,
      pelletSpreadDegrees: 45,
    });
  });
});

describe("createWeaponDefinition", () => {
  it("freezes an independent copy of the input", () => {
    const input = { ...GUN_DEFINITION };
    const weapon = createWeaponDefinition(input);
    input.reachUnits = 200;

    expect(Object.isFrozen(weapon)).toBe(true);
    expect(weapon.reachUnits).toBe(GUN_DEFINITION.reachUnits);
  });

  it.each([
    ["damage", 0],
    ["damage", Number.NaN],
    ["recoverySeconds", -1],
    ["recoverySeconds", Number.POSITIVE_INFINITY],
    ["reachUnits", 0],
    ["reachUnits", Number.MAX_VALUE],
  ])("rejects invalid attack %s of %s", (property, value) => {
    expect(() =>
      createWeaponDefinition({ ...KNIFE_DEFINITION, [property]: value }),
    ).toThrow(RangeError);
  });

  it.each([
    ["projectileSpeedUnitsPerSecond", 0],
    ["projectileSpeedUnitsPerSecond", Number.POSITIVE_INFINITY],
    ["projectileSpeedUnitsPerSecond", Number.MIN_VALUE],
    ["projectileCollisionRadius", -1],
    ["projectileCollisionRadius", Number.MAX_VALUE],
    ["projectileTravelUnits", 0],
    ["projectileTravelUnits", Number.NaN],
    ["magazineCapacity", 0],
    ["magazineCapacity", 0.5],
    ["magazineCapacity", Number.MAX_SAFE_INTEGER + 1],
    ["reloadSeconds", -1],
    ["reloadSeconds", Number.POSITIVE_INFINITY],
  ])("rejects invalid firearm %s of %s", (property, value) => {
    expect(() =>
      createWeaponDefinition({ ...GUN_DEFINITION, [property]: value }),
    ).toThrow(RangeError);
  });

  it.each([0, 360.001, Number.POSITIVE_INFINITY])(
    "rejects an invalid knife arc of %s degrees",
    (arcDegrees) => {
      expect(() =>
        createWeaponDefinition({ ...KNIFE_DEFINITION, arcDegrees }),
      ).toThrow(RangeError);
    },
  );

  it.each([
    ["pelletCount", 0],
    ["pelletCount", 1.5],
    ["pelletSpreadDegrees", 0],
    ["pelletSpreadDegrees", 360],
    ["pelletSpreadDegrees", Number.NaN],
  ])("rejects invalid shotgun %s of %s", (property, value) => {
    expect(() =>
      createWeaponDefinition({ ...SHOTGUN_DEFINITION, [property]: value }),
    ).toThrow(RangeError);
  });

  it("rejects an unknown weapon kind", () => {
    const unknownWeapon = { ...GUN_DEFINITION, kind: "unknown" };

    expect(() =>
      createWeaponDefinition(unknownWeapon as unknown as WeaponDefinition),
    ).toThrow(RangeError);
  });
});
