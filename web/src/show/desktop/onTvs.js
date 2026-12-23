// What the desktop says is on the TVs, read for the page that is open: this service, another one, or
// nothing. The desktop names the service itself, so a page never has to guess (and never calls its
// own service "another one" while the screens are still starting).

const LIVE = new Set(['live', 'cleared', 'hidden', 'interrupted'])

/**
 * @param {object|null} state the desktop's show state
 * @param {string|null} projectId the service this page has open; null on the PowerPoint page
 * @returns {{phase: string, starting: boolean, other: {projectId: string|null, title: string}|null}}
 *   `phase` is 'off' unless this page's own service is on. `starting`: it is on its way there.
 */
export function onTvs(state, projectId) {
  const nothing = { phase: 'off', starting: false, other: null }
  if (!state || !LIVE.has(state.phase) || !(state.totalCues > 0)) return nothing
  const shown = state.service || null
  const here = projectId ? shown?.projectId === projectId : !shown
  if (state.starting) return { ...nothing, starting: here }
  if (here) return { ...nothing, phase: state.phase }
  return { ...nothing, other: { projectId: shown?.projectId || null, title: shown ? shown.title || 'Another service' : 'PowerPoint' } }
}
