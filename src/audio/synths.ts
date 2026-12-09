/** Web Audio로 만든 임시 효과음. 실제 사운드 파일이 있으면 쓰이지 않는다. */

export interface SynthOpts {
  /** 반음 단위 음높이 (연쇄가 이어질수록 올라감) */
  pitch?: number;
}

export type Synth = (ctx: AudioContext, out: AudioNode, opts: SynthOpts) => void;

let noiseBuf: AudioBuffer | null = null;
function noise(ctx: AudioContext): AudioBufferSourceNode {
  if (!noiseBuf || noiseBuf.sampleRate !== ctx.sampleRate) {
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  return src;
}

function env(ctx: AudioContext, out: AudioNode, peak: number, attack: number, decay: number, at = ctx.currentTime): GainNode {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(peak, at + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, at + attack + decay);
  g.connect(out);
  return g;
}

function tone(ctx: AudioContext, out: AudioNode, type: OscillatorType, f0: number, f1: number, peak: number, dur: number, at = ctx.currentTime) {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f0, at);
  o.frequency.exponentialRampToValueAtTime(f1, at + dur);
  o.connect(env(ctx, out, peak, 0.005, dur, at));
  o.start(at);
  o.stop(at + dur + 0.05);
}

function noiseHit(ctx: AudioContext, out: AudioNode, filter: BiquadFilterType, f0: number, f1: number, peak: number, dur: number) {
  const n = noise(ctx);
  const f = ctx.createBiquadFilter();
  f.type = filter;
  f.frequency.setValueAtTime(f0, ctx.currentTime);
  f.frequency.exponentialRampToValueAtTime(f1, ctx.currentTime + dur);
  n.connect(f).connect(env(ctx, out, peak, 0.003, dur));
  n.start();
  n.stop(ctx.currentTime + dur + 0.05);
}

const semis = (p = 0) => Math.pow(2, p / 12);

export const SYNTHS: Record<string, Synth> = {
  swap: (ctx, out) => tone(ctx, out, 'sine', 500, 800, 0.15, 0.06),
  invalid: (ctx, out) => tone(ctx, out, 'square', 140, 110, 0.08, 0.14),
  match: (ctx, out, o) => {
    const f = 330 * semis(o.pitch);
    tone(ctx, out, 'triangle', f, f * 0.98, 0.22, 0.18);
    noiseHit(ctx, out, 'highpass', 4000, 2000, 0.05, 0.05);
  },
  merge: (ctx, out, o) => {
    const f = 440 * semis(o.pitch);
    tone(ctx, out, 'triangle', f, f, 0.18, 0.08);
    tone(ctx, out, 'triangle', f * 1.5, f * 1.5, 0.2, 0.14, ctx.currentTime + 0.07);
  },
  slash: (ctx, out) => noiseHit(ctx, out, 'bandpass', 3500, 700, 0.35, 0.14),
  hit: (ctx, out) => {
    noiseHit(ctx, out, 'lowpass', 1600, 200, 0.5, 0.16);
    tone(ctx, out, 'sine', 120, 45, 0.5, 0.18);
  },
  magic: (ctx, out) => {
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(180, ctx.currentTime);
    o.frequency.exponentialRampToValueAtTime(700, ctx.currentTime + 0.25);
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 1400;
    o.connect(f).connect(env(ctx, out, 0.15, 0.02, 0.3));
    o.start();
    o.stop(ctx.currentTime + 0.4);
  },
  shield: (ctx, out) => {
    tone(ctx, out, 'square', 1250, 1200, 0.06, 0.3);
    tone(ctx, out, 'sine', 1870, 1850, 0.1, 0.4);
  },
  heal: (ctx, out) => {
    [523, 659, 784].forEach((f, i) => tone(ctx, out, 'sine', f, f, 0.14, 0.25, ctx.currentTime + i * 0.07));
  },
  gauge: (ctx, out) => {
    noiseHit(ctx, out, 'bandpass', 300, 1200, 0.2, 0.3);
    tone(ctx, out, 'sine', 110, 220, 0.12, 0.3);
  },
  death: (ctx, out) => {
    tone(ctx, out, 'sawtooth', 220, 40, 0.15, 0.8);
    noiseHit(ctx, out, 'lowpass', 800, 100, 0.25, 0.6);
  },
  win: (ctx, out) => {
    [392, 494, 587, 784].forEach((f, i) => tone(ctx, out, 'triangle', f, f, 0.16, 0.5, ctx.currentTime + i * 0.12));
  },
  lose: (ctx, out) => {
    [330, 294, 262, 196].forEach((f, i) => tone(ctx, out, 'triangle', f, f * 0.98, 0.16, 0.6, ctx.currentTime + i * 0.2));
  },
};

/** 다크풍 임시 배경음: 낮은 드론 + 느린 필터 흔들림. 정지 함수를 돌려줌 */
export function startDrone(ctx: AudioContext, out: AudioNode): () => void {
  const master = ctx.createGain();
  master.gain.setValueAtTime(0.0001, ctx.currentTime);
  master.gain.exponentialRampToValueAtTime(0.5, ctx.currentTime + 3);
  master.connect(out);

  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 280;
  filter.Q.value = 4;
  filter.connect(master);

  const lfo = ctx.createOscillator();
  lfo.frequency.value = 0.07;
  const lfoGain = ctx.createGain();
  lfoGain.gain.value = 140;
  lfo.connect(lfoGain).connect(filter.frequency);

  const nodes: OscillatorNode[] = [lfo];
  for (const [f, type, gain] of [
    [55, 'sawtooth', 0.12],
    [55.4, 'sawtooth', 0.12],
    [82.4, 'sine', 0.18],
    [65.4, 'triangle', 0.08],
  ] as const) {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = f;
    const g = ctx.createGain();
    g.gain.value = gain;
    o.connect(g).connect(filter);
    nodes.push(o);
  }
  nodes.forEach((n) => n.start());

  return () => {
    master.gain.cancelScheduledValues(ctx.currentTime);
    master.gain.setValueAtTime(master.gain.value, ctx.currentTime);
    master.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 1);
    nodes.forEach((n) => n.stop(ctx.currentTime + 1.1));
  };
}
