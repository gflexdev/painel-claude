// Peças da tela quadrada (Guition ESP32-4848S040, IPS 480×480): medidas, tons e construtores pequenos.
// Céu índigo do tema (não preto puro): no IPS a luz de fundo acende a tela inteira de qualquer jeito.
#pragma once

#include <lvgl.h>

#include <cstdint>
#include <string>

#include "ui/look.h"
#include "ui/theme.h"

namespace painel::square {

using namespace ui;

constexpr int kSize = 480;
/** Barra do topo (contadores, uso, conexão e relógio), presente em todas as páginas. */
constexpr int kTopbarH = 48;
/** Faixa das bolinhas do carrossel, embaixo. */
constexpr int kPagerH = 20;
/** Área de cada página do carrossel. */
constexpr int kPageH = kSize - kTopbarH - kPagerH;
constexpr int kMargin = 8;

namespace tone {
constexpr uint32_t kTrack = color::kLine;
constexpr uint32_t kBox = color::kTile;
constexpr uint32_t kBoxLine = color::kLine;
constexpr uint32_t kDot = color::kButtonLine;
constexpr uint32_t kButtonLine = color::kButtonLine;
constexpr uint32_t kInkSoft = 0xB9B7D6;
constexpr uint32_t kErrorInk = 0x2A0A10;
}  // namespace tone

/** O céu: gradiente de cima para baixo, o fundo de toda tela cheia. */
void paintSky(lv_obj_t* obj, uint32_t top = color::kBgTop, uint32_t bottom = color::kBg);

/** Caixa sem clique: o toque passa para quem está embaixo (tile, página). */
lv_obj_t* passive(lv_obj_t* parent);
/** Bolinha cheia. */
lv_obj_t* dot(lv_obj_t* parent, int size, uint32_t color);
/** Rótulo de uma linha só, cortado com reticências, na largura `w`. */
lv_obj_t* lineLabel(lv_obj_t* parent, const lv_font_t* font, uint32_t color, int w);
/** Rótulo de até `lines` linhas, cortado com reticências. */
lv_obj_t* wrapLabel(lv_obj_t* parent, const lv_font_t* font, uint32_t color, int w, int lines);
/** Botão retangular arredondado com um rótulo no meio; `bg = 0` deixa só o contorno `line`. */
lv_obj_t* button(lv_obj_t* parent, int w, int h, uint32_t bg, uint32_t line, uint32_t ink, lv_obj_t** text);
/** Barra horizontal: trilho com o preenchimento como filho (setBar muda a largura). */
lv_obj_t* bar(lv_obj_t* parent, int w, int h);
void setBar(lv_obj_t* bar, int percent, uint32_t color);
/** Tracinho do ritmo sobre a barra (fração 0–1; negativa esconde). */
lv_obj_t* paceTick(lv_obj_t* bar);
void placeTick(lv_obj_t* tick, double fraction);
/** Contorno da tela inteira que pulsa (quem espera você). */
void pulseBorder(lv_obj_t* obj, bool on);

}  // namespace painel::square
