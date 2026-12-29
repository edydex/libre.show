import PlanChoices, { usePlanChoices } from './PlanChoices.jsx'

/**
 * Asked when a service is opened while another one is on the TVs: switch to it, or only look at it.
 * The other service stays on until this one is ready, and stays when this one can't be shown.
 */
export default function SwitchTile({ screens, title, onClose }) {
  const choices = usePlanChoices(screens.plan)
  const old = screens.otherService.title
  const switchNow = () => screens.switchTo(choices.options).then(switched => { if (switched) onClose() })
  const endAndStart = async () => {
    if (await screens.end() && await screens.start()) onClose()
  }
  return <div className="show-switch" role="dialog" aria-labelledby="show-switch-title">
    <strong id="show-switch-title">“{old}” is on the TVs</strong>
    <p>Switching to “{title}” ends it. Switch services?</p>
    <PlanChoices plan={screens.plan} choices={choices} />
    {screens.error && <p className="error" role="alert">{screens.error}</p>}
    {screens.needsEnd && <p className="muted">The TVs are dark while the pictures are made.</p>}
    <div className="editor__actions">
      {screens.needsEnd
        ? <button type="button" className="button button--primary" disabled={Boolean(screens.busy)} onClick={endAndStart}>{screens.busy || `End “${old}” and start`}</button>
        : <button type="button" className="button button--primary" disabled={Boolean(screens.busy)} onClick={switchNow}>{screens.busy || 'Switch services'}</button>}
      {!screens.busy && <button type="button" className="button" onClick={() => { screens.dismissError(); onClose() }}>Not now</button>}
    </div>
  </div>
}
