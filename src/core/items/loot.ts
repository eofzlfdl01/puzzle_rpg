import type { Rng } from '../rng';
import { LOOT, lootTableFor, type Grade, type MaterialKey } from './defs';
import type { Inventory } from './equip';
import { rollItem, type Item, type ItemConfig } from './item';

/** 쓰러뜨린 몬스터의 등급 */
export type DropRank = 'normal' | 'elite' | 'mid' | 'field';

/** 몬스터 하나를 쓰러뜨려서 나온 것 */
export interface Drop {
  item: Item | null;
  gold: number;
  /** 강화 주문서 등 */
  materials: Partial<Record<MaterialKey, number>>;
  /** 어느 몬스터에서 나왔는지 (표시용) */
  source: string;
}

/** 1) 드랍 굴리기 */
export function rollDrop(
  rng: Rng,
  monsterKey: string,
  monsterName: string,
  ilvl: number,
  chapter: number,
  cfg: ItemConfig,
  rank: DropRank = 'normal',
): Drop {
  let table = lootTableFor(monsterKey);
  let goldMult = 1;
  const boss = rank === 'mid' || rank === 'field' ? LOOT.bosses[rank] : undefined;
  if (boss) table = { ...table, ...boss };
  if (rank === 'elite') {
    const e = LOOT.elite;
    const grades = Object.fromEntries(
      (Object.entries(table.grades) as [Grade, number][]).map(([g, w]) => [g, w * (e.gradeMult[g] ?? 1)]),
    ) as Record<Grade, number>;
    table = { ...table, dropChance: Math.min(1, table.dropChance + e.dropChanceBonus), grades };
    goldMult = e.goldMult;
  }

  const [gmin, gmax] = table.gold;
  const gold = Math.round((gmin + rng.int(gmax - gmin + 1)) * goldMult);
  let item: Item | null = null;
  if (boss?.setGuaranteed) item = rollItem(rng, { ilvl, grade: 'set', chapter }, cfg);
  else if (rng.chance(table.dropChance)) item = rollItem(rng, { ilvl, gradeWeights: table.grades, chapter }, cfg);

  const materials: Drop['materials'] = {};
  for (const [key, spec] of Object.entries(boss?.materials ?? {}) as [MaterialKey, [number, number] | { chance: number; count: number }][]) {
    if (Array.isArray(spec)) materials[key] = spec[0] + rng.int(spec[1] - spec[0] + 1);
    else if (rng.chance(spec.chance)) materials[key] = spec.count;
  }
  return { item, gold, materials, source: monsterName };
}

/**
 * 2) 획득자 결정.
 * TODO(멀티): 레이드에서는 파티원 중 무작위(주사위 연출)로 정하고, 받은 사람이 양보할 수 있게 한다.
 */
export function decideRecipient(_drop: Drop, partyIds: string[], _rng: Rng): string {
  return partyIds[0];
}

/** 3) 지급 결과: 가방에 들어갔는지, 꽉 차서 선택이 필요한지 */
export type GrantResult = { kind: 'added' } | { kind: 'bagFull' } | { kind: 'none' };

export interface Wallet {
  gold: number;
  materials: Record<MaterialKey, number>;
}

/** 골드·주문서는 바로 지급, 아이템은 가방에 자리가 있으면 넣고 없으면 플레이어가 고르게 한다 */
export function grant(inv: Inventory, wallet: Wallet, drop: Drop): GrantResult {
  wallet.gold += drop.gold;
  for (const [k, v] of Object.entries(drop.materials) as [MaterialKey, number][]) wallet.materials[k] = (wallet.materials[k] ?? 0) + v;
  if (!drop.item) return { kind: 'none' };
  if (inv.bag.length >= inv.bagSize) return { kind: 'bagFull' };
  inv.bag.push(drop.item);
  return { kind: 'added' };
}

/** 가방이 꽉 찼을 때: 기존 아이템 하나를 버리고 새 아이템을 넣는다 */
export function swapIntoBag(inv: Inventory, discardUid: string, item: Item): boolean {
  const idx = inv.bag.findIndex((i) => i.uid === discardUid);
  if (idx < 0) return false;
  inv.bag[idx] = item;
  return true;
}
