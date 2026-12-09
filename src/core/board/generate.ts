import type { Rng } from '../rng';
import { BLOCK_TYPES, type Block, type BlockType } from '../types';
import { Board } from './Board';
import { findMatches } from './match';
import { findValidMoves } from './moves';

/** 시작 보드: 이미 맞춰진 줄이 없고, 둘 수 있는 수가 하나 이상 있음 */
export function createInitialBoard(
  rows: number,
  cols: number,
  rng: Rng,
  types: readonly BlockType[] = BLOCK_TYPES,
): Board {
  for (let attempt = 0; attempt < 100; attempt++) {
    const b = new Board(rows, cols);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const banned = new Set<BlockType>();
        const l1 = b.cells[r][c - 1];
        const l2 = b.cells[r][c - 2];
        if (l1 && l2 && l1.type === l2.type) banned.add(l1.type);
        const u1 = r >= 1 ? b.cells[r - 1][c] : null;
        const u2 = r >= 2 ? b.cells[r - 2][c] : null;
        if (u1 && u2 && u1.type === u2.type) banned.add(u1.type);
        b.cells[r][c] = b.newBlock(rng.pick(types.filter((t) => !banned.has(t))));
      }
    }
    if (findValidMoves(b).length > 0) return b;
  }
  throw new Error('시작 보드를 만들지 못했습니다');
}

/** 둘 수 있는 수가 없을 때: 기존 블록을 섞어서 매치 없음 + 둘 수 있는 수 있음 상태로 */
export function shuffleBoard(board: Board, rng: Rng): void {
  const blocks: Block[] = [];
  for (const row of board.cells) for (const cell of row) if (cell) blocks.push(cell);

  for (let attempt = 0; attempt < 200; attempt++) {
    rng.shuffle(blocks);
    let i = 0;
    for (let r = 0; r < board.rows; r++) for (let c = 0; c < board.cols; c++) board.cells[r][c] = blocks[i++] ?? null;
    if (findMatches(board).length === 0 && findValidMoves(board).length > 0) return;
  }
  // 섞어도 안 되는 극단적인 경우: 새 보드로 교체
  const fresh = createInitialBoard(board.rows, board.cols, rng);
  for (let r = 0; r < board.rows; r++) {
    for (let c = 0; c < board.cols; c++) board.cells[r][c] = board.newBlock(fresh.cells[r][c]!.type);
  }
}
