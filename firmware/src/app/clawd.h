// O Clawd de estrelas em pixels (ADR 0005): porte das peças, caras e poses de public/clawd-estrelas.js e
// clawd-estrelas.css. Aqui só a conta, sem LVGL: os retângulos a pintar em cada instante, em células da grade
// 22 × 15 do Clawd (as animações da web são em degraus, steps(1), então cada pose vira uma tabela de degraus).
// A cor sai da Situação (app/situacao.h); quem desenha é ui/clawd_view.
#pragma once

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

struct Rect {
  int x, y, w, h;
  Tinta tinta;
  uint8_t opa;  // 0–255
  Peca peca = Peca::Nenhuma;
};

/**
 * Os retângulos do Clawd na pose, em `ms` (relógio monotônico). `semente` muda quais pixels piscam (cada sessão no
 * seu tempo); `pokeAgeMs` entre 0 e kPokeMs faz o pulo com coração do toque.
 */
std::vector<Rect> frame(Pose pose, int64_t ms, uint32_t semente = 0, int64_t pokeAgeMs = -1);
/** Uma chave que muda só quando o desenho muda (para não redesenhar à toa). */
uint32_t keyOf(const std::vector<Rect>& rects);
/** O número (0 a kCelulasDoCorpo - 1) da célula (i, j) de um retângulo do corpo; o mesmo em qualquer pose. */
int celula(const Rect& corpo, int i, int j);
/**
 * A Situação de cada célula do Clawd grande da visão geral: as cores das sessões em movimento na proporção delas
 * (maior resto; no empate, a Situação com mais sessões), misturadas sempre do mesmo jeito para a mesma `semente`.
 * Sem ninguém em movimento, todo parado.
 */
std::vector<Situacao> coresDoConjunto(const int contagem[kSituacoes], uint32_t semente);

}  // namespace painel::clawd
