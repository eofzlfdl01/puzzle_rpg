export const BLOCK_TYPES = ['sword', 'magic', 'shield', 'potion', 'skull'] as const;
export type BlockType = (typeof BLOCK_TYPES)[number];

export interface Pos {
  r: number;
  c: number;
}

export interface Block {
  /** 화면에서 같은 블록을 추적하기 위한 고유 번호 */
  id: number;
  type: BlockType;
  /** 특수 블록: curse(터뜨리기 전까지 내 턴마다 피해) / chain(잠겨서 못 움직임, 매치로는 터짐) */
  mod?: 'curse' | 'chain';
  /** 저주·사슬을 건 쪽 (저주 피해는 그 상대만 받음) */
  modBy?: 'player' | 'enemy';
}

export type Cell = Block | null;

export type Team = 'player' | 'enemy';

export const samePos = (a: Pos, b: Pos) => a.r === b.r && a.c === b.c;
