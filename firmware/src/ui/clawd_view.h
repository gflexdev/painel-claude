// O Clawd de pixels (app/clawd.h) na cor da Situação, com a bolha e o anel do astro em volta (ou, no detalhe, o
// anel de contexto). Um objeto LVGL só, que se desenha no evento DRAW_MAIN: sem canvas e sem buffer de pixels.
// Um timer só anima todos os Clawds visíveis; cada um invalida a própria área apenas quando o desenho muda
// (degrau da pose, pixel que pisca, arco que gira).
//
// Memória (estimativa para o #60 conferir na placa; tamanhos medidos com o xtensa-esp32s3-elf-g++ do pioarduino):
//   - PSRAM (o heap do LVGL, lv_mem_psram.cpp), por Clawd: lv_obj_t 48 B + atributos 52 B + 3 eventos 36 B ≈ 140 B
//     (~170 B com o cabeçalho de cada bloco). A tela monta 41 Clawds (37 quadros da grade: 4 + 9 + 24; visão
//     geral, vazio, detalhe e tela de estado) ≈ 7 KB, mais um lv_timer;
//   - nada de buffer de pixels: os canvases ARGB8888 de antes somavam ~544 KB de PSRAM (2×2: 4 × 31,5 KB; 3×3:
//     9 × 11,3 KB; 4×4: 24 × 5 KB; vazio 45 KB, visão geral 62 + 11 KB, detalhe 31,5 KB, tela de estado 45 KB);
//   - RAM interna (a que o TLS disputa, ~45 KB por conexão): este objeto C++ tem 64 B (o de antes tinha ~72 B com
//     o std::string do ícone), mais 194 B das cores do Clawd grande; ao desenhar, uns 1 KB passageiros (a lista de
//     retângulos de app/clawd e as faixas do corpo), devolvidos no fim do desenho, como o quadro de antes;
//   - o desenho usa os buffers do display que já existiam; as máscaras dos arcos vêm do heap do LVGL (PSRAM).
#pragma once

#include <lvgl.h>

#include <cstdint>
#include <string>
#include <vector>

#include "app/clawd.h"
#include "app/situacao.h"

namespace painel::ui {

class ClawdView {
 public:
  struct Estilo {
    int unidade = 2;   // px por célula do Clawd
    int diametro = 0;  // o astro inteiro, anel incluído; 0 = só o Clawd, sem bolha nem anel
    int vao = 0;       // px vazios entre os pixels (o Clawd grande é de pixels soltos)
  };

  ClawdView() = default;
  ~ClawdView();
  ClawdView(const ClawdView&) = delete;
  ClawdView& operator=(const ClawdView&) = delete;

  lv_obj_t* create(lv_obj_t* parent, const Estilo& estilo);
  /** A Situação: cor do corpo, pose e anel. `semente` espalha quem pisca (sementeDe(id) da sessão). */
  void setSituacao(Situacao s, uint32_t semente = 0);
  /** Outra pose na cor da Situação (a tela de estado: cinza dormindo, ou tremendo com a credencial recusada). */
  void setPose(Pose pose);
  /** Anel de contexto (0–100) no lugar do anel da Situação; -1 volta ao da Situação. */
  void setContexto(int percent);
  /** Clawd grande do conjunto: cada pixel na cor de uma sessão em movimento, na proporção delas. */
  void setConjunto(const int contagem[kSituacoes]);
  /** Pulo com coração, como o toque na web. */
  void poke();

  lv_obj_t* obj() const { return obj_; }
  int width() const;
  int height() const;

  static uint32_t sementeDe(const std::string& id);

 private:
  struct Origem {
    int x, y;  // onde cai a célula (0, 0) do Clawd, relativo ao objeto
  };
  Origem origem() const;
  int extDraw() const;
  uint32_t stateKey(int64_t now) const;
  void refresh(bool force);
  void draw(lv_layer_t* layer) const;
  void drawAnel(lv_layer_t* layer, const lv_area_t& a) const;
  void drawCorpo(lv_layer_t* layer, const std::vector<clawd::Rect>& rects, int ox, int oy) const;
  static void onDraw(lv_event_t* e);
  static void onExtDraw(lv_event_t* e);
  static void onDelete(lv_event_t* e);
  static void tickAll(lv_timer_t* timer);

  lv_obj_t* obj_ = nullptr;
  Estilo estilo_;
  Situacao situacao_ = Situacao::Parada;
  Pose pose_ = Pose::Dorme;
  uint32_t semente_ = 0;
  int contexto_ = -1;
  std::vector<Situacao> conjunto_;  // vazio = o corpo todo na cor da Situação
  int64_t pokedAt_ = -1;
  int64_t now_ = 0;
  uint32_t key_ = 0;
};

}  // namespace painel::ui
