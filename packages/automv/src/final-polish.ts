/**
 * Revisão final do diretor — a última camada antes de entregar o AMV.
 *
 * Roda sobre a montagem pronta (os mesmos comandos que vão para a timeline) e corrige o que
 * um editor experiente corrigiria olhando o resultado inteiro, não plano a plano:
 *
 * 1. Cor: o AMV nunca fica preto e branco do começo ao fim. P&B vira acento (respiro antes do
 *    drop, lembrança) com orçamento de tempo; cenas "lavadas" ganham vida (vibrance) sem estourar.
 * 2. Legenda gravada na imagem (hardsub): nos cortes da música, o quadro sobe/aproxima só o
 *    suficiente para a frase do episódio sair da tela; nas falas ela continua (é a legenda certa).
 * 3. Legendas: fala embaixo e letra no meio nunca se atropelam; fala fica tempo suficiente para
 *    ler; legenda duplicada (nossa + gravada) sai.
 * 4. Conferência objetiva: buracos pretos, cortes fora da batida, repetição de cena.
 *
 * Tudo vira dado comum do projeto (efeitos e transformações editáveis) e cada ajuste entra no
 * relatório com o motivo.
 */
import { hasBurnedSubtitleAt, shotKey, type MusicAnalysis, type Shot } from '@amv/analysis';
import { newId, type Clip, type Command, type EffectInstance, type Keyframe, type Project } from '@amv/project';
import { COLOR_POP_REASON, type EpisodeInput, type GenerateOptions } from './generate.js';

const S = 1_000_000;

export type FinalCheckStatus = 'ok' | 'fixed' | 'warn';

export interface FinalReviewCheck {
  id: 'color' | 'bw-accent' | 'hardsub' | 'captions' | 'reading' | 'coverage' | 'dark' | 'beat' | 'repetition';
  label: string;
  status: FinalCheckStatus;
  detail: string;
  /** Contagem medida pelo item (ex.: trechos repetidos), quando houver. */
  count?: number;
}

export interface FinalReviewReport {
  checks: FinalReviewCheck[];
  /** 0..100: quanto da lista passou sem ressalva. */
  score: number;
  /** Quantos ajustes a revisão aplicou. */
  fixes: number;
}

interface PolishInput {
  project: Project;
  commands: Command[];
  music: MusicAnalysis;
  episodes: EpisodeInput[];
  opts: GenerateOptions;
  musicRange: [number, number];
  /** Drop no tempo do vídeo (s) ou null. */
  dropS: number | null;
}

type ClipAdd = Extract<Command, { type: 'clip.add' }>;

const LOOK_PREFIX = 'look-';
const HARDSUB_NOTE = ' · enquadrado mais alto para esconder a legenda gravada do episódio';

function lookFx(kind: string, effect: string, params: Record<string, number>): EffectInstance {
  return { id: `${LOOK_PREFIX}${kind}-${newId('fx')}`, effect, enabled: true, params };
}

function clipEnd(clip: Clip): number {
  return clip.timelineStartUs + clip.durationUs;
}

function saturationProduct(clip: Clip): number {
  let product = 1;
  for (const effect of clip.effects) {
    if (!effect.enabled || effect.effect !== 'color') continue;
    const value = effect.params.saturation;
    product *= typeof value === 'number' && Number.isFinite(value) ? value : 1.2;
  }
  return product;
}

function energyAt(m: MusicAnalysis, t: number): number {
  const index = Math.max(0, Math.min(m.energy.length - 1, Math.floor(t / m.energyStepS)));
  return m.energy[index] ?? 0.5;
}

function meanEnergy(m: MusicAnalysis, a: number, b: number): number {
  const values: number[] = [];
  for (let t = a; t < b; t += m.energyStepS) values.push(energyAt(m, t));
  return values.length ? values.reduce((sum, v) => sum + v, 0) / values.length : energyAt(m, a);
}

function shotFor(ep: EpisodeInput | undefined, clip: Clip): Shot | undefined {
  if (!ep) return undefined;
  const mid = (clip.sourceInUs + Math.max(clip.sourceInUs, clip.sourceOutUs)) / 2 / S;
  return ep.analysis.shots.find((shot) => mid >= shot.startS && mid < shot.endS)
    ?? ep.analysis.shots.find((shot) => mid >= shot.startS - 0.05 && mid <= shot.endS + 0.05);
}

function shotSaturation(ep: EpisodeInput | undefined, shot: Shot | undefined): number | null {
  if (!ep || !shot) return null;
  if (typeof shot.saturation === 'number' && Number.isFinite(shot.saturation)) return shot.saturation;
  const local = ep.vision?.shots[shotKey(shot.startS)]?.local;
  // a análise local mede saturação 0..1 por pixel (HSV); converte para a escala do signalstats
  if (local && Number.isFinite(local.saturation) && (local.samples ?? 0) >= 1) return local.saturation * 0.45;
  return null;
}

/** Matiz (graus) da cor mais viva da cena, para a tinta de uma cor combinar com o que está na tela. */
function sceneHue(ep: EpisodeInput | undefined, shot: Shot | undefined): number | null {
  if (!ep || !shot) return null;
  let best: { hue: number; score: number } | null = null;
  for (const hex of ep.vision?.shots[shotKey(shot.startS)]?.local?.dominantColors ?? []) {
    const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
    if (!m) continue;
    const n = Number.parseInt(m[1]!, 16);
    const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => v / 255) as [number, number, number];
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const sat = max === 0 ? 0 : (max - min) / max;
    if (sat < 0.3 || max < 0.2) continue;
    const d = max - min;
    const hue = (max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60;
    const score = sat * max;
    if (!best || score > best.score) best = { hue: Math.round((hue + 360) % 360), score };
  }
  return best?.hue ?? null;
}

function isDialogueText(clip: Clip): boolean {
  return /^Legenda da fala/.test(clip.reason ?? '');
}

function isLyricText(clip: Clip): boolean {
  return /letra da música|palavra da letra/i.test(clip.reason ?? '');
}

function isSpeechScene(clip: Clip): boolean {
  return /^Fala/.test(clip.reason ?? '');
}

function overlapUs(a: { start: number; end: number }, b: { start: number; end: number }): number {
  return Math.max(0, Math.min(a.end, b.end) - Math.max(a.start, b.start));
}

function scaleKeyframes(frames: Keyframe[] | undefined, factor: number): Keyframe[] | undefined {
  return frames?.map((frame) => ({ ...frame, value: frame.value * factor }));
}

/**
 * Enquadramento que tira a legenda gravada da tela: aproxima o mínimo necessário e sobe a
 * imagem para que a linha `bandTop` do episódio caia exatamente na base do quadro.
 */
export function hardsubSafeFraming(bandTop: number, height: number, currentScale: number): { factor: number; offsetY: number } {
  const cut = Math.max(0.7, Math.min(0.96, bandTop - 0.012));
  const factor = 1 / cut;
  const imageH = height * currentScale * factor;
  // linha `cut` da fonte na base da tela: H/2 + y + (cut - 0,5)·imageH = H
  const offsetY = height / 2 - (cut - 0.5) * imageH;
  // nunca abre faixa preta em cima
  const maxOffset = imageH / 2 - height / 2;
  return { factor, offsetY: Math.round(Math.min(offsetY, maxOffset)) };
}

export function polishGeneratedAssembly(input: PolishInput): { commands: Command[]; report: FinalReviewReport } {
  const { project, commands, music, episodes, opts, musicRange, dropS } = input;
  const H = project.settings.height;
  const D = musicRange[1] - musicRange[0];
  const videoTracks = project.tracks.filter((t) => t.kind === 'video');
  const v1Id = videoTracks.at(-1)?.id;
  const v2Id = videoTracks.length >= 2 && videoTracks[0]?.id !== v1Id ? videoTracks[0]?.id : undefined;
  const textId = project.tracks.find((t) => t.kind === 'text')?.id;
  const voiceId = (project.tracks.find((t) => t.kind === 'audio' && t.role === 'voice') ?? project.tracks.filter((t) => t.kind === 'audio')[1])?.id;
  const epById = new Map(episodes.map((ep) => [ep.assetId, ep]));
  const adds = commands.filter((c): c is ClipAdd => c.type === 'clip.add');
  const v1 = adds.filter((c) => c.clip.trackId === v1Id && c.clip.assetId && epById.has(c.clip.assetId)).map((c) => c.clip)
    .sort((a, b) => a.timelineStartUs - b.timelineStartUs);
  const v2 = adds.filter((c) => c.clip.trackId === v2Id && c.clip.assetId).map((c) => c.clip);
  const texts = adds.filter((c) => c.clip.trackId === textId && c.clip.text).map((c) => c.clip);
  const voices = adds.filter((c) => c.clip.trackId === voiceId && c.clip.assetId).map((c) => c.clip);
  const checks: FinalReviewCheck[] = [];
  let fixes = 0;
  const removeIds = new Set<string>();

  // ------------------------------------------------------------ 0. quadros pretos do episódio
  // Piscadas e fades para preto do anime viram "tela preta" no meio do AMV. Desloca a janela do
  // plano dentro da mesma cena para fugir deles (o golpe pode sair 1–2 quadros do lugar; preto não).
  let darkFixed = 0;
  let darkLeft = 0;
  const frameS = project.settings.fps.den / project.settings.fps.num;
  for (const clip of v1) {
    const ep = epById.get(clip.assetId!)!;
    const dark = ep.analysis.darkSpans ?? [];
    if (!dark.length || clip.speed !== 1 || clip.keyframes.speed?.length || clip.reverse) continue;
    const a = clip.sourceInUs / S;
    const len = (clip.sourceOutUs - clip.sourceInUs) / S;
    const darkIn = (s0: number) => dark.reduce((sum, span) => sum + Math.max(0, Math.min(span.endS, s0 + len) - Math.max(span.startS, s0)), 0);
    if (darkIn(a) < frameS * 1.5) continue;
    const shot = shotFor(ep, clip);
    const lo = shot ? shot.startS : a - 1;
    const hi = shot ? shot.endS - len : a + 1;
    let best: number | null = null;
    for (let step = 1; step <= 48; step++) {
      for (const dir of [-1, 1]) {
        const candidate = a + dir * step * frameS;
        if (candidate < Math.max(0, lo) || candidate > hi) continue;
        if (darkIn(candidate) < frameS * 0.5) { best = candidate; break; }
      }
      if (best !== null) break;
    }
    if (best === null) { darkLeft++; continue; }
    const deltaUs = Math.round((best - a) * S);
    const shift = (target: Clip) => {
      target.sourceInUs += deltaUs;
      target.sourceOutUs += deltaUs;
    };
    for (const layer of v2) {
      if (layer.assetId === clip.assetId && Math.abs(layer.timelineStartUs - clip.timelineStartUs) < 2_000 && Math.abs(layer.sourceInUs - clip.sourceInUs) < 2_000) shift(layer);
    }
    shift(clip);
    darkFixed++;
  }
  if (darkFixed || darkLeft) {
    checks.push({
      id: 'dark',
      label: 'Quadros pretos do episódio',
      status: darkLeft ? 'warn' : 'fixed',
      detail: [
        darkFixed ? `${darkFixed} corte(s) desviaram de piscadas/fades para preto do episódio` : null,
        darkLeft ? `${darkLeft} plano(s) ainda têm um instante escuro (a cena é curta demais para desviar)` : null,
      ].filter(Boolean).join('; ') + '.',
    });
    fixes += darkFixed;
  }

  // ------------------------------------------------------------ 2. legenda gravada na imagem
  let framed = 0;
  let keptForSpeech = 0;
  const hardsubShownUnder: { start: number; end: number }[] = [];
  const hasHardsubs = v1.some((clip) => epById.get(clip.assetId!)?.analysis.burnedSubtitles);
  for (const clip of v1) {
    const ep = epById.get(clip.assetId!)!;
    const burned = ep.analysis.burnedSubtitles;
    if (!burned) continue;
    const srcA = clip.sourceInUs / S;
    const srcB = Math.max(srcA + 0.04, clip.sourceOutUs / S);
    if (!hasBurnedSubtitleAt(burned, srcA, srcB)) continue;
    const speechHere = isSpeechScene(clip) && voices.some((voice) =>
      voice.assetId === clip.assetId
      && overlapUs({ start: voice.timelineStartUs, end: clipEnd(voice) }, { start: clip.timelineStartUs, end: clipEnd(clip) }) > 0.25 * S);
    // com a fala de impacto (a frase grande na tela) a legenda gravada embaixo seria a mesma frase duas vezes
    const impactOver = texts.some((text) => (text.reason ?? '').startsWith('Fala de impacto')
      && overlapUs({ start: text.timelineStartUs, end: clipEnd(text) }, { start: clip.timelineStartUs, end: clipEnd(clip) }) > 0.2 * S);
    if (speechHere && !impactOver) {
      // a fala aparece com a voz original: a legenda gravada é a tradução certa, fica
      keptForSpeech++;
      hardsubShownUnder.push({ start: clip.timelineStartUs, end: clipEnd(clip) });
      continue;
    }
    if ((clip.reason ?? '').includes(HARDSUB_NOTE)) continue;
    const { factor, offsetY } = hardsubSafeFraming(burned.bandTop, H, clip.transform.scale);
    const apply = (target: Clip) => {
      target.transform = { ...target.transform, scale: target.transform.scale * factor, y: target.transform.y + offsetY };
      if (target.keyframes['transform.scale']?.length) target.keyframes['transform.scale'] = scaleKeyframes(target.keyframes['transform.scale'], factor)!;
      if (target.keyframes['transform.y']?.length) {
        target.keyframes['transform.y'] = target.keyframes['transform.y'].map((frame) => ({ ...frame, value: frame.value + offsetY }));
      }
      // anotado no motivo do clipe: o usuário entende o zoom e a revisão não reenquadra duas vezes
      target.reason = `${target.reason ?? ''}${HARDSUB_NOTE}`;
    };
    apply(clip);
    // o destaque em V2 copia o enquadramento do V1: precisa continuar alinhado
    for (const layer of v2) {
      if (layer.assetId === clip.assetId && Math.abs(layer.timelineStartUs - clip.timelineStartUs) < 2_000 && Math.abs(layer.sourceInUs - clip.sourceInUs) < 2_000) apply(layer);
    }
    framed++;
  }
  if (hasHardsubs) {
    checks.push({
      id: 'hardsub',
      label: 'Legenda gravada no episódio',
      status: framed ? 'fixed' : 'ok',
      detail: framed
        ? `Escondida em ${framed} corte(s) da música (enquadramento um pouco mais alto)${keptForSpeech ? `; mantida em ${keptForSpeech} fala(s), onde ela é a tradução` : ''}.`
        : `Só aparece nas falas (${keptForSpeech}), onde é a tradução.`,
    });
    fixes += framed;
  }

  // ------------------------------------------------------------ 1. cor: vida e P&B com orçamento
  let lifted = 0;
  for (const clip of v1) {
    if (!opts.useEffects) break;
    const ep = epById.get(clip.assetId!);
    const shot = shotFor(ep, clip);
    const sat = shotSaturation(ep, shot);
    if (sat === null || !shot) continue;
    if (shot.brightness < 0.06 || shot.brightness > 0.9) continue;
    if (clip.effects.some((effect) => effect.id.startsWith(`${LOOK_PREFIX}vibrance`) || effect.id.startsWith(`${LOOK_PREFIX}bw`))) continue;
    // cena "lavada" (cinza/azulada): devolve cor sem estourar pele e brilho
    const target = 0.14;
    if (sat >= target * 0.8) continue;
    const current = saturationProduct(clip);
    const wanted = Math.min(1.35, Math.max(1, (target / Math.max(0.025, sat)) ** 0.5));
    const factor = Math.min(wanted, 1.6 / Math.max(0.6, current));
    if (factor <= 1.04) continue;
    clip.effects = [...clip.effects, lookFx('vibrance', 'color', { brightness: 0, contrast: 1.03, saturation: Math.round(factor * 100) / 100 })];
    lifted++;
  }

  // P&B como acento: respiro antes do drop e (em estilos emotivos) lembranças em trecho calmo
  const bwBudgetUs = Math.round(Math.max(1.2, Math.min(4.5, D * 0.12)) * S);
  let bwUsedUs = 0;
  const bwClips: Clip[] = [];
  const canBw = opts.useEffects && v1.length >= 6;
  if (canBw && dropS !== null && dropS > 3) {
    const dropUs = Math.round(dropS * S);
    // o respiro: o(s) plano(s) que terminam no drop — inclusive a frase marcante antes dele
    const before = v1.filter((clip) => clipEnd(clip) <= dropUs + 40_000 && clipEnd(clip) >= dropUs - 1_600_000)
      .sort((a, b) => clipEnd(b) - clipEnd(a))
      .slice(0, 2);
    const buildEnergy = meanEnergy(music, musicRange[0] + Math.max(0, dropS - 2), musicRange[0] + dropS);
    const dropEnergy = meanEnergy(music, musicRange[0] + dropS, musicRange[0] + Math.min(D, dropS + 2));
    if (before.length && dropEnergy - buildEnergy >= 0.08) {
      for (const clip of before) {
        if (bwUsedUs + clip.durationUs > bwBudgetUs) break;
        bwClips.push(clip);
        bwUsedUs += clip.durationUs;
      }
    }
  }
  if (canBw && ['emocional', 'discurso', 'superacao'].includes(opts.style)) {
    const memories = v1.filter((clip) => {
      if (bwClips.includes(clip) || isSpeechScene(clip)) return false;
      const t = clip.timelineStartUs / S;
      if (dropS !== null && t >= dropS - 0.5 && t <= dropS + 6) return false;
      const ep = epById.get(clip.assetId!);
      const shot = shotFor(ep, clip);
      const emotion = shot ? ep?.vision?.shots[shotKey(shot.startS)]?.emotion : undefined;
      const quiet = meanEnergy(music, musicRange[0] + t, musicRange[0] + clipEnd(clip) / S) <= 0.32;
      const reflective = emotion === 'tristeza' || emotion === 'calma' || shot?.tags.includes('calma');
      return quiet && reflective;
    }).slice(0, 2);
    for (const clip of memories) {
      if (bwUsedUs + clip.durationUs > bwBudgetUs) break;
      bwClips.push(clip);
      bwUsedUs += clip.durationUs;
    }
  }
  for (const clip of bwClips) {
    if (clip.effects.some((effect) => effect.id.startsWith(`${LOOK_PREFIX}bw`))) continue;
    clip.effects = [
      ...clip.effects.filter((effect) => !effect.id.startsWith(`${LOOK_PREFIX}vibrance`)),
      lookFx('bw', 'color', { brightness: -0.01, contrast: 1.14, saturation: 0, highlights: 0.03, shadows: -0.03 }),
      lookFx('bw', 'vignette', { strength: 0.28 }),
    ];
  }

  // trava de segurança: P&B nunca passa de ~15% do vídeo (vale para qualquer caminho que gere cor)
  const totalUs = v1.reduce((sum, clip) => sum + clip.durationUs, 0) || 1;
  const grayClips = v1.filter((clip) => saturationProduct(clip) < 0.3);
  let grayUs = grayClips.reduce((sum, clip) => sum + clip.durationUs, 0);
  let restored = 0;
  if (grayUs / totalUs > 0.15) {
    const allowed = new Set(bwClips.map((clip) => clip.id));
    for (const clip of grayClips) {
      if (grayUs / totalUs <= 0.12) break;
      if (allowed.has(clip.id)) continue;
      clip.effects = clip.effects.map((effect) => {
        if (effect.effect !== 'color' || !effect.enabled) return effect;
        const value = effect.params.saturation;
        return typeof value === 'number' && value < 0.6 ? { ...effect, params: { ...effect.params, saturation: 1.05 } } : effect;
      });
      grayUs -= clip.durationUs;
      restored++;
    }
  }
  const grayShare = Math.round((v1.filter((clip) => saturationProduct(clip) < 0.3).reduce((sum, clip) => sum + clip.durationUs, 0) / totalUs) * 100);

  // Tinta de uma cor (como nas edições de referência): uma rajada de 2–3 cortes curtos no
  // refrão/drop pintados numa cor só, tirada da própria cena (fogo → vermelho, magia → azul/verde).
  // Só em estilos de energia, longe do drop (que já tem clarão e o respiro em P&B) e com orçamento.
  const monoBursts: Clip[][] = [];
  const alreadyMono = v1.filter((clip) => clip.effects.some((effect) => effect.id.startsWith(`${LOOK_PREFIX}mono`)));
  if (alreadyMono.length) {
    // revisão repetida (torneio): mantém as rajadas que já existem, agrupando cortes vizinhos
    for (const clip of alreadyMono) {
      const last = monoBursts.at(-1);
      if (last && v1.indexOf(clip) === v1.indexOf(last.at(-1)!) + 1) last.push(clip);
      else monoBursts.push([clip]);
    }
  }
  else if (opts.useEffects && ['hype', 'rapido', 'superacao'].includes(opts.style) && v1.length >= 12) {
    const maxBursts = Math.max(1, Math.floor(D / 45));
    const budgetUs = D * 0.05 * S;
    let usedUs = 0;
    let lastEndS = Number.NEGATIVE_INFINITY;
    const popStarts = v2.filter((layer) => layer.reason === COLOR_POP_REASON).map((layer) => layer.timelineStartUs);
    const strong = (clip: Clip | undefined): clip is Clip => {
      if (!clip || clip.durationUs > 900_000 || isSpeechScene(clip) || bwClips.includes(clip) || saturationProduct(clip) < 0.5) return false;
      // só em plano de ação com luz média: em cena escura vira tela azul/preta, em clarão vira um
      // quadro chapado de uma cor, e em conversa parece filtro sépia em vez de impacto
      const shot = shotFor(epById.get(clip.assetId!), clip);
      if (!shot || shot.brightness < 0.25 || shot.brightness > 0.72 || shot.tags.includes('clarão') || shot.tags.includes('escura')) return false;
      if (shot.tags.includes('calma') || shot.tags.includes('fala')) return false;
      if (!(shot.tags.includes('ação') || shot.tags.includes('impacto') || shot.intensity >= 0.55)) return false;
      if (popStarts.some((start) => Math.abs(start - clip.timelineStartUs) < 50_000)) return false;
      const t0 = clip.timelineStartUs / S;
      const t1 = clipEnd(clip) / S;
      if (dropS !== null && t1 > dropS - 2 && t0 < dropS + 2.5) return false;
      const section = music.sections.find((sec) => musicRange[0] + t0 >= sec.startS && musicRange[0] + t0 < sec.endS)?.label ?? '';
      return /refr|drop/i.test(section) && meanEnergy(music, musicRange[0] + t0, musicRange[0] + t1) >= 0.72;
    };
    for (let i = 0; i < v1.length && monoBursts.length < maxBursts; i++) {
      const first = v1[i];
      if (!strong(first) || first.timelineStartUs / S - lastEndS < 20) continue;
      const burst: Clip[] = [first];
      while (burst.length < 3 && strong(v1[i + burst.length])) burst.push(v1[i + burst.length]!);
      const burstUs = burst.reduce((sum, clip) => sum + clip.durationUs, 0);
      if (burst.length < 2 || usedUs + burstUs > budgetUs) continue;
      burst.forEach((clip, k) => {
        const hue = sceneHue(epById.get(clip.assetId!), shotFor(epById.get(clip.assetId!), clip)) ?? [0, 210, 130][(monoBursts.length + k) % 3]!;
        clip.effects = [...clip.effects, lookFx('mono', 'color', { brightness: 0, contrast: 1.1, saturation: 1, mono: 0.88, monoHue: hue })];
      });
      monoBursts.push(burst);
      usedUs += burstUs;
      lastEndS = clipEnd(burst.at(-1)!) / S;
      i += burst.length - 1;
    }
  }
  const monoCount = monoBursts.reduce((sum, burst) => sum + burst.length, 0);
  checks.push({
    id: 'color',
    label: 'Cor do AMV',
    status: lifted || restored ? 'fixed' : 'ok',
    detail: [
      lifted ? `${lifted} cena(s) apagadas ganharam cor` : 'Cores das cenas equilibradas',
      restored ? `${restored} trecho(s) em preto e branco voltaram a ter cor` : null,
      `preto e branco em ${grayShare}% do vídeo`,
      monoCount ? `${monoBursts.length} rajada(s) de tinta de uma cor no refrão (${monoCount} cortes)` : null,
    ].filter(Boolean).join('; ') + '.',
  });
  if (bwClips.length) {
    checks.push({
      id: 'bw-accent',
      label: 'Preto e branco como destaque',
      status: 'ok',
      detail: `${bwClips.length} plano(s) em ${(bwUsedUs / S).toFixed(1)} s: ${dropS !== null && bwClips.some((clip) => Math.abs(clipEnd(clip) / S - dropS) < 1.7) ? 'o respiro antes do drop fica cinza e a cor explode na batida' : 'momentos de lembrança em trecho calmo'}.`,
    });
  }
  fixes += lifted + restored + bwClips.length;

  // ------------------------------------------------------------ 2b. texto que pisca rápido demais para ler
  // um pedaço de verso cortado pela fala (0,08 s) é só um clarão de letras na tela: sai
  let slivers = 0;
  for (const clip of texts) {
    if (removeIds.has(clip.id) || clip.durationUs >= 280_000) continue;
    if (!isLyricText(clip) && !(clip.reason ?? '').startsWith('Fala de impacto')) continue;
    // palavra cantada curta ("curta" em 0,2 s) fica; frase inteira em 0,08 s não dá para ler
    const charsPerS = Array.from(clip.text?.text ?? '').length / Math.max(0.01, clip.durationUs / S);
    if (clip.durationUs >= 120_000 && charsPerS <= 40) continue;
    removeIds.add(clip.id);
    slivers++;
  }
  fixes += slivers;

  // ------------------------------------------------------------ 3. legendas: lugar, leitura, duplicadas
  const dialogue = texts.filter(isDialogueText).sort((a, b) => a.timelineStartUs - b.timelineStartUs);
  const lyrics = texts.filter(isLyricText);
  let duplicates = 0;
  const coverageRatio = (asset: string | null) => epById.get(asset ?? '')?.analysis.burnedSubtitles?.coverage ?? 0;
  for (const caption of dialogue) {
    const span = { start: caption.timelineStartUs, end: clipEnd(caption) };
    const under = hardsubShownUnder.filter((range) => overlapUs(range, span) >= 0.6 * caption.durationUs);
    if (!under.length) continue;
    const scene = v1.find((clip) => overlapUs({ start: clip.timelineStartUs, end: clipEnd(clip) }, span) > 0);
    if (scene && coverageRatio(scene.assetId) >= 0.5) {
      removeIds.add(caption.id);
      duplicates++;
    }
  }
  let readable = 0;
  const keptDialogue = dialogue.filter((caption) => !removeIds.has(caption.id));
  for (const [index, caption] of keptDialogue.entries()) {
    const chars = Array.from((caption.text?.text ?? '').replace(/\s+/g, ' ').trim()).length;
    const neededUs = Math.round(Math.min(5.5, Math.max(1.1, 0.5 + chars / 16)) * S);
    if (caption.durationUs >= neededUs) continue;
    const next = keptDialogue[index + 1];
    const limit = Math.min(next ? next.timelineStartUs - 80_000 : Infinity, Math.round(D * S));
    const end = Math.min(caption.timelineStartUs + neededUs, limit);
    if (end > clipEnd(caption) + 40_000) {
      caption.durationUs = end - caption.timelineStartUs;
      caption.sourceOutUs = caption.sourceInUs + caption.durationUs;
      readable++;
    }
  }
  let moved = 0;
  for (const lyric of lyrics) {
    const span = { start: lyric.timelineStartUs, end: clipEnd(lyric) };
    const clash = keptDialogue.some((caption) => overlapUs(span, { start: caption.timelineStartUs, end: clipEnd(caption) }) > 0);
    // letra no terço inferior + fala embaixo = atropelo: a letra sobe para o terço superior
    if (clash && lyric.transform.y > -0.2 * H) {
      lyric.transform = { ...lyric.transform, y: Math.round(-0.3 * H) };
      moved++;
    }
  }
  if (dialogue.length || lyrics.length) {
    checks.push({
      id: 'captions',
      label: 'Legendas de fala e letra',
      status: duplicates || moved ? 'fixed' : 'ok',
      detail: [
        `${keptDialogue.length} legenda(s) de fala no rodapé`,
        lyrics.length ? `${lyrics.length} trecho(s) de letra` : 'sem letra com tempo nesta música',
        moved ? `${moved} letra(s) subiram para não cobrir a fala` : null,
        duplicates ? `${duplicates} legenda(s) duplicada(s) removida(s) (o episódio já mostra a frase)` : null,
      ].filter(Boolean).join('; ') + '.',
    });
    checks.push({
      id: 'reading',
      label: 'Tempo de leitura',
      status: readable || slivers ? 'fixed' : 'ok',
      detail: [
        readable ? `${readable} fala(s) ficaram mais tempo na tela para dar tempo de ler` : 'Todas as falas ficam tempo suficiente para ler',
        slivers ? `${slivers} pedaço(s) de texto que piscariam rápido demais para ler foram tirados` : null,
      ].filter(Boolean).join('; ') + '.',
    });
    fixes += duplicates + moved + readable;
  }

  // ------------------------------------------------------------ 4. conferência objetiva
  let gapUs = 0;
  let cursor = 0;
  for (const clip of v1) {
    if (clip.timelineStartUs > cursor + 45_000) gapUs += clip.timelineStartUs - cursor;
    cursor = Math.max(cursor, clipEnd(clip));
  }
  if (Math.round(D * S) > cursor + 45_000) gapUs += Math.round(D * S) - cursor;
  checks.push({
    id: 'coverage',
    label: 'Sem tela preta',
    status: gapUs > 100_000 ? 'warn' : 'ok',
    detail: gapUs > 100_000 ? `${(gapUs / S).toFixed(1)} s sem imagem no vídeo principal.` : 'Imagem do primeiro ao último quadro.',
  });

  const frameUs = (project.settings.fps.den / project.settings.fps.num) * S;
  const beats = music.beats.map((b) => b - musicRange[0]).filter((b) => b > 0.05 && b < D - 0.05);
  const cutPoints = v1.slice(1).map((clip) => clip.timelineStartUs / S);
  if (cutPoints.length && beats.length) {
    const onBeat = cutPoints.filter((t) => beats.some((b) => Math.abs(b - t) <= (frameUs / S) * 1.6 + 0.012)).length;
    const ratio = onBeat / cutPoints.length;
    checks.push({
      id: 'beat',
      label: 'Cortes no ritmo',
      status: ratio >= 0.7 ? 'ok' : 'warn',
      detail: `${Math.round(ratio * 100)}% dos ${cutPoints.length} cortes caem na batida${ratio < 0.7 ? ' (confira o BPM/ajuste fino)' : ''}.`,
    });
  }

  let repeats = 0;
  for (let i = 0; i < v1.length; i++) {
    for (let j = i + 1; j < v1.length; j++) {
      const a = v1[i]!;
      const b = v1[j]!;
      if (a.assetId !== b.assetId) continue;
      if (overlapUs({ start: a.sourceInUs, end: a.sourceOutUs }, { start: b.sourceInUs, end: b.sourceOutUs }) > 300_000) repeats++;
    }
  }
  checks.push({
    id: 'repetition',
    label: 'Cenas repetidas',
    status: repeats > Math.max(1, v1.length * 0.04) ? 'warn' : 'ok',
    detail: repeats ? `${repeats} trecho(s) do episódio aparecem mais de uma vez.` : 'Nenhum trecho do episódio se repete.',
    count: repeats,
  });

  const passed = checks.filter((check) => check.status !== 'warn').length;
  const score = checks.length ? Math.round((passed / checks.length) * 100) : 100;
  const out = removeIds.size ? commands.filter((c) => !(c.type === 'clip.add' && removeIds.has(c.clip.id))) : commands;
  return { commands: out, report: { checks, score, fixes } };
}
