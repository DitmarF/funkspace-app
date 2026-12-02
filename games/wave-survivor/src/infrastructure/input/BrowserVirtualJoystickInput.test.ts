import { describe, expect, it, vi } from "vitest";
import { ZERO_MOVEMENT_INTENT } from "../../domain/movement/MovementIntent.js";
import type { LogicalViewSize } from "../../domain/arena/WorldView.js";
import { BrowserVirtualJoystickInput } from "./BrowserVirtualJoystickInput.js";
import { VIRTUAL_JOYSTICK_GEOMETRY } from "./VirtualJoystickConfig.js";

type FakeListener = (event: unknown) => void;

interface ClientRectValues {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

class FakePointerSurface {
  readonly capturedPointerIds = new Set<number>();
  readonly releasePointerCaptureCalls: number[] = [];
  readonly setPointerCaptureCalls: number[] = [];
  readonly style = { touchAction: "" };
  getBoundingClientRectCalls = 0;
  private readonly listeners = new Map<string, Set<FakeListener>>();

  constructor(private clientRect: ClientRectValues = createClientRect()) {}

  addEventListener(type: string, listener: FakeListener): void {
    const listenersForType = this.listeners.get(type) ?? new Set();
    listenersForType.add(listener);
    this.listeners.set(type, listenersForType);
  }

  removeEventListener(type: string, listener: FakeListener): void {
    this.listeners.get(type)?.delete(listener);
  }

  emit(type: string, event: unknown): void {
    for (const listener of this.listeners.get(type) ?? []) {
      listener(event);
    }
  }

  getBoundingClientRect(): DOMRect {
    this.getBoundingClientRectCalls += 1;
    return this.clientRect as DOMRect;
  }

  hasPointerCapture(pointerId: number): boolean {
    return this.capturedPointerIds.has(pointerId);
  }

  listenerCount(type: string): number {
    return this.listeners.get(type)?.size ?? 0;
  }

  losePointerCapture(pointerId: number): void {
    this.capturedPointerIds.delete(pointerId);
    this.emit("lostpointercapture", createPointerEvent({ pointerId }).event);
  }

  releasePointerCapture(pointerId: number): void {
    this.releasePointerCaptureCalls.push(pointerId);
    this.capturedPointerIds.delete(pointerId);
  }

  setClientRect(clientRect: ClientRectValues): void {
    this.clientRect = clientRect;
  }

  setPointerCapture(pointerId: number): void {
    this.setPointerCaptureCalls.push(pointerId);
    this.capturedPointerIds.add(pointerId);
  }
}

function createClientRect(
  overrides: Partial<ClientRectValues> = {},
): ClientRectValues {
  return {
    left: 0,
    top: 0,
    width: 360,
    height: 640,
    ...overrides,
  };
}

function getJoystickCenter(clientRect: ClientRectValues): {
  x: number;
  y: number;
} {
  const centerOffset =
    VIRTUAL_JOYSTICK_GEOMETRY.safeInsetCssPixels +
    VIRTUAL_JOYSTICK_GEOMETRY.baseRadiusCssPixels;
  return {
    x: clientRect.left + centerOffset,
    y: clientRect.top + clientRect.height - centerOffset,
  };
}

function createPointerEvent(
  overrides: Partial<
    Pick<
      PointerEvent,
      | "button"
      | "clientX"
      | "clientY"
      | "isPrimary"
      | "pointerId"
      | "pointerType"
    >
  > = {},
) {
  const preventDefault = vi.fn();
  const event = {
    button: 0,
    clientX: 0,
    clientY: 0,
    isPrimary: true,
    pointerId: 1,
    pointerType: "touch",
    preventDefault,
    ...overrides,
  } as unknown as PointerEvent;
  return { event, preventDefault };
}

function createHarness(
  clientRect = createClientRect(),
  touchAction = "",
  logicalSize?: LogicalViewSize,
) {
  const surface = new FakePointerSurface(clientRect);
  surface.style.touchAction = touchAction;
  const input = new BrowserVirtualJoystickInput(
    surface as unknown as HTMLCanvasElement,
  );
  const setClientLayout = (
    rect: ClientRectValues,
    viewSize: LogicalViewSize = { width: 360, height: 640 },
  ) => {
    surface.setClientRect(rect);
    input.setScreenLayout(
      rect.width > 0 && rect.height > 0
        ? {
            logicalSize: viewSize,
            fit: {
              displayWidth: rect.width,
              displayHeight: rect.height,
              scale: rect.width / viewSize.width,
              horizontalOffset: 32.25,
              verticalOffset: 17.125,
            },
          }
        : null,
    );
  };
  setClientLayout(clientRect, logicalSize);
  const center = getJoystickCenter(clientRect);

  const emitPointer = (
    type: "pointerdown" | "pointermove" | "pointerup" | "pointercancel",
    overrides: Partial<
      Pick<
        PointerEvent,
        | "button"
        | "clientX"
        | "clientY"
        | "isPrimary"
        | "pointerId"
        | "pointerType"
      >
    > = {},
  ) => {
    const pointerEvent = createPointerEvent({
      clientX: center.x,
      clientY: center.y,
      ...overrides,
    });
    surface.emit(type, pointerEvent.event);
    return pointerEvent.preventDefault;
  };

  return { center, emitPointer, input, setClientLayout, surface };
}

describe("BrowserVirtualJoystickInput activation", () => {
  it("accepts a primary pointer inside the fixed activation area", () => {
    const { emitPointer, input, surface } = createHarness();

    const preventDefault = emitPointer("pointerdown");

    expect(preventDefault).toHaveBeenCalledOnce();
    expect(surface.setPointerCaptureCalls).toEqual([1]);
    expect(surface.capturedPointerIds.has(1)).toBe(true);
    expect(input.readPresentationSnapshot()?.active).toBe(true);
  });

  it("ignores a pointer outside the fixed activation area", () => {
    const { center, emitPointer, input, surface } = createHarness();

    const preventDefault = emitPointer("pointerdown", {
      clientX: center.x + VIRTUAL_JOYSTICK_GEOMETRY.baseRadiusCssPixels + 1,
    });

    expect(preventDefault).not.toHaveBeenCalled();
    expect(surface.setPointerCaptureCalls).toHaveLength(0);
    expect(input.readMovementIntent()).toBe(ZERO_MOVEMENT_INTENT);
    expect(input.readPresentationSnapshot()?.active).toBe(false);
  });

  it("captures a nonprimary touch when no other pointer owns the stick", () => {
    const { emitPointer, input, surface } = createHarness();

    const preventDefault = emitPointer("pointerdown", {
      isPrimary: false,
      pointerId: 2,
    });

    expect(preventDefault).toHaveBeenCalledOnce();
    expect(surface.setPointerCaptureCalls).toEqual([2]);
    expect(input.readPresentationSnapshot()?.active).toBe(true);
  });

  it("ignores unsupported mouse buttons inside the joystick", () => {
    const { emitPointer, input, surface } = createHarness();

    const preventDefault = emitPointer("pointerdown", {
      button: 2,
      pointerType: "mouse",
    });

    expect(preventDefault).not.toHaveBeenCalled();
    expect(surface.setPointerCaptureCalls).toHaveLength(0);
    expect(input.readPresentationSnapshot()?.active).toBe(false);
  });

  it("tracks only the first accepted pointer until its gesture ends", () => {
    const { center, emitPointer, input, surface } = createHarness();
    emitPointer("pointerdown", { pointerId: 1 });
    emitPointer("pointermove", {
      clientX: center.x + VIRTUAL_JOYSTICK_GEOMETRY.baseRadiusCssPixels / 2,
      pointerId: 1,
    });
    const firstPointerIntent = input.readMovementIntent();

    const secondPointerPreventDefault = emitPointer("pointerdown", {
      pointerId: 2,
    });
    emitPointer("pointermove", {
      clientX: center.x - VIRTUAL_JOYSTICK_GEOMETRY.baseRadiusCssPixels,
      pointerId: 2,
    });
    emitPointer("pointerup", { pointerId: 2 });
    emitPointer("pointercancel", { pointerId: 2 });
    surface.losePointerCapture(2);

    expect(secondPointerPreventDefault).not.toHaveBeenCalled();
    expect(surface.setPointerCaptureCalls).toEqual([1]);
    expect(input.readMovementIntent()).toBe(firstPointerIntent);
    expect(input.readPresentationSnapshot()?.active).toBe(true);
  });

  it("continues movement beyond the original activation region", () => {
    const { center, emitPointer, input, surface } = createHarness();
    emitPointer("pointerdown");

    emitPointer("pointermove", {
      clientX: center.x + VIRTUAL_JOYSTICK_GEOMETRY.baseRadiusCssPixels * 3,
    });

    expect(surface.capturedPointerIds.has(1)).toBe(true);
    expect(input.readMovementIntent()).toEqual({ x: 1, y: 0 });
    expect(input.readPresentationSnapshot()?.knobX).toBe(
      72 + VIRTUAL_JOYSTICK_GEOMETRY.baseRadiusCssPixels,
    );
  });
});

describe("BrowserVirtualJoystickInput analog movement", () => {
  it("returns zero intent inside the dead zone", () => {
    const { center, emitPointer, input } = createHarness();
    const deadZoneRadius =
      VIRTUAL_JOYSTICK_GEOMETRY.baseRadiusCssPixels *
      VIRTUAL_JOYSTICK_GEOMETRY.deadZoneRatio;

    emitPointer("pointerdown", {
      clientX: center.x + deadZoneRadius / 2,
    });

    expect(input.readMovementIntent()).toBe(ZERO_MOVEMENT_INTENT);
    expect(input.readPresentationSnapshot()?.knobX).toBeCloseTo(
      72 + deadZoneRadius / 2,
    );
  });

  it("remaps displacement outside the dead zone to partial analog output", () => {
    const { center, emitPointer, input } = createHarness();
    const deadZoneRadius =
      VIRTUAL_JOYSTICK_GEOMETRY.baseRadiusCssPixels *
      VIRTUAL_JOYSTICK_GEOMETRY.deadZoneRatio;
    const halfAnalogDistance =
      deadZoneRadius +
      (VIRTUAL_JOYSTICK_GEOMETRY.baseRadiusCssPixels - deadZoneRadius) / 2;

    emitPointer("pointerdown", {
      clientX: center.x + halfAnalogDistance,
    });

    expect(input.readMovementIntent().x).toBeCloseTo(0.5);
    expect(input.readMovementIntent().y).toBe(0);
  });

  it("clamps maximum output and visual knob displacement", () => {
    const { center, emitPointer, input } = createHarness();
    emitPointer("pointerdown");

    emitPointer("pointermove", {
      clientX: center.x + VIRTUAL_JOYSTICK_GEOMETRY.baseRadiusCssPixels * 2,
    });

    expect(input.readMovementIntent()).toEqual({ x: 1, y: 0 });
    expect(input.readPresentationSnapshot()?.knobX).toBe(
      72 + VIRTUAL_JOYSTICK_GEOMETRY.baseRadiusCssPixels,
    );
  });

  it("normalizes maximum diagonal output", () => {
    const { center, emitPointer, input } = createHarness();
    emitPointer("pointerdown");
    emitPointer("pointermove", {
      clientX: center.x + VIRTUAL_JOYSTICK_GEOMETRY.baseRadiusCssPixels * 2,
      clientY: center.y - VIRTUAL_JOYSTICK_GEOMETRY.baseRadiusCssPixels * 2,
    });

    const intent = input.readMovementIntent();

    expect(intent.x).toBeCloseTo(Math.SQRT1_2);
    expect(intent.y).toBeCloseTo(-Math.SQRT1_2);
    expect(Math.hypot(intent.x, intent.y)).toBeCloseTo(1);
  });
});

describe("BrowserVirtualJoystickInput coordinate mapping", () => {
  it("returns cached presentation data without per-frame DOM reads", () => {
    const { input, surface } = createHarness();
    const readsAfterConstruction = surface.getBoundingClientRectCalls;

    input.readPresentationSnapshot();
    input.readPresentationSnapshot();

    expect(surface.getBoundingClientRectCalls).toBe(readsAfterConstruction);
  });

  it("refreshes cached logical geometry from the renderer fit without layout reads", () => {
    const { input, setClientLayout, surface } = createHarness();
    setClientLayout(
      createClientRect({ width: 720, height: 1280, left: 120, top: 80 }),
    );

    expect(input.readPresentationSnapshot()).toMatchObject({
      centerX: 36,
      centerY: 604,
      baseRadius: 26,
      knobRadius: 11,
    });
    expect(surface.getBoundingClientRectCalls).toBe(0);
  });

  it("accounts for a translated Canvas rectangle", () => {
    const clientRect = createClientRect({ left: 120, top: 80 });
    const { emitPointer, input } = createHarness(clientRect);

    emitPointer("pointerdown");

    expect(input.readPresentationSnapshot()).toMatchObject({
      centerX: 72,
      centerY: 568,
      baseRadius: 52,
      knobX: 72,
      knobY: 568,
      knobRadius: 22,
    });
  });

  it("accounts for the displayed Canvas scale", () => {
    const clientRect = createClientRect({
      left: 120,
      top: 80,
      width: 720,
      height: 1280,
    });
    const { center, emitPointer, input } = createHarness(clientRect);
    emitPointer("pointerdown");
    emitPointer("pointermove", {
      clientX: center.x + VIRTUAL_JOYSTICK_GEOMETRY.baseRadiusCssPixels,
    });

    expect(input.readPresentationSnapshot()).toMatchObject({
      centerX: 36,
      centerY: 604,
      baseRadius: 26,
      knobX: 62,
      knobY: 604,
      knobRadius: 11,
    });
    expect(input.readMovementIntent()).toEqual({ x: 1, y: 0 });
  });

  it("maps an offset fractional landscape fit once and rejects the letterbox", () => {
    const size = { width: 640, height: 360 };
    const scale = 641 / 1024;
    const clientRect = createClientRect({
      left: 121.4375,
      top: 37.125,
      width: size.width * scale,
      height: size.height * scale,
    });
    const { emitPointer, input, surface } = createHarness(clientRect, "", size);
    const draw = input.readPresentationSnapshot()!;
    // The browser may quantize the rendered CSS dimensions of a fractional fit.
    const renderedRect = {
      ...clientRect,
      width: clientRect.width - 1 / 64,
      height: clientRect.height - 1 / 64,
    };
    surface.setClientRect(renderedRect);

    expect(
      emitPointer("pointerdown", { clientX: clientRect.left - 0.5 }),
    ).not.toHaveBeenCalled();
    expect(surface.setPointerCaptureCalls).toEqual([]);
    expect(
      emitPointer("pointerdown", {
        clientX:
          renderedRect.left + draw.centerX * (renderedRect.width / size.width),
        clientY:
          renderedRect.top + draw.centerY * (renderedRect.height / size.height),
      }),
    ).toHaveBeenCalledOnce();
    expect(input.readMovementIntent()).toBe(ZERO_MOVEMENT_INTENT);
    expect(input.readPresentationSnapshot()?.active).toBe(true);
    expect(input.readPresentationSnapshot()?.knobX).toBeCloseTo(
      draw.centerX,
      10,
    );
    expect(input.readPresentationSnapshot()?.knobY).toBeCloseTo(
      draw.centerY,
      10,
    );
  });

  it("keeps a neutral or steering captured pointer stable through valid resize", () => {
    const { center, emitPointer, input, setClientLayout, surface } =
      createHarness();
    emitPointer("pointerdown");
    const portrait = input.readPresentationSnapshot()!;
    const landscape = createClientRect({
      left: 114.5,
      top: 80.25,
      width: 400,
      height: 225,
    });

    setClientLayout(landscape, { width: 640, height: 360 });
    emitPointer("pointermove");

    const resized = input.readPresentationSnapshot()!;
    expect(resized.centerY).not.toBe(portrait.centerY);
    expect(resized.knobX).toBe(resized.centerX);
    expect(resized.knobY).toBe(resized.centerY);
    expect(input.readMovementIntent()).toBe(ZERO_MOVEMENT_INTENT);

    const movedX = center.x + VIRTUAL_JOYSTICK_GEOMETRY.baseRadiusCssPixels / 2;
    emitPointer("pointermove", { clientX: movedX });
    const steering = input.readMovementIntent();
    expect(steering.x).toBeGreaterThan(0);
    expect(steering.x).toBeLessThan(1);
    setClientLayout(createClientRect({ left: 3.25, top: 12.5 }));
    emitPointer("pointermove", { clientX: movedX });

    expect(input.readMovementIntent()).toBe(steering);
    expect(surface.capturedPointerIds.has(1)).toBe(true);
    expect(surface.releasePointerCaptureCalls).toEqual([]);
    expect(surface.getBoundingClientRectCalls).toBe(1);
    emitPointer("pointermove");
    expect(input.readMovementIntent()).toBe(ZERO_MOVEMENT_INTENT);
  });

  it("keeps the activation circle within a short fit", () => {
    const rect = createClientRect({
      left: 11.5,
      top: 29,
      width: 60,
      height: 60,
    });
    const { emitPointer, input } = createHarness(rect, "", {
      width: 480,
      height: 480,
    });
    const draw = input.readPresentationSnapshot()!;

    expect(draw.centerX).toBe(240);
    expect(draw.centerY).toBe(240);
    expect(draw.baseRadius).toBeLessThan(240);
    expect(
      emitPointer("pointerdown", {
        clientX: rect.left + 30,
        clientY: rect.top + 30,
      }),
    ).toHaveBeenCalledOnce();
    expect(input.readMovementIntent()).toBe(ZERO_MOVEMENT_INTENT);
  });

  it("safely ignores a zero-size Canvas rectangle", () => {
    const { emitPointer, input, surface } = createHarness(
      createClientRect({ width: 0 }),
    );

    emitPointer("pointerdown");

    expect(surface.setPointerCaptureCalls).toHaveLength(0);
    expect(input.readMovementIntent()).toBe(ZERO_MOVEMENT_INTENT);
    expect(input.readPresentationSnapshot()).toBeNull();
  });

  it("resets a captured gesture on collapse and accepts new input after restore", () => {
    const { center, emitPointer, input, setClientLayout, surface } =
      createHarness();
    emitPointer("pointerdown");
    emitPointer("pointermove", { clientX: center.x + 52 });
    expect(input.readMovementIntent()).toEqual({ x: 1, y: 0 });

    setClientLayout(createClientRect({ width: 0 }));
    expect(input.readMovementIntent()).toBe(ZERO_MOVEMENT_INTENT);
    expect(input.readPresentationSnapshot()).toBeNull();
    expect(surface.releasePointerCaptureCalls).toEqual([1]);

    setClientLayout(createClientRect());
    emitPointer("pointermove", { clientX: center.x + 52 });
    expect(input.readMovementIntent()).toBe(ZERO_MOVEMENT_INTENT);
    expect(input.readPresentationSnapshot()?.active).toBe(false);
    emitPointer("pointerdown", { pointerId: 2 });
    expect(surface.setPointerCaptureCalls).toEqual([1, 2]);
    expect(input.readPresentationSnapshot()?.active).toBe(true);
  });
});

describe("BrowserVirtualJoystickInput interruption and cleanup", () => {
  it("resets and releases capture on pointerup", () => {
    const { center, emitPointer, input, surface } = createHarness();
    emitPointer("pointerdown");
    emitPointer("pointermove", {
      clientX: center.x + VIRTUAL_JOYSTICK_GEOMETRY.baseRadiusCssPixels,
    });

    emitPointer("pointerup");

    expect(input.readMovementIntent()).toBe(ZERO_MOVEMENT_INTENT);
    expect(input.readPresentationSnapshot()?.active).toBe(false);
    expect(surface.releasePointerCaptureCalls).toEqual([1]);
    expect(surface.capturedPointerIds.size).toBe(0);
  });

  it("resets and releases capture on pointercancel", () => {
    const { center, emitPointer, input, surface } = createHarness();
    emitPointer("pointerdown");
    emitPointer("pointermove", {
      clientY: center.y - VIRTUAL_JOYSTICK_GEOMETRY.baseRadiusCssPixels,
    });

    emitPointer("pointercancel");

    expect(input.readMovementIntent()).toBe(ZERO_MOVEMENT_INTENT);
    expect(input.readPresentationSnapshot()?.active).toBe(false);
    expect(surface.releasePointerCaptureCalls).toEqual([1]);
  });

  it("resets when pointer capture is lost externally", () => {
    const { center, emitPointer, input, surface } = createHarness();
    emitPointer("pointerdown");
    emitPointer("pointermove", {
      clientX: center.x + VIRTUAL_JOYSTICK_GEOMETRY.baseRadiusCssPixels,
    });

    surface.losePointerCapture(1);

    expect(input.readMovementIntent()).toBe(ZERO_MOVEMENT_INTENT);
    expect(input.readPresentationSnapshot()?.active).toBe(false);
    expect(surface.releasePointerCaptureCalls).toHaveLength(0);
  });

  it("supports explicit idempotent reset and releases capture", () => {
    const { center, emitPointer, input, surface } = createHarness();
    emitPointer("pointerdown");
    emitPointer("pointermove", {
      clientX: center.x + VIRTUAL_JOYSTICK_GEOMETRY.baseRadiusCssPixels,
    });

    input.reset();
    input.reset();

    expect(input.readMovementIntent()).toBe(ZERO_MOVEMENT_INTENT);
    expect(input.readPresentationSnapshot()?.active).toBe(false);
    expect(surface.releasePointerCaptureCalls).toEqual([1]);
  });

  it("removes listeners, capture, and owned touch-action styling", () => {
    const { emitPointer, input, surface } = createHarness(
      createClientRect(),
      "pan-y",
    );
    emitPointer("pointerdown");
    expect(surface.style.touchAction).toBe("none");

    input.destroy();

    expect(surface.style.touchAction).toBe("pan-y");
    expect(surface.capturedPointerIds.size).toBe(0);
    expect(surface.releasePointerCaptureCalls).toEqual([1]);
    expect(surface.listenerCount("pointerdown")).toBe(0);
    expect(surface.listenerCount("pointermove")).toBe(0);
    expect(surface.listenerCount("pointerup")).toBe(0);
    expect(surface.listenerCount("pointercancel")).toBe(0);
    expect(surface.listenerCount("lostpointercapture")).toBe(0);
  });

  it("makes repeated destroy safe and ignores later pointer changes", () => {
    const { center, emitPointer, input, surface } = createHarness();
    input.destroy();
    input.destroy();

    const preventDefault = emitPointer("pointerdown", {
      clientX: center.x + VIRTUAL_JOYSTICK_GEOMETRY.baseRadiusCssPixels,
    });

    expect(preventDefault).not.toHaveBeenCalled();
    expect(surface.setPointerCaptureCalls).toHaveLength(0);
    expect(input.readMovementIntent()).toBe(ZERO_MOVEMENT_INTENT);
    expect(input.readPresentationSnapshot()).toBeNull();
  });
});
