// Which Bible translation each language gets unless someone picks another: for new Bible slides and
// for a passage put on the TVs with the Bible button. Kept on this computer (or in this browser).

const KEY = 'libre-show:bible-defaults'

/** The languages the screens show. The stage-facing screen follows Russian, as its slides do. */
export const LANGUAGES = [
  { code: 'en', screen: 'english', name: 'English' },
  { code: 'ru', screen: 'russian', name: 'Русский' },
]

export function readBibleDefaults() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY))
    return saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {}
  } catch { return {} }
}

/** Sets (or, with no id, forgets) one language's default; returns all of them. */
export function saveBibleDefault(code, id) {
  const next = { ...readBibleDefaults() }
  if (id) next[code] = id
  else delete next[code]
  try { localStorage.setItem(KEY, JSON.stringify(next)) } catch { /* storage full or off */ }
  return next
}

/** The translations of one language in the church's Bible list (an edition without a language fits any). */
export const editionsOf = (catalog, code) => (catalog?.translations || []).filter(edition => !edition.language || edition.language === code)

/** A language's translation: the chosen default while the Bible list has it, else the language's first. */
export function defaultTranslation(catalog, code, saved = readBibleDefaults()) {
  const list = catalog?.translations || []
  if (saved[code] && list.some(edition => edition.id === saved[code])) return saved[code]
  return list.find(edition => edition.language === code)?.id || list[0]?.id || ''
}

/**
 * The passage each TV shows: its own screen's language; the stage-facing screen and any screen
 * without a language of its own get the Russian one, as their slides do.
 */
export function passageForScreen(passage, screen) {
  const by = passage?.passagesByChannel || {}
  return by[screen] || by.media || by.russian || by.english || null
}
