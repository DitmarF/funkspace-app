import { describe, expect, it, vi } from "vitest";
import type { RandomSource } from "../RandomSource.js";
import { createBounds, VISIBLE_ARENA_BOUNDS } from "../arena/index.js";
import { PROTOTYPE_WORLD } from "../arena/WorldDefinition.js";
import {
  calculateLogicalViewSize,
  createCenteredView,
} from "../arena/WorldView.js";
import { BASIC_ENEMY_DEFINITION } from "../enemies/index.js";
import type { LogicalPosition } from "../geometry/index.js";
import {
  calculateEnemySpawnOffset,
  ENTRY_LEAD_SECONDS,
  expandBoundsByOffset,
} from "./SpawnGeometry.js";
import {
  calculateEnemyContactTimeSeconds,
  MAX_SPAWN_ATTEMPTS,
  MINIMUM_CONTACT_TIME_SECONDS,
  tryCreateFairEnemySpawnCandidate,
} from "./SpawnFairness.js";

const SPAWN_BOUNDS = expandBoundsByOffset(
  VISIBLE_ARENA_BOUNDS,
  calculateEnemySpawnOffset(
    BASIC_ENEMY_DEFINITION.collisionRadius,
    BASIC_ENEMY_DEFINITION.movementSpeedUnitsPerSecond,
    ENTRY_LEAD_SECONDS,
  ),
);
const TOP_CENTER_DISTANCE = SPAWN_BOUNDS.width / 2;
const RIGHT_CENTER_DISTANCE = SPAWN_BOUNDS.width + SPAWN_BOUNDS.height / 2;
const BOTTOM_CENTER_DISTANCE =
  SPAWN_BOUNDS.width + SPAWN_BOUNDS.height + SPAWN_BOUNDS.width / 2;
const LEFT_CENTER_DISTANCE =
  2 * SPAWN_BOUNDS.width + SPAWN_BOUNDS.height + SPAWN_BOUNDS.height / 2;
const EDGE_CENTER_DISTANCES = {
  top: TOP_CENTER_DISTANCE,
  right: RIGHT_CENTER_DISTANCE,
  bottom: BOTTOM_CENTER_DISTANCE,
  left: LEFT_CENTER_DISTANCE,
};

function createSequenceRandomSource(distances: readonly number[]) {
  let index = 0;
  const nextFloat = vi.fn((minInclusive: number, maxExclusive: number) => {
    const distance = distances[Math.min(index, distances.length - 1)];
    index += 1;

    if (
      distance === undefined ||
      distance < minInclusive ||
      distance >= maxExclusive
    ) {
      throw new RangeError(
        "Controlled distance is outside the requested range.",
      );
    }

    return distance;
  });
  const source: RandomSource = {
    nextFloat,
    reset: vi.fn(() => {
      index = 0;
    }),
  };

  return { nextFloat, source };
}

function tryCandidate(
  playerPosition: Readonly<LogicalPosition>,
  distances: readonly number[],
  maxSpawnAttempts = distances.length,
  awarenessBounds = VISIBLE_ARENA_BOUNDS,
) {
  const random = createSequenceRandomSource(distances);
  const candidate = tryCreateFairEnemySpawnCandidate(
    awarenessBounds,
    PROTOTYPE_WORLD.bounds,
    BASIC_ENEMY_DEFINITION,
    ENTRY_LEAD_SECONDS,
    playerPosition,
    12,
    MINIMUM_CONTACT_TIME_SECONDS,
    maxSpawnAttempts,
    random.source,
  );

  return { candidate, nextFloat: random.nextFloat };
}

describe("calculateEnemyContactTimeSeconds", () => {
  it("subtracts both collision radii from center distance", () => {
    expect(
      calculateEnemyContactTimeSeconds(
        { x: 0, y: 0 },
        { x: 100, y: 0 },
        10,
        20,
        10,
      ),
    ).toBe(7);
  });

  it("returns zero for tangent or overlapping collision circles", () => {
    expect(
      calculateEnemyContactTimeSeconds(
        { x: 0, y: 0 },
        { x: 30, y: 0 },
        10,
        20,
        10,
      ),
    ).toBe(0);
    expect(
      calculateEnemyContactTimeSeconds(
        { x: 0, y: 0 },
        { x: 10, y: 0 },
        10,
        20,
        10,
      ),
    ).toBe(0);
  });

  it("treats a separated stationary enemy as having unlimited contact time", () => {
    expect(
      calculateEnemyContactTimeSeconds(
        { x: 0, y: 0 },
        { x: 100, y: 0 },
        10,
        20,
        0,
      ),
    ).toBe(Number.POSITIVE_INFINITY);
  });

  it.each([
    [{ x: Number.NaN, y: 0 }, { x: 0, y: 0 }, 1, 1, 1],
    [{ x: 0, y: 0 }, { x: Number.POSITIVE_INFINITY, y: 0 }, 1, 1, 1],
    [{ x: 0, y: 0 }, { x: 10, y: 0 }, -1, 1, 1],
    [{ x: 0, y: 0 }, { x: 10, y: 0 }, 1, -1, 1],
    [{ x: 0, y: 0 }, { x: 10, y: 0 }, 1, 1, -1],
    [{ x: 0, y: 0 }, { x: 10, y: 0 }, 1, 1, Number.NaN],
  ])(
    "rejects invalid contact geometry %#",
    (enemyPosition, playerPosition, enemyRadius, playerRadius, speed) => {
      expect(() =>
        calculateEnemyContactTimeSeconds(
          enemyPosition,
          playerPosition,
          enemyRadius,
          playerRadius,
          speed,
        ),
      ).toThrow(RangeError);
    },
  );
});

describe("tryCreateFairEnemySpawnCandidate", () => {
  const portraitSize = calculateLogicalViewSize(
    PROTOTYPE_WORLD.view,
    PROTOTYPE_WORLD.view.minAspect,
  );

  it("rejects a candidate below the minimum contact time", () => {
    const { candidate, nextFloat } = tryCandidate({ x: 180, y: 12 }, [
      TOP_CENTER_DISTANCE,
    ]);

    expect(candidate).toBeNull();
    expect(nextFloat).toHaveBeenCalledOnce();
  });

  it("accepts a candidate exactly at the inclusive minimum", () => {
    const playerY =
      SPAWN_BOUNDS.y +
      BASIC_ENEMY_DEFINITION.collisionRadius +
      12 +
      BASIC_ENEMY_DEFINITION.movementSpeedUnitsPerSecond *
        MINIMUM_CONTACT_TIME_SECONDS;
    const { candidate, nextFloat } = tryCandidate({ x: 180, y: playerY }, [
      TOP_CENTER_DISTANCE,
    ]);

    expect(candidate).toEqual({
      edge: "top",
      position: { x: 180, y: SPAWN_BOUNDS.y },
    });
    expect(nextFloat).toHaveBeenCalledOnce();
  });

  it("accepts the first fair candidate after an unfair candidate", () => {
    const { candidate, nextFloat } = tryCandidate({ x: 180, y: 12 }, [
      TOP_CENTER_DISTANCE,
      BOTTOM_CENTER_DISTANCE,
    ]);

    expect(candidate?.edge).toBe("bottom");
    expect(nextFloat).toHaveBeenCalledTimes(2);
  });

  it("returns no unfair fallback after the bounded attempts are exhausted", () => {
    const { candidate, nextFloat } = tryCandidate(
      { x: 180, y: 12 },
      [TOP_CENTER_DISTANCE],
      3,
    );

    expect(candidate).toBeNull();
    expect(nextFloat).toHaveBeenCalledTimes(3);
  });

  it.each([
    ["top", { x: 180, y: 12 }, TOP_CENTER_DISTANCE],
    ["right", { x: 348, y: 320 }, RIGHT_CENTER_DISTANCE],
    ["bottom", { x: 180, y: 628 }, BOTTOM_CENTER_DISTANCE],
    ["left", { x: 12, y: 320 }, LEFT_CENTER_DISTANCE],
  ] as const)(
    "rejects the immediately approaching %s candidate for a near-edge player",
    (_edge, playerPosition, distance) => {
      expect(tryCandidate(playerPosition, [distance]).candidate).toBeNull();
    },
  );

  it.each([
    ["top", { x: 180, y: -388 }, "top", "bottom"],
    ["right", { x: 888, y: 320 }, "right", "left"],
    ["bottom", { x: 180, y: 1028 }, "bottom", "top"],
    ["left", { x: -528, y: 320 }, "left", "right"],
    ["top left", { x: -528, y: -388 }, "top", "right"],
    ["top right", { x: 888, y: -388 }, "top", "left"],
    ["bottom right", { x: 888, y: 1028 }, "bottom", "left"],
    ["bottom left", { x: -528, y: 1028 }, "bottom", "right"],
  ] as const)(
    "rejects the outside sample and uses a legal approach at the %s limit",
    (_limit, playerPosition, outsideEdge, insideEdge) => {
      const { candidate, nextFloat } = tryCandidate(
        playerPosition,
        [EDGE_CENTER_DISTANCES[outsideEdge], EDGE_CENTER_DISTANCES[insideEdge]],
        2,
        createCenteredView(playerPosition, portraitSize),
      );
      expect(nextFloat).toHaveBeenCalledTimes(2);
      expect(candidate?.edge).toBe(insideEdge);
      expect(candidate!.position.x).toBeGreaterThanOrEqual(-528);
      expect(candidate!.position.x).toBeLessThanOrEqual(888);
      expect(candidate!.position.y).toBeGreaterThanOrEqual(-388);
      expect(candidate!.position.y).toBeLessThanOrEqual(1028);
      expect(
        calculateEnemyContactTimeSeconds(
          candidate!.position,
          playerPosition,
          BASIC_ENEMY_DEFINITION.collisionRadius,
          PROTOTYPE_WORLD.playerCollisionRadius,
          BASIC_ENEMY_DEFINITION.movementSpeedUnitsPerSecond,
        ),
      ).toBeGreaterThanOrEqual(MINIMUM_CONTACT_TIME_SECONDS);
    },
  );

  it("uses the full sampling budget if the corner draws all land outside the world", () => {
    const playerPosition = { x: -528, y: -388 };
    const { candidate, nextFloat } = tryCandidate(
      playerPosition,
      [TOP_CENTER_DISTANCE],
      MAX_SPAWN_ATTEMPTS,
      createCenteredView(playerPosition, portraitSize),
    );

    expect(candidate).toBeNull();
    expect(nextFloat).toHaveBeenCalledTimes(12);
  });

  it.each([
    [642, { x: 888, y: 320 }],
    [643, null],
  ] as const)(
    "requires full circle clearance at the world wall from player x=%s",
    (x, expected) => {
      const playerPosition = { x, y: 320 };
      const { candidate } = tryCandidate(
        playerPosition,
        [RIGHT_CENTER_DISTANCE],
        1,
        createCenteredView(playerPosition, portraitSize),
      );

      expect(candidate?.position ?? null).toEqual(expected);
    },
  );

  it("rejects a corner target outside contact reach from the legal inset", () => {
    // The bottom-right sample at (86, 86) otherwise meets clearance and lead.
    const random = createSequenceRandomSource([340]);
    const playerPosition = { x: 1, y: 1 };
    const candidate = tryCreateFairEnemySpawnCandidate(
      createBounds(-18, -18, 38, 38),
      createBounds(0, 0, 100, 100),
      BASIC_ENEMY_DEFINITION,
      ENTRY_LEAD_SECONDS,
      playerPosition,
      1,
      MINIMUM_CONTACT_TIME_SECONDS,
      MAX_SPAWN_ATTEMPTS,
      random.source,
    );

    expect(candidate).toBeNull();
    expect(random.nextFloat).not.toHaveBeenCalled();
  });

  it("rejects invalid fairness configuration before sampling", () => {
    const random = createSequenceRandomSource([TOP_CENTER_DISTANCE]);

    expect(() =>
      tryCreateFairEnemySpawnCandidate(
        VISIBLE_ARENA_BOUNDS,
        PROTOTYPE_WORLD.bounds,
        BASIC_ENEMY_DEFINITION,
        ENTRY_LEAD_SECONDS,
        { x: 180, y: 320 },
        12,
        Number.NaN,
        1,
        random.source,
      ),
    ).toThrow(RangeError);
    expect(() =>
      tryCreateFairEnemySpawnCandidate(
        VISIBLE_ARENA_BOUNDS,
        PROTOTYPE_WORLD.bounds,
        BASIC_ENEMY_DEFINITION,
        ENTRY_LEAD_SECONDS,
        { x: 180, y: 320 },
        12,
        MINIMUM_CONTACT_TIME_SECONDS,
        0,
        random.source,
      ),
    ).toThrow(RangeError);
    expect(random.nextFloat).not.toHaveBeenCalled();
  });
});
