import Phaser from 'phaser';
import { GAME_WIDTH, computeGameHeight } from './view/layout';
import { BattleScene } from './view/scenes/BattleScene';
import { BootScene } from './view/scenes/BootScene';
import { TitleScene } from './view/scenes/TitleScene';

function start() {
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: 'game',
    backgroundColor: '#07060a',
    width: GAME_WIDTH,
    height: computeGameHeight(),
    scale: {
      mode: Phaser.Scale.FIT,
      autoCenter: Phaser.Scale.CENTER_BOTH,
    },
    input: { activePointers: 2 },
    scene: [BootScene, TitleScene, BattleScene],
  });

  // 개발 중 브라우저 콘솔에서 상태를 살펴보기 위함
  if (import.meta.env.DEV) (window as unknown as { game: Phaser.Game }).game = game;
}

// 화면 크기가 0인 상태(숨겨진 창 등)에서 만들면 WebGL 초기화가 실패하므로 크기가 생길 때까지 기다린다
if (window.innerWidth > 0 && window.innerHeight > 0) start();
else {
  const onResize = () => {
    if (window.innerWidth > 0 && window.innerHeight > 0) {
      window.removeEventListener('resize', onResize);
      start();
    }
  };
  window.addEventListener('resize', onResize);
}
