import type { Rng } from '../rng';
import { lootTableFor } from './defs';
import type { Inventory } from './equip';
import { rollItem, type Item, type ItemConfig } from './item';

/** 몬스터 하나를 쓰러뜨려서 나온 것 */
export interface Drop {
  item: Item | null;
  gold: number;
  /** 어느 몬스터에서 나왔는지 (표시용) */
  source: string;
}

/** 1) 드랍 굴리기 */
export function rollDrop(rng: Rng, monsterKey: string, monsterName: string, ilvl: number, chapter: number, cfg: ItemConfig): Drop {
  const table = lootTableFor(monsterKey);
  const [gmin, gmax] = table.gold;
  const gold = gmin + rng.int(gmax - gmin + 1);
  const item = rng.chance(table.dropChance) ? rollItem(rng, { ilvl, gradeWeights: table.grades, chapter }, cfg) : null;
  return { item, gold, source: monsterName };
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
}

/** 골드는 바로 지급, 아이템은 가방에 자리가 있으면 넣고 없으면 플레이어가 고르게 한다 */
export function grant(inv: Inventory, wallet: Wallet, drop: Drop): GrantResult {
  wallet.gold += drop.gold;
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
