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
  // TODO(6단계): 저주/사슬 같은 특수 상태는 여기에 플래그로 추가
}

export type Cell = Block | null;

export type Team = 'player' | 'enemy';

export const samePos = (a: Pos, b: Pos) => a.r === b.r && a.c === b.c;
