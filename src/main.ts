import Phaser from 'phaser';
import { state } from './game/state';
import { GAME_WIDTH, computeGameHeight } from './view/layout';
import { BattleScene } from './view/scenes/BattleScene';
import { BootScene } from './view/scenes/BootScene';
import { InventoryScene } from './view/scenes/InventoryScene';
import { CampScene } from './view/scenes/CampScene';
import { MapScene } from './view/scenes/MapScene';
import { TitleScene } from './view/scenes/TitleScene';

const parent = document.getElementById('game')!;

function start() {
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent,
    backgroundColor: '#07060a',
    width: GAME_WIDTH,
    height: computeGameHeight(parent),
    scale: {
      mode: Phaser.Scale.FIT,
      autoCenter: Phaser.Scale.CENTER_BOTH,
    },
    input: { activePointers: 2 },
    scene: [BootScene, TitleScene, MapScene, InventoryScene, CampScene, BattleScene],
  });

  // 개발 중 브라우저 콘솔에서 상태를 살펴보기 위함
  if (import.meta.env.DEV) Object.assign(window, { game, state });
}

// 화면 크기가 0인 상태(숨겨진 창 등)에서 만들면 WebGL 초기화가 실패하므로 크기가 생길 때까지 기다린다
const hasSize = () => parent.clientWidth > 0 && parent.clientHeight > 0;
if (hasSize()) start();
else {
  const onResize = () => {
    if (hasSize()) {
      window.removeEventListener('resize', onResize);
      start();
    }
  };
  window.addEventListener('resize', onResize);
}

// 배포판만: 오프라인에서도 열리도록 서비스 워커 등록 (홈 화면에 추가한 앱용)
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => void navigator.serviceWorker.register('./sw.js').catch(() => {}));
}
