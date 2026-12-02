import { expect, it } from "vitest";
import { createInitialRuntimeState } from "../domain/state/RuntimeState.js";
import { ZeroMovementInput } from "../infrastructure/input/ZeroMovementInput.js";
import { FIXED_SIMULATION_STEP_SECONDS } from "../infrastructure/loop/FixedStepLoop.js";
import { SeededRandomSource } from "../infrastructure/random/SeededRandomSource.js";
import { GameRuntimeSession } from "./GameRuntimeSession.js";

it("clears the first wave deterministically with the shorter gun reach and seed 42", () => {
  const state = createInitialRuntimeState();
  const session = new GameRuntimeSession(
    state,
    new ZeroMovementInput(),
    null,
    new SeededRandomSource(42),
    new SeededRandomSource(84),
  );
  const shots: Array<{ tick: number; targetId: number; damage: number }> = [];
  const hits: Array<{ tick: number; enemyId: number; damage: number }> = [];
  session.start();

  for (let tick = 1; tick <= 720 && session.phase === "playing"; tick += 1) {
    const nextProjectileId = state.nextProjectileId;
    // Keep references through wave completion, which removes the final enemy.
    const previousHealth = state.enemies.map((enemy) => ({
      enemy,
      health: enemy.currentHealth,
    }));
    session.fixedUpdate(FIXED_SIMULATION_STEP_SECONDS);

    if (state.nextProjectileId !== nextProjectileId) {
      const shot = state.projectiles.find(({ id }) => id === nextProjectileId);
      if (!shot) throw new Error("Expected to observe launch before impact.");

      // Infer the chosen target from the actual launch ray, independent of the
      // targeting function and the projectile's internal direction fields.
      const origin = state.player.position;
      const shotX = shot.position.x - origin.x;
      const shotY = shot.position.y - origin.y;
      const targets = state.enemies.filter((enemy) => {
        if (enemy.phase !== "active") return false;
        const x = enemy.position.x - origin.x;
        const y = enemy.position.y - origin.y;
        return (
          shotX * x + shotY * y > 0 && Math.abs(shotX * y - shotY * x) < 1e-9
        );
      });
      if (targets.length !== 1 || !targets[0]) {
        throw new Error("Expected a single target aligned with each shot.");
      }
      shots.push({ tick, targetId: targets[0].id, damage: shot.damage });
    }

    for (const { enemy, health } of previousHealth) {
      if (health > enemy.currentHealth) {
        hits.push({
          tick,
          enemyId: enemy.id,
          damage: health - enemy.currentHealth,
        });
      }
    }
  }

  expect(shots).toEqual([
    { tick: 205, targetId: 1, damage: 1 },
    { tick: 301, targetId: 2, damage: 1 },
    { tick: 495, targetId: 3, damage: 1 },
    { tick: 600, targetId: 4, damage: 1 },
  ]);
  expect(hits).toEqual([
    { tick: 223, enemyId: 1, damage: 1 },
    { tick: 319, enemyId: 2, damage: 1 },
    { tick: 513, enemyId: 3, damage: 1 },
    { tick: 618, enemyId: 4, damage: 1 },
  ]);
  expect(state.killCount).toBe(4);
  expect(session.phase).toBe("choosing-upgrade");
});
