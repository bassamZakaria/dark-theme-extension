import type { Rgba } from './color';
import type { ColorResolver } from './transform';

export const createCanvasResolver = (): ColorResolver => {
  const cache = new Map<string, Rgba | null>();
  let context: OffscreenCanvasRenderingContext2D | null = null;
  return (token) => {
    const cached = cache.get(token);
    if (cached !== undefined) return cached;
    let result: Rgba | null = null;
    if (CSS.supports('color', token)) {
      context ??= new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true });
      if (context) {
        context.clearRect(0, 0, 1, 1);
        context.fillStyle = token;
        context.fillRect(0, 0, 1, 1);
        const [r = 0, g = 0, b = 0, a = 0] = context.getImageData(0, 0, 1, 1).data;
        result = { r, g, b, a: a / 255 };
      }
    }
    cache.set(token, result);
    return result;
  };
};
