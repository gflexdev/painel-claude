// Detalhe de uma sessão na tela quadrada, por cima do carrossel: o Clawd dela, os números, o último pedido e o
// que está fazendo agora. Se ela espera você, mostra o pedido e Permitir / Negar (ou Aprovar / Recusar o plano);
// pergunta com opções fica para o Mac ou o celular. Embaixo, Vigiar e Arquivar (com um segundo toque para
// confirmar), longe de Permitir / Negar.
#pragma once

#include <lvgl.h>

#include <functional>
#include <memory>
#include <string>

#include "app/client.h"
#include "app/model.h"
#include "app/watch.h"
#include "ui/clawd_view.h"

namespace painel::square {

class SessionView {
 public:
  SessionView(Client& client, WatchToggle& watch, std::function<int64_t()> serverNow)
      : client_(client), watch_(watch), serverNow_(std::move(serverNow)) {}

  void create(lv_obj_t* screen);
  void open(const Session& session);
  void close();
  bool isOpen() const { return !openId_.empty(); }
  /** O pedido desta sessão foi respondido (aqui, no Mac ou no celular) e não chegou outro. */
  bool answered() const { return isOpen() && answered_; }
  /** Há um pedido aberto na tela esperando a sua resposta. */
  bool asksYou() const { return isOpen() && session_.hasPermission && !answered_; }

  /** Depois de uma decisão aceita (e do aviso na tela), a app escolhe o próximo pedido ou fica nesta sessão. */
  void onDecided(std::function<void(const std::string& decidedId)> next) { onDecided_ = std::move(next); }

  void onSnapshot(const Snapshot& snapshot);
  void onDetail(const ClientEvent& ev);
  void onDecision(const ClientEvent& ev);
  /** Resposta do vigiar / parar de vigiar (o estado novo já chegou por onSnapshot). */
  void onWatch(const ClientEvent& ev);
  void onArchive(const ClientEvent& ev);
  /** Chame no laço: cuida do tempo do aviso e da confirmação de arquivar. */
  void loop();
  /** Chame a cada segundo: atualiza os tempos. */
  void tick();

 private:
  enum class After { Stay, Next, Close };

  void render();
  void renderCalm(const Session& s, int64_t now);
  void renderAsk(const Session& s);
  void renderWatch(const Session& s);
  void renderArchive();
  void decide(bool allow);
  void toggleWatch();
  void archive();
  void showToast(const std::string& text, uint32_t bg, uint32_t ink, After after);
  const Request* request() const;

  static void onBack(lv_event_t* e);
  static void onGesture(lv_event_t* e);
  static void onAllow(lv_event_t* e);
  static void onDeny(lv_event_t* e);
  static void onWatchTap(lv_event_t* e);
  static void onArchiveTap(lv_event_t* e);

  Client& client_;
  WatchToggle& watch_;
  std::function<int64_t()> serverNow_;
  std::function<void(const std::string&)> onDecided_;

  std::string openId_;
  Session session_;
  std::shared_ptr<Detail> detail_;
  int waitingIndex_ = 0;
  int waitingTotal_ = 0;
  bool busy_ = false;
  /** Pedido já respondido: some da tela mesmo antes de o servidor mandar o detalhe novo. */
  std::string answeredId_;
  /** Respondido: o servidor ainda diz "esperando" até o próximo hook, mas a tela já mostra a sessão rodando. */
  bool answered_ = false;
  bool edgeOn_ = false;
  int64_t toastUntil_ = 0;
  After toastAfter_ = After::Stay;
  /** Primeiro toque em Arquivar: até quando o segundo confirma (0 = não armado). */
  int64_t archiveArmedUntil_ = 0;
  bool archiving_ = false;

  lv_obj_t* root_ = nullptr;
  lv_obj_t* edge_ = nullptr;
  ui::ClawdView clawd_;
  lv_obj_t* chip_ = nullptr;
  lv_obj_t* chipDot_ = nullptr;
  lv_obj_t* chipText_ = nullptr;
  lv_obj_t* name_ = nullptr;
  lv_obj_t* sub_ = nullptr;
  lv_obj_t* statValue_[3] = {};
  lv_obj_t* ctxBar_ = nullptr;

  lv_obj_t* calm_ = nullptr;
  lv_obj_t* prompt_ = nullptr;
  lv_obj_t* now_ = nullptr;

  lv_obj_t* asks_ = nullptr;
  lv_obj_t* reqTitle_ = nullptr;
  lv_obj_t* preview_ = nullptr;
  lv_obj_t* buttons_ = nullptr;
  lv_obj_t* deny_ = nullptr;
  lv_obj_t* denyText_ = nullptr;
  lv_obj_t* allow_ = nullptr;
  lv_obj_t* allowText_ = nullptr;
  lv_obj_t* onlyMac_ = nullptr;

  lv_obj_t* watchBtn_ = nullptr;
  lv_obj_t* watchMark_ = nullptr;
  lv_obj_t* watchText_ = nullptr;
  lv_obj_t* archiveBtn_ = nullptr;
  lv_obj_t* archiveText_ = nullptr;

  lv_obj_t* toast_ = nullptr;
  lv_obj_t* toastText_ = nullptr;
};

}  // namespace painel::square
