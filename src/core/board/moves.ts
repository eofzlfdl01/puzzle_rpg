import type { Pos } from '../types';
import type { Board } from './Board';

export interface Move {
  a: Pos;
  b: Pos;
}

export const isAdjacent = (a: Pos, b: Pos) => Math.abs(a.r - b.r) + Math.abs(a.c - b.c) === 1;

function countDir(board: Board, p: Pos, dr: number, dc: number): number {
  const type = board.get(p)?.type;
  let n = 0;
  let r = p.r + dr;
  let c = p.c + dc;
  while (r >= 0 && r < board.rows && c >= 0 && c < board.cols && board.cells[r][c]?.type === type) {
    n++;
    r += dr;
    c += dc;
  }
  return n;
}

/** p 위치의 블록이 가로나 세로로 3개 이상 이어져 있는가 */
export function hasMatchAt(board: Board, p: Pos): boolean {
  if (!board.get(p)) return false;
  const h = 1 + countDir(board, p, 0, -1) + countDir(board, p, 0, 1);
  const v = 1 + countDir(board, p, -1, 0) + countDir(board, p, 1, 0);
  return h >= 3 || v >= 3;
}

/** 교환했을 때 매치가 생기는 수인가 (생기지 않으면 되돌림) */
export function isValidMove(board: Board, m: Move): boolean {
  if (!board.inBounds(m.a) || !board.inBounds(m.b) || !isAdjacent(m.a, m.b)) return false;
  const A = board.get(m.a);
  const B = board.get(m.b);
  if (!A || !B || A.type === B.type) return false;
  // TODO(6단계): 사슬 블록은 움직일 수 없음
  board.swap(m.a, m.b);
  const ok = hasMatchAt(board, m.a) || hasMatchAt(board, m.b);
  board.swap(m.a, m.b);
  return ok;
}

export function findValidMoves(board: Board): Move[] {
  const moves: Move[] = [];
  for (let r = 0; r < board.rows; r++) {
    for (let c = 0; c < board.cols; c++) {
      const a = { r, c };
      for (const b of [
        { r, c: c + 1 },
        { r: r + 1, c },
      ]) {
        const m = { a, b };
        if (isValidMove(board, m)) moves.push(m);
      }
    }
  }
  return moves;
}
