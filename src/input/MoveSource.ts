import { chooseMove } from '../core/ai/ai';
import type { Move } from '../core/board/moves';
import type { Battle } from '../core/combat/Battle';
import type { Participant } from '../core/combat/participant';

/** 한 턴 안에서 참가자가 하는 행동 */
export type TurnAction =
  | { kind: 'move'; move: Move }
  /** 필살기: 턴을 소모하지 않으므로 이후 다시 행동을 요청받는다 */
  | { kind: 'ultimate' }
  /** 회복 물약 (턴 소모 없음) */
  | { kind: 'potion' }
  /** 시간 초과 등으로 이번 턴을 넘김 */
  | { kind: 'pass' };

/**
 * 참가자의 행동이 어디서 오는지 감춘다. 전투 진행 코드는 출처와 무관하게
 * requestAction() → battle.tryMove() / useUltimate() / skipTurn() 순서로만 처리한다.
 */
export interface ActionSource {
  requestAction(battle: Battle, actor: Participant): Promise<TurnAction>;
}

export class LocalSource implements ActionSource {
  constructor(private readonly wait: () => Promise<TurnAction>) {}
  requestAction(): Promise<TurnAction> {
    return this.wait();
  }
}

export class AiSource implements ActionSource {
  constructor(private readonly preview: (move: Move) => Promise<void>) {}
  async requestAction(battle: Battle, actor: Participant): Promise<TurnAction> {
    // 게이지가 차면 바로 필살기
    if (battle.canUseUltimate(actor)) return { kind: 'ultimate' };
    const move = chooseMove(battle, actor, battle.aiRng);
    if (!move) return { kind: 'pass' };
    await this.preview(move);
    return { kind: 'move', move };
  }
}

// TODO(멀티): RemoteSource — 상대가 보낸 행동을 네트워크에서 받아 그대로 돌려준다.
// 모든 클라이언트가 같은 시드로 Battle을 만들고 같은 행동을 적용하면 결과가 같다.
