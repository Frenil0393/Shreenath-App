const fs = require('fs');
const path = require('path');
const sharp = require('sharp');

/**
 * Generates an Android Adaptive Icon background layer by stretching column x=0
 * of the full-bleed mobile icon across the full canvas so top-to-bottom blue
 * gradient colors seamlessly match the foreground edge.
 */
async function buildGradientBackgroundBuffer(srcIcon, size) {
  const meta = await sharp(srcIcon).metadata();
  const h = meta.height || 512;
  const col = await sharp(srcIcon)
    .extract({ left: 0, top: 0, width: 1, height: h })
    .removeAlpha()
    .png()
    .toBuffer();
  return sharp(col).resize(size, size, { fit: 'fill' }).removeAlpha().png().toBuffer();
}

/**
 * Builds an Android Adaptive Icon foreground layer centered inside the safe
 * zone (~68% of canvas) by extracting bright white emblem pixels relative to the
 * source image's vertical background gradient.
 */
async function buildAdaptiveForegroundMaster(srcIcon) {
  const { data, info } = await sharp(srcIcon).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width, height, channels } = info;
  const fg = Buffer.alloc(width * height * 4);

  for (let y = 0; y < height; y++) {
    // Edge pixel x=0 gives the pure background gradient color at row y.
    const bgIdx = (y * width) * channels;
    const bgR = data[bgIdx];
    const bgG = data[bgIdx + 1];
    const bgB = data[bgIdx + 2];

    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * channels;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const a = data[i + 3];

      // Since the blue gradient always has R << 255 (5..145) while the emblem is pure white (#FFFFFF),
      // R yields exact linear alpha: pixel = alpha*255 + (1-alpha)*bgR => alpha = (r - bgR) / (255 - bgR).
      const rDiff = r - bgR;
      const lumDiff = ((bgR - r) + (bgG - g) + (bgB - b)) / 3;

      if (rDiff > 8 && g >= bgG - 5 && a > 0) {
        const denom = Math.max(40, 255 - bgR);
        const alpha = Math.min(255, Math.round((rDiff / denom) * 255));
        fg[i] = 255;
        fg[i + 1] = 255;
        fg[i + 2] = 255;
        fg[i + 3] = Math.round((alpha * a) / 255);
      } else if (lumDiff > 5 && r <= bgR && a > 0) {
        fg[i] = 0;
        fg[i + 1] = 25;
        fg[i + 2] = 70;
        fg[i + 3] = Math.min(95, Math.round(lumDiff * 2.1));
      }
    }
  }

  return sharp(fg, { raw: { width, height, channels: 4 } }).png().toBuffer();
}

(async function main() {
  try {
    const repoRoot = path.resolve(__dirname, '..');
    const appIconMobile = path.join(repoRoot, 'App Icon', 'Mobile Icon.png');
    const rootMobilePng = path.join(repoRoot, 'icon-mobile.png');
    const srcIcon = fs.existsSync(appIconMobile) ? appIconMobile : rootMobilePng;
    if (!fs.existsSync(srcIcon)) {
      console.error('Source mobile icon not found at App Icon/Mobile Icon.png or icon-mobile.png');
      process.exit(2);
    }

    if (path.resolve(srcIcon) !== path.resolve(rootMobilePng)) {
      fs.copyFileSync(srcIcon, rootMobilePng);
      console.log('Synced', rootMobilePng, 'from', srcIcon);
    }

    const legacyMipmaps = {
      'mipmap-ldpi': 36,
      'mipmap-mdpi': 48,
      'mipmap-hdpi': 72,
      'mipmap-xhdpi': 96,
      'mipmap-xxhdpi': 144,
      'mipmap-xxxhdpi': 192,
    };
    const adaptiveSizes = {
      'mipmap-ldpi': 81,
      'mipmap-mdpi': 108,
      'mipmap-hdpi': 162,
      'mipmap-xhdpi': 216,
      'mipmap-xxhdpi': 324,
      'mipmap-xxxhdpi': 432,
    };

    const androidRes = path.join(repoRoot, 'android', 'app', 'src', 'main', 'res');
    const resourcesIconDir = path.join(repoRoot, 'resources', 'android', 'icon');
    fs.mkdirSync(resourcesIconDir, { recursive: true });

    const fgMasterBuf = await buildAdaptiveForegroundMaster(srcIcon);
    const monoSrc = path.join(repoRoot, 'App Icon', 'Small PC - Light.png');
    const monoMasterBuf = fs.existsSync(monoSrc) ? fs.readFileSync(monoSrc) : fgMasterBuf;

    for (const [folder, size] of Object.entries(legacyMipmaps)) {
      const outDir = path.join(androidRes, folder);
      fs.mkdirSync(outDir, { recursive: true });

      // Scale emblem to ~59% visual width on full-bleed legacy & circular launcher icons so tips never clip
      const legacyBg = await buildGradientBackgroundBuffer(srcIcon, size);
      const legacyEmblemSize = Math.round(size * 0.74);
      const scaledLegacyFg = await sharp(fgMasterBuf)
        .resize(legacyEmblemSize, legacyEmblemSize, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
        .png()
        .toBuffer();
      const iconBuf = await sharp(legacyBg)
        .composite([{ input: scaledLegacyFg, gravity: 'centre' }])
        .png()
        .toBuffer();
      fs.writeFileSync(path.join(outDir, 'ic_launcher.png'), iconBuf);
      fs.writeFileSync(path.join(outDir, 'ic_launcher_brand.png'), iconBuf);

      const roundMask = Buffer.from(
        `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}"><circle cx="${size / 2}" cy="${size / 2}" r="${size / 2}" fill="#fff"/></svg>`,
      );
      const roundBuf = await sharp(iconBuf).composite([{ input: roundMask, blend: 'dest-in' }]).png().toBuffer();
      fs.writeFileSync(path.join(outDir, 'ic_launcher_round.png'), roundBuf);
      fs.writeFileSync(path.join(outDir, 'ic_launcher_brand_round.png'), roundBuf);

      const adSize = adaptiveSizes[folder];
      const bgBuf = await buildGradientBackgroundBuffer(srcIcon, adSize);
      fs.writeFileSync(path.join(outDir, 'ic_launcher_background.png'), bgBuf);
      fs.writeFileSync(path.join(outDir, 'ic_launcher_brand_background.png'), bgBuf);

      // Android adaptive aperture shows center 66.7% (72/108dp); 0.55 * 0.793 = 43.6% canvas width keeps tips inside safe zone
      const emblemSize = Math.round(adSize * 0.55);
      const scaledFg = await sharp(fgMasterBuf)
        .resize(emblemSize, emblemSize, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
        .png()
        .toBuffer();
      const fgBuf = await sharp({
        create: { width: adSize, height: adSize, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
      })
        .composite([{ input: scaledFg, gravity: 'centre' }])
        .png()
        .toBuffer();
      fs.writeFileSync(path.join(outDir, 'ic_launcher_foreground.png'), fgBuf);
      fs.writeFileSync(path.join(outDir, 'ic_launcher_brand_foreground.png'), fgBuf);

      const monoSize = Math.round(adSize * 0.46);
      const scaledMono = await sharp(monoMasterBuf)
        .resize(monoSize, monoSize, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
        .png()
        .toBuffer();
      const monoBuf = await sharp({
        create: { width: adSize, height: adSize, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
      })
        .composite([{ input: scaledMono, gravity: 'centre' }])
        .png()
        .toBuffer();
      fs.writeFileSync(path.join(outDir, 'ic_launcher_monochrome.png'), monoBuf);
      fs.writeFileSync(path.join(outDir, 'ic_launcher_brand_monochrome.png'), monoBuf);
      console.log('Generated Android icons in', outDir);

      if (folder === 'mipmap-xxxhdpi') {
        const resOut = path.join(resourcesIconDir, 'drawable-xxxhdpi-icon.png');
        fs.writeFileSync(resOut, iconBuf);
        console.log('Wrote', resOut);
      }
    }

    // Remove unused legacy vector icon files so only the new branding exists.
    for (const staleRel of ['drawable/ic_launcher_background.xml', 'drawable-v24/ic_launcher_foreground.xml']) {
      const stalePath = path.join(androidRes, staleRel);
      if (fs.existsSync(stalePath)) {
        fs.rmSync(stalePath, { force: true });
        console.log('Removed stale legacy drawable:', stalePath);
      }
    }

    // Generate PWA / web manifest mobile icons in public/icons/
    const publicIconsDir = path.join(repoRoot, 'public', 'icons');
    fs.mkdirSync(publicIconsDir, { recursive: true });
    for (const s of [48, 72, 96, 128, 192, 256, 512]) {
      const buf = await sharp(srcIcon).resize(s, s, { fit: 'cover' }).png().toBuffer();
      fs.writeFileSync(path.join(publicIconsDir, `icon-${s}.png`), buf);
    }
    const badgeBuf = await sharp(fgMasterBuf)
      .resize(96, 96, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .png()
      .toBuffer();
    fs.writeFileSync(path.join(repoRoot, 'public', 'badge.png'), badgeBuf);

    // Also update android public asset copy if present
    const publicAssets = path.join(repoRoot, 'android', 'app', 'src', 'main', 'assets', 'public');
    if (fs.existsSync(publicAssets)) {
      const bufBig = await sharp(srcIcon).resize(512, 512, { fit: 'cover' }).png().toBuffer();
      fs.writeFileSync(path.join(publicAssets, 'icon.png'), bufBig);
      console.log('Wrote', path.join(publicAssets, 'icon.png'));
    }

    console.log('Mobile icon generation complete.');
  } catch (err) {
    console.error('Failed to generate mobile icons:', err);
    process.exit(1);
  }
})();
