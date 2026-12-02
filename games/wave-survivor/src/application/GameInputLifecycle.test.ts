import { describe, expect, it, vi } from "vitest";
import type {
  GamePresentationPort,
  GameRenderSnapshot,
} from "../domain/GamePresentationPort.js";
import { ZERO_MOVEMENT_INTENT } from "../domain/movement/MovementIntent.js";
import { createInitialRuntimeState } from "../domain/state/RuntimeState.js";
import { BrowserInputInterruptionGuard } from "../infrastructure/input/BrowserInputInterruptionGuard.js";
import { BrowserKeyboardInput } from "../infrastructure/input/BrowserKeyboardInput.js";
import { BrowserVirtualJoystickInput } from "../infrastructure/input/BrowserVirtualJoystickInput.js";
import { CompositeMovementInput } from "../infrastructure/input/CompositeMovementInput.js";
import { VIRTUAL_JOYSTICK_GEOMETRY } from "../infrastructure/input/VirtualJoystickConfig.js";
import { FIXED_SIMULATION_STEP_SECONDS } from "../infrastructure/loop/FixedStepLoop.js";
import { SeededRandomSource } from "../infrastructure/random/SeededRandomSource.js";
import {
  GameControllerImpl,
  type RuntimeLoopControl,
} from "./GameControllerImpl.js";
import { GameRuntimeSession } from "./GameRuntimeSession.js";

type FakeListener = (event: unknown) => void;

class FakeEventTarget {
  private readonly listeners = new Map<string, Set<FakeListener>>();

  addEventListener(type: string, listener: FakeListener): void {
    const listenersForType = this.listeners.get(type) ?? new Set();
    listenersForType.add(listener);
    this.listeners.set(type, listenersForType);
  }

  removeEventListener(type: string, listener: FakeListener): void {
    this.listeners.get(type)?.delete(listener);
  }

  emit(type: string, event: unknown = {}): void {
    for (const listener of this.listeners.get(type) ?? []) {
      listener(event);
    }
  }

  listenerCount(type: string): number {
    return this.listeners.get(type)?.size ?? 0;
  }
}

class FakeVisibilityDocument extends FakeEventTarget {
  hidden = false;
}

class FakeGameScope extends FakeEventTarget {
  constructor(private readonly descendants: readonly object[]) {
    super();
  }

  contains(target: object): boolean {
    return this.descendants.includes(target);
  }
}

class FakeGameCanvas extends FakeEventTarget {
  readonly capturedPointerIds = new Set<number>();
  readonly style = { touchAction: "" };
  private readonly attributes = new Map<string, string>();
  private tabIndexValue = -1;

  get tabIndex(): number {
    return this.tabIndexValue;
  }

  set tabIndex(value: number) {
    this.tabIndexValue = value;
    this.attributes.set("tabindex", String(value));
  }

  getAttribute(name: string): string | null {
    return this.attributes.get(name) ?? null;
  }

  setAttribute(name: string, value: string): void {
    this.attributes.set(name, value);
    if (name === "tabindex") this.tabIndexValue = Number(value);
  }

  removeAttribute(name: string): void {
    this.attributes.delete(name);
    if (name === "tabindex") this.tabIndexValue = -1;
  }

  getBoundingClientRect(): DOMRect {
    return { left: 0, top: 0, width: 360, height: 640 } as DOMRect;
  }

  hasPointerCapture(pointerId: number): boolean {
    return this.capturedPointerIds.has(pointerId);
  }

  releasePointerCapture(pointerId: number): void {
    this.capturedPointerIds.delete(pointerId);
  }

  setPointerCapture(pointerId: number): void {
    this.capturedPointerIds.add(pointerId);
  }
}

function createKeyboardEvent(code: string): KeyboardEvent {
  return { code, preventDefault: vi.fn() } as unknown as KeyboardEvent;
}

function createPointerEvent(
  type: "down" | "move",
  pointerId = 1,
): PointerEvent {
  const centerOffset =
    VIRTUAL_JOYSTICK_GEOMETRY.safeInsetCssPixels +
    VIRTUAL_JOYSTICK_GEOMETRY.baseRadiusCssPixels;
  return {
    button: 0,
    clientX:
      centerOffset +
      (type === "move" ? VIRTUAL_JOYSTICK_GEOMETRY.baseRadiusCssPixels : 0),
    clientY: 640 - centerOffset,
    isPrimary: true,
    pointerId,
    preventDefault: vi.fn(),
  } as unknown as PointerEvent;
}

function createHarness(withKeyboardScope = false) {
  const surface = new FakeGameCanvas();
  const windowTarget = new FakeEventTarget();
  const documentTarget = new FakeVisibilityDocument();
  const actionButton = { nodeType: 1 };
  const keyboardScope = withKeyboardScope
    ? new FakeGameScope([surface, actionButton])
    : undefined;
  const keyboardScopeElement = keyboardScope as unknown as
    | HTMLElement
    | undefined;
  const keyboard = new BrowserKeyboardInput(
    surface as unknown as HTMLCanvasElement,
    null,
    keyboardScopeElement,
  );
  const joystick = new BrowserVirtualJoystickInput(
    surface as unknown as HTMLCanvasElement,
  );
  joystick.setScreenLayout({
    logicalSize: { width: 360, height: 640 },
    fit: {
      displayWidth: 360,
      displayHeight: 640,
      scale: 1,
      horizontalOffset: 0,
      verticalOffset: 0,
    },
  });
  const composite = new CompositeMovementInput(keyboard, joystick);
  const input = new BrowserInputInterruptionGuard(
    composite,
    windowTarget as unknown as Window,
    documentTarget as unknown as Document,
    keyboardScopeElement,
  );
  const snapshots: GameRenderSnapshot[] = [];
  const presentation: GamePresentationPort = {
    destroy: vi.fn(),
    render: vi.fn((snapshot) => snapshots.push(snapshot)),
    setTheme: vi.fn(),
  };
  const state = createInitialRuntimeState();
  const session = new GameRuntimeSession(
    state,
    input,
    presentation,
    new SeededRandomSource(1),
    new SeededRandomSource(2),
    () => joystick.readPresentationSnapshot(),
  );
  const loop: RuntimeLoopControl = {
    destroy: vi.fn(),
    start: vi.fn(),
    stop: vi.fn(),
  };
  const controller = new GameControllerImpl(session, loop);

  const activateKeyboard = () => {
    (keyboardScope ?? surface).emit("keydown", createKeyboardEvent("KeyD"));
  };
  const activateJoystick = () => {
    surface.emit("pointerdown", createPointerEvent("down"));
    surface.emit("pointermove", createPointerEvent("move"));
  };
  const renderPlayerX = () => {
    session.render();
    return snapshots.at(-1)?.playerX;
  };

  return {
    actionButton,
    activateJoystick,
    activateKeyboard,
    controller,
    documentTarget,
    input,
    joystick,
    keyboardScope,
    loop,
    presentation,
    renderPlayerX,
    session,
    state,
    surface,
    windowTarget,
  };
}

describe("game input lifecycle integration", () => {
  it("retains held movement through action focus and clears pending actions on scope exit", () => {
    const harness = createHarness(true);
    const scope = harness.keyboardScope!;
    harness.controller.start();
    harness.activateKeyboard();
    const generation = harness.input.readActionInputGeneration();

    scope.emit("focusout", { relatedTarget: harness.actionButton });
    expect(harness.input.readActionInputGeneration()).toBe(generation);
    harness.session.fixedUpdate(FIXED_SIMULATION_STEP_SECONDS);
    expect(harness.renderPlayerX()).toBe(182);
    scope.emit("keyup", createKeyboardEvent("KeyD"));
    harness.session.fixedUpdate(FIXED_SIMULATION_STEP_SECONDS);
    expect(harness.renderPlayerX()).toBe(182);

    harness.activateJoystick();
    scope.emit("keydown", createKeyboardEvent("KeyW"));
    expect(harness.input.readMovementIntent().y).toBeLessThan(0);
    expect(harness.controller.selectWeapon("knife")).toBe(true);
    expect(harness.controller.requestDash()).toBe(true);
    scope.emit("focusout", { relatedTarget: { nodeType: 1 } });

    expect(harness.input.readMovementIntent()).toEqual({ x: 1, y: 0 });
    expect(harness.joystick.readPresentationSnapshot()?.active).toBe(true);
    harness.session.fixedUpdate(FIXED_SIMULATION_STEP_SECONDS);
    expect(harness.state.selectedWeapon).toBe("gun");
    expect(harness.state.activeDash).toBeNull();

    harness.controller.destroy();
    expect(scope.listenerCount("focusout")).toBe(0);
  });

  it("requires a fresh key press after replay despite held-key repeat events", () => {
    const harness = createHarness();
    harness.controller.start();
    harness.activateKeyboard();
    harness.controller.restart();
    harness.surface.emit("keydown", {
      ...createKeyboardEvent("KeyD"),
      repeat: true,
    });
    harness.session.fixedUpdate(FIXED_SIMULATION_STEP_SECONDS);
    expect(harness.renderPlayerX()).toBe(180);
    harness.surface.emit("keyup", createKeyboardEvent("KeyD"));
    harness.activateKeyboard();
    harness.session.fixedUpdate(FIXED_SIMULATION_STEP_SECONDS);
    expect(harness.renderPlayerX()).toBeGreaterThan(180);
    harness.controller.destroy();
  });

  it("ignores old pointer movement/cancellation after replay and accepts a new gesture", () => {
    const harness = createHarness();
    harness.controller.start();
    harness.activateJoystick();
    harness.controller.restart();
    harness.surface.emit("pointermove", createPointerEvent("move"));
    harness.surface.emit("pointercancel", createPointerEvent("move"));
    expect(harness.input.readMovementIntent()).toBe(ZERO_MOVEMENT_INTENT);
    expect(harness.surface.capturedPointerIds.size).toBe(0);
    harness.activateJoystick();
    expect(harness.input.readMovementIntent()).toEqual({ x: 1, y: 0 });
    harness.surface.emit("pointercancel", createPointerEvent("move"));
    expect(harness.input.readMovementIntent()).toBe(ZERO_MOVEMENT_INTENT);
    harness.controller.destroy();
  });

  it.each([
    [
      "keyboard",
      (harness: ReturnType<typeof createHarness>) => harness.activateKeyboard(),
    ],
    [
      "joystick",
      (harness: ReturnType<typeof createHarness>) => harness.activateJoystick(),
    ],
  ] as const)(
    "pausing active %s input preserves position and resume starts neutral",
    (_source, activate) => {
      const harness = createHarness();
      harness.controller.start();
      activate(harness);
      harness.session.fixedUpdate(FIXED_SIMULATION_STEP_SECONDS);
      expect(harness.renderPlayerX()).toBeCloseTo(182);

      harness.controller.pause();
      expect(harness.input.readMovementIntent()).toBe(ZERO_MOVEMENT_INTENT);
      expect(harness.surface.capturedPointerIds.size).toBe(0);

      harness.controller.resume();
      harness.session.fixedUpdate(FIXED_SIMULATION_STEP_SECONDS);
      expect(harness.renderPlayerX()).toBeCloseTo(182);
      expect(harness.loop.start).toHaveBeenCalledTimes(2);

      harness.controller.destroy();
    },
  );

  it.each([
    [
      "keyboard",
      (harness: ReturnType<typeof createHarness>) => harness.activateKeyboard(),
    ],
    [
      "joystick",
      (harness: ReturnType<typeof createHarness>) => harness.activateJoystick(),
    ],
  ] as const)(
    "restarting active %s input creates one neutral initial session",
    (_source, activate) => {
      const harness = createHarness();
      harness.controller.start();
      activate(harness);
      harness.session.fixedUpdate(FIXED_SIMULATION_STEP_SECONDS);

      harness.controller.restart();
      harness.session.fixedUpdate(FIXED_SIMULATION_STEP_SECONDS);

      expect(harness.renderPlayerX()).toBe(180);
      expect(harness.input.readMovementIntent()).toBe(ZERO_MOVEMENT_INTENT);
      expect(harness.surface.capturedPointerIds.size).toBe(0);
      expect(harness.loop.stop).toHaveBeenCalledOnce();
      expect(harness.loop.start).toHaveBeenCalledTimes(2);

      harness.controller.destroy();
    },
  );

  it.each([
    [
      "keyboard",
      (harness: ReturnType<typeof createHarness>) => harness.activateKeyboard(),
    ],
    [
      "joystick",
      (harness: ReturnType<typeof createHarness>) => harness.activateJoystick(),
    ],
  ] as const)(
    "keeps the same %s adapters and listener set across three restarts",
    (_source, activate) => {
      const harness = createHarness();
      harness.controller.start();

      for (let restartCount = 0; restartCount < 3; restartCount += 1) {
        activate(harness);
        harness.session.fixedUpdate(FIXED_SIMULATION_STEP_SECONDS);
        harness.controller.restart();
      }

      expect(harness.input.readMovementIntent()).toBe(ZERO_MOVEMENT_INTENT);
      expect(harness.surface.capturedPointerIds.size).toBe(0);
      expect(harness.surface.listenerCount("keydown")).toBe(1);
      expect(harness.surface.listenerCount("keyup")).toBe(1);
      expect(harness.surface.listenerCount("blur")).toBe(1);
      expect(harness.surface.listenerCount("pointerdown")).toBe(1);
      expect(harness.surface.listenerCount("pointermove")).toBe(1);
      expect(harness.surface.listenerCount("pointerup")).toBe(1);
      expect(harness.surface.listenerCount("pointercancel")).toBe(1);
      expect(harness.surface.listenerCount("lostpointercapture")).toBe(1);
      expect(harness.windowTarget.listenerCount("blur")).toBe(1);
      expect(harness.documentTarget.listenerCount("visibilitychange")).toBe(1);
      expect(harness.loop.stop).toHaveBeenCalledTimes(3);
      expect(harness.loop.start).toHaveBeenCalledTimes(4);
      expect(harness.presentation.destroy).not.toHaveBeenCalled();

      harness.controller.destroy();
    },
  );

  it("resets all input on window blur or hidden-document interruption", () => {
    const harness = createHarness();
    harness.activateKeyboard();
    harness.activateJoystick();

    harness.windowTarget.emit("blur");

    expect(harness.input.readMovementIntent()).toBe(ZERO_MOVEMENT_INTENT);
    expect(harness.surface.capturedPointerIds.size).toBe(0);

    harness.activateKeyboard();
    harness.activateJoystick();
    harness.documentTarget.hidden = true;
    harness.documentTarget.emit("visibilitychange");

    expect(harness.input.readMovementIntent()).toBe(ZERO_MOVEMENT_INTENT);
    expect(harness.surface.capturedPointerIds.size).toBe(0);

    harness.controller.destroy();
  });

  it("discards queued weapon selections after hide or blur and accepts fresh input", () => {
    const { controller, documentTarget, session, state, windowTarget } =
      createHarness();
    controller.start();
    expect(controller.selectWeapon("knife")).toBe(true);

    documentTarget.hidden = true;
    documentTarget.emit("visibilitychange");
    documentTarget.hidden = false;
    documentTarget.emit("visibilitychange");

    session.fixedUpdate(FIXED_SIMULATION_STEP_SECONDS);
    expect(state.selectedWeapon).toBe("gun");

    documentTarget.hidden = true;
    expect(controller.selectWeapon("shotgun")).toBe(false);
    documentTarget.hidden = false;

    expect(controller.selectWeapon("shotgun")).toBe(true);
    windowTarget.emit("blur");
    session.fixedUpdate(FIXED_SIMULATION_STEP_SECONDS);
    expect(state.selectedWeapon).toBe("gun");

    expect(controller.selectWeapon("knife")).toBe(true);
    session.fixedUpdate(FIXED_SIMULATION_STEP_SECONDS);
    expect(state.selectedWeapon).toBe("knife");
    controller.destroy();
  });

  it("discards queued Dash requests after hide or blur and accepts fresh input", () => {
    const {
      controller,
      documentTarget,
      renderPlayerX,
      session,
      state,
      windowTarget,
    } = createHarness();
    controller.start();
    expect(controller.requestDash()).toBe(true);

    documentTarget.hidden = true;
    expect(controller.requestDash()).toBe(false);
    documentTarget.emit("visibilitychange");
    documentTarget.hidden = false;
    documentTarget.emit("visibilitychange");

    session.fixedUpdate(FIXED_SIMULATION_STEP_SECONDS);
    expect(renderPlayerX()).toBe(180);
    expect(state.dashReadyAtSeconds).toBe(0);

    expect(controller.requestDash()).toBe(true);
    windowTarget.emit("blur");
    session.fixedUpdate(FIXED_SIMULATION_STEP_SECONDS);
    expect(renderPlayerX()).toBe(180);
    expect(state.dashReadyAtSeconds).toBe(0);

    expect(controller.requestDash()).toBe(true);
    session.fixedUpdate(FIXED_SIMULATION_STEP_SECONDS);
    expect(renderPlayerX()).toBeGreaterThan(180);
    expect(state.activeDash).not.toBeNull();
    controller.destroy();
  });

  it("clears active joystick input and presentation at the upgrade boundary", () => {
    const harness = createHarness();
    harness.controller.start();
    harness.activateJoystick();
    expect(harness.joystick.readPresentationSnapshot()?.active).toBe(true);
    expect(harness.surface.capturedPointerIds.size).toBe(1);
    harness.state.waveSchedule!.nextScheduledSpawnIndex =
      harness.state.waveSchedule!.requests.length;

    harness.session.fixedUpdate(FIXED_SIMULATION_STEP_SECONDS);

    const joystick = harness.joystick.readPresentationSnapshot();
    expect(harness.state.phase).toBe("choosing-upgrade");
    expect(harness.state.movementIntent).toBe(ZERO_MOVEMENT_INTENT);
    expect(harness.input.readMovementIntent()).toBe(ZERO_MOVEMENT_INTENT);
    expect(harness.surface.capturedPointerIds.size).toBe(0);
    expect(joystick?.active).toBe(false);
    expect(joystick?.knobX).toBe(joystick?.centerX);
    expect(joystick?.knobY).toBe(joystick?.centerY);

    harness.controller.destroy();
  });

  it("keeps surface blur scoped to keyboard state", () => {
    const harness = createHarness();
    harness.activateKeyboard();
    harness.activateJoystick();

    harness.surface.emit("blur");

    expect(harness.input.readMovementIntent()).toEqual({ x: 1, y: 0 });
    expect(harness.joystick.readPresentationSnapshot()?.active).toBe(true);

    harness.controller.destroy();
  });

  it("destroy during a pointer gesture releases every browser resource", () => {
    const harness = createHarness();
    harness.controller.start();
    harness.activateJoystick();

    harness.controller.destroy();
    harness.controller.destroy();

    expect(harness.surface.capturedPointerIds.size).toBe(0);
    expect(harness.surface.listenerCount("keydown")).toBe(0);
    expect(harness.surface.listenerCount("keyup")).toBe(0);
    expect(harness.surface.listenerCount("blur")).toBe(0);
    expect(harness.surface.listenerCount("pointerdown")).toBe(0);
    expect(harness.surface.listenerCount("pointermove")).toBe(0);
    expect(harness.surface.listenerCount("pointerup")).toBe(0);
    expect(harness.surface.listenerCount("pointercancel")).toBe(0);
    expect(harness.surface.listenerCount("lostpointercapture")).toBe(0);
    expect(harness.windowTarget.listenerCount("blur")).toBe(0);
    expect(harness.documentTarget.listenerCount("visibilitychange")).toBe(0);
    expect(harness.loop.destroy).toHaveBeenCalledOnce();
    expect(harness.presentation.destroy).toHaveBeenCalledOnce();
    expect(harness.input.readMovementIntent()).toBe(ZERO_MOVEMENT_INTENT);
  });
});
