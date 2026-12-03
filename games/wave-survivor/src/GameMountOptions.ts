import type { GameEvent } from "./GameEvent.js";
import type { GameTheme } from "./GameTheme.js";
import type { GameStatusSnapshot } from "./GameStatusSnapshot.js";

/** Browser resources and settings supplied when the game is embedded. */
export interface GameMountOptions {
  readonly canvas: HTMLCanvasElement;
  readonly viewport: HTMLElement;
  /** Scope containing the canvas and any gameplay buttons that share its keyboard focus. */
  readonly keyboardScope?: HTMLElement;
  /** Gameplay controls positioned over the fitted canvas. */
  readonly controlOverlay?: HTMLElement | readonly HTMLElement[];
  readonly theme: GameTheme;
  readonly onStatusChange?: (snapshot: GameStatusSnapshot) => void;
  readonly onEvent?: (event: GameEvent) => void;
}
