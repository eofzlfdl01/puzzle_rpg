import Phaser from 'phaser';
import type { BlockType } from '../../core/types';
import type { Layout } from '../../view/layout';
import { BLOCK_COLORS, COLORS, darken, lerpColor, lighten } from '../../view/theme';
import { generateBackground2 } from './backgrounds2';
import { generateEquipment } from './equipment';
import { generateMonster2 } from './monsters2';

/**
 * 매니페스트의 fallback 이름 → 코드로 그린 임시 텍스처.
 * 실제 이미지 파일이 있으면 이 함수들은 호출되지 않는다.
 */

type G = Phaser.GameObjects.Graphics;
type Pt = [number, number];

function tf(pts: Pt[], cx: number, cy: number, s = 1, rot = 0) {
  const cos = Math.cos(rot);
  const sin = Math.sin(rot);
  return pts.map(([x, y]) => ({ x: cx + (x * cos - y * sin) * s, y: cy + (x * sin + y * cos) * s }));
}

function poly(g: G, pts: Pt[], color: number, alpha = 1, cx = 0, cy = 0, s = 1, rot = 0) {
  g.fillStyle(color, alpha);
  g.fillPoints(tf(pts, cx, cy, s, rot), true);
}

function outline(g: G, pts: Pt[], color: number, alpha: number, width = 2) {
  g.lineStyle(width, color, alpha);
  g.strokePoints(tf(pts, 0, 0), true);
}

function glow(g: G, x: number, y: number, r: number, color: number, layers = 6, alpha = 0.08) {
  for (let i = layers; i >= 1; i--) {
    g.fillStyle(color, alpha);
    g.fillCircle(x, y, r * (0.4 + i * 0.25));
  }
}

function draw(scene: Phaser.Scene, key: string, w: number, h: number, fn: (g: G) => void) {
  if (scene.textures.exists(key)) scene.textures.remove(key);
  const g = scene.make.graphics({ x: 0, y: 0 }, false);
  fn(g);
  g.generateTexture(key, Math.ceil(w), Math.ceil(h));
  g.destroy();
}

// ───────────────────────── 퍼즐 블록 ─────────────────────────

const ICONS: Record<BlockType, (g: G, cx: number, cy: number, c: number, s: number) => void> = {
  sword(g, cx, cy, c, s) {
    const rot = Math.PI / 4;
    const blade: Pt[] = [[0, -36], [6, -27], [6, 12], [-6, 12], [-6, -27]];
    poly(g, blade, c, 0.25, cx, cy, s * 1.25, rot);
    poly(g, blade, lighten(c, 0.55), 1, cx, cy, s, rot);
    poly(g, [[0, -34], [3, -27], [3, 10], [0, 10]], lighten(c, 0.85), 1, cx, cy, s, rot);
    poly(g, [[-18, 12], [18, 12], [18, 19], [-18, 19]], c, 1, cx, cy, s, rot);
    poly(g, [[-3.5, 19], [3.5, 19], [3.5, 31], [-3.5, 31]], darken(c, 0.35), 1, cx, cy, s, rot);
    const [pm] = tf([[0, 35]], cx, cy, s, rot);
    g.fillStyle(c, 1);
    g.fillCircle(pm.x, pm.y, 5 * s);
  },
  magic(g, cx, cy, c, s) {
    const star = (outer: number, inner: number): Pt[] =>
      Array.from({ length: 16 }, (_, i) => {
        const r = i % 2 === 0 ? outer : inner;
        const a = (i / 16) * Math.PI * 2 - Math.PI / 2;
        return [Math.cos(a) * r, Math.sin(a) * r] as Pt;
      });
    g.lineStyle(3 * s, c, 0.55);
    g.strokeCircle(cx, cy, 26 * s);
    poly(g, star(38, 12), c, 0.25, cx, cy, s);
    poly(g, star(32, 10), c, 1, cx, cy, s);
    poly(g, star(20, 7), lighten(c, 0.5), 1, cx, cy, s, Math.PI / 8);
    g.fillStyle(lighten(c, 0.85), 1);
    g.fillCircle(cx, cy, 6 * s);
  },
  // 패링 블록 (키는 shield): 엇갈린 두 칼날 + 부딪힌 자리의 불꽃
  shield(g, cx, cy, c, s) {
    const blade: Pt[] = [[-3, -36], [3, -36], [4, 16], [0, 22], [-4, 16]];
    for (const rot of [Math.PI / 4, -Math.PI / 4]) {
      poly(g, blade, c, 0.25, cx, cy, s * 1.15, rot);
      poly(g, blade, lighten(c, 0.35), 1, cx, cy, s, rot);
      poly(g, [[-1, -32], [1, -32], [1, 14], [-1, 14]], lighten(c, 0.8), 1, cx, cy, s, rot);
      poly(g, [[-12, 22], [12, 22], [12, 27], [-12, 27]], darken(c, 0.2), 1, cx, cy, s, rot);
      poly(g, [[-3, 27], [3, 27], [3, 36], [-3, 36]], darken(c, 0.45), 1, cx, cy, s, rot);
    }
    const spark = (r1: number, r2: number): Pt[] =>
      Array.from({ length: 8 }, (_, i) => {
        const r = i % 2 === 0 ? r1 : r2;
        const a = (i / 8) * Math.PI * 2;
        return [Math.cos(a) * r, Math.sin(a) * r] as Pt;
      });
    poly(g, spark(14, 4), lighten(c, 0.9), 1, cx, cy - 6 * s, s);
  },
  potion(g, cx, cy, c, s) {
    g.fillStyle(c, 0.22);
    g.fillCircle(cx, cy + 9 * s, 27 * s);
    g.fillStyle(0x2a2a30, 1);
    g.fillCircle(cx, cy + 9 * s, 22 * s);
    g.fillRect(cx - 8 * s, cy - 24 * s, 16 * s, 18 * s);
    g.fillStyle(c, 1);
    g.fillCircle(cx, cy + 11 * s, 18 * s);
    g.fillStyle(lighten(c, 0.4), 1);
    g.fillCircle(cx, cy + 4 * s, 9 * s);
    g.fillStyle(0x7a5532, 1);
    g.fillRect(cx - 10 * s, cy - 32 * s, 20 * s, 9 * s);
    g.fillStyle(0xffffff, 0.7);
    g.fillCircle(cx - 8 * s, cy + 3 * s, 4 * s);
  },
  skull(g, cx, cy, c, s) {
    const dark = 0x1a1410;
    g.fillStyle(c, 0.2);
    g.fillCircle(cx, cy - 4 * s, 29 * s);
    g.fillStyle(c, 1);
    g.fillCircle(cx, cy - 6 * s, 23 * s);
    g.fillRoundedRect(cx - 14 * s, cy + 2 * s, 28 * s, 22 * s, 5 * s);
    g.fillStyle(dark, 1);
    g.fillCircle(cx - 9 * s, cy - 5 * s, 7 * s);
    g.fillCircle(cx + 9 * s, cy - 5 * s, 7 * s);
    g.fillTriangle(cx, cy + 3 * s, cx - 4 * s, cy + 10 * s, cx + 4 * s, cy + 10 * s);
    g.fillStyle(0xff3a3a, 1);
    g.fillCircle(cx - 9 * s, cy - 5 * s, 2.2 * s);
    g.fillCircle(cx + 9 * s, cy - 5 * s, 2.2 * s);
    g.lineStyle(2 * s, dark, 1);
    for (const x of [-7, 0, 7]) g.lineBetween(cx + x * s, cy + 15 * s, cx + x * s, cy + 24 * s);
  },
};

function drawBlock(scene: Phaser.Scene, key: string, type: BlockType, size: number) {
  const c = BLOCK_COLORS[type];
  const s = size / 104;
  draw(scene, key, size, size, (g) => {
    g.fillStyle(0x000000, 0.55);
    g.fillRoundedRect(3 * s, 6 * s, size - 6 * s, size - 7 * s, 16 * s);
    g.fillStyle(darken(c, 0.84), 1);
    g.fillRoundedRect(3 * s, 2 * s, size - 6 * s, size - 7 * s, 16 * s);
    g.fillStyle(darken(c, 0.74), 1);
    g.fillRoundedRect(8 * s, 6 * s, size - 16 * s, size - 26 * s, 12 * s);
    g.lineStyle(2 * s, darken(c, 0.35), 1);
    g.strokeRoundedRect(3 * s, 2 * s, size - 6 * s, size - 7 * s, 16 * s);
    glow(g, size / 2, size / 2, 26 * s, c, 5, 0.05);
    ICONS[type](g, size / 2, size / 2, c, s);
  });
}

// ───────────────────────── 주인공 부위 ─────────────────────────

const SIL = COLORS.silhouette;
const RIM = COLORS.rim;

function drawHeroPart(scene: Phaser.Scene, key: string, part: string) {
  switch (part) {
    // 둥근 곳 없이 각지고 마른 실루엣: 찢어진 망토, 뾰족한 두건, 가는 사지
    case 'legs': {
      const tatters: Pt[] = [[2, 0], [42, 0], [36, 38], [30, 76], [25, 56], [19, 76], [13, 54], [7, 72], [2, 48]];
      const back: Pt[] = [[24, 0], [32, 0], [31, 58], [35, 72], [20, 74], [26, 58]];
      const front: Pt[] = [[40, 0], [49, 0], [51, 56], [64, 74], [42, 74], [44, 56]];
      draw(scene, key, 70, 76, (g) => {
        poly(g, tatters, 0x040306);
        poly(g, back, 0x0c0a12);
        poly(g, front, SIL);
        outline(g, [[49, 0], [51, 56], [64, 74]], RIM, 0.8);
      });
      break;
    }
    case 'torso': {
      // 뾰족한 어깨 + 좁은 허리 + 들쭉날쭉한 옷자락
      const body: Pt[] = [
        [34, 0], [56, 0], [88, 6], [72, 24], [65, 58], [82, 104], [70, 93], [60, 106], [50, 94], [40, 106],
        [30, 93], [20, 106], [12, 92], [5, 104], [23, 58], [18, 24], [2, 10],
      ];
      draw(scene, key, 90, 106, (g) => {
        poly(g, body, SIL);
        g.fillStyle(RIM, 0.3).fillRect(24, 58, 42, 4);
        g.lineStyle(2, RIM, 0.35).lineBetween(26, 8, 62, 56);
        outline(g, [[56, 0], [88, 6], [72, 24], [65, 58], [82, 104]], RIM, 0.9);
      });
      break;
    }
    case 'head': {
      // 뒤로 꺾인 뾰족한 두건, 안은 완전한 어둠, 가늘게 빛나는 눈
      const hood: Pt[] = [[10, 64], [8, 42], [12, 24], [4, 2], [30, 10], [48, 16], [56, 32], [54, 64]];
      draw(scene, key, 62, 66, (g) => {
        poly(g, hood, SIL);
        outline(g, [[4, 2], [30, 10], [48, 16], [56, 32], [54, 64]], RIM, 0.9);
        poly(g, [[30, 26], [53, 31], [50, 52], [33, 50]], 0x010102);
        glow(g, 40, 37, 5, 0x9fd8ff, 3, 0.12);
        glow(g, 48, 36, 5, 0x9fd8ff, 3, 0.12);
        g.lineStyle(2, 0xd8f0ff, 1);
        g.lineBetween(36, 38, 43, 36);
        g.lineBetween(46, 36.5, 51, 34.5);
      });
      break;
    }
    case 'arm':
      draw(scene, key, 24, 74, (g) => {
        poly(g, [[8, 0], [17, 0], [15, 54], [19, 62], [13, 74], [6, 62], [9, 54]], SIL);
        poly(g, [[15, 64], [22, 70], [16, 70]], SIL);
        g.lineStyle(2, RIM, 0.7).lineBetween(16, 4, 15, 52);
      });
      break;
  }
}

// ───────────────────────── 몬스터 ─────────────────────────

function drawMonster(scene: Phaser.Scene, key: string, kind: string) {
  if (kind === 'ghoul') {
    const torso: Pt[] = [[88, 160], [72, 118], [80, 84], [104, 66], [140, 68], [164, 92], [170, 128], [156, 158], [130, 170]];
    const frontArm: Pt[] = [[92, 100], [66, 126], [44, 160], [30, 192], [44, 194], [58, 166], [82, 136], [106, 116]];
    const backArm: Pt[] = [[150, 96], [172, 134], [166, 176], [176, 178], [186, 134], [164, 92]];
    draw(scene, key, 230, 210, (g) => {
      poly(g, backArm, 0x050407);
      poly(g, [[104, 160], [96, 200], [84, 208], [110, 208], [118, 166]], SIL);
      poly(g, [[140, 160], [150, 200], [142, 208], [166, 208], [160, 164]], 0x050407);
      poly(g, torso, SIL);
      for (const sp of [[[100, 70], [104, 50], [114, 68]], [[120, 66], [126, 42], [134, 68]], [[140, 70], [152, 48], [156, 78]]] as Pt[][]) {
        poly(g, sp, SIL);
      }
      g.fillStyle(SIL, 1);
      g.fillCircle(70, 86, 24);
      poly(g, [[48, 90], [70, 114], [88, 98]], SIL);
      poly(g, frontArm, SIL);
      for (const cl of [[[30, 192], [16, 206], [36, 196]], [[38, 194], [30, 209], [46, 196]], [[44, 194], [46, 209], [52, 194]]] as Pt[][]) {
        poly(g, cl, SIL);
      }
      outline(g, [[104, 66], [140, 68], [164, 92], [170, 128]], RIM, 0.6);
      outline(g, [[56, 72], [72, 62], [88, 70]], RIM, 0.6);
    });
  }
}

function drawSkeleton(scene: Phaser.Scene, key: string) {
  draw(scene, key, 230, 210, (g) => {
    const bone = (pts: Pt[], w: number) => {
      g.lineStyle(w, SIL, 1);
      g.strokePoints(tf(pts, 0, 0), false);
      g.lineStyle(2, 0x6d6478, 0.55);
      g.strokePoints(tf(pts.map(([x, y]) => [x + w * 0.3, y] as Pt), 0, 0), false);
    };
    // 뒷다리, 뒷팔(방패)
    bone([[118, 128], [128, 166], [124, 206]], 9);
    bone([[118, 70], [140, 100], [146, 124]], 8);
    poly(g, [[132, 98], [168, 92], [172, 140], [150, 160], [130, 140]], 0x0b0910);
    outline(g, [[132, 98], [168, 92], [172, 140], [150, 160], [130, 140]], 0x4a3a66, 0.7);
    // 척추·골반·갈비
    bone([[104, 66], [108, 96], [112, 124]], 9);
    poly(g, [[96, 118], [128, 118], [124, 134], [100, 134]], SIL);
    for (let i = 0; i < 4; i++) {
      g.lineStyle(6, SIL, 1);
      g.beginPath();
      g.arc(108, 74 + i * 11, 18 - i * 1.5, Math.PI * 0.15, Math.PI * 0.95, false);
      g.strokePath();
    }
    // 앞다리
    bone([[102, 128], [90, 166], [96, 206]], 10);
    poly(g, [[84, 200], [106, 200], [108, 208], [80, 208]], SIL);
    // 머리
    g.fillStyle(SIL, 1);
    g.fillCircle(100, 46, 19);
    poly(g, [[86, 52], [112, 52], [108, 70], [90, 70]], SIL);
    outline(g, [[100, 27], [114, 34], [119, 48]], 0x6d6478, 0.7);
    // 앞팔 + 녹슨 칼
    bone([[96, 74], [76, 98], [56, 96]], 8);
    poly(g, [[58, 92], [8, 52], [4, 56], [52, 100]], 0x1b1924);
    g.lineStyle(2, 0x8d8aa0, 0.7);
    g.lineBetween(8, 54, 54, 94);
    poly(g, [[48, 86], [62, 102], [58, 106], [44, 90]], 0x2a2436);
  });
}

function drawCrow(scene: Phaser.Scene, key: string) {
  draw(scene, key, 230, 210, (g) => {
    // 펼친 날개 (뒤)
    poly(g, [[120, 110], [150, 40], [200, 14], [188, 50], [214, 44], [190, 80], [210, 84], [170, 116]], 0x050407);
    // 몸통·꼬리
    g.fillStyle(SIL, 1);
    g.fillEllipse(124, 130, 110, 66);
    poly(g, [[170, 120], [226, 150], [220, 162], [200, 158], [210, 172], [166, 148]], SIL);
    // 앞 날개
    poly(g, [[100, 116], [118, 50], [150, 24], [146, 60], [168, 58], [150, 92], [164, 98], [130, 130]], SIL);
    outline(g, [[118, 50], [150, 24], [146, 60], [168, 58]], 0x4a3a66, 0.7);
    // 머리·부리
    g.fillCircle(72, 100, 24);
    poly(g, [[52, 94], [16, 104], [52, 110]], 0x1b1720);
    outline(g, [[60, 80], [80, 78], [92, 90]], 0x4a3a66, 0.6);
    // 다리
    g.lineStyle(4, SIL, 1);
    g.lineBetween(112, 158, 106, 206);
    g.lineBetween(132, 158, 136, 206);
    g.lineBetween(106, 206, 94, 208);
    g.lineBetween(136, 206, 124, 208);
  });
}

/** 중간보스 무덤 파는 자: 구부정한 몸에 삽, 허리에 등불 */
function drawDigger(scene: Phaser.Scene, key: string) {
  draw(scene, key, 240, 230, (g) => {
    // 삽 (뒤)
    g.lineStyle(8, 0x1a1410, 1);
    g.lineBetween(60, 20, 150, 200);
    poly(g, [[40, 4], [74, 0], [80, 34], [52, 44]], 0x2a2436);
    outline(g, [[40, 4], [74, 0], [80, 34]], 0x8d8aa0, 0.7);
    // 다리
    poly(g, [[110, 160], [100, 222], [86, 228], [118, 228], [128, 166]], SIL);
    poly(g, [[150, 160], [162, 222], [152, 228], [182, 228], [168, 164]], 0x050407);
    // 몸통 (구부정)
    poly(g, [[96, 170], [84, 120], [96, 80], [130, 62], [170, 72], [188, 110], [182, 160], [150, 176]], SIL);
    // 넝마 끝자락
    for (let i = 0; i < 6; i++) poly(g, [[96 + i * 15, 168], [104 + i * 15, 192], [112 + i * 15, 170]], SIL);
    // 머리 (두건) + 앞으로 내민 팔
    g.fillStyle(SIL, 1).fillCircle(96, 82, 26);
    poly(g, [[78, 64], [104, 48], [124, 66]], SIL);
    poly(g, [[110, 100], [80, 120], [66, 112], [62, 120], [84, 132], [122, 116]], SIL);
    outline(g, [[130, 62], [170, 72], [188, 110]], RIM, 0.6);
    // 허리 등불
    glow(g, 150, 150, 10, 0xffb347, 5, 0.12);
    g.fillStyle(0x2a2436, 1).fillRect(142, 140, 16, 20);
    g.fillStyle(0xffd27a, 1).fillRect(146, 144, 8, 12);
  });
}

/** 필드보스 묘지기: 키 큰 두건 쓴 형체, 긴 외투, 손에 종 */
function drawKeeper(scene: Phaser.Scene, key: string) {
  draw(scene, key, 260, 300, (g) => {
    // 외투 (뒤로 펄럭)
    poly(g, [[120, 70], [190, 90], [240, 290], [80, 300], [70, 160]], 0x050407);
    // 몸
    poly(g, [[100, 80], [160, 80], [180, 180], [196, 300], [64, 300], [84, 180]], SIL);
    for (let i = 0; i < 8; i++) poly(g, [[64 + i * 17, 296], [72 + i * 17, 300], [80 + i * 17, 296]], SIL);
    outline(g, [[160, 80], [180, 180], [196, 300]], RIM, 0.6);
    // 두건
    poly(g, [[90, 82], [108, 20], [150, 10], [170, 40], [168, 90]], SIL);
    poly(g, [[104, 40], [142, 34], [150, 78], [108, 80]], 0x020203);
    outline(g, [[150, 10], [170, 40], [168, 90]], 0x5fd16a, 0.5);
    // 앞으로 뻗은 팔 + 종
    poly(g, [[104, 110], [60, 150], [44, 170], [56, 176], [72, 160], [116, 130]], SIL);
    g.lineStyle(3, 0x4a4030, 1).lineBetween(46, 172, 40, 190);
    poly(g, [[22, 190], [58, 190], [54, 216], [26, 216]], 0x3a3028);
    g.fillStyle(0x8a7a5a, 1).fillCircle(40, 220, 4);
    outline(g, [[22, 190], [58, 190], [54, 216]], 0xc8a050, 0.7);
    // 허리의 열쇠 꾸러미
    g.lineStyle(2, 0x8a7a5a, 0.9).strokeCircle(150, 190, 10);
  });
}

function drawEyes(scene: Phaser.Scene, key: string, kind: string) {
  const color = (
    { crow: 0xff7a3a, skeleton: 0x7ad8ff, digger: 0xffb347, keeper: 0x7affa0, elite: 0xff2a2a } as Record<string, number>
  )[kind] ?? 0xd8ff6a;
  const two = kind !== 'crow';
  draw(scene, key, 44, 26, (g) => {
    glow(g, 12, 13, 6, color, 5, 0.14);
    if (two) glow(g, 30, 13, 6, color, 5, 0.14);
    g.fillStyle(lighten(color, 0.7), 1);
    g.fillCircle(12, 13, 2.6);
    if (two) g.fillCircle(30, 13, 2.6);
  });
}

// ───────────────────────── 배경 ─────────────────────────

function drawGraveyard(scene: Phaser.Scene, key: string, L: Layout) {
  const { W, H, groundY, battleTop } = L;
  draw(scene, key, W, H, (g) => {
    for (let y = 0; y < groundY; y += 4) {
      g.fillStyle(lerpColor(0x050409, 0x2e1d40, Math.pow(y / groundY, 1.6)), 1);
      g.fillRect(0, y, W, 4);
    }
    for (let i = 0; i < 40; i++) {
      g.fillStyle(0xffffff, Math.random() * 0.4 + 0.1);
      g.fillCircle(Math.random() * W, battleTop + Math.random() * (groundY - battleTop) * 0.5, Math.random() * 1.2 + 0.3);
    }
    const mx = W * 0.68;
    const my = battleTop + (groundY - battleTop) * 0.26;
    glow(g, mx, my, 70, 0xbfb3e0, 8, 0.035);
    g.fillStyle(COLORS.moon, 1);
    g.fillCircle(mx, my, 40);
    g.fillStyle(0xb8acd0, 0.35);
    g.fillCircle(mx - 12, my - 8, 8);
    g.fillCircle(mx + 10, my + 12, 6);
    g.fillCircle(mx + 14, my - 14, 4);

    const hills = (base: number, amp: number, freq: number, color: number) => {
      const pts: { x: number; y: number }[] = [{ x: 0, y: H }];
      for (let x = 0; x <= W; x += 12) pts.push({ x, y: base - Math.sin(x * freq) * amp - Math.sin(x * freq * 2.7 + 1) * amp * 0.4 });
      pts.push({ x: W, y: H });
      g.fillStyle(color, 1);
      g.fillPoints(pts, true);
    };
    hills(groundY - 90, 22, 0.011, 0x1a1226);
    hills(groundY - 45, 14, 0.019, 0x110c19);

    // 죽은 나무
    g.lineStyle(9, 0x0b0911, 1);
    g.lineBetween(56, groundY, 70, groundY - 150);
    g.lineStyle(5, 0x0b0911, 1);
    g.lineBetween(68, groundY - 110, 120, groundY - 160);
    g.lineBetween(66, groundY - 90, 20, groundY - 130);
    g.lineStyle(3, 0x0b0911, 1);
    g.lineBetween(100, groundY - 140, 108, groundY - 185);
    g.lineBetween(70, groundY - 150, 60, groundY - 195);

    // 비석과 십자가
    const stone = 0x0c0a12;
    for (const [x, w, h] of [[150, 26, 40], [300, 22, 32], [450, 30, 46], [640, 24, 36]] as const) {
      g.fillStyle(stone, 1);
      g.fillRoundedRect(x - w / 2, groundY - h, w, h + 4, { tl: w / 2, tr: w / 2, bl: 0, br: 0 });
      g.lineStyle(1.5, RIM, 0.5);
      g.lineBetween(x + w / 2 - 1, groundY - h + w / 2, x + w / 2 - 1, groundY);
    }
    for (const [x, h] of [[230, 56], [560, 64]] as const) {
      g.fillStyle(stone, 1);
      g.fillRect(x - 4, groundY - h, 8, h);
      g.fillRect(x - 16, groundY - h + 14, 32, 7);
    }

    // 땅과 풀
    g.fillStyle(0x0a0810, 1);
    g.fillRect(0, groundY - 4, W, H - groundY + 4);
    g.fillStyle(0x0a0810, 1);
    for (let x = 0; x < W; x += 7) {
      const h = 5 + ((x * 37) % 11);
      g.fillTriangle(x, groundY - 2, x + 3, groundY - 2 - h, x + 6, groundY - 2);
    }
    // 아래쪽(보드 영역)은 더 어둡게
    g.fillStyle(0x060509, 1);
    g.fillRect(0, L.battleBottom, W, H - L.battleBottom);
    g.lineStyle(2, 0x2a1f3a, 1);
    g.lineBetween(0, L.battleBottom, W, L.battleBottom);
  });
}

// ───────────────────────── 이펙트 ─────────────────────────

function drawFx(scene: Phaser.Scene, key: string, kind: string, L: Layout) {
  switch (kind) {
    case 'fog':
      draw(scene, key, 300, 110, (g) => {
        for (let i = 0; i < 12; i++) {
          g.fillStyle(0xffffff, 0.035);
          g.fillEllipse(150, 55, 300 - i * 22, 110 - i * 8);
        }
      });
      break;
    case 'spark':
      draw(scene, key, 24, 24, (g) => {
        glow(g, 12, 12, 8, 0xffffff, 4, 0.25);
        g.fillStyle(0xffffff, 1);
        g.fillCircle(12, 12, 3);
      });
      break;
    case 'shard':
      draw(scene, key, 14, 14, (g) => {
        g.fillStyle(0xffffff, 1);
        g.fillTriangle(0, 14, 7, 0, 14, 10);
      });
      break;
    case 'slash':
      draw(scene, key, 200, 200, (g) => {
        for (const [w, a] of [[18, 0.12], [10, 0.4], [4, 1]] as const) {
          g.lineStyle(w, 0xffffff, a);
          g.beginPath();
          g.arc(100, 100, 80, -1.3, 1.3, false);
          g.strokePath();
        }
      });
      break;
    case 'arrow':
      // 화살 (오른쪽을 향함): 깃 + 대 + 촉
      draw(scene, key, 90, 14, (g) => {
        g.fillStyle(0x8a8290, 1).fillTriangle(0, 1, 14, 7, 0, 13);
        g.lineStyle(3, 0x2a2026, 1).lineBetween(6, 7, 76, 7);
        g.fillStyle(0xd8dcef, 1).fillTriangle(72, 1, 90, 7, 72, 13);
      });
      break;
    case 'smoke':
      // 검은 연기 덩어리 (보통 섞기로 쓰면 어둡게 깔림)
      draw(scene, key, 64, 64, (g) => {
        for (let i = 6; i >= 1; i--) {
          g.fillStyle(0xffffff, 0.12);
          g.fillCircle(32 + Math.sin(i) * 4, 32 + Math.cos(i * 1.3) * 4, 5 + i * 4.5);
        }
      });
      break;
    case 'orb':
      draw(scene, key, 64, 64, (g) => {
        glow(g, 32, 32, 22, 0xffffff, 6, 0.12);
        g.fillStyle(0xffffff, 1);
        g.fillCircle(32, 32, 9);
      });
      break;
    case 'ring':
      draw(scene, key, 128, 128, (g) => {
        g.lineStyle(14, 0xffffff, 0.15);
        g.strokeCircle(64, 64, 54);
        g.lineStyle(5, 0xffffff, 0.9);
        g.strokeCircle(64, 64, 54);
      });
      break;
    case 'vignette': {
      // 가운데는 투명, 가장자리로 갈수록 진해지는 원형 그라데이션 (흰색 → 쓸 때 색을 입힘)
      if (scene.textures.exists(key)) scene.textures.remove(key);
      const size = 256;
      const tex = scene.textures.createCanvas(key, size, size)!;
      const ctx = tex.getContext();
      const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.22, size / 2, size / 2, size * 0.72);
      grad.addColorStop(0, 'rgba(255,255,255,0)');
      grad.addColorStop(0.6, 'rgba(255,255,255,0.35)');
      grad.addColorStop(1, 'rgba(255,255,255,1)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);
      tex.refresh();
      break;
    }
    case 'select': {
      const s = L.cell;
      draw(scene, key, s, s, (g) => {
        g.lineStyle(10, 0xffffff, 0.2);
        g.strokeRoundedRect(5, 5, s - 10, s - 10, 16);
        g.lineStyle(4, 0xffffff, 1);
        g.strokeRoundedRect(5, 5, s - 10, s - 10, 16);
      });
      break;
    }
  }
}

/** fallback 이름(예: "block:sword")에 맞는 텍스처를 그린다 */
export function generateProcedural(scene: Phaser.Scene, key: string, fallback: string, layout: Layout): void {
  const [group, name] = fallback.split(':');
  if (generateEquipment(scene, key, group, name)) return;
  if (generateMonster2(scene, key, group, name)) return;
  if (group === 'bg' && generateBackground2(scene, key, name, layout)) return;
  switch (group) {
    case 'block':
      return drawBlock(scene, key, name as BlockType, layout.cell - 6);
    case 'hero':
      return drawHeroPart(scene, key, name);
    case 'monster':
      if (name === 'skeleton') return drawSkeleton(scene, key);
      if (name === 'crow') return drawCrow(scene, key);
      if (name === 'digger') return drawDigger(scene, key);
      if (name === 'keeper') return drawKeeper(scene, key);
      return drawMonster(scene, key, name);
    case 'eyes':
      return drawEyes(scene, key, name);
    case 'bg':
      return drawGraveyard(scene, key, layout);
    case 'fx':
    case 'ui':
      return drawFx(scene, key, name, layout);
    default:
      console.warn(`알 수 없는 fallback: ${fallback}`);
  }
}
