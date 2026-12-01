import { describe, expect, it } from "vitest";
import { PROTOTYPE_WORLD } from "./WorldDefinition.js";
import {
  calculateLogicalViewSize,
  createCenteredView,
  viewToWorld,
  worldToView,
} from "./WorldView.js";

describe("calculateLogicalViewSize", () => {
  it.each([
    ["narrow", 1 / 3, 360, 640],
    ["portrait", 9 / 16, 360, 640],
    ["square", 1, 480, 480],
    ["landscape", 16 / 9, 640, 360],
    ["ultra-wide", 4, 640, 360],
  ])("preserves logical area at %s aspect", (_shape, aspect, width, height) => {
    const size = calculateLogicalViewSize(PROTOTYPE_WORLD.view, aspect);

    expect(size.width).toBeCloseTo(width);
    expect(size.height).toBeCloseTo(height);
    expect(size.width * size.height).toBeCloseTo(PROTOTYPE_WORLD.view.area);
  });

  it.each([0, -1, NaN, Infinity])("rejects invalid aspect %s", (aspect) => {
    expect(() =>
      calculateLogicalViewSize(PROTOTYPE_WORLD.view, aspect),
    ).toThrow(RangeError);
  });
});

describe("centered world view", () => {
  it.each([
    ["center", { x: 180, y: 320 }],
    ["left edge", { x: -528, y: 320 }],
    ["right edge", { x: 888, y: 320 }],
    ["top edge", { x: 180, y: -388 }],
    ["bottom edge", { x: 180, y: 1028 }],
    ["top-left corner", { x: -528, y: -388 }],
    ["top-right corner", { x: 888, y: -388 }],
    ["bottom-left corner", { x: -528, y: 1028 }],
    ["bottom-right corner", { x: 888, y: 1028 }],
  ])("centers and preserves coordinates at the %s", (_location, player) => {
    const size = calculateLogicalViewSize(PROTOTYPE_WORLD.view, 9 / 16);
    const view = createCenteredView(player, size);
    const landmark = { x: -540, y: -400 };

    expect(worldToView(player, view)).toEqual({ x: 180, y: 320 });
    expect(viewToWorld({ x: 180, y: 320 }, view)).toEqual(player);
    expect(viewToWorld(worldToView(landmark, view), view)).toEqual(landmark);
  });

  it("extends the portrait view past both world edges at the top-left legal center", () => {
    const size = calculateLogicalViewSize(PROTOTYPE_WORLD.view, 9 / 16);
    const view = createCenteredView({ x: -528, y: -388 }, size);

    expect(view).toEqual({ x: -708, y: -708, width: 360, height: 640 });
    expect(worldToView({ x: -528, y: -388 }, view)).toEqual({ x: 180, y: 320 });
    expect(worldToView(PROTOTYPE_WORLD.bounds, view)).toEqual({
      x: 168,
      y: 308,
    });
  });
});
