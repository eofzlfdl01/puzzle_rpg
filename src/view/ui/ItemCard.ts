import Phaser from 'phaser';
import { GRADE_COLORS } from '../../assets/procedural/equipment';
import { DEFAULT_CONFIG } from '../../core/config';
import { AFFIXES, BASES, GRADE_NAMES, SETS, SLOT_NAMES, UNIQUES, formatValue, kindOfSlot, type StatKey } from '../../core/items/defs';
import { activeSetBonuses, buildHero, slotsFor, type Equipment } from '../../core/items/equip';
import { affixText, baseStats, itemName, type Item } from '../../core/items/item';
import { HERO } from '../../core/data';
import { FONT, hex } from '../theme';

export const STAT_LABELS: Record<StatKey, [string, 'flat' | 'pct']> = {
  atk: ['공격력', 'flat'],
  mag: ['마법력', 'flat'],
  def: ['방어', 'flat'],
  maxHp: ['생명력', 'flat'],
  speed: ['속도', 'flat'],
  critChance: ['치명타 확률', 'pct'],
  critDamage: ['치명타 피해', 'pct'],
  lifesteal: ['흡혈', 'pct'],
  damageTakenReduction: ['받는 피해 감소', 'pct'],
  magicResist: ['마법 저항', 'pct'],
};

export const gradeColor = (item: Item) => GRADE_COLORS[item.grade];

const cfg = DEFAULT_CONFIG.balance.items;

/** 이 아이템을 끼면 최종 능력치가 어떻게 바뀌는지 */
export function compareStats(item: Item, equipment: Equipment): { label: string; delta: number; pct: boolean }[] {
  const slot = slotsFor(item).find((s) => !equipment[s]) ?? slotsFor(item)[0];
  const next: Equipment = { ...equipment, [slot]: item };
  if (slot === 'weapon' && BASES[item.base].twoHanded) delete next.offhand;
  if (slot === 'offhand' && equipment.weapon && BASES[equipment.weapon.base].twoHanded) delete next.weapon;
  const before = buildHero(HERO.stats, HERO.ultimate, equipment, cfg).stats as unknown as Record<string, number>;
  const after = buildHero(HERO.stats, HERO.ultimate, next, cfg).stats as unknown as Record<string, number>;
  const out: { label: string; delta: number; pct: boolean }[] = [];
  for (const [k, [label, fmt]] of Object.entries(STAT_LABELS)) {
    const d = (after[k] ?? 0) - (before[k] ?? 0);
    if (Math.abs(d) > 1e-6) out.push({ label, delta: d, pct: fmt === 'pct' });
  }
  return out;
}

/**
 * 아이템 카드: 이름(등급 색) · 부위 · 기본 능력치 · 옵션 · 고유/세트 효과 · (선택) 착용 중인 것과 비교
 */
export function buildItemCard(
  scene: Phaser.Scene,
  item: Item,
  width: number,
  opts: { compareWith?: Equipment; equippedSlot?: string; equipment?: Equipment } = {},
): { container: Phaser.GameObjects.Container; height: number } {
  const base = BASES[item.base];
  const color = gradeColor(item);
  const pad = 24;
  const items: Phaser.GameObjects.GameObject[] = [];
  let y = pad;
  const textW = width - pad * 2;
  const addText = (s: string, size: number, col: string, indent = 0, style: Partial<Phaser.Types.GameObjects.Text.TextStyle> = {}) => {
    const t = scene.add.text(pad + indent, y, s, {
      fontFamily: FONT,
      fontSize: `${size}px`,
      color: col,
      wordWrap: { width: textW - indent, useAdvancedWrap: true },
      lineSpacing: 4,
      ...style,
    });
    items.push(t);
    y += t.height + 8;
    return t;
  };

  // 머리: 아이콘 + 이름
  const icon = scene.add.image(pad + 48, y + 48, `icon_${base.visual}`).setDisplaySize(96, 96);
  const frame = scene.add.rectangle(pad + 48, y + 48, 100, 100).setStrokeStyle(3, color);
  items.push(icon, frame);
  const name = scene.add.text(pad + 116, y + 4, itemName(item), {
    fontFamily: FONT,
    fontSize: '32px',
    fontStyle: 'bold',
    color: hex(color),
    wordWrap: { width: textW - 116, useAdvancedWrap: true },
  });
  const slotName = SLOT_NAMES[slotsFor(item)[0]];
  const kindLabel = base.twoHanded ? '양손무기' : base.class === 'grimoire' ? '마도서' : base.class === 'shield' ? '방패' : slotName;
  const sub = scene.add.text(pad + 116, y + 8 + name.height, `${GRADE_NAMES[item.grade]} · ${kindLabel} · Lv.${item.ilvl}`, {
    fontFamily: FONT,
    fontSize: '22px',
    color: '#8d7fa6',
  });
  items.push(name, sub);
  y += Math.max(104, name.height + sub.height + 16) + 6;

  // 기본 능력치
  const stats = baseStats(item, cfg);
  const statLine = (Object.entries(stats) as [StatKey, number][])
    .map(([k, v]) => `${STAT_LABELS[k][0]} ${STAT_LABELS[k][1] === 'pct' ? formatValue(v, 'pct') : v}`)
    .join('   ');
  if (statLine) addText(statLine, 26, '#ffffff');
  if (base.ultimate) addText(`필살기: ${DEFAULT_CONFIG.ultimates[base.ultimate]?.name ?? base.ultimate}`, 26, '#ff9a8a');

  // 옵션
  for (const a of item.affixes) {
    const def = AFFIXES[a.id];
    addText(`• ${affixText(a.id, a.value)}`, 24, def?.kind === 'mod' ? '#cfb8ff' : '#b8d0ff');
  }

  // 유니크 고유 효과
  if (item.unique) {
    const u = UNIQUES[item.unique];
    addText(`★ ${u.text.replace('{v}', formatValue(u.effect.value, u.effect.format))}`, 24, hex(GRADE_COLORS.unique));
  }

  // 세트
  if (item.set) {
    const set = SETS[item.set];
    const eq = opts.equipment ?? {};
    const count = activeSetBonuses(eq).counts.get(item.set) ?? 0;
    addText(`${set.name} (${count}/${set.pieces.length})`, 24, hex(GRADE_COLORS.set));
    for (const [need, bonus] of Object.entries(set.bonuses)) {
      addText(`${need}세트: ${bonus.text}`, 22, count >= Number(need) ? '#8affa0' : '#4d6a52', 16);
    }
  }

  // 비교
  if (opts.compareWith) {
    const diffs = compareStats(item, opts.compareWith);
    const slot = slotsFor(item)[0];
    const current = opts.compareWith[slot] ?? (kindOfSlot(slot) === 'ring' ? opts.compareWith.ring2 : undefined);
    y += 6;
    const head = current ? `착용 중인 "${itemName(current)}"와 비교` : '지금 빈 칸 — 끼면';
    addText(head, 22, '#8d7fa6');
    if (diffs.length === 0) addText('능력치 변화 없음 (옵션 효과는 위 참고)', 22, '#8d7fa6', 16);
    else {
      // 오르는 능력치는 초록, 내리는 능력치는 빨강
      let x = pad + 16;
      let rowH = 0;
      for (const d of diffs) {
        const s = `${d.label} ${d.delta > 0 ? '▲' : '▼'}${d.pct ? formatValue(Math.abs(d.delta), 'pct') : Math.abs(Math.round(d.delta))}`;
        const chip = scene.add.text(x, y, s, { fontFamily: FONT, fontSize: '24px', color: d.delta > 0 ? '#7dff8a' : '#ff7a7a' });
        if (x + chip.width > width - pad) {
          x = pad + 16;
          y += rowH + 6;
          chip.setPosition(x, y);
        }
        x += chip.width + 22;
        rowH = Math.max(rowH, chip.height);
        items.push(chip);
      }
      y += rowH + 8;
    }
  }

  y += pad - 8;
  const bg = scene.add.rectangle(0, 0, width, y, 0x0f0b15, 0.97).setOrigin(0, 0).setStrokeStyle(3, color);
  const container = scene.add.container(0, 0, [bg, ...items]);
  return { container, height: y };
}
