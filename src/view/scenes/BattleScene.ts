import Phaser from 'phaser';
import { audio } from '../../audio/AudioManager';
import { predictIntent } from '../../core/ai/ai';
import type { ChainEntry } from '../../core/chain';
import { Battle } from '../../core/combat/Battle';
import type { BattleEvent, EffectResult } from '../../core/combat/events';
import type { Participant } from '../../core/combat/participant';
import { ENCOUNTERS, makeHero, makeMonster, type EncounterDef } from '../../core/data';
import { AiSource, LocalSource, type ActionSource, type TurnAction } from '../../input/MoveSource';
import type { ActorView } from '../actors/ActorView';
import { HeroView } from '../actors/HeroView';
import { MonsterView } from '../actors/MonsterView';
import { BoardView } from '../BoardView';
import { CandleView } from '../CandleView';
import { ChainView } from '../ChainView';
import { Fx } from '../Fx';
import { HudView } from '../HudView';
import type { Layout } from '../layout';
import { BLOCK_COLORS, COLORS, FONT, FONT_SERIF, hex } from '../theme';
import { UltimateButton } from '../UltimateButton';
import { wait } from '../util';

/** 전투 한 판 (연전 포함). 규칙은 Battle, 이 씬은 사건을 재생하고 입력을 받는다 */
export class BattleScene extends Phaser.Scene {
  private L!: Layout;
  private encounter!: EncounterDef;
  private battle!: Battle;
  private fx!: Fx;
  private boardView!: BoardView;
  private chainView!: ChainView;
  private hud!: HudView;
  private candle!: CandleView;
  private ultButton!: UltimateButton;
  private readonly actors = new Map<string, ActorView>();
  private localSource!: ActionSource;
  private aiSource!: ActionSource;
  private alive = false;
  private combo = 0;
  private wave = 1;
  private comboText: Phaser.GameObjects.Text | null = null;

  constructor() {
    super('Battle');
  }

  create(): void {
    this.L = this.registry.get('layout') as Layout;
    const L = this.L;
    this.actors.clear();
    this.wave = 1;
    this.comboText = null;
    this.cameras.main.fadeIn(400, 0, 0, 0);
    this.add.image(0, 0, 'bg_ch1').setOrigin(0, 0);

    // TODO(4단계): 챕터 지도에서 고른 스테이지로 대체
    this.encounter = ENCOUNTERS.ch1_test;
    const monsters = this.encounter.waves.map((key, i) => makeMonster(key, i));
    this.battle = new Battle({
      seed: (Math.random() * 2 ** 31) >>> 0,
      participants: [makeHero(), monsters[0]],
      reserves: monsters.slice(1),
    });

    this.fx = new Fx(this);
    this.actors.set('hero', new HeroView(this, L.heroX, L.groundY));
    this.actors.set(monsters[0].id, new MonsterView(this, L.enemyX, L.groundY, monsters[0].visual));

    for (const [i, y] of [L.groundY - 20, L.groundY - 70].entries()) {
      const fog = this.add
        .image(i === 0 ? 0 : L.W, y, 'fog')
        .setScale(3, 1.4)
        .setAlpha(i === 0 ? 0.45 : 0.25)
        .setTint(0x8a7fa8)
        .setDepth(30);
      this.tweens.add({ targets: fog, x: i === 0 ? L.W : 0, duration: 16000 + i * 5000, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
    }

    const balance = this.battle.cfg.balance;
    this.hud = new HudView(this, L, this.battle.participants, balance.gauge.max);
    this.hud.setWave(1, this.encounter.waves.length);
    this.chainView = new ChainView(this, L, this.battle.cfg, this.fx);
    this.boardView = new BoardView(this, L, this.fx);
    this.boardView.build(this.battle.board);
    this.candle = new CandleView(this, L, balance.timer.heartbeatSeconds);
    this.candle.setUnlimited(!this.encounter.timeLimit);
    this.ultButton = new UltimateButton(this, L);

    // TODO(멀티): 참가자마다 controller 종류에 따라 Local / Ai / Remote 소스를 붙인다
    this.localSource = new LocalSource(() => this.waitLocalAction());
    this.aiSource = new AiSource((m) => this.boardView.showPick(m, balance.timing.aiPickMs));

    audio.playLoop('bgm_battle');
    this.alive = true;
    this.events.once('shutdown', () => {
      this.alive = false;
      this.tweens.timeScale = 1;
      this.time.timeScale = 1;
    });
    void this.runLoop();
  }

  private sourceFor(p: Participant): ActionSource {
    return p.controller === 'local' ? this.localSource : this.aiSource;
  }

  // ───────────────────────── 진행 ─────────────────────────

  private async runLoop(): Promise<void> {
    await wait(this, 500);
    await this.announceFirst();
    while (this.alive && !this.battle.winner) {
      await this.play(this.battle.beginTurn());
      const actor = this.battle.active;
      while (this.alive && !this.battle.winner) {
        const action = await this.sourceFor(actor).requestAction(this.battle, actor);
        if (!this.alive) return;
        if (action.kind === 'ultimate') {
          const ev = this.battle.useUltimate();
          if (ev) await this.play(ev);
          this.refreshIntent();
          continue; // 필살기는 턴을 소모하지 않음
        }
        if (action.kind === 'pass') {
          await this.play(this.battle.skipTurn());
          break;
        }
        const ev = this.battle.tryMove(action.move);
        if (!ev) {
          audio.play('sfx_invalid');
          await this.boardView.animateInvalid(this.battle.board, action.move);
          continue;
        }
        this.hud.setIntent(null);
        await this.play(ev);
        break;
      }
    }
  }

  /** 내 입력 대기: 블록 교환 / 필살기 버튼 / 시간 초과 중 먼저 오는 것 */
  private waitLocalAction(): Promise<TurnAction> {
    return new Promise((resolve) => {
      let done = false;
      const finish = (a: TurnAction) => {
        if (done) return;
        done = true;
        this.candle.pause();
        this.ultButton.hide();
        this.boardView.cancelInput();
        resolve(a);
      };
      void this.boardView.waitForMove().then((move) => finish({ kind: 'move', move }));
      const hero = this.battle.active;
      if (this.battle.canUseUltimate(hero)) {
        this.ultButton.show(this.battle.ultimateOf(hero).name, () => finish({ kind: 'ultimate' }));
      }
      if (this.encounter.timeLimit) {
        this.candle.run(
          () => finish({ kind: 'pass' }),
          () => audio.play('sfx_heartbeat'),
        );
      }
    });
  }

  private refreshIntent(): void {
    const me = this.battle.active;
    if (me.team !== 'player' || this.battle.winner) {
      this.hud.setIntent(null);
      return;
    }
    const enemy = this.battle.opponentsOf(me)[0];
    this.hud.setIntent(enemy ? predictIntent(this.battle, enemy) : null);
  }

  private async announceFirst(): Promise<void> {
    const first = this.battle.active;
    if (first.team === 'player') return;
    await this.banner(`${first.name}의 선공!`, 0xff9090, 40);
  }

  // ───────────────────────── 사건 재생 ─────────────────────────

  private async play(events: BattleEvent[]): Promise<void> {
    for (const e of events) {
      if (!this.alive) return;
      await this.playOne(e);
    }
  }

  private async playOne(e: BattleEvent): Promise<void> {
    switch (e.kind) {
      case 'turnStart': {
        this.combo = 0;
        this.hud.setActive(e.actor);
        const p = this.battle.get(e.actor);
        if (p.controller === 'local') {
          this.candle.reset(this.battle.cfg.balance.timer.baseSeconds * 1000);
          this.refreshIntent();
        } else {
          this.hud.setIntent(null);
        }
        if (e.extra) await this.banner('추가 턴!', 0xffd36a);
        else await this.banner(p.team === 'player' ? '나의 턴' : `${p.name}의 턴`, p.team === 'player' ? 0xcfe3ff : 0xff9090);
        break;
      }
      case 'shieldExpired':
        this.hud.setShield(e.target, 0);
        break;
      case 'swap':
        audio.play('sfx_swap');
        await this.boardView.animateSwap(e.move, e.ids);
        break;
      case 'cascade':
        for (const g of e.groups) {
          this.combo++;
          audio.play('sfx_match', { pitch: Math.min(this.combo - 1, 8) * 2 });
          this.boardView.clearGroup(g.group);
          this.chainView.setChain(g.chain, g.merges > 0);
          if (g.merges > 0) audio.play('sfx_merge', { pitch: g.chain[g.chain.length - 1].tier * 2 });
          if (this.combo >= 2) this.showCombo(this.combo);
          await wait(this, 180);
        }
        await wait(this, 60);
        await this.boardView.collapse(e.falls, e.spawns);
        break;
      case 'shuffle':
        await this.banner('둘 곳이 없어 보드를 섞습니다', 0xb9a9d6, 32);
        await this.boardView.reshuffle(e.cells);
        break;
      case 'chainStart':
        await wait(this, e.chain.length ? 250 : 0);
        break;
      case 'action':
        await this.playAction(e);
        break;
      case 'chainEnd':
        this.chainView.clear();
        await wait(this, 200);
        break;
      case 'ultimate':
        await this.playUltimate(e);
        break;
      case 'ultimateHit':
        await this.playUltimateHit(e);
        break;
      case 'death':
        audio.play('sfx_death');
        await this.actors.get(e.target)?.die();
        break;
      case 'enemyEnter':
        await this.playEnemyEnter(e);
        break;
      case 'timeout':
        audio.play('sfx_timeout');
        await this.banner('시간 초과', 0xff9090);
        break;
      case 'extraTurn':
        break;
      case 'turnEnd':
        break;
      case 'battleEnd':
        await this.showResult(e.winner === 'player');
        break;
    }
  }

  private async playAction(e: Extract<BattleEvent, { kind: 'action' }>): Promise<void> {
    const view = this.actors.get(e.actor)!;
    const actor = this.battle.get(e.actor);
    const effect = this.battle.cfg.blocks[e.entry.type].effect;
    const tier = e.entry.tier;
    const color = BLOCK_COLORS[e.entry.type];
    const target = e.results[0] ? this.actors.get(e.results[0].target) : undefined;
    const dir = actor.team === 'player' ? 1 : -1;

    this.chainView.highlight(e.index);
    const nameColor = tier >= 4 ? 0xffc640 : tier >= 3 ? 0xd9a8ff : tier >= 2 ? 0xffffff : 0xb8acd0;
    if (tier >= 4) {
      // 4단계(처형 등): 이름을 크게 띄우고 잠깐 숨을 고른다
      this.fx.vignette(0x8a0a0a, 900);
      await this.banner(`${e.name}!`, nameColor, 64);
    } else {
      this.fx.floatText(view.homeX, view.topY - 10, tier >= 2 ? `${e.name}!` : e.name, nameColor, 24 + tier * 6);
    }

    switch (effect) {
      case 'physical':
        audio.play('sfx_slash');
        await view.attack('physical', target?.homeX ?? view.homeX + dir * 300, tier);
        break;
      case 'magic':
        audio.play('sfx_magic');
        await view.attack('magic', target?.homeX ?? view.homeX + dir * 300, tier);
        if (target) await this.fx.projectile(view.homeX + dir * 60, view.centerY - 40, target.homeX, target.centerY, color, 0.7 + tier * 0.3);
        break;
      case 'shield':
        audio.play('sfx_shield');
        this.fx.ring(view.homeX, view.centerY, color, 1.4 + tier * 0.4);
        await view.guard();
        break;
      case 'heal':
        audio.play('sfx_heal');
        this.fx.rising(view.homeX, view.centerY, color, 12 + tier * 8);
        await view.drink();
        break;
      case 'gauge':
        audio.play('sfx_gauge');
        this.fx.rising(view.homeX, view.centerY, COLORS.gauge, 10 + tier * 6);
        await wait(this, 200);
        break;
    }

    for (const r of e.results) this.applyResult(r, e.entry);
    this.chainView.consume(e.index);
    await wait(this, 280 + (tier >= 3 ? 150 : 0));
  }

  private async playUltimate(e: Extract<BattleEvent, { kind: 'ultimate' }>): Promise<void> {
    const view = this.actors.get(e.actor)!;
    const actor = this.battle.get(e.actor);
    const mine = actor.team === 'player';
    const color = mine ? 0xffc640 : 0xff4a3a;
    this.hud.setGauge(e.actor, 0);
    audio.play('sfx_ultimate');

    // 컷인: 화면이 어두워지고 필살기 이름이 크게
    const L = this.L;
    const shade = this.add.rectangle(0, 0, L.W, L.H, 0x000000, 0.6).setOrigin(0, 0).setDepth(74).setAlpha(0);
    this.tweens.add({ targets: shade, alpha: 1, duration: 200 });
    const title = this.add
      .text(mine ? -200 : L.W + 200, L.battleTop + (L.groundY - L.battleTop) * 0.4, e.name, {
        fontFamily: FONT_SERIF,
        fontSize: '72px',
        color: hex(color),
        stroke: '#000',
        strokeThickness: 10,
      })
      .setOrigin(0.5)
      .setDepth(76);
    await Promise.all([
      new Promise<void>((r) => this.tweens.add({ targets: title, x: L.W / 2, duration: 320, ease: 'Back.out', onComplete: () => r() })),
      view.charge(),
    ]);
    this.fx.vignette(color, 900);
    await wait(this, 350);
    this.tweens.add({ targets: [shade, title], alpha: 0, duration: 250, onComplete: () => (shade.destroy(), title.destroy()) });
  }

  private async playUltimateHit(e: Extract<BattleEvent, { kind: 'ultimateHit' }>): Promise<void> {
    const view = this.actors.get(e.actor)!;
    const r = e.result;
    if (r.kind === 'damage') {
      const target = this.actors.get(r.target);
      audio.play('sfx_slash');
      await view.attack('physical', target?.homeX ?? view.homeX, 4);
    } else if (r.kind === 'shield') {
      audio.play('sfx_shield');
      this.fx.ring(view.homeX, view.centerY, COLORS.shield, 3);
      await view.guard();
    } else if (r.kind === 'heal') {
      audio.play('sfx_heal');
      this.fx.rising(view.homeX, view.centerY, 0x4fc26b, 30);
    }
    // 필살기 타격은 4단계(처형)급 연출
    this.applyResult(r, { type: 'sword', tier: 4 });
    await wait(this, 450);
  }

  private async playEnemyEnter(e: Extract<BattleEvent, { kind: 'enemyEnter' }>): Promise<void> {
    const p = this.battle.get(e.id);
    this.wave++;
    this.actors.get(e.replaced)?.container.destroy();
    this.actors.delete(e.replaced);
    const view = new MonsterView(this, this.L.enemyX, this.L.groundY, p.visual);
    this.actors.set(p.id, view);
    this.hud.replace(e.replaced, p);
    this.hud.setWave(this.wave, this.encounter.waves.length);
    audio.play('sfx_enter');
    await view.enter();
    // 오버킬 이월로 남은 공격이 바로 이어질 수 있으니 짧게만 보여준다
    this.fx.floatText(view.homeX, view.topY, p.name, 0xff9090, 30);
    this.refreshIntent();
  }

  private applyResult(r: EffectResult, entry: ChainEntry): void {
    const view = this.actors.get(r.target);
    if (!view) return;
    const tier = entry.tier;
    switch (r.kind) {
      case 'damage': {
        view.hurt();
        audio.play(tier >= 4 ? 'sfx_execute' : 'sfx_hit');
        if (entry.type === 'sword') this.fx.slash(view.homeX, view.centerY, 0xffe8e8, 0.8 + tier * 0.25);
        this.fx.burst(view.homeX, view.centerY, BLOCK_COLORS[entry.type], 10 + tier * 8);
        this.fx.shake(0.003 + tier * 0.003, 90 + tier * 40);
        if (tier >= 4) {
          // 처형: 화면이 멈칫 + 번쩍 + 확대
          this.fx.hitstop(240);
          this.fx.flash(0xffffff, 180);
          this.fx.punch(1.1, 400);
        } else if (tier === 3) {
          this.fx.hitstop(80);
        }
        const jitter = Phaser.Math.Between(-30, 30);
        const big = tier >= 4 ? 70 : r.crit ? 56 : 44;
        this.fx.floatText(view.homeX + jitter, view.topY + 50, r.crit ? `${r.amount}!` : String(r.amount), r.crit || tier >= 4 ? 0xffd040 : 0xffffff, big);
        if (r.absorbed > 0) this.fx.floatText(view.homeX - 60, view.topY + 100, `막음 ${r.absorbed}`, COLORS.shield, 24);
        this.hud.setHp(r.target, r.hp);
        this.hud.setShield(r.target, r.shield);
        if (r.lifesteal && r.lifesteal.amount > 0) {
          const a = this.actors.get(r.lifesteal.actor);
          if (a) this.fx.floatText(a.homeX, a.topY + 50, `+${r.lifesteal.amount}`, 0x4fc26b, 32);
          this.hud.setHp(r.lifesteal.actor, r.lifesteal.hp);
        }
        break;
      }
      case 'shield':
        this.hud.setShield(r.target, r.shield);
        this.fx.floatText(view.homeX, view.topY + 50, `+${r.amount}`, COLORS.shield, 36);
        break;
      case 'heal':
        this.hud.setHp(r.target, r.hp);
        this.fx.floatText(view.homeX, view.topY + 50, `+${r.amount}`, 0x4fc26b, 36);
        break;
      case 'gauge':
        this.hud.setGauge(r.target, r.gauge);
        if (r.amount > 0) this.fx.floatText(view.homeX, view.topY + 50, `☠+${r.amount}`, COLORS.gauge, 30);
        break;
    }
  }

  // ───────────────────────── 화면 요소 ─────────────────────────

  /** 연쇄 횟수: 하나의 글자를 갱신 (겹쳐 쌓이지 않게) */
  private showCombo(n: number): void {
    this.comboText?.destroy();
    const t = this.add
      .text(this.L.W - 30, this.L.battleBottom - 34, `${n} 연쇄`, {
        fontFamily: FONT_SERIF,
        fontSize: `${30 + Math.min(n, 8) * 3}px`,
        color: '#ffd36a',
        stroke: '#000',
        strokeThickness: 6,
      })
      .setOrigin(1, 0.5)
      .setDepth(60)
      .setScale(1.4);
    this.comboText = t;
    this.tweens.add({ targets: t, scale: 1, duration: 160, ease: 'Back.out' });
    this.tweens.add({ targets: t, alpha: 0, duration: 400, delay: 900, onComplete: () => t.destroy() });
  }

  private async banner(text: string, color: number, size = 46): Promise<void> {
    const L = this.L;
    const y = L.battleTop + (L.groundY - L.battleTop) * 0.45;
    const t = this.add
      .text(L.W / 2, y, text, { fontFamily: FONT_SERIF, fontSize: `${size}px`, color: hex(color), stroke: '#000', strokeThickness: 7 })
      .setOrigin(0.5)
      .setDepth(70)
      .setAlpha(0)
      .setScale(1.3);
    this.tweens.add({ targets: t, alpha: 1, scale: 1, duration: 180, ease: 'Quad.out' });
    this.tweens.add({ targets: t, alpha: 0, duration: 220, delay: 520, onComplete: () => t.destroy() });
    await wait(this, 600);
  }

  private async showResult(win: boolean): Promise<void> {
    const L = this.L;
    this.candle.pause();
    this.ultButton.hide();
    this.hud.setIntent(null);
    audio.play(win ? 'sfx_win' : 'sfx_lose');
    await wait(this, 500);
    const shade = this.add.rectangle(0, 0, L.W, L.H, 0x000000, 0.7).setOrigin(0, 0).setDepth(100).setAlpha(0).setInteractive();
    this.tweens.add({ targets: shade, alpha: 1, duration: 400 });
    this.add
      .text(L.W / 2, L.H * 0.38, win ? '승리' : '패배', {
        fontFamily: FONT_SERIF,
        fontSize: '92px',
        color: win ? '#e8c46a' : '#c23a3a',
        stroke: '#000',
        strokeThickness: 10,
      })
      .setOrigin(0.5)
      .setDepth(101);
    this.add
      .text(L.W / 2, L.H * 0.38 + 80, `${this.encounter.name} · ${this.battle.turn}턴`, { fontFamily: FONT, fontSize: '24px', color: COLORS.textDim })
      .setOrigin(0.5)
      .setDepth(101);

    const btn = this.add
      .rectangle(L.W / 2, L.H * 0.58, 300, 80, 0x1d1626)
      .setStrokeStyle(2, 0x6a5a88)
      .setDepth(101)
      .setInteractive({ useHandCursor: true });
    this.add
      .text(L.W / 2, L.H * 0.58, '다시 싸우기', { fontFamily: FONT, fontSize: '30px', color: COLORS.text })
      .setOrigin(0.5)
      .setDepth(102);
    btn.once('pointerup', () => this.scene.restart());
  }
}
