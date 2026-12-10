import Phaser from 'phaser';
import type { Intent } from '../core/ai/ai';
import type { Participant, Status } from '../core/combat/participant';
import type { Layout } from './layout';
import { COLORS, FONT, FONT_SERIF } from './theme';

const BAR_W = 290;
const HP_H = 22;
const GAUGE_W = 200;

/**
 * 길이가 변하는 막대. 사각형의 width를 직접 바꾸면 기준점이 어긋나므로 setSize + 위치 보정으로 처리.
 * right=true면 오른쪽 끝을 고정하고 왼쪽에서 줄어든다 (적 체력바).
 */
class Bar {
  private tween: Phaser.Tweens.Tween | null = null;
  value: number;
  private readonly left: number;

  constructor(
    private readonly scene: Phaser.Scene,
    readonly rect: Phaser.GameObjects.Rectangle,
    private readonly maxW: number,
    private readonly right: boolean,
  ) {
    rect.setOrigin(0, 0);
    this.left = rect.x;
    this.value = rect.width;
  }

  set(w: number): void {
    this.value = w;
    this.rect.setSize(Math.max(0, w), this.rect.height);
    this.rect.x = this.right ? this.left + this.maxW - w : this.left;
  }

  to(w: number, duration: number, delay = 0): void {
    this.tween?.stop();
    this.tween = this.scene.tweens.addCounter({
      from: this.value,
      to: w,
      duration,
      delay,
      ease: 'Quad.out',
      onUpdate: (tw) => this.set(tw.getValue() ?? w),
    });
  }

  stop(): void {
    this.tween?.stop();
    this.tween = null;
  }
}

interface Panel {
  name: Phaser.GameObjects.Text;
  hpFill: Bar;
  hpGhost: Bar;
  hpText: Phaser.GameObjects.Text;
  shield: Phaser.GameObjects.Container;
  shieldText: Phaser.GameObjects.Text;
  gaugeFill: Bar;
  statusText: Phaser.GameObjects.Text;
  marker: Phaser.GameObjects.Text;
  right: boolean;
  maxHp: number;
  x: number;
}

/** 체력바·쉴드·해골 게이지·적의 노림수 */
export class HudView {
  /** 참가자 id → 패널. TODO(멀티): 플레이어가 여러 명이면 왼쪽 패널을 세로로 쌓는다 */
  private readonly panels = new Map<string, Panel>();
  private readonly intentText: Phaser.GameObjects.Text;
  private readonly waveText: Phaser.GameObjects.Text;

  constructor(
    private readonly scene: Phaser.Scene,
    L: Layout,
    participants: Participant[],
    private readonly gaugeMax: number,
  ) {
    const y = L.battleTop + 14;
    for (const p of participants) {
      this.panels.set(p.id, this.makePanel(p, p.team === 'player' ? 22 : L.W - 22, y, p.team !== 'player'));
    }
    this.intentText = scene.add
      .text(L.W - 22, y + 112, '', {
        fontFamily: FONT,
        fontSize: '19px',
        color: '#ffb0a0',
        stroke: '#000',
        strokeThickness: 4,
        align: 'right',
      })
      .setOrigin(1, 0)
      .setDepth(15);
    this.waveText = scene.add
      .text(L.W / 2, y + 2, '', { fontFamily: FONT, fontSize: '18px', color: COLORS.textDim, stroke: '#000', strokeThickness: 3 })
      .setOrigin(0.5, 0);
  }

  private makePanel(p: Participant, x: number, y: number, right: boolean): Panel {
    const s = this.scene;
    const ox = right ? 1 : 0;
    const bx = right ? x - BAR_W : x;
    const name = s.add
      .text(x, y, p.name, { fontFamily: FONT_SERIF, fontSize: '24px', color: COLORS.text, stroke: '#000', strokeThickness: 4 })
      .setOrigin(ox, 0);
    const marker = s.add
      .text(0, y + 2, '◆', { fontFamily: FONT, fontSize: '20px', color: '#d6b25e' })
      .setOrigin(ox, 0)
      .setVisible(false);

    const hy = y + 36;
    s.add.rectangle(bx - 2, hy - 2, BAR_W + 4, HP_H + 4, 0x000000).setOrigin(0, 0).setStrokeStyle(2, 0x3a2b4a);
    s.add.rectangle(bx, hy, BAR_W, HP_H, COLORS.hpBack).setOrigin(0, 0);
    const hpGhost = new Bar(s, s.add.rectangle(bx, hy, BAR_W, HP_H, 0xf0e0c0), BAR_W, right);
    const hpFill = new Bar(s, s.add.rectangle(bx, hy, BAR_W, HP_H, COLORS.hp), BAR_W, right);
    const hpText = s.add
      .text(bx + BAR_W / 2, hy + HP_H / 2, '', { fontFamily: FONT, fontSize: '17px', fontStyle: 'bold', color: '#fff', stroke: '#000', strokeThickness: 3 })
      .setOrigin(0.5);

    const gy = hy + HP_H + 10;
    s.add.text(x, gy - 3, '☠', { fontFamily: FONT, fontSize: '18px', color: '#e8dcc0' }).setOrigin(ox, 0);
    const gxBar = right ? x - GAUGE_W - 26 : x + 26;
    s.add.rectangle(gxBar, gy, GAUGE_W, 10, 0x1d1820).setOrigin(0, 0).setStrokeStyle(1, 0x3a2b4a);
    const gaugeFill = new Bar(s, s.add.rectangle(gxBar, gy, GAUGE_W, 10, COLORS.gauge), GAUGE_W, right);
    gaugeFill.set(0);

    const statusText = s.add
      .text(x, gy + 16, '', { fontFamily: FONT, fontSize: '18px', color: '#d0a8ff', stroke: '#000', strokeThickness: 3 })
      .setOrigin(ox, 0);

    const shieldX = right ? bx - 18 : bx + BAR_W + 18;
    const icon = s.add.graphics();
    icon.fillStyle(COLORS.shield, 1);
    icon.fillPoints(
      [
        { x: -14, y: -16 },
        { x: 14, y: -16 },
        { x: 14, y: 0 },
        { x: 0, y: 17 },
        { x: -14, y: 0 },
      ],
      true,
    );
    const shieldText = s.add
      .text(0, -1, '', { fontFamily: FONT, fontSize: '15px', fontStyle: 'bold', color: '#fff', stroke: '#0b1a33', strokeThickness: 3 })
      .setOrigin(0.5);
    const shield = s.add.container(shieldX, hy + HP_H / 2, [icon, shieldText]).setVisible(false);

    const panel: Panel = { name, hpFill, hpGhost, hpText, shield, shieldText, gaugeFill, statusText, marker, right, maxHp: p.stats.maxHp, x };
    this.setName(panel, p.name);
    this.setHp(p.id, p.hp, p.stats.maxHp, true, panel);
    this.setGauge(p.id, p.gauge, panel);
    return panel;
  }

  private setName(panel: Panel, name: string) {
    panel.name.setText(name);
    panel.marker.x = panel.right ? panel.x - panel.name.width - 10 : panel.x + panel.name.width + 10;
  }

  /** 연전: 쓰러진 적의 패널을 새로 들어온 적에게 넘긴다 */
  replace(oldId: string, p: Participant): void {
    const panel = this.panels.get(oldId);
    if (!panel) return;
    this.panels.delete(oldId);
    this.panels.set(p.id, panel);
    this.setName(panel, p.name);
    this.setHp(p.id, p.hp, p.stats.maxHp, false, panel);
    this.setShield(p.id, p.shield);
    this.setGauge(p.id, p.gauge, panel);
    this.setStatuses(p.id, p.statuses);
  }

  /** 상태 이상 표시: 기절 · 약화(3) · 반사 */
  setStatuses(id: string, statuses: Status[], parry = 0): void {
    const panel = this.panels.get(id);
    if (!panel) return;
    const names: Record<Status['kind'], string> = { stun: '기절', weaken: '약화', reflect: '반사' };
    const parts = statuses.map((s) => (s.kind === 'weaken' ? `${names[s.kind]}(${s.turns})` : names[s.kind]));
    if (parry > 0) parts.unshift(`패링 ${Math.round(parry * 100)}%`);
    panel.statusText.setText(parts.join(' · '));
  }

  setWave(current: number, total: number): void {
    this.waveText.setText(total > 1 ? `${current} / ${total}` : '');
  }

  setHp(id: string, hp: number, maxHp?: number, instant = false, panel = this.panels.get(id)): void {
    if (!panel) return;
    if (maxHp) panel.maxHp = maxHp;
    const w = Math.max(0, (hp / panel.maxHp) * BAR_W);
    panel.hpText.setText(`${hp} / ${panel.maxHp}`);
    if (instant) {
      panel.hpFill.stop();
      panel.hpGhost.stop();
      panel.hpFill.set(w);
      panel.hpGhost.set(w);
      return;
    }
    // 체력이 줄 때는 흰 잔상이 천천히 따라 내려온다
    if (w < panel.hpFill.value) {
      panel.hpFill.stop();
      panel.hpFill.set(w);
      panel.hpGhost.to(w, 500, 250);
    } else {
      panel.hpFill.to(w, 300);
      panel.hpGhost.to(w, 300);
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
    panel.gaugeFill.to((gauge / this.gaugeMax) * GAUGE_W, 300);
    panel.gaugeFill.rect.fillColor = gauge >= this.gaugeMax ? 0xff5a4a : COLORS.gauge;
  }

  setActive(id: string): void {
    for (const [pid, panel] of this.panels) panel.marker.setVisible(pid === id);
  }

  /** 적의 다음 행동 미리 보기 */
  setIntent(intent: Intent | null): void {
    if (!intent) {
      this.intentText.setText('');
      return;
    }
    if (intent.kind === 'ultimate') {
      this.intentText.setColor('#ff6a5a').setText(`다음: ☠ ${intent.name}${intent.damage ? ` · 피해 ${intent.damage}` : ''}`);
      return;
    }
    const parts: string[] = [];
    if (intent.damage) parts.push(`피해 ${intent.damage}`);
    if (intent.shield) parts.push(`쉴드 ${intent.shield}`);
    if (intent.heal) parts.push(`회복 ${intent.heal}`);
    if (intent.parry) parts.push(`패링 ${Math.round(intent.parry * 100)}%`);
    this.intentText.setColor('#ffb0a0').setText(`노림수: ${intent.name}${parts.length ? ` · ${parts.join(' · ')}` : ''}`);
  }
}
