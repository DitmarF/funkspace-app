import type { Bounds } from "../arena/index.js";
import type { EnemyState } from "../enemies/index.js";
import type { LogicalPosition } from "../geometry/index.js";
import {
  isVisibleAttackTarget,
  isWithinSquaredAttackReach,
} from "./NearestEnemyTarget.js";
import { KNIFE_DEFINITION } from "./WeaponDefinition.js";

export const INITIAL_ATTACK_FACING: Readonly<LogicalPosition> = Object.freeze({
  x: 1,
  y: 0,
});

/** The committed world-space damage sector, shared with the renderer. */
export interface KnifeSweepSector {
  readonly origin: Readonly<LogicalPosition>;
  readonly facing: Readonly<LogicalPosition>;
  readonly radius: number;
  readonly halfAngleRadians: number;
}

export function createKnifeSweepSector(
  origin: Readonly<LogicalPosition>,
  target: Readonly<LogicalPosition>,
  previousFacing: Readonly<LogicalPosition>,
): KnifeSweepSector {
  const x = target.x - origin.x;
  const y = target.y - origin.y;
  const distance = Math.hypot(x, y);
  const facing =
    distance === 0
      ? { ...previousFacing }
      : {
          x: x / distance,
          y: y / distance,
        };
  return Object.freeze({
    origin: Object.freeze({ ...origin }),
    facing: Object.freeze(facing),
    radius: KNIFE_DEFINITION.reachUnits,
    halfAngleRadians: (KNIFE_DEFINITION.arcDegrees * Math.PI) / 360,
  });
}

function isCenterInSector(
  center: Readonly<LogicalPosition>,
  sector: KnifeSweepSector,
): boolean {
  const x = center.x - sector.origin.x;
  const y = center.y - sector.origin.y;
  const squaredDistance = x * x + y * y;
  if (!isWithinSquaredAttackReach(squaredDistance, sector.radius ** 2))
    return false;
  if (squaredDistance === 0) return true;

  const { facing } = sector;
  const cross = facing.x * y - facing.y * x;
  const dot = facing.x * x + facing.y * y;
  // Allow rounding at the angular edges reconstructed from world coordinates.
  return Math.abs(Math.atan2(cross, dot)) <= sector.halfAngleRadians + 1e-12;
}

/** Damage each eligible enemy ID once, in ascending order. */
export function resolveKnifeSweep(
  sector: KnifeSweepSector,
  enemies: readonly EnemyState[],
  awarenessBounds: Bounds,
): void {
  const targets = enemies
    .filter(
      (enemy) =>
        isCenterInSector(enemy.position, sector) &&
        isVisibleAttackTarget(enemy, awarenessBounds),
    )
    .sort((left, right) => left.id - right.id);

  let lastHitId = 0;
  for (const enemy of targets) {
    if (enemy.id === lastHitId) continue;
    enemy.currentHealth -= KNIFE_DEFINITION.damage;
    lastHitId = enemy.id;
  }
}
