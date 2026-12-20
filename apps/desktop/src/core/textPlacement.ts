import type { Clip, Command, Project } from '@amv/project';
import type { Platform } from '../platform/types';
import { generateCutoutPngForSource } from './cutout';

const S = 1_000_000;

/** Textos que ficam no meio da tela (letra e fala de impacto). A legenda do rodapé não entra. */
const PLACED_TEXT = /^(Palavra da letra|Letra da música|Fala de impacto)/;

export interface HeadBand {
  /** Faixa vertical da cabeça do personagem, em fração da altura do quadro de origem (0 = topo). */
  top: number;
  bottom: number;
}

/**
 * Lê a máscara do recorte (alfa do PNG) e devolve onde fica a cabeça do personagem: em close, quase
 * a silhueta toda; em plano médio, a metade de cima; de corpo inteiro, o topo. Sem personagem, null.
 */
export function headBandFromAlpha(alpha: Uint8ClampedArray | Uint8Array, width: number, height: number, stride = 4, offset = 3): HeadBand | null {
  const rows: number[] = new Array(height).fill(0);
  let covered = 0;
  for (let y = 0; y < height; y++) {
    let count = 0;
    for (let x = 0; x < width; x++) if ((alpha[(y * width + x) * stride + offset] ?? 0) > 128) count++;
    rows[y] = count / width;
    covered += count;
  }
  const coverage = covered / (width * height);
  if (coverage < 0.03) return null;
  const top = rows.findIndex((r) => r > 0.02);
  let bottom = height - 1;
  while (bottom > top && rows[bottom]! <= 0.02) bottom--;
  if (top < 0 || bottom <= top) return null;
  const span = bottom - top;
  // close (silhueta grande e alta): quase tudo é rosto/cabeça; plano médio: a metade de cima;
  // corpo inteiro (silhueta fina): só o topo
  const headShare = coverage >= 0.15 && span / height >= 0.6 ? 0.85 : coverage >= 0.08 ? 0.45 : 0.25;
  return { top: top / height, bottom: Math.min(1, (top + Math.max(span * headShare, height * 0.12)) / height) };
}

/**
 * Nova altura (transform.y) para o texto não cobrir a cabeça; null quando já está livre.
 * `head` em coordenadas da tela (px a partir do topo).
 */
export function textYAvoidingHead(textY: number, textHalfH: number, head: { top: number; bottom: number }, H: number): number | null {
  const center = H / 2 + textY;
  const margin = H * 0.025;
  const hits = (c: number) => c + textHalfH > head.top - margin && c - textHalfH < head.bottom + margin;
  if (!hits(center)) return null;
  const minC = textHalfH + H * 0.06;
  const maxC = H * 0.8; // acima da legenda do rodapé
  const below = Math.min(maxC, Math.max(H * 0.72, head.bottom + margin + textHalfH));
  const above = Math.max(minC, head.top - margin - textHalfH);
  const options = [below, above].filter((c) => c >= minC && c <= maxC && !hits(c));
  // rosto ocupando a tela toda: o terço de baixo (queixo) é melhor que os olhos
  const chosen = options.length ? options.sort((a, b) => Math.abs(a - center) - Math.abs(b - center))[0]! : H * 0.78;
  return Math.round(chosen - H / 2);
}

function textHalfHeight(clip: Clip): number {
  const size = clip.text?.size ?? 48;
  const chars = Array.from(clip.text?.text ?? '').length;
  const lines = chars > 18 ? 2 : 1;
  return size * 0.62 * lines;
}

/**
 * Depois de gerar: para cada letra/fala de impacto no meio da tela, recorta o personagem do plano
 * que está embaixo (IS-Net, o mesmo do color pop) e tira o texto de cima do rosto.
 */
export async function placeTextAwayFromFaces(
  platform: Platform,
  project: Project,
  commands: Command[],
  options: { maxShots?: number; signal?: AbortSignal } = {},
): Promise<{ commands: Command[]; moved: number; checked: number }> {
  const H = project.settings.height;
  const videoTracks = project.tracks.filter((track) => track.kind === 'video');
  const v1Id = videoTracks.at(-1)?.id;
  const textId = project.tracks.find((track) => track.kind === 'text')?.id;
  if (!v1Id || !textId) return { commands, moved: 0, checked: 0 };
  const adds = commands.filter((cmd): cmd is Extract<Command, { type: 'clip.add' }> => cmd.type === 'clip.add');
  const v1 = adds.map((cmd) => cmd.clip).filter((clip) => clip.trackId === v1Id && clip.assetId).sort((a, b) => a.timelineStartUs - b.timelineStartUs);
  const texts = adds.map((cmd) => cmd.clip).filter((clip) => clip.trackId === textId && clip.text && PLACED_TEXT.test(clip.reason ?? ''));
  if (!texts.length || !v1.length) return { commands, moved: 0, checked: 0 };

  // Um texto pode atravessar mais de um plano (o verso começa num close e termina num plano
  // aberto): todo plano em que ele aparece de verdade conta, não só o do meio do texto.
  const byShot = new Map<string, { shot: Clip; texts: Clip[] }>();
  for (const text of texts) {
    const t0 = text.timelineStartUs;
    const t1 = text.timelineStartUs + text.durationUs;
    for (const shot of v1) {
      const overlap = Math.min(t1, shot.timelineStartUs + shot.durationUs) - Math.max(t0, shot.timelineStartUs);
      if (overlap < Math.min(120_000, text.durationUs * 0.4)) continue;
      const entry = byShot.get(shot.id) ?? { shot, texts: [] };
      entry.texts.push(text);
      byShot.set(shot.id, entry);
    }
  }
  const maxShots = options.maxShots ?? 36;
  // primeiro os textos no centro da tela (os que mais cobrem rosto)
  const queue = [...byShot.values()]
    .sort((a, b) => Math.min(...a.texts.map((t) => Math.abs(t.transform.y))) - Math.min(...b.texts.map((t) => Math.abs(t.transform.y))))
    .slice(0, maxShots);

  const headsByText = new Map<string, { top: number; bottom: number }>();
  let checked = 0;
  let failures = 0;
  for (const { shot, texts: shotTexts } of queue) {
    if (options.signal?.aborted) break;
    const asset = project.assets.find((item) => item.id === shot.assetId);
    if (!asset) continue;
    // quadro do meio do trecho em que o texto está SOBRE este plano (antes podia cair fora do plano
    // e ler o personagem de outra cena)
    const shotEnd = shot.timelineStartUs + shot.durationUs;
    const a = Math.max(shot.timelineStartUs, Math.min(...shotTexts.map((t) => t.timelineStartUs)));
    const b = Math.min(shotEnd, Math.max(...shotTexts.map((t) => t.timelineStartUs + t.durationUs)));
    const mid = Math.max(shot.timelineStartUs, Math.min(shotEnd - 1, (a + b) / 2));
    const srcS = (shot.sourceInUs + Math.max(0, mid - shot.timelineStartUs) * (shot.speed || 1)) / S;
    let head: HeadBand | null = null;
    try {
      const { pngPath } = await generateCutoutPngForSource(platform, asset, srcS, { sidecarTimeoutMs: 30_000, signal: options.signal });
      const bytes = await platform.fs.readFile(pngPath);
      const bitmap = await createImageBitmap(new Blob([new Uint8Array(bytes)], { type: 'image/png' }));
      const w = Math.min(160, bitmap.width);
      const h = Math.max(1, Math.round((bitmap.height / bitmap.width) * w));
      const canvas = new OffscreenCanvas(w, h);
      const ctx = canvas.getContext('2d');
      if (!ctx) continue;
      ctx.drawImage(bitmap, 0, 0, w, h);
      head = headBandFromAlpha(ctx.getImageData(0, 0, w, h).data, w, h);
      checked++;
      failures = 0;
    } catch (error) {
      // quadro sem personagem (o recorte responde 503 "indisponível para este quadro"): segue
      if (/indispon[ií]vel para este quadro/i.test(String(error))) continue;
      // analisador desligado ou fora do ar: para de tentar depois de algumas falhas seguidas
      if (++failures >= 3) break;
      continue;
    }
    if (!head) continue;
    // a imagem do V1 pode estar aproximada/deslocada (zoom, legenda gravada escondida)
    const scale = shot.transform.scale || 1;
    const toScreen = (n: number) => H / 2 + shot.transform.y + (n - 0.5) * H * scale;
    const screenHead = { top: toScreen(head.top), bottom: toScreen(head.bottom) };
    for (const text of shotTexts) {
      const prev = headsByText.get(text.id);
      headsByText.set(text.id, prev
        ? { top: Math.min(prev.top, screenHead.top), bottom: Math.max(prev.bottom, screenHead.bottom) }
        : screenHead);
    }
  }
  const newY = new Map<string, number>();
  for (const text of texts) {
    const head = headsByText.get(text.id);
    if (!head) continue;
    const y = textYAvoidingHead(text.transform.y, textHalfHeight(text), head, H);
    if (y !== null) newY.set(text.id, y);
  }
  if (!newY.size) return { commands, moved: 0, checked };
  const out = commands.map((cmd) => {
    if (cmd.type !== 'clip.add' || !newY.has(cmd.clip.id)) return cmd;
    return { ...cmd, clip: { ...cmd.clip, transform: { ...cmd.clip.transform, y: newY.get(cmd.clip.id)! } } };
  });
  return { commands: out, moved: newY.size, checked };
}
