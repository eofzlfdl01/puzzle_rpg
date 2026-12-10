import type { Rng } from '../rng';
import enhanceJson from '../../data/enhance.json';

const ENHANCE = enhanceJson as { statBonus: number[]; affixBonus: number[] };
const at = (arr: number[], n: number) => arr[Math.min(n, arr.length - 1)] ?? 0;
import { AFFIXES, BASES, SETS, UNIQUES, formatValue, type AffixDef, type Grade, type ItemKind, type StatKey } from './defs';

/** 실제로 가지고 있는 아이템 하나 (저장 파일에 그대로 들어감) */
export interface Item {
  uid: string;
  base: string;
  grade: Grade;
  /** 아이템 레벨 (챕터가 오를수록 높음) */
  ilvl: number;
  affixes: { id: string; value: number }[];
  /** 유니크 id */
  unique?: string;
  /** 세트 id */
  set?: string;
  /** 강화 단계 (0~10) */
  enhance: number;
  /** 이 아이템에 쓴 강화 주문서 (파괴 시 일부 돌려받음) */
  scrollsSpent?: number;
}

export interface ItemConfig {
  statGrowth: number;
  affixCount: Record<Grade, [number, number]>;
}

function plainName(item: Item): string {
  if (item.unique) return UNIQUES[item.unique].name;
  const base = BASES[item.base];
  if (item.set || item.grade === 'set') return base.name;
  const prefix = item.affixes[0] ? AFFIXES[item.affixes[0].id]?.prefix : undefined;
  return prefix ? `${prefix} ${base.name}` : base.name;
}

export function itemName(item: Item): string {
  return item.enhance > 0 ? `+${item.enhance} ${plainName(item)}` : plainName(item);
}

/** 강화로 늘어나는 배율: 기본 능력치 / 능력치·블록 옵션 */
export function enhanceMult(item: Item) {
  return { base: 1 + at(ENHANCE.statBonus, item.enhance), affix: 1 + at(ENHANCE.affixBonus, item.enhance) };
}

/** 기본 능력치 (아이템 레벨·강화 반영) */
export function baseStats(item: Item, cfg: ItemConfig): Partial<Record<StatKey, number>> {
  const base = BASES[item.base];
  const mult = (1 + cfg.statGrowth * (item.ilvl - 1)) * enhanceMult(item).base;
  const out: Partial<Record<StatKey, number>> = {};
  for (const [k, v] of Object.entries(base.stats) as [StatKey, number][]) {
    // 확률·배율류(1 미만)는 레벨로 키우지 않고 강화로만 조금 키운다
    out[k] = v < 1 ? Math.round(v * enhanceMult(item).affix * 1000) / 1000 : Math.round(v * mult);
  }
  return out;
}

export function affixText(id: string, value: number): string {
  const a = AFFIXES[id];
  if (!a) return id;
  const v = formatValue(value, a.format);
  if (a.text) return a.text.replace('{v}', v);
  return `${a.name} +${v}`;
}

function rollAffixValue(a: AffixDef, ilvl: number, rng: Rng, growth: number): number {
  const [min, max] = a.range;
  let v = min + (max - min) * rng.next();
  if (a.scales) v *= 1 + growth * (ilvl - 1);
  if (a.format === 'pct') return Math.round(v * 1000) / 1000;
  return Math.max(1, Math.round(v));
}

/** 이 기본형에 붙을 수 있는 옵션 중 하나를 비중대로 고른다 */
function pickAffix(kind: ItemKind, cls: string | undefined, taken: Set<string>, rng: Rng): string | null {
  const pool = Object.entries(AFFIXES).filter(
    ([id, a]) => !taken.has(id) && a.slots.includes(kind) && (!a.classes || !cls || a.classes.includes(cls as never)),
  );
  const total = pool.reduce((s, [, a]) => s + a.weight, 0);
  if (total <= 0) return null;
  let r = rng.next() * total;
  for (const [id, a] of pool) {
    r -= a.weight;
    if (r <= 0) return id;
  }
  return pool[pool.length - 1][0];
}

function weighted<T extends string>(weights: Record<T, number>, rng: Rng): T {
  const entries = Object.entries(weights) as [T, number][];
  const total = entries.reduce((s, [, w]) => s + w, 0);
  let r = rng.next() * total;
  for (const [k, w] of entries) {
    r -= w;
    if (r <= 0) return k;
  }
  return entries[entries.length - 1][0];
}

/** 아이템 고유 번호 (시드 난수로만 만들어서 같은 시드 = 같은 결과) */
export function newUid(rng: Rng): string {
  return `${rng.int(2 ** 30).toString(36)}${rng.int(2 ** 30).toString(36)}`;
}

/**
 * 아이템 하나를 만든다.
 * grade를 정하지 않으면 gradeWeights로 굴린다. 유니크·세트는 정해진 기본형을 쓴다.
 */
export function rollItem(
  rng: Rng,
  opts: { ilvl: number; grade?: Grade; gradeWeights?: Record<Grade, number>; chapter?: number; base?: string },
  cfg: ItemConfig,
): Item {
  let grade = opts.grade ?? weighted(opts.gradeWeights ?? { normal: 1, rare: 0, unique: 0, set: 0 }, rng);
  let base = opts.base;
  let unique: string | undefined;
  let set: string | undefined;

  if (grade === 'unique' && !base) {
    const ids = Object.keys(UNIQUES).filter((id) => BASES[UNIQUES[id].base].minIlvl <= opts.ilvl + 1);
    if (ids.length) {
      unique = rng.pick(ids);
      base = UNIQUES[unique].base;
    } else grade = 'rare';
  }
  if (grade === 'set' && !base) {
    const sets = Object.entries(SETS).filter(([, s]) => !opts.chapter || s.chapter === opts.chapter || !!s.chapters?.includes(opts.chapter));
    if (sets.length) {
      const [setId, def] = rng.pick(sets);
      set = setId;
      base = rng.pick(def.pieces);
    } else grade = 'rare';
  }
  if (!base) {
    const ids = Object.keys(BASES).filter((id) => BASES[id].minIlvl <= opts.ilvl);
    base = rng.pick(ids);
  }
  const def = BASES[base];

  const [lo, hi] = cfg.affixCount[grade];
  const count = lo + rng.int(hi - lo + 1) + (def.extraAffix ?? 0);
  const taken = new Set<string>();
  const affixes: Item['affixes'] = [];
  for (let i = 0; i < count; i++) {
    const id = pickAffix(def.kind, def.class, taken, rng);
    if (!id) break;
    taken.add(id);
    affixes.push({ id, value: rollAffixValue(AFFIXES[id], opts.ilvl, rng, cfg.statGrowth) });
  }

  return { uid: newUid(rng), base, grade, ilvl: opts.ilvl, affixes, unique, set, enhance: 0 };
}
