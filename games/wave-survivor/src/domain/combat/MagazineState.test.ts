import { describe, expect, it } from "vitest";
import {
  advanceMagazineReload,
  createMagazineState,
  spendMagazineRound,
} from "./MagazineState.js";
import { GUN_DEFINITION, SHOTGUN_DEFINITION } from "./WeaponDefinition.js";

describe("firearm magazine", () => {
  it("creates a fresh full gun magazine", () => {
    const first = createMagazineState(GUN_DEFINITION);
    const second = createMagazineState(GUN_DEFINITION);

    expect(first).toEqual({ rounds: 10, reloadAtSeconds: null });
    expect(second).toEqual(first);
    expect(second).not.toBe(first);
  });

  it("keeps a partially spent magazine until another shot is committed", () => {
    const magazine = createMagazineState(GUN_DEFINITION);
    const partial = spendMagazineRound(magazine, GUN_DEFINITION, 1);
    if (!partial) throw new Error("Expected one round to be available.");

    expect(partial).toEqual({ rounds: 9, reloadAtSeconds: null });
    expect(magazine.rounds).toBe(10);
    expect(advanceMagazineReload(partial, GUN_DEFINITION, 10)).toBe(partial);
  });

  it("starts one reload when the last round is spent", () => {
    const lastRound = { rounds: 1, reloadAtSeconds: null };
    const empty = spendMagazineRound(lastRound, GUN_DEFINITION, 5);
    if (!empty) throw new Error("Expected the last round to be available.");

    expect(empty).toEqual({ rounds: 0, reloadAtSeconds: 7 });
    expect(lastRound).toEqual({ rounds: 1, reloadAtSeconds: null });
    expect(spendMagazineRound(empty, GUN_DEFINITION, 6)).toBeNull();
    expect(spendMagazineRound(empty, GUN_DEFINITION, 7)).toBeNull();
    expect(advanceMagazineReload(empty, GUN_DEFINITION, 6.999)).toBe(empty);

    const full = advanceMagazineReload(empty, GUN_DEFINITION, 7);
    expect(full).toEqual({ rounds: 10, reloadAtSeconds: null });
    expect(advanceMagazineReload(full, GUN_DEFINITION, 8)).toBe(full);
  });

  it("uses the supplied firearm's capacity and reload time", () => {
    const shotgun = createMagazineState(SHOTGUN_DEFINITION);
    const empty = spendMagazineRound(
      { ...shotgun, rounds: 1 },
      SHOTGUN_DEFINITION,
      1,
    );
    if (!empty) throw new Error("Expected the last shell to be available.");

    expect(shotgun.rounds).toBe(2);
    expect(empty).toEqual({ rounds: 0, reloadAtSeconds: 3.5 });
    expect(advanceMagazineReload(empty, SHOTGUN_DEFINITION, 4)).toEqual(
      shotgun,
    );
  });

  it.each([-1, Number.NaN, Number.POSITIVE_INFINITY])(
    "rejects a shot with invalid simulation time %s",
    (simulationTimeSeconds) => {
      expect(
        spendMagazineRound(
          createMagazineState(GUN_DEFINITION),
          GUN_DEFINITION,
          simulationTimeSeconds,
        ),
      ).toBeNull();
    },
  );
});
