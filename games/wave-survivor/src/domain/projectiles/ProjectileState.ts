import type { Bounds } from "../arena/index.js";
import { resolveAttackFacing } from "../combat/AttackFacing.js";
import type { FirearmDefinition } from "../combat/WeaponDefinition.js";
import {
  doesCircleIntersectBounds,
  type LogicalPosition,
} from "../geometry/index.js";

/** Keep shots near the world independently of the visible camera rectangle. */
export const PROJECTILE_DESPAWN_MARGIN = 32;

type ProjectileLaunch = Pick<
  FirearmDefinition,
  | "kind"
  | "projectileSpeedUnitsPerSecond"
  | "projectileCollisionRadius"
  | "projectileTravelUnits"
  | "damage"
>;

/** Launch data and mutable progress for one deterministic non-homing shot. */
export interface ProjectileState {
  readonly id: number;
  readonly weaponKind: FirearmDefinition["kind"];
  readonly origin: Readonly<LogicalPosition>;
  readonly direction: Readonly<LogicalPosition>;
  readonly speedUnitsPerSecond: number;
  readonly travelUnits: number;
  distanceTravelledUnits: number;
  position: LogicalPosition;
  readonly collisionRadius: number;
  readonly damage: number;
}

function isFinitePosition(position: Readonly<LogicalPosition>): boolean {
  return Number.isFinite(position.x * position.x + position.y * position.y);
}

/** Capture one independent shot from the supplied launch parameters. */
export function createProjectileState(
  id: number,
  origin: Readonly<LogicalPosition>,
  target: Readonly<LogicalPosition>,
  launch: ProjectileLaunch,
): ProjectileState {
  if (!isFinitePosition(origin) || !isFinitePosition(target)) {
    throw new RangeError("Projectile aim requires finite logical coordinates.");
  }

  return createProjectileStateFromDirection(
    id,
    origin,
    resolveAttackFacing(origin, target),
    launch,
  );
}

/** Capture one independent shot from a unit launch direction. */
export function createProjectileStateFromDirection(
  id: number,
  origin: Readonly<LogicalPosition>,
  direction: Readonly<LogicalPosition>,
  launch: ProjectileLaunch,
): ProjectileState {
  if (!Number.isSafeInteger(id) || id <= 0) {
    throw new RangeError("Projectile ID must be a positive safe integer.");
  }

  const projectile: ProjectileState = {
    id,
    weaponKind: launch.kind,
    origin: Object.freeze({ ...origin }),
    direction: Object.freeze({ ...direction }),
    speedUnitsPerSecond: launch.projectileSpeedUnitsPerSecond,
    travelUnits: launch.projectileTravelUnits,
    distanceTravelledUnits: 0,
    position: { ...origin },
    collisionRadius: launch.projectileCollisionRadius,
    damage: launch.damage,
  };

  if (!isProjectileStateValid(projectile)) {
    throw new RangeError("Invalid projectile launch parameters.");
  }

  return projectile;
}

/** Check the numeric invariants required to simulate a projectile safely. */
export function isProjectileStateValid(
  projectile: Readonly<ProjectileState>,
): boolean {
  const {
    direction,
    speedUnitsPerSecond,
    travelUnits,
    distanceTravelledUnits,
  } = projectile;
  const directionSquared =
    direction.x * direction.x + direction.y * direction.y;

  return (
    Number.isSafeInteger(projectile.id) &&
    projectile.id > 0 &&
    isFinitePosition(projectile.origin) &&
    isFinitePosition(projectile.position) &&
    Math.abs(directionSquared - 1) <= 1e-12 &&
    Number.isFinite(speedUnitsPerSecond) &&
    speedUnitsPerSecond > 0 &&
    projectile.collisionRadius > 0 &&
    Number.isFinite(projectile.collisionRadius * projectile.collisionRadius) &&
    Number.isFinite(projectile.damage) &&
    projectile.damage > 0 &&
    Number.isFinite(travelUnits * travelUnits) &&
    travelUnits > 0 &&
    distanceTravelledUnits >= 0 &&
    distanceTravelledUnits <= travelUnits
  );
}

/** Retain a valid projectile while its circle touches the despawn bounds. */
export function shouldRetainProjectileWithinBounds(
  projectile: Readonly<ProjectileState>,
  despawnBounds: Bounds,
): boolean {
  if (!isProjectileStateValid(projectile)) return false;

  return doesCircleIntersectBounds(
    projectile.position,
    projectile.collisionRadius,
    despawnBounds,
  );
}
