import { resolveCascades } from '../board/cascade';
import { findValidMoves, type Move } from '../board/moves';
import { pushToChain, type ChainEntry } from '../chain';
import type { Battle } from '../combat/Battle';
import { baseAmount, estimateDamage } from '../combat/effects';
import type { Participant } from '../combat/participant';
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
      let biggest = 0;
      for (const step of steps) {
        for (const g of step.groups) {
          pushToChain(chain, g.type, battle.maxTier);
          count++;
          biggest = Math.max(biggest, g.cells.length);
        }
      }
      let score = scoreChain(battle, actor, chain);
      if (biggest >= et.minGroupSize || count >= et.minMatchesPerTurn) score += battle.cfg.balance.ai.extraTurnValue;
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
      case 'shield':
        score += baseAmount(actor, actor, entry, cfg) * (lowHp ? 0.9 : 0.6);
        break;
      case 'heal': {
        const heal = Math.min(baseAmount(actor, actor, entry, cfg), missing);
        missing -= heal;
        score += heal * (lowHp ? 1.3 : 0.7);
        break;
      }
      case 'gauge':
        score += baseAmount(actor, actor, entry, cfg) * 0.5;
        break;
    }
  }
  return score;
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
