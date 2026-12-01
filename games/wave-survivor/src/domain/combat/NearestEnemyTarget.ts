import type { Bounds } from "../arena/index.js";
import {
  isEnemyStateValid,
  isEnemyTargetable,
  type EnemyState,
} from "../enemies/index.js";
import {
  doesCircleIntersectBounds,
  type LogicalPosition,
} from "../geometry/index.js";

/** An attack may target a living enemy whose body intersects the current view. */
export function isVisibleAttackTarget(
  enemy: Readonly<EnemyState>,
  awarenessBounds: Bounds,
): boolean {
  return (
    isEnemyTargetable(enemy) &&
    enemy.currentHealth > 0 &&
    isEnemyStateValid(enemy) &&
    doesCircleIntersectBounds(
      enemy.position,
      enemy.collisionRadius,
      awarenessBounds,
    )
  );
}

/** Compare inclusive reach with room for rounding in the squared distance. */
export function isWithinSquaredAttackReach(
  squaredDistance: number,
  squaredReach: number,
): boolean {
  return squaredDistance - squaredReach <= squaredReach * Number.EPSILON * 32;
}

/**
 * Select the nearest visible, damageable enemy within center-to-center reach.
 *
 * Squared center-to-center distance avoids a square root per candidate. Enemy
 * ID provides deterministic ordering when multiple candidates are equidistant.
 */
export function findNearestTargetableEnemy(
  playerPosition: Readonly<LogicalPosition>,
  enemies: readonly Readonly<EnemyState>[],
  awarenessBounds: Bounds,
  maxReachUnits: number,
): Readonly<EnemyState> | null {
  const maxSquaredReach = maxReachUnits * maxReachUnits;
  if (!Number.isFinite(maxSquaredReach) || maxReachUnits < 0) return null;

  let nearestEnemy: Readonly<EnemyState> | null = null;
  let nearestSquaredDistance = Number.POSITIVE_INFINITY;

  for (const enemy of enemies) {
    const distanceX = enemy.position.x - playerPosition.x;
    const distanceY = enemy.position.y - playerPosition.y;
    const squaredDistance = distanceX * distanceX + distanceY * distanceY;

    if (
      !isWithinSquaredAttackReach(squaredDistance, maxSquaredReach) ||
      !isVisibleAttackTarget(enemy, awarenessBounds)
    ) {
      continue;
    }

    if (
      squaredDistance < nearestSquaredDistance ||
      (squaredDistance === nearestSquaredDistance &&
        nearestEnemy !== null &&
        enemy.id < nearestEnemy.id)
    ) {
      nearestEnemy = enemy;
      nearestSquaredDistance = squaredDistance;
    }
  }

  return nearestEnemy;
}
