import { describe, expect, it } from "vitest";
import {
  createBasicEnemyState,
  type EnemyPhase,
  type EnemyState,
} from "../enemies/index.js";
import { createChargerBossState } from "../enemies/ChargerBoss.js";
import { PROVISIONAL_EPIC_5_WAVES } from "./WaveDefinition.js";
import {
  getLastBlockingNormalEnemyId,
  isWaveComplete,
} from "./WaveCompletion.js";
import {
  createWaveScheduleProgress,
  type WaveScheduleProgress,
} from "./WaveSchedule.js";

function createSchedule(exhausted: boolean): WaveScheduleProgress {
  const schedule = createWaveScheduleProgress(1, PROVISIONAL_EPIC_5_WAVES[0]!);
  if (exhausted) {
    schedule.nextScheduledSpawnIndex = schedule.requests.length;
  }
  return schedule;
}

function createEnemy(id: number, phase: EnemyPhase): EnemyState {
  const enemy = createBasicEnemyState(id, { x: 100, y: 100 });
  enemy.phase = phase;
  if (phase === "dying") enemy.removeAtSimulationSeconds = 1;
  return enemy;
}

describe("isWaveComplete", () => {
  it("returns true for an exhausted schedule with no enemies", () => {
    expect(isWaveComplete(createSchedule(true), [])).toBe(true);
  });

  it("returns false while a scheduled request remains", () => {
    expect(isWaveComplete(createSchedule(false), [])).toBe(false);
  });

  it.each(["entering", "active"] as const)(
    "returns false while a valid %s enemy remains",
    (phase) => {
      expect(
        isWaveComplete(createSchedule(true), [createEnemy(1, phase)]),
      ).toBe(false);
    },
  );

  it("allows dying enemies to finish their visual cleanup", () => {
    expect(
      isWaveComplete(createSchedule(true), [createEnemy(1, "dying")]),
    ).toBe(true);
  });

  it("remains incomplete for mixed dying and active enemies", () => {
    expect(
      isWaveComplete(createSchedule(true), [
        createEnemy(1, "dying"),
        createEnemy(2, "active"),
      ]),
    ).toBe(false);
  });

  it("leaves invalid enemies for the existing cleanup path", () => {
    const invalid = createEnemy(1, "active");
    invalid.position.x = Number.NaN;

    expect(isWaveComplete(createSchedule(true), [invalid])).toBe(false);
  });

  it("is stable and side-effect free across repeated evaluation", () => {
    const schedule = createSchedule(true);
    const enemies = [createEnemy(1, "dying")];
    const scheduleBefore = structuredClone(schedule);
    const enemiesBefore = structuredClone(enemies);

    expect(isWaveComplete(schedule, enemies)).toBe(true);
    expect(isWaveComplete(schedule, enemies)).toBe(true);
    expect(schedule).toEqual(scheduleBefore);
    expect(enemies).toEqual(enemiesBefore);
  });
});

describe("getLastBlockingNormalEnemyId", () => {
  it.each(["entering", "active"] as const)(
    "identifies the sole living normal enemy after the last spawn while %s",
    (phase) => {
      expect(
        getLastBlockingNormalEnemyId(createSchedule(true), [
          createEnemy(1, "dying"),
          createEnemy(2, phase),
        ]),
      ).toBe(2);
    },
  );

  it("waits while another spawn or more than one enemy remains", () => {
    const enemy = createEnemy(1, "active");
    expect(
      getLastBlockingNormalEnemyId(createSchedule(false), [enemy]),
    ).toBeUndefined();
    expect(
      getLastBlockingNormalEnemyId(createSchedule(true), [
        enemy,
        createEnemy(2, "entering"),
      ]),
    ).toBeUndefined();
  });

  it("skips charger encounters, invalid bodies and dying enemies", () => {
    const schedule = createSchedule(true);
    const invalid = createEnemy(3, "active");
    invalid.position.x = Number.NaN;
    const boss = createChargerBossState(4, { x: 100, y: 120 });
    expect(getLastBlockingNormalEnemyId(schedule, [boss])).toBeUndefined();
    expect(
      getLastBlockingNormalEnemyId(schedule, [
        createEnemy(2, "active"),
        invalid,
      ]),
    ).toBeUndefined();
    expect(
      getLastBlockingNormalEnemyId(schedule, [createEnemy(1, "dying")]),
    ).toBeUndefined();
  });
});
