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

  /** 화살 한 발. charged면 크고 빛나는 관통 화살 */
  async arrow(fromX: number, fromY: number, toX: number, toY: number, opts: { charged?: boolean; color?: number } = {}): Promise<void> {
    const s = this.scene;
    const angle = Math.atan2(toY - fromY, toX - fromX);
    const charged = !!opts.charged;
    const color = opts.color ?? 0xd8dcef;
    const a = s.add.image(fromX, fromY, 'arrow').setRotation(angle).setDepth(46).setScale(charged ? 1.8 : 1);
    let glow: Phaser.GameObjects.Image | null = null;
    let trail: Phaser.GameObjects.Particles.ParticleEmitter | null = null;
    if (charged) {
      a.setTintFill(0xffffff);
      glow = s.add.image(fromX, fromY, 'arrow').setRotation(angle).setDepth(45).setScale(3, 4).setTintFill(color).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0.6);
      trail = s.add
        .particles(0, 0, 'spark', {
          follow: a,
          lifespan: 260,
          scale: { start: 0.9, end: 0 },
          alpha: { start: 0.8, end: 0 },
          tint: color,
          blendMode: Phaser.BlendModes.ADD,
          frequency: 10,
        })
        .setDepth(44);
    }
    // 관통 화살은 적을 지나 화면 밖까지
    const endX = charged ? toX + Math.cos(angle) * 500 : toX;
    const endY = charged ? toY + Math.sin(angle) * 500 : toY;
    const dur = charged ? 260 : 200;
    await new Promise<void>((r) => {
      s.tweens.add({ targets: glow ? [a, glow] : a, x: endX, y: endY, duration: dur, ease: 'Linear', onComplete: () => r() });
      // 맞는 순간에 돌아가도록 (관통이면 중간에)
      if (charged) s.time.delayedCall(dur * 0.45, () => r());
    });
    if (!charged) a.destroy();
    else
      s.time.delayedCall(dur, () => {
        a.destroy();
        glow?.destroy();
        trail?.stop();
        s.time.delayedCall(300, () => trail?.destroy());
      });
  }

  /** 땅에서 솟는 검은 가시 (마법 2단계) */
  async spikes(x: number, groundY: number, color: number, size = 1): Promise<void> {
    const s = this.scene;
    const g = s.add.graphics({ x, y: groundY }).setDepth(43);
    const n = 7;
    for (let i = 0; i < n; i++) {
      const ox = (i - (n - 1) / 2) * 22 * size + Phaser.Math.Between(-6, 6);
      const h = (70 + Math.abs(Math.sin(i * 2.3)) * 90) * size * (i === 3 ? 1.4 : 1);
      const w = (12 + (i % 2) * 6) * size;
      const lean = Phaser.Math.Between(-10, 10) * size;
      g.fillStyle(0x0a0410, 1).fillTriangle(ox - w, 0, ox + lean, -h, ox + w, 0);
      g.lineStyle(2, color, 0.9).strokeTriangle(ox - w, 0, ox + lean, -h, ox + w, 0);
    }
    g.setScale(1, 0);
    this.burst(x, groundY - 10, 0x2a1a30, 18, 'shard', { speed: [120, 320], gravity: 900, life: 600 });
    await new Promise<void>((r) => s.tweens.add({ targets: g, scaleY: 1, duration: 110, ease: 'Back.out', onComplete: () => r() }));
    this.shake(0.008, 150);
    s.tweens.add({ targets: g, scaleY: 0, alpha: 0, delay: 350, duration: 260, ease: 'Quad.in', onComplete: () => g.destroy() });
  }

  /** 하늘에서 떨어지는 검붉은 운석 (마법 3단계 이상) */
  async meteor(x: number, groundY: number, color: number, size = 1): Promise<void> {
    const s = this.scene;
    const startX = x + 300;
    const startY = groundY - 760;
    const rock = s.add.container(startX, startY).setDepth(47);
    const halo = s.add.image(0, 0, 'orb').setTint(color).setBlendMode(Phaser.BlendModes.ADD).setScale(2.2 * size);
    const core = s.add.graphics();
    core.fillStyle(0x140606, 1).fillCircle(0, 0, 18 * size);
    core.lineStyle(3, 0xff5a2a, 0.9).strokeCircle(0, 0, 18 * size);
    rock.add([halo, core]);
    const smoke = s.add
      .particles(0, 0, 'smoke', {
        follow: rock,
        lifespan: 700,
        scale: { start: 0.8 * size, end: 2.2 * size },
        alpha: { start: 0.7, end: 0 },
        tint: 0x1a0a0a,
        frequency: 18,
      })
      .setDepth(46);
    const embers = s.add
      .particles(0, 0, 'spark', {
        follow: rock,
        lifespan: 400,
        speed: { min: 20, max: 80 },
        scale: { start: 0.7, end: 0 },
        tint: [0xff5a2a, color],
        blendMode: Phaser.BlendModes.ADD,
        frequency: 12,
      })
      .setDepth(46);
    await new Promise<void>((r) => s.tweens.add({ targets: rock, x, y: groundY - 30, duration: 420, ease: 'Quad.in', onComplete: () => r() }));
    rock.destroy();
    smoke.stop();
    embers.stop();
    s.time.delayedCall(800, () => (smoke.destroy(), embers.destroy()));
    // 충돌
    this.flash(0x6a1a10, 160);
    this.ring(x, groundY - 30, 0xff5a2a, 3.5 * size);
    this.burst(x, groundY - 30, 0x2a0a0a, 30, 'shard', { speed: [200, 600], gravity: 900, life: 900 });
    this.burst(x, groundY - 30, 0xff7a3a, 24, 'spark', { speed: [150, 500], gravity: 300, life: 600 });
    this.shake(0.02 * size, 380);
    const cloud = s.add
      .particles(x, groundY - 20, 'smoke', {
        x: { min: -80, max: 80 },
        speedY: { min: -60, max: -20 },
        lifespan: 1200,
        scale: { start: 1.5, end: 3 },
        alpha: { start: 0.6, end: 0 },
        tint: 0x120808,
        emitting: false,
      })
      .setDepth(45);
    cloud.explode(14);
    s.time.delayedCall(1400, () => cloud.destroy());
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
