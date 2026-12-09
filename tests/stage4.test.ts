import { describe, expect, it } from 'vitest';
import { Battle } from '../src/core/combat/Battle';
import { makeParticipant } from '../src/core/combat/participant';
import { DEFAULT_CONFIG } from '../src/core/config';
import { CHAPTERS, MONSTERS, makeMonster } from '../src/core/data';
import { rollDrop } from '../src/core/items/loot';
import { Rng } from '../src/core/rng';
import { exportCode, importCode, newSave } from '../src/core/save';

const cfg = DEFAULT_CONFIG.balance.items;

describe('챕터 데이터', () => {
  it('1챕터는 10스테이지, 5는 중간보스, 10은 필드보스, 몬스터는 2~3마리', () => {
    const ch = CHAPTERS[1];
    expect(ch.stages).toHaveLength(10);
    expect(ch.stages[4].boss).toBe('mid');
    expect(ch.stages[9].boss).toBe('field');
    for (const s of ch.stages) {
      expect(s.waves.length).toBeGreaterThanOrEqual(2);
      expect(s.waves.length).toBeLessThanOrEqual(3);
      for (const w of s.waves) expect(MONSTERS[w]).toBeDefined();
    }
  });

  it('튜토리얼(1~2)은 제한 시간 없음', () => {
    expect(CHAPTERS[1].stages[0].timeLimit).toBe(false);
    expect(CHAPTERS[1].stages[1].timeLimit).toBe(false);
    expect(CHAPTERS[1].stages[2].timeLimit).toBe(true);
  });
});

describe('정예와 보스', () => {
  it('정예는 더 강하고 이름이 바뀜', () => {
    const n = makeMonster('ghoul', 0);
    const e = makeMonster('ghoul', 0, { elite: true });
    expect(e.stats.maxHp).toBeGreaterThan(n.stats.maxHp);
    expect(e.stats.atk).toBeGreaterThan(n.stats.atk);
    expect(e.name).toBe('정예 구울');
    expect(e.tags).toContain('elite');
  });

  it('보스는 정예가 되지 않음', () => {
    expect(makeMonster('grave_digger', 0, { elite: true }).tags).toEqual(['boss-mid']);
  });

  it('스테이지 배율', () => {
    expect(makeMonster('ghoul', 0, { scale: 1.5 }).stats.maxHp).toBe(Math.round(MONSTERS.ghoul.stats.maxHp * 1.5));
  });

  it('정예는 드랍이 더 잘 나옴', () => {
    const count = (rank: 'normal' | 'elite') => {
      const rng = new Rng(11);
      let n = 0;
      for (let i = 0; i < 500; i++) if (rollDrop(rng, 'ghoul', 'g', 2, 1, cfg, rank).item) n++;
      return n;
    };
    expect(count('elite')).toBeGreaterThan(count('normal') + 100);
  });

  it('중간보스: 아이템 확정 + 강화 주문서 확정', () => {
    const rng = new Rng(3);
    for (let i = 0; i < 50; i++) {
      const d = rollDrop(rng, 'grave_digger', 'b', 3, 1, cfg, 'mid');
      expect(d.item).not.toBeNull();
      expect(d.materials.enhance).toBeGreaterThanOrEqual(1);
    }
  });

  it('필드보스: 챕터 세트 확정, 가끔 파괴 방지 주문서', () => {
    const rng = new Rng(4);
    let protect = 0;
    for (let i = 0; i < 200; i++) {
      const d = rollDrop(rng, 'gravekeeper', 'b', 5, 1, cfg, 'field');
      expect(d.item?.set).toBe('gravekeeper');
      if (d.materials.protect) protect++;
    }
    expect(protect).toBeGreaterThan(10);
    expect(protect).toBeLessThan(60);
  });

  it('중간보스는 체력이 절반 아래로 내려가면 해골 병사를 한 번 소환 (소환수가 먼저 맞음)', () => {
    const hero = makeParticipant({
      id: 'hero',
      name: 'h',
      team: 'player',
      stats: { maxHp: 999, atk: 10, mag: 10, def: 0, speed: 99, critChance: 0, critDamage: 1.5, lifesteal: 0 },
      controller: 'local',
      visual: 'hero',
    });
    const boss = makeMonster('grave_digger', 0);
    const b = new Battle({ seed: 1, participants: [hero, boss], summon: (k, id) => makeMonster(k, 9, { id }) });
    b.beginTurn();
    boss.hp = Math.floor(boss.stats.maxHp * 0.4);
    hero.gauge = 100;
    const ev = b.useUltimate()!;
    expect(ev).toContainEqual({ kind: 'summon', id: 'e1-s', by: 'e1' });
    expect(b.opponentsOf(hero)[0].id).toBe('e1-s');
    // 두 번째로 내려가도 다시 소환하지 않음
    hero.gauge = 100;
    const ev2 = b.useUltimate()!;
    expect(ev2.filter((e) => e.kind === 'summon')).toHaveLength(0);
  });
});

describe('세이브 내보내기 / 불러오기', () => {
  it('내보낸 코드를 불러오면 같음', () => {
    const s = newSave(20);
    s.gold = 777;
    s.progress.cleared.push('1-1', '1-2');
    s.materials.enhance = 3;
    const code = exportCode(s);
    expect(code.startsWith('SO1.')).toBe(true);
    const r = importCode(code, 20);
    expect(r.ok && r.data).toEqual(s);
  });

  it('한글이 든 저장도 문제없음', () => {
    const s = newSave(20);
    s.inventory.bag.push({ uid: '가', base: 'rusty_sword', grade: 'normal', ilvl: 1, affixes: [], enhance: 0 });
    const r = importCode(exportCode(s), 20);
    expect(r.ok).toBe(true);
  });

  it('잘리거나 바뀐 코드는 거절', () => {
    const code = exportCode(newSave(20));
    expect(importCode(code.slice(0, -5), 20).ok).toBe(false);
    const mid = 12;
    const tampered = code.slice(0, mid) + (code[mid] === 'x' ? 'y' : 'x') + code.slice(mid + 1);
    expect(importCode(tampered, 20).ok).toBe(false);
    expect(importCode('아무거나', 20).ok).toBe(false);
  });

  it('줄바꿈·공백이 섞여도 불러옴', () => {
    const code = exportCode(newSave(20));
    const messy = `  ${code.slice(0, 20)}\n${code.slice(20)}  `;
    expect(importCode(messy, 20).ok).toBe(true);
  });
});
