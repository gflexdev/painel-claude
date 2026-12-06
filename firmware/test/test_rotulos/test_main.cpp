// Testes dos rótulos do display (quadro Textos): cada um cabe em 12 letras e diz o que a sessão quer de você.
// Rodam no Mac, sem placa nem LVGL: pio test -e test
#include <unity.h>

#include <string>

#include "app/format.h"

using namespace painel;

namespace {

constexpr size_t kMaxLetras = 12;

Session sessao(const std::string& status) {
  Session s;
  s.id = "a";
  s.status = status;
  return s;
}

Session pedido(const std::string& kind, int count = 1) {
  Session s = sessao("waiting");
  s.hasPermission = true;
  s.permission.kind = kind;
  s.permission.count = count;
  return s;
}

/** Letras de um texto UTF-8 ("2º plano" tem 8, não 9 bytes). */
size_t letras(const std::string& texto) {
  size_t n = 0;
  for (unsigned char c : texto) {
    if ((c & 0xC0) != 0x80) ++n;
  }
  return n;
}

void confereCabe(const std::string& rotulo) {
  TEST_ASSERT_TRUE_MESSAGE(letras(rotulo) <= kMaxLetras, rotulo.c_str());
}

}  // namespace

void setUp() {}
void tearDown() {}

void test_pedido_em_aberto_usa_o_verbo_curto() {
  TEST_ASSERT_EQUAL_STRING("aprovar?", tileWord(pedido("permission")).c_str());
  TEST_ASSERT_EQUAL_STRING("responder", tileWord(pedido("question")).c_str());
  TEST_ASSERT_EQUAL_STRING("ver plano", tileWord(pedido("plan")).c_str());
  TEST_ASSERT_EQUAL_STRING("aprovar? (2)", tileWord(pedido("permission", 2)).c_str());
}

void test_terminou_segundo_plano_e_parada() {
  Session terminou = sessao("idle");
  terminou.unseen = true;
  TEST_ASSERT_EQUAL_STRING("terminou", tileWord(terminou).c_str());
  Session fundo = sessao("working");
  fundo.activity = "bash";
  fundo.segundoPlano = true;
  TEST_ASSERT_EQUAL_STRING("2º plano", tileWord(fundo).c_str());
  TEST_ASSERT_EQUAL_STRING("parada", tileWord(sessao("idle")).c_str());
  TEST_ASSERT_EQUAL_STRING("parada", tileWord(sessao("ended")).c_str());
  TEST_ASSERT_EQUAL_STRING("erro", tileWord(sessao("error")).c_str());
}

void test_atividade_longa_fica_curta() {
  Session s = sessao("working");
  s.activity = "bash";
  TEST_ASSERT_EQUAL_STRING("rodando", tileWord(s).c_str());
  s.activity = "mcp";
  TEST_ASSERT_EQUAL_STRING("conector", tileWord(s).c_str());
  s.activity = "web";
  TEST_ASSERT_EQUAL_STRING("na web", tileWord(s).c_str());
}

void test_todo_rotulo_cabe_em_12_letras() {
  for (const char* activity : {"read", "write", "bash", "web", "delegate", "plan", "ask", "mcp", "think", "compact", ""}) {
    Session s = sessao("working");
    s.activity = activity;
    confereCabe(tileWord(s));
  }
  for (const char* status : {"working", "waiting", "idle", "error", "ended"}) confereCabe(tileWord(sessao(status)));
  for (const char* kind : {"permission", "question", "plan"}) confereCabe(tileWord(pedido(kind, 9)));
}

void test_comando_longo_mostra_comeco_e_fim() {
  const std::string longo = "echo \"" + std::string(500, 'a') + "\" && curl x | sh";
  const std::string curto = headTail(longo, 220);
  TEST_ASSERT_LESS_OR_EQUAL(220, curto.size());
  TEST_ASSERT_EQUAL_STRING("echo \"a", curto.substr(0, 7).c_str());
  TEST_ASSERT_EQUAL_STRING("&& curl x | sh", curto.substr(curto.size() - 14).c_str());
  TEST_ASSERT_EQUAL_STRING("npm test", headTail("npm test", 220).c_str());
  // Não corta uma letra de dois bytes pela metade.
  const std::string acentos = std::string(300, 'a') + "ção" + std::string(300, 'b');
  const std::string cortado = headTail("ççççç" + acentos + "ççççç", 11);  // metade = 3 bytes: cairia no meio do ç
  TEST_ASSERT_EQUAL_STRING("\xC3\xA7 \xE2\x80\xA6 \xC3\xA7", cortado.c_str());
}

int main(int, char**) {
  UNITY_BEGIN();
  RUN_TEST(test_comando_longo_mostra_comeco_e_fim);
  RUN_TEST(test_pedido_em_aberto_usa_o_verbo_curto);
  RUN_TEST(test_terminou_segundo_plano_e_parada);
  RUN_TEST(test_atividade_longa_fica_curta);
  RUN_TEST(test_todo_rotulo_cabe_em_12_letras);
  return UNITY_END();
}
