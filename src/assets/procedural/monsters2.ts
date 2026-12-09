import Phaser from 'phaser';
import { COLORS } from '../../view/theme';

/**
 * 2~5챕터 몬스터 실루엣. 사람형은 부위 조합(머리 장식·무기·날개·떠 있음 등)으로 만들고,
 * 사람이 아닌 것(쥐 떼·늪 괴물·거머리·어미·눈·미믹)은 따로 그린다. 모두 왼쪽을 본다.
 * MONSTER_EYES: 몸 그림의 발밑 가운데 기준 눈 위치 (MonsterView가 씀)
 */

type G = Phaser.GameObjects.Graphics;
const SIL = COLORS.silhouette;
export const MONSTER_EYES: Record<string, { x: number; y: number }> = {};

const W = 260;
const H = 300;
const CX = W / 2;
const GY = H - 2;

function draw(scene: Phaser.Scene, key: string, fn: (g: G) => void) {
  if (scene.textures.exists(key)) scene.textures.remove(key);
  const g = scene.make.graphics({ x: 0, y: 0 }, false);
  fn(g);
  g.generateTexture(key, W, H);
  g.destroy();
}
const P = (arr: number[][]) => arr.map(([x, y]) => ({ x, y }));
function poly(g: G, arr: number[][], color = SIL, alpha = 1) {
  g.fillStyle(color, alpha).fillPoints(P(arr), true);
}
function rim(g: G, arr: number[][], color: number, alpha = 0.6, width = 2) {
  g.lineStyle(width, color, alpha).strokePoints(P(arr), false);
}

interface Humanoid {
  height: number; // 머리 꼭대기까지 (픽셀)
  bulk: number; // 몸집
  hunch: number; // 앞으로 굽은 정도 0~1
  head: 'hood' | 'hat' | 'mitre' | 'crown' | 'helm' | 'horns' | 'mask' | 'bare';
  weapon: 'staff' | 'axe' | 'cleaver' | 'sword' | 'torch' | 'crozier' | 'keys' | 'none';
  robe?: boolean;
  wings?: boolean;
  float?: boolean;
  rimColor?: number;
  accent?: number;
}

function humanoid(g: G, s: Humanoid): { x: number; y: number } {
  const rimC = s.rimColor ?? COLORS.rim;
  const top = GY - s.height;
  const shoulderY = top + s.height * 0.24;
  const hipY = GY - s.height * 0.4;
  const sw = 38 * s.bulk;
  const ww = 22 * s.bulk;
  const lean = -s.hunch * 34; // 머리는 앞(왼쪽)으로
  const hx = CX + lean;
  const headR = 18 + 4 * s.bulk;
  const headY = shoulderY - headR * 0.7;

  // 날개 (뒤)
  if (s.wings) {
    poly(g, [[CX + 10, shoulderY + 10], [CX + 70, shoulderY - 70], [CX + 125, shoulderY - 50], [CX + 100, shoulderY - 20], [CX + 122, shoulderY + 6], [CX + 92, shoulderY + 20], [CX + 104, shoulderY + 50], [CX + 40, shoulderY + 40]], 0x050407);
    rim(g, [[CX + 70, shoulderY - 70], [CX + 125, shoulderY - 50]], rimC, 0.5);
  }
  // 다리 또는 떠 있는 찢어진 자락
  if (s.float) {
    poly(g, [[CX - ww, hipY - 10], [CX + ww, hipY - 10], [CX + ww + 10, GY - 60], [CX + 12, GY - 30], [CX + 4, GY - 70], [CX - 8, GY - 20], [CX - 16, GY - 64], [CX - ww - 10, GY - 40]], SIL);
  } else if (s.robe) {
    const pts: number[][] = [[CX - ww, hipY - 30], [CX + ww, hipY - 30]];
    pts.push([CX + sw + 6, GY]);
    for (let i = 0; i < 6; i++) pts.push([CX + sw + 6 - (i + 0.5) * ((sw * 2 + 12) / 6), GY - (i % 2 === 0 ? 14 : 0)]);
    pts.push([CX - sw - 6, GY]);
    poly(g, pts, SIL);
  } else {
    poly(g, [[CX + 4, hipY], [CX + 18 * s.bulk, hipY], [CX + 22 * s.bulk, GY], [CX + 2, GY]], 0x050407);
    poly(g, [[CX - 18 * s.bulk, hipY], [CX - 2, hipY], [CX - 6, GY - 8], [CX - 26 * s.bulk, GY], [CX - 20 * s.bulk, GY - 8]], SIL);
  }
  // 몸통 (어깨가 넓고 허리가 좁은 역삼각형, 굽은 만큼 앞으로)
  poly(g, [[hx - sw, shoulderY], [hx + sw * 0.9, shoulderY - 4], [CX + ww, hipY], [CX - ww, hipY]], SIL);
  // 어깨 가시
  poly(g, [[hx - sw, shoulderY], [hx - sw - 14, shoulderY - 16], [hx - sw + 12, shoulderY - 4]], SIL);
  rim(g, [[hx + sw * 0.9, shoulderY - 4], [CX + ww, hipY]], rimC, 0.6);

  // 뒷팔
  poly(g, [[hx + sw * 0.7, shoulderY], [hx + sw + 12, shoulderY + 50], [hx + sw + 6, shoulderY + 90], [hx + sw - 4, shoulderY + 88], [hx + sw - 2, shoulderY + 50]], 0x050407);

  // 머리
  const face = { x: hx - headR * 0.35, y: headY + 2 };
  switch (s.head) {
    case 'hood':
      poly(g, [[hx - headR, headY + headR], [hx - headR - 4, headY - 4], [hx + 6, headY - headR - 18], [hx + headR + 4, headY], [hx + headR, headY + headR]]);
      poly(g, [[hx - headR + 2, headY - 2], [hx + 4, headY - 6], [hx + 2, headY + headR - 4], [hx - headR + 4, headY + headR - 6]], 0x010102);
      break;
    case 'hat':
      g.fillStyle(SIL, 1).fillCircle(hx, headY, headR);
      poly(g, [[hx - headR - 22, headY - headR + 6], [hx + headR + 18, headY - headR + 2], [hx + 4, headY - headR - 4], [hx + 30, headY - headR - 64], [hx - 8, headY - headR - 4]]);
      break;
    case 'mitre':
      g.fillStyle(SIL, 1).fillCircle(hx, headY, headR);
      poly(g, [[hx - headR, headY - headR + 6], [hx - headR + 4, headY - headR - 30], [hx, headY - headR - 52], [hx + headR - 4, headY - headR - 30], [hx + headR, headY - headR + 6]]);
      rim(g, [[hx, headY - headR - 50], [hx, headY - headR + 4]], s.accent ?? 0xc8a050, 0.8);
      break;
    case 'crown':
      g.fillStyle(SIL, 1).fillCircle(hx, headY, headR);
      poly(g, [[hx - headR - 2, headY - headR + 8], [hx - headR, headY - headR - 22], [hx - headR / 2, headY - headR - 8], [hx, headY - headR - 30], [hx + headR / 2, headY - headR - 8], [hx + headR, headY - headR - 22], [hx + headR + 2, headY - headR + 8]], 0x0c0810);
      rim(g, [[hx - headR, headY - headR - 22], [hx - headR / 2, headY - headR - 8], [hx, headY - headR - 30], [hx + headR / 2, headY - headR - 8], [hx + headR, headY - headR - 22]], s.accent ?? 0x9b5cff, 0.9);
      break;
    case 'helm':
      poly(g, [[hx - headR - 2, headY + headR], [hx - headR - 4, headY - headR + 4], [hx, headY - headR - 8], [hx + headR + 4, headY - headR + 4], [hx + headR + 2, headY + headR]], 0x0e0c14);
      g.fillStyle(0x010102, 1).fillRect(hx - headR, headY - 2, headR * 1.6, 5);
      rim(g, [[hx, headY - headR - 8], [hx + headR + 4, headY - headR + 4], [hx + headR + 2, headY + headR]], 0x8a8aa0, 0.7);
      break;
    case 'horns':
      g.fillStyle(SIL, 1).fillCircle(hx, headY, headR);
      poly(g, [[hx - 6, headY - headR + 4], [hx - 30, headY - headR - 30], [hx - 14, headY - headR - 4]]);
      poly(g, [[hx + 8, headY - headR + 4], [hx + 26, headY - headR - 34], [hx + 18, headY - headR - 2]]);
      break;
    case 'mask':
      g.fillStyle(SIL, 1).fillCircle(hx, headY, headR);
      poly(g, [[hx - headR - 2, headY - 6], [hx - headR - 34, headY + 10], [hx - headR - 2, headY + 12]], 0x2a2420); // 부리 가면
      break;
    default:
      g.fillStyle(SIL, 1).fillCircle(hx, headY, headR);
  }

  // 앞팔 + 무기
  const handX = hx - sw - 18;
  const handY = shoulderY + 70;
  poly(g, [[hx - sw + 10, shoulderY + 2], [hx - sw - 4, shoulderY + 4], [handX - 4, handY], [handX + 10, handY + 4]]);
  const steel = 0x1b1924;
  const edge = 0x9a9ab8;
  switch (s.weapon) {
    case 'staff':
    case 'crozier':
    case 'torch': {
      g.lineStyle(6, 0x1a1410, 1).lineBetween(handX + 2, GY - 6, handX + 2, top - 10);
      if (s.weapon === 'crozier') {
        g.lineStyle(5, 0xc8a050, 0.9);
        g.beginPath();
        g.arc(handX - 12, top - 10, 14, 0, Math.PI * 1.3, true);
        g.strokePath();
      } else if (s.weapon === 'torch') {
        for (let i = 4; i >= 1; i--) g.fillStyle(0xff7a2a, 0.12).fillCircle(handX + 2, top - 18, 6 + i * 6);
        g.fillStyle(0xffc070, 1).fillCircle(handX + 2, top - 16, 6);
      } else {
        g.fillStyle(s.accent ?? 0x4fc26b, 0.8).fillCircle(handX + 2, top - 14, 7);
      }
      break;
    }
    case 'axe':
      g.lineStyle(7, 0x1a1410, 1).lineBetween(handX + 2, handY + 30, handX + 10, top - 40);
      poly(g, [[handX + 10, top - 40], [handX - 50, top - 70], [handX - 58, top - 10], [handX + 6, top]], steel);
      rim(g, [[handX - 50, top - 70], [handX - 58, top - 10]], edge, 0.9, 3);
      break;
    case 'cleaver':
      poly(g, [[handX - 2, handY - 4], [handX - 60, handY - 20], [handX - 66, handY + 26], [handX - 4, handY + 14]], steel);
      rim(g, [[handX - 60, handY - 20], [handX - 66, handY + 26]], edge, 0.9, 3);
      break;
    case 'sword':
      poly(g, [[handX, handY - 6], [handX - 90, handY - 46], [handX - 94, handY - 40], [handX - 4, handY + 4]], steel);
      rim(g, [[handX - 90, handY - 46], [handX - 2, handY - 4]], edge, 0.9);
      break;
    case 'keys':
      g.lineStyle(3, 0x6a5a40, 1).strokeCircle(handX, handY + 14, 12);
      for (let i = 0; i < 3; i++) g.lineStyle(3, 0x6a5a40, 1).lineBetween(handX - 6 + i * 6, handY + 24, handX - 8 + i * 6, handY + 44);
      g.lineStyle(3, 0x4a4a5a, 0.9).lineBetween(handX, handY + 20, handX + 30, GY - 4);
      break;
  }
  return face;
}

function drawSpecial(g: G, name: string): { x: number; y: number } {
  switch (name) {
    case 'rats': {
      // 쥐 세 마리가 겹친 떼
      const rat = (x: number, y: number, s: number) => {
        g.fillStyle(SIL, 1).fillEllipse(x, y, 70 * s, 34 * s);
        poly(g, [[x - 30 * s, y - 6 * s], [x - 52 * s, y + 4 * s], [x - 30 * s, y + 10 * s]]);
        g.fillCircle(x - 26 * s, y - 14 * s, 6 * s);
        g.lineStyle(3 * s, SIL, 1).lineBetween(x + 34 * s, y, x + 70 * s, y - 20 * s);
      };
      rat(CX + 30, GY - 20, 1);
      rat(CX - 30, GY - 40, 1.1);
      rat(CX + 10, GY - 64, 0.9);
      return { x: CX - 74, y: GY - 48 };
    }
    case 'bog': {
      poly(g, [[CX - 100, GY], [CX - 90, GY - 90], [CX - 50, GY - 170], [CX + 10, GY - 190], [CX + 70, GY - 150], [CX + 100, GY - 60], [CX + 110, GY]]);
      for (let i = 0; i < 5; i++) poly(g, [[CX - 80 + i * 40, GY - 6], [CX - 70 + i * 40, GY - 50 - (i % 2) * 30], [CX - 60 + i * 40, GY - 6]], 0x0c140c);
      poly(g, [[CX - 70, GY - 120], [CX - 120, GY - 80], [CX - 126, GY - 40], [CX - 110, GY - 70], [CX - 64, GY - 96]]);
      rim(g, [[CX + 10, GY - 190], [CX + 70, GY - 150], [CX + 100, GY - 60]], 0x4fc26b, 0.5);
      return { x: CX - 40, y: GY - 150 };
    }
    case 'leech': {
      for (let i = 0; i < 6; i++) g.fillStyle(i % 2 ? SIL : 0x0c0810, 1).fillEllipse(CX - i * 8, GY - 20 - i * 34, 90 - i * 6, 46);
      poly(g, [[CX - 64, GY - 210], [CX - 20, GY - 240], [CX + 10, GY - 210], [CX - 26, GY - 196]]);
      g.fillStyle(0x3a0808, 1).fillCircle(CX - 42, GY - 214, 12);
      for (let i = 0; i < 6; i++) g.fillStyle(0xd8cfb8, 1).fillTriangle(CX - 52 + i * 4, GY - 220, CX - 50 + i * 4, GY - 210, CX - 48 + i * 4, GY - 220);
      return { x: CX - 26, y: GY - 228 };
    }
    case 'mother': {
      g.fillStyle(SIL, 1).fillEllipse(CX + 10, GY - 100, 200, 190);
      for (const [x, y, r] of [[CX - 60, GY - 150, 26], [CX + 70, GY - 170, 30], [CX + 80, GY - 60, 24], [CX - 40, GY - 40, 22]]) {
        g.fillStyle(0x1a2a10, 1).fillCircle(x, y, r);
        g.lineStyle(2, 0x8aff6a, 0.4).strokeCircle(x, y, r);
      }
      g.fillStyle(SIL, 1).fillCircle(CX - 70, GY - 200, 24);
      poly(g, [[CX - 94, GY - 210], [CX - 120, GY - 240], [CX - 80, GY - 222]]);
      return { x: CX - 80, y: GY - 204 };
    }
    case 'eye': {
      for (let i = 0; i < 7; i++) {
        const a = Math.PI * 0.15 + (i / 6) * Math.PI * 0.7;
        g.lineStyle(6 - (i % 3), SIL, 1);
        g.beginPath();
        g.moveTo(CX, GY - 130);
        g.lineTo(CX + Math.cos(a) * 60 + (i - 3) * 10, GY - 50 + Math.sin(i) * 20);
        g.lineTo(CX + Math.cos(a) * 80 + (i - 3) * 16, GY - 4);
        g.strokePath();
      }
      g.fillStyle(SIL, 1).fillCircle(CX, GY - 150, 70);
      g.fillStyle(0xd8cfb8, 1).fillEllipse(CX - 14, GY - 150, 90, 56);
      g.fillStyle(0x2a0a3a, 1).fillCircle(CX - 22, GY - 150, 22);
      return { x: CX - 22 - 22, y: GY - 162 };
    }
    case 'mimic': {
      poly(g, [[CX - 90, GY], [CX - 90, GY - 90], [CX + 90, GY - 90], [CX + 90, GY]], 0x2a1a10);
      g.lineStyle(4, 0x8a6a3a, 0.9).strokeRect(CX - 90, GY - 90, 180, 90);
      // 벌어진 뚜껑과 이빨, 혀
      poly(g, [[CX - 92, GY - 96], [CX - 70, GY - 190], [CX + 96, GY - 170], [CX + 92, GY - 96]], 0x2a1a10);
      g.lineStyle(4, 0x8a6a3a, 0.9).strokePoints(P([[CX - 92, GY - 96], [CX - 70, GY - 190], [CX + 96, GY - 170], [CX + 92, GY - 96]]), true);
      for (let i = 0; i < 8; i++) {
        g.fillStyle(0xd8cfb8, 1).fillTriangle(CX - 80 + i * 22, GY - 90, CX - 70 + i * 22, GY - 70, CX - 60 + i * 22, GY - 90);
        g.fillStyle(0xd8cfb8, 1).fillTriangle(CX - 78 + i * 22, GY - 104, CX - 68 + i * 22, GY - 126, CX - 58 + i * 22, GY - 106);
      }
      poly(g, [[CX - 20, GY - 96], [CX - 110, GY - 60], [CX - 120, GY - 40], [CX - 90, GY - 56], [CX + 10, GY - 92]], 0x6a1a1a);
      return { x: CX - 30, y: GY - 140 };
    }
    case 'twins': {
      const f1 = humanoid(g, { height: 230, bulk: 0.8, hunch: 0.3, head: 'hood', weapon: 'none', float: true, rimColor: 0x9b5cff });
      g.setAlpha?.(1);
      return f1;
    }
  }
  return { x: CX - 30, y: GY - 200 };
}

const HUMANOIDS: Record<string, Humanoid> = {
  witch: { height: 220, bulk: 0.9, hunch: 0.8, head: 'hat', weapon: 'staff', robe: true, accent: 0x6aff6a, rimColor: 0x4fc26b },
  monk: { height: 230, bulk: 1.1, hunch: 0.4, head: 'hood', weapon: 'none', robe: true },
  gargoyle: { height: 210, bulk: 1.3, hunch: 0.9, head: 'horns', weapon: 'none', wings: true, rimColor: 0x8a8aa0 },
  inquisitor: { height: 250, bulk: 1.0, hunch: 0.1, head: 'hat', weapon: 'torch', robe: true },
  archbishop: { height: 260, bulk: 1.2, hunch: 0.2, head: 'mitre', weapon: 'crozier', robe: true, accent: 0xc8a050 },
  torturer: { height: 240, bulk: 1.6, hunch: 0.5, head: 'hood', weapon: 'cleaver' },
  guard: { height: 240, bulk: 1.3, hunch: 0.1, head: 'helm', weapon: 'sword' },
  wraith: { height: 240, bulk: 0.9, hunch: 0.5, head: 'hood', weapon: 'keys', float: true, rimColor: 0x7ad8ff },
  executioner: { height: 270, bulk: 1.7, hunch: 0.3, head: 'hood', weapon: 'axe' },
  jailer: { height: 260, bulk: 1.5, hunch: 0.2, head: 'helm', weapon: 'keys' },
  knight: { height: 250, bulk: 1.35, hunch: 0.05, head: 'helm', weapon: 'sword', rimColor: 0x9b5cff },
  clone: { height: 230, bulk: 1.0, hunch: 0.1, head: 'hood', weapon: 'sword', rimColor: 0x9b5cff },
  king: { height: 280, bulk: 1.4, hunch: 0.0, head: 'crown', weapon: 'sword', robe: true, accent: 0x9b5cff, rimColor: 0x9b5cff },
};

const EYE_COLORS: Record<string, number> = {
  rats: 0xff4a3a, bog: 0x8aff6a, leech: 0xff3a3a, mother: 0xb8ff4a, eye: 0xe0a0ff, mimic: 0xffd040, witch: 0x8aff6a,
  monk: 0xff8a3a, gargoyle: 0xffd040, inquisitor: 0xffa040, archbishop: 0xffe0a0, torturer: 0xff3a3a, guard: 0x9fd8ff,
  wraith: 0x7ad8ff, executioner: 0xff2a2a, jailer: 0xffb040, knight: 0xc080ff, clone: 0x9fd8ff, king: 0xd080ff, twins: 0xc080ff,
};

/** fallback "monster:<이름>" / "eyes:<이름>" 처리. 그렸으면 true */
export function generateMonster2(scene: Phaser.Scene, key: string, group: string, name: string): boolean {
  const known = name in HUMANOIDS || ['rats', 'bog', 'leech', 'mother', 'eye', 'mimic', 'twins'].includes(name);
  if (!known) return false;
  if (group === 'monster') {
    draw(scene, key, (g) => {
      const face = name in HUMANOIDS ? humanoid(g, HUMANOIDS[name]) : drawSpecial(g, name);
      MONSTER_EYES[name] = { x: face.x - CX, y: face.y - H };
    });
    return true;
  }
  if (group === 'eyes') {
    const color = EYE_COLORS[name] ?? 0xff4a3a;
    if (scene.textures.exists(key)) scene.textures.remove(key);
    const g = scene.make.graphics({ x: 0, y: 0 }, false);
    for (const x of name === 'eye' ? [22] : [12, 30]) {
      for (let i = 4; i >= 1; i--) g.fillStyle(color, 0.16).fillCircle(x, 13, 3 + i * 2.2);
      g.lineStyle(2, 0xffffff, 1).lineBetween(x - 4, 14, x + 4, 12);
    }
    g.generateTexture(key, 44, 26);
    g.destroy();
    return true;
  }
  return false;
}
