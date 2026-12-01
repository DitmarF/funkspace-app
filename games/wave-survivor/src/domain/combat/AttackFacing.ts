import type { LogicalPosition } from "../geometry/index.js";

export const INITIAL_ATTACK_FACING: Readonly<LogicalPosition> = Object.freeze({
  x: 1,
  y: 0,
});

/** Resolve a unit aim direction, using the supplied facing at coincident centers. */
export function resolveAttackFacing(
  origin: Readonly<LogicalPosition>,
  target: Readonly<LogicalPosition>,
  fallback: Readonly<LogicalPosition> = INITIAL_ATTACK_FACING,
): LogicalPosition {
  const x = target.x - origin.x;
  const y = target.y - origin.y;
  const distance = Math.hypot(x, y);
  return distance === 0
    ? { ...fallback }
    : { x: x / distance, y: y / distance };
}
