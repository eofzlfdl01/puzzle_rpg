import { describe, expect, it } from 'vitest';
import { Board } from '../src/core/board/Board';
import { isValidMove } from '../src/core/board/moves';
import { Battle } from '../src/core/combat/Battle';
import { makeParticipant, type BaseStats, type Traits } from '../src/core/combat/participant';

const stats = (over: Partial<BaseStats> = {}): BaseStats => ({ maxHp: 100, atk: 10, mag: 10, def: 0, speed: 10, critChance: 0, critDamage: 1.5, lifesteal: 0, ...over });
function setup(traits: Traits = {}, enemy: Partial<BaseStats> = {}) {
  return new Battle({
    seed: 3,
    participants: [
      makeParticipant({ id: 'hero', name: 'h', team: 'player', stats: stats({ speed: 99 }), controller: 'local', visual: 'hero' }),
      makeParticipant({ id: 'e1', name: 'e', team: 'enemy', stats: stats(enemy), controller: 'ai', visual: 'ghoul', traits }),
    ],
  });
}

describe('5개 매치 = 바로 2단계', () => {
  it('5일자로 맞추면 합체 줄에 2단계로 쌓임', () => {
    const b = setup();
    b.board.cells = Board.fromLetters(['SSDSSK', 'PKSPMD', 'KDPKDM', 'MPKDPK', 'DKMSMD', 'PMDKPS']).cells;
    b.beginTurn();
    const ev = b.tryMove({ a: { r: 0, c: 2 }, b: { r: 1, c: 2 } })!;
    const first = ev.find((e) => e.kind === 'cascade');
    expect(first && first.kind === 'cascade' && first.groups[0].chain[0]).toEqual({ type: 'sword', tier: 2 });
  });
});

describe('특수 블록', () => {
  it('사슬 블록은 움직일 수 없음', () => {
    const board = Board.fromLetters(['SSDS', 'PKMK']);
    board.cells[0][2]!.mod = 'chain';
    expect(isValidMove(board, { a: { r: 0, c: 2 }, b: { r: 0, c: 3 } })).toBe(false);
  });

  it('저주 블록이 남아 있으면 내 턴 시작마다 피해', () => {
    const b = setup();
    b.board.cells[0][0]!.mod = 'curse';
    b.board.cells[1][1]!.mod = 'curse';
    const ev = b.beginTurn();
    expect(ev).toContainEqual(expect.objectContaining({ kind: 'dot', source: 'curse', amount: 6 }));
    expect(b.get('hero').hp).toBe(94);
  });

  it('저주는 건 쪽은 피해를 받지 않음', () => {
    const b = setup();
    b.board.cells[0][0]!.mod = 'curse';
    b.board.cells[0][0]!.modBy = 'enemy';
    b.beginTurn(); // 내 턴: 피해
    expect(b.get('hero').hp).toBeLessThan(100);
    b.skipTurn();
    const ev = b.beginTurn(); // 적 턴: 피해 없음
    expect(ev.some((e) => e.kind === 'dot' && e.source === 'curse')).toBe(false);
  });

  it('방해형은 턴이 끝날 때 저주·사슬 블록을 만듦', () => {
    const b = setup({ curseBlocks: 2, chainBlocks: 1 });
    b.beginTurn();
    b.skipTurn(); // 내 턴
    b.beginTurn();
    const ev = b.skipTurn(); // 적 턴 끝
    const mod = ev.find((e) => e.kind === 'blockMod');
    expect(mod && mod.kind === 'blockMod' && mod.changes.map((c) => c.mod).sort()).toEqual(['chain', 'curse', 'curse']);
  });
});

describe('보스 패턴', () => {
  it('독: 내 턴 시작마다 최대 체력 비례 피해', () => {
    const b = setup({ poison: 0.05 });
    const ev = b.beginTurn();
    expect(ev).toContainEqual(expect.objectContaining({ kind: 'dot', source: 'poison', amount: 5 }));
  });

  it('제한 시간 감소', () => {
    expect(setup({ timeReduce: 4 }).timeReduction()).toBe(4);
  });

  it('세 번째 턴마다 힘을 모아 필살기', () => {
    const b = setup({ chargeEvery: 3 });
    const charges: boolean[] = [];
    for (let i = 0; i < 3; i++) {
      b.beginTurn();
      b.skipTurn(); // 내 턴
      const ev = b.beginTurn();
      charges.push(ev.some((e) => e.kind === 'charge'));
      b.get('e1').gauge = 0;
      b.skipTurn();
    }
    expect(charges).toEqual([false, false, true]);
  });

  it('그림자 분신: 내 능력치를 복사', () => {
    const b = setup({ copyStats: 0.9 }, { atk: 1 });
    expect(b.get('e1').stats.atk).toBe(9);
    expect(b.get('e1').hp).toBe(90);
  });
});
