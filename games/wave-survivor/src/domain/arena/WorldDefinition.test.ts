import { describe, expect, it } from "vitest";
import {
  createWorldDefinition,
  PROTOTYPE_WORLD,
  type WorldDefinition,
} from "./WorldDefinition.js";

describe("createWorldDefinition", () => {
  it("defines the larger prototype world independently of the view", () => {
    expect(PROTOTYPE_WORLD).toEqual({
      bounds: { x: -540, y: -400, width: 1440, height: 1440 },
      playerStart: { x: 180, y: 320 },
      playerCollisionRadius: 12,
      view: { area: 230_400, minAspect: 9 / 16, maxAspect: 16 / 9 },
    });
  });

  it("accepts a player circle that fits exactly and owns its immutable definition", () => {
    const bounds = { x: -540, y: -400, width: 24, height: 24 };
    const playerStart = { x: -528, y: -388 };
    const view = { ...PROTOTYPE_WORLD.view };
    const world = createWorldDefinition({
      bounds,
      playerStart,
      playerCollisionRadius: 12,
      view,
    });

    bounds.x = 0;
    playerStart.x = 0;
    view.area = 1;

    expect(world.bounds.x).toBe(-540);
    expect(world.playerStart).toEqual({ x: -528, y: -388 });
    expect(world.view.area).toBe(230_400);
    expect(Object.isFrozen(world)).toBe(true);
    expect(Object.isFrozen(world.bounds)).toBe(true);
    expect(Object.isFrozen(world.playerStart)).toBe(true);
    expect(Object.isFrozen(world.view)).toBe(true);
  });

  it.each<[string, Partial<WorldDefinition>]>([
    ["nonfinite origin", { bounds: { ...PROTOTYPE_WORLD.bounds, x: NaN } }],
    [
      "nonfinite dimension",
      { bounds: { ...PROTOTYPE_WORLD.bounds, height: Infinity } },
    ],
    ["zero width", { bounds: { ...PROTOTYPE_WORLD.bounds, width: 0 } }],
    ["negative height", { bounds: { ...PROTOTYPE_WORLD.bounds, height: -1 } }],
    [
      "overflowing world maximum",
      {
        bounds: {
          ...PROTOTYPE_WORLD.bounds,
          x: Number.MAX_VALUE,
          width: Number.MAX_VALUE,
        },
      },
    ],
    [
      "world narrower than the player diameter",
      { bounds: { ...PROTOTYPE_WORLD.bounds, x: 180, width: 23 } },
    ],
    ["nonfinite player center", { playerStart: { x: 180, y: Infinity } }],
    ["start across the left edge", { playerStart: { x: -529, y: 320 } }],
    ["start across the right edge", { playerStart: { x: 889, y: 320 } }],
    ["start across the top edge", { playerStart: { x: 180, y: -389 } }],
    ["start across the bottom edge", { playerStart: { x: 180, y: 1029 } }],
    [
      "start on a wall when adding the radius to the origin rounds away",
      {
        bounds: { ...PROTOTYPE_WORLD.bounds, x: 1e20, width: 1e6 },
        playerStart: { x: 1e20, y: 320 },
      },
    ],
    ["negative player radius", { playerCollisionRadius: -12 }],
    ["nonfinite player radius", { playerCollisionRadius: Infinity }],
    ["zero view area", { view: { ...PROTOTYPE_WORLD.view, area: 0 } }],
    ["nonfinite view area", { view: { ...PROTOTYPE_WORLD.view, area: NaN } }],
    ["nonpositive aspect", { view: { ...PROTOTYPE_WORLD.view, minAspect: 0 } }],
    [
      "nonfinite aspect",
      { view: { ...PROTOTYPE_WORLD.view, maxAspect: Infinity } },
    ],
    [
      "reversed aspect band",
      { view: { area: 230_400, minAspect: 2, maxAspect: 1 } },
    ],
    [
      "positive finite view inputs that produce an infinite height",
      {
        view: {
          area: Number.MAX_VALUE,
          minAspect: Number.MIN_VALUE,
          maxAspect: 1,
        },
      },
    ],
  ])("rejects %s", (_description, override) => {
    expect(() =>
      createWorldDefinition({ ...PROTOTYPE_WORLD, ...override }),
    ).toThrow(RangeError);
  });
});
