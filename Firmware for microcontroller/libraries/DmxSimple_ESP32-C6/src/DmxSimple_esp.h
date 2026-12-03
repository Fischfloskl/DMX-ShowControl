#pragma once

#include <Arduino.h>

class DmxSimpleESP32 {
public:
  // DmxSimple-style API
  void usePin(uint8_t pin);
  void maxChannel(uint16_t channel);
  void write(uint16_t channel, uint8_t value);

  // ESP32-specific functions
  bool begin();
  bool isReady() const;
  uint32_t getFramesSent() const;

private:
  static void taskEntry(void* arg);
  void taskLoop();

  uint8_t _txPin = 2;
  uint16_t _maxChannel = 512;
  uint8_t _data[513] = {0}; // [0] = DMX start code, [1..512] = slots
  volatile bool _ready = false;
  volatile uint32_t _framesSent = 0;
  bool _started = false;
  portMUX_TYPE _mux = portMUX_INITIALIZER_UNLOCKED;
};

extern DmxSimpleESP32 DmxSimple;
