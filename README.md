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
3. The graph plots acceleration over time. The **Acceleration** card shows the current acceleration magnitude, and **Device Uptime** shows how long the TX has been running.
4. Use the export buttons at the top to save your session.

If `openRow_RX` doesn’t show up, check that the receiver is powered on and disconnect it from any other tab. If the dashboard connects but the graph stays blank, check whether the packet count on the RX OLED is increasing. If you change the BLE UUIDs in `RXmain.cpp`, update the **Service UUID** and **Char UUID** fields in the dashboard to match.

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
| `index.html` | Landing page for Mantis and V1. |
| `v1.html` | Original openRow dashboard. |

Issues and pull requests are welcome.
