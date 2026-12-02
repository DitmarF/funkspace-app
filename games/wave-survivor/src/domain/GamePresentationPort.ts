import type { GameTheme } from "../GameTheme.js";
import type { LogicalViewSize } from "./arena/WorldView.js";
import type { KnifeSweepSector } from "./combat/KnifeSweep.js";
import type { FirearmDefinition } from "./combat/WeaponDefinition.js";
import type { EnemyPhase } from "./enemies/EnemyState.js";
import type { BossActionTelegraph } from "./enemies/ChargerBoss.js";
import type { LogicalPosition } from "./geometry/LogicalPosition.js";
import type { RuntimePhase } from "./state/RuntimeState.js";
import type { PerimeterEdge } from "./spawning/PerimeterSampling.js";

/** Immutable enemy data required by the Canvas renderer. */
export interface EnemyRenderSnapshot {
  /** Static directional warning during the deliberate boss entry only. */
  readonly entryWarning?: "boss";
  readonly bossEntrySide?: PerimeterEdge;
  /** Domain-owned action timing and bounded physical charge corridor. */
  readonly bossAction?: BossActionTelegraph;
  readonly id: number;
  readonly phase: EnemyPhase;
  readonly x: number;
  readonly y: number;
  readonly collisionRadius: number;
}

/** Immutable projectile data required by the Canvas renderer. */
export interface ProjectileRenderSnapshot {
  readonly id: number;
  readonly x: number;
  readonly y: number;
  readonly weaponKind: FirearmDefinition["kind"];
}

/** Virtual-joystick geometry in logical screen units, independent of the camera. */
export interface JoystickRenderSnapshot {
  readonly active: boolean;
  readonly centerX: number;
  readonly centerY: number;
  readonly baseRadius: number;
  readonly knobX: number;
  readonly knobY: number;
  readonly knobRadius: number;
}

/** Immutable session view. Actor positions and radii are in world units. */
export interface GameRenderSnapshot {
  readonly phase: RuntimePhase;
  readonly simulationTimeSeconds: number;
  readonly playerX: number;
  readonly playerY: number;
  readonly playerCollisionRadius: number;
  readonly playerCurrentHealth: number;
  readonly playerMaximumHealth: number;
  readonly isPlayerInvulnerable: boolean;
  readonly dashFacing?: Readonly<LogicalPosition>;
  readonly killCount: number;
  /** The sole living normal enemy after the last scheduled spawn. */
  readonly lastNormalEnemyId?: number;
  readonly enemies: readonly EnemyRenderSnapshot[];
  readonly projectiles: readonly ProjectileRenderSnapshot[];
  /** Selected weapon center-to-center reach during play and pause. */
  readonly weaponReachUnits?: number;
  readonly knifeFacing?: Readonly<LogicalPosition>;
  readonly knifeSweep?: KnifeSweepSector;
  readonly joystick: JoystickRenderSnapshot | null;
}

/** Application-facing boundary for the active game renderer. */
export interface GamePresentationPort {
  /** Last usable view in logical units, independent of CSS and device pixels. */
  readLogicalViewSize?(): LogicalViewSize | null;
  render(snapshot: GameRenderSnapshot): void;
  setTheme(theme: GameTheme): void;
  destroy(): void;
}
