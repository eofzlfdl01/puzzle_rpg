import type { Board } from '../board/Board';
import { resolveCascades } from '../board/cascade';
import { createInitialBoard, shuffleBoard } from '../board/generate';
import { findMatches, hasMatchAt, type MatchRule } from '../board/match';
import { findValidMoves, isValidMove, type Move } from '../board/moves';
import { pushToChain, type ChainEntry } from '../chain';
import { DEFAULT_CONFIG, type Element, type GameConfig, type UltimateDef } from '../config';
import { Rng } from '../rng';
import { BLOCK_TYPES, type Block, type BlockType, type Pos, type Team } from '../types';
import { absorbWithShield, mitigate } from './damage';
import { baseAmount, selectTargets } from './effects';
import type { BattleEvent, CascadeGroupInfo, EffectResult } from './events';
import { isAlive, statusOf, type Participant, type Status } from './participant';

export interface BattleSetup {
  /** 같은 시드 + 같은 수 목록 = 완전히 같은 전투 (리플레이·온라인 동기화 기반) */
  seed: number;
  /**
   * 처음부터 전장에 있는 참가자.
   * TODO(멀티): 플레이어 최대 3명 + 적 1명까지 같은 구조로 동작하도록 배열로 받는다
   */
  participants: Participant[];
  /** 연전: 앞의 적이 쓰러지면 차례로 등장하는 적 */
  reserves?: Participant[];
  /** 보스 소환 패턴에 쓰는 몬스터 생성기 (몬스터 키, 새 id) */
  summon?: (key: string, id: string) => Participant;
  config?: GameConfig;
}

/** 한 턴의 퍼즐 결과 (장비 옵션 판정에 쓰임) */
interface TurnContext {
  matchCount: number;
  biggest: number;
  /** 추가 턴을 주는 모양을 맞췄는가 */
  bigShape: boolean;
  squares: number;
  hasMagic: boolean;
  secondsLeft: number;
  isExtra: boolean;
}

const teamRank = (t: Team) => (t === 'player' ? 0 : 1);

/**
 * 전투 규칙 전체. 화면(Phaser)을 전혀 모른다.
 * 흐름: beginTurn() → [useUltimate()] → tryMove(move) 또는 skipTurn() → (다음 턴) beginTurn() ...
 * beginTurn()이 turnEnd를 돌려주면 (기절 등) 그 턴은 이미 넘어간 것.
 */
export class Battle {
  readonly cfg: GameConfig;
  readonly board: Board;
  readonly participants: Participant[];
  readonly reserves: Participant[];
  /** 턴 순서 (속도 높은 순, 같으면 플레이어 먼저) */
  readonly order: string[];
  readonly aiRng: Rng;
  winner: Team | null = null;
  turn = 1;
  isExtraTurn = false;

  private ptr = 0;
  private extraTurnsThisTurn = 0;
  /** 묘비 방패: 이번 상대 턴에 이미 게이지를 받은 참가자 */
  private readonly guardGauged = new Set<string>();
  /** 연전으로 들어왔지만 상대가 더 빨라서 첫 차례를 기다리는 적 */
  private readonly waitFirst = new Set<string>();
  /** 잔향: 다음 내 턴으로 넘겨 둔 효과 */
  readonly held = new Map<string, ChainEntry>();
  private readonly boardRng: Rng;
  private readonly combatRng: Rng;
  private readonly reportedDeaths = new Set<string>();
  /** 묘지기 세트 4: 필살기 뒤 첫 효과 2배 대기 중인 참가자 */
  private readonly postUltPending = new Set<string>();
  /** 이미 소환을 한 보스 */
  private readonly summoned = new Set<string>();
  private readonly summonFn?: BattleSetup['summon'];

  constructor(setup: BattleSetup) {
    this.cfg = setup.config ?? DEFAULT_CONFIG;
    this.summonFn = setup.summon;
    this.participants = setup.participants;
    this.reserves = [...(setup.reserves ?? [])];
    this.boardRng = Rng.derive(setup.seed, 'board');
    this.combatRng = Rng.derive(setup.seed, 'combat');
    this.aiRng = Rng.derive(setup.seed, 'ai');
    const { rows, cols } = this.cfg.balance.board;
    this.board = createInitialBoard(rows, cols, this.boardRng, this.cfg.balance.match);
    this.order = [...this.participants]
      .sort(
        (a, b) =>
          b.mods.alwaysFirst - a.mods.alwaysFirst || b.stats.speed - a.stats.speed || teamRank(a.team) - teamRank(b.team),
      )
      .map((p) => p.id);
    for (const p of this.participants) this.applyStartBonuses(p);
  }

  private applyStartBonuses(p: Participant) {
    if (p.mods.soulVessel > 0) p.gauge = Math.min(this.cfg.balance.gauge.max, p.gauge + p.mods.soulVessel);
    // 그림자 분신: 상대의 능력치를 베껴 온다
    const copy = p.traits.copyStats;
    const foe = this.participants.find((x) => x.team !== p.team);
    if (copy && foe) {
      p.stats.atk = Math.round(foe.stats.atk * copy);
      p.stats.mag = Math.round(foe.stats.mag * copy);
      p.stats.def = Math.round(foe.stats.def * copy);
      p.stats.maxHp = Math.round(foe.stats.maxHp * copy);
      p.stats.critChance = foe.stats.critChance;
      p.hp = p.stats.maxHp;
    }
  }

  /** 적의 패턴으로 줄어드는 내 제한 시간 (초) */
  timeReduction(): number {
    return this.participants.filter((p) => p.team === 'enemy' && isAlive(p)).reduce((s, p) => s + (p.traits.timeReduce ?? 0), 0);
  }

  /** 지금 보드에 있는 저주 블록 수 (victim을 주면 그 참가자의 상대가 건 것만) */
  curseCount(victim?: Participant): number {
    let n = 0;
    for (const row of this.board.cells) for (const b of row) if (b?.mod === 'curse' && (!victim || b.modBy !== victim.team)) n++;
    return n;
  }

  /** 막을 수 없는 지속 피해 (쉴드는 먼저 깎임) */
  private dot(target: Participant, amount: number, source: 'poison' | 'curse', events: BattleEvent[]) {
    const { toHp, shieldLeft } = absorbWithShield(amount, target.shield);
    target.shield = shieldLeft;
    target.hp = Math.max(0, target.hp - toHp);
    events.push({ kind: 'dot', target: target.id, source, amount, hp: target.hp, shield: target.shield });
  }

  private readonly ownTurns = new Map<string, number>();

  get rule(): MatchRule {
    return this.cfg.balance.match;
  }

  /** 매치 크기에 따른 시작 단계 (5개 이상 = 2단계) */
  startTierOf(size: number, runes = 0): number {
    const c = this.cfg.balance.chain;
    const base = size >= c.bigMatchSize ? c.bigMatchTier : 1;
    // 룬이 섞인 매치는 한 단계 높게
    return Math.min(this.maxTier, base + (runes > 0 ? 1 : 0));
  }

  get maxTier(): number {
    return this.cfg.balance.chain.multipliers.length;
  }

  get(id: string): Participant {
    const p = this.participants.find((x) => x.id === id);
    if (!p) throw new Error(`참가자 없음: ${id}`);
    return p;
  }

  get active(): Participant {
    return this.get(this.order[this.ptr]);
  }

  opponentsOf(actor: Participant): Participant[] {
    return this.participants.filter((p) => p.team !== actor.team && isAlive(p));
  }

  tierName(entry: ChainEntry): string {
    return this.cfg.blocks[entry.type].tiers[entry.tier - 1];
  }

  ultimateOf(p: Participant): UltimateDef {
    return this.cfg.ultimates[p.ultimate] ?? this.cfg.ultimates.strike;
  }

  canUseUltimate(p: Participant = this.active): boolean {
    return !this.winner && p.id === this.active.id && p.gauge >= this.cfg.balance.gauge.max;
  }

  /** 이 참가자가 추가 턴을 받으려면 필요한 매치 수 */
  extraTurnMatchesFor(p: Participant): number {
    return Math.max(2, this.cfg.balance.extraTurn.minMatchesPerTurn - p.mods.extraTurnEase);
  }

  // ───────────────────────── 턴 시작 ─────────────────────────

  beginTurn(): BattleEvent[] {
    const actor = this.active;
    const events: BattleEvent[] = [{ kind: 'turnStart', actor: actor.id, turn: this.turn, extra: this.isExtraTurn }];
    if (!this.isExtraTurn) {
      // 반사는 "다음 상대 턴"까지만
      this.expireStatus(actor, 'reflect', events);
      // 철벽 반격: 남은 쉴드의 일부로 반격한 뒤 쉴드가 사라진다
      if (actor.shield > 0 && actor.mods.ironRetort > 0) {
        const target = this.opponentsOf(actor)[0];
        if (target) {
          const extra: BattleEvent[] = [];
          const r = this.hit(actor, target, actor.shield * actor.mods.ironRetort, 'true', {}, extra, false);
          events.push({ kind: 'bonus', actor: actor.id, name: '철벽 반격', results: [r] }, ...extra, ...this.checkDeaths());
          if (this.winner) return events;
        }
      }
      // 쉴드는 "다음 상대 턴"까지만 유지 → 내 새 턴이 시작되면 사라진다 (추가 턴은 같은 턴의 연장)
      if (actor.shield > 0) {
        actor.shield = 0;
        events.push({ kind: 'shieldExpired', target: actor.id });
      }
      // 패링도 마찬가지
      actor.parry = 0;
      actor.parryCounter = 0;
      this.guardGauged.delete(actor.id);
      if (actor.mods.gaugePerTurn > 0) {
        const r = this.gainGauge(actor, actor.mods.gaugePerTurn, events);
        if (r) events.push({ kind: 'bonus', actor: actor.id, name: '해골 반지', results: [r] });
      }
      const n = (this.ownTurns.get(actor.id) ?? 0) + 1;
      this.ownTurns.set(actor.id, n);
      // 저주 블록과 독: 상대 턴 시작마다 피해
      const foes = this.opponentsOf(actor);
      const curses = this.curseCount(actor); // 내가 건 저주는 나를 해치지 않음
      if (curses > 0 && foes.length) this.dot(actor, Math.max(1, Math.round(actor.stats.maxHp * this.cfg.balance.special.curseDamagePct * curses)), 'curse', events);
      const poison = foes.reduce((s, f) => s + (f.traits.poison ?? 0), 0);
      if (poison > 0) this.dot(actor, Math.max(1, Math.round(actor.stats.maxHp * poison)), 'poison', events);
      if (curses > 0 || poison > 0) {
        events.push(...this.checkDeaths());
        if (this.winner) return events;
      }
      // 보스 패턴: n번째 턴마다 힘 모으기 / 보드 뒤섞기
      const t = actor.traits;
      if (t.chargeEvery && n % t.chargeEvery === 0) {
        actor.gauge = this.cfg.balance.gauge.max;
        events.push({ kind: 'charge', actor: actor.id });
      }
      if (t.shuffleEvery && n % t.shuffleEvery === 0) {
        shuffleBoard(this.board, this.boardRng, this.rule);
        events.push({ kind: 'scramble', actor: actor.id, cells: this.snapshot() });
      }
      // 기절: 이번 턴을 건너뜀
      const stun = statusOf(actor, 'stun');
      if (stun) {
        this.expireStatus(actor, 'stun', events);
        events.push({ kind: 'stunned', actor: actor.id });
        events.push(...this.endTurn(false));
        return events;
      }
    }
    this.ensureMovesExist(events);
    return events;
  }

  private expireStatus(p: Participant, kind: Status['kind'], events: BattleEvent[]) {
    const s = statusOf(p, kind);
    if (!s) return;
    p.statuses = p.statuses.filter((x) => x !== s);
    events.push({ kind: 'statusEnd', target: p.id, status: kind });
  }

  // ───────────────────────── 필살기 ─────────────────────────

  private potionTurn = -1;

  /** 물약은 내 턴에 한 번, 체력이 깎였을 때만 (개수는 바깥에서 관리) */
  canUsePotion(p: Participant = this.active): boolean {
    return !this.winner && p.id === this.active.id && this.potionTurn !== this.turn && p.hp < p.stats.maxHp;
  }

  /** 회복 물약 (턴을 소모하지 않음) */
  usePotion(healPct: number): BattleEvent[] | null {
    const actor = this.active;
    if (!this.canUsePotion(actor)) return null;
    this.potionTurn = this.turn;
    const heal = Math.min(Math.round(actor.stats.maxHp * healPct), actor.stats.maxHp - actor.hp);
    actor.hp += heal;
    return [{ kind: 'potion', actor: actor.id, result: { kind: 'heal', target: actor.id, amount: heal, hp: actor.hp } }];
  }

  /** 필살기 (게이지가 가득 찼을 때, 턴을 소모하지 않음). 쓸 수 없으면 null */
  useUltimate(): BattleEvent[] | null {
    const actor = this.active;
    if (!this.canUseUltimate(actor)) return null;
    actor.gauge = 0;
    const ult = this.ultimateOf(actor);
    const power = 1 + actor.mods.reaperScythe;
    const events: BattleEvent[] = [{ kind: 'ultimate', actor: actor.id, id: actor.ultimate, name: ult.name }];
    const hit = (result: EffectResult, extra: BattleEvent[] = []) => {
      events.push({ kind: 'ultimateHit', actor: actor.id, result }, ...extra);
      events.push(...this.checkDeaths()); // 쓰러지면 다음 적이 들어와 남은 타격을 받는다
    };

    for (const eff of ult.effects) {
      if (this.winner) break;
      switch (eff.kind) {
        case 'damage': {
          for (let h = 0; h < (eff.hits ?? 1) && !this.winner; h++) {
            const target = this.opponentsOf(actor)[0];
            if (!target) break;
            const extra: BattleEvent[] = [];
            const r = this.hit(actor, target, actor.stats[eff.stat] * eff.mult * power, eff.element, { lifesteal: eff.lifesteal }, extra);
            hit(r, extra);
          }
          break;
        }
        case 'shield': {
          const amount = Math.round(actor.stats[eff.stat] * eff.mult * power);
          actor.shield += amount;
          hit({ kind: 'shield', target: actor.id, amount, shield: actor.shield });
          break;
        }
        case 'heal': {
          const heal = Math.min(Math.round(actor.stats.maxHp * eff.pct * power), actor.stats.maxHp - actor.hp);
          actor.hp += heal;
          hit({ kind: 'heal', target: actor.id, amount: heal, hp: actor.hp });
          break;
        }
        case 'status': {
          const target = eff.target === 'self' ? actor : this.opponentsOf(actor)[0];
          if (!target) break;
          target.statuses = target.statuses.filter((s) => s.kind !== eff.status);
          target.statuses.push({ kind: eff.status, turns: eff.turns, value: eff.value });
          events.push({ kind: 'status', target: target.id, status: eff.status, turns: eff.turns, value: eff.value });
          break;
        }
        case 'convert': {
          const from = this.mostCommonType(eff.to);
          if (!from) break;
          for (let r = 0; r < this.board.rows; r++) {
            for (let c = 0; c < this.board.cols; c++) {
              if (this.board.cells[r][c]?.type === from) this.board.cells[r][c] = this.board.newBlock(eff.to);
            }
          }
          events.push({ kind: 'convert', from, to: eff.to, cells: this.snapshot() });
          // 바뀐 블록으로 생긴 매치는 바로 터지고 줄이 실행된다 (추가 턴 없음)
          events.push(...this.resolveAndExecute(actor, [], 0).events);
          this.ensureMovesExist(events);
          break;
        }
        case 'ritual': {
          const to = this.mostCommonType(null);
          if (!to) break;
          const cand: Pos[] = [];
          this.board.cells.forEach((row, r) => row.forEach((b, c) => b && b.type !== to && !b.mod && cand.push({ r, c })));
          this.combatRng.shuffle(cand);
          for (const p of cand.slice(0, eff.count)) this.board.cells[p.r][p.c] = this.board.newBlock(to);
          events.push({ kind: 'convert', from: to, to, cells: this.snapshot() });
          events.push(...this.resolveAndExecute(actor, [], 0).events);
          this.ensureMovesExist(events);
          break;
        }
        case 'arrange': {
          // 섞어 보면서 "5개 이상 터지는 수"가 있는 배치를 찾는다 (블록 종류·특수 표시는 유지)
          for (let i = 0; i < 300; i++) {
            shuffleBoard(this.board, this.combatRng, this.rule);
            if (this.hasBigMove()) break;
          }
          events.push({ kind: 'arrange', actor: actor.id, cells: this.snapshot() });
          break;
        }
      }
    }
    if (actor.mods.postUltDouble > 0) this.postUltPending.add(actor.id);
    return events;
  }

  /** 한 번 옮겨서 5개 이상 매치가 되는 수가 있는가 */
  private hasBigMove(): boolean {
    return findValidMoves(this.board, this.rule).some((m) => {
      const b = this.board.clone();
      b.swap(m.a, m.b);
      return findMatches(b, this.rule).some((g) => g.cells.length >= this.cfg.balance.chain.bigMatchSize);
    });
  }

  private mostCommonType(except: BlockType | null): BlockType | null {
    const counts = new Map<BlockType, number>();
    for (const row of this.board.cells) for (const b of row) if (b && b.type !== except) counts.set(b.type, (counts.get(b.type) ?? 0) + 1);
    let best: BlockType | null = null;
    for (const t of BLOCK_TYPES) if ((counts.get(t) ?? 0) > (best ? counts.get(best)! : 0)) best = t;
    return best;
  }

  private snapshot() {
    return this.board.cells.map((row) => row.map((c) => (c ? { ...c } : null)));
  }

  // ───────────────────────── 퍼즐 이동 ─────────────────────────

  /**
   * 유효하지 않은 수면 null (화면에서 되돌리기 연출).
   * secondsLeft: 남은 제한 시간 ("빠른 손" 옵션용)
   */
  tryMove(move: Move, opts: { secondsLeft?: number } = {}): BattleEvent[] | null {
    if (this.winner || !isValidMove(this.board, move, this.rule)) return null;
    const actor = this.active;
    const events: BattleEvent[] = [];

    const ids: [number, number] = [this.board.get(move.a)!.id, this.board.get(move.b)!.id];
    this.board.swap(move.a, move.b);
    events.push({ kind: 'swap', move, ids });

    const { events: ev, ctx } = this.resolveAndExecute(actor, [move.a, move.b], opts.secondsLeft ?? 0, true);
    events.push(...ev);

    const earned = ctx.bigShape || ctx.matchCount >= this.extraTurnMatchesFor(actor);
    events.push(...this.endTurn(earned));
    return events;
  }

  /** 연쇄를 끝까지 풀고, 쌓인 합체 줄을 실행 */
  private resolveAndExecute(actor: Participant, priority: Pos[], secondsLeft: number, byMove = false) {
    const events: BattleEvent[] = [];
    const steps = resolveCascades(this.board, this.refill, priority, this.rule);
    const chain: ChainEntry[] = [];
    // 잔향: 지난 턴에 남겨 둔 효과가 줄 맨 앞에서 시작 (같은 것을 맞추면 바로 합체)
    const held = byMove ? this.held.get(actor.id) : undefined;
    if (held) {
      chain.push(held);
      this.held.delete(actor.id);
    }
    const ctx: TurnContext = { matchCount: 0, biggest: 0, bigShape: false, squares: 0, hasMagic: false, secondsLeft, isExtra: this.isExtraTurn };
    const extraShapes = this.cfg.balance.extraTurn.shapes;
    for (const step of steps) {
      const groups: CascadeGroupInfo[] = step.groups.map((group) => {
        const merges = pushToChain(chain, group.type, this.maxTier, this.startTierOf(group.cells.length, group.runes));
        ctx.matchCount++;
        ctx.biggest = Math.max(ctx.biggest, group.cells.length);
        if (extraShapes.includes(group.shape)) ctx.bigShape = true;
        if (group.shape === 'square' || group.shape === 'P5') ctx.squares++;
        if (group.type === 'magic') ctx.hasMagic = true;
        return { group, merges, chain: chain.map((e) => ({ ...e })) };
      });
      events.push({ kind: 'cascade', groups, falls: step.falls, spawns: step.spawns });
    }
    this.ensureMovesExist(events);
    // 잔향: 줄의 마지막 효과 하나를 실행하지 않고 다음 턴으로 넘긴다
    if (byMove && actor.mods.lingeringEcho > 0 && chain.length >= 2) {
      const keep = chain.pop()!;
      this.held.set(actor.id, keep);
      events.push({ kind: 'echoHeld', actor: actor.id, entry: { ...keep }, name: this.tierName(keep) });
    }
    events.push(...this.executeChain(actor, chain, ctx));
    return { events, ctx };
  }

  /**
   * 새로 떨어지는 블록. refillAvoidMatch 확률로 "놓자마자 터지는 종류"를 피한다.
   * 완전 무작위면 연쇄가 끝없이 이어지기 때문.
   */
  private readonly refill = (b: Board, r: number, c: number): Block => {
    let types: readonly BlockType[] = BLOCK_TYPES;
    if (this.boardRng.chance(this.cfg.balance.board.refillAvoidMatch)) {
      const safe = BLOCK_TYPES.filter((t) => {
        b.cells[r][c] = { id: 0, type: t };
        return !hasMatchAt(b, { r, c }, this.rule);
      });
      b.cells[r][c] = null;
      if (safe.length) types = safe;
    }
    const block = b.newBlock(this.boardRng.pick(types));
    // 룬: 지금 둔 사람의 "룬 감각"만큼 더 잘 나온다
    if (this.boardRng.chance(this.cfg.balance.special.runeChance + this.active.mods.runeFinder)) block.mod = 'rune';
    return block;
  };

  /** 제한 시간 초과 등으로 아무것도 못 하고 넘어감 */
  skipTurn(): BattleEvent[] {
    if (this.winner) return [];
    return [{ kind: 'timeout', actor: this.active.id }, ...this.endTurn(false)];
  }

  private ensureMovesExist(events: BattleEvent[]): void {
    if (findValidMoves(this.board, this.rule).length > 0) return;
    shuffleBoard(this.board, this.boardRng, this.rule);
    events.push({ kind: 'shuffle', cells: this.snapshot() });
  }

  // ───────────────────────── 피해·게이지 ─────────────────────────

  /**
   * 방어·치명타·쉴드·흡혈·약화를 적용해 피해를 준다.
   * 맞은 쪽의 반응(가시, 반사, 쉴드 파괴 시 게이지 등)은 extra에 추가 이벤트로 쌓는다.
   */
  private hit(
    actor: Participant,
    t: Participant,
    raw: number,
    element: Element,
    opts: { lifesteal?: number; defMult?: number },
    extra: BattleEvent[],
    reactions = true,
  ): EffectResult {
    const dmgCfg = this.cfg.balance.damage;
    const weaken = statusOf(actor, 'weaken');
    if (weaken) raw *= 1 - weaken.value;
    const ignore = element === 'true' ? 1 : element === 'magic' ? dmgCfg.magicDefenseIgnore : 0;
    let dmg = mitigate(raw, t.stats.def * (opts.defMult ?? 1), ignore, dmgCfg);
    let taken = 1 - t.stats.damageTakenReduction;
    if (element === 'magic') taken *= 1 - t.stats.magicResist;
    dmg = Math.max(dmgCfg.minDamage, Math.round(dmg * taken));
    const crit = this.combatRng.chance(actor.stats.critChance);
    if (crit) dmg = Math.round(dmg * actor.stats.critDamage);
    // 패링: 쉴드보다 먼저, 피해를 비율로 흘린다 (고정 피해는 못 막음)
    const parried = element !== 'true' && t.parry > 0 ? Math.round(dmg * t.parry) : 0;
    dmg -= parried;
    const hadShield = t.shield > 0;
    const { absorbed, toHp, shieldLeft } = absorbWithShield(dmg, t.shield);
    t.shield = shieldLeft;
    t.hp = Math.max(0, t.hp - toHp);
    const result: EffectResult = { kind: 'damage', target: t.id, amount: dmg, absorbed, crit, hp: t.hp, shield: t.shield };
    if (parried > 0) result.parried = parried;
    const ls = actor.stats.lifesteal + (opts.lifesteal ?? 0);
    if (ls > 0 && toHp > 0) {
      const heal = Math.min(Math.round(toHp * ls), actor.stats.maxHp - actor.hp);
      actor.hp += heal;
      result.lifesteal = { actor: actor.id, amount: heal, hp: actor.hp };
    }
    if (!reactions) return result;

    if (crit && actor.mods.critGauge > 0) {
      const g = this.gainGauge(actor, actor.mods.critGauge, extra);
      if (g) extra.push({ kind: 'bonus', actor: actor.id, name: '구울 송곳니', results: [g] });
    }
    if ((parried > 0 || (hadShield && t.shield === 0)) && t.mods.shieldBreakGauge > 0 && !this.guardGauged.has(t.id)) {
      this.guardGauged.add(t.id);
      const g = this.gainGauge(t, t.mods.shieldBreakGauge, extra);
      if (g) extra.push({ kind: 'bonus', actor: t.id, name: '묘비 방패', results: [g] });
    }
    // 고통의 양식: 맞은 만큼 일부 회복
    if (t.mods.painFeed > 0 && toHp > 0 && isAlive(t)) {
      const heal = Math.min(Math.round(toHp * t.mods.painFeed), t.stats.maxHp - t.hp);
      if (heal > 0) {
        t.hp += heal;
        extra.push({ kind: 'bonus', actor: t.id, name: '고통의 양식', results: [{ kind: 'heal', target: t.id, amount: heal, hp: t.hp }] });
      }
    }
    // 패링 반격 (3단계 또는 "되받아치기"): 흘린 피해의 일부로
    if (parried > 0 && t.parryCounter > 0) this.retaliate(t, actor, parried * t.parryCounter, '반격', extra);
    // 가시(장비) + 반사(망자의 방벽): 받은 피해의 일부를 되돌려준다
    const reflectRate = t.mods.thorns + (statusOf(t, 'reflect')?.value ?? 0);
    if (reflectRate > 0 && toHp > 0) this.retaliate(t, actor, toHp * reflectRate, statusOf(t, 'reflect') ? '반사' : '가시', extra);
    return result;
  }

  /** 가시·반사·반격: 방어 무시 피해. 고행자 세트는 2배, 피의 고행자는 준 만큼 회복 */
  private retaliate(from: Participant, to: Participant, raw: number, name: string, extra: BattleEvent[]) {
    if (!isAlive(from) || !isAlive(to)) return;
    const back = Math.max(1, Math.round(raw * (1 + from.mods.retribution)));
    to.hp = Math.max(0, to.hp - back);
    const results: EffectResult[] = [{ kind: 'damage', target: to.id, amount: back, absorbed: 0, crit: false, hp: to.hp, shield: to.shield }];
    if (from.mods.retributionHeal > 0) {
      const heal = Math.min(Math.round(back * from.mods.retributionHeal), from.stats.maxHp - from.hp);
      if (heal > 0) {
        from.hp += heal;
        results.push({ kind: 'heal', target: from.id, amount: heal, hp: from.hp });
      }
    }
    extra.push({ kind: 'bonus', actor: from.id, name, results });
  }

  /** 해골 게이지 획득 (상대의 "견제" 옵션 반응 포함) */
  private gainGauge(p: Participant, amount: number, extra: BattleEvent[]): EffectResult | null {
    const max = this.cfg.balance.gauge.max;
    const gain = Math.min(Math.round(amount), max - p.gauge);
    if (gain <= 0) return null;
    p.gauge += gain;
    for (const o of this.participants.filter((x) => x.team !== p.team && isAlive(x) && x.mods.denial > 0)) {
      const g = Math.min(o.mods.denial, max - o.gauge);
      if (g <= 0) continue;
      o.gauge += g;
      extra.push({ kind: 'bonus', actor: o.id, name: '견제', results: [{ kind: 'gauge', target: o.id, amount: g, gauge: o.gauge }] });
    }
    return { kind: 'gauge', target: p.id, amount: gain, gauge: p.gauge };
  }

  // ───────────────────────── 합체 줄 실행 ─────────────────────────

  private executeChain(actor: Participant, chain: ChainEntry[], ctx: TurnContext): BattleEvent[] {
    const events: BattleEvent[] = [{ kind: 'chainStart', actor: actor.id, chain: chain.map((e) => ({ ...e })) }];
    const m = actor.mods;
    // 턴 전체에 걸리는 보너스
    const turnBonus =
      m.chainMomentum * Math.max(0, ctx.matchCount - 1) + m.quickHands * ctx.secondsLeft + (ctx.biggest >= 5 ? m.perfectShape : 0);
    const rift = ctx.hasMagic && m.arcaneRift > 0 ? 1 - m.arcaneRift : 1;

    chain.forEach((entry, index) => {
      if (this.winner) return;
      const def = this.cfg.blocks[entry.type];
      // 오버킬 이월: 앞의 적이 쓰러지면 checkDeaths()에서 다음 적이 들어오고, 남은 공격은 그 적을 노린다
      const targets = selectTargets(actor, this.participants, def.target, this.combatRng);
      const results: EffectResult[] = [];
      const extra: BattleEvent[] = [];

      let mult = 1 + turnBonus;
      if (entry.tier >= 2) mult += m.mergeMastery;
      if (entry.tier >= this.maxTier) mult += m.executioner;
      if (index === 0) {
        mult += m.firstStrike;
        if (ctx.isExtra) mult += m.extraTurnFury;
        if (this.postUltPending.delete(actor.id)) mult += 1; // 2배
      }
      if (entry.type === 'sword' && actor.hp < actor.stats.maxHp * 0.5) mult += m.bloodlust;

      for (const t of targets) {
        const amount = baseAmount(actor, t, entry, this.cfg) * mult;
        switch (def.effect) {
          case 'physical':
          case 'magic': {
            results.push(this.hit(actor, t, amount, def.effect, { defMult: rift }, extra));
            // 망자의 장검: 처형 시 최대 체력 비례 추가 피해
            if (entry.type === 'sword' && entry.tier >= this.maxTier && m.executeMaxHpPct > 0 && isAlive(t)) {
              const r = this.hit(actor, t, t.stats.maxHp * m.executeMaxHpPct, 'true', {}, extra, false);
              extra.unshift({ kind: 'bonus', actor: actor.id, name: '망자의 일격', results: [r] });
            }
            // 달빛 마도서: 2단계 이상 마법은 한 번 더
            if (def.effect === 'magic' && entry.tier >= 2 && m.magicEcho > 0 && isAlive(t)) {
              const r = this.hit(actor, t, amount * m.magicEcho, 'magic', { defMult: rift }, extra);
              extra.unshift({ kind: 'bonus', actor: actor.id, name: '메아리', results: [r] });
            }
            // 원혼 흡수
            if (entry.type === 'sword' && m.soulSiphon > 0 && this.combatRng.chance(m.soulSiphon)) {
              const g = this.gainGauge(actor, 5, extra);
              if (g) extra.push({ kind: 'bonus', actor: actor.id, name: '원혼 흡수', results: [g] });
            }
            break;
          }
          case 'parry': {
            // 여러 번 패링해도 쌓이지 않고 가장 높은 것만 (턴 보너스 배율도 적용 안 함)
            const pct = Math.min(0.9, baseAmount(actor, t, entry, this.cfg) + m.parryBonus);
            t.parry = Math.max(t.parry, pct);
            const counter = (entry.tier >= this.maxTier ? (def.counter ?? 0) : 0) + m.counterBoost;
            t.parryCounter = Math.max(t.parryCounter, counter);
            results.push({ kind: 'parry', target: t.id, pct: t.parry, counter: t.parryCounter > 0 });
            // 방패 밀치기
            const foe = this.opponentsOf(actor)[0];
            if (entry.tier >= 2 && m.shieldBash > 0 && foe) {
              const bash = actor.stats.def * this.cfg.balance.chain.multipliers[entry.tier - 1] * m.shieldBash;
              const r = this.hit(actor, foe, bash, 'physical', {}, extra);
              extra.unshift({ kind: 'bonus', actor: actor.id, name: '방패 밀치기', results: [r] });
            }
            break;
          }
          case 'heal': {
            const want = Math.round(amount);
            const heal = Math.min(want, t.stats.maxHp - t.hp);
            t.hp += heal;
            results.push({ kind: 'heal', target: t.id, amount: heal, hp: t.hp });
            // 넘치는 생명: 넘친 회복량을 쉴드로
            if (want > heal && m.overheal > 0) {
              const s = Math.round((want - heal) * m.overheal);
              t.shield += s;
              extra.push({ kind: 'bonus', actor: actor.id, name: '넘치는 생명', results: [{ kind: 'shield', target: t.id, amount: s, shield: t.shield }] });
            }
            break;
          }
          case 'gauge': {
            const g = this.gainGauge(t, amount, extra);
            results.push(g ?? { kind: 'gauge', target: t.id, amount: 0, gauge: t.gauge });
            break;
          }
        }
      }

      events.push({ kind: 'action', actor: actor.id, index, entry: { ...entry }, name: this.tierName(entry), results });
      events.push(...extra);
      events.push(...this.checkDeaths());
    });

    // 사각의 수호: ㅁ 모양 하나당 쉴드
    if (!this.winner && ctx.squares > 0 && m.squareGuard > 0) {
      const s = Math.round(ctx.squares * m.squareGuard);
      actor.shield += s;
      events.push({ kind: 'bonus', actor: actor.id, name: '사각의 수호', results: [{ kind: 'shield', target: actor.id, amount: s, shield: actor.shield }] });
    }

    events.push({ kind: 'chainEnd', actor: actor.id });
    return events;
  }

  // ───────────────────────── 사망·턴 종료 ─────────────────────────

  /** 보스 소환: 체력이 기준 아래로 내려가면 앞에 소환수를 세운다 (공격은 소환수가 먼저 받음) */
  private checkSummons(events: BattleEvent[]) {
    for (const p of [...this.participants]) {
      const t = p.traits;
      if (!t.summonAtHpPct || !t.summonMonster || !this.summonFn || !isAlive(p) || this.summoned.has(p.id)) continue;
      if (p.hp > p.stats.maxHp * t.summonAtHpPct) continue;
      this.summoned.add(p.id);
      const s = this.summonFn(t.summonMonster, `${p.id}-s`);
      s.tags.push('summon');
      this.participants.splice(this.participants.indexOf(p), 0, s);
      this.order.splice(this.order.indexOf(p.id) + 1, 0, s.id);
      this.applyStartBonuses(s);
      events.push({ kind: 'summon', id: s.id, by: p.id });
    }
  }

  private checkDeaths(): BattleEvent[] {
    const events: BattleEvent[] = [];
    this.checkSummons(events);
    for (const p of [...this.participants]) {
      if (isAlive(p) || this.reportedDeaths.has(p.id)) continue;
      this.reportedDeaths.add(p.id);
      events.push({ kind: 'death', target: p.id });
      // 연전: 쓰러진 적 자리에 다음 적이 들어온다 (턴 순서도 그 자리를 이어받음). 소환수는 제외
      if (p.team === 'enemy' && !p.tags.includes('summon') && this.reserves.length > 0) {
        const next = this.reserves.shift()!;
        this.participants.push(next);
        this.order[this.order.indexOf(p.id)] = next.id;
        this.applyStartBonuses(next);
        // 내 턴에 쓰러뜨렸고 내가 더 빠르면(같으면 나) 새 적은 내 다음 턴 뒤에 움직인다
        const killer = this.active;
        if (killer.team !== next.team && (killer.mods.alwaysFirst > 0 || killer.stats.speed >= next.stats.speed)) {
          this.waitFirst.add(next.id);
        }
        events.push({ kind: 'enemyEnter', id: next.id, replaced: p.id, remaining: this.reserves.length });
      }
    }
    for (const team of ['player', 'enemy'] as Team[]) {
      if (!this.winner && !this.participants.some((p) => p.team === team && isAlive(p))) {
        this.winner = team === 'player' ? 'enemy' : 'player';
        events.push({ kind: 'battleEnd', winner: this.winner });
      }
    }
    return events;
  }

  /** 방해형·보스: 턴이 끝날 때 보드의 블록에 저주·사슬을 건다 */
  private disrupt(actor: Participant, events: BattleEvent[]) {
    const t = actor.traits;
    if (!isAlive(actor) || (!t.curseBlocks && !t.chainBlocks)) return;
    if (t.disruptChance !== undefined && !this.combatRng.chance(t.disruptChance)) return;
    const free: { r: number; c: number }[] = [];
    this.board.cells.forEach((row, r) => row.forEach((b, c) => b && !b.mod && free.push({ r, c })));
    this.combatRng.shuffle(free);
    const changes: { id: number; r: number; c: number; mod: 'curse' | 'chain' }[] = [];
    const apply = (count: number, mod: 'curse' | 'chain') => {
      for (let i = 0; i < count && free.length; i++) {
        const p = free.pop()!;
        const b = this.board.cells[p.r][p.c]!;
        b.mod = mod;
        b.modBy = actor.team;
        changes.push({ id: b.id, r: p.r, c: p.c, mod });
      }
    };
    apply(t.curseBlocks ?? 0, 'curse');
    apply(t.chainBlocks ?? 0, 'chain');
    if (!changes.length) return;
    events.push({ kind: 'blockMod', actor: actor.id, changes });
    this.ensureMovesExist(events);
  }

  private endTurn(earnedExtra: boolean): BattleEvent[] {
    if (this.winner) return [];
    const actor = this.active;
    if (earnedExtra && isAlive(actor) && this.extraTurnsThisTurn < this.cfg.balance.extraTurn.maxPerTurn) {
      this.extraTurnsThisTurn++;
      this.isExtraTurn = true;
      return [{ kind: 'extraTurn', actor: actor.id }];
    }
    const events: BattleEvent[] = [];
    this.disrupt(actor, events);
    // 약화는 걸린 쪽의 턴이 끝날 때마다 1씩 줄어듦
    const weaken = statusOf(actor, 'weaken');
    if (weaken && --weaken.turns <= 0) this.expireStatus(actor, 'weaken', events);

    this.isExtraTurn = false;
    this.extraTurnsThisTurn = 0;
    do {
      this.ptr = (this.ptr + 1) % this.order.length;
      // 새로 들어온 적이 나보다 느리면 첫 차례를 한 번 건너뛴다 (만나자마자의 선공은 속도로)
    } while (!isAlive(this.active) || this.waitFirst.delete(this.active.id));
    this.turn++;
    events.push({ kind: 'turnEnd', next: this.active.id });
    return events;
  }
}
