import { describe, expect, it } from 'vitest';
import { analyzeMusic, correctTempoOctave, fft, setManualTempo } from '../src/index.js';
import { synthForDebug } from './synth.js';

const SR = 22050;

const synth = synthForDebug;

describe('fft', () => {
  it('acha a frequência de uma senoide', () => {
    const n = 1024;
    const re = new Float32Array(n);
    const im = new Float32Array(n);
    for (let i = 0; i < n; i++) re[i] = Math.sin((2 * Math.PI * 32 * i) / n);
    fft(re, im);
    const mags = Array.from({ length: n / 2 }, (_, i) => Math.hypot(re[i]!, im[i]!));
    expect(mags.indexOf(Math.max(...mags))).toBe(32);
  });
});

describe('análise de música', () => {
  it('corrige BPM em dobro/metade mantendo coerentes as batidas e compassos', () => {
    const analysis = analyzeMusic(synth(80, 20, 1000), SR);
    const doubled = correctTempoOctave(analysis, 'double');
    expect(doubled.bpm).toBe(analysis.bpm * 2);
    expect(doubled.beats.length).toBeGreaterThan(analysis.beats.length * 1.8);
    expect(doubled.downbeats).toEqual(analysis.downbeats);
    const halved = correctTempoOctave(analysis, 'half');
    expect(halved.bpm).toBe(analysis.bpm / 2);
    expect(halved.beats.length).toBe(Math.ceil(analysis.beats.length / 2));
    expect(halved.downbeats.length).toBe(Math.ceil(analysis.downbeats.length / 2));
    expect(() => correctTempoOctave({ ...analysis, bpm: 200 }, 'double')).toThrow(RangeError);
  });

  it('reconstrói batidas e compassos pelo BPM e pela fase informados manualmente', () => {
    const analysis = analyzeMusic(synth(80, 10, 1000), SR);
    const corrected = setManualTempo(analysis, 120, 0.25);
    expect(corrected.bpm).toBe(120);
    expect(corrected.beats[0]).toBeCloseTo(0.25);
    expect(corrected.beats[1]! - corrected.beats[0]!).toBeCloseTo(0.5);
    expect(corrected.downbeats[1]! - corrected.downbeats[0]!).toBeCloseTo(2);
    expect(corrected.bpmConfidence).toBe(1);
    expect(() => setManualTempo(analysis, 0, 0)).toThrow(RangeError);
    expect(() => setManualTempo(analysis, 120, analysis.durationS)).toThrow(RangeError);
  });

  for (const bpm of [90, 128, 150, 174]) {
    it(`BPM ${bpm}`, () => {
      const a = analyzeMusic(synth(bpm, 40, 1000), SR);
      expect(Math.abs(a.bpm - bpm)).toBeLessThan(bpm * 0.02);
    });
  }

  it('completa a grade antes da primeira batida quando a música começa com silêncio', () => {
    const source = synth(120, 30, 1000, 0.25);
    const padded = new Float32Array(source.length + 2 * SR);
    padded.set(source, 2 * SR);
    const analysis = analyzeMusic(padded, SR);

    expect(analysis.beats[0]).toBeGreaterThanOrEqual(0);
    expect(analysis.beats[0]).toBeLessThan(0.5);
    expect(analysis.beats.some((beat) => Math.abs(beat - 2.25) < 0.03)).toBe(true);
    const intervals = analysis.beats.slice(1, 8).map((beat, index) => beat - analysis.beats[index]!);
    expect(intervals.every((interval) => Math.abs(interval - 0.5) < 0.04)).toBe(true);
  });

  it('batidas no lugar certo e compassos de 4', () => {
    const bpm = 120;
    const a = analyzeMusic(synth(bpm, 30, 1000, 0.25), SR);
    // cada batida detectada perto de 0,25 + k*0,5
    const errs = a.beats.slice(2, -2).map((t) => Math.abs(((t - 0.25 + 0.25) % 0.5) - 0.25));
    expect(Math.max(...errs)).toBeLessThan(0.05);
    expect(a.beats.length).toBeGreaterThan(55);
    expect(a.downbeats.length).toBeGreaterThan(12);
    const gaps = a.downbeats.slice(1).map((t, i) => t - a.downbeats[i]!);
    expect(Math.abs(gaps[5]! - 2)).toBeLessThan(0.06);
  });

  it('sincronia fina: batida detectada a menos de 8 ms do golpe real, sem viés (era −24 ms)', () => {
    for (const bpm of [90, 128, 174]) {
      for (const off of [0, 0.13, 0.31]) {
        const per = 60 / bpm;
        const a = analyzeMusic(synth(bpm, 40, 1000, off), SR);
        const errs = a.beats.slice(3, -3).map((t) => t - (off + Math.round((t - off) / per) * per));
        const bias = errs.reduce((x, y) => x + y, 0) / errs.length;
        expect(Math.abs(bias), `viés a ${bpm} BPM, início ${off}`).toBeLessThan(0.004);
        expect(Math.max(...errs.map(Math.abs)), `pior erro a ${bpm} BPM`).toBeLessThan(0.008);
      }
    }
  });

  it('drop fora da grade de 4 compassos: achado e no primeiro golpe forte (antes: perdido ou 1-2 s atrasado)', () => {
    for (const [bpm, dropAt, off] of [[128, 32.3, 0], [128, 30, 0.2], [120, 28, 0.1], [140, 26.5, 0], [100, 19.2, 0], [128, 35, 0.3]] as const) {
      const per = 60 / bpm;
      const a = analyzeMusic(synth(bpm, 70, dropAt, off), SR);
      // primeira batida já forte: a primeira do sintetizador com início >= dropAt
      const firstLoud = off + Math.ceil((dropAt - off) / per - 1e-9) * per;
      expect(a.drops.length, `${bpm} BPM, drop ${dropAt}`).toBeGreaterThan(0);
      expect(Math.abs(a.drops[0]! - firstLoud), `${bpm} BPM, drop ${dropAt}: achou ${a.drops[0]}`).toBeLessThan(0.05);
      expect(a.sections.some((x) => x.label === 'drop' && Math.abs(x.startS - firstLoud) < 0.05)).toBe(true);
    }
  });

  it('acha o drop e dá nome às seções', () => {
    const bpm = 128;
    const period = 60 / bpm;
    const dropS = 32 * period; // compasso 9 (15 s)
    const a = analyzeMusic(synth(bpm, 45, dropS), SR);
    expect(a.drops.length).toBeGreaterThan(0);
    expect(Math.abs(a.drops[0]! - dropS)).toBeLessThan(period * 4 + 0.1);
    expect(a.sections[0]!.label).toBe('intro');
    expect(a.sections.some((s) => s.label === 'drop' || s.label === 'refrão')).toBe(true);
    const after = a.energy.slice(Math.ceil((dropS + 2) / a.energyStepS));
    const before = a.energy.slice(4, Math.floor((dropS - 1) / a.energyStepS));
    expect(Math.min(...after)).toBeGreaterThan(Math.max(...before) - 0.05);
    expect(a.intensity).toBeGreaterThan(0);
  });

  it('produz eventos temporais com suporte explícito e bandas espectrais', () => {
    const a = analyzeMusic(synth(120, 45, 24), SR);
    const onsets = a.events!.filter((event) => event.type === 'onset');
    const impacts = a.events!.filter((event) => event.type === 'impact');
    const drop = a.events!.find((event) => event.type === 'drop');
    expect(onsets.length).toBeGreaterThan(20);
    expect(onsets.every((event) => event.confidence >= 0 && event.confidence <= 1 && event.band)).toBe(true);
    expect(impacts.length).toBeGreaterThan(0);
    expect(drop?.atS).toBeCloseTo(a.drops[0]!, 1);
    expect(a.events!.some((event) => event.type === 'section-change')).toBe(true);
  });

  it('marca pausas longas, sem confundir uma subida abrupta com crescimento gradual', () => {
    const silence = analyzeMusic(new Float32Array(SR * 6), SR);
    expect(silence.events!.some((event) => event.type === 'pause' && (event.durationS ?? 0) >= 5)).toBe(true);
    const abruptDrop = analyzeMusic(synth(120, 45, 24), SR);
    expect(abruptDrop.events!.some((event) => event.type === 'growth' && event.atS > 18 && event.atS < 24)).toBe(false);

    const ramp = new Float32Array(SR * 16);
    for (let i = 0; i < ramp.length; i++) {
      const time = i / SR;
      const amplitude = time < 8 ? 0.02 + time * 0.07 : 0.58;
      ramp[i] = amplitude * (Math.sin(2 * Math.PI * 220 * time) + 0.2 * Math.sin(2 * Math.PI * 330 * time));
    }
    const gradualBuild = analyzeMusic(ramp, SR);
    expect(gradualBuild.events!.some((event) => event.type === 'growth' && event.atS < 8 && (event.durationS ?? 0) >= 3)).toBe(true);
  });

  it('detecta mudança de densidade entre pulsos lentos e rápidos', () => {
    const slow = synth(80, 8, 99);
    const fast = synth(160, 8, 99);
    const combined = new Float32Array(slow.length + fast.length);
    combined.set(slow);
    combined.set(fast, slow.length);
    const analysis = analyzeMusic(combined, SR);
    expect(analysis.events!.some((event) => event.type === 'rhythm-change' && event.direction === 'faster' && event.atS >= 6 && event.atS <= 10)).toBe(true);
  });

  it('silêncio não quebra', () => {
    const a = analyzeMusic(new Float32Array(SR * 5), SR);
    expect(a.durationS).toBeCloseTo(5);
    expect(Number.isFinite(a.bpm)).toBe(true);
  });

  it('detecta andamento variável (100→140 BPM) acompanhando as batidas reais', () => {
    const durS = 24;
    const samples = new Float32Array(SR * durS);
    const expectedBeats: number[] = [];
    let t = 0.2;
    while (t < durS - 0.3) {
      expectedBeats.push(t);
      const frac = t / durS;
      const curBpm = 100 + 40 * frac;
      const start = Math.round(t * SR);
      for (let k = 0; k < Math.round(0.05 * SR) && start + k < samples.length; k++) {
        const env = Math.exp(-k / (0.012 * SR));
        samples[start + k] = (samples[start + k] ?? 0) + 0.8 * env * Math.sin((2 * Math.PI * 110 * k) / SR);
      }
      t += 60 / curBpm;
    }
    const a = analyzeMusic(samples, SR);
    expect(a.tempoVariable).toBe(true);
    const errors = expectedBeats.slice(2, -2).map((bt) => Math.min(...a.beats.map((b) => Math.abs(b - bt))));
    const meanErr = errors.reduce((acc, e) => acc + e, 0) / errors.length;
    expect(meanErr).toBeLessThan(0.045);
  });

  it('detecta compasso 3/4 em valsa sintética acentuada a cada 3 batidas', () => {
    const durS = 18;
    const bpm = 120;
    const period = 60 / bpm;
    const samples = new Float32Array(SR * durS);
    for (let idx = 0; idx * period < durS - 0.2; idx++) {
      const start = Math.round((idx * period + 0.1) * SR);
      const accent = idx % 3 === 0 ? 1.0 : 0.28;
      for (let k = 0; k < Math.round(0.05 * SR) && start + k < samples.length; k++) {
        const env = Math.exp(-k / (0.012 * SR));
        samples[start + k] = (samples[start + k] ?? 0) + accent * env * Math.sin((2 * Math.PI * 120 * k) / SR);
      }
    }
    const a = analyzeMusic(samples, SR);
    expect(a.meter).toBe(3);
  });
});

describe('fase das batidas e drop em arranjos reais', () => {
  /**
   * Intro esparsa (bumbo só no tempo 1, chimbal no contratempo), verso com bumbo/caixa,
   * subida com caixa acelerando + riser de ruído, e drop com bumbo em todo tempo + baixo.
   */
  function arrangement(bpm: number, lead: number) {
    const per = 60 / bpm;
    const bars = { intro: 8, verse: 8, build: 4, drop: 8 };
    const total = lead + (bars.intro + bars.verse + bars.build + bars.drop) * 4 * per + 1;
    const out = new Float32Array(Math.round(total * SR));
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
    const add = (t: number, len: number, f: (i: number) => number) => {
      const i0 = Math.round(t * SR);
      for (let i = 0; i < len * SR && i0 + i < out.length; i++) out[i0 + i]! += f(i);
    };
    const kick = (t: number, g: number) => add(t, 0.3, (i) => g * Math.sin(2 * Math.PI * (50 + 90 * Math.exp(-i / SR * 30)) * (i / SR)) * Math.exp(-i / SR * 9));
    const snare = (t: number, g: number) => add(t, 0.15, (i) => g * (0.7 * rnd() + 0.3 * Math.sin(2 * Math.PI * 190 * i / SR)) * Math.exp(-i / SR * 22));
    // chimbal de verdade é agudo: ruído diferenciado (passa-altas), quase sem grave
    let prev = 0;
    const hat = (t: number, g: number) => add(t, 0.04, (i) => {
      const n = rnd();
      const v = n - prev;
      prev = n;
      return g * 0.5 * v * Math.exp(-i / SR * 80);
    });
    const beats: number[] = [];
    let t = lead;
    for (let b = 0; b < bars.intro; b++, t += 4 * per) for (let k = 0; k < 4; k++) {
      beats.push(t + k * per);
      if (k === 0) kick(t, 0.3);
      hat(t + k * per + per / 2, 0.3);
    }
    for (let b = 0; b < bars.verse; b++, t += 4 * per) for (let k = 0; k < 4; k++) {
      beats.push(t + k * per);
      if (k % 2 === 0) kick(t + k * per, 0.7); else snare(t + k * per, 0.55);
      hat(t + k * per + per / 2, 0.4);
    }
    const buildStart = t;
    for (let b = 0; b < bars.build; b++, t += 4 * per) for (let k = 0; k < 4; k++) {
      beats.push(t + k * per);
      kick(t + k * per, 0.6);
      const div = [1, 2, 4, 8][b]!;
      for (let d = 0; d < div; d++) snare(t + k * per + (d * per) / div, 0.25 + (0.5 * (b * 4 + k)) / 16);
    }
    add(buildStart, t - buildStart, (i) => rnd() * Math.pow((0.35 * i) / ((t - buildStart) * SR), 2));
    const drop = t;
    for (let b = 0; b < bars.drop; b++, t += 4 * per) for (let k = 0; k < 4; k++) {
      beats.push(t + k * per);
      kick(t + k * per, 1);
      if (k % 2 === 1) snare(t + k * per, 0.8);
      hat(t + k * per + per / 2, 0.5);
      if (k === 0) add(t, per, (i) => 0.25 * Math.sin(2 * Math.PI * 55 * i / SR) * Math.exp(-i / SR * 3));
    }
    let peak = 0;
    for (const v of out) peak = Math.max(peak, Math.abs(v));
    for (let i = 0; i < out.length; i++) out[i]! /= peak * 1.1;
    return { samples: out, beats, drop, per };
  }

  for (const [bpm, lead] of [[140, 0.37], [100, 1.1]] as const) {
    it(`${bpm} BPM: intro esparsa não trava no contratempo e o drop cai na entrada do grave`, () => {
      const { samples, beats, drop, per } = arrangement(bpm, lead);
      const a = analyzeMusic(samples, SR);
      const err = (x: number) => Math.min(...beats.map((b) => Math.abs(b - x)));
      const intro = a.beats.filter((x) => x >= lead + per && x < lead + 8 * 4 * per - per);
      expect(intro.length).toBeGreaterThan(20);
      // antes: toda a intro saía ~meio tempo fora (no chimbal)
      expect(intro.filter((x) => err(x) > 0.06).length).toBeLessThanOrEqual(2);
      // antes: o drop saía 1–5 batidas adiantado (no meio da subida)
      expect(a.drops.some((d) => Math.abs(d - drop) < 0.06), `drops ${a.drops} real ${drop}`).toBe(true);
      // tempos fortes no drop batem com o início de compasso real
      const dropDownbeats = a.downbeats.filter((d) => d >= drop - 0.05 && d < drop + 8 * per);
      expect(dropDownbeats.length).toBeGreaterThan(0);
      for (const d of dropDownbeats) {
        const bar = (d - drop) / (4 * per);
        expect(Math.abs(bar - Math.round(bar))).toBeLessThan(0.05);
      }
    });
  }
});
