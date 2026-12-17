import { icon } from './ui.js'
const routes = [
  ['v1', 'radio', 'openRow Live', 'V1'],
  ['mantis', 'wave', 'openRow mantis'],
  ['viewer', 'file', 'Session Analysis'],
]
document.querySelector('main').innerHTML =
  '<section class="scene"><h1>Dashboard</h1><canvas aria-hidden="true"></canvas></section><div class="rule"><small>Select a workspace</small></div>' +
  routes
    .map(
      ([url, symbol, name, tag]) =>
        '<a class="route" href="' +
        url +
        '.html">' +
        icon(symbol) +
        '<strong>' +
        name +
        (tag ? ' <sup>' + tag + '</sup>' : '') +
        '</strong><i>' +
        icon('arrow') +
        '</i></a>',
    )
    .join('')
// Procedural lake engraving.
function landscape() {
  const canvas = document.querySelector('canvas'),
    ctx = canvas.getContext('2d')
  const w = canvas.clientWidth,
    h = canvas.clientHeight
  canvas.width = w * 2
  canvas.height = h * 2
  ctx.scale(2, 2)
  let seed = 32
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const dark = document.documentElement.dataset.theme === 'dark'
  const sun = '#ff592f'
  const circle = (x, y, r, c) => {
    ctx.fillStyle = c
    ctx.beginPath()
    ctx.arc(x, y, r, 0, 7)
    ctx.fill()
  }
  const water = h * 0.62
  circle(w * 0.772, water - h * 0.228, h * 0.154, sun)
  const palette = dark
    ? ['#485955', '#365455', '#234142', '#091a1d']
    : ['#cfdbcf', '#abc4b9', '#729e94', '#386b64']
  for (let layer = 0; layer < 4; layer++) {
    let noise = 0
    for (let x = 0; x < w; x++) {
      const f = x / w
      noise = noise * 0.958 + (rand() - 0.5) * 1.9
      const profile = Math.max(0, (f - 0.37) * 1.6) ** 1.3
      const y =
        water -
        h *
          (0.024 +
            profile *
              (0.46 -
                layer * 0.095 +
                0.13 * Math.sin(16 * f + layer * 2) +
                0.036 * Math.cos(52 * f + layer * 6)) +
            0.07 * Math.sin(7 * f + layer) * Math.max(0, 1 - 2 * f)) +
        noise
      ctx.fillStyle = palette[layer]
      const trees = layer > 1 ? rand() ** 3 * h * 0.036 : 0
      ctx.fillRect(x, y - trees, 1, water - y + trees + 2)
    }
  }
  ctx.fillStyle = dark ? '#467672' : '#a7d2c7'
  ctx.fillRect(0, water, w, h - water)
  for (let i = 0; i < w * 2; i++) {
    const x = rand() * w,
      f = rand(),
      y = water + f * (h - water)
    ctx.globalAlpha = 0.14 + rand() * 0.5
    ctx.fillStyle =
      Math.abs(x - w * 0.77) < rand() * h * 0.15
        ? sun
        : rand() > 0.5
          ? palette[3]
          : '#e7efda'
    ctx.fillRect(x, y, rand() * (12 + f * 42), rand() * 1.35)
  }
  ctx.globalAlpha = 1
}
new ResizeObserver(landscape).observe(document.querySelector('canvas'))
window.onresize = landscape
