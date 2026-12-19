import { describe, expect, it } from 'vitest';
import { headBandFromAlpha, textYAvoidingHead } from './textPlacement';

/** Máscara RGBA com o personagem ocupando as linhas [y0, y1) e colunas [x0, x1). */
function mask(w: number, h: number, y0: number, y1: number, x0 = 0, x1 = w): Uint8ClampedArray {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) data[(y * w + x) * 4 + 3] = 255;
  return data;
}

describe('letra longe do rosto', () => {
  it('acha a cabeça no topo da silhueta (close: metade de cima)', () => {
    const close = headBandFromAlpha(mask(100, 100, 5, 100, 20, 80), 100, 100)!;
    expect(close.top).toBeCloseTo(0.05, 2);
    expect(close.bottom).toBeGreaterThan(0.5);
    const wide = headBandFromAlpha(mask(100, 100, 40, 90, 45, 55), 100, 100)!;
    expect(wide.top).toBeCloseTo(0.4, 2);
    expect(wide.bottom).toBeLessThan(0.6);
    expect(headBandFromAlpha(mask(100, 100, 0, 1, 0, 10), 100, 100)).toBeNull();
  });

  it('tira o texto de cima do rosto, preferindo o lugar livre mais perto', () => {
    const H = 1080;
    // rosto no meio da tela; texto no centro → desce para baixo do rosto
    expect(textYAvoidingHead(0, 40, { top: 300, bottom: 620 }, H)).toBeGreaterThan(620 + 40 - H / 2);
    // rosto no alto; texto no centro já está livre
    expect(textYAvoidingHead(0, 40, { top: 80, bottom: 360 }, H)).toBeNull();
    // rosto embaixo; texto no centro → sobe
    const up = textYAvoidingHead(0, 40, { top: 480, bottom: 900 }, H)!;
    expect(H / 2 + up + 40).toBeLessThan(480);
    // rosto ocupando a tela inteira: terço de baixo (queixo), nunca os olhos
    expect(textYAvoidingHead(0, 40, { top: 0, bottom: 1080 }, H)).toBe(Math.round(H * 0.78 - H / 2));
  });
});
