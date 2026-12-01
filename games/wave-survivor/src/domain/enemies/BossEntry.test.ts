import { describe, expect, it } from "vitest";
import { createBounds, doesCircleFitInsideBounds } from "../arena/Arena.js";
import { PROTOTYPE_WORLD } from "../arena/WorldDefinition.js";
import { createCenteredView } from "../arena/WorldView.js";
import {
  advanceBossEntry,
  BOSS_ENTRY_DURATION_SECONDS,
  BOSS_ENTRY_LEAD_SECONDS,
  createEnteringBoss,
  findBossEntryLane,
  type BossEntryLane,
} from "./BossEntry.js";
import {
  canEnemyDealContactDamage,
  isEnemyStateValid,
  isEnemyTargetable,
} from "./EnemyState.js";

const { bounds: WORLD, playerCollisionRadius: PLAYER_RADIUS } = PROTOTYPE_WORLD;
const PORTRAIT = { width: 360, height: 640 };
const CENTER = { x: 180, y: 320 };

describe("findBossEntryLane", () => {
  it("uses the top-center lane while both endpoints are legal", () => {
    expect(
      findBossEntryLane(
        WORLD,
        createCenteredView(CENTER, PORTRAIT),
        CENTER,
        PLAYER_RADIUS,
      ),
    ).toEqual({ side: "top", from: { x: 180, y: -96 }, to: { x: 180, y: 24 } });
  });

  it.each([
    ["top wall", { x: 180, y: -388 }, "right"],
    ["top-left corner", { x: -528, y: -388 }, "right"],
    ["top-right corner", { x: 888, y: -388 }, "bottom"],
    ["bottom-right corner", { x: 888, y: 1028 }, "top"],
    ["bottom-left corner", { x: -528, y: 1028 }, "top"],
  ] as const)("uses a legal %s lane", (_location, player, side) => {
    const view = createCenteredView(player, PORTRAIT);
    const lane = findBossEntryLane(WORLD, view, player, PLAYER_RADIUS);
    expect(lane?.side).toBe(side);
    expect(doesCircleFitInsideBounds(lane!.from, 24, WORLD)).toBe(true);
    expect(doesCircleFitInsideBounds(lane!.to, 24, WORLD)).toBe(true);
    expect(doesCircleFitInsideBounds(lane!.to, 24, view)).toBe(true);
  });

  it("tries the left lane when the other sides are unavailable", () => {
    const world = createBounds(-300, -40, 600, 440);
    const view = createBounds(-100, 0, 360, 360);
    const lane = findBossEntryLane(
      world,
      view,
      { x: 80, y: 180 },
      PLAYER_RADIUS,
    );

    expect(lane).toEqual({
      side: "left",
      from: { x: -196, y: 180 },
      to: { x: -76, y: 180 },
    });
  });

  it("tries a safe lane along the preferred side when its center is too close", () => {
    const world = createBounds(-400, -400, 1100, 1000);
    const view = createBounds(0, 0, 300, 100);
    const lane = findBossEntryLane(
      world,
      view,
      { x: 150, y: 50 },
      PLAYER_RADIUS,
    );

    expect(lane).toEqual({
      side: "top",
      from: { x: 24, y: -96 },
      to: { x: 24, y: 24 },
    });
  });

  it("rejects all lanes when each exit would leave too little reaction time", () => {
    const world = createBounds(-400, -400, 800, 800);
    const view = createBounds(0, 0, 100, 100);

    expect(
      findBossEntryLane(world, view, { x: 50, y: 50 }, PLAYER_RADIUS),
    ).toBeNull();
  });

  it("returns no lane when the view fills the world and finds one after the view changes", () => {
    const world = createBounds(0, 0, 360, 640);
    expect(findBossEntryLane(world, world, CENTER, PLAYER_RADIUS)).toBeNull();
    const view = createCenteredView(CENTER, { width: 640, height: 360 });
    expect(findBossEntryLane(world, view, CENTER, PLAYER_RADIUS)).toEqual({
      side: "top",
      from: { x: 180, y: 44 },
      to: { x: 180, y: 164 },
    });
  });
});

describe("advanceBossEntry", () => {
  it("anchors the route and stays harmless until the body fully clears the entry edge", () => {
    const lane = {
      side: "right",
      from: { x: 456, y: 320 },
      to: { x: 336, y: 320 },
    } satisfies BossEntryLane;
    const startedAt = 90;
    const boss = createEnteringBoss(9, startedAt, lane);
    lane.to.y = 600;

    advanceBossEntry(boss, startedAt + BOSS_ENTRY_LEAD_SECONDS);
    expect(boss.position).toEqual({ x: 384, y: 320 });
    expect(boss.phase).toBe("entering");
    expect(canEnemyDealContactDamage(boss)).toBe(false);
    expect(isEnemyTargetable(boss)).toBe(false);

    advanceBossEntry(boss, startedAt + BOSS_ENTRY_DURATION_SECONDS);
    expect(boss.position).toEqual({ x: 336, y: 320 });
    expect(boss.phase).toBe("active");
    expect(boss.entryLane).toBeNull();
    expect(boss.entryStartedAtSeconds).toBeNull();
    expect(canEnemyDealContactDamage(boss)).toBe(true);
    expect(isEnemyTargetable(boss)).toBe(true);
    expect(isEnemyStateValid(boss)).toBe(true);
    advanceBossEntry(boss, startedAt + BOSS_ENTRY_DURATION_SECONDS + 1);
    expect(boss.position).toEqual({ x: 336, y: 320 });
  });

  it("rejects incomplete or non-finite entry metadata", () => {
    const lane = {
      side: "top",
      from: { x: 180, y: -96 },
      to: { x: 180, y: 24 },
    } as const;
    const boss = createEnteringBoss(9, 0, lane);
    boss.entryStartedAtSeconds = null;
    expect(isEnemyStateValid(boss)).toBe(false);
    expect(() => createEnteringBoss(9, NaN, lane)).toThrow(RangeError);
    expect(() =>
      createEnteringBoss(9, 0, { ...lane, to: { x: 180, y: NaN } }),
    ).toThrow(RangeError);
  });
});
