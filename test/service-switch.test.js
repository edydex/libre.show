'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { ServiceSwitch, sameScreens, placeAfterEdit } = require('../src/services/show/ServiceSwitch');

/** An engine that writes down what is on the TVs at every step. */
function engine(options = {}) {
  const log = [];
  const tvs = { service: 'Morning', slide: 12, lit: true };
  const step = name => { log.push(`${name} | ${tvs.lit ? `${tvs.service} ${tvs.slide}` : 'dark'}`); options.on?.(name, tvs); };
  let active = true;
  const receipt = { undone: false };
  const e = {
    log, tvs, receipt,
    end() { active = false; tvs.lit = false; },
    authorize() { step('authorize'); if (options.locked) throw Object.assign(new Error('Locked'), { code: 'VOLUNTEER_LOCKED' }); },
    current: () => (active ? { id: 1, title: 'Morning' } : null),
    isCurrent: () => active,
    async prepare() { step('prepare'); if (options.prepare) return options.prepare(); return { ready: true, title: 'Evening' }; },
    async settle() { step('settle'); },
    async activate() { step('activate'); if (options.activate) options.activate(e); return receipt; },
    async deactivate(given) { step('deactivate'); given.undone = true; },
    canReuseScreens: () => (typeof options.reuse === 'function' ? options.reuse(e) : options.reuse !== false),
    isPlayingVideo: () => options.video === true,
    swap() { const before = { ...tvs }; step('swap'); return before; },
    async showSlide() {
      step('show');
      const answer = options.show ? options.show(e) : { accepted: true };
      if (answer.accepted) Object.assign(tvs, { service: 'Evening', slide: 0 });
      return answer;
    },
    wasInterrupted: result => result.code === 'LIVE_CUE_TRANSITION_CANCELLED' || result.code === 'OUTPUT_SESSION_REPLACED',
    async restore(before, given) { Object.assign(tvs, before); given.undone = true; step('restore'); },
    async letGo() { step('letGo'); active = false; return ['old window']; },
    load() { step('load'); },
    async start() { step('start'); if (options.start) options.start(); Object.assign(tvs, { service: 'Evening', slide: 0 }); active = true; },
    async covered() { step('covered'); },
    release(held) { step(`release ${held.length}`); e.released = held; }
  };
  return e;
}
const names = log => log.map(line => line.split(' | ')[0]);

test('the new service is ready before the old one is touched, and the TVs never go dark', async () => {
  const e = engine();
  const result = await new ServiceSwitch(e).switchTo({ syncId: 'evening' });
  assert.deepEqual(result, { switched: true, sameScreens: true });
  assert.deepEqual(names(e.log), ['authorize', 'prepare', 'settle', 'authorize', 'activate', 'swap', 'show']);
  assert.ok(e.log.every(line => line.endsWith('Morning 12')), 'every step up to the first slide leaves the old slide on');
  assert.deepEqual(e.tvs, { service: 'Evening', slide: 0, lit: true });
});

test('a service that cannot be loaded leaves the old one on the TVs, untouched', async () => {
  const e = engine({ prepare() { throw Object.assign(new Error('A picture of this service isn’t on this computer yet.'), { code: 'SERVICE_ASSETS_MISSING' }); } });
  await assert.rejects(new ServiceSwitch(e).switchTo({ syncId: 'evening' }), { code: 'SERVICE_ASSETS_MISSING' });
  assert.deepEqual(names(e.log), ['authorize', 'prepare']);
  assert.deepEqual(e.tvs, { service: 'Morning', slide: 12, lit: true });
});

test('a screen without a TV is asked about, with the old service still on', async () => {
  const plan = { ready: false, issues: ['This service uses 3 screens, but 2 TVs are connected.'] };
  const e = engine({ prepare: () => ({ ready: false, plan }) });
  assert.deepEqual(await new ServiceSwitch(e).switchTo({ syncId: 'evening' }), { switched: false, plan });
  assert.deepEqual(names(e.log), ['authorize', 'prepare']);
  assert.equal(e.tvs.service, 'Morning');
});

test('a TV that cannot show the new slide gets the old service back where it was', async () => {
  for (const show of [() => ({ accepted: false, code: 'LIVE_CUE_OUTPUT_FAILED', message: 'x' }), () => { throw new Error('window gone'); }]) {
    const e = engine({ show });
    await assert.rejects(new ServiceSwitch(e).switchTo({ syncId: 'evening' }), error => {
      assert.equal(error.code, 'SWITCH_SLIDE_FAILED');
      assert.match(error.message, /“Evening” could not be shown, so “Morning” is back on the TVs/);
      return true;
    });
    assert.deepEqual(e.tvs, { service: 'Morning', slide: 12, lit: true });
    assert.equal(e.receipt.undone, true, 'a restart of the app reopens the old service, not the failed one');
  }
});

test('blanking or ending by hand in the middle of the switch wins', async () => {
  for (const code of ['LIVE_CUE_TRANSITION_CANCELLED', 'OUTPUT_SESSION_REPLACED']) {
    const e = engine({ show: () => ({ accepted: false, code }) });
    assert.equal((await new ServiceSwitch(e).switchTo({ syncId: 'evening' })).switched, true);
    assert.ok(!names(e.log).includes('restore'), 'the old service must not come back over a blank or ended screen');
  }
});

test('a show ended while the new service was getting ready is not started again', async () => {
  for (const when of ['settle', 'activate']) {
    const e = engine({ on(name) { if (name === when) e.end(); } });
    await assert.rejects(new ServiceSwitch(e).switchTo({ syncId: 'evening' }), { code: 'SWITCH_SHOW_CHANGED' });
    assert.ok(!names(e.log).some(name => ['swap', 'letGo', 'start'].includes(name)));
    if (when === 'activate') assert.equal(e.receipt.undone, true);
  }
});

test('with other screens, the old picture stays up until the new windows cover it', async () => {
  const e = engine({ reuse: false });
  assert.deepEqual(await new ServiceSwitch(e).switchTo({ syncId: 'evening' }), { switched: true, sameScreens: false });
  assert.deepEqual(names(e.log), ['authorize', 'prepare', 'settle', 'authorize', 'activate', 'letGo', 'load', 'start', 'covered', 'release 1']);
  assert.equal(e.log.find(line => line.startsWith('start')), 'start | Morning 12');
});

test('when those screens will not start, it says the TVs are off and leaves no old window behind', async () => {
  const e = engine({ reuse: false, start() { throw new Error('TV unplugged'); } });
  await assert.rejects(new ServiceSwitch(e).switchTo({ syncId: 'evening' }), error => {
    assert.equal(error.code, 'SWITCH_START_FAILED');
    assert.match(error.message, /the TVs are off now/);
    return true;
  });
  assert.deepEqual(e.released, ['old window']);
});

test('a locked volunteer cannot switch, and two switches never run at once', async () => {
  const locked = engine({ locked: true });
  await assert.rejects(new ServiceSwitch(locked).switchTo({ syncId: 'evening' }), { code: 'VOLUNTEER_LOCKED' });
  assert.deepEqual(names(locked.log), ['authorize']);

  const switcher = new ServiceSwitch(engine());
  const first = switcher.switchTo({ syncId: 'evening' });
  await assert.rejects(switcher.switchTo({ syncId: 'other' }), { code: 'SWITCH_BUSY' });
  assert.equal((await first).switched, true);
  assert.equal((await switcher.switchTo({ syncId: 'evening' })).switched, true, 'and the next one may start after');
});

test('an edited service is updated in place: the same windows, nothing ended or started', async () => {
  const e = engine({ prepare: () => ({ ready: true, update: true, title: 'Morning' }) });
  assert.deepEqual(await new ServiceSwitch(e).switchTo({ syncId: 'morning' }), { switched: true, sameScreens: true, updated: true });
  assert.deepEqual(names(e.log), ['authorize', 'prepare', 'settle', 'authorize', 'activate', 'swap', 'show']);
});

test('nothing happens when the TVs already have the newest version', async () => {
  const e = engine({ prepare: () => ({ ready: true, update: true, unchanged: true }) });
  assert.deepEqual(await new ServiceSwitch(e).switchTo({ syncId: 'morning' }), { switched: true, sameScreens: true, updated: true });
  assert.deepEqual(names(e.log), ['authorize', 'prepare']);
});

test('an update never starts the screens again by itself, and never cuts a video off', async () => {
  const next = { ready: true, update: true, title: 'Morning' };
  for (const [options, code] of [
    [{ prepare: () => next, reuse: false }, 'UPDATE_NEEDS_START'],
    [{ prepare: () => ({ ...next, ready: false, plan: {} }) }, 'UPDATE_NEEDS_START'],
    [{ prepare: () => next, video: true }, 'UPDATE_VIDEO_PLAYING']
  ]) {
    const e = engine(options);
    await assert.rejects(new ServiceSwitch(e).switchTo({ syncId: 'morning' }), { code });
    assert.deepEqual(names(e.log), ['authorize', 'prepare', 'settle']);
    assert.deepEqual(e.tvs, { service: 'Morning', slide: 12, lit: true });
  }
  // A TV unplugged in the last moment: the saved choice is undone too.
  let looks = 0;
  const e = engine({ prepare: () => next, reuse: () => (looks += 1) === 1 });
  await assert.rejects(new ServiceSwitch(e).switchTo({ syncId: 'morning' }), { code: 'UPDATE_NEEDS_START' });
  assert.deepEqual(names(e.log).slice(-2), ['activate', 'deactivate']);
  assert.equal(e.receipt.undone, true);
});

test('changes a TV cannot show leave the earlier version on, and say so', async () => {
  const e = engine({ prepare: () => ({ ready: true, update: true, title: 'Morning' }), show: () => ({ accepted: false, code: 'LIVE_CUE_OUTPUT_FAILED' }) });
  await assert.rejects(new ServiceSwitch(e).switchTo({ syncId: 'morning' }), { code: 'SWITCH_SLIDE_FAILED', message: 'The changes could not be shown, so the earlier version is still on the TVs.' });
  assert.deepEqual(e.tvs, { service: 'Morning', slide: 12, lit: true });
});

test('an edited service stays on its slide, wherever that went', () => {
  const old = ['a', 'b', 'c', 'd'];
  assert.equal(placeAfterEdit(old, 2, ['a', 'new', 'b', 'c', 'd']), 3, 'one added before it');
  assert.equal(placeAfterEdit(old, 2, ['c', 'a', 'b', 'd']), 0, 'moved');
  assert.equal(placeAfterEdit(old, 2, ['a', 'b', 'd']), 1, 'taken out: the one before, not the one after');
  assert.equal(placeAfterEdit(old, 2, ['a', 'new', 'd']), 0);
  assert.equal(placeAfterEdit(old, 2, ['x', 'y']), 0, 'nothing left of it');
});

test('nothing on the TVs: start instead of switching', async () => {
  const e = engine(); e.end();
  await assert.rejects(new ServiceSwitch(e).switchTo({ syncId: 'evening' }), { code: 'NO_ACTIVE_SHOW' });
});

test('the open windows are kept only for the same screens on the same TVs', () => {
  const plan = (...outputs) => ({ outputs: outputs.map(([id, displayId, renderer = 'native-cue']) => ({ id, displayId, renderer })) });
  assert.equal(sameScreens(plan(['en', 2], ['ru', 3]), plan(['ru', '3'], ['en', '2'])), true);
  assert.equal(sameScreens(plan(['en', 2], ['ru', 3]), plan(['en', 2])), false, 'one screen fewer');
  assert.equal(sameScreens(plan(['en', 2], ['ru', 3]), plan(['en', 3], ['ru', 2])), false, 'the TVs changed places');
  assert.equal(sameScreens(plan(['en', 2, 'slides']), plan(['en', 2])), false, 'PowerPoint pictures use another kind of window');
  assert.equal(sameScreens(plan(), plan()), false);
});

// The engine itself runs only inside Electron, so these read its source.
const mainSource = fs.readFileSync(path.join(__dirname, '../main.js'), 'utf8');
const engineStep = (from, to) => {
  const start = mainSource.indexOf(from, mainSource.indexOf('const serviceSwitch = new ServiceSwitch({'));
  const end = mainSource.indexOf(to, start);
  assert.ok(start >= 0 && end > start, `${from} … ${to}`);
  return mainSource.slice(start, end);
};

test('getting the new service ready touches nothing the running show uses', () => {
  const prepare = engineStep('async prepare({', 'async settle() {');
  assert.match(prepare, /requirePublishableService\(selected\)[\s\S]*showPackagePublisher\.publish\(/);
  assert.doesNotMatch(prepare, /appState\.\w+ = |installPreparedPresentations|destroyOutputWindows|clearAllDisplays|hideDisplayWindows|activateCurrentPreparedService/);
});

test('a failed slide is left to the switch, which puts the old one back instead of a black screen', () => {
  assert.match(engineStep('async showSlide(', 'wasInterrupted'), /callerRecovers: true/);
  const confirmed = mainSource.slice(mainSource.indexOf('async function goToSlideConfirmed('));
  const kept = confirmed.indexOf('if (callerRecovers) return failure;');
  assert.ok(kept > 0 && kept < confirmed.indexOf('hideDisplayWindows();') && kept < confirmed.indexOf('clearAllDisplays();'));
});

test('switching is asked by the window on this computer only, and obeys the volunteer lock', () => {
  const handler = mainSource.slice(mainSource.indexOf("ipcMain.handle('libreShow:show:switch'"));
  assert.ok(handler.indexOf('requireControlSender(event)') < handler.indexOf('serviceSwitch.switchTo('));
  assert.match(engineStep('authorize() {', 'current() {'), /authorizeLocalShowCommand\('session\.end'\)/);
});
