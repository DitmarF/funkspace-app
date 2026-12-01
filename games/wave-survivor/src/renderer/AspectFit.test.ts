import { describe, expect, it } from "vitest";
import { PROTOTYPE_WORLD } from "../domain/arena/WorldDefinition.js";
import { calculateAspectFit } from "./AspectFit.js";

function expectFit(
  availableWidth: number,
  availableHeight: number,
  expected: {
    readonly scale: number;
    readonly displayWidth: number;
    readonly displayHeight: number;
    readonly horizontalOffset: number;
    readonly verticalOffset: number;
  },
): void {
  const layout = calculateAspectFit(
    availableWidth,
    availableHeight,
    PROTOTYPE_WORLD.view,
  );
  expect(layout).not.toBeNull();
  const { fit, logicalSize } = layout!;

  expect(fit.scale).toBeCloseTo(expected.scale);
  expect(fit.displayWidth).toBeCloseTo(expected.displayWidth);
  expect(fit.displayHeight).toBeCloseTo(expected.displayHeight);
  expect(fit.horizontalOffset).toBeCloseTo(expected.horizontalOffset);
  expect(fit.verticalOffset).toBeCloseTo(expected.verticalOffset);
  expect(fit.displayWidth / fit.displayHeight).toBeCloseTo(
    logicalSize.width / logicalSize.height,
  );
  expect(logicalSize.width * logicalSize.height).toBeCloseTo(
    PROTOTYPE_WORLD.view.area,
  );
}

describe("calculateAspectFit", () => {
  it("fits a small tall phone with a fractional letterbox", () => {
    expectFit(320, 570, {
      scale: 320 / 360,
      displayWidth: 320,
      displayHeight: 640 * (320 / 360),
      horizontalOffset: 0,
      verticalOffset: (570 - 640 * (320 / 360)) / 2,
    });
  });

  it("centers the view vertically on a tall phone", () => {
    expectFit(390, 844, {
      scale: 390 / 360,
      displayWidth: 390,
      displayHeight: 640 * (390 / 360),
      horizontalOffset: 0,
      verticalOffset: (844 - 640 * (390 / 360)) / 2,
    });
  });

  it("uses the available aspect on a tablet", () => {
    expectFit(600, 800, {
      scale: Math.sqrt((600 * 800) / PROTOTYPE_WORLD.view.area),
      displayWidth: 600,
      displayHeight: 800,
      horizontalOffset: 0,
      verticalOffset: 0,
    });
  });

  it("fills a smaller 16:9 desktop mount", () => {
    expectFit(1280, 720, {
      scale: 2,
      displayWidth: 1280,
      displayHeight: 720,
      horizontalOffset: 0,
      verticalOffset: 0,
    });
  });

  it("fills a landscape mount at the display cap", () => {
    expectFit(1920, 1080, {
      scale: 3,
      displayWidth: 1920,
      displayHeight: 1080,
      horizontalOffset: 0,
      verticalOffset: 0,
    });
  });

  it("centers the capped canvas inside an oversized landscape mount", () => {
    expectFit(3840, 2160, {
      scale: 3,
      displayWidth: 1920,
      displayHeight: 1080,
      horizontalOffset: 960,
      verticalOffset: 540,
    });
  });

  it("caps height without changing a portrait view's aspect", () => {
    expectFit(1080, 1920, {
      scale: 1080 / 640,
      displayWidth: 607.5,
      displayHeight: 1080,
      horizontalOffset: 236.25,
      verticalOffset: 420,
    });
  });

  it("caps height for an intermediate aspect and centers the canvas", () => {
    expectFit(2400, 1600, {
      scale: 1080 / Math.sqrt(PROTOTYPE_WORLD.view.area / 1.5),
      displayWidth: 1620,
      displayHeight: 1080,
      horizontalOffset: 390,
      verticalOffset: 260,
    });
  });

  it("caps the logical aspect and centers the fit inside a fractional wide mount", () => {
    expectFit(751.125, 300.5, {
      scale: 300.5 / 360,
      displayWidth: 640 * (300.5 / 360),
      displayHeight: 300.5,
      horizontalOffset: (751.125 - 640 * (300.5 / 360)) / 2,
      verticalOffset: 0,
    });
  });

  it.each([
    [0, 640],
    [360, 0],
    [0, 0],
  ])(
    "returns an empty fit for a zero-sized area (%s × %s)",
    (width, height) => {
      expect(
        calculateAspectFit(width, height, PROTOTYPE_WORLD.view),
      ).toBeNull();
    },
  );

  it.each([
    [-1, 640],
    [360, -1],
    [Number.NaN, 640],
    [360, Number.NaN],
    [Number.POSITIVE_INFINITY, 640],
    [360, Number.NEGATIVE_INFINITY],
  ])(
    "returns an empty fit for invalid dimensions (%s × %s)",
    (width, height) => {
      expect(
        calculateAspectFit(width, height, PROTOTYPE_WORLD.view),
      ).toBeNull();
    },
  );
});
