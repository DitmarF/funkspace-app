import { afterEach, describe, expect, it, vi } from "vitest";
import type { GameTheme } from "../GameTheme.js";
import { GameControllerImpl } from "../application/GameControllerImpl.js";
import { GameRuntimeSession } from "../application/GameRuntimeSession.js";
import type {
  GameRenderSnapshot,
  JoystickRenderSnapshot,
} from "../domain/GamePresentationPort.js";
import { PROTOTYPE_WORLD } from "../domain/arena/WorldDefinition.js";
import { calculateLogicalViewSize } from "../domain/arena/WorldView.js";
import { createInitialRuntimeState } from "../domain/state/RuntimeState.js";
import {
  createChargerBossState,
  getBossActionTelegraph,
} from "../domain/enemies/ChargerBoss.js";
import { ZeroMovementInput } from "../infrastructure/input/ZeroMovementInput.js";
import { SeededRandomSource } from "../infrastructure/random/SeededRandomSource.js";
import type { FittedScreenLayout } from "./AspectFit.js";
import { CanvasGameRenderer } from "./CanvasGameRenderer.js";

const initialTheme: GameTheme = {
  colors: {
    background: "background",
    player: "player",
    enemy: "enemy",
    projectile: "projectile",
    effect: "effect",
  },
};

function createRenderSnapshot(
  overrides: Partial<GameRenderSnapshot> = {},
): GameRenderSnapshot {
  return {
    phase: "playing",
    simulationTimeSeconds: 0,
    playerX: 180,
    playerY: 320,
    playerCollisionRadius: 12,
    playerCurrentHealth: 3,
    playerMaximumHealth: 3,
    isPlayerInvulnerable: false,
    killCount: 0,
    enemies: [],
    projectiles: [],
    joystick: {
      active: false,
      centerX: 72,
      centerY: 568,
      baseRadius: 52,
      knobX: 72,
      knobY: 568,
      knobRadius: 22,
    },
    ...overrides,
  };
}

const resizeObservers: ResizeObserverMock[] = [];

class ResizeObserverMock {
  readonly disconnect = vi.fn();
  readonly observe = vi.fn((target: Element) => {
    this.target ??= target;
  });
  private target: Element | null = null;

  constructor(private readonly callback: ResizeObserverCallback) {
    resizeObservers.push(this);
  }

  emit(width: number, height: number, target = this.target): void {
    if (target) {
      Object.defineProperties(target, {
        clientHeight: { configurable: true, value: Math.round(height) },
        clientWidth: { configurable: true, value: Math.round(width) },
      });
    }
    this.callback(
      [{ target, contentRect: { width, height } } as ResizeObserverEntry],
      this as unknown as ResizeObserver,
    );
  }
}

afterEach(() => {
  resizeObservers.length = 0;
  vi.unstubAllGlobals();
});

function createCanvas(displayWidth: number, displayHeight: number) {
  const fillStyles: string[] = [];
  const globalAlphas: number[] = [];
  const lineWidths: number[] = [];
  const strokeStyles: string[] = [];
  let fillStyle = "";
  let globalAlpha = 1;
  let lineWidth = 0;
  let strokeStyle = "";
  const context = {
    arc: vi.fn(),
    beginPath: vi.fn(),
    clip: vi.fn(),
    closePath: vi.fn(),
    fill: vi.fn(),
    fillRect: vi.fn(),
    fillText: vi.fn(),
    font: "",
    get fillStyle() {
      return fillStyle;
    },
    set fillStyle(value: string) {
      fillStyle = value;
      fillStyles.push(value);
    },
    get globalAlpha() {
      return globalAlpha;
    },
    set globalAlpha(value: number) {
      globalAlpha = value;
      globalAlphas.push(value);
    },
    get lineWidth() {
      return lineWidth;
    },
    set lineWidth(value: number) {
      lineWidth = value;
      lineWidths.push(value);
    },
    lineTo: vi.fn(),
    moveTo: vi.fn(),
    rect: vi.fn(),
    restore: vi.fn(),
    save: vi.fn(),
    setTransform: vi.fn(),
    stroke: vi.fn(),
    strokeRect: vi.fn(),
    textAlign: "start",
    textBaseline: "alphabetic",
    translate: vi.fn(),
    get strokeStyle() {
      return strokeStyle;
    },
    set strokeStyle(value: string) {
      strokeStyle = value;
      strokeStyles.push(value);
    },
  } as unknown as CanvasRenderingContext2D;
  const container = {
    clientHeight: displayHeight,
    clientWidth: displayWidth,
  } as HTMLElement;
  const canvas = {
    clientHeight: displayHeight,
    clientWidth: displayWidth,
    getContext: vi.fn(() => context),
    height: displayHeight,
    parentElement: container,
    style: {
      display: "",
      height: "",
      left: "",
      margin: "",
      position: "",
      top: "",
      transform: "",
      width: "",
    },
    width: displayWidth,
  } as unknown as HTMLCanvasElement;

  return {
    canvas,
    container,
    context,
    fillStyles,
    globalAlphas,
    lineWidths,
    strokeStyles,
  };
}

describe("CanvasGameRenderer", () => {
  it.each(["approach", "wind-up", "charge", "recovery"] as const)(
    "distinguishes %s without animation or color differences, including redraws",
    (phase) => {
      const {
        canvas,
        container,
        context,
        globalAlphas,
        lineWidths,
        strokeStyles,
      } = createCanvas(360, 640);
      const monochrome: GameTheme = {
        colors: {
          background: "#111",
          player: "#fff",
          enemy: "#fff",
          projectile: "#fff",
          effect: "#fff",
        },
      };
      const renderer = new CanvasGameRenderer(
        { canvas, viewport: container, theme: monochrome },
        1,
      );
      const boss = createChargerBossState(1, { x: 870, y: 200 });
      boss.phase = "active";
      boss.action =
        phase === "wind-up" || phase === "charge"
          ? { phase, endsAtSeconds: 0.8, direction: { x: 1, y: 0 } }
          : { phase, endsAtSeconds: 0.8 };
      const snapshot = createRenderSnapshot({
        playerX: 720,
        joystick: null,
        enemies: [
          {
            id: 1,
            phase: "active",
            x: 870,
            y: 200,
            collisionRadius: 24,
            bossAction: getBossActionTelegraph(
              boss,
              0,
              PROTOTYPE_WORLD.bounds,
            )!,
          },
        ],
      });
      const before = structuredClone(snapshot);
      renderer.render(snapshot);
      const labels = {
        approach: "APPROACH",
        "wind-up": "WIND-UP 0.8s",
        charge: "CHARGE",
        recovery: "RECOVER 0.8s",
      };
      expect(context.fillText).toHaveBeenCalledWith(labels[phase], 286, 156);
      if (phase === "wind-up" || phase === "charge") {
        // The domain clips the corridor at the actual world wall.
        expect(context.lineTo).toHaveBeenCalledWith(876, 224);
        expect(context.lineTo).toHaveBeenCalledWith(876, 200);
        expect(context.arc).toHaveBeenCalledWith(
          876,
          200,
          24,
          Math.PI / 2,
          -Math.PI / 2,
          true,
        );
      }
      if (phase === "wind-up")
        expect(context.arc).toHaveBeenCalledWith(870, 200, 12, 0, Math.PI * 2);
      if (phase === "charge") expect(lineWidths).toContain(4);
      if (phase === "recovery")
        expect(context.moveTo).toHaveBeenCalledWith(860, 195);
      expect(globalAlphas).toEqual([]);
      const calls = vi.mocked(context.fillText).mock.calls.length;
      renderer.resize(240, 320, 2);
      renderer.setTheme(initialTheme);
      expect(context.fillText).toHaveBeenCalledTimes(calls * 3);
      expect(strokeStyles).toContain("effect");
      expect(snapshot).toEqual(before);
      renderer.destroy();
    },
  );

  it.each([
    ["320 × 480 short portrait", 160, 284],
    ["640 × 360 short landscape", 608, 192],
  ])("moves the charger label above the joystick at %s", (_, width, height) => {
    const { canvas, container, context } = createCanvas(width, height);
    const renderer = new CanvasGameRenderer({
      canvas,
      viewport: container,
      theme: initialTheme,
    });
    const view = renderer.readLogicalViewSize()!;
    const scale = Math.min(width / view.width, height / view.height);
    const baseRadius = 52 / scale;
    const centerX = 72 / scale;
    const centerY = view.height - 72 / scale;
    let labelFont = "";
    vi.mocked(context.fillText).mockImplementation((label) => {
      if (label === "WIND-UP 0.8s") labelFont = context.font;
    });
    const snapshot = createRenderSnapshot();
    const windUp = {
      id: 1,
      phase: "active" as const,
      x: snapshot.playerX - view.width / 2 + centerX,
      y: snapshot.playerY - view.height / 2 + centerY + 44,
      collisionRadius: 24,
      bossAction: { phase: "wind-up" as const, secondsRemaining: 0.8 },
    };
    renderer.render({
      ...snapshot,
      enemies: [windUp],
      joystick: {
        active: true,
        centerX,
        centerY,
        baseRadius,
        knobX: centerX,
        knobY: centerY,
        knobRadius: 22 / scale,
      },
    });

    const labelScale = Math.max(1, 1 / scale);
    const label = vi
      .mocked(context.fillRect)
      .mock.calls.find(
        ([, , , plateHeight]) => plateHeight === 18 * labelScale,
      );
    expect(label).toBeDefined();
    const [, labelY, , labelHeight] = label!;
    expect((centerY - baseRadius - labelY - labelHeight) * scale).toBeCloseTo(
      4,
    );
    expect(labelFont).toBe(`700 ${12 * labelScale}px sans-serif`);
    expect(context.fillText).toHaveBeenCalledWith(
      "WIND-UP 0.8s",
      expect.any(Number),
      labelY + 2 * labelScale,
    );
    renderer.destroy();
  });

  it("lifts the charger label on control-overlay resize without measuring during frames", () => {
    vi.stubGlobal("ResizeObserver", ResizeObserverMock);
    const { canvas, container, context } = createCanvas(180, 320);
    const measureCanvas = vi.fn(() => ({
      left: 20,
      top: 40,
      right: 200,
      bottom: 360,
    }));
    let overlayTop = 300;
    const measureOverlay = vi.fn(() => ({
      left: 110,
      top: overlayTop,
      right: 196,
      bottom: 356,
    }));
    Object.assign(canvas, { getBoundingClientRect: measureCanvas });
    const controlOverlay = {
      getBoundingClientRect: measureOverlay,
    } as unknown as HTMLElement;
    const renderer = new CanvasGameRenderer({
      canvas,
      viewport: container,
      controlOverlay,
      theme: initialTheme,
    });
    const snapshot = createRenderSnapshot({
      joystick: null,
      enemies: [
        {
          id: 1,
          phase: "active",
          x: 280,
          y: 588,
          collisionRadius: 24,
          bossAction: { phase: "wind-up", secondsRemaining: 0.8 },
        },
      ],
    });

    renderer.render(snapshot);
    renderer.render(snapshot);
    expect(context.fillText).toHaveBeenCalledWith("WIND-UP 0.8s", 214, 480);
    expect(context.fillRect).toHaveBeenCalledWith(70, 476, 288, 36);
    expect(measureCanvas).toHaveBeenCalledOnce();
    expect(measureOverlay).toHaveBeenCalledOnce();

    const observer = resizeObservers[0]!;
    expect(observer.observe).toHaveBeenNthCalledWith(1, container);
    expect(observer.observe).toHaveBeenNthCalledWith(2, controlOverlay, {
      box: "border-box",
    });
    overlayTop = 280;
    observer.emit(86, 76, controlOverlay);
    expect(context.fillText).toHaveBeenCalledWith("WIND-UP 0.8s", 214, 440);
    expect(context.fillRect).toHaveBeenCalledWith(70, 436, 288, 36);
    expect(measureOverlay).toHaveBeenCalledTimes(2);

    renderer.destroy();
    observer.emit(86, 76, controlOverlay);
    expect(observer.disconnect).toHaveBeenCalledOnce();
    expect(measureOverlay).toHaveBeenCalledTimes(2);
  });

  it("preserves the open corner and clears both controls along a bottom entry lane", () => {
    vi.stubGlobal("ResizeObserver", ResizeObserverMock);
    const { canvas, container, context } = createCanvas(360, 640);
    Object.assign(canvas, {
      getBoundingClientRect: () => ({
        left: 0,
        top: 0,
        right: 360,
        bottom: 640,
      }),
    });
    const weapons = {
      getBoundingClientRect: () => ({
        left: 286,
        top: 475,
        right: 352,
        bottom: 574,
      }),
    } as HTMLElement;
    const dash = {
      getBoundingClientRect: () => ({
        left: 224,
        top: 574,
        right: 352,
        bottom: 632,
      }),
    } as HTMLElement;
    const renderer = new CanvasGameRenderer({
      canvas,
      viewport: container,
      theme: initialTheme,
      controlOverlay: [weapons, dash] as const,
    });
    expect(
      resizeObservers[0]?.observe.mock.calls.map(([target]) => target),
    ).toEqual([container, weapons, dash]);
    renderer.render(
      createRenderSnapshot({
        joystick: null,
        enemies: [
          {
            id: 1,
            phase: "active",
            x: 190,
            y: 570,
            collisionRadius: 24,
            bossAction: { phase: "wind-up", secondsRemaining: 0.8 },
          },
        ],
      }),
    );
    expect(context.fillRect).toHaveBeenCalledWith(118, 524, 144, 18);
    expect(context.fillText).toHaveBeenCalledWith("WIND-UP 0.8s", 190, 526);

    renderer.render(
      createRenderSnapshot({
        joystick: null,
        enemies: [
          {
            id: 1,
            phase: "entering",
            x: 315,
            y: 680,
            collisionRadius: 24,
            entryWarning: "boss",
            bossEntrySide: "bottom",
          },
        ],
      }),
    );
    expect(context.moveTo).toHaveBeenCalledWith(312, 469.5);
    expect(context.lineTo).toHaveBeenCalledWith(300, 461.5);
    renderer.destroy();
  });

  it("removes action warnings when the boss dies or disappears", () => {
    const { canvas, container, context } = createCanvas(360, 640);
    const renderer = new CanvasGameRenderer(
      { canvas, viewport: container, theme: initialTheme },
      1,
    );
    const staleAction = { phase: "wind-up" as const, secondsRemaining: 0.8 };
    renderer.render(
      createRenderSnapshot({
        enemies: [
          {
            id: 1,
            phase: "dying",
            x: 180,
            y: 160,
            collisionRadius: 24,
            bossAction: staleAction,
          },
        ],
      }),
    );
    expect(context.fillText).not.toHaveBeenCalledWith(
      "WIND-UP 0.8s",
      expect.anything(),
      expect.anything(),
    );
    renderer.render(createRenderSnapshot());
    expect(context.fillText).not.toHaveBeenCalledWith(
      "WIND-UP 0.8s",
      expect.anything(),
      expect.anything(),
    );
    renderer.destroy();
  });

  it("renders a static boss label and double chevron while entry is partially visible", () => {
    const { canvas, container, context } = createCanvas(360, 640);
    const renderer = new CanvasGameRenderer(
      { canvas, viewport: container, theme: initialTheme },
      1,
    );
    renderer.render(
      createRenderSnapshot({
        enemies: [
          {
            id: 1,
            phase: "entering",
            x: 180,
            y: 0,
            collisionRadius: 24,
            entryWarning: "boss",
          },
        ],
      }),
    );
    expect(context.fillText).toHaveBeenCalledWith("BOSS INCOMING", 180, 30);
    expect(context.fillText).toHaveBeenCalledWith(
      "Move clear of the entry lane",
      180,
      49,
    );
    expect(context.moveTo).toHaveBeenCalledWith(168, 6);
    expect(context.moveTo).toHaveBeenCalledWith(168, 16);
    expect(context.lineTo).toHaveBeenCalledWith(180, 14);
    expect(context.lineTo).toHaveBeenCalledWith(180, 24);
    vi.mocked(context.fillText).mockClear();
    renderer.render(
      createRenderSnapshot({
        enemies: [
          { id: 1, phase: "active", x: 180, y: 24, collisionRadius: 24 },
        ],
      }),
    );
    expect(context.fillText).not.toHaveBeenCalledWith("BOSS INCOMING", 180, 30);
    renderer.destroy();
  });

  it.each([
    ["right", 390, 600, 214.5, 548, 206.5, 560],
    ["bottom", 315, 680, 312, 514.5, 300, 506.5],
  ] as const)(
    "keeps the %s boss entry chevron clear of the overlay on its existing lane",
    (bossEntrySide, x, y, startX, startY, tipX, tipY) => {
      const { canvas, container, context } = createCanvas(360, 640);
      Object.assign(canvas, {
        getBoundingClientRect: () => ({
          left: 20,
          top: 40,
          right: 380,
          bottom: 680,
        }),
      });
      const controlOverlay = {
        getBoundingClientRect: () => ({
          left: 240,
          top: 560,
          right: 376,
          bottom: 676,
        }),
      } as HTMLElement;
      const renderer = new CanvasGameRenderer({
        canvas,
        viewport: container,
        controlOverlay,
        theme: initialTheme,
      });
      renderer.render(
        createRenderSnapshot({
          joystick: null,
          enemies: [
            {
              id: 1,
              phase: "entering",
              x,
              y,
              collisionRadius: 24,
              entryWarning: "boss",
              bossEntrySide,
            },
          ],
        }),
      );

      expect(context.moveTo).toHaveBeenCalledWith(startX, startY);
      expect(context.lineTo).toHaveBeenCalledWith(tipX, tipY);
      expect(context.fillText).toHaveBeenCalledWith("BOSS INCOMING", 180, 30);
      expect(context.fillText).toHaveBeenCalledWith(
        "Move clear of the entry lane",
        180,
        49,
      );
      renderer.destroy();
    },
  );

  it("points along the accepted lane when the boss is visible on the right", () => {
    const { canvas, container, context } = createCanvas(360, 640);
    const renderer = new CanvasGameRenderer({
      canvas,
      viewport: container,
      theme: initialTheme,
    });

    renderer.render(
      createRenderSnapshot({
        enemies: [
          {
            id: 1,
            phase: "entering",
            x: 360,
            y: 320,
            collisionRadius: 24,
            entryWarning: "boss",
            bossEntrySide: "right",
          },
        ],
      }),
    );

    expect(context.moveTo).toHaveBeenCalledWith(354, 308);
    expect(context.moveTo).toHaveBeenCalledWith(344, 308);
    expect(context.lineTo).toHaveBeenCalledWith(346, 320);
    expect(context.lineTo).toHaveBeenCalledWith(336, 320);
    expect(context.fillText).toHaveBeenCalledWith(
      "Move clear of the entry lane",
      180,
      49,
    );
    renderer.destroy();
  });

  it("initializes a centered DPR-aware canvas in logical coordinates", () => {
    const { canvas, container, context, fillStyles } = createCanvas(390, 844);
    Object.defineProperties(canvas, {
      clientHeight: { value: 540 },
      clientWidth: { value: 960 },
    });
    const renderer = new CanvasGameRenderer(
      { canvas, viewport: container, theme: initialTheme },
      2,
    );
    renderer.render(createRenderSnapshot());

    expect(renderer.mountedCanvas).toBe(canvas);
    expect(renderer.currentTheme).toBe(initialTheme);
    expect(canvas.style.display).toBe("block");
    expect(canvas.style.position).toBe("absolute");
    expect(canvas.style.left).toBe("0px");
    expect(canvas.style.top).toBe("0px");
    expect(Number.parseFloat(canvas.style.width)).toBeCloseTo(390);
    expect(Number.parseFloat(canvas.style.height)).toBeCloseTo(
      640 * (390 / 360),
    );
    expect(canvas.style.margin).toBe("0px");
    const verticalOffset = Number.parseFloat(
      canvas.style.transform.replace("translate(0px, ", ""),
    );
    expect(verticalOffset).toBeCloseTo((844 - 640 * (390 / 360)) / 2);
    expect(canvas.width).toBe(780);
    expect(canvas.height).toBe(1387);
    expect(context.setTransform).toHaveBeenCalledWith(
      780 / 360,
      0,
      0,
      1387 / 640,
      0,
      0,
    );
    expect(fillStyles).toEqual([
      initialTheme.colors.background,
      initialTheme.colors.effect,
      initialTheme.colors.background,
      initialTheme.colors.effect,
      initialTheme.colors.player,
      initialTheme.colors.effect,
      initialTheme.colors.player,
      initialTheme.colors.effect,
    ]);
    expect(context.fillRect).toHaveBeenCalledWith(0, 0, 360, 640);
    expect(context.strokeStyle).toBe(initialTheme.colors.effect);
    expect(context.lineWidth).toBe(1);
    expect(context.strokeRect).toHaveBeenCalledWith(-540, -400, 1440, 1440);
    expect(context.beginPath).toHaveBeenCalledTimes(5);
    expect(context.arc).toHaveBeenNthCalledWith(
      1,
      180,
      320,
      12,
      0,
      Math.PI * 2,
    );
    expect(context.arc).toHaveBeenNthCalledWith(2, 72, 568, 52, 0, Math.PI * 2);
    expect(context.arc).toHaveBeenNthCalledWith(3, 72, 568, 22, 0, Math.PI * 2);
    expect(context.fill).toHaveBeenCalledTimes(3);
  });

  it("draws the player at its runtime position and configured radius", () => {
    const { canvas, container, context } = createCanvas(360, 640);
    const renderer = new CanvasGameRenderer({
      canvas,
      viewport: container,
      theme: initialTheme,
    });

    renderer.render(
      createRenderSnapshot({
        playerX: 247,
        playerY: 193,
        playerCollisionRadius: 9,
        joystick: null,
      }),
    );

    expect(context.arc).toHaveBeenLastCalledWith(247, 193, 9, 0, Math.PI * 2);
  });

  it("draws the committed knife sector under the camera transform after pan and resize", () => {
    const { canvas, container, context, strokeStyles } = createCanvas(360, 640);
    const renderer = new CanvasGameRenderer({
      canvas,
      viewport: container,
      theme: initialTheme,
    });
    const snapshot = createRenderSnapshot({
      joystick: null,
      knifeSweep: {
        origin: { x: 181, y: 322 },
        facing: { x: 0, y: -1 },
        radius: 48,
        halfAngleRadians: Math.PI / 3,
      },
    });

    function expectCommittedSector(translateX: number, translateY: number) {
      expect(context.translate).toHaveBeenCalledExactlyOnceWith(
        translateX,
        translateY,
      );
      expect(context.moveTo).toHaveBeenCalledExactlyOnceWith(181, 322);
      expect(context.arc).toHaveBeenNthCalledWith(
        1,
        181,
        322,
        48,
        -Math.PI / 2 - Math.PI / 3,
        -Math.PI / 2 + Math.PI / 3,
      );
      expect(context.closePath).toHaveBeenCalledOnce();
      expect(context.stroke).toHaveBeenCalledOnce();
      expect(strokeStyles.at(-1)).toBe(initialTheme.colors.effect);
      const translateOrder = vi.mocked(context.translate).mock
        .invocationCallOrder[0]!;
      const sectorOrder = vi.mocked(context.arc).mock.invocationCallOrder[0]!;
      const strokeOrder = vi.mocked(context.stroke).mock
        .invocationCallOrder[0]!;
      const restoreOrder = vi.mocked(context.restore).mock
        .invocationCallOrder[0]!;
      expect(translateOrder).toBeLessThan(sectorOrder);
      expect(sectorOrder).toBeLessThan(strokeOrder);
      expect(strokeOrder).toBeLessThan(restoreOrder);
    }

    vi.clearAllMocks();
    renderer.render(snapshot);
    expectCommittedSector(-0, -0);

    vi.clearAllMocks();
    renderer.render({ ...snapshot, playerX: 218 });
    expectCommittedSector(-38, -0);

    vi.clearAllMocks();
    renderer.resize(640, 360, 1);
    expectCommittedSector(102, -140);
  });

  it("shows the initial Dash direction alongside the separate knife marker", () => {
    const { canvas, container, context, strokeStyles } = createCanvas(360, 640);
    const renderer = new CanvasGameRenderer({
      canvas,
      viewport: container,
      theme: initialTheme,
    });

    renderer.render(
      createRenderSnapshot({
        phase: "idle",
        joystick: null,
        dashFacing: { x: 1, y: 0 },
        knifeFacing: { x: 0, y: -1 },
      }),
    );

    expect(context.moveTo).toHaveBeenNthCalledWith(1, 180, 323);
    expect(context.lineTo).toHaveBeenNthCalledWith(1, 186, 320);
    expect(context.lineTo).toHaveBeenNthCalledWith(2, 180, 317);
    expect(context.moveTo).toHaveBeenNthCalledWith(2, 180, 305);
    expect(context.lineTo).toHaveBeenNthCalledWith(3, 180, 299);
    expect(strokeStyles).toContain(initialTheme.colors.background);
    expect(context.stroke).toHaveBeenCalledTimes(2);
  });

  it("shows a right-facing knife marker before the first swing", () => {
    const { canvas, container, context } = createCanvas(360, 640);
    const renderer = new CanvasGameRenderer({
      canvas,
      viewport: container,
      theme: initialTheme,
    });

    renderer.render(
      createRenderSnapshot({
        joystick: null,
        knifeFacing: { x: 1, y: 0 },
      }),
    );

    expect(context.arc).toHaveBeenCalledExactlyOnceWith(
      180,
      320,
      12,
      0,
      Math.PI * 2,
    );
    expect(context.moveTo).toHaveBeenCalledExactlyOnceWith(195, 320);
    expect(context.lineTo).toHaveBeenCalledExactlyOnceWith(201, 320);
    expect(context.stroke).toHaveBeenCalledOnce();
  });

  it("translates stable landmarks and actors together before restoring the fixed HUD", () => {
    const { canvas, container, context } = createCanvas(360, 640);
    const renderer = new CanvasGameRenderer({
      canvas,
      viewport: container,
      theme: initialTheme,
    });

    for (const playerX of [180, 218]) {
      vi.clearAllMocks();
      renderer.render(createRenderSnapshot({ playerX, killCount: 7 }));

      expect(context.rect).toHaveBeenCalledWith(0, 0, 360, 640);
      expect(context.clip).toHaveBeenCalledOnce();
      expect(context.translate).toHaveBeenCalledWith(-(playerX - 180), -0);
      expect(context.fillRect).toHaveBeenCalledWith(96, 112, 9, 1);
      expect(context.arc).toHaveBeenNthCalledWith(
        1,
        playerX,
        320,
        12,
        0,
        Math.PI * 2,
      );
      expect(context.arc).toHaveBeenNthCalledWith(
        2,
        72,
        568,
        52,
        0,
        Math.PI * 2,
      );
      expect(context.fillText).toHaveBeenCalledWith("Kills: 7", 350, 10);
      const restoreOrder = vi.mocked(context.restore).mock
        .invocationCallOrder[0]!;
      const [playerDraw, joystickDraw] = vi.mocked(context.arc).mock
        .invocationCallOrder;
      expect(playerDraw).toBeLessThan(restoreOrder);
      expect(joystickDraw).toBeGreaterThan(restoreOrder);
      expect(
        vi.mocked(context.fillText).mock.invocationCallOrder[0],
      ).toBeGreaterThan(restoreOrder);
    }
  });

  it("draws the selected reach around the player behind the charger cue", () => {
    const { canvas, container, context, globalAlphas, strokeStyles } =
      createCanvas(360, 640);
    const renderer = new CanvasGameRenderer({
      canvas,
      viewport: container,
      theme: initialTheme,
    });
    const boss = createChargerBossState(1, { x: 300, y: 320 });
    boss.phase = "active";
    boss.action = {
      phase: "charge",
      endsAtSeconds: 0.8,
      direction: { x: 1, y: 0 },
    };
    const enemies = [
      {
        id: boss.id,
        phase: boss.phase,
        x: boss.position.x,
        y: boss.position.y,
        collisionRadius: boss.collisionRadius,
        bossAction: getBossActionTelegraph(boss, 0, PROTOTYPE_WORLD.bounds)!,
      },
    ] as const;

    for (const [playerX, playerY, reachUnits] of [
      [180, 320, 134.4],
      [218, 350, 48],
      [218, 350, 67.2],
    ] as const) {
      vi.clearAllMocks();
      globalAlphas.length = 0;
      strokeStyles.length = 0;
      renderer.render(
        createRenderSnapshot({
          playerX,
          playerY,
          enemies,
          joystick: null,
          weaponReachUnits: reachUnits,
        }),
      );

      expect(context.translate).toHaveBeenCalledWith(
        -(playerX - 180),
        -(playerY - 320),
      );
      expect(context.arc).toHaveBeenNthCalledWith(
        1,
        playerX,
        playerY,
        reachUnits,
        0,
        Math.PI * 2,
      );
      expect(globalAlphas).toEqual([0.2]);
      expect(strokeStyles[1]).toBe(initialTheme.colors.effect);
      const clip = vi.mocked(context.clip).mock.invocationCallOrder[0]!;
      const translate = vi.mocked(context.translate).mock
        .invocationCallOrder[0]!;
      const [rangeStroke, chargerStroke] = vi.mocked(context.stroke).mock
        .invocationCallOrder;
      const rangeRestore = vi.mocked(context.restore).mock
        .invocationCallOrder[0]!;
      expect(clip).toBeLessThan(translate);
      expect(translate).toBeLessThan(rangeStroke!);
      expect(rangeStroke).toBeLessThan(rangeRestore);
      expect(rangeRestore).toBeLessThan(chargerStroke!);
    }

    vi.clearAllMocks();
    renderer.render(createRenderSnapshot({ joystick: null }));
    expect(context.arc).toHaveBeenCalledExactlyOnceWith(
      180,
      320,
      12,
      0,
      Math.PI * 2,
    );
    expect(context.stroke).not.toHaveBeenCalled();
  });

  it("shows a readable legal corner and inert outside backdrop with the player centered", () => {
    const { canvas, container, context, globalAlphas } = createCanvas(360, 640);
    const renderer = new CanvasGameRenderer({
      canvas,
      viewport: container,
      theme: initialTheme,
    });
    renderer.render(
      createRenderSnapshot({ playerX: -528, playerY: -388, joystick: null }),
    );

    expect(context.translate).toHaveBeenLastCalledWith(708, 708);
    expect(context.fillRect).toHaveBeenCalledWith(-708, -708, 360, 640);
    expect(context.fillRect).toHaveBeenCalledWith(-540, -400, 1440, 1440);
    expect(context.strokeRect).toHaveBeenCalledWith(-540, -400, 1440, 1440);
    expect(context.arc).toHaveBeenCalledExactlyOnceWith(
      -528,
      -388,
      12,
      0,
      Math.PI * 2,
    );
    expect(globalAlphas).toEqual([0.1, 1]);
  });

  it("draws a static effect-colored ring while the player is invulnerable", () => {
    const { canvas, container, context, lineWidths, strokeStyles } =
      createCanvas(360, 640);
    const renderer = new CanvasGameRenderer({
      canvas,
      viewport: container,
      theme: initialTheme,
    });

    renderer.render(
      createRenderSnapshot({
        playerX: 247,
        playerY: 193,
        playerCollisionRadius: 9,
        isPlayerInvulnerable: true,
        joystick: null,
      }),
    );

    expect(context.arc).toHaveBeenNthCalledWith(1, 247, 193, 9, 0, Math.PI * 2);
    expect(context.arc).toHaveBeenNthCalledWith(
      2,
      247,
      193,
      13,
      0,
      Math.PI * 2,
    );
    expect(strokeStyles.at(-1)).toBe(initialTheme.colors.effect);
    expect(lineWidths).toContain(2);
    expect(context.stroke).toHaveBeenCalledOnce();
  });

  it("draws the kill count in the top-right corner", () => {
    const { canvas, container, context } = createCanvas(360, 640);
    const renderer = new CanvasGameRenderer({
      canvas,
      viewport: container,
      theme: initialTheme,
    });

    renderer.render(
      createRenderSnapshot({
        killCount: 7,
        joystick: null,
      }),
    );

    expect(context.fillStyle).toBe(initialTheme.colors.effect);
    expect(context.font).toBe("600 12px sans-serif");
    expect(context.textAlign).toBe("right");
    expect(context.textBaseline).toBe("top");
    expect(context.fillText).toHaveBeenCalledWith("Kills: 7", 350, 10);
  });

  it("draws current health as a clamped geometric bar", () => {
    const { canvas, container, context, fillStyles, strokeStyles } =
      createCanvas(360, 640);
    const renderer = new CanvasGameRenderer({
      canvas,
      viewport: container,
      theme: initialTheme,
    });

    renderer.render(
      createRenderSnapshot({
        playerCurrentHealth: 2,
        playerMaximumHealth: 3,
        joystick: null,
      }),
    );

    expect(context.strokeRect).toHaveBeenLastCalledWith(10.5, 10.5, 83, 7);
    expect(context.fillRect).toHaveBeenLastCalledWith(11, 11, (82 * 2) / 3, 6);
    expect(strokeStyles.at(-1)).toBe(initialTheme.colors.effect);
    expect(fillStyles).toContain(initialTheme.colors.player);
  });

  it.each(["won", "lost"] as const)(
    "draws and redraws a static centered %s terminal marker",
    (outcome) => {
      const { canvas, container, context } = createCanvas(360, 640);
      const renderer = new CanvasGameRenderer({
        canvas,
        viewport: container,
        theme: initialTheme,
      });

      renderer.render(
        createRenderSnapshot({
          phase: outcome,
          joystick: null,
        }),
      );

      expect(context.fillStyle).toBe(initialTheme.colors.effect);
      expect(context.font).toBe("700 32px sans-serif");
      expect(context.textAlign).toBe("center");
      expect(context.textBaseline).toBe("middle");
      expect(context.fillText).toHaveBeenLastCalledWith(
        outcome.toUpperCase(),
        180,
        320,
      );
      renderer.resize(240, 320, 2);
      renderer.setTheme(initialTheme);
      const size = calculateLogicalViewSize(PROTOTYPE_WORLD.view, 240 / 320);
      expect(context.fillText).toHaveBeenLastCalledWith(
        outcome.toUpperCase(),
        size.width / 2,
        size.height / 2,
      );
      renderer.destroy();
    },
  );

  it("draws smaller shotgun pellets alongside gun shots after the player", () => {
    const { canvas, container, context, fillStyles } = createCanvas(360, 640);
    const renderer = new CanvasGameRenderer({
      canvas,
      viewport: container,
      theme: initialTheme,
    });

    renderer.render(
      createRenderSnapshot({
        projectiles: [
          { id: 7, x: 210, y: 300, weaponKind: "gun" },
          { id: 8, x: 220, y: 310, weaponKind: "shotgun" },
        ],
        joystick: null,
      }),
    );

    expect(fillStyles.slice(-4)).toEqual([
      initialTheme.colors.player,
      initialTheme.colors.projectile,
      initialTheme.colors.player,
      initialTheme.colors.effect,
    ]);
    expect(context.arc).toHaveBeenNthCalledWith(
      1,
      180,
      320,
      12,
      0,
      Math.PI * 2,
    );
    expect(context.arc).toHaveBeenNthCalledWith(
      2,
      210,
      300,
      2.4,
      0,
      Math.PI * 2,
    );
    expect(context.arc).toHaveBeenNthCalledWith(
      3,
      220,
      310,
      1.2,
      0,
      Math.PI * 2,
    );
    expect(context.fill).toHaveBeenCalledTimes(3);
  });

  it("draws an inward border warning instead of an entering enemy shape", () => {
    const { canvas, container, context } = createCanvas(360, 640);
    const renderer = new CanvasGameRenderer({
      canvas,
      viewport: container,
      theme: initialTheme,
    });

    renderer.render(
      createRenderSnapshot({
        enemies: [
          {
            id: 1,
            phase: "entering",
            x: 180,
            y: -66,
            collisionRadius: 12,
          },
        ],
        joystick: null,
      }),
    );

    expect(context.moveTo).toHaveBeenCalledWith(174, 2);
    expect(context.lineTo).toHaveBeenNthCalledWith(1, 186, 2);
    expect(context.lineTo).toHaveBeenNthCalledWith(2, 180, 12);
    expect(context.closePath).toHaveBeenCalledOnce();
    expect(context.stroke).not.toHaveBeenCalled();
    expect(context.arc).toHaveBeenCalledOnce();
    expect(context.fill).toHaveBeenCalledTimes(2);
  });

  it("moves the warning from the view edge to a visible harmless entrant", () => {
    const { canvas, container, context } = createCanvas(360, 640);
    const renderer = new CanvasGameRenderer({
      canvas,
      viewport: container,
      theme: initialTheme,
    });
    const snapshot = createRenderSnapshot({
      playerY: 400,
      enemies: [
        { id: 1, phase: "entering", x: 180, y: 10, collisionRadius: 12 },
      ],
      joystick: null,
    });

    renderer.render(snapshot);

    expect(context.moveTo).toHaveBeenCalledWith(174, 2);
    expect(context.lineTo).toHaveBeenCalledWith(180, 12);
    expect(context.arc).toHaveBeenCalledOnce();
    vi.clearAllMocks();

    renderer.render({ ...snapshot, playerY: 310 });

    expect(context.arc).toHaveBeenNthCalledWith(
      1,
      180,
      310,
      12,
      0,
      Math.PI * 2,
    );
    expect(context.arc).toHaveBeenNthCalledWith(2, 180, 20, 12, 0, Math.PI * 2);
    expect(context.moveTo).not.toHaveBeenCalled();
    expect(context.stroke).toHaveBeenCalledOnce();
    expect(context.fill).toHaveBeenCalledOnce();
  });

  it.each(["entering", "active"] as const)(
    "shows one outward cue for the last %s enemy until resize reveals it",
    (phase) => {
      const { canvas, container, context } = createCanvas(360, 640);
      const renderer = new CanvasGameRenderer({
        canvas,
        viewport: container,
        theme: initialTheme,
      });
      const snapshot = createRenderSnapshot({
        lastNormalEnemyId: 7,
        enemies: [{ id: 7, phase, x: 480, y: 320, collisionRadius: 12 }],
        joystick: null,
      });
      const before = structuredClone(snapshot);

      renderer.render(snapshot);

      expect(context.moveTo).toHaveBeenCalledWith(348, 314);
      expect(context.lineTo).toHaveBeenCalledWith(358, 320);
      expect(context.lineTo).not.toHaveBeenCalledWith(348, 320);
      expect(context.closePath).toHaveBeenCalledTimes(
        phase === "active" ? 2 : 1,
      );
      expect(context.fillText).toHaveBeenCalledWith("Last enemy", 307, 320);
      vi.clearAllMocks();

      renderer.resize(640, 360, 1);

      expect(context.fillText).not.toHaveBeenCalledWith(
        "Last enemy",
        expect.anything(),
        expect.anything(),
      );
      expect(snapshot).toEqual(before);
      renderer.destroy();
    },
  );

  it("draws a partially entered active enemy as a diamond without a warning", () => {
    const { canvas, container, context } = createCanvas(360, 640);
    const renderer = new CanvasGameRenderer({
      canvas,
      viewport: container,
      theme: initialTheme,
    });

    renderer.render(
      createRenderSnapshot({
        enemies: [
          {
            id: 1,
            phase: "active",
            x: -11,
            y: 320,
            collisionRadius: 12,
          },
        ],
        joystick: null,
      }),
    );

    expect(context.moveTo).toHaveBeenCalledWith(-11, 308);
    expect(context.lineTo).toHaveBeenNthCalledWith(1, 1, 320);
    expect(context.lineTo).toHaveBeenNthCalledWith(2, -11, 332);
    expect(context.lineTo).toHaveBeenNthCalledWith(3, -23, 320);
    expect(context.stroke).toHaveBeenCalledOnce();
    expect(context.fill).toHaveBeenCalledOnce();
    expect(context.arc).toHaveBeenCalledWith(180, 320, 12, 0, Math.PI * 2);
    expect(vi.mocked(context.moveTo).mock.invocationCallOrder[0]!).toBeLessThan(
      vi.mocked(context.arc).mock.invocationCallOrder[0]!,
    );
  });

  it("draws a dying enemy as a static effect-colored cross", () => {
    const { canvas, container, context, strokeStyles } = createCanvas(360, 640);
    const renderer = new CanvasGameRenderer({
      canvas,
      viewport: container,
      theme: initialTheme,
    });

    renderer.render(
      createRenderSnapshot({
        enemies: [
          {
            id: 1,
            phase: "dying",
            x: 120,
            y: 200,
            collisionRadius: 12,
          },
        ],
        joystick: null,
      }),
    );

    expect(strokeStyles.at(-1)).toBe(initialTheme.colors.effect);
    expect(context.moveTo).toHaveBeenNthCalledWith(1, 108, 188);
    expect(context.lineTo).toHaveBeenNthCalledWith(1, 132, 212);
    expect(context.moveTo).toHaveBeenNthCalledWith(2, 132, 188);
    expect(context.lineTo).toHaveBeenNthCalledWith(2, 108, 212);
    expect(context.closePath).not.toHaveBeenCalled();
    expect(context.stroke).toHaveBeenCalledOnce();
  });

  it.each([
    [false, 72, 568, [0.18, 0.35, 1]],
    [true, 105, 544, [0.3, 0.7, 1]],
  ] as const)(
    "draws the joystick base and knob for active=%s",
    (active, knobX, knobY, expectedAlphas) => {
      const { canvas, container, context, globalAlphas } = createCanvas(
        360,
        640,
      );
      const renderer = new CanvasGameRenderer({
        canvas,
        viewport: container,
        theme: initialTheme,
      });

      renderer.render(
        createRenderSnapshot({
          joystick: {
            active,
            centerX: 72,
            centerY: 568,
            baseRadius: 52,
            knobX,
            knobY,
            knobRadius: 22,
          },
        }),
      );

      expect(context.arc).toHaveBeenNthCalledWith(
        2,
        72,
        568,
        52,
        0,
        Math.PI * 2,
      );
      expect(context.arc).toHaveBeenNthCalledWith(
        3,
        knobX,
        knobY,
        22,
        0,
        Math.PI * 2,
      );
      expect(globalAlphas).toEqual(expectedAlphas);
      expect(context.globalAlpha).toBe(1);
    },
  );

  it("applies the desktop display and DPR caps without stretching", () => {
    const { canvas, container, context } = createCanvas(2560, 1440);
    const renderer = new CanvasGameRenderer(
      { canvas, viewport: container, theme: initialTheme },
      3,
    );

    expect(Number.parseFloat(canvas.style.width)).toBe(1920);
    expect(Number.parseFloat(canvas.style.height)).toBe(1080);
    expect(canvas.style.margin).toBe("0px");
    expect(canvas.style.transform).toBe("translate(320px, 180px)");
    expect(canvas.width).toBe(3840);
    expect(canvas.height).toBe(2160);
    expect(context.setTransform).toHaveBeenCalledWith(6, 0, 0, 6, 0, 0);

    renderer.destroy();
  });

  it("redraws with host theme changes", () => {
    const { canvas, container, context, fillStyles } = createCanvas(360, 640);
    const renderer = new CanvasGameRenderer({
      canvas,
      viewport: container,
      theme: initialTheme,
    });
    renderer.render(
      createRenderSnapshot({
        playerX: 244,
        playerY: 171,
        joystick: null,
      }),
    );
    const replacementTheme: GameTheme = {
      colors: {
        ...initialTheme.colors,
        background: "replacement-background",
        effect: "replacement-effect",
        player: "replacement-player",
      },
    };

    renderer.setTheme(replacementTheme);

    expect(renderer.currentTheme).toBe(replacementTheme);
    expect(fillStyles.slice(-5)).toEqual([
      "replacement-background",
      "replacement-effect",
      "replacement-player",
      "replacement-player",
      "replacement-effect",
    ]);
    expect(context.strokeStyle).toBe("replacement-effect");
    expect(context.arc).toHaveBeenLastCalledWith(244, 171, 12, 0, Math.PI * 2);
  });

  it("redraws current warnings and enemies with replacement theme roles", () => {
    const { canvas, container, fillStyles, strokeStyles } = createCanvas(
      360,
      640,
    );
    const renderer = new CanvasGameRenderer({
      canvas,
      viewport: container,
      theme: initialTheme,
    });
    renderer.render(
      createRenderSnapshot({
        enemies: [
          {
            id: 1,
            phase: "entering",
            x: 180,
            y: -66,
            collisionRadius: 12,
          },
          {
            id: 2,
            phase: "active",
            x: 120,
            y: 200,
            collisionRadius: 12,
          },
        ],
        joystick: null,
      }),
    );
    const replacementTheme: GameTheme = {
      colors: {
        ...initialTheme.colors,
        background: "replacement-background",
        effect: "replacement-effect",
        enemy: "replacement-enemy",
        player: "replacement-player",
      },
    };

    renderer.setTheme(replacementTheme);

    expect(fillStyles.slice(-6)).toEqual([
      "replacement-background",
      "replacement-effect",
      "replacement-player",
      "replacement-effect",
      "replacement-player",
      "replacement-effect",
    ]);
    expect(strokeStyles.slice(-2)).toEqual([
      "replacement-enemy",
      "replacement-effect",
    ]);
  });

  it("can recalculate the transform without changing logical coordinates", () => {
    const { canvas, container, context } = createCanvas(320, 568);
    const renderer = new CanvasGameRenderer({
      canvas,
      viewport: container,
      theme: initialTheme,
    });
    renderer.render(
      createRenderSnapshot({
        enemies: [
          {
            id: 1,
            phase: "active",
            x: 91,
            y: 447,
            collisionRadius: 9,
          },
        ],
        playerX: 91,
        playerY: 447,
        joystick: null,
      }),
    );

    renderer.resize(1920, 1080, 2);

    expect(canvas.style.width).toBe("1920px");
    expect(canvas.style.height).toBe("1080px");
    expect(canvas.style.margin).toBe("0px");
    expect(canvas.style.transform).toBe("translate(0px, 0px)");
    expect(canvas.width).toBe(3840);
    expect(canvas.height).toBe(2160);
    expect(context.setTransform).toHaveBeenLastCalledWith(6, 0, 0, 6, 0, 0);
    expect(context.fillRect).toHaveBeenCalledWith(0, 0, 640, 360);
    expect(context.translate).toHaveBeenLastCalledWith(229, -267);
    expect(context.moveTo).toHaveBeenLastCalledWith(91, 438);
    expect(context.arc).toHaveBeenLastCalledWith(91, 447, 12, 0, Math.PI * 2);
  });

  it("observes repeated container resizes without replacing game state", () => {
    vi.stubGlobal("ResizeObserver", ResizeObserverMock);
    vi.stubGlobal("window", { devicePixelRatio: 2 });
    const { canvas, container, context } = createCanvas(320, 568);
    const renderer = new CanvasGameRenderer({
      canvas,
      viewport: container,
      theme: initialTheme,
    });
    const state = createInitialRuntimeState();
    state.player.position = { x: 129, y: 411 };
    const session = new GameRuntimeSession(
      state,
      new ZeroMovementInput(),
      renderer,
      new SeededRandomSource(1),
      new SeededRandomSource(2),
    );
    const controller = new GameControllerImpl(session);
    const observer = resizeObservers[0];
    if (!observer) throw new Error("Resize observer was not created.");
    controller.start();
    session.render();

    expect(observer.observe).toHaveBeenCalledWith(container);

    observer.emit(600, 800);

    expect(Number.parseFloat(canvas.style.width)).toBeCloseTo(600);
    expect(Number.parseFloat(canvas.style.height)).toBeCloseTo(800);
    expect(canvas.style.margin).toBe("0px");
    expect(canvas.width).toBe(1200);
    expect(canvas.height).toBe(1600);
    const tablet = calculateLogicalViewSize(PROTOTYPE_WORLD.view, 600 / 800);
    expect(context.setTransform).toHaveBeenLastCalledWith(
      1200 / tablet.width,
      0,
      0,
      1600 / tablet.height,
      0,
      0,
    );

    observer.emit(1920, 1080);

    expect(canvas.style.width).toBe("1920px");
    expect(canvas.style.height).toBe("1080px");
    expect(canvas.style.margin).toBe("0px");
    expect(canvas.style.transform).toBe("translate(0px, 0px)");
    expect(canvas.width).toBe(3840);
    expect(canvas.height).toBe(2160);
    expect(context.setTransform).toHaveBeenLastCalledWith(6, 0, 0, 6, 0, 0);
    expect(context.fillRect).toHaveBeenCalledWith(0, 0, 640, 360);
    expect(context.arc).toHaveBeenLastCalledWith(129, 411, 12, 0, Math.PI * 2);
    expect(renderer.mountedCanvas).toBe(canvas);
    expect(renderer.currentTheme).toBe(initialTheme);
    expect(controller.lifecycleState).toBe("running");

    const drawsBeforeDestroy = vi.mocked(context.fillRect).mock.calls.length;
    controller.destroy();
    observer.emit(390, 844);

    expect(observer.disconnect).toHaveBeenCalledOnce();
    expect(context.fillRect).toHaveBeenCalledTimes(drawsBeforeDestroy);
  });

  it.each([1, 2, 3])(
    "repaints the cached paused pose and fitted joystick after collapse at DPR %s",
    (devicePixelRatio) => {
      vi.stubGlobal("ResizeObserver", ResizeObserverMock);
      vi.stubGlobal("window", { devicePixelRatio });
      const { canvas, container, context } = createCanvas(360, 640);
      let joystick: JoystickRenderSnapshot | null = null;
      const controls = {
        setScreenLayout: vi.fn((layout: FittedScreenLayout | null) => {
          if (!layout) {
            joystick = null;
            return;
          }
          const centerX = 72 / layout.fit.scale;
          const centerY = layout.logicalSize.height - centerX;
          joystick = {
            active: false,
            centerX,
            centerY,
            baseRadius: 52 / layout.fit.scale,
            knobX: centerX,
            knobY: centerY,
            knobRadius: 22 / layout.fit.scale,
          };
        }),
        readPresentationSnapshot: () => joystick,
      };
      const renderer = new CanvasGameRenderer(
        { canvas, viewport: container, theme: initialTheme },
        devicePixelRatio,
        PROTOTYPE_WORLD,
        controls,
      );
      const observer = resizeObservers[0]!;
      const snapshot = createRenderSnapshot({
        phase: "paused",
        simulationTimeSeconds: 2,
        playerX: 220,
        playerY: 400,
        joystick,
      });
      renderer.render(snapshot);
      observer.emit(0, 0);

      expect(controls.setScreenLayout).toHaveBeenLastCalledWith(null);
      expect(canvas.width).toBe(0);
      expect(canvas.height).toBe(0);
      vi.clearAllMocks();
      renderer.render(snapshot);
      renderer.setTheme(initialTheme);
      expect(context.fillRect).not.toHaveBeenCalled();

      observer.emit(751.125, 300.5);

      const refreshed = controls.readPresentationSnapshot()!;
      expect(Number.parseFloat(canvas.style.width)).toBeCloseTo(
        640 * (300.5 / 360),
      );
      expect(Number.parseFloat(canvas.style.height)).toBeCloseTo(300.5);
      expect(canvas.width).toBe(
        Math.round(640 * (300.5 / 360) * Math.min(devicePixelRatio, 2)),
      );
      expect(canvas.height).toBe(
        Math.round(300.5 * Math.min(devicePixelRatio, 2)),
      );
      expect(context.setTransform).toHaveBeenCalledExactlyOnceWith(
        canvas.width / 640,
        0,
        0,
        canvas.height / 360,
        0,
        0,
      );
      expect(context.translate).toHaveBeenCalledExactlyOnceWith(100, -220);
      expect(context.arc).toHaveBeenNthCalledWith(
        1,
        220,
        400,
        12,
        0,
        Math.PI * 2,
      );
      expect(context.arc).toHaveBeenNthCalledWith(
        2,
        refreshed.centerX,
        refreshed.centerY,
        refreshed.baseRadius,
        0,
        Math.PI * 2,
      );

      renderer.destroy();
      expect(controls.setScreenLayout).toHaveBeenLastCalledWith(null);
    },
  );

  it("exposes the last usable logical view during collapse until destroy", () => {
    vi.stubGlobal("ResizeObserver", ResizeObserverMock);
    const { canvas, container } = createCanvas(0, 0);
    const renderer = new CanvasGameRenderer({
      canvas,
      viewport: container,
      theme: initialTheme,
    });
    const observer = resizeObservers[0]!;

    expect(renderer.readLogicalViewSize()).toBeNull();
    observer.emit(360, 640);
    const portrait = renderer.readLogicalViewSize();
    expect(portrait).toEqual({ width: 360, height: 640 });
    observer.emit(0, 0);
    expect(renderer.readLogicalViewSize()).toBe(portrait);
    observer.emit(640, 360);
    expect(renderer.readLogicalViewSize()).toEqual({ width: 640, height: 360 });

    renderer.destroy();
    expect(renderer.readLogicalViewSize()).toBeNull();
    observer.emit(360, 640);
    expect(renderer.readLogicalViewSize()).toBeNull();
  });

  it("reuses its Canvas and observer across repeated session restarts", () => {
    vi.stubGlobal("ResizeObserver", ResizeObserverMock);
    const { canvas, container } = createCanvas(360, 640);
    const renderer = new CanvasGameRenderer({
      canvas,
      viewport: container,
      theme: initialTheme,
    });
    const session = new GameRuntimeSession(
      createInitialRuntimeState(),
      new ZeroMovementInput(),
      renderer,
      new SeededRandomSource(1),
      new SeededRandomSource(2),
    );
    const controller = new GameControllerImpl(session);
    const observer = resizeObservers[0];
    if (!observer) throw new Error("Resize observer was not created.");
    controller.start();

    controller.restart();
    controller.restart();
    controller.restart();
    session.render();

    expect(resizeObservers).toHaveLength(1);
    expect(observer.observe).toHaveBeenCalledOnce();
    expect(observer.disconnect).not.toHaveBeenCalled();
    expect(renderer.mountedCanvas).toBe(canvas);
    expect(renderer.currentTheme).toBe(initialTheme);
    expect(controller.lifecycleState).toBe("running");

    controller.destroy();
    expect(observer.disconnect).toHaveBeenCalledOnce();
  });

  it("does not accumulate observers across repeated mounts and destroys", () => {
    vi.stubGlobal("ResizeObserver", ResizeObserverMock);
    vi.stubGlobal("window", { devicePixelRatio: 2 });
    const mounts = Array.from({ length: 3 }, () => {
      const { canvas, container, context } = createCanvas(390, 844);
      const renderer = new CanvasGameRenderer({
        canvas,
        viewport: container,
        theme: initialTheme,
      });
      const observer = resizeObservers.at(-1);
      if (!observer) throw new Error("Resize observer was not created.");

      renderer.destroy();
      renderer.destroy();

      return {
        context,
        drawsAfterDestroy: vi.mocked(context.fillRect).mock.calls.length,
        observer,
      };
    });

    expect(resizeObservers).toHaveLength(3);

    for (const mount of mounts) {
      expect(mount.observer.observe).toHaveBeenCalledOnce();
      expect(mount.observer.disconnect).toHaveBeenCalledOnce();

      mount.observer.emit(600, 800);

      expect(mount.context.fillRect).toHaveBeenCalledTimes(
        mount.drawsAfterDestroy,
      );
    }
  });

  it("releases host resources and ignores later theme changes", () => {
    const { canvas, container, context } = createCanvas(360, 640);
    const renderer = new CanvasGameRenderer({
      canvas,
      viewport: container,
      theme: initialTheme,
    });
    const snapshot = createRenderSnapshot({
      enemies: [
        {
          id: 1,
          phase: "active",
          x: 100,
          y: 200,
          collisionRadius: 12,
        },
      ],
    });
    renderer.render(snapshot);
    const drawsBeforeDestroy = vi.mocked(context.fillRect).mock.calls.length;
    const enemyDrawsBeforeDestroy = vi.mocked(context.stroke).mock.calls.length;

    renderer.destroy();
    renderer.render(snapshot);
    renderer.setTheme(initialTheme);
    renderer.resize(390, 844, 2);

    expect(renderer.mountedCanvas).toBeNull();
    expect(renderer.currentTheme).toBeNull();
    expect(context.fillRect).toHaveBeenCalledTimes(drawsBeforeDestroy);
    expect(context.stroke).toHaveBeenCalledTimes(enemyDrawsBeforeDestroy);
  });
});
