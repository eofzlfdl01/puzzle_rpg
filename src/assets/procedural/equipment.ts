import Phaser from 'phaser';
import { COLORS, lighten } from '../../view/theme';

/**
 * 장비 외형 (캐릭터에 끼는 부위)과 아이템 아이콘을 코드로 그린다.
 * 매니페스트 fallback: "weapon:greatsword", "offhand:grimoire", "helm:helm", "armor:plate", "icon:axe" …
 */

type G = Phaser.GameObjects.Graphics;
type P = { x: number; y: number };
const SIL = COLORS.silhouette;
const RIM = COLORS.rim;
const STEEL = 0x1b1924;
const EDGE = 0xb8bdd6;

function draw(scene: Phaser.Scene, key: string, w: number, h: number, fn: (g: G) => void) {
  if (scene.textures.exists(key)) scene.textures.remove(key);
  const g = scene.make.graphics({ x: 0, y: 0 }, false);
  fn(g);
  g.generateTexture(key, Math.ceil(w), Math.ceil(h));
  g.destroy();
}

const pts = (arr: number[][]): P[] => arr.map(([x, y]) => ({ x, y }));
function poly(g: G, arr: number[][], color: number, alpha = 1) {
  g.fillStyle(color, alpha);
  g.fillPoints(pts(arr), true);
}
function line(g: G, arr: number[][], color: number, alpha: number, width = 2) {
  g.lineStyle(width, color, alpha);
  g.strokePoints(pts(arr), false);
}
function glow(g: G, x: number, y: number, r: number, color: number, layers = 5, alpha = 0.12) {
  for (let i = layers; i >= 1; i--) {
    g.fillStyle(color, alpha);
    g.fillCircle(x, y, r * (0.4 + i * 0.25));
  }
}

// ───────────────────────── 무기 (손잡이가 아래, 칼끝이 위) ─────────────────────────

/** 무기 그림: [가로, 세로, 손잡이 위치(0~1)] */
export const WEAPON_SIZE: Record<string, [number, number, number]> = {
  sword: [30, 140, 0.78],
  knightsword: [36, 150, 0.8],
  greatsword: [40, 190, 0.84],
  axe: [64, 170, 0.86],
  mace: [44, 130, 0.8],
  spikedmace: [62, 140, 0.8],
  bow: [40, 150, 0.5],
  longbow: [46, 190, 0.5],
};

function drawWeaponShape(g: G, kind: string, ox = 0, oy = 0) {
  const o = (arr: number[][]) => arr.map(([x, y]) => [x + ox, y + oy]);
  switch (kind) {
    case 'sword':
      poly(g, o([[15, 0], [21, 10], [21, 96], [9, 96], [9, 10]]), STEEL);
      line(g, o([[19, 10], [19, 94]]), EDGE, 0.85);
      poly(g, o([[2, 96], [28, 96], [28, 103], [2, 103]]), 0x2a2436);
      poly(g, o([[12, 103], [18, 103], [18, 124], [12, 124]]), SIL);
      g.fillStyle(0x2a2436, 1).fillCircle(15 + ox, 128 + oy, 5);
      break;
    case 'knightsword':
      poly(g, o([[18, 0], [25, 12], [25, 104], [11, 104], [11, 12]]), STEEL);
      line(g, o([[23, 12], [23, 102]]), EDGE, 0.9);
      line(g, o([[18, 6], [18, 100]]), 0x6d7290, 0.8, 1);
      poly(g, o([[0, 104], [36, 104], [32, 112], [4, 112]]), 0x3a3048);
      g.fillStyle(0x8a6a3a, 1).fillCircle(18 + ox, 108 + oy, 4);
      poly(g, o([[15, 112], [21, 112], [21, 136], [15, 136]]), SIL);
      g.fillStyle(0x3a3048, 1).fillCircle(18 + ox, 140 + oy, 6);
      break;
    case 'greatsword':
      poly(g, o([[20, 0], [32, 18], [32, 140], [8, 140], [8, 18]]), STEEL);
      line(g, o([[29, 18], [29, 138]]), EDGE, 0.9, 3);
      line(g, o([[20, 10], [20, 136]]), 0x6d7290, 0.7, 2);
      poly(g, o([[0, 140], [40, 140], [40, 150], [0, 150]]), 0x2a2436);
      poly(g, o([[16, 150], [24, 150], [24, 182], [16, 182]]), SIL);
      g.fillStyle(0x2a2436, 1).fillCircle(20 + ox, 185 + oy, 6);
      break;
    case 'bow':
    case 'longbow': {
      // 활: 활대는 앞(오른쪽, 적 쪽)으로 휘고 시위는 뒤(왼쪽, 쏘는 사람 쪽). 손잡이가 가운데
      const h = kind === 'bow' ? 150 : 190;
      const w = kind === 'bow' ? 40 : 46;
      const tipX = 8;
      const limb = [
        [tipX, 2],
        [tipX + 10, h * 0.12],
        [w - 8, h * 0.32],
        [w - 6, h * 0.5],
        [w - 8, h * 0.68],
        [tipX + 10, h * 0.88],
        [tipX, h - 2],
      ];
      g.lineStyle(kind === 'bow' ? 6 : 7, 0x1a1410, 1);
      g.strokePoints(pts(o(limb)), false);
      line(g, o(limb.map(([x, y]) => [x + 2, y])), kind === 'bow' ? 0x6a5a4a : 0x8a5a3a, 0.8, 2);
      line(g, o([[tipX, 2], [tipX, h - 2]]), 0xb8bdd6, 0.6, 1);
      poly(g, o([[w - 13, h * 0.45], [w - 2, h * 0.45], [w - 2, h * 0.55], [w - 13, h * 0.55]]), 0x3a2a20);
      // 활 끝의 뾰족한 장식
      poly(g, o([[tipX, 0], [tipX - 6, -2], [tipX - 2, 8]]), 0x2a2436);
      poly(g, o([[tipX, h], [tipX - 6, h + 2], [tipX - 2, h - 8]]), 0x2a2436);
      break;
    }
    case 'mace':
    case 'spikedmace': {
      // 철퇴: 짧은 자루 + 무거운 머리 (가시 철퇴는 가시가 돋음)
      const cx = kind === 'mace' ? 22 : 31;
      poly(g, o([[cx - 4, 44], [cx + 4, 44], [cx + 4, kind === 'mace' ? 128 : 138], [cx - 4, kind === 'mace' ? 128 : 138]]), 0x2a1f1a);
      poly(g, o([[cx - 14, 4], [cx + 14, 4], [cx + 19, 24], [cx + 14, 46], [cx - 14, 46], [cx - 19, 24]]), STEEL);
      for (const y of [14, 24, 34]) line(g, o([[cx - 15, y], [cx + 15, y]]), 0x6d7290, 0.7, 2);
      line(g, o([[cx + 14, 4], [cx + 19, 24], [cx + 14, 46]]), EDGE, 0.9, 2);
      if (kind === 'spikedmace') {
        for (const [x, y, dx, dy] of [[cx, 4, 0, -4], [cx + 19, 24, 11, 0], [cx - 19, 24, -11, 0], [cx + 12, 6, 8, -4], [cx - 12, 6, -8, -4], [cx + 13, 44, 9, 6], [cx - 13, 44, -9, 6]])
          poly(g, o([[x - 3, y], [x + dx, y + dy], [x + 3, y]]), EDGE);
      }
      g.fillStyle(0x2a2436, 1).fillCircle(cx + ox, (kind === 'mace' ? 130 : 140) + oy, 4);
      break;
    }
    case 'axe':
      poly(g, o([[29, 20], [35, 20], [35, 168], [29, 168]]), 0x2a1f1a);
      poly(g, o([[35, 14], [62, 4], [60, 30], [64, 56], [35, 50]]), STEEL);
      poly(g, o([[29, 18], [10, 28], [14, 40], [29, 44]]), STEEL);
      line(g, o([[62, 4], [60, 30], [64, 56]]), EDGE, 0.9, 3);
      g.fillStyle(0x2a2436, 1).fillCircle(32 + ox, 18 + oy, 5);
      break;
  }
}

// ───────────────────────── 왼손 ─────────────────────────

function drawOffhandShape(g: G, kind: string, ox = 0, oy = 0) {
  const o = (arr: number[][]) => arr.map(([x, y]) => [x + ox, y + oy]);
  switch (kind) {
    case 'shield': {
      const s = o([[4, 4], [60, 4], [60, 40], [32, 78], [4, 40]]);
      poly(g, s, 0x14111c);
      g.lineStyle(3, 0x6a5a88, 0.9).strokePoints(pts(s), true);
      g.fillStyle(0x2a2236, 1).fillCircle(32 + ox, 32 + oy, 9);
      line(g, o([[32, 10], [32, 66]]), 0x6a5a88, 0.6);
      line(g, o([[10, 32], [54, 32]]), 0x6a5a88, 0.6);
      break;
    }
    case 'ironshield': {
      const s = o([[2, 2], [62, 2], [62, 44], [32, 80], [2, 44]]);
      poly(g, s, 0x1d1b26);
      g.lineStyle(4, 0x9aa0b8, 0.9).strokePoints(pts(s), true);
      poly(g, o([[14, 14], [50, 14], [50, 40], [32, 62], [14, 40]]), 0x2a2838);
      for (const [x, y] of [[10, 10], [54, 10], [10, 40], [54, 40]]) g.fillStyle(0x9aa0b8, 1).fillCircle(x + ox, y + oy, 3);
      break;
    }
    case 'grimoire':
    case 'bonegrimoire': {
      const cover = kind === 'grimoire' ? 0x2a1636 : 0x3a3428;
      poly(g, o([[6, 6], [54, 2], [58, 62], [8, 66]]), cover);
      poly(g, o([[10, 62], [56, 58], [56, 64], [10, 70]]), 0xd8cfb8);
      g.lineStyle(2, kind === 'grimoire' ? 0x9b5cff : 0xe8dcc0, 0.9).strokePoints(pts(o([[6, 6], [54, 2], [58, 62], [8, 66]])), true);
      glow(g, 32 + ox, 32 + oy, 8, 0x9b5cff, 4, 0.2);
      if (kind === 'bonegrimoire') {
        g.fillStyle(0xe8dcc0, 1).fillCircle(32 + ox, 30 + oy, 8);
        g.fillStyle(0x1a1410, 1).fillCircle(29 + ox, 29 + oy, 2.5).fillCircle(35 + ox, 29 + oy, 2.5);
      } else {
        poly(g, o([[32, 20], [38, 32], [32, 44], [26, 32]]), 0xc8a0ff);
      }
      break;
    }
  }
}

export const OFFHAND_SIZE: Record<string, [number, number]> = {
  shield: [64, 82],
  ironshield: [64, 84],
  grimoire: [62, 72],
  bonegrimoire: [62, 72],
};

// ───────────────────────── 투구·갑옷 (주인공 부위 교체) ─────────────────────────

function drawHelm(scene: Phaser.Scene, key: string, kind: string) {
  draw(scene, key, 62, 66, (g) => {
    if (kind === 'helm') {
      // 철 투구: 둥근 머리 + 뿔 + 눈 틈
      poly(g, [[10, 64], [8, 30], [16, 12], [32, 6], [48, 12], [56, 30], [54, 64]], 0x14121a);
      poly(g, [[14, 14], [4, 0], [10, 18]], 0x2a2436);
      poly(g, [[48, 12], [60, 0], [54, 18]], 0x2a2436);
      line(g, [[48, 12], [56, 30], [54, 64]], 0x9aa0b8, 0.8);
      poly(g, [[30, 32], [54, 32], [54, 38], [30, 38]], 0x020203);
      glow(g, 40, 35, 3, 0x9fd8ff, 3, 0.22);
      glow(g, 48, 35, 3, 0x9fd8ff, 3, 0.22);
    } else {
      // 두건 (묘지기 두건은 해골 가면)
      poly(g, [[10, 64], [8, 42], [12, 24], [4, 2], [30, 10], [48, 16], [56, 32], [54, 64]], kind === 'gravehood' ? 0x101a12 : SIL);
      line(g, [[4, 2], [30, 10], [48, 16], [56, 32], [54, 64]], kind === 'gravehood' ? 0x5fd16a : RIM, 0.8);
      if (kind === 'gravehood') {
        g.fillStyle(0xd8cfb8, 1).fillEllipse(41, 40, 22, 26);
        g.fillStyle(0x1a1410, 1).fillCircle(36, 37, 3.5).fillCircle(46, 37, 3.5);
      } else {
        poly(g, [[30, 26], [53, 31], [50, 52], [33, 50]], 0x010102);
        g.lineStyle(2, 0xd8f0ff, 1);
        g.lineBetween(36, 38, 43, 36);
        g.lineBetween(46, 36.5, 51, 34.5);
      }
    }
  });
}

function drawArmor(scene: Phaser.Scene, key: string, kind: string) {
  draw(scene, key, 90, 106, (g) => {
    const body = [[22, 0], [68, 0], [78, 30], [74, 70], [86, 104], [4, 104], [16, 70], [12, 30]];
    if (kind === 'gravecoat') {
      poly(g, [[20, 0], [70, 0], [80, 30], [78, 70], [90, 106], [0, 106], [12, 70], [10, 30]], 0x0c140e);
      line(g, [[70, 0], [80, 30], [78, 70], [90, 106]], 0x5fd16a, 0.8);
      poly(g, [[40, 4], [50, 4], [48, 100], [42, 100]], 0x1a2a1c);
    } else {
      poly(g, body, SIL);
      line(g, [[68, 0], [78, 30], [74, 70], [86, 104]], RIM, 0.9);
    }
    if (kind === 'plate') {
      // 어깨 갑옷 + 가슴판
      poly(g, [[4, 6], [34, -2], [30, 22], [6, 26]], 0x1d1b26);
      poly(g, [[56, -2], [86, 6], [84, 26], [60, 22]], 0x1d1b26);
      line(g, [[56, -2], [86, 6], [84, 26]], 0x9aa0b8, 0.9);
      poly(g, [[26, 20], [64, 20], [60, 58], [30, 58]], 0x16141e);
      line(g, [[64, 20], [60, 58]], 0x9aa0b8, 0.6);
    }
    if (kind === 'leather') {
      line(g, [[20, 12], [70, 60]], 0x5a4030, 0.9, 4);
    }
    g.fillStyle(RIM, 0.35).fillRect(16, 62, 58, 6);
  });
}

// ───────────────────────── 아이콘 ─────────────────────────

const ICON = 96;

function iconBg(g: G) {
  g.fillStyle(0x15111c, 1).fillRoundedRect(2, 2, ICON - 4, ICON - 4, 14);
  g.lineStyle(2, 0x2c2140, 1).strokeRoundedRect(2, 2, ICON - 4, ICON - 4, 14);
}

function drawIcon(scene: Phaser.Scene, key: string, visual: string) {
  // 무기·방패는 캐릭터용 텍스처를 그대로 아이콘에 그린다
  if (WEAPON_SIZE[visual]) {
    const [w, h] = WEAPON_SIZE[visual];
    const rt = scene.make.renderTexture({ x: 0, y: 0, width: ICON, height: ICON }, false);
    const bg = scene.make.graphics({ x: 0, y: 0 }, false);
    iconBg(bg);
    rt.draw(bg);
    const img = scene.make.image({ x: ICON / 2, y: ICON / 2, key: `weapon_${visual}` }, false);
    const s = (ICON * 0.95) / Math.hypot(w, h);
    img.setScale(s * 1.25).setRotation(Math.PI / 4);
    rt.draw(img);
    rt.saveTexture(key);
    bg.destroy();
    img.destroy();
    return;
  }
  if (OFFHAND_SIZE[visual]) {
    const [w, h] = OFFHAND_SIZE[visual];
    draw(scene, key, ICON, ICON, (g) => {
      iconBg(g);
      drawOffhandShape(g, visual, (ICON - w) / 2, (ICON - h) / 2);
    });
    return;
  }
  draw(scene, key, ICON, ICON, (g) => {
    iconBg(g);
    const c = ICON / 2;
    switch (visual) {
      case 'hood':
      case 'gravehood':
      case 'helm': {
        // 캐릭터용 투구 텍스처 모양을 크게
        const accent = visual === 'gravehood' ? 0x5fd16a : visual === 'helm' ? 0x9aa0b8 : RIM;
        poly(g, [[c - 22, c + 26], [c - 26, c - 4], [c - 14, c - 24], [c + 4, c - 30], [c + 22, c - 22], [c + 28, c], [c + 24, c + 26]], visual === 'helm' ? 0x14121a : SIL);
        line(g, [[c + 4, c - 30], [c + 22, c - 22], [c + 28, c], [c + 24, c + 26]], accent, 0.9, 3);
        if (visual === 'helm') {
          poly(g, [[c - 14, c - 24], [c - 30, c - 40], [c - 20, c - 16]], 0x2a2436);
          poly(g, [[c + 22, c - 22], [c + 36, c - 38], [c + 28, c - 12]], 0x2a2436);
          poly(g, [[c - 16, c - 2], [c + 24, c - 2], [c + 24, c + 6], [c - 16, c + 6]], 0x020203);
        } else if (visual === 'gravehood') {
          g.fillStyle(0xd8cfb8, 1).fillEllipse(c + 4, c + 2, 30, 34);
          g.fillStyle(0x1a1410, 1).fillCircle(c - 3, c - 2, 4.5).fillCircle(c + 11, c - 2, 4.5);
        } else {
          poly(g, [[c - 12, c - 10], [c + 22, c - 6], [c + 20, c + 18], [c - 10, c + 16]], 0x020203);
          g.fillStyle(0x9fd8ff, 1).fillCircle(c + 2, c + 3, 2.5).fillCircle(c + 12, c + 3, 2.5);
        }
        break;
      }
      case 'leather':
      case 'plate':
      case 'gravecoat': {
        const fill = visual === 'gravecoat' ? 0x0c140e : visual === 'plate' ? 0x1d1b26 : 0x2a2018;
        const accent = visual === 'gravecoat' ? 0x5fd16a : visual === 'plate' ? 0x9aa0b8 : 0x8a6a4a;
        poly(g, [[c - 20, c - 32], [c + 20, c - 32], [c + 34, c - 18], [c + 26, c - 8], [c + 22, c + 34], [c - 22, c + 34], [c - 26, c - 8], [c - 34, c - 18]], fill);
        line(g, [[c + 20, c - 32], [c + 34, c - 18], [c + 26, c - 8], [c + 22, c + 34]], accent, 0.9, 3);
        line(g, [[c - 22, c + 10], [c + 22, c + 10]], accent, 0.6, 3);
        break;
      }
      case 'gloves':
      case 'gauntlets': {
        const fill = visual === 'gauntlets' ? 0x1d1b26 : 0x2a2018;
        const accent = visual === 'gauntlets' ? 0x9aa0b8 : 0x8a6a4a;
        g.fillStyle(fill, 1).fillRoundedRect(c - 22, c - 18, 40, 42, 10);
        for (let i = 0; i < 4; i++) g.fillRoundedRect(c - 20 + i * 10, c - 34, 8, 20, 4);
        g.fillRoundedRect(c + 14, c - 8, 16, 10, 5);
        g.lineStyle(3, accent, 0.9).strokeRoundedRect(c - 22, c - 18, 40, 42, 10);
        break;
      }
      case 'boots':
      case 'greaves': {
        const fill = visual === 'greaves' ? 0x1d1b26 : 0x2a2018;
        const accent = visual === 'greaves' ? 0x9aa0b8 : 0x8a6a4a;
        poly(g, [[c - 18, c - 34], [c + 4, c - 34], [c + 4, c + 14], [c + 30, c + 20], [c + 30, c + 32], [c - 18, c + 32]], fill);
        line(g, [[c + 4, c - 34], [c + 4, c + 14], [c + 30, c + 20], [c + 30, c + 32]], accent, 0.9, 3);
        break;
      }
      case 'mat_enhance':
      case 'mat_protect':
      case 'mat_downProtect': {
        // 두루마리: 종이 + 봉인 (색으로 종류 구분)
        const seal = { mat_enhance: 0xd64545, mat_protect: 0xe8c46a, mat_downProtect: 0x5b9ae0 }[visual] ?? 0xd64545;
        g.fillStyle(0xd8cfb8, 1).fillRoundedRect(c - 26, c - 30, 52, 60, 6);
        g.fillStyle(0xb8ab90, 1).fillRoundedRect(c - 30, c - 34, 60, 12, 6).fillRoundedRect(c - 30, c + 22, 60, 12, 6);
        g.lineStyle(2, 0x8a7a5a, 0.8);
        for (let i = 0; i < 3; i++) g.lineBetween(c - 16, c - 12 + i * 10, c + 16, c - 12 + i * 10);
        glow(g, c + 14, c + 18, 8, seal, 3, 0.25);
        g.fillStyle(seal, 1).fillCircle(c + 14, c + 18, 9);
        if (visual === 'mat_protect') poly(g, [[c + 8, c + 12], [c + 20, c + 12], [c + 20, c + 20], [c + 14, c + 26], [c + 8, c + 20]], 0x3a2a10);
        break;
      }
      case 'mat_shard': {
        glow(g, c, c, 18, 0x9b5cff, 5, 0.16);
        poly(g, [[c, c - 30], [c + 16, c - 4], [c + 6, c + 28], [c - 12, c + 18], [c - 16, c - 8]], 0x7a3ad0);
        poly(g, [[c, c - 30], [c + 16, c - 4], [c + 2, c]], 0xc8a0ff);
        break;
      }
      case 'anvil': {
        poly(g, [[c - 38, c - 14], [c + 30, c - 14], [c + 40, c - 22], [c + 40, c - 6], [c + 18, c + 2], [c + 12, c + 18], [c + 24, c + 30], [c - 24, c + 30], [c - 12, c + 18], [c - 18, c + 2], [c - 38, c - 4]], 0x2a2436);
        line(g, [[c - 38, c - 14], [c + 30, c - 14], [c + 40, c - 22]], 0x9aa0b8, 0.9, 3);
        break;
      }
      case 'bonering':
      case 'silverring': {
        const col = visual === 'bonering' ? 0xd8cfb8 : 0xc0c6d8;
        g.lineStyle(10, col, 1).strokeCircle(c, c + 6, 22);
        g.fillStyle(visual === 'bonering' ? 0xe8dcc0 : 0x5b8cff, 1).fillCircle(c, c - 16, 10);
        if (visual === 'bonering') g.fillStyle(0x1a1410, 1).fillCircle(c - 4, c - 17, 2).fillCircle(c + 4, c - 17, 2);
        break;
      }
      default: {
        // 목걸이: 줄 + 펜던트 (종류별 색과 모양)
        const color: Record<string, number> = {
          pendant_blood: 0xd63a3a,
          pendant_chalice: 0x6a2a9a,
          pendant_rosary: 0xd8cfb8,
          pendant_clock: 0xc8a050,
          pendant_eye: 0x8aff6a,
          pendant_chain: 0x7ad8ff,
        };
        const col = color[visual] ?? 0xe8dcc0;
        g.lineStyle(3, 0x8a8a9a, 0.9);
        g.beginPath();
        g.arc(c, c - 18, 26, Math.PI * 0.15, Math.PI * 0.85, false);
        g.strokePath();
        glow(g, c, c + 14, 14, col, 4, 0.18);
        if (visual === 'pendant_clock') {
          g.fillStyle(col, 1).fillCircle(c, c + 14, 15);
          g.lineStyle(2, 0x1a1410, 1).lineBetween(c, c + 14, c, c + 4).lineBetween(c, c + 14, c + 8, c + 18);
          line(g, [[c - 10, c + 4], [c + 12, c + 26]], 0x1a1410, 0.8);
        } else if (visual === 'pendant_eye') {
          g.fillStyle(0xe8dcc0, 1).fillEllipse(c, c + 14, 32, 18);
          g.fillStyle(col, 1).fillCircle(c, c + 14, 7);
          g.fillStyle(0x000000, 1).fillCircle(c, c + 14, 3);
        } else if (visual === 'pendant_chalice') {
          poly(g, [[c - 14, c], [c + 14, c], [c + 6, c + 16], [c + 3, c + 26], [c + 10, c + 30], [c - 10, c + 30], [c - 3, c + 26], [c - 6, c + 16]], col);
        } else if (visual === 'pendant_chain') {
          for (let i = 0; i < 3; i++) g.lineStyle(4, col, 1).strokeEllipse(c - 10 + i * 10, c + 14, 12, 18);
        } else if (visual === 'pendant_rosary') {
          for (let i = 0; i < 5; i++) g.fillStyle(col, 1).fillCircle(c - 16 + i * 8, c + 4 + Math.abs(i - 2) * 4, 3.5);
          poly(g, [[c - 3, c + 14], [c + 3, c + 14], [c + 3, c + 22], [c + 9, c + 22], [c + 9, c + 27], [c + 3, c + 27], [c + 3, c + 36], [c - 3, c + 36], [c - 3, c + 27], [c - 9, c + 27], [c - 9, c + 22], [c - 3, c + 22]], col);
        } else {
          poly(g, [[c, c], [c + 13, c + 14], [c, c + 32], [c - 13, c + 14]], col);
          poly(g, [[c, c + 6], [c + 6, c + 14], [c, c + 22], [c - 6, c + 14]], lighten(col, 0.4));
        }
        break;
      }
    }
  });
}

/** 등급 테두리 */
export const GRADE_COLORS = { normal: 0xa8a8b0, rare: 0x5b8cff, unique: 0xe8b84a, set: 0x5fd16a } as const;

export function generateEquipment(scene: Phaser.Scene, key: string, group: string, name: string): boolean {
  switch (group) {
    case 'weapon': {
      const size = WEAPON_SIZE[name];
      if (!size) return false;
      draw(scene, key, size[0], size[1], (g) => drawWeaponShape(g, name));
      return true;
    }
    case 'offhand': {
      const size = OFFHAND_SIZE[name];
      if (!size) return false;
      draw(scene, key, size[0], size[1], (g) => drawOffhandShape(g, name));
      return true;
    }
    case 'helm':
      drawHelm(scene, key, name);
      return true;
    case 'armor':
      drawArmor(scene, key, name);
      return true;
    case 'icon':
      drawIcon(scene, key, name);
      return true;
  }
  return false;
}
