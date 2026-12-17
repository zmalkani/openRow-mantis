const { chromium } = require('playwright'),
  http = require('node:http'),
  fs = require('node:fs'),
  assert = require('node:assert/strict')
const server = http.createServer((req, res) => {
  if (!/^\/(web\/[a-z]+\.(css|js)|[a-z0-9]+\.html)$/.test(req.url))
    return res.writeHead(404).end()
  res.setHeader(
    'Content-Type',
    req.url.endsWith('.js')
      ? 'text/javascript'
      : req.url.endsWith('.css')
        ? 'text/css'
        : 'text/html',
  )
  res.end(fs.readFileSync('.' + req.url))
})
async function test() {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const b = await chromium.launch({ executablePath: process.env.TEST_CHROME })
  const errors = []
  try {
    for (const width of [1366, 390, 800]) {
      const p = await b.newPage({
        viewport: { width, height: 900 },
        hasTouch: width === 390,
      })
      p.setDefaultTimeout(7000)
      p.on('pageerror', (e) => {
        console.error(e)
        errors.push(e.message)
      })
      p.on('console', (m) => {
        if (m.type() === 'error') errors.push(m.text())
      })
      await p.addInitScript(() => {
        const device = new EventTarget(),
          characteristic = new EventTarget()
        window.packet = (msg) => {
          characteristic.value = new DataView(
            new TextEncoder().encode(msg).buffer,
          )
          characteristic.dispatchEvent(new Event('characteristicvaluechanged'))
        }
        characteristic.startNotifications = async () => {}
        device.name = 'Test RX'
        device.gatt = {
          connect: async () => ({
            getPrimaryService: async () => ({
              getCharacteristic: async () => characteristic,
            }),
          }),
          disconnect: () =>
            device.dispatchEvent(new Event('gattserverdisconnected')),
        }
        Object.defineProperty(navigator, 'bluetooth', {
          value: { requestDevice: async () => device },
        })
      })
      const snap = async (name) => {
        await p.screenshot({
          path: '/tmp/openrow-synthetic/' + name + width + '.png',
        })
        const overflow = await p.evaluate(
          () => document.documentElement.scrollWidth - innerWidth,
        )
        console.log(width, name, 'overflow', overflow)
        if (overflow > 0)
          errors.push(name + ' ' + width + ' overflow ' + overflow)
      }
      for (const page of ['index', 'v1', 'mantis', 'viewer']) {
        await p.goto(
          'http://127.0.0.1:' + server.address().port + '/' + page + '.html',
        )
        await p.waitForSelector('header')
        await snap(page)
        if (page === 'index') {
          await p.click('#theme')
          await snap('dark')
          await p.click('#theme')
          continue
        }
        if (page !== 'viewer') {
          await p.click('#connect')
          await p.evaluate((v1) => {
            for (let i = 0; i < 30; i++)
              packet(v1 ? i + ',23,1.54,200' : i + ',1.54,2')
          }, page === 'v1')
          await p.click('#pause')
          await p.evaluate(() => packet('100,21,1,30'))
          await p.waitForSelector('#packets:text("31 packets")')
          for (const ext of ['csv', 'txt']) {
            const single = ext === 'txt' && page === 'mantis'
            if (single) {
              assert.ok(await p.isDisabled('#txt'))
              await p.selectOption('#device', '2')
            }
            const [dl] = await Promise.all([
              p.waitForEvent('download'),
              p.click('#' + ext),
            ])
            const data = fs.readFileSync(await dl.path(), 'utf8')
            assert.equal(
              data.split('\n').length,
              ext === 'csv' ? 32 : single ? 60 : 124,
            )
          }
          await p.click('#pause')
          await p.click('#connect')
          continue
        }
        const load = async (name) => {
          await p.setInputFiles(
            '#file',
            '/tmp/openrow-synthetic/synthetic-' + name,
          )
          if (name.endsWith('txt'))
            await p.click(name.startsWith('noise') ? '#two' : '#four')
          await p.waitForSelector('#filename:text("' + name + '")')
          await p.waitForSelector('#cycles button')
        }
        await load(width === 1366 ? 'steady90.csv' : '3x20.csv')
        await snap('session')
        await p.click('#settings summary')
        await p.selectOption('#ascale', 'Manual')
        await p.fill('#amin', '-3')
        await p.fill('#amax', '3')
        await p.selectOption('#filter', 'Filtered')
        await p.click('#settings summary')
        await p.locator('#overview').scrollIntoViewIfNeeded()
        const overview = await p.locator('#overview').boundingBox()
        await p.mouse.move(overview.x + overview.width * 0.3, overview.y + 32)
        await p.mouse.down()
        await p.mouse.move(overview.x + overview.width * 0.7, overview.y + 32, {
          steps: 5,
        })
        await p.mouse.up()
        assert.ok(+(await p.inputValue('#window')) < 3000)
        await p.click('#reset')
        if (width === 390) {
          const client = await p.context().newCDPSession(p)
          await p.locator('#acc').scrollIntoViewIfNeeded()
          const rect = await p.locator('#acc').boundingBox()
          const send = (type, dx) =>
            client.send('Input.dispatchTouchEvent', {
              type,
              touchPoints: dx
                ? [
                    { x: 190 - dx, y: rect.y + 80 },
                    { x: 190 + dx, y: rect.y + 80 },
                  ]
                : [],
            })
          await send('touchStart', 30)
          await send('touchMove', 90)
          await send('touchEnd', 0)
          await p.waitForFunction(
            () => +document.querySelector('#window').value < 3000,
          )
          await p.click('#reset')
        }
        await p.locator('#acc').scrollIntoViewIfNeeded()
        const box = await p.locator('#acc').boundingBox(),
          y = box.y + 60,
          x = (f) => box.x + 52 + (box.width - 70) * f
        const drag = async (a, b) => {
          await p.mouse.move(x(a), y)
          await p.mouse.down()
          await p.mouse.move(x(b), y, { steps: 6 })
          await p.mouse.up()
        }
        await p.mouse.move(x(0.5), y)
        const span = +(await p.inputValue('#window'))
        await p.mouse.wheel(0, -300)
        await p.waitForFunction(
          (v) => +document.querySelector('#window').value < v,
          span,
        )
        const range = await p.textContent('#range')
        await drag(0.5, 0.3)
        await p.waitForFunction(
          (v) => document.querySelector('#range').textContent !== v,
          range,
        )
        await p.selectOption('#mode', 'select')
        await p.locator('#acc').scrollIntoViewIfNeeded()
        const rect = await p.locator('#acc').boundingBox()
        await p.mouse.move(x(0.2), rect.y + 30)
        await p.mouse.down()
        await p.mouse.move(x(0.8), rect.y + 30, { steps: 5 })
        await p.mouse.up()
        await p.waitForSelector('#rangeTitle:text("Selection")')
        await p.fill('#name', 'Test piece')
        await p.click('#save')
        await p.click('button:text("Test piece")')
        const [dl] = await Promise.all([
          p.waitForEvent('download'),
          p.click('#export'),
        ])
        const lines = fs.readFileSync(await dl.path(), 'utf8').split('\n')
        assert.ok(lines.length > 10 && lines.length < span * 20)
        await p.click('#cycles button:first-of-type >> nth=0')
        await p.locator('#cycles button').nth(1).click()
        assert.equal(await p.locator('#cycles .primary').count(), 2)
        await p.locator('#overlay').scrollIntoViewIfNeeded()
        await snap('cycles')
        await p.click('#expand')
        await p.click('#expand')
        await p.click('#clearSelection')
        await p.selectOption('#mode', 'edit')
        await p.fill('#window', '8')
        await p.press('#window', 'Tab')
        await p.locator('#acc').scrollIntoViewIfNeeded()
        const before = await p.textContent('#metrics')
        const plot = await p.locator('#acc').boundingBox()
        await p.mouse.click(x(0.5), plot.y + 30)
        await p.waitForFunction(
          (v) => document.querySelector('#metrics').textContent !== v,
          before,
        )
        await snap('zoom')
        await p.click('#undo')
        assert.equal(await p.textContent('#metrics'), before)
        await p.selectOption('#mode', 'pan')
        await snap('detail')
        await load(width === 1366 ? 'steady90.csv' : '3x20.csv')
        await p.waitForSelector('button:text("Test piece")')
        if (width === 1366) {
          for (const f of [
            'noise.txt',
            '2000m-race-style.txt',
            'two-devices-loss-reset.csv',
          ])
            await load(f)
          await p.check('#compare')
          await p.selectOption('#active', '1')
          await p.click('#theme')
          await snap('multi')
        }
      }
      await p.close()
    }
    assert.deepEqual(errors, [])
  } finally {
    await b.close()
  }
}
test()
  .catch((e) => {
    console.error(e)
    process.exitCode = 1
  })
  .finally(() => server.close())
