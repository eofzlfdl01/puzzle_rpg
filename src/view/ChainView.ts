import Phaser from 'phaser';
import type { ChainEntry } from '../core/chain';
import type { GameConfig } from '../core/config';
import type { Fx } from './Fx';
import type { Layout } from './layout';
import { BLOCK_COLORS, COLORS, FONT } from './theme';

const ICON = 58;
const TIER_COLOR = [0, 0x000000, 0xcfd3e0, 0xb26bff, 0xffc640];
const ROMAN = ['', 'I', 'II', 'III', 'IV'];

/** 이번 턴에 쌓인 합체 줄 (보드 바로 위) */
export class ChainView {
  private readonly root: Phaser.GameObjects.Container;
  private items: Phaser.GameObjects.Container[] = [];
  private readonly hint: Phaser.GameObjects.Text;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly L: Layout,
    private readonly cfg: GameConfig,
    private readonly fx: Fx,
  ) {
    scene.add.rectangle(L.W / 2, L.chainY, L.W - 24, 92, 0x0c0a12, 0.85).setStrokeStyle(1, 0x2a1f3a);
    this.hint = scene.add
      .text(L.W / 2, L.chainY, '블록을 맞추면 여기에 쌓이고, 같은 것끼리 합쳐집니다', {
        fontFamily: FONT,
        fontSize: '18px',
        color: COLORS.textDim,
      })
      .setOrigin(0.5);
    this.root = scene.add.container(0, 0).setDepth(20);
  }

  private spacing(n: number): number {
    return Math.min(74, (this.L.W - 60) / Math.max(n, 1));
  }

  private xAt(i: number, n: number): number {
    const sp = this.spacing(n);
    return this.L.W / 2 - ((n - 1) * sp) / 2 + i * sp;
  }

  private makeItem(entry: ChainEntry, showName: boolean): Phaser.GameObjects.Container {
    const s = this.scene;
    const parts: Phaser.GameObjects.GameObject[] = [];
    if (entry.tier >= 2) {
      const glow = s.add
        .image(0, -8, 'ring')
        .setTint(TIER_COLOR[entry.tier])
        .setScale(0.4 + entry.tier * 0.06)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setAlpha(0.8);
      parts.push(glow);
      if (entry.tier === 4) s.tweens.add({ targets: glow, alpha: 0.4, duration: 400, yoyo: true, repeat: -1 });
    }
    parts.push(s.add.image(0, -8, `block_${entry.type}`).setDisplaySize(ICON, ICON));
    if (entry.tier >= 2) {
      parts.push(
        s.add
          .text(ICON / 2 - 4, ICON / 2 - 18, ROMAN[entry.tier], {
            fontFamily: FONT,
            fontSize: '16px',
            fontStyle: 'bold',
            color: Phaser.Display.Color.IntegerToColor(TIER_COLOR[entry.tier]).rgba,
            stroke: '#000',
            strokeThickness: 4,
          })
          .setOrigin(1, 0.5),
      );
    }
    if (showName) {
      parts.push(
        s.add
          .text(0, 32, this.cfg.blocks[entry.type].tiers[entry.tier - 1], {
            fontFamily: FONT,
            fontSize: '14px',
            color: entry.tier >= 2 ? '#ffffff' : COLORS.textDim,
            stroke: '#000',
            strokeThickness: 3,
          })
          .setOrigin(0.5),
      );
    }
    return s.add.container(0, 0, parts);
  }

  /** 매치가 하나 쌓일 때마다 호출. merged면 합쳐지는 연출 */
  setChain(chain: ChainEntry[], merged: boolean): void {
    this.hint.setVisible(false);
    for (const it of this.items) it.destroy();
    const n = chain.length;
    const showName = this.spacing(n) >= 66;
    this.items = chain.map((entry, i) => {
      const item = this.makeItem(entry, showName);
      item.setPosition(this.xAt(i, n), this.L.chainY + 2);
      this.root.add(item);
      return item;
    });
    const last = this.items[n - 1];
    const lastEntry = chain[n - 1];
    if (!last) return;
    if (merged) {
      last.setScale(1.6);
      this.scene.tweens.add({ targets: last, scale: 1, duration: 260, ease: 'Back.out' });
      this.fx.burst(last.x, last.y - 8, lastEntry.tier >= 2 ? TIER_COLOR[lastEntry.tier] : BLOCK_COLORS[lastEntry.type], 10 + lastEntry.tier * 6, 'spark', {
        gravity: 0,
        speed: [60, 200],
      });
    } else {
      last.setScale(0.3);
      this.scene.tweens.add({ targets: last, scale: 1, duration: 180, ease: 'Back.out' });
    }
  }

  highlight(index: number): void {
    const it = this.items[index];
    if (it) this.scene.tweens.add({ targets: it, scale: 1.25, duration: 120, yoyo: true });
  }

  consume(index: number): void {
    const it = this.items[index];
    if (it) this.scene.tweens.add({ targets: it, alpha: 0.2, duration: 200 });
  }

  clear(): void {
    const old = this.items;
    this.items = [];
    this.scene.tweens.add({ targets: old, alpha: 0, duration: 200, onComplete: () => old.forEach((it) => it.destroy()) });
  }
}
