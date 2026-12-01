import type { GameController } from "../GameController.js";
import type { GameTheme } from "../GameTheme.js";
import type { WeaponKind } from "../domain/combat/WeaponDefinition.js";
import type { RuntimePhase } from "../domain/state/index.js";
import { GameRuntimeSession } from "./GameRuntimeSession.js";

export type GameLifecycleState =
  | Exclude<RuntimePhase, "playing">
  | "running"
  | "destroyed";

/** Scheduling controls needed by the public lifecycle coordinator. */
export interface RuntimeLoopControl {
  start(): void;
  stop(): void;
  destroy(): void;
}

/** Public lifecycle adapter over the current session and its single loop. */
export class GameControllerImpl implements GameController {
  constructor(
    private session: GameRuntimeSession | null,
    private loop: RuntimeLoopControl | null = null,
  ) {}

  get lifecycleState(): GameLifecycleState {
    if (!this.session) return "destroyed";

    return this.session.phase === "playing" ? "running" : this.session.phase;
  }

  start(): void {
    if (this.session?.start() && this.session?.phase === "playing") {
      this.loop?.start();
    }
  }

  pause(): void {
    if (!this.session || this.session.phase !== "playing") return;

    this.loop?.stop();
    this.session.pause();
  }

  resume(): void {
    if (this.session?.resume() && this.session?.phase === "playing") {
      this.loop?.start();
    }
  }

  restart(): void {
    if (!this.session) return;

    this.loop?.stop();
    this.session.restart();
    if (this.session?.phase === "playing") this.loop?.start();
  }

  chooseUpgrade(id: string): boolean {
    if (!this.session?.chooseUpgrade(id)) return false;

    if (this.session?.phase === "playing") this.loop?.start();
    return true;
  }

  selectWeapon(kind: WeaponKind): boolean {
    return this.session?.selectWeapon(kind) ?? false;
  }

  requestDash(): boolean {
    return this.session?.requestDash() ?? false;
  }

  setTheme(theme: GameTheme): void {
    this.session?.setTheme(theme);
  }

  destroy(): void {
    if (!this.session) return;

    this.loop?.destroy();
    this.loop = null;
    this.session.destroy();
    this.session = null;
  }
}
