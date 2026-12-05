// Testes da aparência do display: a Situação de cada sessão, a cor, a pose e o anel dela, e a ordem de urgência.
// A fonte da verdade é public/aparencia.js (SITUACOES e ORDEM_DE_URGENCIA); os valores esperados aqui são os de lá.
// Rodam no Mac, sem placa nem LVGL: pio test -e test
#include <unity.h>

#include <string>
#include <vector>

#include "app/situacao.h"

using namespace painel;

namespace {

Session sessao(const std::string& status, bool unseen = false) {
  Session s;
  s.id = status + (unseen ? "-nova" : "");
  s.status = status;
  s.unseen = unseen;
  return s;
}

}  // namespace

void setUp() {}
void tearDown() {}

void test_situacao_sai_do_status() {
  TEST_ASSERT_TRUE(situacaoDe(sessao("waiting")) == Situacao::Esperando);
  TEST_ASSERT_TRUE(situacaoDe(sessao("working")) == Situacao::Rodando);
  TEST_ASSERT_TRUE(situacaoDe(sessao("error")) == Situacao::Erro);
  TEST_ASSERT_TRUE(situacaoDe(sessao("ended")) == Situacao::Encerrada);
  TEST_ASSERT_TRUE(situacaoDe(sessao("idle", true)) == Situacao::Terminou);
  TEST_ASSERT_TRUE(situacaoDe(sessao("idle", false)) == Situacao::Parada);
  TEST_ASSERT_TRUE(situacaoDe(sessao("algo-novo")) == Situacao::Parada);
}

void test_pedido_em_aberto_e_sempre_esperando_voce() {
  Session s = sessao("working");
  s.hasPermission = true;
  TEST_ASSERT_TRUE(situacaoDe(s) == Situacao::Esperando);
}

void test_cada_situacao_tem_a_cor_de_aparencia_js() {
  struct Esperado {
    Situacao s;
    uint32_t cor, corpo, texto;
  };
  const Esperado tabela[] = {
      {Situacao::Esperando, 0xFF6B7A, 0xFF6B7A, 0xFF8A96}, {Situacao::Rodando, 0xFFC24D, 0xFFC24D, 0xFFC24D},
      {Situacao::Terminou, 0x7FB2FF, 0x7FB2FF, 0x9FC2FF},  {Situacao::Erro, 0xE070FF, 0xE070FF, 0xE9A0FF},
      {Situacao::Parada, 0x5BD6A0, 0x5BD6A0, 0x7FE0B5},    {Situacao::Encerrada, 0x5E6280, 0x7A7E9E, 0x9C9FBF},
  };
  for (const Esperado& e : tabela) {
    const Aparencia& a = aparencia(e.s);
    TEST_ASSERT_EQUAL_HEX32(e.cor, a.cor);
    TEST_ASSERT_EQUAL_HEX32(e.corpo, a.corCorpo);
    TEST_ASSERT_EQUAL_HEX32(e.texto, a.corTexto);
  }
}

void test_cada_situacao_tem_a_pose_e_o_anel_de_aparencia_js() {
  TEST_ASSERT_TRUE(aparencia(Situacao::Esperando).pose == Pose::Acena);
  TEST_ASSERT_TRUE(aparencia(Situacao::Rodando).pose == Pose::Anda);
  TEST_ASSERT_TRUE(aparencia(Situacao::Terminou).pose == Pose::Comemora);
  TEST_ASSERT_TRUE(aparencia(Situacao::Erro).pose == Pose::Treme);
  TEST_ASSERT_TRUE(aparencia(Situacao::Parada).pose == Pose::Dorme);
  TEST_ASSERT_TRUE(aparencia(Situacao::Encerrada).pose == Pose::Apagada);

  TEST_ASSERT_TRUE(aparencia(Situacao::Esperando).anel == Anel::Halo);
  TEST_ASSERT_TRUE(aparencia(Situacao::Rodando).anel == Anel::Gira);
  TEST_ASSERT_TRUE(aparencia(Situacao::Terminou).anel == Anel::Tracejado);
  TEST_ASSERT_TRUE(aparencia(Situacao::Erro).anel == Anel::Cheio);
  TEST_ASSERT_TRUE(aparencia(Situacao::Parada).anel == Anel::Cheio);
  TEST_ASSERT_TRUE(aparencia(Situacao::Encerrada).anel == Anel::Nenhum);
}

void test_nomes_sao_as_palavras_do_glossario() {
  TEST_ASSERT_EQUAL_STRING("esperando você", aparencia(Situacao::Esperando).nome);
  TEST_ASSERT_EQUAL_STRING("terminou", aparencia(Situacao::Terminou).nome);
  TEST_ASSERT_EQUAL_STRING("encerrada", aparencia(Situacao::Encerrada).nome);
}

void test_ordem_de_urgencia_e_a_de_aparencia_js() {
  // esperando, erro, terminou, rodando, parada, encerrada
  TEST_ASSERT_EQUAL(0, urgencia(Situacao::Esperando));
  TEST_ASSERT_EQUAL(1, urgencia(Situacao::Erro));
  TEST_ASSERT_EQUAL(2, urgencia(Situacao::Terminou));
  TEST_ASSERT_EQUAL(3, urgencia(Situacao::Rodando));
  TEST_ASSERT_EQUAL(4, urgencia(Situacao::Parada));
  TEST_ASSERT_EQUAL(5, urgencia(Situacao::Encerrada));
}

void test_ordenar_poe_a_mais_urgente_primeiro_e_mantem_o_empate() {
  const Session parada = sessao("idle");
  const Session roda1 = sessao("working");
  Session roda2 = sessao("working");
  roda2.id = "working-2";
  const Session erro = sessao("error");
  const Session espera = sessao("waiting");
  std::vector<const Session*> lista = {&parada, &roda1, &erro, &roda2, &espera};
  ordenarPorUrgencia(lista);
  TEST_ASSERT_EQUAL_STRING("waiting", lista[0]->id.c_str());
  TEST_ASSERT_EQUAL_STRING("error", lista[1]->id.c_str());
  TEST_ASSERT_EQUAL_STRING("working", lista[2]->id.c_str());
  TEST_ASSERT_EQUAL_STRING("working-2", lista[3]->id.c_str());
  TEST_ASSERT_EQUAL_STRING("idle", lista[4]->id.c_str());
}

void test_mais_urgente_fica_com_a_primeira_no_empate() {
  const Session a = sessao("working");
  Session b = sessao("working");
  b.id = "b";
  TEST_ASSERT_NULL(maisUrgente({}));
  TEST_ASSERT_EQUAL_PTR(&a, maisUrgente({&a, &b}));
  const Session c = sessao("idle", true);
  TEST_ASSERT_EQUAL_PTR(&c, maisUrgente({&a, &b, &c}));
}

void test_em_movimento_e_arquivada() {
  TEST_ASSERT_TRUE(emMovimento(sessao("waiting")));
  TEST_ASSERT_TRUE(emMovimento(sessao("error")));
  TEST_ASSERT_TRUE(emMovimento(sessao("idle", true)));
  TEST_ASSERT_TRUE(emMovimento(sessao("working")));
  TEST_ASSERT_FALSE(emMovimento(sessao("idle")));
  TEST_ASSERT_FALSE(emMovimento(sessao("ended")));
  Session arquivada = sessao("working");
  arquivada.archived = true;  // arquivar tira do movimento sem mudar a Situação
  TEST_ASSERT_FALSE(emMovimento(arquivada));
  TEST_ASSERT_TRUE(situacaoDe(arquivada) == Situacao::Rodando);
}

void test_sem_sinal_pinta_como_encerrada_e_volta_quando_o_sinal_volta() {
  // O vidro e o Clawd seguem a Situação pintada: a mesma sessão rodando muda de cor ao perder e ao recuperar o sinal.
  Session s = sessao("working");
  TEST_ASSERT_TRUE(situacaoPintada(s) == Situacao::Rodando);
  s.stale = true;
  TEST_ASSERT_TRUE(situacaoPintada(s) == Situacao::Encerrada);
  TEST_ASSERT_TRUE(situacaoDe(s) == Situacao::Rodando);  // a Situação em si não muda
  s.stale = false;
  TEST_ASSERT_TRUE(situacaoPintada(s) == Situacao::Rodando);
}

int main(int, char**) {
  UNITY_BEGIN();
  RUN_TEST(test_situacao_sai_do_status);
  RUN_TEST(test_pedido_em_aberto_e_sempre_esperando_voce);
  RUN_TEST(test_cada_situacao_tem_a_cor_de_aparencia_js);
  RUN_TEST(test_cada_situacao_tem_a_pose_e_o_anel_de_aparencia_js);
  RUN_TEST(test_nomes_sao_as_palavras_do_glossario);
  RUN_TEST(test_ordem_de_urgencia_e_a_de_aparencia_js);
  RUN_TEST(test_ordenar_poe_a_mais_urgente_primeiro_e_mantem_o_empate);
  RUN_TEST(test_mais_urgente_fica_com_a_primeira_no_empate);
  RUN_TEST(test_em_movimento_e_arquivada);
  RUN_TEST(test_sem_sinal_pinta_como_encerrada_e_volta_quando_o_sinal_volta);
  return UNITY_END();
}
