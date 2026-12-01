import type { LogicalPosition } from "../geometry/LogicalPosition.js";

/** Axis-aligned bounds expressed entirely in logical game units. */
export interface Bounds {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** Named logical regions consumed by future arena-based gameplay systems. */
export interface ArenaRegions {
  readonly playerArea: Bounds;
  readonly spawnBounds: Bounds;
  readonly despawnBounds: Bounds;
}

/** Create immutable logical bounds without depending on a rendering surface. */
export function createBounds(
  x: number,
  y: number,
  width: number,
  height: number,
): Readonly<Bounds> {
  return Object.freeze({ x, y, width, height });
}

/** Clamp a circle's center to bounds with enough room for its radius. */
export function clampCircleCenterToBounds(
  position: Readonly<LogicalPosition>,
  radius: number,
  bounds: Bounds,
): LogicalPosition {
  return {
    x: Math.max(
      bounds.x + radius,
      Math.min(bounds.x + bounds.width - radius, position.x),
    ),
    y: Math.max(
      bounds.y + radius,
      Math.min(bounds.y + bounds.height - radius, position.y),
    ),
  };
}

/** Clip a circle's travel along a unit direction at the first wall contact. */
export function clipCircleTravelToBounds(
  position: Readonly<LogicalPosition>,
  direction: Readonly<LogicalPosition>,
  radius: number,
  maximumDistance: number,
  bounds: Bounds,
): {
  readonly distance: number;
  readonly reachesWall: boolean;
  readonly to: LogicalPosition;
} {
  const { x, y } = direction;
  const wallDistance = Math.max(
    0,
    Math.min(
      x > 0
        ? (bounds.x + bounds.width - radius - position.x) / x
        : x < 0
          ? (bounds.x + radius - position.x) / x
          : Infinity,
      y > 0
        ? (bounds.y + bounds.height - radius - position.y) / y
        : y < 0
          ? (bounds.y + radius - position.y) / y
          : Infinity,
    ),
  );
  const distance = Math.min(maximumDistance, wallDistance);
  return {
    distance,
    reachesWall: wallDistance <= maximumDistance,
    to: clampCircleCenterToBounds(
      { x: position.x + x * distance, y: position.y + y * distance },
      radius,
      bounds,
    ),
  };
}

/** Includes a circle tangent to any of the bounds' edges. */
export function doesCircleFitInsideBounds(
  position: Readonly<LogicalPosition>,
  radius: number,
  bounds: Bounds,
): boolean {
  return (
    radius >= 0 &&
    position.x >= bounds.x + radius &&
    position.x <= bounds.x + bounds.width - radius &&
    position.y >= bounds.y + radius &&
    position.y <= bounds.y + bounds.height - radius
  );
}

/** Fixed dimensions of the legacy encounter rectangle. */
export const ARENA = Object.freeze({
  width: 360,
  height: 640,
} as const);

/** Original encounter bounds retained for legacy-geometry fixtures. */
export const LEGACY_ENCOUNTER_BOUNDS = createBounds(
  0,
  0,
  ARENA.width,
  ARENA.height,
);

/** Original arena bounds used by legacy encounter fixtures. */
export const VISIBLE_ARENA_BOUNDS = LEGACY_ENCOUNTER_BOUNDS;
