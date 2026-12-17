import { mean, valid } from './data.js'
import { context, css, color, $, fmt } from './plot.js'
import { esc } from './ui.js'
function normalized(d, s, k) {
  const y = d[k],
    t = d.t
  for (let i = s.l; i <= s.r; i++)
    if (!valid(y[i]) || (i > s.l && d.breaks[i])) return
  let j = s.l
  const curve = []
  for (let i = 0; i <= 100; i++) {
    const x = t[s.l] + (s.seconds * i) / 100
    while (j < s.r - 1 && t[j + 1] < x) j++
    if (!valid(y[j]) || !valid(y[j + 1])) return
    curve.push(y[j] + ((y[j + 1] - y[j]) * (x - t[j])) / (t[j + 1] - t[j]))
  }
  return curve
}
export function overlay(groups, selected) {
  const frame = context($('overlay'))
  if (!frame) return
  const { c, w, h } = frame
  let low = Infinity,
    high = -Infinity
  const data = groups.map(({ d, full, label }, index) => {
    const curves = full
      .map((s) => ({ s, y: normalized(d, s, $('channel').value) }))
      .filter((o) => o.y)
    const avg = [],
      sd = []
    for (let i = 0; curves.length && i <= 100; i++) {
      const values = curves.map((o) => o.y[i])
      avg[i] = mean(values)
      sd[i] = Math.sqrt(mean(values.map((v) => (v - avg[i]) ** 2)))
      for (const v of values) {
        low = Math.min(v, low, avg[i] - sd[i])
        high = Math.max(v, high, avg[i] + sd[i])
      }
    }
    return { d, curves, avg, sd, label, color: color(index) }
  })
  $('key').innerHTML = data
    .map(
      (g) =>
        '<strong style="color:' +
        g.color +
        '">' +
        esc(g.label) +
        ' · ' +
        g.curves.length +
        ' cycles</strong>',
    )
    .join(' ')
  $('note').textContent = valid(low)
    ? 'Solid lines show means. Select cycles in the table to compare them. Only complete cycles with continuous data are included.'
    : 'No complete cycles for this signal and range.'
  if (!valid(low)) return
  const X = (i) => 52 + (i * (w - 76)) / 100,
    Y = (y) => h - 32 - ((h - 52) * (y - low)) / (high - low || 1)
  c.fillStyle = css('muted')
  c.textAlign = 'right'
  for (let j = 0; j <= 4; j++) {
    const v = low + (j * (high - low)) / 4
    c.fillText(fmt(v, 1), 44, Y(v) + 4)
    c.fillRect(52, Y(v), w - 76, 0.45)
    c.fillText(j * 25 + '%', X(j * 25) + 10, h - 6)
  }
  function line(y, stroke, size, alpha) {
    c.strokeStyle = stroke
    c.lineWidth = size
    c.globalAlpha = alpha
    c.beginPath()
    y.forEach((v, i) => c.lineTo(X(i), Y(v)))
    c.stroke()
  }
  for (const g of data) {
    if ($('band').checked) {
      c.beginPath()
      g.avg.forEach((v, i) => c.lineTo(X(i), Y(v + g.sd[i])))
      for (let i = 100; i >= 0; i--) c.lineTo(X(i), Y(g.avg[i] - g.sd[i]))
      c.fillStyle = g.color
      c.globalAlpha = 0.17
      c.fill()
    }
    if ($('individual').checked)
      for (const o of g.curves)
        line(o.y, g.color, 0.8, Math.min(0.22, 3 / g.curves.length))
    line(g.avg, g.color, 2.8, 1)
  }
  let j = data.length
  for (const [stroke, number] of selected) {
    const curve = data[0].curves.find((o) => o.s === stroke)
    const ink = color(j++)
    if (curve) line(curve.y, ink, 2, 1)
    $('key').insertAdjacentHTML(
      'beforeend',
      ' <strong style="color:' +
        ink +
        '">#' +
        number +
        (curve ? '' : ' · gap') +
        '</strong>',
    )
  }
}
