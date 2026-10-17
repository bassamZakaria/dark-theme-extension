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
- **One kind of request:** when a page uses a stylesheet from another domain (a CDN, for example), Chrome won't let the extension read its rules directly. Dusk then downloads that same stylesheet file again in the background so it can recolor it. The download sends no cookies or referrer, accepts only `text/css` responses, is capped at 5 MB, and goes only to the stylesheet addresses the page itself already loads.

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
