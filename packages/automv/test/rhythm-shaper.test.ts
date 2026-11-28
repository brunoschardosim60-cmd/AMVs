import { describe, expect, it } from 'vitest';
import { shapeCutRhythm, type RhythmSlot } from '../src/rhythm-shaper.js';

const period = 60 / 140;
const beats = Array.from({ length: 140 }, (_, i) => i * period);
const downbeats = beats.filter((_, i) => i % 4 === 0);
const D = 40 * period * 3;
const dropS = downbeats[8]!; // compasso 9
const energyAt = (t: number) => (t >= dropS ? 0.9 : 0.5);
// entrada típica do anti-cintilação: tudo em 2 batidas
const flat = (): RhythmSlot[] => {
  const out: RhythmSlot[] = [];
  for (let t = 0; t + 2 * period <= D + 1e-6; t += 2 * period) out.push({ startS: t, endS: t + 2 * period, energy: energyAt(t), section: '', isDrop: Math.abs(t - dropS) < 1e-6 });
  return out;
};
const onsets = beats.flatMap((b) => [b, b + period / 2]);
const shape = (style: 'hype' | 'rapido' | 'superacao', withOffbeats = true) =>
  shapeCutRhythm(flat(), { style, beats, downbeats, dropS, durationS: flat().at(-1)!.endS, energyAt, seed: 3, onsets: withOffbeats ? onsets : [] });

describe('modelador de ritmo por frase', () => {
  it('varia a duração dos cortes no drop (não fica tudo igual)', () => {
    for (const style of ['hype', 'rapido'] as const) {
      const lens = shape(style).filter((s) => s.startS >= dropS).map((s) => Math.round((s.endS - s.startS) / (period / 2)));
      expect(new Set(lens).size, style).toBeGreaterThanOrEqual(3);
    }
  });

  it('todo corte cai na grade musical (batida ou colcheia audível) e cobre o tempo sem buracos', () => {
    const out = shape('hype');
    for (let i = 1; i < out.length; i++) expect(out[i]!.startS).toBeCloseTo(out[i - 1]!.endS, 9);
    for (const s of out) {
      const k = s.startS / (period / 2);
      expect(Math.abs(k - Math.round(k))).toBeLessThan(1e-6);
    }
    expect(out[0]!.startS).toBe(0);
    expect(out.at(-1)!.endS).toBeCloseTo(flat().at(-1)!.endS, 9);
  });

  it('o drop abre corte e o compasso anterior acelera', () => {
    const out = shape('hype');
    expect(out.some((s) => Math.abs(s.startS - dropS) < 1e-6 && s.isDrop)).toBe(true);
    const preDrop = out.filter((s) => s.startS >= dropS - 4 * period - 1e-6 && s.startS < dropS);
    const avgPre = preDrop.reduce((a, s) => a + s.endS - s.startS, 0) / preDrop.length;
    expect(avgPre).toBeLessThan(2 * period);
  });

  it('sem colcheias audíveis, nunca corta em meia batida', () => {
    for (const s of shape('rapido', false)) {
      const k = s.startS / period;
      expect(Math.abs(k - Math.round(k))).toBeLessThan(1e-6);
    }
  });

  it('não mexe em palavra cantada nem em estilos lentos', () => {
    const slots = flat();
    slots[3] = { ...slots[3]!, word: 'luz' };
    const out = shapeCutRhythm(slots, { style: 'hype', beats, downbeats, dropS, durationS: D, energyAt, seed: 1 });
    expect(out.find((s) => s.word === 'luz')).toEqual(slots[3]);
    expect(shapeCutRhythm(slots, { style: 'emocional', beats, downbeats, dropS, durationS: D, energyAt, seed: 1 })).toBe(slots);
  });
});
