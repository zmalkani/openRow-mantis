const icons = {
  theme: 'M12 3a9 9 0 1 1 0 18 9 9 0 1 1 0-18 M12 3v18 M15 4v16 M18 6v12',
  arrow: 'M4 20 20 4M5 4h15v15',
  bluetooth: 'M5 6l14 11-7 5V2l7 5L5 18',
  expand: 'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6',
  file: 'M5 2h10l4 4v16H5zM9 17v-4m3 4V8m3 9v-6',
  wave: 'M1 12h5l3-9 5 18 3-9h6',
  radio: 'M5 4q-8 8 0 16M19 4q8 8 0 16M8 7q-5 5 0 10m8-10q5 5 0 10M12 10v4',
  upload: 'M12 17V2m-6 6 6-6 6 6M3 15v6h18v-6',
}
export const icon = (k) =>
  '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="' +
  icons[k] +
  '"/></svg>'
export const esc = (s) =>
  String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('"', '&quot;')
const pages = ['index', 'v1', 'mantis', 'viewer'],
  labels = ['Dashboard', 'V1 Live', 'Mantis Live', 'Analysis']
const page = document.body.id
// Vector artwork used to generate the OLED bitmap in firmware/include/logo.h.
const logo = `<svg aria-hidden="true" viewBox="0 0 960 720">
  <path fill-rule="evenodd" d="M323.42 34.14h323.35v646.83H323.42C144.8 680.97 0 536.18 0 357.56S144.8 34.14 323.42 34.14Z
    M166.62 357.56c0-89.81 72.8-162.61 162.61-162.61 43.13 0 84.49 17.13 114.99 47.63 30.5 30.5 47.63 71.86 47.63 114.98 0 89.81-72.8 162.61-162.62 162.61-89.81 0-162.61-72.8-162.61-162.61Z"/>
  <path d="M642.38 34.14c84.55 0 162.53 44.15 204.05 115.53 41.52 71.37 40.14 158.89-3.62 229-43.76 70.11-123.1 111.92-207.61 109.41l4.54-143.6c32.66.87 63.3-14.5 80.18-40.25 16.88-25.74 17.39-57.86 1.33-84.04-16.06-26.18-46.2-42.38-78.88-42.38V34.14Z"/>
  <path d="M756.88 680.98 616.69 535.63V325.04l343.31 355.94H756.88Z"/>
  <path d="M408.11 470.22H250.9v-41.13h49.66V304.61H250.9v-38.44q11.39 0 21.83-1.34 10.44-1.34 17.39-4.66 8.23-3.95 12.34-10.28 4.11-6.33 4.75-15.83h52.34v195.03h48.56v41.13Z"/>
</svg>`
document.body.insertAdjacentHTML(
  'afterbegin',
  '<header><a class="brand" href="index.html">' +
    logo +
    'openRow</a>' +
    (page === 'index'
      ? '<small>Rowing telemetry</small>'
      : '<nav>' +
        pages
          .map(
            (p, i) =>
              '<a ' +
              (p === page ? 'aria-current="page"' : '') +
              ' href="' +
              p +
              '.html">' +
              labels[i] +
              '</a>',
          )
          .join('') +
        '</nav>') +
    '<button id="theme" title="Switch light and dark mode" aria-label="Switch light and dark mode">' +
    icon('theme') +
    '</button></header>',
)
document
  .querySelectorAll('[data-icon]')
  .forEach((el) => el.insertAdjacentHTML('afterbegin', icon(el.dataset.icon)))
document.querySelector('#theme').onclick = () => {
  const theme =
    document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'
  document.documentElement.dataset.theme = theme
  window.dispatchEvent(new Event('resize'))
  try {
    localStorage.setItem('theme', theme)
  } catch {}
}
export function download(name, content) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(
    new Blob([content], {
      type: name.endsWith('txt') ? 'text/plain' : 'text/csv',
    }),
  )
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 5000)
}
