# openRow mantis

openRow mantis was built to solve the problem of telemetry being too expensive for average rowing teams to afford. To solve this problem, openRow mantis is an acceleration-oriented, open-source telemetry system made of low-cost parts so anyone can build it, and use the technology to improve their rowing.

The unit in the boat measures the hull’s acceleration and sends it over LoRa. A second unit in the launch receives the packets and passes them over Bluetooth to a dashboard on the coach’s phone or laptop.

## How it works

- **Transmitter (TX)** sits in the shell. An ADXL345 measures acceleration on three axes, and the Heltec board sends the readings over 915 MHz LoRa. Its OLED shows the acceleration readings, device ID, and battery level.
- **Receiver (RX)** sits in the coach’s launch. Its OLED shows acceleration, signal strength, and packet count. It also sends the readings to the dashboard over Bluetooth Low Energy (BLE).

The radio link is one-way, from the shell to the launch. Each packet is 18 bytes of binary data to keep airtime down.

## Parts

| Part | Qty | Notes |
| --- | --- | --- |
| Heltec WiFi LoRa 32 V3 | 2 | One for TX and one for RX. Each board has an ESP32-S3, an SX1262 LoRa radio, an OLED, and a battery connector with onboard charging. |
| ADXL345 accelerometer | 1 | Connect to the TX board over I²C. SDA goes to GPIO 7 and SCL goes to GPIO 6. |
| 915 MHz antenna with U.FL connection | 2 | Attach one to each board before plugging in USB or battery power. Transmitting without an antenna can damage the radio. |
| 3.7 V LiPo battery | 2 | One per board. |
| 3D printed case or dry bag | 1+ | Protect the TX unit in the shell. |
| Jumper wires | A few | For wiring the ADXL345 to the TX board. |

## Flashing the boards

Open `src/` as a PlatformIO project. Build and upload the TX environment to the board going in the shell, then upload the RX environment to the board the coach will use.

If you’re setting up more than one boat, give each transmitter its own four-digit `ID` near the top of `src/TXmain.cpp` before flashing.

## Using the dashboard
**On desktop or Android**, open the [Mantis dashboard](https://zmalkani.github.io/openRow-mantis/mantis.html) in Chrome on a device with Bluetooth.

1. Power on both units. Check the RX OLED for incoming packets.
2. Click **Connect** in the dashboard and select `openRow_RX` in the Bluetooth picker. The status dot turns green when the dashboard connects.
3. The graph plots acceleration over time. The **Acceleration** card shows the signed X-axis acceleration, and **Device Uptime** shows how long the TX has been running.
4. Keep the tab visible during capture. Pause view freezes the plots while packets continue to record. Export CSV before navigating away. CSV preserves all transmitter IDs. For TXT, select a single transmitter if several are present.

If `openRow_RX` doesn’t show up, check that the receiver is powered on and disconnect it from any other tab. If the dashboard connects but the graph stays blank, check whether the packet count on the RX OLED is increasing. If you change the BLE UUIDs in `RXmain.cpp`, update the **Service UUID** and **Characteristic UUID** fields in the dashboard to match.

## Reviewing a session

Serve this directory with `python3 -m http.server 8000 --bind 127.0.0.1` and open [the dashboard](http://127.0.0.1:8000/). The same static files work on GitHub Pages. ES modules and the analysis worker need an HTTP origin. No build or data service is involved.

Open Session Analysis and drop a CSV or TXT recording. TXT requires choosing the packet layout. CSV columns can be in any order. Use **Analyze** to choose the device for statistics, manual edits and interval exports. Checkboxes control the plotted traces independently.

- Drag the overview or its handles to focus on a piece. Scroll or pinch over a trace to zoom and drag to pan. Double-click to fit.
- Shift-drag or choose **Select interval** to measure a piece. Name it and save it. Click a saved name to change its boundaries. Saved intervals are associated with the filename, size, modification time and session length in local storage. A renamed or copied file may have a different key.
- Zoom in and choose **Edit strokes** to add a peak or remove a marker. Corrections last until reimport or reload. Select multiple numbered rows below the overlay to inspect individual cycles.
- Graph smoothing is for display only. Stroke detection has its own filter. The table uses raw extrema and complete cycles. Compare timing CV across pieces of similar intensity.

### Interpretation

Device uptime is anchored to receiver wall time when available. Clock resets are inferred from sustained backward jumps. An unknown delay across a TXT reset cannot be recovered. Duplicates retain the first sample. Short packet losses break the graph and reduce recorded time, though peak detection can still use surrounding samples across up to 3.5 nominal steps capped at 210 ms. Normalized curves omit interrupted cycles. Missing values stay missing.

Acceleration depends on mounting direction. Choose the appropriate polarity and check markers visually. Detection uses an approximately 180 ms centered moving average, a local signal and noise threshold, and at least 1.02 seconds between automatic peaks. Acceleration peaks are landmarks, not catch or finish events. Force-based phase estimates require identifiable pulses and a nominal sample interval of 120 ms or less. They use 12% of peak force as a heuristic threshold. No boat speed, distance, split or power is inferred.

### Reproducing validation

Run `npm test` with Node 22 or later. Run `node tests/synthetic.mjs` to create labeled CSV, TXT and timestamp truth files in `/tmp/openrow-synthetic`. The optional browser suite uses Playwright and Chromium. Install them for testing with `npm install --no-save --package-lock=false playwright` and `npx playwright install chromium`, then run `node tests/browser.cjs`. Set `TEST_CHROME` to use an existing headless executable.

| Synthetic fixture | Known peaks | Matched within ±200 ms | Detected |
| --- | ---: | ---: | ---: |
| 90 min steady, 270,000 samples | 1800 | 1800 | 1800 |
| 3 × 20 min with rests | 1441 | 1441 | 1441 |
| Race-style effort | 225 | 224 | 224 |
| Two devices, losses and reset, first device scored | 141 | 141 | 141 |
| Noisy acceleration | 131 | 131 | 131 |

Each reference peak can match once. These deterministic signals share a simplified pulse model. The results describe regression coverage only. Validate against synchronized real recordings before relying on the timing estimates. The browser suite uses a simulated Bluetooth characteristic. Physical checks still include pairing, reconnects, sustained packet delivery, multi-transmitter reception, sensor direction, force calibration and visibility on the water.

## Radio setup

The firmware defaults to 915 MHz. If you use a different band, check local rules and use boards and antennas for that band. Set `kLoRaFrequencyMhz` in both `src/TXmain.cpp` and `src/RXmain.cpp`. Bandwidth and spreading factor also need to match on both units.

Antenna placement affects range. Keep the antennas up and clear of the hull where possible.

## Repo layout

| File | purpose |
| --- | --- |
| `src/TXmain.cpp` | Reads the accelerometer and sends LoRa packets. |
| `src/RXmain.cpp` | Receives LoRa packets and forwards the readings over BLE. |
| `src/platformio.ini` | PlatformIO configuration for both boards. |
| `mantis.html` | Live Mantis dashboard. |
| `index.html` | Dashboard selector. |
| `v1.html` | V1 live dashboard. |
| `viewer.html` | Local session analysis. |
| `web/` | Shared browser modules and styles. |

Issues and pull requests are welcome.
