import type { Pos } from '../types';
import type { Board } from './Board';
import { DEFAULT_MATCH_RULE, hasMatchAt, type MatchRule } from './match';

export interface Move {
  a: Pos;
  b: Pos;
}

export const isAdjacent = (a: Pos, b: Pos) => Math.abs(a.r - b.r) + Math.abs(a.c - b.c) === 1;

/** 교환했을 때 매치가 생기는 수인가 (생기지 않으면 되돌림) */
export function isValidMove(board: Board, m: Move, rule: MatchRule = DEFAULT_MATCH_RULE): boolean {
  if (!board.inBounds(m.a) || !board.inBounds(m.b) || !isAdjacent(m.a, m.b)) return false;
  const A = board.get(m.a);
  const B = board.get(m.b);
  if (!A || !B || A.type === B.type) return false;
  // 사슬 블록은 움직일 수 없음
  if (A.mod === 'chain' || B.mod === 'chain') return false;
  board.swap(m.a, m.b);
  const ok = hasMatchAt(board, m.a, rule) || hasMatchAt(board, m.b, rule);
  board.swap(m.a, m.b);
  return ok;
}

export function findValidMoves(board: Board, rule: MatchRule = DEFAULT_MATCH_RULE): Move[] {
  const moves: Move[] = [];
  for (let r = 0; r < board.rows; r++) {
    for (let c = 0; c < board.cols; c++) {
      const a = { r, c };
      for (const b of [
        { r, c: c + 1 },
        { r: r + 1, c },
      ]) {
        const m = { a, b };
        if (isValidMove(board, m, rule)) moves.push(m);
      }
    }
  }
  return moves;
}
