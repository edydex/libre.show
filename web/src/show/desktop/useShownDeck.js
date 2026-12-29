import { useEffect, useMemo, useRef, useState } from 'react'
import { deckFromProject } from '../core.js'
import { sameSlides } from '../place.js'
import { desktopHost } from './desktop.js'

/**
 * Which copy of the service the page lists. While the desktop's TVs run the service that is the copy
 * they run, whatever was edited since: a slide picked on the page is then the slide they show. Else
 * it is the newest one.
 *
 * @param {object|null} show the newest copy, as the page loaded it
 * @param {string|null} revisionId the copy on the TVs, or null when they don't run this service
 * @param {() => Promise} reload loads the newest copy again
 * @returns {{deck: object|undefined, ready: boolean, changed: boolean}} `ready` is false for the moment
 *   it takes to read the TVs' copy (slide numbers can't be trusted yet). `changed`: the newest copy
 *   has other slides than the TVs.
 */
export function useShownDeck(show, revisionId, reload) {
  const [running, setRunning] = useState(null) // { revisionId, deck, checked }
  const newest = show?.deck
  const now = useRef({}); now.current = { newest, reload }
  const core = show?.core

  useEffect(() => {
    if (!revisionId) { setRunning(null); return undefined }
    if (!core) return undefined
    let alive = true
    ;(async () => {
      const found = await desktopHost.showRunning()
      // Already on to another copy: its own news brings this here again.
      if (!alive || found?.revisionId !== revisionId) return
      const { newest: loaded } = now.current
      const deck = deckFromProject(core, found.project, loaded)
      const same = sameSlides(deck, loaded)
      setRunning({ revisionId, deck, checked: same })
      if (same) return
      // The TVs may be the newer ones: starting takes the church's newest copy, edited elsewhere
      // after this page was opened.
      await now.current.reload().catch(() => {})
      if (alive) setRunning(current => current?.revisionId === revisionId ? { ...current, checked: true } : current)
    })().catch(reason => {
      console.warn('The service on the TVs could not be read', reason)
      if (alive) setRunning({ revisionId, deck: null, checked: false })
    })
    return () => { alive = false }
  }, [core, revisionId])

  const other = Boolean(revisionId && running?.deck && newest)
  const same = useMemo(() => !other || sameSlides(running.deck, newest), [other, running?.deck, newest])
  return { deck: same ? newest : running.deck, ready: !revisionId || running?.revisionId === revisionId, changed: !same && running.checked && running.revisionId === revisionId }
}
