import Phaser from 'phaser';
import type { Layout } from './layout';
import { FONT } from './theme';

/** 회복 물약 버튼 (내 턴에 한 번, 턴 소모 없음). 남은 개수 표시 */
export class PotionButton {
  private readonly root: Phaser.GameObjects.Container;
  private readonly countText: Phaser.GameObjects.Text;
  private onPress: (() => void) | null = null;

  constructor(scene: Phaser.Scene, L: Layout) {
    const disc = scene.add.circle(0, 0, 36, 0x0e1a12).setStrokeStyle(3, 0x4fc26b);
    const icon = scene.add.image(0, 0, 'block_potion').setDisplaySize(52, 52);
    this.countText = scene.add
      .text(26, 22, '', { fontFamily: FONT, fontSize: '20px', fontStyle: 'bold', color: '#ffffff', stroke: '#000', strokeThickness: 4 })
      .setOrigin(0.5);
    this.root = scene.add.container(64, L.battleBottom - 210, [disc, icon, this.countText]).setDepth(55).setSize(80, 80);
    this.root.setInteractive(new Phaser.Geom.Circle(40, 40, 42), Phaser.Geom.Circle.Contains);
    this.root.on('pointerup', () => {
      const cb = this.onPress;
      if (cb) {
        this.setEnabled(false);
        cb();
      }
    });
    this.setEnabled(false);
  }

  setCount(n: number): void {
    this.countText.setText(String(n));
    this.root.setVisible(n > 0);
  }

  setEnabled(on: boolean, onPress?: () => void): void {
    this.onPress = on ? (onPress ?? null) : null;
    this.root.setAlpha(on ? 1 : 0.35);
  }
}

/** 해골 게이지가 가득 찼을 때 나타나는 필살기 버튼 (턴을 소모하지 않음) */
export class UltimateButton {
  private readonly root: Phaser.GameObjects.Container;
  private readonly label: Phaser.GameObjects.Text;
  private onPress: (() => void) | null = null;
  private pulse: Phaser.Tweens.Tween | null = null;

  constructor(
    private readonly scene: Phaser.Scene,
    L: Layout,
  ) {
    const glow = scene.add.image(0, 0, 'ring').setTint(0xff4a3a).setScale(0.9).setBlendMode(Phaser.BlendModes.ADD);
    const disc = scene.add.circle(0, 0, 44, 0x1a0e14).setStrokeStyle(3, 0xe8dcc0);
    const skull = scene.add.image(0, -4, 'block_skull').setDisplaySize(62, 62);
    this.label = scene.add
      .text(0, 56, '', { fontFamily: FONT, fontSize: '18px', fontStyle: 'bold', color: '#ffd9c0', stroke: '#000', strokeThickness: 4 })
      .setOrigin(0.5);
    this.root = scene.add
      .container(64, L.battleBottom - 92, [glow, disc, skull, this.label])
      .setDepth(55)
      .setSize(100, 100)
      .setVisible(false);
    // 컨테이너의 입력 좌표는 왼쪽 위(0,0) 기준 → 크기 100의 중심은 (50,50)
    this.root.setInteractive(new Phaser.Geom.Circle(50, 50, 52), Phaser.Geom.Circle.Contains);
    this.root.on('pointerup', () => {
      const cb = this.onPress;
      if (cb) {
        this.hide();
        cb();
      }
    });
  }

  show(name: string, onPress: () => void): void {
    this.onPress = onPress;
    this.label.setText(name);
    this.root.setVisible(true).setScale(0.3);
    this.scene.tweens.add({ targets: this.root, scale: 1, duration: 250, ease: 'Back.out' });
    this.pulse?.stop();
    this.pulse = this.scene.tweens.add({ targets: this.root.list[0], scale: 1.15, alpha: 0.5, duration: 500, yoyo: true, repeat: -1 });
  }

  hide(): void {
    this.onPress = null;
    this.pulse?.stop();
    this.pulse = null;
    this.root.setVisible(false);
  }
}
