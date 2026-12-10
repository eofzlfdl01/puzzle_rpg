import type { ChainEntry } from '../chain';
import type { GameConfig, TargetRule } from '../config';
import type { Rng } from '../rng';
import { mitigate } from './damage';
import { isAlive, type Participant } from './participant';

export function selectTargets(
  actor: Participant,
  all: Participant[],
  rule: TargetRule,
  rng: Rng,
): Participant[] {
  if (rule.pick === 'self') return isAlive(actor) ? [actor] : [];
  const pool = all.filter((p) => isAlive(p) && (rule.side === 'ally') === (p.team === actor.team));
  if (pool.length === 0) return [];
  switch (rule.pick) {
    case 'first':
      return [pool[0]];
    case 'all':
      return pool;
    case 'lowestHp':
      return [pool.reduce((a, b) => (b.hp / b.stats.maxHp < a.hp / a.stats.maxHp ? b : a))];
    case 'random':
      return [rng.pick(pool)];
  }
}

/** 방어·치명타 적용 전의 기본 수치 */
export function baseAmount(actor: Participant, target: Participant, entry: ChainEntry, cfg: GameConfig): number {
  const def = cfg.blocks[entry.type];
  const mult = cfg.balance.chain.multipliers[entry.tier - 1];
  const bonus = 1 + actor.stats.blockBonus[entry.type];
  switch (def.effect) {
    case 'physical':
      return actor.stats.atk * def.power * mult * bonus;
    case 'magic':
      return actor.stats.mag * def.power * mult * bonus;
    case 'parry':
      // 감소율 (배율·쉴드 개념 없음). 옵션으로 올려도 최대 90%
      return Math.min(0.9, (def.parry?.[entry.tier - 1] ?? 0) * bonus);
    case 'heal':
      return Math.round(target.stats.maxHp * def.power * mult * bonus);
    case 'gauge':
      return Math.round(def.power * mult * bonus);
  }
}

/** 치명타 없이 예상되는 실제 피해 (AI 평가·미리 보기용) */
export function estimateDamage(actor: Participant, target: Participant, entry: ChainEntry, cfg: GameConfig): number {
  const def = cfg.blocks[entry.type];
  const ignore = def.effect === 'magic' ? cfg.balance.damage.magicDefenseIgnore : 0;
  const dmg = mitigate(baseAmount(actor, target, entry, cfg), target.stats.def, ignore, cfg.balance.damage);
  return Math.max(cfg.balance.damage.minDamage, Math.round(dmg * (1 - target.stats.damageTakenReduction)));
}
