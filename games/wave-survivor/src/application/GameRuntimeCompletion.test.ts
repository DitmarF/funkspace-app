import { describe, expect, it, vi } from "vitest";
import { GUN_DEFINITION } from "../domain/combat/index.js";
import type { GameStatusSnapshot } from "../GameStatusSnapshot.js";
import type { GameEvent } from "../GameEvent.js";
import type { GamePresentationPort } from "../domain/GamePresentationPort.js";
import {
  calculateLogicalViewSize,
  createCenteredView,
} from "../domain/arena/WorldView.js";
import {
  createEnteringBoss,
  findBossEntryLane,
} from "../domain/enemies/BossEntry.js";
import { createChargerBossState } from "../domain/enemies/ChargerBoss.js";
import { createBasicEnemyState } from "../domain/enemies/EnemyState.js";
import { createInitialRuntimeState } from "../domain/state/RuntimeState.js";
import { createProjectileState } from "../domain/projectiles/index.js";
import { createRunUpgradeState } from "../domain/upgrades/index.js";
import {
  createWaveScheduleProgress,
  PROVISIONAL_RUN_DEFINITION,
} from "../domain/waves/index.js";
import { SeededRandomSource } from "../infrastructure/random/SeededRandomSource.js";
import { GameRuntimeSession } from "./GameRuntimeSession.js";

function fixture(
  onStatus?: (status: GameStatusSnapshot) => void,
  onEvent?: (event: GameEvent) => void,
) {
  const state = createInitialRuntimeState();
  state.waveSchedule = null;
  state.killCount = 28;
  state.simulationTimeSeconds = 40;
  state.nextAttackAtSeconds = 100;
  state.upgrades = createRunUpgradeState({ vitality: 4 });
  state.player.currentHealth = 5;
  state.player.position = { x: 180, y: 320 };
  const boss = createChargerBossState(29, { x: 180, y: 320 });
  boss.phase = "active";
  boss.action = { phase: "recovery", endsAtSeconds: 41 };
  state.enemies = [boss];
  state.nextEnemyId = 30;
  const input = {
    readMovementIntent: vi.fn(() => ({ x: 0, y: 0 })),
    reset: vi.fn(),
    destroy: vi.fn(),
  };
  const presentation: GamePresentationPort = {
    render: vi.fn(),
    setTheme: vi.fn(),
    destroy: vi.fn(),
  };
  const events: GameEvent[] = [];
  const session = new GameRuntimeSession(
    state,
    input,
    presentation,
    new SeededRandomSource(1),
    new SeededRandomSource(2),
    null,
    onStatus ?? null,
    (event) => {
      events.push(event);
      onEvent?.(event);
    },
  );
  session.start();
  events.length = 0;
  return { state, boss, input, presentation, session, events };
}

function lethalProjectile(state: ReturnType<typeof createInitialRuntimeState>) {
  state.projectiles = [
    createProjectileState(
      1,
      { x: 180, y: 320 },
      { x: 180, y: 200 },
      GUN_DEFINITION,
    ),
  ];
}

describe("committed run completion", () => {
  it.each(["won", "lost"] as const)(
    "publishes one immutable %s payload before terminal status",
    (outcome) => {
      const order: string[] = [];
      const { state, boss, session, events } = fixture(
        (status) => {
          order.push(status.phase);
        },
        (event) => {
          order.push(event.type);
          if (event.type !== "run-finished") return;
          expect(session.result).toBe(event.result);
          expect(state.phase).toBe(outcome);
          expect(Object.isFrozen(event)).toBe(true);
          expect(Object.isFrozen(event.result)).toBe(true);
          expect(Reflect.set(event.result, "score", -1)).toBe(false);
          expect(Reflect.set(event, "type", "wave-cleared")).toBe(false);
          session.fixedUpdate(20);
          session.render();
        },
      );
      order.length = 0;
      if (outcome === "won") {
        boss.currentHealth = 1;
        lethalProjectile(state);
      } else state.player.currentHealth = 1;
      session.fixedUpdate(1 / 60);
      session.fixedUpdate(20);
      expect(order).toEqual(["run-finished", outcome]);
      expect(events).toHaveLength(1);
      session.destroy();
    },
  );

  it.each(["restart", "destroy"] as const)(
    "completion event %s suppresses obsolete terminal status",
    (action) => {
      const statuses: string[] = [];
      const { state, boss, session, events } = fixture(
        (status) => {
          statuses.push(status.phase);
        },
        (event) => {
          if (event.type === "run-finished") session[action]();
        },
      );
      statuses.length = 0;
      boss.currentHealth = 1;
      lethalProjectile(state);
      session.fixedUpdate(1 / 60);
      expect(statuses).toEqual(action === "restart" ? ["playing"] : []);
      expect(events.map((event) => event.type)).toEqual(
        action === "restart"
          ? ["run-finished", "wave-started"]
          : ["run-finished"],
      );
      expect(session.result).toBe(action === "restart" ? null : state.result);
      session.destroy();
    },
  );

  it("resets publication for a new run and never publishes abandoned runs", () => {
    const { state, boss, session, events } = fixture();
    boss.currentHealth = 0;
    session.fixedUpdate(1 / 60);
    const first = session.result;
    expect(
      events.filter((event) => event.type === "run-finished"),
    ).toHaveLength(1);
    session.restart();
    session.restart(); // Abandoned, unfinished run.
    expect(session.result).toBeNull();
    // Large injected deterministic steps force contact loss in the fresh run.
    for (let i = 0; i < 10 && session.result === null; i += 1)
      session.fixedUpdate(10);
    expect(session.result?.outcome).toBe("lost");
    expect(session.result).not.toBe(first);
    expect(state.result).toBe(first);
    expect(
      events.filter((event) => event.type === "run-finished"),
    ).toHaveLength(2);
    session.restart();
    session.destroy();
    session.fixedUpdate(10);
    expect(
      events.filter((event) => event.type === "run-finished"),
    ).toHaveLength(2);
  });

  it("finalizes boss victory once with authoritative kills, four normal clears, upgraded health and time", () => {
    const { state, boss, session, input, events, presentation } = fixture();
    boss.currentHealth = 1;
    lethalProjectile(state);
    session.fixedUpdate(1 / 60);
    const result = session.result;
    expect(result).toEqual({
      outcome: "won",
      score: 1261,
      waveReached: 5,
      elapsedSeconds: 40 + 1 / 60,
    });
    expect(state.result).toBe(result);
    expect(Object.isFrozen(result)).toBe(true);
    expect(state.killCount).toBe(29);
    expect(state.player.currentHealth).toBe(5);
    expect(input.reset).toHaveBeenCalled();
    expect(state.movementIntent).toEqual({ x: 0, y: 0 });
    expect(events).toEqual([{ type: "run-finished", result }]);
    const completed = structuredClone(state);
    for (let i = 0; i < 10; i += 1) session.fixedUpdate(10);
    expect(session.start()).toBe(false);
    expect(session.pause()).toBe(false);
    expect(session.resume()).toBe(false);
    expect(session.chooseUpgrade("vitality")).toBe(false);
    session.render();
    session.render();
    expect(state).toEqual(completed);
    expect(session.result).toBe(result);
    expect(vi.mocked(presentation.render).mock.calls.at(-1)![0].phase).toBe(
      "won",
    );
    session.restart();
    expect(session.result).toBeNull();
    expect(session.phase).toBe("playing");
    session.render();
    expect(vi.mocked(presentation.render).mock.calls.at(-1)![0]).toMatchObject({
      simulationTimeSeconds: 0,
      killCount: 0,
      playerCurrentHealth: 3,
    });
    expect(result).toEqual({
      outcome: "won",
      score: 1261,
      waveReached: 5,
      elapsedSeconds: 40 + 1 / 60,
    });
    session.destroy();
  });

  it("finalizes partial normal-wave loss without victory or health bonuses", () => {
    const { state, boss, session } = fixture();
    state.waveSchedule = createWaveScheduleProgress(
      3,
      PROVISIONAL_RUN_DEFINITION.normalWaves[2]!,
    );
    state.killCount = 12;
    state.player.currentHealth = 1;
    session.fixedUpdate(1 / 60);
    expect(boss.currentHealth).toBe(24);
    expect(session.result).toEqual({
      outcome: "lost",
      score: 320,
      waveReached: 3,
      elapsedSeconds: 40 + 1 / 60,
    });
    const completed = structuredClone(state);
    session.fixedUpdate(100);
    session.start();
    session.resume();
    session.chooseUpgrade("vitality");
    expect(state).toEqual(completed);
    session.destroy();
  });

  it("a projectile-lethal boss cannot deliver the otherwise lethal same-update contact", () => {
    const { state, boss, session } = fixture();
    state.player.currentHealth = 1;
    boss.currentHealth = 1;
    lethalProjectile(state);
    session.fixedUpdate(1 / 60);
    expect(session.result?.outcome).toBe("won");
    expect(state.player.currentHealth).toBe(1);
    expect(session.result?.score).toBe(1204); // floor(100 / 7).
    session.destroy();
  });

  it("loss takes precedence if another surviving enemy deals lethal contact after boss defeat", () => {
    const { state, boss, session } = fixture();
    boss.currentHealth = 1;
    state.player.currentHealth = 1;
    const other = createBasicEnemyState(30, state.player.position);
    other.phase = "active";
    state.enemies.push(other);
    lethalProjectile(state);
    session.fixedUpdate(1 / 60);
    expect(state.killCount).toBe(29);
    expect(session.result).toMatchObject({
      outcome: "lost",
      score: 690,
      waveReached: 5,
    });
    session.destroy();
  });

  it.each(["won", "lost"] as const)(
    "settles an offscreen final hit outside the old cleanup rectangle as %s",
    (outcome) => {
      const { state, boss, events, session } = fixture();
      // Well beyond the old right-side cleanup boundary and the current view.
      boss.position = { x: 620, y: 320 };
      boss.currentHealth = 1;
      state.projectiles = [
        createProjectileState(
          1,
          { x: 590, y: 320 },
          { x: 620, y: 320 },
          GUN_DEFINITION,
        ),
      ];
      if (outcome === "lost") {
        state.player.currentHealth = 1;
        const other = createBasicEnemyState(30, state.player.position);
        other.phase = "active";
        state.enemies.push(other);
      }

      session.fixedUpdate(1 / 60);
      expect(boss.phase).toBe("dying");
      expect(state.killCount).toBe(29);
      expect(session.result).toEqual({
        outcome,
        waveReached: 5,
        elapsedSeconds: 40 + 1 / 60,
        score: outcome === "won" ? 1261 : 690,
      });
      session.fixedUpdate(1);
      expect(events).toEqual([
        { type: "run-finished", result: session.result },
      ]);
      session.restart();
      expect(session.result).toBeNull();
      expect(events.at(-1)).toEqual({ type: "wave-started", waveNumber: 1 });
      session.destroy();
    },
  );

  it("a player already defeated at update start loses without advancing or processing a dead boss", () => {
    const { state, boss, session } = fixture();
    state.player.currentHealth = 0;
    boss.currentHealth = 0;
    session.fixedUpdate(1);
    expect(session.result).toEqual({
      outcome: "lost",
      score: 680,
      waveReached: 5,
      elapsedSeconds: 40,
    });
    expect(state.killCount).toBe(28);
    session.destroy();
  });

  it.each([
    "missing",
    "invalid",
    "escaped",
    "escaped-alive",
    "already-dying",
    "entering",
    "normal-encounter",
  ] as const)("does not infer victory from %s boss state", (kind) => {
    const { state, boss, session } = fixture();
    state.player.position = { x: 12, y: 12 };
    if (kind === "missing") state.enemies = [];
    if (kind === "invalid") {
      boss.position.x = NaN;
      boss.currentHealth = 0;
    }
    if (kind === "escaped" || kind === "escaped-alive") {
      boss.position.x = 1000;
      if (kind === "escaped") boss.currentHealth = 0;
    }
    if (kind === "already-dying") {
      boss.phase = "dying";
      boss.currentHealth = 0;
      boss.removeAtSimulationSeconds = 40;
    }
    if (kind === "entering") {
      const { world, player } = state;
      const view = createCenteredView(
        player.position,
        calculateLogicalViewSize(world.view, world.view.minAspect),
      );
      const lane = findBossEntryLane(
        world.bounds,
        view,
        player.position,
        player.collisionRadius,
      )!;
      state.enemies = [createEnteringBoss(boss.id, 40, lane)];
    }
    if (kind === "normal-encounter") {
      state.waveSchedule = createWaveScheduleProgress(
        1,
        PROVISIONAL_RUN_DEFINITION.normalWaves[0],
      );
      boss.currentHealth = 0;
    }
    session.fixedUpdate(1 / 60);
    expect(session.phase).not.toBe("won");
    expect(session.result).toBeNull();
    if (kind === "escaped" || kind === "escaped-alive") {
      expect(state.enemies).toEqual([]);
      expect(state.killCount).toBe(28);
    }
    session.destroy();
  });

  it("includes actual final-upgrade entry and wind-up but excludes choice/pause/terminal time", () => {
    const { state, session } = fixture();
    state.phase = "choosing-upgrade";
    state.waveSchedule = createWaveScheduleProgress(
      4,
      PROVISIONAL_RUN_DEFINITION.normalWaves[3]!,
    );
    state.upgrades = createRunUpgradeState({ "rapid-fire": 3 });
    state.player.currentHealth = 3;
    state.player.position = { x: 12, y: 628 };
    state.pendingUpgradeOptionIds = ["vitality"];
    session.fixedUpdate(100);
    expect(session.chooseUpgrade("vitality")).toBe(true);
    state.nextAttackAtSeconds = 100;
    for (let i = 0; i < 300; i += 1) session.fixedUpdate(1 / 60);
    expect(state.simulationTimeSeconds).toBeCloseTo(45);
    session.pause();
    session.fixedUpdate(100);
    session.resume();
    const enteredBoss = state.enemies[0]!;
    expect(enteredBoss.kind).toBe("charger");
    enteredBoss.currentHealth = 0;
    session.fixedUpdate(1 / 60);
    expect(session.result).toMatchObject({ outcome: "won", waveReached: 5 });
    expect(session.result?.elapsedSeconds).toBeCloseTo(45 + 1 / 60);
    session.fixedUpdate(100);
    expect(state.simulationTimeSeconds).toBeCloseTo(45 + 1 / 60);
    session.destroy();
  });

  it.each(["won", "lost"] as const)(
    "commits %s before status callbacks that restart or destroy",
    (outcome) => {
      for (const action of ["restart", "destroy"] as const) {
        let callbackCount = 0;
        let observed = null as GameRuntimeSession["result"];
        const { state, boss, session, events } = fixture((status) => {
          if (status.phase !== outcome) return;
          callbackCount += 1;
          observed = session.result;
          expect(observed?.outcome).toBe(outcome);
          expect(state.result).toBe(observed);
          expect(state.phase).toBe(outcome);
          expect(state.movementIntent).toEqual({ x: 0, y: 0 });
          expect(Object.isFrozen(observed)).toBe(true);
          session[action]();
        });
        if (outcome === "won") {
          boss.currentHealth = 1;
          lethalProjectile(state);
        } else state.player.currentHealth = 1;
        session.fixedUpdate(1 / 60);
        expect(callbackCount).toBe(1);
        expect(observed).not.toBeNull();
        if (action === "restart") {
          expect(session.result).toBeNull();
          expect(events).toEqual([
            { type: "run-finished", result: observed },
            { type: "wave-started", waveNumber: 1 },
          ]);
        } else {
          expect(events).toEqual([{ type: "run-finished", result: observed }]);
          expect(session.start()).toBe(false);
          expect(session.resume()).toBe(false);
          session.restart();
          expect(session.result).toBe(observed);
        }
        session.destroy();
      }
    },
  );
});
