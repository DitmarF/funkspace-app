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
    if (
      !isEnemyStateValid(enemy) ||
      !isEnemyTargetable(enemy) ||
      enemy.currentHealth <= 0
    ) {
      continue;
    }

    const distanceX = enemy.position.x - playerPosition.x;
    const distanceY = enemy.position.y - playerPosition.y;
    const squaredDistance = distanceX * distanceX + distanceY * distanceY;

    if (
      !Number.isFinite(squaredDistance) ||
      squaredDistance > maxSquaredReach ||
      !doesCircleIntersectBounds(
        enemy.position,
        enemy.collisionRadius,
        awarenessBounds,
      )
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
