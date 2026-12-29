'use strict';

// Showing another service while one is on the TVs, without ending first.
//
// The order is what keeps the TVs lit: everything that can go wrong with the new service (reading
// it, its pictures, drawing its slides, finding a TV for each screen) happens while the old one is
// still running and untouched. Only then:
//
//  - when both services use the same screens on the same TVs, the open screen windows go from the
//    old service's slide to the new one's first slide, as from any slide to the next. If a TV can't
//    show it, the old service comes back where it was.
//  - otherwise the screens start again for the new service, with the old picture left on the TVs
//    until the new one is ready behind it.
//
// The service on the TVs can also be switched to itself, after it was edited: an update. It stays on
// the same slide, in the open windows, and a blank or hidden screen stays blank or hidden.
//
// main.js gives the engine's own steps (see serviceSwitchEngine there); this file only orders them.

class ServiceSwitchError extends Error {
  constructor(code, message, details = {}) {
    super(message);
    this.name = 'ServiceSwitchError';
    this.code = code;
    this.details = details;
  }
}

function fail(code, message, details) {
  throw new ServiceSwitchError(code, message, details);
}

const quoted = (service, fallback) => (service?.title ? `“${service.title}”` : fallback);

class ServiceSwitch {
  constructor(engine) {
    this.engine = engine;
    this.running = false;
  }

  /**
   * @param {object} request which service (`syncId`) and, when asked, the screens to leave out
   * @returns {Promise<{switched: boolean, sameScreens?: boolean, updated?: boolean, plan?: object}>}
   *   `switched: false` with the plan when a screen of the new service has no TV: nothing changed on
   *   the TVs. `updated` when it was the service already there, in its newest version.
   */
  async switchTo(request) {
    if (this.running) fail('SWITCH_BUSY', 'Another service is already being switched to. Wait for it to finish.');
    this.running = true;
    try {
      return await this._switch(request);
    } finally {
      this.running = false;
    }
  }

  async _switch(request) {
    const { engine } = this;
    engine.authorize();
    const old = engine.current();
    if (!old) fail('NO_ACTIVE_SHOW', 'Nothing is on the TVs. Start the screens to show this service.');

    const next = await engine.prepare(request);
    // An edit that changed nothing, or was already taken: the TVs have the newest version.
    if (next.unchanged) return { switched: true, sameScreens: true, updated: true };
    if (!next.ready && !next.update) return { switched: false, plan: next.plan };

    // Preparing takes a few seconds, and the old service may be moved on, blanked or ended meanwhile.
    await engine.settle();
    this._requireStillOn(old);
    this._requireUpdatable(next);
    engine.authorize();

    // Remembered across a restart of the app, and undone if the old service has to come back.
    const receipt = await engine.activate(next);
    try {
      this._requireStillOn(old);
      this._requireUpdatable(next);
    } catch (error) {
      await engine.deactivate(receipt);
      throw error;
    }
    return engine.canReuseScreens(next)
      ? this._sameScreens(old, next, receipt)
      : this._startAgain(old, next, receipt);
  }

  _requireStillOn(old) {
    if (this.engine.isCurrent(old)) return;
    fail('SWITCH_SHOW_CHANGED', `${quoted(old, 'The other service')} was ended or started again while this one was getting ready. Try again.`);
  }

  /** An update never starts the screens again by itself: that would leave the slide they are on. */
  _requireUpdatable(next) {
    if (!next.update) return;
    if (this.engine.isPlayingVideo()) fail('UPDATE_VIDEO_PLAYING', 'A video is on the TVs. Go to another slide first, then update the TVs.');
    if (next.ready && this.engine.canReuseScreens(next)) return;
    fail('UPDATE_NEEDS_START', 'These changes need the screens to start again.');
  }

  async _sameScreens(old, next, receipt) {
    const { engine } = this;
    const before = engine.swap(next, receipt);
    let shown;
    try {
      shown = await engine.showSlide(next);
    } catch (error) {
      shown = { accepted: false, code: error?.code || 'SWITCH_FAILED', message: error?.message };
    }
    // Blanked or ended by hand in that same moment: that wins, and the new service is the one loaded.
    if (shown.accepted === true || engine.wasInterrupted(shown)) return { switched: true, sameScreens: true, ...(next.update ? { updated: true } : {}) };

    await engine.restore(before, receipt, shown);
    if (next.update) fail('SWITCH_SLIDE_FAILED', 'The changes could not be shown, so the earlier version is still on the TVs.', { cause: shown.code || null, message: shown.message || '' });
    fail('SWITCH_SLIDE_FAILED', `${quoted(next, 'The new service')} could not be shown, so ${quoted(old, 'the other service')} is back on the TVs.`, { cause: shown.code || null, message: shown.message || '' });
  }

  async _startAgain(old, next, receipt) {
    const { engine } = this;
    // The old show ends here, but its last picture stays on the TVs until the new one covers it.
    const held = await engine.letGo();
    try {
      engine.load(next, receipt);
      await engine.start(next);
      await engine.covered();
    } catch (error) {
      fail('SWITCH_START_FAILED', `${quoted(next, 'The new service')} could not be started, and the TVs are off now. Start the screens to try again.`, { cause: error?.code || null, message: error?.message || '' });
    } finally {
      engine.release(held);
    }
    return { switched: true, sameScreens: false };
  }
}

/**
 * Whether two launch plans put the same screens on the same TVs, drawn by libre.show itself, so the
 * windows already open can go straight on to the other service.
 */
function sameScreens(oldPlan, nextPlan) {
  const old = oldPlan?.outputs || [];
  const next = nextPlan?.outputs || [];
  if (old.length === 0 || old.length !== next.length) return false;
  const byId = new Map(old.map(output => [output.id, output]));
  return next.every(output => {
    const open = byId.get(output.id);
    return Boolean(open)
      && String(open.displayId) === String(output.displayId)
      && open.renderer === 'native-cue'
      && output.renderer === 'native-cue';
  });
}

/**
 * Where a slide is in an edited copy of its service: the same slide wherever it moved to, or, when
 * it was taken out, the nearest one before it that is still there (people have already seen that one).
 */
function placeAfterEdit(oldCueIds, index, cueIds) {
  const places = new Map(cueIds.map((id, at) => [id, at]));
  for (let at = Math.min(index, oldCueIds.length - 1); at >= 0; at -= 1) {
    if (places.has(oldCueIds[at])) return places.get(oldCueIds[at]);
  }
  return 0;
}

module.exports = { ServiceSwitch, ServiceSwitchError, sameScreens, placeAfterEdit };
