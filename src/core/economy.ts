import shopJson from '../data/shop.json';
import type { Grade } from './items/defs';
import { rollItem, type Item, type ItemConfig } from './items/item';
import type { Rng } from './rng';
import type { SaveData } from './save';

export interface ShopConfig {
  sell: Record<Grade, number> & { enhanceBonus: number };
  shard: Record<Grade, number>;
  buyMult: number;
  prices: { potion: number; enhance: number; downProtect: number; protect: number; shardsPerScroll: number };
  potion: { healPct: number; maxCarry: number };
  camp: { items: number; grades: Record<Grade, number> };
  secret: { uniques: number; sets: number; protect: number; priceMult: number };
  secretChance: number;
  bag: { step: number; prices: number[]; max: number };
}

export const SHOP = shopJson as unknown as ShopConfig;

/** 팔 때 받는 골드 */
export function sellPrice(item: Item, cfg = SHOP): number {
  return Math.round(cfg.sell[item.grade] * item.ilvl * (1 + cfg.sell.enhanceBonus * item.enhance));
}

/** 분해하면 얻는 마력 조각 */
export function shardValue(item: Item, cfg = SHOP): number {
  return cfg.shard[item.grade] + item.enhance;
}

export type Result = { ok: true; gain: number } | { ok: false; reason: string };

function takeFromBag(save: SaveData, uid: string): Item | null {
  const idx = save.inventory.bag.findIndex((i) => i.uid === uid);
  return idx < 0 ? null : save.inventory.bag.splice(idx, 1)[0];
}

export function sell(save: SaveData, uid: string): Result {
  const item = takeFromBag(save, uid);
  if (!item) return { ok: false, reason: '가방에 없는 아이템입니다 (장착 중이면 먼저 해제하세요)' };
  const gain = sellPrice(item);
  save.gold += gain;
  return { ok: true, gain };
}

export function disassemble(save: SaveData, uid: string): Result {
  const item = takeFromBag(save, uid);
  if (!item) return { ok: false, reason: '가방에 없는 아이템입니다 (장착 중이면 먼저 해제하세요)' };
  const gain = shardValue(item);
  save.materials.shard += gain;
  return { ok: true, gain };
}

/** 등급별 일괄 판매/분해 (가방에 있는 것만, 장착 중인 것은 건드리지 않음) */
export function bulk(save: SaveData, grade: Grade, mode: 'sell' | 'disassemble'): { count: number; gain: number } {
  const targets = save.inventory.bag.filter((i) => i.grade === grade);
  let gain = 0;
  for (const it of targets) {
    const r = mode === 'sell' ? sell(save, it.uid) : disassemble(save, it.uid);
    if (r.ok) gain += r.gain;
  }
  return { count: targets.length, gain };
}

/** 마력 조각 → 강화 주문서 */
export function craftScroll(save: SaveData, cfg = SHOP): Result {
  const need = cfg.prices.shardsPerScroll;
  if (save.materials.shard < need) return { ok: false, reason: `마력 조각이 ${need}개 필요합니다` };
  save.materials.shard -= need;
  save.materials.enhance++;
  return { ok: true, gain: 1 };
}

// ───────────────────────── 상점 목록 ─────────────────────────

export type ShopEntry =
  | { kind: 'item'; item: Item; price: number; sold?: boolean }
  | { kind: 'material'; key: 'enhance' | 'downProtect' | 'protect'; price: number; sold?: boolean }
  | { kind: 'potion'; price: number };

/** 야영지 목록: 물약·주문서는 항상, 노말·레어 장비 몇 개 */
export function campStock(rng: Rng, ilvl: number, chapter: number, itemCfg: ItemConfig, cfg = SHOP): ShopEntry[] {
  const out: ShopEntry[] = [
    { kind: 'potion', price: cfg.prices.potion },
    { kind: 'material', key: 'enhance', price: cfg.prices.enhance },
    { kind: 'material', key: 'downProtect', price: cfg.prices.downProtect },
  ];
  for (let i = 0; i < cfg.camp.items; i++) {
    const item = rollItem(rng, { ilvl, gradeWeights: cfg.camp.grades, chapter }, itemCfg);
    out.push({ kind: 'item', item, price: sellPrice(item) * cfg.buyMult });
  }
  return out;
}

/** 비밀상점 목록: 유니크·세트·파괴 방지 주문서 (비쌈) */
export function secretStock(rng: Rng, ilvl: number, chapter: number, itemCfg: ItemConfig, cfg = SHOP): ShopEntry[] {
  const out: ShopEntry[] = [];
  const add = (grade: Grade) => {
    const item = rollItem(rng, { ilvl, grade, chapter }, itemCfg);
    out.push({ kind: 'item', item, price: Math.round(sellPrice(item) * cfg.buyMult * cfg.secret.priceMult) });
  };
  for (let i = 0; i < cfg.secret.uniques; i++) add('unique');
  for (let i = 0; i < cfg.secret.sets; i++) add('set');
  for (let i = 0; i < cfg.secret.protect; i++) out.push({ kind: 'material', key: 'protect', price: cfg.prices.protect });
  return out;
}

/** 구매. 아이템은 가방에 자리가 있어야 함 */
export function buy(save: SaveData, entry: ShopEntry, cfg = SHOP): Result {
  if (entry.kind !== 'potion' && entry.sold) return { ok: false, reason: '이미 팔린 물건입니다' };
  if (save.gold < entry.price) return { ok: false, reason: '골드가 부족합니다' };
  if (entry.kind === 'potion') {
    if (save.potions >= cfg.potion.maxCarry) return { ok: false, reason: `물약은 ${cfg.potion.maxCarry}개까지 가질 수 있습니다` };
    save.potions++;
  } else if (entry.kind === 'material') {
    save.materials[entry.key]++;
    entry.sold = entry.key === 'protect'; // 비밀상점의 파괴 방지 주문서는 하나씩
  } else {
    if (save.inventory.bag.length >= save.inventory.bagSize) return { ok: false, reason: '가방에 자리가 없습니다' };
    save.inventory.bag.push(entry.item);
    entry.sold = true;
  }
  save.gold -= entry.price;
  return { ok: true, gain: 1 };
}

/** 가방 확장 비용 (더 못 늘리면 null) */
export function bagExpandPrice(bagSize: number, baseSize: number, cfg = SHOP): number | null {
  if (bagSize >= cfg.bag.max) return null;
  const step = Math.floor((bagSize - baseSize) / cfg.bag.step);
  return cfg.bag.prices[Math.min(step, cfg.bag.prices.length - 1)];
}

export function expandBag(save: SaveData, baseSize: number, cfg = SHOP): Result {
  const price = bagExpandPrice(save.inventory.bagSize, baseSize, cfg);
  if (price === null) return { ok: false, reason: '가방을 더 늘릴 수 없습니다' };
  if (save.gold < price) return { ok: false, reason: '골드가 부족합니다' };
  save.gold -= price;
  save.inventory.bagSize = Math.min(cfg.bag.max, save.inventory.bagSize + cfg.bag.step);
  return { ok: true, gain: cfg.bag.step };
}
