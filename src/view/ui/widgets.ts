import Phaser from 'phaser';
import { FONT } from '../theme';

export interface ButtonOpts {
  fill?: number;
  stroke?: number;
  color?: string;
  fontSize?: number;
  depth?: number;
}

/** 누르면 살짝 눌리는 버튼. 손을 뗄 때 실행 */
export function makeButton(
  scene: Phaser.Scene,
  x: number,
  y: number,
  w: number,
  h: number,
  label: string,
  onTap: () => void,
  opts: ButtonOpts = {},
): Phaser.GameObjects.Container {
  const bg = scene.add.rectangle(0, 0, w, h, opts.fill ?? 0x1d1626).setStrokeStyle(2, opts.stroke ?? 0x6a5a88);
  const text = scene.add
    .text(0, 0, label, { fontFamily: FONT, fontSize: `${opts.fontSize ?? 28}px`, color: opts.color ?? '#e6ddf2', align: 'center' })
    .setOrigin(0.5);
  const btn = scene.add.container(x, y, [bg, text]).setSize(w, h).setDepth(opts.depth ?? 0);
  btn.setInteractive({ useHandCursor: true });
  btn.on('pointerdown', () => btn.setScale(0.96));
  btn.on('pointerout', () => btn.setScale(1));
  btn.on('pointerup', () => {
    btn.setScale(1);
    onTap();
  });
  return btn;
}

/** 화면 전체를 덮어 뒤쪽 터치를 막는 어두운 막 */
export function makeShade(scene: Phaser.Scene, depth: number, alpha = 0.75): Phaser.GameObjects.Rectangle {
  const { width, height } = scene.scale;
  return scene.add.rectangle(0, 0, width, height, 0x000000, alpha).setOrigin(0, 0).setDepth(depth).setInteractive();
}
