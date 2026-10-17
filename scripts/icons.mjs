import { PNG } from 'pngjs';
import { writeFile } from 'node:fs/promises';

const SIZES = [16, 32, 48, 128];
const BACKGROUND = [32, 36, 44];
const MOON = [174, 203, 250];
const SUPERSAMPLE = 4;


const drawIcon = (size) => {
  const png = new PNG({ width: size, height: size });
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let tile = 0;
      let moon = 0;
      for (let sy = 0; sy < SUPERSAMPLE; sy++) {
        for (let sx = 0; sx < SUPERSAMPLE; sx++) {
          const u = (x + (sx + 0.5) / SUPERSAMPLE) / size;
          const v = (y + (sy + 0.5) / SUPERSAMPLE) / size;
          if (Math.hypot(u - 0.5, v - 0.5) <= 0.5) tile++;
          if (Math.hypot(u - 0.5, v - 0.5) <= 0.3 && Math.hypot(u - 0.63, v - 0.4) > 0.24) moon++;
        }
      }
      const samples = SUPERSAMPLE * SUPERSAMPLE;
      const moonShare = moon / samples;
      const index = (y * size + x) * 4;
      for (let c = 0; c < 3; c++) png.data[index + c] = Math.round(BACKGROUND[c] * (1 - moonShare) + MOON[c] * moonShare);
      png.data[index + 3] = Math.round((tile / samples) * 255);
    }
  }
  return PNG.sync.write(png);
};

export const generateIcons = async (dir) => {
  await Promise.all(SIZES.map((size) => writeFile(`${dir}/icon-${size}.png`, drawIcon(size))));
};
