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
  /** 퍼즐 보드 */
  boardX: number;
  boardY: number;
  cell: number;
  rows: number;
  cols: number;
}

export const GAME_WIDTH = 720;

export function computeGameHeight(): number {
  const aspect = window.innerHeight / window.innerWidth;
  // PC 가로 창에서는 아이폰 비율(19.5:9)로 보여줌
  const a = aspect < 1.2 ? 19.5 / 9 : Math.min(Math.max(aspect, 1.9), 2.3);
  return Math.round(GAME_WIDTH * a);
}

export function computeLayout(W: number, H: number, safeTop: number, safeBottom: number, rows: number, cols: number): Layout {
  const sidePad = 24;
  const cell = Math.floor((W - sidePad * 2) / cols);
  const boardX = Math.round((W - cell * cols) / 2);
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
    boardX,
    boardY,
    cell,
    rows,
    cols,
  };
}

/** iPhone 노치/홈 바 영역 (CSS env 값)을 게임 좌표로 */
export function readSafeArea(gameW: number, gameH: number): { top: number; bottom: number } {
  const probe = document.createElement('div');
  probe.style.cssText =
    'position:fixed;top:0;left:0;visibility:hidden;pointer-events:none;' +
    'padding-top:env(safe-area-inset-top);padding-bottom:env(safe-area-inset-bottom);';
  document.body.appendChild(probe);
  const cs = getComputedStyle(probe);
  const top = parseFloat(cs.paddingTop) || 0;
  const bottom = parseFloat(cs.paddingBottom) || 0;
  probe.remove();
  const displayW = Math.min(window.innerWidth, (window.innerHeight * gameW) / gameH);
  const k = gameW / displayW;
  return { top: Math.round(top * k), bottom: Math.round(bottom * k) };
}
