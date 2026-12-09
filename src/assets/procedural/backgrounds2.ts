import Phaser from 'phaser';
import type { Layout } from '../../view/layout';

/** 2~5챕터 배경: swamp(늪) · cathedral(성당) · dungeon(감옥) · abyss(심연) */

type G = Phaser.GameObjects.Graphics;

const mix = (a: number, b: number, t: number) => {
  const c = (s: number) => Math.round(((a >> s) & 255) + (((b >> s) & 255) - ((a >> s) & 255)) * t);
  return (c(16) << 16) | (c(8) << 8) | c(0);
};

interface Theme {
  skyTop: number;
  skyBottom: number;
  light: number;
  ground: number;
}
const THEMES: Record<string, Theme> = {
  swamp: { skyTop: 0x030604, skyBottom: 0x1e2e18, light: 0x9acb6a, ground: 0x070a06 },
  cathedral: { skyTop: 0x050307, skyBottom: 0x2a1a22, light: 0xd88a4a, ground: 0x0a0709 },
  dungeon: { skyTop: 0x040304, skyBottom: 0x1c1410, light: 0xff8a3a, ground: 0x080605 },
  abyss: { skyTop: 0x020104, skyBottom: 0x1e0c30, light: 0xa060ff, ground: 0x050309 },
};

function glow(g: G, x: number, y: number, r: number, color: number, steps = 8, a = 0.04) {
  for (let i = steps; i >= 1; i--) g.fillStyle(color, a).fillCircle(x, y, (r * i) / steps * 1.8);
}

export function generateBackground2(scene: Phaser.Scene, key: string, name: string, L: Layout): boolean {
  const t = THEMES[name];
  if (!t) return false;
  const { W, H, groundY, battleTop } = L;
  if (scene.textures.exists(key)) scene.textures.remove(key);
  const g = scene.make.graphics({ x: 0, y: 0 }, false);
  // 하늘(또는 벽) 그라데이션
  for (let y = 0; y < groundY; y += 4) g.fillStyle(mix(t.skyTop, t.skyBottom, Math.pow(y / groundY, 1.5)), 1).fillRect(0, y, W, 4);
  const mid = battleTop + (groundY - battleTop) * 0.3;
  const dark = 0x060508;

  switch (name) {
    case 'swamp': {
      glow(g, W * 0.3, mid, 60, t.light, 8, 0.03);
      g.fillStyle(0xcfe0a0, 0.8).fillCircle(W * 0.3, mid, 26);
      // 녹색 안개 띠
      for (let i = 0; i < 5; i++) g.fillStyle(t.light, 0.04).fillEllipse(W * (0.2 + i * 0.18), groundY - 40 - (i % 2) * 30, 260, 50);
      // 휘어진 죽은 나무들
      for (const [x, h, lean] of [[60, 190, 20], [W - 80, 220, -30], [W * 0.55, 140, 14]] as const) {
        g.lineStyle(10, dark, 1).lineBetween(x, groundY, x + lean, groundY - h);
        g.lineStyle(4, dark, 1).lineBetween(x + lean * 0.7, groundY - h * 0.7, x + lean + 40, groundY - h * 0.85);
        g.lineBetween(x + lean * 0.8, groundY - h * 0.8, x + lean - 36, groundY - h);
        // 늘어진 이끼
        for (let k = 0; k < 4; k++) g.lineStyle(2, 0x1a2a14, 0.9).lineBetween(x + lean - 20 + k * 14, groundY - h * 0.9, x + lean - 22 + k * 14, groundY - h * 0.9 + 30 + k * 6);
      }
      // 갈대
      for (let x = 0; x < W; x += 9) {
        const h = 14 + ((x * 53) % 30);
        g.lineStyle(2, 0x0c1209, 1).lineBetween(x, groundY, x + 3, groundY - h);
      }
      // 물웅덩이
      g.fillStyle(t.ground, 1).fillRect(0, groundY - 4, W, H - groundY + 4);
      g.fillStyle(0x1a2a14, 0.6).fillEllipse(W * 0.5, groundY + 10, W * 0.8, 16);
      break;
    }
    case 'cathedral': {
      // 깨진 장미창
      const cx = W * 0.5;
      glow(g, cx, mid, 70, t.light, 8, 0.03);
      g.fillStyle(0x1a0c10, 1).fillCircle(cx, mid, 62);
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        g.fillStyle(i % 3 === 0 ? 0x8a2a2a : i % 3 === 1 ? 0x2a3a7a : 0x8a6a2a, i === 4 || i === 5 ? 0.15 : 0.55);
        g.fillTriangle(cx, mid, cx + Math.cos(a) * 58, mid + Math.sin(a) * 58, cx + Math.cos(a + 0.5) * 58, mid + Math.sin(a + 0.5) * 58);
      }
      g.lineStyle(4, dark, 1).strokeCircle(cx, mid, 62);
      // 기둥과 아치
      for (const x of [40, W - 40, W * 0.22, W * 0.78]) {
        const w = x === 40 || x === W - 40 ? 44 : 26;
        g.fillStyle(dark, 1).fillRect(x - w / 2, battleTop, w, groundY - battleTop);
        g.lineStyle(1.5, t.light, 0.25).lineBetween(x + w / 2 - 1, battleTop, x + w / 2 - 1, groundY);
      }
      g.lineStyle(12, dark, 1);
      g.beginPath();
      g.arc(W * 0.5, battleTop + 60, W * 0.28, Math.PI, 0, false);
      g.strokePath();
      // 무너진 돌 더미
      for (const [x, w, h] of [[W * 0.15, 70, 26], [W * 0.68, 90, 34], [W * 0.9, 50, 20]] as const)
        g.fillStyle(0x0e0a0d, 1).fillTriangle(x - w / 2, groundY, x, groundY - h, x + w / 2, groundY);
      g.fillStyle(t.ground, 1).fillRect(0, groundY - 4, W, H - groundY + 4);
      // 바닥 타일 줄
      for (let x = 0; x < W; x += 40) g.lineStyle(1, 0x1a1218, 1).lineBetween(x, groundY, x - 20, H);
      break;
    }
    case 'dungeon': {
      // 돌벽
      for (let y = battleTop; y < groundY; y += 26)
        for (let x = ((y / 26) % 2) * 30 - 30; x < W; x += 60) g.lineStyle(1.5, 0x000000, 0.6).strokeRect(x, y, 60, 26);
      // 횃불 두 개
      for (const x of [W * 0.2, W * 0.8]) {
        glow(g, x, mid, 50, t.light, 8, 0.045);
        g.fillStyle(0x1a1410, 1).fillRect(x - 3, mid, 6, 30);
        g.fillStyle(0xffc070, 1).fillTriangle(x - 7, mid, x, mid - 22, x + 7, mid);
      }
      // 창살 창
      const cx = W * 0.5;
      g.fillStyle(0x010101, 1).fillRect(cx - 50, mid - 40, 100, 70);
      for (let i = 0; i <= 5; i++) g.lineStyle(5, 0x2a2a30, 1).lineBetween(cx - 50 + i * 20, mid - 40, cx - 50 + i * 20, mid + 30);
      // 늘어진 사슬
      for (const x of [W * 0.35, W * 0.65]) for (let k = 0; k < 8; k++) g.lineStyle(2, 0x3a3a44, 0.9).strokeEllipse(x, battleTop + 10 + k * 12, 6, 12);
      g.fillStyle(t.ground, 1).fillRect(0, groundY - 4, W, H - groundY + 4);
      for (let x = 0; x < W; x += 13) g.fillStyle(0x15100c, 1).fillRect(x, groundY - 3, 8, 3);
      break;
    }
    case 'abyss': {
      // 별 없는 하늘에 거대한 소용돌이 눈
      const cx = W * 0.62;
      for (let i = 0; i < 6; i++) g.lineStyle(2, t.light, 0.08 + i * 0.03).strokeEllipse(cx, mid, 220 - i * 32, 90 - i * 13);
      glow(g, cx, mid, 30, t.light, 6, 0.06);
      g.fillStyle(0x000000, 1).fillCircle(cx, mid, 12);
      // 떠 있는 바위 조각
      for (const [x, y, s] of [[W * 0.15, mid + 30, 1], [W * 0.4, mid - 30, 0.6], [W * 0.88, mid + 50, 0.8]] as const) {
        g.fillStyle(dark, 1).fillTriangle(x - 40 * s, y, x + 40 * s, y, x, y + 60 * s);
        g.lineStyle(1.5, t.light, 0.4).lineBetween(x - 40 * s, y, x + 40 * s, y);
      }
      // 부서진 탑 실루엣
      g.fillStyle(dark, 1).fillRect(W * 0.05, groundY - 160, 40, 160);
      g.fillTriangle(W * 0.05, groundY - 160, W * 0.05 + 20, groundY - 190, W * 0.05 + 40, groundY - 168);
      g.fillStyle(t.ground, 1).fillRect(0, groundY - 4, W, H - groundY + 4);
      g.lineStyle(2, t.light, 0.35).lineBetween(0, groundY - 4, W, groundY - 4);
      break;
    }
  }
  // 아래쪽(보드 영역)
  g.fillStyle(0x060509, 1).fillRect(0, L.battleBottom, W, H - L.battleBottom);
  g.lineStyle(2, mix(t.skyBottom, 0x2a1f3a, 0.5), 1).lineBetween(0, L.battleBottom, W, L.battleBottom);
  g.generateTexture(key, W, H);
  g.destroy();
  return true;
}
