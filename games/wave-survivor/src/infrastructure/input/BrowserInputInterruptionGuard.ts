import type { MovementInputPort } from "../../domain/MovementInputPort.js";
import {
  ZERO_MOVEMENT_INTENT,
  type MovementIntent,
} from "../../domain/movement/MovementIntent.js";

function getBrowserWindow(): Window | null {
  return typeof window === "undefined" ? null : window;
}

function getBrowserDocument(): Document | null {
  return typeof document === "undefined" ? null : document;
}

/**
 * Owns browser-wide interruption handling for a complete movement-input tree.
 * Surface-specific focus and pointer cancellation remain with their adapters.
 */
export class BrowserInputInterruptionGuard implements MovementInputPort {
  private destroyed = false;
  private actionInputGeneration = 0;

  constructor(
    private source: MovementInputPort | null,
    private windowTarget: Window | null = getBrowserWindow(),
    private documentTarget: Document | null = getBrowserDocument(),
    private keyboardScope: HTMLElement | null = null,
  ) {
    this.windowTarget?.addEventListener("blur", this.handleWindowBlur);
    this.documentTarget?.addEventListener(
      "visibilitychange",
      this.handleVisibilityChange,
    );
    this.keyboardScope?.addEventListener("focusout", this.handleScopeLeave);
  }

  readMovementIntent(): MovementIntent {
    return this.destroyed || !this.source
      ? ZERO_MOVEMENT_INTENT
      : this.source.readMovementIntent();
  }

  readActionInputGeneration(): number | null {
    return this.destroyed || this.documentTarget?.hidden
      ? null
      : this.actionInputGeneration;
  }

  reset(): void {
    if (!this.destroyed) {
      this.source?.reset();
    }
  }

  destroy(): void {
    if (this.destroyed) return;

    this.destroyed = true;
    this.windowTarget?.removeEventListener("blur", this.handleWindowBlur);
    this.documentTarget?.removeEventListener(
      "visibilitychange",
      this.handleVisibilityChange,
    );
    this.keyboardScope?.removeEventListener("focusout", this.handleScopeLeave);

    const source = this.source;
    this.source = null;
    this.windowTarget = null;
    this.documentTarget = null;
    this.keyboardScope = null;
    source?.reset();
    source?.destroy();
  }

  private readonly handleWindowBlur = (): void => {
    this.interrupt();
  };

  private readonly handleVisibilityChange = (): void => {
    if (this.documentTarget?.hidden) {
      this.interrupt();
    }
  };

  private readonly handleScopeLeave = (event: FocusEvent): void => {
    const nextTarget = event.relatedTarget;
    if (
      nextTarget &&
      "nodeType" in nextTarget &&
      this.keyboardScope?.contains(nextTarget as Node)
    ) {
      return;
    }

    // The keyboard scope has ended, while a captured pointer may still steer.
    this.actionInputGeneration += 1;
  };

  private interrupt(): void {
    this.actionInputGeneration += 1;
    this.reset();
  }
}
