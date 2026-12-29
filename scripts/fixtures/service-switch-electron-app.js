'use strict';
// The real app with pretend TVs, for verify-service-switch-electron.js: two services kept on this
// computer, one on the TVs, then the other. Its own page is left alone; the steps are the ones it takes.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const electron = require('electron');

const { app, BrowserWindow } = electron;
const [MORNING, EVENING] = process.env.SWITCH_SERVICES.split(',');
const displays = Array.from({ length: 3 }, (_, i) => {
  const bounds = { x: i * 1400, y: 0, width: 1400, height: 900 };
  return { id: i + 1, label: i ? `Rehearsal TV ${i}` : 'Laptop', internal: i === 0, bounds, workArea: bounds, size: { width: 1400, height: 900 }, workAreaSize: { width: 1400, height: 900 },
    scaleFactor: 1, rotation: 0, touchSupport: 'unknown', monochrome: false, colorDepth: 24, depthPerComponent: 8, displayFrequency: 60 };
});
for (const name of ['disable-renderer-backgrounding', 'disable-backgrounding-occluded-windows', 'disable-background-timer-throttling']) app.commandLine.appendSwitch(name);
app.once('ready', () => {
  electron.screen.getPrimaryDisplay = () => displays[0];
  electron.screen.getAllDisplays = () => displays;
  electron.screen.getDisplayMatching = bounds => displays.find(d => bounds.x >= d.bounds.x && bounds.x < d.bounds.x + 1400) || displays[0];
});
// Nothing appears on this computer's own monitors; `asked` is what a TV would show.
const shown = new WeakMap();
const tvLog = [];
const drawn = new Map(); // window id → the slide it was last sent
const { hide, isVisible } = BrowserWindow.prototype;
BrowserWindow.prototype.show = function show() { shown.set(this, true); };
BrowserWindow.prototype.showInactive = function showInactive() { shown.set(this, true); tvLog.push(`show ${this.id}`); };
BrowserWindow.prototype.hide = function hideWindow() { shown.set(this, false); tvLog.push(`hide ${this.id}`); return hide.call(this); };
BrowserWindow.prototype.isVisible = function visible() { return shown.get(this) ?? isVisible.call(this); };
BrowserWindow.prototype.setFullScreen = function setFullScreen() {};
let broken = null; // { id, words }: this window gets a slide it can't draw when these words are on it
app.on('browser-window-created', (_event, win) => {
  const send = win.webContents.send.bind(win.webContents);
  const id = win.id;
  win.on('closed', () => tvLog.push(`closed ${id}`));
  win.webContents.send = (channel, data, ...rest) => {
    if (channel === 'display:clear') tvLog.push(`clear ${id}`);
    if (channel === 'native-cue:goto') drawn.set(id, JSON.stringify(data?.scene || {}));
    if (channel === 'native-cue:goto' && broken?.id === id && JSON.stringify(data?.scene || {}).includes(broken.words)) return send(channel, { ...data, scene: { broken: true } }, ...rest);
    return send(channel, data, ...rest);
  };
});
setTimeout(() => { console.error('The switch rehearsal exceeded its deadline.'); app.exit(1); }, 160_000).unref();
process.on('uncaughtException', error => { console.error(error.stack); app.exit(1); });
require('../../main');

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(look, label, ms = 45_000) {
  const end = Date.now() + ms;
  let last;
  while (Date.now() < end) {
    try { last = await look(); if (last) return last; } catch (error) { last = error; }
    await wait(50);
  }
  throw new Error(`Timed out: ${label} (${last?.message || JSON.stringify(last)})`);
}
/** Saves a service the way the editor does, with `edit` done to its slides. */
async function saveEdited(page, syncId, edit) {
  const core = require('../../packages/service-core');
  const address = `/api/community/service-documents/${syncId}`;
  const { serviceDocument: saved } = await page(`return (await fetch(${JSON.stringify(address)})).json()`);
  const project = structuredClone(core.parseHeritageServiceDocumentSource(saved.documentSource, { requireCanonical: false }).project);
  edit(project);
  project.revision += 1;
  project.updatedAt = new Date().toISOString();
  const body = JSON.stringify({ schemaVersion: 1, requestId: `edit-${project.revision}`, syncId, baseSyncVersion: saved.syncVersion, baseRevision: saved.revision,
    documentSource: core.serializeHeritageServiceDocument(core.createHeritageServiceDocument(project)), status: 'planning', saveKind: 'manual' });
  const status = await page(`return (await fetch(${JSON.stringify(address)}, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: ${JSON.stringify(body)} })).status`);
  assert.equal(status, 200, 'the edit is saved');
}
/** A slide like the first one, with other words, put at this place. */
const addSlide = (words, at) => project => {
  const like = project.items[project.rootItemIds[0]], id = `sermon-${words.toLowerCase().replace(/ /g, '-')}`;
  project.items[id] = { ...structuredClone(like), id, title: words, textByChannel: { ...like.textByChannel, english: words } };
  project.rootItemIds.splice(at, 0, id);
};
const takeOut = words => project => {
  const id = project.rootItemIds.find(item => project.items[item].title === words);
  project.rootItemIds = project.rootItemIds.filter(item => item !== id);
  delete project.items[id];
};
const tvs = () => BrowserWindow.getAllWindows().filter(win => /display\.html|singer\.html/.test(win.webContents.getURL()) && !win.isDestroyed());
const ids = () => tvs().map(win => win.id).sort((a, b) => a - b);

async function run() {
  await app.whenReady();
  const control = await until(() => BrowserWindow.getAllWindows().find(win => win.webContents.getURL().startsWith('libreshow:') && !win.webContents.isLoading()), 'the window');
  const page = source => control.webContents.executeJavaScript(`(async () => { ${source} })()`);
  const state = () => page('return window.api.getShowState()');
  const on = (title, index, phase = 'live') => until(async () => {
    const now = await state();
    return now.service?.title === title && now.currentCue?.index === index && now.phase === phase && now;
  }, `${title} at ${index} (${phase})`);
  await until(() => page('return Boolean(window.libreShowHost && window.api)'), 'the bridges');
  await page('window.__states = []; window.api.onShowStateChanged(change => window.__states.push(change?.state || change)); return true');

  // Start the morning service, as the Show page does.
  await page(`const s = await window.libreShowHost.showInstall(${JSON.stringify(MORNING)});
    await window.api.publishServiceProject({ projectId: s.projectId, revisionId: s.revisionId });
    const plan = await window.libreShowHost.showPlan({ sourceMode: 'syncshow' });
    if (!plan.ready) throw new Error(plan.issues.join(' '));
    return window.api.startPresentation(plan.request)`);
  const first = await on('Morning', 0);
  const starting = (await page('return window.__states')).filter(item => item.starting);
  assert.ok(starting.length > 0 && starting.every(item => item.service?.title === 'Morning'), 'a show that is starting names its own service');
  await page('return window.api.navigateToSlide(2)');
  await on('Morning', 2);
  const windows = ids();
  assert.ok(windows.length >= 2);
  console.log('PASS: started, and never called another service');

  // The evening service: same windows, its first slide, nothing blanked, hidden or closed.
  tvLog.length = 0;
  const switched = await page(`return window.libreShowHost.showSwitch({ syncId: ${JSON.stringify(EVENING)} })`);
  assert.equal(switched.error, undefined);
  assert.deepEqual([switched.switched, switched.sameScreens], [true, true]);
  const evening = await on('Evening', 0);
  assert.deepEqual(ids(), windows);
  assert.deepEqual(tvLog, []);
  assert.equal(evening.outputSessionId, first.outputSessionId, 'paired phones stay paired');
  assert.notEqual(evening.catalogId, first.catalogId, 'and read the new slides');
  console.log('PASS: switched in the open windows, without a blank screen');

  // A TV that can't draw the other service's slide: this one comes back where it was.
  await page('return window.api.navigateToSlide(1)');
  await on('Evening', 1);
  broken = { id: windows[0], words: 'Morning' };
  const refused = await page(`return window.libreShowHost.showSwitch({ syncId: ${JSON.stringify(MORNING)} })`);
  assert.equal(refused.switched, false);
  assert.match(refused.error, /“Morning” could not be shown, so “Evening” is back on the TVs/);
  await on('Evening', 1);
  assert.deepEqual(ids(), windows);
  assert.deepEqual(tvLog, []);
  broken = null;
  await page('return window.api.navigateToSlide(2)');
  await on('Evening', 2);
  const missing = await page('return window.libreShowHost.showSwitch({ syncId: "not-on-this-computer" })');
  assert.equal(missing.switched, false);
  await on('Evening', 2);
  console.log('PASS: a service that cannot be shown or loaded leaves the old one on');

  // The service on the TVs is edited: they, and the copy the page lists, stay as they are until asked.
  const update = () => page(`return window.libreShowHost.showSwitch({ syncId: ${JSON.stringify(EVENING)} })`);
  const running = async () => (await page('return window.libreShowHost.showRunning()')).project.rootItemIds.length;
  // The slide's number, and its words as they went to the TVs (the stage screen may have the next slide's too).
  const words = async () => {
    const found = [...drawn.values()].map(scene => [...new Set(scene.match(/(?:Morning|Evening|Added) \w+(?: \w+)?/g) || [])]).filter(all => all.length === 1);
    return `${(await state()).currentCue.index} ${[...new Set(found.flat())].join(' / ')}`;
  };
  await page('return window.api.navigateToSlide(1)');
  await on('Evening', 1);
  tvLog.length = 0;
  await saveEdited(page, EVENING, addSlide('Added first', 0));
  assert.deepEqual([await words(), await running()], ['1 Evening two', 3]);
  const updated = await update();
  assert.deepEqual([updated.switched, updated.updated], [true, true], updated.error);
  await on('Evening', 2);
  assert.deepEqual([await words(), await running()], ['2 Evening two', 4], 'the same slide, under its new number');
  assert.equal((await state()).outputSessionId, first.outputSessionId);
  await saveEdited(page, EVENING, takeOut('Evening two'));
  await update();
  await on('Evening', 1);
  assert.equal(await words(), '1 Evening one', 'the slide on the TVs was taken out: the one before it');
  assert.deepEqual([ids(), tvLog], [windows, []]);
  console.log('PASS: an edited service is updated in place, on the same slide');

  // Blank and hidden screens stay so, and come back on the right slide.
  await page('return window.api.clearDisplays()');
  await on('Evening', 1, 'cleared');
  await saveEdited(page, EVENING, addSlide('Added while blank', 0));
  tvLog.length = 0;
  await update();
  await on('Evening', 2, 'cleared');
  assert.deepEqual(tvLog, []);
  await page('return window.api.showDisplays()');
  await on('Evening', 2);
  assert.equal(await words(), '2 Evening one');
  await page('return window.api.stopPresentation()');
  await on('Evening', 2, 'hidden');
  await saveEdited(page, EVENING, addSlide('Added while hidden', 0));
  tvLog.length = 0;
  await update();
  await on('Evening', 3, 'hidden');
  assert.deepEqual(tvLog, []);
  await page('return window.api.showDisplays()');
  await on('Evening', 3);
  assert.deepEqual([await words(), ids()], ['3 Evening one', windows]);
  console.log('PASS: an update leaves blank screens blank and hidden ones hidden');

  // Hidden screens start again; the old windows go only after the new ones are up.
  await page('return window.api.stopPresentation()');
  await until(async () => (await state()).phase === 'hidden', 'hidden');
  tvLog.length = 0;
  const again = await page(`return window.libreShowHost.showSwitch({ syncId: ${JSON.stringify(MORNING)} })`);
  assert.deepEqual([again.switched, again.sameScreens], [true, false], again.error);
  await on('Morning', 0);
  await until(() => ids().length === windows.length, 'only the new windows');
  assert.ok(ids().every(id => !windows.includes(id)));
  assert.ok(tvLog.findLastIndex(line => line.startsWith('show')) < tvLog.findIndex(line => line.startsWith('closed')), tvLog.join(', '));
  console.log('PASS: other screens start again behind the old picture');

  await page('return window.api.endPresentation()');
  await until(async () => (await state()).phase === 'idle' && ids().length === 0, 'ended by one End');
  console.log('PASS: one End ends it');
}

run().then(() => { fs.writeFileSync(process.env.SWITCH_RESULT, 'ok'); app.exit(0); }, error => { console.error(error.stack); app.exit(1); });
