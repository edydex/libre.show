// Where the presenter is in a service, kept through edits: by the slides themselves, not by their
// numbers, which change as soon as a slide is added or taken out before them.

/** The slide on screen and the ones before it, nearest first. */
export const placeOf = (slides, index) => ({ index, trail: slides.slice(Math.max(0, index - 39), index + 1).map(slide => slide.id).reverse() })

/**
 * That place in another copy of the service: the same slide wherever it is now, or, when it was
 * taken out, the nearest one before it that is still there. A bare number (kept by an earlier
 * version of this page) stays that number.
 */
export function findPlace(slides, place) {
  const at = new Map(slides.map((slide, index) => [slide.id, index]))
  for (const id of place?.trail || []) if (at.has(id)) return at.get(id)
  return Math.min(Math.max(0, Number(place?.index ?? place) || 0), Math.max(0, slides.length - 1))
}

/** Whether two copies of a service put the same slides on the same screens (notes for the operator aside). */
export function sameSlides(one, two) {
  const drawn = deck => JSON.stringify([deck.screens, deck.stage, deck.project.presentation ?? null,
    deck.slides.map(({ cue: { operatorNotes: _notes, ...cue } }) => cue)])
  return one === two || drawn(one) === drawn(two)
}
