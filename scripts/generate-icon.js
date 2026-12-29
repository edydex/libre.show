'use strict';

// Draws the app's icon files from libre.show's own mark, the one in the browser tab.
//   npm run generate-icon
//
// It is one line drawing in one color, on nothing: the green is readable on light and on dark
// taskbars (about 4:1 on both). Below 48 pixels the mark's thin lines would blur, so those sizes
// are drawn again on whole pixels, with the TV's outline stopping at the screen in front of it.

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const ASSETS = path.join(ROOT, 'assets');
const MARK = path.join(ROOT, 'web', 'show', 'public', 'libre-show.svg');
const COLOR = '#3f8a73';

// n: size; w: line width; tv and front: left, top, right, bottom of the line's center;
// foot: left, height, right; r: corner; play: left, top, width, height.
const SMALL = {
  16: { w: 1.5, tv: [1.25, 1.75, 11.75, 9.25], front: [8.25, 6.75, 14.75, 14.25], foot: [2.5, 12.75, 6.5], r: 1, play: [10.3, 8.3, 3.2, 4.4] },
  20: { w: 2, tv: [1, 2, 15, 12], front: [11, 9, 19, 18], foot: [3, 16, 9], r: 1.2, play: [13.5, 11, 3.8, 5] },
  24: { w: 2, tv: [2, 3, 18, 15], front: [13, 11, 22, 21], foot: [4, 19, 11], r: 1.5, play: [15.8, 13.2, 4.4, 5.6] },
  32: { w: 2, tv: [2, 4, 24, 20], front: [17, 14, 30, 28], foot: [6, 25, 14], r: 2, play: [21, 17, 6, 8] },
  40: { w: 3, tv: [2.5, 5.5, 29.5, 24.5], front: [21.5, 17.5, 37.5, 34.5], foot: [7, 30.5, 18], r: 2, play: [26.5, 21, 7.5, 10] }
};

function smallMark(size) {
  const { w, tv: [left, top, right, bottom], front, foot, r, play } = SMALL[size];
  const gap = w * 1.5;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" fill="none" stroke="${COLOR}" stroke-width="${w}" stroke-linejoin="round">`
    + `<path d="M${front[0] - gap} ${bottom}H${left + r}a${r} ${r} 0 0 1-${r}-${r}V${top + r}a${r} ${r} 0 0 1 ${r}-${r}H${right - r}a${r} ${r} 0 0 1 ${r} ${r}V${front[1] - gap}"/>`
    + `<path d="M${foot[0]} ${foot[1]}H${foot[2]}M${(foot[0] + foot[2]) / 2} ${bottom}V${foot[1]}"/>`
    + `<rect x="${front[0]}" y="${front[1]}" width="${front[2] - front[0]}" height="${front[3] - front[1]}" rx="${r}"/>`
    + `<path fill="${COLOR}" stroke="none" d="M${play[0]} ${play[1]}v${play[3]}l${play[2]}-${play[3] / 2}z"/></svg>`;
}

/** The mark as it is on libre.show, in the icon's color and cropped to its edges. */
function fullMark() {
  return fs.readFileSync(MARK, 'utf8')
    .replace(/<style>[\s\S]*?<\/style>/, '')
    .replace('stroke="currentColor"', `stroke="${COLOR}"`)
    .replace('viewBox="0 0 64 64"', 'viewBox="3 3 58 58"');
}

function drawIcon(size) {
  const svg = SMALL[size] ? smallMark(size) : fullMark();
  return require('sharp')(Buffer.from(svg), { density: 72 * 8 }).resize(size, size).png({ compressionLevel: 9 }).toBuffer();
}

async function generateIcons() {
  for (const size of [16, 24, 32, 48, 64, 128, 256, 512]) {
    fs.writeFileSync(path.join(ASSETS, `icon-${size}.png`), await drawIcon(size));
  }
  fs.writeFileSync(path.join(ASSETS, 'icon.png'), await drawIcon(256));
  // Windows asks for the size that fits its scaling: 100%, 125%, 150%, 200% and 250% of 16 and 24 pixels.
  const { default: pngToIco } = require('png-to-ico');
  const sizes = [16, 20, 24, 32, 40, 48, 64, 128, 256];
  fs.writeFileSync(path.join(ASSETS, 'icon.ico'), await pngToIco(await Promise.all(sizes.map(drawIcon))));
}

module.exports = { COLOR, fullMark, smallMark };

if (require.main === module) {
  generateIcons().then(() => console.log('Icons drawn in assets/.'), error => {
    console.error(error);
    process.exitCode = 1;
  });
}
