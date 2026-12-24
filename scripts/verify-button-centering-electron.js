'use strict';
// Draws the buttons of the shipped window with this system's own font (Segoe UI on Windows) and finds
// the ink of their capital letters: it must sit in the middle of the button. Run with Node.
const fs = require('node:fs');
const path = require('node:path');

const ZOOM = 4; // so that a quarter of a pixel shows
const ALLOWED = 0.3; // CSS pixels
const symbol = name => `<svg class="symbol symbol--${name}" viewBox="0 0 24 24"><path d="${name === 'back' ? 'M15 5l-7 7 7 7' : 'M5 12h14'}" /></svg>`;
const SAMPLES = {
  'button': '<button class="button">HHH</button>',
  'main button': '<button class="button button--primary">HHH</button>',
  'link as a button': '<a class="button" href="#">HHH</a>',
  'button with an icon': `<button class="button">${symbol('back')}<span>HHH</span></button>`,
  'back': `<a class="show__back" href="#">${symbol('back')}</a>`,
  'smaller': `<div class="show-run__size"><button class="button">${symbol('minus')}</button></div>`,
  'choice in a row': '<div class="show__screens"><button aria-pressed="false">HHH</button></div>',
  'chosen in a row': '<div class="show__screens"><button aria-pressed="true">HHH</button></div>',
  'text size': '<div class="show-edit__seg show-edit__size"><button>HHH</button></div>',
  'category': '<button class="show-song__chip">HHH</button>',
  'status link': '<button class="show__link"><span>HHH</span></button>'
};

if (!process.versions.electron) {
  const { spawnSync } = require('node:child_process');
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  const run = spawnSync(require('electron'), [__filename, '--headless'], { env, encoding: 'utf8', timeout: 60_000 });
  const passed = run.status === 0 && /^PASS/m.test(run.stdout);
  console.log(run.stdout.trim());
  if (!passed) { console.error(run.stderr, run.error || ''); process.exitCode = 1; }
} else {
  const { app, BrowserWindow } = require('electron');
  setTimeout(() => { console.error('Measuring the buttons took too long.'); app.exit(1); }, 45_000).unref();
  const measure = async () => {
    await app.whenReady();
    const ui = path.join(__dirname, '..', 'assets', 'libre-show-ui');
    const sheet = /href="[^"]*?(assets\/[^"]+\.css)"/.exec(fs.readFileSync(path.join(ui, 'index.html'), 'utf8'))[1];
    const win = new BrowserWindow({ show: false, width: 1000, height: 700, webPreferences: { offscreen: true } });
    await win.loadURL('data:text/html,<!doctype html><html lang="en"><body></body></html>');
    await win.webContents.insertCSS(fs.readFileSync(path.join(ui, sheet), 'utf8'));
    win.webContents.setZoomFactor(ZOOM);
    let off = 0;
    for (const [name, html] of Object.entries(SAMPLES)) {
      const { font, box, ratio } = await win.webContents.executeJavaScript(`(async () => {
        document.body.innerHTML = ${JSON.stringify(`<div id="sample" style="position:fixed;left:8px;top:8px">${html}</div>`)};
        await document.fonts.ready; await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
        const el = document.querySelector('#sample button, #sample a'), r = el.getBoundingClientRect();
        return { font: getComputedStyle(el).fontFamily, ratio: devicePixelRatio, box: { x: r.x, y: r.y, width: r.width, height: r.height } }; })()`);
      await new Promise(done => setTimeout(done, 120));
      const image = await win.webContents.capturePage();
      const { width, height } = image.getSize();
      const pixels = image.toBitmap();
      const at = (x, y) => (Math.min(height - 1, y) * width + x) * 4;
      const left = Math.round(box.x * ratio); const right = Math.round((box.x + box.width) * ratio);
      const top = Math.round(box.y * ratio); const bottom = Math.round((box.y + box.height) * ratio);
      // Across the middle half of the button, away from its round ends and border, what differs from its own color is ink.
      const quarter = (right - left) / 4;
      const inset = Math.ceil(3 * ratio);
      const ground = at(left + Math.round(quarter), top + inset);
      let first = -1; let last = -1;
      for (let y = top + inset; y < bottom - inset; y += 1) {
        for (let x = Math.round(left + quarter); x < right - quarter; x += 1) {
          const i = at(x, y);
          if (Math.abs(pixels[i] - pixels[ground]) + Math.abs(pixels[i + 1] - pixels[ground + 1]) + Math.abs(pixels[i + 2] - pixels[ground + 2]) > 120) { if (first < 0) first = y; last = y; break; }
        }
      }
      if (first < 0) throw new Error(`Nothing was drawn in “${name}” (${width}×${height}, ${font}).`);
      const low = ((first + last + 1) / 2 - (top + bottom) / 2) / ratio;
      if (Math.abs(low) > ALLOWED) off += 1;
      console.log(`${Math.abs(low) > ALLOWED ? 'OFF ' : 'ok  '} ${low.toFixed(2).padStart(6)} px  ${name}`);
    }
    if (off) throw new Error(`${off} buttons have their words more than ${ALLOWED} px from the middle.`);
    console.log(`PASS: the words and icons of ${Object.keys(SAMPLES).length} kinds of button sit in the middle (${process.platform})`);
  };
  measure().then(() => app.exit(0), error => { console.error(error.stack); app.exit(1); });
}
