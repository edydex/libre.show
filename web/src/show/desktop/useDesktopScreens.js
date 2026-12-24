// In the desktop app, Show runs the church's TVs itself: each screen is its own window on its TV,
// and the desktop (not this page) decides what is on them. This page starts them, follows the
// slide they show, and moves them on. The steps are the classic panel's: the service (the copy
// kept on this computer) goes into the desktop's project store, is published for Show, the TVs are
// planned with the venue's screen setup, and Show starts.
import { useCallback, useEffect, useRef, useState } from 'react'
import { desktop, desktopHost } from './desktop.js'
import { onTvs } from './onTvs.js'

/** "Error invoking remote method 'x': Error: The words" → "The words". */
export const desktopMessage = reason => String(reason?.message || reason || 'That did not work. Please try again.')
  .replace(/^Error invoking remote method '[^']+':\s*/, '').replace(/^(?:[A-Za-z]*Error:\s*)+/, '')

/**
 * The desktop's screens for one service: { phase, index, outputs, busy, error, plan, ... }.
 * `revisionId` names the copy of this service the TVs run (an edit since then is not on them until
 * `update`). `phase` is 'off' (nothing on the TVs), or the desktop's: 'live', 'cleared' (blank), 'hidden',
 * 'interrupted'. `index` is the slide on the TVs while they run, else null. `otherService` is
 * { title } when the TVs show something else; `switchTo` puts this service there instead.
 */
export function useDesktopScreens(syncId, deck, { powerPoint = false } = {}) {
  const [state, setState] = useState(null) // the desktop's show state
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [needsEnd, setNeedsEnd] = useState(false) // this service can't take over from the one on the TVs
  const [plan, setPlan] = useState(null)
  const last = useRef(-1)
  // PowerPoint presentations (two files, one per language) run without a service.
  const enabled = Boolean(desktop && (syncId || powerPoint))

  const take = useCallback(next => {
    if (!next) return
    // Older news is dropped: the desktop numbers each change.
    if (Number.isInteger(next.revision) && next.revision < last.current) return
    if (Number.isInteger(next.revision)) last.current = next.revision
    setState(next)
  }, [])

  useEffect(() => {
    if (!enabled) return undefined
    let alive = true
    desktop.getShowState().then(next => alive && take(next)).catch(() => {})
    const stop = desktop.onShowStateChanged(change => take(change?.state || change))
    return () => { alive = false; stop?.() }
  }, [enabled, take])

  // Until the service is read, the page can't tell whether it is the one on the TVs.
  const projectId = powerPoint ? null : deck?.project?.id
  const { phase, starting, other } = onTvs(projectId === undefined ? null : state, projectId)
  const running = phase !== 'off'
  const index = running && Number.isInteger(state.currentCue?.index) ? state.currentCue.index : null

  /** Asks the desktop what starting would do: which TV shows which screen, and what is in the way. */
  const check = useCallback(async (options = {}) => {
    if (!enabled) return null
    const next = await desktopHost.showPlan({ ...options, sourceMode: options.sourceMode || 'syncshow' })
    setPlan(next)
    return next
  }, [enabled])

  /** Gets the service ready for Show (the latest copy, its pictures, its slides drawn for the TVs). */
  const prepare = useCallback(async () => {
    if (powerPoint) return { sourceMode: 'pptx' }
    setBusy('Getting the service ready…')
    const installed = await desktopHost.showInstall(syncId)
    let sourceMode = 'syncshow'
    if (!installed.alreadyLoaded) {
      setBusy('Drawing the slides for the TVs…')
      const published = await desktop.publishServiceProject({ projectId: installed.projectId, revisionId: installed.revisionId })
      // Slides the TVs could not draw themselves were made into pictures (needs LibreOffice or PowerPoint).
      if (published?.legacyFallback) sourceMode = 'pptx'
    }
    return { ...installed, sourceMode }
  }, [syncId, powerPoint])

  const start = useCallback(async (options = {}) => {
    if (!enabled) return false
    setError('')
    try {
      const ready = await prepare()
      setBusy('Checking the TVs…')
      const next = await check({ ...options, sourceMode: ready.sourceMode })
      if (!next?.ready) { setBusy(''); return false }
      setBusy('Starting the screens…')
      const result = await desktop.startPresentation(next.request)
      if (!result?.success) throw new Error(result?.error || 'The screens could not be started.')
      if (result.showState) take(result.showState)
      setBusy('')
      return true
    } catch (reason) {
      setBusy(''); setError(desktopMessage(reason))
      return false
    }
  }, [enabled, prepare, check, take])

  /** Puts this service on the TVs instead of the one there now. False: it stayed (see plan and error). */
  const switchTo = useCallback(async (options = {}, message = 'Getting this service ready…') => {
    setError(''); setNeedsEnd(false); setBusy(message)
    try {
      const result = await desktopHost.showSwitch({ ...options, syncId })
      if (result.showState) take(result.showState)
      setPlan(result.plan || null)
      if (result.error) { setError(result.error); setNeedsEnd(['SWITCH_NEEDS_PICTURES', 'UPDATE_NEEDS_START'].includes(result.code)) }
      return result.switched
    } catch (reason) {
      setError(desktopMessage(reason))
      return false
    } finally { setBusy('') }
  }, [syncId, take])

  const act = useCallback(async (work, message = 'That did not work. Please try again.') => {
    setError('')
    try {
      const result = await work()
      if (result && result.success === false) throw new Error(result.error || message)
      if (result?.showState) take(result.showState)
      return result
    } catch (reason) { setError(desktopMessage(reason)); return null }
  }, [take])

  return {
    enabled,
    phase,
    otherService: other,
    blank: running && phase === 'cleared',
    index,
    revisionId: running ? state?.service?.revisionId || null : null,
    outputs: running ? state?.outputs || [] : [],
    bible: running ? state?.bible || null : null,
    operator: state?.operator || null,
    busy: busy || (starting ? 'Starting the screens…' : ''),
    error,
    needsEnd,
    plan,
    check,
    start,
    switchTo,
    // This service again, in its newest version, on the slide the TVs are on.
    update: () => switchTo({}, 'Getting the changes ready…'),
    goTo: target => act(() => desktop.navigateToSlide(target)),
    next: (input = 'right') => act(() => desktop.nextSlide(input)),
    previous: () => act(() => desktop.prevSlide()),
    clear: () => act(() => desktop.clearDisplays()),
    restore: () => act(() => desktop.showDisplays()),
    hide: () => act(() => desktop.stopPresentation()),
    end: () => act(() => desktop.endPresentation()),
    dismissError: () => { setError(''); setNeedsEnd(false) },
  }
}
