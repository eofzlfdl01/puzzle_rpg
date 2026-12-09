import enhanceJson from '../../data/enhance.json';
import type { MaterialKey } from './defs';
import type { Inventory } from './equip';
import type { Item } from './item';

export interface EnhanceConfig {
  maxLevel: number;
  levels: Record<string, { success: number; down: number; destroy: number }>;
  cost: { scrolls: number; gold: number[] };
  statPerLevel: number;
  affixPerLevel: number;
  destroyRefund: number;
  aura: { white: number; red: number; gold: number };
}

export const ENHANCE = enhanceJson as unknown as EnhanceConfig;

export type EnhanceOutcome = 'success' | 'keep' | 'down' | 'destroy';

export interface Odds {
  success: number;
  keep: number;
  down: number;
  destroy: number;
}

/** 지금 단계에서 다음 단계로 올릴 때의 확률. 보호 주문서를 쓰면 하락·파괴가 유지로 바뀐다 */
export function enhanceOdds(level: number, opts: { protect?: boolean; downProtect?: boolean } = {}, cfg = ENHANCE): Odds {
  const row = cfg.levels[String(level + 1)];
  if (!row) return { success: 0, keep: 1, down: 0, destroy: 0 };
  let down = row.down;
  let destroy = row.destroy;
  if (opts.downProtect) down = 0;
  if (opts.protect) destroy = 0;
  const success = row.success;
  return { success, down, destroy, keep: Math.max(0, 1 - success - down - destroy) };
}

/** 0~1 난수 하나로 결과 결정 (성공 → 하락 → 파괴 → 유지 구간) */
export function rollOutcome(roll: number, odds: Odds): EnhanceOutcome {
  if (roll < odds.success) return 'success';
  if (roll < odds.success + odds.down) return 'down';
  if (roll < odds.success + odds.down + odds.destroy) return 'destroy';
  return 'keep';
}

export function enhanceCost(level: number, cfg = ENHANCE) {
  return { scrolls: cfg.cost.scrolls, gold: cfg.cost.gold[level + 1] ?? cfg.cost.gold[cfg.cost.gold.length - 1] };
}

/** 이 단계에서 보호 주문서가 의미가 있는가 (쓸 필요가 없으면 소모하지 않음) */
export function protectionUseful(level: number, cfg = ENHANCE) {
  const row = cfg.levels[String(level + 1)];
  return { protect: !!row && row.destroy > 0, downProtect: !!row && row.down > 0 };
}

export interface EnhanceWallet {
  gold: number;
  materials: Record<MaterialKey, number>;
}

export type EnhanceResult =
  | { ok: true; outcome: EnhanceOutcome; from: number; to: number; refund: number; item: Item }
  | { ok: false; reason: string };

/** 장착 중이거나 가방에 있는 아이템 찾기 */
function locate(inv: Inventory, uid: string) {
  for (const [slot, it] of Object.entries(inv.equipment)) if (it?.uid === uid) return { item: it, slot };
  const idx = inv.bag.findIndex((i) => i.uid === uid);
  return idx >= 0 ? { item: inv.bag[idx], idx } : null;
}

/**
 * 강화 시도. 비용을 내고, roll(0~1)로 결과를 정하고, 아이템에 바로 반영한다.
 * 화면은 이 함수가 끝난 뒤(= 결과가 저장된 뒤)에 연출만 보여준다.
 */
export function attemptEnhance(
  inv: Inventory,
  wallet: EnhanceWallet,
  uid: string,
  opts: { protect?: boolean; downProtect?: boolean },
  roll: number,
  cfg = ENHANCE,
): EnhanceResult {
  const found = locate(inv, uid);
  if (!found) return { ok: false, reason: '아이템을 찾을 수 없습니다' };
  const item = found.item;
  const from = item.enhance;
  if (from >= cfg.maxLevel) return { ok: false, reason: '이미 최대 강화입니다' };
  const cost = enhanceCost(from, cfg);
  if (wallet.materials.enhance < cost.scrolls) return { ok: false, reason: '강화 주문서가 부족합니다' };
  if (wallet.gold < cost.gold) return { ok: false, reason: '골드가 부족합니다' };
  const useful = protectionUseful(from, cfg);
  const useProtect = !!opts.protect && useful.protect;
  const useDown = !!opts.downProtect && useful.downProtect;
  if (useProtect && wallet.materials.protect < 1) return { ok: false, reason: '파괴 방지 주문서가 없습니다' };
  if (useDown && wallet.materials.downProtect < 1) return { ok: false, reason: '하락 방지 주문서가 없습니다' };

  wallet.materials.enhance -= cost.scrolls;
  wallet.gold -= cost.gold;
  if (useProtect) wallet.materials.protect--;
  if (useDown) wallet.materials.downProtect--;
  item.scrollsSpent = (item.scrollsSpent ?? 0) + cost.scrolls;

  const outcome = rollOutcome(roll, enhanceOdds(from, { protect: useProtect, downProtect: useDown }, cfg));
  let refund = 0;
  if (outcome === 'success') item.enhance = from + 1;
  else if (outcome === 'down') item.enhance = Math.max(0, from - 1);
  else if (outcome === 'destroy') {
    refund = Math.floor(item.scrollsSpent * cfg.destroyRefund);
    wallet.materials.enhance += refund;
    if ('slot' in found) delete inv.equipment[found.slot as keyof typeof inv.equipment];
    else inv.bag.splice(found.idx, 1);
  }
  return { ok: true, outcome, from, to: outcome === 'destroy' ? -1 : item.enhance, refund, item };
}

/** 무기 아우라 색 (없으면 null) */
export function auraOf(level: number, cfg = ENHANCE): 'white' | 'red' | 'gold' | null {
  if (level >= cfg.aura.gold) return 'gold';
  if (level >= cfg.aura.red) return 'red';
  if (level >= cfg.aura.white) return 'white';
  return null;
}
