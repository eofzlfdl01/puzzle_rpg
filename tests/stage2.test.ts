import { describe, expect, it } from 'vitest';
import { predictIntent } from '../src/core/ai/ai';
import { Board } from '../src/core/board/Board';
import { Battle } from '../src/core/combat/Battle';
import { makeParticipant, type BaseStats } from '../src/core/combat/participant';

const stats = (over: Partial<BaseStats> = {}): BaseStats => ({
  maxHp: 100,
  atk: 10,
  mag: 10,
  def: 0,
  speed: 10,
  critChance: 0,
  critDamage: 1.5,
  lifesteal: 0,
  ...over,
});

const hero = (over: Partial<BaseStats> = {}) =>
  makeParticipant({ id: 'hero', name: '방랑자', team: 'player', stats: stats(over), controller: 'local', visual: 'hero', ultimate: 'strike' });
const enemy = (id: string, over: Partial<BaseStats> = {}) =>
  makeParticipant({ id, name: id, team: 'enemy', stats: stats(over), controller: 'ai', visual: 'ghoul', ai: { mistakeChance: 0, topN: 1 } });

function setBoard(battle: Battle, lines: string[]) {
  battle.board.cells = Board.fromLetters(lines).cells;
}

// (0,2)D ↔ (0,3)S 로 맨 윗줄 SSS (검 3개 = 베기 1번)
const SWORD3 = ['SSDSKP', 'PKMPMD', 'KDPKSM', 'MPKDPK', 'DKMSMD', 'PMDKPS'];

describe('필살기', () => {
  it('게이지가 차야 쓸 수 있고, 쓰면 0이 되며 턴을 소모하지 않음', () => {
    const b = new Battle({ seed: 1, participants: [hero({ atk: 10 }), enemy('e1')] });
    b.beginTurn();
    expect(b.useUltimate()).toBeNull();
    b.get('hero').gauge = 100;
    const ev = b.useUltimate()!;
    expect(ev[0]).toMatchObject({ kind: 'ultimate', name: '일격' });
    expect(b.get('hero').gauge).toBe(0);
    expect(b.get('e1').hp).toBe(70); // 공격력 10 × 300%, 방어 0
    expect(b.active.id).toBe('hero'); // 턴은 그대로
  });

  it('필살기로 쓰러뜨리면 승리', () => {
    const b = new Battle({ seed: 1, participants: [hero({ atk: 100 }), enemy('e1')] });
    b.beginTurn();
    b.get('hero').gauge = 100;
    const ev = b.useUltimate()!;
    expect(ev).toContainEqual({ kind: 'battleEnd', winner: 'player' });
  });
});

describe('연전과 오버킬 이월', () => {
  it('앞의 적이 쓰러지면 다음 적이 들어오고, 남은 공격은 그 적에게', () => {
    const b = new Battle({
      seed: 1,
      participants: [hero({ atk: 10 }), enemy('e1', { maxHp: 5 })],
      reserves: [enemy('e2')],
    });
    // 검 3개 + 다른 검 3개 → 베기, 베기 → 강베기 (합체) 가 아니라 따로 쌓이도록 사이에 방패
    setBoard(b, SWORD3);
    b.beginTurn();
    const ev = b.tryMove({ a: { r: 0, c: 2 }, b: { r: 0, c: 3 } })!;
    const kinds = ev.map((e) => e.kind);
    expect(kinds).toContain('death');
    expect(ev).toContainEqual({ kind: 'enemyEnter', id: 'e2', replaced: 'e1', remaining: 0 });
    expect(b.winner).toBeNull();
    expect(b.participants.map((p) => p.id)).toContain('e2');
    // 내가 더 빠르거나 같으면 새 적보다 내가 먼저 (만날 때마다 속도로 선공)
    expect(b.active.id).toBe('hero');
  });

  it('새로 들어온 적이 더 빠르면 그 적이 바로 움직임', () => {
    const b = new Battle({
      seed: 1,
      participants: [hero({ atk: 10 }), enemy('e1', { maxHp: 5 })],
      reserves: [enemy('e2', { speed: 99 })],
    });
    setBoard(b, SWORD3);
    b.beginTurn();
    b.tryMove({ a: { r: 0, c: 2 }, b: { r: 0, c: 3 } });
    expect(b.active.id).toBe('e2');
  });

  it('예비 적이 남아 있으면 승리가 아님, 다 쓰러뜨려야 승리', () => {
    const b = new Battle({
      seed: 1,
      participants: [hero({ atk: 1000 }), enemy('e1')],
      reserves: [enemy('e2')],
    });
    b.beginTurn();
    b.get('hero').gauge = 100;
    b.useUltimate();
    expect(b.winner).toBeNull();
    b.get('hero').gauge = 100;
    const ev = b.useUltimate()!;
    expect(ev).toContainEqual({ kind: 'battleEnd', winner: 'player' });
  });

  it('여러 번 때리는 필살기는 쓰러뜨린 뒤 다음 적을 계속 때림', () => {
    const h = makeParticipant({ id: 'hero', name: 'h', team: 'player', stats: stats({ atk: 10 }), controller: 'local', visual: 'hero', ultimate: 'crow_swarm' });
    const b = new Battle({ seed: 1, participants: [h, enemy('e1', { maxHp: 5 })], reserves: [enemy('e2')] });
    b.beginTurn();
    h.gauge = 100;
    const ev = b.useUltimate()!;
    const targets = ev.flatMap((e) => (e.kind === 'ultimateHit' && e.result.kind === 'damage' ? [e.result.target] : []));
    expect(targets).toEqual(['e1', 'e2', 'e2']);
    // 적 교체는 첫 타격과 두 번째 타격 사이
    expect(ev.map((e) => e.kind)).toEqual(['ultimate', 'ultimateHit', 'death', 'enemyEnter', 'ultimateHit', 'ultimateHit']);
  });
});

describe('적의 노림수', () => {
  it('게이지가 차 있으면 필살기를 예고', () => {
    const b = new Battle({ seed: 1, participants: [hero(), enemy('e1', { atk: 20 })] });
    b.get('e1').gauge = 100;
    const intent = predictIntent(b, b.get('e1'))!;
    expect(intent.kind).toBe('ultimate');
    expect(intent.damage).toBe(60); // 기본 필살기 일격: 20 × 300%
  });

  it('보통은 지금 보드에서 가장 좋은 수를 예고', () => {
    const b = new Battle({ seed: 1, participants: [hero(), enemy('e1')] });
    const intent = predictIntent(b, b.get('e1'))!;
    expect(intent.kind).toBe('chain');
  });
});
