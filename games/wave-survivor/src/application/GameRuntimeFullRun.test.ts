import { describe, expect, it, vi } from "vitest";
import type { GameEvent } from "../GameEvent.js";
import type { GameRenderSnapshot } from "../domain/GamePresentationPort.js";
import {
  createMovementIntent,
  ZERO_MOVEMENT_INTENT,
} from "../domain/movement/index.js";
import { SCORE_WEIGHTS } from "../domain/score/CalculateScore.js";
import {
  createInitialRuntimeState,
  type RuntimeState,
} from "../domain/state/index.js";
import {
  getEffectiveMaximumHealth,
  type UpgradeId,
} from "../domain/upgrades/index.js";
import { PROVISIONAL_RUN_DEFINITION } from "../domain/waves/index.js";
import { FIXED_SIMULATION_STEP_SECONDS as STEP } from "../infrastructure/loop/FixedStepLoop.js";
import { SeededRandomSource } from "../infrastructure/random/SeededRandomSource.js";
import { GameRuntimeSession } from "./GameRuntimeSession.js";

const MAX_STEPS = 9000; // Safety bound (150 simulated seconds), not a completion timer.
type Script = "circle" | "stationary" | "rectangle";
type BossStage = "entering" | "wind-up" | "charge" | "recovery";

/** Read-only inspection, following existing internal session tests; never exposed to hosts. */
function inspect(session: GameRuntimeSession): Readonly<RuntimeState> {
  return (session as unknown as { readonly state: RuntimeState }).state;
}

/** Real production configuration/combat only. No state writes or manufactured outcomes. */
function fixture(
  script: Script,
  upgrade: UpgradeId = "rapid-fire",
  spawnSeed = 1,
) {
  const events: GameEvent[] = [];
  const notifications: string[] = [];
  const samples: number[][] = [];
  const encounters: Array<{
    seconds: number;
    damage: number;
    peak: number;
    capacityWait: number;
  }> = [];
  // Give the moving fixtures dodge room around foes entering the centered view.
  const route = [
    { x: 40, y: 480 },
    { x: 40, y: 160 },
    { x: 320, y: 160 },
    { x: 320, y: 480 },
  ];
  let waypoint = 0;
  let encounterStarted = 0;
  let damage = 0;
  let peak = 0;
  let capacityWait = 0;
  let steps = 0;
  let bossStartedAtStep: number | null = null;
  let latest: GameRenderSnapshot | null = null;
  const input = {
    intent: ZERO_MOVEMENT_INTENT,
    readMovementIntent() {
      return this.intent;
    },
    reset() {
      this.intent = ZERO_MOVEMENT_INTENT;
    },
    destroy: vi.fn(),
  };
  const presentation = {
    render: vi.fn((snapshot: GameRenderSnapshot) => {
      latest = snapshot;
    }),
    setTheme: vi.fn(),
    destroy: vi.fn(),
  };
  const session = new GameRuntimeSession(
    createInitialRuntimeState(),
    input,
    presentation,
    new SeededRandomSource(spawnSeed),
    new SeededRandomSource(2),
    null,
    (status) => notifications.push(status.phase),
    (event) => {
      events.push(event);
      notifications.push(event.type);
      if (event.type === "wave-started") {
        encounterStarted = inspect(session).simulationTimeSeconds;
        damage = 0;
        peak = 0;
        capacityWait = 0;
      }
      if (event.type === "wave-started" && event.encounterKind === "boss")
        bossStartedAtStep = steps;
    },
  );

  function begin(replay = false) {
    steps = 0;
    bossStartedAtStep = null;
    events.length = 0;
    notifications.length = 0;
    samples.length = 0;
    encounters.length = 0;
    waypoint = 0;
    if (replay) session.restart();
    else session.start();
  }

  function diagnostic() {
    const state = inspect(session);
    return JSON.stringify({
      script,
      seeds: [spawnSeed, 2],
      upgrade,
      steps,
      maxSteps: MAX_STEPS,
      phase: session.phase,
      time: state.simulationTimeSeconds,
      health: state.player.currentHealth,
      kills: state.killCount,
      wave: state.waveSchedule?.currentWaveNumber ?? "boss",
      queued:
        state.waveSchedule &&
        state.waveSchedule.requests.length -
          state.waveSchedule.nextScheduledSpawnIndex,
      enemies: state.enemies.map((enemy) => ({
        id: enemy.id,
        phase: enemy.phase,
        health: enemy.currentHealth,
        action: enemy.kind === "charger" ? enemy.action : null,
      })),
      lastEvent: events.at(-1),
    });
  }

  function tick() {
    if (steps >= MAX_STEPS)
      throw new Error(`Full-run step bound exceeded: ${diagnostic()}`);
    if (session.phase === "choosing-upgrade") {
      const offer = events.at(-1);
      expect(offer?.type, diagnostic()).toBe("upgrade-choice-requested");
      if (offer?.type !== "upgrade-choice-requested")
        throw new Error(diagnostic());
      expect(
        offer.options.some(({ id }) => id === upgrade),
        diagnostic(),
      ).toBe(true);
      const time = inspect(session).simulationTimeSeconds;
      session.fixedUpdate(STEP); // Selection consumes no gameplay time.
      expect(inspect(session).simulationTimeSeconds).toBe(time);
      expect(session.chooseUpgrade(upgrade), diagnostic()).toBe(true);
    }
    expect(session.phase, diagnostic()).toBe("playing");
    // Circle through the last normal wave to make room during reloads. At boss
    // entry use the original 1 radian/s turn. The script ignores enemy positions.
    const state = inspect(session);
    const finalNormalWave =
      state.waveSchedule?.currentWaveNumber ===
      PROVISIONAL_RUN_DEFINITION.normalWaves.length;
    const circleAngle =
      bossStartedAtStep === null
        ? (state.simulationTimeSeconds - encounterStarted) * 0.6
        : (steps - bossStartedAtStep) * STEP;
    input.intent =
      script === "circle" && (finalNormalWave || bossStartedAtStep !== null)
        ? createMovementIntent(Math.cos(circleAngle), Math.sin(circleAngle))
        : ZERO_MOVEMENT_INTENT;
    if (script === "rectangle") {
      const target = route[waypoint]!;
      const x = target.x - state.player.position.x;
      const y = target.y - state.player.position.y;
      if (Math.hypot(x, y) < 4) waypoint = (waypoint + 1) % route.length;
      input.intent = createMovementIntent(x, y);
    }
    const live = state.enemies.filter(
      (enemy) => enemy.phase !== "dying",
    ).length;
    peak = Math.max(peak, live);
    if (state.waveSchedule && live >= state.waveSchedule.maxActiveEnemies)
      capacityWait += STEP;
    const healthBefore = state.player.currentHealth;
    session.fixedUpdate(STEP);
    steps += 1;
    damage += Math.max(0, healthBefore - state.player.currentHealth);
    if (session.phase === "choosing-upgrade" || session.result) {
      encounters.push({
        seconds: state.simulationTimeSeconds - encounterStarted,
        damage,
        peak,
        capacityWait,
      });
    }
    if (steps % 60 === 0 || session.result) {
      session.render();
      if (latest)
        samples.push([
          latest.simulationTimeSeconds,
          latest.playerX,
          latest.playerY,
          latest.playerCurrentHealth,
          latest.killCount,
          latest.enemies.length,
          latest.projectiles.length,
        ]);
    }
  }

  function finish() {
    while (session.result === null) tick();
    return {
      events: [...events],
      notifications: [...notifications],
      samples: samples.map((sample) => [...sample]),
      result: session.result,
      steps,
      encounters: encounters.map((encounter) => ({ ...encounter })),
    };
  }

  function reach(stage: BossStage) {
    while (true) {
      const boss = inspect(session).enemies.find(
        (enemy) => enemy.kind === "charger",
      );
      if (
        boss &&
        (stage === "entering"
          ? boss.phase === "entering"
          : boss.action?.phase === stage)
      )
        return;
      if (session.result)
        throw new Error(`Did not reach ${stage}: ${diagnostic()}`);
      tick();
    }
  }

  return {
    session,
    input,
    presentation,
    events,
    notifications,
    begin,
    tick,
    finish,
    reach,
    diagnostic,
    render: () => {
      session.render();
      return latest;
    },
  };
}

function assertCompletion(
  harness: ReturnType<typeof fixture>,
  outcome: "won" | "lost",
) {
  const { session, events, notifications, diagnostic } = harness;
  const state = inspect(session);
  const normalCount = PROVISIONAL_RUN_DEFINITION.normalWaves.length;
  const waveReached = outcome === "won" ? normalCount + 1 : 4;
  const normalWavesCleared = waveReached - 1;
  const expectedEvents: string[] = [];
  for (let wave = 1; wave <= normalWavesCleared; wave += 1)
    expectedEvents.push(`start:${wave}`, `clear:${wave}`, `choice:${wave}`);
  expectedEvents.push(`start:${waveReached}`, `finish:${outcome}`);
  expect(
    events.map((event) => {
      switch (event.type) {
        case "wave-started":
          return `start:${event.waveNumber}`;
        case "wave-cleared":
          return `clear:${event.waveNumber}`;
        case "upgrade-choice-requested":
          return `choice:${event.clearedWaveNumber}`;
        case "run-finished":
          return `finish:${event.result.outcome}`;
      }
    }),
    diagnostic(),
  ).toEqual(expectedEvents);
  expect(notifications.slice(-2)).toEqual(["run-finished", outcome]);
  const normalEnemies = PROVISIONAL_RUN_DEFINITION.normalWaves.reduce(
    (total, wave) =>
      total + wave.groups.reduce((count, group) => count + group.count, 0),
    0,
  );
  const expectedKills = outcome === "won" ? normalEnemies + 1 : 27;
  expect(state.killCount).toBe(expectedKills);
  const boss = state.enemies.find((enemy) => enemy.kind === "charger");
  expect(boss?.phase).toBe(outcome === "won" ? "dying" : undefined);
  expect(state.player.currentHealth).toBeLessThanOrEqual(
    getEffectiveMaximumHealth(state.player.maximumHealth, state.upgrades),
  );
  if (outcome === "lost") expect(state.player.currentHealth).toBe(0);
  else expect(state.player.currentHealth).toBeGreaterThan(0);
  const healthBonus =
    outcome === "won"
      ? Math.floor(
          (SCORE_WEIGHTS.fullHealthOnVictory * state.player.currentHealth) /
            getEffectiveMaximumHealth(
              state.player.maximumHealth,
              state.upgrades,
            ),
        )
      : 0;
  expect(session.result).toEqual({
    outcome,
    waveReached,
    elapsedSeconds: state.simulationTimeSeconds,
    score:
      expectedKills * SCORE_WEIGHTS.perEnemyDefeated +
      normalWavesCleared * SCORE_WEIGHTS.perNormalWaveCleared +
      (outcome === "won" ? SCORE_WEIGHTS.victory : 0) +
      healthBonus,
  });
  const event = events.at(-1);
  expect(event?.type).toBe("run-finished");
  if (event?.type === "run-finished") expect(event.result).toBe(session.result);
  expect(Object.isFrozen(event)).toBe(true);
  expect(Object.isFrozen(session.result)).toBe(true);
  expect(Reflect.set(session.result!, "score", -1)).toBe(false);
  const frozenState = structuredClone(state);
  const oldEvents = [...events];
  session.start();
  session.resume();
  expect(session.chooseUpgrade("rapid-fire")).toBe(false);
  for (let step = 0; step < 120; step += 1) session.fixedUpdate(STEP);
  session.render();
  expect(inspect(session)).toEqual(frozenState);
  expect(events).toEqual(oldEvents);
}

describe("production full runs without state injection", () => {
  it("measures three build paths with moving and stationary controls across three seeds", () => {
    const reports: Array<{
      seed: number;
      upgrade: UpgradeId;
      script: Script;
      outcome: string;
      seconds: number;
      health: number;
      encounters: string;
    }> = [];
    for (const upgrade of [
      "rapid-fire",
      "swift-movement",
      "vitality",
    ] as const) {
      let movingWins = 0;
      for (const seed of [1, 42, 2026]) {
        for (const script of ["rectangle", "stationary"] as const) {
          const harness = fixture(script, upgrade, seed);
          try {
            harness.begin();
            const run = harness.finish();
            const state = inspect(harness.session);
            expect(run.result.elapsedSeconds).toBeCloseTo(run.steps * STEP, 8);
            expect(
              run.events.filter((event) => event.type === "run-finished"),
            ).toHaveLength(1);
            for (const [index, encounter] of run.encounters.entries()) {
              expect(encounter.peak).toBeLessThanOrEqual(
                PROVISIONAL_RUN_DEFINITION.normalWaves[index]
                  ?.maxActiveEnemies ?? 1,
              );
              expect(encounter.seconds).toBeGreaterThan(0);
            }
            if (script === "stationary") {
              expect(run.result.outcome, harness.diagnostic()).toBe("lost");
              expect(state.player.currentHealth).toBe(0);
              expect(
                run.encounters.reduce(
                  (total, encounter) => total + encounter.damage,
                  0,
                ),
              ).toBeGreaterThanOrEqual(state.player.maximumHealth);
            } else if (run.result.outcome === "won") {
              movingWins += 1;
              assertCompletion(harness, "won");
            }
            reports.push({
              seed,
              upgrade,
              script,
              outcome: run.result.outcome,
              seconds: Number(run.result.elapsedSeconds.toFixed(2)),
              health: state.player.currentHealth,
              // Each tuple: simulated duration, damage HP, peak entering/active, capacity-wait seconds.
              encounters: run.encounters
                .map((encounter) =>
                  [
                    encounter.seconds.toFixed(2),
                    encounter.damage,
                    encounter.peak,
                    encounter.capacityWait.toFixed(2),
                  ].join("/"),
                )
                .join(" | "),
            });
          } finally {
            harness.session.destroy();
          }
        }
      }
      expect(
        movingWins,
        `${upgrade} needs at least one real win in this seed sample`,
      ).toBeGreaterThan(0);
    }
    // Test-only balance diagnostics, never a production analytics path.
    console.table(reports);
  });

  it.each([
    ["circle", "won"],
    ["stationary", "lost"],
  ] as const)(
    "%s earns %s and replays identically to a fresh run",
    (script, outcome) => {
      const fresh = fixture(script);
      const replay = fixture(script);
      try {
        fresh.begin();
        const expected = fresh.finish();
        expect(
          expected.encounters.some((encounter) => encounter.damage > 0),
        ).toBe(true);
        expect(expected.result.elapsedSeconds).toBeCloseTo(
          expected.steps * STEP,
          8,
        );
        assertCompletion(fresh, outcome);
        replay.begin();
        replay.finish();
        assertCompletion(replay, outcome);
        const retained = replay.session.result;
        const copy = { ...retained };
        replay.begin(true);
        expect(replay.session.result).toBeNull();
        expect(replay.finish()).toEqual(expected);
        assertCompletion(replay, outcome);
        expect(retained).toEqual(copy);
      } finally {
        fresh.session.destroy();
        replay.session.destroy();
      }
    },
  );

  describe.each(["entering", "wind-up", "charge", "recovery"] as const)(
    "naturally reached boss %s interruption companions",
    (stage) => {
      it.each(["resume", "restart", "destroy"] as const)(
        "pause then %s",
        (action) => {
          const harness = fixture("circle");
          try {
            harness.begin();
            harness.reach(stage);
            expect(harness.session.pause()).toBe(true);
            const paused = structuredClone(inspect(harness.session));
            const warning = harness.render()?.enemies;
            for (let step = 0; step < 120; step += 1)
              harness.session.fixedUpdate(STEP);
            expect(inspect(harness.session)).toEqual(paused);
            expect(harness.render()?.enemies).toEqual(warning);
            expect(harness.input.intent).toBe(ZERO_MOVEMENT_INTENT);
            if (action === "resume") {
              harness.session.resume();
              const run = harness.finish();
              expect(run.result.elapsedSeconds).toBeCloseTo(
                run.steps * STEP,
                8,
              );
              assertCompletion(harness, "won");
            } else if (action === "restart") {
              const abandonedEvents = [...harness.events];
              harness.begin(true);
              expect(
                abandonedEvents.some((event) => event.type === "run-finished"),
              ).toBe(false);
              expect(harness.render()).toMatchObject({
                simulationTimeSeconds: 0,
                enemies: [],
                projectiles: [],
                killCount: 0,
              });
              harness.finish();
              assertCompletion(harness, "won");
            } else {
              const calls = harness.presentation.render.mock.calls.length;
              const events = [...harness.events];
              harness.session.destroy();
              harness.session.restart();
              harness.session.resume();
              harness.session.fixedUpdate(STEP);
              harness.session.render();
              expect(inspect(harness.session).enemies).toEqual([]);
              expect(inspect(harness.session).projectiles).toEqual([]);
              expect(harness.presentation.render).toHaveBeenCalledTimes(calls);
              expect(harness.events).toEqual(events);
              expect(harness.session.result).toBeNull();
              expect(harness.input.destroy).toHaveBeenCalledOnce();
              expect(harness.presentation.destroy).toHaveBeenCalledOnce();
            }
          } finally {
            harness.session.destroy();
          }
        },
      );
    },
  );
});
