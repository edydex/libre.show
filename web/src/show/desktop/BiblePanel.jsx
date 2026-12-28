import { useEffect, useMemo, useRef, useState } from 'react'
import { churchApi } from '../../lib/church.js'
import { failureText } from '../../lib/toast.js'
import { loadShowCore } from '../core.js'
import { passageChoices, passageName } from '../editing.js'
import { defaultTranslation, editionsOf, LANGUAGES, passageForScreen } from '../bibleDefaults.js'
import { desktop } from './desktop.js'
import { desktopMessage } from './useDesktopScreens.js'

const verseText = passage => (Array.isArray(passage?.verses) ? passage.verses.map(verse => `${verse.number ?? ''} ${verse.text}`.trim()).join(' ') : passage?.text || '')

/**
 * A Bible passage on the TVs, over the slides: each TV in its own language, in that language's
 * translation (Settings → Languages, or picked here). Typed as for a Bible slide; Enter looks it up,
 * Enter again shows it. The same Bible list as new Bible slides (offline: the Bibles on this computer).
 */
export default function BiblePanel({ screens, autoFocus = false }) {
  const [core, setCore] = useState(null)
  const [catalog, setCatalog] = useState(null)
  const [typed, setTyped] = useState('')
  const [picked, setPicked] = useState('')
  const [chosen, setChosen] = useState({})
  const [found, setFound] = useState(null) // { name, passage } looked up, not yet shown
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const showButton = useRef(null)
  const live = screens.bible?.phase === 'live' || screens.bible?.phase === 'preparing'
  const running = screens.phase !== 'off'

  useEffect(() => {
    let alive = true
    loadShowCore().then(({ core: next }) => alive && setCore(next), () => {})
    churchApi('community/service-documents/library/bible-passage').then(result => {
      if (!alive) return
      setCatalog(result)
      setChosen(Object.fromEntries(LANGUAGES.map(language => [language.code, defaultTranslation(result, language.code)])))
    }, reason => { if (alive) { setCatalog({ translations: [], books: [] }); setError(failureText(reason)) } })
    return () => { alive = false }
  }, [])
  useEffect(() => { if (found) showButton.current?.focus() }, [found])

  const choices = useMemo(() => core && catalog ? passageChoices(core, catalog, typed, { oneChapter: true }) : [], [core, catalog, typed])
  const usable = choices.filter(choice => !choice.invalidReason)
  const resolved = (usable.length === 1 && choices.length === 1 ? usable[0] : usable.find(choice => choice.book === picked)) || null
  const status = resolved ? passageName(resolved) : !typed.trim() ? 'For example John 3:16-18.'
    : choices.length > 1 ? 'Which book did you mean?' : choices[0]?.invalidReason || 'Type a book, chapter and verses, for example John 3:16.'

  const lookUp = async event => {
    event?.preventDefault()
    if (found) { await show(); return }
    if (!resolved) return
    setBusy('look'); setError('')
    try {
      const { bookId, chapter, startVerse, endVerse, verseNumbers } = resolved
      const result = await churchApi('community/service-documents/library/bible-passage', { method: 'POST', body: {
        schemaVersion: 1, bookId, chapter, startVerse, endVerse, ...(verseNumbers ? { verseNumbers } : {}),
        translations: { english: chosen.en, russian: chosen.ru } } })
      setFound({ name: passageName(resolved), passage: result.passage })
    } catch (reason) { setError(failureText(reason)) }
    setBusy('')
  }
  const show = async () => {
    if (!found) return
    setBusy('show'); setError('')
    try {
      const outputs = screens.outputs
      const passages = Object.fromEntries(outputs.map(output => [output.id, passageForScreen(found.passage, output.screen)]))
      const result = await desktop.showBiblePassage({ passages, targetOutputIds: outputs.map(output => output.id) })
      if (!result?.success) throw new Error(result?.message || 'The passage could not be shown.')
      setFound(null); setTyped(''); setPicked('')
    } catch (reason) { setError(desktopMessage(reason)) }
    setBusy('')
  }
  const back = async () => { setBusy('back'); setError(''); try { await desktop.hideBiblePassage() } catch (reason) { setError(desktopMessage(reason)) } setBusy('') }

  if (!running) return <p className="muted">Start the screens to put a Bible passage on the TVs.</p>
  return <div className="stack show-bible">
    {live && <div className="show-bible__live" role="status">
      <span><strong>{screens.bible?.reference || 'A passage'}</strong> is on the TVs.</span>
      <button type="button" className="button button--primary" disabled={Boolean(busy)} onClick={back}>Back to the slides</button>
    </div>}
    {!catalog || !core ? <p className="muted">Loading the Bible list…</p> : <form className="stack" onSubmit={lookUp}>
      <label className="field"><span>{live ? 'Another passage' : 'Passage'}</span>
        <input autoFocus={autoFocus} value={typed} placeholder="John 3:16-18" autoComplete="off" aria-describedby="bible-live-status"
          onChange={event => { setTyped(event.target.value); setPicked(''); setFound(null) }} /></label>
      <p id="bible-live-status" className="show-add__status" role="status">{status}</p>
      {!resolved && choices.length > 1 && <div className="show-add__books" role="group" aria-label="Books">
        {choices.map(choice => <button key={choice.book} type="button" className="button" disabled={Boolean(choice.invalidReason)}
          onClick={() => { setPicked(choice.book); setFound(null) }}>{choice.book}</button>)}</div>}
      <div className="editor__row">
        {LANGUAGES.map(language => <label key={language.code} className="field"><span>{language.name}</span>
          <select aria-label={`${language.name} translation`} value={chosen[language.code] || ''} onChange={event => { setChosen(current => ({ ...current, [language.code]: event.target.value })); setFound(null) }}>
            {editionsOf(catalog, language.code).map(edition => <option key={edition.id} value={edition.id}>{edition.name || edition.id}</option>)}
          </select></label>)}
      </div>
      {found ? <div className="show-screens__passage">
        <strong>{found.name}</strong>
        {LANGUAGES.map(language => { const passage = passageForScreen(found.passage, language.screen); return passage
          ? <p key={language.code}><small className="muted">{language.name} · {passage.translationId}</small><br />{verseText(passage)}</p> : null })}
        <div className="editor__actions"><button ref={showButton} type="submit" className="button button--primary" disabled={Boolean(busy)}>{busy === 'show' ? 'Showing…' : 'Show on the TVs'}</button></div>
      </div> : <div className="editor__actions"><button type="submit" className="button" disabled={Boolean(busy) || !resolved}>{busy === 'look' ? 'Looking up…' : 'Look up'}</button></div>}
    </form>}
    {error && <p className="error" role="alert">{error}</p>}
  </div>
}
