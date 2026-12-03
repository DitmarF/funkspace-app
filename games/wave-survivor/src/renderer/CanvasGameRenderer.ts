import type { GameMountOptions } from "../GameMountOptions.js";
import type { GameTheme } from "../GameTheme.js";
import type {
  EnemyRenderSnapshot,
  GamePresentationPort,
  GameRenderSnapshot,
  JoystickRenderSnapshot,
  ProjectileRenderSnapshot,
} from "../domain/GamePresentationPort.js";
import type { Bounds } from "../domain/arena/Arena.js";
import {
  PROTOTYPE_WORLD,
  type WorldDefinition,
} from "../domain/arena/WorldDefinition.js";
import {
  createCenteredView,
  worldToView,
  type LogicalViewSize,
} from "../domain/arena/WorldView.js";
import { doesCircleIntersectBounds } from "../domain/geometry/index.js";
import { calculateAspectFit, type FittedScreenLayout } from "./AspectFit.js";
import { calculateBackingResolution } from "./BackingResolution.js";
import {
  calculateEntryWarningGeometry,
  type EntryWarningGeometry,
} from "./EntryWarningGeometry.js";

const INACTIVE_JOYSTICK_BASE_ALPHA = 0.18;
const ACTIVE_JOYSTICK_BASE_ALPHA = 0.3;
const INACTIVE_JOYSTICK_KNOB_ALPHA = 0.35;
const ACTIVE_JOYSTICK_KNOB_ALPHA = 0.7;
const ENTRY_WARNING_BORDER_INSET = 2;
const ENTRY_WARNING_DEPTH = 12;
const ENTRY_WARNING_HALF_BASE = 6;
const LAST_ENEMY_LABEL_WIDTH = 74;
const LAST_ENEMY_LABEL_HEIGHT = 16;
const BOSS_ENTRY_INWARD = {
  top: { x: 0, y: 1 },
  right: { x: -1, y: 0 },
  bottom: { x: 0, y: -1 },
  left: { x: 1, y: 0 },
} as const;
const BOSS_LABEL_WIDTH = 144;
const BOSS_LABEL_HEIGHT = 18;
const BOSS_LABEL_TOP_OFFSET = 2;
const BOSS_LABEL_MIN_Y = 72;
const BOSS_LABEL_VIEW_INSET = 2;
const BOSS_LABEL_JOYSTICK_GAP = 4;
const BOSS_LABEL_FONT_SIZE = 12;
const CONTROL_OVERLAY_GAP_CSS_PIXELS = 4;
const BOSS_ENTRY_FIRST_CHEVRON_INSET = 6;
const BOSS_ENTRY_LAST_CHEVRON_INSET = 16;
const BOSS_ENTRY_CHEVRON_DEPTH = 8;
const BOSS_ENTRY_CHEVRON_HALF_WIDTH = 12;
const BOSS_ENTRY_CHEVRON_LINE_WIDTH = 3;
const ENEMY_LINE_WIDTH = 2;
const PLAYER_INVULNERABILITY_RING_GAP = 4;
const PLAYER_INVULNERABILITY_RING_LINE_WIDTH = 2;
const DASH_FACING_LINE_WIDTH = 2;
const KNIFE_CUE_LINE_WIDTH = 2;
const KNIFE_FACING_GAP = 3;
const KNIFE_FACING_LENGTH = 6;
const SHOTGUN_PELLET_RENDER_RADIUS = 1.2;
const PROJECTILE_RENDER_RADII = {
  gun: SHOTGUN_PELLET_RENDER_RADIUS * 2,
  shotgun: SHOTGUN_PELLET_RENDER_RADIUS,
} satisfies Record<ProjectileRenderSnapshot["weaponKind"], number>;
const WEAPON_RANGE_ALPHA = 0.2;
const WEAPON_RANGE_LINE_WIDTH = 2;
const HEALTH_BAR_X = 10;
const HEALTH_BAR_Y = 10;
const HEALTH_BAR_WIDTH = 84;
const HEALTH_BAR_HEIGHT = 8;
const HEALTH_BAR_INSET = 1;
const KILL_COUNT_RIGHT_INSET = 10;
const KILL_COUNT_TOP_INSET = 10;
const KILL_COUNT_FONT = "600 12px sans-serif";
const TERMINAL_LABEL_FONT = "700 32px sans-serif";
const OUTSIDE_WORLD_TINT_ALPHA = 0.1;
const WORLD_BORDER_WIDTH = 3;
const LANDMARK_SPACING = 128;
const LANDMARK_RADIUS = 4;
const MAX_LANDMARK_STEPS = 32;

interface ScreenControls {
  setScreenLayout(layout: FittedScreenLayout | null): void;
  readPresentationSnapshot(): JoystickRenderSnapshot | null;
}

function getBrowserDevicePixelRatio(): number {
  return typeof window === "undefined" ? 1 : window.devicePixelRatio;
}

function doBoundsOverlap(first: Bounds, second: Bounds): boolean {
  return (
    first.x < second.x + second.width &&
    first.x + first.width > second.x &&
    first.y < second.y + second.height &&
    first.y + first.height > second.y
  );
}

/**
 * Canvas ownership boundary for Wave Survivor.
 *
 * It owns responsive Canvas sizing and draws immutable logical snapshots.
 * Gameplay rules and browser rendering concerns remain on opposite sides of
 * the presentation boundary.
 */
export class CanvasGameRenderer implements GamePresentationPort {
  private canvas: HTMLCanvasElement | null;
  private context: CanvasRenderingContext2D | null;
  private destroyed = false;
  private layout: FittedScreenLayout | null = null;
  private lastValidLogicalViewSize: LogicalViewSize | null = null;
  private latestSnapshot: GameRenderSnapshot | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private theme: GameTheme | null;
  private controlOverlays: readonly HTMLElement[];
  private controlOverlayBoundsFromBottom: readonly Bounds[] = [];
  private controlOverlayBoundsFromRight: readonly Bounds[] = [];

  constructor(
    options: GameMountOptions,
    devicePixelRatio = getBrowserDevicePixelRatio(),
    private readonly world: WorldDefinition = PROTOTYPE_WORLD,
    private readonly screenControls: ScreenControls | null = null,
  ) {
    this.canvas = options.canvas;
    this.context = options.canvas.getContext("2d");
    this.theme = options.theme;
    const overlay = options.controlOverlay;
    this.controlOverlays = overlay
      ? "getBoundingClientRect" in overlay
        ? [overlay]
        : [...overlay]
      : [];

    this.resizeToViewport(options.viewport, devicePixelRatio);
    this.observeResize(options.viewport);
  }

  get mountedCanvas(): HTMLCanvasElement | null {
    return this.canvas;
  }

  get currentTheme(): GameTheme | null {
    return this.theme;
  }

  readLogicalViewSize(): LogicalViewSize | null {
    return this.lastValidLogicalViewSize;
  }

  render(snapshot: GameRenderSnapshot): void {
    if (this.destroyed) return;

    this.latestSnapshot = snapshot;
    this.drawFrame();
  }

  setTheme(theme: GameTheme): void {
    if (!this.destroyed && this.canvas) {
      this.theme = theme;
      this.drawFrame();
    }
  }

  /** Update display and backing dimensions without changing logical units. */
  resize(
    availableWidth: number,
    availableHeight: number,
    devicePixelRatio = getBrowserDevicePixelRatio(),
  ): void {
    if (this.destroyed || !this.canvas || !this.context) return;

    const layout = calculateAspectFit(
      availableWidth,
      availableHeight,
      this.world.view,
    );
    const resolution = calculateBackingResolution(
      layout?.fit.displayWidth ?? 0,
      layout?.fit.displayHeight ?? 0,
      devicePixelRatio,
    );
    this.layout =
      resolution.backingWidth > 0 && resolution.backingHeight > 0
        ? layout
        : null;
    const fit = this.layout?.fit;
    const size = this.layout?.logicalSize;
    if (size) this.lastValidLogicalViewSize = size;

    this.canvas.style.display = "block";
    this.canvas.style.position = "absolute";
    this.canvas.style.left = "0px";
    this.canvas.style.top = "0px";
    this.canvas.style.width = `${fit?.displayWidth ?? 0}px`;
    this.canvas.style.height = `${fit?.displayHeight ?? 0}px`;
    // Layout margins can resize the observed parent and create resize feedback.
    this.canvas.style.margin = "0px";
    this.canvas.style.transform = `translate(${fit?.horizontalOffset ?? 0}px, ${fit?.verticalOffset ?? 0}px)`;
    if (this.canvas.width !== resolution.backingWidth) {
      this.canvas.width = resolution.backingWidth;
    }
    if (this.canvas.height !== resolution.backingHeight) {
      this.canvas.height = resolution.backingHeight;
    }
    this.screenControls?.setScreenLayout(this.layout);
    this.updateControlOverlayBounds();
    if (!size) return;
    if (this.latestSnapshot && this.screenControls) {
      this.latestSnapshot = {
        ...this.latestSnapshot,
        joystick: this.screenControls.readPresentationSnapshot(),
      };
    }
    this.context.setTransform(
      this.canvas.width / size.width,
      0,
      0,
      this.canvas.height / size.height,
      0,
      0,
    );
    this.drawFrame();
  }

  private drawFrame(): void {
    const context = this.context;
    const theme = this.theme;
    const size = this.layout?.logicalSize;
    if (!context || !theme || !size) return;

    const snapshot = this.latestSnapshot;
    const view = createCenteredView(
      snapshot
        ? { x: snapshot.playerX, y: snapshot.playerY }
        : this.world.playerStart,
      size,
    );

    context.fillStyle = theme.colors.background;
    context.fillRect(0, 0, size.width, size.height);

    context.save();
    try {
      context.beginPath();
      context.rect(0, 0, size.width, size.height);
      context.clip();
      context.translate(-view.x, -view.y);
      this.drawWorldGround(context, theme, view);
      if (snapshot) {
        this.drawWeaponRange(snapshot);
        this.drawBossActions(snapshot.enemies);
        this.drawEnemies(snapshot.enemies);
        this.drawKnifeSweep(snapshot);
        context.fillStyle = theme.colors.player;
        context.beginPath();
        context.arc(
          snapshot.playerX,
          snapshot.playerY,
          snapshot.playerCollisionRadius,
          0,
          Math.PI * 2,
        );
        context.fill();
        this.drawDashFacing(snapshot);
        if (snapshot.isPlayerInvulnerable) {
          this.drawPlayerInvulnerabilityRing(snapshot);
        }
        this.drawKnifeFacing(snapshot);
        this.drawProjectiles(snapshot.projectiles);
      }
    } finally {
      context.restore();
    }

    if (!snapshot) return;

    this.drawEnemyCues(snapshot, view);
    this.drawBossActionLabels(snapshot, view);
    this.drawBossEntryAnnouncement(snapshot, view);
    if (snapshot.joystick) {
      this.drawJoystick(snapshot.joystick);
    }
    this.drawHealth(snapshot);
    this.drawKillCount(snapshot.killCount, size.width);
    if (snapshot.phase === "lost" || snapshot.phase === "won") {
      this.drawTerminalState(snapshot.phase, size);
    }
  }

  private drawWorldGround(
    context: CanvasRenderingContext2D,
    theme: GameTheme,
    view: Bounds,
  ): void {
    const { x, y, width, height } = this.world.bounds;
    const right = x + width;
    const bottom = y + height;
    if (
      view.x < x ||
      view.y < y ||
      view.x + view.width > right ||
      view.y + view.height > bottom
    ) {
      // Tint the outside and re-cover the legal ground with its normal color.
      context.fillStyle = theme.colors.effect;
      context.globalAlpha = OUTSIDE_WORLD_TINT_ALPHA;
      context.fillRect(view.x, view.y, view.width, view.height);
      context.globalAlpha = 1;
      context.fillStyle = theme.colors.background;
      context.fillRect(x, y, width, height);
    }

    const spacing = Math.max(
      LANDMARK_SPACING,
      width / MAX_LANDMARK_STEPS,
      height / MAX_LANDMARK_STEPS,
    );
    const firstColumn = Math.max(
      1,
      Math.ceil((view.x - LANDMARK_RADIUS - x) / spacing),
    );
    const firstRow = Math.max(
      1,
      Math.ceil((view.y - LANDMARK_RADIUS - y) / spacing),
    );
    const lastColumn = Math.floor(
      (Math.min(
        right - LANDMARK_RADIUS,
        view.x + view.width + LANDMARK_RADIUS,
      ) -
        x) /
        spacing,
    );
    const lastRow = Math.floor(
      (Math.min(
        bottom - LANDMARK_RADIUS,
        view.y + view.height + LANDMARK_RADIUS,
      ) -
        y) /
        spacing,
    );
    context.fillStyle = theme.colors.effect;
    for (let row = firstRow; row <= lastRow; row += 1) {
      const markY = y + row * spacing;
      for (let column = firstColumn; column <= lastColumn; column += 1) {
        const markX = x + column * spacing;
        context.fillRect(
          markX - LANDMARK_RADIUS,
          markY,
          LANDMARK_RADIUS * 2 + 1,
          1,
        );
        context.fillRect(
          markX,
          markY - LANDMARK_RADIUS,
          1,
          LANDMARK_RADIUS * 2 + 1,
        );
      }
    }
    context.strokeStyle = theme.colors.effect;
    context.lineWidth = WORLD_BORDER_WIDTH;
    context.strokeRect(x, y, width, height);
  }

  private drawEnemyCues(snapshot: GameRenderSnapshot, view: Bounds): void {
    if (!this.context || !this.theme) return;

    for (const enemy of snapshot.enemies) {
      if (enemy.phase === "dying" || enemy.entryWarning === "boss") continue;
      const showEntryWarning = enemy.phase === "entering";
      const showLastEnemyCue =
        enemy.id === snapshot.lastNormalEnemyId &&
        !doesCircleIntersectBounds(enemy, enemy.collisionRadius, view);
      if (!showEntryWarning && !showLastEnemyCue) continue;

      const warning = calculateEntryWarningGeometry(
        enemy,
        { x: snapshot.playerX, y: snapshot.playerY },
        view,
      );
      if (warning) {
        this.context.fillStyle = this.theme.colors.effect;
        this.drawEnemyCue(warning, view, showLastEnemyCue);
      } else if (showEntryWarning) {
        // A wider or panned view can reveal a still-harmless entrant.
        const anchor = worldToView(enemy, view);
        this.context.strokeStyle = this.theme.colors.effect;
        this.context.lineWidth = ENEMY_LINE_WIDTH;
        this.context.beginPath();
        this.context.arc(
          anchor.x,
          anchor.y,
          enemy.collisionRadius,
          0,
          Math.PI * 2,
        );
        this.context.stroke();
      }
    }
  }

  private drawEnemyCue(
    warning: EntryWarningGeometry,
    view: Bounds,
    showLastEnemyCue: boolean,
  ): void {
    if (!this.context || !this.theme) return;

    const isHorizontalEdge =
      warning.edge === "top" || warning.edge === "bottom";
    const anchor = worldToView(warning, view);
    const anchorX = isHorizontalEdge
      ? Math.max(
          ENTRY_WARNING_HALF_BASE,
          Math.min(anchor.x, view.width - ENTRY_WARNING_HALF_BASE),
        )
      : anchor.x;
    const anchorY = isHorizontalEdge
      ? anchor.y
      : Math.max(
          ENTRY_WARNING_HALF_BASE,
          Math.min(anchor.y, view.height - ENTRY_WARNING_HALF_BASE),
        );
    const tangentX = -warning.inwardDirectionY;
    const tangentY = warning.inwardDirectionX;
    const baseInset = showLastEnemyCue
      ? ENTRY_WARNING_DEPTH
      : ENTRY_WARNING_BORDER_INSET;
    const tipInset = showLastEnemyCue
      ? ENTRY_WARNING_BORDER_INSET
      : ENTRY_WARNING_DEPTH;
    const baseCenterX = anchorX + warning.inwardDirectionX * baseInset;
    const baseCenterY = anchorY + warning.inwardDirectionY * baseInset;

    this.context.beginPath();
    this.context.moveTo(
      baseCenterX + tangentX * ENTRY_WARNING_HALF_BASE,
      baseCenterY + tangentY * ENTRY_WARNING_HALF_BASE,
    );
    this.context.lineTo(
      baseCenterX - tangentX * ENTRY_WARNING_HALF_BASE,
      baseCenterY - tangentY * ENTRY_WARNING_HALF_BASE,
    );
    this.context.lineTo(
      anchorX + warning.inwardDirectionX * tipInset,
      anchorY + warning.inwardDirectionY * tipInset,
    );
    this.context.closePath();
    this.context.fill();

    if (showLastEnemyCue) {
      const halfWidth = LAST_ENEMY_LABEL_WIDTH / 2;
      const halfHeight = LAST_ENEMY_LABEL_HEIGHT / 2;
      const labelX = Math.max(
        halfWidth,
        Math.min(
          view.width - halfWidth,
          anchorX + warning.inwardDirectionX * (baseInset + halfWidth + 4),
        ),
      );
      const labelY = Math.max(
        halfHeight,
        Math.min(
          view.height - halfHeight,
          anchorY + warning.inwardDirectionY * (baseInset + halfHeight + 4),
        ),
      );
      this.context.fillStyle = this.theme.colors.background;
      this.context.fillRect(
        labelX - halfWidth,
        labelY - halfHeight,
        LAST_ENEMY_LABEL_WIDTH,
        LAST_ENEMY_LABEL_HEIGHT,
      );
      this.context.fillStyle = this.theme.colors.effect;
      this.context.font = "600 12px sans-serif";
      this.context.textAlign = "center";
      this.context.textBaseline = "middle";
      this.context.fillText("Last enemy", labelX, labelY);
    }
  }

  private drawEnemies(enemies: readonly EnemyRenderSnapshot[]): void {
    if (!this.context || !this.theme) return;

    for (const enemy of enemies) {
      if (enemy.phase === "entering" && enemy.entryWarning !== "boss") continue;

      if (enemy.phase === "dying") {
        this.context.strokeStyle = this.theme.colors.effect;
        this.context.lineWidth = ENEMY_LINE_WIDTH;
        this.context.beginPath();
        this.context.moveTo(
          enemy.x - enemy.collisionRadius,
          enemy.y - enemy.collisionRadius,
        );
        this.context.lineTo(
          enemy.x + enemy.collisionRadius,
          enemy.y + enemy.collisionRadius,
        );
        this.context.moveTo(
          enemy.x + enemy.collisionRadius,
          enemy.y - enemy.collisionRadius,
        );
        this.context.lineTo(
          enemy.x - enemy.collisionRadius,
          enemy.y + enemy.collisionRadius,
        );
        this.context.stroke();
        continue;
      }

      this.context.strokeStyle = this.theme.colors.enemy;
      this.context.lineWidth = ENEMY_LINE_WIDTH;
      this.context.beginPath();
      this.context.moveTo(enemy.x, enemy.y - enemy.collisionRadius);
      this.context.lineTo(enemy.x + enemy.collisionRadius, enemy.y);
      this.context.lineTo(enemy.x, enemy.y + enemy.collisionRadius);
      this.context.lineTo(enemy.x - enemy.collisionRadius, enemy.y);
      this.context.closePath();
      this.context.stroke();
    }
  }

  /** Essential static information, also the reduced-effects baseline. Geometry
   * and deadlines arrive from Domain; resizing/themes only redraw this snapshot.
   */
  private drawBossActions(enemies: readonly EnemyRenderSnapshot[]): void {
    const context = this.context;
    if (!context || !this.theme) return;
    for (const enemy of enemies) {
      const action = enemy.bossAction;
      if (enemy.phase !== "active" || !action) continue;
      context.strokeStyle = this.theme.colors.effect;
      context.fillStyle = this.theme.colors.effect;
      context.lineWidth = action.phase === "charge" ? 4 : 2;
      const path = action.chargePath;
      if (path) {
        const angle = Math.atan2(path.direction.y, path.direction.x);
        const nx = -path.direction.y * path.radius;
        const ny = path.direction.x * path.radius;
        // Outlined capsule is the swept boss body, including both circular ends.
        context.beginPath();
        context.moveTo(path.from.x + nx, path.from.y + ny);
        context.lineTo(path.to.x + nx, path.to.y + ny);
        context.arc(
          path.to.x,
          path.to.y,
          path.radius,
          angle + Math.PI / 2,
          angle - Math.PI / 2,
          true,
        );
        context.lineTo(path.from.x - nx, path.from.y - ny);
        context.arc(
          path.from.x,
          path.from.y,
          path.radius,
          angle - Math.PI / 2,
          angle + Math.PI / 2,
          true,
        );
        context.closePath();
        context.stroke();
        // Arrow sits inside the endpoint, so it remains visible at arena edges.
        context.beginPath();
        context.moveTo(
          path.to.x - path.direction.x * 12 - path.direction.y * 8,
          path.to.y - path.direction.y * 12 + path.direction.x * 8,
        );
        context.lineTo(path.to.x, path.to.y);
        context.lineTo(
          path.to.x - path.direction.x * 12 + path.direction.y * 8,
          path.to.y - path.direction.y * 12 - path.direction.x * 8,
        );
        context.stroke();
      }
      if (action.phase === "wind-up") {
        context.beginPath();
        context.arc(
          enemy.x,
          enemy.y,
          enemy.collisionRadius / 2,
          0,
          Math.PI * 2,
        );
        context.stroke();
      } else if (action.phase === "recovery") {
        context.beginPath();
        for (const offset of [-5, 5]) {
          context.moveTo(enemy.x - 10, enemy.y + offset);
          context.lineTo(enemy.x + 10, enemy.y + offset);
        }
        context.stroke();
      }
    }
  }

  private drawBossActionLabels(
    snapshot: GameRenderSnapshot,
    view: Bounds,
  ): void {
    const context = this.context;
    if (!context || !this.theme) return;
    const labelScale = Math.max(1, 1 / (this.layout?.fit.scale ?? 1));
    const labelWidth = Math.min(
      view.width - 2 * BOSS_LABEL_VIEW_INSET,
      BOSS_LABEL_WIDTH * labelScale,
    );
    const labelHeight = BOSS_LABEL_HEIGHT * labelScale;
    const topOffset = BOSS_LABEL_TOP_OFFSET * labelScale;
    const halfWidth = labelWidth / 2;
    const xInset = halfWidth + BOSS_LABEL_VIEW_INSET;
    const { joystick } = snapshot;
    for (const enemy of snapshot.enemies) {
      const action = enemy.bossAction;
      if (enemy.phase !== "active" || !action) continue;
      const label =
        action.phase === "wind-up"
          ? "WIND-UP"
          : action.phase === "recovery"
            ? "RECOVER"
            : action.phase.toUpperCase();
      const remaining = Math.ceil(action.secondsRemaining * 10) / 10;
      const text =
        action.phase === "wind-up" || action.phase === "recovery"
          ? `${label} ${remaining.toFixed(1)}s`
          : label;
      const projected = worldToView(enemy, view);
      let x = Math.max(xInset, Math.min(view.width - xInset, projected.x));
      let y = Math.max(
        BOSS_LABEL_MIN_Y,
        Math.min(
          view.height - labelHeight,
          projected.y - enemy.collisionRadius - 20,
        ),
      );
      if (joystick) {
        const clearanceRadius =
          joystick.baseRadius + BOSS_LABEL_JOYSTICK_GAP * labelScale;
        if (
          doesCircleIntersectBounds(
            { x: joystick.centerX, y: joystick.centerY },
            clearanceRadius,
            {
              x: x - halfWidth,
              y: y - topOffset,
              width: labelWidth,
              height: labelHeight,
            },
          )
        ) {
          const aboveJoystick =
            joystick.centerY - clearanceRadius - labelHeight + topOffset;
          if (aboveJoystick >= BOSS_LABEL_MIN_Y) {
            y = aboveJoystick;
          } else {
            x = Math.min(
              view.width - xInset,
              joystick.centerX + clearanceRadius + halfWidth,
            );
          }
        }
      }
      for (const controlBounds of this.controlOverlayBoundsFromBottom) {
        if (
          doBoundsOverlap(
            {
              x: x - halfWidth,
              y: y - topOffset,
              width: labelWidth,
              height: labelHeight,
            },
            controlBounds,
          )
        ) {
          y = Math.max(topOffset, controlBounds.y - labelHeight + topOffset);
        }
      }
      context.fillStyle = this.theme.colors.background;
      context.fillRect(x - halfWidth, y - topOffset, labelWidth, labelHeight);
      context.fillStyle = this.theme.colors.effect;
      context.font = `700 ${BOSS_LABEL_FONT_SIZE * labelScale}px sans-serif`;
      context.textAlign = "center";
      context.textBaseline = "top";
      context.fillText(text, x, y);
    }
  }

  /** Static double chevron plus text; actors remain visible above the warning. */
  private drawBossEntryAnnouncement(
    snapshot: GameRenderSnapshot,
    view: Bounds,
  ): void {
    if (!this.context || !this.theme) return;
    const boss = snapshot.enemies.find(
      (enemy) => enemy.entryWarning === "boss",
    );
    if (!boss) return;
    this.context.fillStyle = this.theme.colors.background;
    this.context.fillRect(view.width / 2 - 120, 28, 240, 38);
    const warning = calculateEntryWarningGeometry(
      boss,
      { x: snapshot.playerX, y: snapshot.playerY },
      view,
    );
    const laneInward = BOSS_ENTRY_INWARD[boss.bossEntrySide ?? "top"];
    const inwardX = warning?.inwardDirectionX ?? laneInward.x;
    const inwardY = warning?.inwardDirectionY ?? laneInward.y;
    const anchor = worldToView(
      warning ?? {
        x: boss.x - inwardX * boss.collisionRadius,
        y: boss.y - inwardY * boss.collisionRadius,
      },
      view,
    );
    const horizontalInset = inwardX === 0 ? BOSS_ENTRY_CHEVRON_HALF_WIDTH : 0;
    const verticalInset = inwardY === 0 ? BOSS_ENTRY_CHEVRON_HALF_WIDTH : 0;
    let anchorX = Math.max(
      horizontalInset,
      Math.min(view.width - horizontalInset, anchor.x),
    );
    let anchorY = Math.max(
      verticalInset,
      Math.min(view.height - verticalInset, anchor.y),
    );
    if (
      this.controlOverlayBoundsFromBottom.length > 0 &&
      (inwardX < 0 || inwardY < 0)
    ) {
      const fromRight = inwardX < 0;
      const obstructions = fromRight
        ? this.controlOverlayBoundsFromRight
        : this.controlOverlayBoundsFromBottom;
      const halfStroke = BOSS_ENTRY_CHEVRON_LINE_WIDTH / 2;
      const along =
        BOSS_ENTRY_LAST_CHEVRON_INSET + BOSS_ENTRY_CHEVRON_DEPTH + halfStroke;
      const across = BOSS_ENTRY_CHEVRON_HALF_WIDTH + halfStroke;
      const depth = along - BOSS_ENTRY_FIRST_CHEVRON_INSET + halfStroke;
      const outerInset = BOSS_ENTRY_FIRST_CHEVRON_INSET - halfStroke;
      for (const controlBounds of obstructions) {
        if (
          doBoundsOverlap(
            {
              x: anchorX - (fromRight ? along : across),
              y: anchorY - (fromRight ? across : along),
              width: fromRight ? depth : across * 2,
              height: fromRight ? across * 2 : depth,
            },
            controlBounds,
          )
        ) {
          // Move the marker down its existing entry lane without changing its aim.
          if (fromRight)
            anchorX = Math.max(along, controlBounds.x + outerInset);
          else anchorY = Math.max(along, controlBounds.y + outerInset);
        }
      }
    }
    this.context.strokeStyle = this.theme.colors.effect;
    this.context.lineWidth = BOSS_ENTRY_CHEVRON_LINE_WIDTH;
    this.context.beginPath();
    for (const inset of [
      BOSS_ENTRY_FIRST_CHEVRON_INSET,
      BOSS_ENTRY_LAST_CHEVRON_INSET,
    ]) {
      const x = anchorX + inwardX * inset;
      const y = anchorY + inwardY * inset;
      this.context.moveTo(
        x - inwardY * BOSS_ENTRY_CHEVRON_HALF_WIDTH,
        y + inwardX * BOSS_ENTRY_CHEVRON_HALF_WIDTH,
      );
      this.context.lineTo(
        x + inwardX * BOSS_ENTRY_CHEVRON_DEPTH,
        y + inwardY * BOSS_ENTRY_CHEVRON_DEPTH,
      );
      this.context.lineTo(
        x + inwardY * BOSS_ENTRY_CHEVRON_HALF_WIDTH,
        y - inwardX * BOSS_ENTRY_CHEVRON_HALF_WIDTH,
      );
    }
    this.context.stroke();
    this.context.fillStyle = this.theme.colors.effect;
    this.context.font = "700 16px sans-serif";
    this.context.textAlign = "center";
    this.context.textBaseline = "top";
    this.context.fillText("BOSS INCOMING", view.width / 2, 30);
    this.context.font = "600 12px sans-serif";
    this.context.fillText("Move clear of the entry lane", view.width / 2, 49);
  }

  private drawProjectiles(
    projectiles: readonly ProjectileRenderSnapshot[],
  ): void {
    if (!this.context || !this.theme || projectiles.length === 0) return;

    this.context.fillStyle = this.theme.colors.projectile;

    for (const projectile of projectiles) {
      this.context.beginPath();
      this.context.arc(
        projectile.x,
        projectile.y,
        PROJECTILE_RENDER_RADII[projectile.weaponKind],
        0,
        Math.PI * 2,
      );
      this.context.fill();
    }
  }

  private drawKnifeSweep(snapshot: GameRenderSnapshot): void {
    const { knifeSweep } = snapshot;
    if (!knifeSweep || !this.context || !this.theme) return;

    const { origin, facing, radius, halfAngleRadians } = knifeSweep;
    const angle = Math.atan2(facing.y, facing.x);
    this.context.strokeStyle = this.theme.colors.effect;
    this.context.lineWidth = KNIFE_CUE_LINE_WIDTH;
    this.context.beginPath();
    this.context.moveTo(origin.x, origin.y);
    this.context.arc(
      origin.x,
      origin.y,
      radius,
      angle - halfAngleRadians,
      angle + halfAngleRadians,
    );
    this.context.closePath();
    this.context.stroke();
  }

  private drawWeaponRange(snapshot: GameRenderSnapshot): void {
    const { weaponReachUnits, playerX, playerY } = snapshot;
    const context = this.context;
    if (weaponReachUnits === undefined || !context || !this.theme) return;

    context.save();
    context.globalAlpha = WEAPON_RANGE_ALPHA;
    context.strokeStyle = this.theme.colors.effect;
    context.lineWidth = WEAPON_RANGE_LINE_WIDTH;
    context.beginPath();
    context.arc(playerX, playerY, weaponReachUnits, 0, Math.PI * 2);
    context.stroke();
    context.restore();
  }

  private drawKnifeFacing(snapshot: GameRenderSnapshot): void {
    const { knifeFacing, playerX, playerY, playerCollisionRadius } = snapshot;
    if (!knifeFacing || !this.context || !this.theme) return;

    const start = playerCollisionRadius + KNIFE_FACING_GAP;
    const end = start + KNIFE_FACING_LENGTH;
    this.context.strokeStyle = this.theme.colors.effect;
    this.context.lineWidth = KNIFE_CUE_LINE_WIDTH;
    this.context.beginPath();
    this.context.moveTo(
      playerX + knifeFacing.x * start,
      playerY + knifeFacing.y * start,
    );
    this.context.lineTo(
      playerX + knifeFacing.x * end,
      playerY + knifeFacing.y * end,
    );
    this.context.stroke();
  }

  private drawDashFacing(snapshot: GameRenderSnapshot): void {
    const { dashFacing, playerX, playerY, playerCollisionRadius } = snapshot;
    if (!dashFacing || !this.context || !this.theme) return;

    const { x, y } = dashFacing;
    const halfWidth = playerCollisionRadius / 4;
    const tipDistance = playerCollisionRadius / 2;
    this.context.strokeStyle = this.theme.colors.background;
    this.context.lineWidth = DASH_FACING_LINE_WIDTH;
    this.context.beginPath();
    this.context.moveTo(playerX - y * halfWidth, playerY + x * halfWidth);
    this.context.lineTo(playerX + x * tipDistance, playerY + y * tipDistance);
    this.context.lineTo(playerX + y * halfWidth, playerY - x * halfWidth);
    this.context.stroke();
  }

  private drawPlayerInvulnerabilityRing(snapshot: GameRenderSnapshot): void {
    if (!this.context || !this.theme) return;

    this.context.strokeStyle = this.theme.colors.effect;
    this.context.lineWidth = PLAYER_INVULNERABILITY_RING_LINE_WIDTH;
    this.context.beginPath();
    this.context.arc(
      snapshot.playerX,
      snapshot.playerY,
      snapshot.playerCollisionRadius + PLAYER_INVULNERABILITY_RING_GAP,
      0,
      Math.PI * 2,
    );
    this.context.stroke();
  }

  private drawKillCount(killCount: number, viewWidth: number): void {
    if (!this.context || !this.theme) return;

    this.context.fillStyle = this.theme.colors.effect;
    this.context.font = KILL_COUNT_FONT;
    this.context.textAlign = "right";
    this.context.textBaseline = "top";
    this.context.fillText(
      `Kills: ${killCount}`,
      viewWidth - KILL_COUNT_RIGHT_INSET,
      KILL_COUNT_TOP_INSET,
    );
  }

  private drawHealth(snapshot: GameRenderSnapshot): void {
    if (!this.context || !this.theme) return;

    const healthRatio =
      snapshot.playerMaximumHealth > 0
        ? Math.max(
            0,
            Math.min(
              1,
              snapshot.playerCurrentHealth / snapshot.playerMaximumHealth,
            ),
          )
        : 0;

    this.context.strokeStyle = this.theme.colors.effect;
    this.context.lineWidth = 1;
    this.context.strokeRect(
      HEALTH_BAR_X + 0.5,
      HEALTH_BAR_Y + 0.5,
      HEALTH_BAR_WIDTH - 1,
      HEALTH_BAR_HEIGHT - 1,
    );

    if (healthRatio <= 0) return;

    this.context.fillStyle = this.theme.colors.player;
    this.context.fillRect(
      HEALTH_BAR_X + HEALTH_BAR_INSET,
      HEALTH_BAR_Y + HEALTH_BAR_INSET,
      (HEALTH_BAR_WIDTH - HEALTH_BAR_INSET * 2) * healthRatio,
      HEALTH_BAR_HEIGHT - HEALTH_BAR_INSET * 2,
    );
  }

  private drawTerminalState(
    outcome: "won" | "lost",
    size: LogicalViewSize,
  ): void {
    if (!this.context || !this.theme) return;

    this.context.fillStyle = this.theme.colors.effect;
    this.context.font = TERMINAL_LABEL_FONT;
    this.context.textAlign = "center";
    this.context.textBaseline = "middle";
    this.context.fillText(
      outcome.toUpperCase(),
      size.width / 2,
      size.height / 2,
    );
  }

  private drawJoystick(snapshot: JoystickRenderSnapshot): void {
    if (!this.context || !this.theme) return;

    const previousGlobalAlpha = this.context.globalAlpha;
    this.context.fillStyle = this.theme.colors.effect;

    try {
      this.context.globalAlpha = snapshot.active
        ? ACTIVE_JOYSTICK_BASE_ALPHA
        : INACTIVE_JOYSTICK_BASE_ALPHA;
      this.context.beginPath();
      this.context.arc(
        snapshot.centerX,
        snapshot.centerY,
        snapshot.baseRadius,
        0,
        Math.PI * 2,
      );
      this.context.fill();

      this.context.globalAlpha = snapshot.active
        ? ACTIVE_JOYSTICK_KNOB_ALPHA
        : INACTIVE_JOYSTICK_KNOB_ALPHA;
      this.context.beginPath();
      this.context.arc(
        snapshot.knobX,
        snapshot.knobY,
        snapshot.knobRadius,
        0,
        Math.PI * 2,
      );
      this.context.fill();
    } finally {
      this.context.globalAlpha = previousGlobalAlpha;
    }
  }

  private resizeToViewport(
    viewport: HTMLElement,
    devicePixelRatio?: number,
    contentRect?: DOMRectReadOnly,
  ): void {
    const { clientWidth, clientHeight } = viewport;
    // Keep fractional dimensions when the observer's content box is equivalent
    // to the client's padding box, the containing block for the Canvas.
    const width =
      contentRect && Math.round(contentRect.width) === clientWidth
        ? contentRect.width
        : clientWidth;
    const height =
      contentRect && Math.round(contentRect.height) === clientHeight
        ? contentRect.height
        : clientHeight;
    this.resize(width, height, devicePixelRatio);
  }

  private observeResize(target: HTMLElement): void {
    if (typeof ResizeObserver === "undefined") return;

    this.resizeObserver = new ResizeObserver((entries) => {
      if (this.destroyed) return;
      const viewportEntry = entries.find((entry) => entry.target === target);
      if (viewportEntry) {
        this.resizeToViewport(target, undefined, viewportEntry.contentRect);
      } else {
        this.updateControlOverlayBounds();
        this.drawFrame();
      }
    });
    this.resizeObserver.observe(target);
    for (const overlay of this.controlOverlays) {
      this.resizeObserver.observe(overlay, { box: "border-box" });
    }
  }

  private updateControlOverlayBounds(): void {
    this.controlOverlayBoundsFromBottom = [];
    this.controlOverlayBoundsFromRight = [];
    if (!this.controlOverlays.length || !this.canvas || !this.layout) return;

    const field = this.canvas.getBoundingClientRect();
    const { scale } = this.layout.fit;
    const gap = CONTROL_OVERLAY_GAP_CSS_PIXELS;
    const bounds: Bounds[] = [];
    for (const element of this.controlOverlays) {
      const overlay = element.getBoundingClientRect();
      const left = Math.max(field.left, overlay.left);
      const top = Math.max(field.top, overlay.top);
      const right = Math.min(field.right, overlay.right);
      const bottom = Math.min(field.bottom, overlay.bottom);
      if (left >= right || top >= bottom) continue;

      bounds.push({
        x: (left - field.left - gap) / scale,
        y: (top - field.top - gap) / scale,
        width: (right - left + 2 * gap) / scale,
        height: (bottom - top + 2 * gap) / scale,
      });
    }
    // Visit regions from the edge inward so a relocated cue clears the next.
    this.controlOverlayBoundsFromBottom = bounds.sort((a, b) => b.y - a.y);
    this.controlOverlayBoundsFromRight = [...bounds].sort((a, b) => b.x - a.x);
  }

  destroy(): void {
    if (this.destroyed) return;

    this.destroyed = true;
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.controlOverlays = [];
    this.controlOverlayBoundsFromBottom = [];
    this.controlOverlayBoundsFromRight = [];
    this.screenControls?.setScreenLayout(null);
    this.layout = null;
    this.lastValidLogicalViewSize = null;
    this.context = null;
    this.canvas = null;
    this.latestSnapshot = null;
    this.theme = null;
  }
}
