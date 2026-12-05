// Carga das Máquinas na tela quadrada (#62, quadro Display do canvas), só leitura: o chip de barras no topo (aparece
// quando alguma Máquina sai do normal; tocar abre a página) e a página Carga, por cima do carrossel, com uma linha por
// Máquina. Limpar e reiniciar ficam no painel web. O que mostrar vem de app/carga.h.
//
// Memória (para o #60): o resumo guardado é ~100 B por Máquina na RAM interna (o JSON passa por um filtro e só os
// campos mostrados entram); o chip são 3 objetos LVGL e a página ~10 + 6 por Máquina (criados uma vez, na PSRAM
// pelo lv_mem da placa). As barras e os anéis se desenham no DRAW_MAIN, sem canvas.
#pragma once

#include <lvgl.h>

#include <array>
#include <cstdint>
#include <functional>
#include <optional>
#include <vector>

#include "app/carga.h"

namespace painel::square {

/** As cores de um nível (tokens --cb-carga-* do painel web e o quadro Display). */
struct CorDaCarga {
  uint32_t cor;    // barra e anel
  uint32_t texto;  // palavra do nível e nome no chip
  uint32_t linha;  // a linha de baixo na página
  uint32_t fundo;  // fundo do chip e da linha
  uint32_t borda;
};
CorDaCarga corDaCarga(NivelCarga nivel);

/** Uma barra por Máquina, num objeto só que se desenha (sem leitura é só o contorno, tracejado). */
class BarrasDaCarga {
 public:
  /** O tamanho das barras (não confundir com painel::Medida, a medida que puxou o nível). */
  struct Tamanho {
    int barra;  // largura de cada barra
    int vao;
    int altura;
    int raio;
  };
  lv_obj_t* create(lv_obj_t* parent, Tamanho tamanho);
  void set(const Carga& carga);

 private:
  static void onDraw(lv_event_t* e);
  lv_obj_t* obj_ = nullptr;
  Tamanho tamanho_{};
  uint8_t n_ = 0;
  std::array<uint8_t, kMaxMaquinas> altura_{};
  std::array<NivelCarga, kMaxMaquinas> nivel_{};
};

/** O chip do topo: as barras e o nome da pior Máquina na cor do nível. */
class CargaChip {
 public:
  void create(lv_obj_t* slot, std::function<void()> onTap);
  /** Esconde o chip (o slot) quando está tudo normal ou não há Carga. */
  void update(lv_obj_t* slot, const Carga* carga);

 private:
  static void onClick(lv_event_t* e);
  std::function<void()> onTap_;
  lv_obj_t* pill_ = nullptr;
  BarrasDaCarga barras_;
  lv_obj_t* nome_ = nullptr;
  std::optional<NivelCarga> nivel_;  // o nível pintado (as cores só mudam quando ele muda)
};

/** A página Carga: voltar, "lido há", o título com as barras e uma linha por Máquina. */
class CargaPage {
 public:
  void create(lv_obj_t* screen);
  void open();
  void close();
  bool isOpen() const { return open_; }
  /** Redesenha com a Carga mais nova (nullptr = ainda lendo) e o relógio do Mac. */
  void update(const Carga* carga, int64_t now);

 private:
  struct Linha {
    lv_obj_t* caixa = nullptr;
    lv_obj_t* anel = nullptr;
    lv_obj_t* nome = nullptr;
    lv_obj_t* texto = nullptr;
    lv_obj_t* palavra = nullptr;
    std::optional<NivelCarga> nivel;  // o nível pintado (vazio = linha nova, ainda sem cor)
  };
  /** A linha i, criada na primeira vez; nullptr de kMaxMaquinas em diante (o anel guarda o endereço da linha). */
  Linha* linha(size_t i);
  /** As cores da linha pelo nível (só quando ele muda). */
  void pintar(Linha& l, NivelCarga nivel);
  static void onBack(lv_event_t* e);
  /** No topo a lista só rola para cima, para arrastar para baixo fechar a página. */
  void ajustarRolagem();
  static void onGesture(lv_event_t* e);
  static void onScrollDaLista(lv_event_t* e);
  static void onDrawAnel(lv_event_t* e);

  bool open_ = false;
  lv_obj_t* root_ = nullptr;
  lv_obj_t* lido_ = nullptr;
  BarrasDaCarga barras_;
  lv_obj_t* lista_ = nullptr;
  lv_obj_t* vazio_ = nullptr;
  std::vector<Linha> linhas_;
};

}  // namespace painel::square
