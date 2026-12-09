import { describe, expect, it } from 'vitest';
import { Battle } from '../src/core/combat/Battle';
import { makeParticipant } from '../src/core/combat/participant';
import { DEFAULT_CONFIG } from '../src/core/config';
import { HERO } from '../src/core/data';
import { bagExpandPrice, bulk, buy, campStock, craftScroll, disassemble, expandBag, secretStock, sell, sellPrice } from '../src/core/economy';
import { attemptEnhance, auraOf, enhanceOdds, rollOutcome } from '../src/core/items/enhance';
import { buildHero } from '../src/core/items/equip';
import { itemName, type Item } from '../src/core/items/item';
import { Rng } from '../src/core/rng';
import { newSave, type SaveData } from '../src/core/save';

const cfg = DEFAULT_CONFIG.balance.items;
const item = (base: string, over: Partial<Item> = {}): Item => ({ uid: `${base}-${Math.random()}`, base, grade: 'normal', ilvl: 1, affixes: [], enhance: 0, ...over });
function save(): SaveData {
  const s = newSave(20);
  s.inventory.equipment = {};
  s.gold = 10000;
  s.materials.enhance = 50;
  return s;
}

describe('강화 확률표 (기획서)', () => {
  const pct = (n: number) => Math.round(n * 100);
  it('+1~+3: 100/90/80%, 나머지 유지', () => {
    expect(pct(enhanceOdds(0).success)).toBe(100);
    expect(enhanceOdds(1)).toMatchObject({ down: 0, destroy: 0 });
    expect(pct(enhanceOdds(1).success)).toBe(90);
    expect(pct(enhanceOdds(2).keep)).toBe(20);
  });
  it('+4~+6: 70/60/50%, 하락 15%', () => {
    expect(pct(enhanceOdds(3).success)).toBe(70);
    expect(pct(enhanceOdds(5).success)).toBe(50);
    expect(pct(enhanceOdds(5).down)).toBe(15);
    expect(enhanceOdds(5).destroy).toBe(0);
  });
  it('+7~+8: 40/30%, 하락 25%, 파괴 5%', () => {
    expect(enhanceOdds(6)).toMatchObject({ success: 0.4, down: 0.25, destroy: 0.05 });
    expect(enhanceOdds(7)).toMatchObject({ success: 0.3, down: 0.25, destroy: 0.05 });
  });
  it('+9~+10: 20/10%, 하락 30%, 파괴 10%', () => {
    expect(enhanceOdds(8)).toMatchObject({ success: 0.2, down: 0.3, destroy: 0.1 });
    expect(enhanceOdds(9)).toMatchObject({ success: 0.1, down: 0.3, destroy: 0.1 });
  });
  it('합은 항상 100%', () => {
    for (let l = 0; l < 10; l++) {
      const o = enhanceOdds(l);
      expect(o.success + o.keep + o.down + o.destroy).toBeCloseTo(1);
    }
  });
  it('하락 방지·파괴 방지는 그 몫을 유지로 바꿈', () => {
    const o = enhanceOdds(8, { protect: true, downProtect: true });
    expect(o).toMatchObject({ success: 0.2, down: 0, destroy: 0 });
    expect(o.keep).toBeCloseTo(0.8);
  });
  it('난수 구간: 성공 → 하락 → 파괴 → 유지', () => {
    const o = enhanceOdds(8);
    expect(rollOutcome(0.1, o)).toBe('success');
    expect(rollOutcome(0.3, o)).toBe('down');
    expect(rollOutcome(0.55, o)).toBe('destroy');
    expect(rollOutcome(0.9, o)).toBe('keep');
  });
});

describe('강화 시도', () => {
  it('비용을 내고 결과가 바로 아이템에 반영됨 (화면 연출 전에 저장할 수 있게)', () => {
    const s = save();
    const sword = item('rusty_sword');
    s.inventory.bag.push(sword);
    const r = attemptEnhance(s.inventory, s, sword.uid, {}, 0);
    expect(r).toMatchObject({ ok: true, outcome: 'success', from: 0, to: 1 });
    expect(sword.enhance).toBe(1);
    expect(s.materials.enhance).toBe(49);
    expect(s.gold).toBe(10000); // 골드는 들지 않음
    expect(itemName(sword)).toBe('+1 녹슨 장검');
  });

  it('주문서가 없으면 거절', () => {
    const s = save();
    s.materials.enhance = 0;
    const sword = item('rusty_sword');
    s.inventory.bag.push(sword);
    expect(attemptEnhance(s.inventory, s, sword.uid, {}, 0).ok).toBe(false);
  });

  it('하락', () => {
    const s = save();
    const sword = item('rusty_sword', { enhance: 5 });
    s.inventory.bag.push(sword);
    expect(attemptEnhance(s.inventory, s, sword.uid, {}, 0.55)).toMatchObject({ outcome: 'down', to: 4 });
  });

  it('파괴: 아이템이 사라지고 쓴 주문서의 절반을 돌려받음', () => {
    const s = save();
    const sword = item('rusty_sword', { enhance: 8, scrollsSpent: 9 });
    s.inventory.equipment.weapon = sword;
    const r = attemptEnhance(s.inventory, s, sword.uid, {}, 0.55);
    expect(r).toMatchObject({ outcome: 'destroy', refund: 5 });
    expect(s.inventory.equipment.weapon).toBeUndefined();
    expect(s.materials.enhance).toBe(50 - 1 + 5);
  });

  it('파괴 방지를 쓰면 같은 난수에서도 유지, 주문서는 소모', () => {
    const s = save();
    s.materials.protect = 1;
    const sword = item('rusty_sword', { enhance: 8 });
    s.inventory.bag.push(sword);
    const r = attemptEnhance(s.inventory, s, sword.uid, { protect: true }, 0.55);
    expect(r).toMatchObject({ outcome: 'keep', to: 8 });
    expect(s.materials.protect).toBe(0);
  });

  it('위험이 없는 단계에서는 보호 주문서를 쓰지 않음', () => {
    const s = save();
    s.materials.protect = 1;
    s.materials.downProtect = 1;
    const sword = item('rusty_sword', { enhance: 1 });
    s.inventory.bag.push(sword);
    attemptEnhance(s.inventory, s, sword.uid, { protect: true, downProtect: true }, 0.99);
    expect(s.materials.protect).toBe(1);
    expect(s.materials.downProtect).toBe(1);
  });

  it('+10이 최대', () => {
    const s = save();
    const sword = item('rusty_sword', { enhance: 10 });
    s.inventory.bag.push(sword);
    expect(attemptEnhance(s.inventory, s, sword.uid, {}, 0).ok).toBe(false);
  });

  it('강화하면 기본 능력치와 능력치 옵션이 커지고, 높은 단계일수록 크게 오름', () => {
    const atk = (enhance: number) =>
      buildHero(HERO.stats, 'strike', { weapon: item('heavy_greatsword', { enhance, affixes: [{ id: 'atk', value: 10 }] }) }, cfg).stats.atk;
    // +5: 대검 15 × 1.55 = 23, 옵션 10 × 1.22 = 12
    expect(atk(5) - atk(0)).toBe(23 - 15 + 12 - 10);
    // +10: 대검 15 × 2.8 = 42, 옵션 10 × 1.7 = 17
    expect(atk(10) - atk(0)).toBe(42 - 15 + 17 - 10);
    // 뒤로 갈수록 한 단계의 상승폭이 큼
    expect(atk(10) - atk(9)).toBeGreaterThan(atk(2) - atk(1));
  });

  it('아우라: +6 흰색, +8 붉은색, +10 금색', () => {
    expect(auraOf(5)).toBeNull();
    expect(auraOf(6)).toBe('white');
    expect(auraOf(7)).toBe('white');
    expect(auraOf(8)).toBe('red');
    expect(auraOf(10)).toBe('gold');
  });
});

describe('판매·분해·상점', () => {
  it('판매하면 골드, 분해하면 마력 조각 (가방에서만)', () => {
    const s = save();
    const a = item('rusty_sword', { grade: 'rare', ilvl: 2 });
    const b = item('rusty_sword', { grade: 'rare', ilvl: 2 });
    s.inventory.bag.push(a, b);
    s.gold = 0;
    expect(sell(s, a.uid)).toEqual({ ok: true, gain: sellPrice(a) });
    expect(s.gold).toBe(24);
    expect(disassemble(s, b.uid)).toEqual({ ok: true, gain: 3 });
    expect(s.materials.shard).toBe(3);
    expect(s.inventory.bag).toHaveLength(0);
  });

  it('장착 중인 아이템은 팔리지 않음', () => {
    const s = save();
    const a = item('rusty_sword');
    s.inventory.equipment.weapon = a;
    expect(sell(s, a.uid).ok).toBe(false);
  });

  it('등급별 일괄 판매는 그 등급만', () => {
    const s = save();
    s.inventory.bag.push(item('rusty_sword'), item('rusty_sword'), item('rusty_sword', { grade: 'rare' }));
    expect(bulk(s, 'normal', 'sell').count).toBe(2);
    expect(s.inventory.bag.map((i) => i.grade)).toEqual(['rare']);
  });

  it('조각 6개 → 강화 주문서', () => {
    const s = save();
    s.materials.shard = 7;
    expect(craftScroll(s).ok).toBe(true);
    expect(s.materials).toMatchObject({ shard: 1, enhance: 51 });
    expect(craftScroll(s).ok).toBe(false);
  });

  it('야영지 목록: 물약·주문서 + 노말·레어 장비만', () => {
    const stock = campStock(new Rng(1), 3, 1, cfg);
    expect(stock.filter((e) => e.kind === 'item').every((e) => e.kind === 'item' && ['normal', 'rare'].includes(e.item.grade))).toBe(true);
    expect(stock.some((e) => e.kind === 'potion')).toBe(true);
  });

  it('비밀상점: 유니크 2, 세트 1, 파괴 방지 주문서', () => {
    const stock = secretStock(new Rng(2), 3, 1, cfg);
    const grades = stock.flatMap((e) => (e.kind === 'item' ? [e.item.grade] : []));
    expect(grades.sort()).toEqual(['set', 'unique', 'unique']);
    expect(stock.filter((e) => e.kind === 'material' && e.key === 'protect')).toHaveLength(2);
  });

  it('구매: 골드 차감, 같은 장비는 한 번만, 물약은 최대 개수까지', () => {
    const s = save();
    s.potions = 0;
    const stock = campStock(new Rng(3), 2, 1, cfg);
    const itemEntry = stock.find((e) => e.kind === 'item')!;
    const before = s.gold;
    expect(buy(s, itemEntry).ok).toBe(true);
    expect(s.gold).toBe(before - itemEntry.price);
    expect(buy(s, itemEntry).ok).toBe(false);
    const potion = stock.find((e) => e.kind === 'potion')!;
    for (let i = 0; i < 5; i++) expect(buy(s, potion).ok).toBe(true);
    expect(buy(s, potion).ok).toBe(false);
  });

  it('가방 확장: 5칸씩, 갈수록 비쌈, 최대 50', () => {
    const s = save();
    expect(bagExpandPrice(20, 20)).toBe(200);
    expect(expandBag(s, 20).ok).toBe(true);
    expect(s.inventory.bagSize).toBe(25);
    expect(bagExpandPrice(25, 20)).toBe(400);
    expect(bagExpandPrice(50, 20)).toBeNull();
  });
});

describe('회복 물약 (전투)', () => {
  it('내 턴에 한 번, 턴 소모 없음', () => {
    const hero = makeParticipant({ id: 'hero', name: 'h', team: 'player', stats: { ...HERO.stats, speed: 99 }, controller: 'local', visual: 'hero' });
    const foe = makeParticipant({ id: 'e1', name: 'e', team: 'enemy', stats: HERO.stats, controller: 'ai', visual: 'ghoul' });
    const b = new Battle({ seed: 1, participants: [hero, foe] });
    b.beginTurn();
    expect(b.usePotion(0.35)).toBeNull(); // 체력이 꽉 차 있으면 못 씀
    hero.hp = 10;
    const ev = b.usePotion(0.35)!;
    expect(ev[0]).toMatchObject({ kind: 'potion', result: { kind: 'heal', amount: Math.round(hero.stats.maxHp * 0.35) } });
    expect(b.usePotion(0.35)).toBeNull(); // 같은 턴에 두 번은 안 됨
    expect(b.active.id).toBe('hero');
  });
});
