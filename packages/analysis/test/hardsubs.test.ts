import { describe, expect, it } from 'vitest';
import { analyzeBandSample, hasBurnedSubtitleAt, summarizeBurnedSubtitles, type BandSample } from '../src/hardsubs.js';
import { structuralBoundaries } from '../src/music.js';
import { findDarkSpans } from '../src/episode.js';
import type { SpeechSegment } from '../src/episode.js';

const W = 384;
const H = 81;

/** Faixa inferior sintética: fundo em degradê e, opcionalmente, "letras" brancas com contorno preto centralizadas. */
function band(withText: boolean, row0 = 50, seed = 0): Uint8Array {
  const img = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) img[y * W + x] = 90 + ((x * 3 + y * 5 + seed * 17) % 60);
  if (!withText) return img;
  for (let glyph = 0; glyph < 26; glyph++) {
    const gx = 70 + glyph * 9;
    for (let y = row0; y < row0 + 14; y++) {
      for (let x = gx - 2; x < gx + 6; x++) img[y * W + x] = 20; // contorno
      for (let x = gx; x < gx + 3; x++) if ((y + glyph) % 5 !== 0) img[y * W + x] = 240; // traço branco
    }
  }
  return img;
}

describe('legenda gravada na imagem (hardsub)', () => {
  it('reconhece letra branca com contorno na base e ignora imagem sem texto', () => {
    expect(analyzeBandSample(band(true), 1).text).toBe(true);
    expect(analyzeBandSample(band(false), 1).text).toBe(false);
    const top = analyzeBandSample(band(true, 50), 1).topRatio!;
    expect(top).toBeGreaterThan(0.68 + (48 / H) * 0.3);
    expect(top).toBeLessThan(0.68 + (52 / H) * 0.3);
  });

  it('junta amostras em trechos, exige 2 seguidas e mede cobertura das falas', () => {
    const samples: BandSample[] = [];
    for (let i = 0; i < 200; i++) {
      const t = i / 2;
      const on = (t >= 10 && t < 14) || (t >= 30 && t < 36) || (t >= 60 && t < 70) || t === 80; // 80 s: amostra isolada (ruído)
      samples.push(analyzeBandSample(band(on, 50, i), t));
    }
    const speech: SpeechSegment[] = [
      { startS: 10.5, endS: 13, kind: 'fala', confidence: 1, text: null, impact: 0.5 },
      { startS: 31, endS: 35, kind: 'fala', confidence: 1, text: null, impact: 0.5 },
      { startS: 61, endS: 66, kind: 'fala', confidence: 1, text: null, impact: 0.5 },
    ];
    const burned = summarizeBurnedSubtitles(samples, speech)!;
    expect(burned).not.toBeNull();
    expect(burned.coverage).toBe(1);
    expect(burned.intervals).toHaveLength(3);
    expect(hasBurnedSubtitleAt(burned, 32, 33)).toBe(true);
    expect(hasBurnedSubtitleAt(burned, 79.8, 80.2)).toBe(false);
    expect(hasBurnedSubtitleAt(burned, 45, 50)).toBe(false);
  });

  it('episódio limpo não tem legenda gravada', () => {
    const samples = Array.from({ length: 200 }, (_, i) => analyzeBandSample(band(false, 50, i), i / 2));
    expect(summarizeBurnedSubtitles(samples, [])).toBeNull();
  });
});

describe('estrutura da música pela textura do som', () => {
  it('acha a virada verso → refrão mesmo com o mesmo volume', () => {
    const sr = 22050;
    const bpm = 120;
    const barS = (60 / bpm) * 4;
    const bars = 32;
    const samples = new Float32Array(Math.round(bars * barS * sr));
    for (let i = 0; i < samples.length; i++) {
      const t = i / sr;
      const chorus = t >= 16 * barS;
      // mesmo volume: verso = grave com acorde de lá; refrão = agudo brilhante com acorde de mi
      samples[i] = chorus
        ? 0.25 * Math.sin(2 * Math.PI * 1318.5 * t) + 0.25 * Math.sin(2 * Math.PI * 2489 * t)
        : 0.25 * Math.sin(2 * Math.PI * 110 * t) + 0.25 * Math.sin(2 * Math.PI * 220 * t);
    }
    const downbeats = Array.from({ length: bars + 1 }, (_, i) => i * barS);
    const boundaries = structuralBoundaries(samples, sr, downbeats);
    expect(boundaries.some((b) => Math.abs(b - 16 * barS) < barS * 1.01)).toBe(true);
  });
});

describe('quadros pretos do episódio', () => {
  it('marca fades para preto de 3+ quadros e mantém piscadas de impacto curtas', () => {
    const frames = Array.from({ length: 240 }, (_, i) => {
      const t = i / 24;
      const dark = (i >= 48 && i < 54) || (i >= 120 && i < 122) || (i >= 200 && i < 205);
      return { t, scene: 0, ydif: 0, yavg: dark ? 25 : 90 };
    });
    const spans = findDarkSpans(frames);
    expect(spans).toHaveLength(2);
    expect(spans[0]!.startS).toBeCloseTo(2, 2);
    expect(spans[0]!.endS).toBeCloseTo(54 / 24, 2);
    expect(spans[1]!.startS).toBeCloseTo(200 / 24, 2);
  });
});
