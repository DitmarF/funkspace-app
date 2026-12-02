interface AttackDefinition {
  readonly damage: number;
  readonly recoverySeconds: number;
  readonly reachUnits: number;
}

interface FirearmAttackDefinition extends AttackDefinition {
  readonly projectileSpeedUnitsPerSecond: number;
  readonly projectileCollisionRadius: number;
  readonly projectileTravelUnits: number;
  readonly magazineCapacity: number;
  readonly reloadSeconds: number;
}

interface GunDefinition extends FirearmAttackDefinition {
  readonly kind: "gun";
}

interface KnifeDefinition extends AttackDefinition {
  readonly kind: "knife";
  readonly arcDegrees: number;
}

interface ShotgunDefinition extends FirearmAttackDefinition {
  readonly kind: "shotgun";
  readonly pelletCount: number;
  /** Total angle between the two outer rays. */
  readonly pelletSpreadDegrees: number;
}

export type FirearmDefinition = GunDefinition | ShotgunDefinition;
export type WeaponDefinition = FirearmDefinition | KnifeDefinition;
export type WeaponKind = WeaponDefinition["kind"];

function assertFinitePositive(value: number, name: string): void {
  if (!Number.isFinite(value) || value <= 0) {
    throw new RangeError(`${name} must be finite and positive.`);
  }
}

function assertValidSquaredValue(value: number, name: string): void {
  assertFinitePositive(value, name);
  assertFinitePositive(value * value, `Squared ${name.toLowerCase()}`);
}

function assertPositiveCount(value: number, name: string): void {
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new RangeError(`${name} must be a positive safe integer.`);
  }
}

function validateFirearm(definition: FirearmDefinition): void {
  assertFinitePositive(
    definition.projectileSpeedUnitsPerSecond,
    "Projectile speed",
  );
  assertValidSquaredValue(
    definition.projectileCollisionRadius,
    "Projectile collision radius",
  );
  assertValidSquaredValue(
    definition.projectileTravelUnits,
    "Projectile travel",
  );
  assertFinitePositive(
    definition.projectileTravelUnits / definition.projectileSpeedUnitsPerSecond,
    "Projectile flight duration",
  );
  assertPositiveCount(definition.magazineCapacity, "Magazine capacity");
  assertFinitePositive(definition.reloadSeconds, "Reload duration");
}

function validateWeapon(definition: WeaponDefinition): void {
  assertFinitePositive(definition.damage, "Attack damage");
  assertFinitePositive(definition.recoverySeconds, "Attack recovery");
  assertValidSquaredValue(definition.reachUnits, "Acquisition reach");

  switch (definition.kind) {
    case "gun":
      validateFirearm(definition);
      break;
    case "knife":
      assertFinitePositive(definition.arcDegrees, "Knife arc");
      if (definition.arcDegrees > 360) {
        throw new RangeError("Knife arc cannot exceed 360 degrees.");
      }
      break;
    case "shotgun":
      validateFirearm(definition);
      assertPositiveCount(definition.pelletCount, "Pellet count");
      assertFinitePositive(definition.pelletSpreadDegrees, "Pellet spread");
      if (definition.pelletSpreadDegrees >= 360) {
        throw new RangeError("Pellet spread must be below 360 degrees.");
      }
      break;
    default:
      throw new RangeError("Unknown weapon kind.");
  }
}

export function createWeaponDefinition<T extends WeaponDefinition>(
  definition: T,
): Readonly<T> {
  const copy = { ...definition };
  validateWeapon(copy);
  return Object.freeze(copy);
}

const GUN_RANGE_UNITS = 134.4;
const SHOTGUN_RANGE_UNITS = GUN_RANGE_UNITS / 2;

/** Provisional WS-R2 tuning for the gun used by the automatic attack. */
export const GUN_DEFINITION = createWeaponDefinition({
  kind: "gun",
  damage: 1,
  recoverySeconds: 1.5,
  reachUnits: GUN_RANGE_UNITS,
  projectileSpeedUnitsPerSecond: 320,
  projectileCollisionRadius: 4,
  projectileTravelUnits: GUN_RANGE_UNITS,
  magazineCapacity: 10,
  reloadSeconds: 2,
});

export const KNIFE_DEFINITION = createWeaponDefinition({
  kind: "knife",
  damage: 1,
  recoverySeconds: 0.8,
  reachUnits: 48,
  arcDegrees: 120,
});

export const SHOTGUN_DEFINITION = createWeaponDefinition({
  kind: "shotgun",
  damage: 1,
  recoverySeconds: 1.5,
  reachUnits: SHOTGUN_RANGE_UNITS,
  projectileSpeedUnitsPerSecond: 320,
  projectileCollisionRadius: 4,
  projectileTravelUnits: SHOTGUN_RANGE_UNITS,
  magazineCapacity: 2,
  reloadSeconds: 2.5,
  pelletCount: 6,
  pelletSpreadDegrees: 45,
});
