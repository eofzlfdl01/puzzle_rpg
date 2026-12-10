import Phaser from 'phaser';
import { OFFHAND_SIZE, WEAPON_SIZE } from '../../assets/procedural/equipment';
import { auraOf } from '../../core/items/enhance';
import type { HeroLook } from '../../core/items/equip';
import { tween } from '../util';
import type { ActorView } from './ActorView';

const IDLE_ARM = -0.35;
const OFFHAND_POS = { x: 30, y: -112 };

export const BARE_LOOK: HeroLook = {
  weapon: null,
  weaponClass: null,
  offhand: null,
  offhandClass: null,
  helmet: null,
  armor: null,
  weaponEnhance: 0,
};

/**
 * 부위별로 조립한 주인공 실루엣 (오른쪽을 봄).
 * 장착한 무기·왼손·투구·갑옷이 외형에 그대로 보이고, 무기 종류에 따라 공격 모션이 다르다.
 */
export class HeroView implements ActorView {
  readonly container: Phaser.GameObjects.Container;
  readonly homeX: number;
  private readonly groundY: number;
  readonly topY: number;
  readonly centerY: number;
  private readonly body: Phaser.GameObjects.Container;
  private readonly rig: Phaser.GameObjects.Container;
  private readonly head: Phaser.GameObjects.Image;
  private readonly torso: Phaser.GameObjects.Image;
  private readonly weapon: Phaser.GameObjects.Image;
  private readonly offhand: Phaser.GameObjects.Image;
  private readonly aura: Phaser.GameObjects.Image[];
  private auraTween: Phaser.Tweens.Tween | null = null;
  private auraColor: number | null = null;

  /** 피격·필살기 번쩍임 뒤 원래 색으로 */
  private restoreTints() {
    this.images.forEach((img) => img.clearTint());
    if (this.auraColor !== null) this.weapon.setTint(this.auraColor);
  }
  private readonly images: Phaser.GameObjects.Image[];
  private look: HeroLook = BARE_LOOK;

  constructor(
    private readonly scene: Phaser.Scene,
    x: number,
    groundY: number,
    look: HeroLook = BARE_LOOK,
    private readonly scale = 1.25,
  ) {
    this.homeX = x;
    this.groundY = groundY;
    this.topY = groundY - 230 * scale;
    this.centerY = groundY - 110 * scale;

    const legs = scene.add.image(0, 0, 'hero_legs').setOrigin(0.5, 1);
    this.torso = scene.add.image(0, -66, 'hero_torso').setOrigin(0.5, 1);
    this.head = scene.add.image(4, -162, 'hero_head').setOrigin(0.5, 1);
    this.offhand = scene.add.image(OFFHAND_POS.x, OFFHAND_POS.y, 'offhand_shield');
    const arm = scene.add.image(0, 0, 'hero_arm').setOrigin(0.5, 0.08);
    this.weapon = scene.add.image(0, 60, 'weapon_sword').setOrigin(0.5, 0.78).setRotation(1.1);
    // 강화 아우라: 무기 모양 그대로 빛나는 겹 (+6 흰색, +8 붉은색, +10 금색)
    this.aura = [1.35, 1.15].map((s) => scene.add.image(0, 60, 'weapon_sword').setBlendMode(Phaser.BlendModes.ADD).setVisible(false).setData('s', s));
    this.rig = scene.add.container(-6, -156, [arm, ...this.aura, this.weapon]).setRotation(IDLE_ARM);
    this.body = scene.add.container(0, 0, [legs, this.torso, this.offhand, this.head, this.rig]);
    this.container = scene.add.container(x, groundY, [this.body]).setScale(scale);
    this.images = [legs, this.torso, this.head, this.offhand, arm, this.weapon];
    this.setLook(look);

    scene.tweens.add({ targets: this.body, scaleY: 1.015, duration: 1400, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
  }

  /** 장비 외형 바꾸기 */
  setLook(look: HeroLook): void {
    this.look = look;
    this.head.setTexture(look.helmet ? `helm_${look.helmet}` : 'hero_head');
    this.torso.setTexture(look.armor ? `armor_${look.armor}` : 'hero_torso');
    if (look.weapon) {
      const size = WEAPON_SIZE[look.weapon];
      this.weapon.setTexture(`weapon_${look.weapon}`).setOrigin(0.5, size?.[2] ?? 0.8).setVisible(true);
      // 양손무기는 낮게 앞으로 겨누고, 활은 세워서 든다
      this.weapon.setRotation(this.isBow ? 1.2 : this.isHeavy ? 1.35 : 1.1);
    } else {
      this.weapon.setVisible(false);
    }
    this.updateAura(look);
    if (look.offhand && OFFHAND_SIZE[look.offhand]) {
      this.offhand.setTexture(`offhand_${look.offhand}`).setVisible(true);
    } else {
      this.offhand.setVisible(false);
    }
  }

  private updateAura(look: HeroLook) {
    this.auraTween?.stop();
    this.weapon.clearTint();
    this.auraColor = null;
    const kind = look.weapon ? auraOf(look.weaponEnhance) : null;
    if (!kind) {
      this.aura.forEach((a) => a.setVisible(false));
      return;
    }
    const color = { white: 0xe8eaff, red: 0xff3a2a, gold: 0xffc640 }[kind];
    const w = this.weapon;
    // 무기 그림을 색으로 채운 겹을 뒤에 두 장 (조금 크게, 더 크게) → 무기 모양 그대로 빛나 보임
    this.aura.forEach((a, i) => {
      const s = a.getData('s') as number;
      a.setTexture(w.texture.key)
        .setVisible(true)
        .setTintFill(color)
        .setOrigin(w.originX, w.originY)
        .setPosition(w.x, w.y)
        .setRotation(w.rotation)
        .setScale(s, 1 + (s - 1) * 0.35)
        .setAlpha(i === 0 ? 0.3 : 0.6);
    });
    // 칼날 자체도 그 색으로 살짝 물든다
    this.auraColor = color;
    w.setTint(color);
    this.auraTween = this.scene.tweens.add({
      targets: this.aura,
      alpha: { from: 0.65, to: 0.2 },
      duration: kind === 'gold' ? 450 : 800,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.inOut',
    });
  }

  private get isHeavy(): boolean {
    // 철퇴는 한손이지만 내려찍는 모션
    return this.look.weaponClass === 'greatsword' || this.look.weaponClass === 'axe' || this.look.weaponClass === 'mace';
  }

  private get isBow(): boolean {
    return this.look.weaponClass === 'bow';
  }

  /** 화살이 나가는 위치 (활을 앞으로 겨눈 손) */
  get bowPoint(): { x: number; y: number } {
    const c = this.container;
    return { x: c.x + 70 * this.scale, y: c.y - 150 * this.scale };
  }

  get hasGrimoire(): boolean {
    return this.look.offhandClass === 'grimoire';
  }

  /** 마법이 나가는 위치 (마도서가 있으면 책, 없으면 손) */
  get castPoint(): { x: number; y: number } {
    const c = this.container;
    if (this.hasGrimoire) return { x: c.x + OFFHAND_POS.x * this.scale, y: c.y + OFFHAND_POS.y * this.scale };
    return { x: c.x + 60 * this.scale, y: c.y - 190 * this.scale };
  }

  private resetPose() {
    this.scene.tweens.killTweensOf([this.container, this.rig, this.offhand]);
    this.container.setPosition(this.homeX, this.groundY);
    this.rig.rotation = IDLE_ARM;
    this.body.setScale(1);
    this.offhand.setPosition(OFFHAND_POS.x, OFFHAND_POS.y).setScale(1).clearTint();
  }

  /** 지금 무기로 하는 물리 공격 종류 (연출 분기용) */
  get physicalStyle(): 'slash' | 'slam' | 'bow' {
    return this.isBow ? 'bow' : this.isHeavy ? 'slam' : 'slash';
  }

  /**
   * 공격 동작. 무기 종류 × 단계(1, 2, 3 이상)마다 모션이 다르다.
   * onStrike(n): n번째 타격 순간 (연출용). 함수는 마지막 타격 순간에 끝나고, 제자리로 돌아오는 동작은 뒤에서 계속된다.
   *   한손검: 1 베기 / 2 두 번 베기 / 3+ 꿰뚫고 지나가기
   *   양손무기: 1 내려찍기 / 2 회전 베기 / 3+ 높이 뛰어 내려꽂기
   *   활: 1 한 발 / 2 세 발 / 3+ 힘을 모은 관통 사격 (화살은 장면이 쏜다)
   */
  async attack(kind: 'physical' | 'magic', targetX: number, tier: number, onStrike?: (n: number) => void): Promise<void> {
    this.resetPose();
    if (kind === 'physical') {
      if (this.isBow) return this.bowDraw(tier);
      if (this.isHeavy) {
        if (tier >= 3) return this.leapCrash(targetX, onStrike);
        if (tier === 2) return this.spin(targetX, onStrike);
        await this.slam(targetX);
        onStrike?.(0);
        return;
      }
      if (tier >= 3) return this.dashThrough(targetX, onStrike);
      if (tier === 2) return this.doubleSlash(targetX, onStrike);
      await this.slash(targetX, tier);
      onStrike?.(0);
      return;
    }
    if (this.hasGrimoire) return this.bookCast();
    // 맨손 마법: 팔을 앞으로 들어 올려 발사
    await tween(this.scene, { targets: this.rig, rotation: -2.0, duration: 200, ease: 'Back.out' });
    this.scene.tweens.add({ targets: this.rig, rotation: IDLE_ARM, duration: 300, delay: 250 });
  }

  private returnHome(delay = 140) {
    this.scene.tweens.add({ targets: this.container, x: this.homeX, y: this.groundY, duration: 320, delay, ease: 'Quad.out' });
    this.scene.tweens.add({ targets: this.rig, rotation: IDLE_ARM, duration: 300, delay });
  }

  /** 한손검 2단계: 내려베고 곧바로 올려벤다 */
  private async doubleSlash(targetX: number, onStrike?: (n: number) => void) {
    await tween(this.scene, { targets: this.rig, rotation: 2.4, duration: 120, ease: 'Quad.out' });
    void tween(this.scene, { targets: this.container, x: targetX - 150, duration: 130, ease: 'Quad.in' });
    await tween(this.scene, { targets: this.rig, rotation: -1.7, duration: 120, delay: 40, ease: 'Quad.in' });
    onStrike?.(0);
    await tween(this.scene, { targets: this.rig, rotation: 2.2, duration: 130, ease: 'Quad.inOut' });
    onStrike?.(1);
    this.returnHome(160);
  }

  /** 한손검 3단계: 몸을 낮췄다가 적을 꿰뚫고 뒤까지 지나간다 */
  private async dashThrough(targetX: number, onStrike?: (n: number) => void) {
    await Promise.all([
      tween(this.scene, { targets: this.body, scaleY: 0.86, duration: 140, ease: 'Quad.out' }),
      tween(this.scene, { targets: this.rig, rotation: 2.7, duration: 140 }),
    ]);
    this.body.setScale(1);
    this.scene.time.delayedCall(70, () => onStrike?.(0));
    await Promise.all([
      tween(this.scene, { targets: this.container, x: targetX + 110, duration: 140, ease: 'Quad.in' }),
      tween(this.scene, { targets: this.rig, rotation: -1.9, duration: 120, ease: 'Quad.in' }),
    ]);
    await new Promise<void>((r) => this.scene.time.delayedCall(220, () => r()));
    this.scene.tweens.add({ targets: this.container, x: this.homeX, duration: 380, ease: 'Quad.inOut' });
    this.scene.tweens.add({ targets: this.rig, rotation: IDLE_ARM, duration: 300, delay: 200 });
  }

  /** 양손무기 2단계: 무기를 크게 두 바퀴 휘두른다 */
  private async spin(targetX: number, onStrike?: (n: number) => void) {
    await tween(this.scene, { targets: this.container, x: targetX - 170, duration: 160, ease: 'Quad.out' });
    this.scene.time.delayedCall(130, () => onStrike?.(0));
    this.scene.time.delayedCall(300, () => onStrike?.(1));
    await tween(this.scene, { targets: this.rig, rotation: IDLE_ARM - Math.PI * 4, duration: 420, ease: 'Sine.inOut' });
    this.rig.rotation = IDLE_ARM;
    this.returnHome(120);
  }

  /** 양손무기 3단계: 높이 뛰어올라 적 위로 내려꽂는다 */
  private async leapCrash(targetX: number, onStrike?: (n: number) => void) {
    await tween(this.scene, { targets: this.rig, rotation: 3.4, duration: 200, ease: 'Quad.out' });
    await tween(this.scene, { targets: this.container, x: targetX - 140, y: this.groundY - 190, duration: 260, ease: 'Quad.out' });
    await new Promise<void>((r) => this.scene.time.delayedCall(90, () => r()));
    await Promise.all([
      tween(this.scene, { targets: this.container, y: this.groundY, duration: 120, ease: 'Quad.in' }),
      tween(this.scene, { targets: this.rig, rotation: -1.0, duration: 120, ease: 'Quad.in' }),
    ]);
    onStrike?.(0);
    this.returnHome(260);
  }

  /** 활: 앞으로 겨누고 시위를 당긴다 (3단계 이상은 오래 힘을 모음). 놓는 순간 끝남 */
  private async bowDraw(tier: number) {
    await tween(this.scene, { targets: this.rig, rotation: -1.2, duration: 150, ease: 'Quad.out' });
    await tween(this.scene, { targets: this.body, x: -10, duration: tier >= 3 ? 420 : 140, ease: 'Sine.out' });
    this.scene.tweens.add({ targets: this.body, x: 0, duration: 200, ease: 'Back.out' });
    this.scene.tweens.add({ targets: this.rig, rotation: IDLE_ARM, duration: 300, delay: tier >= 2 ? 420 : 220 });
  }

  /** 한손검 베기: 뒤로 젖혔다가 앞으로 뛰어들며 내려벤다 */
  private async slash(targetX: number, tier: number) {
    await tween(this.scene, { targets: this.rig, rotation: 2.3, duration: 150, ease: 'Quad.out' });
    const reach = targetX - this.homeX - (tier >= 3 ? 130 : 160);
    void tween(this.scene, { targets: this.container, x: this.homeX + reach, duration: 150, ease: 'Quad.in' });
    await tween(this.scene, { targets: this.rig, rotation: -1.6, duration: 150, delay: 60, ease: 'Quad.in' });
    this.scene.tweens.add({ targets: this.container, x: this.homeX, duration: 280, delay: 140, ease: 'Quad.out' });
    this.scene.tweens.add({ targets: this.rig, rotation: IDLE_ARM, duration: 300, delay: 140 });
  }

  /** 양손무기 내려찍기: 머리 위로 크게 들어 올리고 뛰어올라 내리찍는다 */
  private async slam(targetX: number) {
    const y0 = this.container.y;
    await tween(this.scene, { targets: this.rig, rotation: 3.4, duration: 260, ease: 'Quad.out' });
    const reach = targetX - this.homeX - 170;
    void tween(this.scene, { targets: this.container, x: this.homeX + reach, duration: 220, ease: 'Sine.inOut' });
    await tween(this.scene, { targets: this.container, y: y0 - 50, duration: 120, ease: 'Quad.out' });
    await Promise.all([
      tween(this.scene, { targets: this.container, y: y0, duration: 110, ease: 'Quad.in' }),
      tween(this.scene, { targets: this.rig, rotation: -0.9, duration: 110, ease: 'Quad.in' }),
    ]);
    this.scene.tweens.add({ targets: this.container, x: this.homeX, duration: 320, delay: 220, ease: 'Quad.out' });
    this.scene.tweens.add({ targets: this.rig, rotation: IDLE_ARM, duration: 320, delay: 220 });
  }

  /** 마도서 발사: 책을 앞으로 내밀고 빛을 모은다 */
  private async bookCast() {
    this.offhand.setTint(0xd8b0ff);
    await tween(this.scene, { targets: this.offhand, x: OFFHAND_POS.x + 26, y: OFFHAND_POS.y - 18, scale: 1.2, duration: 180, ease: 'Back.out' });
    this.scene.tweens.add({
      targets: this.offhand,
      x: OFFHAND_POS.x,
      y: OFFHAND_POS.y,
      scale: 1,
      duration: 300,
      delay: 300,
      onComplete: () => this.offhand.clearTint(),
    });
  }

  /** 필살기 기 모으기: 무기를 높이 치켜든다 */
  async charge(): Promise<void> {
    this.resetPose();
    for (const img of this.images) img.setTint(0x8a1a22);
    await tween(this.scene, { targets: this.rig, rotation: 3.0, duration: 280, ease: 'Back.out' });
    await tween(this.scene, { targets: this.body, scale: 1.08, duration: 180, yoyo: true });
    this.restoreTints();
  }

  async guard(): Promise<void> {
    this.resetPose();
    if (!this.offhand.visible || this.hasGrimoire) {
      // 방패가 없으면 무기를 세워 막는다
      await tween(this.scene, { targets: this.rig, rotation: -2.4, duration: 140, ease: 'Back.out' });
      this.scene.tweens.add({ targets: this.rig, rotation: IDLE_ARM, duration: 260, delay: 220 });
      return;
    }
    await tween(this.scene, { targets: this.offhand, x: 46, scale: 1.15, duration: 140, ease: 'Back.out' });
    this.scene.tweens.add({ targets: this.offhand, x: OFFHAND_POS.x, scale: 1, duration: 260, delay: 220 });
  }

  async drink(): Promise<void> {
    this.resetPose();
    await tween(this.scene, { targets: this.rig, rotation: -2.6, duration: 180 });
    this.scene.tweens.add({ targets: this.rig, rotation: IDLE_ARM, duration: 260, delay: 200 });
  }

  hurt(): void {
    for (const img of this.images) img.setTintFill(0xffffff);
    this.scene.time.delayedCall(80, () => this.restoreTints());
    this.scene.tweens.add({ targets: this.body, x: -14, duration: 60, yoyo: true });
  }

  async die(): Promise<void> {
    this.scene.tweens.killTweensOf(this.body);
    await tween(this.scene, { targets: this.body, rotation: -1.4, alpha: 0.3, duration: 700, ease: 'Quad.in' });
  }
}
