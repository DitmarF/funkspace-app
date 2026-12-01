import type { FirearmDefinition } from "./WeaponDefinition.js";

type MagazineDefinition = Pick<
  FirearmDefinition,
  "magazineCapacity" | "reloadSeconds"
>;

/** Ammunition and reload deadline owned by one attempt. */
export interface MagazineState {
  readonly rounds: number;
  readonly reloadAtSeconds: number | null;
}

export function createMagazineState(
  definition: MagazineDefinition,
): MagazineState {
  return { rounds: definition.magazineCapacity, reloadAtSeconds: null };
}

/** Prepare the magazine change for a committed shot. */
export function spendMagazineRound(
  magazine: MagazineState,
  definition: MagazineDefinition,
  simulationTimeSeconds: number,
): MagazineState | null {
  if (
    magazine.rounds <= 0 ||
    magazine.reloadAtSeconds !== null ||
    !Number.isFinite(simulationTimeSeconds) ||
    simulationTimeSeconds < 0
  ) {
    return null;
  }

  const rounds = magazine.rounds - 1;
  if (rounds > 0) return { rounds, reloadAtSeconds: null };

  const reloadAtSeconds = simulationTimeSeconds + definition.reloadSeconds;
  if (
    !Number.isFinite(reloadAtSeconds) ||
    reloadAtSeconds <= simulationTimeSeconds
  ) {
    return null;
  }
  return { rounds, reloadAtSeconds };
}

/** Refill once when an active reload reaches its deadline. */
export function advanceMagazineReload(
  magazine: MagazineState,
  definition: MagazineDefinition,
  simulationTimeSeconds: number,
): MagazineState {
  if (
    magazine.reloadAtSeconds === null ||
    !Number.isFinite(simulationTimeSeconds) ||
    simulationTimeSeconds < magazine.reloadAtSeconds
  ) {
    return magazine;
  }

  return createMagazineState(definition);
}
