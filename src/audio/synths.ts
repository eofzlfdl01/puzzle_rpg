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

/** 종소리: 배음이 어긋난 사인파 몇 개가 천천히 사라짐 */
function bell(ctx: AudioContext, out: AudioNode, f: number, peak: number, dur: number, at: number) {
  for (const [ratio, amp] of [[1, 1], [2.76, 0.35], [5.4, 0.15], [0.5, 0.4]] as const) {
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.value = f * ratio;
    o.connect(env(ctx, out, peak * amp, 0.004, dur / (ratio > 1 ? ratio * 0.7 : 1), at));
    o.start(at);
    o.stop(at + dur + 0.1);
  }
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
  // 심장 박동: 낮은 두 번의 쿵-쿵
  heartbeat: (ctx, out) => {
    const t = ctx.currentTime;
    tone(ctx, out, 'sine', 70, 40, 0.7, 0.14, t);
    tone(ctx, out, 'sine', 62, 38, 0.5, 0.14, t + 0.18);
  },
  ultimate: (ctx, out) => {
    const t = ctx.currentTime;
    bell(ctx, out, 55, 0.5, 2, t);
    noiseHit(ctx, out, 'bandpass', 200, 2400, 0.3, 0.6);
    tone(ctx, out, 'sawtooth', 110, 220, 0.12, 0.6, t);
  },
  execute: (ctx, out) => {
    const t = ctx.currentTime;
    tone(ctx, out, 'sine', 90, 30, 0.9, 0.5, t);
    noiseHit(ctx, out, 'lowpass', 3000, 100, 0.7, 0.5);
    bell(ctx, out, 98, 0.3, 2.5, t + 0.05);
  },
  enter: (ctx, out) => {
    noiseHit(ctx, out, 'lowpass', 400, 80, 0.3, 0.5);
    tone(ctx, out, 'triangle', 82, 73, 0.2, 0.6);
  },
  timeout: (ctx, out) => {
    noiseHit(ctx, out, 'highpass', 2000, 6000, 0.15, 0.4);
    tone(ctx, out, 'sine', 220, 110, 0.12, 0.5);
  },
  // 강화: 모루에 망치 (쇳소리)
  hammer: (ctx, out) => {
    const t = ctx.currentTime;
    noiseHit(ctx, out, 'bandpass', 3000, 1500, 0.4, 0.08);
    bell(ctx, out, 880, 0.18, 0.6, t);
    tone(ctx, out, 'sine', 140, 60, 0.4, 0.12, t);
  },
  enhanceSuccess: (ctx, out) => {
    const t = ctx.currentTime;
    [523, 659, 784, 1046].forEach((f, i) => bell(ctx, out, f, 0.12, 1.4, t + i * 0.09));
  },
  enhanceFail: (ctx, out) => {
    const t = ctx.currentTime;
    tone(ctx, out, 'triangle', 220, 160, 0.15, 0.6, t);
    tone(ctx, out, 'triangle', 196, 140, 0.12, 0.8, t + 0.15);
  },
  shatter: (ctx, out) => {
    noiseHit(ctx, out, 'highpass', 6000, 1500, 0.5, 0.6);
    noiseHit(ctx, out, 'bandpass', 2500, 400, 0.3, 0.9);
    tone(ctx, out, 'sawtooth', 300, 40, 0.15, 0.9);
  },
  coin: (ctx, out) => {
    const t = ctx.currentTime;
    tone(ctx, out, 'square', 1320, 1320, 0.06, 0.06, t);
    tone(ctx, out, 'square', 1760, 1760, 0.06, 0.12, t + 0.06);
  },
  death: (ctx, out) => {
    tone(ctx, out, 'sawtooth', 220, 40, 0.15, 0.8);
    noiseHit(ctx, out, 'lowpass', 800, 100, 0.25, 0.6);
  },
  // 승리: 낮은 종(징) 한 번 → 느린 A단조 아르페지오 → 3도 없는 빈 5도로 마무리 (어둡지만 끝난 느낌)
  win: (ctx, out) => {
    const t = ctx.currentTime;
    bell(ctx, out, 55, 0.5, 3.5, t);
    tone(ctx, out, 'sine', 110, 108, 0.25, 2.5, t);
    [220, 261.6, 329.6, 392].forEach((f, i) => bell(ctx, out, f, 0.13, 1.6, t + 0.35 + i * 0.28));
    bell(ctx, out, 220, 0.12, 3, t + 1.6);
    bell(ctx, out, 329.6, 0.1, 3, t + 1.6);
    bell(ctx, out, 440, 0.07, 3, t + 1.6);
  },
  // 패배: 낮게 가라앉는 불협화음
  lose: (ctx, out) => {
    const t = ctx.currentTime;
    bell(ctx, out, 49, 0.5, 4, t);
    [196, 185, 155.6, 146.8].forEach((f, i) => tone(ctx, out, 'triangle', f, f * 0.97, 0.12, 1.2, t + 0.3 + i * 0.45));
    tone(ctx, out, 'sawtooth', 73.4, 55, 0.06, 2.5, t + 1.5);
  },
};

/** 장마다 다른 배경음 설정: 바닥음(Hz), 위에 얹는 음 비율, 필터 밝기, 흔들림 속도 */
const DRONES: Record<string, { root: number; ratios: number[]; cutoff: number; lfo: number; pulse?: number }> = {
  ch1: { root: 55, ratios: [1.5, 1.19], cutoff: 280, lfo: 0.07 }, // 묘지: 단3도
  ch2: { root: 49, ratios: [1.5, 1.2, 0.5], cutoff: 220, lfo: 0.05 }, // 늪: 더 낮고 탁함
  ch3: { root: 61.7, ratios: [1.5, 2, 2.38], cutoff: 420, lfo: 0.04 }, // 성당: 오르간처럼 5도·옥타브
  ch4: { root: 46.2, ratios: [1.06, 1.5], cutoff: 260, lfo: 0.09, pulse: 0.5 }, // 감옥: 반음 불협 + 느린 북
  ch5: { root: 41.2, ratios: [1.414, 1.06, 2.83], cutoff: 340, lfo: 0.03 }, // 심연: 삼전음
  boss: { root: 43.6, ratios: [1.414, 1.5, 0.5], cutoff: 520, lfo: 0.18, pulse: 1.4 }, // 보스: 빠른 북 + 거친 소리
};

/** 다크풍 임시 배경음: 낮은 드론 + 느린 필터 흔들림 (+ 북). 정지 함수를 돌려줌 */
export function startDrone(ctx: AudioContext, out: AudioNode, variant = 'ch1'): () => void {
  const d = DRONES[variant] ?? DRONES.ch1;
  const master = ctx.createGain();
  master.gain.setValueAtTime(0.0001, ctx.currentTime);
  master.gain.exponentialRampToValueAtTime(0.5, ctx.currentTime + 3);
  master.connect(out);

  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = d.cutoff;
  filter.Q.value = 4;
  filter.connect(master);

  const lfo = ctx.createOscillator();
  lfo.frequency.value = d.lfo;
  const lfoGain = ctx.createGain();
  lfoGain.gain.value = d.cutoff * 0.5;
  lfo.connect(lfoGain).connect(filter.frequency);

  const nodes: OscillatorNode[] = [lfo];
  const voices: [number, OscillatorType, number][] = [
    [d.root, 'sawtooth', 0.12],
    [d.root * 1.007, 'sawtooth', 0.12],
    ...d.ratios.map((r, i): [number, OscillatorType, number] => [d.root * r, i === 0 ? 'sine' : 'triangle', i === 0 ? 0.16 : 0.07]),
  ];
  for (const [f, type, gain] of voices) {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = f;
    const g = ctx.createGain();
    g.gain.value = gain;
    o.connect(g).connect(filter);
    nodes.push(o);
  }
  // 북: 낮은 사인파의 음량을 주기적으로 튕긴다
  if (d.pulse) {
    const drum = ctx.createOscillator();
    drum.frequency.value = d.root;
    const dg = ctx.createGain();
    dg.gain.value = 0;
    const beat = ctx.createOscillator();
    beat.type = 'square';
    beat.frequency.value = d.pulse;
    const bg = ctx.createGain();
    bg.gain.value = 0.12;
    beat.connect(bg).connect(dg.gain);
    drum.connect(dg).connect(master);
    nodes.push(drum, beat);
  }
  nodes.forEach((n) => n.start());

  return () => {
    master.gain.cancelScheduledValues(ctx.currentTime);
    master.gain.setValueAtTime(master.gain.value, ctx.currentTime);
    master.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 1);
    nodes.forEach((n) => n.stop(ctx.currentTime + 1.1));
  };
}