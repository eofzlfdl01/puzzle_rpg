import type { BaseStats, ModKey, Mods } from '../combat/participant';
import { emptyMods } from '../combat/participant';
import { BLOCK_TYPES, type BlockType } from '../types';
import { AFFIXES, BASES, SETS, SLOTS, UNIQUES, kindOfSlot, type Slot, type StatKey } from './defs';
import { baseStats, enhanceMult, type Item, type ItemConfig } from './item';

export type Equipment = Partial<Record<Slot, Item>>;

/** 장비 + 가방 (스테이지 밖에서만 바꿀 수 있음) */
export interface Inventory {
  equipment: Equipment;
  bag: Item[];
  bagSize: number;
}

export type EquipResult = { ok: true } | { ok: false; reason: string };

/** 처음 시작할 때 주는 장비 (노말, 옵션 없음) */
export function starterEquipment(): Equipment {
  const plain = (uid: string, base: string): Item => ({ uid, base, grade: 'normal', ilvl: 1, affixes: [], enhance: 0 });
  return { weapon: plain('starter-sword', 'rusty_sword'), offhand: plain('starter-shield', 'wooden_shield') };
}

/** 이 아이템을 낄 수 있는 칸들 */
export function slotsFor(item: Item): Slot[] {
  const kind = BASES[item.base].kind;
  return SLOTS.filter((s) => kindOfSlot(s) === kind);
}

const isTwoHanded = (item?: Item) => !!item && !!BASES[item.base].twoHanded;

/**
 * 가방의 아이템을 장착. 원래 끼던 것은 가방으로.
 * 양손무기를 끼면 왼손이, 왼손을 끼면 양손무기가 가방으로 빠진다 (가방에 자리가 있어야 함).
 */
export function equip(inv: Inventory, uid: string, slot?: Slot): EquipResult {
  const idx = inv.bag.findIndex((i) => i.uid === uid);
  if (idx < 0) return { ok: false, reason: '가방에 없는 아이템입니다' };
  const item = inv.bag[idx];
  const candidates = slotsFor(item);
  const target = slot ?? candidates.find((s) => !inv.equipment[s]) ?? candidates[0];
  if (!target || !candidates.includes(target)) return { ok: false, reason: '그 칸에는 낄 수 없습니다' };

  const displaced: Item[] = [];
  if (inv.equipment[target]) displaced.push(inv.equipment[target]!);
  if (target === 'weapon' && isTwoHanded(item) && inv.equipment.offhand) displaced.push(inv.equipment.offhand);
  if (target === 'offhand' && isTwoHanded(inv.equipment.weapon)) displaced.push(inv.equipment.weapon!);

  // 꺼낸 자리 1칸이 비므로 (빠질 개수 - 1)칸이 더 필요
  if (inv.bag.length - 1 + displaced.length > inv.bagSize) return { ok: false, reason: '가방에 자리가 없습니다' };

  inv.bag.splice(idx, 1);
  if (target === 'weapon' && isTwoHanded(item)) delete inv.equipment.offhand;
  if (target === 'offhand' && isTwoHanded(inv.equipment.weapon)) delete inv.equipment.weapon;
  inv.equipment[target] = item;
  inv.bag.push(...displaced);
  return { ok: true };
}

export function unequip(inv: Inventory, slot: Slot): EquipResult {
  const item = inv.equipment[slot];
  if (!item) return { ok: false, reason: '낀 아이템이 없습니다' };
  if (inv.bag.length >= inv.bagSize) return { ok: false, reason: '가방에 자리가 없습니다' };
  delete inv.equipment[slot];
  inv.bag.push(item);
  return { ok: true };
}

export function discard(inv: Inventory, uid: string): boolean {
  const idx = inv.bag.findIndex((i) => i.uid === uid);
  if (idx < 0) return false;
  inv.bag.splice(idx, 1);
  return true;
}

/** 아이템 하나가 주는 능력치·블록 보너스·퍼즐 효과 */
export interface ItemContribution {
  stats: Partial<Record<StatKey, number>>;
  blocks: Partial<Record<BlockType, number>>;
  mods: Partial<Mods>;
}

function add<K extends string>(target: Partial<Record<K, number>>, key: K, v: number) {
  target[key] = (target[key] ?? 0) + v;
}

export function contributionOf(item: Item, cfg: ItemConfig): ItemContribution {
  const c: ItemContribution = { stats: { ...baseStats(item, cfg) }, blocks: {}, mods: {} };
  const m = enhanceMult(item).affix;
  for (const { id, value } of item.affixes) {
    const a = AFFIXES[id];
    if (!a) continue;
    // 강화하면 능력치·블록 옵션도 커진다 (퍼즐 연동 효과는 그대로)
    if (a.kind === 'stat') add(c.stats, a.key as StatKey, a.format === 'flat' ? Math.round(value * m) : value * m);
    else if (a.kind === 'block') add(c.blocks, a.key as BlockType, value * m);
    else add(c.mods, a.key as ModKey, value);
  }
  if (item.unique) {
    const u = UNIQUES[item.unique];
    add(c.mods, u.effect.key, u.effect.value);
  }
  return c;
}

/** 착용 중인 세트 개수와 발동한 세트 효과 */
export function activeSetBonuses(equipment: Equipment) {
  const counts = new Map<string, number>();
  for (const item of Object.values(equipment)) if (item?.set) counts.set(item.set, (counts.get(item.set) ?? 0) + 1);
  const out: { setId: string; count: number; need: number; bonus: (typeof SETS)[string]['bonuses'][string] }[] = [];
  for (const [setId, count] of counts) {
    for (const [need, bonus] of Object.entries(SETS[setId]?.bonuses ?? {})) {
      if (count >= Number(need)) out.push({ setId, count, need: Number(need), bonus });
    }
  }
  return { counts, active: out };
}

/** 주인공의 외형 (장비가 캐릭터에 보이도록) */
export interface HeroLook {
  weapon: string | null;
  weaponClass: string | null;
  offhand: string | null;
  offhandClass: string | null;
  helmet: string | null;
  armor: string | null;
  /** 가장 높은 강화 단계의 무기 (5단계 아우라) */
  weaponEnhance: number;
}

export interface HeroBuild {
  stats: BaseStats;
  mods: Partial<Mods>;
  ultimate: string;
  look: HeroLook;
}

/** 기본 능력치 + 장비 → 전투에 들어갈 주인공 능력치 */
export function buildHero(base: BaseStats, defaultUltimate: string, equipment: Equipment, cfg: ItemConfig): HeroBuild {
  const stats: BaseStats = {
    ...base,
    blockBonus: Object.fromEntries(BLOCK_TYPES.map((t) => [t, base.blockBonus?.[t] ?? 0])) as Record<BlockType, number>,
    damageTakenReduction: base.damageTakenReduction ?? 0,
    magicResist: base.magicResist ?? 0,
  };
  const mods: Mods = emptyMods();
  const apply = (c: { stats?: Partial<Record<StatKey, number>>; blocks?: Partial<Record<BlockType, number>>; mods?: Partial<Mods> }) => {
    for (const [k, v] of Object.entries(c.stats ?? {}) as [StatKey, number][]) {
      (stats as unknown as Record<string, number>)[k] = ((stats as unknown as Record<string, number>)[k] ?? 0) + v;
    }
    for (const [k, v] of Object.entries(c.blocks ?? {}) as [BlockType, number][]) stats.blockBonus![k] += v;
    for (const [k, v] of Object.entries(c.mods ?? {}) as [ModKey, number][]) mods[k] += v;
  };
  for (const item of Object.values(equipment)) if (item) apply(contributionOf(item, cfg));
  for (const { bonus } of activeSetBonuses(equipment).active) apply(bonus);

  // 확률은 상한을 둔다
  stats.critChance = Math.min(stats.critChance, 0.75);
  stats.damageTakenReduction = Math.min(stats.damageTakenReduction ?? 0, 0.6);
  stats.magicResist = Math.min(stats.magicResist ?? 0, 0.75);

  const neck = equipment.necklace;
  const w = equipment.weapon;
  const o = equipment.offhand;
  return {
    stats,
    mods,
    ultimate: (neck && BASES[neck.base].ultimate) || defaultUltimate,
    look: {
      weapon: w ? BASES[w.base].visual : null,
      weaponClass: w ? (BASES[w.base].class ?? null) : null,
      offhand: o ? BASES[o.base].visual : null,
      offhandClass: o ? (BASES[o.base].class ?? null) : null,
      helmet: equipment.helmet ? BASES[equipment.helmet.base].visual : null,
      armor: equipment.armor ? BASES[equipment.armor.base].visual : null,
      weaponEnhance: w?.enhance ?? 0,
    },
  };
}
