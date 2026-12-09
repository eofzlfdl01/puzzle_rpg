import { BLOCK_TYPES, type BlockType, type Team } from '../types';

export interface Stats {
  maxHp: number;
  atk: number;
  mag: number;
  def: number;
  speed: number;
  critChance: number;
  critDamage: number;
  lifesteal: number;
  /** 블록 효과 +% (0.1 = +10%). 장비의 퍼즐 연동 옵션이 여기에 더해진다 */
  blockBonus: Record<BlockType, number>;
  /** 받는 피해 감소 (0.1 = 10%) */
  damageTakenReduction: number;
}

/**
 * 이 참가자의 수가 어디서 오는가.
 * TODO(멀티): 'remote' = 네트워크로 받은 수. 전투 로직은 출처와 무관하게 같은 tryMove()를 쓴다.
 */
export type ControllerKind = 'local' | 'ai' | 'remote';

export interface AiProfile {
  /** 일부러 차선책을 고를 확률 */
  mistakeChance: number;
  /** 차선책을 고를 때 상위 몇 개 안에서 고를지 */
  topN: number;
}

export interface Participant {
  id: string;
  name: string;
  team: Team;
  stats: Stats;
  hp: number;
  shield: number;
  gauge: number;
  controller: ControllerKind;
  ai?: AiProfile;
  /** 화면에서 쓸 외형 키 */
  visual: string;
  /** 필살기 id (ultimates.json). TODO(3단계): 주인공은 목걸이에서 결정 */
  ultimate: string;
}

export type BaseStats = Omit<Stats, 'blockBonus' | 'damageTakenReduction'> &
  Partial<Pick<Stats, 'blockBonus' | 'damageTakenReduction'>>;

export function makeStats(base: BaseStats): Stats {
  const blockBonus = Object.fromEntries(BLOCK_TYPES.map((t) => [t, 0])) as Record<BlockType, number>;
  return {
    ...base,
    blockBonus: { ...blockBonus, ...base.blockBonus },
    damageTakenReduction: base.damageTakenReduction ?? 0,
  };
}

export function makeParticipant(opts: {
  id: string;
  name: string;
  team: Team;
  stats: BaseStats;
  controller: ControllerKind;
  ai?: AiProfile;
  visual: string;
  ultimate?: string;
}): Participant {
  const stats = makeStats(opts.stats);
  return { ...opts, ultimate: opts.ultimate ?? 'strike', stats, hp: stats.maxHp, shield: 0, gauge: 0 };
}

export const isAlive = (p: Participant) => p.hp > 0;
