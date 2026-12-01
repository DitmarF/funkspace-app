import { clampCircleCenterToBounds, type Bounds } from "../arena/Arena.js";
import type { LogicalPosition } from "../geometry/index.js";
import type { PlayerState } from "../state/RuntimeState.js";
import { createMovementIntent, type MovementIntent } from "./MovementIntent.js";

/**
 * Calculate one deterministic player movement step in world units.
 *
 * The input intention is constrained at the Domain boundary. Invalid or
 * non-positive deltas produce no displacement, while the returned center is
 * always clamped far enough from each world edge to contain the player circle.
 */
export function calculateNextPlayerPosition(
  player: Readonly<PlayerState>,
  movementIntent: MovementIntent,
  deltaSeconds: number,
  worldBounds: Bounds,
  movementSpeedUnitsPerSecond = player.movementSpeedUnitsPerSecond,
): LogicalPosition {
  const safeDeltaSeconds =
    Number.isFinite(deltaSeconds) && deltaSeconds > 0 ? deltaSeconds : 0;
  const safeIntent = createMovementIntent(movementIntent.x, movementIntent.y);
  const travelDistance = movementSpeedUnitsPerSecond * safeDeltaSeconds;

  return clampCircleCenterToBounds(
    {
      x:
        safeIntent.x === 0
          ? player.position.x
          : player.position.x + safeIntent.x * travelDistance,
      y:
        safeIntent.y === 0
          ? player.position.y
          : player.position.y + safeIntent.y * travelDistance,
    },
    player.collisionRadius,
    worldBounds,
  );
}
