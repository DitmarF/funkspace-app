import {
  isProjectileStateValid,
  type ProjectileState,
} from "./ProjectileState.js";

/** Move from the launch origin and clip the final step to the travel budget. */
export function moveProjectile(
  projectile: ProjectileState,
  deltaSeconds: number,
): void {
  if (!isProjectileStateValid(projectile)) return;
  if (!Number.isFinite(deltaSeconds) || deltaSeconds <= 0) return;

  const nextDistance = Math.min(
    projectile.travelUnits,
    projectile.distanceTravelledUnits +
      projectile.speedUnitsPerSecond * deltaSeconds,
  );
  projectile.position.x =
    projectile.origin.x + projectile.direction.x * nextDistance;
  projectile.position.y =
    projectile.origin.y + projectile.direction.y * nextDistance;
  projectile.distanceTravelledUnits = nextDistance;
}
