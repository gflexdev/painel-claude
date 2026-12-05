// Testes do Clawd de pixels do display (app/clawd.h): a cara e o movimento de cada pose, os poucos pixels que
// piscam e a divisão das cores do Clawd grande da visão geral. As poses copiam public/clawd-estrelas.css.
// Rodam no Mac, sem placa nem LVGL: pio test -e test
#include <unity.h>

#include <algorithm>
#include <set>
#include <utility>
#include <vector>

#include "app/clawd.h"

using namespace painel;
using clawd::Rect;
using clawd::Tinta;

namespace {

std::vector<Rect> deTinta(const clawd::Quadro& rects, Tinta tinta) {
  std::vector<Rect> out;
  for (const Rect& r : rects) {
    if (r.tinta == tinta) out.push_back(r);
  }
  return out;
}

const Rect* peca(const clawd::Quadro& rects, clawd::Peca p) {
  for (const Rect& r : rects) {
    if (r.tinta == Tinta::Corpo && r.peca == p) return &r;
  }
  return nullptr;
}

bool cobre(const Rect& r, int x, int y) { return x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h; }

/** Os furos dos olhos, relativos ao tronco (para não depender do pulo). */
std::set<std::pair<int, int>> olhos(const clawd::Quadro& rects) {
  const Rect* tronco = peca(rects, clawd::Peca::Tronco);
  std::set<std::pair<int, int>> out;
  for (const Rect& r : deTinta(rects, Tinta::Furo)) {
    for (int y = r.y; y < r.y + r.h; ++y) {
      for (int x = r.x; x < r.x + r.w; ++x) out.insert({x - tronco->x + 3, y - tronco->y + 2});
    }
  }
  return out;
}

}  // namespace

void setUp() {}
void tearDown() {}

void test_corpo_tem_as_pecas_do_clawd_de_estrelas() {
  const auto rects = clawd::frame(Pose::Apagada, 0);
  const Rect* tronco = peca(rects, clawd::Peca::Tronco);
  TEST_ASSERT_NOT_NULL(tronco);
  TEST_ASSERT_EQUAL(3, tronco->x);
  TEST_ASSERT_EQUAL(2, tronco->y);
  TEST_ASSERT_EQUAL(16, tronco->w);
  TEST_ASSERT_EQUAL(9, tronco->h);
  int celulas = 0;
  for (const Rect& r : deTinta(rects, Tinta::Corpo)) celulas += r.w * r.h;
  TEST_ASSERT_EQUAL(clawd::kCelulasDoCorpo, celulas);
}

void test_cada_pose_tem_a_sua_cara() {
  const std::set<std::pair<int, int>> abertos = {{6, 4}, {7, 4}, {6, 5}, {7, 5}, {14, 4}, {15, 4}, {14, 5}, {15, 5}};
  const std::set<std::pair<int, int>> fechados = {{6, 5}, {7, 5}, {14, 5}, {15, 5}};
  TEST_ASSERT_TRUE(olhos(clawd::frame(Pose::Acena, 0)) == abertos);
  TEST_ASSERT_TRUE(olhos(clawd::frame(Pose::Anda, 0)) == abertos);
  TEST_ASSERT_TRUE(olhos(clawd::frame(Pose::Dorme, 0)) == fechados);
  TEST_ASSERT_TRUE(olhos(clawd::frame(Pose::Apagada, 0)) == fechados);
  // Felizes (^ ^): o meio do olho sobe.
  const auto felizes = olhos(clawd::frame(Pose::Comemora, 0));
  TEST_ASSERT_TRUE(felizes.count({6, 4}) && felizes.count({5, 5}) && !felizes.count({6, 5}));
  // Em x: os cantos e o meio.
  const auto x = olhos(clawd::frame(Pose::Treme, 0));
  TEST_ASSERT_TRUE(x.count({5, 4}) && x.count({6, 5}) && x.count({7, 6}) && !x.count({6, 4}));
}

void test_acena_levanta_o_braco_direito() {
  std::set<int> alturas;
  for (int64_t ms = 0; ms < 1500; ms += 30) alturas.insert(peca(clawd::frame(Pose::Acena, ms), clawd::Peca::BracoD)->y);
  TEST_ASSERT_TRUE(alturas.size() >= 2);
  TEST_ASSERT_TRUE(*alturas.begin() <= 5 - 3);  // o braço chega 3 células acima do lugar
}

void test_anda_alterna_as_pernas() {
  bool alternou = false;
  for (int64_t ms = 0; ms < 440; ms += 20) {
    const auto r = clawd::frame(Pose::Anda, ms);
    if (peca(r, clawd::Peca::PernaA1)->y != peca(r, clawd::Peca::PernaB1)->y) alternou = true;
  }
  TEST_ASSERT_TRUE(alternou);
}

void test_dorme_solta_zzz_e_os_outros_nao() {
  bool zzz = false;
  for (int64_t ms = 0; ms < 3200; ms += 100) zzz = zzz || !deTinta(clawd::frame(Pose::Dorme, ms), Tinta::Z).empty();
  TEST_ASSERT_TRUE(zzz);
  for (int64_t ms = 0; ms < 3200; ms += 100) TEST_ASSERT_TRUE(deTinta(clawd::frame(Pose::Anda, ms), Tinta::Z).empty());
}

void test_comemora_tem_brilhos_em_volta() {
  TEST_ASSERT_FALSE(deTinta(clawd::frame(Pose::Comemora, 0), Tinta::Brilho).empty());
  TEST_ASSERT_TRUE(deTinta(clawd::frame(Pose::Dorme, 0), Tinta::Brilho).empty());
}

void test_poucos_pixels_piscam_sempre_no_corpo() {
  std::set<std::pair<int, int>> vistos;
  for (Pose pose : {Pose::Acena, Pose::Anda, Pose::Comemora, Pose::Treme, Pose::Dorme}) {
    for (int64_t ms = 0; ms < 8000; ms += 50) {
      const auto rects = clawd::frame(pose, ms, 42);
      const auto piscando = deTinta(rects, Tinta::Poeira);
      TEST_ASSERT_TRUE(piscando.size() <= static_cast<size_t>(clawd::kPiscando));
      const Rect* tronco = peca(rects, clawd::Peca::Tronco);
      for (const Rect& p : piscando) {
        TEST_ASSERT_EQUAL(1, p.w);
        TEST_ASSERT_EQUAL(1, p.h);
        TEST_ASSERT_TRUE(cobre(*tronco, p.x, p.y));
        for (const Rect& furo : deTinta(rects, Tinta::Furo)) TEST_ASSERT_FALSE(cobre(furo, p.x, p.y));
        if (pose == Pose::Anda) vistos.insert({p.x - tronco->x, p.y - tronco->y});
      }
    }
  }
  TEST_ASSERT_TRUE(vistos.size() > 6);  // mudam de lugar com o tempo
}

void test_apagada_nao_pisca() {
  for (int64_t ms = 0; ms < 8000; ms += 50) TEST_ASSERT_TRUE(deTinta(clawd::frame(Pose::Apagada, ms, 7), Tinta::Poeira).empty());
}

void test_cada_clawd_pisca_no_seu_tempo() {
  bool diferente = false;
  for (int64_t ms = 0; ms < 4000 && !diferente; ms += 100) {
    diferente = clawd::keyOf(clawd::frame(Pose::Anda, ms, 1)) != clawd::keyOf(clawd::frame(Pose::Anda, ms, 2));
  }
  TEST_ASSERT_TRUE(diferente);
}

void test_toque_pula_com_coracao_e_passa() {
  const auto parado = clawd::frame(Pose::Dorme, 1000);
  const auto pulando = clawd::frame(Pose::Dorme, 1000, 0, 250);
  TEST_ASSERT_TRUE(peca(pulando, clawd::Peca::PernaA1)->y < peca(parado, clawd::Peca::PernaA1)->y);
  TEST_ASSERT_FALSE(deTinta(pulando, Tinta::Coracao).empty());
  TEST_ASSERT_TRUE(deTinta(pulando, Tinta::Z).empty());
  TEST_ASSERT_TRUE(deTinta(clawd::frame(Pose::Dorme, 1000, 0, clawd::kPokeMs), Tinta::Coracao).empty());
}

void test_tudo_cabe_na_area_de_desenho() {
  for (Pose pose : {Pose::Acena, Pose::Anda, Pose::Comemora, Pose::Treme, Pose::Dorme, Pose::Apagada}) {
    for (int64_t ms = 0; ms < 6400; ms += 20) {
      for (int64_t toque : {int64_t{-1}, ms % clawd::kPokeMs}) {
        for (const Rect& r : clawd::frame(pose, ms, 3, toque)) {
          TEST_ASSERT_TRUE(r.x >= clawd::kAreaX && r.x + r.w <= clawd::kAreaX + clawd::kAreaW);
          TEST_ASSERT_TRUE(r.y >= clawd::kAreaY && r.y + r.h <= clawd::kAreaY + clawd::kAreaH);
        }
      }
    }
  }
}

void test_o_quadro_mais_cheio_cabe_no_buffer_fixo() {
  // O desenho não pede memória a cada degrau: o quadro é um buffer fixo, e nada pode ficar de fora dele.
  int mais = 0;
  int maisFuros = 0;
  for (Pose pose : {Pose::Acena, Pose::Anda, Pose::Comemora, Pose::Treme, Pose::Dorme, Pose::Apagada}) {
    for (int64_t ms = 0; ms < 6400; ms += 20) {
      for (int64_t toque : {int64_t{-1}, ms % clawd::kPokeMs}) {
        const clawd::Quadro q = clawd::frame(pose, ms, 3, toque);
        mais = std::max(mais, q.size());
        maisFuros = std::max(maisFuros, static_cast<int>(deTinta(q, Tinta::Furo).size()));
      }
    }
  }
  TEST_ASSERT_TRUE(mais < clawd::kMaxRects);  // com folga: um a mais e ainda caberia
  TEST_ASSERT_TRUE(maisFuros <= clawd::kMaxFuros);
}

void test_chave_muda_so_quando_o_desenho_muda() {
  TEST_ASSERT_EQUAL_UINT32(clawd::keyOf(clawd::frame(Pose::Apagada, 0)), clawd::keyOf(clawd::frame(Pose::Apagada, 900)));
  TEST_ASSERT_NOT_EQUAL(clawd::keyOf(clawd::frame(Pose::Acena, 0)), clawd::keyOf(clawd::frame(Pose::Treme, 0)));
}

void test_cores_do_conjunto_seguem_a_proporcao() {
  int contagem[kSituacoes] = {};
  contagem[urgencia(Situacao::Esperando)] = 1;
  contagem[urgencia(Situacao::Rodando)] = 4;
  contagem[urgencia(Situacao::Terminou)] = 1;
  const auto cores = clawd::coresDoConjunto(contagem, 5);
  TEST_ASSERT_EQUAL(clawd::kCelulasDoCorpo, static_cast<int>(cores.size()));
  int n[kSituacoes] = {};
  for (Situacao s : cores) ++n[urgencia(s)];
  // 194 células: 1/6, 4/6 e 1/6, pelo maior resto.
  TEST_ASSERT_EQUAL(32, n[urgencia(Situacao::Esperando)]);
  TEST_ASSERT_EQUAL(130, n[urgencia(Situacao::Rodando)]);
  TEST_ASSERT_EQUAL(32, n[urgencia(Situacao::Terminou)]);
  // Misturadas, não em blocos: as 20 primeiras não são todas da mesma cor.
  TEST_ASSERT_FALSE(std::all_of(cores.begin(), cores.begin() + 20, [&](Situacao s) { return s == cores[0]; }));
  // A mesma conta dá a mesma mistura (o Clawd não troca de cor a cada atualização).
  TEST_ASSERT_TRUE(cores == clawd::coresDoConjunto(contagem, 5));
}

void test_sem_ninguem_em_movimento_o_conjunto_e_todo_parado() {
  const int nada[kSituacoes] = {};
  const auto cores = clawd::coresDoConjunto(nada, 1);
  TEST_ASSERT_TRUE(std::all_of(cores.begin(), cores.end(), [](Situacao s) { return s == Situacao::Parada; }));
}

void test_celula_numera_o_corpo_sem_repetir() {
  std::set<int> indices;
  for (const Rect& r : deTinta(clawd::frame(Pose::Anda, 300), Tinta::Corpo)) {
    for (int j = 0; j < r.h; ++j) {
      for (int i = 0; i < r.w; ++i) indices.insert(clawd::celula(r, i, j));
    }
  }
  TEST_ASSERT_EQUAL(clawd::kCelulasDoCorpo, static_cast<int>(indices.size()));
  TEST_ASSERT_EQUAL(0, *indices.begin());
  TEST_ASSERT_EQUAL(clawd::kCelulasDoCorpo - 1, *indices.rbegin());
}

int main(int, char**) {
  UNITY_BEGIN();
  RUN_TEST(test_corpo_tem_as_pecas_do_clawd_de_estrelas);
  RUN_TEST(test_cada_pose_tem_a_sua_cara);
  RUN_TEST(test_acena_levanta_o_braco_direito);
  RUN_TEST(test_anda_alterna_as_pernas);
  RUN_TEST(test_dorme_solta_zzz_e_os_outros_nao);
  RUN_TEST(test_comemora_tem_brilhos_em_volta);
  RUN_TEST(test_poucos_pixels_piscam_sempre_no_corpo);
  RUN_TEST(test_apagada_nao_pisca);
  RUN_TEST(test_cada_clawd_pisca_no_seu_tempo);
  RUN_TEST(test_o_quadro_mais_cheio_cabe_no_buffer_fixo);
  RUN_TEST(test_toque_pula_com_coracao_e_passa);
  RUN_TEST(test_tudo_cabe_na_area_de_desenho);
  RUN_TEST(test_chave_muda_so_quando_o_desenho_muda);
  RUN_TEST(test_cores_do_conjunto_seguem_a_proporcao);
  RUN_TEST(test_sem_ninguem_em_movimento_o_conjunto_e_todo_parado);
  RUN_TEST(test_celula_numera_o_corpo_sem_repetir);
  return UNITY_END();
}
