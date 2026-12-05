// Testes da Carga do display (#62): o modelo lê GET /api/carga e a pior Máquina que o servidor manda (data.pior,
// calculada por src/carga-nivel.js#pior). Rodam no Mac, sem placa nem LVGL: pio test -e test
#include <unity.h>

#include <string>

#include "app/carga.h"

using namespace painel;

namespace {

/** Uma Máquina do resumo, como o servidor manda (só o que o display lê, mais um campo que ele ignora). */
std::string maquina(const char* id, const char* tipo, const char* nivel, const char* extra = "") {
  return std::string("{\"id\":\"") + id + "\",\"nome\":\"" + id + "\",\"tipo\":\"" + tipo + "\",\"nivel\":\"" + nivel +
         "\",\"intervaloMs\":30000" + extra + "}";
}

/** O resumo de GET /api/carga; `pior` é o { id, nivel } que o servidor calculou (null sem Máquina). */
std::string resumo(const std::string& maquinas, const std::string& pior = "null") {
  return "{\"success\":true,\"data\":{\"maquinas\":[" + maquinas + "],\"pior\":" + pior + ",\"acoes\":false}}";
}

Carga ler(const std::string& json) {
  Carga c;
  std::string error;
  TEST_ASSERT_TRUE_MESSAGE(parseCarga(json.data(), json.size(), c, error), error.c_str());
  return c;
}

}  // namespace

void setUp() {}
void tearDown() {}

void test_le_as_maquinas_na_ordem_do_servidor() {
  const Carga c = ler(resumo(maquina("mac", "mac", "normal") + "," + maquina("vps-dev", "linux", "alta")));
  TEST_ASSERT_EQUAL(2, c.maquinas.size());
  TEST_ASSERT_EQUAL_STRING("mac", c.maquinas[0].nome.c_str());
  TEST_ASSERT_FALSE(c.maquinas[0].vps);
  TEST_ASSERT_TRUE(c.maquinas[1].vps);
  TEST_ASSERT_TRUE(c.maquinas[1].nivel == NivelCarga::Alta);
}

void test_a_pior_e_a_que_o_servidor_manda() {
  // O display não refaz a conta de src/carga-nivel.js#pior: usa o data.pior do resumo, mesmo que a ordem sugira outra.
  const Carga c = ler(resumo(maquina("vps-a", "linux", "alta") + "," + maquina("vps-b", "linux", "sem-leitura"),
                             "{\"id\":\"vps-b\",\"nivel\":\"sem-leitura\"}"));
  const Maquina* p = piorDe(c);
  TEST_ASSERT_NOT_NULL(p);
  TEST_ASSERT_EQUAL_STRING("vps-b", p->nome.c_str());
  TEST_ASSERT_TRUE(p->nivel == NivelCarga::SemLeitura);
  TEST_ASSERT_FALSE(cargaQuieta(c));
}

void test_a_pior_depois_da_oitava_maquina_ainda_acende_o_chip() {
  // O display guarda só as 8 primeiras, mas a pior do servidor pode estar depois delas.
  std::string lista;
  for (int i = 1; i <= 9; ++i) lista += (i > 1 ? "," : "") + maquina(("vps-" + std::to_string(i)).c_str(), "linux", "normal");
  lista += "," + maquina("vps-10", "linux", "critica");
  const Carga c = ler(resumo(lista, "{\"id\":\"vps-10\",\"nivel\":\"critica\"}"));
  TEST_ASSERT_EQUAL(kMaxMaquinas, c.maquinas.size());
  const Maquina* p = piorDe(c);
  TEST_ASSERT_NOT_NULL(p);
  TEST_ASSERT_EQUAL_STRING("vps-10", p->nome.c_str());
  TEST_ASSERT_TRUE(p->nivel == NivelCarga::Critica);
  TEST_ASSERT_FALSE(cargaQuieta(c));
}

void test_a_pagina_mostra_a_pior_mesmo_depois_da_oitava() {
  // A página lista as 8 Máquinas guardadas; quando a pior do servidor vem depois delas, ficam as 7 primeiras e a pior
  // no fim, para o chip nunca nomear uma Máquina que a página não mostra.
  std::string lista;
  for (int i = 1; i <= 9; ++i) lista += (i > 1 ? "," : "") + maquina(("vps-" + std::to_string(i)).c_str(), "linux", "normal");
  lista += "," + maquina("vps-10", "linux", "critica");
  const Carga c = ler(resumo(lista, "{\"id\":\"vps-10\",\"nivel\":\"critica\"}"));
  TEST_ASSERT_EQUAL(kMaxMaquinas, c.maquinas.size());
  for (size_t i = 0; i + 1 < kMaxMaquinas; ++i) {
    TEST_ASSERT_EQUAL_STRING(("vps-" + std::to_string(i + 1)).c_str(), c.maquinas[i].id.c_str());
  }
  TEST_ASSERT_EQUAL_STRING("vps-10", c.maquinas[kMaxMaquinas - 1].id.c_str());
  TEST_ASSERT_TRUE(c.maquinas[kMaxMaquinas - 1].nivel == NivelCarga::Critica);
}

void test_a_pior_entre_as_oito_primeiras_nao_muda_a_lista() {
  std::string lista;
  for (int i = 1; i <= 10; ++i) {
    lista += (i > 1 ? "," : "") + maquina(("vps-" + std::to_string(i)).c_str(), "linux", i == 3 ? "alta" : "normal");
  }
  const Carga c = ler(resumo(lista, "{\"id\":\"vps-3\",\"nivel\":\"alta\"}"));
  TEST_ASSERT_EQUAL(kMaxMaquinas, c.maquinas.size());
  for (size_t i = 0; i < kMaxMaquinas; ++i) {
    TEST_ASSERT_EQUAL_STRING(("vps-" + std::to_string(i + 1)).c_str(), c.maquinas[i].id.c_str());
  }
  TEST_ASSERT_EQUAL_STRING("vps-3", piorDe(c)->id.c_str());
}

void test_pior_normal_fica_quieto_e_sem_pior_nao_ha_chip() {
  const Carga c = ler(resumo(maquina("mac", "mac", "normal") + "," + maquina("vps-dev", "linux", "normal"),
                             "{\"id\":\"mac\",\"nivel\":\"normal\"}"));
  TEST_ASSERT_EQUAL_STRING("mac", piorDe(c)->id.c_str());
  TEST_ASSERT_TRUE(cargaQuieta(c));
  const Carga vazia = ler(resumo(""));
  TEST_ASSERT_NULL(piorDe(vazia));
  TEST_ASSERT_TRUE(cargaQuieta(vazia));
}

void test_nivel_desconhecido_vale_sem_leitura_nunca_normal() {
  const Carga c = ler(resumo(maquina("mac", "mac", "outra-coisa")));
  TEST_ASSERT_TRUE(c.maquinas[0].nivel == NivelCarga::SemLeitura);
}

void test_resposta_sem_sucesso_ou_quebrada_falha() {
  Carga c;
  std::string error;
  const std::string recusa = "{\"success\":false,\"error\":\"token inválido\"}";
  TEST_ASSERT_FALSE(parseCarga(recusa.data(), recusa.size(), c, error));
  TEST_ASSERT_EQUAL_STRING("token inválido", error.c_str());
  const std::string quebrada = "{\"success\":true,\"data\":{\"maq";
  TEST_ASSERT_FALSE(parseCarga(quebrada.data(), quebrada.size(), c, error));
}

constexpr int64_t kAgora = 1700000000000LL;

/** As medidas de uma Máquina lida (o servidor manda mais campos; o display lê só estes). */
std::string medidas(const char* ratio, const char* mem, const char* disco) {
  return std::string(",\"lidoEm\":") + std::to_string(kAgora - 4000) + ",\"erro\":null,\"medidas\":{\"cpu\":{\"load\":[1,1,1],\"cores\":8,\"ratio\":" +
         ratio + ",\"nivel\":\"normal\"},\"mem\":" + mem + ",\"disco\":{\"freeBytes\":" + disco +
         ",\"totalBytes\":494000000000,\"nivel\":\"normal\"},\"model\":\"MacBook\",\"containers\":null}";
}

std::string linha(const std::string& m) { return linhaDaMaquina(ler(resumo(m)).maquinas[0], kAgora); }

void test_linha_da_normal_mostra_processador_e_disco() {
  const std::string mem = "{\"freePct\":40,\"pressure\":\"normal\"}";
  TEST_ASSERT_EQUAL_STRING("proc. 0,6×  disco 212 GB",
                           linha(maquina("mac", "mac", "normal", (medidas("0.62", mem.c_str(), "212000000000") + ",\"puxou\":\"cpu\"").c_str())).c_str());
}

void test_linha_da_alta_mostra_o_que_puxou() {
  const std::string vpsMem = "{\"freePct\":9,\"pressure\":null}";
  TEST_ASSERT_EQUAL_STRING("memória 9% livre",
                           linha(maquina("vps-dev", "linux", "alta", (medidas("0.3", vpsMem.c_str(), "80000000000") + ",\"puxou\":\"mem\"").c_str())).c_str());
  const std::string macMem = "{\"freePct\":30,\"pressure\":\"aviso\"}";
  TEST_ASSERT_EQUAL_STRING("pressão de memória: aviso",
                           linha(maquina("mac", "mac", "alta", (medidas("0.3", macMem.c_str(), "80000000000") + ",\"puxou\":\"mem\"").c_str())).c_str());
  TEST_ASSERT_EQUAL_STRING("disco 4,2 GB livres",
                           linha(maquina("mac", "mac", "critica", (medidas("0.3", macMem.c_str(), "4200000000") + ",\"puxou\":\"disco\"").c_str())).c_str());
  TEST_ASSERT_EQUAL_STRING("proc. 3,8×",
                           linha(maquina("vps-dev", "linux", "critica", (medidas("3.78", vpsMem.c_str(), "80000000000") + ",\"puxou\":\"cpu\"").c_str())).c_str());
}

void test_linha_da_sem_leitura_diz_ha_quanto_tempo_nao_responde() {
  const std::string velha = ",\"lidoEm\":" + std::to_string(kAgora - 125000) + ",\"erro\":\"parou de responder\",\"medidas\":null";
  TEST_ASSERT_EQUAL_STRING("SSH sem resposta há 2 min", linha(maquina("vps-x", "linux", "sem-leitura", velha.c_str())).c_str());
  TEST_ASSERT_EQUAL_STRING("sem resposta há 2 min", linha(maquina("mac", "mac", "sem-leitura", velha.c_str())).c_str());
  TEST_ASSERT_EQUAL_STRING("lendo pela primeira vez",
                           linha(maquina("vps-x", "linux", "sem-leitura", ",\"lidoEm\":null,\"erro\":\"lendo pela primeira vez\"")).c_str());
  TEST_ASSERT_EQUAL_STRING("SSH sem resposta",
                           linha(maquina("vps-x", "linux", "sem-leitura", ",\"lidoEm\":null,\"erro\":\"ssh: connect to host x port 22: timed out\"")).c_str());
}

void test_barras_crescem_com_o_nivel() {
  const std::string mem = "{\"freePct\":40,\"pressure\":null}";
  const Carga c = ler(resumo(maquina("a", "linux", "normal", medidas("0", mem.c_str(), "212000000000").c_str()) + "," +
                             maquina("b", "linux", "normal", medidas("3", mem.c_str(), "212000000000").c_str()) + "," +
                             maquina("c", "linux", "sem-leitura") + "," + maquina("d", "linux", "alta") + "," +
                             maquina("e", "linux", "critica")));
  TEST_ASSERT_EQUAL(25, alturaDaBarra(c.maquinas[0]));
  TEST_ASSERT_EQUAL(50, alturaDaBarra(c.maquinas[1]));
  TEST_ASSERT_EQUAL(75, alturaDaBarra(c.maquinas[2]));
  TEST_ASSERT_EQUAL(100, alturaDaBarra(c.maquinas[3]));
  TEST_ASSERT_EQUAL(100, alturaDaBarra(c.maquinas[4]));
}

void test_lido_ha_conta_da_leitura_mais_nova() {
  const std::string mem = "{\"freePct\":40,\"pressure\":null}";
  const std::string velha = ",\"lidoEm\":" + std::to_string(kAgora - 125000);
  const Carga c = ler(resumo(maquina("a", "linux", "sem-leitura", velha.c_str()) + "," +
                             maquina("b", "linux", "normal", medidas("0.5", mem.c_str(), "212000000000").c_str())));
  TEST_ASSERT_EQUAL_STRING("lido há 4 s", textoLido(c, kAgora).c_str());
  TEST_ASSERT_EQUAL_STRING("ainda sem leitura", textoLido(ler(resumo(maquina("a", "linux", "sem-leitura"))), kAgora).c_str());
}

void test_palavra_do_nivel() {
  TEST_ASSERT_EQUAL_STRING("normal", palavraDoNivel(NivelCarga::Normal));
  TEST_ASSERT_EQUAL_STRING("alta", palavraDoNivel(NivelCarga::Alta));
  TEST_ASSERT_EQUAL_STRING("crítica", palavraDoNivel(NivelCarga::Critica));
  TEST_ASSERT_EQUAL_STRING("sem leitura", palavraDoNivel(NivelCarga::SemLeitura));
}

int main(int, char**) {
  UNITY_BEGIN();
  RUN_TEST(test_le_as_maquinas_na_ordem_do_servidor);
  RUN_TEST(test_a_pior_e_a_que_o_servidor_manda);
  RUN_TEST(test_a_pior_depois_da_oitava_maquina_ainda_acende_o_chip);
  RUN_TEST(test_a_pagina_mostra_a_pior_mesmo_depois_da_oitava);
  RUN_TEST(test_a_pior_entre_as_oito_primeiras_nao_muda_a_lista);
  RUN_TEST(test_pior_normal_fica_quieto_e_sem_pior_nao_ha_chip);
  RUN_TEST(test_nivel_desconhecido_vale_sem_leitura_nunca_normal);
  RUN_TEST(test_resposta_sem_sucesso_ou_quebrada_falha);
  RUN_TEST(test_linha_da_normal_mostra_processador_e_disco);
  RUN_TEST(test_linha_da_alta_mostra_o_que_puxou);
  RUN_TEST(test_linha_da_sem_leitura_diz_ha_quanto_tempo_nao_responde);
  RUN_TEST(test_barras_crescem_com_o_nivel);
  RUN_TEST(test_lido_ha_conta_da_leitura_mais_nova);
  RUN_TEST(test_palavra_do_nivel);
  return UNITY_END();
}
