import {
  expect,
  test,
  type CDPSession,
  type Locator,
  type Page,
} from "@playwright/test";
import { INITIAL_UPGRADE_DEFINITIONS } from "../../games/wave-survivor/src/domain/upgrades/index.js";
import { colors } from "../../common/generated/colors.js";
import { PROTOTYPE_WORLD } from "../../games/wave-survivor/src/domain/arena/WorldDefinition.js";
import { calculateLogicalViewSize } from "../../games/wave-survivor/src/domain/arena/WorldView.js";
import type { GameRenderSnapshot } from "../../games/wave-survivor/src/domain/GamePresentationPort.js";
import type {
  GameStatusSnapshot,
  RunResult,
  WeaponKind,
} from "../../games/wave-survivor/src/index.js";

const options = INITIAL_UPGRADE_DEFINITIONS.map(
  ({ id, title, description }) => ({
    id,
    title,
    description,
  }),
);

/** Exercise the real demo DOM with a deterministic public-contract host fixture. */
async function openDemo(
  page: Page,
  exhausted = false,
  clearImmediately = true,
  boss = false,
  startImmediately = true,
): Promise<void> {
  await page.route(/\/dist\/index\.js(?:\?|$)/, (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: `
        export function createGame({ canvas, onStatusChange, onEvent }) {
          canvas.tabIndex = 0;
          let phase = "idle";
          let waveNumber = ${exhausted || boss ? 4 : 1};
          const options = ${JSON.stringify(options)};
          const status = () => onStatusChange({ phase, waveNumber,
            currentHealth: 3, maximumHealth: 3, killCount: 4,
            selectedWeapon: "gun",
            dashReady: true,
            gunAmmo: { rounds: 10, capacity: 10, isReloading: false },
            shotgunAmmo: { rounds: 2, capacity: 2, isReloading: false } });
          status();
          canvas.addEventListener("test-result", ({ detail }) => {
            phase = detail.outcome;
            waveNumber = detail.waveReached;
            onEvent(Object.freeze({ type: "run-finished", result: Object.freeze({ ...detail }) }));
            status();
          });
          return {
            start() {
              if (phase !== "idle") return;
              phase = "playing";
              status();
              onEvent({ type: "wave-started", waveNumber });
              canvas.addEventListener("test-clear-wave", () => {
                phase = ${JSON.stringify(exhausted ? "wave-cleared" : "choosing-upgrade")};
                onEvent({ type: "wave-cleared", waveNumber });
                status();
                if (phase === "choosing-upgrade") {
                  onEvent({ type: "upgrade-choice-requested", clearedWaveNumber: waveNumber, options });
                }
              }, { once: true });
            },
            chooseUpgrade(id) {
              if (phase !== "choosing-upgrade" || !options.some(option => option.id === id)) return false;
              phase = "playing";
              waveNumber += 1;
              status();
              onEvent({ type: "wave-started", waveNumber, ${boss ? 'encounterKind: "boss"' : ""} });
              return true;
            },
            restart() {
              phase = "playing";
              waveNumber = 1;
              status();
              onEvent({ type: "wave-started", waveNumber });
            },
            pause() { if (phase === "playing") { phase = "paused"; status(); } },
            resume() { if (phase === "paused") { phase = "playing"; status(); } },
            selectWeapon() { return false; },
            requestDash() { return false; },
            setTheme() {}, destroy() {}
          };
        }
      `,
    }),
  );
  await page.goto("/");
  if (startImmediately)
    await page.getByRole("button", { name: "Start game" }).click();
  if (clearImmediately) await clearWave(page);
}

test("announces the boss after the final upgrade and restores movement focus", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce", colorScheme: "dark" });
  await openDemo(page, false, true, true);
  await page.getByRole("button", { name: /Rapid Fire/ }).click();
  await expect(page.locator("#game-announcement")).toHaveText(
    "Boss incoming. Move clear of the entry lane.",
  );
  await expect(page.locator("#game-canvas")).toBeFocused();
  await expect(page.locator("#game-upgrades")).toBeHidden();
});

async function clearWave(page: Page): Promise<void> {
  await page.locator("#game-canvas").dispatchEvent("test-clear-wave");
}

/** UI-only delivery fixture, deliberately separate from runtime completion tests. */
async function deliverMockResult(page: Page, result: RunResult): Promise<void> {
  await page.locator("#game-canvas").evaluate((canvas, result) => {
    canvas.dispatchEvent(new CustomEvent("test-result", { detail: result }));
  }, result);
}

async function setVisibility(page: Page, hidden: boolean): Promise<void> {
  await page.evaluate((hidden) => {
    Object.defineProperty(document, "hidden", {
      configurable: true,
      get: () => hidden,
    });
    document.dispatchEvent(new Event("visibilitychange"));
  }, hidden);
}

interface RuntimeTrace {
  readonly frames: number;
  readonly snapshot: GameRenderSnapshot | null;
}

interface ControlTrace {
  readonly status: GameStatusSnapshot;
  readonly weapons: readonly WeaponKind[];
  readonly dashRequests: readonly boolean[];
}

async function openTracedRuntime(page: Page): Promise<void> {
  await page.clock.install();
  await page.clock.pauseAt(new Date(Date.now() + 1_000));
  // Keep the compiled runtime and real renderer. Observe their private
  // presentation boundary from this fixture without adding a public debug API.
  await page.route(/\/dist\/index\.js(?:\?|$)/, (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: `
        import { createGame as mountGame } from "./createGame.js";
        import { CanvasGameRenderer } from "./renderer/CanvasGameRenderer.js";
        const trace = globalThis.waveSurvivorTrace = { frames: 0, snapshot: null };
        const controls = globalThis.waveSurvivorControls = {
          status: null, weapons: [], dashRequests: [],
        };
        export function createGame(options) {
          const controller = mountGame({
            ...options,
            onStatusChange(status) {
              controls.status = status;
              options.onStatusChange?.(status);
            },
          });
          const selectWeapon = controller.selectWeapon.bind(controller);
          const requestDash = controller.requestDash.bind(controller);
          controller.selectWeapon = (weapon) => {
            controls.weapons.push(weapon);
            return selectWeapon(weapon);
          };
          controller.requestDash = () => {
            const accepted = requestDash();
            controls.dashRequests.push(accepted);
            return accepted;
          };
          return controller;
        }
        const render = CanvasGameRenderer.prototype.render;
        CanvasGameRenderer.prototype.render = function (snapshot) {
          trace.frames += 1;
          trace.snapshot = snapshot;
          render.call(this, snapshot);
        };
      `,
    }),
  );
  await page.setViewportSize({ width: 1280, height: 980 });
  await page.goto("/");
  await expect(page.locator("#game-canvas")).toHaveAttribute(
    "data-game-state",
    "idle",
  );
}

async function readRuntimeTrace(page: Page): Promise<RuntimeTrace> {
  return page.evaluate(
    () =>
      (globalThis as typeof globalThis & { waveSurvivorTrace: RuntimeTrace })
        .waveSurvivorTrace,
  );
}

async function resizeRuntimeMount(
  page: Page,
  width: number,
  height: number,
): Promise<void> {
  await page.locator("#game-viewport").evaluate(
    (mount, { width, height }) => {
      Object.assign(mount.style, {
        width: `${width}px`,
        height: `${height}px`,
        aspectRatio: "auto",
      });
    },
    { width, height },
  );
}

async function readRuntimeSurface(page: Page) {
  return page.locator("#game-canvas").evaluate((element) => {
    const canvas = element as HTMLCanvasElement;
    const mount = canvas.parentElement!.getBoundingClientRect();
    const fitted = canvas.getBoundingClientRect();
    const backing = { width: canvas.width, height: canvas.height };
    return {
      backing,
      fitted: {
        x: fitted.left,
        y: fitted.top,
        width: fitted.width,
        height: fitted.height,
      },
      mount: {
        x: mount.left,
        y: mount.top,
        width: mount.width,
        height: mount.height,
      },
    };
  });
}

async function canvasCenterColorMatchesPlayer(page: Page): Promise<boolean> {
  return page.locator("#game-canvas").evaluate((element) => {
    const canvas = element as HTMLCanvasElement;
    const context = canvas.getContext("2d")!;
    if (canvas.width === 0 || canvas.height === 0) return false;
    const pixel = context.getImageData(
      Math.floor(canvas.width / 2),
      Math.floor(canvas.height / 2),
      1,
      1,
    ).data;
    const colorSample = document.createElement("canvas").getContext("2d")!;
    colorSample.fillStyle = getComputedStyle(canvas).color;
    colorSample.fillRect(0, 0, 1, 1);
    const playerColor = colorSample.getImageData(0, 0, 1, 1).data;
    return pixel.every((channel, index) => channel === playerColor[index]);
  });
}

test("the standalone shell rotates the active and paused playfield using its responsive layout", async ({
  page,
}) => {
  await openTracedRuntime(page);
  const canvas = page.locator("#game-canvas");
  const originalCanvas = await canvas.elementHandle();
  const fittedAspect = async () => {
    const { fitted } = await readRuntimeSurface(page);
    return fitted.width / fitted.height;
  };

  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(fittedAspect).toBeCloseTo(9 / 16);
  const portrait = await readRuntimeSurface(page);
  expect(portrait.mount.width / portrait.mount.height).toBeCloseTo(9 / 16);
  await page.getByRole("button", { name: "Start game" }).click();
  await page.keyboard.down("ArrowRight");
  await page.clock.runFor(256);
  await page.keyboard.up("ArrowRight");
  const duringPlay = await readRuntimeTrace(page);
  expect(duringPlay.snapshot!.playerX).toBeGreaterThan(180);

  await page.setViewportSize({ width: 640, height: 360 });
  await expect.poll(fittedAspect).toBeCloseTo(16 / 9);
  const landscape = await readRuntimeSurface(page);
  expect(landscape.mount.width).toBeGreaterThan(portrait.mount.width);
  expect(landscape.mount.width).toBeGreaterThan(landscape.mount.height);
  await expect(canvas).toBeFocused();
  expect(await readRuntimeTrace(page)).toEqual(duringPlay);

  await setVisibility(page, true);
  await expect(canvas).toHaveAttribute("data-game-state", "paused");
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(fittedAspect).toBeCloseTo(9 / 16);
  await page.clock.runFor(500);
  expect(await readRuntimeTrace(page)).toEqual(duringPlay);
  expect(await canvasCenterColorMatchesPlayer(page)).toBe(true);

  await setVisibility(page, false);
  await expect(canvas).toHaveAttribute("data-game-state", "playing");
  await page.clock.runFor(64);
  const resumed = await readRuntimeTrace(page);
  expect(resumed.snapshot!.playerX).toBe(duringPlay.snapshot!.playerX);
  expect(resumed.snapshot!.simulationTimeSeconds).toBeGreaterThan(
    duringPlay.snapshot!.simulationTimeSeconds,
  );

  await page.setViewportSize({ width: 1920, height: 1080 });
  await expect
    .poll(async () => (await readRuntimeSurface(page)).fitted.height)
    .toBe(904);
  const desktop = await readRuntimeSurface(page);
  expect(desktop.mount).toMatchObject({ width: 1888, height: 904 });
  expect(desktop.fitted.width).toBeCloseTo((904 * 16) / 9);
  expect(desktop.fitted.x - desktop.mount.x).toBeCloseTo(
    (desktop.mount.width - desktop.fitted.width) / 2,
  );
  expect(await readRuntimeTrace(page)).toEqual(resumed);

  await page.setViewportSize({ width: 2560, height: 1440 });
  await expect
    .poll(async () => (await readRuntimeSurface(page)).fitted.width)
    .toBe(1920);
  const wide = await readRuntimeSurface(page);
  expect(wide.mount).toMatchObject({ width: 1920, height: 1080 });
  expect(wide.fitted).toEqual(wide.mount);
  expect(await readRuntimeTrace(page)).toEqual(resumed);
  expect(
    await originalCanvas?.evaluate(
      (node) => node === document.querySelector("#game-canvas"),
    ),
  ).toBe(true);
});

test("real runtime preserves the moving world through landscape resize, pause, replay and destroy", async ({
  page,
}, testInfo) => {
  await openTracedRuntime(page);
  const canvas = page.locator("#game-canvas");
  const originalCanvas = await canvas.elementHandle();
  await resizeRuntimeMount(page, 360, 640);
  await page.getByRole("button", { name: "Start game" }).click();
  await expect(canvas).toBeFocused();
  await page.clock.runFor(640);
  await page.keyboard.down("ArrowRight");
  await page.clock.runFor(160);
  await page.keyboard.up("ArrowRight");
  const portraitTrace = await readRuntimeTrace(page);
  expect(portraitTrace.snapshot!.playerX).toBeGreaterThan(180);
  expect(portraitTrace.snapshot!.enemies.length).toBeGreaterThan(0);
  expect(await canvasCenterColorMatchesPlayer(page)).toBe(true);

  await resizeRuntimeMount(page, 1000, 450);
  await expect
    .poll(async () => (await readRuntimeSurface(page)).fitted.width)
    .toBeCloseTo(800);
  const landscape = await readRuntimeSurface(page);
  expect(landscape.mount).toMatchObject({ width: 1000, height: 450 });
  expect(landscape.fitted.width).toBeCloseTo(800);
  expect(landscape.fitted.height).toBeCloseTo(450);
  expect(landscape.fitted.x - landscape.mount.x).toBeCloseTo(100);
  expect(landscape.fitted.y).toBeCloseTo(landscape.mount.y);
  expect(landscape.fitted.x).toBeGreaterThan(0);
  expect(landscape.fitted.y).toBeGreaterThan(0);
  expect(await canvasCenterColorMatchesPlayer(page)).toBe(true);
  expect(await readRuntimeTrace(page)).toEqual(portraitTrace);

  await page.clock.runFor(64);
  const beforePause = await readRuntimeTrace(page);
  expect(beforePause.snapshot!.simulationTimeSeconds).toBeGreaterThan(
    portraitTrace.snapshot!.simulationTimeSeconds,
  );
  expect(beforePause.snapshot!.enemies.map(({ id }) => id)).toEqual(
    portraitTrace.snapshot!.enemies.map(({ id }) => id),
  );
  await setVisibility(page, true);
  await expect(canvas).toHaveAttribute("data-game-state", "paused");
  await resizeRuntimeMount(page, 0, 0);
  await expect
    .poll(async () => (await readRuntimeSurface(page)).backing)
    .toEqual({ width: 0, height: 0 });
  await page.clock.runFor(1_000);
  await resizeRuntimeMount(page, 360, 640);
  await expect
    .poll(async () => (await readRuntimeSurface(page)).backing)
    .toEqual({ width: 360, height: 640 });
  await expect.poll(() => canvasCenterColorMatchesPlayer(page)).toBe(true);
  expect(await readRuntimeTrace(page)).toEqual(beforePause);

  await setVisibility(page, false);
  await expect(canvas).toHaveAttribute("data-game-state", "playing");
  await page.clock.runFor(64);
  const resumed = (await readRuntimeTrace(page)).snapshot!;
  expect(resumed.simulationTimeSeconds).toBeGreaterThan(
    beforePause.snapshot!.simulationTimeSeconds,
  );
  expect(
    resumed.simulationTimeSeconds - beforePause.snapshot!.simulationTimeSeconds,
  ).toBeLessThan(0.1);
  expect(resumed.playerX).toBe(beforePause.snapshot!.playerX);
  expect(resumed.enemies.map(({ id }) => id)).toEqual(
    beforePause.snapshot!.enemies.map(({ id }) => id),
  );
  expect(
    await originalCanvas?.evaluate(
      (node) => node === document.querySelector("#game-canvas"),
    ),
  ).toBe(true);

  await resizeRuntimeMount(page, 1000, 450);
  await expect
    .poll(async () => (await readRuntimeSurface(page)).fitted.width)
    .toBeCloseTo(800);
  await canvas.focus();
  await page.keyboard.down("ArrowRight");
  await page.keyboard.down("ArrowDown");
  await page.clock.runFor(8_500);
  await page.keyboard.up("ArrowRight");
  await page.keyboard.up("ArrowDown");
  const corner = (await readRuntimeTrace(page)).snapshot!;
  expect(corner.playerX).toBe(888);
  expect(corner.playerY).toBe(1028);
  expect(await canvasCenterColorMatchesPlayer(page)).toBe(true);
  await canvas.screenshot({
    path: testInfo.outputPath("landscape-corner.png"),
  });

  await page.locator("#game-replay").dispatchEvent("click");
  await page.clock.runFor(64);
  const replay = (await readRuntimeTrace(page)).snapshot!;
  expect(replay).toMatchObject({
    phase: "playing",
    playerX: 180,
    playerY: 320,
    enemies: [],
    projectiles: [],
  });
  expect(replay.simulationTimeSeconds).toBeLessThan(0.1);
  await expect(canvas).toBeFocused();

  const atDestroy = await readRuntimeTrace(page);
  await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
  const destroyedSurface = (await readRuntimeSurface(page)).backing;
  await resizeRuntimeMount(page, 360, 640);
  await page.locator("#game-replay").dispatchEvent("click");
  await page.clock.runFor(256);
  expect(await readRuntimeTrace(page)).toEqual(atDestroy);
  expect((await readRuntimeSurface(page)).backing).toEqual(destroyedSurface);
});

test.describe("native joystick steering in a fitted landscape mount", () => {
  test.use({ hasTouch: true, deviceScaleFactor: 3 });

  test("rejects letterbox touches and preserves a held gesture across resize", async ({
    page,
    context,
  }) => {
    await openTracedRuntime(page);
    await resizeRuntimeMount(page, 1000, 450);
    await page.getByRole("button", { name: "Start game" }).tap();
    await expect
      .poll(async () => (await readRuntimeSurface(page)).backing)
      .toEqual({ width: 1600, height: 900 });
    const { mount, fitted } = await readRuntimeSurface(page);
    const center = { x: fitted.x + 72, y: fitted.y + fitted.height - 72 };
    const cdp = await context.newCDPSession(page);
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x: mount.x + 50, y: center.y }],
    });
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ x: center.x + 30, y: center.y }],
    });
    await page.clock.runFor(192);
    const idleStick = (await readRuntimeTrace(page)).snapshot!;
    expect(idleStick.playerX).toBe(180);
    expect(idleStick.playerY).toBe(320);
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });

    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [center],
    });
    const heldPoint = { x: center.x + 30, y: center.y };
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [heldPoint],
    });
    await page.clock.runFor(256);
    const before = (await readRuntimeTrace(page)).snapshot!;
    expect(before.playerX).toBeGreaterThan(180);
    expect(before.playerY).toBe(320);
    const speed =
      (before.playerX - idleStick.playerX) /
      (before.simulationTimeSeconds - idleStick.simulationTimeSeconds);

    await resizeRuntimeMount(page, 1000, 420);
    await expect
      .poll(async () => (await readRuntimeSurface(page)).backing.height)
      .toBe(840);
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ ...heldPoint, force: 0.8 }],
    });
    await page.clock.runFor(256);
    const after = (await readRuntimeTrace(page)).snapshot!;
    expect(after.playerY).toBe(320);
    expect(
      (after.playerX - before.playerX) /
        (after.simulationTimeSeconds - before.simulationTimeSeconds),
    ).toBeCloseTo(speed);

    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
    await page.clock.runFor(96);
    expect((await readRuntimeTrace(page)).snapshot!.playerX).toBe(
      after.playerX,
    );
  });
});

type TouchPoint = { id: number; x: number; y: number; force?: number };

function dispatchTouch(
  cdp: CDPSession,
  type: "touchStart" | "touchMove" | "touchEnd" | "touchCancel",
  ...touchPoints: TouchPoint[]
) {
  return cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
}

function weaponButton(page: Page, weapon: WeaponKind): Locator {
  return page.locator(`#game-actions button[data-weapon="${weapon}"]`);
}

async function buttonTouch(button: Locator, id: number): Promise<TouchPoint> {
  const box = await button.boundingBox();
  if (!box) throw new Error("Action button is outside the layout.");
  return { id, x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

async function gameplaySnapshot(page: Page): Promise<GameRenderSnapshot> {
  const { snapshot } = await readRuntimeTrace(page);
  if (!snapshot) throw new Error("The runtime has not presented a frame.");
  return snapshot;
}

async function readControlTrace(page: Page): Promise<ControlTrace> {
  return page.evaluate(
    () =>
      (
        globalThis as typeof globalThis & {
          waveSurvivorControls: ControlTrace;
        }
      ).waveSurvivorControls,
  );
}

async function joystickTouch(page: Page, id: number) {
  const { fitted } = await readRuntimeSurface(page);
  const { joystick } = await gameplaySnapshot(page);
  if (!joystick) throw new Error("The joystick is outside the layout.");
  const logical = calculateLogicalViewSize(
    PROTOTYPE_WORLD.view,
    fitted.width / fitted.height,
  );
  const scale = fitted.width / logical.width;
  return {
    point: {
      id,
      x: fitted.x + joystick.centerX * scale,
      y: fitted.y + joystick.centerY * scale,
    },
    radius: joystick.baseRadius * scale,
  };
}

test.describe("combined gameplay with two browser touch contacts", () => {
  test.use({ hasTouch: true, deviceScaleFactor: 3 });

  for (const actionFirst of [false, true]) {
    test(`steers through selection and Dash with ${actionFirst ? "action" : "joystick"} down first`, async ({
      context,
      page,
    }) => {
      await openTracedRuntime(page);
      await page.setViewportSize({ width: 390, height: 844 });
      await page.getByRole("button", { name: "Start game" }).tap();
      await page.clock.runFor(64);
      const liveRegion = page.locator("#game-announcement");
      const initialAnnouncement = await liveRegion.textContent();
      const cdp = await context.newCDPSession(page);
      const knife = weaponButton(page, "knife");
      const dash = page.locator("#game-dash");
      const initialX = (await gameplaySnapshot(page)).playerX;

      async function touchPair(action: TouchPoint) {
        const { point, radius } = await joystickTouch(page, 11);
        if (actionFirst) await dispatchTouch(cdp, "touchStart", action);
        await dispatchTouch(cdp, "touchStart", point);
        if (!actionFirst) await dispatchTouch(cdp, "touchStart", action);
        const moved = { ...point, x: point.x + radius * 0.7 };
        await dispatchTouch(cdp, "touchMove", moved);
        return moved;
      }

      const knifeTouch = await buttonTouch(knife, 12);
      let held = await touchPair(knifeTouch);
      await page.clock.runFor(96);
      const withBothDown = await gameplaySnapshot(page);
      expect(withBothDown.joystick?.active).toBe(true);
      expect(withBothDown.playerX).toBeGreaterThan(initialX);
      expect((await readControlTrace(page)).status.selectedWeapon).toBe("gun");

      if (actionFirst) {
        await dispatchTouch(cdp, "touchEnd", held);
        await page.clock.runFor(64);
        const afterStickRelease = await gameplaySnapshot(page);
        expect(afterStickRelease.joystick?.active).toBe(false);
        expect(afterStickRelease.playerX).toBe(withBothDown.playerX);
        expect((await readControlTrace(page)).status.selectedWeapon).toBe(
          "gun",
        );
      }
      await dispatchTouch(cdp, "touchEnd", knifeTouch);
      await page.clock.runFor(64);
      const afterSelection = await gameplaySnapshot(page);
      await expect(knife).toHaveAttribute("aria-pressed", "true");
      await expect(page.locator("#game-ammo")).toBeHidden();
      expect((await readControlTrace(page)).weapons).toEqual(["knife"]);

      if (!actionFirst) {
        expect(afterSelection.joystick?.active).toBe(true);
        expect(afterSelection.playerX).toBeGreaterThan(withBothDown.playerX);
        await page.setViewportSize({ width: 640, height: 360 });
        await expect
          .poll(async () => {
            const { fitted } = await readRuntimeSurface(page);
            return fitted.width / fitted.height;
          })
          .toBeCloseTo(16 / 9);
        await dispatchTouch(cdp, "touchMove", { ...held, force: 0.8 });
        await page.clock.runFor(96);
        const afterRotation = await gameplaySnapshot(page);
        expect(afterRotation.joystick?.active).toBe(true);
        expect(afterRotation.playerX).toBeGreaterThan(afterSelection.playerX);
      }

      const dashTouch = await buttonTouch(dash, 13);
      if (actionFirst) {
        held = await touchPair(dashTouch);
      } else {
        await dispatchTouch(cdp, "touchStart", dashTouch);
      }
      await page.clock.runFor(64);
      const beforeDash = await gameplaySnapshot(page);
      expect(beforeDash.joystick?.active).toBe(true);
      expect((await readControlTrace(page)).status.dashReady).toBe(true);

      await dispatchTouch(cdp, "touchEnd", dashTouch);
      await page.clock.runFor(96);
      const duringDash = await gameplaySnapshot(page);
      expect(duringDash.joystick?.active).toBe(true);
      expect(duringDash.isPlayerInvulnerable).toBe(true);
      expect(duringDash.playerX - beforeDash.playerX).toBeGreaterThan(20);
      expect((await readControlTrace(page)).dashRequests).toEqual([true]);
      await expect(dash).toHaveAttribute("aria-disabled", "true");

      await page.clock.runFor(160);
      const afterDash = await gameplaySnapshot(page);
      expect(afterDash.isPlayerInvulnerable).toBe(false);
      expect(afterDash.playerX).toBeGreaterThan(duringDash.playerX);
      expect(afterDash.joystick?.active).toBe(true);
      await dispatchTouch(cdp, "touchEnd", held);
      await page.clock.runFor(96);
      const afterBothRelease = await gameplaySnapshot(page);
      expect(afterBothRelease.joystick?.active).toBe(false);
      expect(afterBothRelease.playerX).toBe(afterDash.playerX);
      await expect(liveRegion).toHaveText(initialAnnouncement!);
    });
  }

  test("a pointercancel on either owner leaves the other browser contact usable", async ({
    context,
    page,
  }) => {
    await openTracedRuntime(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole("button", { name: "Start game" }).tap();
    await page.clock.runFor(64);
    const cdp = await context.newCDPSession(page);
    const canvas = page.locator("#game-canvas");
    const shotgun = weaponButton(page, "shotgun");

    async function recordPointer(owner: Locator) {
      await owner.evaluate((element) => {
        element.addEventListener(
          "pointerdown",
          (event) => {
            element.setAttribute(
              "data-test-pointer-id",
              String((event as PointerEvent).pointerId),
            );
          },
          { once: true },
        );
      });
    }

    // CDP cancels the entire native touch sequence. Deliver a per-pointer
    // cancellation to its observed owner while the other CDP touch is active.
    async function cancelPointer(owner: Locator) {
      const pointerId = await owner.getAttribute("data-test-pointer-id");
      expect(pointerId).not.toBeNull();
      await owner.dispatchEvent("pointercancel", {
        bubbles: true,
        pointerId: Number(pointerId),
        pointerType: "touch",
      });
    }

    const { point, radius } = await joystickTouch(page, 21);
    const held = { ...point, x: point.x + radius * 0.7 };
    const action = await buttonTouch(shotgun, 22);
    await recordPointer(canvas);
    await recordPointer(shotgun);
    await dispatchTouch(cdp, "touchStart", point);
    await dispatchTouch(cdp, "touchStart", action);
    await dispatchTouch(cdp, "touchMove", held);
    await page.clock.runFor(64);
    const beforeActionCancel = await gameplaySnapshot(page);
    expect(beforeActionCancel.joystick?.active).toBe(true);
    await cancelPointer(shotgun);
    await dispatchTouch(cdp, "touchEnd", action);
    await page.clock.runFor(64);
    expect((await readControlTrace(page)).weapons).toEqual([]);
    const afterActionCancel = await gameplaySnapshot(page);
    expect(afterActionCancel.joystick?.active).toBe(true);
    expect(afterActionCancel.playerX).toBeGreaterThan(
      beforeActionCancel.playerX,
    );

    await dispatchTouch(cdp, "touchStart", action);
    await cancelPointer(canvas);
    await page.clock.runFor(64);
    const afterStickCancel = await gameplaySnapshot(page);
    expect(afterStickCancel.joystick?.active).toBe(false);
    expect(afterStickCancel.playerX).toBe(afterActionCancel.playerX);
    await dispatchTouch(cdp, "touchEnd", action);
    await dispatchTouch(cdp, "touchEnd", held);
    await page.clock.runFor(64);
    await expect(shotgun).toHaveAttribute("aria-pressed", "true");
    expect((await readControlTrace(page)).weapons).toEqual(["shotgun"]);
    expect((await gameplaySnapshot(page)).playerX).toBe(
      afterStickCancel.playerX,
    );
  });
});

test("keeps keyboard movement through control focus and preserves native button activation", async ({
  page,
}) => {
  await openTracedRuntime(page);
  const canvas = page.locator("#game-canvas");
  const knife = weaponButton(page, "knife");
  const gun = weaponButton(page, "gun");
  const shotgun = weaponButton(page, "shotgun");
  const dash = page.locator("#game-dash");
  await expect(page.locator("#game-intro")).toContainText("Dash");
  await page.getByRole("button", { name: "Start game" }).click();
  await expect(canvas).toBeFocused();
  await page.keyboard.down("ArrowRight");
  await page.keyboard.press("1");
  await page.clock.runFor(96);
  await expect(knife).toHaveAttribute("aria-pressed", "true");
  const beforeFocusChange = await gameplaySnapshot(page);

  await gun.focus();
  await page.keyboard.press("Space");
  await page.clock.runFor(64);
  await expect(gun).toHaveAttribute("aria-pressed", "true");
  expect((await readControlTrace(page)).dashRequests).toEqual([]);
  expect((await gameplaySnapshot(page)).playerX).toBeGreaterThan(
    beforeFocusChange.playerX,
  );
  await page.keyboard.press("3");
  await page.clock.runFor(64);
  await expect(shotgun).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("2");
  await page.clock.runFor(64);
  await expect(gun).toHaveAttribute("aria-pressed", "true");

  await shotgun.focus();
  await page.keyboard.down("Enter");
  await page.keyboard.down("Enter");
  await page.keyboard.up("Enter");
  await page.clock.runFor(64);
  await expect(shotgun).toHaveAttribute("aria-pressed", "true");
  expect((await readControlTrace(page)).weapons).toEqual([
    "knife",
    "gun",
    "shotgun",
    "gun",
    "shotgun",
  ]);
  await page.keyboard.up("ArrowRight");
  const afterKeyUp = await gameplaySnapshot(page);
  await page.clock.runFor(64);
  expect((await gameplaySnapshot(page)).playerX).toBe(afterKeyUp.playerX);

  await dash.focus();
  await page.keyboard.down("Space");
  await page.keyboard.down("Space");
  await page.keyboard.up("Space");
  await page.clock.runFor(96);
  expect((await readControlTrace(page)).dashRequests).toEqual([true]);
  expect((await gameplaySnapshot(page)).isPlayerInvulnerable).toBe(true);
  await page.clock.runFor(160);
  expect((await gameplaySnapshot(page)).isPlayerInvulnerable).toBe(false);
  await expect(dash).toBeFocused();

  await page.locator("#game-input-scope").evaluate((scope) => {
    const outside = document.createElement("button");
    outside.id = "test-outside-game";
    outside.textContent = "Outside game";
    scope.after(outside);
    window.addEventListener("keydown", (event) => {
      if (event.target === outside && event.code === "ArrowDown") {
        outside.dataset.arrowPrevented = String(event.defaultPrevented);
      }
    });
  });
  await page.keyboard.down("ArrowLeft");
  await page.clock.runFor(64);
  const beforeTab = await gameplaySnapshot(page);
  await page.keyboard.press("Tab");
  const outside = page.locator("#test-outside-game");
  await expect(outside).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(outside).toHaveAttribute("data-arrow-prevented", "false");
  await page.clock.runFor(64);
  expect((await gameplaySnapshot(page)).playerX).toBe(beforeTab.playerX);
  await page.keyboard.up("ArrowLeft");
});

test("keeps the selected weapon's reach ring centered on the moving player", async ({
  page,
}) => {
  await openTracedRuntime(page);
  const gunReach = 134.4;
  const shotgunReach = gunReach / 2;
  const knifeReach = 48;
  type RangeStroke = { x: number; y: number; radius: number; alpha: number };
  await page.evaluate(
    (reachValues) => {
      const canvas = document.querySelector("#game-canvas");
      const strokes: RangeStroke[] = [];
      let rangeArc: Omit<RangeStroke, "alpha"> | undefined;
      Object.assign(globalThis, { weaponRangeStrokes: strokes });
      const originalArc = CanvasRenderingContext2D.prototype.arc;
      CanvasRenderingContext2D.prototype.arc = function (...args) {
        const [x, y, radius, start, end] = args;
        if (this.canvas === canvas) {
          rangeArc =
            reachValues.includes(radius) &&
            Math.abs(Math.abs(end - start) - Math.PI * 2) < 1e-8
              ? { x, y, radius }
              : undefined;
        }
        originalArc.apply(this, args);
      };
      const originalStroke = CanvasRenderingContext2D.prototype.stroke;
      CanvasRenderingContext2D.prototype.stroke = function (
        ...args: [] | [Path2D]
      ) {
        if (this.canvas === canvas && rangeArc && args.length === 0) {
          strokes.push({ ...rangeArc, alpha: this.globalAlpha });
          rangeArc = undefined;
        }
        Reflect.apply(originalStroke, this, args);
      };
    },
    [gunReach, shotgunReach, knifeReach],
  );
  const drainStrokes = () =>
    page.evaluate(() =>
      (
        globalThis as typeof globalThis & {
          weaponRangeStrokes: RangeStroke[];
        }
      ).weaponRangeStrokes.splice(0),
    );
  const expectRange = async (reachUnits: number) => {
    const snapshot = await gameplaySnapshot(page);
    expect(snapshot.weaponReachUnits).toBe(reachUnits);
    expect((await drainStrokes()).at(-1)).toEqual({
      x: snapshot.playerX,
      y: snapshot.playerY,
      radius: reachUnits,
      alpha: 0.2,
    });
    return snapshot;
  };

  await page.getByRole("button", { name: "Start game" }).click();
  await page.clock.runFor(64);
  const initial = await expectRange(gunReach);
  await page.clock.runFor(1_500);
  const gun = await expectRange(gunReach);
  expect(
    gun.simulationTimeSeconds - initial.simulationTimeSeconds,
  ).toBeGreaterThan(1.2);

  await weaponButton(page, "shotgun").click();
  expect((await readControlTrace(page)).status.selectedWeapon).toBe("gun");
  await page.keyboard.down("ArrowRight");
  await page.clock.runFor(64);
  const shotgun = await expectRange(shotgunReach);
  await page.clock.runFor(1_500);
  const moved = await expectRange(shotgunReach);
  expect(
    moved.simulationTimeSeconds - shotgun.simulationTimeSeconds,
  ).toBeGreaterThan(1.2);
  expect(moved.playerX).toBeGreaterThan(shotgun.playerX);
  await page.keyboard.up("ArrowRight");

  await setVisibility(page, true);
  await page.clock.runFor(1_500);
  expect((await gameplaySnapshot(page)).simulationTimeSeconds).toBe(
    moved.simulationTimeSeconds,
  );
  await setVisibility(page, false);
  await page.clock.runFor(64);
  await expectRange(shotgunReach);

  await page.keyboard.press("1");
  await page.clock.runFor(64);
  await expectRange(knifeReach);
  await page.clock.runFor(1_500);
  await expectRange(knifeReach);
});

test("gameplay Space needs fresh input after hide, replay and remount", async ({
  page,
}) => {
  await openTracedRuntime(page);
  const canvas = page.locator("#game-canvas");
  await page.getByRole("button", { name: "Start game" }).click();
  await page.clock.runFor(64);
  await page.keyboard.down("ArrowDown");
  await page.clock.runFor(96);
  await setVisibility(page, true);
  const beforeHide = await readRuntimeTrace(page);
  await page.clock.runFor(512);
  expect(await readRuntimeTrace(page)).toEqual(beforeHide);
  await setVisibility(page, false);
  await expect(canvas).toHaveAttribute("data-game-state", "playing");
  await page.keyboard.down("ArrowDown"); // The held key repeats after resume.
  await page.clock.runFor(96);
  expect((await gameplaySnapshot(page)).playerY).toBe(
    beforeHide.snapshot!.playerY,
  );
  await page.keyboard.up("ArrowDown");

  await canvas.focus();
  await page.keyboard.press("1");
  await page.clock.runFor(64);
  await expect(weaponButton(page, "knife")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.keyboard.down("Space");
  await page.keyboard.down("Space");
  await page.keyboard.up("Space");
  await page.clock.runFor(96);
  expect((await readControlTrace(page)).dashRequests).toEqual([true]);
  expect((await readControlTrace(page)).status.dashReady).toBe(false);

  await page.locator("#game-replay").dispatchEvent("click");
  await page.clock.runFor(64);
  expect((await readControlTrace(page)).status).toMatchObject({
    selectedWeapon: "gun",
    gunAmmo: { rounds: 10, isReloading: false },
    shotgunAmmo: { rounds: 2, isReloading: false },
    dashReady: true,
  });
  expect(await gameplaySnapshot(page)).toMatchObject({
    playerX: 180,
    playerY: 320,
    isPlayerInvulnerable: false,
  });
  await expect(canvas).toBeFocused();
  const beforeDestroy = await readRuntimeTrace(page);
  await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
  await page.locator("#game-dash").dispatchEvent("click");
  await page.clock.runFor(128);
  expect(await readRuntimeTrace(page)).toEqual(beforeDestroy);
  expect((await readControlTrace(page)).dashRequests).toEqual([true]);

  await page.reload();
  await expect(canvas).toHaveAttribute("data-game-state", "idle");
  await page.getByRole("button", { name: "Start game" }).click();
  await page.keyboard.press("Space");
  await page.clock.runFor(96);
  expect((await readControlTrace(page)).dashRequests).toEqual([true]);
  expect((await gameplaySnapshot(page)).isPlayerInvulnerable).toBe(true);
});

for (const profile of [
  { width: 320, height: 480 },
  { width: 640, height: 360 },
  { width: 390, height: 844 },
  { width: 390, height: 600, enlarged: true },
]) {
  test(`keeps the bottom-right controls reachable at ${profile.width}×${profile.height}${profile.enlarged ? " with 200% root text" : ""}`, async ({
    page,
  }, testInfo) => {
    await page.emulateMedia({
      colorScheme: "dark",
      forcedColors: profile.enlarged ? "active" : "none",
      reducedMotion: "reduce",
    });
    await openTracedRuntime(page);
    await page.setViewportSize({
      width: profile.width,
      height: profile.height,
    });
    if (profile.enlarged) {
      await page.addStyleTag({ content: "html { font-size: 200%; }" });
    }
    await page.getByRole("button", { name: "Start game" }).click();
    await page.clock.runFor(64);

    const buttons = page.locator("#game-actions button");
    const readButtons = async () =>
      buttons.evaluateAll((elements) =>
        elements.map((element) => element.getBoundingClientRect().toJSON()),
      );
    const initial = await readButtons();
    expect(initial).toHaveLength(4);
    const { fitted } = await readRuntimeSurface(page);
    const [knife, gun, shotgun, dash] = initial;
    expect(knife.bottom).toBeLessThan(gun.top);
    expect(gun.bottom).toBeLessThan(shotgun.top);
    expect(shotgun.bottom).toBeLessThan(dash.top);
    for (const weapon of [knife, shotgun]) {
      expect(weapon.left).toBeCloseTo(gun.left, 1);
      expect(weapon.right).toBeCloseTo(gun.right, 1);
    }
    expect(dash.right).toBeCloseTo(gun.right, 1);
    expect(dash.width).toBeGreaterThan(gun.width);
    if (!profile.enlarged) expect(dash.width).toBeLessThanOrEqual(152);
    expect(fitted.x + fitted.width - dash.right).toBeCloseTo(10, 0);
    expect(fitted.y + fitted.height - dash.bottom).toBeCloseTo(10, 0);

    const { point, radius } = await joystickTouch(page, 1);
    for (const control of initial) {
      expect(control.width).toBeGreaterThanOrEqual(44);
      expect(control.height).toBeGreaterThanOrEqual(44);
      expect(control.left).toBeGreaterThanOrEqual(Math.max(0, fitted.x) - 1);
      expect(control.right).toBeLessThanOrEqual(
        Math.min(profile.width, fitted.x + fitted.width) + 1,
      );
      expect(control.top).toBeGreaterThanOrEqual(Math.max(0, fitted.y) - 1);
      expect(control.bottom).toBeLessThanOrEqual(
        Math.min(profile.height, fitted.y + fitted.height) + 1,
      );
      const gapX = Math.max(control.left - point.x, point.x - control.right, 0);
      const gapY = Math.max(control.top - point.y, point.y - control.bottom, 0);
      expect(Math.hypot(gapX, gapY)).toBeGreaterThan(radius);
    }
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(profile.width + 1);
    expect(radius * 2).toBeGreaterThanOrEqual(44);
    expect(point.x - radius).toBeGreaterThanOrEqual(0);
    expect(point.y + radius).toBeLessThanOrEqual(profile.height);
    expect(
      await page.locator("#game-canvas").evaluate(
        (canvas, points) =>
          points.every(
            ({ x, y }) => document.elementFromPoint(x, y) === canvas,
          ),
        [
          { x: fitted.x + fitted.width / 2, y: fitted.y + fitted.height / 2 },
          { x: (gun.left + gun.right) / 2, y: (knife.bottom + gun.top) / 2 },
          { x: (dash.left + gun.left) / 2, y: (gun.top + gun.bottom) / 2 },
          { x: point.x, y: point.y },
        ],
      ),
    ).toBe(true);

    if (profile.width === 320) {
      expect(fitted.width / fitted.height).toBeGreaterThan(9 / 16);
    }

    if (profile.height === 844) {
      expect(fitted.width / fitted.height).toBeCloseTo(9 / 16);
      const liveRegion = page.locator("#game-announcement");
      const initialAnnouncement = await liveRegion.textContent();
      for (let attempt = 0; attempt < 30; attempt += 1) {
        if ((await readControlTrace(page)).status.gunAmmo.rounds < 10) break;
        await page.clock.runFor(128);
      }
      expect((await readControlTrace(page)).status.gunAmmo.rounds).toBeLessThan(
        10,
      );
      await expect(liveRegion).toHaveText(initialAnnouncement!);
    }

    await page.keyboard.press("1");
    await page.clock.runFor(64);
    await expect(weaponButton(page, "knife")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(page.locator("#game-ammo")).toBeHidden();
    expect(await readButtons()).toEqual(initial);
    await page.keyboard.press("3");
    await page.keyboard.press("Space");
    await page.clock.runFor(64);
    await expect(weaponButton(page, "shotgun")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(page.locator("#game-ammo")).toBeVisible();
    await expect(page.locator("#game-dash-state")).toHaveText("Recharging");
    expect(await readButtons()).toEqual(initial);
    await page.screenshot({
      path: testInfo.outputPath("combined-controls.png"),
    });
  });
}

test("real runtime stays idle until keyboard Start and only resumes paused gameplay", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.locator("#game-canvas")).toHaveAttribute(
    "data-game-state",
    "idle",
  );
  await expect(page.getByText(/You fire automatically/)).toBeVisible();
  await expect(page.getByText(/WASD or arrow keys/)).toBeVisible();
  await setVisibility(page, true);
  await setVisibility(page, false);
  await expect(page.locator("#game-canvas")).toHaveAttribute(
    "data-game-state",
    "idle",
  );
  await page.getByRole("button", { name: "Start game" }).focus();
  await page.keyboard.press("Space");
  await expect(page.locator("#game-canvas")).toBeFocused();
  await expect(page.locator("#game-canvas")).toHaveAttribute(
    "data-game-state",
    "playing",
  );
  await page.keyboard.press("ArrowRight");
  await setVisibility(page, true);
  await expect(page.locator("#game-canvas")).toHaveAttribute(
    "data-game-state",
    "paused",
  );
  await setVisibility(page, false);
  await expect(page.locator("#game-canvas")).toHaveAttribute(
    "data-game-state",
    "playing",
  );
});

test.describe("native touch controls with mocked result delivery", () => {
  test.use({ hasTouch: true });
  test("Start and Replay respond to taps and terminal visibility never restarts", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openDemo(page, false, false, false, false);
    await page.getByRole("button", { name: "Start game" }).tap();
    await deliverMockResult(page, {
      outcome: "lost",
      score: 0,
      waveReached: 1,
      elapsedSeconds: 9.9,
    });
    await setVisibility(page, true);
    await setVisibility(page, false);
    await expect(page.locator("#game-canvas")).toHaveAttribute(
      "data-game-state",
      "lost",
    );
    await expect(page.locator("#game-result-time")).toHaveText("0:09");
    await page.getByRole("button", { name: "Replay", exact: true }).tap();
    await expect(page.locator("#game-canvas")).toHaveAttribute(
      "data-game-state",
      "playing",
    );
    await expect(page.locator("#game-result")).toBeHidden();
  });
});

test("real runtime pauses hidden Start/replay activation and preserves the mounted canvas", async ({
  page,
}) => {
  await page.goto("/");
  const canvas = page.locator("#game-canvas");
  const originalCanvas = await canvas.elementHandle();
  await setVisibility(page, true);
  await page.getByRole("button", { name: "Start game" }).dispatchEvent("click");
  await expect(canvas).toHaveAttribute("data-game-state", "paused");
  for (let replay = 0; replay < 3; replay += 1) {
    // Programmatic activation covers a queued click arriving after the page hides.
    await page.locator("#game-replay").dispatchEvent("click");
    await expect(canvas).toHaveAttribute("data-game-state", "paused");
  }
  await setVisibility(page, false);
  await expect(canvas).toHaveAttribute("data-game-state", "playing");
  await expect(canvas).toBeFocused();
  expect(
    await originalCanvas?.evaluate(
      (node) => node === document.querySelector("#game-canvas"),
    ),
  ).toBe(true);
  await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
  const status = await canvas.getAttribute("data-game-state");
  await page.locator("#game-replay").dispatchEvent("click");
  await setVisibility(page, true);
  await setVisibility(page, false);
  await expect(canvas).toHaveAttribute("data-game-state", status!);
});

test("mocked alternating results clear every replay panel and recover from hidden activation", async ({
  page,
}) => {
  await openDemo(page, false, false);
  for (const outcome of ["won", "lost", "won", "lost"] as const) {
    await deliverMockResult(page, {
      outcome,
      score: 123,
      waveReached: 5,
      elapsedSeconds: 62,
    });
    await expect(page.locator("#game-result-outcome")).toBeFocused();
    await setVisibility(page, true);
    await page
      .getByRole("button", { name: "Replay", exact: true })
      .dispatchEvent("click");
    await expect(page.locator("#game-canvas")).toHaveAttribute(
      "data-game-state",
      "paused",
    );
    await expect(page.locator("#game-result")).toBeHidden();
    await expect(page.locator("#game-upgrades")).toBeHidden();
    await expect(page.locator("#game-result-score")).toBeEmpty();
    await setVisibility(page, false);
    await expect(page.locator("#game-canvas")).toHaveAttribute(
      "data-game-state",
      "playing",
    );
    await expect(page.locator("#game-canvas")).toBeFocused();
  }
});

for (const outcome of ["won", "lost"] as const)
  test(`mocked ${outcome} result displays supplied fields and keyboard Replay`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openDemo(page, false, false);
    await clearWave(page);
    await expect(page.locator("#game-upgrades")).toBeVisible();
    await deliverMockResult(page, {
      outcome,
      score: 1234,
      waveReached: 5,
      elapsedSeconds: 125.9,
    });
    await expect(page.getByRole("status")).toContainText(
      "Replay is available.",
    );
    await expect(page.locator("#game-canvas")).toHaveAttribute(
      "data-game-state",
      outcome,
    );
    await expect(page.locator("#game-result-outcome")).toHaveText(
      outcome === "won" ? "You won!" : "You lost",
    );
    await expect(page.locator("#game-result-score")).toHaveText("1234");
    await expect(page.locator("#game-result-wave")).toHaveText("5");
    await expect(page.locator("#game-result-time")).toHaveText("2:05");
    await expect(page.locator("#game-result-outcome")).toBeFocused();
    const restart = page.getByRole("button", { name: "Replay", exact: true });
    await expect(restart).toBeVisible();
    await page.keyboard.press("Tab");
    await expect(restart).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(restart).toBeHidden();
    await expect(page.locator("#game-canvas")).toBeFocused();
    await expect(page.locator("#game-wave")).toHaveText("Wave: 1");
    await expect(page.locator("#game-result")).toBeHidden();
    await expect(page.locator("#game-upgrades")).toBeHidden();
    await expect(page.locator("#game-intro")).toBeHidden();
  });

test("renders a right-side boss entry warning in monochrome reduced motion", async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce", colorScheme: "dark" });
  await openDemo(page, false, false);
  // The host fixture owns no loop. Render one real Canvas frame for visual QA.
  await page.evaluate(async (moduleUrl) => {
    const { CanvasGameRenderer } = await import(moduleUrl);
    const canvas = document.querySelector("#game-canvas");
    const viewport = document.querySelector("#game-viewport");
    const renderer = new CanvasGameRenderer(
      {
        canvas,
        viewport,
        theme: {
          colors: {
            background: "#111111",
            player: "#ffffff",
            enemy: "#ffffff",
            projectile: "#ffffff",
            effect: "#ffffff",
          },
        },
      },
      1,
    );
    renderer.render({
      phase: "playing",
      simulationTimeSeconds: 40,
      playerX: 180,
      playerY: 12,
      playerCollisionRadius: 12,
      playerCurrentHealth: 3,
      playerMaximumHealth: 3,
      isPlayerInvulnerable: false,
      killCount: 28,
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
      enemies: [
        {
          id: 29,
          phase: "entering",
          x: 420,
          y: 100,
          collisionRadius: 24,
          entryWarning: "boss",
          bossEntrySide: "right",
        },
      ],
    });
    renderer.destroy();
  }, `/@fs${process.cwd()}/games/wave-survivor/dist/renderer/CanvasGameRenderer.js`);
  await page
    .locator("#game-canvas")
    .screenshot({ path: testInfo.outputPath("boss-entry.png") });
});

for (const themeName of [
  "default",
  "dark",
  "muted",
  "dark-high-contrast",
  "monochrome",
] as const) {
  test(`renders four static boss actions in ${themeName} with reduced motion`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openDemo(page, false, false);
    const gameColors =
      themeName === "monochrome"
        ? {
            background: "#111111",
            player: "#ffffff",
            enemy: "#ffffff",
            projectile: "#ffffff",
            effect: "#ffffff",
          }
        : colors[themeName].game;
    const frames: string[] = [];
    for (const phase of [
      "approach",
      "wind-up",
      "charge",
      "recovery",
    ] as const) {
      frames.push(
        await page.evaluate(
          async ({ base, phase, gameColors }) => {
            const { CanvasGameRenderer } = await import(
              `${base}/renderer/CanvasGameRenderer.js`
            );
            const { createChargerBossState, getBossActionTelegraph } =
              await import(`${base}/domain/enemies/ChargerBoss.js`);
            const { PROTOTYPE_WORLD } = await import(
              `${base}/domain/arena/WorldDefinition.js`
            );
            const canvas =
              document.querySelector<HTMLCanvasElement>("#game-canvas")!;
            const viewport = document.querySelector("#game-viewport");
            const renderer = new CanvasGameRenderer(
              { canvas, viewport, theme: { colors: gameColors } },
              1,
            );
            const boss = createChargerBossState(29, { x: 180, y: 160 });
            boss.phase = "active";
            boss.action =
              phase === "wind-up" || phase === "charge"
                ? { phase, endsAtSeconds: 40.8, direction: { x: 0.6, y: 0.8 } }
                : { phase, endsAtSeconds: 40.8 };
            renderer.render({
              phase: "playing",
              simulationTimeSeconds: 40,
              playerX: 245,
              playerY: 380,
              playerCollisionRadius: 12,
              playerCurrentHealth: 3,
              playerMaximumHealth: 3,
              isPlayerInvulnerable: false,
              killCount: 28,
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
              enemies: [
                {
                  id: boss.id,
                  phase: boss.phase,
                  x: boss.position.x,
                  y: boss.position.y,
                  collisionRadius: boss.collisionRadius,
                  bossAction: getBossActionTelegraph(
                    boss,
                    40,
                    PROTOTYPE_WORLD.bounds,
                  ),
                },
              ],
            });
            const frame = canvas.toDataURL();
            renderer.destroy();
            return frame;
          },
          {
            base: `/@fs${process.cwd()}/games/wave-survivor/dist`,
            phase,
            gameColors,
          },
        ),
      );
      await page
        .locator("#game-canvas")
        .screenshot({ path: testInfo.outputPath(`boss-${phase}.png`) });
    }
    expect(new Set(frames).size).toBe(4);
  });
}

async function readPageLayout(page: Page) {
  return page.evaluate(() => ({
    scrollY: window.scrollY,
    pageHeight: document.documentElement.scrollHeight,
    canvas: document
      .querySelector("#game-canvas")!
      .getBoundingClientRect()
      .toJSON(),
    status: document
      .querySelector(".game-status-panel")!
      .getBoundingClientRect()
      .toJSON(),
  }));
}

async function expectFullyReachable(
  item: Locator,
  panelSelector = "#game-upgrades",
): Promise<void> {
  await item.scrollIntoViewIfNeeded();
  const bounds = await item.evaluate((element, panelSelector) => {
    const rect = element.getBoundingClientRect();
    const panel = document.querySelector(panelSelector)!;
    const clip = panel.getBoundingClientRect();
    return {
      top: rect.top,
      bottom: rect.bottom,
      left: rect.left,
      right: rect.right,
      clipTop: Math.max(0, clip.top),
      clipBottom: Math.min(window.innerHeight, clip.bottom),
      clipLeft: Math.max(0, clip.left),
      clipRight: Math.min(window.innerWidth, clip.left + panel.clientWidth),
    };
  }, panelSelector);
  expect(bounds.top).toBeGreaterThanOrEqual(bounds.clipTop - 1);
  expect(bounds.bottom).toBeLessThanOrEqual(bounds.clipBottom + 1);
  expect(bounds.left).toBeGreaterThanOrEqual(bounds.clipLeft - 1);
  expect(bounds.right).toBeLessThanOrEqual(bounds.clipRight + 1);
}

test("desktop menus center content over the wide playfield", async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.emulateMedia({ colorScheme: "dark" });
  await openDemo(page, false, false, false, false);
  const { mount } = await readRuntimeSurface(page);
  const status = await page
    .getByRole("region", { name: "Game status" })
    .boundingBox();
  expect(status!.x).toBeCloseTo(mount.x);
  expect(status!.width).toBeCloseTo(mount.width);

  const expectCenteredMenu = async (menu: Locator) => {
    const bounds = await menu.boundingBox();
    expect(bounds!.x + bounds!.width / 2).toBeCloseTo(
      mount.x + mount.width / 2,
    );
    expect(bounds!.y + bounds!.height / 2).toBeCloseTo(
      mount.y + mount.height / 2,
    );
    expect(bounds!.height).toBeLessThan(mount.height / 2);
    return bounds!;
  };

  const intro = page.getByRole("region", { name: "Ready to survive?" });
  await expectCenteredMenu(intro);
  await intro.getByRole("button", { name: "Start game" }).click();
  await clearWave(page);
  const upgrades = page.getByRole("region", { name: "Choose an upgrade" });
  await expectCenteredMenu(upgrades);
  const buttons = upgrades.getByRole("button");
  await expect(buttons).toHaveCount(3);
  await expect(buttons.first()).toBeFocused();
  const [first, second, third] = await Promise.all(
    (await buttons.all()).map((button) => button.boundingBox()),
  );
  expect(first!.y).toBeCloseTo(second!.y);
  expect(second!.y).toBeCloseTo(third!.y);
  expect(first!.x + first!.width).toBeLessThan(second!.x);
  expect(second!.x + second!.width).toBeLessThan(third!.x);
  await page.screenshot({ path: testInfo.outputPath("desktop-upgrades.png") });
  await page.keyboard.press("Enter");
  const canvas = page.locator("#game-canvas");
  await expect(canvas).toBeFocused();

  await deliverMockResult(page, {
    outcome: "won",
    score: 1256,
    waveReached: 5,
    elapsedSeconds: 94,
  });
  const result = page.getByRole("region", { name: "You won!" });
  const resultBounds = await expectCenteredMenu(result);
  expect(resultBounds.width).toBeGreaterThan(540);
  await expect(result.getByRole("heading")).toBeFocused();
  const replay = result.getByRole("button", { name: "Replay" });
  await expectFullyReachable(replay, "#game-result");
  await page.screenshot({ path: testInfo.outputPath("desktop-result.png") });
  await page.keyboard.press("Tab");
  await expect(replay).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(result).toBeHidden();
  await expect(canvas).toBeFocused();
});

for (const { name, width, height, textScale } of [
  { name: "mobile portrait", width: 390, height: 844, textScale: 1 },
  { name: "short portrait", width: 320, height: 480, textScale: 1 },
  { name: "landscape", width: 640, height: 360, textScale: 1 },
  { name: "enlarged text", width: 390, height: 600, textScale: 2 },
  {
    name: "desktop with enlarged text",
    width: 1440,
    height: 900,
    textScale: 2,
  },
]) {
  test(`upgrade and result panels stay reachable in ${name}`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width, height });
    await openDemo(page, false, false, false, false);
    await page.addStyleTag({
      content: `:root { font-size: ${textScale * 100}%; }`,
    });
    const intro = page.getByRole("region", { name: "Ready to survive?" });
    await expectFullyReachable(intro.getByRole("heading"), "#game-intro");
    await page.screenshot({ path: testInfo.outputPath("start.png") });
    await expectFullyReachable(
      intro.getByRole("button", { name: "Start game" }),
      "#game-intro",
    );
    await intro.getByRole("button", { name: "Start game" }).click();
    const playingLayout = await readPageLayout(page);
    await clearWave(page);
    const panel = page.getByRole("region", { name: "Choose an upgrade" });
    const buttons = panel.getByRole("button");
    await expect(buttons).toHaveCount(3);
    await expect(buttons.first()).toBeFocused();
    expect(await readPageLayout(page)).toEqual(playingLayout);
    const panelBounds = await panel.boundingBox();
    const canvasBounds = await page.locator("#game-canvas").boundingBox();
    expect(panelBounds!.y).toBeLessThan(canvasBounds!.y + canvasBounds!.height);
    expect(panelBounds!.y + panelBounds!.height).toBeGreaterThan(
      canvasBounds!.y,
    );
    await expectFullyReachable(panel.getByRole("heading"));
    expect(await readPageLayout(page)).toEqual(playingLayout);
    for (const button of await buttons.all()) {
      await expectFullyReachable(button);
      const rect = await button.boundingBox();
      expect(rect!.height).toBeGreaterThanOrEqual(44);
      expect(rect!.width).toBeGreaterThanOrEqual(200);
    }
    // Returning to the start must reveal the heading, not negative overflow.
    await expectFullyReachable(panel.getByRole("heading"));
    await buttons.first().focus();
    await page.keyboard.press("Enter");
    await expect(panel).toBeHidden();
    await expect(page.locator("#game-canvas")).toBeFocused();
    await expect(page.locator("#game-wave")).toHaveText("Wave: 2");
    expect(await readPageLayout(page)).toEqual(playingLayout);
    await deliverMockResult(page, {
      outcome: "won",
      score: 1290,
      waveReached: 5,
      elapsedSeconds: 65.75,
    });
    await expect(panel).toBeHidden();
    await expect(buttons).toHaveCount(0);
    const result = page.getByRole("region", { name: "You won!" });
    await expect(result).toBeVisible();
    await expectFullyReachable(result.getByRole("heading"), "#game-result");
    await expectFullyReachable(
      result.getByRole("button", { name: "Replay" }),
      "#game-result",
    );
    await page.screenshot({ path: testInfo.outputPath("result.png") });
    await result.getByRole("button", { name: "Replay" }).click();
    await expect(result).toBeHidden();
    await expect(page.locator("#game-canvas")).toBeFocused();
  });
}

test("exhausted upgrades announce a reachable restart and restore canvas focus", async ({
  page,
}) => {
  await page.setViewportSize({ width: 640, height: 360 });
  await openDemo(page, true);
  await expect(page.getByRole("status")).toContainText("All upgrades maxed");
  await expect(page.locator("#game-upgrades")).toBeHidden();
  const restart = page.getByRole("button", { name: "Restart game" });
  await expect(restart).toBeVisible();
  await expect(restart).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("#game-wave")).toHaveText("Wave: 1");
  await expect(page.getByRole("status")).toContainText("New run started");
  await expect(restart).toBeHidden();
  await expect(page.locator("#game-canvas")).toBeFocused();
});
