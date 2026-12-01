import { clipCircleTravelToBounds, type Bounds } from "../arena/Arena.js";
import type { LogicalPosition } from "../geometry/LogicalPosition.js";
import type { MovementIntent } from "./MovementIntent.js";

export const DASH_DISTANCE_UNITS = 64;
export const DASH_DURATION_SECONDS = 0.18;
export const DASH_RECHARGE_SECONDS = 5;
const DASH_SPEED_UNITS_PER_SECOND = DASH_DISTANCE_UNITS / DASH_DURATION_SECONDS;

export const INITIAL_DASH_DIRECTION: Readonly<LogicalPosition> = Object.freeze({
  x: 1,
  y: 0,
});

export interface DashBurst {
  readonly origin: Readonly<LogicalPosition>;
  readonly landing: Readonly<LogicalPosition>;
  readonly direction: Readonly<LogicalPosition>;
  readonly durationSeconds: number;
  readonly elapsedSeconds: number;
}

/** Resolve a full-strength direction while preserving stationary aim. */
export function resolveDashDirection(
  movementIntent: MovementIntent,
  lastDirection: Readonly<LogicalPosition>,
): Readonly<LogicalPosition> {
  const { x, y } = movementIntent;
  if (!Number.isFinite(x) || !Number.isFinite(y) || (x === 0 && y === 0)) {
    return lastDirection;
  }

  const largestComponent = Math.max(Math.abs(x), Math.abs(y));
  const scaledX = x / largestComponent;
  const scaledY = y / largestComponent;
  const length = Math.hypot(scaledX, scaledY);
  const directionX = scaledX / length;
  const directionY = scaledY / length;
  if (directionX === lastDirection.x && directionY === lastDirection.y) {
    return lastDirection;
  }
  return Object.freeze({ x: directionX, y: directionY });
}

/** Commit a direction and the first legal landing point along it. */
export function createDashBurst(
  position: Readonly<LogicalPosition>,
  collisionRadius: number,
  worldBounds: Bounds,
  direction: Readonly<LogicalPosition>,
): DashBurst | null {
  const travel = clipCircleTravelToBounds(
    position,
    direction,
    collisionRadius,
    DASH_DISTANCE_UNITS,
    worldBounds,
  );
  if (travel.distance <= 0) return null;

  return {
    origin: { ...position },
    landing: travel.to,
    direction: Object.freeze({ ...direction }),
    durationSeconds: travel.distance / DASH_SPEED_UNITS_PER_SECOND,
    elapsedSeconds: 0,
  };
}

/** Advance through the burst, keeping the player at the landing point afterward. */
export function advanceDashBurst(
  burst: DashBurst,
  deltaSeconds: number,
): {
  readonly position: LogicalPosition;
  readonly burst: DashBurst | null;
  readonly immuneSeconds: number;
} {
  const safeDelta =
    Number.isFinite(deltaSeconds) && deltaSeconds > 0 ? deltaSeconds : 0;
  const remainingSeconds = burst.durationSeconds - burst.elapsedSeconds;
  const immuneSeconds = Math.min(safeDelta, remainingSeconds);
  const elapsedSeconds = burst.elapsedSeconds + immuneSeconds;
  if (
    immuneSeconds === remainingSeconds ||
    elapsedSeconds >= burst.durationSeconds
  ) {
    return {
      position: { ...burst.landing },
      burst: null,
      immuneSeconds,
    };
  }

  const distance = elapsedSeconds * DASH_SPEED_UNITS_PER_SECOND;
  return {
    position: {
      x: burst.origin.x + distance * burst.direction.x,
      y: burst.origin.y + distance * burst.direction.y,
    },
    burst: { ...burst, elapsedSeconds },
    immuneSeconds,
  };
}
