import { describe, expect, it } from "vitest";
import { createChargerBossState } from "../domain/enemies/ChargerBoss.js";
import type { BossActionState } from "../domain/enemies/EnemyState.js";
import { createInitialRuntimeState } from "../domain/state/index.js";
import { ZeroMovementInput } from "../infrastructure/input/ZeroMovementInput.js";
import { SeededRandomSource } from "../infrastructure/random/SeededRandomSource.js";
import { GameControllerImpl } from "./GameControllerImpl.js";
import { GameRuntimeSession } from "./GameRuntimeSession.js";

const CHARGING_LEFT: BossActionState = {
  phase: "charge",
  direction: { x: -1, y: 0 },
  endsAtSeconds: 0.8,
};
const STANDING: BossActionState = { phase: "recovery", endsAtSeconds: 1 };
const LANDING_X = 244;
const COMBINED_RADIUS = 36;

function fixture(bossX: number, action: BossActionState, postHitUntil = 0) {
  const state = createInitialRuntimeState();
  state.waveSchedule = null;
  state.nextAttackAtSeconds = 100;
  state.player.invulnerableUntilSeconds = postHitUntil;
  const boss = createChargerBossState(1, { x: bossX, y: 320 });
  boss.phase = "active";
  boss.action = action;
  state.enemies = [boss];
  state.nextEnemyId = 2;
  const session = new GameRuntimeSession(
    state,
    new ZeroMovementInput(),
    null,
    new SeededRandomSource(1),
    new SeededRandomSource(2),
  );
  const controller = new GameControllerImpl(session);
  controller.start();
  expect(controller.requestDash()).toBe(true);
  return { boss, session, state };
}

describe("Dash contact timing", () => {
  it("ignores a charger crossing wholly inside Dash immunity", () => {
    const { boss, session, state } = fixture(250, CHARGING_LEFT);

    session.fixedUpdate(0.125);
    expect(state.activeDash).not.toBeNull();
    expect(Math.abs(state.player.position.x - boss.position.x)).toBeLessThan(
      COMBINED_RADIUS,
    );
    expect(state.player.currentHealth).toBe(3);

    // At this step's start, the boss also overlaps the future landing point.
    // It has cleared that point by the time the burst ends.
    expect(Math.abs(LANDING_X - boss.position.x)).toBeLessThan(COMBINED_RADIUS);
    session.fixedUpdate(0.125);
    expect(state.activeDash).toBeNull();
    expect(state.player.position.x).toBe(LANDING_X);
    expect(Math.abs(LANDING_X - boss.position.x)).toBeGreaterThan(
      COMBINED_RADIUS,
    );
    expect(state.player.currentHealth).toBe(3);
    expect(state.player.invulnerableUntilSeconds).toBe(0);
  });

  it.each([0.18, 0.25])(
    "takes stationary contact at landing on a %s-second step",
    (step) => {
      const { session, state } = fixture(LANDING_X, STANDING);

      session.fixedUpdate(step);
      expect(state.activeDash).toBeNull();
      expect(state.player.position.x).toBe(LANDING_X);
      expect(state.player.currentHealth).toBe(2);
      expect(state.player.invulnerableUntilSeconds).toBeGreaterThan(step);
    },
  );

  it("preserves independently earned post-hit immunity through landing", () => {
    const { session, state } = fixture(LANDING_X, STANDING, 0.4);

    session.fixedUpdate(0.25);
    expect(state.activeDash).toBeNull();
    expect(state.player.position.x).toBe(LANDING_X);
    expect(state.player.currentHealth).toBe(3);
    expect(state.player.invulnerableUntilSeconds).toBe(0.4);

    session.fixedUpdate(0.25);
    expect(state.player.currentHealth).toBe(2);
  });

  it.each([
    [0, 2],
    [0.55, 3],
  ])(
    "checks a sweep after landing against post-hit immunity until %s",
    (postHitUntil, expectedHealth) => {
      const { boss, session, state } = fixture(
        350,
        CHARGING_LEFT,
        postHitUntil,
      );

      // The boss crosses the landing point after 0.18s, and leaves contact
      // before 0.55s. Both the landing and fixed-step endpoint are clear.
      session.fixedUpdate(0.625);
      expect(state.activeDash).toBeNull();
      expect(state.player.position.x).toBe(LANDING_X);
      expect(boss.position.x).toBeLessThan(LANDING_X - COMBINED_RADIUS);
      expect(state.player.currentHealth).toBe(expectedHealth);
    },
  );
});
