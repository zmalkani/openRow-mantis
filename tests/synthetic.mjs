import { writeFileSync, mkdirSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
export const cases = [
  ['steady90', 5400, 50, 20, false],
  ['3x20', 3840, 20, 22, true],
  ['2000m-race-style', 390, 40, 34, true],
  ['two-devices-loss-reset', 360, 25, 24, false],
  ['noise', 300, 30, 26, false],
]
export function generate([name, duration, hz, rate, v1], txt = false) {
  let seed = 343,
    random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const multi = name.startsWith('two'),
    rows = txt
      ? []
      : [
          v1
            ? 'wall_time,device_uptime_ms,spm,acceleration_ms2,force_n'
            : 'device_id,acceleration_ms2,wall_time,device_uptime_ms',
        ]
  const truth = [],
    gap = (t) => multi && t >= 230 && t < 236
  let phase = 0
  for (let i = 0; i < duration * hz; i++) {
    const t = i / hz,
      rest = name === '3x20' && t % 1320 >= 1200
    const spm = rest
      ? 0
      : rate +
        Math.sin(t / 20) * 0.9 +
        (name === '3x20'
          ? Math.floor(t / 1320) * 2
          : name.startsWith('2000') && t > 340
            ? 4
            : 0)
    const prev = phase
    phase += spm / 60 / hz
    if (Math.floor(prev - 0.3) !== Math.floor(phase - 0.3) && !gap(t))
      truth.push(t)
    if (gap(t) || (multi && random() < 0.018)) continue
    for (let dev = 0; dev < (multi ? 2 : 1); dev++) {
      const x = (phase + dev * 0.04) % 1
      const pulse = (p, w) => Math.exp(-(((x - p) / w) ** 2))
      const a =
        (rest
          ? 0
          : (2.1 * pulse(0.3, 0.105) -
              1.6 * pulse(0.11, 0.065) -
              0.48 * pulse(0.63, 0.2)) *
            (1 + 0.13 * Math.sin(t))) +
        (random() - 0.5) * (name === 'noise' ? 1.1 : 0.22)
      const force =
        (rest ? 0 : (390 + 24 * Math.sin(t)) * pulse(0.3, 0.112)) + random() * 4
      const up = Math.round(1000 * t) + (multi && t >= 120 ? -120000 : 0)
      const wall = new Date(
        1750000000000 + Math.round(t * 1000) + dev * 4,
      ).toISOString()
      const values = v1
        ? [up, spm.toFixed(1), a.toFixed(2), force.toFixed(1)]
        : [up, a.toFixed(2)]
      rows.push(
        txt
          ? values.join('\n')
          : v1
            ? [wall, ...values].join(',')
            : [dev + 1, values[1], wall, up].join(','),
      )
    }
  }
  return { content: rows.join('\n'), truth }
}
if (
  process.argv[1] &&
  pathToFileURL(process.argv[1]).href === import.meta.url
) {
  const dest = process.argv[2] || '/tmp/openrow-synthetic'
  mkdirSync(dest, { recursive: true })
  for (const item of cases)
    for (const txt of item[0] === 'noise' || item[0].startsWith('2000')
      ? [true, false]
      : [false]) {
      const { content, truth } = generate(item, txt)
      writeFileSync(
        dest + '/synthetic-' + item[0] + (txt ? '.txt' : '.csv'),
        content,
      )
      writeFileSync(
        dest + '/synthetic-' + item[0] + '.truth.json',
        JSON.stringify(truth),
      )
    }
}
