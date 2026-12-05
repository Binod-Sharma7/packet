
#include <Arduino.h>
#include <WiFi.h>
#include <Firebase_ESP_Client.h>
#include <time.h>

#include "addons/TokenHelper.h"
#include "addons/RTDBHelper.h"

// Replace these placeholders locally; do not commit real Wi-Fi credentials.
#define WIFI_SSID "YOUR_WIFI_SSID"
#define WIFI_PASSWORD "YOUR_WIFI_PASSWORD"

// Firebase Credentials
#define FIREBASE_API_KEY "AIzaSyDBu-iAarwIEwoc2VrdYQZrJ91i6jv9eJA"
#define FIREBASE_DATABASE_URL "https://finalyearmidterm-default-rtdb.firebaseio.com"

constexpr uint8_t OUTPUT_PIN = 25;

constexpr unsigned long WIFI_RETRY_MS = 10000;
constexpr unsigned long HEARTBEAT_INTERVAL = 5000;
constexpr unsigned long FIREBASE_RECONNECT_MS = 5000;

const char* DEVICE_ID = "esp32_01";
const char* DEVICE_NAME = "ESP32 Device 01";

FirebaseData streamData;
FirebaseAuth auth;
FirebaseConfig config;

bool firebaseStarted = false;
bool lastDeviceState = false;
bool deviceStateInitialized = false;

bool wifiWasConnected = false;

unsigned long lastWifiAttempt = 0;
unsigned long lastFirebaseReconnect = 0;
unsigned long lastHeartbeat = 0;

// Print WiFi information
void printWifiStatus() {
    Serial.printf(
        "WiFi: %s, IP: %s, RSSI: %d dBm\n",
        WiFi.status() == WL_CONNECTED ? "Connected" : "Disconnected",
        WiFi.localIP().toString().c_str(),
        WiFi.RSSI()
    );

    Serial.print("MAC Address: ");
    Serial.println(WiFi.macAddress());
}

// WiFi connection
void connectWifi() {
    if (WiFi.status() == WL_CONNECTED) {
        return;
    }

    unsigned long now = millis();

    if (now - lastWifiAttempt < WIFI_RETRY_MS) {
        return;
    }

    lastWifiAttempt = now;

    Serial.println("Connecting to WiFi...");

    WiFi.disconnect();
    WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
}

// Control GPIO
void setOutput(bool on) {
    if (deviceStateInitialized && on == lastDeviceState) {
        return;
    }

    digitalWrite(OUTPUT_PIN, on ? HIGH : LOW);

    lastDeviceState = on;
    deviceStateInitialized = true;

    Serial.printf(
        "Device: %s (GPIO %u = %s)\n",
        on ? "ON" : "OFF",
        OUTPUT_PIN,
        on ? "HIGH" : "LOW"
    );
}

// Firebase stream callback
void streamCallback(FirebaseStream data) {

    if (data.dataTypeEnum() == fb_esp_rtdb_data_type_boolean) {

        bool state = data.boolData();

        setOutput(state);

        Serial.printf(
            "Firebase: /device/state = %s\n",
            state ? "true" : "false"
        );

    } else if (data.dataTypeEnum() == fb_esp_rtdb_data_type_null) {

        Serial.println("Firebase warning: Device state missing.");
        setOutput(false);

    } else {

        Serial.printf(
            "Firebase warning: Unexpected data type: %s\n",
            data.dataType().c_str()
        );
    }
}

// Stream timeout callback
void streamTimeoutCallback(bool timeout) {

    if (timeout) {
        Serial.println("Firebase stream timed out.");
    }

    if (!streamData.httpConnected()) {
        Serial.printf(
            "Firebase stream error: %s\n",
            streamData.errorReason().c_str()
        );
    }
}

// Initialize Firebase
void startFirebase() {

    if (firebaseStarted) {
        return;
    }

    config.api_key = FIREBASE_API_KEY;
    config.database_url = FIREBASE_DATABASE_URL;

    // Keep your existing authentication configuration
    config.signer.test_mode = true;

    config.token_status_callback = tokenStatusCallback;

    Firebase.reconnectNetwork(true);
    Firebase.setDoubleDigits(5);

    Firebase.begin(&config, &auth);

    Serial.println("Firebase initialized.");

    if (!Firebase.RTDB.beginStream(&streamData, "/device/state")) {

        Serial.printf(
            "Firebase stream failed: %s\n",
            streamData.errorReason().c_str()
        );

        return;
    }

    Firebase.RTDB.setStreamCallback(
        &streamData,
        streamCallback,
        streamTimeoutCallback
    );

    firebaseStarted = true;

    Serial.println("Firebase stream started.");
}

// Get Unix timestamp
unsigned long getTimestamp() {

    time_t now;
    time(&now);

    if (now < 1000000000) {
        return 0;
    }

    return (unsigned long)now;
}

// Send device information and heartbeat
void sendHeartbeat() {

    if (!Firebase.ready()) {
        return;
    }

    FirebaseJson json;

    json.set("deviceId", DEVICE_ID);
    json.set("name", DEVICE_NAME);
    json.set("deviceType", "ESP32");

    json.set("status", "online");

    json.set("ip", WiFi.localIP().toString());
    json.set("mac", WiFi.macAddress());

    json.set("rssi", WiFi.RSSI());

    json.set("lastSeen", (double)getTimestamp());

    json.set("uptime", (double)(millis() / 1000));

    json.set("outputState", lastDeviceState);

    if (Firebase.RTDB.updateNode(
        &streamData,
        "/devices/esp32_01",
        &json
    )) {

        Serial.println("Heartbeat sent successfully.");

        Serial.printf(
            "IP: %s | RSSI: %d dBm\n",
            WiFi.localIP().toString().c_str(),
            WiFi.RSSI()
        );

    } else {

        Serial.printf(
            "Heartbeat failed: %s\n",
            streamData.errorReason().c_str()
        );
    }
}

// Setup
void setup() {

    Serial.begin(115200);

    pinMode(OUTPUT_PIN, OUTPUT);
    digitalWrite(OUTPUT_PIN, LOW);

    lastDeviceState = false;
    deviceStateInitialized = true;

    Serial.println();
    Serial.println("ESP32 IoT Security Monitoring System");

    WiFi.mode(WIFI_STA);
    WiFi.begin(WIFI_SSID, WIFI_PASSWORD);

    lastWifiAttempt = millis();

    // NTP time synchronization
    configTime(0, 0, "pool.ntp.org", "time.google.com");
}

// Main loop
void loop() {

    connectWifi();

    if (WiFi.status() == WL_CONNECTED) {

        if (!wifiWasConnected) {

            wifiWasConnected = true;

            Serial.println("WiFi Connected!");

            printWifiStatus();

            lastHeartbeat = 0;
            firebaseStarted = false;
        }

        if (!firebaseStarted) {
            startFirebase();
        }

        if (firebaseStarted && Firebase.ready()) {

            // Read Firebase ON/OFF commands
            if (!streamData.streamTimeout()) {
                Firebase.RTDB.readStream(&streamData);
            }

            // Send heartbeat every 5 seconds
            unsigned long now = millis();

            if (now - lastHeartbeat >= HEARTBEAT_INTERVAL) {

                lastHeartbeat = now;

                sendHeartbeat();
            }

        } else {

            unsigned long now = millis();

            if (now - lastFirebaseReconnect >= FIREBASE_RECONNECT_MS) {

                lastFirebaseReconnect = now;

                Serial.println("Waiting for Firebase authentication...");
            }
        }

    } else {

        if (wifiWasConnected) {

            wifiWasConnected = false;

            Serial.println("WiFi disconnected.");
            Serial.println("Waiting for reconnection...");
        }
    }

    delay(10);
}
