// CLIENT-PWA-1: renders the app icons (public/icons/*.png) from public/favicon.svg with the Chromium that Playwright
// already installs, so no image library is added. Run once after the favicon changes: `node scripts/generate-pwa-icons.mjs`
// (the PNGs are committed). "any" icons show the earth on a transparent background; the maskable one has the earth at 60 %
// on a solid background, inside the safe zone a launcher may crop to a circle or a rounded square.
import { chromium } from '@playwright/test';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const svg = readFileSync(`${root}public/favicon.svg`, 'utf8');
const BACKGROUND = '#f7f7f4'; // --color-surface-0

const icons = [
  { file: 'icon-192.png', size: 192, scale: 1, background: 'transparent' },
  { file: 'icon-512.png', size: 512, scale: 1, background: 'transparent' },
  { file: 'icon-maskable-512.png', size: 512, scale: 0.6, background: BACKGROUND },
];

const browser = await chromium.launch();
try {
  for (const { file, size, scale, background } of icons) {
    const page = await browser.newPage({ viewport: { width: size, height: size } });
    const inner = Math.round(size * scale);
    await page.setContent(
      `<body style="margin:0;width:${size}px;height:${size}px;background:${background};display:grid;place-items:center">` +
        `<div style="width:${inner}px;height:${inner}px">${svg.replace('<svg ', '<svg style="width:100%;height:100%" ')}</div></body>`,
    );
    const png = await page.screenshot({ omitBackground: background === 'transparent' });
    writeFileSync(`${root}public/icons/${file}`, png);
    await page.close();
  }
} finally {
  await browser.close();
}
