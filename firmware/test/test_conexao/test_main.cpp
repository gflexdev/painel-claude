// Testes do sem conexão do display: cada erro cai numa das três famílias (a rede do aparelho, o Mac, a credencial)
// com a mensagem e a dica de sempre, e a família decide o Clawd da tela de estado. Rodam no Mac: pio test -e test
#include <unity.h>

#include <string>

#include "app/link_screen.h"

using namespace painel;

namespace {

constexpr int64_t kMin = 60 * 1000;

/** Um display ligado há 10 min, que fala com o Mac na LAN. */
LinkState ligado() {
  LinkState st;
  st.where = "192.168.0.10:7777";
  st.startedAt = 1000;
  st.now = st.startedAt + 10 * kMin;
  st.retryAt = st.now + 7400;
  return st;
}

void confere(const LinkScreen& tela, LinkScreen::Familia familia, const char* titulo, const char* texto,
             const char* dica) {
  TEST_ASSERT_EQUAL(static_cast<int>(familia), static_cast<int>(tela.familia));
  TEST_ASSERT_TRUE(tela.tone != LinkScreen::Tone::None);
  TEST_ASSERT_EQUAL_STRING(titulo, tela.title.c_str());
  TEST_ASSERT_EQUAL_STRING(texto, tela.text.c_str());
  TEST_ASSERT_EQUAL_STRING(dica, tela.hint.c_str());
}

}  // namespace

void setUp() {}
void tearDown() {}

void test_token_recusado_e_credencial() {
  LinkState st = ligado();
  st.link = Link::Unauthorized;
  confere(describeLink(st), LinkScreen::Familia::Credencial, "Token recusado pelo Mac",
          "O servidor em 192.168.0.10:7777 não aceitou o token gravado na placa.",
          "No Mac: node scripts/bancada.js acesso firmware/include/acesso.h (ou PAINEL_TOKEN em include/secrets.h, "
          "na LAN) e grave de novo.");
}

void test_chave_do_access_recusada_e_credencial() {
  LinkState st = ligado();
  st.where = "painel.gflex.dev:443";
  st.link = Link::Denied;
  confere(describeLink(st), LinkScreen::Familia::Credencial, "Chave do Access recusada",
          "A Cloudflare não deixou a placa passar para painel.gflex.dev:443.",
          "A Chave de aparelho venceu ou foi revogada. No Mac: scripts/chave-aparelho.sh bancada, node "
          "scripts/bancada.js acesso firmware/include/acesso.h, e grave de novo.");
}

void test_sem_wifi_e_a_rede_do_aparelho() {
  LinkState st = ligado();
  st.link = Link::Offline;
  st.linkMessage = "não conectou em 192.168.0.10:7777";
  st.networkNote = "Conectando ao Wi-Fi casa…";
  confere(describeLink(st), LinkScreen::Familia::Rede, "Conectando ao Wi-Fi casa…",
          "Sem Wi-Fi não dá para falar com o Mac.",
          "Confira PAINEL_WIFI_SSID e a senha em include/secrets.h (rede de 2,4 GHz).");
}

void test_mac_sem_resposta_ha_2_min_e_o_mac() {
  LinkState st = ligado();
  st.link = Link::Offline;
  st.linkMessage = "não conectou em 192.168.0.10:7777";
  st.lastContact = st.now - 2 * kMin;
  st.offlineSince = st.now - 2 * kMin + 1500;
  confere(describeLink(st), LinkScreen::Familia::Mac, "Mac sem resposta há 2 min",
          "não conectou em 192.168.0.10:7777", "tentando de novo em 8 s");
}

void test_mac_fora_do_ar_pelo_tunel_e_o_mac() {
  // 502/530: o Túnel respondeu, o Mac não (dormindo, desligado ou sem internet).
  LinkState st = ligado();
  st.where = "painel.gflex.dev:443";
  st.link = Link::Offline;
  st.linkMessage = "Mac respondeu HTTP 502";
  st.offlineSince = st.now - kMin;
  confere(describeLink(st), LinkScreen::Familia::Mac, "Mac sem resposta",
          "Mac respondeu HTTP 502\npainel.gflex.dev:443", "tentando de novo em 8 s");
}

void test_mac_que_nunca_respondeu_e_o_mac() {
  LinkState st = ligado();
  st.link = Link::Connecting;
  st.retryAt = st.now;
  confere(describeLink(st), LinkScreen::Familia::Mac, "Mac sem resposta", "192.168.0.10:7777",
          "tentando de novo…");
}

void test_sem_tela_de_estado_no_ar_ou_logo_depois_de_cair() {
  LinkState st = ligado();
  st.link = Link::Online;
  st.lastContact = st.now;
  TEST_ASSERT_TRUE(describeLink(st).familia == LinkScreen::Familia::Nenhuma);
  TEST_ASSERT_TRUE(describeLink(st).tone == LinkScreen::Tone::None);

  st.link = Link::Offline;
  st.offlineSince = st.now - 10000;  // a tela só aparece depois de 45 s sem o Mac
  TEST_ASSERT_TRUE(describeLink(st).familia == LinkScreen::Familia::Nenhuma);

  LinkState boot = ligado();
  boot.now = boot.startedAt + 3000;  // ligando: ainda não deu tempo nem de achar o Wi-Fi
  boot.networkNote = "Conectando ao Wi-Fi casa…";
  TEST_ASSERT_TRUE(describeLink(boot).familia == LinkScreen::Familia::Nenhuma);
}

void test_credencial_recusada_vale_mais_que_o_wifi_caindo() {
  LinkState st = ligado();
  st.link = Link::Unauthorized;
  st.networkNote = "Conectando ao Wi-Fi casa…";
  TEST_ASSERT_TRUE(describeLink(st).familia == LinkScreen::Familia::Credencial);
}

void test_clawd_dorme_na_rede_e_no_mac_e_fica_de_olhos_em_x_na_credencial() {
  TEST_ASSERT_TRUE(poseDoSemConexao(LinkScreen::Familia::Rede) == Pose::Dorme);
  TEST_ASSERT_TRUE(poseDoSemConexao(LinkScreen::Familia::Mac) == Pose::Dorme);
  TEST_ASSERT_TRUE(poseDoSemConexao(LinkScreen::Familia::Credencial) == Pose::Treme);
}

int main() {
  UNITY_BEGIN();
  RUN_TEST(test_token_recusado_e_credencial);
  RUN_TEST(test_chave_do_access_recusada_e_credencial);
  RUN_TEST(test_sem_wifi_e_a_rede_do_aparelho);
  RUN_TEST(test_mac_sem_resposta_ha_2_min_e_o_mac);
  RUN_TEST(test_mac_fora_do_ar_pelo_tunel_e_o_mac);
  RUN_TEST(test_mac_que_nunca_respondeu_e_o_mac);
  RUN_TEST(test_sem_tela_de_estado_no_ar_ou_logo_depois_de_cair);
  RUN_TEST(test_credencial_recusada_vale_mais_que_o_wifi_caindo);
  RUN_TEST(test_clawd_dorme_na_rede_e_no_mac_e_fica_de_olhos_em_x_na_credencial);
  return UNITY_END();
}
