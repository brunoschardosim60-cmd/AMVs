/**
 * Análise de episódio a partir de estatísticas por quadro (vídeo) e PCM (áudio):
 * cortes de cena → planos; movimento, clarões e volume por plano → intensidade;
 * falas e gritos por energia na faixa de voz (ou pelas legendas, quando houver).
 */
import { forEachSpectrum, mean, movingAverage, percentile, rmsFrames, toDb } from './dsp.js';
import { impactScore, type Cue } from './subtitles.js';

export const EPISODE_ANALYSIS_VERSION = 'e5';

export interface FrameStat {
  t: number;
  /** Diferença para o quadro anterior (0..1) — cortes. */
  scene: number;
  /** Diferença média de luma (0..255) — movimento. */
  ydif: number;
  /** Luma média (0..255) — clarões e cenas escuras. */
  yavg: number;
  /** Saturação média do quadro (SATAVG do signalstats, 0..~180). Ausente em análises antigas. */
  sat?: number;
}

export type ShotTag = 'ação' | 'impacto' | 'fala' | 'grito' | 'calma' | 'clarão' | 'escura';

export interface Shot {
  startS: number;
  endS: number;
  /** 0..1 relativos ao episódio. */
  motion: number;
  loud: number;
  /** 0..1 — o que o Auto AMV usa para escolher cenas de impacto. */
  intensity: number;
  brightness: number;
  tags: ShotTag[];
  /** Fala de legenda dentro do plano, se houver. */
  line: string | null;
  /**
   * Instante (s, no episódio) do maior movimento do plano — o "golpe". O Gerar meu AMV
   * encaixa esse instante na batida. Heurístico: maior diferença entre quadros.
   */
  peakS: number;
  /**
   * Saturação média 0..1 (≈ 0,15 já é cena bem colorida; < 0,06 é quase cinza). Ausente em
   * análises antigas. A revisão de cor usa para não deixar a montagem "lavada"/preto e branco.
   */
  saturation?: number;
}

/** Legenda gravada na imagem (hardsub): onde aparece e em que faixa da tela. */
export interface BurnedSubtitles {
  /** Topo da faixa onde o texto aparece (0..1 da altura); abaixo disso é legenda. */
  bandTop: number;
  /** Trechos do episódio com legenda visível. */
  intervals: { startS: number; endS: number }[];
  /** Fração das falas com legenda visível (0..1). */
  coverage: number;
}

/**
 * Sequência = trecho contínuo do episódio (uma luta, uma cena calma). Serve para o
 * AMV ficar numa luta só em vez de misturar lutas diferentes.
 */
export interface Sequence {
  /** Estável: `s<início em décimos de segundo>`. */
  id: string;
  startS: number;
  endS: number;
  kind: 'luta' | 'calma';
  /** Média das cenas mais fortes (0..1). */
  intensity: number;
  /** Maior intensidade de uma cena (0..1). */
  peak: number;
  shotCount: number;
}

export interface SpeechSegment {
  startS: number;
  endS: number;
  kind: 'fala' | 'grito';
  confidence: number;
  text: string | null;
  language?: string | null;
  /** 0..1 — quão "marcante" (curta, exclamação, grito). */
  impact: number;
  /** dB RMS aproximado (percentil 90 do trecho), usado para compensar diferenças entre episódios. */
  loudnessDb?: number;
}

export interface EpisodeAnalysis {
  version: string;
  durationS: number;
  shots: Shot[];
  /** Lutas e trechos calmos, em ordem. */
  sequences: Sequence[];
  speech: SpeechSegment[];
  /** Índice da faixa usada para medir loudness das falas; null = faixa padrão/única. */
  speechAudioStreamIndex?: number | null;
  /** Legendas embutidas lidas do arquivo (se texto). */
  subtitles: Cue[];
  /** Intensidade 0..1 a cada `curveStepS` (para gráficos). */
  intensityCurve: number[];
  curveStepS: number;
  /** Legenda gravada na imagem, quando o episódio tem (null = verificado e não tem). */
  burnedSubtitles?: BurnedSubtitles | null;
  /** Trechos de quadro (quase) preto: piscadas e fades do episódio que viram "tela preta" no AMV. */
  darkSpans?: { startS: number; endS: number }[];
}

/** Cortes: picos de `scene` acima do limiar, com intervalo mínimo. */
export function detectCuts(frames: FrameStat[], threshold = 0.32, minGapS = 0.35): number[] {
  const cuts: number[] = [];
  for (let i = 1; i + 1 < frames.length; i++) {
    const f = frames[i]!;
    if (f.scene < threshold) continue;
    if (f.scene < frames[i - 1]!.scene || f.scene < frames[i + 1]!.scene) continue;
    if (cuts.length && f.t - cuts.at(-1)! < minGapS) continue;
    cuts.push(f.t);
  }
  return cuts;
}

/** Energia de voz por quadro de áudio (dB) e razão da faixa 300–3400 Hz. */
export function voiceFeatures(samples: Float32Array, sampleRate: number, hopS = 0.032): { t: number[]; db: number[]; voiceRatio: number[] } {
  const size = 1024;
  const hop = Math.round(sampleRate * hopS);
  const binHz = sampleRate / size;
  const v0 = Math.round(300 / binHz);
  const v1 = Math.round(3400 / binHz);
  const rms = rmsFrames(samples, hop);
  const t: number[] = [];
  const db: number[] = [];
  const voiceRatio: number[] = [];
  forEachSpectrum(samples, size, hop, (m, f) => {
    let all = 0;
    let voice = 0;
    for (let i = 1; i < m.length; i++) {
      const magnitude = m[i] ?? 0;
      const e = magnitude * magnitude;
      all += e;
      if (i >= v0 && i <= v1) voice += e;
    }
    t.push((f * hop + size / 2) / sampleRate);
    db.push(toDb(rms[f] ?? 0));
    voiceRatio.push(all > 0 ? voice / all : 0);
  });
  return { t, db, voiceRatio };
}

/**
 * Falas e gritos sem IA: trechos com energia acima do ruído de fundo e espectro
 * concentrado na faixa de voz. Gritos = os trechos de voz mais altos. É heurístico:
 * a confiança fica moderada e as legendas (quando existem) têm prioridade.
 */
export function detectSpeech(feat: { t: number[]; db: number[]; voiceRatio: number[] }, subtitles: Cue[] = []): SpeechSegment[] {
  const out: SpeechSegment[] = [];
  if (subtitles.length) {
    // legendas: tempo exato e texto
    const voiceBandDb = (i: number) => {
      const ratio = Math.max(0, Math.min(1, feat.voiceRatio[i] ?? 0));
      return (feat.db[i] ?? -90) + 10 * Math.log10(Math.max(0.001, ratio));
    };
    const loudAt = (a: number, b: number) => {
      const xs: number[] = [];
      for (let i = 0; i < feat.t.length; i++) {
        if (feat.t[i]! >= a && feat.t[i]! <= b && (feat.voiceRatio[i] ?? 0) >= 0.25) xs.push(voiceBandDb(i));
      }
      return xs.length ? percentile(xs, 90) : -90;
    };
    const louds = subtitles.map((c) => loudAt(c.startS, c.endS));
    const shoutLevel = percentile(louds, 88);
    subtitles.forEach((c, i) => {
      const shout = louds[i]! >= shoutLevel && louds[i]! > -25;
      out.push({ startS: c.startS, endS: c.endS, kind: shout ? 'grito' : 'fala', confidence: 0.9, text: c.text, ...(c.language ? { language: c.language } : {}), impact: Math.min(1, impactScore(c.text) + (shout ? 0.25 : 0)), ...(louds[i]! > -90 ? { loudnessDb: Math.round(louds[i]! * 10) / 10 } : {}) });
    });
    return out;
  }
  const n = feat.t.length;
  if (!n) return out;
  const floor = percentile(feat.db, 20);
  const smoothRatio = movingAverage(feat.voiceRatio, 4);
  const smoothDb = movingAverage(feat.db, 3);
  const isVoice = (i: number) => smoothRatio[i]! > 0.55 && smoothDb[i]! > floor + 12;
  let start = -1;
  let gap = 0;
  const minLen = 0.3;
  const step = n > 1 ? feat.t[1]! - feat.t[0]! : 0.032;
  for (let i = 0; i <= n; i++) {
    const v = i < n && isVoice(i);
    if (v) {
      if (start < 0) start = i;
      gap = 0;
    } else if (start >= 0) {
      gap++;
      // tolera pausas curtas entre palavras (até ~0,25 s)
      if (gap * step > 0.25 || i === n) {
        const end = i - gap;
        const a = feat.t[start]!;
        const b = feat.t[Math.max(start, end)]! + step;
        if (b - a >= minLen) out.push({ startS: a, endS: b, kind: 'fala', confidence: 0.55, text: null, impact: 0 });
        start = -1;
        gap = 0;
      }
    }
  }
  // gritos: os 12% mais altos entre os trechos de voz
  const peakOf = (s: SpeechSegment) => {
    const xs: number[] = [];
    for (let i = 0; i < n; i++) {
      if (feat.t[i]! >= s.startS && feat.t[i]! <= s.endS && (feat.voiceRatio[i] ?? 0) >= 0.55) {
        const ratio = Math.max(0.001, Math.min(1, feat.voiceRatio[i] ?? 0));
        xs.push((feat.db[i] ?? -90) + 10 * Math.log10(ratio));
      }
    }
    return xs.length ? percentile(xs, 90) : -90;
  };
  const peaks = out.map(peakOf);
  const lvl = percentile(peaks, 88);
  out.forEach((s, i) => {
    if (peaks[i]! > -90 && Number.isFinite(peaks[i])) s.loudnessDb = Math.round(peaks[i]! * 10) / 10;
    const dur = s.endS - s.startS;
    if (peaks[i]! >= lvl && peaks[i]! > floor + 25) {
      s.kind = 'grito';
      s.confidence = 0.5;
    }
    // curto e alto = marcante
    s.impact = Math.max(0, Math.min(1, (s.kind === 'grito' ? 0.6 : 0.2) + (dur < 2.5 ? 0.2 : 0) + (peaks[i]! - floor) / 120));
  });
  return out;
}

/** Junta tudo em planos com intensidade e etiquetas. */
export function buildEpisodeAnalysis(frames: FrameStat[], durationS: number, audioDb: { t: number[]; db: number[] }, speech: SpeechSegment[], subtitles: Cue[], speechAudioStreamIndex: number | null = null): EpisodeAnalysis {
  const cuts = detectCuts(frames);
  const bounds = [0, ...cuts, durationS];
  const ydifHi = Math.max(1, percentile(frames.map((f) => f.ydif), 95));
  const dbLo = percentile(audioDb.db, 10);
  const dbHi = Math.max(dbLo + 6, percentile(audioDb.db, 98));
  const shots: Shot[] = [];
  let fi = 0;
  let ai = 0;
  for (let k = 0; k + 1 < bounds.length; k++) {
    const a = bounds[k]!;
    const b = bounds[k + 1]!;
    if (b - a < 0.2) continue;
    const fs: FrameStat[] = [];
    while (fi < frames.length && frames[fi]!.t < b) {
      if (frames[fi]!.t >= a) fs.push(frames[fi]!);
      fi++;
    }
    const dbs: number[] = [];
    while (ai < audioDb.t.length && audioDb.t[ai]! < b) {
      if (audioDb.t[ai]! >= a) dbs.push(audioDb.db[ai]!);
      ai++;
    }
    // ignora o primeiro quadro (é o corte)
    const motionRaw = mean(fs.slice(1).map((f) => f.ydif));
    const motion = Math.min(1, motionRaw / ydifHi);
    const loud = dbs.length ? Math.max(0, Math.min(1, (percentile(dbs, 90) - dbLo) / (dbHi - dbLo))) : 0;
    const brightness = mean(fs.map((f) => f.yavg)) / 255;
    const satFrames = fs.filter((f) => typeof f.sat === 'number' && Number.isFinite(f.sat));
    const saturation = satFrames.length ? Math.max(0, Math.min(1, mean(satFrames.map((f) => f.sat!)) / 128)) : undefined;
    const flash = fs.some((f, i) => i > 0 && f.yavg - fs[i - 1]!.yavg > 40);
    const inShot = speech.filter((s) => s.startS < b && s.endS > a);
    const tags: ShotTag[] = [];
    if (motion > 0.55) tags.push('ação');
    if (motion > 0.45 && loud > 0.7) tags.push('impacto');
    if (inShot.some((s) => s.kind === 'grito')) tags.push('grito');
    else if (inShot.length) tags.push('fala');
    if (motion < 0.15 && loud < 0.45) tags.push('calma');
    if (flash) tags.push('clarão');
    if (brightness < 0.12) tags.push('escura');
    const intensity = Math.max(0, Math.min(1, 0.55 * motion + 0.3 * loud + (flash ? 0.1 : 0) + (tags.includes('grito') ? 0.1 : 0) - (brightness < 0.06 ? 0.2 : 0)));
    const line = inShot.find((s) => s.text)?.text ?? null;
    // golpe: quadro de maior movimento (o 1º é o corte, não conta); sem quadros suficientes, o meio
    let peakS = (a + b) / 2;
    if (fs.length >= 3) {
      let bestY = -1;
      for (let q = 1; q < fs.length; q++) if (fs[q]!.ydif > bestY) [bestY, peakS] = [fs[q]!.ydif, fs[q]!.t];
    }
    shots.push({ startS: a, endS: b, motion: r2(motion), loud: r2(loud), intensity: r2(intensity), brightness: r2(brightness), tags, line, peakS: Math.round(peakS * 1000) / 1000, ...(saturation === undefined ? {} : { saturation: Math.round(saturation * 1000) / 1000 }) });
  }
  const step = 1;
  const curve: number[] = [];
  for (let t = 0; t < durationS; t += step) curve.push(shots.find((s) => t >= s.startS && t < s.endS)?.intensity ?? 0);
  return { version: EPISODE_ANALYSIS_VERSION, durationS, shots, sequences: buildSequences(shots), speech, speechAudioStreamIndex, subtitles, intensityCurve: Array.from(movingAverage(curve, 2), r2), curveStepS: step, darkSpans: findDarkSpans(frames) };
}

/**
 * Quadros quase pretos (luma média < 28 em faixa de TV, onde preto = 16 — o mesmo que o validador
 * da exportação chama de "tela preta") por 3+ quadros seguidos (≥ 0,1 s, o mínimo do validador). Piscadas de impacto de 1–2
 * quadros fazem parte da animação e ficam.
 */
export function findDarkSpans(frames: FrameStat[], threshold = 28): { startS: number; endS: number }[] {
  const spans: { startS: number; endS: number; n: number }[] = [];
  const frameS = frames.length >= 2 ? Math.max(0.01, (frames.at(-1)!.t - frames[0]!.t) / (frames.length - 1)) : 1 / 24;
  for (const f of frames) {
    if (f.yavg >= threshold) continue;
    const last = spans.at(-1);
    if (last && f.t - last.endS <= frameS * 2.1) {
      last.endS = f.t + frameS;
      last.n++;
    } else spans.push({ startS: f.t, endS: f.t + frameS, n: 1 });
  }
  return spans.filter((span) => span.n >= 3).map((span) => ({ startS: Math.round(span.startS * 1000) / 1000, endS: Math.round(span.endS * 1000) / 1000 }));
}

const r2 = (v: number) => Math.round(v * 100) / 100;

/** Cena "quente" (luta/ação) para formar sequências. */
const HOT = 0.4;
/** Pausa fria que ainda cabe dentro de uma mesma luta (respiro, fala, close). */
const MAX_COLD_GAP_S = 6;
/** Luta precisa ter pelo menos isto para ser uma sequência. */
const MIN_FIGHT_S = 8;
const MIN_FIGHT_SHOTS = 3;

/**
 * Agrupa planos em sequências sem modelo de visão: uma luta é um bloco de planos
 * intensos; pausas frias de até 6 s (respiro, close, fala) ficam dentro dela; um
 * trecho frio mais longo, ou uma cena escura (fade), separa uma luta da outra.
 * Blocos pequenos viram "calma". Não reconhece personagens: separa por ritmo.
 */
export function buildSequences(shots: Shot[]): Sequence[] {
  const out: Sequence[] = [];
  const make = (list: Shot[], kind: Sequence['kind']): Sequence => {
    const top = [...list].map((x) => x.intensity).sort((x, y) => y - x);
    const strong = top.slice(0, Math.max(1, Math.ceil(top.length * 0.4)));
    return {
      id: `s${Math.round(list[0]!.startS * 10)}`,
      startS: list[0]!.startS,
      endS: list.at(-1)!.endS,
      kind,
      intensity: r2(mean(strong)),
      peak: r2(top[0] ?? 0),
      shotCount: list.length,
    };
  };
  let cur: Shot[] = [];
  let cold: Shot[] = [];
  const flush = () => {
    if (!cur.length) return;
    const dur = cur.at(-1)!.endS - cur[0]!.startS;
    out.push(make(cur, dur >= MIN_FIGHT_S && cur.length >= MIN_FIGHT_SHOTS ? 'luta' : 'calma'));
    cur = [];
  };
  const flushCold = () => {
    // trecho frio longo vira sequência calma própria (não entra em luta)
    if (!cold.length) return;
    out.push(make(cold, 'calma'));
    cold = [];
  };
  for (const sh of shots) {
    const dark = sh.tags.includes('escura');
    const hot = !dark && sh.intensity >= HOT;
    if (dark) {
      flush();
      flushCold();
      continue;
    }
    if (hot) {
      if (cold.length) {
        const gap = cold.at(-1)!.endS - cold[0]!.startS;
        if (cur.length && gap <= MAX_COLD_GAP_S) cur.push(...cold);
        else {
          flush();
          flushCold();
        }
        cold = [];
      }
      cur.push(sh);
    } else {
      cold.push(sh);
      // frio demais para ser respiro: fecha a luta
      if (cold.at(-1)!.endS - cold[0]!.startS > MAX_COLD_GAP_S) flush();
    }
  }
  flush();
  flushCold();
  return out.sort((x, y) => x.startS - y.startS);
}
