import { resolveCascades } from '../board/cascade';
import { findValidMoves, type Move } from '../board/moves';
import { pushToChain, type ChainEntry } from '../chain';
import type { Battle } from '../combat/Battle';
import { baseAmount, estimateDamage } from '../combat/effects';
import type { Participant } from '../combat/participant';
import { mitigate } from '../combat/damage';
import type { Rng } from '../rng';

export interface ScoredMove {
  move: Move;
  score: number;
  chain: ChainEntry[];
}

/**
 * 가능한 모든 교환을 시뮬레이션해서 점수순으로 정렬.
 * 새로 떨어질 블록은 모른다고 가정 (보드에 이미 있는 블록으로 생기는 연쇄까지만 계산).
 */
export function evaluateMoves(battle: Battle, actor: Participant): ScoredMove[] {
  const et = battle.cfg.balance.extraTurn;
  return findValidMoves(battle.board, battle.rule)
    .map((move) => {
      const b = battle.board.clone();
      b.swap(move.a, move.b);
      const steps = resolveCascades(b, null, [move.a, move.b], battle.rule);
      const chain: ChainEntry[] = [];
      let count = 0;
      let bigShape = false;
      for (const step of steps) {
        for (const g of step.groups) {
          pushToChain(chain, g.type, battle.maxTier, battle.startTierOf(g.cells.length, g.runes));
          count++;
          if (et.shapes.includes(g.shape)) bigShape = true;
        }
      }
      let score = scoreChain(battle, actor, chain);
      if (bigShape || count >= battle.extraTurnMatchesFor(actor)) score += battle.cfg.balance.ai.extraTurnValue;
      return { move, score, chain };
    })
    .sort((x, y) => y.score - x.score);
}

function scoreChain(battle: Battle, actor: Participant, chain: ChainEntry[]): number {
  const cfg = battle.cfg;
  const target = battle.opponentsOf(actor)[0];
  let enemyHp = target?.hp ?? 0;
  let missing = actor.stats.maxHp - actor.hp;
  const lowHp = actor.hp / actor.stats.maxHp < 0.5;
  let parry = actor.parry;
  let score = 0;

  for (const entry of chain) {
    switch (cfg.blocks[entry.type].effect) {
      case 'physical':
      case 'magic': {
        if (!target || enemyHp <= 0) break;
        const dmg = estimateDamage(actor, target, entry, cfg);
        score += Math.min(dmg, enemyHp);
        if (dmg >= enemyHp) score += cfg.balance.ai.killBonus;
        enemyHp -= dmg;
        break;
      }
      case 'parry': {
        // 상대의 다음 공격(2단계 검 정도)을 이 비율만큼 흘린다고 보고 평가. 패링은 쌓이지 않으니 더 높아진 만큼만
        const pct = baseAmount(actor, actor, entry, cfg);
        if (target && pct > parry) {
          const incoming = mitigate(target.stats.atk * cfg.balance.chain.multipliers[1], actor.stats.def, 0, cfg.balance.damage);
          score += incoming * (pct - parry) * (lowHp ? 1.2 : 0.8);
          parry = pct;
        }
        break;
      }
      case 'heal': {
        const heal = Math.min(baseAmount(actor, actor, entry, cfg), missing);
        missing -= heal;
        score += heal * (lowHp ? 1.3 : 0.7);
        break;
      }
      case 'gauge':
        score += baseAmount(actor, actor, entry, cfg) * 0.5 * (actor.ai?.skullWeight ?? 1);
        break;
    }
  }
  return score;
}

/** 적의 "노림수" 미리 보기 */
export interface Intent {
  kind: 'ultimate' | 'chain';
  /** 대표 이름 (필살기 이름, 또는 가장 강한 공격 이름) */
  name: string;
  /** 상대에게 줄 예상 피해 (치명타·쉴드 제외) */
  damage: number;
  shield: number;
  heal: number;
  /** 패링 감소율 (0이면 없음) */
  parry?: number;
  extraTurn: boolean;
}

/**
 * 지금 보드라면 actor가 무엇을 할지 예측 (가장 좋은 수 기준).
 * 실제로는 차선책을 고르거나 새 블록이 달라서 조금 다를 수 있다.
 */
export function predictIntent(battle: Battle, actor: Participant): Intent | null {
  const cfg = battle.cfg;
  const target = battle.opponentsOf(actor)[0];
  if (!target) return null;

  if (actor.gauge >= cfg.balance.gauge.max) {
    const ult = battle.ultimateOf(actor);
    let damage = 0;
    let shield = 0;
    let heal = 0;
    for (const eff of ult.effects) {
      if (eff.kind === 'damage') {
        const ignore = eff.element === 'true' ? 1 : eff.element === 'magic' ? cfg.balance.damage.magicDefenseIgnore : 0;
        damage += mitigate(actor.stats[eff.stat] * eff.mult, target.stats.def, ignore, cfg.balance.damage) * (eff.hits ?? 1);
      } else if (eff.kind === 'shield') shield += Math.round(actor.stats[eff.stat] * eff.mult);
      else if (eff.kind === 'heal') heal += Math.round(actor.stats.maxHp * eff.pct);
    }
    return { kind: 'ultimate', name: ult.name, damage, shield, heal, extraTurn: false };
  }

  const best = evaluateMoves(battle, actor)[0];
  if (!best) return null;
  let damage = 0;
  let shield = 0;
  let heal = 0;
  let parry = 0;
  let top: ChainEntry | null = null;
  for (const e of best.chain) {
    const effect = cfg.blocks[e.type].effect;
    if (effect === 'physical' || effect === 'magic') {
      damage += estimateDamage(actor, target, e, cfg);
      if (!top || e.tier > top.tier) top = e;
    } else if (effect === 'parry') parry = Math.max(parry, baseAmount(actor, actor, e, cfg));
    else if (effect === 'heal') heal += Math.min(baseAmount(actor, actor, e, cfg), actor.stats.maxHp - actor.hp);
  }
  const named = top ?? best.chain.reduce((a, b) => (b.tier > a.tier ? b : a), best.chain[0]);
  const et = cfg.balance.extraTurn;
  return {
    kind: 'chain',
    name: named ? battle.tierName(named) : '',
    damage,
    shield,
    heal,
    parry,
    extraTurn: best.score >= 0 && best.chain.length >= et.minMatchesPerTurn,
  };
}

/** 난이도: mistakeChance 확률로 상위 topN 안의 차선책을 고른다 */
export function chooseMove(battle: Battle, actor: Participant, rng: Rng): Move | null {
  const scored = evaluateMoves(battle, actor);
  if (scored.length === 0) return null;
  const profile = actor.ai ?? { mistakeChance: 0, topN: 1 };
  if (scored.length > 1 && rng.chance(profile.mistakeChance)) {
    const k = 1 + rng.int(Math.min(profile.topN, scored.length - 1));
    return scored[k].move;
  }
  return scored[0].move;
}
