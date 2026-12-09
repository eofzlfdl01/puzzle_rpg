import { describe, expect, it } from 'vitest';
import { buildChain, pushToChain, type ChainEntry } from '../src/core/chain';
import type { BlockType } from '../src/core/types';

const L: Record<string, BlockType> = { 공: 'sword', 마: 'magic', 방: 'shield', 물: 'potion', 해: 'skull' };
const run = (s: string) => buildChain([...s].map((ch) => L[ch]), 4);
const e = (type: BlockType, tier: number): ChainEntry => ({ type, tier });

describe('합체 줄 (기획서 예시)', () => {
  it('공,공 → 강공', () => {
    expect(run('공공')).toEqual([e('sword', 2)]);
  });
  it('공,공,공 → 강공, 공', () => {
    expect(run('공공공')).toEqual([e('sword', 2), e('sword', 1)]);
  });
  it('공,공,공,공 → 극공(3단계)', () => {
    expect(run('공공공공')).toEqual([e('sword', 3)]);
  });
  it('공,공,방,공,공 → 강공, 방, 강공', () => {
    expect(run('공공방공공')).toEqual([e('sword', 2), e('shield', 1), e('sword', 2)]);
  });
  it('공,공,방,공,마,마,방 → 강공, 방, 공, 강마, 방', () => {
    expect(run('공공방공마마방')).toEqual([e('sword', 2), e('shield', 1), e('sword', 1), e('magic', 2), e('shield', 1)]);
  });
});

describe('합체 줄 규칙', () => {
  it('8개 → 4단계(처형)', () => {
    expect(run('공공공공공공공공')).toEqual([e('sword', 4)]);
  });
  it('최대 단계끼리는 합치지 않음', () => {
    expect(run('공'.repeat(16))).toEqual([e('sword', 4), e('sword', 4)]);
  });
  it('같은 종류라도 단계가 다르면 합치지 않음', () => {
    expect(run('공공공')).toEqual([e('sword', 2), e('sword', 1)]);
  });
  it('연달아 합쳐지는 횟수를 돌려줌', () => {
    const q: ChainEntry[] = [e('sword', 2), e('sword', 1)];
    expect(pushToChain(q, 'sword', 4)).toBe(2);
    expect(q).toEqual([e('sword', 3)]);
  });
  it('5개 매치는 바로 2단계로 쌓이고, 앞의 2단계와 만나면 3단계로 합쳐짐', () => {
    const q: ChainEntry[] = [];
    pushToChain(q, 'sword', 4, 2);
    expect(q).toEqual([e('sword', 2)]);
    pushToChain(q, 'sword', 4, 1);
    pushToChain(q, 'sword', 4, 1);
    expect(q).toEqual([e('sword', 3)]);
  });

  it('다섯 종류 모두 같은 규칙', () => {
    expect(run('물물해해해해')).toEqual([e('potion', 2), e('skull', 3)]);
  });
});
