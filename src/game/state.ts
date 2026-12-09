import { DEFAULT_CONFIG } from '../core/config';
import { HERO } from '../core/data';
import { buildHero, type HeroBuild, type Inventory } from '../core/items/equip';
import { loadSave, writeSave, type SaveData, type Storage } from '../core/save';

function browserStorage(): Storage | null {
  try {
    const s = window.localStorage;
    const probe = '__probe__';
    s.setItem(probe, '1');
    s.removeItem(probe);
    return s;
  } catch {
    return null; // 사생활 보호 모드 등: 저장 없이도 게임은 진행
  }
}

/** 화면들이 같이 쓰는 진행 상태. 바뀔 때마다 persist()로 자동 저장 */
class GameState {
  private readonly storage = browserStorage();
  save: SaveData;

  constructor() {
    this.save = loadSave(this.storage, DEFAULT_CONFIG.balance.items.bagSize);
  }

  get inv(): Inventory {
    return this.save.inventory;
  }

  get canSave(): boolean {
    return this.storage !== null;
  }

  persist(): void {
    writeSave(this.storage, this.save);
  }

  /** 불러온 세이브로 통째로 바꾸고 저장 */
  replace(data: SaveData): void {
    this.save = data;
    this.persist();
  }

  heroBuild(equipment = this.inv.equipment): HeroBuild {
    return buildHero(HERO.stats, HERO.ultimate, equipment, DEFAULT_CONFIG.balance.items);
  }

  nextSeed(): number {
    this.save.seedCounter++;
    return ((Math.random() * 2 ** 31) ^ (this.save.seedCounter * 2654435761)) >>> 0;
  }
}

export const state = new GameState();
