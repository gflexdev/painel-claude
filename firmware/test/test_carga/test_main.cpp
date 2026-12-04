// Testes da Carga do display (#62): o modelo lê GET /api/carga e diz qual é a pior Máquina, com sem leitura pesando
// como alta (a mesma regra de src/carga-nivel.js#pior). Rodam no Mac, sem placa nem LVGL: pio test -e test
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

std::string resumo(const std::string& maquinas) {
  return "{\"success\":true,\"data\":{\"maquinas\":[" + maquinas + "],\"pior\":null,\"acoes\":false}}";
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

void test_sem_leitura_pesa_como_alta_e_ganha_da_normal() {
  const Carga c = ler(resumo(maquina("mac", "mac", "normal") + "," + maquina("vps-x", "linux", "sem-leitura")));
  const Maquina* p = piorDe(c);
  TEST_ASSERT_NOT_NULL(p);
  TEST_ASSERT_EQUAL_STRING("vps-x", p->id.c_str());
  TEST_ASSERT_FALSE(cargaQuieta(c));
}

void test_alta_de_verdade_ganha_da_sem_leitura_no_empate() {
  const Carga c = ler(resumo(maquina("vps-x", "linux", "sem-leitura") + "," + maquina("vps-dev", "linux", "alta")));
  TEST_ASSERT_EQUAL_STRING("vps-dev", piorDe(c)->id.c_str());
}

void test_no_empate_de_nivel_fica_a_primeira() {
  // Uma alta antes da sem leitura continua a pior; entre iguais, a primeira da lista (o Mac vem primeiro).
  const Carga c = ler(resumo(maquina("vps-a", "linux", "alta") + "," + maquina("vps-b", "linux", "sem-leitura")));
  TEST_ASSERT_EQUAL_STRING("vps-a", piorDe(c)->id.c_str());
  const Carga d = ler(resumo(maquina("mac", "mac", "sem-leitura") + "," + maquina("vps-b", "linux", "sem-leitura")));
  TEST_ASSERT_EQUAL_STRING("mac", piorDe(d)->id.c_str());
}

void test_critica_ganha_de_todas() {
  const Carga c = ler(resumo(maquina("mac", "mac", "alta") + "," + maquina("vps-x", "linux", "sem-leitura") + "," +
                             maquina("vps-dev", "linux", "critica")));
  TEST_ASSERT_EQUAL_STRING("vps-dev", piorDe(c)->id.c_str());
}

void test_tudo_normal_fica_quieto_e_sem_maquina_nao_ha_pior() {
  const Carga c = ler(resumo(maquina("mac", "mac", "normal") + "," + maquina("vps-dev", "linux", "normal")));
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
  RUN_TEST(test_sem_leitura_pesa_como_alta_e_ganha_da_normal);
  RUN_TEST(test_alta_de_verdade_ganha_da_sem_leitura_no_empate);
  RUN_TEST(test_no_empate_de_nivel_fica_a_primeira);
  RUN_TEST(test_critica_ganha_de_todas);
  RUN_TEST(test_tudo_normal_fica_quieto_e_sem_maquina_nao_ha_pior);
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
