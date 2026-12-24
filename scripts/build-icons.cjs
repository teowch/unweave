// Run with node scripts/build-icons.cjs after editing the Ribbon mark or tile.
const { chromium } = require('@playwright/test');
const fs = require('node:fs/promises');
const path = require('node:path');

function iconFile(images) {
  const entries = [...images].filter(([size]) => size <= 256);
  const index = Buffer.alloc(6 + entries.length * 16);
  index.writeUInt16LE(1, 2);
  index.writeUInt16LE(entries.length, 4);
  let offset = index.length;
  entries.forEach(([size, png], i) => {
    const row = 6 + 16 * i;
    index[row] = index[row + 1] = size % 256;
    index.writeUInt16LE(1, row + 4);
    index.writeUInt16LE(32, row + 6);
    index.writeUInt32LE(png.length, row + 8);
    index.writeUInt32LE(offset, row + 12);
    offset += png.length;
  });
  return Buffer.concat([index, ...entries.map(([, png]) => png)]);
}

function chunk(key, data) {
  const header = Buffer.alloc(8);
  header.write(key);
  header.writeUInt32BE(data.length + 8, 4);
  return Buffer.concat([header, data]);
}

async function build() {
  const dir = path.resolve(__dirname, '../electron/assets');
  const { ribbonPath, ribbonViewBox } = await import('../frontend/src/assets/ribbon.js');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
  <defs>
    <linearGradient id="glaze" x1=".15" y1="0" x2=".8" y2="1">
      <stop stop-color="white" stop-opacity=".09"/>
      <stop offset=".42" stop-color="white" stop-opacity="0"/>
      <stop offset="1" stop-color="black" stop-opacity=".14"/>
    </linearGradient>
  </defs>
  <rect x=".6" y=".6" width="98.8" height="98.8" rx="24" fill="#202020"/>
  <rect x=".6" y=".6" width="98.8" height="98.8" rx="24" fill="url(#glaze)" stroke="white" stroke-opacity=".26" stroke-width="1.2"/>
  <svg x="13" y="13" width="74" height="74" viewBox="${ribbonViewBox}">
    <path fill="white" d="${ribbonPath}"/>
  </svg>
</svg>
`;
  const browser = await chromium.launch(process.env.ICON_BROWSER ? { channel: process.env.ICON_BROWSER } : {});
  const images = new Map();
  try {
    const page = await browser.newPage();
    for (const size of [16, 24, 32, 48, 64, 128, 256, 512, 1024]) {
      const png = await page.evaluate(async ({ svg, size }) => {
        const img = new Image();
        img.src = 'data:image/svg+xml,' + encodeURIComponent(svg.replace('<svg ', '<svg width="' + size + '" height="' + size + '" '));
        await img.decode();
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = size;
        canvas.getContext('2d').drawImage(img, 0, 0);
        return canvas.toDataURL().split(',')[1];
      }, { svg, size });
      images.set(size, Buffer.from(png, 'base64'));
    }
  } finally {
    await browser.close();
  }
  const types = { 16: 'icp4', 32: 'icp5', 64: 'icp6', 128: 'ic07', 256: 'ic08', 512: 'ic09', 1024: 'ic10' };
  const chunks = Object.entries(types).map(([size, key]) => chunk(key, images.get(Number(size))));
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.resolve(__dirname, '../frontend/public/unweave.svg'), svg);
  await fs.writeFile(path.join(dir, 'icon.png'), images.get(512));
  await fs.writeFile(path.join(dir, 'icon.ico'), iconFile(images));
  await fs.writeFile(path.join(dir, 'icon.icns'), chunk('icns', Buffer.concat(chunks)));
}

build().catch(error => { console.error(error); process.exitCode = 1; });
