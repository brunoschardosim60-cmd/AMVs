import type { Clip, Command, Keyframe, Project } from '@amv/project';
import { speedCurveTotal, speedFactorAt, speedProgressAt } from '@amv/project';
import type { ProcessRunner } from '@amv/media';

const S = 1_000_000;
const RAMP_REASON = /rampa de velocidade|câmera lenta no golpe/;

/** Trecho de ORIGEM (em s) que a rampa mostra em câmera lenta (fator < 0,7). */
export function slowSourceWindow(clip: Clip): [number, number] | null {
  const step = 20_000;
  const span = clip.sourceOutUs - clip.sourceInUs;
  // a curva pode estar normalizada (valores relativos): a velocidade real é o fator × trecho/integral
  const totalS = speedCurveTotal(clip);
  if (span <= 0 || totalS <= 0) return null;
  const scale = span / S / totalS;
  let a: number | null = null;
  let b: number | null = null;
  for (let t = 0; t <= clip.durationUs; t += step) {
    if (speedFactorAt(clip, t) * scale >= 0.7) continue;
    const src = (clip.sourceInUs + speedProgressAt(clip, t) * span) / S;
    if (a === null || src < a) a = src;
    if (b === null || src > b) b = src;
  }
  return a !== null && b !== null && b - a > 0.04 ? [a, b] : null;
}

/** Empurrão de câmera suave (o mesmo dos planos parados), mantendo zoom que já exista. */
function gentlePush(clip: Clip): Record<string, Keyframe[]> {
  if (clip.keyframes['transform.scale']?.length) return clip.keyframes;
  const base = clip.transform.scale || 1;
  return {
    ...clip.keyframes,
    'transform.scale': [
      { atUs: 0, value: base, easing: 'linear' },
      { atUs: clip.durationUs, value: base * 1.06, easing: 'ease-in-out' },
    ],
  };
}

/**
 * A rampa de velocidade é escolhida pela análise (eventos de movimento), mas anime segura o
 * desenho depois do golpe e às vezes só o fogo/brilho treme: em câmera lenta isso vira um
 * "congelado". Aqui o trecho lento é conferido nos quadros de verdade (freezedetect do FFmpeg);
 * se a imagem fica parada em mais da metade dele, a câmera lenta sai: o plano volta à velocidade
 * constante (mesmo trecho de origem) com um empurrão de câmera suave.
 */
export async function dropFrozenSlowMotion(
  runner: ProcessRunner,
  project: Project,
  commands: Command[],
  options: { signal?: AbortSignal } = {},
): Promise<{ commands: Command[]; removed: number; checked: number }> {
  let removed = 0;
  let checked = 0;
  const next = [...commands];
  for (let i = 0; i < next.length; i++) {
    if (options.signal?.aborted) break;
    const cmd = next[i]!;
    if (cmd.type !== 'clip.add' || !cmd.clip.keyframes.speed?.length || !RAMP_REASON.test(cmd.clip.reason ?? '')) continue;
    const clip = cmd.clip;
    const asset = project.assets.find((item) => item.id === clip.assetId)
      ?? next.flatMap((c) => (c.type === 'asset.add' ? [c.asset] : [])).find((item) => item.id === clip.assetId);
    if (!asset) continue;
    const win = slowSourceWindow(clip);
    if (!win) continue;
    const [a, b] = win;
    const len = b - a;
    let frozen = false;
    try {
      const r = await runner.run('ffmpeg', [
        '-hide_banner', '-nostats', '-ss', a.toFixed(3), '-t', len.toFixed(3), '-i', asset.path,
        '-an', '-vf', `scale=192:-2,freezedetect=n=0.004:d=${Math.max(0.08, len * 0.5).toFixed(3)}`, '-f', 'null', '-',
      ], { signal: options.signal });
      checked++;
      frozen = /freeze_start/.test(r.stderr);
    } catch {
      continue;
    }
    if (!frozen) continue;
    const span = clip.sourceOutUs - clip.sourceInUs;
    const { speed: _speed, ...keyframes } = clip.keyframes;
    const plain: Clip = {
      ...clip,
      speed: Math.max(0.5, Math.min(2, span / clip.durationUs)),
      keyframes,
      reason: (clip.reason ?? '').replace(/(câmera lenta no golpe e saída acelerada \(rampa de velocidade\)|rampa de velocidade: chega rápido e o golpe fica em câmera lenta na batida)/, 'sem câmera lenta (o desenho fica parado depois do golpe); empurrão de câmera suave'),
    };
    plain.keyframes = gentlePush(plain);
    next[i] = { type: 'clip.add', clip: plain };
    removed++;
  }
  return { commands: next, removed, checked };
}
