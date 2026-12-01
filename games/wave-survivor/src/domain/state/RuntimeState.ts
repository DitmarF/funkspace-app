import {
  PROTOTYPE_WORLD,
  type WorldDefinition,
} from "../arena/WorldDefinition.js";
import { INITIAL_ATTACK_FACING } from "../combat/AttackFacing.js";
import type { KnifeSweepSector } from "../combat/KnifeSweep.js";
import {
  createMagazineState,
  type MagazineState,
} from "../combat/MagazineState.js";
import {
  GUN_DEFINITION,
  SHOTGUN_DEFINITION,
  type WeaponKind,
} from "../combat/WeaponDefinition.js";
import type { EnemyState } from "../enemies/index.js";
import type { LogicalPosition } from "../geometry/index.js";
import { INITIAL_DASH_DIRECTION, type DashBurst } from "../movement/Dash.js";
import {
  ZERO_MOVEMENT_INTENT,
  type MovementIntent,
} from "../movement/index.js";
import type { ProjectileState } from "../projectiles/index.js";
import type { RunResult } from "../result/RunResult.js";
import {
  createInitialRunUpgradeState,
  type RunUpgradeState,
  type UpgradeId,
} from "../upgrades/index.js";
import {
  createWaveScheduleProgress,
  PROVISIONAL_RUN_DEFINITION,
  type WaveScheduleProgress,
} from "../waves/index.js";

/** Initial movement tuning value; subject to playtesting and balance changes. */
export const PROVISIONAL_PLAYER_SPEED_UNITS_PER_SECOND = 120;

/** Provisional Gate 1 player-health tuning; subject to playtesting. */
export const PROVISIONAL_PLAYER_MAXIMUM_HEALTH = 3;

/** Session lifecycle phases that affect deterministic runtime updates. */
export type RuntimePhase =
  | "idle"
  | "playing"
  | "wave-cleared"
  | "choosing-upgrade"
  | "paused"
  | "lost"
  | "won";

/** Complete mutable runtime state for the single player. */
export interface PlayerState {
  position: LogicalPosition;
  collisionRadius: number;
  /** Immutable run base; effective speed is derived from upgrade levels. */
  readonly movementSpeedUnitsPerSecond: number;
  /** Immutable run base; effective maximum is derived from upgrade levels. */
  readonly maximumHealth: number;
  currentHealth: number;
  invulnerableUntilSeconds: number;
}

/** Minimal deterministic state owned by one Wave Survivor game session. */
export interface RuntimeState {
  readonly world: WorldDefinition;
  /** Single lifecycle authority for the current game session. */
  phase: RuntimePhase;
  /** Committed once at completion; frozen and detached from mutable run state. */
  result: RunResult | null;
  simulationTimeSeconds: number;
  movementIntent: MovementIntent;
  lastMovementDirection: Readonly<LogicalPosition>;
  activeDash: DashBurst | null;
  dashReadyAtSeconds: number;
  player: PlayerState;
  upgrades: Readonly<RunUpgradeState>;
  pendingUpgradeOptionIds: readonly UpgradeId[];
  enemies: EnemyState[];
  nextEnemyId: number;
  /** Normal schedule is the progression authority; null means the final boss. */
  waveSchedule: WaveScheduleProgress | null;
  /** The final upgrade was chosen, and the encounter awaits a legal entry. */
  bossEntryPending: boolean;
  projectiles: ProjectileState[];
  nextProjectileId: number;
  selectedWeapon: WeaponKind;
  gunMagazine: MagazineState;
  shotgunMagazine: MagazineState;
  attackFacing: Readonly<LogicalPosition>;
  activeKnifeSweep: {
    readonly sector: KnifeSweepSector;
    readonly expiresAtSeconds: number;
  } | null;
  nextAttackAtSeconds: number;
  killCount: number;
}

/** Create a fresh session ready to be owned by the application controller. */
export function createInitialRuntimeState(
  world: WorldDefinition = PROTOTYPE_WORLD,
): RuntimeState {
  return {
    world,
    phase: "idle",
    result: null,
    simulationTimeSeconds: 0,
    movementIntent: ZERO_MOVEMENT_INTENT,
    lastMovementDirection: INITIAL_DASH_DIRECTION,
    activeDash: null,
    dashReadyAtSeconds: 0,
    player: {
      position: { ...world.playerStart },
      collisionRadius: world.playerCollisionRadius,
      movementSpeedUnitsPerSecond: PROVISIONAL_PLAYER_SPEED_UNITS_PER_SECOND,
      maximumHealth: PROVISIONAL_PLAYER_MAXIMUM_HEALTH,
      currentHealth: PROVISIONAL_PLAYER_MAXIMUM_HEALTH,
      invulnerableUntilSeconds: 0,
    },
    upgrades: createInitialRunUpgradeState(),
    pendingUpgradeOptionIds: Object.freeze([]),
    enemies: [],
    nextEnemyId: 1,
    waveSchedule: createWaveScheduleProgress(
      1,
      PROVISIONAL_RUN_DEFINITION.normalWaves[0],
    ),
    bossEntryPending: false,
    projectiles: [],
    nextProjectileId: 1,
    selectedWeapon: GUN_DEFINITION.kind,
    gunMagazine: createMagazineState(GUN_DEFINITION),
    shotgunMagazine: createMagazineState(SHOTGUN_DEFINITION),
    attackFacing: INITIAL_ATTACK_FACING,
    activeKnifeSweep: null,
    nextAttackAtSeconds: 0,
    killCount: 0,
  };
}
