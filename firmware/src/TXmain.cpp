#include <Arduino.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>
#include <RadioLib.h>
#include <SPI.h>
#include <Wire.h>

#include "dashboard.h"
#include "logo.h"

namespace {

//TX DEVICE ID - 4 digit identifier
int ID = 0000;

constexpr uint32_t kSerialBaud = 115200;
constexpr uint32_t kPacketIntervalMs = 5;    // keep minimal guard; cadence is primarily limited by TX-complete
constexpr uint32_t kDisplayIntervalMs = 200; // display update decoupled from TX
constexpr bool kVerbosePacketLogs = false;

// ADXL345 IMU on separate I2C bus (Wire1)
constexpr int kImuSda = 7;
constexpr int kImuScl = 6;

constexpr int kOledRst = 21;
constexpr int kVextCtrl = 36;
constexpr uint8_t kOledAddress = 0x3C;
constexpr int kOledWidth = 128;
constexpr int kOledHeight = 64;


// Heltec WiFi LoRa 32 V3 onboard SX1262 wiring.
constexpr int kLoRaNss = 8;
constexpr int kLoRaSck = 9;
constexpr int kLoRaMosi = 10;
constexpr int kLoRaMiso = 11;
constexpr int kLoRaRst = 12;
constexpr int kLoRaBusy = 13;
constexpr int kLoRaDio1 = 14;

constexpr float kLoRaFrequencyMhz = 915.0;
constexpr float kLoRaBandwidthKhz = 500.0;  // 500kHz: ~17ms airtime
constexpr uint8_t kLoRaSpreadingFactor = 7;
constexpr uint8_t kLoRaCodingRate = 5;
constexpr uint8_t kLoRaSyncWord = 0x12;
constexpr int8_t kLoRaTxPowerDbm = 14;
constexpr uint16_t kLoRaPreambleLength = 8;
constexpr float kLoRaTcxoVoltage = 1.7;

SX1262 radio = new Module(kLoRaNss, kLoRaDio1, kLoRaRst, kLoRaBusy);
Adafruit_SSD1306 display(kOledWidth, kOledHeight, &Wire, kOledRst);
BatteryMonitor battery;

// Binary telemetry packet — 10 bytes: timestamp + X axis + device ID
struct __attribute__((packed)) TelemetryPacket {
  uint32_t timestampMs;
  float accX;
  uint16_t deviceId;
};

// ADXL345 IMU constants
constexpr uint8_t kAdxlAddress = 0x53;
constexpr uint8_t kAdxlDataX0 = 0x32;
constexpr uint8_t kAdxlPowerCtl = 0x2D;
bool imuReady = false;

uint32_t lastPacketAtMs = 0;
uint32_t lastDisplayAtMs = 0;
volatile bool txComplete = true;
float lastAccXMps2 = 0.0f;
bool radioReady = false;
bool displayReady = false;



float readAccelX() {
  if (!imuReady) {
    return 0.0f;
  }
  
  Wire1.beginTransmission(kAdxlAddress);
  Wire1.write(kAdxlDataX0);
  Wire1.endTransmission();
  
  if (Wire1.requestFrom((uint8_t)kAdxlAddress, (uint8_t)6) != 6) {
    return 0.0f;
  }
  
  int16_t x = Wire1.read() | (Wire1.read() << 8);
  // Read and discard Y, Z to keep the I2C transaction clean
  Wire1.read(); Wire1.read();
  Wire1.read(); Wire1.read();

  lastAccXMps2 = x * 0.0383f;
  return lastAccXMps2;
}

void IRAM_ATTR onTxDone() {
  txComplete = true;
}

void printRadioError(int16_t state) {
  Serial.print(F("LoRa error: "));
  Serial.println(state);
}

bool startRadio() {
  SPI.begin(kLoRaSck, kLoRaMiso, kLoRaMosi, kLoRaNss);

  const int16_t state = radio.begin(
      kLoRaFrequencyMhz,
      kLoRaBandwidthKhz,
      kLoRaSpreadingFactor,
      kLoRaCodingRate,
      kLoRaSyncWord,
      kLoRaTxPowerDbm,
      kLoRaPreambleLength,
      kLoRaTcxoVoltage);

  if (state != RADIOLIB_ERR_NONE) {
    printRadioError(state);
    return false;
  }

  radio.setDio2AsRfSwitch(true);
  radio.setDio1Action(onTxDone);  // ISR fires when TX finishes
  return true;
}

bool startDisplay() {
  pinMode(kVextCtrl, OUTPUT);
  digitalWrite(kVextCtrl, LOW);
  delay(100);
  Serial.println(F("  Vext enabled"));

  // Initialize Wire on Heltec V3 default I2C pins (GPIO 17/18) for OLED
  Wire.begin(17, 18);
  Serial.println(F("  Wire begin (17, 18)"));

  if (!display.begin(SSD1306_SWITCHCAPVCC, kOledAddress)) {
    Serial.println(F("  OLED init FAILED"));
    return false;
  }
  
  Serial.println(F("  OLED init success"));

  display.setRotation(dashboard::kRotation);
  return true;
}

void showSplash() {
  if (!displayReady) {
    return;
  }
  showOpenRowSplash(display);
}

bool startIMU() {
  // Initialize Wire1 on GPIO 6/7 for ADXL345
  Wire1.begin(kImuSda, kImuScl);
  Serial.println(F("  Wire1 begin (7, 6)"));
  
  // Check if ADXL345 is present by reading WHO_AM_I register (0x00, should be 0xE5)
  Wire1.beginTransmission(kAdxlAddress);
  Wire1.write(0x00);
  Wire1.endTransmission();
  
  Wire1.requestFrom((uint8_t)kAdxlAddress, (uint8_t)1);
  if (Wire1.available()) {
    uint8_t whoAmI = Wire1.read();
    Serial.print(F("  WHO_AM_I: 0x"));
    Serial.println(whoAmI, HEX);
    if (whoAmI != 0xE5) {
      Serial.println(F("  ADXL345 WHO_AM_I mismatch"));
      return false;
    }
  } else {
    Serial.println(F("  No I2C response from ADXL345"));
    return false;
  }
  
  // Enable power (POWER_CTL = 0x2D, set bit 3 for measurement mode)
  Wire1.beginTransmission(kAdxlAddress);
  Wire1.write(kAdxlPowerCtl);
  Wire1.write(0x08);  // Measurement mode
  Wire1.endTransmission();
  
  delay(50);
  
  // Set range to 16G (DATA_FORMAT = 0x31, value = 0x0B)
  Wire1.beginTransmission(kAdxlAddress);
  Wire1.write(0x31);
  Wire1.write(0x0B);
  Wire1.endTransmission();
  
  Serial.println(F("  ADXL345 configured"));
  return true;
}

void updateDisplay(uint32_t timestampMs) {
  if (!displayReady) {
    return;
  }

  dashboard::header(display, "TX", radioReady ? "LIVE" : "RF ERR");
  dashboard::row(display, 14, "openRow", "");
  dashboard::acceleration(display, lastAccXMps2, true);

  char text[24];
  snprintf(text, sizeof(text), "%04d", ID);
  dashboard::row(display, 58, "Device ID", "");
  display.setTextSize(2);
  display.setCursor((display.width() - 12 * static_cast<int>(strlen(text))) / 2, 71);
  display.print(text);
  display.setTextSize(1);
  dashboard::timestamp(display, timestampMs, true);

  dashboard::batteryFooter(display, battery);
  display.display();
}

void sendTelemetryPacket(uint32_t timestampMs, int ID) {
  TelemetryPacket pkt;
  pkt.timestampMs = timestampMs;
  pkt.accX = lastAccXMps2;
  pkt.deviceId = static_cast<uint16_t>(ID);

  if (kVerbosePacketLogs) {
    Serial.printf("TX t=%lu x=%.3f id=%d\n", timestampMs, pkt.accX, pkt.deviceId);
  }

  const int16_t state = radio.startTransmit(reinterpret_cast<uint8_t*>(&pkt), sizeof(pkt));
  if (state != RADIOLIB_ERR_NONE) {
    printRadioError(state);
    txComplete = true;
  }
}

}  // namespace

void setup() {
  Serial.begin(kSerialBaud);
  delay(500);
  Serial.println(F("\n\n=== openRow startup ==="));

  Serial.println(F("Starting display..."));
  displayReady = startDisplay();
  showSplash();
  Serial.print(F("Display ready: "));
  Serial.println(displayReady ? "YES" : "FAIL");

  Serial.println(F("Starting IMU..."));
  imuReady = startIMU();
  Serial.print(F("IMU ready: "));
  Serial.println(imuReady ? "YES" : "FAIL");

  Serial.println(F("Starting radio..."));
  radioReady = startRadio();
  if (!radioReady) {
    Serial.println(F("Radio init failed. Check board type, antenna, and LoRa pin map."));
  } else {
    Serial.println(F("LoRa radio ready"));
  }

  Serial.println(F("Setup complete. Entering loop."));
  battery.begin();
  updateDisplay(millis());
}

void loop() {
  const uint32_t nowMs = millis();
  battery.update(nowMs);

  // Finish previous transmit and arm for next
  if (txComplete && nowMs - lastPacketAtMs >= kPacketIntervalMs) {
    radio.finishTransmit();
    txComplete = false;
    lastPacketAtMs = nowMs;
    readAccelX();
    sendTelemetryPacket(nowMs, ID);
  }

  // Display update on its own slower timer — decoupled from TX
  if (nowMs - lastDisplayAtMs >= kDisplayIntervalMs) {
    lastDisplayAtMs = nowMs;
    updateDisplay(nowMs);
  }
}
