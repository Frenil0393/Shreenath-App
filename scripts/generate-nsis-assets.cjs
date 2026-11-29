#!/usr/bin/env node
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');

const ROOT = path.join(__dirname, '..');
const SOURCE_ICON = path.join(ROOT, 'icon-pc.png');
const OUT_SIDEBAR = path.join(ROOT, 'build', 'installerSidebar.bmp');
const OUT_HEADER = path.join(ROOT, 'build', 'installerHeader.bmp');

/**
 * Encodes an uncompressed 24-bit bottom-up Windows BMP buffer from RGB pixel data.
 */
function encodeBmp24(width, height, rgbBuffer) {
  const rowSize = Math.ceil((width * 3) / 4) * 4;
  const pixelDataSize = rowSize * height;
  const headerSize = 54;
  const fileSize = headerSize + pixelDataSize;
  const out = Buffer.alloc(fileSize, 0);

  // BITMAPFILEHEADER (14 bytes)
  out.write('BM', 0, 'ascii');
  out.writeUInt32LE(fileSize, 2);
  out.writeUInt32LE(headerSize, 10);

  // BITMAPINFOHEADER (40 bytes)
  out.writeUInt32LE(40, 14);
  out.writeInt32LE(width, 18);
  out.writeInt32LE(height, 22); // positive = bottom-up DIB
  out.writeUInt16LE(1, 26); // planes
  out.writeUInt16LE(24, 28); // bpp
  out.writeUInt32LE(0, 30); // BI_RGB uncompressed
  out.writeUInt32LE(pixelDataSize, 34);
  out.writeInt32LE(2835, 38); // 72 DPI X
  out.writeInt32LE(2835, 42); // 72 DPI Y

  // Write bottom-up BGR scanlines
  for (let y = 0; y < height; y++) {
    const srcRow = (height - 1 - y) * width * 3;
    const dstRow = headerSize + y * rowSize;
    for (let x = 0; x < width; x++) {
      const s = srcRow + x * 3;
      const d = dstRow + x * 3;
      out[d] = rgbBuffer[s + 2]; // B
      out[d + 1] = rgbBuffer[s + 1]; // G
      out[d + 2] = rgbBuffer[s]; // R
    }
  }

  return out;
}

async function generateSidebarBmp() {
  const width = 164;
  const height = 314;

  const iconPng = await sharp(SOURCE_ICON)
    .resize(92, 92, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toBuffer();

  const bgSvg = Buffer.from(`
    <svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
      <defs>
        <linearGradient id="bgGrad" x1="0" y1="0" x2="0.4" y2="1">
          <stop offset="0%" stop-color="#0b1b3a"/>
          <stop offset="52%" stop-color="#103674"/>
          <stop offset="100%" stop-color="#0a5bd3"/>
        </linearGradient>
        <radialGradient id="glow" cx="50%" cy="32%" r="48%">
          <stop offset="0%" stop-color="#38bdf8" stop-opacity="0.30"/>
          <stop offset="100%" stop-color="#0a5bd3" stop-opacity="0"/>
        </radialGradient>
      </defs>
      <rect width="${width}" height="${height}" fill="url(#bgGrad)"/>
      <rect width="${width}" height="${height}" fill="url(#glow)"/>
      <rect x="18" y="42" width="128" height="128" rx="28" fill="#ffffff" fill-opacity="0.10" stroke="#ffffff" stroke-opacity="0.22" stroke-width="1"/>
      <text x="82" y="206" text-anchor="middle" fill="#ffffff" font-family="Segoe UI, Arial, sans-serif" font-size="14" font-weight="700" letter-spacing="0.4">Shreenath Auto</text>
      <text x="82" y="226" text-anchor="middle" fill="#bfdbfe" font-family="Segoe UI, Arial, sans-serif" font-size="10.5" font-weight="500">Desktop Management Suite</text>
      <line x1="34" y1="246" x2="130" y2="246" stroke="#ffffff" stroke-opacity="0.22" stroke-width="1"/>
      <text x="82" y="268" text-anchor="middle" fill="#dbeafe" font-family="Segoe UI, Arial, sans-serif" font-size="9.5">Reminders · PDF Scan · Backup</text>
      <text x="82" y="294" text-anchor="middle" fill="#93c5fd" font-family="Segoe UI, Arial, sans-serif" font-size="9">Shreenath Developers</text>
    </svg>
  `);

  const rgb = await sharp(bgSvg)
    .composite([{ input: iconPng, left: Math.round((width - 92) / 2), top: 60 }])
    .flatten({ background: '#0b1b3a' })
    .removeAlpha()
    .raw()
    .toBuffer();

  fs.writeFileSync(OUT_SIDEBAR, encodeBmp24(width, height, rgb));
  console.log('[NSIS Assets] Generated', OUT_SIDEBAR, `(${width}x${height} BMP24)`);
}

async function generateHeaderBmp() {
  const width = 150;
  const height = 57;

  const iconPng = await sharp(SOURCE_ICON)
    .resize(41, 41, { fit: 'contain', background: { r: 255, g: 255, b: 255, alpha: 0 } })
    .png()
    .toBuffer();

  const headerSvg = Buffer.from(`
    <svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
      <rect width="${width}" height="${height}" fill="#ffffff"/>
      <text x="8" y="26" fill="#0f172a" font-family="Segoe UI, Arial, sans-serif" font-size="11.5" font-weight="700">Shreenath Auto</text>
      <text x="8" y="40" fill="#64748b" font-family="Segoe UI, Arial, sans-serif" font-size="8.8" font-weight="500">Windows Setup</text>
    </svg>
  `);

  const rgb = await sharp(headerSvg)
    .composite([{ input: iconPng, left: width - 49, top: 8 }])
    .flatten({ background: '#ffffff' })
    .removeAlpha()
    .raw()
    .toBuffer();

  fs.writeFileSync(OUT_HEADER, encodeBmp24(width, height, rgb));
  console.log('[NSIS Assets] Generated', OUT_HEADER, `(${width}x${height} BMP24)`);
}

(async () => {
  await generateSidebarBmp();
  await generateHeaderBmp();
})();
