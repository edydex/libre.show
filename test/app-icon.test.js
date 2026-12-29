'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const sharp = require('sharp');
const { COLOR } = require('../scripts/generate-icon');

const root = path.join(__dirname, '..');
const asset = name => path.join(root, 'assets', name);
const rgb = [1, 3, 5].map(at => parseInt(COLOR.slice(at, at + 2), 16));
const light = channels => channels.map(value => value / 255)
  .map(value => (value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4))
  .reduce((sum, value, at) => sum + value * [0.2126, 0.7152, 0.0722][at], 0);
const contrast = (a, b) => { const [high, low] = [light(a), light(b)].sort((x, y) => y - x); return (high + 0.05) / (low + 0.05); };

test('the icon is one readable color on nothing, at every size', async () => {
  assert.ok(contrast(rgb, [243, 243, 243]) > 3, 'on a light taskbar');
  assert.ok(contrast(rgb, [28, 28, 28]) > 3, 'on a dark taskbar');
  for (const size of [16, 24, 32, 48, 64, 128, 256, 512]) {
    const { data, info } = await sharp(asset(`icon-${size}.png`)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    assert.deepEqual([info.width, info.height], [size, size]);
    let solid = 0, other = 0, clear = 0;
    for (let at = 0; at < data.length; at += 4) {
      if (data[at + 3] === 0) clear += 1;
      else if (data[at + 3] > 200) { if (rgb.every((value, channel) => Math.abs(value - data[at + channel]) < 6)) solid += 1; else other += 1; }
    }
    assert.equal(other, 0, `${size}px has another color`);
    assert.ok(solid > size * 2.5, `${size}px has too few full-strength pixels to read (${solid})`);
    assert.ok(clear > size * size * 0.35, `${size}px is an outline, not a filled picture`);
  }
});

test('Windows gets a drawing for each taskbar scaling, inside the program as well', () => {
  const ico = fs.readFileSync(asset('icon.ico'));
  const sizes = Array.from({ length: ico.readUInt16LE(4) }, (_, at) => ico[6 + at * 16] || 256);
  assert.deepEqual(sizes.sort((a, b) => a - b), [16, 20, 24, 32, 40, 48, 64, 128, 256]);
  const { build } = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  assert.equal(build.win.icon, 'assets/icon.ico');
  // Skipping "edit" as well as "sign" left Electron's own icon on shortcuts and pinned programs.
  assert.equal(build.win.signExecutable, false);
  assert.notEqual(build.win.signAndEditExecutable, false);
});
