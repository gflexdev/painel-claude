// Tela quadrada de bancada (Guition ESP32-4848S040, 480×480): barra do topo e um carrossel com a Grade de
// sessões (página inicial), a Visão geral e o Uso do plano; toque abre o detalhe da sessão; quem espera você
// aparece sozinho, com Permitir / Negar. Roda na thread da interface; a rede conversa com ela pela fila do Client.
#pragma once

#include <lvgl.h>

#include <array>
#include <memory>
#include <set>
#include <string>

#include "app/carga.h"
#include "app/client.h"
#include "app/model.h"
#include "app/wake.h"
#include "app/watch.h"
#include "square/carga_view.h"
#include "square/grid_page.h"
#include "square/pages.h"
#include "square/session_view.h"
#include "ui/clawd_view.h"

namespace painel::square {

struct SquareOptions {
  int tzOffsetMin = -180;
  WakeOptions wake;
  /** Mac sem resposta por mais que isso: troca tudo pela tela "Mac sem resposta". */
  int64_t offlineScreenAfterMs = 45000;
  /** Depois de um pedido respondido (aqui, no Mac ou no celular), sem toque por isso: volta à Grade. */
  int64_t homeAfterAnswerMs = 30000;
  /** De quanto em quanto lê a Carga das Máquinas (GET /api/carga): devagar no topo, mais rápido com a página aberta. */
  int64_t cargaEveryMs = 60000;
  int64_t cargaOpenEveryMs = 15000;
};

class SquareApp {
 public:
  SquareApp(Client& client, SquareOptions options);
  void build(lv_obj_t* screen);
  void loop();
  void wrapTouch(lv_indev_t* indev) { wake_.wrapTouch(indev); }
  void setNetworkNote(const std::string& note);

 private:
  static constexpr int kPages = 3;

  void buildTopbar(lv_obj_t* screen);
  void buildLinkScreen(lv_obj_t* screen);
  void handle(ClientEvent& ev);
  void applySnapshot(std::shared_ptr<Snapshot> snap);
  void onWatch(const ClientEvent& ev);
  void refresh();
  void renderTopbar();
  void renderLinkScreen();
  void renderPager();
  void openSession(const std::string& id);
  void openNextWaiting(const std::string& except);
  void onCarga(const ClientEvent& ev);
  void pollCarga(int64_t now);
  void openCarga();
  void renderCarga();
  void goHomeWhenIdle(int64_t now);
  int64_t serverNow() const;
  bool busy() const;
  static void onTileChanged(lv_event_t* e);

  Client& client_;
  SquareOptions opt_;
  Wake wake_;
  WatchToggle watch_;
  GridPage grid_;
  OverviewPage overview_;
  UsagePage usage_;
  std::unique_ptr<SessionView> session_;
  CargaChip cargaChip_;
  CargaPage cargaPage_;

  lv_obj_t* tiles_ = nullptr;
  std::array<lv_obj_t*, kPages> pages_{};
  std::array<lv_obj_t*, kPages> pager_{};

  lv_obj_t* counters_ = nullptr;
  std::array<lv_obj_t*, 4> countItem_{};
  std::array<lv_obj_t*, 4> countN_{};
  std::array<lv_obj_t*, 4> countWord_{};
  lv_obj_t* calm_ = nullptr;
  lv_obj_t* offline_ = nullptr;
  /** Lugar do chip da Carga (#62): entre os contadores e o uso, vazio e escondido até lá. */
  lv_obj_t* cargaSlot_ = nullptr;
  lv_obj_t* usageChip_ = nullptr;
  lv_obj_t* linkDot_ = nullptr;
  lv_obj_t* clock_ = nullptr;
  int dotMode_ = -1;  // ponto de conexão: 0 no ar, 1 conectando, 2 sem resposta (piscando)

  lv_obj_t* linkScreen_ = nullptr;
  ui::ClawdView linkClawd_;
  lv_obj_t* linkTitle_ = nullptr;
  lv_obj_t* linkText_ = nullptr;
  lv_obj_t* linkHint_ = nullptr;

  std::shared_ptr<Snapshot> snapshot_;
  int64_t snapshotMono_ = 0;
  std::set<std::string> waitingIds_;
  Link link_ = Link::Connecting;
  std::string linkMessage_;
  std::string networkNote_;
  int64_t retryAt_ = 0;
  int64_t startedMono_ = 0;
  int64_t offlineSince_ = 0;
  int64_t lastSecond_ = 0;
  /** A última Carga lida (nullptr = nunca, ou o Mac não deixa este token ler). */
  std::shared_ptr<Carga> carga_;
  int64_t cargaAskedAt_ = 0;
  /** Quando o pedido aberto foi respondido (0 = nada para voltar). */
  int64_t answeredAt_ = 0;
};

}  // namespace painel::square
