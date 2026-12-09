import type { ShopEntry } from './economy';
import type { MaterialKey } from './items/defs';
import { starterEquipment, type Inventory } from './items/equip';

/**
 * 저장 데이터. 형식이 바뀌면 migrate()에서 옛 저장을 새 형식으로 고친다.
 */
export interface SaveData {
  version: 1;
  gold: number;
  materials: Record<MaterialKey, number>;
  inventory: Inventory;
  progress: {
    /** 클리어한 스테이지 ("1-3") */
    cleared: string[];
  };
  /** 전투에 들고 가는 회복 물약 */
  potions: number;
  /** 스테이지 클리어 때 가끔 나타나는 비밀상점 (떠나면 사라짐) */
  secretShop: { chapter: number; stock: ShopEntry[] } | null;
  /** 드랍·전투용 시드를 이어서 만들기 위한 카운터 */
  seedCounter: number;
}

export const SAVE_KEY = 'shadow-oath-save';

const emptyMaterials = (): Record<MaterialKey, number> => ({ enhance: 0, protect: 0, downProtect: 0, shard: 0 });

export function newSave(bagSize: number): SaveData {
  return {
    version: 1,
    gold: 0,
    materials: emptyMaterials(),
    inventory: { equipment: starterEquipment(), bag: [], bagSize },
    progress: { cleared: [] },
    potions: 2,
    secretShop: null,
    seedCounter: 1,
  };
}

/** 옛 저장이나 일부가 빠진 저장도 새 형식으로 채워 넣는다. 알아볼 수 없으면 null */
export function migrate(raw: unknown, bagSize: number): SaveData | null {
  const data = raw as Partial<SaveData> | null;
  if (!data || typeof data !== 'object' || data.version !== 1) return null;
  return {
    version: 1,
    gold: data.gold ?? 0,
    materials: { ...emptyMaterials(), ...data.materials },
    inventory: {
      equipment: data.inventory?.equipment ?? {},
      bag: data.inventory?.bag ?? [],
      bagSize: data.inventory?.bagSize ?? bagSize,
    },
    progress: { cleared: [...(data.progress?.cleared ?? [])] },
    potions: data.potions ?? 2,
    secretShop: data.secretShop ?? null,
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
    return (text && migrate(JSON.parse(text), bagSize)) || newSave(bagSize);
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

// ───────────────────────── 내보내기 / 불러오기 (텍스트 코드) ─────────────────────────

const PREFIX = 'SO1';

/** 문자열 → 짧은 점검 값 (복사하다 잘리거나 바뀐 코드를 걸러냄) */
function checksum(s: string): string {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

function toBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

function fromBase64(b64: string): string {
  const bin = atob(b64);
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

/** 저장 데이터 → 복사해서 보관할 수 있는 텍스트 코드 */
export function exportCode(data: SaveData): string {
  const body = toBase64(JSON.stringify(data));
  return `${PREFIX}.${body}.${checksum(body)}`;
}

export type ImportResult = { ok: true; data: SaveData } | { ok: false; reason: string };

/** 텍스트 코드 → 저장 데이터 (잘못된 코드면 이유와 함께 거절) */
export function importCode(code: string, bagSize: number): ImportResult {
  const parts = code.trim().replace(/\s+/g, '').split('.');
  if (parts.length !== 3 || parts[0] !== PREFIX) return { ok: false, reason: '이 게임의 저장 코드가 아닙니다' };
  const [, body, sum] = parts;
  if (checksum(body) !== sum) return { ok: false, reason: '코드가 잘렸거나 바뀌었습니다. 처음부터 끝까지 다시 복사해 주세요' };
  try {
    const data = migrate(JSON.parse(fromBase64(body)), bagSize);
    return data ? { ok: true, data } : { ok: false, reason: '저장 형식을 읽을 수 없습니다' };
  } catch {
    return { ok: false, reason: '코드를 읽을 수 없습니다' };
  }
}
