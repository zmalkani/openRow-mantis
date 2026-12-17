import test from 'node:test'
import assert from 'node:assert/strict'
import { parse, exportRows } from '../web/data.js'
import { detect, cycles, stats } from '../web/strokes.js'
import { cases, generate } from './synthetic.mjs'
for (const spec of cases)
  test(spec[0], () => {
    const { content, truth } = generate(spec)
    const { devices, duration, issues } = parse(content)
    const d = devices[0]
    d.strokes = cycles(d, detect(d))
    const s = stats(d, 0, duration)
    let matched = 0,
      j = 0
    for (const { time } of d.strokes) {
      while (truth[j] < time - 0.2) j++
      if (Math.abs(truth[j] - time) <= 0.2) {
        matched++
        j++
      }
    }
    console.log(spec[0], {
      matched,
      expected: truth.length,
      detected: s.count,
      rate: s.rate,
      issues,
    })
    assert.ok(matched / truth.length > 0.94 && matched / s.count > 0.94)
    assert.ok(Math.abs(s.hz - spec[2]) < 1)
    if (spec[0].startsWith('two')) {
      assert.equal(devices.length, 2)
      assert.ok(s.recorded < duration - 5)
    }
    if (spec[3] === 20) assert.ok(Math.abs(s.rate - 20) < 0.2)
    if (spec[4]) assert.ok(s.full.some((c) => c.drive && c.recovery))
    else assert.ok(!s.full.some((c) => c.drive))
    const subset = parse(exportRows(d, 10, 30)).devices[0]
    assert.equal(subset.a.length, stats(d, 10, 30).samples)
  })
test('TXT formats', () => {
  for (const spec of [cases[2], cases[4]]) {
    const { content } = generate(spec, true)
    assert.throws(() => parse(content))
    const d = parse(content, spec[4] ? 4 : 2).devices[0]
    assert.equal(d.a.length, spec[1] * spec[2])
    assert.equal(Number.isFinite(d.f[0]), spec[4])
  }
})
test('malformed rows, missing samples and ordering', () => {
  const {
    devices: [d],
    issues,
  } = parse(
    'acceleration_ms2,device_uptime_ms,device_id\n2,0,A\n,80,A\n3,40,A\n5,40,A\nno,time,A\n4,4000,A',
  )
  assert.deepEqual([...d.a], [2, 3, NaN, 4])
  assert.equal(d.breaks[3], 1)
  assert.ok(Object.keys(issues).length >= 4)
  assert.throws(() => parse('a,b\n1,2'))
})
test('reversed sensor, missing force and rest', () => {
  const spec = ['short', 120, 40, 25, true]
  const d = parse(generate(spec).content).devices[0]
  const reversed = { ...d, a: d.a.map((x) => -x), f: d.f.map(() => NaN) }
  const peaks = detect(reversed, 1, -1)
  assert.ok(peaks.length >= 49 && peaks.length <= 51)
  const silent = { ...reversed, a: d.a.map((x, i) => 0.03 * Math.sin(i * 0.8)) }
  assert.equal(detect(silent).length, 0)
  const missing = {
    ...d,
    f: d.f.map((x, i) => (i > 800 && i < 3000 ? NaN : x)),
  }
  assert.ok(detect(missing).length >= 49)
})
test('interval statistics use raw peaks, actual sample times and gaps', () => {
  const d = parse(
    'device_uptime_ms,spm,acceleration_ms2,force_n\n0,20,1,42\n50,21,5,41\n110,22,-2,65\n160,23,0,55\n5000,24,9,70',
  ).devices[0]
  d.strokes = []
  const s = stats(d, 0, 5),
    sub = stats(d, 0.05, 0.16)
  assert.equal(s.recorded, 0.16)
  assert.equal(sub.rate, 22)
  assert.equal(sub.min, -2)
  assert.equal(sub.peak, 5)
  assert.equal(sub.force, 65)
  assert.equal(sub.samples, 3)
  assert.ok(Number.isNaN(sub.avgPeak))
})
