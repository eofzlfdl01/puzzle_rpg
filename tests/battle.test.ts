import { describe, expect, it } from 'vitest';
import { chooseMove } from '../src/core/ai/ai';
import { Board } from '../src/core/board/Board';
import { findValidMoves, type Move } from '../src/core/board/moves';
import { Battle } from '../src/core/combat/Battle';
import { makeParticipant, type BaseStats } from '../src/core/combat/participant';
import { DEFAULT_CONFIG } from '../src/core/config';

const stats = (over: Partial<BaseStats> = {}): BaseStats => ({
  maxHp: 100,
  atk: 10,
  mag: 10,
  def: 0,
  speed: 10,
  critChance: 0,
  critDamage: 1.5,
  lifesteal: 0,
  ...over,
});

/** 추가 턴 기준을 테스트하기 쉬운 값(5개 덩어리 / 5매치)으로 고정한 설정 */
const testConfig = structuredClone(DEFAULT_CONFIG);
testConfig.balance.extraTurn = { shapes: ['line5', 'L5', 'T5'], minMatchesPerTurn: 5, maxPerTurn: 1 };

function setup(seed = 1, hero: Partial<BaseStats> = {}, enemy: Partial<BaseStats> = {}) {
  return new Battle({
    seed,
    config: testConfig,
    participants: [
      makeParticipant({ id: 'hero', name: '방랑자', team: 'player', stats: stats(hero), controller: 'local', visual: 'hero' }),
      makeParticipant({ id: 'e1', name: '구울', team: 'enemy', stats: stats(enemy), controller: 'ai', visual: 'ghoul', ai: { mistakeChance: 0, topN: 1 } }),
    ],
  });
}

/** 테스트용: 보드를 원하는 모양으로 바꿈 */
function setBoard(battle: Battle, lines: string[]) {
  const b = Board.fromLetters(lines);
  battle.board.cells = b.cells;
}

describe('선공', () => {
  it('속도가 높은 쪽이 먼저', () => {
    expect(setup(1, { speed: 5 }, { speed: 9 }).active.id).toBe('e1');
  });
  it('같으면 플레이어 먼저', () => {
    expect(setup(1, { speed: 7 }, { speed: 7 }).active.id).toBe('hero');
  });
});

describe('턴 진행', () => {
  it('무효한 수는 null, 턴 유지', () => {
    const battle = setup();
    expect(battle.tryMove({ a: { r: 0, c: 0 }, b: { r: 5, c: 5 } })).toBeNull();
    expect(battle.active.id).toBe('hero');
  });

  it('검 3개 매치 → 적에게 atk만큼 피해, 상대 턴으로', () => {
    const battle = setup();
    setBoard(battle, ['SSDSKP', 'PKMPMD', 'KDPKSM', 'MPKDPK', 'DKMSMD', 'PMDKPS']);
    battle.beginTurn();
    const events = battle.tryMove({ a: { r: 0, c: 2 }, b: { r: 0, c: 3 } })!;
    const action = events.find((e) => e.kind === 'action');
    expect(action).toMatchObject({ entry: { type: 'sword', tier: 1 }, name: '베기' });
    expect(battle.get('e1').hp).toBeLessThan(100);
    expect(battle.active.id).toBe('e1');
  });

  it('4개 덩어리는 추가 턴 아님 (기준 5개)', () => {
    const battle = setup();
    // (0,2)D와 (1,2)S를 바꾸면 맨 윗줄이 SSSS (4개)
    setBoard(battle, ['SSDSKP', 'PKSPMD', 'KDPKSM', 'MPKDPK', 'DKMSMD', 'PMDKPS']);
    battle.beginTurn();
    const ev = battle.tryMove({ a: { r: 0, c: 2 }, b: { r: 1, c: 2 } })!;
    const groups = ev.flatMap((e) => (e.kind === 'cascade' ? e.groups : []));
    expect(groups[0].group.cells).toHaveLength(4);
    // 연쇄로 우연히 5매치 이상이 되거나 5개 덩어리가 생긴 경우가 아니면 추가 턴 없음
    const lucky = groups.length >= 5 || groups.some((g) => ['line5', 'L5', 'T5'].includes(g.group.shape));
    expect(ev.some((e) => e.kind === 'extraTurn')).toBe(lucky);
  });

  it('기준 이상 덩어리 → 추가 턴, 단 한 턴에 1번만', () => {
    const battle = setup();
    // (0,2)D와 (1,2)S를 바꾸면 맨 윗줄이 SSSSS
    const four = ['SSDSSP', 'PKSPMD', 'KDPKDM', 'MPKDPK', 'DKMSMD', 'PMDKPS'];
    const move = { a: { r: 0, c: 2 }, b: { r: 1, c: 2 } };
    setBoard(battle, four);
    battle.beginTurn();
    const ev1 = battle.tryMove(move)!;
    expect(ev1).toContainEqual({ kind: 'extraTurn', actor: 'hero' });
    expect(battle.active.id).toBe('hero');
    expect(battle.isExtraTurn).toBe(true);

    // 추가 턴에서 다시 조건을 만족해도 넘어감
    setBoard(battle, four);
    battle.beginTurn();
    const ev2 = battle.tryMove(move)!;
    expect(ev2.some((e) => e.kind === 'extraTurn')).toBe(false);
    expect(battle.active.id).toBe('e1');
  });

  it('패링: 상대 턴의 피해를 비율로 줄이고, 내 다음 턴 시작 때 풀림', () => {
    const battle = setup(1, { def: 10 });
    setBoard(battle, ['DDSDKP', 'PKMPMD', 'KDPKSM', 'MPKDPK', 'DKMSMD', 'PMDKPS']);
    battle.beginTurn();
    battle.tryMove({ a: { r: 0, c: 2 }, b: { r: 0, c: 3 } });
    const hero = battle.get('hero');
    expect(hero.parry).toBeCloseTo(0.2); // 1단계 패링 20%
    // 적의 공격이 20% 줄어든다
    const hit = (battle as unknown as { hit: (...a: unknown[]) => { amount: number; parried?: number } }).hit.bind(battle);
    const r = hit(battle.get('e1'), hero, 20, 'true', {}, [], false);
    expect(r.parried).toBeUndefined(); // 고정 피해는 못 흘림
    const r2 = hit(battle.get('e1'), hero, 20, 'physical', {}, [], false);
    expect(r2.parried).toBeGreaterThan(0);
    // 상대 턴을 넘기고 내 턴이 돌아오면 풀린다
    for (let i = 0; i < 5 && battle.active.id !== 'hero'; i++) {
      battle.beginTurn();
      battle.skipTurn();
    }
    battle.beginTurn();
    expect(hero.parry).toBe(0);
  });

  it('최고 단계 패링은 흘린 피해 일부로 반격', () => {
    const battle = setup(1, { def: 10 });
    const hero = battle.get('hero');
    hero.parry = 0.7;
    hero.parryCounter = 0.5;
    const foe = battle.get('e1');
    const before = foe.hp;
    const extra: { kind: string; name?: string }[] = [];
    const hit = (battle as unknown as { hit: (...a: unknown[]) => { parried?: number } }).hit.bind(battle);
    const r = hit(foe, hero, 100, 'physical', {}, extra);
    expect(r.parried).toBeGreaterThan(0);
    expect(extra.some((e) => e.kind === 'bonus' && e.name === '반격')).toBe(true);
    expect(foe.hp).toBeLessThan(before);
  });

  it('시간 초과 → 아무것도 안 하고 상대 턴', () => {
    const battle = setup();
    battle.beginTurn();
    const ev = battle.skipTurn();
    expect(ev[0]).toEqual({ kind: 'timeout', actor: 'hero' });
    expect(battle.active.id).toBe('e1');
  });

  it('체력 0이 되면 승패 결정', () => {
    const battle = setup(1, { atk: 1000 });
    setBoard(battle, ['SSDSKP', 'PKMPMD', 'KDPKSM', 'MPKDPK', 'DKMSMD', 'PMDKPS']);
    battle.beginTurn();
    const ev = battle.tryMove({ a: { r: 0, c: 2 }, b: { r: 0, c: 3 } })!;
    expect(ev).toContainEqual({ kind: 'death', target: 'e1' });
    expect(ev).toContainEqual({ kind: 'battleEnd', winner: 'player' });
    expect(battle.winner).toBe('player');
  });
});

describe('결정성 (멀티 대비)', () => {
  it('같은 시드 + 같은 수 = 같은 결과', () => {
    const play = () => {
      const battle = setup(1234);
      const log: string[] = [];
      for (let i = 0; i < 20 && !battle.winner; i++) {
        battle.beginTurn();
        const move: Move = findValidMoves(battle.board)[0];
        battle.tryMove(move);
        log.push(battle.board.toLetters().join('') + battle.participants.map((p) => p.hp).join(','));
      }
      return log;
    };
    expect(play()).toEqual(play());
  });
});

describe('AI', () => {
  it('항상 유효한 수를 고름', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const battle = setup(seed);
      const move = chooseMove(battle, battle.get('e1'), battle.aiRng)!;
      expect(findValidMoves(battle.board)).toContainEqual(move);
    }
  });

  it('실수 확률 0이면 가장 큰 피해를 주는 수를 고름', () => {
    const battle = setup(1);
    // 마법 3개(작은 피해) vs 검 4개 → 검을 골라야 함
    setBoard(battle, ['SSDSSK', 'PKSPMD', 'KDPKDM', 'MPKDPK', 'DKMSMD', 'PMDKPS']);
    const move = chooseMove(battle, battle.get('e1'), battle.aiRng)!;
    expect([move.a, move.b]).toContainEqual({ r: 0, c: 2 });
  });
});
