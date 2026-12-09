import type { BlockType, Pos } from '../types';
import type { Board } from './Board';

/**
 * 터지는 모양 (balance.json "match.shapes"에서 켜고 끔).
 * 정해진 모양만 터지고, 한 번에 터지는 블록은 최대 5개.
 *
 *   line3 ■■■      line4 ■■■■     line5 ■■■■■
 *   square ■■      L4 ■           T4 ■■■       L5 ■         T5 ■■■
 *          ■■         ■■■            ■            ■            ■
 *                     (ㄴ·ㄱ)         (ㅗ·ㅜ)          ■■■          ■
 *                                                (큰 ㄴ·ㄱ)      (큰 ㅗ·ㅜ)
 *   P5 ■■
 *      ■■   (ㅁ + 어디든 하나)
 *      ■
 * 회전·뒤집기 모두 포함.
 */
export interface MatchRule {
  shapes: string[];
}

type Shape = [number, number][];

const BASE_SHAPES: Record<string, Shape> = {
  line3: [[0, 0], [0, 1], [0, 2]],
  line4: [[0, 0], [0, 1], [0, 2], [0, 3]],
  line5: [[0, 0], [0, 1], [0, 2], [0, 3], [0, 4]],
  square: [[0, 0], [0, 1], [1, 0], [1, 1]],
  L4: [[0, 0], [1, 0], [1, 1], [1, 2]],
  T4: [[0, 0], [0, 1], [0, 2], [1, 1]],
  L5: [[0, 0], [1, 0], [2, 0], [2, 1], [2, 2]],
  T5: [[0, 0], [0, 1], [0, 2], [1, 1], [2, 1]],
  // ㅁ + 어느 쪽이든 하나 더 (회전·뒤집기로 8가지 위치 모두)
  P5: [[0, 0], [0, 1], [1, 0], [1, 1], [2, 0]],
};

export const ALL_SHAPES = Object.keys(BASE_SHAPES);
export const DEFAULT_MATCH_RULE: MatchRule = { shapes: ALL_SHAPES };

/** 회전 4가지 × 뒤집기 2가지 중 서로 다른 것들. 좌표는 (0,0) 기준으로 정규화 */
function orientations(shape: Shape): Shape[] {
  const out = new Map<string, Shape>();
  let cur = shape;
  for (let flip = 0; flip < 2; flip++) {
    for (let rot = 0; rot < 4; rot++) {
      const minR = Math.min(...cur.map(([r]) => r));
      const minC = Math.min(...cur.map(([, c]) => c));
      const norm = cur.map(([r, c]) => [r - minR, c - minC] as [number, number]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      out.set(JSON.stringify(norm), norm);
      cur = cur.map(([r, c]) => [c, -r]);
    }
    cur = cur.map(([r, c]) => [r, -c]);
  }
  return [...out.values()];
}

const ORIENTED = new Map(ALL_SHAPES.map((name) => [name, orientations(BASE_SHAPES[name])]));

interface Template {
  name: string;
  shape: Shape;
}

/** 큰 모양부터 고른다 (5 → 4 → 3) */
function templatesFor(rule: MatchRule): Template[] {
  return rule.shapes
    .flatMap((name) => (ORIENTED.get(name) ?? []).map((shape) => ({ name, shape })))
    .sort((a, b) => b.shape.length - a.shape.length);
}

/** 한 번에 터지는 매치 하나 */
export interface MatchGroup {
  type: BlockType;
  /** 위→아래, 왼쪽→오른쪽 순으로 정렬됨 */
  cells: Pos[];
  /** 그룹 안에서 가장 긴 일자 줄의 길이 */
  longestLine: number;
  /** 모양 이름 (line3, square, L5 …) */
  shape: string;
}

function fits(board: Board, shape: Shape, r0: number, c0: number): BlockType | null {
  const first = board.cells[r0 + shape[0][0]]?.[c0 + shape[0][1]];
  if (!first) return null;
  for (const [dr, dc] of shape) {
    const r = r0 + dr;
    const c = c0 + dc;
    if (r < 0 || r >= board.rows || c < 0 || c >= board.cols || board.cells[r][c]?.type !== first.type) return null;
  }
  return first.type;
}

/** p 위치의 블록이 지금 어떤 모양의 일부로 터지는가 */
export function hasMatchAt(board: Board, p: Pos, rule: MatchRule = DEFAULT_MATCH_RULE): boolean {
  if (!board.get(p)) return false;
  for (const { shape } of templatesFor(rule)) {
    for (const [dr, dc] of shape) {
      if (fits(board, shape, p.r - dr, p.c - dc)) return true;
    }
  }
  return false;
}

function longestLineIn(keys: Set<number>, cols: number): number {
  let best = 0;
  for (const k of keys) {
    for (const step of [1, cols]) {
      if (keys.has(k - step) && !(step === 1 && k % cols === 0)) continue; // 줄의 시작점에서만 센다
      let n = 1;
      while (keys.has(k + n * step) && !(step === 1 && (k + n * step) % cols === 0)) n++;
      best = Math.max(best, n);
    }
  }
  return best;
}

/**
 * 현재 보드에서 터질 매치 목록. 위→아래, 왼쪽→오른쪽 순서.
 * 큰 모양부터 겹치지 않게 골라낸다 → 한 매치는 최대 5개.
 */
export function findMatches(board: Board, rule: MatchRule = DEFAULT_MATCH_RULE): MatchGroup[] {
  const { rows, cols } = board;
  const used = new Set<number>();
  const groups: MatchGroup[] = [];

  for (const { name, shape } of templatesFor(rule)) {
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const type = fits(board, shape, r, c);
        if (!type) continue;
        const keys = shape.map(([dr, dc]) => (r + dr) * cols + (c + dc));
        if (keys.some((k) => used.has(k))) continue;
        keys.forEach((k) => used.add(k));
        const sorted = [...keys].sort((a, b) => a - b);
        groups.push({
          type,
          cells: sorted.map((k) => ({ r: Math.floor(k / cols), c: k % cols })),
          longestLine: longestLineIn(new Set(keys), cols),
          shape: name,
        });
      }
    }
  }
  groups.sort((a, b) => a.cells[0].r - b.cells[0].r || a.cells[0].c - b.cells[0].c);
  return groups;
}
