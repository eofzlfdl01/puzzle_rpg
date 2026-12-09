import Phaser from 'phaser';
import type { ActorView } from './actors/ActorView';
import type { Fx } from './Fx';
import type { Layout } from './layout';
import { FONT_SERIF } from './theme';
import { tween, wait } from './util';

/**
 * 필살기 컷인 (어둡고 무겁게):
 *  1) 세상이 잿빛으로 바래고 거의 검게 가라앉음. 위아래로 검은 띠
 *  2) 시전자 주위로 검은 연기와 핏빛 안개가 피어오르고, 눈이 번뜩임
 *  3) 필살기 이름이 깜빡이며 새겨지고, 붉은 균열이 화면을 가로지름
 *  4) 균열이 터지며 원래 화면으로
 */
export async function playUltimateCutIn(
  scene: Phaser.Scene,
  L: Layout,
  fx: Fx,
  opts: { name: string; color: number; mine: boolean; actor: ActorView },
): Promise<void> {
  const { W, H } = L;
  const { mine, actor } = opts;
  const crimson = mine ? 0xa01822 : 0xc01010;
  const depth = 74;
  const objs: Phaser.GameObjects.GameObject[] = [];
  const track = <T extends Phaser.GameObjects.GameObject>(o: T) => (objs.push(o), o);
  const cy = L.battleTop + (L.groundY - L.battleTop) * 0.42;

  // 1) 잿빛으로 바램 (WebGL에서만, 안 되면 건너뜀)
  const cam = scene.cameras.main;
  let grey: Phaser.Display.ColorMatrix | null = null;
  try {
    grey = cam.postFX?.addColorMatrix() ?? null;
  } catch {
    grey = null;
  }
  const fade = { v: 0 };
  scene.tweens.add({
    targets: fade,
    v: 0.85,
    duration: 300,
    onUpdate: () => grey?.saturate(-fade.v),
  });
  const shade = track(scene.add.rectangle(0, 0, W, H, 0x000000, 0.82).setOrigin(0, 0).setDepth(depth).setAlpha(0));
  const barH = 90;
  const top = track(scene.add.rectangle(0, L.battleTop - barH, W, barH, 0x000000).setOrigin(0, 0).setDepth(depth + 3));
  const bottom = track(scene.add.rectangle(0, L.groundY + 60, W, barH, 0x000000).setOrigin(0, 0).setDepth(depth + 3));
  const prevDepth = actor.container.depth;
  actor.container.setDepth(depth + 1);
  scene.tweens.add({ targets: shade, alpha: 1, duration: 260 });
  scene.tweens.add({ targets: top, y: L.battleTop, duration: 300, ease: 'Quad.out' });
  scene.tweens.add({ targets: bottom, y: L.groundY - 10, duration: 300, ease: 'Quad.out' });
  scene.tweens.add({ targets: cam, zoom: 1.06, duration: 900, ease: 'Sine.out' });

  // 2) 검은 연기 + 핏빛 안개
  const smoke = track(
    scene.add
      .particles(actor.homeX, L.groundY - 10, 'smoke', {
        x: { min: -90, max: 90 },
        speedY: { min: -140, max: -50 },
        speedX: { min: -20, max: 20 },
        lifespan: 1100,
        scale: { start: 0.8, end: 2.6 },
        alpha: { start: 0.85, end: 0 },
        tint: 0x050304,
        frequency: 30,
      })
      .setDepth(depth + 1),
  );
  const mist = track(
    scene.add
      .particles(actor.homeX, actor.centerY, 'smoke', {
        x: { min: -60, max: 60 },
        y: { min: -80, max: 40 },
        speedY: { min: -40, max: -10 },
        lifespan: 1000,
        scale: { start: 1.2, end: 2.4 },
        alpha: { start: 0.35, end: 0 },
        tint: crimson,
        frequency: 60,
      })
      .setDepth(depth),
  );
  void actor.charge();
  await wait(scene, 300);

  // 눈의 번뜩임: 가는 빛 두 줄
  const eyeY = actor.topY + 30;
  const glint = track(scene.add.graphics().setDepth(depth + 2).setBlendMode(Phaser.BlendModes.ADD));
  glint.lineStyle(3, 0xffe0e0, 1);
  glint.lineBetween(actor.homeX - 40, eyeY, actor.homeX + 40, eyeY - 4);
  glint.lineStyle(10, crimson, 0.4);
  glint.lineBetween(actor.homeX - 60, eyeY, actor.homeX + 60, eyeY - 6);
  glint.setScale(0, 1).setPosition(0, 0);
  scene.tweens.add({ targets: glint, scaleX: 1, alpha: { from: 1, to: 0 }, duration: 500, ease: 'Quad.out' });

  // 3) 이름: 잿빛 글자가 깜빡이며 새겨진다
  const title = track(
    scene.add
      .text(W / 2, cy, opts.name, {
        fontFamily: FONT_SERIF,
        fontSize: '80px',
        fontStyle: 'bold',
        color: '#ddd6d4',
        stroke: '#1a0004',
        strokeThickness: 12,
        padding: { x: 30, y: 30 },
      })
      .setOrigin(0.5)
      .setDepth(depth + 4)
      .setAlpha(0)
      .setScale(1.15),
  );
  const underline = track(scene.add.rectangle(W / 2, cy + 58, 4, 3, crimson).setDepth(depth + 4));
  for (const a of [0.8, 0.1, 1, 0.4, 1]) {
    title.setAlpha(a);
    await wait(scene, 45);
  }
  scene.tweens.add({ targets: title, scale: 1, duration: 300, ease: 'Quad.out' });
  scene.tweens.add({ targets: underline, width: W * 0.7, duration: 320, ease: 'Quad.out' });

  // 붉은 균열이 화면을 가로지름
  const crack = track(scene.add.graphics().setDepth(depth + 5));
  const pts: { x: number; y: number }[] = [];
  const steps = 14;
  for (let i = 0; i <= steps; i++) {
    pts.push({ x: (W * i) / steps, y: cy + 110 + (i % 2 === 0 ? -1 : 1) * Phaser.Math.Between(8, 34) + (i - steps / 2) * -6 });
  }
  for (let i = 1; i <= steps; i++) {
    crack.lineStyle(9, crimson, 0.5).lineBetween(pts[i - 1].x, pts[i - 1].y, pts[i].x, pts[i].y);
    crack.lineStyle(3, 0xffe8e0, 0.95).lineBetween(pts[i - 1].x, pts[i - 1].y, pts[i].x, pts[i].y);
    if (i % 3 === 0) await wait(scene, 16);
  }
  fx.shake(0.014, 260);
  await wait(scene, 450);

  // 4) 균열이 터지며 돌아옴
  fx.flash(0x3a0006, 200);
  for (let i = 2; i < pts.length; i += 3) fx.burst(pts[i].x, pts[i].y, 0x2a0006, 6, 'shard', { speed: [100, 300], gravity: 800, life: 500 });
  (smoke as Phaser.GameObjects.Particles.ParticleEmitter).stop();
  (mist as Phaser.GameObjects.Particles.ParticleEmitter).stop();
  scene.tweens.add({ targets: [title, underline, crack], alpha: 0, duration: 220 });
  scene.tweens.add({ targets: shade, alpha: 0, duration: 320 });
  scene.tweens.add({ targets: top, y: L.battleTop - barH, duration: 300, ease: 'Quad.in' });
  scene.tweens.add({ targets: bottom, y: L.groundY + 60, duration: 300, ease: 'Quad.in' });
  scene.tweens.add({ targets: cam, zoom: 1, duration: 300, ease: 'Quad.in' });
  await tween(scene, {
    targets: fade,
    v: 0,
    duration: 320,
    onUpdate: () => grey?.saturate(-fade.v),
  });
  if (grey) cam.postFX.clear();
  actor.container.setDepth(prevDepth);
  scene.time.delayedCall(1200, () => objs.forEach((o) => o.destroy()));
}
