import type { BlockType } from '../core/types';

export const FONT = '"Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans KR", sans-serif';
export const FONT_SERIF = '"AppleMyungjo", "Batang", "Noto Serif KR", serif';

export const COLORS = {
  bg: 0x07060a,
  silhouette: 0x08070c,
  rim: 0x4a3a66,
  moon: 0xe4dcf2,
  hp: 0xb3263a,
  hpBack: 0x2a0f16,
  shield: 0x5b9ae0,
  gauge: 0xe8dcc0,
  text: '#e6ddf2',
  textDim: '#8d7fa6',
};

export const BLOCK_COLORS: Record<BlockType, number> = {
  sword: 0xd64545,
  magic: 0x9b5cff,
  shield: 0x4f8fd6,
  potion: 0x4fc26b,
  skull: 0xe8dcc0,
};

export const hex = (c: number) => '#' + c.toString(16).padStart(6, '0');

/** 검정 쪽으로 f만큼 섞기 */
export function darken(c: number, f: number): number {
  const r = ((c >> 16) & 255) * (1 - f);
  const g = ((c >> 8) & 255) * (1 - f);
  const b = (c & 255) * (1 - f);
  return (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(b);
}

/** 흰색 쪽으로 f만큼 섞기 */
export function lighten(c: number, f: number): number {
  const mix = (v: number) => Math.round(v + (255 - v) * f);
  return (mix((c >> 16) & 255) << 16) | (mix((c >> 8) & 255) << 8) | mix(c & 255);
}

export function lerpColor(a: number, b: number, t: number): number {
  const ch = (s: number) => Math.round(((a >> s) & 255) + (((b >> s) & 255) - ((a >> s) & 255)) * t);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}
