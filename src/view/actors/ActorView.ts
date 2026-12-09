import type Phaser from 'phaser';

/** 전투 화면의 캐릭터 하나 (주인공·몬스터 공통) */
export interface ActorView {
  readonly container: Phaser.GameObjects.Container;
  readonly homeX: number;
  /** 머리 위 (데미지 숫자, 기술 이름 위치) */
  readonly topY: number;
  /** 몸 가운데 (타격 이펙트 위치) */
  readonly centerY: number;
  /** 공격 동작. 타격 순간에 resolve 되고, 제자리로 돌아오는 동작은 뒤에서 계속된다 */
  attack(kind: 'physical' | 'magic', targetX: number, tier: number, onStrike?: (n: number) => void): Promise<void>;
  /** 필살기 기 모으기 */
  charge(): Promise<void>;
  guard(): Promise<void>;
  drink(): Promise<void>;
  hurt(): void;
  die(): Promise<void>;
}
