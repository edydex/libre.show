import { desktop } from './desktop.js'
import LiveTools from './LiveTools.jsx'
import PlanChoices, { usePlanChoices } from './PlanChoices.jsx'

const STATUS = { healthy: 'Showing', cleared: 'Blank', starting: 'Starting…', hidden: 'Hidden', unavailable: 'Not connected' }

/**
 * The desktop's TVs for this service: start them, see what each shows, blank them, hide them or
 * end the show. When fewer TVs are connected than the service uses, choose which screen to leave
 * out; on one TV, choose which language it shows.
 */
export default function ScreensSheet({ screens, onClose }) {
  const choices = usePlanChoices(screens.plan)
  const other = screens.otherService
  const running = screens.phase !== 'off'
  const start = () => screens.start(choices.options).then(started => { if (started) onClose() })

  return <div className="show__sheet show-present" role="dialog" aria-label="Screens">
    <div className="show__sheet-head"><strong>Screens</strong><button type="button" className="button" onClick={onClose}>Done</button></div>

    {other && <div className="show-present__blocked" role="alert">
      <p>“{other.title}” is on the TVs. End it to show these presentations.</p>
      <div className="editor__actions"><button type="button" className="button" onClick={() => screens.end()}>End “{other.title}”</button></div>
    </div>}

    {running ? <>
      <ul className="show-screens__list">
        {screens.outputs.map(output => <li key={output.id}><strong>{output.name}</strong><span className="muted">{STATUS[output.status] || output.status}</span></li>)}
      </ul>
      <div className="editor__actions">
        <button type="button" className={`button${screens.blank ? ' button--primary' : ''}`} onClick={() => (screens.blank ? screens.restore() : screens.clear())}>{screens.blank ? 'Show the slide' : 'Blank the screens'}</button>
        {screens.phase === 'hidden' && <button type="button" className="button" onClick={() => screens.restore()}>Show the screens again</button>}
        <button type="button" className="button" onClick={() => screens.end().then(onClose)}>End the show</button>
      </div>
      <LiveTools screens={screens} />
      <details className="show-present__elsewhere">
        <summary>Use the TVs for something else</summary>
        <p className="muted">Hiding takes the screen windows off the TVs and keeps your place.</p>
        <div className="editor__actions">
          <button type="button" className="button" onClick={() => screens.hide()}>Hide the screens</button>
        </div>
      </details>
    </> : !other && <>
      <p className="muted">Each screen of the service opens full screen on its own TV, as set in Settings → Screens.</p>
      <PlanChoices plan={screens.plan} choices={choices} />
      <div className="editor__actions">
        <button type="button" className="button button--primary" disabled={Boolean(screens.busy)} onClick={start}>{screens.busy || 'Start the screens'}</button>
        <button type="button" className="button" onClick={() => desktop.identifyDisplays().catch(() => {})}>Show TV numbers</button>
      </div>
    </>}

    {screens.error && <p className="error" role="alert">{screens.error}</p>}
  </div>
}
