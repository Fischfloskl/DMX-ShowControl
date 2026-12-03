#include "DmxSimple_esp.h"

#include "driver/uart.h"
#include "esp_err.h"
#include <string.h>

static constexpr uart_port_t DMXS_UART = UART_NUM_1;
static constexpr uint32_t DMX_BAUD = 250000;

// DMX break: 30 bit-times * 4 us = 120 us.
// This is safely above the DMX512 minimum break duration.
static constexpr int DMX_BREAK_BITS = 30;
static constexpr uint32_t DMX_MAB_US = 12;

// Aim for approximately 40 frames/s when transmitting all 512 slots.
// The blocking UART call consumes about 22.6 ms for a full frame,
// plus the break; the task sleeps for the remainder of this period.
static constexpr uint32_t DMX_FRAME_PERIOD_MS = 25;

DmxSimpleESP32 DmxSimple;

void DmxSimpleESP32::usePin(uint8_t pin) {
  if (!_started) _txPin = pin;
}

void DmxSimpleESP32::maxChannel(uint16_t channel) {
  if (channel > 512) channel = 512;
  if (!_started) _maxChannel = channel;
}

void DmxSimpleESP32::write(uint16_t channel, uint8_t value) {
  if (channel < 1 || channel > 512) return;

  portENTER_CRITICAL(&_mux);
  _data[channel] = value;
  portEXIT_CRITICAL(&_mux);
}

bool DmxSimpleESP32::begin() {
  if (_started) return _ready;

  uart_config_t cfg = {};
  cfg.baud_rate = DMX_BAUD;
  cfg.data_bits = UART_DATA_8_BITS;
  cfg.parity = UART_PARITY_DISABLE;
  cfg.stop_bits = UART_STOP_BITS_2;
  cfg.flow_ctrl = UART_HW_FLOWCTRL_DISABLE;
  cfg.rx_flow_ctrl_thresh = 0;
  cfg.source_clk = UART_SCLK_DEFAULT;

  // tx_buffer_size = 0 is intentional:
  // uart_write_bytes_with_break() then waits until both the bytes AND
  // the appended break have physically left the UART.
  // This makes it possible to place MAB after the break, not before it.
  esp_err_t err = uart_driver_install(DMXS_UART, 256, 0, 0, nullptr, 0);
  if (err != ESP_OK) {
    return false;
  }

  err = uart_param_config(DMXS_UART, &cfg);
  if (err != ESP_OK) {
    uart_driver_delete(DMXS_UART);
    return false;
  }

  err = uart_set_pin(
    DMXS_UART,
    _txPin,
    UART_PIN_NO_CHANGE,
    UART_PIN_NO_CHANGE,
    UART_PIN_NO_CHANGE
  );
  if (err != ESP_OK) {
    uart_driver_delete(DMXS_UART);
    return false;
  }

  _started = true;
  _ready = true;

  BaseType_t ok = xTaskCreate(
    taskEntry,
    "dmx_tx",
    3072,
    this,
    3,
    nullptr
  );

  if (ok != pdPASS) {
    _ready = false;
    uart_driver_delete(DMXS_UART);
    return false;
  }

  return true;
}

bool DmxSimpleESP32::isReady() const {
  return _ready;
}

uint32_t DmxSimpleESP32::getFramesSent() const {
  return _framesSent;
}

void DmxSimpleESP32::taskEntry(void* arg) {
  static_cast<DmxSimpleESP32*>(arg)->taskLoop();
}

void DmxSimpleESP32::taskLoop() {
  uint8_t frame[513];
  TickType_t lastWake = xTaskGetTickCount();

  // Produce one initial break before the first real DMX frame.
  // A dummy byte is transmitted before this break; receivers resync at
  // the break and then interpret the following byte as the start code.
  const uint8_t dummy = 0x00;
  int result = uart_write_bytes_with_break(
    DMXS_UART,
    reinterpret_cast<const char*>(&dummy),
    1,
    DMX_BREAK_BITS
  );

  if (result < 0) {
    _ready = false;
    vTaskDelete(nullptr);
    return;
  }
  delayMicroseconds(DMX_MAB_US);

  while (_ready) {
    portENTER_CRITICAL(&_mux);
    memcpy(frame, _data, sizeof(frame));
    uint16_t channels = _maxChannel;
    portEXIT_CRITICAL(&_mux);

    // Send start code plus configured channel slots.
    // Unused slots are omitted, matching the DmxSimple-style maxChannel
    // behaviour and shortening the frame when fewer channels are needed.
    const size_t length = 1 + channels;

    // The UART call is synchronous because the TX ring buffer is disabled.
    // It sends the complete frame and then generates BREAK at the end.
    // On return, BREAK has finished. Only now start the MAB interval.
    result = uart_write_bytes_with_break(
      DMXS_UART,
      reinterpret_cast<const char*>(frame),
      length,
      DMX_BREAK_BITS
    );

    if (result < 0) {
      _ready = false;
      break;
    }

    ++_framesSent;
    delayMicroseconds(DMX_MAB_US);

    // Maintain a nominal 25 ms frame cycle. If the configured channel
    // count makes transmission shorter, wait for the next period.
    vTaskDelayUntil(&lastWake, pdMS_TO_TICKS(DMX_FRAME_PERIOD_MS));
  }

  vTaskDelete(nullptr);
}
