import encountersJson from '../data/encounters.json';
import heroJson from '../data/hero.json';
import monstersJson from '../data/monsters.json';
import { makeParticipant, type AiProfile, type BaseStats, type Participant } from './combat/participant';
import type { HeroBuild } from './items/equip';

/** JSON 데이터 읽기. "_설명" 같은 메모 키는 건너뛴다 */
const withoutNotes = <T>(obj: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(obj).filter(([k]) => !k.startsWith('_'))) as Record<string, T>;

export interface MonsterDef {
  name: string;
  role: string;
  visual: string;
  ultimate: string;
  stats: BaseStats;
  ai: AiProfile;
}

export interface EncounterDef {
  name: string;
  timeLimit: boolean;
  /** 드랍 아이템 레벨 */
  ilvl: number;
  waves: string[];
}

export const HERO = heroJson as { name: string; ultimate: string; stats: BaseStats };
export const MONSTERS = withoutNotes<MonsterDef>(monstersJson);
export const ENCOUNTERS = withoutNotes<EncounterDef>(encountersJson);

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

export function makeMonster(key: string, index: number): Participant {
  const m = MONSTERS[key];
  if (!m) throw new Error(`몬스터 없음: ${key}`);
  return makeParticipant({
    id: `e${index + 1}`,
    name: m.name,
    team: 'enemy',
    stats: m.stats,
    controller: 'ai',
    ai: m.ai,
    visual: m.visual,
    ultimate: m.ultimate,
  });
}
