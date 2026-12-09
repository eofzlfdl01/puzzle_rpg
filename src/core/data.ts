import ch1Json from '../data/chapters/ch1.json';
import ch2Json from '../data/chapters/ch2.json';
import ch3Json from '../data/chapters/ch3.json';
import ch4Json from '../data/chapters/ch4.json';
import ch5Json from '../data/chapters/ch5.json';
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
  /** 몬스터 체력 배율 (atkScale이 없으면 공격력·마법력에도 같은 배율) */
  scale: number;
  /** 몬스터 공격력·마법력 배율 */
  atkScale?: number;
  timeLimit: boolean;
  boss?: BossRank;
}

export interface ChapterDef {
  id: number;
  name: string;
  background: string;
  eliteChance: number;
  campAfter: number;
  /** 보물 상자(미믹): after 스테이지를 깨면 지도에 나타남 */
  chest?: { monster: string; after: number };
  stages: StageDef[];
}

export const HERO = heroJson as unknown as { name: string; ultimate: string; stats: BaseStats };
export const MONSTERS = withoutNotes<MonsterDef>(monstersJson);
export const CHAPTERS: Record<number, ChapterDef> = Object.fromEntries(
  [ch1Json, ch2Json, ch3Json, ch4Json, ch5Json].map((c) => [c.id, c as unknown as ChapterDef]),
);
export const LAST_CHAPTER = 5;

/** 이 챕터가 열려 있는가 (앞 챕터의 마지막 스테이지를 깨면 열림) */
export function chapterOpen(chapter: number, cleared: string[]): boolean {
  if (chapter <= 1) return true;
  const prev = CHAPTERS[chapter - 1];
  return !!prev && cleared.includes(stageKey(prev.id, prev.stages.length));
}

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
  /** 공격력·마법력만 따로 키울 때 */
  atkScale?: number;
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
  const atkScale = opts.atkScale ?? scale;
  const elite = !!opts.elite && !m.boss;
  const stats: BaseStats = {
    ...m.stats,
    maxHp: Math.round(m.stats.maxHp * scale * (elite ? ELITE.hp : 1)),
    atk: Math.round(m.stats.atk * atkScale * (elite ? ELITE.atk : 1)),
    mag: Math.round(m.stats.mag * atkScale * (elite ? ELITE.atk : 1)),
    // 방어는 챕터가 올라가도 절반 정도만 오른다 (탱커가 너무 단단해지지 않게)
    def: Math.round(m.stats.def * (1 + (scale - 1) * 0.5) * (elite ? ELITE.def : 1)),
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
