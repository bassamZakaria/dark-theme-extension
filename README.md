# Dusk — Dark Theme

A Chrome extension that turns bright websites dark without making them ugly, and without sending anything anywhere.

## Why it looks better than "invert" extensions

Dusk doesn't flip the whole page with a filter. It reads the page's own styles and recolors them:

- **Backgrounds** go dark and **text** goes light, keeping each color's hue. A blue button stays blue, and red error text stays red.
- **Images, videos, logos and photos are not touched.**
- **Sites that are already dark are detected** and left alone. You can still force Dusk on them.
- It handles modern sites: CSS variables, Tailwind-style color channels, styles added at runtime (React and other CSS-in-JS apps), shadow DOM, iframes, inline styles and old `bgcolor` tables.
- A dark background is in place before the page paints, so there's no white flash.

## Eye comfort controls

Click the toolbar icon to get:

- On/off everywhere, and on/off for the current site.
- **Brightness**, **Contrast** and **Warmth** sliders. Warmth adds a sepia tint for night reading. The sliders only change the recolored page colors, never your images.
- The **Alt+Shift+D** shortcut toggles the current site. You can change it at `chrome://extensions/shortcuts`.

## Install (unpacked)

```bash
npm install
```

```bash
npm run build
```

Then open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked**, and choose the `dist` folder. After pulling changes, run `npm run build` again and click the reload icon on the extension card.

## Privacy

- No analytics, no accounts, no remote code, and no network requests of its own.
- Settings live only in this browser (`chrome.storage.local`).
- **One kind of request:** when a page uses a stylesheet from another domain (a CDN, for example), Chrome won't let the extension read its rules directly. Dusk then downloads that same stylesheet file again in the background so it can recolor it. That download is guarded so a page can't use it to snoop:
  - It only happens for `<link>` stylesheets. It skips any the page failed to load, and never fetches one the page's own security policy (CSP) blocked. Stylesheets pulled in through cross-domain `@import` are skipped.
  - It sends no cookies or referrer and doesn't follow redirects.
  - It accepts only `text/css`, capped at 5 MB, with no shared cache between sites.
  - It is limited to 4 at a time and 100 per frame.
  - The recolored copy keeps only colors from that file, never its image or font links. So it can't make your browser request anything new.
  - It never fetches from your local network (localhost, `192.168.x.x`, `*.local`, …) unless the page you're on is itself on your local network. The check works on addresses and names, so a public domain name that secretly points at a local address isn't caught.

### Permissions

| Permission | Why |
| --- | --- |
| `storage` | Saves your on/off choices, per-site choices and slider values. |
| Access to all sites (`<all_urls>`) | Needed to recolor any page you visit, and to re-download a page's cross-domain stylesheets (see above). |

## Development

| Command | What it does |
| --- | --- |
| `npm run build` | Bundles the extension into `dist/`. |
| `npm test` | Unit tests for color parsing, mapping and CSS value rewriting. |
| `npm run typecheck` | TypeScript check. |
| `npm run e2e` | Loads the extension into Playwright's Chromium and checks fixture pages (light, already-dark, late-rendering SPA, cross-origin CSS, closed shadow DOM, iframe). Screenshots go to `e2e-output/`. Add `-- --real` to also screenshot a few real sites. |

The e2e run needs Playwright's Chromium once: `npx playwright install chromium`. Branded Google Chrome no longer allows loading extensions from the command line.

## Known limits

- Dark logos drawn as images (black-on-transparent PNG/SVG) can be hard to see on a dark page, because images are never altered.
- `<canvas>`-drawn content (charts, maps, some editors) isn't recolored.
- Chrome's own pages (`chrome://…`, the Web Store) can't be changed by any extension.
- Tabs that were open before you installed or updated Dusk need a reload. The popup offers a **Reload page** button.
- A site whose CSS puts styles in an anonymous `@layer { … }` block may cascade slightly differently.
- A determined site can tell that a dark-mode extension is running, because the page's stylesheet functions are wrapped. No data is exposed by this.
