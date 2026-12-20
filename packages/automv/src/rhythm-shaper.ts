import type { StyleId } from './styles.js';

/**
 * Modelador de ritmo por frase musical.
 *
 * Problema que resolve: a grade "N batidas por corte" + o filtro anti-cintilação produzia
 * cortes todos iguais (ex.: 2 batidas, 2 batidas, 2 batidas… no drop inteiro). Editor de AMV
 * não corta assim: ele pensa em frases de 4 compassos — abre a frase com um plano forte,
 * varia a métrica dentro do compasso e acelera no último compasso da frase (o "fill"),
 * como a bateria faz. Antes do drop, acelera; no drop, segura o impacto; no fim, respira.
 *
 * Tudo aqui é determinístico (semente) e só usa batidas reais da análise: nenhum corte
 * sai da grade musical. Meias batidas só existem quando a batida é longa o bastante para
 * o plano ainda ser legível.
 */

export interface RhythmSlot {
  startS: number;
  endS: number;
  energy: number;
  section: string;
  isDrop: boolean;
  word?: string;
  musicCue?: string;
  lyricCueKey?: string;
}

export interface RhythmContext {
  style: StyleId;
  /** Batidas na timeline (s), já com ajuste fino aplicado. */
  beats: number[];
  /** Tempos fortes na timeline (s). */
  downbeats: number[];
  /** Drop na timeline (s) ou null. */
  dropS: number | null;
  durationS: number;
  /** Energia da música (0..1) no instante da timeline. */
  energyAt: (timelineS: number) => number;
  seed: number;
  /** Menor plano permitido (s). */
  minCutS?: number;
  /**
   * Ataques reais da música (s, timeline). Meias batidas só são usadas quando o
   * contratempo soa de verdade (chimbal/caixa em colcheias); sem isso, corte em meia
   * batida não "cai" em nada audível.
   */
  onsets?: number[];
}

type Tier = 'low' | 'mid' | 'high';
type BarPattern = number[]; // em batidas, soma = 4

// Bibliotecas de compasso por estilo e densidade. Índice 3 de cada frase é o "fill".
// Edições de referência (TikTok/AMV de luta) alternam RAJADAS de cortes de 1 batida (às vezes
// meia) com um plano segurado de 2 batidas, onde entra o impacto/câmera lenta. Um compasso todo
// de 2+2 no refrão parecia "vídeo de episódio"; por isso o refrão alto mistura rajada e respiro.
const PATTERNS: Partial<Record<StyleId, Record<Tier, { open: BarPattern[]; body: BarPattern[]; fill: BarPattern[] }>>> = {
  hype: {
    high: {
      open: [[1, 1, 2], [2, 1, 1]],
      body: [[1, 1, 1, 1], [1, 1, 2], [2, 1, 1], [1, 1, 1, 1], [1, 2, 1]],
      fill: [[1, 1, 0.5, 0.5, 0.5, 0.5], [0.5, 0.5, 0.5, 0.5, 1, 1], [1, 1, 1, 1]],
    },
    mid: {
      open: [[4], [2, 2]],
      body: [[2, 2], [2, 1, 1], [4]],
      fill: [[1, 1, 1, 1], [2, 1, 1]],
    },
    low: { open: [[4]], body: [[4]], fill: [[4], [2, 2]] },
  },
  rapido: {
    high: {
      open: [[1, 1, 2], [2, 1, 1]],
      body: [[1, 1, 1, 1], [1, 0.5, 0.5, 1, 1], [1, 1, 2], [0.5, 0.5, 1, 1, 1], [2, 1, 1]],
      fill: [[1, 1, 0.5, 0.5, 0.5, 0.5], [0.5, 0.5, 0.5, 0.5, 1, 1], [1, 1, 1, 1]],
    },
    mid: {
      open: [[2, 2], [4]],
      body: [[2, 1, 1], [2, 2], [1, 1, 2]],
      fill: [[1, 1, 1, 1], [2, 1, 1]],
    },
    low: { open: [[4], [2, 2]], body: [[2, 2], [4]], fill: [[2, 1, 1]] },
  },
  superacao: {
    high: {
      open: [[2, 2], [2, 1, 1]],
      body: [[2, 1, 1], [1, 1, 2], [2, 2], [1, 1, 1, 1]],
      fill: [[1, 1, 1, 1], [1, 1, 0.5, 0.5, 0.5, 0.5]],
    },
    mid: { open: [[4]], body: [[4], [2, 2]], fill: [[2, 2], [2, 1, 1]] },
    low: { open: [[4]], body: [[4]], fill: [[4]] },
  },
};

/** Compasso logo depois do drop: a rajada que "explode" (1 batida por corte, fecha segurando). */
const POST_DROP_BURST: Partial<Record<StyleId, BarPattern>> = {
  hype: [1, 1, 1, 1],
  rapido: [1, 1, 1, 1],
  superacao: [1, 1, 2],
};

function rng(seed: number) {
  let x = (seed * 2654435761) >>> 0 || 1;
  return () => {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    return ((x >>> 0) % 100000) / 100000;
  };
}

/** Estilos que recebem o modelador (os lentos/narrativos mantêm a respiração própria). */
export function shapesRhythm(style: StyleId): boolean {
  return Boolean(PATTERNS[style]);
}

function tierFor(energy: number): Tier {
  return energy >= 0.62 ? 'high' : energy >= 0.38 ? 'mid' : 'low';
}

/** Posição (s) de uma batida fracionária `idx` na grade real (interpola meias batidas). */
function beatTime(beats: number[], idx: number): number | null {
  const i = Math.floor(idx);
  const frac = idx - i;
  const a = beats[i];
  if (a === undefined) return null;
  if (frac < 1e-6) return a;
  const b = beats[i + 1];
  if (b === undefined) return null;
  return a + (b - a) * frac;
}

/**
 * Remodela os trechos contínuos (sem palavra cantada) em frases rítmicas. Fronteiras de
 * fala, palavra da letra, drop, frase musical (a cada 4 compassos) e as pontas de cada
 * trecho são preservadas. Retorna novos slots, na mesma ordem, cobrindo o mesmo tempo.
 */
export function shapeCutRhythm<T extends RhythmSlot>(slots: T[], ctx: RhythmContext): T[] {
  const lib = PATTERNS[ctx.style];
  if (!lib || ctx.beats.length < 8 || ctx.downbeats.length < 2 || slots.length === 0) return slots;
  const beats = [...ctx.beats].sort((a, b) => a - b);
  const period = (beats.at(-1)! - beats[0]!) / Math.max(1, beats.length - 1);
  const minCut = Math.max(0.2, ctx.minCutS ?? 0.24);
  // meia batida só quando o plano ainda dura ≥ ~6 quadros a 30 fps
  const offbeats = beats.slice(0, -1).map((b, i) => (b + beats[i + 1]!) / 2);
  const onsets = [...(ctx.onsets ?? [])].sort((a, b) => a - b);
  const audible = (t: number) => {
    let lo = 0;
    let hi = onsets.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (onsets[mid]! < t - 0.04) lo = mid + 1;
      else hi = mid;
    }
    return lo < onsets.length && onsets[lo]! <= t + 0.04;
  };
  const halfSupport = offbeats.length ? offbeats.filter(audible).length / offbeats.length : 0;
  const allowHalf = period / 2 >= 0.2 && halfSupport >= 0.35;
  const rand = rng(ctx.seed * 7919 + 17);
  const pick = <X>(xs: X[]) => xs[Math.floor(rand() * xs.length) % xs.length]!;

  // frases de 4 compassos alinhadas ao drop (o drop quase sempre abre frase)
  const downs = [...ctx.downbeats].sort((a, b) => a - b);
  let phase = 0;
  if (ctx.dropS !== null) {
    const k = downs.findIndex((d) => Math.abs(d - ctx.dropS!) < period * 0.3);
    if (k >= 0) phase = ((k % 4) + 4) % 4;
  }
  const barIndexInPhrase = (k: number) => (((k - phase) % 4) + 4) % 4;
  const nearestBeatIdx = (t: number) => {
    let best = 0;
    for (let i = 1; i < beats.length; i++) if (Math.abs(beats[i]! - t) < Math.abs(beats[best]! - t)) best = i;
    return best;
  };

  // cortes desejados por compasso
  const desired: number[] = [];
  const barPlan = new Map<number, string>();
  for (let k = 0; k < downs.length; k++) {
    const d = downs[k]!;
    const next = downs[k + 1] ?? d + period * 4;
    if (next <= 0 || d >= ctx.durationS) continue;
    const mid = (d + next) / 2;
    // A parte da música manda mais que o volume: música moderna é comprimida (energia alta o tempo
    // todo) e a rajada valia até no verso. Verso/pré-refrão: no máximo "médio"; intro/ponte/final
    // respiram; refrão e drop ficam com a rajada.
    const section = (slots.find((sl) => mid >= sl.startS - 1e-6 && mid < sl.endS - 1e-6) ?? slots.find((sl) => sl.startS >= mid))?.section ?? '';
    let tier = tierFor(ctx.energyAt(mid));
    if (/verso|pr[ée]-refr/i.test(section) && tier === 'high') tier = 'mid';
    if (/intro|ponte|final/i.test(section)) tier = tier === 'high' ? 'mid' : 'low';
    const inPhrase = barIndexInPhrase(k);
    const isDropBar = ctx.dropS !== null && Math.abs(d - ctx.dropS) < period * 0.3;
    const preDrop = ctx.dropS !== null && next <= ctx.dropS + period * 0.3 && ctx.dropS - next < period * 0.5;
    const ending = d >= ctx.durationS * 0.9;
    const postDrop = ctx.dropS !== null && d > ctx.dropS + period * 0.3 && d - ctx.dropS < period * 4.3 && tier !== 'low';
    const set = lib[tier];
    let pattern: BarPattern;
    if (ending) pattern = [4];
    // drop: golpe curto no tempo 1 (o impacto precisa caber no plano), depois segura
    else if (isDropBar) pattern = tier === 'low' ? [4] : [1, 1, 2];
    else if (preDrop) pattern = lib.high.fill[Math.min(1, lib.high.fill.length - 1)]!; // a subida acelera até o drop
    else if (postDrop && POST_DROP_BURST[ctx.style]) pattern = POST_DROP_BURST[ctx.style]!;
    else if (inPhrase === 0) pattern = pick(set.open);
    else if (inPhrase === 3) pattern = pick(set.fill);
    else pattern = pick(set.body);
    if (!allowHalf) pattern = pattern.reduce<number[]>((acc, v) => {
      if (v === 0.5 && acc.length && acc.at(-1) === 0.5) acc[acc.length - 1] = 1;
      else acc.push(v);
      return acc;
    }, []);
    const burst = pattern.length >= 4 && pattern.every((v) => v <= 1);
    barPlan.set(k, isDropBar ? 'drop' : preDrop ? 'aceleração para o drop' : postDrop ? 'rajada depois do drop' : burst ? 'rajada' : inPhrase === 3 ? 'virada de frase' : inPhrase === 0 ? 'abertura de frase' : 'frase');
    const b0 = nearestBeatIdx(d);
    let acc = 0;
    for (const v of pattern) {
      const t = beatTime(beats, b0 + acc);
      if (t !== null && t < next - 0.02) desired.push(t);
      acc += v;
    }
  }
  desired.sort((a, b) => a - b);

  const out: T[] = [];
  const pushSlot = (base: T, startS: number, endS: number, cue?: string) => {
    out.push({ ...base, startS, endS, isDrop: base.isDrop && Math.abs(startS - base.startS) < 1e-6, ...(cue ? { musicCue: cue } : {}) });
  };

  // percorre trechos contíguos remodeláveis
  let i = 0;
  while (i < slots.length) {
    const s = slots[i]!;
    if (s.word) {
      out.push(s);
      i++;
      continue;
    }
    let j = i;
    while (j + 1 < slots.length && !slots[j + 1]!.word && Math.abs(slots[j + 1]!.startS - slots[j]!.endS) <= 0.025) j++;
    const runStart = s.startS;
    const runEnd = slots[j]!.endS;
    const run = slots.slice(i, j + 1);
    // fronteiras que não podem mudar: pontas, drop e respiros longos já decididos
    const hard = new Set<number>([runStart, runEnd]);
    for (const r of run) {
      if (r.isDrop) hard.add(r.startS);
      if (r.musicCue === 'respiração cinematográfica sustentada') {
        hard.add(r.startS);
        hard.add(r.endS);
      }
    }
    const held = (t: number) => run.some((r) => r.musicCue === 'respiração cinematográfica sustentada' && t > r.startS + 1e-6 && t < r.endS - 1e-6);
    let cuts = [...hard, ...desired.filter((t) => t > runStart + 1e-6 && t < runEnd - 1e-6 && !held(t))].sort((a, b) => a - b);
    // remove cortes curtos demais, nunca removendo uma fronteira fixa
    const kept: number[] = [];
    for (const t of cuts) {
      const prev = kept.at(-1);
      if (prev === undefined || t - prev >= minCut - 1e-6) {
        kept.push(t);
        continue;
      }
      if (hard.has(t) && !hard.has(prev)) kept[kept.length - 1] = t;
    }
    if (kept.at(-1)! < runEnd - 1e-6) {
      if (runEnd - kept.at(-1)! < minCut && kept.length > 1 && !hard.has(kept.at(-1)!)) kept.pop();
      kept.push(runEnd);
    }
    cuts = kept;
    for (let c = 0; c + 1 < cuts.length; c++) {
      const a = cuts[c]!;
      const b = cuts[c + 1]!;
      const base = run.find((r) => a >= r.startS - 1e-6 && a < r.endS - 1e-6) ?? run[0]!;
      const k = downs.findIndex((d, idx) => a >= d - 0.02 && a < (downs[idx + 1] ?? Infinity) - 0.02);
      const plan = k >= 0 ? barPlan.get(k) : undefined;
      const cue = base.musicCue ?? (plan ? `ritmo: ${plan}` : undefined);
      pushSlot(base, a, b, cue);
    }
    i = j + 1;
  }
  return out;
}
