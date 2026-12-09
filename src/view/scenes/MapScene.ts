import Phaser from 'phaser';
import { audio } from '../../audio/AudioManager';
import { DEFAULT_CONFIG } from '../../core/config';
import { CHAPTERS, LAST_CHAPTER, MONSTERS, chapterOpen, stageKey, type ChapterDef, type StageDef } from '../../core/data';
import { MATERIALS } from '../../core/items/defs';
import { state } from '../../game/state';
import type { Layout } from '../layout';
import { COLORS, FONT, FONT_SERIF } from '../theme';
import { openSaveDialog } from '../ui/saveDialog';
import { makeButton, makeShade } from '../ui/widgets';

/** 챕터 지도: 스테이지를 골라 도전. 클리어한 스테이지는 반복 가능 (파밍) */
export class MapScene extends Phaser.Scene {
  private L!: Layout;
  private chapter!: ChapterDef;
  private toast: Phaser.GameObjects.Text | null = null;

  constructor() {
    super('Map');
  }

  init(data: { chapter?: number }): void {
    // 지정이 없으면 열린 장 중 가장 마지막 장
    let last = 1;
    while (last < LAST_CHAPTER && chapterOpen(last + 1, state.save.progress.cleared)) last++;
    this.chapter = CHAPTERS[data.chapter ?? last];
  }

  create(): void {
    this.L = this.registry.get('layout') as Layout;
    const { W, H } = this.L;
    const ch = this.chapter;
    this.toast = null;
    this.cameras.main.fadeIn(300, 0, 0, 0);
    this.add.image(0, 0, ch.background).setOrigin(0, 0).setAlpha(0.55);
    this.add.rectangle(0, 0, W, H, 0x07060a, 0.35).setOrigin(0, 0);
    audio.playLoop(`bgm_ch${ch.id}`);

    // 머리: 챕터 이름, 골드·주문서, 저장
    const top = this.L.battleTop + 10;
    this.add
      .text(30, top + 6, `${ch.id}장  ${ch.name}`, { fontFamily: FONT_SERIF, fontSize: '40px', color: '#d9cdea', stroke: '#000', strokeThickness: 6 })
      .setOrigin(0, 0);
    const mats = state.save.materials;
    this.add.text(30, top + 62, `골드 ${state.save.gold}    ${MATERIALS.enhance} ${mats.enhance}    물약 ${state.save.potions}`, {
      fontFamily: FONT,
      fontSize: '22px',
      color: '#e8c46a',
      stroke: '#000',
      strokeThickness: 3,
    });
    // 장 넘기기
    const go = (d: number) => {
      const to = ch.id + d;
      if (to < 1 || to > LAST_CHAPTER) return;
      if (!chapterOpen(to, state.save.progress.cleared)) return this.say(`${to - 1}장 필드보스를 쓰러뜨리면 열립니다`);
      this.scene.restart({ chapter: to });
    };
    if (ch.id > 1) makeButton(this, W - 330, top + 34, 70, 60, '◀', () => go(-1), { fontSize: 28 });
    if (ch.id < LAST_CHAPTER)
      makeButton(this, W - 245, top + 34, 70, 60, '▶', () => go(1), {
        fontSize: 28,
        stroke: chapterOpen(ch.id + 1, state.save.progress.cleared) ? 0xe8c46a : 0x2c2140,
      });
    makeButton(this, W - 80, top + 34, 130, 60, '저장', () => openSaveDialog(() => this.scene.restart()), { fontSize: 24 });

    this.drawPath(top + 180, H - 270);

    // 아래: 능력치 요약 + 장비 버튼
    const build = state.heroBuild();
    const s = build.stats;
    const ult = DEFAULT_CONFIG.ultimates[build.ultimate]?.name ?? build.ultimate;
    this.add
      .text(W / 2, H - 186, `공격 ${s.atk} · 마법 ${s.mag} · 방어 ${s.def} · 생명 ${s.maxHp} · 필살기 ${ult}`, {
        fontFamily: FONT,
        fontSize: '22px',
        color: COLORS.text,
        stroke: '#000',
        strokeThickness: 3,
      })
      .setOrigin(0.5);
    makeButton(this, W / 2, H - 110, W - 100, 96, `장비 · 가방  (${state.inv.bag.length}/${state.inv.bagSize})`, () => this.scene.start('Inventory'), {
      fontSize: 32,
    });
  }

  private isCleared(no: number) {
    return state.save.progress.cleared.includes(stageKey(this.chapter.id, no));
  }

  private isOpen(no: number) {
    return no === 1 || this.isCleared(no - 1);
  }

  /** 아래(1)에서 위(10)로 구불구불 올라가는 길 */
  private drawPath(yTop: number, yBottom: number) {
    const { W } = this.L;
    const stages = this.chapter.stages;
    const n = stages.length;
    const pos = stages.map((_, i) => ({
      x: W / 2 + Math.sin(i * 1.05) * W * 0.27,
      y: yBottom - ((yBottom - yTop) * i) / (n - 1),
    }));

    // 길
    const g = this.add.graphics();
    for (let i = 0; i < n - 1; i++) {
      const open = this.isOpen(i + 2);
      g.lineStyle(open ? 6 : 4, open ? 0x8a6ab0 : 0x2c2140, open ? 0.9 : 0.8);
      const a = pos[i];
      const b = pos[i + 1];
      const steps = 10;
      for (let k = 0; k < steps; k += 2) {
        g.lineBetween(a.x + ((b.x - a.x) * k) / steps, a.y + ((b.y - a.y) * k) / steps, a.x + ((b.x - a.x) * (k + 1)) / steps, a.y + ((b.y - a.y) * (k + 1)) / steps);
      }
    }

    // 야영지 (중간보스 다음)
    const campIdx = this.chapter.campAfter - 1;
    const cp = pos[campIdx];
    // 스테이지 이름이 붙는 쪽의 반대편 끝에
    const campX = cp.x < W / 2 ? W - 100 : 100;
    const campOpen = this.isCleared(this.chapter.campAfter);
    const tent = this.add.graphics({ x: campX, y: cp.y - 10 });
    tent.fillStyle(campOpen ? 0x6a4a2a : 0x2a2230, 1).fillTriangle(-40, 30, 0, -30, 40, 30);
    tent.fillStyle(0x07060a, 1).fillTriangle(-10, 30, 0, 4, 10, 30);
    if (campOpen) {
      const fire = this.add.image(campX + 52, cp.y + 14, 'spark').setTint(0xffa040).setScale(2.2).setBlendMode(Phaser.BlendModes.ADD);
      this.tweens.add({ targets: fire, scale: 2.8, alpha: 0.6, duration: 300, yoyo: true, repeat: -1 });
    }
    this.add
      .text(campX, cp.y + 34, campOpen ? '야영지' : '야영지 (잠김)', { fontFamily: FONT, fontSize: '22px', color: campOpen ? '#e8c46a' : '#6a5a80', stroke: '#000', strokeThickness: 3 })
      .setOrigin(0.5, 0);
    const campHit = this.add.zone(campX, cp.y, 120, 100).setInteractive({ useHandCursor: true });
    campHit.on('pointerup', () =>
      campOpen
        ? this.scene.start('Camp', { mode: 'camp', chapter: this.chapter.id })
        : this.say(`${this.chapter.id}-${this.chapter.campAfter}을(를) 깨면 열립니다`),
    );

    // 비밀상점 (가끔 나타나고, 떠나면 사라짐)
    if (state.save.secretShop) {
      // 야영지 반대편 가장자리 (스테이지 칸과 겹치지 않게)
      const sx = campX > W / 2 ? 90 : W - 90;
      const sy = pos[Math.min(n - 2, campIdx + 3)].y;
      const glowS = this.add.image(sx, sy, 'ring').setTint(0xb070ff).setScale(0.9).setBlendMode(Phaser.BlendModes.ADD);
      this.tweens.add({ targets: glowS, scale: 1.15, alpha: 0.3, duration: 700, yoyo: true, repeat: -1 });
      const hood = this.add.graphics({ x: sx, y: sy });
      hood.fillStyle(0x0a0610, 1).fillTriangle(-26, 34, 0, -34, 26, 34);
      hood.fillStyle(0xc8a0ff, 1).fillCircle(-6, -6, 3).fillCircle(6, -6, 3);
      this.add.text(sx, sy + 44, '비밀상점', { fontFamily: FONT, fontSize: '22px', color: '#c8a0ff', stroke: '#000', strokeThickness: 3 }).setOrigin(0.5, 0);
      const hit = this.add.zone(sx, sy, 120, 110).setInteractive({ useHandCursor: true });
      hit.on('pointerup', () => this.scene.start('Camp', { mode: 'secret', chapter: this.chapter.id }));
    }

    // 보물 상자 (미믹): after 스테이지를 깨면 나타나고, 한 번 열면 사라짐
    const chest = this.chapter.chest;
    if (chest && this.isCleared(chest.after) && !state.save.progress.cleared.includes(`${this.chapter.id}-chest`)) {
      const p = pos[chest.after - 1];
      const bx = campX > W / 2 ? 90 : W - 90;
      const by = p.y;
      const box = this.add.graphics({ x: bx, y: by });
      box.fillStyle(0x3a2414, 1).fillRect(-30, -10, 60, 40);
      box.fillStyle(0x4a2e18, 1).fillRect(-32, -28, 64, 20);
      box.lineStyle(3, 0xc8a050, 1).strokeRect(-30, -10, 60, 40).strokeRect(-32, -28, 64, 20);
      box.fillStyle(0xc8a050, 1).fillRect(-5, -12, 10, 12);
      this.tweens.add({ targets: box, angle: 4, duration: 180, yoyo: true, repeat: -1, repeatDelay: 1400 });
      this.add.text(bx, by + 38, '보물 상자?', { fontFamily: FONT, fontSize: '22px', color: '#e8c46a', stroke: '#000', strokeThickness: 3 }).setOrigin(0.5, 0);
      const hit = this.add.zone(bx, by, 120, 100).setInteractive({ useHandCursor: true });
      hit.on('pointerup', () => this.scene.start('Battle', { chapter: this.chapter.id, stage: chest.after, chest: true }));
    }

    // 스테이지 칸
    stages.forEach((st, i) => {
      const { x, y } = pos[i];
      const open = this.isOpen(st.no);
      const cleared = this.isCleared(st.no);
      const r = st.boss ? 48 : 38;
      const stroke = cleared ? 0xe8c46a : open ? 0xb08ae0 : 0x2c2140;
      const fill = st.boss ? 0x2a0e14 : 0x15101e;
      const node = this.add.container(x, y);
      const glow = this.add.image(0, 0, 'ring').setTint(st.boss ? 0xff4a4a : 0x9b5cff).setScale(r / 40).setAlpha(open && !cleared ? 0.8 : 0);
      const disc = this.add.circle(0, 0, r, fill, open ? 1 : 0.6).setStrokeStyle(4, stroke);
      node.add([glow, disc]);
      if (st.boss) node.add(this.add.image(0, -4, 'block_skull').setDisplaySize(r * 1.3, r * 1.3).setAlpha(open ? 1 : 0.35));
      else
        node.add(
          this.add
            .text(0, 0, String(st.no), { fontFamily: FONT_SERIF, fontSize: '34px', color: open ? '#ffffff' : '#4a3d5e' })
            .setOrigin(0.5),
        );
      if (cleared) node.add(this.add.text(r * 0.7, -r * 0.8, '✓', { fontFamily: FONT, fontSize: '28px', color: '#e8c46a', stroke: '#000', strokeThickness: 4 }).setOrigin(0.5));
      if (open && !cleared) this.tweens.add({ targets: glow, scale: (r / 40) * 1.25, alpha: 0.3, duration: 800, yoyo: true, repeat: -1 });

      const label = st.boss ? `${st.no}. ${st.boss === 'mid' ? '중간보스' : '필드보스'}` : st.name;
      this.add
        .text(x + (x < W / 2 ? r + 14 : -r - 14), y, label, {
          fontFamily: FONT,
          fontSize: '22px',
          color: st.boss ? '#ff8a8a' : open ? COLORS.text : '#4a3d5e',
          stroke: '#000',
          strokeThickness: 3,
        })
        .setOrigin(x < W / 2 ? 0 : 1, 0.5);

      node.setSize(r * 2 + 20, r * 2 + 20).setInteractive({ useHandCursor: true });
      node.on('pointerup', () => (open ? this.showStage(st) : this.say('앞 스테이지를 먼저 깨야 합니다')));
    });
  }

  private say(msg: string) {
    this.toast?.destroy();
    const t = this.add
      .text(this.L.W / 2, this.L.H * 0.5, msg, {
        fontFamily: FONT,
        fontSize: '28px',
        color: '#ffd9c0',
        backgroundColor: '#000000dd',
        padding: { x: 22, y: 14 },
        align: 'center',
        wordWrap: { width: this.L.W - 80 },
      })
      .setOrigin(0.5)
      .setDepth(300);
    this.toast = t;
    this.tweens.add({ targets: t, alpha: 0, delay: 1500, duration: 400, onComplete: () => t.destroy() });
  }

  /** 스테이지 정보 + 도전 */
  private showStage(st: StageDef) {
    const { W, H } = this.L;
    const ch = this.chapter;
    const objs: Phaser.GameObjects.GameObject[] = [];
    const close = () => objs.forEach((o) => o.destroy());
    objs.push(makeShade(this, 100));
    const pw = W - 80;
    const ph = 640;
    const px = 40;
    const py = (H - ph) / 2 - 40;
    objs.push(this.add.rectangle(px, py, pw, ph, 0x0f0b15, 0.98).setOrigin(0, 0).setStrokeStyle(3, st.boss ? 0xb34a5a : 0x6a5a88).setDepth(101));

    const t = (x: number, y: number, s: string, size: number, color: string, origin = 0) =>
      objs.push(
        this.add
          .text(x, y, s, { fontFamily: FONT, fontSize: `${size}px`, color, wordWrap: { width: pw - 60 }, lineSpacing: 6 })
          .setOrigin(origin, 0)
          .setDepth(102),
      );

    objs.push(
      this.add
        .text(W / 2, py + 30, `${ch.id}-${st.no}  ${st.name}`, { fontFamily: FONT_SERIF, fontSize: '40px', color: '#e6ddf2' })
        .setOrigin(0.5, 0)
        .setDepth(102),
    );
    if (st.boss) t(W / 2, py + 84, st.boss === 'mid' ? '중간보스 스테이지' : '필드보스 스테이지', 24, '#ff8a8a', 0.5);

    let y = py + 130;
    t(px + 30, y, '등장 몬스터', 22, '#8d7fa6');
    y += 34;
    const names = st.waves.map((k, i) => `${i + 1}. ${MONSTERS[k].name}${MONSTERS[k].boss ? ' ★' : ''}`).join('\n');
    t(px + 40, y, names, 28, '#ffffff');
    y += st.waves.length * 40 + 20;

    const notes = [
      st.timeLimit ? `제한 시간 ${DEFAULT_CONFIG.balance.timer.baseSeconds}초` : '튜토리얼 · 제한 시간 없음',
      `아이템 레벨 ${st.ilvl}`,
      `정예 몬스터(붉은 눈)가 ${Math.round(ch.eliteChance * 100)}% 확률로 나옵니다`,
    ];
    if (st.boss === 'mid') notes.push('보상: 레어·유니크 확정 + 강화 주문서');
    if (st.boss === 'field') notes.push(`보상: ${ch.name} 세트 아이템 확정 + 가끔 파괴 방지 주문서`);
    for (const k of new Set(st.waves)) {
      const tr = MONSTERS[k].traits;
      if (!tr) continue;
      const n = MONSTERS[k].name;
      if (tr.curseBlocks) notes.push(`${n}: 저주 블록 (터뜨릴 때까지 매 턴 피해)`);
      if (tr.chainBlocks) notes.push(`${n}: 사슬 블록 (움직일 수 없음)`);
      if (tr.poison) notes.push(`${n}: 매 턴 독 피해`);
      if (tr.timeReduce) notes.push(`${n}: 제한 시간 -${tr.timeReduce}초`);
      if (tr.chargeEvery) notes.push(`${n}: ${tr.chargeEvery}턴마다 필살기`);
      if (tr.copyStats) notes.push(`${n}: 내 능력치를 따라 함`);
      if (tr.shuffleEvery) notes.push(`${n}: 가끔 보드를 뒤섞음`);
    }
    if (this.isCleared(st.no)) notes.push('클리어함 — 다시 도전해서 파밍할 수 있습니다');
    t(px + 30, y, notes.map((n) => `• ${n}`).join('\n'), 24, '#c8b8e0');

    const by = py + ph - 70;
    objs.push(
      makeButton(this, W / 2 - 150, by, 260, 90, '도전', () => this.scene.start('Battle', { chapter: ch.id, stage: st.no }), {
        depth: 103,
        fontSize: 34,
        fill: 0x2a1418,
        stroke: 0xb34a5a,
      }),
    );
    objs.push(makeButton(this, W / 2 + 150, by, 260, 90, '닫기', close, { depth: 103, fontSize: 30 }));
  }
}
