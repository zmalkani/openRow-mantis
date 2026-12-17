import { esc, download } from './ui.js'
import { lower, valid, exportRows } from './data.js'
import { cycles, stats } from './strokes.js'
import {
  $,
  fmt,
  time,
  color,
  axis,
  bindScale,
  plot,
  overviewPlot,
  gestures,
  fullscreen,
} from './plot.js'
import { overlay } from './overlay.js'
let devices = [],
  active,
  total,
  selection,
  intervals = [],
  editing = -1,
  storageKey,
  worker,
  job = 0,
  pending,
  frame,
  groups = []
const highlight = new Map()
const visible = () => devices.filter((d) => d.visible)
const range = () => selection || [0, total]
const state = {
  mode: 'pan',
  view: [0, 1],
  minimum: 0.1,
  get total() {
    return Math.max(0.1, total)
  },
  set(x, span) {
    span = Math.min(this.total, Math.max(this.minimum, span))
    x = Math.max(0, Math.min(x, this.total - span))
    this.view = [x, x + span]
    $('window').value = +span.toFixed(3)
    cursor(null)
    schedule()
  },
  reset() {
    this.set(0, this.total)
  },
  select(a, b) {
    selection = [a, Math.min(b, total)]
    if (editing >= 0) $('name').value = ''
    editing = -1
    sync()
    schedule()
  },
  finish() {
    refresh()
  },
  edit(t) {
    if (!active.visible) return
    const i = nearest(active, t)
    if (i < 0) return
    const mark = active.strokes.reduce(
      (best, s) =>
        Math.abs(s.time - t) <
        Math.min(
          0.35,
          ((this.view[1] - this.view[0]) * 15) / $('acc').clientWidth,
          best ? Math.abs(best.time - t) : Infinity,
        )
          ? s
          : best,
      null,
    )
    if (mark) {
      active.removed.add(mark.i)
      active.added.delete(mark.i)
    } else {
      active.added.add(i)
      active.removed.delete(i)
    }
    rebuild(active)
    refresh()
  },
  cursor,
}
function nearest(d, t) {
  let i = lower(d.t, t)
  if (i && (!valid(d.t[i]) || t - d.t[i - 1] < d.t[i] - t)) i--
  return Math.abs(d.t[i] - t) <= d.step * 0.85 ? i : -1
}
function cursor(t) {
  for (const id of ['acc', 'force', 'overview']) {
    const canvas = $(id),
      line = canvas.nextElementSibling,
      [a, b] = id === 'overview' ? [0, state.total] : state.view
    line.hidden = t === null || t < a || t > b
    if (!line.hidden)
      line.style.left =
        52 + ((canvas.clientWidth - 70) * (t - a)) / (b - a) + 'px'
  }
  const filtered = $('filter').value === 'Filtered'
  $('readout').textContent =
    t === null
      ? 'Hover or touch to inspect samples'
      : time(t, 3) +
        '  ' +
        visible()
          .map((d) => {
            const i = nearest(d, t)
            return (
              d.id +
              ' · ' +
              (i < 0
                ? 'gap'
                : time(d.t[i], 3) +
                  ' · ' +
                  fmt((filtered ? d.filteredA : d.a)[i], 3) +
                  ' m/s²' +
                  (d.v1
                    ? ' · ' +
                      fmt((filtered ? d.filteredF : d.f)[i], 1) +
                      ' N · ' +
                      fmt(d.s[i], 1) +
                      ' spm'
                    : ''))
            )
          })
          .join('   /   ')
}
function schedule() {
  if (!frame) frame = requestAnimationFrame(draw)
}
function draw() {
  frame = null
  if (!active) return
  const list = visible(),
    opts = {
      filtered: $('filter').value === 'Filtered',
      markers: $('markers').checked,
      selection,
      samples: $('samples').checked ? active.t : null,
    }
  plot($('acc'), list, 'a', ...state.view, opts)
  if (!$('forceBox').hidden) plot($('force'), list, 'f', ...state.view, opts)
  overviewPlot($('overview'), list, state.total, state.view, selection)
  $('range').textContent = state.view.map((v) => time(v, 2)).join(' – ')
}
function rebuild(d) {
  const marks = new Map(
    d.marks.filter((m) => !d.removed.has(m.i)).map((m) => [m.i, m]),
  )
  for (const i of d.added) marks.set(i, { i, confidence: 'Manual' })
  d.strokes = cycles(
    d,
    [...marks.values()].sort((a, b) => a.i - b.i),
  )
}
function process(file, width) {
  $('message').textContent = 'Processing locally…'
  if (file) {
    worker?.terminate()
    worker = new Worker(new URL('./worker.js', import.meta.url), {
      type: 'module',
    })
    $('session').hidden = true
    active = null
    worker.onerror = (e) => {
      $('message').textContent =
        e.message || 'Worker unavailable. Open via HTTPS or localhost.'
    }
    worker.onmessage = ({ data }) => {
      if (data.job !== job) return
      $('message').textContent = data.error || ''
      if (data.error) {
        $('drop').hidden = false
        return
      }
      if (data.session) {
        const { issues, duration } = data.session
        devices = data.session.devices
        total = duration
        devices.forEach((d, index) =>
          Object.assign(d, {
            index,
            visible: true,
            added: new Set(),
            removed: new Set(),
          }),
        )
        $('warnings').textContent = Object.entries(issues)
          .map(([k, v]) => k + ' × ' + v)
          .join('  /  ')
        $('filename').textContent = file.name
        storageKey =
          'openrow:' +
          JSON.stringify([file.name, file.size, file.lastModified, duration])
        intervals = []
        try {
          intervals = JSON.parse(localStorage.getItem(storageKey) || '[]')
        } catch {}
        $('active').replaceChildren(
          ...devices.map((d) => new Option(d.id, d.index)),
        )
        $('drop').hidden = true
        $('session').hidden = false
        $('forceBox').hidden = $('fscale').parentElement.hidden = !devices.some(
          (d) => d.f.some(valid),
        )
        $('fbounds').hidden = true
        $('fscale').value = 'auto'
        $('channel').value = 'a'
        $('channel').options[1].disabled = $('forceBox').hidden
        $('compare').checked = false
        $('compare').disabled =
          devices.length < 2 || devices.some((d) => !d.aligned)
        active = devices[0]
        clear()
        state.reset()
      }
      devices.forEach((d, i) => {
        Object.assign(d, data.results[i])
        rebuild(d)
      })
      refresh()
    }
  }
  worker.postMessage({
    file,
    width,
    job: ++job,
    sensitivity: +$('sensitivity').value,
    sign: +$('direction').value,
    windowMs: Math.min(3000, Math.max(10, +$('smooth').value)),
  })
}
async function load(file) {
  if (!file) return
  pending = file
  const first = await file.slice(0, 500).text()
  if (file !== pending) return
  if (!first.trim()) $('message').textContent = 'This file is empty.'
  else if (first.includes(',') || /\.csv$/i.test(file.name)) process(file)
  else $('format').showModal()
}
$('open').onclick = $('drop').onclick = () => $('file').click()
$('drop').onkeydown = (e) => {
  if (e.key === 'Enter' || e.key === ' ') $('file').click()
}
$('file').onchange = (e) => {
  load(e.target.files[0])
  e.target.value = ''
}
window.ondragover = (e) => {
  e.preventDefault()
  $('drop').classList.add('over')
}
window.ondragleave = () => $('drop').classList.remove('over')
window.ondrop = (e) => {
  e.preventDefault()
  $('drop').classList.remove('over')
  load(e.dataTransfer.files[0])
}
for (const [id, width] of [
  ['two', 2],
  ['four', 4],
  ['cancel', 0],
])
  $(id).onclick = () => {
    $('format').close()
    if (width) process(pending, width)
  }
function clear() {
  selection = null
  editing = -1
  $('name').value = ''
  highlight.clear()
}
function sync() {
  const [a, b] = range()
  $('quick').textContent = ''
  $('start').value = +a.toFixed(3)
  $('end').value = +b.toFixed(3)
  $('save').textContent = editing < 0 ? 'Save interval' : 'Update interval'
  $('clearSelection').disabled = !selection
}
function metrics(s) {
  const items = [
    ['Duration', time(s.duration, 1)],
    ['Recorded', time(s.recorded, 1)],
    ['Strokes †', s.count],
    ['Avg spm' + (s.measured ? '' : ' †'), fmt(s.rate, 1)],
    ['Peak m/s²', fmt(s.peak)],
    ['Timing CV †', fmt(s.cv, 1) + '%'],
    ['Max spm' + (s.measured ? '' : ' †'), fmt(s.max, 1)],
    ['Min m/s²', fmt(s.min)],
    ['Avg peak m/s² †', fmt(s.avgPeak)],
    ['Sampling Hz', fmt(s.hz, 1)],
    ['Samples', s.samples.toLocaleString()],
  ]
  if (valid(s.force))
    items.push(
      ['Peak N', fmt(s.force, 1)],
      ['Avg peak N †', fmt(s.avgForce, 1)],
    )
  const html = items.map(
    ([label, value]) =>
      '<div><small>' + label + '</small><b>' + value + '</b></div>',
  )
  $('metrics').innerHTML = html.slice(0, 6).join('')
  $('more').innerHTML = html.slice(6).join('')
  $('rangeTitle').textContent = selection
    ? 'Selection · ' +
      range()
        .map((v) => time(v, 2))
        .join(' – ')
    : 'Full session'
}
function persist() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(intervals))
  } catch {
    $('message').textContent = 'Storage unavailable. Intervals are temporary.'
  }
}
function table(headers, rows) {
  return (
    '<table><thead><tr>' +
    headers
      .split('|')
      .map((h) => '<th>' + h + '</th>')
      .join('') +
    '</tr></thead><tbody>' +
    rows.join('') +
    '</tbody></table>'
  )
}
const row = (items) =>
  '<tr>' + items.map((v) => '<td>' + v + '</td>').join('') + '</tr>'
function refresh() {
  if (!active) return
  sync()
  schedule()
  cursor(null)
  $('visible').hidden = devices.length === 1
  $('visible').innerHTML = devices
    .map(
      (d) =>
        '<label style="color:' +
        color(d.index) +
        '"><input type="checkbox" value="' +
        d.index +
        '" ' +
        (d.visible ? 'checked' : '') +
        '>' +
        esc(d.id) +
        '</label>',
    )
    .join('')
  const s = stats(active, ...range())
  metrics(s)
  $('quick').textContent = selection
    ? s.count +
      ' strokes · ' +
      fmt(s.rate, 1) +
      ' spm · ' +
      fmt(s.peak) +
      ' m/s² peak · ' +
      fmt(s.cv, 1) +
      '% timing CV'
    : ''
  groups = [
    {
      d: active,
      full: s.full,
      label: active.id + ' · ' + (selection ? 'Selection' : 'Session'),
    },
  ]
  if ($('compare').checked)
    for (const d of visible())
      if (d !== active)
        groups.push({ d, full: stats(d, ...range()).full, label: d.id })
  const rows = intervals.map(({ a, b, name, checked }, i) => {
    const v = stats(active, a, b)
    if (checked) groups.push({ d: active, full: v.full, label: name })
    return row([
      '<input aria-label="Compare interval ' +
        (i + 1) +
        '" type="checkbox" data-i="' +
        i +
        '" ' +
        (checked ? 'checked' : '') +
        '>',
      '<button data-edit="' + i + '">' + esc(name) + '</button>',
      time(a, 2) + ' – ' + time(b, 2),
      v.count,
      fmt(v.rate, 1),
      fmt(v.max, 1),
      fmt(v.cv),
      fmt(v.avgPeak),
      fmt(v.avgForce, 1),
      '<button data-delete="' + i + '">Delete</button>',
    ])
  })
  $('intervals').innerHTML = rows.length
    ? table(
        'Plot|Edit|Time|Strokes †|Avg spm|Max spm|CV % †|Avg peak m/s² †|Avg peak N †|',
        rows,
      )
    : '<p>Drag in Select interval mode or enter start and end times above.</p>'
  $('cycles').innerHTML = table(
    'Highlight|Peak time|Signal|spm|Cycle s|Max m/s²|Min m/s²|Peak N|Drive s|Recovery s|D/R|To peak s',
    s.full.map((v, i) =>
      row([
        '<button data-cycle="' + i + '">#' + (i + 1) + '</button>',
        time(v.time, 3),
        v.confidence,
        ...[
          'rate',
          'seconds',
          'high',
          'low',
          'peak',
          'drive',
          'recovery',
          'ratio',
          'ttp',
        ].map((k) => fmt(v[k])),
      ]),
    ),
  )
  highlight.clear()
  renderOverlay()
}
function renderOverlay() {
  overlay(groups, highlight)
}
$('cycles').onclick = (e) => {
  if (!e.target.dataset.cycle) return
  const s = groups[0].full[e.target.dataset.cycle]
  if (highlight.has(s)) highlight.delete(s)
  else highlight.set(s, +e.target.dataset.cycle + 1)
  e.target.classList.toggle('primary', highlight.has(s))
  e.target.setAttribute('aria-pressed', highlight.has(s))
  renderOverlay()
}
$('visible').onchange = (e) => {
  devices[e.target.value].visible = e.target.checked
  refresh()
}
$('active').onchange = () => {
  active = devices[$('active').value]
  active.visible = true
  refresh()
}
$('intervals').onchange = (e) => {
  intervals[e.target.dataset.i].checked = e.target.checked
  persist()
  refresh()
}
$('intervals').onclick = (e) => {
  const data = e.target.dataset
  if (data.edit != null) {
    editing = +data.edit
    const { a, b, name } = intervals[editing]
    selection = [a, b]
    $('name').value = name
    state.set(a, b - a)
    refresh()
    $('graphs').scrollIntoView()
  } else if (data.delete != null) {
    intervals.splice(+data.delete, 1)
    clear()
    persist()
    refresh()
  }
}
function readRange() {
  const a = $('start').valueAsNumber,
    b = $('end').valueAsNumber
  if (!(a >= 0 && b > a && b <= total + 0.00051)) {
    alert('Enter increasing times within the session, in seconds.')
    sync()
    return false
  }
  selection = [a, Math.min(total, b)]
  return true
}
$('start').onchange = $('end').onchange = () => {
  if (readRange()) refresh()
}
$('save').onclick = () => {
  if (!readRange()) return
  const [a, b] = selection
  intervals[editing < 0 ? intervals.length : editing] = {
    a,
    b,
    name: $('name').value.trim() || 'Piece ' + (intervals.length + 1),
    checked: true,
  }
  clear()
  persist()
  refresh()
}
$('export').onclick = () =>
  download('openrow_interval.csv', exportRows(active, ...range()))
$('clearSelection').onclick = () => {
  clear()
  refresh()
}
$('mode').onchange = () => {
  state.mode = $('mode').value
  $('hint').textContent = {
    pan: 'Drag to pan · Shift-drag to select · Scroll or pinch to zoom · Double-click to fit',
    select: 'Drag across either signal to measure an interval.',
    edit: 'Zoom in, then tap a stroke marker to remove it or an unmarked peak to add it.',
  }[state.mode]
  if (state.mode === 'edit') {
    $('markers').checked = true
    if (active && !active.visible) {
      active.visible = true
      refresh()
    }
  }
  schedule()
}
$('mode').onchange()
$('axes').innerHTML =
  axis('a', 'm/s²') +
  axis('f', 'N') +
  '<label><input id="samples" type="checkbox">Sample index</label>'
for (const k of ['a', 'f']) bindScale(k, schedule)
for (const id of ['markers', 'filter', 'samples']) $(id).onchange = schedule
for (const id of ['individual', 'band', 'channel'])
  $(id).onchange = renderOverlay
$('compare').onchange = refresh
$('undo').onclick = () => {
  active.removed.clear()
  active.added.clear()
  rebuild(active)
  refresh()
}
$('sensitivity').oninput = () => ($('sense').value = $('sensitivity').value)
for (const id of ['sensitivity', 'direction', 'smooth'])
  $(id).onchange = () => {
    if (id === 'smooth') $('filter').value = 'Filtered'
    process()
  }
$('reset').onclick = () => state.reset()
$('window').onchange = () => state.set(state.view[0], +$('window').value)
$('expand').onclick = () => fullscreen($('graphs'))
for (const id of ['acc', 'force', 'overview'])
  gestures($(id), state, id === 'overview')
new ResizeObserver(() => {
  if (active) {
    schedule()
    renderOverlay()
  }
}).observe($('acc'))
window.onresize = () => {
  if (active) {
    schedule()
    renderOverlay()
    document
      .querySelectorAll('#visible label')
      .forEach((el, i) => (el.style.color = color(i)))
  }
}
$('signal').setAttribute(
  'd',
  Array.from({ length: 601 }, (_, x) => {
    const v = x % 120
    return (
      (x ? 'L' : 'M') +
      x +
      ' ' +
      (64 +
        32 * Math.exp(-(((v - 30) / 12) ** 2)) -
        48 * Math.exp(-(((v - 54) / 17) ** 2)) +
        5 * Math.sin((v * Math.PI) / 60))
    )
  }).join(' '),
)
