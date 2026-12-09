import { starterEquipment, type Inventory } from './items/equip';

/**
 * 저장 데이터. 버전이 바뀌면 migrate()에서 옛 저장을 새 형식으로 고친다.
 * TODO(4단계): 스테이지 진행도, 세이브 내보내기/불러오기
 */
export interface SaveData {
  version: 1;
  gold: number;
  inventory: Inventory;
  /** 드랍·전투용 시드를 이어서 만들기 위한 카운터 */
  seedCounter: number;
}

export const SAVE_KEY = 'shadow-oath-save';

export function newSave(bagSize: number): SaveData {
  return { version: 1, gold: 0, inventory: { equipment: starterEquipment(), bag: [], bagSize }, seedCounter: 1 };
}

export function migrate(raw: unknown, bagSize: number): SaveData {
  const data = raw as Partial<SaveData> | null;
  if (!data || typeof data !== 'object' || data.version !== 1) return newSave(bagSize);
  return {
    version: 1,
    gold: data.gold ?? 0,
    inventory: {
      equipment: data.inventory?.equipment ?? {},
      bag: data.inventory?.bag ?? [],
      bagSize: data.inventory?.bagSize ?? bagSize,
    },
    seedCounter: data.seedCounter ?? 1,
  };
}

/** 저장소 접근 (브라우저 저장소가 막혀 있어도 게임은 돌아가게) */
export interface Storage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function loadSave(storage: Storage | null, bagSize: number): SaveData {
  try {
    const text = storage?.getItem(SAVE_KEY);
    return migrate(text ? JSON.parse(text) : null, bagSize);
  } catch {
    return newSave(bagSize);
  }
}

export function writeSave(storage: Storage | null, data: SaveData): boolean {
  try {
    storage?.setItem(SAVE_KEY, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}
