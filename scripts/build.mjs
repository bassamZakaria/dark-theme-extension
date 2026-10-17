import { build } from 'esbuild';
import { cp, mkdir, rm } from 'node:fs/promises';
import { generateIcons } from './icons.mjs';

const outdir = 'dist';
const watch = process.argv.includes('--watch');

await rm(outdir, { recursive: true, force: true });
await mkdir(`${outdir}/icons`, { recursive: true });

await build({
  entryPoints: {
    content: 'src/content/index.ts',
    'main-world': 'src/content/main-world.ts',
    background: 'src/background/index.ts',
    popup: 'src/popup/popup.ts',
  },
  outdir,
  bundle: true,
  format: 'iife',
  target: 'chrome120',
  minify: !watch,
  legalComments: 'none',
  logLevel: 'info',
});

await cp('static/manifest.json', `${outdir}/manifest.json`);
await cp('src/popup/popup.html', `${outdir}/popup.html`);
await cp('src/popup/popup.css', `${outdir}/popup.css`);
await generateIcons(`${outdir}/icons`);
