import Phaser from 'phaser';
import { audio } from '../../audio/AudioManager';
import { DEFAULT_CONFIG } from '../../core/config';
import { CHAPTERS, stageKey } from '../../core/data';
import { SHOP, bagExpandPrice, bulk, buy, campStock, craftScroll, disassemble, expandBag, sell, sellPrice, shardValue, type ShopEntry } from '../../core/economy';
import { BASES, GRADE_NAMES, MATERIALS, type Grade, type StatKey } from '../../core/items/defs';
import { attemptEnhance, enhanceCost, enhanceOdds, ENHANCE, protectionUseful, type EnhanceOutcome } from '../../core/items/enhance';
import { enhanceMult, itemName, type Item } from '../../core/items/item';
import { Rng } from '../../core/rng';
import { state } from '../../game/state';
import { Fx } from '../Fx';
import type { Layout } from '../layout';
import { COLORS, FONT, FONT_SERIF, hex } from '../theme';
import { makeBagGrid } from '../ui/BagGrid';
import { STAT_LABELS, buildItemCard, gradeColor } from '../ui/ItemCard';
import { makeButton, makeShade } from '../ui/widgets';
import { wait } from '../util';

type Tab = 'enhance' | 'shop' | 'sell' | 'bag';
const TAB_NAMES: Record<Tab, string> = { enhance: '강화', shop: '상점', sell: '판매·분해', bag: '정비' };
const MAT_ICON: Record<string, string> = {
  enhance: 'icon_mat_enhance',
  protect: 'icon_mat_protect',
  downProtect: 'icon_mat_downProtect',
  shard: 'icon_mat_shard',
};

/** 0~1 난수 (강화 결과는 브라우저 난수로 정하고 바로 저장한다) */
function secureRandom(): number {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return a[0] / 2 ** 32;
}

/**
 * 야영지 (상점·강화·판매·분해·가방 확장) 또는 비밀상점.
 * 비밀상점은 떠나면 사라진다.
 */
export class CampScene extends Phaser.Scene {
  private L!: Layout;
  /** camp: 야영지 / secret: 비밀상점 / forge: 장비 화면에서 연 강화 전용 */
  private mode: 'camp' | 'secret' | 'forge' = 'camp';
  private chapter = 1;
  private tab: Tab = 'enhance';
  private stock: ShopEntry[] = [];
  private selectedUid: string | null = null;
  private useProtect = false;
  private useDown = false;
  private toast: Phaser.GameObjects.Text | null = null;
  private fx!: Fx;

  constructor() {
    super('Camp');
  }

  init(data: { mode?: 'camp' | 'secret' | 'forge'; chapter?: number; keepTab?: boolean; select?: string }): void {
    this.mode = data.mode ?? 'camp';
    this.chapter = data.chapter ?? 1;
    if (!data.keepTab) {
      this.tab = this.mode === 'secret' ? 'shop' : 'enhance';
      this.selectedUid = data.select ?? null;
      this.useProtect = false;
      this.useDown = false;
      // 들를 때마다 야영지 목록이 바뀐다
      if (this.mode === 'camp') {
        this.stock = campStock(new Rng(state.nextSeed()), this.shopIlvl(), this.chapter, DEFAULT_CONFIG.balance.items);
        state.persist();
      }
    }
    if (this.mode === 'secret') this.stock = state.save.secretShop?.stock ?? [];
  }

  /** 상점 아이템 레벨: 이 챕터에서 깬 가장 높은 스테이지 기준 */
  private shopIlvl(): number {
    const ch = CHAPTERS[this.chapter];
    let ilvl = 1;
    for (const st of ch.stages) if (state.save.progress.cleared.includes(stageKey(ch.id, st.no))) ilvl = st.ilvl;
    return ilvl;
  }

  /** 화면을 다시 그린다 (지금 탭 유지) */
  private refresh() {
    state.persist();
    this.scene.restart({ mode: this.mode, chapter: this.chapter, keepTab: true });
  }

  create(): void {
    this.L = this.registry.get('layout') as Layout;
    const { W, H } = this.L;
    this.toast = null;
    this.fx = new Fx(this);
    this.add.rectangle(0, 0, W, H, this.mode === 'secret' ? 0x0c0814 : 0x0d0a08).setOrigin(0, 0);
    // 모닥불 빛
    const fire = this.add
      .image(W / 2, 40, 'spark')
      .setScale(40, 14)
      .setTint(this.mode === 'secret' ? 0x6a2aa0 : 0xa05020)
      .setAlpha(0.35)
      .setBlendMode(Phaser.BlendModes.ADD);
    this.tweens.add({ targets: fire, alpha: 0.22, duration: 400, yoyo: true, repeat: -1 });

    const top = this.L.battleTop + 10;
    makeButton(this, 90, top + 34, 150, 64, this.mode === 'forge' ? '← 장비' : '← 지도', () => this.leave(), { fontSize: 24 });
    this.add
      .text(W / 2, top + 34, { secret: '비밀상점', camp: '야영지', forge: '강화' }[this.mode], {
        fontFamily: FONT_SERIF,
        fontSize: '42px',
        color: this.mode === 'secret' ? '#c8a0ff' : '#e8c46a',
      })
      .setOrigin(0.5);
    if (this.mode === 'secret') {
      this.add.text(W / 2, top + 76, '떠나면 사라집니다', { fontFamily: FONT, fontSize: '20px', color: '#8d7fa6' }).setOrigin(0.5);
    }
    this.drawWallet(top + 104);

    const tabs: Tab[] = this.mode === 'secret' ? ['shop'] : this.mode === 'forge' ? ['enhance'] : ['enhance', 'shop', 'sell', 'bag'];
    const tw = (W - 40) / tabs.length;
    tabs.forEach((t, i) => {
      const on = t === this.tab;
      makeButton(
        this,
        20 + tw * i + tw / 2,
        top + 190,
        tw - 10,
        64,
        TAB_NAMES[t],
        () => {
          this.tab = t;
          this.selectedUid = null;
          this.refresh();
        },
        { fontSize: 26, fill: on ? 0x2a1f3a : 0x120e18, stroke: on ? 0xb08ae0 : 0x3a2b4a, color: on ? '#ffffff' : '#8d7fa6' },
      );
    });

    const y0 = top + 250;
    if (this.tab === 'enhance') this.drawEnhance(y0);
    else if (this.tab === 'shop') this.drawShop(y0);
    else if (this.tab === 'sell') this.drawSell(y0);
    else this.drawBag(y0);
  }

  private leave() {
    if (this.mode === 'secret') {
      state.save.secretShop = null;
      state.persist();
    }
    if (this.mode === 'forge') this.scene.start('Inventory');
    else this.scene.start('Map', { chapter: this.chapter });
  }

  private drawWallet(y: number) {
    const s = state.save;
    const parts: [string, string][] = [
      ['', `골드 ${s.gold}`],
      ['icon_mat_enhance', String(s.materials.enhance)],
      ['icon_mat_protect', String(s.materials.protect)],
      ['icon_mat_downProtect', String(s.materials.downProtect)],
      ['icon_mat_shard', String(s.materials.shard)],
      ['block_potion', String(s.potions)],
    ];
    let x = 24;
    for (const [icon, text] of parts) {
      if (icon) {
        this.add.image(x + 18, y, icon).setDisplaySize(38, 38);
        x += 40;
      }
      const t = this.add.text(x, y, text, { fontFamily: FONT, fontSize: '24px', color: icon ? COLORS.text : '#e8c46a' }).setOrigin(0, 0.5);
      x += t.width + 22;
    }
  }

  private say(msg: string, color = '#ff9a8a') {
    this.toast?.destroy();
    const t = this.add
      .text(this.L.W / 2, this.L.H * 0.5, msg, {
        fontFamily: FONT,
        fontSize: '28px',
        color,
        backgroundColor: '#000000dd',
        padding: { x: 22, y: 14 },
        align: 'center',
        wordWrap: { width: this.L.W - 80 },
      })
      .setOrigin(0.5)
      .setDepth(400);
    this.toast = t;
    this.tweens.add({ targets: t, alpha: 0, delay: 1300, duration: 400, onComplete: () => t.destroy() });
  }

  // ───────────────────────── 강화 ─────────────────────────

  private drawEnhance(y0: number) {
    const { W, H } = this.L;
    const inv = state.inv;
    const equipped = Object.values(inv.equipment).filter((i): i is Item => !!i);
    const list = [...equipped, ...inv.bag];
    if (list.length === 0) {
      this.add.text(W / 2, y0 + 100, '강화할 아이템이 없습니다', { fontFamily: FONT, fontSize: '28px', color: COLORS.textDim }).setOrigin(0.5);
      return;
    }
    this.add.text(24, y0, '강화할 아이템을 고르세요 (장착 중인 것 먼저)', { fontFamily: FONT, fontSize: '22px', color: COLORS.textDim });
    const cols = 6;
    const rows = Math.ceil(list.length / cols);
    const maxH = H - y0 - 560;
    const cell = Math.max(64, Math.min(100, Math.floor(maxH / rows) - 10));
    const gridW = cols * cell + (cols - 1) * 10;
    makeBagGrid(this, (W - gridW) / 2, y0 + 36, cols, list.length, list, cell, (it) => {
      this.selectedUid = it.uid;
      this.refresh();
    }, this.selectedUid ?? undefined);
    // 장착 중 표시
    equipped.forEach((_, i) => {
      const x = (W - gridW) / 2 + (i % cols) * (cell + 10) + cell - 4;
      const y = y0 + 36 + Math.floor(i / cols) * (cell + 10) + cell - 4;
      this.add.text(x, y, 'E', { fontFamily: FONT, fontSize: '18px', fontStyle: 'bold', color: '#e8c46a', stroke: '#000', strokeThickness: 3 }).setOrigin(1, 1);
    });

    const item = list.find((i) => i.uid === this.selectedUid);
    const py = y0 + 36 + rows * (cell + 10) + 20;
    if (!item) return;
    this.drawEnhancePanel(item, py);
  }

  private drawEnhancePanel(item: Item, py: number) {
    const { W } = this.L;
    const s = state.save;
    const lvl = item.enhance;
    const ph = 520;
    this.add.rectangle(20, py, W - 40, ph, 0x0f0b15).setOrigin(0, 0).setStrokeStyle(2, gradeColor(item));
    this.add.image(80, py + 70, `icon_${BASES[item.base].visual}`).setDisplaySize(96, 96);
    this.add.text(140, py + 30, itemName(item), {
      fontFamily: FONT,
      fontSize: '30px',
      fontStyle: 'bold',
      color: hex(gradeColor(item)),
      wordWrap: { width: W - 180 },
    });
    if (lvl >= ENHANCE.maxLevel) {
      this.add.text(140, py + 80, '최대 강화 (+10)', { fontFamily: FONT, fontSize: '26px', color: '#ffc640' });
      return;
    }
    this.add.text(140, py + 76, `+${lvl}  →  +${lvl + 1}`, { fontFamily: FONT, fontSize: '28px', color: '#ffffff' });

    // 기본 능력치 변화 (반올림 전 값으로 보여줘야 +1의 차이가 보인다)
    const cfg = DEFAULT_CONFIG.balance.items;
    const base = BASES[item.base].stats;
    const raw = (k: StatKey, e: number) => {
      const v = base[k] ?? 0;
      const m = enhanceMult({ ...item, enhance: e });
      return v < 1 ? v * m.affix : v * (1 + cfg.statGrowth * (item.ilvl - 1)) * m.base;
    };
    const diff = (Object.keys(base) as StatKey[])
      .map((k) => {
        const [label, fmt] = STAT_LABELS[k];
        const a = raw(k, lvl);
        const b = raw(k, lvl + 1);
        return fmt === 'pct' ? `${label} ${(a * 100).toFixed(1)}%→${(b * 100).toFixed(1)}%` : `${label} ${a.toFixed(1)}→${b.toFixed(1)}`;
      })
      .join('   ');
    this.add.text(40, py + 140, diff || '기본 능력치 없음 (옵션만 커짐)', { fontFamily: FONT, fontSize: '24px', color: '#8affa0', wordWrap: { width: W - 80 } });

    const useful = protectionUseful(lvl);
    const odds = enhanceOdds(lvl, { protect: this.useProtect && useful.protect, downProtect: this.useDown && useful.downProtect });
    const pct = (n: number) => `${Math.round(n * 100)}%`;
    this.add.text(
      40,
      py + 190,
      `성공 ${pct(odds.success)}   유지 ${pct(odds.keep)}   하락 ${pct(odds.down)}   파괴 ${pct(odds.destroy)}`,
      { fontFamily: FONT, fontSize: '24px', color: odds.destroy > 0 ? '#ff9a8a' : '#e6ddf2' },
    );
    const cost = enhanceCost();
    this.add.text(40, py + 232, `비용: ${MATERIALS.enhance} ${cost.scrolls}개 (보유 ${s.materials.enhance})`, {
      fontFamily: FONT,
      fontSize: '24px',
      color: s.materials.enhance >= cost.scrolls ? '#e8c46a' : '#ff7a7a',
    });

    // 보호 주문서 켜고 끄기
    const toggles: { key: 'protect' | 'downProtect'; on: boolean; useful: boolean }[] = [
      { key: 'downProtect', on: this.useDown, useful: useful.downProtect },
      { key: 'protect', on: this.useProtect, useful: useful.protect },
    ];
    toggles.forEach((t, i) => {
      const have = s.materials[t.key];
      const label = `${t.on && t.useful ? '☑' : '☐'} ${MATERIALS[t.key]} 사용 (${have})`;
      const x = W / 2 + (i === 0 ? -160 : 160);
      if (!t.useful) {
        this.add
          .text(x, py + 300, `${MATERIALS[t.key]}\n이 단계에선 필요 없음`, { fontFamily: FONT, fontSize: '20px', color: '#4a3d5e', align: 'center' })
          .setOrigin(0.5);
        return;
      }
      makeButton(
        this,
        x,
        py + 300,
        300,
        70,
        label,
        () => {
          if (!t.on && have < 1) return this.say(`${MATERIALS[t.key]}가 없습니다`);
          if (t.key === 'protect') this.useProtect = !this.useProtect;
          else this.useDown = !this.useDown;
          this.refresh();
        },
        { fontSize: 22, fill: t.on ? 0x1d2a14 : 0x120e18, stroke: t.on ? 0x8affa0 : 0x3a2b4a },
      );
    });

    makeButton(this, W / 2, py + 420, W - 120, 100, '⚒  강화하기', () => this.doEnhance(item), {
      fontSize: 36,
      fill: 0x2a1a0a,
      stroke: 0xe8a040,
    });
  }

  /** 결과를 먼저 정해서 저장한 뒤, 연출을 보여준다 (앱을 꺼도 결과가 되돌려지지 않음) */
  private async doEnhance(item: Item) {
    const before = { name: itemName(item), visual: BASES[item.base].visual, color: gradeColor(item) };
    const r = attemptEnhance(state.inv, state.save, item.uid, { protect: this.useProtect, downProtect: this.useDown }, secureRandom());
    if (!r.ok) return this.say(r.reason);
    state.persist();
    if (r.outcome === 'destroy') this.selectedUid = null;
    await this.playEnhance(before, r.outcome, r.to, r.refund);
    this.refresh();
  }

  private async playEnhance(before: { name: string; visual: string; color: number }, outcome: EnhanceOutcome, to: number, refund: number) {
    const { W, H } = this.L;
    this.input.enabled = false;
    makeShade(this, 300, 0.94);
    const cy = H * 0.42;
    const anvil = this.add.image(W / 2, cy + 90, 'icon_anvil').setDisplaySize(260, 260).setDepth(301);
    const icon = this.add.image(W / 2, cy, `icon_${before.visual}`).setDisplaySize(150, 150).setDepth(302);
    const title = this.add
      .text(W / 2, H * 0.18, before.name, { fontFamily: FONT_SERIF, fontSize: '36px', color: hex(before.color) })
      .setOrigin(0.5)
      .setDepth(302);
    void anvil;

    // 망치 소리 세 번
    for (let i = 0; i < 3; i++) {
      audio.play('sfx_hammer');
      this.fx.burst(W / 2, cy + 40, 0xffb347, 14, 'spark', { speed: [150, 400], gravity: 600, life: 400 });
      this.cameras.main.shake(80, 0.006);
      this.tweens.add({ targets: icon, y: cy + 10, duration: 60, yoyo: true });
      await wait(this, 420);
    }
    // 정적
    const hush = this.add.text(W / 2, H * 0.62, '. . .', { fontFamily: FONT_SERIF, fontSize: '40px', color: '#8d7fa6' }).setOrigin(0.5).setDepth(302);
    this.tweens.add({ targets: icon, alpha: 0.6, duration: 600, yoyo: true });
    await wait(this, 1400);
    hush.destroy();

    // 결과
    const show = (text: string, color: number, size = 64) =>
      this.add
        .text(W / 2, H * 0.62, text, { fontFamily: FONT_SERIF, fontSize: `${size}px`, color: hex(color), stroke: '#000', strokeThickness: 8, align: 'center' })
        .setOrigin(0.5)
        .setDepth(303)
        .setScale(1.6);
    let result: Phaser.GameObjects.Text;
    if (outcome === 'success') {
      audio.play('sfx_enhance_success');
      this.fx.flash(0xffe08a, 300);
      this.fx.burst(W / 2, cy, 0xffd040, 50, 'spark', { speed: [200, 600], gravity: 200, life: 900 });
      this.fx.ring(W / 2, cy, 0xffd040, 4);
      result = show(`강화 성공!\n+${to}`, 0xffd040);
    } else if (outcome === 'keep') {
      audio.play('sfx_enhance_fail');
      result = show('실패 (유지)', 0xb8acd0, 56);
    } else if (outcome === 'down') {
      audio.play('sfx_enhance_fail');
      this.fx.flash(0x8a1a1a, 300);
      this.tweens.add({ targets: icon, x: W / 2 - 10, duration: 50, yoyo: true, repeat: 4 });
      result = show(`하락...\n+${to}`, 0xff6a5a, 56);
    } else {
      audio.play('sfx_shatter');
      this.fx.flash(0xffffff, 200);
      this.fx.burst(W / 2, cy, before.color, 60, 'shard', { speed: [200, 700], gravity: 900, life: 1200 });
      this.cameras.main.shake(400, 0.02);
      icon.destroy();
      result = show(`파괴되었습니다${refund ? `\n강화 주문서 ${refund}개 반환` : ''}`, 0xff3a3a, 48);
    }
    void title;
    this.tweens.add({ targets: result, scale: 1, duration: 300, ease: 'Back.out' });
    await wait(this, 500);
    const hint = this.add.text(W / 2, H * 0.8, '화면을 눌러 계속', { fontFamily: FONT, fontSize: '24px', color: '#8d7fa6' }).setOrigin(0.5).setDepth(303);
    this.tweens.add({ targets: hint, alpha: 0.3, duration: 700, yoyo: true, repeat: -1 });
    this.input.enabled = true;
    // 아무 곳이나 누르면 닫힘
    await new Promise<void>((r) => this.input.once('pointerup', () => r()));
  }

  // ───────────────────────── 상점 ─────────────────────────

  private drawShop(y0: number) {
    const { W } = this.L;
    if (this.stock.length === 0) {
      this.add.text(W / 2, y0 + 100, '팔 물건이 없습니다', { fontFamily: FONT, fontSize: '28px', color: COLORS.textDim }).setOrigin(0.5);
      return;
    }
    const rowH = 108;
    this.stock.forEach((e, i) => {
      const y = y0 + i * rowH;
      const sold = e.kind !== 'potion' && !!e.sold;
      this.add.rectangle(20, y, W - 40, rowH - 10, 0x0f0b15).setOrigin(0, 0).setStrokeStyle(2, e.kind === 'item' ? gradeColor(e.item) : 0x3a2b4a);
      const icon = e.kind === 'item' ? `icon_${BASES[e.item.base].visual}` : e.kind === 'potion' ? 'block_potion' : MAT_ICON[e.key];
      this.add.image(70, y + (rowH - 10) / 2, icon).setDisplaySize(76, 76).setAlpha(sold ? 0.3 : 1);
      const name =
        e.kind === 'item'
          ? itemName(e.item)
          : e.kind === 'potion'
            ? `회복 물약 (보유 ${state.save.potions}/${SHOP.potion.maxCarry})`
            : MATERIALS[e.key];
      const sub =
        e.kind === 'item'
          ? `${GRADE_NAMES[e.item.grade]} · Lv.${e.item.ilvl} · 눌러서 자세히`
          : e.kind === 'potion'
            ? `체력 ${Math.round(SHOP.potion.healPct * 100)}% 회복 · 턴 소모 없음`
            : e.key === 'enhance'
              ? '강화 1회에 1장'
              : e.key === 'protect'
                ? '강화 실패 시 파괴를 막음'
                : '강화 실패 시 하락을 막음';
      this.add.text(124, y + 16, name, {
        fontFamily: FONT,
        fontSize: '26px',
        color: sold ? '#4a3d5e' : e.kind === 'item' ? hex(gradeColor(e.item)) : COLORS.text,
        wordWrap: { width: W - 330 },
      });
      this.add.text(124, y + 56, sub, { fontFamily: FONT, fontSize: '18px', color: COLORS.textDim, wordWrap: { width: W - 330 } });
      if (e.kind === 'item') {
        const zone = this.add.zone(20, y, W - 230, rowH - 10).setOrigin(0, 0).setInteractive({ useHandCursor: true });
        zone.on('pointerup', () => this.previewShopItem(e));
      }
      if (sold) {
        this.add.text(W - 110, y + (rowH - 10) / 2, '판매됨', { fontFamily: FONT, fontSize: '24px', color: '#4a3d5e' }).setOrigin(0.5);
      } else {
        makeButton(this, W - 110, y + (rowH - 10) / 2, 160, 70, `${e.price}G`, () => this.doBuy(e), {
          fontSize: 26,
          fill: state.save.gold >= e.price ? 0x2a1f0a : 0x1a1418,
          stroke: state.save.gold >= e.price ? 0xe8c46a : 0x4a3a3a,
          color: state.save.gold >= e.price ? '#ffe08a' : '#6a5a5a',
        });
      }
    });
  }

  private doBuy(e: ShopEntry) {
    const r = buy(state.save, e);
    if (!r.ok) return this.say(r.reason);
    audio.play('sfx_coin');
    if (this.mode === 'secret' && state.save.secretShop) state.save.secretShop.stock = this.stock;
    this.refresh();
  }

  private previewShopItem(e: Extract<ShopEntry, { kind: 'item' }>) {
    const { W, H } = this.L;
    const objs: Phaser.GameObjects.GameObject[] = [makeShade(this, 200)];
    const { container, height } = buildItemCard(this, e.item, W - 60, { compareWith: state.inv.equipment, equipment: state.inv.equipment });
    const cy = Math.max(60, (H - height) / 2 - 80);
    container.setPosition(30, cy).setDepth(201);
    objs.push(container);
    const by = cy + height + 60;
    if (!e.sold) objs.push(makeButton(this, W / 2 - 160, by, 280, 84, `구매 ${e.price}G`, () => this.doBuy(e), { depth: 202, fill: 0x2a1f0a, stroke: 0xe8c46a }));
    objs.push(makeButton(this, W / 2 + 160, by, 280, 84, '닫기', () => objs.forEach((o) => o.destroy()), { depth: 202 }));
  }

  // ───────────────────────── 판매·분해 ─────────────────────────

  private drawSell(y0: number) {
    const { W } = this.L;
    const inv = state.inv;
    this.add.text(24, y0, `가방 ${inv.bag.length}/${inv.bagSize} · 아이템을 눌러 판매 또는 분해`, { fontFamily: FONT, fontSize: '22px', color: COLORS.textDim });
    const cols = 6;
    const cell = 96;
    const gridW = cols * cell + (cols - 1) * 10;
    const rows = Math.max(1, Math.ceil(inv.bag.length / cols));
    makeBagGrid(this, (W - gridW) / 2, y0 + 36, cols, Math.max(inv.bag.length, 1), inv.bag, cell, (it) => this.sellDetail(it));

    let y = y0 + 36 + rows * (cell + 10) + 30;
    this.add.text(24, y, '등급별 한꺼번에 (장착 중인 것은 제외)', { fontFamily: FONT, fontSize: '22px', color: COLORS.textDim });
    y += 40;
    for (const g of ['normal', 'rare'] as Grade[]) {
      const items = inv.bag.filter((i) => i.grade === g);
      const gold = items.reduce((a, i) => a + sellPrice(i), 0);
      const shards = items.reduce((a, i) => a + shardValue(i), 0);
      this.add.text(40, y + 35, `${GRADE_NAMES[g]} ${items.length}개`, { fontFamily: FONT, fontSize: '26px', color: g === 'rare' ? '#5b8cff' : '#a8a8b0' }).setOrigin(0, 0.5);
      makeButton(this, W - 345, y + 35, 210, 66, `판매 +${gold}G`, () => this.confirmBulk(g, 'sell', items.length, `골드 ${gold}`), { fontSize: 22 });
      makeButton(this, W - 125, y + 35, 190, 66, `분해 +${shards}`, () => this.confirmBulk(g, 'disassemble', items.length, `마력 조각 ${shards}`), {
        fontSize: 22,
      });
      y += 90;
    }
  }

  private confirmBulk(grade: Grade, mode: 'sell' | 'disassemble', count: number, gainText: string) {
    if (count === 0) return this.say(`${GRADE_NAMES[grade]} 아이템이 없습니다`);
    const { W, H } = this.L;
    const objs: Phaser.GameObjects.GameObject[] = [makeShade(this, 200, 0.85)];
    objs.push(
      this.add
        .text(W / 2, H * 0.42, `${GRADE_NAMES[grade]} ${count}개를 모두 ${mode === 'sell' ? '판매' : '분해'}할까요?\n${gainText}을(를) 얻습니다. 되돌릴 수 없습니다.`, {
          fontFamily: FONT,
          fontSize: '28px',
          color: '#e6ddf2',
          align: 'center',
          lineSpacing: 10,
        })
        .setOrigin(0.5)
        .setDepth(201),
    );
    objs.push(
      makeButton(this, W / 2 - 160, H * 0.55, 280, 84, mode === 'sell' ? '모두 판매' : '모두 분해', () => {
        bulk(state.save, grade, mode);
        audio.play('sfx_coin');
        this.refresh();
      }, { depth: 202, fill: 0x2a1418, stroke: 0x8a4a5a }),
    );
    objs.push(makeButton(this, W / 2 + 160, H * 0.55, 280, 84, '취소', () => objs.forEach((o) => o.destroy()), { depth: 202 }));
  }

  private sellDetail(item: Item) {
    const { W, H } = this.L;
    const objs: Phaser.GameObjects.GameObject[] = [makeShade(this, 200)];
    const { container, height } = buildItemCard(this, item, W - 60, { equipment: state.inv.equipment });
    const cy = Math.max(60, (H - height) / 2 - 80);
    container.setPosition(30, cy).setDepth(201);
    objs.push(container);
    const by = cy + height + 60;
    const confirmFirst = item.grade === 'unique' || item.grade === 'set' || item.enhance > 0;
    const act = (mode: 'sell' | 'disassemble') => {
      const go = () => {
        const r = mode === 'sell' ? sell(state.save, item.uid) : disassemble(state.save, item.uid);
        if (!r.ok) return this.say(r.reason);
        audio.play('sfx_coin');
        this.refresh();
      };
      if (!confirmFirst) return go();
      // 유니크·세트·강화한 아이템은 한 번 더 묻는다
      objs.push(makeShade(this, 210, 0.85));
      objs.push(
        this.add
          .text(W / 2, H * 0.42, `"${itemName(item)}"을(를) ${mode === 'sell' ? '판매' : '분해'}할까요?\n되돌릴 수 없습니다.`, {
            fontFamily: FONT,
            fontSize: '28px',
            color: '#e6ddf2',
            align: 'center',
            lineSpacing: 10,
          })
          .setOrigin(0.5)
          .setDepth(211),
      );
      objs.push(makeButton(this, W / 2 - 160, H * 0.55, 280, 84, '확인', go, { depth: 212, fill: 0x2a1418, stroke: 0x8a4a5a }));
      objs.push(makeButton(this, W / 2 + 160, H * 0.55, 280, 84, '취소', () => objs.forEach((o) => o.destroy()), { depth: 212 }));
    };
    objs.push(makeButton(this, W / 2 - 160, by, 280, 84, `판매 +${sellPrice(item)}G`, () => act('sell'), { depth: 202, fill: 0x2a1f0a, stroke: 0xe8c46a }));
    objs.push(makeButton(this, W / 2 + 160, by, 280, 84, `분해 +${shardValue(item)}조각`, () => act('disassemble'), { depth: 202 }));
    objs.push(makeButton(this, W / 2, by + 110, 280, 76, '닫기', () => objs.forEach((o) => o.destroy()), { depth: 202 }));
  }

  // ───────────────────────── 정비 (가방 확장·조각 교환) ─────────────────────────

  private drawBag(y0: number) {
    const { W } = this.L;
    const s = state.save;
    const base = DEFAULT_CONFIG.balance.items.bagSize;
    const price = bagExpandPrice(s.inventory.bagSize, base);
    this.add.text(W / 2, y0 + 30, `가방 ${s.inventory.bag.length}/${s.inventory.bagSize}칸 (최대 ${SHOP.bag.max})`, { fontFamily: FONT, fontSize: '28px', color: COLORS.text }).setOrigin(0.5);
    if (price === null) {
      this.add.text(W / 2, y0 + 110, '가방을 끝까지 늘렸습니다', { fontFamily: FONT, fontSize: '26px', color: COLORS.textDim }).setOrigin(0.5);
    } else {
      makeButton(this, W / 2, y0 + 110, W - 120, 96, `가방 +${SHOP.bag.step}칸   ${price}G`, () => {
        const r = expandBag(s, base);
        if (!r.ok) return this.say(r.reason);
        audio.play('sfx_coin');
        this.refresh();
      }, { fontSize: 30, fill: 0x2a1f0a, stroke: 0xe8c46a });
    }

    const need = SHOP.prices.shardsPerScroll;
    this.add.image(W / 2 - 200, y0 + 260, 'icon_mat_shard').setDisplaySize(80, 80);
    this.add.text(W / 2 - 150, y0 + 260, `×${need}  →`, { fontFamily: FONT, fontSize: '30px', color: COLORS.text }).setOrigin(0, 0.5);
    this.add.image(W / 2 + 40, y0 + 260, 'icon_mat_enhance').setDisplaySize(80, 80);
    this.add.text(W / 2 + 90, y0 + 260, `보유 조각 ${s.materials.shard}`, { fontFamily: FONT, fontSize: '24px', color: COLORS.textDim }).setOrigin(0, 0.5);
    makeButton(this, W / 2, y0 + 360, W - 120, 90, `마력 조각 ${need}개로 ${MATERIALS.enhance} 만들기`, () => {
      const r = craftScroll(s);
      if (!r.ok) return this.say(r.reason);
      audio.play('sfx_coin');
      this.refresh();
    }, { fontSize: 26 });

    this.add
      .text(W / 2, y0 + 470, '마력 조각은 아이템을 분해하면 얻습니다.\n강화 주문서는 상점에서 사거나 보스에게서 얻습니다.', {
        fontFamily: FONT,
        fontSize: '22px',
        color: COLORS.textDim,
        align: 'center',
        lineSpacing: 8,
      })
      .setOrigin(0.5, 0);
  }
}
