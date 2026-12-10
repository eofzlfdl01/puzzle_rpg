import affixesJson from '../../data/items/affixes.json';
import basesJson from '../../data/items/bases.json';
import setsJson from '../../data/items/sets.json';
import uniquesJson from '../../data/items/uniques.json';
import lootJson from '../../data/loot.json';
import type { ModKey, Stats } from '../combat/participant';
import type { BlockType } from '../types';

const withoutNotes = <T>(obj: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(obj).filter(([k]) => !k.startsWith('_'))) as Record<string, T>;

export type ItemKind = 'weapon' | 'offhand' | 'helmet' | 'armor' | 'gloves' | 'boots' | 'necklace' | 'ring';
export type ItemClass = 'sword1h' | 'mace' | 'greatsword' | 'axe' | 'bow' | 'shield' | 'grimoire';
export type Grade = 'normal' | 'rare' | 'unique' | 'set';
export type ValueFormat = 'flat' | 'pct' | 'sec';

/** 장비 칸 (반지는 두 개) */
export const SLOTS = ['weapon', 'offhand', 'helmet', 'armor', 'gloves', 'boots', 'necklace', 'ring1', 'ring2'] as const;
export type Slot = (typeof SLOTS)[number];
export const SLOT_NAMES: Record<Slot, string> = {
  weapon: '무기',
  offhand: '보조무기',
  helmet: '투구',
  armor: '갑옷',
  gloves: '장갑',
  boots: '신발',
  necklace: '목걸이',
  ring1: '반지',
  ring2: '반지',
};
export const kindOfSlot = (s: Slot): ItemKind => (s === 'ring1' || s === 'ring2' ? 'ring' : s);

/** 아이템이 줄 수 있는 능력치 (숫자인 것만) */
export type StatKey = Exclude<keyof Stats, 'blockBonus'>;

export interface BaseDef {
  name: string;
  kind: ItemKind;
  class?: ItemClass;
  twoHanded?: boolean;
  visual: string;
  stats: Partial<Record<StatKey, number>>;
  /** 반지처럼 옵션이 하나 더 붙는 기본형 */
  extraAffix?: number;
  /** 목걸이: 필살기 */
  ultimate?: string;
  minIlvl: number;
}

export interface AffixDef {
  name: string;
  prefix: string;
  kind: 'stat' | 'block' | 'mod';
  key: string;
  format: ValueFormat;
  text?: string;
  range: [number, number];
  scales?: boolean;
  slots: ItemKind[];
  classes?: ItemClass[];
  weight: number;
}

export interface UniqueDef {
  name: string;
  base: string;
  text: string;
  effect: { key: ModKey; value: number; format: ValueFormat };
}

export interface SetBonus {
  text: string;
  stats?: Partial<Record<StatKey, number>>;
  blocks?: Partial<Record<BlockType, number>>;
  mods?: Partial<Record<ModKey, number>>;
}

export interface SetDef {
  name: string;
  chapter: number;
  /** 여러 챕터에서 나오는 세트 */
  chapters?: number[];
  pieces: string[];
  bonuses: Record<string, SetBonus>;
}

export interface LootTable {
  dropChance: number;
  grades: Record<Grade, number>;
  gold: [number, number];
}

/** 강화 재료 (5단계에서 사용) */
export const MATERIALS = { enhance: '강화 주문서', protect: '파괴 방지 주문서', downProtect: '하락 방지 주문서', shard: '마력 조각' } as const;
export type MaterialKey = keyof typeof MATERIALS;

export interface BossLoot extends Partial<LootTable> {
  setGuaranteed?: boolean;
  materials?: Partial<Record<MaterialKey, [number, number] | { chance: number; count: number }>>;
}

export const BASES = withoutNotes<BaseDef>(basesJson);
export const AFFIXES = withoutNotes<AffixDef>(affixesJson);
export const UNIQUES = withoutNotes<UniqueDef>(uniquesJson);
export const SETS = withoutNotes<SetDef>(setsJson);
export const LOOT = lootJson as unknown as {
  default: LootTable;
  monsters: Record<string, Partial<LootTable>>;
  elite: { dropChanceBonus: number; gradeMult: Record<Grade, number>; goldMult: number };
  bosses: Record<'mid' | 'field', BossLoot>;
};

export function lootTableFor(monsterKey: string): LootTable {
  return { ...LOOT.default, ...LOOT.monsters[monsterKey] };
}

export const GRADE_NAMES: Record<Grade, string> = { normal: '노말', rare: '레어', unique: '유니크', set: '세트' };

/** 수치를 사람이 읽는 글자로 */
export function formatValue(v: number, format: ValueFormat): string {
  if (format === 'pct') {
    const p = v * 100;
    return `${Number.isInteger(Math.round(p * 10) / 10) ? Math.round(p) : (Math.round(p * 10) / 10).toFixed(1)}%`;
  }
  if (format === 'sec') return `${v}초`;
  return String(v);
}
