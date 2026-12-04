// As outras duas páginas do carrossel da tela quadrada: Visão geral (o Clawd do conjunto, um quadradinho por
// situação e a sessão mais urgente) e Uso do plano (5 h, semana e limites por modelo, em barras). Nenhuma fala
// com o servidor.
#pragma once

#include <lvgl.h>

#include <array>
#include <string>

#include "square/grid_page.h"
#include "ui/clawd_view.h"

namespace painel::square {

class OverviewPage {
 public:
  void create(lv_obj_t* page, OpenSession open);
  void update(const Frame& f);

 private:
  static void onCore(lv_event_t* e);
  static void onUrgent(lv_event_t* e);

  OpenSession open_;
  lv_obj_t* core_ = nullptr;
  ui::ClawdView coreClawd_;
  lv_obj_t* count_ = nullptr;
  lv_obj_t* caption_ = nullptr;
  std::array<lv_obj_t*, 4> statBox_{};
  std::array<lv_obj_t*, 4> statN_{};
  std::array<lv_obj_t*, 4> statWord_{};
  lv_obj_t* urgentTitle_ = nullptr;
  lv_obj_t* urgent_ = nullptr;
  ui::ClawdView urgentClawd_;
  lv_obj_t* urgentName_ = nullptr;
  lv_obj_t* urgentWord_ = nullptr;
  lv_obj_t* urgentTime_ = nullptr;
  lv_obj_t* urgentMark_ = nullptr;
  std::string urgentId_;
  bool urgentPulsing_ = false;
};

class UsagePage {
 public:
  void create(lv_obj_t* page);
  void update(const Frame& f);

 private:
  static constexpr int kRows = 3;
  lv_obj_t* title_ = nullptr;
  lv_obj_t* big_ = nullptr;
  lv_obj_t* percentSign_ = nullptr;
  lv_obj_t* pace_ = nullptr;
  lv_obj_t* reset_ = nullptr;
  lv_obj_t* bar_ = nullptr;
  lv_obj_t* tick_ = nullptr;
  std::array<lv_obj_t*, kRows> row_{};
  std::array<lv_obj_t*, kRows> rowName_{};
  std::array<lv_obj_t*, kRows> rowValue_{};
  std::array<lv_obj_t*, kRows> rowBar_{};
  std::array<lv_obj_t*, kRows> rowTick_{};
  lv_obj_t* footnote_ = nullptr;
};

}  // namespace painel::square
