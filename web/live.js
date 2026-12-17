import { lower } from './data.js'
import { icon, esc, download } from './ui.js'
import {
  $,
  fmt,
  time,
  color,
  axis,
  bindScale,
  plot,
  gestures,
  fullscreen,
} from './plot.js'
const v1 = document.body.id === 'v1'
const defaultSpan = v1 ? 30 : 10
const fields = [
  ['a', 'Acceleration', 'm/s²'],
  ...(v1
    ? [
        ['s', 'Stroke rate', 'spm'],
        ['f', 'Force', 'N'],
      ]
    : []),
  ['u', 'Device uptime', 'ms'],
  ['hz', 'Sample rate', 'Hz'],
  ['elapsed', 'Session', 'min:s'],
]
const graphs = fields.filter(([k]) => k === 'a' || k === 'f')
document.querySelector('main').innerHTML =
  '<div class="bar"><h1>' +
  (v1 ? 'openRow Live <sup>V1</sup>' : 'Mantis Live') +
  '</h1><span id="status" role="status">Disconnected</span><button class="primary" id="connect">' +
  icon('bluetooth') +
  'Connect</button></div><div class="tools capture"><strong id="record">Idle</strong><span id="packets">0 packets</span><button id="csv" disabled>Export CSV</button><button id="txt" disabled>Export TXT</button></div><details><summary>Receiver setup</summary><p>Power on the transmitter and receiver. In Chrome on Android or desktop, connect to openRow_RX. Keep this tab open and export before leaving. Change UUIDs only if you changed the firmware.</p><div class="tools"><label>Service UUID <input id="serviceUUID" value="12345678-1234-5678-1234-56789abcdef0"></label><label>Characteristic UUID <input id="charUUID" value="abcdef01-1234-5678-1234-56789abcdef0"></label></div></details><p id="error" role="alert" hidden></p><div class="metrics">' +
  fields
    .map(
      ([id, name, unit]) =>
        '<div><small>' +
        name +
        '</small><b id="' +
        id +
        '">—</b> ' +
        unit +
        '</div>',
    )
    .join('') +
  '</div><section id="graphs"><div class="tools"><label>Device <select id="device"><option value="">All</option></select></label><label>Window (s) <input type="number" id="span" min="1" value="' +
  defaultSpan +
  '"></label><button id="pause">Pause view</button><button id="expand" title="Fullscreen">' +
  icon('expand') +
  '</button></div><div id="legend"></div><p hidden id="txtNote">CSV includes every device. Select one device for TXT because this format has no device IDs.</p>' +
  graphs
    .map(
      ([k, name, unit]) =>
        '<div class="bar"><h3>' +
        name +
        ' · ' +
        unit +
        '</h3>' +
        axis(k, 'Y axis') +
        '</div><div class="chart"><canvas id="' +
        k +
        'plot"></canvas></div>',
    )
    .join('') +
  '</section><details><summary>Packet log</summary><button id="clear">Clear log</button><pre id="log"></pre></details>'
const streams = new Map(),
  records = [],
  messages = []
let device,
  start,
  connected = false,
  paused = false,
  frozen = 0,
  dirty = false,
  frame
const state = {
  view: [0, defaultSpan],
  mode: 'pan',
  minimum: 1,
  get total() {
    return Math.max(1, records.at(-1)?.t || 0)
  },
  set(x, span) {
    pause(true)
    span = Math.min(Math.max(span, 1), Math.max(this.total, 30))
    x = Math.max(0, Math.min(x, this.total - span))
    this.view = [x, x + span]
    $('span').value = +span.toFixed(2)
    schedule()
  },
  reset() {
    pause(false)
  },
}
function log(s) {
  messages.unshift(s)
  messages.length = Math.min(100, messages.length)
  schedule()
}
function error(s) {
  $('error').hidden = !s
  $('error').textContent = s
}
function pause(flag) {
  if (!paused && flag) frozen = records.length
  paused = flag
  $('pause').textContent = flag ? 'Resume live' : 'Pause view'
  schedule()
}
function schedule() {
  dirty = true
  if (!frame) frame = requestAnimationFrame(render)
}
function render() {
  frame = null
  if (!dirty) return
  dirty = false
  const list = Array.from(streams.values()).filter(
    (d) => !$('device').value || d.id === $('device').value,
  )
  const span = Math.max(1, +$('span').value || defaultSpan),
    end = Math.max(span, state.total)
  if (!paused) state.view = [end - span, end]
  const shown = list.map((d) => {
    if (!paused) return d
    const n = lower(d.seq, frozen)
    return { ...d, limit: n }
  })
  for (const [k] of graphs) plot($(k + 'plot'), shown, k, ...state.view)
  const last = list.reduce(
    (best, d) => (!best || d.last.t >= best.t ? d.last : best),
    null,
  )
  for (const [k] of fields)
    $(k).textContent =
      k === 'elapsed'
        ? time(records.at(-1)?.t)
        : fmt(last?.[k], k === 'a' ? 2 : k === 'u' ? 0 : 1)
  $('txtNote').hidden = streams.size < 2
  $('txt').disabled =
    !records.length || (streams.size > 1 && !$('device').value)
  $('legend').innerHTML = list
    .map(
      (d) =>
        '<strong style="color:' +
        color(d.index) +
        '">' +
        esc(d.id) +
        ' · ' +
        fmt(d.last.a) +
        ' m/s²</strong>',
    )
    .join(' ')
  $('packets').textContent = records.length.toLocaleString() + ' packets'
  $('record').textContent = connected
    ? records.length && Date.now() - records.at(-1).at < 2000
      ? '● Recording'
      : 'Waiting for data'
    : records.length
      ? 'Recording stopped'
      : 'Idle'
  $('log').textContent = messages.join('\n')
}
const decoder = new TextDecoder()
function receive(e) {
  const raw = decoder.decode(e.target.value).trim(),
    parts = raw.split(',')
  if (parts.length < (v1 ? 4 : 2)) return log('Incomplete packet')
  const [ts] = parts,
    a = parseFloat(parts[v1 ? 2 : 1]),
    s = parseFloat(parts[1]),
    f = parseFloat(parts[3]),
    id = v1 ? 'V1' : parts[2]?.trim() || 'unknown'
  if (!Number.isFinite(a) && (!v1 || !Number.isFinite(f)))
    return log('Invalid packet ' + raw)
  const at = Date.now()
  start ??= at
  const t = (at - start) / 1000
  if (!streams.has(id)) {
    streams.set(id, {
      id,
      index: streams.size,
      t: [],
      a: [],
      f: [],
      breaks: [],
      seq: [],
    })
    $('device').add(new Option(id, id))
  }
  const d = streams.get(id),
    dt = t - d.t.at(-1)
  d.breaks.push(dt > Math.max(0.3, 3 / (d.last?.hz || 10)) ? 1 : 0)
  d.t.push(t)
  d.a.push(a)
  d.f.push(f)
  d.seq.push(records.length)
  const n = Math.min(20, d.t.length - 1)
  d.last = {
    at,
    t,
    u: Number.parseInt(ts),
    a,
    s,
    f,
    hz: n / (t - d.t.at(-1 - n)),
  }
  const values = v1
    ? [ts.trim(), s.toFixed(1), a.toFixed(2), f.toFixed(1)]
    : [ts.trim(), a.toFixed(2)]
  records.push({ at, t, values, id })
  $('csv').disabled = false
  log(raw)
}
function status(on) {
  connected = on
  $('connect').disabled = false
  $('connect').innerHTML = icon('bluetooth') + (on ? 'Disconnect' : 'Connect')
  $('status').textContent = on
    ? 'Connected · ' + (device.name || device.id)
    : 'Disconnected'
  $('status').classList.toggle('online', on)
  log($('status').textContent)
}
$('connect').onclick = async () => {
  error('')
  if (connected) {
    device.gatt.disconnect()
    return
  }
  $('connect').disabled = true
  $('status').textContent = 'Connecting…'
  const uuid = $('serviceUUID').value.trim().toLowerCase()
  try {
    device = await navigator.bluetooth.requestDevice({
      acceptAllDevices: true,
      optionalServices: [uuid],
    })
    const active = device
    let characteristic
    device.addEventListener(
      'gattserverdisconnected',
      () => {
        characteristic?.removeEventListener(
          'characteristicvaluechanged',
          receive,
        )
        if (active === device) status(false)
      },
      { once: true },
    )
    const server = await device.gatt.connect(),
      service = await server.getPrimaryService(uuid)
    characteristic = await service.getCharacteristic(
      $('charUUID').value.trim().toLowerCase(),
    )
    await characteristic.startNotifications()
    characteristic.addEventListener('characteristicvaluechanged', receive)
    status(true)
  } catch (e) {
    if (device?.gatt.connected) device.gatt.disconnect()
    status(false)
    error(e.message)
  }
}
if (!navigator.bluetooth) {
  error(
    'Bluetooth unavailable. Use Chrome on Android or desktop over HTTPS or localhost.',
  )
  $('connect').disabled = true
}
for (const ext of ['csv', 'txt'])
  $(ext).onclick = () => {
    const csv = ext === 'csv',
      prefix = v1 ? 'openrow_' : 'openrow_mantis_'
    const rows = csv
      ? [
          'wall_time,device_uptime_ms,' +
            (v1
              ? 'spm,acceleration_ms2,force_n'
              : 'acceleration_ms2,device_id'),
        ]
      : []
    for (const r of records) {
      if (!csv && $('device').value && r.id !== $('device').value) continue
      rows.push(
        csv
          ? [
              new Date(r.at).toISOString(),
              ...r.values,
              ...(v1 ? [] : [r.id]),
            ].join(',')
          : r.values.join('\n'),
      )
    }
    download(
      prefix +
        new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19) +
        '.' +
        ext,
      rows.join('\n'),
    )
  }
$('clear').onclick = () => {
  messages.length = 0
  schedule()
}
$('pause').onclick = () => pause(!paused)
$('device').onchange = schedule
$('span').onchange = () => {
  if (paused) state.set(state.view[0], +$('span').value)
  else schedule()
}
$('expand').onclick = () => fullscreen($('graphs'))
for (const [k] of graphs) {
  bindScale(k, schedule)
  gestures($(k + 'plot'), state)
}
window.onresize = schedule
new ResizeObserver(schedule).observe($('aplot'))
setInterval(() => {
  if (connected) schedule()
}, 1000)
window.onbeforeunload = (e) => {
  if (records.length) {
    e.preventDefault()
    e.returnValue = ''
  }
}
schedule()
