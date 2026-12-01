import type { WeaponKind } from "./domain/combat/WeaponDefinition.js";
import type { RuntimePhase } from "./domain/state/RuntimeState.js";

interface FirearmAmmoSnapshot {
  readonly rounds: number;
  readonly capacity: number;
  readonly isReloading: boolean;
}

/** Discrete, immutable game state that a semantic host may present. */
export interface GameStatusSnapshot {
  readonly phase: RuntimePhase;
  readonly waveNumber: number;
  readonly currentHealth: number;
  readonly maximumHealth: number;
  readonly killCount: number;
  readonly selectedWeapon: WeaponKind;
  readonly gunAmmo: FirearmAmmoSnapshot;
  readonly shotgunAmmo: FirearmAmmoSnapshot;
  readonly dashReady: boolean;
}
