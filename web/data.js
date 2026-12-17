export const valid = Number.isFinite
export const mean = (a) =>
  a.length ? a.reduce((s, x) => s + x, 0) / a.length : NaN
export function lower(a, x, l = 0, r = a.length) {
  while (l < r) {
    let m = (l + r) >>> 1
    if (a[m] < x) l = m + 1
    else r = m
  }
  return l
}
const num = (x) => (x?.trim() && valid(Number(x)) ? Number(x) : NaN)
const fields = (line) =>
  line
    .split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/)
    .map((x) => x.trim().replace(/^"|"$/g, '').replaceAll('""', '"'))
export function parse(text, width) {
  const rows = text
      .replace(/^\uFEFF/, '')
      .replace(/\r?\n$/, '')
      .split(/\r?\n/),
    csv = rows[0].includes(',')
  const head = csv ? fields(rows.shift().toLowerCase()) : []

  if (!csv && ![2, 4].includes(width))
    throw Error('Choose the TXT packet format.')
  const v1 = csv
    ? head.includes('force_n') || head.includes('spm')
    : width === 4
  const cols = [
    'device_uptime_ms',
    'acceleration_ms2',
    'spm',
    'force_n',
    'device_id',
    'wall_time',
  ].map((x) => head.indexOf(x))
  if (csv && ((cols[0] < 0 && cols[5] < 0) || cols[1] < 0))
    throw Error(
      'Expected acceleration_ms2 and device_uptime_ms or wall_time in the CSV header.',
    )
  const groups = new Map(),
    issues = {}
  const warn = (msg) => (issues[msg] = (issues[msg] || 0) + 1)
  for (let i = 0; i < rows.length; i += csv ? 1 : width) {
    const p = csv ? fields(rows[i]) : rows.slice(i, i + width)
    const [u, a, s, f, id, wall] = csv
      ? cols.map((j) => p[j])
      : width === 2
        ? p
        : [p[0], p[2], p[1], p[3]]
    const up = num(u),
      w = wall ? Date.parse(wall) : NaN
    if (!(up >= 0) && !valid(w)) {
      warn('Rows skipped without time')
      continue
    }
    if (csv && !valid(w)) warn('Missing wall times')
    if (!(up >= 0)) warn('Missing uptime')
    const name = id || (v1 ? 'V1' : 'Unknown')
    if (!id && csv && !v1) warn('Missing IDs grouped together')
    if (!groups.has(name)) groups.set(name, [])
    const row = { u: up >= 0 ? up : NaN, w, a: num(a), s: num(s), f: num(f) }
    if (!valid(row.a) || (v1 && (!valid(row.s) || !valid(row.f))))
      warn('Incomplete samples')
    groups.get(name).push(row)
  }
  if (!csv && rows.length % width) warn('Partial TXT packet — check alignment')
  let origin = Infinity
  const devices = []
  for (const [id, rows] of groups) {
    if (
      rows.every((r) => valid(r.w)) &&
      rows.some((r, i) => i && r.w < rows[i - 1].w)
    ) {
      rows.sort((a, b) => a.w - b.w)
      warn('Reordered by wall time')
    }
    const anchored = rows.find((r) => valid(r.w) && valid(r.u))
    let offset = anchored ? anchored.w - anchored.u : 0,
      prev,
      epoch = 0
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i]
      if (prev && r.u < prev.u) {
        // Require a sustained reversal, so a late packet doesn't create an epoch.
        const next = rows[i + 1]
        if (
          r.u < prev.u - 1000 &&
          next &&
          next.u < prev.u &&
          next.u >= r.u &&
          (r.u < prev.u * 0.4 || r.w >= prev.w)
        ) {
          epoch++
          offset = (r.w > prev.time ? r.w : prev.time + 1) - r.u
          warn('Probable clock resets (downtime uncertain)')
        } else warn('Out-of-order samples')
      }
      r.epoch = epoch
      r.time = valid(r.u) ? offset + r.u : r.w
      prev = r
    }
    rows.sort((x, y) => x.time - y.time)
    let last,
      dt = []
    const d = {
      id,
      v1,
      aligned: !!anchored,
      t: [],
      u: [],
      w: [],
      a: [],
      s: [],
      f: [],
      breaks: [],
    }
    for (const r of rows) {
      if (last && last.time === r.time) {
        warn('Duplicate times skipped (first retained)')
        continue
      }
      d.breaks.push(last && last.epoch !== r.epoch ? 1 : 0)
      if (last && last.epoch === r.epoch) dt.push(r.time - last.time)
      d.t.push(r.time)
      for (const k of ['u', 'w', 'a', 's', 'f']) d[k].push(r[k])
      last = r
    }
    if (!d.a.some(valid) && !d.f.some(valid)) {
      warn('Devices without usable measurements skipped')
      continue
    }
    origin = Math.min(origin, d.t[0])
    dt.sort((a, b) => a - b)
    d.step = (dt[Math.floor(dt.length / 2)] || 100) / 1000
    if (
      dt.some(
        (x) =>
          Math.abs(x - d.step * 1000) > 0.35 * d.step * 1000 &&
          x < d.step * 1750,
      )
    )
      warn('Irregular sample spacing')
    if (d.step > 0.2) warn('Low sampling rate • stroke estimates unreliable')
    for (let i = 1; i < d.t.length; i++)
      if (d.t[i] - d.t[i - 1] > d.step * 1750) {
        if (!d.breaks[i])
          d.breaks[i] =
            d.t[i] - d.t[i - 1] <= Math.min(210, d.step * 3500) ? 2 : 1
        warn('Sampling gaps (>1.75× median step)')
      }
    devices.push(d)
  }
  if (!devices.length)
    throw Error(
      'No usable timestamped acceleration or force samples. Check the file and format.',
    )
  if (devices.length > 1 && devices.some((d) => !d.aligned)) {
    warn('Unaligned clocks • each device starts at zero')
    for (const d of devices) {
      const start = d.t[0]
      d.t = d.t.map((t) => t - start)
    }
    origin = 0
  }
  for (const d of devices) {
    d.t = d.t.map((t) => (t - origin) / 1000)
    for (const k of ['t', 'u', 'w', 'a', 's', 'f', 'breaks'])
      d[k] = Float64Array.from(d[k])
  }
  return {
    devices,
    issues,
    duration: Math.max(...devices.map((d) => d.t.at(-1))),
  }
}
export function smooth(d, k, seconds) {
  const x = d[k],
    out = new Float64Array(x.length)
  let l = 0,
    r = 0,
    total = 0
  for (let i = 0; i < x.length; i++) {
    if (d.breaks[i] || !valid(x[i])) {
      r = l = i
      total = 0
    }
    if (!valid(x[i])) {
      out[i] = NaN
      l = r = i + 1
      continue
    }
    while (l < i && d.t[i] - d.t[l] > seconds / 2) total -= x[l++]
    while (
      r < x.length &&
      (r === i || !d.breaks[r]) &&
      valid(x[r]) &&
      d.t[r] - d.t[i] <= seconds / 2
    )
      total += x[r++]
    out[i] = total / (r - l)
  }
  return out
}
export function exportRows(d, start, end) {
  const rows = [
    'wall_time,device_uptime_ms,' +
      (d.v1 ? 'spm,acceleration_ms2,force_n' : 'acceleration_ms2,device_id'),
  ]
  for (let i = lower(d.t, start); i < d.t.length && d.t[i] <= end; i++) {
    const values = d.v1 ? [d.s[i], d.a[i], d.f[i]] : [d.a[i]]
    rows.push(
      [valid(d.w[i]) ? new Date(d.w[i]).toISOString() : '', d.u[i], ...values]
        .map((x) => (Number.isNaN(x) ? '' : x))
        .join(',') + (d.v1 ? '' : ',"' + d.id.replaceAll('"', '""') + '"'),
    )
  }
  return rows.join('\n')
}
