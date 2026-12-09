/**
 * 밸런스 시뮬레이터 (일반 테스트에서는 건너뜀).
 * 실행:  $env:VITE_SIM=1; npx vitest run tests/balance.sim.test.ts --silent=false
 * 주인공도 AI가 대신 둔다 (실수 확률로 사람 실력을 흉내). 필살기는 게이지가 차면 바로 사용.
 * 주인공은 처음 시작 장비(녹슨 장검 + 낡은 나무 방패)를 낀 상태.
 */
import { describe, it } from 'vitest';
import { chooseMove } from '../src/core/ai/ai';
import { Battle } from '../src/core/combat/Battle';
import type { BattleEvent } from '../src/core/combat/events';
import { DEFAULT_CONFIG } from '../src/core/config';
import { CHAPTERS, HERO, MONSTERS, makeHero, makeMonster } from '../src/core/data';
import { buildHero, starterEquipment, type Equipment } from '../src/core/items/equip';
import { rollItem } from '../src/core/items/item';
import { Rng } from '../src/core/rng';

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

/** 파밍한 장비 흉내: 모든 칸에 그 레벨의 레어 아이템 (무기는 한손검, 왼손은 방패) */
function farmedGear(ilvl: number, seed: number, enhance = 0): Equipment {
  const rng = new Rng(seed * 7919);
  const cfg = DEFAULT_CONFIG.balance.items;
  const r = (base: string) => ({ ...rollItem(rng, { ilvl, grade: 'rare', base }, cfg), enhance });
  return {
    weapon: r(ilvl >= 3 ? 'knight_sword' : 'rusty_sword'),
    offhand: r(ilvl >= 3 ? 'iron_shield' : 'wooden_shield'),
    helmet: r(ilvl >= 2 ? 'iron_helm' : 'cloth_hood'),
    armor: r(ilvl >= 2 ? 'chain_mail' : 'leather_armor'),
    gloves: r('leather_gloves'),
    boots: r('leather_boots'),
    ring1: r('bone_ring'),
    ring2: r('bone_ring'),
    necklace: r('blood_pendant'),
  };
}

function simulate(waves: string[], scale = 1, N = 300, gearIlvl = 0, enhance = 0, atkScale?: number): Stats {
  const s: Stats = { wins: 0, heroTurns: 0, hpLeft: 0, moves: 0, matches: 0, maxMatches: 0, extra: 0, heroUlts: 0, enemyUlts: 0 };
  for (let seed = 1; seed <= N; seed++) {
    const gear = gearIlvl > 0 ? farmedGear(gearIlvl, seed, enhance) : starterEquipment();
    const hero = makeHero(buildHero(HERO.stats, HERO.ultimate, gear, DEFAULT_CONFIG.balance.items));
    hero.ai = { mistakeChance: 0.35, topN: 3 };
    const mons = waves.map((k, i) => makeMonster(k, i, { scale, atkScale }));
    const battle = new Battle({
      seed,
      participants: [hero, mons[0]],
      reserves: mons.slice(1),
      summon: (k, id) => makeMonster(k, 0, { id, scale, atkScale }),
    });
    for (let i = 0; i < 600 && !battle.winner; i++) {
      const start = battle.beginTurn();
      if (start.some((e) => e.kind === 'turnEnd')) continue;
      const actor = battle.active;
      if (actor.id === 'hero') s.heroTurns++;
      if (battle.canUseUltimate(actor)) {
        battle.useUltimate();
        if (actor.id === 'hero') s.heroUlts++;
        else s.enemyUlts++;
        if (battle.winner) break;
      }
      if (battle.winner) break;
      const m = chooseMove(battle, actor, battle.aiRng);
      const tried = m ? battle.tryMove(m) : null;
      if (m && !tried) throw new Error(`유효하지 않은 수: ${JSON.stringify(m)} 승자=${battle.winner} 차례=${battle.active.id}/${actor.id}`);
      const ev: BattleEvent[] = tried ?? battle.skipTurn();
      const n = ev.reduce((a, e) => a + (e.kind === 'cascade' ? e.groups.length : 0), 0);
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
  it('몬스터 1:1 (배율 1)', () => {
    console.log(Object.entries(MONSTERS).map(([k, m]) => report(`vs ${m.name}`, simulate([k]))).join('\n'));
  }, 180_000);

  it('1챕터 스테이지 (시작 장비 그대로)', () => {
    const ch = CHAPTERS[1];
    console.log(ch.stages.map((st) => report(`${ch.id}-${st.no} ${st.name}`, simulate(st.waves, st.scale, 150), 150)).join('\n'));
  }, 300_000);

  it('2~5챕터 주요 스테이지 (그 레벨의 레어 장비 + 강화 +3)', () => {
    const lines: string[] = [];
    for (const id of [2, 3, 4, 5]) {
      const ch = CHAPTERS[id];
      for (const no of [1, 5, 9, 10]) {
        const st = ch.stages[no - 1];
        lines.push(report(`${id}-${no} ${st.name}`, simulate(st.waves, st.scale, 80, st.ilvl - 1, 3, st.atkScale), 80));
      }
    }
    console.log(lines.join('\n'));
  }, 600_000);

  it('1챕터 스테이지 (그 레벨의 레어 장비를 모두 낀 경우)', () => {
    const ch = CHAPTERS[1];
    console.log(
      ch.stages.map((st) => report(`파밍 ${ch.id}-${st.no} ${st.name}`, simulate(st.waves, st.scale, 150, Math.max(1, st.ilvl - 1)), 150)).join('\n'),
    );
  }, 300_000);
});
