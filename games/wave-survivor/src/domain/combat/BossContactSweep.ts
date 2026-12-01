import type { BossMovementSegment } from "../enemies/ChargerBoss.js";
import type { LogicalPosition } from "../geometry/index.js";

/** Swept circles in relative space. The player traverses its bounded fixed-step
 * displacement linearly; boss segments preserve action deadlines and wall stops.
 * The first vulnerable fraction may fall inside a boss segment.
 * This reports geometry only: shared contact handling still owns eligibility,
 * immunity, damage, and lowest-ID selection after projectile defeats.
 */
export function doesBossSweepContactPlayer(
  segments: readonly BossMovementSegment[],
  playerFrom: Readonly<LogicalPosition>,
  playerTo: Readonly<LogicalPosition>,
  combinedRadius: number,
  contactStartFraction = 0,
): boolean {
  const playerDx = playerTo.x - playerFrom.x;
  const playerDy = playerTo.y - playerFrom.y;
  return segments.some((segment) => {
    if (segment.endFraction < contactStartFraction) return false;

    const segmentDuration = segment.endFraction - segment.startFraction;
    const vulnerableStart =
      contactStartFraction <= segment.startFraction
        ? 0
        : (contactStartFraction - segment.startFraction) / segmentDuration;
    const x = segment.from.x - playerFrom.x - playerDx * segment.startFraction;
    const y = segment.from.y - playerFrom.y - playerDy * segment.startFraction;
    const dx = segment.to.x - segment.from.x - playerDx * segmentDuration;
    const dy = segment.to.y - segment.from.y - playerDy * segmentDuration;
    const lengthSquared = dx * dx + dy * dy;
    const fraction =
      lengthSquared === 0
        ? vulnerableStart
        : Math.max(
            vulnerableStart,
            Math.min(1, -(x * dx + y * dy) / lengthSquared),
          );
    return Math.hypot(x + dx * fraction, y + dy * fraction) <= combinedRadius;
  });
}
