import type { RandomSource } from "../RandomSource.js";
import { createBounds, type Bounds } from "../arena/index.js";
import type { EnemyDefinition } from "../enemies/index.js";
import {
  samplePerimeterPoint,
  type PerimeterSample,
} from "./PerimeterSampling.js";

/** Provisional offscreen travel time from the awareness perimeter. */
export const ENTRY_LEAD_SECONDS = 0.75;

/** Additional logical clearance beyond the complete enemy spawn perimeter. */
export const DESPAWN_EXTRA_MARGIN = 64;

function assertFiniteNonNegative(value: number, name: string): void {
  if (!Number.isFinite(value) || value < 0) {
    throw new RangeError(`${name} must be finite and non-negative.`);
  }
}

/**
 * Calculate logical spawn distance from collision size and entry travel.
 *
 * At zero speed the offset equals the radius, so a perimeter-sampled circle is
 * tangent to the awareness boundary and does not overlap its interior.
 */
export function calculateEnemySpawnOffset(
  enemyCollisionRadius: number,
  enemySpeedUnitsPerSecond: number,
  entryLeadSeconds: number,
): number {
  assertFiniteNonNegative(enemyCollisionRadius, "Enemy collision radius");
  assertFiniteNonNegative(enemySpeedUnitsPerSecond, "Enemy movement speed");
  assertFiniteNonNegative(entryLeadSeconds, "Entry lead duration");

  const offset =
    enemyCollisionRadius + enemySpeedUnitsPerSecond * entryLeadSeconds;

  if (!Number.isFinite(offset)) {
    throw new RangeError("Enemy spawn offset must remain finite.");
  }

  return offset;
}

/**
 * Calculate the outer cleanup offset from the matching spawn offset and an
 * additional safety margin. This keeps the complete spawn perimeter inside
 * the despawn bounds.
 */
export function calculateEnemyDespawnOffset(
  enemyCollisionRadius: number,
  enemySpeedUnitsPerSecond: number,
  entryLeadSeconds: number,
  despawnExtraMargin: number,
): number {
  assertFiniteNonNegative(despawnExtraMargin, "Despawn extra margin");

  const despawnOffset =
    calculateEnemySpawnOffset(
      enemyCollisionRadius,
      enemySpeedUnitsPerSecond,
      entryLeadSeconds,
    ) + despawnExtraMargin;

  if (!Number.isFinite(despawnOffset)) {
    throw new RangeError("Enemy despawn offset must remain finite.");
  }

  return despawnOffset;
}

/** Expand logical bounds equally on every side by a non-negative offset. */
export function expandBoundsByOffset(
  bounds: Bounds,
  offset: number,
): Readonly<Bounds> {
  if (
    !Number.isFinite(bounds.x) ||
    !Number.isFinite(bounds.y) ||
    !Number.isFinite(bounds.width) ||
    !Number.isFinite(bounds.height)
  ) {
    throw new RangeError("Bounds must contain only finite values.");
  }

  if (bounds.width <= 0 || bounds.height <= 0) {
    throw new RangeError("Bounds must have positive dimensions.");
  }

  assertFiniteNonNegative(offset, "Bounds expansion offset");

  const expandedX = bounds.x - offset;
  const expandedY = bounds.y - offset;
  const expandedWidth = bounds.width + 2 * offset;
  const expandedHeight = bounds.height + 2 * offset;

  if (
    !Number.isFinite(expandedX) ||
    !Number.isFinite(expandedY) ||
    !Number.isFinite(expandedWidth) ||
    !Number.isFinite(expandedHeight)
  ) {
    throw new RangeError("Expanded bounds must remain finite.");
  }

  return createBounds(expandedX, expandedY, expandedWidth, expandedHeight);
}

/** Derive logical cleanup bounds for one enemy definition. */
export function createEnemyDespawnBounds(
  visibleBounds: Bounds,
  enemyDefinition: EnemyDefinition,
  entryLeadSeconds: number,
  despawnExtraMargin: number,
): Readonly<Bounds> {
  const despawnOffset = calculateEnemyDespawnOffset(
    enemyDefinition.collisionRadius,
    enemyDefinition.movementSpeedUnitsPerSecond,
    entryLeadSeconds,
    despawnExtraMargin,
  );

  return expandBoundsByOffset(visibleBounds, despawnOffset);
}

/** Derive the perimeter that provides body clearance and the requested lead. */
export function createEnemySpawnBounds(
  awarenessBounds: Bounds,
  enemyDefinition: EnemyDefinition,
  entryLeadSeconds: number,
): Readonly<Bounds> {
  const offset = calculateEnemySpawnOffset(
    enemyDefinition.collisionRadius,
    enemyDefinition.movementSpeedUnitsPerSecond,
    entryLeadSeconds,
  );
  return expandBoundsByOffset(awarenessBounds, offset);
}

/** Create one pure offscreen candidate without mutating runtime state. */
export function createEnemySpawnCandidate(
  awarenessBounds: Bounds,
  enemyDefinition: EnemyDefinition,
  entryLeadSeconds: number,
  randomSource: RandomSource,
): PerimeterSample {
  return samplePerimeterPoint(
    createEnemySpawnBounds(awarenessBounds, enemyDefinition, entryLeadSeconds),
    randomSource,
  );
}
