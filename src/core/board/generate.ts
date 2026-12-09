import type { Rng } from '../rng';
import { BLOCK_TYPES, type Block, type BlockType } from '../types';
import { Board } from './Board';
import { DEFAULT_MATCH_RULE, findMatches, hasMatchAt, type MatchRule } from './match';
import { findValidMoves } from './moves';

/** 시작 보드: 이미 터질 곳이 없고, 둘 수 있는 수가 하나 이상 있음 */
export function createInitialBoard(
  rows: number,
  cols: number,
  rng: Rng,
  rule: MatchRule = DEFAULT_MATCH_RULE,
  types: readonly BlockType[] = BLOCK_TYPES,
): Board {
  for (let attempt = 0; attempt < 200; attempt++) {
    const b = new Board(rows, cols);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        // 이 칸에 놓았을 때 바로 터지지 않는 종류만 고른다
        const ok = types.filter((t) => {
          b.cells[r][c] = { id: 0, type: t };
          return !hasMatchAt(b, { r, c }, rule);
        });
        b.cells[r][c] = b.newBlock(rng.pick(ok.length ? ok : types));
      }
    }
    if (findMatches(b, rule).length === 0 && findValidMoves(b, rule).length > 0) return b;
  }
  throw new Error('시작 보드를 만들지 못했습니다');
}

/** 둘 수 있는 수가 없을 때: 기존 블록을 섞어서 터질 곳 없음 + 둘 수 있는 수 있음 상태로 */
export function shuffleBoard(board: Board, rng: Rng, rule: MatchRule = DEFAULT_MATCH_RULE): void {
  const blocks: Block[] = [];
  for (const row of board.cells) for (const cell of row) if (cell) blocks.push(cell);

  for (let attempt = 0; attempt < 200; attempt++) {
    rng.shuffle(blocks);
    let i = 0;
    for (let r = 0; r < board.rows; r++) for (let c = 0; c < board.cols; c++) board.cells[r][c] = blocks[i++] ?? null;
    if (findMatches(board, rule).length === 0 && findValidMoves(board, rule).length > 0) return;
  }
  // 섞어도 안 되는 극단적인 경우: 새 보드로 교체
  const fresh = createInitialBoard(board.rows, board.cols, rng, rule);
  for (let r = 0; r < board.rows; r++) {
    for (let c = 0; c < board.cols; c++) board.cells[r][c] = board.newBlock(fresh.cells[r][c]!.type);
  }
}
