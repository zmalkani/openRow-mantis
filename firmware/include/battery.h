#pragma once

#include <Arduino.h>

class BatteryMonitor {
 public:
  void begin() {
    analogSetPinAttenuation(kSensePin, ADC_2_5db);
    // Earlier V3 boards idle high; V3.2 idles low. Enable with the opposite level.
    pinMode(kEnablePin, INPUT_PULLDOWN);
    enableLevel_ = !digitalRead(kEnablePin);
    pinMode(kEnablePin, INPUT);
  }

  void update(uint32_t nowMs) {
    if (sampling_) {
      if (nowMs - startedAtMs_ >= kSettleMs) {
        volts_ = analogReadMilliVolts(kSensePin) * (4.9f * 1.045f / 1000.0f);
        pinMode(kEnablePin, INPUT);
        sampling_ = false;
      }
    } else if (nowMs - startedAtMs_ >= kSampleIntervalMs) {
      pinMode(kEnablePin, OUTPUT);
      digitalWrite(kEnablePin, enableLevel_);
      startedAtMs_ = nowMs;
      sampling_ = true;
    }
  }

  float volts() const { return volts_; }

  unsigned percent() const {
    constexpr float kEmptyVolts = 3.30f;
    constexpr float kFullVolts = 4.20f;
    const float percent = 100.0f * (volts_ - kEmptyVolts) / (kFullVolts - kEmptyVolts);
    return static_cast<unsigned>(constrain(percent, 0.0f, 100.0f) + 0.5f);
  }

 private:
  static constexpr int kSensePin = 1;
  static constexpr int kEnablePin = 37;
  static constexpr uint32_t kSettleMs = 10;
  static constexpr uint32_t kSampleIntervalMs = 1000;

  uint32_t startedAtMs_ = 0u - kSampleIntervalMs;
  float volts_ = 0.0f;
  uint8_t enableLevel_ = LOW;
  bool sampling_ = false;
};
