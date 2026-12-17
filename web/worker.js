import { parse, smooth } from './data.js'
import { detect } from './strokes.js'
let session
onmessage = async ({
  data: { file, width, sensitivity, sign, windowMs, job },
}) => {
  try {
    if (file) session = parse(await file.text(), width)
    const results = session.devices.map((d) => ({
      marks: detect(d, sensitivity, sign),
      filteredA: smooth(d, 'a', windowMs / 1000),
      filteredF: smooth(d, 'f', windowMs / 1000),
    }))
    postMessage({ session: file ? session : null, results, job })
  } catch (e) {
    postMessage({ error: e.message, job })
  }
}
