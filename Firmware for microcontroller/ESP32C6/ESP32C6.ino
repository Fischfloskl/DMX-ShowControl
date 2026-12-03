/*
  Buzz Quiz / DMXShowControl bridge
  Board: Waveshare ESP32-C6 Zero
  DMX TX: GPIO2 -> DMX module RXD

  Serial protocol (115200 baud):
    ESP32 -> PC: "I'm waiting for response: Quizconsole for Buzz"
    PC -> ESP32: "2\n" (legacy "1\n" also accepted)
    ESP32 -> PC: "CONNECTED"
    PC -> ESP32: "E<number>\n"
    PC -> ESP32: "D;<channel>;<value>\n"
    PC -> ESP32: "S;<channel>:<value>;...\n"
    PC -> ESP32: "C\n"

  No buzzer logic or local buzzer-light logic is included.
*/

#include <Arduino.h>
#include <DmxSimple_esp.h>

// ---------- Configuration ----------
static constexpr uint32_t SERIAL_BAUD = 115200;
static constexpr uint8_t DMX_TX_PIN = 2;
static constexpr uint16_t DMX_CHANNELS = 512;
static constexpr uint32_t HANDSHAKE_INTERVAL_MS = 500;

// ---------- State ----------
bool connectedToPC = false;
uint32_t lastHandshakeMessage = 0;
String serialLine;

// Optional: retain the last received event number for diagnostics/integration.
int currentEvent = 0;

// ---------- DMX helpers ----------
void clearDMX() {
  for (uint16_t ch = 1; ch <= DMX_CHANNELS; ++ch) {
    DmxSimple.write(ch, 0);
  }
}

void setDMXChannel(int channel, int value) {
  if (channel < 1 || channel > DMX_CHANNELS) {
    Serial.printf("DMX error: invalid channel %d\n", channel);
    return;
  }

  if (value < 0 || value > 255) {
    Serial.printf("DMX error: invalid value %d for channel %d\n", value, channel);
    return;
  }

  DmxSimple.write((uint16_t)channel, (uint8_t)value);
}

void applyScene(String data) {
  // Expected: S;1:255;2:0;3:128
  data.remove(0, 2); // Remove "S;"

  while (data.length() > 0) {
    int separator = data.indexOf(';');
    String item;

    if (separator < 0) {
      item = data;
      data = "";
    } else {
      item = data.substring(0, separator);
      data.remove(0, separator + 1);
    }

    item.trim();
    if (item.length() == 0) {
      continue;
    }

    int colon = item.indexOf(':');
    if (colon <= 0 || colon >= (int)item.length() - 1) {
      Serial.printf("DMX scene: invalid item '%s'\n", item.c_str());
      continue;
    }

    int channel = item.substring(0, colon).toInt();
    int value = item.substring(colon + 1).toInt();
    setDMXChannel(channel, value);
  }
}

// ---------- Serial protocol ----------
void handleCommand(String command) {
  command.trim();
  if (command.length() == 0) return;

  // Event notification from Buzz / DMXShowControl.
  if (command.startsWith("E")) {
    currentEvent = command.substring(1).toInt();
    return;
  }

  // Set one channel: D;<channel>;<value>
  if (command.startsWith("D;")) {
    int firstSeparator = command.indexOf(';');
    int secondSeparator = command.indexOf(';', firstSeparator + 1);

    if (secondSeparator < 0) {
      Serial.println("DMX error: expected D;<channel>;<value>");
      return;
    }

    int channel = command.substring(firstSeparator + 1, secondSeparator).toInt();
    int value = command.substring(secondSeparator + 1).toInt();
    setDMXChannel(channel, value);
    return;
  }

  // Set multiple channels: S;<channel>:<value>;...
  if (command.startsWith("S;")) {
    applyScene(command);
    return;
  }

  // Clear all DMX channels.
  if (command == "C") {
    clearDMX();
    return;
  }

  Serial.printf("Unknown command: %s\n", command.c_str());
}

void readSerialCommands() {
  while (Serial.available() > 0) {
    char incoming = (char)Serial.read();

    if (incoming == '\n') {
      handleCommand(serialLine);
      serialLine = "";
    } else if (incoming != '\r') {
      // Prevent an unexpectedly long line from consuming all RAM.
      if (serialLine.length() < 2000) {
        serialLine += incoming;
      } else {
        serialLine = "";
        Serial.println("Serial error: command line too long");
      }
    }
  }
}

void handleHandshake() {
  if (millis() - lastHandshakeMessage >= HANDSHAKE_INTERVAL_MS) {
    lastHandshakeMessage = millis();
    Serial.println("I'm waiting for response: Quizconsole for Buzz");
  }

  while (Serial.available() > 0) {
    char incoming = (char)Serial.read();

    if (incoming == '\n') {
      serialLine.trim();

      // Python currently sends "2". "1" remains accepted for compatibility.
      if (serialLine == "2" || serialLine == "1") {
        connectedToPC = true;
        Serial.println("CONNECTED");
        clearDMX();
      } else if (serialLine.startsWith("E")) {
        // Preserve compatibility with the older handshake behaviour.
        connectedToPC = true;
        currentEvent = serialLine.substring(1).toInt();
        Serial.println("CONNECTED");
        clearDMX();
      }

      serialLine = "";
    } else if (incoming != '\r') {
      if (serialLine.length() < 2000) {
        serialLine += incoming;
      } else {
        serialLine = "";
      }
    }
  }
}

// ---------- Arduino setup / loop ----------
void setup() {
  Serial.begin(SERIAL_BAUD);

  // Do not use while (!Serial): native USB-CDC must not block sketch startup.
  delay(200);

  Serial.println("Arduino bereit");

  DmxSimple.usePin(DMX_TX_PIN);
  DmxSimple.maxChannel(DMX_CHANNELS);

  if (!DmxSimple.begin()) {
    Serial.println("DMX initialization FAILED");
    while (true) {
      delay(1000);
    }
  }

  Serial.println("DMX initialized on GPIO2");
  clearDMX();

  serialLine.reserve(256);
}

void loop() {
  if (!connectedToPC) {
    handleHandshake();
    return;
  }

  readSerialCommands();
}
