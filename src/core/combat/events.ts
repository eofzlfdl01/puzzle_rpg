import type { CascadeStep, ClearedGroup } from '../board/cascade';
import type { Move } from '../board/moves';
import type { ChainEntry } from '../chain';
import type { Cell, Team } from '../types';

/** 전투 로직이 만들어내는 사건들. 화면은 이 목록을 순서대로 재생만 한다. */
export type EffectResult =
  | {
      kind: 'damage';
      target: string;
      amount: number;
      absorbed: number;
      crit: boolean;
      hp: number;
      shield: number;
      lifesteal?: { actor: string; amount: number; hp: number };
    }
  | { kind: 'shield'; target: string; amount: number; shield: number }
  | { kind: 'heal'; target: string; amount: number; hp: number }
  | { kind: 'gauge'; target: string; amount: number; gauge: number };

export interface CascadeGroupInfo {
  group: ClearedGroup;
  /** 이 매치를 쌓은 직후의 합체 줄 */
  chain: ChainEntry[];
  /** 이 매치로 일어난 합체 횟수 */
  merges: number;
}

export type BattleEvent =
  | { kind: 'turnStart'; actor: string; turn: number; extra: boolean }
  | { kind: 'shieldExpired'; target: string }
  /** ids: 교환 전 a 자리 블록, b 자리 블록 */
  | { kind: 'swap'; move: Move; ids: [number, number] }
  | { kind: 'timeout'; actor: string }
  | { kind: 'cascade'; groups: CascadeGroupInfo[]; falls: CascadeStep['falls']; spawns: CascadeStep['spawns'] }
  | { kind: 'shuffle'; cells: Cell[][] }
  | { kind: 'chainStart'; actor: string; chain: ChainEntry[] }
  | { kind: 'action'; actor: string; index: number; entry: ChainEntry; name: string; results: EffectResult[] }
  | { kind: 'chainEnd'; actor: string }
  | { kind: 'death'; target: string }
  | { kind: 'extraTurn'; actor: string }
  | { kind: 'turnEnd'; next: string }
  | { kind: 'battleEnd'; winner: Team };
