import type { LogicalPosition } from "../geometry/LogicalPosition.js";
import { createBounds, type Bounds } from "./Arena.js";

export interface LogicalViewDefinition {
  readonly area: number;
  readonly minAspect: number;
  readonly maxAspect: number;
}

export interface LogicalViewSize {
  readonly width: number;
  readonly height: number;
}

/** Size a logical view of constant area from an available width-to-height ratio. */
export function calculateLogicalViewSize(
  view: LogicalViewDefinition,
  availableAspect: number,
): LogicalViewSize {
  if (!Number.isFinite(availableAspect) || availableAspect <= 0) {
    throw new RangeError("View aspect must be finite and positive.");
  }

  const aspect = Math.min(
    view.maxAspect,
    Math.max(view.minAspect, availableAspect),
  );
  // Split the square roots to avoid overflow in the intermediate product or quotient.
  const areaRoot = Math.sqrt(view.area);
  const aspectRoot = Math.sqrt(aspect);
  const width = areaRoot * aspectRoot;
  const height = areaRoot / aspectRoot;
  if (
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0
  ) {
    throw new RangeError(
      "Logical view dimensions must be finite and positive.",
    );
  }
  return { width, height };
}

/** The view is centered on the current player even when it extends past the world. */
export function createCenteredView(
  playerPosition: Readonly<LogicalPosition>,
  size: LogicalViewSize,
): Bounds {
  return createBounds(
    playerPosition.x - size.width / 2,
    playerPosition.y - size.height / 2,
    size.width,
    size.height,
  );
}

export function worldToView(
  position: Readonly<LogicalPosition>,
  viewBounds: Bounds,
): LogicalPosition {
  return { x: position.x - viewBounds.x, y: position.y - viewBounds.y };
}

export function viewToWorld(
  position: Readonly<LogicalPosition>,
  viewBounds: Bounds,
): LogicalPosition {
  return { x: position.x + viewBounds.x, y: position.y + viewBounds.y };
}
