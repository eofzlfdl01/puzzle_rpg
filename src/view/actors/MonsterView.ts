import Phaser from 'phaser';
import { MONSTER_EYES } from '../../assets/procedural/monsters2';
import { tween } from '../util';
import type { ActorView } from './ActorView';

/** 몬스터별 눈 위치 (몸 이미지의 발밑 가운데 기준) */
const EYES: Record<string, { x: number; y: number }> = {
  ghoul: { x: -50, y: -126 },
  skeleton: { x: -12, y: -164 },
  crow: { x: -43, y: -112 },
  digger: { x: -32, y: -150 },
  keeper: { x: -6, y: -244 },
};

export interface MonsterLook {
  scale?: number;
  /** 정예: 붉은 눈 + 붉은 기운 */
  elite?: boolean;
}

/** 실루엣 + 빛나는 눈 몬스터 (왼쪽을 봄) */
export class MonsterView implements ActorView {
  readonly container: Phaser.GameObjects.Container;
  readonly homeX: number;
  readonly topY: number;
  readonly centerY: number;
  private readonly body: Phaser.GameObjects.Image;
  private readonly eyes: Phaser.GameObjects.Image;
  private readonly rig: Phaser.GameObjects.Container;

  constructor(
    private readonly scene: Phaser.Scene,
    x: number,
    groundY: number,
    visual: string,
    look: MonsterLook = {},
  ) {
    const scale = look.scale ?? 1.25;
    this.homeX = x;
    this.body = scene.add.image(0, 0, `monster_${visual}`).setOrigin(0.5, 1);
    const eye = EYES[visual] ?? MONSTER_EYES[visual] ?? { x: -40, y: this.body.height * 0.6 * -1 };
    this.eyes = scene.add.image(eye.x, eye.y, `monster_${visual}_eyes`).setBlendMode(Phaser.BlendModes.ADD);
    const parts: Phaser.GameObjects.GameObject[] = [this.body, this.eyes];
    if (look.elite) {
      // 정예: 붉은 눈과 몸 뒤의 붉은 기운
      this.eyes.setTint(0xff3030).setScale(1.3);
      const aura = scene.add
        .image(0, -this.body.height * 0.45, 'spark')
        .setScale(this.body.width / 10)
        .setTint(0xb01818)
        .setAlpha(0.35)
        .setBlendMode(Phaser.BlendModes.ADD);
      parts.unshift(aura);
      scene.tweens.add({ targets: aura, alpha: 0.15, duration: 700, yoyo: true, repeat: -1 });
    }
    this.rig = scene.add.container(0, 0, parts);
    this.container = scene.add.container(x, groundY, [this.rig]).setScale(scale);
    this.topY = groundY - this.body.height * scale - 20;
    this.centerY = groundY - this.body.height * 0.5 * scale;

    scene.tweens.add({ targets: this.rig, scaleY: 1.03, duration: 1100, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
    scene.tweens.add({ targets: this.eyes, alpha: 0.55, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
  }

  /** 연전: 오른쪽에서 걸어 들어옴 */
  async enter(): Promise<void> {
    this.container.setPosition(this.homeX + 360, this.container.y).setAlpha(0);
    await tween(this.scene, { targets: this.container, x: this.homeX, alpha: 1, duration: 700, ease: 'Quad.out' });
  }

  /** 필살기 기 모으기 */
  async charge(): Promise<void> {
    this.body.setTint(0xff3a3a);
    await tween(this.scene, { targets: this.eyes, scale: 2.2, duration: 300, yoyo: true });
    this.body.clearTint();
  }

  private resetPose() {
    this.scene.tweens.killTweensOf(this.container);
    this.container.x = this.homeX;
  }

  async attack(kind: 'physical' | 'magic', targetX: number): Promise<void> {
    this.resetPose();
    if (kind === 'physical') {
      await tween(this.scene, { targets: this.container, x: this.homeX + 24, duration: 160, ease: 'Quad.out' });
      await tween(this.scene, { targets: this.container, x: targetX + 150, duration: 150, ease: 'Quad.in' });
      this.scene.tweens.add({ targets: this.container, x: this.homeX, duration: 300, delay: 120, ease: 'Quad.out' });
    } else {
      await tween(this.scene, { targets: this.eyes, scale: 1.8, duration: 200, yoyo: true });
    }
  }

  async guard(): Promise<void> {
    this.body.setTint(0x5b9ae0);
    await tween(this.scene, { targets: this.container, x: this.homeX + 10, duration: 120, yoyo: true });
    this.body.clearTint();
  }

  async drink(): Promise<void> {
    this.body.setTint(0x4fc26b);
    await tween(this.scene, { targets: this.rig, scaleX: 1.05, duration: 150, yoyo: true });
    this.body.clearTint();
  }

  hurt(): void {
    this.body.setTintFill(0xffffff);
    this.scene.time.delayedCall(80, () => this.body.clearTint());
    this.scene.tweens.add({ targets: this.rig, x: 16, duration: 60, yoyo: true });
  }

  async die(): Promise<void> {
    this.scene.tweens.killTweensOf([this.rig, this.eyes]);
    this.body.setTint(0x2a1f3a);
    void tween(this.scene, { targets: this.eyes, alpha: 0, duration: 400 });
    await tween(this.scene, { targets: this.container, alpha: 0, y: this.container.y + 16, duration: 800, ease: 'Quad.in' });
  }
}
