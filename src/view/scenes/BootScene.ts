import Phaser from 'phaser';
import { IMAGES, realFileUrl } from '../../assets/assets';
import { generateProcedural } from '../../assets/procedural/textures';
import { DEFAULT_CONFIG } from '../../core/config';
import { computeLayout, readSafeArea, type Layout } from '../layout';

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
    const safe = readSafeArea(W, H);
    const { rows, cols } = DEFAULT_CONFIG.balance.board;
    const layout: Layout = computeLayout(W, H, safe.top, safe.bottom, rows, cols);
    this.registry.set('layout', layout);

    for (const [key, entry] of Object.entries(IMAGES)) {
      if (!this.textures.exists(key)) generateProcedural(this, key, entry.fallback, layout);
    }
    this.scene.start('Title');
  }
}
