import type { LogicalPosition } from "../geometry/LogicalPosition.js";
import { createBounds, type Bounds } from "./Arena.js";
import {
  calculateLogicalViewSize,
  type LogicalViewDefinition,
} from "./WorldView.js";

export interface WorldDefinition {
  readonly bounds: Bounds;
  readonly playerStart: Readonly<LogicalPosition>;
  readonly playerCollisionRadius: number;
  readonly view: LogicalViewDefinition;
}

/** Capture one validated world configuration for the lifetime of a mounted game. */
export function createWorldDefinition({
  bounds,
  playerStart,
  playerCollisionRadius,
  view,
}: WorldDefinition): WorldDefinition {
  const right = bounds.x + bounds.width;
  const bottom = bounds.y + bounds.height;
  if (
    ![bounds.x, bounds.y, bounds.width, bounds.height, right, bottom].every(
      Number.isFinite,
    ) ||
    right <= bounds.x ||
    bottom <= bounds.y
  ) {
    throw new RangeError("World bounds must have finite, positive extents.");
  }
  if (
    !Number.isFinite(playerCollisionRadius) ||
    playerCollisionRadius <= 0 ||
    bounds.width < 2 * playerCollisionRadius ||
    bounds.height < 2 * playerCollisionRadius
  ) {
    throw new RangeError("World bounds must contain the full player circle.");
  }
  if (
    !Number.isFinite(playerStart.x) ||
    !Number.isFinite(playerStart.y) ||
    playerStart.x - bounds.x < playerCollisionRadius ||
    right - playerStart.x < playerCollisionRadius ||
    playerStart.y - bounds.y < playerCollisionRadius ||
    bottom - playerStart.y < playerCollisionRadius
  ) {
    throw new RangeError(
      "Player start must contain the full circle in the world.",
    );
  }
  if (
    ![view.area, view.minAspect, view.maxAspect].every(Number.isFinite) ||
    view.area <= 0 ||
    view.minAspect <= 0 ||
    view.maxAspect < view.minAspect
  ) {
    throw new RangeError(
      "Logical view requires a positive area and ordered aspect band.",
    );
  }
  calculateLogicalViewSize(view, view.minAspect);
  calculateLogicalViewSize(view, view.maxAspect);

  return Object.freeze({
    bounds: createBounds(bounds.x, bounds.y, bounds.width, bounds.height),
    playerStart: Object.freeze({ ...playerStart }),
    playerCollisionRadius,
    view: Object.freeze({ ...view }),
  });
}

export const PROTOTYPE_WORLD = createWorldDefinition({
  bounds: { x: -540, y: -400, width: 1440, height: 1440 },
  playerStart: { x: 180, y: 320 },
  playerCollisionRadius: 12,
  view: { area: 230_400, minAspect: 9 / 16, maxAspect: 16 / 9 },
});
