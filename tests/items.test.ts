import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG } from '../src/core/config';
import { AFFIXES, BASES, UNIQUES } from '../src/core/items/defs';
import { buildHero, equip, unequip, type Inventory } from '../src/core/items/equip';
import { itemName, rollItem, type Item } from '../src/core/items/item';
import { grant, rollDrop, swapIntoBag } from '../src/core/items/loot';
import { loadSave, migrate, writeSave } from '../src/core/save';
import { Rng } from '../src/core/rng';

const cfg = DEFAULT_CONFIG.balance.items;
const HERO = { maxHp: 100, atk: 10, mag: 10, def: 10, speed: 10, critChance: 0, critDamage: 1.5, lifesteal: 0 };

const item = (base: string, over: Partial<Item> = {}): Item => ({ uid: base + Math.random(), base, grade: 'normal', ilvl: 1, affixes: [], enhance: 0, ...over });
const inv = (bag: Item[] = [], size = 20): Inventory => ({ equipment: {}, bag, bagSize: size });

describe('아이템 생성', () => {
  it('등급별 옵션 개수 (노말 0~1, 레어 2, 유니크 3, 세트 2)', () => {
    const rng = new Rng(1);
    for (let i = 0; i < 200; i++) {
      const n = rollItem(rng, { ilvl: 3, grade: 'normal' }, cfg);
      const extra = BASES[n.base].extraAffix ?? 0;
      expect(n.affixes.length - extra).toBeLessThanOrEqual(1);
      const r = rollItem(rng, { ilvl: 3, grade: 'rare' }, cfg);
      expect(r.affixes.length - (BASES[r.base].extraAffix ?? 0)).toBe(2);
      const u = rollItem(rng, { ilvl: 3, grade: 'unique' }, cfg);
      expect(u.unique).toBeDefined();
      expect(u.base).toBe(UNIQUES[u.unique!].base);
      const s = rollItem(rng, { ilvl: 3, grade: 'set', chapter: 1 }, cfg);
      expect(s.set).toBe('gravekeeper');
    }
  });

  it('옵션은 그 부위에 붙을 수 있는 것만, 중복 없이', () => {
    const rng = new Rng(2);
    for (let i = 0; i < 300; i++) {
      const it = rollItem(rng, { ilvl: 5, grade: 'rare' }, cfg);
      const base = BASES[it.base];
      const ids = it.affixes.map((a) => a.id);
      expect(new Set(ids).size).toBe(ids.length);
      for (const id of ids) {
        expect(AFFIXES[id].slots).toContain(base.kind);
        if (AFFIXES[id].classes && base.class) expect(AFFIXES[id].classes).toContain(base.class);
      }
    }
  });

  it('아이템 레벨이 낮으면 높은 레벨 기본형이 안 나옴', () => {
    const rng = new Rng(3);
    for (let i = 0; i < 200; i++) expect(BASES[rollItem(rng, { ilvl: 1 }, cfg).base].minIlvl).toBeLessThanOrEqual(1);
  });

  it('같은 시드 = 같은 아이템', () => {
    expect(rollItem(new Rng(9), { ilvl: 2, grade: 'rare' }, cfg)).toEqual(rollItem(new Rng(9), { ilvl: 2, grade: 'rare' }, cfg));
  });

  it('이름: 노말·레어는 첫 옵션의 수식어 + 기본형, 유니크는 고유 이름', () => {
    expect(itemName(item('rusty_sword', { affixes: [{ id: 'atk', value: 3 }] }))).toBe('사나운 녹슨 장검');
    expect(itemName(item('rusty_sword', { grade: 'unique', unique: 'deadmans_blade' }))).toBe('망자의 장검');
  });
});

describe('장착 규칙', () => {
  it('장착하면 가방에서 빠지고, 원래 끼던 것은 가방으로', () => {
    const a = item('rusty_sword');
    const b = item('knight_sword');
    const v = inv([a, b]);
    expect(equip(v, a.uid).ok).toBe(true);
    expect(v.equipment.weapon).toBe(a);
    expect(equip(v, b.uid).ok).toBe(true);
    expect(v.equipment.weapon).toBe(b);
    expect(v.bag).toEqual([a]);
  });

  it('양손무기를 끼면 왼손이 가방으로', () => {
    const shield = item('wooden_shield');
    const great = item('heavy_greatsword');
    const v = inv([shield, great]);
    equip(v, shield.uid);
    expect(equip(v, great.uid).ok).toBe(true);
    expect(v.equipment.offhand).toBeUndefined();
    expect(v.bag).toEqual([shield]);
  });

  it('양손무기를 낀 채 왼손을 끼면 무기가 가방으로', () => {
    const shield = item('wooden_shield');
    const great = item('heavy_greatsword');
    const v = inv([great, shield]);
    equip(v, great.uid);
    expect(equip(v, shield.uid).ok).toBe(true);
    expect(v.equipment.weapon).toBeUndefined();
    expect(v.bag).toEqual([great]);
  });

  it('가방이 꽉 차면 두 개가 빠지는 장착은 거절', () => {
    const sword = item('rusty_sword');
    const shield = item('wooden_shield');
    const great = item('heavy_greatsword');
    const v = inv([sword, shield, great], 3);
    equip(v, sword.uid);
    equip(v, shield.uid);
    v.bag.push(item('bone_ring'), item('bone_ring')); // 가방 3칸 꽉 참
    expect(equip(v, great.uid).ok).toBe(false);
  });

  it('반지는 두 칸', () => {
    const r1 = item('bone_ring');
    const r2 = item('bone_ring');
    const v = inv([r1, r2]);
    equip(v, r1.uid);
    equip(v, r2.uid);
    expect(v.equipment.ring1).toBe(r1);
    expect(v.equipment.ring2).toBe(r2);
  });

  it('가방이 꽉 차면 해제 불가', () => {
    const s = item('rusty_sword');
    const v = inv([s], 1);
    equip(v, s.uid);
    v.bag.push(item('bone_ring'));
    expect(unequip(v, 'weapon').ok).toBe(false);
  });
});

describe('능력치 합산', () => {
  it('기본 능력치 + 아이템 + 옵션', () => {
    const sword = item('rusty_sword', { affixes: [{ id: 'atk', value: 4 }, { id: 'block_sword', value: 0.1 }, { id: 'firstStrike', value: 0.2 }] });
    const build = buildHero(HERO, 'strike', { weapon: sword }, cfg);
    expect(build.stats.atk).toBe(10 + 8 + 4);
    expect(build.stats.blockBonus!.sword).toBeCloseTo(0.1);
    expect(build.mods.firstStrike).toBeCloseTo(0.2);
  });

  it('아이템 레벨이 오르면 기본 능력치도 오름', () => {
    const lv1 = buildHero(HERO, 'strike', { weapon: item('rusty_sword', { ilvl: 1 }) }, cfg).stats.atk;
    const lv5 = buildHero(HERO, 'strike', { weapon: item('rusty_sword', { ilvl: 5 }) }, cfg).stats.atk;
    expect(lv5).toBeGreaterThan(lv1);
  });

  it('목걸이가 필살기를 정하고, 없으면 기본 필살기', () => {
    expect(buildHero(HERO, 'strike', {}, cfg).ultimate).toBe('strike');
    expect(buildHero(HERO, 'strike', { necklace: item('broken_clock') }, cfg).ultimate).toBe('time_stop');
  });

  it('유니크 고유 효과', () => {
    const b = buildHero(HERO, 'strike', { weapon: item('rusty_sword', { grade: 'unique', unique: 'deadmans_blade' }) }, cfg);
    expect(b.mods.executeMaxHpPct).toBeCloseTo(0.1);
  });

  it('세트 2개 → 2세트 효과, 4개 → 4세트 효과까지', () => {
    const set = (base: string) => item(base, { grade: 'set', set: 'gravekeeper' });
    const two = buildHero(HERO, 'strike', { helmet: set('gravekeeper_hood'), armor: set('gravekeeper_coat') }, cfg);
    expect(two.stats.blockBonus!.skull).toBeCloseTo(0.3);
    expect(two.mods.postUltDouble).toBe(0);
    const four = buildHero(
      HERO,
      'strike',
      { helmet: set('gravekeeper_hood'), armor: set('gravekeeper_coat'), gloves: set('gravekeeper_gloves'), boots: set('gravekeeper_boots') },
      cfg,
    );
    expect(four.mods.postUltDouble).toBe(1);
  });

  it('외형: 장착한 무기·방패가 보이도록', () => {
    const look = buildHero(HERO, 'strike', { weapon: item('heavy_greatsword'), helmet: item('iron_helm') }, cfg).look;
    expect(look.weapon).toBe('greatsword');
    expect(look.weaponClass).toBe('greatsword');
    expect(look.helmet).toBe('helm');
    expect(look.offhand).toBeNull();
  });
});

describe('드랍: 굴리기 → 획득자 → 지급', () => {
  it('골드는 항상, 아이템은 확률', () => {
    const rng = new Rng(5);
    let items = 0;
    for (let i = 0; i < 400; i++) {
      const d = rollDrop(rng, 'ghoul', '구울', 2, 1, cfg);
      expect(d.gold).toBeGreaterThanOrEqual(6);
      if (d.item) items++;
    }
    expect(items).toBeGreaterThan(120);
    expect(items).toBeLessThan(280);
  });

  it('가방이 꽉 차면 넣지 않고 선택을 요구, 버리고 넣기 가능', () => {
    const v = inv([item('bone_ring')], 1);
    const wallet = { gold: 0, materials: { enhance: 0, protect: 0, downProtect: 0, shard: 0 } };
    const newItem = item('rusty_sword');
    expect(grant(v, wallet, { item: newItem, gold: 10, materials: { enhance: 2 }, source: '구울' })).toEqual({ kind: 'bagFull' });
    expect(wallet.materials.enhance).toBe(2);
    expect(wallet.gold).toBe(10);
    expect(swapIntoBag(v, v.bag[0].uid, newItem)).toBe(true);
    expect(v.bag).toEqual([newItem]);
  });
});

describe('저장', () => {
  it('저장했다가 불러오면 같음', () => {
    const mem = new Map<string, string>();
    const storage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) };
    const save = loadSave(storage, 20);
    save.gold = 123;
    save.inventory.bag.push(item('rusty_sword'));
    writeSave(storage, save);
    expect(loadSave(storage, 20)).toEqual(save);
  });

  it('깨진 저장이나 저장소가 없어도 새로 시작', () => {
    expect(migrate('엉망', 20)).toBeNull();
    expect(loadSave(null, 20).inventory.bagSize).toBe(20);
    const broken = { getItem: () => '{이건 json 아님', setItem: () => {} };
    expect(loadSave(broken, 20).gold).toBe(0);
  });
});
