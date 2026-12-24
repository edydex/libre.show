/** Shown while the TVs run an earlier copy of the service than the one saved. */
export default function ChangedNotice({ screens, onStartAgain }) {
  return <div className="show-changed" role="status">
    <p>This service was changed. The TVs, and the slides here, are still the earlier version.</p>
    {screens.needsEnd && <p className="muted">{screens.error} The TVs go dark for a few seconds, then come back to this slide.</p>}
    <button type="button" className="button button--primary" disabled={Boolean(screens.busy)} onClick={screens.needsEnd ? onStartAgain : screens.update}>
      {screens.busy || (screens.needsEnd ? 'Start the screens again' : 'Update the TVs')}</button>
  </div>
}
