// A table on a free-form slide. It is saved as ordinary text boxes, one for each cell, so every
// version of libre.show (and the church website) can open and save it; the projector's renderer
// finds the cells by their IDs and draws the lines between them. Every row is as high as its
// words need, so the whole table is laid out again after a change.

const LINE_HEIGHT = 1.12, SMALLEST = 24, ROOM = { x: 24 / 1920, y: 12 / 1080 }
const NARROWEST = 0.08
export const HEADING_COLOR = '#ffc000'
const clamp = (value, low, high) => Math.min(high, Math.max(low, value))
const key = () => globalThis.crypto.randomUUID().replace(/-/g, '')
const cellId = (table, row, column, lines = table.lines) => `table-${table.id}-${lines}-${row}-${column}`

/** The tables among a slide's objects: rows and columns in order, the edges of each, and the cells. */
export const tablesIn = objects => globalThis.SyncShowNativeCueRenderer.canvasTables(objects)
export const tableWith = (objects, objectId) => tablesIn(objects).find(table => table.cells.some(cell => cell.object.id === objectId)) || null
const cellAt = (table, row, column) => table.cells.find(cell => cell.row === row && cell.column === column)?.object || null
const widthsOf = table => table.x.slice(1).map((edge, index) => edge - table.x[index])

/** How high the words are without a page to measure them on: one line for each line typed. */
const byLines = (object, width, size) => object.text.split('\n').length * size * LINE_HEIGHT / 1080

/** Measures words as the renderer draws them, in a hidden box on the slide itself (full HD). */
export function measureOn(surface, paint) {
  if (!surface) return byLines
  const known = new Map()
  return (object, width, size) => {
    const id = JSON.stringify([object.text, object.spans, width, size])
    if (!known.has(id)) {
      const box = document.createElement('div')
      Object.assign(box.style, { position: 'absolute', left: '0', top: '0', visibility: 'hidden', width: `${Math.floor(width * 1920)}px`, fontSize: `${size}px`, lineHeight: String(LINE_HEIGHT),
        whiteSpace: 'pre-wrap', overflowWrap: 'break-word', fontWeight: '400' })
      paint(box, object.text || 'A', object.spans || [])
      surface.append(box)
      // A little more than measured, so the renderer never has to make one cell's words smaller.
      known.set(id, Math.max(byLines(object, width, size), (box.scrollHeight + 4) / 1080))
      box.remove()
    }
    return known.get(id)
  }
}

/**
 * Lays a table out again: rows as high as their words need. `left`, `top`, `widths` and `size` change
 * those; without them they stay. A table that would go past the bottom moves up, and if it still
 * doesn't fit, its text gets smaller (`smaller` says so).
 */
export function arrangeTable(objects, id, measure = byLines, { left, top, widths, size } = {}) {
  const table = tablesIn(objects).find(item => item.id === id)
  if (!table) return { objects, smaller: false }
  widths ||= widthsOf(table)
  const total = widths.reduce((sum, width) => sum + width, 0)
  if (total > 1) widths = widths.map(width => width / total)
  const x0 = clamp(left ?? table.x[0], 0, Math.max(0, 1 - Math.min(1, total)))
  const wanted = clamp(size ?? Math.max(...table.cells.map(cell => cell.object.fontSize)), 16, 240)
  const heightsAt = at => table.rows.map(row => 2 * ROOM.y + Math.max(...table.columns.map((column, index) =>
    measure(cellAt(table, row, column) || { text: '', spans: [] }, widths[index] - 2 * ROOM.x, at))))
  const sum = list => list.reduce((all, value) => all + value, 0)
  let at = wanted, heights = heightsAt(at)
  while (sum(heights) > 1 && at > SMALLEST) { at = Math.max(SMALLEST, at - 2); heights = heightsAt(at) }
  // Even the smallest text is too much: the rows share the slide, and the renderer fits each cell.
  if (sum(heights) > 1) { const all = sum(heights); heights = heights.map(height => height / all) }
  const y0 = clamp(top ?? table.y[0], 0, Math.max(0, 1 - sum(heights)))
  const frames = new Map()
  for (const cell of table.cells) {
    const row = table.rows.indexOf(cell.row), column = table.columns.indexOf(cell.column)
    const x = x0 + sum(widths.slice(0, column)) + ROOM.x, y = y0 + sum(heights.slice(0, row)) + ROOM.y
    frames.set(cell.object.id, { x: clamp(x, 0, 0.99), y: clamp(y, 0, 0.99), width: clamp(widths[column] - 2 * ROOM.x, 0.01, 1 - x), height: clamp(heights[row] - 2 * ROOM.y, 0.01, 1 - y), rotation: 0 })
  }
  return { objects: objects.map(object => frames.has(object.id) ? { ...object, fontSize: at, frame: frames.get(object.id) } : object), smaller: at < wanted }
}

const emptyCell = (id, like, frame) => ({ id, type: 'text', text: '', spans: [], fontSize: like?.fontSize || 56, align: like?.align || 'left', color: like?.color || '#ffffff', frame: { rotation: 0, ...frame } })

/** An empty table: headings on top, `rows` rows in all. */
export function newTable({ columns = 2, rows = 3, top = 0.08 } = {}) {
  const table = { id: key().slice(0, 8), lines: 'all' }
  const width = 0.88 / columns, height = 0.1
  const names = count => Array.from({ length: count }, () => key().slice(0, 6))
  const across = names(columns)
  const cells = names(rows).flatMap((row, r) => across.map((column, c) => emptyCell(cellId(table, row, column), r ? null : { color: HEADING_COLOR, align: 'center' },
    { x: 0.06 + c * width + ROOM.x, y: top + r * height + ROOM.y, width: width - 2 * ROOM.x, height: height - 2 * ROOM.y })))
  return arrangeTable(cells, table.id).objects
}

/** Adds an empty row under `after` (a row's key), or a column to its right. `name` is the new one's key, the same on every screen. */
export function withRow(objects, id, after, name = key().slice(0, 6)) {
  const table = tablesIn(objects).find(item => item.id === id)
  if (!table) return objects
  const at = Math.max(0, table.rows.indexOf(after)), edge = table.y[at + 1]
  // Under the headings comes an ordinary row.
  const style = table.rows[Math.min(at === 0 ? 1 : at, table.rows.length - 1)]
  const added = table.columns.map(column => {
    const like = cellAt(table, style, column) || cellAt(table, after, column)
    return emptyCell(cellId(table, name, column), table.rows.length === 1 ? { fontSize: like?.fontSize } : like, { ...(like?.frame || {}), y: clamp(edge - 0.005, 0, 0.99), height: 0.01 })
  })
  return [...objects, ...added]
}

export function withColumn(objects, id, after, name = key().slice(0, 6)) {
  const table = tablesIn(objects).find(item => item.id === id)
  if (!table) return objects
  const at = Math.max(0, table.columns.indexOf(after)), count = table.columns.length, widths = widthsOf(table), total = table.x.at(-1) - table.x[0]
  const added = table.rows.map(row => {
    const like = cellAt(table, row, after)
    return emptyCell(cellId(table, row, name), like, { ...(like?.frame || {}), x: clamp(table.x[at + 1] - 0.005, 0, 0.99), width: 0.01 })
  })
  const shares = widths.map(width => width * count / (count + 1))
  shares.splice(at + 1, 0, total / (count + 1))
  return arrangeTable([...objects, ...added], id, byLines, { left: table.x[0], widths: shares }).objects
}

export function withoutRow(objects, id, row) {
  const table = tablesIn(objects).find(item => item.id === id)
  if (!table) return objects
  const gone = new Set(table.cells.filter(cell => cell.row === row).map(cell => cell.object.id))
  return objects.filter(object => !gone.has(object.id))
}

export function withoutColumn(objects, id, column) {
  const table = tablesIn(objects).find(item => item.id === id)
  if (!table || !table.columns.includes(column)) return objects
  const gone = new Set(table.cells.filter(cell => cell.column === column).map(cell => cell.object.id)), left = objects.filter(object => !gone.has(object.id))
  const total = table.x.at(-1) - table.x[0], widths = widthsOf(table).filter((_, index) => table.columns[index] !== column), sum = widths.reduce((all, width) => all + width, 0)
  return widths.length ? arrangeTable(left, id, byLines, { left: table.x[0], widths: widths.map(width => width * total / sum) }).objects : left
}

export function withoutTable(objects, id) {
  const gone = new Set(tablesIn(objects).find(item => item.id === id)?.cells.map(cell => cell.object.id))
  return objects.filter(object => !gone.has(object.id))
}

/** Which lines are drawn: 'all', 'inside' or 'none'. */
export function withLines(objects, id, lines) {
  const table = tablesIn(objects).find(item => item.id === id)
  const names = new Map((table?.cells || []).map(cell => [cell.object.id, cellId(table, cell.row, cell.column, lines)]))
  return objects.map(object => names.has(object.id) ? { ...object, id: names.get(object.id) } : object)
}

/** The widths after dragging the line at the right of column `index` by `by`. The last one makes the table wider or narrower. */
export function draggedWidths(table, index, by) {
  const widths = widthsOf(table)
  if (index === widths.length - 1) { widths[index] = clamp(widths[index] + by, NARROWEST, widths[index] + 1 - table.x.at(-1)); return widths }
  const move = clamp(by, NARROWEST - widths[index], widths[index + 1] - NARROWEST)
  widths[index] += move; widths[index + 1] -= move
  return widths
}

/** The cell to go to with Tab (or back with Shift+Tab); null past the last or first one. */
export function cellBeside(table, objectId, step) {
  const order = table.rows.flatMap(row => table.columns.map(column => cellAt(table, row, column)).filter(Boolean))
  return order[order.findIndex(object => object.id === objectId) + step]?.id || null
}
