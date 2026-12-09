import Phaser from 'phaser';
import { IMAGES, realFileUrl } from '../../assets/assets';
import { generateProcedural } from '../../assets/procedural/textures';
import { DEFAULT_CONFIG } from '../../core/config';
import { computeLayout, type Layout } from '../layout';

/** 매니페스트를 읽어 실제 파일은 로드하고, 없는 것은 코드로 그린다 */
export class BootScene extends Phaser.Scene {
  constructor() {
    super('Boot');
  }

  preload(): void {
    for (const [key, entry] of Object.entries(IMAGES)) {
      const url = realFileUrl(entry);
      if (url) this.load.image(key, url);
    }
  }

  create(): void {
    const { width: W, height: H } = this.scale;
    const { rows, cols } = DEFAULT_CONFIG.balance.board;
    // 노치·홈 바는 CSS(#game 위치)에서 이미 피했으므로 게임 안에서는 작은 여백만 둔다
    const layout: Layout = computeLayout(W, H, 6, 0, rows, cols);
    this.registry.set('layout', layout);

    for (const [key, entry] of Object.entries(IMAGES)) {
      if (!this.textures.exists(key)) generateProcedural(this, key, entry.fallback, layout);
    }
    this.scene.start('Title');
  }
}
