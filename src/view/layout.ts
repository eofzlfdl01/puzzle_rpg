/** 세로 화면 배치. 게임 좌표 기준 (가로 720 고정, 세로는 기기 비율에 맞춤) */
export interface Layout {
  W: number;
  H: number;
  safeTop: number;
  safeBottom: number;
  /** 전투 화면 영역 */
  battleTop: number;
  battleBottom: number;
  groundY: number;
  heroX: number;
  enemyX: number;
  /** 합체 줄 중심 y */
  chainY: number;
  /** 촛불 타이머 (보드 왼쪽 가장자리) */
  candleX: number;
  /** 퍼즐 보드 */
  boardX: number;
  boardY: number;
  cell: number;
  rows: number;
  cols: number;
}

export const GAME_WIDTH = 720;

/** 게임 영역(#game, 노치·홈 바를 뺀 부분)의 비율에 맞춘 세로 길이 */
export function computeGameHeight(parent: HTMLElement): number {
  const aspect = parent.clientHeight / parent.clientWidth;
  // PC 가로 창에서는 아이폰 비율(19.5:9)로 보여줌
  const a = aspect < 1.2 ? 19.5 / 9 : Math.min(Math.max(aspect, 1.9), 2.3);
  return Math.round(GAME_WIDTH * a);
}

export function computeLayout(W: number, H: number, safeTop: number, safeBottom: number, rows: number, cols: number): Layout {
  // 왼쪽은 촛불 자리만큼 넓게
  const leftPad = 48;
  const rightPad = 18;
  const cell = Math.floor((W - leftPad - rightPad) / cols);
  const boardX = leftPad + Math.round((W - leftPad - rightPad - cell * cols) / 2);
  const boardY = H - safeBottom - 28 - cell * rows;
  const chainH = 92;
  const chainY = boardY - 14 - chainH / 2;
  const battleTop = safeTop;
  const battleBottom = chainY - chainH / 2 - 4;
  return {
    W,
    H,
    safeTop,
    safeBottom,
    battleTop,
    battleBottom,
    groundY: battleBottom - 26,
    heroX: Math.round(W * 0.26),
    enemyX: Math.round(W * 0.74),
    chainY,
    candleX: 22,
    boardX,
    boardY,
    cell,
    rows,
    cols,
  };
}
