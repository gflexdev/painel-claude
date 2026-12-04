// Firmware da Guition ESP32-4848S040: display de bancada do painel-claude.
#include <Arduino.h>
#include <WiFi.h>
#include <lvgl.h>

#include "app/client.h"
#include "app/platform.h"
#include "board/display.h"
#include "board/touch.h"
#include "square/square_app.h"

#if __has_include("secrets.h")
#include "secrets.h"
#else
#warning "Sem include/secrets.h: compilando com os valores de exemplo. Copie secrets.example.h e preencha."
#include "secrets.example.h"
#endif

// Acesso pelo Túnel da Cloudflare (gerado por `node scripts/bancada.js acesso firmware/include/acesso.h`, fora do
// git): quando existe, a placa fala com o Endereço do painel por TLS, de qualquer Wi-Fi, no lugar do Mac na LAN.
#if __has_include("acesso.h")
#include "acesso.h"
#endif

#ifndef PAINEL_BRILHO_CHEIO
#define PAINEL_BRILHO_CHEIO 100
#endif
#ifndef PAINEL_BRILHO_BAIXO
#define PAINEL_BRILHO_BAIXO 10
#endif

namespace {

constexpr uint32_t kWifiCheckMs = 500;
/** De quanto em quanto tempo o heap vai para a serial: com TLS, é o primeiro número a olhar se algo travar. */
constexpr uint32_t kHeapLogMs = 60000;

painel::Client* gClient = nullptr;
painel::square::SquareApp* gApp = nullptr;
uint32_t gLastWifiCheck = 0;

uint32_t tick() { return millis(); }

void startWifi() {
  WiFi.mode(WIFI_STA);
  WiFi.setHostname("painel-bancada");
  WiFi.setSleep(false);  // sem economia de energia: menos latência no SSE (a placa fica na tomada)
  WiFi.setAutoReconnect(true);
  WiFi.begin(PAINEL_WIFI_SSID, PAINEL_WIFI_PASS);
  // Hora pelo SNTP: o TLS confere a validade dos certificados. Em UTC; o relógio da tela usa a hora do Mac.
  configTime(0, 0, "pool.ntp.org", "time.google.com");
}

void checkWifi() {
  if (millis() - gLastWifiCheck < kWifiCheckMs) return;
  gLastWifiCheck = millis();
  const bool up = WiFi.status() == WL_CONNECTED;
  gApp->setNetworkNote(up ? "" : std::string("Conectando ao Wi-Fi ") + PAINEL_WIFI_SSID + "…");
  static bool wasUp = false;
  if (up && !wasUp) Serial.printf("[wifi] conectado: %s\n", WiFi.localIP().toString().c_str());
  wasUp = up;
}

}  // namespace

void setup() {
  Serial.begin(115200);
  Serial.printf("[painel] PSRAM %u KB livres, heap interno %u KB\n", ESP.getFreePsram() / 1024,
                heap_caps_get_free_size(MALLOC_CAP_INTERNAL) / 1024);
  painel::platform::setBacklight(0);  // apagado até a primeira imagem

  lv_init();
  lv_tick_set_cb(tick);
  lv_display_t* display = board::startDisplay();
  lv_indev_t* touch = board::startTouch(display);

  painel::http::Endpoint endpoint;
#ifdef PAINEL_ACESSO_HOST
  endpoint.host = PAINEL_ACESSO_HOST;
  endpoint.port = PAINEL_ACESSO_PORT;
  endpoint.tls = PAINEL_ACESSO_TLS != 0;
  endpoint.token = PAINEL_ACESSO_TOKEN;
  endpoint.cfId = PAINEL_ACESSO_CF_ID;
  endpoint.cfSecret = PAINEL_ACESSO_CF_SECRET;
#else
  endpoint.host = PAINEL_HOST;
  endpoint.port = PAINEL_PORT;
  endpoint.token = PAINEL_TOKEN;
#endif
  gClient = new painel::Client(endpoint);

  painel::square::SquareOptions options;
  options.tzOffsetMin = PAINEL_TZ_OFFSET_MIN;
  options.wake.brightFull = PAINEL_BRILHO_CHEIO;
  options.wake.brightLow = PAINEL_BRILHO_BAIXO;
  gApp = new painel::square::SquareApp(*gClient, options);
  gApp->build(lv_screen_active());
  if (touch) gApp->wrapTouch(touch);
  Serial.printf("[painel] telas prontas: heap interno %u KB, PSRAM %u KB livres\n",
                heap_caps_get_free_size(MALLOC_CAP_INTERNAL) / 1024, ESP.getFreePsram() / 1024);

  startWifi();
  gClient->start();
  Serial.printf("[painel] servidor %s:%d%s\n", endpoint.host.c_str(), endpoint.port, endpoint.tls ? " (TLS pelo Túnel)" : "");
}

static void logHeap() {
  static uint32_t last = 0;
  if (millis() - last < kHeapLogMs) return;
  last = millis();
  Serial.printf("[painel] heap interno %u KB (mínimo desde o boot %u KB)\n",
                heap_caps_get_free_size(MALLOC_CAP_INTERNAL) / 1024,
                heap_caps_get_minimum_free_size(MALLOC_CAP_INTERNAL) / 1024);
}

void loop() {
  lv_timer_handler();
  gApp->loop();
  checkWifi();
  logHeap();
  delay(5);
}
