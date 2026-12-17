#pragma once

#include <Adafruit_SSD1306.h>

#include "battery.h"

namespace dashboard {

inline void rightText(Adafruit_SSD1306& display, int y, const char* text) {
  // The built-in font advances 6 pixels per character at text size 1.
  display.setCursor(display.width() - 2 - 6 * static_cast<int>(strlen(text)), y);
  display.print(text);
}

inline void header(Adafruit_SSD1306& display, const char* title, const char* radioStatus) {
  display.clearDisplay();
  display.setTextWrap(false);
  display.setTextSize(1);
  display.fillRect(0, 0, display.width(), 11, SSD1306_WHITE);
  display.setTextColor(SSD1306_BLACK);
  display.setCursor(2, 2);
  display.print(title);
  rightText(display, 2, radioStatus);
  display.setTextColor(SSD1306_WHITE);
}

inline void acceleration(Adafruit_SSD1306& display, float value, bool available, int width) {
  display.setCursor(2, 14);
  display.print(F("X  m/s2"));

  char text[16] = "--";
  if (available) {
    const int length = snprintf(text, sizeof(text), "%.2f", value);
    if (length < 0 || length >= static_cast<int>(sizeof(text)) || length * 6 > width) {
      snprintf(text, sizeof(text), "%.2e", value);
    }
  }
  display.setTextSize(strlen(text) * 12 <= static_cast<size_t>(width) ? 2 : 1);
  display.setCursor(2, 22);
  display.print(text);
  display.setTextSize(1);
}

inline void batteryFooter(Adafruit_SSD1306& display, const BatteryMonitor& battery) {
  display.drawFastHLine(0, 54, display.width(), SSD1306_WHITE);
  display.drawRect(2, 57, 11, 7, SSD1306_WHITE);
  display.drawFastVLine(13, 59, 3, SSD1306_WHITE);

  display.setCursor(17, 56);
  if (battery.volts() <= 0.0f) {
    display.print(F("--"));
    return;
  }

  const unsigned percent = battery.percent();
  display.fillRect(3, 58, (9 * percent + 50) / 100, 5, SSD1306_WHITE);
  display.print(percent);
  display.print(F("% "));
  display.print(battery.volts(), 2);
  display.print(F("V"));
}

}  // namespace dashboard
