import Phaser from 'phaser';
import { DEFAULT_CONFIG } from '../../core/config';
import { SLOT_NAMES, formatValue, type Slot } from '../../core/items/defs';
import { activeSetBonuses, discard, equip, unequip } from '../../core/items/equip';
import { itemName, type Item } from '../../core/items/item';
import { state } from '../../game/state';
import { HeroView } from '../actors/HeroView';
import type { Layout } from '../layout';
import { COLORS, FONT, FONT_SERIF } from '../theme';
import { makeBagGrid, makeItemSlot } from '../ui/BagGrid';
import { buildItemCard } from '../ui/ItemCard';
import { makeButton, makeShade } from '../ui/widgets';
import { SETS } from '../../core/items/defs';

const EQUIP_GRID: Slot[][] = [
  // 사람 몸 모양: 가운데 세로줄 투구·갑옷·신발, 양옆 무기·보조, 남은 자리에 장신구
  ['necklace', 'helmet', 'gloves'],
  ['weapon', 'armor', 'offhand'],
  ['ring1', 'boots', 'ring2'],
];

/** 장비 칸 9개 + 가방. 장착·해제·버리기 (자동 저장) */
export class InventoryScene extends Phaser.Scene {
  private L!: Layout;
  private toast: Phaser.GameObjects.Text | null = null;

  constructor() {
    super('Inventory');
  }

  create(): void {
    this.L = this.registry.get('layout') as Layout;
    const { W } = this.L;
    this.toast = null;
    this.cameras.main.setBackgroundColor('#07060a');
    this.add.rectangle(0, 0, W, this.L.H, 0x0a0810).setOrigin(0, 0);

    // 머리
    const top = this.L.battleTop + 10;
    makeButton(this, 90, top + 34, 150, 64, '← 돌아가기', () => this.scene.start('Map'), { fontSize: 24 });
    this.add.text(W / 2, top + 34, '장비', { fontFamily: FONT_SERIF, fontSize: '40px', color: '#d9cdea' }).setOrigin(0.5);
    makeButton(this, W - 90, top + 34, 150, 64, '⚒ 강화', () => this.scene.start('Camp', { mode: 'forge' }), {
      fontSize: 24,
      fill: 0x2a1a0a,
      stroke: 0xe8a040,
    });
    // 골드·주문서: 제목 아래 따로 한 줄 (겹치지 않게, 크게)
    const wy = top + 104;
    this.add.rectangle(20, wy - 26, W - 40, 52, 0x15101e).setOrigin(0, 0).setStrokeStyle(1, 0x2c2140);
    const gold = this.add
      .text(40, wy, `골드 ${state.save.gold}`, { fontFamily: FONT, fontSize: '28px', fontStyle: 'bold', color: '#e8c46a' })
      .setOrigin(0, 0.5);
    let wx = gold.x + gold.width + 36;
    for (const [icon, n] of [
      ['icon_mat_enhance', state.save.materials.enhance],
      ['icon_mat_downProtect', state.save.materials.downProtect],
      ['icon_mat_protect', state.save.materials.protect],
    ] as const) {
      this.add.image(wx + 20, wy, icon).setDisplaySize(44, 44);
      const t = this.add.text(wx + 46, wy, String(n), { fontFamily: FONT, fontSize: '28px', color: COLORS.text }).setOrigin(0, 0.5);
      wx = t.x + t.width + 26;
    }

    // 주인공 + 능력치
    const build = state.heroBuild();
    const heroY = top + 400;
    // 실루엣이 어둠에 묻히지 않도록 뒤에 달빛
    this.add.image(150, heroY - 140, 'spark').setScale(16).setTint(0x6a4a9a).setAlpha(0.35);
    new HeroView(this, 150, heroY, build.look, 1.1);
    const s = build.stats;
    const ult = DEFAULT_CONFIG.ultimates[build.ultimate]?.name ?? build.ultimate;
    const statText = [
      `공격력 ${s.atk}`,
      `마법력 ${s.mag}`,
      `방어 ${s.def}`,
      `생명력 ${s.maxHp}`,
      `속도 ${s.speed}`,
      `치명타 ${formatValue(s.critChance, 'pct')} / ${formatValue(s.critDamage, 'pct')}`,
      `필살기: ${ult}`,
    ].join('\n');
    this.add.text(300, top + 150, statText, { fontFamily: FONT, fontSize: '26px', color: COLORS.text, lineSpacing: 8 });

    const sets = activeSetBonuses(state.inv.equipment).active;
    if (sets.length) {
      this.add.text(300, heroY + 10, sets.map((a) => `${SETS[a.setId].name} ${a.need}: ${a.bonus.text}`).join('\n'), {
        fontFamily: FONT,
        fontSize: '20px',
        color: '#8affa0',
        wordWrap: { width: W - 320 },
      });
    }

    // 장비 칸
    const cell = 112;
    const gx = W / 2 - (cell + 60);
    let y = heroY + 70;
    for (const row of EQUIP_GRID) {
      row.forEach((slot, i) => {
        const x = gx + i * (cell + 60);
        const item = state.inv.equipment[slot];
        makeItemSlot(this, x, y + cell / 2, cell, item, item ? () => this.showDetail(item, slot) : undefined);
        this.add.text(x, y + cell + 6, SLOT_NAMES[slot], { fontFamily: FONT, fontSize: '20px', color: COLORS.textDim }).setOrigin(0.5, 0);
      });
      y += cell + 34;
    }

    // 가방: 칸이 많아지면 한 줄에 더 많이, 더 작게 (화면 안에 다 들어가도록)
    this.add.text(30, y + 4, `가방 ${state.inv.bag.length}/${state.inv.bagSize}`, { fontFamily: FONT, fontSize: '26px', color: COLORS.text });
    // 가로·세로 둘 다 들어가는 크기 중 가장 큰 칸이 되는 열 수를 고른다
    const avail = this.L.H - (y + 46) - 16;
    let cols = 5;
    let bagCell = 0;
    for (let c = 5; c <= 10; c++) {
      const rows = Math.ceil(state.inv.bagSize / c);
      const size = Math.min(118, Math.floor((W - 40 - (c - 1) * 10) / c), Math.floor((avail + 10) / rows) - 10);
      if (size > bagCell) {
        bagCell = size;
        cols = c;
      }
    }
    const gridW = cols * bagCell + (cols - 1) * 10;
    makeBagGrid(this, (W - gridW) / 2, y + 46, cols, state.inv.bagSize, state.inv.bag, bagCell, (item) => this.showDetail(item));
  }

  private say(msg: string) {
    this.toast?.destroy();
    const t = this.add
      .text(this.L.W / 2, this.L.H * 0.5, msg, { fontFamily: FONT, fontSize: '30px', color: '#ff9a8a', backgroundColor: '#000000cc', padding: { x: 20, y: 14 } })
      .setOrigin(0.5)
      .setDepth(300);
    this.toast = t;
    this.tweens.add({ targets: t, alpha: 0, delay: 1200, duration: 400, onComplete: () => t.destroy() });
  }

  /** 아이템 상세: 가방 아이템이면 [장착][버리기], 장착 중이면 [해제] */
  private showDetail(item: Item, equippedSlot?: Slot) {
    const { W, H } = this.L;
    const objs: Phaser.GameObjects.GameObject[] = [];
    const close = () => objs.forEach((o) => o.destroy());
    objs.push(makeShade(this, 100));
    const inv = state.inv;
    const { container, height } = buildItemCard(this, item, W - 60, {
      compareWith: equippedSlot ? undefined : inv.equipment,
      equipment: inv.equipment,
    });
    const cy = Math.max(60, (H - height) / 2 - 80);
    container.setPosition(30, cy).setDepth(101);
    objs.push(container);
    const by = cy + height + 60;

    const done = (ok: boolean, reason?: string) => {
      if (!ok) return this.say(reason ?? '할 수 없습니다');
      state.persist();
      this.scene.restart();
    };

    if (equippedSlot) {
      objs.push(
        makeButton(this, W / 2 - 160, by, 280, 84, '해제', () => {
          const r = unequip(inv, equippedSlot);
          done(r.ok, r.ok ? undefined : r.reason);
        }, { depth: 102 }),
      );
    } else {
      objs.push(
        makeButton(this, W / 2 - 160, by, 280, 84, '장착', () => {
          const r = equip(inv, item.uid);
          done(r.ok, r.ok ? undefined : r.reason);
        }, { depth: 102, fill: 0x14261a, stroke: 0x5fd16a }),
      );
      objs.push(
        makeButton(this, W / 2 + 160, by, 280, 84, '버리기', () => this.confirmDiscard(item), {
          depth: 102,
          fill: 0x2a1418,
          stroke: 0x8a4a5a,
        }),
      );
    }
    objs.push(
      makeButton(this, W / 2 - 160, by + 110, 280, 76, '⚒ 강화', () => this.scene.start('Camp', { mode: 'forge', select: item.uid }), {
        depth: 102,
        fill: 0x2a1a0a,
        stroke: 0xe8a040,
      }),
    );
    objs.push(makeButton(this, W / 2 + 160, by + 110, 280, 76, '닫기', close, { depth: 102 }));
  }

  private confirmDiscard(item: Item) {
    const { W, H } = this.L;
    const objs: Phaser.GameObjects.GameObject[] = [];
    objs.push(makeShade(this, 200, 0.85));
    objs.push(
      this.add
        .text(W / 2, H * 0.42, `"${itemName(item)}"을(를) 버릴까요?\n되돌릴 수 없습니다.`, { fontFamily: FONT, fontSize: '30px', color: '#e6ddf2', align: 'center', lineSpacing: 10 })
        .setOrigin(0.5)
        .setDepth(201),
    );
    objs.push(
      makeButton(this, W / 2 - 160, H * 0.55, 280, 84, '버리기', () => {
        discard(state.inv, item.uid);
        state.persist();
        this.scene.restart();
      }, { depth: 202, fill: 0x2a1418, stroke: 0x8a4a5a }),
    );
    objs.push(makeButton(this, W / 2 + 160, H * 0.55, 280, 84, '취소', () => objs.forEach((o) => o.destroy()), { depth: 202 }));
  }
}
