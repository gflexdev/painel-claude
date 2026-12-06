// Tema índigo do Clawdboard no display (Display.dc.html): céu, vidro em gradiente de dois tons com borda de 1 px
// mais clara (sem desfoque, que o ESP32 não faz) e as cores das Situações, que vêm de app/situacao.h.
#pragma once

#include <lvgl.h>

#include <cstdint>
#include <string>

#include "app/model.h"
#include "app/situacao.h"

namespace painel::ui {

namespace color {
// Céu: o fundo da tela é um gradiente de cima para baixo.
constexpr uint32_t kBgTop = 0x151838;
constexpr uint32_t kBg = 0x0E1024;
constexpr uint32_t kLine = 0x22264A;
// Vidro neutro (parada) e as peças de apoio.
constexpr uint32_t kTile = 0x1A1D3C;
constexpr uint32_t kTileLow = 0x141631;
constexpr uint32_t kTileHi = 0x2A2E55;
constexpr uint32_t kBolha = 0x1E2246;      // a bolha do astro
constexpr uint32_t kAnelTrilho = 0x2A2E55; // o resto do anel que gira e o trilho do contexto
constexpr uint32_t kButtonLine = 0x3A3D66;
// Tinta.
constexpr uint32_t kInk = 0xF4F2FF;
constexpr uint32_t kInkBody = 0xEDEBFA;
constexpr uint32_t kInkDim = 0xC8C6E4;
constexpr uint32_t kInkFaint = 0x9C9BBC;
// Situações (a tabela de public/aparencia.js).
constexpr uint32_t kWaiting = aparencia(Situacao::Esperando).cor;
constexpr uint32_t kError = aparencia(Situacao::Erro).cor;
constexpr uint32_t kUnseen = aparencia(Situacao::Terminou).cor;
constexpr uint32_t kWorking = aparencia(Situacao::Rodando).cor;
constexpr uint32_t kIdle = aparencia(Situacao::Parada).cor;
constexpr uint32_t kEnded = aparencia(Situacao::Encerrada).cor;
// Céu mais escuro da tela de estado (sem conexão).
constexpr uint32_t kBgTopSemConexao = 0x121430;
constexpr uint32_t kBgSemConexao = 0x0A0B1A;
// Carga (quadro Display do canvas; a cor de cada nível é a da Situação, como os tokens --cb-carga-*): a linha de
// baixo, o fundo e a borda do chip e da linha da página.
constexpr uint32_t kCargaNormalBorda = 0x23264A;
constexpr uint32_t kCargaAltaLinha = 0xFFE1A0;
constexpr uint32_t kCargaAltaFundo = 0x2A2414;
constexpr uint32_t kCargaAltaBorda = 0x6B5320;
constexpr uint32_t kCargaCriticaLinha = 0xFFC4CA;
constexpr uint32_t kCargaCriticaFundo = 0x2B1B2E;
constexpr uint32_t kCargaCriticaBorda = 0x6E3446;
// Apoio.
constexpr uint32_t kQuestion = 0x5FE0D0;
constexpr uint32_t kPreviewBg = 0x160F26;
constexpr uint32_t kAllowInk = 0x08251A;
}  // namespace color

inline lv_color_t hex(uint32_t rgb) { return lv_color_hex(rgb); }

/** O vidro de um cartão: o gradiente de dois tons (de cima para baixo) e a borda de 1 px. */
struct Vidro {
  uint32_t topo;
  uint32_t base;
  uint32_t borda;
};
Vidro vidroDe(Situacao s);
/** Pinta o vidro num objeto (fundo em gradiente vertical e borda de 1 px). */
void pintarVidro(lv_obj_t* obj, const Vidro& v);

/** Cor da Situação da sessão (sem sinal = apagada). */
uint32_t statusColor(const Session& s);
/** Cor do cartão de pedido pelo tipo. */
uint32_t requestColor(const std::string& kind);

/** Caixa sem nada: sem fundo, sem borda, sem padding, sem rolagem. */
lv_obj_t* box(lv_obj_t* parent);
lv_obj_t* label(lv_obj_t* parent, const lv_font_t* font, uint32_t textColor, const std::string& text = "");
/** Maiúsculas também para á, ê, ç… (Latin-1), como o text-transform da web. */
std::string upper(const std::string& utf8);
/** Só a primeira letra em maiúscula ("aprovar?" → "Aprovar?"), como `maiuscula` de public/format.js. */
std::string capitalized(const std::string& utf8);

}  // namespace painel::ui
