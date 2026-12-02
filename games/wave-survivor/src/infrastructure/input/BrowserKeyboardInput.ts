import type { MovementInputPort } from "../../domain/MovementInputPort.js";
import {
  createMovementIntent,
  ZERO_MOVEMENT_INTENT,
  type MovementIntent,
} from "../../domain/movement/MovementIntent.js";

const MOVEMENT_KEY_CODES = [
  "KeyW",
  "ArrowUp",
  "KeyS",
  "ArrowDown",
  "KeyA",
  "ArrowLeft",
  "KeyD",
  "ArrowRight",
] as const;

type MovementKeyCode = (typeof MOVEMENT_KEY_CODES)[number];

const MOVEMENT_KEY_CODE_SET: ReadonlySet<string> = new Set(MOVEMENT_KEY_CODES);

function isMovementKeyCode(code: string): code is MovementKeyCode {
  return MOVEMENT_KEY_CODE_SET.has(code);
}

function getBrowserWindow(): Window | null {
  return typeof window === "undefined" ? null : window;
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!target || !("nodeType" in target) || target.nodeType !== 1) return false;

  const element = target as HTMLElement;
  return (
    element.isContentEditable ||
    element.closest("input, textarea, select") !== null
  );
}

/** Surface-scoped browser keyboard adapter for WASD and arrow movement. */
export class BrowserKeyboardInput implements MovementInputPort {
  private destroyed = false;
  private readonly didModifyTabIndex: boolean;
  private readonly focusLeaveEvent: "blur" | "focusout";
  private readonly heldKeys = new Set<MovementKeyCode>();
  private readonly previousTabIndexAttribute: string | null;
  private surface: HTMLCanvasElement | null;
  private keyboardScope: HTMLElement | null;
  private windowTarget: Window | null;

  constructor(
    surface: HTMLCanvasElement,
    windowTarget: Window | null = getBrowserWindow(),
    keyboardScope: HTMLElement = surface,
  ) {
    this.surface = surface;
    this.keyboardScope = keyboardScope;
    this.focusLeaveEvent = keyboardScope === surface ? "blur" : "focusout";
    this.windowTarget = windowTarget;
    this.previousTabIndexAttribute = surface.getAttribute("tabindex");
    this.didModifyTabIndex = surface.tabIndex < 0;

    if (this.didModifyTabIndex) {
      surface.tabIndex = 0;
    }

    keyboardScope.addEventListener("keydown", this.handleKeyDown);
    keyboardScope.addEventListener("keyup", this.handleKeyUp);
    keyboardScope.addEventListener(this.focusLeaveEvent, this.handleFocusLeave);
    windowTarget?.addEventListener("blur", this.handleWindowBlur);
  }

  readMovementIntent(): MovementIntent {
    if (this.destroyed) return ZERO_MOVEMENT_INTENT;

    const horizontal =
      Number(this.isAnyHeld("KeyD", "ArrowRight")) -
      Number(this.isAnyHeld("KeyA", "ArrowLeft"));
    const vertical =
      Number(this.isAnyHeld("KeyS", "ArrowDown")) -
      Number(this.isAnyHeld("KeyW", "ArrowUp"));

    return createMovementIntent(horizontal, vertical);
  }

  reset(): void {
    this.heldKeys.clear();
  }

  destroy(): void {
    if (this.destroyed) return;

    this.destroyed = true;
    this.reset();
    this.keyboardScope?.removeEventListener("keydown", this.handleKeyDown);
    this.keyboardScope?.removeEventListener("keyup", this.handleKeyUp);
    this.keyboardScope?.removeEventListener(
      this.focusLeaveEvent,
      this.handleFocusLeave,
    );
    this.windowTarget?.removeEventListener("blur", this.handleWindowBlur);
    this.restoreTabIndex();
    this.surface = null;
    this.keyboardScope = null;
    this.windowTarget = null;
  }

  private readonly handleKeyDown = (event: KeyboardEvent): void => {
    if (
      this.destroyed ||
      !isMovementKeyCode(event.code) ||
      event.defaultPrevented ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      event.isComposing ||
      isEditableTarget(event.target)
    ) {
      return;
    }

    event.preventDefault();
    // A held key must not re-enter the cleared set after replay or interruption.
    if (event.repeat) return;
    this.heldKeys.add(event.code);
  };

  private readonly handleKeyUp = (event: KeyboardEvent): void => {
    if (this.destroyed || !isMovementKeyCode(event.code)) return;

    const wasHeld = this.heldKeys.delete(event.code);
    if (wasHeld && !isEditableTarget(event.target)) event.preventDefault();
  };

  private readonly handleFocusLeave = (event: FocusEvent): void => {
    const nextTarget = event.relatedTarget;
    if (
      this.focusLeaveEvent === "focusout" &&
      nextTarget &&
      "nodeType" in nextTarget &&
      this.keyboardScope?.contains(nextTarget as Node)
    ) {
      return;
    }
    this.reset();
  };

  private readonly handleWindowBlur = (): void => {
    this.reset();
  };

  private isAnyHeld(...codes: readonly MovementKeyCode[]): boolean {
    return codes.some((code) => this.heldKeys.has(code));
  }

  private restoreTabIndex(): void {
    if (!this.surface || !this.didModifyTabIndex) return;

    if (this.previousTabIndexAttribute === null) {
      this.surface.removeAttribute("tabindex");
    } else {
      this.surface.setAttribute("tabindex", this.previousTabIndexAttribute);
    }
  }
}
