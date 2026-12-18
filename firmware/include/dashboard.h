#pragma once

#include <Adafruit_SSD1306.h>

#include "battery.h"

namespace dashboard {

// Heltec V3 portrait, USB-C at the bottom.
constexpr uint8_t kRotation = 1;

inline void rightText(Adafruit_SSD1306& display, int y, const char* text) {
  // The built-in font advances 6 pixels per character at text size 1.
  display.setCursor(display.width() - 2 - 6 * static_cast<int>(strlen(text)), y);
  display.print(text);
}

inline void row(Adafruit_SSD1306& display, int y, const char* label, const char* value) {
  // Full-width counters can use all ten columns.
  if (strlen(label) + strlen(value) <= 10) {
    display.setCursor(2, y);
    display.print(label);
  }
  rightText(display, y, value);
}

inline void header(Adafruit_SSD1306& display, const char* title, const char* radioStatus) {
  display.clearDisplay();
  display.setTextWrap(false);
  display.setTextSize(1);
  display.fillRect(0, 0, display.width(), 11, SSD1306_WHITE);
  display.setTextColor(SSD1306_BLACK);
  row(display, 2, title, radioStatus);
  display.setTextColor(SSD1306_WHITE);
}

inline void acceleration(Adafruit_SSD1306& display, float value, bool available) {
  const int width = display.width() - 4;
  row(display, 25, "Acc X", "m/s2");

  char text[16] = "--";
  if (available) {
    const int length = snprintf(text, sizeof(text), "%.2f", value);
    if (length < 0 || length >= static_cast<int>(sizeof(text)) || length * 6 > width) {
      snprintf(text, sizeof(text), "%.2e", value);
    }
  }
  // Keep the reading large when a sign or extra digit consumes a column.
  if (available && strlen(text) > 5 && fabsf(value) < 1000.0f) {
    snprintf(text, sizeof(text), "%.1f", value);
  }
  const int size = strlen(text) <= 5 ? 2 : 1;
  display.setTextSize(size);
  display.setCursor((display.width() - 6 * size * static_cast<int>(strlen(text))) / 2, 35);
  display.print(text);
  display.setTextSize(1);
  display.drawFastHLine(0, 52, display.width(), SSD1306_WHITE);
}

inline void timestamp(Adafruit_SSD1306& display, uint32_t ms, bool available) {
  display.setCursor(2, 95);
  display.print(F("Time (ms)"));
  char text[11] = "--";
  if (available) snprintf(text, sizeof(text), "%lu", static_cast<unsigned long>(ms));
  rightText(display, 105, text);
}

inline void batteryFooter(Adafruit_SSD1306& display, const BatteryMonitor& battery) {
  display.drawFastHLine(0, 114, display.width(), SSD1306_WHITE);
  display.drawRect(0, 118, 9, 7, SSD1306_WHITE);
  display.drawFastVLine(9, 120, 3, SSD1306_WHITE);

  display.setCursor(10, 118);
  if (battery.volts() <= 0.0f) {
    display.print(F("--"));
    return;
  }

  const unsigned percent = battery.percent();
  display.fillRect(1, 119, (7 * percent + 50) / 100, 5, SSD1306_WHITE);
  display.print(percent);
  display.print(F("%"));
  display.setCursor(34, 118);
  display.print(battery.volts(), 2);
  display.print(F("V"));
}

}  // namespace dashboard
