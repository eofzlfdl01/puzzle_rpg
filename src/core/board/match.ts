import type { BlockType, Pos } from '../types';
import type { Board } from './Board';

/**
 * 터지는 규칙 (balance.json "match"):
 *  - 가로나 세로로 minLine(3)개 이상 일자, 또는
 *  - 모양과 상관없이 minCluster(4)개 이상 붙은 덩어리 (ㄱ자, 2×2 사각형, T자 등)
 * 서로 붙어 있는 같은 종류의 터지는 칸은 하나의 매치로 친다.
 */
export interface MatchRule {
  minLine: number;
  minCluster: number;
}

export const DEFAULT_MATCH_RULE: MatchRule = { minLine: 3, minCluster: 4 };

/** 한 번에 터지는 매치 하나 */
export interface MatchGroup {
  type: BlockType;
  /** 위→아래, 왼쪽→오른쪽 순으로 정렬됨 */
  cells: Pos[];
  /** 그룹 안에서 가장 긴 일자 줄의 길이 */
  longestLine: number;
}

const DIRS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const;

/** p에서 시작해 같은 종류로 이어진 칸들 (allowed가 있으면 그 안에서만) */
function flood(board: Board, start: Pos, allowed?: Set<number>): number[] {
  const type = board.get(start)?.type;
  const startKey = start.r * board.cols + start.c;
  if (!type) return [];
  const seen = new Set([startKey]);
  const stack = [startKey];
  while (stack.length) {
    const k = stack.pop()!;
    const r = Math.floor(k / board.cols);
    const c = k % board.cols;
    for (const [dr, dc] of DIRS) {
      const r2 = r + dr;
      const c2 = c + dc;
      const k2 = r2 * board.cols + c2;
      if (r2 < 0 || r2 >= board.rows || c2 < 0 || c2 >= board.cols || seen.has(k2)) continue;
      if (board.cells[r2][c2]?.type !== type || (allowed && !allowed.has(k2))) continue;
      seen.add(k2);
      stack.push(k2);
    }
  }
  return [...seen];
}

/** p를 지나는 가로·세로 같은 종류 줄 길이 */
function lineLengthsAt(board: Board, p: Pos): [number, number] {
  const type = board.get(p)?.type;
  const count = (dr: number, dc: number) => {
    let n = 0;
    for (let r = p.r + dr, c = p.c + dc; r >= 0 && r < board.rows && c >= 0 && c < board.cols && board.cells[r][c]?.type === type; r += dr, c += dc) n++;
    return n;
  };
  return [1 + count(0, -1) + count(0, 1), 1 + count(-1, 0) + count(1, 0)];
}

/** p 위치의 블록이 지금 터지는 조건을 만족하는가 */
export function hasMatchAt(board: Board, p: Pos, rule: MatchRule = DEFAULT_MATCH_RULE): boolean {
  if (!board.get(p)) return false;
  const [h, v] = lineLengthsAt(board, p);
  if (h >= rule.minLine || v >= rule.minLine) return true;
  return flood(board, p).length >= rule.minCluster;
}

/** 현재 보드에서 터질 매치 목록. 위→아래, 왼쪽→오른쪽 순서. */
export function findMatches(board: Board, rule: MatchRule = DEFAULT_MATCH_RULE): MatchGroup[] {
  const { rows, cols } = board;
  const hit = new Set<number>();
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (hasMatchAt(board, { r, c }, rule)) hit.add(r * cols + c);
    }
  }
  if (hit.size === 0) return [];

  const done = new Set<number>();
  const groups: MatchGroup[] = [];
  for (const k of [...hit].sort((a, b) => a - b)) {
    if (done.has(k)) continue;
    const start = { r: Math.floor(k / cols), c: k % cols };
    const keys = flood(board, start, hit).sort((a, b) => a - b);
    keys.forEach((x) => done.add(x));
    const cells = keys.map((x) => ({ r: Math.floor(x / cols), c: x % cols }));
    const longestLine = Math.max(...cells.map((p) => Math.max(...lineLengthsAt(board, p))));
    groups.push({ type: board.get(start)!.type, cells, longestLine });
  }
  return groups;
}
