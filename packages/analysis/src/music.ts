/**
 * Análise de música: força de ataque (fluxo espectral) → BPM por autocorrelação →
 * batidas por programação dinâmica (Ellis 2007) → compassos (4/4) → energia →
 * seções e drop. Tudo determinístico, sem modelo de IA.
 */
import { forEachSpectrum, mean, movingAverage, normalize, percentile, rmsFrames, stft, toDb } from './dsp.js';

export const MUSIC_ANALYSIS_VERSION = 'm8';

export type SectionLabel = 'intro' | 'verso' | 'pré-refrão' | 'refrão' | 'drop' | 'ponte' | 'final';
export type MusicEventType = 'onset' | 'impact' | 'growth' | 'pause' | 'drop' | 'section-change' | 'rhythm-change';
export type FrequencyBand = 'low' | 'mid' | 'high';

export interface MusicEvent {
  atS: number;
  type: MusicEventType;
  /** Heurística baseada nos sinais locais; não é uma probabilidade calibrada. */
  confidence: number;
  strength: number;
  durationS?: number;
  /** Banda espectral dominante do ataque, não identifica um instrumento. */
  band?: FrequencyBand;
  direction?: 'faster' | 'slower';
}

export interface Section {
  startS: number;
  endS: number;
  label: SectionLabel;
  /** Energia média 0..1 (relativa à música). */
  energy: number;
}

export interface MusicAnalysis {
  version: string;
  durationS: number;
  bpm: number;
  /** 0..1: quão clara é a pulsação. */
  bpmConfidence: number;
  beats: number[];
  downbeats: number[];
  /** Energia 0..1 a cada `energyStepS`. */
  energy: number[];
  energyStepS: number;
  sections: Section[];
  /** Instantes de drop (entrada forte depois de construção), do mais forte ao mais fraco. */
  drops: number[];
  /** Eventos derivados do envelope e da curva de energia. Ausente em caches antigos. */
  events?: MusicEvent[];
  /** Intensidade geral 0..100 (média da energia + densidade de ataques). */
  intensity: number;
  /** Volume médio aproximado (dBFS RMS). */
  loudnessDb: number;
  /** True quando o andamento varia significativamente ao longo da faixa (aceleração/desaceleração). */
  tempoVariable?: boolean;
  /** Compasso estimado pelas acentuações das batidas (3/4, 4/4 ou 6/8). */
  meter?: 3 | 4 | 6;
}

/** Ajusta a grade detectada sem alterar a análise de energia e seções. */
export function correctTempoOctave(analysis: MusicAnalysis, direction: 'double' | 'half'): MusicAnalysis {
  const factor = direction === 'double' ? 2 : 0.5;
  const bpm = analysis.bpm * factor;
  if (bpm < 30 || bpm > 300) throw new RangeError('O BPM corrigido precisa ficar entre 30 e 300.');
  const beats = direction === 'double'
    ? analysis.beats.flatMap((beat, i, all) => i + 1 < all.length ? [beat, (beat + all[i + 1]!) / 2] : [beat])
    : analysis.beats.filter((_, i) => i % 2 === 0);
  const downbeats = direction === 'double'
    ? analysis.downbeats
    : analysis.downbeats.filter((_, i) => i % 2 === 0);
  return { ...analysis, bpm, beats, downbeats, bpmConfidence: 1 };
}

/** Recria a grade de batidas com BPM e fase definidos pelo usuário. */
export function setManualTempo(analysis: MusicAnalysis, bpm: number, anchorS: number): MusicAnalysis {
  if (!Number.isFinite(bpm) || bpm < 30 || bpm > 300) throw new RangeError('O BPM precisa ficar entre 30 e 300.');
  if (!Number.isFinite(anchorS) || anchorS < 0 || anchorS >= analysis.durationS) throw new RangeError('O ponto inicial da batida não é válido.');
  const period = 60 / bpm;
  const firstIndex = Math.ceil(-anchorS / period);
  const beats: number[] = [];
  const downbeats: number[] = [];
  for (let i = firstIndex; ; i++) {
    const time = anchorS + i * period;
    if (time >= analysis.durationS) break;
    if (time < 0) continue;
    beats.push(time);
    if (i % 4 === 0) downbeats.push(time);
  }
  if (!beats.length) throw new RangeError('Não foi possível gerar batidas para esse trecho.');
  return { ...analysis, bpm, bpmConfidence: 1, beats, downbeats };
}

export interface OnsetEnvelope {
  env: Float32Array;
  bands: [Float32Array, Float32Array, Float32Array];
  /** Quadros por segundo do envelope. */
  rate: number;
  /**
   * Deslocamento (s) do quadro 0 até o ataque que ele detecta. O quadro f cobre
   * [f·hop, f·hop+janela) e o fluxo compara com o quadro f-1: o pico aparece
   * meia janela + 1 salto depois do início do ataque. Medido com cliques sintéticos:
   * com só meia janela, toda batida saía ~24 ms adiantada.
   */
  offsetS: number;
  /** Nível (amplitude, 0..1) do subgrave 30–120 Hz por quadro: bumbo + baixo sustentado. */
  bassLevel?: Float32Array;
}

/** Envelope de ataques: fluxo espectral positivo em log, suavizado. */
export function onsetEnvelope(samples: Float32Array, sampleRate: number): OnsetEnvelope {
  const hop = 512;
  const spec = stft(samples, sampleRate, 2048, hop);
  const n = spec.mags.length;
  // fluxo por faixa (grave, médio, agudo), cada uma normalizada: o bumbo pesa tanto quanto a caixa
  const binHz = sampleRate / spec.size;
  const bands: [number, number][] = [
    [Math.max(1, Math.round(30 / binHz)), Math.round(200 / binHz)],
    [Math.round(200 / binHz), Math.round(2000 / binHz)],
    [Math.round(2000 / binHz), Math.min(spec.size / 2, Math.round(8000 / sampleRate * spec.size))],
  ];
  const env = new Float32Array(n);
  const bandEnvelopes: Float32Array[] = [];
  // Pesos percussivos: prioriza bumbo (grave) e ataque de caixa/prato (agudo),
  // suprimindo notas sustentadas (voz/guitarra/synth) na faixa média.
  const bandWeights = [1.25, 0.78, 1.1] as const;
  for (let bIdx = 0; bIdx < bands.length; bIdx++) {
    const [lo, hi] = bands[bIdx]!;
    const band = new Float32Array(n);
    let prevB: Float32Array | null = null;
    let prev2B: Float32Array | null = null;
    for (let f = 0; f < n; f++) {
      const m = spec.mags[f]!;
      const lm = new Float32Array(hi - lo);
      for (let i = lo; i < hi; i++) lm[i - lo] = Math.log1p(100 * m[i]!);
      if (prevB) {
        let s2 = 0;
        for (let i = 0; i < lm.length; i++) {
          const ref = bIdx === 1 && prev2B ? Math.max(prevB[i]!, 0.5 * (prevB[i]! + prev2B[i]!)) : prevB[i]!;
          const d = lm[i]! - ref;
          if (d > 0) s2 += d;
        }
        band[f] = s2;
      }
      prev2B = prevB;
      prevB = lm;
    }
    const nb = normalize(band);
    bandEnvelopes.push(nb);
    const w = bandWeights[bIdx] ?? 1;
    for (let f = 0; f < n; f++) env[f] = env[f]! + nb[f]! * w;
  }
  // nível do subgrave (não é fluxo): o drop é onde o bumbo/baixo ENTRA e fica
  const subLo = Math.max(1, Math.round(30 / binHz));
  const subHi = Math.max(subLo + 1, Math.round(120 / binHz));
  const bassLevel = new Float32Array(n);
  for (let f = 0; f < n; f++) {
    const m = spec.mags[f]!;
    let e = 0;
    for (let i = subLo; i < subHi; i++) e += m[i]! * m[i]!;
    bassLevel[f] = Math.sqrt(e);
  }
  // remove a tendência local (deixa só os picos)
  const trend = movingAverage(env, 8);
  for (let i = 0; i < n; i++) env[i] = Math.max(0, env[i]! - trend[i]!);
  return {
    env: normalize(env),
    bands: bandEnvelopes as OnsetEnvelope['bands'],
    rate: sampleRate / hop,
    offsetS: (2048 / 2 + hop) / sampleRate,
    bassLevel: normalize(bassLevel),
  };
}

/** BPM por autocorrelação do envelope, com preferência suave por 90–160 BPM. */
export function estimateTempo(o: OnsetEnvelope, minBpm = 60, maxBpm = 200): { bpm: number; confidence: number } {
  const { env, rate } = o;
  const minLag = Math.floor((60 * rate) / maxBpm);
  const maxLag = Math.ceil((60 * rate) / minBpm);
  const ac: number[] = [];
  const m = mean(env);
  for (let lag = minLag; lag <= maxLag; lag++) {
    let s = 0;
    for (let i = 0; i + lag < env.length; i++) s += (env[i]! - m) * (env[i + lag]! - m);
    ac.push(s / (env.length - lag));
  }
  let best = 0;
  let bestScore = -Infinity;
  for (let i = 0; i < ac.length; i++) {
    const lag = minLag + i;
    const bpm = (60 * rate) / lag;
    // prior log-normal centrado em 120 BPM
    const prior = Math.exp(-0.5 * Math.pow(Math.log2(bpm / 120) / 0.9, 2));
    // reforço por harmônico (lag*2) ajuda a não cair no dobro/metade errado
    const h2 = i + lag < ac.length ? ac[i + lag]! : 0;
    const score = (ac[i]! + 0.5 * Math.max(0, h2)) * prior;
    if (score > bestScore) {
      bestScore = score;
      best = lag;
    }
  }
  // refinamento sub-quadro (parábola)
  const i = best - minLag;
  let lag = best;
  if (i > 0 && i < ac.length - 1) {
    const a = ac[i - 1]!;
    const b = ac[i]!;
    const c = ac[i + 1]!;
    const d = a - 2 * b + c;
    if (d !== 0) lag += (0.5 * (a - c)) / d;
  }
  // erro de oitava: se a metade do período também pulsa forte, o tempo real é o dobro
  const acAt = (l: number) => {
    const k = Math.round(l) - minLag;
    return k >= 0 && k < ac.length ? ac[k]! : (() => {
      let s2 = 0;
      const L = Math.round(l);
      for (let q = 0; q + L < env.length; q++) s2 += (env[q]! - m) * (env[q + L]! - m);
      return s2 / Math.max(1, env.length - L);
    })();
  };
  if ((60 * rate) / lag < 100 && acAt(lag / 2) > 0.3 * acAt(lag)) lag /= 2;
  const peak = ac[i] ?? 0;
  const confidence = Math.max(0, Math.min(1, peak / (Math.max(...ac.map(Math.abs)) || 1)));
  const sorted = [...ac].sort((x, y) => y - x);
  const contrast = sorted[0]! > 0 ? 1 - Math.max(0, mean(sorted.slice(Math.floor(sorted.length / 2)))) / sorted[0]! : 0;
  return { bpm: (60 * rate) / lag, confidence: Math.max(0, Math.min(1, 0.5 * confidence + 0.5 * contrast)) };
}

/** Batidas por programação dinâmica: cada batida num pico de ataque, espaçadas ~1 período. */
export function trackBeats(o: OnsetEnvelope, bpm: number, tightness = 100): number[] {
  const { env, rate } = o;
  const period = (60 * rate) / bpm;
  const n = env.length;
  const score = new Float64Array(n);
  const back = new Int32Array(n).fill(-1);
  for (let i = 0; i < n; i++) {
    let best = 0;
    let arg = -1;
    const lo = Math.max(0, Math.round(i - 2 * period));
    const hi = Math.round(i - period / 2);
    for (let j = lo; j <= hi; j++) {
      const pen = -tightness * Math.pow(Math.log((i - j) / period), 2);
      const v = score[j]! + pen;
      if (arg < 0 || v > best) {
        best = v;
        arg = j;
      }
    }
    score[i] = env[i]! + (arg >= 0 ? Math.max(0, best) : 0);
    back[i] = arg >= 0 && best > 0 ? arg : -1;
  }
  // começa do melhor ponto no último período
  let end = n - 1;
  let bestEnd = -Infinity;
  for (let i = Math.max(0, Math.floor(n - period)); i < n; i++) {
    if (score[i]! > bestEnd) {
      bestEnd = score[i]!;
      end = i;
    }
  }
  const beats: number[] = [];
  for (let i = end; i >= 0; i = back[i]!) {
    // refina o pico entre quadros (parábola): sem isso o erro chega a meio quadro de análise (~12 ms)
    const a = env[i - 1] ?? env[i]!;
    const b = env[i]!;
    const c = env[i + 1] ?? env[i]!;
    const d = a - 2 * b + c;
    const frac = d < 0 ? Math.max(-0.5, Math.min(0.5, (0.5 * (a - c)) / d)) : 0;
    beats.push((i + frac) / rate + o.offsetS);
    if (back[i] === -1) break;
  }
  beats.reverse();
  // Se a faixa começa com uma pausa, preserva a fase da grade inferida pelo primeiro
  // ataque e completa os tempos anteriores. A montagem pode então alinhar intro,
  // títulos e primeiros cortes sem deslocar a pulsação quando a música entra.
  if (beats.length >= 2) {
    const intervals = beats.slice(1, Math.min(beats.length, 17))
      .map((beat, index) => beat - beats[index]!)
      .filter((interval) => Number.isFinite(interval) && interval > 0);
    const sorted = [...intervals].sort((a, b) => a - b);
    const middle = Math.floor(sorted.length / 2);
    const periodS = sorted.length
      ? sorted.length % 2 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2
      : 60 / bpm;
    const expectedPeriodS = 60 / bpm;
    const stablePeriodS = periodS >= expectedPeriodS * 0.75 && periodS <= expectedPeriodS * 1.25
      ? periodS
      : expectedPeriodS;
    while (beats[0]! - stablePeriodS >= 0) {
      beats.unshift(beats[0]! - stablePeriodS);
    }
  }
  return beats;
}

/** Detecta se o andamento varia significativamente (aceleração/desaceleração) nas janelas de batidas. */
export function detectVariableTempo(beats: number[]): boolean {
  if (beats.length < 8) return false;
  const intervals: number[] = [];
  for (let i = 1; i < beats.length; i++) {
    const dt = beats[i]! - beats[i - 1]!;
    if (Number.isFinite(dt) && dt > 0.15 && dt < 2) intervals.push(dt);
  }
  if (intervals.length < 6) return false;
  const winSize = Math.min(8, intervals.length);
  let highVarWindows = 0;
  let totalWindows = 0;
  for (let i = 0; i + winSize <= intervals.length; i++) {
    const slice = intervals.slice(i, i + winSize);
    const avg = mean(slice);
    if (avg <= 0) continue;
    totalWindows++;
    const variance = mean(slice.map((v) => (v - avg) * (v - avg)));
    if (Math.sqrt(variance) / avg > 0.085) highVarWindows++;
  }
  if (totalWindows > 0 && highVarWindows >= Math.max(2, Math.ceil(totalWindows * 0.25))) return true;
  const mid = Math.floor(intervals.length / 2);
  const firstAvg = mean(intervals.slice(0, mid));
  const secondAvg = mean(intervals.slice(mid));
  if (firstAvg > 0 && Math.abs(secondAvg - firstAvg) / firstAvg > 0.09) return true;
  return false;
}

function peakNear(arr: Float32Array, o: OnsetEnvelope, t: number, radius = 1): number {
  const i = Math.round((t - o.offsetS) * o.rate);
  let m = 0;
  for (let k = -radius; k <= radius; k++) m = Math.max(m, arr[i + k] ?? 0);
  return m;
}

/**
 * Corrige trechos em que o rastreador travou no contratempo (chimbal entre os bumbos),
 * comum em intros esparsas: lá o grave (bumbo/baixo) cai no MEIO das batidas detectadas.
 * Para cada batida compara, numa janela de ±4 batidas, o ataque grave nas batidas × nos
 * pontos médios. Trechos claramente no contratempo são refeitos estendendo a grade do
 * trecho confiável vizinho (mesmo período), com cada batida ajustada ao pico de ataque
 * mais próximo (±30 ms) — assim a junção não ganha batidas tortas.
 */
export function correctOffbeatPhase(beats: number[], o: OnsetEnvelope): number[] {
  if (beats.length < 12) return beats;
  const bass = o.bands[0];
  const periods = beats.slice(1).map((t, i) => t - beats[i]!);
  const median = [...periods].sort((a, b) => a - b)[Math.floor(periods.length / 2)]!;
  const onAt = beats.map((t) => peakNear(bass, o, t));
  const offAt = beats.map((t, i) => peakNear(bass, o, t + (periods[i] ?? periods[i - 1] ?? median) / 2));
  const flagged: boolean[] = [];
  const inPhase: boolean[] = [];
  for (let i = 0; i < beats.length; i++) {
    let on = 0;
    let off = 0;
    for (let k = Math.max(0, i - 4); k < Math.min(beats.length, i + 4); k++) {
      on += onAt[k]!;
      off += offAt[k]!;
    }
    flagged.push(off > 1.3 * on + 0.1);
    inPhase.push(on > 2 * off + 0.1);
  }
  if (!flagged.some(Boolean)) return beats;
  const snap = (t: number) => {
    const c = Math.round((t - o.offsetS) * o.rate);
    const r = Math.max(1, Math.round(0.03 * o.rate));
    let best = -1;
    let bestV = 0.1;
    for (let k = c - r; k <= c + r; k++) {
      const v = o.env[k] ?? 0;
      if (v > bestV) {
        bestV = v;
        best = k;
      }
    }
    return best < 0 ? t : best / o.rate + o.offsetS;
  };
  const stableFrom = (i: number, dir: 1 | -1) => {
    for (let j = i; j >= 0 && j < beats.length; j += dir) {
      let ok = true;
      for (let k = 0; k < 4; k++) {
        const q = j + dir * k;
        // em fase E com intervalos regulares: a junção "recuperando" a fase não serve de âncora
        if (!inPhase[q] || Math.abs((periods[q] ?? median) - median) > 0.03 * median) ok = false;
      }
      if (ok) return j;
    }
    return -1;
  };
  let out = [...beats];
  let i = 0;
  while (i < beats.length) {
    if (!flagged[i]) {
      i++;
      continue;
    }
    let end = i;
    while (end + 1 < beats.length && flagged[end + 1]) end++;
    const after = stableFrom(end + 1, 1);
    const before = stableFrom(i - 1, -1);
    const anchor = after >= 0 && (before < 0 || after - end <= i - before) ? after : before;
    if (anchor < 0) {
      i = end + 1;
      continue;
    }
    const dir = anchor > end ? -1 : 1;
    // período medido só do lado confiável (a junção torta não entra na média)
    const window = dir < 0 ? beats.slice(anchor, anchor + 9) : beats.slice(Math.max(0, anchor - 8), anchor + 1);
    const local = window.length >= 3 ? (window.at(-1)! - window[0]!) / (window.length - 1) : median;
    const from = dir < 0 ? beats[i]! - local / 2 : beats[anchor]!;
    const to = dir < 0 ? beats[anchor]! : beats[end]! + local / 2;
    const grid: number[] = [];
    // grade pura a partir da âncora; o ajuste ao pico não realimenta o passo (sem deriva)
    for (let n = 1; ; n++) {
      const t = beats[anchor]! + dir * n * local;
      if (dir < 0 ? t < Math.max(0, from) : t > to) break;
      const s2 = snap(t);
      grid.push(Math.abs(s2 - t) <= 0.02 ? s2 : t);
    }
    const lo = dir < 0 ? from : beats[anchor]!;
    const hi = dir < 0 ? beats[anchor]! : to;
    out = [...out.filter((t) => t <= lo + 1e-6 || t >= hi - 1e-6 || t === beats[anchor]), ...grid].sort((x, y) => x - y);
    i = end + 1;
  }
  const clean: number[] = [];
  for (const t of out) {
    const prev = clean.at(-1);
    if (prev !== undefined && t - prev <= 0.5 * median) continue;
    if (prev !== undefined && t - prev > 1.5 * median) {
      const k = Math.round((t - prev) / median);
      for (let j = 1; j < k; j++) clean.push(prev + ((t - prev) * j) / k);
    }
    clean.push(t);
  }
  return clean;
}

/**
 * Estima o compasso (3/4, 4/4 ou 6/8) e os tempos fortes. O tempo forte é onde entram
 * juntos o grave (bumbo + nota do baixo) e a troca de acorde (fluxo na faixa média),
 * não só o ataque geral: com bumbo em 1 e 3 e caixa em 2 e 4, o ataque geral empata.
 */
export function detectMeterAndDownbeats(beats: number[], o: OnsetEnvelope): { meter: 3 | 4 | 6; downbeats: number[] } {
  if (beats.length < 8) return { meter: 4, downbeats: beats.filter((_, i) => i % 4 === 0) };
  const strength = beats.map((t) => {
    const i = Math.round((t - o.offsetS) * o.rate);
    let s = 0;
    for (let k = -2; k <= 2; k++) s += o.env[i + k] ?? 0;
    return s + 1.5 * peakNear(o.bands[0], o, t, 2) + 1.0 * peakNear(o.bands[1], o, t, 2);
  });
  const globalMean = mean(strength) || 1;
  let bestMeter: 3 | 4 | 6 = 4;
  let bestPhase = 0;
  let bestScore = -Infinity;
  const meters: (3 | 4 | 6)[] = [4, 3, 6];
  for (const meter of meters) {
    if (beats.length < meter * 3) continue;
    let phaseBest = 0;
    let phaseMax = -Infinity;
    for (let ph = 0; ph < meter; ph++) {
      let s = 0;
      let c = 0;
      for (let i = ph; i < beats.length; i += meter) {
        s += strength[i]!;
        c++;
      }
      const avg = c ? s / c : 0;
      if (avg > phaseMax) {
        phaseMax = avg;
        phaseBest = ph;
      }
    }
    const contrast = (phaseMax - globalMean) / globalMean;
    const prior = meter === 4 ? 0.08 : meter === 3 ? 0 : -0.04;
    const score = contrast + prior;
    if (score > bestScore) {
      bestScore = score;
      bestMeter = meter;
      bestPhase = phaseBest;
    }
  }
  return { meter: bestMeter, downbeats: beats.filter((_, i) => i % bestMeter === bestPhase) };
}

/** Compassos (3/4, 4/4 ou 6/8): escolhe a fase cujas batidas têm mais ataque/grave. */
export function downbeatsFrom(beats: number[], o: OnsetEnvelope): number[] {
  return detectMeterAndDownbeats(beats, o).downbeats;
}

/** Energia (RMS em dB normalizada 0..1) a cada `stepS`. */
export function energyCurve(samples: Float32Array, sampleRate: number, stepS = 0.25): { energy: number[]; loudnessDb: number } {
  const win = Math.max(1, Math.round(sampleRate * stepS));
  const rms = rmsFrames(samples, win);
  const db = Array.from(rms, toDb);
  const lo = percentile(db, 5);
  const hi = percentile(db, 98);
  const span = Math.max(6, hi - lo);
  const energy = db.map((d) => Math.max(0, Math.min(1, (d - lo) / span)));
  return { energy: Array.from(movingAverage(energy, 2)), loudnessDb: toDb(Math.sqrt(mean(Array.from(rms, (r) => r * r)))) };
}

/**
 * Seções: divide nos compassos onde a energia muda bastante (blocos de 4 ou 8
 * compassos) e dá nome pela energia relativa e posição. Drop = maior salto de
 * energia num início de compasso, depois de um trecho mais baixo.
 */
/**
 * Refina o instante do drop. A janela de 4 s de `findSections` acha a região certa mas
 * espalha o pico: com subida/riser alto antes do drop, o maior salto médio cai 1–5 batidas
 * antes. Aqui procura, entre as batidas vizinhas, a que tem o maior contraste CURTO
 * (1 compasso antes × 1 compasso depois) de grave e de energia — o instante em que o
 * bumbo/baixo entra de verdade —, com leve preferência pelo tempo forte.
 */
export function refineDropTime(
  drop: number,
  beats: number[],
  downbeats: number[],
  o: OnsetEnvelope,
  energy: number[],
  stepS: number,
): number {
  if (beats.length < 8) return drop;
  const idx = beats.reduce((best, t, i) => (Math.abs(t - drop) < Math.abs(beats[best]! - drop) ? i : best), 0);
  const period = (beats.at(-1)! - beats[0]!) / Math.max(1, beats.length - 1);
  const bar = period * 4;
  const level = o.bassLevel ?? o.bands[0];
  // nível: o quadro f representa o CENTRO da sua janela (meia janela = offset − 1 salto)
  const center = o.bassLevel ? o.offsetS - 1 / o.rate : o.offsetS;
  // margem de meia janela: o ataque em t não pode vazar para a janela "antes"
  const guard = o.bassLevel ? o.offsetS - 1 / o.rate : 0;
  const bassMean = (a: number, b: number) => {
    const i0 = Math.max(0, Math.round((a - center) * o.rate));
    const i1 = Math.min(level.length, Math.round((b - center) * o.rate));
    let s = 0;
    for (let i = i0; i < i1; i++) s += level[i]!;
    return i1 > i0 ? s / (i1 - i0) : 0;
  };
  const eMean = (a: number, b: number) => {
    const i0 = Math.max(0, Math.floor(a / stepS));
    const i1 = Math.max(i0 + 1, Math.min(energy.length, Math.floor(b / stepS)));
    return mean(energy.slice(i0, i1));
  };
  const downSet = new Set(downbeats.map((d) => Math.round(d * 100)));
  const cands: { t: number; bass: number; hit: number; energy: number }[] = [];
  for (let i = Math.max(1, idx - 8); i <= Math.min(beats.length - 2, idx + 8); i++) {
    const t = beats[i]!;
    cands.push({
      t,
      bass: bassMean(t + guard, t + bar) - bassMean(t - bar, t - guard),
      // a primeira batida do drop já é a forte: compara com a batida imediatamente anterior
      hit: bassMean(t + guard, t + period) - bassMean(t - period, t - guard),
      energy: eMean(t, t + bar) - eMean(t - bar, t),
    });
  }
  // normaliza cada sinal pelo maior salto da vizinhança: um riser alto (ruído com grave)
  // encolhe o salto absoluto do subgrave, mas ele continua sendo o maior ali
  const maxBass = Math.max(1e-6, ...cands.map((c) => c.bass));
  const maxEnergy = Math.max(1e-6, ...cands.map((c) => c.energy));
  const maxHit = Math.max(1e-6, ...cands.map((c) => c.hit));
  let best = drop;
  let bestScore = -Infinity;
  for (const c of cands) {
    const score = c.bass / maxBass + 0.6 * (c.hit / maxHit) + 0.4 * (c.energy / maxEnergy) + (downSet.has(Math.round(c.t * 100)) ? 0.05 : 0);
    if (score > bestScore) {
      bestScore = score;
      best = c.t;
    }
  }
  return best;
}

/**
 * Fronteiras de estrutura pela textura do som (não só pelo volume): timbre (12 faixas de
 * frequência) + harmonia (croma de 12 notas) médios por compasso, comparados por similaridade.
 * Música moderna muito comprimida tem energia quase constante — só pelo volume, verso e refrão
 * viravam um bloco único de 2 minutos. Aqui o verso→refrão aparece mesmo com o volume igual.
 */
export function structuralBoundaries(samples: Float32Array, sampleRate: number, downbeats: number[]): number[] {
  if (downbeats.length < 12) return [];
  const size = 2048;
  const hop = 1024;
  const binHz = sampleRate / size;
  const bandEdges = Array.from({ length: 13 }, (_, i) => 60 * Math.pow(8000 / 60, i / 12));
  const bars = downbeats.length - 1;
  const dims = 24;
  const sums = Array.from({ length: bars }, () => new Float64Array(dims));
  const counts = new Uint32Array(bars);
  let bar = 0;
  forEachSpectrum(samples, size, hop, (m, f) => {
    const t = (f * hop + size / 2) / sampleRate;
    while (bar < bars && t >= downbeats[bar + 1]!) bar++;
    if (bar >= bars || t < downbeats[0]!) return;
    const v = sums[bar]!;
    for (let i = 1; i < m.length; i++) {
      const hz = i * binHz;
      if (hz < 60 || hz > 8000) continue;
      const e = m[i]! * m[i]!;
      let band = 0;
      while (band < 11 && hz >= bandEdges[band + 1]!) band++;
      v[band] = v[band]! + e;
      if (hz >= 100 && hz <= 4000) {
        const pitch = ((Math.round(12 * Math.log2(hz / 440)) % 12) + 12) % 12;
        v[12 + pitch] = v[12 + pitch]! + e;
      }
    }
    counts[bar] = counts[bar]! + 1;
  });
  const feats = sums.map((v, i) => {
    const n = Math.max(1, counts[i]!);
    const timbre = Array.from(v.subarray(0, 12), (x) => Math.log10(1e-9 + x / n));
    const chromaRaw = Array.from(v.subarray(12), (x) => x / n);
    const chromaSum = chromaRaw.reduce((a, b) => a + b, 0) || 1;
    return [...timbre, ...chromaRaw.map((x) => (x / chromaSum) * 12)];
  });
  // padroniza cada dimensão (z-score) para timbre e croma pesarem parecido
  for (let d = 0; d < dims; d++) {
    const col = feats.map((f) => f[d]!);
    const mu = mean(col);
    const sd = Math.sqrt(mean(col.map((x) => (x - mu) ** 2))) || 1;
    for (const f of feats) f[d] = (f[d]! - mu) / sd;
  }
  const norm = feats.map((f) => Math.sqrt(f.reduce((a, x) => a + x * x, 0)) || 1);
  const sim = (a: number, b: number) => feats[a]!.reduce((acc, x, d) => acc + x * feats[b]![d]!, 0) / (norm[a]! * norm[b]!);
  const L = 4;
  const novelty = new Array<number>(bars + 1).fill(0);
  for (let b = L; b <= bars - L; b++) {
    let within = 0;
    let across = 0;
    let nw = 0;
    let na = 0;
    for (let i = b - L; i < b + L; i++) {
      for (let j = i + 1; j < b + L; j++) {
        const sameSide = (i < b) === (j < b);
        if (sameSide) { within += sim(i, j); nw++; } else { across += sim(i, j); na++; }
      }
    }
    novelty[b] = (nw ? within / nw : 0) - (na ? across / na : 0);
  }
  const positive = novelty.filter((v) => v > 0);
  if (!positive.length) return [];
  const threshold = Math.max(0.12, percentile(positive, 70));
  const picks: number[] = [];
  const candidates = novelty
    .map((value, index) => ({ value, index }))
    .filter(({ value, index }) => value >= threshold && value >= (novelty[index - 1] ?? -1) && value >= (novelty[index + 1] ?? -1))
    .sort((a, b) => b.value - a.value);
  for (const c of candidates) if (picks.every((p) => Math.abs(p - c.index) >= 4)) picks.push(c.index);
  return picks.sort((a, b) => a - b).map((index) => downbeats[index]!).filter((t) => Number.isFinite(t));
}

export function findSections(
  downbeats: number[],
  energy: number[],
  stepS: number,
  durationS: number,
  beats: number[] = [],
  refineDrop?: (t: number) => number,
  /** Nível médio do subgrave em [a, b): acha drops que um riser alto esconderia da energia total. */
  bassMean?: (a: number, b: number) => number,
  /** Fronteiras de estrutura pela textura (timbre/harmonia): blocos nunca se fundem por cima delas. */
  structure: number[] = [],
): { sections: Section[]; drops: number[] } {
  const eAt = (a: number, b: number) => {
    const i0 = Math.floor(a / stepS);
    const i1 = Math.max(i0 + 1, Math.floor(b / stepS));
    return mean(energy.slice(i0, i1));
  };
  // ---- drops, com precisão de batida: compara os 4 s antes e depois de CADA batida (não só a
  // cada 4 compassos: um drop fora dessa grade era perdido ou saía 1-2 s atrasado)
  const downSet = new Set(downbeats.map((d) => Math.round(d * 100)));
  const cand = (beats.length >= 8 ? beats : downbeats).filter((t) => t >= 4 && t <= durationS - 2);
  const hiE = percentile(energy, 75);
  const bassJumps = bassMean ? cand.map((t) => bassMean(t, Math.min(durationS, t + 4)) - bassMean(Math.max(0, t - 4), t)) : [];
  const maxBassJump = Math.max(1e-6, ...bassJumps);
  const medE = percentile(energy, 50);
  const scored = cand
    .map((t, i) => {
      const before = eAt(Math.max(0, t - 4), t);
      const after = eAt(t, Math.min(durationS, t + 4));
      const bass = bassMean ? Math.max(0, bassJumps[i]!) / maxBassJump : 0;
      return { at: t, jump: after - before, after, bass, score: after - before + 0.25 * bass + (downSet.has(Math.round(t * 100)) ? 0.02 : 0) };
    })
    // salto de energia geral OU entrada forte do grave (riser alto antes do drop encolhe o salto geral)
    .filter((c) => (c.jump > 0.12 && c.after >= hiE - 0.05) || (c.bass >= 0.8 && c.jump > -0.02 && c.after >= medE))
    .sort((a, b) => b.score - a.score);
  const jumps: { at: number; jump: number }[] = [];
  for (const c of scored) if (jumps.every((j) => Math.abs(j.at - c.at) >= 8)) jumps.push({ at: c.at, jump: c.jump });
  const drops = jumps.slice(0, 6).map((j) => (refineDrop ? refineDrop(j.at) : j.at));

  // seções: blocos de 4 compassos (ou 8 s se não houver compassos confiáveis), com um limite exatamente em cada drop
  const base: number[] = downbeats.length >= 8 ? downbeats.filter((_, i) => i % 4 === 0) : Array.from({ length: Math.ceil(durationS / 8) }, (_, i) => i * 8);
  const structural = structure.filter((t) => t > 2 && t < durationS - 2 && drops.every((d) => Math.abs(t - d) >= 2));
  const grid = [
    ...base.filter((g) => drops.every((d) => Math.abs(g - d) >= 2) && structural.every((t) => Math.abs(g - t) >= 1.5)),
    ...structural,
    ...drops,
    0,
  ].sort((a, b) => a - b);
  const uniq: number[] = [];
  for (const g of grid) if (!uniq.length || g - uniq.at(-1)! > 0.01) uniq.push(g);
  grid.length = 0;
  grid.push(...uniq, durationS);
  // junta blocos vizinhos com energia parecida (nunca atravessa um drop)
  const dropAt = new Set(drops);
  const hardBoundary = new Set(structural);
  const blocks: { s: number; e: number; en: number }[] = [];
  for (let i = 0; i + 1 < grid.length; i++) {
    const s = grid[i]!;
    const e = grid[i + 1]!;
    if (e - s < 0.5) continue;
    const en = eAt(s, e);
    const prev = blocks.at(-1);
    if (prev && !dropAt.has(s) && !hardBoundary.has(s) && Math.abs(prev.en - en) < 0.08) {
      prev.e = e;
      prev.en = eAt(prev.s, e);
    } else blocks.push({ s, e, en });
  }
  // trechos curtos demais (< ~2 compassos) são ruído da segmentação: entram no vizinho de energia
  // mais parecida (nunca apagam o início de um drop)
  const barS = downbeats.length >= 2 ? (downbeats.at(-1)! - downbeats[0]!) / (downbeats.length - 1) : 2;
  const minBlockS = Math.max(3.5, barS * 2);
  for (let i = 0; i < blocks.length && blocks.length > 2; i++) {
    const b = blocks[i]!;
    if (b.e - b.s >= minBlockS || dropAt.has(b.s)) continue;
    const prev = blocks[i - 1];
    const next = blocks[i + 1];
    const intoPrev = prev && (!next || dropAt.has(next.s) || Math.abs(prev.en - b.en) <= Math.abs(next.en - b.en));
    if (intoPrev && prev) {
      prev.e = b.e;
      prev.en = eAt(prev.s, prev.e);
    } else if (next) {
      next.s = b.s;
      next.en = eAt(next.s, next.e);
    } else continue;
    blocks.splice(i, 1);
    i--;
  }
  const ens = blocks.map((b) => b.en);
  const hi = percentile(ens, 75);
  const lo = percentile(ens, 30);
  const dropSet = new Set(drops.slice(0, 3));

  if (blocks[0]) blocks[0].s = 0;
  const sections: Section[] = blocks.map((b, i) => {
    let label: SectionLabel;
    if (i === 0 && b.en <= hi) label = 'intro';
    else if (i === blocks.length - 1 && b.en < hi) label = 'final';
    else if (dropSet.has(b.s)) label = drops[0] === b.s && b.en >= hi ? 'drop' : 'refrão';
    else if (b.en >= hi) label = 'refrão';
    else if (blocks[i + 1] && dropSet.has(blocks[i + 1]!.s)) label = 'pré-refrão';
    else if (b.en <= lo && i > 0) label = 'ponte';
    else label = 'verso';
    return { startS: b.s, endS: b.e, label, energy: Math.round(b.en * 100) / 100 };
  });
  return { sections, drops };
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function median(values: number[]): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

function detectMusicEvents(
  onset: OnsetEnvelope,
  energy: number[],
  stepS: number,
  durationS: number,
  bpmConfidence: number,
  sections: Section[],
  drops: number[],
): MusicEvent[] {
  const events: MusicEvent[] = [];
  const energyAt = (atS: number) => energy[Math.max(0, Math.min(energy.length - 1, Math.floor(atS / stepS)))] ?? 0;
  const onsetThreshold = Math.max(0.24, onset.env.reduce((sum, value) => sum + value, 0) / Math.max(1, onset.env.length) * 2.5);
  const minGap = Math.max(1, Math.round(onset.rate * 0.075));
  let lastPeak = -minGap;
  for (let i = 1; i + 1 < onset.env.length; i++) {
    const strength = onset.env[i]!;
    if (strength < onsetThreshold || strength < onset.env[i - 1]! || strength <= onset.env[i + 1]!) continue;
    if (i - lastPeak < minGap) continue;
    lastPeak = i;
    const atS = i / onset.rate + onset.offsetS;
    if (atS < 0 || atS >= durationS) continue;
    const bandStrengths = onset.bands.map((band) => band[i] ?? 0);
    const bandIndex = bandStrengths.indexOf(Math.max(...bandStrengths));
    const band: FrequencyBand = bandIndex === 0 ? 'low' : bandIndex === 1 ? 'mid' : 'high';
    const confidence = clamp01(strength * (0.5 + 0.5 * bpmConfidence));
    events.push({ atS, type: 'onset', confidence, strength, band });
    if (band === 'low' && strength >= 0.62 && energyAt(atS) >= 0.55) {
      events.push({ atS, type: 'impact', confidence: clamp01(confidence * energyAt(atS)), strength, band });
    }
  }

  const growthCandidates: { atS: number; strength: number }[] = [];
  for (let atS = 0; atS + 4 <= durationS; atS += 1) {
    const levels = Array.from({ length: 4 }, (_, second) =>
      median(Array.from({ length: Math.max(1, Math.round(1 / stepS)) }, (_, i) => energyAt(atS + second + i * stepS))),
    );
    const rises = levels.slice(1).map((level, index) => level - levels[index]!);
    const rise = levels.at(-1)! - levels[0]!;
    const largestStep = Math.max(...rises);
    if (rise >= 0.16 && rises.filter((delta) => delta > 0.015).length >= 2
      && largestStep < rise * 0.7 && rises.every((delta) => delta >= -0.08)) {
      growthCandidates.push({ atS, strength: rise });
    }
  }
  for (let i = 0; i < growthCandidates.length;) {
    const first = growthCandidates[i]!;
    let end = first.atS + 4;
    let strength = first.strength;
    while (i + 1 < growthCandidates.length && growthCandidates[i + 1]!.atS <= end) {
      i++;
      end = Math.max(end, growthCandidates[i]!.atS + 4);
      strength = Math.max(strength, growthCandidates[i]!.strength);
    }
    events.push({
      atS: first.atS,
      type: 'growth',
      durationS: Math.min(durationS - first.atS, end - first.atS),
      confidence: clamp01(0.45 + strength),
      strength,
    });
    i++;
  }

  let pauseStart: number | null = null;
  for (let i = 0; i <= energy.length; i++) {
    const atS = i * stepS;
    const quiet = i < energy.length && energy[i]! <= 0.08;
    if (quiet && pauseStart === null) pauseStart = atS;
    if ((!quiet || i === energy.length) && pauseStart !== null) {
      const duration = Math.min(durationS, atS) - pauseStart;
      if (duration >= 0.5) {
        events.push({
          atS: pauseStart,
          type: 'pause',
          durationS: duration,
          confidence: clamp01(0.55 + Math.min(0.35, (0.5 - median(energy)) * 0.7)),
          strength: clamp01(1 - median(energy.slice(Math.floor(pauseStart / stepS), i))),
        });
      }
      pauseStart = null;
    }
  }

  for (const atS of drops) {
    const before = median(Array.from({ length: 16 }, (_, i) => energyAt(Math.max(0, atS - 4 + i * stepS))));
    const after = median(Array.from({ length: 16 }, (_, i) => energyAt(atS + i * stepS)));
    const rise = Math.max(0, after - before);
    events.push({ atS, type: 'drop', confidence: clamp01(0.5 + rise), strength: rise });
  }
  for (const [index, section] of sections.slice(1).entries()) {
    events.push({
      atS: section.startS,
      type: 'section-change',
      confidence: 0.55,
      strength: Math.abs(section.energy - (sections[index]?.energy ?? section.energy)),
    });
  }

  const onsets = events.filter((event) => event.type === 'onset').map((event) => event.atS);
  let lastRhythmChangeS = -Infinity;
  for (let atS = 4; atS + 4 <= durationS; atS += 2) {
    const before = onsets.filter((time) => time >= atS - 4 && time < atS).map((time, i, all) => i ? time - all[i - 1]! : 0).filter((value) => value > 0);
    const after = onsets.filter((time) => time >= atS && time < atS + 4).map((time, i, all) => i ? time - all[i - 1]! : 0).filter((value) => value > 0);
    if (before.length < 3 || after.length < 3) continue;
    const previousInterval = median(before);
    const nextInterval = median(after);
    const variation = Math.abs(nextInterval - previousInterval) / Math.max(0.01, previousInterval);
    if (variation >= 0.3 && atS - lastRhythmChangeS >= 4) {
      events.push({
        atS,
        type: 'rhythm-change',
        confidence: clamp01(0.45 + variation * 0.35),
        strength: variation,
        direction: nextInterval < previousInterval ? 'faster' : 'slower',
      });
      lastRhythmChangeS = atS;
    }
  }

  return events
    .filter((event) => Number.isFinite(event.atS) && event.atS >= 0 && event.atS < durationS)
    .sort((a, b) => a.atS - b.atS || a.type.localeCompare(b.type));
}

/** Análise completa a partir de PCM mono float. */
export function analyzeMusic(samples: Float32Array, sampleRate: number): MusicAnalysis {
  const durationS = samples.length / sampleRate;
  const o = onsetEnvelope(samples, sampleRate);
  let { bpm, confidence } = estimateTempo(o);
  // leva para a faixa usual de edição (70–180)
  while (bpm < 70) bpm *= 2;
  while (bpm > 180) bpm /= 2;
  let beats = trackBeats(o, bpm);
  // Verifica se o andamento muda entre metades da faixa; se sim, relaxa a rigidez do rastreador
  // para acompanhar acelerações/desacelerações reais dos ataques.
  const half = Math.floor(o.env.length / 2);
  let tempoVariable = detectVariableTempo(beats);
  if (!tempoVariable && half > o.rate * 6) {
    const firstBpm = estimateTempo({ ...o, env: o.env.subarray(0, half) }).bpm;
    const secondBpm = estimateTempo({ ...o, env: o.env.subarray(half) }).bpm;
    const ratio = Math.max(firstBpm, secondBpm) / Math.max(1, Math.min(firstBpm, secondBpm));
    if (ratio > 1.08 && ratio < 1.85) {
      tempoVariable = true;
    }
  }
  if (tempoVariable) {
    beats = trackBeats(o, bpm, 28);
    tempoVariable = detectVariableTempo(beats) || tempoVariable;
  }
  // a regrade usa período constante: em andamento variável o rastreador já segue os ataques
  if (!tempoVariable) beats = correctOffbeatPhase(beats, o);
  const { meter, downbeats } = detectMeterAndDownbeats(beats, o);
  const stepS = 0.25;
  const { energy, loudnessDb } = energyCurve(samples, sampleRate, stepS);
  const level = o.bassLevel!;
  const levelCenter = o.offsetS - 1 / o.rate;
  const bassMean = (a: number, b: number) => {
    const i0 = Math.max(0, Math.round((a - levelCenter) * o.rate));
    const i1 = Math.min(level.length, Math.round((b - levelCenter) * o.rate));
    let sum = 0;
    for (let i = i0; i < i1; i++) sum += level[i]!;
    return i1 > i0 ? sum / (i1 - i0) : 0;
  };
  const structure = structuralBoundaries(samples, sampleRate, downbeats);
  const { sections, drops } = findSections(downbeats, energy, stepS, durationS, beats, (t) => refineDropTime(t, beats, downbeats, o, energy, stepS), bassMean, structure);
  const events = detectMusicEvents(o, energy, stepS, durationS, confidence, sections, drops);
  const onsetDensity = mean(Array.from(o.env).map((v) => (v > 0.3 ? 1 : 0))) * o.rate; // ataques/s
  const intensity = Math.round(Math.max(0, Math.min(100, 70 * mean(energy) + 6 * Math.min(5, onsetDensity))));
  return {
    version: MUSIC_ANALYSIS_VERSION,
    durationS,
    bpm: Math.round(bpm * 10) / 10,
    bpmConfidence: Math.round(confidence * 100) / 100,
    beats: beats.map((b) => Math.round(b * 1000) / 1000),
    downbeats: downbeats.map((b) => Math.round(b * 1000) / 1000),
    energy: energy.map((e) => Math.round(e * 1000) / 1000),
    energyStepS: stepS,
    sections,
    drops: drops.map((d) => Math.round(d * 1000) / 1000),
    events: events.map((event) => ({
      ...event,
      atS: Math.round(event.atS * 1000) / 1000,
      ...(event.durationS === undefined ? {} : { durationS: Math.round(event.durationS * 1000) / 1000 }),
      confidence: Math.round(event.confidence * 100) / 100,
      strength: Math.round(event.strength * 1000) / 1000,
    })),
    intensity,
    loudnessDb: Math.round(loudnessDb * 10) / 10,
    tempoVariable,
    meter,
  };
}
