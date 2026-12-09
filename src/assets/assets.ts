import manifest from './manifest.json';

export interface AssetEntry {
  file: string;
  fallback: string;
  loop?: boolean;
}

export const IMAGES = manifest.images as Record<string, AssetEntry>;
export const SOUNDS = manifest.sounds as Record<string, AssetEntry>;

/**
 * src/assets/files/ 아래에 실제로 들어 있는 파일 목록 (빌드할 때 결정됨).
 * 파일이 없으면 요청 자체를 하지 않으므로 404가 생기지 않는다.
 */
const found = import.meta.glob('./files/**/*.{png,jpg,jpeg,webp,mp3,m4a,ogg,wav}', {
  query: '?url',
  import: 'default',
  eager: true,
}) as Record<string, string>;

export function realFileUrl(entry: AssetEntry): string | undefined {
  return found[`./files/${entry.file}`];
}
