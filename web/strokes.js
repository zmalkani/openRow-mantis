import { lower, mean, smooth, valid } from './data.js'
export function detect(d, sensitivity = 1, sign = 1) {
  d = { ...d, breaks: d.breaks.map((x) => (x === 2 ? 0 : x)) }
  const { t } = d
  if (!d.f.some((x) => x > 10)) return peaksFor(d, sensitivity, sign, false)
  const force = peaksFor(d, sensitivity, sign, true)
  // Only fall back inside a missing-force region. A valid quiet force
  // signal is evidence of rest, even if the accelerometer is moving.
  if (!d.f.every(valid)) {
    const indices = force.map((p) => p.i)
    const extra = peaksFor(d, sensitivity, sign, false).filter((m) => {
      if (valid(d.f[m.i])) return false
      const j = lower(indices, m.i)
      return [force[j - 1], force[j]].every(
        (p) => !p || Math.abs(t[m.i] - t[p.i]) >= 1.02,
      )
    })
    for (const m of extra) {
      m.confidence = 'Review'
      force.push(m)
    }
    force.sort((a, b) => a.i - b.i)
  }
  return force
}
function peaksFor(d, sensitivity, sign, force) {
  const { t } = d,
    k = force ? 'f' : 'a'
  const y = smooth(d, k, 0.18),
    base = smooth(d, k, 2.7)
  const signal = y.map((v, i) => (force ? v : sign * (v - base[i])))
  // Local energy adapts to changing effort. Residuals approximate the noise floor.
  const energy = signal.map((v) => v * v),
    noise = y.map((v, i) => (v - d[k][i]) ** 2)
  const rms = smooth({ ...d, energy }, 'energy', 10),
    variance = smooth({ ...d, noise }, 'noise', 6)
  const peaks = []
  for (let i = 1; i < t.length - 1; i++) {
    if (
      d.breaks[i] ||
      d.breaks[i + 1] ||
      !(signal[i] > signal[i - 1] && signal[i] >= signal[i + 1])
    )
      continue
    const threshold =
      Math.max(
        force ? 12 : 0.12,
        Math.sqrt(rms[i]) * 0.88,
        Math.sqrt(variance[i]) * 2,
      ) / sensitivity
    if (!(signal[i] > threshold)) continue
    let left = i,
      right = i
    while (
      left > 0 &&
      !d.breaks[left] &&
      t[i] - t[left] < 0.8 &&
      signal[left] > signal[i] * 0.52
    )
      left--
    while (
      right < t.length - 1 &&
      !d.breaks[right + 1] &&
      t[right] - t[i] < 0.8 &&
      signal[right] > signal[i] * 0.52
    )
      right++
    if (
      !(
        signal[left] <= signal[i] * 0.52 && signal[right] <= signal[i] * 0.52
      ) ||
      t[right] - t[left] < 0.13
    )
      continue
    const last = peaks.at(-1)
    if (last && t[i] - t[last.i] < 1.02) {
      if (signal[last.i] >= signal[i]) continue
      peaks.pop()
    }
    peaks.push({
      i,
      confidence:
        signal[i] > threshold * 1.45 && d.step <= 0.12 ? 'Strong' : 'Review',
    })
  }
  return peaks
}
export function extent(x, l, r) {
  let min = Infinity,
    max = -Infinity
  for (let i = l; i < r; i++)
    if (valid(x[i])) {
      min = Math.min(min, x[i])
      max = Math.max(max, x[i])
    }
  return min === Infinity ? [NaN, NaN] : [min, max]
}
export function cycles(d, marks) {
  const { t, a, f } = d
  function onset(i) {
    if (!(f[i] > 10)) return
    let l = i,
      r = i
    while (l > 0 && !d.breaks[l] && f[l] > f[i] * 0.12) l--
    while (r < t.length - 1 && !d.breaks[r + 1] && f[r] > f[i] * 0.12) r++
    if (
      !(f[l] <= f[i] * 0.12 && f[r] <= f[i] * 0.12) ||
      d.breaks[l + 1] ||
      d.breaks[r] ||
      t[r] - t[l] < 0.15
    )
      return
    return { l, r }
  }
  const pulses = marks.map((m) => onset(m.i))
  return marks.map(({ i, confidence }, j) => {
    const result = { i, time: t[i], confidence },
      next = marks[j + 1]?.i
    const p = pulses[j],
      q = pulses[j + 1],
      timed = p && q && p.r < q.l && d.step <= 0.12
    const l = timed ? p.l : i,
      r = timed ? q.l : next,
      seconds = t[r] - t[l]
    if (!(seconds >= 1 && seconds <= 5.5)) return result
    for (let h = l + 1; h <= r; h++)
      if (d.breaks[h] === 1 || (!valid(a[h]) && !valid(f[h]))) return result
    const [low, high] = extent(a, l, r),
      peak = extent(f, l, timed ? p.r : r)[1]
    Object.assign(result, {
      l,
      r,
      seconds,
      rate: 60 / seconds,
      low,
      high,
      peak,
    })
    if (timed) {
      const drive = t[p.r] - t[l],
        recovery = seconds - drive
      Object.assign(result, {
        drive,
        recovery,
        ratio: drive / recovery,
        ttp: t[f.indexOf(peak, l)] - t[l],
      })
    }
    return result
  })
}
export function stats(d, start, end) {
  const l = lower(d.t, start),
    r = lower(d.t, end + 1e-8)
  const marks = d.strokes.filter((s) => s.time >= start && s.time <= end)
  const full = marks.filter(
    (s) => s.seconds && d.t[s.l] >= start && d.t[s.r] <= end,
  )
  let recorded = 0,
    steps = 0,
    rateSum = 0,
    n = 0,
    max = -Infinity
  for (let i = l; i < r; i++) {
    if (i > l && !d.breaks[i]) {
      recorded += d.t[i] - d.t[i - 1]
      steps++
    }
    if (valid(d.s[i]) && d.s[i] >= 0) {
      rateSum += d.s[i]
      n++
      max = Math.max(max, d.s[i])
    }
  }
  const avg = (k) => mean(full.map((s) => s[k]).filter(valid))
  const period = avg('seconds')
  const [min, peak] = extent(d.a, l, r)
  return {
    duration: end - start,
    recorded,
    samples: r - l,
    hz: steps / recorded,
    count: marks.length,
    rate: n ? rateSum / n : 60 / period,
    max: n
      ? max
      : extent(
          full.map((s) => s.rate),
          0,
          full.length,
        )[1],
    measured: !!n,
    peak,
    min,
    avgPeak: avg('high'),
    force: extent(d.f, l, r)[1],
    avgForce: avg('peak'),
    cv:
      full.length < 2
        ? NaN
        : (100 * Math.sqrt(mean(full.map((s) => (s.seconds - period) ** 2)))) /
          period,
    full,
  }
}
