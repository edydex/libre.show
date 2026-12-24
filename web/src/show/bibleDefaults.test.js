import { beforeEach, describe, expect, it } from 'vitest'
import { defaultTranslation, editionsOf, passageForScreen, readBibleDefaults, saveBibleDefault } from './bibleDefaults.js'

const catalog = { translations: [
  { id: 'BSB', language: 'en' }, { id: 'NASB95', language: 'en' }, { id: 'SYNO-W', language: 'ru' }, { id: 'OTHER' },
] }

describe('Bible defaults per language', () => {
  beforeEach(() => localStorage.clear())

  it('starts with each language’s first translation', () => {
    expect(defaultTranslation(catalog, 'en')).toBe('BSB')
    expect(defaultTranslation(catalog, 'ru')).toBe('SYNO-W')
  })

  it('uses the chosen default while the Bible list has it', () => {
    saveBibleDefault('en', 'NASB95')
    expect(defaultTranslation(catalog, 'en')).toBe('NASB95')
    saveBibleDefault('ru', 'GONE')
    expect(defaultTranslation(catalog, 'ru')).toBe('SYNO-W')
    expect(readBibleDefaults()).toEqual({ en: 'NASB95', ru: 'GONE' })
    saveBibleDefault('ru', '')
    expect(readBibleDefaults()).toEqual({ en: 'NASB95' })
  })

  it('lists a language’s translations, and editions without a language for any', () => {
    expect(editionsOf(catalog, 'ru').map(edition => edition.id)).toEqual(['SYNO-W', 'OTHER'])
  })

  it('gives each screen its own language; the stage follows Russian', () => {
    const passage = { passagesByChannel: { english: { translationId: 'BSB' }, russian: { translationId: 'SYNO-W' }, media: { translationId: 'SYNO-W' } } }
    expect(passageForScreen(passage, 'english').translationId).toBe('BSB')
    expect(passageForScreen(passage, 'russian').translationId).toBe('SYNO-W')
    expect(passageForScreen(passage, 'media').translationId).toBe('SYNO-W')
    expect(passageForScreen(passage, null).translationId).toBe('SYNO-W')
  })
})
