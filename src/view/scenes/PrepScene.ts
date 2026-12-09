import Phaser from 'phaser';
import { audio } from '../../audio/AudioManager';
import { DEFAULT_CONFIG } from '../../core/config';
import { ENCOUNTERS } from '../../core/data';
import { state } from '../../game/state';
import { HeroView } from '../actors/HeroView';
import type { Layout } from '../layout';
import { COLORS, FONT, FONT_SERIF } from '../theme';
import { makeButton } from '../ui/widgets';
import { formatValue } from '../../core/items/defs';

/**
 * 전투 사이의 준비 화면 (임시: 4단계에서 챕터 지도로 바뀜).
 * 장비·가방 정리는 여기서만 할 수 있다 (스테이지 진행 중에는 불가).
 */
export class PrepScene extends Phaser.Scene {
  constructor() {
    super('Prep');
  }

  create(): void {
    const L = this.registry.get('layout') as Layout;
    const W = L.W;
    this.cameras.main.fadeIn(300, 0, 0, 0);
    this.add.image(0, 0, 'bg_ch1').setOrigin(0, 0);
    audio.playLoop('bgm_battle');

    this.add
      .text(W / 2, L.battleTop + 40, '야영 준비', { fontFamily: FONT_SERIF, fontSize: '48px', color: '#d9cdea', stroke: '#000', strokeThickness: 6 })
      .setOrigin(0.5);
    this.add
      .text(W / 2, L.battleTop + 88, '(4단계에서 챕터 지도로 바뀝니다)', { fontFamily: FONT, fontSize: '20px', color: COLORS.textDim })
      .setOrigin(0.5);

    const build = state.heroBuild();
    new HeroView(this, W / 2, L.groundY, build.look, 1.6);

    // 능력치 요약
    const s = build.stats;
    const ult = DEFAULT_CONFIG.ultimates[build.ultimate]?.name ?? build.ultimate;
    const lines = [
      `공격력 ${s.atk}    마법력 ${s.mag}    방어 ${s.def}`,
      `생명력 ${s.maxHp}    속도 ${s.speed}    치명타 ${formatValue(s.critChance, 'pct')}`,
      `필살기: ${ult}`,
    ];
    const y0 = L.battleBottom + 30;
    this.add.rectangle(W / 2, y0 + 70, W - 60, 170, 0x0f0b15, 0.92).setStrokeStyle(2, 0x2c2140);
    this.add
      .text(W / 2, y0 + 70, lines.join('\n'), { fontFamily: FONT, fontSize: '28px', color: COLORS.text, align: 'center', lineSpacing: 14 })
      .setOrigin(0.5);
    this.add
      .text(W / 2, y0 + 180, `골드 ${state.save.gold}`, { fontFamily: FONT, fontSize: '28px', color: '#e8c46a' })
      .setOrigin(0.5);

    const enc = ENCOUNTERS.ch1_test;
    const by = y0 + 290;
    makeButton(this, W / 2, by, W - 120, 110, `⚔  전투: ${enc.name}`, () => this.go('Battle'), { fontSize: 36, fill: 0x2a1418, stroke: 0xb34a5a });
    makeButton(this, W / 2, by + 140, W - 120, 96, `장비 · 가방  (${state.inv.bag.length}/${state.inv.bagSize})`, () => this.go('Inventory'), {
      fontSize: 32,
    });
    if (!state.canSave) {
      this.add
        .text(W / 2, by + 230, '이 브라우저에서는 저장할 수 없어 진행이 남지 않습니다', { fontFamily: FONT, fontSize: '20px', color: '#ff9a8a' })
        .setOrigin(0.5);
    }
  }

  private go(key: string) {
    this.cameras.main.fadeOut(250, 0, 0, 0);
    this.cameras.main.once('camerafadeoutcomplete', () => this.scene.start(key));
  }
}
