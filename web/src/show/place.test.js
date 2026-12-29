import { describe, expect, it } from 'vitest'
import { findPlace, placeOf, sameSlides } from './place.js'

const slides = ids => [...ids].map((id, index) => ({ id, index, cue: { id, text: id } }))
const deck = (ids, more = {}) => ({ screens: ['english'], stage: null, project: {}, slides: slides(ids), ...more })

describe('the place in a service, after an edit', () => {
  const place = placeOf(slides('abcd'), 2)
  it('stays on the same slide when others are added, moved or taken out before it', () => {
    expect(findPlace(slides('abcd'), place)).toBe(2)
    expect(findPlace(slides('axybcd'), place)).toBe(4)
    expect(findPlace(slides('cabd'), place)).toBe(0)
    expect(findPlace(slides('cd'), place)).toBe(0)
  })
  it('goes back to the nearest slide before it when it was taken out, never ahead', () => {
    expect(findPlace(slides('abd'), place)).toBe(1)
    expect(findPlace(slides('axd'), place)).toBe(0)
  })
  it('takes a bare number from an earlier version, and never leaves the service', () => {
    expect(findPlace(slides('abcd'), 3)).toBe(3)
    expect(findPlace(slides('ab'), 3)).toBe(1)
    expect(findPlace(slides('xy'), place)).toBe(1)
    expect(findPlace(slides(''), place)).toBe(0)
    expect(findPlace(slides('ab'), null)).toBe(0)
  })
})

describe('whether the TVs already have the newest slides', () => {
  it('sees a slide added, moved or reworded, another look and another screen', () => {
    expect(sameSlides(deck('abc'), deck('abc'))).toBe(true)
    for (const other of [deck('abxc'), deck('acb'), deck('abc', { project: { presentation: { theme: 'dark' } } }), deck('abc', { screens: ['english', 'russian'] })]) expect(sameSlides(deck('abc'), other)).toBe(false)
    const reworded = deck('abc'); reworded.slides[1].cue.text = 'B'
    expect(sameSlides(deck('abc'), reworded)).toBe(false)
  })
  it('does not count a note for the operator, or the title', () => {
    const noted = deck('abc', { title: 'Another title' }); noted.slides[1].cue.operatorNotes = 'Wait for the choir'
    expect(sameSlides(deck('abc'), noted)).toBe(true)
  })
})
