// Arrows, plus, minus and close, drawn. As letters (‹ × −) they sit low in every font, by a
// different amount in each, and could not be centered in a button.
const PATHS = { back: 'M15 5l-7 7 7 7', forward: 'M9 5l7 7-7 7', plus: 'M12 5v14M5 12h14', minus: 'M5 12h14', close: 'M6 6l12 12M18 6L6 18' }

export default function Symbol({ name }) {
  return <svg className={`symbol symbol--${name}`} viewBox="0 0 24 24" aria-hidden="true"><path d={PATHS[name]} /></svg>
}
