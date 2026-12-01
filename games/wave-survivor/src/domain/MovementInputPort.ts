import type { MovementIntent } from "./movement/MovementIntent.js";

/** Device-independent input and interruption state for one simulation step. */
export interface MovementInputPort {
  readMovementIntent(): MovementIntent;
  /** Changes on interruption and returns null while action input is blocked. */
  readActionInputGeneration?(): number | null;
  reset(): void;
  destroy(): void;
}
