import Phaser from 'phaser';
import { audio } from '../../audio/AudioManager';
import type { Layout } from '../layout';
import { COLORS, FONT, FONT_SERIF } from '../theme';

export class TitleScene extends Phaser.Scene {
  constructor() {
    super('Title');
  }

  create(): void {
    const L = this.registry.get('layout') as Layout;
    this.add.image(0, 0, 'bg_ch1').setOrigin(0, 0);
    this.add.rectangle(0, 0, L.W, L.H, 0x000000, 0.45).setOrigin(0, 0);

    const fog = this.add.image(L.W / 2, L.groundY - 30, 'fog').setScale(3, 1.5).setAlpha(0.6).setTint(0x8a7fa8);
    this.tweens.add({ targets: fog, x: L.W / 2 + 60, duration: 6000, yoyo: true, repeat: -1, ease: 'Sine.inOut' });

    const cy = L.H * 0.4;
    this.add
      .text(L.W / 2, cy, '그림자 서약', { fontFamily: FONT_SERIF, fontSize: '68px', color: '#d9cdea', stroke: '#000', strokeThickness: 8 })
      .setOrigin(0.5);
    this.add
      .text(L.W / 2, cy + 64, '다크 판타지 퍼즐 RPG (가제)', { fontFamily: FONT, fontSize: '22px', color: COLORS.textDim })
      .setOrigin(0.5);

    const start = this.add
      .text(L.W / 2, L.H * 0.72, '터치하여 시작', { fontFamily: FONT, fontSize: '30px', color: '#e6ddf2', stroke: '#000', strokeThickness: 5 })
      .setOrigin(0.5);
    this.tweens.add({ targets: start, alpha: 0.25, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.inOut' });

    // iPhone: 첫 터치 안에서 오디오를 깨워야 소리가 난다
    this.input.once('pointerdown', () => {
      audio.unlock();
      this.cameras.main.fadeOut(400, 0, 0, 0);
      this.cameras.main.once('camerafadeoutcomplete', () => this.scene.start('Battle'));
    });
  }
}
