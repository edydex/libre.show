import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { churchApi } from '../lib/church.js'
import { failureText } from '../lib/toast.js'
import { SHOW_HOME } from './paths.js'
import { defaultTranslation, editionsOf, LANGUAGES, readBibleDefaults, saveBibleDefault } from './bibleDefaults.js'
import Symbol from '../components/Symbol.jsx'

/**
 * Languages: each screen's language and the Bible translation it gets by default, for new Bible
 * slides and for a passage put on the TVs with the Bible button.
 */
export default function LanguagesSection() {
  const [catalog, setCatalog] = useState(null)
  const [saved, setSaved] = useState(readBibleDefaults)
  const [error, setError] = useState('')
  useEffect(() => {
    churchApi('community/service-documents/library/bible-passage').then(setCatalog, reason => { setCatalog({ translations: [] }); setError(failureText(reason)) })
  }, [])
  return <section className="stack show-settings__section" aria-labelledby="languages-heading">
    <h2 id="languages-heading">Languages</h2>
    <p className="muted">The Bible translation each language gets unless you pick another: for new Bible slides, and for a passage put on the TVs with the Bible button. The stage-facing screen follows Русский. Kept on this computer.</p>
    {!catalog ? <p className="muted">Loading the Bible list…</p> : <div className="show-settings__languages">
      {LANGUAGES.map(language => {
        const editions = editionsOf(catalog, language.code)
        return <label key={language.code} className="field"><span>{language.name}</span>
          <select aria-label={`${language.name}: Bible translation`} value={defaultTranslation(catalog, language.code, saved)} disabled={!editions.length}
            onChange={event => setSaved(saveBibleDefault(language.code, event.target.value))}>
            {editions.map(edition => <option key={edition.id} value={edition.id}>{edition.name || edition.id}{edition.name && edition.name !== edition.id ? ` (${edition.id})` : ''}</option>)}
          </select></label>
      })}
    </div>}
    {error && <p className="error" role="alert">{error}</p>}
  </section>
}

/** The same, as a page of its own (libre.show in a browser, from the account menu). */
export function LanguagesPage() {
  return <div className="app show-home show-settings">
    <header className="app__header">
      <Link to={SHOW_HOME} className="button"><Symbol name="back" /><span>Services</span></Link>
      <span className="app__church">Languages<small>libre.show</small></span>
    </header>
    <main className="app__main stack"><LanguagesSection /></main>
  </div>
}
