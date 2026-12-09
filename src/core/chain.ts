import type { BlockType } from './types';

/** 합체 줄의 한 칸. tier 1~4 (1=베기, 2=강베기, 3=참격, 4=처형) */
export interface ChainEntry {
  type: BlockType;
  tier: number;
}

/**
 * 2048 방식 합체: 줄 끝에 쌓고, 바로 앞이 같은 종류·같은 단계면 합쳐서 한 단계 올린다.
 * 합친 결과가 또 바로 앞과 같으면 연달아 합친다. 최대 단계끼리는 합치지 않는다.
 * @returns 이번에 일어난 합체 횟수
 */
export function pushToChain(queue: ChainEntry[], type: BlockType, maxTier: number, startTier = 1): number {
  // 5개짜리 매치처럼 처음부터 높은 단계로 쌓일 수도 있다 (그래도 바로 앞과 같으면 합쳐짐)
  queue.push({ type, tier: Math.min(startTier, maxTier) });
  let merges = 0;
  while (queue.length >= 2) {
    const last = queue[queue.length - 1];
    const prev = queue[queue.length - 2];
    if (last.type !== prev.type || last.tier !== prev.tier || last.tier >= maxTier) break;
    queue.pop();
    queue.pop();
    queue.push({ type, tier: last.tier + 1 });
    merges++;
  }
  return merges;
}

export function buildChain(types: BlockType[], maxTier: number): ChainEntry[] {
  const queue: ChainEntry[] = [];
  for (const t of types) pushToChain(queue, t, maxTier);
  return queue;
}
