import Phaser from 'phaser';
import type { ActorView } from './actors/ActorView';
import type { Fx } from './Fx';
import type { Layout } from './layout';
import { FONT_SERIF, hex, lighten } from './theme';
import { tween, wait } from './util';

/**
 * 필살기 컷인:
 *  1) 위아래 검은 시네마 바 + 화면이 어두워지고 시전자만 밝게
 *  2) 비스듬한 띠가 화면을 가르며 속도선이 흐르고, 필살기 이름이 찍힘
 *  3) 시전자 주위로 기운이 모임
 *  4) 띠가 산산조각 나며 원래 화면으로
 */
export async function playUltimateCutIn(
  scene: Phaser.Scene,
  L: Layout,
  fx: Fx,
  opts: { name: string; color: number; mine: boolean; actor: ActorView },
): Promise<void> {
  const { W, H } = L;
  const { color, mine, actor } = opts;
  const depth = 74;
  const cy = L.battleTop + (L.groundY - L.battleTop) * 0.42;
  const objs: Phaser.GameObjects.GameObject[] = [];
  const track = <T extends Phaser.GameObjects.GameObject>(o: T) => (objs.push(o), o);

  // 1) 어둠 + 시네마 바
  const shade = track(scene.add.rectangle(0, 0, W, H, 0x000000, 0.7).setOrigin(0, 0).setDepth(depth).setAlpha(0));
  const barH = 80;
  const top = track(scene.add.rectangle(0, L.battleTop - barH, W, barH, 0x000000).setOrigin(0, 0).setDepth(depth + 3));
  const bottom = track(scene.add.rectangle(0, L.groundY + 40, W, barH, 0x000000).setOrigin(0, 0).setDepth(depth + 3).setAlpha(0));
  const prevDepth = actor.container.depth;
  actor.container.setDepth(depth + 1);
  scene.tweens.add({ targets: shade, alpha: 1, duration: 220 });
  scene.tweens.add({ targets: top, y: L.battleTop, duration: 260, ease: 'Quad.out' });
  scene.tweens.add({ targets: bottom, alpha: 1, y: L.groundY + 40 - barH * 0.5, duration: 260, ease: 'Quad.out' });

  // 3) 시전자 기운: 발밑 고리 + 위로 솟는 불티
  const aura = track(
    scene.add
      .image(actor.homeX, L.groundY - 10, 'ring')
      .setTint(color)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setScale(0.4, 0.15)
      .setDepth(depth + 1),
  );
  scene.tweens.add({ targets: aura, scaleX: 2.2, scaleY: 0.6, alpha: { from: 1, to: 0.3 }, duration: 600, repeat: 1, yoyo: true });
  const embers = track(
    scene.add
      .particles(actor.homeX, L.groundY, 'spark', {
        x: { min: -70, max: 70 },
        speedY: { min: -420, max: -160 },
        lifespan: 700,
        scale: { start: 0.9, end: 0 },
        tint: [color, lighten(color, 0.5), 0xffffff],
        blendMode: Phaser.BlendModes.ADD,
        frequency: 14,
      })
      .setDepth(depth + 2),
  );
  void actor.charge();

  await wait(scene, 180);

  // 2) 비스듬한 띠
  const band = track(scene.add.container(W / 2, cy).setDepth(depth + 4));
  const g = scene.add.graphics();
  const slant = mine ? -1 : 1;
  const bw = W * 0.75;
  const pts = (h: number) => [
    { x: -bw, y: -h + slant * 40 },
    { x: bw, y: -h - slant * 40 },
    { x: bw, y: h - slant * 40 },
    { x: -bw, y: h + slant * 40 },
  ];
  g.fillStyle(0x0a0710, 0.92).fillPoints(pts(70), true);
  g.fillStyle(color, 0.25).fillPoints(pts(56), true);
  g.lineStyle(4, color, 1).strokePoints(pts(70), true);
  g.lineStyle(2, lighten(color, 0.6), 0.8).strokePoints(pts(60), true);
  band.add(g);

  // 속도선
  for (let i = 0; i < 16; i++) {
    const y = Phaser.Math.Between(-55, 55);
    const len = Phaser.Math.Between(60, 220);
    const line = scene.add.rectangle(0, y, len, 2, 0xffffff, Phaser.Math.FloatBetween(0.25, 0.7));
    band.add(line);
    const from = mine ? -W * 0.8 : W * 0.8;
    line.x = from + Phaser.Math.Between(-200, 200);
    scene.tweens.add({ targets: line, x: -from, duration: Phaser.Math.Between(220, 420), repeat: -1, delay: Phaser.Math.Between(0, 300) });
  }

  const title = scene.add
    .text(0, 0, opts.name, {
      fontFamily: FONT_SERIF,
      fontSize: '76px',
      fontStyle: 'bold',
      color: hex(lighten(color, 0.35)),
      stroke: '#000',
      strokeThickness: 10,
      // 빛 번짐이 글자 상자에서 잘리지 않도록 여백
      padding: { x: 40, y: 40 },
    })
    .setOrigin(0.5)
    .setShadow(0, 0, hex(color), 24, true, true)
    .setRotation(slant * -0.06)
    .setScale(2.4)
    .setAlpha(0);
  band.add(title);

  band.setScale(1, 0);
  await tween(scene, { targets: band, scaleY: 1, duration: 180, ease: 'Back.out' });
  // 이름이 "쾅" 하고 찍힘
  await tween(scene, { targets: title, scale: 1, alpha: 1, duration: 160, ease: 'Quad.in' });
  fx.shake(0.012, 180);
  fx.flash(color, 120);

  await wait(scene, 650);

  // 4) 띠가 부서짐
  fx.burst(W / 2, cy, color, 40, 'shard', { speed: [200, 600], gravity: 900, life: 700 });
  fx.burst(W / 2, cy, 0xffffff, 20, 'spark', { speed: [100, 400], gravity: 0, life: 400 });
  (embers as Phaser.GameObjects.Particles.ParticleEmitter).stop();
  scene.tweens.add({ targets: band, scaleY: 0, alpha: 0, duration: 160, ease: 'Quad.in' });
  scene.tweens.add({ targets: [shade, aura], alpha: 0, duration: 260 });
  scene.tweens.add({ targets: top, y: L.battleTop - barH, duration: 260, ease: 'Quad.in' });
  scene.tweens.add({ targets: bottom, alpha: 0, duration: 260 });
  await wait(scene, 280);

  actor.container.setDepth(prevDepth);
  scene.time.delayedCall(800, () => objs.forEach((o) => o.destroy()));
}
