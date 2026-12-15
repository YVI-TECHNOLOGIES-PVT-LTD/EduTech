const fs = require('fs');
const path = require('path');

const appRoot = path.join(__dirname, '..');
const outImagesDir = path.join(appRoot, 'src', 'assets', 'images');
const outBrandDir = path.join(appRoot, 'src', 'assets', 'brand');
const androidResDir = path.join(appRoot, 'android', 'app', 'src', 'main', 'res');

fs.mkdirSync(outImagesDir, { recursive: true });
fs.mkdirSync(outBrandDir, { recursive: true });

// Canonical brand kit at repository root
const kitBase = path.join(appRoot, '..', '..', 'EduLyf_Logo_Kit');
if (!fs.existsSync(kitBase)) {
  console.log('EduLyf_Logo_Kit not found; preserving existing assets.');
  process.exit(0);
}

const sizesBase = path.join(kitBase, 'More_Sizes_and_Android');

function copyIfExists(src, dest) {
  if (fs.existsSync(src)) {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(src, dest);
    return true;
  }
  return false;
}

// 1. Expo app.json image slots
const imageCopies = [
  [
    path.join(sizesBase, '06_App_Icon_Tile', 'color', 'EduLyf_icon_color_1024.png'),
    path.join(outImagesDir, 'icon.png'),
  ],
  [
    path.join(sizesBase, '08_Android', 'res', 'mipmap-xxxhdpi', 'ic_launcher_foreground.png'),
    path.join(outImagesDir, 'adaptive-icon.png'),
  ],
  [
    path.join(sizesBase, '03_Logo_Stacked', 'reversed', 'EduLyf_logo-stacked_reversed_1600w.png'),
    path.join(outImagesDir, 'splash.png'),
  ],
  [
    path.join(sizesBase, '06_App_Icon_Tile', 'color', 'EduLyf_icon_color_48.png'),
    path.join(outImagesDir, 'favicon.png'),
  ],
];

for (const [src, dest] of imageCopies) {
  copyIfExists(src, dest);
}

// 2. Centralized in-app brand assets
const brandCopies = [
  [
    path.join(
      sizesBase,
      '02_Logo_Horizontal_NoTagline',
      'color',
      'EduLyf_logo-horizontal-notagline_color_1000w.png',
    ),
    path.join(outBrandDir, 'edulyf-logo-horizontal-color.png'),
  ],
  [
    path.join(
      sizesBase,
      '02_Logo_Horizontal_NoTagline',
      'reversed',
      'EduLyf_logo-horizontal-notagline_reversed_1000w.png',
    ),
    path.join(outBrandDir, 'edulyf-logo-horizontal-reversed.png'),
  ],
  [
    path.join(sizesBase, '03_Logo_Stacked', 'color', 'EduLyf_logo-stacked_color_1600w.png'),
    path.join(outBrandDir, 'edulyf-logo-stacked-color.png'),
  ],
  [
    path.join(sizesBase, '03_Logo_Stacked', 'reversed', 'EduLyf_logo-stacked_reversed_1600w.png'),
    path.join(outBrandDir, 'edulyf-logo-stacked-reversed.png'),
  ],
  [
    path.join(sizesBase, '07_Symbol', 'color', 'EduLyf_symbol_color_512h.png'),
    path.join(outBrandDir, 'edulyf-symbol-color.png'),
  ],
  [
    path.join(sizesBase, '07_Symbol', 'reversed', 'EduLyf_symbol_reversed_512h.png'),
    path.join(outBrandDir, 'edulyf-symbol-reversed.png'),
  ],
  [
    path.join(sizesBase, '06_App_Icon_Tile', 'color', 'EduLyf_icon_color_512.png'),
    path.join(outBrandDir, 'edulyf-icon-tile.png'),
  ],
];

for (const [src, dest] of brandCopies) {
  copyIfExists(src, dest);
}

// 3. Native Android launcher, adaptive, notification & splash resources
const androidKitRes = path.join(sizesBase, '08_Android', 'res');
if (fs.existsSync(androidKitRes) && fs.existsSync(androidResDir)) {
  const densities = ['mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi'];
  const mipmapFiles = [
    'ic_launcher.png',
    'ic_launcher_round.png',
    'ic_launcher_foreground.png',
    'ic_launcher_background.png',
    'ic_launcher_monochrome.png',
  ];

  for (const density of densities) {
    for (const file of mipmapFiles) {
      copyIfExists(
        path.join(androidKitRes, `mipmap-${density}`, file),
        path.join(androidResDir, `mipmap-${density}`, file),
      );
    }

    copyIfExists(
      path.join(androidKitRes, `drawable-${density}`, 'ic_stat_edulyfe.png'),
      path.join(androidResDir, `drawable-${density}`, 'ic_stat_edulyfe.png'),
    );

    const splashSrc = path.join(androidKitRes, `drawable-${density}`, 'splash_icon.png');
    copyIfExists(splashSrc, path.join(androidResDir, `drawable-${density}`, 'splash_icon.png'));
    copyIfExists(
      splashSrc,
      path.join(androidResDir, `drawable-${density}`, 'splashscreen_image.png'),
    );
  }

  for (const xmlFile of ['ic_launcher.xml', 'ic_launcher_round.xml']) {
    copyIfExists(
      path.join(androidKitRes, 'mipmap-anydpi-v26', xmlFile),
      path.join(androidResDir, 'mipmap-anydpi-v26', xmlFile),
    );
  }
}

console.log('Successfully synced EduLyf branding assets for mobile_app!');
