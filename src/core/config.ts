import balanceJson from '../data/balance.json';
import blocksJson from '../data/blocks.json';
import type { MatchRule } from './board/match';
import type { DamageConfig } from './combat/damage';
import type { BlockType } from './types';

export type EffectKind = 'physical' | 'magic' | 'shield' | 'heal' | 'gauge';

/** 효과 대상 지정. TODO(멀티): side 'ally' + pick 'all' / 'lowestHp' 로 파티원에게 쉴드·회복 */
export interface TargetRule {
  side: 'enemy' | 'ally';
  pick: 'self' | 'first' | 'all' | 'lowestHp' | 'random';
}

export interface BlockDef {
  name: string;
  effect: EffectKind;
  target: TargetRule;
  /** physical/magic/shield: 능력치 배율, heal: 최대 체력 비율, gauge: 게이지량 */
  power: number;
  /** 단계별 이름 (1~4단계) */
  tiers: string[];
}

export interface BalanceConfig {
  /** refillAvoidMatch: 새 블록이 바로 터지는 종류를 피할 확률 (0~1, 높을수록 연쇄가 적음) */
  board: { rows: number; cols: number; refillAvoidMatch: number };
  /** 터지는 모양 목록 (line3~5, square, L4, T4, L5, T5). 한 매치는 최대 5개 */
  match: MatchRule;
  chain: { multipliers: number[] };
  damage: DamageConfig & { magicDefenseIgnore: number };
  gauge: { max: number };
  /** 한 덩어리가 minGroupSize개 이상이거나, 한 턴에 매치가 minMatchesPerTurn번 이상이면 추가 턴 */
  extraTurn: { minGroupSize: number; minMatchesPerTurn: number; maxPerTurn: number };
  ai: { extraTurnValue: number; killBonus: number };
  timing: { aiPickMs: number };
}

export interface GameConfig {
  balance: BalanceConfig;
  blocks: Record<BlockType, BlockDef>;
}

export const DEFAULT_CONFIG: GameConfig = {
  balance: balanceJson as BalanceConfig,
  blocks: blocksJson as Record<BlockType, BlockDef>,
};
