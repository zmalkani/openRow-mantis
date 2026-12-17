import { valid, lower } from './data.js'
import { extent } from './strokes.js'
export const $ = (id) => document.getElementById(id)
export const fmt = (n, p = 2) => (valid(n) ? n.toFixed(p) : '—')
export function time(x, digits = 0) {
  if (!valid(x)) return '—'
  const units = 10 ** digits,
    ms = Math.round(x * units)
  return (
    Math.floor(ms / units / 60) +
    ':' +
    ((Math.floor(ms / units) % 60) + '').padStart(2, '0') +
    (digits ? '.' + String(ms % units).padStart(digits, '0') : '')
  )
}
export const css = (k) =>
  getComputedStyle(document.body)
    .getPropertyValue('--' + k)
    .trim()
export const color = (i) =>
  i < 4
    ? css(['blue', 'red', 'green', 'purple'][i])
    : 'hsl(' + i * 137 + ' 75% 50%)'
export function context(canvas) {
  const ratio = Math.min(2, devicePixelRatio),
    w = canvas.clientWidth,
    h = canvas.clientHeight
  if (!w || !h) return
  canvas.width = w * ratio
  canvas.height = h * ratio
  const c = canvas.getContext('2d')
  c.scale(ratio, ratio)
  c.font = '12px system-ui'
  c.lineJoin = 'round'
  return { w, h, c }
}
// Keep each bucket's first, minimum, maximum and last sample in time order.
function trace(c, d, y, l, r, X, Y) {
  let bucket = null,
    first,
    min,
    max,
    last,
    pen = false
  function flush() {
    if (bucket === null) return
    for (const i of [first, Math.min(min, max), Math.max(min, max), last]) {
      if (pen) c.lineTo(X(d.t[i]), Y(y[i]))
      else c.moveTo(X(d.t[i]), Y(y[i]))
      pen = true
    }
    bucket = null
  }
  c.beginPath()
  for (let i = l; i < r; i++) {
    if (d.breaks[i] || !valid(y[i])) {
      flush()
      pen = false
      if (!valid(y[i])) continue
    }
    const b = Math.floor(X(d.t[i])) + 3
    if (b !== bucket) {
      flush()
      bucket = b
      first = min = max = i
    }
    if (y[i] < y[min]) min = i
    if (y[i] > y[max]) max = i
    last = i
  }
  flush()
  c.stroke()
}
export function axis(k, label) {
  return (
    '<label>' +
    label +
    ' <select id="' +
    k +
    'scale"><option value="auto">Auto</option><option>Manual</option></select></label><span id="' +
    k +
    'bounds" hidden><input type="number" step="any" aria-label="' +
    label +
    ' minimum" id="' +
    k +
    'min" value="' +
    (k === 'a' ? -6 : 0) +
    '"> – <input type="number" step="any" aria-label="' +
    label +
    ' maximum" id="' +
    k +
    'max" value="' +
    (k === 'a' ? 6 : 700) +
    '"></span>'
  )
}
export function bindScale(k, draw) {
  $(k + 'scale').onchange = () => {
    $(k + 'bounds').hidden = $(k + 'scale').value === 'auto'
    draw()
  }
  for (const key of ['min', 'max']) $(k + key).oninput = draw
}
const left = 52,
  right = 18
export function plot(
  canvas,
  devices,
  k,
  start,
  end,
  {
    overview = false,
    filtered = false,
    markers = false,
    selection,
    samples,
  } = {},
) {
  const frame = context(canvas)
  if (!frame) return
  const { w, h, c } = frame,
    top = overview ? 6 : 15,
    bottom = h - (overview ? 7 : 30),
    width = w - left - right
  const X = (t) => left + ((t - start) * width) / (end - start)
  let low = Infinity,
    high = -Infinity
  const series = devices.map((d) => {
    const y = filtered ? d[k === 'a' ? 'filteredA' : 'filteredF'] : d[k]
    const l = lower(d.t, start, 0, d.limit),
      r = lower(d.t, end + 1e-8, 0, d.limit)
    const [a, b] = extent(y, l, r)
    if (valid(a)) {
      low = Math.min(a, low)
      high = Math.max(b, high)
    }
    return { d, y, l, r }
  })
  if (!valid(low)) {
    low = k === 'a' ? -4 : 0
    high = k === 'a' ? 4 : 600
  }
  const pad = (high - low) * 0.08 || 1
  low -= pad
  high += pad
  if (!overview && $(k + 'scale')?.value === 'Manual') {
    const a = $(k + 'min').valueAsNumber,
      b = $(k + 'max').valueAsNumber
    $(k + 'bounds').classList.toggle('invalid', !(b > a))
    if (b > a) {
      low = a
      high = b
    }
  }
  const Y = (v) => bottom - ((bottom - top) * (v - low)) / (high - low)
  c.fillStyle = css('muted')
  c.textAlign = 'right'
  for (let i = 0; !overview && i <= 4; i++) {
    const v = low + ((high - low) * i) / 4,
      y = Y(v)
    c.fillText(
      fmt(v, high - low < 1 ? 3 : high - low < 30 ? 1 : 0),
      left - 9,
      y + 4,
    )
    c.fillRect(left, y, width, 0.35)
  }
  if (low < 0 && high > 0) c.fillRect(left, Y(0), width, 0.8)
  const n = Math.max(1, Math.floor(width / 95))
  for (let i = 0; !overview && i <= n; i++) {
    const t = start + ((end - start) * i) / n
    c.textAlign = i === n ? 'right' : 'center'
    c.fillText(
      samples
        ? String(lower(samples, t) + 1)
        : time(t, end - start < 10 ? 2 : end - start < 60 ? 1 : 0),
      X(t),
      h - 7,
    )
    c.globalAlpha = 0.25
    c.fillRect(X(t), top, 0.7, bottom - top)
    c.globalAlpha = 1
  }
  c.save()
  c.beginPath()
  c.rect(left, top, width, bottom - top)
  c.clip()
  for (const { d, y, l, r } of series) {
    c.strokeStyle = c.fillStyle = color(d.index)
    c.lineWidth = overview ? 1 : 1.65
    trace(
      c,
      d,
      y,
      Math.max(0, l - 1),
      Math.min(d.limit ?? y.length, r + 1),
      X,
      Y,
    )
    if (r - l < width / 9)
      for (let i = l; i < r; i++)
        if (valid(y[i])) {
          c.beginPath()
          c.arc(X(d.t[i]), Y(y[i]), 2, 0, 7)
          c.fill()
        }
    if (markers) {
      let prev = -10
      for (const s of d.strokes)
        if (s.time >= start && s.time <= end && X(s.time) > prev + 3) {
          prev = X(s.time)
          c.fillRect(prev - 1, top, 2, 8)
        }
    }
  }
  if (selection) {
    c.fillStyle = css('red')
    c.globalAlpha = 0.16
    c.fillRect(X(selection[0]), 0, X(selection[1]) - X(selection[0]), h)
  }
  c.restore()
}
const cache = new WeakMap()
// The session trace doesn't change when the user pans or resizes a selection.
export function overviewPlot(canvas, devices, end, view, selection) {
  const frame = context(canvas)
  if (!frame) return
  const { c, w, h } = frame
  let saved = cache.get(canvas)
  const theme = document.documentElement.dataset.theme
  if (
    !saved ||
    saved.theme !== theme ||
    saved.w !== w ||
    saved.h !== h ||
    saved.devices.length !== devices.length ||
    devices.some((d, i) => d !== saved.devices[i])
  ) {
    plot(canvas, devices, 'a', 0, end, { overview: true })
    const buffer = document.createElement('canvas')
    buffer.width = canvas.width
    buffer.height = canvas.height
    buffer.getContext('2d').drawImage(canvas, 0, 0)
    saved = { theme, w, h, devices, buffer }
    cache.set(canvas, saved)
  } else c.drawImage(saved.buffer, 0, 0, w, h)
  const X = (t) => left + (t / end) * (w - left - right)
  if (selection) {
    c.fillStyle = css('red')
    c.globalAlpha = 0.16
    c.fillRect(X(selection[0]), 0, X(selection[1]) - X(selection[0]), h)
    c.globalAlpha = 1
  }
  {
    const a = X(view[0]),
      b = X(view[1])
    c.fillStyle = css('muted')
    c.globalAlpha = 0.26
    c.fillRect(left, 0, a - left, h)
    c.fillRect(b, 0, w - right - b, h)
    c.globalAlpha = 1
    c.strokeStyle = c.fillStyle = css('ink')
    c.strokeRect(a, 1, b - a, h - 2)
    for (const x of [a, b]) c.fillRect(x - 3, h / 2 - 11, 6, 22)
  }
}
export function fullscreen(el) {
  if (document.fullscreenElement) return document.exitFullscreen()
  if (el.requestFullscreen)
    return el.requestFullscreen().catch(() => el.classList.toggle('expanded'))
  el.classList.toggle('expanded')
}
export function gestures(canvas, state, overview = false) {
  const points = new Map()
  const fraction = (e) =>
    Math.min(
      1,
      Math.max(
        0,
        (e.clientX - canvas.getBoundingClientRect().left - left) /
          (canvas.clientWidth - left - right),
      ),
    )
  let initial, anchor, mode, pinch, moved
  function zoom(f, factor, center = f) {
    const [a, b] = state.view
    const span = (b - a) * factor
    state.set(a + f * (b - a) - center * span, span)
  }
  canvas.onwheel = (e) => {
    e.preventDefault()
    zoom(fraction(e), Math.exp(Math.min(1, Math.max(-1, e.deltaY * 0.003))))
  }
  canvas.ondblclick = () => state.reset()
  canvas.onpointerdown = (e) => {
    canvas.setPointerCapture(e.pointerId)
    anchor = fraction(e)
    points.set(e.pointerId, anchor)
    initial = state.view.slice()
    moved = false
    const [a, b] = initial
    if (points.size === 2) {
      pinch = [...points.values()]
      mode = 'pinch'
      return
    }
    mode = e.shiftKey && state.select ? 'select' : state.mode
    if (overview) {
      const t = anchor * state.total,
        margin = (state.total * 20) / canvas.clientWidth
      mode =
        Math.min(Math.abs(t - a), Math.abs(t - b)) < margin
          ? Math.abs(t - a) < Math.abs(t - b)
            ? 'left'
            : 'right'
          : t > a && t < b && b - a < state.total
            ? 'move'
            : 'brush'
    }
  }
  canvas.onpointermove = (e) => {
    const f = fraction(e),
      [a, b] = state.view
    if (!points.has(e.pointerId)) {
      state.cursor?.(overview ? f * state.total : a + f * (b - a))
      return
    }
    points.set(e.pointerId, f)
    if (Math.abs(f - anchor) > 0.003) moved = true
    const [l, r] = initial,
      span = r - l,
      t = f * state.total
    if (mode === 'pinch') {
      if (points.size === 2) {
        const [x, y] = [...points.values()],
          ratio = Math.abs((pinch[1] - pinch[0]) / (y - x))
        if (valid(ratio) && ratio > 0)
          zoom((pinch[0] + pinch[1]) / 2, ratio, (x + y) / 2)
        pinch = [x, y]
      }
    } else if (mode === 'left')
      state.set(Math.min(t, r - state.minimum), Math.max(state.minimum, r - t))
    else if (mode === 'right') state.set(l, Math.max(state.minimum, t - l))
    else if (mode === 'brush')
      state.set(
        Math.min(f, anchor) * state.total,
        Math.abs(f - anchor) * state.total,
      )
    else if (mode === 'select' && moved)
      state.select(
        l + span * Math.min(f, anchor),
        l + span * Math.max(f, anchor),
      )
    else if (mode === 'move' || mode === 'pan')
      state.set(l + (anchor - f) * (overview ? state.total : span), span)
    else state.cursor?.(a + f * (b - a))
  }
  canvas.onpointerup = (e) => {
    points.delete(e.pointerId)
    if (!moved && mode === 'pan')
      state.cursor?.(initial[0] + anchor * (initial[1] - initial[0]))
    if (!overview && mode === 'edit' && !moved)
      state.edit(initial[0] + anchor * (initial[1] - initial[0]))
    if (mode === 'select' && moved) state.finish()
  }
  canvas.onpointercancel = (e) => points.delete(e.pointerId)
  canvas.onpointerleave = (e) => {
    if (e.pointerType === 'mouse') state.cursor?.(null)
  }
}
