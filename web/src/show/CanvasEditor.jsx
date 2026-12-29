import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { canvasObjects, newCanvasObject } from './editing.js'
import { editInPlace, paintText } from './richText.js'
import { arrangeTable, cellBeside, draggedWidths, measureOn, newTable, tableWith, tablesIn, withColumn, withLines, withoutColumn, withoutRow, withoutTable, withRow } from './table.js'

// A free-form slide: text, pictures, circles, braces and tables placed anywhere. Each object is
// drawn by the projector's renderer underneath; this layer only shows where they are and lets them
// be moved, resized, turned and typed in. A change is written when the drag or the typing ends.
// A table's cells move together; its rows and columns are the same on every screen, its words are not.
const COLORS = [['#ffffff', 'White'], ['#ffc000', 'Yellow'], ['#5fb8ff', 'Blue'], ['#ff6a55', 'Red'], ['#7bd88f', 'Green'], ['#000000', 'Black']]
const clamp = (value, low, high) => Math.min(high, Math.max(low, value))
const percent = value => `${value * 100}%`
const SMALLER = 'The text is smaller now, so the whole table fits on the slide.'

/** Keeps a frame inside the slide, as the server requires. */
function inside(frame) {
  const width = clamp(frame.width, 0.01, 1), height = clamp(frame.height, 0.01, 1)
  return { ...frame, width, height, x: clamp(frame.x, 0, 1 - width), y: clamp(frame.y, 0, 1 - height) }
}

export default function CanvasEditor({ core, project, itemId, screen, surface, tools, onChange, onEvery, onPicture, onFormat, busy }) {
  const saved = canvasObjects(project, itemId, screen)
  const [objects, setObjects] = useState(saved)
  const [selectedId, setSelectedId] = useState(null)
  const [typing, setTyping] = useState(null)
  const layer = useRef(null)
  const gesture = useRef(null)
  // A table's words as typed so far, while typing goes from cell to cell; written when it leaves the table.
  const held = useRef(null)
  // A cell to start typing in once the slide is drawn again (a row just added with Tab).
  const next = useRef(null)
  useEffect(() => { setObjects(saved) }, [saved])
  useEffect(() => { setSelectedId(null); setTyping(null); held.current = null; next.current = null }, [itemId, screen])
  useEffect(() => { if (next.current && nodeOf(next.current)) { const id = next.current; next.current = null; startTyping(id) } }, [surface]) // eslint-disable-line react-hooks/exhaustive-deps
  const selected = objects.find(object => object.id === selectedId) || null
  const tables = tablesIn(objects)
  const table = selected && tables.find(item => item.cells.some(cell => cell.object.id === selected.id)) || null
  const cell = table?.cells.find(item => item.object.id === selected.id)

  /** The renderer's own box for an object, moved along while dragging. */
  const nodeOf = id => surface?.querySelectorAll('.native-canvas-object')[objects.findIndex(object => object.id === id)] || null
  const place = (id, frame) => {
    const node = nodeOf(id)
    if (node) Object.assign(node.style, { left: percent(frame.x), top: percent(frame.y), width: percent(frame.width), height: percent(frame.height), transform: `rotate(${frame.rotation}deg)` })
  }
  /** Shows a table as it will be, before it is written: its boxes, their text size and its lines. */
  const draw = list => {
    const nodes = surface?.querySelectorAll('.native-canvas-object')
    if (nodes?.length !== list.length) return
    for (const shown of tablesIn(list)) {
      for (const { object } of shown.cells) { place(object.id, object.frame); nodes[list.indexOf(object)].style.fontSize = `${object.fontSize * surface.clientWidth / 1920}px` }
      surface.querySelector(`.native-canvas-table[data-table="${shown.id}"] path`)?.setAttribute('d', window.SyncShowNativeCueRenderer.tableLines(shown))
    }
  }
  const measure = () => measureOn(surface, paintText)
  /** Lays the chosen table out after a change, here only (its words, its text size). */
  const arrange = (list, change = {}) => {
    const made = arrangeTable(list, table.id, measure(), change)
    write(made.objects, made.smaller ? SMALLER : '')
  }
  /** The same change to the table on every screen (its rows, columns, lines and place), each laid out for its own words. */
  const everywhere = (edit, change = {}) => {
    const measured = measure(), id = table?.id
    onEvery(list => tablesIn(list).some(item => item.id === id) ? arrangeTable(edit(list), id, measured, change).objects : list)
  }
  const write = (next, note = '') => { setObjects(next); onChange(next, { note }) }
  const patch = change => selected && write(objects.map(object => object.id === selected.id ? { ...object, ...change } : object))

  const begin = (event, object, kind) => {
    if (event.button !== 0 || typing) return
    event.preventDefault(); event.stopPropagation()
    setSelectedId(object.id)
    const rect = layer.current.getBoundingClientRect(), f = object.frame, inTable = tableWith(objects, object.id)
    gesture.current = { id: object.id, table: inTable, list: objects, kind, rect, x: event.clientX, y: event.clientY, frame: f, moved: false,
      angle: Math.atan2(event.clientY - (rect.top + (f.y + f.height / 2) * rect.height), event.clientX - (rect.left + (f.x + f.width / 2) * rect.width)) }
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  const move = event => {
    const g = gesture.current
    if (!g) return
    const dx = (event.clientX - g.x) / g.rect.width, dy = (event.clientY - g.y) / g.rect.height
    if (Math.abs(event.clientX - g.x) + Math.abs(event.clientY - g.y) > 3) g.moved = true
    if (g.table) {
      if (!g.moved) return
      g.change = typeof g.kind === 'number' ? { widths: draggedWidths(g.table, g.kind, dx), left: g.table.x[0], top: g.table.y[0] } : { left: g.table.x[0] + dx, top: g.table.y[0] + dy }
      const list = arrangeTable(g.list, g.table.id, g.measure ||= measure(), g.change).objects
      draw(list); setObjects(list)
      return
    }
    let f = { ...g.frame }
    if (g.kind === 'move') f = inside({ ...f, x: f.x + dx, y: f.y + dy })
    if (g.kind === 'resize') {
      const angle = f.rotation * Math.PI / 180, px = event.clientX - g.x, py = event.clientY - g.y
      f.width = clamp(f.width + (px * Math.cos(angle) + py * Math.sin(angle)) / g.rect.width, 0.01, 1 - f.x)
      f.height = clamp(f.height + (-px * Math.sin(angle) + py * Math.cos(angle)) / g.rect.height, 0.01, 1 - f.y)
    }
    if (g.kind === 'rotate') {
      const angle = Math.atan2(event.clientY - (g.rect.top + (f.y + f.height / 2) * g.rect.height), event.clientX - (g.rect.left + (f.x + f.width / 2) * g.rect.width))
      f.rotation = Math.round(((f.rotation + (angle - g.angle) * 180 / Math.PI + 540) % 360) - 180)
    }
    g.current = f
    place(g.id, f)
    setObjects(list => list.map(object => object.id === g.id ? { ...object, frame: f } : object))
  }
  const end = (event, cancel = false) => {
    const g = gesture.current
    if (!g) return
    gesture.current = null
    if (event.currentTarget.hasPointerCapture?.(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId)
    if (g.table) {
      if (cancel) { draw(g.list); setObjects(g.list) }
      else if (g.moved && g.change) everywhere(list => list, g.change)
      // A click in a cell types in it.
      else if (g.kind === 'move') startTyping(g.id)
      return
    }
    if (cancel || !g.moved || !g.current) {
      if (cancel) { place(g.id, g.frame); setObjects(saved) }
      // A tap on a text box that was already chosen starts typing in it.
      else if (g.kind === 'move' && g.wasSelected) startTyping(g.id)
      return
    }
    write(objects.map(object => object.id === g.id ? { ...object, frame: g.current } : object))
  }

  /** Typing in a text box: the renderer's box takes the words, with their formatting, and keeps them on leaving. */
  const startTyping = id => {
    const list = held.current || objects
    const object = list.find(item => item.id === id)
    const node = nodeOf(id)
    if (!object || object.type !== 'text' || !node) return
    if (tableWith(list, id)) { typeInCell(id, list, node); return }
    setTyping(id)
    editInPlace(node, { core, text: object.text, spans: object.spans || [], multiline: true, canFormat: true, onFormat,
      onCommit: (text, spans) => { setTyping(null); write(objects.map(item => item.id === id ? { ...item, text, spans } : item)) },
      onCancel: () => { setTyping(null); onChange(objects, { redraw: true }) } })
  }

  /** Typing in a table: its rows grow with the words, and Tab or a click goes on to another cell. */
  const typeInCell = (id, list, node) => {
    const object = list.find(item => item.id === id), here = tableWith(list, id)
    const sized = measure()
    const typed = (text, spans) => arrangeTable(list.map(item => item.id === id ? { ...item, text, spans } : item), here.id, sized)
    let goTo = null, addRow = false
    setSelectedId(id); setTyping(id)
    const done = made => {
      node.removeEventListener('keydown', keys); window.removeEventListener('mousedown', elsewhere, true)
      if (goTo) { held.current = made; draw(made); startTyping(goTo); return }
      held.current = null; setTyping(null)
      if (addRow && made.length + here.columns.length <= 64) {
        const name = crypto.randomUUID().slice(0, 6), under = here.rows.at(-1)
        next.current = `table-${here.id}-${here.lines}-${name}-${here.columns[0]}`
        if (!onEvery((other, channel) => tablesIn(other).some(item => item.id === here.id)
          ? arrangeTable(withRow(channel === screen ? made : other, here.id, under, name), here.id, sized).objects : other)) { next.current = null; write(made) }
      } else if (made === saved) onChange(made, { redraw: true })
      else write(made, tableWith(made, id).cells[0].object.fontSize < tableWith(saved, id)?.cells[0].object.fontSize ? SMALLER : '')
    }
    const editor = editInPlace(node, { core, text: object.text, spans: object.spans || [], multiline: true, canFormat: true, onFormat,
      onDraft: draft => draw(typed(draft.text, draft.spans).objects),
      onCommit: (text, spans) => done(typed(text, spans).objects),
      onCancel: () => { paintText(node, object.text, object.spans || []); done(list) } })
    function keys(event) {
      if (event.key !== 'Tab') return
      event.preventDefault()
      goTo = cellBeside(here, id, event.shiftKey ? -1 : 1)
      if (!goTo && event.shiftKey) return
      addRow = !goTo
      editor.finish(true)
    }
    function elsewhere(event) {
      const rect = layer.current?.getBoundingClientRect()
      if (!rect || event.button !== 0 || event.target.closest?.('.show-format, .show-edit__canvas-tools')) return
      const x = (event.clientX - rect.left) / rect.width, y = (event.clientY - rect.top) / rect.height, now = tableWith(typed(editor.read().text, editor.read().spans).objects, id)
      const row = now.y.findIndex((edge, index) => y >= edge && y < now.y[index + 1]), column = now.x.findIndex((edge, index) => x >= edge && x < now.x[index + 1])
      const chosen = now.cells.find(item => item.row === now.rows[row] && item.column === now.columns[column])?.object.id
      if (!chosen) return
      // Inside this cell but beside its words: keep typing.
      if (chosen === id) { if (!node.contains(event.target)) event.preventDefault(); return }
      event.preventDefault(); goTo = chosen; editor.finish(true)
    }
    node.addEventListener('keydown', keys); window.addEventListener('mousedown', elsewhere, true)
  }

  const add = (type, extra) => { const object = newCanvasObject(type, extra); write([...objects, object]); setSelectedId(object.id) }
  const order = step => {
    const index = objects.findIndex(object => object.id === selectedId), target = clamp(index + step, 0, objects.length - 1)
    if (index < 0 || index === target) return
    const next = [...objects]; const [moved] = next.splice(index, 1); next.splice(target, 0, moved); write(next)
  }
  const remove = () => {
    // In a table the key empties the cell; the table itself goes with its own button.
    if (table) { arrange(objects.map(object => object.id === selectedId ? { ...object, text: '', spans: [] } : object)); return }
    write(objects.filter(object => object.id !== selectedId)); setSelectedId(null)
  }
  const addTable = () => {
    const cells = newTable()
    onEvery(list => list.length + cells.length > 64 ? list : [...list, ...cells]); setSelectedId(cells[0].id)
  }
  const resizeText = size => table ? arrange(objects, { size: clamp(size, 16, 240) }) : patch({ fontSize: clamp(size, 16, 240) })
  const removeRow = () => { onEvery(list => reArranged(withoutRow(list, table.id, cell.row))); setSelectedId(null) }
  const removeColumn = () => { onEvery(list => reArranged(withoutColumn(list, table.id, cell.column))); setSelectedId(null) }
  const reArranged = list => arrangeTable(list, table.id, measure()).objects

  useEffect(() => {
    const keys = event => {
      // Escape that ended typing leaves the box or cell chosen.
      if (!selected || typing || event.defaultPrevented || document.querySelector('.show__sheet, .show-add') || event.target.closest?.('input, textarea, select, [contenteditable="true"], [contenteditable="plaintext-only"]')) return
      // Removing and typing only from the slide itself, so a key pressed after a toolbar button does nothing unexpected.
      const onSlide = event.target === document.body || Boolean(event.target.closest?.('.show-canvas'))
      const step = event.shiftKey ? 0.01 : 0.002
      const nudge = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[event.key]
      if (nudge && table) { event.preventDefault(); everywhere(list => list, { left: table.x[0] + nudge[0], top: table.y[0] + nudge[1] }) }
      else if (nudge) { event.preventDefault(); patch({ frame: inside({ ...selected.frame, x: selected.frame.x + nudge[0], y: selected.frame.y + nudge[1] }) }) }
      else if (event.key === 'Escape') setSelectedId(null)
      else if (!onSlide) return
      else if (event.key === 'Delete' || event.key === 'Backspace') { event.preventDefault(); remove() }
      else if (event.key === 'Enter' && selected.type === 'text') { event.preventDefault(); startTyping(selected.id) }
    }
    window.addEventListener('keydown', keys)
    return () => window.removeEventListener('keydown', keys)
  })

  return <>
    <div className={`show-canvas${typing ? ' show-canvas--typing' : ''}`} ref={layer} onPointerDown={event => { if (event.target === event.currentTarget) setSelectedId(null) }}>
      {objects.map((object, index) => {
        const inTable = tables.find(item => item.cells.some(other => other.object.id === object.id))
        if (inTable) {
          const { row, column } = inTable.cells.find(other => other.object.id === object.id), r = inTable.rows.indexOf(row), c = inTable.columns.indexOf(column)
          return <div key={object.id} className={`show-canvas__object show-canvas__cell${object.id === selectedId ? ' show-canvas__object--selected' : ''}`} role="button" tabIndex={0} aria-label={`Table row ${r + 1}, column ${c + 1}`}
            style={{ left: percent(inTable.x[c]), top: percent(inTable.y[r]), width: percent(inTable.x[c + 1] - inTable.x[c]), height: percent(inTable.y[r + 1] - inTable.y[r]) }}
            onPointerDown={event => begin(event, object, 'move')} onPointerMove={move} onPointerUp={event => end(event)} onPointerCancel={event => end(event, true)} />
        }
        const f = object.frame
        return <div key={object.id} className={`show-canvas__object${object.id === selectedId ? ' show-canvas__object--selected' : ''}`}
          style={{ left: percent(f.x), top: percent(f.y), width: percent(f.width), height: percent(f.height), transform: `rotate(${f.rotation}deg)` }}
          role="button" tabIndex={0} aria-label={`${{ text: 'Text', image: 'Picture', circle: 'Circle', brace: 'Brace' }[object.type]} ${index + 1}`}
          onPointerDown={event => { const wasSelected = object.id === selectedId; begin(event, object, 'move'); if (gesture.current) gesture.current.wasSelected = wasSelected }}
          onPointerMove={move} onPointerUp={event => end(event)} onPointerCancel={event => end(event, true)}
          onDoubleClick={() => startTyping(object.id)}>
          {object.id === selectedId && !typing && <>
            <span className="show-canvas__handle show-canvas__handle--resize" aria-hidden="true" onPointerDown={event => begin(event, object, 'resize')} onPointerMove={move} onPointerUp={event => end(event)} />
            <span className="show-canvas__handle show-canvas__handle--rotate" aria-hidden="true" onPointerDown={event => begin(event, object, 'rotate')} onPointerMove={move} onPointerUp={event => end(event)} />
          </>}
        </div>
      })}
      {table && !typing && table.columns.map((column, index) => <span key={column} className="show-canvas__divider" aria-hidden="true"
        style={{ left: percent(table.x[index + 1]), top: percent(table.y[0]), height: percent(table.y.at(-1) - table.y[0]) }}
        onPointerDown={event => begin(event, selected, index)} onPointerMove={move} onPointerUp={event => end(event)} onPointerCancel={event => end(event, true)} />)}
    </div>
    {tools && createPortal(<>
    <div className="show-canvas__tools" role="toolbar" aria-label="Free-form slide">
      <span className="show-canvas__group">
        <button type="button" className="button" onClick={() => add('text')} disabled={objects.length >= 64}>+ Text</button>
        <button type="button" className="button" onClick={onPicture} disabled={busy || objects.length >= 64}>{busy ? 'Uploading…' : '+ Picture'}</button>
        <button type="button" className="button" onClick={() => add('circle')} disabled={objects.length >= 64}>+ Circle</button>
        <button type="button" className="button" onClick={() => add('brace')} disabled={objects.length >= 64}>+ Brace</button>
        <button type="button" className="button" onClick={addTable} disabled={objects.length > 58}>+ Table</button>
      </span>
      {table && <span className="show-canvas__group" role="group" aria-label="Table">
        <button type="button" className="button" disabled={objects.length + table.columns.length > 64} onClick={() => { const name = crypto.randomUUID().slice(0, 6); everywhere(list => withRow(list, table.id, cell.row, name)) }}>+ Row</button>
        <button type="button" className="button" disabled={objects.length + table.rows.length > 64 || table.columns.length >= 6} onClick={() => { const name = crypto.randomUUID().slice(0, 6); everywhere(list => withColumn(list, table.id, cell.column, name)) }}>+ Column</button>
        <button type="button" className="button" disabled={table.rows.length < 2} onClick={removeRow}>Remove row</button>
        <button type="button" className="button" disabled={table.columns.length < 2} onClick={removeColumn}>Remove column</button>
        <label className="show-edit__bar-pick"><span>Lines</span><select aria-label="Table lines" value={table.lines} onChange={event => { const lines = event.target.value; onEvery(list => withLines(list, table.id, lines)); setSelectedId(selected.id.replace(/^(table-[a-z0-9]+)-[a-z]+-/, `$1-${lines}-`)) }}>
          <option value="all">All</option><option value="inside">Inside only</option><option value="none">None</option></select></label>
      </span>}
      {selected && <span className="show-canvas__group">
        {selected.type !== 'image' && <span className="show__colors" role="group" aria-label="Color">
          {COLORS.map(([color, name]) => <button key={color} type="button" className="show__color" aria-pressed={selected.color === color} aria-label={name} title={name} style={{ '--swatch': color }}
            onClick={() => patch({ color, ...(selected.type === 'text' && selected.text ? { spans: core.applyTextStyle(selected.text, selected.spans || [], 0, selected.text.length, { foreground: undefined }) } : {}) })} />)}
        </span>}
        {selected.type === 'text' && <>
          <button type="button" className="button" aria-label="Smaller text" onClick={() => resizeText(selected.fontSize - (table ? 4 : 8))}>A−</button>
          <button type="button" className="button" aria-label="Larger text" onClick={() => resizeText(selected.fontSize + (table ? 4 : 8))}>A+</button>
          {['left', 'center', 'right'].map(align => <button key={align} type="button" className="button" aria-pressed={selected.align === align} onClick={() => patch({ align })}>{{ left: 'Left', center: 'Center', right: 'Right' }[align]}</button>)}
          <button type="button" className="button" onClick={() => startTyping(selected.id)}>Type</button>
        </>}
        {selected.type === 'circle' && <button type="button" className="button" aria-pressed={selected.filled} onClick={() => patch({ filled: !selected.filled })}>Filled</button>}
        {table ? <button type="button" className="button show-edit__delete" onClick={() => { onEvery(list => withoutTable(list, table.id)); setSelectedId(null) }}>Remove table</button> : <>
          <button type="button" className="button" onClick={() => order(1)} aria-label="Bring forward">Forward</button>
          <button type="button" className="button" onClick={() => order(-1)} aria-label="Send backward">Back</button>
          <button type="button" className="button show-edit__delete" onClick={remove}>Remove</button>
        </>}
      </span>}
      {table && <span className="show-canvas__numbers" role="group" aria-label="Exact place and size">
        <NumberField key={`${table.id}|left`} label="Left %" value={Math.round(table.x[0] * 100)} min={0} max={99} onCommit={value => everywhere(list => list, { left: value / 100 })} />
        <NumberField key={`${table.id}|top`} label="Top %" value={Math.round(table.y[0] * 100)} min={0} max={99} onCommit={value => everywhere(list => list, { top: value / 100 })} />
        <NumberField key={`${cell.column}|width`} label="Column width %" value={Math.round((table.x[table.columns.indexOf(cell.column) + 1] - table.x[table.columns.indexOf(cell.column)]) * 100)} min={8} max={100}
          onCommit={value => { const index = table.columns.indexOf(cell.column); everywhere(list => list, { widths: draggedWidths(table, index, value / 100 - (table.x[index + 1] - table.x[index])) }) }} />
        <NumberField key={`${table.id}|size`} label="Text size" value={selected.fontSize} min={16} max={240} onCommit={resizeText} />
      </span>}
      {selected && !table && <span className="show-canvas__numbers" role="group" aria-label="Exact place and size">
        {[['x', 'Left %'], ['y', 'Top %'], ['width', 'Width %'], ['height', 'Height %']].map(([key, label]) => <NumberField key={`${selected.id}|${key}`} label={label}
          value={Math.round(selected.frame[key] * 100)} min={key === 'x' || key === 'y' ? 0 : 1} max={100} onCommit={value => patch({ frame: inside({ ...selected.frame, [key]: value / 100 }) })} />)}
        <NumberField key={`${selected.id}|rotation`} label="Turn °" value={Math.round(selected.frame.rotation)} min={-180} max={180} onCommit={value => patch({ frame: { ...selected.frame, rotation: value } })} />
        {selected.type === 'text' && <NumberField key={`${selected.id}|size`} label="Text size" value={selected.fontSize} min={16} max={240} onCommit={value => patch({ fontSize: value })} />}
        {['brace', 'circle'].includes(selected.type) && <NumberField key={`${selected.id}|line`} label="Line width" value={selected.lineWidth} min={1} max={30} onCommit={value => patch({ lineWidth: value })} />}
      </span>}
    </div>
    <p className="muted show-edit__tip">{table ? 'Click a cell to type; Tab goes to the next one, and adds a row after the last. Drag the table to move it, or a line between columns to change their widths. Rows and columns are the same on every screen; type each language’s words on its own.'
      : selected ? (selected.type === 'text' ? 'Drag to move, the corner to resize, the dot to turn. Tap the text again (or double-click) to type; select words to format them.' : 'Drag to move, the corner to resize, the dot to turn.') : tables.length ? 'Click a cell of the table to type, or add something to the slide.' : 'Choose an object on the slide, or add one.'}{table ? '' : ' Each language has its own layout.'}</p>
    </>, tools)}
  </>
}

/** A number typed in: written on Enter or when leaving the box, kept within its limits; Escape puts it back. */
function NumberField({ label, value, min, max, onCommit }) {
  const [text, setText] = useState(String(value))
  useEffect(() => { setText(String(value)) }, [value])
  const commit = () => {
    const typed = Number(text)
    if (text.trim() === '' || !Number.isFinite(typed)) { setText(String(value)); return }
    const next = clamp(Math.round(typed), min, max)
    setText(String(next))
    if (next !== value) onCommit(next)
  }
  return <label><span>{label}</span><input type="number" inputMode="numeric" min={min} max={max} value={text} onChange={event => setText(event.target.value)} onBlur={commit}
    onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); commit() } else if (event.key === 'Escape') { event.stopPropagation(); setText(String(value)) } }} /></label>
}

