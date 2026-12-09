import { SOUNDS, realFileUrl } from '../assets/assets';
import { SYNTHS, startDrone, type SynthOpts } from './synths';

/**
 * 모든 소리는 매니페스트 키로 재생한다.
 * 실제 파일이 있으면 그 파일을, 없으면 Web Audio로 만든 임시 소리를 쓴다.
 * iPhone은 사용자의 첫 터치 안에서 unlock()을 불러야 소리가 난다.
 */
class AudioManager {
  private ctx: AudioContext | null = null;
  private sfxOut!: GainNode;
  private bgmOut!: GainNode;
  private buffers = new Map<string, AudioBuffer>();
  private stopLoop: (() => void) | null = null;
  private loopKey: string | null = null;
  muted = false;

  unlock(): void {
    if (!this.ctx) {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new Ctor();
      const master = this.ctx.createGain();
      master.connect(this.ctx.destination);
      this.sfxOut = this.ctx.createGain();
      this.sfxOut.gain.value = 0.8;
      this.sfxOut.connect(master);
      this.bgmOut = this.ctx.createGain();
      this.bgmOut.gain.value = 0.5;
      this.bgmOut.connect(master);
      // iOS: 무음 버퍼를 한 번 재생해서 오디오를 깨운다
      const silent = this.ctx.createBufferSource();
      silent.buffer = this.ctx.createBuffer(1, 1, 22050);
      silent.connect(this.ctx.destination);
      silent.start();
      void this.loadFiles();
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  private async loadFiles(): Promise<void> {
    const ctx = this.ctx!;
    await Promise.all(
      Object.entries(SOUNDS).map(async ([key, entry]) => {
        const url = realFileUrl(entry);
        if (!url) return;
        try {
          const data = await (await fetch(url)).arrayBuffer();
          this.buffers.set(key, await ctx.decodeAudioData(data));
        } catch (e) {
          console.warn(`사운드 로드 실패: ${key}`, e);
        }
      }),
    );
  }

  play(key: string, opts: SynthOpts = {}): void {
    if (!this.ctx || this.muted) return;
    const buf = this.buffers.get(key);
    if (buf) {
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      if (opts.pitch) src.playbackRate.value = Math.pow(2, opts.pitch / 12);
      src.connect(this.sfxOut);
      src.start();
      return;
    }
    const entry = SOUNDS[key];
    const synth = entry && SYNTHS[entry.fallback];
    if (synth) synth(this.ctx, this.sfxOut, opts);
  }

  playLoop(key: string): void {
    if (!this.ctx || this.loopKey === key) return;
    this.stopLoopNow();
    this.loopKey = key;
    const buf = this.buffers.get(key);
    if (buf) {
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      src.connect(this.bgmOut);
      src.start();
      this.stopLoop = () => src.stop();
    } else if (SOUNDS[key]?.fallback.startsWith('drone')) {
      this.stopLoop = startDrone(this.ctx, this.bgmOut, SOUNDS[key].fallback.split(':')[1]);
    }
  }

  stopLoopNow(): void {
    this.stopLoop?.();
    this.stopLoop = null;
    this.loopKey = null;
  }
}

export const audio = new AudioManager();
