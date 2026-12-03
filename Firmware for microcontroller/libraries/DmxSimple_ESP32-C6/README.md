# DmxSimple ESP32-C6 (experimental)

This is a DmxSimple-style port for the Waveshare ESP32-C6 Zero.

## API

```cpp
#include <DmxSimple_esp.h>

void setup() {
  DmxSimple.usePin(2);
  DmxSimple.maxChannel(512);
  if (!DmxSimple.begin()) {
    // UART setup failed
  }

  DmxSimple.write(1, 255);
  DmxSimple.write(2, 0);
  DmxSimple.write(3, 128);
}
```

## Transmission implementation

- UART1, 250000 baud, 8 data bits, no parity, 2 stop bits (8N2)
- Default TX GPIO: GPIO2
- DMX start code: 0x00
- Break: 30 bit-times = 120 us
- Mark-after-break: 12 us
- The UART TX ring buffer is disabled deliberately. This makes
  `uart_write_bytes_with_break()` wait for the complete data and break.
  The 12 us MAB delay is therefore applied after the break has finished.
- A nominal 25 ms frame period is used.
- `maxChannel()` controls the number of channel slots transmitted (1..512).

## Important

This is an experimental implementation and has NOT been validated on a
physical DMX bus or with an oscilloscope. The `getFramesSent()` counter
only indicates that the UART API accepted/completed a send operation; it
does not prove that the external transceiver or DMX receiver works.

Connect ESP32 GPIO2 to the DMX module's UART input (RXD), and connect GND
and the correct supply voltage. Verify the module's pinout and voltage
requirements before connecting it.

The library uses UART1 and will fail initialization if UART1 is already
installed by another part of the sketch.
