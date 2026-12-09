import Phaser from 'phaser';
import { FONT, hex } from './theme';
import { tween } from './util';

/** 타격감 연출 모음 */
export class Fx {
  constructor(private readonly scene: Phaser.Scene) {}

  floatText(x: number, y: number, text: string, color: number, size = 40, depth = 50): void {
    const t = this.scene.add
      .text(x, y, text, { fontFamily: FONT, fontSize: `${size}px`, fontStyle: 'bold', color: hex(color), stroke: '#000000', strokeThickness: 7 })
      .setOrigin(0.5)
      .setDepth(depth)
      .setScale(0.4);
    this.scene.tweens.add({ targets: t, scale: 1, duration: 180, ease: 'Back.out' });
    this.scene.tweens.add({ targets: t, y: y - 80, duration: 900, ease: 'Quad.out' });
    this.scene.tweens.add({ targets: t, alpha: 0, duration: 300, delay: 650, onComplete: () => t.destroy() });
  }

  burst(x: number, y: number, color: number, count = 16, texture = 'spark', opts: { speed?: [number, number]; gravity?: number; life?: number } = {}): void {
    const [min, max] = opts.speed ?? [80, 300];
    const em = this.scene.add
      .particles(x, y, texture, {
        speed: { min, max },
        angle: { min: 0, max: 360 },
        lifespan: opts.life ?? 550,
        scale: { start: texture === 'spark' ? 0.9 : 1.2, end: 0 },
        alpha: { start: 1, end: 0 },
        rotate: texture === 'shard' ? { min: 0, max: 360 } : 0,
        tint: color,
        gravityY: opts.gravity ?? 400,
        blendMode: texture === 'spark' ? Phaser.BlendModes.ADD : Phaser.BlendModes.NORMAL,
        emitting: false,
      })
      .setDepth(40);
    em.explode(count);
    this.scene.time.delayedCall((opts.life ?? 550) + 100, () => em.destroy());
  }

  shake(intensity = 0.006, ms = 120): void {
    this.scene.cameras.main.shake(ms, intensity);
  }

  /** 타격 순간 화면이 잠깐 멈칫 (모든 tween과 타이머를 거의 멈췄다가 되돌림) */
  hitstop(ms: number): void {
    const s = this.scene;
    s.tweens.timeScale = 0.03;
    s.time.timeScale = 0.03;
    window.setTimeout(() => {
      s.tweens.timeScale = 1;
      s.time.timeScale = 1;
    }, ms);
  }

  /** 카메라가 순간 확대됐다가 돌아옴 */
  punch(zoom = 1.08, ms = 260): void {
    const cam = this.scene.cameras.main;
    cam.zoom = zoom;
    this.scene.tweens.add({ targets: cam, zoom: 1, duration: ms, ease: 'Quad.out' });
  }

  /** 화면 가장자리가 붉게 물듦 */
  vignette(color: number, ms = 600, strength = 0.8): void {
    const { width, height } = this.scene.scale;
    const img = this.scene.add
      .image(width / 2, height / 2, 'vignette')
      .setDisplaySize(width * 1.1, height * 1.1)
      .setTint(color)
      .setAlpha(strength)
      .setDepth(80)
      .setScrollFactor(0);
    this.scene.tweens.add({ targets: img, alpha: 0, duration: ms, ease: 'Quad.in', onComplete: () => img.destroy() });
  }

  flash(color: number, ms = 120): void {
    const c = Phaser.Display.Color.IntegerToRGB(color);
    this.scene.cameras.main.flash(ms, c.r, c.g, c.b, false);
  }

  slash(x: number, y: number, color: number, scale = 1): void {
    const img = this.scene.add
      .image(x, y, 'slash')
      .setTint(color)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setRotation(Phaser.Math.FloatBetween(-0.9, -0.4))
      .setScale(0.5 * scale)
      .setDepth(45);
    this.scene.tweens.add({ targets: img, scale: 1.1 * scale, alpha: 0, duration: 260, ease: 'Quad.out', onComplete: () => img.destroy() });
  }

  ring(x: number, y: number, color: number, scale = 1.4): void {
    const img = this.scene.add.image(x, y, 'ring').setTint(color).setBlendMode(Phaser.BlendModes.ADD).setScale(0.3).setDepth(45);
    this.scene.tweens.add({ targets: img, scale, alpha: 0, duration: 420, ease: 'Quad.out', onComplete: () => img.destroy() });
  }

  async projectile(fromX: number, fromY: number, toX: number, toY: number, color: number, scale = 1): Promise<void> {
    const orb = this.scene.add.image(fromX, fromY, 'orb').setTint(color).setBlendMode(Phaser.BlendModes.ADD).setScale(scale).setDepth(45);
    const trail = this.scene.add
      .particles(0, 0, 'spark', {
        follow: orb,
        lifespan: 300,
        scale: { start: 0.7 * scale, end: 0 },
        alpha: { start: 0.8, end: 0 },
        tint: color,
        blendMode: Phaser.BlendModes.ADD,
        frequency: 16,
      })
      .setDepth(44);
    await tween(this.scene, { targets: orb, x: toX, y: toY, duration: 260, ease: 'Quad.in' });
    orb.destroy();
    trail.stop();
    this.scene.time.delayedCall(350, () => trail.destroy());
  }

  rising(x: number, y: number, color: number, count = 18): void {
    const em = this.scene.add
      .particles(x, y, 'spark', {
        x: { min: -50, max: 50 },
        y: { min: -20, max: 60 },
        speedY: { min: -160, max: -60 },
        lifespan: 800,
        scale: { start: 0.8, end: 0 },
        alpha: { start: 1, end: 0 },
        tint: color,
        blendMode: Phaser.BlendModes.ADD,
        emitting: false,
      })
      .setDepth(40);
    em.explode(count);
    this.scene.time.delayedCall(900, () => em.destroy());
  }
}
