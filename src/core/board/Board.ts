import type { Block, BlockType, Cell, Pos } from '../types';

const LETTER_TO_TYPE: Record<string, BlockType> = {
  S: 'sword',
  M: 'magic',
  D: 'shield',
  P: 'potion',
  K: 'skull',
};
const TYPE_TO_LETTER = Object.fromEntries(
  Object.entries(LETTER_TO_TYPE).map(([k, v]) => [v, k]),
) as Record<BlockType, string>;

/** 퍼즐 보드. cells[r][c], r=0이 맨 위. */
export class Board {
  cells: Cell[][];
  private nextId = 1;

  constructor(
    readonly rows: number,
    readonly cols: number,
  ) {
    this.cells = Array.from({ length: rows }, () => Array<Cell>(cols).fill(null));
  }

  /** 테스트용: S=검 M=마법 D=방패 P=물약 K=해골 .=빈칸 */
  static fromLetters(lines: string[]): Board {
    const b = new Board(lines.length, lines[0].length);
    lines.forEach((line, r) =>
      [...line].forEach((ch, c) => {
        b.cells[r][c] = ch === '.' ? null : b.newBlock(LETTER_TO_TYPE[ch]);
      }),
    );
    return b;
  }

  toLetters(): string[] {
    return this.cells.map((row) => row.map((cell) => (cell ? TYPE_TO_LETTER[cell.type] : '.')).join(''));
  }

  newBlock(type: BlockType): Block {
    return { id: this.nextId++, type };
  }

  inBounds(p: Pos): boolean {
    return p.r >= 0 && p.r < this.rows && p.c >= 0 && p.c < this.cols;
  }

  get(p: Pos): Cell {
    return this.cells[p.r][p.c];
  }

  set(p: Pos, cell: Cell): void {
    this.cells[p.r][p.c] = cell;
  }

  swap(a: Pos, b: Pos): void {
    const t = this.cells[a.r][a.c];
    this.cells[a.r][a.c] = this.cells[b.r][b.c];
    this.cells[b.r][b.c] = t;
  }

  clone(): Board {
    const b = new Board(this.rows, this.cols);
    b.nextId = this.nextId;
    b.cells = this.cells.map((row) => row.map((cell) => (cell ? { ...cell } : null)));
    return b;
  }
}
