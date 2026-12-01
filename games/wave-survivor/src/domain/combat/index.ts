export {
  createWeaponDefinition,
  GUN_DEFINITION,
  KNIFE_DEFINITION,
  SHOTGUN_DEFINITION,
} from "./WeaponDefinition.js";
export type {
  FirearmDefinition,
  WeaponDefinition,
} from "./WeaponDefinition.js";
export { findNearestTargetableEnemy } from "./NearestEnemyTarget.js";
export {
  isPlayerInvulnerable,
  PROVISIONAL_PLAYER_INVULNERABILITY_DURATION_SECONDS,
  resolvePlayerContactDamage,
} from "./PlayerContactDamage.js";
export { resolveProjectileHit } from "./ProjectileHitResolution.js";
