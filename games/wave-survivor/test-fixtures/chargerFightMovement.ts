import type { ChargerBossState } from "../src/domain/enemies/EnemyState.js";
import {
  createMovementIntent,
  ZERO_MOVEMENT_INTENT,
} from "../src/domain/movement/index.js";
import type { RuntimeState } from "../src/domain/state/RuntimeState.js";

/** Hold gun range until the warning appears, then step sideways out of the charge lane. */
export function chargerFightMovement(
  { player, world }: Pick<RuntimeState, "player" | "world">,
  boss: Readonly<ChargerBossState>,
) {
  const { action } = boss;
  const x = boss.position.x - player.position.x;
  const y = boss.position.y - player.position.y;
  if (action?.phase === "wind-up" || action?.phase === "charge") {
    const sideX = -action.direction.y;
    const sideY = action.direction.x;
    const laneOffset = -x * sideX - y * sideY;
    const clearance = boss.collisionRadius + player.collisionRadius + 12;
    if (Math.abs(laneOffset) >= clearance) return ZERO_MOVEMENT_INTENT;

    const { bounds } = world;
    const centerX = bounds.x + bounds.width / 2 - player.position.x;
    const centerY = bounds.y + bounds.height / 2 - player.position.y;
    const towardCenter = centerX * sideX + centerY * sideY;
    // Choose a side on the line, then keep moving away from the lane.
    const sign =
      Math.sign(Math.abs(laneOffset) > 0.1 ? laneOffset : towardCenter) || 1;
    return createMovementIntent(sideX * sign, sideY * sign);
  }

  const distance = Math.hypot(x, y);
  if (distance > 110) return createMovementIntent(x, y);
  if (distance < 75) return createMovementIntent(-x, -y);
  return ZERO_MOVEMENT_INTENT;
}
