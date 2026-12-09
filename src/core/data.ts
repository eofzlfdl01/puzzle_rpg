import ch1Json from '../data/chapters/ch1.json';
import heroJson from '../data/hero.json';
import monstersJson from '../data/monsters.json';
import {
  makeParticipant,
  type AiProfile,
  type BaseStats,
  type Mods,
  type Participant,
  type Tag,
  type Traits,
} from './combat/participant';
import type { HeroBuild } from './items/equip';
import type { BlockType } from './types';

/** JSON 데이터 읽기. "_설명" 같은 메모 키는 건너뛴다 */
const withoutNotes = <T>(obj: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(obj).filter(([k]) => !k.startsWith('_'))) as Record<string, T>;

export type BossRank = 'mid' | 'field';

export interface MonsterDef {
  name: string;
  role: string;
  visual: string;
  ultimate: string;
  stats: BaseStats;
  ai: AiProfile;
  boss?: BossRank;
  traits?: Traits;
  mods?: Partial<Mods>;
  blockBonus?: Partial<Record<BlockType, number>>;
}

/** 한 번의 전투 구성 (스테이지에서 만들어짐) */
export interface EncounterDef {
  name: string;
  timeLimit: boolean;
  /** 드랍 아이템 레벨 */
  ilvl: number;
  waves: string[];
}

export interface StageDef {
  no: number;
  name: string;
  waves: string[];
  ilvl: number;
  /** 몬스터 능력치 배율 */
  scale: number;
  timeLimit: boolean;
  boss?: BossRank;
}

export interface ChapterDef {
  id: number;
  name: string;
  background: string;
  eliteChance: number;
  campAfter: number;
  stages: StageDef[];
}

export const HERO = heroJson as unknown as { name: string; ultimate: string; stats: BaseStats };
export const MONSTERS = withoutNotes<MonsterDef>(monstersJson);
export const CHAPTERS: Record<number, ChapterDef> = { 1: ch1Json as unknown as ChapterDef };

export const stageKey = (chapter: number, stage: number) => `${chapter}-${stage}`;

/** 주인공. build가 있으면 장비를 반영한 능력치·효과·필살기를 쓴다 */
export function makeHero(build?: HeroBuild): Participant {
  return makeParticipant({
    id: 'hero',
    name: HERO.name,
    team: 'player',
    stats: build?.stats ?? HERO.stats,
    mods: build?.mods,
    controller: 'local',
    visual: 'hero',
    ultimate: build?.ultimate ?? HERO.ultimate,
  });
}

export interface MonsterOpts {
  /** 스테이지 능력치 배율 (체력·공격력·마법력) */
  scale?: number;
  /** 정예: 더 강하고 드랍이 좋음 */
  elite?: boolean;
  id?: string;
}

/** 정예 보정 (붉은 눈) */
export const ELITE = { hp: 1.6, atk: 1.25, def: 1.2, mistakeMult: 0.7 };

export function makeMonster(key: string, index: number, opts: MonsterOpts = {}): Participant {
  const m = MONSTERS[key];
  if (!m) throw new Error(`몬스터 없음: ${key}`);
  const scale = opts.scale ?? 1;
  const elite = !!opts.elite && !m.boss;
  const stats: BaseStats = {
    ...m.stats,
    maxHp: Math.round(m.stats.maxHp * scale * (elite ? ELITE.hp : 1)),
    atk: Math.round(m.stats.atk * scale * (elite ? ELITE.atk : 1)),
    mag: Math.round(m.stats.mag * scale * (elite ? ELITE.atk : 1)),
    def: Math.round(m.stats.def * (elite ? ELITE.def : 1)),
    blockBonus: m.blockBonus as Record<BlockType, number> | undefined,
  };
  const tags: Tag[] = [];
  if (elite) tags.push('elite');
  if (m.boss) tags.push(m.boss === 'mid' ? 'boss-mid' : 'boss-field');
  return makeParticipant({
    id: opts.id ?? `e${index + 1}`,
    name: elite ? `정예 ${m.name}` : m.name,
    team: 'enemy',
    stats,
    controller: 'ai',
    ai: elite ? { ...m.ai, mistakeChance: m.ai.mistakeChance * ELITE.mistakeMult } : m.ai,
    visual: m.visual,
    ultimate: m.ultimate,
    mods: m.mods,
    tags,
    traits: m.traits,
  });
}
