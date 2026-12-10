import type { CascadeStep, ClearedGroup } from '../board/cascade';
import type { Move } from '../board/moves';
import type { ChainEntry } from '../chain';
import type { BlockType, Cell, Team } from '../types';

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
      /** 패링으로 흘린 피해 */
      parried?: number;
    }
  | { kind: 'shield'; target: string; amount: number; shield: number }
  | { kind: 'parry'; target: string; pct: number; counter: boolean }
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
  /** 필살기: 턴을 소모하지 않음. 사용하면 게이지 0 */
  | { kind: 'ultimate'; actor: string; id: string; name: string }
  /** 필살기의 효과 하나 (여러 번 때리면 여러 개, 사이에 적 교체가 끼어들 수 있음) */
  | { kind: 'ultimateHit'; actor: string; result: EffectResult }
  /** 매 턴 피해: 독(보스 패턴) 또는 보드에 남은 저주 블록 */
  | { kind: 'dot'; target: string; source: 'poison' | 'curse'; amount: number; hp: number; shield: number }
  /** 저주·사슬 블록이 생김 */
  | { kind: 'blockMod'; actor: string; changes: { id: number; r: number; c: number; mod: 'curse' | 'chain' }[] }
  /** 보스가 힘을 모음 (다음은 필살기) */
  | { kind: 'charge'; actor: string }
  /** 보스가 보드를 뒤섞음 */
  | { kind: 'scramble'; actor: string; cells: Cell[][] }
  /** 회복 물약 사용 (턴 소모 없음) */
  | { kind: 'potion'; actor: string; result: EffectResult }
  /** 장비 옵션·유니크 효과로 생긴 추가 효과 (이름과 결과) */
  | { kind: 'bonus'; actor: string; name: string; results: EffectResult[] }
  | { kind: 'status'; target: string; status: 'stun' | 'weaken' | 'reflect'; turns: number; value: number }
  | { kind: 'statusEnd'; target: string; status: 'stun' | 'weaken' | 'reflect' }
  /** 기절: 이번 턴을 건너뜀 */
  | { kind: 'stunned'; actor: string }
  /** 영혼 변환: 보드의 from 블록이 모두 to로 바뀜 */
  | { kind: 'convert'; from: BlockType; to: BlockType; cells: Cell[][] }
  | { kind: 'death'; target: string }
  /** 연전: 쓰러진 적 대신 다음 적이 등장 (오버킬 이월 시 남은 공격은 이 적에게) */
  | { kind: 'enemyEnter'; id: string; replaced: string; remaining: number }
  /** 보스가 소환수를 불러냄 (소환수가 앞에 서서 공격을 먼저 받음) */
  | { kind: 'summon'; id: string; by: string }
  | { kind: 'extraTurn'; actor: string }
  /** 잔향: 줄의 마지막 효과를 다음 턴으로 남김 */
  | { kind: 'echoHeld'; actor: string; entry: ChainEntry; name: string }
  /** 운명 정렬: 보드를 다시 짬 (5개 매치 자리가 생김) */
  | { kind: 'arrange'; actor: string; cells: Cell[][] }
  | { kind: 'turnEnd'; next: string }
  | { kind: 'battleEnd'; winner: Team };
