/**
 * Legenda gravada na imagem (hardsub).
 *
 * Episódios baixados com legenda "queimada" mostram texto na base da tela o tempo todo.
 * Num AMV isso fica amador: a frase do episódio pisca no meio dos cortes da música. Aqui
 * descobrimos ONDE e QUANDO esse texto aparece, para a montagem esconder a faixa (enquadrando
 * um pouco mais alto) nos cortes de música e manter a legenda original só nas falas.
 *
 * Detector: letra branca com contorno escuro, em linhas horizontais centralizadas na base,
 * que se repete em amostras vizinhas (legenda dura ≥ 1 s). Calibrado com episódio real:
 * 177/300 amostras positivas com hardsub contra 4/300 no mesmo episódio sem legenda.
 */
import { CancelledError, ToolError, type ProcessRunner } from '@amv/media';
import type { BurnedSubtitles, SpeechSegment } from './episode.js';

const BAND_W = 384;
const BAND_H = 81;
/** A faixa analisada: 80% centrais da largura, de 68% a 98% da altura. */
const BAND_TOP = 0.68;
const BAND_SPAN = 0.3;
const SAMPLE_FPS = 2;

export interface BandSample {
  t: number;
  text: boolean;
  /** Topo da primeira linha de texto (0..1 da altura do quadro) ou null. */
  topRatio: number | null;
}

/** Analisa uma amostra em tons de cinza (BAND_W × BAND_H) da faixa inferior. */
export function analyzeBandSample(gray: Uint8Array, t: number, width = BAND_W, height = BAND_H): BandSample {
  const white = new Uint8Array(width * height);
  const dark = new Uint8Array(width * height);
  for (let i = 0; i < width * height; i++) {
    const v = gray[i]!;
    if (v >= 200) white[i] = 1;
    else if (v <= 70) dark[i] = 1;
  }
  let textRows = 0;
  let firstRow = -1;
  let sumX = 0;
  let countX = 0;
  for (let y = 0; y < height; y++) {
    let outlined = 0;
    let transitions = 0;
    let prev = white[y * width]!;
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const w = white[i]!;
      if (x > 0 && w !== prev) transitions++;
      prev = w;
      if (!w) continue;
      let nearDark = false;
      for (let d = 1; d <= 2 && !nearDark; d++) {
        if (x - d >= 0 && dark[i - d]) nearDark = true;
        else if (x + d < width && dark[i + d]) nearDark = true;
        else if (y - d >= 0 && dark[i - d * width]) nearDark = true;
        else if (y + d < height && dark[i + d * width]) nearDark = true;
      }
      if (nearDark) {
        outlined++;
        sumX += x;
        countX++;
      }
    }
    if (outlined / width > 0.012 && transitions >= 10) {
      textRows++;
      if (firstRow < 0) firstRow = y;
    }
  }
  const centroid = countX ? sumX / countX / width : 0.5;
  const text = textRows >= 3 && Math.abs(centroid - 0.5) < 0.2;
  return {
    t,
    text,
    topRatio: text && firstRow >= 0 ? BAND_TOP + (firstRow / height) * BAND_SPAN : null,
  };
}

/** Junta as amostras em trechos (exige 2 amostras seguidas: legenda dura ≥ 1 s). */
export function summarizeBurnedSubtitles(samples: BandSample[], speech: SpeechSegment[]): BurnedSubtitles | null {
  const stepS = 1 / SAMPLE_FPS;
  const confirmed = samples.map((s, i) => s.text && Boolean(samples[i - 1]?.text || samples[i + 1]?.text));
  const hits = samples.filter((_, i) => confirmed[i]);
  if (hits.length < 12) return null;
  const intervals: { startS: number; endS: number }[] = [];
  for (const [i, s] of samples.entries()) {
    if (!confirmed[i]) continue;
    const a = Math.max(0, s.t - stepS * 0.6);
    const b = s.t + stepS * 0.6;
    const last = intervals.at(-1);
    if (last && a - last.endS <= 0.6) last.endS = Math.max(last.endS, b);
    else intervals.push({ startS: a, endS: b });
  }
  const spoken = speech.filter((sp) => sp.endS - sp.startS >= 0.8);
  const covered = spoken.filter((sp) => intervals.some((iv) => iv.startS < sp.endS && iv.endS > sp.startS)).length;
  const coverage = spoken.length ? covered / spoken.length : hits.length / Math.max(1, samples.length);
  if (coverage < 0.25) return null;
  const tops = hits.map((s) => s.topRatio!).filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  const bandTop = Math.max(0.72, Math.min(0.95, tops[Math.floor(tops.length * 0.08)] ?? 0.82));
  return {
    bandTop: Math.round(bandTop * 1000) / 1000,
    intervals: intervals.map((iv) => ({ startS: Math.round(iv.startS * 100) / 100, endS: Math.round(iv.endS * 100) / 100 })),
    coverage: Math.round(coverage * 100) / 100,
  };
}

/** Procura legenda gravada no vídeo (proxy) a 2 amostras/s, processando em fluxo (pouca memória). */
export async function scanBurnedSubtitles(
  runner: ProcessRunner,
  videoPath: string,
  durationS: number,
  speech: SpeechSegment[],
  signal?: AbortSignal,
  onProgress?: (fraction: number) => void,
  scratch?: { path: string; read(path: string): Promise<Uint8Array>; remove(path: string): Promise<void> },
): Promise<BurnedSubtitles | null> {
  const frameBytes = BAND_W * BAND_H;
  const samples: BandSample[] = [];
  const takeSamples = (bytes: Uint8Array) => {
    let offset = 0;
    while (bytes.length - offset >= frameBytes) {
      const t = samples.length / SAMPLE_FPS;
      samples.push(analyzeBandSample(bytes.subarray(offset, offset + frameBytes), t));
      offset += frameBytes;
    }
    return offset;
  };
  const vf = `fps=${SAMPLE_FPS},scale=960:-2,crop=iw*0.8:ih*${BAND_SPAN}:iw*0.1:ih*${BAND_TOP},scale=${BAND_W}:${BAND_H},format=gray`;
  if (scratch) {
    // No app, ~90 MB de faixa da imagem pela saída padrão viravam milhares de mensagens entre o
    // FFmpeg e a tela (a análise "travava" em 97%). Como na etapa de cortes: o FFmpeg grava num
    // arquivo temporário, o progresso vem do "-progress" e o arquivo é lido uma vez no fim.
    let last = -1;
    const r = await runner.run(
      'ffmpeg',
      ['-hide_banner', '-nostdin', '-loglevel', 'error', '-progress', 'pipe:1', '-nostats', '-i', videoPath, '-an', '-sn', '-dn', '-vf', vf, '-f', 'rawvideo', '-y', scratch.path],
      {
        signal,
        onStdout: (chunk: string) => {
          const m = chunk.match(/out_time_(?:us|ms)=(\d+)/);
          if (!m) return;
          const f = Math.min(1, Number(m[1]) / 1e6 / Math.max(1, durationS));
          if (f - last >= 0.01) {
            last = f;
            onProgress?.(f);
          }
        },
      },
    );
    if (signal?.aborted) {
      await scratch.remove(scratch.path).catch(() => undefined);
      throw new CancelledError();
    }
    if (r.code !== 0) {
      await scratch.remove(scratch.path).catch(() => undefined);
      throw new ToolError('ffmpeg', r.code, r.stderr);
    }
    const bytes = await scratch.read(scratch.path);
    await scratch.remove(scratch.path).catch(() => undefined);
    takeSamples(bytes);
    return summarizeBurnedSubtitles(samples, speech);
  }
  let pending = new Uint8Array(0);
  const r = await runner.run(
    'ffmpeg',
    ['-hide_banner', '-nostdin', '-loglevel', 'error', '-i', videoPath, '-an', '-sn', '-dn', '-vf', vf, '-f', 'rawvideo', 'pipe:1'],
    {
      signal,
      onStdoutBytes: (bytes) => {
        const merged = new Uint8Array(pending.length + bytes.length);
        merged.set(pending, 0);
        merged.set(bytes, pending.length);
        pending = merged.slice(takeSamples(merged));
        onProgress?.(Math.min(1, samples.length / SAMPLE_FPS / Math.max(1, durationS)));
      },
    },
  );
  if (signal?.aborted) throw new CancelledError();
  if (r.code !== 0) throw new ToolError('ffmpeg', r.code, r.stderr);
  return summarizeBurnedSubtitles(samples, speech);
}

/** O trecho [a, b] do episódio mostra legenda gravada? */
export function hasBurnedSubtitleAt(burned: BurnedSubtitles | null | undefined, startS: number, endS: number, marginS = 0.15): boolean {
  if (!burned) return false;
  return burned.intervals.some((iv) => iv.startS < endS + marginS && iv.endS > startS - marginS);
}
