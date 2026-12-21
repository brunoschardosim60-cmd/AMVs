import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { NodeRunner } from '@amv/media/src/node';
import type { RunOptions, Tool } from '@amv/media';
import { scanBurnedSubtitles } from '../src/index.js';

let dir = '';
let video = '';
const ffmpeg = process.env.AMV_FFMPEG ?? 'ffmpeg';
beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), 'amv-hardsub-'));
  video = join(dir, 'ep.mp4');
  // 8 s: imagem em movimento com uma faixa clara no rodapé (como uma legenda gravada)
  execFileSync(ffmpeg, ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc2=s=640x360:r=24:d=8',
    '-vf', 'drawbox=x=160:y=300:w=320:h=24:color=white:t=fill', '-pix_fmt', 'yuv420p', video]);
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe('legenda gravada lida por arquivo temporário', () => {
  it('dá o mesmo resultado da saída padrão, sem passar os quadros pela saída padrão e sem sobrar arquivo', async () => {
    const node = new NodeRunner();
    let stdoutBytes = 0;
    const counting = {
      run: (tool: Tool, args: string[], options: RunOptions = {}) => node.run(tool, args, {
        ...options,
        ...(options.onStdoutBytes ? { onStdoutBytes: (b: Uint8Array) => { stdoutBytes += b.length; options.onStdoutBytes!(b); } } : {}),
        ...(options.onStdout ? { onStdout: (t: string) => { stdoutBytes += t.length; options.onStdout!(t); } } : {}),
      }),
    };
    const viaStdout = await scanBurnedSubtitles(node, video, 8, []);
    const path = join(dir, 'quadros-1-legenda.raw');
    const progress: number[] = [];
    const viaFile = await scanBurnedSubtitles(counting, video, 8, [], undefined, (f) => progress.push(f), {
      path,
      read: async (p) => new Uint8Array(readFileSync(p)),
      remove: async (p) => unlinkSync(p),
    });
    expect(viaFile).toEqual(viaStdout);
    expect(existsSync(path)).toBe(false);
    // pela saída padrão só vem o "-progress" (texto curto), nunca os ~2 MB de faixa da imagem
    expect(stdoutBytes).toBeLessThan(20_000);
    expect(progress.at(-1)).toBeGreaterThan(0.8);
  });
});

describe('áudio lido por arquivo temporário', () => {
  it('dá o mesmo PCM da saída padrão, com progresso e sem sobrar arquivo', async () => {
    const { decodePcm } = await import('../src/index.js');
    const audio = join(dir, 'tom.m4a');
    execFileSync(ffmpeg, ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'sine=f=440:d=5', '-c:a', 'aac', audio]);
    const node = new NodeRunner();
    const viaStdout = await decodePcm(node, audio, 16000);
    const path = join(dir, 'quadros-1-audio.f32');
    const seen: number[] = [];
    const viaFile = await decodePcm(node, audio, 16000, undefined, null, (s) => seen.push(s), {
      path,
      read: async (p) => new Uint8Array(readFileSync(p)),
      remove: async (p) => unlinkSync(p),
    });
    expect(viaFile.length).toBe(viaStdout.length);
    expect(viaFile.length).toBeGreaterThan(16000 * 4.5);
    let maxDiff = 0;
    for (let i = 0; i < viaFile.length; i += 97) maxDiff = Math.max(maxDiff, Math.abs(viaFile[i]! - viaStdout[i]!));
    expect(maxDiff).toBeLessThan(1e-6);
    expect(existsSync(path)).toBe(false);
    expect(seen.length).toBeGreaterThan(0);
  });
});
