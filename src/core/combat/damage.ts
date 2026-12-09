export interface DamageConfig {
  /** 피해 감소율 = 방어 / (방어 + defenseConstant) */
  defenseConstant: number;
  minDamage: number;
}

export function defenseReduction(def: number, defenseConstant: number): number {
  return def <= 0 ? 0 : def / (def + defenseConstant);
}

/**
 * 방어를 적용한 피해. defenseIgnore는 무시할 방어 비율 (마법 0.5 = 방어 절반만 적용).
 * 원래 피해가 0보다 크면 최소 minDamage.
 */
export function mitigate(raw: number, def: number, defenseIgnore: number, cfg: DamageConfig): number {
  if (raw <= 0) return 0;
  const effDef = Math.max(0, def * (1 - defenseIgnore));
  return Math.max(cfg.minDamage, Math.round(raw * (1 - defenseReduction(effDef, cfg.defenseConstant))));
}

/** 쉴드가 먼저 피해를 흡수 */
export function absorbWithShield(damage: number, shield: number) {
  const absorbed = Math.min(shield, damage);
  return { absorbed, toHp: damage - absorbed, shieldLeft: shield - absorbed };
}
