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
  /** 마법 피해 감소 (0.1 = 10%) */
  magicResist: number;
}

/** 장비 옵션·유니크·세트에서 오는 퍼즐 연동 효과. 모두 더해지는 수치 (0 = 없음) */
export const MOD_KEYS = [
  'chainMomentum',
  'mergeMastery',
  'executioner',
  'firstStrike',
  'perfectShape',
  'squareGuard',
  'quickHands',
  'extraTime',
  'extraTurnEase',
  'extraTurnFury',
  'shieldBash',
  'overheal',
  'arcaneRift',
  'bloodlust',
  'soulSiphon',
  'denial',
  'soulVessel',
  'reaperScythe',
  'ironRetort',
  'thorns',
  // 유니크·세트 고유 효과
  'executeMaxHpPct',
  'shieldBreakGauge',
  'critGauge',
  'magicEcho',
  'alwaysFirst',
  'gaugePerTurn',
  'postUltDouble',
  // 고행자 빌드 (맞으면서 이기기)
  'painFeed',
  'counterBoost',
  'retributionHeal',
  'parryBonus',
  'retribution',
  // 3단계 수단
  'runeFinder',
  'lingeringEcho',
] as const;
export type ModKey = (typeof MOD_KEYS)[number];
export type Mods = Record<ModKey, number>;

export const emptyMods = (): Mods => Object.fromEntries(MOD_KEYS.map((k) => [k, 0])) as Mods;

/** 상태 이상 / 버프 */
export interface Status {
  kind: 'stun' | 'weaken' | 'reflect';
  /** 남은 턴 (주인의 턴 기준) */
  turns: number;
  value: number;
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
  /** 해골(게이지)을 얼마나 중시하는지 (기본 1) */
  skullWeight?: number;
}

/** 보스 특수 패턴 */
export interface Traits {
  /** 체력이 이 비율 아래로 내려가면 summonMonster를 한 번 소환 */
  summonAtHpPct?: number;
  summonMonster?: string;
  /** 독: 살아 있는 동안 상대 턴이 시작될 때마다 상대 최대 체력의 이 비율만큼 피해 */
  poison?: number;
  /** 상대의 퍼즐 제한 시간을 이 초만큼 줄임 */
  timeReduce?: number;
  /** 자기 턴이 끝날 때 저주·사슬 블록을 이 개수만큼 만듦 (disruptChance 확률로) */
  curseBlocks?: number;
  chainBlocks?: number;
  disruptChance?: number;
  /** n번째 턴마다 힘을 모아 필살기 (게이지를 가득 채움) */
  chargeEvery?: number;
  /** n번째 턴마다 보드를 뒤섞음 */
  shuffleEvery?: number;
  /** 등장할 때 상대 능력치를 이 비율로 복사 */
  copyStats?: number;
}

/** elite: 정예(붉은 눈) / boss-mid, boss-field: 보스 / summon: 소환수 (드랍 없음, 연전 교체 안 함) */
export type Tag = 'elite' | 'boss-mid' | 'boss-field' | 'summon';

export interface Participant {
  id: string;
  name: string;
  team: Team;
  stats: Stats;
  mods: Mods;
  statuses: Status[];
  hp: number;
  shield: number;
  /** 패링: 다음 내 턴 시작까지 받는 피해 감소율 (0~0.9), parryCounter: 흘린 피해 중 되돌려줄 비율 */
  parry: number;
  parryCounter: number;
  gauge: number;
  controller: ControllerKind;
  ai?: AiProfile;
  /** 화면에서 쓸 외형 키 */
  visual: string;
  /** 필살기 id (ultimates.json). 주인공은 목걸이에서 결정 */
  ultimate: string;
  tags: Tag[];
  traits: Traits;
}

export type BaseStats = Omit<Stats, 'blockBonus' | 'damageTakenReduction' | 'magicResist'> &
  Partial<Pick<Stats, 'blockBonus' | 'damageTakenReduction' | 'magicResist'>>;

export function makeStats(base: BaseStats): Stats {
  const blockBonus = Object.fromEntries(BLOCK_TYPES.map((t) => [t, 0])) as Record<BlockType, number>;
  return {
    ...base,
    blockBonus: { ...blockBonus, ...base.blockBonus },
    damageTakenReduction: base.damageTakenReduction ?? 0,
    magicResist: base.magicResist ?? 0,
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
  mods?: Partial<Mods>;
  tags?: Tag[];
  traits?: Traits;
}): Participant {
  const stats = makeStats(opts.stats);
  return {
    ...opts,
    ultimate: opts.ultimate ?? 'strike',
    tags: opts.tags ?? [],
    traits: opts.traits ?? {},
    stats,
    mods: { ...emptyMods(), ...opts.mods },
    statuses: [],
    hp: stats.maxHp,
    shield: 0,
    parry: 0,
    parryCounter: 0,
    gauge: 0,
  };
}

export const isAlive = (p: Participant) => p.hp > 0;

export const statusOf = (p: Participant, kind: Status['kind']) => p.statuses.find((s) => s.kind === kind);
