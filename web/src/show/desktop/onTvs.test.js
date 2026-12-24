import { describe, expect, it } from 'vitest'
import { onTvs } from './onTvs.js'

const morning = { projectId: 'morning', revisionId: '1', title: 'Morning' }
const state = more => ({ phase: 'live', totalCues: 5, service: morning, starting: false, ...more })

describe('what is on the TVs, for the page that is open', () => {
  it('knows its own service, also when the page is opened after it started', () => {
    for (const phase of ['live', 'cleared', 'hidden', 'interrupted']) {
      expect(onTvs(state({ phase }), 'morning')).toEqual({ phase, starting: false, other: null })
    }
  })
  it('never calls its own service another one while the screens start', () => {
    // The desktop reports a show that is starting as hidden, with its slides already counted.
    expect(onTvs(state({ phase: 'hidden', starting: true }), 'morning')).toEqual({ phase: 'off', starting: true, other: null })
  })
  it('names the other service', () => {
    expect(onTvs(state(), 'evening')).toEqual({ phase: 'off', starting: false, other: { projectId: 'morning', title: 'Morning' } })
    expect(onTvs(state({ service: { ...morning, title: '' } }), 'evening').other.title).toBe('Another service')
  })
  it('asks about another service only once it is on the TVs', () => {
    expect(onTvs(state({ phase: 'hidden', starting: true }), 'evening').other).toBe(null)
  })
  it('tells PowerPoint presentations from services', () => {
    expect(onTvs(state({ service: null }), null)).toEqual({ phase: 'live', starting: false, other: null })
    expect(onTvs(state(), null).other.title).toBe('Morning')
    expect(onTvs(state({ service: null }), 'evening').other).toEqual({ projectId: null, title: 'PowerPoint' })
  })
  it('sees nothing when no show is running', () => {
    for (const none of [null, state({ phase: 'idle' }), state({ totalCues: 0 })]) expect(onTvs(none, 'morning').phase).toBe('off')
    expect(onTvs(state({ phase: 'idle' }), 'evening').other).toBe(null)
  })
})
