import { describe, expect, it } from "vitest";
import { createBasicEnemyState, type EnemyState } from "../enemies/index.js";
import {
  findNearestTargetableEnemy,
  GUN_DEFINITION,
  KNIFE_DEFINITION,
  SHOTGUN_DEFINITION,
} from "./index.js";

const PLAYER_POSITION = { x: 180, y: 320 };
const AWARENESS_BOUNDS = { x: 0, y: 0, width: 360, height: 640 };

function chooseTarget(enemies: readonly EnemyState[], reach = 250) {
  return findNearestTargetableEnemy(
    PLAYER_POSITION,
    enemies,
    AWARENESS_BOUNDS,
    reach,
  );
}

function createEnemy(
  id: number,
  x: number,
  y: number,
  phase: EnemyState["phase"] = "active",
): EnemyState {
  const enemy = createBasicEnemyState(id, { x, y });
  enemy.phase = phase;
  if (phase === "dying") enemy.removeAtSimulationSeconds = 100;
  return enemy;
}

describe("findNearestTargetableEnemy", () => {
  it("returns null when there are no enemies", () => {
    expect(chooseTarget([])).toBeNull();
  });

  it("selects one active enemy", () => {
    const enemy = createEnemy(1, 200, 320);

    expect(chooseTarget([enemy])).toBe(enemy);
  });

  it("selects the nearest of several active enemies", () => {
    const farthest = createEnemy(1, 300, 320);
    const nearest = createEnemy(2, 190, 325);
    const middle = createEnemy(3, 220, 320);

    expect(chooseTarget([farthest, nearest, middle])).toBe(nearest);
  });

  it("ignores a closer entering enemy", () => {
    const entering = createEnemy(1, 181, 320, "entering");
    const active = createEnemy(2, 220, 320);

    expect(chooseTarget([entering, active])).toBe(active);
  });

  it("ignores a closer dying enemy", () => {
    const dying = createEnemy(1, 181, 320, "dying");
    const active = createEnemy(2, 220, 320);

    expect(chooseTarget([dying, active])).toBe(active);
  });

  it("ignores invalid enemy data", () => {
    const invalid = createEnemy(1, Number.NaN, 320);
    const active = createEnemy(2, 240, 320);

    expect(chooseTarget([invalid, active])).toBe(active);
  });

  it("ignores an active enemy that has no health remaining", () => {
    const defeated = createEnemy(1, 200, 320);
    defeated.currentHealth = 0;
    const active = createEnemy(2, 220, 320);

    expect(chooseTarget([defeated, active])).toBe(active);
  });

  it.each([
    ["just inside", 371.99, true],
    ["touching", 372, true],
    ["just outside", 372.01, false],
  ])("recognizes bodies %s the awareness edge", (_, x, visible) => {
    const enemy = createEnemy(1, x, 320);

    expect(chooseTarget([enemy])).toBe(visible ? enemy : null);
  });

  describe.each([GUN_DEFINITION, KNIFE_DEFINITION, SHOTGUN_DEFINITION])(
    "$kind reach",
    ({ reachUnits }) => {
      it.each([
        ["just inside", -0.01, true],
        ["at", 0, true],
        ["just outside", 0.01, false],
      ])("recognizes the center %s the reach", (_, offset, withinReach) => {
        const enemy = createEnemy(
          1,
          PLAYER_POSITION.x + reachUnits + offset,
          320,
        );
        const wideAwareness = { ...AWARENESS_BOUNDS, width: 1_200 };

        expect(
          findNearestTargetableEnemy(
            PLAYER_POSITION,
            [enemy],
            wideAwareness,
            reachUnits,
          ),
        ).toBe(withinReach ? enemy : null);
      });
    },
  );

  it("looks past a nearer offscreen enemy to acquire a visible one", () => {
    const offscreen = createEnemy(1, 373, 320);
    const visible = createEnemy(2, 180, 540);

    expect(chooseTarget([offscreen, visible])).toBe(visible);
  });

  it("breaks exact distance ties using the lowest enemy ID", () => {
    const higherId = createEnemy(8, 170, 320);
    const lowerId = createEnemy(3, 190, 320);

    expect(chooseTarget([higherId, lowerId])).toBe(lowerId);
  });

  it("selects the same target when collection order changes", () => {
    const higherId = createEnemy(8, 170, 320);
    const lowerId = createEnemy(3, 190, 320);
    const farther = createEnemy(1, 240, 320);

    const enemies = [higherId, farther, lowerId];
    expect(chooseTarget(enemies)).toBe(lowerId);
    expect(chooseTarget([...enemies].reverse())).toBe(lowerId);
  });

  it("does not mutate the enemy collection or its enemy objects", () => {
    const farther = createEnemy(2, 240, 320);
    const nearest = createEnemy(1, 190, 320);
    const enemies = [farther, nearest];
    const before = enemies.map((enemy) => ({
      ...enemy,
      position: { ...enemy.position },
    }));

    const selected = chooseTarget(enemies);

    expect(selected).toBe(nearest);
    expect(enemies).toEqual(before);
    expect(enemies).toEqual([farther, nearest]);
    expect(enemies[0]).toBe(farther);
    expect(enemies[1]).toBe(nearest);
  });
});
