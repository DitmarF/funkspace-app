import type { LogicalPosition } from "../geometry/index.js";
import {
  createProjectileStateFromDirection,
  type ProjectileState,
} from "../projectiles/ProjectileState.js";
import { resolveAttackFacing } from "./AttackFacing.js";
import { SHOTGUN_DEFINITION } from "./WeaponDefinition.js";

/** Capture one aim and build a symmetric fan in ascending angle and ID order. */
export function createShotgunVolley(
  firstProjectileId: number,
  origin: Readonly<LogicalPosition>,
  target: Readonly<LogicalPosition>,
  previousFacing: Readonly<LogicalPosition>,
): { facing: Readonly<LogicalPosition>; pellets: ProjectileState[] } {
  const facing = Object.freeze(
    resolveAttackFacing(origin, target, previousFacing),
  );
  const { pelletCount, pelletSpreadDegrees } = SHOTGUN_DEFINITION;
  const centerIndex = (pelletCount - 1) / 2;
  const angleStepRadians =
    (pelletSpreadDegrees * Math.PI) / (180 * Math.max(pelletCount - 1, 1));
  const pellets = Array.from({ length: pelletCount }, (_, index) => {
    const angle = (index - centerIndex) * angleStepRadians;
    const cosine = Math.cos(angle);
    const sine = Math.sin(angle);
    return createProjectileStateFromDirection(
      firstProjectileId + index,
      origin,
      {
        x: facing.x * cosine - facing.y * sine,
        y: facing.x * sine + facing.y * cosine,
      },
      SHOTGUN_DEFINITION,
    );
  });
  return { facing, pellets };
}
