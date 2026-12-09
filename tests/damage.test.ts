import { describe, expect, it } from 'vitest';
import { absorbWithShield, defenseReduction, mitigate } from '../src/core/combat/damage';

const cfg = { defenseConstant: 100, minDamage: 1 };

describe('피해 계산', () => {
  it('감소율 = 방어 / (방어 + 상수)', () => {
    expect(defenseReduction(100, 100)).toBe(0.5);
    expect(defenseReduction(0, 100)).toBe(0);
    expect(defenseReduction(300, 100)).toBe(0.75);
  });

  it('방어 100이면 절반', () => {
    expect(mitigate(100, 100, 0, cfg)).toBe(50);
  });

  it('피해는 0이 되지 않음', () => {
    expect(mitigate(1, 100000, 0, cfg)).toBe(1);
  });

  it('원래 피해가 0이면 0', () => {
    expect(mitigate(0, 10, 0, cfg)).toBe(0);
  });

  it('마법은 방어 일부를 무시', () => {
    // 방어 200의 절반(100)만 적용 → 50%
    expect(mitigate(100, 200, 0.5, cfg)).toBe(50);
    expect(mitigate(100, 200, 0, cfg)).toBe(33);
  });

  it('쉴드가 먼저 흡수', () => {
    expect(absorbWithShield(30, 10)).toEqual({ absorbed: 10, toHp: 20, shieldLeft: 0 });
    expect(absorbWithShield(5, 10)).toEqual({ absorbed: 5, toHp: 0, shieldLeft: 5 });
  });
});
