import balanceJson from '../data/balance.json';
import blocksJson from '../data/blocks.json';
import ultimatesJson from '../data/ultimates.json';
import type { MatchRule } from './board/match';
import type { DamageConfig } from './combat/damage';
import type { BlockType } from './types';

export type EffectKind = 'physical' | 'magic' | 'parry' | 'heal' | 'gauge';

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
  /** 단계별 이름 (1~3단계) */
  tiers: string[];
  /** parry: 단계별 피해 감소율, 최고 단계 반격 비율 */
  parry?: number[];
  counter?: number;
}

export type Element = 'physical' | 'magic' | 'true';
export type StatKey = 'atk' | 'mag' | 'def';

export type UltimateEffect =
  | { kind: 'damage'; element: Element; stat: StatKey; mult: number; hits?: number; lifesteal?: number }
  | { kind: 'shield'; stat: StatKey; mult: number }
  | { kind: 'heal'; pct: number }
  /** stun: 상대의 다음 턴 건너뛰기 / weaken: 공격력 value만큼 감소 / reflect: 받은 피해의 value를 되돌림 */
  | { kind: 'status'; status: 'stun' | 'weaken' | 'reflect'; target: 'enemy' | 'self'; turns: number; value: number }
  /** 보드에서 가장 많은 블록 종류를 to로 바꾸고 바로 터뜨림 */
  | { kind: 'convert'; to: BlockType }
  /** 피의 의식: 무작위 블록 count개를 보드에서 가장 많은 종류로 바꾸고 터뜨림 */
  | { kind: 'ritual'; count: number }
  /** 운명 정렬: 5개 이상 매치를 만들 수 있는 자리가 생기도록 보드를 다시 짬 */
  | { kind: 'arrange' }

export interface UltimateDef {
  name: string;
  effects: UltimateEffect[];
}

export interface BalanceConfig {
  /** refillAvoidMatch: 새 블록이 바로 터지는 종류를 피할 확률 (0~1, 높을수록 연쇄가 적음) */
  board: { rows: number; cols: number; refillAvoidMatch: number };
  /** 터지는 모양 목록 (line3~5, square, L4, T4, L5, T5). 한 매치는 최대 5개 */
  match: MatchRule;
  /** bigMatchSize개 이상 한 번에 맞추면 bigMatchTier 단계로 바로 쌓임 */
  chain: { multipliers: number[]; bigMatchSize: number; bigMatchTier: number };
  damage: DamageConfig & { magicDefenseIgnore: number };
  gauge: { max: number };
  /** shapes 중 하나를 맞추거나, 한 턴에 매치가 minMatchesPerTurn번 이상이면 추가 턴 */
  extraTurn: { shapes: string[]; minMatchesPerTurn: number; maxPerTurn: number };
  timer: { baseSeconds: number; heartbeatSeconds: number };
  /** 저주 블록 하나당 내 턴마다 최대 체력의 몇 % 피해, 제한 시간이 줄어도 최소 몇 초 */
  special: { curseDamagePct: number; minTimeSeconds: number; runeChance: number };
  items: { statGrowth: number; affixCount: Record<'normal' | 'rare' | 'unique' | 'set', [number, number]>; bagSize: number };
  stage: { fullHealOnStageStart: boolean; deathGoldLossRate: number; keepItemsOnDeath: boolean };
  ai: { extraTurnValue: number; killBonus: number };
  timing: { aiPickMs: number };
}

export interface GameConfig {
  balance: BalanceConfig;
  blocks: Record<BlockType, BlockDef>;
  ultimates: Record<string, UltimateDef>;
}

const withoutNotes = <T>(obj: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(obj).filter(([k]) => !k.startsWith('_'))) as Record<string, T>;

export const DEFAULT_CONFIG: GameConfig = {
  balance: balanceJson as unknown as BalanceConfig,
  blocks: blocksJson as Record<BlockType, BlockDef>,
  ultimates: withoutNotes<UltimateDef>(ultimatesJson),
};
