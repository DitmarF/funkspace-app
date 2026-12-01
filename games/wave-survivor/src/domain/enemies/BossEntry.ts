import { doesCircleFitInsideBounds, type Bounds } from "../arena/Arena.js";
import type { LogicalPosition } from "../geometry/LogicalPosition.js";
import {
  calculateEnemyContactTimeSeconds,
  MINIMUM_CONTACT_TIME_SECONDS,
} from "../spawning/SpawnFairness.js";
import { calculateEnemySpawnOffset } from "../spawning/SpawnGeometry.js";
import {
  CHARGER_BOSS_DEFINITION,
  createChargerBossState,
} from "./ChargerBoss.js";
import {
  isEnemyStateValid,
  type BossEntryLane,
  type ChargerBossState,
} from "./EnemyState.js";

export type { BossEntryLane } from "./EnemyState.js";

/** Unobstructed warning time before the entering body first touches the view. */
export const BOSS_ENTRY_LEAD_SECONDS = 1.5;
const { collisionRadius: RADIUS, movementSpeedUnitsPerSecond: SPEED } =
  CHARGER_BOSS_DEFINITION;
const ENTRY_OFFSET = calculateEnemySpawnOffset(
  RADIUS,
  SPEED,
  BOSS_ENTRY_LEAD_SECONDS,
);
export const BOSS_ENTRY_DURATION_SECONDS = (ENTRY_OFFSET + RADIUS) / SPEED;

/** Choose a fully legal lane in stable top, right, bottom, left order. */
export function findBossEntryLane(
  worldBounds: Bounds,
  awareness: Bounds,
  playerPosition: Readonly<LogicalPosition>,
  playerRadius: number,
): BossEntryLane | null {
  const worldRight = worldBounds.x + worldBounds.width;
  const worldBottom = worldBounds.y + worldBounds.height;
  const viewRight = awareness.x + awareness.width;
  const viewBottom = awareness.y + awareness.height;
  if (
    ![
      worldBounds.x,
      worldBounds.y,
      worldRight,
      worldBottom,
      awareness.x,
      awareness.y,
      viewRight,
      viewBottom,
      playerPosition.x,
      playerPosition.y,
      playerRadius,
    ].every(Number.isFinite) ||
    playerRadius < 0 ||
    awareness.width < 2 * RADIUS ||
    awareness.height < 2 * RADIUS
  ) {
    return null;
  }

  const edges = [
    { side: "top", horizontal: true, coordinate: awareness.y, inward: 1 },
    { side: "right", horizontal: false, coordinate: viewRight, inward: -1 },
    { side: "bottom", horizontal: true, coordinate: viewBottom, inward: -1 },
    { side: "left", horizontal: false, coordinate: awareness.x, inward: 1 },
  ] as const;

  for (const { side, horizontal, coordinate, inward } of edges) {
    const min = horizontal
      ? Math.max(awareness.x, worldBounds.x) + RADIUS
      : Math.max(awareness.y, worldBounds.y) + RADIUS;
    const max = horizontal
      ? Math.min(viewRight, worldRight) - RADIUS
      : Math.min(viewBottom, worldBottom) - RADIUS;
    if (min > max) continue;

    const from = coordinate - inward * ENTRY_OFFSET;
    const to = coordinate + inward * RADIUS;
    const playerAcross = horizontal ? playerPosition.x : playerPosition.y;
    const centered = Math.max(min, Math.min(max, playerAcross));
    // Where a centered exit is too close, either end can be farther from the player.
    for (const across of [centered, min, max]) {
      const origin = horizontal
        ? { x: across, y: from }
        : { x: from, y: across };
      const destination = horizontal
        ? { x: across, y: to }
        : { x: to, y: across };
      // The radius-inset world is convex, so legal endpoints give a legal segment.
      if (
        doesCircleFitInsideBounds(origin, RADIUS, worldBounds) &&
        doesCircleFitInsideBounds(destination, RADIUS, worldBounds) &&
        calculateEnemyContactTimeSeconds(
          destination,
          playerPosition,
          RADIUS,
          playerRadius,
          SPEED,
        ) >= MINIMUM_CONTACT_TIME_SECONDS
      ) {
        return { side, from: origin, to: destination };
      }
    }
  }
  return null;
}

export function createEnteringBoss(
  id: number,
  simulationTimeSeconds: number,
  lane: BossEntryLane,
): ChargerBossState {
  const endsAt = simulationTimeSeconds + BOSS_ENTRY_DURATION_SECONDS;
  if (
    !Number.isFinite(simulationTimeSeconds) ||
    simulationTimeSeconds < 0 ||
    !Number.isFinite(endsAt) ||
    endsAt <= simulationTimeSeconds
  ) {
    throw new RangeError("Boss entry requires finite gameplay time.");
  }
  const boss = createChargerBossState(id, lane.from);
  boss.entryStartedAtSeconds = simulationTimeSeconds;
  boss.entryLane = Object.freeze({
    side: lane.side,
    from: Object.freeze({ ...lane.from }),
    to: Object.freeze({ ...lane.to }),
  });
  if (!isEnemyStateValid(boss)) {
    throw new RangeError("Boss entry requires a finite lane.");
  }
  return boss;
}

/** Follow the accepted lane until the full body clears the entry edge. */
export function advanceBossEntry(
  boss: ChargerBossState,
  simulationTimeSeconds: number,
): void {
  const { entryLane, entryStartedAtSeconds } = boss;
  if (
    boss.phase !== "entering" ||
    entryLane === null ||
    entryStartedAtSeconds === null ||
    !Number.isFinite(simulationTimeSeconds) ||
    simulationTimeSeconds < entryStartedAtSeconds
  ) {
    return;
  }

  const { from, to } = entryLane;
  if (
    simulationTimeSeconds >=
    entryStartedAtSeconds + BOSS_ENTRY_DURATION_SECONDS
  ) {
    boss.position = { ...to };
    boss.phase = "active";
    boss.entryStartedAtSeconds = null;
    boss.entryLane = null;
    return;
  }

  const progress =
    (simulationTimeSeconds - entryStartedAtSeconds) /
    BOSS_ENTRY_DURATION_SECONDS;
  boss.position = {
    x: from.x + (to.x - from.x) * progress,
    y: from.y + (to.y - from.y) * progress,
  };
}
