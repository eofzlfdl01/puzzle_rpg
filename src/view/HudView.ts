import Phaser from 'phaser';
import type { Participant } from '../core/combat/participant';
import type { Layout } from './layout';
import { COLORS, FONT, FONT_SERIF } from './theme';

const BAR_W = 290;
const HP_H = 22;
const GAUGE_W = 200;

interface Panel {
  name: Phaser.GameObjects.Text;
  hpFill: Phaser.GameObjects.Rectangle;
  hpGhost: Phaser.GameObjects.Rectangle;
  hpText: Phaser.GameObjects.Text;
  shield: Phaser.GameObjects.Container;
  shieldText: Phaser.GameObjects.Text;
  gaugeFill: Phaser.GameObjects.Rectangle;
  marker: Phaser.GameObjects.Text;
  right: boolean;
  maxHp: number;
}

/** 체력바·쉴드·해골 게이지 */
export class HudView {
  private readonly panels = new Map<string, Panel>();

  constructor(
    private readonly scene: Phaser.Scene,
    L: Layout,
    participants: Participant[],
    private readonly gaugeMax: number,
  ) {
    // TODO(멀티): 플레이어가 여러 명이면 왼쪽 패널을 세로로 쌓는다
    const hero = participants.find((p) => p.team === 'player');
    const enemy = participants.find((p) => p.team === 'enemy');
    const y = L.battleTop + 18;
    if (hero) this.panels.set(hero.id, this.makePanel(hero, 22, y, false));
    if (enemy) this.panels.set(enemy.id, this.makePanel(enemy, L.W - 22, y, true));
  }

  private makePanel(p: Participant, x: number, y: number, right: boolean): Panel {
    const s = this.scene;
    const ox = right ? 1 : 0;
    const bx = right ? x - BAR_W : x;
    const name = s.add
      .text(x, y, p.name, { fontFamily: FONT_SERIF, fontSize: '24px', color: COLORS.text, stroke: '#000', strokeThickness: 4 })
      .setOrigin(ox, 0);
    const marker = s.add
      .text(right ? x - name.width - 10 : x + name.width + 10, y + 2, '◆', { fontFamily: FONT, fontSize: '20px', color: '#d6b25e' })
      .setOrigin(ox, 0)
      .setVisible(false);

    const hy = y + 36;
    s.add.rectangle(bx - 2, hy - 2, BAR_W + 4, HP_H + 4, 0x000000).setOrigin(0, 0).setStrokeStyle(2, 0x3a2b4a);
    s.add.rectangle(bx, hy, BAR_W, HP_H, COLORS.hpBack).setOrigin(0, 0);
    const hpGhost = s.add.rectangle(right ? bx + BAR_W : bx, hy, BAR_W, HP_H, 0xf0e0c0).setOrigin(ox, 0);
    const hpFill = s.add.rectangle(right ? bx + BAR_W : bx, hy, BAR_W, HP_H, COLORS.hp).setOrigin(ox, 0);
    const hpText = s.add
      .text(bx + BAR_W / 2, hy + HP_H / 2, '', { fontFamily: FONT, fontSize: '17px', fontStyle: 'bold', color: '#fff', stroke: '#000', strokeThickness: 3 })
      .setOrigin(0.5);

    const gy = hy + HP_H + 10;
    const gx = right ? x - GAUGE_W : x + 26;
    s.add.text(right ? x : x, gy - 3, '☠', { fontFamily: FONT, fontSize: '18px', color: '#e8dcc0' }).setOrigin(ox, 0);
    const gxBar = right ? gx - 26 : gx;
    s.add.rectangle(gxBar, gy, GAUGE_W, 10, 0x1d1820).setOrigin(0, 0).setStrokeStyle(1, 0x3a2b4a);
    const gaugeFill = s.add.rectangle(right ? gxBar + GAUGE_W : gxBar, gy, 0, 10, COLORS.gauge).setOrigin(ox, 0);

    const shieldX = right ? bx - 16 : bx + BAR_W + 16;
    const icon = s.add.graphics();
    icon.fillStyle(COLORS.shield, 1);
    icon.fillPoints(
      [
        { x: -13, y: -15 },
        { x: 13, y: -15 },
        { x: 13, y: 0 },
        { x: 0, y: 16 },
        { x: -13, y: 0 },
      ],
      true,
    );
    const shieldText = s.add
      .text(0, 0, '', { fontFamily: FONT, fontSize: '15px', fontStyle: 'bold', color: '#fff', stroke: '#0b1a33', strokeThickness: 3 })
      .setOrigin(0.5);
    const shield = s.add.container(shieldX, hy + HP_H / 2, [icon, shieldText]).setVisible(false);

    const panel: Panel = { name, hpFill, hpGhost, hpText, shield, shieldText, gaugeFill, marker, right, maxHp: p.stats.maxHp };
    this.setHp(p.id, p.hp, p.stats.maxHp, true, panel);
    this.setGauge(p.id, p.gauge, panel);
    return panel;
  }

  setHp(id: string, hp: number, maxHp?: number, instant = false, panel = this.panels.get(id)): void {
    if (!panel) return;
    if (maxHp) panel.maxHp = maxHp;
    const w = Math.max(0, (hp / panel.maxHp) * BAR_W);
    panel.hpText.setText(`${hp} / ${panel.maxHp}`);
    if (instant) {
      panel.hpFill.width = w;
      panel.hpGhost.width = w;
      return;
    }
    // 체력이 줄 때는 흰 잔상이 천천히 따라 내려온다
    this.scene.tweens.killTweensOf([panel.hpFill, panel.hpGhost]);
    if (w < panel.hpFill.width) {
      panel.hpFill.width = w;
      this.scene.tweens.add({ targets: panel.hpGhost, width: w, duration: 500, delay: 250, ease: 'Quad.out' });
    } else {
      this.scene.tweens.add({ targets: [panel.hpFill, panel.hpGhost], width: w, duration: 300, ease: 'Quad.out' });
    }
  }

  setShield(id: string, shield: number): void {
    const panel = this.panels.get(id);
    if (!panel) return;
    panel.shield.setVisible(shield > 0);
    panel.shieldText.setText(String(shield));
    if (shield > 0) this.scene.tweens.add({ targets: panel.shield, scale: { from: 1.4, to: 1 }, duration: 200 });
  }

  setGauge(id: string, gauge: number, panel = this.panels.get(id)): void {
    if (!panel) return;
    this.scene.tweens.add({ targets: panel.gaugeFill, width: (gauge / this.gaugeMax) * GAUGE_W, duration: 300 });
    panel.gaugeFill.fillColor = gauge >= this.gaugeMax ? 0xff5a4a : COLORS.gauge;
  }

  setActive(id: string): void {
    for (const [pid, panel] of this.panels) panel.marker.setVisible(pid === id);
  }
}
