import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { extname, join, resolve } from 'node:path';
import { PNG } from 'pngjs';

const EXTENSION = resolve('dist');
const OUT = resolve('e2e-output');
const TYPES = { '.html': 'text/html', '.css': 'text/css' };
const realSites = process.argv.includes('--real');

const requestLog = [];
const extensionFetches = [];
const serve = (dir, port) =>
  new Promise((done) => {
    const server = createServer(async (req, res) => {
      requestLog.push(`${port}${new URL(req.url, 'http://x').pathname}`);
      if (req.headers['sec-fetch-dest'] === 'empty') extensionFetches.push(`${port}${new URL(req.url, 'http://x').pathname}`);
      if (process.env.E2E_DEBUG) console.log(port, req.url, req.headers["sec-fetch-dest"], req.headers["sec-fetch-mode"], req.headers.origin);
      try {
        const path = join(dir, new URL(req.url, 'http://x').pathname);
        const body = await readFile(path);
        res.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream' });
        res.end(body);
      } catch {
        res.writeHead(404).end();
      }
    });
    server.listen(port, '127.0.0.1', () => done(server));
  });

const luminance = ([r, g, b]) => {
  const lin = (c) => ((c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
};

const results = [];
const check = (name, pass, detail = '') => {
  results.push({ name, pass, detail });
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
};

const pixelAt = async (page, x, y) => {
  const shot = PNG.sync.read(await page.screenshot({ clip: { x, y, width: 1, height: 1 } }));
  return [shot.data[0], shot.data[1], shot.data[2]];
};

const elementPixel = async (page, selector, dx = 4, dy = 4) => {
  const box = await page.locator(selector).first().boundingBox();
  return pixelAt(page, Math.round(box.x + dx), Math.round(box.y + dy));
};

const computed = (page, selector, prop) =>
  page.evaluate(([s, p]) => getComputedStyle(document.querySelector(s))[p], [selector, prop]);

const parseRgb = (value) => value.match(/[\d.]+/g).slice(0, 3).map(Number);

const sites = [await serve(resolve('fixtures/site'), 8701), await serve(resolve('fixtures/cdn'), 8702)];
await mkdir(OUT, { recursive: true });

const context = await chromium.launchPersistentContext('', {
  channel: 'chromium',
  headless: true,
  viewport: { width: 1280, height: 900 },
  args: [`--disable-extensions-except=${EXTENSION}`, `--load-extension=${EXTENSION}`],
});
let [worker] = context.serviceWorkers();
worker ??= await context.waitForEvent('serviceworker');
const extensionId = worker.url().split('/')[2];
const setSettings = (patch) =>
  worker.evaluate(async (p) => {
    const { settings } = await chrome.storage.local.get('settings');
    await chrome.storage.local.set({ settings: { ...settings, ...p } });
  }, patch);

const page = await context.newPage();
await page.goto('http://127.0.0.1:8701/light.html');
await page.waitForLoadState('load');
await page.waitForTimeout(800);
await page.screenshot({ path: join(OUT, 'light.png'), fullPage: true });

const bodyBg = luminance(parseRgb(await computed(page, 'body', 'backgroundColor')));
check('page background is dark', bodyBg < 0.03, `L=${bodyBg.toFixed(3)}`);

const targets = ['#card', '#tw', '#xo', '#cssjs', '#inline', '#legacy', '#media'];
for (const selector of targets) {
  const bg = luminance(await elementPixel(page, selector));
  const fg = luminance(parseRgb(await computed(page, selector === '#legacy' ? '#font' : selector, 'color')));
  check(`${selector} dark background + light text`, bg < 0.05 && fg > 0.45, `bg=${bg.toFixed(3)} text=${fg.toFixed(3)}`);
}

const linkL = luminance(parseRgb(await computed(page, '#link', 'color')));
check('link stays readable', linkL > 0.3, `L=${linkL.toFixed(3)}`);
const btn = parseRgb(await computed(page, '#btn', 'backgroundColor'));
check('button keeps its blue hue', btn[2] > btn[0] && btn[2] > btn[1], `rgb=${btn}`);
const tint = await computed(page, '#tint', 'backgroundColor');
check('faint black tint becomes faint light tint', /rgba\((2\d\d), \1, \1, 0\.05\)/.test(tint), tint);

const widgetBg = luminance(await elementPixel(page, '#widget', 20, 10));
check('closed shadow DOM content is dark', widgetBg < 0.05, `bg=${widgetBg.toFixed(3)}`);

const photo = await elementPixel(page, '#photo', 6, 6);
check('images are untouched', photo[0] > 240 && photo[1] > 190 && photo[2] < 30, `rgb=${photo}`);
check('no filter on html', (await computed(page, 'html', 'filter')) === 'none');

const frame = page.frameLocator('#frame');
const frameBg = await frame.locator('body').evaluate((el) => getComputedStyle(el).backgroundColor);
check('iframe content is dark', luminance(parseRgb(frameBg)) < 0.03, frameBg);

await setSettings({ brightness: 70, warmth: 60 });
await page.waitForTimeout(400);
const warmText = parseRgb(await computed(page, '#card', 'color'));
check('warmth and brightness apply live', warmText[0] > warmText[2] && luminance(warmText) < 0.6, `rgb=${warmText}`);
await page.screenshot({ path: join(OUT, 'light-warm.png') });
await setSettings({ brightness: 100, warmth: 0 });

await setSettings({ sites: { '127.0.0.1': 'off' } });
await page.waitForTimeout(300);
const offBg = parseRgb(await computed(page, 'body', 'backgroundColor'));
const offInline = await computed(page, '#inline', 'backgroundColor');
check('turning a site off restores original colors', offBg.join() === '255,255,255' && offInline === 'rgb(255, 255, 255)', `${offBg} / ${offInline}`);
await setSettings({ sites: {} });
await page.waitForTimeout(300);
const onAgain = luminance(parseRgb(await computed(page, 'body', 'backgroundColor')));
check('turning it back on re-applies', onAgain < 0.03);

const dark = await context.newPage();
await dark.goto('http://127.0.0.1:8701/dark.html');
await dark.waitForLoadState('load');
await dark.waitForTimeout(500);
const chip = await computed(dark, '#chip', 'backgroundColor');
const darkBody = await computed(dark, 'body', 'backgroundColor');
check('already-dark site is left alone', chip === 'rgb(255, 255, 255)' && darkBody === 'rgb(18, 18, 18)', `${darkBody} / chip ${chip}`);
const darkStatus = await worker.evaluate(async () => {
  const [tab] = await chrome.tabs.query({ url: 'http://127.0.0.1:8701/dark.html' });
  return chrome.tabs.sendMessage(tab.id, { type: 'get-status' }, { frameId: 0 });
});
check('already-dark site reports standing-by', darkStatus?.state === 'standing-by', JSON.stringify(darkStatus));
await dark.screenshot({ path: join(OUT, 'dark.png') });

const spa = await context.newPage();
await spa.goto('http://127.0.0.1:8701/spa.html');
await spa.waitForTimeout(900);
const late = luminance(await elementPixel(spa, '#late'));
const lateInline = luminance(parseRgb(await computed(spa, '#late-inline', 'backgroundColor')));
check('late-inserted styles and nodes are dark', late < 0.05 && lateInline < 0.03, `late=${late.toFixed(3)} inline=${lateInline.toFixed(3)}`);
await spa.screenshot({ path: join(OUT, 'spa.png') });

const reg = await context.newPage();
await reg.goto('http://127.0.0.1:8701/regressions.html');
await reg.waitForLoadState('load');
await reg.waitForTimeout(500);
check('shorthand copy does not undo a later border-width override', (await computed(reg, '#sh', 'borderTopWidth')) === '0px');
check('later background-image url survives', (await computed(reg, '#bi', 'backgroundImage')).startsWith('url('));
const vo = await computed(reg, '#vo', 'backgroundColor');
check('variable overridden to transparent stays transparent', vo === 'rgba(0, 0, 0, 0)', vo);
const cc = await reg.evaluate(() => {
  const el = document.querySelector('#cc');
  const style = getComputedStyle(el);
  return [style.borderTopColor, style.color];
});
check('variable overridden to currentColor follows text color', cc[0] === cc[1], cc.join(' vs '));
await reg.evaluate(() => document.querySelector('#wrap').remove());
await reg.evaluate(() => {
  const el = document.createElement('div');
  el.id = 'gone-probe';
  el.className = 'gone';
  el.textContent = 'probe';
  document.body.append(el);
});
await reg.waitForTimeout(300);
const gone = await computed(reg, '#gone-probe', 'backgroundColor');
check('removing a container with a style removes its recolored rules', gone === 'rgba(0, 0, 0, 0)', gone);
await reg.evaluate(() => {
  customElements.define('late-widget', class extends HTMLElement {
    constructor() {
      super();
      this.attachShadow({ mode: 'closed' }).innerHTML = '<style>div{background:#fff;color:#000;height:40px}</style><div>late</div>';
    }
  });
  document.querySelector('#late-host').append(document.createElement('late-widget'));
});
await reg.waitForTimeout(400);
const lateShadow = luminance(await elementPixel(reg, '#late-host', 300, 20));
check('web component created after load is dark', lateShadow < 0.05, `bg=${lateShadow.toFixed(3)}`);
const dsd = luminance(await elementPixel(reg, '#dsd', 400, 15));
check('cross-origin CSS inside a declarative shadow root is dark', dsd < 0.05, `bg=${dsd.toFixed(3)}`);
const missingRequests = requestLog.filter((entry) => entry === '8702/missing.css').length;
check('a stylesheet that failed to load is never re-fetched by the extension', missingRequests === 1, `${missingRequests} requests`);

const csp = await context.newPage();
await csp.goto('http://127.0.0.1:8701/csp.html');
await csp.waitForLoadState('load');
await csp.waitForTimeout(600);
const cspRequests = extensionFetches.filter((entry) => entry === '8702/csp-shadow.css').length;
check('a CSP-blocked shadow-root stylesheet is never fetched, even when an image shares its URL', cspRequests === 0, `${cspRequests} extension requests`);
await csp.goto('http://127.0.0.1:8701/csp-fragment.html');
await csp.waitForLoadState('load');
await csp.waitForTimeout(600);
const fragmentRequests = extensionFetches.filter((entry) => entry === '8702/csp-fragment.css').length;
check('a CSP-blocked stylesheet with a #fragment is never fetched', fragmentRequests === 0, `${fragmentRequests} extension requests`);
await csp.close();

const inlineBefore = parseRgb(await computed(page, '#inline', 'backgroundColor'));
await setSettings({ brightness: 50 });
await page.waitForTimeout(400);
const inlineAfter = parseRgb(await computed(page, '#inline', 'backgroundColor'));
check('inline styles follow tuning changes', inlineAfter.join() !== inlineBefore.join(), `${inlineBefore} -> ${inlineAfter}`);
await setSettings({ brightness: 100 });

const perf = await context.newPage();
await perf.goto('http://127.0.0.1:8701/perf.html');
const perfResult = await perf.evaluate(() => window.__perfDone);
check(
  'CSS-in-JS burst causes no long tasks',
  perfResult.longTaskMs < 150,
  `${Math.round(perfResult.longTaskMs)}ms long tasks, ${Math.round(perfResult.elapsed)}ms for 100 frames of 50 insertRule calls on 20k rules`,
);

const popup = await context.newPage();
await popup.setViewportSize({ width: 300, height: 480 });
await popup.goto(`chrome-extension://${extensionId}/popup.html`);
await popup.waitForTimeout(300);
await popup.screenshot({ path: join(OUT, 'popup.png'), fullPage: true });
const popupErrors = [];
popup.on('pageerror', (e) => popupErrors.push(e.message));
check('popup renders', (await popup.locator('h1').textContent()) === 'Dusk' && popupErrors.length === 0);

if (realSites) {
  for (const [name, url] of [
    ['wikipedia', 'https://en.wikipedia.org/wiki/Dark_mode'],
    ['hackernews', 'https://news.ycombinator.com/'],
    ['mdn', 'https://developer.mozilla.org/en-US/docs/Web/CSS/color'],
    ['github', 'https://github.com/microsoft/playwright'],
    ['bbc', 'https://www.bbc.com/news'],
  ]) {
    const p = await context.newPage();
    try {
      const started = Date.now();
      await p.goto(url, { waitUntil: 'load', timeout: 30000 });
      await p.waitForTimeout(1500);
      await p.screenshot({ path: join(OUT, `real-${name}.png`) });
      const bg = luminance(await pixelAt(p, 640, 450));
      check(`real site ${name} renders dark`, bg < 0.1, `center L=${bg.toFixed(3)} load=${Date.now() - started}ms`);
    } catch (error) {
      check(`real site ${name}`, false, error.message.split('\n')[0]);
    }
    await p.close();
  }
}

await context.close();
sites.forEach((s) => s.close());
const failed = results.filter((r) => !r.pass);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
