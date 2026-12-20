import { describe, expect, it } from 'vitest';
import { createProject, type Clip, type Command } from '@amv/project';
import type { ProcessRunner } from '@amv/media';
import { dropFrozenSlowMotion, slowSourceWindow } from './slowMotionCheck';

const S = 1_000_000;

function rampClip(): Clip {
  return ({
    id: 'c1', trackId: 'v1', assetId: 'a1', timelineStartUs: 0, durationUs: 800_000,
    sourceInUs: 10 * S, sourceOutUs: 10 * S + 560_000, speed: 1,
    transform: { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1, crop: { left: 0, top: 0, right: 0, bottom: 0 } },
    audio: { gainDb: 0, fadeInUs: 0, fadeOutUs: 0, pitchSemitones: 0 },
    effects: [],
    keyframes: {
      speed: [
        { atUs: 0, value: 0.45, easing: 'linear' },
        { atUs: 440_000, value: 0.45, easing: 'linear' },
        { atUs: 800_000, value: 1.5, easing: 'ease-in-out' },
      ],
    },
    origin: 'ai',
    reason: 'Refrão — câmera lenta no golpe e saída acelerada (rampa de velocidade)',
  } as unknown) as Clip;
}

function setup() {
  const project = createProject({ name: 't' });
  project.assets.push({ id: 'a1', path: '/ep.mkv' } as never);
  return project;
}

const runner = (stderr: string, calls: string[][]): ProcessRunner => ({
  run: async (_tool, args) => {
    calls.push(args);
    return { code: 0, stdout: '', stderr };
  },
});

describe('câmera lenta conferida nos quadros', () => {
  it('acha o trecho de origem mostrado em câmera lenta', () => {
    const win = slowSourceWindow(rampClip());
    expect(win).not.toBeNull();
    expect(win![0]).toBeCloseTo(10, 2);
    expect(win![1]).toBeGreaterThan(10.15);
    expect(win![1]).toBeLessThan(10.35);
  });

  it('desenho parado no trecho lento: tira a câmera lenta e põe empurrão de câmera', async () => {
    const calls: string[][] = [];
    const cmds: Command[] = [{ type: 'clip.add', clip: rampClip() }];
    const out = await dropFrozenSlowMotion(runner('[freezedetect] lavfi.freezedetect.freeze_start: 10.0', calls), setup(), cmds);
    expect(out.removed).toBe(1);
    const clip = (out.commands[0] as Extract<Command, { type: 'clip.add' }>).clip;
    expect(clip.keyframes.speed).toBeUndefined();
    expect(clip.speed).toBeCloseTo(0.7, 2);
    expect(clip.sourceOutUs - clip.sourceInUs).toBe(560_000);
    expect(clip.keyframes['transform.scale']?.length).toBe(2);
    expect(clip.reason).toMatch(/sem câmera lenta/);
    expect(calls[0]).toContain('/ep.mkv');
  });

  it('com movimento de verdade, a rampa fica', async () => {
    const calls: string[][] = [];
    const out = await dropFrozenSlowMotion(runner('', calls), setup(), [{ type: 'clip.add', clip: rampClip() }]);
    expect(out.removed).toBe(0);
    expect((out.commands[0] as Extract<Command, { type: 'clip.add' }>).clip.keyframes.speed?.length).toBe(3);
  });
});
