import Phaser from 'phaser';
import { audio } from '../../audio/AudioManager';
import { predictIntent } from '../../core/ai/ai';
import type { ChainEntry } from '../../core/chain';
import { Battle } from '../../core/combat/Battle';
import type { BattleEvent, EffectResult } from '../../core/combat/events';
import type { Participant } from '../../core/combat/participant';
import { CHAPTERS, LAST_CHAPTER, MONSTERS, makeHero, makeMonster, stageKey, type EncounterDef } from '../../core/data';
import type { DropRank } from '../../core/items/loot';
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
import { PotionButton, UltimateButton } from '../UltimateButton';
import { SHOP, secretStock } from '../../core/economy';
import { playUltimateCutIn } from '../UltimateCutIn';
import { wait } from '../util';
import { Rng } from '../../core/rng';
import { decideRecipient, grant, rollDrop, type Drop, type GrantResult } from '../../core/items/loot';
import { state } from '../../game/state';
import { showLoot } from '../ui/LootModal';
import { makeButton } from '../ui/widgets';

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
  private potionButton!: PotionButton;
  private readonly actors = new Map<string, ActorView>();
  private localSource!: ActionSource;
  private aiSource!: ActionSource;
  private alive = false;
  private combo = 0;
  private wave = 1;
  private comboText: Phaser.GameObjects.Text | null = null;
  private heroView!: HeroView;
  /** 참가자 id → 몬스터 키 (드랍표용) */
  private monsterKeys = new Map<string, string>();
  private lootRng!: Rng;
  /** 쓰러뜨린 몬스터의 드랍: 퍼즐 타이머가 돌지 않을 때 한꺼번에 보여준다 */
  private pendingDrops: { drop: Drop; result: GrantResult }[] = [];
  private goldEarned = 0;
  private chapterNo = 1;
  private stageNo = 1;
  /** 보물 상자(미믹) 전투 */
  private chest = false;
  /** 소환수 머리 위의 작은 체력바 */
  private readonly miniBars = new Map<string, { bar: Phaser.GameObjects.Rectangle; box: Phaser.GameObjects.Container; maxHp: number }>();

  constructor() {
    super('Battle');
  }

  init(data: { chapter?: number; stage?: number; chest?: boolean }): void {
    this.chapterNo = data.chapter ?? 1;
    this.stageNo = data.stage ?? 1;
    this.chest = !!data.chest && !!CHAPTERS[this.chapterNo].chest;
  }

  create(): void {
    this.L = this.registry.get('layout') as Layout;
    const L = this.L;
    this.actors.clear();
    this.miniBars.clear();
    this.wave = 1;
    this.comboText = null;
    this.cameras.main.fadeIn(400, 0, 0, 0);
    const chapter = CHAPTERS[this.chapterNo];
    const base = chapter.stages[(this.chest ? chapter.chest!.after : this.stageNo) - 1];
    // 보물 상자: 그 자리 스테이지 기준으로 미믹 한 마리, 드랍은 더 좋게
    const stage = this.chest ? { ...base, name: '보물 상자', waves: [chapter.chest!.monster], ilvl: base.ilvl + 2, boss: undefined } : base;
    this.add.image(0, 0, chapter.background).setOrigin(0, 0);

    this.encounter = {
      name: `${chapter.id}-${stage.no} ${stage.name}`,
      timeLimit: stage.timeLimit,
      ilvl: stage.ilvl,
      waves: stage.waves,
    };
    const seed = state.nextSeed();
    this.lootRng = Rng.derive(seed, 'loot');
    // 정예 여부도 시드로 정해서 같은 시드면 같은 구성
    const eliteRng = Rng.derive(seed, 'elite');
    const monsters = stage.waves.map((key, i) =>
      makeMonster(key, i, { scale: stage.scale, elite: !MONSTERS[key].boss && eliteRng.chance(chapter.eliteChance) }),
    );
    this.monsterKeys = new Map(monsters.map((m, i) => [m.id, stage.waves[i]]));
    this.goldEarned = 0;
    this.pendingDrops = [];
    const build = state.heroBuild();
    this.battle = new Battle({
      seed,
      participants: [makeHero(build), monsters[0]],
      reserves: monsters.slice(1),
      summon: (key, id) => {
        this.monsterKeys.set(id, key);
        return makeMonster(key, 0, { id, scale: stage.scale, atkScale: stage.atkScale });
      },
    });

    this.fx = new Fx(this);
    this.heroView = new HeroView(this, L.heroX, L.groundY, build.look);
    this.actors.set('hero', this.heroView);
    this.actors.set(monsters[0].id, this.makeMonsterView(monsters[0]));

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
    this.potionButton = new PotionButton(this, L);
    this.potionButton.setCount(state.save.potions);

    // TODO(멀티): 참가자마다 controller 종류에 따라 Local / Ai / Remote 소스를 붙인다
    this.localSource = new LocalSource(() => this.waitLocalAction());
    this.aiSource = new AiSource((m) => this.boardView.showPick(m, balance.timing.aiPickMs));

    audio.playLoop(stage.boss ? 'bgm_boss' : `bgm_ch${this.chapterNo}`);
    this.alive = true;
    this.events.once('shutdown', () => {
      this.alive = false;
      this.tweens.timeScale = 1;
      this.time.timeScale = 1;
    });
    void this.runLoop();
  }

  /** 보스는 크게, 정예는 붉은 눈 */
  private makeMonsterView(p: Participant, x = this.L.enemyX, scale?: number): MonsterView {
    const boss = p.tags.includes('boss-mid') || p.tags.includes('boss-field');
    return new MonsterView(this, x, this.L.groundY, p.visual, { scale: scale ?? (boss ? 1.3 : 1.25), elite: p.tags.includes('elite') });
  }

  private rankOf(p: Participant): DropRank {
    if (p.tags.includes('boss-field')) return 'field';
    if (this.chest) return 'mid';
    if (p.tags.includes('boss-mid')) return 'mid';
    return p.tags.includes('elite') ? 'elite' : 'normal';
  }

  private sourceFor(p: Participant): ActionSource {
    return p.controller === 'local' ? this.localSource : this.aiSource;
  }

  // ───────────────────────── 진행 ─────────────────────────

  private async runLoop(): Promise<void> {
    await wait(this, 500);
    await this.announceFirst();
    while (this.alive && !this.battle.winner) {
      const start = this.battle.beginTurn();
      await this.play(start);
      await this.flushLoot();
      // 기절 등으로 이미 턴이 넘어갔으면 다음 턴으로
      if (start.some((e) => e.kind === 'turnEnd')) continue;
      const actor = this.battle.active;
      while (this.alive && !this.battle.winner) {
        const action = await this.sourceFor(actor).requestAction(this.battle, actor);
        if (!this.alive) return;
        if (action.kind === 'ultimate') {
          const ev = this.battle.useUltimate();
          if (ev) await this.play(ev);
          await this.flushLoot();
          this.refreshIntent();
          continue; // 필살기는 턴을 소모하지 않음
        }
        if (action.kind === 'potion') {
          const ev = this.battle.usePotion(SHOP.potion.healPct);
          if (ev) {
            state.save.potions--;
            state.persist();
            await this.play(ev);
          }
          continue; // 물약도 턴을 소모하지 않음
        }
        if (action.kind === 'pass') {
          await this.play(this.battle.skipTurn());
          break;
        }
        const secondsLeft = actor.controller === 'local' && this.encounter.timeLimit ? Math.floor(this.candle.remaining / 1000) : 0;
        const ev = this.battle.tryMove(action.move, { secondsLeft });
        if (!ev) {
          audio.play('sfx_invalid');
          await this.boardView.animateInvalid(this.battle.board, action.move);
          continue;
        }
        this.hud.setIntent(null);
        await this.play(ev);
        await this.flushLoot();
        break;
      }
    }
  }

  /** 몬스터가 쓰러질 때: 굴리기 → 획득자 결정 → 지급 (화면은 나중에) */
  private queueDrop(monsterId: string): void {
    const key = this.monsterKeys.get(monsterId);
    const p = this.battle.get(monsterId);
    if (!key || p.tags.includes('summon')) return; // 소환수는 드랍 없음
    const drop = rollDrop(this.lootRng, key, p.name, this.encounter.ilvl, this.chapterNo, this.battle.cfg.balance.items, this.rankOf(p));
    const recipient = decideRecipient(drop, ['hero'], this.lootRng);
    void recipient; // TODO(멀티): 받은 사람에 따라 지급 대상이 달라짐
    const result = grant(state.inv, state.save, drop);
    this.goldEarned += drop.gold;
    state.persist();
    this.pendingDrops.push({ drop, result });
  }

  /** 쌓인 전리품 화면을 차례로 보여준다 (퍼즐 타이머가 멈춘 상태에서만 호출) */
  private async flushLoot(): Promise<void> {
    while (this.alive && this.pendingDrops.length) {
      const { drop, result } = this.pendingDrops.shift()!;
      if (!drop.item) continue;
      await showLoot(this, drop, result, state.inv);
      state.persist();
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
        this.potionButton.setEnabled(false);
        this.boardView.cancelInput();
        resolve(a);
      };
      void this.boardView.waitForMove().then((move) => finish({ kind: 'move', move }));
      const hero = this.battle.active;
      if (this.battle.canUseUltimate(hero)) {
        this.ultButton.show(this.battle.ultimateOf(hero).name, () => finish({ kind: 'ultimate' }));
      }
      this.potionButton.setCount(state.save.potions);
      if (state.save.potions > 0 && this.battle.canUsePotion(hero)) {
        this.potionButton.setEnabled(true, () => finish({ kind: 'potion' }));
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
    await this.banner(this.encounter.name, 0xd9cdea, 40);
    if (!this.encounter.timeLimit) await this.banner('튜토리얼 · 제한 시간 없음', 0xb9a9d6, 30);
    const enemy = this.battle.opponentsOf(this.battle.get('hero'))[0];
    if (enemy) await this.announceEnemy(enemy);
    const first = this.battle.active;
    if (first.team === 'player') return;
    await this.banner(`${first.name}의 선공!`, 0xff9090, 40);
  }

  /** 보스·정예 등장 알림 */
  private async announceEnemy(p: Participant): Promise<void> {
    if (p.tags.includes('boss-mid') || p.tags.includes('boss-field')) {
      audio.play('sfx_ultimate');
      this.fx.vignette(0x8a0a0a, 1200);
      this.fx.shake(0.01, 300);
      await this.banner(`${p.tags.includes('boss-mid') ? '중간보스' : '필드보스'}  ${p.name}`, 0xff6a5a, 48);
    } else if (p.tags.includes('elite')) {
      await this.banner(`붉은 눈의 ${p.name}!`, 0xff6a5a, 40);
    }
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
        // 내 턴이 시작되면 패링이 풀린다
        this.hud.setStatuses(e.actor, this.battle.get(e.actor).statuses, this.battle.get(e.actor).parry);
        const p = this.battle.get(e.actor);
        if (p.controller === 'local') {
          // 투구 옵션 "촛불 심지"만큼 제한 시간이 늘어난다
          // 종지기·간수장 같은 보스가 있으면 줄어든다
          const special = this.battle.cfg.balance.special;
          const secs = Math.max(special.minTimeSeconds, this.battle.cfg.balance.timer.baseSeconds + p.mods.extraTime - this.battle.timeReduction());
          this.candle.reset(secs * 1000);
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
        if (this.battle.get(e.target).team === 'enemy') this.queueDrop(e.target);
        await this.actors.get(e.target)?.die();
        break;
      case 'bonus':
        await this.playBonus(e);
        break;
      case 'potion': {
        const view = this.actors.get(e.actor)!;
        audio.play('sfx_heal');
        this.fx.rising(view.homeX, view.centerY, 0x4fc26b, 30);
        await view.drink();
        this.applyResult(e.result, { type: 'potion', tier: 2 });
        this.potionButton.setCount(state.save.potions);
        await wait(this, 300);
        break;
      }
      case 'status': {
        const view = this.actors.get(e.target);
        const label = { stun: '기절!', weaken: `약화 -${Math.round(e.value * 100)}%`, reflect: '반사 준비' }[e.status];
        if (view) {
          this.fx.floatText(view.homeX, view.topY + 20, label, 0xd0a8ff, 36);
          this.fx.ring(view.homeX, view.centerY, 0x9b5cff, 2);
        }
        this.hud.setStatuses(e.target, this.battle.get(e.target).statuses, this.battle.get(e.target).parry);
        await wait(this, 350);
        break;
      }
      case 'statusEnd':
        this.hud.setStatuses(e.target, this.battle.get(e.target).statuses, this.battle.get(e.target).parry);
        break;
      case 'stunned':
        await this.banner(`${this.battle.get(e.actor).name} 기절!`, 0xd0a8ff, 40);
        break;
      case 'convert':
        this.fx.flash(BLOCK_COLORS[e.to], 200);
        await this.boardView.reshuffle(e.cells);
        break;
      case 'enemyEnter':
        await this.playEnemyEnter(e);
        break;
      case 'summon':
        await this.playSummon(e);
        break;
      case 'dot': {
        const view = this.actors.get(e.target);
        if (view) {
          const color = e.source === 'poison' ? 0x7aff5a : 0xb04aff;
          view.hurt();
          this.fx.burst(view.homeX, view.centerY, color, 12, 'spark', { speed: [40, 160], gravity: -120, life: 600 });
          this.fx.floatText(view.homeX, view.topY + 50, `${e.source === 'poison' ? '독' : '저주'} -${e.amount}`, color, 34);
        }
        audio.play('sfx_hit');
        this.hud.setHp(e.target, e.hp);
        this.hud.setShield(e.target, e.shield);
        this.updateMiniBar(e.target, e.hp);
        await wait(this, 420);
        break;
      }
      case 'blockMod': {
        const curse = e.changes.some((ch) => ch.mod === 'curse');
        const chain = e.changes.some((ch) => ch.mod === 'chain');
        audio.play('sfx_magic');
        await this.boardView.applyMods(e.changes);
        if (curse) this.fx.floatText(this.L.W / 2, this.L.boardY - 10, '저주 블록! (터뜨릴 때까지 매 턴 피해)', 0xd0a0ff, 24);
        if (chain) this.fx.floatText(this.L.W / 2, this.L.boardY + 24, '사슬 블록! (움직일 수 없음)', 0xc8c8e0, 24);
        await wait(this, 300);
        break;
      }
      case 'charge': {
        const view = this.actors.get(e.actor);
        this.hud.setGauge(e.actor, this.battle.get(e.actor).gauge);
        this.fx.vignette(0x8a0a0a, 900);
        if (view instanceof MonsterView) await view.charge();
        await this.banner(`${this.battle.get(e.actor).name}이(가) 힘을 모은다!`, 0xff6a5a, 36);
        break;
      }
      case 'echoHeld': {
        const view = this.actors.get(e.actor);
        if (view) this.fx.floatText(view.homeX, view.topY - 10, `잔향: ${e.name} → 다음 턴`, 0xc8b0ff, 26);
        await wait(this, 300);
        break;
      }
      case 'arrange':
        this.fx.flash(0xffe6a0, 200);
        await this.banner('운명이 정렬된다', 0xffe6a0, 36);
        await this.boardView.reshuffle(e.cells);
        break;
      case 'scramble':
        this.fx.shake(0.008, 300);
        await this.banner('보드가 뒤틀린다!', 0xd0a0ff, 36);
        await this.boardView.reshuffle(e.cells);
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
        await this.flushLoot();
        await this.showResult(e.winner === 'player');
        break;
    }
  }

  /** 장비 옵션·유니크 효과: 이름을 띄우고 결과를 반영 */
  private async playBonus(e: Extract<BattleEvent, { kind: 'bonus' }>): Promise<void> {
    const src = this.actors.get(e.actor);
    if (src) this.fx.floatText(src.homeX, src.topY - 40, e.name, 0xcfb8ff, 26);
    for (const r of e.results) {
      if (r.kind === 'damage') {
        const t = this.actors.get(r.target);
        if (t) this.fx.slash(t.homeX, t.centerY, 0xcfb8ff, 0.7);
      }
      this.applyResult(r, { type: r.kind === 'gauge' ? 'skull' : r.kind === 'shield' ? 'shield' : 'magic', tier: 1 });
    }
    await wait(this, 300);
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
    const nameColor = tier >= 3 ? 0xffc640 : tier >= 3 ? 0xd9a8ff : tier >= 2 ? 0xffffff : 0xb8acd0;
    if (tier >= 3) {
      // 최고 단계(처형 등): 이름을 크게 띄우고 잠깐 숨을 고른다
      this.fx.vignette(0x8a0a0a, 900);
      await this.banner(`${e.name}!`, nameColor, 64);
    } else {
      this.fx.floatText(view.homeX, view.topY - 10, tier >= 2 ? `${e.name}!` : e.name, nameColor, 24 + tier * 6);
    }

    switch (effect) {
      case 'physical':
        await this.physicalStrike(view, target, tier, dir);
        break;
      case 'magic':
        await this.castSpell(view, target, tier, dir, color);
        break;
      case 'parry':
        // 칼날이 부딪혀 불꽃이 튀는 느낌
        audio.play('sfx_shield');
        this.fx.burst(view.homeX + 40 * dir, view.centerY - 20, 0xd8e4ff, 6 + tier * 6, 'spark', { speed: [120, 360], gravity: 500, life: 450 });
        this.fx.slash(view.homeX + 40 * dir, view.centerY - 20, color, 0.6 + tier * 0.2);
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

  /**
   * 물리 공격 연출: 주인공은 무기 종류 × 단계마다 모션이 다르고, 타격마다 베기 자국이 남는다.
   * 몬스터는 기존 돌진 공격.
   */
  private async physicalStrike(view: ActorView, target: ActorView | undefined, tier: number, dir: number): Promise<void> {
    const tx = target?.homeX ?? view.homeX + dir * 300;
    if (view !== this.heroView || !target) {
      audio.play('sfx_slash');
      await view.attack('physical', tx, tier);
      return;
    }
    const style = this.heroView.physicalStyle;
    if (style === 'bow') {
      // 활: 1 한 발 / 2 세 발 / 3+ 힘을 모은 관통 사격
      await this.heroView.attack('physical', tx, tier);
      const from = this.heroView.bowPoint;
      if (tier >= 3) {
        audio.play('sfx_magic');
        await this.fx.arrow(from.x, from.y, target.homeX, target.centerY, { charged: true, color: tier >= 3 ? 0xff3a2a : 0xc8d8ff });
        this.fx.shake(0.012, 200);
      } else {
        const n = tier === 2 ? 3 : 1;
        const shots: Promise<void>[] = [];
        for (let i = 0; i < n; i++) {
          this.time.delayedCall(i * 90, () => audio.play('sfx_slash'));
          shots.push(
            new Promise((r) =>
              this.time.delayedCall(i * 90, () => void this.fx.arrow(from.x, from.y + (i - 1) * 6, target.homeX, target.centerY + (i - 1) * 24).then(r)),
            ),
          );
        }
        await Promise.all(shots);
      }
      return;
    }
    // 근접: 타격 순간마다 베기 자국 (단계가 높을수록 크게, 방향을 번갈아)
    audio.play('sfx_slash');
    await this.heroView.attack('physical', tx, tier, (n) => {
      if (n > 0) audio.play('sfx_slash');
      const flip = n % 2 === 1;
      this.fx.slash(target.homeX + (flip ? 10 : -10), target.centerY + (flip ? -20 : 10), 0xffe8e8, 0.8 + tier * 0.25);
      if (flip) this.fx.slash(target.homeX, target.centerY, 0xd8c8ff, 0.7 + tier * 0.2);
      if (style === 'slam') {
        // 양손무기: 땅이 울린다 (3단계 이상은 크게 갈라짐)
        this.fx.ring(target.homeX, this.L.groundY - 10, 0xd8c8b0, 2 + tier * 0.5);
        this.fx.burst(target.homeX, this.L.groundY - 4, 0x3a2a24, 14 + tier * 8, 'shard', { speed: [120, 420], gravity: 900 });
        this.fx.shake(0.008 + tier * 0.003, 160);
      }
    });
  }

  /** 마법 연출: 1 마력탄 / 2 땅에서 솟는 가시 / 3+ 하늘에서 떨어지는 운석 */
  private async castSpell(view: ActorView, target: ActorView | undefined, tier: number, dir: number, color: number): Promise<void> {
    audio.play('sfx_magic');
    await view.attack('magic', target?.homeX ?? view.homeX + dir * 300, tier);
    if (!target) return;
    if (tier >= 3) {
      if (tier >= 3) this.fx.vignette(0x2a0618, 1200, 0.9);
      await this.fx.meteor(target.homeX, this.L.groundY, color, tier >= 3 ? 1.5 : 1);
    } else if (tier === 2) {
      await this.fx.spikes(target.homeX, this.L.groundY, color);
    } else {
      // 마도서가 있으면 책에서 발사
      const from = view === this.heroView ? this.heroView.castPoint : { x: view.homeX + dir * 60, y: view.centerY - 40 };
      await this.fx.projectile(from.x, from.y, target.homeX, target.centerY, color, 1);
    }
  }

  private async playUltimate(e: Extract<BattleEvent, { kind: 'ultimate' }>): Promise<void> {
    const view = this.actors.get(e.actor)!;
    const actor = this.battle.get(e.actor);
    const mine = actor.team === 'player';
    const color = mine ? 0xffc640 : 0xff4a3a;
    this.hud.setGauge(e.actor, 0);
    audio.play('sfx_ultimate');

    await playUltimateCutIn(this, this.L, this.fx, { name: e.name, color, mine, actor: view });
  }

  private async playUltimateHit(e: Extract<BattleEvent, { kind: 'ultimateHit' }>): Promise<void> {
    const view = this.actors.get(e.actor)!;
    const r = e.result;
    if (r.kind === 'damage') {
      // 필살기 타격은 그 무기의 가장 강한 모션
      const target = this.actors.get(r.target);
      const dir = this.battle.get(e.actor).team === 'player' ? 1 : -1;
      await this.physicalStrike(view, target, 4, dir);
    } else if (r.kind === 'shield') {
      audio.play('sfx_shield');
      this.fx.ring(view.homeX, view.centerY, COLORS.shield, 3);
      await view.guard();
    } else if (r.kind === 'heal') {
      audio.play('sfx_heal');
      this.fx.rising(view.homeX, view.centerY, 0x4fc26b, 30);
    }
    // 필살기 타격은 최고 단계(처형)급 연출
    this.applyResult(r, { type: 'sword', tier: 4 });
    await wait(this, 450);
  }

  private async playEnemyEnter(e: Extract<BattleEvent, { kind: 'enemyEnter' }>): Promise<void> {
    const p = this.battle.get(e.id);
    this.wave++;
    this.actors.get(e.replaced)?.container.destroy();
    this.actors.delete(e.replaced);
    const view = this.makeMonsterView(p);
    this.actors.set(p.id, view);
    this.hud.replace(e.replaced, p);
    this.hud.setWave(this.wave, this.encounter.waves.length);
    audio.play('sfx_enter');
    await view.enter();
    // 오버킬 이월로 남은 공격이 바로 이어질 수 있으니 짧게만 보여준다
    if (p.tags.length) await this.announceEnemy(p);
    else this.fx.floatText(view.homeX, view.topY, p.name, 0xff9090, 30);
    this.refreshIntent();
  }

  /** 보스가 소환수를 앞에 세움 (작은 체력바를 머리 위에) */
  private async playSummon(e: Extract<BattleEvent, { kind: 'summon' }>): Promise<void> {
    const p = this.battle.get(e.id);
    const boss = this.actors.get(e.by);
    const x = this.L.enemyX - 150;
    const view = this.makeMonsterView(p, x, 1.0);
    this.actors.set(p.id, view);
    audio.play('sfx_enter');
    view.container.setPosition(boss?.homeX ?? x, this.L.groundY).setAlpha(0);
    this.fx.burst(x, this.L.groundY - 20, 0x6a5a80, 24, 'shard', { speed: [100, 300], gravity: 700 });
    await new Promise<void>((r) => this.tweens.add({ targets: view.container, x, alpha: 1, duration: 500, ease: 'Quad.out', onComplete: () => r() }));
    const w = 120;
    const bg = this.add.rectangle(0, 0, w + 4, 14, 0x000000).setStrokeStyle(1, 0x3a2b4a);
    const bar = this.add.rectangle(-w / 2, 0, w, 10, 0xb3263a).setOrigin(0, 0.5);
    const name = this.add.text(0, -20, p.name, { fontFamily: FONT, fontSize: '18px', color: '#ffb0a0', stroke: '#000', strokeThickness: 3 }).setOrigin(0.5);
    const box = this.add.container(x, view.topY + 10, [bg, bar, name]).setDepth(15);
    this.miniBars.set(p.id, { bar, box, maxHp: p.stats.maxHp });
    await this.banner(`${this.battle.get(e.by).name}: ${p.name} 소환!`, 0xff9090, 36);
    this.refreshIntent();
  }

  private updateMiniBar(id: string, hp: number): void {
    const m = this.miniBars.get(id);
    if (!m) return;
    m.bar.setSize(Math.max(0, (hp / m.maxHp) * 120), 10);
    if (hp <= 0) {
      m.box.destroy();
      this.miniBars.delete(id);
    }
  }

  private applyResult(r: EffectResult, entry: ChainEntry): void {
    const view = this.actors.get(r.target);
    if (!view) return;
    const tier = entry.tier;
    switch (r.kind) {
      case 'damage': {
        view.hurt();
        audio.play(tier >= 3 ? 'sfx_execute' : 'sfx_hit');
        if (entry.type === 'sword') this.fx.slash(view.homeX, view.centerY, 0xffe8e8, 0.8 + tier * 0.25);
        // 핏빛 파편(검) / 보랏빛 재(마법) + 작은 불티 몇 개
        const blood = entry.type !== 'magic';
        this.fx.burst(view.homeX, view.centerY, blood ? 0x5a0808 : 0x2a0a3a, 8 + tier * 6, 'shard', { speed: [100, 380], gravity: 900, life: 650 });
        this.fx.burst(view.homeX, view.centerY, blood ? 0xffc8b0 : BLOCK_COLORS.magic, 3 + tier * 3, 'spark', { speed: [80, 260], gravity: 200, life: 350 });
        this.fx.shake(0.003 + tier * 0.003, 90 + tier * 40);
        if (tier >= 3) {
          // 처형: 화면이 멈칫 + 번쩍 + 확대
          this.fx.hitstop(240);
          this.fx.flash(0xffffff, 180);
          this.fx.punch(1.1, 400);
        } else if (tier === 3) {
          this.fx.hitstop(80);
        }
        const jitter = Phaser.Math.Between(-30, 30);
        const big = tier >= 3 ? 70 : r.crit ? 56 : 44;
        this.fx.floatText(view.homeX + jitter, view.topY + 50, r.crit ? `${r.amount}!` : String(r.amount), r.crit || tier >= 3 ? 0xffd040 : 0xffffff, big);
        if (r.absorbed > 0) this.fx.floatText(view.homeX - 60, view.topY + 100, `막음 ${r.absorbed}`, COLORS.shield, 24);
        if (r.parried) {
          this.fx.floatText(view.homeX + 60, view.topY + 100, `흘림 ${r.parried}`, 0xb8d0ff, 24);
          this.fx.burst(view.homeX, view.centerY, 0xd8e4ff, 6, 'spark', { speed: [100, 300], gravity: 400, life: 350 });
        }
        this.hud.setHp(r.target, r.hp);
        this.updateMiniBar(r.target, r.hp);
        this.hud.setShield(r.target, r.shield);
        if (r.lifesteal && r.lifesteal.amount > 0) {
          const a = this.actors.get(r.lifesteal.actor);
          if (a) this.fx.floatText(a.homeX, a.topY + 50, `+${r.lifesteal.amount}`, 0x4fc26b, 32);
          this.hud.setHp(r.lifesteal.actor, r.lifesteal.hp);
        }
        break;
      }
      case 'parry':
        this.hud.setStatuses(r.target, this.battle.get(r.target).statuses, r.pct);
        this.fx.floatText(view.homeX, view.topY + 50, `패링 ${Math.round(r.pct * 100)}%${r.counter ? ' · 반격 준비' : ''}`, 0xb8d0ff, 32);
        break;
      case 'shield':
        this.hud.setShield(r.target, r.shield);
        this.fx.floatText(view.homeX, view.topY + 50, `+${r.amount}`, COLORS.shield, 36);
        break;
      case 'heal':
        this.hud.setHp(r.target, r.hp);
        this.updateMiniBar(r.target, r.hp);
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
      .text(L.W / 2, L.H * 0.34, win ? '스테이지 클리어' : '패배', {
        fontFamily: FONT_SERIF,
        fontSize: win ? '72px' : '92px',
        color: win ? '#e8c46a' : '#c23a3a',
        stroke: '#000',
        strokeThickness: 10,
      })
      .setOrigin(0.5)
      .setDepth(101);
    // 패배: 주운 아이템은 유지, 이번 전투에서 번 골드의 일부를 잃음
    const stageCfg = this.battle.cfg.balance.stage;
    const lines = [`${this.encounter.name} · ${this.battle.turn}턴`];
    if (win) {
      lines.push(`골드 +${this.goldEarned}`);
      // 진행도: 처음 깬 스테이지면 다음 스테이지가 열림
      const key = this.chest ? `${this.chapterNo}-chest` : stageKey(this.chapterNo, this.stageNo);
      const first = !state.save.progress.cleared.includes(key);
      if (first && this.chest) {
        state.save.progress.cleared.push(key);
        lines.push('보물 상자를 열었습니다');
      } else if (first) {
        state.save.progress.cleared.push(key);
        const ch = CHAPTERS[this.chapterNo];
        if (this.stageNo === ch.campAfter) lines.push('야영지가 지도에 나타났습니다');
        if (this.stageNo === ch.stages.length) lines.push(`${ch.id}장 완료!  ${ch.id < LAST_CHAPTER ? `${ch.id + 1}장이 열렸습니다` : '모든 장을 정복했습니다'}`);
        else lines.push(`${ch.id}-${this.stageNo + 1} 스테이지가 열렸습니다`);
      }
      // 낮은 확률로 비밀상점 (떠나면 사라짐)
      if (!state.save.secretShop && Math.random() < SHOP.secretChance) {
        const rng = new Rng((Math.random() * 2 ** 31) >>> 0);
        state.save.secretShop = { chapter: this.chapterNo, stock: secretStock(rng, this.encounter.ilvl, this.chapterNo, this.battle.cfg.balance.items) };
        lines.push('✦ 지도에 비밀상점이 나타났습니다! ✦');
      }
    } else {
      const lost = Math.min(state.save.gold, Math.floor(this.goldEarned * stageCfg.deathGoldLossRate));
      state.save.gold -= lost;
      lines.push(lost > 0 ? `번 골드 ${this.goldEarned} 중 ${lost}을 잃었습니다 (아이템은 그대로)` : '아이템과 골드는 그대로입니다');
    }
    state.persist();
    this.add
      .text(L.W / 2, L.H * 0.34 + 70, lines.join('\n'), {
        fontFamily: FONT,
        fontSize: '26px',
        color: COLORS.textDim,
        align: 'center',
        lineSpacing: 8,
      })
      .setOrigin(0.5, 0)
      .setDepth(101);

    makeButton(this, L.W / 2, L.H * 0.62, 360, 90, '지도로', () => this.scene.start('Map', { chapter: this.chapterNo }), { depth: 102, fontSize: 30 });
    makeButton(this, L.W / 2, L.H * 0.62 + 110, 360, 90, '다시 도전', () => this.scene.restart({ chapter: this.chapterNo, stage: this.stageNo, chest: this.chest }), {
      depth: 102,
      fontSize: 30,
    });
  }
}
