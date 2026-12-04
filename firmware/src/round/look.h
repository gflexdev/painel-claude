// Peças comuns do mostrador redondo (466×466 AMOLED): tamanho, cores e pequenos construtores.
// Fundo preto puro: no AMOLED o pixel preto fica apagado, a borda do vidro some e a tela gasta menos.
#pragma once

#include <lvgl.h>

#include <cstdint>
#include <string>

#include "ui/look.h"
#include "ui/theme.h"

namespace painel::round {

// O que não depende do formato da tela (inMotion, clawdLookOf, setText…) mora em ui/look.h.
using namespace ui;

constexpr int kSize = 466;
constexpr int kCenter = kSize / 2;

namespace tone {
constexpr uint32_t kBlack = 0x000000;
constexpr uint32_t kTrack = 0x14161b;
constexpr uint32_t kChip = 0x121318;
constexpr uint32_t kRow = 0x111216;
constexpr uint32_t kBox = 0x0f1014;
constexpr uint32_t kBoxLine = 0x23262e;
constexpr uint32_t kDot = 0x3a3e48;
constexpr uint32_t kInkSoft = 0xb9bcc4;
}  // namespace tone

/** Arco sem botão nem clique, centrado no mostrador; `diameter` é a borda de fora. */
lv_obj_t* makeArc(lv_obj_t* parent, int diameter, int width, uint32_t color, bool rounded);
/** Rótulo centrado na horizontal, na altura `y`, com largura `w` e texto centralizado. */
lv_obj_t* centeredLabel(lv_obj_t* parent, const lv_font_t* font, uint32_t color, int y, int w,
                        const std::string& text = "");

}  // namespace painel::round
