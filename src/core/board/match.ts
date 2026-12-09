import type { BlockType, Pos } from '../types';
import type { Board } from './Board';

/** 한 번에 터지는 매치 하나. 가로·세로가 겹친 L/T/+자도 하나로 친다. */
export interface MatchGroup {
  type: BlockType;
  /** 위→아래, 왼쪽→오른쪽 순으로 정렬됨 */
  cells: Pos[];
  /** 그룹 안에서 가장 긴 한 줄의 길이 (추가 턴 판정용) */
  longestLine: number;
}

interface Run {
  type: BlockType;
  cells: Pos[];
}

function findRuns(board: Board): Run[] {
  const runs: Run[] = [];
  for (let r = 0; r < board.rows; r++) {
    let c = 0;
    while (c < board.cols) {
      const cell = board.cells[r][c];
      let e = c + 1;
      if (cell) {
        while (e < board.cols && board.cells[r][e]?.type === cell.type) e++;
        if (e - c >= 3) {
          runs.push({ type: cell.type, cells: Array.from({ length: e - c }, (_, i) => ({ r, c: c + i })) });
        }
      }
      c = e;
    }
  }
  for (let c = 0; c < board.cols; c++) {
    let r = 0;
    while (r < board.rows) {
      const cell = board.cells[r][c];
      let e = r + 1;
      if (cell) {
        while (e < board.rows && board.cells[e][c]?.type === cell.type) e++;
        if (e - r >= 3) {
          runs.push({ type: cell.type, cells: Array.from({ length: e - r }, (_, i) => ({ r: r + i, c })) });
        }
      }
      r = e;
    }
  }
  return runs;
}

/** 현재 보드에서 터질 매치 목록. 위→아래, 왼쪽→오른쪽 순서. */
export function findMatches(board: Board): MatchGroup[] {
  const runs = findRuns(board);
  if (runs.length === 0) return [];

  // 같은 칸을 공유하는 줄끼리 묶기 (union-find)
  const parent = runs.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const byCell = new Map<number, number>();
  runs.forEach((run, i) => {
    for (const p of run.cells) {
      const key = p.r * board.cols + p.c;
      const other = byCell.get(key);
      if (other === undefined) byCell.set(key, i);
      else parent[find(i)] = find(other);
    }
  });

  const groups = new Map<number, { type: BlockType; keys: Set<number>; longest: number }>();
  runs.forEach((run, i) => {
    const root = find(i);
    let g = groups.get(root);
    if (!g) groups.set(root, (g = { type: run.type, keys: new Set(), longest: 0 }));
    for (const p of run.cells) g.keys.add(p.r * board.cols + p.c);
    g.longest = Math.max(g.longest, run.cells.length);
  });

  const result: MatchGroup[] = [...groups.values()].map((g) => ({
    type: g.type,
    cells: [...g.keys].sort((a, b) => a - b).map((k) => ({ r: Math.floor(k / board.cols), c: k % board.cols })),
    longestLine: g.longest,
  }));
  result.sort((a, b) => a.cells[0].r - b.cells[0].r || a.cells[0].c - b.cells[0].c);
  return result;
}
