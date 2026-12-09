import type { Board } from '../board/Board';
import { resolveCascades } from '../board/cascade';
import { createInitialBoard, shuffleBoard } from '../board/generate';
import { hasMatchAt, type MatchRule } from '../board/match';
import { findValidMoves, isValidMove, type Move } from '../board/moves';
import { pushToChain, type ChainEntry } from '../chain';
import { DEFAULT_CONFIG, type Element, type GameConfig, type UltimateDef } from '../config';
import { Rng } from '../rng';
import { BLOCK_TYPES, type Block, type BlockType, type Team } from '../types';
import { absorbWithShield, mitigate } from './damage';
import { baseAmount, selectTargets } from './effects';
import type { BattleEvent, CascadeGroupInfo, EffectResult } from './events';
import { isAlive, type Participant } from './participant';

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
  config?: GameConfig;
}

const teamRank = (t: Team) => (t === 'player' ? 0 : 1);

/**
 * 전투 규칙 전체. 화면(Phaser)을 전혀 모른다.
 * 흐름: beginTurn() → [useUltimate()] → tryMove(move) 또는 skipTurn() → (다음 턴) beginTurn() ...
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
  private readonly boardRng: Rng;
  private readonly combatRng: Rng;
  private readonly reportedDeaths = new Set<string>();

  constructor(setup: BattleSetup) {
    this.cfg = setup.config ?? DEFAULT_CONFIG;
    this.participants = setup.participants;
    this.reserves = [...(setup.reserves ?? [])];
    this.boardRng = Rng.derive(setup.seed, 'board');
    this.combatRng = Rng.derive(setup.seed, 'combat');
    this.aiRng = Rng.derive(setup.seed, 'ai');
    const { rows, cols } = this.cfg.balance.board;
    this.board = createInitialBoard(rows, cols, this.boardRng, this.cfg.balance.match);
    this.order = [...this.participants]
      .sort((a, b) => b.stats.speed - a.stats.speed || teamRank(a.team) - teamRank(b.team))
      .map((p) => p.id);
  }

  get rule(): MatchRule {
    return this.cfg.balance.match;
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

  beginTurn(): BattleEvent[] {
    const actor = this.active;
    const events: BattleEvent[] = [{ kind: 'turnStart', actor: actor.id, turn: this.turn, extra: this.isExtraTurn }];
    // 쉴드는 "다음 상대 턴"까지만 유지 → 내 새 턴이 시작되면 사라진다 (추가 턴은 같은 턴의 연장)
    if (!this.isExtraTurn && actor.shield > 0) {
      actor.shield = 0;
      events.push({ kind: 'shieldExpired', target: actor.id });
    }
    this.ensureMovesExist(events);
    return events;
  }

  /** 필살기 (게이지가 가득 찼을 때, 턴을 소모하지 않음). 쓸 수 없으면 null */
  useUltimate(): BattleEvent[] | null {
    const actor = this.active;
    if (!this.canUseUltimate(actor)) return null;
    actor.gauge = 0;
    const ult = this.ultimateOf(actor);
    const events: BattleEvent[] = [{ kind: 'ultimate', actor: actor.id, id: actor.ultimate, name: ult.name }];
    const hit = (result: EffectResult) => {
      events.push({ kind: 'ultimateHit', actor: actor.id, result });
      events.push(...this.checkDeaths()); // 쓰러지면 다음 적이 들어와 남은 타격을 받는다
    };

    for (const eff of ult.effects) {
      if (this.winner) break;
      switch (eff.kind) {
        case 'damage': {
          for (let h = 0; h < (eff.hits ?? 1) && !this.winner; h++) {
            const target = this.opponentsOf(actor)[0];
            if (!target) break;
            hit(this.dealDamage(actor, target, actor.stats[eff.stat] * eff.mult, eff.element, eff.lifesteal ?? 0));
          }
          break;
        }
        case 'shield': {
          const amount = Math.round(actor.stats[eff.stat] * eff.mult);
          actor.shield += amount;
          hit({ kind: 'shield', target: actor.id, amount, shield: actor.shield });
          break;
        }
        case 'heal': {
          const heal = Math.min(Math.round(actor.stats.maxHp * eff.pct), actor.stats.maxHp - actor.hp);
          actor.hp += heal;
          hit({ kind: 'heal', target: actor.id, amount: heal, hp: actor.hp });
          break;
        }
      }
    }
    return events;
  }

  /** 유효하지 않은 수면 null (화면에서 되돌리기 연출) */
  tryMove(move: Move): BattleEvent[] | null {
    if (this.winner || !isValidMove(this.board, move, this.rule)) return null;
    const actor = this.active;
    const events: BattleEvent[] = [];

    const ids: [number, number] = [this.board.get(move.a)!.id, this.board.get(move.b)!.id];
    this.board.swap(move.a, move.b);
    events.push({ kind: 'swap', move, ids });

    const steps = resolveCascades(this.board, this.refill, [move.a, move.b], this.rule);
    const chain: ChainEntry[] = [];
    let matchCount = 0;
    let biggest = 0;
    for (const step of steps) {
      const groups: CascadeGroupInfo[] = step.groups.map((group) => {
        const merges = pushToChain(chain, group.type, this.maxTier);
        matchCount++;
        biggest = Math.max(biggest, group.cells.length);
        return { group, merges, chain: chain.map((e) => ({ ...e })) };
      });
      events.push({ kind: 'cascade', groups, falls: step.falls, spawns: step.spawns });
    }
    this.ensureMovesExist(events);

    events.push(...this.executeChain(actor, chain));

    const et = this.cfg.balance.extraTurn;
    const earned = biggest >= et.minGroupSize || matchCount >= et.minMatchesPerTurn;
    events.push(...this.endTurn(earned));
    return events;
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
    return b.newBlock(this.boardRng.pick(types));
  };

  /** 제한 시간 초과 등으로 아무것도 못 하고 넘어감 */
  skipTurn(): BattleEvent[] {
    if (this.winner) return [];
    return [{ kind: 'timeout', actor: this.active.id }, ...this.endTurn(false)];
  }

  private ensureMovesExist(events: BattleEvent[]): void {
    if (findValidMoves(this.board, this.rule).length > 0) return;
    shuffleBoard(this.board, this.boardRng, this.rule);
    events.push({ kind: 'shuffle', cells: this.board.cells.map((row) => row.map((c) => (c ? { ...c } : null))) });
  }

  /** 방어·치명타·쉴드·흡혈을 적용해 피해를 준다 */
  private dealDamage(actor: Participant, t: Participant, raw: number, element: Element, extraLifesteal = 0): EffectResult {
    const dmgCfg = this.cfg.balance.damage;
    const ignore = element === 'true' ? 1 : element === 'magic' ? dmgCfg.magicDefenseIgnore : 0;
    let dmg = mitigate(raw, t.stats.def, ignore, dmgCfg);
    dmg = Math.max(dmgCfg.minDamage, Math.round(dmg * (1 - t.stats.damageTakenReduction)));
    const crit = this.combatRng.chance(actor.stats.critChance);
    if (crit) dmg = Math.round(dmg * actor.stats.critDamage);
    const { absorbed, toHp, shieldLeft } = absorbWithShield(dmg, t.shield);
    t.shield = shieldLeft;
    t.hp = Math.max(0, t.hp - toHp);
    const result: EffectResult = { kind: 'damage', target: t.id, amount: dmg, absorbed, crit, hp: t.hp, shield: t.shield };
    const ls = actor.stats.lifesteal + extraLifesteal;
    if (ls > 0 && toHp > 0) {
      const heal = Math.min(Math.round(toHp * ls), actor.stats.maxHp - actor.hp);
      actor.hp += heal;
      result.lifesteal = { actor: actor.id, amount: heal, hp: actor.hp };
    }
    return result;
  }

  private executeChain(actor: Participant, chain: ChainEntry[]): BattleEvent[] {
    const events: BattleEvent[] = [{ kind: 'chainStart', actor: actor.id, chain: chain.map((e) => ({ ...e })) }];

    chain.forEach((entry, index) => {
      if (this.winner) return;
      const def = this.cfg.blocks[entry.type];
      // 오버킬 이월: 앞의 적이 쓰러지면 checkDeaths()에서 다음 적이 들어오고, 남은 공격은 그 적을 노린다
      const targets = selectTargets(actor, this.participants, def.target, this.combatRng);
      const results: EffectResult[] = [];

      for (const t of targets) {
        const amount = baseAmount(actor, t, entry, this.cfg);
        switch (def.effect) {
          case 'physical':
          case 'magic':
            results.push(this.dealDamage(actor, t, amount, def.effect));
            break;
          case 'shield':
            t.shield += amount;
            results.push({ kind: 'shield', target: t.id, amount, shield: t.shield });
            break;
          case 'heal': {
            const heal = Math.min(amount, t.stats.maxHp - t.hp);
            t.hp += heal;
            results.push({ kind: 'heal', target: t.id, amount: heal, hp: t.hp });
            break;
          }
          case 'gauge': {
            const max = this.cfg.balance.gauge.max;
            const gain = Math.min(amount, max - t.gauge);
            t.gauge += gain;
            results.push({ kind: 'gauge', target: t.id, amount: gain, gauge: t.gauge });
            break;
          }
        }
      }

      events.push({ kind: 'action', actor: actor.id, index, entry: { ...entry }, name: this.tierName(entry), results });
      events.push(...this.checkDeaths());
    });

    events.push({ kind: 'chainEnd', actor: actor.id });
    return events;
  }

  private checkDeaths(): BattleEvent[] {
    const events: BattleEvent[] = [];
    for (const p of [...this.participants]) {
      if (isAlive(p) || this.reportedDeaths.has(p.id)) continue;
      this.reportedDeaths.add(p.id);
      events.push({ kind: 'death', target: p.id });
      // 연전: 쓰러진 적 자리에 다음 적이 들어온다 (턴 순서도 그 자리를 이어받음)
      if (p.team === 'enemy' && this.reserves.length > 0) {
        const next = this.reserves.shift()!;
        this.participants.push(next);
        this.order[this.order.indexOf(p.id)] = next.id;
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

  private endTurn(earnedExtra: boolean): BattleEvent[] {
    if (this.winner) return [];
    const actor = this.active;
    if (earnedExtra && isAlive(actor) && this.extraTurnsThisTurn < this.cfg.balance.extraTurn.maxPerTurn) {
      this.extraTurnsThisTurn++;
      this.isExtraTurn = true;
      return [{ kind: 'extraTurn', actor: actor.id }];
    }
    this.isExtraTurn = false;
    this.extraTurnsThisTurn = 0;
    do {
      this.ptr = (this.ptr + 1) % this.order.length;
    } while (!isAlive(this.active));
    this.turn++;
    return [{ kind: 'turnEnd', next: this.active.id }];
  }
}
