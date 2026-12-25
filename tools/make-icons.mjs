// Renders the app icons and iPhone launch images from assets/icons/icon.svg.
// Run once after changing the artwork: node tools/make-icons.mjs

import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const svg = fs.readFileSync(path.join(ROOT, 'assets/icons/icon.svg'), 'utf8');
const dataUrl = `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;

const ICONS = [
  ['assets/icons/favicon-32.png', 32],
  ['assets/icons/apple-touch-icon.png', 180],
  ['assets/icons/icon-192.png', 192],
  ['assets/icons/icon-512.png', 512],
  ['assets/icons/icon-maskable-512.png', 512],
];

// Portrait launch images in device pixels.
const SPLASH = [
  ['assets/splash/iphone-16-pro.png', 1206, 2622],
  ['assets/splash/iphone-16-pro-max.png', 1320, 2868],
  ['assets/splash/iphone-16.png', 1179, 2556],
];

const browser = await chromium.launch();
const page = await browser.newPage({ deviceScaleFactor: 1 });

for (const [file, size] of ICONS) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<style>html,body{margin:0;background:#0b0d12}img{display:block;width:${size}px;height:${size}px}</style><img src="${dataUrl}">`);
  await page.screenshot({ path: path.join(ROOT, file), clip: { x: 0, y: 0, width: size, height: size } });
  console.log('wrote', file);
}

for (const [file, w, h] of SPLASH) {
  const mark = Math.round(w * 0.3);
  await page.setViewportSize({ width: w, height: h });
  await page.setContent(
    `<style>html,body{margin:0;height:100%;background:#0b0d12}body{display:grid;place-items:center}img{width:${mark}px;height:${mark}px;border-radius:${Math.round(mark * 0.23)}px}</style><img src="${dataUrl}">`
  );
  await page.screenshot({ path: path.join(ROOT, file), clip: { x: 0, y: 0, width: w, height: h } });
  console.log('wrote', file);
}

await browser.close();
