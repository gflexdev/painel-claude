// O Clawd de estrelas em pixels (ADR 0005): porte das peças, caras e poses de public/clawd-estrelas.js e
// clawd-estrelas.css. Aqui só a conta, sem LVGL: os retângulos a pintar em cada instante, em células da grade
// 22 × 15 do Clawd (as animações da web são em degraus, steps(1), então cada pose vira uma tabela de degraus).
// A cor sai da Situação (app/situacao.h); quem desenha é ui/clawd_view.
#pragma once

#include <array>
#include <cstdint>
#include <vector>

#include "app/situacao.h"

namespace painel::clawd {

/** A grade do corpo, em células (a mesma de PECAS na web). */
constexpr int kCols = 22;
constexpr int kRows = 15;
/** Onde tudo pode cair, com pulos, zzz, brilhos e o coração do toque: x de -2 a 25, y de -8 a 15. */
constexpr int kAreaX = -2;
constexpr int kAreaY = -8;
constexpr int kAreaW = 28;
constexpr int kAreaH = 24;
/** Células do corpo (tronco 16×9, braços 3×3, quatro pernas 2×4): o Clawd grande pinta uma cor em cada. */
constexpr int kCelulasDoCorpo = 16 * 9 + 2 * 9 + 4 * 8;
/** Quantos pixels piscam ao mesmo tempo em cada Clawd: poucos, para o display não redesenhar à toa. */
constexpr int kPiscando = 3;
/** Quanto dura o pulo do toque. */
constexpr int64_t kPokeMs = 620;

/** O que cada retângulo é: quem desenha escolhe a cor (o corpo na cor da Situação, o furo no fundo…). */
enum class Tinta : uint8_t { Corpo, Furo, Poeira, Brilho, Z, Coracao };
/** As peças do corpo, para numerar as células sem depender da pose. */
enum class Peca : uint8_t { Tronco, BracoE, BracoD, PernaA1, PernaA2, PernaB1, PernaB2, Nenhuma };

/** Um retângulo em células (a área inteira vai de -8 a 25: cabe num byte). */
struct Rect {
  int8_t x, y;
  uint8_t w, h;
  Tinta tinta;
  uint8_t opa;  // 0–255
  Peca peca = Peca::Nenhuma;
};

/** Quantos retângulos cabem num quadro: o mais cheio (comemora com o toque) tem 39; test_clawd confere a folga. */
constexpr int kMaxRects = 48;
/** Quantos furos uma cara tem no máximo (os olhos em X). */
constexpr int kMaxFuros = 10;

/**
 * Os retângulos de um instante, num buffer fixo: o display desenha e confere a chave a cada 50 ms em cada Clawd
 * visível, e isso não pode pedir memória ao heap interno (o mesmo do TLS). Cheio, o que sobra fica de fora.
 */
class Quadro {
 public:
  void push(const Rect& r) {
    if (n_ < kMaxRects) rects_[n_++] = r;
  }
  void clear() { n_ = 0; }
  const Rect* begin() const { return rects_.data(); }
  const Rect* end() const { return rects_.data() + n_; }
  int size() const { return n_; }
  bool empty() const { return n_ == 0; }

 private:
  std::array<Rect, kMaxRects> rects_{};
  int n_ = 0;
};

/**
 * Os retângulos do Clawd na pose, em `ms` (relógio monotônico), em `out`. `semente` muda quais pixels piscam (cada
 * sessão no seu tempo); `pokeAgeMs` entre 0 e kPokeMs faz o pulo com coração do toque.
 */
void frame(Quadro& out, Pose pose, int64_t ms, uint32_t semente = 0, int64_t pokeAgeMs = -1);
/** O mesmo, devolvido por valor (testes). */
Quadro frame(Pose pose, int64_t ms, uint32_t semente = 0, int64_t pokeAgeMs = -1);
/** Uma chave que muda só quando o desenho muda (para não redesenhar à toa). */
uint32_t keyOf(const Quadro& rects);
/** O número (0 a kCelulasDoCorpo - 1) da célula (i, j) de um retângulo do corpo; o mesmo em qualquer pose. */
int celula(const Rect& corpo, int i, int j);
/**
 * A Situação de cada célula do Clawd grande da visão geral: as cores das sessões em movimento na proporção delas
 * (maior resto; no empate, a Situação com mais sessões), misturadas sempre do mesmo jeito para a mesma `semente`.
 * Sem ninguém em movimento, todo parado.
 */
std::vector<Situacao> coresDoConjunto(const int contagem[kSituacoes], uint32_t semente);

}  // namespace painel::clawd
