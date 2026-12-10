import { describe, expect, it } from 'vitest';
import { Board } from '../src/core/board/Board';
import { Battle } from '../src/core/combat/Battle';
import type { BattleEvent } from '../src/core/combat/events';
import { makeParticipant, type BaseStats, type Mods } from '../src/core/combat/participant';
import { DEFAULT_CONFIG } from '../src/core/config';

const stats = (over: Partial<BaseStats> = {}): BaseStats => ({
  maxHp: 1000,
  atk: 10,
  mag: 10,
  def: 0,
  speed: 10,
  critChance: 0,
  critDamage: 1.5,
  lifesteal: 0,
  ...over,
});

// 새 블록이 바로 터지지 않게 해서 결과를 예측 가능하게
const cfg = structuredClone(DEFAULT_CONFIG);
cfg.balance.board.refillAvoidMatch = 1;

function setup(heroMods: Partial<Mods> = {}, enemyMods: Partial<Mods> = {}, ult = 'strike', hero: Partial<BaseStats> = {}) {
  return new Battle({
    seed: 7,
    config: cfg,
    participants: [
      makeParticipant({ id: 'hero', name: 'h', team: 'player', stats: stats(hero), controller: 'local', visual: 'hero', mods: heroMods, ultimate: ult }),
      makeParticipant({ id: 'e1', name: 'e', team: 'enemy', stats: stats(), controller: 'ai', visual: 'ghoul', mods: enemyMods, ai: { mistakeChance: 0, topN: 1 } }),
    ],
  });
}
const setBoard = (b: Battle, lines: string[]) => (b.board.cells = Board.fromLetters(lines).cells);
const SWORD3 = ['SSDSKP', 'PKMPMD', 'KDPKSM', 'MPKDPK', 'DKMSMD', 'PMDKPS'];
const move = { a: { r: 0, c: 2 }, b: { r: 0, c: 3 } };
const firstDamage = (ev: BattleEvent[]) => {
  const a = ev.find((e) => e.kind === 'action');
  return a && a.kind === 'action' && a.results[0]?.kind === 'damage' ? a.results[0].amount : -1;
};

describe('퍼즐 연동 옵션', () => {
  it('선제의 일격: 첫 효과 +50%', () => {
    const base = setup();
    setBoard(base, SWORD3);
    base.beginTurn();
    const plain = firstDamage(base.tryMove(move)!);

    const b = setup({ firstStrike: 0.5 });
    setBoard(b, SWORD3);
    b.beginTurn();
    expect(firstDamage(b.tryMove(move)!)).toBe(Math.round(plain * 1.5));
  });

  it('빠른 손: 남은 시간 1초당 효과 증가', () => {
    const b = setup({ quickHands: 0.01 });
    setBoard(b, SWORD3);
    b.beginTurn();
    expect(firstDamage(b.tryMove(move, { secondsLeft: 10 })!)).toBe(11); // 10 × 1.1
  });

  it('사각의 수호: ㅁ 모양으로 맞추면 쉴드', () => {
    const b = setup({ squareGuard: 9 });
    // (1,2)D ↔ (1,1)S → 2×2 S
    setBoard(b, ['SSDKMP', 'SDSPMD', 'KPKDSM', 'MKPMPK', 'DMKSKD', 'PKDKPS']);
    b.beginTurn();
    const ev = b.tryMove({ a: { r: 1, c: 1 }, b: { r: 1, c: 2 } })!;
    expect(ev).toContainEqual(expect.objectContaining({ kind: 'bonus', name: '사각의 수호' }));
  });

  it('이어지는 숨: 추가 턴에 필요한 매치 수 감소', () => {
    expect(setup().extraTurnMatchesFor(setup().get('hero'))).toBe(4);
    const b = setup({ extraTurnEase: 1 });
    expect(b.extraTurnMatchesFor(b.get('hero'))).toBe(3);
  });

  it('가시: 맞으면 받은 피해 일부를 되돌림', () => {
    const b = setup({}, { thorns: 0.5 });
    setBoard(b, SWORD3);
    b.beginTurn();
    const ev = b.tryMove(move)!;
    expect(ev).toContainEqual(expect.objectContaining({ kind: 'bonus', name: '가시' }));
    expect(b.get('hero').hp).toBe(1000 - 5);
  });

  it('망령의 그릇: 시작 게이지', () => {
    expect(setup({ soulVessel: 20 }).get('hero').gauge).toBe(20);
  });

  it('견제: 적이 게이지를 얻으면 나도', () => {
    const b = setup({ denial: 5 });
    // 적 차례에 적이 해골 매치
    setBoard(b, ['KKDKSP', 'PSMPMD', 'SDPSKM', 'MPSDPS', 'DSMKMD', 'PMDSPK']);
    b.beginTurn();
    b.skipTurn();
    b.beginTurn();
    b.tryMove(move);
    expect(b.get('e1').gauge).toBeGreaterThan(0);
    expect(b.get('hero').gauge).toBe(5);
  });

  it('까마귀 깃털 장화: 느려도 항상 선공', () => {
    const b = new Battle({
      seed: 1,
      participants: [
        makeParticipant({ id: 'hero', name: 'h', team: 'player', stats: stats({ speed: 1 }), controller: 'local', visual: 'hero', mods: { alwaysFirst: 1 } }),
        makeParticipant({ id: 'e1', name: 'e', team: 'enemy', stats: stats({ speed: 99 }), controller: 'ai', visual: 'ghoul' }),
      ],
    });
    expect(b.active.id).toBe('hero');
  });
});

describe('목걸이 필살기', () => {
  it('시간 정지: 적의 다음 턴을 건너뜀', () => {
    const b = setup({}, {}, 'time_stop');
    b.beginTurn();
    b.get('hero').gauge = 100;
    const ev = b.useUltimate()!;
    expect(ev).toContainEqual(expect.objectContaining({ kind: 'status', target: 'e1', status: 'stun' }));
    b.skipTurn(); // 내 턴 끝
    const enemyTurn = b.beginTurn();
    expect(enemyTurn).toContainEqual({ kind: 'stunned', actor: 'e1' });
    expect(b.active.id).toBe('hero'); // 바로 내 턴
  });

  it('저주: 적 공격력 35% 감소, 3턴 뒤 풀림', () => {
    const b = setup({}, {}, 'curse');
    b.beginTurn();
    b.get('hero').gauge = 100;
    b.useUltimate();
    expect(b.get('e1').statuses[0]).toMatchObject({ kind: 'weaken', turns: 3 });
    for (let i = 0; i < 3; i++) {
      b.skipTurn(); // 내 턴
      b.beginTurn();
      b.skipTurn(); // 적 턴 (약화 1 감소)
      b.beginTurn();
    }
    expect(b.get('e1').statuses).toHaveLength(0);
  });

  it('망자의 방벽: 큰 쉴드 + 받은 피해 반사', () => {
    const b = setup({}, {}, 'dead_bulwark', { def: 10 });
    b.beginTurn();
    b.get('hero').gauge = 100;
    b.useUltimate();
    expect(b.get('hero').shield).toBe(50);
    expect(b.get('hero').statuses[0]).toMatchObject({ kind: 'reflect' });
  });

  it('영혼 변환: 가장 많은 블록이 검으로 바뀌고 바로 터짐', () => {
    const b = setup({}, {}, 'soul_convert');
    b.beginTurn();
    b.get('hero').gauge = 100;
    const ev = b.useUltimate()!;
    const conv = ev.find((e) => e.kind === 'convert');
    expect(conv).toBeDefined();
    expect(ev.some((e) => e.kind === 'cascade')).toBe(true);
    expect(b.get('e1').hp).toBeLessThan(1000);
    expect(b.active.id).toBe('hero'); // 턴 소모 없음
  });

  it('묘지기 4세트: 필살기 다음 첫 효과 2배', () => {
    const plain = setup();
    setBoard(plain, SWORD3);
    plain.beginTurn();
    const p = firstDamage(plain.tryMove(move)!);

    const b = setup({ postUltDouble: 1 }, {}, 'strike');
    b.beginTurn();
    b.get('hero').gauge = 100;
    b.useUltimate();
    setBoard(b, SWORD3);
    expect(firstDamage(b.tryMove(move)!)).toBe(p * 2);
  });
});

describe('고행자 빌드', () => {
  type Hit = (...a: unknown[]) => { amount: number };
  const hitOf = (b: Battle) => (b as unknown as { hit: Hit }).hit.bind(b);

  it('고통의 양식: 받은 피해 일부 회복', () => {
    const b = setup({ painFeed: 0.5 });
    const h = b.get('hero');
    h.hp = 50;
    const extra: BattleEvent[] = [];
    const r = hitOf(b)(b.get('e1'), h, 20, 'true', {}, extra);
    expect(h.hp).toBe(50 - r.amount + Math.round(r.amount * 0.5));
    expect(extra.some((e) => e.kind === 'bonus' && e.name === '고통의 양식')).toBe(true);
  });

  it('고행자 세트·피의 고행자: 가시 피해 2배 + 준 만큼 회복', () => {
    const b = setup({ thorns: 0.5, retribution: 1, retributionHeal: 1 });
    const h = b.get('hero');
    const foe = b.get('e1');
    h.hp = 50;
    const foeHp = foe.hp;
    const r = hitOf(b)(foe, h, 20, 'true', {}, []);
    const back = Math.round(r.amount * 0.5 * 2);
    expect(foe.hp).toBe(foeHp - back);
    expect(h.hp).toBe(50 - r.amount + back);
  });

  it('되받아치기: 1단계 패링도 반격', () => {
    const b = setup({ counterBoost: 0.3 });
    const h = b.get('hero');
    h.parry = 0.2;
    h.parryCounter = 0.3;
    const foeHp = b.get('e1').hp;
    hitOf(b)(b.get('e1'), h, 50, 'physical', {}, []);
    expect(b.get('e1').hp).toBeLessThan(foeHp);
  });
});

describe('3단계 수단', () => {
  const chainOf = (ev: BattleEvent[]) => {
    const s = ev.find((e) => e.kind === 'chainStart');
    return s && s.kind === 'chainStart' ? s.chain : [];
  };

  it('룬 블록이 섞인 매치는 한 단계 높게 시작', () => {
    const b = setup();
    setBoard(b, SWORD3);
    b.board.cells[0][0]!.mod = 'rune';
    b.beginTurn();
    const ev = b.tryMove(move)!;
    expect(chainOf(ev)[0]).toEqual({ type: 'sword', tier: 2 });
  });

  it('잔향: 줄의 마지막 효과를 다음 턴 맨 앞으로 넘김', () => {
    const b = setup({ lingeringEcho: 1 });
    // 검 3개 → 그 아래 마법 3개가 연쇄로 터지는 보드 대신, 한 번에 두 매치가 나는 보드
    setBoard(b, ['SSDSKP', 'MMKMPD', 'KDPKSM', 'MPKDPK', 'DKMSMD', 'PMDKPS']);
    b.beginTurn();
    const ev = b.tryMove(move)!;
    const held = ev.find((e) => e.kind === 'echoHeld');
    if (chainOf(ev).length >= 2) {
      expect(held).toBeTruthy();
      expect(b.held.get('hero')).toBeTruthy();
    } else {
      expect(held).toBeUndefined();
    }
  });

  it('잔향으로 넘긴 효과는 다음 턴 같은 매치와 바로 합체', () => {
    const b = setup();
    setBoard(b, SWORD3);
    b.held.set('hero', { type: 'sword', tier: 1 });
    b.beginTurn();
    const ev = b.tryMove(move)!;
    expect(chainOf(ev)[0]).toEqual({ type: 'sword', tier: 2 });
    expect(b.held.has('hero')).toBe(false);
  });

  it('피의 의식: 블록을 바꾸고 바로 터뜨림 / 운명 정렬: 5개 매치 자리가 생김', () => {
    const b = setup({}, {}, 'blood_ritual');
    b.beginTurn();
    b.get('hero').gauge = 100;
    const ev = b.useUltimate()!;
    expect(ev.some((e) => e.kind === 'convert')).toBe(true);

    const a = setup({}, {}, 'fate_arrange');
    a.beginTurn();
    a.get('hero').gauge = 100;
    const ev2 = a.useUltimate()!;
    expect(ev2.some((e) => e.kind === 'arrange')).toBe(true);
    expect((a as unknown as { hasBigMove: () => boolean }).hasBigMove()).toBe(true);
  });
});
