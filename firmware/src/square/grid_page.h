// Página inicial da tela quadrada: a grade de sessões, que cresce ou encolhe pelo tanto de sessões abertas.
// 2×2 com até 4, 3×3 com até 9 e 4×4 acima (rolando para cima e para baixo depois da 16ª). Cada quadrado é um
// vidro na cor da Situação com o astro da sessão (o Clawd de pixels com o anel), o nome e a palavra do quadro;
// quem espera você pulsa em coral. Tocar abre o detalhe. Sem sessão: o Clawd dormindo e "Tudo parado".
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
  int astro;  // diâmetro do astro (bolha e anel)
  int clawdUnit;
  const lv_font_t* nameFont;
  const lv_font_t* wordFont;
  bool meta;  // tempo e contexto (só nos grandes)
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
    lv_obj_t* meta = nullptr;  // "3 min · 84k"
    lv_obj_t* mark = nullptr;  // ◉ vigiada
    ui::ClawdView clawd;
    std::string id;
    bool pulsing = false;
    int pintada = -1;  // a Situação pintada no vidro (situacaoPintada), para só repintar quando ela muda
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
