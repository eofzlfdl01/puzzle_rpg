import { chooseMove } from '../core/ai/ai';
import type { Move } from '../core/board/moves';
import type { Battle } from '../core/combat/Battle';
import type { Participant } from '../core/combat/participant';

/**
 * 참가자의 수가 어디서 오는지 감춘다. 전투 진행 코드는 출처와 무관하게
 * requestMove() → battle.tryMove() 순서로만 처리한다.
 * null = 시간 초과 등으로 이번 턴을 넘김.
 */
export interface MoveSource {
  requestMove(battle: Battle, actor: Participant): Promise<Move | null>;
}

export class LocalSource implements MoveSource {
  constructor(private readonly wait: () => Promise<Move | null>) {}
  requestMove(): Promise<Move | null> {
    // TODO(2단계): 촛불 제한 시간 — 시간이 다 되면 null
    return this.wait();
  }
}

export class AiSource implements MoveSource {
  constructor(private readonly preview: (move: Move) => Promise<void>) {}
  async requestMove(battle: Battle, actor: Participant): Promise<Move | null> {
    const move = chooseMove(battle, actor, battle.aiRng);
    if (move) await this.preview(move);
    return move;
  }
}

// TODO(멀티): RemoteSource — 상대가 보낸 수를 네트워크에서 받아 그대로 돌려준다.
// 모든 클라이언트가 같은 시드로 Battle을 만들고 같은 수를 적용하면 결과가 같다.
