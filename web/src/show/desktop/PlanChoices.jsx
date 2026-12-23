import { useState } from 'react'
import { screenName } from '../core.js'

/** The choices a plan asks for: which screens to leave out, or which language the one TV shows. */
export function usePlanChoices(plan) {
  const [leftOut, setLeftOut] = useState(null) // null: as the desktop suggests
  const [singleRoleId, setSingleRoleId] = useState('')
  const leaving = leftOut ?? plan?.suggestedLeftOut ?? []
  return {
    leaving,
    toggle: id => setLeftOut(leaving.includes(id) ? leaving.filter(other => other !== id) : [...leaving, id]),
    singleRoleId,
    setSingleRoleId,
    options: { leftOutScreenIds: plan?.missingScreens ? leaving : plan?.leftOutScreenIds, singleRoleId: singleRoleId || undefined },
  }
}

export default function PlanChoices({ plan, choices }) {
  return <>
    {plan && !plan.ready && plan.issues.length > 0 && <ul className="show-screens__issues" role="alert">
      {plan.issues.map(issue => <li key={issue}>{issue}</li>)}
    </ul>}
    {plan?.missingScreens > 0 && <fieldset className="show-present__screens">
      <legend>Leave out for this service</legend>
      {[...plan.screens, ...plan.leftOutScreenIds].filter((id, at, all) => all.indexOf(id) === at).map(id => <label key={id} className="show-present__screen">
        <input type="checkbox" checked={choices.leaving.includes(id)} onChange={() => choices.toggle(id)} />
        <span><strong>{screenName(id)}</strong></span>
      </label>)}
    </fieldset>}
    {plan?.singleScreen && plan.singleRoles.length > 1 && <label className="field"><span>The one TV shows</span>
      <select value={choices.singleRoleId || plan.singleRoles[0].id} onChange={event => choices.setSingleRoleId(event.target.value)}>
        {plan.singleRoles.map(role => <option key={role.id} value={role.id}>{screenName(role.id) || role.name}</option>)}
      </select></label>}
  </>
}
