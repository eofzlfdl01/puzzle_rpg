import Phaser from 'phaser';
import type { Board } from '../core/board/Board';
import type { Fall, Spawn } from '../core/board/cascade';
import type { MatchGroup } from '../core/board/match';
import { isAdjacent, type Move } from '../core/board/moves';
import { samePos, type Block, type Cell, type Pos } from '../core/types';
import type { Fx } from './Fx';
import type { Layout } from './layout';
import { BLOCK_COLORS } from './theme';
import { tween, wait } from './util';

/** 퍼즐 보드 그리기 + 입력 (스와이프 또는 두 번 탭) */
export class BoardView {
  private readonly sprites = new Map<number, Phaser.GameObjects.Image>();
  /** 저주·사슬 표시 (블록 id → 덮개). 매 프레임 블록 위치를 따라간다 */
  private readonly overlays = new Map<number, Phaser.GameObjects.Image>();
  private readonly layer: Phaser.GameObjects.Container;
  private readonly select: Phaser.GameObjects.Image;
  private readonly pickMarks: Phaser.GameObjects.Image[];
  private selected: Pos | null = null;
  private dragStart: { pos: Pos; x: number; y: number } | null = null;
  private resolver: ((m: Move) => void) | null = null;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly L: Layout,
    private readonly fx: Fx,
  ) {
    const { boardX, boardY, cell, rows, cols } = L;
    const w = cell * cols;
    const h = cell * rows;
    scene.add.rectangle(boardX - 8, boardY - 8, w + 16, h + 16, 0x0d0b13).setOrigin(0, 0).setStrokeStyle(2, 0x2c2140);
    const grid = scene.add.graphics();
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        grid.fillStyle((r + c) % 2 === 0 ? 0x14111c : 0x110e18, 1);
        grid.fillRect(boardX + c * cell, boardY + r * cell, cell, cell);
      }
    }

    this.layer = scene.add.container(0, 0);
    const maskShape = scene.make.graphics({ x: 0, y: 0 }, false);
    maskShape.fillStyle(0xffffff).fillRect(boardX, boardY, w, h);
    this.layer.setMask(maskShape.createGeometryMask());

    this.select = scene.add.image(0, 0, 'block_select').setVisible(false).setDepth(5).setTint(0xf0e0a0);
    scene.tweens.add({ targets: this.select, alpha: 0.5, duration: 400, yoyo: true, repeat: -1 });
    this.pickMarks = [0, 1].map(() => scene.add.image(0, 0, 'block_select').setVisible(false).setDepth(5).setTint(0xff4a4a));

    this.makeModTextures();
    scene.events.on('update', this.syncOverlays, this);
    scene.input.on('pointerdown', this.onDown, this);
    scene.input.on('pointermove', this.onMove, this);
    scene.input.on('pointerup', this.onUp, this);
    scene.events.once('shutdown', () => {
      scene.input.off('pointerdown', this.onDown, this);
      scene.input.off('pointermove', this.onMove, this);
      scene.input.off('pointerup', this.onUp, this);
      scene.events.off('update', this.syncOverlays, this);
      this.resolver = null;
    });
  }

  // ─────────── 좌표 ───────────

  private xy(r: number, c: number) {
    const { boardX, boardY, cell } = this.L;
    return { x: boardX + c * cell + cell / 2, y: boardY + r * cell + cell / 2 };
  }

  private cellAt(x: number, y: number): Pos | null {
    const { boardX, boardY, cell, rows, cols } = this.L;
    const c = Math.floor((x - boardX) / cell);
    const r = Math.floor((y - boardY) / cell);
    return r >= 0 && r < rows && c >= 0 && c < cols ? { r, c } : null;
  }

  centerOf(p: Pos) {
    return this.xy(p.r, p.c);
  }

  private makeSprite(block: Block, r: number, c: number): Phaser.GameObjects.Image {
    const { x, y } = this.xy(r, c);
    const img = this.scene.add.image(x, y, `block_${block.type}`);
    img.setDisplaySize(this.L.cell - 6, this.L.cell - 6);
    this.layer.add(img);
    this.sprites.set(block.id, img);
    if (block.mod) this.addOverlay(block.id, block.mod);
    return img;
  }

  // ─────────── 저주·사슬 ───────────

  private makeModTextures() {
    const s = this.L.cell - 6;
    if (!this.scene.textures.exists('mod_curse')) {
      const g = this.scene.make.graphics({ x: 0, y: 0 }, false);
      g.fillStyle(0x2a0a3a, 0.55).fillRoundedRect(0, 0, s, s, 12);
      g.lineStyle(3, 0xb04aff, 0.9).strokeRoundedRect(2, 2, s - 4, s - 4, 12);
      // 해골 낙인
      g.fillStyle(0xe0b0ff, 0.9).fillCircle(s / 2, s / 2 - 4, s * 0.18);
      g.fillRect(s / 2 - s * 0.1, s / 2 + 4, s * 0.2, s * 0.12);
      g.fillStyle(0x1a0624, 1).fillCircle(s / 2 - s * 0.07, s / 2 - 5, s * 0.05).fillCircle(s / 2 + s * 0.07, s / 2 - 5, s * 0.05);
      g.generateTexture('mod_curse', s, s);
      g.destroy();
    }
    if (!this.scene.textures.exists('mod_rune')) {
      // 룬: 금빛 테두리 + 가운데 각인 (더하기 섞기로 빛남)
      const g = this.scene.make.graphics({ x: 0, y: 0 }, false);
      for (let i = 4; i >= 1; i--) g.lineStyle(i * 3, 0xffc850, 0.12).strokeRoundedRect(4, 4, s - 8, s - 8, 12);
      g.lineStyle(2, 0xffe6a0, 0.9).strokeRoundedRect(4, 4, s - 8, s - 8, 12);
      const m = s / 2;
      g.lineStyle(3, 0xffe6a0, 0.95);
      g.lineBetween(m, s * 0.12, m, s * 0.3).lineBetween(m - s * 0.08, s * 0.16, m + s * 0.08, s * 0.26);
      g.lineBetween(s * 0.12, m, s * 0.24, m).lineBetween(s * 0.76, m, s * 0.88, m);
      g.lineBetween(m, s * 0.7, m, s * 0.88);
      g.generateTexture('mod_rune', s, s);
      g.destroy();
    }
    if (!this.scene.textures.exists('mod_chain')) {
      const g = this.scene.make.graphics({ x: 0, y: 0 }, false);
      g.fillStyle(0x000000, 0.35).fillRoundedRect(0, 0, s, s, 12);
      for (const flip of [false, true]) {
        for (let i = 0; i < 6; i++) {
          const t = (i + 0.5) / 6;
          const x = flip ? s - t * s : t * s;
          g.lineStyle(4, 0x1a1a22, 1).strokeEllipse(x, t * s, s * 0.16, s * 0.1);
          g.lineStyle(2, 0xa8a8c0, 1).strokeEllipse(x, t * s, s * 0.16, s * 0.1);
        }
      }
      g.fillStyle(0x6a5a40, 1).fillRect(s / 2 - 7, s / 2 - 4, 14, 12);
      g.lineStyle(2, 0xc8a050, 1).strokeRect(s / 2 - 7, s / 2 - 4, 14, 12);
      g.generateTexture('mod_chain', s, s);
      g.destroy();
    }
  }

  private addOverlay(id: number, mod: 'curse' | 'chain' | 'rune') {
    this.overlays.get(id)?.destroy();
    const img = this.scene.add.image(0, 0, `mod_${mod}`);
    this.layer.add(img);
    this.overlays.set(id, img);
    if (mod === 'curse') this.scene.tweens.add({ targets: img, alpha: 0.55, duration: 700, yoyo: true, repeat: -1 });
    if (mod === 'rune') {
      img.setBlendMode(Phaser.BlendModes.ADD);
      this.scene.tweens.add({ targets: img, alpha: 0.45, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
    }
  }

  private syncOverlays() {
    for (const [id, o] of this.overlays) {
      const s = this.sprites.get(id);
      if (!s || !s.active) {
        o.destroy();
        this.overlays.delete(id);
        continue;
      }
      o.setPosition(s.x, s.y).setScale(s.displayWidth / o.width, s.displayHeight / o.height);
    }
  }

  /** 적이 블록에 저주·사슬을 건다 */
  async applyMods(changes: { id: number; mod: 'curse' | 'chain' }[]): Promise<void> {
    for (const ch of changes) {
      const s = this.sprites.get(ch.id);
      if (!s) continue;
      this.addOverlay(ch.id, ch.mod);
      this.fx.burst(s.x, s.y, ch.mod === 'curse' ? 0xb04aff : 0xa8a8c0, 10, 'spark', { speed: [60, 180], life: 400 });
      this.scene.tweens.add({ targets: s, scale: s.scaleX * 1.15, duration: 120, yoyo: true });
      await wait(this.scene, 140);
    }
  }

  build(board: Board): void {
    this.rebuild(board.cells);
  }

  private rebuild(cells: Cell[][]): void {
    for (const s of this.sprites.values()) s.destroy();
    this.sprites.clear();
    for (const o of this.overlays.values()) o.destroy();
    this.overlays.clear();
    cells.forEach((row, r) => row.forEach((b, c) => b && this.makeSprite(b, r, c)));
  }

  private spriteAt(board: Board, p: Pos) {
    const b = board.get(p);
    return b ? this.sprites.get(b.id) : undefined;
  }

  // ─────────── 입력 ───────────

  /** 로컬 플레이어의 수를 기다린다 */
  waitForMove(): Promise<Move> {
    return new Promise((resolve) => {
      this.resolver = resolve;
    });
  }

  cancelInput(): void {
    this.resolver = null;
    this.setSelected(null);
  }

  private setSelected(p: Pos | null) {
    this.selected = p;
    if (p) {
      const { x, y } = this.xy(p.r, p.c);
      this.select.setPosition(x, y).setVisible(true);
    } else {
      this.select.setVisible(false);
    }
  }

  private submit(a: Pos, b: Pos) {
    const resolve = this.resolver;
    if (!resolve) return;
    this.resolver = null;
    this.setSelected(null);
    this.dragStart = null;
    resolve({ a, b });
  }

  private onDown(p: Phaser.Input.Pointer) {
    if (!this.resolver) return;
    const pos = this.cellAt(p.x, p.y);
    this.dragStart = pos ? { pos, x: p.x, y: p.y } : null;
  }

  private onMove(p: Phaser.Input.Pointer) {
    if (!this.resolver || !this.dragStart || !p.isDown) return;
    const dx = p.x - this.dragStart.x;
    const dy = p.y - this.dragStart.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < this.L.cell * 0.3) return;
    const from = this.dragStart.pos;
    const to = Math.abs(dx) > Math.abs(dy) ? { r: from.r, c: from.c + Math.sign(dx) } : { r: from.r + Math.sign(dy), c: from.c };
    this.dragStart = null;
    if (to.r < 0 || to.r >= this.L.rows || to.c < 0 || to.c >= this.L.cols) return;
    this.submit(from, to);
  }

  private onUp(p: Phaser.Input.Pointer) {
    if (!this.resolver || !this.dragStart) return;
    this.dragStart = null;
    const pos = this.cellAt(p.x, p.y);
    if (!pos) return;
    if (this.selected && isAdjacent(this.selected, pos)) this.submit(this.selected, pos);
    else if (this.selected && samePos(this.selected, pos)) this.setSelected(null);
    else this.setSelected(pos);
  }

  // ─────────── 연출 ───────────

  /** ids: 교환 전 a 자리 블록, b 자리 블록 */
  async animateSwap(m: Move, ids: [number, number]): Promise<void> {
    const sa = this.sprites.get(ids[0]);
    const sb = this.sprites.get(ids[1]);
    const pa = this.xy(m.a.r, m.a.c);
    const pb = this.xy(m.b.r, m.b.c);
    await Promise.all([
      sa && tween(this.scene, { targets: sa, x: pb.x, y: pb.y, duration: 150, ease: 'Quad.inOut' }),
      sb && tween(this.scene, { targets: sb, x: pa.x, y: pa.y, duration: 150, ease: 'Quad.inOut' }),
    ]);
  }

  /** 매치가 안 되는 교환: 갔다가 되돌아옴 (board는 교환 전 상태) */
  async animateInvalid(board: Board, m: Move): Promise<void> {
    const sa = this.spriteAt(board, m.a);
    const sb = this.spriteAt(board, m.b);
    if (!sa || !sb) return;
    const pa = this.xy(m.a.r, m.a.c);
    const pb = this.xy(m.b.r, m.b.c);
    await Promise.all([
      tween(this.scene, { targets: sa, x: pb.x, y: pb.y, duration: 120, yoyo: true, ease: 'Quad.inOut' }),
      tween(this.scene, { targets: sb, x: pa.x, y: pa.y, duration: 120, yoyo: true, ease: 'Quad.inOut' }),
    ]);
  }

  /** 매치된 블록이 번쩍이고 부서짐 */
  clearGroup(group: MatchGroup & { ids: number[] }): void {
    const color = BLOCK_COLORS[group.type];
    group.ids.forEach((id, i) => {
      const s = this.sprites.get(id);
      if (!s) return;
      this.sprites.delete(id);
      const base = s.scaleX;
      s.setTintFill(0xffffff);
      this.scene.tweens.add({
        targets: s,
        scale: base * 1.2,
        duration: 70,
        yoyo: true,
        onComplete: () => {
          this.fx.burst(s.x, s.y, color, 7, 'shard', { speed: [120, 320], gravity: 900, life: 500 });
          this.scene.tweens.add({ targets: s, scale: 0, alpha: 0, duration: 120, delay: i * 15, onComplete: () => s.destroy() });
        },
      });
    });
  }

  async collapse(falls: Fall[], spawns: Spawn[]): Promise<void> {
    const jobs: Promise<void>[] = [];
    const dur = (rows: number) => 110 + rows * 55;
    for (const f of falls) {
      const s = this.sprites.get(f.id);
      if (!s) continue;
      const { y } = this.xy(f.toR, f.c);
      jobs.push(tween(this.scene, { targets: s, y, duration: dur(f.toR - f.fromR), ease: 'Bounce.out' }));
    }
    for (const sp of spawns) {
      const s = this.makeSprite(sp.block, sp.fromR, sp.c);
      const { y } = this.xy(sp.r, sp.c);
      jobs.push(tween(this.scene, { targets: s, y, duration: dur(sp.r - sp.fromR), ease: 'Bounce.out' }));
    }
    await Promise.all(jobs);
  }

  async reshuffle(cells: Cell[][]): Promise<void> {
    const old = [...this.sprites.values()];
    await tween(this.scene, { targets: old, scale: 0, alpha: 0, duration: 250 });
    this.rebuild(cells);
    const fresh = [...this.sprites.values()];
    const scale = fresh[0]?.scaleX ?? 1;
    fresh.forEach((s) => s.setScale(0));
    await tween(this.scene, { targets: fresh, scale, duration: 300, ease: 'Back.out' });
  }

  /** 적이 블록을 고르는 모습 */
  async showPick(m: Move, ms: number): Promise<void> {
    const [a, b] = this.pickMarks;
    const pa = this.xy(m.a.r, m.a.c);
    const pb = this.xy(m.b.r, m.b.c);
    a.setPosition(pa.x, pa.y).setVisible(true).setAlpha(1);
    await wait(this.scene, ms * 0.55);
    b.setPosition(pb.x, pb.y).setVisible(true).setAlpha(1);
    await wait(this.scene, ms * 0.45);
    a.setVisible(false);
    b.setVisible(false);
  }
}
