/**
 * 밸런스 시뮬레이터 (일반 테스트에서는 건너뜀).
 * 실행:  $env:VITE_SIM=1; npx vitest run tests/balance.sim.test.ts
 * 주인공도 AI가 대신 둔다 (실수 확률로 사람 실력을 흉내).
 */
import { describe, it } from 'vitest';
import { chooseMove } from '../src/core/ai/ai';
import { Battle } from '../src/core/combat/Battle';
import { makeParticipant, type AiProfile, type BaseStats } from '../src/core/combat/participant';
import heroData from '../src/data/hero.json';
import monstersData from '../src/data/monsters.json';

type MonsterData = { name: string; visual: string; stats: BaseStats; ai: AiProfile };

describe.runIf(import.meta.env.VITE_SIM)('밸런스 시뮬레이션', () => {
  for (const [key, mon] of Object.entries(monstersData as Record<string, MonsterData>)) {
    it(`주인공 vs ${mon.name}`, () => {
      const N = 300;
      let wins = 0;
      let heroTurns = 0;
      let hpLeft = 0;
      for (let seed = 1; seed <= N; seed++) {
        const battle = new Battle({
          seed,
          participants: [
            makeParticipant({ id: 'hero', name: 'hero', team: 'player', stats: heroData.stats, controller: 'ai', ai: { mistakeChance: 0.35, topN: 3 }, visual: 'hero' }),
            makeParticipant({ id: 'e1', name: key, team: 'enemy', stats: mon.stats, controller: 'ai', ai: mon.ai, visual: mon.visual }),
          ],
        });
        let turns = 0;
        for (let i = 0; i < 400 && !battle.winner; i++) {
          battle.beginTurn();
          if (battle.active.id === 'hero') turns++;
          const m = chooseMove(battle, battle.active, battle.aiRng);
          if (m) battle.tryMove(m);
          else battle.skipTurn();
        }
        if (battle.winner === 'player') {
          wins++;
          hpLeft += battle.get('hero').hp / battle.get('hero').stats.maxHp;
        }
        heroTurns += turns;
      }
      console.log(
        `[${mon.name}] 승률 ${((wins / N) * 100).toFixed(0)}%  평균 내 턴 ${(heroTurns / N).toFixed(1)}  이겼을 때 남은 체력 ${((hpLeft / Math.max(wins, 1)) * 100).toFixed(0)}%`,
      );
    });
  }
});
