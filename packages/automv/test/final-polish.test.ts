import { describe, expect, it } from 'vitest';
import type { EpisodeAnalysis, MusicAnalysis, Shot } from '@amv/analysis';
import { aggregateColorGrade, applyColorGrade, applyCommand, createProject, type Asset, type Project } from '@amv/project';
import { fullSongSpan, generateAmv, generateBestAmv, hardsubSafeFraming, lyricTypeSystem, polishGeneratedAssembly, resolveAutonomousOptions, sourceMatchedFps, splitKineticChunks, typographyLook, type EpisodeInput, type GenerateOptions, type MusicInput } from '../src/index.js';

const S = 1_000_000;

function music(durationS = 90): MusicInput {
  const beats = Array.from({ length: durationS * 2 }, (_, i) => i * 0.5);
  const energy = Array.from({ length: durationS * 4 }, (_, i) => (i * 0.25 < 1 ? 0 : i * 0.25 < 38 ? 0.35 : i * 0.25 < 40 ? 0.45 : i * 0.25 > durationS - 2 ? 0 : 0.92));
  const analysis: MusicAnalysis = {
    version: 'm8', durationS, bpm: 120, bpmConfidence: 0.9, beats, downbeats: beats.filter((_, i) => i % 4 === 0),
    energy, energyStepS: 0.25,
    sections: [
      { startS: 0, endS: 32, label: 'verso', energy: 0.35 },
      { startS: 32, endS: 40, label: 'pré-refrão', energy: 0.45 },
      { startS: 40, endS: durationS, label: 'drop', energy: 0.92 },
    ],
    drops: [40], intensity: 70, loudnessDb: -12,
  };
  return { assetId: 'mus', name: 'musica.mp3', analysis };
}

/** Episódio "lavado" (saturação baixa) e com legenda gravada na base da tela durante as falas. */
function episode(withHardsubs: boolean): EpisodeInput {
  const shots: Shot[] = [];
  for (let i = 0; i < 160; i++) {
    const intensity = ((i * 37) % 100) / 100;
    shots.push({
      startS: i * 4, endS: i * 4 + 3.5, motion: intensity, loud: intensity, intensity, brightness: 0.45,
      tags: intensity > 0.8 ? ['ação', 'impacto'] : intensity < 0.2 ? ['calma'] : ['ação'], line: null, peakS: i * 4 + 1.5,
      saturation: i % 2 ? 0.05 : 0.3,
    });
  }
  const analysis: EpisodeAnalysis = {
    version: 'e5', durationS: 640, shots, sequences: [], subtitles: [], intensityCurve: [], curveStepS: 1,
    speech: [
      { startS: 21, endS: 23.2, kind: 'grito', confidence: 0.9, text: 'Eu não vou desistir!', impact: 0.95 },
      { startS: 70, endS: 71.5, kind: 'fala', confidence: 0.9, text: 'Vamos!', impact: 0.7 },
    ],
    burnedSubtitles: withHardsubs ? { bandTop: 0.84, intervals: Array.from({ length: 80 }, (_, i) => ({ startS: i * 8, endS: i * 8 + 3 })), coverage: 0.9 } : null,
  };
  return { assetId: 'ep1', name: 'ep1.mkv', analysis, hasAudio: true, sourceFps: { num: 24000, den: 1001 } };
}

function project(fps = { num: 30, den: 1 }): Project {
  let p = createProject({ name: 't', settings: { width: 1920, height: 1080, fps } });
  const asset = (id: string, kind: Asset['kind'], dur: number): Asset => ({
    id, name: id, path: `/m/${id}`, hash: id, kind, status: 'ok', error: null, importedAt: '', tags: [], favorite: false,
    probe: { container: 'x', durationUs: dur * S, sizeBytes: 1, bitRate: null, video: kind === 'video' ? { codec: 'h264', profile: null, width: 1920, height: 1080, pixFmt: null, bitDepth: 8, fps: { num: 24000, den: 1001 }, avgFps: null, vfr: false, frameCount: null } : null, audio: [{ index: 1, codec: 'aac', sampleRate: 48000, channels: 2, channelLayout: null, language: null, title: null }], subtitles: [], tags: {} },
  });
  for (const a of [asset('mus', 'audio', 90), asset('ep1', 'video', 640)]) p = applyCommand(p, { type: 'asset.add', asset: a }).project;
  return p;
}

const base: GenerateOptions = { style: 'discurso', intensity: 2, durationS: 60, musicStartS: 0, useSpeech: true, useEffects: true, showText: true, seed: 3, focus: 'mix', hitSync: false };

function generated(opts: Partial<GenerateOptions> = {}, withHardsubs = true) {
  const p = project();
  const r = generateAmv(p, music(), [episode(withHardsubs)], { ...base, style: 'hype', ...opts });
  const out = applyCommand(p, { type: 'batch', commands: r.commands }).project;
  const v1Id = out.tracks.filter((t) => t.kind === 'video').at(-1)!.id;
  const v1 = out.clips.filter((c) => c.trackId === v1Id).sort((a, b) => a.timelineStartUs - b.timelineStartUs);
  return { r, out, v1 };
}

describe('revisão final do diretor', () => {
  it('alinha a taxa de quadros ao episódio (anime 23,976) para não repetir quadro nem tremer', () => {
    expect(sourceMatchedFps(project(), [episode(false)])).toEqual({ num: 24000, den: 1001 });
    expect(sourceMatchedFps(project({ num: 24000, den: 1001 }), [episode(false)])).toBeNull();
    const { r, out } = generated();
    expect(r.commands[0]).toEqual({ type: 'settings.update', patch: { fps: { num: 24000, den: 1001 } } });
    expect(out.settings.fps).toEqual({ num: 24000, den: 1001 });
  });

  it('o estilo discurso não deixa o AMV inteiro em preto e branco', () => {
    const p = project();
    const r = generateAmv(p, music(), [episode(false)], base);
    const out = applyCommand(p, { type: 'batch', commands: r.commands }).project;
    const v1Id = out.tracks.filter((t) => t.kind === 'video').at(-1)!.id;
    const v1 = out.clips.filter((c) => c.trackId === v1Id && c.assetId);
    const sat = (effects: typeof v1[number]['effects']) => effects.filter((e) => e.enabled && e.effect === 'color').reduce((acc, e) => acc * Number(e.params.saturation ?? 1.2), 1);
    const grayUs = v1.filter((c) => sat(c.effects) < 0.3).reduce((sum, c) => sum + c.durationUs, 0);
    const totalUs = v1.reduce((sum, c) => sum + c.durationUs, 0);
    expect(totalUs).toBeGreaterThan(0);
    expect(grayUs / totalUs).toBeLessThanOrEqual(0.15);
    expect(r.finalReview?.checks.find((check) => check.id === 'color')).toBeDefined();
  });

  it('preto e branco vira acento: o respiro antes do drop fica cinza e a cor volta na batida', () => {
    const { r, v1 } = generated();
    const gray = v1.filter((c) => c.effects.some((e) => e.effect === 'color' && e.params.saturation === 0));
    expect(gray.length).toBeGreaterThanOrEqual(1);
    for (const clip of gray) expect((clip.timelineStartUs + clip.durationUs) / S).toBeLessThanOrEqual(40.05);
    const firstAfterDrop = v1.find((c) => c.timelineStartUs >= 40 * S - 1000);
    expect(firstAfterDrop?.effects.some((e) => e.effect === 'color' && e.params.saturation === 0)).toBe(false);
    expect(r.finalReview?.checks.some((check) => check.id === 'bw-accent')).toBe(true);
  });

  it('cenas lavadas ganham cor sem estourar', () => {
    const { v1 } = generated();
    const lifted = v1.filter((c) => c.effects.some((e) => e.id.startsWith('look-vibrance')));
    expect(lifted.length).toBeGreaterThan(0);
    for (const clip of lifted) {
      const product = clip.effects.filter((e) => e.enabled && e.effect === 'color').reduce((acc, e) => acc * Number(e.params.saturation ?? 1.2), 1);
      expect(product).toBeLessThanOrEqual(1.61);
    }
  });

  it('esconde a legenda gravada nos cortes da música e mantém nas falas', () => {
    const { r, v1 } = generated();
    const framed = v1.filter((c) => c.reason?.includes('esconder a legenda gravada'));
    expect(framed.length).toBeGreaterThan(0);
    for (const clip of framed) {
      expect(clip.transform.scale).toBeGreaterThan(1.15);
      expect(clip.transform.y).toBeGreaterThan(0);
      expect(clip.reason?.startsWith('Fala')).toBe(false);
    }
    expect(r.finalReview?.checks.find((check) => check.id === 'hardsub')?.status).toBe('fixed');
    // sem legenda gravada: nada é reenquadrado
    const clean = generated({}, false);
    expect(clean.v1.some((c) => c.reason?.includes('esconder a legenda gravada'))).toBe(false);
  });

  it('enquadramento anti-legenda põe a faixa da legenda exatamente fora da tela sem abrir borda', () => {
    const { factor, offsetY } = hardsubSafeFraming(0.84, 1080, 1);
    const imageH = 1080 * factor;
    // linha 0,828 da fonte cai na base da tela
    expect(1080 / 2 + offsetY + (0.828 - 0.5) * imageH).toBeCloseTo(1080, 0);
    // topo da imagem não desce abaixo do topo da tela
    expect(1080 / 2 + offsetY - imageH / 2).toBeLessThanOrEqual(0.5);
  });

  it('é idempotente: rodar a revisão de novo (como no torneio) não reenquadra nem acumula efeitos', () => {
    const p = project();
    const m = music();
    const eps = [episode(true)];
    const first = generateAmv(p, m, eps, { ...base, style: 'hype' });
    const snapshot = JSON.stringify(first.commands);
    const again = polishGeneratedAssembly({ project: p, commands: first.commands, music: m.analysis, episodes: eps, opts: { ...base, style: 'hype' }, musicRange: first.summary.musicRange, dropS: first.summary.drop });
    expect(JSON.stringify(again.commands)).toBe(snapshot);
  });

  it('gerar outra versão não herda o preto e branco (nem acumula cor) da versão anterior', () => {
    const p0 = project();
    const eps = [episode(false)];
    // versão anterior inteira em P&B (como o antigo estilo discurso deixava)
    const old = generateAmv(p0, music(), eps, { ...base, style: 'hype', seed: 1 });
    let p1 = applyCommand(p0, { type: 'batch', commands: old.commands }).project;
    const v1Id = p1.tracks.filter((t) => t.kind === 'video').at(-1)!.id;
    p1 = { ...p1, clips: p1.clips.map((c) => (c.trackId === v1Id ? { ...c, effects: [{ id: 'fx_old', effect: 'color', enabled: true, params: { saturation: 0, contrast: 1.15, brightness: 0 } }] } : c)) };
    const next = generateAmv(p1, music(), eps, { ...base, style: 'hype', seed: 2 });
    const out = applyCommand(p1, { type: 'batch', commands: next.commands }).project;
    const v1 = out.clips.filter((c) => c.trackId === v1Id && c.assetId);
    const gray = v1.filter((c) => c.effects.filter((e) => e.enabled && e.effect === 'color').reduce((acc, e) => acc * Number(e.params.saturation ?? 1.2), 1) < 0.3);
    const grayUs = gray.reduce((sum, c) => sum + c.durationUs, 0);
    expect(grayUs / v1.reduce((sum, c) => sum + c.durationUs, 0)).toBeLessThanOrEqual(0.15);
  });

  it('desvia de quadros pretos do episódio (piscadas e fades) sem sair da cena', () => {
    const p = project();
    const ep = episode(false);
    // um "fade para preto" de 0,3 s no meio de cada cena
    ep.analysis.darkSpans = ep.analysis.shots.map((shot) => ({ startS: shot.startS + 1.6, endS: shot.startS + 1.9 }));
    const r = generateAmv(p, music(), [ep], { ...base, style: 'hype' });
    const out = applyCommand(p, { type: 'batch', commands: r.commands }).project;
    const v1Id = out.tracks.filter((t) => t.kind === 'video').at(-1)!.id;
    const v1 = out.clips.filter((c) => c.trackId === v1Id && c.assetId && c.speed === 1 && !c.keyframes.speed?.length);
    const darkOverlap = (c: typeof v1[number]) => ep.analysis.darkSpans!.reduce((sum, span) =>
      sum + Math.max(0, Math.min(span.endS, c.sourceOutUs / S) - Math.max(span.startS, c.sourceInUs / S)), 0);
    const short = v1.filter((c) => c.durationUs <= 1.2 * S);
    expect(short.length).toBeGreaterThan(3);
    expect(short.filter((c) => darkOverlap(c) > 0.05).length).toBe(0);
    expect(r.finalReview?.checks.find((check) => check.id === 'dark')).toBeDefined();
  });

  it('música inteira: do primeiro ao último som, sem silêncio nas pontas', () => {
    const span = fullSongSpan(music(90).analysis);
    expect(span.startS).toBeGreaterThanOrEqual(0.7);
    expect(span.startS).toBeLessThanOrEqual(1.1);
    expect(span.startS + span.durationS).toBeLessThanOrEqual(89);
    expect(span.durationS).toBeGreaterThan(85);
  });

  it('fala é legenda limpa no rodapé; letra tem visual próprio sem misturar fontes na mesma frase', () => {
    const dialogue = typographyLook('anime-dialogue', { word: false, climax: true, useEffects: true });
    expect(dialogue.font).toBe('Manrope Variable');
    expect(dialogue.uppercase).toBe(false);
    expect(dialogue.yRatio).toBeGreaterThan(0.3);
    expect(dialogue.glowClimax).toBe(0);
    for (const preset of ['lyrics-cinematic', 'anime-impact', 'anime-blend', 'anime-katana', 'anime-neon', 'anime-gold-epic', 'anime-manga'] as const) {
      const look = typographyLook(preset, { word: false, climax: false, useEffects: true });
      expect(look.fillStyle).not.toBe('hollow');
      expect(look.yRatio).toBeLessThan(dialogue.yRatio);
    }
  });
});

describe('abertura/encerramento com créditos', () => {
  it('reconhece o trecho final sem fala (créditos) e não usa essas cenas no AMV', async () => {
    const { likelyCreditsSpans } = await import('../src/index.js');
    const ep = episode(false);
    // episódio de 24 min: fala até 21:40, depois só blips curtos (canto) até o fim
    ep.analysis.durationS = 1430;
    ep.analysis.shots = ep.analysis.shots.concat(Array.from({ length: 200 }, (_, i) => ({
      startS: 640 + i * 3.9, endS: 640 + i * 3.9 + 3.5, motion: 0.3, loud: 0.3, intensity: 0.4, brightness: 0.4, tags: [] as never[], line: null, peakS: 641 + i * 3.9, saturation: 0.2,
    }))).filter((shot) => shot.endS <= 1430);
    ep.analysis.speech = [
      ...Array.from({ length: 120 }, (_, i) => ({ startS: 10 + i * 10.8, endS: 12.5 + i * 10.8, kind: 'fala' as const, confidence: 0.9, text: 'fala', impact: 0.4 })),
      { startS: 1384.8, endS: 1385.5, kind: 'fala' as const, confidence: 0.5, text: null, impact: 0.1 },
    ];
    const spans = likelyCreditsSpans(ep.analysis);
    expect(spans).toHaveLength(1);
    expect(spans[0]!.startS).toBeGreaterThan(1295);
    expect(spans[0]!.endS).toBeGreaterThan(1420);
    const p = project();
    const r = generateAmv(p, music(), [ep], { ...base, style: 'hype', durationS: 60 });
    const used = r.commands.flatMap((c) => (c.type === 'clip.add' && c.clip.assetId === 'ep1' ? [c.clip] : []));
    expect(used.some((c) => c.sourceInUs / S > spans[0]!.startS)).toBe(false);
  });
});

describe('letra cinética: leitura e sistema tipográfico', () => {
  it('divide o verso por frase: artigo, preposição e pronome nunca ficam pendurados no fim do bloco', () => {
    expect(splitKineticChunks('Grito o seu nome no escuro', 2.4)).toEqual(['Grito o seu nome', 'no escuro']);
    expect(splitKineticChunks('Corrente que não se quebra', 2.4)).toEqual(['Corrente', 'que não se quebra']);
    expect(splitKineticChunks('Até o fim da última luz', 2.4)).toEqual(['Até o fim', 'da última luz']);
    const dangling = /\s(o|a|os|as|de|do|da|no|na|em|que|se|me|the|to|of|my)$/i;
    for (const line of ['Ninguém vai me parar', 'Ainda tenho fogo em mim', 'Mesmo que o céu desabe', 'Burn it all to the ground', 'Eu não vou cair de novo']) {
      const chunks = splitKineticChunks(line, 2.4);
      expect(chunks.join(' ')).toBe(line);
      for (const chunk of chunks) expect(chunk).not.toMatch(dangling);
    }
    // verso rápido demais: blocos maiores em vez de piscar palavra por palavra
    expect(splitKineticChunks('Até o fim da última luz', 0.5)).toEqual(['Até o fim da última luz']);
  });

  it('usa uma fonte de impacto e uma de frase no AMV inteiro (sem trocar de família a cada seção)', () => {
    expect(lyricTypeSystem('hype', 'anime-blend', true)).toEqual({ display: 'anime-impact', phrase: 'lyrics-cinematic' });
    expect(lyricTypeSystem('superacao', 'anime-blend', true).display).toBe('anime-gold-epic');
    expect(lyricTypeSystem('hype', 'anime-katana', false)).toEqual({ display: 'anime-katana', phrase: 'lyrics-cinematic' });
    const lyrics = Array.from({ length: 14 }, (_, i) => ({ startS: 2 + i * 4.2, endS: 5.6 + i * 4.2, text: i % 2 ? 'Ninguém vai me parar agora' : 'Grito o seu nome no escuro' }));
    const { out } = generated({ autonomous: true, lyrics, useSpeech: false }, false);
    // variação do torneio: opções já resolvidas do automático, sem a flag
    const variant = generated({ ...resolveAutonomousOptions(music(), [episode(false)], { ...base, style: 'hype', autonomous: true, lyrics, useSpeech: false }), autonomous: false, dynamicTypography: true }, false);
    const variantFonts = new Set(variant.out.clips.filter((c) => c.text && /^(Palavra|Letra)/.test(c.reason ?? '')).map((c) => c.text!.font));
    expect(variantFonts.size).toBeLessThanOrEqual(2);
    expect([...variantFonts]).not.toContain('Bebas Neue');
    const fonts = new Set(out.clips.filter((c) => c.text && /^(Palavra|Letra)/.test(c.reason ?? '')).map((c) => c.text!.font));
    expect([...fonts]).toContain('Anton');
    expect(fonts.size).toBeLessThanOrEqual(2);
  });
});

describe('música inteira: a história anda junto com a música', () => {
  it('percorre o episódio do começo ao fim (fora o gancho), sem esgotar as cenas na metade da música', () => {
    const p = project();
    // episódio com ~1,4 trecho por corte (como um episódio de 22 min numa música de 5 min)
    const ep = episode(false);
    const shots = ep.analysis.shots.slice(0, 120);
    const shortEp: EpisodeInput = { ...ep, analysis: { ...ep.analysis, shots, durationS: shots.at(-1)!.endS + 0.5, speech: [] } };
    const r = generateAmv(p, music(90), [shortEp], { ...base, style: 'superacao', durationS: 88, musicStartS: 1, focus: 'mix', organizationMode: 'narrative', useSpeech: false, showText: false });
    const out = applyCommand(p, { type: 'batch', commands: r.commands }).project;
    const v1Id = out.tracks.filter((t) => t.kind === 'video').at(-1)!.id;
    const src = out.clips.filter((c) => c.trackId === v1Id).sort((a, b) => a.timelineStartUs - b.timelineStartUs).map((c) => c.sourceInUs / S);
    const k = Math.floor(src.length / 4);
    const med = (a: number[]) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)]!;
    const quarters = [0, 1, 2, 3].map((i) => med(src.slice(i * k, (i + 1) * k)));
    for (let i = 1; i < 4; i++) expect(quarters[i]!).toBeGreaterThan(quarters[i - 1]!);
    // o último quarto da música mostra o fim do episódio, não volta para o começo
    expect(quarters[3]!).toBeGreaterThan(shortEp.analysis.durationS * 0.6);
    const backJumps = src.filter((s, i) => i > 0 && s < src[i - 1]! - 60).length;
    expect(backJumps).toBeLessThanOrEqual(Math.ceil(src.length * 0.03));

    // o torneio (revisão + auto-reparo) não pode embaralhar a ordem trocando "repetidas" por cenas soltas
    const best = generateBestAmv({ project: p, music: music(90), episodes: [shortEp], options: { ...base, style: 'superacao', durationS: 88, musicStartS: 1, focus: 'mix', organizationMode: 'narrative', useSpeech: false, showText: false }, candidateCount: 2 });
    const bestOut = applyCommand(p, { type: 'batch', commands: best.winner.generated.commands }).project;
    const bestV1 = bestOut.clips.filter((c) => c.trackId === v1Id).sort((a, b) => a.timelineStartUs - b.timelineStartUs).map((c) => c.sourceInUs / S);
    expect(bestV1.filter((s, i) => i > 0 && s < bestV1[i - 1]! - 60).length).toBeLessThanOrEqual(Math.ceil(bestV1.length * 0.03));
  });
});

describe('referências de edição: tinta de uma cor e clarão no compasso', () => {
  it('a tinta de uma cor pinta a imagem de preto → cor → branco no matiz pedido', () => {
    const grade = aggregateColorGrade([{ id: 'a', effect: 'color', enabled: true, params: { saturation: 1, contrast: 1, mono: 1, monoHue: 0 } }]);
    expect(grade.mono).toBe(1);
    const mid = applyColorGrade([0.5, 0.5, 0.5], grade);
    expect(mid[0]).toBeGreaterThan(0.9);
    expect(mid[1]).toBeLessThan(0.1);
    expect(applyColorGrade([0, 0, 0], grade)).toEqual([0, 0, 0]);
    expect(applyColorGrade([1, 1, 1], grade).every((c) => c > 0.99)).toBe(true);
    const blue = applyColorGrade([0.5, 0.5, 0.5], { ...grade, monoHue: 220 });
    expect(blue[2]).toBeGreaterThan(blue[0]);
  });

  it('no hype, uma rajada curta de tinta no refrão/drop (longe do drop) e clarões no tempo 1, espaçados', () => {
    const { r, v1 } = generated({ style: 'hype', useSpeech: false }, false);
    const mono = v1.filter((c) => c.effects.some((e) => e.id.startsWith('look-mono')));
    expect(mono.length).toBeGreaterThanOrEqual(2);
    expect(mono.length).toBeLessThanOrEqual(3);
    const monoUs = mono.reduce((sum, c) => sum + c.durationUs, 0);
    expect(monoUs / S).toBeLessThanOrEqual(60 * 0.05 + 1e-6);
    for (const c of mono) expect(c.timelineStartUs / S).toBeGreaterThan(40 + 2.4);
    expect(r.finalReview?.checks.find((c) => c.id === 'color')?.detail).toMatch(/tinta de uma cor/);
    const flashes = v1.filter((c) => c.effects.some((e) => e.effect === 'flash')).map((c) => c.timelineStartUs / S);
    // luta: clarão a cada compasso forte e no golpe na batida, mas nunca pisca-pisca (≥ 0,7 s)
    expect(flashes.length).toBeGreaterThanOrEqual(3);
    for (let i = 1; i < flashes.length; i++) expect(flashes[i]! - flashes[i - 1]!).toBeGreaterThan(0.69);
    // nada disso no verso calmo
    expect(flashes.every((t) => t >= 39.5)).toBe(true);
  });
});

describe('arco da história (música inteira)', () => {
  it('gancho com o fim, volta ao começo, fundo do poço antes do drop, virada e final com a vitória', () => {
    const p = project();
    const ep = episode(false);
    const shots = ep.analysis.shots.slice(0, 120);
    const shortEp: EpisodeInput = { ...ep, analysis: { ...ep.analysis, shots, durationS: shots.at(-1)!.endS + 0.5, speech: [] } };
    const r = generateAmv(p, music(90), [shortEp], { ...base, style: 'superacao', durationS: 88, musicStartS: 1, focus: 'mix', organizationMode: 'narrative', useSpeech: false, showText: false });
    const out = applyCommand(p, { type: 'batch', commands: r.commands }).project;
    const v1Id = out.tracks.filter((t) => t.kind === 'video').at(-1)!.id;
    const v1 = out.clips.filter((c) => c.trackId === v1Id).sort((a, b) => a.timelineStartUs - b.timelineStartUs);
    const actOf = (c: (typeof v1)[number]) => /Arco da história: (Gancho|Volta|Fundo|Explosão|Virada|Final)/.exec(c.reason ?? '')?.[1] ?? null;
    const order = v1.map(actOf).filter((a, i, all) => a && a !== all[i - 1]);
    expect(order).toEqual(['Gancho', 'Volta', 'Fundo', 'Explosão', 'Virada', 'Final']);
    const epEnd = shortEp.analysis.durationS;
    const src = (act: string) => v1.filter((c) => actOf(c) === act).map((c) => c.sourceInUs / S);
    expect(Math.min(...src('Gancho'))).toBeGreaterThan(epEnd * 0.6);
    expect(src('Volta')[0]!).toBeLessThan(epEnd * 0.2);
    expect(Math.min(...src('Virada'))).toBeGreaterThan(Math.max(...src('Volta')));
    expect(Math.min(...src('Final'))).toBeGreaterThan(epEnd * 0.6);
    // dentro de cada ato a cena anda para a frente (mesma cena, mesmos personagens juntos)
    for (const act of ['Volta', 'Virada']) {
      const s = src(act);
      expect(s.filter((x, i) => i > 0 && x < s[i - 1]! - 30).length).toBeLessThanOrEqual(1);
    }
    // o drop explode com os golpes mais fortes da luta, não com a cena que vem depois do fundo do poço
    const intensityOf = (c: (typeof v1)[number]) => shots.find((sh) => c.sourceInUs / S >= sh.startS - 1e-3 && c.sourceInUs / S < sh.endS)?.intensity ?? 0;
    const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
    const boom = v1.filter((c) => actOf(c) === 'Explosão');
    expect(boom.length).toBeGreaterThanOrEqual(2);
    expect(avg(boom.map(intensityOf))).toBeGreaterThan(avg(v1.filter((c) => actOf(c) === 'Virada').map(intensityOf)));
    // o "rebobinar" depois do gancho é marcado por um clarão
    expect(v1.find((c) => actOf(c) === 'Volta')!.effects.some((e) => e.effect === 'flash')).toBe(true);
  });
});
