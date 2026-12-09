import Phaser from 'phaser';
import { MATERIALS, type MaterialKey } from '../../core/items/defs';
import type { Inventory } from '../../core/items/equip';
import { itemName } from '../../core/items/item';
import { swapIntoBag, type Drop, type GrantResult } from '../../core/items/loot';
import { FONT, FONT_SERIF } from '../theme';
import { bagGridHeight, makeBagGrid } from './BagGrid';
import { buildItemCard, gradeColor } from './ItemCard';
import { makeButton, makeShade } from './widgets';

const DEPTH = 200;

/**
 * 몬스터를 쓰러뜨린 뒤의 획득 화면.
 * 가방이 꽉 찼으면 "기존 아이템 버리기" 또는 "새 아이템 포기"를 고른다.
 * 이 화면은 퍼즐 타이머가 돌지 않을 때만 띄운다 (BattleScene이 보장).
 */
export function showLoot(scene: Phaser.Scene, drop: Drop, result: GrantResult, inv: Inventory): Promise<void> {
  if (!drop.item) return Promise.resolve();
  const item = drop.item;
  const { width: W, height: H } = scene.scale;

  return new Promise((resolve) => {
    const objs: Phaser.GameObjects.GameObject[] = [];
    const track = <T extends Phaser.GameObjects.GameObject>(o: T) => (objs.push(o), o);
    const close = () => {
      objs.forEach((o) => o.destroy());
      resolve();
    };

    track(makeShade(scene, DEPTH));
    const title = track(
      scene.add
        .text(W / 2, H * 0.12, '전리품', { fontFamily: FONT_SERIF, fontSize: '52px', color: '#e8c46a', stroke: '#000', strokeThickness: 6 })
        .setOrigin(0.5)
        .setDepth(DEPTH + 1),
    );
    track(
      scene.add
        .text(
          W / 2,
          title.y + 50,
          [`${drop.source} · 골드 +${drop.gold}`, ...Object.entries(drop.materials).map(([k, v]) => `${MATERIALS[k as MaterialKey]} +${v}`)].join(' · '),
          { fontFamily: FONT, fontSize: '24px', color: '#c8b8e0', align: 'center', wordWrap: { width: W - 60 } },
        )
        .setOrigin(0.5)
        .setDepth(DEPTH + 1),
    );

    const cardW = W - 60;
    const { container: card, height } = buildItemCard(scene, item, cardW, { compareWith: inv.equipment, equipment: inv.equipment });
    card.setPosition(30, title.y + 90).setDepth(DEPTH + 1);
    track(card);
    // 등장 연출: 등급 색으로 번쩍
    card.setScale(0.8).setAlpha(0);
    scene.tweens.add({ targets: card, scale: 1, alpha: 1, duration: 260, ease: 'Back.out' });
    const glow = track(
      scene.add
        .image(W / 2, card.y + height / 2, 'ring')
        .setTint(gradeColor(item))
        .setBlendMode(Phaser.BlendModes.ADD)
        .setDepth(DEPTH)
        .setScale(1),
    );
    scene.tweens.add({ targets: glow, scale: 6, alpha: 0, duration: 600 });

    const full = result.kind === 'bagFull';
    const by = Math.min(card.y + height + (full ? 130 : 70), H - 120);
    if (!full) {
      track(makeButton(scene, W / 2, by, 320, 84, '가방에 넣었습니다', close, { depth: DEPTH + 2 }));
      return;
    }

    track(
      scene.add
        .text(W / 2, by - 76, `가방이 가득 찼습니다 (${inv.bag.length}/${inv.bagSize})`, { fontFamily: FONT, fontSize: '26px', color: '#ff9a8a' })
        .setOrigin(0.5)
        .setDepth(DEPTH + 1),
    );
    track(makeButton(scene, W / 2 - 170, by, 310, 84, '기존 아이템 버리기', () => pickToDiscard(), { depth: DEPTH + 2, fontSize: 26 }));
    track(makeButton(scene, W / 2 + 170, by, 310, 84, '새 아이템 포기', close, { depth: DEPTH + 2, fontSize: 26, fill: 0x2a1418, stroke: 0x8a4a5a }));

    // 가방에서 버릴 아이템 고르기
    const pickToDiscard = () => {
      const layer: Phaser.GameObjects.GameObject[] = [];
      const add = <T extends Phaser.GameObjects.GameObject>(o: T) => (layer.push(o), objs.push(o), o);
      add(makeShade(scene, DEPTH + 10, 0.97));
      add(
        scene.add
          .text(W / 2, H * 0.1, '버릴 아이템을 고르세요', { fontFamily: FONT_SERIF, fontSize: '40px', color: '#e6ddf2' })
          .setOrigin(0.5)
          .setDepth(DEPTH + 11),
      );
      const cell = 118;
      const cols = 5;
      const gridW = cols * cell + (cols - 1) * 10;
      const grid = makeBagGrid(scene, (W - gridW) / 2, H * 0.16, cols, inv.bagSize, inv.bag, cell, (old) => confirmSwap(old.uid, itemName(old)));
      add(grid.setDepth(DEPTH + 11));
      const gy = H * 0.16 + bagGridHeight(inv.bagSize, cols, cell) + 70;
      add(makeButton(scene, W / 2, gy, 300, 80, '취소', () => layer.forEach((o) => o.destroy()), { depth: DEPTH + 12 }));
    };

    const confirmSwap = (uid: string, oldName: string) => {
      const layer: Phaser.GameObjects.GameObject[] = [];
      const add = <T extends Phaser.GameObjects.GameObject>(o: T) => (layer.push(o), objs.push(o), o);
      add(makeShade(scene, DEPTH + 20, 0.95));
      add(
        scene.add
          .text(W / 2, H * 0.4, `"${oldName}"을(를) 버리고\n"${itemName(item)}"을(를) 넣을까요?\n버린 아이템은 되돌릴 수 없습니다.`, {
            fontFamily: FONT,
            fontSize: '28px',
            color: '#e6ddf2',
            align: 'center',
            lineSpacing: 10,
          })
          .setOrigin(0.5)
          .setDepth(DEPTH + 21),
      );
      add(
        makeButton(
          scene,
          W / 2 - 160,
          H * 0.55,
          280,
          84,
          '버리고 넣기',
          () => {
            swapIntoBag(inv, uid, item);
            close();
          },
          { depth: DEPTH + 22, fill: 0x2a1418, stroke: 0x8a4a5a },
        ),
      );
      add(makeButton(scene, W / 2 + 160, H * 0.55, 280, 84, '취소', () => layer.forEach((o) => o.destroy()), { depth: DEPTH + 22 }));
    };
  });
}
