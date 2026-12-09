import { describe, expect, it } from 'vitest';
import { Board } from '../src/core/board/Board';
import { collapse, resolveCascades } from '../src/core/board/cascade';
import { createInitialBoard, shuffleBoard } from '../src/core/board/generate';
import { findMatches } from '../src/core/board/match';
import { findValidMoves, isValidMove } from '../src/core/board/moves';
import { Rng } from '../src/core/rng';

describe('매치 판정', () => {
  it('가로 3개', () => {
    const b = Board.fromLetters(['SSSM', 'MDPK', 'DPKM']);
    const m = findMatches(b);
    expect(m).toHaveLength(1);
    expect(m[0].type).toBe('sword');
    expect(m[0].cells).toEqual([{ r: 0, c: 0 }, { r: 0, c: 1 }, { r: 0, c: 2 }]);
    expect(m[0].longestLine).toBe(3);
  });

  it('세로 4개 → longestLine 4', () => {
    const b = Board.fromLetters(['MS', 'MD', 'MP', 'MK', 'DS']);
    const m = findMatches(b);
    expect(m).toHaveLength(1);
    expect(m[0].longestLine).toBe(4);
  });

  it('L자는 하나의 매치로 묶임 (겹친 칸 중복 없음)', () => {
    const b = Board.fromLetters(['SDP', 'SPD', 'SSS']);
    const m = findMatches(b);
    expect(m).toHaveLength(1);
    expect(m[0].cells).toHaveLength(5);
  });

  it('떨어진 두 매치는 따로, 위→아래 순', () => {
    const b = Board.fromLetters(['DPKS', 'MMMS', 'PKDP', 'KKKD']);
    const m = findMatches(b);
    expect(m.map((g) => g.type)).toEqual(['magic', 'skull']);
  });

  it('같은 행이면 왼쪽부터', () => {
    const b = Board.fromLetters(['SSSDMMM', 'PKPKPKP']);
    expect(findMatches(b).map((g) => g.type)).toEqual(['sword', 'magic']);
  });

  it('5개 한 줄', () => {
    const b = Board.fromLetters(['PPPPP', 'SDSDS']);
    expect(findMatches(b)[0].longestLine).toBe(5);
  });
});

describe('모양 무관 덩어리 (4개 이상)', () => {
  it('2×2 사각형은 터짐', () => {
    const b = Board.fromLetters(['SSD', 'SSP', 'DPK']);
    const m = findMatches(b);
    expect(m).toHaveLength(1);
    expect(m[0].cells).toHaveLength(4);
  });

  it('ㄱ자 4개는 터짐', () => {
    const b = Board.fromLetters(['SSD', 'DSP', 'PSK']);
    // S: (0,0)(0,1)(1,1)(2,1) — 세로 줄은 3개라 일자로도 터지지만, (0,0)까지 한 덩어리로 묶임
    expect(findMatches(b)[0].cells).toHaveLength(4);
  });

  it('일자가 없어도 ㄹ자 4개면 터짐', () => {
    const b = Board.fromLetters(['SSD', 'PSS', 'DPK']);
    expect(findMatches(b)[0].cells).toEqual([{ r: 0, c: 0 }, { r: 0, c: 1 }, { r: 1, c: 1 }, { r: 1, c: 2 }]);
  });

  it('ㄱ자 3개는 안 터짐', () => {
    const b = Board.fromLetters(['SSD', 'SPK', 'DKP']);
    expect(findMatches(b)).toHaveLength(0);
  });

  it('일자 3개에 붙은 같은 블록도 함께 터짐', () => {
    const b = Board.fromLetters(['SSSD', 'PSDK', 'DKPM']);
    expect(findMatches(b)[0].cells).toHaveLength(4);
  });
});

describe('교환', () => {
  it('매치가 생기면 유효', () => {
    const b = Board.fromLetters(['SSDS', 'PKMK']);
    expect(isValidMove(b, { a: { r: 0, c: 2 }, b: { r: 0, c: 3 } })).toBe(true);
  });
  it('매치가 안 생기면 무효 (보드는 그대로)', () => {
    const b = Board.fromLetters(['SDPK', 'MKSD']);
    const before = b.toLetters();
    expect(isValidMove(b, { a: { r: 0, c: 0 }, b: { r: 0, c: 1 } })).toBe(false);
    expect(b.toLetters()).toEqual(before);
  });
  it('이웃하지 않으면 무효', () => {
    const b = Board.fromLetters(['SSDS', 'PKMK']);
    expect(isValidMove(b, { a: { r: 0, c: 0 }, b: { r: 1, c: 1 } })).toBe(false);
  });
});

describe('낙하와 연쇄', () => {
  it('빈칸 위 블록이 떨어지고 위쪽이 채워짐', () => {
    const b = Board.fromLetters(['S', 'D', '.', 'P']);
    const refill = (bd: Board) => bd.newBlock('skull');
    const { falls, spawns } = collapse(b, refill);
    expect(b.toLetters()).toEqual(['K', 'S', 'D', 'P']);
    expect(falls).toHaveLength(2);
    expect(spawns).toEqual([expect.objectContaining({ r: 0, c: 0, fromR: -1 })]);
  });

  it('터진 자리로 위 블록이 내려옴', () => {
    const b = Board.fromLetters(['DMMK', 'SSSP', 'MKPM', 'KPDK']);
    const steps = resolveCascades(b, null);
    expect(steps[0].groups[0].type).toBe('sword');
    expect(b.toLetters()).toEqual(['...K', 'DMMP', 'MKPM', 'KPDK']);
  });

  it('연쇄 여러 단계', () => {
    // S 3개가 터지면 M이 떨어져 세로로 MMM이 됨
    const b = Board.fromLetters(['M.', 'SD', 'SP', 'SK', 'MD', 'MP']);
    const steps = resolveCascades(b, null);
    expect(steps.map((s) => s.groups[0].type)).toEqual(['sword', 'magic']);
  });

  it('우선 칸을 포함한 매치가 먼저', () => {
    const b = Board.fromLetters(['SSSDMMM', 'PKPKPKP']);
    const steps = resolveCascades(b, null, [{ r: 0, c: 5 }]);
    expect(steps[0].groups.map((g) => g.type)).toEqual(['magic', 'sword']);
  });
});

describe('시작 보드와 섞기', () => {
  it('시작 보드에는 매치가 없고 둘 수 있는 수가 있음 (여러 시드)', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const b = createInitialBoard(6, 6, new Rng(seed));
      expect(findMatches(b)).toHaveLength(0);
      expect(findValidMoves(b).length).toBeGreaterThan(0);
    }
  });

  it('같은 시드 = 같은 보드', () => {
    const a = createInitialBoard(6, 6, new Rng(42));
    const b = createInitialBoard(6, 6, new Rng(42));
    expect(a.toLetters()).toEqual(b.toLetters());
  });

  it('둘 수 없는 보드를 섞으면 둘 수 있게 됨', () => {
    const b = Board.fromLetters(['SDPK', 'PKSD', 'SDPK', 'PKSD']);
    expect(findValidMoves(b)).toHaveLength(0);
    shuffleBoard(b, new Rng(7));
    expect(findMatches(b)).toHaveLength(0);
    expect(findValidMoves(b).length).toBeGreaterThan(0);
  });
});
