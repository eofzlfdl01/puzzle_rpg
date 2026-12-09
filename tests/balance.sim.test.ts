/**
 * 밸런스 시뮬레이터 (일반 테스트에서는 건너뜀).
 * 실행:  $env:VITE_SIM=1; npx vitest run tests/balance.sim.test.ts --silent=false
 * 주인공도 AI가 대신 둔다 (실수 확률로 사람 실력을 흉내). 필살기는 게이지가 차면 바로 사용.
 */
import { describe, it } from 'vitest';
import { chooseMove } from '../src/core/ai/ai';
import { Battle } from '../src/core/combat/Battle';
import type { BattleEvent } from '../src/core/combat/events';
import { DEFAULT_CONFIG } from '../src/core/config';
import { ENCOUNTERS, HERO, MONSTERS, makeHero, makeMonster } from '../src/core/data';
import { buildHero, starterEquipment } from '../src/core/items/equip';

interface Stats {
  wins: number;
  heroTurns: number;
  hpLeft: number;
  moves: number;
  matches: number;
  maxMatches: number;
  extra: number;
  heroUlts: number;
  enemyUlts: number;
}

function simulate(waves: string[], N = 300): Stats {
  const s: Stats = { wins: 0, heroTurns: 0, hpLeft: 0, moves: 0, matches: 0, maxMatches: 0, extra: 0, heroUlts: 0, enemyUlts: 0 };
  for (let seed = 1; seed <= N; seed++) {
    // 처음 시작 장비(녹슨 장검 + 낡은 나무 방패)를 낀 주인공
    const hero = makeHero(buildHero(HERO.stats, HERO.ultimate, starterEquipment(), DEFAULT_CONFIG.balance.items));
    hero.ai = { mistakeChance: 0.35, topN: 3 };
    const mons = waves.map((k, i) => makeMonster(k, i));
    const battle = new Battle({ seed, participants: [hero, mons[0]], reserves: mons.slice(1) });
    for (let i = 0; i < 600 && !battle.winner; i++) {
      battle.beginTurn();
      const actor = battle.active;
      if (actor.id === 'hero') s.heroTurns++;
      if (battle.canUseUltimate(actor)) {
        battle.useUltimate();
        if (actor.id === 'hero') s.heroUlts++;
        else s.enemyUlts++;
        if (battle.winner) break;
      }
      const m = chooseMove(battle, actor, battle.aiRng);
      const ev: BattleEvent[] = m ? battle.tryMove(m)! : battle.skipTurn();
      const n = ev.filter((e) => e.kind === 'cascade').reduce((a, e) => a + (e.kind === 'cascade' ? e.groups.length : 0), 0);
      s.moves++;
      s.matches += n;
      s.maxMatches = Math.max(s.maxMatches, n);
      if (ev.some((e) => e.kind === 'extraTurn')) s.extra++;
    }
    if (battle.winner === 'player') {
      s.wins++;
      s.hpLeft += hero.hp / hero.stats.maxHp;
    }
  }
  return s;
}

function report(label: string, s: Stats, N = 300): string {
  const pct = (x: number) => `${(x * 100).toFixed(0)}%`;
  return (
    `[${label}] 승률 ${pct(s.wins / N)} | 내 턴 ${(s.heroTurns / N).toFixed(1)} | 남은 체력 ${pct(s.hpLeft / Math.max(s.wins, 1))}` +
    ` | 매치/수 ${(s.matches / s.moves).toFixed(2)} (최대 ${s.maxMatches}) | 추가 턴 ${pct(s.extra / s.moves)}` +
    ` | 필살기 나 ${(s.heroUlts / N).toFixed(1)} · 적 ${(s.enemyUlts / N).toFixed(1)}회`
  );
}

describe.runIf(import.meta.env.VITE_SIM)('밸런스 시뮬레이션', () => {
  it('몬스터 1:1', () => {
    console.log(Object.entries(MONSTERS).map(([k, m]) => report(`vs ${m.name}`, simulate([k]))).join('\n'));
  }, 120_000);

  it('연전 전체', () => {
    console.log(Object.entries(ENCOUNTERS).map(([, e]) => report(e.name, simulate(e.waves))).join('\n'));
  }, 120_000);
});
