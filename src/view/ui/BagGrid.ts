import Phaser from 'phaser';
import { GRADE_COLORS } from '../../assets/procedural/equipment';
import { BASES } from '../../core/items/defs';
import type { Item } from '../../core/items/item';
import { FONT } from '../theme';

/** 아이템 한 칸 (등급 색 테두리 + 아이콘). item이 없으면 빈 칸 */
export function makeItemSlot(
  scene: Phaser.Scene,
  x: number,
  y: number,
  size: number,
  item: Item | undefined,
  onTap?: () => void,
  label?: string,
): Phaser.GameObjects.Container {
  const parts: Phaser.GameObjects.GameObject[] = [];
  const color = item ? GRADE_COLORS[item.grade] : 0x2c2140;
  parts.push(scene.add.rectangle(0, 0, size, size, 0x110d17).setStrokeStyle(item ? 3 : 2, color));
  if (item) {
    parts.push(scene.add.image(0, 0, `icon_${BASES[item.base].visual}`).setDisplaySize(size - 12, size - 12));
    if (item.grade !== 'normal') {
      parts.push(scene.add.rectangle(-size / 2 + 3, -size / 2 + 3, 14, 14, color).setOrigin(0, 0));
    }
    if (item.enhance > 0) {
      parts.push(
        scene.add
          .text(size / 2 - 6, -size / 2 + 4, `+${item.enhance}`, { fontFamily: FONT, fontSize: '20px', fontStyle: 'bold', color: '#ffe08a', stroke: '#000', strokeThickness: 3 })
          .setOrigin(1, 0),
      );
    }
  } else if (label) {
    parts.push(scene.add.text(0, 0, label, { fontFamily: FONT, fontSize: '20px', color: '#4a3d5e' }).setOrigin(0.5));
  }
  const c = scene.add.container(x, y, parts).setSize(size, size);
  if (onTap) {
    c.setInteractive({ useHandCursor: true });
    c.on('pointerup', onTap);
  }
  return c;
}

/** 가방 격자 */
export function makeBagGrid(
  scene: Phaser.Scene,
  x: number,
  y: number,
  cols: number,
  bagSize: number,
  bag: Item[],
  cell: number,
  onTap: (item: Item, index: number) => void,
  highlightUid?: string,
): Phaser.GameObjects.Container {
  const parts: Phaser.GameObjects.GameObject[] = [];
  const gap = 10;
  for (let i = 0; i < bagSize; i++) {
    const cx = (i % cols) * (cell + gap) + cell / 2;
    const cy = Math.floor(i / cols) * (cell + gap) + cell / 2;
    const item = bag[i];
    const slot = makeItemSlot(scene, cx, cy, cell, item, item ? () => onTap(item, i) : undefined);
    if (item && item.uid === highlightUid) {
      const ring = scene.add.rectangle(cx, cy, cell + 8, cell + 8).setStrokeStyle(4, 0xffe08a);
      parts.push(ring);
    }
    parts.push(slot);
  }
  return scene.add.container(x, y, parts);
}

export function bagGridHeight(bagSize: number, cols: number, cell: number): number {
  const rows = Math.ceil(bagSize / cols);
  return rows * cell + (rows - 1) * 10;
}
