/**
 * Arco da história para o AMV longo (música inteira).
 *
 * Não é o episódio em ordem do minuto 0 ao 25: é uma montagem com início, meio e fim, amarrada à
 * música. O gancho da intro mostra o fim (ele vencendo), corta seco de volta para o começo, a luta
 * escala nos versos/refrões, o personagem chega ao fundo do poço logo antes do drop e o drop é a
 * virada. O final fecha com a vitória, rimando com o gancho.
 *
 * Cada ato recebe um trecho próprio do episódio e anda em ordem dentro dele (o planejador continua
 * "para a frente" dentro do ato), então a mesma cena e os mesmos personagens seguem juntos.
 */
import type { SequencePlanCandidate } from './sequence-planner.js';

export interface ArcCandidate extends SequencePlanCandidate {
  shot: { intensity: number; tags: string[]; brightness: number };
}

export interface ArcSlot {
  startS: number;
  endS: number;
  isDrop: boolean;
  energy: number;
}

export type StoryActName = 'gancho' | 'historia' | 'queda' | 'explosao' | 'virada' | 'final';

export interface StoryAct<C> {
  name: StoryActName;
  label: string;
  /** Faixa de slots [from, to) da timeline. */
  from: number;
  to: number;
  /** Trechos do episódio que este ato pode usar, em ordem do episódio. */
  pool: C[];
}

export interface StoryArcPlan<C> {
  acts: StoryAct<C>[];
}

export const STORY_ACT_LABELS: Record<StoryActName, string> = {
  gancho: 'Gancho: cena do fim do episódio',
  historia: 'Volta ao começo da história',
  queda: 'Fundo do poço antes do drop',
  explosao: 'Explosão no drop: os golpes mais fortes da luta',
  virada: 'Virada: a luta segue até a vitória',
  final: 'Final: a vitória, fechando o gancho',
};

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export function planStoryArc<C extends ArcCandidate>(input: {
  slots: ArcSlot[];
  candidates: C[];
  dropS: number;
  sections: { startS: number; endS: number; label: string }[];
  durationS: number;
  /** Tipo de cena da análise visual (tension, reaction, action…), quando houver. */
  sceneTypeOf?: (candidate: C) => string | undefined;
}): StoryArcPlan<C> | null {
  const { slots, candidates, dropS, sections, durationS, sceneTypeOf } = input;
  const S = slots.length;
  const N = candidates.length;
  if (S < 24 || N < S * 1.08 || dropS < 12 || dropS > durationS - 12) return null;
  const idxAt = (t: number) => {
    const i = slots.findIndex((sl) => sl.startS >= t - 1e-6);
    return i < 0 ? S : i;
  };

  // ---------------------------------------------------------------- atos na música
  const intro = sections.find((sec) => sec.startS <= 0.5 && /intro/i.test(sec.label));
  const hookEndS = clamp(intro ? intro.endS : durationS * 0.07, durationS * 0.04, Math.min(durationS * 0.12, dropS - 8));
  const hookTo = clamp(idxAt(hookEndS), 2, Math.max(2, Math.round(S * 0.12)));
  const markedDrop = slots.findIndex((sl) => sl.isDrop);
  const dropIdx = markedDrop >= 0 ? markedDrop : idxAt(dropS);
  // o fundo do poço: os ~4 s antes do drop (onde a revisão final deixa o respiro em P&B)
  const lowFrom = Math.min(dropIdx - 1, Math.max(hookTo + 4, idxAt(dropS - 4)));
  if (dropIdx - lowFrom < 1 || lowFrom - hookTo < 4) return null;
  const outroSec = [...sections].reverse().find((sec) => /final|outro/i.test(sec.label) && sec.startS > dropS + 8 && sec.startS < durationS - 1);
  const outroStartS = outroSec
    ? Math.max(outroSec.startS, durationS - Math.max(6, durationS * 0.12))
    : durationS - Math.max(5, durationS * 0.06);
  const outroFrom = clamp(idxAt(outroStartS), dropIdx + 6, S - 2);
  if (outroFrom <= dropIdx + 4) return null;
  const counts = { hook: hookTo, story: lowFrom - hookTo, low: dropIdx - lowFrom, climax: outroFrom - dropIdx, outro: S - outroFrom };

  // ---------------------------------------------------------------- atos no episódio
  const ordered = [...candidates].sort((a, b) => a.episodeOrder - b.episodeOrder || a.sourceStartS - b.sourceStartS);
  const weight = (c: C) => c.shot.intensity
    + (c.shot.tags.includes('impacto') ? 0.15 : 0)
    + (c.shot.tags.includes('ação') ? 0.05 : 0)
    - (c.shot.tags.includes('calma') ? 0.1 : 0);
  const raw = ordered.map(weight);
  const win = Math.max(3, Math.round(N * 0.04));
  const smooth = raw.map((_, i) => {
    const part = raw.slice(Math.max(0, i - win), Math.min(N, i + win + 1));
    return part.reduce((sum, v) => sum + v, 0) / part.length;
  });

  // o fim do episódio (a vitória): material do gancho e do final
  const endSize = clamp(Math.ceil((counts.hook + counts.outro) * 1.6) + 2, 6, Math.round(N * 0.2));
  const endFrom = N - endSize;
  const lowHalf = Math.max(2, Math.ceil(counts.low * 1.5));
  const need = (k: number, f: number) => Math.ceil(k * f) + 2;
  let factor = 1.15;
  let minLow = need(counts.story, factor) + lowHalf;
  let maxLow = endFrom - need(counts.climax, factor) - lowHalf;
  if (minLow > maxLow) {
    factor = 1.02;
    minLow = need(counts.story, factor) + lowHalf;
    maxLow = endFrom - need(counts.climax, factor) - lowHalf;
    if (minLow > maxLow) return null;
  }
  // o fundo do poço do episódio: o trecho mais "baixo" antes do pico da luta, dentro do que o
  // material permite (história e virada precisam de cenas suficientes para os seus cortes)
  let peak = Math.round(N * 0.45);
  for (let i = peak; i < endFrom; i++) if (smooth[i]! > smooth[peak]!) peak = i;
  const lowTo = Math.min(maxLow, peak - 2);
  let low = clamp(Math.round((counts.story / Math.max(1, counts.story + counts.climax)) * endFrom), minLow, maxLow);
  if (lowTo >= minLow) {
    // "o personagem fudido no chão": a queda logo depois de ação forte, com close de reação/tensão.
    // Pontua a diferença entre a intensidade do trecho anterior e a deste ponto, mais a presença de
    // planos de reação/tensão em volta.
    const downType = (c: C) => {
      const type = sceneTypeOf?.(c);
      return type === 'tension' || type === 'reaction' ? 1 : type === 'contemplation' ? 0.5 : 0;
    };
    const lowScore = (i: number) => {
      const before = smooth.slice(Math.max(0, i - win * 3), Math.max(1, i - win));
      const beforeMean = before.length ? before.reduce((sum, v) => sum + v, 0) / before.length : smooth[i]!;
      const around = ordered.slice(Math.max(0, i - win), Math.min(N, i + win + 1));
      const down = around.reduce((sum, c) => sum + downType(c), 0) / Math.max(1, around.length);
      return (beforeMean - smooth[i]!) + (0.4 - smooth[i]!) * 0.5 + down * 0.15;
    };
    low = minLow;
    for (let i = minLow; i <= lowTo; i++) if (lowScore(i) > lowScore(low)) low = i;
  }

  const endPool = ordered.slice(endFrom);
  // A virada começa onde a ação começa: logo depois do fundo do poço o episódio costuma ter
  // conversa/preparação, e o drop abria com gente conversando. Pula a calmaria (sem roubar
  // as cenas que a virada precisa para os seus cortes).
  const climaxFromMin = low + lowHalf;
  const climaxFromMax = Math.max(climaxFromMin, endFrom - need(counts.climax, 1.02));
  const tail = smooth.slice(climaxFromMin, endFrom).sort((a, b) => a - b);
  const actionLevel = tail.length ? Math.max(0.45, tail[Math.floor(tail.length * 0.5)]!) : 0.45;
  let climaxFrom = climaxFromMin;
  while (climaxFrom < climaxFromMax && smooth[climaxFrom]! < actionLevel) climaxFrom++;
  const climaxPool = ordered.slice(climaxFrom, endFrom);
  // Explosão: os ~2 compassos do drop pegam os golpes mais fortes da luta (de qualquer ponto
  // dela) — o "BUM" depois do personagem no chão; depois a virada segue a luta em ordem.
  const explodeTo = clamp(idxAt(dropS + 4), dropIdx + 2, dropIdx + Math.max(2, Math.floor(counts.climax / 4)));
  const explodeCount = explodeTo - dropIdx;
  const explodePool = [...climaxPool]
    .sort((a, b) => weight(b) - weight(a))
    .slice(0, explodeCount * 2 + 2)
    .sort((a, b) => a.episodeOrder - b.episodeOrder || a.sourceStartS - b.sourceStartS);
  const acts: StoryAct<C>[] = [
    { name: 'gancho', label: STORY_ACT_LABELS.gancho, from: 0, to: hookTo, pool: endPool },
    { name: 'historia', label: STORY_ACT_LABELS.historia, from: hookTo, to: lowFrom, pool: ordered.slice(0, low - lowHalf) },
    { name: 'queda', label: STORY_ACT_LABELS.queda, from: lowFrom, to: dropIdx, pool: ordered.slice(low - lowHalf, low + lowHalf) },
    ...(explodeCount >= 2 && explodePool.length >= explodeCount
      ? [{ name: 'explosao' as const, label: STORY_ACT_LABELS.explosao, from: dropIdx, to: explodeTo, pool: explodePool }]
      : []),
    { name: 'virada', label: STORY_ACT_LABELS.virada, from: explodeCount >= 2 && explodePool.length >= explodeCount ? explodeTo : dropIdx, to: outroFrom, pool: climaxPool },
    { name: 'final', label: STORY_ACT_LABELS.final, from: outroFrom, to: S, pool: endPool },
  ];
  return { acts };
}
