import Phaser from 'phaser';
import type { Layout } from './layout';

/**
 * 보드 왼쪽 가장자리의 타들어가는 촛불 = 퍼즐 제한 시간.
 * 남은 시간만큼 초가 짧아지고, 마지막 몇 초는 불꽃이 붉어지며 흔들린다.
 * 시간은 run() 중에만 흐른다 (블록이 터지는 연출 중에는 멈춤).
 */
export class CandleView {
  private readonly wax: Phaser.GameObjects.Rectangle;
  private readonly flame: Phaser.GameObjects.Container;
  private readonly flameCore: Phaser.GameObjects.Ellipse;
  private readonly flameOuter: Phaser.GameObjects.Ellipse;
  private readonly glow: Phaser.GameObjects.Image;
  private readonly drips: Phaser.GameObjects.Graphics;
  private readonly top: number;
  private readonly height: number;
  private remainingMs = 0;
  private totalMs = 1;
  private running = false;
  private onExpire: (() => void) | null = null;
  private onTick: ((secondsLeft: number) => void) | null = null;
  private lastSecond = -1;

  constructor(
    private readonly scene: Phaser.Scene,
    L: Layout,
    private readonly warnSeconds: number,
  ) {
    const x = L.candleX;
    this.top = L.boardY + 24;
    this.height = L.cell * L.rows - 24;
    const bottom = this.top + this.height;

    // 촛대
    scene.add.rectangle(x, bottom + 4, 30, 10, 0x2a2233).setStrokeStyle(1, 0x4a3a66);
    this.wax = scene.add.rectangle(x, bottom, 14, this.height, 0xcfc6b0).setOrigin(0.5, 1);
    this.drips = scene.add.graphics();
    this.glow = scene.add.image(x, this.top, 'spark').setScale(5).setTint(0xffb347).setAlpha(0.35).setBlendMode(Phaser.BlendModes.ADD);
    this.flameOuter = scene.add.ellipse(0, -10, 14, 26, 0xff9a2a, 0.9);
    this.flameCore = scene.add.ellipse(0, -6, 6, 12, 0xfff2c0, 1);
    this.flame = scene.add.container(x, this.top, [this.flameOuter, this.flameCore]).setBlendMode(Phaser.BlendModes.ADD);
    scene.tweens.add({ targets: this.flame, scaleX: 0.85, scaleY: 1.12, duration: 180, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
    this.setFraction(1);
    this.setUnlimited(false);

    scene.events.on('update', this.update, this);
    scene.events.once('shutdown', () => scene.events.off('update', this.update, this));
  }

  /** 시간 제한 없음 (튜토리얼): 초가 줄지 않고 불꽃이 잔잔함 */
  setUnlimited(on: boolean): void {
    this.wax.setAlpha(on ? 0.5 : 1);
  }

  /** 새 턴: 초를 다시 채운다 */
  reset(totalMs: number): void {
    this.totalMs = Math.max(totalMs, 1);
    this.remainingMs = totalMs;
    this.lastSecond = -1;
    this.setFraction(1);
    this.setDanger(false);
  }

  /** 시간이 흐르기 시작 (입력을 기다리는 동안만) */
  run(onExpire: () => void, onTick: (secondsLeft: number) => void): void {
    this.running = true;
    this.onExpire = onExpire;
    this.onTick = onTick;
  }

  pause(): void {
    this.running = false;
    this.onExpire = null;
    this.onTick = null;
  }

  get remaining(): number {
    return this.remainingMs;
  }

  private update(_time: number, delta: number): void {
    if (!this.running) return;
    this.remainingMs = Math.max(0, this.remainingMs - delta);
    this.setFraction(this.remainingMs / this.totalMs);
    const sec = Math.ceil(this.remainingMs / 1000);
    if (sec !== this.lastSecond) {
      this.lastSecond = sec;
      if (sec <= this.warnSeconds && sec > 0) {
        this.setDanger(true);
        this.onTick?.(sec);
      }
    }
    if (this.remainingMs <= 0) {
      const cb = this.onExpire;
      this.pause();
      this.flame.setVisible(false);
      this.glow.setVisible(false);
      cb?.();
    }
  }

  private setFraction(f: number): void {
    const h = Math.max(4, this.height * f);
    // setSize를 써야 기준점(아래쪽)이 유지된 채 위에서부터 녹아내린다
    this.wax.setSize(14, h);
    const y = this.top + this.height - h;
    this.flame.setPosition(this.wax.x, y).setVisible(true);
    this.glow.setPosition(this.wax.x, y - 8).setVisible(true);
    this.drips.clear();
    this.drips.fillStyle(0xe6dec8, 1);
    this.drips.fillRoundedRect(this.wax.x - 9, y - 2, 18, 8, 4);
    this.drips.fillRect(this.wax.x + 4, y + 2, 3, 14);
    this.drips.fillRect(this.wax.x - 6, y + 2, 2, 9);
  }

  private setDanger(on: boolean): void {
    this.flameOuter.fillColor = on ? 0xff3a2a : 0xff9a2a;
    this.glow.setTint(on ? 0xff4a3a : 0xffb347);
    if (on) this.scene.tweens.add({ targets: this.glow, scale: 7, duration: 120, yoyo: true });
  }
}
