import { describe, expect, it } from "vitest";
import { createBounds } from "../arena/Arena.js";
import type { LogicalPosition } from "../geometry/LogicalPosition.js";
import {
  advanceDashBurst,
  createDashBurst,
  DASH_DISTANCE_UNITS,
  DASH_DURATION_SECONDS,
  INITIAL_DASH_DIRECTION,
  resolveDashDirection,
} from "./Dash.js";
import { ZERO_MOVEMENT_INTENT } from "./MovementIntent.js";

const BOUNDS = createBounds(0, 0, 200, 200);
const COLLISION_RADIUS = 10;

function dashFrom(
  position: LogicalPosition,
  direction: Readonly<LogicalPosition> = INITIAL_DASH_DIRECTION,
) {
  const burst = createDashBurst(position, COLLISION_RADIUS, BOUNDS, direction);
  if (!burst) throw new Error("Fixture should have a legal Dash path.");
  return burst;
}

describe("Dash direction", () => {
  it("normalizes partial analog input before using the stationary fallback", () => {
    const direction = resolveDashDirection(
      { x: 0.3, y: -0.4 },
      INITIAL_DASH_DIRECTION,
    );
    expect(direction.x).toBeCloseTo(0.6, 12);
    expect(direction.y).toBeCloseTo(-0.8, 12);
  });

  it("uses the last nonzero input direction while stationary", () => {
    const lastDirection = resolveDashDirection(
      { x: 0, y: -0.4 },
      INITIAL_DASH_DIRECTION,
    );
    expect(resolveDashDirection(ZERO_MOVEMENT_INTENT, lastDirection)).toBe(
      lastDirection,
    );
    expect(resolveDashDirection({ x: NaN, y: 1 }, lastDirection)).toBe(
      lastDirection,
    );
  });

  it("initially aims right", () => {
    expect(
      resolveDashDirection(ZERO_MOVEMENT_INTENT, INITIAL_DASH_DIRECTION),
    ).toEqual({ x: 1, y: 0 });
  });
});

describe("Dash movement", () => {
  it.each([
    ["cardinal", { x: 1, y: 0 }],
    ["diagonal", { x: -1, y: 1 }],
  ] as const)("travels 64 units on a %s in 0.18 seconds", (_, intent) => {
    const origin = { x: 100, y: 100 };
    const direction = resolveDashDirection(intent, INITIAL_DASH_DIRECTION);
    const burst = dashFrom(origin, direction);
    const result = advanceDashBurst(burst, DASH_DURATION_SECONDS);

    expect(result.burst).toBeNull();
    expect(result.immuneSeconds).toBe(DASH_DURATION_SECONDS);
    expect(
      Math.hypot(result.position.x - origin.x, result.position.y - origin.y),
    ).toBeCloseTo(DASH_DISTANCE_UNITS, 12);
  });

  it("locks the path and accounts for the time left in the final step", () => {
    const direction = { x: 1, y: 0 };
    const burst = dashFrom({ x: 100, y: 100 }, direction);
    direction.x = -1;
    const middle = advanceDashBurst(burst, 0.12);

    expect(middle.burst?.direction).toEqual({ x: 1, y: 0 });
    expect(middle.position.x).toBeCloseTo(100 + (64 * 0.12) / 0.18, 12);
    expect(middle.immuneSeconds).toBe(0.12);
    expect(middle.burst).not.toBeNull();

    expect(advanceDashBurst(middle.burst!, 0.06).burst).toBeNull();
    const landing = advanceDashBurst(middle.burst!, 0.1);
    expect(landing.burst).toBeNull();
    expect(landing.position).toEqual({ x: 164, y: 100 });
    expect(landing.immuneSeconds).toBeCloseTo(0.06, 12);
  });

  it("stops a diagonal on its line at the first radius-inset wall", () => {
    const direction = resolveDashDirection(
      { x: 1, y: 1 },
      INITIAL_DASH_DIRECTION,
    );
    const burst = dashFrom({ x: 188, y: 130 }, direction);
    const landing = advanceDashBurst(burst, DASH_DURATION_SECONDS);

    expect(landing.burst).toBeNull();
    expect(landing.position.x).toBe(190);
    expect(landing.position.y).toBeCloseTo(132, 12);
    expect(landing.immuneSeconds).toBeCloseTo(
      (Math.hypot(2, 2) / DASH_DISTANCE_UNITS) * DASH_DURATION_SECONDS,
      12,
    );
  });

  it("lands exactly at a corner when both walls are reached together", () => {
    const direction = resolveDashDirection(
      { x: 1, y: 1 },
      INITIAL_DASH_DIRECTION,
    );
    const burst = dashFrom({ x: 186, y: 186 }, direction);
    expect(advanceDashBurst(burst, DASH_DURATION_SECONDS).position).toEqual({
      x: 190,
      y: 190,
    });
  });

  it("rejects outward motion at a corner and permits motion along the wall", () => {
    const corner = { x: 190, y: 190 };
    const outward = resolveDashDirection(
      { x: 1, y: -1 },
      INITIAL_DASH_DIRECTION,
    );
    expect(
      createDashBurst(corner, COLLISION_RADIUS, BOUNDS, outward),
    ).toBeNull();
    const alongWall = dashFrom(corner, { x: 0, y: -1 });
    expect(advanceDashBurst(alongWall, DASH_DURATION_SECONDS).position).toEqual(
      {
        x: 190,
        y: 126,
      },
    );
  });
});
