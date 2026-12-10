import { samePos, type Block, type Pos } from '../types';
import type { Board } from './Board';
import { DEFAULT_MATCH_RULE, findMatches, type MatchGroup, type MatchRule } from './match';

export interface Fall {
  id: number;
  c: number;
  fromR: number;
  toR: number;
}

export interface Spawn {
  block: Block;
  r: number;
  c: number;
  /** 보드 위쪽 가상 행 (음수). 화면에서 여기서부터 떨어뜨린다 */
  fromR: number;
}

export interface ClearedGroup extends MatchGroup {
  ids: number[];
  /** 이 매치에 섞인 룬 블록 수 */
  runes: number;
}

export interface CascadeStep {
  groups: ClearedGroup[];
  falls: Fall[];
  spawns: Spawn[];
}

/** 새 블록 생성기. null이면 빈칸으로 둠 (AI 시뮬레이션: 무엇이 떨어질지 모른다고 가정) */
export type Refill = ((board: Board, r: number, c: number) => Block) | null;

/** 빈칸 위의 블록을 아래로 떨어뜨리고, 위쪽 빈칸을 채운다 */
export function collapse(board: Board, refill: Refill): { falls: Fall[]; spawns: Spawn[] } {
  const falls: Fall[] = [];
  const spawns: Spawn[] = [];
  for (let c = 0; c < board.cols; c++) {
    let write = board.rows - 1;
    for (let r = board.rows - 1; r >= 0; r--) {
      const cell = board.cells[r][c];
      if (!cell) continue;
      if (r !== write) {
        board.cells[write][c] = cell;
        board.cells[r][c] = null;
        falls.push({ id: cell.id, c, fromR: r, toR: write });
      }
      write--;
    }
    const empty = write + 1;
    for (let r = write; r >= 0; r--) {
      const block = refill ? refill(board, r, c) : null;
      board.cells[r][c] = block;
      if (block) spawns.push({ block, r, c, fromR: r - empty });
    }
  }
  return { falls, spawns };
}

/**
 * 매치 → 제거 → 낙하 → 리필을 더 이상 매치가 없을 때까지 반복.
 * priority: 첫 단계에서 이 칸을 포함한 매치를 먼저 쌓는다 (플레이어가 옮긴 블록).
 */
export function resolveCascades(
  board: Board,
  refill: Refill,
  priority: Pos[] = [],
  rule: MatchRule = DEFAULT_MATCH_RULE,
): CascadeStep[] {
  const steps: CascadeStep[] = [];
  for (let guard = 0; guard < 100; guard++) {
    let groups = findMatches(board, rule);
    if (groups.length === 0) break;
    if (steps.length === 0 && priority.length > 0) {
      const hit = (g: MatchGroup) => g.cells.some((p) => priority.some((q) => samePos(p, q)));
      groups = [...groups.filter(hit), ...groups.filter((g) => !hit(g))];
    }
    const cleared: ClearedGroup[] = groups.map((g) => ({
      ...g,
      ids: g.cells.map((p) => board.get(p)!.id),
      runes: g.cells.filter((p) => board.get(p)!.mod === 'rune').length,
    }));
    for (const g of groups) for (const p of g.cells) board.set(p, null);
    const { falls, spawns } = collapse(board, refill);
    steps.push({ groups: cleared, falls, spawns });
  }
  return steps;
}
