import Phaser from 'phaser';
import { tween } from '../util';
import type { ActorView } from './ActorView';

const IDLE_ARM = -0.35;

/**
 * 부위별로 조립한 주인공 실루엣 (오른쪽을 봄).
 * TODO(3단계): setEquipment()로 장착한 무기·방패 텍스처를 바꿔 끼운다.
 */
export class HeroView implements ActorView {
  readonly container: Phaser.GameObjects.Container;
  readonly homeX: number;
  readonly topY: number;
  readonly centerY: number;
  private readonly body: Phaser.GameObjects.Container;
  private readonly rig: Phaser.GameObjects.Container;
  private readonly offhand: Phaser.GameObjects.Image;
  private readonly images: Phaser.GameObjects.Image[];

  constructor(
    private readonly scene: Phaser.Scene,
    x: number,
    groundY: number,
    scale = 1.25,
  ) {
    this.homeX = x;
    this.topY = groundY - 230 * scale;
    this.centerY = groundY - 110 * scale;

    const legs = scene.add.image(0, 0, 'hero_legs').setOrigin(0.5, 1);
    const torso = scene.add.image(0, -66, 'hero_torso').setOrigin(0.5, 1);
    const head = scene.add.image(4, -162, 'hero_head').setOrigin(0.5, 1);
    this.offhand = scene.add.image(30, -112, 'offhand_shield');
    const arm = scene.add.image(0, 0, 'hero_arm').setOrigin(0.5, 0.08);
    const weapon = scene.add.image(0, 60, 'weapon_sword').setOrigin(0.5, 0.78).setRotation(1.1);
    this.rig = scene.add.container(-6, -156, [arm, weapon]).setRotation(IDLE_ARM);
    this.body = scene.add.container(0, 0, [legs, torso, this.offhand, head, this.rig]);
    this.container = scene.add.container(x, groundY, [this.body]).setScale(scale);
    this.images = [legs, torso, head, this.offhand, arm, weapon];

    scene.tweens.add({ targets: this.body, scaleY: 1.015, duration: 1400, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
  }

  private resetPose() {
    this.scene.tweens.killTweensOf([this.container, this.rig, this.offhand]);
    this.container.x = this.homeX;
    this.rig.rotation = IDLE_ARM;
    this.offhand.setPosition(30, -112).setScale(1);
  }

  async attack(kind: 'physical' | 'magic', targetX: number, tier: number): Promise<void> {
    this.resetPose();
    if (kind === 'physical') {
      // 한손검 베기: 뒤로 젖혔다가 앞으로 뛰어들며 내려벤다
      await tween(this.scene, { targets: this.rig, rotation: 2.3, duration: 150, ease: 'Quad.out' });
      const reach = targetX - this.homeX - (tier >= 3 ? 130 : 160);
      void tween(this.scene, { targets: this.container, x: this.homeX + reach, duration: 150, ease: 'Quad.in' });
      await tween(this.scene, { targets: this.rig, rotation: -1.6, duration: 150, delay: 60, ease: 'Quad.in' });
      this.scene.tweens.add({ targets: this.container, x: this.homeX, duration: 280, delay: 140, ease: 'Quad.out' });
      this.scene.tweens.add({ targets: this.rig, rotation: IDLE_ARM, duration: 300, delay: 140 });
    } else {
      // 마법: 팔을 앞으로 들어 올려 발사
      await tween(this.scene, { targets: this.rig, rotation: -2.0, duration: 200, ease: 'Back.out' });
      this.scene.tweens.add({ targets: this.rig, rotation: IDLE_ARM, duration: 300, delay: 250 });
    }
  }

  /** 필살기 기 모으기: 검을 높이 치켜든다 */
  async charge(): Promise<void> {
    this.resetPose();
    for (const img of this.images) img.setTint(0xffd36a);
    await tween(this.scene, { targets: this.rig, rotation: 3.0, duration: 280, ease: 'Back.out' });
    await tween(this.scene, { targets: this.body, scale: 1.08, duration: 180, yoyo: true });
    for (const img of this.images) img.clearTint();
  }

  async guard(): Promise<void> {
    this.resetPose();
    await tween(this.scene, { targets: this.offhand, x: 46, scale: 1.15, duration: 140, ease: 'Back.out' });
    this.scene.tweens.add({ targets: this.offhand, x: 30, scale: 1, duration: 260, delay: 220 });
  }

  async drink(): Promise<void> {
    this.resetPose();
    await tween(this.scene, { targets: this.rig, rotation: -2.6, duration: 180 });
    this.scene.tweens.add({ targets: this.rig, rotation: IDLE_ARM, duration: 260, delay: 200 });
  }

  hurt(): void {
    for (const img of this.images) img.setTintFill(0xffffff);
    this.scene.time.delayedCall(80, () => this.images.forEach((img) => img.clearTint()));
    this.scene.tweens.add({ targets: this.body, x: -14, duration: 60, yoyo: true });
  }

  async die(): Promise<void> {
    this.scene.tweens.killTweensOf(this.body);
    await tween(this.scene, { targets: this.body, rotation: -1.4, alpha: 0.3, duration: 700, ease: 'Quad.in' });
  }
}
