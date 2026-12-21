import { beforeEach, describe, expect, it, vi } from 'vitest';

// Plugin de processos simulado: registra os argumentos e "grava" o arquivo de saída pedido.
const spawned: { tool: string; args: string[]; options: unknown }[] = [];
const files = new Map<string, Uint8Array>();
const removed: string[] = [];
let output = new Uint8Array(0);
let stdoutEvents = 0;

vi.mock('@tauri-apps/plugin-shell', () => ({
  Command: {
    sidecar: (tool: string, args: string[], options?: unknown) => {
      spawned.push({ tool, args, options });
      const handlers: Record<string, (payload: any) => void> = {};
      const stdout: Record<string, (data: unknown) => void> = {};
      return {
        stdout: { on: (ev: string, fn: (data: unknown) => void) => void (stdout[ev] = fn) },
        stderr: { on: () => undefined },
        on: (ev: string, fn: (payload: any) => void) => void (handlers[ev] = fn),
        spawn: async () => {
          const last = args.at(-1)!;
          queueMicrotask(() => {
            if (last === 'pipe:1') {
              // saída padrão: um evento por pedacinho (é isso que deixava o app lento)
              for (let o = 0; o < output.length; o += 1024) {
                stdoutEvents++;
                stdout.data?.(output.subarray(o, o + 1024));
              }
            } else {
              files.set(last, output);
              stdout.data?.('out_time_us=1000000');
            }
            handlers.close?.({ code: 0 });
          });
          return { kill: async () => undefined };
        },
      };
    },
  },
}));
vi.mock('@tauri-apps/plugin-fs', () => ({
  mkdir: async () => undefined,
  readFile: async (p: string) => {
    const f = files.get(p);
    if (!f) throw new Error('não existe');
    return f;
  },
  remove: async (p: string) => {
    removed.push(p);
    files.delete(p);
  },
  exists: async (p: string) => files.has(p),
}));
vi.mock('@tauri-apps/api/path', () => ({ appCacheDir: async () => 'C:\\Cache', appDataDir: async () => 'C:\\Dados' }));
vi.mock('@tauri-apps/api/core', () => ({ convertFileSrc: (p: string) => p, invoke: async () => undefined }));
vi.mock('@tauri-apps/plugin-http', () => ({ fetch: async () => new Response('') }));
vi.mock('@tauri-apps/plugin-dialog', () => ({ ask: async () => true, open: async () => null, save: async () => null }));
vi.mock('@tauri-apps/plugin-opener', () => ({ openPath: async () => undefined, revealItemInDir: async () => undefined }));

const { createTauriPlatform } = await import('./tauri');

beforeEach(() => {
  spawned.length = 0;
  files.clear();
  removed.length = 0;
  stdoutEvents = 0;
  output = Uint8Array.from({ length: 300_000 }, (_, i) => i % 251);
});

describe('saída binária do FFmpeg no app instalado', () => {
  it('vai para um arquivo temporário, chega inteira em pedaços grandes e o arquivo é apagado', async () => {
    const runner = createTauriPlatform().runner;
    const got: Uint8Array[] = [];
    const r = await runner.run('ffmpeg', ['-i', 'C:\\ep.mkv', '-f', 'f32le', 'pipe:1'], { onStdoutBytes: (b) => got.push(b.slice()) });
    expect(r.code).toBe(0);
    expect(spawned).toHaveLength(1);
    const args = spawned[0]!.args;
    expect(args.at(-1)).toMatch(/saidas-temporarias.*\.bin$/);
    expect(args.at(-2)).toBe('-y');
    expect(args).not.toContain('pipe:1');
    expect(stdoutEvents).toBe(0);
    const total = got.reduce((a, b) => a + b.length, 0);
    expect(total).toBe(output.length);
    expect(got[0]![1234]).toBe(output[1234]);
    expect(removed).toContain(args.at(-1));
  });

  it('texto (progresso, ffprobe) continua pela saída padrão', async () => {
    const runner = createTauriPlatform().runner;
    await runner.run('ffmpeg', ['-progress', 'pipe:1', '-i', 'a.mkv', '-f', 'null', '-'], { onStdout: () => undefined });
    expect(spawned[0]!.args.at(-1)).toBe('-');
  });
});
