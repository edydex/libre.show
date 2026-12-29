import { beforeAll, describe, expect, test } from 'vitest'
import { addSlide, canvasObjects, deckFor, documentSourceFor, guidedProject, rowsFor, withCanvas, withEveryCanvas } from './editing.js'
import { arrangeTable, cellBeside, draggedWidths, newTable, tablesIn, tableWith, withColumn, withLines, withoutColumn, withoutRow, withoutTable, withRow } from './table.js'

let core
const blank = () => ({ schemaVersion: 1, kind: 'syncshow-service-project', id: 'service-test', title: 'Sunday', serviceDate: '2027-01-03',
  createdAt: '2027-01-01T00:00:00.000Z', updatedAt: '2027-01-01T00:00:00.000Z', revision: 1, preferredProfileId: 'main-sanctuary',
  channelIds: ['english', 'russian', 'media'], channels: { english: { id: 'english', label: 'English', language: 'en' },
    russian: { id: 'russian', label: 'Russian', language: 'ru' }, media: { id: 'media', label: 'Media', language: 'und' } },
  rootItemIds: [], items: {}, resources: {}, assets: {}, presetPack: { id: 'main-sanctuary', version: 1, sha256: null } })

beforeAll(async () => {
  core = (await import('../../vendor/show-core/show-core.js')).default
  const layout = await import('../../vendor/show-core/canvas-layout.js')
  globalThis.SyncShowCanvasLayout ||= layout.default?.BRACE_PATH ? layout.default : layout
  await import('../../vendor/show-core/native-cue-renderer.js')
})

const words = (objects, id) => { const table = tablesIn(objects).find(item => item.id === id)
  return table.rows.map(row => table.columns.map(column => table.cells.find(cell => cell.row === row && cell.column === column)?.object.text)) }
const fill = (objects, list) => objects.map((object, index) => ({ ...object, text: list[index] ?? '' }))

describe('tables on free-form slides', () => {
  test('a table slide has the same empty cells on every screen, saved as text boxes any version accepts', () => {
    const { id, project } = addSlide(core, blank(), 'table', null)
    const english = canvasObjects(project, id, 'english')
    expect(english).toHaveLength(6)
    expect(english.every(object => object.type === 'text' && object.text === '')).toBe(true)
    expect(canvasObjects(project, id, 'russian')).toEqual(english)
    expect(canvasObjects(project, id, 'media')).toEqual(english)
    const [table] = tablesIn(english)
    expect([table.rows.length, table.columns.length, table.lines]).toEqual([3, 2, 'all'])
    expect(table.x[0]).toBeCloseTo(0.06, 4); expect(table.x[2]).toBeCloseTo(0.94, 4)
    expect(() => documentSourceFor(core, project)).not.toThrow()
  })

  test('rows are as high as their words, and a full table moves up, then gets smaller text', () => {
    const cells = fill(newTable(), ['A', 'B', 'one\ntwo\nthree', 'C']), { id } = tablesIn(cells)[0]
    const { objects, smaller } = arrangeTable(cells, id), [table] = tablesIn(objects)
    expect(smaller).toBe(false)
    expect(table.y[2] - table.y[1]).toBeGreaterThan(2 * (table.y[1] - table.y[0]))
    const low = tablesIn(arrangeTable(objects, id, undefined, { top: 0.9 }).objects)[0]
    expect(low.y.at(-1)).toBeCloseTo(1, 4)
    const full = arrangeTable(fill(objects, ['A', 'B', Array(20).fill('line').join('\n')]), id)
    expect(full.smaller).toBe(true)
    expect(new Set(full.objects.map(object => object.fontSize)).size).toBe(1)
    expect(full.objects[0].fontSize).toBeLessThan(56)
    expect(full.objects.every(object => object.frame.y + object.frame.height <= 1.000001)).toBe(true)
  })

  test('rows and columns are added beside the chosen one and removed, on every screen, keeping the words', () => {
    let { id, project } = addSlide(core, blank(), 'table', null)
    project = withCanvas(core, project, id, 'english', fill(canvasObjects(project, id, 'english'), ['God', 'Man', 'holy', 'sinful', 'gives', 'receives']))
    project = withCanvas(core, project, id, 'russian', fill(canvasObjects(project, id, 'russian'), ['Бог', 'Человек', 'свят', 'грешен', 'даёт', 'принимает']))
    const table = tablesIn(canvasObjects(project, id, 'english'))[0]
    const added = withEveryCanvas(core, project, id, list => arrangeTable(withRow(list, table.id, table.rows[0], 'new'), table.id).objects)
    expect(words(canvasObjects(added, id, 'english'), table.id)).toEqual([['God', 'Man'], ['', ''], ['holy', 'sinful'], ['gives', 'receives']])
    for (const screen of ['russian', 'media']) expect(words(canvasObjects(added, id, screen), table.id)).toEqual([['Бог', 'Человек'], ['', ''], ['свят', 'грешен'], ['даёт', 'принимает']])
    // Under the headings comes an ordinary row.
    expect(canvasObjects(added, id, 'english').filter(object => object.id.includes('-new-')).map(object => [object.color, object.align])).toEqual([['#ffffff', 'left'], ['#ffffff', 'left']])
    const wide = withEveryCanvas(core, project, id, list => withColumn(list, table.id, table.columns[0], 'mid'))
    expect(words(canvasObjects(wide, id, 'russian'), table.id)[0]).toEqual(['Бог', '', 'Человек'])
    const three = tablesIn(canvasObjects(wide, id, 'english'))[0]
    expect(three.x[0]).toBeCloseTo(table.x[0], 4); expect(three.x.at(-1)).toBeCloseTo(table.x.at(-1), 4)
    const back = withEveryCanvas(core, wide, id, list => withoutColumn(list, table.id, 'mid'))
    expect(words(canvasObjects(back, id, 'english'), table.id)).toEqual([['God', 'Man'], ['holy', 'sinful'], ['gives', 'receives']])
    expect(tablesIn(canvasObjects(back, id, 'english'))[0].x[1]).toBeCloseTo(table.x[1], 4)
    expect(words(withoutRow(canvasObjects(project, id, 'english'), table.id, table.rows[1]), table.id)).toEqual([['God', 'Man'], ['gives', 'receives']])
    expect(withoutTable(canvasObjects(project, id, 'english'), table.id)).toEqual([])
    expect(() => documentSourceFor(core, added)).not.toThrow()
  })

  test('column widths stay usable however far a line is dragged', () => {
    const [table] = tablesIn(newTable())
    expect(draggedWidths(table, 0, 0.1).map(width => Number(width.toFixed(3)))).toEqual([0.54, 0.34])
    expect(draggedWidths(table, 0, 5)[1]).toBeCloseTo(0.08, 4)
    expect(draggedWidths(table, 0, -5)[0]).toBeCloseTo(0.08, 4)
    expect(draggedWidths(table, 1, 5)[1]).toBeCloseTo(0.5, 4)
  })

  test('Tab goes through the cells in order; the lines can be all, inside or none', () => {
    const cells = newTable(), [table] = tablesIn(cells), { tableLines } = globalThis.SyncShowNativeCueRenderer
    expect(cellBeside(table, cells[1].id, 1)).toBe(cells[2].id)
    expect(cellBeside(table, cells[0].id, -1)).toBe(null)
    expect(cellBeside(table, cells[5].id, 1)).toBe(null)
    const count = list => (tableLines(tablesIn(list)[0]).match(/M/g) || []).length
    expect([cells, withLines(cells, table.id, 'inside'), withLines(cells, table.id, 'none')].map(count)).toEqual([7, 3, 0])
    expect(tableWith(withLines(cells, table.id, 'none'), cells[0].id)).toBe(null)
  })

  test('a language without words shows its own empty table while editing, and borrows the other on its screen', () => {
    let { id, project } = addSlide(core, blank(), 'table', null)
    project = withCanvas(core, project, id, 'english', fill(canvasObjects(project, id, 'english'), ['God', 'Man']))
    const row = rowsFor(core, project, 'russian').find(item => item.itemId === id)
    const first = shown => deckFor(core, shown, 'service-test').slides[0].cue.channels.russian.blocks[0].objects.map(object => object.text.replace('\u200b', ''))
    expect(first(project).slice(0, 2)).toEqual(['God', 'Man'])
    expect(first(guidedProject(project, row, 'russian', [])).slice(0, 2)).toEqual(['', ''])
    expect(canvasObjects(project, id, 'russian').every(object => object.text === '')).toBe(true)
  })
})
