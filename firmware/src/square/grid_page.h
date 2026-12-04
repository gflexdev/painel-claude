// Página inicial da tela quadrada: a grade de sessões, que cresce ou encolhe pelo tanto de sessões abertas.
// 2×2 com até 4, 3×3 com até 9 e 4×4 acima (rolando para cima e para baixo depois da 16ª). Cada quadrado tem o
// Clawd da sessão, o nome, a palavra do tile e o tempo; quem espera você pulsa em vermelho. Tocar abre o detalhe.
#pragma once

#include <lvgl.h>

#include <array>
#include <functional>
#include <memory>
#include <string>
#include <vector>

#include "app/model.h"
#include "ui/clawd_view.h"

namespace painel::square {

using OpenSession = std::function<void(const std::string& id)>;

/** O que todas as páginas recebem a cada atualização. */
struct Frame {
  const Snapshot* snap = nullptr;  // nullptr = ainda sem dado do Mac
  int64_t now = 0;                 // hora do Mac (epoch ms)
  int tzOffsetMin = -180;
};

/** Medidas de uma das grades (2×2, 3×3 ou 4×4). */
struct GridSpec {
  int cols;
  int capacity;  // quadrados criados (a 4×4 rola depois de 16)
  int tileW;
  int tileH;
  int clawdUnit;
  int clawdY;
  const lv_font_t* nameFont;
  int nameY;
  const lv_font_t* wordFont;
  int wordY;
  int metaY;  // tempo e contexto; < 0 = não cabe
  int markR;
};

class GridPage {
 public:
  void create(lv_obj_t* page, OpenSession open);
  void update(const Frame& f);

 private:
  struct Tile {
    lv_obj_t* obj = nullptr;
    lv_obj_t* name = nullptr;
    lv_obj_t* word = nullptr;
    lv_obj_t* time = nullptr;
    lv_obj_t* ctx = nullptr;
    lv_obj_t* badge = nullptr;  // "!" de quem espera você
    lv_obj_t* mark = nullptr;   // ◉ vigiada
    ui::ClawdView clawd;
    std::string id;
    bool pulsing = false;
  };
  struct Layout {
    const GridSpec* spec = nullptr;
    lv_obj_t* area = nullptr;
    std::vector<std::unique_ptr<Tile>> tiles;
  };

  void build(lv_obj_t* page, Layout& layout, const GridSpec& spec);
  void fill(Tile& tile, const GridSpec& spec, const Session& s, int64_t now);
  void clear(Tile& tile);
  static void onTile(lv_event_t* e);

  OpenSession open_;
  std::array<Layout, 3> layouts_;
  int active_ = -1;
  lv_obj_t* empty_ = nullptr;
  ui::ClawdView emptyClawd_;
};

}  // namespace painel::square
